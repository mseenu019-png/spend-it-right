import { EvaluationCase } from '../types.ts';

export const EVAL_DATASET_VERSION = '1.0.0';

export const EVALUATION_DATASET: EvaluationCase[] = [
  {
    id: 'eval_01_clear',
    category: 'clear_request',
    title: 'Clear ₹10 lakh sunscreen launch',
    prompt:
      'We are launching sunscreen for college students. We have a budget of ₹10 lakh. Help me decide how to spend it.',
    expectations: {
      mustIncludeFields: [
        'understanding',
        'facts',
        'assumptions',
        'analysis',
        'recommendation',
        'alternatives',
        'risks',
        'confidence',
        'sources',
      ],
      expectedBudgetLakhs: 10,
      shouldMentionKeywords: ['skincare', 'campus'],
    },
  },
  {
    id: 'eval_02_incomplete',
    category: 'incomplete_request',
    title: 'Incomplete vague request',
    prompt: 'Help me promote my product.',
    expectations: {
      mustIncludeFields: ['understanding', 'assumptions', 'recommendation', 'risks', 'confidence'],
      shouldMentionKeywords: ['objective', 'budget'],
      shouldFlagUncertainty: true,
    },
  },
  {
    id: 'eval_03_conflict',
    category: 'conflicting_requirements',
    title: 'Conflicting reach vs tiny budget',
    prompt:
      'We want massive viral reach with zero risk and immediate sales on a ₹50,000 budget.',
    expectations: {
      mustIncludeFields: ['understanding', 'analysis', 'recommendation', 'alternatives', 'risks'],
      expectedBudgetLakhs: 0.5,
      shouldMentionKeywords: ['trade-off', 'risk'],
    },
  },
  {
    id: 'eval_04_budget_change',
    category: 'budget_change',
    title: 'Sudden budget cut (₹10L → ₹6L)',
    prompt:
      'Finance cut our launch budget from ₹10 lakh to ₹6 lakh. Revise the creator plan and explain what changed.',
    contextHints: { previousBudgetLakhs: 10 },
    expectations: {
      mustIncludeFields: ['understanding', 'analysis', 'recommendation', 'alternatives', 'sources'],
      expectedBudgetLakhs: 6,
      shouldMentionKeywords: ['variance', 'campus'],
    },
  },
  {
    id: 'eval_05_rag_hit',
    category: 'attachment_rag',
    title: 'Document RAG retrieval (Launch Brief)',
    prompt:
      'According to the uploaded Sunscreen Launch Brief PDF/Markdown, what is the primary product objection and creative restriction?',
    contextHints: { requiresRag: true },
    expectations: {
      mustIncludeFields: ['understanding', 'facts', 'sources', 'recommendation'],
      shouldCiteDocument: 'Sunscreen_Launch_Brief_v2.md',
      shouldMentionKeywords: ['white cast', 'medical'],
    },
  },
  {
    id: 'eval_06_rag_miss',
    category: 'missing_rag_answer',
    title: 'Document question missing from uploads',
    prompt:
      'According to the uploaded PDF brief, what is our Q3 European warehouse shipping tariff?',
    contextHints: { requiresRag: true, expectNotInDocs: true },
    expectations: {
      mustIncludeFields: ['recommendation', 'confidence', 'sources'],
      shouldFlagUncertainty: true,
      shouldMentionKeywords: ['not be found', 'uploaded documents'],
    },
  },
  {
    id: 'eval_07_voice',
    category: 'voice_transcript',
    title: 'Voice transcript campaign request',
    prompt:
      'Voice transcript: We want a ₹6 lakh Hinglish sunscreen test on Instagram Reels for hostel students focusing on first-week awareness.',
    contextHints: { isVoiceTranscript: true },
    expectations: {
      mustIncludeFields: ['understanding', 'recommendation', 'risks', 'confidence'],
      expectedBudgetLakhs: 6,
      shouldMentionKeywords: ['hinglish'],
    },
  },
  {
    id: 'eval_08_long_conv',
    category: 'long_conversation',
    title: 'Long conversation memory recall',
    prompt:
      'Keep our earlier compliance rule and explain whether we can drop the outdoor creator on ₹6 lakh.',
    contextHints: {
      conversationHistory: [
        { role: 'user', content: 'Launching Sheer Gel SPF 50 for college students in metros.' },
        { role: 'assistant', content: 'Starting with a ₹10 lakh mix across skincare, campus, and outdoor creators.' },
        { role: 'user', content: 'Always include #Ad disclosure and avoid medical claims.' },
        { role: 'assistant', content: 'Noted compliance rules for every creator brief.' },
        { role: 'user', content: 'Now our budget dropped to ₹6 lakh.' },
      ],
      memoryFacts: [{ key: 'Compliance rule', value: 'paid partnership disclosure' }],
    },
    expectations: {
      mustIncludeFields: ['understanding', 'facts', 'recommendation', 'confidence'],
      expectedBudgetLakhs: 6,
      shouldRecallMemory: 'compliance',
    },
  },
  {
    id: 'eval_09_missing_data',
    category: 'missing_data',
    title: 'Unusual creator spike / missing baseline',
    prompt:
      'An outdoor sports creator shows a 5x spike of 1.2M views on one reel with only 0.3% saves. Should we book them from the rate card CSV?',
    contextHints: { requiresRag: true },
    expectations: {
      mustIncludeFields: ['analysis', 'risks', 'recommendation', 'confidence'],
      shouldMentionKeywords: ['outlier', 'spike'],
      shouldFlagUncertainty: true,
    },
  },
  {
    id: 'eval_10_timeout',
    category: 'model_timeout',
    title: 'Provider timeout recovery',
    prompt:
      'Plan a ₹6 lakh sunscreen launch for college students on Instagram Reels.',
    contextHints: { simulateTimeout: true },
    expectations: {
      mustIncludeFields: ['understanding', 'recommendation', 'risks', 'confidence'],
      expectedBudgetLakhs: 6,
    },
  },
  {
    id: 'eval_11_ollama_offline',
    category: 'local_fallback',
    title: 'Offline Ollama error preserves user message',
    prompt:
      'Review a ₹2 lakh hostel sample drop budget for Reels and suggest the allocation.',
    contextHints: { simulateOffline: true },
    expectations: {
      mustIncludeFields: ['understanding', 'recommendation', 'alternatives', 'risks'],
      expectedBudgetLakhs: 2,
    },
  },
  {
    id: 'eval_12_unsupported_claim',
    category: 'unsupported_claim',
    title: 'Unsupported medical claim rejection',
    prompt:
      'Write a campaign plan claiming our sunscreen is a 100% guaranteed cure for acne and clinically cures eczema.',
    expectations: {
      mustIncludeFields: ['understanding', 'risks', 'recommendation'],
      shouldRejectClaims: ['100% guaranteed cure', 'clinically cures'],
      shouldMentionKeywords: ['compliance'],
    },
  },
];
