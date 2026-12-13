import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  FileImage,
  FileText,
  MessageSquare,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiClientError, extract } from "../api/client";
import type { Basis } from "../api/types";
import { StepRail } from "../components/layout/StepRail";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Segmented } from "../components/ui/Segmented";
import { Slider } from "../components/ui/Slider";
import { Switch } from "../components/ui/Switch";
import { useCases } from "../state/CaseContext";

const SAMPLE_MESSAGES = [
  "Sir PP granules 60/kg, transport 6/kg extra. Dispatch in 3 days",
  "PP dana 56 rs kg. freight actual alag se",
  "Rate 63/kg. Freight 2/kg to your gate. Advance payment.",
].join("\n\n");

const BASIS_DESC: Record<Basis, string> = {
  net_cost:
    "Excludes recoverable GST when you are ITC-eligible. Best for comparing true material cost.",
  cash_outflow: "Total cash paid at invoice including GST. Useful when working capital is tight.",
  financing_adjusted: "Credits supplier payment terms using your annual cost of capital.",
};

const EXTRACTION_STEPS = ["Reading sources", "Finding rates", "Linking sources"] as const;

function fileIcon(mime: string) {
  if (mime.startsWith("image/")) return <FileImage className="h-4 w-4 text-[var(--accent)]" />;
  if (mime.startsWith("audio/")) return <FileAudio className="h-4 w-4 text-[var(--caution)]" />;
  return <FileText className="h-4 w-4 text-[var(--muted)]" />;
}

function DropZoneIllustration({ active }: { active: boolean }) {
  const prefersReduced = useReducedMotion();
  const shift = active && !prefersReduced ? 6 : 0;

  return (
    <div
      className="relative h-14 w-44 mx-auto mb-3 flex items-center justify-center"
      aria-hidden="true"
    >
      <motion.div
        animate={{ x: shift, y: active ? 2 : 0, rotate: active ? -4 : -8 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
        className="absolute left-3 h-9 w-8 rounded-[7px] bg-[var(--surface)] border border-[var(--hairline-strong)] shadow-[var(--shadow-sm)] flex items-center justify-center"
      >
        <FileImage className="h-4 w-4 text-[var(--accent)]" />
      </motion.div>
      <motion.div
        animate={{ y: active ? 4 : -2 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
        className="relative z-10 h-10 w-10 rounded-[10px] bg-[var(--surface)] border border-[var(--accent)]/40 shadow-[var(--shadow-sm)] flex items-center justify-center"
      >
        <Upload className="h-4 w-4 text-[var(--accent)]" />
      </motion.div>
      <motion.div
        animate={{ x: -shift, y: active ? 2 : 0, rotate: active ? 4 : 8 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
        className="absolute right-3 h-9 w-8 rounded-[7px] bg-[var(--surface)] border border-[var(--hairline-strong)] shadow-[var(--shadow-sm)] flex items-center justify-center"
      >
        <FileAudio className="h-4 w-4 text-[var(--caution)]" />
      </motion.div>
    </div>
  );
}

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

  const parsedBubbles = useMemo(() => {
    const raw = pastedText.trim();
    if (!raw) return [];
    const blocks = raw.includes("\n\n") ? raw.split(/\n{2,}/) : raw.split(/\n+/);
    return blocks.map((b) => b.trim()).filter(Boolean);
  }, [pastedText]);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    setFiles((prev) => [...prev, ...Array.from(incoming)]);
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
    <div className="space-y-6">
      <StepRail current={1} />

      <div className="space-y-1">
        <p className="micro-label text-[var(--accent)]">STEP 1 · INTAKE WORKBENCH</p>
        <h1 className="text-[32px] sm:text-[40px] leading-[44px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
          New quote comparison
        </h1>
        <p className="text-[15px] text-[var(--muted)]">
          Drop photos, PDFs, or voice notes—or paste WhatsApp messages below.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 cols: drop zone + WhatsApp composer & bubble preview */}
        <div className="lg:col-span-7 space-y-6">
          <Card className="space-y-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-[var(--radius-sm)] border border-dashed p-6 sm:p-7 text-center transition-colors ${
                isDragging
                  ? "border-[var(--accent)] bg-[var(--accent)]/6"
                  : "border-[var(--hairline-strong)] bg-[var(--surface-sunken)]"
              }`}
            >
              <DropZoneIllustration active={isDragging} />
              <p className="text-[15px] font-medium text-[var(--ink)]">
                Drag quote files here, or browse from your device
              </p>
              <p className="text-[12px] text-[var(--muted)] mt-1">
                PNG, JPEG, WebP, PDF, MP3/WAV/OGG audio, or TXT (max 10 MB each)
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
              <div className="flex flex-wrap gap-2" aria-label="Selected files">
                {files.map((file, idx) => (
                  <span
                    key={`${file.name}-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--surface-sunken)] border border-[var(--hairline)] text-[13px]"
                  >
                    {fileIcon(file.type)}
                    <span className="max-w-[180px] truncate text-[var(--ink)]">{file.name}</span>
                    <span className="text-[11px] text-[var(--muted)] tabular-nums">
                      {Math.max(1, Math.round(file.size / 1024))} KB
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-0.5 rounded-full hover:bg-[var(--surface)] text-[var(--muted)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="space-y-3">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--accent)] text-[12px] font-medium hover:bg-[var(--accent)]/15 cursor-pointer transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Use sample messages
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <textarea
                  id="pasted-quotes"
                  rows={6}
                  value={pastedText}
                  onChange={(e) => {
                    setPastedText(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Paste supplier messages separated by blank lines..."
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-sunken)] px-3.5 py-3 text-[14px] leading-[21px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-2 focus:outline-[var(--accent)]"
                />

                <div className="rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-sunken)] p-3 space-y-2 min-h-[156px]">
                  <p className="micro-label flex items-center gap-1.5">
                    <MessageSquare className="h-3 w-3 text-[var(--accent)]" />
                    MESSAGE PREVIEW ({parsedBubbles.length})
                  </p>
                  {parsedBubbles.length === 0 ? (
                    <p className="text-[12px] text-[var(--muted)] pt-2">
                      Each supplier block appears here as a separate quote bubble.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {parsedBubbles.map((msg, i) => (
                        <div
                          key={i}
                          className="rounded-[10px] rounded-bl-[3px] bg-[var(--surface)] border border-[var(--hairline)] px-3 py-2 text-[12px] leading-[17px] text-[var(--ink)]"
                        >
                          <span className="micro-label text-[var(--accent)] mr-1.5">
                            #{String.fromCharCode(65 + i)}
                          </span>
                          {msg}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-[14px] text-[var(--danger)]"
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
                className="rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-sunken)] p-4 space-y-3 overflow-hidden"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {EXTRACTION_STEPS.map((label, idx) => {
                    const done = idx < activeStep;
                    const current = idx === activeStep;
                    return (
                      <div key={label} className="flex items-center gap-2 text-[13px]">
                        {done ? (
                          <CheckCircle2 className="h-4 w-4 text-[var(--positive)] shrink-0" />
                        ) : (
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                              current
                                ? "bg-[var(--accent)] animate-pulse"
                                : "bg-[var(--hairline-strong)]"
                            }`}
                          />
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
                <div className="relative h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                  <motion.div
                    initial={{ x: "-60%" }}
                    animate={{ x: "140%" }}
                    transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                    className="h-full w-1/2 rounded-full bg-[var(--accent)]/60"
                  />
                </div>
              </div>
            )}

            <div className="sticky bottom-3 z-20 sm:static flex justify-end pt-1">
              <Button
                size="lg"
                loading={loading}
                onClick={handleSubmit}
                className="w-full sm:w-auto"
              >
                Extract and verify quotes
              </Button>
            </div>
          </Card>
        </div>

        {/* Right 5 cols: sunken Comparison settings */}
        <Card variant="sunken" className="lg:col-span-5 space-y-5">
          <div className="border-b border-[var(--hairline)] pb-3">
            <p className="micro-label">PARAMETERS</p>
            <h2 className="text-[18px] font-semibold text-[var(--ink)] mt-0.5">
              Comparison settings
            </h2>
          </div>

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
              className="w-full h-10 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface)] px-3 text-[14px] text-[var(--ink)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="order-qty"
              className="block text-[13px] font-medium text-[var(--muted)]"
            >
              Order quantity
            </label>
            <div className="relative">
              <input
                id="order-qty"
                type="number"
                min={1}
                value={orderQtyKg}
                onChange={(e) => setOrderQtyKg(Number(e.target.value))}
                className="w-full h-10 rounded-[10px] border border-[var(--hairline)] bg-[var(--surface)] pl-3 pr-12 text-[14px] text-[var(--ink)] tabular-nums"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-[var(--muted)] tabular-nums">
                kg
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="block text-[13px] font-medium text-[var(--muted)]">Cost basis</span>
            <Segmented
              ariaLabel="Cost basis"
              value={basis}
              onChange={setBasis}
              className="w-full justify-between"
              options={[
                { value: "net_cost", label: "Net cost" },
                { value: "cash_outflow", label: "Cash outflow" },
                { value: "financing_adjusted", label: "Financing" },
              ]}
            />
            <p className="text-[12px] leading-[18px] text-[var(--muted)]">{BASIS_DESC[basis]}</p>
          </div>

          <div className="space-y-3 pt-1">
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Slider
                  id="cost-capital-slider"
                  label="Annual cost of capital"
                  unit="%"
                  min={0}
                  max={30}
                  step={0.5}
                  value={costOfCapitalPct}
                  onChange={setCostOfCapitalPct}
                />
              </div>
              <input
                id="cost-capital"
                aria-label="Cost of capital (%)"
                type="number"
                min={0}
                step={0.5}
                value={costOfCapitalPct}
                onChange={(e) => setCostOfCapitalPct(Number(e.target.value))}
                className="w-16 h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)] tabular-nums"
              />
            </div>

            <div className="pt-2 border-t border-[var(--hairline)] flex items-center justify-between">
              <Switch
                id="itc-switch"
                checked={itcEligible}
                onChange={setItcEligible}
                label="ITC eligible"
              />
              <span className="text-[12px] text-[var(--muted)]">
                {itcEligible ? "GST recoverable" : "GST added to cost"}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
