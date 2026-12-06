const fs = require("fs");
const path = require("path");
require("@nomicfoundation/hardhat-toolbox");

function readEnvKey(name) {
  if (process.env[name]) return process.env[name].trim();
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return "";
  const content = fs.readFileSync(envPath, "utf8");
  const match = content.match(new RegExp(`^${name}=(.+)$`, "m"));
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : "";
}

const deployerKey = readEnvKey("XLAYER_DEPLOYER_KEY");
const testnetRpc = readEnvKey("XLAYER_TESTNET_RPC_URL") || "https://testrpc.xlayer.tech";
const mainnetRpc = readEnvKey("XLAYER_MAINNET_RPC_URL") || "https://rpc.xlayer.tech";

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      evmVersion: "cancun",
      viaIR: true,
    },
  },
  paths: {
    sources: "./contracts/xlayer",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    xlayerTestnet: {
      chainId: 1952,
      url: testnetRpc,
      accounts: deployerKey ? [deployerKey] : [],
    },
    xlayerMainnet: {
      chainId: 196,
      url: mainnetRpc,
      accounts: deployerKey ? [deployerKey] : [],
    },
  },
};

