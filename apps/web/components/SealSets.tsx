"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { shortAddr } from "@/lib/format.ts";
import { SAMPLE_AMOUNT, SAMPLE_PAYEE, SAMPLE_PAYOUT, SAMPLE_PQ_HASH, sampleCheques } from "@/lib/samples.ts";
import { ChequeCard } from "./ChequeCard.tsx";
import { KeyCard, fitCanvas, latticeDots, paintDots } from "./KeyCard.tsx";
import { SealBadge } from "./SealBadge.tsx";
import { Stage } from "./Stage.tsx";

/**
 * "The seal sets": the home hero. Plays once when it first scrolls into view, then holds still.
 *   0–900ms     the cheque stack fans out (big cheque in front, two ghost minis behind); the MICR resolves left to right
 *   450–1000ms  the key card and the payout chip rise into place
 *   500–1400ms  a hairline runs from "Pay to" to the payout address, leaving the cheque as soon as it's in
 *   1200–2300ms the key card's lattice (the exact dots of its pqKeyHash) resolves out of a soft blur
 *   1250–1900ms a seal-blue ring closes round the end of the route, picking up where the line arrives
 *   2100–2600ms the seal badge fades in
 * Every beat starts before the one before it has settled, so something is always moving until the end.
 * Reduced motion: the final frame, faded in over 200ms. Hidden tab: paused.
 */

export const T = { fan: [0, 900], micr: [350, 900], key: [450, 1000], chip: [650, 1000], route: [500, 1400], lattice: [1200, 2300], ring: [1250, 1900], badge: [2100, 2600] } as const;
export const END = 2600;
/** How much of the timeline runs as CSS before hydration (styles/sealsets-fan.css): the fan, the key card and the chip. */
const CSS_END = 1000;
/** The most the timeline advances in one frame (ms): a frame and a half at 60 Hz. */
const MAX_STEP = 24;
/** Any fixed instant: the server and the first client render build the sample cheques from it (dates hidden). */
const FIRST_BASE = 1_800_000_000_000;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a));
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const outQuad = (x: number) => 1 - (1 - x) * (1 - x);
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** Ease-out with a soft settle (a small overshoot). */
const settle = (x: number) => { const s = 1.1; return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** The frame clock that CSS animations and requestAnimationFrame timestamps share (performance.now() runs ahead of it). */
const frameClock = () => Number(document.timeline?.currentTime ?? performance.now());

type Geo = {
  p0: { x: number; y: number }; p1: { x: number; y: number }; x1: number;
  route: string; routeLen: number; ring: { x: number; y: number; w: number; h: number; r: number; len: number };
};

/** A circuit-trace route: along the "Pay to" line, out past the cheque, down, and into the payout chip from the right. */
function trace(p0: Geo["p0"], x1: number, end: Geo["p1"]) {
  const r = Math.max(2, Math.min(14, Math.abs(end.y - p0.y) / 2, Math.abs(x1 - end.x) / 2));
  return `M ${p0.x} ${p0.y} L ${x1 - r} ${p0.y} Q ${x1} ${p0.y} ${x1} ${p0.y + r} L ${x1} ${end.y - r} Q ${x1} ${end.y} ${x1 - r} ${end.y} L ${end.x} ${end.y}`;
}
export function SealSets({ pqKeyHash, coord = "THE SEAL SETS" }: { pqKeyHash?: string | null; coord?: string }) {
  const [base, setBase] = useState(0);
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  const hash = useRef(pqKeyHash || SAMPLE_PQ_HASH);
  hash.current = pqKeyHash || SAMPLE_PQ_HASH;

  const scene = useRef<HTMLDivElement>(null);
  const cheque = useRef<HTMLDivElement>(null);
  const ghostA = useRef<HTMLDivElement>(null);
  const ghostB = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const key = useRef<HTMLDivElement>(null);
  const keyCanvas = useRef<HTMLCanvasElement>(null);
  const keyHaze = useRef<HTMLCanvasElement>(null);
  const badge = useRef<HTMLDivElement>(null);
  const routePath = useRef<SVGPathElement>(null);
  const ringRect = useRef<SVGPathElement>(null);
  const geo = useRef<Geo | null>(null);
  /** Where the CSS opening beat was when the timeline took over (ms into the scene), and when. */
  const handover = useRef<{ played: number; at: number } | null>(null);
  /** How late the route (and the ring that follows it) runs: only when hydration came after the route's start, so the
   *  line still draws from the cheque instead of appearing part-drawn. */
  const routeShift = useRef(0);
  const finishedRef = useRef(false);

  // The scene is server-rendered (pieces hidden by CSS until the timeline takes over), so it can start playing as
  // soon as it hydrates. Only the sample cheques' times wait for mount: they're local, and the server can't know the
  // visitor's timezone. They fill in within a frame of the start, while the cheque is still almost transparent.
  useEffect(() => { setBase(Math.ceil(Date.now() / 3_600_000) * 3_600_000); }, []);

  /** Where everything sits in its final layout (layout boxes: whatever transforms are mid-flight don't count). */
  const measure = useCallback((): Geo | null => {
    const s = scene.current, c = cheque.current, ch = chip.current;
    const payee = c?.querySelector<HTMLElement>(".cb-cheque__payee");
    if (!s || !c || !ch || !payee) return null;
    // Measure the layout the pieces are heading for: .is-measuring drops their in-flight transforms (and the hover
    // tilt) for this synchronous read, so the route is drawn to where the cheque and the chip end up.
    s.classList.add("is-measuring");
    const S = s.getBoundingClientRect(), rel = (e: Element) => {
      const b = e.getBoundingClientRect();
      return { left: b.left - S.left, top: b.top - S.top, right: b.right - S.left, bottom: b.bottom - S.top, width: b.width, height: b.height };
    };
    const C = rel(c), P = rel(payee), H = rel(ch);
    s.classList.remove("is-measuring");
    const pad = 6, w = H.width + pad * 2, h = H.height + pad * 2, r = h / 2;
    // From under the payee name, along its underline, then down to the chip's right side (where the ring will close).
    const p0 = { x: P.left + 44, y: P.bottom };
    const p1 = { x: H.right + pad, y: H.top + H.height / 2 };
    const x1 = Math.max(C.right + 18, p1.x + 18);
    const route = trace(p0, x1, p1);
    const ring = { x: H.left - pad, y: H.top - pad, w, h, r, len: 2 * (w - 2 * r) + 2 * Math.PI * r };
    const len = routePath.current ? (routePath.current.setAttribute("d", route), routePath.current.getTotalLength()) : 600;
    return { p0, p1, x1, route, routeLen: len, ring };
  }, []);

  /**
   * Paints the exact lattice, plus one blurred copy of it on the haze canvas, once per play (before it starts) and on
   * resize. The reveal then only cross-fades and scales the two canvases: no per-frame CSS blur, which Firefox
   * re-rasterises every frame, and no mid-animation paint.
   */
  const drawn = useRef(false);
  const drawLattice = useCallback(() => {
    const cv = keyCanvas.current;
    if (!cv) return;
    const f = fitCanvas(cv);
    if (!f) return;
    paintDots(f.c, latticeDots(hash.current, f.w, f.h));
    const hz = keyHaze.current && fitCanvas(keyHaze.current);
    // The haze is the same dots drawn wide and faint: it reads as a blur without a canvas filter, which costs Firefox a
    // long frame right as the timeline takes over.
    if (hz) paintDots(hz.c, latticeDots(hash.current, hz.w, hz.h).map(d => ({ ...d, r: d.r * 2.6, a: d.a * 0.45 })));
    drawn.current = true;
  }, []);

  /** Puts every piece where it belongs at time t (ms). */
  const apply = useCallback((t: number) => {
    const g = geo.current;
    const fan = span(t, T.fan);
    if (cheque.current) {
      const p = outCubic(clamp01(fan / 0.65));
      cheque.current.style.opacity = String(p);
      cheque.current.style.transform = `translateY(${(1 - p) * 10}px) scale(${lerp(0.98, 1, p)})`;
      const m = span(t, T.micr) * 112 - 6;
      const micr = cheque.current.querySelector<HTMLElement>(".cb-cheque__micr");
      if (micr) {
        const v = t >= T.micr[1] ? "" : `linear-gradient(90deg,#000 ${m}%,transparent ${m + 6}%)`;
        micr.style.maskImage = v;
        micr.style.setProperty("-webkit-mask-image", v);
      }
    }
    const f = settle(span(t, [150, 900]));
    const fade = clamp01(span(t, [150, 500]));
    if (ghostA.current) { ghostA.current.style.opacity = String(fade * 0.9); ghostA.current.style.transform = `translate(${f * 14}px, ${f * -24}px) rotate(${f * 3.5}deg)`; }
    if (ghostB.current) { ghostB.current.style.opacity = String(fade * 0.7); ghostB.current.style.transform = `translate(${f * -96}px, ${f * -18}px) rotate(${f * -2.5}deg)`; }

    const rs = routeShift.current;
    if (g && routePath.current) {
      // Out of the cheque at speed (it's already in), easing into the chip as the ring picks it up.
      const p = outQuad(span(t, [T.route[0] + rs, T.route[1] + rs]));
      routePath.current.setAttribute("d", g.route);
      routePath.current.style.strokeDasharray = `${g.routeLen}`;
      routePath.current.style.strokeDashoffset = `${g.routeLen * (1 - p)}`;
      routePath.current.style.opacity = p > 0 ? "1" : "0";
    }
    if (chip.current) {
      const p = outCubic(span(t, T.chip));
      chip.current.style.opacity = String(p);
      chip.current.style.transform = `translateY(${(1 - p) * 4}px)`;
    }
    if (key.current) {
      const p = outCubic(span(t, T.key));
      key.current.style.opacity = String(p);
      key.current.style.transform = `translateY(${(1 - p) * 8}px)`;
    }
    if (keyCanvas.current) {
      // The dots resolve out of a soft blur: the blurred copy fades in first, the sharp lattice over it, both
      // settling from a slight scale. Opacity and transform only, so both browsers keep it on the compositor.
      const p = outQuad(span(t, T.lattice)); // a gentler tail than outCubic, which read as a stop
      if (p > 0 && !drawn.current) drawLattice();
      const tf = p >= 1 ? "" : `scale(${lerp(1.04, 1, p).toFixed(4)})`;
      keyCanvas.current.style.opacity = String(p);
      keyCanvas.current.style.transform = tf;
      if (keyHaze.current) {
        keyHaze.current.style.opacity = p >= 1 ? "0" : String(Math.min(1, p * 3) * (1 - p));
        keyHaze.current.style.transform = tf;
      }
    }

    if (g && ringRect.current) {
      // A pill path that starts where the route arrives (right middle), so the ring closes from the route end.
      const p = inOut(span(t, [T.ring[0] + rs, T.ring[1] + rs]));
      const q = g.ring, r = q.r, R = q.x + q.w, B = q.y + q.h;
      const ring = ringRect.current;
      ring.setAttribute("d", `M ${R} ${q.y + r} A ${r} ${r} 0 0 1 ${R - r} ${B} L ${q.x + r} ${B} A ${r} ${r} 0 0 1 ${q.x + r} ${q.y} L ${R - r} ${q.y} A ${r} ${r} 0 0 1 ${R} ${q.y + r} Z`);
      ring.style.strokeDasharray = `${q.len}`;
      ring.style.strokeDashoffset = `${q.len * (1 - p)}`;
      ring.style.opacity = p > 0 ? "1" : "0";
    }
    if (badge.current) {
      const p = outCubic(span(t, T.badge));
      badge.current.style.opacity = String(p);
      badge.current.style.transform = `translateY(${(1 - p) * 4}px)`;
    }
  }, [drawLattice]);

  // Play once on first view (or right away on Replay).
  useLayoutEffect(() => {
    const s = scene.current;
    if (!s) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The opening beat may already be playing as CSS from first paint (styles/sealsets-fan.css, generated from apply()'s
    // own math). Note how far it got, then stop it (.is-js) and carry on the same timeline from there, before this
    // commit paints, so the hand-over has no gap and no jump.
    // The hand-over point is kept in a ref: Strict Mode runs this effect twice, and by the second run the CSS is gone.
    const css = run === 0 && !reduce
      ? cheque.current?.getAnimations?.().find(a => (a as CSSAnimation).animationName === "cb-sets-cheque") : undefined;
    if (css) handover.current = { played: Math.min(Number(css.currentTime) || 0, CSS_END), at: frameClock() };
    const h = run === 0 && !reduce ? handover.current : null;
    const played = h ? Math.min(h.played + (frameClock() - h.at), CSS_END) : 0;
    s.classList.add("is-js");
    drawn.current = false;
    geo.current = measure();
    drawLattice(); // paint now, while the canvases are still invisible, not on the lattice beat
    setDone(false);
    // Already on screen (the usual case: it's the hero): carry on now instead of waiting for the IntersectionObserver.
    const r = s.getBoundingClientRect();
    const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0) >= r.height * 0.35;
    // If the CSS beat has been playing where it can be seen (even partly, e.g. below the headline on a phone), carry
    // on: resetting it would flicker. Only a scene entirely off screen goes back to the start and waits to be seen.
    const onScreen = r.bottom > 0 && r.top < window.innerHeight;
    const carryOn = run === 0 && played > 0 && onScreen;
    const from = carryOn || (run === 0 && visible) ? played : 0;
    routeShift.current = Math.max(0, from - T.route[0]);
    finishedRef.current = false;
    apply(reduce ? END : from);
    s.style.opacity = reduce ? "0" : "1";

    let raf = 0, t0 = 0, pausedAt = 0, started = false, finished = false;
    const finish = () => { finished = true; apply(END); setDone(true); finishedRef.current = true; document.removeEventListener("visibilitychange", onVis); };
    let last = 0;
    const frame = (now: number) => {
      // Never step backwards, and never skip ahead more than MAX_STEP: after a long task (hydration, a font swap) the
      // scene runs a little later instead of jumping, so a line never appears part-drawn.
      let t = Math.max(now - t0, last);
      if (t - last > MAX_STEP) { t0 += t - last - MAX_STEP; t = last + MAX_STEP; }
      last = t;
      if (t >= END) { finish(); return; }
      apply(t);
      raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (!started || finished) return;
      if (document.hidden) { cancelAnimationFrame(raf); pausedAt = performance.now(); }
      else { t0 += performance.now() - pausedAt; raf = requestAnimationFrame(frame); }
    };
    const start = (offset = 0) => {
      if (started) return;
      started = true;
      if (reduce) {
        s.style.transition = "opacity 200ms";
        raf = requestAnimationFrame(() => { s.style.opacity = "1"; });
        finished = true; finishedRef.current = true; setDone(true);
        return;
      }
      document.addEventListener("visibilitychange", onVis);
      t0 = frameClock() - offset;
      last = offset;
      raf = requestAnimationFrame(frame);
    };

    let io: IntersectionObserver | null = null;
    if (run > 0 || visible || carryOn || typeof IntersectionObserver === "undefined") start(from);
    else {
      io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io?.disconnect(); start(); } }, { threshold: 0.35 });
      io.observe(s);
    }
    return () => {
      io?.disconnect();
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      s.style.transition = "";
    };
  }, [run, apply, measure, drawLattice]);

  // Keep the geometry right whenever the layout moves: the web fonts swapping in (the payee name and the chip change
  // width), the sample dates filling in, a resize. While playing, the next frame draws with it; once still, redraw.
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    const relayout = () => {
      geo.current = measure();
      drawLattice(); // a resized canvas is blank until repainted
      if (finishedRef.current) apply(END);
    };
    const ro = new ResizeObserver(relayout);
    for (const el of [s, cheque.current, chip.current, key.current, cheque.current?.querySelector(".cb-cheque__payee")]) if (el) ro.observe(el);
    let live = true;
    document.fonts?.ready.then(() => { if (live) relayout(); });
    return () => { live = false; ro.disconnect(); };
  }, [apply, measure, drawLattice]);

  // Once still: Northwind's own hash can arrive after the play; repaint the lattice with it.
  useEffect(() => {
    if (!done) return;
    geo.current = measure();
    drawLattice();
    apply(END);
  }, [done, pqKeyHash, apply, measure, drawLattice]);

  // Until mount, a fixed base: the cards render with their date slots empty (see hideDates), so the server HTML and
  // the first client render match.
  const cheques = sampleCheques(base || FIRST_BASE, ["UPCOMING", "UPCOMING", "UPCOMING"]);
  const hideDates = !base;

  return (
    <div className="flex flex-col gap-3">
      <Stage coord={coord} className="cb-sets-stage">
        <div ref={scene} className="cb-sets" role="img"
            aria-label={`A cheque to ${SAMPLE_PAYEE} pays into one payout address, sealed by an ML-DSA-65 key card: only that key can change where it pays.`}>
            <div className="cb-sets__stack" aria-hidden="true">
              <div ref={ghostB} className="cb-sets__ghost"><ChequeCard cheque={cheques[2]!} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} variant="mini" state="ghost" decorative hideDates={hideDates} /></div>
              <div ref={ghostA} className="cb-sets__ghost"><ChequeCard cheque={cheques[1]!} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} variant="mini" state="ghost" decorative hideDates={hideDates} /></div>
              <div ref={cheque} className="cb-sets__cheque"><ChequeCard cheque={cheques[0]!} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} decorative hideDates={hideDates} /></div>
            </div>
            <div className="cb-sets__low" aria-hidden="true">
              <div ref={key} className="cb-sets__key">
                <KeyCard pqKeyHash={hash.current} label={SAMPLE_PAYEE} status="Sealed on-chain" manualLattice canvasRef={keyCanvas} hazeRef={keyHaze} />
              </div>
              <span ref={chip} className="cb-addr cb-sets__chip">{shortAddr(SAMPLE_PAYOUT)}</span>
            </div>
            <div ref={badge} className="cb-sets__badge" aria-hidden="true"><SealBadge /></div>
            <svg className="cb-sets__svg" aria-hidden="true">
              <path ref={routePath} className="cb-sets__route" />
              <path ref={ringRect} className="cb-sets__ring" />
            </svg>
          </div>
      </Stage>
      <div><button type="button" className="cb-link cb-sets__replay" onClick={() => setRun(r => r + 1)} disabled={!base}>Replay</button></div>
    </div>
  );
}
