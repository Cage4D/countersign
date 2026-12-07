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
