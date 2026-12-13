import type { ReactNode } from "react";

type ContainerProps = {
  children: ReactNode;
  className?: string;
};

export function Container({ children, className = "" }: ContainerProps) {
  return (
    <div className={`w-full max-w-[1240px] mx-auto px-6 lg:px-10 ${className}`}>{children}</div>
  );
}
