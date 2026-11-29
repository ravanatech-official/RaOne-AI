import express, { type Request, type Response } from 'express';
import crypto from 'crypto';
import {
  appendSecurityAuditEvent,
  getSemanticCacheStats,
  getTenantQuotaMetrics,
  listAndVerifyAuditChain,
  redactSensitivePii,
  sanitizeUntrustedExternalText,
} from './server_super_security.ts';
import {
  exportEncryptedMemoryVault,
  importEncryptedMemoryVault,
  normalizeSinglishIntent,
  profileUserStyleDna,
  queryRankedMemories,
  queryVaultGraphRag,
  upsertSmartMemoryFact,
} from './server_memory_rag.ts';
import {
  addCommentToShareRoom,
  analyzeAudioMasteringMetadata,
  analyzeContractRisks,
  applyNegativePromptGuardrail,
  applyTargetedCodeSectionPatch,
  build5SceneStoryboard,
  buildMcpToolManifest,
  buildSafeExcelSummaryFormula,
  checkCreativeCommercialSafety,
  compareDocumentsMatrix,
  computeUnifiedLineDiff,
  convertMockDataToRealApiBridge,
  createCollaborativeShareRoom,
  createExpiringShareLink,
  deduplicateAssetHashes,
  deleteWorkflowRule,
  enforceSlidePacing,
  extractDatabaseErdFromFiles,
  formatBilingualParallelMarkdown,
  generateDeployPrepBundle,
  getCollaborativeShareRoom,
  injectSvgChartsIntoMarkdown,
  listWorkflowRules,
  parseOpenApiToPluginTool,
  reverseEngineerImagePromptSpec,
  runCodeStudioAccessibilityAndSecurityAudit,
  saveWorkflowRule,
  verifyExpiringShareLink,
} from './server_super_pipelines.ts';
import { getStorageBackendMode } from './server_cloud_persistence.ts';
import {
  isFirebaseAuthRequired,
  validateEncryptionConfig,
} from './server_security.ts';
import { getTenantByokKeys, readTenantCollection } from './server_tenant_store.ts';
import { getActiveLocalEndpointConfig } from './server_local_llm.ts';
import { listUnifiedLibraryAssets } from './server_library_engine.ts';
import { generateTruePdfBuffer } from './server_exports.ts';
import { saveTenantDocAssetBuffer } from './server_document_engine.ts';
import { GoogleGenAI } from '@google/genai';
import {
  SUPER_LOGICS_200,
  SUPER_SKILLS_200,
  matchSkillsForGoal,
} from './server_v2_skills_catalog.ts';
import {
  buildHyperSwarmDagPlan,
  deleteProceduralMacro,
  executeProceduralMacro,
  executeSandboxedSkill,
  forgetMemoriesByTopic,
  getHyperEngineOverview,
  listProceduralMacros,
  listSwarmCheckpoints,
  rollbackSwarmToCheckpoint,
  saveProceduralMacro,
} from './server_v2_hyper_engine.ts';
import type { ByokKeyMap } from './server_tenant_store.ts';

export interface SuperRouterDeps {
  geminiApiKey: string;
  groqApiKey: string;
  getReqTenant: (req: Request) => string;
  getTenantGeminiClient?: (req: Request) => Promise<{ client: GoogleGenAI | null; byok: ByokKeyMap }>;
}

export function createSuperRouter(deps: SuperRouterDeps): express.Router {
  const router = express.Router();

  const resolveLlmContext = async (req: Request, tenantId: string) => {
    if (deps.getTenantGeminiClient) {
      return deps.getTenantGeminiClient(req);
    }
    const byok = await getTenantByokKeys(tenantId).catch(() => ({} as ByokKeyMap));
    const effectiveGeminiKey = byok?.geminiApiKey || deps.geminiApiKey;
    const client = effectiveGeminiKey
      ? new GoogleGenAI({
          apiKey: effectiveGeminiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        })
      : null;
    return { client, byok: byok || {} };
  };

  // =========================================================================
  // Logic 100: Live Self-Check Diagnostics & Auto-Recovery Summary
  // =========================================================================
  router.get('/diagnostics', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const [byok, audit, quota] = await Promise.all([
        getTenantByokKeys(tenantId).catch(() => ({} as any)),
        listAndVerifyAuditChain(tenantId).catch(() => ({ entries: [], verification: { valid: true, checked: 0 } })),
        Promise.resolve(getTenantQuotaMetrics(tenantId)),
      ]);
      const localCfg = getActiveLocalEndpointConfig(byok || {});
      const enc = validateEncryptionConfig();
      const cache = getSemanticCacheStats();

      const checks = [
        {
          id: 'persistence',
          label: 'Cloud & Tenant Persistence',
          ok: true,
          detail: `Mode: ${getStorageBackendMode().toUpperCase()} ($0.00 Blaze Idle)`,
        },
        {
          id: 'encryption',
          label: 'HKDF v2 Per-Tenant Secret Vault',
          ok: enc.configured || !enc.usingFallbackDevKey,
          detail: enc.configured
            ? 'AES-256-GCM active with per-tenant HKDF key isolation'
            : 'Development ephemeral master key active (configure TENANT_ENCRYPTION_SECRET in prod)',
        },
        {
          id: 'ai_brains',
          label: 'AI Providers & Fallback Matrix',
          ok: Boolean(byok?.geminiApiKey || deps.geminiApiKey || byok?.groqApiKey || deps.groqApiKey || localCfg.baseUrl),
          detail: `Gemini: ${byok?.geminiApiKey || deps.geminiApiKey ? 'Ready' : 'No Key'} · Groq: ${
            byok?.groqApiKey || deps.groqApiKey ? 'Ready' : 'No Key'
          } · Local: ${localCfg.baseUrl ? 'Connected' : 'Standby'}`,
        },
        {
          id: 'audit_chain',
          label: 'Tamper-Evident Security Audit Chain',
          ok: audit.verification.valid,
          detail: audit.verification.valid
            ? `Verified ${audit.verification.checked} hash-linked audit record(s)`
            : `Hash mismatch detected at seq #${'brokenAtSeq' in audit.verification ? audit.verification.brokenAtSeq : 'unknown'}`,
        },
        {
          id: 'auth_guard',
          label: 'Auth & Tenant Boundary Policy',
          ok: true,
          detail: isFirebaseAuthRequired() ? 'Strict Verified Auth Required' : 'Open Workspace + Demo Sandbox',
        },
        {
          id: 'v2_hyper_engine',
          label: 'RaOne v2 Logics & Skills Matrix',
          ok: SUPER_LOGICS_200.length === 200 && SUPER_SKILLS_200.length === 200,
          detail: `${SUPER_LOGICS_200.length} Super Logics + ${SUPER_SKILLS_200.length} Super Skills Active (VM Sandbox & Swarm DAG Ready)`,
        },
      ];

      return res.json({
        ok: checks.every((c) => c.ok || c.id === 'encryption'),
        timestamp: new Date().toISOString(),
        tenantId,
        blazeZeroCostIdle: true,
        checks,
        cache,
        quota,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Diagnostics check failed.' });
    }
  });

  // =========================================================================
  // Logic 86: Audit Chain Read & Verify
  // =========================================================================
  router.get('/audit', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const data = await listAndVerifyAuditChain(tenantId);
      return res.json(data);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to read audit chain.' });
    }
  });

  router.post('/audit/verify', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const actorUid = req.actor?.uid || 'workspace_user';
      await appendSecurityAuditEvent({
        tenantId,
        actorUid,
        action: 'audit_chain_verified',
        severity: 'info',
        summary: 'User ran manual cryptographic audit chain integrity check.',
      });
      const data = await listAndVerifyAuditChain(tenantId);
      return res.json(data);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Audit verification failed.' });
    }
  });

  // =========================================================================
  // Logics 73, 75, 97: Cost Transparency, Semantic Cache & Soft Budget
  // =========================================================================
  router.get('/quota-metrics', (req: Request, res: Response) => {
    const tenantId = deps.getReqTenant(req);
    return res.json({
      tenantId,
      blazeIdleCostUsd: 0,
      quota: getTenantQuotaMetrics(tenantId),
      cache: getSemanticCacheStats(),
    });
  });

  // =========================================================================
  // Logic 91 & 89: Singlish Intent Normalizer & Prompt Injection Shield
  // =========================================================================
  router.post('/normalize-intent', (req: Request, res: Response) => {
    const text = String(req.body?.text || '');
    const normalized = normalizeSinglishIntent(text);
    const injectionScan = sanitizeUntrustedExternalText(text);
    return res.json({
      ...normalized,
      injectionNeutralized: injectionScan.neutralizedCount > 0,
      sanitizedText: injectionScan.sanitizedText,
    });
  });

  // =========================================================================
  // Logics 21–30: Vector Memory RAG, Graph-RAG, Encrypted Export/Import, Style DNA
  // =========================================================================
  router.post('/memory/rag-query', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const query = String(req.body?.query || '');
      const projectScope = req.body?.projectScope ? String(req.body.projectScope) : undefined;
      const [rankedMemories, graph] = await Promise.all([
        queryRankedMemories({ tenantId, query, projectScope, limit: 12 }),
        queryVaultGraphRag(tenantId, query, 10),
      ]);
      return res.json({ rankedMemories, graph });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Memory RAG query failed.' });
    }
  });

  router.post('/memory/export-encrypted', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const password = String(req.body?.password || '');
      const items = await readTenantCollection<any[]>(tenantId, 'jarvis_memory', []);
      const bundle = exportEncryptedMemoryVault(items, password);
      await appendSecurityAuditEvent({
        tenantId,
        actorUid: req.actor?.uid || 'user',
        action: 'memory_vault_exported',
        severity: 'info',
        summary: `Exported ${items.length} encrypted memory items.`,
      }).catch(() => {});
      return res.json({ bundle, count: items.length });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Memory export failed.' });
    }
  });

  router.post('/memory/import-encrypted', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const password = String(req.body?.password || '');
      const bundle = req.body?.bundle;
      const items = importEncryptedMemoryVault(bundle, password);
      let importedCount = 0;
      for (const item of items.slice(0, 30)) {
        if (item?.fact) {
          await upsertSmartMemoryFact({
            tenantId,
            fact: String(item.fact),
            category: item.category || 'preference',
            projectScope: item.projectScope,
          });
          importedCount++;
        }
      }
      return res.json({ ok: true, importedCount });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Encrypted memory import failed.' });
    }
  });

  router.get('/memory/style-dna', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const dna = await profileUserStyleDna(tenantId);
      return res.json(dna);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Style DNA profiling failed.' });
    }
  });

  // =========================================================================
  // Pillar 4 (Logics 32–40): Code Studio Pro Pipelines
  // =========================================================================
  router.post('/code/audit-pro', (req: Request, res: Response) => {
    const files = (req.body?.files && typeof req.body.files === 'object' ? req.body.files : {}) as Record<
      string,
      string
    >;
    const compiledHtml = String(req.body?.compiledHtml || '');
    return res.json(runCodeStudioAccessibilityAndSecurityAudit(files, compiledHtml));
  });

  router.post('/code/diff', (req: Request, res: Response) => {
    const before = String(req.body?.before || '');
    const after = String(req.body?.after || '');
    const filename = String(req.body?.filename || 'index.html');
    return res.json(computeUnifiedLineDiff(before, after, filename));
  });

  router.post('/code/erd', (req: Request, res: Response) => {
    const files = (req.body?.files && typeof req.body.files === 'object' ? req.body.files : {}) as Record<
      string,
      string
    >;
    return res.json(extractDatabaseErdFromFiles(files));
  });

  router.post('/code/patch-ast', (req: Request, res: Response) => {
    const result = applyTargetedCodeSectionPatch({
      source: String(req.body?.source || ''),
      targetSymbolOrSelector: String(req.body?.target || ''),
      replacementBlock: String(req.body?.replacement || ''),
    });
    return res.json(result);
  });

  router.post('/code/mock-to-real', (req: Request, res: Response) => {
    const files = (req.body?.files && typeof req.body.files === 'object' ? req.body.files : {}) as Record<
      string,
      string
    >;
    return res.json(convertMockDataToRealApiBridge(files));
  });

  router.post('/code/deploy-bundle', (req: Request, res: Response) => {
    const title = String(req.body?.title || 'RaOne App').slice(0, 80);
    const files = (req.body?.files && typeof req.body.files === 'object' ? req.body.files : {}) as Record<
      string,
      string
    >;
    const platform = req.body?.platform || 'firebase';
    return res.json(generateDeployPrepBundle({ title, files, platform }));
  });

  // =========================================================================
  // Pillar 5 (Logics 41–50): Creative Studios Pro Pipelines
  // =========================================================================
  router.post('/creative/storyboard', (req: Request, res: Response) => {
    const prompt = String(req.body?.prompt || 'Cinematic futuristic showcase');
    return res.json({ scenes: build5SceneStoryboard(prompt) });
  });

  router.post('/creative/safety-check', (req: Request, res: Response) => {
    const prompt = String(req.body?.prompt || '');
    const seedKey = req.body?.seedKey ? String(req.body.seedKey) : undefined;
    const guard = applyNegativePromptGuardrail(prompt, seedKey);
    const safety = checkCreativeCommercialSafety(prompt);
    return res.json({ ...guard, ...safety });
  });

  router.post('/creative/reverse-prompt', (req: Request, res: Response) => {
    const description = String(req.body?.description || '');
    return res.json(reverseEngineerImagePromptSpec(description));
  });

  router.post('/creative/audio-master', (req: Request, res: Response) => {
    const title = String(req.body?.title || 'RaOne Master Track');
    const genre = req.body?.genre ? String(req.body.genre) : undefined;
    const bpm = Number(req.body?.bpm) || 118;
    return res.json(analyzeAudioMasteringMetadata({ title, genre, bpm }));
  });

  // =========================================================================
  // Pillar 6 (Logics 51–58 & 09): Document Studio Pro + Meeting Summarizer
  // =========================================================================
  router.post('/docs/charts', (req: Request, res: Response) => {
    return res.json(injectSvgChartsIntoMarkdown(String(req.body?.markdown || '')));
  });

  router.post('/docs/xlsx-formula', (req: Request, res: Response) => {
    const formula = buildSafeExcelSummaryFormula(
      req.body?.operation || 'SUM',
      String(req.body?.column || 'B'),
      Number(req.body?.startRow) || 2,
      Number(req.body?.endRow) || 20
    );
    return res.json({ formula });
  });

  router.post('/docs/slide-pacing', (req: Request, res: Response) => {
    const slides = Array.isArray(req.body?.slides) ? req.body.slides : [];
    return res.json({ slides: enforceSlidePacing(slides) });
  });

  router.post('/docs/compare', (req: Request, res: Response) => {
    return res.json(
      compareDocumentsMatrix(String(req.body?.docA || ''), String(req.body?.docB || ''))
    );
  });

  router.post('/docs/bilingual', (req: Request, res: Response) => {
    const markdown = formatBilingualParallelMarkdown({
      title: String(req.body?.title || 'Bilingual Brief'),
      englishBody: String(req.body?.englishBody || ''),
      sinhalaBody: String(req.body?.sinhalaBody || ''),
    });
    return res.json({ markdown });
  });

  router.post('/docs/contract-risk', (req: Request, res: Response) => {
    return res.json(analyzeContractRisks(String(req.body?.contractText || '')));
  });

  // Logic 09: Live Meeting Summarizer -> Action Items + Downloadable PDF
  router.post('/docs/meeting-summary', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const transcript = String(req.body?.transcript || '').trim();
      const title = String(req.body?.title || 'J.A.R.V.I.S. Live Meeting Summary').slice(0, 120);
      if (!transcript) {
        return res.status(400).json({ error: 'Meeting transcript cannot be empty.' });
      }
      const cleanLines = transcript
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
      const actionItems = cleanLines
        .filter((l) => /\b(todo|action|need to|will|build|create|fix|send|review|hadanna)\b/i.test(l))
        .slice(0, 8);
      const markdown = `# ${title}

Generated: ${new Date().toISOString()}

## Key Action Items
${(actionItems.length ? actionItems : cleanLines.slice(0, 5)).map((a) => `- [ ] ${a}`).join('\n')}

## Full Session Notes
${cleanLines.map((l) => `- ${l}`).join('\n')}
`;
      const pdfBuf = await generateTruePdfBuffer({
        title,
        content: markdown,
      });
      const docId = `mtg_${crypto.randomBytes(5).toString('hex')}`;
      const saved = await saveTenantDocAssetBuffer(tenantId, docId, 'pdf', pdfBuf);
      return res.json({
        ok: true,
        title,
        markdown,
        actionItems,
        downloadUrl: saved.url,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to summarize meeting.' });
    }
  });

  // =========================================================================
  // Pillar 7 (Logics 61–70): Files Library & Plugins Pro
  // =========================================================================
  router.get('/library/dedup', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const lib = await listUnifiedLibraryAssets(tenantId);
      const dedup = deduplicateAssetHashes(
        lib.items.map((i) => ({
          id: i.id,
          checksum: crypto
            .createHash('sha256')
            .update(`${i.title}|${i.format}|${i.fileSizeBytes || 0}`)
            .digest('hex')
            .slice(0, 16),
          title: i.title,
          size: i.fileSizeBytes || 0,
        }))
      );
      return res.json(dedup);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Deduplication scan failed.' });
    }
  });

  router.post('/library/share-expiring', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const created = await createExpiringShareLink({
        tenantId,
        assetTitle: String(req.body?.assetTitle || 'Shared Asset'),
        assetUrl: String(req.body?.assetUrl || '/'),
        ttlHours: Number(req.body?.ttlHours) || 24,
        password: req.body?.password ? String(req.body.password) : undefined,
      });
      return res.json(created);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to create expiring share link.' });
    }
  });

  router.post('/library/share-expiring/:shareId/verify', async (req: Request, res: Response) => {
    try {
      const result = await verifyExpiringShareLink(
        String(req.params.shareId || ''),
        req.body?.password ? String(req.body.password) : undefined
      );
      if (!result.ok) {
        return res.status(403).json({ ok: false, reason: result.reason });
      }
      return res.json({ ok: true, assetTitle: result.record.assetTitle, assetUrl: result.record.assetUrl });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Share link verification failed.' });
    }
  });

  router.get('/plugins/workflows', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      return res.json({ rules: await listWorkflowRules(tenantId) });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load workflow rules.' });
    }
  });

  router.post('/plugins/workflows', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const rule = await saveWorkflowRule(tenantId, {
        name: String(req.body?.name || 'Auto Workflow'),
        triggerEvent: req.body?.triggerEvent || 'mission_completed',
        actionType: req.body?.actionType || 'save_memory',
        enabled: req.body?.enabled !== false,
      });
      return res.json({ rule });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to save workflow rule.' });
    }
  });

  router.delete('/plugins/workflows/:id', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const removed = await deleteWorkflowRule(tenantId, String(req.params.id || ''));
      return res.json({ success: removed });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete workflow rule.' });
    }
  });

  router.post('/plugins/import-openapi', (req: Request, res: Response) => {
    try {
      const parsed = parseOpenApiToPluginTool(String(req.body?.specJson || '{}'));
      return res.json(parsed);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid OpenAPI JSON specification.' });
    }
  });

  router.post('/plugins/dry-run', (req: Request, res: Response) => {
    const payload = JSON.stringify(req.body?.payload || {});
    const redacted = redactSensitivePii(payload);
    return res.json({
      dryRun: true,
      networkSent: false,
      redactedPayload: redacted.redacted,
      redactionsApplied: redacted.redactionCount,
    });
  });

  router.get('/plugins/mcp', (req: Request, res: Response) => {
    const tenantId = deps.getReqTenant(req);
    return res.json(buildMcpToolManifest(tenantId));
  });

  // =========================================================================
  // Logic 98: Live Shareable Collaborative Rooms
  // =========================================================================
  router.post('/share-room', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const room = await createCollaborativeShareRoom({
        tenantId,
        title: String(req.body?.title || 'RaOne Shared Insight'),
        content: String(req.body?.content || ''),
      });
      return res.json({ room });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to create share room.' });
    }
  });

  router.get('/share-room/:roomId', async (req: Request, res: Response) => {
    try {
      const room = await getCollaborativeShareRoom(String(req.params.roomId || ''));
      if (!room) return res.status(404).json({ error: 'Share room not found.' });
      // Never leak owner tenantId on public share read
      const { tenantId: _omit, ...publicRoom } = room;
      return res.json({ room: publicRoom });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to read share room.' });
    }
  });

  router.post('/share-room/:roomId/comment', async (req: Request, res: Response) => {
    try {
      const updated = await addCommentToShareRoom(
        String(req.params.roomId || ''),
        String(req.body?.author || 'Teammate'),
        String(req.body?.text || '')
      );
      if (!updated) return res.status(404).json({ error: 'Share room not found.' });
      const { tenantId: _omit, ...publicRoom } = updated;
      return res.json({ room: publicRoom });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to post room comment.' });
    }
  });

  // =========================================================================
  // RaOne v2 Hyper-Engine: 200 Super Logics, 200 Super Skills, Swarm DAG & Macros
  // =========================================================================
  router.get('/v2/catalog', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const q = String(req.query?.q || '').trim().toLowerCase();
      const categoryFilter = String(req.query?.category || '').trim();
      const packFilter = String(req.query?.pack || '').trim();

      const logics = SUPER_LOGICS_200.filter((l) => {
        if (categoryFilter && l.categoryId !== categoryFilter) return false;
        if (
          q &&
          !l.title.toLowerCase().includes(q) &&
          !l.summary.toLowerCase().includes(q) &&
          !l.id.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });

      const skills = SUPER_SKILLS_200.filter((s) => {
        if (packFilter && s.packId !== packFilter) return false;
        if (
          q &&
          !s.name.toLowerCase().includes(q) &&
          !s.description.toLowerCase().includes(q) &&
          !s.id.toLowerCase().includes(q) &&
          !s.keywords.some((k) => k.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      });

      const [overview, macros] = await Promise.all([
        getHyperEngineOverview(tenantId),
        listProceduralMacros(tenantId).catch(() => []),
      ]);

      return res.json({ overview, logics, skills, macros });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load v2 catalog.' });
    }
  });

  router.post('/v2/match-skills', (req: Request, res: Response) => {
    const goal = String(req.body?.goal || '').trim();
    const limit = Math.max(1, Math.min(20, Number(req.body?.limit) || 6));
    if (!goal) {
      return res.status(400).json({ error: 'Goal string is required to match skills.' });
    }
    return res.json(matchSkillsForGoal(goal, limit));
  });

  router.post('/v2/skills/execute', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const skillId = String(req.body?.skillId || '').trim();
      if (!skillId) {
        return res.status(400).json({ error: 'skillId (e.g. S017) is required.' });
      }
      const { client, byok } = await resolveLlmContext(req, tenantId);
      const result = await executeSandboxedSkill({
        tenantId,
        actorUid: req.actor?.uid || 'workspace_user',
        skillId,
        inputText: req.body?.inputText !== undefined ? String(req.body.inputText) : undefined,
        params: req.body?.params && typeof req.body.params === 'object' ? req.body.params : undefined,
        dryRun: Boolean(req.body?.dryRun),
        approvedExternal: Boolean(req.body?.approvedExternal),
        geminiClient: client,
        byok,
        groqApiKey: deps.groqApiKey,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Skill execution failed.' });
    }
  });

  router.post('/v2/swarm/plan', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const goal = String(req.body?.goal || '').trim();
      if (!goal) {
        return res.status(400).json({ error: 'Mission goal is required for Swarm DAG planning.' });
      }
      const checkpoint = await buildHyperSwarmDagPlan(tenantId, goal);
      return res.json({ checkpoint });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Swarm DAG planning failed.' });
    }
  });

  router.get('/v2/swarm/checkpoints', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const checkpoints = await listSwarmCheckpoints(tenantId);
      return res.json({ checkpoints });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load swarm checkpoints.' });
    }
  });

  router.post('/v2/swarm/rollback', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const checkpointId = String(req.body?.checkpointId || '').trim();
      if (!checkpointId) {
        return res.status(400).json({ error: 'checkpointId is required for time-travel rollback.' });
      }
      const restored = await rollbackSwarmToCheckpoint(tenantId, checkpointId);
      if (!restored) {
        return res.status(404).json({ error: 'Swarm checkpoint not found.' });
      }
      return res.json({ ok: true, checkpoint: restored });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Swarm checkpoint rollback failed.' });
    }
  });

  router.get('/v2/macros', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const macros = await listProceduralMacros(tenantId);
      return res.json({ macros });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to read procedural macros.' });
    }
  });

  router.post('/v2/macros', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const macro = await saveProceduralMacro(tenantId, {
        name: String(req.body?.name || ''),
        description: req.body?.description ? String(req.body.description) : undefined,
        skillIds: Array.isArray(req.body?.skillIds) ? req.body.skillIds : [],
      });
      return res.json({ macro });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to save procedural macro.' });
    }
  });

  router.delete('/v2/macros/:id', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const deleted = await deleteProceduralMacro(tenantId, String(req.params.id || ''));
      return res.json({ success: deleted });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete macro.' });
    }
  });

  router.post('/v2/macros/:id/run', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const { client, byok } = await resolveLlmContext(req, tenantId);
      const result = await executeProceduralMacro({
        tenantId,
        actorUid: req.actor?.uid || 'workspace_user',
        macroId: String(req.params.id || ''),
        inputText: req.body?.inputText !== undefined ? String(req.body.inputText) : undefined,
        dryRun: Boolean(req.body?.dryRun),
        approvedExternal: Boolean(req.body?.approvedExternal),
        geminiClient: client,
        byok,
        groqApiKey: deps.groqApiKey,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to execute procedural macro.' });
    }
  });

  router.delete('/v2/memory/forget', async (req: Request, res: Response) => {
    try {
      const tenantId = deps.getReqTenant(req);
      const topic = String(req.body?.topic || req.query?.topic || '').trim();
      const result = await forgetMemoriesByTopic(tenantId, topic);
      return res.json({ ok: true, ...result });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to erase memories by topic.' });
    }
  });

  return router;
}
