import { ArrowRight, CheckCircle2, MessageSquare } from "lucide-react";
import type { AnalyzeResult } from "../../api/types";
import { formatINRPerKg } from "../../utils/formatters";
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
  const top = result.clarifications[0];
  const pick = result.interim_pick;

  if (!top && result.stable && pick) {
    return (
      <Card
        elevated
        className="border-[var(--positive)]/35 bg-[var(--positive)]/6 space-y-3"
      >
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-[var(--positive)]" />
          <Chip tone="positive">Decision is stable</Chip>
        </div>
        <h2 className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          {pick.supplier_name} is the confirmed pick
        </h2>
        <p className="text-[15px] text-[var(--muted)]">
          No open unknown can change this decision. Final worst-case regret:{" "}
          <strong className="text-[var(--ink)] tabular-nums">
            {formatINRPerKg(pick.max_regret)}
          </strong>
          .
        </p>
      </Card>
    );
  }

  if (!top) {
    return (
      <Card className="space-y-2">
        <h2 className="text-[20px] font-semibold text-[var(--ink)]">No clarification available</h2>
        <p className="text-[14px] text-[var(--muted)]">
          Verify excluded suppliers or unbounded unknowns below to continue.
        </p>
      </Card>
    );
  }

  const currentRegret = pick?.max_regret ?? top.residual_regret_if_resolved + top.regret_reduction;

  return (
    <Card elevated className="relative border-[var(--accent)]/35 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chip tone="accent" icon={<MessageSquare className="h-3 w-3" />}>
          Ask this one question (#1)
        </Chip>
        <div className="flex items-center gap-2 text-[13px] tabular-nums">
          <span className="text-[var(--muted)]">Worst-case regret:</span>
          <AnimatedNumber value={currentRegret} format={formatINRPerKg} className="font-semibold" />
          <ArrowRight className="h-3.5 w-3.5 text-[var(--positive)]" />
          <AnimatedNumber
            value={top.residual_regret_if_resolved}
            format={formatINRPerKg}
            className="font-semibold text-[var(--positive)]"
          />
        </div>
      </div>

      <h2 className="text-[22px] sm:text-[26px] leading-[32px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
        Ask {top.supplier_name}: {fieldPromptLabel(top.field)}
      </h2>

      <p className="text-[15px] leading-[22px] text-[var(--muted)]">{top.flip_note}</p>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <span className="text-[12px] text-[var(--muted)] tabular-nums">
          Current interval: {top.current_interval.lo} to {top.current_interval.hi}
          {top.flip_threshold !== null ? ` · Break-even at ${top.flip_threshold}` : ""}
        </span>
        <Button size="md" onClick={onDraftMessage} icon={<MessageSquare className="h-4 w-4" />}>
          Draft the message
        </Button>
      </div>
    </Card>
  );
}
