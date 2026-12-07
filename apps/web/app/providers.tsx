"use client";
import { useState, type ReactNode } from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { ApiError } from "@/lib/api.ts";
import { wagmiConfig } from "@/lib/wagmi.ts";
import { QuietMotion } from "@/components/QuietMotion.tsx";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    // A 401 anywhere means the session ended: re-check /merchants/me so the console drops back to sign-in.
    const on401 = (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) void qc.invalidateQueries({ queryKey: ["me"], exact: false, refetchType: "active" });
    };
    const qc: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: on401 }),
    mutationCache: new MutationCache({ onError: on401 }),
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        // Don't retry what the API answered on purpose (4xx); do retry network blips and 5xx.
        retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
      },
    },
    });
    return qc;
  });
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={client}><QuietMotion />{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
