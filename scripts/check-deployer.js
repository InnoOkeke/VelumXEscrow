// Read-only: shows the deployer ADDRESS, OKB balance and gas price on X Layer mainnet. Never prints the key.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

function readKey() {
  const env = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
  const m = env.match(/^XLAYER_DEPLOYER_KEY\s*=\s*(.+)$/m);
  if (!m) throw new Error("XLAYER_DEPLOYER_KEY not found in .env");
  const k = m[1].trim().replace(/^["']|["']$/g, "");
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(k)) throw new Error("XLAYER_DEPLOYER_KEY is not a 32-byte hex key");
  return k.startsWith("0x") ? k : "0x" + k;
}

async function main() {
  const wallet = new ethers.Wallet(readKey());
  const provider = new ethers.JsonRpcProvider(process.env.XLAYER_MAINNET_RPC_URL || "https://rpc.xlayer.tech");
  const net = await provider.getNetwork();
  const fee = await provider.getFeeData();
  console.log("chainId:", net.chainId.toString());
  console.log("deployer address:", wallet.address);
  console.log("OKB balance:", ethers.formatEther(await provider.getBalance(wallet.address)));
  console.log("nonce:", await provider.getTransactionCount(wallet.address));
  console.log("gas price (gwei):", ethers.formatUnits(fee.gasPrice ?? 0n, "gwei"));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
