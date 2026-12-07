"use client";
import Link from "next/link";
import { m as motion, type HTMLMotionProps } from "motion/react";
import { forwardRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The plain button MetallicButton builds on: a motion.button (so it can take hover handlers), or a Next link
 * styled the same when `href` is set. Sizes match the design system's controls (44 px, 36 px small).
 */
export type ButtonProps = Omit<HTMLMotionProps<"button">, "children"> & {
  children?: ReactNode;
  variant?: "default" | "ghost";
  size?: "sm" | "md" | "lg" | "icon";
  /** Accepted for API parity; not used. */
  ripple?: boolean;
  /** Renders a link instead of a button. */
  href?: string;
  /** With href: open in a new tab. */
  external?: boolean;
};

const MotionLink = motion.create(Link);

const SIZES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-[var(--control-h-s)] px-4",
  md: "h-[var(--control-h)] px-[22px]",
  lg: "h-12 px-7 text-[15px]",
  icon: "size-[var(--control-h)] p-0",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "default", size = "md", ripple: _ripple, href, external, className, type = "button", ...rest },
  ref,
) {
  const cls = cn(
    "inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-pill",
    "font-medium text-[13px] leading-[18px] no-underline",
    // Press: pointer only (a keyboard press is :focus-visible), never when disabled; none under reduced motion.
    "transition-transform duration-(--dur-press) ease-(--ease-out)",
    "motion-safe:not-disabled:not-aria-disabled:not-focus-visible:active:scale-[.97]",
    "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
    variant === "default" && "border border-line-strong",
    SIZES[size],
    className,
  );
  if (href) {
    const linkRest = rest as unknown as Omit<HTMLMotionProps<"a">, "ref">;
    return external
      ? <motion.a className={cls} href={href} target="_blank" rel="noreferrer" {...linkRest} />
      : <MotionLink className={cls} href={href} {...linkRest} />;
  }
  return <motion.button ref={ref} type={type} className={cls} {...rest} />;
});
