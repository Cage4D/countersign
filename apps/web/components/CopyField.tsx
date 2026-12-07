"use client";
import { useId, useState } from "react";
import { Button } from "./Button.tsx";

/** A read-only value with a Copy button (TXT records, webhook secrets, plan links). */
export function CopyField({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const id = useId();
  return (
    <div className="cb-field">
      <label htmlFor={id}>{label}</label>
      <div className="flex items-center gap-2">
        <input id={id} className={`cb-input${mono ? " cb-mono" : ""}`} readOnly value={value} onFocus={e => e.currentTarget.select()} />
        <Button size="sm" onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200); } catch {} }}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <span className="cb-sr" aria-live="polite">{copied ? "Copied" : ""}</span>
    </div>
  );
}
