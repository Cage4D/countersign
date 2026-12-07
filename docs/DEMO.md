# Demo runbook

The live demo runs on **https://chequebook-web.vercel.app/demo**: the payer flow on the left, Northwind Hosting's own site on the right, and the judge path on top.

## 1. About an hour before
```bash
make cron-resume          # cashing needs the relay, txtrack and index ticks
make cron-status
curl -s https://chequebook-api.vercel.app/v1/health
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

Refreshing keeps your place (`/demo?plan=1&book=<id>`). "Start over" begins a new book.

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
| Drill: "cooling down" | 1 run per 30 s per IP, 20 per hour | Wait and retry |
| Replay shows `PQDeadlinePassed` | specimen older than 23 h | `make drill` |
| "That key card doesn't belong to this merchant" | wrong card imported | Compare fingerprints on `/merchant/settings`; re-import `.secrets/northwind.keycard.json` |
| Sign-in refused on localhost | API's `FRONTEND_ORIGIN` is the deployed URL | Use the deployed site |
