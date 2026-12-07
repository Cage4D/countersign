# StatusChip

A glossy pill per cheque status; colour lives only on the icon, so the shape and words carry the meaning.

## Mapping (API `status` → chip)
| Status | Icon | Icon colour | Copy |
|---|---|---|---|
| `UPCOMING` | clock | `status-pending` (white) | Upcoming |
| `CASHING` | spinner | white | Cashing… |
| `CASHED` | circle-check | `status-cashed` | Cashed |
| `BOUNCED` | rotate-clockwise | `status-bounced` | Bounced, retrying |
| `CANCEL_REQUESTED` | spinner | white | Cancelling… |
| `CANCELLED` | circle-x | `status-closed` | Cancelled |
| `EXPIRED` | hourglass-empty | `status-closed` | Expired |

## Rules
- Never colour the chip body or text by status. Cancelled and Expired dim their text to `gloss-ink-2`.
- A BOUNCED cheque is still alive: never show it as failed. It retries until its window closes, then becomes EXPIRED.
- Wrap status regions in `aria-live="polite"` so a flip to Cashed is announced.
- Props: `status: ChequeStatus` (the shared enum).
