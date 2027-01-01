import {
  GenerateOptions,
  LLMProvider,
  ProviderAttachmentInput,
  ProviderResponse,
  StreamChunkEvent,
  StructuredCampaignResponse,
  StructuredGenerateOptions,
  StructuredProviderResponse,
} from '../types.ts';
import { classifyUpstreamError, ProviderError } from './errors.ts';

function validateOllamaUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ProviderError({
      kind: 'validation',
      provider: 'ollama',
      statusCode: 400,
      retryable: false,
      message: 'Invalid Ollama base URL configuration.',
    });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ProviderError({
      kind: 'validation',
      provider: 'ollama',
      statusCode: 400,
      retryable: false,
      message: 'Ollama URL must use http or https.',
    });
  }
  // Allow only loopback Ollama host (or the exact env-configured host)
  const allowedHosts = new Set(['localhost', '127.0.0.1', '::1']);
  const envUrl = process.env.OLLAMA_BASE_URL;
  if (envUrl) {
    try {
      allowedHosts.add(new URL(envUrl).hostname);
    } catch {
      // ignore
    }
  }
  if (!allowedHosts.has(parsed.hostname)) {
    throw new ProviderError({
      kind: 'validation',
      provider: 'ollama',
      statusCode: 400,
      retryable: false,
      message: 'Ollama host is restricted to local loopback or OLLAMA_BASE_URL.',
    });
  }
  return parsed.origin;
}

/**
 * Combines a hard timeout with an optional caller AbortSignal so neither
 * cancels out the other (fixes the bug where options.signal bypassed timeoutMs).
 */
function createLinkedTimeoutSignal(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Ollama timed out after ${Math.round(timeoutMs / 1000)}s`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new Error('Request cancelled'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export class OllamaProvider implements LLMProvider {
  readonly id = 'ollama' as const;
  private baseUrl: string;
  private model: string;

  constructor(baseUrl?: string, model?: string) {
    this.baseUrl = validateOllamaUrl(baseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434');
    this.model = model || process.env.OLLAMA_MODEL || 'gemma3:270m-it-q8_0';
  }

  get defaultModel(): string {
    return this.model;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  configure(options: { baseUrl?: string; model?: string }): void {
    if (options.baseUrl) {
      this.baseUrl = validateOllamaUrl(options.baseUrl);
    }
    if (options.model && options.model.trim()) {
      this.model = options.model.trim();
    }
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl && this.model);
  }

  async healthCheck(timeoutMs = 1500): Promise<{ reachable: boolean; models: string[] }> {
    const linked = createLinkedTimeoutSignal(timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { signal: linked.signal });
      if (!res.ok) return { reachable: false, models: [] };
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      return {
        reachable: true,
        models: (data.models ?? []).map((m) => m.name),
      };
    } catch {
      return { reachable: false, models: [] };
    } finally {
      linked.cleanup();
    }
  }

  private buildMessages(options: GenerateOptions) {
    const msgs: Array<{ role: string; content: string }> = [];
    if (options.systemInstruction) {
      msgs.push({ role: 'system', content: options.systemInstruction });
    }
    if (options.messages && options.messages.length > 0) {
      for (const m of options.messages.slice(-6)) {
        msgs.push({ role: m.role, content: m.content });
      }
    }
    msgs.push({ role: 'user', content: options.prompt });
    return msgs;
  }

  /**
   * Calls Ollama /api/chat with `think: false` (prevents Qwen3/thinking models from
   * stalling for minutes on hidden reasoning traces) and retries once without `think`
   * if an older Ollama build rejects the field.
   */
  private async postChat(
    body: Record<string, unknown>,
    signal: AbortSignal
  ): Promise<Response> {
    const withThinkOff = {
      ...body,
      think: false,
      keep_alive: '15m',
    };

    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify(withThinkOff),
    });

    if (res.status === 400) {
      const errText = await res.clone().text().catch(() => '');
      if (errText.toLowerCase().includes('think')) {
        return fetch(`${this.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({ ...body, keep_alive: '15m' }),
        });
      }
    }

    return res;
  }

  async generateResponse(options: GenerateOptions): Promise<ProviderResponse> {
    const model = options.model || this.model;
    const startedAt = Date.now();
    const timeoutMs = options.timeoutMs ?? 60000;
    const linked = createLinkedTimeoutSignal(timeoutMs, options.signal);

    try {
      const res = await this.postChat(
        {
          model,
          messages: this.buildMessages(options),
          stream: false,
          options: {
            temperature: options.temperature ?? 0.3,
            num_ctx: options.numCtx ?? 2048,
            num_predict: options.numPredict ?? 450,
          },
        },
        linked.signal
      );

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new ProviderError({
          kind: res.status === 404 ? 'unavailable' : 'network',
          provider: this.id,
          model,
          statusCode: res.status,
          retryable: res.status !== 404,
          message:
            res.status === 404
              ? `Ollama model "${model}" is not installed locally. Check "ollama list" or run "ollama pull ${model}".`
              : `Ollama returned HTTP ${res.status}: ${body.slice(0, 140)}`,
        });
      }

      const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
      const text = data.message?.content?.trim();
      if (!text) {
        throw new ProviderError({
          kind: 'malformed_response',
          provider: this.id,
          model,
          statusCode: 502,
          message: `Ollama model "${model}" returned an empty response.`,
        });
      }

      return {
        text,
        provider: this.id,
        model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        throw new ProviderError({
          kind: 'timeout',
          provider: this.id,
          model,
          statusCode: 504,
          retryable: true,
          message: `Ollama model "${model}" timed out after ${Math.round(timeoutMs / 1000)}s. Try a faster model (e.g. llama3:latest or gemma3:270m-it-q8_0) or increase Timeout in Settings.`,
        });
      }
      throw classifyUpstreamError(err, this.id, model);
    } finally {
      linked.cleanup();
    }
  }

  async streamResponse(
    options: GenerateOptions,
    onChunk: (event: StreamChunkEvent) => void
  ): Promise<ProviderResponse> {
    const model = options.model || this.model;
    const startedAt = Date.now();
    const timeoutMs = options.timeoutMs ?? 60000;
    const linked = createLinkedTimeoutSignal(timeoutMs, options.signal);

    try {
      const res = await this.postChat(
        {
          model,
          messages: this.buildMessages(options),
          stream: true,
          options: {
            temperature: options.temperature ?? 0.3,
            num_ctx: options.numCtx ?? 2048,
            num_predict: options.numPredict ?? 460,
          },
        },
        linked.signal
      );

      if (!res.ok || !res.body) {
        const body = await res.text().catch(() => '');
        throw new ProviderError({
          kind: 'unavailable',
          provider: this.id,
          model,
          statusCode: res.status,
          retryable: res.status !== 404,
          message:
            res.status === 404
              ? `Ollama model "${model}" is not installed locally. Check "ollama list" or run "ollama pull ${model}".`
              : `Ollama stream unavailable (HTTP ${res.status}): ${body.slice(0, 140)}`,
        });
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const json = JSON.parse(trimmed) as { message?: { content?: string } };
            const delta = json.message?.content ?? '';
            if (delta) {
              fullText += delta;
              onChunk({ delta, fullText });
            }
          } catch {
            // Skip partial NDJSON lines
          }
        }
      }

      if (!fullText.trim()) {
        throw new ProviderError({
          kind: 'malformed_response',
          provider: this.id,
          model,
          statusCode: 502,
          message: `Ollama stream ended empty for "${model}".`,
        });
      }

      return {
        text: fullText,
        provider: this.id,
        model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        throw new ProviderError({
          kind: 'timeout',
          provider: this.id,
          model,
          statusCode: 504,
          retryable: true,
          message: `Ollama model "${model}" timed out after ${Math.round(timeoutMs / 1000)}s. Try a faster model or increase Timeout in Settings.`,
        });
      }
      throw classifyUpstreamError(err, this.id, model);
    } finally {
      linked.cleanup();
    }
  }

  async generateStructuredResponse<T = StructuredCampaignResponse>(
    options: StructuredGenerateOptions<T>
  ): Promise<StructuredProviderResponse<T>> {
    const model = options.model || this.model;
    const startedAt = Date.now();
    const timeoutMs = options.timeoutMs ?? 60000;
    const linked = createLinkedTimeoutSignal(timeoutMs, options.signal);

    try {
      const schemaHint = options.schema
        ? `\nReturn ONLY valid JSON matching this schema:\n${JSON.stringify(options.schema)}`
        : '\nReturn ONLY valid JSON.';

      const res = await this.postChat(
        {
          model,
          messages: this.buildMessages({
            ...options,
            systemInstruction: `${options.systemInstruction || ''}${schemaHint}`,
          }),
          format: 'json',
          stream: false,
          options: {
            temperature: options.temperature ?? 0.2,
            num_ctx: options.numCtx ?? 2048,
            num_predict: options.numPredict ?? 650,
          },
        },
        linked.signal
      );

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new ProviderError({
          kind: 'unavailable',
          provider: this.id,
          model,
          statusCode: res.status,
          retryable: res.status !== 404,
          message:
            res.status === 404
              ? `Ollama model "${model}" is not installed locally. Check "ollama list" or run "ollama pull ${model}".`
              : `Ollama structured generation failed (HTTP ${res.status}): ${body.slice(0, 140)}`,
        });
      }

      const payload = (await res.json()) as { message?: { content?: string } };
      const rawText = payload.message?.content?.trim() || '';
      const parsed = this.extractJsonObject<T>(rawText, model);

      return {
        text: rawText,
        rawText,
        data: parsed,
        provider: this.id,
        model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        throw new ProviderError({
          kind: 'timeout',
          provider: this.id,
          model,
          statusCode: 504,
          retryable: true,
          message: `Ollama model "${model}" timed out after ${Math.round(timeoutMs / 1000)}s. Try a faster model (e.g. llama3:latest or gemma3:270m-it-q8_0) or increase Timeout in Settings.`,
        });
      }
      throw classifyUpstreamError(err, this.id, model);
    } finally {
      linked.cleanup();
    }
  }

  async analyzeAttachment(
    attachment: ProviderAttachmentInput,
    prompt: string,
    options?: Partial<GenerateOptions>
  ): Promise<ProviderResponse> {
    const combinedPrompt = attachment.textContent
      ? `Attached file "${attachment.name}" (${attachment.mimeType}):\n${attachment.textContent.slice(0, 12000)}\n\nQuestion: ${prompt}`
      : `Attached file "${attachment.name}" (${attachment.mimeType}). Note: binary vision analysis depends on local multimodal support.\n\nQuestion: ${prompt}`;
    return this.generateResponse({
      ...options,
      prompt: combinedPrompt,
    });
  }

  async transcribeVoice(
    _audioBase64: string,
    _mimeType: string,
    fallbackTranscript?: string
  ): Promise<ProviderResponse> {
    if (fallbackTranscript && fallbackTranscript.trim()) {
      return {
        text: fallbackTranscript.trim(),
        provider: this.id,
        model: this.model,
        latencyMs: 12,
      };
    }
    throw new ProviderError({
      kind: 'unavailable',
      provider: this.id,
      model: this.model,
      statusCode: 501,
      retryable: false,
      message: 'Offline voice input uses your browser speech-to-text transcript. Please type or use browser dictation.',
    });
  }

  private extractJsonObject<T>(rawText: string, model: string): T {
    // Strip any accidental <think>...</think> blocks emitted by reasoning models
    const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fenceMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenceMatch ? fenceMatch[1].trim() : withoutThink;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start !== -1 && end > start) {
        try {
          return JSON.parse(candidate.slice(start, end + 1)) as T;
        } catch {
          // fall through to typed error
        }
      }
      throw new ProviderError({
        kind: 'malformed_response',
        provider: this.id,
        model,
        statusCode: 502,
        message: `Ollama "${model}" returned malformed JSON.`,
      });
    }
  }

  async embedText(text: string): Promise<number[] | null> {
    const linked = createLinkedTimeoutSignal(2500);
    try {
      const res = await fetch(`${this.baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: linked.signal,
        body: JSON.stringify({ model: this.model, prompt: text }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { embedding?: number[] };
      return Array.isArray(data.embedding) && data.embedding.length > 0 ? data.embedding : null;
    } catch {
      return null;
    } finally {
      linked.cleanup();
    }
  }
}
