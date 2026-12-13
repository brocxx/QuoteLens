import { Copy, FolderOpen, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import requestV1Json from "../api/fixtures/analyze.request.v1.json";
import resultV1Json from "../api/fixtures/analyze.result.v1.json";
import type { AnalyzeRequest, AnalyzeResult } from "../api/types";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { useToast } from "../components/ui/Toast";
import { useCases, type CaseRecord, type CaseStatus } from "../state/CaseContext";

const reqV1 = requestV1Json as AnalyzeRequest;
const resV1 = resultV1Json as AnalyzeResult;

function statusChip(status: CaseStatus) {
  switch (status) {
    case "needs_verification":
      return <Chip tone="caution">Needs verification</Chip>;
    case "waiting_for_reply":
      return <Chip tone="accent">Waiting for reply</Chip>;
    case "stable":
      return <Chip tone="positive">Stable</Chip>;
  }
}

function MiniStripThumbnail({ result }: { result: AnalyzeResult | null }) {
  if (!result) return null;
  const bounded = result.costs.filter((c) => c.cost !== null);
  if (bounded.length === 0) return null;
  const vals = bounded.flatMap((c) => (c.cost ? [c.cost.lo, c.cost.hi] : []));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1, max - min + 2);
  const toPct = (v: number) => ((v - (min - 1)) / span) * 100;
  const pickId = result.interim_pick?.quote_id ?? null;

  return (
    <div className="w-28 space-y-1 shrink-0" aria-hidden="true">
      {bounded.slice(0, 3).map((c) => {
        const isPick = c.quote_id === pickId;
        const lo = c.cost!.lo;
        const hi = c.cost!.hi;
        const isExact = Math.abs(hi - lo) < 0.01;
        return (
          <div key={c.quote_id} className="relative h-2 rounded-full bg-[var(--surface-sunken)]">
            {isExact ? (
              <span
                style={{ left: `${toPct(lo)}%` }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-full ${
                  isPick ? "bg-[var(--accent)]" : "bg-[var(--muted)]"
                }`}
              />
            ) : (
              <span
                style={{
                  left: `${toPct(lo)}%`,
                  width: `${Math.max(12, toPct(hi) - toPct(lo))}%`,
                }}
                className="absolute inset-y-0 rounded-full bg-[var(--caution)]/70"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function EmptyCasesIllustration() {
  return (
    <svg
      width="96"
      height="56"
      viewBox="0 0 96 56"
      fill="none"
      aria-hidden="true"
      className="mx-auto text-[var(--muted)]"
    >
      <rect
        x="8"
        y="10"
        width="80"
        height="36"
        rx="10"
        stroke="currentColor"
        strokeOpacity="0.25"
      />
      <rect x="20" y="20" width="26" height="4" rx="2" fill="currentColor" fillOpacity="0.3" />
      <rect x="34" y="30" width="38" height="4" rx="2" fill="var(--accent)" fillOpacity="0.5" />
      <circle cx="53" cy="32" r="3" fill="var(--accent)" />
    </svg>
  );
}

export function CasesPage() {
  const navigate = useNavigate();
  const { cases, createCase, deleteCase, duplicateCase } = useCases();
  const { showToast } = useToast();

  const handleLoadWorkedExample = () => {
    const id = `demo-${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    const record: CaseRecord = {
      id,
      createdAt: now,
      updatedAt: now,
      status: "waiting_for_reply",
      materialLabel: reqV1.material_label,
      orderQtyKg: reqV1.order_qty_kg,
      basis: reqV1.basis,
      costOfCapitalPct: reqV1.owner.cost_of_capital_pct_annual,
      itcEligible: reqV1.owner.itc_eligible,
      requiredGrade: reqV1.required_grade ?? null,
      extractedBatch: null,
      analyzeRequest: reqV1,
      analyzeResult: resV1,
      rounds: [
        {
          round: 1,
          label: "Initial quotes + rate card",
          maxRegret: resV1.interim_pick?.max_regret ?? 0,
          pickQuoteId: resV1.interim_pick?.quote_id ?? null,
        },
      ],
    };
    createCase(record);
    navigate(`/case/${id}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="micro-label">SAVED IN BROWSER</p>
          <h1 className="text-[32px] font-semibold tracking-[-0.03em] text-[var(--ink)] mt-1">
            My comparisons
          </h1>
          <p className="text-[15px] text-[var(--muted)] mt-1">
            Stored locally in your browser. Nothing is uploaded or shared externally.
          </p>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate("/new")}>
          New comparison
        </Button>
      </div>

      {cases.length === 0 ? (
        <Card padding="lg" className="text-center space-y-5">
          <EmptyCasesIllustration />
          <div className="space-y-1.5">
            <p className="text-[19px] font-semibold text-[var(--ink)]">No saved comparisons yet</p>
            <p className="text-[14px] text-[var(--muted)] max-w-md mx-auto">
              Paste supplier WhatsApp messages or load the 3-supplier worked example to explore how
              QuoteLens ranks unknowns.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button onClick={() => navigate("/new")}>Compare quotes</Button>
            <Button variant="secondary" onClick={handleLoadWorkedExample}>
              Load the worked example
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {cases.map((c) => {
            const targetRoute =
              c.status === "needs_verification" ? `/case/${c.id}/verify` : `/case/${c.id}`;
            return (
              <Card
                key={c.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-5 min-w-0">
                  <MiniStripThumbnail result={c.analyzeResult} />
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {statusChip(c.status)}
                      <span className="text-[12px] text-[var(--muted)] tabular-nums">
                        {c.orderQtyKg} kg · {c.basis.replace("_", " ")}
                      </span>
                    </div>
                    <Link
                      to={targetRoute}
                      className="block text-[18px] font-semibold text-[var(--ink)] hover:text-[var(--accent)] truncate no-underline"
                    >
                      {c.materialLabel}
                    </Link>
                    <p className="text-[13px] text-[var(--muted)] m-0">
                      {c.analyzeResult?.interim_pick
                        ? `Current pick: ${c.analyzeResult.interim_pick.supplier_name}`
                        : `${c.extractedBatch?.quotes.length ?? 0} extracted quotes`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<FolderOpen className="h-3.5 w-3.5" />}
                    onClick={() => navigate(targetRoute)}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Copy className="h-3.5 w-3.5" />}
                    onClick={() => {
                      duplicateCase(c.id);
                      showToast("Comparison duplicated.", "info");
                    }}
                  >
                    Duplicate
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${c.materialLabel}`}
                    icon={<Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" />}
                    onClick={() => {
                      deleteCase(c.id);
                      showToast("Comparison deleted.", "info");
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
