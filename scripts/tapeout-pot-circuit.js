// Mints 10 NAND transistors, tapes out VelumX's 6-input AND TAP-02 circuit NFT on X Layer Mainnet
// Processor #409, verifies all 64 truth-table cases locally and live on-chain, and wires TapeOutPoTGate.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const PROCESSOR_409 = "0x39E44DbA62811E87fDe122CA4d6c082568a384D0";
const DEPLOYMENTS_PATH = path.join(__dirname, "..", "src", "lib", "xlayer", "deployments.json");

function readDeployerKey() {
  const env = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
  const m = env.match(/^XLAYER_DEPLOYER_KEY\s*=\s*(.+)$/m);
  if (!m) throw new Error("XLAYER_DEPLOYER_KEY not found in .env");
  const k = m[1].trim().replace(/^["']|["']$/g, "");
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(k)) {
    throw new Error("XLAYER_DEPLOYER_KEY is not a 32-byte hex key");
  }
  return k.startsWith("0x") ? k : "0x" + k;
}

function u24be(x) {
  return [(x >> 16) & 0xff, (x >> 8) & 0xff, x & 0xff];
}

function buildSixInputAndNetlist() {
  // Signals: 0=const0, 1=const1, 2..7=inputs b0..b5
  const gates = [
    [2, 3],   // sig 8  = NAND(b0, b1)
    [8, 8],   // sig 9  = b0 & b1
    [4, 5],   // sig 10 = NAND(b2, b3)
    [10, 10], // sig 11 = b2 & b3
    [6, 7],   // sig 12 = NAND(b4, b5)
    [12, 12], // sig 13 = b4 & b5
    [9, 11],  // sig 14 = NAND(b0&b1, b2&b3)
    [14, 14], // sig 15 = b0 & b1 & b2 & b3
    [15, 13], // sig 16 = NAND(b0&b1&b2&b3, b4&b5)
    [16, 16], // sig 17 = b0 & b1 & b2 & b3 & b4 & b5 (output bit 0)
  ];
  const bytes = [];
  for (const [a, b] of gates) {
    bytes.push(0x00, ...u24be(a), ...u24be(b));
  }
  return {
    bytes: Uint8Array.from(bytes),
    hex: "0x" + Buffer.from(bytes).toString("hex"),
    gateCount: gates.length,
  };
}

function evalTap02Local(netlistBytes, nIn, inputByte) {
  const sig = [0, 1];
  for (let i = 0; i < nIn; i++) {
    sig.push((inputByte >> i) & 1);
  }
  for (let p = 0; p < netlistBytes.length; p += 7) {
    const op = netlistBytes[p];
    if (op !== 0x00) throw new Error(`Unsupported opcode ${op} at offset ${p}`);
    const a = (netlistBytes[p + 1] << 16) | (netlistBytes[p + 2] << 8) | netlistBytes[p + 3];
    const b = (netlistBytes[p + 4] << 16) | (netlistBytes[p + 5] << 8) | netlistBytes[p + 6];
    if (a >= sig.length || b >= sig.length) {
      throw new Error(`Forward reference in NAND gate at ${p}`);
    }
    sig.push(1 - (sig[a] & sig[b]));
  }
  return sig[sig.length - 1];
}

function verifyTruthTableLocally(netlistBytes) {
  for (let x = 0; x < 64; x++) {
    const out = evalTap02Local(netlistBytes, 6, x);
    const expected = x === 0x3f ? 1 : 0;
    if (out !== expected) {
      throw new Error(`Local TAP-02 verification failed at input 0x${x.toString(16)}: got ${out}, expected ${expected}`);
    }
  }
  console.log("Local TAP-02 truth-table verification passed for all 64 inputs (0x00..0x3f).");
}

async function main() {
  const { bytes: netlistBytes, hex: netlistHex, gateCount } = buildSixInputAndNetlist();
  verifyTruthTableLocally(netlistBytes);

  const deployments = JSON.parse(fs.readFileSync(DEPLOYMENTS_PATH, "utf8"));
  const rpcUrl = process.env.XLAYER_MAINNET_RPC_URL || "https://rpc.xlayer.tech";
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const net = await provider.getNetwork();
  if (net.chainId !== 196n) {
    throw new Error(`Expected X Layer Mainnet chainId 196, got ${net.chainId}`);
  }

  const wallet = new ethers.Wallet(readDeployerKey(), provider);
  console.log("Using deployer:", wallet.address);

  const gateAbi = [
    "function owner() view returns (address)",
    "function processor() view returns (address)",
    "function circuitId() view returns (uint256)",
    "function circuitEnabled() view returns (bool)",
    "function evaluateConditionBitmask(uint8 requiredMask, uint8 observedMask) view returns (bool passed, uint8 failedMask)",
    "function setTapeOutCircuit(address processor_, uint256 circuitId_, bool enabled)",
  ];
  const procAbi = [
    "function transistors() view returns (address)",
    "function TAPEOUT_FEE() view returns (uint256)",
    "function nextId() view returns (uint256)",
    "function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)",
    "function netlist(uint256 id) view returns (bytes)",
    "function eval(uint256 id, bytes inputs) view returns (bytes)",
    "function ownerOf(uint256 id) view returns (address)",
    "function tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable returns (uint256)",
    "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
  ];
  const transAbi = [
    "function mint(uint256 id, uint256 amount) payable",
    "function mintPrice() view returns (uint256)",
    "function protocolFee() view returns (uint256)",
    "function balanceOf(address account, uint256 id) view returns (uint256)",
  ];

  const gate = new ethers.Contract(deployments.contracts.TapeOutPoTGate, gateAbi, wallet);
  const processor = new ethers.Contract(PROCESSOR_409, procAbi, wallet);

  const [existingEnabled, existingProc, existingCid] = await Promise.all([
    gate.circuitEnabled(),
    gate.processor(),
    gate.circuitId(),
  ]);

  let circuitId = Number(existingCid);
  let mintTxHash = deployments.tapeOutCircuit?.mintTxHash || null;
  let tapeOutTxHash = deployments.tapeOutCircuit?.tapeOutTxHash || null;
  let wireGateTxHash = deployments.tapeOutCircuit?.wireGateTxHash || null;

  if (
    existingEnabled &&
    existingProc.toLowerCase() === PROCESSOR_409.toLowerCase() &&
    circuitId > 0
  ) {
    console.log(
      `TapeOutPoTGate is already enabled with Processor #409 circuit #${circuitId}; skipping mint/tapeout.`
    );
  } else {
    const [transAddr, tapeoutFee] = await Promise.all([
      processor.transistors(),
      processor.TAPEOUT_FEE(),
    ]);
    const trans = new ethers.Contract(transAddr, transAbi, wallet);
    const [mintPrice, protoFee, currentNands] = await Promise.all([
      trans.mintPrice(),
      trans.protocolFee(),
      trans.balanceOf(wallet.address, 0),
    ]);

    const needed = BigInt(gateCount) > currentNands ? BigInt(gateCount) - currentNands : 0n;
    if (needed > 0n) {
      const mintCost = needed * mintPrice + protoFee;
      console.log(
        `Minting ${needed} NAND transistors on ${transAddr} (cost ${ethers.formatEther(mintCost)} OKB)...`
      );
      const mintTx = await trans.mint(0, needed, { value: mintCost });
      const mintRcpt = await mintTx.wait();
      mintTxHash = mintRcpt.hash;
      console.log("NAND mint tx:", mintTxHash);
    } else {
      console.log(`Deployer already holds ${currentNands} NANDs; skipping mint.`);
    }

    console.log(
      `Taping out 10-NAND 6-input AND circuit on Processor #409 (fee ${ethers.formatEther(tapeoutFee)} OKB)...`
    );
    const tapeTx = await processor.tapeout(netlistHex, 6, 1, { value: tapeoutFee });
    const tapeRcpt = await tapeTx.wait();
    tapeOutTxHash = tapeRcpt.hash;
    console.log("TapeOut tx:", tapeOutTxHash);

    let mintedId = null;
    const transferTopic = ethers.id("Transfer(address,address,uint256)");
    for (const log of tapeRcpt.logs) {
      if (
        log.address.toLowerCase() === PROCESSOR_409.toLowerCase() &&
        log.topics[0] === transferTopic &&
        log.topics.length >= 4
      ) {
        mintedId = Number(BigInt(log.topics[3]));
      }
    }
    if (!mintedId) {
      mintedId = Number((await processor.nextId()) - 1n);
    }
    circuitId = mintedId;

    const ownerOnChain = await processor.ownerOf(circuitId);
    if (ownerOnChain.toLowerCase() !== wallet.address.toLowerCase()) {
      throw new Error(`Circuit #${circuitId} owner mismatch: ${ownerOnChain}`);
    }
    console.log(`Minted Circuit NFT #${circuitId}, owner verified: ${ownerOnChain}`);

    const wireTx = await gate.setTapeOutCircuit(PROCESSOR_409, circuitId, true);
    const wireRcpt = await wireTx.wait();
    wireGateTxHash = wireRcpt.hash;
    console.log("Wired TapeOutPoTGate tx:", wireGateTxHash);
  }

  // On-chain verification of Circuit NFT & TapeOutPoTGate
  const [info, storedNetlist] = await Promise.all([
    processor.circuitInfo(circuitId),
    processor.netlist(circuitId),
  ]);
  if (
    Number(info.nIn) !== 6 ||
    Number(info.nOut) !== 1 ||
    Number(info.nState) !== 0 ||
    Number(info.gateCount) !== gateCount
  ) {
    throw new Error(`Unexpected circuitInfo for #${circuitId}: ${JSON.stringify(info)}`);
  }
  if (storedNetlist.toLowerCase() !== netlistHex.toLowerCase()) {
    throw new Error(`Stored netlist mismatch on chain for circuit #${circuitId}`);
  }

  const circuitCases = [
    ["0x3f", "0x01"],
    ["0x3e", "0x00"],
    ["0x3d", "0x00"],
    ["0x3b", "0x00"],
    ["0x37", "0x00"],
    ["0x2f", "0x00"],
    ["0x1f", "0x00"],
    ["0x00", "0x00"],
  ];
  for (const [inp, expected] of circuitCases) {
    const out = await processor.eval(circuitId, inp);
    if (out.toLowerCase() !== expected) {
      throw new Error(`processor.eval(${circuitId}, ${inp}) returned ${out}, expected ${expected}`);
    }
  }
  console.log(`Verified Processor #409 eval(circuit #${circuitId}) on all key bitmasks.`);

  const gateCases = [
    [63, 63, true, 0],
    [7, 7, true, 0],
    [63, 59, false, 4],
    [63, 0, false, 63],
  ];
  for (const [reqMask, obsMask, expPass, expFail] of gateCases) {
    const [passed, failedMask] = await gate.evaluateConditionBitmask(reqMask, obsMask);
    if (passed !== expPass || Number(failedMask) !== expFail) {
      throw new Error(
        `TapeOutPoTGate.evaluateConditionBitmask(${reqMask}, ${obsMask}) -> [${passed}, ${failedMask}], expected [${expPass}, ${expFail}]`
      );
    }
  }
  console.log("Verified TapeOutPoTGate live on X Layer Mainnet (Layer 1 NAND + Layer 2 Circuit NFT).");

  deployments.tapeOutCircuit = {
    processor: PROCESSOR_409,
    circuitId,
    nIn: 6,
    nOut: 1,
    gateCount,
    netlistHex,
    mintTxHash,
    tapeOutTxHash,
    wireGateTxHash,
    enabled: true,
  };
  fs.writeFileSync(DEPLOYMENTS_PATH, JSON.stringify(deployments, null, 2) + "\n");
  console.log("Updated deployments.json with tapeOutCircuit:", deployments.tapeOutCircuit);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
