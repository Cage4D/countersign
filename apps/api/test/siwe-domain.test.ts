import { describe, expect, it } from "vitest";
import { siweDomainAllowed, siweDomainHint } from "../src/common/siwe-domain.ts";

const FRONT = "https://countersign-web.vercel.app", API = "countersign-api.vercel.app";
const BOTH = "https://countersign-web.vercel.app, https://chequebook-web.vercel.app";
const LOCALS = ["localhost:3000", "localhost", "127.0.0.1:3000", "[::1]:3000"];

describe("siweDomainAllowed", () => {
  it("accepts the deployed frontend and the API's own host", () => {
    expect(siweDomainAllowed("countersign-web.vercel.app", FRONT, API)).toBe(true);
    expect(siweDomainAllowed(API, FRONT, API)).toBe(true);
  });
  it("accepts every frontend in a comma-separated FRONTEND_ORIGIN (the old link during a rename)", () => {
    expect(siweDomainAllowed("countersign-web.vercel.app", BOTH, API)).toBe(true);
    expect(siweDomainAllowed("chequebook-web.vercel.app", BOTH, API)).toBe(true);
    expect(siweDomainAllowed("evil.example", BOTH, API)).toBe(false);
    expect(siweDomainHint(BOTH, API)).toBe("countersign-web.vercel.app, chequebook-web.vercel.app, countersign-api.vercel.app");
  });
  it("refuses a local dev frontend unless ALLOW_LOCAL_SIWE is on", () => {
    for (const d of LOCALS) expect(siweDomainAllowed(d, FRONT, API)).toBe(false);
    for (const d of LOCALS) expect(siweDomainAllowed(d, FRONT, API, false)).toBe(false);
  });
  it("accepts a local dev frontend on any port when ALLOW_LOCAL_SIWE is on", () => {
    for (const d of LOCALS) expect(siweDomainAllowed(d, FRONT, API, true)).toBe(true);
  });
  it("refuses anything else, including look-alikes, even with the flag on", () => {
    for (const d of ["evil.example", "localhost.evil.example", "evil.example:3000", "localhost:3000.evil.example", "countersign-web.vercel.app.evil.example"]) {
      expect(siweDomainAllowed(d, FRONT, API, true)).toBe(false);
    }
  });
  it("the error names localhost only when it's allowed", () => {
    expect(siweDomainHint(FRONT, API)).toBe("countersign-web.vercel.app, countersign-api.vercel.app");
    expect(siweDomainHint(FRONT, API, true)).toBe("countersign-web.vercel.app, countersign-api.vercel.app, localhost");
  });
});
