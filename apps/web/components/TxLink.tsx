import type { CSSProperties } from "react";
import { explorerTx, gasDisplay, shortHash } from "@/lib/format.ts";

/**
 * A transaction hash linking to the explorer. Pass `gas` only when it tells a story
 * (registration ~4.0M, PQ payout change ~3.9M, drill reverts); "pending" before the receipt.
 */
export function TxLink({ hash, href, gas, style }: { hash: string; href?: string | null; gas?: string | number | bigint | "pending" | null; style?: CSSProperties }) {
  return (
    <a className="cb-tx" href={href ?? explorerTx(hash)} target="_blank" rel="noreferrer" title={hash} style={style}>
      {shortHash(hash)}
      {gas != null && <span className="cb-tx__gas">{gas === "pending" ? "pending" : gasDisplay(gas)}</span>}
    </a>
  );
}
