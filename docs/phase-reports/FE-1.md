# Phase Report: FE-1 Payer flow

**Result:** built and checked against the live API. Tagged `fe-phase-1`. Writing a real book still needs a browser wallet (yours), and cashing needs the ticks resumed (`make cron-resume`).

| Exit criterion | Status |
|---|---|
| `/p/[planId]` shows the merchant, badges, schedule; writing signs N cheques and POSTs the book | ✅ built; ⏳ with a real wallet |
| Dust plays only on a real signature; reduced motion = 200 ms fade | ✅ the writer waits for each signature before flipping the cheque to signed |
| `/book/[id]` polls (4 s while live, 30 s after) and shows every status | ✅ |
| Gasless cancel, one cheque or all remaining ("Signing i of k") | ✅ built; ⏳ with a wallet |
| Receipt links from cashed rows | ✅ log index read from the tx receipt; checked on a real cashed cheque (tx `0xdb8d…a6a1` → log 3 → `ChequeCashed` receipt) |
| `/r/[txHash]/[logIndex]` public, printable | ✅ |
| `/books` for the connected payer | ✅ (API returns 4 books for the Dec 1 test payer) |

## Built
| Path | What |
|---|---|
| `app/p/[planId]/` | Plan page: route-change notice first, merchant header with seal/domain badges, plan summary, schedule, start-time picker, demo faucet, "Write N cheques" (resumable after a wallet rejection; signatures kept), BOOK_EXISTS links to the existing book |
| `lib/write-cheques.ts` | Sequential signing, one cheque at a time; the book is POSTed only once all are signed |
| `app/book/[id]/` | Progress, countdown to the next cheque, rows with receipt links, per-cheque and bulk cancel, LOW_BALANCE banner (`?warn=low`), demo "Cash due cheques now" (429 ignored) |
| `lib/cancel.ts` | `CancelAuthorization` via `signTypedData`, POSTed to the API (free for the payer) |
| `app/r/[txHash]/[logIndex]/` | ReceiptCard, validated params, friendly not-yet-indexed copy |
| `app/books/` | The connected wallet's books, newest first, "k of n cashed" |
| `lib/chain.ts`, `lib/wallet.ts`, `lib/sig.ts`, `lib/use-now.ts` | RPC client + receipt log lookup, wallet state, v/r/s split, a shared clock |

## Changes from the spec
- None new. Only the wallet holder can cancel; other connected wallets see why instead of a button.

## Open
- Ticks are still paused (indexer far behind), so a new book won't cash until `make cron-resume`.
