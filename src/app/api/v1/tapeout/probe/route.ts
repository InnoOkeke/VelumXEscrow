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
      gatePartialRes,
      gateFailRes,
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
        args: [7, 7],
      }),
      xLayerPublicClient.readContract({
        address: XLAYER_CONTRACTS.TapeOutPoTGate,
        abi: TAPEOUT_GATE_ABI,
        functionName: "evaluateConditionBitmask",
        args: [63, 59],
      }),
    ]);

    const cidNum = Number(circuitId);
    const activeProc =
      processor && processor !== "0x0000000000000000000000000000000000000000"
        ? (processor as `0x${string}`)
        : TAPEOUT_PROCESSOR_MAINNET;

    let velumxCircuit: any = null;
    if (circuitEnabled && cidNum > 0) {
      const [info, owner, evalAllPass, evalBit2Fail, evalZero] = await Promise.all([
        xLayerPublicClient.readContract({
          address: activeProc,
          abi: TAPEOUT_PROCESSOR_ABI,
          functionName: "circuitInfo",
          args: [BigInt(cidNum)],
        }),
        xLayerPublicClient.readContract({
          address: activeProc,
          abi: TAPEOUT_PROCESSOR_ABI,
          functionName: "ownerOf",
          args: [BigInt(cidNum)],
        }),
        xLayerPublicClient.readContract({
          address: activeProc,
          abi: TAPEOUT_PROCESSOR_ABI,
          functionName: "eval",
          args: [BigInt(cidNum), "0x3f"],
        }),
        xLayerPublicClient.readContract({
          address: activeProc,
          abi: TAPEOUT_PROCESSOR_ABI,
          functionName: "eval",
          args: [BigInt(cidNum), "0x3b"],
        }),
        xLayerPublicClient.readContract({
          address: activeProc,
          abi: TAPEOUT_PROCESSOR_ABI,
          functionName: "eval",
          args: [BigInt(cidNum), "0x00"],
        }),
      ]);

      velumxCircuit = {
        processor: activeProc,
        explorerUrl: XLAYER_EXPLORER_ADDRESS(activeProc),
        circuitId: cidNum,
        owner,
        nIn: Number(info[0]),
        nOut: Number(info[1]),
        nState: Number(info[2]),
        gateCount: Number(info[3]),
        cases: [
          {
            label: `eval(#${cidNum}, 0x3f) [all 6 checks pass]`,
            output: evalAllPass,
            expected: "0x01",
            ok: evalAllPass === "0x01",
          },
          {
            label: `eval(#${cidNum}, 0x3b) [bit 2 missing -> deny]`,
            output: evalBit2Fail,
            expected: "0x00",
            ok: evalBit2Fail === "0x00",
          },
          {
            label: `eval(#${cidNum}, 0x00) [all missing -> deny]`,
            output: evalZero,
            expected: "0x00",
            ok: evalZero === "0x00",
          },
        ],
      };
    }

    return NextResponse.json({
      chainId: XLAYER_CHAIN_ID,
      blockNumber: blockNumber.toString(),
      checkedAt: new Date().toISOString(),
      velumxGate: {
        address: XLAYER_CONTRACTS.TapeOutPoTGate,
        explorerUrl: XLAYER_EXPLORER_ADDRESS(XLAYER_CONTRACTS.TapeOutPoTGate),
        processor,
        circuitId: cidNum,
        circuitEnabled: Boolean(circuitEnabled),
        cases: [
          {
            label: "evaluateConditionBitmask(63, 63)",
            passed: gatePassRes[0],
            failedMask: Number(gatePassRes[1]),
            expectedPassed: true,
          },
          {
            label: "evaluateConditionBitmask(7, 7)",
            passed: gatePartialRes[0],
            failedMask: Number(gatePartialRes[1]),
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
      velumxCircuit,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.shortMessage || error?.message || "TapeOut RPC probe failed" },
      { status: 502 }
    );
  }
}
