import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ds, files, out, transform } from "../scripts/sync-design-system.mjs";

describe("design system copy", () => {
  it("styles/ matches docs/design-system (run `pnpm sync-ds` after editing the design system)", () => {
    for (const [name, src] of Object.entries(files as Record<string, string>)) {
      expect(readFileSync(out + name, "utf8")).toBe(transform(name, readFileSync(ds + src, "utf8")));
    }
  });
  it("drops the external font import (next/font self-hosts)", () => {
    expect(readFileSync(out + "tokens.css", "utf8")).not.toContain("fonts.googleapis");
  });
});
