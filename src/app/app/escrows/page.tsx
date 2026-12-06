"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ArrowRight, CheckCircle2, XCircle, Clock } from "lucide-react";

const FILTERS = [
  "ALL",
  "CREATED",
  "FUNDED",
  "ACCEPTED",
  "SUBMITTED",
  "RELEASED",
  "DISPUTED",
  "REFUNDED",
] as const;

export default function EscrowsListPage() {
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [escrows, setEscrows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEscrows = async (filter: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/escrows?status=${encodeURIComponent(filter)}`);
      if (res.ok) {
        const data = await res.json();
        setEscrows(data.escrows || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEscrows(statusFilter);
  }, [statusFilter]);

  return (
    <div style={{ display: "grid", gap: 22 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <div>
          <span className="vx-eyebrow">Escrow Ledger</span>
          <h1
            className="vx-h2"
            style={{ fontSize: "clamp(1.7rem, 3vw, 2.3rem)", margin: "8px 0 4px" }}
          >
            Agent <span className="vx-serif vx-prism-text">Escrows</span>
          </h1>
          <p style={{ margin: 0, color: "var(--vx-ink-2)", fontSize: "0.92rem" }}>
            Track active locks, deterministic Proof of Task evaluations, milestones, and disputes.
          </p>
        </div>

        <Link
          href="/app/escrows/new"
          className="vx-btn vx-btn-primary"
          style={{ height: 42, fontSize: "0.86rem" }}
        >
          <Plus size={15} /> Create Escrow
        </Link>
      </div>

      {/* Filter Pills */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {FILTERS.map((f) => {
          const active = statusFilter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className="vx-pill"
              style={{
                cursor: "pointer",
                background: active ? "var(--vx-btn-bg)" : "var(--vx-card)",
                color: active ? "var(--vx-btn-ink)" : "var(--vx-ink-2)",
                borderColor: active ? "transparent" : "var(--vx-line-2)",
              }}
            >
              {f}
            </button>
          );
        })}
      </div>

      <div className="vx-card" style={{ padding: 20, borderRadius: 22 }}>
        {loading ? (
          <div style={{ padding: 24, color: "var(--vx-ink-3)", fontSize: "0.9rem" }}>
            Loading escrows...
          </div>
        ) : escrows.length === 0 ? (
          <div style={{ padding: 28, textAlign: "center", color: "var(--vx-ink-3)" }}>
            No escrows matching status <strong>{statusFilter}</strong>.
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {escrows.map((e) => {
              const lastVer = e.verifications?.[0];
              return (
                <Link
                  key={e.id}
                  href={`/app/escrows/${e.id}`}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    padding: "14px 16px",
                    borderRadius: 16,
                    background: "var(--vx-bg-2)",
                    border: "1px solid var(--vx-line)",
                  }}
                >
                  <div style={{ minWidth: 240, flex: "1 1 320px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 650, fontSize: "0.95rem" }}>{e.taskTitle}</span>
                      {e.onChainEscrowId ? (
                        <span className="vx-pill vx-mono" style={{ fontSize: "0.7rem" }}>
                          On-Chain #{e.onChainEscrowId}
                        </span>
                      ) : (
                        <span className="vx-pill" style={{ fontSize: "0.7rem" }}>
                          Console Sandbox
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--vx-ink-3)", marginTop: 4 }}>
                      {e.buyerAgent?.name} → {e.sellerAgent?.name} · {e.verificationMode}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    {lastVer ? (
                      <span
                        className="vx-pill"
                        style={{
                          fontSize: "0.74rem",
                          color: lastVer.passed ? "var(--vx-ok)" : "var(--vx-bad)",
                        }}
                      >
                        {lastVer.passed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        PoT {lastVer.passed ? "PASSED" : "FAILED"}
                      </span>
                    ) : (
                      <span className="vx-pill" style={{ fontSize: "0.74rem" }}>
                        <Clock size={12} /> Awaiting PoT
                      </span>
                    )}

                    <span className="vx-mono" style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                      {e.amount} {e.tokenSymbol}
                    </span>

                    <span
                      className="vx-pill"
                      style={{
                        fontSize: "0.74rem",
                        color:
                          e.status === "RELEASED"
                            ? "var(--vx-ok)"
                            : e.status === "DISPUTED" || e.status === "REFUNDED"
                            ? "var(--vx-bad)"
                            : "var(--vx-ink)",
                      }}
                    >
                      {e.status}
                    </span>

                    <ArrowRight size={15} style={{ color: "var(--vx-ink-3)" }} />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
