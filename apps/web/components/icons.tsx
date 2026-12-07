import type { CSSProperties } from "react";
import type { Icon as TablerIcon } from "@tabler/icons-react";
import { cx } from "@/lib/cx.ts";

/** Tabler outline icon at the size the surrounding cb-* class sets (font-size), always decorative. */
export function Icon({ as: I, className, style }: { as: TablerIcon; className?: string; style?: CSSProperties }) {
  return <I size="1em" stroke={1.75} className={cx("cb-icon", className)} style={style} aria-hidden="true" focusable="false" />;
}

export function Spinner({ size }: { size?: number }) {
  return <span className="cb-spin cb-icon" style={size ? { width: size, height: size } : undefined} aria-hidden="true" />;
}
