"use client";
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSignTypedData, useWriteContract } from "wagmi";
import { getAddress, type Abi, type Hex } from "viem";
import { aevum, cancelAuthTypedData, chequeRegistryAbi, REGISTRY, TX_TYPE, zCancelCheque, type ChequebookView } from "@chequebook/shared";
import { publicClient } from "./chain.ts";
import { api, isApiError } from "./api.ts";
import { isUserRejection } from "./errors.ts";
import { qk } from "./queries.ts";
import { toVRS } from "./sig.ts";
import { useWithWalletAccess } from "./wallet-access.ts";

/**
 * Gasless cancel (spec §5.2): the payer signs a CancelAuthorization; the API submits it.
 * `cancelMany` signs one per cheque with a "Signing i of k" counter and POSTs each.
 */
export function useCancel(book: ChequebookView | undefined) {
  const { signTypedDataAsync } = useSignTypedData();
  const withAccess = useWithWalletAccess();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);
  const [progress, setProgress] = useState<{ i: number; k: number } | null>(null);
  const [error, setError] = useState<{ err: unknown; status?: string } | null>(null);
  /** Cheques whose gasless cancel didn't reach the relayer (it errored): the payer may submit those themselves. */
  const [unsent, setUnsent] = useState<{ i: number; nonce: Hex }[]>([]);
  const { writeContractAsync } = useWriteContract();
  const [self, setSelf] = useState<{ i: number; state: "signing" | "wallet" | "mining" | "mined"; hash?: Hex } | null>(null);

  const one = useCallback(async (i: number, nonce: Hex) => {
    if (!book) return;
    const payer = getAddress(book.payer);
    const typed = cancelAuthTypedData({ authorizer: payer, nonce });
    const sig = toVRS(await withAccess(payer, () => signTypedDataAsync(typed)));
    await api(`/chequebooks/${book.id}/cheques/${i}/cancel`, { body: zCancelCheque.parse(sig) });
  }, [book, signTypedDataAsync, withAccess]);

  const run = useCallback(async (targets: { i: number; nonce: Hex; status: string }[]) => {
    if (!book || !targets.length) return;
    setError(null); setUnsent([]);
    let n = 0;
    try {
      for (; n < targets.length; n++) {
        const t = targets[n];
        setBusy(t.i);
        if (targets.length > 1) setProgress({ i: n + 1, k: targets.length });
        try { await one(t.i, t.nonce); }
        catch (e) {
          // Name the status the API saw ("cheque is CASHING"), not the one this page last showed.
          if (isApiError(e, "CANCEL_NOT_ALLOWED")) { setError({ err: e, status: /cheque is ([A-Z_]+)/.exec(e.message)?.[1] }); continue; }
          throw e;
        }
        await qc.invalidateQueries({ queryKey: qk.book(book.id) });
      }
    } catch (e) {
      setError({ err: e });
      if (!isUserRejection(e)) {
        console.warn("[chequebook] cancel failed");
        // The relayer path failed (busy, unreachable, network): these can still be cancelled from the payer's wallet.
        if (relayerProblem(e)) setUnsent(targets.slice(n).map(t => ({ i: t.i, nonce: t.nonce })));
      }
    } finally {
      setBusy(null);
      setProgress(null);
      await qc.invalidateQueries({ queryKey: qk.book(book.id) });
    }
  }, [book, one, qc]);

  /**
   * Fallback when the relayer is unreachable or slow: the payer signs the same CancelAuthorization and submits it
   * themselves, `registry.cancel(payer, nonce, v, r, s)` (legacy tx, about 78k gas). The registry emits
   * ChequeCancelled and the indexer settles the cheque as usual. If the relayer also gets to it, its simulation
   * reverts (nonce used) and it stops: nothing is cancelled twice and nothing can be charged.
   */
  const submitYourself = useCallback(async (targets: { i: number; nonce: Hex }[]) => {
    if (!book || !targets.length) return;
    setError(null);
    const payer = getAddress(book.payer);
    try {
      for (const t of targets) {
        setSelf({ i: t.i, state: "signing" });
        const sig = toVRS(await withAccess(payer, () => signTypedDataAsync(cancelAuthTypedData({ authorizer: payer, nonce: t.nonce }))));
        setSelf({ i: t.i, state: "wallet" });
        const hash = await writeContractAsync({
          address: REGISTRY, abi: chequeRegistryAbi as Abi, functionName: "cancel", args: [payer, t.nonce, sig.v, sig.r, sig.s],
          chainId: aevum.id, type: TX_TYPE, gas: 150_000n,
        } as Parameters<typeof writeContractAsync>[0]);
        setSelf({ i: t.i, state: "mining", hash });
        const rc = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
        if (rc.status !== "success") throw new Error("reverted");
        setSelf({ i: t.i, state: "mined", hash });
        setUnsent(u => u.filter(x => x.i !== t.i));
      }
    } catch (e) {
      setError({ err: e });
      setSelf(null);
    } finally {
      await qc.invalidateQueries({ queryKey: qk.book(book.id) });
    }
  }, [book, withAccess, signTypedDataAsync, writeContractAsync, qc]);

  return { run, busy, progress, error, clearError: () => setError(null), unsent, submitYourself, self };
}

/** The gasless path itself failed (not the payer, not the cheque): busy, unreachable or an internal error. */
export function relayerProblem(e: unknown): boolean {
  return isApiError(e, "RELAYER_UNAVAILABLE", "INTERNAL", "NETWORK");
}
