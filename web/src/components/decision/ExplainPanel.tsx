import { AlertCircle, BookOpen } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, explain } from "../../api/client";
import type { AnalyzeResult, ExplainResponse, Lang } from "../../api/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { Skeleton } from "../ui/Skeleton";
import { providerLabel } from "../../utils/formatters";

const LANGS: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "kn", label: "Kannada" },
];

export function ExplainPanel({ result }: { result: AnalyzeResult }) {
  const [lang, setLang] = useState<Lang>("en");
  const [data, setData] = useState<ExplainResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadExplanation = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await explain({ result, language: lang });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load explanation.");
    } finally {
      setLoading(false);
    }
  }, [result, lang]);

  useEffect(() => {
    void loadExplanation();
  }, [loadExplanation]);

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">Explain in plain words</h2>
          {data && data.guardrail.passed && (
            <Chip tone="neutral">{providerLabel(data.provider)}</Chip>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-[10px] bg-[var(--surface-2)] p-1 border border-[var(--hairline)]">
          {LANGS.map((l) => (
            <button
              key={l.value}
              type="button"
              onClick={() => setLang(l.value)}
              className={`px-2.5 py-1 rounded-[7px] text-[12px] font-medium cursor-pointer transition-colors ${
                lang === l.value
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      )}

      {error && !loading && (
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-[13px] text-[var(--danger-text)]">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <Button size="sm" variant="secondary" onClick={() => void loadExplanation()}>
            Retry
          </Button>
        </div>
      )}

      {data && !loading && !error && !data.guardrail.passed && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--caution)]/35 bg-[var(--caution)]/8 px-4 py-3 text-[13px] text-[var(--ink)]"
        >
          <span>
            The explanation was held back because it failed the number check (every number must come
            from the calculation). The figures above are correct.
          </span>
          <Button size="sm" variant="secondary" onClick={() => void loadExplanation()}>
            Try again
          </Button>
        </div>
      )}

      {data && !loading && !error && data.guardrail.passed && (
        <div className="space-y-3">
          <p className="text-[16px] font-medium text-[var(--ink)]">{data.headline}</p>
          <ul className="space-y-1.5 list-disc pl-5 text-[14px] leading-[22px] text-[var(--muted)]">
            {data.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
