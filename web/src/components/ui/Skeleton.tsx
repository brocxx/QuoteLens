type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className = "h-5 w-full" }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[8px] bg-[var(--surface-2)] border border-[var(--hairline)] ${className}`}
    />
  );
}
