import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MotionConfig } from "framer-motion";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import requestV1Json from "../api/fixtures/analyze.request.v1.json";
import resultV1Json from "../api/fixtures/analyze.result.v1.json";
import resultV2Json from "../api/fixtures/analyze.result.v2.json";
import type { AnalyzeRequest, AnalyzeResult } from "../api/types";
import { ToastProvider } from "../components/ui/Toast";
import { DecisionPage } from "../pages/DecisionPage";
import { CaseProvider, type CaseRecord } from "../state/CaseContext";
import { saveCases } from "../state/storage";
import { ThemeProvider } from "../state/ThemeContext";

const reqV1 = requestV1Json as AnalyzeRequest;
const resV1 = resultV1Json as AnalyzeResult;
const resV2 = resultV2Json as AnalyzeResult;

function renderDecisionWithResult(result: AnalyzeResult) {
  const record: CaseRecord = {
    id: "case-test",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    status: result.stable ? "stable" : "waiting_for_reply",
    materialLabel: "PP granules",
    orderQtyKg: 1000,
    basis: "net_cost",
    costOfCapitalPct: 14,
    itcEligible: true,
    requiredGrade: "Homopolymer",
    extractedBatch: null,
    analyzeRequest: reqV1,
    analyzeResult: result,
    rounds: [],
  };
  saveCases([record]);

  return render(
    <ThemeProvider>
      <CaseProvider>
        <MotionConfig reducedMotion="always">
          <ToastProvider>
            <MemoryRouter initialEntries={["/case/case-test"]}>
              <Routes>
                <Route path="/case/:id" element={<DecisionPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </MotionConfig>
      </CaseProvider>
    </ThemeProvider>,
  );
}

describe("DecisionPage variants", () => {
  it("renders golden v1 interim pick and rank-1 clarification", () => {
    renderDecisionWithResult(resV1);
    expect(screen.getByText(/Interim pick:/i)).toBeInTheDocument();
    expect(screen.getByText(/Holds \+20%/i)).toBeInTheDocument();
    expect(screen.getByText(/Ask Supplier B:/i)).toBeInTheDocument();
  });

  it("renders golden v2 stable decision state", () => {
    renderDecisionWithResult(resV2);
    expect(screen.getAllByText(/Decision is stable/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Decision is stable: Supplier C/i)).toBeInTheDocument();
  });

  it("renders tie banner when ties exist", () => {
    const tieRes = structuredClone(resV1);
    tieRes.ties = [
      {
        quote_ids: ["B", "C"],
        note: "tied on worst-case regret; shown with lower worst-case cost first.",
      },
    ];
    renderDecisionWithResult(tieRes);
    expect(screen.getByText(/Tie detected: B & C/i)).toBeInTheDocument();
  });

  it("renders fragile warning and excluded supplier reason", () => {
    const fragileExcl = structuredClone(resV1);
    fragileExcl.sensitivity.pick_stable = false;
    fragileExcl.sensitivity.fragile = true;
    fragileExcl.costs.push({
      quote_id: "D",
      supplier_name: "Supplier D",
      status: "excluded",
      cost: null,
      at_lo: null,
      at_hi: null,
      views: { cash_outflow: null, net_cost: null, financing_adjusted: null },
      dominated_by: null,
      max_regret: null,
      exclusion_reasons: ["unbounded_freight"],
      inputs_used: [],
    });
    renderDecisionWithResult(fragileExcl);
    expect(screen.getByText(/Fragile pick/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Suppliers/i }));
    expect(screen.getAllByText(/Supplier D/i).length).toBeGreaterThan(0);
    // Shown on the cost strip and in the excluded-suppliers list, in plain words both times.
    expect(screen.getAllByText(/freight not stated/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/unbounded_freight/)).not.toBeInTheDocument();
  });
});
