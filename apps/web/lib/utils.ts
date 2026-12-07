import { cx } from "./cx.ts";

/** shadcn's class joiner, so components/ui pieces work unchanged. Same as cx (no tailwind-merge needed here). */
export const cn = cx;
