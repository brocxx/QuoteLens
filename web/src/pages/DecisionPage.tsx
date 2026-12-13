import { AlertTriangle, CheckCircle2, FileSearch, Printer, Scale, ShieldAlert } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { analyze, ApiClientError } from "../api/client";
import type { AnalyzeRequest, AnalyzeResult, Provenance } from "../api/types";
import { SourcePanel } from "../components/SourcePanel";
import { DecisionTimeline } from "../components/decision/DecisionTimeline";
import { ExplainPanel } from "../components/decision/ExplainPanel";
import { IntervalStrip } from "../components/decision/IntervalStrip";
import { MessageApproval } from "../components/decision/MessageApproval";
import { OneQuestionCard } from "../components/decision/OneQuestionCard";
import { RegretBars } from "../components/decision/RegretBars";
import { ReplyLoopPanel } from "../components/decision/ReplyLoopPanel";
import { WhatIfScrubber } from "../components/decision/WhatIfScrubber";
import { StepRail } from "../components/layout/StepRail";
import { AnimatedNumber } from "../components/ui/AnimatedNumber";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Segmented } from "../components/ui/Segmented";
import { Skeleton } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { useCases } from "../state/CaseContext";
import { formatINRPerKg, formatRangePerKg } from "../utils/formatters";

type DetailTab = "why" | "suppliers" | "audit" | "history";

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
  const [activeTab, setActiveTab] = useState<DetailTab>("why");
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
  const pickCost = pick
    ? (activeResult.costs.find((c) => c.quote_id === pick.quote_id)?.cost ?? null)
    : null;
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

  const handleOverrideComparable = async (quoteId: string) => {
    setLoading(true);
    try {
      const nextReq = structuredClone(record.analyzeRequest!);
      const target = nextReq.quotes.find((q) => q.quote_id === quoteId);
      if (target) target.comparability_override = "comparable";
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

  return (
    <div className="space-y-8" aria-live="polite">
      <StepRail current={draftOpen || replyOpen ? 4 : 3} />

      {/* Full-width sunken summary band */}
      <Card variant="sunken" padding="lg">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-5 space-y-1">
            <p className="micro-label">
              {activeResult.stable ? "CONFIRMED PICK" : "INTERIM PICK"} ·{" "}
              {activeResult.basis.replace("_", " ").toUpperCase()}
            </p>
            <h1 className="text-[28px] sm:text-[34px] leading-[38px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
              {pick ? (
                <>
                  {activeResult.stable ? "Confirmed pick: " : "Interim pick: "}
                  <span className="text-[var(--accent)]">{pick.supplier_name}</span>
                </>
              ) : (
                "No comparable bounded pick"
              )}
            </h1>
            {pickCost && (
              <p className="text-[22px] font-semibold tabular-nums text-[var(--ink)] m-0">
                <AnimatedNumber value={pickCost.hi} format={formatINRPerKg} />{" "}
                <span className="text-[13px] font-normal text-[var(--muted)]">delivered</span>
              </p>
            )}
          </div>

          <div className="md:col-span-4 space-y-1 md:border-l md:border-[var(--hairline)] md:pl-6">
            <p className="micro-label">WORST-CASE OVERPAYMENT</p>
            {pick ? (
              <div className="text-[36px] leading-[40px] font-semibold tabular-nums text-[var(--ink)]">
                <AnimatedNumber value={pick.max_regret} format={formatINRPerKg} />
              </div>
            ) : (
              <p className="text-[24px] font-semibold text-[var(--muted)] m-0">—</p>
            )}
          </div>

          <div className="md:col-span-3 flex flex-col items-start md:items-end gap-2">
            <div className="flex flex-wrap gap-1.5">
              {activeResult.stable ? (
                <Chip tone="positive" icon={<CheckCircle2 className="h-3 w-3" />}>
                  Stable
                </Chip>
              ) : (
                <Chip tone="accent">One question to ask</Chip>
              )}
              {activeResult.sensitivity.fragile ? (
                <Chip tone="caution" icon={<AlertTriangle className="h-3 w-3" />}>
                  Fragile pick
                </Chip>
              ) : (
                <Chip tone="positive">Holds +{activeResult.sensitivity.widen_pct}%</Chip>
              )}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                icon={<Printer className="h-3.5 w-3.5" />}
                onClick={() => window.print()}
              >
                Save as PDF
              </Button>
              {record.extractedBatch && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(`/case/${record.id}/verify`)}
                >
                  Edit inputs
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Ties banner */}
      {activeResult.ties.length > 0 && (
        <Card className="border-[var(--caution)]/40 bg-[var(--caution)]/8 flex items-start gap-3">
          <Scale className="h-5 w-5 text-[var(--caution)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[15px] font-semibold text-[var(--ink)] m-0">
              Tie detected: {activeResult.ties.map((t) => t.quote_ids.join(" & ")).join(", ")}
            </p>
            <p className="text-[14px] text-[var(--muted)] m-0">{activeResult.ties[0].note}</p>
          </div>
        </Card>
      )}

      {loading ? (
        <Card className="space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: IntervalStrip centrepiece + integrated What-if + RegretBars */}
          <div className="lg:col-span-8 space-y-6">
            <IntervalStrip
              result={activeResult}
              onSelectProvenance={(prov, label) => setProvModal({ prov, label })}
            />
            <WhatIfScrubber
              request={record.analyzeRequest}
              result={record.analyzeResult}
              onSimulate={handleSimulate}
              onReset={handleResetSim}
              isSimulated={simResult !== null}
            />
            <RegretBars result={activeResult} />
          </div>

          {/* Right 4 cols: sticky OneQuestionCard */}
          <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <OneQuestionCard result={activeResult} onDraftMessage={() => setDraftOpen(true)} />
          </div>
        </div>
      )}

      {/* Gate 2 Message approval + Reply loop */}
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

      {/* Detail Tabs */}
      <div className="space-y-4 pt-2">
        <Segmented
          ariaLabel="Decision details"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: "why", label: "Why this pick" },
            { value: "suppliers", label: `Suppliers (${activeResult.costs.length})` },
            { value: "audit", label: "How this was calculated" },
            { value: "history", label: `History (${record.rounds.length})` },
          ]}
        />

        {/* Explains the saved result, not what-if simulations: no paid model call per slider move. */}
        {activeTab === "why" && <ExplainPanel result={record.analyzeResult} />}

        {activeTab === "suppliers" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeResult.costs.map((c) => {
              const isIncompatible = incompatibleItems.some((it) => it.quote_id === c.quote_id);
              return (
                <Card key={c.quote_id} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[16px] font-semibold text-[var(--ink)]">
                      {c.supplier_name}
                    </h3>
                    <Chip
                      tone={
                        c.status === "excluded"
                          ? "danger"
                          : c.quote_id === pick?.quote_id
                            ? "accent"
                            : "neutral"
                      }
                    >
                      {c.status}
                    </Chip>
                  </div>
                  <p className="text-[14px] text-[var(--muted)] tabular-nums m-0">
                    {c.cost
                      ? `Delivered: ${formatRangePerKg(c.cost.lo, c.cost.hi)} · Max regret: ${
                          c.max_regret !== null ? formatINRPerKg(c.max_regret) : "—"
                        }`
                      : `Excluded: ${c.exclusion_reasons.map(formatExclusionReason).join(", ")}`}
                  </p>
                  {c.inputs_used.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {c.inputs_used.map((inp) => (
                        <button
                          key={`${c.quote_id}-${inp.field}`}
                          type="button"
                          onClick={() =>
                            setProvModal({
                              prov: inp.provenance,
                              label: `${c.supplier_name} · ${inp.field}`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-sunken)] border border-[var(--hairline)] text-[11px] text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          <FileSearch className="h-3 w-3 text-[var(--accent)]" />
                          {inp.field}: {inp.provenance.ref}
                        </button>
                      ))}
                    </div>
                  )}
                  {isIncompatible && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleOverrideComparable(c.quote_id)}
                    >
                      Treat as comparable
                    </Button>
                  )}
                </Card>
              );
            })}

            {excludedQuotes.length === 0 && (
              <p className="text-[13px] text-[var(--muted)] md:col-span-2">
                All suppliers are comparable and bounded.
              </p>
            )}
          </div>
        )}

        {activeTab === "audit" && (
          <Card className="space-y-4">
            <h2 className="text-[18px] font-semibold text-[var(--ink)]">How this was calculated</h2>
            <ol className="space-y-4 list-none p-0 m-0">
              {activeResult.audit.map((entry, idx) => (
                <li key={`${entry.step}-${idx}`} className="flex gap-3">
                  <span className="h-6 w-6 shrink-0 rounded-full bg-[var(--accent)]/12 text-[var(--accent)] text-[12px] font-semibold flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="space-y-0.5">
                    <p className="micro-label text-[var(--ink)]">{entry.step}</p>
                    <p className="text-[14px] leading-[20px] text-[var(--muted)] m-0">
                      {entry.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}

        {activeTab === "history" && <DecisionTimeline rounds={record.rounds} />}
      </div>

      {excludedQuotes.length > 0 && activeTab !== "suppliers" && (
        <Card className="flex items-center gap-2.5 text-[13px] text-[var(--muted)]">
          <ShieldAlert className="h-4 w-4 text-[var(--caution)] shrink-0" />
          <span>
            {excludedQuotes.length} supplier{excludedQuotes.length === 1 ? "" : "s"} excluded. Open
            the <strong>Suppliers</strong> tab to review or override comparability.
          </span>
        </Card>
      )}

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
