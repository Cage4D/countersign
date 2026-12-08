"use client";
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getAddress, isAddress, type Hex } from "viem";
import { zPayoutChange, zPayoutChangeCancel, zRotateKey } from "@chequebook/shared";
import { AddressChip, Button, Countdown, ErrorCallout, KeyCard, NoticeBanner, SealBadge, TxLink } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { api, isApiError } from "@/lib/api.ts";
import { publicClient } from "@/lib/chain.ts";
import { describeError } from "@/lib/errors.ts";
import { duration, short44, toDate } from "@/lib/format.ts";
import type { KeyCardInfo } from "@/lib/keycard/types.ts";
import { nudge, SigningCancelled, useCardFor, usePqSigner, type Me } from "@/lib/merchant.tsx";
import { useApiConfig } from "@/lib/queries.ts";
import { useNow } from "@/lib/use-now.ts";
import { cardErrorText, KeyCardSetup } from "../keycard-setup.tsx";

type Prepared = { action: string; digest: Hex; pqNonce: string; deadline: string };
type RelayerTx = { hash: Hex; explorerUrl: string };

const prepare = (body: unknown) => api<Prepared>("/merchants/me/pq/prepare", { body });

export function Payout({ me }: { me: Me }) {
  const { card, loading } = useCardFor(me.pqKeyHash);
  if (loading) return <p className="cb-muted flex items-center gap-2"><Spinner />Looking for your key card…</p>;
  return (
    <div className="flex flex-col gap-8">
      <section className="cb-box flex flex-col gap-3">
        <span className="cb-box__coord cb-coord">PAYOUT</span>
        <div className="flex flex-wrap items-center gap-3"><span className="cb-muted">Cheques pay</span><AddressChip address={me.payout} label="payout address" /></div>
        <div><SealBadge pqKeyHash={me.pqKeyHash} sealTxUrl={me.sealTxUrl}>Sealed with key {short44(me.pqKeyHash)}</SealBadge></div>
      </section>
      {!card ? (
        <NoticeBanner variant="warn" title="This browser doesn't hold your key card"
          action={<Link className="cb-btn cb-btn--sm" href="/merchant/settings">Import it</Link>}>
          Payout changes and key rotation need the key card with fingerprint {short44(me.pqKeyHash)}.
        </NoticeBanner>
      ) : (
        <>
          {me.pendingChange ? <Pending me={me} card={card} /> : <ChangePayout me={me} card={card} />}
          <Rotate me={me} card={card} />
        </>
      )}
    </div>
  );
}

/** Waits for a relayer tx's receipt so we can show its gas, then refreshes the merchant. */
function RelayerTxLink({ tx, onMined }: { tx: RelayerTx; onMined?: () => void }) {
  const config = useApiConfig();
  const rc = useQuery({
    queryKey: ["relayer-rc", tx.hash],
    queryFn: async () => {
      if (config.data?.demoMode) await nudge();
      return publicClient.waitForTransactionReceipt({ hash: tx.hash, timeout: 180_000 });
    },
    staleTime: Infinity, retry: 1,
  });
  useEffect(() => { if (rc.data) onMined?.(); }, [rc.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="flex flex-wrap items-center gap-2">
      <TxLink hash={tx.hash} href={tx.explorerUrl} gas={rc.data ? rc.data.gasUsed : "pending"} />
      {rc.data && rc.data.status !== "success" && <span className="cb-muted">reverted</span>}
    </span>
  );
}

function PqError({ err, onRetry }: { err: unknown; onRetry?: () => void }) {
  if (err instanceof SigningCancelled) return <ErrorCallout tone="neutral" message="Cancelled. Nothing was signed." />;
  const card = cardErrorText(err);
  if (card) return <ErrorCallout message={card} />;
  const d = describeError(err);
  return <ErrorCallout error={err} action={onRetry && (d.action === "retry" || d.action === "prepare-again") ? <Button size="sm" onClick={onRetry}>Try again</Button> : undefined} />;
}

function ChangePayout({ me, card }: { me: Me; card: KeyCardInfo }) {
  const qc = useQueryClient();
  const config = useApiConfig();
  const signer = usePqSigner();
  const [addr, setAddr] = useState("");
  const [step, setStep] = useState<"form" | "preparing" | "confirm" | "signing" | "sent">("form");
  const [prep, setPrep] = useState<Prepared | null>(null);
  const [tx, setTx] = useState<RelayerTx | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const id = useId();
  const ok = isAddress(addr, { strict: false });
  const same = ok && addr.toLowerCase() === me.payout.toLowerCase();
  const delay = config.data ? duration(config.data.routeDelay) : "…";

  const doPrepare = async () => {
    setErr(null); setStep("preparing");
    try { setPrep(await prepare({ action: "SCHEDULE_PAYOUT", params: { newPayout: getAddress(addr) } })); setStep("confirm"); }
    catch (e) { setErr(e); setStep("form"); }
  };
  const doSign = async () => {
    if (!prep) return;
    setErr(null); setStep("signing");
    const attempt = async (p: Prepared) => {
      const sig = await signer.sign(card.pqKeyHash, p.digest, <>Schedule your payout to change to <span className="cb-mono">{short44(addr)}</span>.</>);
      return api<{ relayerTx: RelayerTx }>("/merchants/me/payout-change", { body: zPayoutChange.parse({ newPayout: getAddress(addr), deadline: Number(p.deadline), pqSig: sig }) });
    };
    try {
      let r: { relayerTx: RelayerTx };
      // An expired request is prepared again and signed again once, by itself, as cancelling a change does.
      try { r = await attempt(prep); } catch (e) {
        if (!isApiError(e, "PQ_DEADLINE")) throw e;
        const fresh = await prepare({ action: "SCHEDULE_PAYOUT", params: { newPayout: getAddress(addr) } });
        setPrep(fresh);
        r = await attempt(fresh);
      }
      setTx(r.relayerTx); setStep("sent");
    } catch (e) {
      setErr(e); setStep("confirm");
    }
  };

  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">CHANGE PAYOUT</span>
      {step === "sent" && tx ? (
        <>
          <p style={{ margin: 0 }}>Submitted. Once mined, the change activates after {delay}; your customers are told now.</p>
          <RelayerTxLink tx={tx} onMined={() => qc.invalidateQueries({ queryKey: ["me"] })} />
        </>
      ) : step === "confirm" || step === "signing" ? (
        <>
          <p style={{ margin: 0 }}>Change where your cheques pay to</p>
          <div><AddressChip address={addr} label="new payout address" /></div>
          <p className="cb-muted" style={{ margin: 0 }}>Takes effect {delay} after it&apos;s mined. Customers are notified and can cancel their remaining cheques meanwhile. You can cancel the change until then.</p>
          <div><SealBadge pqKeyHash={card.pqKeyHash}>Signing with key {short44(card.pqKeyHash)}</SealBadge></div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={doSign} busy={step === "signing"}>Sign with key card</Button>
            <Button variant="ghost" onClick={() => { setStep("form"); setPrep(null); }} disabled={step === "signing"}>Back</Button>
          </div>
        </>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); if (ok && !same) void doPrepare(); }}>
          <div className="cb-field">
            <label htmlFor={id}>New payout address</label>
            <input id={id} className="cb-input cb-mono" value={addr} onChange={e => setAddr(e.target.value.trim())} spellCheck={false} autoComplete="off"
              aria-invalid={(addr && !ok) || same || undefined} placeholder="0x…" />
            {addr && !ok && <span className="cb-field__hint cb-field__hint--err">That isn&apos;t an address.</span>}
            {same && <span className="cb-field__hint cb-field__hint--err">That&apos;s already your payout.</span>}
          </div>
          <div><Button type="submit" disabled={!ok || same} busy={step === "preparing"}>Review change</Button></div>
        </form>
      )}
      {!!err && <PqError err={err} onRetry={step === "form" ? doPrepare : undefined} />}
      {signer.dialog}
    </section>
  );
}

function Pending({ me, card }: { me: Me; card: KeyCardInfo }) {
  const qc = useQueryClient();
  const signer = usePqSigner();
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [tx, setTx] = useState<RelayerTx | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const pc = me.pendingChange!;
  const due = pc.activeAt ? toDate(pc.activeAt).getTime() : null;

  const cancel = async () => {
    setErr(null); setBusy(true);
    try {
      let p = await prepare({ action: "CANCEL_PAYOUT_CHANGE" });
      const sign = () => signer.sign(card.pqKeyHash, p.digest, <>Cancel the pending change to <span className="cb-mono">{short44(pc.newPayout)}</span>. Your payout stays where it is.</>);
      let sig = await sign();
      try {
        const r = await api<{ relayerTx: RelayerTx }>("/merchants/me/payout-change/cancel", { body: zPayoutChangeCancel.parse({ deadline: Number(p.deadline), pqSig: sig }) });
        setTx(r.relayerTx);
      } catch (e) {
        if (!isApiError(e, "PQ_DEADLINE")) throw e;
        p = await prepare({ action: "CANCEL_PAYOUT_CHANGE" }); sig = await sign();
        const r = await api<{ relayerTx: RelayerTx }>("/merchants/me/payout-change/cancel", { body: zPayoutChangeCancel.parse({ deadline: Number(p.deadline), pqSig: sig }) });
        setTx(r.relayerTx);
      }
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };

  return (
    <section className="flex flex-col gap-3">
      <NoticeBanner variant="warn" title={<>Payout changing to {short44(pc.newPayout)}</>}
        action={!tx && <Button size="sm" onClick={cancel} busy={busy}>Cancel change</Button>}>
        {!due ? "Waiting for the transaction to be mined." : now && due > now ? <>Activates in <Countdown target={due} />. Customers have been notified.</> : "Activating on the next relay tick."}
      </NoticeBanner>
      <div className="flex flex-wrap items-center gap-3"><span className="cb-muted">New payout</span><AddressChip address={pc.newPayout} label="pending payout address" /></div>
      {tx && <p style={{ margin: 0 }} className="flex flex-wrap items-center gap-2">Cancel submitted. <RelayerTxLink tx={tx} onMined={() => qc.invalidateQueries({ queryKey: ["me"] })} /></p>}
      {!!err && <PqError err={err} />}
      {signer.dialog}
    </section>
  );
}

/** Spec §6.4: a new card is generated, then the old and the new card both sign the same ROTATE_KEY digest. */
function Rotate({ me, card }: { me: Me; card: KeyCardInfo }) {
  const qc = useQueryClient();
  const signer = usePqSigner();
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState<KeyCardInfo | null>(null);
  const [busy, setBusy] = useState<ReactNode>(null);
  const [tx, setTx] = useState<RelayerTx | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const rotate = async () => {
    if (!next) return;
    setErr(null);
    const attempt = async () => {
      setBusy("Preparing…");
      const p = await prepare({ action: "ROTATE_KEY", params: { newPqPublicKey: next.publicKey } });
      setBusy("Old key card…");
      const sigOld = await signer.sign(card.pqKeyHash, p.digest, <>Step 1 of 2: your <b>current</b> key card approves replacing itself with {short44(next.pqKeyHash)}.</>);
      setBusy("New key card…");
      const sigNew = await signer.sign(next.pqKeyHash, p.digest, <>Step 2 of 2: your <b>new</b> key card proves you hold it.</>);
      setBusy("Submitting…");
      return api<{ relayerTx: RelayerTx }>("/merchants/me/pq/rotate", { body: zRotateKey.parse({ newPqPublicKey: next.publicKey, deadline: Number(p.deadline), sigOld, sigNew }) });
    };
    try {
      // Same rule as every PQ action: an expired request is prepared and signed again once.
      const r = await attempt().catch(e => { if (isApiError(e, "PQ_DEADLINE")) return attempt(); throw e; });
      setTx(r.relayerTx);
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };

  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">ROTATE KEY</span>
      <div className="flex flex-wrap items-center gap-4">
        <div style={{ width: 280 }}><KeyCard pqKeyHash={card.pqKeyHash} label={card.label} status="Current · this browser" /></div>
        <p className="cb-muted" style={{ margin: 0, flex: 1, minWidth: 220 }}>Replace your key card, for example if you think its file and passphrase leaked. Both cards sign; the old one stops working once it&apos;s mined.</p>
      </div>
      {tx ? (
        <p style={{ margin: 0 }} className="flex flex-wrap items-center gap-2">
          Rotation submitted. <RelayerTxLink tx={tx} onMined={() => { void qc.invalidateQueries({ queryKey: ["me"] }); for (const ms of [5_000, 20_000, 45_000]) setTimeout(() => qc.invalidateQueries({ queryKey: ["me"] }), ms); }} />
          <span className="cb-muted">The dashboard switches to the new card once it&apos;s indexed.</span>
        </p>
      ) : !open ? (
        <div><Button onClick={() => setOpen(true)}>Rotate key card…</Button></div>
      ) : (
        <>
          <KeyCardSetup label={me.name} onReady={setNext} allowImport={false} title="Your new key card" />
          <div className="flex gap-2">
            <Button variant="primary" onClick={rotate} disabled={!next || !!busy} busy={!!busy}>{busy ?? "Rotate to the new card"}</Button>
            <Button variant="ghost" onClick={() => { setOpen(false); setNext(null); }} disabled={!!busy}>Cancel</Button>
          </div>
        </>
      )}
      {!!err && <PqError err={err} />}
      {signer.dialog}
    </section>
  );
}
