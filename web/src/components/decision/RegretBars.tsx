import { motion, useReducedMotion } from "framer-motion";
import type { AnalyzeResult } from "../../api/types";
import { formatINRPerKg } from "../../utils/formatters";
import { AnimatedNumber } from "../ui/AnimatedNumber";
import { Card } from "../ui/Card";

export function RegretBars({ result }: { result: AnalyzeResult }) {
  const prefersReduced = useReducedMotion();
  const bounded = result.costs.filter((c) => c.max_regret !== null);
  const maxRegretVal = Math.max(1, ...bounded.map((c) => c.max_regret ?? 0));
  const pickId = result.interim_pick?.quote_id ?? null;

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
          Worst-case overpayment (max regret)
        </h2>
        <p className="text-[13px] text-[var(--muted)]">
          Maximum extra Rs/kg you could pay if you picked this supplier today.
        </p>
      </div>

      <div className="space-y-3">
        {bounded.map((c) => {
          const regret = c.max_regret ?? 0;
          const pct = Math.min(100, (regret / maxRegretVal) * 100);
          const isPick = c.quote_id === pickId;

          return (
            <div key={c.quote_id} className="space-y-1">
              <div className="flex items-center justify-between text-[13px]">
                <span
                  className={isPick ? "font-semibold text-[var(--ink)]" : "text-[var(--muted)]"}
                >
                  {c.supplier_name} {isPick ? "(Interim pick)" : ""}
                </span>
                <AnimatedNumber
                  value={regret}
                  format={formatINRPerKg}
                  className={
                    isPick ? "font-semibold text-[var(--accent-text)]" : "text-[var(--ink)]"
                  }
                />
              </div>
              <div className="h-2.5 w-full rounded-full bg-[var(--surface-2)] border border-[var(--hairline)] overflow-hidden">
                <motion.div
                  initial={prefersReduced ? false : { width: 0 }}
                  animate={{ width: `${Math.max(regret > 0 ? 4 : 0, pct)}%` }}
                  transition={
                    prefersReduced
                      ? { duration: 0.15 }
                      : { type: "spring", stiffness: 260, damping: 28 }
                  }
                  className={`h-full rounded-full ${
                    isPick ? "bg-[var(--accent)]" : "bg-[var(--muted)]/50"
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
