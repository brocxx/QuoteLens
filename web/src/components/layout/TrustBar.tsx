import { Lock } from "lucide-react";
import { Container } from "./Container";

export function TrustBar() {
  return (
    <footer className="border-t border-[var(--hairline)] bg-[var(--bg)] mt-auto">
      <Container className="py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px] leading-[18px] text-[var(--muted)]">
        <div className="flex items-center gap-2 text-center sm:text-left">
          <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--positive)]" aria-hidden="true" />
          <span>
            Numbers are calculated by deterministic code. AI only reads and drafts. Nothing is sent,
            awarded or paid without you.
          </span>
        </div>
        <span className="micro-label shrink-0">INR · PER KG · DETERMINISTIC</span>
      </Container>
    </footer>
  );
}
