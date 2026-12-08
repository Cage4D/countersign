import { describe, expect, it } from "vitest";
import type { DrillResponse } from "@chequebook/shared";
import { loadDemo, loadPresenter, saveDemo, savePresenter } from "../lib/demo-session.ts";

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
}
const drill: DrillResponse = {
  merchantId: 1, attacker: "0x9b72836534b6852b24680a756418ac6557dddea7", payoutUnchanged: true,
  results: [{ attack: "forged-pq-signature", status: "reverted", revertError: "BadPQSignature" } as DrillResponse["results"][number]],
};

describe("demo session", () => {
  it("returns nothing for a book it hasn't seen, or without storage", () => {
    expect(loadDemo(memoryStore(), "book1")).toEqual({});
    expect(loadDemo(null, "book1")).toEqual({});
    expect(() => saveDemo(null, "book1", { baseline: null })).not.toThrow();
  });
  it("keeps the baseline notice and the drill per book, merging saves", () => {
    const s = memoryStore();
    saveDemo(s, "book1", { baseline: "0xabc" });
    saveDemo(s, "book1", { drill });
    saveDemo(s, "book2", { baseline: null });
    expect(loadDemo(s, "book1")).toEqual({ baseline: "0xabc", drill });
    expect(loadDemo(s, "book2")).toEqual({ baseline: null });
  });
  it("ignores garbage it didn't write", () => {
    const s = memoryStore();
    s.m.set("cb-demo:book:book1", "not json");
    expect(loadDemo(s, "book1")).toEqual({});
    s.m.set("cb-demo:book:book1", JSON.stringify({ baseline: 7, drill: { results: "nope" } }));
    expect(loadDemo(s, "book1")).toEqual({});
  });
  it("survives storage that throws (quota, privacy mode)", () => {
    const bad = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("quota"); } };
    expect(loadDemo(bad, "book1")).toEqual({});
    expect(() => saveDemo(bad, "book1", { drill })).not.toThrow();
    expect(loadPresenter(bad)).toBe(false);
    expect(() => savePresenter(bad, true)).not.toThrow();
  });
  it("remembers presenter mode for the tab", () => {
    const s = memoryStore();
    expect(loadPresenter(s)).toBe(false);
    savePresenter(s, true);
    expect(loadPresenter(s)).toBe(true);
    savePresenter(s, false);
    expect(loadPresenter(s)).toBe(false);
  });
});
