import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { decodeEventLog, parseAbi } from "viem";
import { prisma } from "@/lib/prisma";
import deployments from "@/lib/xlayer/deployments.json";
import { XLAYER_CONTRACTS, xLayerPublicClient } from "@/lib/xlayer/abis";
import {
  evaluateOnChainTapeOutGate,
  runProofOfTaskVerification,
  type TaskCategory,
} from "@/lib/pot/verifier";
import { POT_CHECK_BITS } from "@/lib/xlayer/config";

export const dynamic = "force-dynamic";

const X402_PRICE_BASE_UNITS = BigInt(50000); // $0.05 USDT0 (6 decimals)
const TRANSFER_EVENT_ABI = parseAbi([
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

function buildChallengePayload(req: NextRequest, errorReason?: string) {
  return {
    x402Version: 1,
    error: errorReason || "Payment Required: provide X-PAYMENT ({ txHash }) on eip155:196 or an active X-API-Key.",
    accepts: [
      {
        scheme: "exact",
        network: "eip155:196",
        maxAmountRequired: X402_PRICE_BASE_UNITS.toString(),
        resource: req.nextUrl.pathname,
        description: "VelumX metered Proof-of-Task & TapeOutPoTGate verification ($0.05 USD₮0 on X Layer)",
        mimeType: "application/json",
        payTo: deployments.deployer,
        maxTimeoutSeconds: 300,
        asset: XLAYER_CONTRACTS.StableToken,
        extra: {
          symbol: "USDT0",
          decimals: 6,
          chainId: 196,
          tapeOutGate: XLAYER_CONTRACTS.TapeOutPoTGate,
        },
      },
    ],
  };
}

function parsePaymentHeader(rawHeader: string): { txHash?: `0x${string}` } {
  const trimmed = rawHeader.trim();
  const tryParseJson = (txt: string) => {
    try {
      return JSON.parse(txt);
    } catch {
      return null;
    }
  };
  let obj = tryParseJson(trimmed);
  if (!obj) {
    try {
      obj = tryParseJson(Buffer.from(trimmed, "base64").toString("utf8"));
    } catch {
      obj = null;
    }
  }
  const candidate = obj?.txHash || obj?.payload?.txHash || (trimmed.startsWith("0x") ? trimmed : undefined);
  if (typeof candidate === "string" && /^0x[a-fA-F0-9]{64}$/.test(candidate)) {
    return { txHash: candidate as `0x${string}` };
  }
  return {};
}

export async function POST(req: NextRequest) {
  try {
    const apiKeyHeader = req.headers.get("x-api-key")?.trim();
    const paymentHeader =
      req.headers.get("x-payment")?.trim() ||
      req.headers.get("payment-signature")?.trim();

    let paymentMethod: "api-key" | "x402-onchain" | null = null;
    let verifiedTxHash: string | undefined;

    if (apiKeyHeader) {
      const keyHash = crypto.createHash("sha256").update(apiKeyHeader).digest("hex");
      const keyRow = await prisma.apiKey.findUnique({ where: { keyHash } });
      if (keyRow && keyRow.active) {
        paymentMethod = "api-key";
        await prisma.apiKey.update({
          where: { id: keyRow.id },
          data: { lastUsedAt: new Date() },
        });
      }
    }

    if (!paymentMethod && paymentHeader) {
      const { txHash } = parsePaymentHeader(paymentHeader);
      if (!txHash) {
        const challenge = buildChallengePayload(
          req,
          "Invalid X-PAYMENT header: expected JSON or base64 JSON containing an X Layer mainnet txHash."
        );
        return NextResponse.json(challenge, {
          status: 402,
          headers: {
            "X-PAYMENT-REQUIRED": Buffer.from(JSON.stringify(challenge)).toString("base64"),
          },
        });
      }

      const receipt = await xLayerPublicClient.getTransactionReceipt({ hash: txHash });
      if (receipt.status !== "success") {
        const challenge = buildChallengePayload(req, `Transaction ${txHash} did not succeed.`);
        return NextResponse.json(challenge, { status: 402 });
      }

      const payToLower = deployments.deployer.toLowerCase();
      const tokenLower = XLAYER_CONTRACTS.StableToken.toLowerCase();
      let paidEnough = false;
      let payerAddress: string | undefined;
      let paidValue = BigInt(0);

      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== tokenLower) continue;
        try {
          const decoded = decodeEventLog({
            abi: TRANSFER_EVENT_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (
            decoded.eventName === "Transfer" &&
            decoded.args.to.toLowerCase() === payToLower &&
            decoded.args.value >= X402_PRICE_BASE_UNITS
          ) {
            paidEnough = true;
            payerAddress = decoded.args.from.toLowerCase();
            paidValue = decoded.args.value;
            break;
          }
        } catch {
          // ignore non-Transfer logs
        }
      }

      if (!paidEnough) {
        const challenge = buildChallengePayload(
          req,
          `Transaction ${txHash} has no USD₮0 Transfer >= ${X402_PRICE_BASE_UNITS} to ${deployments.deployer}.`
        );
        return NextResponse.json(challenge, { status: 402 });
      }

      const normalizedTxHash = txHash.toLowerCase();
      const alreadyRedeemed = await prisma.x402Receipt.findUnique({
        where: { txHash: normalizedTxHash },
      });
      if (alreadyRedeemed) {
        const challenge = buildChallengePayload(
          req,
          "Payment txHash already redeemed (x402 replay blocked)."
        );
        return NextResponse.json(challenge, {
          status: 402,
          headers: {
            "X-PAYMENT-REQUIRED": Buffer.from(JSON.stringify(challenge)).toString("base64"),
          },
        });
      }

      try {
        await prisma.x402Receipt.create({
          data: {
            txHash: normalizedTxHash,
            payerAddress: payerAddress ?? null,
            amountBaseUnits: paidValue.toString(),
            endpoint: req.nextUrl.pathname,
          },
        });
      } catch (dbErr: any) {
        if (dbErr?.code === "P2002") {
          const challenge = buildChallengePayload(
            req,
            "Payment txHash already redeemed (x402 replay blocked)."
          );
          return NextResponse.json(challenge, {
            status: 402,
            headers: {
              "X-PAYMENT-REQUIRED": Buffer.from(JSON.stringify(challenge)).toString("base64"),
            },
          });
        }
        throw dbErr;
      }

      paymentMethod = "x402-onchain";
      verifiedTxHash = normalizedTxHash;
    }

    if (!paymentMethod) {
      const challenge = buildChallengePayload(req);
      return NextResponse.json(challenge, {
        status: 402,
        headers: {
          "X-PAYMENT-REQUIRED": Buffer.from(JSON.stringify(challenge)).toString("base64"),
        },
      });
    }

    const body = await req.json().catch(() => ({}));
    const category = (String(body.category || "DATA").toUpperCase() as TaskCategory) || "DATA";
    const spec = body.spec || {
      category,
      minRecords: 2,
      requiredFields: ["company", "email"],
      minValidityRatio: 0.95,
      maxDuplicateRate: 0.05,
    };
    const payload = body.payload || {
      records: [
        { company: "Guild One", email: "ops@guildone.example.com" },
        { company: "Guild Two", email: "ops@guildtwo.example.com" },
      ],
    };
    const requiredCheckMask = Number(body.requiredCheckMask ?? POT_CHECK_BITS.ALL_DATA_CHECKS);

    const potResult = runProofOfTaskVerification({
      category,
      spec,
      payload,
      submittedAt: new Date(),
      deadlineAt: new Date(Date.now() + 3600_000),
      requiredCheckMask,
    });
    const tapeOutGate = await evaluateOnChainTapeOutGate(
      potResult.requiredMask,
      potResult.observedMask
    );

    const receiptPayload = {
      success: true,
      network: "eip155:196",
      settlement: paymentMethod,
      txHash: verifiedTxHash || null,
      settledAt: new Date().toISOString(),
    };

    return NextResponse.json(
      {
        paymentReceipt: receiptPayload,
        potResult,
        tapeOutGate,
      },
      {
        status: 200,
        headers: {
          "X-PAYMENT-RESPONSE": Buffer.from(JSON.stringify(receiptPayload)).toString("base64"),
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.shortMessage || error?.message || "x402 verification error" },
      { status: 500 }
    );
  }
}
