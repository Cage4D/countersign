# Button

Pill buttons; the one primary action per screen is glossy black, lit from the left like the cheques.

## Variants
| Variant | Class | Use |
|---|---|---|
| Primary | `cb-btn cb-btn--primary` | The single main action: "Write 3 cheques", "Schedule payout change", "Redirect payouts to attacker". One per screen. |
| Outline | `cb-btn` | Secondary actions: "Get test funds", "Download key card". |
| Ghost | `cb-btn cb-btn--ghost` | Tertiary: "Resume", "Sign out". |
| Small | `+ cb-btn--sm` | Inside rows: "Cancel", "Receipt". |
| Busy | `aria-busy="true"` + `.cb-spin` | While a wallet or relayer call is pending. Label says what is happening ("Signing cheque 2 of 3"). |

## Rules
- No blue fill, ever: seal blue is not a button colour. Focus ring is seal blue (`--focus-ring`).
- Press: scale .97 for 90ms. Hover on primary: `gloss-hi-press`.
- Keep the label as the verb of what happens; the toast reuses it ("Cheques written").
- Gasless actions add the reassurance next to the button, not in it: "Free: we submit it for you."
