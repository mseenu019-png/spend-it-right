import fs from 'fs';
import path from 'path';
import {
  BackendRuntimeConfig,
  DecisionSignature,
  PlanLineItem,
  ProviderAttachmentInput,
  ProviderMessage,
  RAGSearchResult,
  RouteTelemetry,
  StreamChunkEvent,
  StructuredCampaignResponse,
  TaskComplexity,
  ValidationResult,
} from '../types.ts';
import { OllamaProvider } from '../providers/OllamaProvider.ts';
import { ConversationMemory } from '../memory/ConversationMemory.ts';
import { LocalRAG } from '../rag/LocalRAG.ts';
import { ResponseValidator } from '../validator/ResponseValidator.ts';
import { classifyUpstreamError, ProviderError } from '../providers/errors.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TELEMETRY_FILE = path.resolve(DATA_DIR, 'router_logs.json');
const CONFIG_FILE = path.resolve(DATA_DIR, 'runtime_config.json');

export function isDocumentQuestion(prompt: string): boolean {
  return /\b(pdf|brief|document|uploaded|file|csv|markdown|rate card|contract|policy|deck|sheet|report|according to|in the doc)\b/i.test(
    prompt
  );
}

export function isSimpleConversational(prompt: string): boolean {
  const cleaned = prompt.trim().toLowerCase();
  if (cleaned.length > 65) return false;
  if (/₹|lakh|\blac\b|crore|budget|spend|creator|campaign|launch|pdf|brief|csv/.test(cleaned)) {
    return false;
  }
  return /^(hi|hello|hey|hii+|yo|hola|namaste|good\s+(morning|afternoon|evening)|thanks|thank\s+you|ok|okay|ping|test|bye|help)([!.?,\s]+(what can (u|you) do|who are (u|you)|how does this work|how can (u|you) help))?[!.?\s]*$/i.test(
    cleaned
  ) || /^(what can (u|you) do|who are (u|you)|how does this work|how can (u|you) help|what do (u|you) do)[!.?\s]*$/i.test(
    cleaned
  );
}

export function classifyTaskComplexity(prompt: string, hasRagHits: boolean): TaskComplexity {
  const lower = prompt.toLowerCase();
  if (
    hasRagHits ||
    /compare|audit|conflict|anomaly|spike|explain why|multi-step|complex|risk|strategy|budget.*from.*to/.test(
      lower
    ) ||
    prompt.length > 280
  ) {
    return 'complex';
  }
  if (prompt.length < 70 && !/plan|launch|allocate|₹|lakh|\d+k/.test(lower)) {
    return 'simple';
  }
  return 'planning';
}

function parseBudgetHint(text: string): number | undefined {
  const clean = text.toLowerCase().replace(/,/g, '');
  // Handle range like "2-3 lakhs" -> take the midpoint or upper cap (2.5)
  const range = clean.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l\b)/i);
  if (range) {
    const low = parseFloat(range[1]);
    const high = parseFloat(range[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) return Math.round(((low + high) / 2) * 100) / 100;
  }
  const lakh = clean.match(/(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l\b)/i);
  if (lakh) return parseFloat(lakh[1]);
  const crore = clean.match(/(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:crore|cr\b)/i);
  if (crore) return parseFloat(crore[1]) * 100;
  const k = clean.match(/(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:k|thousand)\b/i);
  if (k) return parseFloat(k[1]) / 100;
  return undefined;
}

/**
 * Extracts structured budget line items directly from plain-language model output
 * so the backend can recalculate totals and render a clean allocation table WITHOUT
 * running a second slow JSON-mode LLM call.
 */
function extractPlanRowsFromText(text: string): PlanLineItem[] {
  const rows: PlanLineItem[] = [];
  const lines = text.split('\n');
  for (const rawLine of lines) {
    // Only extract explicit bullet/numbered list items (avoids counting intro prose like "Here is a ₹2.5 lakh plan:")
    if (!/^\s*(?:[-*•]|\d+[.)])\s+/.test(rawLine)) continue;
    const line = rawLine.replace(/^[\s*\-•\d.)]+/, '').trim();
    if (!line || line.length > 160) continue;
    // Skip summary/total lines
    if (/^(total|budget|note|risk|assumption|summary|alternative|confidence|source|here is|below is|campaign|situation|verdict|spend score|regret risk|kill switch)/i.test(line)) {
      continue;
    }
    const feeMatch = line.match(
      /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|l\b|k|thousand)?/i
    );
    if (!feeMatch) continue;
    const rawNum = parseFloat(feeMatch[1]);
    if (!Number.isFinite(rawNum) || rawNum <= 0) continue;
    const unit = (feeMatch[2] || '').toLowerCase();
    const feeLakhs = unit.startsWith('k') || unit.includes('thousand')
      ? Math.round((rawNum / 100) * 100) / 100
      : rawNum >= 1000
        ? Math.round((rawNum / 100000) * 100) / 100
        : rawNum;

    if (feeLakhs > 200) continue; // ignore unlikely numbers
    const labelPart = line.split(/[:\-–—]/)[0]?.replace(/\*+/g, '').trim();
    if (!labelPart || labelPart.length < 3 || labelPart.length > 52) continue;

    // Avoid duplicates
    if (rows.some((r) => r.creator.toLowerCase() === labelPart.toLowerCase())) continue;

    const viewsPerLakh = /micro|community|campus|ambassador|seed/i.test(line)
      ? 125000
      : /youtube|shorts/i.test(line)
        ? 105000
        : /paid|boost|retarget/i.test(line)
          ? 145000
          : /buffer|reserve/i.test(line)
            ? 80000
            : 95000;

    rows.push({
      creator: labelPart,
      category: 'Campaign channel',
      platform: /youtube|shorts/i.test(line)
        ? 'YouTube'
        : /linkedin/i.test(line)
          ? 'LinkedIn'
          : /reddit|discord|community/i.test(line)
            ? 'Student communities'
            : /whatsapp|telegram|campus|college|hostel|event/i.test(line)
              ? 'Campus / Communities'
              : /paid|boost|retarget/i.test(line)
                ? 'Paid Amplification'
                : 'Instagram Reels',
      feeLakhs,
      expectedViews: Math.round(feeLakhs * viewsPerLakh),
      fit: rows.length < 2 ? 'High' : 'Medium',
      uncertainty: /buffer|reserve/i.test(line) ? 'High' : rows.length === 0 ? 'Low' : 'Moderate',
    });
    if (rows.length >= 6) break;
  }
  return rows.length >= 2 ? rows : [];
}

function buildBalancedFallbackRows(budgetLakhs: number, prompt: string): PlanLineItem[] {
  const isYouTube = /youtube|shorts/i.test(prompt);
  const isCollege = /college|student|campus|hostel/i.test(prompt);
  const isB2B = /linkedin|saas|b2b|founder/i.test(prompt);
  const primaryPlatform = isYouTube ? 'YouTube Shorts' : isB2B ? 'LinkedIn' : 'Instagram Reels';

  const splits = [
    {
      creator: isB2B ? 'Niche founder creators' : 'Micro-creators (core wave)',
      category: 'High-trust creator proof',
      platform: primaryPlatform,
      pct: 0.45,
      viewsPerLakh: 120000,
      fit: 'High' as const,
      uncertainty: 'Low' as const,
    },
    {
      creator: isCollege ? 'Campus & community seeding' : 'Mid-tier category voices',
      category: 'Discovery & credibility',
      platform: isCollege ? 'Campus / Communities' : primaryPlatform,
      pct: 0.25,
      viewsPerLakh: 105000,
      fit: 'High' as const,
      uncertainty: 'Moderate' as const,
    },
    {
      creator: 'Paid boost on top 2 hooks',
      category: 'Performance amplification',
      platform: 'Paid Amplification',
      pct: 0.2,
      viewsPerLakh: 150000,
      fit: 'Medium' as const,
      uncertainty: 'Moderate' as const,
    },
    {
      creator: 'Winner test reserve',
      category: 'Day-4 reallocation buffer',
      platform: primaryPlatform,
      pct: 0.1,
      viewsPerLakh: 85000,
      fit: 'Medium' as const,
      uncertainty: 'High' as const,
    },
  ];

  let running = 0;
  return splits.map((s, idx) => {
    const rawFee =
      idx === splits.length - 1
        ? Math.max(0.01, Math.round((budgetLakhs - running) * 100) / 100)
        : Math.round(budgetLakhs * s.pct * 100) / 100;
    running += rawFee;
    return {
      creator: s.creator,
      category: s.category,
      platform: s.platform,
      feeLakhs: rawFee,
      expectedViews: Math.round(rawFee * s.viewsPerLakh),
      fit: s.fit,
      uncertainty: s.uncertainty,
    };
  });
}

function parseDecisionSignature(
  text: string,
  prompt: string,
  requestedBudget?: number
): DecisionSignature {
  const grab = (label: string): string => {
    const re = new RegExp(`(?:^|\\n)\\s*(?:\\*\\*)?${label}(?:\\*\\*)?\\s*:\\s*([^\\n]+)`, 'i');
    const m = text.match(re);
    return m ? m[1].replace(/\*+/g, '').trim() : '';
  };

  const rawCampaign = grab('CAMPAIGN');
  const rawSituation = grab('SITUATION');
  const rawVerdict = grab('VERDICT').toUpperCase();
  const rawScoreMatch = text.match(/SPEND\s*SCORE\s*:\s*(\d{1,3})\s*(?:\/\s*100)?/i);
  const rawRegret = grab('REGRET\\s*RISK');
  const rawKill = grab('KILL\\s*SWITCH');

  const isAllInRisk = /single|celebrity|all\s*in|100%|guarantee|cure/i.test(prompt);
  const verdict: DecisionSignature['verdict'] = rawVerdict.includes('CAUTION')
    ? 'CAUTION'
    : rawVerdict.includes('GO') && !rawVerdict.includes('SPLIT')
      ? 'GO'
      : rawVerdict.includes('SPLIT')
        ? 'SPLIT-TEST'
        : isAllInRisk
          ? 'CAUTION'
          : 'SPLIT-TEST';

  const parsedScore = rawScoreMatch ? Math.max(15, Math.min(98, parseInt(rawScoreMatch[1], 10))) : NaN;
  const spendScore = Number.isFinite(parsedScore)
    ? parsedScore
    : verdict === 'GO'
      ? 84
      : verdict === 'CAUTION'
        ? 44
        : 76;

  const fallbackName = (() => {
    const words = prompt
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3 && !/^(plan|lakh|with|this|that|from|about|launch|make|give|campaign|budget|brand|brief|bullets)$/i.test(w));
    const core = words.slice(0, 2).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    return core ? `${core} Sprint` : 'Smart Launch Sprint';
  })();

  return {
    campaignName: rawCampaign || fallbackName,
    situation:
      rawSituation ||
      (requestedBudget !== undefined
        ? `At ₹${requestedBudget} lakh, spreading across proven micro-voices beats betting everything on one unverified creator.`
        : 'Key priority is testing high-signal creator hooks before locking larger spend.'),
    verdict,
    spendScore,
    regretRisk:
      rawRegret ||
      'Over-investing in high-follower creators with low audience fit before testing engagement.',
    killSwitch:
      rawKill ||
      'Pause any underperforming creator hook at Day 3 if saves+shares stay below 1.8% or CPC exceeds target.',
  };
}

function buildCompactStructuredJsonPrompt(
  facts: Array<{ key: string; value: string }>,
  ragResult: RAGSearchResult | null
): string {
  const lines = [
    'You are Spend It Right. Return ONLY valid JSON with fields: understanding, facts, assumptions, analysis, recommendation, alternatives, risks, confidence ({level, reason}), sources, planRows (array of {creator,category,platform,feeLakhs,expectedViews,fit,uncertainty}), calculatedTotalLakhs, requestedBudgetLakhs, suggestedFollowUps.',
    'Express INR budgets in lakhs (₹10L = 10, ₹50k = 0.5). planRows fees must sum to calculatedTotalLakhs. Never invent medical cure guarantees or missing document facts.',
  ];
  if (facts.length > 0) {
    lines.push('Confirmed facts: ' + facts.map((f) => `${f.key}=${f.value}`).join('; '));
  }
  if (ragResult?.found) {
    lines.push('LocalRAG chunks:');
    for (const m of ragResult.matches) {
      lines.push(`[${m.documentName} | ${m.sectionOrPage}] ${m.text}`);
    }
  } else if (ragResult && !ragResult.found) {
    lines.push('LocalRAG found nothing. Say "The answer cannot be found in the uploaded documents.", set answerFoundInDocuments=false, confidence.level="Low".');
  }
  return lines.join('\n');
}

export class ModelRouter {
  readonly ollama: OllamaProvider;
  readonly memory: ConversationMemory;
  readonly rag: LocalRAG;
  readonly validator: ResponseValidator;

  private config: BackendRuntimeConfig;
  private telemetryLogs: RouteTelemetry[] = [];

  constructor() {
    this.config = this.loadConfig();
    this.ollama = new OllamaProvider(this.config.ollamaBaseUrl, this.config.ollamaModel);
    this.memory = new ConversationMemory();
    this.rag = new LocalRAG(this.ollama);
    this.validator = new ResponseValidator();
    this.telemetryLogs = this.loadTelemetry();
  }

  private ensureDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  private loadConfig(): BackendRuntimeConfig {
    const defaults: BackendRuntimeConfig = {
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
      ollamaModel: process.env.OLLAMA_MODEL || 'spend-it-right-fast:latest',
      ragSimilarityThreshold: 0.24,
      ragTopK: 4,
      requestTimeoutMs: 90000,
    };
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as Partial<BackendRuntimeConfig>;
        return {
          ollamaBaseUrl:
            typeof saved.ollamaBaseUrl === 'string' && saved.ollamaBaseUrl.trim()
              ? saved.ollamaBaseUrl.trim()
              : defaults.ollamaBaseUrl,
          ollamaModel:
            typeof saved.ollamaModel === 'string' && saved.ollamaModel.trim()
              ? saved.ollamaModel.trim()
              : defaults.ollamaModel,
          ragSimilarityThreshold:
            typeof saved.ragSimilarityThreshold === 'number'
              ? Math.max(0.05, Math.min(0.95, saved.ragSimilarityThreshold))
              : defaults.ragSimilarityThreshold,
          ragTopK:
            typeof saved.ragTopK === 'number'
              ? Math.max(1, Math.min(10, Math.round(saved.ragTopK)))
              : defaults.ragTopK,
          requestTimeoutMs:
            typeof saved.requestTimeoutMs === 'number'
              ? Math.max(5000, Math.min(180000, saved.requestTimeoutMs))
              : defaults.requestTimeoutMs,
        };
      }
    } catch {
      // ignore invalid config file
    }
    return defaults;
  }

  private saveConfig(): void {
    this.ensureDir();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config, null, 2), 'utf-8');
  }

  private loadTelemetry(): RouteTelemetry[] {
    try {
      if (fs.existsSync(TELEMETRY_FILE)) {
        const arr = JSON.parse(fs.readFileSync(TELEMETRY_FILE, 'utf-8')) as RouteTelemetry[];
        return Array.isArray(arr) ? arr.slice(0, 150) : [];
      }
    } catch {
      // ignore
    }
    return [];
  }

  private recordTelemetry(entry: RouteTelemetry): void {
    this.telemetryLogs.unshift(entry);
    if (this.telemetryLogs.length > 150) {
      this.telemetryLogs = this.telemetryLogs.slice(0, 150);
    }
    this.ensureDir();
    fs.writeFileSync(TELEMETRY_FILE, JSON.stringify(this.telemetryLogs, null, 2), 'utf-8');
  }

  getConfig(): BackendRuntimeConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<BackendRuntimeConfig>): BackendRuntimeConfig {
    if (typeof patch.ollamaModel === 'string' && patch.ollamaModel.trim()) {
      this.config.ollamaModel = patch.ollamaModel.trim();
      this.ollama.configure({ model: this.config.ollamaModel });
    }
    if (typeof patch.ollamaBaseUrl === 'string' && patch.ollamaBaseUrl.trim()) {
      this.ollama.configure({ baseUrl: patch.ollamaBaseUrl.trim() });
      this.config.ollamaBaseUrl = this.ollama.getBaseUrl();
    }
    if (typeof patch.ragSimilarityThreshold === 'number') {
      this.config.ragSimilarityThreshold = Math.max(0.05, Math.min(0.95, patch.ragSimilarityThreshold));
    }
    if (typeof patch.ragTopK === 'number') {
      this.config.ragTopK = Math.max(1, Math.min(10, Math.round(patch.ragTopK)));
    }
    if (typeof patch.requestTimeoutMs === 'number') {
      this.config.requestTimeoutMs = Math.max(5000, Math.min(180000, patch.requestTimeoutMs));
    }
    this.saveConfig();
    return this.getConfig();
  }

  getRecentTelemetry(limit = 30): RouteTelemetry[] {
    return this.telemetryLogs.slice(0, limit);
  }

  async getStatus() {
    const ollamaHealth = await this.ollama.healthCheck(1200);
    return {
      ollama: {
        configured: this.ollama.isConfigured(),
        reachable: ollamaHealth.reachable,
        baseUrl: this.ollama.getBaseUrl(),
        defaultModel: this.ollama.defaultModel,
        availableModels: ollamaHealth.models,
      },
      activeMode: ollamaHealth.reachable ? 'ollama-online' : 'ollama-offline',
      config: this.getConfig(),
      rag: this.rag.getStats(),
      memory: {
        longTermFactCount: this.memory.getLongTermFacts().length,
        pendingConfirmationCount: this.memory.getPendingConfirmations().length,
      },
      recentTelemetry: this.getRecentTelemetry(10),
    };
  }

  /**
   * Automatic cloud fallback used ONLY when local Ollama is unreachable
   * (e.g. 24/7 cloud deployment on Render.com) and GEMINI_API_KEY is configured.
   */
  private async callGeminiFallback(
    systemInstruction: string,
    prompt: string,
    history: ProviderMessage[],
    signal?: AbortSignal
  ): Promise<{ text: string; model: string } | null> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;

    const candidates = [
      process.env.GEMINI_MODEL?.trim(),
      'gemini-flash-latest',
      'gemini-3-flash-preview',
      'gemini-2.5-flash',
    ].filter((m): m is string => Boolean(m));

    const contents = [
      ...history.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: prompt }] },
    ];

    for (const geminiModel of candidates) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents,
              generationConfig: { temperature: 0.3, maxOutputTokens: 500 },
            }),
          }
        );
        if (!res.ok) {
          console.warn(`[Gemini fallback] ${geminiModel} returned HTTP ${res.status}`);
          continue;
        }
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
        if (text) return { text, model: `gemini-fallback:${geminiModel}` };
      } catch (e) {
        console.warn(`[Gemini fallback] ${geminiModel} error:`, e instanceof Error ? e.message : e);
      }
    }
    return null;
  }

  private isCompactLocalModel(model: string): boolean {
    return /fast|270m|1b|tuned|e2b/i.test(model);
  }

  /**
   * Fix #2: Builds a short, canonical summary STRICTLY from the backend-validated
   * structured plan & Decision Signature so prose never contradicts the cards/charts.
   */
  private buildCanonicalSummary(validated: StructuredCampaignResponse): string {
    const ds = validated.decisionSignature;
    const rows = validated.planRows ?? [];
    if (!ds) return validated.recommendation;

    const lines: string[] = [
      `**${ds.campaignName}** — **${ds.verdict}** (${ds.spendScore}/100)`,
      ds.situation,
    ];

    if (rows.length > 0) {
      const total = validated.calculatedTotalLakhs ?? rows.reduce((s, r) => s + r.feeLakhs, 0);
      const top = rows[0];
      lines.push(
        `Verified total: ₹${total} lakh across ${rows.length} channels (largest share: ${top.creator} at ₹${top.feeLakhs} lakh).`
      );
    } else if (validated.requestedBudgetLakhs !== undefined) {
      lines.push(`Target budget noted: ₹${validated.requestedBudgetLakhs} lakh.`);
    }

    return lines.join('\n\n');
  }

  private buildFastGroundedPrompt(
    facts: Array<{ key: string; value: string }>,
    ragResult: RAGSearchResult | null,
    requestedBudgetLakhs?: number
  ): string {
    const lines = [
      'You are Spend It Right. Reply concisely in this exact rigid format (1 short line per tag, NO long essays):',
      'CAMPAIGN: <2-4 word name>',
      'SITUATION: <1 short sentence on the real bottleneck>',
      'VERDICT: <GO | SPLIT-TEST | CAUTION>',
      'SPEND SCORE: <0-100>/100',
      'REGRET RISK: <1 short sentence on #1 waste risk>',
      'KILL SWITCH: <1 short Day-3 stop rule>',
      'ALLOCATION:',
    ];
    if (requestedBudgetLakhs !== undefined) {
      lines.push(
        `- 3-4 bullets formatted "- Channel: ₹X lakh — reason" summing EXACTLY to ₹${requestedBudgetLakhs} lakh.`
      );
    } else {
      lines.push('- 3 concise action bullets max.');
    }
    lines.push('Never invent medical cure guarantees or fake stats.');
    if (facts.length > 0) {
      lines.push('Confirmed user facts: ' + facts.slice(0, 3).map((f) => `${f.key}: ${f.value}`).join('; '));
    }
    if (ragResult?.found) {
      lines.push('Uploaded document excerpts (cite exact document name and section/page):');
      for (const m of ragResult.matches.slice(0, 3)) {
        lines.push(`[${m.documentName} | ${m.sectionOrPage}] ${m.text.slice(0, 300)}`);
      }
    }
    return lines.join('\n');
  }

  async routeStructuredChat(input: {
    conversationId: string;
    prompt: string;
    overrideHistory?: ProviderMessage[];
    requestedBudgetLakhs?: number;
    simulateTimeout?: boolean;
    simulateOffline?: boolean;
    explicitModel?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
    forceStructuredJson?: boolean;
    onStreamChunk?: (event: StreamChunkEvent) => void;
  }): Promise<{
    structured: StructuredCampaignResponse;
    validation: ValidationResult;
    telemetry: RouteTelemetry;
    rag: RAGSearchResult | null;
    pendingFactConfirmation?: {
      id: string;
      key: string;
      proposedValue: string;
      previousValue?: string;
      reason: string;
    };
  }> {
    const startedAt = Date.now();
    const model = input.explicitModel?.trim() || this.ollama.defaultModel;
    const timeoutMs = input.timeoutMs ?? this.config.requestTimeoutMs;
    const fallbackChain = [`ollama:${model}`];

    // Preserve user's message immediately so it is never lost on failure
    this.memory.appendMessage(input.conversationId, {
      id: `u_${Date.now()}`,
      role: 'user',
      content: input.prompt,
      createdAt: new Date().toISOString(),
    });

    if (input.simulateTimeout) {
      const err = new ProviderError({
        kind: 'timeout',
        provider: 'ollama',
        model,
        statusCode: 504,
        retryable: true,
        message: 'Simulated provider timeout',
      });
      this.recordTelemetry({
        id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        conversationId: input.conversationId,
        provider: 'ollama',
        model,
        taskType: 'planning',
        responseTimeMs: Date.now() - startedAt,
        failureReason: err.message,
        fallbackStatus: 'retry_failed',
        fallbackChain,
        ragChunksUsed: 0,
        memoryFactsUsed: 0,
      });
      throw err;
    }

    if (input.simulateOffline) {
      const err = new ProviderError({
        kind: 'unavailable',
        provider: 'ollama',
        model,
        statusCode: 503,
        retryable: true,
        message: `Cannot reach local Ollama at ${this.ollama.getBaseUrl()}. Start it with "ollama serve" and retry.`,
      });
      this.recordTelemetry({
        id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        conversationId: input.conversationId,
        provider: 'ollama',
        model,
        taskType: 'planning',
        responseTimeMs: Date.now() - startedAt,
        failureReason: err.message,
        fallbackStatus: 'retry_failed',
        fallbackChain,
        ragChunksUsed: 0,
        memoryFactsUsed: 0,
      });
      throw err;
    }

    // 1. Fast path for greetings & "what can you do?" questions (streams live, minimal tokens)
    if (isSimpleConversational(input.prompt) && !input.forceStructuredJson) {
      try {
        const systemInstruction =
          'You are Spend It Right, a calm creator-campaign planning assistant. Answer clearly in 2 short sentences max.';
        const fastRes = input.onStreamChunk
          ? await this.ollama.streamResponse(
              {
                model,
                prompt: input.prompt,
                systemInstruction,
                taskType: 'simple',
                timeoutMs,
                signal: input.signal,
                numCtx: 1024,
                numPredict: 140,
              },
              input.onStreamChunk
            )
          : await this.ollama.generateResponse({
              model,
              prompt: input.prompt,
              systemInstruction,
              taskType: 'simple',
              timeoutMs,
              signal: input.signal,
              numCtx: 1024,
              numPredict: 140,
            });

        const structured: StructuredCampaignResponse = {
          understanding: '',
          facts: [],
          assumptions: [],
          analysis: '',
          recommendation: fastRes.text.trim(),
          alternatives: [],
          risks: [],
          confidence: { level: 'High', reason: 'Conversational greeting or capability question.' },
          sources: [],
          suggestedFollowUps: [
            'Plan a ₹10 lakh sunscreen launch',
            'Review my uploaded launch brief',
            'Test a ₹60,000 Reels campaign',
          ],
        };
        return this.finalizeSuccess(input.conversationId, structured, {
          valid: true,
          issues: [],
          repaired: false,
          repairAttempts: 0,
          recalculatedBudget: false,
          rejectedClaims: [],
          normalized: structured,
        }, {
          model,
          taskType: 'simple',
          startedAt,
          fallbackChain,
          rag: null,
          memoryFactsUsed: 0,
        });
      } catch (err) {
        const fallback = !input.simulateOffline
          ? await this.callGeminiFallback(
              'You are Spend It Right, a calm creator-campaign planning assistant. Answer clearly in 2 short sentences max.',
              input.prompt,
              [],
              input.signal
            ).catch(() => null)
          : null;
        if (fallback) {
          if (input.onStreamChunk) {
            input.onStreamChunk({ delta: fallback.text, fullText: fallback.text });
          }
          const structured: StructuredCampaignResponse = {
            understanding: '',
            facts: [],
            assumptions: [],
            analysis: '',
            recommendation: fallback.text.trim(),
            alternatives: [],
            risks: [],
            confidence: { level: 'High', reason: 'Conversational greeting via cloud fallback.' },
            sources: [],
            suggestedFollowUps: [
              'Plan a ₹10 lakh sunscreen launch',
              'Plan a ₹4 lakh Reels launch',
              'Cut my ₹8 lakh budget by 30%',
            ],
          };
          fallbackChain.push(fallback.model);
          return this.finalizeSuccess(input.conversationId, structured, {
            valid: true,
            issues: [],
            repaired: false,
            repairAttempts: 0,
            recalculatedBudget: false,
            rejectedClaims: [],
            normalized: structured,
          }, {
            model: fallback.model,
            taskType: 'simple',
            startedAt,
            fallbackChain,
            rag: null,
            memoryFactsUsed: 0,
          });
        }
        const classified = classifyUpstreamError(err, 'ollama', model);
        this.recordFailure(input.conversationId, model, 'simple', startedAt, fallbackChain, classified.message);
        throw classified;
      }
    }

    // 2. Document grounding check (LocalRAG)
    const docQuery = isDocumentQuestion(input.prompt);
    const ragResult = docQuery
      ? await this.rag.retrieve(input.prompt, {
          topK: this.config.ragTopK,
          threshold: this.config.ragSimilarityThreshold,
          conversationId: input.conversationId,
        })
      : null;

    // Instant hallucination-free return when asking about docs that contain no matching chunk
    if (ragResult && !ragResult.found && !input.forceStructuredJson) {
      const msg =
        'The answer cannot be found in the uploaded documents. Please upload the relevant PDF, CSV, TXT, or Markdown file, or ask directly without referencing uploaded files.';
      if (input.onStreamChunk) {
        input.onStreamChunk({ delta: msg, fullText: msg });
      }
      const structured: StructuredCampaignResponse = {
        understanding: 'Searched indexed LocalRAG documents for this question.',
        facts: [`Top similarity score (${ragResult.topScore}) was below threshold (${ragResult.threshold}).`],
        assumptions: ['Did not guess facts absent from uploaded files.'],
        analysis: 'No indexed document chunk matched the question.',
        recommendation: msg,
        alternatives: [],
        risks: ['Guessing missing document facts would distort campaign decisions.'],
        confidence: { level: 'Low', reason: 'No matching source found in LocalRAG.' },
        sources: [],
        answerFoundInDocuments: false,
        uncertaintyNote: 'Not found in uploaded documents.',
        suggestedFollowUps: ['List indexed documents', 'Ask without referencing the uploaded brief'],
      };
      return this.finalizeSuccess(input.conversationId, structured, {
        valid: true,
        issues: [],
        repaired: false,
        repairAttempts: 0,
        recalculatedBudget: false,
        rejectedClaims: [],
        normalized: structured,
      }, {
        model,
        taskType: 'complex',
        startedAt,
        fallbackChain,
        rag: ragResult,
        memoryFactsUsed: 0,
      });
    }

    const taskType = classifyTaskComplexity(input.prompt, Boolean(ragResult?.found));
    const memCtx = this.memory.getRelevantContext(input.conversationId, input.prompt, {
      overrideHistory: input.overrideHistory,
    });
    const requestedBudget = input.requestedBudgetLakhs ?? parseBudgetHint(input.prompt);
    const allowedDocs = this.rag.listDocuments().map((d) => d.name);

    // 3. Explicit strict JSON path (only for API callers / eval suite requesting JSON mode)
    if (input.forceStructuredJson) {
      try {
        const res = await this.ollama.generateStructuredResponse({
          model,
          prompt: input.prompt,
          messages: memCtx.messages,
          systemInstruction: buildCompactStructuredJsonPrompt(memCtx.facts, ragResult),
          taskType,
          timeoutMs,
          signal: input.signal,
          numCtx: 2048,
          numPredict: 650,
        });
        const remainingMs = Math.max(8000, timeoutMs - (Date.now() - startedAt));
        const validation = await this.validator.validateOrRepair(this.ollama, res.data, input.prompt, {
          model,
          requestedBudgetLakhs: requestedBudget,
          allowedDocumentNames: allowedDocs,
          ragFound: ragResult ? ragResult.found : undefined,
          maxRepairs: 1,
          signal: input.signal,
          timeoutMs: remainingMs,
        });
        this.attachRagSources(validation.normalized, ragResult);
        return this.finalizeSuccess(input.conversationId, validation.normalized, validation, {
          model,
          taskType,
          startedAt,
          fallbackChain,
          rag: ragResult,
          memoryFactsUsed: memCtx.facts.length,
        });
      } catch (err) {
        const classified = classifyUpstreamError(err, 'ollama', model);
        this.recordFailure(input.conversationId, model, taskType, startedAt, fallbackChain, classified.message, ragResult?.matches.length ?? 0, memCtx.facts.length);
        throw classified;
      }
    }

    // 4. Primary Chat Path: LIVE streaming from Ollama + fast backend ResponseValidator post-check
    const systemInstruction = this.buildFastGroundedPrompt(
      memCtx.facts,
      ragResult,
      requestedBudget
    );
    let rawText = '';
    let usedModel = model;
    try {
      const maxTokens = this.isCompactLocalModel(model) ? 260 : 420;
      const streamed = input.onStreamChunk
        ? await this.ollama.streamResponse(
            {
              model,
              prompt: input.prompt,
              messages: memCtx.messages,
              systemInstruction,
              taskType,
              timeoutMs,
              signal: input.signal,
              numCtx: 2048,
              numPredict: maxTokens,
            },
            input.onStreamChunk
          )
        : await this.ollama.generateResponse({
            model,
            prompt: input.prompt,
            messages: memCtx.messages,
            systemInstruction,
            taskType,
            timeoutMs,
            signal: input.signal,
            numCtx: 2048,
            numPredict: maxTokens,
          });
      rawText = streamed.text;
    } catch (err) {
      // Automatic cloud fallback (e.g. Render.com 24/7 deploy) when local Ollama is unreachable
      const fallback = !input.simulateOffline
        ? await this.callGeminiFallback(systemInstruction, input.prompt, memCtx.messages, input.signal).catch(() => null)
        : null;
      if (fallback) {
        rawText = fallback.text;
        usedModel = fallback.model;
        fallbackChain.push(fallback.model);
        if (input.onStreamChunk) {
          input.onStreamChunk({ delta: rawText, fullText: rawText });
        }
      } else {
        const classified = classifyUpstreamError(err, 'ollama', model);
        this.recordFailure(input.conversationId, model, taskType, startedAt, fallbackChain, classified.message, ragResult?.matches.length ?? 0, memCtx.facts.length);
        throw classified;
      }
    }

    const extractedRows = extractPlanRowsFromText(rawText);
    const effectiveRows =
      extractedRows.length >= 2
        ? extractedRows
        : requestedBudget !== undefined && requestedBudget > 0
          ? buildBalancedFallbackRows(requestedBudget, input.prompt)
          : [];
    const decisionSignature = parseDecisionSignature(
      rawText,
      input.prompt,
      requestedBudget
    );
    const draft: StructuredCampaignResponse = {
      understanding: decisionSignature.situation,
      facts: memCtx.facts.slice(0, 3).map((f) => `${f.key}: ${f.value}`),
      assumptions: [
        'Forecast numbers are planning estimates, not guaranteed results.',
      ],
      analysis: `Verdict: ${decisionSignature.verdict} (${decisionSignature.spendScore}/100) — ${decisionSignature.regretRisk}`,
      recommendation: rawText.trim(),
      alternatives: [],
      risks: [
        decisionSignature.regretRisk,
        `Kill switch: ${decisionSignature.killSwitch}`,
      ],
      confidence: {
        level: ragResult?.found ? 'High' : requestedBudget !== undefined ? 'Medium' : 'Medium',
        reason: ragResult?.found
          ? 'Grounded in retrieved LocalRAG document chunks.'
          : usedModel.startsWith('gemini-fallback:')
            ? 'Generated via cloud fallback with Spend It Right Decision Signature.'
            : 'Generated locally with Spend It Right Decision Signature.',
      },
      sources: [],
      planRows: effectiveRows,
      decisionSignature,
      requestedBudgetLakhs: requestedBudget,
      suggestedFollowUps:
        requestedBudget !== undefined
          ? [
              `Trim the budget by 30%`,
              'Show key risks & assumptions',
              'Compare two channel mixes',
            ]
          : ['Add a budget to build an allocation', 'Show key risks & assumptions'],
    };

    this.attachRagSources(draft, ragResult);
    const validation = this.validator.validate(draft, {
      requestedBudgetLakhs: requestedBudget,
      allowedDocumentNames: allowedDocs,
      ragFound: ragResult ? ragResult.found : undefined,
    });

    // Fix #2: Derive the displayed summary strictly from the backend-validated card
    // so prose and charts/tables can never contradict each other.
    validation.normalized.recommendation = this.buildCanonicalSummary(validation.normalized);

    return this.finalizeSuccess(input.conversationId, validation.normalized, validation, {
      model: usedModel,
      taskType,
      startedAt,
      fallbackChain,
      rag: ragResult,
      memoryFactsUsed: memCtx.facts.length,
    });
  }

  private attachRagSources(target: StructuredCampaignResponse, ragResult: RAGSearchResult | null) {
    if (ragResult?.found) {
      const existingKeys = new Set(target.sources.map((s) => `${s.documentName}:${s.reference}`));
      for (const match of ragResult.matches) {
        const key = `${match.documentName}:${match.sectionOrPage}`;
        if (!existingKeys.has(key)) {
          target.sources.unshift({
            documentName: match.documentName,
            reference: match.sectionOrPage,
            snippet: match.text.slice(0, 180),
            sourceType: 'rag',
          });
        }
      }
      target.answerFoundInDocuments = true;
    } else if (ragResult && !ragResult.found) {
      target.answerFoundInDocuments = false;
    }
  }

  private recordFailure(
    conversationId: string,
    model: string,
    taskType: TaskComplexity,
    startedAt: number,
    fallbackChain: string[],
    failureReason: string,
    ragChunksUsed = 0,
    memoryFactsUsed = 0
  ) {
    this.recordTelemetry({
      id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      conversationId,
      provider: 'ollama',
      model,
      taskType,
      responseTimeMs: Date.now() - startedAt,
      failureReason,
      fallbackStatus: 'retry_failed',
      fallbackChain,
      ragChunksUsed,
      memoryFactsUsed,
      repairedOutput: false,
    });
  }

  private finalizeSuccess(
    conversationId: string,
    structured: StructuredCampaignResponse,
    validation: ValidationResult,
    meta: {
      model: string;
      taskType: TaskComplexity;
      startedAt: number;
      fallbackChain: string[];
      rag: RAGSearchResult | null;
      memoryFactsUsed: number;
    }
  ) {
    let pendingFactConfirmation:
      | {
          id: string;
          key: string;
          proposedValue: string;
          previousValue?: string;
          reason: string;
        }
      | undefined;

    if (structured.proposedUserFactCorrection) {
      const p = structured.proposedUserFactCorrection;
      const savedPending = this.memory.proposeFactCorrection({
        conversationId,
        key: p.key,
        proposedValue: p.value,
        reason: p.reason,
      });
      pendingFactConfirmation = {
        id: savedPending.id,
        key: savedPending.key,
        proposedValue: savedPending.proposedValue,
        previousValue: savedPending.previousValue,
        reason: savedPending.reason,
      };
    }

    this.memory.appendMessage(conversationId, {
      id: `a_${Date.now()}`,
      role: 'assistant',
      content: structured.recommendation,
      createdAt: new Date().toISOString(),
    });

    const telemetry: RouteTelemetry = {
      id: `rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      conversationId,
      provider: 'ollama',
      model: meta.model,
      taskType: meta.taskType,
      responseTimeMs: Date.now() - meta.startedAt,
      fallbackStatus: validation.repaired ? 'model_repair' : 'none',
      fallbackChain: meta.fallbackChain,
      ragChunksUsed: meta.rag?.matches.length ?? 0,
      memoryFactsUsed: meta.memoryFactsUsed,
      repairedOutput: validation.repaired,
    };
    this.recordTelemetry(telemetry);

    return {
      structured,
      validation,
      telemetry,
      rag: meta.rag,
      pendingFactConfirmation,
    };
  }

  async analyzeAttachment(attachment: ProviderAttachmentInput, prompt: string) {
    return this.ollama.analyzeAttachment(attachment, prompt);
  }

  async transcribeVoice(audioBase64: string, mimeType: string, fallbackTranscript?: string) {
    return this.ollama.transcribeVoice(audioBase64, mimeType, fallbackTranscript);
  }
}

export const modelRouter = new ModelRouter();
