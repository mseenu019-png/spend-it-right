import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { modelRouter } from './server/router/ModelRouter.ts';
import { EvaluationRunner } from './server/eval/EvaluationRunner.ts';
import { ProviderId } from './server/types.ts';
import { ProviderError } from './server/providers/errors.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '15mb' }));

const evalRunner = new EvaluationRunner(modelRouter);

// System status & runtime configuration (never exposes API keys)
app.get('/api/system/status', async (_req, res) => {
  try {
    const status = await modelRouter.getStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Status check failed' });
  }
});

app.post('/api/system/config', async (req, res) => {
  try {
    const body = req.body ?? {};
    const updated = modelRouter.updateConfig({
      ollamaModel: typeof body.ollamaModel === 'string' ? body.ollamaModel : undefined,
      ollamaBaseUrl: typeof body.ollamaBaseUrl === 'string' ? body.ollamaBaseUrl : undefined,
      ragSimilarityThreshold:
        typeof body.ragSimilarityThreshold === 'number' ? body.ragSimilarityThreshold : undefined,
      ragTopK: typeof body.ragTopK === 'number' ? body.ragTopK : undefined,
      requestTimeoutMs:
        typeof body.requestTimeoutMs === 'number' ? body.requestTimeoutMs : undefined,
    });
    const status = await modelRouter.getStatus();
    res.json({ config: updated, status });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid configuration' });
  }
});

// Structured chat endpoint (JSON) — Ollama only
app.post('/api/chat', async (req, res) => {
  const { conversationId, prompt, history, requestedBudgetLakhs, simulateTimeout, simulateOffline, explicitModel } =
    req.body ?? {};
  if (typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'prompt is required.' });
    return;
  }
  const safeConvId = typeof conversationId === 'string' && conversationId.trim() ? conversationId.trim() : 'default';

  try {
    const result = await modelRouter.routeStructuredChat({
      conversationId: safeConvId,
      prompt: prompt.trim(),
      overrideHistory: Array.isArray(history) ? history : undefined,
      requestedBudgetLakhs: typeof requestedBudgetLakhs === 'number' ? requestedBudgetLakhs : undefined,
      simulateTimeout: Boolean(simulateTimeout),
      simulateOffline: Boolean(simulateOffline),
      explicitModel: typeof explicitModel === 'string' ? explicitModel : undefined,
    });
    res.json(result);
  } catch (err) {
    const status = err instanceof ProviderError && err.statusCode ? err.statusCode : 503;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Ollama request failed',
      kind: err instanceof ProviderError ? err.kind : 'unavailable',
      retryable: err instanceof ProviderError ? err.retryable : true,
    });
  }
});

// Streaming SSE chat endpoint — Ollama only
app.post('/api/chat/stream', async (req, res) => {
  const { conversationId, prompt, history, requestedBudgetLakhs, simulateTimeout, simulateOffline, explicitModel } =
    req.body ?? {};
  if (typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'prompt is required.' });
    return;
  }
  const safeConvId = typeof conversationId === 'string' && conversationId.trim() ? conversationId.trim() : 'default';

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  const writeEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    const result = await modelRouter.routeStructuredChat({
      conversationId: safeConvId,
      prompt: prompt.trim(),
      overrideHistory: Array.isArray(history) ? history : undefined,
      requestedBudgetLakhs: typeof requestedBudgetLakhs === 'number' ? requestedBudgetLakhs : undefined,
      simulateTimeout: Boolean(simulateTimeout),
      simulateOffline: Boolean(simulateOffline),
      explicitModel: typeof explicitModel === 'string' ? explicitModel : undefined,
      signal: abortController.signal,
      onStreamChunk: (chunk) => writeEvent('delta', chunk),
    });
    writeEvent('result', result);
    res.end();
  } catch (err) {
    writeEvent('error', {
      message: err instanceof Error ? err.message : 'Ollama streaming failed',
      kind: err instanceof ProviderError ? err.kind : 'unavailable',
      retryable: err instanceof ProviderError ? err.retryable : true,
    });
    res.end();
  }
});

// Attachment analysis
app.post('/api/attachments/analyze', async (req, res) => {
  const { name, mimeType, base64Data, textContent, prompt } = req.body ?? {};
  if (typeof name !== 'string' || typeof prompt !== 'string') {
    res.status(400).json({ error: 'name and prompt are required.' });
    return;
  }
  try {
    const result = await modelRouter.analyzeAttachment(
      {
        name,
        mimeType: typeof mimeType === 'string' ? mimeType : 'application/octet-stream',
        base64Data: typeof base64Data === 'string' ? base64Data : undefined,
        textContent: typeof textContent === 'string' ? textContent : undefined,
      },
      prompt
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Attachment analysis failed' });
  }
});

// Voice transcription endpoint
app.post('/api/transcribe', async (req, res) => {
  const { audioBase64, mimeType, fallbackTranscript } = req.body ?? {};
  try {
    const result = await modelRouter.transcribeVoice(
      typeof audioBase64 === 'string' ? audioBase64 : '',
      typeof mimeType === 'string' ? mimeType : 'audio/webm',
      typeof fallbackTranscript === 'string' ? fallbackTranscript : undefined
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed' });
  }
});

// LocalRAG routes
app.get('/api/rag/documents', (_req, res) => {
  res.json({
    documents: modelRouter.rag.listDocuments(),
    stats: modelRouter.rag.getStats(),
  });
});

app.post('/api/rag/upload', async (req, res) => {
  const { name, mimeType, base64Data, conversationId } = req.body ?? {};
  if (typeof name !== 'string' || typeof base64Data !== 'string') {
    res.status(400).json({ error: 'name and base64Data are required.' });
    return;
  }
  try {
    const doc = await modelRouter.rag.ingestDocument({
      name,
      mimeType: typeof mimeType === 'string' ? mimeType : undefined,
      base64Data,
      conversationId: typeof conversationId === 'string' ? conversationId : undefined,
    });
    res.status(201).json({ document: doc, stats: modelRouter.rag.getStats() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Document ingestion failed' });
  }
});

app.post('/api/rag/search', async (req, res) => {
  const { query, topK } = req.body ?? {};
  if (typeof query !== 'string' || !query.trim()) {
    res.status(400).json({ error: 'query is required.' });
    return;
  }
  try {
    const results = await modelRouter.rag.retrieve(query.trim(), {
      topK: typeof topK === 'number' ? topK : 4,
    });
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'RAG search failed' });
  }
});

app.delete('/api/rag/documents/:id', (req, res) => {
  const removed = modelRouter.rag.deleteDocument(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({ deleted: true, stats: modelRouter.rag.getStats() });
});

// ConversationMemory routes
app.get('/api/memory', (req, res) => {
  const convId = typeof req.query.conversationId === 'string' ? req.query.conversationId : undefined;
  res.json({
    ...modelRouter.memory.getSnapshot(),
    pendingConfirmations: modelRouter.memory.getPendingConfirmations(convId),
  });
});

app.post('/api/memory/facts', (req, res) => {
  const { key, value, sourceConversationId } = req.body ?? {};
  if (typeof key !== 'string' || typeof value !== 'string' || !key.trim() || !value.trim()) {
    res.status(400).json({ error: 'key and value are required.' });
    return;
  }
  const fact = modelRouter.memory.addConfirmedFact(key, value, sourceConversationId);
  res.status(201).json({ fact });
});

app.put('/api/memory/facts/:id', (req, res) => {
  const { value, key } = req.body ?? {};
  if (typeof value !== 'string' || !value.trim()) {
    res.status(400).json({ error: 'value is required.' });
    return;
  }
  const fact = modelRouter.memory.updateLongTermFact(req.params.id, value, key);
  if (!fact) {
    res.status(404).json({ error: 'Fact not found.' });
    return;
  }
  res.json({ fact });
});

app.delete('/api/memory/facts/:id', (req, res) => {
  const deleted = modelRouter.memory.deleteLongTermFact(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Fact not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/memory/confirm/:id', (req, res) => {
  const fact = modelRouter.memory.confirmPendingFact(req.params.id);
  if (!fact) {
    res.status(404).json({ error: 'Pending confirmation not found.' });
    return;
  }
  res.json({ confirmed: true, fact });
});

app.delete('/api/memory/pending/:id', (req, res) => {
  const dismissed = modelRouter.memory.dismissPendingFact(req.params.id);
  if (!dismissed) {
    res.status(404).json({ error: 'Pending confirmation not found.' });
    return;
  }
  res.json({ dismissed: true });
});

app.delete('/api/memory/conversations/:id', (req, res) => {
  modelRouter.memory.clearConversationMessages(req.params.id);
  res.json({ cleared: true });
});

// Evaluation system routes
app.get('/api/eval/dataset', (_req, res) => {
  res.json(evalRunner.getDataset());
});

app.get('/api/eval/reports', (_req, res) => {
  res.json({ reports: evalRunner.listReports() });
});

app.post('/api/eval/run', async (req, res) => {
  try {
    const rawTargets = req.body?.targets;
    const validTargets = Array.isArray(rawTargets)
      ? rawTargets
          .filter((t): t is { provider?: string; model: string } => t && typeof t.model === 'string' && t.model.trim().length > 0)
          .map((t) => ({ provider: 'ollama' as ProviderId, model: t.model.trim() }))
      : undefined;
    const report = await evalRunner.run(validTargets);
    res.json({ report });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Evaluation failed' });
  }
});

// Mount Vite in dev or static dist in production
async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Spend It Right server listening on http://localhost:${PORT}`);
  });
}

void startServer();
