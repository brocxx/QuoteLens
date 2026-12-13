import { AnimatePresence, motion } from "framer-motion";
import { FileText, X } from "lucide-react";
import { useEffect } from "react";
import type { ExtractedBatch, SourceRef } from "../api/types";

type SourcePanelProps = {
  open: boolean;
  sourceRef: SourceRef | null;
  sources: ExtractedBatch["sources"];
  fieldLabel?: string;
  onClose: () => void;
};

function renderHighlightedPreview(text: string, snippet: string) {
  if (!snippet.trim()) return <span>{text}</span>;
  const idx = text.toLowerCase().indexOf(snippet.toLowerCase());
  if (idx === -1) {
    return (
      <div className="space-y-3">
        <p className="whitespace-pre-wrap text-[14px] leading-[22px] text-[var(--ink)]">{text}</p>
        <div className="rounded-[10px] border border-[var(--accent)]/30 bg-[var(--accent)]/10 p-3">
          <p className="text-[11px] font-medium text-[var(--accent-text)] mb-1">Cited snippet</p>
          <p className="text-[13px] text-[var(--ink)]">{snippet}</p>
        </div>
      </div>
    );
  }
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + snippet.length);
  const after = text.slice(idx + snippet.length);
  return (
    <p className="whitespace-pre-wrap text-[14px] leading-[22px] text-[var(--ink)]">
      {before}
      <mark className="rounded px-1 py-0.5 bg-[var(--accent)]/20 text-[var(--ink)] font-medium">
        {match}
      </mark>
      {after}
    </p>
  );
}

export function SourcePanel({ open, sourceRef, sources, fieldLabel, onClose }: SourcePanelProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sourceDoc = sourceRef
    ? sources.find((s) => s.source_id === sourceRef.source_id)
    : undefined;

  return (
    <AnimatePresence>
      {open && sourceRef && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Source snippet"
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
                  Source provenance
                </p>
                <h2 className="text-[20px] font-semibold text-[var(--ink)] mt-0.5">
                  {fieldLabel ? `Cited for ${fieldLabel}` : "Source document"}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close source panel"
                className="p-1.5 rounded-[10px] hover:bg-[var(--surface-2)] text-[var(--muted)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--muted)]">
              <FileText className="h-4 w-4 text-[var(--accent-text)]" />
              <span className="font-medium text-[var(--ink)]">
                {sourceDoc?.filename ?? sourceRef.source_id}
              </span>
              {sourceRef.locator && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--surface-2)] border border-[var(--hairline)] text-[12px]">
                  {sourceRef.locator}
                </span>
              )}
            </div>

            <div className="rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-2)] p-4">
              {sourceDoc?.text_preview ? (
                renderHighlightedPreview(sourceDoc.text_preview, sourceRef.snippet)
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[12px] font-medium text-[var(--muted)]">Verbatim snippet</p>
                  <p className="text-[14px] text-[var(--ink)]">{sourceRef.snippet}</p>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
