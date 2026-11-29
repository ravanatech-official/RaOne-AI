import crypto from 'crypto';
import {
  mutateTenantCollection,
  readTenantCollection,
} from './server_tenant_store.ts';
import { redactSensitivePii } from './server_super_security.ts';

// ============================================================================
// Logic 21–30 & 91: Super Memory, Vector RAG, Context Bridge & Singlish Engine
// ============================================================================

export type MemoryCategory = 'preference' | 'project' | 'workflow' | 'identity';

const memoryVersionEpochs = new Map<string, number>();

export function getTenantMemoryVersion(tenantId: string): number {
  return memoryVersionEpochs.get(tenantId) || 0;
}

export function bumpTenantMemoryVersion(tenantId: string): number {
  const next = (memoryVersionEpochs.get(tenantId) || 0) + 1;
  memoryVersionEpochs.set(tenantId, next);
  return next;
}

export interface SuperMemoryItem {
  id: string;
  fact: string;
  category: MemoryCategory;
  projectScope?: string;
  salience?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EpisodicOutcomeRecord {
  id: string;
  goal: string;
  toolChain: string[];
  providerUsed: string;
  critiqueScore: number;
  createdAt: string;
}

// Logic 91: Singlish & Mixed-Language Technical Intent Normalizer
const SINGLISH_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\b(?:sudda|machan|malli|aiya|bro)\b/gi, ''],
  [/\bhadala\s+diyan\b/gi, 'build and create for me'],
  [/\bhadanna\b/gi, 'build/create'],
  [/\bhoyala\s+diyan\b/gi, 'research and find for me'],
  [/\bkiyala\s+diyan\b/gi, 'explain clearly'],
  [/\bpahadili\s+karanna\b/gi, 'explain clearly'],
  [/\bpodi\s+([a-zA-Z0-9_-]+)\s+ekak\b/gi, 'compact simple $1'],
  [/\bloku\s+([a-zA-Z0-9_-]+)\s+ekak\b/gi, 'comprehensive $1'],
  [/\bmata\b/gi, 'for me'],
  [/\beeka|eka\b/gi, 'that'],
  [/\bkaranna\b/gi, 'do/execute'],
  [/\bserama\b/gi, 'all'],
  [/\bthava\b/gi, 'more'],
  [/\bwage|vage\b/gi, 'like'],
  [/\bsupiriyata\b/gi, 'at ultra high quality'],
  [/\bweb\s*site\s*ekak\b/gi, 'website'],
  [/\bapp\s*ekak\b/gi, 'web application'],
  [/\breport\s*ekak\b/gi, 'report'],
  [/\blogo\s*ekak\b/gi, 'logo'],
];

export function normalizeSinglishIntent(rawText: string): {
  original: string;
  normalized: string;
  detectedSinglish: boolean;
  detectedSinhalaScript: boolean;
  suggestedLanguage: 'sinhala' | 'singlish' | 'english';
} {
  const original = String(rawText || '').trim();
  const hasSinhalaScript = /[\u0D80-\u0DFF]/.test(original);
  let normalized = original;
  let hits = 0;

  for (const [rx, repl] of SINGLISH_REPLACEMENTS) {
    normalized = normalized.replace(rx, (...args) => {
      hits++;
      if (repl.includes('$1') && args[1]) {
        return repl.replace('$1', args[1]);
      }
      return repl;
    });
  }
  normalized = normalized.replace(/\s+/g, ' ').trim();
  const detectedSinglish = !hasSinhalaScript && hits > 0;
  const suggestedLanguage = hasSinhalaScript
    ? 'sinhala'
    : detectedSinglish
    ? 'singlish'
    : 'english';

  return {
    original,
    normalized: normalized || original,
    detectedSinglish,
    detectedSinhalaScript: hasSinhalaScript,
    suggestedLanguage,
  };
}

// Logic 21: Lightweight Deterministic Trigram Vector Embedding & Cosine Similarity
const VECTOR_DIM = 96;

export function embedTextToVector(text: string): number[] {
  const vec = new Array<number>(VECTOR_DIM).fill(0);
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0D80-\u0DFF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return vec;

  // Word-level + char trigram hashing (signed projection to preserve semantic proximity)
  const tokens = clean.split(' ');
  for (const tok of tokens) {
    if (!tok) continue;
    const h = crypto.createHash('md5').update(`w:${tok}`).digest();
    const idx = h.readUInt16BE(0) % VECTOR_DIM;
    vec[idx] += 2.0;
    for (let i = 0; i <= tok.length - 3; i++) {
      const tri = tok.slice(i, i + 3);
      const th = crypto.createHash('md5').update(`t:${tri}`).digest();
      const tidx = th.readUInt16BE(0) % VECTOR_DIM;
      vec[tidx] += 1.0;
    }
  }

  let mag = 0;
  for (const x of vec) mag += x * x;
  mag = Math.sqrt(mag) || 1;
  return vec.map((x) => x / mag);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    ma += a[i] * a[i];
    mb += b[i] * b[i];
  }
  const denom = Math.sqrt(ma) * Math.sqrt(mb);
  return denom === 0 ? 0 : dot / denom;
}

// Logic 22: Memory Decay & Recency Weighting
export function computeMemoryRecencyScore(
  item: SuperMemoryItem,
  queryVector: number[]
): number {
  const vec = embedTextToVector(item.fact);
  const sim = cosineSimilarity(queryVector, vec);
  const ageDays = Math.max(
    0,
    (Date.now() - new Date(item.updatedAt || item.createdAt || Date.now()).getTime()) /
      (1000 * 60 * 60 * 24)
  );
  const recencyWeight = Math.exp(-ageDays / 45);
  const salienceBoost = (item.salience ?? 1) * 0.1;
  return sim * 0.72 + recencyWeight * 0.22 + salienceBoost;
}

// Logic 24: Contradiction Resolution Rules
const CONTRADICTION_PAIRS: Array<[RegExp, RegExp]> = [
  [/\bdark\s*(?:mode|ui|theme)\b/i, /\blight\s*(?:mode|ui|theme)\b/i],
  [/\bconcise|short\s+answers?\b/i, /\bdetailed|verbose|long\s+answers?\b/i],
  [/\bprefer\s+sinhala\b/i, /\bprefer\s+english\s+only\b/i],
  [/\btabs\b/i, /\bspaces\b/i],
  [/\btypescript\b/i, /\bjavascript\s+only\b/i],
];

export function isContradictoryFact(existingFact: string, newFact: string): boolean {
  for (const [rxA, rxB] of CONTRADICTION_PAIRS) {
    if (
      (rxA.test(existingFact) && rxB.test(newFact)) ||
      (rxB.test(existingFact) && rxA.test(newFact))
    ) {
      return true;
    }
  }
  return false;
}

export async function upsertSmartMemoryFact(opts: {
  tenantId: string;
  fact: string;
  category?: MemoryCategory;
  projectScope?: string;
}): Promise<{ item: SuperMemoryItem; allItems: SuperMemoryItem[]; action: 'created' | 'updated' | 'replaced_conflict' }> {
  const { redacted } = redactSensitivePii(opts.fact);
  const cleanFact = redacted.replace(/\s+/g, ' ').trim().slice(0, 560);
  if (!cleanFact) {
    throw new Error('Memory fact cannot be empty.');
  }

  const category = opts.category || 'preference';
  const projectScope = opts.projectScope?.trim() || undefined;
  const now = new Date().toISOString();
  const newVec = embedTextToVector(cleanFact);

  let action: 'created' | 'updated' | 'replaced_conflict' = 'created';
  let resultItem: SuperMemoryItem = {
    id: `mem_${crypto.randomBytes(6).toString('hex')}`,
    fact: cleanFact,
    category,
    projectScope,
    salience: 1,
    createdAt: now,
    updatedAt: now,
  };

  const allItems = await mutateTenantCollection<SuperMemoryItem[]>(
    opts.tenantId,
    'jarvis_memory',
    [],
    (current) => {
      const list = Array.isArray(current) ? [...current] : [];

      // Check contradiction first
      const conflictIdx = list.findIndex(
        (m) =>
          (m.projectScope || '') === (projectScope || '') &&
          isContradictoryFact(m.fact, cleanFact)
      );
      if (conflictIdx >= 0) {
        action = 'replaced_conflict';
        resultItem = {
          ...list[conflictIdx],
          fact: cleanFact,
          category,
          projectScope,
          salience: (list[conflictIdx].salience || 1) + 0.5,
          updatedAt: now,
        };
        list.splice(conflictIdx, 1);
        return [resultItem, ...list].slice(0, 30);
      }

      // Semantic cosine deduplication (>= 0.90, preserving distinct numbered/indexed facts)
      const numsNew = (cleanFact.match(/\d+/g) || []).join(',');
      const simIdx = list.findIndex((m) => {
        if ((m.projectScope || '') !== (projectScope || '')) return false;
        if (m.fact.toLowerCase() === cleanFact.toLowerCase()) return true;
        const numsExisting = (m.fact.match(/\d+/g) || []).join(',');
        if (numsNew !== numsExisting) return false;
        return cosineSimilarity(newVec, embedTextToVector(m.fact)) >= 0.9;
      });
      if (simIdx >= 0) {
        action = 'updated';
        resultItem = {
          ...list[simIdx],
          fact: cleanFact.length >= list[simIdx].fact.length ? cleanFact : list[simIdx].fact,
          category,
          projectScope,
          salience: Math.min(5, (list[simIdx].salience || 1) + 0.5),
          updatedAt: now,
        };
        list[simIdx] = resultItem;
        return list.slice(0, 30);
      }

      return [resultItem, ...list].slice(0, 30);
    }
  );

  return { item: resultItem, allItems, action };
}

export async function queryRankedMemories(opts: {
  tenantId: string;
  query: string;
  projectScope?: string;
  limit?: number;
}): Promise<Array<SuperMemoryItem & { relevanceScore: number }>> {
  const all = await readTenantCollection<SuperMemoryItem[]>(opts.tenantId, 'jarvis_memory', []);
  const qVec = embedTextToVector(opts.query);
  const filtered = opts.projectScope
    ? all.filter((m) => !m.projectScope || m.projectScope === opts.projectScope)
    : all;

  return filtered
    .map((m) => ({
      ...m,
      relevanceScore: Number(computeMemoryRecencyScore(m, qVec).toFixed(3)),
    }))
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, opts.limit || 12);
}

// Logic 25: Episodic Outcome Recall
export async function recordEpisodicOutcome(
  tenantId: string,
  rec: Omit<EpisodicOutcomeRecord, 'id' | 'createdAt'>
): Promise<EpisodicOutcomeRecord> {
  const entry: EpisodicOutcomeRecord = {
    ...rec,
    id: `epi_${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  await mutateTenantCollection<EpisodicOutcomeRecord[]>(
    tenantId,
    'jarvis_episodes',
    [],
    (current) => [entry, ...(Array.isArray(current) ? current : [])].slice(0, 25)
  );
  return entry;
}

export async function findBestEpisodicStrategy(
  tenantId: string,
  goal: string
): Promise<EpisodicOutcomeRecord | null> {
  const episodes = await readTenantCollection<EpisodicOutcomeRecord[]>(
    tenantId,
    'jarvis_episodes',
    []
  );
  if (!episodes.length) return null;
  const gVec = embedTextToVector(goal);
  let best: EpisodicOutcomeRecord | null = null;
  let bestScore = 0.25;
  for (const ep of episodes) {
    if (ep.critiqueScore < 70) continue;
    const score = cosineSimilarity(gVec, embedTextToVector(ep.goal));
    if (score > bestScore) {
      bestScore = score;
      best = ep;
    }
  }
  return best;
}

// Logic 27 & 28: Unified Vault Graph-RAG & Cross-Studio Context Bridge
export interface VaultGraphNode {
  id: string;
  kind: 'memory' | 'document' | 'studio_app' | 'conversation';
  title: string;
  snippet: string;
  score: number;
  linksTo: string[];
}

export async function queryVaultGraphRag(
  tenantId: string,
  query: string,
  limit = 10
): Promise<{ nodes: VaultGraphNode[]; crossStudioBrief: string }> {
  const [memories, docs, apps, convos] = await Promise.all([
    readTenantCollection<SuperMemoryItem[]>(tenantId, 'jarvis_memory', []),
    readTenantCollection<any[]>(tenantId, 'documents', []),
    readTenantCollection<any[]>(tenantId, 'studio_apps', []),
    readTenantCollection<any[]>(tenantId, 'conversations', []),
  ]);

  const qVec = embedTextToVector(query);
  const rawNodes: VaultGraphNode[] = [];

  for (const m of memories.slice(0, 30)) {
    rawNodes.push({
      id: m.id,
      kind: 'memory',
      title: `[${m.category}] Memory`,
      snippet: m.fact,
      score: Number(cosineSimilarity(qVec, embedTextToVector(m.fact)).toFixed(3)),
      linksTo: m.projectScope ? [m.projectScope] : [],
    });
  }
  for (const d of docs.slice(0, 20)) {
    const snippet = String(d.summary || d.content || d.title || '').slice(0, 220);
    rawNodes.push({
      id: String(d.id || crypto.randomUUID()),
      kind: 'document',
      title: String(d.title || 'Document'),
      snippet,
      score: Number(cosineSimilarity(qVec, embedTextToVector(`${d.title} ${snippet}`)).toFixed(3)),
      linksTo: [],
    });
  }
  for (const a of apps.slice(0, 20)) {
    const snippet = String(a.description || a.category || a.title || '').slice(0, 220);
    rawNodes.push({
      id: String(a.id || crypto.randomUUID()),
      kind: 'studio_app',
      title: String(a.title || 'Code App'),
      snippet,
      score: Number(cosineSimilarity(qVec, embedTextToVector(`${a.title} ${snippet}`)).toFixed(3)),
      linksTo: [],
    });
  }
  for (const c of convos.slice(0, 15)) {
    const snippet = String(c.title || 'Chat thread');
    rawNodes.push({
      id: String(c.id || crypto.randomUUID()),
      kind: 'conversation',
      title: snippet,
      snippet,
      score: Number(cosineSimilarity(qVec, embedTextToVector(snippet)).toFixed(3)),
      linksTo: [],
    });
  }

  const ranked = rawNodes.sort((a, b) => b.score - a.score).slice(0, limit);
  // Link nodes sharing significant keywords (Graph edge discovery)
  for (let i = 0; i < ranked.length; i++) {
    const wordsA = new Set(
      ranked[i].snippet.toLowerCase().split(/\W+/).filter((w) => w.length > 4)
    );
    for (let j = i + 1; j < ranked.length; j++) {
      const wordsB = ranked[j].snippet.toLowerCase().split(/\W+/);
      if (wordsB.some((w) => wordsA.has(w))) {
        ranked[i].linksTo.push(ranked[j].id);
        ranked[j].linksTo.push(ranked[i].id);
      }
    }
  }

  const crossStudioBrief = ranked
    .filter((n) => n.score > 0.05)
    .slice(0, 5)
    .map((n) => `- [${n.kind}] ${n.title}: ${n.snippet.slice(0, 120)}`)
    .join('\n');

  return { nodes: ranked, crossStudioBrief };
}

// Logic 29: Zero-Knowledge Password-Encrypted Memory Vault Export & Import
export function exportEncryptedMemoryVault(
  items: SuperMemoryItem[],
  userPassword: string
): { version: string; salt: string; iv: string; tag: string; payload: string } {
  const pass = String(userPassword || '');
  if (pass.length < 6) {
    throw new Error('Password must be at least 6 characters for zero-knowledge export.');
  }
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pass, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify({ exportedAt: new Date().toISOString(), items });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 'raone_zk_mem_v1',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    payload: encrypted.toString('base64'),
  };
}

export function importEncryptedMemoryVault(
  bundle: { version?: string; salt: string; iv: string; tag: string; payload: string },
  userPassword: string
): SuperMemoryItem[] {
  if (!bundle || bundle.version !== 'raone_zk_mem_v1') {
    throw new Error('Invalid encrypted memory vault format.');
  }
  const key = crypto.scryptSync(String(userPassword || ''), Buffer.from(bundle.salt, 'hex'), 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(bundle.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(bundle.tag, 'hex'));
  const raw = Buffer.concat([
    decipher.update(Buffer.from(bundle.payload, 'base64')),
    decipher.final(),
  ]).toString('utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed?.items)) {
    throw new Error('Decrypted bundle does not contain memory items.');
  }
  return parsed.items;
}

// Logic 30: User Style DNA Profiler
export async function profileUserStyleDna(tenantId: string): Promise<{
  preferredLanguages: string[];
  topCategories: string[];
  codingStackBias: string[];
  memoryCount: number;
  summaryLine: string;
}> {
  const [memories, apps] = await Promise.all([
    readTenantCollection<SuperMemoryItem[]>(tenantId, 'jarvis_memory', []),
    readTenantCollection<any[]>(tenantId, 'studio_apps', []),
  ]);

  const textAll = [
    ...memories.map((m) => m.fact),
    ...apps.map((a) => `${a.title || ''} ${a.description || ''}`),
  ]
    .join(' ')
    .toLowerCase();

  const langs: string[] = [];
  if (/[\u0D80-\u0DFF]/.test(textAll) || /\bsinhala|singlish\b/.test(textAll)) langs.push('Sinhala/Singlish');
  langs.push('English');

  const stack: string[] = [];
  if (/\btailwind\b/.test(textAll)) stack.push('Tailwind CSS');
  if (/\breact\b/.test(textAll)) stack.push('React');
  if (/\bfirebase|firestore\b/.test(textAll)) stack.push('Firebase');
  if (/\btypescript\b/.test(textAll)) stack.push('TypeScript');
  if (stack.length === 0) stack.push('HTML5 + Tailwind + ES6+');

  const catCounts = new Map<string, number>();
  for (const m of memories) {
    catCounts.set(m.category, (catCounts.get(m.category) || 0) + 1);
  }
  const topCategories = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);

  return {
    preferredLanguages: langs,
    topCategories,
    codingStackBias: stack,
    memoryCount: memories.length,
    summaryLine: `${langs.join(' + ')} · Stack: ${stack.join(', ')} · ${memories.length} active memories`,
  };
}
