import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AnalyzeRequest, AnalyzeResult } from "../../api/types";
import { formatCompactNumber } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

type WhatIfScrubberProps = {
  request: AnalyzeRequest;
  result: AnalyzeResult;
  onSimulate: (modifiedReq: AnalyzeRequest) => void;
  onReset: () => void;
  isSimulated: boolean;
};

export function WhatIfScrubber({
  request,
  result,
  onSimulate,
  onReset,
  isSimulated,
}: WhatIfScrubberProps) {
  const clar = result.clarifications[0];
  const [sliderVal, setSliderVal] = useState<number>(() =>
    clar ? (clar.current_interval.lo + clar.current_interval.hi) / 2 : 0,
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clarLo = clar?.current_interval.lo;
  const clarHi = clar?.current_interval.hi;
  useEffect(() => {
    if (clarLo !== undefined && clarHi !== undefined) {
      setSliderVal((clarLo + clarHi) / 2);
    }
  }, [clar?.quote_id, clar?.field, clarLo, clarHi]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!clar) return null;

  const { lo, hi } = clar.current_interval;
  const span = Math.max(0.01, hi - lo);
  const thresholdPct =
    clar.flip_threshold !== null
      ? Math.min(100, Math.max(0, ((clar.flip_threshold - lo) / span) * 100))
      : null;

  const handleChange = (val: number) => {
    setSliderVal(val);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const nextReq = structuredClone(request);
      const q = nextReq.quotes.find((item) => item.quote_id === clar.quote_id);
      if (!q) return;

      if (clar.field === "freight" && q.freight) {
        q.freight.value.lo = val;
        q.freight.value.hi = val;
      } else if (clar.field === "price") {
        q.price.value.lo = val;
        q.price.value.hi = val;
      } else if (clar.field === "gst_rate_pct" && q.gst_rate_pct) {
        q.gst_rate_pct.lo = val;
        q.gst_rate_pct.hi = val;
      } else if (clar.field === "payment_days" && q.payment_days) {
        q.payment_days.lo = val;
        q.payment_days.hi = val;
      }
      onSimulate(nextReq);
    }, 250);
  };

  return (
    <Card className="space-y-4 bg-[var(--surface-2)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span className="text-[14px] font-medium text-[var(--ink)]">
            What-if simulation (not saved)
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[14px] font-semibold text-[var(--accent-text)] tabular-nums">
            {clar.supplier_name} {clar.field}: {formatCompactNumber(sliderVal)}
          </span>
          {isSimulated && (
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={onReset}
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      <div className="relative pt-5 pb-1">
        {thresholdPct !== null && clar.flip_threshold !== null && (
          <div
            style={{ left: `${thresholdPct}%` }}
            className="absolute top-0 -translate-x-1/2 text-[11px] font-medium text-[var(--caution-text)] tabular-nums whitespace-nowrap pointer-events-none"
          >
            break-even {formatCompactNumber(clar.flip_threshold)}
          </div>
        )}
        <input
          type="range"
          min={lo}
          max={hi}
          step={span <= 20 ? 0.5 : 1}
          value={sliderVal}
          aria-label={`What-if ${clar.supplier_name} ${clar.field}`}
          onChange={(e) => handleChange(Number(e.target.value))}
          className="w-full accent-[var(--accent)] cursor-pointer"
        />
        <div className="flex justify-between text-[11px] text-[var(--muted)] tabular-nums mt-1">
          <span>{formatCompactNumber(lo)}</span>
          <span>{formatCompactNumber(hi)}</span>
        </div>
      </div>
    </Card>
  );
}
