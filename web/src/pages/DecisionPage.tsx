import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Printer,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { analyze, ApiClientError } from "../api/client";
import type { AnalyzeRequest, AnalyzeResult, Provenance } from "../api/types";
import { SourcePanel } from "../components/SourcePanel";
import { AuditDrawer } from "../components/decision/AuditDrawer";
import { DecisionTimeline } from "../components/decision/DecisionTimeline";
import { ExplainPanel } from "../components/decision/ExplainPanel";
import { IntervalStrip } from "../components/decision/IntervalStrip";
import { MessageApproval } from "../components/decision/MessageApproval";
import { OneQuestionCard } from "../components/decision/OneQuestionCard";
import { RegretBars } from "../components/decision/RegretBars";
import { ReplyLoopPanel } from "../components/decision/ReplyLoopPanel";
import { WhatIfScrubber } from "../components/decision/WhatIfScrubber";
import { AnimatedNumber } from "../components/ui/AnimatedNumber";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Skeleton } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { useCases } from "../state/CaseContext";
import { formatINRPerKg } from "../utils/formatters";

function formatExclusionReason(code: string): string {
  switch (code) {
    case "unbounded_freight":
      return "freight not stated";
    case "unbounded_gst":
      return "GST % not stated";
    case "unbounded_payment_days":
      return "payment days not stated";
    case "incompatible_spec":
      return "material or grade mismatch";
    case "underspecified_spec":
      return "grade missing";
    case "unit_not_convertible":
      return "unit not convertible to kg";
    default:
      return code.replaceAll("_", " ");
  }
}

export function DecisionPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getCase, updateCase } = useCases();
  const { showToast } = useToast();

  const record = id ? getCase(id) : undefined;

  const [simResult, setSimResult] = useState<AnalyzeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [provModal, setProvModal] = useState<{ prov: Provenance; label: string } | null>(null);
  const simReqCounter = useRef(0);

  if (!record || !record.analyzeRequest || !record.analyzeResult) {
    return (
      <Card className="max-w-xl mx-auto text-center space-y-4">
        <h1 className="text-[24px] font-semibold">Comparison not analyzed yet</h1>
        <p className="text-[15px] text-[var(--muted)]">
          Start a comparison or verify extracted quotes first.
        </p>
        <Link to="/new">
          <Button>Start a new comparison</Button>
        </Link>
      </Card>
    );
  }

  const activeResult = simResult ?? record.analyzeResult;
  const pick = activeResult.interim_pick;
  const excludedQuotes = activeResult.costs.filter((c) => c.status === "excluded");
  const incompatibleItems = activeResult.comparability.filter((c) => c.status === "incompatible");

  const handleSimulate = async (modifiedReq: AnalyzeRequest) => {
    const reqToken = ++simReqCounter.current;
    try {
      const next = await analyze(modifiedReq);
      if (reqToken === simReqCounter.current) {
        setSimResult(next);
      }
    } catch {
      // Ignore transient simulation errors while scrubbing
    }
  };

  const handleResetSim = () => {
    simReqCounter.current += 1;
    setSimResult(null);
  };

  const handleConfirmReplyUpdate = async (upd: {
    quoteId: string;
    field: "price" | "freight" | "gst_rate_pct" | "payment_days";
    lo: number;
    hi: number;
    freightBasis?: "per_kg" | "per_tonne" | "per_order";
    snippet: string;
    roundRef: string;
  }) => {
    const nextReq = structuredClone(record.analyzeRequest!);
    const q = nextReq.quotes.find((item) => item.quote_id === upd.quoteId);
    if (!q) return;

    const prov: Provenance = { kind: "document", ref: upd.roundRef, snippet: upd.snippet };
    if (upd.field === "freight") {
      q.freight = {
        value: { lo: upd.lo, hi: upd.hi, provenance: prov },
        basis: upd.freightBasis ?? q.freight?.basis ?? "per_kg",
      };
    } else if (upd.field === "price") {
      q.price.value = { lo: upd.lo, hi: upd.hi, provenance: prov };
    } else if (upd.field === "gst_rate_pct") {
      q.gst_rate_pct = { lo: upd.lo, hi: upd.hi, provenance: prov };
    } else {
      q.payment_days = { lo: upd.lo, hi: upd.hi, provenance: prov };
    }

    const nextRes = await analyze(nextReq);
    const nextRoundNum = record.rounds.length + 1;
    setSimResult(null);
    setReplyOpen(false);
    setDraftOpen(false);

    updateCase(record.id, {
      analyzeRequest: nextReq,
      analyzeResult: nextRes,
      status: nextRes.stable ? "stable" : "waiting_for_reply",
      rounds: [
        ...record.rounds,
        {
          round: nextRoundNum,
          label: `After ${upd.quoteId}'s ${upd.field} reply`,
          maxRegret: nextRes.interim_pick?.max_regret ?? 0,
          pickQuoteId: nextRes.interim_pick?.quote_id ?? null,
        },
      ],
    });
    showToast(
      nextRes.stable ? "Decision is now stable." : "Quotes recalculated with supplier reply.",
      "success",
    );
  };

  const handleOverrideComparable = async (quoteId: string) => {
    setLoading(true);
    try {
      const nextReq = structuredClone(record.analyzeRequest!);
      const target = nextReq.quotes.find((q) => q.quote_id === quoteId);
      if (target) {
        target.comparability_override = "comparable";
      }
      const nextRes = await analyze(nextReq);
      setSimResult(null);
      updateCase(record.id, {
        analyzeRequest: nextReq,
        analyzeResult: nextRes,
        status: nextRes.stable ? "stable" : "waiting_for_reply",
      });
      showToast(`Quote ${quoteId} marked comparable and recalculated.`, "success");
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Could not recalculate.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8" aria-live="polite">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--hairline)] pb-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={activeResult.stable ? "positive" : "accent"}>
              {activeResult.stable ? "Stable decision" : "Interim pick"}
            </Chip>
            {activeResult.sensitivity.fragile ? (
              <Chip tone="caution" icon={<AlertTriangle className="h-3 w-3" />}>
                Fragile pick (flips at {activeResult.sensitivity.widen_pct}% widening)
              </Chip>
            ) : (
              <Chip tone="positive" icon={<CheckCircle2 className="h-3 w-3" />}>
                Pick holds if bounds are {activeResult.sensitivity.widen_pct}% wider
              </Chip>
            )}
          </div>

          <h1 className="text-[28px] sm:text-[36px] leading-[42px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            {pick ? (
              <>
                {activeResult.stable ? "Confirmed pick: " : "Interim pick: "}
                <span className="text-[var(--accent-text)]">{pick.supplier_name}</span>
              </>
            ) : (
              "No comparable bounded pick"
            )}
          </h1>

          {pick && (
            <p className="text-[16px] text-[var(--muted)]">
              Worst-case overpayment:{" "}
              <AnimatedNumber
                value={pick.max_regret}
                format={formatINRPerKg}
                className="font-semibold text-[var(--ink)]"
              />{" "}
              · Basis:{" "}
              <span className="text-[var(--ink)]">{activeResult.basis.replace("_", " ")}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<ClipboardList className="h-4 w-4" />}
            onClick={() => setAuditOpen(true)}
          >
            How this was calculated
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            Save as PDF
          </Button>
          {record.extractedBatch && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/case/${record.id}/verify`)}
            >
              Edit verified inputs
            </Button>
          )}
        </div>
      </div>

      {/* Ties banner */}
      {activeResult.ties.length > 0 && (
        <Card className="border-[var(--caution)]/40 bg-[var(--caution)]/8 flex items-start gap-3">
          <Scale className="h-5 w-5 text-[var(--caution-text)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[15px] font-semibold text-[var(--ink)]">
              Tie detected: {activeResult.ties.map((t) => t.quote_ids.join(" & ")).join(", ")}
            </p>
            <p className="text-[14px] text-[var(--muted)]">{activeResult.ties[0].note}</p>
          </div>
        </Card>
      )}

      {loading ? (
        <Card className="space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : (
        <div className="space-y-6">
          <IntervalStrip
            result={activeResult}
            onSelectProvenance={(prov, label) => setProvModal({ prov, label })}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-4">
              <OneQuestionCard result={activeResult} onDraftMessage={() => setDraftOpen(true)} />
              {draftOpen && record.analyzeResult.clarifications[0] && (
                <MessageApproval
                  request={record.analyzeRequest}
                  clarification={record.analyzeResult.clarifications[0]}
                  onMarkSent={() => {
                    setDraftOpen(false);
                    setReplyOpen(true);
                    updateCase(record.id, { status: "waiting_for_reply" });
                    showToast("Marked as sent. Paste the reply when it arrives.", "info");
                  }}
                  onCancel={() => setDraftOpen(false)}
                />
              )}
              {(replyOpen || (!record.analyzeResult.stable && record.rounds.length > 0)) &&
                record.analyzeResult.clarifications[0] && (
                  <ReplyLoopPanel
                    clarification={record.analyzeResult.clarifications[0]}
                    roundNumber={record.rounds.length}
                    onConfirmUpdate={handleConfirmReplyUpdate}
                  />
                )}
              <WhatIfScrubber
                request={record.analyzeRequest}
                result={record.analyzeResult}
                onSimulate={handleSimulate}
                onReset={handleResetSim}
                isSimulated={simResult !== null}
              />
            </div>

            <div className="space-y-6">
              <RegretBars result={activeResult} />
              <DecisionTimeline rounds={record.rounds} />
              {/* Explains the saved result, not what-if simulations: no model call per slider move. */}
              <ExplainPanel result={record.analyzeResult} />
            </div>
          </div>
        </div>
      )}

      {/* Exclusions & Comparability review */}
      {(excludedQuotes.length > 0 || incompatibleItems.length > 0) && (
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[var(--caution-text)]" />
            <h2 className="text-[18px] font-semibold text-[var(--ink)]">
              Excluded &amp; comparability review
            </h2>
          </div>
          <ul className="divide-y divide-[var(--hairline)]">
            {excludedQuotes.map((q) => {
              const isIncompatible = incompatibleItems.some((it) => it.quote_id === q.quote_id);
              return (
                <li
                  key={q.quote_id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-[14px]"
                >
                  <div>
                    <span className="font-medium text-[var(--ink)]">
                      {q.supplier_name} excluded:{" "}
                    </span>
                    <span className="text-[var(--muted)]">
                      {q.exclusion_reasons.map(formatExclusionReason).join(", ")}
                    </span>
                  </div>
                  {isIncompatible && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleOverrideComparable(q.quote_id)}
                    >
                      Treat as comparable
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <AuditDrawer
        open={auditOpen}
        audit={activeResult.audit}
        onClose={() => setAuditOpen(false)}
      />

      <SourcePanel
        open={provModal !== null}
        sourceRef={
          provModal
            ? {
                source_id: provModal.prov.ref,
                snippet: provModal.prov.snippet ?? provModal.prov.ref,
              }
            : null
        }
        fieldLabel={provModal?.label}
        sources={record.extractedBatch?.sources ?? []}
        onClose={() => setProvModal(null)}
      />
    </div>
  );
}
