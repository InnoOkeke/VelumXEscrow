import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  evaluateOnChainTapeOutGate,
  runProofOfTaskVerification,
  type TaskCategory,
} from "@/lib/pot/verifier";
import { XLAYER_CONTRACTS } from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const escrow = await prisma.escrowAgreement.findUnique({
      where: { id },
      include: {
        submissions: { orderBy: { submittedAt: "desc" }, take: 1 },
      },
    });
    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }

    const latestSubmission = escrow.submissions[0];
    const payload = body?.payload ?? latestSubmission?.payload;
    if (!payload) {
      return NextResponse.json(
        { error: "No deliverable payload found. Submit a deliverable first." },
        { status: 400 }
      );
    }

    const spec = (escrow.taskSpec as Record<string, any>) || {};
    const category = (String(spec.category || "DATA").toUpperCase() as TaskCategory) || "DATA";

    const potResult = runProofOfTaskVerification({
      category,
      spec,
      payload,
      expectedDeliverableHash: latestSubmission?.deliverableHash,
      submittedAt: latestSubmission?.submittedAt || new Date(),
      deadlineAt: escrow.deadlineAt,
      requiredCheckMask: escrow.requiredCheckMask,
    });

    const gateResult = await evaluateOnChainTapeOutGate(
      potResult.requiredMask,
      potResult.observedMask
    );

    const passed = potResult.passed && gateResult.passed;
    const failedMask = gateResult.failedMask || potResult.failedMask;

    const record = await prisma.verificationRecord.create({
      data: {
        escrowId: escrow.id,
        submissionId: latestSubmission?.id || null,
        method: potResult.method,
        passed,
        checks: potResult.checks as any,
        requiredMask: potResult.requiredMask,
        observedMask: potResult.observedMask,
        failedMask,
        evidenceHash: potResult.deliverableHash,
        verifierIdentity: "velumx-deterministic-verifier-v1",
      },
    });

    return NextResponse.json({
      verification: record,
      potResult,
      tapeOutGate: gateResult,
      onChainVerificationArgs: {
        contractAddress: XLAYER_CONTRACTS.VerificationRegistry,
        functionName: "recordVerification",
        args: [
          escrow.onChainEscrowId ? String(escrow.onChainEscrowId) : "0",
          potResult.specHash,
          potResult.deliverableHash,
          potResult.requiredMask,
          potResult.observedMask,
          potResult.method,
          latestSubmission?.deliverableUri || "tape://relay1.taperelay.com/evidence",
        ],
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
