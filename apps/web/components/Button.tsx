import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/cx.ts";
import { Spinner } from "./icons.tsx";
import MetallicButton, { type MetallicButtonProps } from "./ui/button-metallic.tsx";

type Common = {
  /** primary: the single metallic action per screen (components/ui/button-metallic). outline: secondary. ghost: tertiary. */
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

/** Our props onto MetallicButton's (motion) props: the DOM attributes are the same, only the event types differ. */
const asMetal = (p: object) => p as Omit<MetallicButtonProps, "children">;

export function Button({ variant, size, busy, icon, children, className, type = "button", disabled, ...rest }: ButtonProps) {
  if (variant === "primary") {
    return (
      <MetallicButton {...asMetal(rest)} size={size === "sm" ? "sm" : "md"} type={type} className={className}
        aria-busy={busy || undefined} disabled={disabled || busy}>
        {busy ? <Spinner /> : icon}
        {children}
      </MetallicButton>
    );
  }
  return (
    <button type={type} className={classes(variant, size, className)} aria-busy={busy || undefined} disabled={disabled || busy} {...rest}>
      {busy ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, busy, icon, children, className, href, external, ...rest }: ButtonLinkProps) {
  const inner = <>{busy ? <Spinner /> : icon}{children}</>;
  if (variant === "primary") {
    return <MetallicButton {...asMetal(rest)} href={href} external={external} size={size === "sm" ? "sm" : "md"} className={className}>{inner}</MetallicButton>;
  }
  const cls = classes(variant, size, className);
  if (external) return <a className={cls} href={href} target="_blank" rel="noreferrer" {...rest}>{inner}</a>;
  return <Link className={cls} href={href} {...rest}>{inner}</Link>;
}
