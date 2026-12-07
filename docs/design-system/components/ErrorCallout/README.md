# ErrorCallout

An inline callout that says what went wrong and what to do, mapped from the API's `error.code`.

## Variants
- **Error** (`cb-err`): red tint, `role="alert"`. API errors from spec §10.
- **Neutral** (`cb-err--neutral`): wallet rejection, rate limits, "already moved on" refreshes. Rejection is a neutral "Cancelled", never an error.

## Rules
- Copy comes from the shared error map (spec §10); log the code for `INTERNAL`, `RELAYER_UNAVAILABLE`, `DRILL_UNAVAILABLE`.
- Always offer the next step as a small button when there is one (Switch network, Resume, Open your book).
- Never print raw exception strings.
