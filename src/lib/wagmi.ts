import { http, createConfig, injected } from "wagmi";
import { xLayerMainnet, xLayerTestnet } from "@/lib/xlayer/config";

export const SUPPORTED_EVM_CHAINS = [xLayerMainnet, xLayerTestnet] as const;

export const wagmiConfig = createConfig({
  chains: [xLayerMainnet, xLayerTestnet],
  connectors: [injected()],
  transports: {
    [xLayerMainnet.id]: http("https://rpc.xlayer.tech"),
    [xLayerTestnet.id]: http("https://testrpc.xlayer.tech"),
  },
  ssr: true,
});
