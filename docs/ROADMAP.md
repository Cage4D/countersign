# Business model and roadmap

## The problem we're selling against
1. **Renewals fail quietly.** Stablecoins are push-only, so a customer who forgets to pay looks the same as a customer who cancelled. Today's fixes ask for an open allowance (risky) or for money to sit in a contract (custody).
2. **The payout address is the most valuable thing to attack.** Once a business has recurring income, "we've changed our bank details" is the attack that redirects all of it at once.
   - **Today** this is phishing and stolen keys. That threat is real and near-term, and it's the main reason the payout route is sealed and delayed.
   - **Later**, a quantum computer could derive the private key of any ECDSA address that has already signed on-chain. *When* that becomes practical is genuinely uncertain: estimates range from about a decade to never, and we don't claim to know. What we can say is that a route sealed with ML-DSA-65 doesn't depend on that answer, and that income committed a year ahead is exactly the kind of long-horizon asset that should not.

## Who pays
- **Buyers:** small SaaS and hosting businesses, landlords and service businesses billing monthly in stablecoins.
- **Pricing** (proposed, not live):
  - about **0.5% per cashed cheque**, or
  - a **flat monthly fee per active cheque book**
  - Customers pay nothing: signing is free and the relayer pays the gas to cash and cancel.
- **Why they'd pay:**
  - fewer failed renewals without asking customers for an allowance
  - a payout route that a stolen everyday key can't redirect
  - signed webhooks for their own systems
- **Market size:** unknown. We haven't sized it and won't make up a number.

## The first 100 users
1. **Indie SaaS founders already billing in USDC.** A plan link and a webhook replace an invoice and a reminder email.
2. **Aevum builders** who want recurring billing in their own apps: plan links plus webhooks, with the payout sealed by the same ML-DSA-65 verifier they already use.
3. Reached through the QDay builder community, DoraHacks, and a "pay me with a cheque book" link that every merchant shares with their customers.

## Roadmap
In order. Each item says what changes and why it's next.

| # | Item | What changes | Status |
|---|---|---|---|
| 1 | **Production route delay: 24 h** | The demo uses 120 s so the judge path fits in a minute. A real deployment sets `ROUTE_DELAY` to 24 h, giving customers a full day to see a payout-change notice and cancel. It's a constructor parameter, so this is a new deploy, not new code | Ready |
| 2 | **Mainnet** | Deploy the registry and adapter on QDay mainnet against a real stablecoin with EIP-3009 (USDC-style). Re-run `make verify`, `make check-opcodes`, the self-test flow and the fork tests against mainnet bytecode first. Needs an audit and a funded relayer | After the testnet pilot |
| 3 | **QDay native ML-DSA accounts (2027 on QDay's roadmap)** | When accounts can be ML-DSA natively, the seal moves from an app-level check (our registry calling a verifier) to the business's own account: the payout route is guarded by the account itself. Payers on such accounts already work today through ERC-1271 ([INTEGRATION.md §7](INTEGRATION.md#7-erc-1271-contract-payers)), which makes both ends post-quantum | Depends on QDay |
| 4 | **Split routes** | Up to 3 payout addresses per merchant with fixed shares (for example, revenue and tax). Each change to the split is PQ-sealed and delayed like a payout change today | Could-have in the spec |
| 5 | **Email reminders** | Optional, opt-in reminders to the payer before a cheque date ("top up before Friday or cheque 2 will bounce") and on bounces. Off-chain only | Could-have in the spec |
| 6 | **Gas reduction for PQ actions** | Today one ML-DSA-65 verify costs about 3.7M gas, so a PQ action is about 4M. Options: a cheaper verifier as one ships on Aevum, a precompile if QDay adds one, or batching several route actions under one signature | Research |

### What we're not planning
Custody, allowances, and charging the payer. These are the things Countersign exists to avoid.
