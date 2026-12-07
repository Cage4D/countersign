import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx.ts";

/**
 * The blueprint grid as a framed stage behind one hero object per page (FE-5: the grid is a stage, not wallpaper).
 * Never put dense text on it.
 */
export function Stage({ children, coord, className, style }: { children: ReactNode; coord?: string; className?: string; style?: CSSProperties }) {
  return (
    <div className={cx("cb-stage cb-grid", className)} style={style}>
      {coord && <span className="cb-stage__coord cb-coord">{coord}</span>}
      {children}
    </div>
  );
}
