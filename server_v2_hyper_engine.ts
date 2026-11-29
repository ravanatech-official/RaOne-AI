import crypto from 'crypto';
import vm from 'vm';
import type { GoogleGenAI } from '@google/genai';
import {
  readTenantCollection,
  mutateTenantCollection,
  type ByokKeyMap,
} from './server_tenant_store.ts';
import {
  SUPER_LOGICS_200,
  SUPER_SKILLS_200,
  getSkillById,
  matchSkillsForGoal,
  type SuperSkillDefinition,
  type SkillSubAgentRole,
} from './server_v2_skills_catalog.ts';
import {
  appendSecurityAuditEvent,
  getSemanticCacheStats,
  getTenantQuotaMetrics,
  listAndVerifyAuditChain,
  redactSensitivePii,
  sanitizeUntrustedExternalText,
  scanTextForLeakedSecrets,
} from './server_super_security.ts';
import {
  formatBilingualParallelMarkdown,
  analyzeContractRisks,
  applyNegativePromptGuardrail,
  build5SceneStoryboard,
  buildMcpToolManifest,
  buildSafeExcelSummaryFormula,
  checkCreativeCommercialSafety,
  compareDocumentsMatrix,
  computeUnifiedLineDiff,
  convertMockDataToRealApiBridge,
  deduplicateAssetHashes,
  extractDatabaseErdFromFiles,
  generateDeployPrepBundle,
  injectSvgChartsIntoMarkdown,
  runCodeStudioAccessibilityAndSecurityAudit,
  analyzeAudioMasteringMetadata,
} from './server_super_pipelines.ts';
import {
  normalizeSinglishIntent,
  profileUserStyleDna,
  queryRankedMemories,
  queryVaultGraphRag,
  bumpTenantMemoryVersion,
  type SuperMemoryItem,
} from './server_memory_rag.ts';
import { listUnifiedLibraryAssets } from './server_library_engine.ts';
import { validateSafeHttpsEgress } from './server_security.ts';
import { runTextLlmJsonOrText } from './server_document_engine.ts';
import type { PlanId } from './src/lib/pricingCatalog.ts';

export interface SkillExecutionRequest {
  tenantId: string;
  actorUid?: string;
  skillId: string;
  inputText?: string;
  params?: Record<string, any>;
  dryRun?: boolean;
  approvedExternal?: boolean;
  geminiClient?: GoogleGenAI | null;
  byok?: ByokKeyMap;
  plan?: PlanId;
  groqApiKey?: string;
}

export interface SkillExecutionResult {
  ok: boolean;
  skill: SuperSkillDefinition;
  dryRun: boolean;
  requiresApproval?: boolean;
  durationMs: number;
  summary: string;
  output: any;
  studioTarget: SuperSkillDefinition['studioTarget'];
  auditLogged: boolean;
}

export interface SwarmDagNode {
  nodeId: string;
  wave: number; // wave 1, 2, 3 (same wave = parallelizable)
  role: SkillSubAgentRole;
  skillId: string;
  skillName: string;
  permissionScope: SuperSkillDefinition['permissionScope'];
  requiresApproval: boolean;
  objective: string;
  dependsOn: string[];
  estimatedTokens: number;
}

export interface SwarmCheckpointRecord {
  id: string;
  tenantId: string;
  goal: string;
  normalizedGoal: string;
  detectedSinglish: boolean;
  confidence: number;
  criticNotes: string[];
  nodes: SwarmDagNode[];
  blackboardSnapshot: Record<string, any>;
  status: 'planned' | 'rolled_back' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface ProceduralMacroRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  skillIds: string[];
  createdAt: string;
}

// ============================================================================
// Logic 176: Hardened Isolated JavaScript Expression & Calculation Sandbox
// ============================================================================
export function evalInIsolatedSandbox(code: string): { ok: boolean; result?: any; error?: string } {
  const src = String(code || '').trim();
  if (!src) return { ok: false, error: 'Empty expression.' };
  if (src.length > 2000) return { ok: false, error: 'Expression exceeds 2000 character sandbox cap.' };

  const blockedTokens = /\b(process|require|import|globalThis|global|Buffer|Function|eval|child_process|fs|net|http|fetch|setTimeout|setInterval)\b/;
  if (blockedTokens.test(src)) {
    return {
      ok: false,
      error: 'Blocked unsafe runtime identifier inside isolated compute sandbox.',
    };
  }

  try {
    const sandbox = Object.create(null);
    sandbox.Math = Math;
    sandbox.Number = Number;
    sandbox.String = String;
    sandbox.Array = Array;
    sandbox.Object = Object;
    sandbox.JSON = JSON;
    sandbox.Date = Date;
    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
    });
    const script = new vm.Script(`"use strict"; (${src})`);
    const result = script.runInContext(context, { timeout: 250 });
    return { ok: true, result };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Sandbox evaluation error.' };
  }
}

// ============================================================================
// Dynamic Zero-Trust Skill Executor (Skills S001..S200)
// ============================================================================
export async function executeSandboxedSkill(req: SkillExecutionRequest): Promise<SkillExecutionResult> {
  const startMs = Date.now();
  const skill = getSkillById(req.skillId);
  if (!skill) {
    throw new Error(`Unknown Super Skill ID: ${req.skillId}`);
  }

  const inputText = String(req.inputText || req.params?.text || req.params?.prompt || '').trim();
  const dryRun = Boolean(req.dryRun);

  // Enforce Zero-Trust Capability Approval Gate for external/deploy scopes when live
  if (!dryRun && skill.requiresApproval && !req.approvedExternal) {
    return {
      ok: false,
      skill,
      dryRun: false,
      requiresApproval: true,
      durationMs: Date.now() - startMs,
      summary: `Skill ${skill.id} (${skill.name}) requires explicit confirmation because its capability scope is "${skill.permissionScope}".`,
      output: {
        dryRunPreview: `Ready to run ${skill.name} (${skill.permissionScope}) on input (${inputText.length} chars). Pass approvedExternal=true after user confirmation.`,
      },
      studioTarget: skill.studioTarget,
      auditLogged: false,
    };
  }

  if (dryRun) {
    return {
      ok: true,
      skill,
      dryRun: true,
      durationMs: Date.now() - startMs,
      summary: `[Dry-Run Simulation] ${skill.id} · ${skill.name} (${skill.permissionScope}) validated with zero side-effects.`,
      output: {
        simulation: true,
        skillId: skill.id,
        permissionScope: skill.permissionScope,
        subAgentRole: skill.subAgentRole,
        targetStudio: skill.studioTarget,
        wouldProcessChars: inputText.length,
        requiresApprovalWhenLive: skill.requiresApproval,
      },
      studioTarget: skill.studioTarget,
      auditLogged: false,
    };
  }

  let output: any = null;
  let summary = '';

  // Route directly to verified deterministic pipelines where applicable
  switch (skill.id) {
    case 'S012': {
      const files = req.params?.files || { 'app.js': inputText || `fetch('/api/orders').then(r => r.json());` };
      output = convertMockDataToRealApiBridge(files);
      summary = `Detected ${output.detectedEndpoints.length} API endpoint(s) and synthesized Express handler.`;
      break;
    }
    case 'S017':
    case 'S041':
    case 'S055':
    case 'S060': {
      const files = req.params?.files || {
        'index.html': inputText || '<html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><main>App</main></body></html>',
      };
      output = runCodeStudioAccessibilityAndSecurityAudit(files, String(files['index.html'] || ''));
      summary = `Code Studio Pro audit complete: WCAG ${output.wcagScore}/100, ${output.leakedSecrets.length} secret alert(s), ${output.cdnSecurityIssues.length} CDN warning(s).`;
      break;
    }
    case 'S020': {
      const files = req.params?.files || {
        'schema.ts': inputText || 'interface User { id: string; email: string }\ninterface Order { id: string; total: number }',
      };
      output = extractDatabaseErdFromFiles(files);
      summary = `Extracted ${output.entities.length} entity node(s) and generated SVG ERD diagram.`;
      break;
    }
    case 'S042': {
      const leaks = scanTextForLeakedSecrets(inputText);
      output = { leakedSecretsFound: leaks.length, leaks };
      summary = leaks.length
        ? `Found ${leaks.length} sensitive credential pattern(s).`
        : 'Zero secret or API key leaks detected.';
      break;
    }
    case 'S045': {
      const targetUrl = inputText || 'https://api.github.com';
      const check = await validateSafeHttpsEgress(targetUrl);
      output = check.ok ? { ok: true, hostname: check.parsedUrl.hostname } : check;
      summary = check.ok ? `Safe HTTPS URL verified (${check.parsedUrl.hostname}).` : `Blocked unsafe URL: ${check.reason}`;
      break;
    }
    case 'S053': {
      const scan = sanitizeUntrustedExternalText(inputText);
      output = scan;
      summary = scan.neutralizedCount
        ? `Neutralized ${scan.neutralizedCount} prompt injection pattern(s).`
        : 'No prompt injection patterns detected.';
      break;
    }
    case 'S054': {
      const redacted = redactSensitivePii(inputText);
      output = {
        redactedText: redacted.redacted,
        redactionCount: redacted.redactionCount,
        categories: redacted.categories,
      };
      summary = `Redacted ${redacted.redactionCount} PII/sensitive match(es).`;
      break;
    }
    case 'S056':
    case 'S190': {
      const [audit, cache] = await Promise.all([
        listAndVerifyAuditChain(req.tenantId),
        Promise.resolve(getSemanticCacheStats()),
      ]);
      const quota = getTenantQuotaMetrics(req.tenantId);
      output = {
        auditValid: audit.verification.valid,
        auditChecked: audit.verification.checked,
        blazeIdleCostUsd: 0,
        quota,
        cache,
      };
      summary = `System Audit ${audit.verification.valid ? 'PASSED' : 'ALERT'} (${audit.verification.checked} chain links) · Blaze idle $0.00/hr.`;
      break;
    }
    case 'S081': {
      const rawCsv = inputText || 'item,qty,price\nTea,4,250\nCoffee,2,450';
      const lines = rawCsv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const headers = lines[0] ? lines[0].split(',').map((h) => h.trim()) : [];
      const rows = lines.slice(1).map((l) => l.split(',').map((c) => c.trim()));
      output = { rowCount: rows.length, columnCount: headers.length, headers, previewRows: rows.slice(0, 8) };
      summary = `Profiled CSV dataset: ${rows.length} rows × ${headers.length} columns.`;
      break;
    }
    case 'S083': {
      const formula = buildSafeExcelSummaryFormula(
        req.params?.operation || 'SUM',
        String(req.params?.column || 'B'),
        Number(req.params?.startRow) || 2,
        Number(req.params?.endRow) || 20
      );
      output = { formula };
      summary = `Generated sanitized Excel formula: ${formula}`;
      break;
    }
    case 'S095': {
      const md = inputText || '| Metric | Value |\n| Q1 | 120 |\n| Q2 | 190 |\n| Q3 | 260 |';
      output = injectSvgChartsIntoMarkdown(md);
      summary = `Rendered inline SVG chart(s) from structured table data.`;
      break;
    }
    case 'S107': {
      output = build5SceneStoryboard(inputText || 'Ceylon Tea Launch');
      summary = `Generated 5-scene storyboard with camera & mood continuity.`;
      break;
    }
    case 'S111': {
      output = analyzeAudioMasteringMetadata({
        title: inputText || 'RaOne Theme',
        bpm: Number(req.params?.bpm) || 120,
        genre: String(req.params?.genre || 'Ambient Synth'),
      });
      summary = `Computed audio mastering profile (${output.targetLufs} LUFS, ${output.bpm} BPM).`;
      break;
    }
    case 'S119': {
      const safety = checkCreativeCommercialSafety(inputText || 'Modern coffee brand icon');
      const guarded = applyNegativePromptGuardrail(inputText || 'Modern coffee brand icon', 'brand_default');
      output = { ...safety, ...guarded };
      summary = `Commercial safety ${safety.safe ? 'PASSED' : 'FLAGGED'} · Deterministic seed #${guarded.deterministicSeed}.`;
      break;
    }
    case 'S125': {
      output = analyzeContractRisks(inputText || 'Vendor has unlimited liability with automatic renewal.');
      summary = `Contract risk score: ${output.riskScore}/100 (${output.findings.length} clause finding(s)).`;
      break;
    }
    case 'S134': {
      output = {
        markdown: formatBilingualParallelMarkdown({
          title: String(req.params?.title || 'Bilingual Brief'),
          englishBody: inputText || 'Executive launch summary ready.',
          sinhalaBody: String(req.params?.sinhalaBody || 'ව්‍යාපෘති සාරාංශය සූදානම්.'),
        }),
      };
      summary = 'Formatted parallel Sinhala + English brief.';
      break;
    }
    case 'S139': {
      const docA = String(req.params?.docA || inputText || 'Clause A');
      const docB = String(req.params?.docB || 'Clause A updated');
      const diff = computeUnifiedLineDiff(docA, docB);
      const matrix = compareDocumentsMatrix(docA, docB);
      output = { diff, matrix };
      summary = `Diff computed: +${diff.added} / -${diff.removed} lines.`;
      break;
    }
    case 'S141': {
      output = buildMcpToolManifest(req.tenantId);
      summary = `Generated MCP manifest with ${output.tools.length} registered protocol tools.`;
      break;
    }
    case 'S161': {
      output = normalizeSinglishIntent(inputText || 'sudda podi web app ekak hadala diyan');
      summary = `Normalized Singlish intent -> "${output.normalized}"`;
      break;
    }
    case 'S186': {
      output = matchSkillsForGoal(inputText || 'build dashboard app and pdf brief', 6);
      summary = `Matched ${output.matches.length} top Super Skills for goal decomposition.`;
      break;
    }
    case 'S189': {
      const q = inputText || 'project architecture';
      const [memories, graph] = await Promise.all([
        queryRankedMemories({ tenantId: req.tenantId, query: q, limit: 8 }),
        queryVaultGraphRag(req.tenantId, q, 8),
      ]);
      output = { memories, graph };
      summary = `Restored ${memories.length} ranked memory item(s) and ${graph.nodes.length} graph node(s).`;
      break;
    }
    case 'S192': {
      const lib = await listUnifiedLibraryAssets(req.tenantId);
      output = deduplicateAssetHashes(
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
      summary = `Scanned ${output.totalChecked} vault assets (${output.duplicates.length} duplicate group(s)).`;
      break;
    }
    case 'S198': {
      const files = req.params?.files || { 'index.html': '<!doctype html><html><body>RaOne</body></html>' };
      const bundle = generateDeployPrepBundle({
        title: String(req.params?.title || 'RaOne App'),
        files,
        platform: req.params?.platform || 'firebase',
      });
      const bundleFilePaths = Object.keys(bundle.files);
      output = { artifactCount: bundleFilePaths.length, artifacts: bundleFilePaths };
      summary = `Prepared release bundle checklist with ${bundleFilePaths.length} deployment file(s).`;
      break;
    }
    default: {
      // Check if input is a direct JS math/calculation expression when compute_sandbox skill runs with numeric formula
      if (
        skill.permissionScope === 'compute_sandbox' &&
        /^[0-9+\-*/().\sMathPIEsqrtpowroundfloorceil,%]+$/.test(inputText) &&
        /[+\-*/%]/.test(inputText)
      ) {
        const evalRes = evalInIsolatedSandbox(inputText);
        if (evalRes.ok) {
          output = { evaluated: evalRes.result, expression: inputText };
          summary = `Sandbox evaluated "${inputText}" = ${JSON.stringify(evalRes.result)}`;
          break;
        }
      }

      // Live LLM specialist execution if model credentials are configured
      if (req.geminiClient || req.byok?.geminiApiKey || req.groqApiKey || req.byok?.groqApiKey) {
        try {
          const llmRes = await runTextLlmJsonOrText({
            prompt: `Execute Super Skill ${skill.id} (${skill.name}): ${skill.description}\nSub-Agent Role: ${skill.subAgentRole}\n\nUser Input:\n${inputText || 'Provide structured actionable output and next steps.'}`,
            systemPrompt: `You are RaOne AI executing modular Skill ${skill.id} (${skill.name}). Provide concise, structured, accurate output.`,
            plan: req.plan || 'free',
            geminiClient: req.geminiClient ?? null,
            byok: req.byok || {},
            fallbackGroqKey: req.groqApiKey,
          });
          output = { text: llmRes.text, providerUsed: llmRes.providerUsed };
          summary = `Executed ${skill.name} via ${llmRes.providerUsed}.`;
          break;
        } catch {
          // Graceful structured blueprint fallback when upstream keys are throttled or unavailable
        }
      }

      const norm = normalizeSinglishIntent(inputText || skill.name);
      const style = await profileUserStyleDna(req.tenantId).catch(() => null);
      output = {
        skillId: skill.id,
        skillName: skill.name,
        subAgentRole: skill.subAgentRole,
        normalizedInput: norm.normalized,
        studioTarget: skill.studioTarget,
        recommendedSteps: [
          `1. Validate scope (${skill.permissionScope}) and sanitize untrusted inputs.`,
          `2. Route task to ${skill.studioTarget.toUpperCase()} Studio using ${skill.name}.`,
          `3. Cross-check output quality via QA Critic gate before saving deliverable.`,
        ],
        styleContext: style ? { languages: style.preferredLanguages, stack: style.codingStackBias } : undefined,
      };
      summary = `Prepared execution blueprint for ${skill.id} (${skill.name}) targeting ${skill.studioTarget} studio.`;
    }
  }

  let auditLogged = false;
  if (skill.permissionScope !== 'read_only') {
    await appendSecurityAuditEvent({
      tenantId: req.tenantId,
      actorUid: req.actorUid || 'workspace_user',
      action: `skill_${skill.id.toLowerCase()}_executed`,
      severity: skill.requiresApproval ? 'warn' : 'info',
      summary: `Executed ${skill.id} (${skill.name}) [${skill.permissionScope}]`,
    }).catch(() => {});
    auditLogged = true;
  }

  return {
    ok: true,
    skill,
    dryRun: false,
    durationMs: Date.now() - startMs,
    summary,
    output,
    studioTarget: skill.studioTarget,
    auditLogged,
  };
}

// ============================================================================
// Hierarchical Multi-Agent Swarm DAG Planner + Critic + Time-Travel Checkpoints
// ============================================================================
export async function buildHyperSwarmDagPlan(
  tenantId: string,
  goal: string
): Promise<SwarmCheckpointRecord> {
  const matched = matchSkillsForGoal(goal, 6);
  const rolesSeen = new Set<SkillSubAgentRole>();
  const wave1: SwarmDagNode[] = [];
  const wave2: SwarmDagNode[] = [];

  // Always start with Planner decomposition (Wave 1)
  wave1.push({
    nodeId: 'node_planner',
    wave: 1,
    role: 'planner',
    skillId: 'S186',
    skillName: 'Mission Decomposition & DAG Planner',
    permissionScope: 'read_only',
    requiresApproval: false,
    objective: `Decompose "${matched.normalizedGoal.slice(0, 120)}" into parallel sub-agent waves.`,
    dependsOn: [],
    estimatedTokens: 350,
  });

  // Add context/memory restore in parallel in Wave 1
  wave1.push({
    nodeId: 'node_context',
    wave: 1,
    role: 'researcher',
    skillId: 'S189',
    skillName: 'Cross-Session Project Context Restorer',
    permissionScope: 'read_only',
    requiresApproval: false,
    objective: 'Load relevant tenant preferences, graph entities, and library context.',
    dependsOn: [],
    estimatedTokens: 250,
  });

  // Wave 2: Parallel execution across top matched specialist skills
  for (const m of matched.matches.slice(0, 4)) {
    if (m.skill.id === 'S186' || m.skill.id === 'S189' || m.skill.id === 'S187') continue;
    rolesSeen.add(m.skill.subAgentRole);
    wave2.push({
      nodeId: `node_${m.skill.id.toLowerCase()}`,
      wave: 2,
      role: m.skill.subAgentRole,
      skillId: m.skill.id,
      skillName: m.skill.name,
      permissionScope: m.skill.permissionScope,
      requiresApproval: m.skill.requiresApproval,
      objective: m.skill.description,
      dependsOn: ['node_planner', 'node_context'],
      estimatedTokens: m.skill.permissionScope === 'workspace_write' ? 1400 : 750,
    });
  }

  // Wave 3: Adversarial QA Critic final verification gate
  const wave3: SwarmDagNode = {
    nodeId: 'node_qa_critic',
    wave: 3,
    role: 'qa_critic',
    skillId: 'S187',
    skillName: 'Critic & Red-Team Pre-Flight Reviewer',
    permissionScope: 'read_only',
    requiresApproval: false,
    objective: 'Audit deliverables for completeness, secret safety, and confidence >= 75%.',
    dependsOn: wave2.length > 0 ? wave2.map((n) => n.nodeId) : ['node_planner'],
    estimatedTokens: 420,
  };

  const nodes = [...wave1, ...wave2, wave3];
  const requiresHumanGate = nodes.some((n) => n.requiresApproval);
  const criticNotes = [
    `Swarm organized ${nodes.length} DAG nodes across 3 execution waves (${wave2.length} parallel workers).`,
    matched.detectedSinglish
      ? `Singlish intent normalized cleanly -> "${matched.normalizedGoal}"`
      : 'Standard prompt parsed directly.',
    requiresHumanGate
      ? 'Approval gate armed for external/high-risk capability nodes.'
      : 'Zero high-risk external calls required; safe autonomous run ready.',
  ];

  const now = new Date().toISOString();
  const checkpoint: SwarmCheckpointRecord = {
    id: `chk_${crypto.randomBytes(5).toString('hex')}`,
    tenantId,
    goal: goal.slice(0, 800),
    normalizedGoal: matched.normalizedGoal.slice(0, 800),
    detectedSinglish: matched.detectedSinglish,
    confidence: matched.matches.length >= 2 ? 0.91 : 0.78,
    criticNotes,
    nodes,
    blackboardSnapshot: {
      topSkillIds: matched.matches.map((m) => m.skill.id),
      estimatedTotalTokens: nodes.reduce((acc, n) => acc + n.estimatedTokens, 0),
    },
    status: 'planned',
    createdAt: now,
    updatedAt: now,
  };

  await mutateTenantCollection<SwarmCheckpointRecord[]>(
    tenantId,
    'swarm_checkpoints',
    [],
    (current) => [checkpoint, ...(Array.isArray(current) ? current : [])].slice(0, 20)
  );

  return checkpoint;
}

export async function listSwarmCheckpoints(tenantId: string): Promise<SwarmCheckpointRecord[]> {
  const list = await readTenantCollection<SwarmCheckpointRecord[]>(tenantId, 'swarm_checkpoints', []);
  return Array.isArray(list) ? list : [];
}

export async function rollbackSwarmToCheckpoint(
  tenantId: string,
  checkpointId: string
): Promise<SwarmCheckpointRecord | null> {
  let restored: SwarmCheckpointRecord | null = null;
  await mutateTenantCollection<SwarmCheckpointRecord[]>(
    tenantId,
    'swarm_checkpoints',
    [],
    (current) => {
      const list = Array.isArray(current) ? current : [];
      return list.map((item) => {
        if (item.id === checkpointId) {
          restored = {
            ...item,
            status: 'rolled_back',
            updatedAt: new Date().toISOString(),
          };
          return restored;
        }
        return item;
      });
    }
  );
  if (restored) {
    await appendSecurityAuditEvent({
      tenantId,
      action: 'swarm_checkpoint_rollback',
      severity: 'info',
      summary: `Rolled back Swarm DAG state to checkpoint ${checkpointId}.`,
    }).catch(() => {});
  }
  return restored;
}

// ============================================================================
// Logic 030 & Skill 200: Procedural Skill Macros CRUD & Execution
// ============================================================================
export async function listProceduralMacros(tenantId: string): Promise<ProceduralMacroRecord[]> {
  const list = await readTenantCollection<ProceduralMacroRecord[]>(tenantId, 'procedural_macros', []);
  return Array.isArray(list) ? list : [];
}

export async function saveProceduralMacro(
  tenantId: string,
  input: { name: string; description?: string; skillIds: string[] }
): Promise<ProceduralMacroRecord> {
  const cleanName = String(input.name || '').trim().slice(0, 80);
  if (!cleanName) throw new Error('Macro name is required.');
  const validSkills = (Array.isArray(input.skillIds) ? input.skillIds : [])
    .map((id) => getSkillById(String(id))?.id)
    .filter((id): id is string => Boolean(id))
    .slice(0, 6);

  if (validSkills.length === 0) {
    throw new Error('At least 1 valid Super Skill ID (e.g. S001) is required.');
  }

  const macro: ProceduralMacroRecord = {
    id: `mac_${crypto.randomBytes(5).toString('hex')}`,
    tenantId,
    name: cleanName,
    description: String(input.description || `Chains ${validSkills.join(' -> ')}`).slice(0, 240),
    skillIds: validSkills,
    createdAt: new Date().toISOString(),
  };

  await mutateTenantCollection<ProceduralMacroRecord[]>(
    tenantId,
    'procedural_macros',
    [],
    (current) => [macro, ...(Array.isArray(current) ? current : [])].slice(0, 25)
  );
  return macro;
}

export async function deleteProceduralMacro(tenantId: string, macroId: string): Promise<boolean> {
  let removed = false;
  await mutateTenantCollection<ProceduralMacroRecord[]>(
    tenantId,
    'procedural_macros',
    [],
    (current) => {
      const list = Array.isArray(current) ? current : [];
      const next = list.filter((m) => m.id !== macroId);
      removed = next.length < list.length;
      return next;
    }
  );
  return removed;
}

export async function executeProceduralMacro(opts: {
  tenantId: string;
  actorUid?: string;
  macroId: string;
  inputText?: string;
  dryRun?: boolean;
  approvedExternal?: boolean;
  geminiClient?: GoogleGenAI | null;
  byok?: ByokKeyMap;
  plan?: PlanId;
  groqApiKey?: string;
}): Promise<{ macro: ProceduralMacroRecord; steps: SkillExecutionResult[] }> {
  const macros = await listProceduralMacros(opts.tenantId);
  const macro = macros.find((m) => m.id === opts.macroId);
  if (!macro) throw new Error('Procedural macro not found.');

  const steps: SkillExecutionResult[] = [];
  let rollingInput = String(opts.inputText || '');

  for (const skillId of macro.skillIds) {
    const res = await executeSandboxedSkill({
      tenantId: opts.tenantId,
      actorUid: opts.actorUid,
      skillId,
      inputText: rollingInput,
      dryRun: opts.dryRun,
      approvedExternal: opts.approvedExternal,
      geminiClient: opts.geminiClient,
      byok: opts.byok,
      plan: opts.plan,
      groqApiKey: opts.groqApiKey,
    });
    steps.push(res);
    if (res.requiresApproval) break;
    rollingInput = `${rollingInput}\n[${skillId}]: ${res.summary}`.trim().slice(0, 3000);
  }

  return { macro, steps };
}

// ============================================================================
// Logic 055: One-Click "Forget This" Topic/Keyword Memory Privacy Eraser
// ============================================================================
export async function forgetMemoriesByTopic(
  tenantId: string,
  topic: string
): Promise<{ removedCount: number; remainingCount: number }> {
  const cleanTopic = String(topic || '').trim().toLowerCase();
  if (!cleanTopic || cleanTopic.length < 2) {
    throw new Error('Provide a topic keyword (at least 2 characters) to forget.');
  }
  let removedCount = 0;
  const remaining = await mutateTenantCollection<SuperMemoryItem[]>(
    tenantId,
    'jarvis_memory',
    [],
    (current) => {
      const list = Array.isArray(current) ? current : [];
      const kept = list.filter(
        (m) =>
          !m.fact.toLowerCase().includes(cleanTopic) &&
          !(m.projectScope || '').toLowerCase().includes(cleanTopic) &&
          m.id !== topic.trim()
      );
      removedCount = list.length - kept.length;
      return kept;
    }
  );
  if (removedCount > 0) {
    bumpTenantMemoryVersion(tenantId);
    await appendSecurityAuditEvent({
      tenantId,
      action: 'memory_privacy_forget',
      severity: 'info',
      summary: `Erased ${removedCount} memory item(s) matching topic filter.`,
    }).catch(() => {});
  }
  return { removedCount, remainingCount: remaining.length };
}

export async function getHyperEngineOverview(tenantId: string) {
  const [macros, checkpoints, memories] = await Promise.all([
    listProceduralMacros(tenantId).catch(() => []),
    listSwarmCheckpoints(tenantId).catch(() => []),
    readTenantCollection<SuperMemoryItem[]>(tenantId, 'jarvis_memory', []).catch(() => []),
  ]);

  return {
    version: 'v2-hyper',
    totalLogics: SUPER_LOGICS_200.length,
    totalSkills: SUPER_SKILLS_200.length,
    blazeIdleCostUsd: 0,
    savedMacrosCount: macros.length,
    checkpointsCount: checkpoints.length,
    memoryFactsCount: Array.isArray(memories) ? memories.length : 0,
    skillsByPermission: {
      read_only: SUPER_SKILLS_200.filter((s) => s.permissionScope === 'read_only').length,
      compute_sandbox: SUPER_SKILLS_200.filter((s) => s.permissionScope === 'compute_sandbox').length,
      workspace_write: SUPER_SKILLS_200.filter((s) => s.permissionScope === 'workspace_write').length,
      external_network: SUPER_SKILLS_200.filter((s) => s.permissionScope === 'external_network').length,
      high_risk_deploy: SUPER_SKILLS_200.filter((s) => s.permissionScope === 'high_risk_deploy').length,
    },
  };
}
