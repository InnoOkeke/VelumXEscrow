"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Play,
  ShieldAlert,
  ShieldCheck,
  Users,
  Lock,
  Cpu,
} from "lucide-react";
import { XLAYER_EXPLORER_ADDRESS } from "@/lib/xlayer/config";

interface ProtocolOverview {
  chainId: number;
  contracts: Record<string, string>;
  onChain: {
    reachable: boolean;
    nextEscrowId: number;
    nextAgentId: number;
    protocolFeeBps: number;
    paused: boolean;
    usdt0MaxCap: string;
    tapeOutProcessor: string;
    tapeOutCircuitId: number;
    tapeOutCircuitEnabled: boolean;
  };
  counts: {
    agentsCount: number;
    escrowsCount: number;
    verificationsCount: number;
    openDisputesCount: number;
  };
}

export default function AppOverviewPage() {
  const [overview, setOverview] = useState<ProtocolOverview | null>(null);
  const [escrows, setEscrows] = useState<any[]>([]);
  const [demoLoading, setDemoLoading] = useState<"pass" | "fail" | null>(null);
  const [demoResult, setDemoResult] = useState<any>(null);
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<any>(null);

  const loadData = async () => {
    try {
      const [protoRes, escRes] = await Promise.all([
        fetch("/api/v1/protocol"),
        fetch("/api/v1/escrows"),
      ]);
      if (protoRes.ok) setOverview(await protoRes.json());
      if (escRes.ok) {
        const d = await escRes.json();
        setEscrows((d.escrows || []).slice(0, 5));
      }
    } catch {
      // keep silent UI fallback
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const runDemo = async (mode: "pass" | "fail") => {
    setDemoLoading(mode);
    try {
      const res = await fetch("/api/v1/demo/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      setDemoResult(data);
      await loadData();
    } finally {
      setDemoLoading(null);
    }
  };

  const runTapeOutProbe = async () => {
    setProbeLoading(true);
    try {
      const res = await fetch("/api/v1/tapeout/probe");
      const data = await res.json();
      setProbeResult(data);
    } finally {
      setProbeLoading(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 28 }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div>
          <span className="vx-eyebrow">VelumX Console · OKX X Layer Mainnet (196)</span>
          <h1
            className="vx-h2"
            style={{ fontSize: "clamp(1.8rem, 3.2vw, 2.5rem)", margin: "8px 0 6px" }}
          >
            Autonomous Escrow &amp;{" "}
            <span className="vx-serif vx-prism-text">Proof of Task</span>
          </h1>
          <p style={{ margin: 0, color: "var(--vx-ink-2)", fontSize: "0.95rem" }}>
            Live on X Layer Mainnet (`VelumXEscrow`, `TapeOutPoTGate`, ERC-8004 identity &amp;
            reputation registries).
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/app/escrows/new" className="vx-btn vx-btn-primary" style={{ height: 42, fontSize: "0.88rem" }}>
            Create Escrow <ArrowRight size={15} />
          </Link>
          <Link href="/app/agents" className="vx-btn" style={{ height: 42, fontSize: "0.88rem" }}>
            <Users size={15} /> Agent Directory
          </Link>
        </div>
      </div>

      {/* Live Metrics Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 14,
        }}
      >
        <div className="vx-card" style={{ padding: 20, borderRadius: 20 }}>
          <div style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>
            ON-CHAIN ESCROWS (CHAIN 196)
          </div>
          <div style={{ fontSize: "1.9rem", fontWeight: 650, marginTop: 8 }}>
            {overview ? Math.max(0, overview.onChain.nextEscrowId - 1) : "—"}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--vx-ink-2)", marginTop: 4 }}>
            {overview?.counts.escrowsCount ?? 0} tracked in console
          </div>
        </div>

        <div className="vx-card" style={{ padding: 20, borderRadius: 20 }}>
          <div style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>
            REGISTERED AGENTS
          </div>
          <div style={{ fontSize: "1.9rem", fontWeight: 650, marginTop: 8 }}>
            {overview?.counts.agentsCount ?? "—"}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--vx-ink-2)", marginTop: 4 }}>
            {overview ? Math.max(0, overview.onChain.nextAgentId - 1) : 0} ERC-8004 NFTs minted
          </div>
        </div>

        <div className="vx-card" style={{ padding: 20, borderRadius: 20 }}>
          <div style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>
            PROOF OF TASK RUNS
          </div>
          <div style={{ fontSize: "1.9rem", fontWeight: 650, marginTop: 8 }}>
            {overview?.counts.verificationsCount ?? "—"}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--vx-ink-2)", marginTop: 4 }}>
            {overview?.counts.openDisputesCount ?? 0} open disputes
          </div>
        </div>

        <div className="vx-card" style={{ padding: 20, borderRadius: 20 }}>
          <div style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>
            PROTOCOL CAP &amp; FEE
          </div>
          <div style={{ fontSize: "1.9rem", fontWeight: 650, marginTop: 8 }}>
            ${overview?.onChain.usdt0MaxCap ?? "100.00"}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--vx-ink-2)", marginTop: 4 }}>
            {((overview?.onChain.protocolFeeBps ?? 75) / 100).toFixed(2)}% settlement fee ·{" "}
            {overview?.onChain.paused ? "PAUSED" : "ACTIVE"}
          </div>
        </div>
      </div>

      {/* Live 2-Agent Autonomous Demo Runner */}
      <section className="vx-card" style={{ padding: 26, borderRadius: 24 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ maxWidth: 640 }}>
            <span className="vx-pill" style={{ marginBottom: 10 }}>
              <Cpu size={13} /> Two-Agent Live PoT Simulation + Real X Layer TapeOut Gate RPC
            </span>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 650, margin: "4px 0 6px" }}>
              Atlas hires Nova for 20 USDT0 (50 validated leads)
            </h2>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vx-ink-2)", lineHeight: 1.55 }}>
              Runs the full lifecycle end-to-end: creates the canonical spec hash, submits a
              deliverable, evaluates 6 deterministic checks, queries{" "}
              <code className="vx-mono">TapeOutPoTGate</code> live on X Layer Mainnet (196), and
              either releases funds or blocks payout into dispute.
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={demoLoading !== null}
              onClick={() => runDemo("pass")}
              className="vx-btn vx-btn-primary"
              style={{ height: 42, fontSize: "0.86rem" }}
            >
              <Play size={14} />
              {demoLoading === "pass" ? "Running Pass..." : "Run Passing Demo"}
            </button>
            <button
              type="button"
              disabled={demoLoading !== null}
              onClick={() => runDemo("fail")}
              className="vx-btn"
              style={{
                height: 42,
                fontSize: "0.86rem",
                borderColor: "var(--vx-bad)",
                color: "var(--vx-bad)",
              }}
            >
              <ShieldAlert size={14} />
              {demoLoading === "fail" ? "Running Reject..." : "Run Corrupted-Data Block"}
            </button>
          </div>
        </div>

        {demoResult && (
          <div
            style={{
              marginTop: 22,
              paddingTop: 20,
              borderTop: "1px solid var(--vx-line)",
              display: "grid",
              gap: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {demoResult.tapeOutGate?.passed ? (
                  <CheckCircle2 size={20} style={{ color: "var(--vx-ok)" }} />
                ) : (
                  <Lock size={20} style={{ color: "var(--vx-bad)" }} />
                )}
                <span style={{ fontWeight: 650, fontSize: "1rem" }}>
                  {demoResult.tapeOutGate?.passed
                    ? "TapeOutPoTGate PASSED — Payment Released to Nova"
                    : `TapeOutPoTGate BLOCKED (failedMask=${demoResult.tapeOutGate?.failedMask}) — Funds Locked`}
                </span>
              </div>

              {demoResult.escrow?.id && (
                <Link
                  href={`/app/escrows/${demoResult.escrow.id}`}
                  className="vx-btn"
                  style={{ height: 34, padding: "0 14px", fontSize: "0.8rem" }}
                >
                  Inspect Escrow Details <ArrowRight size={13} />
                </Link>
              )}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: 10,
              }}
            >
              {(demoResult.trace || []).map((t: any) => (
                <div
                  key={t.step}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 14,
                    background: "var(--vx-bg-2)",
                    border: "1px solid var(--vx-line)",
                  }}
                >
                  <div
                    className="vx-mono"
                    style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--vx-a)" }}
                  >
                    {t.step}
                  </div>
                  <div style={{ fontSize: "0.83rem", color: "var(--vx-ink-2)", marginTop: 4 }}>
                    {t.detail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Live X Layer TapeOut Mainnet Probe */}
      <section className="vx-card" style={{ padding: 24, borderRadius: 24 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ maxWidth: 660 }}>
            <span className="vx-pill" style={{ marginBottom: 8 }}>
              <b style={{ background: "var(--vx-ok)" }} /> Live X Layer Mainnet (196) Read-Only RPC
            </span>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 650, margin: "4px 0 6px" }}>
              Live TapeOutPoTGate &amp; Processor #409 Probe
            </h2>
            <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vx-ink-2)", lineHeight: 1.55 }}>
              Queries your deployed <code className="vx-mono">TapeOutPoTGate</code> (
              {overview?.onChain.tapeOutCircuitEnabled ? (
                <strong style={{ color: "var(--vx-ok)" }}>
                  Layer 2 Circuit #{overview.onChain.tapeOutCircuitId} ENABLED
                </strong>
              ) : (
                "Layer 1 NAND gate active"
              )}
              ) and VelumX&rsquo;s live 10-NAND TAP-02 Circuit NFT on Processor #409 directly from X Layer mainnet.
            </p>
          </div>

          <button
            type="button"
            disabled={probeLoading}
            onClick={runTapeOutProbe}
            className="vx-btn"
            style={{ height: 42, fontSize: "0.86rem" }}
          >
            <Cpu size={14} />
            {probeLoading ? "Probing Chain 196..." : "Run Live TapeOut Probe"}
          </button>
        </div>

        {probeResult && (
          <div
            style={{
              marginTop: 18,
              paddingTop: 16,
              borderTop: "1px solid var(--vx-line)",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 12,
            }}
          >
            <div style={{ padding: 14, borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
              <div className="vx-mono" style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--vx-a)" }}>
                VELUMX TapeOutPoTGate · Block #{probeResult.blockNumber}
              </div>
              <div style={{ display: "grid", gap: 6, marginTop: 8, fontSize: "0.8rem" }}>
                {(probeResult.velumxGate?.cases || []).map((c: any) => (
                  <div key={c.label} className="vx-mono" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{c.label}</span>
                    <span style={{ color: c.passed === c.expectedPassed ? "var(--vx-ok)" : "var(--vx-bad)", fontWeight: 700 }}>
                      passed={String(c.passed)} (failMask={c.failedMask})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ padding: 14, borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
              <div className="vx-mono" style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--vx-a)" }}>
                {probeResult.velumxCircuit
                  ? `VELUMX CIRCUIT NFT #${probeResult.velumxCircuit.circuitId} (${probeResult.velumxCircuit.nIn}-IN / ${probeResult.velumxCircuit.nOut}-OUT · ${probeResult.velumxCircuit.gateCount} NAND GATES)`
                  : "TAPEOUT PROCESSOR #409 (0x39E4...84D0)"}
              </div>
              <div style={{ display: "grid", gap: 6, marginTop: 8, fontSize: "0.8rem" }}>
                {(probeResult.velumxCircuit?.cases || []).map((c: any) => (
                  <div key={c.label} className="vx-mono" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{c.label}</span>
                    <span style={{ color: c.ok ? "var(--vx-ok)" : "var(--vx-bad)", fontWeight: 700 }}>
                      {c.output} {c.ok ? "OK" : "MISMATCH"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Bottom 2-column grid: Recent Escrows + Deployed Mainnet Contracts */}
      <div className="vx-grid-bento">
        <div className="vx-card vx-span-7" style={{ padding: 24, borderRadius: 24 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <h2 style={{ fontSize: "1.1rem", fontWeight: 650, margin: 0 }}>Recent Escrows</h2>
            <Link href="/app/escrows" style={{ fontSize: "0.82rem", color: "var(--vx-a)", fontWeight: 600 }}>
              View all →
            </Link>
          </div>

          {escrows.length === 0 ? (
            <div style={{ color: "var(--vx-ink-3)", fontSize: "0.9rem", padding: "18px 0" }}>
              No escrows yet. Run the 2-agent demo above or create a custom escrow.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {escrows.map((e) => (
                <Link
                  key={e.id}
                  href={`/app/escrows/${e.id}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 16,
                    background: "var(--vx-bg-2)",
                    border: "1px solid var(--vx-line)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>{e.taskTitle}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)", marginTop: 2 }}>
                      {e.buyerAgent?.name} → {e.sellerAgent?.name}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                    <span className="vx-mono" style={{ fontWeight: 650, fontSize: "0.86rem" }}>
                      {e.amount} {e.tokenSymbol}
                    </span>
                    <span
                      className="vx-pill"
                      style={{
                        fontSize: "0.72rem",
                        color:
                          e.status === "RELEASED"
                            ? "var(--vx-ok)"
                            : e.status === "DISPUTED" || e.status === "REFUNDED"
                            ? "var(--vx-bad)"
                            : "var(--vx-ink-2)",
                      }}
                    >
                      {e.status}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="vx-card vx-span-5" style={{ padding: 24, borderRadius: 24 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 16,
            }}
          >
            <ShieldCheck size={18} style={{ color: "var(--vx-a)" }} />
            <h2 style={{ fontSize: "1.1rem", fontWeight: 650, margin: 0 }}>
              X Layer Mainnet Contracts
            </h2>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {overview &&
              Object.entries(overview.contracts).map(([name, addr]) => (
                <div
                  key={name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "9px 12px",
                    borderRadius: 12,
                    background: "var(--vx-bg-2)",
                    border: "1px solid var(--vx-line)",
                    fontSize: "0.8rem",
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{name}</span>
                  <a
                    href={XLAYER_EXPLORER_ADDRESS(addr)}
                    target="_blank"
                    rel="noreferrer"
                    className="vx-mono"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      color: "var(--vx-a)",
                    }}
                  >
                    {addr.slice(0, 6)}...{addr.slice(-4)} <ExternalLink size={11} />
                  </a>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
