import { describe, expect, test } from "vitest";
import { mldsa65Keygen, pqKeyHash } from "@chequebook/shared";
import { decryptCard, encryptCard, parseFile, toHex, weakerKdf } from "@/lib/keycard/core.ts";

const { publicKey, secretKey } = mldsa65Keygen(new Uint8Array(32).fill(7));
const pk = toHex(publicKey);
const blob = (o: unknown) => new Blob([JSON.stringify(o)]);

describe("key card crypto", () => {
  test("encrypts, decrypts, rejects a wrong passphrase", async () => {
    const card = await encryptCard(secretKey, pk, "correct horse battery", "Test");
    expect(card.pqKeyHash).toBe(pqKeyHash(pk));
    expect(card.kdf.N).toBe(2 ** 17);
    expect(JSON.stringify(card)).not.toContain(toHex(secretKey).slice(2 + 2 * 200, 2 + 2 * 232));
    expect(await decryptCard(card, "correct horse battery")).toEqual(secretKey);
    await expect(decryptCard(card, "wrong passphrase!!")).rejects.toMatchObject({ code: "WRONG_PASSPHRASE" });
  }, 30_000);

  test("rejects short passphrases", async () => {
    await expect(encryptCard(secretKey, pk, "short", "x")).rejects.toMatchObject({ code: "WEAK_PASSPHRASE" });
  });

  test("parses the plaintext demo card and the encrypted format", async () => {
    const plain = await parseFile(blob({ publicKey: pk, secretKey: toHex(secretKey), pqKeyHash: pqKeyHash(pk) }));
    expect(plain.kind).toBe("plain");
    const card = await encryptCard(secretKey, pk, "correct horse battery", "Test");
    expect((await parseFile(blob(card))).kind).toBe("encrypted");
    await expect(parseFile(blob({ publicKey: pk, secretKey: toHex(secretKey), pqKeyHash: "0x" + "00".repeat(32) }))).rejects.toMatchObject({ code: "KEY_MISMATCH" });
    await expect(parseFile(blob({ hello: 1 }))).rejects.toMatchObject({ code: "BAD_FILE" });
  }, 30_000);

  test("scrypt settings: N must be a power of two; weaker than ours is flagged for re-encryption", async () => {
    const card = await encryptCard(secretKey, pk, "correct horse battery", "Test");
    await expect(parseFile(blob({ ...card, kdf: { ...card.kdf, N: 3 } }))).rejects.toMatchObject({ code: "BAD_FILE" });
    expect(weakerKdf(card.kdf)).toBe(false);
    expect(weakerKdf({ N: 1024, r: 1, p: 1 })).toBe(true);
    expect(weakerKdf({ N: 2 ** 17, r: 4, p: 1 })).toBe(true);
  }, 30_000);
});
