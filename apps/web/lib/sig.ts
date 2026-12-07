import { parseSignature, type Hex } from "viem";

/** {v,r,s} with v as 27/28, the form the API and the registry expect (spec §5.1). */
export function toVRS(signature: Hex): { v: number; r: Hex; s: Hex } {
  const p = parseSignature(signature);
  const v = p.v !== undefined ? Number(p.v) : p.yParity + 27;
  return { v: v < 27 ? v + 27 : v, r: p.r, s: p.s };
}
