# Countdown

Tabular mono time remaining to a cheque date or a pending payout change.

## Rules
- Under an hour: `mm:ss`; under a day: "in 5 h"; else the date.
- `role="timer"` with `aria-live="off"`; announce only the moment it hits zero ("Cheque 1 can be cashed now").
- Ticks once a second from the server-provided target time; it never computes the target.
