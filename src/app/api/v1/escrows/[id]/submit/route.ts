import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashCanonicalJson } from "@/lib/pot/verifier";

export const dynamic = "force-dynamic";

const SubmitDeliverableSchema = z.object({
  sellerAgentId: z.string().optional(),
  deliverableUri: z.string().min(3).max(500).default("tape://relay1.taperelay.com/pkg-delivery"),
  payload: z.any(),
  metadata: z.record(z.any()).optional(),
  submitTxHash: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await req.json();
    const parsed = SubmitDeliverableSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid deliverable submission" },
        { status: 400 }
      );
    }

    const escrow = await prisma.escrowAgreement.findUnique({ where: { id } });
    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }
    if (escrow.status === "RELEASED" || escrow.status === "REFUNDED") {
      return NextResponse.json(
        { error: `Cannot submit deliverable when escrow is ${escrow.status}` },
        { status: 409 }
      );
    }

    const data = parsed.data;
    const deliverableHash = hashCanonicalJson(data.payload);

    const submission = await prisma.taskSubmission.create({
      data: {
        escrowId: escrow.id,
        sellerAgentId: data.sellerAgentId || escrow.sellerAgentId,
        deliverableUri: data.deliverableUri,
        deliverableHash,
        payload: data.payload,
        metadata: data.metadata || {},
        submitTxHash: data.submitTxHash || null,
      },
    });

    const updatedEscrow = await prisma.escrowAgreement.update({
      where: { id: escrow.id },
      data: { status: "SUBMITTED" },
      include: {
        buyerAgent: true,
        sellerAgent: true,
        submissions: { orderBy: { submittedAt: "desc" } },
        verifications: { orderBy: { createdAt: "desc" } },
        disputes: { orderBy: { createdAt: "desc" } },
      },
    });

    return NextResponse.json({ submission, escrow: updatedEscrow, deliverableHash }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
