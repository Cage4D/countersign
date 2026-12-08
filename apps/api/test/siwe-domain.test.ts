import { describe, expect, it } from "vitest";
import { siweDomainAllowed, siweDomainHint } from "../src/common/siwe-domain.ts";

const FRONT = "https://chequebook-web.vercel.app", API = "chequebook-api.vercel.app";
const LOCALS = ["localhost:3000", "localhost", "127.0.0.1:3000", "[::1]:3000"];

describe("siweDomainAllowed", () => {
  it("accepts the deployed frontend and the API's own host", () => {
    expect(siweDomainAllowed("chequebook-web.vercel.app", FRONT, API)).toBe(true);
    expect(siweDomainAllowed(API, FRONT, API)).toBe(true);
  });
  it("refuses a local dev frontend unless ALLOW_LOCAL_SIWE is on", () => {
    for (const d of LOCALS) expect(siweDomainAllowed(d, FRONT, API)).toBe(false);
    for (const d of LOCALS) expect(siweDomainAllowed(d, FRONT, API, false)).toBe(false);
  });
  it("accepts a local dev frontend on any port when ALLOW_LOCAL_SIWE is on", () => {
    for (const d of LOCALS) expect(siweDomainAllowed(d, FRONT, API, true)).toBe(true);
  });
  it("refuses anything else, including look-alikes, even with the flag on", () => {
    for (const d of ["evil.example", "localhost.evil.example", "evil.example:3000", "localhost:3000.evil.example", "chequebook-web.vercel.app.evil.example"]) {
      expect(siweDomainAllowed(d, FRONT, API, true)).toBe(false);
    }
  });
  it("the error names localhost only when it's allowed", () => {
    expect(siweDomainHint(FRONT, API)).toBe("chequebook-web.vercel.app, chequebook-api.vercel.app");
    expect(siweDomainHint(FRONT, API, true)).toBe("chequebook-web.vercel.app, chequebook-api.vercel.app, localhost");
  });
});
