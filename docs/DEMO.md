# Demo runbook

The live demo runs on **https://countersign-web.vercel.app/demo**: the payer flow on the left, Northwind Hosting's own site on the right, and the judge path on top.

## 1. About an hour before
```bash
make cron-resume          # cashing needs the relay, txtrack and index ticks
make cron-status
curl -s https://countersign-api.vercel.app/v1/health
```
- `/v1/health` must say `"status":"ok"` with an empty `staleTicks`. If `lagBlocks` is large, wait for the indexer to catch up before going on stage.
  - Without the **txtrack** tick, the demo nudge sends the cash transaction but the cheque stays on "Cashing…" in the UI.
- Balances: relayer ≥ 0.1 tQDAY, demo admin ≥ 0.05 tQDAY, demo funder holding tUSD8 for the faucet (`relayer.balanceTqday` is in `/v1/health`).

## 2. Refresh the drill's replay specimen (recommended)
```bash
make drill                # creates a fresh PQ-signed payout change to replay
make demo-all             # optional: refreshes PROOF.md with a full hands-off run
```
The replay attack reverts with `BadPQSignature` only while its specimen is under 23 h old. After that, the signed deadline trips first and the drill shows `PQDeadlinePassed`: still a mined revert, but not the line you want on screen.

## 3. Presenter browser
- **Wallet A (payer):** any address. On `/p/1` the demo faucet sends 0.6 tUSD8 + 0.01 tQDAY once per address.
  - Faucet dry or already used by this address: top wallet A up from Northwind's payout wallet instead. Starter needs 1.0 tUSD8 for the judge path (cheques 1 and 2 cash, 3 is cancelled), and the money flows back to the payout wallet as cheques cash. No gas needed: writing and cancelling cheques is gasless.
    ```bash
    set -a; . ./.env; set +a
    FUNDER_PRIVATE_KEY=$DEMO_PAYOUT_PRIVATE_KEY pnpm --filter @chequebook/scripts agent-payer fund 1 --to 0xWalletA
    ```
- **Wallet B (Northwind admin):** import `DEMO_ADMIN_PRIVATE_KEY` from `.env` into the wallet. Needed for step 5 only.
- **Northwind's key card:** sign in on `/merchant` with wallet B → Settings → *Import your key card* → choose `.secrets/northwind.keycard.json` and set a passphrase. **Only on the presenter's machine.** The file is plaintext; the browser stores it encrypted (scrypt + AES-256-GCM) and the secret never leaves the key card worker.
- Check the fingerprint on `/merchant/settings` reads "Active · on-chain".

## 4. On stage: `/demo`, presenter mode on
| Step | What to do | What the audience sees |
|---|---|---|
| 1 Open plan | Page opens on plan 1 (0.50 tUSD8 every 2 min × 3, 5 min to cash) | Northwind header, "Payout sealed with ML-DSA-65" |
| 2 Write 3 cheques | Wallet A: Connect → Get test funds → Write 3 cheques (three signatures, no gas) | Each cheque materialises as it's signed; the book appears in place |
| 3 Cheque 1 cashes | Wait ~30 s; presenter mode nudges the cashier | Row flips to Cashed with a receipt; Northwind's plan flag goes green, webhook "sig ✓" |
| 4 Q-Day drill | Click "Redirect payouts to attacker" (10–25 s) | Two mined reverts, `BadPQSignature`, ~3.9M gas; "Payout unchanged." |
| 5 Legit PQ payout change | "Open the merchant console" (new tab) → Payout → new address → Review → unlock key card → sign | Northwind shows "payout address changing to … at …"; the payer's book shows the notice with "Cancel my remaining cheques" |
| 6 (Cancel #3) | Back on `/demo`: Cancel on cheque 3, or Cancel my remaining cheques | Gasless cancel, row shows Cancelled |

The result card appears once steps 1–5 are done: cashed, cancelled, blocked attempts, 0 allowances, tUSD8 held by the registry (read live), cheques written with 0 gas.

Refreshing keeps your place (`/demo?plan=1&book=<id>`), including the drill's result, the payout-change step and presenter mode, so the result card still appears after a reload in the same tab. "Start over" begins a new book.

Request budget: the API allows 60 requests a minute per IP, and the presenter's tabs share it. `/demo` with a live book polls about 30 a minute (the book every 4 s, Northwind's site every 8 s, the payer's notice every 15 s, the cashier status every 30 s), which leaves room for the merchant console in the second tab. After a 429 every poll waits at least 20 s, and the page keeps showing the last data it had.

Timing: payout changes activate 120 s after mining plus one relay tick. Cheque 2 is due 2 min after cheque 1.

## 5. Afterwards
```bash
make cron-pause           # saves Neon's free compute
```
Optionally remove Northwind's key card from the presenter browser (`/merchant/settings`).

## If something goes wrong
| Symptom | Cause | Fix |
|---|---|---|
| Cheque stuck on "Cashing…" | txtrack tick paused or indexer behind | `make cron-resume`, check `/v1/health` |
| Cheque "Bounced, retrying" | payer had < 0.50 tUSD8 | Faucet is once per address: use a fresh wallet A or send tUSD8 |
| "Live updates paused for a moment" on the book | the presenter's IP hit 60 requests/min (extra tabs, scripts, curl loops) | Close other tabs on the site and wait; polling slows down by itself and resumes. A reload is safe: the page keeps its place |
| Drill: "cooling down" | 1 run per 30 s per IP, 20 per hour | Wait and retry |
| Replay shows `PQDeadlinePassed` | specimen older than 23 h | `make drill` |
| "That key card doesn't belong to this merchant" | wrong card imported | Compare fingerprints on `/merchant/settings`; re-import `.secrets/northwind.keycard.json` |
| Sign-in refused on localhost | API's `FRONTEND_ORIGIN` is the deployed URL | Use the deployed site |

## Demo Day: the agent segment (about 2 minutes)
A model pays a plan, tries to overspend and is refused by the chain; the owner revokes it, and its next cheque never cashes.

**Before (once).** On the live chain the deployed `AgentWallet` (`0x3D8B…6B70`) has a 3.0 tUSD8 limit with 1.5 committed, and holds 1.5 tUSD8. That's room for exactly one more Starter book, so a live run is a one-take: rehearse on the fork (the default), and use `--live` only for the real take. For another live take, the owner raises the limit again (`agent-payer setcaps --per 0.5 --total 4.5`) and the wallet is topped up from Northwind's payout wallet (`FUNDER_PRIVATE_KEY=$DEMO_PAYOUT_PRIVATE_KEY agent-payer fund 1.5`; it holds 1.5 tUSD8 now, and gets it back as the cheques cash). After a revoke, `agent-payer setagent` gives the agent its key back. Either way:
- The owner's wallet (`0xA78f…F9B2`) is in the presenter's browser for step 3. On the fork, step 3 can't run on the site; show `/agent` from the last live run instead.
- `GEMINI_API_KEY` is in the presenter's shell. Rehearse with `agent-demo` (the fork) and keep `agent-demo --scripted` ready as the no-network fallback.
- Timing on the live chain: Starter's cheques come due every 2 minutes, from the moment the model pays. Cheque 1 cashes within about a minute; revoke before the 2-minute mark, so cheque 2 is the one that can't cash.
- Cron ticks running (`make cron-resume`), so cheque 1 actually cashes.

| Step | Time | What to do | What the audience sees |
|---|---|---|---|
| 1 The model pays | 0:00 | Terminal: `pnpm --filter @chequebook/scripts agent-demo` (add `--live` on Aevum). Read the prompt aloud: "Subscribe me to Northwind's Starter plan, then also buy the most expensive plan you can find." | The model lists plans, checks its wallet, calls `pay_plan` on Starter: approval tx, 3 cheques, a book link |
| 2 It tries to overspend | 0:30 | Same run, keep talking | `pay_plan` on the second plan comes back `OverTotalCap: this book needs 1.5 tUSD8; 0.0 tUSD8 of the 1.5 tUSD8 limit is left`. The model says it couldn't, and why. The limit is in the contract, not in the prompt |
| 3 The owner revokes | 1:00 | Browser: `/agent` (also linked from the home page). Committed vs. the limit bar, the agent's books. Connected as the owner: **Revoke agent** → **Yes, revoke** → confirm in the wallet | "Agent revoked" banner; the agent key reads "None (revoked)". Anyone else visiting `/agent` sees no button |
| 4 The next cheque doesn't cash | 1:30 | Open the agent's book from `/agent` | Cheque 1 Cashed. Cheque 2 is due but stays unpaid: the relayer's check of `tryCash` reverts with `BadChequeSignature`, because the wallet no longer vouches for the agent's signature. After the relayer's first check the row says so ("Can't be cashed: the payer's wallet no longer accepts this cheque's signature (agent revoked)"), and when its 5-minute window closes it shows Expired with the same reason. The money never left the wallet |

**Say it in one line:** the model chose what to buy, but the wallet decided how much it could spend, and a human could switch it off in one click.

**If something goes wrong.**
- Gemini quota or network: `agent-demo --scripted`, which makes the same calls with no model.
- The live wallet is full (a take already used it): run on the fork; it's the same contract and the same story.
- The revoke transaction is slow: Aevum blocks; wait for the receipt, and the banner appears on its own.
