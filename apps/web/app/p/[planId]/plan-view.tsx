"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useReadContract } from "wagmi";
import { TUSD8, tusd8Abi, type PlanResponse } from "@chequebook/shared";
import { AddressChip, Button, ButtonLink, ChequeCard, DustMaterialize, ErrorCallout, TypedLabel } from "@/components/index.ts";
import { DUST_CONFIG } from "@/components/DustMaterialize.tsx";
import { MerchantHeader } from "@/components/MerchantHeader.tsx";
import { RouteChangeNotice } from "@/components/RouteChangeNotice.tsx";
import { Stage } from "@/components/Stage.tsx";
import { WalletPrompt } from "@/components/WalletPrompt.tsx";
import { Spinner } from "@/components/icons.tsx";
import { api, isApiError } from "@/lib/api.ts";
import { describeError } from "@/lib/errors.ts";
import { duration, planSummary, relative, shortDateTime, toDate } from "@/lib/format.ts";
import { useApiConfig, useBooks, usePlan } from "@/lib/queries.ts";
import { useNow } from "@/lib/use-now.ts";
import { motionMs, motionToken } from "@/lib/motion-tokens.ts";
import { useWallet } from "@/lib/wallet.ts";
import { useChequeWriter } from "@/lib/write-cheques.ts";

type OnWritten = (bookId: string, lowBalance: boolean) => void;

/** `onWritten` replaces the redirect to /book/[id] (the /demo split screen keeps the payer in place). */
export function PlanView({ planId, onWritten, initial }: { planId: string; onWritten?: OnWritten; initial?: PlanResponse }) {
  const valid = /^\d+$/.test(planId);
  const plan = usePlan(planId, initial, valid);
  const config = useApiConfig();
  const now = useNow(1000);

  // Not a plan number: don't ask the API (it answers 400, which used to read as "the service is busy").
  if (!valid) return <Shell><ErrorCallout message="This plan isn't available." action={<ButtonLink size="sm" href="/">Back home</ButtonLink>} /></Shell>;
  if (plan.isPending) {
    return <Shell><p className="cb-muted flex items-center gap-2"><Spinner />Loading the plan…</p></Shell>;
  }
  if (!plan.data) { // a failed refresh keeps the plan on screen
    return <Shell><ErrorCallout error={plan.error} action={<ButtonLink size="sm" href="/">Back home</ButtonLink>} /></Shell>;
  }
  const p = plan.data;
  const side = (
    <>
      <section className="flex flex-col gap-6">
        <MerchantHeader merchant={p.merchant} routeDelaySec={config.data?.routeDelay} kicker={`PLAN ${p.id} · ${p.name.toUpperCase()}`} />
        {!p.active && <ErrorCallout message="This plan isn't available." />}
      </section>
      <PlanSummary plan={p} />
    </>
  );
  return (
    <Shell>
      {/* Times are local: render them only after mount so server (UTC) and browser HTML match. */}
      {now > 0 && <RouteChangeNotice merchant={p.merchant} now={now} />}
      {!p.active ? <div className="flex flex-col gap-8" style={{ maxWidth: 640 }}>{side}</div>
        : now > 0 ? <Writer plan={p} now={now} demoMode={config.data?.demoMode === true} onWritten={onWritten} side={side} />
        : <Layout side={side} stage={
            <Stage coord={`PLAN ${p.id} · ${p.count} CHEQUE${p.count === 1 ? "" : "S"}`} style={{ minHeight: 320, justifyContent: "center" }}>
              <p className="cb-muted flex items-center gap-2" style={{ margin: 0, background: "var(--canvas)", padding: "4px 8px" }}><Spinner />Preparing your cheques…</p>
            </Stage>} />}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="cb-page cb-page--wide">{children}</div>;
}

/** The hero object on its stage (left, sticky on desktop); everything you read and press on the right. */
function Layout({ stage, side }: { stage: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="cb-split cb-split--sticky">
      <div>{stage}</div>
      <div className="flex flex-col gap-8">{side}</div>
    </div>
  );
}

function PlanSummary({ plan }: { plan: PlanResponse }) {
  return (
    <section className="cb-box flex flex-col gap-3" aria-label="Plan summary">
      <span className="cb-box__coord cb-coord">THE PLAN</span>
      <p className="t-heading" style={{ margin: 0 }}>{planSummary(plan)}</p>
      <p className="cb-muted" style={{ margin: 0 }}>Each cheque can be cashed for {duration(plan.cashWindow)} after its date.</p>
      <div className="flex flex-wrap items-center gap-3">
        <span className="cb-muted">Pays into</span>
        <AddressChip address={plan.merchant.payout} label="payout address" />
      </div>
      <p className="cb-muted" style={{ margin: 0 }}>No allowance · no deposit · cancel any future cheque for free</p>
    </section>
  );
}

type WriterProps = { plan: PlanResponse; now: number; demoMode: boolean; onWritten?: OnWritten; side: React.ReactNode };

/**
 * The settle after a signature (MOTION_SPEC): when the dust sweep lands (DUST_CONFIG.duration after the signature),
 * the cheque springs once from 1.015 to 1 and its ghost mini fills in at the same instant, so the signature and the
 * strip read as cause and effect. Until then the mini stays a ghost. A cheque that comes up already signed (resuming)
 * gets neither. Reduced motion: no scale, and the mini switches as soon as the signature arrives.
 */
function useSignSettle(shown: number, signed: boolean) {
  const card = useRef<HTMLDivElement>(null);
  const minis = useRef<HTMLDivElement>(null);
  const [inFlight, setInFlight] = useState<number | null>(null);
  const [landed, setLanded] = useState<{ i: number } | null>(null);
  const seen = useRef({ i: shown, signed });

  useLayoutEffect(() => {
    const was = seen.current;
    seen.current = { i: shown, signed };
    if (!signed || was.i !== shown || was.signed) return; // only a signature arriving for the cheque on stage
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setInFlight(shown);
    const t = setTimeout(() => { setInFlight(null); setLanded({ i: shown }); }, DUST_CONFIG.duration);
    return () => { clearTimeout(t); setInFlight(null); };
  }, [shown, signed]);

  // After the mini has switched to signed: the spring on the cheque and the fill on the mini start together.
  useLayoutEffect(() => {
    if (!landed) return;
    const dur = motionMs("--dur-settle", 350);
    const c = card.current?.querySelector<HTMLElement>(".cb-cheque");
    const m = minis.current?.children[landed.i] as HTMLElement | undefined;
    const a = c?.animate?.([{ scale: "1.015" }, { scale: "1" }], { duration: dur, easing: motionToken("--ease-spring-settle", "ease-out") });
    const b = m?.animate?.([{ opacity: 0.4 }, { opacity: 1 }], { duration: dur, easing: motionToken("--ease-out", "ease-out") });
    return () => { a?.cancel(); b?.cancel(); };
  }, [landed]);

  return { card, minis, inFlight };
}

function Writer(props: WriterProps) {
  const w = useWallet();
  // A different payer means different nonces: start the book again for each address.
  return <WriterInner key={w.address ?? "none"} {...props} />;
}

function WriterInner({ plan, now, demoMode, onWritten, side }: WriterProps) {
  const router = useRouter();
  const w = useWallet();
  const writer = useChequeWriter(plan, w.address, plan.startTimeSuggestion);
  const n = plan.count;
  const { phase, current, sigs, signedCount, cheques } = writer;

  useEffect(() => {
    if (phase === "done" && writer.created) {
      const low = writer.created.warnings?.includes("LOW_BALANCE");
      if (onWritten) onWritten(writer.created.id, !!low);
      else router.push(`/book/${writer.created.id}${low ? "?warn=low" : ""}`);
    }
  }, [phase, writer.created, router]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = phase === "idle" ? 0 : Math.min(current, n - 1);
  const card = cheques[shown];
  const settle = useSignSettle(shown, !!sigs[shown]);
  const busy = phase === "signing" || phase === "signed-one" || phase === "submitting";
  const label =
    phase === "signing" ? `Signing cheque ${current + 1} of ${n}`
    : phase === "signed-one" ? `Cheque ${current + 1} of ${n} signed`
    : phase === "submitting" ? "Writing your book…"
    : phase === "done" ? "Cheques written"
    : phase === "paused" ? "Cancelled. Resume when ready"
    : null;

  const stage = (
    <Stage coord={`PLAN ${plan.id} · ${n} CHEQUE${n === 1 ? "" : "S"}`}>
      {card && (
        <div ref={settle.card} style={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <DustMaterialize key={shown} play={!!sigs[shown]}>
            <ChequeCard cheque={card} count={n} payee={plan.merchant.name} amountDisplay={plan.amountDisplay}
              state={sigs[shown] ? "signed" : "ghost"} hideNonce={!w.address} />
          </DustMaterialize>
        </div>
      )}
      {n > 1 && (
        <div ref={settle.minis} role="group" className="cb-minis" aria-label={`${signedCount} of ${n} signed`}>
          {cheques.map(c => (
            <ChequeCard key={c.i} cheque={c} count={n} payee={plan.merchant.name} amountDisplay={plan.amountDisplay}
              variant="mini" state={sigs[c.i] && settle.inFlight !== c.i ? "signed" : "ghost"} decorative />
          ))}
        </div>
      )}
    </Stage>
  );

  return (
    <Layout stage={stage} side={
      <>
        {side}
        <Schedule cheques={cheques} amountDisplay={plan.amountDisplay} now={now} />
        <section className="flex flex-col gap-4" aria-label="Write your cheques">
          {label && <TypedLabel caret={phase === "signing"}>{label}</TypedLabel>}
          {!w.onAevum && (
            // Before a wallet: the Write button is already here, waiting, with the one step that unlocks it beside it.
            <div className="flex flex-wrap items-start gap-3">
              <WalletPrompt why="Connect the wallet you'll pay from. Signing is free.">{null}</WalletPrompt>
              {w.hasWallet && !w.wrongChain && <Button disabled>{`Write ${n} cheque${n === 1 ? "" : "s"}`}</Button>}
            </div>
          )}
          {w.onAevum && <>
            <StartTime value={writer.startTime} onChange={writer.setStartTime} disabled={busy || signedCount > 0} now={now} />
            {demoMode && w.address && <Faucet address={w.address} amount={BigInt(plan.amount)} firstDate={cheques[0] ? toDate(cheques[0].validAfter) : null} />}
            <div className="flex flex-col items-start gap-2">
              <Button variant="primary" busy={busy} onClick={writer.write} disabled={phase === "done"}>
                {phase === "paused" || (phase === "error" && signedCount > 0) ? `Resume: ${n - signedCount} left`
                  : busy ? (label ?? "Working…") : `Write ${n} cheque${n === 1 ? "" : "s"}`}
              </Button>
              <p className="cb-muted" style={{ margin: 0 }}>Signing is free. Nothing leaves your wallet until each date.</p>
            </div>
            {writer.restarted && phase !== "error" && phase !== "done" && (
              <p className="cb-muted" style={{ margin: 0 }} role="status">The start time passed while you were paused, so your cheques now start from now. Sign each one again.</p>
            )}
            <WriterError writer={writer} plan={plan} />
          </>}
        </section>
      </>
    } />
  );
}

function Schedule({ cheques, amountDisplay, now }: { cheques: ReturnType<typeof useChequeWriter>["cheques"]; amountDisplay: string; now: number }) {
  if (!cheques.length) return null;
  return (
    <section aria-label="Schedule">
      <h2 className="cb-coord" style={{ margin: "0 0 8px" }}>SCHEDULE</h2>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {cheques.map(c => {
          const at = toDate(c.validAfter);
          return (
            <li key={c.i} className="flex items-baseline justify-between gap-3" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
              <span className="cb-muted" style={{ minWidth: 72 }}>Cheque {c.i + 1}</span>
              <span style={{ flex: 1 }}>{shortDateTime(at)} <span className="cb-muted">{now ? `· ${relative(at.getTime(), now)}` : ""}</span></span>
              <span className="t-mono-data">{amountDisplay} tUSD8</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The API rule: start within now − 60 s … now + 30 days. */
function StartTime({ value, onChange, disabled, now }: { value?: number; onChange: (t: number) => void; disabled: boolean; now: number }) {
  const toLocal = (s: number) => { const d = new Date(s * 1000); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const min = now ? toLocal(Math.floor(now / 1000)) : undefined;
  const max = now ? toLocal(Math.floor(now / 1000) + 30 * 86400) : undefined;
  return (
    <details className="cb-muted" style={{ fontSize: 14 }}>
      <summary style={{ cursor: "pointer" }}>Advanced: when the first cheque is dated</summary>
      <div className="cb-field" style={{ marginTop: 12, maxWidth: 320 }}>
        <label htmlFor="start-time">First cheque date</label>
        <input id="start-time" className="cb-input" type="datetime-local" disabled={disabled}
          value={value ? toLocal(value) : ""} min={min} max={max}
          onChange={e => { const t = Math.floor(new Date(e.target.value).getTime() / 1000); if (Number.isFinite(t)) onChange(t); }} />
        <span className="cb-field__hint">{disabled ? "Locked while you're signing." : "Up to 30 days ahead. Changing it starts the signing again."}</span>
      </div>
    </details>
  );
}

/** Demo mode: 0.6 tUSD8 + gas from the faucet when the balance can't cover cheque 1. */
function Faucet({ address, amount, firstDate }: { address: `0x${string}`; amount: bigint; firstDate: Date | null }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState<unknown>(null);
  const bal = useReadContract({
    address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [address],
    query: { refetchInterval: state === "sent" ? 4_000 : 30_000 },
  });
  const low = bal.data !== undefined && (bal.data as bigint) < amount;
  if (!low && state !== "sent") return null;
  if (!low && state === "sent") return <p className="cb-muted" style={{ margin: 0 }} role="status">Test funds arrived.</p>;
  const ask = async () => {
    setState("sending"); setErr(null);
    try { await api("/demo/faucet", { body: { address } }); setState("sent"); }
    catch (e) { setErr(e); setState("error"); }
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="cb-muted" style={{ margin: 0 }}>
        Your tUSD8 balance is below one cheque{firstDate ? `. Top up before ${shortDateTime(firstDate)} or cheque 1 will bounce (it'll be retried)` : ""}.
      </p>
      {state === "sent"
        ? <p className="cb-muted flex items-center gap-2" style={{ margin: 0 }} role="status"><Spinner />Sending test funds…</p>
        : <Button busy={state === "sending"} onClick={ask}>Get test funds</Button>}
      {state === "error" && <ErrorCallout error={err} />}
    </div>
  );
}

function WriterError({ writer, plan }: { writer: ReturnType<typeof useChequeWriter>; plan: PlanResponse }) {
  const w = useWallet();
  const { phase, error, signedCount } = writer;
  const exists = isApiError(error, "BOOK_EXISTS", "NONCE_USED");
  const books = useBooks(exists ? w.address : undefined);
  const existing = useMemo(() => books.data?.books.find(b => b.planId === plan.id), [books.data, plan.id]);
  if (phase === "paused") {
    return <ErrorCallout tone="neutral" message={`Cancelled. ${signedCount ? `Your ${signedCount} signed cheque${signedCount === 1 ? " is" : "s are"} kept until you leave this page.` : "Nothing was signed."}`} />;
  }
  if (phase !== "error" || !error) return null;
  const d = describeError(error);
  const action =
    exists ? (existing ? <ButtonLink size="sm" href={`/book/${existing.id}`}>Open your book</ButtonLink> : <ButtonLink size="sm" href="/books">Your books</ButtonLink>)
    : d.action === "switch-network" ? <Button size="sm" onClick={w.switchToAevum}>Switch to Aevum</Button>
    : d.action === "refresh" ? <Button size="sm" onClick={() => window.location.reload()}>Reload the plan</Button>
    : null;
  return <ErrorCallout error={error} action={action} />;
}

