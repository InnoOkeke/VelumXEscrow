// Read-only check that the TapeOut processor interface we depend on is live on X Layer mainnet.
// Uses Hashfront's public policy circuit #4 on processor #409 as a known-good reference (see its circuits/README.md).
// No private key, no transaction, no funds.
const { ethers } = require("ethers");

const RPC = process.env.XLAYER_MAINNET_RPC_URL || "https://rpc.xlayer.tech";
const PROCESSOR = "0x39E44DbA62811E87fDe122CA4d6c082568a384D0";
const ABI = ["function eval(uint256 circuitId, bytes input) view returns (bytes)"];

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC);
  const net = await provider.getNetwork();
  if (net.chainId !== 196n) throw new Error(`Expected chain 196, got ${net.chainId}`);
  const processor = new ethers.Contract(PROCESSOR, ABI, provider);
  const cases = [
    ["0x0b", "0x01"], // a1 + a2 + timelockPassed -> allow
    ["0x07", "0x01"], // 3 of 3 approvals, hotfix path -> allow
    ["0x17", "0x00"], // 3 of 3 but frozen -> deny
    ["0x01", "0x00"], // one approval -> deny
  ];
  for (const [input, expected] of cases) {
    const out = await processor.eval(4, input);
    const ok = out === expected;
    console.log(`eval(4, ${input}) = ${out} expected ${expected} ${ok ? "OK" : "MISMATCH"}`);
    if (!ok) process.exitCode = 1;
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
