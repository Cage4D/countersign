"use client";
import { NorthwindPanel } from "@/components/index.ts";
import { useDemoMerchantStatus } from "@/lib/queries.ts";
import { useNow } from "@/lib/use-now.ts";

export function NorthwindSite() {
  const q = useDemoMerchantStatus();
  const now = useNow(1000);
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", background: "var(--nw-canvas)", color: "var(--nw-ink)", fontFamily: "var(--font-mono)", fontSize: 13, padding: "var(--space-6) 0" }}>
      <main style={{ flex: 1, maxWidth: 1040, width: "100%", margin: "0 auto" }}>
        {q.data ? <NorthwindPanel status={q.data} now={now || undefined} />
          : <p className="nw-muted" style={{ padding: "0 24px" }}>{q.error ? "status unavailable, retrying…" : "loading…"}</p>}
      </main>
    </div>
  );
}
