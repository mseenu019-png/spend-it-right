import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Menu,
  Mic,
  PanelRight,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  Sparkles,
  Zap,
  TrendingUp,
  ShieldAlert,
  Scissors,
} from 'lucide-react';
import {
  AttachmentItem,
  ChatMessage,
  Conversation,
  MessageInputSource,
  PlanCreatorRow,
} from '../types/workspace';
import { BrandMark } from './BrandMark';
import { Composer } from './Composer';
import { RichMessageBlocks } from './RichMessageBlocks';

interface MessageAreaProps {
  conversation: Conversation;
  isStreaming: boolean;
  showDemoWatermark: boolean;
  isContextPanelOpenDesktop: boolean;
  onOpenSidebarMobile: () => void;
  onToggleContextPanel: () => void;
  onToggleMemory: () => void;
  onSendMessage: (
    text: string,
    attachments: AttachmentItem[],
    source: MessageInputSource,
    voiceDurationSec?: number
  ) => void;
  onStopStreaming: () => void;
  onRetryMessage: (message: ChatMessage) => void;
  onRegenerateMessage: (messageId: string) => void;
  onSavePlanFromMessage: (message: ChatMessage) => void;
  onEditPlan: (rows: PlanCreatorRow[], totalLabel: string) => void;
  onPreviewAttachment: (att: AttachmentItem) => void;
  onConfirmPendingFact?: (messageId: string, pendingId: string) => void;
  onDismissPendingFact?: (messageId: string, pendingId: string) => void;
  onNotify: (msg: string) => void;
}

const STARTER_PROMPTS = [
  {
    title: '₹4L Reels Launch',
    icon: Zap,
    accent: 'text-[#34D399]',
    ring: 'hover:border-[#34D399]/50 hover:bg-[#34D399]/10',
    prompt:
      'Plan a ₹4 lakh launch for a college energy drink brand on Instagram Reels',
  },
  {
    title: '₹10L Sunscreen Plan',
    icon: Sparkles,
    accent: 'text-[#A78BFA]',
    ring: 'hover:border-[#A78BFA]/50 hover:bg-[#A78BFA]/10',
    prompt:
      'Plan a ₹10 lakh sunscreen launch for college students on Instagram Reels',
  },
  {
    title: 'Reality-Check a Bet',
    icon: ShieldAlert,
    accent: 'text-[#FB7185]',
    ring: 'hover:border-[#FB7185]/50 hover:bg-[#FB7185]/10',
    prompt:
      'Should I spend ₹10 lakh to put 100% of the budget on one celebrity post for my new protein bar?',
  },
  {
    title: 'YouTube Shorts Mix',
    icon: TrendingUp,
    accent: 'text-[#38BDF8]',
    ring: 'hover:border-[#38BDF8]/50 hover:bg-[#38BDF8]/10',
    prompt:
      'Plan a ₹6 lakh YouTube Shorts launch for a budget mechanical keyboard targeting developers',
  },
  {
    title: 'Cut Budget by 30%',
    icon: Scissors,
    accent: 'text-[#FBBF24]',
    ring: 'hover:border-[#FBBF24]/50 hover:bg-[#FBBF24]/10',
    prompt:
      'Cut my ₹8 lakh cold brew campaign budget by 30% on Instagram Reels and reallocate smartly',
  },
];

export function MessageArea({
  conversation,
  isStreaming,
  showDemoWatermark,
  isContextPanelOpenDesktop,
  onOpenSidebarMobile,
  onToggleContextPanel,
  onToggleMemory,
  onSendMessage,
  onStopStreaming,
  onRetryMessage,
  onRegenerateMessage,
  onSavePlanFromMessage,
  onEditPlan,
  onPreviewAttachment,
  onConfirmPendingFact,
  onDismissPendingFact,
  onNotify,
}: MessageAreaProps) {
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [conversation.id, conversation.messages.length, isStreaming]);

  useEffect(() => {
    if (!isStreaming) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      onNotify('Response copied');
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onNotify('Could not copy text');
    }
  };

  const latestFollowUps = [...conversation.messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.status === 'complete' && m.suggestedFollowUps?.length)
    ?.suggestedFollowUps;

  const isEmpty = conversation.messages.length === 0;

  return (
    <section
      className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-white/[0.08] bg-[#131419]"
      aria-label="Conversation workspace"
    >
      {/* Subtle animated multi-color aurora background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="sir-aurora-orb-1 absolute -left-24 -top-20 h-[360px] w-[360px] rounded-full opacity-[0.16] blur-[100px]"
          style={{ background: 'radial-gradient(circle, #A78BFA 0%, transparent 70%)' }}
        />
        <div
          className="sir-aurora-orb-2 absolute -right-20 top-16 h-[380px] w-[380px] rounded-full opacity-[0.15] blur-[110px]"
          style={{ background: 'radial-gradient(circle, #38BDF8 0%, transparent 70%)' }}
        />
        <div
          className="sir-aurora-orb-3 absolute bottom-0 left-1/3 h-[300px] w-[300px] rounded-full opacity-[0.11] blur-[100px]"
          style={{ background: 'radial-gradient(circle, #34D399 0%, transparent 70%)' }}
        />
      </div>

      {/* Minimalist Conversation Header */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#22314C] bg-[#131C2E] text-[#A6B4CC] hover:text-white lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <h1 className="truncate font-display text-[17px] font-semibold tracking-tight text-white sm:text-[19px]">
              {conversation.title}
            </h1>
            <p className="mt-0.5 truncate text-[12px] text-[#8495B2] tabular-nums">
              {conversation.workspaceLabel}
              <span aria-hidden="true"> · </span>
              <span>Updated {conversation.updatedAt}</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onToggleMemory}
            className="hidden h-9 items-center gap-2 rounded-lg px-2.5 text-[12.5px] font-medium text-[#B8C5DA] transition-colors hover:bg-[#162135] hover:text-white sm:inline-flex whitespace-nowrap"
            aria-pressed={conversation.memoryEnabled}
            title="Toggle conversation memory"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                conversation.memoryEnabled ? 'bg-[#5EEAD4]' : 'bg-[#5A6C89]'
              }`}
              aria-hidden="true"
            />
            <span>{conversation.memoryEnabled ? 'Memory on' : 'Memory off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleContextPanel}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
              isContextPanelOpenDesktop
                ? 'border-[#2D4063] bg-[#162238] text-white'
                : 'border-[#1F2E47] bg-[#111A2B] text-[#A6B4CC] hover:text-white'
            }`}
            aria-label="Toggle campaign context panel"
          >
            <PanelRight className="h-4 w-4" />
            <span className="hidden md:inline">Context</span>
          </button>
        </div>
      </header>

      {/* Scrollable message history or Google AI Studio-inspired centered hero */}
      <div className="sir-scroll relative z-10 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
        {isEmpty ? (
          <div className="sir-fade-up mx-auto flex h-full max-w-[780px] flex-col items-center justify-center py-6 text-center">
            <BrandMark size="lg" animated />

            <h2 className="sir-gradient-text mt-6 font-display text-[30px] font-semibold tracking-tight sm:text-[42px]">
              Plan smarter. Spend it right.
            </h2>
            <p className="mt-2.5 flex items-center gap-2 text-[13.5px] text-[#9AA2B5]">
              <span className="h-2 w-2 rounded-full bg-[#34D399] shadow-[0_0_8px_#34D399]" aria-hidden="true" />
              <span>Your local AI decision engine · Naming, verdicts &amp; live charts</span>
            </p>

            {/* Centered Google AI Studio-style Composer */}
            <div className="mt-8 w-full max-w-[720px] rounded-[28px] border border-white/[0.11] bg-[#1C1D24]/85 p-1 shadow-[0_20px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-colors focus-within:border-[#38BDF8]/40">
              <Composer
                conversationId={conversation.id}
                isStreaming={isStreaming}
                onSend={onSendMessage}
                onStopStreaming={onStopStreaming}
                onAttachmentError={onNotify}
              />
            </div>

            {/* Colorful Interactive Suggestion Pills */}
            <div className="mt-5 flex max-w-[760px] flex-wrap items-center justify-center gap-2.5">
              {STARTER_PROMPTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => onSendMessage(item.prompt, [], 'text')}
                    className={`group inline-flex h-10 items-center gap-2 rounded-full border border-white/[0.1] bg-[#1C1D24]/80 px-4 text-[12.5px] font-medium text-[#E5E7EF] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:text-white ${item.ring}`}
                  >
                    <Icon className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110 ${item.accent}`} />
                    <span className="whitespace-nowrap">{item.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-[780px] space-y-7">
            {conversation.messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex flex-col items-end">
                    <div className="max-w-[88%] rounded-[18px] bg-[#1C2A44] px-5 py-3.5 text-[14.5px] leading-relaxed text-[#EDF2FA] sm:max-w-[76%]">
                      {msg.source === 'voice' && (
                        <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] text-[#9DB4DB]">
                          <Mic className="h-3.5 w-3.5" />
                          <span>
                            Voice transcript
                            {msg.voiceDurationSec ? ` · 0:${String(msg.voiceDurationSec).padStart(2, '0')}` : ''}
                          </span>
                        </div>
                      )}

                      <p className="whitespace-pre-wrap">{msg.content}</p>

                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {msg.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => onPreviewAttachment(att)}
                              className="flex items-center gap-2 rounded-xl border border-[#2D4164] bg-[#131E33] px-3 py-2 text-left transition-colors hover:border-[#4A689C]"
                            >
                              {att.kind === 'image' && att.previewUrl ? (
                                <img
                                  src={att.previewUrl}
                                  alt={att.name}
                                  className="h-8 w-8 rounded-md object-cover"
                                />
                              ) : att.kind === 'pdf' ? (
                                <FileText className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                              ) : (
                                <ImageIcon className="h-4 w-4 shrink-0 text-[#5EEAD4]" />
                              )}
                              <div className="min-w-0">
                                <p className="max-w-[190px] truncate text-[12px] font-medium text-white">
                                  {att.name}
                                </p>
                                <p className="text-[11px] text-[#8FA0BC] tabular-nums">
                                  {att.kind.toUpperCase()} · {att.sizeLabel}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="mt-1.5 px-1 text-[11px] text-[#6E809E] tabular-nums">
                      {msg.createdAt}
                    </span>
                  </div>
                );
              }

              // Assistant message
              const hasPlanTable = msg.blocks?.some((b) => b.type === 'plan_table');

              return (
                <article key={msg.id} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <BrandMark size="sm" />
                      <span className="font-display text-[14px] font-semibold text-white">
                        Spend It Right
                      </span>
                      {msg.routeMeta ? (
                        <span className="text-[11.5px] text-[#7D8FAA] tabular-nums">
                          · {msg.routeMeta.model}
                          {msg.routeMeta.repairedOutput ? ' (validated)' : ''}
                          {' · '}
                          {msg.routeMeta.responseTimeMs}ms
                        </span>
                      ) : (
                        showDemoWatermark &&
                        msg.isDemo && (
                          <span className="text-[11.5px] text-[#7D8FAA]">
                            · Sample thread
                          </span>
                        )
                      )}
                    </div>
                    <span className="text-[11px] text-[#6E809E] tabular-nums">
                      {msg.createdAt}
                    </span>
                  </div>

                  <div className="pl-0 sm:pl-[38px]">
                    {msg.status === 'error' ? (
                      <div className="rounded-2xl border border-[#5F293B] bg-[#22121B] p-4">
                        <div className="flex items-start gap-3">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FB7185]" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-semibold text-[#FDA4AF]">
                              Unable to generate response
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed text-[#D8BAC5]">
                              {msg.errorMessage || 'Something interrupted the response. Your message and context were preserved.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => onRetryMessage(msg)}
                              className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#7A354C] bg-[#311824] px-3.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#412030]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Retry</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {msg.status === 'streaming' && !msg.content ? (
                          <div className="space-y-2.5 py-1" aria-label="Loading response">
                            <p className="text-[12.5px] text-[#8FA0BC] tabular-nums">
                              Waiting for local Ollama… {elapsedSec > 0 ? `(${elapsedSec}s) ` : ''}first load can take 15–40s.
                            </p>
                            <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#1B273E]" />
                            <div className="h-3.5 w-1/2 animate-pulse rounded bg-[#1B273E]" />
                          </div>
                        ) : (
                          <p className="max-w-[68ch] text-[14.5px] leading-relaxed text-[#DCE4F2] whitespace-pre-wrap">
                            {msg.content}
                            {msg.status === 'streaming' && (
                              <span
                                className="ml-1 inline-block h-4 w-1.5 align-middle bg-[#5EEAD4] animate-pulse"
                                aria-hidden="true"
                              />
                            )}
                          </p>
                        )}

                        {msg.blocks && msg.blocks.length > 0 && msg.status !== 'streaming' && (
                          <RichMessageBlocks
                            blocks={msg.blocks}
                            onExplainPlan={() =>
                              onSendMessage('What would change this recommendation?', [], 'text')
                            }
                            onComparePlans={() =>
                              onSendMessage('Compare two options for this campaign.', [], 'text')
                            }
                            onEditPlan={onEditPlan}
                            onPickPrompt={(prompt) => onSendMessage(prompt, [], 'text')}
                          />
                        )}

                        {msg.pendingFactConfirmation && !msg.pendingFactConfirmation.resolved && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2D466E] bg-[#122038] px-4 py-3 text-[12.5px]">
                            <div className="min-w-0">
                              <p className="font-medium text-[#EDF2FA]">
                                Save corrected fact to long-term memory?
                              </p>
                              <p className="mt-0.5 text-[#9DB0CC]">
                                {msg.pendingFactConfirmation.key}:{' '}
                                <span className="font-medium text-[#5EEAD4]">
                                  {msg.pendingFactConfirmation.proposedValue}
                                </span>
                                {msg.pendingFactConfirmation.previousValue
                                  ? ` (replaces ${msg.pendingFactConfirmation.previousValue})`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onDismissPendingFact?.(msg.id, msg.pendingFactConfirmation!.id)
                                }
                                className="h-8 rounded-lg px-2.5 text-[12px] text-[#9DB0CC] hover:bg-[#1D2B44] hover:text-white"
                              >
                                Dismiss
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onConfirmPendingFact?.(msg.id, msg.pendingFactConfirmation!.id)
                                }
                                className="h-8 rounded-lg bg-[#5EEAD4] px-3 text-[12px] font-semibold text-[#08101E] hover:brightness-105"
                              >
                                Confirm & save
                              </button>
                            </div>
                          </div>
                        )}

                        {msg.status === 'complete' && (
                          <div className="mt-3 flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-[#8495B2] transition-colors hover:bg-[#162135] hover:text-[#EDF2FA]"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#5EEAD4]" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onRegenerateMessage(msg.id)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-[#8495B2] transition-colors hover:bg-[#162135] hover:text-[#EDF2FA]"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Regenerate</span>
                            </button>

                            {hasPlanTable && (
                              <button
                                type="button"
                                onClick={() => onSavePlanFromMessage(msg)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-[#8495B2] transition-colors hover:bg-[#162135] hover:text-[#EDF2FA]"
                              >
                                {msg.savedPlanId ? (
                                  <>
                                    <BookmarkCheck className="h-3.5 w-3.5 text-[#5EEAD4]" />
                                    <span className="text-[#5EEAD4]">Saved</span>
                                  </>
                                ) : (
                                  <>
                                    <Bookmark className="h-3.5 w-3.5" />
                                    <span>Save plan</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Suggested follow-ups */}
      {!isEmpty && latestFollowUps && latestFollowUps.length > 0 && !isStreaming && (
        <div className="shrink-0 px-4 pb-1 pt-1 sm:px-6">
          <div className="mx-auto max-w-[780px]">
            <p className="mb-2 text-[11.5px] font-medium text-[#7C8EA9]">
              Suggested follow-up
            </p>
            <div className="flex flex-wrap gap-2">
              {latestFollowUps.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt, [], 'text')}
                  className="h-9 rounded-full border border-[#24344F] bg-[#131D30] px-4 text-[12.5px] text-[#CBD6E8] transition-colors hover:border-[#3A547E] hover:bg-[#1A2842] hover:text-white whitespace-nowrap"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Composer (shown during active conversation) */}
      {!isEmpty && (
        <div className="relative z-10 mx-auto w-full max-w-[828px] shrink-0">
          <Composer
            conversationId={conversation.id}
            isStreaming={isStreaming}
            onSend={onSendMessage}
            onStopStreaming={onStopStreaming}
            onAttachmentError={onNotify}
          />
        </div>
      )}
    </section>
  );
}
