import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";

export type ButtonVariant = "primary" | "navy" | "secondary";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent-yellow)] text-[var(--ink-primary)] hover:bg-[var(--accent-yellow-hover)] active:bg-[#d9a71a] border border-transparent",
  navy: "bg-[var(--brand-navy)] text-[var(--ink-inverse)] hover:bg-[#1e3454] active:bg-[#0d1829] border border-transparent",
  secondary:
    "bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-muted)] active:bg-[#eae5d8]",
};

const BASE_CLASSES =
  "min-h-[44px] px-5 rounded-[10px] inline-flex items-center justify-center gap-2 font-sans text-[14px] leading-[20px] font-semibold transition-colors disabled:opacity-60";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

type ButtonLinkProps =
  | ({
      variant?: ButtonVariant;
      to: LinkProps["to"];
      href?: never;
      className?: string;
      children: ReactNode;
    } & Omit<LinkProps, "to" | "className" | "children">)
  | ({
      variant?: ButtonVariant;
      href: string;
      to?: never;
      className?: string;
      children: ReactNode;
    } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "className" | "children">);

export function ButtonLink(props: ButtonLinkProps) {
  const { variant = "primary", className = "", children } = props;
  const classes = `${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${className}`.trim();

  if ("to" in props && props.to !== undefined) {
    const { variant: _v, className: _c, children: _ch, to, ...linkProps } = props;
    return (
      <Link to={to} className={classes} {...linkProps}>
        {children}
      </Link>
    );
  }

  const { variant: _v, className: _c, children: _ch, href, ...anchorProps } = props;
  return (
    <a href={href} className={classes} {...anchorProps}>
      {children}
    </a>
  );
}

