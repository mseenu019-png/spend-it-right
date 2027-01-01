import fs from 'fs';
import path from 'path';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  RAGChunk,
  RAGDocument,
  RAGSearchMatch,
  RAGSearchResult,
} from '../types.ts';
import { OllamaProvider } from '../providers/OllamaProvider.ts';

interface RAGStoreFile {
  documents: RAGDocument[];
  chunks: RAGChunk[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const RAG_FILE = path.resolve(DATA_DIR, 'rag_store.json');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const LOCAL_VECTOR_DIM = 192;

const ALLOWED_FORMATS = new Set(['pdf', 'txt', 'csv', 'md']);

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || 'document.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document.txt';
}

function detectFormat(fileName: string, mimeType?: string): 'pdf' | 'txt' | 'csv' | 'md' | null {
  const ext = path.extname(fileName).toLowerCase().replace('.', '');
  if (ALLOWED_FORMATS.has(ext)) return ext as 'pdf' | 'txt' | 'csv' | 'md';
  const mt = (mimeType || '').toLowerCase();
  if (mt === 'application/pdf') return 'pdf';
  if (mt === 'text/csv') return 'csv';
  if (mt === 'text/markdown') return 'md';
  if (mt === 'text/plain') return 'txt';
  return null;
}

// Deterministic local signed hashing embedding for offline/zero-key vector storage
function localHashEmbedding(text: string): number[] {
  const vec = new Array<number>(LOCAL_VECTOR_DIM).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9₹%.\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  const features: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    features.push(tokens[i]);
    if (i < tokens.length - 1) {
      features.push(`${tokens[i]}_${tokens[i + 1]}`);
    }
  }

  for (const feat of features) {
    let h1 = 2166136261;
    for (let i = 0; i < feat.length; i++) {
      h1 ^= feat.charCodeAt(i);
      h1 = Math.imul(h1, 16777619);
    }
    const idx = Math.abs(h1) % LOCAL_VECTOR_DIM;
    const sign = (h1 & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalOverlapBoost(query: string, chunkText: string): number {
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'are', 'our', 'can', 'about', 'does', 'have']);
  const qTokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stopWords.has(t));
  if (qTokens.length === 0) return 0;
  const hay = chunkText.toLowerCase();
  let hits = 0;
  for (const t of qTokens) {
    if (hay.includes(t)) hits += 1;
  }
  return hits / qTokens.length;
}

interface RawSection {
  sectionOrPage: string;
  text: string;
}

function splitLongText(text: string, maxChars = 680, overlap = 110): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(cleaned.length, start + maxChars);
    let slice = cleaned.slice(start, end);
    if (end < cleaned.length) {
      const breakAt = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('. '), slice.lastIndexOf('\n'));
      if (breakAt > maxChars * 0.45) {
        slice = slice.slice(0, breakAt + 1);
      }
    }
    chunks.push(slice.trim());
    if (end >= cleaned.length) break;
    start += Math.max(120, slice.length - overlap);
  }
  return chunks.filter(Boolean);
}

function chunkMarkdown(content: string): RawSection[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const sections: RawSection[] = [];
  let currentHeading = 'Section 1';
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text) {
      for (const part of splitLongText(text)) {
        sections.push({ sectionOrPage: currentHeading, text: part });
      }
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,4})\s+(.+)/);
    if (headingMatch) {
      flush();
      currentHeading = `Section: ${headingMatch[2].trim()}`;
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

function chunkCSV(content: string): RawSection[] {
  const lines = content
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0];
  const rows = lines.slice(1);
  if (rows.length === 0) return [{ sectionOrPage: 'Row 1 (Header)', text: header }];

  const sections: RawSection[] = [];
  const groupSize = 6;
  for (let i = 0; i < rows.length; i += groupSize) {
    const slice = rows.slice(i, i + groupSize);
    const startRow = i + 2;
    const endRow = i + slice.length + 1;
    sections.push({
      sectionOrPage: `Rows ${startRow}–${endRow}`,
      text: `Columns: ${header}\n${slice.join('\n')}`,
    });
  }
  return sections;
}

function chunkPlainText(content: string): RawSection[] {
  const parts = splitLongText(content);
  return parts.map((text, idx) => ({
    sectionOrPage: `Section ${idx + 1}`,
    text,
  }));
}

async function extractPdfSections(buffer: Buffer): Promise<RawSection[]> {
  const uint8 = new Uint8Array(buffer);
  const pdf = await getDocumentProxy(uint8);
  const extracted = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text || '')];
  const sections: RawSection[] = [];
  pages.forEach((pageText, idx) => {
    const cleaned = String(pageText || '').trim();
    if (!cleaned) return;
    const pageChunks = splitLongText(cleaned);
    pageChunks.forEach((chunkText, cIdx) => {
      sections.push({
        sectionOrPage:
          pageChunks.length > 1 ? `Page ${idx + 1} (part ${cIdx + 1})` : `Page ${idx + 1}`,
        text: chunkText,
      });
    });
  });
  return sections;
}

export class LocalRAG {
  private store: RAGStoreFile;
  private ollamaProvider: OllamaProvider;

  constructor(ollamaProvider: OllamaProvider) {
    this.ollamaProvider = ollamaProvider;
    this.store = this.load();
    if (this.store.documents.length === 0) {
      this.seedInitialDocuments();
    }
  }

  private ensureDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  private load(): RAGStoreFile {
    this.ensureDir();
    try {
      if (fs.existsSync(RAG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(RAG_FILE, 'utf-8')) as Partial<RAGStoreFile>;
        return {
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
        };
      }
    } catch {
      // ignore
    }
    return { documents: [], chunks: [] };
  }

  private persist(): void {
    this.ensureDir();
    fs.writeFileSync(RAG_FILE, JSON.stringify(this.store, null, 2), 'utf-8');
  }

  private seedInitialDocuments(): void {
    const briefMd = `# Campaign Overview
Campaign: Sheer Gel SPF 50 Launch
Target audience: College students (18-23) in Mumbai, Pune, and Bengaluru hostels and metro commutes.
Budget cap: ₹10 lakh total (inclusive of creator fees, shipping, and usage rights).

# Product Objections & Creative Rules
Primary objection: white cast and greasy finish in humid Indian weather.
Creators must film outdoor daylight tests showing 30-second absorption.
Restrictions: No medical or dermatological cure claims. Mandatory #Ad paid partnership label in first frame.

# Commercial Gap
Usage rights duration (30 vs 60 vs 90 days) is not specified in this brief and should be confirmed before contracts are signed.`;

    const rateCsv = `creator_cohort,platform,median_fee_lakhs,median_views,save_rate_pct,notes
Skincare tutorials,Instagram + YouTube,4.0,500000,4.8,Strong white-cast comparison retention
Campus routines,Instagram Reels,3.0,420000,4.1,High 18-22 audience overlap across metros
Outdoor sports (flagged),YouTube Shorts,2.0,95000,0.3,Single giveaway reel hit 1.2M spike vs 95K median
Micro-creator cluster (3),Instagram Reels,1.0,138000,3.9,Hostel vlog format in Hinglish`;

    const doc1Id = 'doc_seed_brief';
    const sec1 = chunkMarkdown(briefMd);
    this.store.documents.push({
      id: doc1Id,
      name: 'Sunscreen_Launch_Brief_v2.md',
      format: 'md',
      sizeBytes: Buffer.byteLength(briefMd, 'utf-8'),
      chunkCount: sec1.length,
      uploadedAt: new Date().toISOString(),
      embeddingModel: 'local-hash-v1',
      summary: 'Q1 SPF-50 gel sunscreen brief targeting college campuses with ₹10 lakh cap and compliance rules.',
    });
    sec1.forEach((s, i) => {
      this.store.chunks.push({
        id: `${doc1Id}_c${i}`,
        documentId: doc1Id,
        documentName: 'Sunscreen_Launch_Brief_v2.md',
        sectionOrPage: s.sectionOrPage,
        text: s.text,
        embedding: localHashEmbedding(s.text),
        embeddingModel: 'local-hash-v1',
        tokenEstimate: Math.ceil(s.text.length / 4),
      });
    });

    const doc2Id = 'doc_seed_rates';
    const sec2 = chunkCSV(rateCsv);
    this.store.documents.push({
      id: doc2Id,
      name: 'Creator_RateCard_Q4.csv',
      format: 'csv',
      sizeBytes: Buffer.byteLength(rateCsv, 'utf-8'),
      chunkCount: sec2.length,
      uploadedAt: new Date().toISOString(),
      embeddingModel: 'local-hash-v1',
      summary: 'Creator cohort fees, median views, save rates, and flagged 1.2M outlier anomaly.',
    });
    sec2.forEach((s, i) => {
      this.store.chunks.push({
        id: `${doc2Id}_c${i}`,
        documentId: doc2Id,
        documentName: 'Creator_RateCard_Q4.csv',
        sectionOrPage: s.sectionOrPage,
        text: s.text,
        embedding: localHashEmbedding(s.text),
        embeddingModel: 'local-hash-v1',
        tokenEstimate: Math.ceil(s.text.length / 4),
      });
    });

    this.persist();
  }

  private async embedTexts(texts: string[]): Promise<{ vectors: number[][]; model: string }> {
    if (this.ollamaProvider.isConfigured()) {
      const ollamaVecs: number[][] = [];
      let allOk = true;
      for (const text of texts.slice(0, 12)) {
        const vec = await this.ollamaProvider.embedText(text);
        if (!vec) {
          allOk = false;
          break;
        }
        ollamaVecs.push(vec);
      }
      if (allOk && ollamaVecs.length === texts.length) {
        return { vectors: ollamaVecs, model: `ollama:${this.ollamaProvider.defaultModel}` };
      }
    }

    return {
      vectors: texts.map((t) => localHashEmbedding(t)),
      model: 'local-hash-v1',
    };
  }

  async ingestDocument(input: {
    name: string;
    mimeType?: string;
    base64Data: string;
    conversationId?: string;
  }): Promise<RAGDocument> {
    const safeName = sanitizeFileName(input.name);
    const format = detectFormat(safeName, input.mimeType);
    if (!format) {
      throw new Error('Unsupported document format. Allowed: PDF, TXT, CSV, and Markdown (.md).');
    }

    const buffer = Buffer.from(input.base64Data, 'base64');
    if (buffer.byteLength === 0) {
      throw new Error('Uploaded file is empty.');
    }
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error('File exceeds the 10 MB upload limit.');
    }

    let sections: RawSection[] = [];
    if (format === 'pdf') {
      sections = await extractPdfSections(buffer);
    } else {
      const text = buffer.toString('utf-8');
      if (format === 'md') sections = chunkMarkdown(text);
      else if (format === 'csv') sections = chunkCSV(text);
      else sections = chunkPlainText(text);
    }

    if (sections.length === 0) {
      throw new Error(`No readable text could be extracted from "${safeName}".`);
    }

    const { vectors, model } = await this.embedTexts(sections.map((s) => s.text));

    const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const docRecord: RAGDocument = {
      id: docId,
      name: safeName,
      format,
      sizeBytes: buffer.byteLength,
      chunkCount: sections.length,
      uploadedAt: new Date().toISOString(),
      conversationId: input.conversationId,
      embeddingModel: model,
      summary: sections[0].text.slice(0, 180).replace(/\s+/g, ' ').trim(),
    };

    this.store.documents.unshift(docRecord);
    sections.forEach((sec, idx) => {
      this.store.chunks.push({
        id: `${docId}_c${idx}`,
        documentId: docId,
        documentName: safeName,
        sectionOrPage: sec.sectionOrPage,
        text: sec.text,
        embedding: vectors[idx],
        embeddingModel: model,
        tokenEstimate: Math.ceil(sec.text.length / 4),
      });
    });

    this.persist();
    return docRecord;
  }

  async retrieve(
    query: string,
    options?: { topK?: number; threshold?: number; conversationId?: string }
  ): Promise<RAGSearchResult> {
    const topK = options?.topK ?? 4;
    const threshold = options?.threshold ?? 0.24;

    if (this.store.chunks.length === 0) {
      return {
        query,
        found: false,
        matches: [],
        topScore: 0,
        threshold,
        message: 'No documents have been uploaded yet.',
      };
    }

    const localQueryVec = localHashEmbedding(query);
    const ollamaModelKey = `ollama:${this.ollamaProvider.defaultModel}`;
    const hasOllamaVecs = this.store.chunks.some((c) => c.embeddingModel === ollamaModelKey);
    let ollamaQueryVec: number[] | null = null;

    if (hasOllamaVecs && this.ollamaProvider.isConfigured()) {
      ollamaQueryVec = await this.ollamaProvider.embedText(query);
    }

    const scored: RAGSearchMatch[] = this.store.chunks.map((chunk) => {
      let cos = 0;
      if (ollamaQueryVec && chunk.embeddingModel === ollamaModelKey) {
        cos = cosineSimilarity(ollamaQueryVec, chunk.embedding);
      } else if (chunk.embeddingModel === 'local-hash-v1') {
        cos = cosineSimilarity(localQueryVec, chunk.embedding);
      }
      const lex = lexicalOverlapBoost(query, chunk.text);
      const score = Number(Math.min(1, cos * 0.55 + lex * 0.65).toFixed(4));
      return {
        chunkId: chunk.id,
        documentId: chunk.documentId,
        documentName: chunk.documentName,
        sectionOrPage: chunk.sectionOrPage,
        text: chunk.text,
        score,
      };
    });

    const ranked = scored.sort((a, b) => b.score - a.score);
    const topScore = ranked[0]?.score ?? 0;
    const matches = ranked.filter((m) => m.score >= threshold).slice(0, topK);

    return {
      query,
      found: matches.length > 0,
      matches,
      topScore,
      threshold,
      message:
        matches.length > 0
          ? `Found ${matches.length} relevant excerpt(s) across uploaded documents.`
          : 'The answer cannot be found in the uploaded documents.',
    };
  }

  listDocuments(): RAGDocument[] {
    return this.store.documents;
  }

  getStats() {
    return {
      documentCount: this.store.documents.length,
      chunkCount: this.store.chunks.length,
      supportedFormats: ['pdf', 'txt', 'csv', 'md'],
    };
  }

  deleteDocument(id: string): boolean {
    const before = this.store.documents.length;
    this.store.documents = this.store.documents.filter((d) => d.id !== id);
    this.store.chunks = this.store.chunks.filter((c) => c.documentId !== id);
    if (this.store.documents.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }
}
