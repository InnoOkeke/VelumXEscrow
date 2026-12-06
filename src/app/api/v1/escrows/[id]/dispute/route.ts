import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const DisputeActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("OPEN"),
    openedBy: z.string().min(3),
    reason: z.string().min(5).max(1000),
    evidenceUri: z.string().optional(),
  }),
  z.object({
    action: z.literal("RESOLVE"),
    disputeId: z.string(),
    sellerPayout: z.number().nonnegative(),
    resolutionNote: z.string().min(3).max(1000),
    resolutionTx: z.string().optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await req.json();
    const parsed = DisputeActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid dispute payload" },
        { status: 400 }
      );
    }

    const escrow = await prisma.escrowAgreement.findUnique({ where: { id } });
    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }

    const data = parsed.data;
    if (data.action === "OPEN") {
      if (escrow.status === "RELEASED" || escrow.status === "REFUNDED") {
        return NextResponse.json(
          { error: `Cannot dispute an already ${escrow.status} escrow` },
          { status: 409 }
        );
      }

      const [dispute, updatedEscrow] = await Promise.all([
        prisma.disputeCase.create({
          data: {
            escrowId: escrow.id,
            openedBy: data.openedBy.toLowerCase(),
            reason: data.reason.trim(),
            evidenceUri: data.evidenceUri || null,
            status: "OPEN",
          },
        }),
        prisma.escrowAgreement.update({
          where: { id: escrow.id },
          data: { status: "DISPUTED" },
          include: {
            buyerAgent: true,
            sellerAgent: true,
            disputes: { orderBy: { createdAt: "desc" } },
          },
        }),
      ]);

      return NextResponse.json({ dispute, escrow: updatedEscrow }, { status: 201 });
    }

    // RESOLVE
    const remaining = escrow.amount - escrow.releasedAmount;
    if (data.sellerPayout > remaining) {
      return NextResponse.json(
        { error: `Seller payout (${data.sellerPayout}) exceeds remaining funds (${remaining}).` },
        { status: 400 }
      );
    }
    const buyerRefund = Number((remaining - data.sellerPayout).toFixed(4));

    const [dispute, updatedEscrow] = await Promise.all([
      prisma.disputeCase.update({
        where: { id: data.disputeId },
        data: {
          status: "RESOLVED",
          resolutionTx: data.resolutionTx || null,
          resolvedAt: new Date(),
          arbiterDecision: {
            sellerPayout: data.sellerPayout,
            buyerRefund,
            note: data.resolutionNote.trim(),
          },
        },
      }),
      prisma.escrowAgreement.update({
        where: { id: escrow.id },
        data: {
          status: "RESOLVED",
          releasedAmount: escrow.releasedAmount + data.sellerPayout,
          releaseTxHash: data.resolutionTx || escrow.releaseTxHash,
        },
        include: {
          buyerAgent: true,
          sellerAgent: true,
          disputes: { orderBy: { createdAt: "desc" } },
        },
      }),
    ]);

    return NextResponse.json({ dispute, escrow: updatedEscrow });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
