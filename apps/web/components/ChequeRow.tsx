"use client";
import { serverNow } from "@/lib/server-clock.ts";
import { useEffect, useRef, useState } from "react";
import type { ChequeView } from "@chequebook/shared";
import { CANCELLABLE_STATUSES } from "@chequebook/shared";
import { shortDateTime, timeHM, toDate } from "@/lib/format.ts";
import { revertReason } from "@/lib/revert-reason.ts";
import { Button, ButtonLink } from "./Button.tsx";
import { ChequeCard } from "./ChequeCard.tsx";
import { Countdown } from "./Countdown.tsx";
import { StatusChip, shownStatus, type ShownStatus } from "./StatusChip.tsx";
import { TxLink } from "./TxLink.tsx";

type Props = {
  cheque: ChequeView;
  count: number;
  payee: string;
  /** Link to /r/<tx>/<logIndex> once the cashing event is known. */
  receiptHref?: string | null;
  onCancel?: () => void;
  /** "Signing…" while the CancelAuthorization is in the wallet. */
  cancelBusy?: boolean;
  /** Current time from the page's clock, so every row agrees. */
  now?: number;
};

function Detail({ c, shown }: { c: ChequeView; shown: ShownStatus }) {
  switch (shown) {
    case "DUE": return <>Due since {timeHM(c.dueAt)}. Cashing usually takes about a minute</>;
    case "REFUSED": return <>{revertReason(c.lastRevert ?? "")}. The money hasn&apos;t moved; checked again each minute until {timeHM(c.expiresAt)}</>;
    case "LAPSED": return c.lastRevert ? <>Its cash window closed at {timeHM(c.expiresAt)}. {revertReason(c.lastRevert)}</>
      : <>Its cash window closed at {timeHM(c.expiresAt)} without it being cashed</>;
    case "UPCOMING": return <>Can be cashed from {shortDateTime(c.dueAt)}</>;
    case "CASHING": return <>Transaction sent</>;
    case "CASHED": return c.cashTx ? <TxLink hash={c.cashTx} href={c.cashTxUrl} /> : <>Cashed</>;
    case "BOUNCED": return (
      <>
        {/* The API doesn't return the bounce time, only the next retry: say what we know. */}
        Not enough tUSD8 on the last try.
        {c.nextAttemptAt && <> Retry at {timeHM(c.nextAttemptAt)}.</>} Attempt {c.attempts}.
        {c.lastBounceTx && <> <TxLink hash={c.lastBounceTx} href={c.lastBounceTxUrl} /></>}
      </>
    );
    case "CANCEL_REQUESTED": return <>We&apos;re submitting your cancel</>;
    case "CANCELLED": return c.cancelTx ? <TxLink hash={c.cancelTx} href={c.cancelTxUrl} /> : <>Cancelled</>;
    case "EXPIRED": return c.lastRevert ? <>Its window ended uncashed. {revertReason(c.lastRevert)}</> : <>Its window ended without enough funds</>;
  }
}

/** One row of /book/[id]: mini cheque, amount, date or countdown, detail, status chip and the row's action. */
export function ChequeRow({ cheque: c, count, payee, receiptHref, onCancel, cancelBusy, now = serverNow() }: Props) {
  const due = toDate(c.dueAt).getTime();
  const soon = due > now && due - now < 3_600_000;
  const shown = shownStatus(c, now);
  const cancellable = CANCELLABLE_STATUSES.includes(c.status) && onCancel;
  // A status change gets one soft 600ms highlight (the chip itself cross-fades).
  const prev = useRef(c.status);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (prev.current === c.status) return;
    prev.current = c.status;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 600);
    return () => clearTimeout(t);
  }, [c.status]);
  return (
    <div className={flash ? "cb-row is-changed" : "cb-row"}>
      <ChequeCard cheque={c} count={count} payee={payee} amountDisplay={c.amountDisplay} variant="mini"
        state={c.status === "CANCELLED" ? "void" : "signed"} decorative />
      <div className="cb-row__main">
        <div className="cb-row__top">
          <span className="cb-row__amt">{c.amountDisplay} tUSD8</span>
          <span className="cb-row__when">{soon ? <>in <Countdown target={c.dueAt} /></> : shortDateTime(c.dueAt)}</span>
        </div>
        <span className="cb-row__detail"><Detail c={c} shown={shown} /></span>
      </div>
      <div className="cb-row__end">
        <StatusChip status={shown} />
        {c.status === "CASHED" && receiptHref && <ButtonLink href={receiptHref} size="sm" variant="ghost">Receipt</ButtonLink>}
        {cancellable && <Button size="sm" onClick={onCancel} busy={cancelBusy}>{cancelBusy ? "Signing…" : "Cancel"}</Button>}
      </div>
    </div>
  );
}
