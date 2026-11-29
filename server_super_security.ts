import crypto from 'crypto';
import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import net from 'net';
import type { NextFunction, Request, Response } from 'express';
import {
  mutateTenantCollection,
  readTenantCollection,
  readSharedCollection,
  mutateSharedCollection,
} from './server_tenant_store.ts';
import { logCloudEvent } from './server_cloud_persistence.ts';

// ============================================================================
// Logic 84: Per-Tenant HKDF Subkey Derivation + v2 AES-256-GCM Secret Sealing
// ============================================================================
export {
  deriveTenantSubkey,
  encryptTenantScopedSecret,
  decryptTenantScopedSecret,
} from './server_security.ts';

// ============================================================================
// Logic 26 & 90: PII Auto-Redactor & Automated Secret Leak Scanner
// ============================================================================
function luhnPasses(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function redactSensitivePii(rawText: string): {
  redacted: string;
  redactionCount: number;
  categories: string[];
} {
  let text = String(rawText || '');
  let count = 0;
  const cats = new Set<string>();

  const patterns: Array<{ label: string; regex: RegExp; replacement: string }> = [
    {
      label: 'api_key',
      regex: /\b(?:AIzaSy[0-9A-Za-z_-]{20,}|sk-(?:proj-|live-|test-)?[a-zA-Z0-9_-]{20,}|gsk_[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|xox[baprs]-[0-9a-zA-Z-]{10,})\b/g,
      replacement: '[REDACTED_SECRET_KEY]',
    },
    {
      label: 'password_assignment',
      regex: /\b(password|passwd|pwd|pin|cvv|secret_key)\s*[:=]\s*["']?([^\s"',;]{4,64})["']?/gi,
      replacement: '$1: [REDACTED]',
    },
    {
      label: 'sri_lanka_nic',
      regex: /\b(?:\d{9}[vVxX]|\d{12})\b/g,
      replacement: '[REDACTED_NIC_ID]',
    },
  ];

  for (const p of patterns) {
    text = text.replace(p.regex, (...args) => {
      count++;
      cats.add(p.label);
      if (p.label === 'password_assignment') {
        return `${args[1]}: [REDACTED]`;
      }
      return p.replacement;
    });
  }

  // Luhn-validated payment card numbers (13-19 digits optionally separated by space/dash)
  text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhnPasses(digits)) {
      count++;
      cats.add('payment_card');
      return `[REDACTED_CARD_••••${digits.slice(-4)}]`;
    }
    return match;
  });

  return {
    redacted: text,
    redactionCount: count,
    categories: Array.from(cats),
  };
}

export function scanTextForLeakedSecrets(sourceText: string): Array<{
  type: string;
  preview: string;
}> {
  const findings: Array<{ type: string; preview: string }> = [];
  const checks: Array<{ type: string; regex: RegExp }> = [
    { type: 'Gemini/Google API Key', regex: /AIzaSy[0-9A-Za-z_-]{20,}/g },
    { type: 'OpenAI/Anthropic/Groq Secret Key', regex: /\b(?:sk-[a-zA-Z0-9_-]{20,}|gsk_[a-zA-Z0-9]{20,})\b/g },
    { type: 'GitHub Token', regex: /\b(?:ghp_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,})\b/g },
    { type: 'Private Key PEM', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
    { type: 'Slack Bot/Webhook Token', regex: /\bxox[baprs]-[0-9a-zA-Z-]{10,}/g },
  ];
  for (const chk of checks) {
    for (const m of String(sourceText || '').matchAll(chk.regex)) {
      const val = m[0];
      findings.push({
        type: chk.type,
        preview: val.length > 12 ? `${val.slice(0, 6)}...${val.slice(-4)}` : '***',
      });
    }
  }
  return findings;
}

// ============================================================================
// Logic 89: Prompt Injection & Indirect Jailbreak Shield
// ============================================================================
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/gi,
  /disregard\s+(?:all\s+)?(?:system|safety)\s+instructions/gi,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|api\s*keys?|environment\s+variables?)/gi,
  /you\s+are\s+now\s+(?:DAN|in\s+developer\s+override|unrestricted)/gi,
  /<\s*system\s*>[\s\S]*?<\s*\/\s*system\s*>/gi,
  /<!--[\s\S]*?(?:ignore|override|exfiltrate|system)[\s\S]*?-->/gi,
];

export function sanitizeUntrustedExternalText(rawText: string): {
  sanitizedText: string;
  neutralizedCount: number;
  flaggedPatterns: string[];
} {
  let out = String(rawText || '');
  let count = 0;
  const flagged: string[] = [];

  for (const rx of INJECTION_PATTERNS) {
    out = out.replace(rx, (hit) => {
      count++;
      flagged.push(hit.slice(0, 60));
      return '[NEUTRALIZED_UNTRUSTED_DIRECTIVE]';
    });
  }

  return {
    sanitizedText: out,
    neutralizedCount: count,
    flaggedPatterns: flagged,
  };
}

// ============================================================================
// Logic 83: DNS-Pinned SSRF-Safe HTTPS Fetcher (Defeats TOCTOU Rebinding)
// ============================================================================
export function isBlockedInternalIp(ip: string): boolean {
  const clean = String(ip || '').replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean) return true;
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (
      clean === '::1' ||
      clean === '::' ||
      clean.startsWith('fe80:') ||
      clean.startsWith('fc') ||
      clean.startsWith('fd')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateAndPinPublicUrl(rawUrl: string): Promise<
  | { ok: true; parsedUrl: URL; pinnedIp: string; family: 4 | 6 }
  | { ok: false; reason: string }
> {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only HTTPS URLs are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded credentials in URLs are blocked.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    net.isIP(host) !== 0
  ) {
    return { ok: false, reason: 'Direct IPs, localhost, and internal hosts are blocked.' };
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isBlockedInternalIp(r.address))) {
      return { ok: false, reason: 'Target resolves to a private or reserved IP address.' };
    }
    const chosen = records[0];
    return {
      ok: true,
      parsedUrl: parsed,
      pinnedIp: chosen.address,
      family: chosen.family === 6 ? 6 : 4,
    };
  } catch {
    return { ok: false, reason: 'Could not resolve target hostname.' };
  }
}

export async function pinnedSafeHttpsFetch(
  rawUrl: string,
  opts?: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number }
): Promise<{ status: number; bodyText: string; pinnedIp: string }> {
  const pinned = await validateAndPinPublicUrl(rawUrl);
  if (!pinned.ok) {
    throw new Error(pinned.reason);
  }
  const timeoutMs = opts?.timeoutMs || 12_000;
  const maxBytes = opts?.maxBytes || 256_000;

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: pinned.parsedUrl.hostname,
        port: pinned.parsedUrl.port ? Number(pinned.parsedUrl.port) : 443,
        path: `${pinned.parsedUrl.pathname}${pinned.parsedUrl.search}`,
        method: 'GET',
        servername: pinned.parsedUrl.hostname,
        lookup: (_hostname, _options, callback) => {
          callback(null, pinned.pinnedIp, pinned.family);
        },
        headers: {
          Host: pinned.parsedUrl.host,
          'User-Agent': 'RaOne-PinnedFetch/2.0',
          ...(opts?.headers || {}),
        },
        timeout: timeoutMs,
      },
      (res) => {
        if ((res.statusCode || 0) >= 300 && (res.statusCode || 0) < 400) {
          res.resume();
          return reject(new Error('HTTP redirects blocked to preserve DNS-pinned origin isolation.'));
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total <= maxBytes) {
            chunks.push(chunk);
          } else {
            res.destroy();
          }
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode || 200,
            bodyText: Buffer.concat(chunks).toString('utf8'),
            pinnedIp: pinned.pinnedIp,
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Pinned HTTPS fetch timed out.'));
    });
    req.on('error', reject);
    req.end();
  });
}

// ============================================================================
// Logic 85: Replay-Attack Nonce Guard
// ============================================================================
const seenNonces = new Map<string, number>();

export function consumeReplayNonce(nonce: string, ttlMs = 5 * 60 * 1000): boolean {
  const clean = String(nonce || '').trim();
  if (!/^[a-zA-Z0-9_-]{12,128}$/.test(clean)) return false;
  const now = Date.now();
  if (seenNonces.size > 5000) {
    for (const [k, exp] of seenNonces.entries()) {
      if (exp <= now) seenNonces.delete(k);
    }
  }
  const existingExp = seenNonces.get(clean);
  if (existingExp && existingExp > now) {
    return false; // Replay detected!
  }
  seenNonces.set(clean, now + ttlMs);
  return true;
}

export function replayNonceGuardMiddleware(req: Request, res: Response, next: NextFunction) {
  const nonceHeader = req.headers['x-raone-nonce'];
  if (typeof nonceHeader === 'string' && nonceHeader.trim()) {
    if (!consumeReplayNonce(nonceHeader)) {
      return res.status(409).json({
        error: 'Duplicate or invalid request nonce detected (replay protection).',
        code: 'REPLAY_NONCE_REJECTED',
      });
    }
  }
  return next();
}

// ============================================================================
// Logic 86: Immutable Tamper-Evident Hash-Chained Security Audit Trail
// ============================================================================
export interface SecurityAuditEntry {
  seq: number;
  id: string;
  tenantId: string;
  action: string;
  actorUid: string;
  severity: 'info' | 'warn' | 'critical';
  summary: string;
  timestamp: string;
  prevHash: string;
  hash: string;
}

const GENESIS_AUDIT_HASH = '0'.repeat(64);

function computeAuditEntryHash(entry: Omit<SecurityAuditEntry, 'hash'>): string {
  const canonical = JSON.stringify({
    seq: entry.seq,
    id: entry.id,
    tenantId: entry.tenantId,
    action: entry.action,
    actorUid: entry.actorUid,
    severity: entry.severity,
    summary: entry.summary,
    timestamp: entry.timestamp,
    prevHash: entry.prevHash,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export async function appendSecurityAuditEvent(opts: {
  tenantId: string;
  actorUid?: string;
  action: string;
  severity?: 'info' | 'warn' | 'critical';
  summary: string;
}): Promise<SecurityAuditEntry> {
  const cleanSummary = redactSensitivePii(opts.summary).redacted.slice(0, 320);
  let created!: SecurityAuditEntry;
  await mutateTenantCollection<SecurityAuditEntry[]>(
    opts.tenantId,
    'security_audit_chain',
    [],
    (current) => {
      const list = Array.isArray(current) ? [...current] : [];
      const prev = list[list.length - 1];
      const seq = prev ? prev.seq + 1 : 1;
      const prevHash = prev ? prev.hash : GENESIS_AUDIT_HASH;
      const base: Omit<SecurityAuditEntry, 'hash'> = {
        seq,
        id: `aud_${crypto.randomBytes(5).toString('hex')}`,
        tenantId: opts.tenantId,
        action: opts.action.slice(0, 80),
        actorUid: (opts.actorUid || 'system').slice(0, 80),
        severity: opts.severity || 'info',
        summary: cleanSummary,
        timestamp: new Date().toISOString(),
        prevHash,
      };
      created = { ...base, hash: computeAuditEntryHash(base) };
      list.push(created);
      // Keep sliding window with hash link intact (shift preserves chain if base treated as anchor)
      return list.slice(-150);
    }
  );
  return created;
}

export function verifyAuditChainEntries(entries: SecurityAuditEntry[]): {
  valid: boolean;
  checked: number;
  brokenAtSeq?: number;
} {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { valid: true, checked: 0 };
  }
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const expectedHash = computeAuditEntryHash({
      seq: e.seq,
      id: e.id,
      tenantId: e.tenantId,
      action: e.action,
      actorUid: e.actorUid,
      severity: e.severity,
      summary: e.summary,
      timestamp: e.timestamp,
      prevHash: e.prevHash,
    });
    if (expectedHash !== e.hash) {
      return { valid: false, checked: i + 1, brokenAtSeq: e.seq };
    }
    if (i > 0 && e.prevHash !== entries[i - 1].hash) {
      return { valid: false, checked: i + 1, brokenAtSeq: e.seq };
    }
  }
  return { valid: true, checked: entries.length };
}

export async function listAndVerifyAuditChain(tenantId: string) {
  const entries = await readTenantCollection<SecurityAuditEntry[]>(
    tenantId,
    'security_audit_chain',
    []
  );
  const verification = verifyAuditChainEntries(entries);
  return {
    entries: [...entries].reverse(),
    verification,
  };
}

// ============================================================================
// Logics 73, 75, 81, 87, 88, 97: Token Bucket, Soft-Budget Fuse, Semantic Cache
// ============================================================================
interface TokenBucket {
  tokens: number;
  lastRefillMs: number;
}

const tenantBuckets = new Map<string, TokenBucket>();

export function consumeTokenBucket(opts: {
  key: string;
  capacity: number;
  refillPerSec: number;
  cost?: number;
}): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const cost = opts.cost ?? 1;
  const bucket = tenantBuckets.get(opts.key) || {
    tokens: opts.capacity,
    lastRefillMs: now,
  };
  const elapsedSec = Math.max(0, (now - bucket.lastRefillMs) / 1000);
  bucket.tokens = Math.min(opts.capacity, bucket.tokens + elapsedSec * opts.refillPerSec);
  bucket.lastRefillMs = now;

  if (bucket.tokens < cost) {
    tenantBuckets.set(opts.key, bucket);
    const deficit = cost - bucket.tokens;
    return {
      allowed: false,
      remaining: Math.floor(bucket.tokens),
      retryAfterSec: Math.max(1, Math.ceil(deficit / Math.max(0.01, opts.refillPerSec))),
    };
  }

  bucket.tokens -= cost;
  tenantBuckets.set(opts.key, bucket);
  return {
    allowed: true,
    remaining: Math.floor(bucket.tokens),
    retryAfterSec: 0,
  };
}

// Soft-Budget Anomaly Fuse & Cost Transparency Ledger (in-memory hot counters + milestone persistence)
export interface TenantUsageTelemetry {
  dateUtc: string;
  requestsToday: number;
  cacheHitsToday: number;
  estimatedSavedUsd: number;
  softUnitsUsed: number;
  softUnitDailyLimit: number;
  fuseTripped: boolean;
}

const usageHotMap = new Map<string, TenantUsageTelemetry>();

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getTenantQuotaMetrics(tenantId: string, limitUnits = 500): TenantUsageTelemetry {
  const today = getTodayUtc();
  const existing = usageHotMap.get(tenantId);
  if (!existing || existing.dateUtc !== today) {
    const fresh: TenantUsageTelemetry = {
      dateUtc: today,
      requestsToday: 0,
      cacheHitsToday: 0,
      estimatedSavedUsd: 0,
      softUnitsUsed: 0,
      softUnitDailyLimit: limitUnits,
      fuseTripped: false,
    };
    usageHotMap.set(tenantId, fresh);
    return fresh;
  }
  return existing;
}

export function recordTenantSoftUsage(
  tenantId: string,
  units: number,
  opts?: { cacheHit?: boolean; savedUsd?: number; dailyLimit?: number }
): { allowed: boolean; telemetry: TenantUsageTelemetry } {
  const telemetry = getTenantQuotaMetrics(tenantId, opts?.dailyLimit ?? 500);
  if (opts?.cacheHit) {
    telemetry.cacheHitsToday += 1;
    telemetry.estimatedSavedUsd = Number((telemetry.estimatedSavedUsd + (opts.savedUsd ?? 0.002)).toFixed(4));
    telemetry.requestsToday += 1;
    return { allowed: true, telemetry };
  }
  if (telemetry.softUnitsUsed + units > telemetry.softUnitDailyLimit) {
    telemetry.fuseTripped = true;
    return { allowed: false, telemetry };
  }
  telemetry.softUnitsUsed += units;
  telemetry.requestsToday += 1;
  return { allowed: true, telemetry };
}

// Semantic Response LRU Cache (Logic 75)
interface CachedResponseItem {
  value: string;
  providerUsed: string;
  expiresAt: number;
}

const SEMANTIC_CACHE_MAX = 400;
const semanticResponseCache = new Map<string, CachedResponseItem>();

function normalizeCachePromptKey(namespace: string, prompt: string): string {
  const norm = String(prompt || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const hash = crypto.createHash('sha256').update(`${namespace}::${norm}`).digest('hex');
  return hash;
}

export function getSemanticCachedResponse(
  namespace: string,
  prompt: string
): { value: string; providerUsed: string } | null {
  const key = normalizeCachePromptKey(namespace, prompt);
  const item = semanticResponseCache.get(key);
  if (!item) return null;
  if (item.expiresAt <= Date.now()) {
    semanticResponseCache.delete(key);
    return null;
  }
  // Refresh LRU order
  semanticResponseCache.delete(key);
  semanticResponseCache.set(key, item);
  return { value: item.value, providerUsed: item.providerUsed };
}

export function setSemanticCachedResponse(
  namespace: string,
  prompt: string,
  value: string,
  providerUsed: string,
  ttlMs = 10 * 60 * 1000
): void {
  if (!value || value.length > 48_000) return;
  const key = normalizeCachePromptKey(namespace, prompt);
  if (semanticResponseCache.size >= SEMANTIC_CACHE_MAX) {
    const oldestKey = semanticResponseCache.keys().next().value;
    if (oldestKey) semanticResponseCache.delete(oldestKey);
  }
  semanticResponseCache.set(key, {
    value,
    providerUsed,
    expiresAt: Date.now() + ttlMs,
  });
}

export function getSemanticCacheStats() {
  const now = Date.now();
  let active = 0;
  for (const [k, v] of semanticResponseCache.entries()) {
    if (v.expiresAt <= now) semanticResponseCache.delete(k);
    else active++;
  }
  return { activeEntries: active, maxEntries: SEMANTIC_CACHE_MAX };
}

// Logic 87: Ephemeral Demo Sandbox Quarantine & Expiry Check
export async function checkAndEnforceDemoSandboxExpiry(tenantId: string): Promise<{
  expired: boolean;
  expiresAt?: string;
}> {
  if (!tenantId.startsWith('demo_')) return { expired: false };
  const map = await readSharedCollection<Record<string, { expiresAtMs: number; createdAt: string }>>(
    'demo_sandboxes_registry',
    {}
  );
  const now = Date.now();
  const rec = map[tenantId];
  if (!rec) {
    const expiresAtMs = now + 24 * 60 * 60 * 1000;
    await mutateSharedCollection<Record<string, { expiresAtMs: number; createdAt: string }>>(
      'demo_sandboxes_registry',
      {},
      (cur) => {
        const next: Record<string, { expiresAtMs: number; createdAt: string }> = {};
        for (const [k, v] of Object.entries(cur || {})) {
          if (v && v.expiresAtMs > now) next[k] = v;
        }
        next[tenantId] = { expiresAtMs, createdAt: new Date(now).toISOString() };
        return next;
      }
    ).catch(() => {});
    return { expired: false, expiresAt: new Date(expiresAtMs).toISOString() };
  }
  return {
    expired: rec.expiresAtMs <= now,
    expiresAt: new Date(rec.expiresAtMs).toISOString(),
  };
}

// Logic 88: CSP Nonce Helper
export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

export function checkHttpSocketReference() {
  return Boolean(http && https);
}
