"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { Hex } from "viem";
import { zMerchantName, type ChequeView } from "@chequebook/shared";
import { AddressChip, Button, DomainBadge, ErrorCallout, KeyCard, SealBadge, StatusChip, TxLink } from "@/components/index.ts";
import { Stage } from "@/components/Stage.tsx";
import { Spinner } from "@/components/icons.tsx";
import { api } from "@/lib/api.ts";
import { chequeEventLogIndex } from "@/lib/chain.ts";
import { short44, shortDateTime } from "@/lib/format.ts";
import { mk, useCardFor, useMyBooks, type Me, type MerchantBook } from "@/lib/merchant.tsx";
import { useApiConfig } from "@/lib/queries.ts";

export function Overview({ me }: { me: Me }) {
  return (
    <div className="flex flex-col gap-12">
      <div className="cb-split cb-split--even">
        <Profile me={me} />
        <KeyStage me={me} />
      </div>
      <Books />
    </div>
  );
}

function Profile({ me }: { me: Me }) {
  const config = useApiConfig();
  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">PROFILE · MERCHANT {me.id}</span>
      <NameEditor me={me} />
      <dl className="grid gap-3" style={{ gridTemplateColumns: "max-content minmax(0, 1fr)", margin: 0, alignItems: "center" }}>
        <dt className="cb-muted">Admin</dt><dd style={{ margin: 0 }}><AddressChip address={me.admin} label="admin address" /></dd>
        <dt className="cb-muted">Payout</dt><dd style={{ margin: 0 }}><AddressChip address={me.payout} label="payout address" /></dd>
        <dt className="cb-muted">Key</dt>
        <dd style={{ margin: 0 }} className="flex flex-wrap items-center gap-2">
          {/* The fingerprint sits beside the badge, not inside it: inside, the pill overflowed a phone screen. */}
          <SealBadge sealTxUrl={me.sealTxUrl} merchantName={me.name} routeDelaySec={config.data?.routeDelay} />
          <span className="cb-mono cb-muted" style={{ fontSize: 13 }}>{short44(me.pqKeyHash)}</span>
        </dd>
        {me.sealTx && <><dt className="cb-muted">Sealed in</dt><dd style={{ margin: 0 }}><TxLink hash={me.sealTx} href={me.sealTxUrl} /></dd></>}
        <dt className="cb-muted">Domain</dt>
        <dd style={{ margin: 0 }}>{me.domain && me.domainVerified ? <DomainBadge domain={me.domain} verified /> : <Link className="cb-link" href="/merchant/settings">{me.domain ? `${me.domain} (not verified yet)` : "Add a domain"}</Link>}</dd>
      </dl>
      {me.pendingChange && (
        <p style={{ margin: 0 }}>A payout change is pending. <Link className="cb-link" href="/merchant/payout">See it on Payout</Link>.</p>
      )}
    </section>
  );
}

/** The merchant's key card on its stage: the one hero object of the console. */
function KeyStage({ me }: { me: Me }) {
  const { card } = useCardFor(me.pqKeyHash);
  return (
    <div className="flex flex-col gap-3">
      <Stage coord="KEY CARD · ML-DSA-65" className="cb-tilt-stage">
        <div style={{ width: "100%", maxWidth: 340 }}>
          <KeyCard pqKeyHash={me.pqKeyHash} label={card?.label ?? me.name} status={card ? "Encrypted · this browser" : "Sealed on-chain · not in this browser"} />
        </div>
      </Stage>
      <p className="cb-muted" style={{ margin: 0, fontSize: 14 }}>
        {card ? "Only this card can move your payout. It unlocks for one signature at a time." : <>This browser doesn&apos;t hold the card. Import it from <Link className="cb-link" href="/merchant/settings">Settings</Link> before a payout change.</>}
      </p>
    </div>
  );
}

function NameEditor({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me.name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const id = useId();
  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="t-heading" style={{ margin: 0 }}>{me.name}</h2>
        <Button size="sm" variant="ghost" onClick={() => { setName(me.name); setEditing(true); }}>Rename</Button>
      </div>
    );
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      await api("/merchants/me/name", { body: zMerchantName.parse({ name }) });
      await qc.invalidateQueries({ queryKey: ["me"] });
      setEditing(false);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <div className="cb-field">
        <label htmlFor={id}>Business name</label>
        <input id={id} className="cb-input" value={name} maxLength={80} onChange={e => setName(e.target.value)} autoFocus />
        <span className="cb-field__hint">Shown to customers on plan links and receipts. It isn&apos;t on-chain.</span>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" busy={busy} disabled={!name.trim() || name.trim() === me.name}>Save</Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
      </div>
      {!!err && <ErrorCallout error={err} />}
    </form>
  );
}

function Books() {
  const q = useMyBooks();
  return (
    <section className="flex flex-col gap-3" aria-label="Cheque books">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="t-heading" style={{ margin: 0 }}>Cheque books</h2>
        <a className="cb-btn cb-btn--sm cb-btn--ghost" href="/v1/merchants/me/events.csv" download="chequebook-events.csv">Download CSV</a>
      </div>
      {q.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
        : q.error ? <ErrorCallout error={q.error} />
        : !q.data.books.length ? <p className="cb-muted">No customer has written a cheque book yet. Share a plan link from Plans.</p>
        : (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full" style={{ borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr className="cb-muted" style={{ textAlign: "left" }}>
                  <th scope="col" style={th}>Payer</th><th scope="col" style={th}>Book</th><th scope="col" style={th}>Plan</th>
                  <th scope="col" style={th}>Written</th><th scope="col" style={th}>Cheques</th>
                </tr>
              </thead>
              <tbody>{q.data.books.map(b => <BookRow key={b.id} b={b} />)}</tbody>
            </table>
          </div>
        )}
    </section>
  );
}
const th: React.CSSProperties = { padding: "8px 12px 8px 0", fontWeight: 500, borderBottom: "1px solid var(--line)" };
const td: React.CSSProperties = { padding: "10px 12px 10px 0", borderBottom: "1px solid var(--line)", verticalAlign: "top" };

function BookRow({ b }: { b: MerchantBook }) {
  return (
    <tr>
      <td style={td}><AddressChip address={b.payer} label="payer address" /></td>
      <td style={td}><Link className="cb-link cb-mono" href={`/book/${b.id}`}>{b.id.slice(0, 8)}…</Link></td>
      <td style={td}>{b.planId}</td>
      <td style={td}>{shortDateTime(b.createdAt)}</td>
      <td style={td}>
        <ul className="flex flex-col gap-2" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {b.cheques.map(c => <li key={c.i} className="flex flex-wrap items-center gap-2"><span className="cb-muted" style={{ minWidth: 20 }}>#{c.i + 1}</span><StatusChip status={c.status} /><ReceiptLink c={c} /></li>)}
        </ul>
      </td>
    </tr>
  );
}

/** Resolves the receipt's log index from the chain only when clicked (dozens of rows would mean dozens of RPC calls). */
function ReceiptLink({ c }: { c: ChequeView }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (c.status !== "CASHED" || !c.cashTx) return null;
  const open = async () => {
    setBusy(true);
    try {
      const i = await chequeEventLogIndex(c.cashTx as Hex, c.nonce);
      if (i != null) router.push(`/r/${c.cashTx}/${i}`); else window.open(c.cashTxUrl ?? undefined, "_blank", "noreferrer");
    } finally { setBusy(false); }
  };
  return <Button size="sm" variant="ghost" onClick={open} busy={busy}>Receipt</Button>;
}
