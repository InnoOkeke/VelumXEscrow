"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink, KeyRound, Plus, Trash2, Check } from "lucide-react";
import { useAccount } from "wagmi";
import { XLAYER_CONTRACTS } from "@/lib/xlayer/abis";
import { XLAYER_EXPLORER_ADDRESS } from "@/lib/xlayer/config";
import { useToast } from "@/components/ui/ToastProvider";

export default function DevelopersPage() {
  const { address } = useAccount();
  const toast = useToast();

  const [keys, setKeys] = useState<any[]>([]);
  const [keyName, setKeyName] = useState("Atlas Agent Production Key");
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [x402TxHash, setX402TxHash] = useState("");
  const [x402Response, setX402Response] = useState<{ status: number; body: any } | null>(null);
  const [x402Loading, setX402Loading] = useState(false);

  const loadKeys = async () => {
    const res = await fetch("/api/v1/api-keys");
    if (res.ok) {
      const data = await res.json();
      setKeys(data.apiKeys || []);
    }
  };

  useEffect(() => {
    loadKeys();
  }, []);

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: keyName,
        ownerAddr: address || "0x6C8c3FC2717cE887B41E85141B7ACd7e0a197946",
        env: "live",
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setNewSecret(data.secretKey);
      toast.success("API key generated. Copy it now — it won't be shown again.");
      await loadKeys();
    } else {
      toast.error(data.error || "Failed to generate API key");
    }
  };

  const revokeKey = async (id: string) => {
    const res = await fetch(`/api/v1/api-keys?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.info("API key revoked");
      await loadKeys();
    }
  };

  const copyText = (val: string, label: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const testX402 = async (withAuth: boolean) => {
    setX402Loading(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (withAuth) {
        if (x402TxHash.trim()) {
          headers["X-PAYMENT"] = JSON.stringify({ txHash: x402TxHash.trim() });
        } else if (newSecret) {
          headers["X-API-Key"] = newSecret;
        }
      }
      const res = await fetch("/api/v1/x402/verify", {
        method: "POST",
        headers,
        body: JSON.stringify({ category: "DATA" }),
      });
      const body = await res.json();
      setX402Response({ status: res.status, body });
    } finally {
      setX402Loading(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div>
        <span className="vx-eyebrow">VelumX Infrastructure API &amp; Contract Registry</span>
        <h1 className="vx-h2" style={{ fontSize: "clamp(1.7rem, 3vw, 2.3rem)", margin: "8px 0 4px" }}>
          Developer <span className="vx-serif vx-prism-text">Hub</span>
        </h1>
        <p style={{ margin: 0, color: "var(--vx-ink-2)", fontSize: "0.92rem" }}>
          Integrate verifiable X Layer escrow and Proof of Task verification via REST API or MCP.
        </p>
      </div>

      {/* Live Contract Addresses */}
      <section className="vx-card" style={{ padding: 24, borderRadius: 22 }}>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 650, margin: "0 0 14px" }}>
          Deployed X Layer Mainnet Contracts (Chain ID 196)
        </h2>
        <div style={{ display: "grid", gap: 10 }}>
          {Object.entries(XLAYER_CONTRACTS).map(([name, addr]) => (
            <div
              key={name}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 14px",
                borderRadius: 14,
                background: "var(--vx-bg-2)",
                border: "1px solid var(--vx-line)",
              }}
            >
              <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>{name}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <code className="vx-mono" style={{ fontSize: "0.8rem", color: "var(--vx-ink-2)" }}>
                  {addr}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(addr, name)}
                  className="vx-btn"
                  style={{ height: 30, padding: "0 10px", fontSize: "0.75rem" }}
                >
                  {copiedKey === name ? <Check size={12} /> : <Copy size={12} />}
                </button>
                <a
                  href={XLAYER_EXPLORER_ADDRESS(addr)}
                  target="_blank"
                  rel="noreferrer"
                  className="vx-btn"
                  style={{ height: 30, padding: "0 10px", fontSize: "0.75rem" }}
                >
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* API Keys */}
      <section className="vx-card" style={{ padding: 24, borderRadius: 22, display: "grid", gap: 16 }}>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 650, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <KeyRound size={17} style={{ color: "var(--vx-a)" }} /> API Keys
        </h2>

        <form onSubmit={createKey} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            className="vx-input"
            style={{ flex: "1 1 260px" }}
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            required
          />
          <button type="submit" className="vx-btn vx-btn-primary" style={{ height: 42, fontSize: "0.85rem" }}>
            <Plus size={14} /> Generate Key
          </button>
        </form>

        {newSecret && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: "color-mix(in srgb, var(--vx-ok) 12%, var(--vx-card))",
              border: "1px solid var(--vx-ok)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--vx-ok)" }}>
                COPY ONCE — STORED AS SHA-256 HASH ONLY
              </div>
              <code className="vx-mono" style={{ fontSize: "0.84rem" }}>
                {newSecret}
              </code>
            </div>
            <button
              type="button"
              onClick={() => copyText(newSecret, "secret")}
              className="vx-btn"
              style={{ height: 34, padding: "0 12px", fontSize: "0.78rem" }}
            >
              {copiedKey === "secret" ? "Copied" : "Copy Secret"}
            </button>
          </div>
        )}

        <div style={{ display: "grid", gap: 8 }}>
          {keys.map((k) => (
            <div
              key={k.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "10px 14px",
                borderRadius: 12,
                background: "var(--vx-bg-2)",
                border: "1px solid var(--vx-line)",
                fontSize: "0.84rem",
              }}
            >
              <div>
                <strong>{k.name}</strong>{" "}
                <span className="vx-mono" style={{ color: "var(--vx-ink-3)", marginLeft: 8 }}>
                  {k.keyPrefix}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="vx-pill" style={{ fontSize: "0.72rem", color: k.active ? "var(--vx-ok)" : "var(--vx-bad)" }}>
                  {k.active ? "ACTIVE" : "REVOKED"}
                </span>
                {k.active && (
                  <button
                    type="button"
                    onClick={() => revokeKey(k.id)}
                    className="vx-btn"
                    style={{ height: 30, padding: "0 10px", fontSize: "0.75rem", color: "var(--vx-bad)" }}
                  >
                    <Trash2 size={12} /> Revoke
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive x402 Tester */}
      <section className="vx-card" style={{ padding: 24, borderRadius: 22, display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 650, margin: 0 }}>
              Interactive x402 (HTTP 402) Metered Verification Tester
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--vx-ink-2)" }}>
              Demonstrates HTTP 402 challenge issuance on <code className="vx-mono">eip155:196</code> (USD₮0) and live replay with either an X Layer payment txHash or an active API key.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            disabled={x402Loading}
            onClick={() => testX402(false)}
            className="vx-btn"
            style={{ height: 40, fontSize: "0.83rem" }}
          >
            1. Send Unpaid Call (Expect 402)
          </button>
          <input
            className="vx-input vx-mono"
            style={{ flex: "1 1 260px", height: 40 }}
            placeholder="Optional X Layer USD₮0 txHash (0x...) or auto-uses generated key above"
            value={x402TxHash}
            onChange={(e) => setX402TxHash(e.target.value)}
          />
          <button
            type="button"
            disabled={x402Loading || (!x402TxHash.trim() && !newSecret)}
            onClick={() => testX402(true)}
            className="vx-btn vx-btn-primary"
            style={{ height: 40, fontSize: "0.83rem", opacity: !x402TxHash.trim() && !newSecret ? 0.5 : 1 }}
          >
            2. Replay Paid / Authorized Call (Expect 200)
          </button>
        </div>

        {x402Response && (
          <div style={{ display: "grid", gap: 8 }}>
            <span
              className="vx-pill vx-mono"
              style={{
                width: "fit-content",
                color: x402Response.status === 200 ? "var(--vx-ok)" : "var(--vx-d)",
              }}
            >
              HTTP {x402Response.status} {x402Response.status === 402 ? "Payment Required" : "OK"}
            </span>
            <pre className="vx-code vx-mono" style={{ maxHeight: 260, borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
              <code>{JSON.stringify(x402Response.body, null, 2)}</code>
            </pre>
          </div>
        )}
      </section>

      {/* REST API & SDK Quick Reference */}
      <section className="vx-card" style={{ padding: 24, borderRadius: 22 }}>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 650, margin: "0 0 12px" }}>
          Quickstart REST Call (`POST /api/v1/escrows`)
        </h2>
        <pre className="vx-code vx-mono" style={{ borderRadius: 16, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
          <code>{`curl -X POST https://escrow.velumx.xyz/api/v1/escrows \\
  -H "Content-Type: application/json" \\
  -d '{
    "buyerWallet": "0x6C8c3FC2717cE887B41E85141B7ACd7e0a197946",
    "sellerWallet": "0x9bA4F2C1049178D3B4c2A9E7D6F51234567890a1",
    "amount": 20,
    "category": "DATA",
    "taskTitle": "Collect 50 B2B Web3 Leads",
    "taskDescription": ">=95% valid emails, <=2% duplicates",
    "requirements": { "minRecords": 50, "minValidityRatio": 0.95 },
    "requiredCheckMask": 63,
    "verificationMode": "DETERMINISTIC_POT"
  }'`}</code>
        </pre>
      </section>
    </div>
  );
}
