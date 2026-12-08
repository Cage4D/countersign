/**
 * "Now" as the API sees it. Cheque dates are checked against the server's clock (startTime within
 * now − 60 s … now + 30 days), so a device whose clock is off by minutes or hours must not decide them.
 * Every API response's Date header updates the offset; until one arrives this is plain Date.now().
 * The median of the last few readings ignores an odd stale (cached) Date header.
 */
const readings: number[] = [];
let offsetMs = 0;

export function noteServerDate(header: string | null) {
  if (!header) return;
  const t = Date.parse(header);
  if (!Number.isFinite(t)) return;
  readings.push(t + 500 - Date.now()); // the header is truncated to the second: assume mid-second
  if (readings.length > 5) readings.shift();
  const sorted = [...readings].sort((a, b) => a - b);
  offsetMs = sorted[Math.floor(sorted.length / 2)];
}

/** Milliseconds, like Date.now(), on the server's clock. */
export const serverNow = () => Date.now() + offsetMs;
/** Whole seconds on the server's clock. */
export const serverNowSec = () => Math.floor(serverNow() / 1000);
