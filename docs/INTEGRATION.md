# How Chequebook uses Aevum

What Chequebook relies on from QDay Aevum testnet (chain 44005) and from the contracts already deployed there. For each piece: how it's used, an example, the constraints we hit, and where it lives in the code.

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
**How it's used.** If the cheque's `from` is a contract, the registry checks the signature with `isValidSignature(digest, r‖s‖v)` instead of `ecrecover`, mirroring FiatToken v2.2. The API does the same off-chain before storing a book. So a smart account can write a cheque book with no change to Chequebook. That includes a future ML-DSA account that answers ERC-1271 with a post-quantum check, which would make both ends of a cheque post-quantum.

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
