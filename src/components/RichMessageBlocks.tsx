import { AlertTriangle, ChevronRight, FileText, Info, ShieldAlert, Sparkles, Target, Zap } from 'lucide-react';
import { BudgetSegment, FitLevel, PlanCreatorRow, ResponseBlock } from '../types/workspace';

interface RichMessageBlocksProps {
  blocks: ResponseBlock[];
  onExplainPlan: () => void;
  onComparePlans: () => void;
  onEditPlan: (rows: PlanCreatorRow[], totalLabel: string) => void;
  onPickPrompt: (prompt: string) => void;
}

function fitColor(fit: FitLevel): string {
  if (fit === 'High') return 'text-[#5EEAD4]';
  if (fit === 'Medium') return 'text-[#FBBF24]';
  return 'text-[#FB7185]';
}

function segmentBarColor(tone: BudgetSegment['tone']): string {
  switch (tone) {
    case 'violet':
      return 'bg-[#9B87F5]';
    case 'blue':
      return 'bg-[#60A5FA]';
    case 'mint':
      return 'bg-[#5EEAD4]';
    case 'amber':
      return 'bg-[#FBBF24]';
  }
}

export function RichMessageBlocks({
  blocks,
  onExplainPlan,
  onComparePlans,
  onEditPlan,
  onPickPrompt,
}: RichMessageBlocksProps) {
  return (
    <div className="mt-4 space-y-4">
      {blocks.map((block, index) => {
        if (block.type === 'decision_charts') {
          const scoreColor =
            block.spendScore >= 75
              ? '#5EEAD4'
              : block.spendScore >= 55
                ? '#FBBF24'
                : '#FB7185';
          const verdictClasses =
            block.verdict === 'GO'
              ? 'border-[#1E5E55] bg-[#102B2B] text-[#5EEAD4]'
              : block.verdict === 'CAUTION'
                ? 'border-[#6A2B40] bg-[#2B141E] text-[#FDA4AF]'
                : 'border-[#5C491F] bg-[#261F10] text-[#FDE68A]';

          const radius = 34;
          const circumference = 2 * Math.PI * radius;
          const clampedScore = Math.max(0, Math.min(100, block.spendScore));
          const dashOffset = circumference * (1 - clampedScore / 100);
          const barColors = ['#9B87F5', '#60A5FA', '#5EEAD4', '#FBBF24', '#FB7185'];
          const maxViews = Math.max(1, ...block.chartRows.map((r) => r.expectedViews));

          return (
            <div
              key={index}
              className="overflow-hidden rounded-2xl border border-[#24385A] bg-gradient-to-br from-[#121D33] via-[#101829] to-[#0D1422] p-5"
            >
              {/* Top Signature Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1D2D48] pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#2C456E] bg-[#172642] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#7DD3FC]">
                      <Sparkles className="h-3 w-3 text-[#5EEAD4]" />
                      SIR Decision Signature
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] ${verdictClasses}`}
                    >
                      {block.verdict}
                    </span>
                    {block.totalBudgetLabel && (
                      <span className="font-mono text-[11.5px] text-[#95A6C2] tabular-nums">
                        {block.totalBudgetLabel} verified
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 font-display text-[18px] font-semibold tracking-tight text-white">
                    {block.campaignName}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#B6C5DC]">
                    {block.situation}
                  </p>
                </div>

                {/* SVG Spend Score Radial Gauge */}
                <div className="flex shrink-0 flex-col items-center">
                  <div className="relative flex h-[86px] w-[86px] items-center justify-center">
                    <svg className="h-[86px] w-[86px] -rotate-90" viewBox="0 0 86 86">
                      <circle
                        cx="43"
                        cy="43"
                        r={radius}
                        fill="none"
                        stroke="#1E2B42"
                        strokeWidth="7"
                      />
                      <circle
                        cx="43"
                        cy="43"
                        r={radius}
                        fill="none"
                        stroke={scoreColor}
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        style={{ transition: 'stroke-dashoffset 600ms ease-out' }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-[19px] font-bold leading-none text-white tabular-nums">
                        {clampedScore}
                      </span>
                      <span className="mt-0.5 text-[9.5px] uppercase tracking-[0.06em] text-[#7D8FAA]">
                        /100
                      </span>
                    </div>
                  </div>
                  <span className="mt-1 text-[10.5px] font-medium text-[#8FA0BC]">
                    Spend Score
                  </span>
                </div>
              </div>

              {/* Regret Risk & Day-3 Kill Switch */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#4D2A3A] bg-[#1E141D] px-3.5 py-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#FDA4AF]">
                    <Target className="h-3.5 w-3.5" />
                    Biggest Regret Risk
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#E2CBD4]">
                    {block.regretRisk}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1E4745] bg-[#0F2224] px-3.5 py-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#5EEAD4]">
                    <Zap className="h-3.5 w-3.5" />
                    Day-3 Kill Switch
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#C7E6E2]">
                    {block.killSwitch}
                  </p>
                </div>
              </div>

              {/* Visual Charts Grid */}
              {block.chartRows.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Chart 1: Allocation Share Horizontal Bar Chart */}
                  <div className="rounded-xl border border-[#1F2E47] bg-[#0D1525] p-3.5">
                    <div className="mb-3 flex items-baseline justify-between gap-2">
                      <h4 className="font-display text-[12.5px] font-semibold text-white">
                        Budget Split Chart
                      </h4>
                      <span className="text-[11px] text-[#7D8FAA]">Share of total</span>
                    </div>
                    <div className="space-y-2.5">
                      {block.chartRows.map((row, i) => {
                        const color = barColors[i % barColors.length];
                        return (
                          <div key={i}>
                            <div className="mb-1 flex items-center justify-between gap-2 text-[11.5px]">
                              <span className="truncate font-medium text-[#DCE4F2]">
                                {row.label}
                              </span>
                              <span className="shrink-0 font-mono text-[#9DB0CC] tabular-nums">
                                {row.feeLabel} · {row.sharePct}%
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#19253B]">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.max(4, row.sharePct)}%`,
                                  backgroundColor: color,
                                }}
                                title={`${row.label}: ${row.feeLabel} (${row.sharePct}%)`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Chart 2: Expected Reach & Efficiency Column Chart (SVG) */}
                  <div className="rounded-xl border border-[#1F2E47] bg-[#0D1525] p-3.5">
                    <div className="mb-3 flex items-baseline justify-between gap-2">
                      <h4 className="font-display text-[12.5px] font-semibold text-white">
                        Expected Reach Chart
                      </h4>
                      <span className="text-[11px] text-[#5EEAD4]">Est. views / channel</span>
                    </div>
                    <div className="flex h-[132px] items-end justify-around gap-2.5 pt-4">
                      {block.chartRows.map((row, i) => {
                        const pctHeight = Math.max(12, Math.round((row.expectedViews / maxViews) * 100));
                        const color = barColors[i % barColors.length];
                        return (
                          <div
                            key={i}
                            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                            title={`${row.label}: ${row.expectedViewsLabel} views (~${row.efficiencyPer10k.toLocaleString()} views / ₹10k)`}
                          >
                            <span className="mb-1 font-mono text-[10px] text-[#B8C5DA] tabular-nums">
                              {row.expectedViewsLabel}
                            </span>
                            <div
                              className="w-full max-w-[44px] rounded-t-md transition-all duration-500"
                              style={{
                                height: `${pctHeight * 0.72}%`,
                                backgroundColor: color,
                                opacity: 0.9,
                              }}
                            />
                            <span className="mt-1.5 w-full truncate text-center text-[10px] text-[#7D8FAA]">
                              {row.label.split(' ')[0]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2 border-t border-[#1A263C] pt-2 text-[10.5px] text-[#7D8FAA]">
                      Hover any bar for efficiency (views per ₹10k spent). Estimates are directional.
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        }

        if (block.type === 'text') {
          return (
            <p key={index} className="text-[14.5px] leading-relaxed text-[#DCE4F2]">
              {block.content}
            </p>
          );
        }

        if (block.type === 'plan_table') {
          return (
            <div key={index} className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-[#22314C] bg-[#121B2E]">
                <div className="border-b border-[#1D2A43] px-5 py-4">
                  <h3 className="font-display text-[15.5px] font-semibold tracking-tight text-white">
                    {block.title}
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-[#8FA0BC] tabular-nums">
                    {block.subtitle}
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#1B273E] text-[11px] font-medium tracking-[0.04em] text-[#7A8CA8]">
                        <th className="px-5 py-2.5 font-medium">Creator</th>
                        <th className="px-3 py-2.5 text-right font-medium">Fee</th>
                        <th className="px-3 py-2.5 text-right font-medium">Expected views</th>
                        <th className="px-5 py-2.5 text-right font-medium">Fit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A263C] text-[13.5px]">
                      {block.rows.map((row) => (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-[#172239]"
                        >
                          <td className="px-5 py-3">
                            <p className="font-medium text-[#EDF2FA]">{row.creator}</p>
                            <p className="text-[11.5px] text-[#7C8EA9]">
                              {row.category} · {row.platform}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] text-[#DCE4F2] tabular-nums whitespace-nowrap">
                            {row.feeLabel}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] font-medium text-[#5EEAD4] tabular-nums whitespace-nowrap">
                            {row.expectedViewsLabel}
                          </td>
                          <td className={`px-5 py-3 text-right text-[13px] font-medium whitespace-nowrap ${fitColor(row.fit)}`}>
                            {row.fit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {block.footnote && (
                  <p className="border-t border-[#1A263C] px-5 py-3 text-[12px] text-[#8495B2]">
                    {block.footnote}
                  </p>
                )}
              </div>

              {block.showPlanActions && (
                <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                  <button
                    type="button"
                    onClick={onExplainPlan}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#24344F] bg-[#141E32] px-4 text-[13px] font-medium text-[#DCE4F2] transition-colors hover:bg-[#1A2740] hover:text-white whitespace-nowrap"
                  >
                    <span>Why this plan?</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#8FA0BC]" />
                  </button>
                  <button
                    type="button"
                    onClick={onComparePlans}
                    className="inline-flex h-10 items-center rounded-xl border border-[#24344F] bg-[#141E32] px-4 text-[13px] font-medium text-[#DCE4F2] transition-colors hover:bg-[#1A2740] hover:text-white whitespace-nowrap"
                  >
                    Compare options
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditPlan(block.rows, block.totalBudgetLabel)}
                    className="sir-gradient-bg sir-gradient-bg-hover inline-flex h-10 items-center rounded-xl px-5 text-[13px] font-semibold text-[#08101E] transition-all whitespace-nowrap"
                  >
                    Edit this plan
                  </button>
                </div>
              )}
            </div>
          );
        }

        if (block.type === 'budget_breakdown') {
          return (
            <div
              key={index}
              className="rounded-2xl border border-[#202F49] bg-[#111A2B] px-5 py-4"
            >
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h4 className="font-display text-[14px] font-semibold text-white">
                  {block.title}
                </h4>
                <span className="font-mono text-[12.5px] text-[#5EEAD4] tabular-nums">
                  {block.totalLabel}
                </span>
              </div>

              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#1B273E]">
                {block.segments.map((seg) => (
                  <div
                    key={seg.id}
                    className={`${segmentBarColor(seg.tone)} h-full transition-all duration-300`}
                    style={{ width: `${seg.percentage}%` }}
                    title={`${seg.label}: ${seg.amountLabel} (${seg.percentage}%)`}
                  />
                ))}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {block.segments.map((seg) => (
                  <div
                    key={seg.id}
                    className="flex items-center justify-between gap-2 text-[12.5px]"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-[#B8C5DA]">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${segmentBarColor(seg.tone)}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{seg.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[#EDF2FA] tabular-nums">
                      {seg.amountLabel} · {seg.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'comparison') {
          return (
            <div key={index} className="space-y-2.5">
              <h4 className="font-display text-[14px] font-semibold text-white">
                {block.title}
              </h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {block.options.map((opt) => (
                  <div
                    key={opt.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      opt.recommended
                        ? 'border-[#3A5985] bg-[#142038]'
                        : 'border-[#202F49] bg-[#111A2B]'
                    }`}
                  >
                    <div>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <h5 className="font-display text-[14.5px] font-semibold text-white">
                          {opt.title}
                        </h5>
                        {opt.recommended && (
                          <span className="text-[11px] font-medium text-[#5EEAD4] whitespace-nowrap">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] leading-relaxed text-[#9DB0CC]">
                        {opt.summary}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[#1E2B42] py-2 text-[12px] text-[#DCE4F2] tabular-nums">
                        <span>{opt.budgetLabel}</span>
                        <span aria-hidden="true" className="text-[#566784]">·</span>
                        <span className="text-[#5EEAD4]">{opt.expectedReach}</span>
                        <span aria-hidden="true" className="text-[#566784]">·</span>
                        <span>{opt.confidence} confidence</span>
                      </div>

                      <div className="mt-3 space-y-2 text-[12px]">
                        <div>
                          <p className="mb-1 font-medium text-[#C5D0E3]">Strengths</p>
                          <ul className="space-y-1 text-[#95A6C2]">
                            {opt.pros.map((p, i) => (
                              <li key={i}>• {p}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="mb-1 font-medium text-[#C5D0E3]">Trade-offs</p>
                          <ul className="space-y-1 text-[#8495B2]">
                            {opt.tradeoffs.map((t, i) => (
                              <li key={i}>• {t}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onPickPrompt(`Let's go with ${opt.title}`)}
                      className="mt-4 h-9 w-full rounded-lg border border-[#2B3E5E] bg-[#18253E] text-[12.5px] font-medium text-[#EDF2FA] transition-colors hover:bg-[#213252]"
                    >
                      Select this option
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'numbered_plan') {
          return (
            <div
              key={index}
              className="rounded-2xl border border-[#202F49] bg-[#111A2B] px-5 py-4"
            >
              <h4 className="mb-3 font-display text-[14px] font-semibold text-white">
                {block.title}
              </h4>
              <ol className="space-y-3">
                {block.steps.map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#1D2B44] font-mono text-[12px] font-medium text-[#60A5FA] tabular-nums">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[13.5px] font-medium text-[#EDF2FA]">
                          {step.title}
                        </p>
                        {step.timing && (
                          <span className="text-[11.5px] text-[#7D8FAA]">
                            {step.timing}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#95A6C2]">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          );
        }

        if (block.type === 'warning') {
          const isRisk = block.severity === 'risk';
          const isConflict = block.severity === 'conflict';
          return (
            <div
              key={index}
              className={`flex gap-3 rounded-2xl border px-4 py-3.5 ${
                isRisk
                  ? 'border-[#5F293B] bg-[#24131D]'
                  : isConflict
                    ? 'border-[#4D3B6E] bg-[#1C172B]'
                    : 'border-[#56431D] bg-[#211A0E]'
              }`}
              role="note"
            >
              {isRisk ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FB7185]" />
              ) : isConflict ? (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#A78BFA]" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
              )}
              <div className="min-w-0">
                <p
                  className={`text-[13px] font-semibold ${
                    isRisk
                      ? 'text-[#FDA4AF]'
                      : isConflict
                        ? 'text-[#DDD6FE]'
                        : 'text-[#FDE68A]'
                  }`}
                >
                  {block.title}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#CBD5E6]">
                  {block.detail}
                </p>
              </div>
            </div>
          );
        }

        if (block.type === 'assumptions') {
          return (
            <div
              key={index}
              className="rounded-2xl border border-[#1E2B42] bg-[#101829] px-5 py-4"
            >
              <h4 className="mb-2.5 font-display text-[13.5px] font-semibold text-[#E4EBF7]">
                {block.title}
              </h4>
              <ul className="space-y-1.5 text-[12.5px] leading-relaxed text-[#9DB0CC]">
                {block.items.map((item, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-[#60A5FA]" aria-hidden="true">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        if (block.type === 'evidence') {
          return (
            <div
              key={index}
              className="rounded-2xl border border-[#1E2B42] bg-[#101829] px-5 py-4"
            >
              <h4 className="mb-2.5 font-display text-[13.5px] font-semibold text-[#E4EBF7]">
                {block.title}
              </h4>
              <div className="divide-y divide-[#1A263C]">
                {block.items.map((ref) => (
                  <div key={ref.id} className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0">
                    <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-[#EDF2FA]">
                        {ref.label}{' '}
                        <span className="font-normal text-[#7D8FAA]">· {ref.sourceType}</span>
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#95A6C2]">{ref.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'change_triggers') {
          return (
            <div
              key={index}
              className="rounded-2xl border border-[#1E2B42] bg-[#101829] px-5 py-4"
            >
              <h4 className="mb-2.5 font-display text-[13.5px] font-semibold text-[#E4EBF7]">
                {block.title}
              </h4>
              <div className="space-y-2.5">
                {block.items.map((item, i) => (
                  <div key={i} className="text-[12.5px] leading-relaxed">
                    <p className="font-medium text-[#C5D6F2]">{item.trigger}</p>
                    <p className="mt-0.5 text-[#8FA0BC]">{item.impact}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
