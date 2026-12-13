import { describe, expect, it } from "vitest";
import {
  formatCompactNumber,
  formatINR,
  formatINRPerKg,
  formatRangePerKg,
} from "../utils/formatters";

describe("formatters", () => {
  it("formats INR values with en-IN grouping and two decimals", () => {
    expect(formatINR(65)).toBe("₹65.00");
    expect(formatINR(125000.5)).toBe("₹1,25,000.50");
    expect(formatINR(Number.NaN)).toBe("—");
  });

  it("formats INR per kg", () => {
    expect(formatINRPerKg(65)).toBe("₹65.00/kg");
    expect(formatINRPerKg(99.0233)).toBe("₹99.02/kg");
  });

  it("formats ranges and collapses exact intervals", () => {
    expect(formatRangePerKg(65, 65)).toBe("₹65.00/kg");
    expect(formatRangePerKg(64, 70)).toBe("₹64–₹70/kg");
  });

  it("formats compact numbers", () => {
    expect(formatCompactNumber(1000)).toBe("1,000");
  });
});
