"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Cpu,
  Lock,
} from "lucide-react";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import {
  ERC20_ABI,
  VELUMX_ESCROW_ABI,
  VERIFICATION_REGISTRY_ABI,
  XLAYER_CHAIN_ID,
  XLAYER_CONTRACTS,
} from "@/lib/xlayer/abis";
import { XLAYER_EXPLORER_TX } from "@/lib/xlayer/config";
import { useToast } from "@/components/ui/ToastProvider";

function getSamplePayload(category: string, corrupted: boolean) {
  const cat = String(category || "DATA").toUpperCase();
  if (cat === "CODE") {
    return corrupted
      ? {
          exitCode: 1,
          testsPassed: 2,
          coverage: 41,
          artifactHash: "0xdeadbeef00000000000000000000000000000000000000000000000000000001",
          reproducible: false,
        }
      : {
          exitCode: 0,
          testsPassed: 12,
          coverage: 92,
          artifactHash: "0x7c9e8d2b4a1f6053c8e7a1d9b2f4e6c8a0d2f4e6c8a0d2f4e6c8a0d2f4e6c8a0",
          reproducible: true,
        };
  }
  if (cat === "API") {
    return corrupted
      ? {
          statusCode: 500,
          latencyMs: 4200,
          body: {},
        }
      : {
          statusCode: 200,
          latencyMs: 145,
          body: { data: { ok: true, chainId: 196 } },
          executionReceiptSig: "0x9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b",
        };
  }
  if (cat === "RESEARCH") {
    return corrupted
      ? {
          summary: "Too short",
          sources: ["not-a-url"],
        }
      : {
          summary:
            "Comprehensive X Layer autonomous agent settlement analysis across 3 verified primary technical specifications and on-chain proofs.",
          sources: [
            "https://docs.xlayer.tech",
            "https://eips.ethereum.org/EIPS/eip-8004",
            "https://github.com/TapeOutProtocol/TAPs",
          ],
        };
  }
  return {
    records: Array.from({ length: 50 }, (_, i) => ({
      company: `Enterprise Guild ${i + 1}`,
      email:
        corrupted && i < 20
          ? `broken-email-${i + 1}`
          : `ops${i + 1}@guild${i + 1}.example.com`,
      domain: `guild${i + 1}.example.com`,
    })),
  };
}

export default function EscrowDetailPage() {
  const params = useParams();
  const id = String(params?.id || "");
  const toast = useToast();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: XLAYER_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const { data: isAuthorizedVerifier } = useReadContract({
    address: XLAYER_CONTRACTS.VerificationRegistry,
    abi: VERIFICATION_REGISTRY_ABI,
    functionName: "authorizedVerifiers",
    args: address ? [address] : undefined,
    chainId: XLAYER_CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const [escrow, setEscrow] = useState<any>(null);
  const [onChainState, setOnChainState] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [payloadText, setPayloadText] = useState(() =>
    JSON.stringify(getSamplePayload("DATA", false), null, 2)
  );
  const payloadInitialized = useRef(false);
  const [deliverableUri, setDeliverableUri] = useState("tape://relay1.taperelay.com/pkg-001");
  const [disputeReason, setDisputeReason] = useState("");
  const [sellerPayoutInput, setSellerPayoutInput] = useState("10");

  const loadEscrow = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/v1/escrows/${id}`);
      if (res.ok) {
        const data = await res.json();
        setEscrow(data.escrow);
        setOnChainState(data.onChainState);
        if (!payloadInitialized.current && data.escrow) {
          payloadInitialized.current = true;
          const cat = String(data.escrow?.taskSpec?.category || "DATA");
          setPayloadText(JSON.stringify(getSamplePayload(cat, false), null, 2));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadEscrow();
  }, [loadEscrow]);

  const submitDeliverable = async () => {
    setBusy(true);
    try {
      let parsed: any;
      try {
        parsed = JSON.parse(payloadText);
      } catch {
        toast.error("Deliverable payload must be valid JSON");
        return;
      }

      const res = await fetch(`/api/v1/escrows/${id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableUri,
          payload: parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to submit deliverable");
        return;
      }
      toast.success(`Deliverable committed (${data.deliverableHash.slice(0, 12)}...)`);
      await loadEscrow();
    } finally {
      setBusy(false);
    }
  };

  const runPoTVerification = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/escrows/${id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Verification failed");
        return;
      }
      if (data.verification?.passed) {
        toast.success("Proof of Task & X Layer TapeOutPoTGate PASSED!");
      } else {
        toast.warning(
          `Proof of Task BLOCKED (failedMask=${data.verification?.failedMask})`
        );
      }
      await loadEscrow();
    } finally {
      setBusy(false);
    }
  };

  const updateEscrowStatus = async (status: string, extra?: Record<string, any>) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/escrows/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, ...extra }),
      });
      if (res.ok) {
        toast.success(`Escrow status updated to ${status}`);
        await loadEscrow();
      } else {
        const d = await res.json();
        toast.error(d.error || "Update failed");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOnChainAction = async (
    action: "approve_fund" | "accept" | "submit" | "verify_registry" | "release_pot" | "approve_release"
  ) => {
    if (!isConnected) {
      toast.warning("Connect your EVM wallet in the top bar first.");
      return;
    }
    if (!escrow?.onChainEscrowId) {
      toast.warning("This escrow was created in console mode (no onChainEscrowId linked).");
      return;
    }
    setBusy(true);
    try {
      const escrowIdBig = BigInt(escrow.onChainEscrowId);
      const amountBase = BigInt(Math.round(Number(escrow.amount) * 1e6));

      if (action === "approve_fund") {
        const approveHash = await writeContractAsync({
          address: XLAYER_CONTRACTS.StableToken,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [XLAYER_CONTRACTS.VelumXEscrow, amountBase],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash: approveHash });

        const fundHash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "fundEscrow",
          args: [escrowIdBig],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash: fundHash });
        await updateEscrowStatus("FUNDED", { fundingTxHash: fundHash });
      } else if (action === "accept") {
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "acceptEscrow",
          args: [escrowIdBig],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash: hash });
        await updateEscrowStatus("ACCEPTED");
      } else if (action === "submit") {
        const latestSub = escrow.submissions?.[0];
        if (!latestSub) {
          toast.error("Submit deliverable in console first to generate deliverableHash.");
          return;
        }
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "submitDeliverable",
          args: [escrowIdBig, latestSub.deliverableHash, latestSub.deliverableUri],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
        toast.success("Deliverable hash recorded on X Layer Mainnet!");
        await loadEscrow();
      } else if (action === "verify_registry") {
        const lastVer = escrow.verifications?.[0];
        if (!lastVer) {
          toast.error("Run PoT Verification first.");
          return;
        }
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VerificationRegistry,
          abi: VERIFICATION_REGISTRY_ABI,
          functionName: "recordVerification",
          args: [
            escrowIdBig,
            escrow.specHash,
            lastVer.evidenceHash,
            lastVer.requiredMask,
            lastVer.observedMask,
            lastVer.method,
            escrow.submissions?.[0]?.deliverableUri || deliverableUri,
          ],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
        toast.success("Verification attestation recorded on VerificationRegistry!");
        await loadEscrow();
      } else if (action === "release_pot") {
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "releaseAfterVerification",
          args: [escrowIdBig],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
        await updateEscrowStatus("RELEASED", { releaseTxHash: hash });
      } else if (action === "approve_release") {
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.VelumXEscrow,
          abi: VELUMX_ESCROW_ABI,
          functionName: "approveAndRelease",
          args: [escrowIdBig],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
        await updateEscrowStatus("RELEASED", { releaseTxHash: hash });
      }
    } catch (err: any) {
      toast.error(err?.shortMessage || err?.message || "On-chain transaction failed");
    } finally {
      setBusy(false);
    }
  };

  const openDispute = async () => {
    if (!disputeReason.trim()) {
      toast.error("Enter a dispute reason");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/escrows/${id}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "OPEN",
          openedBy: escrow.buyerAgent?.walletAddress || "buyer",
          reason: disputeReason,
        }),
      });
      if (res.ok) {
        toast.warning("Dispute opened; escrow funds locked.");
        setDisputeReason("");
        await loadEscrow();
      }
    } finally {
      setBusy(false);
    }
  };

  const resolveDispute = async (disputeId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/escrows/${id}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESOLVE",
          disputeId,
          sellerPayout: Number(sellerPayoutInput || 0),
          resolutionNote: "Arbiter split ruling issued via VelumX Console.",
        }),
      });
      if (res.ok) {
        toast.success("Dispute resolved.");
        await loadEscrow();
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div style={{ color: "var(--vx-ink-3)", padding: 24 }}>Loading escrow workbench...</div>;
  }
  if (!escrow) {
    return <div style={{ color: "var(--vx-bad)", padding: 24 }}>Escrow not found.</div>;
  }

  const taskCategory = String(escrow.taskSpec?.category || "DATA").toUpperCase();
  const latestSubmission = escrow.submissions?.[0];
  const latestVerification = escrow.verifications?.[0];
  const latestChecks: any[] = Array.isArray(latestVerification?.checks)
    ? latestVerification.checks
    : [];
  const openDisputeCase = escrow.disputes?.find((d: any) => d.status === "OPEN");

  return (
    <div style={{ display: "grid", gap: 22 }}>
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

        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 style={{ fontSize: "clamp(1.5rem, 2.8vw, 2.1rem)", fontWeight: 650, margin: 0 }}>
                {escrow.taskTitle}
              </h1>
              <span
                className="vx-pill"
                style={{
                  color:
                    escrow.status === "RELEASED"
                      ? "var(--vx-ok)"
                      : escrow.status === "DISPUTED" || escrow.status === "REFUNDED"
                      ? "var(--vx-bad)"
                      : "var(--vx-a)",
                }}
              >
                {escrow.status}
              </span>
            </div>
            <p style={{ margin: "6px 0 0", color: "var(--vx-ink-2)", fontSize: "0.92rem" }}>
              {escrow.taskDescription}
            </p>
          </div>

          <div style={{ textAlign: "right" }}>
            <div className="vx-mono" style={{ fontSize: "1.6rem", fontWeight: 700 }}>
              {escrow.amount} {escrow.tokenSymbol}
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)" }}>
              {escrow.verificationMode} · {escrow.onChainEscrowId ? `On-Chain #${escrow.onChainEscrowId}` : "Console Mode"}
            </div>
          </div>
        </div>
      </div>

      {/* Metadata & Parties */}
      <div className="vx-card" style={{ padding: 20, borderRadius: 20, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
        <div>
          <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>BUYER AGENT</div>
          <div style={{ fontWeight: 650, marginTop: 4 }}>{escrow.buyerAgent?.name}</div>
          <div className="vx-mono" style={{ fontSize: "0.74rem", color: "var(--vx-ink-3)" }}>
            {escrow.buyerAgent?.walletAddress}
          </div>
        </div>
        <div>
          <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>SELLER AGENT</div>
          <div style={{ fontWeight: 650, marginTop: 4 }}>{escrow.sellerAgent?.name}</div>
          <div className="vx-mono" style={{ fontSize: "0.74rem", color: "var(--vx-ink-3)" }}>
            {escrow.sellerAgent?.walletAddress}
          </div>
        </div>
        <div>
          <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>CANONICAL SPEC HASH</div>
          <div className="vx-mono" style={{ fontSize: "0.76rem", marginTop: 4, wordBreak: "break-all" }}>
            {escrow.specHash}
          </div>
          {escrow.releaseTxHash && (
            <a
              href={XLAYER_EXPLORER_TX(escrow.releaseTxHash)}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: "0.74rem", color: "var(--vx-a)", display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4 }}
            >
              View Release Tx <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>

      {/* On-chain controls when linked */}
      {escrow.onChainEscrowId && (
        <section className="vx-card" style={{ padding: 20, borderRadius: 20, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: "0.95rem" }}>
              On-Chain X Layer Controls (Escrow #{escrow.onChainEscrowId})
            </strong>
            {onChainState && (
              <span className="vx-pill vx-mono" style={{ fontSize: "0.74rem" }}>
                Chain Status: {onChainState.status} · Held: {onChainState.totalAmountUsdt} USDT0
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={busy} onClick={() => handleOnChainAction("approve_fund")} className="vx-btn" style={{ height: 38, padding: "0 14px", fontSize: "0.82rem" }}>
              1. Approve &amp; Fund
            </button>
            <button type="button" disabled={busy} onClick={() => handleOnChainAction("accept")} className="vx-btn" style={{ height: 38, padding: "0 14px", fontSize: "0.82rem" }}>
              2. Seller Accept
            </button>
            <button type="button" disabled={busy} onClick={() => handleOnChainAction("submit")} className="vx-btn" style={{ height: 38, padding: "0 14px", fontSize: "0.82rem" }}>
              3. Submit Hash On-Chain
            </button>
            <button
              type="button"
              disabled={busy || (isConnected && isAuthorizedVerifier === false)}
              onClick={() => handleOnChainAction("verify_registry")}
              className="vx-btn"
              style={{
                height: 38,
                padding: "0 14px",
                fontSize: "0.82rem",
                opacity: isConnected && isAuthorizedVerifier === false ? 0.5 : 1,
              }}
            >
              4. Record PoT On-Chain
            </button>
            <button type="button" disabled={busy} onClick={() => handleOnChainAction("release_pot")} className="vx-btn vx-btn-primary" style={{ height: 38, padding: "0 16px", fontSize: "0.82rem" }}>
              5. Release After PoT
            </button>
            {escrow.verificationMode !== "DETERMINISTIC_POT" && (
              <button type="button" disabled={busy} onClick={() => handleOnChainAction("approve_release")} className="vx-btn" style={{ height: 38, padding: "0 14px", fontSize: "0.82rem" }}>
                Buyer Approve &amp; Release
              </button>
            )}
          </div>
          {isConnected && isAuthorizedVerifier === false && (
            <div style={{ fontSize: "0.78rem", color: "var(--vx-d)" }}>
              Connected wallet ({address?.slice(0, 6)}...{address?.slice(-4)}) is not in{" "}
              <code className="vx-mono">VerificationRegistry.authorizedVerifiers</code>. Connect the
              authorized verifier wallet to run Step 4 (or use Buyer Approve &amp; Release in BUYER_APPROVAL / HYBRID mode).
            </div>
          )}
        </section>
      )}

      {/* Deliverable & Proof of Task Workbench */}
      <div className="vx-grid-bento">
        <div className="vx-card vx-span-6" style={{ padding: 22, borderRadius: 22, display: "grid", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 650, margin: 0 }}>
              1. Seller Deliverable Submission
            </h2>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                onClick={() => setPayloadText(JSON.stringify(getSamplePayload(taskCategory, false), null, 2))}
                className="vx-pill"
                style={{ cursor: "pointer", fontSize: "0.72rem" }}
              >
                Load Valid {taskCategory} Sample
              </button>
              <button
                type="button"
                onClick={() => setPayloadText(JSON.stringify(getSamplePayload(taskCategory, true), null, 2))}
                className="vx-pill"
                style={{ cursor: "pointer", fontSize: "0.72rem", color: "var(--vx-bad)" }}
              >
                Load Corrupted {taskCategory} Sample
              </button>
            </div>
          </div>

          <div>
            <label className="vx-label">Deliverable Evidence URI (TapeRelay / IPFS / HTTPS)</label>
            <input
              className="vx-input vx-mono"
              value={deliverableUri}
              onChange={(e) => setDeliverableUri(e.target.value)}
            />
          </div>

          <div>
            <label className="vx-label">Deliverable JSON Payload</label>
            <textarea
              className="vx-input vx-mono"
              rows={8}
              style={{ fontSize: "0.78rem" }}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
            />
          </div>

          {latestSubmission && (
            <div className="vx-mono" style={{ fontSize: "0.74rem", color: "var(--vx-ink-3)" }}>
              Latest commitment: {latestSubmission.deliverableHash}
            </div>
          )}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={busy || escrow.status === "RELEASED" || escrow.status === "REFUNDED"}
              onClick={submitDeliverable}
              className="vx-btn"
              style={{ height: 40, fontSize: "0.84rem" }}
            >
              Submit Deliverable
            </button>
            <button
              type="button"
              disabled={busy || !latestSubmission}
              onClick={runPoTVerification}
              className="vx-btn vx-btn-primary"
              style={{ height: 40, fontSize: "0.84rem" }}
            >
              <Cpu size={14} /> Run Proof of Task + TapeOut Gate
            </button>
          </div>
        </div>

        {/* PoT Verification Inspector */}
        <div className="vx-card vx-span-6" style={{ padding: 22, borderRadius: 22, display: "grid", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 650, margin: 0 }}>
              2. Proof of Task &amp; TapeOutPoTGate Result
            </h2>
            {latestVerification && (
              <span
                className="vx-pill"
                style={{
                  fontSize: "0.74rem",
                  color: latestVerification.passed ? "var(--vx-ok)" : "var(--vx-bad)",
                }}
              >
                {latestVerification.passed ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                {latestVerification.passed ? "GATE PASSED" : "GATE DENIED"}
              </span>
            )}
          </div>

          {!latestVerification ? (
            <div style={{ padding: 24, color: "var(--vx-ink-3)", fontSize: "0.88rem" }}>
              Submit a deliverable and click &ldquo;Run Proof of Task + TapeOut Gate&rdquo; to evaluate
              every requirement bit deterministically against the X Layer mainnet circuit.
            </div>
          ) : (
            <>
              <div className="vx-mono" style={{ fontSize: "0.78rem", color: "var(--vx-ink-2)", display: "grid", gap: 4, padding: "10px 12px", borderRadius: 12, background: "var(--vx-bg-2)" }}>
                <div>
                  required: {latestVerification.requiredMask.toString(2).padStart(6, "0")} ({latestVerification.requiredMask})
                </div>
                <div>
                  observed: {latestVerification.observedMask.toString(2).padStart(6, "0")} ({latestVerification.observedMask})
                </div>
                <div style={{ color: latestVerification.failedMask ? "var(--vx-bad)" : "var(--vx-ok)" }}>
                  failed: &nbsp;&nbsp;{latestVerification.failedMask.toString(2).padStart(6, "0")} ({latestVerification.failedMask})
                </div>
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                {latestChecks.map((c: any) => (
                  <div
                    key={c.key}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "9px 12px",
                      borderRadius: 12,
                      background: "var(--vx-bg-2)",
                      border: `1px solid ${c.passed ? "var(--vx-ok)" : "var(--vx-bad)"}`,
                      fontSize: "0.82rem",
                    }}
                  >
                    <div>
                      <strong>{c.label}</strong>
                      <div style={{ fontSize: "0.74rem", color: "var(--vx-ink-3)" }}>{c.detail}</div>
                    </div>
                    <span style={{ color: c.passed ? "var(--vx-ok)" : "var(--vx-bad)", fontWeight: 700 }}>
                      {c.passed ? "PASS" : "FAIL"}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Settlement Actions */}
          {escrow.status !== "RELEASED" && escrow.status !== "REFUNDED" && (
            escrow.onChainEscrowId ? (
              <div style={{ fontSize: "0.8rem", color: "var(--vx-ink-3)", paddingTop: 8, borderTop: "1px solid var(--vx-line)" }}>
                This escrow is linked to X Layer Mainnet Escrow #{escrow.onChainEscrowId}. Use the{" "}
                <strong>On-Chain X Layer Controls</strong> panel above to sign settlement transactions.
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 8, borderTop: "1px solid var(--vx-line)" }}>
                <button
                  type="button"
                  disabled={busy || !latestVerification?.passed}
                  onClick={() => updateEscrowStatus("RELEASED")}
                  className="vx-btn vx-btn-primary"
                  style={{ height: 38, padding: "0 14px", fontSize: "0.82rem", opacity: latestVerification?.passed ? 1 : 0.45 }}
                >
                  <ShieldCheck size={14} /> Release Escrow
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateEscrowStatus("REFUNDED")}
                  className="vx-btn"
                  style={{ height: 38, padding: "0 14px", fontSize: "0.82rem" }}
                >
                  <Lock size={14} /> Refund Buyer
                </button>
              </div>
            )
          )}
        </div>
      </div>

      {/* Disputes */}
      <section className="vx-card" style={{ padding: 22, borderRadius: 22, display: "grid", gap: 14 }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 650, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <AlertTriangle size={16} style={{ color: "var(--vx-d)" }} /> Dispute &amp; Arbitration Console
        </h2>

        {openDisputeCase ? (
          <div style={{ padding: 14, borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-bad)", display: "grid", gap: 10 }}>
            <div>
              <strong>Open Dispute:</strong> {openDisputeCase.reason}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <label style={{ fontSize: "0.82rem" }}>
                Seller Payout (USDT0, max {escrow.amount}):
              </label>
              <input
                type="number"
                className="vx-input"
                style={{ width: 140 }}
                value={sellerPayoutInput}
                onChange={(e) => setSellerPayoutInput(e.target.value)}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => resolveDispute(openDisputeCase.id)}
                className="vx-btn vx-btn-primary"
                style={{ height: 38, padding: "0 14px", fontSize: "0.82rem" }}
              >
                Issue Arbiter Split Ruling
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input
              className="vx-input"
              style={{ flex: "1 1 280px" }}
              placeholder="Reason to lock escrow and escalate to arbiter..."
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
            />
            <button
              type="button"
              disabled={busy || escrow.status === "RELEASED" || escrow.status === "REFUNDED"}
              onClick={openDispute}
              className="vx-btn"
              style={{ height: 42, fontSize: "0.84rem", color: "var(--vx-bad)", borderColor: "var(--vx-bad)" }}
            >
              Open Dispute
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
