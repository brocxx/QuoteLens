import { ArrowRight, Check, Info, RefreshCw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { AnimatedNumber } from "../components/ui/AnimatedNumber";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Skeleton } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { useTheme } from "../state/ThemeContext";
import { formatINRPerKg } from "../utils/formatters";

function PrimitiveShowcase({ title }: { title: string }) {
  const [cost, setCost] = useState(65);
  const { showToast } = useToast();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink)]">{title}</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <p className="text-[13px] font-medium text-[var(--muted)] mb-4">Buttons</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<ArrowRight className="h-4 w-4" />}>
              Compare quotes
            </Button>
            <Button variant="secondary">Load example</Button>
            <Button variant="ghost">Reset</Button>
            <Button variant="danger" size="sm">
              Delete
            </Button>
            <Button variant="secondary" size="sm" loading>
              Analyzing
            </Button>
          </div>
        </Card>

        <Card elevated>
          <p className="text-[13px] font-medium text-[var(--muted)] mb-4">Chips &amp; Status</p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Chip tone="neutral">Dominated</Chip>
            <Chip tone="accent" icon={<Info className="h-3 w-3" />}>
              Interim pick
            </Chip>
            <Chip tone="positive" icon={<Check className="h-3 w-3" />}>
              Stable
            </Chip>
            <Chip tone="caution" icon={<ShieldAlert className="h-3 w-3" />}>
              Needs review
            </Chip>
            <Chip tone="danger">Excluded</Chip>
          </div>
        </Card>

        <Card>
          <p className="text-[13px] font-medium text-[var(--muted)] mb-3">
            AnimatedNumber &amp; Tabular Figures
          </p>
          <div className="flex items-baseline justify-between gap-4">
            <div className="text-[32px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              <AnimatedNumber value={cost} format={formatINRPerKg} />
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setCost((c) => Math.max(50, c - 3))}
              >
                -₹3
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => setCost((c) => (c === 65 ? 68 : 65))}
              >
                Toggle ₹65 / ₹68
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <p className="text-[13px] font-medium text-[var(--muted)] mb-3">Skeleton &amp; Toasts</p>
          <div className="space-y-2.5 mb-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => showToast("Analysis complete: Supplier C picked.", "success")}
            >
              Success toast
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => showToast("Freight unknown for Supplier B.", "info")}
            >
              Info toast
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => showToast("Request timed out. Retry.", "error")}
            >
              Error toast
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function StyleguidePage() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--hairline)] pb-6">
        <div>
          <p className="text-[13px] font-medium text-[var(--accent-text)] mb-1">Design System</p>
          <h1 className="text-[36px] sm:text-[40px] leading-[44px] font-semibold tracking-[-0.02em]">
            QuoteLens Primitives
          </h1>
          <p className="text-[16px] text-[var(--muted)] mt-2">
            Apple Settings meets Stripe Dashboard. Active theme:{" "}
            <strong className="text-[var(--ink)]">{theme}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={theme === "light" ? "primary" : "secondary"}
            onClick={() => setTheme("light")}
          >
            Light mode
          </Button>
          <Button
            size="sm"
            variant={theme === "dark" ? "primary" : "secondary"}
            onClick={() => setTheme("dark")}
          >
            Dark mode
          </Button>
        </div>
      </div>

      <PrimitiveShowcase title="Active Theme Preview" />

      <div
        data-theme={theme === "light" ? "dark" : "light"}
        className="rounded-[var(--radius-lg)] p-6 sm:p-8 bg-[var(--bg)] text-[var(--ink)] border border-[var(--hairline)]"
      >
        <PrimitiveShowcase
          title={theme === "light" ? "Dark Token Preview" : "Light Token Preview"}
        />
      </div>
    </div>
  );
}
