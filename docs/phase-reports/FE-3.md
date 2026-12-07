# Phase Report: FE-3 Drill, Northwind and the split screen

**Result:** built; every page renders against the live API in headless Chromium with no runtime errors (`pnpm --filter @chequebook/web e2e`). Tagged `fe-phase-3`. I didn't press "Redirect payouts to attacker" myself: it spends the demo funder's gas and is rate-limited, so the first real run is yours.

| Exit criterion | Status |
|---|---|
| `/drill`: two columns, step list while running, per-attack "Mined ✓ · Reverted: `BadPQSignature`", gas, explorer and replay links, verdict, CTA | ✅ (DrillPanel from FE-0, fed by `POST /v1/demo/drill`); 429 → "The drill is cooling down, try again in a few seconds." |
| `/demo-merchant`: another company's look, 3 s polling, plan status, webhook log, route notice | ✅ own page with no Chequebook chrome, `nw-*` tokens only |
| `/demo`: judge path, payer flow left, Northwind right | ✅ the plan and book views are embedded in place (no redirect); the book id goes into the URL so a refresh keeps it |
| Steps from real data | ✅ written = book exists; cashes = cheque 1 `CASHED`; drill = `payoutUnchanged`; payout change = a *new* `scheduled`/`changed` route notice on Northwind; cancel #3 = cheque 3 cancelled |
| Presenter mode | ✅ nudges every 10 s while a cheque is due, scrolls the inline drill into view once cheque 1 cashes |
| Result card | ✅ counts from the book and the drill; "tUSD8 held" reads `tUSD8.balanceOf(REGISTRY)` and shows "–" if the read fails |
| Demo-only gating | ✅ `/drill` and `/demo` say so when `demoMode` is false |

## Also fixed
- Undefined `t-coord`/`t-title` classes (kickers rendered as large body text) → `cb-coord` / `cb-display-l`.
- `/dev/ui` hydration mismatch (sample data built from the clock) → rendered after mount.
- `/demo` step pills overflowed their column → 320 px tracker column.

## Changes from the spec
- Step 5 (legit PQ payout change) links to `/merchant/payout` in a new tab instead of embedding the console: it needs Northwind's admin wallet and imported key card on the presenter's machine.

## Open
- The drill and step 5 need a run on the deployed site with the presenter's wallet and key card (see `docs/DEMO.md`, FE-4).
- Ticks still paused: without presenter mode or `make cron-resume`, cheque 1 won't cash.
