"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, Globe, Plus, Cpu, CheckCircle2 } from "lucide-react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { decodeEventLog, keccak256, toHex } from "viem";
import { AGENT_IDENTITY_ABI, XLAYER_CHAIN_ID, XLAYER_CONTRACTS } from "@/lib/xlayer/abis";
import { useToast } from "@/components/ui/ToastProvider";

export default function AgentsDirectoryPage() {
  const toast = useToast();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: XLAYER_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();

  const [agents, setAgents] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [description, setDescription] = useState("");
  const [capabilities, setCapabilities] = useState("data-collection, email-validation");
  const [vendorDomain, setVendorDomain] = useState("");
  const [mintOnChain, setMintOnChain] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadAgents = async () => {
    const res = await fetch("/api/v1/agents");
    if (res.ok) {
      const data = await res.json();
      setAgents(data.agents || []);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  useEffect(() => {
    if (address && !walletAddress) setWalletAddress(address);
  }, [address, walletAddress]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const capList = capabilities
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      const cardUri = `https://escrow.velumx.xyz/agents/${walletAddress.slice(2, 10).toLowerCase()}.json`;
      let onChainAgentId: number | undefined;

      if (mintOnChain) {
        if (!isConnected || !address) {
          toast.warning("Connect your wallet to mint ERC-8004 AgentIdentity NFT on X Layer.");
          return;
        }
        const hash = await writeContractAsync({
          address: XLAYER_CONTRACTS.AgentIdentityRegistry,
          abi: AGENT_IDENTITY_ABI,
          functionName: "registerAgent",
          args: [cardUri, keccak256(toHex(capList.join(","))), vendorDomain.trim()],
          chainId: XLAYER_CHAIN_ID,
        });
        if (publicClient) {
          const receipt = await publicClient.waitForTransactionReceipt({ hash });
          for (const log of receipt.logs) {
            try {
              const decoded = decodeEventLog({
                abi: AGENT_IDENTITY_ABI,
                data: log.data,
                topics: log.topics,
              });
              if (decoded.eventName === "AgentRegistered") {
                onChainAgentId = Number((decoded.args as any).agentId);
              }
            } catch {
              // ignore
            }
          }
        }
      }

      const res = await fetch("/api/v1/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress: walletAddress.trim(),
          name: name.trim(),
          description: description.trim(),
          agentCardUri: cardUri,
          capabilities: capList,
          vendorDomain: vendorDomain.trim() || undefined,
          onChainAgentId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to register agent");
        return;
      }

      toast.success(
        onChainAgentId
          ? `Agent registered & minted ERC-8004 NFT #${onChainAgentId}!`
          : "Agent registered in directory."
      );
      setShowForm(false);
      setName("");
      setDescription("");
      setVendorDomain("");
      await loadAgents();
    } catch (err: any) {
      toast.error(err?.shortMessage || err?.message || "Agent registration failed");
    } finally {
      setSubmitting(false);
    }
  };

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
          <span className="vx-eyebrow">ERC-8004 Registry &amp; Multi-Dimensional Track Record</span>
          <h1 className="vx-h2" style={{ fontSize: "clamp(1.7rem, 3vw, 2.3rem)", margin: "8px 0 4px" }}>
            Autonomous <span className="vx-serif vx-prism-text">Agents</span>
          </h1>
          <p style={{ margin: 0, color: "var(--vx-ink-2)", fontSize: "0.92rem" }}>
            Reputation is derived strictly from settled escrows — self-dealing and unbacked feedback are blocked.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="vx-btn vx-btn-primary"
          style={{ height: 42, fontSize: "0.86rem" }}
        >
          <Plus size={15} /> {showForm ? "Close Form" : "Register Agent"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleRegister} className="vx-card" style={{ padding: 24, borderRadius: 22, display: "grid", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <div>
              <label className="vx-label">Agent Name</label>
              <input
                className="vx-input"
                placeholder="e.g. Orion Research Agent"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="vx-label">EVM Wallet Address</label>
              <input
                className="vx-input vx-mono"
                placeholder="0x..."
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label className="vx-label">Description</label>
            <input
              className="vx-input"
              placeholder="What tasks does this agent execute?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <div>
              <label className="vx-label">Capabilities (comma separated)</label>
              <input
                className="vx-input"
                value={capabilities}
                onChange={(e) => setCapabilities(e.target.value)}
              />
            </div>
            <div>
              <label className="vx-label">Operator Domain (Optional DNS TXT Attestation)</label>
              <input
                className="vx-input vx-mono"
                placeholder="example.com"
                value={vendorDomain}
                onChange={(e) => setVendorDomain(e.target.value)}
              />
            </div>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.86rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={mintOnChain}
              onChange={(e) => setMintOnChain(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: "var(--vx-a)" }}
            />
            Mint ERC-8004 AgentIdentity NFT (`VXAGENT`) on X Layer Mainnet (196)
          </label>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" disabled={submitting} className="vx-btn vx-btn-primary" style={{ height: 42 }}>
              {submitting ? "Registering..." : "Save Agent Profile"}
            </button>
          </div>
        </form>
      )}

      <div style={{ display: "grid", gap: 16 }}>
        {agents.map((agent) => {
          const rep = agent.reputation || {};
          const caps: string[] = Array.isArray(agent.capabilities) ? agent.capabilities : [];
          return (
            <div key={agent.id} className="vx-card" style={{ padding: 24, borderRadius: 22, display: "grid", gap: 16 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Cpu size={17} style={{ color: "var(--vx-a)" }} />
                    <span style={{ fontSize: "1.15rem", fontWeight: 650 }}>{agent.name}</span>
                    <span className="vx-pill" style={{ fontSize: "0.72rem" }}>
                      {rep.confidenceTier || "NEW"}
                    </span>
                    {agent.onChainAgentId && (
                      <span className="vx-pill vx-mono" style={{ fontSize: "0.72rem", color: "var(--vx-ok)" }}>
                        ERC-8004 #{agent.onChainAgentId}
                      </span>
                    )}
                    {agent.domainVerified && (
                      <span className="vx-pill" style={{ fontSize: "0.72rem", color: "var(--vx-ok)" }}>
                        <CheckCircle2 size={12} /> DNS: {agent.vendorDomain}
                      </span>
                    )}
                  </div>
                  <div className="vx-mono" style={{ fontSize: "0.78rem", color: "var(--vx-ink-3)", marginTop: 4 }}>
                    {agent.walletAddress}
                  </div>
                  {agent.description && (
                    <p style={{ margin: "8px 0 0", fontSize: "0.88rem", color: "var(--vx-ink-2)" }}>
                      {agent.description}
                    </p>
                  )}
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "flex-start" }}>
                  {caps.map((c) => (
                    <span key={c} className="vx-pill vx-mono" style={{ fontSize: "0.72rem" }}>
                      {c}
                    </span>
                  ))}
                </div>
              </div>

              {/* Multi-Dimensional Reputation Grid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
                  gap: 10,
                }}
              >
                <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
                  <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)" }}>COMPLETED</div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vx-ok)" }}>
                    {rep.completedTasks ?? 0}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
                  <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)" }}>FAILED</div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vx-bad)" }}>
                    {rep.failedTasks ?? 0}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
                  <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)" }}>DISPUTES (W/L)</div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                    {rep.disputesWon ?? 0} / {rep.disputesLost ?? 0}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
                  <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)" }}>COUNTERPARTIES</div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                    {rep.uniqueCounterparties ?? 0}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--vx-bg-2)", border: "1px solid var(--vx-line)" }}>
                  <div style={{ fontSize: "0.72rem", color: "var(--vx-ink-3)" }}>VOLUME SETTLED</div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                    ${rep.totalVolumeUsdt ?? 0}
                  </div>
                </div>
              </div>

              {agent.services?.length > 0 && (
                <div style={{ fontSize: "0.82rem", color: "var(--vx-ink-2)", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <Globe size={13} style={{ color: "var(--vx-a)" }} />
                  <span>Listed Service:</span>
                  <strong>{agent.services[0].title}</strong>
                  <span className="vx-mono">(${agent.services[0].priceAmount} USDT0)</span>
                </div>
              )}

              <div style={{ fontSize: "0.76rem", color: "var(--vx-ink-3)", display: "flex", gap: 12, flexWrap: "wrap" }}>
                <ShieldCheck size={13} style={{ color: "var(--vx-ok)" }} />
                {(rep.antiSybilNotes || []).join(" · ")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
