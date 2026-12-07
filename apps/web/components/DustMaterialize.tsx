"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Parameters from docs/design-system/components/DustMaterialize/README.md. */
export const DUST_CONFIG = {
  duration: 900, edgeSoftness: 0.08, particlesPerFrame: 16, driftMin: 40, driftMax: 160,
  sizeMin: 0.8, sizeMax: 2.2, life: 650, blurStart: 6,
} as const;
const PAD = 160; // the canvas extends 160px left and right of the cheque (bundle.css .cb-dust canvas)
const REDUCED_FADE_MS = 200;

type Grain = { x: number; y: number; vx: number; vy: number; s: number; b: number };

/**
 * The signature moment: when `play` flips to true (a signature really resolved), the wrapped cheque
 * sweeps in left to right out of white dust. Never plays on mount, so cheques that were already
 * signed simply appear. Reduced motion: a 200ms fade.
 */
export function DustMaterialize({ play, children, onDone }: { play: boolean; children: ReactNode; onDone?: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const prev = useRef(play);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // Hide the freshly glossy card before the browser paints it, then sweep it in.
  useLayoutEffect(() => {
    const was = prev.current;
    prev.current = play;
    if (!play || was) return;
    const card = wrap.current?.querySelector<HTMLElement>(".cb-cheque");
    const cv = canvas.current;
    if (!card || !cv) return;
    return run(card, cv, () => doneRef.current?.());
  }, [play]);

  return (
    <div className="cb-dust" ref={wrap}>
      <canvas ref={canvas} aria-hidden="true" />
      {children}
    </div>
  );
}

function setMask(el: HTMLElement, v: string) {
  el.style.maskImage = v;
  el.style.setProperty("-webkit-mask-image", v);
}

function run(card: HTMLElement, cv: HTMLCanvasElement, done: () => void): () => void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) {
    card.style.opacity = "0";
    card.style.transition = `opacity ${REDUCED_FADE_MS}ms`;
    const r = requestAnimationFrame(() => { card.style.opacity = "1"; });
    const t = setTimeout(() => { card.style.transition = ""; card.style.opacity = ""; done(); }, REDUCED_FADE_MS);
    return () => { cancelAnimationFrame(r); clearTimeout(t); card.style.transition = ""; card.style.opacity = ""; };
  }

  const C = DUST_CONFIG;
  const ctx = cv.getContext("2d");
  const rect = cv.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = rect.width * dpr;
  cv.height = rect.height * dpr;
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  let grains: Grain[] = [];
  let raf = 0;
  const t0 = performance.now();
  setMask(card, "linear-gradient(90deg,transparent,transparent)");

  const settle = () => {
    cancelAnimationFrame(raf);
    setMask(card, "");
    card.style.filter = "";
    ctx?.clearRect(0, 0, cv.width, cv.height);
    document.removeEventListener("visibilitychange", onVis);
  };
  const finish = () => { settle(); done(); };
  // Hidden tab: don't burn frames; land the cheque in its final state.
  const onVis = () => { if (document.hidden) finish(); };
  document.addEventListener("visibilitychange", onVis);

  const frame = (now: number) => {
    const t = Math.min((now - t0) / C.duration, 1), p = ease(t);
    const w = card.offsetWidth, h = card.offsetHeight, edge = p * 100;
    setMask(card, `linear-gradient(90deg,black ${edge - C.edgeSoftness * 100}%,transparent ${edge}%)`);
    card.style.filter = `blur(${(1 - p) * C.blurStart}px)`;
    if (t < 1) {
      for (let i = 0; i < C.particlesPerFrame; i++) {
        grains.push({
          x: PAD + p * w, y: 24 + Math.random() * h,
          vx: -(C.driftMin + Math.random() * (C.driftMax - C.driftMin)), vy: (Math.random() - 0.5) * 18,
          s: C.sizeMin + Math.random() * (C.sizeMax - C.sizeMin), b: now,
        });
      }
    } else {
      setMask(card, "");
      card.style.filter = "";
    }
    if (ctx) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      grains = grains.filter(g => now - g.b < C.life);
      for (const g of grains) {
        const a = (now - g.b) / C.life, dt = (now - g.b) / 1000;
        ctx.fillStyle = `rgba(255,255,255,${(1 - a) * 0.85})`;
        ctx.fillRect(g.x + g.vx * dt, g.y + g.vy * dt, g.s, g.s);
      }
    }
    if (t < 1 || grains.length) raf = requestAnimationFrame(frame);
    else finish();
  };
  raf = requestAnimationFrame(frame);
  return settle;
}

/** Live signing label with the seal-blue caret: "Signing cheque 2 of 3▍". */
export function TypedLabel({ children, caret = true }: { children: ReactNode; caret?: boolean }) {
  return <p className="cb-typed" aria-live="polite" style={{ margin: 0 }}>{children}{caret && <span className="cb-caret" aria-hidden="true" />}</p>;
}

