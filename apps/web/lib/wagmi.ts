import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { aevum } from "@chequebook/shared";

/**
 * One chain, one connector. Aevum only takes legacy (type 0) transactions: every write passes
 * `type: TX_TYPE` from @chequebook/shared. HTTPS RPC only (no WebSocket).
 */
export const wagmiConfig = createConfig({
  chains: [aevum],
  connectors: [injected({ shimDisconnect: true })],
  transports: { [aevum.id]: http(aevum.rpcUrls.default.http[0]) },
  ssr: true,
});

declare module "wagmi" {
  interface Register { config: typeof wagmiConfig }
}
