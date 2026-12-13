import { Check } from "lucide-react";

export type WorkflowStep = 1 | 2 | 3 | 4;

const STEPS: { step: WorkflowStep; label: string }[] = [
  { step: 1, label: "Add quotes" },
  { step: 2, label: "Verify" },
  { step: 3, label: "Decide" },
  { step: 4, label: "Ask" },
];

export function StepRail({ current }: { current: WorkflowStep }) {
  return (
    <nav aria-label="Comparison workflow" className="border-b border-[var(--hairline)] pb-4 mb-6">
      <ol className="flex flex-wrap items-center gap-2 sm:gap-4 list-none p-0 m-0">
        {STEPS.map((s, idx) => {
          const done = s.step < current;
          const active = s.step === current;
          return (
            <li key={s.step} className="flex items-center gap-2 sm:gap-3">
              <span
                className={`inline-flex items-center justify-center h-6 w-6 rounded-full text-[11px] font-semibold tabular-nums border transition-colors ${
                  done
                    ? "bg-[var(--positive)]/15 border-[var(--positive)]/35 text-[var(--positive)]"
                    : active
                      ? "bg-[var(--accent)] border-transparent text-[var(--accent-ink)]"
                      : "bg-[var(--surface-sunken)] border-[var(--hairline)] text-[var(--muted)]"
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : s.step}
              </span>
              <span
                className={`text-[13px] font-medium ${
                  active ? "text-[var(--ink)]" : "text-[var(--muted)]"
                }`}
              >
                {s.label}
              </span>
              {idx < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block w-6 h-px bg-[var(--hairline)]"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
