import { describe, expect, it } from "vitest";
import { ChainMismatchError, UserRejectedRequestError } from "viem";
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

describe("wallet errors (spec §10, wallet subsection)", () => {
  const rpc = (code: number, message = "x") => Object.assign(new Error(message), { code });
  /** wagmi and viem wrap the provider's error; the code can sit several causes deep. */
  const wrapped = (inner: unknown) => Object.assign(new Error("Request failed"), { name: "ConnectorError", cause: Object.assign(new Error("rpc"), { cause: inner }) });
  const cases: [string, unknown, string, string][] = [
    ["4001 user rejected", rpc(4001), "USER_REJECTED", "Cancelled."],
    ["ethers-style ACTION_REJECTED", Object.assign(new Error("no"), { code: "ACTION_REJECTED" }), "USER_REJECTED", "Cancelled."],
    ["4100 unauthorized", wrapped(rpc(4100)), "WALLET_UNAUTHORIZED", "Your wallet hasn't given this site access to that account. Reconnect it in your wallet, then try again."],
    ["4200 unsupported method", rpc(4200), "WALLET_UNSUPPORTED", "Your wallet can't do this. Try MetaMask or Rabby."],
    ["4900 disconnected", wrapped(rpc(4900)), "WALLET_DISCONNECTED", "Your wallet is disconnected. Unlock it or reconnect, then try again."],
    ["4901 chain disconnected", rpc(4901), "CHAIN_DISCONNECTED", "Your wallet isn't connected to Aevum right now. Switch to Aevum (44005), then try again."],
    ["4902 chain not added", wrapped(rpc(4902, "Unrecognized chain ID")), "CHAIN_UNKNOWN", "Your wallet doesn't know Aevum yet. Add Aevum (44005) in your wallet, or approve adding it when asked."],
    ["-32002 request already pending", wrapped(rpc(-32002, "Request of type 'wallet_requestPermissions' already pending")), "WALLET_REQUEST_PENDING", "Your wallet already has a request waiting. Open your wallet to finish or close it, then try again."],
    ["insufficient funds for gas", wrapped(rpc(-32000, "insufficient funds for gas * price + value")), "INSUFFICIENT_GAS", "Your wallet doesn't have enough tQDAY to pay the gas for this."],
    ["chain mismatch", new ChainMismatchError({ chain: { id: 1, name: "Ethereum" } as never, currentChainId: 44005 }), "WRONG_CHAIN", "Your wallet is on another network. Switch to Aevum (44005)."],
    ["wagmi connector chain mismatch", Object.assign(new Error("mismatch"), { name: "ConnectorChainMismatchError" }), "WRONG_CHAIN", "Your wallet is on another network. Switch to Aevum (44005)."],
  ];
  for (const [what, err, code, message] of cases) {
    it(`${what} → ${code}`, () => {
      const d = describeError(err);
      expect(d.code).toBe(code);
      expect(d.message).toBe(message);
      expect(d.message).not.toMatch(/something went wrong/i);
    });
  }
  it("rejections and pending requests are neutral, the rest are errors", () => {
    expect(describeError(rpc(4001)).tone).toBe("neutral");
    expect(describeError(rpc(-32002)).tone).toBe("neutral");
    expect(describeError(rpc(4900)).tone).toBe("error");
  });
  it("an unknown error is still the generic line, not raw text", () => {
    expect(describeError(new Error("kaboom 0xdeadbeef")).message).toBe("Something went wrong. Try again.");
  });
});
