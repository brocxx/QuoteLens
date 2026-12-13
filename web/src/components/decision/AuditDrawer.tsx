import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect } from "react";
import type { AnalyzeResult } from "../../api/types";

type AuditDrawerProps = {
  open: boolean;
  audit: AnalyzeResult["audit"];
  onClose: () => void;
};

export function AuditDrawer({ open, audit, onClose }: AuditDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="How this was calculated"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            className="relative z-10 w-full max-w-md bg-[var(--surface)] border-l border-[var(--hairline)] shadow-[var(--shadow-md)] p-6 flex flex-col gap-5 overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] pb-4">
              <div>
                <p className="text-[12px] font-medium text-[var(--accent-text)] uppercase tracking-wider">
                  Deterministic audit log
                </p>
                <h2 className="text-[20px] font-semibold text-[var(--ink)] mt-0.5">
                  How this was calculated
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close audit drawer"
                className="p-1.5 rounded-[10px] hover:bg-[var(--surface-2)] text-[var(--muted)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <ol className="space-y-4">
              {audit.map((entry, idx) => (
                <li key={`${entry.step}-${idx}`} className="flex gap-3">
                  <span className="h-6 w-6 shrink-0 rounded-full bg-[var(--accent)]/12 text-[var(--accent-text)] text-[12px] font-semibold flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-semibold uppercase tracking-wide text-[var(--ink)]">
                      {entry.step}
                    </p>
                    <p className="text-[14px] leading-[20px] text-[var(--muted)]">{entry.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
