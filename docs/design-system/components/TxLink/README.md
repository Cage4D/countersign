# TxLink

A mono transaction hash with an underline hairline, linking to the explorer, with gas used beside it.

## Rules
- `https://explorer-test.qday.info/tx/<hash>`. Shorten as 4 … 4.
- Show gas only when it tells a story: registration (~4.0M), PQ payout change (~3.9M), drill reverts (~3.9M: "the verifier really ran").
- Before the receipt: "pending" in place of gas.
