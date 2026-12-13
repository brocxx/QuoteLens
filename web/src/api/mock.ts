import type {
  AnalyzeRequest,
  AnalyzeResult,
  DraftRequest,
  DraftResponse,
  ExplainRequest,
  ExplainResponse,
  ExtractedBatch,
  ParseReplyRequest,
  ParseReplyResponse,
} from "./types";

import resultV1Json from "./fixtures/analyze.result.v1.json";
import resultV2Json from "./fixtures/analyze.result.v2.json";
import draftJson from "./fixtures/draft.response.json";
import extractJson from "./fixtures/extract.response.json";

type DraftFixtureShape = DraftResponse & { _alt_kn?: string };

const resultV1 = resultV1Json as AnalyzeResult;
const resultV2 = resultV2Json as AnalyzeResult;
const extractFixture = extractJson as ExtractedBatch;
const draftFixture = draftJson as DraftFixtureShape;

function jitteredDelayMs(): number {
  return 400 + Math.floor(Math.random() * 1000);
}

async function waitLatency(): Promise<void> {
  // Skip artificial delay in automated unit tests
  if (import.meta.env.MODE === "test") return;
  await new Promise((resolve) => setTimeout(resolve, jitteredDelayMs()));
}

function makeTieVariant(base: AnalyzeResult): AnalyzeResult {
  // mock only, real engine does this
  const cloned = structuredClone(base);
  const bCost = cloned.costs.find((c) => c.quote_id === "B");
  if (bCost) {
    bCost.cost = { lo: 65, hi: 65 };
    bCost.at_lo = { price: 56, freight: 9, tax_effect: 0, terms_effect: 0 };
    bCost.at_hi = { price: 56, freight: 9, tax_effect: 0, terms_effect: 0 };
    bCost.views.net_cost = { lo: 65, hi: 65 };
    bCost.max_regret = 0;
  }
  const cCost = cloned.costs.find((c) => c.quote_id === "C");
  if (cCost) {
    cCost.max_regret = 0;
  }
  const aCost = cloned.costs.find((c) => c.quote_id === "A");
  if (aCost) {
    aCost.max_regret = 1;
  }
  const tieNote =
    "tied on worst-case regret; shown with lower worst-case cost first. Owner should decide.";
  cloned.interim_pick = {
    quote_id: "C",
    supplier_name: "Supplier C",
    max_regret: 0,
    tied_with: ["B"],
    tie_note: tieNote,
  };
  cloned.ties = [{ quote_ids: ["B", "C"], note: tieNote }];
  cloned.clarifications = [];
  cloned.stable = true;
  return cloned;
}

function makePickBVariant(base: AnalyzeResult): AnalyzeResult {
  // mock only, real engine does this
  const cloned = structuredClone(base);
  const bCost = cloned.costs.find((c) => c.quote_id === "B");
  if (bCost) {
    bCost.cost = { lo: 64, hi: 64 };
    bCost.at_lo = { price: 56, freight: 8, tax_effect: 0, terms_effect: 0 };
    bCost.at_hi = { price: 56, freight: 8, tax_effect: 0, terms_effect: 0 };
    bCost.views.net_cost = { lo: 64, hi: 64 };
    bCost.max_regret = 0;
  }
  const cCost = cloned.costs.find((c) => c.quote_id === "C");
  if (cCost) {
    cCost.status = "dominated";
    cCost.dominated_by = "B";
    cCost.max_regret = 1;
  }
  const aCost = cloned.costs.find((c) => c.quote_id === "A");
  if (aCost) {
    aCost.dominated_by = "B";
    aCost.max_regret = 2;
  }
  cloned.interim_pick = {
    quote_id: "B",
    supplier_name: "Supplier B",
    max_regret: 0,
    tied_with: [],
    tie_note: null,
  };
  cloned.clarifications = [];
  cloned.stable = true;
  return cloned;
}

export async function mockExtract(
  _files: File[],
  _pastedText?: string,
  _hintLanguages?: string[],
): Promise<ExtractedBatch> {
  await waitLatency();
  return structuredClone(extractFixture);
}

export async function mockAnalyze(req: AnalyzeRequest): Promise<AnalyzeResult> {
  await waitLatency();
  // mock only, real engine does this
  const quoteB = req.quotes.find((q) => q.quote_id === "B");
  const freight = quoteB?.freight?.value;
  if (freight && freight.lo === freight.hi) {
    if (freight.lo === 12) {
      return structuredClone(resultV2);
    }
    if (freight.lo === 9) {
      return makeTieVariant(resultV1);
    }
    if (freight.lo === 8) {
      return makePickBVariant(resultV1);
    }
  }
  return structuredClone(resultV1);
}

export async function mockParseReply(req: ParseReplyRequest): Promise<ParseReplyResponse> {
  await waitLatency();
  if (req.reply_text.includes("12")) {
    return {
      updates: [
        {
          quote_id: req.pending.quote_id,
          field: req.pending.field,
          lo: 12,
          hi: 12,
          freight_basis: "per_kg",
          verbatim_snippet: req.reply_text.trim(),
          confidence: 0.94,
          needs_review: false,
        },
      ],
      note: null,
    };
  }
  return {
    updates: [],
    note: `Reply did not contain a clear ${req.pending.field} figure`,
  };
}

export async function mockDraft(req: DraftRequest): Promise<DraftResponse> {
  await waitLatency();
  const lang = req.supplier.preferred_language;
  const messageNative =
    lang === "kn"
      ? (draftFixture._alt_kn ?? draftFixture.message_english)
      : lang === "en"
        ? draftFixture.message_english
        : draftFixture.message_native;

  return {
    draft_id: draftFixture.draft_id,
    language: lang,
    message_native: messageNative,
    message_english: draftFixture.message_english,
    needs_owner_approval: true,
    guardrail: structuredClone(draftFixture.guardrail),
    provider: "mock",
  };
}

export async function mockExplain(req: ExplainRequest): Promise<ExplainResponse> {
  await waitLatency();
  if (req.result.stable) {
    return {
      headline: "Supplier C is the confirmed pick with zero worst-case overpayment.",
      bullets: [
        "Supplier C delivers at ₹65.00/kg, which beats Supplier A (₹66.00/kg) and Supplier B (₹68.00/kg).",
        "Both Supplier A and Supplier B are strictly dominated, so no further follow-ups are needed.",
        "The pick holds under 20% bound widening.",
      ],
      guardrail: { passed: true, issues: [] },
      provider: "mock",
    };
  }
  return {
    headline: "Supplier C is the safest pick for now: you can overpay at most ₹1.00/kg.",
    bullets: [
      "Supplier C has an exact delivered cost of ₹65.00/kg and worst-case regret of ₹1.00/kg.",
      "Supplier A (₹66.00/kg) is strictly dominated by Supplier C.",
      "Supplier B ranges from ₹64.00 to ₹70.00/kg depending on freight (₹8–₹14/kg).",
      "Ask Supplier B for their exact freight: they win only below ₹9.00/kg.",
    ],
    guardrail: { passed: true, issues: [] },
    provider: "mock",
  };
}
