/// <reference lib="webworker" />
/**
 * The ML-DSA-65 key card lives here and only here (spec §6.2).
 * The secret key is generated, decrypted, used and zeroed inside this worker; the main thread only ever
 * receives public keys, fingerprints, ciphertext and signatures. Nothing in this file logs.
 */
import { mldsa65Keygen, mldsa65Sign } from "@chequebook/shared";
import type { Hex } from "viem";
import { assertPair, decryptCard, encryptCard, KcError, parseFile, toHex, weakerKdf, zero } from "./core.ts";
import { MIN_PASSPHRASE, UNLOCK_MS, type KeyCardErrorCode, type KeyCardFile, type KeyCardInfo, type WorkerRequest } from "./types.ts";

declare const self: DedicatedWorkerGlobalScope;

// ---------- storage (IndexedDB, keyed by pqKeyHash) ----------
const DB = "chequebook-keycards", STORE = "cards";
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const r = f(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); res(r.result); };
    t.onerror = () => { d.close(); rej(t.error); };
  });
}
const put = (c: KeyCardFile) => tx("readwrite", s => s.put(c, c.pqKeyHash.toLowerCase()));
const get = async (h: Hex) => {
  const c = await tx<KeyCardFile | undefined>("readonly", s => s.get(h.toLowerCase()));
  if (!c) throw new KcError("NOT_FOUND", "this browser doesn't hold that key card");
  return c;
};
const all = () => tx<KeyCardFile[]>("readonly", s => s.getAll());
const del = (h: Hex) => tx("readwrite", s => s.delete(h.toLowerCase()));

const info = (f: KeyCardFile): KeyCardInfo => ({ pqKeyHash: f.pqKeyHash, publicKey: f.publicKey, label: f.label, createdAt: f.createdAt, file: f });

// ---------- "keep unlocked for 5 min" ----------
const unlocked = new Map<string, { sk: Uint8Array; timer: ReturnType<typeof setTimeout> }>();
function keep(h: Hex, sk: Uint8Array) {
  forget(h);
  const k = h.toLowerCase();
  unlocked.set(k, { sk, timer: setTimeout(() => forget(h), UNLOCK_MS) });
}
function forget(h: Hex) {
  const k = h.toLowerCase(); const u = unlocked.get(k);
  if (u) { clearTimeout(u.timer); zero(u.sk); unlocked.delete(k); }
}

// ---------- ops ----------
async function handle(r: WorkerRequest): Promise<unknown> {
  switch (r.op) {
    case "generate": {
      if (r.passphrase.length < MIN_PASSPHRASE) throw new KcError("WEAK_PASSPHRASE", `use at least ${MIN_PASSPHRASE} characters`);
      const { publicKey, secretKey } = mldsa65Keygen();
      try {
        const card = await encryptCard(secretKey, toHex(publicKey), r.passphrase, r.label);
        await put(card);
        return { ...info(card), testSig: r.testDigest ? mldsa65Sign(secretKey, r.testDigest) : undefined };
      } finally { zero(secretKey); }
    }
    case "import": {
      const p = await parseFile(r.file);
      let sk: Uint8Array | null = null;
      try {
        let card: KeyCardFile;
        if (p.kind === "encrypted") {
          sk = await decryptCard(p.card, r.passphrase);
          // Never keep weaker scrypt settings than a new card gets (spec §6.2: N=2^17, r=8, p=1).
          card = weakerKdf(p.card.kdf) ? await encryptCard(sk, p.card.publicKey, r.passphrase, p.card.label || r.label || "Imported key card") : p.card;
        } else {
          sk = p.sk;
          card = await encryptCard(sk, p.publicKey, r.passphrase, r.label ?? p.label ?? "Imported key card");
        }
        assertPair(sk, card.publicKey);
        await put(card);
        return { ...info(card), testSig: r.testDigest ? mldsa65Sign(sk, r.testDigest) : undefined };
      } finally { zero(sk); }
    }
    case "sign": {
      const k = r.pqKeyHash.toLowerCase();
      const cached = unlocked.get(k);
      if (cached) return mldsa65Sign(cached.sk, r.digest);
      if (!r.passphrase) throw new KcError("WRONG_PASSPHRASE", "passphrase required");
      const sk = await decryptCard(await get(r.pqKeyHash), r.passphrase);
      const sig = mldsa65Sign(sk, r.digest);
      if (r.keepUnlocked) keep(r.pqKeyHash, sk); else zero(sk);
      return sig;
    }
    case "isUnlocked": return unlocked.has(r.pqKeyHash.toLowerCase());
    case "lock": for (const k of [...unlocked.keys()]) forget(k as Hex); return true;
    case "list": return (await all()).map(info);
    case "remove": forget(r.pqKeyHash); await del(r.pqKeyHash); return true;
  }
}

self.onmessage = async (e: MessageEvent<{ id: number; req: WorkerRequest }>) => {
  const { id, req } = e.data;
  try { self.postMessage({ id, ok: true, result: await handle(req) }); }
  catch (err) {
    const code: KeyCardErrorCode = err instanceof KcError ? err.code : "INTERNAL";
    const message = err instanceof KcError ? err.message : "the key card worker failed";
    self.postMessage({ id, ok: false, error: { code, message } });
  }
};
