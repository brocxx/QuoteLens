import { useRef, useState, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  elevated?: boolean;
  variant?: "raised" | "sunken";
  spotlight?: boolean;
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
  variant = "raised",
  spotlight = true,
  padding = "md",
  className = "",
  children,
  onMouseMove,
  ...rest
}: CardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (spotlight && variant === "raised" && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    onMouseMove?.(e);
  };

  const surfaceCls =
    variant === "sunken"
      ? "bg-[var(--surface-sunken)] border border-[var(--hairline)]"
      : `bg-[var(--surface)] border border-[var(--hairline)] ${
          elevated ? "shadow-[var(--shadow-md)]" : "shadow-[var(--shadow-sm)]"
        }`;

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setPos(null)}
      style={{
        boxShadow: variant === "raised" ? "var(--inner-highlight)" : undefined,
        backgroundImage:
          pos && spotlight && variant === "raised"
            ? `radial-gradient(360px circle at ${pos.x}px ${pos.y}px, var(--spotlight-color), transparent 70%)`
            : undefined,
      }}
      className={`relative rounded-[var(--radius-md)] transition-shadow duration-200 ${surfaceCls} ${padMap[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
