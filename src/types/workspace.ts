export type MessageRole = 'user' | 'assistant';

export type MessageInputSource = 'text' | 'voice' | 'attachment';

export type AttachmentKind = 'pdf' | 'image' | 'txt' | 'csv' | 'md';

export interface RouteMeta {
  provider: 'ollama';
  model: string;
  taskType?: string;
  responseTimeMs: number;
  fallbackStatus: 'none' | 'model_repair' | 'retry_failed';
  failureReason?: string;
  ragChunksUsed?: number;
  recalculatedBudget?: boolean;
  repairedOutput?: boolean;
}

export interface PendingFactPrompt {
  id: string;
  key: string;
  proposedValue: string;
  previousValue?: string;
  reason: string;
  resolved?: 'confirmed' | 'dismissed';
}

export interface AttachmentItem {
  id: string;
  name: string;
  kind: AttachmentKind;
  sizeLabel: string;
  sizeBytes: number;
  mimeType: string;
  previewUrl?: string;
  uploadedAt: string;
  conversationId: string;
  summary?: string;
  extractedText?: string;
  ragDocumentId?: string;
  chunkCount?: number;
}

export type FitLevel = 'High' | 'Medium' | 'Low';

export interface PlanCreatorRow {
  id: string;
  creator: string;
  category: string;
  platform: string;
  feeLakhs: number;
  feeLabel: string;
  expectedViews: number;
  expectedViewsLabel: string;
  fit: FitLevel;
  uncertainty: 'Low' | 'Moderate' | 'High';
  note?: string;
}

export interface ComparisonOption {
  id: string;
  title: string;
  summary: string;
  budgetLabel: string;
  expectedReach: string;
  confidence: FitLevel;
  bestFor: string;
  pros: string[];
  tradeoffs: string[];
  recommended?: boolean;
}

export interface BudgetSegment {
  id: string;
  label: string;
  amountLabel: string;
  percentage: number;
  tone: 'violet' | 'blue' | 'mint' | 'amber';
  detail?: string;
}

export interface EvidenceRef {
  id: string;
  label: string;
  detail: string;
  sourceType: 'Creator history' | 'Uploaded brief' | 'Category benchmark' | 'Conversation memory';
}

export type ResponseBlock =
  | {
      type: 'decision_charts';
      campaignName: string;
      situation: string;
      verdict: 'GO' | 'SPLIT-TEST' | 'CAUTION';
      spendScore: number;
      regretRisk: string;
      killSwitch: string;
      totalBudgetLabel?: string;
      chartRows: Array<{
        label: string;
        platform: string;
        feeLakhs: number;
        feeLabel: string;
        sharePct: number;
        expectedViews: number;
        expectedViewsLabel: string;
        efficiencyPer10k: number;
        fit: FitLevel;
      }>;
    }
  | {
      type: 'text';
      content: string;
    }
  | {
      type: 'plan_table';
      title: string;
      subtitle: string;
      totalBudgetLabel: string;
      horizonLabel: string;
      rows: PlanCreatorRow[];
      footnote?: string;
      showPlanActions?: boolean;
    }
  | {
      type: 'numbered_plan';
      title: string;
      steps: { title: string; detail: string; timing?: string }[];
    }
  | {
      type: 'comparison';
      title: string;
      options: ComparisonOption[];
    }
  | {
      type: 'budget_breakdown';
      title: string;
      totalLabel: string;
      segments: BudgetSegment[];
      note?: string;
    }
  | {
      type: 'warning';
      severity: 'warning' | 'risk' | 'conflict';
      title: string;
      detail: string;
      actionHint?: string;
    }
  | {
      type: 'assumptions';
      title: string;
      items: string[];
    }
  | {
      type: 'evidence';
      title: string;
      items: EvidenceRef[];
    }
  | {
      type: 'change_triggers';
      title: string;
      items: { trigger: string; impact: string }[];
    };

export interface ChatMessage {
  id: string;
  role: MessageRole;
  createdAt: string;
  source?: MessageInputSource;
  voiceDurationSec?: number;
  content: string;
  blocks?: ResponseBlock[];
  attachments?: AttachmentItem[];
  suggestedFollowUps?: string[];
  isDemo?: boolean;
  scenarioTag?: string;
  status?: 'complete' | 'streaming' | 'error';
  errorMessage?: string;
  failedPrompt?: string;
  savedPlanId?: string;
  routeMeta?: RouteMeta;
  pendingFactConfirmation?: PendingFactPrompt;
}

export interface CampaignContext {
  goal?: string;
  product?: string;
  audience?: string;
  budget?: string;
  budgetLakhs?: number;
  platform?: string;
  timeline?: string;
  language?: string;
  successMetric?: string;
  restrictions?: string;
  knownRisks?: string;
  desiredOutput?: string;
}

export type MemoryCategory =
  | 'fact'
  | 'preference'
  | 'decision'
  | 'assumption'
  | 'pending_question'
  | 'document_ref';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  label: string;
  source: 'conversation' | 'user' | 'document';
  updatedAt: string;
}

export interface ConversationSignal {
  id: string;
  label: string;
  value: string;
  tone: 'mint' | 'amber' | 'blue' | 'rose' | 'neutral';
}

export interface SavedPlan {
  id: string;
  title: string;
  conversationId: string;
  conversationTitle: string;
  budgetLabel: string;
  goalLabel: string;
  createdAt: string;
  creatorCount: number;
  summary: string;
  rows: PlanCreatorRow[];
  assumptions: string[];
}

export interface Conversation {
  id: string;
  title: string;
  workspaceLabel: string;
  updatedAt: string;
  updatedTimestamp: number;
  archived: boolean;
  isReusableProject?: boolean;
  memoryEnabled: boolean;
  messages: ChatMessage[];
  context: CampaignContext;
  memory: MemoryItem[];
  signals: ConversationSignal[];
  nextStep?: string;
  relevantTools?: string[];
}

export type WorkspaceView = 'chat' | 'plans' | 'files' | 'settings' | 'eval';

export type ProviderMode = 'local-model' | 'local-rag';

export interface WorkspaceSettings {
  providerMode: ProviderMode;
  globalMemoryEnabled: boolean;
  streamResponses: boolean;
  autoExtractContext: boolean;
  defaultCurrency: 'INR' | 'USD';
  showDemoWatermark: boolean;
  simulateNextError: boolean;
  llmEndpointPlaceholder: string;
  localModelName: string;
  ragIndexPath: string;
}

export interface InterpretedIntent {
  scenario:
    | 'clear_campaign'
    | 'budget_change'
    | 'compare_plans'
    | 'explain_change'
    | 'small_budget'
    | 'high_risk'
    | 'conflicting_instructions'
    | 'unusual_creator_data'
    | 'correct_poor_result'
    | 'incomplete_request'
    | 'attachment_review'
    | 'follow_up';
  detectedBudgetLakhs?: number;
  missingFields: (keyof CampaignContext)[];
  confidence: number;
  summary: string;
}

export interface ContextExtractionResult {
  extractedContext: Partial<CampaignContext>;
  newMemoryItems: MemoryItem[];
  signals: ConversationSignal[];
  nextStep?: string;
  relevantTools?: string[];
}

export interface PlanRequest {
  budgetLakhs: number;
  goal?: string;
  audience?: string;
  platform?: string;
  timeline?: string;
  previousBudgetLakhs?: number;
}

export interface AiWorkspaceInput {
  conversation: Conversation;
  userText: string;
  attachments?: AttachmentItem[];
  source?: MessageInputSource;
  forceError?: boolean;
}
