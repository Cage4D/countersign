"use client";
import { serverNow } from "@/lib/server-clock.ts";
import { useEffect, useRef, useState } from "react";
import { CANCELLABLE_STATUSES, type ChequeView, type ChequebookView } from "@chequebook/shared";
import { AddressChip, Button, ButtonLink, ChequeCard, ChequeRow, Countdown, ErrorCallout, NoticeBanner, TxLink } from "@/components/index.ts";
import { MerchantHeader } from "@/components/MerchantHeader.tsx";
import { RouteChangeNotice } from "@/components/RouteChangeNotice.tsx";
import { Spinner } from "@/components/icons.tsx";
import { api, isApiError } from "@/lib/api.ts";
import { useCancel } from "@/lib/cancel.ts";
import { describeError } from "@/lib/errors.ts";
import { revertReason } from "@/lib/revert-reason.ts";
import { planSummary, shortAddr, shortDateTime, timeHM, toDate } from "@/lib/format.ts";
import { useApiConfig, useBook, useMerchantPublic, useReceiptHref } from "@/lib/queries.ts";
import { cashierState, useHealth } from "@/lib/tick-health.ts";
import { useNow } from "@/lib/use-now.ts";
import { useWallet } from "@/lib/wallet.ts";

/** `onData` lets the /demo split screen follow the book (steps, result card). */
export function BookView({ id, lowBalance, onData }: { id: string; lowBalance: boolean; onData?: (b: ChequebookView) => void }) {
  const book = useBook(id);
  const now = useNow(1000);
  useEffect(() => { if (book.data) onData?.(book.data); }, [book.data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (book.isPending) return <Shell><p className="cb-muted flex items-center gap-2"><Spinner />Loading your cheque book…</p></Shell>;
  // A failed refresh (a 429, a network blip) keeps the last good book on screen; only a first load that failed,
  // or a book that's gone, shows the error.
  if (!book.data || isApiError(book.error, "NOT_FOUND")) {
    return <Shell><ErrorCallout error={book.error} message={isApiError(book.error, "NOT_FOUND") ? "We couldn't find this cheque book." : undefined}
      action={<ButtonLink size="sm" href="/books">Your books</ButtonLink>} /></Shell>;
  }
  return (
    <Shell>
      {book.error && <p className="cb-muted" role="status" style={{ margin: "0 0 12px", fontSize: 13 }}>Live updates paused for a moment. Retrying.</p>}
      <Book book={book.data} now={now} lowBalance={lowBalance} refetching={book.isFetching} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="cb-page" style={{ maxWidth: 1000 }}>{children}</div>;
}

function Book({ book, now, lowBalance }: { book: ChequebookView; now: number; lowBalance: boolean; refetching: boolean }) {
  const config = useApiConfig();
  const merchantQ = useMerchantPublic(book.merchant.id);
  const merchant = merchantQ.data ?? book.merchant;
  const w = useWallet();
  const cancel = useCancel(book);
  const n = book.cheques.length;
  const cashed = book.cheques.filter(c => c.status === "CASHED").length;
  const remaining = book.cheques.filter(c => CANCELLABLE_STATUSES.includes(c.status));
  const isPayer = !!w.address && w.address.toLowerCase() === book.payer.toLowerCase();
  const next = book.cheques.find(c => c.status === "UPCOMING" && toDate(c.dueAt).getTime() > now);
  const dueNow = book.cheques.find(c => (c.status === "UPCOMING" || c.status === "CASHING") && now && toDate(c.dueAt).getTime() <= now && toDate(c.expiresAt).getTime() > now);
  const first = book.cheques[0];
  // Only while something is due: then a stopped cashier is the reason nothing happens, and we say so.
  const health = useHealth(!!dueNow);
  const cashier = dueNow ? cashierState(health.data, now) : { state: "unknown" as const };

  const guard = (): boolean => {
    if (!w.connected) { w.connect(); return false; }
    if (w.wrongChain) { w.switchToAevum(); return false; }
    return true;
  };
  const cancelOne = (c: ChequeView) => { if (guard()) void cancel.run([{ i: c.i, nonce: c.nonce, status: c.status }]); };
  const cancelRemaining = () => { if (guard()) void cancel.run(remaining.map(c => ({ i: c.i, nonce: c.nonce, status: c.status }))); };
  // A cancel the relayer hasn't submitted after 2 minutes (seen from this page) can be submitted by the payer instead.
  const requestedSince = useRef<Record<number, number>>({});
  for (const c of book.cheques) {
    if (c.status === "CANCEL_REQUESTED") requestedSince.current[c.i] ??= now || Date.now();
    else delete requestedSince.current[c.i];
  }
  const slowCancels = now ? book.cheques.filter(c => c.status === "CANCEL_REQUESTED" && now - (requestedSince.current[c.i] ?? now) > 120_000) : [];
  const selfTargets = cancel.unsent.length ? cancel.unsent : slowCancels.map(c => ({ i: c.i, nonce: c.nonce }));
  const submitYourself = () => { if (guard()) void cancel.submitYourself(selfTargets); };

  return (
    <>
      <RouteChangeNotice merchant={merchant} now={now}
        action={remaining.length > 0 && (
          <Button size="sm" onClick={cancelRemaining} busy={!!cancel.progress} disabled={!!w.address && !isPayer}>
            {cancel.progress ? `Signing ${cancel.progress.i} of ${cancel.progress.k}` : "Cancel my remaining cheques"}
          </Button>
        )} />
      {cashier.state === "stalled" && (
        <NoticeBanner variant="delay" title="Cashing is delayed">
          {cashier.since ? <>The cashier hasn&apos;t run since {timeHM(cashier.since)}. </> : <>The cashier isn&apos;t running right now. </>}
          Your cheques are safe and will cash when it resumes, within their window.
        </NoticeBanner>
      )}
      {lowBalance && first && first.status !== "CASHED" && (
        <NoticeBanner variant="warn" title={`Top up before ${shortDateTime(first.dueAt)}`}>
          Your balance is below cheque 1. It will bounce, then be retried.
        </NoticeBanner>
      )}

      <section className="cb-box flex flex-col gap-8" aria-label="Cheque book">
        <span className="cb-box__coord cb-coord">CHEQUE BOOK · {planSummary(book.plan).toUpperCase()}</span>
        <div className="cb-split cb-split--even" style={{ alignItems: "end" }}>
          <div className="flex flex-col gap-4">
            <MerchantHeader merchant={merchant} routeDelaySec={config.data?.routeDelay} />
            <div className="flex flex-wrap items-center gap-3">
              <span className="cb-muted">Written by</span>
              <AddressChip address={book.payer} label="payer address" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span className="cb-coord">PROGRESS</span>
            <span className="cb-display-l">{cashed} of {n} cashed</span>
            {dueNow ? <span className="cb-muted" role="status">Cheque {dueNow.i + 1} is due{dueNow.status === "CASHING" ? " and being cashed" : dueNow.lastRevert ? ` but can't be cashed. ${revertReason(dueNow.lastRevert)}` : ". Cashing usually takes about a minute"}.</span>
              : next ? <Countdown target={next.dueAt} size="lg" coord={`CHEQUE ${next.i + 1} DUE IN`} zeroMessage={`Cheque ${next.i + 1} can be cashed now`} />
              : <span className="cb-muted">{remaining.length ? "Nothing due right now." : "No cheques left to cash."}</span>}
          </div>
        </div>
        <div className="cb-minis" style={{ justifyContent: "flex-start" }} aria-hidden="true">
          {book.cheques.map(c => (
            <span key={c.i} style={{ opacity: c.status === "CASHED" ? 1 : 0.5, transition: "opacity 400ms var(--ease, ease-out)" }}>
              <ChequeCard cheque={c} count={n} payee={merchant.name} amountDisplay={c.amountDisplay} variant="mini" decorative
                state={c.status === "CANCELLED" || c.status === "EXPIRED" ? "void" : c.status === "CASHED" ? "signed" : "ghost"} />
            </span>
          ))}
        </div>
      </section>

      <section aria-label="Cheques">
        <div aria-live="polite">
          {book.cheques.map(c => (
            <Row key={c.i} c={c} n={n} payee={merchant.name} now={now}
              onCancel={() => cancelOne(c)} busy={cancel.busy === c.i}
              canCancel={!w.address || isPayer} />
          ))}
        </div>
        {remaining.length > 0 && <p className="cb-muted" style={{ margin: "12px 0 0" }}>Free: we submit it for you.</p>}
        {w.address && !isPayer && remaining.length > 0 && (
          <p className="cb-muted" style={{ margin: "8px 0 0" }}>Only the wallet that wrote this book ({shortAddr(book.payer)}) can cancel its cheques.</p>
        )}
      </section>

      {cancel.error && <CancelError error={cancel.error.err} status={cancel.error.status} />}
      {isPayer && (selfTargets.length > 0 || cancel.self) && (
        <SelfSubmit slow={!cancel.unsent.length} count={selfTargets.length} self={cancel.self} onSubmit={submitYourself} />
      )}
      {config.data?.demoMode && <Nudge book={book} now={now} />}
    </>
  );
}

function Row({ c, n, payee, now, onCancel, busy, canCancel }: { c: ChequeView; n: number; payee: string; now: number; onCancel: () => void; busy: boolean; canCancel: boolean }) {
  const receiptHref = useReceiptHref(c.status === "CASHED" ? c.cashTx : null, c.nonce);
  return <ChequeRow cheque={c} count={n} payee={payee} now={now || serverNow()} receiptHref={receiptHref} onCancel={canCancel ? onCancel : undefined} cancelBusy={busy} />;
}

function CancelError({ error, status }: { error: unknown; status?: string }) {
  const d = describeError(error, { status });
  if (d.code === "USER_REJECTED") return <ErrorCallout tone="neutral" message="Cancelled. Nothing was changed." />;
  return <ErrorCallout error={error} status={status} />;
}

/**
 * The relayer is unreachable or slow: the payer can send the cancel from their own wallet (spec SECURITY.md,
 * relayer trust). It costs them gas, so it's never the default and always says so.
 */
function SelfSubmit({ slow, count, self, onSubmit }: { slow: boolean; count: number; self: ReturnType<typeof useCancel>["self"]; onSubmit: () => void }) {
  if (self?.state === "mined") {
    return <p className="cb-muted" style={{ margin: 0 }} role="status">Cancel sent from your wallet for cheque {self.i + 1}. {self.hash && <TxLink hash={self.hash} />}</p>;
  }
  const working = self && (self.state === "signing" ? "Sign the cancel in your wallet…" : self.state === "wallet" ? "Confirm the transaction in your wallet…" : "Mining…");
  return (
    <section className="cb-box flex flex-col gap-3" aria-label="Submit the cancel yourself">
      <span className="cb-box__coord cb-coord">CANCEL · FROM YOUR WALLET</span>
      <p style={{ margin: 0 }}>
        {slow ? "Your cancel is taking longer than usual to go through." : "We couldn't send your cancel just now."}{" "}
        You can submit it yourself instead: your wallet sends it to the registry directly.
      </p>
      <p className="cb-muted" style={{ margin: 0, fontSize: 13 }}>
        Costs gas: about 78k per cheque (under 0.001 tQDAY). If ours also goes through, only one counts; nothing is charged twice.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={onSubmit} busy={!!working}>{working || `Submit it yourself (costs gas)${count > 1 ? `: ${count} cheques` : ""}`}</Button>
        {self?.hash && <TxLink hash={self.hash} gas="pending" />}
      </div>
    </section>
  );
}

/** Demo only: cash due cheques now instead of waiting for the minute tick (global 1 per 10 s; 429 ignored). */
function Nudge({ book, now }: { book: ChequebookView; now: number }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const due = book.cheques.some(c => (c.status === "UPCOMING" || c.status === "BOUNCED") && now && toDate(c.dueAt).getTime() <= now && toDate(c.expiresAt).getTime() > now);
  if (!due) return null;
  const go = async () => {
    setState("sending");
    try { await api("/demo/nudge", { body: {} }); } catch (e) { if (!isApiError(e, "RATE_LIMITED")) console.warn("[chequebook] nudge failed"); }
    setState("sent");
    setTimeout(() => setState("idle"), 10_000);
  };
  return (
    <div className="flex items-center gap-3">
      <Button variant="ghost" size="sm" onClick={go} busy={state === "sending"} disabled={state === "sent"}>
        {state === "sent" ? "Asked the cashier. Checking…" : "Cash due cheques now"}
      </Button>
      <span className="cb-muted" style={{ fontSize: 13 }}>Demo: otherwise the cashier runs every minute.</span>
    </div>
  );
}
