import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/cx.ts";
import { Spinner } from "./icons.tsx";

type Common = {
  /** primary: the single glossy action per screen. outline: secondary. ghost: tertiary. */
  variant?: "primary" | "outline" | "ghost";
  size?: "md" | "sm";
  /** Shows a spinner; the label should say what's happening ("Signing cheque 2 of 3"). */
  busy?: boolean;
  icon?: ReactNode;
  children: ReactNode;
};

export type ButtonProps = Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;
export type ButtonLinkProps = Common & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children"> & { href: string; external?: boolean };

const classes = (variant: Common["variant"] = "outline", size: Common["size"] = "md", extra?: string) =>
  cx("cb-btn", variant === "primary" && "cb-btn--primary", variant === "ghost" && "cb-btn--ghost", size === "sm" && "cb-btn--sm", extra);

export function Button({ variant, size, busy, icon, children, className, type = "button", disabled, ...rest }: ButtonProps) {
  return (
    <button type={type} className={classes(variant, size, className)} aria-busy={busy || undefined} disabled={disabled || busy} {...rest}>
      {busy ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, busy, icon, children, className, href, external, ...rest }: ButtonLinkProps) {
  const cls = classes(variant, size, className);
  const inner = <>{busy ? <Spinner /> : icon}{children}</>;
  if (external) return <a className={cls} href={href} target="_blank" rel="noreferrer" {...rest}>{inner}</a>;
  return <Link className={cls} href={href} {...rest}>{inner}</Link>;
}
