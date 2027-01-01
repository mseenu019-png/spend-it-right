import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, Play, XCircle } from 'lucide-react';
import {
  BackendEvaluationReport,
  fetchEvaluationReports,
  fetchSystemStatus,
  runEvaluationSuite,
} from '../services/backendClient';

interface EvaluationReportViewProps {
  onBack: () => void;
  onNotify: (msg: string) => void;
}

export function EvaluationReportView({ onBack, onNotify }: EvaluationReportViewProps) {
  const [reports, setReports] = useState<BackendEvaluationReport[]>([]);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [expandedModel, setExpandedModel] = useState<string | null>(null);
  const [modelsInput, setModelsInput] = useState('');

  useEffect(() => {
    void (async () => {
      const [list, status] = await Promise.all([
        fetchEvaluationReports(),
        fetchSystemStatus(),
      ]);
      setReports(list);
      if (list[0]) {
        setActiveReportId(list[0].id);
        setExpandedModel(list[0].summaries[0]?.modelKey ?? null);
      }
      if (status) {
        setModelsInput(
          status.ollama.availableModels.length > 0
            ? status.ollama.availableModels.slice(0, 2).join(', ')
            : status.ollama.defaultModel
        );
      }
    })();
  }, []);

  const handleRun = async () => {
    setIsRunning(true);
    try {
      const models = modelsInput
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
      const report = await runEvaluationSuite(models);
      setReports((prev) => [report, ...prev]);
      setActiveReportId(report.id);
      setExpandedModel(report.summaries[0]?.modelKey ?? null);
      onNotify(`Evaluation complete — saved to ${report.savedFilePath}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setIsRunning(false);
    }
  };

  const activeReport = reports.find((r) => r.id === activeReportId) ?? reports[0] ?? null;

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-[#1E2B42] bg-[#0D1422]">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#1A263C] px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#22314C] bg-[#131C2E] text-[#A6B4CC] hover:text-white"
            aria-label="Back to settings"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-display text-[18px] font-semibold tracking-tight text-white">
              Local model evaluations
            </h1>
            <p className="mt-0.5 truncate text-[12px] text-[#8495B2]">
              Dataset v1.0.0 · 12 campaign, RAG, memory, timeout & offline error cases
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={modelsInput}
            onChange={(e) => setModelsInput(e.target.value)}
            placeholder="gemma4:e2b, llama3.2"
            aria-label="Ollama models to evaluate (comma-separated)"
            className="h-9 w-48 rounded-lg border border-[#243655] bg-[#0F1727] px-3 font-mono text-[12px] text-white"
          />
          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning}
            className="sir-gradient-bg sir-gradient-bg-hover inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-4 text-[12.5px] font-semibold text-[#08101E] disabled:opacity-60 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{isRunning ? 'Running suite…' : 'Run evaluation'}</span>
          </button>
        </div>
      </header>

      <div className="sir-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-[980px] space-y-6">
          {!activeReport ? (
            <div className="rounded-2xl border border-dashed border-[#24344F] bg-[#111A2B] px-6 py-14 text-center">
              <h2 className="font-display text-[16px] font-semibold text-white">
                No evaluation reports yet
              </h2>
              <p className="mt-1.5 text-[13px] text-[#8495B2]">
                Run the 12-case test suite against one or more installed Ollama models and save a JSON report under <span className="font-mono text-[#CBD6E8]">data/eval_results/</span>.
              </p>
              <button
                type="button"
                onClick={handleRun}
                disabled={isRunning}
                className="sir-gradient-bg sir-gradient-bg-hover mt-5 inline-flex h-10 items-center gap-2 rounded-xl px-5 text-[13px] font-semibold text-[#08101E]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{isRunning ? 'Running…' : 'Run first evaluation'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Report selector & metadata */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-[12.5px] text-[#95A6C2] tabular-nums">
                  Dataset v{activeReport.datasetVersion} · Run {new Date(activeReport.runAt).toLocaleString()}
                  {activeReport.savedFilePath && (
                    <> · Saved at <span className="font-mono text-[#CBD6E8]">{activeReport.savedFilePath}</span></>
                  )}
                </div>

                {reports.length > 1 && (
                  <select
                    value={activeReport.id}
                    onChange={(e) => setActiveReportId(e.target.value)}
                    className="h-9 rounded-lg border border-[#24344F] bg-[#131C2E] px-3 text-[12px] text-[#EDF2FA]"
                  >
                    {reports.map((r) => (
                      <option key={r.id} value={r.id}>
                        {new Date(r.runAt).toLocaleString()} ({r.modelsCompared.length} models)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Comparison matrix */}
              <div className="overflow-hidden rounded-2xl border border-[#22314C] bg-[#121B2E]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#1D2A43] text-[11px] font-medium tracking-[0.04em] text-[#7A8CA8]">
                        <th className="px-4 py-3 font-medium">Model</th>
                        <th className="px-2 py-3 text-right font-medium">Passed</th>
                        <th className="px-2 py-3 text-right font-medium">Correct</th>
                        <th className="px-2 py-3 text-right font-medium">Complete</th>
                        <th className="px-2 py-3 text-right font-medium">Memory</th>
                        <th className="px-2 py-3 text-right font-medium">RAG</th>
                        <th className="px-2 py-3 text-right font-medium">Calc</th>
                        <th className="px-2 py-3 text-right font-medium">Recovery</th>
                        <th className="px-2 py-3 text-right font-medium">Latency</th>
                        <th className="px-4 py-3 text-right font-medium">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A263C] text-[13px] tabular-nums">
                      {activeReport.summaries.map((sum) => (
                        <tr key={sum.modelKey} className="hover:bg-[#162138]">
                          <td className="px-4 py-3 font-medium text-white">
                            {sum.modelKey}
                          </td>
                          <td className="px-2 py-3 text-right font-mono text-[#5EEAD4]">
                            {sum.passedCount}/{sum.casesRun}
                          </td>
                          <td className="px-2 py-3 text-right font-mono">{sum.avgScores.correctness}%</td>
                          <td className="px-2 py-3 text-right font-mono">{sum.avgScores.completeness}%</td>
                          <td className="px-2 py-3 text-right font-mono">{sum.avgScores.memoryUse}%</td>
                          <td className="px-2 py-3 text-right font-mono">{sum.avgScores.retrievalAccuracy}%</td>
                          <td className="px-2 py-3 text-right font-mono">{sum.avgScores.calculationAccuracy}%</td>
                          <td className="px-2 py-3 text-right font-mono">{sum.avgScores.failureRecovery}%</td>
                          <td className="px-2 py-3 text-right font-mono text-[#A6B4CC]">
                            {sum.avgResponseTimeMs}ms
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[#A6B4CC]">
                            ${sum.totalEstimatedCostUsd.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Per-case breakdown */}
              <div className="space-y-3">
                {activeReport.summaries.map((sum) => {
                  const open = expandedModel === sum.modelKey;
                  return (
                    <div
                      key={sum.modelKey}
                      className="overflow-hidden rounded-2xl border border-[#22314C] bg-[#121B2E]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedModel(open ? null : sum.modelKey)}
                        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#17233B]"
                      >
                        <div>
                          <p className="text-[14px] font-semibold text-white">{sum.modelKey}</p>
                          <p className="text-[12px] text-[#8495B2] tabular-nums">
                            Overall {sum.avgScores.overall}% · {sum.passedCount} passed · avg {sum.avgResponseTimeMs}ms
                          </p>
                        </div>
                        {open ? (
                          <ChevronUp className="h-4 w-4 text-[#8FA0BC]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#8FA0BC]" />
                        )}
                      </button>

                      {open && (
                        <div className="divide-y divide-[#1A263C] border-t border-[#1D2A43]">
                          {sum.results.map((r) => (
                            <div key={r.caseId} className="flex items-start justify-between gap-3 px-5 py-3 text-[12.5px]">
                              <div className="flex min-w-0 items-start gap-2.5">
                                {r.passed ? (
                                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5EEAD4]" />
                                ) : (
                                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FB7185]" />
                                )}
                                <div className="min-w-0">
                                  <p className="font-medium text-[#EDF2FA]">
                                    {r.title}{' '}
                                    <span className="font-normal text-[#7D8FAA]">· {r.category.replace(/_/g, ' ')}</span>
                                  </p>
                                  {r.notes.length > 0 && (
                                    <p className="mt-0.5 text-[11.5px] text-[#8FA0BC]">
                                      {r.notes.join(' · ')}
                                    </p>
                                  )}
                                  {r.fallbackStatus !== 'none' && (
                                    <p className="mt-0.5 text-[11px] text-[#FBBF24]">
                                      Fallback: {r.fallbackStatus}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="shrink-0 text-right font-mono text-[12px] text-[#DCE4F2] tabular-nums">
                                {r.scores.overall}% · {r.responseTimeMs}ms
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
