import { AlertCircle, Check, FileSearch } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { analyze, ApiClientError } from "../api/client";
import type { ExtractedQuote, Field, Provenance, SourceRef, Unit } from "../api/types";
import { SourcePanel } from "../components/SourcePanel";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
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
    return {
      mode: "unknown",
      lo: "",
      hi: "",
      provenanceKind: "rate_card",
      provenanceRef: "",
    };
  }
  return {
    mode: "exact",
    lo: String(field.value),
    hi: String(field.value),
    provenanceKind: "document",
    provenanceRef: field.source?.source_id ?? fallbackRef,
    provenanceSnippet: field.source?.snippet,
    extractedValue: String(field.value),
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

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const label = confidence >= 0.85 ? "High" : confidence >= 0.5 ? "Med" : "Low";
  const dotColor =
    confidence >= 0.85
      ? "bg-[var(--positive)]"
      : confidence >= 0.5
        ? "bg-[var(--caution)]"
        : "bg-[var(--danger)]";
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted)] tabular-nums">
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
      {label} · {pct}%
    </span>
  );
}

function IntervalCellEditor({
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
    } else {
      onChange({ ...value, mode });
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1 rounded-[8px] bg-[var(--surface-2)] p-0.5 border border-[var(--hairline)]">
        {(["exact", "range", "unknown"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`flex-1 px-2 py-1 rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors ${
              value.mode === m
                ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            {m === "exact" ? "Exact" : m === "range" ? "Range" : "I don't know"}
          </button>
        ))}
      </div>

      {value.mode === "exact" && (
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            step="any"
            aria-label={`${label} exact value`}
            value={value.lo}
            onChange={(e) => onChange({ ...value, lo: e.target.value, hi: e.target.value })}
            placeholder="0"
            className="w-24 h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] tabular-nums text-[var(--ink)]"
          />
          {showBasis && basisValue && onBasisChange && (
            <select
              aria-label={`${label} basis`}
              value={basisValue}
              onChange={(e) =>
                onBasisChange(e.target.value as "per_kg" | "per_tonne" | "per_order")
              }
              className="h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-1.5 text-[12px] text-[var(--ink)]"
            >
              <option value="per_kg">/ kg</option>
              <option value="per_tonne">/ tonne</option>
              <option value="per_order">/ order</option>
            </select>
          )}
        </div>
      )}

      {value.mode === "range" && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              step="any"
              aria-label={`${label} minimum`}
              value={value.lo}
              onChange={(e) => onChange({ ...value, lo: e.target.value })}
              placeholder="Min"
              className="w-20 h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] tabular-nums text-[var(--ink)]"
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
              className="w-20 h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] tabular-nums text-[var(--ink)]"
            />
            {showBasis && basisValue && onBasisChange && (
              <select
                aria-label={`${label} basis`}
                value={basisValue}
                onChange={(e) =>
                  onBasisChange(e.target.value as "per_kg" | "per_tonne" | "per_order")
                }
                className="h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-1.5 text-[12px] text-[var(--ink)]"
              >
                <option value="per_kg">/ kg</option>
                <option value="per_tonne">/ tonne</option>
                <option value="per_order">/ order</option>
              </select>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label={`${label} provenance source type`}
              value={value.provenanceKind}
              onChange={(e) =>
                onChange({ ...value, provenanceKind: e.target.value as Provenance["kind"] })
              }
              className="h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-1.5 text-[12px] text-[var(--ink)]"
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
              className="flex-1 min-w-[120px] h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[12px] text-[var(--ink)]"
            />
          </div>
        </div>
      )}

      {value.mode === "unknown" && (
        <p className="text-[11px] leading-[15px] text-[var(--muted)]">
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
  const batchQuotes = record?.extractedBatch?.quotes;
  const quotes = useMemo(() => batchQuotes ?? [], [batchQuotes]);

  const [rows, setRows] = useState<VerifiedQuoteRow[]>(() =>
    quotes.map((q) => initRow(q, record?.materialLabel ?? "")),
  );

  // The engine compares material names as text: different wording means "incompatible".
  const materialMismatch = useMemo(() => {
    const names = new Set(rows.map((r) => r.material.trim().toLowerCase().replace(/\s+/g, " ")));
    return names.size > 1;
  }, [rows]);
  const [confirmedMap, setConfirmedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const q of quotes) {
      for (const k of ALL_FIELD_KEYS) {
        // Unit and freight basis are edited in the price / freight cells, so their review flags
        // count there: an unclear unit must never silently default to kg.
        const companion = k === "price" ? q.price_unit : k === "freight" ? q.freight_basis : null;
        initial[`${q.quote_id}:${k}`] = !q[k].needs_review && !(companion?.needs_review ?? false);
      }
    }
    return initial;
  });

  const [sourceModal, setSourceModal] = useState<{ ref: SourceRef; label: string } | null>(null);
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

  const updateRow = (quoteId: string, patch: Partial<VerifiedQuoteRow>) => {
    setRows((prev) => prev.map((r) => (r.quoteId === quoteId ? { ...r, ...patch } : r)));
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
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Failed to calculate decision. Please retry.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Chip tone="caution">Gate 1 · Human verification</Chip>
          <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-[var(--ink)] mt-2">
            Verify extracted fields
          </h1>
          <p className="text-[15px] text-[var(--muted)] mt-1">
            Confirm or edit every highlighted field before any calculation runs. Click any source
            chip to inspect the original snippet.
          </p>
        </div>
        <Link to="/new">
          <Button variant="secondary" size="sm">
            Back to intake
          </Button>
        </Link>
      </div>

      {record.extractedBatch.warnings.length > 0 && (
        <Card padding="sm" className="border-[var(--caution)]/35 bg-[var(--caution)]/6">
          <div className="flex items-start gap-2 px-1">
            <AlertCircle
              className="h-4 w-4 text-[var(--caution-text)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-[14px] font-semibold text-[var(--ink)]">
                Notes from reading your quotes
              </p>
              <ul className="list-disc pl-4 text-[13px] leading-[19px] text-[var(--muted)] space-y-0.5">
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
          className="flex items-start gap-2 text-[13px] leading-[19px] text-[var(--caution-text)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          Material names differ between suppliers. Quotes are compared only when the material
          matches exactly, so use the same name for the same material (a supplier with a different
          one is set aside as not comparable).
        </p>
      )}

      <Card padding="sm" className="overflow-x-auto">
        <table className="w-full md:min-w-[1040px] text-left border-collapse max-md:block">
          <thead className="max-md:hidden">
            <tr className="border-b border-[var(--hairline)] text-[12px] font-medium text-[var(--muted)] uppercase tracking-wider">
              <th className="py-3 px-3">Supplier</th>
              <th className="py-3 px-3">Material &amp; Grade</th>
              <th className="py-3 px-3">Spec</th>
              <th className="py-3 px-3">Price &amp; Unit</th>
              <th className="py-3 px-3">Freight</th>
              <th className="py-3 px-3">GST %</th>
              <th className="py-3 px-3">Payment Days</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--hairline)] align-top max-md:block max-md:divide-y-0 max-md:space-y-4">
            {rows.map((row) => {
              const orig = quotes.find((q) => q.quote_id === row.quoteId)!;
              const cellMeta = (key: FieldKey, label: string, fieldObj: Field<unknown>) => {
                const isConfirmed = confirmedMap[`${row.quoteId}:${key}`];
                return (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mt-1.5">
                    <ConfidenceBadge confidence={fieldObj.confidence} />
                    <div className="flex items-center gap-1">
                      {fieldObj.source && (
                        <button
                          type="button"
                          onClick={() => setSourceModal({ ref: fieldObj.source!, label })}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-2)] border border-[var(--hairline)] text-[11px] text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          <FileSearch className="h-3 w-3 text-[var(--accent-text)]" />
                          {fieldObj.source.source_id}
                        </button>
                      )}
                      {!isConfirmed ? (
                        <button
                          type="button"
                          onClick={() => markConfirmed(row.quoteId, key)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--caution)]/15 border border-[var(--caution)]/30 text-[11px] font-medium text-[var(--caution-text)] hover:bg-[var(--caution)]/25 cursor-pointer"
                        >
                          Needs review · Confirm
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-[var(--positive-text)]">
                          <Check className="h-3 w-3" /> Verified
                        </span>
                      )}
                    </div>
                  </div>
                );
              };

              return (
                <tr
                  key={row.quoteId}
                  className="hover:bg-[var(--surface-2)]/40 max-md:block max-md:rounded-[12px] max-md:border max-md:border-[var(--hairline)] max-md:p-3"
                >
                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-44">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      Supplier
                    </span>
                    <input
                      type="text"
                      aria-label={`Supplier name for ${row.quoteId}`}
                      value={row.supplierName}
                      onChange={(e) => {
                        updateRow(row.quoteId, { supplierName: e.target.value });
                        markConfirmed(row.quoteId, "supplier_name");
                      }}
                      className="w-full h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] font-medium text-[var(--ink)]"
                    />
                    {cellMeta("supplier_name", "Supplier", orig.supplier_name)}
                  </td>

                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-52 space-y-2">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      Material &amp; grade
                    </span>
                    <div>
                      <input
                        type="text"
                        aria-label={`Material for ${row.quoteId}`}
                        value={row.material}
                        onChange={(e) => {
                          updateRow(row.quoteId, { material: e.target.value });
                          markConfirmed(row.quoteId, "material");
                        }}
                        className="w-full h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] text-[var(--ink)]"
                      />
                      {cellMeta("material", "Material", orig.material)}
                    </div>
                    <div>
                      <input
                        type="text"
                        aria-label={`Grade for ${row.quoteId}`}
                        value={row.grade}
                        placeholder="Grade (required, e.g. Homopolymer)"
                        onChange={(e) => {
                          updateRow(row.quoteId, { grade: e.target.value });
                          markConfirmed(row.quoteId, "grade");
                        }}
                        className="w-full h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] text-[var(--ink)]"
                      />
                      {!row.grade.trim() && (
                        <p className="text-[11px] text-[var(--caution-text)] mt-0.5">
                          Grade is required for comparability.
                        </p>
                      )}
                      {cellMeta("grade", "Grade", orig.grade)}
                    </div>
                  </td>

                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-40">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      Spec
                    </span>
                    <input
                      type="text"
                      aria-label={`Spec for ${row.quoteId}`}
                      value={row.spec}
                      placeholder="Optional spec"
                      onChange={(e) => {
                        updateRow(row.quoteId, { spec: e.target.value });
                        markConfirmed(row.quoteId, "spec");
                      }}
                      className="w-full h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] text-[var(--ink)]"
                    />
                    {cellMeta("spec", "Spec", orig.spec)}
                  </td>

                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-44">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      Price &amp; unit
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        aria-label={`Price for ${row.quoteId}`}
                        value={row.price}
                        onChange={(e) => {
                          updateRow(row.quoteId, { price: e.target.value });
                          markConfirmed(row.quoteId, "price");
                        }}
                        className="w-20 h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[13px] tabular-nums text-[var(--ink)]"
                      />
                      <select
                        aria-label={`Price unit for ${row.quoteId}`}
                        value={row.priceUnit}
                        onChange={(e) => {
                          updateRow(row.quoteId, { priceUnit: e.target.value as Unit });
                          markConfirmed(row.quoteId, "price");
                        }}
                        className="h-8 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-1.5 text-[12px] text-[var(--ink)]"
                      >
                        <option value="kg">/ kg</option>
                        <option value="quintal">/ quintal</option>
                        <option value="tonne">/ tonne</option>
                        <option value="g">/ g</option>
                        <option value="piece">/ piece</option>
                        <option value="metre">/ metre</option>
                      </select>
                    </div>
                    {(row.priceUnit === "piece" || row.priceUnit === "metre") && (
                      <input
                        type="number"
                        min={0}
                        step="any"
                        aria-label={`kg per ${row.priceUnit} for ${row.quoteId}`}
                        value={row.kgPerUnit}
                        onChange={(e) => updateRow(row.quoteId, { kgPerUnit: e.target.value })}
                        placeholder={`kg / ${row.priceUnit}`}
                        className="mt-1.5 w-full h-7 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-2)] px-2 text-[12px] tabular-nums"
                      />
                    )}
                    {cellMeta("price", "Price", orig.price)}
                  </td>

                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-64">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      Freight
                    </span>
                    <IntervalCellEditor
                      label={`${row.supplierName} freight`}
                      value={row.freight}
                      showBasis
                      basisValue={row.freightBasis}
                      onBasisChange={(nextBasis) => {
                        updateRow(row.quoteId, { freightBasis: nextBasis });
                        markConfirmed(row.quoteId, "freight");
                      }}
                      onChange={(next) => {
                        updateRow(row.quoteId, { freight: next });
                        markConfirmed(row.quoteId, "freight");
                      }}
                    />
                    {cellMeta("freight", "Freight", orig.freight)}
                  </td>

                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-52">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      GST %
                    </span>
                    <IntervalCellEditor
                      label={`${row.supplierName} GST`}
                      value={row.gstRatePct}
                      onChange={(next) => {
                        updateRow(row.quoteId, { gstRatePct: next });
                        markConfirmed(row.quoteId, "gst_rate_pct");
                      }}
                    />
                    {cellMeta("gst_rate_pct", "GST %", orig.gst_rate_pct)}
                  </td>

                  <td className="max-md:block max-md:w-full max-md:px-0 max-md:py-2 py-4 px-3 w-52">
                    <span className="md:hidden block text-[11px] font-medium uppercase tracking-wider text-[var(--muted)] mb-1">
                      Payment days
                    </span>
                    <IntervalCellEditor
                      label={`${row.supplierName} payment days`}
                      value={row.paymentDays}
                      onChange={(next) => {
                        updateRow(row.quoteId, { paymentDays: next });
                        markConfirmed(row.quoteId, "payment_days");
                      }}
                    />
                    {cellMeta("payment_days", "Payment days", orig.payment_days)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {(validationError || submitError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-[14px] text-[var(--danger-text)]"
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

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] text-[var(--muted)]">
          {remainingReviewCount > 0
            ? `${remainingReviewCount} field${remainingReviewCount === 1 ? "" : "s"} still need review before calculating.`
            : "All extracted fields verified."}
        </p>
        <Button
          size="lg"
          loading={submitting}
          disabled={remainingReviewCount > 0 || Boolean(validationError)}
          onClick={handleConfirmAndCalculate}
        >
          {remainingReviewCount > 0
            ? `Confirm all fields and calculate (${remainingReviewCount} remaining)`
            : "Confirm all fields and calculate"}
        </Button>
      </div>

      <SourcePanel
        open={sourceModal !== null}
        sourceRef={sourceModal?.ref ?? null}
        fieldLabel={sourceModal?.label}
        sources={record.extractedBatch.sources}
        onClose={() => setSourceModal(null)}
      />
    </div>
  );
}
