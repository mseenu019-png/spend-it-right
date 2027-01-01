import { useEffect, useState } from 'react';
import { FileText, Search, X } from 'lucide-react';
import { AttachmentItem, Conversation, PlanCreatorRow } from '../types/workspace';
import { formatINRFromLakhs } from '../services/aiService';

interface EditPlanModalProps {
  open: boolean;
  initialBudgetLakhs: number;
  initialGoal: string;
  rows: PlanCreatorRow[];
  onClose: () => void;
  onApplyRevision: (newBudgetLakhs: number, newGoal: string) => void;
}

export function EditPlanModal({
  open,
  initialBudgetLakhs,
  initialGoal,
  rows,
  onClose,
  onApplyRevision,
}: EditPlanModalProps) {
  const [budget, setBudget] = useState(initialBudgetLakhs);
  const [goal, setGoal] = useState(initialGoal || 'First-week awareness');

  useEffect(() => {
    setBudget(initialBudgetLakhs);
    setGoal(initialGoal || 'First-week awareness');
  }, [initialBudgetLakhs, initialGoal, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-plan-title"
        className="relative z-10 w-full max-w-[480px] rounded-2xl border border-[#2B3E5E] bg-[#101829] p-6 shadow-2xl shadow-black/60"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-plan-title" className="font-display text-[17px] font-semibold text-white">
              Edit plan & recalculate
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[#8FA0BC]">
              Adjust budget or objective to generate a revised mock recommendation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8FA0BC] hover:bg-[#1A2740] hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor="budget-slider" className="text-[13px] font-medium text-[#DCE4F2]">
                Campaign budget
              </label>
              <span className="font-mono text-[15px] font-semibold text-[#5EEAD4] tabular-nums">
                {formatINRFromLakhs(budget)}
              </span>
            </div>
            <input
              id="budget-slider"
              type="range"
              min={0.5}
              max={20}
              step={0.5}
              value={budget}
              onChange={(e) => setBudget(parseFloat(e.target.value))}
              className="w-full accent-[#5EEAD4]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[0.6, 2, 6, 10, 15].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBudget(preset)}
                  className={`h-8 rounded-lg border px-2.5 text-[12px] tabular-nums transition-colors ${
                    Math.abs(budget - preset) < 0.05
                      ? 'border-[#5EEAD4]/60 bg-[#1B333C] text-[#5EEAD4]'
                      : 'border-[#24344F] bg-[#141E32] text-[#A6B4CC] hover:text-white'
                  }`}
                >
                  {formatINRFromLakhs(preset)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="goal-select" className="mb-1.5 block text-[13px] font-medium text-[#DCE4F2]">
              Primary objective
            </label>
            <select
              id="goal-select"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#253654] bg-[#0B1220] px-3 text-[13.5px] text-white focus:border-[#60A5FA] focus:outline-none"
            >
              <option value="First-week awareness">First-week awareness</option>
              <option value="Engagement & saves">Engagement & saves</option>
              <option value="Direct sales & conversions">Direct sales & conversions</option>
            </select>
          </div>

          {rows.length > 0 && (
            <p className="text-[12px] text-[#7F91AD]">
              Current plan includes {rows.length} line items ({formatINRFromLakhs(initialBudgetLakhs)}). Changing the budget will explain why creators were added, scaled, or paused.
            </p>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl px-4 text-[13px] text-[#A6B4CC] hover:bg-[#19253C] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApplyRevision(budget, goal);
              onClose();
            }}
            className="sir-gradient-bg sir-gradient-bg-hover h-10 rounded-xl px-5 text-[13px] font-semibold text-[#08101E]"
          >
            Recalculate plan
          </button>
        </div>
      </div>
    </div>
  );
}

interface SearchModalProps {
  open: boolean;
  conversations: Conversation[];
  onClose: () => void;
  onSelectConversation: (id: string) => void;
}

export function SearchModal({
  open,
  conversations,
  onClose,
  onSelectConversation,
}: SearchModalProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matches = conversations.filter((c) => {
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      (c.context.product ?? '').toLowerCase().includes(q) ||
      (c.context.budget ?? '').toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 sm:pt-24">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search conversations"
        className="relative z-10 w-full max-w-[540px] overflow-hidden rounded-2xl border border-[#2B3E5E] bg-[#101829] shadow-2xl shadow-black/60"
      >
        <div className="flex items-center gap-3 border-b border-[#1E2B42] px-4 py-3.5">
          <Search className="h-4 w-4 text-[#7D8FAA]" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, budgets, or messages…"
            className="flex-1 bg-transparent text-[14px] text-white placeholder:text-[#6E809E] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-[11px] text-[#7D8FAA] hover:bg-[#1A2740] hover:text-white"
          >
            Esc
          </button>
        </div>

        <div className="sir-scroll max-h-80 overflow-y-auto p-2">
          {matches.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[#7F91AD]">
              No matching conversations found.
            </p>
          ) : (
            matches.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => {
                  onSelectConversation(conv.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-[#18253E]"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-medium text-white">{conv.title}</p>
                  <p className="truncate text-[11.5px] text-[#8495B2]">
                    {conv.context.budget || 'No budget set'} · {conv.messages.length} messages
                    {conv.archived ? ' · Archived' : ''}
                  </p>
                </div>
                <span className="shrink-0 text-[11.5px] text-[#6E809E] tabular-nums">
                  {conv.updatedAt}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface AttachmentPreviewModalProps {
  attachment: AttachmentItem | null;
  onClose: () => void;
}

export function AttachmentPreviewModal({ attachment, onClose }: AttachmentPreviewModalProps) {
  if (!attachment) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-[560px] overflow-hidden rounded-2xl border border-[#2B3E5E] bg-[#101829] shadow-2xl shadow-black/65"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#1E2B42] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-4 w-4 shrink-0 text-[#60A5FA]" />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-white">{attachment.name}</p>
              <p className="text-[11.5px] text-[#8495B2] tabular-nums">
                {attachment.kind.toUpperCase()} · {attachment.sizeLabel} · {attachment.uploadedAt}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8FA0BC] hover:bg-[#1A2740] hover:text-white"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {attachment.kind === 'image' && attachment.previewUrl ? (
            <img
              src={attachment.previewUrl}
              alt={attachment.name}
              className="max-h-[420px] w-full rounded-xl border border-[#1E2B42] object-contain bg-[#090F1B]"
            />
          ) : (
            <div className="space-y-4">
              {attachment.summary && (
                <div>
                  <p className="text-[11.5px] font-medium text-[#5EEAD4]">Summary</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#DCE4F2]">
                    {attachment.summary}
                  </p>
                </div>
              )}
              {attachment.extractedText && (
                <div>
                  <p className="text-[11.5px] font-medium text-[#8FA0BC]">
                    Extracted reference text (demo preview)
                  </p>
                  <pre className="mt-1.5 whitespace-pre-wrap rounded-xl border border-[#1E2B42] bg-[#0B1220] p-3.5 font-mono text-[12px] leading-relaxed text-[#CBD6E8]">
                    {attachment.extractedText}
                  </pre>
                </div>
              )}
              <p className="text-[12px] text-[#7D8FAA]">
                In phase 2, this document connects to the local RAG pipeline via <span className="font-mono text-[#A6B4CC]">retrieveDocuments()</span>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
