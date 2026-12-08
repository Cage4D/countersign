"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { useSignTypedData } from "wagmi";
import { chequeBook, zCreateChequebook, type ChequebookCreated, type PlanResponse } from "@chequebook/shared";
import { zeroAddress, type Address } from "viem";
import { api, isApiError } from "./api.ts";
import { serverNowSec } from "./server-clock.ts";
import { isUserRejection } from "./errors.ts";
import { toVRS } from "./sig.ts";
import { useWithWalletAccess } from "./wallet-access.ts";

export type Phase = "idle" | "signing" | "signed-one" | "paused" | "submitting" | "done" | "error";
type Sig = { v: number; r: `0x${string}`; s: `0x${string}` };

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The API accepts a start up to 60 s in the past; resign a little before that. */
const STALE_AFTER = 45;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Write N cheques: sign each with signTypedData, keep signatures in memory only, and POST the
 * whole book once every cheque is signed. A rejection pauses with the signatures kept; never a partial book.
 */
export function useChequeWriter(plan: PlanResponse | undefined, payer: Address | undefined, initialStart: number | undefined) {
  const { signTypedDataAsync } = useSignTypedData();
  const withAccess = useWithWalletAccess();
  const [startTime, setStartTimeRaw] = useState<number | undefined>(initialStart);
  const [sigs, setSigs] = useState<Record<number, Sig>>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<ChequebookCreated | null>(null);
  /** Set when kept signatures had to be dropped because the start went stale: the book is signed again from now. */
  const [restarted, setRestarted] = useState(false);
  const running = useRef(false);

  if (startTime === undefined && initialStart !== undefined) setStartTimeRaw(initialStart);

  const terms = useMemo(() => plan && ({
    amount: BigInt(plan.amount), interval: BigInt(plan.interval), count: plan.count, cashWindow: BigInt(plan.cashWindow),
  }), [plan]);

  /** Every cheque in the book, from the shared chequeBook(): the dates never come from anywhere else. */
  const cheques = useMemo(() => {
    if (!plan || !terms || startTime === undefined) return [];
    return chequeBook(BigInt(plan.id), terms, payer ?? zeroAddress, BigInt(startTime));
  }, [plan, terms, payer, startTime]);

  const signedCount = Object.keys(sigs).length;

  /** Changing the start (or the payer) changes every nonce, so earlier signatures no longer apply. */
  const setStartTime = useCallback((t: number) => { setStartTimeRaw(t); setSigs({}); setPhase("idle"); setCurrent(0); setError(null); setRestarted(false); }, []);

  const write = useCallback(async () => {
    if (!plan || !terms || !payer || startTime === undefined || running.current) return;
    running.current = true;
    setError(null);
    try {
      let start = startTime;
      let book = cheques;
      let have = sigs;
      // The start went stale while the page sat open, measured on the API's clock (the device's may be off).
      // Nothing signed yet: just move it forward. Signatures kept from before a pause: they name the old start,
      // so the API would refuse the book (BAD_START_TIME) however often it's resent. Drop them and sign again.
      const now = serverNowSec();
      const stale = signedCount === 0 ? start < now + 10 : start < now - STALE_AFTER;
      if (stale) {
        start = now + 30;
        setStartTimeRaw(start);
        book = chequeBook(BigInt(plan.id), terms, payer, BigInt(start));
        if (signedCount > 0) setRestarted(true);
        have = {};
        setSigs({});
      }
      for (const c of book) {
        if (have[c.i]) continue;
        setCurrent(c.i);
        setPhase("signing");
        const signature = await withAccess(payer, () => signTypedDataAsync(c.typedData));
        have = { ...have, [c.i]: toVRS(signature) };
        setSigs(have);
        setPhase("signed-one");
        // Let the dust settle before the wallet asks for the next one.
        await sleep(reducedMotion() ? 250 : 1300);
      }
      setPhase("submitting");
      const body = zCreateChequebook.parse({
        planId: plan.id, payer, startTime: start,
        cheques: book.map(c => ({ i: c.i, ...have[c.i] })),
      });
      const res = await api<ChequebookCreated>("/chequebooks", { body });
      setCreated(res);
      setPhase("done");
    } catch (e) {
      // The API's clock says the start passed: these signatures can never be accepted. Start over from now.
      if (isApiError(e, "BAD_START_TIME")) { setSigs({}); setStartTimeRaw(serverNowSec() + 30); }
      setError(e);
      setPhase(isUserRejection(e) ? "paused" : "error");
    } finally {
      running.current = false;
    }
  }, [plan, terms, payer, startTime, cheques, sigs, signedCount, signTypedDataAsync, withAccess]);

  return { cheques, startTime, setStartTime, sigs, signedCount, phase, current, error, created, restarted, write };
}
