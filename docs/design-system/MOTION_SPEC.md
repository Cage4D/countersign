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

## Micro-animations
- Buttons: scale .97 for 90ms on press.
- StatusChip swap: icon cross-fade 180ms. CASHED gets no confetti and no bounce.
- StepTracker: state change re-flows the pills with a 600ms cubic-bezier(.34,1.3,.64,1).
- Caret: a 2px seal-blue blink at 1s steps(1) on live labels only.
- Northwind log rows: 400ms steps(4) (terminal personality, on purpose different).

## Ambient
None. The page is still; only the things the user caused move.
