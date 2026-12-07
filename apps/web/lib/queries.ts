"use client";
import { useQuery } from "@tanstack/react-query";
import type { ApiConfig } from "@chequebook/shared";
import { api } from "./api.ts";

export const qk = {
  config: ["config"] as const,
};

/** GET /v1/config: demoMode gates every DEMO_MODE feature. */
export function useApiConfig() {
  return useQuery({ queryKey: qk.config, queryFn: () => api<ApiConfig>("/config"), staleTime: 5 * 60_000 });
}

export function useDemoMode(): boolean {
  return useApiConfig().data?.demoMode === true;
}
