# NoticeBanner

A glossy bar for customer notices; a pending payout change carries the seal-blue shield because it is a legitimate, PQ-signed change.

## Variants
| Variant | Icon | Use |
|---|---|---|
| Seal (default) | shield-check in seal blue | `merchant.pendingChange` set. Copy from the spec; action "Cancel my remaining cheques" signs one cancel per remaining cheque with a "Signing i of k" counter. |
| Warn (`cb-notice--warn`) | coins in amber | `warnings: ["LOW_BALANCE"]`. Non-blocking, no action. |

## Rules
- Shows above everything else on `/p/[planId]` and `/book/[id]`, but never blocks writing.
- The new payout address is mono and checksummed; the time is local.
- The seal variant is reassurance plus choice, not alarm: no red, no amber.
