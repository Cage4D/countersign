"use client";
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSignTypedData } from "wagmi";
import { getAddress, type Hex } from "viem";
import { cancelAuthTypedData, zCancelCheque, type ChequebookView } from "@chequebook/shared";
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

  const one = useCallback(async (i: number, nonce: Hex) => {
    if (!book) return;
    const payer = getAddress(book.payer);
    const typed = cancelAuthTypedData({ authorizer: payer, nonce });
    const sig = toVRS(await withAccess(payer, () => signTypedDataAsync(typed)));
    await api(`/chequebooks/${book.id}/cheques/${i}/cancel`, { body: zCancelCheque.parse(sig) });
  }, [book, signTypedDataAsync, withAccess]);

  const run = useCallback(async (targets: { i: number; nonce: Hex; status: string }[]) => {
    if (!book || !targets.length) return;
    setError(null);
    try {
      for (let n = 0; n < targets.length; n++) {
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
      if (!isUserRejection(e)) console.warn("[chequebook] cancel failed");
    } finally {
      setBusy(null);
      setProgress(null);
      await qc.invalidateQueries({ queryKey: qk.book(book.id) });
    }
  }, [book, one, qc]);

  return { run, busy, progress, error, clearError: () => setError(null) };
}
