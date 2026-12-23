import { Link } from "react-router-dom";
import brandAppIcon from "../assets/figma/brand-app-icon.svg";

interface BrandLogoProps {
  to?: string;
  className?: string;
}

export function BrandLogo({ to, className = "" }: BrandLogoProps) {
  const content = (
    <>
      <img
        src={brandAppIcon}
        alt=""
        width={32}
        height={32}
        aria-hidden="true"
        className="w-8 h-8 shrink-0 block"
      />
      <span className="font-serif text-[24px] leading-[28px] tracking-[-0.015em] text-[var(--ink-primary)] whitespace-nowrap">
        TandaJaga
      </span>
    </>
  );

  const baseClass = `inline-flex items-center gap-[10px] ${className}`.trim();

  if (to) {
    return (
      <Link
        to={to}
        aria-label="Beranda TandaJaga"
        className={`${baseClass} min-h-[44px] rounded-[8px]`}
      >
        {content}
      </Link>
    );
  }

  return <span className={baseClass}>{content}</span>;
}

