import {
  AiWorkspaceInput,
  AttachmentItem,
  BudgetSegment,
  CampaignContext,
  ComparisonOption,
  ContextExtractionResult,
  Conversation,
  ConversationSignal,
  EvidenceRef,
  InterpretedIntent,
  MemoryItem,
  PlanCreatorRow,
  PlanRequest,
  ResponseBlock,
} from '../types/workspace';

/**
 * Replaceable AI service interface for Spend It Right.
 *
 * Phase 1 (current): Implemented by MockAiWorkspaceService with deterministic,
 * clearly labeled demo responses so the full workspace flow can be validated.
 *
 * Phase 2 (future): Implement this same interface using:
 *  - Cloud LLM adapter (server-side proxy /api/chat — never expose keys in browser)
 *  - Local model adapter (e.g. Ollama / llama.cpp endpoint)
 *  - Local RAG adapter (vector store + document chunk retrieval)
 */
export interface IAiWorkspaceService {
  interpretMessage(input: AiWorkspaceInput): Promise<InterpretedIntent>;
  transcribeVoice(audioBlob: Blob | null, fallbackTranscript?: string): Promise<string>;
  extractCampaignContext(
    text: string,
    existing: CampaignContext,
    attachments?: AttachmentItem[]
  ): Promise<ContextExtractionResult>;
  retrieveRelevantMemory(conversation: Conversation, query: string): Promise<MemoryItem[]>;
  retrieveDocuments(conversation: Conversation, query: string, allFiles: AttachmentItem[]): Promise<EvidenceRef[]>;
  generateResponse(
    input: AiWorkspaceInput,
    allFiles: AttachmentItem[]
  ): Promise<{
    content: string;
    blocks: ResponseBlock[];
    suggestedFollowUps: string[];
    extraction: ContextExtractionResult;
    scenarioTag: string;
  }>;
  streamResponse(
    input: AiWorkspaceInput,
    allFiles: AttachmentItem[],
    callbacks: {
      onChunk: (partialText: string) => void;
      signal?: AbortSignal;
    }
  ): Promise<{
    content: string;
    blocks: ResponseBlock[];
    suggestedFollowUps: string[];
    extraction: ContextExtractionResult;
    scenarioTag: string;
    aborted?: boolean;
  }>;
  saveConversationMemory(conversationId: string, items: MemoryItem[]): Promise<MemoryItem[]>;
  updateConversationMemory(conversationId: string, itemId: string, newLabel: string): Promise<void>;
  createPlan(request: PlanRequest): Promise<{
    rows: PlanCreatorRow[];
    segments: BudgetSegment[];
    totalBudgetLabel: string;
    expectedViewsTotal: number;
    horizonLabel: string;
  }>;
  comparePlans(
    primaryBudgetLakhs: number,
    secondaryBudgetLakhs: number,
    goal?: string
  ): Promise<ComparisonOption[]>;
  explainRecommendation(context: CampaignContext, previousBudgetLakhs?: number): Promise<{
    explanation: string;
    triggers: { trigger: string; impact: string }[];
    assumptions: string[];
  }>;
}

const MEMORY_STORAGE_PREFIX = 'sir_memory_';

export function formatINRFromLakhs(lakhs: number): string {
  if (lakhs < 1) {
    const thousands = Math.round(lakhs * 100);
    return `₹${thousands.toLocaleString('en-IN')},000`;
  }
  const rounded = Number.isInteger(lakhs) ? lakhs : Number(lakhs.toFixed(1));
  return `₹${rounded} lakh`;
}

export function formatFeeShort(lakhs: number): string {
  if (lakhs < 1) {
    return `₹${Math.round(lakhs * 100)}K`;
  }
  const rounded = Number.isInteger(lakhs) ? lakhs : Number(lakhs.toFixed(1));
  return `₹${rounded}L`;
}

export function formatIndianNumber(num: number): string {
  return Math.round(num).toLocaleString('en-IN');
}

function parseBudgetLakhs(text: string): number | undefined {
  const lower = text.toLowerCase().replace(/,/g, '');

  const lakhMatch = lower.match(/(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l\b)/i);
  if (lakhMatch) {
    return Math.max(0.05, parseFloat(lakhMatch[1]));
  }

  const croreMatch = lower.match(/(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:crore|cr\b)/i);
  if (croreMatch) {
    return Math.max(1, parseFloat(croreMatch[1]) * 100);
  }

  const kMatch = lower.match(/(?:₹|rs\.?|inr|\s|^)(\d+(?:\.\d+)?)\s*(?:k|thousand)\b/i);
  if (kMatch) {
    return Math.max(0.05, parseFloat(kMatch[1]) / 100);
  }

  const rupeeMatch = lower.match(/(?:₹|rs\.?|inr)\s*(\d{4,8})/);
  if (rupeeMatch) {
    return Math.max(0.05, parseFloat(rupeeMatch[1]) / 100000);
  }

  return undefined;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function buildPlanRows(budgetLakhs: number, platform = 'Instagram Reels + YouTube Shorts'): {
  rows: PlanCreatorRow[];
  segments: BudgetSegment[];
  expectedViewsTotal: number;
  horizonLabel: string;
} {
  const isVerySmall = budgetLakhs < 1;
  const horizonLabel = budgetLakhs <= 3 ? '10 days' : '7 days';

  if (isVerySmall) {
    const c1 = Number((budgetLakhs * 0.45).toFixed(2));
    const c2 = Number((budgetLakhs * 0.35).toFixed(2));
    const reserve = Number((budgetLakhs - c1 - c2).toFixed(2));
    const rows: PlanCreatorRow[] = [
      {
        id: 'cr_campus_micro',
        creator: 'Campus micro-creators (2)',
        category: 'Student lifestyle',
        platform: 'Instagram Reels',
        feeLakhs: c1,
        feeLabel: formatFeeShort(c1),
        expectedViews: Math.round(c1 * 155000),
        expectedViewsLabel: formatIndianNumber(c1 * 155000),
        fit: 'High',
        uncertainty: 'Low',
        note: 'Authentic peer trust with tighter reach ceiling.',
      },
      {
        id: 'cr_product_seed',
        creator: 'Product seeding + UGC clip',
        category: 'Review shorts',
        platform: 'Reels / Shorts',
        feeLakhs: c2,
        feeLabel: formatFeeShort(c2),
        expectedViews: Math.round(c2 * 115000),
        expectedViewsLabel: formatIndianNumber(c2 * 115000),
        fit: 'Medium',
        uncertainty: 'Moderate',
        note: 'Lower guaranteed views, reusable ad creative.',
      },
      {
        id: 'cr_boost_test',
        creator: 'Paid spark boost reserve',
        category: 'Distribution',
        platform: 'Meta Spark Ads',
        feeLakhs: reserve,
        feeLabel: formatFeeShort(reserve),
        expectedViews: Math.round(reserve * 180000),
        expectedViewsLabel: formatIndianNumber(reserve * 180000),
        fit: 'Medium',
        uncertainty: 'Low',
        note: 'Used only on the top-performing reel after 48 hours.',
      },
    ];

    const segments: BudgetSegment[] = [
      {
        id: 'seg_1',
        label: 'Micro-creators',
        amountLabel: formatFeeShort(c1),
        percentage: 45,
        tone: 'violet',
      },
      {
        id: 'seg_2',
        label: 'UGC seeding',
        amountLabel: formatFeeShort(c2),
        percentage: 35,
        tone: 'blue',
      },
      {
        id: 'seg_3',
        label: 'Boost reserve',
        amountLabel: formatFeeShort(reserve),
        percentage: 20,
        tone: 'mint',
      },
    ];

    return {
      rows,
      segments,
      expectedViewsTotal: rows.reduce((sum, r) => sum + r.expectedViews, 0),
      horizonLabel,
    };
  }

  // Standard creator mix scaled cleanly to budget
  if (budgetLakhs <= 6.5) {
    const f1 = Number((budgetLakhs * 0.42).toFixed(1));
    const f2 = Number((budgetLakhs * 0.33).toFixed(1));
    const f3 = Number((budgetLakhs * 0.17).toFixed(1));
    const f4 = Number(Math.max(0.2, budgetLakhs - f1 - f2 - f3).toFixed(1));

    const rows: PlanCreatorRow[] = [
      {
        id: 'cr_skincare',
        creator: 'Skincare tutorials',
        category: 'Education & routine',
        platform: platform.includes('YouTube') ? 'Instagram + Shorts' : 'Instagram Reels',
        feeLakhs: f1,
        feeLabel: formatFeeShort(f1),
        expectedViews: Math.round(f1 * 132000),
        expectedViewsLabel: formatIndianNumber(f1 * 132000),
        fit: 'High',
        uncertainty: 'Low',
        note: 'Strong save-rate on SPF comparisons and white-cast tests.',
      },
      {
        id: 'cr_campus',
        creator: 'Campus routines',
        category: 'College lifestyle',
        platform: 'Instagram Reels',
        feeLakhs: f2,
        feeLabel: formatFeeShort(f2),
        expectedViews: Math.round(f2 * 145000),
        expectedViewsLabel: formatIndianNumber(f2 * 145000),
        fit: 'High',
        uncertainty: 'Low',
        note: 'Highest view efficiency per rupee in under-24 audience.',
      },
      {
        id: 'cr_micro_cluster',
        creator: 'Micro-creator cluster (3)',
        category: 'Regional hostel vlogs',
        platform: 'Reels / Shorts',
        feeLakhs: f3,
        feeLabel: formatFeeShort(f3),
        expectedViews: Math.round(f3 * 138000),
        expectedViewsLabel: formatIndianNumber(f3 * 138000),
        fit: 'Medium',
        uncertainty: 'Moderate',
        note: 'Replaces high-fee outdoor sports creator to protect frequency.',
      },
      {
        id: 'cr_reserve',
        creator: 'Testing & boost reserve',
        category: 'Paid amplification',
        platform: 'Spark Ads',
        feeLakhs: f4,
        feeLabel: formatFeeShort(f4),
        expectedViews: Math.round(f4 * 120000),
        expectedViewsLabel: formatIndianNumber(f4 * 120000),
        fit: 'Medium',
        uncertainty: 'Low',
      },
    ];

    const segments: BudgetSegment[] = [
      { id: 'seg_skincare', label: 'Skincare tutorials', amountLabel: formatFeeShort(f1), percentage: 42, tone: 'violet' },
      { id: 'seg_campus', label: 'Campus routines', amountLabel: formatFeeShort(f2), percentage: 33, tone: 'blue' },
      { id: 'seg_micro', label: 'Micro-creator cluster', amountLabel: formatFeeShort(f3), percentage: 17, tone: 'mint' },
      { id: 'seg_res', label: 'Boost reserve', amountLabel: formatFeeShort(f4), percentage: 8, tone: 'amber' },
    ];

    return {
      rows,
      segments,
      expectedViewsTotal: rows.reduce((sum, r) => sum + r.expectedViews, 0),
      horizonLabel,
    };
  }

  // Larger launch mix (e.g. ₹10 lakh+)
  const f1 = Number((budgetLakhs * 0.4).toFixed(1));
  const f2 = Number((budgetLakhs * 0.3).toFixed(1));
  const f3 = Number((budgetLakhs * 0.2).toFixed(1));
  const f4 = Number(Math.max(0.5, budgetLakhs - f1 - f2 - f3).toFixed(1));

  const rows: PlanCreatorRow[] = [
    {
      id: 'cr_skincare_lead',
      creator: 'Skincare tutorials',
      category: 'Ingredient & SPF demos',
      platform: 'Instagram + YouTube',
      feeLakhs: f1,
      feeLabel: formatFeeShort(f1),
      expectedViews: Math.round(f1 * 125000),
      expectedViewsLabel: formatIndianNumber(f1 * 125000),
      fit: 'High',
      uncertainty: 'Low',
      note: 'Consistent retention in first 3 seconds; minimal white-cast skepticism.',
    },
    {
      id: 'cr_campus_lead',
      creator: 'Campus routines',
      category: 'Morning college vlogs',
      platform: 'Instagram Reels',
      feeLakhs: f2,
      feeLabel: formatFeeShort(f2),
      expectedViews: Math.round(f2 * 140000),
      expectedViewsLabel: formatIndianNumber(f2 * 140000),
      fit: 'High',
      uncertainty: 'Low',
      note: 'Strong 18–22 audience overlap across metro campuses.',
    },
    {
      id: 'cr_sports',
      creator: 'Outdoor sports',
      category: 'Cricket & running shorts',
      platform: 'YouTube Shorts',
      feeLakhs: f3,
      feeLabel: formatFeeShort(f3),
      expectedViews: Math.round(f3 * 125000),
      expectedViewsLabel: formatIndianNumber(f3 * 125000),
      fit: 'Medium',
      uncertainty: 'Moderate',
      note: 'Adds sweat-resistance proof, slightly wider age spread.',
    },
    {
      id: 'cr_contingency',
      creator: 'Reserve & boosting',
      category: 'Whitelisting + creative cut',
      platform: 'Meta + YouTube',
      feeLakhs: f4,
      feeLabel: formatFeeShort(f4),
      expectedViews: Math.round(f4 * 110000),
      expectedViewsLabel: formatIndianNumber(f4 * 110000),
      fit: 'Medium',
      uncertainty: 'Low',
      note: 'Held back for day-3 amplification of winning hook.',
    },
  ];

  const segments: BudgetSegment[] = [
    { id: 'seg_skincare', label: 'Skincare tutorials', amountLabel: formatFeeShort(f1), percentage: 40, tone: 'violet' },
    { id: 'seg_campus', label: 'Campus routines', amountLabel: formatFeeShort(f2), percentage: 30, tone: 'blue' },
    { id: 'seg_sports', label: 'Outdoor sports', amountLabel: formatFeeShort(f3), percentage: 20, tone: 'mint' },
    { id: 'seg_reserve', label: 'Reserve & boost', amountLabel: formatFeeShort(f4), percentage: 10, tone: 'amber' },
  ];

  return {
    rows,
    segments,
    expectedViewsTotal: rows.reduce((sum, r) => sum + r.expectedViews, 0),
    horizonLabel,
  };
}

export class MockAiWorkspaceService implements IAiWorkspaceService {
  async interpretMessage(input: AiWorkspaceInput): Promise<InterpretedIntent> {
    const text = input.userText.trim();
    const lower = text.toLowerCase();
    const detectedBudget = parseBudgetLakhs(text);
    const hasAttachments = (input.attachments?.length ?? 0) > 0;
    const prevBudget = input.conversation.context.budgetLakhs;

    const missingFields: (keyof CampaignContext)[] = [];
    if (!input.conversation.context.goal && !/awareness|reach|sales|conversion|engagement|views|launch/.test(lower)) {
      missingFields.push('goal');
    }
    if (!input.conversation.context.budgetLakhs && detectedBudget === undefined) {
      missingFields.push('budget');
    }
    if (!input.conversation.context.audience && !/student|college|gen z|women|men|runner|parent|buyer|metro/.test(lower)) {
      missingFields.push('audience');
    }

    if (
      /why did.*change|why.*recommend|what would change|explain.*change|explain.*plan|why this plan/.test(lower)
    ) {
      return {
        scenario: 'explain_change',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.92,
        summary: 'User wants transparent reasoning and sensitivity factors behind the recommendation.',
      };
    }

    if (/compare|option a|option b|versus|\bvs\b|two plans|alternatives/.test(lower)) {
      return {
        scenario: 'compare_plans',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.9,
        summary: 'User wants a side-by-side comparison of campaign options.',
      };
    }

    if (
      /spike|fake|bot|suspicious|unusual|weird data|low engagement|outlier|anomaly|inflate/.test(lower)
    ) {
      return {
        scenario: 'unusual_creator_data',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.89,
        summary: 'User flagged unusual creator metrics requiring an integrity check.',
      };
    }

    if (
      /poor result|flopped|failed|low views|underperform|fix this|not working|wasted|correct/.test(lower)
    ) {
      return {
        scenario: 'correct_poor_result',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.88,
        summary: 'User wants diagnosis and a recovery plan for an underperforming campaign.',
      };
    }

    if (
      /cure|medical|guarantee|100%|acne treatment|clinical|weight loss|supplement|crypto|gambling|betting|no disclaimer/.test(
        lower
      )
    ) {
      return {
        scenario: 'high_risk',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.9,
        summary: 'Potential compliance or brand-safety risk detected in campaign claim.',
      };
    }

    if (
      (/viral|million|everyone|massive/.test(lower) && (detectedBudget !== undefined && detectedBudget < 1)) ||
      (/awareness/.test(lower) && /immediate sales|guaranteed roas/.test(lower)) ||
      (/zero risk/.test(lower) && /experiment|new creator/.test(lower))
    ) {
      return {
        scenario: 'conflicting_instructions',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.86,
        summary: 'Constraints conflict with expected reach or risk tolerance.',
      };
    }

    if (
      detectedBudget !== undefined &&
      prevBudget !== undefined &&
      Math.abs(detectedBudget - prevBudget) >= 0.2
    ) {
      return {
        scenario: 'budget_change',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.95,
        summary: `Budget adjusted from ${formatINRFromLakhs(prevBudget)} to ${formatINRFromLakhs(detectedBudget)}.`,
      };
    }

    if (/cut.*budget|reduce.*budget|change.*budget|lower.*budget|increase.*budget|instead of/.test(lower) && detectedBudget !== undefined) {
      return {
        scenario: 'budget_change',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.93,
        summary: `User revised budget to ${formatINRFromLakhs(detectedBudget)}.`,
      };
    }

    if (detectedBudget !== undefined && detectedBudget < 1) {
      return {
        scenario: 'small_budget',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.9,
        summary: 'Very small budget detected; requires focused micro-creator approach.',
      };
    }

    if (hasAttachments) {
      return {
        scenario: 'attachment_review',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.91,
        summary: 'Document or image attached for context extraction and review.',
      };
    }

    if (text.length < 35 && missingFields.length >= 2) {
      return {
        scenario: 'incomplete_request',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.82,
        summary: 'Brief request missing goal, audience, or budget.',
      };
    }

    if (detectedBudget !== undefined || /sunscreen|launch|campaign|creator|spend|allocate/.test(lower)) {
      return {
        scenario: 'clear_campaign',
        detectedBudgetLakhs: detectedBudget,
        missingFields,
        confidence: 0.91,
        summary: 'Actionable campaign request with planning intent.',
      };
    }

    return {
      scenario: 'follow_up',
      detectedBudgetLakhs: detectedBudget,
      missingFields,
      confidence: 0.78,
      summary: 'General follow-up question in active workspace.',
    };
  }

  async transcribeVoice(_audioBlob: Blob | null, fallbackTranscript?: string): Promise<string> {
    // Future phase: send audioBlob to server-side /api/transcribe (Whisper / Gemini Audio)
    if (fallbackTranscript && fallbackTranscript.trim().length > 0) {
      return fallbackTranscript.trim();
    }
    return 'We are launching a lightweight gel sunscreen for college students in Mumbai and Bengaluru with a ₹6 lakh test budget. Main goal is first-week awareness on Instagram Reels.';
  }

  async extractCampaignContext(
    text: string,
    existing: CampaignContext,
    attachments: AttachmentItem[] = []
  ): Promise<ContextExtractionResult> {
    const lower = text.toLowerCase();
    const extracted: Partial<CampaignContext> = {};
    const newMemory: MemoryItem[] = [];
    const timeLabel = nowTimeLabel();

    const parsedBudget = parseBudgetLakhs(text);
    if (parsedBudget !== undefined) {
      extracted.budgetLakhs = parsedBudget;
      extracted.budget = formatINRFromLakhs(parsedBudget);
      newMemory.push({
        id: makeId('mem'),
        category: 'decision',
        label: `Budget set to ${formatINRFromLakhs(parsedBudget)}`,
        source: 'conversation',
        updatedAt: timeLabel,
      });
    }

    if (/sunscreen|spf/.test(lower)) {
      extracted.product = 'Sunscreen launch';
      if (!existing.product) {
        newMemory.push({
          id: makeId('mem'),
          category: 'fact',
          label: 'Product: sunscreen',
          source: 'conversation',
          updatedAt: timeLabel,
        });
      }
    } else if (/serum|moisturizer|skincare/.test(lower)) {
      extracted.product = 'Skincare product';
    } else if (/energy drink|protein|beverage|coffee/.test(lower)) {
      extracted.product = 'Consumer beverage launch';
    } else if (/app|saas|course|wallet/.test(lower)) {
      extracted.product = 'Digital product campaign';
    }

    if (/college|students|campus|undergrad/.test(lower)) {
      extracted.audience = 'College students';
    } else if (/gen\s?z|young adults|18-24/.test(lower)) {
      extracted.audience = 'Gen Z (18–24)';
    } else if (/runners|athletes|fitness|sports/.test(lower)) {
      extracted.audience = 'Fitness & outdoor enthusiasts';
    } else if (/working professionals|office|corporate/.test(lower)) {
      extracted.audience = 'Young professionals';
    }

    if (/awareness|reach|first-week views|visibility/.test(lower)) {
      extracted.goal = 'First-week awareness';
      extracted.successMetric = 'Unique views & CPM';
    } else if (/sales|conversion|orders|roas|checkout/.test(lower)) {
      extracted.goal = 'Direct sales & conversions';
      extracted.successMetric = 'CPA & attributed orders';
    } else if (/engagement|saves|shares|comments/.test(lower)) {
      extracted.goal = 'Engagement & saves';
      extracted.successMetric = 'Save-to-view rate';
    }

    if (/instagram|reels/.test(lower) && /youtube|shorts/.test(lower)) {
      extracted.platform = 'Instagram Reels + YouTube Shorts';
    } else if (/instagram|reels/.test(lower)) {
      extracted.platform = 'Instagram Reels';
    } else if (/youtube|shorts/.test(lower)) {
      extracted.platform = 'YouTube Shorts';
    }

    if (/7 days|first week|one week|week 1/.test(lower)) {
      extracted.timeline = '7 days';
    } else if (/2 weeks|two weeks|14 days/.test(lower)) {
      extracted.timeline = '14 days';
    } else if (/30 days|one month|q4|quarter/.test(lower)) {
      extracted.timeline = '30 days';
    }

    if (/hindi|hinglish/.test(lower)) {
      extracted.language = 'Hindi / Hinglish';
    } else if (/tamil|telugu|kannada|regional/.test(lower)) {
      extracted.language = 'Regional + English';
    } else if (/english/.test(lower)) {
      extracted.language = 'English';
    }

    if (/no fake|authentic|no aggressive|compliance|disclaimer|no medical/.test(lower)) {
      extracted.restrictions = 'No unverified claims; disclosure required';
    }

    if (/white cast|sticky|low trust|bot|spike|small budget/.test(lower)) {
      extracted.knownRisks = /bot|spike/.test(lower)
        ? 'Suspicious view spike on creator metrics'
        : 'Product skepticism & budget efficiency risk';
    }

    if (/compare|table|plan|breakdown/.test(lower)) {
      extracted.desiredOutput = /compare/.test(lower) ? 'Option comparison' : 'Creator allocation plan';
    }

    for (const att of attachments) {
      newMemory.push({
        id: makeId('mem'),
        category: 'document_ref',
        label: `Referenced file: ${att.name}`,
        source: 'document',
        updatedAt: timeLabel,
      });
    }

    const mergedBudget = extracted.budgetLakhs ?? existing.budgetLakhs;
    const signals: ConversationSignal[] = [
      {
        id: 'sig_interest',
        label: 'Topic interest',
        value: /sunscreen|skincare|college/.test(lower) || existing.product?.toLowerCase().includes('sunscreen')
          ? 'Rising'
          : 'Steady',
        tone: 'mint',
      },
      {
        id: 'sig_confidence',
        label: 'Forecast confidence',
        value:
          mergedBudget !== undefined && mergedBudget < 1
            ? 'Low–Medium'
            : /spike|poor|conflict/.test(lower)
              ? 'Low'
              : 'Medium',
        tone: /spike|poor|conflict/.test(lower) ? 'rose' : 'amber',
      },
      {
        id: 'sig_evidence',
        label: 'Evidence',
        value: attachments.length > 0 ? `${12 + attachments.length * 3} items` : '12 posts',
        tone: 'neutral',
      },
    ];

    return {
      extractedContext: extracted,
      newMemoryItems: newMemory,
      signals,
      nextStep: extracted.goal
        ? 'Review the assumptions before approval.'
        : 'Confirm your main objective: awareness, engagement, or sales.',
      relevantTools: [
        mergedBudget && mergedBudget >= 8 ? 'Cut budget to ₹6 lakh' : 'Compare two options',
        'Show risk factors',
        'Explain this recommendation',
      ],
    };
  }

  async retrieveRelevantMemory(conversation: Conversation, _query: string): Promise<MemoryItem[]> {
    // Future phase: semantic vector search over conversation & global memory store
    if (!conversation.memoryEnabled) return [];
    return conversation.memory;
  }

  async retrieveDocuments(
    conversation: Conversation,
    _query: string,
    allFiles: AttachmentItem[]
  ): Promise<EvidenceRef[]> {
    // Future phase: Local RAG chunk retrieval (embeddings + BM25 reranking)
    const convFiles = allFiles.filter((f) => f.conversationId === conversation.id);
    if (convFiles.length === 0) return [];
    return convFiles.map((file, idx) => ({
      id: `doc_ref_${idx}`,
      label: file.name,
      detail: file.summary || 'Attached brief ready for RAG indexing in phase 2.',
      sourceType: 'Uploaded brief' as const,
    }));
  }

  async createPlan(request: PlanRequest) {
    const built = buildPlanRows(request.budgetLakhs, request.platform);
    return {
      ...built,
      totalBudgetLabel: formatINRFromLakhs(request.budgetLakhs),
    };
  }

  async comparePlans(
    primaryBudgetLakhs: number,
    secondaryBudgetLakhs: number,
    goal = 'First-week awareness'
  ): Promise<ComparisonOption[]> {
    const highViews = formatIndianNumber(primaryBudgetLakhs * 128000);
    const lowViews = formatIndianNumber(secondaryBudgetLakhs * 136000);

    return [
      {
        id: 'opt_balanced',
        title: `Balanced launch (${formatINRFromLakhs(primaryBudgetLakhs)})`,
        summary: 'Mix of trusted skincare educators, campus lifestyle creators, and one outdoor proof video.',
        budgetLabel: formatINRFromLakhs(primaryBudgetLakhs),
        expectedReach: `${highViews} views`,
        confidence: 'Medium',
        bestFor: `${goal} with broader social proof`,
        pros: [
          'Covers both ingredient credibility and campus relatability',
          'Includes boost reserve to amplify the top reel on day 3',
        ],
        tradeoffs: [
          'Outdoor sports fee increases downside risk if hook underperforms',
          'Higher upfront commitment before reading first-week retention',
        ],
        recommended: primaryBudgetLakhs >= secondaryBudgetLakhs,
      },
      {
        id: 'opt_lean',
        title: `Focused micro-test (${formatINRFromLakhs(secondaryBudgetLakhs)})`,
        summary: 'Drops the higher-fee outdoor creator and concentrates budget on skincare tutorials and college creators.',
        budgetLabel: formatINRFromLakhs(secondaryBudgetLakhs),
        expectedReach: `${lowViews} views`,
        confidence: 'High',
        bestFor: 'Tighter downside control & faster learning',
        pros: [
          'Lower cost per expected view (~7% better efficiency)',
          'Frees capital to scale winning format in week 2',
        ],
        tradeoffs: [
          'Narrower reach outside skincare-curious audiences',
          'Less sweat-resistance demonstration for outdoor use',
        ],
        recommended: secondaryBudgetLakhs > primaryBudgetLakhs,
      },
    ];
  }

  async explainRecommendation(context: CampaignContext, previousBudgetLakhs?: number) {
    const budget = context.budgetLakhs ?? 10;
    const budgetText = formatINRFromLakhs(budget);
    const changed = previousBudgetLakhs !== undefined && previousBudgetLakhs !== budget;

    return {
      explanation: changed
        ? `Because your budget moved from ${formatINRFromLakhs(previousBudgetLakhs!)} to ${budgetText}, the plan removed the highest-variance creator tier and shifted share toward proven campus and skincare creators where cost per view is tighter.`
        : `At ${budgetText}, the mix balances credibility (skincare tutorials) with efficient reach (campus routines) while holding a small reserve to amplify the strongest creative hook after 48 hours.`,
      triggers: [
        {
          trigger: 'Primary goal switches from awareness to direct sales',
          impact: 'Reallocates ~35% toward high-intent review creators with tracked coupon links instead of broad campus vlogs.',
        },
        {
          trigger: 'Creator fee rises above ₹110 CPM',
          impact: 'Triggers replacement with a cluster of 3–4 micro-creators showing consistent 18–24 audience overlap.',
        },
        {
          trigger: 'Budget increases above ₹15 lakh',
          impact: 'Adds regional language clusters and dedicated YouTube long-form review anchors.',
        },
      ],
      assumptions: [
        'Creator audience overlap between skincare and campus cohorts is under 18%.',
        'Historical median views from the last 8 sponsored posts predict 7-day baseline.',
        'Product shipping and creator approval complete at least 5 days before launch.',
      ],
    };
  }

  async generateResponse(input: AiWorkspaceInput, allFiles: AttachmentItem[]) {
    const intent = await this.interpretMessage(input);
    const extraction = await this.extractCampaignContext(
      input.userText,
      input.conversation.context,
      input.attachments
    );
    const docRefs = await this.retrieveDocuments(input.conversation, input.userText, allFiles);
    const relevantMemory = await this.retrieveRelevantMemory(input.conversation, input.userText);

    const mergedContext: CampaignContext = {
      ...input.conversation.context,
      ...extraction.extractedContext,
    };
    const prevBudget = input.conversation.context.budgetLakhs;
    const activeBudget = extraction.extractedContext.budgetLakhs ?? mergedContext.budgetLakhs ?? 10;

    let content = '';
    const blocks: ResponseBlock[] = [];
    let suggestedFollowUps: string[] = [];

    switch (intent.scenario) {
      case 'clear_campaign': {
        const plan = await this.createPlan({
          budgetLakhs: activeBudget,
          goal: mergedContext.goal,
          audience: mergedContext.audience,
          platform: mergedContext.platform,
        });
        const needGoalConfirm = !mergedContext.goal;
        content = needGoalConfirm
          ? `Understood. I’ll compare creators based on audience fit, previous performance, expected views, price and uncertainty. I need to confirm whether your main objective is awareness, engagement or sales — below is a starting awareness mix for ${formatINRFromLakhs(activeBudget)}.`
          : `I compared creators by audience fit, previous results, cost and uncertainty. Here’s a starting plan for ${formatINRFromLakhs(activeBudget)} aimed at ${mergedContext.goal?.toLowerCase()}.`;

        blocks.push({
          type: 'plan_table',
          title: 'Recommended starting plan',
          subtitle: `${plan.rows.length} line items · ${plan.totalBudgetLabel} total · Forecast horizon: ${plan.horizonLabel}`,
          totalBudgetLabel: plan.totalBudgetLabel,
          horizonLabel: plan.horizonLabel,
          rows: plan.rows,
          footnote: 'Demo forecast using creator history and audience fit. Recalculates instantly if budget or objective changes.',
          showPlanActions: true,
        });

        blocks.push({
          type: 'budget_breakdown',
          title: 'Budget allocation breakdown',
          totalLabel: plan.totalBudgetLabel,
          segments: plan.segments,
        });

        if (needGoalConfirm) {
          blocks.push({
            type: 'warning',
            severity: 'warning',
            title: 'Objective not confirmed yet',
            detail: 'This starter mix optimizes for first-week views. If your priority is direct sales or saves, I’ll shift spend toward review creators and tracked links.',
          });
        }

        const expl = await this.explainRecommendation(mergedContext);
        blocks.push({
          type: 'assumptions',
          title: 'Current assumptions',
          items: expl.assumptions,
        });

        blocks.push({
          type: 'change_triggers',
          title: 'What would change this recommendation?',
          items: expl.triggers,
        });

        suggestedFollowUps = [
          activeBudget > 6 ? 'Cut the budget to ₹6 lakh' : 'Compare two options',
          'Show the risk factors',
          'Our goal is sales instead of awareness',
        ];
        break;
      }

      case 'budget_change': {
        const oldB = prevBudget ?? 10;
        const plan = await this.createPlan({
          budgetLakhs: activeBudget,
          goal: mergedContext.goal,
          audience: mergedContext.audience,
          platform: mergedContext.platform,
        });
        const direction = activeBudget < oldB ? 'reduced' : 'increased';
        content = `Budget ${direction} from ${formatINRFromLakhs(oldB)} to ${formatINRFromLakhs(activeBudget)}. Rather than shrinking every creator evenly, I rebuilt the mix to protect audience fit and reduce uncertainty.`;

        blocks.push({
          type: 'plan_table',
          title: `Revised plan for ${formatINRFromLakhs(activeBudget)}`,
          subtitle: `Replaces ${formatINRFromLakhs(oldB)} baseline · ${plan.rows.length} line items · ${plan.horizonLabel}`,
          totalBudgetLabel: plan.totalBudgetLabel,
          horizonLabel: plan.horizonLabel,
          rows: plan.rows,
          footnote:
            activeBudget < oldB
              ? 'Removed the higher-variance outdoor sports slot and kept core skincare + campus creators.'
              : 'Expanded creator depth and added a dedicated boosting reserve for day-3 amplification.',
          showPlanActions: true,
        });

        const comparison = await this.comparePlans(oldB, activeBudget, mergedContext.goal);
        blocks.push({
          type: 'comparison',
          title: `Before vs. after (${formatINRFromLakhs(oldB)} → ${formatINRFromLakhs(activeBudget)})`,
          options: comparison,
        });

        const expl = await this.explainRecommendation(mergedContext, oldB);
        blocks.push({
          type: 'change_triggers',
          title: 'Why the recommendation changed',
          items: [
            {
              trigger: `Budget moved ${direction} to ${formatINRFromLakhs(activeBudget)}`,
              impact: expl.explanation,
            },
            ...expl.triggers.slice(0, 2),
          ],
        });

        suggestedFollowUps = [
          'Why did you drop outdoor sports?',
          'Compare with a micro-creator only plan',
          'Save this revised plan',
        ];
        break;
      }

      case 'compare_plans': {
        const secondBudget = activeBudget >= 8 ? 6 : Math.max(2, activeBudget - 2);
        const options = await this.comparePlans(activeBudget, secondBudget, mergedContext.goal);
        content = `Here is a direct comparison between keeping the full ${formatINRFromLakhs(activeBudget)} mix and running a tighter ${formatINRFromLakhs(secondBudget)} focused test.`;
        blocks.push({
          type: 'comparison',
          title: 'Side-by-side plan comparison',
          options,
        });
        blocks.push({
          type: 'evidence',
          title: 'Evidence & source references',
          items: [
            {
              id: 'ev_1',
              label: 'Historical 8-post median view bands',
              detail: 'Skincare tutorials show lower variance (±18%) than sports creators (±39%).',
              sourceType: 'Creator history',
            },
            {
              id: 'ev_2',
              label: 'Campus cohort overlap estimate',
              detail: 'Estimated ~14% overlap between college routine creators on Reels.',
              sourceType: 'Category benchmark',
            },
            ...docRefs,
          ],
        });
        suggestedFollowUps = [
          `Choose the ${formatINRFromLakhs(secondBudget)} option`,
          'What would change this recommendation?',
          'Show budget breakdown',
        ];
        break;
      }

      case 'small_budget': {
        const plan = await this.createPlan({ budgetLakhs: activeBudget });
        content = `At ${formatINRFromLakhs(activeBudget)}, spreading across macro creators won’t produce enough frequency to learn anything reliable. I narrowed the plan to high-trust micro-creators and reusable content.`;
        blocks.push({
          type: 'warning',
          severity: 'warning',
          title: 'Tight budget constraint',
          detail: 'Single-creator bets under ₹1 lakh carry high variance. Focus on 2–3 authentic micro-creators with reusable clips so your spend still works after week one.',
        });
        blocks.push({
          type: 'plan_table',
          title: 'Small-budget survival plan',
          subtitle: `${plan.totalBudgetLabel} total · Focused for learning & reuse`,
          totalBudgetLabel: plan.totalBudgetLabel,
          horizonLabel: plan.horizonLabel,
          rows: plan.rows,
          showPlanActions: true,
        });
        blocks.push({
          type: 'numbered_plan',
          title: 'Execution sequence',
          steps: [
            { title: 'Lock 2 campus micro-creators', detail: 'Request raw vertical footage rights for 30 days.', timing: 'Days 1–2' },
            { title: 'Publish both within 24 hours', detail: 'Test two hooks: white-cast demo vs. morning commute routine.', timing: 'Days 3–4' },
            { title: 'Boost only the winner', detail: 'Deploy the reserve ₹10K–₹20K behind whichever reel beats 4% save rate.', timing: 'Days 5–10' },
          ],
        });
        suggestedFollowUps = [
          'What if we increase budget to ₹3 lakh?',
          'Draft a brief for micro-creators',
          'Explain what could still go wrong',
        ];
        break;
      }

      case 'high_risk': {
        content = 'I kept your campaign goal intact, but flagged compliance and brand-trust risks in the proposed messaging before recommending spend.';
        blocks.push({
          type: 'warning',
          severity: 'risk',
          title: 'High-risk claim detected',
          detail: 'Guaranteed health, medical, or cure claims trigger platform ad rejections, ASCI compliance issues, and harsh comment backlash from skeptical student audiences.',
        });
        blocks.push({
          type: 'numbered_plan',
          title: 'Safer revision plan',
          steps: [
            { title: 'Reframe claims to observable experience', detail: 'Use texture, finish, white-cast test, and SPF rating instead of medical guarantees.' },
            { title: 'Add mandatory creator disclosures', detail: 'Ensure #Ad / paid partnership labels are clear in the first frame.' },
            { title: 'Approve scripts pre-shoot', detail: 'Review hook + claim phrasing with legal/brand owner before creators film.' },
          ],
        });
        suggestedFollowUps = [
          'Rewrite the creator brief safely',
          'Show which creator tiers handle scrutiny best',
          'Keep going with revised claims',
        ];
        break;
      }

      case 'conflicting_instructions': {
        content = 'I found competing goals in your request. Keeping your original context intact, here is where the trade-off sits and two practical ways to resolve it.';
        blocks.push({
          type: 'warning',
          severity: 'conflict',
          title: 'Conflicting constraints',
          detail: 'Simultaneously asking for massive reach, very low spend, zero risk, and immediate conversions forces the plan to fail at least one requirement.',
        });
        blocks.push({
          type: 'comparison',
          title: 'Choose which priority leads',
          options: [
            {
              id: 'res_reach',
              title: 'Option A: Prioritize efficient awareness',
              summary: 'Use relatable micro-creators to maximize views per rupee and measure saves.',
              budgetLabel: formatINRFromLakhs(activeBudget),
              expectedReach: 'Higher top-funnel reach',
              confidence: 'Medium',
              bestFor: 'Building recall before a retargeting push',
              pros: ['Matches tight budget reality', 'Generates organic proof'],
              tradeoffs: ['Delayed direct sales'],
              recommended: true,
            },
            {
              id: 'res_conv',
              title: 'Option B: Prioritize lower-risk conversions',
              summary: 'Fewer creators, deeper product demos, tracked landing-page offers.',
              budgetLabel: formatINRFromLakhs(activeBudget),
              expectedReach: 'Smaller, high-intent reach',
              confidence: 'High',
              bestFor: 'Measurable orders in week 1',
              pros: ['Cleaner attribution', 'Lower wasted impressions'],
              tradeoffs: ['Limited viral ceiling'],
            },
          ],
        });
        suggestedFollowUps = [
          'Pick Option A (efficient awareness)',
          'Pick Option B (high-intent conversions)',
          'Explain why both cannot happen at once',
        ];
        break;
      }

      case 'unusual_creator_data': {
        content = 'I paused the allocation recommendation because the metrics you mentioned look like an anomaly. Here is how to audit it before signing the fee.';
        blocks.push({
          type: 'warning',
          severity: 'risk',
          title: 'Unusual creator metric pattern',
          detail: 'Sudden 5x view spikes paired with under 0.4% saves/comments or mismatched city demographics often indicate paid boosting, pod engagement, or a single viral outlier.',
        });
        blocks.push({
          type: 'numbered_plan',
          title: 'Creator verification checklist',
          steps: [
            { title: 'Ask for last 6 organic posts (screenshots)', detail: 'Exclude the single top viral video and check the median baseline.', timing: 'Before booking' },
            { title: 'Verify top 5 audience cities & age band', detail: 'Ensure at least 55% match your target college demographic.', timing: 'Before booking' },
            { title: 'Cap upfront payment at 40%', detail: 'Tie the remaining fee or a bonus band to minimum organic view delivery.', timing: 'Contract term' },
          ],
        });
        suggestedFollowUps = [
          'Replace the suspicious creator with safer options',
          'Calculate fee based on median views instead',
          'Show what a healthy benchmark looks like',
        ];
        break;
      }

      case 'correct_poor_result': {
        content = 'Preserving your original campaign context, low performance usually comes from one of three gaps: weak first-3-second hook, creator-audience mismatch, or posting outside student peak hours. Here is a practical correction plan.';
        blocks.push({
          type: 'numbered_plan',
          title: '3-step recovery plan',
          steps: [
            { title: 'Diagnose hook drop-off first', detail: 'If 3-second retention is below 42%, pause spend on boosting and reshoot just the opening scene.', timing: 'Today' },
            { title: 'Reallocate remaining budget', detail: 'Shift unspent fee from broad lifestyle creators to high-save tutorial niches.', timing: '48 hours' },
            { title: 'Switch objective metric temporarily', detail: 'Track cost-per-save and link CTR for 5 days before scaling reach again.', timing: 'Days 3–7' },
          ],
        });
        suggestedFollowUps = [
          'Compare old mix vs. corrected mix',
          'Cut budget to ₹6 lakh while we test',
          'Show the risk factors',
        ];
        break;
      }

      case 'explain_change': {
        const expl = await this.explainRecommendation(mergedContext, prevBudget);
        content = expl.explanation;
        blocks.push({
          type: 'change_triggers',
          title: 'What would change this recommendation?',
          items: expl.triggers,
        });
        blocks.push({
          type: 'assumptions',
          title: 'Assumptions held in memory',
          items: expl.assumptions,
        });
        blocks.push({
          type: 'evidence',
          title: 'Memory & reference sources',
          items: [
            ...relevantMemory.slice(0, 3).map((m, i) => ({
              id: `mem_ev_${i}`,
              label: m.label,
              detail: `Saved from ${m.source} (${m.updatedAt})`,
              sourceType: 'Conversation memory' as const,
            })),
            ...docRefs,
          ],
        });
        suggestedFollowUps = [
          'Cut the budget to ₹6 lakh',
          'Compare two options',
          'What if we focus on sales instead?',
        ];
        break;
      }

      case 'attachment_review': {
        const names = (input.attachments ?? []).map((a) => a.name).join(', ');
        content = `I attached and scanned ${names || 'your file'} in demo mode (ready for local RAG chunking in phase 2). I extracted the brief reference into your campaign memory and summarized key planning checks below.`;
        blocks.push({
          type: 'evidence',
          title: 'Attached references',
          items: (input.attachments ?? []).map((att, idx) => ({
            id: `att_ev_${idx}`,
            label: att.name,
            detail: `${att.kind.toUpperCase()} · ${att.sizeLabel} · Added to conversation context`,
            sourceType: 'Uploaded brief' as const,
          })),
        });
        blocks.push({
          type: 'assumptions',
          title: 'Things to verify from the brief',
          items: [
            'Confirm whether creator licensing/usage rights are included in the fee cap.',
            'Verify launch window so shipping completes before creators shoot.',
            'Double-check whether the brief prioritizes awareness views or tracked sales.',
          ],
        });
        suggestedFollowUps = [
          'Build a ₹10 lakh plan from this brief',
          'Compare two creator tiers',
          'Show risk factors in the brief',
        ];
        break;
      }

      case 'incomplete_request': {
        const needed = intent.missingFields
          .map((f) => (f === 'goal' ? 'main objective (awareness, engagement, or sales)' : f))
          .join(', ');
        content = `I can help structure this, but a couple of missing details would meaningfully change who I recommend. Before I build the allocation table, could you share your ${needed || 'budget and main goal'}?`;
        blocks.push({
          type: 'assumptions',
          title: 'Why I am asking first',
          items: [
            'Awareness vs. sales flips creator selection between broad reach and high-trust reviewers.',
            'Budget size determines whether a mixed creator tier or focused micro-test makes sense.',
          ],
        });
        suggestedFollowUps = [
          'Sunscreen for college students, ₹10 lakh, awareness',
          'Small budget test of ₹60,000 for Reels',
          'Compare options for a ₹6 lakh launch',
        ];
        break;
      }

      default: {
        content = `Got it — I’m keeping your current context (${mergedContext.product || 'active campaign'}, ${mergedContext.budget || 'budget pending'}). Tell me if you want to revise the budget, compare two creator mixes, review a risk, or test a specific scenario.`;
        if (relevantMemory.length > 0) {
          blocks.push({
            type: 'evidence',
            title: 'Active context memory used',
            items: relevantMemory.slice(0, 3).map((m, i) => ({
              id: `m_${i}`,
              label: m.label,
              detail: `Active ${m.category.replace('_', ' ')}`,
              sourceType: 'Conversation memory' as const,
            })),
          });
        }
        suggestedFollowUps = [
          'Cut the budget to ₹6 lakh',
          'Compare two options',
          'What would change this recommendation?',
        ];
      }
    }

    return {
      content,
      blocks,
      suggestedFollowUps,
      extraction,
      scenarioTag: intent.scenario,
    };
  }

  async streamResponse(
    input: AiWorkspaceInput,
    allFiles: AttachmentItem[],
    callbacks: {
      onChunk: (partialText: string) => void;
      signal?: AbortSignal;
    }
  ) {
    if (input.forceError) {
      await new Promise((r) => setTimeout(r, 650));
      throw new Error('Demo service simulated a network interruption. Your message and context were preserved.');
    }

    const result = await this.generateResponse(input, allFiles);
    const words = result.content.split(' ');
    let accumulated = '';

    for (let i = 0; i < words.length; i++) {
      if (callbacks.signal?.aborted) {
        return {
          ...result,
          content: accumulated.trim() || result.content.slice(0, 40) + '…',
          aborted: true,
        };
      }
      accumulated += (i === 0 ? '' : ' ') + words[i];
      callbacks.onChunk(accumulated);
      await new Promise((r) => setTimeout(r, 26));
    }

    return {
      ...result,
      aborted: false,
    };
  }

  async saveConversationMemory(conversationId: string, items: MemoryItem[]): Promise<MemoryItem[]> {
    try {
      localStorage.setItem(`${MEMORY_STORAGE_PREFIX}${conversationId}`, JSON.stringify(items));
    } catch {
      // Ignore quota errors in restricted sandboxes
    }
    return items;
  }

  async updateConversationMemory(conversationId: string, itemId: string, newLabel: string): Promise<void> {
    try {
      const raw = localStorage.getItem(`${MEMORY_STORAGE_PREFIX}${conversationId}`);
      if (!raw) return;
      const items = JSON.parse(raw) as MemoryItem[];
      const next = items.map((item) =>
        item.id === itemId ? { ...item, label: newLabel, updatedAt: nowTimeLabel() } : item
      );
      localStorage.setItem(`${MEMORY_STORAGE_PREFIX}${conversationId}`, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
}

export const aiService: IAiWorkspaceService = new MockAiWorkspaceService();
