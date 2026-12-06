// Read-only: finds the block where an address first has code (binary search), and optionally writes it to .env.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

async function main() {
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "src", "lib", "xlayer", "deployments.json"), "utf8"));
  const addr = dep.contracts.AgentIdentityRegistry; // first VelumX contract deployed in the script after the token
  const provider = new ethers.JsonRpcProvider(process.env.XLAYER_MAINNET_RPC_URL || "https://rpc.xlayer.tech");
  let lo = 0;
  let hi = await provider.getBlockNumber();
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const code = await provider.getCode(addr, mid);
    if (code.length > 2) hi = mid;
    else lo = mid + 1;
  }
  console.log("first block with code:", lo);
  const envPath = path.join(__dirname, "..", ".env");
  for (const f of [envPath]) {
    let t = fs.readFileSync(f, "utf8");
    if (/^VELUMX_DEPLOY_BLOCK=.*$/m.test(t)) {
      t = t.replace(/^VELUMX_DEPLOY_BLOCK=.*$/m, `VELUMX_DEPLOY_BLOCK=${lo}`);
      fs.writeFileSync(f, t);
      console.log("wrote VELUMX_DEPLOY_BLOCK to .env");
    }
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
