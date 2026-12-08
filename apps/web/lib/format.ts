import { getAddress, isAddress } from "viem";
import { aevum } from "@chequebook/shared";

const EXPLORER = aevum.blockExplorers.default.url;
export const explorerTx = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const explorerAddress = (addr: string) => `${EXPLORER}/address/${addr}`;

/** API addresses arrive lowercase: display checksummed. */
export const checksum = (a: string) => (isAddress(a, { strict: false }) ? getAddress(a) : a);
/** `0x7A3f…c91E`: 0x + 4 … 4. */
export const shortAddr = (a: string) => { const c = checksum(a); return c.length > 12 ? `${c.slice(0, 6)}…${c.slice(-4)}` : c; };
/** `0x91c4…7be2` */
export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 6)}…${h.slice(-4)}` : h);
/** Bare 4 … 4 without 0x: SealBadge fingerprint, MICR nonce. `9c41…e07a` */
export const short44 = (h: string) => { const x = h.replace(/^0x/, ""); return `${x.slice(0, 4)}…${x.slice(-4)}`; };
/** KeyCard fingerprint: first 8 in 4-groups … last 6 as 4 + 2. `9c41 b7e2 … 4ce0 7a` */
export const keyFingerprint = (h: string) => {
  const x = h.replace(/^0x/, "").toLowerCase();
  const tail = x.slice(-6);
  return `${x.slice(0, 4)} ${x.slice(4, 8)} … ${tail.slice(0, 4)} ${tail.slice(4)}`;
};

export const gasDisplay = (g: string | number | bigint) => `${BigInt(g).toLocaleString("en-US")} gas`;

/** A time from the API: ISO string, unix seconds (number/bigint/numeric string) or a Date. */
export function toDate(t: string | number | bigint | Date): Date {
  if (t instanceof Date) return t;
  if (typeof t === "bigint") return new Date(Number(t) * 1000);
  if (typeof t === "number") return new Date(t < 1e12 ? t * 1000 : t);
  return /^\d+$/.test(t) ? new Date(Number(t) * 1000) : new Date(t);
}

const two = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** `14:02` (local) */
export const timeHM = (t: Parameters<typeof toDate>[0]) => { const d = toDate(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
/** `14:02:41` (local) */
export const timeHMS = (t: Parameters<typeof toDate>[0]) => { const d = toDate(t); return `${timeHM(d)}:${two(d.getSeconds())}`; };
/** `8 Dec` */
export const dayMonth = (t: Parameters<typeof toDate>[0]) => { const d = toDate(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
/** `8 Dec 2026 · 14:02` (cheque head) */
export const chequeDate = (t: Parameters<typeof toDate>[0]) => { const d = toDate(t); return `${dayMonth(d)} ${d.getFullYear()} · ${timeHM(d)}`; };
/** `8 Dec, 14:02` (rows) */
export const shortDateTime = (t: Parameters<typeof toDate>[0]) => `${dayMonth(t)}, ${timeHM(t)}`;
/** `8 Dec 2026, 14:02:41` (receipt) */
export const longDateTime = (t: Parameters<typeof toDate>[0]) => { const d = toDate(t); return `${dayMonth(d)} ${d.getFullYear()}, ${timeHMS(d)}`; };
export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/**
 * 120 → "2 min", 86400 → "24 h", 90 → "90 s", 5400 → "1 h 30 min", 7 days → "7 days".
 * Never rounds a plan's interval into a different one (5400 s used to read "2 h").
 */
export function duration(sec: number): string {
  if (sec < 120 && sec % 60 !== 0) return `${sec} s`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60), s = sec % 60;
    return s ? `${m} min ${s} s` : `${m} min`;
  }
  if (sec > 86400 && sec % 86400 === 0) return `${sec / 86400} days`;
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return m === 60 ? `${h + 1} h` : m ? `${h} h ${m} min` : `${h} h`;
}

/** "0.50 tUSD8 every 2 min × 3" */
export const planSummary = (p: { amountDisplay: string; interval: number; count: number }, unit = true) =>
  `${p.amountDisplay}${unit ? " tUSD8" : ""} every ${duration(p.interval)} × ${p.count}`;

/**
 * Countdown text. Under an hour `mm:ss`; under a day "in 5 h"; otherwise the date.
 * Past targets read `00:00`.
 */
export function countdownText(targetMs: number, nowMs: number): string {
  const s = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (s < 3600) return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
  if (s < 86400) return `in ${Math.round(s / 3600)} h`;
  return shortDateTime(new Date(targetMs));
}

/** "in 2 min", "in 30 s", "2 min ago" */
export function relative(targetMs: number, nowMs: number): string {
  const s = Math.round((targetMs - nowMs) / 1000), a = Math.abs(s);
  const v = a < 60 ? `${a} s` : a < 3600 ? `${Math.round(a / 60)} min` : a < 86400 ? `${Math.round(a / 3600)} h` : `${Math.round(a / 86400)} d`;
  return s >= 0 ? `in ${v}` : `${v} ago`;
}
