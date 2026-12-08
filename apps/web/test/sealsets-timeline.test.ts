import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { END, T } from "../components/SealSets.tsx";

const root = join(__dirname, "..");

describe("SealSets timeline", () => {
  it("has no still stretch: every beat starts well before the beats before it have settled", () => {
    const beats = Object.entries(T).sort((a, b) => a[1][0] - b[1][0]);
    let settledAt = 0;
    for (const [name, [a, b]] of beats.slice(1)) {
      settledAt = Math.max(settledAt, ...beats.filter(([, r]) => r[0] < a).map(([, r]) => r[1]));
      // The eases are slow at the ends, so beats that merely touch read as a pause.
      expect(settledAt - a, `${name} starts ${a - settledAt}ms after the earlier beats end`).toBeGreaterThanOrEqual(150);
      expect(b).toBeLessThanOrEqual(END);
    }
    expect(Math.max(...beats.map(([, r]) => r[1]))).toBe(END);
  });

  it("the CSS opening beat is generated from the current script", () => {
    const out = execFileSync(process.execPath, [join(root, "scripts/sealsets-fan-css.mjs")], { encoding: "utf8" });
    expect(readFileSync(join(root, "styles/sealsets-fan.css"), "utf8")).toBe(out);
  });
});
