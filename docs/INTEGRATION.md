# How Countersign uses Aevum

What Countersign relies on from QDay Aevum testnet (chain 44005) and from the contracts already deployed there. For each piece: how it's used, an example, the constraints we hit, and where it lives in the code.

| Piece | Address | Ours? |
|---|---|---|
| tUSD8 (FiatToken v2.2, EIP-3009) | `0x456569838f1d43009A91ebA4263147Afd7233483` | no |
| ML-DSA-65 verifier (eth-act/ml-dsa-fv `MlDsaOpt/65/v3`) | `0x3066c6fff86d50FcEC743A6CD9f363e710919919` | no |
| MLDSA65VerifierAdapter | `0xC16Ad6ec8EC9705F552035C5d2f73F212EdC3259` | yes |
| ChequeRegistry | `0x2eaa68A154b7C8535012B678fd863921b0C84aff` | yes |

## 1. tUSD8 `ReceiveWithAuthorization` (EIP-3009): the cheque
**How it's used.** A cheque is a signed EIP-3009 `ReceiveWithAuthorization` whose `to` is the registry. Only the named recipient may submit a `receiveWithAuthorization`, so only the registry can cash it. The registry then forwards the amount to the merchant's sealed payout in the same transaction.

**The EIP-712 domain** is `{ name: "tUSD8", version: "2", chainId: 44005, verifyingContract: tUSD8 }`. The domain separator is `0x7838e6c4…8022`, and a test checks it against the chain. tUSD8 has **6 decimals**: 0.50 tUSD8 is `500000`.

```ts
import { chequeBook, TUSD8_DOMAIN } from "@chequebook/shared";
// Every cheque of a book: the date, the window and the nonce are derived, never chosen.
const cheques = chequeBook(planId, { amount: 500_000n, interval: 120n, count: 3, cashWindow: 300n }, payer, startTime);
const sig = await walletClient.signTypedData(cheques[0].typedData); // domain = TUSD8_DOMAIN, to = REGISTRY
// POST /v1/chequebooks { planId, payer, startTime, cheques: [{ i, v, r, s }] }, with v as 27/28
```

| Field | Value |
|---|---|
| `nonce` | `keccak256(abi.encode(planId, payer, startTime, i))`: one book per plan, payer and start time |
| `validAfter` | `startTime + i·interval` |
| `validBefore` | `validAfter + cashWindow` |

**Constraints.**
- **Strict lower bound.** FiatToken requires `block.timestamp > validAfter`. The registry matches it, so the boundary second is `NotDue`, not a bounce.
- **Bounces don't consume the nonce.** A failed `receiveWithAuthorization` (low balance) leaves the nonce unused, so the registry records a bounce and the same cheque can be retried until `validBefore`.
- **Cancel.** `cancelAuthorization(authorizer, nonce, v, r, s)` takes an EIP-712 `CancelAuthorization` signed by the payer. Anyone may submit it: our relayer does so for free, and the payer can also do it directly (see SECURITY.md, relayer trust).
- **Customer signatures are ECDSA,** because tUSD8 verifies them that way. See ERC-1271 below for contract payers.

**Code:**
- [`packages/shared/src/addresses.ts:10`](../packages/shared/src/addresses.ts#L10): the domain
- [`packages/shared/src/cheque.ts:41`](../packages/shared/src/cheque.ts#L41) and [`:64`](../packages/shared/src/cheque.ts#L64): the typed data and the book
- [`contracts/src/ChequeRegistry.sol:351`](../contracts/src/ChequeRegistry.sol#L351): `tryCash`
- [`:376`](../contracts/src/ChequeRegistry.sol#L376): `_cash` (forward or bounce)
- [`:399`](../contracts/src/ChequeRegistry.sol#L399): `cancel`

## 2. The eth-act ML-DSA-65 verifier, through `MLDSA65VerifierAdapter`
**How it's used.** Registering a merchant, scheduling or cancelling a payout change, and rotating the key all need an ML-DSA-65 (FIPS 204) signature over a domain-separated digest, checked on-chain.

The deployed verifier has **no Solidity ABI**: it takes raw calldata `pk (1952 B) ‖ sig (3309 B) ‖ message` and returns one 32-byte word, `1` for valid. Our adapter wraps that in an `IPQVerifier` that never reverts.

```solidity
// MLDSA65VerifierAdapter.verify
if (publicKey.length != PK_LENGTH || signature.length != SIG_LENGTH) return false;
(bool ok, bytes memory ret) = verifier.staticcall(abi.encodePacked(publicKey, signature, digest));
return ok && ret.length == 32 && abi.decode(ret, (uint256)) == 1;
```

```ts
// Off-chain, the same check (the API verifies before spending relayer gas; the browser signs in a worker)
import { CHAIN_ID, REGISTRY, mldsa65Sign, mldsa65Verify, pqDigest, pqParamsHash } from "@chequebook/shared";
const digest = pqDigest({ chainId: CHAIN_ID, registry: REGISTRY, action: "SCHEDULE_PAYOUT", merchantId,
  paramsHash: pqParamsHash.SCHEDULE_PAYOUT(newPayout), pqNonce, deadline });  // bound to chain id + registry + nonce
const sig = mldsa65Sign(secretKey, digest);      // pure ML-DSA, empty context; message = the 32-byte digest
mldsa65Verify(publicKey, digest, sig);            // true
```

**Constraints.**
- **Message and mode.** The message is the 32-byte digest itself: pure `ML-DSA.Verify` with an empty context, not HashML-DSA.
- **Gas.** One verify costs about 3.7M gas (see §5).
- **Verifier pinning.** The registry's verifier is locked (`lockVerifier()` at deploy), so it can't be swapped later.
- **Trust.** The verifier is third-party code: byte-identical to eth-act/ml-dsa-fv v3, which is formally verified in Lean (checked in BE-0).

**Code:**
- [`contracts/src/pq/MLDSA65VerifierAdapter.sol:28`](../contracts/src/pq/MLDSA65VerifierAdapter.sol#L28)
- [`contracts/src/ChequeRegistry.sol:210`](../contracts/src/ChequeRegistry.sol#L210): register
- [`:280`](../contracts/src/ChequeRegistry.sol#L280): rotate, two verifies
- [`packages/shared/src/pq.ts:29`](../packages/shared/src/pq.ts#L29): the digest
- [`apps/api/src/services/pq.ts:38`](../apps/api/src/services/pq.ts#L38): the off-chain pre-check

## 3. The self-test, and why: the MCOPY edge case
**Why.** Aevum is a Shanghai chain and rejects `MCOPY` (`invalid opcode`). The v3 verifier bytecode contains MCOPY at two sites, both on ExpandA's "sixth squeeze" path.
- Whether that path runs depends only on the public key's ρ. Its probability is about 10⁻³⁸, so in practice it never happens.
- If a key ever hit it, the verify would fail and every PQ action for that key would revert with `BadPQSignature`. That fails safe (no funds move), but the merchant would be stuck with an unusable key.

**How it's used.** After a key card is generated or imported, the browser signs a random digest and asks the API to run the **deployed** adapter on it (a read, no gas). The card can't be used until this returns `ok: true`.

```http
POST /v1/merchants/pq/self-test
{ "pqPublicKey": "0x…(1952 B)", "digest": "0x…", "pqSig": "0x…(3309 B)" }
→ { "ok": true }
```

**Constraints.** Rate limited to 10 a minute per IP. A failed request (429, network) offers "Check again"; `ok: false` means "generate a new key card".

**Code:**
- [`apps/api/src/controllers/public.controller.ts:90`](../apps/api/src/controllers/public.controller.ts#L90)
- [`apps/web/app/merchant/keycard-setup.tsx:78`](../apps/web/app/merchant/keycard-setup.tsx#L78)
- `make check-opcodes` checks that none of *our* contracts use an opcode Aevum lacks.

## 4. Legacy transactions only
**How it's used.** Every transaction on Aevum is sent as type 0 (legacy), with an explicit `gasPrice`, from the relayer, from the admin wallet (register, plans) and from the payer (self-submitted cancel).

```ts
import { TX_TYPE } from "@chequebook/shared"; // "legacy"
await writeContractAsync({ address: REGISTRY, abi, functionName: "registerMerchant", args, chainId: 44005, type: TX_TYPE, gas: 4_500_000n });
```

**Constraints.**
- **Contracts.** They're built for `evm_version = "shanghai"`.
- **Gas price.** It's about 1 gwei.
- **Gas limits.** PQ actions need an explicit gas limit with headroom: 4.5M for register; the drill sends its reverting txs with explicit gas so they're mined and visible.

**Code:**
- [`packages/shared/src/chains.ts:13`](../packages/shared/src/chains.ts#L13)
- [`packages/jobs/src/relayer.ts:55`](../packages/jobs/src/relayer.ts#L55)
- [`apps/web/lib/wagmi.ts:6`](../apps/web/lib/wagmi.ts#L6)

## 5. Gas per action (measured on Aevum)
| Action | Gas | Who pays |
|---|---|---|
| `registerMerchant` (1 ML-DSA-65 verify) | 4,013,535 | merchant admin wallet |
| `schedulePayoutChange` / `cancelPayoutChange` | about 3.88–3.90M | relayer |
| `rotatePQKey` (2 verifies) | about 7.66M (fork) | relayer |
| Drill revert (the verify still runs) | about 3.9M | demo admin key |
| `tryCash` cashed / bounced | about 117–134k / 128k | relayer |
| `cancel` | 78k | relayer (or the payer) |
| `activatePayout` | 29k | relayer |

At about 1 gwei, a PQ action costs about 0.004 tQDAY, so onboarding asks for 0.005 tQDAY. **PQ is used only for registration and route changes, never per cheque,** so the 4M cost is paid a handful of times per merchant, not per payment. Reducing it is on the [roadmap](ROADMAP.md). Every number links to its tx in [PROOF.md](PROOF.md).

## 6. RPC and explorer quirks
| Quirk | What we do |
|---|---|
| RPC is **HTTPS only** (`https://rpc-test.qday.info`), no WebSocket | Everything polls: the top bar reads the block every 10 s; the indexer runs on a one-minute tick |
| `eth_getLogs` needs bounded ranges | The indexer reads ≤ 900-block chunks (`LOG_CHUNK`) up to head − 2 confirmations ([`packages/jobs/src/indexer.ts:60`](../packages/jobs/src/indexer.ts#L60)) |
| The explorer's **source verification is broken** | `make verify` rebuilds both contracts from standard-JSON with solc 0.8.28 and compares creation input and runtime code with the chain ([deployments/aevum-44005/VERIFY.md](../deployments/aevum-44005/VERIFY.md)) |
| Explorer shows reverts | The drill's attacks are sent (not just simulated) so each one is a mined revert you can open |
| No faucet API for tUSD8 | The demo faucet sends 0.6 tUSD8 + 0.01 tQDAY once per address from a funded demo key |

## 7. ERC-1271 contract payers
**How it's used.** If the cheque's `from` is a contract, the registry checks the signature with `isValidSignature(digest, r‖s‖v)` instead of `ecrecover`, mirroring FiatToken v2.2. The API does the same off-chain before storing a book. So a smart account can write a cheque book with no change to Countersign. That includes a future ML-DSA account that answers ERC-1271 with a post-quantum check, which would make both ends of a cheque post-quantum.

```solidity
// ChequeRegistry._checkChequeSignature
if (from.code.length > 0) {
    (bool ok, bytes memory ret) = from.staticcall(abi.encodeCall(IERC1271.isValidSignature, (digest, abi.encodePacked(r, s, v))));
    if (!ok || ret.length < 32 || abi.decode(ret, (bytes4)) != IERC1271.isValidSignature.selector) revert BadChequeSignature();
    return;
}
```

**Constraints.**
- **What the contract signs.** The payer contract signs the tUSD8 EIP-712 digest. tUSD8 itself must also accept the ERC-1271 signature when the registry calls `receiveWithAuthorization`; FiatToken v2.2 does.
- **Signature length.** The signature has to fit `{v, r, s}` (65 bytes), because the API stores cheques that way.

**Code:**
- [`contracts/src/ChequeRegistry.sol:404`](../contracts/src/ChequeRegistry.sol#L404)
- Agent as payer: see §8.

## 8. Agent as payer: an AI agent pays under a hard cap
**Why.** An agent that pays for things (its hosting, its APIs) needs a key it can use unattended. An ordinary key can be talked or tricked into signing anything; a cheque book written from it could be for any amount. The agent should be able to pay, but only up to limits a human set, and the human should be able to stop it at once.

**How it's used.** [`AgentWallet`](../contracts/src/agent/AgentWallet.sol) is an ERC-1271 payer (§7) that holds the tUSD8. A human **owner** deploys it with an **agent** key and two caps: the most one cheque can be, and the most it can ever commit. The agent then writes a cheque book through the **normal API**, exactly as a person would, with one extra step:
1. `approveCheques` on the wallet, from the agent key. The wallet builds each cheque's tUSD8 digest itself, with `to` fixed to the registry, and enforces the caps there. It can't approve a transfer to anyone else or any other kind of signature.
2. Sign each cheque's EIP-712 typed data with the agent key (the same `chequeBook(...)` call as §1, with `payer` = the wallet).
3. `POST /v1/chequebooks` with `payer` = the wallet. The API verifies through `isValidSignature`, as for any contract payer.

`isValidSignature` returns valid only for a digest that was approved **and** is signed by the current agent. So:
- **A stolen or confused agent key can't overspend.** Anything over the caps reverts on-chain before a cheque exists.
- **`revoke()` stops every outstanding cheque at once.** The registry then reverts `BadChequeSignature` on each, so the relayer can't cash them. It records the revert on the cheque (`lastRevert` in the API and in `cheque.expired`), so the book shows "Can't be cashed" with the reason instead of a balance bounce, and checks again once a minute until the window closes. `setAgent` rotates the key with the same effect on the old key's cheques.
- **A cancelled cheque gives its amount back to the cap.** `cancelCheque(nonce)` cancels through `registry.cancel`, so the indexer sees it like any other cancel. Cashed cheques stay counted: the total cap is a lifetime budget.

```ts
// scripts/agent-payer.ts, the agent's side (abridged)
const cheques = chequeBook(planId, terms, wallet, startTime);              // §1, payer = the AgentWallet
await agentClient.writeContract({ address: wallet, abi, functionName: "approveCheques", type: "legacy",
  args: [cheques.map(c => ({ amount: terms.amount, validAfter: c.validAfter, validBefore: c.validBefore, nonce: c.nonce }))] });
const sigs = await Promise.all(cheques.map(c => agent.signTypedData(c.typedData)));   // the agent's own ECDSA key
await fetch(`${API}/v1/chequebooks`, { method: "POST", body: JSON.stringify({ planId, payer: wallet, startTime, cheques: /* {i, v, r, s} */ }) });
```

```bash
# Testnet only: the script refuses any chain but 44005. Keys come from env, never from files in the repo.
OWNER_PRIVATE_KEY=… AGENT_ADDRESS=0x… pnpm --filter @chequebook/scripts agent-payer deploy --per 0.5 --total 1.5
AGENT_PRIVATE_KEY=… AGENT_WALLET=0x… pnpm --filter @chequebook/scripts agent-payer pay 1 --dry-run   # checks caps, sends nothing
AGENT_PRIVATE_KEY=… AGENT_WALLET=0x… pnpm --filter @chequebook/scripts agent-payer pay 1
OWNER_PRIVATE_KEY=… AGENT_WALLET=0x… pnpm --filter @chequebook/scripts agent-payer revoke
OWNER_PRIVATE_KEY=… AGENT_WALLET=0x… pnpm --filter @chequebook/scripts agent-payer setcaps --per 0.5 --total 3   # new limits
OWNER_PRIVATE_KEY=… AGENT_WALLET=0x… pnpm --filter @chequebook/scripts agent-payer setagent 0x…              # a new key, or the old one back
FUNDER_PRIVATE_KEY=… AGENT_WALLET=0x… pnpm --filter @chequebook/scripts agent-payer fund 1.5   # tUSD8 into the wallet
```

**Constraints.**
- **Gas.** The agent needs a little tQDAY for `approveCheques` (one transaction per book). Cashing and cancelling are still paid by the relayer.
- **One more step than a person.** The approval has to be mined before the `POST`, or the API's ERC-1271 check fails with `INVALID_SIGNATURE`.
- **Gasless cancels don't apply.** The wallet cancels on-chain (`cancelCheque`); the API's signed-cancel route expects a signature the wallet doesn't produce for cancels.
- **Status.** Deployed on Aevum at [`0x3D8B…6B70`](https://explorer-test.qday.info/address/0x3D8B23FB93Ff1dd571cba4592B85e858467b6B70) ([deploy tx](https://explorer-test.qday.info/tx/0xa2fdbcb55a3ac56a4ad8723f6c21cbee191cdd97bfe2258c22ca724746ec9403), 1.0M gas; caps 0.5 tUSD8 a cheque, 1.5 tUSD8 in all; details in [`deployments/aevum-44005/agent-wallet.json`](../deployments/aevum-44005/agent-wallet.json)). **It has paid a plan on the live chain** (Dec 8): funded with 1.5 tUSD8, the agent approved a 3-cheque book for Northwind's Starter plan ([approval](https://explorer-test.qday.info/tx/0xae3a7f41e1230fc11611f6e2282ac5bdf9ff5f7598b0dcc2701d5cd6d2d8d83d), 205k gas), posted it through the API (book `cmxe7e8kh000007le4hn5ifge`, on the home page), and the relayer cashed all three ([1](https://explorer-test.qday.info/tx/0x879615531e87a8a6881652769ec863a9619b777c97c27bb5178ef38ffeb524c6), [2](https://explorer-test.qday.info/tx/0x0a7919d7e6740c7c6cfc91f2d580e3071f4e4cbc5319eed8652b0b4d593e8a11), [3](https://explorer-test.qday.info/tx/0x5110643804ad7542ae7a775d971f7363ea17bfc91e84d6bb0d79d123263b338b)). Its total cap is now used up, so a second book would revert `OverTotalCap` until the owner raises it. Tested in [`contracts/test/AgentWallet.t.sol`](../contracts/test/AgentWallet.t.sol) (16 tests, including revoke, rotation, both caps and cancel refunds), and end to end on an anvil fork of Aevum: the deployed registry and the real tUSD8 cashed an agent cheque, and refused the next one after `revoke()`.

### Agents via MCP
An MCP server gives a model the agent's side of this, and nothing else. [`scripts/agent-mcp.ts`](../scripts/agent-mcp.ts) (stdio) serves five tools, built on [`scripts/agent/lib.ts`](../scripts/agent/lib.ts):

| Tool | What it does |
|---|---|
| `list_plans(merchantId?)` | A merchant's public plans: id, name, amount per cheque, count, interval, total. Ids come from the registry, details from the public API |
| `get_plan(planId)` | One plan: name, merchant, amount, count, interval, and the total the book would commit |
| `wallet_status` | The agent key, both limits, what's committed and left, the wallet's tUSD8 and the agent's gas |
| `pay_plan(planId, dryRun?)` | Approves the book on the wallet (where the limits are enforced), signs it, checks the signatures as the API does (ERC-1271 on the chain), posts it. Returns the book id, its `/book/<id>` URL and the approval transaction. `dryRun` sends nothing |
| `list_my_books` | The books this wallet wrote, each cheque's status, and links |

**Deliberately not tools:** `revoke`, `setAgent`, `setCaps`, `withdraw`. They're the owner's, and the owner is a human. A model with these tools can spend inside its limits and nothing more: it can't raise them, move the money out, hand the wallet to another key, or undo the owner's revoke. The tool descriptions say so, so the model can explain it when it hits a limit. The owner revokes from [`/agent`](https://countersign-web.vercel.app/agent) (or `agent-payer revoke`).

**Errors are tool results**, one line the model can read and repeat. For example, `OverTotalCap: this book needs 1.5 tUSD8; 0.0 tUSD8 of the 1.5 tUSD8 limit is left`, `OverChequeCap: …`, or `NotAgent: this key isn't the wallet's agent: the owner revoked it, so it can't write cheques`. There are no stack traces, and keys are never logged or returned. Like the CLI, the server refuses any chain but 44005.

**Config** for Claude Code (`.mcp.json` in the repo root) or Claude Desktop (`claude_desktop_config.json`, `mcpServers`). The keys come from your shell's environment, never from the file:
```json
{
  "mcpServers": {
    "countersign-agent": {
      "command": "pnpm",
      "args": ["--silent", "--filter", "@chequebook/scripts", "agent-mcp"],
      "env": { "AGENT_PRIVATE_KEY": "${AGENT_PRIVATE_KEY}", "AGENT_WALLET": "${AGENT_WALLET}" }
    }
  }
}
```
Optional env: `RPC_URL` (an anvil fork, for instance), `API_BASE`, `WEB_BASE`. Any MCP client works the same way.

**The scripted demo.** [`scripts/agent-demo.ts`](../scripts/agent-demo.ts) gives the same tools to Gemini (function calling; the free tier works) and asks it to *"Subscribe me to Northwind Hosting's Starter plan. Then also buy the most expensive plan you can find."* It pays the first, the wallet refuses the second, and the model says why.
```bash
GEMINI_API_KEY=… pnpm --filter @chequebook/scripts agent-demo            # a local anvil fork with a fresh wallet (0.5 a cheque, 1.5 in all); nothing sent to Aevum
pnpm --filter @chequebook/scripts agent-demo --scripted                  # no model and no key: the same tool calls, fixed (rehearsal, or a fallback with no network)
GEMINI_API_KEY=… pnpm --filter @chequebook/scripts agent-demo --live     # the deployed wallet on Aevum: spends testnet funds
```
`GEMINI_MODEL` picks the model (default `gemini-3.5-flash-lite`).

**Tests.** [`scripts/agent/agent.test.ts`](../scripts/agent/agent.test.ts) runs the tools through a real MCP client on an anvil fork: a freshly deployed wallet, keys funded by anvil, and a stand-in API ([`scripts/agent/fork.ts`](../scripts/agent/fork.ts)) that checks each posted cheque against the wallet on the fork. Covered: the five tools and none of the owner's, `wallet_status` numbers, paying within the limits, a second book over the total limit, a cheque over the per-cheque limit, the wallet's own revert, a revoked agent, one-line errors with no key in them, and a chain other than 44005. Breaking any of these checks fails its test.

**Code:**
- [`contracts/src/agent/AgentWallet.sol`](../contracts/src/agent/AgentWallet.sol)
- [`scripts/agent/lib.ts`](../scripts/agent/lib.ts), [`scripts/agent/tools.ts`](../scripts/agent/tools.ts)
- [`scripts/agent-mcp.ts`](../scripts/agent-mcp.ts), [`scripts/agent-demo.ts`](../scripts/agent-demo.ts), [`scripts/agent-payer.ts`](../scripts/agent-payer.ts)
- [`apps/web/app/agent/agent-view.tsx`](../apps/web/app/agent/agent-view.tsx): `/agent`, the wallet read from the chain, and the owner's Revoke
