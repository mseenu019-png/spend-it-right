#!/usr/bin/env bash
set -e

export OLLAMA_HOST="${OLLAMA_HOST:-127.0.0.1:11434}"
export OLLAMA_BASE_URL="${OLLAMA_BASE_URL:-http://127.0.0.1:11434}"
export PORT="${PORT:-7860}"
export NODE_ENV=production

echo "Starting Ollama server..."
ollama serve &
OLLAMA_PID=$!

# Wait for Ollama API to be ready
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:11434/api/tags > /dev/null; then
    echo "Ollama is ready!"
    break
  fi
  sleep 1
done

# Optional: download GGUF model if GGUF_URL env var is provided and file is missing
if [ ! -f /app/models/Llama-3.2-1B-Instruct.Q4_K_M.gguf ] && [ -n "$GGUF_URL" ]; then
  echo "Downloading GGUF model from GGUF_URL..."
  curl -L "$GGUF_URL" -o /app/models/Llama-3.2-1B-Instruct.Q4_K_M.gguf
fi

# Register fine-tuned model if GGUF is present; otherwise fall back to pulling gemma3:270m
if [ -f /app/models/Llama-3.2-1B-Instruct.Q4_K_M.gguf ]; then
  echo "Creating spend-it-right-tuned from local GGUF..."
  (cd /app/models && ollama create spend-it-right-tuned -f Modelfile.tuned)
  export OLLAMA_MODEL="spend-it-right-tuned:latest"
else
  echo "GGUF not found; pulling gemma3:270m-it-q8_0 and building spend-it-right-fast..."
  ollama pull gemma3:270m-it-q8_0
  (cd /app/models && ollama create spend-it-right-fast -f Modelfile.spend-it-right)
  export OLLAMA_MODEL="spend-it-right-fast:latest"
fi

echo "Syncing runtime_config.json to ${OLLAMA_MODEL}..."
node -e "
const fs = require('fs');
const p = '/app/data/runtime_config.json';
let cfg = { ollamaBaseUrl: 'http://127.0.0.1:11434', ollamaModel: process.env.OLLAMA_MODEL, ragSimilarityThreshold: 0.24, ragTopK: 4, requestTimeoutMs: 120000 };
try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(p, 'utf8')), ollamaBaseUrl: 'http://127.0.0.1:11434', ollamaModel: process.env.OLLAMA_MODEL, requestTimeoutMs: 120000 }; } catch {}
fs.mkdirSync('/app/data', { recursive: true });
fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
"

echo "Starting Spend It Right web server on port ${PORT} with model ${OLLAMA_MODEL}..."
exec npx tsx server.ts
