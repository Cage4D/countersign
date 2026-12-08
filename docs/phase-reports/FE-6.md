# Phase Report: FE-6 Fix list, agent as payer

**Result:** every item on the FE-6 fix list that didn't need a decision from you is done, tested and pushed to `main`. The hero flows from start to end with no holds, payers see when cashing is stalled and can cancel without the relayer, wallet errors have their own copy, onboarding shows one step at a time, and an AI agent can pay a plan from a capped smart wallet. The merchant flow e2e (8) runs on a local fork of Aevum, so it needs no funded key from you. The agent wallet (14) is deployed on Aevum and has paid a plan: an agent wrote a 3-cheque book and all three were cashed. The home page now has a section on it. Sign out everywhere (11) was built after you approved the design, and the `ALLOW_LOCAL_SIWE` flag (13) is merged with the Vercel variable set.

## Checks
| Check | Result |
|---|---|
| `tsc --noEmit -p apps/web`, `-p apps/api` | ✅ both clean |
| Vitest | ✅ web 38 passed (7 files); API pure rules 9 passed (no Postgres or anvil needed) |
| Forge (non-fork) | ✅ 62 passed, including 16 new `AgentWallet` tests. `make check-opcodes` ✅ (AgentWallet 3904 B, Shanghai-safe) |
| Playwright (`TZ=Pacific/Chatham`, `--workers=1`) | ✅ **44 passed**, 2 live tests skipped by default. The new specs and the hero route spec also pass in Firefox |
| Lighthouse mobile, production build (fresh worktree at `668ed02`), 3 runs each | `/`: performance **89, 86, 87**, accessibility **100**, CLS 0. `/p/1`: performance **85, 81, 85**, accessibility **100**, CLS 0 |

**Two notes on the checks.**
- **Playwright in parallel trips the live API's rate limit.** With the default 16 workers, 11 tests failed; with 2 workers, 5. Every one was the live API answering `RATE_LIMITED` (60 requests a minute per IP), for example `/merchants/1/public` coming back as an error so the merchant name was undefined. All of them pass serially, and the full serial run above is green. Run the suite with `--workers=1` (or 2 with a retry) against the deployed API.
- **`/p/1` missed 85 on one of three runs (81).** First paint is 0.9 s; LCP is 3.1–3.5 s and total blocking time 370–420 ms, about 1 s of it from one chunk (the wallet stack). FE-5 measured 85, 85, 88 on the same page, so this phase didn't move it, but it's at the line. Splitting the wallet stack out of the plan page's first load is the fix; not done here.

## What changed

### The hero (`/`)
- **Flows start to finish** (`b9a2666`). The designed holds are gone: every beat starts before the one before it has settled, a test checks the beats overlap by ≥ 150 ms, and the CSS opening beat (generated from the same timeline math) hands over to JS with no gap.
- **The route line** (`2ec2460`). It used to start 850 ms in with a slow ease-in, so it hung back after the cheque appeared, and it was measured once at hydration with `getBoundingClientRect`, which included the chip's in-flight rise and the hover tilt: drawn 3–4 px off, then snapped into place at the end. Now it measures the final layout (transforms dropped for the read), re-measures on any size or font change, starts at 500 ms as the cheque lands with an ease-out, and the ring picks it up where it arrives. The timeline advances at most 24 ms a frame, so a long task (hydration) slows it instead of making it jump. `e2e/hero-route.spec.ts` records every frame with the web fonts held back (a first visit), at desktop, phone, and with the pointer over the cheque; the old code fails it (4 px off, first frame 33 % drawn).
- The seal badge under the key card stays (you chose to keep it).

### P1
1. **Saved-key-card tick** (`d74e536`): e2e in Chrome and Firefox. Ticking before the download stays unticked with an alert and Register disabled; the download parses as an encrypted key card with no secret in it.
2. **Stalled cashing** (`820d326`, `09abd0d`). `cashierState()` reads `/v1/health` (relay, txtrack, index; stale after 3 missed minutes). A book with a cheque due shows "Cashing is delayed" when the cashier has stopped; the home page and `/demo` say whether it's running.
3. **Wallet errors** (`1636a6e`). Errors are classified by walking the `cause` chain, with their own copy for rejected, unauthorized, a request already pending, unknown or wrong chain, disconnected, unsupported and out of gas, shown where you clicked. 17 unit tests and an e2e.
4. **Onboarding** (`85fae96`). One step at a time (later steps inert), a row stepper, and the gas line: "about 0.005 tQDAY · your wallet has X".

### P2
5. **README** (`2cbc444`): architecture diagram, what `make test-backend` needs, reproducing the demo with its env table, business model.
6. **INTEGRATION.md** (`5a51caa`, §8 in `668ed02`): how Chequebook uses Aevum: EIP-3009 cheques, the ML-DSA-65 verifier and adapter, the self-test and the MCOPY edge case, legacy transactions, gas per action, RPC and explorer quirks, ERC-1271 payers, and the agent as payer.
7. **ROADMAP.md** (`64215da`): the problem, who pays, the first 100 users, and six roadmap items in order.

### P3, item 8: merchant flow e2e, on a fork (no funded key needed)
- **How.** `e2e/merchant-flow.spec.ts` starts a local anvil fork of Aevum (Shanghai, `--auto-impersonate`) and routes the browser's RPC to it; the test wallet sends its transactions there, with gas from `anvil_setBalance`. Nothing is spent and nothing reaches Aevum. The real registry and ML-DSA-65 verifier run on the fork, so every key card signature is checked on-chain as on Aevum.
- **What's mocked, and why.** Only `/v1/merchants/*`, because the deployed API can't see the fork. `e2e/merchant-fork.ts` answers those the way the API does: digests from the fork's `pqDigest`, the merchant from `merchants(id)`, plans from `PlanCreated`, and relayer transactions sent to the fork. Config and public pages are the live API.
- **Covered**, in one browser (the key cards live in its storage): register (a real key card made in the page, `registerMerchant` from the admin wallet), rename, CSV export, create and deactivate a plan, schedule a payout change and cancel it, rotate the key card (both cards sign), webhooks (https only, the secret shown once and gone after a reload, test ping, delivery log) and the domain TXT record with `DNS_RECORD_NOT_FOUND`. Each step checks the fork's state, not just the page.
- **Bug found.** The "Download CSV" link had a bare `download` attribute, which overrides the API's filename, so the file saved as `events.csv`. It now saves as `chequebook-events.csv`.
- **Proof.** Four mutations each fail their step: the bare `download`, deactivating the wrong plan id, posting the old payout in the change, and swapping the two rotation signatures.
- **Live variant.** `E2E_LIVE=1 E2E_MERCHANT_KEY=…` signs a real merchant in against the deployed API and opens each section, read-only. Skipped by default. Needs foundry (`anvil`) for the fork tests.

### P3
9. **Payer edge cases** (`5e0497c`): reject mid-book then resume (4 prompts, one POST with all three), `BOOK_EXISTS` → "Open your book", a switched account clears the kept signatures, someone else's book has no Cancel, and the route-change notice counts "Signing 1 / 2 / 3 of 3". Each test was checked against a mutation of the code it guards.
10. **Pure API rules** (`f717c48`): start-time window, complete cheque set, rate-limit window and stale ticks as pure functions, used by the controllers and tested with no environment.

### P4
12. **Payer self-submit cancel** (`c88ddf9`). When the relayer can't take a gasless cancel (unavailable, internal error, network), or a requested cancel hasn't landed after 2 minutes, the payer gets "Submit it yourself": sign the CancelAuthorization, send `registry.cancel` from their wallet, wait for the receipt. SECURITY.md has a "Relayer trust" section.

### P5: agent as payer
14. **`AgentWallet`** (`5f97aa6`) and **`scripts/agent-payer.ts`** (`668ed02`).
   - An ERC-1271 wallet holds the tUSD8. The owner sets an agent key, a per-cheque cap and a lifetime cap. The agent writes a cheque book through the normal API, after approving the cheques on the wallet, which builds each digest itself (`to` fixed to the registry) and enforces both caps.
   - `isValidSignature` accepts only an approved digest signed by the current agent, so `revoke()` (or `setAgent`) voids every outstanding cheque at once. Cancels go through `registry.cancel` and give the amount back to the cap.
   - 16 forge tests; removing any of the approval check, either cap, the agent-signature check or the cancel refund fails at least one.
   - **Deployed** at `0x3D8B23FB93Ff1dd571cba4592B85e858467b6B70` (tx `0xa2fd…9403`, 1,006,047 gas). Owner, agent, token, registry and both caps read back as set, and the runtime code is byte-identical to the build of the committed source.
   - End to end on an anvil fork of Aevum (no transactions on the real chain): the script deployed a wallet, approved and signed a 3-cheque book for plan 1, verified it as the API does, and the deployed registry with the real tUSD8 **cashed cheque 0** into Northwind's payout. After `revoke()`, cheque 1 reverted `BadChequeSignature`. The script refuses any chain but 44005, a key that isn't the wallet's agent, and a book over the cap.
   - **Live run** (you approved funding from the deployer and the faucet). The wallet got 1.5 tUSD8 (0.99 from the deployer `0xadaa…7b26`, 0.51 from the faucet `0x7821…848d`) and the agent 0.002 tQDAY for gas (`0x77c9…d4d2`). `agent-payer pay 1` approved a 3-cheque book for Northwind · Starter (`0xae3a…d83d`, 204,991 gas) and posted it: book `cmxe7e8kh000007le4hn5ifge`. The relayer cashed all three on schedule (`0x8796…24c6`, `0x0a79…8e11`, `0x5110…338b`). The wallet's 1.5 tUSD8 cap is fully used and its balance is 0.
   - **Home page** (`agent-section.tsx`). A section after "How it works": what an agent gets (limits enforced on-chain, the same book a person writes, one call stops it), a box with the live run (wallet, caps, approval, 3 of 3 cashed, a link to the book), and a link to INTEGRATION.md §8. Server-rendered, no requests. `e2e/home-agent.spec.ts` checks the section and its links, checks its numbers against the live book, and opens the book; it fails when the section is removed.

Other commits on `main` in this period (`e3ef446`, `500c4d0`, `ac18b68`, `0f36117`) came from the parallel session working in this checkout.

### Rebrand: Chequebook is now Countersign
- **Changed (what people see).** The top bar wordmark, with a pen-signing icon (`IconWritingSign`) in place of the notebook. The page title template (`%s · Countersign`), the description, plus Open Graph and Twitter names. The hero's label and coord. All copy that named the product: the cheque fine print, Northwind's webhook line, key card errors, the network error and the SIWE statement. The API checks only the SIWE domain, nonce and signature, never the statement, so the change is safe. Also the design system gallery title, the webhook URL placeholder, the API docs page, the OpenAPI title, the start-up log, the receipt 404 text and the test-ping message. The README and the INTEGRATION, ARCHITECTURE, API, WEBHOOKS, SECURITY and ROADMAP docs follow. The README says "Formerly Chequebook" and lists what kept the name. The nouns "cheque", "cheque book" and "key card" stay.
- **Kept on purpose (integrators, the chain, stored data).**
  - The on-chain PQ domain `"Chequebook/v1"`: it's in the deployed registry and every key card signature depends on it.
  - The webhook headers `X-Chequebook-*` and the `Chequebook-Webhooks/1` user agent. WEBHOOKS.md says why.
  - The DNS record `_chequebook.<domain>` / `chequebook-verify=`.
  - The key card file format, which keeps the `chequebook-keycard` type and filename prefix so existing cards still import, and the browser's `chequebook-keycards` store.
  - `chequebook-events.csv`, the `@chequebook/*` packages, Prisma, `cb-*` classes, the `cb_session` cookie, type names, console log tags, and the generated design-system CSS comments.
  - The Vercel project names and URLs, and the GitHub repo, which wait on your go-ahead.
  - The original specs (`docs/CHEQUEBOOK_*_SPEC.md`) and earlier phase reports, which are historical records.
- **Tests.** `e2e/brand.spec.ts` checks that the top bar link and the `<title>` say Countersign on `/`, `/p/1`, a real book, `/books`, `/merchant`, `/drill` and `/demo`, that no visible text contains "chequebook" in any case, and that `/demo-merchant`'s webhook line names Countersign. It fails with the old wordmark, and with the old fine print on `/p/1`. `pages.spec` and `payer-edges.spec` now expect the new text.

### Agentic payer: a model decides, the wallet's limits stop it
- **MCP server** (`50a695d`). `scripts/agent-mcp.ts` (stdio) serves five tools on `scripts/agent/lib.ts`, the logic that used to live in `agent-payer.ts`; the CLI now runs on the library. The tools are `list_plans`, `get_plan`, `wallet_status`, `pay_plan` (approve, sign, check as the API does, post; returns the book, its URL and the approval tx) and `list_my_books`. The owner's powers (revoke, setAgent, setCaps, withdraw) are deliberately not tools. Errors come back as one readable line, such as `OverTotalCap: this book needs 1.5 tUSD8; 0.0 tUSD8 of the 1.5 tUSD8 limit is left`, with no stack trace and never a key. Testnet only. Checked by speaking MCP over stdio through the documented `pnpm --silent … agent-mcp` command.
- **Tests.** 8 Vitest tests on an anvil fork: a fresh wallet, anvil-funded keys, a real MCP client, and a stand-in API that checks each cheque against the wallet on the fork. Nothing is sent to Aevum. Eight mutations each fail a test: the remaining-limit math, the approval amounts, both limit checks, the agent check, the chain check, an owner tool exposed, and a stack trace in an error.
- **Scripted demo** (`3f42299`). `scripts/agent-demo.ts` runs the same tools with **Gemini** function calling (you asked for Gemini over Claude for its free tier; `GEMINI_API_KEY`, default model `gemini-3.5-flash-lite`; `gemini-2.5-flash` is closed to new keys). By default it runs on a local fork with a fresh 0.5 / 1.5 wallet; `--live` is needed for Aevum. `--scripted` makes the same calls with no model and no key. It's verified on the fork, scripted and with Gemini: Starter is paid, then the second plan gets `OverTotalCap`, and the model explains the refusal in plain words. The owner's CLI gained `setcaps` and `setagent` (a fork test, and two mutations that fail it).
- **`/agent`.** The deployed wallet, read from the chain: owner, agent, both limits, committed vs. the total (a bar), the balance, the books it wrote (linked), and the revoked state. Only when the connected wallet is the owner does it show **Revoke agent**, behind "Yes, revoke" / "Keep it running", which sends `revoke()` from that wallet. Linked from the home page's agent section. e2e checks that the numbers match the chain, that a non-owner sees no button, and the owner flow on an anvil fork with the owner impersonated (Aevum untouched, checked after). Three mutations each fail: anyone can revoke, the wrong committed number, and "Keep it running" revoking. The committed check only caught the wrong number once the fork test set `committed` to 0.5, because on the live wallet committed equals the limit.
- **Live wallet ready for one take.** The owner raised the total limit from 1.5 to 3.0 tUSD8 (`0x7314e200…05a6`), and 1.5 tUSD8 moved from Northwind's payout wallet to the agent wallet (`0x9c214fd2…526a`).
- **Docs.** INTEGRATION.md §8 has "Agents via MCP" (the tools, what isn't a tool and why, the `.mcp.json`, the demo commands). The README has a paragraph, and DEMO.md a 2-minute Demo Day script.

## Waiting on you
| # | Item | What's needed |
|---|---|---|
| — | Demo faucet | Funding the agent wallet took 0.51 tUSD8 from the faucet, which holds 0.69 now: about one more public claim. Top it up before the next demo |

### P4, item 13: `ALLOW_LOCAL_SIWE` (`6c2b63f`)
- The API accepts a localhost / 127.0.0.1 / [::1] SIWE domain only when `ALLOW_LOCAL_SIWE` is on (default off), and its error lists localhost only then. 5 tests, 2 of which fail on the old code.
- `ALLOW_LOCAL_SIWE=true` is set on chequebook-api (production) and the deploy picked it up: in production a `localhost:3000` sign-in gets a session and a foreign domain gets 401.

### P4, item 11: sign out everywhere (`72036d7`, built as approved)
- **Store.** A new table `SessionEpoch { admin (lowercase address, primary key), epoch Int default 0, updatedAt }`. Keyed by admin address rather than on `Merchant`, because an admin who hasn't registered yet has a session but no merchant row. Additive migration, no backfill.
- **Issue.** `issueSession(address)` reads the admin's epoch (0 if none) and puts it in the JWT as `ep` next to `sub`.
- **Check.** `AuthGuard`, after verifying the JWT, reads the admin's current epoch (one primary-key read per authenticated request) and answers `401 SESSION_REVOKED` if `ep` is lower. Tokens issued before the deploy have no `ep` and count as 0, so they keep working until that admin's first "sign out everywhere".
- **Endpoint.** `POST /v1/auth/logout-all` (behind `AuthGuard`): increments the epoch (upsert), clears this browser's cookie, returns 204. Every other session for that admin fails on its next request.
- **UI.** `/merchant/settings` has a Sessions box: "Sign out everywhere", then a confirmation ("Yes, sign out everywhere" / "Keep me signed in"). On success it locks the key card and returns to the sign-in prompt; other tabs land there on their next 401.
- **Tests.** 3 pure tests of the epoch rule; a backend test on the Aevum fork (two sessions for the admin and one for another wallet; `logout-all` from one ends both of the admin's, including the old token sent by hand as a Bearer, leaves the other wallet's alone, and a fresh sign-in works); 3 e2e tests (cancel sends nothing, a failed request leaves you signed in, confirming returns to the sign-in prompt). Removing the guard's epoch check fails the backend test (200 instead of 401); dropping the `me` query instead of resetting it fails the e2e.
- **Live.** Deployed: the production build applied the migration, and `POST /v1/auth/logout-all` answers 401 without a session.

## Skipped
- The pitch video (out of scope).
- `/p/1` first-load JS (see the Lighthouse note).
