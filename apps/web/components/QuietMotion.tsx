"use client";
import { useEffect } from "react";

const LIT = ".cb-cheque.cb-gloss, .cb-key.cb-gloss, .cb-btn--primary";
/** Big cards tilt toward the pointer (minis inside rows and strips don't). */
const TILT = ".cb-cheque:not(.cb-cheque--mini), .cb-key";
const MAX_TILT = 7; // degrees

/**
 * The site's quiet motion, wired once for every page (FE-5):
 * - Hover light: on a fine pointer, glossy cheques, key cards and the primary button lean their highlight toward
 *   the pointer (--hl, -1…1, which shifts the gradient stops by at most 8%). rAF-throttled.
 * - Tilt: big cheques and key cards turn up to 7° toward the pointer in 3D (--rx/--ry), easing back on leave.
 * - Spotlight: on a stage, the grid lines brighten in a soft circle under the pointer (--sx/--sy, .is-lit).
 * - Entrance: `.cb-reveal` elements that start below the fold fade up 8px over 400ms the first time they're seen,
 *   staggered 40ms within a batch. Anything already on screen is left alone (no flash).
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

      const stage = target?.closest?.<HTMLElement>(".cb-stage") ?? null;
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

    // Entrance.
    const io = new IntersectionObserver(entries => {
      let i = 0;
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (!el.dataset.revealSeen) {
          el.dataset.revealSeen = "1";
          if (e.isIntersecting) { io.unobserve(el); continue; } // already on screen: leave it be
          el.classList.add("is-pending");
          continue;
        }
        if (e.isIntersecting) {
          el.style.transitionDelay = `${Math.min(i++, 8) * 40}ms`;
          el.classList.remove("is-pending");
          io.unobserve(el);
          el.addEventListener("transitionend", () => { el.style.transitionDelay = ""; }, { once: true });
        }
      }
    }, { rootMargin: "0px 0px -40px 0px" });
    const scan = () => document.querySelectorAll<HTMLElement>(".cb-reveal:not([data-reveal-seen])").forEach(el => io.observe(el));
    scan();
    let pending = 0;
    const mo = new MutationObserver(() => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; scan(); }); });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      cancelAnimationFrame(raf); cancelAnimationFrame(pending);
      io.disconnect(); mo.disconnect();
    };
  }, []);
  return null;
}
