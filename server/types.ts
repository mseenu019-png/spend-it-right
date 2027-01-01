export type ProviderId = 'ollama';

export type TaskComplexity = 'simple' | 'planning' | 'complex' | 'attachment' | 'transcription';

export interface ProviderMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ProviderAttachmentInput {
  name: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}

export interface GenerateOptions {
  model?: string;
  taskType?: TaskComplexity;
  systemInstruction?: string;
  messages?: ProviderMessage[];
  prompt: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  temperature?: number;
  numCtx?: number;
  numPredict?: number;
}

export interface StructuredGenerateOptions<T = unknown> extends GenerateOptions {
  schema?: Record<string, unknown>;
  schemaName?: string;
}

export interface ProviderResponse {
  text: string;
  provider: ProviderId;
  model: string;
  latencyMs: number;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

export interface StructuredProviderResponse<T = StructuredCampaignResponse>
  extends ProviderResponse {
  data: T;
  rawText: string;
}

export interface StreamChunkEvent {
  delta: string;
  fullText: string;
}

export interface LLMProvider {
  readonly id: ProviderId;
  readonly defaultModel: string;
  isConfigured(): boolean;
  generateResponse(options: GenerateOptions): Promise<ProviderResponse>;
  streamResponse(
    options: GenerateOptions,
    onChunk: (event: StreamChunkEvent) => void
  ): Promise<ProviderResponse>;
  generateStructuredResponse<T = StructuredCampaignResponse>(
    options: StructuredGenerateOptions<T>
  ): Promise<StructuredProviderResponse<T>>;
  analyzeAttachment(
    attachment: ProviderAttachmentInput,
    prompt: string,
    options?: Partial<GenerateOptions>
  ): Promise<ProviderResponse>;
  transcribeVoice(
    audioBase64: string,
    mimeType: string,
    fallbackTranscript?: string
  ): Promise<ProviderResponse>;
}

export interface PlanLineItem {
  creator: string;
  category: string;
  platform: string;
  feeLakhs: number;
  expectedViews: number;
  fit: 'High' | 'Medium' | 'Low';
  uncertainty: 'Low' | 'Moderate' | 'High';
  note?: string;
}

export interface StructuredAlternative {
  title: string;
  budgetLakhs: number;
  expectedViews: number;
  tradeoff: string;
  bestFor: string;
}

export interface StructuredSource {
  documentName: string;
  reference: string;
  snippet: string;
  sourceType: 'rag' | 'memory' | 'user_input' | 'benchmark';
}

export interface DecisionSignature {
  campaignName: string;
  situation: string;
  verdict: 'GO' | 'SPLIT-TEST' | 'CAUTION';
  spendScore: number; // 0-100
  regretRisk: string;
  killSwitch: string;
}

export interface StructuredCampaignResponse {
  understanding: string;
  facts: string[];
  assumptions: string[];
  analysis: string;
  recommendation: string;
  alternatives: StructuredAlternative[];
  risks: string[];
  confidence: {
    level: 'High' | 'Medium' | 'Low';
    reason: string;
  };
  sources: StructuredSource[];
  // Optional calculation & UI enrichment fields
  currency?: string;
  requestedBudgetLakhs?: number;
  calculatedTotalLakhs?: number;
  budgetVarianceLakhs?: number;
  planRows?: PlanLineItem[];
  suggestedFollowUps?: string[];
  answerFoundInDocuments?: boolean;
  uncertaintyNote?: string;
  decisionSignature?: DecisionSignature;
  proposedUserFactCorrection?: {
    key: string;
    value: string;
    reason: string;
  };
}

export interface ValidationIssue {
  field: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  repaired: boolean;
  repairAttempts: number;
  recalculatedBudget: boolean;
  rejectedClaims: string[];
  normalized: StructuredCampaignResponse;
}

export interface RouteTelemetry {
  id: string;
  timestamp: string;
  conversationId: string;
  provider: ProviderId;
  model: string;
  taskType: TaskComplexity;
  responseTimeMs: number;
  failureReason?: string;
  fallbackStatus: 'none' | 'model_repair' | 'retry_failed';
  fallbackChain: string[];
  ragChunksUsed: number;
  memoryFactsUsed: number;
  repairedOutput?: boolean;
}

export interface BackendRuntimeConfig {
  ollamaBaseUrl: string;
  ollamaModel: string;
  ragSimilarityThreshold: number;
  ragTopK: number;
  requestTimeoutMs: number;
}

export interface LongTermFact {
  id: string;
  key: string;
  value: string;
  confirmed: boolean;
  sourceConversationId?: string;
  updatedAt: string;
}

export interface PendingFactConfirmation {
  id: string;
  conversationId: string;
  key: string;
  proposedValue: string;
  previousValue?: string;
  reason: string;
  createdAt: string;
}

export interface StoredMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  source?: 'text' | 'voice' | 'attachment';
}

export interface RAGChunk {
  id: string;
  documentId: string;
  documentName: string;
  sectionOrPage: string;
  text: string;
  embedding: number[];
  embeddingModel: string;
  tokenEstimate: number;
}

export interface RAGDocument {
  id: string;
  name: string;
  format: 'pdf' | 'txt' | 'csv' | 'md';
  sizeBytes: number;
  chunkCount: number;
  uploadedAt: string;
  conversationId?: string;
  embeddingModel: string;
  summary: string;
}

export interface RAGSearchMatch {
  chunkId: string;
  documentId: string;
  documentName: string;
  sectionOrPage: string;
  text: string;
  score: number;
}

export interface RAGSearchResult {
  query: string;
  found: boolean;
  matches: RAGSearchMatch[];
  topScore: number;
  threshold: number;
  message: string;
}

export type EvalCategory =
  | 'clear_request'
  | 'incomplete_request'
  | 'conflicting_requirements'
  | 'budget_change'
  | 'attachment_rag'
  | 'missing_rag_answer'
  | 'voice_transcript'
  | 'long_conversation'
  | 'missing_data'
  | 'model_timeout'
  | 'local_fallback'
  | 'unsupported_claim';

export interface EvaluationCase {
  id: string;
  category: EvalCategory;
  title: string;
  prompt: string;
  contextHints?: {
    previousBudgetLakhs?: number;
    conversationHistory?: ProviderMessage[];
    memoryFacts?: { key: string; value: string }[];
    simulateTimeout?: boolean;
    simulateOffline?: boolean;
    isVoiceTranscript?: boolean;
    requiresRag?: boolean;
    expectNotInDocs?: boolean;
  };
  expectations: {
    mustIncludeFields: (keyof StructuredCampaignResponse)[];
    expectedBudgetLakhs?: number;
    shouldMentionKeywords?: string[];
    shouldRejectClaims?: string[];
    shouldFlagUncertainty?: boolean;
    shouldRecallMemory?: string;
    shouldCiteDocument?: string;
  };
}

export interface EvaluationCaseResult {
  caseId: string;
  category: EvalCategory;
  title: string;
  provider: ProviderId;
  model: string;
  responseTimeMs: number;
  estimatedCostUsd: number;
  fallbackStatus: RouteTelemetry['fallbackStatus'];
  failureReason?: string;
  scores: {
    correctness: number;
    completeness: number;
    memoryUse: number;
    retrievalAccuracy: number;
    calculationAccuracy: number;
    failureRecovery: number;
    overall: number;
  };
  passed: boolean;
  notes: string[];
}

export interface EvaluationModelSummary {
  modelKey: string;
  provider: ProviderId;
  model: string;
  available: boolean;
  casesRun: number;
  passedCount: number;
  avgResponseTimeMs: number;
  totalEstimatedCostUsd: number;
  avgScores: {
    correctness: number;
    completeness: number;
    memoryUse: number;
    retrievalAccuracy: number;
    calculationAccuracy: number;
    failureRecovery: number;
    overall: number;
  };
  results: EvaluationCaseResult[];
}

export interface EvaluationReport {
  id: string;
  datasetVersion: string;
  runAt: string;
  modelsCompared: string[];
  summaries: EvaluationModelSummary[];
  savedFilePath?: string;
}
