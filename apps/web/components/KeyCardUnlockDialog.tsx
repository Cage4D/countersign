"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { SealBadge } from "./SealBadge.tsx";
import { short44 } from "@/lib/format.ts";

export class WrongPassphraseError extends Error {
  constructor() { super("wrong passphrase"); this.name = "WrongPassphraseError"; }
}

type Props = {
  open: boolean;
  /** Fingerprint shown so the merchant can compare it with the on-chain key. */
  pqKeyHash: string;
  /** Exactly what will be signed, in one or two sentences. */
  children: ReactNode;
  /**
   * Called with the passphrase. The caller decrypts in its worker, signs and zeroes the key there;
   * this component only ever sees the passphrase. Throw WrongPassphraseError for a bad passphrase.
   */
  onUnlock: (passphrase: string, keepUnlocked: boolean) => Promise<void>;
  onClose: () => void;
  /** Busy label from the caller: "Unlocking…" then "Signing…". */
  stage?: "unlocking" | "signing" | null;
  /** Render in place (for /dev/ui) instead of as a modal. */
  inline?: boolean;
};

/** Passphrase sheet before every PQ signature. Escape and Cancel close it; focus returns to the opener. */
export function KeyCardUnlockDialog({ open, pqKeyHash, children, onUnlock, onClose, stage, inline }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [pass, setPass] = useState("");
  const [keep, setKeep] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = { t: useId(), p: useId(), h: useId() };

  // The element to give focus back to. Remembered on focus rather than read when the dialog opens: by then the
  // button that asked for a signature is usually disabled (busy), so document.activeElement is already <body>.
  const lastFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (inline) return;
    const onFocus = (e: FocusEvent) => { if (!ref.current?.contains(e.target as Node)) lastFocus.current = e.target as HTMLElement; };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [inline]);

  useEffect(() => {
    const d = ref.current;
    if (inline || !d) return;
    if (open && !d.open) {
      const active = document.activeElement as HTMLElement | null;
      opener.current = active && active !== document.body ? active : lastFocus.current;
      d.showModal();
      input.current?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open, inline]);

  // A wrong passphrase puts the cursor back in the field. This runs after the re-render that re-enables the
  // input: focusing it in the catch below, while it is still disabled, dropped focus on <body>.
  useEffect(() => { if (err && !busy) input.current?.focus(); }, [err, busy]);

  // Reset and give focus back whenever it closes.
  useEffect(() => {
    if (open) return;
    setPass(""); setErr(null); setBusy(false); setKeep(false);
    // A frame later: the opener (e.g. "Sign with key card") is still disabled while its request settles.
    const el = opener.current; opener.current = null;
    if (!el) return;
    const r = requestAnimationFrame(() => { if (el.isConnected) el.focus(); });
    return () => cancelAnimationFrame(r);
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pass || busy) return;
    setBusy(true); setErr(null);
    try {
      await onUnlock(pass, keep);
    } catch (x) {
      setErr(x instanceof WrongPassphraseError ? "That passphrase doesn't open this key card." : "Couldn't unlock the key card. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const label = stage === "signing" ? "Signing…" : busy || stage === "unlocking" ? "Unlocking…" : "Unlock and sign";
  const body = (
    <form className="cb-dialog" onSubmit={submit} aria-labelledby={ids.t} {...(inline ? { role: "dialog" } : {})}>
      <h2 className="cb-heading" id={ids.t}>Unlock your key card</h2>
      <p className="cb-muted" style={{ margin: 0 }}>{children}</p>
      <span style={{ alignSelf: "flex-start" }}><SealBadge>Key {short44(pqKeyHash)}</SealBadge></span>
      <div className="cb-field">
        <label htmlFor={ids.p}>Passphrase</label>
        <input ref={input} id={ids.p} className="cb-input" type="password" autoComplete="current-password" value={pass}
          onChange={e => setPass(e.target.value)} aria-invalid={err ? true : undefined} aria-describedby={err ? ids.h : undefined} disabled={busy} />
        {err && <span className="cb-field__hint cb-field__hint--err" id={ids.h} role="alert">{err}</span>}
      </div>
      <label className="cb-check"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} disabled={busy} /> Keep unlocked for 5 min</label>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" busy={busy || !!stage} disabled={!pass}>{label}</Button>
      </div>
    </form>
  );

  if (inline) return open ? body : null;
  return (
    // Escape is the only way the browser closes it on its own: turn that into onClose and let `open` do the closing.
    // No onClose on <dialog>: its close event is queued, so after a signature it fired once the next request
    // (key rotation's second card) had already reopened the dialog, and cancelled that request.
    <dialog ref={ref} className="cb-modal" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
      style={{ padding: 0, border: 0, background: "transparent", color: "inherit", maxWidth: "calc(100% - 32px)" }}>
      {body}
    </dialog>
  );
}
