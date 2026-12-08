"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createSiweMessage } from "viem/siwe";
import { useAccount, useSignMessage } from "wagmi";
import { aevum, zSiweVerify } from "@chequebook/shared";
import { api } from "./api.ts";
import { useWithWalletAccess } from "./wallet-access.ts";

export type Session = { address: `0x${string}`; merchantId: number | null; expiresAt: string };
export const SESSION_KEY = ["session"] as const;

/**
 * SIWE (spec §6.1). The domain is this page's host: the API accepts FRONTEND_ORIGIN's host,
 * and the cb_session cookie is first-party because /v1 is proxied through this origin.
 */
export function useSignIn() {
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const withAccess = useWithWalletAccess();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!address) throw new Error("connect a wallet first");
      const { nonce } = await api<{ nonce: string }>("/auth/nonce", { method: "POST", body: {} });
      const message = createSiweMessage({
        domain: window.location.host, address, chainId: aevum.id, nonce, uri: window.location.origin, version: "1",
        statement: "Sign in to Countersign as merchant admin",
      });
      const signature = await withAccess(address, () => signMessageAsync({ message }));
      const body = zSiweVerify.parse({ message, signature });
      return api<Session>("/auth/verify", { body });
    },
    onSuccess: s => qc.setQueryData(SESSION_KEY, s),
  });
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ ok: true }>("/auth/logout", { method: "POST", body: {} }),
    onSettled: () => { qc.setQueryData(SESSION_KEY, null); qc.removeQueries({ queryKey: ["me"] }); },
  });
}

/** Ends every session for this admin, in every browser, including this one (POST /auth/logout-all). */
export function useSignOutEverywhere() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ ok: true }>("/auth/logout-all", { method: "POST", body: {} }),
    // Reset (not just drop) "me": the page refetches it, gets the 401 and shows the sign-in prompt.
    onSuccess: () => { qc.setQueryData(SESSION_KEY, null); return qc.resetQueries({ queryKey: ["me"] }); },
  });
}
