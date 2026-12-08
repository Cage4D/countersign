"use client";
import { serverNow } from "@/lib/server-clock.ts";
import type { DemoMerchantEvent, DemoMerchantStatus, RouteNotice } from "@chequebook/shared";
import { shortAddr, shortHash, timeHM, timeHMS } from "@/lib/format.ts";

/**
 * Northwind Hosting, the demo merchant's own site. Deliberately another company:
 * nw-* tokens only, mono type, no gloss, no Manrope, no seal blue.
 */
export function NorthwindPanel({ status, now = serverNow() }: { status: DemoMerchantStatus; now?: number }) {
  const active = !!status.activeUntil && new Date(status.activeUntil).getTime() > now;
  const lastCash = status.lastEvents.find(e => e.type === "cheque.cashed");
  return (
    <div className="nw-root">
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 20 }}>
        <span className="nw-logo">northwind://hosting</span>
        <span className="nw-muted">vps-lagos-02 · 2 vCPU</span>
      </header>

      <div className="nw-plan" role="status" aria-live="polite">
        <div>
          <div>{status.activeUntil ? <>plan active until <b>{timeHMS(status.activeUntil)}</b></> : "plan not paid yet"}</div>
          {lastCash?.data && (
            <div className="nw-muted">
              renewed by cheque {Number(lastCash.data.index) + 1}
              {lastCash.data.amountDisplay ? ` · ${lastCash.data.amountDisplay} tUSD8` : ""}
            </div>
          )}
        </div>
        <span className={active ? "nw-flag nw-flag--on" : "nw-flag"}>{active ? "[ACTIVE]" : "[PAUSED]"}</span>
      </div>

      {status.routeNotice && <p className="nw-muted" style={{ margin: "16px 0 0" }} role="status">{routeLine(status.routeNotice)}</p>}

      <p className="nw-muted" style={{ margin: "20px 0 8px" }}>webhook log</p>
      {status.lastEvents.length === 0
        ? <p className="nw-muted" style={{ margin: 0 }}>no webhooks yet</p>
        : (
          <ul className="nw-log" aria-live="polite">
            {status.lastEvents.map(e => <LogRow key={e.id} e={e} />)}
          </ul>
        )}
      <p className="nw-muted" style={{ margin: "16px 0 0", fontSize: 11 }}>Demo merchant site. Receives Countersign webhooks.</p>
    </div>
  );
}

function routeLine(n: RouteNotice): string {
  if (n.kind === "scheduled") return `payout changing to ${shortAddr(n.newPayout)} at ${timeHM(n.activeAt)}`;
  if (n.kind === "changed") return `payout changed to ${shortAddr(n.newPayout)}`;
  return "payout change cancelled";
}

function LogRow({ e }: { e: DemoMerchantEvent }) {
  const d = e.data ?? {};
  const detail =
    d.amountDisplay ? `${d.amountDisplay} tUSD8`
    : d.newPayout ? `→ ${shortAddr(d.newPayout)}${d.activeAt ? ` at ${timeHM(d.activeAt)}` : ""}`
    : "";
  return (
    <li>
      <span className="nw-muted">{timeHMS(e.receivedAt)}</span>
      <span>{e.type} {e.verified && <span className="nw-ok">sig ✓</span>} {detail}</span>
      {d.txHash ? <a href={d.explorerUrl} target="_blank" rel="noreferrer">{shortHash(d.txHash).slice(0, 6)}…</a> : <span />}
    </li>
  );
}
