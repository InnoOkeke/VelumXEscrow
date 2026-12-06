const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  const chainId = Number(network.chainId);

  console.log(`Deploying VelumX Escrow contracts with ${deployer.address} on chainId ${chainId}...`);

  // X Layer mainnet (196): use the real USD₮0 token (checked on-chain: symbol USD₮0, 6 decimals). Never deploy TestUSDT there.
  const USDT0_MAINNET = "0x779Ded0c9e1022225f8E0630b35a9b54bE713736";
  let usdtAddress;
  if (chainId === 196) {
    usdtAddress = USDT0_MAINNET;
  } else {
    const TestUSDT = await hre.ethers.getContractFactory("TestUSDT");
    const usdt = await TestUSDT.deploy();
    await usdt.waitForDeployment();
    usdtAddress = await usdt.getAddress();
  }

  const AgentIdentityRegistry = await hre.ethers.getContractFactory("AgentIdentityRegistry");
  const identity = await AgentIdentityRegistry.deploy();
  await identity.waitForDeployment();
  const identityAddress = await identity.getAddress();

  const TapeOutPoTGate = await hre.ethers.getContractFactory("TapeOutPoTGate");
  const gate = await TapeOutPoTGate.deploy();
  await gate.waitForDeployment();
  const gateAddress = await gate.getAddress();

  const VerificationRegistry = await hre.ethers.getContractFactory("VerificationRegistry");
  const verification = await VerificationRegistry.deploy(gateAddress);
  await verification.waitForDeployment();
  const verificationAddress = await verification.getAddress();

  const ReputationRegistry = await hre.ethers.getContractFactory("ReputationRegistry");
  const reputation = await ReputationRegistry.deploy();
  await reputation.waitForDeployment();
  const reputationAddress = await reputation.getAddress();

  const VelumXEscrow = await hre.ethers.getContractFactory("VelumXEscrow");
  const escrow = await VelumXEscrow.deploy(
    identityAddress,
    verificationAddress,
    reputationAddress,
    process.env.VELUMX_FEE_RECIPIENT || deployer.address,
    process.env.VELUMX_ARBITER || deployer.address
  );
  await escrow.waitForDeployment();
  const escrowAddress = await escrow.getAddress();

  // Wire contract permissions
  const wireRepTx = await reputation.setEscrowContract(escrowAddress);
  await wireRepTx.wait();

  // Launch cap: allow only the settlement token, capped per escrow (default 100 tokens at 6 decimals).
  const maxEscrow = BigInt(process.env.VELUMX_MAX_ESCROW_BASE_UNITS || "100000000");
  const limitTx = await escrow.setTokenLimit(usdtAddress, maxEscrow);
  await limitTx.wait();
  console.log(`Token ${usdtAddress} allowed, per-escrow cap ${maxEscrow} base units`);

  const deployment = {
    network: hre.network.name,
    chainId,
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    contracts: {
      StableToken: usdtAddress,
      AgentIdentityRegistry: identityAddress,
      TapeOutPoTGate: gateAddress,
      VerificationRegistry: verificationAddress,
      ReputationRegistry: reputationAddress,
      VelumXEscrow: escrowAddress,
    },
  };

  const outPath = path.join(__dirname, "..", "src", "lib", "xlayer", "deployments.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(deployment, null, 2) + "\n");

  console.log("Deployment complete:", JSON.stringify(deployment, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
