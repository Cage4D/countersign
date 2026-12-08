"use client";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { zDomain } from "@chequebook/shared";
import { Button, DomainBadge, ErrorCallout, KeyCard, TxLink } from "@/components/index.ts";
import { CopyField } from "@/components/CopyField.tsx";
import { Spinner } from "@/components/icons.tsx";
import { api } from "@/lib/api.ts";
import { describeError } from "@/lib/errors.ts";
import { short44, shortDateTime } from "@/lib/format.ts";
import { downloadCard, keycard } from "@/lib/keycard/client.ts";
import { mk, useKeyCards, type Me } from "@/lib/merchant.tsx";
import { useSignOutEverywhere } from "@/lib/session.ts";
import { KeyCardSetup } from "../keycard-setup.tsx";

export function Settings({ me }: { me: Me }) {
  return (
    <div className="flex flex-col gap-8">
      <Domain me={me} />
      <Cards me={me} />
      <Sessions />
    </div>
  );
}

type TxtRecord = { domain: string; txtName: string; txtValue: string };

function Domain({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [domain, setDomain] = useState(me.domain ?? "");
  const [rec, setRec] = useState<TxtRecord | null>(null);
  const [busy, setBusy] = useState<"set" | "verify" | null>(null);
  const [tx, setTx] = useState<{ hash: `0x${string}`; explorerUrl: string } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const id = useId();

  const set = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy("set"); setTx(null);
    try { setRec(await api<TxtRecord>("/merchants/me/domain", { body: zDomain.parse({ domain }) })); await qc.invalidateQueries({ queryKey: ["me"] }); }
    catch (x) { setErr(x); } finally { setBusy(null); }
  };
  const verify = async () => {
    setErr(null); setBusy("verify");
    try {
      const r = await api<{ relayerTx: { hash: `0x${string}`; explorerUrl: string } }>("/merchants/me/domain/verify", { body: {} });
      setTx(r.relayerTx);
      for (const ms of [0, 10_000, 30_000, 60_000]) setTimeout(() => qc.invalidateQueries({ queryKey: ["me"] }), ms);
    } catch (x) { setErr(x); } finally { setBusy(null); }
  };
  const d = err ? describeError(err) : null;

  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">DOMAIN</span>
      {me.domain && me.domainVerified && <div><DomainBadge domain={me.domain} verified /></div>}
      <p className="cb-muted" style={{ margin: 0 }}>Prove you own your website&apos;s domain. Customers then see it next to your name, attested on-chain.</p>
      <form className="flex flex-col gap-3" onSubmit={set}>
        <div className="cb-field">
          <label htmlFor={id}>Domain</label>
          <input id={id} className="cb-input cb-mono" value={domain} onChange={e => setDomain(e.target.value.trim())} placeholder="northwind.example" spellCheck={false} />
        </div>
        <div><Button type="submit" busy={busy === "set"} disabled={domain.length < 3}>{rec ? "Show the record again" : "Get the DNS record"}</Button></div>
      </form>
      {rec && (
        <div className="flex flex-col gap-3">
          <p style={{ margin: 0 }}>Publish this TXT record at your DNS provider, then verify.</p>
          <CopyField label="Name" value={rec.txtName} />
          <CopyField label="Value" value={rec.txtValue} />
        </div>
      )}
      {(rec || (me.domain && !me.domainVerified)) && (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={verify} busy={busy === "verify"}>Verify</Button>
          {tx && <span className="flex items-center gap-2">Verified. Attesting on-chain: <TxLink hash={tx.hash} href={tx.explorerUrl} /></span>}
        </div>
      )}
      {d && <ErrorCallout error={err} message={d.code === "DNS_RECORD_NOT_FOUND" ? "We couldn't find the record yet. DNS can take a few minutes." : undefined} />}
    </section>
  );
}

function Cards({ me }: { me: Me }) {
  const qc = useQueryClient();
  const cards = useKeyCards();
  const [importing, setImporting] = useState(false);
  const [locked, setLocked] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  const has = cards.data?.some(c => c.pqKeyHash.toLowerCase() === me.pqKeyHash.toLowerCase());

  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">KEY CARDS IN THIS BROWSER</span>
      <p className="cb-muted" style={{ margin: 0 }}>
        Stored encrypted in this browser only. Your merchant&apos;s on-chain key is <span className="cb-mono">{short44(me.pqKeyHash)}</span>.
      </p>
      {cards.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
        : cards.error ? <ErrorCallout message="This browser's key card storage isn't available (private window?)." />
        : !cards.data.length ? <p style={{ margin: 0 }}>No key card stored here yet.</p>
        : (
          <ul className="grid gap-4" style={{ listStyle: "none", margin: 0, padding: 0, gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
            {cards.data.map(c => {
              const current = c.pqKeyHash.toLowerCase() === me.pqKeyHash.toLowerCase();
              return (
                <li key={c.pqKeyHash} className="flex flex-col gap-2">
                  <KeyCard pqKeyHash={c.pqKeyHash} label={c.label} status={current ? "Active · on-chain" : "Not this merchant's key"} />
                  <span className="cb-muted" style={{ fontSize: 13 }}>Created {shortDateTime(c.createdAt)}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => downloadCard(c)}>Download</Button>
                    {!current && <Button size="sm" variant="ghost" onClick={async () => { await keycard.remove(c.pqKeyHash); await qc.invalidateQueries({ queryKey: mk.cards }); }}>Remove</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <div className="flex flex-wrap gap-2">
        {!importing && <Button onClick={() => { setImported(null); setImporting(true); }}>{has ? "Import another key card" : "Import your key card"}</Button>}
        <Button variant="ghost" onClick={async () => { await keycard.lock(); setLocked(true); setTimeout(() => setLocked(false), 2000); }}>{locked ? "Locked" : "Lock now"}</Button>
      </div>
      {/* Say it worked: the setup used to vanish the moment the box was ticked, which read as nothing happening. */}
      {imported && !importing && <p className="cb-muted" style={{ margin: 0 }} role="status">Key card {imported} imported. It&apos;s stored encrypted in this browser.</p>}
      {importing && <KeyCardSetup label={me.name} mode="import" title="Import a key card" onReady={c => { if (c) { setImported(short44(c.pqKeyHash)); setImporting(false); } }} />}
    </section>
  );
}

function Sessions() {
  const out = useSignOutEverywhere();
  const [asking, setAsking] = useState(false);
  const done = () => { void keycard.lock().catch(() => {}); };

  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">SESSIONS</span>
      <p className="cb-muted" style={{ margin: 0 }}>
        Signed in somewhere you don&apos;t use any more, or worried a session was copied? Sign out everywhere ends every
        signed-in session for this wallet, including this one. Your key card and your merchant aren&apos;t affected.
      </p>
      {!asking ? (
        <div><Button onClick={() => { out.reset(); setAsking(true); }}>Sign out everywhere</Button></div>
      ) : (
        <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Confirm sign out everywhere">
          <span>Sign out of every browser now?</span>
          <Button variant="primary" busy={out.isPending} onClick={() => out.mutate(undefined, { onSuccess: done })}>
            {out.isPending ? "Signing out…" : "Yes, sign out everywhere"}
          </Button>
          <Button variant="ghost" disabled={out.isPending} onClick={() => setAsking(false)}>Keep me signed in</Button>
        </div>
      )}
      {out.error && <ErrorCallout error={out.error} />}
    </section>
  );
}
