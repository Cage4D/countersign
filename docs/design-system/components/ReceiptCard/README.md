# ReceiptCard

The public `/r/[txHash]/[logIndex]` receipt: a blueprint box on the grid, with the event chip, amount and a definition list of every fact.

## Events
`ChequeCashed`, `ChequeBounced`, `ChequeCancelled` and the route events. The chip reuses StatusChip's icon and colour; route events use the SealBadge.

## Rules
- No wallet needed. Box coordinate = real block number and log index.
- Print stylesheet: drop the grid, keep black text on white (the one place the page inverts).
