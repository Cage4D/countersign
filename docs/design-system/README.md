# Chequebook Design System

Chequebook lets a customer pay a merchant on a schedule by signing a book of dated cheques up front. There's no allowance and no deposit, and any future cheque can be cancelled for free. The merchant's payout route is sealed with an ML-DSA-65 post-quantum key, so even a stolen everyday wallet key can't redirect a single cheque. Built for the QDay Aevum testnet (chain 44005).

This system is **YamSafe, extended**. It keeps YamSafe's pure black canvas, light Manrope headlines, Geist Mono numbers, pill controls and blueprint grid. It adds one new material, **glossy black lit from the left**, taken from the reference's prompt pills, and one signature moment: **the ink setting as dust** when a cheque is signed. Colour stays almost absent: white is the brand, seal blue marks only what the post-quantum key protects, and status colours appear only on icons.

## Voice and content
Plain words, one line per step, written for someone who has never used a dApp.

| Do | Don't |
|---|---|
| Write 3 cheques | Sign EIP-712 transferWithAuthorization payloads |
| Signing is free. Nothing leaves your wallet until each date. | Gasless meta-transaction signature |
| Bounced, retrying | Transfer failed |
| Free: we submit it for you. | Relayer-submitted cancellation |
| Payout route protected by a post-quantum signature | Quantum-proof |
| Payout unchanged. The stolen key couldn't redirect a single cheque. | Attack mitigated successfully! |

Sentence case, verbs on buttons, no exclamation marks, no "simply". **Never "quantum-proof".** The honest-limits note goes in the footer: *"Customer cheque signatures are ECDSA (tUSD8 requires it). What's post-quantum is where the merchant's future income goes."*

## Colour roles
- `canvas` (black) is the only page colour; `surface-2` is for inputs and dialogs.
- `ink` for text and anything on gloss. `ink-2` for supporting copy on flat black. `ink-3` for blueprint coordinates only. **On gloss, muted text is `gloss-ink-2`**, because `ink-2` only just reaches 4.5:1 at the lit end.
- **Gloss:** `linear-gradient(100deg, gloss-hi 0%, gloss-mid 55%, gloss-lo 100%)` plus the `gloss-edge` shadow (a top highlight and a faint rim). It's used on cheques, status chips, step pills, the notice bar, the primary button and the key card, and nowhere else. Panels, the top bar and the page stay flat.
- **Seal blue** (`seal`, `seal-text`, `seal-line`, `seal-bg`) means "protected by the merchant's post-quantum key": the SealBadge, the shield on the key card, the payout-change notice, the typing caret and every focus ring. It's never a button fill, never a link, never a status.
- **Attack red** (`attack`, `attack-text`, `attack-hi`/`-lo`) is the attacker's side of the drill. `danger` (same value) is for API errors.
- `nw-*` tokens belong to the Northwind Hosting demo site only.

## Status mapping (API `status` → StatusChip)
| Status | Icon | Icon colour | Copy |
|---|---|---|---|
| `UPCOMING` | clock | `status-pending` | Upcoming |
| `CASHING` | spinner | `status-pending` | Cashing… |
| `CASHED` | circle-check | `status-cashed` | Cashed |
| `BOUNCED` | rotate-clockwise | `status-bounced` | Bounced, retrying |
| `CANCEL_REQUESTED` | spinner | `status-pending` | Cancelling… |
| `CANCELLED` | circle-x | `status-closed` | Cancelled |
| `EXPIRED` | hourglass-empty | `status-closed` | Expired |

Colour sits on the icon only; the chip body is gloss and the text is white, dimmed for closed states. A bounced cheque is alive: it isn't a failure until its window ends.

## Type
- **Display:** Manrope 300 with tight tracking (`display-xl` −0.03em, `display-l` −0.025em). `heading` is 400.
- **Text:** Manrope 400 (`body`, `body-s`); `label` is 500 for buttons and chips.
- **Mono (Geist Mono):** every number that matters. `mono-amount` for money (tabular, two decimals, the unit in label size beside it), `mono-data` for addresses, hashes, nonces and fingerprints, `mono-micr` for the cheque's MICR line, `mono-coord` for blueprint coordinates.

## Blueprint coordinates
Small uppercase mono in `ink-3`, sitting on a box edge, never floating: `CHEQUE 1 DUE IN`, `BLOCK 4 812 334 · LOG 3`. They always show real data.

## Spacing and layout
- A 4px base. `space-12` (48px) is the pitch of the blueprint grid (`cb-grid`), which sits behind every page (as in YamSafe) but never behind dense text such as the receipt's facts.
- Payer pages are mobile-first: one column with 16px gutters, and the cheque fills the width at a 2.2:1 aspect.
- The merchant console and `/demo` are desktop-first, with 64px gutters. `/demo` is a split screen: payer flow on the left, Northwind on the right, the StepTracker in its own column.

## Shape and depth
- **Pills** (`radius-pill`) for everything you tap or read as a state: buttons, chips, badges, steps and inputs.
- **Cheques and the key card** use `radius-cheque` (16px). Notices, drill rows and dialogs use `radius-panel` (20px). Blueprint boxes and the top bar are sharp.
- **Depth is gloss, not shadow.** The only drop shadow is `lift`, for dialogs and the cheque being signed.

## Motion
| Use | Duration | Curve |
|---|---|---|
| Press | 90ms | ease-out, scale .97 |
| Hover, chip swap | 180ms | ease-out |
| Step tracker reflow | 600ms | `cubic-bezier(.34,1.3,.64,1)` (slight overshoot) |
| **Dust materialize** | 900ms sweep + 650ms grain fade | ease-out cubic |
| Northwind log row | 400ms | `steps(4)` (terminal) |

- **Signature moment, DustMaterialize:** when `signTypedData` resolves, the ghost cheque becomes glossy in a left-to-right sweep while white dust sheds from the edge and drifts left. It plays only on a real signature. Parameters are in its README.
- **Caret:** a 2px seal-blue blinking caret after live labels ("Signing cheque 2 of 3").
- **StepTracker:** pills reflow in depth like the reference's 0:05–0:08 move.
- Nothing else animates on its own. No fade-up sections.
- **Reduced motion:** the dust becomes a 200ms fade, steps lose their transforms and blur, the caret stops blinking, and spinners slow down.

## Iconography
Tabler outline icons (`@tabler/icons-react`), 16–20px, `currentColor`. The core set: `notebook` (brand), `shield-check` (seal), `shield-x` (blocked attack), `key` (stolen key), `clock`, `circle-check`, `rotate-clockwise`, `circle-x`, `hourglass-empty`, `copy`, `external-link`, `coins`, `rosette-discount-check` (domain). Icons never carry meaning alone: there's always text beside them.

## Imagery
There are no photos or illustrations. The cheque is the image. The key card's dot lattice is generated from `pqKeyHash` (bits → dots on a 10px pitch, fading from the lit edge), so every key has its own face.

## Accessibility
- WCAG AA is checked in code. The ratios are in each token's usage note; the worst case, muted text at the lit end of the gloss, is 5.7:1 with `gloss-ink-2`.
- Focus is always visible: a 2px black gap and then a 2px seal-blue ring.
- Status regions use `aria-live="polite"`. Errors use `role="alert"`. Cheques carry a one-sentence `aria-label`.
- Colour is never the only signal: chips have icons and words, and steps have icons.

## Hard rules
1. One glossy primary button per screen.
2. Seal blue only on what the PQ key protects, plus the caret and focus. Never on buttons or links.
3. Status colour lives on icons only.
4. Never fake trust: no domain badge unless `domainVerified`, no "0 held" unless the read succeeded, and `BadPQSignature` is always the error name.
5. Amounts are base-unit strings from the API, shown with `amountDisplay` in mono. tUSD8 has 6 decimals.
6. Addresses come back lowercase: display them checksummed, shortened, with copy.
7. The secret key never reaches the UI layer. The KeyCard shows public data only.
8. Northwind must look like a different company: `nw-*` tokens only, with no gloss and no Manrope.
