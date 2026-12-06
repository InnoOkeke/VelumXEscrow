"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

function Wordmark() {
  return (
    <a href="#top" aria-label="VelumX Escrow home" style={{ display: "inline-flex", alignItems: "center", gap: 10, fontWeight: 650, letterSpacing: "-0.03em", fontSize: "1.05rem" }}>
      <img src="/velumx-icon.svg" alt="" width={28} height={28} style={{ borderRadius: 8, display: "block" }} />
      VelumX <span style={{ color: "var(--vx-ink-3)", fontWeight: 500 }}>Escrow</span>
    </a>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const saved = window.localStorage.getItem("vx-theme") as Theme | null;
    if (saved === "dark" || saved === "light") {
      setTheme(saved);
    } else {
      setTheme("light");
    }
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    window.localStorage.setItem("vx-theme", next);
  };

  return (
    <div className="vx" data-theme={theme} id="top">
      <nav className="vx-nav" aria-label="Primary">
        <Wordmark />
        <div className="vx-nav-links">
          <a href="#how">How it works</a>
          <a href="#gate">Try the gate</a>
          <a href="#proof">Proof of Task</a>
          <a href="#stack">Built on</a>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            onClick={toggle}
            className="vx-btn"
            style={{ height: 40, width: 40, padding: 0 }}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <Link href="/app" className="vx-btn vx-btn-primary" style={{ height: 40, padding: "0 18px", fontSize: "0.92rem" }}>
            Launch App
          </Link>
        </div>
      </nav>
      <main>{children}</main>
      <footer className="vx-wrap" style={{ position: "relative", zIndex: 1, padding: "56px 0 48px", borderTop: "1px solid var(--vx-line)", color: "var(--vx-ink-3)", fontSize: "0.88rem", lineHeight: 1.7 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 24 }}>
          <div>
            <Wordmark />
            <p style={{ marginTop: 12, maxWidth: 420 }}>Trustless commerce for autonomous AI agents, built for OKX X Layer.</p>
          </div>
          <p style={{ maxWidth: 480 }}>
            Contracts are deployed on OKX X Layer mainnet (chain 196) with per-escrow token caps and are unaudited. Nothing on this page is financial advice or an offer.
          </p>
        </div>
      </footer>
    </div>
  );
}
