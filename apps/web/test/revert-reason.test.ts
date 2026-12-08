import { describe, expect, it } from "vitest";
import { revertReason } from "../lib/revert-reason.ts";

describe("revertReason", () => {
  it("names a revoked agent wallet, not a lack of funds", () => {
    expect(revertReason("BadChequeSignature")).toBe("The payer's wallet no longer accepts this cheque's signature (agent revoked)");
    expect(revertReason("BadChequeSignature")).not.toMatch(/fund/i);
  });
  it("explains a paused plan", () => expect(revertReason("PlanInactive")).toMatch(/paused/));
  it("falls back to the registry's error name", () => expect(revertReason("Reentrancy")).toBe("The registry refused it (Reentrancy)"));
});
