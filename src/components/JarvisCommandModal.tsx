import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Mic,
  MicOff,
  Video,
  Monitor,
  MonitorOff,
  Play,
  Square,
  ShieldAlert,
  Check,
  Ban,
  Brain,
  Trash2,
  Plus,
  Download,
  ExternalLink,
  Code2,
  Image as ImageIcon,
  FileText,
  Globe,
  Cpu,
  History,
  Send,
  Sparkles,
  Layers,
  Search,
  RotateCcw,
  AlertTriangle,
  Terminal,
  Lock,
} from 'lucide-react';
import { useJarvisLive, type JarvisVoiceName } from '../hooks/useJarvisLive.ts';
import { parseSseBuffer, flushSseBuffer } from '../utils/sseParser.ts';

type JarvisTab = 'live' | 'agent' | 'memory' | 'skills';

interface AgentStepView {
  stepNumber: number;
  phase: string;
  title: string;
  thought?: string;
  agentRole?: string;
  toolName?: string;
  toolInputSummary?: string;
  status: string;
  resultSummary?: string;
  startedAt: string;
  completedAt?: string;
}

interface AgentDeliverableView {
  id: string;
  kind: 'web_app' | 'image' | 'document' | 'research' | 'memory' | 'workspace_action';
  title: string;
  subtitle?: string;
  url?: string;
  previewHtml?: string;
  studioTarget?: 'code' | 'vision' | 'cinema' | 'music' | 'document' | 'library' | 'plugins' | 'settings';
  appId?: string;
  createdAt: string;
}

interface PendingApprovalView {
  approvalId: string;
  toolName: string;
  actionTitle: string;
  riskSummary: string;
  argsPreview: string;
  dryRunPreview?: string;
}

interface MissionHistoryItem {
  id: string;
  goal: string;
  status: string;
  stepsCompleted: number;
  maxSteps: number;
  providerUsed?: string;
  totPlanSummary?: string;
  critiqueScore?: number;
  quickSuggestions?: string[];
  steps: AgentStepView[];
  deliverables: AgentDeliverableView[];
  finalAnswer?: string;
  createdAt: string;
}

interface MemoryFactItem {
  id: string;
  fact: string;
  category: 'preference' | 'project' | 'workflow' | 'identity';
  projectScope?: string;
  updatedAt: string;
}

interface JarvisStatusInfo {
  liveVoiceReady: boolean;
  agentBrainReady: boolean;
  primaryBrain: string;
  liveModel: string;
  blazeZeroCostMode: boolean;
  v2HyperReady?: boolean;
  totalLogics?: number;
  totalSkills?: number;
  memoryCount: number;
  missionCount: number;
}

interface V2LogicItem {
  num: number;
  id: string;
  categoryId: string;
  categoryLabel: string;
  title: string;
  summary: string;
  tier: string;
  blazeMode: string;
}

interface V2SkillItem {
  num: number;
  id: string;
  slug: string;
  packId: string;
  packLabel: string;
  name: string;
  description: string;
  permissionScope: 'read_only' | 'compute_sandbox' | 'workspace_write' | 'external_network' | 'high_risk_deploy';
  requiresApproval: boolean;
  subAgentRole: string;
  studioTarget: 'chat' | 'code' | 'vision' | 'cinema' | 'music' | 'document' | 'library' | 'plugins' | 'settings';
  keywords: string[];
}

interface V2MacroItem {
  id: string;
  name: string;
  description: string;
  skillIds: string[];
  createdAt: string;
}

interface V2SwarmCheckpoint {
  id: string;
  goal: string;
  normalizedGoal: string;
  detectedSinglish: boolean;
  confidence: number;
  criticNotes: string[];
  nodes: Array<{
    nodeId: string;
    wave: number;
    role: string;
    skillId: string;
    skillName: string;
    permissionScope: string;
    requiresApproval: boolean;
    objective: string;
  }>;
  status: string;
  createdAt: string;
}

export interface JarvisCommandModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: JarvisTab;
  initialGoal?: string;
  onNavigateWorkspace: (
    target: 'code' | 'vision' | 'cinema' | 'music' | 'document' | 'library' | 'plugins' | 'settings'
  ) => void;
}

const QUICK_STARTER_PRESETS = [
  {
    label: 'Research + PDF Report',
    hint: 'Searches live web & saves downloadable PDF',
    goal: 'Research the top 5 AI productivity trends for small businesses in 2026 and create a clean downloadable PDF executive report.',
  },
  {
    label: 'Build Complete Web App',
    hint: 'Designs, codes, syntax-checks & saves to Code Studio',
    goal: 'Build a sleek interactive personal expense tracker web app with charts, categories, and local storage persistence.',
  },
  {
    label: 'Brand Logo + Launch Brief',
    hint: 'Generates custom artwork & Word summary',
    goal: 'Generate a modern minimalist coffee shop logo in Vision Studio and write a 1-page Word (.docx) brand launch guide.',
  },
  {
    label: 'Check Saved Workspace Files',
    hint: 'Inspects your Files Library & summarizes assets',
    goal: 'Search my Files Library, summarize what files or projects are saved, and suggest helpful next improvements.',
  },
];

export const JarvisCommandModal: React.FC<JarvisCommandModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'live',
  initialGoal = '',
  onNavigateWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<JarvisTab>(initialTab);
  const [statusInfo, setStatusInfo] = useState<JarvisStatusInfo | null>(null);
  const [voiceName, setVoiceName] = useState<JarvisVoiceName>('Zephyr');
  const [extendedThinking, setExtendedThinking] = useState(false);
  const [textNudge, setTextNudge] = useState('');

  // Autonomous Agent Mission State
  const [goalInput, setGoalInput] = useState(initialGoal);
  const [maxSteps, setMaxSteps] = useState(8);
  const [missionRunning, setMissionRunning] = useState(false);
  const [activeMissionId, setActiveMissionId] = useState<string | null>(null);
  const [steps, setSteps] = useState<AgentStepView[]>([]);
  const [deliverables, setDeliverables] = useState<AgentDeliverableView[]>([]);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalView | null>(null);
  const [finalAnswer, setFinalAnswer] = useState<string>('');
  const [totPlanSummary, setTotPlanSummary] = useState<string>('');
  const [critiqueScore, setCritiqueScore] = useState<number | null>(null);
  const [quickSuggestions, setQuickSuggestions] = useState<string[]>([]);
  const [missionError, setMissionError] = useState<string | null>(null);
  const [previewAppHtml, setPreviewAppHtml] = useState<{ title: string; html: string } | null>(null);
  const [meetingDocMsg, setMeetingDocMsg] = useState<string | null>(null);

  // Memory, Scope, Encrypted Backup & Style DNA State
  const [memories, setMemories] = useState<MemoryFactItem[]>([]);
  const [missionsHistory, setMissionsHistory] = useState<MissionHistoryItem[]>([]);
  const [newMemoryFact, setNewMemoryFact] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] =
    useState<MemoryFactItem['category']>('preference');
  const [memoryProjectScope, setMemoryProjectScope] = useState<string>('');
  const [vaultPassword, setVaultPassword] = useState<string>('');
  const [vaultBackupStatus, setVaultBackupStatus] = useState<string | null>(null);
  const [styleDna, setStyleDna] = useState<{
    preferredLanguages?: string[];
    topCategories?: string[];
    codingStackBias?: string[];
    memoryCount?: number;
  } | null>(null);

  // RaOne v2 Hyper-Engine State (200 Logics, 200 Skills, Swarm Checkpoints & Macros)
  const [agentDryRun, setAgentDryRun] = useState(false);
  const [swarmPlanPreview, setSwarmPlanPreview] = useState<V2SwarmCheckpoint | null>(null);
  const [swarmPlanningLoading, setSwarmPlanningLoading] = useState(false);
  const [v2Checkpoints, setV2Checkpoints] = useState<V2SwarmCheckpoint[]>([]);
  const [v2Logics, setV2Logics] = useState<V2LogicItem[]>([]);
  const [v2Skills, setV2Skills] = useState<V2SkillItem[]>([]);
  const [v2Macros, setV2Macros] = useState<V2MacroItem[]>([]);
  const [v2Overview, setV2Overview] = useState<{ totalLogics: number; totalSkills: number } | null>(null);
  const [skillsSubView, setSkillsSubView] = useState<'skills' | 'logics' | 'macros'>('skills');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [packFilter, setPackFilter] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<V2SkillItem | null>(null);
  const [skillInputText, setSkillInputText] = useState('');
  const [skillDryRun, setSkillDryRun] = useState(true);
  const [skillExecLoading, setSkillExecLoading] = useState(false);
  const [skillExecResult, setSkillExecResult] = useState<any>(null);
  const [macroName, setMacroName] = useState('');
  const [macroSkillIdsInput, setMacroSkillIdsInput] = useState('S017, S042, S198');
  const [macroRunInput, setMacroRunInput] = useState('');
  const [macroExecResult, setMacroExecResult] = useState<any>(null);
  const [forgetTopicInput, setForgetTopicInput] = useState('');
  const [forgetTopicStatus, setForgetTopicStatus] = useState<string | null>(null);

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const abortFetchRef = useRef<AbortController | null>(null);

  const loadStatusAndLists = useCallback(async () => {
    try {
      const scopeQuery = memoryProjectScope.trim()
        ? `?projectScope=${encodeURIComponent(memoryProjectScope.trim())}`
        : '';
      const [statusRes, memRes, misRes, dnaRes, v2CatRes, v2ChkRes] = await Promise.all([
        fetch('/api/jarvis/status'),
        fetch(`/api/jarvis/memory${scopeQuery}`),
        fetch('/api/jarvis/missions'),
        fetch('/api/super/memory/style-dna'),
        fetch('/api/super/v2/catalog'),
        fetch('/api/super/v2/swarm/checkpoints'),
      ]);
      if (statusRes.ok) {
        setStatusInfo(await statusRes.json());
      }
      if (memRes.ok) {
        const d = await memRes.json();
        setMemories(Array.isArray(d?.items) ? d.items : []);
      }
      if (misRes.ok) {
        const m = await misRes.json();
        setMissionsHistory(Array.isArray(m?.missions) ? m.missions : []);
      }
      if (dnaRes.ok) {
        const dna = await dnaRes.json();
        setStyleDna(dna?.dna || dna || null);
      }
      if (v2CatRes.ok) {
        const cat = await v2CatRes.json();
        if (cat?.overview) setV2Overview(cat.overview);
        if (Array.isArray(cat?.logics)) setV2Logics(cat.logics);
        if (Array.isArray(cat?.skills)) {
          setV2Skills(cat.skills);
          setSelectedSkill((prev) => prev || cat.skills[0] || null);
        }
        if (Array.isArray(cat?.macros)) setV2Macros(cat.macros);
      }
      if (v2ChkRes.ok) {
        const chk = await v2ChkRes.json();
        if (Array.isArray(chk?.checkpoints)) setV2Checkpoints(chk.checkpoints);
      }
    } catch {
      // ignore transient offline read error
    }
  }, [memoryProjectScope]);

  const launchAutonomousMission = useCallback(
    async (goalOverride?: string, resumeMissionId?: string) => {
      const cleanGoal = String(goalOverride ?? goalInput).trim();
      if ((!cleanGoal && !resumeMissionId) || missionRunning) return;

      setActiveTab('agent');
      if (cleanGoal) setGoalInput(cleanGoal);
      setMissionRunning(true);
      setActiveMissionId(resumeMissionId || null);
      if (!resumeMissionId) {
        setSteps([]);
        setDeliverables([]);
        setFinalAnswer('');
        setTotPlanSummary('');
        setCritiqueScore(null);
        setQuickSuggestions([]);
      }
      setPendingApproval(null);
      setMissionError(null);

      const controller = new AbortController();
      abortFetchRef.current = controller;

      try {
        const endpoint = resumeMissionId ? '/api/jarvis/agent/resume' : '/api/jarvis/agent/run';
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            resumeMissionId
              ? { missionId: resumeMissionId, maxSteps }
              : {
                  goal: cleanGoal,
                  maxSteps,
                  projectScope: memoryProjectScope.trim() || undefined,
                  dryRun: agentDryRun,
                }
          ),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const errJson = await response.json().catch(() => ({}));
          throw new Error(errJson?.message || errJson?.error || `Agent error (${response.status})`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuf = '';

        const handleEvent = (evt: any) => {
          if (!evt || typeof evt !== 'object') return;
          if (evt.type === 'mission_started' && evt.mission?.id) {
            setActiveMissionId(evt.mission.id);
            if (evt.mission.totPlanSummary) {
              setTotPlanSummary(evt.mission.totPlanSummary);
            }
          } else if (evt.type === 'step_started' && evt.step) {
            setSteps((prev) => [...prev, evt.step]);
          } else if (evt.type === 'step_updated' && evt.step) {
            setSteps((prev) => {
              const idx = prev.findIndex((s) => s.stepNumber === evt.step.stepNumber);
              if (idx === -1) return [...prev, evt.step];
              const copy = [...prev];
              copy[idx] = evt.step;
              return copy;
            });
          } else if (evt.type === 'approval_required' && evt.approval) {
            setPendingApproval(evt.approval);
          } else if (evt.type === 'approval_resolved') {
            setPendingApproval(null);
          } else if (evt.type === 'deliverable_created' && evt.deliverable) {
            setDeliverables((prev) => [...prev, evt.deliverable]);
          } else if (evt.type === 'workspace_navigate' && evt.target) {
            onNavigateWorkspace(evt.target);
          } else if (evt.type === 'mission_completed' && evt.mission) {
            setFinalAnswer(evt.mission.finalAnswer || 'Mission finished.');
            if (evt.mission.totPlanSummary) setTotPlanSummary(evt.mission.totPlanSummary);
            if (typeof evt.mission.critiqueScore === 'number') setCritiqueScore(evt.mission.critiqueScore);
            if (Array.isArray(evt.mission.quickSuggestions)) setQuickSuggestions(evt.mission.quickSuggestions);
            setPendingApproval(null);
          } else if (evt.type === 'mission_aborted') {
            setFinalAnswer('Mission halted cleanly by emergency stop. Checkpoint saved for resume.');
            setPendingApproval(null);
          } else if (evt.type === 'mission_failed') {
            setMissionError(evt.error || 'Autonomous agent encountered an error.');
            setPendingApproval(null);
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuf += decoder.decode(value, { stream: true });
          const parsed = parseSseBuffer(sseBuf);
          sseBuf = parsed.rest;
          for (const frame of parsed.events) {
            handleEvent(frame.json);
          }
        }
        for (const frame of flushSseBuffer(sseBuf)) {
          handleEvent(frame.json);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setMissionError(err?.message || 'Unable to run Autonomous Agent.');
        }
      } finally {
        abortFetchRef.current = null;
        setMissionRunning(false);
        loadStatusAndLists();
      }
    },
    [goalInput, maxSteps, missionRunning, agentDryRun, memoryProjectScope, onNavigateWorkspace, loadStatusAndLists]
  );

  const live = useJarvisLive({
    onWorkspaceNavigate: (target) => {
      onNavigateWorkspace(target as any);
    },
    onLaunchMissionFromVoice: (voiceGoal) => {
      launchAutonomousMission(voiceGoal);
    },
    onMemoryUpdated: () => {
      loadStatusAndLists();
    },
  });

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (initialGoal) setGoalInput(initialGoal);
      loadStatusAndLists();
    } else {
      live.stopSession();
    }
  }, [isOpen, initialTab, initialGoal, loadStatusAndLists]);

  if (!isOpen) return null;

  const handleAbortMission = async () => {
    if (activeMissionId) {
      await fetch('/api/jarvis/agent/abort', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ missionId: activeMissionId }),
      }).catch(() => {});
    }
    abortFetchRef.current?.abort();
    setMissionRunning(false);
    setPendingApproval(null);
  };

  const handleApprovalDecision = async (decision: 'allow' | 'allow_always' | 'deny') => {
    if (!activeMissionId || !pendingApproval) return;
    await fetch('/api/jarvis/agent/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        missionId: activeMissionId,
        approvalId: pendingApproval.approvalId,
        decision,
      }),
    }).catch(() => {});
    setPendingApproval(null);
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryFact.trim()) return;
    const res = await fetch('/api/jarvis/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fact: newMemoryFact.trim(),
        category: newMemoryCategory,
        projectScope: memoryProjectScope.trim() || undefined,
      }),
    });
    if (res.ok) {
      setNewMemoryFact('');
      loadStatusAndLists();
    }
  };

  const handleExportEncryptedVault = async () => {
    if (vaultPassword.trim().length < 6) {
      setVaultBackupStatus('Enter a passphrase (min 6 chars) to encrypt vault backup.');
      return;
    }
    const res = await fetch('/api/super/memory/export-encrypted', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: vaultPassword.trim() }),
    });
    if (res.ok) {
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `raone_memory_vault_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setVaultBackupStatus('Zero-Knowledge Encrypted Memory Vault exported cleanly.');
    } else {
      const errData = await res.json().catch(() => ({}));
      setVaultBackupStatus(errData?.error || 'Could not export memory vault.');
    }
  };

  const handleExportMeetingPdf = async () => {
    if (live.transcriptEntries.length === 0) return;
    setMeetingDocMsg('Generating PDF...');
    try {
      const transcriptText = live.transcriptEntries
        .map((t) => `[${t.role.toUpperCase()}] ${t.text}`)
        .join('\n');
      const res = await fetch('/api/super/docs/meeting-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'J.A.R.V.I.S. Live Session Summary', transcript: transcriptText }),
      });
      if (res.ok) {
        const data = await res.json();
        setMeetingDocMsg(data?.asset?.url ? `Saved PDF: ${data.asset.url}` : 'Meeting PDF saved to Files Library.');
      } else {
        setMeetingDocMsg('Could not export PDF right now.');
      }
    } catch {
      setMeetingDocMsg('Network error exporting PDF.');
    }
  };

  const handleDeleteMemory = async (id: string) => {
    await fetch(`/api/jarvis/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadStatusAndLists();
  };

  const handleDeleteMission = async (id: string) => {
    await fetch(`/api/jarvis/missions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadStatusAndLists();
  };

  const handlePreviewSwarmDag = async () => {
    const clean = goalInput.trim();
    if (!clean) return;
    setSwarmPlanningLoading(true);
    try {
      const res = await fetch('/api/super/v2/swarm/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: clean }),
      });
      if (res.ok) {
        const data = await res.json();
        setSwarmPlanPreview(data?.checkpoint || null);
        loadStatusAndLists();
      }
    } finally {
      setSwarmPlanningLoading(false);
    }
  };

  const handleRollbackCheckpoint = async (checkpointId: string) => {
    const res = await fetch('/api/super/v2/swarm/rollback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkpointId }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.checkpoint) {
        setSwarmPlanPreview(data.checkpoint);
        setGoalInput(data.checkpoint.goal || '');
      }
      loadStatusAndLists();
    }
  };

  const handleExecuteSkill = async (approvedExternal = false) => {
    if (!selectedSkill) return;
    setSkillExecLoading(true);
    try {
      const res = await fetch('/api/super/v2/skills/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skillId: selectedSkill.id,
          inputText: skillInputText,
          dryRun: approvedExternal ? false : skillDryRun,
          approvedExternal,
        }),
      });
      const data = await res.json();
      setSkillExecResult(data);
    } catch (err: any) {
      setSkillExecResult({ ok: false, summary: err?.message || 'Execution failed.' });
    } finally {
      setSkillExecLoading(false);
    }
  };

  const handleSaveMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    const skillIds = macroSkillIdsInput
      .split(/[\s,]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (!macroName.trim() || skillIds.length === 0) return;
    const res = await fetch('/api/super/v2/macros', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: macroName.trim(), skillIds }),
    });
    if (res.ok) {
      setMacroName('');
      loadStatusAndLists();
    }
  };

  const handleRunMacro = async (macroId: string, dryRunMode: boolean) => {
    const res = await fetch(`/api/super/v2/macros/${encodeURIComponent(macroId)}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inputText: macroRunInput, dryRun: dryRunMode }),
    });
    if (res.ok) {
      setMacroExecResult(await res.json());
    }
  };

  const handleDeleteMacro = async (macroId: string) => {
    await fetch(`/api/super/v2/macros/${encodeURIComponent(macroId)}`, { method: 'DELETE' });
    loadStatusAndLists();
  };

  const handleForgetByTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forgetTopicInput.trim().length < 2) return;
    const res = await fetch('/api/super/v2/memory/forget', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: forgetTopicInput.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setForgetTopicStatus(`Erased ${data.removedCount || 0} matching memory item(s).`);
      setForgetTopicInput('');
      loadStatusAndLists();
    } else {
      setForgetTopicStatus(data?.error || 'Could not erase memory items.');
    }
  };

  const orbScale = 1 + Math.min(0.18, (live.audioLevel / 100) * 0.18);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-xl">
      <div className="w-full max-w-5xl max-h-[94dvh] flex flex-col bg-[#0B0F17] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-[#0E1420]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/RaOne_Logo_c8b49006.png"
              alt="RaOne J.A.R.V.I.S."
              className="w-9 h-9 rounded-full object-cover border border-amber-500/40 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                J.A.R.V.I.S. &amp; Autonomous Agent
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>{statusInfo?.primaryBrain || 'Multi-Provider Core'}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {v2Overview?.totalLogics || statusInfo?.totalLogics || 200} Logics ·{' '}
                  {v2Overview?.totalSkills || statusInfo?.totalSkills || 200} Skills
                </span>
                <span aria-hidden="true">·</span>
                <span>Zero-Cost Blaze Mode</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Segmented Mode Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800 flex-wrap">
              <button
                type="button"
                onClick={() => setActiveTab('live')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors min-h-[36px] ${
                  activeTab === 'live'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Voice &amp; Vision
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('agent')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors min-h-[36px] ${
                  activeTab === 'agent'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Autonomous Agent
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('skills')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors min-h-[36px] flex items-center gap-1.5 ${
                  activeTab === 'skills'
                    ? 'bg-emerald-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Skills &amp; Logics</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('memory')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors min-h-[36px] ${
                  activeTab === 'memory'
                    ? 'bg-slate-200 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Memory &amp; History
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                live.stopSession();
                onClose();
              }}
              aria-label="Close J.A.R.V.I.S. Command Center"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 chat-scroll-area">
          {/* ================= TAB 1: LIVE VOICE & VISION ================= */}
          {activeTab === 'live' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Core Reactor HUD + Simple Controls */}
              <div className="lg:col-span-5 flex flex-col items-center p-5 rounded-2xl bg-[#101726] border border-slate-800 space-y-5">
                <div className="text-center space-y-1">
                  <div className="text-sm font-semibold text-white">
                    Live Voice &amp; Screen Companion
                  </div>
                  <div className="text-xs text-slate-400">
                    Speak naturally in Sinhala, Singlish, or English · Interrupt anytime
                  </div>
                </div>

                {/* Animated Audio-Reactive Core Orb */}
                <div className="relative flex items-center justify-center w-44 h-44 my-2">
                  <div
                    className={`absolute inset-0 rounded-full border border-dashed transition-all duration-300 ${
                      live.connectionState === 'live'
                        ? 'border-sky-400/50 animate-spin-slow'
                        : 'border-slate-700/60'
                    }`}
                  />
                  <div
                    className={`absolute inset-3 rounded-full border transition-all duration-300 ${
                      live.isJarvisSpeaking
                        ? 'border-amber-400/60 animate-spin-reverse'
                        : 'border-cyan-500/25'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      live.connectionState === 'live' || live.connectionState === 'connecting'
                        ? live.stopSession()
                        : live.startSession({ voiceName, extendedThinking })
                    }
                    style={{ transform: `scale(${orbScale})` }}
                    className={`relative w-28 h-28 rounded-full flex flex-col items-center justify-center gap-1 border-2 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      live.connectionState === 'live'
                        ? live.isJarvisSpeaking
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-[0_0_40px_rgba(245,158,11,0.35)]'
                          : 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-[0_0_40px_rgba(56,189,248,0.35)]'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-400'
                    }`}
                  >
                    {live.connectionState === 'live' ? (
                      <>
                        <Square className="w-6 h-6 fill-current" />
                        <span className="text-[11px] font-semibold">Stop</span>
                      </>
                    ) : live.connectionState === 'connecting' ? (
                      <>
                        <Cpu className="w-6 h-6 animate-spin" />
                        <span className="text-[11px] font-semibold">Connecting</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-7 h-7 text-sky-400" />
                        <span className="text-[11px] font-semibold">Start Live</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Real Audio Waveform Bars */}
                <div className="flex items-center gap-1.5 h-8">
                  {[35, 65, 95, 55, 85, 100, 70, 50, 80, 40].map((mult, idx) => (
                    <span
                      key={idx}
                      className={`w-1.5 rounded-full transition-all duration-100 ${
                        live.isJarvisSpeaking ? 'bg-amber-400' : 'bg-sky-400'
                      }`}
                      style={{
                        height:
                          live.connectionState === 'live'
                            ? `${Math.max(6, Math.round((live.audioLevel * mult) / 100))}px`
                            : '6px',
                        opacity: live.connectionState === 'live' ? 0.95 : 0.25,
                      }}
                    />
                  ))}
                </div>

                {/* Primary Audio & Vision Action Buttons */}
                <div className="grid grid-cols-3 gap-2 w-full">
                  <button
                    type="button"
                    disabled={live.connectionState !== 'live'}
                    onClick={live.toggleMute}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium border transition-colors min-h-[42px] disabled:opacity-40 ${
                      live.isMicMuted
                        ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {live.isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{live.isMicMuted ? 'Muted' : 'Mic On'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={live.connectionState !== 'live'}
                    onClick={() =>
                      live.isCameraActive
                        ? live.stopVideoCapture()
                        : live.startVisionStream('camera', videoPreviewRef.current)
                    }
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium border transition-colors min-h-[42px] disabled:opacity-40 ${
                      live.isCameraActive
                        ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <Video className="w-4 h-4" />
                    <span>{live.isCameraActive ? 'Cam On' : 'Camera'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={live.connectionState !== 'live'}
                    onClick={() =>
                      live.isScreenShareActive
                        ? live.stopVideoCapture()
                        : live.startVisionStream('screen', videoPreviewRef.current)
                    }
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium border transition-colors min-h-[42px] disabled:opacity-40 ${
                      live.isScreenShareActive
                        ? 'bg-sky-950/60 border-sky-500/50 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {live.isScreenShareActive ? (
                      <MonitorOff className="w-4 h-4" />
                    ) : (
                      <Monitor className="w-4 h-4" />
                    )}
                    <span>{live.isScreenShareActive ? 'Sharing' : 'Screen'}</span>
                  </button>
                </div>

                {live.connectionState === 'live' && (
                  <button
                    type="button"
                    onClick={live.triggerBargeIn}
                    className="w-full py-2 px-3 rounded-xl border border-amber-500/40 bg-amber-950/30 hover:bg-amber-950/50 text-amber-200 text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Interrupt / Barge-In Now</span>
                  </button>
                )}

                {/* HUD Status Telemetry Strip (Logics 01, 02, 03, 08, 10) */}
                <div className="w-full flex flex-wrap items-center justify-between gap-1.5 text-[11px] bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                  <button
                    type="button"
                    onClick={live.toggleVad}
                    className={`px-2 py-0.5 rounded font-medium ${
                      live.vadEnabled
                        ? live.vadSpeaking
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                    title="Adaptive Noise-Gate & VAD saves 60% bandwidth"
                  >
                    VAD: {live.vadEnabled ? (live.vadSpeaking ? 'Voice' : 'Gate Ready') : 'Off'}
                  </button>
                  <span className="text-slate-400">
                    Tone: <strong className="text-slate-200 capitalize">{live.detectedUrgency}</strong>
                  </span>
                  <span className="text-emerald-300 font-mono" title="Static frames skipped at $0 Blaze cost">
                    Skipped: {live.staticFramesSkipped}
                  </span>
                  <button
                    type="button"
                    onClick={live.toggleSilentMode}
                    className={`px-2 py-0.5 rounded font-medium ${
                      live.silentMode
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                    title="Silent Whisper Mode (Text HUD responses only)"
                  >
                    {live.silentMode ? 'Whisper On' : 'Voice Out'}
                  </button>
                </div>

                {/* Simple Voice Persona + Deep Thinking + Quick Persona Presets (Logic 06) */}
                <div className="w-full pt-3 border-t border-slate-800 space-y-2.5 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['Fenrir', 'Coding (Fenrir)'],
                        ['Zephyr', 'Balanced (Zephyr)'],
                        ['Kore', 'Sinhala Clarity (Kore)'],
                      ] as const
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVoiceName(v)}
                        className={`px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                          voiceName === v
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-semibold'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Voice Style</span>
                      <select
                        value={voiceName}
                        onChange={(e) => setVoiceName(e.target.value as JarvisVoiceName)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 focus:outline-none focus:border-sky-400"
                      >
                        <option value="Zephyr">Zephyr (Balanced)</option>
                        <option value="Fenrir">Fenrir (Deep Jarvis)</option>
                        <option value="Kore">Kore (Warm Studio)</option>
                        <option value="Puck">Puck (Energetic)</option>
                        <option value="Charon">Charon (Calm Pro)</option>
                      </select>
                    </label>
                    <div className="space-y-1">
                      <span className="text-slate-400 block">Deep Thinking</span>
                      <button
                        type="button"
                        onClick={() => setExtendedThinking((v) => !v)}
                        className={`w-full py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                          extendedThinking
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {extendedThinking ? 'Extended On' : 'Fast Standard'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Camera/Screen Feed + Visual Annotation SVG Overlay + Bilingual Transcript */}
              <div className="lg:col-span-7 flex flex-col gap-4">
                {(live.isCameraActive || live.isScreenShareActive) && (
                  <div className="rounded-2xl overflow-hidden border border-sky-500/30 bg-black relative">
                    <div className="relative">
                      <video
                        ref={videoPreviewRef}
                        muted
                        playsInline
                        className="w-full max-h-56 object-contain bg-black"
                      />
                      {live.hudAnnotations.length > 0 && (
                        <svg
                          viewBox="0 0 1000 1000"
                          preserveAspectRatio="none"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          {live.hudAnnotations.map((ann) => {
                            const [ymin, xmin, ymax, xmax] = ann.box2d;
                            const stroke =
                              ann.severity === 'error'
                                ? '#f43f5e'
                                : ann.severity === 'warning'
                                ? '#f59e0b'
                                : '#38bdf8';
                            return (
                              <g key={ann.id}>
                                <rect
                                  x={xmin}
                                  y={ymin}
                                  width={Math.max(20, xmax - xmin)}
                                  height={Math.max(20, ymax - ymin)}
                                  fill="none"
                                  stroke={stroke}
                                  strokeWidth="6"
                                  rx="12"
                                />
                                <rect
                                  x={xmin}
                                  y={Math.max(0, ymin - 42)}
                                  width={Math.min(480, ann.label.length * 14 + 28)}
                                  height="36"
                                  fill="rgba(2,6,23,0.85)"
                                  rx="6"
                                />
                                <text
                                  x={xmin + 10}
                                  y={Math.max(24, ymin - 18)}
                                  fill={stroke}
                                  fontSize="24"
                                  fontWeight="700"
                                >
                                  {ann.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      )}
                    </div>
                    <div className="px-3 py-1.5 bg-slate-950/90 text-xs text-sky-300 flex items-center justify-between">
                      <span>
                        {live.isScreenShareActive
                          ? 'Screen vision active (diff-frame smart streaming)'
                          : 'Camera vision active (diff-frame smart streaming)'}
                      </span>
                      <div className="flex items-center gap-3">
                        {live.hudAnnotations.length > 0 && (
                          <button
                            type="button"
                            onClick={live.clearAnnotations}
                            className="text-amber-300 hover:text-amber-200 font-medium"
                          >
                            Clear HUD ({live.hudAnnotations.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={live.stopVideoCapture}
                          className="text-rose-300 hover:text-rose-200 font-medium"
                        >
                          Stop Sharing
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {live.hazardAlert && (
                  <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/50 text-xs text-rose-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{live.hazardAlert}</span>
                    </div>
                    <button
                      type="button"
                      onClick={live.clearHazardAlert}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 text-slate-200 text-[11px] shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {live.liveError && (
                  <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>{live.liveError}</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('agent')}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold shrink-0"
                    >
                      Use Autonomous Agent
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">Live Bilingual Transcript &amp; Action Notes</span>
                  {live.transcriptEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportMeetingPdf}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-medium flex items-center gap-1"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Summarize Transcript → PDF</span>
                    </button>
                  )}
                </div>
                {meetingDocMsg && (
                  <div className="px-3 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/35 text-[11px] text-emerald-200">
                    {meetingDocMsg}
                  </div>
                )}

                <div className="flex-1 min-h-[260px] max-h-[360px] overflow-y-auto p-4 rounded-2xl bg-[#101726] border border-slate-800 space-y-3 chat-scroll-area">
                  {live.transcriptEntries.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-2 text-slate-400 text-xs">
                      <Sparkles className="w-6 h-6 text-sky-400" />
                      <div className="text-sm font-medium text-slate-200">
                        Ready for your voice or screen command
                      </div>
                      <p className="max-w-md leading-relaxed">
                        Click &ldquo;Start Live&rdquo; and say anything in Sinhala, Singlish, or English — for example:
                        &ldquo;Jarvis, open Vision Studio&rdquo;, &ldquo;Remember I prefer dark UI&rdquo;, or
                        &ldquo;Research top coffee trends and build a PDF report.&rdquo;
                      </p>
                    </div>
                  ) : (
                    live.transcriptEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className={`p-3 rounded-xl text-xs leading-relaxed ${
                          entry.role === 'user'
                            ? 'bg-sky-500/15 border border-sky-500/30 text-sky-100 ml-8'
                            : entry.role === 'jarvis'
                            ? 'bg-slate-900 border border-slate-700 text-slate-100 mr-8'
                            : 'bg-slate-900/50 text-slate-400 text-center'
                        }`}
                      >
                        <div className="text-[11px] font-semibold text-slate-400 mb-0.5">
                          {entry.role === 'user'
                            ? 'You'
                            : entry.role === 'jarvis'
                            ? 'J.A.R.V.I.S.'
                            : 'Session Note'}
                        </div>
                        <div>{entry.text}</div>
                      </div>
                    ))
                  )}
                </div>

                {/* Optional Text Nudge while live */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!textNudge.trim()) return;
                    if (live.connectionState === 'live') {
                      live.sendTextNudge(textNudge);
                      setTextNudge('');
                    } else {
                      launchAutonomousMission(textNudge);
                      setTextNudge('');
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={textNudge}
                    onChange={(e) => setTextNudge(e.target.value)}
                    placeholder={
                      live.connectionState === 'live'
                        ? 'Send a quick typed note during live call...'
                        : 'Or type a command directly to launch Autonomous Agent...'
                    }
                    className="flex-1 bg-[#101726] border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 min-h-[42px]"
                  >
                    <Send className="w-4 h-4" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ================= TAB 2: AUTONOMOUS AGENT ================= */}
          {activeTab === 'agent' && (
            <div className="space-y-5">
              {/* Quick 1-Tap Starter Presets */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {QUICK_STARTER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={missionRunning}
                    onClick={() => launchAutonomousMission(preset.goal)}
                    className="text-left p-3.5 rounded-xl bg-[#101726] hover:bg-[#162033] border border-slate-800 hover:border-amber-400/50 transition-colors disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-white">{preset.label}</div>
                    <div className="text-[11px] text-slate-400 mt-1 leading-snug">{preset.hint}</div>
                  </button>
                ))}
              </div>

              {/* Mission Goal Form + Kill Switch */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  launchAutonomousMission();
                }}
                className="p-4 rounded-2xl bg-[#101726] border border-slate-800 space-y-3"
              >
                <label className="block text-xs font-medium text-slate-300">
                  Describe your multi-step goal (Sinhala, Singlish, or English)
                </label>
                <textarea
                  rows={3}
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="Example: Research best Sri Lankan tea export markets in 2026, design a brand logo, and export a PDF brief..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 resize-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                    <span>Max Steps Budget:</span>
                    <select
                      value={maxSteps}
                      onChange={(e) => setMaxSteps(Number(e.target.value))}
                      disabled={missionRunning}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value={4}>4 Steps (Fast)</option>
                      <option value={8}>8 Steps (Balanced)</option>
                      <option value={12}>12 Steps (Deep Multi-Studio)</option>
                    </select>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={agentDryRun}
                        onChange={(e) => setAgentDryRun(e.target.checked)}
                        disabled={missionRunning}
                        className="rounded border-slate-700 bg-slate-900 text-emerald-400"
                      />
                      <span>Dry-Run Safe Mode</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePreviewSwarmDag}
                      disabled={!goalInput.trim() || swarmPlanningLoading || missionRunning}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-medium min-h-[40px]"
                    >
                      {swarmPlanningLoading ? 'Planning...' : 'Preview Swarm DAG'}
                    </button>
                    {missionRunning ? (
                      <button
                        type="button"
                        onClick={handleAbortMission}
                        className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 min-h-[40px]"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop Now</span>
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!goalInput.trim()}
                        className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center gap-2 min-h-[40px]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{agentDryRun ? 'Simulate Mission' : 'Launch Agent'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </form>

              {/* Hierarchical 3-Wave Swarm DAG Preview + Time-Travel Rollback Checkpoints */}
              {(swarmPlanPreview || v2Checkpoints.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {swarmPlanPreview && (
                    <div className="lg:col-span-7 p-4 rounded-2xl bg-[#101726] border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          Swarm DAG Decomposition ({swarmPlanPreview.nodes.length} Nodes · 3 Waves)
                        </span>
                        <span className="text-[11px] font-mono text-emerald-300 tabular-nums">
                          {Math.round(swarmPlanPreview.confidence * 100)}% match
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[1, 2, 3].map((waveNum) => (
                          <div key={waveNum} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                            <div className="text-[11px] font-semibold text-sky-300">
                              Wave {waveNum} {waveNum === 1 ? '(Plan)' : waveNum === 2 ? '(Parallel Workers)' : '(QA Critic)'}
                            </div>
                            {swarmPlanPreview.nodes
                              .filter((n) => n.wave === waveNum)
                              .map((n) => (
                                <div key={n.nodeId} className="text-[11px] text-slate-300 leading-snug">
                                  <span className="font-mono text-amber-300">{n.skillId}</span> · {n.skillName}
                                </div>
                              ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {v2Checkpoints.length > 0 && (
                    <div className={`${swarmPlanPreview ? 'lg:col-span-5' : 'lg:col-span-12'} p-4 rounded-2xl bg-[#101726] border border-slate-800 space-y-2.5`}>
                      <div className="text-xs font-semibold text-white flex items-center justify-between">
                        <span>Time-Travel Checkpoints</span>
                        <span className="text-[11px] text-slate-400 tabular-nums">{v2Checkpoints.length}</span>
                      </div>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto chat-scroll-area">
                        {v2Checkpoints.slice(0, 6).map((chk) => (
                          <div
                            key={chk.id}
                            className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="text-slate-200 truncate">{chk.goal}</div>
                              <div className="text-slate-500 font-mono">
                                {chk.id} · {chk.status}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRollbackCheckpoint(chk.id)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 font-medium flex items-center gap-1 shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Rollback</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Human-in-the-Loop Approval Guard + Dry-Run Diff Preview + Allow Always (Logics 18 & 19) */}
              {pendingApproval && (
                <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/60 space-y-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="text-sm font-semibold text-amber-200">
                        Permission Required: {pendingApproval.actionTitle}
                      </div>
                      <div className="text-xs text-amber-100/80">{pendingApproval.riskSummary}</div>
                      {pendingApproval.dryRunPreview && (
                        <div className="text-[11px] bg-emerald-950/40 border border-emerald-500/35 text-emerald-200 p-2 rounded-lg">
                          Dry-Run Impact: {pendingApproval.dryRunPreview}
                        </div>
                      )}
                      <pre className="text-[11px] font-mono bg-black/40 p-2 rounded-lg text-slate-300 overflow-x-auto">
                        {pendingApproval.argsPreview}
                      </pre>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleApprovalDecision('deny')}
                      className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Deny</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprovalDecision('allow')}
                      className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Allow Once</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprovalDecision('allow_always')}
                      className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Allow Always</span>
                    </button>
                  </div>
                </div>
              )}

              {missionError && (
                <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/50 text-xs text-rose-200">
                  {missionError}
                </div>
              )}

              {/* Live Proof-of-Work Timeline + Deliverables */}
              {(steps.length > 0 || deliverables.length > 0 || finalAnswer) && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Steps Timeline */}
                  <div className="lg:col-span-7 space-y-2.5">
                    {totPlanSummary && (
                      <div className="p-3 rounded-xl bg-sky-950/35 border border-sky-500/35 text-xs text-sky-200">
                        <strong className="text-sky-300">Tree-of-Thoughts Strategy:</strong> {totPlanSummary}
                      </div>
                    )}
                    <h3 className="text-xs font-semibold text-slate-300">
                      Execution Steps ({steps.length}/{maxSteps})
                    </h3>
                    <div className="space-y-2.5">
                      {steps.map((s) => (
                        <div
                          key={`${s.stepNumber}_${s.startedAt}`}
                          className="p-3.5 rounded-xl bg-[#101726] border border-slate-800 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-white flex items-center gap-2 min-w-0">
                              <span className="truncate">{s.stepNumber}. {s.title}</span>
                              {s.agentRole && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-sky-300 font-medium shrink-0">
                                  {s.agentRole}
                                </span>
                              )}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                s.status === 'completed'
                                  ? 'text-emerald-400'
                                  : s.status === 'self_healed'
                                  ? 'text-sky-300'
                                  : s.status === 'failed' || s.status === 'denied'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
                              }`}
                            >
                              {s.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          {s.thought && <div className="text-xs text-slate-300">{s.thought}</div>}
                          {s.resultSummary && (
                            <div className="text-[11px] text-slate-400 bg-slate-950/70 p-2 rounded-lg whitespace-pre-wrap">
                              {s.resultSummary}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Deliverables + Final Summary */}
                  <div className="lg:col-span-5 space-y-4">
                    {deliverables.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold text-slate-300">
                          Created Deliverables ({deliverables.length})
                        </h3>
                        {deliverables.map((d) => (
                          <div
                            key={d.id}
                            className="p-3.5 rounded-xl bg-[#101726] border border-slate-800 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {d.kind === 'web_app' ? (
                                  <Code2 className="w-4 h-4 text-sky-400 shrink-0" />
                                ) : d.kind === 'image' ? (
                                  <ImageIcon className="w-4 h-4 text-purple-400 shrink-0" />
                                ) : d.kind === 'document' ? (
                                  <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                                ) : (
                                  <Globe className="w-4 h-4 text-amber-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white truncate">
                                    {d.title}
                                  </div>
                                  {d.subtitle && (
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {d.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {d.kind === 'image' && d.url && (
                              <img
                                src={d.url}
                                alt={d.title}
                                className="w-full max-h-44 object-cover rounded-lg border border-slate-800"
                              />
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              {d.previewHtml && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewAppHtml({ title: d.title, html: d.previewHtml! })
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Preview App</span>
                                </button>
                              )}
                              {d.url && (
                                <a
                                  href={d.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  download
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download</span>
                                </a>
                              )}
                              {d.studioTarget && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onNavigateWorkspace(d.studioTarget!);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                                >
                                  Open in Studio
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {finalAnswer && (
                      <div className="p-4 rounded-xl bg-slate-900 border border-slate-700 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-amber-300">Final Answer</div>
                          {critiqueScore !== null && (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300">
                              Quality Critique: {critiqueScore}/100
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {finalAnswer}
                        </div>
                        {quickSuggestions.length > 0 && (
                          <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-1.5">
                            {quickSuggestions.map((sug) => (
                              <button
                                key={sug}
                                type="button"
                                disabled={missionRunning}
                                onClick={() => launchAutonomousMission(sug)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-sky-200 transition-colors"
                              >
                                ▸ {sug}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: MEMORY & MISSION HISTORY ================= */}
          {activeTab === 'memory' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Persistent Scoped Memory + Style DNA + Encrypted Export (Logics 21–30) */}
              <div className="lg:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Brain className="w-4 h-4 text-sky-400" />
                    <span>Personal Memory ({memories.length}/30)</span>
                  </div>
                  <input
                    type="text"
                    value={memoryProjectScope}
                    onChange={(e) => setMemoryProjectScope(e.target.value)}
                    placeholder="Project scope filter..."
                    className="w-36 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                  />
                </div>

                {styleDna &&
                  ((styleDna.preferredLanguages && styleDna.preferredLanguages.length > 0) ||
                    (styleDna.codingStackBias && styleDna.codingStackBias.length > 0)) && (
                    <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-500/30 text-[11px] text-sky-100 space-y-0.5">
                      <div className="font-semibold text-sky-300">Auto-Profiled Style DNA</div>
                      <div>
                        Languages: {(styleDna.preferredLanguages || ['English']).join(', ')}
                        {styleDna.codingStackBias?.length
                          ? ` · Stack: ${styleDna.codingStackBias.join(', ')}`
                          : ''}
                      </div>
                    </div>
                  )}

                <form
                  onSubmit={handleAddMemory}
                  className="p-3.5 rounded-xl bg-[#101726] border border-slate-800 space-y-2.5"
                >
                  <input
                    type="text"
                    value={newMemoryFact}
                    onChange={(e) => setNewMemoryFact(e.target.value)}
                    placeholder="Add a fact (e.g. Reply in Sinhala + English, I run RavanaTec)..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={newMemoryCategory}
                      onChange={(e) => setNewMemoryCategory(e.target.value as any)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="preference">Preference</option>
                      <option value="project">Project</option>
                      <option value="workflow">Workflow</option>
                      <option value="identity">Identity</option>
                    </select>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Remember</span>
                    </button>
                  </div>
                </form>

                {/* Zero-Knowledge Encrypted Export */}
                <div className="p-3 rounded-xl bg-[#101726] border border-slate-800 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-300">
                    Zero-Knowledge Encrypted Vault Backup
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={vaultPassword}
                      onChange={(e) => setVaultPassword(e.target.value)}
                      placeholder="Backup passphrase (6+ chars)"
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleExportEncryptedVault}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300 font-medium"
                    >
                      Export
                    </button>
                  </div>
                  {vaultBackupStatus && (
                    <div className="text-[11px] text-emerald-300">{vaultBackupStatus}</div>
                  )}
                </div>

                {/* Logic 055: One-Click Forget by Topic */}
                <form
                  onSubmit={handleForgetByTopic}
                  className="p-3 rounded-xl bg-[#101726] border border-slate-800 space-y-2"
                >
                  <div className="text-[11px] font-semibold text-slate-300">
                    Privacy Eraser (Forget by Topic)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={forgetTopicInput}
                      onChange={(e) => setForgetTopicInput(e.target.value)}
                      placeholder="Keyword or project name..."
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-xs text-rose-200 font-medium"
                    >
                      Forget Topic
                    </button>
                  </div>
                  {forgetTopicStatus && (
                    <div className="text-[11px] text-amber-300">{forgetTopicStatus}</div>
                  )}
                </form>

                <div className="space-y-2 max-h-64 overflow-y-auto chat-scroll-area">
                  {memories.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 text-xs text-slate-400">
                      No saved facts yet. Say &ldquo;Remember that I prefer...&rdquo; in Voice or add one above.
                    </div>
                  ) : (
                    memories.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-[#101726] border border-slate-800 flex items-start justify-between gap-2"
                      >
                        <div className="text-xs text-slate-200 leading-snug">
                          <div>{m.fact}</div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            {m.category}{m.projectScope ? ` · scope: ${m.projectScope}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(m.id)}
                          aria-label="Forget memory"
                          className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Saved Past Missions + Resume Interrupted Checkpoint (Logic 17) */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <History className="w-4 h-4 text-amber-400" />
                  <span>Recent Autonomous Missions ({missionsHistory.length})</span>
                </div>
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto chat-scroll-area">
                  {missionsHistory.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 text-xs text-slate-400">
                      No past missions yet. Launch one from the Autonomous Agent tab.
                    </div>
                  ) : (
                    missionsHistory.map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-xl bg-[#101726] border border-slate-800 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white">{m.goal}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {m.status} · {m.stepsCompleted}/{m.maxSteps} steps ·{' '}
                              {m.deliverables?.length || 0} deliverables
                              {typeof m.critiqueScore === 'number' ? ` · ${m.critiqueScore}/100` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {m.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSteps(m.steps || []);
                                  setDeliverables(m.deliverables || []);
                                  launchAutonomousMission(m.goal, m.id);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-semibold text-xs"
                              >
                                Resume
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSteps(m.steps || []);
                                setDeliverables(m.deliverables || []);
                                setFinalAnswer(m.finalAnswer || '');
                                setTotPlanSummary(m.totPlanSummary || '');
                                setCritiqueScore(typeof m.critiqueScore === 'number' ? m.critiqueScore : null);
                                setQuickSuggestions(m.quickSuggestions || []);
                                setGoalInput(m.goal);
                                setActiveTab('agent');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMission(m.id)}
                              aria-label="Delete mission"
                              className="p-1.5 text-slate-400 hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 4: 200 SUPER LOGICS + 200 SUPER SKILLS + MACROS ================= */}
          {activeTab === 'skills' && (
            <div className="space-y-5">
              {/* Header Bar: Sub-view Switch + Filter Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSkillsSubView('skills')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium tabular-nums ${
                      skillsSubView === 'skills'
                        ? 'bg-emerald-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Super Skills ({v2Skills.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkillsSubView('logics')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium tabular-nums ${
                      skillsSubView === 'logics'
                        ? 'bg-sky-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Super Logics ({v2Logics.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkillsSubView('macros')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium tabular-nums ${
                      skillsSubView === 'macros'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Skill Macros ({v2Macros.length})
                  </button>
                </div>

                {skillsSubView !== 'macros' && (
                  <div className="flex flex-wrap items-center gap-2 flex-1 sm:max-w-md">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder={
                          skillsSubView === 'skills'
                            ? 'Search skills (e.g. S017, SQL, Sinhala, audit)...'
                            : 'Search logics (e.g. L001, Blaze, Swarm, Zero-Trust)...'
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    {skillsSubView === 'skills' ? (
                      <select
                        value={packFilter}
                        onChange={(e) => setPackFilter(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">All 10 Packs</option>
                        {Array.from(new Map(v2Skills.map((s) => [s.packId, s.packLabel])).entries()).map(
                          ([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          )
                        )}
                      </select>
                    ) : (
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">All 10 Categories</option>
                        {Array.from(new Map(v2Logics.map((l) => [l.categoryId, l.categoryLabel])).entries()).map(
                          ([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          )
                        )}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {skillsSubView === 'skills' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left: Filterable 200 Super Skills Grid */}
                  <div className="lg:col-span-6 space-y-2 max-h-[500px] overflow-y-auto chat-scroll-area pr-1">
                    {v2Skills
                      .filter((s) => {
                        if (packFilter && s.packId !== packFilter) return false;
                        const q = catalogSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          s.id.toLowerCase().includes(q) ||
                          s.name.toLowerCase().includes(q) ||
                          s.description.toLowerCase().includes(q) ||
                          s.keywords.some((k) => k.toLowerCase().includes(q))
                        );
                      })
                      .map((skill) => {
                        const isSel = selectedSkill?.id === skill.id;
                        return (
                          <button
                            key={skill.id}
                            type="button"
                            onClick={() => {
                              setSelectedSkill(skill);
                              setSkillExecResult(null);
                            }}
                            className={`w-full text-left p-3 rounded-xl border transition-colors ${
                              isSel
                                ? 'bg-emerald-950/35 border-emerald-400/60'
                                : 'bg-[#101726] border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white truncate">
                                <span className="font-mono text-emerald-300 mr-1.5">{skill.id}</span>
                                {skill.name}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                {skill.permissionScope}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                              {skill.description}
                            </div>
                          </button>
                        );
                      })}
                  </div>

                  {/* Right: Sandboxed Skill Execution Workbench */}
                  <div className="lg:col-span-6 p-4 rounded-2xl bg-[#101726] border border-slate-800 space-y-3.5">
                    {selectedSkill ? (
                      <>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-white">
                              <span className="font-mono text-emerald-300 mr-1.5">{selectedSkill.id}</span>
                              {selectedSkill.name}
                            </span>
                            {selectedSkill.requiresApproval && (
                              <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-[10px] font-medium text-amber-200 flex items-center gap-1 shrink-0">
                                <Lock className="w-3 h-3" />
                                <span>Approval Gate</span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {selectedSkill.description}
                          </p>
                          <div className="text-[11px] text-slate-400">
                            Pack: {selectedSkill.packLabel} · Role: {selectedSkill.subAgentRole} · Studio: {selectedSkill.studioTarget}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <label className="block text-[11px] font-medium text-slate-300">
                            Input / Prompt / Code / Formula
                          </label>
                          <textarea
                            rows={3}
                            value={skillInputText}
                            onChange={(e) => setSkillInputText(e.target.value)}
                            placeholder="Paste code snippet, contract clause, CSV sample, or natural Sinhala/Singlish/English prompt..."
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400 resize-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={skillDryRun}
                              onChange={(e) => setSkillDryRun(e.target.checked)}
                              className="rounded border-slate-700 bg-slate-900 text-emerald-400"
                            />
                            <span>Dry-Run Safe Simulation</span>
                          </label>

                          <div className="flex items-center gap-2">
                            {selectedSkill.studioTarget !== 'chat' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onNavigateWorkspace(selectedSkill.studioTarget as any);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                              >
                                Open {selectedSkill.studioTarget}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={skillExecLoading}
                              onClick={() => handleExecuteSkill(false)}
                              className="px-4 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                            >
                              <Terminal className="w-3.5 h-3.5" />
                              <span>{skillExecLoading ? 'Running...' : skillDryRun ? 'Simulate Skill' : 'Run Skill'}</span>
                            </button>
                          </div>
                        </div>

                        {skillExecResult && (
                          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className={skillExecResult.ok ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                                {skillExecResult.summary}
                              </span>
                              {typeof skillExecResult.durationMs === 'number' && (
                                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  {skillExecResult.durationMs}ms
                                </span>
                              )}
                            </div>

                            {skillExecResult.requiresApproval && (
                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[11px] text-amber-200">
                                  Confirm external/high-risk permission to run live:
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleExecuteSkill(true)}
                                  className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold shrink-0"
                                >
                                  Approve &amp; Run Live
                                </button>
                              </div>
                            )}

                            {skillExecResult.output && (
                              <pre className="text-[11px] font-mono text-slate-300 bg-black/40 p-2.5 rounded-lg overflow-x-auto max-h-48 chat-scroll-area">
                                {JSON.stringify(skillExecResult.output, null, 2)}
                              </pre>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-xs text-slate-400">Select a Super Skill to inspect or run.</div>
                    )}
                  </div>
                </div>
              )}

              {skillsSubView === 'logics' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto chat-scroll-area pr-1">
                  {v2Logics
                    .filter((l) => {
                      if (categoryFilter && l.categoryId !== categoryFilter) return false;
                      const q = catalogSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        l.id.toLowerCase().includes(q) ||
                        l.title.toLowerCase().includes(q) ||
                        l.summary.toLowerCase().includes(q)
                      );
                    })
                    .map((logic) => (
                      <div
                        key={logic.id}
                        className="p-3.5 rounded-xl bg-[#101726] border border-slate-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            <span className="font-mono text-sky-300 mr-1.5">{logic.id}</span>
                            {logic.title}
                          </span>
                          <span className="text-[10px] font-mono text-emerald-300 shrink-0">
                            {logic.blazeMode}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug">{logic.summary}</div>
                        <div className="text-[10px] text-slate-500">{logic.categoryLabel}</div>
                      </div>
                    ))}
                </div>
              )}

              {skillsSubView === 'macros' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <form
                    onSubmit={handleSaveMacro}
                    className="lg:col-span-5 p-4 rounded-2xl bg-[#101726] border border-slate-800 space-y-3"
                  >
                    <div className="text-xs font-semibold text-white">
                      Create Procedural Skill Macro
                    </div>
                    <input
                      type="text"
                      value={macroName}
                      onChange={(e) => setMacroName(e.target.value)}
                      placeholder="Macro name (e.g. Full Code Audit + Deploy Prep)"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={macroSkillIdsInput}
                      onChange={(e) => setMacroSkillIdsInput(e.target.value)}
                      placeholder="Comma-separated Skill IDs (e.g. S017, S042, S198)"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      value={macroRunInput}
                      onChange={(e) => setMacroRunInput(e.target.value)}
                      placeholder="Optional default input text for macro run..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save Skill Macro</span>
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-3">
                    {v2Macros.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 text-xs text-slate-400">
                        No saved macros yet. Chain up to 6 Super Skills on the left to build a repeatable workflow.
                      </div>
                    ) : (
                      v2Macros.map((mac) => (
                        <div
                          key={mac.id}
                          className="p-3.5 rounded-xl bg-[#101726] border border-slate-800 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white">{mac.name}</div>
                            <div className="text-[11px] font-mono text-amber-300 mt-0.5">
                              {mac.skillIds.join(' → ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleRunMacro(mac.id, true)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                            >
                              Simulate
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRunMacro(mac.id, false)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[11px] text-slate-950 font-semibold"
                            >
                              Run
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMacro(mac.id)}
                              aria-label="Delete macro"
                              className="p-1.5 text-slate-400 hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}

                    {macroExecResult && (
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                        <div className="text-xs font-semibold text-emerald-300">
                          Macro Output: {macroExecResult.macro?.name}
                        </div>
                        {(macroExecResult.steps || []).map((st: any, idx: number) => (
                          <div key={idx} className="text-[11px] text-slate-300">
                            • [{st.skill?.id}] {st.summary}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sandboxed Live Preview Overlay for Agent-Built Web Apps */}
        {previewAppHtml && (
          <div className="fixed inset-0 z-[60] bg-black/90 flex flex-col p-3 sm:p-6">
            <div className="flex items-center justify-between px-4 py-3 bg-[#101726] border border-slate-800 rounded-t-2xl">
              <span className="text-sm font-semibold text-white truncate">
                Live Sandboxed Preview · {previewAppHtml.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewAppHtml(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
              >
                Close Preview
              </button>
            </div>
            <iframe
              title={previewAppHtml.title}
              srcDoc={previewAppHtml.html}
              sandbox="allow-scripts allow-forms"
              className="flex-1 w-full bg-white rounded-b-2xl border-x border-b border-slate-800"
            />
          </div>
        )}
      </div>
    </div>
  );
};
