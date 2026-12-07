# ChequeRow

One row per cheque on `/book/[id]`: mini cheque, amount, date or countdown, a detail line, the status chip, and the row's action.

## Detail lines (from the spec)
| Status | Detail | Action |
|---|---|---|
| UPCOMING | "Can be cashed from {dueAt}" | Cancel |
| CASHING | "Transaction sent" | |
| CASHED | TxLink to `cashTxUrl` | Receipt |
| BOUNCED | "Not enough tUSD8 at {time}. Retry at {nextAttemptAt}. Attempt {attempts}." + `lastBounceTxUrl` | Cancel |
| CANCEL_REQUESTED | "We're submitting your cancel" | |
| CANCELLED | TxLink to `cancelTxUrl` | |
| EXPIRED | "Its window ended without enough funds" | |

## Rules
- Cancel signs a `CancelAuthorization`, then POSTs; while signing, the button goes busy ("Signing…"). Under it, once per page: "Free: we submit it for you."
- Countdown for anything under an hour; otherwise local date and time.
- Mobile: the chip and action wrap under the main column; the mini cheque stays.
