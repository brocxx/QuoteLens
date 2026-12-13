import { ArrowRight, Code2, Lock, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import requestV1Json from "../api/fixtures/analyze.request.v1.json";
import resultV1Json from "../api/fixtures/analyze.result.v1.json";
import type { AnalyzeRequest, AnalyzeResult } from "../api/types";
import { HeroComposition } from "../components/landing/HeroComposition";
import { ScrollStory } from "../components/landing/ScrollStory";
import { Button } from "../components/ui/Button";
import { useCases } from "../state/CaseContext";

const reqV1 = requestV1Json as AnalyzeRequest;
const resV1 = resultV1Json as AnalyzeResult;

export function LandingPage() {
  const navigate = useNavigate();
  const { createCase } = useCases();

  const bMaxRegret = resV1.costs.find((c) => c.quote_id === "B")?.max_regret ?? 5;
  const pickMaxRegret = resV1.interim_pick?.max_regret ?? 1;
  const questionCount = resV1.clarifications.length;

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
    <div className="space-y-24 lg:space-y-32">
      {/* 1. Split Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center pt-4 lg:pt-8">
        <div className="lg:col-span-6 space-y-6">
          <p className="micro-label text-[var(--accent)]">FOR SMALL FACTORIES · SUPPLIER QUOTES</p>
          <h1 className="text-[44px] leading-[48px] sm:text-[64px] sm:leading-[68px] lg:text-[72px] lg:leading-[74px] font-semibold tracking-[-0.04em] text-[var(--ink)]">
            Know which missing detail{" "}
            <span className="font-serif-accent text-[var(--accent)]">changes</span> your decision.
          </h1>
          <p className="text-[17px] leading-[27px] text-[var(--muted)] max-w-xl">
            Supplier rates on WhatsApp hide freight, tax, and payment terms. QuoteLens models
            missing figures as intervals and pinpoints the one question that stops overpayment.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              size="lg"
              icon={<ArrowRight className="h-4 w-4" />}
              onClick={() => navigate("/new")}
            >
              Compare quotes
            </Button>
            <Button
              size="lg"
              variant="secondary"
              onClick={() => {
                document.getElementById("worked-story")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              Watch the worked example
            </Button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <HeroComposition />
        </div>
      </section>

      {/* 2. Scroll-linked 5-scene story */}
      <ScrollStory />

      {/* 3. Numbers strip */}
      <section
        aria-label="Worked example figures"
        className="border-y border-[var(--hairline)] py-12"
      >
        <div className="flex items-center justify-between gap-4 mb-8">
          <p className="micro-label">WORKED EXAMPLE · SYNTHETIC NUMBERS</p>
          <button
            type="button"
            onClick={handleLoadWorkedExample}
            className="text-[13px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Load the worked example →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-1.5">
            <p className="text-[44px] sm:text-[56px] leading-none font-semibold tabular-nums text-[var(--ink)]">
              ₹{bMaxRegret}/kg
            </p>
            <p className="text-[14px] text-[var(--muted)]">
              Worst-case overpayment if you pick the cheapest sticker price (Supplier B).
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-[44px] sm:text-[56px] leading-none font-semibold tabular-nums text-[var(--accent)]">
              ₹{pickMaxRegret}/kg
            </p>
            <p className="text-[14px] text-[var(--muted)]">
              Worst-case overpayment with QuoteLens&apos;s interim pick (Supplier C).
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-[44px] sm:text-[56px] leading-none font-semibold tabular-nums text-[var(--ink)]">
              {questionCount}
            </p>
            <p className="text-[14px] text-[var(--muted)]">
              Follow-up question needed to collapse uncertainty and lock the decision.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Ruled Trust comparison table */}
      <section aria-label="Strict AI boundary" className="space-y-6">
        <div className="space-y-2 max-w-2xl">
          <p className="micro-label">DETERMINISTIC BOUNDARY</p>
          <h2 className="text-[28px] sm:text-[36px] leading-[42px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
            AI reads and drafts. Code calculates and ranks.{" "}
            <span className="font-serif-accent">You</span> approve.
          </h2>
        </div>

        <div className="rounded-[var(--radius-md)] border border-[var(--hairline)] bg-[var(--surface)] overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--hairline)]">
            <div className="p-6 sm:p-8 space-y-4">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                What the AI does
              </div>
              <ul className="space-y-2.5 text-[14px] text-[var(--muted)] list-none p-0 m-0">
                <li className="border-t border-[var(--hairline)] pt-2.5">
                  Reads WhatsApp texts, PDFs, photos &amp; voice notes into fields linked to
                  verbatim snippets.
                </li>
                <li className="border-t border-[var(--hairline)] pt-2.5">
                  Drafts one polite follow-up question in English, Hindi, or Kannada.
                </li>
                <li className="border-t border-[var(--hairline)] pt-2.5">
                  Summarises the engine&apos;s decision in plain words—checked by a deterministic
                  number guardrail.
                </li>
              </ul>
            </div>

            <div className="p-6 sm:p-8 space-y-4">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                <Code2 className="h-4 w-4 text-[var(--positive)]" aria-hidden="true" />
                What deterministic Python does
              </div>
              <ul className="space-y-2.5 text-[14px] text-[var(--muted)] list-none p-0 m-0">
                <li className="border-t border-[var(--hairline)] pt-2.5">
                  Normalises units (kg, quintal, tonne, per-order freight) with exact Decimal math.
                </li>
                <li className="border-t border-[var(--hairline)] pt-2.5">
                  Computes GST cash outflow, ITC net cost, payment-term financing, dominance, and
                  minimax regret.
                </li>
                <li className="border-t border-[var(--hairline)] pt-2.5 flex items-center gap-2">
                  <Lock
                    className="h-3.5 w-3.5 text-[var(--positive)] shrink-0"
                    aria-hidden="true"
                  />
                  Never guesses missing bounds, never awards orders, never sends messages.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Final CTA band */}
      <section className="rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface-sunken)] p-8 sm:p-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <p className="micro-label">READY TO COMPARE</p>
          <h2 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Paste your supplier messages in 30 seconds.
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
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
      </section>
    </div>
  );
}
