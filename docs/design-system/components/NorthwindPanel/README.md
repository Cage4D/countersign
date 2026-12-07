# NorthwindPanel

The `/demo-merchant` site for the fictional merchant Northwind Hosting: a charcoal terminal look in mono with phosphor green, deliberately unlike Chequebook.

## Panels
- **Plan status:** "plan active until {activeUntil}"; the flag flips from grey `[PAUSED]` to green `[ACTIVE]` the moment a `cheque.cashed` arrives.
- **Webhook log:** newest first: time, type, "sig ✓" when `verified`, amount, tx link. New rows step in (400ms, `steps(4)`).
- **Route notice:** `scheduled` → "payout changing to … at …"; `changed`; `cancelled`.

## Rules
- Uses only `nw-*` tokens and `.nw-root`. No gloss, no Manrope, no seal blue: it must read as another company in the split screen.
- Footer is mandatory: "Demo merchant site. Receives Chequebook webhooks."
