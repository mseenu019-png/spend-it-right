import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AttachmentItem,
  BudgetSegment,
  CampaignContext,
  ChatMessage,
  Conversation,
  MemoryCategory,
  MessageInputSource,
  PlanCreatorRow,
  ResponseBlock,
  SavedPlan,
  WorkspaceSettings,
  WorkspaceView,
} from './types/workspace';
import {
  DEFAULT_SETTINGS,
  SEED_ATTACHMENTS,
  SEED_CONVERSATIONS,
  SEED_SAVED_PLANS,
} from './data/seedData';
import {
  aiService,
  formatFeeShort,
  formatINRFromLakhs,
  formatIndianNumber,
} from './services/aiService';
import {
  BackendChatResult,
  confirmPendingFactOnServer,
  dismissPendingFactOnServer,
  streamBackendChat,
} from './services/backendClient';
import { Sidebar } from './components/Sidebar';
import { MessageArea } from './components/MessageArea';
import { ContextPanel } from './components/ContextPanel';
import {
  SavedPlansView,
  SettingsView,
  UploadedFilesView,
} from './components/SecondaryViews';
import { EvaluationReportView } from './components/EvaluationReportView';
import {
  AttachmentPreviewModal,
  EditPlanModal,
  SearchModal,
} from './components/WorkspaceModals';

function mapBackendToBlocks(res: BackendChatResult): ResponseBlock[] {
  const s = res.structured;
  const blocks: ResponseBlock[] = [];

  if (s.decisionSignature) {
    const planRows = s.planRows ?? [];
    const total = s.calculatedTotalLakhs ?? planRows.reduce((acc, r) => acc + r.feeLakhs, 0);
    const totalLabel = total > 0 ? formatINRFromLakhs(total) : undefined;
    blocks.push({
      type: 'decision_charts',
      campaignName: s.decisionSignature.campaignName,
      situation: s.decisionSignature.situation,
      verdict: s.decisionSignature.verdict,
      spendScore: s.decisionSignature.spendScore,
      regretRisk: s.decisionSignature.regretRisk,
      killSwitch: s.decisionSignature.killSwitch,
      totalBudgetLabel: totalLabel,
      chartRows: planRows.map((r) => ({
        label: r.creator,
        platform: r.platform,
        feeLakhs: r.feeLakhs,
        feeLabel: formatFeeShort(r.feeLakhs),
        sharePct: total > 0 ? Math.max(2, Math.round((r.feeLakhs / total) * 100)) : 0,
        expectedViews: r.expectedViews,
        expectedViewsLabel: formatIndianNumber(r.expectedViews),
        efficiencyPer10k:
          r.feeLakhs > 0 ? Math.round(r.expectedViews / (r.feeLakhs * 10)) : 0,
        fit: r.fit,
      })),
    });
  }

  if (s.answerFoundInDocuments === false) {
    blocks.push({
      type: 'warning',
      severity: 'warning',
      title: 'Answer not found in uploaded documents',
      detail:
        s.uncertaintyNote ||
        'LocalRAG did not find matching excerpts above the similarity threshold. Upload the relevant file or clarify directly.',
    });
  }

  if (s.planRows && s.planRows.length > 0) {
    const total = s.calculatedTotalLakhs ?? s.planRows.reduce((acc, r) => acc + r.feeLakhs, 0);
    const totalLabel = formatINRFromLakhs(total);
    const rows: PlanCreatorRow[] = s.planRows.map((r, idx) => ({
      id: `br_${idx}`,
      creator: r.creator,
      category: r.category,
      platform: r.platform,
      feeLakhs: r.feeLakhs,
      feeLabel: formatFeeShort(r.feeLakhs),
      expectedViews: r.expectedViews,
      expectedViewsLabel: formatIndianNumber(r.expectedViews),
      fit: r.fit,
      uncertainty: r.uncertainty,
      note: r.note,
    }));

    const isExactBudgetMatch =
      s.requestedBudgetLakhs === undefined ||
      Math.abs((s.budgetVarianceLakhs ?? 0)) <= 0.01;
    const verifiedLabel = isExactBudgetMatch
      ? res.validation.recalculatedBudget
        ? ' · Backend-verified exact budget'
        : ' · Exact budget verified'
      : ' · Budget mismatch flagged';

    blocks.push({
      type: 'plan_table',
      title: 'Recommended starting plan',
      subtitle: `${rows.length} line items · ${totalLabel} total${verifiedLabel}`,
      totalBudgetLabel: totalLabel,
      horizonLabel: '7 days',
      rows,
      footnote: s.analysis,
      showPlanActions: true,
    });

    const tones: Array<BudgetSegment['tone']> = ['violet', 'blue', 'mint', 'amber'];
    if (total > 0) {
      blocks.push({
        type: 'budget_breakdown',
        title: 'Spend allocation',
        totalLabel,
        segments: rows.map((r, i) => ({
          id: `bs_${i}`,
          label: r.creator,
          amountLabel: r.feeLabel,
          percentage: Math.max(2, Math.round((r.feeLakhs / total) * 100)),
          tone: tones[i % tones.length],
        })),
      });
    }
  } else if (s.analysis && s.analysis.trim() && s.analysis !== s.recommendation) {
    blocks.push({ type: 'text', content: s.analysis });
  }

  if (res.validation.rejectedClaims.length > 0) {
    blocks.push({
      type: 'warning',
      severity: 'risk',
      title: 'Unsupported claim rejected',
      detail: `Removed unverified claim(s): ${res.validation.rejectedClaims.join(', ')}.`,
    });
  }

  if (s.alternatives && s.alternatives.length > 0) {
    blocks.push({
      type: 'comparison',
      title: 'Alternatives to consider',
      options: s.alternatives.slice(0, 2).map((alt, i) => ({
        id: `alt_${i}`,
        title: alt.title,
        summary: alt.tradeoff,
        budgetLabel: formatINRFromLakhs(alt.budgetLakhs),
        expectedReach: `${formatIndianNumber(alt.expectedViews)} views`,
        confidence: s.confidence.level,
        bestFor: alt.bestFor,
        pros: [alt.bestFor],
        tradeoffs: [alt.tradeoff],
        recommended: i === 0,
      })),
    });
  }

  if (s.risks && s.risks.length > 0) {
    blocks.push({
      type: 'assumptions',
      title: `Assumptions & risks (Confidence: ${s.confidence.level})`,
      items: [
        ...s.assumptions.slice(0, 2),
        ...s.risks.slice(0, 2).map((r) => `Risk: ${r}`),
      ],
    });
  }

  if (s.sources && s.sources.length > 0) {
    blocks.push({
      type: 'evidence',
      title: 'Sources & document references',
      items: s.sources.slice(0, 5).map((src, i) => ({
        id: `src_${i}`,
        label: `${src.documentName} (${src.reference})`,
        detail: src.snippet || `Source type: ${src.sourceType}`,
        sourceType:
          src.sourceType === 'rag'
            ? 'Uploaded brief'
            : src.sourceType === 'memory'
              ? 'Conversation memory'
              : 'Category benchmark',
      })),
    });
  }

  return blocks;
}

const STORAGE_KEY = 'spend_it_right_workspace_v1';

interface PersistedState {
  conversations: Conversation[];
  attachments: AttachmentItem[];
  savedPlans: SavedPlan[];
  settings: WorkspaceSettings;
  activeConversationId: string;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.conversations) && parsed.conversations.length > 0) {
        return {
          conversations: parsed.conversations,
          attachments: Array.isArray(parsed.attachments) ? parsed.attachments : SEED_ATTACHMENTS,
          savedPlans: Array.isArray(parsed.savedPlans) ? parsed.savedPlans : SEED_SAVED_PLANS,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          activeConversationId:
            parsed.activeConversationId &&
            parsed.conversations.some((c) => c.id === parsed.activeConversationId)
              ? parsed.activeConversationId
              : parsed.conversations[0].id,
        };
      }
    }
  } catch {
    // Ignore storage parse issues
  }
  return {
    conversations: SEED_CONVERSATIONS,
    attachments: SEED_ATTACHMENTS,
    savedPlans: SEED_SAVED_PLANS,
    settings: DEFAULT_SETTINGS,
    activeConversationId: SEED_CONVERSATIONS[0].id,
  };
}

function formatNowShort(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function makeTitleFromText(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New campaign';
  const words = cleaned.split(' ').slice(0, 5).join(' ');
  return words.length < cleaned.length ? `${words}…` : words;
}

function makeEmptyConversation(): Conversation {
  return {
    id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'New conversation',
    workspaceLabel: 'Campaign planning',
    updatedAt: 'Just now',
    updatedTimestamp: Date.now(),
    archived: false,
    memoryEnabled: true,
    messages: [],
    context: {},
    memory: [],
    signals: [],
    relevantTools: [],
  };
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [conversations, setConversations] = useState<Conversation[]>(initial.conversations);
  const [attachments, setAttachments] = useState<AttachmentItem[]>(initial.attachments);
  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>(initial.savedPlans);
  const [settings, setSettings] = useState<WorkspaceSettings>(initial.settings);
  const [activeConversationId, setActiveConversationId] = useState<string>(
    initial.activeConversationId
  );

  const [activeView, setActiveView] = useState<WorkspaceView>('chat');
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [isSidebarMobileOpen, setIsSidebarMobileOpen] = useState(false);
  const [isContextOpenDesktop, setIsContextOpenDesktop] = useState(false);
  const [isContextOpenMobile, setIsContextOpenMobile] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentItem | null>(null);
  const [editPlanState, setEditPlanState] = useState<{
    open: boolean;
    rows: PlanCreatorRow[];
    budgetLakhs: number;
    goal: string;
  }>({ open: false, rows: [], budgetLakhs: 10, goal: 'First-week awareness' });

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist workspace to localStorage
  useEffect(() => {
    try {
      const payload: PersistedState = {
        conversations,
        attachments,
        savedPlans,
        settings,
        activeConversationId,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [conversations, attachments, savedPlans, settings, activeConversationId]);

  // Global Cmd/Ctrl + K shortcut for conversation search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchModalOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsSearchModalOpen(false);
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeConversation = useMemo(() => {
    return (
      conversations.find((c) => c.id === activeConversationId) ??
      conversations[0] ??
      makeEmptyConversation()
    );
  }, [conversations, activeConversationId]);

  const updateConversation = useCallback(
    (id: string, updater: (conv: Conversation) => Conversation) => {
      setConversations((prev) => prev.map((c) => (c.id === id ? updater(c) : c)));
    },
    []
  );

  const handleNewConversation = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setIsStreaming(false);
    }
    const fresh = makeEmptyConversation();
    fresh.memoryEnabled = settings.globalMemoryEnabled;
    setConversations((prev) => [fresh, ...prev]);
    setActiveConversationId(fresh.id);
    setActiveView('chat');
    setShowArchived(false);
  }, [settings.globalMemoryEnabled]);

  const handleToggleContextPanel = () => {
    if (window.innerWidth >= 1280) {
      setIsContextOpenDesktop((prev) => !prev);
    } else {
      setIsContextOpenMobile((prev) => !prev);
    }
  };

  const runAssistantResponse = useCallback(
    async (
      convSnapshot: Conversation,
      userText: string,
      incomingAttachments: AttachmentItem[],
      source: MessageInputSource,
      assistantPlaceholderId: string,
      forceError: boolean,
      allFilesSnapshot: AttachmentItem[]
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      try {
        const extraction = await aiService.extractCampaignContext(
          userText,
          convSnapshot.context,
          incomingAttachments
        );

        const backendHistory = convSnapshot.messages
          .filter((m) => m.id !== assistantPlaceholderId && m.status !== 'error')
          .slice(-12)
          .map((m) => ({ role: m.role, content: m.content }));

        const result = await streamBackendChat(
          {
            conversationId: convSnapshot.id,
            prompt: userText,
            history: backendHistory,
            requestedBudgetLakhs:
              extraction.extractedContext.budgetLakhs ?? convSnapshot.context.budgetLakhs,
            simulateTimeout: forceError,
          },
          {
            signal: controller.signal,
            onDelta: (partial) => {
              updateConversation(convSnapshot.id, (c) => ({
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantPlaceholderId
                    ? { ...m, content: partial, status: 'streaming' }
                    : m
                ),
              }));
            },
          }
        );

        const blocks = mapBackendToBlocks(result);
        const leadText =
          result.structured.understanding && result.structured.recommendation
            ? `${result.structured.understanding} ${result.structured.recommendation}`
            : result.structured.recommendation;

        updateConversation(convSnapshot.id, (c) => {
          const nextMemory =
            c.memoryEnabled && settings.globalMemoryEnabled
              ? [
                  ...c.memory,
                  ...extraction.newMemoryItems.filter(
                    (n) => !c.memory.some((ex) => ex.label.toLowerCase() === n.label.toLowerCase())
                  ),
                ]
              : c.memory;

          if (c.memoryEnabled && settings.globalMemoryEnabled) {
            void aiService.saveConversationMemory(c.id, nextMemory);
          }

          return {
            ...c,
            updatedAt: formatNowShort(),
            updatedTimestamp: Date.now(),
            context: settings.autoExtractContext
              ? { ...c.context, ...extraction.extractedContext }
              : c.context,
            memory: nextMemory,
            signals: [
              ...extraction.signals.filter((s) => s.id !== 'sig_confidence'),
              {
                id: 'sig_confidence',
                label: 'Confidence',
                value: result.structured.confidence.level,
                tone:
                  result.structured.confidence.level === 'High'
                    ? 'mint'
                    : result.structured.confidence.level === 'Low'
                      ? 'rose'
                      : 'amber',
              },
            ],
            nextStep: extraction.nextStep ?? c.nextStep,
            relevantTools: extraction.relevantTools ?? c.relevantTools,
            messages: c.messages.map((m) =>
              m.id === assistantPlaceholderId
                ? {
                    ...m,
                    content: leadText,
                    blocks,
                    suggestedFollowUps:
                      result.structured.suggestedFollowUps ?? [
                        'Cut the budget to ₹6 lakh',
                        'Compare two options',
                        'Show the risk factors',
                      ],
                    status: 'complete',
                    isDemo: false,
                    routeMeta: {
                      provider: result.telemetry.provider,
                      model: result.telemetry.model,
                      taskType: result.telemetry.taskType,
                      responseTimeMs: result.telemetry.responseTimeMs,
                      fallbackStatus: result.telemetry.fallbackStatus,
                      failureReason: result.telemetry.failureReason,
                      ragChunksUsed: result.telemetry.ragChunksUsed,
                      recalculatedBudget: result.validation.recalculatedBudget,
                      repairedOutput: result.validation.repaired,
                    },
                    pendingFactConfirmation: result.pendingFactConfirmation,
                  }
                : m
            ),
          };
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          updateConversation(convSnapshot.id, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantPlaceholderId
                ? { ...m, content: `${m.content} (stopped)`, status: 'complete' }
                : m
            ),
          }));
        } else {
          const errorMessage =
            err instanceof Error
              ? err.message
              : 'Could not reach local Ollama. Start it with "ollama serve" and retry.';
          updateConversation(convSnapshot.id, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantPlaceholderId
                ? {
                    ...m,
                    content: '',
                    status: 'error',
                    errorMessage,
                    failedPrompt: userText,
                    isDemo: false,
                  }
                : m
            ),
          }));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsStreaming(false);
        if (forceError) {
          setSettings((prev) => ({ ...prev, simulateNextError: false }));
        }
      }
    },
    [settings.autoExtractContext, settings.globalMemoryEnabled, updateConversation]
  );

  const handleSendMessage = useCallback(
    (
      text: string,
      incomingAttachments: AttachmentItem[],
      source: MessageInputSource,
      voiceDurationSec?: number
    ) => {
      if (isStreaming) return;

      const timeLabel = formatNowShort();
      const targetConv = activeConversation;
      const attachedWithConvId = incomingAttachments.map((a) => ({
        ...a,
        conversationId: targetConv.id,
        uploadedAt: timeLabel,
      }));

      const nextAllFiles =
        attachedWithConvId.length > 0 ? [...attachedWithConvId, ...attachments] : attachments;
      if (attachedWithConvId.length > 0) {
        setAttachments(nextAllFiles);
      }

      const userMsg: ChatMessage = {
        id: `msg_u_${Date.now()}`,
        role: 'user',
        createdAt: timeLabel,
        source,
        voiceDurationSec,
        content: text,
        attachments: attachedWithConvId.length > 0 ? attachedWithConvId : undefined,
      };

      const assistantId = `msg_a_${Date.now() + 1}`;
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        createdAt: timeLabel,
        content: '',
        status: 'streaming',
        isDemo: false,
      };

      const newTitle =
        targetConv.messages.length === 0 && targetConv.title === 'New conversation'
          ? makeTitleFromText(text)
          : targetConv.title;

      const updatedSnapshot: Conversation = {
        ...targetConv,
        title: newTitle,
        updatedAt: 'Just now',
        updatedTimestamp: Date.now(),
        messages: [...targetConv.messages, userMsg, assistantPlaceholder],
      };

      updateConversation(targetConv.id, () => updatedSnapshot);

      void runAssistantResponse(
        updatedSnapshot,
        text,
        attachedWithConvId,
        source,
        assistantId,
        settings.simulateNextError,
        nextAllFiles
      );
    },
    [
      activeConversation,
      attachments,
      isStreaming,
      runAssistantResponse,
      settings.simulateNextError,
      updateConversation,
    ]
  );

  const handleStopStreaming = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setIsStreaming(false);
      notify('Generation stopped');
    }
  };

  const handleRetryMessage = (errorMsg: ChatMessage) => {
    const prompt = errorMsg.failedPrompt;
    if (!prompt || isStreaming) return;
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.id === errorMsg.id
          ? { ...m, status: 'streaming', content: '', errorMessage: undefined }
          : m
      ),
    }));
    void runAssistantResponse(
      activeConversation,
      prompt,
      [],
      'text',
      errorMsg.id,
      false,
      attachments
    );
  };

  const handleRegenerateMessage = (assistantMsgId: string) => {
    if (isStreaming) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const priorUser = [...activeConversation.messages.slice(0, idx)]
      .reverse()
      .find((m) => m.role === 'user');
    if (!priorUser) return;

    updateConversation(activeConversation.id, (c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.id === assistantMsgId
          ? { ...m, status: 'streaming', content: '', blocks: undefined }
          : m
      ),
    }));
    void runAssistantResponse(
      activeConversation,
      priorUser.content,
      priorUser.attachments ?? [],
      priorUser.source ?? 'text',
      assistantMsgId,
      false,
      attachments
    );
  };

  const handleSavePlanFromMessage = (msg: ChatMessage) => {
    if (msg.savedPlanId) {
      notify('Plan is already saved');
      return;
    }
    const planBlock = msg.blocks?.find((b) => b.type === 'plan_table');
    if (!planBlock || planBlock.type !== 'plan_table') return;

    const newPlan: SavedPlan = {
      id: `plan_${Date.now()}`,
      title: `${activeConversation.title} — ${planBlock.totalBudgetLabel}`,
      conversationId: activeConversation.id,
      conversationTitle: activeConversation.title,
      budgetLabel: planBlock.totalBudgetLabel,
      goalLabel: activeConversation.context.goal || 'First-week awareness',
      createdAt: formatNowShort(),
      creatorCount: planBlock.rows.length,
      summary: planBlock.footnote || msg.content.slice(0, 140),
      rows: planBlock.rows,
      assumptions:
        msg.blocks
          ?.find((b) => b.type === 'assumptions')
          ?.items ?? [],
    };

    setSavedPlans((prev) => [newPlan, ...prev]);
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.id === msg.id ? { ...m, savedPlanId: newPlan.id } : m
      ),
    }));
    notify('Plan saved to Saved plans');
  };

  const handleUpdateContextField = (key: keyof CampaignContext, value: string) => {
    updateConversation(activeConversation.id, (c) => {
      const nextContext: CampaignContext = { ...c.context };
      if (!value) {
        delete nextContext[key];
      } else {
        nextContext[key] = value as never;
        if (key === 'budget') {
          const normalized = value.replace(/,/g, '');
          const parsed = normalized.match(/(\d+(?:\.\d+)?)/);
          if (parsed) {
            const num = parseFloat(parsed[1]);
            if (/k|thousand/i.test(normalized)) {
              nextContext.budgetLakhs = num / 100;
            } else if (/crore|cr\b/i.test(normalized)) {
              nextContext.budgetLakhs = num * 100;
            } else if (/lakh|lac|\bl\b/i.test(normalized)) {
              nextContext.budgetLakhs = num;
            } else if (num >= 1000) {
              nextContext.budgetLakhs = num / 100000;
            } else {
              nextContext.budgetLakhs = num;
            }
          }
        }
      }
      return {
        ...c,
        updatedAt: 'Just now',
        context: nextContext,
      };
    });
    notify('Context updated');
  };

  const handleAddMemoryItem = (label: string, category: MemoryCategory) => {
    updateConversation(activeConversation.id, (c) => {
      const nextMemory = [
        ...c.memory,
        {
          id: `mem_${Date.now()}`,
          category,
          label,
          source: 'user' as const,
          updatedAt: formatNowShort(),
        },
      ];
      void aiService.saveConversationMemory(c.id, nextMemory);
      return { ...c, memory: nextMemory };
    });
    notify('Added to conversation memory');
  };

  const handleEditMemoryItem = (itemId: string, label: string) => {
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      memory: c.memory.map((m) =>
        m.id === itemId ? { ...m, label, updatedAt: formatNowShort() } : m
      ),
    }));
    void aiService.updateConversationMemory(activeConversation.id, itemId, label);
    notify('Memory updated');
  };

  const handleDeleteMemoryItem = (conversationId: string, itemId: string) => {
    updateConversation(conversationId, (c) => ({
      ...c,
      memory: c.memory.filter((m) => m.id !== itemId),
    }));
    notify('Removed from memory');
  };

  const handleClearMemory = () => {
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      memory: [],
    }));
    void aiService.saveConversationMemory(activeConversation.id, []);
    notify('Conversation memory cleared');
  };

  const handleClearAllMemory = () => {
    setConversations((prev) => prev.map((c) => ({ ...c, memory: [] })));
    notify('All conversation memory cleared');
  };

  const handleSaveAsProject = (id: string) => {
    updateConversation(id, (c) => ({ ...c, isReusableProject: true }));
    notify('Saved as reusable project');
  };

  const handleArchiveConversation = (id: string) => {
    updateConversation(id, (c) => ({ ...c, archived: !c.archived }));
    notify('Conversation archive status updated');
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        const fresh = makeEmptyConversation();
        setActiveConversationId(fresh.id);
        return [fresh];
      }
      if (activeConversationId === id) {
        setActiveConversationId(remaining[0].id);
      }
      return remaining;
    });
    notify('Conversation deleted');
  };

  const handleResetDemoData = () => {
    setConversations(SEED_CONVERSATIONS);
    setAttachments(SEED_ATTACHMENTS);
    setSavedPlans(SEED_SAVED_PLANS);
    setSettings(DEFAULT_SETTINGS);
    setActiveConversationId(SEED_CONVERSATIONS[0].id);
    setActiveView('chat');
    notify('Demo workspace restored');
  };

  const handleOpenEditPlan = (rows: PlanCreatorRow[], totalLabel: string) => {
    const parsed = totalLabel.match(/(\d+(?:\.\d+)?)/);
    const num = parsed ? parseFloat(parsed[1]) : activeConversation.context.budgetLakhs ?? 10;
    const budgetLakhs = /k|thousand/i.test(totalLabel) ? num / 100 : num;
    setEditPlanState({
      open: true,
      rows,
      budgetLakhs,
      goal: activeConversation.context.goal || 'First-week awareness',
    });
  };

  const handleApplyPlanRevision = (newBudgetLakhs: number, newGoal: string) => {
    const prompt = `Please revise the budget to ${formatINRFromLakhs(newBudgetLakhs)} with main goal "${newGoal}". Explain what changed from the previous plan.`;
    handleSendMessage(prompt, [], 'text');
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#070B14] p-2 text-[#EDF2FA] sm:p-3 sm:gap-3">
      {/* Left Sidebar */}
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversation.id}
        activeView={activeView}
        searchQuery={searchQuery}
        showArchived={showArchived}
        savedPlansCount={savedPlans.length}
        uploadedFilesCount={attachments.length}
        isOpenMobile={isSidebarMobileOpen}
        onCloseMobile={() => setIsSidebarMobileOpen(false)}
        onSelectConversation={(id) => {
          setActiveConversationId(id);
          setActiveView('chat');
        }}
        onNewConversation={handleNewConversation}
        onChangeView={setActiveView}
        onSearchChange={setSearchQuery}
        onToggleArchived={() => setShowArchived((prev) => !prev)}
        onRenameConversation={(id, title) =>
          updateConversation(id, (c) => ({ ...c, title }))
        }
        onArchiveConversation={handleArchiveConversation}
        onDeleteConversation={handleDeleteConversation}
        onSaveAsProject={handleSaveAsProject}
        onOpenSearchModal={() => setIsSearchModalOpen(true)}
      />

      {/* Primary center area */}
      {activeView === 'chat' && (
        <>
          <MessageArea
            conversation={activeConversation}
            isStreaming={isStreaming}
            showDemoWatermark={settings.showDemoWatermark}
            isContextPanelOpenDesktop={isContextOpenDesktop}
            onOpenSidebarMobile={() => setIsSidebarMobileOpen(true)}
            onToggleContextPanel={handleToggleContextPanel}
            onToggleMemory={() =>
              updateConversation(activeConversation.id, (c) => ({
                ...c,
                memoryEnabled: !c.memoryEnabled,
              }))
            }
            onSendMessage={handleSendMessage}
            onStopStreaming={handleStopStreaming}
            onRetryMessage={handleRetryMessage}
            onRegenerateMessage={handleRegenerateMessage}
            onSavePlanFromMessage={handleSavePlanFromMessage}
            onEditPlan={handleOpenEditPlan}
            onPreviewAttachment={setPreviewAttachment}
            onConfirmPendingFact={async (messageId, pendingId) => {
              const saved = await confirmPendingFactOnServer(pendingId);
              updateConversation(activeConversation.id, (c) => ({
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId && m.pendingFactConfirmation
                    ? { ...m, pendingFactConfirmation: { ...m.pendingFactConfirmation, resolved: 'confirmed' } }
                    : m
                ),
              }));
              notify(saved ? `Saved "${saved.key}: ${saved.value}" to long-term memory` : 'Fact confirmed');
            }}
            onDismissPendingFact={async (messageId, pendingId) => {
              await dismissPendingFactOnServer(pendingId);
              updateConversation(activeConversation.id, (c) => ({
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId && m.pendingFactConfirmation
                    ? { ...m, pendingFactConfirmation: { ...m.pendingFactConfirmation, resolved: 'dismissed' } }
                    : m
                ),
              }));
              notify('Suggested memory update dismissed');
            }}
            onNotify={notify}
          />

          <ContextPanel
            conversation={activeConversation}
            attachments={attachments}
            savedPlans={savedPlans}
            isOpenDesktop={isContextOpenDesktop}
            isOpenMobile={isContextOpenMobile}
            onCloseMobile={() => setIsContextOpenMobile(false)}
            onUpdateContextField={handleUpdateContextField}
            onAddMemoryItem={handleAddMemoryItem}
            onEditMemoryItem={handleEditMemoryItem}
            onDeleteMemoryItem={(itemId) =>
              handleDeleteMemoryItem(activeConversation.id, itemId)
            }
            onClearMemory={handleClearMemory}
            onSaveAsProject={() => handleSaveAsProject(activeConversation.id)}
            onTriggerQuickPrompt={(prompt) => handleSendMessage(prompt, [], 'text')}
            onPreviewAttachment={setPreviewAttachment}
          />
        </>
      )}

      {activeView === 'plans' && (
        <SavedPlansView
          plans={savedPlans}
          onOpenSidebarMobile={() => setIsSidebarMobileOpen(true)}
          onBackToChat={() => setActiveView('chat')}
          onOpenConversation={(convId) => {
            setActiveConversationId(convId);
            setActiveView('chat');
          }}
          onDeletePlan={(planId) => {
            setSavedPlans((prev) => prev.filter((p) => p.id !== planId));
            notify('Saved plan removed');
          }}
        />
      )}

      {activeView === 'files' && (
        <UploadedFilesView
          files={attachments}
          onOpenSidebarMobile={() => setIsSidebarMobileOpen(true)}
          onBackToChat={() => setActiveView('chat')}
          onPreviewFile={setPreviewAttachment}
          onOpenConversation={(convId) => {
            setActiveConversationId(convId);
            setActiveView('chat');
          }}
          onDeleteFile={(fileId) => {
            setAttachments((prev) => prev.filter((f) => f.id !== fileId));
            notify('File removed');
          }}
        />
      )}

      {activeView === 'settings' && (
        <SettingsView
          settings={settings}
          conversations={conversations}
          onOpenSidebarMobile={() => setIsSidebarMobileOpen(true)}
          onBackToChat={() => setActiveView('chat')}
          onOpenEvaluations={() => setActiveView('eval')}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onClearAllMemory={handleClearAllMemory}
          onDeleteMemoryItemInConv={handleDeleteMemoryItem}
          onResetDemoData={handleResetDemoData}
          onNotify={notify}
        />
      )}

      {activeView === 'eval' && (
        <EvaluationReportView
          onBack={() => setActiveView('settings')}
          onNotify={notify}
        />
      )}

      {/* Modals */}
      <EditPlanModal
        open={editPlanState.open}
        initialBudgetLakhs={editPlanState.budgetLakhs}
        initialGoal={editPlanState.goal}
        rows={editPlanState.rows}
        onClose={() => setEditPlanState((prev) => ({ ...prev, open: false }))}
        onApplyRevision={handleApplyPlanRevision}
      />

      <SearchModal
        open={isSearchModalOpen}
        conversations={conversations}
        onClose={() => setIsSearchModalOpen(false)}
        onSelectConversation={(id) => {
          setActiveConversationId(id);
          setActiveView('chat');
        }}
      />

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />

      {/* Quiet toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-[#2F466E] bg-[#142038] px-4 py-2 text-[12.5px] font-medium text-[#EDF2FA] shadow-lg shadow-black/50"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
