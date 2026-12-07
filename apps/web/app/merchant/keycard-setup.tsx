"use client";
import { useEffect, useId, useRef, useState } from "react";
import { toHex, type Hex } from "viem";
import { Button, ErrorCallout, KeyCard } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { api } from "@/lib/api.ts";
import { downloadCard, keycard, KeyCardError, passphraseStrength } from "@/lib/keycard/client.ts";
import type { KeyCardInfo } from "@/lib/keycard/types.ts";
import { MIN_PASSPHRASE } from "@/lib/keycard/types.ts";
import { useQueryClient } from "@tanstack/react-query";
import { mk } from "@/lib/merchant.tsx";
import { motionMs } from "@/lib/motion-tokens.ts";

const CARD_ERRORS: Record<string, string> = {
  WRONG_PASSPHRASE: "That passphrase doesn't open this key card.",
  BAD_FILE: "That file isn't a Chequebook key card.",
  KEY_MISMATCH: "This key card is damaged: its secret doesn't match its public key.",
  WEAK_PASSPHRASE: `Use at least ${MIN_PASSPHRASE} characters.`,
  NOT_FOUND: "This browser doesn't hold that key card.",
};
export const cardErrorText = (e: unknown) => (e instanceof KeyCardError ? CARD_ERRORS[e.code] ?? "The key card couldn't be used. Try again." : null);

type Phase = "form" | "working" | "testing" | "ready" | "failed";

/**
 * Create or import an ML-DSA-65 key card (spec §6.2): passphrase → worker → self-test against the deployed
 * verifier → download → "I saved my key card". Calls onReady once all of that is true.
 */
export function KeyCardSetup({ label, onReady, mode: initialMode = "create", allowImport = true, title = "Your post-quantum key card" }: {
  label: string;
  onReady: (card: KeyCardInfo | null) => void;
  mode?: "create" | "import";
  allowImport?: boolean;
  title?: string;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState(initialMode);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("form");
  const [card, setCard] = useState<KeyCardInfo | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const ids = { p: useId(), p2: useId(), f: useId(), h: useId(), dl: useId() };
  /** Switching source clears a stale error; a click also puts the cursor in that form's first field. */
  const choose = (m: "create" | "import", focusField: boolean) => {
    setMode(m); setErr(null);
    if (focusField) requestAnimationFrame(() => document.getElementById(m === "create" ? ids.p : ids.f)?.focus());
  };
  const strength = passphraseStrength(pass);
  const mismatch = mode === "create" && pass2.length > 0 && pass !== pass2;
  const canGo = pass.length >= MIN_PASSPHRASE && (mode === "create" ? pass === pass2 : !!file);

  const go = async () => {
    setErr(null); setPhase("working");
    const testDigest = toHex(crypto.getRandomValues(new Uint8Array(32))) as Hex;
    try {
      const r = mode === "create" ? await keycard.generate(pass, label, testDigest) : await keycard.import(file!, pass, label, testDigest);
      setPass(""); setPass2("");
      setCard(r);
      await qc.invalidateQueries({ queryKey: mk.cards });
      setPhase("testing");
      const { ok } = await api<{ ok: boolean }>("/merchants/pq/self-test", { body: { pqPublicKey: r.publicKey, digest: testDigest, pqSig: r.testSig } });
      setPhase(ok ? "ready" : "failed");
    } catch (e) {
      setErr(e); setPhase(card ? "failed" : "form");
    }
  };

  const ready = phase === "ready" && downloaded && saved;
  // Tell the parent as soon as the card is safe to use, and if it stops being so.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => { onReadyRef.current(ready ? card : null); }, [ready, card]);

  if (card) {
    return (
      <div className="flex flex-col gap-4">
        <KeyCard pqKeyHash={card.pqKeyHash} label={card.label} />
        {phase === "testing" && <p className="cb-muted flex items-center gap-2" style={{ margin: 0 }}><Spinner />Checking the key against the deployed verifier…</p>}
        {phase === "failed" && (
          <ErrorCallout message={<>The deployed verifier rejected this key&apos;s test signature. Generate a new key card.</>}
            action={<Button size="sm" onClick={() => { setCard(null); setPhase("form"); }}>Start over</Button>} />
        )}
        {phase === "ready" && (
          <>
            <p className="cb-muted" style={{ margin: 0 }}>Self-test passed: the on-chain verifier accepts this key.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => { downloadCard(card); setDownloaded(true); }}>{downloaded ? "Download again" : "Download key card"}</Button>
              <span className="cb-muted" style={{ fontSize: 13 }}>Encrypted with your passphrase. Without it and this file, nobody (including you) can change your payout.</span>
            </div>
            {/* Confirming only unlocks after a download, and says so: a silently disabled box read as broken. */}
            <div className="flex flex-col gap-1">
              <label className="cb-check">
                <input type="checkbox" checked={saved} disabled={!downloaded} aria-describedby={downloaded ? undefined : ids.dl}
                  onChange={e => setSaved(e.target.checked)} /> I saved my key card somewhere safe
              </label>
              {!downloaded && <span id={ids.dl} className="cb-field__hint">Download your key card first, then tick this.</span>}
            </div>
          </>
        )}
        {!!err && <ErrorCallout message={cardErrorText(err) ?? undefined} error={cardErrorText(err) ? undefined : err} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className="t-heading" style={{ margin: 0 }}>{title}</h3>
      {allowImport && <SourceSwitch mode={mode} onChange={choose} />}
      <p className="cb-muted" style={{ margin: 0 }}>
        {mode === "create"
          ? "We generate an ML-DSA-65 key in this browser and encrypt it with your passphrase. It never leaves this device unencrypted, and it is never sent to us."
          : "Choose a Chequebook key card file. For an encrypted card, enter its passphrase. For the plaintext demo card, choose a passphrase to encrypt it with."}
      </p>
      {mode === "import" && (
        <div className="cb-field">
          <label htmlFor={ids.f}>Key card file</label>
          <input id={ids.f} className="cb-input" style={{ paddingTop: 10 }} type="file" accept="application/json,.json" onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </div>
      )}
      <div className="cb-field">
        <label htmlFor={ids.p}>Passphrase</label>
        <input id={ids.p} className="cb-input" type="password" autoComplete="new-password" value={pass} onChange={e => setPass(e.target.value)} aria-describedby={ids.h} />
        <span id={ids.h} className="cb-field__hint">{pass ? strength.hint : `At least ${MIN_PASSPHRASE} characters. A few unrelated words work well.`}</span>
      </div>
      {mode === "create" && (
        <div className="cb-field">
          <label htmlFor={ids.p2}>Repeat passphrase</label>
          <input id={ids.p2} className="cb-input" type="password" autoComplete="new-password" value={pass2} onChange={e => setPass2(e.target.value)} aria-invalid={mismatch || undefined} />
          {mismatch && <span className="cb-field__hint cb-field__hint--err">The passphrases don&apos;t match.</span>}
        </div>
      )}
      <div>
        <Button onClick={go} disabled={!canGo} busy={phase === "working"}>
          {phase === "working" ? (mode === "create" ? "Generating and encrypting…" : "Checking the key card…") : mode === "create" ? "Create key card" : "Import key card"}
        </Button>
      </div>
      {!!err && <ErrorCallout message={cardErrorText(err) ?? undefined} error={cardErrorText(err) ? undefined : err} />}
    </div>
  );
}

const SOURCES = [
  { mode: "create", label: "Create new" },
  { mode: "import", label: "Import a file" },
] as const;

/**
 * Create / import as one segmented switch (a radio group): a dark pill with a lit rim sits under the chosen side and
 * slides on a click (globals.css .cb-seg), so neither side reads as a button waiting to be pressed. Arrow keys move
 * between the two, like any radio group, and the pill moves without animating. Nothing animates on first render.
 */
function SourceSwitch({ mode, onChange }: { mode: "create" | "import"; onChange: (m: "create" | "import", focusField: boolean) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // The slide is armed a frame after mount (so the first render never animates, and a change always meets a
  // transition that's already in place). A keyboard change sets `instant` for that one change, then re-arms.
  const [ready, setReady] = useState(false);
  const [instant, setInstant] = useState(false);
  const pill = useRef<HTMLSpanElement>(null);
  /**
   * A pointer change: a brief motion blur that follows the pill's speed. The slide is ease-out, so it's fastest at the
   * start: the blur peaks early and is gone by the time the pill is ~95% of the way there.
   */
  const blur = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    pill.current?.animate?.([{ filter: "blur(0px)" }, { filter: "blur(1.5px)", offset: 0.12 }, { filter: "blur(0px)", offset: 0.5 }, { filter: "blur(0px)" }],
      { duration: motionMs("--dur-move", 300), easing: "linear" });
  };
  useEffect(() => { const r = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(r); }, []);
  useEffect(() => {
    if (!instant) return;
    let r = requestAnimationFrame(() => { r = requestAnimationFrame(() => setInstant(false)); });
    return () => cancelAnimationFrame(r);
  }, [instant, mode]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const next = (i + 1) % SOURCES.length;
    refs.current[next]?.focus();
    setInstant(true);
    onChange(SOURCES[next].mode, false); // arrows keep focus on the switch, like any radio group
  };
  return (
    <div role="radiogroup" aria-label="Key card source" className="cb-seg"
      data-pos={SOURCES.findIndex(o => o.mode === mode)} data-ready={ready ? "" : undefined} data-instant={instant ? "" : undefined}>
      <span ref={pill} className="cb-seg__pill" aria-hidden="true" />
      {SOURCES.map((o, i) => (
        <button key={o.mode} ref={el => { refs.current[i] = el; }} type="button" role="radio" className="cb-seg__opt"
          aria-checked={mode === o.mode} tabIndex={mode === o.mode ? 0 : -1}
          onClick={e => { if (mode !== o.mode) { if (e.detail === 0) setInstant(true); else blur(); } onChange(o.mode, true); }} onKeyDown={e => onKey(e, i)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
