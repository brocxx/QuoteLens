import { AlertCircle, CheckCircle2, FileText, Loader2, Sparkles, Upload, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiClientError, extract } from "../api/client";
import type { Basis } from "../api/types";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { useCases } from "../state/CaseContext";

const SAMPLE_MESSAGES = [
  "Sir PP granules 60/kg, transport 6/kg extra. Dispatch in 3 days",
  "PP dana 56 rs kg. freight actual alag se",
  "Rate 63/kg. Freight 2/kg to your gate. Advance payment.",
].join("\n\n");

const BASIS_OPTIONS: { value: Basis; label: string; desc: string }[] = [
  {
    value: "net_cost",
    label: "Net cost (after ITC)",
    desc: "Excludes recoverable GST when you are ITC-eligible. Best for comparing true material cost.",
  },
  {
    value: "cash_outflow",
    label: "Cash outflow (with GST)",
    desc: "Total cash paid at invoice including GST. Useful when working capital is tight.",
  },
  {
    value: "financing_adjusted",
    label: "Financing adjusted",
    desc: "Credits supplier payment terms using your annual cost of capital.",
  },
];

const EXTRACTION_STEPS = ["Reading sources", "Finding rates", "Linking sources"] as const;

export function IntakePage() {
  const navigate = useNavigate();
  const { createCase } = useCases();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState("");
  const [materialLabel, setMaterialLabel] = useState("Polypropylene granules");
  const [orderQtyKg, setOrderQtyKg] = useState(1000);
  const [basis, setBasis] = useState<Basis>("net_cost");
  const [costOfCapitalPct, setCostOfCapitalPct] = useState(14);
  const [itcEligible, setItcEligible] = useState(true);

  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const next = Array.from(incoming);
    setFiles((prev) => [...prev, ...next]);
    setErrorMsg(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const handleSubmit = async () => {
    if (files.length === 0 && !pastedText.trim()) {
      setErrorMsg("Add at least one file or paste supplier messages to extract quotes.");
      return;
    }
    if (orderQtyKg <= 0 || !Number.isFinite(orderQtyKg)) {
      setErrorMsg("Order quantity must be greater than zero.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setActiveStep(0);

    const stepTimer1 = setTimeout(() => setActiveStep(1), 350);
    const stepTimer2 = setTimeout(() => setActiveStep(2), 750);

    try {
      const batch = await extract(files, pastedText.trim() || undefined);
      setActiveStep(2);

      const id = `case-${Date.now().toString(36)}`;
      const now = new Date().toISOString();
      createCase({
        id,
        createdAt: now,
        updatedAt: now,
        status: "needs_verification",
        materialLabel: materialLabel.trim() || "Material comparison",
        orderQtyKg,
        basis,
        costOfCapitalPct,
        itcEligible,
        requiredGrade: null,
        extractedBatch: batch,
        analyzeRequest: null,
        analyzeResult: null,
        rounds: [],
      });
      navigate(`/case/${id}/verify`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Could not extract quotes. Please check your input and try again.");
      }
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[32px] sm:text-[40px] leading-[44px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          New quote comparison
        </h1>
        <p className="text-[16px] text-[var(--muted)] mt-2">
          Drop photos, PDFs, or voice notes—or paste WhatsApp messages below.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-8 items-start">
        <div className="space-y-6">
          <Card>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-[var(--radius-sm)] border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
                isDragging
                  ? "border-[var(--accent)] bg-[var(--accent)]/5"
                  : "border-[var(--hairline)] bg-[var(--surface-2)]"
              }`}
            >
              <Upload className="h-7 w-7 mx-auto text-[var(--muted)] mb-3" aria-hidden="true" />
              <p className="text-[15px] font-medium text-[var(--ink)]">
                Drag quote files here, or browse from your device
              </p>
              <p className="text-[13px] text-[var(--muted)] mt-1">
                Supports PNG, JPEG, WebP, PDF, MP3/WAV/OGG audio, and TXT (max 10 MB each)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,application/pdf,audio/*,text/plain"
                className="hidden"
                onChange={(e) => addFiles(e.target.files)}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => fileInputRef.current?.click()}
              >
                Choose files
              </Button>
            </div>

            {files.length > 0 && (
              <ul className="mt-4 space-y-2" aria-label="Selected files">
                {files.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] bg-[var(--surface-2)] border border-[var(--hairline)] text-[14px]"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <FileText className="h-4 w-4 text-[var(--muted)] shrink-0" />
                      <span className="truncate text-[var(--ink)]">{file.name}</span>
                      <span className="text-[12px] text-[var(--muted)] tabular-nums">
                        ({Math.max(1, Math.round(file.size / 1024))} KB)
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 rounded hover:bg-[var(--surface)] text-[var(--muted)] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-6 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="pasted-quotes"
                  className="text-[14px] font-medium text-[var(--ink)]"
                >
                  Paste WhatsApp messages
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPastedText(SAMPLE_MESSAGES);
                    setErrorMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--accent-text)] text-[12px] font-medium hover:bg-[var(--accent)]/15 cursor-pointer transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Use sample messages
                </button>
              </div>
              <textarea
                id="pasted-quotes"
                rows={6}
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Paste one or more supplier messages in English, Hindi, Hinglish, or Kannada..."
                className="w-full rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-2)] px-3.5 py-3 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-2 focus:outline-[var(--accent)]"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-[14px] text-[var(--danger-text)]"
              >
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {errorMsg}
                </span>
                <Button size="sm" variant="secondary" onClick={handleSubmit}>
                  Retry
                </Button>
              </div>
            )}

            {loading && (
              <div
                aria-live="polite"
                className="mt-4 rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-2)] p-4 space-y-2.5"
              >
                {EXTRACTION_STEPS.map((label, idx) => {
                  const done = idx < activeStep;
                  const current = idx === activeStep;
                  return (
                    <div key={label} className="flex items-center gap-2.5 text-[14px]">
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 text-[var(--positive-text)]" />
                      ) : current ? (
                        <Loader2 className="h-4 w-4 text-[var(--accent-text)] animate-spin" />
                      ) : (
                        <span className="h-4 w-4 rounded-full border border-[var(--hairline)]" />
                      )}
                      <span
                        className={
                          current ? "text-[var(--ink)] font-medium" : "text-[var(--muted)]"
                        }
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <Button size="lg" loading={loading} onClick={handleSubmit}>
                Extract and verify quotes
              </Button>
            </div>
          </Card>
        </div>

        <Card className="space-y-5">
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">Comparison settings</h2>

          <div className="space-y-1.5">
            <label
              htmlFor="material-label"
              className="block text-[13px] font-medium text-[var(--muted)]"
            >
              Material
            </label>
            <input
              id="material-label"
              type="text"
              value={materialLabel}
              onChange={(e) => setMaterialLabel(e.target.value)}
              className="w-full h-10 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-2)] px-3 text-[14px] text-[var(--ink)] focus:outline-2 focus:outline-[var(--accent)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="order-qty"
              className="block text-[13px] font-medium text-[var(--muted)]"
            >
              Order quantity (kg)
            </label>
            <input
              id="order-qty"
              type="number"
              min={1}
              value={orderQtyKg}
              onChange={(e) => setOrderQtyKg(Number(e.target.value))}
              className="w-full h-10 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-2)] px-3 text-[14px] text-[var(--ink)] tabular-nums focus:outline-2 focus:outline-[var(--accent)]"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium text-[var(--muted)] mb-1">Cost basis</legend>
            {BASIS_OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={`block rounded-[10px] border p-3 cursor-pointer transition-colors ${
                  basis === opt.value
                    ? "border-[var(--accent)] bg-[var(--accent)]/8"
                    : "border-[var(--hairline)] bg-[var(--surface-2)]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="basis"
                    value={opt.value}
                    checked={basis === opt.value}
                    onChange={() => setBasis(opt.value)}
                  />
                  <span className="text-[14px] font-medium text-[var(--ink)]">{opt.label}</span>
                </div>
                <p className="text-[12px] leading-[17px] text-[var(--muted)] mt-1 pl-6">
                  {opt.desc}
                </p>
              </label>
            ))}
          </fieldset>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor="cost-capital"
                className="block text-[13px] font-medium text-[var(--muted)]"
              >
                Cost of capital (%)
              </label>
              <input
                id="cost-capital"
                type="number"
                min={0}
                step={0.5}
                value={costOfCapitalPct}
                onChange={(e) => setCostOfCapitalPct(Number(e.target.value))}
                className="w-full h-10 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface-2)] px-3 text-[14px] text-[var(--ink)] tabular-nums focus:outline-2 focus:outline-[var(--accent)]"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-[13px] font-medium text-[var(--muted)]">
                ITC eligible
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={itcEligible}
                onClick={() => setItcEligible((v) => !v)}
                className={`w-full h-10 rounded-[10px] border px-3 text-[14px] font-medium cursor-pointer transition-colors ${
                  itcEligible
                    ? "border-[var(--positive)]/40 bg-[var(--positive)]/12 text-[var(--positive-text)]"
                    : "border-[var(--hairline)] bg-[var(--surface-2)] text-[var(--muted)]"
                }`}
              >
                {itcEligible ? "Yes (ITC on)" : "No (ITC off)"}
              </button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
