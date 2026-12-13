import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from "react";
import type { AnalyzeRequest, AnalyzeResult, Basis, ExtractedBatch } from "../api/types";
import { loadCases, saveCases } from "./storage";

export type CaseStatus = "needs_verification" | "waiting_for_reply" | "stable";

export type DecisionRound = {
  round: number;
  label: string;
  maxRegret: number;
  pickQuoteId: string | null;
};

export type CaseRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: CaseStatus;
  materialLabel: string;
  orderQtyKg: number;
  basis: Basis;
  costOfCapitalPct: number;
  itcEligible: boolean;
  requiredGrade: string | null;
  extractedBatch: ExtractedBatch | null;
  analyzeRequest: AnalyzeRequest | null;
  analyzeResult: AnalyzeResult | null;
  rounds: DecisionRound[];
};

type CaseAction =
  | { type: "CREATE_CASE"; payload: CaseRecord }
  | { type: "UPDATE_CASE"; payload: { id: string; patch: Partial<CaseRecord> } }
  | { type: "DELETE_CASE"; payload: { id: string } }
  | { type: "DUPLICATE_CASE"; payload: { id: string; newId: string } };

function caseReducer(state: CaseRecord[], action: CaseAction): CaseRecord[] {
  switch (action.type) {
    case "CREATE_CASE":
      return [action.payload, ...state];
    case "UPDATE_CASE":
      return state.map((c) =>
        c.id === action.payload.id
          ? { ...c, ...action.payload.patch, updatedAt: new Date().toISOString() }
          : c,
      );
    case "DELETE_CASE":
      return state.filter((c) => c.id !== action.payload.id);
    case "DUPLICATE_CASE": {
      const target = state.find((c) => c.id === action.payload.id);
      if (!target) return state;
      const now = new Date().toISOString();
      const copy: CaseRecord = {
        ...structuredClone(target),
        id: action.payload.newId,
        materialLabel: `${target.materialLabel} (copy)`,
        createdAt: now,
        updatedAt: now,
      };
      return [copy, ...state];
    }
    default:
      return state;
  }
}

type CaseContextValue = {
  cases: CaseRecord[];
  getCase: (id: string) => CaseRecord | undefined;
  createCase: (record: CaseRecord) => void;
  updateCase: (id: string, patch: Partial<CaseRecord>) => void;
  deleteCase: (id: string) => void;
  duplicateCase: (id: string) => string;
};

const CaseContext = createContext<CaseContextValue | null>(null);

export function CaseProvider({ children }: { children: ReactNode }) {
  const [cases, dispatch] = useReducer(caseReducer, undefined, () => loadCases<CaseRecord>());

  useEffect(() => {
    saveCases(cases);
  }, [cases]);

  const value = useMemo<CaseContextValue>(
    () => ({
      cases,
      getCase: (id) => cases.find((c) => c.id === id),
      createCase: (record) => dispatch({ type: "CREATE_CASE", payload: record }),
      updateCase: (id, patch) => dispatch({ type: "UPDATE_CASE", payload: { id, patch } }),
      deleteCase: (id) => dispatch({ type: "DELETE_CASE", payload: { id } }),
      duplicateCase: (id) => {
        const newId = `case-${Date.now().toString(36)}`;
        dispatch({ type: "DUPLICATE_CASE", payload: { id, newId } });
        return newId;
      },
    }),
    [cases],
  );

  return <CaseContext.Provider value={value}>{children}</CaseContext.Provider>;
}

export function useCases(): CaseContextValue {
  const ctx = useContext(CaseContext);
  if (!ctx) throw new Error("useCases must be used within CaseProvider");
  return ctx;
}
