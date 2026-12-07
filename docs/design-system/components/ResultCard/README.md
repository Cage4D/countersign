# ResultCard

The closing card of `/demo`: big mono counts in a hairline grid under the seal badge.

## Data
- Cashed, cancelled: from the book. Blocked attempts: from the drill response.
- "0 tUSD8 held": read `tUSD8.balanceOf(REGISTRY)` via viem. If the read fails, show "–", never a hopeful 0.
- "0 allowances" is a product fact, stated as a count.

## Rules
- Counts land with a 40ms stagger as the card enters; no number animates up (no fake counters).
