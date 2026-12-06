import { prisma } from "@/lib/prisma";
import { REPUTATION_REGISTRY_ABI, XLAYER_CONTRACTS, xLayerPublicClient } from "@/lib/xlayer/abis";

export interface ReputationVector {
  completedTasks: number;
  failedTasks: number;
  disputesWon: number;
  disputesLost: number;
  totalVolumeUsdt: number;
  uniqueCounterparties: number;
  completionRate: number;
  disputeRate: number;
  specializations: Record<string, { completed: number; total: number }>;
  confidenceTier: "NEW" | "EMERGING" | "ESTABLISHED";
  antiSybilNotes: string[];
  onChainSynced: boolean;
}

export async function computeAgentReputation(agent: {
  id: string;
  onChainAgentId?: number | null;
  domainVerified?: boolean;
  reputationSnapshot?: any;
}): Promise<ReputationVector> {
  const escrows = await prisma.escrowAgreement.findMany({
    where: {
      OR: [{ sellerAgentId: agent.id }, { buyerAgentId: agent.id }],
    },
    select: {
      sellerAgentId: true,
      buyerAgentId: true,
      status: true,
      amount: true,
      releasedAmount: true,
      taskSpec: true,
    },
  });

  let completedTasks = 0;
  let failedTasks = 0;
  let disputesWon = 0;
  let disputesLost = 0;
  let totalVolumeUsdt = 0;
  const counterparties = new Set<string>();
  const specializations: Record<string, { completed: number; total: number }> = {};

  for (const e of escrows) {
    if (e.sellerAgentId !== agent.id) continue;

    const cat =
      typeof (e.taskSpec as any)?.category === "string"
        ? String((e.taskSpec as any).category).toUpperCase()
        : "DATA";
    if (!specializations[cat]) specializations[cat] = { completed: 0, total: 0 };
    specializations[cat].total += 1;

    if (e.status === "RELEASED") {
      completedTasks += 1;
      totalVolumeUsdt += Number(e.releasedAmount || e.amount || 0);
      counterparties.add(e.buyerAgentId);
      specializations[cat].completed += 1;
    } else if (e.status === "REFUNDED") {
      failedTasks += 1;
    } else if (e.status === "RESOLVED") {
      const half = Number(e.amount || 0) / 2;
      if (Number(e.releasedAmount || 0) >= half) {
        disputesWon += 1;
        totalVolumeUsdt += Number(e.releasedAmount || 0);
      } else {
        disputesLost += 1;
      }
      counterparties.add(e.buyerAgentId);
    }
  }

  let onChainSynced = false;
  if (agent.onChainAgentId && agent.onChainAgentId > 0) {
    try {
      const chainRep = await xLayerPublicClient.readContract({
        address: XLAYER_CONTRACTS.ReputationRegistry,
        abi: REPUTATION_REGISTRY_ABI,
        functionName: "getReputation",
        args: [BigInt(agent.onChainAgentId)],
      });
      onChainSynced = true;
      completedTasks = Math.max(completedTasks, Number(chainRep.completedTasks));
      failedTasks = Math.max(failedTasks, Number(chainRep.failedTasks));
      disputesWon = Math.max(disputesWon, Number(chainRep.disputesWon));
      disputesLost = Math.max(disputesLost, Number(chainRep.disputesLost));
      uniqueCounterpartiesBoost(counterparties, Number(chainRep.uniqueCounterparties));
      const chainUsdt = Number(chainRep.totalVolumeSettled) / 1e6;
      if (chainUsdt > totalVolumeUsdt) totalVolumeUsdt = chainUsdt;
    } catch {
      // RPC unavailable or not queried; off-chain settled metrics remain authoritative
    }
  }

  const totalSettled = completedTasks + failedTasks + disputesWon + disputesLost;
  const completionRate = totalSettled > 0 ? Math.round((completedTasks / totalSettled) * 100) : 100;
  const totalDisputes = disputesWon + disputesLost;
  const disputeRate = totalSettled > 0 ? Math.round((totalDisputes / totalSettled) * 100) : 0;

  let confidenceTier: "NEW" | "EMERGING" | "ESTABLISHED" = "NEW";
  if (completedTasks >= 5 && counterparties.size >= 3) {
    confidenceTier = "ESTABLISHED";
  } else if (completedTasks >= 1) {
    confidenceTier = "EMERGING";
  }

  const antiSybilNotes: string[] = [
    "Self-dealing (buyer == seller) blocked at VelumXEscrow contract layer",
    "Feedback gated exclusively to settled escrow IDs",
  ];
  if (agent.domainVerified) {
    antiSybilNotes.push("Operator DNS TXT identity attested");
  }

  return {
    completedTasks,
    failedTasks,
    disputesWon,
    disputesLost,
    totalVolumeUsdt: Number(totalVolumeUsdt.toFixed(2)),
    uniqueCounterparties: Math.max(counterparties.size, Number((agent.reputationSnapshot as any)?.uniqueCounterparties ?? 0)),
    completionRate,
    disputeRate,
    specializations,
    confidenceTier,
    antiSybilNotes,
    onChainSynced,
  };
}

function uniqueCounterpartiesBoost(set: Set<string>, chainCount: number) {
  for (let i = set.size; i < chainCount; i++) {
    set.add(`onchain-counterparty-${i}`);
  }
}
