"use client";
// beui.dev/components/motion/button

import { forwardRef, useEffect, useRef } from "react";
import { motionMs, motionToken } from "@/components/ui/button-metallic-utils/ease";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button-metallic-utils/base";

export interface MetallicButtonProps extends Omit<
  ButtonProps,
  "ripple" | "variant"
> {
  /** Stops the highlight sweep while preserving the chrome rim. */
  paused?: boolean;
}

/**
 * The chrome face holds still. Hovering with a mouse sends one highlight across the face (--dur-sheen, --ease-out);
 * it isn't restarted while it's still crossing, and leaving doesn't play it back. Touch, keyboard focus and reduced
 * motion get no sweep. WAAPI on `translate`, so it stays on the compositor and leaves the skew alone.
 */
export const MetallicButton = forwardRef<
  HTMLButtonElement,
  MetallicButtonProps
>(function MetallicButton(
  {
    size = "md",
    paused = false,
    className,
    children,
    onHoverStart,
    ...rest
  },
  ref,
) {
  const sheen = useRef<HTMLSpanElement>(null);
  const sweep = useRef<Animation | null>(null);
  useEffect(() => () => sweep.current?.cancel(), []);

  const playSheen = () => {
    const el = sheen.current;
    if (paused || !el || typeof el.animate !== "function") return;
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (sweep.current?.playState === "running") return;
    sweep.current = el.animate([{ translate: "0 0" }, { translate: "310% 0" }], {
      duration: motionMs("--dur-sheen", 600),
      easing: motionToken("--ease-out", "cubic-bezier(.23, 1, .32, 1)"),
    });
  };

  return (
    <Button
      ref={ref}
      variant="ghost"
      size={size}
      onHoverStart={(event, info) => {
        playSheen();
        onHoverStart?.(event, info);
      }}
      className={cn(
        "group relative isolate overflow-hidden border-0 bg-transparent text-foreground",
        "hover:bg-transparent hover:text-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "shadow-[0_8px_22px_rgba(0,0,0,0.16)]",
        size === "icon" && "rounded-full",
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-[-18%] z-0 w-[136%] rounded-[inherit] bg-[linear-gradient(105deg,#111_0%,#737373_14%,#fafafa_26%,#525252_38%,#0a0a0a_50%,#a3a3a3_64%,#fff_75%,#404040_87%,#111_100%)]"
      />

      <span
        ref={sheen}
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-[-58%] z-[1] w-[52%] -skew-x-12 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.5)_48%,transparent)] opacity-50 blur-[3px] mix-blend-screen"
      />

      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] z-[2] rounded-[inherit] bg-background/65 transition-[background-color] duration-(--dur-hover) ease-[ease] group-hover:bg-background/50"
      />

      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[2px] z-[3] rounded-[inherit] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-1px_0_rgba(0,0,0,0.16)]"
      />

      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {children}
      </span>
    </Button>
  );
});

export default MetallicButton;
