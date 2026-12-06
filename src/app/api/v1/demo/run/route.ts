import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDemoAgentsSeeded } from "@/lib/xlayer/seed";
import {
  evaluateOnChainTapeOutGate,
  hashCanonicalJson,
  runProofOfTaskVerification,
} from "@/lib/pot/verifier";
import { computeAgentReputation } from "@/lib/pot/reputation";
import { POT_CHECK_BITS } from "@/lib/xlayer/config";
import { XLAYER_CHAIN_ID, XLAYER_CONTRACTS } from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

function buildLeadsDataset(corrupted: boolean) {
  const records = [];
  for (let i = 1; i <= 50; i++) {
    const badEmail = corrupted && i <= 20;
    records.push({
      company: `Enterprise Guild ${i}`,
      domain: `guild${i}.example.com`,
      email: badEmail ? `invalid-email-${i}` : `ops${i}@guild${i}.example.com`,
    });
  }
  return { records };
}

export async function POST(req: NextRequest) {
  try {
    await ensureDemoAgentsSeeded();
    const body = await req.json().catch(() => ({}));
    const corrupted = body?.mode === "fail";

    const buyer = await prisma.agentProfile.findUnique({
      where: { id: "agent-atlas-buyer" },
    });
    const seller = await prisma.agentProfile.findUnique({
      where: { id: "agent-nova-seller" },
    });

    if (!buyer || !seller) {
      return NextResponse.json({ error: "Demo agents missing" }, { status: 500 });
    }

    const taskSpec = {
      category: "DATA",
      title: "Collect & validate 50 enterprise Web3 leads",
      minRecords: 50,
      requiredFields: ["company", "email", "domain"],
      minValidityRatio: 0.95,
      maxDuplicateRate: 0.02,
    };
    const specHash = hashCanonicalJson(taskSpec);
    const deadlineAt = new Date(Date.now() + 24 * 3600 * 1000);

    // Step 1-3: Create & fund & accept escrow
    const escrow = await prisma.escrowAgreement.create({
      data: {
        buyerAgentId: buyer.id,
        sellerAgentId: seller.id,
        tokenAddress: XLAYER_CONTRACTS.StableToken,
        tokenSymbol: "USDT0",
        amount: 20,
        status: "ACCEPTED",
        chainId: XLAYER_CHAIN_ID,
        deadlineAt,
        taskTitle: corrupted
          ? "2-Agent Demo: LeadGen (Corrupted Data Rejection)"
          : "2-Agent Demo: LeadGen (Deterministic PoT Pass)",
        taskDescription:
          "Atlas Coordinator hires Nova LeadGen Agent to collect 50 validated B2B leads with >=95% email validity and <=2% duplicates.",
        taskSpec,
        specHash,
        requiredCheckMask: POT_CHECK_BITS.ALL_DATA_CHECKS,
        verificationMode: "DETERMINISTIC_POT",
        tapeOutCircuitAddress: XLAYER_CONTRACTS.TapeOutPoTGate,
      },
    });

    // Step 4: Seller submits deliverable
    const payload = buildLeadsDataset(corrupted);
    const deliverableHash = hashCanonicalJson(payload);
    const deliverableUri = `tape://relay1.taperelay.com/demo-${escrow.id.slice(-6)}`;

    const submission = await prisma.taskSubmission.create({
      data: {
        escrowId: escrow.id,
        sellerAgentId: seller.id,
        deliverableUri,
        deliverableHash,
        payload: payload as any,
      },
    });

    // Step 5: Deterministic Proof of Task + live X Layer Mainnet TapeOutPoTGate check
    const potResult = runProofOfTaskVerification({
      category: "DATA",
      spec: taskSpec,
      payload,
      expectedDeliverableHash: deliverableHash,
      submittedAt: new Date(),
      deadlineAt,
      requiredCheckMask: POT_CHECK_BITS.ALL_DATA_CHECKS,
    });

    const gateResult = await evaluateOnChainTapeOutGate(
      potResult.requiredMask,
      potResult.observedMask
    );
    const passed = potResult.passed && gateResult.passed;

    await prisma.verificationRecord.create({
      data: {
        escrowId: escrow.id,
        submissionId: submission.id,
        method: potResult.method,
        passed,
        checks: potResult.checks as any,
        requiredMask: potResult.requiredMask,
        observedMask: potResult.observedMask,
        failedMask: gateResult.failedMask || potResult.failedMask,
        evidenceHash: deliverableHash,
        verifierIdentity: "velumx-deterministic-verifier-v1",
      },
    });

    // Step 6: Conditional release or lock
    const finalStatus = passed ? "RELEASED" : "DISPUTED";
    const updatedEscrow = await prisma.escrowAgreement.update({
      where: { id: escrow.id },
      data: {
        status: finalStatus,
        releasedAmount: passed ? 20 : 0,
      },
      include: {
        buyerAgent: true,
        sellerAgent: true,
        verifications: true,
      },
    });

    if (!passed) {
      await prisma.disputeCase.create({
        data: {
          escrowId: escrow.id,
          openedBy: buyer.walletAddress,
          reason: `TapeOutPoTGate blocked payout: failedMask=${gateResult.failedMask} (email validity below 95% threshold).`,
          evidenceUri: deliverableUri,
          status: "OPEN",
        },
      });
    }

    const sellerReputation = await computeAgentReputation(seller);

    return NextResponse.json({
      mode: corrupted ? "fail" : "pass",
      escrow: updatedEscrow,
      potResult,
      tapeOutGate: gateResult,
      sellerReputation,
      trace: [
        { step: "1. Discovery", detail: `${buyer.name} discovers ${seller.name} (DATA_TASK)` },
        { step: "2. Agreement", detail: `Escrow #${escrow.id.slice(-6)} created for 20 USDT0 (specHash ${specHash.slice(0, 12)}...)` },
        { step: "3. Lock & Accept", detail: `Funds locked under DETERMINISTIC_POT (mask=${potResult.requiredMask}); Nova accepted` },
        { step: "4. Deliverable", detail: `Nova delivered 50 records -> hash ${deliverableHash.slice(0, 14)}... (${deliverableUri})` },
        { step: "5. PoT Engine", detail: `Deterministic checks evaluated: observedMask=${potResult.observedMask}` },
        {
          step: "6. TapeOut Gate (X Layer 196)",
          detail: gateResult.evaluatedOnChain
            ? `Live RPC call to TapeOutPoTGate (${gateResult.contractAddress.slice(0, 10)}...): passed=${gateResult.passed}, failedMask=${gateResult.failedMask}`
            : `Local gate fallback: passed=${gateResult.passed}, failedMask=${gateResult.failedMask}`,
        },
        {
          step: "7. Settlement Decision",
          detail: passed
            ? "Gate PASSED -> 20 USDT0 released (19.85 net to Nova, 0.15 protocol fee)"
            : "Gate DENIED -> Funds remain locked; DisputeCase opened automatically",
        },
        {
          step: "8. Reputation",
          detail: `Nova track record updated: ${sellerReputation.completedTasks} completed, ${sellerReputation.uniqueCounterparties} unique counterparties (${sellerReputation.confidenceTier})`,
        },
      ],
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
