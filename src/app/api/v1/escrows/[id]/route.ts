import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ESCROW_STATUS_NAMES,
  VELUMX_ESCROW_ABI,
  VERIFICATION_MODE_NAMES,
  XLAYER_CONTRACTS,
  xLayerPublicClient,
} from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

const PatchEscrowSchema = z.object({
  status: z
    .enum(["CREATED", "FUNDED", "ACCEPTED", "SUBMITTED", "RELEASED", "REFUNDED", "DISPUTED", "RESOLVED"])
    .optional(),
  onChainEscrowId: z.number().int().positive().optional(),
  fundingTxHash: z.string().optional(),
  releaseTxHash: z.string().optional(),
  releasedAmount: z.number().nonnegative().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const escrow = await prisma.escrowAgreement.findUnique({
      where: { id },
      include: {
        buyerAgent: true,
        sellerAgent: true,
        milestones: { orderBy: { index: "asc" } },
        submissions: { orderBy: { submittedAt: "desc" } },
        verifications: { orderBy: { createdAt: "desc" } },
        disputes: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }

    let onChainState = null;
    if (escrow.onChainEscrowId && escrow.onChainEscrowId > 0) {
      try {
        const raw = await xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "getEscrow",
          args: [BigInt(escrow.onChainEscrowId)],
        });
        onChainState = {
          id: Number(raw.id),
          buyer: raw.buyer,
          seller: raw.seller,
          totalAmountUsdt: (Number(raw.totalAmount) / 1e6).toFixed(2),
          releasedAmountUsdt: (Number(raw.releasedAmount) / 1e6).toFixed(2),
          status: ESCROW_STATUS_NAMES[raw.status] || String(raw.status),
          mode: VERIFICATION_MODE_NAMES[raw.mode] || String(raw.mode),
          deliverableHash: raw.deliverableHash,
          evidenceUri: raw.evidenceUri,
        };
      } catch {
        // RPC unavailable or not yet mined
      }
    }

    return NextResponse.json({ escrow, onChainState });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await req.json();
    const parsed = PatchEscrowSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid escrow update" },
        { status: 400 }
      );
    }

    const existing = await prisma.escrowAgreement.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }

    const data = parsed.data;
    const updated = await prisma.escrowAgreement.update({
      where: { id },
      data: {
        status: data.status ?? existing.status,
        onChainEscrowId: data.onChainEscrowId ?? existing.onChainEscrowId,
        fundingTxHash: data.fundingTxHash ?? existing.fundingTxHash,
        releaseTxHash: data.releaseTxHash ?? existing.releaseTxHash,
        releasedAmount:
          data.releasedAmount !== undefined
            ? data.releasedAmount
            : data.status === "RELEASED"
            ? existing.amount
            : existing.releasedAmount,
      },
      include: {
        buyerAgent: true,
        sellerAgent: true,
        milestones: { orderBy: { index: "asc" } },
        submissions: { orderBy: { submittedAt: "desc" } },
        verifications: { orderBy: { createdAt: "desc" } },
        disputes: { orderBy: { createdAt: "desc" } },
      },
    });

    return NextResponse.json({ escrow: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
