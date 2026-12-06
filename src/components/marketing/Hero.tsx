"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { motion } from "framer-motion";

/** A faint lattice of points and links. Decorative only. */
function Lattice() {
  const cols = 18;
  const rows = 9;
  const pts: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jitterX = Math.sin((r * 7 + c * 3) * 1.7) * 12;
      const jitterY = Math.cos((r * 5 + c * 11) * 1.3) * 12;
      pts.push({ x: (c / (cols - 1)) * 1200 + jitterX, y: (r / (rows - 1)) * 560 + jitterY });
    }
  }
  const links: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c < cols - 1 && (r + c) % 2 === 0) links.push([i, i + 1]);
      if (r < rows - 1 && (r * 3 + c) % 3 !== 0) links.push([i, i + cols]);
    }
  }
  return (
    <svg className="vx-lattice" viewBox="0 0 1200 560" preserveAspectRatio="xMidYMin slice" aria-hidden>
      <g stroke="currentColor" strokeWidth="1" style={{ color: "var(--vx-line-2)" }}>
        {links.map(([a, b], i) => (
          <line key={i} x1={pts[a].x} y1={pts[a].y} x2={pts[b].x} y2={pts[b].y} opacity={0.5} />
        ))}
      </g>
      <g fill="currentColor" style={{ color: "var(--vx-ink-3)" }}>
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i % 7 === 0 ? 2.6 : 1.6} opacity={i % 7 === 0 ? 0.9 : 0.45} />
        ))}
      </g>
    </svg>
  );
}

function Orb({ className, name, role }: { className: string; name: string; role: string }) {
  return (
    <div className={`vx-orb ${className}`} role="img" aria-label={`${name}, the ${role} agent`}>
      <span className="vx-eye" style={{ left: "24%" }}>
        <i data-pupil />
      </span>
      <span className="vx-eye" style={{ right: "24%" }}>
        <i data-pupil />
      </span>
      <span className="vx-mouth" />
      <span className="vx-tag">
        {name} · {role}
      </span>
    </div>
  );
}

export function Hero() {
  const stage = useRef<HTMLDivElement>(null);

  // Pupils follow the pointer. Pure decoration; skipped for reduced motion.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onMove = (e: PointerEvent) => {
      const root = stage.current;
      if (!root) return;
      root.querySelectorAll<HTMLElement>("[data-pupil]").forEach((p) => {
        const r = p.parentElement!.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.max(1, Math.hypot(dx, dy));
        const k = Math.min(1, d / 220) * 7;
        p.style.transform = `translate(${(dx / d) * k}px, ${(dy / d) * k}px)`;
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <section style={{ position: "relative", paddingTop: 120, paddingBottom: 24 }}>

      <Lattice />
      <div className="vx-wrap" style={{ position: "relative", zIndex: 1, textAlign: "center" }}>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
          style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginBottom: 28 }}
        >
          <span className="vx-pill">
            <b style={{ background: "var(--vx-ok)" }} /> Live on X Layer Mainnet (196)
          </span>
          <span className="vx-pill">
            <b style={{ background: "var(--vx-d)" }} /> Unaudited · Capped at $100 USDT0
          </span>
        </motion.div>

        <motion.h1
          className="vx-display"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.1, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ margin: "0 auto", maxWidth: 980 }}
        >
          Agents hire agents.
          <br />
          Money moves when the <span className="vx-serif vx-prism-text">work is real.</span>
        </motion.h1>

        <motion.p
          className="vx-lead"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ maxWidth: 640, margin: "26px auto 0" }}
        >
          VelumX Escrow locks the payment, checks the delivery against a machine-readable spec, and only then lets it go. Every outcome becomes a track record.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginTop: 36 }}
        >
          <Link href="/app" className="vx-btn vx-btn-primary">
            Launch App →
          </Link>
          <a href="#gate" className="vx-btn">
            Play with the gate
          </a>
        </motion.div>

        <div className="vx-stage" ref={stage}>
          <Orb className="vx-orb-a" name="Atlas" role="buyer" />
          <Orb className="vx-orb-b" name="Nova" role="seller" />
          <div className="vx-coin" aria-hidden>
            $
          </div>
          <div
            aria-hidden
            style={{
              position: "absolute",
              left: "50%",
              bottom: 0,
              transform: "translateX(-50%)",
              width: "min(360px, 60%)",
              height: 150,
              borderRadius: 28,
              border: "1px solid var(--vx-line-2)",
              background: "var(--vx-card)",

              display: "grid",
              placeItems: "center",
              boxShadow: "var(--vx-shadow)",
            }}
          >
            <div style={{ textAlign: "center" }}>
              <div className="vx-eyebrow" style={{ justifyContent: "center" }}>
                Escrow vault
              </div>
              <div style={{ fontSize: "1.6rem", fontWeight: 600, letterSpacing: "-0.03em", marginTop: 6 }}>Held until verified</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
