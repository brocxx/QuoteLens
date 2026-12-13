import { motion, useReducedMotion } from "framer-motion";
import { FileSearch } from "lucide-react";
import { memo, useState } from "react";
import type { AnalyzeResult, Provenance } from "../../api/types";
import { formatExclusionReason, formatINRPerKg, formatRangePerKg } from "../../utils/formatters";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { Segmented } from "../ui/Segmented";

type IntervalStripProps = {
  result: AnalyzeResult;
  onSelectProvenance?: (prov: Provenance, fieldLabel: string) => void;
};

export const IntervalStrip = memo(function IntervalStrip({
  result,
  onSelectProvenance,
}: IntervalStripProps) {
  const prefersReduced = useReducedMotion();
  const [viewMode, setViewMode] = useState<"delivered" | "sticker">("delivered");
  const [activeId, setActiveId] = useState<string | null>(null);

  const getStickerRange = (quoteId: string) => {
    const costItem = result.costs.find((c) => c.quote_id === quoteId);
    const priceInput = costItem?.inputs_used.find((u) => u.field === "price");
    return priceInput ? { lo: priceInput.lo, hi: priceInput.hi } : null;
  };

  const allRanges = result.costs
    .map((c) => (viewMode === "delivered" ? c.cost : getStickerRange(c.quote_id)))
    .filter((r): r is { lo: number; hi: number } => r !== null);

  const allVals = allRanges.flatMap((r) => [r.lo, r.hi]);
  const minVal = allVals.length > 0 ? Math.min(...allVals) : 0;
  const maxVal = allVals.length > 0 ? Math.max(...allVals) : 100;
  const rawSpan = Math.max(2, maxVal - minVal);
  const pad = Math.max(1, Math.ceil(rawSpan * 0.15));
  const axisMin = Math.max(0, Math.floor(minVal - pad));
  const axisMax = Math.ceil(maxVal + pad);
  const axisSpan = Math.max(1, axisMax - axisMin);

  const toPct = (val: number) => ((val - axisMin) / axisSpan) * 100;

  // Tick marks every ₹1 when span <= 24, else clean integer steps
  const tickStep = axisSpan <= 20 ? 1 : axisSpan <= 50 ? 5 : Math.ceil(axisSpan / 8);
  const ticks: number[] = [];
  for (let t = axisMin; t <= axisMax; t += tickStep) {
    ticks.push(t);
  }

  const pickId = result.interim_pick?.quote_id ?? null;
  const pickCost = result.costs.find((c) => c.quote_id === pickId)?.cost ?? null;

  // Cheapest sticker vs safest pick insight (straight from AnalyzeResult)
  const stickerPairs = result.costs
    .map((c) => ({ quote: c, sticker: getStickerRange(c.quote_id) }))
    .filter((x) => x.sticker !== null);
  const cheapestSticker =
    stickerPairs.length > 0
      ? stickerPairs.reduce((best, cur) => (cur.sticker!.lo < best.sticker!.lo ? cur : best))
      : null;

  return (
    <Card elevated className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-4">
        <div>
          <p className="micro-label">
            {viewMode === "delivered"
              ? "LANDED COST INTERVALS · ₹/KG"
              : "STICKER PRICE ONLY · ₹/KG"}
          </p>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)] mt-0.5">
            {viewMode === "delivered"
              ? "Delivered cost comparison"
              : "Apparent ranking by sticker price"}
          </h2>
        </div>

        <Segmented
          ariaLabel="Sticker price vs delivered cost"
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "sticker", label: "Sticker price" },
            { value: "delivered", label: "Delivered cost" },
          ]}
        />
      </div>

      {/* Calibrated axis + vertical gridlines (no full-width grey tracks) */}
      <div className="relative pt-6 pb-2 space-y-2">
        {/* Vertical gridlines */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute inset-y-6 left-[188px] right-[124px] pointer-events-none"
        >
          {ticks.map((t) => (
            <div
              key={t}
              style={{ left: `${toPct(t)}%` }}
              className="absolute inset-y-0 border-l border-[var(--hairline)]"
            />
          ))}
        </div>

        {/* Pick worst-case marker */}
        {viewMode === "delivered" && pickCost && (
          <div
            aria-hidden="true"
            style={{ left: `calc(188px + (100% - 312px) * ${toPct(pickCost.hi) / 100})` }}
            className="hidden sm:block absolute top-1 bottom-7 border-l border-dashed border-[var(--accent)] z-10 pointer-events-none"
          >
            <span className="absolute -top-1 -translate-x-1/2 px-2 py-0.5 rounded bg-[var(--accent)]/14 text-[var(--accent)] text-[11px] font-medium tabular-nums whitespace-nowrap">
              {pickId}: ₹{pickCost.hi}
            </span>
          </div>
        )}

        {result.costs.map((c) => {
          const stickerRange = getStickerRange(c.quote_id);
          const activeRange = viewMode === "delivered" ? c.cost : stickerRange;
          const isPick =
            viewMode === "delivered"
              ? c.quote_id === pickId
              : cheapestSticker?.quote.quote_id === c.quote_id;
          const isDominated = viewMode === "delivered" && c.status === "dominated";
          const isExcluded = viewMode === "delivered" && c.status === "excluded";
          const isExact =
            activeRange !== null && Math.abs(activeRange.hi - activeRange.lo) < 0.0001;
          const isHovered = activeId === c.quote_id;

          return (
            <div
              key={c.quote_id}
              className="relative grid grid-cols-1 sm:grid-cols-[176px_1fr_112px] items-center gap-3 min-h-[56px] border-b border-[var(--hairline)]/60 last:border-b-0 py-1.5"
              onMouseEnter={() => setActiveId(c.quote_id)}
              onMouseLeave={() => setActiveId(null)}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[14px] font-medium text-[var(--ink)] truncate">
                  {c.supplier_name}
                </span>
                {viewMode === "delivered" ? (
                  <>
                    {isPick && <Chip tone="accent">Pick</Chip>}
                    {isDominated && c.dominated_by && (
                      <Chip tone="neutral">Dom. by {c.dominated_by}</Chip>
                    )}
                    {isExcluded && <Chip tone="danger">Excluded</Chip>}
                  </>
                ) : (
                  isPick && <Chip tone="positive">Cheapest</Chip>
                )}
              </div>

              <button
                type="button"
                onFocus={() => setActiveId(c.quote_id)}
                onBlur={() => setActiveId(null)}
                aria-label={`${c.supplier_name}: ${
                  activeRange ? formatRangePerKg(activeRange.lo, activeRange.hi) : "excluded"
                }`}
                className="relative h-9 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-[8px]"
              >
                {activeRange && isExact && (
                  <motion.div
                    layout
                    initial={prefersReduced ? false : { scale: 0.5, opacity: 0 }}
                    animate={{
                      left: `${toPct(activeRange.lo)}%`,
                      scale: 1,
                      opacity: isDominated ? 0.45 : 1,
                    }}
                    transition={
                      prefersReduced
                        ? { duration: 0.15 }
                        : { type: "spring", stiffness: 260, damping: 28 }
                    }
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-4 w-4 rotate-45 rounded-[3px] ${
                      isPick
                        ? viewMode === "sticker"
                          ? "bg-[var(--positive)] shadow-[0_0_0_4px_rgba(21,128,61,0.18)]"
                          : "bg-[var(--accent)] shadow-[0_0_0_4px_rgba(10,92,255,0.18)]"
                        : "bg-[var(--ink)]/70"
                    }`}
                  />
                )}

                {activeRange && !isExact && (
                  <motion.div
                    layout
                    initial={prefersReduced ? false : { opacity: 0 }}
                    animate={{
                      left: `${toPct(activeRange.lo)}%`,
                      width: `${Math.max(2.5, toPct(activeRange.hi) - toPct(activeRange.lo))}%`,
                      opacity: isDominated ? 0.45 : 1,
                    }}
                    transition={
                      prefersReduced
                        ? { duration: 0.15 }
                        : { type: "spring", stiffness: 260, damping: 28 }
                    }
                    className={`absolute top-1.5 bottom-1.5 rounded-full border ${
                      isPick
                        ? "border-[var(--accent)] shadow-[0_0_0_3px_rgba(10,92,255,0.14)]"
                        : "border-[var(--caution)]"
                    }`}
                    style={{
                      background: isDominated
                        ? "repeating-linear-gradient(-45deg, transparent, transparent 4px, rgba(128,128,128,0.22) 4px, rgba(128,128,128,0.22) 8px)"
                        : isPick
                          ? "linear-gradient(90deg, rgba(10,92,255,0.18), rgba(10,92,255,0.34))"
                          : "linear-gradient(90deg, rgba(180,83,9,0.16), rgba(180,83,9,0.34))",
                    }}
                  />
                )}

                {isExcluded && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full border border-dashed border-[var(--danger)]/50 text-[12px] text-[var(--muted)]">
                    Excluded: {c.exclusion_reasons.map(formatExclusionReason).join(", ")}
                  </span>
                )}
              </button>

              <div className="text-[13px] font-medium tabular-nums sm:text-right text-[var(--ink)]">
                {activeRange ? formatRangePerKg(activeRange.lo, activeRange.hi) : "—"}
              </div>

              {isHovered && c.cost && (
                <div
                  role="tooltip"
                  className="sm:col-span-3 z-20 rounded-[var(--radius-sm)] border border-[var(--hairline-strong)] bg-[var(--surface)] shadow-[var(--shadow-md)] p-4 text-[13px] space-y-3"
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
                      <div className="rounded-[8px] bg-[var(--surface-sunken)] p-2.5 border border-[var(--hairline)] tabular-nums">
                        <p className="font-medium text-[var(--ink)] mb-1">
                          Best case ({formatINRPerKg(c.cost.lo)})
                        </p>
                        <p className="text-[var(--muted)] m-0">
                          Price ₹{c.at_lo.price} + Freight ₹{c.at_lo.freight} + Tax ₹
                          {c.at_lo.tax_effect} + Terms ₹{c.at_lo.terms_effect}
                        </p>
                      </div>
                      <div className="rounded-[8px] bg-[var(--surface-sunken)] p-2.5 border border-[var(--hairline)] tabular-nums">
                        <p className="font-medium text-[var(--ink)] mb-1">
                          Worst case ({formatINRPerKg(c.cost.hi)})
                        </p>
                        <p className="text-[var(--muted)] m-0">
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
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-sunken)] border border-[var(--hairline)] text-[11px] text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          <FileSearch className="h-3 w-3 text-[var(--accent)]" />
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

        {/* Axis tick labels */}
        <div className="hidden sm:block relative h-5 ml-[188px] mr-[124px]">
          {ticks
            .filter((_, idx) => ticks.length <= 12 || idx % 2 === 0 || idx === ticks.length - 1)
            .map((t) => (
              <span
                key={t}
                style={{ left: `${toPct(t)}%` }}
                className="absolute -translate-x-1/2 text-[11px] tabular-nums text-[var(--muted)]"
              >
                ₹{t}
              </span>
            ))}
        </div>
      </div>

      {cheapestSticker &&
        result.interim_pick &&
        cheapestSticker.quote.quote_id !== result.interim_pick.quote_id &&
        cheapestSticker.quote.max_regret !== null && (
          <p className="text-[13px] text-[var(--muted)] border-t border-[var(--hairline)] pt-3 m-0">
            Cheapest sticker ({cheapestSticker.quote.quote_id}) could cost up to{" "}
            <strong className="text-[var(--ink)] tabular-nums">
              {formatINRPerKg(cheapestSticker.quote.max_regret)}
            </strong>{" "}
            more than the safest pick ({result.interim_pick.quote_id}).
          </p>
        )}
    </Card>
  );
});
