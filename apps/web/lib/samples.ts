import type { ChequeStatus, ChequeView } from "@chequebook/shared";

/**
 * Sample data for empty states, the home page tiles and the hero. Always labelled as an example where it's shown;
 * never sent anywhere. Render it only after mount (times are local).
 */

/** A made-up key fingerprint: what a key card looks like before you have one. */
export const SAMPLE_PQ_HASH = "0x5e1a7c0d93b2f4e86a1d0c97b3e5f2a48c6d1e09f7b3a5c2d84e6f1a0b9c7d3e" as const;
export const SAMPLE_PAYEE = "Northwind Hosting";
export const SAMPLE_PAYOUT = "0x8c1e3fa9b2d4c6e8f0a1b3c5d7e9f1a2b4c67b93" as const;
export const SAMPLE_AMOUNT = "0.50";

/** `statuses.length` cheques, `everySec` apart from `start` (ms), each cashable for `windowSec`. */
export function sampleCheques(start: number, statuses: ChequeStatus[], everySec = 120, windowSec = 300): ChequeView[] {
  return statuses.map((status, i) => {
    const after = new Date(start + i * everySec * 1000);
    const before = new Date(after.getTime() + windowSec * 1000);
    return {
      i,
      nonce: `0x${(i + 1).toString(16).padStart(64, "0")}`,
      status,
      amount: "500000",
      amountDisplay: SAMPLE_AMOUNT,
      validAfter: String(Math.floor(after.getTime() / 1000)),
      validBefore: String(Math.floor(before.getTime() / 1000)),
      dueAt: after.toISOString(),
      expiresAt: before.toISOString(),
      attempts: status === "CASHED" ? 1 : 0,
      nextAttemptAt: null,
      cashTx: null, cashTxUrl: null, cancelTx: null, cancelTxUrl: null, lastBounceTx: null, lastBounceTxUrl: null, lastRevert: null,
    } satisfies ChequeView;
  });
}
