import { ShieldCheck } from "lucide-react";

export function TrustBar() {
  return (
    <footer className="border-t border-[var(--hairline)] bg-[var(--surface)]/70 mt-auto">
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-center gap-2 text-[13px] leading-[18px] text-[var(--muted)] text-center">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--positive-text)]" aria-hidden="true" />
        <span>
          Numbers are calculated by deterministic code. AI only reads and drafts. Nothing is sent or
          ordered without you.
        </span>
      </div>
    </footer>
  );
}
