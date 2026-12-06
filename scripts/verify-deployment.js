// Read-only post-deploy check against X Layer mainnet using src/lib/xlayer/deployments.json. No key needed.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "src", "lib", "xlayer", "deployments.json"), "utf8"));
const provider = new ethers.JsonRpcProvider(process.env.XLAYER_MAINNET_RPC_URL || "https://rpc.xlayer.tech");

const escrowAbi = [
  "function owner() view returns (address)",
  "function pendingOwner() view returns (address)",
  "function arbiter() view returns (address)",
  "function feeRecipient() view returns (address)",
  "function protocolFeeBps() view returns (uint256)",
  "function paused() view returns (bool)",
  "function tokenMaxAmount(address) view returns (uint256)",
  "function REVIEW_WINDOW() view returns (uint256)",
  "function identityRegistry() view returns (address)",
  "function verificationRegistry() view returns (address)",
  "function reputationRegistry() view returns (address)",
];

async function main() {
  const net = await provider.getNetwork();
  console.log("chainId", net.chainId.toString());
  if (net.chainId !== 196n) throw new Error("not mainnet");
  const c = dep.contracts;
  for (const [name, addr] of Object.entries(c)) {
    const code = await provider.getCode(addr);
    console.log(`${name.padEnd(22)} ${addr} code=${(code.length - 2) / 2} bytes ${code.length > 2 ? "OK" : "MISSING"}`);
  }
  const e = new ethers.Contract(c.VelumXEscrow, escrowAbi, provider);
  const rep = new ethers.Contract(c.ReputationRegistry, ["function escrowContract() view returns (address)"], provider);
  console.log("owner          ", await e.owner());
  console.log("arbiter        ", await e.arbiter());
  console.log("feeRecipient   ", await e.feeRecipient());
  console.log("feeBps         ", (await e.protocolFeeBps()).toString());
  console.log("paused         ", await e.paused());
  console.log("USDT0 cap      ", (await e.tokenMaxAmount(c.StableToken)).toString(), "base units");
  console.log("review window  ", (await e.REVIEW_WINDOW()).toString(), "s");
  console.log("registries wired:",
    (await e.identityRegistry()) === c.AgentIdentityRegistry,
    (await e.verificationRegistry()) === c.VerificationRegistry,
    (await e.reputationRegistry()) === c.ReputationRegistry);
  console.log("reputation -> escrow:", (await rep.escrowContract()) === c.VelumXEscrow);

  const gateAbi = [
    "function processor() view returns (address)",
    "function circuitId() view returns (uint256)",
    "function circuitEnabled() view returns (bool)",
    "function evaluateConditionBitmask(uint8 requiredMask, uint8 observedMask) view returns (bool passed, uint8 failedMask)",
  ];
  const gate = new ethers.Contract(c.TapeOutPoTGate, gateAbi, provider);
  const [procAddr, cid, enabled, passRes, failRes] = await Promise.all([
    gate.processor(),
    gate.circuitId(),
    gate.circuitEnabled(),
    gate.evaluateConditionBitmask(63, 63),
    gate.evaluateConditionBitmask(63, 59),
  ]);
  const expectedProc = "0x39E44DbA62811E87fDe122CA4d6c082568a384D0";
  console.log("tapeOut processor:", procAddr, "circuitId:", cid.toString(), "enabled:", enabled);
  console.log("gate(63,63):", passRes[0], Number(passRes[1]), "gate(63,59):", failRes[0], Number(failRes[1]));
  if (
    !enabled ||
    procAddr.toLowerCase() !== expectedProc.toLowerCase() ||
    cid <= 0n ||
    passRes[0] !== true ||
    failRes[0] !== false ||
    Number(failRes[1]) !== 4
  ) {
    throw new Error("TapeOutPoTGate live circuit check failed");
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
