export interface BackendStatusResponse {
  ollama: {
    configured: boolean;
    reachable: boolean;
    baseUrl: string;
    defaultModel: string;
    availableModels: string[];
  };
  activeMode: 'ollama-online' | 'ollama-offline';
  config: {
    ollamaBaseUrl: string;
    ollamaModel: string;
    ragSimilarityThreshold: number;
    ragTopK: number;
    requestTimeoutMs: number;
  };
  rag: {
    documentCount: number;
    chunkCount: number;
    supportedFormats: string[];
  };
  memory: {
    longTermFactCount: number;
    pendingConfirmationCount: number;
  };
  recentTelemetry: Array<{
    id: string;
    timestamp: string;
    provider: 'ollama';
    model: string;
    taskType: string;
    responseTimeMs: number;
    failureReason?: string;
    fallbackStatus: 'none' | 'model_repair' | 'retry_failed';
    ragChunksUsed: number;
    memoryFactsUsed: number;
  }>;
}

export interface BackendStructuredResponse {
  understanding: string;
  facts: string[];
  assumptions: string[];
  analysis: string;
  recommendation: string;
  alternatives: Array<{
    title: string;
    budgetLakhs: number;
    expectedViews: number;
    tradeoff: string;
    bestFor: string;
  }>;
  risks: string[];
  confidence: { level: 'High' | 'Medium' | 'Low'; reason: string };
  sources: Array<{
    documentName: string;
    reference: string;
    snippet: string;
    sourceType: 'rag' | 'memory' | 'user_input' | 'benchmark';
  }>;
  requestedBudgetLakhs?: number;
  calculatedTotalLakhs?: number;
  budgetVarianceLakhs?: number;
  planRows?: Array<{
    creator: string;
    category: string;
    platform: string;
    feeLakhs: number;
    expectedViews: number;
    fit: 'High' | 'Medium' | 'Low';
    uncertainty: 'Low' | 'Moderate' | 'High';
    note?: string;
  }>;
  suggestedFollowUps?: string[];
  answerFoundInDocuments?: boolean;
  uncertaintyNote?: string;
  decisionSignature?: {
    campaignName: string;
    situation: string;
    verdict: 'GO' | 'SPLIT-TEST' | 'CAUTION';
    spendScore: number;
    regretRisk: string;
    killSwitch: string;
  };
}

export interface BackendChatResult {
  structured: BackendStructuredResponse;
  validation: {
    valid: boolean;
    repaired: boolean;
    recalculatedBudget: boolean;
    rejectedClaims: string[];
    issues: Array<{ field: string; severity: 'error' | 'warning'; message: string }>;
  };
  telemetry: {
    provider: 'ollama';
    model: string;
    taskType: string;
    responseTimeMs: number;
    failureReason?: string;
    fallbackStatus: 'none' | 'model_repair' | 'retry_failed';
    ragChunksUsed: number;
    memoryFactsUsed: number;
    repairedOutput?: boolean;
  };
  rag: {
    found: boolean;
    topScore: number;
    message: string;
    matches: Array<{
      documentName: string;
      sectionOrPage: string;
      text: string;
      score: number;
    }>;
  } | null;
  pendingFactConfirmation?: {
    id: string;
    key: string;
    proposedValue: string;
    previousValue?: string;
    reason: string;
  };
}

export interface BackendRAGDocument {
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

export interface BackendLongTermFact {
  id: string;
  key: string;
  value: string;
  confirmed: boolean;
  updatedAt: string;
}

export interface BackendEvaluationReport {
  id: string;
  datasetVersion: string;
  runAt: string;
  modelsCompared: string[];
  savedFilePath?: string;
  summaries: Array<{
    modelKey: string;
    provider: string;
    model: string;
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
    results: Array<{
      caseId: string;
      category: string;
      title: string;
      provider: string;
      model: string;
      responseTimeMs: number;
      estimatedCostUsd: number;
      fallbackStatus: string;
      failureReason?: string;
      passed: boolean;
      notes: string[];
      scores: {
        correctness: number;
        completeness: number;
        memoryUse: number;
        retrievalAccuracy: number;
        calculationAccuracy: number;
        failureRecovery: number;
        overall: number;
      };
    }>;
  }>;
}

export async function fetchSystemStatus(): Promise<BackendStatusResponse | null> {
  try {
    const res = await fetch('/api/system/status');
    if (!res.ok) return null;
    return (await res.json()) as BackendStatusResponse;
  } catch {
    return null;
  }
}

export async function updateSystemConfig(patch: {
  ollamaModel?: string;
  ollamaBaseUrl?: string;
  ragSimilarityThreshold?: number;
  ragTopK?: number;
  requestTimeoutMs?: number;
}): Promise<BackendStatusResponse | null> {
  const res = await fetch('/api/system/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not update server configuration.');
  }
  const data = (await res.json()) as { status: BackendStatusResponse };
  return data.status;
}

export async function streamBackendChat(
  payload: {
    conversationId: string;
    prompt: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    requestedBudgetLakhs?: number;
    simulateTimeout?: boolean;
    explicitModel?: string;
  },
  callbacks: {
    onDelta: (fullText: string) => void;
    signal?: AbortSignal;
  }
): Promise<BackendChatResult> {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: callbacks.signal,
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Backend returned HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: BackendChatResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      const eventLine = part.split('\n').find((l) => l.startsWith('event: '));
      const dataLine = part.split('\n').find((l) => l.startsWith('data: '));
      if (!eventLine || !dataLine) continue;

      const eventName = eventLine.slice(7).trim();
      const jsonStr = dataLine.slice(6).trim();

      if (eventName === 'delta') {
        const parsed = JSON.parse(jsonStr) as { fullText?: string };
        if (parsed.fullText) callbacks.onDelta(parsed.fullText);
      } else if (eventName === 'result') {
        finalResult = JSON.parse(jsonStr) as BackendChatResult;
      } else if (eventName === 'error') {
        const parsed = JSON.parse(jsonStr) as { message?: string };
        throw new Error(parsed.message || 'Streaming error');
      }
    }
  }

  if (!finalResult) {
    throw new Error('Stream ended before returning structured response.');
  }
  return finalResult;
}

export async function uploadRagDocument(payload: {
  name: string;
  mimeType: string;
  base64Data: string;
  conversationId?: string;
}): Promise<BackendRAGDocument> {
  const res = await fetch('/api/rag/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { document?: BackendRAGDocument; error?: string };
  if (!res.ok || !data.document) {
    throw new Error(data.error || 'Document upload failed.');
  }
  return data.document;
}

export async function listRagDocuments(): Promise<BackendRAGDocument[]> {
  try {
    const res = await fetch('/api/rag/documents');
    if (!res.ok) return [];
    const data = (await res.json()) as { documents?: BackendRAGDocument[] };
    return data.documents ?? [];
  } catch {
    return [];
  }
}

export async function deleteRagDocument(id: string): Promise<void> {
  await fetch(`/api/rag/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchLongTermMemory(): Promise<{
  longTermFacts: BackendLongTermFact[];
}> {
  try {
    const res = await fetch('/api/memory');
    if (!res.ok) return { longTermFacts: [] };
    const data = (await res.json()) as { longTermFacts?: BackendLongTermFact[] };
    return { longTermFacts: data.longTermFacts ?? [] };
  } catch {
    return { longTermFacts: [] };
  }
}

export async function confirmPendingFactOnServer(pendingId: string): Promise<BackendLongTermFact | null> {
  const res = await fetch(`/api/memory/confirm/${encodeURIComponent(pendingId)}`, {
    method: 'POST',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { fact?: BackendLongTermFact };
  return data.fact ?? null;
}

export async function dismissPendingFactOnServer(pendingId: string): Promise<void> {
  await fetch(`/api/memory/pending/${encodeURIComponent(pendingId)}`, {
    method: 'DELETE',
  });
}

export async function deleteLongTermFactOnServer(id: string): Promise<void> {
  await fetch(`/api/memory/facts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function updateLongTermFactOnServer(id: string, value: string): Promise<void> {
  await fetch(`/api/memory/facts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  });
}

export async function fetchEvaluationReports(): Promise<BackendEvaluationReport[]> {
  try {
    const res = await fetch('/api/eval/reports');
    if (!res.ok) return [];
    const data = (await res.json()) as { reports?: BackendEvaluationReport[] };
    return data.reports ?? [];
  } catch {
    return [];
  }
}

export async function runEvaluationSuite(
  models?: string[]
): Promise<BackendEvaluationReport> {
  const targets = models?.filter((m) => m.trim()).map((m) => ({ provider: 'ollama', model: m.trim() }));
  const res = await fetch('/api/eval/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(targets && targets.length > 0 ? { targets } : {}),
  });
  const data = (await res.json()) as { report?: BackendEvaluationReport; error?: string };
  if (!res.ok || !data.report) {
    throw new Error(data.error || 'Could not run evaluation suite.');
  }
  return data.report;
}

export async function transcribeAudioBackend(fallbackTranscript?: string): Promise<string> {
  const res = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fallbackTranscript }),
  });
  if (!res.ok) throw new Error('Transcription endpoint failed.');
  const data = (await res.json()) as { text?: string };
  return data.text || fallbackTranscript || '';
}
