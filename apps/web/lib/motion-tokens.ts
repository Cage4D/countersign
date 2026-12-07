/**
 * Reads a motion token (styles/tokens.css: --ease-out, --dur-*) so script-driven animations use the same values
 * as the CSS. The fallback covers SSR and a stylesheet that hasn't loaded yet.
 */
export function motionToken(name: `--${string}`, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** A duration token ("600ms" or "0.6s") in milliseconds. */
export function motionMs(name: `--${string}`, fallbackMs: number): number {
  const v = motionToken(name, "");
  const n = parseFloat(v);
  if (Number.isNaN(n)) return fallbackMs;
  return v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : n;
}

/**
 * The segmented pill's motion blur (.cb-seg__pill) for a pointer-driven move: it follows the pill's speed. The slide is
 * ease-out, so it's fastest at the start: the blur peaks early and is gone by the time the pill is ~95% there.
 * Reduced motion: nothing.
 */
export function pillBlur(el: HTMLElement | null | undefined) {
  if (!el?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([{ filter: "blur(0px)" }, { filter: "blur(1.5px)", offset: 0.12 }, { filter: "blur(0px)", offset: 0.5 }, { filter: "blur(0px)" }],
    { duration: motionMs("--dur-move", 300), easing: "linear" });
}
