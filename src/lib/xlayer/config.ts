import { defineChain } from "viem";

export const xLayerTestnet = defineChain({
  id: 1952,
  name: "X Layer Testnet",
  nativeCurrency: {
    name: "OKB",
    symbol: "OKB",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ["https://testrpc.xlayer.tech", "https://xlayertestrpc.okx.com"],
    },
  },
  blockExplorers: {
    default: {
      name: "OKLink",
      url: "https://www.oklink.com/xlayer-test",
    },
  },
  testnet: true,
});

export const xLayerMainnet = defineChain({
  id: 196,
  name: "X Layer Mainnet",
  nativeCurrency: {
    name: "OKB",
    symbol: "OKB",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ["https://rpc.xlayer.tech"],
    },
  },
  blockExplorers: {
    default: {
      name: "OKLink",
      url: "https://www.oklink.com/xlayer",
    },
  },
});

export const POT_CHECK_BITS = {
  SCHEMA_VALID: 1,
  COUNT_MET: 2,
  VALIDITY_MET: 4,
  DUPLICATE_RATE_MET: 8,
  HASH_MATCHES: 16,
  BEFORE_DEADLINE: 32,
  ALL_DATA_CHECKS: 63,
} as const;

export const XLAYER_EXPLORER_TX = (txHash: string, testnet = false) =>
  testnet
    ? `https://www.oklink.com/xlayer-test/tx/${txHash}`
    : `https://www.oklink.com/xlayer/tx/${txHash}`;

export const XLAYER_EXPLORER_ADDRESS = (address: string, testnet = false) =>
  testnet
    ? `https://www.oklink.com/xlayer-test/address/${address}`
    : `https://www.oklink.com/xlayer/address/${address}`;

export const XLAYER_DEFAULT_CHAIN = xLayerMainnet;
export const TAPEOUT_PROCESSOR_MAINNET = "0x39E44DbA62811E87fDe122CA4d6c082568a384D0" as const; // processor #409, read-only reference
export const USDT0_MAINNET = "0x779Ded0c9e1022225f8E0630b35a9b54bE713736" as const; // verified on-chain: USD₮0, 6 decimals
