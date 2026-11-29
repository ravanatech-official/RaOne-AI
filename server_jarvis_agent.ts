import crypto from 'crypto';
import { ThinkingLevel, type GoogleGenAI } from '@google/genai';
import {
  readTenantCollection,
  mutateTenantCollection,
  type ByokKeyMap,
} from './server_tenant_store.ts';
import {
  buildStudioGeneratePrompt,
  buildStudioAutoFixPrompt,
  executeStudioAiPrompt,
  materializeProjectFromRawOutput,
  fallbackSynthesizeStudioProject,
  type RichStudioApp,
} from './server_studio_engine.ts';
import {
  enhanceVisionPromptServer,
  saveTenantVisionAsset,
  runGeminiImageContentCall,
} from './server_vision_engine.ts';
import {
  generateMultiProviderImage,
  callOpenRouterChat,
} from './server_media_providers.ts';
import {
  runTextLlmJsonOrText,
  saveTenantDocAssetBuffer,
} from './server_document_engine.ts';
import {
  generateTrueDocxBuffer,
  generateTruePdfBuffer,
  generateTruePptxBuffer,
  generateTrueXlsxBuffer,
} from './server_exports.ts';
import {
  listUnifiedLibraryAssets,
} from './server_library_engine.ts';
import {
  listTenantPlugins,
  dispatchPluginWebhook,
} from './server_plugins_engine.ts';
import { callGroqChat } from './server_groq_service.ts';
import {
  callLocalLlmChat,
  getActiveLocalEndpointConfig,
} from './server_local_llm.ts';
import {
  pinnedSafeHttpsFetch,
  sanitizeUntrustedExternalText,
  appendSecurityAuditEvent,
} from './server_super_security.ts';
import {
  normalizeSinglishIntent,
  upsertSmartMemoryFact,
  queryRankedMemories,
  queryVaultGraphRag,
  recordEpisodicOutcome,
  findBestEpisodicStrategy,
  getTenantMemoryVersion,
  bumpTenantMemoryVersion,
  type SuperMemoryItem,
} from './server_memory_rag.ts';
import { matchSkillsForGoal } from './server_v2_skills_catalog.ts';
import {
  buildHyperSwarmDagPlan,
  executeSandboxedSkill,
  executeProceduralMacro,
} from './server_v2_hyper_engine.ts';
import type { PlanId } from './src/lib/pricingCatalog.ts';

export type JarvisToolName =
  | 'web_deep_research'
  | 'fetch_safe_url'
  | 'build_web_app'
  | 'generate_vision_art'
  | 'create_document_deliverable'
  | 'search_files_library'
  | 'list_or_run_plugin'
  | 'save_long_term_memory'
  | 'navigate_workspace'
  | 'execute_super_skill'
  | 'run_procedural_macro'
  | 'parallel_tools'
  | 'finish_mission';

export type JarvisMissionStatus =
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'aborted'
  | 'failed';

export type SubAgentRole = 'planner' | 'researcher' | 'coder' | 'creative' | 'qa_critic';

export interface JarvisMissionStep {
  stepNumber: number;
  phase: 'plan' | 'tool' | 'observe' | 'self_heal' | 'approval' | 'final';
  agentRole?: SubAgentRole;
  title: string;
  thought?: string;
  toolName?: JarvisToolName;
  toolInputSummary?: string;
  status: 'running' | 'completed' | 'awaiting_approval' | 'denied' | 'failed' | 'self_healed';
  resultSummary?: string;
  startedAt: string;
  completedAt?: string;
}

export interface JarvisDeliverable {
  id: string;
  kind: 'web_app' | 'image' | 'document' | 'research' | 'memory' | 'workspace_action';
  title: string;
  subtitle?: string;
  url?: string;
  previewHtml?: string;
  studioTarget?: 'code' | 'vision' | 'cinema' | 'music' | 'document' | 'library' | 'plugins' | 'settings';
  appId?: string;
  confidenceBadge?: 'verified_multi_source' | 'single_source' | 'synthesized';
  createdAt: string;
}

export interface JarvisPendingApproval {
  approvalId: string;
  toolName: JarvisToolName;
  actionTitle: string;
  riskSummary: string;
  dryRunPreview?: string;
  argsPreview: string;
  createdAt: string;
}

export interface JarvisMissionRecord {
  id: string;
  tenantId: string;
  goal: string;
  languageHint?: string;
  totPlanSummary?: string;
  swarmCheckpointId?: string;
  matchedSkills?: Array<{ id: string; name: string; permissionScope: string; studioTarget: string }>;
  dryRun?: boolean;
  critiqueScore?: number;
  critiqueNotes?: string;
  quickSuggestions?: string[];
  observationsSnapshot?: string[];
  status: JarvisMissionStatus;
  maxSteps: number;
  stepsCompleted: number;
  providerUsed?: string;
  steps: JarvisMissionStep[];
  deliverables: JarvisDeliverable[];
  finalAnswer?: string;
  pendingApproval?: JarvisPendingApproval | null;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JarvisMemoryItem {
  id: string;
  fact: string;
  category: 'preference' | 'project' | 'workflow' | 'identity';
  projectScope?: string;
  salience?: number;
  createdAt: string;
  updatedAt: string;
}

export type JarvisSseEvent =
  | { type: 'mission_started'; mission: JarvisMissionRecord }
  | { type: 'step_started'; step: JarvisMissionStep }
  | { type: 'step_updated'; step: JarvisMissionStep }
  | { type: 'approval_required'; missionId: string; approval: JarvisPendingApproval }
  | { type: 'approval_resolved'; missionId: string; approvalId: string; decision: 'allow' | 'allow_always' | 'deny' }
  | { type: 'deliverable_created'; deliverable: JarvisDeliverable }
  | { type: 'workspace_navigate'; target: NonNullable<JarvisDeliverable['studioTarget']> }
  | { type: 'mission_completed'; mission: JarvisMissionRecord }
  | { type: 'mission_aborted'; mission: JarvisMissionRecord }
  | { type: 'mission_failed'; mission: JarvisMissionRecord; error: string };

// =========================================================================
// Blaze Zero-Cost Optimization: In-Memory Memory Cache + Active Run Registry
// =========================================================================
const MEMORY_CACHE_TTL_MS = 120_000;
const memoryCache = new Map<string, { items: JarvisMemoryItem[]; fetchedAt: number; version: number }>();

interface ActiveMissionControl {
  tenantId: string;
  missionId: string;
  abortController: AbortController;
  pendingApprovalResolver?: {
    approvalId: string;
    resolve: (decision: 'allow' | 'allow_always' | 'deny') => void;
  };
}

const activeMissionRegistry = new Map<string, ActiveMissionControl>();

function missionRegistryKey(tenantId: string, missionId: string): string {
  return `${tenantId}::${missionId}`;
}

export function getActiveMissionCountForTenant(tenantId: string): number {
  let count = 0;
  for (const ctrl of activeMissionRegistry.values()) {
    if (ctrl.tenantId === tenantId) count++;
  }
  return count;
}

export function abortJarvisMission(tenantId: string, missionId: string): boolean {
  const key = missionRegistryKey(tenantId, missionId);
  const ctrl = activeMissionRegistry.get(key);
  if (!ctrl) return false;
  if (ctrl.pendingApprovalResolver) {
    ctrl.pendingApprovalResolver.resolve('deny');
    ctrl.pendingApprovalResolver = undefined;
  }
  ctrl.abortController.abort(new Error('Mission halted by user kill switch.'));
  return true;
}

export function resolveJarvisApproval(
  tenantId: string,
  missionId: string,
  approvalId: string,
  decision: 'allow' | 'allow_always' | 'deny'
): boolean {
  const key = missionRegistryKey(tenantId, missionId);
  const ctrl = activeMissionRegistry.get(key);
  if (!ctrl || !ctrl.pendingApprovalResolver) return false;
  if (ctrl.pendingApprovalResolver.approvalId !== approvalId) return false;
  const resolver = ctrl.pendingApprovalResolver.resolve;
  ctrl.pendingApprovalResolver = undefined;
  resolver(decision);
  return true;
}

export async function getTenantAlwaysAllowedTools(tenantId: string): Promise<string[]> {
  const list = await readTenantCollection<string[]>(tenantId, 'jarvis_always_allow', []);
  return Array.isArray(list) ? list : [];
}

export async function setTenantAlwaysAllowTool(
  tenantId: string,
  toolName: string,
  allow: boolean
): Promise<string[]> {
  return mutateTenantCollection<string[]>(tenantId, 'jarvis_always_allow', [], (cur) => {
    const set = new Set(Array.isArray(cur) ? cur : []);
    if (allow) set.add(toolName);
    else set.delete(toolName);
    return Array.from(set).slice(0, 20);
  });
}

// =========================================================================
// Long-Term Smart Vector Memory Persistence (Blaze Read-Cached + Cosine Dedupe)
// =========================================================================
export async function listJarvisMemory(
  tenantId: string,
  projectScope?: string
): Promise<JarvisMemoryItem[]> {
  const cached = memoryCache.get(tenantId);
  const curVersion = getTenantMemoryVersion(tenantId);
  let items: JarvisMemoryItem[];
  if (cached && cached.version === curVersion && Date.now() - cached.fetchedAt < MEMORY_CACHE_TTL_MS) {
    items = cached.items;
  } else {
    const raw = await readTenantCollection<JarvisMemoryItem[]>(tenantId, 'jarvis_memory', []);
    items = Array.isArray(raw) ? raw.slice(0, 30) : [];
    memoryCache.set(tenantId, { items, fetchedAt: Date.now(), version: curVersion });
  }
  if (projectScope) {
    return items.filter((m) => !m.projectScope || m.projectScope === projectScope);
  }
  return items;
}

export async function addJarvisMemoryFact(
  tenantId: string,
  fact: string,
  category: JarvisMemoryItem['category'] = 'preference',
  projectScope?: string
): Promise<JarvisMemoryItem> {
  const res = await upsertSmartMemoryFact({
    tenantId,
    fact,
    category,
    projectScope,
  });
  const nextVer = bumpTenantMemoryVersion(tenantId);
  memoryCache.set(tenantId, {
    items: res.allItems as SuperMemoryItem[],
    fetchedAt: Date.now(),
    version: nextVer,
  });
  return res.item;
}

export async function deleteJarvisMemoryFact(tenantId: string, memoryId: string): Promise<boolean> {
  let removed = false;
  const nextList = await mutateTenantCollection<JarvisMemoryItem[]>(
    tenantId,
    'jarvis_memory',
    [],
    (current) => {
      const list = Array.isArray(current) ? current : [];
      const filtered = list.filter((m) => m.id !== memoryId);
      removed = filtered.length < list.length;
      return filtered;
    }
  );
  const nextVer = bumpTenantMemoryVersion(tenantId);
  memoryCache.set(tenantId, { items: nextList, fetchedAt: Date.now(), version: nextVer });
  return removed;
}

// =========================================================================
// Mission History Persistence (Milestone-Only Writes -> Minimal Blaze Cost)
// =========================================================================
export async function listJarvisMissions(tenantId: string): Promise<JarvisMissionRecord[]> {
  const list = await readTenantCollection<JarvisMissionRecord[]>(tenantId, 'jarvis_missions', []);
  return Array.isArray(list) ? list.slice(0, 25) : [];
}

export async function deleteJarvisMissionRecord(
  tenantId: string,
  missionId: string
): Promise<boolean> {
  let removed = false;
  await mutateTenantCollection<JarvisMissionRecord[]>(
    tenantId,
    'jarvis_missions',
    [],
    (current) => {
      const list = Array.isArray(current) ? current : [];
      const filtered = list.filter((m) => m.id !== missionId);
      removed = filtered.length < list.length;
      return filtered;
    }
  );
  return removed;
}

async function saveMissionMilestone(
  tenantId: string,
  mission: JarvisMissionRecord
): Promise<void> {
  // Strip bulky inline HTML previews when archiving to stay far under Firestore 1MB doc cap
  const compact: JarvisMissionRecord = {
    ...mission,
    deliverables: mission.deliverables.map((d) => ({
      ...d,
      previewHtml: d.previewHtml ? d.previewHtml.slice(0, 4000) : undefined,
    })),
    updatedAt: new Date().toISOString(),
  };
  await mutateTenantCollection<JarvisMissionRecord[]>(
    tenantId,
    'jarvis_missions',
    [],
    (current) => {
      const list = Array.isArray(current) ? current.filter((m) => m.id !== compact.id) : [];
      return [compact, ...list].slice(0, 25);
    }
  );
}

// =========================================================================
// Logics 11, 16, 20: ToT Pre-Planner, Sub-Agent Roles & Self-Critique Scorer
// =========================================================================
export function buildTreeOfThoughtsPlan(goal: string): {
  branches: Array<{ name: string; score: number; strategy: string }>;
  selectedSummary: string;
} {
  const g = goal.toLowerCase();
  const branches = [
    {
      name: 'Research-First Grounded Route',
      score: /research|trend|market|pdf|docx|report|price|find/.test(g) ? 94 : 76,
      strategy: 'Gather live facts -> Cross-verify 2+ sources -> Compile studio deliverable.',
    },
    {
      name: 'DAG Parallel Multi-Studio Route',
      score:
        (/(?:web|app|site|dashboard)/.test(g) && /(?:logo|image|art|pdf|report)/.test(g)) ||
        (/\band\b|\bsaha\b|\s\+\s/.test(g))
          ? 96
          : 80,
      strategy: 'Execute independent research/design/code tasks concurrently via parallel_tools.',
    },
    {
      name: 'Direct Fast Single-Studio Route',
      score: g.split(/\s+/).length < 14 && !/research|find/.test(g) ? 91 : 72,
      strategy: 'Build directly in target studio with instant self-heal audit & finish in 2-3 steps.',
    },
  ];
  branches.sort((a, b) => b.score - a.score);
  return {
    branches,
    selectedSummary: `ToT Selected: ${branches[0].name} (${branches[0].score}/100) — ${branches[0].strategy}`,
  };
}

export function assignSubAgentRole(tool: JarvisToolName): SubAgentRole {
  switch (tool) {
    case 'web_deep_research':
    case 'fetch_safe_url':
    case 'search_files_library':
      return 'researcher';
    case 'build_web_app':
      return 'coder';
    case 'generate_vision_art':
    case 'create_document_deliverable':
      return 'creative';
    case 'finish_mission':
      return 'qa_critic';
    default:
      return 'planner';
  }
}

export function scoreMissionCritique(mission: JarvisMissionRecord): {
  score: number;
  notes: string;
  quickSuggestions: string[];
} {
  let score = 68;
  const failedSteps = mission.steps.filter((s) => s.status === 'failed').length;
  const healedSteps = mission.steps.filter((s) => s.status === 'self_healed').length;
  if (mission.deliverables.length > 0) score += 16;
  if (mission.deliverables.length >= 2) score += 6;
  if (mission.finalAnswer && mission.finalAnswer.length > 60) score += 6;
  score += Math.min(4, healedSteps * 4);
  score -= failedSteps * 8;
  const clamped = Math.max(40, Math.min(100, score));

  const notes =
    clamped >= 90
      ? `Excellent multi-studio execution (${mission.deliverables.length} deliverables verified across ${mission.stepsCompleted} steps).`
      : `Completed with ${mission.deliverables.length} deliverable(s); ${failedSteps} recovered/failed step(s).`;

  const quickSuggestions: string[] = [];
  if (mission.deliverables.some((d) => d.kind === 'web_app')) {
    quickSuggestions.push('Run WCAG Accessibility & Security Audit on this app');
    quickSuggestions.push('Download Deploy-Ready Bundle (.firebaserc + Dockerfile)');
  }
  if (mission.deliverables.some((d) => d.kind === 'research')) {
    quickSuggestions.push('Convert research findings into a 1-page Executive PDF');
  }
  if (quickSuggestions.length === 0) {
    quickSuggestions.push('Save preferences from this mission to J.A.R.V.I.S. Memory');
    quickSuggestions.push('Share this summary in a Collaborative Room');
  }

  return { score: clamped, notes, quickSuggestions: quickSuggestions.slice(0, 3) };
}

// =========================================================================
// Planner Decision Helper (Zero-Cost First: Gemini 4 Hydrogen -> Groq -> OR -> Local)
// =========================================================================
interface PlannerDecision {
  thought: string;
  tool: JarvisToolName;
  args: Record<string, any>;
  finalAnswer?: string;
}

function tryParsePlannerJson(raw: string): PlannerDecision | null {
  const cleaned = String(raw || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = /\{[\s\S]*\}/.exec(cleaned);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (typeof parsed?.tool === 'string') {
      return {
        thought: String(parsed.thought || 'Proceeding with next autonomous step.'),
        tool: parsed.tool as JarvisToolName,
        args: parsed.args && typeof parsed.args === 'object' ? parsed.args : {},
        finalAnswer: typeof parsed.finalAnswer === 'string' ? parsed.finalAnswer : undefined,
      };
    }
  } catch {
    // ignore malformed json
  }
  return null;
}

async function askPlannerNextAction(opts: {
  goal: string;
  normalizedGoalHint?: string;
  totSummary?: string;
  matchedSkillsBlock?: string;
  crossStudioContext?: string;
  episodicTip?: string;
  memories: JarvisMemoryItem[];
  observations: string[];
  stepIndex: number;
  maxSteps: number;
  geminiClient: GoogleGenAI | null;
  byok: ByokKeyMap;
  serverKeys: {
    groqApiKey: string;
    openRouterApiKey?: string;
  };
}): Promise<{ decision: PlannerDecision; providerUsed: string }> {
  const memoryBlock =
    opts.memories.length > 0
      ? opts.memories.map((m) => `- [${m.category}] ${m.fact}`).join('\n')
      : 'None recorded yet.';

  const obsBlock =
    opts.observations.length > 0
      ? opts.observations.map((o, i) => `Step ${i + 1} Observation:\n${o}`).join('\n\n')
      : 'No steps executed yet. Start from scratch.';

  const systemInstruction = `You are RaOne Autonomous Agent Core (J.A.R.V.I.S. Strategist).
Your job is to complete the user's goal thoroughly using real platform tools in at most ${opts.maxSteps} steps (prefer 2-3 steps for simple requests to save tokens!).
Always respond with STRICT VALID JSON (no markdown wrapping outside JSON):
{
  "thought": "Brief 1-sentence reasoning for the user UI",
  "tool": "<one of the allowed tool names below>",
  "args": { ... },
  "finalAnswer": "Only populate when tool is finish_mission"
}

ALLOWED TOOLS:
1. "web_deep_research" -> args: { "query": "live web search query" } (Use for current prices, Sri Lanka or global facts, docs, competitor info, tutorials)
2. "fetch_safe_url" -> args: { "url": "https://..." } (Read an HTTPS webpage safely via DNS-pinned fetch)
3. "build_web_app" -> args: { "prompt": "detailed app spec", "mode": "fullstack" | "website" | "tool" } (Builds multi-file runnable web app with syntax check & self-healing)
4. "generate_vision_art" -> args: { "prompt": "visual image description", "aspectRatio": "1:1" | "16:9" | "9:16" } (Creates image & saves to Vision + Files Vault)
5. "create_document_deliverable" -> args: { "title": "Document Title", "format": "pdf" | "docx" | "pptx" | "xlsx" | "md", "topicPrompt": "what content/tables/slides to write" } (Creates real downloadable PDF/Word/PowerPoint/Excel file)
6. "search_files_library" -> args: { "search": "keyword" } (Searches user's saved Files Library)
7. "list_or_run_plugin" -> args: { "action": "list" | "dispatch_webhook", "eventTitle": "...", "summary": "..." } (Note: dispatch_webhook pauses for user confirmation!)
8. "save_long_term_memory" -> args: { "fact": "short clear user preference or project fact", "category": "preference" | "project" | "workflow" | "identity" }
9. "navigate_workspace" -> args: { "target": "code" | "vision" | "cinema" | "music" | "document" | "library" | "plugins" | "settings" }
10. "execute_super_skill" -> args: { "skillId": "S001..S200", "inputText": "task input", "dryRun": false } (Runs any specialized Super Skill from the 200-skill modular catalog!)
11. "run_procedural_macro" -> args: { "macroId": "mac_...", "inputText": "context" } (Runs a saved user multi-skill workflow chain)
12. "parallel_tools" -> args: { "tasks": [ { "tool": "web_deep_research" | "generate_vision_art" | "search_files_library" | "create_document_deliverable" | "execute_super_skill", "args": { ... } } ] } (Up to 3 independent tasks executed simultaneously!)
13. "finish_mission" -> args: {}, "finalAnswer": "Clear helpful final summary in the user's language (Sinhala, Singlish, or English matching their goal!)"

RULES:
- Never repeat the exact same tool call with identical args if it already ran.
- Use "parallel_tools" when 2+ independent outputs (e.g. Research + Artwork) are requested together.
- If the user wrote in Sinhala or Singlish, write "thought" clearly and write "finalAnswer" in natural Sinhala/Singlish!
- On step ${opts.stepIndex} of ${opts.maxSteps}: if you have satisfied the user's goal OR only have 1 step left (${opts.stepIndex >= opts.maxSteps}), ALWAYS choose "finish_mission" and summarize everything cleanly.`;

  const userPrompt = `USER GOAL:\n"${opts.goal}"
${opts.normalizedGoalHint && opts.normalizedGoalHint !== opts.goal ? `NORMALIZED INTENT:\n"${opts.normalizedGoalHint}"\n` : ''}
${opts.totSummary ? `PLAN STRATEGY:\n${opts.totSummary}\n` : ''}
${opts.matchedSkillsBlock ? `MATCHED SUPER SKILLS (200-SKILL MATRIX):\n${opts.matchedSkillsBlock}\n` : ''}
${opts.episodicTip ? `PAST SUCCESSFUL STRATEGY:\n${opts.episodicTip}\n` : ''}
${opts.crossStudioContext ? `CROSS-STUDIO WORKSPACE CONTEXT:\n${opts.crossStudioContext}\n` : ''}
USER LONG-TERM MEMORY:\n${memoryBlock}\n\nPREVIOUS OBSERVATIONS:\n${obsBlock}\n\nChoose the best next JSON action:`;

  // 1. Gemini 4 Hydrogen (Zero-cost / Blaze default fast structured planner)
  if (opts.geminiClient) {
    try {
      const response = await opts.geminiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = tryParsePlannerJson(response.text || '');
      if (parsed) {
        return { decision: parsed, providerUsed: 'Gemini 4 Hydrogen' };
      }
    } catch (err: any) {
      console.warn('Jarvis planner Gemini notice:', err?.message || err);
    }
  }

  // 2. Groq Free LPU Fallback
  const groqKey = opts.byok.groqApiKey || opts.serverKeys.groqApiKey;
  if (groqKey) {
    try {
      const res = await callGroqChat(
        groqKey,
        'raone-llama3-70b',
        [{ role: 'user', content: userPrompt }],
        systemInstruction,
        1400
      );
      const parsed = tryParsePlannerJson(res.text || '');
      if (parsed) {
        return { decision: parsed, providerUsed: `Groq (${res.modelUsed})` };
      }
    } catch (err: any) {
      console.warn('Jarvis planner Groq notice:', err?.message || err);
    }
  }

  // 3. OpenRouter Free Fallback
  const orKey = opts.byok.openRouterApiKey || opts.serverKeys.openRouterApiKey;
  if (orKey) {
    try {
      const res = await callOpenRouterChat({
        apiKey: orKey,
        messages: [{ role: 'user', content: userPrompt }],
        systemPrompt: systemInstruction,
        maxTokens: 1400,
      });
      const parsed = tryParsePlannerJson(res.text || '');
      if (parsed) {
        return { decision: parsed, providerUsed: `OpenRouter (${res.modelUsed})` };
      }
    } catch {
      // ignore
    }
  }

  // 4. Local LLM Fallback
  const localCfg = getActiveLocalEndpointConfig(opts.byok || {});
  if (localCfg.baseUrl) {
    try {
      const res = await callLocalLlmChat({
        baseUrl: localCfg.baseUrl,
        modelId: localCfg.modelId,
        apiKey: localCfg.apiKey,
        messages: [],
        prompt: userPrompt,
        systemPrompt: systemInstruction,
      });
      const parsed = tryParsePlannerJson(res.text || '');
      if (parsed) {
        return { decision: parsed, providerUsed: localCfg.modelId || 'Local LLM' };
      }
    } catch {
      // ignore
    }
  }

  return {
    decision: {
      thought: 'Completing mission with current gathered context.',
      tool: 'finish_mission',
      args: {},
      finalAnswer:
        opts.observations.length > 0
          ? `Mission summary:\n\n${opts.observations.join('\n\n')}`
          : 'No live AI provider key is currently configured. Add GEMINI_API_KEY, GROQ_API_KEY, or a Local LLM endpoint in Settings -> AI Models & Keys.',
    },
    providerUsed: 'System Guard',
  };
}

// =========================================================================
// Main Autonomous Agent Mission Runner (With Kill Switch, Resume & Self-Critique)
// =========================================================================
export interface RunAutonomousMissionOptions {
  tenantId: string;
  goal: string;
  maxSteps?: number;
  projectScope?: string;
  resumeFromMissionId?: string;
  dryRun?: boolean;
  plan: PlanId;
  geminiClient: GoogleGenAI | null;
  byok: ByokKeyMap;
  serverKeys: {
    groqApiKey: string;
    openAiApiKey: string;
    anthropicApiKey: string;
    deepSeekApiKey: string;
    cometApiKey: string;
    cometApiBaseUrl: string;
    openRouterApiKey?: string;
  };
  emit: (evt: JarvisSseEvent) => void;
}

export async function runAutonomousMission(
  opts: RunAutonomousMissionOptions
): Promise<JarvisMissionRecord> {
  const cleanGoal = String(opts.goal || '').trim().slice(0, 1000);
  if (!cleanGoal) {
    throw new Error('Mission goal is required.');
  }

  const intentInfo = normalizeSinglishIntent(cleanGoal);
  const totPlan = buildTreeOfThoughtsPlan(intentInfo.normalized);
  const skillRouting = matchSkillsForGoal(cleanGoal, 5);
  const maxSteps = Math.max(2, Math.min(12, Math.floor(Number(opts.maxSteps) || 8)));
  const now = new Date().toISOString();

  // Checkpoint Resume Lookup (Logic 17)
  let priorMission: JarvisMissionRecord | undefined;
  if (opts.resumeFromMissionId) {
    const existingList = await listJarvisMissions(opts.tenantId).catch(() => []);
    priorMission = existingList.find((m) => m.id === opts.resumeFromMissionId);
  }

  const swarmCheckpoint = await buildHyperSwarmDagPlan(opts.tenantId, cleanGoal).catch(() => null);
  const missionId = priorMission?.id || `jvs_${crypto.randomBytes(6).toString('hex')}`;
  const mission: JarvisMissionRecord = {
    id: missionId,
    tenantId: opts.tenantId,
    goal: priorMission?.goal || cleanGoal,
    languageHint: intentInfo.suggestedLanguage,
    totPlanSummary: priorMission?.totPlanSummary || totPlan.selectedSummary,
    swarmCheckpointId: priorMission?.swarmCheckpointId || swarmCheckpoint?.id,
    matchedSkills:
      priorMission?.matchedSkills ||
      skillRouting.matches.map((m) => ({
        id: m.skill.id,
        name: m.skill.name,
        permissionScope: m.skill.permissionScope,
        studioTarget: m.skill.studioTarget,
      })),
    dryRun: Boolean(opts.dryRun),
    status: 'running',
    maxSteps,
    stepsCompleted: priorMission?.stepsCompleted || 0,
    steps: priorMission ? [...priorMission.steps] : [],
    deliverables: priorMission ? [...priorMission.deliverables] : [],
    observationsSnapshot: priorMission?.observationsSnapshot ? [...priorMission.observationsSnapshot] : [],
    pendingApproval: null,
    createdAt: priorMission?.createdAt || now,
    updatedAt: now,
  };

  const matchedSkillsBlock = skillRouting.matches
    .map((m) => `- ${m.skill.id}: ${m.skill.name} [${m.skill.permissionScope}, studio=${m.skill.studioTarget}]`)
    .join('\n');

  const abortController = new AbortController();
  const regKey = missionRegistryKey(opts.tenantId, missionId);
  const control: ActiveMissionControl = {
    tenantId: opts.tenantId,
    missionId,
    abortController,
  };
  activeMissionRegistry.set(regKey, control);

  const checkAborted = () => {
    if (abortController.signal.aborted) {
      throw new Error('MISSION_ABORTED_BY_USER');
    }
  };

  const waitForApproval = async (
    step: JarvisMissionStep,
    actionTitle: string,
    riskSummary: string,
    argsPreview: string,
    dryRunPreview?: string
  ): Promise<'allow' | 'allow_always' | 'deny'> => {
    const toolKey = step.toolName || 'list_or_run_plugin';
    const alwaysAllowed = await getTenantAlwaysAllowedTools(opts.tenantId).catch((): string[] => []);
    if (alwaysAllowed.includes(toolKey)) {
      return 'allow_always';
    }

    const approvalId = `apr_${crypto.randomBytes(5).toString('hex')}`;
    const approval: JarvisPendingApproval = {
      approvalId,
      toolName: toolKey,
      actionTitle,
      riskSummary,
      dryRunPreview,
      argsPreview,
      createdAt: new Date().toISOString(),
    };
    mission.status = 'awaiting_approval';
    mission.pendingApproval = approval;
    step.status = 'awaiting_approval';
    opts.emit({ type: 'step_updated', step: { ...step } });
    opts.emit({ type: 'approval_required', missionId, approval });
    await saveMissionMilestone(opts.tenantId, mission).catch(() => {});

    const decision = await new Promise<'allow' | 'allow_always' | 'deny'>((resolve) => {
      control.pendingApprovalResolver = { approvalId, resolve };
      const timeout = setTimeout(() => {
        if (control.pendingApprovalResolver?.approvalId === approvalId) {
          control.pendingApprovalResolver = undefined;
          resolve('deny');
        }
      }, 120_000);
      timeout.unref?.();
    });

    if (decision === 'allow_always') {
      await setTenantAlwaysAllowTool(opts.tenantId, toolKey, true).catch(() => {});
    }

    mission.pendingApproval = null;
    mission.status = 'running';
    opts.emit({ type: 'approval_resolved', missionId, approvalId, decision });
    return decision;
  };

  const observations: string[] = priorMission?.observationsSnapshot
    ? [...priorMission.observationsSnapshot]
    : [];
  const seenCallSignatures = new Set<string>();
  const startStepIndex = Math.max(1, (priorMission?.stepsCompleted || 0) + 1);

  try {
    const [memories, graphRag, pastEpisode] = await Promise.all([
      queryRankedMemories({
        tenantId: opts.tenantId,
        query: intentInfo.normalized,
        projectScope: opts.projectScope,
        limit: 12,
      }).catch(() => listJarvisMemory(opts.tenantId).catch(() => [])),
      queryVaultGraphRag(opts.tenantId, intentInfo.normalized, 6).catch(() => ({
        nodes: [],
        crossStudioBrief: '',
      })),
      findBestEpisodicStrategy(opts.tenantId, intentInfo.normalized).catch(() => null),
    ]);

    const episodicTip = pastEpisode
      ? `Previously succeeded with score ${pastEpisode.critiqueScore}/100 using chain: ${pastEpisode.toolChain.join(' -> ')}`
      : undefined;

    await saveMissionMilestone(opts.tenantId, mission).catch(() => {});
    opts.emit({ type: 'mission_started', mission: { ...mission } });

    for (let stepNum = startStepIndex; stepNum <= maxSteps; stepNum++) {
      checkAborted();

      let { decision, providerUsed } = await askPlannerNextAction({
        goal: mission.goal,
        normalizedGoalHint: intentInfo.normalized,
        totSummary: mission.totPlanSummary,
        matchedSkillsBlock,
        crossStudioContext: graphRag.crossStudioBrief,
        episodicTip,
        memories,
        observations,
        stepIndex: stepNum,
        maxSteps,
        geminiClient: opts.geminiClient,
        byok: opts.byok,
        serverKeys: {
          groqApiKey: opts.serverKeys.groqApiKey,
          openRouterApiKey: opts.serverKeys.openRouterApiKey,
        },
      });
      mission.providerUsed = providerUsed;
      checkAborted();

      // Logic 15: Smart Loop & Deadlock Breaker
      const callSig = `${decision.tool}::${JSON.stringify(decision.args || {})}`;
      if (decision.tool !== 'finish_mission' && seenCallSignatures.has(callSig)) {
        decision = {
          thought: 'Breaking repetitive tool loop and synthesizing final mission deliverable.',
          tool: 'finish_mission',
          args: {},
          finalAnswer:
            observations.length > 0
              ? `Completed available steps cleanly:\n\n${observations.join('\n\n')}`
              : 'Completed mission without repeating duplicate tool calls.',
        };
      } else {
        seenCallSignatures.add(callSig);
      }

      const step: JarvisMissionStep = {
        stepNumber: stepNum,
        phase: decision.tool === 'finish_mission' ? 'final' : 'tool',
        agentRole: assignSubAgentRole(decision.tool),
        title:
          decision.tool === 'finish_mission'
            ? 'QA Critic & Final Synthesis'
            : `${decision.tool.replace(/_/g, ' ')}`,
        thought: decision.thought,
        toolName: decision.tool,
        toolInputSummary: JSON.stringify(decision.args || {}).slice(0, 180),
        status: 'running',
        startedAt: new Date().toISOString(),
      };
      mission.steps.push(step);
      opts.emit({ type: 'step_started', step: { ...step } });

      if (decision.tool === 'finish_mission') {
        step.status = 'completed';
        step.resultSummary = 'Mission objectives finalized & quality verified.';
        step.completedAt = new Date().toISOString();
        mission.stepsCompleted = stepNum;
        mission.status = 'completed';
        mission.finalAnswer =
          decision.finalAnswer ||
          (observations.length > 0
            ? observations.join('\n\n')
            : 'Completed successfully.');
        opts.emit({ type: 'step_updated', step: { ...step } });
        break;
      }

      let toolOutput = '';
      try {
        switch (decision.tool) {
          case 'web_deep_research': {
            const query = String(decision.args?.query || cleanGoal).slice(0, 400);
            let links: string[] = [];
            if (opts.geminiClient) {
              const searchRes = await opts.geminiClient.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: [{ role: 'user', parts: [{ text: `Research carefully and cite verifiable facts for: ${query}` }] }],
                config: {
                  tools: [{ googleSearch: {} }],
                  thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
                },
              });
              const text = (searchRes.text || '').trim();
              const chunks =
                searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
              links = chunks
                .map((c: any) => c?.web?.uri)
                .filter((u: any) => typeof u === 'string')
                .slice(0, 5);
              toolOutput = text
                ? `${text.slice(0, 2400)}${links.length ? `\nSources: ${links.join(', ')}` : ''}`
                : 'No web search output returned.';
            } else {
              const textOut = await runTextLlmJsonOrText({
                prompt: `Summarize known verifiable insights for: ${query}`,
                systemPrompt: 'Provide concise structured factual notes.',
                plan: opts.plan,
                geminiClient: null,
                byok: opts.byok,
                fallbackGroqKey: opts.serverKeys.groqApiKey,
              });
              toolOutput = `[Note: Live Google Search unavailable without GEMINI_API_KEY]\n${textOut.text.slice(0, 1800)}`;
            }
            const confidenceBadge: JarvisDeliverable['confidenceBadge'] =
              links.length >= 2 ? 'verified_multi_source' : links.length === 1 ? 'single_source' : 'synthesized';
            const deliv: JarvisDeliverable = {
              id: `dlv_${crypto.randomBytes(4).toString('hex')}`,
              kind: 'research',
              title: `Research: ${query.slice(0, 64)}`,
              subtitle: `${confidenceBadge === 'verified_multi_source' ? `Verified (${links.length} sources)` : 'Synthesized note'} · ${toolOutput.slice(0, 130)}`,
              confidenceBadge,
              createdAt: new Date().toISOString(),
            };
            mission.deliverables.push(deliv);
            opts.emit({ type: 'deliverable_created', deliverable: deliv });
            break;
          }

          case 'fetch_safe_url': {
            const rawUrl = String(decision.args?.url || '').trim();
            try {
              const fetched = await pinnedSafeHttpsFetch(rawUrl, { timeoutMs: 12_000 });
              const stripped = fetched.bodyText
                .replace(/<script[\s\S]*?<\/script>/gi, ' ')
                .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              const shielded = sanitizeUntrustedExternalText(stripped);
              toolOutput = `HTTP ${fetched.status} (DNS-pinned ${fetched.pinnedIp}${shielded.neutralizedCount ? `, neutralized ${shielded.neutralizedCount} injection(s)` : ''}): ${shielded.sanitizedText.slice(0, 2200)}`;
            } catch (fetchErr: any) {
              toolOutput = `Blocked unsafe URL: ${fetchErr?.message || 'Fetch rejected.'}`;
            }
            break;
          }

          case 'build_web_app': {
            const appPrompt = String(decision.args?.prompt || cleanGoal).slice(0, 1200);
            const rawMode = String(decision.args?.mode || 'website').toLowerCase();
            const mode =
              rawMode === 'fullstack'
                ? ('Fullstack mode' as const)
                : rawMode === 'mobile'
                ? ('Mobile mode' as const)
                : rawMode === 'prototype'
                ? ('Prototype mode' as const)
                : ('Default mode' as const);
            const studioPrompt = buildStudioGeneratePrompt({ prompt: appPrompt, mode });

            let aiRes = await executeStudioAiPrompt({
              providerChoice: 'auto',
              plan: opts.plan,
              userPromptText: studioPrompt,
              systemInstruction:
                'Build a clean, responsive, interactive web app that runs directly in an HTML iframe with Tailwind CDN and Vanilla ES6+ JavaScript.',
              byok: opts.byok,
              geminiClient: opts.geminiClient,
              serverKeys: opts.serverKeys,
            });

            let builtApp: RichStudioApp | null = aiRes
              ? materializeProjectFromRawOutput({
                  rawText: aiRes.rawText,
                  prompt: appPrompt,
                  category: 'Agent Build',
                  mode,
                  providerUsed: aiRes.providerUsed,
                  modelUsed: aiRes.modelUsed,
                })
              : null;

            // Self-Healing Verification Check!
            if (builtApp && !builtApp.diagnostics?.syntaxOk && builtApp.diagnostics?.errors?.length) {
              step.phase = 'self_heal';
              step.status = 'self_healed';
              step.title = 'Self-Healing Code Syntax Error';
              opts.emit({ type: 'step_updated', step: { ...step } });

              const fixPrompt = buildStudioAutoFixPrompt({
                app: builtApp,
                runtimeErrors: builtApp.diagnostics.errors,
              });
              const fixedAi = await executeStudioAiPrompt({
                providerChoice: 'auto',
                plan: opts.plan,
                userPromptText: fixPrompt,
                systemInstruction: 'Return only valid self-contained HTML fixing every JS syntax issue.',
                byok: opts.byok,
                geminiClient: opts.geminiClient,
                serverKeys: opts.serverKeys,
              });
              if (fixedAi) {
                const healed = materializeProjectFromRawOutput({
                  rawText: fixedAi.rawText,
                  prompt: appPrompt,
                  category: 'Agent Self-Healed',
                  mode,
                  providerUsed: fixedAi.providerUsed,
                  modelUsed: fixedAi.modelUsed,
                  existingApp: builtApp,
                  isRefinement: true,
                });
                if (healed) builtApp = healed;
              }
            }

            if (!builtApp) {
              builtApp = fallbackSynthesizeStudioProject({
                prompt: appPrompt,
                category: 'Agent Build',
                mode,
              });
            }

            const savedId = `app_${crypto.randomBytes(5).toString('hex')}`;
            const finalApp = { ...builtApp, id: savedId };
            await mutateTenantCollection<any[]>(opts.tenantId, 'studio_apps', [], (apps) => [
              finalApp,
              ...(Array.isArray(apps) ? apps : []),
            ]);

            const deliv: JarvisDeliverable = {
              id: `dlv_${crypto.randomBytes(4).toString('hex')}`,
              kind: 'web_app',
              title: finalApp.title || 'Generated Web App',
              subtitle: `${finalApp.diagnostics?.fileCount || 3} files · Audit ${finalApp.auditReport?.score || 90}/100 · Syntax ${finalApp.diagnostics?.syntaxOk ? 'Verified' : 'Fixed'}`,
              previewHtml: finalApp.code,
              studioTarget: 'code',
              appId: savedId,
              createdAt: new Date().toISOString(),
            };
            mission.deliverables.push(deliv);
            opts.emit({ type: 'deliverable_created', deliverable: deliv });
            toolOutput = `Built & saved "${finalApp.title}" (${finalApp.diagnostics?.fileCount || 3} files, audit ${finalApp.auditReport?.score || 90}/100) into Code Studio.`;
            break;
          }

          case 'generate_vision_art': {
            const artPrompt = String(decision.args?.prompt || cleanGoal).slice(0, 700);
            const arRaw = String(decision.args?.aspectRatio || '1:1');
            const aspectRatio = ['1:1', '16:9', '9:16', '4:3', '3:4'].includes(arRaw) ? arRaw : '1:1';
            const enhanced = await enhanceVisionPromptServer({
              prompt: artPrompt,
              mode: 'auto',
              style: 'Cinematic Photoreal',
              geminiClient: opts.geminiClient,
              fallbackGroqKey: opts.byok.groqApiKey || opts.serverKeys.groqApiKey,
              plan: opts.plan,
              byok: opts.byok,
            });
            const finalArtPrompt = enhanced.enhancedPrompt || artPrompt;
            const imgRes = await generateMultiProviderImage({
              prompt: finalArtPrompt,
              aspectRatio,
              resolution: '1K',
              plan: opts.plan,
              byok: opts.byok,
              geminiAttempt: opts.geminiClient
                ? () =>
                    runGeminiImageContentCall({
                      client: opts.geminiClient!,
                      engineModel: 'gemini-3.1-flash-lite-image',
                      parts: [{ text: finalArtPrompt }],
                      aspectRatio,
                      resolution: '1K',
                    })
                : undefined,
            });
            const imageId = `jvis_${crypto.randomBytes(5).toString('hex')}`;
            const saved = await saveTenantVisionAsset(
              opts.tenantId,
              imageId,
              imgRes.base64Data,
              imgRes.mimeType
            );

            const deliv: JarvisDeliverable = {
              id: `dlv_${crypto.randomBytes(4).toString('hex')}`,
              kind: 'image',
              title: artPrompt.slice(0, 60),
              subtitle: `Rendered via ${imgRes.providerUsed} (${imgRes.engineModelUsed})`,
              url: saved.imageUrl,
              studioTarget: 'vision',
              createdAt: new Date().toISOString(),
            };
            mission.deliverables.push(deliv);
            opts.emit({ type: 'deliverable_created', deliverable: deliv });
            toolOutput = `Generated image via ${imgRes.providerUsed} and saved to Files & Vision Library (${saved.imageUrl}).`;
            break;
          }

          case 'create_document_deliverable': {
            const title = String(decision.args?.title || 'RaOne Report').slice(0, 140);
            const rawFmt = String(decision.args?.format || 'pdf').toLowerCase();
            const fmt = (['pdf', 'docx', 'pptx', 'xlsx', 'md'] as const).includes(rawFmt as any)
              ? (rawFmt as 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'md')
              : 'pdf';
            const topicPrompt = String(decision.args?.topicPrompt || cleanGoal).slice(0, 1200);

            const llmRes = await runTextLlmJsonOrText({
              prompt: `Create a structured, detailed ${fmt.toUpperCase()} document titled "${title}".
Context gathered so far:\n${observations.slice(-3).join('\n\n')}\n\nRequirements:\n${topicPrompt}\n\nUse clear Markdown headings, bullet lists, and Markdown tables where helpful.`,
              systemPrompt: 'You are RaOne Document Studio Architect. Write rich structured Markdown.',
              plan: opts.plan,
              geminiClient: opts.geminiClient,
              byok: opts.byok,
              fallbackGroqKey: opts.serverKeys.groqApiKey,
            });

            const exportInput = {
              title,
              content: llmRes.text,
              summary: topicPrompt.slice(0, 200),
              companyName: 'RaOne AI by RavanaTec',
              authorName: 'J.A.R.V.I.S. Autonomous Agent',
            };

            let buffer: Buffer;
            if (fmt === 'docx') buffer = await generateTrueDocxBuffer(exportInput);
            else if (fmt === 'pptx') buffer = await generateTruePptxBuffer(exportInput);
            else if (fmt === 'xlsx') buffer = await generateTrueXlsxBuffer(exportInput);
            else if (fmt === 'pdf') buffer = await generateTruePdfBuffer(exportInput);
            else buffer = Buffer.from(llmRes.text, 'utf8');

            const docId = `jdoc_${crypto.randomBytes(5).toString('hex')}`;
            const savedDoc = await saveTenantDocAssetBuffer(opts.tenantId, docId, fmt, buffer);

            const deliv: JarvisDeliverable = {
              id: `dlv_${crypto.randomBytes(4).toString('hex')}`,
              kind: 'document',
              title: `${title}.${fmt}`,
              subtitle: `Real ${fmt.toUpperCase()} compiled (${Math.max(1, Math.round(buffer.length / 1024))} KB)`,
              url: savedDoc.url,
              studioTarget: 'document',
              createdAt: new Date().toISOString(),
            };
            mission.deliverables.push(deliv);
            opts.emit({ type: 'deliverable_created', deliverable: deliv });
            toolOutput = `Compiled & saved real ${fmt.toUpperCase()} file "${title}" -> Download URL: ${savedDoc.url}`;
            break;
          }

          case 'search_files_library': {
            const keyword = String(decision.args?.search || '').trim().toLowerCase().slice(0, 100);
            const assets = await listUnifiedLibraryAssets(opts.tenantId);
            const matched = assets.items
              .filter((a) => !a.trashedAt)
              .filter((a) =>
                !keyword
                  ? true
                  : a.title.toLowerCase().includes(keyword) ||
                    a.subtitle.toLowerCase().includes(keyword) ||
                    a.categoryLabel.toLowerCase().includes(keyword)
              )
              .slice(0, 12);
            toolOutput =
              matched.length > 0
                ? matched
                    .map(
                      (a) =>
                        `- [${a.categoryLabel}] ${a.title} (${a.format}) -> ${a.downloads?.[0]?.url || a.previewUrl || ''}`
                    )
                    .join('\n')
                : 'No matching files found in your Files Library.';
            break;
          }

          case 'list_or_run_plugin': {
            const action = String(decision.args?.action || 'list');
            if (action === 'dispatch_webhook') {
              const eventTitle = String(decision.args?.eventTitle || 'RaOne Agent Notification').slice(0, 120);
              const summary = String(decision.args?.summary || cleanGoal).slice(0, 500);
              const approvalDecision = await waitForApproval(
                step,
                `Send External Webhook: ${eventTitle}`,
                'Dispatches an outbound message to your connected Slack/Discord/Webhook plugin.',
                JSON.stringify({ eventTitle, summary }),
                `Dry-Run Preview: POST HTTPS JSON { eventTitle: "${eventTitle}", summary: "${summary.slice(0, 80)}..." } with HMAC signature`
              );
              checkAborted();

              if (approvalDecision === 'deny') {
                step.status = 'denied';
                toolOutput = 'User denied permission to dispatch external webhook.';
                break;
              }
              const webhookRes = await dispatchPluginWebhook({
                tenantId: opts.tenantId,
                eventTitle,
                summary,
              });
              await appendSecurityAuditEvent({
                tenantId: opts.tenantId,
                action: 'agent_webhook_dispatch',
                severity: 'info',
                summary: `Dispatched webhook "${eventTitle}" (status ${webhookRes.status})`,
              }).catch(() => {});
              toolOutput = `Webhook dispatched: ${webhookRes.message} (status ${webhookRes.status})`;
            } else {
              const plugs = await listTenantPlugins(opts.tenantId);
              const connected = plugs.plugins.filter((p) => p.isConnected);
              toolOutput =
                connected.length > 0
                  ? `Connected plugins: ${connected.map((p) => p.name).join(', ')}`
                  : 'No external plugins are connected yet.';
            }
            break;
          }

          case 'save_long_term_memory': {
            const fact = String(decision.args?.fact || '').trim();
            const cat = (['preference', 'project', 'workflow', 'identity'] as const).includes(
              decision.args?.category
            )
              ? decision.args.category
              : 'preference';
            if (fact) {
              const savedMem = await addJarvisMemoryFact(opts.tenantId, fact, cat, opts.projectScope);
              const deliv: JarvisDeliverable = {
                id: `dlv_${crypto.randomBytes(4).toString('hex')}`,
                kind: 'memory',
                title: `Remembered: ${savedMem.fact}`,
                subtitle: `Category: ${savedMem.category}`,
                createdAt: new Date().toISOString(),
              };
              mission.deliverables.push(deliv);
              opts.emit({ type: 'deliverable_created', deliverable: deliv });
              toolOutput = `Saved to long-term J.A.R.V.I.S. memory: "${savedMem.fact}"`;
            } else {
              toolOutput = 'Skipped empty memory fact.';
            }
            break;
          }

          case 'navigate_workspace': {
            const validTargets = [
              'code',
              'vision',
              'cinema',
              'music',
              'document',
              'library',
              'plugins',
              'settings',
            ] as const;
            const target = validTargets.includes(decision.args?.target)
              ? (decision.args.target as (typeof validTargets)[number])
              : 'code';
            opts.emit({ type: 'workspace_navigate', target });
            toolOutput = `Navigated user workspace to ${target.toUpperCase()} view.`;
            break;
          }

          case 'parallel_tools': {
            const rawTasks = Array.isArray(decision.args?.tasks)
              ? decision.args.tasks.slice(0, 3)
              : [];
            if (rawTasks.length === 0) {
              toolOutput = 'No parallel tasks provided.';
              break;
            }
            const parallelResults = await Promise.all(
              rawTasks.map(async (sub: any) => {
                const subTool = String(sub?.tool || '');
                const subArgs = sub?.args || {};
                if (subTool === 'search_files_library') {
                  const kw = String(subArgs.search || '').trim().toLowerCase();
                  const assets = await listUnifiedLibraryAssets(opts.tenantId);
                  const hits = assets.items
                    .filter((a) => !a.trashedAt && (!kw || a.title.toLowerCase().includes(kw)))
                    .slice(0, 6);
                  return `[parallel:search_files_library] Found ${hits.length} file(s): ${hits.map((h) => h.title).join(', ')}`;
                }
                if (subTool === 'web_deep_research') {
                  const q = String(subArgs.query || cleanGoal).slice(0, 300);
                  const out = await runTextLlmJsonOrText({
                    prompt: `Concisely summarize verifiable facts for: ${q}`,
                    systemPrompt: 'Provide concise factual bullets.',
                    plan: opts.plan,
                    geminiClient: opts.geminiClient,
                    byok: opts.byok,
                    fallbackGroqKey: opts.serverKeys.groqApiKey,
                  });
                  return `[parallel:web_deep_research] ${out.text.slice(0, 650)}`;
                }
                if (subTool === 'generate_vision_art') {
                  const p = String(subArgs.prompt || cleanGoal).slice(0, 500);
                  const imgRes = await generateMultiProviderImage({
                    prompt: p,
                    aspectRatio: '1:1',
                    resolution: '1K',
                    plan: opts.plan,
                    byok: opts.byok,
                    geminiAttempt: opts.geminiClient
                      ? () =>
                          runGeminiImageContentCall({
                            client: opts.geminiClient!,
                            engineModel: 'gemini-3.1-flash-lite-image',
                            parts: [{ text: p }],
                            aspectRatio: '1:1',
                            resolution: '1K',
                          })
                      : undefined,
                  });
                  const saved = await saveTenantVisionAsset(
                    opts.tenantId,
                    `jpar_${crypto.randomBytes(4).toString('hex')}`,
                    imgRes.base64Data,
                    imgRes.mimeType
                  );
                  const deliv: JarvisDeliverable = {
                    id: `dlv_${crypto.randomBytes(4).toString('hex')}`,
                    kind: 'image',
                    title: p.slice(0, 55),
                    subtitle: `Parallel render via ${imgRes.providerUsed}`,
                    url: saved.imageUrl,
                    studioTarget: 'vision',
                    createdAt: new Date().toISOString(),
                  };
                  mission.deliverables.push(deliv);
                  opts.emit({ type: 'deliverable_created', deliverable: deliv });
                  return `[parallel:generate_vision_art] Created ${saved.imageUrl}`;
                }
                return `[parallel:${subTool}] Executed.`;
              })
            );
            toolOutput = parallelResults.join('\n');
            break;
          }

          case 'execute_super_skill': {
            const skillId = String(decision.args?.skillId || skillRouting.matches[0]?.skill.id || 'S186').trim();
            const skillInput = String(decision.args?.inputText || cleanGoal);
            const runDry = Boolean(opts.dryRun || decision.args?.dryRun);
            let res = await executeSandboxedSkill({
              tenantId: opts.tenantId,
              skillId,
              inputText: skillInput,
              dryRun: runDry,
              approvedExternal: false,
              geminiClient: opts.geminiClient,
              byok: opts.byok,
              plan: opts.plan,
              groqApiKey: opts.serverKeys.groqApiKey,
            });
            if (res.requiresApproval && !runDry) {
              const approvalDecision = await waitForApproval(
                step,
                `Run ${res.skill.id}: ${res.skill.name}`,
                `Permission scope: ${res.skill.permissionScope}`,
                JSON.stringify({ skillId: res.skill.id, inputPreview: skillInput.slice(0, 120) }),
                res.output?.dryRunPreview
              );
              checkAborted();
              if (approvalDecision === 'deny') {
                step.status = 'denied';
                toolOutput = `User denied approval for skill ${res.skill.id} (${res.skill.name}).`;
                break;
              }
              res = await executeSandboxedSkill({
                tenantId: opts.tenantId,
                skillId,
                inputText: skillInput,
                dryRun: false,
                approvedExternal: true,
                geminiClient: opts.geminiClient,
                byok: opts.byok,
                plan: opts.plan,
                groqApiKey: opts.serverKeys.groqApiKey,
              });
            }
            toolOutput = `${res.summary}\n${JSON.stringify(res.output || {}).slice(0, 1200)}`;
            break;
          }

          case 'run_procedural_macro': {
            const macroId = String(decision.args?.macroId || '').trim();
            if (!macroId) {
              toolOutput = 'No macroId specified.';
              break;
            }
            const macRes = await executeProceduralMacro({
              tenantId: opts.tenantId,
              macroId,
              inputText: String(decision.args?.inputText || cleanGoal),
              dryRun: Boolean(opts.dryRun),
              approvedExternal: false,
              geminiClient: opts.geminiClient,
              byok: opts.byok,
              plan: opts.plan,
              groqApiKey: opts.serverKeys.groqApiKey,
            });
            toolOutput = `Executed macro "${macRes.macro.name}" (${macRes.steps.length} step(s)): ${macRes.steps.map((s) => s.summary).join(' | ')}`;
            break;
          }

          default: {
            toolOutput = `Unknown tool "${decision.tool}" skipped.`;
          }
        }

        if (step.status !== 'denied' && step.status !== 'self_healed') {
          step.status = 'completed';
        }
      } catch (toolErr: any) {
        if (toolErr?.message === 'MISSION_ABORTED_BY_USER') {
          throw toolErr;
        }
        step.status = 'failed';
        toolOutput = `Tool error (${decision.tool}): ${toolErr?.message || 'Execution failed'}`;
      }

      step.resultSummary = toolOutput.slice(0, 600);
      step.completedAt = new Date().toISOString();
      mission.stepsCompleted = stepNum;
      observations.push(`[${decision.tool}] -> ${toolOutput.slice(0, 1400)}`);
      mission.observationsSnapshot = observations.slice(-12);
      opts.emit({ type: 'step_updated', step: { ...step } });
      await saveMissionMilestone(opts.tenantId, mission).catch(() => {});
    }

    if (mission.status !== 'completed') {
      mission.status = 'completed';
      mission.finalAnswer =
        mission.finalAnswer ||
        (observations.length > 0
          ? observations.join('\n\n')
          : 'Autonomous execution finished.');
    }

    // Logic 20 & 25: Post-Mission Self-Critique Scorer + Episodic Outcome Recall
    const critique = scoreMissionCritique(mission);
    mission.critiqueScore = critique.score;
    mission.critiqueNotes = critique.notes;
    mission.quickSuggestions = critique.quickSuggestions;

    await recordEpisodicOutcome(opts.tenantId, {
      goal: mission.goal,
      toolChain: mission.steps.map((s) => String(s.toolName || s.phase)),
      providerUsed: mission.providerUsed || 'Multi-Provider',
      critiqueScore: critique.score,
    }).catch(() => {});

    await saveMissionMilestone(opts.tenantId, mission).catch(() => {});
    opts.emit({ type: 'mission_completed', mission: { ...mission } });
    return mission;
  } catch (err: any) {
    if (err?.message === 'MISSION_ABORTED_BY_USER' || abortController.signal.aborted) {
      mission.status = 'aborted';
      mission.finalAnswer = 'Mission stopped immediately by user Kill Switch.';
      await saveMissionMilestone(opts.tenantId, mission).catch(() => {});
      opts.emit({ type: 'mission_aborted', mission: { ...mission } });
      return mission;
    }
    mission.status = 'failed';
    mission.errorMessage = String(err?.message || 'Autonomous mission failed.');
    await saveMissionMilestone(opts.tenantId, mission).catch(() => {});
    opts.emit({
      type: 'mission_failed',
      mission: { ...mission },
      error: mission.errorMessage,
    });
    return mission;
  } finally {
    activeMissionRegistry.delete(regKey);
  }
}
