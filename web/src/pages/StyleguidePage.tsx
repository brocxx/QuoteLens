import { ArrowRight, Check, Info, RefreshCw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { AnimatedNumber } from "../components/ui/AnimatedNumber";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Segmented } from "../components/ui/Segmented";
import { Skeleton } from "../components/ui/Skeleton";
import { Slider } from "../components/ui/Slider";
import { Switch } from "../components/ui/Switch";
import { useToast } from "../components/ui/Toast";
import { useTheme } from "../state/ThemeContext";
import { formatINRPerKg } from "../utils/formatters";

function PrimitiveShowcase({ title }: { title: string }) {
  const [cost, setCost] = useState(65);
  const [basis, setBasis] = useState<"net_cost" | "cash_outflow" | "financing">("net_cost");
  const [itc, setItc] = useState(true);
  const [capital, setCapital] = useState(14);
  const { showToast } = useToast();

  return (
    <div className="space-y-6">
      <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink)]">{title}</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <p className="micro-label mb-4">Typography &amp; Scale</p>
          <div className="space-y-2">
            <p className="text-[36px] leading-[40px] font-semibold tracking-[-0.03em]">
              Missing detail <span className="font-serif-accent text-[var(--accent)]">changes</span>{" "}
              the pick.
            </p>
            <p className="text-[24px] font-semibold tabular-nums">₹65.00/kg</p>
            <p className="text-[14px] text-[var(--muted)]">
              Geist display + Instrument Serif accent + Geist Mono tabular figures.
            </p>
          </div>
        </Card>

        <Card elevated>
          <p className="micro-label mb-4">Buttons &amp; Chips</p>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary" icon={<ArrowRight className="h-4 w-4" />}>
                Compare quotes
              </Button>
              <Button variant="secondary">Watch example</Button>
              <Button variant="ghost">Reset</Button>
              <Button variant="danger" size="sm">
                Delete
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
          </div>
        </Card>

        <Card variant="sunken">
          <p className="micro-label mb-4">Segmented, Switch &amp; Slider</p>
          <div className="space-y-4">
            <Segmented
              ariaLabel="Cost basis"
              value={basis}
              onChange={setBasis}
              options={[
                { value: "net_cost", label: "Net cost" },
                { value: "cash_outflow", label: "Cash outflow" },
                { value: "financing", label: "Financing" },
              ]}
            />
            <div className="flex items-center justify-between gap-4">
              <Switch checked={itc} onChange={setItc} label="ITC eligible" />
            </div>
            <Slider
              id="styleguide-capital"
              label="Cost of capital"
              unit="%"
              min={6}
              max={24}
              value={capital}
              onChange={setCapital}
            />
          </div>
        </Card>

        <Card>
          <p className="micro-label mb-4">AnimatedNumber, Skeleton &amp; Toasts</p>
          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <div className="text-[32px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                <AnimatedNumber value={cost} format={formatINRPerKg} />
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => setCost((c) => (c === 65 ? 68 : 65))}
              >
                Toggle ₹65 / ₹68
              </Button>
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3.5 w-1/2" />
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
                onClick={() => showToast("Request timed out. Retry.", "error")}
              >
                Error toast
              </Button>
            </div>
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
          <p className="micro-label text-[var(--accent)] mb-1">Internal Dev Styleguide</p>
          <h1 className="text-[36px] sm:text-[40px] leading-[44px] font-semibold tracking-[-0.03em]">
            Precision Instrument Tokens
          </h1>
          <p className="text-[15px] text-[var(--muted)] mt-2">
            Warm paper light + refined dark. Active theme:{" "}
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
