import { ProviderId } from '../types.ts';

export type ProviderErrorKind =
  | 'auth'
  | 'quota'
  | 'timeout'
  | 'malformed_response'
  | 'unavailable'
  | 'network'
  | 'validation';

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly provider: ProviderId;
  readonly model?: string;
  readonly statusCode?: number;
  readonly retryable: boolean;

  constructor(options: {
    kind: ProviderErrorKind;
    provider: ProviderId;
    model?: string;
    message: string;
    statusCode?: number;
    retryable?: boolean;
  }) {
    super(options.message);
    this.name = 'ProviderError';
    this.kind = options.kind;
    this.provider = options.provider;
    this.model = options.model;
    this.statusCode = options.statusCode;
    this.retryable =
      options.retryable ?? (options.kind === 'timeout' || options.kind === 'network' || options.kind === 'quota');
  }
}

export function classifyUpstreamError(
  error: unknown,
  provider: ProviderId,
  model?: string
): ProviderError {
  if (error instanceof ProviderError) return error;

  const rawMsg = error instanceof Error ? error.message : String(error);
  const lower = rawMsg.toLowerCase();
  const status =
    typeof (error as { status?: number })?.status === 'number'
      ? (error as { status: number }).status
      : typeof (error as { statusCode?: number })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : undefined;

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden')
  ) {
    return new ProviderError({
      kind: 'auth',
      provider,
      model,
      statusCode: status ?? 403,
      retryable: false,
      message: `${provider} rejected the request (HTTP ${status ?? 403}). Check your local Ollama server settings.`,
    });
  }

  if (status === 404 || lower.includes('not found')) {
    return new ProviderError({
      kind: 'unavailable',
      provider,
      model,
      statusCode: 404,
      retryable: false,
      message: `Ollama model "${model || 'default'}" was not found locally. Run "ollama list" to check installed models or "ollama pull ${model || '<model>'}" to install it.`,
    });
  }

  if (
    status === 429 ||
    lower.includes('rate limit')
  ) {
    return new ProviderError({
      kind: 'quota',
      provider,
      model,
      statusCode: 429,
      retryable: true,
      message: `${provider} is busy for model "${model || 'default'}". Please retry shortly.`,
    });
  }

  if (
    lower.includes('abort') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout')
  ) {
    return new ProviderError({
      kind: 'timeout',
      provider,
      model,
      statusCode: 504,
      retryable: true,
      message: `Ollama model "${model || 'default'}" timed out before returning a response. Try a smaller model or raise the timeout in Settings.`,
    });
  }

  if (
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('enotfound') ||
    lower.includes('network')
  ) {
    return new ProviderError({
      kind: 'unavailable',
      provider,
      model,
      statusCode: 503,
      retryable: true,
      message: `Cannot reach local Ollama at http://localhost:11434 (or your configured OLLAMA_BASE_URL). Start it with "ollama serve" and retry.`,
    });
  }

  if (lower.includes('json') || lower.includes('malformed') || lower.includes('unexpected token')) {
    return new ProviderError({
      kind: 'malformed_response',
      provider,
      model,
      statusCode: 502,
      retryable: false,
      message: `${provider} returned malformed structured output.`,
    });
  }

  return new ProviderError({
    kind: 'network',
    provider,
    model,
    statusCode: status ?? 500,
    retryable: true,
    message: `${provider} error: ${rawMsg.slice(0, 180)}`,
  });
}
