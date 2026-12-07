# AddressChip

An outlined pill holding a checksummed, shortened address with copy and explorer buttons.

## Rules
- The API returns lowercase; always display `getAddress()` checksummed, shortened as `0x` + 4 … 4.
- Copy swaps the icon to a green check for 1.2s and announces "Copied" via `aria-live`.
- Explorer link: `https://explorer-test.qday.info/address/<addr>`, opens in a new tab.
- Full address in `title` and in the copy payload, never the short form.
