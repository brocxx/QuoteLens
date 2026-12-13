import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import requestV1Json from "../api/fixtures/analyze.request.v1.json";
import resultV1Json from "../api/fixtures/analyze.result.v1.json";
import type { AnalyzeRequest, AnalyzeResult } from "../api/types";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { useCases } from "../state/CaseContext";

const reqV1 = requestV1Json as AnalyzeRequest;
const resV1 = resultV1Json as AnalyzeResult;

function MiniIntervalDemo() {
  const prefersReduced = useReducedMotion();
  const [phase, setPhase] = useState<"initial" | "resolved">("initial");
  const [runKey, setRunKey] = useState(0);

  useEffect(() => {
    setPhase("initial");
    const timer = setTimeout(() => setPhase("resolved"), prefersReduced ? 400 : 2200);
    return () => clearTimeout(timer);
  }, [runKey, prefersReduced]);

  // Axis from 62 to 72 -> 10 units
  const toPct = (val: number) => ((val - 62) / 10) * 100;

  return (
    <Card elevated padding="lg" className="relative overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <p className="text-[13px] font-medium text-[var(--muted)]">
            Worked Example · Polypropylene Granules (INR/kg)
          </p>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)] mt-0.5">
            {phase === "initial"
              ? "Round 1: Ask Supplier B for freight (worst-case regret ₹1.00/kg)"
              : "Round 2: B replies freight ₹12/kg — Supplier C is confirmed (₹0.00 regret)"}
          </h2>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => setRunKey((k) => k + 1)}
        >
          Replay
        </Button>
      </div>

      <div className="relative pt-4 pb-2 space-y-5">
        {/* Vertical marker at C = 65 */}
        <div
          aria-hidden="true"
          // Track column = grid [190px 1fr 90px] with 12px gaps: it starts at 202px and ends 102px
          // before the right edge, so position the marker within the track, not the whole card.
          style={{ left: `calc(202px + (100% - 304px) * ${toPct(65) / 100})` }}
          className="hidden sm:block absolute top-0 bottom-6 border-l border-dashed border-[var(--accent)]/60 z-10 pointer-events-none"
        >
          <span className="absolute -top-1 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[var(--accent)]/12 text-[var(--accent-text)] text-[11px] font-medium tabular-nums whitespace-nowrap">
            Pick C: ₹65
          </span>
        </div>

        {/* Supplier A: exact 66 */}
        <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr_90px] items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-medium text-[var(--ink)] whitespace-nowrap">
              Supplier A
            </span>
            <Chip tone="neutral">Dominated</Chip>
          </div>
          <div className="relative h-7 rounded-full bg-[var(--surface-2)] border border-[var(--hairline)]">
            <div
              style={{ left: `${toPct(66)}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 rotate-45 rounded-[2px] bg-[var(--muted)]/50 border border-[var(--muted)]"
              title="Supplier A: ₹66/kg"
            />
          </div>
          <span className="text-[13px] text-[var(--muted)] tabular-nums sm:text-right">₹66.00</span>
        </div>

        {/* Supplier B: [64, 70] -> [68, 68] */}
        <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr_90px] items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-medium text-[var(--ink)] whitespace-nowrap">
              Supplier B
            </span>
            <Chip tone={phase === "initial" ? "caution" : "neutral"}>
              {phase === "initial" ? "Ask freight" : "Dominated"}
            </Chip>
          </div>
          <div className="relative h-7 rounded-full bg-[var(--surface-2)] border border-[var(--hairline)]">
            <motion.div
              initial={false}
              animate={{
                left: phase === "initial" ? `${toPct(64)}%` : `${toPct(68) - 1.2}%`,
                width: phase === "initial" ? `${toPct(70) - toPct(64)}%` : "2.4%",
              }}
              transition={
                prefersReduced ? { duration: 0.2 } : { type: "spring", stiffness: 260, damping: 28 }
              }
              className={`absolute top-1.5 bottom-1.5 rounded-full ${
                phase === "initial"
                  ? "bg-[var(--caution)]/25 border border-[var(--caution)]"
                  : "bg-[var(--muted)]/35 border border-[var(--muted)]"
              }`}
            />
          </div>
          <span className="text-[13px] text-[var(--ink)] font-medium tabular-nums sm:text-right">
            {phase === "initial" ? "₹64–₹70" : "₹68.00"}
          </span>
        </div>

        {/* Supplier C: exact 65 */}
        <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr_90px] items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-medium text-[var(--ink)] whitespace-nowrap">
              Supplier C
            </span>
            <Chip tone="accent">Pick</Chip>
          </div>
          <div className="relative h-7 rounded-full bg-[var(--surface-2)] border border-[var(--hairline)]">
            <div
              style={{ left: `${toPct(65)}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-4 w-4 rotate-45 rounded-[3px] bg-[var(--accent)] shadow-[0_0_0_4px_rgba(0,113,227,0.18)]"
              title="Supplier C: ₹65/kg"
            />
          </div>
          <span className="text-[13px] text-[var(--accent-text)] font-semibold tabular-nums sm:text-right">
            ₹65.00
          </span>
        </div>

        <div className="flex justify-between text-[11px] text-[var(--muted)] tabular-nums pt-1 px-1 sm:pl-[202px] sm:pr-[102px]">
          <span>₹62</span>
          <span>₹64</span>
          <span>₹66</span>
          <span>₹68</span>
          <span>₹70</span>
          <span>₹72</span>
        </div>
      </div>
    </Card>
  );
}

function StepIllustration({ kind }: { kind: "read" | "bound" | "ask" }) {
  if (kind === "read") {
    return (
      <svg
        viewBox="0 0 64 40"
        className="h-10 w-16 text-[var(--accent-text)]"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="2"
          y="4"
          width="26"
          height="32"
          rx="5"
          stroke="currentColor"
          strokeWidth="1.75"
          opacity="0.45"
        />
        <path
          d="M8 13h14M8 20h10M8 27h12"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M34 20h10m0 0-4-4m4 4-4 4"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="48"
          y="8"
          width="14"
          height="24"
          rx="4"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="1.75"
        />
      </svg>
    );
  }
  if (kind === "bound") {
    return (
      <svg
        viewBox="0 0 64 40"
        className="h-10 w-16 text-[var(--accent-text)]"
        fill="none"
        aria-hidden="true"
      >
        <line
          x1="6"
          y1="20"
          x2="58"
          y2="20"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.3"
        />
        <rect
          x="14"
          y="13"
          width="36"
          height="14"
          rx="7"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <circle cx="14" cy="20" r="3" fill="currentColor" />
        <circle cx="50" cy="20" r="3" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 64 40"
      className="h-10 w-16 text-[var(--accent-text)]"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="6"
        y="6"
        width="40"
        height="24"
        rx="7"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M16 15h20M16 21h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle
        cx="52"
        cy="28"
        r="6"
        fill="var(--positive)"
        fillOpacity="0.2"
        stroke="var(--positive)"
        strokeWidth="1.75"
      />
      <path
        d="M49.5 28l1.7 1.7 3.3-3.4"
        stroke="var(--positive)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const { createCase } = useCases();

  const handleLoadWorkedExample = () => {
    const id = `demo-${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    createCase({
      id,
      createdAt: now,
      updatedAt: now,
      status: "waiting_for_reply",
      materialLabel: reqV1.material_label,
      orderQtyKg: reqV1.order_qty_kg,
      basis: reqV1.basis,
      costOfCapitalPct: reqV1.owner.cost_of_capital_pct_annual,
      itcEligible: reqV1.owner.itc_eligible,
      requiredGrade: reqV1.required_grade ?? null,
      extractedBatch: null,
      analyzeRequest: reqV1,
      analyzeResult: resV1,
      rounds: [
        {
          round: 1,
          label: "Initial quotes + rate card",
          maxRegret: resV1.interim_pick?.max_regret ?? 0,
          pickQuoteId: resV1.interim_pick?.quote_id ?? null,
        },
      ],
    });
    navigate(`/case/${id}`);
  };

  return (
    <div className="space-y-16 sm:space-y-20">
      <section className="relative rounded-[var(--radius-lg)] py-8 sm:py-14 overflow-hidden">
        {/* Restrained ambient hero mesh (< 12% opacity) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-[680px] rounded-full blur-3xl opacity-[0.10]"
          style={{
            background: "radial-gradient(circle, var(--accent) 0%, transparent 70%)",
          }}
        />

        <div className="relative max-w-3xl space-y-6">
          <h1 className="text-[38px] leading-[44px] sm:text-[56px] sm:leading-[60px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
            Know which missing detail changes your decision.
          </h1>
          <p className="text-[18px] leading-[28px] text-[var(--muted)] max-w-2xl">
            Supplier quotes arrive incomplete. Instead of guessing or chasing every field, QuoteLens
            models missing terms as intervals and finds the one question that prevents overpayment.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              size="lg"
              icon={<ArrowRight className="h-4 w-4" />}
              onClick={() => navigate("/new")}
            >
              Compare quotes
            </Button>
            <Button size="lg" variant="secondary" onClick={handleLoadWorkedExample}>
              Load the worked example
            </Button>
          </div>
        </div>
      </section>

      <section aria-label="Worked example preview">
        <MiniIntervalDemo />
      </section>

      <section aria-label="How it works" className="space-y-6">
        <h2 className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          How it works
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="space-y-3">
            <StepIllustration kind="read" />
            <h3 className="text-[18px] font-semibold text-[var(--ink)]">1. Read</h3>
            <p className="text-[15px] leading-[22px] text-[var(--muted)]">
              Extract rates from WhatsApp text, photos, PDFs, or voice notes—every field linked to
              its source snippet for your verification.
            </p>
          </Card>

          <Card className="space-y-3">
            <StepIllustration kind="bound" />
            <h3 className="text-[18px] font-semibold text-[var(--ink)]">2. Bound</h3>
            <p className="text-[15px] leading-[22px] text-[var(--muted)]">
              Deterministic Indian landed-cost math keeps unknowns as honest intervals from your
              rate cards or past invoices. Never guessed.
            </p>
          </Card>

          <Card className="space-y-3">
            <StepIllustration kind="ask" />
            <h3 className="text-[18px] font-semibold text-[var(--ink)]">3. Ask</h3>
            <p className="text-[15px] leading-[22px] text-[var(--muted)]">
              Minimax regret pinpoints the single unknown that can flip your pick and drafts one
              polite message in your supplier&apos;s language.
            </p>
          </Card>
        </div>
      </section>
    </div>
  );
}
