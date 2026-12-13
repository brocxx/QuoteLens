import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Send,
  ShieldAlert,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, draft } from "../../api/client";
import type { AnalyzeRequest, AnalyzeResult, DraftResponse, Lang } from "../../api/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";
import { Segmented } from "../ui/Segmented";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import { providerLabel } from "../../utils/formatters";

type MessageApprovalProps = {
  request: AnalyzeRequest;
  clarification: AnalyzeResult["clarifications"][number];
  onMarkSent: () => void;
  onCancel: () => void;
};

export function MessageApproval({
  request,
  clarification,
  onMarkSent,
  onCancel,
}: MessageApprovalProps) {
  const { showToast } = useToast();
  const [lang, setLang] = useState<Lang>("hi");
  const [draftData, setDraftData] = useState<DraftResponse | null>(null);
  const [messageText, setMessageText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRead, setHasRead] = useState(false);
  const [approved, setApproved] = useState(false);

  const loadDraft = useCallback(async () => {
    setLoading(true);
    setError(null);
    setHasRead(false);
    setApproved(false);

    const quote = request.quotes.find((q) => q.quote_id === clarification.quote_id);
    const quotedFigures: { label: string; value: number }[] = quote
      ? [{ label: `price_per_${quote.price.unit}`, value: quote.price.value.lo }]
      : [];

    try {
      const res = await draft({
        clarification,
        supplier: { name: clarification.supplier_name, preferred_language: lang },
        owner_name: "Owner",
        material_label: request.material_label,
        supplier_quoted_figures: quotedFigures,
      });
      setDraftData(res);
      setMessageText(res.message_native);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not draft message.");
    } finally {
      setLoading(false);
    }
  }, [request, clarification, lang]);

  useEffect(() => {
    void loadDraft();
  }, [loadDraft]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      showToast("Message copied to clipboard.", "success");
    } catch {
      showToast("Could not copy automatically. Select and copy the text.", "info");
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;

  return (
    <Card elevated className="border-[var(--accent)]/40 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="caution">Gate 2 · Owner approval</Chip>
            {draftData && <Chip tone="neutral">{providerLabel(draftData.provider)}</Chip>}
          </div>
          <h2 className="text-[20px] font-semibold text-[var(--ink)]">
            Follow-up to {clarification.supplier_name}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <Segmented
            ariaLabel="Draft language"
            value={lang}
            onChange={setLang}
            options={[
              { value: "en", label: "EN" },
              { value: "hi", label: "हिं" },
              { value: "kn", label: "ಕನ್ನಡ" },
            ]}
          />
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Close
          </Button>
        </div>
      </div>

      {loading && (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      )}

      {error && !loading && (
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-[13px] text-[var(--danger)]">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <Button size="sm" variant="secondary" onClick={() => void loadDraft()}>
            Retry
          </Button>
        </div>
      )}

      {draftData && !loading && !error && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            {/* Neutral phone-shaped chat preview */}
            <div className="rounded-[24px] border border-[var(--hairline-strong)] bg-[var(--surface-sunken)] p-4 space-y-3 shadow-[var(--shadow-sm)]">
              <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-2">
                <span className="text-[12px] font-semibold text-[var(--ink)]">
                  {clarification.supplier_name}
                </span>
                <span className="micro-label">{lang.toUpperCase()}</span>
              </div>
              <div className="rounded-[14px] rounded-tr-[4px] bg-[var(--surface)] border border-[var(--hairline)] p-3">
                <label htmlFor="draft-native" className="sr-only">
                  Message to supplier ({lang})
                </label>
                <textarea
                  id="draft-native"
                  rows={4}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  disabled={approved}
                  className="w-full bg-transparent text-[14px] leading-[21px] text-[var(--ink)] resize-none focus:outline-none disabled:opacity-80"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="micro-label">ENGLISH MEANING (FOR YOU)</p>
                <div className="rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-sunken)] p-3.5 text-[14px] leading-[22px] text-[var(--ink)]">
                  {draftData.message_english}
                </div>
              </div>

              {messageText.trim() !== draftData.message_native.trim() && (
                <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--caution)]/35 bg-[var(--caution)]/8 p-3 text-[13px] text-[var(--ink)]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--caution)]" />
                  <span>
                    You edited this message, so the automatic check no longer covers it and the
                    English meaning may not match. Make sure it does not mention other suppliers,
                    their prices or your break-even price.{" "}
                    <button
                      type="button"
                      onClick={() => setMessageText(draftData.message_native)}
                      disabled={approved}
                      className="font-medium text-[var(--accent)] hover:underline cursor-pointer disabled:cursor-default"
                    >
                      Undo my edits
                    </button>
                  </span>
                </div>
              )}

              {/* Guardrail checklist */}
              {draftData.guardrail.passed ? (
                <div className="rounded-[var(--radius-sm)] border border-[var(--positive)]/30 bg-[var(--positive)]/8 p-3 space-y-1.5">
                  <p className="text-[12px] font-semibold text-[var(--positive)] m-0">
                    Contains only this supplier&apos;s own numbers
                  </p>
                  <ul className="space-y-1 text-[12px] text-[var(--ink)] list-none p-0 m-0">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--positive)] shrink-0" />
                      One question only ({clarification.field})
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--positive)] shrink-0" />
                      Only this supplier&apos;s own numbers
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--positive)] shrink-0" />
                      No threshold or competitor named
                    </li>
                  </ul>
                </div>
              ) : (
                <div
                  role="alert"
                  className="rounded-[10px] border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-[13px] text-[var(--danger)] space-y-1"
                >
                  <div className="flex items-center gap-2 font-medium">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    Guardrail blocked approval
                  </div>
                  <ul className="list-disc pl-5 m-0">
                    {draftData.guardrail.issues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {!approved ? (
            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[var(--hairline)]">
              <label className="inline-flex items-center gap-2 text-[14px] text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasRead}
                  onChange={(e) => setHasRead(e.target.checked)}
                />
                I have read this message
              </label>

              <Button
                disabled={!hasRead || !draftData.guardrail.passed || !messageText.trim()}
                onClick={() => setApproved(true)}
                icon={<Check className="h-4 w-4" />}
              >
                Approve
              </Button>
            </div>
          ) : (
            <div className="space-y-3 pt-3 border-t border-[var(--hairline)]">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Copy className="h-4 w-4" />}
                  onClick={() => void handleCopy()}
                >
                  Copy message
                </Button>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center h-9 px-3.5 text-[13px] rounded-[10px] gap-1.5 font-medium bg-[var(--surface)] text-[var(--ink)] border border-[var(--hairline-strong)] hover:bg-[var(--surface-sunken)] shadow-[var(--shadow-sm)] no-underline"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open in WhatsApp
                </a>
                <Button size="sm" icon={<Send className="h-4 w-4" />} onClick={onMarkSent}>
                  Mark as sent
                </Button>
              </div>
              <p className="text-[12px] text-[var(--muted)] m-0">
                QuoteLens never sends messages itself. Copy or open in WhatsApp to send it yourself.
              </p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
