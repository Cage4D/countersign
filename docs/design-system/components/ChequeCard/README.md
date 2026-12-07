# ChequeCard

The centrepiece: a glossy black landscape cheque, lit from the left, with a mono MICR line along the bottom.

## Anatomy
- **Head:** `No. i/N` and the date (`validAfter`, local time).
- **Fine print:** "Can only be cashed by the Chequebook registry, into the sealed payout".
- **Payee line:** "Pay to Northwind Hosting" over a hairline, like a handwritten line.
- **Amount:** `mono-amount` with the unit in label size; "valid until" (`validBefore`) on the right.
- **MICR line:** `⑆44005⑆ <registry short> ⑈<nonce short>⑈` in `mono-micr`, under a dashed rule. Real values only.

## Variants
| Variant | Class | Use |
|---|---|---|
| Full | `cb-cheque cb-gloss` | Plan link preview, signing, receipt. 440px max, aspect 2.2:1, fills width on mobile. |
| Mini | `+ cb-cheque--mini` | Book rows and the signing strip. |
| Ghost | `cb-cheque cb-cheque--ghost` | Not signed yet: outline only, no gloss. |
| Void | `+ is-void` | Cancelled: fine diagonal hatch over the gloss. |

## Rules
- Previews come from `chequeBook(planId, plan, payer, startTime)` in shared; never compute dates in the component.
- The ghost becomes glossy only when the signature resolves, through the dust materialize (see DustMaterialize).
- `aria-label` reads the whole cheque in one sentence.
