import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDemoAgentsSeeded } from "@/lib/xlayer/seed";
import {
  AGENT_IDENTITY_ABI,
  TAPEOUT_GATE_ABI,
  VELUMX_ESCROW_ABI,
  XLAYER_CHAIN_ID,
  XLAYER_CONTRACTS,
  xLayerPublicClient,
} from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureDemoAgentsSeeded();

    const [agentsCount, escrowsCount, verificationsCount, openDisputesCount] =
      await Promise.all([
        prisma.agentProfile.count(),
        prisma.escrowAgreement.count(),
        prisma.verificationRecord.count(),
        prisma.disputeCase.count({ where: { status: "OPEN" } }),
      ]);

    let onChain = {
      reachable: false,
      chainId: XLAYER_CHAIN_ID,
      nextEscrowId: 1,
      nextAgentId: 1,
      protocolFeeBps: 75,
      paused: false,
      usdt0MaxCap: "0",
      tapeOutProcessor: "0x0000000000000000000000000000000000000000",
      tapeOutCircuitId: 0,
      tapeOutCircuitEnabled: false,
      error: undefined as string | undefined,
    };

    try {
      const [
        nextEscrowId,
        nextAgentId,
        protocolFeeBps,
        paused,
        usdt0MaxCap,
        tapeOutProcessor,
        tapeOutCircuitId,
        tapeOutCircuitEnabled,
      ] = await Promise.all([
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "nextEscrowId",
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.AgentIdentityRegistry,
          abi: AGENT_IDENTITY_ABI,
          functionName: "nextAgentId",
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "protocolFeeBps",
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "paused",
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "tokenMaxAmount",
          args: [XLAYER_CONTRACTS.StableToken],
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.TapeOutPoTGate,
          abi: TAPEOUT_GATE_ABI,
          functionName: "processor",
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.TapeOutPoTGate,
          abi: TAPEOUT_GATE_ABI,
          functionName: "circuitId",
        }),
        xLayerPublicClient.readContract({
          address: XLAYER_CONTRACTS.TapeOutPoTGate,
          abi: TAPEOUT_GATE_ABI,
          functionName: "circuitEnabled",
        }),
      ]);

      onChain = {
        reachable: true,
        chainId: XLAYER_CHAIN_ID,
        nextEscrowId: Number(nextEscrowId),
        nextAgentId: Number(nextAgentId),
        protocolFeeBps: Number(protocolFeeBps),
        paused: Boolean(paused),
        usdt0MaxCap: (Number(usdt0MaxCap) / 1e6).toFixed(2),
        tapeOutProcessor,
        tapeOutCircuitId: Number(tapeOutCircuitId),
        tapeOutCircuitEnabled: Boolean(tapeOutCircuitEnabled),
        error: undefined,
      };
    } catch (rpcErr: any) {
      onChain.error = rpcErr?.shortMessage || rpcErr?.message || "RPC read failed";
    }

    return NextResponse.json({
      contracts: XLAYER_CONTRACTS,
      chainId: XLAYER_CHAIN_ID,
      onChain,
      counts: {
        agentsCount,
        escrowsCount,
        verificationsCount,
        openDisputesCount,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
