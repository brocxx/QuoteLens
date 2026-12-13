import { Copy, FolderOpen, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { useToast } from "../components/ui/Toast";
import { useCases, type CaseStatus } from "../state/CaseContext";

function statusChip(status: CaseStatus) {
  switch (status) {
    case "needs_verification":
      return <Chip tone="caution">Needs verification</Chip>;
    case "waiting_for_reply":
      return <Chip tone="accent">Waiting for reply</Chip>;
    case "stable":
      return <Chip tone="positive">Stable</Chip>;
  }
}

export function CasesPage() {
  const navigate = useNavigate();
  const { cases, deleteCase, duplicateCase } = useCases();
  const { showToast } = useToast();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            My comparisons
          </h1>
          <p className="text-[15px] text-[var(--muted)] mt-1">
            Saved locally in your browser. Nothing is uploaded or shared externally.
          </p>
        </div>
        <Link to="/new">
          <Button icon={<Plus className="h-4 w-4" />}>New comparison</Button>
        </Link>
      </div>

      {cases.length === 0 ? (
        <Card padding="lg" className="text-center space-y-4">
          <p className="text-[18px] font-medium text-[var(--ink)]">No saved comparisons yet</p>
          <p className="text-[14px] text-[var(--muted)] max-w-md mx-auto">
            Paste supplier WhatsApp messages or upload quote files to compare landed costs and find
            the one unknown worth asking about.
          </p>
          <Link to="/new">
            <Button>Compare quotes</Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {cases.map((c) => {
            const targetRoute =
              c.status === "needs_verification" ? `/case/${c.id}/verify` : `/case/${c.id}`;
            return (
              <Card
                key={c.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusChip(c.status)}
                    <span className="text-[12px] text-[var(--muted)] tabular-nums">
                      {c.orderQtyKg} kg · {c.basis.replace("_", " ")}
                    </span>
                  </div>
                  <Link
                    to={targetRoute}
                    className="block text-[18px] font-semibold text-[var(--ink)] hover:text-[var(--accent-text)] truncate no-underline"
                  >
                    {c.materialLabel}
                  </Link>
                  <p className="text-[13px] text-[var(--muted)]">
                    {c.analyzeResult?.interim_pick
                      ? `Current pick: ${c.analyzeResult.interim_pick.supplier_name}`
                      : `${c.extractedBatch?.quotes.length ?? 0} extracted quotes`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<FolderOpen className="h-3.5 w-3.5" />}
                    onClick={() => navigate(targetRoute)}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Copy className="h-3.5 w-3.5" />}
                    onClick={() => {
                      duplicateCase(c.id);
                      showToast("Comparison duplicated.", "info");
                    }}
                  >
                    Duplicate
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${c.materialLabel}`}
                    icon={<Trash2 className="h-3.5 w-3.5 text-[var(--danger-text)]" />}
                    onClick={() => {
                      deleteCase(c.id);
                      showToast("Comparison deleted.", "info");
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
