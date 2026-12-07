"use client";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { parseUnits } from "viem";
import type { PlanView } from "@chequebook/shared";
import { Button, ButtonLink, ErrorCallout, TxLink } from "@/components/index.ts";
import { CopyField } from "@/components/CopyField.tsx";
import { Spinner } from "@/components/icons.tsx";
import { describeError } from "@/lib/errors.ts";
import { duration, planSummary } from "@/lib/format.ts";
import { mk, nudge, useMyPlans, useRegistryTx, type Me } from "@/lib/merchant.tsx";
import { useApiConfig } from "@/lib/queries.ts";

const UNITS = { minutes: 60, hours: 3600, days: 86400 } as const;
type Unit = keyof typeof UNITS;

export function Plans({ me }: { me: Me }) {
  const q = useMyPlans();
  return (
    <div className="flex flex-col gap-8">
      <CreatePlan me={me} />
      <section className="bg-canvas flex flex-col gap-3" aria-label="Your plans">
        <h2 className="t-heading" style={{ margin: 0 }}>Your plans</h2>
        {q.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
          : q.error ? <ErrorCallout error={q.error} />
          : !q.data.plans.length ? <p className="cb-muted">No plans yet. Create one above, then share its link.</p>
          : <ul className="flex flex-col gap-4" style={{ listStyle: "none", margin: 0, padding: 0 }}>{[...q.data.plans].reverse().map(p => <PlanItem key={p.id} p={p} />)}</ul>}
      </section>
    </div>
  );
}

function PlanItem({ p }: { p: PlanView }) {
  const qc = useQueryClient();
  const config = useApiConfig();
  const tx = useRegistryTx();
  const [confirm, setConfirm] = useState(false);
  const link = typeof window === "undefined" ? `/p/${p.id}` : `${window.location.origin}/p/${p.id}`;
  const deactivate = async () => {
    try {
      await tx.send("deactivatePlan", [BigInt(p.id)]);
      if (config.data?.demoMode) await nudge();
      await qc.invalidateQueries({ queryKey: mk.plans });
    } catch { /* shown below */ } finally { setConfirm(false); }
  };
  const err = tx.error ? describeError(tx.error) : null;
  return (
    <li className="cb-box flex flex-col gap-3">
      <span className="cb-box__coord cb-coord">PLAN {p.id}{p.active ? "" : " · INACTIVE"}</span>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <span className="t-heading">{p.name}</span>
        <span className="cb-muted">{planSummary(p)} · each cashable for {duration(p.cashWindow)}</span>
      </div>
      {p.active ? (
        <>
          <CopyField label="Plan link" value={link} />
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink size="sm" variant="ghost" href={`/p/${p.id}`}>Open</ButtonLink>
            {!confirm ? <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} busy={tx.busy}>Deactivate</Button> : (
              <>
                <span className="cb-muted" style={{ fontSize: 13 }}>New customers won&apos;t be able to write this plan. Existing books keep cashing.</span>
                <Button size="sm" onClick={deactivate} busy={tx.busy}>{tx.state === "mining" ? "Mining…" : "Deactivate plan"}</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)} disabled={tx.busy}>Keep it</Button>
              </>
            )}
            {tx.hash && <TxLink hash={tx.hash} gas={tx.state === "mining" ? "pending" : tx.gasUsed} />}
          </div>
        </>
      ) : <p className="cb-muted" style={{ margin: 0 }}>Deactivated. Existing cheque books still cash on schedule.</p>}
      {err && (err.code === "USER_REJECTED" ? <ErrorCallout tone="neutral" message="Cancelled. Nothing was sent." /> : <ErrorCallout error={tx.error} />)}
    </li>
  );
}

/** Spec §6.4: the merchant's wallet sends createPlan; inputs mirror the contract's checks. */
function CreatePlan({ me }: { me: Me }) {
  const qc = useQueryClient();
  const config = useApiConfig();
  const tx = useRegistryTx();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("0.50");
  const [count, setCount] = useState("3");
  const [every, setEvery] = useState("2");
  const [everyUnit, setEveryUnit] = useState<Unit>("minutes");
  const [win, setWin] = useState("5");
  const [winUnit, setWinUnit] = useState<Unit>("minutes");
  const [done, setDone] = useState(false);
  const ids = { n: useId(), a: useId(), c: useId(), e: useId(), w: useId() };

  const amt = (() => { try { return /^\d+(\.\d{1,6})?$/.test(amount.trim()) ? parseUnits(amount.trim(), 6) : null; } catch { return null; } })();
  const n = Number(count);
  const interval = Math.round(Number(every) * UNITS[everyUnit]);
  const cashWindow = Math.round(Number(win) * UNITS[winUnit]);
  const errors = {
    name: !name.trim() ? "Give the plan a name." : name.trim().length > 40 ? "Keep it under 40 characters." : null,
    amount: amt === null ? "Up to 6 decimals, e.g. 9.99." : amt <= 0n ? "Must be more than 0." : null,
    count: !Number.isInteger(n) || n < 1 || n > 12 ? "From 1 to 12 cheques." : null,
    interval: !Number.isFinite(interval) || interval < 60 ? "At least 1 minute." : null,
    window: !Number.isFinite(cashWindow) || cashWindow < 60 ? "At least 1 minute." : null,
  };
  const valid = Object.values(errors).every(e => !e);
  const preview = valid ? `${n} cheque${n === 1 ? "" : "s"} of ${amount.trim()} tUSD8, ${n > 1 ? `one every ${duration(interval)}` : "once"}; each can be cashed for ${duration(cashWindow)} after its date.` : null;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || amt === null) return;
    setDone(false);
    try {
      await tx.send("createPlan", [BigInt(me.id), amt, BigInt(interval), n, BigInt(cashWindow), name.trim()]);
      setDone(true); setName("");
      if (config.data?.demoMode) await nudge();
      await qc.invalidateQueries({ queryKey: mk.plans });
      // the indexer may lag: poll a few more times
      for (const ms of [5_000, 15_000, 30_000]) setTimeout(() => qc.invalidateQueries({ queryKey: mk.plans }), ms);
    } catch { /* shown below */ }
  };
  const err = tx.error ? describeError(tx.error) : null;

  return (
    <form className="cb-box flex flex-col gap-4" onSubmit={create} noValidate>
      <span className="cb-box__coord cb-coord">NEW PLAN</span>
      <Field id={ids.n} label="Name" error={name ? errors.name : null}>
        <input id={ids.n} className="cb-input" value={name} onChange={e => setName(e.target.value)} placeholder="Starter" maxLength={40} />
      </Field>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <Field id={ids.a} label="Amount per cheque (tUSD8)" error={errors.amount}>
          <input id={ids.a} className="cb-input" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
        </Field>
        <Field id={ids.c} label="Number of cheques" error={errors.count}>
          <input id={ids.c} className="cb-input" type="number" min={1} max={12} value={count} onChange={e => setCount(e.target.value)} />
        </Field>
        <Field id={ids.e} label="Every" error={errors.interval}>
          <UnitInput id={ids.e} value={every} onValue={setEvery} unit={everyUnit} onUnit={setEveryUnit} />
        </Field>
        <Field id={ids.w} label="Cashable for" error={errors.window}>
          <UnitInput id={ids.w} value={win} onValue={setWin} unit={winUnit} onUnit={setWinUnit} />
        </Field>
      </div>
      <p className="cb-muted" style={{ margin: 0 }} aria-live="polite">{preview ?? "Fix the fields above to see the plan."}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={!valid || tx.busy} busy={tx.busy}>
          {tx.state === "wallet" ? "Confirm in your wallet…" : tx.state === "mining" ? "Mining…" : "Create plan"}
        </Button>
        {tx.hash && <TxLink hash={tx.hash} gas={tx.state === "mining" ? "pending" : tx.gasUsed} />}
        {done && <span role="status">Plan created. It appears below once indexed.</span>}
      </div>
      {err && (err.code === "USER_REJECTED" ? <ErrorCallout tone="neutral" message="Cancelled. Nothing was sent." /> : <ErrorCallout error={tx.error} />)}
    </form>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error: string | null; children: React.ReactNode }) {
  return (
    <div className="cb-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <span className="cb-field__hint cb-field__hint--err">{error}</span>}
    </div>
  );
}

function UnitInput({ id, value, onValue, unit, onUnit }: { id: string; value: string; onValue: (v: string) => void; unit: Unit; onUnit: (u: Unit) => void }) {
  return (
    <div className="flex gap-2">
      <input id={id} className="cb-input" type="number" min={1} step="any" value={value} onChange={e => onValue(e.target.value)} style={{ flex: 1 }} />
      <select className="cb-input" style={{ width: 120 }} aria-label="Unit" value={unit} onChange={e => onUnit(e.target.value as Unit)}>
        {Object.keys(UNITS).map(u => <option key={u} value={u}>{u}</option>)}
      </select>
    </div>
  );
}
