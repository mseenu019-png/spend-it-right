import fs from 'fs';
import path from 'path';
import {
  LongTermFact,
  PendingFactConfirmation,
  ProviderMessage,
  StoredMessageRecord,
} from '../types.ts';

interface MemoryStoreFile {
  conversations: Record<string, StoredMessageRecord[]>;
  longTermFacts: LongTermFact[];
  pendingConfirmations: PendingFactConfirmation[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const MEMORY_FILE = path.resolve(DATA_DIR, 'memory.json');

function ensureStoreDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function makeDefaultStore(): MemoryStoreFile {
  return {
    conversations: {},
    longTermFacts: [
      {
        id: 'ltf_brand_pref',
        key: 'Planning style',
        value: 'Prefers explainable creator plans with clear assumptions',
        confirmed: true,
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'ltf_disclosure',
        key: 'Compliance rule',
        value: 'Include paid partnership disclosure and avoid medical cure claims',
        confirmed: true,
        updatedAt: new Date().toISOString(),
      },
    ],
    pendingConfirmations: [],
  };
}

export class ConversationMemory {
  private store: MemoryStoreFile;

  constructor() {
    this.store = this.load();
  }

  private load(): MemoryStoreFile {
    ensureStoreDir();
    try {
      if (fs.existsSync(MEMORY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf-8')) as Partial<MemoryStoreFile>;
        return {
          conversations: parsed.conversations && typeof parsed.conversations === 'object' ? parsed.conversations : {},
          longTermFacts: Array.isArray(parsed.longTermFacts) ? parsed.longTermFacts : [],
          pendingConfirmations: Array.isArray(parsed.pendingConfirmations)
            ? parsed.pendingConfirmations
            : [],
        };
      }
    } catch {
      // Fallback to default seed store
    }
    const seed = makeDefaultStore();
    this.persist(seed);
    return seed;
  }

  private persist(data: MemoryStoreFile = this.store): void {
    ensureStoreDir();
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(data, null, 2), 'utf-8');
  }

  // Per-conversation messages kept strictly isolated from other conversations
  appendMessage(conversationId: string, record: StoredMessageRecord): void {
    if (!this.store.conversations[conversationId]) {
      this.store.conversations[conversationId] = [];
    }
    this.store.conversations[conversationId].push(record);
    // Keep up to last 60 turns per conversation to bound prompt size
    if (this.store.conversations[conversationId].length > 60) {
      this.store.conversations[conversationId] = this.store.conversations[conversationId].slice(-60);
    }
    this.persist();
  }

  syncConversationMessages(conversationId: string, messages: StoredMessageRecord[]): void {
    this.store.conversations[conversationId] = messages.slice(-60);
    this.persist();
  }

  getConversationMessages(conversationId: string): StoredMessageRecord[] {
    return this.store.conversations[conversationId] ?? [];
  }

  clearConversationMessages(conversationId: string): void {
    delete this.store.conversations[conversationId];
    this.persist();
  }

  // Long-term confirmed user facts
  getLongTermFacts(): LongTermFact[] {
    return this.store.longTermFacts.filter((f) => f.confirmed);
  }

  getPendingConfirmations(conversationId?: string): PendingFactConfirmation[] {
    if (!conversationId) return this.store.pendingConfirmations;
    return this.store.pendingConfirmations.filter((p) => p.conversationId === conversationId);
  }

  // Stage a user-corrected fact WITHOUT overwriting long-term memory until confirmed
  proposeFactCorrection(input: {
    conversationId: string;
    key: string;
    proposedValue: string;
    reason: string;
  }): PendingFactConfirmation {
    const cleanKey = input.key.trim().slice(0, 80);
    const cleanVal = input.proposedValue.trim().slice(0, 240);
    const existing = this.store.longTermFacts.find(
      (f) => f.key.toLowerCase() === cleanKey.toLowerCase()
    );

    // Avoid duplicate pending confirmations for same key & value
    const dup = this.store.pendingConfirmations.find(
      (p) =>
        p.conversationId === input.conversationId &&
        p.key.toLowerCase() === cleanKey.toLowerCase() &&
        p.proposedValue.toLowerCase() === cleanVal.toLowerCase()
    );
    if (dup) return dup;

    const pending: PendingFactConfirmation = {
      id: `pfc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      conversationId: input.conversationId,
      key: cleanKey,
      proposedValue: cleanVal,
      previousValue: existing?.value,
      reason: input.reason.trim().slice(0, 200),
      createdAt: new Date().toISOString(),
    };
    this.store.pendingConfirmations.unshift(pending);
    this.persist();
    return pending;
  }

  confirmPendingFact(pendingId: string): LongTermFact | null {
    const idx = this.store.pendingConfirmations.findIndex((p) => p.id === pendingId);
    if (idx === -1) return null;
    const [pending] = this.store.pendingConfirmations.splice(idx, 1);

    const existingIdx = this.store.longTermFacts.findIndex(
      (f) => f.key.toLowerCase() === pending.key.toLowerCase()
    );
    const saved: LongTermFact = {
      id: existingIdx >= 0 ? this.store.longTermFacts[existingIdx].id : `ltf_${Date.now()}`,
      key: pending.key,
      value: pending.proposedValue,
      confirmed: true,
      sourceConversationId: pending.conversationId,
      updatedAt: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      this.store.longTermFacts[existingIdx] = saved;
    } else {
      this.store.longTermFacts.unshift(saved);
    }
    this.persist();
    return saved;
  }

  dismissPendingFact(pendingId: string): boolean {
    const before = this.store.pendingConfirmations.length;
    this.store.pendingConfirmations = this.store.pendingConfirmations.filter(
      (p) => p.id !== pendingId
    );
    if (this.store.pendingConfirmations.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  addConfirmedFact(key: string, value: string, sourceConversationId?: string): LongTermFact {
    const cleanKey = key.trim().slice(0, 80);
    const cleanValue = value.trim().slice(0, 240);
    const existingIdx = this.store.longTermFacts.findIndex(
      (f) => f.key.toLowerCase() === cleanKey.toLowerCase()
    );
    const fact: LongTermFact = {
      id: existingIdx >= 0 ? this.store.longTermFacts[existingIdx].id : `ltf_${Date.now()}`,
      key: cleanKey,
      value: cleanValue,
      confirmed: true,
      sourceConversationId,
      updatedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      this.store.longTermFacts[existingIdx] = fact;
    } else {
      this.store.longTermFacts.unshift(fact);
    }
    this.persist();
    return fact;
  }

  updateLongTermFact(id: string, value: string, key?: string): LongTermFact | null {
    const fact = this.store.longTermFacts.find((f) => f.id === id);
    if (!fact) return null;
    fact.value = value.trim().slice(0, 240);
    if (key && key.trim()) fact.key = key.trim().slice(0, 80);
    fact.updatedAt = new Date().toISOString();
    this.persist();
    return fact;
  }

  deleteLongTermFact(id: string): boolean {
    const before = this.store.longTermFacts.length;
    this.store.longTermFacts = this.store.longTermFacts.filter((f) => f.id !== id);
    if (this.store.longTermFacts.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  /**
   * Returns ONLY:
   * 1) Active conversation messages (never unrelated conversations)
   * 2) Relevant confirmed long-term user facts matching the query or global rules
   */
  getRelevantContext(
    conversationId: string,
    query: string,
    options?: { overrideHistory?: ProviderMessage[]; maxFacts?: number }
  ): {
    messages: ProviderMessage[];
    facts: LongTermFact[];
  } {
    const history = options?.overrideHistory
      ? options.overrideHistory.slice(-14)
      : this.getConversationMessages(conversationId)
          .slice(-14)
          .map((m) => ({ role: m.role, content: m.content }));

    const queryTokens = new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2)
    );

    const scoredFacts = this.getLongTermFacts().map((fact) => {
      const hay = `${fact.key} ${fact.value}`.toLowerCase();
      let score = 0.2; // Baseline for confirmed global preferences
      for (const tok of queryTokens) {
        if (hay.includes(tok)) score += 1;
      }
      if (/compliance|style|rule|budget|language|audience/.test(hay)) score += 0.35;
      return { fact, score };
    });

    const maxFacts = options?.maxFacts ?? 6;
    const facts = scoredFacts
      .sort((a, b) => b.score - a.score)
      .slice(0, maxFacts)
      .map((item) => item.fact);

    return { messages: history, facts };
  }

  getSnapshot() {
    return {
      conversationCount: Object.keys(this.store.conversations).length,
      longTermFacts: this.getLongTermFacts(),
      pendingConfirmations: this.store.pendingConfirmations,
    };
  }
}

export const conversationMemory = new ConversationMemory();
