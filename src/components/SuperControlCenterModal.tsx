import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Activity,
  ShieldCheck,
  DollarSign,
  Workflow,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Plus,
  Trash2,
  Share2,
  Eye,
  Copy,
  Check,
  Terminal,
} from 'lucide-react';

type SuperTab = 'health' | 'cost' | 'pro' | 'workflows' | 'audit' | 'tour';

interface SuperControlCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SuperTab;
  onOpenJarvis?: (tab: 'live' | 'agent' | 'memory' | 'skills') => void;
  onOpenShareRoom?: (roomId: string) => void;
}

export const SuperControlCenterModal: React.FC<SuperControlCenterModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'health',
  onOpenJarvis,
  onOpenShareRoom,
}) => {
  const [tab, setTab] = useState<SuperTab>(initialTab);
  const [loading, setLoading] = useState(false);

  // Health Diagnostics (Logic 100)
  const [diag, setDiag] = useState<any>(null);

  // Cost & Blaze $0 Meter (Logics 73, 75, 97)
  const [quotaData, setQuotaData] = useState<any>(null);
  const [highContrast, setHighContrast] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.highContrast === 'true'
  );

  // Pro Vault & Studio Tools (Logics 41-70)
  const [dedupData, setDedupData] = useState<any>(null);
  const [expiringTitle, setExpiringTitle] = useState('Executive Spec Pack');
  const [expiringPassword, setExpiringPassword] = useState('');
  const [expiringRes, setExpiringRes] = useState<any>(null);
  const [contractInput, setContractInput] = useState(
    'This service agreement includes unlimited liability and shall auto-renew annually unless terminated 60 days prior.'
  );
  const [contractRes, setContractRes] = useState<any>(null);
  const [safetyPrompt, setSafetyPrompt] = useState('Modern minimalist coffee shop logo with crisp geometric monogram');
  const [safetyRes, setSafetyRes] = useState<any>(null);

  // Workflows & OpenAPI & MCP (Logics 67–70)
  const [rules, setRules] = useState<any[]>([]);
  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState('mission_completed');
  const [wfAction, setWfAction] = useState('save_memory');
  const [openApiInput, setOpenApiInput] = useState(
    '{"openapi":"3.0.0","info":{"title":"Weather API"},"servers":[{"url":"https://api.open-meteo.com"}],"paths":{"/v1/forecast":{"get":{"summary":"Get forecast"}}}}'
  );
  const [openApiPreview, setOpenApiPreview] = useState<any>(null);
  const [mcpManifest, setMcpManifest] = useState<any>(null);

  // Security Audit Chain (Logic 86)
  const [auditData, setAuditData] = useState<any>(null);

  // Guided Tour & Share Rooms (Logics 94 & 98)
  const [tourStep, setTourStep] = useState(0);
  const [roomTitle, setRoomTitle] = useState('RaOne Project Collaboration');
  const [roomContent, setRoomContent] = useState('');
  const [createdRoom, setCreatedRoom] = useState<any>(null);
  const [copiedId, setCopiedId] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, qRes, wRes, aRes, mRes] = await Promise.all([
        fetch('/api/super/diagnostics'),
        fetch('/api/super/quota-metrics'),
        fetch('/api/super/plugins/workflows'),
        fetch('/api/super/audit'),
        fetch('/api/super/plugins/mcp'),
      ]);
      if (dRes.ok) setDiag(await dRes.json());
      if (qRes.ok) setQuotaData(await qRes.json());
      if (wRes.ok) {
        const wj = await wRes.json();
        setRules(Array.isArray(wj?.rules) ? wj.rules : []);
      }
      if (aRes.ok) setAuditData(await aRes.json());
      if (mRes.ok) setMcpManifest(await mRes.json());
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      loadAll();
    }
  }, [isOpen, initialTab, loadAll]);

  if (!isOpen) return null;

  const toggleHighContrast = () => {
    const next = !highContrast;
    setHighContrast(next);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.highContrast = next ? 'true' : 'false';
    }
  };

  const handleAddWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim()) return;
    const res = await fetch('/api/super/plugins/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: wfName.trim(),
        triggerEvent: wfTrigger,
        actionType: wfAction,
        enabled: true,
      }),
    });
    if (res.ok) {
      setWfName('');
      loadAll();
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    await fetch(`/api/super/plugins/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadAll();
  };

  const handleParseOpenApi = async () => {
    const res = await fetch('/api/super/plugins/import-openapi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ specJson: openApiInput }),
    });
    if (res.ok) {
      setOpenApiPreview(await res.json());
    }
  };

  const handleVerifyAuditChain = async () => {
    const res = await fetch('/api/super/audit/verify', { method: 'POST' });
    if (res.ok) setAuditData(await res.json());
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/super/share-room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: roomTitle.trim() || 'RaOne Shared Room',
        content: roomContent.trim() || 'Shared RaOne AI workspace summary ready for review.',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setCreatedRoom(data.room);
    }
  };

  const tourSteps = [
    {
      title: '1. Talk to J.A.R.V.I.S. (Voice + Screen)',
      desc: 'Press Ctrl/Cmd + J anytime to speak in Sinhala, Singlish, or English. Share your screen or camera and J.A.R.V.I.S. spots errors and highlights them visually.',
      cta: 'Open Voice HUD',
      run: () => {
        onClose();
        onOpenJarvis?.('live');
      },
    },
    {
      title: '2. Autonomous Multi-Step Agent',
      desc: 'Give one big goal — e.g., "Research Sri Lanka solar market and build a calculator app + PDF". The Agent uses Tree-of-Thoughts & Parallel Tools safely.',
      cta: 'Open Agent Runner',
      run: () => {
        onClose();
        onOpenJarvis?.('agent');
      },
    },
    {
      title: '3. Zero-Cost Firebase Blaze Guard ($0.00 Idle)',
      desc: 'Static Screen Diff Vision skips idle frames, Semantic Cache answers repeat questions instantly, and Voice sleeps automatically after 60s of silence.',
      cta: 'View Cost Meter',
      run: () => setTab('cost'),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-xl">
      <div className="w-full max-w-5xl max-h-[92dvh] flex flex-col bg-[#0B0F17] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-[#0E1420]">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-white">
                RaOne Super System Center
              </h2>
              <p className="text-xs text-slate-400">
                Diagnostics · Blaze $0 Cost Meter · Workflows &amp; MCP · Cryptographic Audit · Tour
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['health', 'Health Check'],
                ['cost', 'Blaze & Cache'],
                ['pro', 'Vault & Docs Pro'],
                ['workflows', 'Workflows & MCP'],
                ['audit', 'Audit Chain'],
                ['tour', 'Tour & Share'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  tab === id
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close System Center"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 chat-scroll-area">
          {tab === 'health' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-sm font-semibold text-white">
                  1-Click System Self-Check &amp; Recovery
                </div>
                <div className="flex items-center gap-2">
                  {onOpenJarvis && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenJarvis('skills');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-slate-950"
                    >
                      Open 200 Logics &amp; Skills
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={loadAll}
                    disabled={loading}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Re-run Self-Check</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(diag?.checks || []).map((c: any) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl bg-[#101726] border border-slate-800 flex items-start gap-3"
                  >
                    {c.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">{c.label}</div>
                      <div className="text-xs text-slate-400 mt-1 leading-relaxed">{c.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'cost' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800">
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Blaze Idle Cost</span>
                  </div>
                  <div className="text-2xl font-bold text-emerald-400 mt-1">$0.00 / hr</div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Zero background polling loops active
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800">
                  <div className="text-xs text-slate-400">Semantic Cache Savings</div>
                  <div className="text-2xl font-bold text-sky-400 mt-1">
                    {quotaData?.quota?.cacheHitsToday ?? 0} Hits
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Active entries: {quotaData?.cache?.activeEntries ?? 0} · Est. saved $
                    {Number(quotaData?.quota?.estimatedSavedUsd || 0).toFixed(3)}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800">
                  <div className="text-xs text-slate-400">Soft-Budget Fuse Meter</div>
                  <div className="text-2xl font-bold text-amber-300 mt-1">
                    {quotaData?.quota?.softUnitsUsed ?? 0} / {quotaData?.quota?.softUnitDailyLimit ?? 500}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Prevents unexpected runaway API spikes
                  </div>
                </div>
              </div>

              {/* Accessibility High-Contrast Toggle (Logic 96) */}
              <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-sky-400" />
                    <span>High-Contrast Accessibility Mode</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Boosts text &amp; border contrast across all studios for bright environments.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleHighContrast}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    highContrast
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {highContrast ? 'Enabled' : 'Enable Contrast'}
                </button>
              </div>
            </div>
          )}

          {tab === 'pro' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Files Library Dedup + Expiring Share Links */}
              <div className="lg:col-span-6 space-y-4">
                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      Library SHA-256 Deduplication Scan
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/super/library/dedup');
                        if (res.ok) setDedupData(await res.json());
                      }}
                      className="px-3 py-1 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold"
                    >
                      Scan Vault
                    </button>
                  </div>
                  {dedupData && (
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300">
                      Checked {dedupData.totalChecked} assets · {dedupData.duplicates?.length || 0} duplicate(s) ·{' '}
                      {Math.round((dedupData.reclaimableBytes || 0) / 1024)} KB reclaimable
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-white">
                    24h Password-Protected Asset Share Link
                  </div>
                  <input
                    type="text"
                    value={expiringTitle}
                    onChange={(e) => setExpiringTitle(e.target.value)}
                    placeholder="Asset title"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="password"
                    value={expiringPassword}
                    onChange={(e) => setExpiringPassword(e.target.value)}
                    placeholder="Optional access password"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/super/library/share-expiring', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          assetTitle: expiringTitle,
                          assetUrl: window.location.origin,
                          ttlHours: 24,
                          password: expiringPassword || undefined,
                        }),
                      });
                      if (res.ok) setExpiringRes(await res.json());
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
                  >
                    Generate 24h Signed Link
                  </button>
                  {expiringRes && (
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-emerald-500/40 text-[11px] text-emerald-300 font-mono">
                      Token: {expiringRes.shareId} · Expires {new Date(expiringRes.expiresAt).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>

              {/* Contract Risk Analyzer + Creative Safety Guard */}
              <div className="lg:col-span-6 space-y-4">
                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-white">
                    Contract Clause Risk Highlighter
                  </div>
                  <textarea
                    rows={3}
                    value={contractInput}
                    onChange={(e) => setContractInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/super/docs/contract-risk', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ contractText: contractInput }),
                      });
                      if (res.ok) setContractRes(await res.json());
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold"
                  >
                    Analyze Contract Risks
                  </button>
                  {contractRes && (
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] space-y-1">
                      <div className="font-semibold text-amber-300">
                        Risk Score: {contractRes.riskScore}/100 ({contractRes.findings?.length || 0} findings)
                      </div>
                      {(contractRes.findings || []).map((f: any, idx: number) => (
                        <div key={idx} className="text-slate-300">
                          • [{f.severity}] {f.clauseType}: {f.recommendation}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-white">
                    Creative Brand Safety &amp; Negative-Prompt Guard
                  </div>
                  <input
                    type="text"
                    value={safetyPrompt}
                    onChange={(e) => setSafetyPrompt(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/super/creative/safety-check', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ prompt: safetyPrompt, seedKey: 'brand_seed' }),
                      });
                      if (res.ok) setSafetyRes(await res.json());
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold"
                  >
                    Run Safety &amp; Seed Lock
                  </button>
                  {safetyRes && (
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                      <div className={safetyRes.safe ? 'text-emerald-400' : 'text-rose-400'}>
                        Status: {safetyRes.safe ? 'Commercial Safe' : 'Policy Warning'} · Seed #{safetyRes.deterministicSeed}
                      </div>
                      <div className="text-slate-400">Negative Guard: {safetyRes.negativePrompt}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'workflows' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 space-y-4">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Workflow className="w-4 h-4 text-emerald-400" />
                  <span>Visual Automation Rules ({rules.length})</span>
                </div>
                <form
                  onSubmit={handleAddWorkflow}
                  className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-2.5"
                >
                  <input
                    type="text"
                    value={wfName}
                    onChange={(e) => setWfName(e.target.value)}
                    placeholder="Rule name (e.g. Save mission summary to Memory)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={wfTrigger}
                      onChange={(e) => setWfTrigger(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                    >
                      <option value="mission_completed">When Mission Completes</option>
                      <option value="doc_created">When Document Created</option>
                      <option value="app_built">When Code App Built</option>
                    </select>
                    <select
                      value={wfAction}
                      onChange={(e) => setWfAction(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                    >
                      <option value="save_memory">Save Summary to Memory</option>
                      <option value="webhook_notify">Notify Plugin Webhook</option>
                      <option value="export_pdf_summary">Generate PDF Brief</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Automation Rule</span>
                  </button>
                </form>

                <div className="space-y-2">
                  {rules.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-[#101726] border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{r.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {r.triggerEvent} → {r.actionType}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteWorkflow(r.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-sky-400" />
                  <span>OpenAPI Spec Importer &amp; MCP Bridge</span>
                </div>
                <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-2.5">
                  <textarea
                    rows={4}
                    value={openApiInput}
                    onChange={(e) => setOpenApiInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-[11px] font-mono text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={handleParseOpenApi}
                    className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold"
                  >
                    Parse OpenAPI Endpoints
                  </button>
                  {openApiPreview && (
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-emerald-300">
                      {openApiPreview.title} ({openApiPreview.baseUrl}) —{' '}
                      {openApiPreview.endpoints?.length || 0} endpoint(s) ready
                    </div>
                  )}
                </div>

                {mcpManifest && (
                  <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-white">
                      MCP Server Registry ({mcpManifest.protocolVersion})
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {(mcpManifest.tools || []).map((t: any) => (
                        <div
                          key={t.name}
                          className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-[11px]"
                        >
                          <span className="font-mono text-sky-300">{t.name}</span>{' '}
                          <span className="text-slate-400">— {t.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Tamper-Evident Security Audit Chain
                    </div>
                    <div className="text-xs text-slate-400">
                      Status:{' '}
                      {auditData?.verification?.valid
                        ? `Valid (${auditData?.verification?.checked || 0} verified SHA-256 links)`
                        : 'Integrity alert detected'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleVerifyAuditChain}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
                >
                  Append Checkpoint &amp; Verify Chain
                </button>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto chat-scroll-area">
                {(auditData?.entries || []).length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 text-xs text-slate-400">
                    No audit entries yet. Click Verify Chain above to record your first cryptographic anchor.
                  </div>
                ) : (
                  auditData.entries.map((e: any) => (
                    <div
                      key={e.id}
                      className="p-3 rounded-xl bg-[#101726] border border-slate-800 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          #{e.seq} · {e.action}
                        </span>
                        <span className="text-[11px] font-mono text-emerald-400">
                          {String(e.hash).slice(0, 14)}…
                        </span>
                      </div>
                      <div className="text-slate-300">{e.summary}</div>
                      <div className="text-[11px] text-slate-500">{e.timestamp}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'tour' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 p-5 rounded-2xl bg-[#101726] border border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>30-Second Guided Power Tour</span>
                </div>
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="text-sm font-semibold text-sky-300">
                    {tourSteps[tourStep].title}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {tourSteps[tourStep].desc}
                  </p>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {tourSteps.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setTourStep(idx)}
                        className={`px-2.5 py-1 rounded text-xs ${
                          idx === tourStep
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        Step {idx + 1}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={tourSteps[tourStep].run}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold"
                  >
                    {tourSteps[tourStep].cta}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 p-5 rounded-2xl bg-[#101726] border border-slate-800 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Share2 className="w-4 h-4 text-emerald-400" />
                  <span>Create Live Shareable Collaboration Room</span>
                </div>
                <form onSubmit={handleCreateRoom} className="space-y-2.5">
                  <input
                    type="text"
                    value={roomTitle}
                    onChange={(e) => setRoomTitle(e.target.value)}
                    placeholder="Room title"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                  <textarea
                    rows={3}
                    value={roomContent}
                    onChange={(e) => setRoomContent(e.target.value)}
                    placeholder="Paste insight, code brief, or summary for teammates..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
                  >
                    Create Share Room Link
                  </button>
                </form>

                {createdRoom && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/40 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-300 font-semibold">
                        Room Ready: {createdRoom.roomId}
                      </span>
                      {onOpenShareRoom && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenShareRoom(createdRoom.roomId);
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 font-semibold text-[11px]"
                        >
                          Open Room
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-300 truncate">
                        {`${window.location.origin}/?room=${createdRoom.roomId}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(`${window.location.origin}/?room=${createdRoom.roomId}`)
                            .catch(() => {});
                          setCopiedId(true);
                          setTimeout(() => setCopiedId(false), 2000);
                        }}
                        className="px-2.5 py-1 rounded bg-slate-800 text-white flex items-center gap-1 shrink-0"
                      >
                        {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
