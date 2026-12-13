import { AlertCircle, CheckCircle2, MessageSquareReply } from "lucide-react";
import { useState } from "react";
import { ApiClientError, parseReply } from "../../api/client";
import type { AnalyzeResult, ParseReplyResponse } from "../../api/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Chip } from "../ui/Chip";

type ReplyLoopPanelProps = {
  clarification: AnalyzeResult["clarifications"][number];
  roundNumber: number;
  onConfirmUpdate: (update: {
    quoteId: string;
    field: "price" | "freight" | "gst_rate_pct" | "payment_days";
    lo: number;
    hi: number;
    freightBasis?: "per_kg" | "per_tonne" | "per_order";
    snippet: string;
    roundRef: string;
  }) => Promise<void>;
};

export function ReplyLoopPanel({
  clarification,
  roundNumber,
  onConfirmUpdate,
}: ReplyLoopPanelProps) {
  const [replyText, setReplyText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [parsed, setParsed] = useState<ParseReplyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleParse = async () => {
    if (!replyText.trim()) {
      setError("Paste the supplier's reply first.");
      return;
    }
    setParsing(true);
    setError(null);
    try {
      const res = await parseReply({
        reply_text: replyText.trim(),
        pending: { quote_id: clarification.quote_id, field: clarification.field },
      });
      setParsed(null);
      setParsed(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not parse reply.");
    } finally {
      setParsing(false);
    }
  };

  const firstUpdate = parsed?.updates[0];

  const handleConfirm = async () => {
    if (!firstUpdate) return;
    setApplying(true);
    setError(null);
    try {
      await onConfirmUpdate({
        quoteId: firstUpdate.quote_id,
        field: clarification.field,
        lo: firstUpdate.lo,
        hi: firstUpdate.hi,
        freightBasis: firstUpdate.freight_basis,
        snippet: firstUpdate.verbatim_snippet,
        roundRef: `reply-${roundNumber}`,
      });
      setReplyText("");
      setParsed(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not recalculate.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <Card className="border-[var(--accent)]/25 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareReply className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">
            Paste {clarification.supplier_name}&apos;s reply
          </h2>
        </div>
        <Chip tone="caution">Waiting for reply</Chip>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="reply-text" className="text-[13px] text-[var(--muted)]">
            Paste their WhatsApp or phone reply (e.g. &quot;freight 12 per kg&quot;)
          </label>
          <button
            type="button"
            onClick={() => {
              setReplyText("freight 12 per kg");
              setError(null);
            }}
            className="text-[12px] font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
          >
            Use sample reply (&quot;freight 12 per kg&quot;)
          </button>
        </div>
        <textarea
          id="reply-text"
          rows={3}
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          placeholder="Paste supplier's reply..."
          className="w-full rounded-[var(--radius-sm)] border border-[var(--hairline)] bg-[var(--surface-2)] p-3 text-[15px] text-[var(--ink)] focus:outline-2 focus:outline-[var(--accent)]"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-[13px] text-[var(--danger-text)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="flex justify-end">
        <Button size="sm" loading={parsing} onClick={() => void handleParse()}>
          Parse reply
        </Button>
      </div>

      {parsed && parsed.updates.length === 0 && parsed.note && (
        <p className="text-[13px] text-[var(--caution-text)]">{parsed.note}</p>
      )}

      {firstUpdate && (
        <div className="rounded-[var(--radius-sm)] border border-[var(--positive)]/35 bg-[var(--positive)]/8 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--ink)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--positive-text)]" />
              Parsed {firstUpdate.field}:{" "}
              <span className="tabular-nums">
                {firstUpdate.lo === firstUpdate.hi
                  ? firstUpdate.lo
                  : `${firstUpdate.lo}–${firstUpdate.hi}`}
              </span>
              {firstUpdate.freight_basis ? ` (${firstUpdate.freight_basis.replace("_", " ")})` : ""}
            </span>
            <Chip tone={firstUpdate.needs_review ? "caution" : "positive"}>
              {firstUpdate.needs_review ? "Check this · " : ""}Confidence{" "}
              {Math.round(firstUpdate.confidence * 100)}%
            </Chip>
          </div>

          {(firstUpdate.needs_review || parsed?.note) && (
            <p className="flex items-start gap-1.5 text-[13px] text-[var(--caution-text)]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {parsed?.note ?? "This reading is uncertain."} Compare it with the reply before you
                confirm.
              </span>
            </p>
          )}

          <p className="text-[13px] text-[var(--muted)]">
            Verbatim snippet:{" "}
            <mark className="rounded px-1 py-0.5 bg-[var(--accent)]/20 text-[var(--ink)]">
              {firstUpdate.verbatim_snippet}
            </mark>
          </p>

          <div className="flex justify-end">
            <Button size="sm" loading={applying} onClick={() => void handleConfirm()}>
              Confirm and recalculate
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
