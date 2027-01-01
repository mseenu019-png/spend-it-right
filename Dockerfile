FROM node:20-bookworm

# Install curl and zstd required by Ollama installer
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    zstd \
    && rm -rf /var/lib/apt/lists/*

# Install Ollama
RUN curl -fsSL https://ollama.com/install.sh | sh

WORKDIR /app

# Copy package manifests first for layer caching
COPY package*.json ./
RUN npm install --legacy-peer-deps

# Copy project source
COPY . .

# Build the production React + Vite frontend
RUN npm run build

# Ensure startup script is executable
RUN chmod +x /app/start.sh

# Hugging Face Spaces expects the app to listen on port 7860
ENV PORT=7860
ENV NODE_ENV=production
ENV OLLAMA_BASE_URL=http://127.0.0.1:11434
ENV OLLAMA_MODEL=spend-it-right-tuned:latest
ENV OLLAMA_HOST=127.0.0.1:11434

EXPOSE 7860

CMD ["/app/start.sh"]
