---
title: Spend It Right
emoji: "✨"
colorFrom: purple
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# Spend It Right — Local AI Creator Campaign Decision Engine

**Spend It Right** is a privacy-first, local-LLM campaign planning workspace powered by **Ollama**. Unlike generic chatbots, every campaign prompt produces a structured **SIR Decision Signature**:

- **Campaign Codename (`CAMPAIGN`)** — Memorable 2–4 word strategic name
- **Situation Diagnosis (`SITUATION`)** — Honest breakdown of the core bottleneck
- **Verdict & Spend Score (`GO` / `SPLIT-TEST` / `CAUTION`, `0–100`)** — Animated radial gauge
- **Biggest Regret Risk & Day-3 Kill Switch** — Actionable waste protection
- **Backend-Verified Budget & Live Charts** — Auto-scaled allocations that always sum **exactly** to the user's budget, paired with a **Budget Split Chart** and **Expected Reach Chart**

---

## System Design

```mermaid
flowchart LR
  UI["React + Vite Frontend\n(Google AI Studio–inspired UI\n+ SVG Charts & Decision Card)"]
  API["Express Backend\n(server.ts)"]
  Router["ModelRouter\n(SIR Decision Signature)"]
  Validator["ResponseValidator\n(Auto-scale to target budget)"]
  RAG["LocalRAG\n(PDF, CSV, TXT, MD)"]
  Mem["ConversationMemory\n(Long-term facts)"]
  Ollama["Local Ollama\n(spend-it-right-tuned:latest)"]

  UI <-->|SSE Streaming| API
  API --> Router
  Router --> RAG
  Router --> Mem
  Router --> Ollama
  Router --> Validator
  Validator -->|Single source of truth| UI
```

---

## Quick Start (Run Locally)

### Prerequisites
- **Node.js** 18+
- **Ollama** installed and running (`ollama serve` or launch the Ollama desktop app)

### 1. Install Dependencies
```bash
npm install --legacy-peer-deps
```

### 2. Configure Environment
Copy `.env.example` to `.env`:
```env
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=spend-it-right-tuned:latest
PORT=3001
```

### 3. Build the Local Ollama Model
**Option A — Fast Modelfile (no GPU needed):**
```bash
ollama create spend-it-right-fast -f models/Modelfile.spend-it-right
```

**Option B — Fine-Tuned Model (`spend-it-right-tuned`):**
1. Upload `models/spend_it_right_training_dataset.csv` (500 math-verified rows) to Google Colab (T4 GPU).
2. Fine-tune `unsloth/Llama-3.2-1B-Instruct` with QLoRA (3 epochs, `lr=2e-4`) and export `q4_k_m` GGUF.
3. Place the downloaded `Llama-3.2-1B-Instruct.Q4_K_M.gguf` inside `models/` *(excluded from GitHub via `.gitignore` because it is ~807 MB)*.
4. Import into Ollama:
   ```bash
   cd models
   ollama create spend-it-right-tuned -f Modelfile.tuned
   ```

### 4. Start the Web App
```bash
npm run dev
```
Open **http://localhost:3001**, go to **Settings → Local Ollama connection → Refresh models**, and select your local model.

---

## Key Safeguards
- **Target-budget auto-scaling** (`server/validator/ResponseValidator.ts`): If model line items differ from the user's requested budget, the backend proportionally auto-scales fees and expected views so `budgetVarianceLakhs === 0`.
- **Single source of truth** (`server/router/ModelRouter.ts`): The displayed chat summary is derived strictly from the validated card—eliminating prose-vs-card contradictions.
- **Compliance & RAG guardrails**: Rejects unsupported medical/guaranteed-ROI claims and refuses to guess facts missing from uploaded documents.

---

## Deploying Online vs Local Ollama
A cloud host (Vercel, Render, Railway) **cannot directly reach `http://localhost:11434`** on your laptop.
- **Recommended for privacy & zero cost:** Run the app and Ollama together locally on `http://localhost:3001`.
- **For a temporary public demo link:** Run a tunnel to your local Ollama port (`cloudflared tunnel --url http://localhost:11434`) and set the backend `OLLAMA_BASE_URL` environment variable to that HTTPS tunnel URL. Keep `npm run dev` or the tunnel running while evaluators test the app.
