import type { Hex } from "viem";

/** The encrypted key card file (spec §6.2). Safe to download and store: the secret is AES-256-GCM ciphertext. */
export type KeyCardFile = {
  type: "chequebook-keycard";
  version: 1;
  scheme: "ML-DSA-65";
  publicKey: Hex;
  pqKeyHash: Hex;
  kdf: { name: "scrypt"; N: number; r: number; p: number; salt: Hex };
  cipher: { name: "AES-256-GCM"; iv: Hex; ciphertext: Hex };
  createdAt: string;
  label: string;
};

/** What the main thread may know about a stored card: public data and ciphertext only. */
export type KeyCardInfo = { pqKeyHash: Hex; publicKey: Hex; label: string; createdAt: string; file: KeyCardFile };

export type KeyCardErrorCode = "WRONG_PASSPHRASE" | "BAD_FILE" | "NOT_FOUND" | "KEY_MISMATCH" | "WEAK_PASSPHRASE" | "INTERNAL";

export type WorkerRequest =
  | { op: "generate"; passphrase: string; label: string; testDigest?: Hex }
  | { op: "import"; file: Blob; passphrase: string; label?: string; testDigest?: Hex }
  | { op: "sign"; pqKeyHash: Hex; digest: Hex; passphrase?: string; keepUnlocked?: boolean }
  | { op: "isUnlocked"; pqKeyHash: Hex }
  | { op: "lock" }
  | { op: "list" }
  | { op: "remove"; pqKeyHash: Hex };

export type GenerateResult = KeyCardInfo & { testSig?: Hex };

export const MIN_PASSPHRASE = 12;
export const UNLOCK_MS = 5 * 60_000;
