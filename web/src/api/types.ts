// QuoteLens frozen contract. Do not edit.
// ---------- primitives ----------
export type Provenance = {
  kind: "document" | "past_invoice" | "rate_card" | "owner_input";
  ref: string;            // e.g. "src-A", "invoice INV-2291", "Transporter rate card 2026-11"
  snippet?: string;       // verbatim text supporting the number, when available
};
export type Interval = { lo: number; hi: number; provenance: Provenance }; // lo <= hi. lo == hi means exact.
export type Range = { lo: number; hi: number };                            // no provenance (outputs)
export type Unit = "g" | "kg" | "quintal" | "tonne" | "metre" | "piece";
export type Basis = "cash_outflow" | "net_cost" | "financing_adjusted";
export type Lang = "en" | "hi" | "kn";

// ---------- ENGINE INPUT: POST /api/analyze ----------
export type QuoteInput = {
  quote_id: string;                 // short stable id, e.g. "A"
  supplier_name: string;
  material: string;                 // free text, e.g. "Polypropylene granules"
  grade: string | null;             // e.g. "Homopolymer". null => underspecified
  spec: string | null;
  price: { value: Interval; unit: Unit; kg_per_unit?: number }; // kg_per_unit needed only for piece/metre when order is by weight; otherwise omit
  freight: { value: Interval; basis: "per_kg" | "per_tonne" | "per_order" } | null; // null = unbounded unknown
  gst_rate_pct: Interval | null;    // null = unbounded unknown (only matters if it affects `basis`)
  payment_days: Interval | null;    // 0 = advance. null = unbounded unknown (only matters for financing_adjusted)
  comparability_override: "comparable" | null; // owner's human-review decision
};
export type AnalyzeRequest = {
  request_id: string;
  material_label: string;
  order_qty_kg: number;             // used for per_order freight
  basis: Basis;                     // default "net_cost"
  required_grade?: string | null;   // if absent, baseline = most frequent non-null grade
  owner: { cost_of_capital_pct_annual: number; itc_eligible: boolean };
  quotes: QuoteInput[];
  sensitivity_widen_pct: number;    // default 20
  tie_epsilon: number;              // default 0.005 (Rs/kg)
};

// ---------- ENGINE OUTPUT ----------
export type Components = { price: number; freight: number; tax_effect: number; terms_effect: number }; // cost = sum
export type AnalyzeResult = {
  request_id: string;
  basis: Basis;
  currency: "INR";
  unit: "per_kg";
  comparability: { quote_id: string; status: "comparable" | "incompatible" | "underspecified"; reasons: string[] }[];
  costs: {
    quote_id: string;
    supplier_name: string;
    status: "candidate" | "dominated" | "excluded";
    cost: Range | null;                              // null if excluded
    at_lo: Components | null;                        // scenario that produces cost.lo
    at_hi: Components | null;                        // scenario that produces cost.hi
    views: { cash_outflow: Range | null; net_cost: Range | null; financing_adjusted: Range | null }; // the 3 GST/terms views, null when inputs missing
    dominated_by: string | null;
    max_regret: number | null;                       // null if excluded
    exclusion_reasons: string[];                     // machine codes, see below
    inputs_used: { field: "price" | "freight" | "gst_rate_pct" | "payment_days"; lo: number; hi: number; provenance: Provenance }[];
  }[];
  interim_pick: { quote_id: string; supplier_name: string; max_regret: number; tied_with: string[]; tie_note: string | null } | null;
  clarifications: {
    rank: number;                                    // 1 = ask this first
    quote_id: string;
    supplier_name: string;
    field: "price" | "freight" | "gst_rate_pct" | "payment_days";
    current_interval: Range;
    residual_regret_if_resolved: number;             // worst-case regret after resolving, minimised over best pick
    regret_reduction: number;                        // current pick max_regret - residual
    flip_threshold: number | null;                   // value of the field at which this quote's cost equals the rival it is compared with; null if outside interval
    flip_note: string;                               // plain English, e.g. "B wins below Rs 9/kg freight. At exactly Rs 9 it ties C (Rs 65/kg)."
    decision_changes: boolean;                       // true if some value in the interval changes the pick
  }[];
  sensitivity: {
    widen_pct: number;
    picks_under_widening: { label: string; quote_id: string | null }[];
    pick_stable: boolean;
    fragile: boolean;                                // = !pick_stable
  };
  ties: { quote_ids: string[]; note: string }[];
  stable: boolean;                                   // true when no clarification can reduce regret (all relevant intervals exact, or max_regret == 0 for the pick)
  unbounded_unknowns: { quote_id: string; field: string; reason: string }[];
  audit: { step: string; detail: string }[];         // human-readable, ordered log of every computation step
  warnings: string[];
};
// exclusion_reasons codes: "incompatible_spec" | "underspecified_spec" | "unbounded_price" | "unbounded_freight" | "unbounded_gst" | "unbounded_payment_days" | "unit_not_convertible"

// ---------- EXTRACTION: POST /api/extract (multipart: files[] , pasted_text?, hint_languages?) ----------
export type SourceRef = { source_id: string; snippet: string; locator?: string }; // locator: "page 2", "00:14-00:22", "line 3"
export type Field<T> = { value: T | null; confidence: number; source: SourceRef | null; needs_review: boolean }; // confidence 0..1
export type ExtractedQuote = {
  quote_id: string;
  supplier_name: Field<string>;
  material: Field<string>;
  grade: Field<string>;
  spec: Field<string>;
  price: Field<number>;       price_unit: Field<Unit>;
  freight: Field<number>;     freight_basis: Field<"per_kg" | "per_tonne" | "per_order">;
  gst_rate_pct: Field<number>;
  payment_days: Field<number>;
  language_detected: Lang | "other";
  overall_confidence: number;
};
export type ExtractedBatch = {
  batch_id: string;
  sources: { source_id: string; filename: string; mime: string; kind: "image" | "pdf" | "audio" | "text"; text_preview: string | null }[];
  quotes: ExtractedQuote[];
  warnings: string[];
};

// ---------- REPLY PARSING: POST /api/parse-reply ----------
export type ParseReplyRequest = { reply_text: string; pending: { quote_id: string; field: "price" | "freight" | "gst_rate_pct" | "payment_days" }; supplier_language?: Lang };
export type ParseReplyResponse = {
  updates: { quote_id: string; field: string; lo: number; hi: number; freight_basis?: "per_kg" | "per_tonne" | "per_order"; verbatim_snippet: string; confidence: number; needs_review: boolean }[];
  note: string | null;      // e.g. "Reply did not contain a freight figure"
};

// ---------- DRAFTING: POST /api/draft ----------
export type DraftRequest = {
  clarification: AnalyzeResult["clarifications"][number];
  supplier: { name: string; preferred_language: Lang; contact_name?: string };
  owner_name: string;
  material_label: string;
  supplier_quoted_figures: { label: string; value: number }[]; // ONLY the numbers this supplier themself stated, e.g. [{label:"price_per_kg", value:56}]
};
export type DraftResponse = {
  draft_id: string;
  language: Lang;
  message_native: string;           // goes to the supplier
  message_english: string;          // for the owner to read
  needs_owner_approval: true;       // literal true, always
  guardrail: { passed: boolean; issues: string[] };
  provider: "lyzr" | "gemini" | "mock";
};

// ---------- EXPLAIN: POST /api/explain ----------
export type ExplainRequest = { result: AnalyzeResult; language: Lang };
export type ExplainResponse = {
  headline: string;                 // one sentence
  bullets: string[];                // 3-5 plain-words bullets; every number must exist in `result`
  guardrail: { passed: boolean; issues: string[] };
  provider: "lyzr" | "gemini" | "mock";
};

// ---------- errors (all endpoints) ----------
export type ApiError = { error: { code: string; message: string; details?: unknown } }; // 4xx/5xx
