"use client";
import { useEffect, useId, useState } from "react";
import { useBalance } from "wagmi";
import { formatEther, getAddress, isAddress, parseEther, type Hex } from "viem";
import { zPrepareRegister } from "@chequebook/shared";
import { Button, ErrorCallout, NoticeBanner, ONBOARDING, SealBadge, StepTracker, TxLink } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { api } from "@/lib/api.ts";
import { describeError } from "@/lib/errors.ts";
import { short44 } from "@/lib/format.ts";
import type { KeyCardInfo } from "@/lib/keycard/types.ts";
import { nudge, SigningCancelled, useMe, usePqSigner, useRegistryTx } from "@/lib/merchant.tsx";
import { useApiConfig } from "@/lib/queries.ts";
import { cardErrorText, KeyCardSetup } from "./keycard-setup.tsx";

const MIN_GAS = parseEther("0.005");
const REGISTER_GAS = 4_500_000n;

type Stage = "idle" | "preparing" | "signing" | "wallet" | "mining" | "indexing" | "done";

/** Spec §6.3: name + payout → key card → self-test → prepare → PQ sign → the admin wallet sends registerMerchant. */
export function Onboarding({ admin }: { admin: `0x${string}` }) {
  const config = useApiConfig();
  const me = useMe();
  const [name, setName] = useState("");
  const [payout, setPayout] = useState<string>(admin);
  const [card, setCard] = useState<KeyCardInfo | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [err, setErr] = useState<unknown>(null);
  const signer = usePqSigner();
  const tx = useRegistryTx();
  const gas = useBalance({ address: admin, query: { refetchInterval: 15_000 } });
  const ids = { n: useId(), p: useId() };

  const payoutOk = isAddress(payout, { strict: false });
  const sameAsAdmin = payoutOk && payout.toLowerCase() === admin.toLowerCase();
  const nameOk = name.trim().length > 0 && name.trim().length <= 80;
  const missing = [
    !nameOk && (name.trim() ? "keep the business name under 80 characters" : "add your business name"),
    !payoutOk && "enter a valid payout address",
    !card && "finish the key card (create or import it, download it and tick \u201cI saved my key card\u201d)",
  ].filter(Boolean) as string[];
  const lowGas = gas.data !== undefined && gas.data.value < MIN_GAS;
  // One active step at a time: the first one not yet done. Later steps wait (inert) until it is.
  const step = !nameOk || !payoutOk ? 0 : !card ? 1 : 2;
  const section = (i: number) => ({
    className: i > step ? "cb-box cb-onboard__later flex flex-col gap-4" : "cb-box flex flex-col gap-4",
    inert: i > step || undefined,
    "aria-current": i === step ? ("step" as const) : undefined,
  });

  // After the tx is mined the indexer needs about a minute; poll /merchants/me.
  useEffect(() => {
    if (stage !== "indexing") return;
    if (me.data?.state === "merchant") { setStage("done"); return; }
    const t = setInterval(() => { void me.refetch(); }, 4_000);
    return () => clearInterval(t);
  }, [stage, me.data, me]);

  const register = async () => {
    if (!card) return;
    setErr(null);
    try {
      setStage("preparing");
      const body = zPrepareRegister.parse({ pqPublicKey: card.publicKey, payout: getAddress(payout), name: name.trim() });
      const prep = await api<{ digest: Hex; deadline: string; pqKeyHash: Hex }>("/merchants/prepare-register", { body });
      setStage("signing");
      const sig = await signer.sign(card.pqKeyHash, prep.digest,
        <>Seal your payout to <span className="cb-mono">{short44(payout)}</span> with this key card. You&apos;ll then send one transaction from your wallet.</>);
      setStage("wallet");
      const p = tx.send("registerMerchant", [card.publicKey, getAddress(payout), BigInt(prep.deadline), sig], REGISTER_GAS);
      // the hook flips to "mining" once the wallet returns a hash
      await p;
      setStage("indexing");
      if (config.data?.demoMode) await nudge();
    } catch (e) {
      setStage("idle");
      if (!(e instanceof SigningCancelled)) setErr(e);
    }
  };

  if (stage === "done" || (stage === "indexing" && me.data?.state === "merchant")) {
    return (
      <div className="flex flex-col gap-4">
        <NoticeBanner title="Payout sealed with ML-DSA-65">
          Only your key card can change where {name || "your"} cheques pay. {tx.hash && <TxLink hash={tx.hash} gas={tx.gasUsed} />}
        </NoticeBanner>
        <div><Button variant="primary" onClick={() => me.refetch()}>Open your dashboard</Button></div>
      </div>
    );
  }

  const busy = stage !== "idle";
  const label = {
    idle: "Seal payout and register", preparing: "Preparing…", signing: "Waiting for your key card…",
    wallet: tx.state === "mining" ? "Mining…" : "Confirm in your wallet…", mining: "Mining…", indexing: "Indexing…", done: "",
  }[stage];

  return (
    <div className="flex flex-col gap-8">
      <StepTracker row label="Registration steps" steps={ONBOARDING} current={step} working={busy} />
      <section {...section(0)} aria-label="Step 1: business">
        <span className="cb-box__coord cb-coord">1 · BUSINESS</span>
        <div className="cb-field">
          <label htmlFor={ids.n}>Business name</label>
          <input id={ids.n} className="cb-input" value={name} maxLength={80} onChange={e => setName(e.target.value)} disabled={busy} placeholder="e.g. Northwind Hosting"
            aria-describedby={`${ids.n}-h`} />
          <span id={`${ids.n}-h`} className="cb-field__hint">Customers see this on every plan and cheque.</span>
        </div>
        <div className="cb-field">
          <label htmlFor={ids.p}>Payout address</label>
          <input id={ids.p} className="cb-input cb-mono" value={payout} onChange={e => setPayout(e.target.value.trim())} disabled={busy}
            aria-invalid={!payoutOk || undefined} spellCheck={false} autoComplete="off" />
          {!payoutOk ? <span className="cb-field__hint cb-field__hint--err">That isn&apos;t an address.</span>
            : sameAsAdmin ? <span className="cb-field__hint">This is also your admin wallet. Fine for a demo; in production pay out to a separate (ideally cold) address.</span>
            : <span className="cb-field__hint">Cheques pay here. Changing it later needs your key card and a {config.data ? Math.round(config.data.routeDelay / 60) : "…"} min notice.</span>}
        </div>
      </section>

      <section {...section(1)} aria-label="Step 2: key card">
        <span className="cb-box__coord cb-coord">2 · KEY CARD</span>
        {step < 1 && <p className="cb-muted" style={{ margin: 0 }}>Add your business name and payout address first.</p>}
        <KeyCardSetup label={name.trim() || "Merchant"} onReady={setCard} />
      </section>

      <section {...section(2)} aria-label="Step 3: register">
        <span className="cb-box__coord cb-coord">3 · REGISTER</span>
        <p className="cb-muted" style={{ margin: 0 }}>
          Your key card signs the registration, then your wallet sends it (about 4.0M gas; the post-quantum check runs on-chain).
        </p>
        {/* Spec §6.3 step 6: say what the transaction needs before asking for it. */}
        <p className="cb-muted" style={{ margin: 0, fontSize: 13 }} data-testid="register-gas">
          Gas: about 0.005 tQDAY{gas.data !== undefined && <> · your wallet has <span className="t-mono-data">{Number(formatEther(gas.data.value)).toFixed(4)}</span> tQDAY</>}.
        </p>
        {lowGas && (
          <ErrorCallout tone="neutral" message={<>Your wallet has under 0.005 tQDAY for gas. {config.data?.demoMode ? "The demo faucet sends 0.01 tQDAY once per address." : "Top it up first."}</>}
            action={config.data?.demoMode && <GasFaucet address={admin} onSent={() => gas.refetch()} />} />
        )}
        {card && <div><SealBadge pqKeyHash={card.pqKeyHash}>Key {short44(card.pqKeyHash)}</SealBadge></div>}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={register} busy={busy} disabled={!card || !nameOk || !payoutOk || busy}>{label}</Button>
          {tx.hash && <TxLink hash={tx.hash} gas={tx.state === "mining" ? "pending" : tx.gasUsed} />}
        </div>
        {stage === "indexing" && (
          <p className="cb-muted flex items-center gap-2" style={{ margin: 0 }} role="status">
            <Spinner />Registered on-chain. Waiting for the indexer (about 1 min); this page moves on by itself.
          </p>
        )}
        {/* Name what is still missing: Register was disabled by an empty name with nothing saying so. */}
        {!busy && missing.length > 0 && <p className="cb-muted" style={{ margin: 0, fontSize: 13 }} role="status">To register: {missing.join("; ")}.</p>}
        {!!err && <RegisterError err={err} />}
      </section>
      {signer.dialog}
    </div>
  );
}

function RegisterError({ err }: { err: unknown }) {
  const card = cardErrorText(err);
  if (card) return <ErrorCallout message={card} />;
  const d = describeError(err);
  if (d.code === "USER_REJECTED") return <ErrorCallout tone="neutral" message="Cancelled. Nothing was sent." />;
  if (err instanceof Error && err.message === "reverted") return <ErrorCallout message="The registration reverted on-chain. Prepare it again (the signed deadline may have passed)." />;
  return <ErrorCallout error={err} />;
}

function GasFaucet({ address, onSent }: { address: `0x${string}`; onSent: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState<unknown>(null);
  if (err) return <span className="cb-muted" style={{ fontSize: 13 }}>{describeError(err).message}</span>;
  return (
    <Button size="sm" busy={state === "sending"} disabled={state === "sent"}
      onClick={async () => { setState("sending"); try { await api("/demo/faucet", { body: { address } }); setState("sent"); setTimeout(onSent, 8_000); } catch (e) { setErr(e); setState("idle"); } }}>
      {state === "sent" ? "Sent. Arriving…" : "Get test funds"}
    </Button>
  );
}
