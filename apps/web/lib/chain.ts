import { createPublicClient, decodeEventLog, http, type Hex } from "viem";
import { aevum, chequeRegistryAbi, REGISTRY } from "@chequebook/shared";

/** Read-only client for the browser (HTTPS RPC; allowed by the CSP). */
export const publicClient = createPublicClient({ chain: aevum, transport: http(aevum.rpcUrls.default.http[0]) });

/**
 * The cash event's log index for a cheque, so we can link /r/<tx>/<logIndex>.
 * The API returns cashTx but not the log index; the chain has it.
 */
export async function chequeEventLogIndex(txHash: Hex, nonce: Hex, eventName = "ChequeCashed"): Promise<number | null> {
  const rc = await publicClient.getTransactionReceipt({ hash: txHash });
  for (const log of rc.logs) {
    if (log.address.toLowerCase() !== REGISTRY.toLowerCase()) continue;
    try {
      const d = decodeEventLog({ abi: chequeRegistryAbi, data: log.data, topics: log.topics });
      const args = d.args as { nonce?: Hex };
      if (d.eventName === eventName && args.nonce?.toLowerCase() === nonce.toLowerCase()) return log.logIndex;
    } catch { /* not ours */ }
  }
  return null;
}
