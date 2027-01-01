import { ChangeEvent, DragEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  FileText,
  Image as ImageIcon,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import { AttachmentItem, MessageInputSource } from '../types/workspace';
import { aiService } from '../services/aiService';

interface ComposerProps {
  conversationId: string;
  isStreaming: boolean;
  onSend: (
    text: string,
    attachments: AttachmentItem[],
    source: MessageInputSource,
    voiceDurationSec?: number
  ) => void;
  onStopStreaming: () => void;
  onAttachmentError?: (msg: string) => void;
  placeholder?: string;
}

type VoicePhase = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'preview' | 'denied';

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Composer({
  conversationId,
  isStreaming,
  onSend,
  onStopStreaming,
  onAttachmentError,
  placeholder = 'Describe your campaign or ask what you want to improve…',
}: ComposerProps) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const [voicePhase, setVoicePhase] = useState<VoicePhase>('idle');
  const [voiceDraft, setVoiceDraft] = useState('');
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [usedVoiceForDraft, setUsedVoiceForDraft] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const capturedTranscriptRef = useRef<string>('');
  const voiceSecondsRef = useRef<number>(0);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const processFiles = async (files: FileList | File[]) => {
    const incoming = Array.from(files);
    const added: AttachmentItem[] = [];

    for (const file of incoming) {
      const lowerName = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
      const isCsv = file.type === 'text/csv' || lowerName.endsWith('.csv');
      const isMd = file.type === 'text/markdown' || lowerName.endsWith('.md');
      const isTxt = file.type === 'text/plain' || lowerName.endsWith('.txt');
      const isImage = file.type.startsWith('image/');

      if (!isPdf && !isCsv && !isMd && !isTxt && !isImage) {
        onAttachmentError?.(`Unsupported file: ${file.name}. Attach PDF, TXT, CSV, Markdown, or an image.`);
        continue;
      }

      const kind = isPdf ? 'pdf' : isCsv ? 'csv' : isMd ? 'md' : isTxt ? 'txt' : 'image';
      const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
      let ragDocumentId: string | undefined;
      let chunkCount: number | undefined;
      let summary = isImage
        ? `Uploaded image reference (${formatSize(file.size)}).`
        : `Uploaded ${kind.toUpperCase()} (${formatSize(file.size)}).`;

      if (!isImage) {
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const result = String(reader.result || '');
              const comma = result.indexOf(',');
              resolve(comma >= 0 ? result.slice(comma + 1) : result);
            };
            reader.onerror = () => reject(new Error('Could not read file.'));
            reader.readAsDataURL(file);
          });
          const res = await fetch('/api/rag/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: file.name,
              mimeType: file.type || (isPdf ? 'application/pdf' : 'text/plain'),
              base64Data,
              conversationId,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              document?: { id: string; chunkCount: number; summary: string };
            };
            if (data.document) {
              ragDocumentId = data.document.id;
              chunkCount = data.document.chunkCount;
              summary = `${data.document.summary} (${data.document.chunkCount} indexed chunks)`;
            }
          }
        } catch {
          // Keep attachment local even if RAG backend call fails
        }
      }

      added.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        kind,
        sizeLabel: formatSize(file.size),
        sizeBytes: file.size,
        mimeType: file.type || (isPdf ? 'application/pdf' : isImage ? 'image/png' : 'text/plain'),
        previewUrl,
        uploadedAt: 'Just now',
        conversationId,
        summary,
        ragDocumentId,
        chunkCount,
      });
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      processFiles(e.dataTransfer.files);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleStartVoice = async () => {
    setMicNote(null);
    capturedTranscriptRef.current = '';
    setVoiceSeconds(0);
    voiceSecondsRef.current = 0;
    setVoicePhase('requesting');

    const SpeechRecognitionCtor = (
      window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      }
    ).SpeechRecognition ??
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
        }
      ).webkitSpeechRecognition;

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        setMicNote('Microphone active · speaking now');
      } else {
        setMicNote('Demo recording mode (browser microphone unavailable)');
      }
    } catch {
      setVoicePhase('denied');
      setMicNote('Microphone permission denied. You can still use a sample demo transcript below.');
      return;
    }

    if (SpeechRecognitionCtor) {
      try {
        const rec = new SpeechRecognitionCtor();
        rec.lang = 'en-IN';
        rec.interimResults = true;
        rec.continuous = true;
        rec.onresult = (event) => {
          let full = '';
          for (let i = 0; i < event.results.length; i++) {
            full += event.results[i][0].transcript + ' ';
          }
          capturedTranscriptRef.current = full.trim();
        };
        rec.onerror = () => {
          // fallback handled on stop
        };
        rec.start();
        recognitionRef.current = rec;
      } catch {
        // ignore and rely on demo transcription service
      }
    }

    setVoicePhase('recording');
    timerRef.current = window.setInterval(() => {
      voiceSecondsRef.current += 1;
      setVoiceSeconds(voiceSecondsRef.current);
    }, 1000);
  };

  const handleStopVoice = async () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    setVoicePhase('transcribing');
    const transcript = await aiService.transcribeVoice(null, capturedTranscriptRef.current);
    setVoiceDraft(transcript);
    setVoicePhase('preview');
    setMicNote(
      capturedTranscriptRef.current
        ? 'Review or edit your transcription before sending.'
        : 'Demo transcription ready — edit before sending.'
    );
  };

  const handleUseDemoTranscript = async () => {
    setVoicePhase('transcribing');
    const transcript = await aiService.transcribeVoice(null);
    setVoiceDraft(transcript);
    voiceSecondsRef.current = 14;
    setVoiceSeconds(14);
    setVoicePhase('preview');
    setMicNote('Sample voice transcript loaded (demo mode). Edit before sending.');
  };

  const applyVoiceTranscript = () => {
    if (voiceDraft.trim()) {
      setText(voiceDraft.trim());
      setUsedVoiceForDraft(true);
    }
    setVoicePhase('idle');
    setMicNote(null);
    textareaRef.current?.focus();
  };

  const sendVoiceDirectly = () => {
    if (!voiceDraft.trim()) return;
    onSend(voiceDraft.trim(), attachments, 'voice', Math.max(3, voiceSecondsRef.current));
    setVoiceDraft('');
    setVoicePhase('idle');
    setAttachments([]);
    setMicNote(null);
    setUsedVoiceForDraft(false);
  };

  const handleCancelVoice = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setVoicePhase('idle');
    setVoiceDraft('');
    setMicNote(null);
  };

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isStreaming;

  const submitCurrent = () => {
    if (!canSend) return;
    const source: MessageInputSource = usedVoiceForDraft
      ? 'voice'
      : attachments.length > 0 && text.trim().length === 0
        ? 'attachment'
        : attachments.length > 0
          ? 'attachment'
          : 'text';
    const messageText =
      text.trim() ||
      `Please review the attached ${attachments.length === 1 ? 'file' : 'files'}.`;

    onSend(messageText, attachments, source, usedVoiceForDraft ? Math.max(4, voiceSeconds) : undefined);
    setText('');
    setAttachments([]);
    setUsedVoiceForDraft(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCurrent();
    }
  };

  return (
    <div
      className="px-3 pb-3 pt-2 sm:px-6 sm:pb-5"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Voice state panels (permission denied / recording / editable transcript preview) */}
      {voicePhase === 'recording' && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3B527B] bg-[#131F36] px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FB7185]/20 text-[#FB7185]">
              <Mic className="h-4 w-4 animate-pulse" />
            </span>
            <div>
              <p className="text-[13px] font-medium text-white tabular-nums">
                Recording voice note · 0:{String(voiceSeconds).padStart(2, '0')}
              </p>
              <p className="text-[11.5px] text-[#8FA0BC]">{micNote}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancelVoice}
              className="h-9 rounded-lg px-3 text-[12.5px] text-[#A6B4CC] hover:bg-[#1D2B44] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleStopVoice}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FB7185] px-3.5 text-[12.5px] font-semibold text-[#18070D] hover:brightness-105"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop & transcribe</span>
            </button>
          </div>
        </div>
      )}

      {voicePhase === 'transcribing' && (
        <div className="mb-2.5 flex items-center gap-3 rounded-2xl border border-[#283B5E] bg-[#121C30] px-4 py-3 text-[13px] text-[#C5D0E3]">
          <span className="h-2 w-2 rounded-full bg-[#60A5FA] animate-pulse" />
          <span>Transcribing voice note…</span>
        </div>
      )}

      {voicePhase === 'denied' && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#56431D] bg-[#211A0E] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <MicOff className="h-4 w-4 shrink-0 text-[#FBBF24]" />
            <p className="text-[12.5px] text-[#FDE68A]">{micNote}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUseDemoTranscript}
              className="h-8 rounded-lg border border-[#725A28] bg-[#2E2414] px-3 text-[12px] font-medium text-[#FEF3C7] hover:bg-[#3A2D18]"
            >
              Use sample transcript
            </button>
            <button
              type="button"
              onClick={handleCancelVoice}
              className="h-8 rounded-lg px-2.5 text-[12px] text-[#D8C7A0] hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {voicePhase === 'preview' && (
        <div className="mb-2.5 rounded-2xl border border-[#2F466E] bg-[#131F36] p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-[#5EEAD4]">
              Voice transcription preview
            </p>
            <span className="text-[11px] text-[#8495B2]">{micNote}</span>
          </div>
          <textarea
            value={voiceDraft}
            onChange={(e) => setVoiceDraft(e.target.value)}
            rows={2}
            className="w-full resize-none rounded-xl border border-[#243655] bg-[#0B1220] px-3 py-2 text-[13.5px] leading-relaxed text-[#EDF2FA] focus:border-[#60A5FA] focus:outline-none"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCancelVoice}
              className="h-9 rounded-lg px-3 text-[12.5px] text-[#A6B4CC] hover:bg-[#1D2B44] hover:text-white"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={applyVoiceTranscript}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2D4164] bg-[#1A2740] px-3 text-[12.5px] font-medium text-[#EDF2FA] hover:bg-[#223352]"
            >
              <Check className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <span>Edit in box</span>
            </button>
            <button
              type="button"
              onClick={sendVoiceDirectly}
              className="sir-gradient-bg sir-gradient-bg-hover inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-[12.5px] font-semibold text-[#08101E]"
            >
              <ArrowUp className="h-3.5 w-3.5 stroke-[2.3]" />
              <span>Send transcription</span>
            </button>
          </div>
        </div>
      )}

      {/* Main composer shell */}
      <div
        className={`rounded-[22px] border transition-colors ${
          isDragging
            ? 'border-[#5EEAD4] bg-[#16263D]'
            : 'border-[#253552] bg-[#141E32] focus-within:border-[#3D5A88]'
        }`}
      >
        {/* Attached files preview row */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-3.5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-xl border border-[#293B5A] bg-[#0F1727] px-2.5 py-1.5"
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="h-7 w-7 rounded-md object-cover"
                  />
                ) : att.kind === 'pdf' ? (
                  <FileText className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                ) : (
                  <ImageIcon className="h-4 w-4 shrink-0 text-[#5EEAD4]" />
                )}
                <div className="max-w-[180px]">
                  <p className="truncate text-[12px] font-medium text-[#EDF2FA]">{att.name}</p>
                  <p className="text-[10.5px] text-[#7D8FAA] tabular-nums">
                    {att.kind.toUpperCase()} · {att.sizeLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md text-[#7D8FAA] hover:bg-[#1E2C47] hover:text-white"
                  aria-label={`Remove ${att.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 px-4 py-3 sm:px-5 sm:py-3.5">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={placeholder}
            aria-label="Message input"
            className="max-h-40 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[14.5px] leading-relaxed text-[#EDF2FA] placeholder:text-[#7385A3] focus:outline-none"
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,text/plain,text/csv,text/markdown,.pdf,.txt,.csv,.md,image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#24344F] bg-[#19243A] text-[#A6B4CC] transition-colors hover:border-[#3A517A] hover:text-white"
              title="Attach PDF or image"
              aria-label="Attach PDF or image"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={voicePhase === 'recording' ? handleStopVoice : handleStartVoice}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                voicePhase === 'recording'
                  ? 'border-[#FB7185] bg-[#3A1926] text-[#FB7185]'
                  : 'border-[#24344F] bg-[#19243A] text-[#A6B4CC] hover:border-[#3A517A] hover:text-white'
              }`}
              title={voicePhase === 'recording' ? 'Stop recording' : 'Voice input'}
              aria-label={voicePhase === 'recording' ? 'Stop voice recording' : 'Start voice recording'}
            >
              <Mic className="h-4 w-4" />
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#243656] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#2F456D]"
                aria-label="Stop generation"
              >
                <Square className="h-3 w-3 fill-current" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={submitCurrent}
                disabled={!canSend}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                  canSend
                    ? 'sir-gradient-bg sir-gradient-bg-hover text-[#08101E]'
                    : 'cursor-not-allowed bg-[#1F2C44] text-[#5B6D8A]'
                }`}
                aria-label="Send message"
                title="Send message"
              >
                <ArrowUp className="h-4 w-4 stroke-[2.3]" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-[#6E809E]">
        <span>
          Enter to send · Shift+Enter for new line · PDF, TXT, CSV, MD & image
        </span>
        <span className="text-[#7D8FAA]">
          Local Ollama · Offline mode
        </span>
      </div>
    </div>
  );
}
