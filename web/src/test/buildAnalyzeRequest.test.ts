import { describe, expect, it } from "vitest";
import { buildAnalyzeRequest, type VerifiedQuoteRow } from "../utils/buildAnalyzeRequest";

const baseRow: VerifiedQuoteRow = {
  quoteId: "B",
  supplierName: "Supplier B",
  material: "Polypropylene granules",
  grade: "Homopolymer",
  spec: "",
  price: "56",
  priceUnit: "kg",
  kgPerUnit: "",
  priceProvenance: { kind: "document", ref: "src-B", snippet: "PP dana 56 rs kg" },
  freight: {
    mode: "range",
    lo: "8",
    hi: "14",
    provenanceKind: "rate_card",
    provenanceRef: "Transporter rate card",
    provenanceSnippet: "Rs 8-14 per kg",
  },
  freightBasis: "per_kg",
  gstRatePct: {
    mode: "unknown",
    lo: "",
    hi: "",
    provenanceKind: "owner_input",
    provenanceRef: "",
  },
  paymentDays: {
    mode: "exact",
    lo: "0",
    hi: "0",
    provenanceKind: "document",
    provenanceRef: "src-B",
  },
};

describe("buildAnalyzeRequest", () => {
  it("converts exact, range, and unknown fields accurately", () => {
    const req = buildAnalyzeRequest({
      requestId: "req-1",
      materialLabel: "Polypropylene granules",
      orderQtyKg: 1000,
      basis: "net_cost",
      requiredGrade: "Homopolymer",
      costOfCapitalPct: 14,
      itcEligible: true,
      rows: [baseRow],
    });

    expect(req.request_id).toBe("req-1");
    expect(req.quotes).toHaveLength(1);
    const q = req.quotes[0];
    expect(q.grade).toBe("Homopolymer");
    expect(q.spec).toBeNull();
    expect(q.freight).toEqual({
      value: {
        lo: 8,
        hi: 14,
        provenance: {
          kind: "rate_card",
          ref: "Transporter rate card",
          snippet: "Rs 8-14 per kg",
        },
      },
      basis: "per_kg",
    });
    expect(q.gst_rate_pct).toBeNull();
    expect(q.payment_days?.lo).toBe(0);
    expect(q.payment_days?.hi).toBe(0);
  });

  it("sets freight to null when mode is unknown", () => {
    const unknownFreightRow: VerifiedQuoteRow = {
      ...baseRow,
      freight: {
        mode: "unknown",
        lo: "",
        hi: "",
        provenanceKind: "owner_input",
        provenanceRef: "",
      },
    };
    const req = buildAnalyzeRequest({
      requestId: "req-2",
      materialLabel: "PP",
      orderQtyKg: 500,
      basis: "net_cost",
      requiredGrade: null,
      costOfCapitalPct: 14,
      itcEligible: true,
      rows: [unknownFreightRow],
    });
    expect(req.quotes[0].freight).toBeNull();
  });
});

describe("provenance follows who supplied the number", () => {
  const build = (row: VerifiedQuoteRow) =>
    buildAnalyzeRequest({
      requestId: "req-p",
      materialLabel: "PP",
      orderQtyKg: 1000,
      basis: "net_cost",
      requiredGrade: null,
      costOfCapitalPct: 14,
      itcEligible: true,
      rows: [row],
    }).quotes[0];

  it("keeps document provenance when the extracted value is unchanged", () => {
    const q = build({
      ...baseRow,
      extractedPrice: "56",
      freight: {
        mode: "exact",
        lo: "6",
        hi: "6",
        provenanceKind: "document",
        provenanceRef: "src-A",
        provenanceSnippet: "transport 6/kg extra",
        extractedValue: "6",
      },
    });
    expect(q.price.value.provenance).toEqual(baseRow.priceProvenance);
    expect(q.freight?.value.provenance).toEqual({
      kind: "document",
      ref: "src-A",
      snippet: "transport 6/kg extra",
    });
  });

  it("switches to owner_input when the owner edits an extracted number", () => {
    const q = build({
      ...baseRow,
      price: "55",
      extractedPrice: "56",
      freight: {
        mode: "exact",
        lo: "7",
        hi: "7",
        provenanceKind: "document",
        provenanceRef: "src-A",
        provenanceSnippet: "transport 6/kg extra",
        extractedValue: "6",
      },
    });
    expect(q.price.value.provenance).toEqual({ kind: "owner_input", ref: "owner-verified" });
    expect(q.freight?.value.provenance).toEqual({ kind: "owner_input", ref: "owner-verified" });
  });

  it("treats a value typed into an unknown field as owner input", () => {
    const q = build({
      ...baseRow,
      gstRatePct: {
        mode: "exact",
        lo: "18",
        hi: "18",
        provenanceKind: "rate_card",
        provenanceRef: "",
      },
    });
    expect(q.gst_rate_pct?.provenance).toEqual({ kind: "owner_input", ref: "owner-verified" });
  });
});
