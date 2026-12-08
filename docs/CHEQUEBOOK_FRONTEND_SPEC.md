# Chequebook: FRONTEND spec

> Companion to [CHEQUEBOOK_SPEC.md](CHEQUEBOOK_SPEC.md) (product) and [CHEQUEBOOK_BACKEND_SPEC.md](CHEQUEBOOK_BACKEND_SPEC.md) (backend, **done**: phases BE-0 to BE-5). This file covers **only the frontend**.
>
> - **What it builds against:** the live API at `https://countersign-api.vercel.app/v1`, documented in [API.md](API.md), and the `@chequebook/shared` workspace package.
> - **Builder:** Cage4D (solo). Dev environment: **WSL (Ubuntu)**, Node 22, pnpm.
> - **Target:** QDay Aevum testnet (chain 44005). **Submission Dec 10, 2026**; Demo Day Dec 15.
>
> **Build in phases (§12).** Complete one phase at a time. At the end of each phase, **stop**, post a Phase Report, and wait for the builder to reply **"proceed"**. If the API or chain behaves differently from this spec, **stop and report** rather than working around it.

---

## 1. What the frontend must deliver

1. **The judge path (product spec §4), working end to end from a fresh browser in 60–75 s:** a plan link → write 3 cheques → cheque #1 cashes → Q-Day drill → a legitimate PQ payout change with a customer notice → (optional) cancel cheque #3 → a result card.
2. **Payer app:**
   - a plan link page with cheque previews and signing
   - a cheque-book page with live statuses, customer notices and gasless cancel
   - a receipt page
3. **Merchant console:**
   - an ML-DSA-65 **key card** (generated, encrypted and stored in the browser; never sent anywhere)
   - registration, plans, PQ payout changes, key rotation, webhooks, domain badge, CSV
4. **Q-Day drill page:** "stolen ECDSA key" vs "ML-DSA-65 key card", side by side.
5. **Northwind Hosting demo site panel** and a **split-screen demo page** for the video and Demo Day.
6. **Deployed** as a second Vercel project, sharing the API origin through a proxy (§3).

**Not in the frontend:** no backend logic, no direct database access, no private keys of any kind except the merchant's own key card, which stays in their browser.

---

## 2. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Next.js (App Router), TypeScript** | `apps/web` in the existing pnpm workspace |
| Styling | Tailwind CSS (or CSS modules) | One small design system (§9). No heavy UI kit needed |
| Wallet | **wagmi + viem**, injected connector (MetaMask / Rabby) | Plus WalletConnect only if time allows. The chain is `aevum` from `@chequebook/shared` |
| Data | `@tanstack/react-query` | Polling, cache, retries |
| Shared code | **`@chequebook/shared`** (workspace) | Typed data, nonces, PQ digests, ML-DSA helpers, ABIs, addresses, Zod schemas. Add it to `transpilePackages` |
| PQ crypto | `@noble/post-quantum` (via shared), `@noble/hashes` (scrypt), WebCrypto (AES-GCM) | In-browser only |
| Storage | IndexedDB (via `idb-keyval` or `idb`) | Encrypted key cards only |
| Tests | Vitest (unit), Playwright (e2e on the judge path) | §11 |

Chain facts the UI must respect:
- HTTPS RPC only (`https://rpc-test.qday.info`).
- Wallet transactions must be **legacy (type 0)**.
- Gas price is about 1 gwei.
- Explorer: `https://explorer-test.qday.info/tx/<hash>` and `/address/<addr>`.
- tUSD8 has **6 decimals**.

---

## 3. Talking to the API (required architecture)

**Proxy the API through the frontend origin. Don't call `countersign-api.vercel.app` from the browser.**

Why:
- `vercel.app` is on the Public Suffix List, so `countersign-web.vercel.app` and `countersign-api.vercel.app` are **different sites**.
- The merchant session is an httpOnly cookie (`cb_session`). Cross-site, it's a third-party cookie, which Safari, Firefox (ETP) and Brave block outright, and Chrome increasingly restricts. Merchant sign-in would silently fail for some judges.

How:
- `next.config` rewrites: `{ source: "/v1/:path*", destination: "https://countersign-api.vercel.app/v1/:path*" }`. The browser only ever sees the frontend origin, so the cookie is first-party.
- The client uses relative URLs: `fetch("/v1/plans/1", { credentials: "include" })`.
- **SIWE `domain` = the frontend host** (`window.location.host`). The API accepts `FRONTEND_ORIGIN`'s host, so **set `FRONTEND_ORIGIN` on the API project to the deployed frontend URL and redeploy the API** (FE-0 task; §12).
- FE-0 check: the API rate-limits by the first `x-forwarded-for` entry. Confirm that through the rewrite it's still the end user's IP, not one shared Vercel IP. If it isn't, **stop and report**; the backend needs a small change.

API conventions (details in [API.md](API.md)):
- Errors are `{ error: { code, message } }`. Map `code` to user copy (§10).
- Amounts are base-unit **strings** with `amountDisplay`. Addresses come back **lowercase**; display them checksummed and shortened, with a copy button.
- Every request body has a Zod schema in `@chequebook/shared`. Validate in forms before sending.

---

## 4. Routes

| Route | Who | Purpose |
|---|---|---|
| `/` | everyone | Pitch + "Try the demo" + links to the drill and Northwind |
| `/p/[planId]` | payer | Plan link: badges, schedule, write and sign cheques |
| `/book/[id]` | payer | Cheque statuses, notices, cancel |
| `/books` | payer | Books for the connected address |
| `/r/[txHash]/[logIndex]` | everyone | Public receipt |
| `/merchant` | merchant | Sign in → onboarding (key card + register) or dashboard |
| `/merchant/plans`, `/merchant/payout`, `/merchant/webhooks`, `/merchant/settings` | merchant | Dashboard sections (or tabs on `/merchant`) |
| `/drill` | everyone | Q-Day drill |
| `/demo-merchant` | everyone | Northwind Hosting site panel |
| `/demo` | presenter | Split screen: payer flow (left) + Northwind (right) + result card |

Every page:
- shows a top bar with network status (Aevum 44005; a warning plus a "Switch network" button if wrong), the connected address, and a link to the explorer
- lets `DEMO_MODE` features show only when `GET /v1/config` returns `demoMode: true`

---

## 5. Payer pages

### 5.1 `/p/[planId]`: plan link and writing cheques
**Data:**
- `GET /v1/plans/:planId` returns the plan + `merchant { name, domain, domainVerified, payout, pqSealed, pqKeyHash, sealTx, sealTxUrl, pendingChange }` + `startTimeSuggestion`.
- `GET /v1/config` returns the tUSD8 domain, addresses, `routeDelay` and `demoMode`.

**Header and badges:**
- The merchant name ("Northwind Hosting").
- **`<domain> ✓`** if `domainVerified`; otherwise no domain badge. Don't fake one.
- **"Payout sealed with ML-DSA-65 ✓"**. Tooltip: *"Only Northwind's post-quantum key can change where your cheques pay. Changes take N and you'll be told first."* (N from `routeDelay`: "2 min" in the demo, "24 h" otherwise.) Link to `sealTxUrl`.
- If `pendingChange` is set, show a prominent **notice** first (see §5.2) and still allow writing.

**Plan summary:**
- e.g. "0.50 tUSD8 every 2 min × 3"
- the cash window ("each cheque can be cashed for 5 min after its date")
- the payout address (short, with an explorer link)
- "no allowance · no deposit · cancel any future cheque for free"

**Schedule preview:**
- `startTime = startTimeSuggestion` (about now + 30 s), editable in an "advanced" control, limited to now−60 s … now+30 days (the API rule).
- Compute every cheque with `chequeBook(planId, plan, payer, startTime)` from shared.
- Show the date, local time, relative time ("in 2 min") and amount for each.

**Cheque preview card:** a visual cheque, the centrepiece of the UI. It shows:
- Pay to: Northwind Hosting
- Amount
- Date (validAfter)
- Valid until (validBefore)
- Cheque `i+1` of N
- A short nonce
- The text "Can only be cashed by the Chequebook registry, into the sealed payout"

**Signing flow:**
1. Connect the wallet. Switch or add chain 44005 (`wallet_addEthereumChain` with the `aevum` params).
2. *Optional, demo mode:* if tUSD8 balance < the first cheque, show **"Get test funds"** → `POST /v1/demo/faucet { address }` (once per address; show `FAUCET_USED` nicely).
3. **"Write N cheques"**. For each `i`, show its preview, then *"Signing cheque i of N"*, then `signTypedData(typedData)`. Parse `{v,r,s}` with viem `parseSignature` and send `v` as **27/28**.
4. If the user rejects a signature, stop and keep the signatures already made **in memory only**; offer "Resume". Never submit a partial book.
5. `POST /v1/chequebooks { planId, payer, startTime, cheques }`. On 201, go to `/book/[id]`. Show `warnings: ["LOW_BALANCE"]` as a non-blocking banner: "Top up before {first date} or cheque 1 will bounce (it'll be retried)."

**Errors:** `INVALID_SIGNATURE` (wrong account or chain), `BAD_START_TIME`, `BOOK_EXISTS` (link to the existing book via `GET /v1/chequebooks?payer=`), `PLAN_INACTIVE`, `NONCE_USED`.

**Payer gas:** signing needs **no gas**. Say so: "Signing is free. Nothing leaves your wallet until each date."

### 5.2 `/book/[id]`: the cheque book
**Data:**
- `GET /v1/chequebooks/:id`, polled every **4 s** while any cheque is `UPCOMING | CASHING | BOUNCED | CANCEL_REQUESTED`, otherwise every 30 s.
- `GET /v1/merchants/:id/public` for notices (every 15 s).

**Cheque rows:** one per cheque, with:
- the cheque art (small), amount, date, relative countdown
- a **status pill**:

| Status | Pill | Detail line |
|---|---|---|
| `UPCOMING` | Upcoming | "Can be cashed from {dueAt}" |
| `CASHING` | Cashing… | spinner, "Transaction sent" |
| `CASHED` | Cashed ✓ | explorer link (`cashTxUrl`) + "Receipt" (§5.3) |
| `BOUNCED` | Bounced, retrying | "Not enough tUSD8 on {time}. Retry at {nextAttemptAt}. Attempt {attempts}." + `lastBounceTxUrl` |
| `CANCEL_REQUESTED` | Cancelling… | |
| `CANCELLED` | Cancelled | `cancelTxUrl` |
| `EXPIRED` | Expired | "Its window ended without enough funds" |

**Cancel:**
- Each `UPCOMING`/`BOUNCED` cheque has **Cancel** → sign `cancelAuthTypedData({ authorizer: payer, nonce })` → `POST /v1/chequebooks/:id/cheques/:i/cancel {v,r,s}` (202). Gasless: "Free: we submit it for you."
- `CANCEL_NOT_ALLOWED` means the cheque changed state; refresh.

**Route-change notice:**
- When `merchant.pendingChange` is set, show a top banner: *"Northwind is changing where your cheques pay, to `0x…`, effective {activeAt} (signed with their post-quantum key). You can cancel your remaining cheques before then."*
- Button: **"Cancel my remaining cheques"**, which signs one `CancelAuthorization` per remaining cheque (with a "Signing i of k" counter), then POSTs each.

**Demo only:**
- A subtle "Cash due cheques now" button calls `POST /v1/demo/nudge` (global 1 per 10 s; ignore 429). Ticks otherwise run every 60 s.
- In `/demo` this is called automatically once a cheque is due.
- **The cron ticks must be running** (`make cron-resume`) for anything to cash.

### 5.3 `/r/[txHash]/[logIndex]`: receipt
**Data:** `GET /v1/receipts/:txHash/:logIndex` returns `{ event, args, amountDisplay, timestamp, confirmations, explorerUrl, plan, merchant }`.

**Layout:** a printable receipt card, for `ChequeCashed`, `ChequeBounced`, `ChequeCancelled` and the route events. It shows:
- the merchant (with badges), plan, payer, cheque index, amount, payout address
- block, time, confirmations, the explorer link
- a "Copy link" button

This is a public page; no wallet is needed.

### 5.4 `/books`
`GET /v1/chequebooks?payer=<connected>` returns a list of books with progress (for example "1 of 3 cashed").

---

## 6. Merchant console (`/merchant`)

### 6.1 Sign-in (SIWE)
1. Connect the wallet.
2. `POST /v1/auth/nonce` returns the nonce.
3. Build the message with `createSiweMessage({ domain: location.host, address, chainId: 44005, nonce, uri: location.origin, version: "1", statement: "Sign in to Chequebook as merchant admin" })`.
4. `signMessage`.
5. `POST /v1/auth/verify { message, signature }`. It returns `{ address, merchantId | null }` and sets the cookie.
6. A sign-out button calls `POST /v1/auth/logout`.

If `merchantId` is null, show onboarding (§6.3); otherwise the dashboard. A 401 anywhere → back to sign-in.

### 6.2 The ML-DSA-65 key card (security-critical)
**Generation:**
- `mldsa65Keygen()` from shared, using noble and WebCrypto randomness.
- Run it in a **Web Worker** so the UI doesn't freeze.

**Encryption:**
- A passphrase of at least 12 characters, with a strength hint.
- **scrypt** (N=2¹⁷, r=8, p=1, 32-byte key, 16-byte random salt; `@noble/hashes/scrypt`, in the worker) → **AES-256-GCM** (WebCrypto, 12-byte IV).
- The plaintext is the secret key bytes.

**Storage:** IndexedDB, keyed by `pqKeyHash`. **The secret key never leaves the browser**, is never logged, and is never sent to the API.

**Key card file** (download **required** before registering):
```json
{ "type": "chequebook-keycard", "version": 1, "scheme": "ML-DSA-65",
  "publicKey": "0x…(1952 B)", "pqKeyHash": "0x…",
  "kdf": { "name": "scrypt", "N": 131072, "r": 8, "p": 1, "salt": "0x…" },
  "cipher": { "name": "AES-256-GCM", "iv": "0x…", "ciphertext": "0x…" },
  "createdAt": "…", "label": "Northwind Hosting" }
```
- **Import** accepts this format. It also accepts the **plaintext demo card** `.secrets/northwind.keycard.json` (`{ publicKey, secretKey, pqKeyHash }`), which is needed for the Northwind demo. On import, encrypt it with a passphrase and store it.

**Unlock and sign:**
- Each PQ action asks for the passphrase, decrypts in memory, signs with `mldsa65Sign(secretKey, digest)`, then **zeroes the buffer**.
- An optional "keep unlocked for this session (5 min)" toggle.

**Self-test:** after generating or importing, sign a test digest and call `POST /v1/merchants/pq/self-test { pqPublicKey, digest, pqSig }`. It must return `ok: true`; this checks the key against the **deployed** verifier (the MCOPY edge case in SECURITY.md). If it fails, tell the user to generate a new key.

**Show:** the `pqKeyHash` (short) as the card's fingerprint everywhere a PQ action is confirmed.

### 6.3 Onboarding: register
1. Business name and payout address (default: the connected wallet; warn if the payout equals the admin).
2. Create or import the key card (§6.2). Download it, and tick "I saved my key card".
3. Self-test.
4. `POST /v1/merchants/prepare-register { pqPublicKey, payout, name }` returns `{ digest, deadline, pqKeyHash }`.
5. Unlock the key card → sign `digest`.
6. **The admin wallet sends the tx itself:**
   - `writeContract(registerMerchant, [pk, payout, deadline, pqSig])` on `REGISTRY` with `chequeRegistryAbi`
   - `type: "legacy"`, gas limit about **4,500,000** (it uses about 4.0M)
   - The wallet needs about **0.005 tQDAY**. If it's lower, show a faucet hint.
7. Wait for the receipt. In demo mode, call `POST /v1/demo/nudge`. Then poll `GET /v1/merchants/me` until it returns 200 (the indexer takes about 1 min).
8. Celebrate: "Payout sealed with ML-DSA-65", linking to the tx and its gas.

### 6.4 Dashboard
**Profile:**
- name (editable: `POST /v1/merchants/me/name`)
- admin address, the sealed payout, `pqKeyHash`, the seal tx link
- the domain badge

**Plans:**
- List with `GET /v1/merchants/me/plans`.
- Create through the **wallet**: `createPlan(merchantId, amountBaseUnits, intervalSec, count, cashWindowSec, name)`, legacy.
  - Validation, mirroring the contract: amount > 0; 1 ≤ count ≤ 12; interval ≥ 60 s; cash window ≥ 60 s.
  - Inputs in tUSD8 (6 dp) and minutes/days, with a live preview.
- After the receipt, nudge or poll the list.
- Each plan has: copy plan link (`/p/<id>`), a QR code (optional), and **Deactivate** (wallet `deactivatePlan(planId)`).

**Cheque books:** `GET /v1/merchants/me/chequebooks?limit=50` returns a table of payer, book, per-cheque statuses, and receipt links.

**Payout (PQ actions):**
- **Change payout:**
  1. Enter the new address.
  2. `POST /v1/merchants/me/pq/prepare { action: "SCHEDULE_PAYOUT", params: { newPayout } }` returns `{ digest, pqNonce, deadline }` (15 min).
  3. A confirm screen shows the fingerprint, the new address, and "takes effect in {routeDelay} after mining; customers are notified".
  4. Unlock → sign → `POST /v1/merchants/me/payout-change { newPayout, deadline, pqSig }` → `{ relayerTx }`.
  5. Show the explorer link and the gas (about 3.9M) once mined.
- **Pending change:**
  - a countdown to `activeAt`, with **Cancel change** (prepare `CANCEL_PAYOUT_CHANGE` → sign → `/payout-change/cancel`)
  - after the delay the relay tick activates it; show "Active ✓"
- **Rotate key:**
  1. Generate a new key card (Web Worker).
  2. prepare `ROTATE_KEY { newPqPublicKey }`.
  3. The **old and new** cards both sign the same digest.
  4. `POST /v1/merchants/me/pq/rotate`.
  5. Replace the stored card after it's indexed.
- **Errors:**
  - `INVALID_PQ_SIGNATURE` means the wrong key card for this merchant: compare fingerprints.
  - `PQ_DEADLINE` means prepare again.
  - `CONFLICT` means another PQ action is pending, so wait.
  - `NO_PENDING_CHANGE`.

**Webhooks:**
- `PUT /v1/merchants/me/webhook { url }` (https only) returns the secret, **shown once** in a copy box with "Store this now; it won't be shown again" (regenerating rotates it).
- **Send test**: `POST /v1/merchants/me/webhook/test` shows the result (status, error).
- **Delivery log**: `GET /v1/merchants/me/deliveries` shows type, attempt, HTTP status, ok, next retry and time, auto-refreshing.
- Link to WEBHOOKS.md for the verification snippet.

**Domain:**
- `POST /v1/merchants/me/domain { domain }` returns the **TXT record to publish** (name + value, both copyable).
- **Verify** calls `POST /v1/merchants/me/domain/verify`. `DNS_RECORD_NOT_FOUND`: "We couldn't find the record yet. DNS can take a few minutes." On success, show the attestor tx and the badge.

**Export:** a **Download CSV** link to `GET /v1/merchants/me/events.csv` (same origin, so the cookie applies).

---

## 7. `/drill`: Q-Day drill
**Layout:** two columns.
- **Left, "Stolen everyday key (ECDSA)":** a red-tinted card. *"An attacker has stolen Northwind's normal wallet key. They try to redirect every future cheque to themselves."*
- **Right, "Post-quantum key card (ML-DSA-65)":** *"Changing where cheques pay needs Northwind's ML-DSA-65 signature, checked on-chain."*

**Action:** **"Redirect payouts to attacker"** → `POST /v1/demo/drill`. It takes about 10–25 s, so show a step list with spinners: "Forged signature…", "Replayed old signature…".

**Results** (`results[]`), one row each:
- the attack name ("Forged post-quantum signature", "Replayed old signature")
- **"Mined ✓ · Reverted: `BadPQSignature`"**
- the gas (about 3.9M: "the verifier really ran")
- the explorer link
- for the replay, a "Replay of <tx>" link

**Verdict:** a big check on `payoutUnchanged`: *"Payout unchanged. The stolen key couldn't redirect a single cheque."*

**Then:** a CTA, **"Now change it the right way →"**, links to `/merchant/payout` (or the next step of `/demo`).

**Rate limits:** 1 per 30 s per IP, 20 per hour. Show a 429 as "The drill is cooling down, try again in a few seconds."

**Copy:** use the error name **`BadPQSignature`**. The product spec's `PQSealRequired` is superseded.

---

## 8. Northwind demo site and split screen

### 8.1 `/demo-merchant`: Northwind Hosting
It should look like a different company's site: a different logo, palette and typography (a "hosting company" look). A small footer: "Demo merchant site. Receives Chequebook webhooks."

**Data:** `GET /v1/demo-merchant/status` every 3 s returns `{ configured, activeUntil, routeNotice, lastEvents[] }`.

**Panels:**
- **"Your plan is active until {activeUntil}"**, a big status that flips green when a `cheque.cashed` arrives.
- **Webhook log:** the newest first, showing type, time, "signature ✓" (`verified`), the amount, and the tx link. Animate new rows in.
- **Route notice:** `scheduled` → "Payout address changing to … at …"; `changed`; `cancelled`.

### 8.2 `/demo`: split screen (video and Demo Day)
**Left:** the payer flow, embedded: plan link → sign → book statuses.

**Right:** the Northwind panel (§8.1).

**Top:** a step tracker for the judge path:
1. Open plan
2. Write 3 cheques
3. Cheque 1 cashes
4. Q-Day drill
5. Legit PQ payout change
6. (Cancel #3)

**Presenter mode:** a toggle that auto-nudges when a cheque is due and opens the drill inline.

**Result card** at the end: *"1 cashed · 1 cancelled · 1 redirect attempt blocked · 0 allowances · 0 tUSD8 held · payout route sealed with ML-DSA-65"*. The counts come from the book and the drill response; "0 tUSD8 held" reads the registry's `tUSD8.balanceOf(REGISTRY)` via viem.

**Step 5 needs Northwind's real admin wallet and key card:**
- The presenter imports the `DEMO_ADMIN` key into the wallet, and imports `.secrets/northwind.keycard.json` through the key-card import (§6.2), **on the presenter's machine only**.
- Document this in the demo runbook (§13).

**Timing:** the plan is 0.5 tUSD8 every 2 min × 3, with a 5 min cash window. Cheque #1 is due about 30 s after writing. With auto-nudge, it cashes within about 10 s of being due. Payout changes take 120 s plus one tick.

---

## 9. Design system and copy

**Visual:**
- A calm "banking" look: off-white paper cheques, monospace for amounts, nonces and addresses.
- One accent colour for the PQ seal (a shield icon), red for attacks, green for cashed.
- Light and dark modes.

**Components:**
- `ChequeCard`
- `StatusPill`
- `AddressChip` (checksummed, short, copy, explorer)
- `TxLink` (hash + explorer + gas)
- `Countdown`
- `SealBadge`
- `DomainBadge`
- `NoticeBanner`
- `StepTracker`
- `KeyCardUnlockDialog`
- `ErrorCallout`

**Copy rules (product spec §9):**
- Plain words.
- **Never "quantum-proof".** Say *"payout route protected by a post-quantum signature"*.
- Explain each step in one line ("Signing is free", "We submit the cancel for you").

**Honest-limits note:** in the footer or an "about" modal: *"Customer cheque signatures are ECDSA (tUSD8 requires it). What's post-quantum is where the merchant's future income goes."*

**Accessibility:**
- Keyboard reachable, visible focus, WCAG AA contrast.
- Status changes announced with `aria-live="polite"`.
- `prefers-reduced-motion` respected.
- Never rely on colour alone (pills also have icons and text).

**Responsive:** the payer pages must work on mobile (the judges may open the plan link on a phone). The merchant console and `/demo` are desktop-first.

---

## 10. API error codes → user copy

| Code | Message (adapt to context) |
|---|---|
| `INVALID_SIGNATURE` | "That signature doesn't match your wallet or this network. Check you're on Aevum (44005) with the right account." |
| `BAD_CHEQUE_SET` / `BAD_START_TIME` | "Something's off with the schedule. Reload the plan and try again." |
| `NONCE_USED` / `BOOK_EXISTS` | "You've already written this chequebook." + link to it |
| `PLAN_INACTIVE` / `PLAN_NOT_FOUND` | "This plan isn't available." |
| `CANCEL_NOT_ALLOWED` | "This cheque already moved on (it's {status}). Refreshing." |
| `UNAUTHORIZED` | "Please sign in again." |
| `NOT_MERCHANT` | → onboarding |
| `INVALID_PQ_SIGNATURE` | "That key card doesn't belong to this merchant. Compare fingerprints." |
| `PQ_DEADLINE` | "That request expired. Preparing a fresh one…" (auto-retry once) |
| `NO_PENDING_CHANGE` | "There's no pending payout change." |
| `CONFLICT` | "Another change is still being confirmed. Try again in a moment." |
| `CHAIN_REVERT` | "The chain would reject this: {message}." |
| `DNS_RECORD_NOT_FOUND` / `NO_DOMAIN` | as in §6.4 |
| `FAUCET_USED` | "This address already received test funds." |
| `RATE_LIMITED` | "Too many requests. Wait a few seconds." |
| `RELAYER_UNAVAILABLE` / `DRILL_UNAVAILABLE` / `INTERNAL` | "The service is busy. Try again shortly." (log the code) |

Wallet errors: show user rejection as a neutral "Cancelled", not as an error. A wrong chain gets a "Switch network" button.

### 10.1 Wallet errors → user copy (added in FE-6)
`lib/errors.ts` (`walletError`) walks the whole `cause` chain, so a code wrapped by wagmi or viem is still found. It's shown where the user acted: in the callout of the flow that failed, under **Connect wallet** / **Switch to Aevum** in `WalletPrompt`, and for eight seconds beside the top bar's button.

| Wallet error | Code | Tone | Message |
|---|---|---|---|
| 4001 user rejected (or `ACTION_REJECTED`) | `USER_REJECTED` | neutral | "Cancelled." (flows add what was kept, e.g. "Nothing was signed.") |
| 4100 unauthorized | `WALLET_UNAUTHORIZED` | error | "Your wallet hasn't given this site access to that account. Reconnect it in your wallet, then try again." (signing first asks the wallet for access and retries once) |
| -32002 request already pending | `WALLET_REQUEST_PENDING` | neutral | "Your wallet already has a request waiting. Open your wallet to finish or close it, then try again." |
| 4902 chain not added | `CHAIN_UNKNOWN` | error | "Your wallet doesn't know Aevum yet. Add Aevum (44005) in your wallet, or approve adding it when asked." |
| Chain mismatch (viem `ChainMismatchError`, wagmi `ConnectorChainMismatchError`, `SwitchChainError`) | `WRONG_CHAIN` | error | "Your wallet is on another network. Switch to Aevum (44005)." + Switch button |
| 4901 chain disconnected | `CHAIN_DISCONNECTED` | error | "Your wallet isn't connected to Aevum right now. Switch to Aevum (44005), then try again." |
| 4900 disconnected | `WALLET_DISCONNECTED` | error | "Your wallet is disconnected. Unlock it or reconnect, then try again." |
| 4200 unsupported method | `WALLET_UNSUPPORTED` | error | "Your wallet can't do this. Try MetaMask or Rabby." |
| Insufficient funds for gas | `INSUFFICIENT_GAS` | error | "Your wallet doesn't have enough tQDAY to pay the gas for this." |
| Anything else | | error | "Something went wrong. Try again." (logged as `[chequebook] unexpected error`) |

Cashing delay (book page, not an error): when a cheque is due and the relay, txtrack or index tick hasn't run for over 3 minutes (`GET /v1/health`), a notice says *"Cashing is delayed. The cashier hasn't run since HH:MM. Your cheques are safe and will cash when it resumes, within their window."*

---

## 11. Quality

- **Unit tests (Vitest):**
  - key-card encrypt/decrypt round trip; a wrong passphrase fails cleanly
  - importing both card formats
  - `pqKeyHash` matches the shared function
  - cheque previews match `chequeBook()`
  - error-code mapping
- **E2E (Playwright)** against the deployed stack, with a test wallet injected via a viem local account / EIP-1193 mock:
  - plan link → write 3 cheques → book shows `UPCOMING` → nudge → `CASHED`
  - drill shows 2 mined reverts
  - receipt page renders
- **Security:**
  - no secrets in the bundle (only `NEXT_PUBLIC_*` config)
  - key material only in worker or memory, never logged
  - a CSP that allows only self, the RPC and the explorer links
  - Lighthouse: performance ≥ 85 and accessibility ≥ 95 on `/p/[id]`
- **Bundle:**
  - lazy-load noble ML-DSA and scrypt (merchant pages only)
  - keep the payer path light

---

## 12. Phases with review checkpoints

**Checkpoint protocol (same as the backend):** one phase at a time → when its exit criteria are met, post a **Phase Report** (what was built, files, how to run, screenshots or links, open issues) → commit (Conventional Commits, no AI attribution) and tag `fe-phase-N` → **stop and wait for "proceed"**.

| Phase | Target (UTC) | Work | Exit criteria |
|---|---|---|---|
| **FE-0 Scaffold + plumbing** | Dec 7 | `apps/web` Next.js app; `@chequebook/shared` wired (`transpilePackages`); wagmi with the `aevum` chain (legacy txs) + network switch; **`/v1` rewrite proxy**; API client + react-query + error mapping; design tokens and core components (§9); deployed as Vercel project `countersign` (root `apps/web`); **API `FRONTEND_ORIGIN` set to it + API redeployed**; check the client IP passes through the proxy | Deployed URL shows `/` and live `/v1/config` data through the proxy; SIWE sign-in works **in Safari and Chrome** (cookie first-party); wrong network is detected |
| **FE-1 Payer path** | Dec 8 | `/p/[planId]` (badges, schedule, cheque previews, "Signing i of N", faucet button), `/book/[id]` (polling, statuses, notices, cancel, cancel-remaining), `/r/...`, `/books` | From a fresh browser: write 3 cheques on plan 1 and see #1 cash (cron resumed or nudge); cancel #3 → `CANCELLED`; receipt renders; works on mobile |
| **FE-2 Merchant console** | Dec 8 | Key card (worker keygen, scrypt + AES-GCM, IndexedDB, download/import incl. the demo card, self-test); onboarding/register via the admin wallet; dashboard: plans (create/deactivate via wallet), books, payout change / cancel / rotate (PQ), webhooks (secret once, test, log), domain, CSV | A **new** merchant registered from the browser (tx link, ML-DSA verified on-chain); a PQ payout change scheduled and activated; webhook test OK; the key card never appears in network traffic (checked in DevTools) |
| **FE-3 Drill + Northwind + split screen** | Dec 9 | `/drill`, `/demo-merchant`, `/demo` (step tracker, presenter mode, auto-nudge, result card) | The **full judge path (product §4) in ≤ 75 s** from a fresh browser on the deployed site, twice in a row |
| **FE-4 Polish + submit support** | Dec 9–10 | Copy pass (§9 rules), accessibility pass, empty/loading/error states, Lighthouse, Playwright e2e, README update (live link, screenshots), demo runbook (§13), help with the video | Lighthouse targets met; e2e green; README has the frontend link; submission assets ready by **Dec 10** |

---

## 13. Demo runbook (to write in FE-4 as `docs/DEMO.md`)
1. **About an hour before:**
   - `make cron-resume`
   - check `/v1/health` is `ok` with no stale ticks
   - relayer at least 0.1 tQDAY; demo admin at least 0.05; demo funder has tUSD8 for the faucet
2. **Optional refresh:** `make demo-all` and `make drill`, to refresh PROOF.md and the replay specimen. The drill's replay attack needs a PQ signature less than 23 h old; `make drill` creates one.
3. **Presenter browser:**
   - wallet A, the payer, holding ≥ 1.5 tUSD8 (or use the faucet)
   - wallet B, the **Northwind admin** (`DEMO_ADMIN` key), for step 5
   - the Northwind key card imported on `/merchant`
4. **Open `/demo` in presenter mode**, and follow the step tracker.
5. **Afterwards:** `make cron-pause` to save Neon's free compute.

---

## 14. Backend touch-points the frontend session may need
These are backend changes. Ask the builder before making them:
- **`FRONTEND_ORIGIN`** on the API project (FE-0). This is a Vercel env change plus an API redeploy, not code.
- **If the proxy hides the client IP** (§3), the API's `clientIp()` needs a trusted-proxy header rule.
- **The DNS badge for Northwind** needs a domain the builder controls (BE-5 open item). Until then the UI simply shows no domain badge.
