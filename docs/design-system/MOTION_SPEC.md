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

Never animate: focus rings; data being read (amounts, addresses, tables, countdown digits); tab panel content; label swaps; native controls; number count-ups; bounce or shake; scroll-triggered section fades; the tilt, hover light and spotlight anywhere but the home hero stage.

Enter and exit:
- Dialogs: centred. In: scale .96→1 + opacity, backdrop fades with it, `--dur-dialog`. Out: scale .98 + opacity, `--dur-exit`. Reduced motion: opacity only.
- Popovers and menus (none yet): grow from the trigger's corner, scale .97 + opacity, `--dur-pop` in, `--dur-exit` out. The panel carries its items: no stagger. Opened from the keyboard: instant.
- Tooltips: same as popovers, growing from the badge. Keyboard focus shows it instantly. No hover delay while there's one tooltip; with several, 400ms before the first and instant after.

Page transitions: none. Routes swap instantly.

Signature moments (only these two): DustMaterialize (below) and the SealSets home hero (plays once on first view, then holds still).

- Tokens: `--ease-out` cubic-bezier(.23,1,.32,1); `--ease-in-out` cubic-bezier(.77,0,.175,1) for on-screen moves; `--dur-move` 300ms (the ceiling for UI motion); `--dur-press` 100ms, `--dur-hover` 150ms, `--dur-pop` 150ms, `--dur-exit` 100ms, `--dur-dialog` 200ms, `--dur-sheen` 600ms. Hover and colour changes use plain `ease`.
- Buttons: scale .97 on a pointer press (`--dur-press`, `--ease-out`). No scale on keyboard presses (`:focus-visible`), when disabled, or under reduced motion. Hover colour `--dur-hover` ease, only on devices that can hover. Focus rings never transition.
- Primary (metallic) button: the chrome face holds still; a mouse hover sends one highlight sweep across it (`--dur-sheen`, `--ease-out`). No loop, no sweep back on leave.
- StatusChip swap: icon cross-fade 180ms. CASHED gets no confetti and no bounce.
- StepTracker: state change re-flows the pills over `--dur-move` with `--ease-in-out`, no overshoot.
- ResultCard: the three counts land over `--dur-move` `--ease-out`, delays 0/50/80ms.
- Caret: a 2px seal-blue blink at 1s steps(1) on live labels only.
- Northwind log rows: 400ms steps(4) (terminal personality, on purpose different).

## Ambient
One exception, kept on purpose: the top bar's network dot breathes slowly (2.4s) while the chain is reachable, and pulses once per new block. Otherwise the page is still; only the things the user caused move.
