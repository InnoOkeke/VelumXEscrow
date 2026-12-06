"use client";

import { useMemo, useState } from "react";
import { Reveal } from "./Reveal";

const CHECKS = [
  { bit: 0, label: "Schema is valid", hint: "Every record matches the agreed shape" },
  { bit: 1, label: "Record count met", hint: "At least 50 leads delivered" },
  { bit: 2, label: "Validity threshold met", hint: "95% of emails pass validation" },
  { bit: 3, label: "Duplicate rate under limit", hint: "No more than 2% duplicates" },
  { bit: 4, label: "Hash matches submission", hint: "The file is the file that was committed" },
  { bit: 5, label: "Delivered before deadline", hint: "Timestamp is inside the window" },
] as const;

const FULL = 0b111111;

const bin = (n: number) => n.toString(2).padStart(6, "0");

/**
 * Mirrors the logic of TapeOutPoTGate.evaluateConditionBitmask:
 *   layer 1: for every bit, required => observed
 *   layer 2: a circuit that can only deny
 * This is a browser simulation, not a transaction.
 */
export function GateToy() {
  const [observed, setObserved] = useState<number>(0b110111);
  const [required, setRequired] = useState<number>(FULL);
  const [circuitSaysNo, setCircuitSaysNo] = useState(false);

  const { failedMask, layer1, passed } = useMemo(() => {
    const failed = required & ~observed & FULL;
    const l1 = failed === 0;
    return { failedMask: failed, layer1: l1, passed: l1 && !circuitSaysNo };
  }, [observed, required, circuitSaysNo]);

  const toggleObs = (bit: number) => setObserved((v) => v ^ (1 << bit));
  const toggleReq = (bit: number) => setRequired((v) => v ^ (1 << bit));

  const reset = (all: boolean) => {
    setObserved(all ? FULL : 0);
    setRequired(FULL);
    setCircuitSaysNo(false);
  };

  return (
    <section id="gate" className="vx-section">
      <div className="vx-wrap">
        <Reveal>
          <div style={{ maxWidth: 720 }}>
            <span className="vx-eyebrow">Try the gate</span>
            <h2 className="vx-h2" style={{ margin: "14px 0 18px" }}>
              Flip the checks. <span className="vx-serif vx-prism-text">Watch the money decide.</span>
            </h2>
            <p className="vx-lead">
              This is the release rule from our contract, running in your browser. Tap a check to pass or fail it. Tap “required” to make a check optional for this task.
            </p>
          </div>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="vx-grid-bento" style={{ marginTop: 32 }}>
            <div className="vx-card vx-span-6" style={{ padding: 22 }}>
              <div style={{ display: "grid", gap: 10 }}>
                {CHECKS.map((c) => {
                  const on = (observed >> c.bit) & 1;
                  const req = (required >> c.bit) & 1;
                  return (
                    <div key={c.bit} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button
                        type="button"
                        className="vx-chip"
                        data-on={on ? "true" : "false"}
                        data-req={req ? "true" : "false"}
                        aria-pressed={!!on}
                        onClick={() => toggleObs(c.bit)}
                      >
                        <span className="vx-dot">{on ? "✓" : ""}</span>
                        <span>
                          {c.label}
                          <span style={{ display: "block", fontSize: "0.8rem", color: "var(--vx-ink-3)", fontWeight: 400 }}>{c.hint}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="vx-lock"
                        aria-pressed={!!req}
                        onClick={() => toggleReq(c.bit)}
                        title="Toggle whether this check is required for release"
                      >
                        {req ? "required" : "optional"}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
                <button type="button" className="vx-btn" style={{ height: 40, fontSize: "0.9rem" }} onClick={() => reset(true)}>
                  All pass
                </button>
                <button type="button" className="vx-btn" style={{ height: 40, fontSize: "0.9rem" }} onClick={() => reset(false)}>
                  All fail
                </button>
              </div>
            </div>

            <div className="vx-card vx-span-6" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
              <div className="vx-track" aria-hidden>
                <span style={{ position: "absolute", left: 14, top: 10, fontSize: "0.72rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>BUYER VAULT</span>
                <span style={{ position: "absolute", right: 14, top: 10, fontSize: "0.72rem", color: "var(--vx-ink-3)", fontWeight: 600 }}>SELLER</span>
                <div className="vx-gate" data-open={passed ? "true" : "false"} />
                <div className="vx-track-coin" style={{ left: passed ? "calc(100% - 70px)" : "calc(50% - 26px - 70px)" }}>
                  $
                </div>
              </div>

              <div role="status" aria-live="polite">
                <div
                  style={{
                    fontSize: "clamp(1.6rem, 3vw, 2.2rem)",
                    fontWeight: 600,
                    letterSpacing: "-0.035em",
                    color: passed ? "var(--vx-ok)" : "var(--vx-bad)",
                  }}
                >
                  {passed ? "Released to the seller" : "Funds stay locked"}
                </div>
                <p style={{ color: "var(--vx-ink-2)", margin: "6px 0 0", lineHeight: 1.55 }}>
                  {passed
                    ? "Every required check passed, so the contract is allowed to pay out, minus the protocol fee."
                    : circuitSaysNo && layer1
                      ? "Your checks passed, but the circuit said no. The circuit layer can only make the gate stricter."
                      : "A required check failed. The buyer can wait for a fix, open a dispute, or reclaim the funds after the deadline."}
                </p>
              </div>

              <div className="vx-mono" style={{ fontSize: "0.82rem", display: "grid", gap: 6, color: "var(--vx-ink-2)" }}>
                <div>required &nbsp;{bin(required)}</div>
                <div>observed &nbsp;{bin(observed)}</div>
                <div style={{ color: failedMask ? "var(--vx-bad)" : "var(--vx-ink-2)" }}>failed &nbsp;&nbsp;&nbsp;{bin(failedMask)}</div>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", fontSize: "0.95rem" }}>
                <input type="checkbox" checked={circuitSaysNo} onChange={(e) => setCircuitSaysNo(e.target.checked)} style={{ width: 18, height: 18, accentColor: "var(--vx-a)" }} />
                <span>
                  Pretend the TapeOut circuit says no
                  <span style={{ display: "block", fontSize: "0.8rem", color: "var(--vx-ink-3)" }}>A circuit can block a release. It can never force one.</span>
                </span>
              </label>
            </div>
          </div>
          <p style={{ color: "var(--vx-ink-3)", fontSize: "0.82rem", marginTop: 16 }}>
            Interactive simulation of TapeOutPoTGate (Layer 1 NAND + live 10-NAND Circuit NFT #13 on TapeOut Processor #409) on OKX X Layer mainnet (chain 196).
          </p>
        </Reveal>
      </div>
    </section>
  );
}
