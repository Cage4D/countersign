"use client";
import { useState } from "react";
import { IconLink } from "@tabler/icons-react";
import type { ChequeStatus, ReceiptResponse } from "@chequebook/shared";
import { longDateTime, planSummary } from "@/lib/format.ts";
import { AddressChip } from "./AddressChip.tsx";
import { Button } from "./Button.tsx";
import { DomainBadge } from "./DomainBadge.tsx";
import { Icon } from "./icons.tsx";
import { SealBadge } from "./SealBadge.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { TxLink } from "./TxLink.tsx";

const CHEQUE_EVENTS: Record<string, { status: ChequeStatus; label: string }> = {
  ChequeCashed: { status: "CASHED", label: "Cheque cashed" },
  ChequeBounced: { status: "BOUNCED", label: "Cheque bounced, retrying" },
  ChequeCancelled: { status: "CANCELLED", label: "Cheque cancelled" },
};
const ROUTE_EVENTS: Record<string, string> = {
  RouteChangeScheduled: "Payout change scheduled",
  RouteChangeCancelled: "Payout change cancelled",
  RouteChanged: "Payout changed",
  MerchantRegistered: "Payout sealed",
  PQKeyRotated: "Post-quantum key rotated",
};

const str = (v: unknown) => (v === undefined || v === null ? undefined : String(v));
const blockCoord = (n: string) => n.replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** The public, printable receipt: event chip, amount, and every fact from the chain. No wallet needed. */
export function ReceiptCard({ receipt: r }: { receipt: ReceiptResponse }) {
  const [copied, setCopied] = useState(false);
  const a = r.args;
  const chequeEvt = CHEQUE_EVENTS[r.event];
  const payer = str(a.from ?? a.authorizer);
  const payout = str(a.payout ?? a.newPayout);
  const index = str(a.i);
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch {}
  };
  const logIndex = r.id.split(":")[1];

  return (
    <article className="cb-receipt cb-box" style={{ maxWidth: 560, background: "var(--canvas)" }}>
      <span className="cb-box__coord cb-coord">BLOCK {blockCoord(r.blockNumber)} · LOG {logIndex}</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {chequeEvt
          ? <StatusChip status={chequeEvt.status} label={chequeEvt.label} />
          : <SealBadge>{ROUTE_EVENTS[r.event] ?? r.event}</SealBadge>}
        {chequeEvt && r.merchant && <SealBadge sealTxUrl={r.merchant.sealTxUrl}>Sealed payout</SealBadge>}
        {r.merchant && <DomainBadge domain={r.merchant.domain} verified={r.merchant.domainVerified} />}
      </div>
      {r.amountDisplay && (
        <div className="cb-receipt__amt">{r.amountDisplay} <span style={{ font: "500 14px var(--font-text)" }}>tUSD8</span></div>
      )}
      <dl style={{ marginTop: r.amountDisplay ? 0 : 24 }}>
        {r.merchant && <><dt>Merchant</dt><dd>{r.merchant.name}</dd></>}
        {r.plan && <><dt>Plan</dt><dd>{planSummary(r.plan, false)}</dd></>}
        {index !== undefined && r.plan && <><dt>Cheque</dt><dd>{Number(index) + 1} of {r.plan.count}</dd></>}
        {payer && <><dt>Payer</dt><dd><AddressChip address={payer} label="payer address" /></dd></>}
        {payout && <><dt>{r.event === "ChequeCashed" ? "Paid into" : "Payout"}</dt><dd><AddressChip address={payout} label="payout address" /></dd></>}
        <dt>Time</dt><dd>{longDateTime(r.timestamp)} · {r.confirmations} confirmations</dd>
        <dt>Transaction</dt><dd><TxLink hash={r.txHash} href={r.explorerUrl} /></dd>
      </dl>
      <p className="no-print" style={{ margin: "24px 0 0" }}>
        <Button size="sm" onClick={copy} icon={<Icon as={IconLink} />}>{copied ? "Link copied" : "Copy link"}</Button>
      </p>
    </article>
  );
}
