/**
 * Key card crypto: scrypt → AES-256-GCM, card parsing and the key-pair check.
 * Imported only by keycard.worker.ts (and tests). Never import this from a component.
 */
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { mldsa65Sign, mldsa65Verify, pqKeyHash, PQ_PK_LENGTH } from "@chequebook/shared";
import type { Hex } from "viem";
import { MIN_PASSPHRASE, type KeyCardErrorCode, type KeyCardFile } from "./types.ts";

export const SK_LENGTH = 4032;
export const KDF = { name: "scrypt" as const, N: 2 ** 17, r: 8, p: 1 };

export class KcError extends Error { constructor(public code: KeyCardErrorCode, msg: string) { super(msg); } }

// ---------- bytes ----------
export const toHex = (b: Uint8Array): Hex => `0x${Array.from(b, x => x.toString(16).padStart(2, "0")).join("")}` as Hex;
export function fromHex(h: string, len?: number): Uint8Array {
  if (typeof h !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(h)) throw new KcError("BAD_FILE", "not hex");
  const out = new Uint8Array((h.length - 2) / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 + i * 2, 4 + i * 2), 16);
  if (len !== undefined && out.length !== len) throw new KcError("BAD_FILE", "wrong length");
  return out;
}
export const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const zero = (b: Uint8Array | null | undefined) => { if (b) b.fill(0); };

// ---------- crypto ----------
/** A card encrypted with weaker scrypt settings than ours (still openable, but re-encrypted on import). */
export const weakerKdf = (k: { N: number; r: number; p: number }) => k.N < KDF.N || k.r < KDF.r || k.p < KDF.p;

export async function deriveKey(passphrase: string, salt: Uint8Array, kdf: { N: number; r: number; p: number }) {
  const raw = await scryptAsync(new TextEncoder().encode(passphrase), salt, { N: kdf.N, r: kdf.r, p: kdf.p, dkLen: 32 });
  try { return await crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]); }
  finally { zero(raw); }
}

export async function encryptCard(sk: Uint8Array, publicKey: Hex, passphrase: string, label: string): Promise<KeyCardFile> {
  if (passphrase.length < MIN_PASSPHRASE) throw new KcError("WEAK_PASSPHRASE", `use at least ${MIN_PASSPHRASE} characters`);
  const salt = rand(16), iv = rand(12);
  const key = await deriveKey(passphrase, salt, KDF);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, sk as BufferSource));
  return {
    type: "chequebook-keycard", version: 1, scheme: "ML-DSA-65",
    publicKey, pqKeyHash: pqKeyHash(publicKey),
    kdf: { ...KDF, salt: toHex(salt) },
    cipher: { name: "AES-256-GCM", iv: toHex(iv), ciphertext: toHex(ct) },
    createdAt: new Date().toISOString(), label,
  };
}

export async function decryptCard(card: KeyCardFile, passphrase: string): Promise<Uint8Array> {
  const key = await deriveKey(passphrase, fromHex(card.kdf.salt, 16), card.kdf);
  try {
    const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(card.cipher.iv, 12) as BufferSource }, key, fromHex(card.cipher.ciphertext) as BufferSource));
    if (pt.length !== SK_LENGTH) { zero(pt); throw new KcError("BAD_FILE", "unexpected secret key length"); }
    return pt;
  } catch (e) {
    if (e instanceof KcError) throw e;
    throw new KcError("WRONG_PASSPHRASE", "wrong passphrase");
  }
}

/** The secret must sign something the public key verifies; otherwise the card is inconsistent. */
export function assertPair(sk: Uint8Array, publicKey: Hex) {
  const d = toHex(rand(32));
  if (!mldsa65Verify(publicKey, d, mldsa65Sign(sk, d))) throw new KcError("KEY_MISMATCH", "the secret key doesn't match the public key");
}

// ---------- file parsing (the File is read here, never on the main thread) ----------
export type Parsed = { kind: "encrypted"; card: KeyCardFile } | { kind: "plain"; publicKey: Hex; sk: Uint8Array; label?: string };
export async function parseFile(file: Blob): Promise<Parsed> {
  if (file.size > 64 * 1024) throw new KcError("BAD_FILE", "file too large for a key card");
  let j: any;
  try { j = JSON.parse(await file.text()); } catch { throw new KcError("BAD_FILE", "not a JSON key card"); }
  if (j?.type === "chequebook-keycard") {
    if (j.version !== 1 || j.scheme !== "ML-DSA-65" || j.kdf?.name !== "scrypt" || j.cipher?.name !== "AES-256-GCM") throw new KcError("BAD_FILE", "unsupported key card version");
    if (![j.kdf.N, j.kdf.r, j.kdf.p].every(n => Number.isInteger(n) && n > 0) || j.kdf.N < 2 || (j.kdf.N & (j.kdf.N - 1)) !== 0
      || j.kdf.N > 2 ** 20 || j.kdf.r > 16 || j.kdf.p > 4) throw new KcError("BAD_FILE", "unsupported scrypt parameters");
    fromHex(j.publicKey, PQ_PK_LENGTH);
    if (pqKeyHash(j.publicKey).toLowerCase() !== String(j.pqKeyHash).toLowerCase()) throw new KcError("KEY_MISMATCH", "fingerprint doesn't match the public key");
    return { kind: "encrypted", card: { ...j, pqKeyHash: pqKeyHash(j.publicKey) } as KeyCardFile };
  }
  if (typeof j?.publicKey === "string" && typeof j?.secretKey === "string") {
    fromHex(j.publicKey, PQ_PK_LENGTH);
    if (j.pqKeyHash && pqKeyHash(j.publicKey).toLowerCase() !== String(j.pqKeyHash).toLowerCase()) throw new KcError("KEY_MISMATCH", "fingerprint doesn't match the public key");
    const sk = fromHex(j.secretKey, SK_LENGTH);
    j.secretKey = ""; // drop the parsed string reference as soon as we have bytes
    return { kind: "plain", publicKey: j.publicKey as Hex, sk, label: typeof j.label === "string" ? j.label : undefined };
  }
  throw new KcError("BAD_FILE", "not a Countersign key card");
}

