import type { ReactNode } from "react";

type ChipTone = "neutral" | "accent" | "positive" | "caution" | "danger";

type ChipProps = {
  tone?: ChipTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
};

const toneStyles: Record<ChipTone, string> = {
  neutral: "bg-[var(--surface-sunken)] text-[var(--muted)] border-[var(--hairline)]",
  accent: "bg-[var(--accent)]/12 text-[var(--accent)] border-[var(--accent)]/25",
  positive: "bg-[var(--positive)]/12 text-[var(--positive)] border-[var(--positive)]/25",
  caution: "bg-[var(--caution)]/12 text-[var(--caution)] border-[var(--caution)]/25",
  danger: "bg-[var(--danger)]/12 text-[var(--danger)] border-[var(--danger)]/25",
};

export function Chip({ tone = "neutral", icon, children, className = "" }: ChipProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[12px] leading-[18px] font-medium whitespace-nowrap ${toneStyles[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}
