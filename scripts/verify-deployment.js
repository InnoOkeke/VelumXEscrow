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
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
