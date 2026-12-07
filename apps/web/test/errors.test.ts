import { describe, expect, it } from "vitest";
import { UserRejectedRequestError } from "viem";
import { API_ERROR_CODES } from "@chequebook/shared";
import { ApiError } from "@/lib/api.ts";
import { describeError, errorCopy } from "@/lib/errors.ts";

describe("error copy (spec §10)", () => {
  it("maps every API code to plain copy, never raw text or 'quantum-proof'", () => {
    for (const code of API_ERROR_CODES) {
      const d = errorCopy(code, { message: "x" });
      expect(d.message.length).toBeGreaterThan(5);
      expect(d.message.toLowerCase()).not.toContain("quantum-proof");
    }
  });
  it("uses the spec's wording", () => {
    expect(errorCopy("INVALID_SIGNATURE").message).toMatch(/Aevum \(44005\)/);
    expect(errorCopy("BOOK_EXISTS").action).toBe("open-book");
    expect(errorCopy("FAUCET_USED").message).toBe("This address already received test funds.");
    expect(errorCopy("CANCEL_NOT_ALLOWED", { status: "CASHED" }).message).toBe("This cheque already moved on (it's cashed). Refreshing.");
    expect(errorCopy("DRILL_UNAVAILABLE").message).toBe("The service is busy. Try again shortly.");
  });
  it("treats a wallet rejection as a neutral 'Cancelled'", () => {
    const d = describeError(new UserRejectedRequestError(new Error("no")));
    expect(d).toMatchObject({ message: "Cancelled.", tone: "neutral" });
  });
  it("describes ApiError by code", () => {
    expect(describeError(new ApiError("RATE_LIMITED", "slow down", 429)).message).toBe("Too many requests. Wait a few seconds.");
  });
});
