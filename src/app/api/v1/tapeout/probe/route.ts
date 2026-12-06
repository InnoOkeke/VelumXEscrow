import { NextResponse } from "next/server";
import {
  TAPEOUT_GATE_ABI,
  TAPEOUT_PROCESSOR_ABI,
  XLAYER_CHAIN_ID,
  XLAYER_CONTRACTS,
  xLayerPublicClient,
} from "@/lib/xlayer/abis";
import { TAPEOUT_PROCESSOR_MAINNET, XLAYER_EXPLORER_ADDRESS } from "@/lib/xlayer/config";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [
      blockNumber,
      processor,
      circuitId,
      circuitEnabled,
      gatePassRes,
      gateFailRes,
      tapeOutAllowOut,
      tapeOutDenyOut,
    ] = await Promise.all([
      xLayerPublicClient.getBlockNumber(),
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
      xLayerPublicClient.readContract({
        address: XLAYER_CONTRACTS.TapeOutPoTGate,
        abi: TAPEOUT_GATE_ABI,
        functionName: "evaluateConditionBitmask",
        args: [63, 63],
      }),
      xLayerPublicClient.readContract({
        address: XLAYER_CONTRACTS.TapeOutPoTGate,
        abi: TAPEOUT_GATE_ABI,
        functionName: "evaluateConditionBitmask",
        args: [63, 59],
      }),
      xLayerPublicClient.readContract({
        address: TAPEOUT_PROCESSOR_MAINNET,
        abi: TAPEOUT_PROCESSOR_ABI,
        functionName: "eval",
        args: [BigInt(4), "0x0b"],
      }),
      xLayerPublicClient.readContract({
        address: TAPEOUT_PROCESSOR_MAINNET,
        abi: TAPEOUT_PROCESSOR_ABI,
        functionName: "eval",
        args: [BigInt(4), "0x17"],
      }),
    ]);

    return NextResponse.json({
      chainId: XLAYER_CHAIN_ID,
      blockNumber: blockNumber.toString(),
      checkedAt: new Date().toISOString(),
      velumxGate: {
        address: XLAYER_CONTRACTS.TapeOutPoTGate,
        explorerUrl: XLAYER_EXPLORER_ADDRESS(XLAYER_CONTRACTS.TapeOutPoTGate),
        processor,
        circuitId: Number(circuitId),
        circuitEnabled: Boolean(circuitEnabled),
        cases: [
          {
            label: "evaluateConditionBitmask(63, 63)",
            passed: gatePassRes[0],
            failedMask: Number(gatePassRes[1]),
            expectedPassed: true,
          },
          {
            label: "evaluateConditionBitmask(63, 59)",
            passed: gateFailRes[0],
            failedMask: Number(gateFailRes[1]),
            expectedPassed: false,
          },
        ],
      },
      tapeOutProcessor409: {
        address: TAPEOUT_PROCESSOR_MAINNET,
        explorerUrl: XLAYER_EXPLORER_ADDRESS(TAPEOUT_PROCESSOR_MAINNET),
        referenceCircuitId: 4,
        cases: [
          {
            label: "eval(4, 0x0b) [allow path]",
            output: tapeOutAllowOut,
            expected: "0x01",
            ok: tapeOutAllowOut === "0x01",
          },
          {
            label: "eval(4, 0x17) [frozen/deny path]",
            output: tapeOutDenyOut,
            expected: "0x00",
            ok: tapeOutDenyOut === "0x00",
          },
        ],
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.shortMessage || error?.message || "TapeOut RPC probe failed" },
      { status: 502 }
    );
  }
}
