import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookmarkCheck,
  Database,
  FileText,
  Image as ImageIcon,
  Menu,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  AttachmentItem,
  Conversation,
  SavedPlan,
  WorkspaceSettings,
} from '../types/workspace';
import {
  BackendLongTermFact,
  BackendRAGDocument,
  BackendStatusResponse,
  deleteLongTermFactOnServer,
  deleteRagDocument,
  fetchLongTermMemory,
  fetchSystemStatus,
  listRagDocuments,
  updateSystemConfig,
} from '../services/backendClient';

interface HeaderBarProps {
  title: string;
  subtitle: string;
  onOpenSidebarMobile: () => void;
  onBackToChat: () => void;
}

function ViewHeader({ title, subtitle, onOpenSidebarMobile, onBackToChat }: HeaderBarProps) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#1A263C] px-4 py-3.5 sm:px-6 sm:py-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebarMobile}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#22314C] bg-[#131C2E] text-[#A6B4CC] hover:text-white lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate font-display text-[18px] font-semibold tracking-tight text-white">
            {title}
          </h1>
          <p className="mt-0.5 truncate text-[12px] text-[#8495B2]">{subtitle}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onBackToChat}
        className="inline-flex h-9 shrink-0 items-center rounded-lg border border-[#24344F] bg-[#131C2F] px-3.5 text-[12.5px] font-medium text-[#DCE4F2] transition-colors hover:bg-[#1A2740] hover:text-white whitespace-nowrap"
      >
        Back to workspace
      </button>
    </header>
  );
}

interface SavedPlansViewProps {
  plans: SavedPlan[];
  onOpenSidebarMobile: () => void;
  onBackToChat: () => void;
  onOpenConversation: (conversationId: string) => void;
  onDeletePlan: (planId: string) => void;
}

export function SavedPlansView({
  plans,
  onOpenSidebarMobile,
  onBackToChat,
  onOpenConversation,
  onDeletePlan,
}: SavedPlansViewProps) {
  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-[#1E2B42] bg-[#0D1422]">
      <ViewHeader
        title="Saved plans"
        subtitle={`${plans.length} campaign ${plans.length === 1 ? 'plan' : 'plans'} saved locally`}
        onOpenSidebarMobile={onOpenSidebarMobile}
        onBackToChat={onBackToChat}
      />

      <div className="sir-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-[900px]">
          {plans.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#24344F] bg-[#111A2B] px-6 py-14 text-center">
              <BookmarkCheck className="mx-auto h-7 w-7 text-[#60A5FA]" />
              <h2 className="mt-3 font-display text-[16px] font-semibold text-white">
                No saved plans yet
              </h2>
              <p className="mt-1 text-[13px] text-[#8495B2]">
                Save any recommendation table inside a conversation to compare or revisit it here.
              </p>
              <button
                type="button"
                onClick={onBackToChat}
                className="sir-gradient-bg sir-gradient-bg-hover mt-5 h-10 rounded-xl px-5 text-[13px] font-semibold text-[#08101E]"
              >
                Open conversation
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {plans.map((plan) => (
                <article
                  key={plan.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#22314C] bg-[#121B2E] p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-display text-[15.5px] font-semibold text-white">
                        {plan.title}
                      </h2>
                      <button
                        type="button"
                        onClick={() => onDeletePlan(plan.id)}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#7D8FAA] hover:bg-[#3A1C28] hover:text-[#FB7185]"
                        aria-label={`Delete ${plan.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="mt-1 text-[12px] text-[#8495B2] tabular-nums">
                      {plan.budgetLabel} · {plan.goalLabel} · {plan.createdAt}
                    </p>
                    <p className="mt-3 text-[13px] leading-relaxed text-[#B8C5DA]">
                      {plan.summary}
                    </p>

                    {plan.rows.length > 0 && (
                      <div className="mt-4 divide-y divide-[#1D2A43] rounded-xl border border-[#1E2B42] bg-[#0F1728] px-3.5 py-1">
                        {plan.rows.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 py-2 text-[12.5px]"
                          >
                            <span className="truncate text-[#DCE4F2]">{r.creator}</span>
                            <span className="shrink-0 font-mono text-[#5EEAD4] tabular-nums">
                              {r.feeLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenConversation(plan.conversationId)}
                    className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#2B3E5E] bg-[#17233B] text-[12.5px] font-medium text-[#EDF2FA] transition-colors hover:bg-[#20304F]"
                  >
                    <span>Open source conversation</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

interface UploadedFilesViewProps {
  files: AttachmentItem[];
  onOpenSidebarMobile: () => void;
  onBackToChat: () => void;
  onPreviewFile: (file: AttachmentItem) => void;
  onOpenConversation: (conversationId: string) => void;
  onDeleteFile: (fileId: string) => void;
}

export function UploadedFilesView({
  files,
  onOpenSidebarMobile,
  onBackToChat,
  onPreviewFile,
  onOpenConversation,
  onDeleteFile,
}: UploadedFilesViewProps) {
  const [ragDocs, setRagDocs] = useState<BackendRAGDocument[]>([]);

  useEffect(() => {
    void listRagDocuments().then(setRagDocs);
  }, []);

  const handleDeleteRag = async (id: string) => {
    await deleteRagDocument(id);
    setRagDocs((prev) => prev.filter((d) => d.id !== id));
  };

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-[#1E2B42] bg-[#0D1422]">
      <ViewHeader
        title="Uploaded files"
        subtitle={`${ragDocs.length} vector-indexed LocalRAG docs · ${files.length} conversation attachments`}
        onOpenSidebarMobile={onOpenSidebarMobile}
        onBackToChat={onBackToChat}
      />

      <div className="sir-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-[900px] space-y-6">
          {/* LocalRAG Indexed Vector Documents */}
          <div>
            <h2 className="mb-2.5 font-display text-[14.5px] font-semibold text-white">
              LocalRAG indexed documents (PDF, TXT, CSV, Markdown)
            </h2>
            {ragDocs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#24344F] bg-[#111A2B] px-6 py-8 text-center text-[13px] text-[#8495B2]">
                Upload a PDF, TXT, CSV, or Markdown file from the chat composer to chunk and index it for retrieval.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#22314C] bg-[#121B2E]">
                <div className="divide-y divide-[#1D2A43]">
                  {ragDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#162138]"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1A2740]">
                          <FileText className="h-4 w-4 text-[#5EEAD4]" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-white">{doc.name}</p>
                          <p className="mt-0.5 truncate text-[11.5px] text-[#8495B2] tabular-nums">
                            {doc.format.toUpperCase()} · {doc.chunkCount} chunks · {doc.embeddingModel}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteRag(doc.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#7D8FAA] hover:bg-[#3A1C28] hover:text-[#FB7185]"
                        aria-label={`Remove ${doc.name} from LocalRAG`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Conversation attachments */}
          <div>
            <h2 className="mb-2.5 font-display text-[14.5px] font-semibold text-white">
              Conversation attachments
            </h2>
            {files.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#24344F] bg-[#111A2B] px-6 py-10 text-center">
                <FileText className="mx-auto h-6 w-6 text-[#60A5FA]" />
                <p className="mt-2 text-[13px] text-[#8495B2]">
                  Attach a PDF, CSV, Markdown, TXT, or image file in the chat composer.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#22314C] bg-[#121B2E]">
                <div className="divide-y divide-[#1D2A43]">
                  {files.map((file) => (
                    <div
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#162138]"
                    >
                      <button
                        type="button"
                        onClick={() => onPreviewFile(file)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1A2740]">
                          {file.kind === 'image' ? (
                            <ImageIcon className="h-4 w-4 text-[#5EEAD4]" />
                          ) : (
                            <FileText className="h-4 w-4 text-[#60A5FA]" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-white">
                            {file.name}
                          </p>
                          <p className="mt-0.5 truncate text-[11.5px] text-[#8495B2] tabular-nums">
                            {file.kind.toUpperCase()} · {file.sizeLabel} · {file.uploadedAt}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenConversation(file.conversationId)}
                          className="h-8 rounded-lg border border-[#2B3E5E] bg-[#17233B] px-3 text-[12px] font-medium text-[#DCE4F2] hover:bg-[#20304F]"
                        >
                          View chat
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFile(file.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#7D8FAA] hover:bg-[#3A1C28] hover:text-[#FB7185]"
                          aria-label={`Delete ${file.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

interface SettingsViewProps {
  settings: WorkspaceSettings;
  conversations: Conversation[];
  onOpenSidebarMobile: () => void;
  onBackToChat: () => void;
  onOpenEvaluations: () => void;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  onClearAllMemory: () => void;
  onDeleteMemoryItemInConv: (conversationId: string, itemId: string) => void;
  onResetDemoData: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  settings,
  conversations,
  onOpenSidebarMobile,
  onBackToChat,
  onOpenEvaluations,
  onUpdateSettings,
  onClearAllMemory,
  onDeleteMemoryItemInConv,
  onResetDemoData,
  onNotify,
}: SettingsViewProps) {
  const [status, setStatus] = useState<BackendStatusResponse | null>(null);
  const [ollamaModelDraft, setOllamaModelDraft] = useState('gemma3:270m-it-q8_0');
  const [ollamaBaseUrlDraft, setOllamaBaseUrlDraft] = useState('http://localhost:11434');
  const [timeoutSecDraft, setTimeoutSecDraft] = useState('90');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [longTermFacts, setLongTermFacts] = useState<BackendLongTermFact[]>([]);

  const refreshStatus = async () => {
    setIsRefreshing(true);
    try {
      const s = await fetchSystemStatus();
      if (s) {
        setStatus(s);
        setOllamaModelDraft(s.ollama.defaultModel);
        setOllamaBaseUrlDraft(s.ollama.baseUrl);
        setTimeoutSecDraft(String(Math.round((s.config?.requestTimeoutMs ?? 90000) / 1000)));
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
    void fetchLongTermMemory().then((mem) => setLongTermFacts(mem.longTermFacts));
  }, []);

  const handleSaveOllamaConfig = async (modelOverride?: string) => {
    const modelToSave = (modelOverride ?? ollamaModelDraft).trim();
    if (!modelToSave) {
      onNotify('Enter a model name from "ollama list"');
      return;
    }
    const timeoutSec = Math.max(5, Math.min(180, Number(timeoutSecDraft) || 90));
    try {
      const next = await updateSystemConfig({
        ollamaModel: modelToSave,
        ollamaBaseUrl: ollamaBaseUrlDraft.trim() || 'http://localhost:11434',
        requestTimeoutMs: timeoutSec * 1000,
      });
      if (next) {
        setStatus(next);
        setOllamaModelDraft(next.ollama.defaultModel);
        setOllamaBaseUrlDraft(next.ollama.baseUrl);
      }
      onNotify(`Ollama updated to ${modelToSave}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update Ollama settings');
    }
  };

  const handleDeleteLongTermFact = async (id: string) => {
    await deleteLongTermFactOnServer(id);
    setLongTermFacts((prev) => prev.filter((f) => f.id !== id));
    onNotify('Confirmed long-term fact deleted');
  };

  const allMemoryEntries = conversations.flatMap((conv) =>
    conv.memory.map((item) => ({
      ...item,
      conversationId: conv.id,
      conversationTitle: conv.title,
    }))
  );

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-[#1E2B42] bg-[#0D1422]">
      <ViewHeader
        title="Settings & memory"
        subtitle="Local Ollama configuration, long-term memory, and offline evaluations"
        onOpenSidebarMobile={onOpenSidebarMobile}
        onBackToChat={onBackToChat}
      />

      <div className="sir-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-[820px] space-y-6">
          {/* Local Ollama Configuration */}
          <div className="rounded-2xl border border-[#22314C] bg-[#121B2E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[15.5px] font-semibold text-white">
                  Local Ollama connection
                </h2>
                <p className="mt-1 text-[12.5px] text-[#8FA0BC]">
                  Status:{' '}
                  <span
                    className={`font-medium ${
                      status?.ollama.reachable ? 'text-[#5EEAD4]' : 'text-[#FBBF24]'
                    }`}
                  >
                    {!status
                      ? 'Checking http://localhost:11434…'
                      : status.ollama.reachable
                        ? `Connected (${status.ollama.availableModels.length} local model${status.ollama.availableModels.length === 1 ? '' : 's'} detected)`
                        : 'Offline — start Ollama with "ollama serve"'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshStatus()}
                  disabled={isRefreshing}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#24344F] bg-[#131C2F] px-3 text-[12px] font-medium text-[#DCE4F2] hover:bg-[#1A2740] disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isRefreshing ? 'Checking…' : 'Refresh models'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenEvaluations}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2D456B] bg-[#182742] px-3.5 text-[12.5px] font-medium text-[#EDF2FA] hover:bg-[#213354]"
                >
                  <BarChart3 className="h-3.5 w-3.5 text-[#5EEAD4]" />
                  <span>Model evaluations</span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#1F2E47] bg-[#0F1727] p-4">
                <label className="block text-[12px] font-medium text-[#95A6C2]" htmlFor="ollama-model-input">
                  Active model (from <span className="font-mono text-[#DCE4F2]">ollama list</span>)
                </label>

                {status && status.ollama.availableModels.length > 0 && (
                  <select
                    value={
                      status.ollama.availableModels.includes(ollamaModelDraft)
                        ? ollamaModelDraft
                        : ''
                    }
                    onChange={(e) => {
                      if (e.target.value) {
                        setOllamaModelDraft(e.target.value);
                        void handleSaveOllamaConfig(e.target.value);
                      }
                    }}
                    className="mt-2 h-9 w-full rounded-lg border border-[#243655] bg-[#0A101C] px-2.5 font-mono text-[12px] text-white"
                    aria-label="Select installed Ollama model"
                  >
                    <option value="">Choose detected model…</option>
                    {status.ollama.availableModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}

                <input
                  id="ollama-model-input"
                  type="text"
                  value={ollamaModelDraft}
                  onChange={(e) => setOllamaModelDraft(e.target.value)}
                  placeholder="e.g. gemma3:270m-it-q8_0"
                  className="mt-2 h-9 w-full rounded-lg border border-[#243655] bg-[#0A101C] px-2.5 font-mono text-[12px] text-white"
                />
              </div>

              <div className="rounded-xl border border-[#1F2E47] bg-[#0F1727] p-4">
                <label className="block text-[12px] font-medium text-[#95A6C2]" htmlFor="ollama-url-input">
                  Local Ollama URL (loopback only)
                </label>
                <input
                  id="ollama-url-input"
                  type="text"
                  value={ollamaBaseUrlDraft}
                  onChange={(e) => setOllamaBaseUrlDraft(e.target.value)}
                  className="mt-2 h-9 w-full rounded-lg border border-[#243655] bg-[#0A101C] px-2.5 font-mono text-[12px] text-white"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <label className="text-[11.5px] text-[#7D8FAA]" htmlFor="ollama-timeout-input">
                    Timeout (sec)
                  </label>
                  <input
                    id="ollama-timeout-input"
                    type="number"
                    min={5}
                    max={180}
                    value={timeoutSecDraft}
                    onChange={(e) => setTimeoutSecDraft(e.target.value)}
                    className="h-8 w-20 rounded-lg border border-[#243655] bg-[#0A101C] px-2 text-right font-mono text-[12px] text-white tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11.5px] text-[#7D8FAA]">
                Runs 100% offline with zero API keys. Missing models or stopped servers return an explicit error so your message is never lost.
              </p>
              <button
                type="button"
                onClick={() => void handleSaveOllamaConfig()}
                className="sir-gradient-bg sir-gradient-bg-hover h-9 rounded-lg px-4 text-[12.5px] font-semibold text-[#08101E]"
              >
                Save Ollama settings
              </button>
            </div>
          </div>

          {/* Behavior toggles */}
          <div className="rounded-2xl border border-[#22314C] bg-[#121B2E] p-5">
            <h2 className="font-display text-[15.5px] font-semibold text-white">
              Workspace behavior
            </h2>
            <div className="mt-4 divide-y divide-[#1D2A43]">
              {[
                {
                  key: 'globalMemoryEnabled' as const,
                  title: 'Conversation memory layer',
                  desc: 'Keep per-conversation messages isolated from confirmed long-term user facts.',
                },
                {
                  key: 'streamResponses' as const,
                  title: 'Stream responses progressively',
                  desc: 'Show live SSE progress with a Stop button while Ollama generates.',
                },
                {
                  key: 'showDemoWatermark' as const,
                  title: 'Label pre-seeded sample threads',
                  desc: 'Mark starter example conversations distinctly from live Ollama responses.',
                },
                {
                  key: 'simulateNextError' as const,
                  title: 'Simulate timeout on next message',
                  desc: 'Verify error & retry behavior without losing your prompt.',
                },
              ].map((toggle) => (
                <div
                  key={toggle.key}
                  className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-[13.5px] font-medium text-[#EDF2FA]">{toggle.title}</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-[#8495B2]">
                      {toggle.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings[toggle.key]}
                    onClick={() =>
                      onUpdateSettings({ [toggle.key]: !settings[toggle.key] })
                    }
                    className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      settings[toggle.key] ? 'bg-[#5EEAD4]' : 'bg-[#253552]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-[#08101E] transition-transform ${
                        settings[toggle.key] ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Confirmed Long-Term Backend Facts */}
          <div className="rounded-2xl border border-[#22314C] bg-[#121B2E] p-5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#5EEAD4]" />
              <h2 className="font-display text-[15.5px] font-semibold text-white">
                Confirmed long-term facts ({longTermFacts.length})
              </h2>
            </div>
            <p className="mt-1 text-[12px] text-[#8495B2]">
              Stored separately from conversation history. User-corrected facts are only added after explicit confirmation.
            </p>
            {longTermFacts.length === 0 ? (
              <p className="mt-3 text-[13px] text-[#7F91AD]">No confirmed long-term facts stored.</p>
            ) : (
              <div className="mt-3 divide-y divide-[#1D2A43] rounded-xl border border-[#1E2B42] bg-[#0F1727]">
                {longTermFacts.map((fact) => (
                  <div key={fact.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[12px] text-[#7D8FAA]">{fact.key}</p>
                      <p className="truncate text-[13px] text-[#E6ECF6]">{fact.value}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteLongTermFact(fact.id)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#7D8FAA] hover:bg-[#3A1C28] hover:text-[#FB7185]"
                      aria-label={`Delete ${fact.key}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Conversation-level Memory Items */}
          <div className="rounded-2xl border border-[#22314C] bg-[#121B2E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#60A5FA]" />
                <h2 className="font-display text-[15.5px] font-semibold text-white">
                  Conversation memory ({allMemoryEntries.length})
                </h2>
              </div>
              {allMemoryEntries.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllMemory}
                  className="h-8 rounded-lg border border-[#5F293B] bg-[#24131D] px-3 text-[12px] font-medium text-[#FDA4AF] hover:bg-[#331827]"
                >
                  Clear all
                </button>
              )}
            </div>

            {allMemoryEntries.length === 0 ? (
              <p className="mt-3 text-[13px] text-[#7F91AD]">
                All conversation memory is currently empty.
              </p>
            ) : (
              <div className="sir-scroll mt-4 max-h-56 divide-y divide-[#1D2A43] overflow-y-auto rounded-xl border border-[#1E2B42] bg-[#0F1727]">
                {allMemoryEntries.map((entry) => (
                  <div
                    key={`${entry.conversationId}_${entry.id}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] text-[#E6ECF6]">{entry.label}</p>
                      <p className="text-[11px] text-[#7D8FAA]">
                        {entry.conversationTitle} · {entry.category.replace('_', ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMemoryItemInConv(entry.conversationId, entry.id)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#7D8FAA] hover:bg-[#3A1C28] hover:text-[#FB7185]"
                      aria-label={`Delete ${entry.label}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Router Logs */}
          {status && status.recentTelemetry.length > 0 && (
            <div className="rounded-2xl border border-[#22314C] bg-[#121B2E] p-5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#60A5FA]" />
                <h2 className="font-display text-[15.5px] font-semibold text-white">
                  Recent router activity
                </h2>
              </div>
              <div className="sir-scroll mt-3 max-h-48 divide-y divide-[#1D2A43] overflow-y-auto rounded-xl border border-[#1E2B42] bg-[#0F1727] text-[12px] tabular-nums">
                {status.recentTelemetry.slice(0, 8).map((log) => (
                  <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                    <span className="text-[#DCE4F2]">
                      {log.provider}:{log.model}{' '}
                      <span className="text-[#7D8FAA]">· {log.taskType}</span>
                    </span>
                    <span className="text-[#8FA0BC]">
                      {log.responseTimeMs}ms
                      {log.fallbackStatus !== 'none' ? ` · ${log.fallbackStatus}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Demo Reset */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#22314C] bg-[#121B2E] px-5 py-4">
            <div>
              <p className="text-[13.5px] font-medium text-white">Reset prototype data</p>
              <p className="text-[12px] text-[#8495B2]">
                Restore the initial pre-seeded conversations, briefs, and saved plans.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetDemoData}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2C3E5E] bg-[#18253E] px-3.5 text-[12.5px] font-medium text-[#EDF2FA] hover:bg-[#213252]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset demo workspace</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
