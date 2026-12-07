import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const DEMO_CARD = new URL("../../../.secrets/northwind.keycard.json", import.meta.url);
const PASS = "correct horse battery staple";

test.beforeEach(async ({ page }) => {
  await page.goto("/dev/keycard");
  await expect(page.locator("[data-ready=true]")).toBeVisible();
});

test("generate → stored encrypted → wrong passphrase refused → signature accepted by the deployed verifier", async ({ page }) => {
  const r = await page.evaluate(async pass => {
    const kc = window.__keycard!;
    const digest = `0x${"ab".repeat(32)}` as `0x${string}`;
    const card = await kc.generate(pass, "e2e", digest);
    const listed = (await kc.list()).some(c => c.pqKeyHash === card.pqKeyHash);
    let wrong = "";
    try { await kc.sign(card.pqKeyHash, digest, "not the passphrase!"); } catch (e) { wrong = (e as { code: string }).code; }
    const sig = await kc.sign(card.pqKeyHash, digest, pass);
    const self = await fetch("/v1/merchants/pq/self-test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pqPublicKey: card.publicKey, digest, pqSig: sig }) }).then(x => x.json());
    const selfGen = await fetch("/v1/merchants/pq/self-test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pqPublicKey: card.publicKey, digest, pqSig: card.testSig }) }).then(x => x.json());
    await kc.remove(card.pqKeyHash);
    return { listed, wrong, sigLen: sig.length, self, selfGen, fileHasSecret: "secretKey" in card.file, keys: Object.keys(card).sort() };
  }, PASS);
  expect(r.listed).toBe(true);
  expect(r.wrong).toBe("WRONG_PASSPHRASE");
  expect(r.sigLen).toBe(2 + 3309 * 2);
  expect(r.self).toEqual({ ok: true });
  expect(r.selfGen).toEqual({ ok: true });
  expect(r.fileHasSecret).toBe(false);
  expect(r.keys).toEqual(["createdAt", "file", "label", "pqKeyHash", "publicKey", "testSig"]);
});

test("keep unlocked signs without a passphrase until locked", async ({ page }) => {
  const r = await page.evaluate(async pass => {
    const kc = window.__keycard!;
    const d = `0x${"cd".repeat(32)}` as `0x${string}`;
    const card = await kc.generate(pass, "e2e-keep");
    await kc.sign(card.pqKeyHash, d, pass, true);
    const unlocked = await kc.isUnlocked(card.pqKeyHash);
    const again = (await kc.sign(card.pqKeyHash, d)).length;
    await kc.lock();
    let after = "";
    try { await kc.sign(card.pqKeyHash, d); } catch (e) { after = (e as { code: string }).code; }
    await kc.remove(card.pqKeyHash);
    return { unlocked, again, after };
  }, PASS);
  expect(r).toEqual({ unlocked: true, again: 2 + 3309 * 2, after: "WRONG_PASSPHRASE" });
});

test("imports the plaintext Northwind demo card and matches the on-chain key", async ({ page }) => {
  test.skip(!existsSync(DEMO_CARD), "no .secrets/northwind.keycard.json on this machine");
  const json = readFileSync(DEMO_CARD, "utf8");
  const r = await page.evaluate(async ({ json, pass }) => {
    const kc = window.__keycard!;
    const card = await kc.import(new Blob([json], { type: "application/json" }), pass, "Northwind Hosting");
    const onChain = await fetch("/v1/merchants/1/public").then(x => x.json());
    // re-import the encrypted file we'd download: needs the same passphrase
    let wrong = "";
    try { await kc.import(new Blob([JSON.stringify(card.file)]), "a different passphrase"); } catch (e) { wrong = (e as { code: string }).code; }
    const re = await kc.import(new Blob([JSON.stringify(card.file)]), pass);
    await kc.remove(card.pqKeyHash);
    return { hash: card.pqKeyHash.toLowerCase(), onChain: String(onChain.pqKeyHash).toLowerCase(), wrong, reHash: re.pqKeyHash.toLowerCase() };
  }, { json, pass: PASS });
  expect(r.hash).toBe(r.onChain);
  expect(r.wrong).toBe("WRONG_PASSPHRASE");
  expect(r.reHash).toBe(r.hash);
});
