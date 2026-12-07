# Phase Report: FE-2 Merchant console

**Result:** built. The key card has been tested in a real (headless) Chromium against the deployed verifier. Tagged `fe-phase-2`. Everything behind the wallet (sign-in, register, plans, payout) still needs your wallet: SIWE from `localhost` is refused by the API (single `FRONTEND_ORIGIN`), and I can't drive a browser wallet.

| Exit criterion | Status |
|---|---|
| Key card generated in a Web Worker; scrypt (N=2¹⁷, r=8, p=1) → AES-256-GCM; IndexedDB by `pqKeyHash` | ✅ e2e (`pnpm --filter @chequebook/web e2e`) |
| Secret key never on the main thread | ✅ only the worker decrypts and signs; the File is read in the worker; ML-DSA code ships only in the worker chunk (no page HTML references it) |
| Import encrypted card + plaintext demo card | ✅ e2e: the Northwind demo card imports and its fingerprint equals merchant 1's on-chain `pqKeyHash` |
| Self-test against the deployed verifier | ✅ e2e: worker signatures return `ok: true` from `/v1/merchants/pq/self-test` |
| Unlock per PQ action, optional 5 min keep-unlocked, zeroed after use | ✅ e2e (keep-unlocked, lock, wrong passphrase) |
| Register: prepare → PQ sign → wallet `registerMerchant` (legacy, 4.5M gas) → nudge → poll `/merchants/me` | ✅ built; ⏳ with a wallet |
| Dashboard: profile/rename, plans create/deactivate, books, payout change/cancel, rotate, webhooks, domain, CSV | ✅ built; ⏳ with a wallet |

## Built
| Path | What |
|---|---|
| `lib/keycard/` | `keycard.worker.ts` (storage, unlock cache, ops), `core.ts` (crypto + parsing, unit-tested), `client.ts` (the only API the app uses: returns public data, ciphertext or signatures), `types.ts` |
| `lib/merchant.tsx` | `useMe`, dashboard queries, `usePqSigner` (unlock dialog → worker sign), `useRegistryTx` (admin-wallet tx, legacy, waits for the receipt), `nudge` |
| `app/merchant/console.tsx` | Wallet → SIWE → onboarding or dashboard tabs; a 401 anywhere drops back to sign-in; key cards are locked on sign-out or wallet change |
| `app/merchant/onboarding.tsx`, `keycard-setup.tsx` | Register wizard: business + payout (warns if it equals the admin), create/import card with strength hint, self-test, required download + "I saved my key card", gas check with demo faucet |
| `app/merchant/sections/` | `overview` (profile, rename, books table with on-demand receipt links, CSV), `plans` (validated create with live preview, copy link, deactivate), `payout` (review screen with fingerprint and delay, pending countdown + cancel, rotate with old + new card), `webhooks` (secret shown once, send test, auto-refreshing delivery log), `settings` (domain TXT + verify, key cards in this browser, lock now) |
| Routes | `/merchant`, `/merchant/plans`, `/merchant/payout`, `/merchant/webhooks`, `/merchant/settings`; dev-only `/dev/keycard` harness (404 in production) |
| Tests | Vitest: key card crypto (13 total). Playwright: 3 key card e2e tests |

## Changes from the spec
- **`packages/shared` is now `"sideEffects": false`** so pages that only need addresses/ABIs don't bundle ML-DSA. No behaviour change.
- **No QR codes** for plan links (spec: optional). Copy link + Open instead.
- **IndexedDB without `idb-keyval`**: a 20-line helper inside the worker, one dependency fewer.

## Open
- Wallet-driven flows (sign-in, register, plans, payout, rotate) need a check with a real wallet on the deployed URL.
- Ticks still paused (`make cron-resume`): registration, plan creation and payout changes index only via the demo nudge until then.
