import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, MessageSquare } from "lucide-react";
import type { AnalyzeResult } from "../../api/types";
import { formatCompactNumber, formatINRPerKg } from "../../utils/formatters";
import { AnimatedNumber } from "../ui/AnimatedNumber";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";

type OneQuestionCardProps = {
  result: AnalyzeResult;
  onDraftMessage?: () => void;
};

function fieldPromptLabel(field: "price" | "freight" | "gst_rate_pct" | "payment_days"): string {
  switch (field) {
    case "freight":
      return "what is your exact freight per kg to our factory?";
    case "price":
      return "what is your confirmed unit price?";
    case "gst_rate_pct":
      return "what is the exact GST percentage?";
    case "payment_days":
      return "how many days of payment credit can you offer?";
  }
}

export function OneQuestionCard({ result, onDraftMessage }: OneQuestionCardProps) {
  const prefersReduced = useReducedMotion();
  const top = result.clarifications[0];
  const pick = result.interim_pick;

  if (!top && result.stable && pick) {
    return (
      <Card
        elevated
        className="border-[var(--positive)]/40 bg-[var(--positive)]/6 space-y-4 overflow-hidden"
      >
        <div className="flex items-center gap-3">
          <div className="relative h-10 w-10 flex items-center justify-center">
            {!prefersReduced && (
              <motion.span
                initial={{ scale: 0.7, opacity: 0.7 }}
                animate={{ scale: 1.5, opacity: 0 }}
                transition={{ duration: 0.9, ease: "easeOut" }}
                className="absolute inset-0 rounded-full border-2 border-[var(--positive)]"
              />
            )}
            <svg
              viewBox="0 0 28 28"
              className="h-8 w-8 text-[var(--positive)]"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="14"
                cy="14"
                r="12"
                stroke="currentColor"
                strokeWidth="1.75"
                opacity="0.3"
              />
              <motion.path
                d="M9 14.5l3.5 3.5L19.5 10"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={prefersReduced ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
              />
            </svg>
          </div>
          <Chip tone="positive">Decision is stable</Chip>
        </div>

        <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          Decision is stable: {pick.supplier_name}
        </h2>
        <p className="text-[14px] leading-[21px] text-[var(--muted)] m-0">
          You can&apos;t overpay by more than{" "}
          <strong className="text-[var(--ink)] tabular-nums">
            {formatINRPerKg(pick.max_regret)}
          </strong>{" "}
          within the stated bounds.
        </p>
      </Card>
    );
  }

  if (!top) {
    return (
      <Card className="space-y-2">
        <h2 className="text-[18px] font-semibold text-[var(--ink)]">No clarification available</h2>
        <p className="text-[14px] text-[var(--muted)] m-0">
          Verify excluded suppliers or unbounded unknowns below to continue.
        </p>
      </Card>
    );
  }

  const currentRegret = pick?.max_regret ?? top.residual_regret_if_resolved + top.regret_reduction;
  const { lo, hi } = top.current_interval;
  const span = Math.max(0.01, hi - lo);
  const thresholdPct =
    top.flip_threshold !== null
      ? Math.min(100, Math.max(0, ((top.flip_threshold - lo) / span) * 100))
      : null;

  return (
    <Card elevated className="relative border-[var(--accent)]/40 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chip tone="accent" icon={<MessageSquare className="h-3 w-3" />}>
          One question (#1)
        </Chip>
        <div className="flex items-center gap-1.5 text-[12px] tabular-nums">
          <AnimatedNumber value={currentRegret} format={formatINRPerKg} className="font-semibold" />
          <ArrowRight className="h-3 w-3 text-[var(--positive)]" />
          <AnimatedNumber
            value={top.residual_regret_if_resolved}
            format={formatINRPerKg}
            className="font-semibold text-[var(--positive)]"
          />
        </div>
      </div>

      <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
        Ask {top.supplier_name}: {fieldPromptLabel(top.field)}
      </h2>

      {/* Mini break-even scale */}
      <div className="rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] border border-[var(--hairline)] p-3.5 space-y-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--muted)]">Unknown interval</span>
          {top.flip_threshold !== null && (
            <span className="font-semibold text-[var(--caution)] tabular-nums">
              Break-even ₹{formatCompactNumber(top.flip_threshold)}/kg
            </span>
          )}
        </div>
        <div className="relative h-3 flex items-center">
          <div className="w-full h-1.5 rounded-full bg-[var(--caution)]/25 border border-[var(--caution)]/45" />
          {thresholdPct !== null && (
            <div
              style={{ left: `${thresholdPct}%` }}
              className="absolute -translate-x-1/2 h-3.5 w-0.5 bg-[var(--ink)]"
            />
          )}
        </div>
        <div className="flex justify-between text-[11px] tabular-nums text-[var(--muted)]">
          <span>{formatCompactNumber(lo)}</span>
          <span>{formatCompactNumber(hi)}</span>
        </div>
      </div>

      <p className="text-[13px] leading-[20px] text-[var(--muted)] m-0">{top.flip_note}</p>

      <div className="relative">
        {!prefersReduced && (
          <span
            aria-hidden="true"
            className="absolute -inset-0.5 rounded-[12px] border border-[var(--accent)]/35 animate-pulse pointer-events-none"
          />
        )}
        <Button
          size="md"
          onClick={onDraftMessage}
          icon={<MessageSquare className="h-4 w-4" />}
          className="relative w-full"
        >
          Draft the message
        </Button>
      </div>
    </Card>
  );
}
