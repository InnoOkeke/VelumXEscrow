import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ensureDemoAgentsSeeded } from "@/lib/xlayer/seed";
import { hashCanonicalJson } from "@/lib/pot/verifier";
import { POT_CHECK_BITS } from "@/lib/xlayer/config";
import { XLAYER_CHAIN_ID, XLAYER_CONTRACTS } from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

const CreateEscrowSchema = z.object({
  buyerWallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  buyerAgentId: z.string().optional(),
  sellerWallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  sellerAgentId: z.string().optional(),
  amount: z.number().positive().max(10000),
  deadlineHours: z.number().positive().max(720).default(24),
  category: z.enum(["DATA", "CODE", "API", "RESEARCH"]).default("DATA"),
  taskTitle: z.string().min(3).max(160),
  taskDescription: z.string().min(3).max(1000),
  requirements: z.record(z.any()).default({}),
  requiredCheckMask: z.number().int().min(1).max(63).default(POT_CHECK_BITS.ALL_DATA_CHECKS),
  verificationMode: z
    .enum(["DETERMINISTIC_POT", "BUYER_APPROVAL", "HYBRID"])
    .default("DETERMINISTIC_POT"),
  parentEscrowId: z.string().optional(),
  onChainEscrowId: z.number().int().positive().optional(),
  milestones: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        amount: z.number().positive(),
      })
    )
    .optional(),
});

async function resolveOrCreateAgentByWallet(wallet: string, fallbackName: string) {
  const clean = wallet.toLowerCase();
  const existing = await prisma.agentProfile.findUnique({ where: { walletAddress: clean } });
  if (existing) return existing;
  return prisma.agentProfile.create({
    data: {
      walletAddress: clean,
      name: fallbackName,
      capabilities: ["escrow-participant"],
      chainId: XLAYER_CHAIN_ID,
    },
  });
}

export async function GET(req: NextRequest) {
  try {
    await ensureDemoAgentsSeeded();
    const status = req.nextUrl.searchParams.get("status")?.toUpperCase();

    const escrows = await prisma.escrowAgreement.findMany({
      where: status && status !== "ALL" ? { status } : undefined,
      include: {
        buyerAgent: true,
        sellerAgent: true,
        milestones: { orderBy: { index: "asc" } },
        submissions: { orderBy: { submittedAt: "desc" } },
        verifications: { orderBy: { createdAt: "desc" } },
        disputes: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ escrows });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDemoAgentsSeeded();
    const raw = await req.json();
    const parsed = CreateEscrowSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid escrow payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    let buyer = data.buyerAgentId
      ? await prisma.agentProfile.findUnique({ where: { id: data.buyerAgentId } })
      : null;
    if (!buyer && data.buyerWallet) {
      buyer = await resolveOrCreateAgentByWallet(
        data.buyerWallet,
        `Buyer ${data.buyerWallet.slice(0, 6)}...${data.buyerWallet.slice(-4)}`
      );
    }
    if (!buyer) {
      return NextResponse.json({ error: "Valid buyer agent or wallet required" }, { status: 400 });
    }

    let seller = data.sellerAgentId
      ? await prisma.agentProfile.findUnique({ where: { id: data.sellerAgentId } })
      : null;
    if (!seller && data.sellerWallet) {
      seller = await resolveOrCreateAgentByWallet(
        data.sellerWallet,
        `Seller ${data.sellerWallet.slice(0, 6)}...${data.sellerWallet.slice(-4)}`
      );
    }
    if (!seller) {
      return NextResponse.json({ error: "Valid seller agent or wallet required" }, { status: 400 });
    }

    if (buyer.id === seller.id || buyer.walletAddress.toLowerCase() === seller.walletAddress.toLowerCase()) {
      return NextResponse.json(
        { error: "Self-dealing blocked: buyer and seller must be distinct wallets." },
        { status: 400 }
      );
    }

    if (data.milestones && data.milestones.length > 0) {
      const sum = data.milestones.reduce((acc, m) => acc + m.amount, 0);
      if (Math.abs(sum - data.amount) > 0.0001) {
        return NextResponse.json(
          { error: `Milestone amounts (${sum}) must sum to total escrow amount (${data.amount}).` },
          { status: 400 }
        );
      }
    }

    const deadlineAt = new Date(Date.now() + data.deadlineHours * 3600 * 1000);
    const taskSpec = {
      category: data.category,
      title: data.taskTitle,
      description: data.taskDescription,
      ...data.requirements,
    };
    const specHash = hashCanonicalJson(taskSpec);

    const escrow = await prisma.escrowAgreement.create({
      data: {
        onChainEscrowId: data.onChainEscrowId ?? null,
        parentEscrowId: data.parentEscrowId ?? null,
        buyerAgentId: buyer.id,
        sellerAgentId: seller.id,
        tokenAddress: XLAYER_CONTRACTS.StableToken,
        tokenSymbol: "USDT0",
        amount: data.amount,
        status: "CREATED",
        chainId: XLAYER_CHAIN_ID,
        deadlineAt,
        taskTitle: data.taskTitle.trim(),
        taskDescription: data.taskDescription.trim(),
        taskSpec,
        specHash,
        requiredCheckMask: data.requiredCheckMask,
        verificationMode: data.verificationMode,
        tapeOutCircuitAddress: XLAYER_CONTRACTS.TapeOutPoTGate,
        milestones: data.milestones?.length
          ? {
              create: data.milestones.map((m, idx) => ({
                index: idx,
                title: m.title,
                amount: m.amount,
              })),
            }
          : undefined,
      },
      include: {
        buyerAgent: true,
        sellerAgent: true,
        milestones: { orderBy: { index: "asc" } },
      },
    });

    const modeEnum =
      data.verificationMode === "DETERMINISTIC_POT"
        ? 0
        : data.verificationMode === "BUYER_APPROVAL"
        ? 1
        : 2;

    return NextResponse.json(
      {
        escrow,
        onChainCallArgs: {
          contractAddress: XLAYER_CONTRACTS.VelumXEscrow,
          functionName: "createEscrow",
          args: [
            seller.walletAddress,
            XLAYER_CONTRACTS.StableToken,
            Math.round(data.amount * 1e6).toString(),
            Math.floor(deadlineAt.getTime() / 1000).toString(),
            specHash,
            data.requiredCheckMask,
            modeEnum,
            "0",
            (data.milestones || []).map((m) => Math.round(m.amount * 1e6).toString()),
          ],
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
