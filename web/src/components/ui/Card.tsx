import type { HTMLAttributes, ReactNode } from "react";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  elevated?: boolean;
  padding?: "sm" | "md" | "lg";
  children: ReactNode;
};

const padMap = {
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

export function Card({
  elevated = false,
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`bg-[var(--surface)] border border-[var(--hairline)] rounded-[var(--radius-md)] ${
        elevated ? "shadow-[var(--shadow-md)]" : "shadow-[var(--shadow-sm)]"
      } ${padMap[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
