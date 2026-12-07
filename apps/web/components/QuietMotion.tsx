"use client";
import { useEffect } from "react";

/** Hero stage: light, tilt and spotlight. Cheques and key cards elsewhere are data and hold still, except: */
const STAGE = ".cb-sets-stage";
/** a stage marked .cb-tilt-stage (the merchant key card), whose card tilts but gets no light or spotlight. */
const TILT_STAGES = [STAGE, ".cb-tilt-stage"];
const LIT = `${STAGE} .cb-cheque.cb-gloss, ${STAGE} .cb-key.cb-gloss`;
/** Big cards tilt toward the pointer (minis don't). */
const TILT = TILT_STAGES.map(s => `${s} .cb-cheque:not(.cb-cheque--mini), ${s} .cb-key`).join(", ");
const MAX_TILT = 7; // degrees

/**
 * The home hero's quiet motion, wired once for every page (FE-5) but active only on the hero stage (and the tilt on
 * .cb-tilt-stage):
 * - Hover light: on a fine pointer, glossy cheques and key cards lean their highlight toward
 *   the pointer (--hl, -1…1, which shifts the gradient stops by at most 8%). rAF-throttled.
 * - Tilt: big cheques and key cards turn up to 7° toward the pointer in 3D (--rx/--ry), easing back on leave.
 * - Spotlight: on the hero stage, the grid lines brighten in a soft circle under the pointer (--sx/--sy, .is-lit).
 * No scroll entrances: sections are simply there.
 * Reduced motion: none of this runs.
 */
export function QuietMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Hover light.
    let raf = 0, last: HTMLElement | null = null, lastTilt: HTMLElement | null = null, lastStage: HTMLElement | null = null, ev: PointerEvent | null = null;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const paint = () => {
      raf = 0;
      if (!ev) return;
      const target = ev.target as Element | null;
      const el = target?.closest?.<HTMLElement>(LIT) ?? null;
      if (last && last !== el) last.style.setProperty("--hl", "0");
      if (el) {
        const r = el.getBoundingClientRect();
        const x = Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1));
        el.style.setProperty("--hl", x.toFixed(3));
      }
      last = el;

      const card = target?.closest?.<HTMLElement>(TILT) ?? null;
      if (lastTilt && lastTilt !== card) { lastTilt.style.setProperty("--rx", "0deg"); lastTilt.style.setProperty("--ry", "0deg"); }
      if (card) {
        const r = card.getBoundingClientRect();
        const x = ((ev.clientX - r.left) / r.width) * 2 - 1, y = ((ev.clientY - r.top) / r.height) * 2 - 1;
        card.style.setProperty("--ry", `${(x * MAX_TILT).toFixed(2)}deg`);
        card.style.setProperty("--rx", `${(-y * MAX_TILT).toFixed(2)}deg`);
      }
      lastTilt = card;

      const stage = target?.closest?.<HTMLElement>(STAGE) ?? null;
      if (lastStage && lastStage !== stage) lastStage.classList.remove("is-lit");
      if (stage) {
        const r = stage.getBoundingClientRect();
        stage.style.setProperty("--sx", `${Math.round(ev.clientX - r.left)}px`);
        stage.style.setProperty("--sy", `${Math.round(ev.clientY - r.top)}px`);
        stage.classList.add("is-lit");
      }
      lastStage = stage;
    };
    const onOut = (e: PointerEvent) => { if (!e.relatedTarget) { ev = null; clearAll(); } };
    const clearAll = () => {
      last?.style.setProperty("--hl", "0");
      lastTilt?.style.setProperty("--rx", "0deg"); lastTilt?.style.setProperty("--ry", "0deg");
      lastStage?.classList.remove("is-lit");
      last = lastTilt = lastStage = null;
    };
    const onMove = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; ev = e; if (!raf) raf = requestAnimationFrame(paint); };
    if (fine) {
      document.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerout", onOut, { passive: true });
    }

    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
