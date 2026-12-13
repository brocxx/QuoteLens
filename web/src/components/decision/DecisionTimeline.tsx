import { History } from "lucide-react";
import type { DecisionRound } from "../../state/CaseContext";
import { formatINRPerKg } from "../../utils/formatters";
import { Card } from "../ui/Card";

export function DecisionTimeline({ rounds }: { rounds: DecisionRound[] }) {
  if (rounds.length === 0) return null;

  const maxRegret = Math.max(1, ...rounds.map((r) => r.maxRegret));
  const width = 120;
  const height = 28;
  const points =
    rounds.length === 1
      ? `4,${height / 2} ${width - 4},${height / 2}`
      : rounds
          .map((r, idx) => {
            const x = 4 + (idx / (rounds.length - 1)) * (width - 8);
            const y = height - 4 - (r.maxRegret / maxRegret) * (height - 8);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ");

  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">Decision timeline</h2>
        </div>

        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-label="Worst-case regret sparkline across rounds"
          className="text-[var(--accent-text)]"
        >
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points}
          />
        </svg>
      </div>

      <ol className="space-y-2.5 border-l border-[var(--hairline)] ml-2 pl-4">
        {rounds.map((r) => (
          <li key={r.round} className="relative text-[14px]">
            <span
              aria-hidden="true"
              className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] border-2 border-[var(--surface)]"
            />
            <p className="font-medium text-[var(--ink)]">
              Round {r.round}: {r.label}
            </p>
            <p className="text-[13px] text-[var(--muted)] tabular-nums">
              {r.pickQuoteId ? `Pick ${r.pickQuoteId}` : "No pick"} · Worst-case overpayment{" "}
              {formatINRPerKg(r.maxRegret)}
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
