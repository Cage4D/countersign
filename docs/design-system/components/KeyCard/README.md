# KeyCard

The merchant's ML-DSA-65 key as a glossy bank-card shape whose dot lattice is drawn from `pqKeyHash`, so each key has a recognisable face.

## Anatomy
Seal shield (top left) · "ML-DSA-65 · 1952 B public key" · fingerprint (`pqKeyHash` in 4-char groups, first 8 … last 6) · label (business name) · "Encrypted · this browser".

## Lattice
Hash bits → a dot grid at a 10px pitch: a 1-bit is a brighter, larger dot. The pattern fades from the lit left edge to the right, following the gloss. Deterministic: same hash, same face, on every device.

## Rules
- The card shows only public data. The secret key never touches this component.
- Wherever a PQ action is confirmed (payout change, cancel change, rotate), show the KeyCard or its fingerprint so the user can compare.
- Rotation shows old and new cards side by side, both signing.
- Mismatch (`INVALID_PQ_SIGNATURE`): show the stored card's fingerprint next to the merchant's on-chain `pqKeyHash` with an ErrorCallout.
