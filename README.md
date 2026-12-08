# Countersign

**Post-dated stablecoin cheques with a post-quantum payout seal**, on QDay Aevum testnet (chain 44005).

Formerly Chequebook. The name changed on the site and in the docs only: the webhook headers (`X-Chequebook-*`), the DNS record (`_chequebook.<domain>`, `chequebook-verify=`), the key card file format, the `@chequebook/*` packages and the on-chain PQ domain (`"Chequebook/v1"`) keep the old name, so integrations and existing key cards keep working.

A customer writes a small book of dated **tUSD8** cheques to a business in one sitting. Each cheque:
- can only be cashed on or after its date, for exactly its amount
- always lands at the business's **payout address, sealed with ML-DSA-65** and verified on-chain

Changing that address needs the business's post-quantum key, takes effect only after a delay, and triggers notices. A stolen everyday wallet key can't redirect a single cheque.

- **API:** https://countersign-api.vercel.app/v1 (docs: `/v1/docs`)
- **Frontend:** https://countersign-web.vercel.app (split-screen demo at [`/demo`](https://countersign-web.vercel.app/demo), runbook in [docs/DEMO.md](docs/DEMO.md))
- **Builder:** Cage4D, Aevum Builder Challenge #1 (QDay / DoraHacks)

> **Proof it runs on Aevum:** [docs/PROOF.md](docs/PROOF.md) lists every demo transaction (registration sealed with ML-DSA-65, cash, bounce, retry, gasless cancel, two Q-Day drill reverts, payout change) with explorer links and gas, read back from the chain. How it uses Aevum: [docs/INTEGRATION.md](docs/INTEGRATION.md).

## Why post-quantum matters here
- **The long-horizon asset is the payout route.** A year of cheques from many customers is a year of future income, and whoever controls "where cheques pay" controls all of it.
- **How that route gets attacked:** today by phishing, and later by quantum key recovery against any ECDSA key that has signed on-chain.
- **What protects it:** Countersign puts that one decision behind **ML-DSA-65** (FIPS 204), verified on-chain by the eth-act/ml-dsa-fv verifier deployed on Aevum.

See [docs/SECURITY.md](docs/SECURITY.md) for the threat model and honest limits. In short, customer cheque signatures are still ECDSA, because tUSD8 requires it.

## How it works
- **A cheque is an EIP-3009 `ReceiveWithAuthorization` to the registry.** Only the registry can cash it, it forwards to the sealed payout in the same tx, and it never holds tUSD8.
- **No allowance, no custody, no deposit.** Bounces are recorded on-chain and retried; a bounce never charges twice.
- **Cancel is gasless:** the payer signs, and the relayer submits.
- **Payout changes:**
  - Each one needs an ML-DSA-65 signature at the merchant's current `pqNonce`.
  - It waits out a delay (24 h in production, 120 s in the demo).
  - It emits webhooks so customers can cancel the rest of their cheques.
- **Signed webhooks:** HMAC-signed, with retries and a delivery log. The demo merchant "Northwind Hosting" verifies them live.
- **Q-Day drill:** someone holding the stolen ECDSA admin key tries a forged ML-DSA signature and a replayed one. Both are **mined reverts** with `BadPQSignature`.

## Architecture
A summary of [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). No state lives in memory anywhere: Postgres and the chain are the only state.

```mermaid
flowchart LR
  subgraph Browser
    FE["Next.js frontend<br/>countersign-web.vercel.app"]
    KC["ML-DSA-65 key card<br/>(Web Worker + IndexedDB, never sent)"]
    W["Payer / admin wallet (ECDSA)"]
  end
  subgraph Vercel
    API["NestJS API /v1<br/>plans · chequebooks · SIWE · PQ actions · receipts · drill"]
    TICK["/v1/tick/index · relay · txtrack · webhooks"]
  end
  CRON["cron-job.org<br/>every 60 s"] -->|Bearer TICK_SECRET| TICK
  DB[("Neon Postgres<br/>mirror · queues · leases")]
  subgraph Aevum["QDay Aevum 44005"]
    REG["ChequeRegistry"]
    AD["MLDSA65VerifierAdapter"]
    V["eth-act ML-DSA-65 verifier"]
    T["tUSD8 (EIP-3009)"]
  end
  KC -. "signs PQ digests" .-> FE
  W -. "signs cheques, SIWE, register tx" .-> FE
  FE -->|"same-origin /v1 rewrite"| API
  API <--> DB
  TICK <--> DB
  API -- "relayer: PQ actions" --> REG
  TICK -- "tryCash · cancel · activatePayout · getLogs" --> REG
  TICK -- "signed webhooks" --> NW["Merchant site<br/>(Northwind demo)"]
  REG --> AD --> V
  REG -- "receiveWithAuthorization → payout, same tx" --> T
```

Flows: [docs/WORKFLOWS.md](docs/WORKFLOWS.md) · API: [docs/API.md](docs/API.md) · Webhooks: [docs/WEBHOOKS.md](docs/WEBHOOKS.md) · Deploy: [docs/DEPLOY.md](docs/DEPLOY.md) · Aevum integration: [docs/INTEGRATION.md](docs/INTEGRATION.md) · Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md)

## Deployment (Aevum 44005)
| Contract | Address |
|---|---|
| ChequeRegistry | [`0x2eaa68A154b7C8535012B678fd863921b0C84aff`](https://explorer-test.qday.info/address/0x2eaa68A154b7C8535012B678fd863921b0C84aff) |
| MLDSA65VerifierAdapter | [`0xC16Ad6ec8EC9705F552035C5d2f73F212EdC3259`](https://explorer-test.qday.info/address/0xC16Ad6ec8EC9705F552035C5d2f73F212EdC3259) |
| ML-DSA-65 verifier (eth-act/ml-dsa-fv v3, third party) | `0x3066c6fff86d50FcEC743A6CD9f363e710919919` |
| tUSD8 | `0x456569838f1d43009A91ebA4263147Afd7233483` |

- **Contract sources:** commit `f97d42a`; deploy commit `137b563`. The verifier is locked.
- **Source verification:** the explorer's is broken, so `make verify` reproduces both contracts from source; see [deployments/aevum-44005/VERIFY.md](deployments/aevum-44005/VERIFY.md).
- **Every demo transaction** with explorer links and gas: [docs/PROOF.md](docs/PROOF.md).

## Repo
```
contracts/          Foundry (shanghai): ChequeRegistry, MLDSA65VerifierAdapter, tests (unit/fuzz/invariant/fork)
packages/shared/    @chequebook/shared: typed data, PQ digests, ML-DSA helpers, ABIs, Zod (used by the frontend too)
packages/jobs/      Prisma, advisory-lock relayer, indexer, relay/txtrack/webhook ticks
apps/api/           NestJS API on Vercel (one function) + tick routes + Northwind demo site
apps/web/           Next.js frontend: payer pages, merchant console with the ML-DSA-65 key card worker, drill, /demo
scripts/            spikes, vectors, verify, seed, demo flow, drill, proof, cron-job.org setup, make dev
docs/               specs, phase reports, architecture, security, workflows, webhooks, API, deploy, PROOF, DEMO runbook, design system
```

## Run it
```bash
nvm use 22 && pnpm install && git submodule update --init
make test            # contracts: unit + fuzz + invariant (real ML-DSA-65 bytecode)
make test-fork       # contracts against real tUSD8 + verifier on an Aevum fork
make test-backend    # jobs + API on an Aevum fork with a throwaway Postgres DB (needs, below)
make dev             # local API + ticker, no Docker
pnpm --filter @chequebook/web dev        # frontend on :3000, proxied to the deployed API
pnpm --filter @chequebook/web test       # frontend unit tests (Vitest)
pnpm --filter @chequebook/web e2e        # Playwright against the dev server; E2E_LIVE=1 adds the live payer flow and drill
pnpm --filter @chequebook/api exec vitest run test/siwe-domain.test.ts test/pure.test.ts   # API logic with no database or chain
```

**What `make test-backend` needs:**
- **Postgres on 127.0.0.1:5433:**
  - `make db-start` creates and starts it in `.dev/pg` (Postgres 18 binaries under `/usr/lib/postgresql/18/bin`, no Docker).
  - Each run creates and drops its own database through `TEST_ADMIN_DATABASE_URL` (default `postgresql://cage@127.0.0.1:5433/postgres`) and applies migrations with `prisma migrate deploy`.
- **Foundry's `anvil` on `PATH`.** The tests fork Aevum, so they need network access to `https://rpc-test.qday.info`; `FORK_RPC` overrides it. A cold fork can take over 30 s to start; `ANVIL_START_TIMEOUT_MS` raises the 90 s limit.
- **No secrets:** the tests use anvil's well-known dev keys on the local fork.
- **Without Postgres and anvil,** the pure API tests above still run. They cover SIWE domain checks, tick freshness and the request rules.

## Reproduce the demo
In this order.

1. **Install:** `nvm use 22 && pnpm install && git submodule update --init`.
2. **Env:** `cp .env.example .env` (gitignored; keep it mode 600). What each variable is for:

   | Variable | What it's for |
   |---|---|
   | `DATABASE_URL`, `DIRECT_URL` | Postgres: Neon's pooled URL (`?sslmode=require`) for the API, the direct one for `prisma migrate`. Locally, `make db-start` on :5433 |
   | `TICK_SECRET` | Bearer token cron-job.org sends to `/v1/tick/*` |
   | `TICK_BUDGET_MS`, `PG_POOL_MAX`, `RATE_LIMIT_PER_MIN` | Tick time budget (20 s), DB connections per function instance, requests per minute per IP |
   | `ALLOW_LOCALHOST_WEBHOOKS` | Dev only: allow `http://localhost` webhook targets |
   | `RPC_URL`, `CHAIN_ID` | Aevum testnet RPC (HTTPS only) and 44005 |
   | `TUSD8_ADDRESS`, `MLDSA65_VERIFIER`, `REGISTRY_ADDRESS`, `PQ_ADAPTER_ADDRESS` | The deployed contracts (table above) |
   | `ROUTE_DELAY`, `CONFIRMATIONS`, `LOG_CHUNK` | Payout-change delay the deploy used (120 s demo), blocks to wait before indexing, `getLogs` chunk size (≤ 900) |
   | `DEMO_MODE` | Turns on the faucet, the nudge, the drill and `/demo` |
   | `FRONTEND_ORIGIN` | The frontend's origin: CORS and the SIWE domain the API accepts |
   | `RELAYER_PRIVATE_KEY` | Pays gas to cash, cancel and send PQ actions. Holds no tUSD8 |
   | `ATTESTOR_PRIVATE_KEY` | Sets the DNS domain badge on-chain |
   | `DEMO_ADMIN_PRIVATE_KEY` | Northwind's everyday ECDSA admin key (the drill "steals" it) |
   | `DEMO_FUNDER_PRIVATE_KEY` | Funds the demo faucet (tUSD8 + tQDAY) |
   | `WEBHOOK_SECRET_KEY`, `JWT_SECRET` | Encrypts webhook secrets at rest (AES-256-GCM); signs session cookies |
   | `DEPLOYER_PRIVATE_KEY`, `DEMO_PAYOUT_PRIVATE_KEY`, `DEMO_PAYOUT2_PRIVATE_KEY`, `DEMO_PAYER_PRIVATE_KEY`, `SPIKE_PRIVATE_KEY` | Testnet keys for deploy, Northwind's payouts, the scripted payer and the BE-0 spikes |
   | `TEST_ADMIN_DATABASE_URL` | Maintenance DB the backend tests create and drop databases through |
   | `CRONJOB_API_KEY` | cron-job.org API key for `make cron-*` |
   | `API_BASE` | The API the scripts talk to (the deployed one by default) |

   Only testnet keys belong here. To just use the deployed demo you need none of them: the frontend talks to the deployed API.
3. **Start the cashier:** `make cron-resume`, then `make cron-status`, and check `curl -s https://countersign-api.vercel.app/v1/health` shows `"status":"ok"` with no `staleTicks`. Without the ticks nothing cashes (the book page says so).
4. **Refresh the drill:** `make drill` **within 23 h** of showing it. After that the replay's signed deadline trips first and it reverts with `PQDeadlinePassed` instead of `BadPQSignature`.
5. **Optional, Northwind's key card (step 5, the legit payout change):** import `DEMO_ADMIN_PRIVATE_KEY` into the presenter's wallet and import `.secrets/northwind.keycard.json` on `/merchant/settings`. `.secrets/` is gitignored and **never committed**; the card is a testnet fixture and exists only on the presenter's machine.
6. **Open:**
   - **https://countersign-web.vercel.app/demo:** the judge path, payer on the left, Northwind's site on the right. Turn on Presenter mode.
   - `/p/1` to write cheques on their own, `/drill` for the Q-Day drill, `/merchant` for the console, `/demo-merchant` for Northwind's site.
   - The step-by-step runbook and troubleshooting are in [docs/DEMO.md](docs/DEMO.md).
7. **Afterwards:** `make cron-pause` (saves Neon's free compute).

## An AI agent pays, inside limits a human set
An agent can pay plans from its own [`AgentWallet`](contracts/src/agent/AgentWallet.sol). It holds an agent key, and the owner sets a per-cheque limit and a total limit, both enforced on-chain. An MCP server gives a model the agent's tools (list plans, check the wallet, pay a plan, list its books). The owner's powers stay out of it, and the owner revokes from [`/agent`](https://countersign-web.vercel.app/agent). To see a model pay one plan and get refused on the next:
```bash
GEMINI_API_KEY=… pnpm --filter @chequebook/scripts agent-demo     # on a local fork of Aevum; add --scripted to run without a key
```
Details, tools and the MCP config: [INTEGRATION.md §8](docs/INTEGRATION.md#agents-via-mcp).

## Business model and roadmap
- **Who pays:** small SaaS and hosting businesses, landlords and service businesses billing monthly in stablecoins.
  - about 0.5% per cashed cheque, or a flat monthly fee per active cheque book
  - customers pay nothing
- **First 100 users:** indie SaaS founders billing in USDC, and Aevum builders who want recurring billing through plan links and webhooks.
- **Why now:** the near-term threat is phishing for the payout address. The quantum one is long-horizon and its timing is uncertain, but the income at stake is committed a year ahead.
- **Next:**
  1. a 24 h production route delay
  2. mainnet
  3. QDay native ML-DSA accounts (2027): the seal moves into the account
  4. split routes
  5. email reminders
  6. cheaper PQ actions (about 4M gas today)

Details and the honest caveats are in [docs/ROADMAP.md](docs/ROADMAP.md).

MIT licensed. Third-party credits are in [NOTICE](NOTICE).
