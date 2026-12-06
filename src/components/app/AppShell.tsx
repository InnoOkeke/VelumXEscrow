"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Sun, Wallet, LogOut, AlertTriangle, Plus } from "lucide-react";
import { useAccount, useBalance, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { XLAYER_CHAIN_ID } from "@/lib/xlayer/abis";

type Theme = "dark" | "light";

const NAV_ITEMS = [
  { href: "/app", label: "Overview" },
  { href: "/app/escrows", label: "Escrows" },
  { href: "/app/agents", label: "Agents" },
  { href: "/app/developers", label: "Developers" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<Theme>("light");

  const { address, isConnected, chainId } = useAccount();
  const { connectors, connect, isPending: isConnecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const { data: okbBalance } = useBalance({
    address,
    chainId: XLAYER_CHAIN_ID,
  });

  useEffect(() => {
    const saved = window.localStorage.getItem("vx-theme") as Theme | null;
    if (saved === "dark" || saved === "light") {
      setTheme(saved);
    } else {
      setTheme("light");
    }
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    window.localStorage.setItem("vx-theme", next);
  };

  const wrongNetwork = isConnected && chainId !== XLAYER_CHAIN_ID;

  const handleConnect = () => {
    const primary = connectors[0];
    if (primary) {
      connect({ connector: primary, chainId: XLAYER_CHAIN_ID });
    }
  };

  return (
    <div className="vx" data-theme={theme}>
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          borderBottom: "1px solid var(--vx-line)",
          background: "color-mix(in srgb, var(--vx-bg) 90%, transparent)",
          backdropFilter: "blur(14px)",
        }}
      >
        <div
          className="vx-wrap"
          style={{
            height: 68,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                fontWeight: 650,
                letterSpacing: "-0.03em",
                fontSize: "1.02rem",
              }}
            >
              <img
                src="/velumx-icon.svg"
                alt="VelumX Escrow"
                width={28}
                height={28}
                style={{ borderRadius: 8, display: "block" }}
              />
              <span>
                VelumX{" "}
                <span style={{ color: "var(--vx-ink-3)", fontWeight: 500 }}>Escrow</span>
              </span>
            </Link>

            <nav aria-label="Console navigation" style={{ display: "flex", gap: 4 }}>
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/app"
                    ? pathname === "/app"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 999,
                      fontSize: "0.88rem",
                      fontWeight: active ? 600 : 500,
                      background: active ? "var(--vx-card)" : "transparent",
                      color: active ? "var(--vx-ink)" : "var(--vx-ink-3)",
                      border: active ? "1px solid var(--vx-line-2)" : "1px solid transparent",
                    }}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="vx-pill" style={{ fontSize: "0.75rem" }}>
              <b style={{ background: wrongNetwork ? "var(--vx-bad)" : "var(--vx-ok)" }} />
              {wrongNetwork ? "Wrong Network" : "X Layer · 196"}
            </span>

            {wrongNetwork && (
              <button
                type="button"
                onClick={() => switchChain?.({ chainId: XLAYER_CHAIN_ID })}
                className="vx-btn"
                style={{
                  height: 36,
                  padding: "0 12px",
                  fontSize: "0.78rem",
                  borderColor: "var(--vx-bad)",
                  color: "var(--vx-bad)",
                }}
              >
                <AlertTriangle size={14} /> Switch to 196
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="vx-btn"
              style={{ height: 38, width: 38, padding: 0 }}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <Link
              href="/app/escrows/new"
              className="vx-btn"
              style={{ height: 38, padding: "0 14px", fontSize: "0.84rem" }}
            >
              <Plus size={14} /> New Escrow
            </Link>

            {!isConnected ? (
              <button
                type="button"
                onClick={handleConnect}
                disabled={isConnecting}
                className="vx-btn vx-btn-primary"
                style={{ height: 38, padding: "0 16px", fontSize: "0.84rem" }}
              >
                <Wallet size={14} />
                {isConnecting ? "Connecting..." : "Connect Wallet"}
              </button>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span
                  className="vx-pill vx-mono"
                  style={{ fontSize: "0.78rem", padding: "7px 12px" }}
                >
                  {okbBalance ? `${Number(okbBalance.formatted).toFixed(4)} OKB · ` : ""}
                  {address?.slice(0, 6)}...{address?.slice(-4)}
                </span>
                <button
                  type="button"
                  onClick={() => disconnect()}
                  className="vx-btn"
                  style={{ height: 36, width: 36, padding: 0 }}
                  title="Disconnect wallet"
                  aria-label="Disconnect wallet"
                >
                  <LogOut size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="vx-wrap" style={{ paddingTop: 32, paddingBottom: 72 }}>
        {children}
      </main>
    </div>
  );
}
