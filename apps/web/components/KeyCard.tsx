"use client";
import { useEffect, useRef, type RefObject } from "react";
import { IconShieldCheck } from "@tabler/icons-react";
/** ML-DSA-65 public key size (FIPS 204). A literal so the card face never pulls noble onto the main thread. */
const PQ_PK_LENGTH = 1952;
import { keyFingerprint } from "@/lib/format.ts";

type Props = {
  /** keccak256 of the ML-DSA-65 public key. Public data only: the secret key never reaches this component. */
  pqKeyHash: string;
  label: string;
  status?: string;
  /** The caller paints the lattice itself (SealSets animates it in). */
  manualLattice?: boolean;
  canvasRef?: RefObject<HTMLCanvasElement | null>;
  /** manualLattice only: a second canvas under the lattice for a pre-blurred copy (SealSets cross-fades the two). */
  hazeRef?: RefObject<HTMLCanvasElement | null>;
};

export type LatticeDot = { x: number; y: number; r: number; a: number };

/**
 * The card face: one dot per cell of a 10px grid, on or off from the hash bits (MSB first), fading from the lit
 * left edge. Deterministic per key; exposed so <SealSets> can crystallise exactly this lattice.
 */
export function latticeDots(hash: string, width: number, height: number): LatticeDot[] {
  const hex = hash.replace(/^0x/, "");
  const bits: number[] = [];
  for (const ch of hex) { const n = parseInt(ch, 16); for (let b = 3; b >= 0; b--) bits.push((n >> b) & 1); }
  if (!bits.length) return [];
  const pitch = 10, cols = Math.floor(width / pitch), rows = Math.floor(height / pitch);
  const dots: LatticeDot[] = [];
  let k = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const on = bits[k++ % bits.length];
    const fade = Math.max(0, 1 - (x / cols) * 1.4) * (y > rows * 0.5 ? 0.35 : 1);
    dots.push({ x: x * pitch + pitch / 2, y: y * pitch + pitch / 2, r: on ? 1.3 : 0.8, a: (on ? 0.22 : 0.06) * (0.35 + fade) });
  }
  return dots;
}

/** Sizes a canvas to its box at DPR ≤ 2 and returns a context in CSS pixels. */
export function fitCanvas(cv: HTMLCanvasElement): { c: CanvasRenderingContext2D; w: number; h: number } | null {
  const r = cv.getBoundingClientRect();
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(r.width * d);
  cv.height = Math.round(r.height * d);
  const c = cv.getContext("2d");
  if (!c) return null;
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, r.width, r.height);
  return { c, w: r.width, h: r.height };
}

export function paintDots(c: CanvasRenderingContext2D, dots: LatticeDot[]) {
  for (const d of dots) {
    c.fillStyle = `rgba(255,255,255,${d.a})`;
    c.beginPath();
    c.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    c.fill();
  }
}

function drawLattice(cv: HTMLCanvasElement, hash: string) {
  const f = fitCanvas(cv);
  if (f) paintDots(f.c, latticeDots(hash, f.w, f.h));
}

/** The merchant's ML-DSA-65 key card: a glossy bank-card shape with a face drawn from its pqKeyHash. */
export function KeyCard({ pqKeyHash, label, status = "Encrypted · this browser", manualLattice, canvasRef, hazeRef }: Props) {
  const own = useRef<HTMLCanvasElement>(null);
  const cv = canvasRef ?? own;
  useEffect(() => {
    const el = cv.current;
    if (!el || manualLattice) return;
    drawLattice(el, pqKeyHash);
    const ro = new ResizeObserver(() => drawLattice(el, pqKeyHash));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pqKeyHash, manualLattice, cv]);

  const fp = keyFingerprint(pqKeyHash);
  return (
    <div className="cb-key cb-gloss" role="group" aria-label={`ML-DSA-65 key card for ${label}, fingerprint ${fp}`}>
      {hazeRef && <canvas ref={hazeRef} aria-hidden="true" style={{ opacity: 0 }} />}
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
