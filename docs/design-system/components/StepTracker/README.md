# StepTracker

The `/demo` judge path as a vertical stack of glossy pills in depth, after the reference's 0:05–0:08 sequence: the current step steps forward, the next ones recede and blur.

## States (`data-state`)
| State | Look |
|---|---|
| `done` | Gloss, green check, opacity .78 |
| `current` | Gloss, spinner, shifted right 24px and scaled 1.04, `aria-current="step"` |
| `next` | Flat `gloss-lo`, muted, shifted 40px |
| `later` | Flat, `ink-3`, shifted 52px, scaled .97, opacity .6, .8px blur |

## Motion
Advancing a step re-assigns states; every pill springs to its new place over 600ms (`cubic-bezier(.34,1.3,.64,1)`, slight overshoot). On a short viewport the stack scrolls so the current pill stays at a fixed line, like the reference camera move. Reduced motion: no transforms, no blur; states differ by icon and colour only.

## Steps
Open plan · Write 3 cheques · Cheque 1 cashes · Q-Day drill · Legit PQ payout change · Cancel #3 (optional).
