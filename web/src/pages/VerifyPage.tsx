import { AlertCircle, Check, FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { analyze, ApiClientError } from "../api/client";
import type {
  ExtractedQuote,
  Field,
  Interval,
  Provenance,
  QuoteInput,
  SourceRef,
  Unit,
} from "../api/types";
import { StepRail } from "../components/layout/StepRail";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Segmented } from "../components/ui/Segmented";
import { useToast } from "../components/ui/Toast";
import { useCases } from "../state/CaseContext";
import {
  buildAnalyzeRequest,
  type EditableIntervalField,
  type IntervalMode,
  type VerifiedQuoteRow,
} from "../utils/buildAnalyzeRequest";

type FieldKey =
  | "supplier_name"
  | "material"
  | "grade"
  | "spec"
  | "price"
  | "freight"
  | "gst_rate_pct"
  | "payment_days";

const ALL_FIELD_KEYS: FieldKey[] = [
  "supplier_name",
  "material",
  "grade",
  "spec",
  "price",
  "freight",
  "gst_rate_pct",
  "payment_days",
];

function initIntervalField(field: Field<number>, fallbackRef: string): EditableIntervalField {
  if (field.value === null) {
    return { mode: "unknown", lo: "", hi: "", provenanceKind: "rate_card", provenanceRef: "" };
  }
  const ref = field.source?.source_id ?? fallbackRef;
  return {
    mode: "exact",
    lo: String(field.value),
    hi: String(field.value),
    provenanceKind: "document",
    provenanceRef: field.source?.source_id ?? fallbackRef,
    provenanceSnippet: field.source?.snippet,
    // Lets the request builder tell "still the document's number" from "owner typed a new one".
    extractedValue: String(field.value),
    extractedRef: ref,
    extractedSnippet: field.source?.snippet,
  };
}

/** Rebuild an editor field from what was sent to the engine last time ("Edit inputs"). */
function intervalFromRequest(
  iv: Interval | null,
  extracted: EditableIntervalField,
): EditableIntervalField {
  const keep = {
    extractedValue: extracted.extractedValue,
    extractedRef: extracted.extractedRef,
    extractedSnippet: extracted.extractedSnippet,
  };
  if (iv === null) {
    return {
      mode: "unknown",
      lo: "",
      hi: "",
      provenanceKind: "rate_card",
      provenanceRef: "",
      ...keep,
    };
  }
  return {
    mode: iv.lo === iv.hi ? "exact" : "range",
    lo: String(iv.lo),
    hi: String(iv.hi),
    provenanceKind: iv.provenance.kind,
    provenanceRef: iv.provenance.ref,
    provenanceSnippet: iv.provenance.snippet,
    ...keep,
  };
}

function rowFromRequest(q: QuoteInput, extracted: VerifiedQuoteRow): VerifiedQuoteRow {
  return {
    ...extracted,
    supplierName: q.supplier_name,
    material: q.material,
    grade: q.grade ?? "",
    spec: q.spec ?? "",
    price: String(q.price.value.lo),
    priceUnit: q.price.unit,
    kgPerUnit: q.price.kg_per_unit !== undefined ? String(q.price.kg_per_unit) : "",
    priceProvenance: q.price.value.provenance,
    freight: intervalFromRequest(q.freight?.value ?? null, extracted.freight),
    freightBasis: q.freight?.basis ?? extracted.freightBasis,
    gstRatePct: intervalFromRequest(q.gst_rate_pct, extracted.gstRatePct),
    paymentDays: intervalFromRequest(q.payment_days, extracted.paymentDays),
  };
}

function initRow(q: ExtractedQuote, caseMaterial: string): VerifiedQuoteRow {
  const ref = `src-${q.quote_id}`;
  return {
    quoteId: q.quote_id,
    supplierName: q.supplier_name.value ?? `Supplier ${q.quote_id}`,
    // Unstated material: start from what the owner said they are buying, visibly, so it can be edited.
    material: q.material.value ?? caseMaterial,
    grade: q.grade.value ?? "",
    spec: q.spec.value ?? "",
    price: q.price.value !== null ? String(q.price.value) : "",
    priceUnit: q.price_unit.value ?? "kg",
    kgPerUnit: "",
    extractedPrice: q.price.value !== null ? String(q.price.value) : undefined,
    priceProvenance: {
      kind: "document",
      ref: q.price.source?.source_id ?? ref,
      ...(q.price.source?.snippet ? { snippet: q.price.source.snippet } : {}),
    },
    freight: initIntervalField(q.freight, ref),
    freightBasis: q.freight_basis.value ?? "per_kg",
    gstRatePct: initIntervalField(q.gst_rate_pct, ref),
    paymentDays: initIntervalField(q.payment_days, ref),
  };
}

function ConfidenceMeter({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const bars = confidence >= 0.85 ? 4 : confidence >= 0.65 ? 3 : confidence >= 0.4 ? 2 : 1;
  const label = confidence >= 0.85 ? "High" : confidence >= 0.5 ? "Med" : "Low";
  const color =
    confidence >= 0.85
      ? "bg-[var(--positive)]"
      : confidence >= 0.5
        ? "bg-[var(--caution)]"
        : "bg-[var(--danger)]";

  return (
    <span className="inline-flex items-center gap-2 text-[11px] text-[var(--muted)] tabular-nums">
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`h-2.5 w-1 rounded-[1px] ${i <= bars ? color : "bg-[var(--hairline-strong)]"}`}
          />
        ))}
      </span>
      {label} · {pct}%
    </span>
  );
}

function renderHighlighted(text: string, snippet: string | undefined) {
  if (!snippet || !snippet.trim()) return <span>{text}</span>;
  const idx = text.toLowerCase().indexOf(snippet.toLowerCase());
  if (idx === -1) return <span>{text}</span>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded px-1 py-0.5 bg-[var(--accent)]/20 text-[var(--ink)] font-medium">
        {text.slice(idx, idx + snippet.length)}
      </mark>
      {text.slice(idx + snippet.length)}
    </>
  );
}

function IntervalFieldEditor({
  label,
  value,
  onChange,
  showBasis,
  basisValue,
  onBasisChange,
}: {
  label: string;
  value: EditableIntervalField;
  onChange: (next: EditableIntervalField) => void;
  showBasis?: boolean;
  basisValue?: "per_kg" | "per_tonne" | "per_order";
  onBasisChange?: (next: "per_kg" | "per_tonne" | "per_order") => void;
}) {
  const setMode = (mode: IntervalMode) => {
    if (mode === "range") {
      onChange({
        ...value,
        mode,
        provenanceKind: value.provenanceKind === "document" ? "rate_card" : value.provenanceKind,
        provenanceRef: value.provenanceKind === "document" ? "" : value.provenanceRef,
        // The document's snippet supported one exact number, not the range typed now.
        provenanceSnippet:
          value.provenanceKind === "document" ? undefined : value.provenanceSnippet,
      });
    } else if (mode === "exact") {
      // Back to the document's own number and citation if there is one; never keep a range's min.
      onChange(
        value.extractedValue !== undefined
          ? {
              ...value,
              mode,
              lo: value.extractedValue,
              hi: value.extractedValue,
              provenanceKind: "document",
              provenanceRef: value.extractedRef ?? value.provenanceRef,
              provenanceSnippet: value.extractedSnippet,
            }
          : { ...value, mode, lo: "", hi: "", provenanceKind: "owner_input", provenanceRef: "" },
      );
    } else {
      onChange({ ...value, mode });
    }
  };

  return (
    <div className="space-y-2.5">
      <Segmented
        ariaLabel={`${label} mode`}
        value={value.mode}
        onChange={setMode}
        options={[
          { value: "exact", label: "Exact" },
          { value: "range", label: "Range" },
          { value: "unknown", label: "I don't know" },
        ]}
      />

      {value.mode === "exact" && (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            step="any"
            aria-label={`${label} exact value`}
            value={value.lo}
            onChange={(e) => onChange({ ...value, lo: e.target.value, hi: e.target.value })}
            placeholder="0"
            className="w-28 h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2.5 text-[14px] tabular-nums text-[var(--ink)]"
          />
          {showBasis && basisValue && onBasisChange && (
            <select
              aria-label={`${label} basis`}
              value={basisValue}
              onChange={(e) =>
                onBasisChange(e.target.value as "per_kg" | "per_tonne" | "per_order")
              }
              className="h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2 text-[13px] text-[var(--ink)]"
            >
              <option value="per_kg">/ kg</option>
              <option value="per_tonne">/ tonne</option>
              <option value="per_order">/ order</option>
            </select>
          )}
        </div>
      )}

      {value.mode === "range" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              step="any"
              aria-label={`${label} minimum`}
              value={value.lo}
              onChange={(e) => onChange({ ...value, lo: e.target.value })}
              placeholder="Min"
              className="w-24 h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2.5 text-[14px] tabular-nums text-[var(--ink)]"
            />
            <span className="text-[12px] text-[var(--muted)]">to</span>
            <input
              type="number"
              min={0}
              step="any"
              aria-label={`${label} maximum`}
              value={value.hi}
              onChange={(e) => onChange({ ...value, hi: e.target.value })}
              placeholder="Max"
              className="w-24 h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2.5 text-[14px] tabular-nums text-[var(--ink)]"
            />
            {showBasis && basisValue && onBasisChange && (
              <select
                aria-label={`${label} basis`}
                value={basisValue}
                onChange={(e) =>
                  onBasisChange(e.target.value as "per_kg" | "per_tonne" | "per_order")
                }
                className="h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2 text-[13px] text-[var(--ink)]"
              >
                <option value="per_kg">/ kg</option>
                <option value="per_tonne">/ tonne</option>
                <option value="per_order">/ order</option>
              </select>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={`${label} provenance source type`}
              value={value.provenanceKind}
              onChange={(e) =>
                onChange({ ...value, provenanceKind: e.target.value as Provenance["kind"] })
              }
              className="h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2 text-[13px] text-[var(--ink)]"
            >
              <option value="rate_card">Rate card</option>
              <option value="past_invoice">Past invoice</option>
              <option value="owner_input">Owner input</option>
              <option value="document">Document</option>
            </select>
            <input
              type="text"
              aria-label={`${label} provenance reference`}
              value={value.provenanceRef}
              onChange={(e) => onChange({ ...value, provenanceRef: e.target.value })}
              placeholder="Reference (required)"
              className="flex-1 min-w-[160px] h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2.5 text-[13px] text-[var(--ink)]"
            />
          </div>
        </div>
      )}

      {value.mode === "unknown" && (
        <p className="text-[12px] text-[var(--muted)]">
          Unknown values are never guessed. This supplier may be excluded until you find out.
        </p>
      )}
    </div>
  );
}

export function VerifyPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getCase, updateCase } = useCases();
  const { showToast } = useToast();

  const record = id ? getCase(id) : undefined;
  const quotes = useMemo(
    () => record?.extractedBatch?.quotes ?? [],
    [record?.extractedBatch?.quotes],
  );
  const sources = record?.extractedBatch?.sources ?? [];

  // "Edit inputs" reopens this page: start from what was verified last time, not from scratch.
  const previous = record?.analyzeRequest?.quotes;
  const [rows, setRows] = useState<VerifiedQuoteRow[]>(() =>
    quotes.map((q) => {
      const fresh = initRow(q, record?.materialLabel ?? "");
      const sent = previous?.find((p) => p.quote_id === q.quote_id);
      return sent ? rowFromRequest(sent, fresh) : fresh;
    }),
  );

  // The engine compares material names as text: different wording means "incompatible".
  const materialMismatch = useMemo(() => {
    const names = new Set(rows.map((r) => r.material.trim().toLowerCase().replace(/\s+/g, " ")));
    return names.size > 1;
  }, [rows]);
  const [activeQuoteId, setActiveQuoteId] = useState<string>(() => quotes[0]?.quote_id ?? "");
  const [activeSource, setActiveSource] = useState<SourceRef | null>(() => {
    const first = quotes[0]?.price.source;
    return first ?? (sources[0] ? { source_id: sources[0].source_id, snippet: "" } : null);
  });

  const [confirmedMap, setConfirmedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const q of quotes) {
      for (const k of ALL_FIELD_KEYS) {
        // Unit and freight basis are edited in the price / freight cards, so their review flags
        // count there: an unclear unit must never silently default to kg.
        const companion = k === "price" ? q.price_unit : k === "freight" ? q.freight_basis : null;
        initial[`${q.quote_id}:${k}`] =
          Boolean(previous) || (!q[k].needs_review && !(companion?.needs_review ?? false));
      }
    }
    return initial;
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const markConfirmed = (quoteId: string, key: FieldKey) => {
    setConfirmedMap((prev) => ({ ...prev, [`${quoteId}:${key}`]: true }));
  };

  const remainingReviewCount = useMemo(() => {
    let count = 0;
    for (const q of quotes) {
      for (const k of ALL_FIELD_KEYS) {
        if (!confirmedMap[`${q.quote_id}:${k}`]) count += 1;
      }
    }
    return count;
  }, [quotes, confirmedMap]);

  const validationError = useMemo(() => {
    for (const r of rows) {
      if (!r.grade.trim()) {
        // Without a grade the engine cannot compare this supplier and silently sets it aside.
        return `Enter a grade for ${r.supplierName} (e.g. Homopolymer), or it cannot be compared.`;
      }
      const p = Number(r.price);
      if (!r.price.trim() || !Number.isFinite(p) || p < 0) {
        return `Enter a valid price for ${r.supplierName}.`;
      }
      for (const [label, iv] of [
        ["freight", r.freight],
        ["GST", r.gstRatePct],
        ["payment days", r.paymentDays],
      ] as const) {
        if (iv.mode === "exact") {
          const v = Number(iv.lo);
          if (!iv.lo.trim() || !Number.isFinite(v) || v < 0) {
            return `Enter a valid ${label} value for ${r.supplierName}, or select "I don't know".`;
          }
        } else if (iv.mode === "range") {
          const lo = Number(iv.lo);
          const hi = Number(iv.hi);
          if (
            !iv.lo.trim() ||
            !iv.hi.trim() ||
            !Number.isFinite(lo) ||
            !Number.isFinite(hi) ||
            lo > hi
          ) {
            return `Range for ${r.supplierName} ${label} must have min <= max.`;
          }
          if (!iv.provenanceRef.trim()) {
            return `Provide a provenance reference for ${r.supplierName} ${label} range.`;
          }
        }
      }
    }
    return null;
  }, [rows]);

  if (!record || !record.extractedBatch) {
    return (
      <Card className="max-w-xl mx-auto text-center space-y-4">
        <h1 className="text-[24px] font-semibold">Extracted quotes not found</h1>
        <Link to="/new">
          <Button>Start a new comparison</Button>
        </Link>
      </Card>
    );
  }

  const activeRow = rows.find((r) => r.quoteId === activeQuoteId) ?? rows[0];
  const activeOrig = quotes.find((q) => q.quote_id === activeRow.quoteId) ?? quotes[0];
  const activeSourceDoc =
    sources.find((s) => s.source_id === activeSource?.source_id) ?? sources[0];

  const updateRow = (quoteId: string, patch: Partial<VerifiedQuoteRow>) => {
    setRows((prev) => prev.map((r) => (r.quoteId === quoteId ? { ...r, ...patch } : r)));
  };

  const focusField = (fieldObj: Field<unknown>) => {
    if (fieldObj.source) {
      setActiveSource(fieldObj.source);
    }
  };

  const handleConfirmAndCalculate = async () => {
    if (remainingReviewCount > 0 || validationError) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const req = buildAnalyzeRequest({
        requestId: record.id,
        materialLabel: record.materialLabel,
        orderQtyKg: record.orderQtyKg,
        basis: record.basis,
        requiredGrade: record.requiredGrade,
        costOfCapitalPct: record.costOfCapitalPct,
        itcEligible: record.itcEligible,
        rows,
      });
      const result = await analyze(req);
      updateCase(record.id, {
        analyzeRequest: req,
        analyzeResult: result,
        status: result.stable ? "stable" : "waiting_for_reply",
        rounds: [
          {
            round: 1,
            label: "Initial verified quotes",
            maxRegret: result.interim_pick?.max_regret ?? 0,
            pickQuoteId: result.interim_pick?.quote_id ?? null,
          },
        ],
      });
      showToast("Quotes verified and analyzed.", "success");
      navigate(`/case/${record.id}`);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError ? err.message : "Failed to calculate decision. Please retry.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderFieldHeader = (key: FieldKey, label: string, fieldObj: Field<unknown>) => {
    const isConfirmed = confirmedMap[`${activeRow.quoteId}:${key}`];
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[var(--ink)]">{label}</span>
          <ConfidenceMeter confidence={fieldObj.confidence} />
        </div>
        <div className="flex items-center gap-2">
          {!isConfirmed ? (
            <button
              type="button"
              onClick={() => markConfirmed(activeRow.quoteId, key)}
              className="px-2.5 py-0.5 rounded-full bg-[var(--caution)]/15 border border-[var(--caution)]/35 text-[11px] font-medium text-[var(--caution)] hover:bg-[var(--caution)]/25 cursor-pointer"
            >
              Needs review · Confirm
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--positive)]">
              <Check className="h-3 w-3" /> Verified
            </span>
          )}
        </div>
      </div>
    );
  };

  const fieldCardClass = (key: FieldKey) =>
    !confirmedMap[`${activeRow.quoteId}:${key}`] ? "border-l-[3px] border-l-[var(--caution)]" : "";

  return (
    <div className="space-y-6 pb-20">
      <StepRail current={2} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="micro-label text-[var(--caution)]">GATE 1 · HUMAN VERIFICATION</p>
          <h1 className="text-[32px] font-semibold tracking-[-0.03em] text-[var(--ink)] mt-1">
            Verify extracted fields
          </h1>
          <p className="text-[15px] text-[var(--muted)] mt-1">
            Click any field to inspect its source snippet on the left. Confirm or edit highlighted
            items before calculating.
          </p>
        </div>
        <Link to="/new">
          <Button variant="secondary" size="sm">
            Back to intake
          </Button>
        </Link>
      </div>

      {record.extractedBatch.warnings.length > 0 && (
        <Card padding="sm" className="border-l-[3px] border-l-[var(--caution)]">
          <div className="flex items-start gap-2">
            <AlertCircle
              className="h-4 w-4 text-[var(--caution)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-[14px] font-semibold text-[var(--ink)] m-0">
                Notes from reading your quotes
              </p>
              <ul className="list-disc pl-4 text-[13px] leading-[19px] text-[var(--muted)] space-y-0.5 m-0">
                {record.extractedBatch.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {materialMismatch && (
        <p
          role="status"
          className="flex items-start gap-2 text-[13px] leading-[19px] text-[var(--caution)] m-0"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          Material names differ between suppliers. Quotes are compared only when the material
          matches exactly, so use the same name for the same material (a supplier with a different
          one is set aside as not comparable).
        </p>
      )}

      {/* Split view: Left = Source document, Right = Supplier tabs + field cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card variant="sunken" className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] pb-3">
            <span className="micro-label flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
              SOURCE DOCUMENT
            </span>
            <div className="flex flex-wrap gap-1">
              {sources.map((s) => (
                <button
                  key={s.source_id}
                  type="button"
                  onClick={() => setActiveSource({ source_id: s.source_id, snippet: "" })}
                  className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium cursor-pointer ${
                    activeSourceDoc?.source_id === s.source_id
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-sm)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {s.source_id}
                </button>
              ))}
            </div>
          </div>

          {activeSourceDoc ? (
            <div className="space-y-2">
              <p className="text-[12px] font-medium text-[var(--muted)]">
                {activeSourceDoc.filename}
                {activeSource?.locator ? ` · ${activeSource.locator}` : ""}
              </p>
              <div className="rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--hairline)] p-4 text-[14px] leading-[22px] text-[var(--ink)] whitespace-pre-wrap">
                {activeSourceDoc.text_preview
                  ? renderHighlighted(activeSourceDoc.text_preview, activeSource?.snippet)
                  : activeSource?.snippet || "No text preview available."}
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-[var(--muted)]">Select a field to view its source.</p>
          )}
        </Card>

        <div className="lg:col-span-7 space-y-4">
          {/* Supplier tabs */}
          <div className="flex flex-wrap gap-2">
            {rows.map((r) => {
              const pending = ALL_FIELD_KEYS.filter(
                (k) => !confirmedMap[`${r.quoteId}:${k}`],
              ).length;
              const active = r.quoteId === activeRow.quoteId;
              return (
                <button
                  key={r.quoteId}
                  type="button"
                  onClick={() => {
                    setActiveQuoteId(r.quoteId);
                    const q = quotes.find((item) => item.quote_id === r.quoteId);
                    if (q?.price.source) setActiveSource(q.price.source);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border text-[13px] font-medium cursor-pointer transition-all ${
                    active
                      ? "bg-[var(--surface)] border-[var(--accent)] text-[var(--ink)] shadow-[var(--shadow-sm)]"
                      : "bg-[var(--surface-sunken)] border-[var(--hairline)] text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  <span>{r.supplierName}</span>
                  {pending > 0 ? (
                    <Chip tone="caution">{pending}</Chip>
                  ) : (
                    <Chip tone="positive">Done</Chip>
                  )}
                </button>
              );
            })}
          </div>

          {/* Field cards for active supplier */}
          <div className="space-y-3">
            <Card
              padding="sm"
              className={fieldCardClass("supplier_name")}
              onClick={() => focusField(activeOrig.supplier_name)}
            >
              {renderFieldHeader("supplier_name", "Supplier name", activeOrig.supplier_name)}
              <input
                type="text"
                aria-label={`Supplier name for ${activeRow.quoteId}`}
                value={activeRow.supplierName}
                onChange={(e) => {
                  updateRow(activeRow.quoteId, { supplierName: e.target.value });
                  markConfirmed(activeRow.quoteId, "supplier_name");
                }}
                className="w-full h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-3 text-[14px] text-[var(--ink)]"
              />
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Card
                padding="sm"
                className={fieldCardClass("material")}
                onClick={() => focusField(activeOrig.material)}
              >
                {renderFieldHeader("material", "Material", activeOrig.material)}
                <input
                  type="text"
                  aria-label={`Material for ${activeRow.quoteId}`}
                  value={activeRow.material}
                  onChange={(e) => {
                    updateRow(activeRow.quoteId, { material: e.target.value });
                    markConfirmed(activeRow.quoteId, "material");
                  }}
                  className="w-full h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-3 text-[14px] text-[var(--ink)]"
                />
              </Card>

              <Card
                padding="sm"
                className={fieldCardClass("grade")}
                onClick={() => focusField(activeOrig.grade)}
              >
                {renderFieldHeader("grade", "Grade (required)", activeOrig.grade)}
                <input
                  type="text"
                  aria-label={`Grade for ${activeRow.quoteId}`}
                  value={activeRow.grade}
                  placeholder="e.g. Homopolymer"
                  onChange={(e) => {
                    updateRow(activeRow.quoteId, { grade: e.target.value });
                    markConfirmed(activeRow.quoteId, "grade");
                  }}
                  className="w-full h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-3 text-[14px] text-[var(--ink)]"
                />
                {!activeRow.grade.trim() && (
                  <p className="text-[11px] text-[var(--caution)] mt-1">
                    Grade is required for comparability.
                  </p>
                )}
              </Card>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Card
                padding="sm"
                className={fieldCardClass("spec")}
                onClick={() => focusField(activeOrig.spec)}
              >
                {renderFieldHeader("spec", "Spec", activeOrig.spec)}
                <input
                  type="text"
                  aria-label={`Spec for ${activeRow.quoteId}`}
                  value={activeRow.spec}
                  placeholder="Optional spec"
                  onChange={(e) => {
                    updateRow(activeRow.quoteId, { spec: e.target.value });
                    markConfirmed(activeRow.quoteId, "spec");
                  }}
                  className="w-full h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-3 text-[14px] text-[var(--ink)]"
                />
              </Card>

              <Card
                padding="sm"
                className={fieldCardClass("price")}
                onClick={() => focusField(activeOrig.price)}
              >
                {renderFieldHeader("price", "Unit price", activeOrig.price)}
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    aria-label={`Price for ${activeRow.quoteId}`}
                    value={activeRow.price}
                    onChange={(e) => {
                      updateRow(activeRow.quoteId, { price: e.target.value });
                      markConfirmed(activeRow.quoteId, "price");
                    }}
                    className="w-28 h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2.5 text-[14px] tabular-nums text-[var(--ink)]"
                  />
                  <select
                    aria-label={`Price unit for ${activeRow.quoteId}`}
                    value={activeRow.priceUnit}
                    onChange={(e) => {
                      updateRow(activeRow.quoteId, { priceUnit: e.target.value as Unit });
                      markConfirmed(activeRow.quoteId, "price");
                    }}
                    className="h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-2 text-[13px] text-[var(--ink)]"
                  >
                    <option value="kg">/ kg</option>
                    <option value="quintal">/ quintal</option>
                    <option value="tonne">/ tonne</option>
                    <option value="g">/ g</option>
                    <option value="piece">/ piece</option>
                    <option value="metre">/ metre</option>
                  </select>
                </div>
              </Card>
            </div>

            <Card
              padding="sm"
              className={fieldCardClass("freight")}
              onClick={() => focusField(activeOrig.freight)}
            >
              {renderFieldHeader("freight", "Freight", activeOrig.freight)}
              <IntervalFieldEditor
                label={`${activeRow.supplierName} freight`}
                value={activeRow.freight}
                showBasis
                basisValue={activeRow.freightBasis}
                onBasisChange={(nextBasis) => {
                  updateRow(activeRow.quoteId, { freightBasis: nextBasis });
                  markConfirmed(activeRow.quoteId, "freight");
                }}
                onChange={(next) => {
                  updateRow(activeRow.quoteId, { freight: next });
                  markConfirmed(activeRow.quoteId, "freight");
                }}
              />
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Card
                padding="sm"
                className={fieldCardClass("gst_rate_pct")}
                onClick={() => focusField(activeOrig.gst_rate_pct)}
              >
                {renderFieldHeader("gst_rate_pct", "GST %", activeOrig.gst_rate_pct)}
                <IntervalFieldEditor
                  label={`${activeRow.supplierName} GST`}
                  value={activeRow.gstRatePct}
                  onChange={(next) => {
                    updateRow(activeRow.quoteId, { gstRatePct: next });
                    markConfirmed(activeRow.quoteId, "gst_rate_pct");
                  }}
                />
              </Card>

              <Card
                padding="sm"
                className={fieldCardClass("payment_days")}
                onClick={() => focusField(activeOrig.payment_days)}
              >
                {renderFieldHeader("payment_days", "Payment days", activeOrig.payment_days)}
                <IntervalFieldEditor
                  label={`${activeRow.supplierName} payment days`}
                  value={activeRow.paymentDays}
                  onChange={(next) => {
                    updateRow(activeRow.quoteId, { paymentDays: next });
                    markConfirmed(activeRow.quoteId, "payment_days");
                  }}
                />
              </Card>
            </div>
          </div>
        </div>
      </div>

      {/* Validation shows once every field is reviewed, i.e. when it is what blocks calculating. */}
      {((remainingReviewCount === 0 && validationError) || submitError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-[14px] text-[var(--danger)]"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {submitError ?? validationError}
          </span>
          {submitError && (
            <Button size="sm" variant="secondary" onClick={handleConfirmAndCalculate}>
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Bottom confirmation bar */}
      <div className="rounded-[var(--radius-md)] border border-[var(--hairline-strong)] bg-[var(--surface)] shadow-[var(--shadow-sm)] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="text-[13px] text-[var(--muted)] m-0">
          {remainingReviewCount > 0 ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <span>
                <strong className="text-[var(--caution)] tabular-nums">
                  {remainingReviewCount}
                </strong>{" "}
                field{remainingReviewCount === 1 ? "" : "s"} still need review in
              </span>
              {/* Name the suppliers and let the owner jump there: the count alone hides that the
                  remaining fields can be on other supplier tabs. */}
              {rows
                .map((r) => ({
                  row: r,
                  pending: ALL_FIELD_KEYS.filter((k) => !confirmedMap[`${r.quoteId}:${k}`]).length,
                }))
                .filter((x) => x.pending > 0)
                .map(({ row, pending }) => (
                  <button
                    key={row.quoteId}
                    type="button"
                    aria-label={`Review ${row.supplierName}, ${pending} field${pending === 1 ? "" : "s"}`}
                    onClick={() => {
                      setActiveQuoteId(row.quoteId);
                      const q = quotes.find((item) => item.quote_id === row.quoteId);
                      if (q?.price.source) setActiveSource(q.price.source);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--caution)]/40 bg-[var(--caution)]/10 px-2.5 py-0.5 text-[12px] font-medium text-[var(--caution-text)] hover:bg-[var(--caution)]/20 cursor-pointer"
                  >
                    {row.supplierName} ({pending})
                  </button>
                ))}
            </div>
          ) : (
            <span className="text-[var(--positive)] font-medium">
              All extracted fields verified
            </span>
          )}
        </div>
        <Button
          size="md"
          loading={submitting}
          disabled={remainingReviewCount > 0 || Boolean(validationError)}
          onClick={handleConfirmAndCalculate}
          className="h-auto min-h-10 py-2 text-center"
        >
          {remainingReviewCount > 0
            ? `Confirm all fields and calculate (${remainingReviewCount} remaining)`
            : "Confirm all fields and calculate"}
        </Button>
      </div>
    </div>
  );
}
