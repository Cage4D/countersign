# Chequebook motion spec

wow-web concept: Ink sets as dust
Theme/world: a black-glass cheque book on a blueprint desk · Mechanic: each cheque materializes out of dust the instant its signature returns
Material: glossy black lit from the left (gloss-hi → gloss-mid 55% → gloss-lo), white dust · Input → output: the wallet's real response time is the pause; the sweep fires on the resolved signature
Palette mood: monochrome, seal blue only for the caret and the PQ key · Composition: one cheque centred, the next ones waiting as ghost minis
Motion personality: precise, quick in and soft settle · Twist: the reference's prompt-pill reveal, applied to money being written

## Signature moment
DustMaterialize (components/DustMaterialize/preview.html is the reference implementation).
trigger: signTypedData resolves → left-to-right mask sweep (900ms ease-out cubic) + blur 6px→0 + dust shed from the edge (16 grains/frame, drift 40–160px/s leftward, 0.8–2.2px, 650ms fade) → settle: mask and filter removed.
Build it as `<DustMaterialize play={signed}>` wrapping `<ChequeCard>`, with a canvas overlay that extends 160px left and right.
Reduced motion: a 200ms opacity fade. Perf: DPR ≤ 2, stop the rAF when no grains remain, pause on visibilitychange.

## Direction
Personality: precise and quiet. Only what the user caused moves, fast in and settled out; the one flourish is a cheque materializing. People here sign money away, so motion reads as calm and trustworthy, never playful.

By frequency:
- Hundreds a day, or keyboard-initiated (tabbing, Space/Enter presses, a keyboard-opened tooltip): no animation.
- Tens a day (hover, press, tabs, copy): 100–150ms, colour or a scale no smaller than .97 (.92 on 22px icon buttons), nothing changes position.
- Occasional (dialogs, tooltips, errors): fade plus a little scale, 150–200ms in, 100ms out.
- Rare (first signature, first visit home): the two signature moments below.

Never animate: focus rings; data being read (amounts, addresses, tables, countdown digits); tab panel content; label swaps; native controls; number count-ups; bounce or shake; scroll-triggered section fades (the home tiles' wave is the one scroll entrance); the hover light and spotlight anywhere but the home hero stage; the tilt anywhere but the home hero stage and the merchant key card stage (`.cb-tilt-stage`).

Enter and exit:
- Dialogs: centred. In: scale .96→1 + opacity, backdrop fades with it, `--dur-dialog`. Out: scale .98 + opacity, `--dur-exit`. Reduced motion: opacity only.
- Popovers and menus (none yet): grow from the trigger's corner, scale .97 + opacity, `--dur-pop` in, `--dur-exit` out. The panel carries its items: no stagger. Opened from the keyboard: instant.
- Tooltips: same as popovers, growing from the badge. Keyboard focus shows it instantly. No hover delay while there's one tooltip; with several, 400ms before the first and instant after.

Page transitions: none. Routes swap instantly.

Signature moments (only these two): DustMaterialize (below) and the SealSets home hero (plays once on first view, then holds still).

Supporting moments:
- Home "How it works" tiles, the only scroll entrance: the first time the list scrolls in, the four tiles arrive as one wave. Tile 1 rises 12px, the rest 8px, with opacity, over `--dur-enter` `--ease-out`, delays 0 / `--delay-wave-2` / `-3` / `-4` (0/60/100/130ms). Once per page load; never blocks clicks; a list already on screen once layout settles just shows. Reduced motion: none.
- Home tiles on hover: lift 2px (`--dur-hover` `--ease-out`) and the border goes `--line` to `--line-strong` (`--dur-hover` ease). Pointer devices only; reduced motion keeps the border, drops the lift.
- After a signature: when the dust sweep lands (`DUST_CONFIG.duration`), the cheque springs once from scale 1.015 to 1 (`--dur-settle`, `--ease-spring-settle`: bounce .15) and its ghost mini in the strip fills in at the same instant (opacity .4 to 1, `--dur-settle` `--ease-out`). It lands on the sweep, not on `onDone` (the last dust fades after the next wallet prompt). Reduced motion: no scale; the mini switches when the signature arrives.

- Tokens: `--ease-out` cubic-bezier(.23,1,.32,1); `--ease-in-out` cubic-bezier(.77,0,.175,1) for on-screen moves; `--dur-move` 300ms (the ceiling for UI motion); `--dur-swap` 180ms; `--dur-enter` 400ms and `--delay-wave-2/3/4` for the one wave; `--dur-settle` 350ms with `--ease-spring-settle`; `--dur-press` 100ms, `--dur-hover` 150ms, `--dur-pop` 150ms, `--dur-exit` 100ms, `--dur-dialog` 200ms, `--dur-sheen` 600ms. Hover and colour changes use plain `ease`.
- Buttons: scale .97 on a pointer press (`--dur-press`, `--ease-out`). No scale on keyboard presses (`:focus-visible`), when disabled, or under reduced motion. Hover colour `--dur-hover` ease, only on devices that can hover. Focus rings never transition.
- Primary (metallic) button: the chrome face holds still; a mouse hover sends one highlight sweep across it (`--dur-sheen`, `--ease-out`). No loop, no sweep back on leave.
- StatusChip swap: on a status change (never on first render) the old icon fades out while the new one fades in from scale .9, `--dur-swap` (180ms) `--ease-out`, landing with the row's flash. Reduced motion: opacity only. CASHED gets no confetti and no bounce.
- Segmented switch (key card Create new / Import a file): a black glass pill lit only by its rim (a fresnel edge) slides under the chosen side, `--dur-move` `--ease-out`, with a short motion blur (peak 1.5px early, gone by half-way) on a pointer change. Keyboard changes and reduced motion: it moves instantly. First render: no motion.
- Merchant section nav (Overview / Plans / Payout / Webhooks / Settings): the same pill, fitted to each link's width (`.cb-seg--fit`). A pointer click slides it (position and width, `--dur-move` `--ease-out`, same blur) from the old link to the new one across the route change. This is a tens-a-day surface, so it breaks the "no position change at that frequency" rule on purpose: the slide is what tells you where you went, and it stays at 300ms. Keyboard, reduced motion, first load and resizes: instant.
- Merchant key card: tilts toward the pointer like the hero cards (hover devices only), with no hover light or spotlight.
- StepTracker: state change re-flows the pills over `--dur-move` with `--ease-in-out`, no overshoot.
- ResultCard: the three counts land over `--dur-move` `--ease-out`, delays 0/50/80ms.
- Caret: a 2px seal-blue blink at 1s steps(1) on live labels only.
- Northwind log rows: 400ms steps(4) (terminal personality, on purpose different).

## Ambient
One exception, kept on purpose: the top bar's network dot breathes slowly (2.4s) while the chain is reachable, and pulses once per new block. Otherwise the page is still; only the things the user caused move.
