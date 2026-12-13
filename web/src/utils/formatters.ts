const inrFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatINR(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `₹${inrFormatter.format(value)}`;
}

export function formatINRPerKg(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `₹${inrFormatter.format(value)}/kg`;
}

export function formatRangePerKg(lo: number, hi: number): string {
  if (Math.abs(hi - lo) < 0.0001) {
    return formatINRPerKg(lo);
  }
  return `₹${compactFormatter.format(lo)}–₹${compactFormatter.format(hi)}/kg`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return compactFormatter.format(value);
}

/** Honest caption for who wrote a draft or explanation (the backend reports what it really used). */
export function providerLabel(provider: "lyzr" | "gemini" | "mock"): string {
  switch (provider) {
    case "lyzr":
      return "Drafted by Lyzr agent";
    case "gemini":
      return "Drafted by Gemini";
    case "mock":
      return "Written from a template";
  }
}

/** Engine exclusion codes in plain words for the owner. */
export function formatExclusionReason(code: string): string {
  switch (code) {
    case "unbounded_price":
      return "price not stated";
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
