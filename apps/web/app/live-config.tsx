"use client";
import { AddressChip } from "@/components/AddressChip.tsx";
import { CashierStatus } from "@/components/CashierStatus.tsx";
import { ErrorCallout } from "@/components/ErrorCallout.tsx";
import { Spinner } from "@/components/icons.tsx";
import { duration } from "@/lib/format.ts";
import { useApiConfig } from "@/lib/queries.ts";

/** Live /v1/config through the same-origin proxy: proves the rewrite works. */
export function LiveConfig() {
  const { data, error, isPending } = useApiConfig();
  return (
    <section className="cb-box" style={{ fontSize: 14 }} aria-live="polite">
      <span className="cb-box__coord cb-coord">LIVE · /v1/config</span>
      {isPending && <p className="cb-muted" style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}><Spinner />Reading the network…</p>}
      {error && <ErrorCallout error={error} />}
      {data && (
        <dl style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: "8px 16px", margin: 0, alignItems: "center" }}>
          <dt className="cb-muted">Network</dt><dd style={{ margin: 0 }} className="t-mono-data">Aevum {data.chainId}</dd>
          <dt className="cb-muted">Registry</dt><dd style={{ margin: 0 }}><AddressChip address={data.addresses.registry} label="registry" /></dd>
          <dt className="cb-muted">tUSD8</dt><dd style={{ margin: 0 }}><AddressChip address={data.addresses.tusd8} label="tUSD8" /></dd>
          <dt className="cb-muted">Payout changes</dt><dd style={{ margin: 0 }}>take {duration(data.routeDelay)}, customers told first</dd>
          <dt className="cb-muted">Cashier</dt><dd style={{ margin: 0 }}><CashierStatus style={{ fontSize: "inherit" }} /></dd>
          <dt className="cb-muted">Mode</dt><dd style={{ margin: 0 }}>{data.demoMode ? "Demo (test funds and nudges on)" : "Standard"}</dd>
        </dl>
      )}
    </section>
  );
}
