"use client";
import { useEffect, useRef } from "react";
import { IconShieldCheck } from "@tabler/icons-react";
/** ML-DSA-65 public key size (FIPS 204). A literal so the card face never pulls noble onto the main thread. */
const PQ_PK_LENGTH = 1952;
import { keyFingerprint } from "@/lib/format.ts";

type Props = {
  /** keccak256 of the ML-DSA-65 public key. Public data only: the secret key never reaches this component. */
  pqKeyHash: string;
  label: string;
  status?: string;
};

/** Dot lattice from the hash bits on a 10px pitch, fading from the lit left edge (deterministic per key). */
function drawLattice(cv: HTMLCanvasElement, hash: string) {
  const r = cv.getBoundingClientRect();
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = r.width * d;
  cv.height = r.height * d;
  const c = cv.getContext("2d");
  if (!c) return;
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, r.width, r.height);
  const hex = hash.replace(/^0x/, "");
  const bits: number[] = [];
  for (const ch of hex) { const n = parseInt(ch, 16); for (let b = 3; b >= 0; b--) bits.push((n >> b) & 1); }
  if (!bits.length) return;
  const pitch = 10, cols = Math.floor(r.width / pitch), rows = Math.floor(r.height / pitch);
  let k = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const on = bits[k++ % bits.length];
    const fade = Math.max(0, 1 - (x / cols) * 1.4) * (y > rows * 0.5 ? 0.35 : 1);
    c.fillStyle = `rgba(255,255,255,${(on ? 0.22 : 0.06) * (0.35 + fade)})`;
    c.beginPath();
    c.arc(x * pitch + pitch / 2, y * pitch + pitch / 2, on ? 1.3 : 0.8, 0, Math.PI * 2);
    c.fill();
  }
}

/** The merchant's ML-DSA-65 key card: a glossy bank-card shape with a face drawn from its pqKeyHash. */
export function KeyCard({ pqKeyHash, label, status = "Encrypted · this browser" }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    drawLattice(el, pqKeyHash);
    const ro = new ResizeObserver(() => drawLattice(el, pqKeyHash));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pqKeyHash]);

  const fp = keyFingerprint(pqKeyHash);
  return (
    <div className="cb-key cb-gloss" role="group" aria-label={`ML-DSA-65 key card for ${label}, fingerprint ${fp}`}>
      <canvas ref={cv} aria-hidden="true" />
      <div className="cb-key__top">
        <IconShieldCheck size="1em" stroke={1.75} className="cb-key__shield" aria-hidden="true" />
        <span className="cb-key__scheme">ML-DSA-65<br />{PQ_PK_LENGTH} B PUBLIC KEY</span>
      </div>
      <div>
        <div className="cb-key__fp">{fp}</div>
        <div className="cb-key__label"><span>{label}</span><span>{status}</span></div>
      </div>
    </div>
  );
}
