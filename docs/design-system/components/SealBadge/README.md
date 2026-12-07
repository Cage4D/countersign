# SealBadge

The seal-blue pill that says the merchant's payout route is locked by an ML-DSA-65 key, with the key's fingerprint on the right.

## Rules
- The only blue pill in the product. Blue means "protected by the post-quantum key" and nothing else.
- Links to `sealTxUrl`. Tooltip on hover and focus, from `routeDelay`: "2 min" in demo mode, "24 h" otherwise.
- Fingerprint = `pqKeyHash` shortened 4 … 4. The same fingerprint appears on the KeyCard and every PQ confirm screen, so people can match them.
- Copy: never "quantum-proof". Say "payout route protected by a post-quantum signature".
