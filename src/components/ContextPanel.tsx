import { useState } from 'react';
import {
  Check,
  FileText,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  AttachmentItem,
  CampaignContext,
  Conversation,
  MemoryCategory,
  SavedPlan,
} from '../types/workspace';

interface ContextPanelProps {
  conversation: Conversation;
  attachments: AttachmentItem[];
  savedPlans: SavedPlan[];
  isOpenDesktop: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onUpdateContextField: (key: keyof CampaignContext, value: string) => void;
  onAddMemoryItem: (label: string, category: MemoryCategory) => void;
  onEditMemoryItem: (itemId: string, label: string) => void;
  onDeleteMemoryItem: (itemId: string) => void;
  onClearMemory: () => void;
  onSaveAsProject: () => void;
  onTriggerQuickPrompt: (prompt: string) => void;
  onPreviewAttachment: (att: AttachmentItem) => void;
}

const CONTEXT_FIELD_META: { key: keyof CampaignContext; label: string; highlight?: boolean }[] = [
  { key: 'goal', label: 'Goal' },
  { key: 'product', label: 'Product / campaign' },
  { key: 'audience', label: 'Audience' },
  { key: 'budget', label: 'Budget', highlight: true },
  { key: 'platform', label: 'Platform' },
  { key: 'timeline', label: 'Timeline' },
  { key: 'language', label: 'Language' },
  { key: 'successMetric', label: 'Success metric' },
  { key: 'restrictions', label: 'Restrictions' },
  { key: 'knownRisks', label: 'Known risks' },
  { key: 'desiredOutput', label: 'Desired output' },
];

const MEMORY_CATEGORY_LABEL: Record<MemoryCategory, string> = {
  fact: 'Fact',
  preference: 'Preference',
  decision: 'Decision',
  assumption: 'Assumption',
  pending_question: 'Open question',
  document_ref: 'Document',
};

function signalToneClass(tone: 'mint' | 'amber' | 'blue' | 'rose' | 'neutral'): string {
  switch (tone) {
    case 'mint':
      return 'text-[#5EEAD4]';
    case 'amber':
      return 'text-[#FBBF24]';
    case 'blue':
      return 'text-[#60A5FA]';
    case 'rose':
      return 'text-[#FB7185]';
    default:
      return 'text-[#EDF2FA]';
  }
}

export function ContextPanel({
  conversation,
  attachments,
  savedPlans,
  isOpenDesktop,
  isOpenMobile,
  onCloseMobile,
  onUpdateContextField,
  onAddMemoryItem,
  onEditMemoryItem,
  onDeleteMemoryItem,
  onClearMemory,
  onSaveAsProject,
  onTriggerQuickPrompt,
  onPreviewAttachment,
}: ContextPanelProps) {
  const [editingField, setEditingField] = useState<keyof CampaignContext | null>(null);
  const [fieldDraft, setFieldDraft] = useState('');

  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [addingMemory, setAddingMemory] = useState(false);
  const [newMemoryLabel, setNewMemoryLabel] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryCategory>('fact');

  // Show only populated context fields (keep unrelated/empty cards hidden)
  const visibleContextFields = CONTEXT_FIELD_META.filter(({ key }) => {
    const val = conversation.context[key];
    return typeof val === 'string' && val.trim().length > 0;
  });

  // Extract selected creators from the latest plan_table in this conversation
  const latestPlanBlock = [...conversation.messages]
    .reverse()
    .flatMap((m) => m.blocks ?? [])
    .find((b) => b.type === 'plan_table');

  const convFiles = attachments.filter((a) => a.conversationId === conversation.id);
  const convSavedPlans = savedPlans.filter((p) => p.conversationId === conversation.id);

  const hasAnyContent =
    visibleContextFields.length > 0 ||
    conversation.memory.length > 0 ||
    convFiles.length > 0 ||
    conversation.signals.length > 0 ||
    Boolean(latestPlanBlock);

  const commitField = (key: keyof CampaignContext) => {
    onUpdateContextField(key, fieldDraft.trim());
    setEditingField(null);
    setFieldDraft('');
  };

  const commitMemoryEdit = (id: string) => {
    if (memoryDraft.trim()) {
      onEditMemoryItem(id, memoryDraft.trim());
    }
    setEditingMemoryId(null);
    setMemoryDraft('');
  };

  const commitNewMemory = () => {
    if (!newMemoryLabel.trim()) return;
    onAddMemoryItem(newMemoryLabel.trim(), newMemoryCat);
    setNewMemoryLabel('');
    setAddingMemory(false);
  };

  const panelBody = (
    <aside
      className="flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-[#1E2B42] bg-[#0D1422] text-[#EDF2FA]"
      aria-label="Campaign context and memory"
    >
      <div className="flex shrink-0 items-start justify-between gap-2 px-5 pb-3 pt-5">
        <div>
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-white">
            Campaign context
          </h2>
          <p className="mt-0.5 text-[12px] text-[#7F91AD]">
            Updates from this conversation
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8FA0BC] hover:bg-[#182339] hover:text-white xl:hidden"
          aria-label="Close context panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="sir-scroll flex-1 space-y-5 overflow-y-auto px-4 pb-5">
        {!hasAnyContent && (
          <div className="rounded-2xl border border-dashed border-[#24344F] bg-[#101829] p-4">
            <p className="text-[13px] font-medium text-[#CBD6E8]">
              Waiting for context
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-[#7F91AD]">
              As you share your campaign goal, audience, budget, or attach a brief, relevant details and memory will appear here automatically.
            </p>
          </div>
        )}

        {/* Campaign summary card (only visible when context fields extracted) */}
        {visibleContextFields.length > 0 && (
          <div className="rounded-2xl border border-[#22314C] bg-[#131C2F] p-4">
            <p className="mb-3 text-[11px] font-semibold tracking-[0.06em] text-[#5EEAD4]">
              Campaign summary
            </p>
            <div className="space-y-3">
              {visibleContextFields.map(({ key, label, highlight }) => {
                const value = String(conversation.context[key] ?? '');
                const isEditing = editingField === key;

                return (
                  <div key={key} className="group">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[#7F91AD]">{label}</span>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingField(key);
                            setFieldDraft(value);
                          }}
                          className="text-[11px] text-[#7D8FAA] opacity-0 transition-opacity hover:text-[#60A5FA] group-hover:opacity-100 focus-visible:opacity-100"
                          aria-label={`Edit ${label}`}
                        >
                          Edit
                        </button>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          autoFocus
                          type="text"
                          value={fieldDraft}
                          onChange={(e) => setFieldDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitField(key);
                            if (e.key === 'Escape') setEditingField(null);
                          }}
                          className="h-8 min-w-0 flex-1 rounded-lg border border-[#3B5580] bg-[#0B1220] px-2.5 text-[12.5px] text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitField(key)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#203250] text-[#5EEAD4] hover:bg-[#2A4166]"
                          aria-label={`Save ${label}`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingField(key);
                          setFieldDraft(value);
                        }}
                        className={`mt-0.5 block w-full text-left text-[13.5px] font-medium leading-snug transition-colors hover:text-[#60A5FA] ${
                          highlight ? 'font-mono text-[#5EEAD4] tabular-nums' : 'text-[#EDF2FA]'
                        }`}
                      >
                        {value}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Memory layer */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-display text-[15px] font-semibold text-white">
              Memory
            </h3>
            <button
              type="button"
              onClick={() => setAddingMemory((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11.5px] text-[#8FA0BC] transition-colors hover:text-[#5EEAD4]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>

          <div className="rounded-2xl border border-[#22314C] bg-[#131C2F] p-4">
            {addingMemory && (
              <div className="mb-3 space-y-2 rounded-xl border border-[#2C3F62] bg-[#0D1525] p-3">
                <input
                  autoFocus
                  type="text"
                  value={newMemoryLabel}
                  onChange={(e) => setNewMemoryLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitNewMemory();
                    if (e.key === 'Escape') setAddingMemory(false);
                  }}
                  placeholder="Add a fact, preference, or decision…"
                  className="h-8 w-full rounded-lg border border-[#243655] bg-[#0A101C] px-2.5 text-[12.5px] text-white placeholder:text-[#637594] focus:border-[#60A5FA] focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={newMemoryCat}
                    onChange={(e) => setNewMemoryCat(e.target.value as MemoryCategory)}
                    className="h-8 rounded-lg border border-[#243655] bg-[#0A101C] px-2 text-[11.5px] text-[#C5D0E3] focus:outline-none"
                  >
                    <option value="fact">Fact</option>
                    <option value="preference">Preference</option>
                    <option value="decision">Decision</option>
                    <option value="assumption">Assumption</option>
                    <option value="pending_question">Open question</option>
                  </select>
                  <button
                    type="button"
                    onClick={commitNewMemory}
                    className="h-8 rounded-lg bg-[#233758] px-3 text-[12px] font-medium text-[#5EEAD4] hover:bg-[#2C456E]"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}

            {conversation.memory.length === 0 ? (
              <p className="text-[12.5px] text-[#7F91AD]">
                No facts remembered in this conversation yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {conversation.memory.map((item) => {
                  const isEditing = editingMemoryId === item.id;
                  return (
                    <li key={item.id} className="group">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            autoFocus
                            type="text"
                            value={memoryDraft}
                            onChange={(e) => setMemoryDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitMemoryEdit(item.id);
                              if (e.key === 'Escape') setEditingMemoryId(null);
                            }}
                            className="h-8 min-w-0 flex-1 rounded-lg border border-[#3B5580] bg-[#0B1220] px-2 text-[12.5px] text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => commitMemoryEdit(item.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#203250] text-[#5EEAD4]"
                            aria-label="Save memory item"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start gap-2.5">
                          <span
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5EEAD4]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] leading-snug text-[#E6ECF6]">
                              {item.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#7385A3]">
                              {MEMORY_CATEGORY_LABEL[item.category]} · {item.source}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMemoryId(item.id);
                                setMemoryDraft(item.label);
                              }}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#7D8FAA] hover:bg-[#1E2C47] hover:text-white"
                              aria-label={`Edit remembered item: ${item.label}`}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMemoryItem(item.id)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#7D8FAA] hover:bg-[#3A1C28] hover:text-[#FB7185]"
                              aria-label={`Delete remembered item: ${item.label}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#1F2D46] pt-3 text-[11.5px] text-[#8FA0BC]">
              <button
                type="button"
                onClick={onSaveAsProject}
                className="inline-flex items-center gap-1 transition-colors hover:text-[#60A5FA]"
              >
                <FolderPlus className="h-3 w-3" />
                <span>{conversation.isReusableProject ? 'Saved project' : 'Save as project'}</span>
              </button>
              {conversation.memory.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onClearMemory}
                    className="transition-colors hover:text-[#FB7185]"
                  >
                    Clear memory
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Selected creators card (only when a plan exists) */}
        {latestPlanBlock && latestPlanBlock.type === 'plan_table' && (
          <div className="space-y-2.5">
            <h3 className="px-1 font-display text-[15px] font-semibold text-white">
              Selected creators
            </h3>
            <div className="rounded-2xl border border-[#22314C] bg-[#131C2F] p-4">
              <div className="divide-y divide-[#1E2B42]">
                {latestPlanBlock.rows.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <span className="truncate text-[12.5px] text-[#DCE4F2]">{row.creator}</span>
                    <span className="shrink-0 font-mono text-[12px] text-[#5EEAD4] tabular-nums">
                      {row.feeLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Uploaded documents card (only when relevant files exist) */}
        {convFiles.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="px-1 font-display text-[15px] font-semibold text-white">
              Uploaded documents
            </h3>
            <div className="space-y-2">
              {convFiles.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => onPreviewAttachment(file)}
                  className="flex w-full items-center gap-2.5 rounded-2xl border border-[#22314C] bg-[#131C2F] px-3.5 py-3 text-left transition-colors hover:border-[#3A517A]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-[#EDF2FA]">{file.name}</p>
                    <p className="text-[11px] text-[#7D8FAA] tabular-nums">
                      {file.kind.toUpperCase()} · {file.sizeLabel}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Signals card */}
        {conversation.signals.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="px-1 font-display text-[15px] font-semibold text-white">
              Signals
            </h3>
            <div className="rounded-2xl border border-[#22314C] bg-[#131C2F] p-4">
              <div className="space-y-2.5">
                {conversation.signals.map((sig) => (
                  <div key={sig.id} className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="text-[#8FA0BC]">{sig.label}</span>
                    <span className={`font-medium tabular-nums ${signalToneClass(sig.tone)}`}>
                      {sig.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Saved outputs */}
        {convSavedPlans.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="px-1 font-display text-[15px] font-semibold text-white">
              Saved outputs
            </h3>
            <div className="space-y-2">
              {convSavedPlans.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[#22314C] bg-[#131C2F] px-3.5 py-3"
                >
                  <p className="truncate text-[12.5px] font-medium text-[#EDF2FA]">{p.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#7D8FAA] tabular-nums">
                    {p.budgetLabel} · {p.creatorCount} line items
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Relevant quick tools */}
        {conversation.relevantTools && conversation.relevantTools.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="px-1 font-display text-[15px] font-semibold text-white">
              Quick actions
            </h3>
            <div className="flex flex-col gap-1.5">
              {conversation.relevantTools.map((tool) => (
                <button
                  key={tool}
                  type="button"
                  onClick={() => {
                    onTriggerQuickPrompt(tool);
                    onCloseMobile();
                  }}
                  className="rounded-xl border border-[#22314C] bg-[#121B2E] px-3.5 py-2.5 text-left text-[12.5px] text-[#CBD6E8] transition-colors hover:border-[#3A547E] hover:bg-[#18253E] hover:text-white"
                >
                  {tool}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Next step */}
        {conversation.nextStep && (
          <div className="rounded-2xl border border-[#24344F] bg-[#101829] p-4">
            <p className="text-[12.5px] font-semibold text-white">Next step</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#95A6C2]">
              {conversation.nextStep}
            </p>
            <p className="mt-2 text-[11px] text-[#6E809E] tabular-nums">
              Last updated {conversation.updatedAt}
            </p>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop right rail */}
      {isOpenDesktop && (
        <div className="hidden h-full w-[308px] shrink-0 xl:block">
          {panelBody}
        </div>
      )}

      {/* Tablet drawer / Mobile bottom sheet */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch xl:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-[82vh] w-full p-2 sm:h-full sm:w-[340px] sm:p-2.5">
            {panelBody}
          </div>
        </div>
      )}
    </>
  );
}
