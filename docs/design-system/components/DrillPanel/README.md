# DrillPanel

The `/drill` page body: stolen ECDSA key (red) against the ML-DSA-65 key card (seal blue), then each attack as a red-tinted glossy row, then the verdict.

## Flow
1. Two columns explain the setup. The primary button "Redirect payouts to attacker" sits under them.
2. On click, rows appear one at a time in the pending style ("Forging signature…", "Replaying old signature…") with spinners (the call takes 10–25 s).
3. Each result row turns red-tinted: name, "Mined ✓ · Reverted: `BadPQSignature`", gas (~3.9M: "the verifier really ran"), tx link; the replay row links "replay of <tx>".
4. Verdict on `payoutUnchanged`: big green check, "Payout unchanged.", and "Now change it the right way" (primary) to `/merchant/payout` or the next `/demo` step.

## Rules
- The error name is always `BadPQSignature` (the product spec's `PQSealRequired` is superseded).
- 429: neutral ErrorCallout "The drill is cooling down, try again in a few seconds."
- Red means attacker, never failure of the product: the attack rows are red because they are the attacker's transactions.
- Mobile: columns stack, stolen first.
