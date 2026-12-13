import { motion, useReducedMotion } from "framer-motion";
import { FileSearch } from "lucide-react";
import { memo, useState } from "react";
import type { AnalyzeResult, Provenance } from "../../api/types";
import { formatINRPerKg, formatRangePerKg } from "../../utils/formatters";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";

type IntervalStripProps = {
  result: AnalyzeResult;
  onSelectProvenance?: (prov: Provenance, fieldLabel: string) => void;
};

function niceStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const normalised = raw / magnitude;
  const factor = normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10;
  return factor * magnitude;
}

export const IntervalStrip = memo(function IntervalStrip({
  result,
  onSelectProvenance,
}: IntervalStripProps) {
  const prefersReduced = useReducedMotion();
  const [activeId, setActiveId] = useState<string | null>(null);

  const boundedCosts = result.costs.filter((c) => c.cost !== null);
  const allVals = boundedCosts.flatMap((c) => (c.cost ? [c.cost.lo, c.cost.hi] : []));
  const minVal = allVals.length > 0 ? Math.min(...allVals) : 0;
  const maxVal = allVals.length > 0 ? Math.max(...allVals) : 100;
  const rawSpan = Math.max(1, maxVal - minVal);
  const pad = Math.max(1, rawSpan * 0.15);
  // Round axis ends to a "nice" step (1, 2, 5 x 10^k) so tick labels read ₹64, ₹66... not ₹65.3.
  const step = niceStep((maxVal + pad - Math.max(0, minVal - pad)) / 4);
  const axisMin = Math.max(0, Math.floor((minVal - pad) / step) * step);
  const axisMax = Math.ceil((maxVal + pad) / step) * step;
  const axisSpan = Math.max(step, axisMax - axisMin);

  const toPct = (val: number) => ((val - axisMin) / axisSpan) * 100;

  const pickId = result.interim_pick?.quote_id ?? null;
  const pickCost = result.costs.find((c) => c.quote_id === pickId)?.cost ?? null;

  const ticks: number[] = [];
  for (let v = axisMin; v <= axisMax + step / 2; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }

  return (
    <Card elevated className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Delivered cost intervals (INR/kg)
          </h2>
          <p className="text-[13px] text-[var(--muted)]">
            Hover or focus any supplier bar for component breakdown and source provenance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <Chip tone="accent">Pick</Chip>
          <Chip tone="neutral">Candidate</Chip>
          <Chip tone="caution">Dominated</Chip>
        </div>
      </div>

      <div className="relative pt-5 pb-2 space-y-4">
        {pickCost && (
          <div
            aria-hidden="true"
            // Track column = grid [170px 1fr 120px] with 12px gaps: it starts at 182px and ends 132px
            // before the right edge. Position within the track so the line meets the pick's worst case.
            style={{ left: `calc(182px + (100% - 314px) * ${toPct(pickCost.hi) / 100})` }}
            className="hidden sm:block absolute top-0 bottom-6 border-l border-dashed border-[var(--accent)]/60 z-10 pointer-events-none"
          >
            <span className="absolute -top-1 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[var(--accent)]/12 text-[var(--accent-text)] text-[11px] font-medium tabular-nums whitespace-nowrap">
              {pickId}: ₹{pickCost.hi}
            </span>
          </div>
        )}

        {result.costs.map((c) => {
          const isPick = c.quote_id === pickId;
          const isDominated = c.status === "dominated";
          const isExcluded = c.status === "excluded";
          const isExact = c.cost !== null && Math.abs(c.cost.hi - c.cost.lo) < 0.0001;
          const isHovered = activeId === c.quote_id;

          return (
            <div
              key={c.quote_id}
              className="relative grid grid-cols-1 sm:grid-cols-[170px_1fr_120px] items-center gap-3"
              onMouseEnter={() => setActiveId(c.quote_id)}
              onMouseLeave={() => setActiveId(null)}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[14px] font-medium text-[var(--ink)] truncate">
                  {c.supplier_name}
                </span>
                {isPick && <Chip tone="accent">Pick</Chip>}
                {isDominated && c.dominated_by && (
                  <Chip tone="neutral">Dom. by {c.dominated_by}</Chip>
                )}
                {isExcluded && <Chip tone="danger">Excluded</Chip>}
              </div>

              <button
                type="button"
                onFocus={() => setActiveId(c.quote_id)}
                onBlur={() => setActiveId(null)}
                aria-label={`${c.supplier_name}: ${
                  c.cost ? formatRangePerKg(c.cost.lo, c.cost.hi) : "excluded"
                }`}
                className={`relative h-8 rounded-full border text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                  isExcluded
                    ? "border-dashed border-[var(--danger)]/50 bg-[var(--surface-2)]/50"
                    : "border-[var(--hairline)] bg-[var(--surface-2)]"
                }`}
              >
                {c.cost && isExact && (
                  <motion.div
                    initial={prefersReduced ? false : { scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: isDominated ? 0.45 : 1 }}
                    transition={
                      prefersReduced
                        ? { duration: 0.15 }
                        : { type: "spring", stiffness: 260, damping: 28 }
                    }
                    style={{ left: `${toPct(c.cost.lo)}%` }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-4 w-4 rotate-45 rounded-[3px] ${
                      isPick
                        ? "bg-[var(--accent)] shadow-[0_0_0_4px_rgba(0,113,227,0.20)]"
                        : "bg-[var(--ink)]/70"
                    }`}
                  />
                )}

                {c.cost && !isExact && (
                  <motion.div
                    initial={prefersReduced ? false : { width: 0, opacity: 0 }}
                    animate={{
                      left: `${toPct(c.cost.lo)}%`,
                      width: `${Math.max(2, toPct(c.cost.hi) - toPct(c.cost.lo))}%`,
                      opacity: isDominated ? 0.4 : 1,
                    }}
                    transition={
                      prefersReduced
                        ? { duration: 0.15 }
                        : { type: "spring", stiffness: 260, damping: 28 }
                    }
                    className={`absolute top-1.5 bottom-1.5 rounded-full border ${
                      isPick
                        ? "bg-[var(--accent)]/25 border-[var(--accent)] shadow-[0_0_0_3px_rgba(0,113,227,0.14)]"
                        : "bg-[var(--ink)]/15 border-[var(--ink)]/40"
                    }`}
                    style={
                      isDominated
                        ? {
                            backgroundImage:
                              "repeating-linear-gradient(-45deg, transparent, transparent 4px, rgba(128,128,128,0.22) 4px, rgba(128,128,128,0.22) 8px)",
                          }
                        : undefined
                    }
                  />
                )}

                {isExcluded && (
                  <span className="absolute inset-0 flex items-center px-3 text-[12px] text-[var(--muted)]">
                    Excluded: {c.exclusion_reasons.join(", ")}
                  </span>
                )}
              </button>

              <div className="text-[13px] font-medium tabular-nums sm:text-right text-[var(--ink)]">
                {c.cost ? formatRangePerKg(c.cost.lo, c.cost.hi) : "—"}
              </div>

              {isHovered && c.cost && (
                <div
                  role="tooltip"
                  className="sm:col-span-3 z-20 rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--shadow-md)] p-4 text-[13px] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink)]">
                      {c.supplier_name} breakdown
                    </span>
                    <span className="text-[var(--muted)] tabular-nums">
                      Max regret: {c.max_regret !== null ? formatINRPerKg(c.max_regret) : "—"}
                    </span>
                  </div>

                  {c.at_lo && c.at_hi && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                      <div className="rounded-[8px] bg-[var(--surface-2)] p-2.5 border border-[var(--hairline)] tabular-nums">
                        <p className="font-medium text-[var(--ink)] mb-1">
                          Best case ({formatINRPerKg(c.cost.lo)})
                        </p>
                        <p className="text-[var(--muted)]">
                          Price ₹{c.at_lo.price} + Freight ₹{c.at_lo.freight} + Tax ₹
                          {c.at_lo.tax_effect} + Terms ₹{c.at_lo.terms_effect}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-[var(--surface-2)] p-2.5 border border-[var(--hairline)] tabular-nums">
                        <p className="font-medium text-[var(--ink)] mb-1">
                          Worst case ({formatINRPerKg(c.cost.hi)})
                        </p>
                        <p className="text-[var(--muted)]">
                          Price ₹{c.at_hi.price} + Freight ₹{c.at_hi.freight} + Tax ₹
                          {c.at_hi.tax_effect} + Terms ₹{c.at_hi.terms_effect}
                        </p>
                      </div>
                    </div>
                  )}

                  {c.inputs_used.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-[var(--muted)] mr-1">Sources:</span>
                      {c.inputs_used.map((inp) => (
                        <button
                          key={`${c.quote_id}-${inp.field}`}
                          type="button"
                          onClick={() =>
                            onSelectProvenance?.(
                              inp.provenance,
                              `${c.supplier_name} · ${inp.field}`,
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-2)] border border-[var(--hairline)] text-[11px] text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          <FileSearch className="h-3 w-3 text-[var(--accent-text)]" />
                          {inp.field}: {inp.provenance.ref}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <div className="hidden sm:flex justify-between text-[11px] text-[var(--muted)] tabular-nums pt-1 pl-[182px] pr-[132px]">
          {ticks.map((t) => (
            <span key={t}>₹{t}</span>
          ))}
        </div>
      </div>
    </Card>
  );
});
