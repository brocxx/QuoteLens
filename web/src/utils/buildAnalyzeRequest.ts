import type {
  AnalyzeRequest,
  Basis,
  Interval,
  Provenance,
  QuoteInput,
  Unit,
} from "../api/types";

export type IntervalMode = "exact" | "range" | "unknown";

export type EditableIntervalField = {
  mode: IntervalMode;
  lo: string;
  hi: string;
  provenanceKind: Provenance["kind"];
  provenanceRef: string;
  provenanceSnippet?: string;
};

export type VerifiedQuoteRow = {
  quoteId: string;
  supplierName: string;
  material: string;
  grade: string;
  spec: string;
  price: string;
  priceUnit: Unit;
  kgPerUnit: string;
  priceProvenance: Provenance;
  freight: EditableIntervalField;
  freightBasis: "per_kg" | "per_tonne" | "per_order";
  gstRatePct: EditableIntervalField;
  paymentDays: EditableIntervalField;
};

export type BuildRequestParams = {
  requestId: string;
  materialLabel: string;
  orderQtyKg: number;
  basis: Basis;
  requiredGrade: string | null;
  costOfCapitalPct: number;
  itcEligible: boolean;
  rows: VerifiedQuoteRow[];
};

function toInterval(field: EditableIntervalField): Interval | null {
  if (field.mode === "unknown") return null;
  const lo = Number(field.lo);
  const hi = field.mode === "exact" ? lo : Number(field.hi);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  const provenance: Provenance = {
    kind: field.provenanceKind,
    ref: field.provenanceRef.trim() || "owner-verified",
    ...(field.provenanceSnippet ? { snippet: field.provenanceSnippet } : {}),
  };
  return { lo, hi, provenance };
}

export function buildAnalyzeRequest(params: BuildRequestParams): AnalyzeRequest {
  const quotes: QuoteInput[] = params.rows.map((row) => {
    const priceNum = Number(row.price);
    const priceInterval: Interval = {
      lo: Number.isFinite(priceNum) ? priceNum : 0,
      hi: Number.isFinite(priceNum) ? priceNum : 0,
      provenance: row.priceProvenance,
    };

    const kgPerUnitNum = Number(row.kgPerUnit);
    const priceObj: QuoteInput["price"] = {
      value: priceInterval,
      unit: row.priceUnit,
      ...(row.kgPerUnit.trim() !== "" && Number.isFinite(kgPerUnitNum) && kgPerUnitNum > 0
        ? { kg_per_unit: kgPerUnitNum }
        : {}),
    };

    const freightInterval = toInterval(row.freight);
    const gstInterval = toInterval(row.gstRatePct);
    const daysInterval = toInterval(row.paymentDays);

    return {
      quote_id: row.quoteId,
      supplier_name: row.supplierName.trim() || `Supplier ${row.quoteId}`,
      material: row.material.trim() || params.materialLabel,
      grade: row.grade.trim() || null,
      spec: row.spec.trim() || null,
      price: priceObj,
      freight: freightInterval ? { value: freightInterval, basis: row.freightBasis } : null,
      gst_rate_pct: gstInterval,
      payment_days: daysInterval,
      comparability_override: null,
    };
  });

  return {
    request_id: params.requestId,
    material_label: params.materialLabel,
    order_qty_kg: params.orderQtyKg,
    basis: params.basis,
    required_grade: params.requiredGrade?.trim() || null,
    owner: {
      cost_of_capital_pct_annual: params.costOfCapitalPct,
      itc_eligible: params.itcEligible,
    },
    quotes,
    sensitivity_widen_pct: 20,
    tie_epsilon: 0.005,
  };
}
