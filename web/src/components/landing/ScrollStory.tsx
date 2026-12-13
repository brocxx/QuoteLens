import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import { CheckCircle2, MessageSquare, ShieldAlert } from "lucide-react";
import { useRef, useState } from "react";
import draftJson from "../../api/fixtures/draft.response.json";
import type { DraftResponse } from "../../api/types";
import { AnimatedNumber } from "../ui/AnimatedNumber";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";

const draftFixture = draftJson as DraftResponse;

const SCENES = [
  {
    id: 0,
    tag: "SCENE 01 · STICKER PRICE",
    title: "Cheapest sticker price",
    body: "Supplier B quotes ₹56/kg. Next to A (₹60) and C (₹63), B looks like the obvious winner—if you ignore freight.",
  },
  {
    id: 1,
    tag: "SCENE 02 · DELIVERED INTERVALS",
    title: "Add the hidden costs",
    body: "B's freight is an interval (₹8–14/kg from your transporter rate card). B's true cost stretches to ₹64–₹70/kg and overtakes C (₹65/kg).",
  },
  {
    id: 2,
    tag: "SCENE 03 · DOMINANCE",
    title: "Drop what can't win",
    body: "Supplier A's best case (₹66/kg) is strictly worse than C's worst case (₹65/kg). A is eliminated without guesswork.",
  },
  {
    id: 3,
    tag: "SCENE 04 · THE ONE QUESTION",
    title: "Ask the one question",
    body: "Minimax regret picks C today (max overpayment ₹1/kg) and drafts one Hindi question for B's freight. Break-even: ₹9/kg.",
  },
  {
    id: 4,
    tag: "SCENE 05 · STABLE",
    title: "Reply arrives, decision locks",
    body: "B replies \"freight 12\". B collapses to ₹68/kg (dominated by C). Worst-case overpayment drops ₹1.00 → ₹0.00.",
  },
] as const;

export function ScrollStory() {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeScene, setActiveScene] = useState(0);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    if (prefersReduced) return;
    const idx = Math.min(4, Math.max(0, Math.floor(latest * 5)));
    setActiveScene(idx);
  });

  // Axis from 54 to 72 -> 18 units
  const axisMin = 54;
  const axisMax = 72;
  const toPct = (v: number) => ((v - axisMin) / (axisMax - axisMin)) * 100;

  const isSticker = activeScene === 0;
  const isDominated = activeScene >= 2;
  const isAsk = activeScene === 3;
  const isStable = activeScene === 4;

  const regretVal = isStable ? 0 : isSticker ? 5 : 1;

  return (
    <section id="worked-story" ref={containerRef} className="relative py-8">
      <div className="mb-10 space-y-2">
        <p className="micro-label text-[var(--accent)]">WORKED EXAMPLE · 5 SCENES</p>
        <h2 className="text-[32px] sm:text-[40px] leading-[44px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
          Why the cheapest sticker price <span className="font-serif-accent">lies</span>.
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: 5 narrative steps (clicking any step jumps to it) */}
        <div className="lg:col-span-5 space-y-4">
          {SCENES.map((s) => {
            const active = activeScene === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveScene(s.id)}
                className={`w-full text-left rounded-[var(--radius-md)] p-5 border transition-all cursor-pointer ${
                  active
                    ? "bg-[var(--surface)] border-[var(--accent)]/45 shadow-[var(--shadow-sm)]"
                    : "bg-[var(--surface-sunken)]/45 border-[var(--hairline)] hover:border-[var(--hairline-strong)]"
                }`}
              >
                <p className="micro-label text-[var(--accent)]">{s.tag}</p>
                <h3 className="text-[19px] font-semibold text-[var(--ink)] mt-1">{s.title}</h3>
                <p className="text-[14px] leading-[22px] text-[var(--muted)] mt-1.5">{s.body}</p>
              </button>
            );
          })}
        </div>

        {/* Right: Sticky stage */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-4">
          <Card elevated padding="lg" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-4">
              <div>
                <p className="micro-label">
                  {isSticker ? "STICKER PRICE ONLY · ₹/KG" : "DELIVERED COST · ₹/KG"}
                </p>
                <p className="text-[20px] font-semibold text-[var(--ink)] mt-0.5">
                  {isSticker
                    ? "Apparent winner: Supplier B (₹56/kg)"
                    : isStable
                      ? "Confirmed pick: Supplier C (₹65/kg)"
                      : "Safest interim pick: Supplier C (₹65/kg)"}
                </p>
              </div>
              <div className="text-right">
                <p className="micro-label">MAX OVERPAYMENT</p>
                <div className="text-[22px] font-semibold tabular-nums text-[var(--ink)]">
                  <AnimatedNumber value={regretVal} format={(n) => `₹${n.toFixed(2)}/kg`} />
                </div>
              </div>
            </div>

            {/* Stage bars */}
            <div className="relative space-y-5 py-2">
              {!isSticker && (
                <div
                  aria-hidden="true"
                  style={{ left: `calc(156px + (100% - 240px) * ${toPct(65) / 100})` }}
                  className="hidden sm:block absolute top-0 bottom-6 border-l border-dashed border-[var(--accent)] z-10"
                >
                  <span className="absolute -top-2.5 -translate-x-1/2 px-2 py-0.5 rounded bg-[var(--accent)]/12 text-[var(--accent)] text-[10px] tabular-nums font-medium whitespace-nowrap">
                    C: ₹65
                  </span>
                </div>
              )}

              {/* Supplier A */}
              <div className="grid grid-cols-[148px_1fr_76px] items-center gap-2.5">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-[13px] font-medium text-[var(--ink)]">Supplier A</span>
                  {isDominated && <Chip tone="neutral">Dom.</Chip>}
                </div>
                <div className="relative h-7 flex items-center">
                  <motion.div
                    animate={{
                      left: `${toPct(isSticker ? 60 : 66)}%`,
                      opacity: isDominated ? 0.4 : 1,
                    }}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                    className="absolute -translate-x-1/2 h-3.5 w-3.5 rotate-45 rounded-[2px] bg-[var(--muted)]"
                  />
                </div>
                <span className="text-[13px] tabular-nums text-right text-[var(--muted)]">
                  {isSticker ? "₹60" : "₹66"}
                </span>
              </div>

              {/* Supplier B */}
              <div className="grid grid-cols-[148px_1fr_76px] items-center gap-2.5">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-[13px] font-medium text-[var(--ink)]">Supplier B</span>
                  {isSticker && <Chip tone="positive">Lowest</Chip>}
                  {isAsk && <Chip tone="caution">Ask</Chip>}
                </div>
                <div className="relative h-7 flex items-center">
                  {isSticker ? (
                    <motion.div
                      layout
                      style={{ left: `${toPct(56)}%` }}
                      className="absolute -translate-x-1/2 h-4 w-4 rotate-45 rounded-[3px] bg-[var(--positive)]"
                    />
                  ) : isStable ? (
                    <motion.div
                      animate={{ left: `${toPct(68)}%`, opacity: 0.5 }}
                      transition={{ type: "spring", stiffness: 260, damping: 28 }}
                      className="absolute -translate-x-1/2 h-3.5 w-3.5 rotate-45 rounded-[2px] bg-[var(--muted)]"
                    />
                  ) : (
                    <motion.div
                      animate={{
                        left: `${toPct(64)}%`,
                        width: `${toPct(70) - toPct(64)}%`,
                      }}
                      transition={{ type: "spring", stiffness: 260, damping: 28 }}
                      className={`absolute h-4 rounded-full border ${
                        isAsk
                          ? "bg-[var(--caution)]/30 border-[var(--caution)] shadow-[0_0_0_4px_rgba(180,83,9,0.14)]"
                          : "bg-[var(--caution)]/20 border-[var(--caution)]"
                      }`}
                    />
                  )}
                </div>
                <span className="text-[13px] tabular-nums text-right font-medium text-[var(--ink)]">
                  {isSticker ? "₹56" : isStable ? "₹68" : "₹64–70"}
                </span>
              </div>

              {/* Supplier C */}
              <div className="grid grid-cols-[148px_1fr_76px] items-center gap-2.5">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">Supplier C</span>
                  {!isSticker && <Chip tone={isStable ? "positive" : "accent"}>Pick</Chip>}
                </div>
                <div className="relative h-7 flex items-center">
                  <motion.div
                    animate={{ left: `${toPct(isSticker ? 63 : 65)}%` }}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                    className={`absolute -translate-x-1/2 h-4 w-4 rotate-45 rounded-[3px] ${
                      isSticker
                        ? "bg-[var(--ink)]/60"
                        : isStable
                          ? "bg-[var(--positive)] shadow-[0_0_0_4px_rgba(21,128,61,0.18)]"
                          : "bg-[var(--accent)] shadow-[0_0_0_4px_rgba(10,92,255,0.18)]"
                    }`}
                  />
                </div>
                <span className="text-[13px] tabular-nums text-right font-semibold text-[var(--ink)]">
                  {isSticker ? "₹63" : "₹65"}
                </span>
              </div>

              <div className="hidden sm:flex justify-between text-[11px] tabular-nums text-[var(--muted)] pl-[156px] pr-[84px]">
                <span>₹54</span>
                <span>₹60</span>
                <span>₹65</span>
                <span>₹72</span>
              </div>
            </div>

            {/* Scene 4 / 5 footer card */}
            {isAsk && (
              <div className="rounded-[var(--radius-sm)] border border-[var(--caution)]/35 bg-[var(--surface-sunken)] p-4 space-y-2">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--caution)]">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Drafted Hindi message (owner approves before sending)
                </div>
                <p className="text-[14px] text-[var(--ink)] m-0">{draftFixture.message_native}</p>
                <p className="text-[12px] text-[var(--muted)] m-0">
                  Break-even freight: ₹9/kg (never shared with supplier).
                </p>
              </div>
            )}

            {isStable && (
              <div className="rounded-[var(--radius-sm)] border border-[var(--positive)]/35 bg-[var(--positive)]/8 p-4 flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-[var(--positive)] shrink-0" />
                <p className="text-[14px] font-medium text-[var(--ink)] m-0">
                  Decision is stable: Supplier C at ₹65.00/kg. Worst-case regret: ₹0.00/kg.
                </p>
              </div>
            )}

            {!isAsk && !isStable && (
              <div className="rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] p-3.5 flex items-center gap-2.5 text-[13px] text-[var(--muted)]">
                <ShieldAlert className="h-4 w-4 text-[var(--accent)] shrink-0" />
                <span>
                  {isSticker
                    ? "Sticker-price ranking ignores ₹8–₹14/kg freight on Supplier B."
                    : "Click any scene on the left or scroll to step through the decision."}
                </span>
              </div>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}
