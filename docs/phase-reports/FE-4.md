# Phase Report: FE-4 Quality, docs and demo readiness

**Result:** the frontend is feature-complete for the spec. Tagged `fe-phase-4`. What's left is on your side: running the flows with real wallets on the deployed site, and resuming the cron ticks (see "Needs you").

## Quality (spec §11)
| Item | Status |
|---|---|
| Vitest: key card round trip, wrong passphrase, both card formats, `pqKeyHash` = shared function, error-code copy, formatting, design-system sync | ✅ 13 tests |
| Playwright: every route renders with no runtime errors, browser in `Pacific/Chatham` so any server/client timezone mismatch fails | ✅ 10 tests |
| Playwright: key card worker in Chromium, signatures accepted by the **deployed** verifier, Northwind card = on-chain key | ✅ 3 tests |
| Playwright, live (E2E_LIVE=1): plan link → write 3 cheques with an injected test wallet → Upcoming → nudge → Cashed → cancel | ⚠️ ran: connect, faucet, three real signatures, book with 3 Upcoming all pass. Cheque 1 **did cash on-chain** (payer 0.6 → 0.1 tUSD8), but the API kept it on Cashing because the **txtrack tick hasn't run since Dec 2** (the nudge only runs relay + index). Passes once crons run |
| Playwright, live: drill shows 2 mined reverts | ✅ ran: forged → `BadPQSignature` (3,876,657 gas); replay → `PQDeadlinePassed` (specimen > 23 h old; `make drill` refreshes it) |
| No secrets in the bundle | ✅ scanned `.next/static`: no keys, env secrets or demo key material; the only env reads are `NODE_ENV` and server-side `API_ORIGIN` |
| Key material only in the worker | ✅ (FE-2); ML-DSA and scrypt ship only in the worker chunk |
| CSP: self + RPC | ✅ |
| Lighthouse `/p/1` (production build, this machine) | ✅ mobile: performance 86–87, accessibility 100, best practices 96. Desktop: 99 / 100 / 96 |

## Changes in this phase
- `/p/[planId]` renders the plan on the server (first paint has the merchant and plan; the LCP was the footer before). Times stay client-only, because they're local time.
- Accessibility: the signed-cheque strip gets `role="group"`; a site icon (no seal blue) removes the favicon 404.
- Drill rows only claim "the verifier really ran" for `BadPQSignature`, not for a deadline revert.
- `docs/DEMO.md`: the runbook (spec §13), including Northwind key card import on the presenter's machine and a troubleshooting table.
- README: frontend link, `apps/web` in the repo map, how to run and test it.

## Needs you
1. **`make cron-resume` before any demo.** `/v1/health` is `degraded`: txtrack/webhooks stale since Dec 2, indexer ~408k blocks behind. Without txtrack no cheque reaches "Cashed".
2. **Real-wallet pass on https://chequebook-web.vercel.app** (MetaMask or Rabby, Chrome and Safari): sign-in, register (or import Northwind's card), create a plan, payout change, rotate. SIWE from `localhost` is refused by the API's single `FRONTEND_ORIGIN`.
3. **`make drill`** within 23 h of the demo so the replay shows `BadPQSignature`.
4. **Client-IP check through the proxy** (FE-0 open item) is still unconfirmed.
5. Leftover from the live e2e: payer `0x548a1CBFb2b2Ba5491cB25bf87D311202465447A` has one Upcoming cheque I couldn't cancel (throwaway key); it will bounce and expire. Harmless.
