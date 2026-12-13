import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

type AnimatedNumberProps = {
  value: number;
  format?: (val: number) => string;
  duration?: number;
  className?: string;
};

export function AnimatedNumber({
  value,
  format = (v) => v.toFixed(2),
  duration = 0.45,
  className = "",
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState<number>(value);
  const prevRef = useRef<number>(value);

  useEffect(() => {
    if (prefersReduced) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }
    const from = prevRef.current;
    prevRef.current = value;
    const controls = animate(from, value, {
      duration,
      ease: "easeOut",
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [value, duration, prefersReduced]);

  return <span className={`tabular-nums ${className}`}>{format(display)}</span>;
}
