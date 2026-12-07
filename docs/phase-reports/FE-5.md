# Phase Report: FE-5 Alive but calm

**Result:** the redesign is done and tagged `fe-phase-5`. The site now has a signature hero ("The seal sets"), fuller two-column pages, empty states that show the product, live data and quiet motion. Every existing flow still works: typecheck, 13 unit tests and 23 Playwright tests pass (2 live tests skipped by default), and Lighthouse mobile is ≥ 85 performance and 100 accessibility on both `/` and `/p/1`.

## Checks
| Check | Result |
|---|---|
| `typecheck` | ✅ |
| Vitest | ✅ 13 passed |
| Playwright (`Pacific/Chatham`) | ✅ 23 passed, 2 live skipped. The page test now runs every route at **1440 px and 390 px** and fails on horizontal overflow (the dev-only `/dev/ui` is exempt). On `/` it scrolls to the hero, waits, and asserts the final frame (seal badge fully shown), with no console errors |
| Lighthouse mobile, production build on this machine, 3 runs each | `/`: performance **90, 91, 92**, accessibility 100, CLS 0. `/p/1`: performance **85, 85, 88**, accessibility 100, CLS 0 |
| Screenshots, 1440 and 390 | `docs/phase-reports/FE-5-shots/` (18 files: home, plan, book, books, receipt, merchant, drill, northwind, demo). I checked them for grid behind text, empty half-screens, overflow and the hero's final frame |

## What changed, by section

### A: the grid is a stage
- `SiteFrame` no longer paints `cb-grid` behind every page. The black patches that only existed to hide it are gone (`ReceiptCard` keeps its own background).
- New `<Stage>`: a 1px `--line` frame with the grid inside, generous padding and an optional coordinate label. It sits behind exactly one hero object per page: SealSets on `/`, the big cheque on `/p/[id]`, the key card on `/merchant`, and the receipt on `/r/…`.
- Unsigned (ghost) cheques on a stage get an opaque fill, so grid lines never run through them.

### B: fuller layouts
- `.cb-split` gives two columns from ~820 px of container width and one column below. It uses **container queries**, so a page embedded in the `/demo` split screen stays one column automatically.
- `/p/[id]`: the stage with the big cheque and minis on the left (sticky on desktop). On the right: merchant header and badges, the plan, the schedule, then start time, faucet, Write and errors.
- `/book/[id]`: a header card with the merchant and payer, "k of n cashed" in display type, the next countdown, and a strip of n minis (cashed ones lit). The rows sit below.
- `/merchant`: profile on the left, the key card stage on the right; the container is 1100 px.
- `/books`, `/drill`, `/demo-merchant` use wider containers with no grid. `/demo` keeps its three columns, and embedded pages lose the stage grid there.
- The top bar wraps on phones: the links move to a second row, and the network chip shows only when the network is wrong. It used to overflow by ~200 px at 390 px.

### F: empty states show the product
- `/p` before a wallet: the full cheque preview and schedule. The Write button sits disabled beside the Connect step.
- `/books` with no wallet: an example book with a visible "Example" chip and a one-line explanation, next to the connect prompt.
- `/merchant` signed out (or not connected): a sample key card on its stage, "Your key card will look like this", next to the sign-in step.
- Sample data lives in `lib/samples.ts`, is always labelled, and renders only after mount (times are local).

### D: `<SealSets>` ("The seal sets")
`components/SealSets.tsx`, exported from `components/index.ts`, and in `/dev/ui` with Replay.

| Time | Beat |
|---|---|
| 0–900 ms | The stack fans out: the big cheque fades and rises in, and two ghost minis fan out behind it with a soft settle. The MICR line resolves left to right |
| 900–1800 ms | A hairline draws from under "Pay to", along its underline, out past the cheque, down and into the payout chip (a circuit trace) |
| 1800–3200 ms | The key card lattice crystallises: dots start scattered with random opacity and a 4 px blur, then ease onto the exact `latticeDots(pqKeyHash)` output |
| 3200–3700 ms | A seal-blue ring closes round the chip, starting where the route arrives, and the badge "Payout sealed with ML-DSA-65" fades in. Then it is still |

- **Playback:** plays once, when it first enters the viewport (IntersectionObserver); Replay plays it again.
  - The rAF stops at the end.
  - In a hidden tab it pauses and resumes where it left off.
  - Once still, it keeps its final frame correct on resize.
- **Reduced motion:** the final frame with a 200 ms fade.
- **Hover or tap (after it settles):** an `--attack` line bends the route toward an attacker, snaps back with a two-cycle damped shudder, then fades. It never loops and is off under reduced motion.
- **Key fingerprint:** Northwind's real `pqKeyHash` from `GET /v1/merchants/1/public`, with a fixed sample hash if that request fails.
- **Refactor:** `KeyCard` now exposes `latticeDots`, `paintDots` and `fitCanvas`, plus `manualLattice` and `canvasRef` props. The static card draws through the same functions, so the hero lands on the real lattice.
- **Rules kept:**
  - canvas DPR ≤ 2
  - no new dependencies
  - no DustMaterialize in the hero
  - gloss only on the cheques and key card
  - seal blue only on the ring and the badge
- **Accessibility:** the whole scene is `role="img"` with one plain description; nothing inside it is focusable.

### C: the home page
- **Hero:** headline, copy, "Try the demo" (the one primary button) and "Run the Q-Day drill", with SealSets on its stage on the right (below the copy on phones).
- **How it works:** four tiles built from the real components on sample data, 2 × 2 on desktop:
  1. ChequeCard minis and the schedule
  2. three ChequeRows: Cashed, Cancelled, Upcoming
  3. the compact drill result: two mined reverts (`BadPQSignature`, `PQDeadlinePassed`) and "Payout unchanged"
  4. KeyCard and SealBadge
- **Recent activity:** live, from the demo merchant's webhook log; the last 5 events with time-ago, type, amount and tx link.
- **LiveConfig:** smaller, beside the activity.

### E: quiet motion
`components/QuietMotion.tsx` is mounted once in `Providers`. Everything below is off under `prefers-reduced-motion`.

| Motion | What it does |
|---|---|
| Top bar | "Aevum · block N" from the RPC every ~10 s (`useBlockNumber`). The dot pulses once (1.5 s) when the block changes |
| Hover light | On `pointer: fine`, glossy cheques, key cards and the primary button lean their gradient stops toward the pointer: at most 8%, rAF-throttled, eased by a registered `--hl` property. No tilt, no transforms |
| Entrance | `.cb-reveal` sections that start below the fold fade up 8 px over 400 ms once, staggered 40 ms. Anything already on screen is left alone, so there is no flash |
| Status change | A cheque row gets one 600 ms soft highlight when its status changes. The chip's 180 ms cross-fade is unchanged |
| Recent activity | Rows that arrive after the first load slide in over 300 ms |

### Performance work (from measuring)
The first build measured `/p/1` at 78–84, so I made three changes:
- **Server fetch:** the server-rendered plan may be up to 10 s old (`revalidate: 10`; the client refetches on mount and every 15 s). TTFB fell from ~600 ms to ~20 ms. A stale start time was already moved forward when signing begins.
- **Clock updates:** `useNow` updates are transitions, so the post-hydration render of the writer is time-sliced (TBT ~470 → ~330–430 ms).
- **Bundle:** `apps/web` is `"sideEffects": ["*.css"]`, so pages drop unused barrel exports (−50 KB JS on `/p/1`).

## Deviations from the design system (deliberate)
1. **The grid is a stage, not wallpaper.** The design system draws the blueprint grid behind pages. FE-5 limits it to one framed `<Stage>` per page, behind the hero object (your call in the brief).
2. **Motion-spec exceptions.** The design system says DustMaterialize is the only animation ("nothing else animates; no fade-up sections"). FE-5 adds, on purpose:
   - live data: the block indicator and its pulse; the activity slide-in
   - the hover light
   - a one-time entrance fade
   - the one-time hero

   DustMaterialize still plays only on a real wallet signature. Nothing loops; there is no parallax, carousel or particles.
3. **The hero hairline uses `--line-bright` at 55% opacity, not `--line`.** `--line` (#262626) is the colour of the stage grid itself, so the route vanished into it.
4. **Breakpoints are container widths** (`@container`), not viewport widths, so the same page works full-width and embedded in `/demo`.

## Needs you (unchanged from FE-4)
1. `make cron-resume` before any demo: the activity strip shows days-old events because the webhook tick is paused.
2. A real-wallet pass on the deployed site.
3. `make drill` within 23 h of the demo.
4. The client-IP check through the proxy.

## Follow-up changes (after review)
- **Hero:** the red attacker line on hover is gone; the hero has no hover beat now.
- **Hero key card:** the lattice is drawn once (the exact `pqKeyHash` dots), then revealed with an opacity/blur/scale fade on the canvas element. The per-frame redraw of every dot with a canvas blur filter is gone, which makes the beat smooth and cheaper on load.
- **Nav:** the green network dot breathes slowly (2.4 s), with the one-off pulse on a new block layered on top. Off under reduced motion.
- **3D tilt:** big cheques and key cards turn up to 7° toward a fine pointer (perspective 900 px) and ease back on leave. Minis don't tilt.
- **Grid spotlight:** on a stage, the grid lines brighten in a soft 220 px circle under the pointer and fade out on leave. Off in `/demo` embeds and under reduced motion.
- These reverse two FE-5 rules on your call: "no tilt" and "no ambient loops" (the nav dot).
