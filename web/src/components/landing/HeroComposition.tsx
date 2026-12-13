import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { AlertTriangle, Check } from "lucide-react";
import type { MouseEvent } from "react";

export function HeroComposition() {
  const prefersReduced = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 120, damping: 20 });
  const sy = useSpring(my, { stiffness: 120, damping: 20 });

  const bubbleX = useTransform(sx, [-0.5, 0.5], [-10, 10]);
  const bubbleY = useTransform(sy, [-0.5, 0.5], [-8, 8]);
  const winRotateY = useTransform(sx, [-0.5, 0.5], [-10, -4]);
  const winRotateX = useTransform(sy, [-0.5, 0.5], [4, -2]);

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleLeave = () => {
    mx.set(0);
    my.set(0);
  };

  // Axis 62 to 72 -> 10 units
  const toPct = (v: number) => ((v - 62) / 10) * 100;

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{ perspective: "1200px" }}
      className="relative py-4 sm:py-6"
    >
      {/* Floating WhatsApp-style source bubbles behind/around the tilted window */}
      <motion.div
        style={prefersReduced ? undefined : { x: bubbleX, y: bubbleY }}
        className="relative z-20 flex flex-col gap-2.5 max-w-[300px] sm:ml-auto mb-[-36px] mr-2 sm:mr-6"
      >
        <div className="rounded-[14px] rounded-br-[4px] bg-[var(--surface)] border border-[var(--hairline-strong)] shadow-[var(--shadow-sm)] px-3.5 py-2.5 text-[12px] leading-[17px]">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="font-semibold text-[var(--ink)]">Supplier A</span>
            <span className="tabular-nums text-[10px] text-[var(--muted)]">10:14</span>
          </div>
          <p className="text-[var(--muted)] m-0">
            &ldquo;PP granules 60/kg, transport 6/kg extra&rdquo;
          </p>
        </div>

        <div className="rounded-[14px] rounded-br-[4px] bg-[var(--surface)] border border-[var(--caution)]/45 shadow-[var(--shadow-md)] px-3.5 py-2.5 text-[12px] leading-[17px]">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="font-semibold text-[var(--ink)]">Supplier B</span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--caution)]/15 text-[var(--caution)] text-[10px] font-medium">
              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
              Freight unknown
            </span>
          </div>
          <p className="text-[var(--ink)] m-0">
            &ldquo;PP dana 56 rs kg. freight actual alag se&rdquo;
          </p>
        </div>

        <div className="rounded-[14px] rounded-br-[4px] bg-[var(--surface)] border border-[var(--hairline-strong)] shadow-[var(--shadow-sm)] px-3.5 py-2.5 text-[12px] leading-[17px]">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="font-semibold text-[var(--ink)]">Supplier C</span>
            <span className="tabular-nums text-[10px] text-[var(--muted)]">10:21</span>
          </div>
          <p className="text-[var(--muted)] m-0">
            &ldquo;Rate 63/kg. Freight 2/kg to your gate&rdquo;
          </p>
        </div>
      </motion.div>

      {/* Tilted layered instrument window */}
      <motion.div
        style={
          prefersReduced
            ? undefined
            : { rotateY: winRotateY, rotateX: winRotateX, transformStyle: "preserve-3d" }
        }
        className="relative z-10 rounded-[var(--radius-lg)] bg-[var(--surface)] border border-[var(--hairline-strong)] shadow-[var(--shadow-md)] p-5 sm:p-6 pt-12"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] pb-3 mb-5">
          <div>
            <p className="micro-label">LANDED COST · ₹/KG</p>
            <p className="text-[15px] font-semibold text-[var(--ink)] mt-0.5">
              Pick: Supplier C (max regret ₹1.00/kg)
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent)]/12 text-[var(--accent)] text-[11px] font-medium">
            <Check className="h-3 w-3" aria-hidden="true" />
            Safest
          </span>
        </div>

        {/* Calibrated axis + vertical gridlines */}
        <div className="relative space-y-4 pb-2">
          <div
            aria-hidden="true"
            className="hidden sm:flex justify-between absolute inset-y-0 left-[110px] right-[72px] pointer-events-none"
          >
            {[62, 64, 66, 68, 70, 72].map((t) => (
              <div key={t} className="h-full border-l border-[var(--hairline)]" />
            ))}
          </div>

          {/* Pick C worst-case marker at 65 */}
          <div
            aria-hidden="true"
            style={{ left: `calc(110px + (100% - 182px) * ${toPct(65) / 100})` }}
            className="hidden sm:block absolute top-0 bottom-5 border-l border-dashed border-[var(--accent)] z-10"
          />

          {/* Row A: exact 66, dominated */}
          <div className="grid grid-cols-[100px_1fr_64px] items-center gap-2.5">
            <span className="text-[12px] font-medium text-[var(--muted)] truncate">Supplier A</span>
            <div className="relative h-6 flex items-center">
              <div
                style={{ left: `${toPct(66)}%` }}
                className="absolute -translate-x-1/2 h-3 w-3 rotate-45 rounded-[2px] bg-[var(--muted)]/50 border border-[var(--muted)]"
              />
            </div>
            <span className="text-[12px] tabular-nums text-right text-[var(--muted)]">₹66</span>
          </div>

          {/* Row B: range 64..70 */}
          <div className="grid grid-cols-[100px_1fr_64px] items-center gap-2.5">
            <span className="text-[12px] font-medium text-[var(--ink)] truncate">Supplier B</span>
            <div className="relative h-6 flex items-center">
              <motion.div
                initial={prefersReduced ? false : { scaleX: 0.35, opacity: 0.5 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.7, ease: "easeOut" }}
                style={{
                  left: `${toPct(64)}%`,
                  width: `${toPct(70) - toPct(64)}%`,
                  transformOrigin: "left center",
                }}
                className="absolute h-3.5 rounded-full bg-[var(--caution)]/25 border border-[var(--caution)]"
              />
            </div>
            <span className="text-[12px] tabular-nums text-right text-[var(--caution)] font-medium">
              ₹64–70
            </span>
          </div>

          {/* Row C: exact 65, pick */}
          <div className="grid grid-cols-[100px_1fr_64px] items-center gap-2.5">
            <span className="text-[12px] font-semibold text-[var(--accent)] truncate">
              Supplier C
            </span>
            <div className="relative h-6 flex items-center">
              <div
                style={{ left: `${toPct(65)}%` }}
                className="absolute -translate-x-1/2 h-3.5 w-3.5 rotate-45 rounded-[3px] bg-[var(--accent)] shadow-[0_0_0_4px_rgba(10,92,255,0.16)]"
              />
            </div>
            <span className="text-[12px] tabular-nums text-right text-[var(--accent)] font-semibold">
              ₹65
            </span>
          </div>

          <div className="hidden sm:flex justify-between text-[10px] tabular-nums text-[var(--muted)] pl-[110px] pr-[72px] pt-1">
            {[62, 64, 66, 68, 70, 72].map((t) => (
              <span key={t}>₹{t}</span>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
