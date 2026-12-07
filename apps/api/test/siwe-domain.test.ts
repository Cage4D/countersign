import { describe, expect, it } from "vitest";
import { siweDomainAllowed } from "../src/common/siwe-domain.ts";

const FRONT = "https://chequebook-web.vercel.app", API = "chequebook-api.vercel.app";

describe("siweDomainAllowed", () => {
  it("accepts the deployed frontend and the API's own host", () => {
    expect(siweDomainAllowed("chequebook-web.vercel.app", FRONT, API)).toBe(true);
    expect(siweDomainAllowed(API, FRONT, API)).toBe(true);
  });
  it("accepts a local dev frontend on any port", () => {
    for (const d of ["localhost:3000", "localhost", "127.0.0.1:3000", "[::1]:3000"]) expect(siweDomainAllowed(d, FRONT, API)).toBe(true);
  });
  it("refuses anything else, including look-alikes", () => {
    for (const d of ["evil.example", "localhost.evil.example", "evil.example:3000", "localhost:3000.evil.example", "chequebook-web.vercel.app.evil.example"]) {
      expect(siweDomainAllowed(d, FRONT, API)).toBe(false);
    }
  });
});
