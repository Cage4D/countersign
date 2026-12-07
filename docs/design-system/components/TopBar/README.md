# TopBar

A flat 56px bar with a hairline under it, carrying the brand, the main links, network status, the connected address and an explorer link on every page.

## Anatomy
Brand (notebook icon and "Chequebook") · links (My books, Q-Day drill, Merchant; `/demo` hides them) · network chip · AddressChip.

## States
- **Right network:** green dot, "Aevum 44005".
- **Wrong network:** amber chip "Wrong network" plus the small primary "Switch to Aevum" (calls `wallet_addEthereumChain` with the shared `aevum` params). This is the only time the bar carries a primary button.
- **Not connected:** the AddressChip becomes an outline "Connect wallet" button.

## Rules
- The bar is flat, not glossy; the frame stays calm so the cheques carry the gloss.
- DEMO_MODE items (faucet, nudge) never live here; they sit in the page they act on.
