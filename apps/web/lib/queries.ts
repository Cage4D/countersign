"use client";
import { useQuery } from "@tanstack/react-query";
import type {
  ApiConfig, ChequebookList, ChequebookView, DemoMerchantStatus, MerchantPublic, PlanResponse, ReceiptResponse,
} from "@chequebook/shared";
import { LIVE_CHEQUE_STATUSES } from "@chequebook/shared";
import type { Hex } from "viem";
import { api } from "./api.ts";
import { chequeEventLogIndex } from "./chain.ts";

export const qk = {
  config: ["config"] as const,
  plan: (id: string) => ["plan", id] as const,
  book: (id: string) => ["book", id] as const,
  books: (payer: string) => ["books", payer.toLowerCase()] as const,
  merchant: (id: number) => ["merchant-public", id] as const,
  receipt: (tx: string, log: string) => ["receipt", tx.toLowerCase(), log] as const,
  demoMerchant: ["demo-merchant"] as const,
};

/** GET /v1/config: demoMode gates every DEMO_MODE feature. */
export function useApiConfig() {
  return useQuery({ queryKey: qk.config, queryFn: () => api<ApiConfig>("/config"), staleTime: 5 * 60_000 });
}

export function useDemoMode(): boolean {
  return useApiConfig().data?.demoMode === true;
}

export function usePlan(planId: string, initialData?: PlanResponse, enabled = true) {
  return useQuery({ queryKey: qk.plan(planId), queryFn: () => api<PlanResponse>(`/plans/${encodeURIComponent(planId)}`), refetchInterval: 15_000, initialData, enabled });
}

/** Polled every 4 s while anything is still moving, otherwise every 30 s (spec §5.2). */
export function useBook(id: string) {
  return useQuery({
    queryKey: qk.book(id),
    queryFn: () => api<ChequebookView>(`/chequebooks/${encodeURIComponent(id)}`),
    refetchInterval: q => (q.state.data?.cheques.some(c => LIVE_CHEQUE_STATUSES.includes(c.status)) ? 4_000 : 30_000),
  });
}

export function useBooks(payer: string | undefined) {
  return useQuery({
    queryKey: qk.books(payer ?? ""),
    queryFn: () => api<ChequebookList>(`/chequebooks?payer=${payer}`),
    enabled: !!payer,
    refetchInterval: 30_000,
  });
}

/** Badges and pending route change, for customer notices (every 15 s). */
export function useMerchantPublic(id: number | undefined) {
  return useQuery({
    queryKey: qk.merchant(id ?? 0),
    queryFn: () => api<MerchantPublic>(`/merchants/${id}/public`),
    enabled: !!id,
    refetchInterval: 15_000,
  });
}

export function useReceipt(tx: string, log: string) {
  return useQuery({ queryKey: qk.receipt(tx, log), queryFn: () => api<ReceiptResponse>(`/receipts/${tx}/${log}`), staleTime: 60_000 });
}

export function useDemoMerchantStatus(enabled = true) {
  return useQuery({ queryKey: qk.demoMerchant, queryFn: () => api<DemoMerchantStatus>("/demo-merchant/status"), refetchInterval: 3_000, enabled });
}

/** /r/<tx>/<logIndex> for a cashed cheque, read from the chain once. */
export function useReceiptHref(cashTx: string | null, nonce: string) {
  const q = useQuery({
    queryKey: ["cash-log", cashTx, nonce],
    queryFn: () => chequeEventLogIndex(cashTx as Hex, nonce as Hex),
    enabled: !!cashTx,
    staleTime: Infinity,
  });
  return cashTx && q.data != null ? `/r/${cashTx}/${q.data}` : null;
}
