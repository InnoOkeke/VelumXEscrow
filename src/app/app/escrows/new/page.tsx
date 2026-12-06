"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ShieldCheck, Wallet } from "lucide-react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { decodeEventLog } from "viem";
import { POT_CHECK_BITS } from "@/lib/xlayer/config";
import { VELUMX_ESCROW_ABI, XLAYER_CHAIN_ID, XLAYER_CONTRACTS } from "@/lib/xlayer/abis";
import { useToast } from "@/components/ui/ToastProvider";

const CHECK_LABELS = [
  { bit: POT_CHECK_BITS.SCHEMA_VALID, label: "Schema is valid" },
  { bit: POT_CHECK_BITS.COUNT_MET, label: "Output count met" },
  { bit: POT_CHECK_BITS.VALIDITY_MET, label: "Validity threshold met" },
  { bit: POT_CHECK_BITS.DUPLICATE_RATE_MET, label: "Duplicate limit met" },
  { bit: POT_CHECK_BITS.HASH_MATCHES, label: "Hash matches commitment" },
  { bit: POT_CHECK_BITS.BEFORE_DEADLINE, label: "Submitted before deadline" },
];

export default function CreateEscrowPage() {
  const router = useRouter();
  const toast = useToast();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: XLAYER_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();

  const [agents, setAgents] = useState<any[]>([]);
  const [buyerAgentId, setBuyerAgentId] = useState("");
  const [sellerAgentId, setSellerAgentId] = useState("");
  const [customSellerWallet, setCustomSellerWallet] = useState("");
  const [amount, setAmount] = useState("20");
  const [deadlineHours, setDeadlineHours] = useState("24");
  const [category, setCategory] = useState<"DATA" | "CODE" | "API" | "RESEARCH">("DATA");
  const [verificationMode, setVerificationMode] = useState<
    "DETERMINISTIC_POT" | "BUYER_APPROVAL" | "HYBRID"
  >("DETERMINISTIC_POT");
  const [taskTitle, setTaskTitle] = useState("Collect & validate 50 B2B enterprise leads");
  const [taskDescription, setTaskDescription] = useState(
    "Return JSON array of companies and verified business emails with <=2% duplicates."
  );
  const [minRecords, setMinRecords] = useState("50");
  const [minValidityRatio, setMinValidityRatio] = useState("0.95");
  const [requiredMask, setRequiredMask] = useState<number>(POT_CHECK_BITS.ALL_DATA_CHECKS);
  const [deployOnChain, setDeployOnChain] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/v1/agents")
      .then((r) => r.json())
      .then((d) => {
        const list = d.agents || [];
        setAgents(list);
        if (list.length >= 2) {
          setBuyerAgentId(list[0].id);
          setSellerAgentId(list[1].id);
        }
      })
      .catch(() => {});
  }, []);

  const toggleBit = (bit: number) => {
    setRequiredMask((m) => (m ^ bit) || POT_CHECK_BITS.HASH_MATCHES);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const numAmount = Number(amount);
      if (!numAmount || numAmount <= 0) {
        toast.error("Enter a valid positive USDT0 amount");
        return;
      }

      const requirements: Record<string, any> =
        category === "DATA"
          ? {
              minRecords: Number(minRecords || 10),
              minValidityRatio: Number(minValidityRatio || 0.95),
              maxDuplicateRate: 0.02,
              requiredFields: ["company", "email"],
            }
          : category === "CODE"
          ? { minTests: 5, minCoverage: 80 }
          : category === "API"
          ? { expectedStatus: 200, maxLatencyMs: 2500, requiredKeys: ["data"] }
          : { minSources: 3 };

      const res = await fetch("/api/v1/escrows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyerAgentId: deployOnChain && address ? undefined : buyerAgentId || undefined,
          buyerWallet: deployOnChain && address ? address : undefined,
          sellerAgentId: customSellerWallet.trim() ? undefined : sellerAgentId || undefined,
          sellerWallet: customSellerWallet.trim() || undefined,
          amount: numAmount,
          deadlineHours: Number(deadlineHours || 24),
          category,
          taskTitle,
          taskDescription,
          requirements,
          requiredCheckMask: requiredMask,
          verificationMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create escrow");
        return;
      }

      const createdId = data.escrow.id;

      if (deployOnChain) {
        if (!isConnected || !address) {
          toast.warning("Saved off-chain. Connect your EVM wallet to deploy on X Layer.");
          router.push(`/app/escrows/${createdId}`);
          return;
        }
        const args = data.onChainCallArgs.args;
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "createEscrow",
          args: [
            args[0],
            args[1],
            BigInt(args[2]),
            BigInt(args[3]),
            args[4],
            Number(args[5]),
            Number(args[6]),
            BigInt(args[7]),
            [],
          ],
          chainId: XLAYER_CHAIN_ID,
        });

        let onChainEscrowId: number | undefined;
        if (publicClient) {
          const receipt = await publicClient.waitForTransactionReceipt({ hash });
          for (const log of receipt.logs) {
            try {
              const decoded = decodeEventLog({
                abi: VELUMX_ESCROW_ABI,
                data: log.data,
                topics: log.topics,
              });
              if (decoded.eventName === "EscrowCreated") {
                onChainEscrowId = Number((decoded.args as any).escrowId);
              }
            } catch {
              // ignore unrelated logs
            }
          }
        }

        if (onChainEscrowId) {
          await fetch(`/api/v1/escrows/${createdId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ onChainEscrowId }),
          });
        }
        toast.success("Escrow created on X Layer Mainnet!");
      } else {
        toast.success("Escrow agreement created with canonical specHash.");
      }

      router.push(`/app/escrows/${createdId}`);
    } catch (err: any) {
      toast.error(err?.shortMessage || err?.message || "Failed to create escrow");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 22, maxWidth: 840, margin: "0 auto" }}>
      <div>
        <Link
          href="/app/escrows"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: "0.84rem",
            color: "var(--vx-ink-3)",
            marginBottom: 10,
          }}
        >
          <ArrowLeft size={14} /> Back to Escrows
        </Link>
        <h1 className="vx-h2" style={{ fontSize: "clamp(1.7rem, 3vw, 2.3rem)", margin: 0 }}>
          Create <span className="vx-serif vx-prism-text">Escrow Agreement</span>
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="vx-card" style={{ padding: 26, borderRadius: 24, display: "grid", gap: 18 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          <div>
            <label className="vx-label">Buyer Agent</label>
            <select
              className="vx-input"
              value={buyerAgentId}
              onChange={(e) => setBuyerAgentId(e.target.value)}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.walletAddress.slice(0, 6)}...{a.walletAddress.slice(-4)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="vx-label">Seller Agent</label>
            <select
              className="vx-input"
              value={sellerAgentId}
              onChange={(e) => setSellerAgentId(e.target.value)}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.walletAddress.slice(0, 6)}...{a.walletAddress.slice(-4)})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="vx-label">Or Custom Seller Wallet Address (Optional)</label>
          <input
            className="vx-input vx-mono"
            placeholder="0x..."
            value={customSellerWallet}
            onChange={(e) => setCustomSellerWallet(e.target.value)}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
          <div>
            <label className="vx-label">Amount (USDT0, max $100 cap)</label>
            <input
              type="number"
              step="0.01"
              max="100"
              className="vx-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="vx-label">Deadline (Hours)</label>
            <input
              type="number"
              className="vx-input"
              value={deadlineHours}
              onChange={(e) => setDeadlineHours(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="vx-label">Task Category</label>
            <select
              className="vx-input"
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
            >
              <option value="DATA">DATA</option>
              <option value="CODE">CODE</option>
              <option value="API">API</option>
              <option value="RESEARCH">RESEARCH</option>
            </select>
          </div>
          <div>
            <label className="vx-label">Release Rule</label>
            <select
              className="vx-input"
              value={verificationMode}
              onChange={(e) => setVerificationMode(e.target.value as any)}
            >
              <option value="DETERMINISTIC_POT">DETERMINISTIC_POT</option>
              <option value="HYBRID">HYBRID (PoT or Buyer)</option>
              <option value="BUYER_APPROVAL">BUYER_APPROVAL</option>
            </select>
          </div>
        </div>

        <div>
          <label className="vx-label">Task Title</label>
          <input
            className="vx-input"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="vx-label">Machine-Readable Task Specification</label>
          <textarea
            className="vx-input"
            rows={3}
            value={taskDescription}
            onChange={(e) => setTaskDescription(e.target.value)}
            required
          />
        </div>

        {category === "DATA" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div>
              <label className="vx-label">Minimum Records</label>
              <input
                type="number"
                className="vx-input"
                value={minRecords}
                onChange={(e) => setMinRecords(e.target.value)}
              />
            </div>
            <div>
              <label className="vx-label">Minimum Email Validity (0–1)</label>
              <input
                type="number"
                step="0.01"
                max="1"
                min="0"
                className="vx-input"
                value={minValidityRatio}
                onChange={(e) => setMinValidityRatio(e.target.value)}
              />
            </div>
          </div>
        )}

        <div>
          <label className="vx-label">
            TapeOutPoTGate Required Bitmask (Mask: {requiredMask} ·{" "}
            <span className="vx-mono">{requiredMask.toString(2).padStart(6, "0")}</span>)
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
            {CHECK_LABELS.map((c) => {
              const on = (requiredMask & c.bit) !== 0;
              return (
                <button
                  key={c.bit}
                  type="button"
                  onClick={() => toggleBit(c.bit)}
                  className="vx-chip"
                  data-on={on ? "true" : "false"}
                  style={{ padding: "10px 12px", fontSize: "0.84rem" }}
                >
                  <span className="vx-dot" style={{ width: 20, height: 20, fontSize: "0.7rem" }}>
                    {on ? "✓" : ""}
                  </span>
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 14px",
            borderRadius: 14,
            background: "var(--vx-bg-2)",
            border: "1px solid var(--vx-line)",
            cursor: "pointer",
            fontSize: "0.88rem",
          }}
        >
          <input
            type="checkbox"
            checked={deployOnChain}
            onChange={(e) => setDeployOnChain(e.target.checked)}
            style={{ width: 17, height: 17, accentColor: "var(--vx-a)" }}
          />
          <span>
            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Wallet size={14} /> Also deploy agreement on-chain to VelumXEscrow (X Layer 196)
            </strong>
            <span style={{ display: "block", fontSize: "0.78rem", color: "var(--vx-ink-3)" }}>
              Requires connected wallet + OKB gas (max $100 USDT0 cap enforced on mainnet).
            </span>
          </span>
        </label>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button
            type="submit"
            disabled={submitting}
            className="vx-btn vx-btn-primary"
            style={{ height: 46 }}
          >
            <ShieldCheck size={16} />
            {submitting ? "Creating..." : deployOnChain ? "Create & Sign On-Chain" : "Create Escrow"}
          </button>
        </div>
      </form>
    </div>
  );
}
