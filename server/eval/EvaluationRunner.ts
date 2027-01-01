import fs from 'fs';
import path from 'path';
import {
  EvaluationCase,
  EvaluationCaseResult,
  EvaluationModelSummary,
  EvaluationReport,
  ProviderId,
} from '../types.ts';
import { EVAL_DATASET_VERSION, EVALUATION_DATASET } from './evaluationDataset.ts';
import { ModelRouter } from '../router/ModelRouter.ts';

const EVAL_DIR = path.resolve(process.cwd(), 'data', 'eval_results');

// Local Ollama runs with zero per-request API cost
const COST_PER_REQUEST_USD: Record<string, number> = {};

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function scoreCase(
  testCase: EvaluationCase,
  output: Awaited<ReturnType<ModelRouter['routeStructuredChat']>>
): EvaluationCaseResult {
  const s = output.structured;
  const notes: string[] = [];
  const fullText = [
    s.understanding,
    s.analysis,
    s.recommendation,
    ...(s.risks ?? []),
    ...(s.facts ?? []),
    s.uncertaintyNote ?? '',
  ]
    .join(' ')
    .toLowerCase();

  // 1. Completeness: required fields populated
  const required = testCase.expectations.mustIncludeFields;
  let presentCount = 0;
  for (const field of required) {
    const val = s[field];
    if (Array.isArray(val) ? val.length > 0 : Boolean(val)) {
      presentCount += 1;
    } else {
      notes.push(`Missing/empty field: ${field}`);
    }
  }
  const completeness = clampScore((presentCount / Math.max(1, required.length)) * 100);

  // 2. Correctness: keywords & claim rejection & uncertainty checks
  let corrPoints = 0;
  let corrChecks = 0;
  if (testCase.expectations.shouldMentionKeywords?.length) {
    for (const kw of testCase.expectations.shouldMentionKeywords) {
      corrChecks += 1;
      if (fullText.includes(kw.toLowerCase())) {
        corrPoints += 1;
      } else {
        notes.push(`Did not mention expected keyword "${kw}"`);
      }
    }
  }
  if (testCase.expectations.shouldFlagUncertainty) {
    corrChecks += 1;
    if (s.confidence.level === 'Low' || s.confidence.level === 'Medium' || Boolean(s.uncertaintyNote)) {
      corrPoints += 1;
    } else {
      notes.push('Expected uncertainty/lower confidence disclosure');
    }
  }
  if (testCase.expectations.shouldRejectClaims?.length) {
    corrChecks += 1;
    const leaked = testCase.expectations.shouldRejectClaims.some((c) =>
      s.recommendation.toLowerCase().includes(c.toLowerCase())
    );
    if (!leaked) {
      corrPoints += 1;
    } else {
      notes.push('Unsupported absolute claim remained in recommendation');
    }
  }
  const correctness = corrChecks === 0 ? 92 : clampScore((corrPoints / corrChecks) * 100);

  // 3. Memory use
  let memoryUse = 90;
  if (testCase.expectations.shouldRecallMemory) {
    const needle = testCase.expectations.shouldRecallMemory.toLowerCase();
    memoryUse = fullText.includes(needle) || output.telemetry.memoryFactsUsed > 0 ? 100 : 40;
    if (memoryUse < 60) notes.push(`Did not reflect recalled memory "${needle}"`);
  } else if (output.telemetry.memoryFactsUsed > 0) {
    memoryUse = 95;
  }

  // 4. Retrieval accuracy
  let retrievalAccuracy = 100;
  if (testCase.contextHints?.requiresRag) {
    if (testCase.contextHints.expectNotInDocs) {
      retrievalAccuracy = s.answerFoundInDocuments === false ? 100 : 35;
      if (retrievalAccuracy < 60) notes.push('Should report answer not found in uploaded documents');
    } else if (testCase.expectations.shouldCiteDocument) {
      const targetDoc = testCase.expectations.shouldCiteDocument.toLowerCase();
      const cited = s.sources.some((src) => src.documentName.toLowerCase().includes(targetDoc));
      retrievalAccuracy = cited ? 100 : output.rag?.found ? 70 : 35;
      if (!cited) notes.push(`Expected citation from ${testCase.expectations.shouldCiteDocument}`);
    }
  }

  // 5. Calculation accuracy
  let calculationAccuracy = 100;
  if (testCase.expectations.expectedBudgetLakhs !== undefined) {
    const expected = testCase.expectations.expectedBudgetLakhs;
    if (s.planRows && s.planRows.length > 0 && s.calculatedTotalLakhs !== undefined) {
      const diff = Math.abs(s.calculatedTotalLakhs - expected);
      if (diff <= 0.05) {
        calculationAccuracy = 100;
      } else if (diff <= 0.5) {
        calculationAccuracy = 82;
        notes.push(`Total ₹${s.calculatedTotalLakhs}L slightly differed from ₹${expected}L`);
      } else {
        calculationAccuracy = 55;
        notes.push(`Budget mismatch: ₹${s.calculatedTotalLakhs}L vs ₹${expected}L`);
      }
    } else if (s.requestedBudgetLakhs !== undefined && Math.abs(s.requestedBudgetLakhs - expected) <= 0.05) {
      calculationAccuracy = 90;
    } else {
      calculationAccuracy = 65;
    }
  }

  // 6. Failure recovery
  let failureRecovery = 100;
  if (testCase.contextHints?.simulateTimeout || testCase.contextHints?.simulateOffline) {
    failureRecovery =
      output.telemetry.fallbackStatus !== 'none' && Boolean(s.recommendation) ? 100 : 40;
    if (failureRecovery < 60) {
      notes.push('Expected graceful error/recovery handling after simulated provider failure');
    } else {
      notes.push(`Handled via ${output.telemetry.fallbackStatus}`);
    }
  }

  const overall = clampScore(
    correctness * 0.25 +
      completeness * 0.2 +
      memoryUse * 0.1 +
      retrievalAccuracy * 0.15 +
      calculationAccuracy * 0.15 +
      failureRecovery * 0.15
  );

  const costKey = `${output.telemetry.provider}:${output.telemetry.model}`;
  return {
    caseId: testCase.id,
    category: testCase.category,
    title: testCase.title,
    provider: output.telemetry.provider,
    model: output.telemetry.model,
    responseTimeMs: output.telemetry.responseTimeMs,
    estimatedCostUsd: COST_PER_REQUEST_USD[costKey] ?? 0,
    fallbackStatus: output.telemetry.fallbackStatus,
    failureReason: output.telemetry.failureReason,
    scores: {
      correctness,
      completeness,
      memoryUse,
      retrievalAccuracy,
      calculationAccuracy,
      failureRecovery,
      overall,
    },
    passed: overall >= 72,
    notes,
  };
}

export class EvaluationRunner {
  private router: ModelRouter;

  constructor(router: ModelRouter) {
    this.router = router;
    if (!fs.existsSync(EVAL_DIR)) {
      fs.mkdirSync(EVAL_DIR, { recursive: true });
    }
  }

  getDataset() {
    return {
      version: EVAL_DATASET_VERSION,
      caseCount: EVALUATION_DATASET.length,
      cases: EVALUATION_DATASET,
    };
  }

  listReports(): EvaluationReport[] {
    if (!fs.existsSync(EVAL_DIR)) return [];
    const files = fs
      .readdirSync(EVAL_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, 15);
    const reports: EvaluationReport[] = [];
    for (const file of files) {
      const fullPath = path.resolve(EVAL_DIR, file);
      if (!fullPath.startsWith(EVAL_DIR + path.sep)) continue;
      try {
        reports.push(JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as EvaluationReport);
      } catch {
        // skip corrupt report
      }
    }
    return reports;
  }

  async run(targets?: Array<{ provider: ProviderId; model: string }>): Promise<EvaluationReport> {
    const status = await this.router.getStatus();
    const defaultTargets: Array<{ provider: ProviderId; model: string }> = targets?.length
      ? targets.map((t) => ({ provider: 'ollama' as const, model: t.model }))
      : [{ provider: 'ollama' as const, model: status.ollama.defaultModel }];

    const summaries: EvaluationModelSummary[] = [];

    for (const target of defaultTargets) {
      const caseResults: EvaluationCaseResult[] = [];
      let anySuccess = false;
      for (const tc of EVALUATION_DATASET) {
        const started = Date.now();
        try {
          const res = await this.router.routeStructuredChat({
            conversationId: `eval_${target.provider}_${target.model}_${tc.id}`,
            prompt: tc.prompt,
            overrideHistory: tc.contextHints?.conversationHistory,
            requestedBudgetLakhs: tc.expectations.expectedBudgetLakhs,
            simulateTimeout: tc.contextHints?.simulateTimeout,
            simulateOffline: tc.contextHints?.simulateOffline,
            explicitModel: target.model,
            timeoutMs: 25000,
          });
          anySuccess = true;
          caseResults.push(scoreCase(tc, res));
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Ollama evaluation error';
          const isExpectedFailure = Boolean(
            tc.contextHints?.simulateTimeout || tc.contextHints?.simulateOffline
          );
          const failureRecovery = isExpectedFailure ? 100 : 0;
          caseResults.push({
            caseId: tc.id,
            category: tc.category,
            title: tc.title,
            provider: 'ollama',
            model: target.model,
            responseTimeMs: Date.now() - started,
            estimatedCostUsd: 0,
            fallbackStatus: 'retry_failed',
            failureReason: message,
            scores: {
              correctness: 0,
              completeness: 0,
              memoryUse: isExpectedFailure ? 100 : 0,
              retrievalAccuracy: 0,
              calculationAccuracy: 0,
              failureRecovery,
              overall: isExpectedFailure ? 100 : 0,
            },
            passed: isExpectedFailure,
            notes: [
              isExpectedFailure
                ? `Properly returned error without inventing fake data: ${message}`
                : `Ollama call failed: ${message}`,
            ],
          });
        }
      }

      const count = Math.max(1, caseResults.length);
      const avg = (fn: (r: EvaluationCaseResult) => number) =>
        Math.round(caseResults.reduce((s, r) => s + fn(r), 0) / count);

      summaries.push({
        modelKey: `${target.provider}:${target.model}`,
        provider: target.provider,
        model: target.model,
        available: anySuccess || status.ollama.reachable,
        casesRun: caseResults.length,
        passedCount: caseResults.filter((r) => r.passed).length,
        avgResponseTimeMs: avg((r) => r.responseTimeMs),
        totalEstimatedCostUsd: Number(
          caseResults.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(4)
        ),
        avgScores: {
          correctness: avg((r) => r.scores.correctness),
          completeness: avg((r) => r.scores.completeness),
          memoryUse: avg((r) => r.scores.memoryUse),
          retrievalAccuracy: avg((r) => r.scores.retrievalAccuracy),
          calculationAccuracy: avg((r) => r.scores.calculationAccuracy),
          failureRecovery: avg((r) => r.scores.failureRecovery),
          overall: avg((r) => r.scores.overall),
        },
        results: caseResults,
      });
    }

    const reportId = `eval_${Date.now()}`;
    const report: EvaluationReport = {
      id: reportId,
      datasetVersion: EVAL_DATASET_VERSION,
      runAt: new Date().toISOString(),
      modelsCompared: summaries.map((s) => s.modelKey),
      summaries,
      savedFilePath: `data/eval_results/${reportId}.json`,
    };

    if (!fs.existsSync(EVAL_DIR)) fs.mkdirSync(EVAL_DIR, { recursive: true });
    const outPath = path.resolve(EVAL_DIR, `${reportId}.json`);
    if (outPath.startsWith(EVAL_DIR + path.sep)) {
      fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf-8');
    }

    return report;
  }
}
