"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { shortAddr } from "@/lib/format.ts";
import { SAMPLE_AMOUNT, SAMPLE_PAYEE, SAMPLE_PAYOUT, SAMPLE_PQ_HASH, sampleCheques } from "@/lib/samples.ts";
import { ChequeCard } from "./ChequeCard.tsx";
import { KeyCard, fitCanvas, latticeDots, paintDots, type LatticeDot } from "./KeyCard.tsx";
import { SealBadge } from "./SealBadge.tsx";
import { Stage } from "./Stage.tsx";

/**
 * "The seal sets": the home hero. Plays once when it first scrolls into view, then holds still.
 *   0–900ms     the cheque stack fans out (big cheque in front, two ghost minis behind); the MICR resolves left to right
 *   900–1800ms  a hairline draws from "Pay to" to the payout address
 *   1800–3200ms the key card's lattice crystallises out of a blurred scatter into the exact dots of its pqKeyHash
 *   3200–3700ms a seal-blue ring closes round the end of the route; the seal badge fades in
 * Hover or tap (once finished): an attacker's line tries to bend the route away, snaps back, fades.
 * Reduced motion: the final frame, faded in over 200ms. Hidden tab: paused.
 */

const T = { fan: [0, 900], micr: [350, 900], route: [900, 1800], chip: [1450, 1800], key: [1700, 2000], lattice: [1800, 3200], ring: [3200, 3600], badge: [3420, 3700] } as const;
const END = 3700;
const ATTACK_MS = 1150;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a));
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** Ease-out with a soft settle (a small overshoot). */
const settle = (x: number) => { const s = 1.1; return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

type Geo = {
  p0: { x: number; y: number }; p1: { x: number; y: number }; x1: number; attacker: { x: number; y: number };
  route: string; routeLen: number; ring: { x: number; y: number; w: number; h: number; r: number; len: number };
};
type Scatter = { from: LatticeDot & { delay: number }; to: LatticeDot }[];

/** A circuit-trace route: along the "Pay to" line, out past the cheque, down, and into the payout chip from the right. */
function trace(p0: Geo["p0"], x1: number, end: Geo["p1"]) {
  const r = Math.max(2, Math.min(14, Math.abs(end.y - p0.y) / 2, Math.abs(x1 - end.x) / 2));
  return `M ${p0.x} ${p0.y} L ${x1 - r} ${p0.y} Q ${x1} ${p0.y} ${x1} ${p0.y + r} L ${x1} ${end.y - r} Q ${x1} ${end.y} ${x1 - r} ${end.y} L ${end.x} ${end.y}`;
}
/** The attacker's bend: same start, then a curve away to `end`. */
function bend(p0: Geo["p0"], x1: number, end: Geo["p1"]) {
  return `M ${p0.x} ${p0.y} L ${x1 - 14} ${p0.y} C ${x1 + 10} ${p0.y} ${end.x} ${end.y - 60} ${end.x} ${end.y}`;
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
  const badge = useRef<HTMLDivElement>(null);
  const routePath = useRef<SVGPathElement>(null);
  const ringRect = useRef<SVGPathElement>(null);
  const attackPath = useRef<SVGPathElement>(null);
  const geo = useRef<Geo | null>(null);
  const scatter = useRef<Scatter | null>(null);
  const attacking = useRef(false);

  // Sample cheques carry local times: build them after mount only.
  useEffect(() => { setBase(Math.ceil(Date.now() / 3_600_000) * 3_600_000); }, []);

  /** Where everything sits in its final layout (transforms cleared first). */
  const measure = useCallback((): Geo | null => {
    const s = scene.current, c = cheque.current, ch = chip.current;
    const payee = c?.querySelector<HTMLElement>(".cb-cheque__payee");
    if (!s || !c || !ch || !payee) return null;
    const S = s.getBoundingClientRect(), C = c.getBoundingClientRect(), P = payee.getBoundingClientRect(), H = ch.getBoundingClientRect();
    const pad = 6, w = H.width + pad * 2, h = H.height + pad * 2, r = h / 2;
    // From under the payee name, along its underline, then down to the chip's right side (where the ring will close).
    const p0 = { x: P.left - S.left + 44, y: P.bottom - S.top };
    const p1 = { x: H.right - S.left + pad, y: H.top - S.top + H.height / 2 };
    const x1 = Math.max(C.right - S.left + 18, p1.x + 18);
    const route = trace(p0, x1, p1);
    const ring = { x: H.left - S.left - pad, y: H.top - S.top - pad, w, h, r, len: 2 * (w - 2 * r) + 2 * Math.PI * r };
    const attacker = { x: Math.min(S.width + 4, x1 + 26), y: p1.y + 96 };
    const len = routePath.current ? (routePath.current.setAttribute("d", route), routePath.current.getTotalLength()) : 600;
    return { p0, p1, x1, attacker, route, routeLen: len, ring };
  }, []);

  const drawLatticeAt = useCallback((t: number) => {
    const cv = keyCanvas.current;
    if (!cv) return;
    const f = fitCanvas(cv);
    if (!f) return;
    const p = span(t, T.lattice);
    if (p >= 1) { f.c.filter = "none"; paintDots(f.c, latticeDots(hash.current, f.w, f.h)); return; }
    if (!scatter.current) {
      const to = latticeDots(hash.current, f.w, f.h);
      scatter.current = to.map(d => ({
        to: d,
        from: { x: d.x + (Math.random() - 0.5) * f.w * 0.7, y: d.y + (Math.random() - 0.5) * f.h * 0.7, r: d.r, a: Math.random() * 0.3, delay: Math.random() * 0.3 },
      }));
    }
    f.c.filter = `blur(${(4 * (1 - outCubic(p))).toFixed(2)}px)`;
    for (const { from, to } of scatter.current) {
      const q = outCubic(clamp01((p - from.delay) / (1 - from.delay)));
      f.c.fillStyle = `rgba(255,255,255,${lerp(from.a, to.a, q)})`;
      f.c.beginPath();
      f.c.arc(lerp(from.x, to.x, q), lerp(from.y, to.y, q), to.r, 0, Math.PI * 2);
      f.c.fill();
    }
    f.c.filter = "none";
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

    if (g && routePath.current) {
      const p = inOut(span(t, T.route));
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
    if (t >= T.lattice[0]) drawLatticeAt(t);
    else { const cv = keyCanvas.current; if (cv) fitCanvas(cv); }

    if (g && ringRect.current) {
      // A pill path that starts where the route arrives (right middle), so the ring closes from the route end.
      const p = inOut(span(t, T.ring));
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
  }, [drawLatticeAt]);

  // Play once on first view (or right away on Replay).
  useLayoutEffect(() => {
    if (!base) return;
    const s = scene.current;
    if (!s) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scatter.current = null;
    geo.current = measure();
    setDone(false);
    apply(reduce ? END : 0);
    s.style.opacity = reduce ? "0" : "1";

    let raf = 0, t0 = 0, pausedAt = 0, started = false, finished = false;
    const finish = () => { finished = true; apply(END); setDone(true); document.removeEventListener("visibilitychange", onVis); };
    const frame = (now: number) => {
      const t = now - t0;
      if (t >= END) { finish(); return; }
      apply(t);
      raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (!started || finished) return;
      if (document.hidden) { cancelAnimationFrame(raf); pausedAt = performance.now(); }
      else { t0 += performance.now() - pausedAt; raf = requestAnimationFrame(frame); }
    };
    const start = () => {
      if (started) return;
      started = true;
      if (reduce) {
        s.style.transition = "opacity 200ms";
        raf = requestAnimationFrame(() => { s.style.opacity = "1"; });
        finished = true; setDone(true);
        return;
      }
      document.addEventListener("visibilitychange", onVis);
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    };

    let io: IntersectionObserver | null = null;
    if (run > 0 || typeof IntersectionObserver === "undefined") start();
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
  }, [base, run, apply, measure]);

  // Once still: keep the final frame right when the layout changes or Northwind's hash arrives.
  useEffect(() => {
    if (!done) return;
    const s = scene.current;
    if (!s) return;
    const relayout = () => { if (!attacking.current) { geo.current = measure(); apply(END); } };
    relayout();
    const ro = new ResizeObserver(relayout);
    ro.observe(s);
    return () => ro.disconnect();
  }, [done, pqKeyHash, apply, measure]);

  /** The optional beat: an attacker's line tries to bend the route away, snaps back with a shudder, fades. */
  const attack = useCallback(() => {
    const g = geo.current, path = attackPath.current;
    if (!done || !g || !path || attacking.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    attacking.current = true;
    const t0 = performance.now();
    const off = { x: g.attacker.x - g.p1.x, y: g.attacker.y - g.p1.y };
    let raf = 0;
    const frame = (now: number) => {
      const t = now - t0;
      let k: number;
      if (t < 350) k = outCubic(t / 350);
      else { const u = clamp01((t - 350) / 500); k = Math.exp(-5 * u) * Math.cos(2 * Math.PI * 2 * u) * (1 - u); }
      const end = { x: g.p1.x + off.x * k, y: g.p1.y + off.y * k };
      path.setAttribute("d", bend(g.p0, g.x1, end));
      path.style.opacity = String(t < 850 ? 1 : 1 - clamp01((t - 850) / 300));
      if (t < ATTACK_MS && !document.hidden) raf = requestAnimationFrame(frame);
      else { path.style.opacity = "0"; attacking.current = false; }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  const cheques = base ? sampleCheques(base, ["UPCOMING", "UPCOMING", "UPCOMING"]) : [];

  return (
    <div className="flex flex-col gap-3">
      <Stage coord={coord} className="cb-sets-stage">
        {base ? (
          <div ref={scene} className="cb-sets" role="img" onPointerEnter={e => { if (e.pointerType === "mouse") attack(); }} onClick={attack}
            aria-label={`A cheque to ${SAMPLE_PAYEE} pays into one payout address, sealed by an ML-DSA-65 key card: only that key can change where it pays.`}>
            <div className="cb-sets__stack" aria-hidden="true">
              <div ref={ghostB} className="cb-sets__ghost"><ChequeCard cheque={cheques[2]!} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} variant="mini" state="ghost" decorative /></div>
              <div ref={ghostA} className="cb-sets__ghost"><ChequeCard cheque={cheques[1]!} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} variant="mini" state="ghost" decorative /></div>
              <div ref={cheque} className="cb-sets__cheque"><ChequeCard cheque={cheques[0]!} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} decorative /></div>
            </div>
            <div className="cb-sets__low" aria-hidden="true">
              <div ref={key} className="cb-sets__key">
                <KeyCard pqKeyHash={hash.current} label={SAMPLE_PAYEE} status="Sealed on-chain" manualLattice canvasRef={keyCanvas} />
              </div>
              <span ref={chip} className="cb-addr cb-sets__chip">{shortAddr(SAMPLE_PAYOUT)}</span>
            </div>
            <div ref={badge} className="cb-sets__badge" aria-hidden="true"><SealBadge /></div>
            <svg className="cb-sets__svg" aria-hidden="true">
              <path ref={routePath} className="cb-sets__route" />
              <path ref={attackPath} className="cb-sets__attack" style={{ opacity: 0 }} />
              <path ref={ringRect} className="cb-sets__ring" />
            </svg>
          </div>
        ) : <div className="cb-sets cb-sets--placeholder" aria-hidden="true" />}
      </Stage>
      <div><button type="button" className="cb-link cb-sets__replay" onClick={() => setRun(r => r + 1)} disabled={!base}>Replay</button></div>
    </div>
  );
}
