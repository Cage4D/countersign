# Phase Report: FE-0 Scaffold + plumbing

**Result:** deployed and wired. **Two exit items still need you**: real-wallet sign-in in Safari and Chrome, and a client-IP check that my test couldn't settle (see "Open"). Not tagged `fe-phase-0` yet.

**Live:** https://chequebook-web.vercel.app (gallery at [/dev/ui](https://chequebook-web.vercel.app/dev/ui))

| Exit criterion | Status |
|---|---|
| Deployed URL shows `/` and live `/v1/config` through the proxy | ✅ `chequebook-web` (Vercel, root `apps/web`, Git-connected to `main`, Node 22, iad1). `/` renders the live config panel, and `/v1/config` on the frontend origin returns the API's data |
| API `FRONTEND_ORIGIN` set + API redeployed | ✅ Set to `https://chequebook-web.vercel.app`; API redeployed from the same commit (no API code change) |
| SIWE sign-in works (cookie first-party) | ✅ headless, ⏳ real browsers. A throwaway viem account signed in through the deployed proxy: `verify` 200, `cb_session` set host-only (`HttpOnly; Secure; SameSite=None`, no `Domain`), `/merchants/me` → `NOT_MERCHANT` with the cookie and `UNAUTHORIZED` without. Safari and Chrome with MetaMask/Rabby need you |
| Wrong network is detected | ✅ in code, ⏳ with a wallet. The top bar shows "Wrong network" + "Switch to Aevum" (adds the chain if missing); `/merchant` blocks sign-in until switched |
| Client IP passes through the proxy | ⏳ **inconclusive**, see "Open" |

## Built
| Path | What |
|---|---|
| `docs/design-system/` | The design system from the zip, unchanged |
| `packages/shared/src/api-types.ts` | `ChequeStatus` enum (it didn't exist in shared), `LIVE_`/`CANCELLABLE_STATUSES`, API error codes, and response types mirrored from the API's view code |
| `apps/web/next.config.ts` | `/v1/:path*` rewrite to the API; `transpilePackages: ["@chequebook/shared"]`; CSP (self + the RPC only) |
| `apps/web/styles/` + `scripts/sync-design-system.mjs` | `tokens.css` and `bundle.css` copied from the design system, minus the Google Fonts `@import` (next/font self-hosts Manrope 300/400/500 + Geist Mono 300/400). A test fails if the copies drift |
| `apps/web/app/globals.css` | Tailwind 4 theme mapped onto the tokens; the default palette is cleared, so no raw colour reaches a component |
| `apps/web/lib/` | `wagmi.ts` (Aevum only, injected connector), `api.ts` (same-origin client, `ApiError`), `errors.ts` (spec §10 copy; wallet rejection → neutral "Cancelled"), `format.ts`, `session.ts` (SIWE), `queries.ts` (`useApiConfig`, `useDemoMode`) |
| `apps/web/components/` | All 20 wrappers: Button, TopBar, AddressChip, TxLink, StatusChip, SealBadge, DomainBadge, ChequeCard, DustMaterialize, ChequeRow, Countdown, NoticeBanner, StepTracker, KeyCard, KeyCardUnlockDialog, DrillPanel, ErrorCallout, ResultCard, ReceiptCard, NorthwindPanel |
| Pages | `/` (pitch + live config), `/merchant` (SIWE sign-in/out; onboarding comes in FE-2), `/dev/ui` (every component in every state) |
| Tests | Vitest: error copy for every API code, formatting, design-system sync (10 passing) |

## How to run
```bash
export PATH=~/.nvm/versions/node/v22.23.5/bin:$PATH   # the shell defaults to Node 26 and a Windows pnpm
pnpm --filter @chequebook/web dev                     # http://localhost:3000
pnpm --filter @chequebook/web test
pnpm --filter @chequebook/web typecheck
```

## Changes from the spec
- **Dark only.** Spec §9 asks for light and dark modes; the design system is a pure black canvas and wins on look.
- **Bounced detail line.** The API doesn't return when a cheque bounced, only the next retry, so the row says "Not enough tUSD8 on the last try. Retry at {time}. Attempt {n}."
- **`FRONTEND_ORIGIN` is a single origin.** Now that it's the deployed URL, SIWE from `localhost:3000` is rejected by the API. Local sign-in needs a local API, or the API accepting a list of origins (a small backend change: your call).

## Open
1. **Client-IP check (spec §3), inconclusive.** I burst 80 requests at `/v1/config` through the proxy. 48 returned 200, then Vercel's platform bot check challenged this machine's IP (`403`, `x-vercel-mitigated: challenge`). No custom firewall rules exist and no attack is logged. Browsers pass that challenge on their own; plain `curl` can't, and I won't work around it. Direct API calls stayed 200, but 48 is under the 60/min limit, so this proves nothing either way. Options:
   - a slow re-run once the challenge clears: 21 `POST /v1/auth/nonce` through the proxy, about 1 per 2 s (limit 20/min), then one direct call. A 429 on the direct call means the IP passes through
   - or a tiny backend change: have `/v1/health` echo the IP it sees
2. **Ticks are paused.** `/v1/health` is `degraded`: the indexer is about 420k blocks behind. FE-1's "cheque #1 cashes" needs `make cron-resume`.
3. **Receipt links.** Cheque views carry `cashTx` but not the log index that `/r/[txHash]/[logIndex]` needs. In FE-1 I'll read it from the transaction receipt over the RPC (frontend-only).
4. **Visual check.** The Chrome extension wasn't connected, so I haven't looked at the pages myself. Worth opening `/dev/ui` next to `docs/design-system/gallery.html`.
