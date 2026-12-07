import { describe, expect, it } from "vitest";
import { shownStatus } from "../components/StatusChip.tsx";

const c = (status: "UPCOMING" | "CASHED") => ({ status, dueAt: "2026-12-07T16:19:00.000Z", expiresAt: "2026-12-07T16:24:00.000Z" });
const t = (iso: string) => new Date(iso).getTime();

describe("shownStatus", () => {
  it("keeps Upcoming before the date", () => expect(shownStatus(c("UPCOMING"), t("2026-12-07T16:18:59Z"))).toBe("UPCOMING"));
  it("shows Due inside the cash window, even before the cashier tick runs", () => expect(shownStatus(c("UPCOMING"), t("2026-12-07T16:20:00Z"))).toBe("DUE"));
  it("shows the window passed once it has closed uncashed", () => expect(shownStatus(c("UPCOMING"), t("2026-12-07T16:25:00Z"))).toBe("LAPSED"));
  it("never overrides a status the API has moved on", () => expect(shownStatus(c("CASHED"), t("2026-12-07T16:25:00Z"))).toBe("CASHED"));
  it("waits for the clock before deciding (server render)", () => expect(shownStatus(c("UPCOMING"), 0)).toBe("UPCOMING"));
});
