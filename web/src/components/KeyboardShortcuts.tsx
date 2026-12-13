import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "./ui/Card";

export function KeyboardShortcuts() {
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);
  const gPressedRef = useRef(false);
  const gTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      if (e.key === "?" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }

      if (e.key === "Escape" && helpOpen) {
        setHelpOpen(false);
        return;
      }

      if (e.key.toLowerCase() === "g" && !e.metaKey && !e.ctrlKey) {
        gPressedRef.current = true;
        if (gTimerRef.current) clearTimeout(gTimerRef.current);
        gTimerRef.current = setTimeout(() => {
          gPressedRef.current = false;
        }, 800);
        return;
      }

      if (gPressedRef.current && e.key.toLowerCase() === "c") {
        e.preventDefault();
        gPressedRef.current = false;
        navigate("/cases");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (gTimerRef.current) clearTimeout(gTimerRef.current);
    };
  }, [helpOpen, navigate]);

  if (!helpOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-[2px]"
      onClick={() => setHelpOpen(false)}
    >
      <Card
        elevated
        className="w-full max-w-sm space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-3">
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">Keyboard shortcuts</h2>
          <button
            type="button"
            aria-label="Close shortcuts help"
            onClick={() => setHelpOpen(false)}
            className="p-1 rounded hover:bg-[var(--surface-2)] text-[var(--muted)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="space-y-2.5 text-[14px]">
          <li className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Go to My comparisons</span>
            <kbd className="px-2 py-0.5 rounded border border-[var(--hairline)] bg-[var(--surface-2)] text-[12px] font-mono">
              g then c
            </kbd>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Toggle this help sheet</span>
            <kbd className="px-2 py-0.5 rounded border border-[var(--hairline)] bg-[var(--surface-2)] text-[12px] font-mono">
              ?
            </kbd>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Close drawers &amp; dialogs</span>
            <kbd className="px-2 py-0.5 rounded border border-[var(--hairline)] bg-[var(--surface-2)] text-[12px] font-mono">
              Esc
            </kbd>
          </li>
        </ul>
      </Card>
    </div>
  );
}
