import { describe, expect, it } from "vitest";
import { REGISTRY } from "@chequebook/shared";
import { checksum, countdownText, duration, keyFingerprint, planSummary, short44, shortAddr } from "@/lib/format.ts";

describe("format", () => {
  it("checksums and shortens addresses 4 … 4", () => {
    expect(shortAddr("0x2eaa68a154b7c8535012b678fd863921b0c84aff")).toBe("0x2eaa…4aff");
    expect(checksum(REGISTRY.toLowerCase())).toBe(REGISTRY);
  });
  it("fingerprints", () => {
    const h = "0x9c41b7e2d05f8a3c6e19f472ab08d5c3e7716b2f94a0c8de5b31f6a2047ce07a";
    expect(short44(h)).toBe("9c41…e07a");
    expect(keyFingerprint(h)).toBe("9c41 b7e2 … 7ce0 7a");
  });
  it("durations from routeDelay and plan intervals", () => {
    expect(duration(120)).toBe("2 min");
    expect(duration(86400)).toBe("24 h");
    expect(duration(300)).toBe("5 min");
    expect(duration(90)).toBe("90 s");
    expect(duration(150)).toBe("2 min 30 s");
    expect(duration(5400)).toBe("1 h 30 min");
    expect(duration(9000)).toBe("2 h 30 min");
    expect(duration(129600)).toBe("36 h");
    expect(duration(7 * 86400)).toBe("7 days");
    expect(planSummary({ amountDisplay: "0.50", interval: 120, count: 3 })).toBe("0.50 tUSD8 every 2 min × 3");
  });
  it("countdown: mm:ss under an hour, 'in N h' under a day", () => {
    expect(countdownText(28_000, 0)).toBe("00:28");
    expect(countdownText(5 * 3600_000, 0)).toBe("in 5 h");
    expect(countdownText(0, 10_000)).toBe("00:00");
  });
});
