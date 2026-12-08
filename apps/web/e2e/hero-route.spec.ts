import { expect, test } from "@playwright/test";

/**
 * The hero's route line (SealSets): it should leave the cheque as soon as the cheque is in, and every frame it's drawn
 * on should already have the final shape (no offset that snaps into place once the animation ends).
 */
type Frame = { t: number; d: string | null; shown: boolean; frac: number; chequeIn: boolean; js: boolean };

for (const [name, width, hover] of [["desktop", 1280, false], ["phone", 390, false], ["desktop, pointer over the cheque (hover tilt)", 1280, true]] as const) {
test(`${name}: the route draws on its final path from the first frame, right after the cheque is in`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    const w = window as any;
    w.__frames = [] as Frame[];
    const tick = () => {
      const p = document.querySelector<SVGPathElement>(".cb-sets__route");
      const c = document.querySelector<HTMLElement>(".cb-sets__cheque");
      if (p && c) {
        const len = parseFloat(p.style.strokeDasharray) || 0, off = parseFloat(p.style.strokeDashoffset);
        w.__frames.push({
          t: performance.now(), d: p.getAttribute("d"), shown: p.style.opacity === "1",
          frac: len ? 1 - (Number.isFinite(off) ? off : len) / len : 0,
          chequeIn: parseFloat(getComputedStyle(c).opacity) >= 0.99,
          js: !!document.querySelector(".cb-sets.is-js"),
        });
      }
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // A first visit: the web fonts arrive after the animation has started (they swap in, moving the payee and the chip).
  await page.route(/\.woff2$/, async r => { await new Promise(res => setTimeout(res, 1200)); await r.continue(); });
  await page.goto("/");
  if (hover) { const b = await page.locator(".cb-sets__cheque").boundingBox(); for (let i = 0; i < 12; i++) { await page.mouse.move(b!.x + 40 + i * 25, b!.y + 20 + i * 6); await page.waitForTimeout(40); } }
  await page.locator(".cb-sets__replay:not([disabled])").waitFor();
  // Done: the badge is in and the route is fully drawn.
  await expect.poll(() => page.evaluate(() => (window as any).__frames.at(-1)?.frac ?? 0), { timeout: 20_000 }).toBeGreaterThan(0.999);
  await page.waitForTimeout(500); // fonts, late layout: let the final geometry settle
  const finalD = await page.locator(".cb-sets__route").getAttribute("d");
  const frames: Frame[] = await page.evaluate(() => { (window as any).__stop = true; return (window as any).__frames; });

  const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const want = nums(finalD!);
  const drawn = frames.filter(f => f.shown && f.frac > 0.001);
  expect(drawn.length).toBeGreaterThan(5);
  for (const f of drawn) {
    const got = nums(f.d!);
    // ≤ 1 px: a real layout move while it draws (the web font swapping in moves the payee line by 1 px at phone
    // width) is followed within a frame. The bug this guards against was a 3–4 px offset held until the end.
    const off = Math.max(...want.map((v, i) => Math.abs(v - (got[i] ?? Infinity))));
    expect(off, `route drawn ${(f.frac * 100).toFixed(0)}% on a path ${off.toFixed(1)}px off its final shape`).toBeLessThanOrEqual(1);
  }

  // It leaves the cheque promptly: drawing within 4 rendered frames of the cheque being fully in with the timeline
  // running. Frames, not ms: a dev-server hydration stall (no frames at all for 100+ ms) isn't the animation's delay.
  const ready = frames.findIndex(f => f.chequeIn && f.js);
  const first = frames.indexOf(drawn[0]!);
  expect(first - ready, "frames from the cheque being in to the line starting").toBeLessThanOrEqual(4);
  expect(drawn[0]!.frac, "the line's first frame").toBeLessThan(0.1);
  // And it never jumps: no frame draws more than 7% of the line (a 24 ms step at the fastest point of the ease).
  for (let k = 1; k < drawn.length; k++) {
    expect(drawn[k]!.frac - drawn[k - 1]!.frac, `jump at ${(drawn[k]!.frac * 100).toFixed(0)}%`).toBeLessThan(0.07);
  }
});
}
