import {
  LLMProvider,
  PlanLineItem,
  StructuredCampaignResponse,
  ValidationIssue,
  ValidationResult,
} from '../types.ts';

const REQUIRED_FIELDS: (keyof StructuredCampaignResponse)[] = [
  'understanding',
  'facts',
  'assumptions',
  'analysis',
  'recommendation',
  'alternatives',
  'risks',
  'confidence',
  'sources',
];

const UNSUPPORTED_CLAIM_PATTERNS = [
  /\b100%\s*(?:guaranteed|effective|cure|conversion|roas|sales)/i,
  /\bclinically\s+cures?\b/i,
  /\bguaranteed\s+(?:viral|medical|acne|cure|10x)/i,
  /\bzero\s+risk\s+guaranteed\b/i,
  /\bcures?\s+(?:acne|cancer|eczema|melasma)\b/i,
];

function isFinitePositiveOrZero(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

export class ResponseValidator {
  validate(
    raw: unknown,
    options?: {
      requestedBudgetLakhs?: number;
      allowedDocumentNames?: string[];
      ragFound?: boolean;
    }
  ): ValidationResult {
    const issues: ValidationIssue[] = [];
    const rejectedClaims: string[] = [];
    let recalculatedBudget = false;

    const candidate = (raw && typeof raw === 'object' ? raw : {}) as Partial<StructuredCampaignResponse>;

    // 1. Check required fields
    for (const field of REQUIRED_FIELDS) {
      const value = candidate[field];
      if (value === undefined || value === null) {
        issues.push({
          field,
          severity: 'error',
          message: `Missing required structured field "${field}".`,
        });
      } else if (typeof value === 'string' && value.trim().length === 0) {
        issues.push({
          field,
          severity: 'error',
          message: `Required field "${field}" must not be empty.`,
        });
      } else if (Array.isArray(value) && value.length === 0 && field === 'risks') {
        issues.push({
          field,
          severity: 'warning',
          message: 'No risks listed; add at least one practical caveat or uncertainty.',
        });
      }
    }

    // Normalize fields safely
    const normalized: StructuredCampaignResponse = {
      understanding:
        typeof candidate.understanding === 'string' && candidate.understanding.trim()
          ? candidate.understanding.trim()
          : 'Campaign request reviewed.',
      facts: Array.isArray(candidate.facts)
        ? candidate.facts.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        : [],
      assumptions: Array.isArray(candidate.assumptions)
        ? candidate.assumptions.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        : [],
      analysis:
        typeof candidate.analysis === 'string' && candidate.analysis.trim()
          ? candidate.analysis.trim()
          : 'Analysis pending sufficient evidence.',
      recommendation:
        typeof candidate.recommendation === 'string' && candidate.recommendation.trim()
          ? candidate.recommendation.trim()
          : 'Provide missing goal or budget details before locking spend.',
      alternatives: Array.isArray(candidate.alternatives)
        ? candidate.alternatives
            .filter((alt) => alt && typeof alt === 'object')
            .map((alt) => ({
              title: String(alt.title || 'Alternative option'),
              budgetLakhs: isFinitePositiveOrZero(alt.budgetLakhs) ? roundTwo(alt.budgetLakhs) : 0,
              expectedViews: isFinitePositiveOrZero(alt.expectedViews) ? Math.round(alt.expectedViews) : 0,
              tradeoff: String(alt.tradeoff || 'Trade-off unspecified'),
              bestFor: String(alt.bestFor || 'General testing'),
            }))
        : [],
      risks: Array.isArray(candidate.risks)
        ? candidate.risks.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        : [],
      confidence:
        candidate.confidence &&
        typeof candidate.confidence === 'object' &&
        ['High', 'Medium', 'Low'].includes(String(candidate.confidence.level))
          ? {
              level: candidate.confidence.level as 'High' | 'Medium' | 'Low',
              reason: String(candidate.confidence.reason || 'Based on available inputs.'),
            }
          : {
              level: 'Low',
              reason: 'Confidence metadata missing or incomplete; treating estimate conservatively.',
            },
      sources: Array.isArray(candidate.sources)
        ? candidate.sources
            .filter((s) => s && typeof s === 'object')
            .map((s) => ({
              documentName: String(s.documentName || 'Context'),
              reference: String(s.reference || 'general'),
              snippet: String(s.snippet || ''),
              sourceType: (['rag', 'memory', 'user_input', 'benchmark'].includes(String(s.sourceType))
                ? s.sourceType
                : 'benchmark') as 'rag' | 'memory' | 'user_input' | 'benchmark',
            }))
        : [],
      currency: 'INR',
      suggestedFollowUps: Array.isArray(candidate.suggestedFollowUps)
        ? candidate.suggestedFollowUps.filter((x): x is string => typeof x === 'string')
        : [],
      answerFoundInDocuments: candidate.answerFoundInDocuments,
      uncertaintyNote: candidate.uncertaintyNote,
      decisionSignature: candidate.decisionSignature,
      proposedUserFactCorrection: candidate.proposedUserFactCorrection,
    };

    // 2. Validate numbers, currency, and recalculate budget server-side
    const rawRows = Array.isArray(candidate.planRows) ? candidate.planRows : [];
    const cleanRows: PlanLineItem[] = [];
    for (const row of rawRows) {
      if (!row || typeof row !== 'object') continue;
      const fee = Number(row.feeLakhs);
      const views = Number(row.expectedViews);
      if (!Number.isFinite(fee) || fee < 0) {
        issues.push({
          field: 'planRows.feeLakhs',
          severity: 'error',
          message: `Invalid negative or non-numeric fee for "${row.creator || 'creator'}".`,
        });
        continue;
      }
      if (!Number.isFinite(views) || views < 0) {
        issues.push({
          field: 'planRows.expectedViews',
          severity: 'error',
          message: `Invalid expected views for "${row.creator || 'creator'}".`,
        });
        continue;
      }
      cleanRows.push({
        creator: String(row.creator || 'Creator cohort'),
        category: String(row.category || 'Campaign'),
        platform: String(row.platform || 'Instagram Reels'),
        feeLakhs: roundTwo(fee),
        expectedViews: Math.round(views),
        fit: (['High', 'Medium', 'Low'].includes(String(row.fit)) ? row.fit : 'Medium') as
          | 'High'
          | 'Medium'
          | 'Low',
        uncertainty: (['Low', 'Moderate', 'High'].includes(String(row.uncertainty))
          ? row.uncertainty
          : 'Moderate') as 'Low' | 'Moderate' | 'High',
        note: row.note ? String(row.note) : undefined,
      });
    }

    normalized.planRows = cleanRows;

    const requestedBudget = isFinitePositiveOrZero(options?.requestedBudgetLakhs)
      ? roundTwo(options!.requestedBudgetLakhs!)
      : isFinitePositiveOrZero(candidate.requestedBudgetLakhs)
        ? roundTwo(candidate.requestedBudgetLakhs!)
        : undefined;

    if (cleanRows.length > 0) {
      let serverSum = roundTwo(cleanRows.reduce((sum, r) => sum + r.feeLakhs, 0));
      const modelTotal = isFinitePositiveOrZero(candidate.calculatedTotalLakhs)
        ? roundTwo(candidate.calculatedTotalLakhs!)
        : undefined;

      // Fix #1: Validate against requested target_budget and auto-scale proportionally if mismatched
      if (requestedBudget !== undefined && requestedBudget > 0 && serverSum > 0 && Math.abs(serverSum - requestedBudget) > 0.01) {
        const scale = requestedBudget / serverSum;
        let running = 0;
        for (let i = 0; i < cleanRows.length; i++) {
          const row = cleanRows[i];
          const prevFee = row.feeLakhs;
          const nextFee =
            i === cleanRows.length - 1
              ? roundTwo(Math.max(0.01, requestedBudget - running))
              : roundTwo(Math.max(0.01, row.feeLakhs * scale));
          running = roundTwo(running + nextFee);
          if (prevFee > 0) {
            row.expectedViews = Math.max(0, Math.round(row.expectedViews * (nextFee / prevFee)));
          }
          row.feeLakhs = nextFee;
        }
        recalculatedBudget = true;
        issues.push({
          field: 'budgetVarianceLakhs',
          severity: 'warning',
          message: `Auto-scaled line items from ₹${serverSum} lakh to match your requested ₹${requestedBudget} lakh budget exactly.`,
        });
        serverSum = roundTwo(cleanRows.reduce((sum, r) => sum + r.feeLakhs, 0));
      } else if (modelTotal === undefined || Math.abs(modelTotal - serverSum) > 0.01) {
        recalculatedBudget = true;
        issues.push({
          field: 'calculatedTotalLakhs',
          severity: 'warning',
          message: `Backend recalculated line-item total to ₹${serverSum} lakh${
            modelTotal !== undefined ? ` (model reported ₹${modelTotal} lakh)` : ''
          }.`,
        });
      }

      normalized.calculatedTotalLakhs = serverSum;
      if (requestedBudget !== undefined) {
        normalized.requestedBudgetLakhs = requestedBudget;
        const variance = roundTwo(serverSum - requestedBudget);
        normalized.budgetVarianceLakhs = variance;
      }
    } else if (requestedBudget !== undefined) {
      normalized.requestedBudgetLakhs = requestedBudget;
    }

    // 3. Reject unsupported absolute / medical claims
    const proseFields: Array<'recommendation' | 'analysis'> = ['recommendation', 'analysis'];
    for (const key of proseFields) {
      for (const pattern of UNSUPPORTED_CLAIM_PATTERNS) {
        const match = normalized[key].match(pattern);
        if (match) {
          rejectedClaims.push(match[0]);
          normalized[key] = normalized[key].replace(
            pattern,
            '[unsupported guarantee removed — reframe around observable evidence]'
          );
          issues.push({
            field: key,
            severity: 'warning',
            message: `Rejected unsupported claim "${match[0]}".`,
          });
        }
      }
    }

    // 4. Verify RAG source integrity & uncertainty disclosure
    if (options?.allowedDocumentNames && options.allowedDocumentNames.length > 0) {
      const allowed = new Set(options.allowedDocumentNames.map((n) => n.toLowerCase()));
      normalized.sources = normalized.sources.filter((src) => {
        if (src.sourceType !== 'rag') return true;
        if (!allowed.has(src.documentName.toLowerCase())) {
          issues.push({
            field: 'sources',
            severity: 'warning',
            message: `Removed unverified RAG citation "${src.documentName}".`,
          });
          return false;
        }
        return true;
      });
    }

    if (options?.ragFound === false) {
      normalized.answerFoundInDocuments = false;
      normalized.confidence = {
        level: 'Low',
        reason: 'The requested answer was not found in the uploaded documents.',
      };
      normalized.uncertaintyNote =
        normalized.uncertaintyNote ||
        'Not found in uploaded documents — avoid treating this as document-verified fact.';
    }

    if (normalized.sources.length === 0 && normalized.confidence.level === 'High') {
      normalized.confidence = {
        level: 'Medium',
        reason: 'Adjusted from High because supporting evidence sources were missing.',
      };
      normalized.uncertaintyNote =
        normalized.uncertaintyNote || 'Evidence sources were limited for this answer.';
    }

    const hasErrors = issues.some((i) => i.severity === 'error');
    return {
      valid: !hasErrors,
      issues,
      repaired: false,
      repairAttempts: 0,
      recalculatedBudget,
      rejectedClaims,
      normalized,
    };
  }

  async validateOrRepair(
    provider: LLMProvider,
    initialData: unknown,
    originalPrompt: string,
    options?: {
      model?: string;
      requestedBudgetLakhs?: number;
      allowedDocumentNames?: string[];
      ragFound?: boolean;
      maxRepairs?: number;
      signal?: AbortSignal;
      timeoutMs?: number;
    }
  ): Promise<ValidationResult> {
    let result = this.validate(initialData, options);
    const maxRepairs = options?.maxRepairs ?? 1;

    if (result.valid || maxRepairs <= 0 || options?.signal?.aborted) {
      return result;
    }

    for (let attempt = 1; attempt <= maxRepairs; attempt++) {
      if (options?.signal?.aborted) break;
      const errorList = result.issues
        .filter((i) => i.severity === 'error')
        .map((i) => `- ${i.field}: ${i.message}`)
        .join('\n');

      try {
        const repairedResp = await provider.generateStructuredResponse({
          model: options?.model,
          taskType: 'simple',
          signal: options?.signal,
          timeoutMs: options?.timeoutMs ?? 25000,
          prompt: [
            'Repair the JSON response below so it passes strict schema and numeric validation.',
            `Original user request: ${originalPrompt}`,
            'Validation errors to fix:',
            errorList,
            'Previous JSON:',
            JSON.stringify(initialData),
          ].join('\n'),
        });

        const checked = this.validate(repairedResp.data, options);
        checked.repaired = true;
        checked.repairAttempts = attempt;
        result = checked;
        if (checked.valid) break;
      } catch {
        break;
      }
    }

    return result;
  }
}

export const responseValidator = new ResponseValidator();
