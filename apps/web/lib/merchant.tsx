"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useWriteContract } from "wagmi";
import type { Abi, Hex } from "viem";
import { aevum, chequeRegistryAbi, REGISTRY, TX_TYPE, type ChequeView, type MerchantPublic, type PlanView } from "@chequebook/shared";
import { KeyCardUnlockDialog, WrongPassphraseError } from "@/components/KeyCardUnlockDialog.tsx";
import { api, isApiError } from "./api.ts";
import { publicClient } from "./chain.ts";
import { pollAfter } from "./poll.ts";
import { keycard, KeyCardError } from "./keycard/client.ts";
import type { KeyCardInfo } from "./keycard/types.ts";

export type Me = MerchantPublic & { admin: `0x${string}`; webhook: { url: string | null; configured: boolean } };
export type MeState = { state: "signed-out" } | { state: "not-merchant" } | { state: "merchant"; me: Me };
export type MerchantBook = { id: string; planId: number; payer: `0x${string}`; startTime: string; createdAt: string; cheques: ChequeView[] };
export type Delivery = {
  id: string; eventId: string; type: string; url: string; attempt: number; status: number | null; ok: boolean;
  error: string | null; nextAttemptAt: string | null; deliveredAt: string | null; createdAt: string;
};

export const mk = {
  me: (addr?: string) => ["me", addr?.toLowerCase() ?? ""] as const,
  plans: ["merchant-data", "plans"] as const,
  books: ["merchant-data", "books"] as const,
  deliveries: ["merchant-data", "deliveries"] as const,
  cards: ["keycards"] as const,
};

/** The session lives in the httpOnly cookie; /merchants/me says whether it's valid and who we are. */
export function useMe() {
  const { address, status } = useAccount();
  return useQuery({
    queryKey: mk.me(address),
    queryFn: async (): Promise<MeState> => {
      try { return { state: "merchant", me: await api<Me>("/merchants/me") }; }
      catch (e) {
        if (isApiError(e, "UNAUTHORIZED")) return { state: "signed-out" };
        if (isApiError(e, "NOT_MERCHANT", "MERCHANT_NOT_FOUND")) return { state: "not-merchant" };
        throw e;
      }
    },
    enabled: status === "connected",
    refetchInterval: q => (q.state.data?.state === "merchant" ? pollAfter(15_000, q.state.error) : false),
  });
}

export function useMyPlans(enabled = true) {
  return useQuery({ queryKey: mk.plans, queryFn: () => api<{ plans: PlanView[] }>("/merchants/me/plans"), enabled, refetchInterval: q => pollAfter(20_000, q.state.error) });
}
export function useMyBooks(enabled = true) {
  return useQuery({ queryKey: mk.books, queryFn: () => api<{ books: MerchantBook[] }>("/merchants/me/chequebooks?limit=50"), enabled, refetchInterval: q => pollAfter(15_000, q.state.error) });
}
export function useDeliveries(enabled = true) {
  return useQuery({ queryKey: mk.deliveries, queryFn: () => api<{ deliveries: Delivery[] }>("/merchants/me/deliveries?limit=50"), enabled, refetchInterval: q => pollAfter(5_000, q.state.error) });
}

/** Key cards stored in this browser (public data only, from the worker). */
export function useKeyCards() {
  return useQuery({ queryKey: mk.cards, queryFn: () => keycard.list(), staleTime: Infinity });
}
export function useCardFor(pqKeyHash: string | undefined): { card: KeyCardInfo | undefined; loading: boolean } {
  const q = useKeyCards();
  return { card: q.data?.find(c => c.pqKeyHash.toLowerCase() === pqKeyHash?.toLowerCase()), loading: q.isPending };
}

export class SigningCancelled extends Error { constructor() { super("cancelled"); this.name = "SigningCancelled"; } }

type SignReq = { pqKeyHash: Hex; digest: Hex; summary: ReactNode; resolve: (s: Hex) => void; reject: (e: unknown) => void };

/**
 * Ask for the passphrase and sign a PQ digest in the worker. Returns the signature only.
 * If the card is still unlocked ("keep unlocked for 5 min"), signs without the dialog.
 */
export function usePqSigner() {
  const [req, setReq] = useState<SignReq | null>(null);
  const [stage, setStage] = useState<"unlocking" | "signing" | null>(null);
  const reqRef = useRef(req);
  reqRef.current = req;
  useEffect(() => () => reqRef.current?.reject(new SigningCancelled()), []);

  const sign = useCallback(async (pqKeyHash: Hex, digest: Hex, summary: ReactNode): Promise<Hex> => {
    if (await keycard.isUnlocked(pqKeyHash)) return keycard.sign(pqKeyHash, digest);
    return new Promise<Hex>((resolve, reject) => setReq({ pqKeyHash, digest, summary, resolve, reject }));
  }, []);

  const dialog = (
    <KeyCardUnlockDialog open={!!req} pqKeyHash={req?.pqKeyHash ?? ""} stage={stage}
      onClose={() => { req?.reject(new SigningCancelled()); setReq(null); }}
      onUnlock={async (pass, keep) => {
        if (!req) return;
        setStage("unlocking");
        try {
          const sig = await keycard.sign(req.pqKeyHash, req.digest, pass, keep);
          req.resolve(sig);
          setReq(null);
        } catch (e) {
          if (e instanceof KeyCardError && e.code === "WRONG_PASSPHRASE") throw new WrongPassphraseError();
          req.reject(e); setReq(null);
        } finally { setStage(null); }
      }}>
      {req?.summary}
    </KeyCardUnlockDialog>
  );
  return { sign, dialog };
}

/** Admin-wallet transactions on the registry: legacy type, wait for the receipt (and revert check). */
export function useRegistryTx() {
  const { writeContractAsync } = useWriteContract();
  const [hash, setHash] = useState<Hex | null>(null);
  const [state, setState] = useState<"idle" | "wallet" | "mining" | "mined" | "error">("idle");
  const [error, setError] = useState<unknown>(null);
  const [gasUsed, setGasUsed] = useState<bigint | null>(null);

  const send = useCallback(async (functionName: string, args: readonly unknown[], gas?: bigint) => {
    setError(null); setHash(null); setGasUsed(null); setState("wallet");
    try {
      const h = await writeContractAsync({
        address: REGISTRY, abi: chequeRegistryAbi as Abi, functionName, args, chainId: aevum.id, type: TX_TYPE, ...(gas ? { gas } : {}),
      } as Parameters<typeof writeContractAsync>[0]);
      setHash(h); setState("mining");
      const rc = await publicClient.waitForTransactionReceipt({ hash: h, timeout: 180_000 });
      setGasUsed(rc.gasUsed);
      if (rc.status !== "success") throw new Error("reverted");
      setState("mined");
      return { hash: h, receipt: rc };
    } catch (e) { setError(e); setState("error"); throw e; }
  }, [writeContractAsync]);

  const reset = () => { setState("idle"); setError(null); setHash(null); setGasUsed(null); };
  return { send, hash, state, error, gasUsed, reset, busy: state === "wallet" || state === "mining" };
}

/** Demo mode: run the relay + index tick now instead of waiting a minute (429s are fine). */
export async function nudge() {
  try { await api("/demo/nudge", { body: {} }); } catch { /* rate-limited or not demo: the cron will catch up */ }
}

export function useInvalidateMe() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["me"] });
}
