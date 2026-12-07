"use client";
import type { Hex } from "viem";
import type { GenerateResult, KeyCardErrorCode, KeyCardInfo, WorkerRequest } from "./types.ts";

export class KeyCardError extends Error {
  constructor(public code: KeyCardErrorCode, message: string) { super(message); this.name = "KeyCardError"; }
}

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { res: (v: any) => void; rej: (e: unknown) => void }>();

/** Spawned on first use, so noble's ML-DSA and scrypt load only on merchant pages. */
function w(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./keycard.worker.ts", import.meta.url), { type: "module", name: "keycard" });
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: { code: KeyCardErrorCode; message: string } }>) => {
    const p = pending.get(e.data.id); if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.res(e.data.result); else p.rej(new KeyCardError(e.data.error!.code, e.data.error!.message));
  };
  worker.onerror = () => { for (const p of pending.values()) p.rej(new KeyCardError("INTERNAL", "the key card worker crashed")); pending.clear(); worker = null; };
  return worker;
}

function call<T>(req: WorkerRequest): Promise<T> {
  const id = ++seq;
  return new Promise<T>((res, rej) => { pending.set(id, { res, rej }); w().postMessage({ id, req }); });
}

/** The only way the app touches a key card. Every method returns public data or a signature, never the secret. */
export const keycard = {
  generate: (passphrase: string, label: string, testDigest?: Hex) => call<GenerateResult>({ op: "generate", passphrase, label, testDigest }),
  /** The File object is handed to the worker unread. */
  import: (file: Blob, passphrase: string, label?: string, testDigest?: Hex) => call<GenerateResult>({ op: "import", file, passphrase, label, testDigest }),
  sign: (pqKeyHash: Hex, digest: Hex, passphrase?: string, keepUnlocked?: boolean) => call<Hex>({ op: "sign", pqKeyHash, digest, passphrase, keepUnlocked }),
  isUnlocked: (pqKeyHash: Hex) => call<boolean>({ op: "isUnlocked", pqKeyHash }),
  lock: () => call<boolean>({ op: "lock" }),
  list: () => call<KeyCardInfo[]>({ op: "list" }),
  remove: (pqKeyHash: Hex) => call<boolean>({ op: "remove", pqKeyHash }),
};

/** Save the encrypted card as a JSON file. */
export function downloadCard(card: KeyCardInfo) {
  const blob = new Blob([JSON.stringify(card.file, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `chequebook-keycard-${card.pqKeyHash.slice(2, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** A rough strength hint for the passphrase field (length + character classes). */
export function passphraseStrength(p: string): { score: 0 | 1 | 2 | 3; hint: string } {
  if (p.length < 12) return { score: 0, hint: `${12 - p.length} more character${12 - p.length === 1 ? "" : "s"} needed` };
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(p)).length + (p.includes(" ") ? 1 : 0);
  if (p.length >= 20 || (p.length >= 16 && classes >= 3)) return { score: 3, hint: "Strong" };
  if (classes >= 2) return { score: 2, hint: "Good. Longer is stronger" };
  return { score: 1, hint: "Weak: add words, digits or symbols" };
}
