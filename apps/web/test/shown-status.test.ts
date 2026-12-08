import { describe, expect, it } from "vitest";
import { shownStatus } from "../components/StatusChip.tsx";

const c = (status: "UPCOMING" | "BOUNCED" | "CASHED" | "EXPIRED", lastRevert: string | null = null) =>
  ({ status, dueAt: "2026-12-07T16:19:00.000Z", expiresAt: "2026-12-07T16:24:00.000Z", lastRevert });
const t = (iso: string) => new Date(iso).getTime();

describe("shownStatus", () => {
  it("keeps Upcoming before the date", () => expect(shownStatus(c("UPCOMING"), t("2026-12-07T16:18:59Z"))).toBe("UPCOMING"));
  it("shows Due inside the cash window, even before the cashier tick runs", () => expect(shownStatus(c("UPCOMING"), t("2026-12-07T16:20:00Z"))).toBe("DUE"));
  it("shows the window passed once it has closed uncashed", () => expect(shownStatus(c("UPCOMING"), t("2026-12-07T16:25:00Z"))).toBe("LAPSED"));
  it("never overrides a status the API has moved on", () => expect(shownStatus(c("CASHED"), t("2026-12-07T16:25:00Z"))).toBe("CASHED"));
  it("waits for the clock before deciding (server render)", () => expect(shownStatus(c("UPCOMING"), 0)).toBe("UPCOMING"));

  describe("when the registry refuses it (a revoked agent wallet)", () => {
    const due = t("2026-12-07T16:20:00Z"), closed = t("2026-12-07T16:25:00Z");
    it("shows Can't be cashed, not Due now", () => expect(shownStatus(c("UPCOMING", "BadChequeSignature"), due)).toBe("REFUSED"));
    it("also after a bounce", () => expect(shownStatus(c("BOUNCED", "BadChequeSignature"), due)).toBe("REFUSED"));
    it("shows the window passed once it has closed", () => expect(shownStatus(c("UPCOMING", "BadChequeSignature"), closed)).toBe("LAPSED"));
    it("keeps a bounced cheque Bounced without a revert", () => expect(shownStatus(c("BOUNCED"), due)).toBe("BOUNCED"));
    it("leaves Expired to the API", () => expect(shownStatus(c("EXPIRED", "BadChequeSignature"), closed)).toBe("EXPIRED"));
  });
});
