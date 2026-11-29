import { normalizeSinglishIntent } from './server_memory_rag.ts';

export type LogicCategoryId =
  | 'jarvis_sensory'
  | 'autonomous_swarm'
  | 'memory_rag'
  | 'code_devops'
  | 'creative_multimodal'
  | 'document_intel'
  | 'zero_trust_security'
  | 'blaze_economy'
  | 'tools_mcp_workflows'
  | 'sinhala_ux_collab';

export interface SuperLogicDefinition {
  num: number;
  id: string; // L001..L200
  categoryId: LogicCategoryId;
  categoryLabel: string;
  title: string;
  summary: string;
  tier: 'core_v1' | 'hyper_v2';
  blazeMode: 'zero_idle' | 'client_offload' | 'cached';
  status: 'active';
}

export type SkillPackId =
  | 'fullstack_dev'
  | 'cloud_devops'
  | 'cyber_security'
  | 'deep_research'
  | 'data_analytics'
  | 'creative_media'
  | 'docs_legal_finance'
  | 'api_mcp_auto'
  | 'sinhala_srilanka'
  | 'jarvis_meta';

export type SkillPermissionScope =
  | 'read_only'
  | 'compute_sandbox'
  | 'workspace_write'
  | 'external_network'
  | 'high_risk_deploy';

export type SkillSubAgentRole =
  | 'planner'
  | 'researcher'
  | 'coder'
  | 'creative'
  | 'security'
  | 'analyst'
  | 'qa_critic';

export type SkillStudioTarget =
  | 'chat'
  | 'code'
  | 'vision'
  | 'cinema'
  | 'music'
  | 'document'
  | 'library'
  | 'plugins'
  | 'settings';

export interface SuperSkillDefinition {
  num: number;
  id: string; // S001..S200
  slug: string;
  packId: SkillPackId;
  packLabel: string;
  name: string;
  description: string;
  permissionScope: SkillPermissionScope;
  requiresApproval: boolean;
  subAgentRole: SkillSubAgentRole;
  studioTarget: SkillStudioTarget;
  keywords: string[];
}

type RawItemTuple = readonly [string, string];

const LOGIC_CATEGORIES: Array<{
  id: LogicCategoryId;
  label: string;
  blazeDefault: SuperLogicDefinition['blazeMode'];
  items: RawItemTuple[];
}> = [
  {
    id: 'jarvis_sensory',
    label: 'J.A.R.V.I.S. Live Sensory, Voice, Vision & HUD',
    blazeDefault: 'client_offload',
    items: [
      ['Client-Side WebAudio VAD', 'Streams only active human speech frames to save bandwidth and tokens.'],
      ['Full-Duplex Instant Barge-In', 'Flushes active playback immediately when the user interrupts mid-sentence.'],
      ['Smart Pixel Diff-Frame Vision', 'Skips unchanged static screen/camera frames for $0 idle vision cost.'],
      ['Live DOM/Screen SVG Annotation HUD', 'Renders bounding highlights and guidance overlays directly on live feeds.'],
      ['Emotion, Stress & Urgency Adaptation', 'Adjusts voice response conciseness and pacing from vocal burst telemetry.'],
      ['Micro-Wake Local Listener', 'Drops cloud WebSocket after 60s silence into local zero-cost standby mode.'],
      ['Hybrid WebSocket-to-REST Fallback', 'Seamlessly switches to HTTP/SSE when unstable networks drop sockets.'],
      ['Context-Aware Persona Voice Switching', 'Routes Fenrir for coding, Zephyr for general, and Kore for Sinhala clarity.'],
      ['Real-Time Console & Stack-Trace Sniffer', 'Reads runtime stack traces on shared screens and proposes immediate patches.'],
      ['Silent Whisper / Meeting Mode', 'Accepts muted text nudges and replies discreetly on visual HUD only.'],
      ['Acoustic Echo & Fan Cancellation Gate', 'Filters speaker feedback and ambient fan rumble in browser DSP.'],
      ['Multi-Screen Region-of-Interest Crop', 'Focuses capture bandwidth on active target windows rather than full displays.'],
      ['Gesture & Gaze Hint Triggers', 'Supports visual pause/resume and quick navigation cues over camera stream.'],
      ['Live Meeting Diarization & Action Capture', 'Separates speakers and compiles actionable bullet checklists from meetings.'],
      ['Adaptive Audio Bitrate Scaler', 'Balances frame chunk pacing during constrained connections to avoid lag.'],
      ['Proactive Screen Hazard Alert', 'Detects exposed API keys or secrets during live text/screen sessions and warns instantly.'],
      ['Bilingual Mixed-Speech Code-Switching', 'Understands Sinhala, Singlish, and English technical terms within one sentence.'],
      ['HUD Telemetry Radial Ring', 'Displays live audio intensity, VAD state, tone urgency, and skipped frame count.'],
      ['Voice-to-Studio Teleportation', 'Navigates directly across Code, Vision, Cinema, Music, and Document Studios by voice.'],
      ['Hands-Free Confirmation Protocol', 'Requires explicit confirmation before executing external or high-impact actions.'],
    ],
  },
  {
    id: 'autonomous_swarm',
    label: 'Hyper-Autonomous Reasoning, Planning & Swarm',
    blazeDefault: 'cached',
    items: [
      ['Tree-of-Thoughts (ToT) 3-Path Pre-Planner', 'Evaluates 3 candidate execution strategies before running step 1.'],
      ['Hierarchical Supervisor-Worker Swarm', 'Coordinates Planner, Researcher, Coder, Creative, Security, and QA sub-agents.'],
      ['Dynamic DAG Parallel Execution', 'Executes independent DAG branches concurrently for up to 3x faster delivery.'],
      ['Adversarial Critic Loop', 'Runs automated post-execution QA inspection to detect flaws and gaps.'],
      ['Confidence-Gated Execution', 'Flags low-confidence paths (<75%) for verification instead of guessing.'],
      ['Dynamic Step-Budget Optimizer', 'Scales mission step budget automatically from 2 steps to deep 15-step pipelines.'],
      ['Backtracking & Time-Travel Rollback', 'Restores saved mission checkpoints to recover cleanly from failed branches.'],
      ['Speculative Tool Pre-Fetching', 'Prepares read-only workspace and memory context ahead of active tool turns.'],
      ['Multi-Source Fact Cross-Verifier', 'Marks single-source claims vs. multi-source corroborated findings.'],
      ['Procedural Skill Composer', 'Chains multiple registry skills into reusable automated macro workflows.'],
      ['Goal Decomposition Tree UI', 'Visualizes complex objectives as live hierarchical sub-task DAG trees.'],
      ['Stuck-Loop Circuit Breaker', 'Detects repeated identical tool errors and pivots to fallback strategies.'],
      ['Resource & Token ROI Estimator', 'Scores candidate plans by latency, reliability, and token efficiency.'],
      ['Asynchronous Long-Mission Resume', 'Persists milestone state so missions resume cleanly across reloads.'],
      ['Dry-Run Simulation Mode', 'Previews exact tool permissions and side-effects without mutating tenant data.'],
      ['Uncertainty Clarification Sorter', 'Consolidates ambiguities into a single concise user confirmation prompt.'],
      ['Cross-Agent Shared Blackboard', 'Shares sanitized intermediate observations across swarm sub-agents.'],
      ['Automatic Deliverable Packaging', 'Bundles generated web apps, artwork, docs, and memory items into deliverables.'],
      ['Meta-Learning Strategy Ranker', 'Prioritizes historical tool chains with high past critique scores.'],
      ['Instant Mission Emergency Kill-Switch', 'Aborts active streams, approvals, and sub-agents within milliseconds.'],
    ],
  },
  {
    id: 'memory_rag',
    label: 'Long-Term Memory, Knowledge Graph & Vector RAG',
    blazeDefault: 'cached',
    items: [
      ['4-Tier Cognitive Memory', 'Separates working, episodic, semantic fact, and procedural skill layers.'],
      ['Semantic Vector Deduplication Guard', 'Merges >=90% cosine duplicates while preserving distinct numeric IDs.'],
      ['Knowledge Graph Entity-Relation Mapper', 'Maps entity co-occurrences across people, projects, APIs, and preferences.'],
      ['Contradiction Detector & Temporal Versioning', 'Tracks evolving user preferences cleanly without silent corruption.'],
      ['Salience-Weighted Ebbinghaus Decay', 'Ranks high-salience recent facts while keeping strict 30-fact active caps.'],
      ['Project-Scoped Memory Isolation', 'Keeps project-specific context strictly bounded inside project scopes.'],
      ['Zero-Knowledge Encrypted Vault Facts', 'Supports passphrase-encrypted portable memory export and import bundles.'],
      ['Hybrid BM25 + Vector Reranker', 'Combines lexical keyword precision with semantic cosine vector relevance.'],
      ['Automated Document Chunking with Overlap', 'Preserves heading and paragraph boundaries across large document uploads.'],
      ['Citation-Grounded RAG Answers', 'Links retrieved vault records and library assets back to exact titles.'],
      ['Cross-Studio Context Bridge', 'Carries project concepts seamlessly from Chat into Code, Vision, and Docs.'],
      ['Episodic Failure Anti-Pattern Store', 'Learns from low-scoring runs so future plans avoid failed strategies.'],
      ['User Style & Tone Fingerprint', 'Builds a live Style DNA profile from language, coding stack, and preferences.'],
      ['Incremental Delta Re-Indexing', 'Updates only newly added or modified memory chunks to minimize I/O.'],
      ['One-Click Forget This Privacy Eraser', 'Purges targeted memory facts by keyword or ID across vault stores cleanly.'],
      ['Conversational Thread Compaction', 'Compacts older mission observations into concise summaries to save tokens.'],
      ['Multi-Modal Asset Semantic Tagging', 'Indexes Vision, Cinema, Music, and Document assets with searchable metadata.'],
      ['Live Workspace State Snapshot', 'Captures active memory count, macros, and studio targets for agent context.'],
      ['Pre-Prompt Context Token Budgeter', 'Injects only top-ranked memories to keep prompts lean and fast.'],
      ['Portable Encrypted Memory Export/Import', 'Generates AES-256-GCM encrypted backup files users control directly.'],
    ],
  },
  {
    id: 'code_devops',
    label: 'Self-Healing Code Studio, Compiler & DevOps',
    blazeDefault: 'client_offload',
    items: [
      ['Build-Execute-Read-Error-Auto-Patch Loop', 'Validates generated JS via VM syntax checks and auto-repairs failures.'],
      ['AST-Aware Surgical Code Patcher', 'Replaces targeted sections or blocks cleanly without rewriting intact files.'],
      ['Multi-File Dependency Graph Analyzer', 'Decomposes HTML/JS/CSS into modular files and verifies cross-links.'],
      ['Mock-to-Real Full-Stack Synthesizer', 'Detects frontend /api/* fetch calls and generates Express route handlers.'],
      ['Zero-Config Schema & Migration Validator', 'Checks generated database models and blueprint alignment before output.'],
      ['Live Interactive Preview Telemetry Bridge', 'Forwards preview iframe runtime errors back to Code Studio for auto-fix.'],
      ['Automated WCAG 2.2 Accessibility Gate', 'Audits language attrs, viewports, alt text, labels, and focus styles.'],
      ['Strict CDN & Dependency Supply-Chain Guard', 'Flags untrusted third-party script hosts against an explicit CDN allowlist.'],
      ['Pre-Render Secret & Key Leak Scanner', 'Scans generated output for exposed API keys or tokens before saving.'],
      ['Visual ERD & Architecture Diagram Generator', 'Extracts schema entities into clean interactive SVG entity diagrams.'],
      ['Semantic Unified Line-Diff Reviewer', 'Computes line-by-line +Added / -Removed diffs with summary counts.'],
      ['Automated Unit & Contract Test Writer', 'Synthesizes verification assertions for generated routes and utilities.'],
      ['Responsive Viewport Auto-Simulator', 'Verifies mobile, tablet, and desktop viewport meta and layout hints.'],
      ['Bundle Size & Core Web Vitals Optimizer', 'Splits vendor chunks and flags bloated assets during builds.'],
      ['1-Click Cloud Deploy Bundle Packager', 'Packages .env.example, Dockerfile, Firebase rules, and source into ZIP.'],
      ['Framework Idiom Enforcer', 'Validates React 19, strict TypeScript, and Tailwind v4 conventions.'],
      ['SQL/NoSQL Query Injection Linter', 'Flags unsafe string concatenation in queries or raw HTML injection.'],
      ['Instant Component Library Extractor', 'Separates reusable CSS, markup, and scripts inside modular bundles.'],
      ['API Contract OpenAPI Auto-Generator', 'Generates structured REST endpoint descriptors for backend routes.'],
      ['Zero-Downtime Rollback Snapshot', 'Keeps version snapshots of every build for instant one-click restore.'],
    ],
  },
  {
    id: 'creative_multimodal',
    label: 'Multimodal Creative (Vision, Cinema & Music Studio)',
    blazeDefault: 'zero_idle',
    items: [
      ['Two-Word-to-Cinema Prompt Expander', 'Expands minimal ideas into detailed lighting, lens, and framing specs.'],
      ['Deterministic Brand Seed Lock', 'Derives consistent cryptographic numeric seeds per brand campaign key.'],
      ['Creative Brand Safety & Negative Guard', 'Blocks unsafe imagery and injects domain-appropriate negative prompts.'],
      ['Mask-Aware Precision Inpainting Engine', 'Applies canvas mask edits while preserving surrounding scene lighting.'],
      ['Before/After Split-Slider Quality Comparator', 'Compares original vs. edited renders interactively side by side.'],
      ['Multi-Provider Smart Media Failover', 'Falls back gracefully across Gemini, HuggingFace, Cloudflare, and free engines.'],
      ['Storyboard-to-Scene Continuity Engine', 'Generates 5 coherent scenes with consistent character and mood continuity.'],
      ['Music BPM, Key & Mood Harmonizer', 'Tunes tempo, key signature, and genre descriptors for target moods.'],
      ['Zero-Cost SVG/Procedural Cover Art Engine', 'Produces crisp SVG cover art at $0 API cost on free-tier tracks.'],
      ['Multi-Aspect Social Media Auto-Cropper', 'Supports 1:1, 16:9, 9:16, 4:3, and 3:4 aspect presets cleanly.'],
      ['Brand Palette & Typography Kit Enforcer', 'Maintains consistent color harmony and visual identity across outputs.'],
      ['Audio-Visual Beat Sync Marker', 'Aligns mastering metadata, BPM intervals, and LUFS loudness targets.'],
      ['Vector-Clean Logo & Icon Post-Processor', 'Generates clean SVG assets and rasterizes crisp brand marks.'],
      ['Dynamic Subtitle & Sinhala Caption Burner', 'Formats synchronized bilingual captions and timing cues cleanly.'],
      ['Asset Lineage & Prompt Provenance Tracker', 'Records model, provider, seed, and prompt metadata alongside assets.'],
      ['Batch Variant A/B Generator', 'Compares reverse-engineered visual specs across multiple variations.'],
      ['Audio Loudness & Clipping Normalizer', 'Applies FFmpeg/DSP loudness normalization targets (-14 LUFS).'],
      ['Smart Media Lazy-Decode Cache', 'Streams media via HTTP byte-range headers without exhausting browser RAM.'],
      ['Watermark-Free Clean Master Vault', 'Stores clean master files privately per tenant in Files Library.'],
      ['Agent-Directed Cross-Studio Campaign', 'Creates website, logo, and launch brief together inside one mission.'],
    ],
  },
  {
    id: 'document_intel',
    label: 'Document Intelligence, Spreadsheet, Contract & Slides',
    blazeDefault: 'cached',
    items: [
      ['True Binary OOXML & PDF Synthesizer', 'Generates genuine .docx, .xlsx, .pptx, and .pdf files via native libraries.'],
      ['Spreadsheet Formula Injection Sanitizer', 'Neutralizes leading =, +, -, @ DDE payloads inside exported cells.'],
      ['Auto-SVG Chart Injector for Reports', 'Extracts numeric tables from Markdown and injects clean inline SVG charts.'],
      ['Slide Density & Visual Pacing Enforcer', 'Limits slide bullet density for crisp executive presentation readability.'],
      ['Legal Contract Clause Risk Highlighter', 'Detects unlimited liability, auto-renewal, IP transfer, and non-competes.'],
      ['Two-Document Semantic Comparison Matrix', 'Compares clauses and line diffs across two drafts in a structured matrix.'],
      ['Bilingual Parallel Sinhala-English Formatter', 'Builds side-by-side Sinhala and English executive brief documents.'],
      ['Live Excel Safe Summary Formula Builder', 'Constructs sanitized SUM, AVERAGE, MIN, MAX, and COUNT formulas safely.'],
      ['Meeting Transcript-to-PDF Brief Engine', 'Extracts action items from transcripts and compiles downloadable PDFs.'],
      ['Executive 1-Page TL;DR Distiller', 'Condenses long drafts into high-signal action summaries.'],
      ['Invoice, Quotation & Receipt Structured Parser', 'Structures itemized amounts, tax lines, and totals into clean sheets.'],
      ['Table-of-Contents & Page Number Auto-Linker', 'Formats structured headings cleanly across multi-page DOCX/PDF exports.'],
      ['Tone & Audience Rewriter', 'Adapts technical, legal, executive, or casual Sinhala/English phrasing.'],
      ['Financial Sensitivity Model Generator', 'Builds multi-scenario financial summaries with clean tabular numbers.'],
      ['Plagiarism & Repetitive Phrasing Cleaner', 'Consolidates duplicate clauses and trims verbose filler paragraphs.'],
      ['Resume ATS Compatibility Scorer & Fixer', 'Evaluates keyword alignment and section clarity for hiring systems.'],
      ['Smart Data-to-Pitch Deck Architect', 'Turns raw notes into structured narrative slide outlines.'],
      ['Sensitive Data Redaction Before Export', 'Masks emails, phone numbers, NICs, and card patterns prior to sharing.'],
      ['Multi-Format 1-Click Batch Exporter', 'Exports identical deliverables across PDF, DOCX, PPTX, XLSX, and MD.'],
      ['Versioned Document Redline Tracker', 'Highlights additions, deletions, and risk changes between revisions.'],
    ],
  },
  {
    id: 'zero_trust_security',
    label: 'Zero-Trust Cyber Security, Anti-Injection & Crypto',
    blazeDefault: 'zero_idle',
    items: [
      ['Per-Tenant HKDF-v2 Vault Key Derivation', 'Derives isolated cryptographic subkeys per tenant from server master key.'],
      ['AES-256-GCM Authenticated Encryption', 'Protects stored BYOK keys and vault payloads with tamper-proof tags.'],
      ['DNS-Pinned SSRF Network Shield', 'Resolves DNS and blocks loopback, LAN, and cloud metadata IP ranges.'],
      ['Prompt Injection & Jailbreak Neutralizer', 'Strips instruction-override attacks from untrusted web/doc inputs.'],
      ['Real-Time PII & Credential Redactor', 'Redacts API tokens, credit cards, emails, and secrets before logging.'],
      ['Replay-Proof Cryptographic Nonce Guard', 'Rejects duplicate request nonces within active anti-replay windows.'],
      ['Tamper-Evident SHA-256 Hash-Chained Audit Log', 'Links audit records cryptographically to detect historical tampering.'],
      ['Strict Origin & CSRF Double-Guard', 'Enforces origin allowlists and blocks forged cross-site mutations.'],
      ['Magic-Byte File Upload Verifier', 'Validates binary file headers against declared extensions to block spoofing.'],
      ['SVG & HTML Script Execution Sanitizer', 'Strips active scripts and event handlers from SVGs and shared HTML.'],
      ['Scrypt Timing-Safe Passcode Auth', 'Verifies demo passcodes with scrypt hashing and constant-time comparison.'],
      ['Instant Global Token Revocation Epoch', 'Invalidates all prior demo tokens atomically upon passcode rotation.'],
      ['Capability-Based Skill Permission Manifest', 'Restricts every skill execution strictly to its declared scope.'],
      ['Signed Expiring Asset Share Links', 'Creates time-limited, optional password-protected asset share tokens.'],
      ['CSP Nonce & Strict Iframe Sandboxing', 'Isolates preview apps with strict CSP rules and sandbox boundaries.'],
      ['Outgoing Webhook HMAC-SHA256 Signing', 'Signs outbound webhook payloads with verifiable SHA-256 headers.'],
      ['Rate-Limit Token Bucket per IP & Tenant', 'Throttles abusive API and auth bursts with sliding-window limiters.'],
      ['Firestore Eight-Pillar Schema Rules', 'Validates ownership, types, field allowlists, and timestamps in rules.'],
      ['Zero-Leak Error Sanitizer', 'Returns structured API errors without leaking stack traces or server paths.'],
      ['Automated Security Self-Audit Check', 'Verifies encryption status, audit chain integrity, and auth posture in 1 click.'],
    ],
  },
  {
    id: 'blaze_economy',
    label: 'Firebase Blaze $0.00 Idle, Token Economy & Caching',
    blazeDefault: 'zero_idle',
    items: [
      ['Zero-Background-Polling Guarantee', 'Eliminates idle background timers and continuous Firestore polling listeners.'],
      ['Coalesced Write Batching', 'Batches rapid tenant updates and flushes cleanly on graceful shutdown.'],
      ['Semantic Prompt-Response LRU Cache', 'Serves repeated/similar queries from memory cache at $0 API cost.'],
      ['Free-First Multi-Provider Cascade', 'Prioritizes Groq free tier, Local LLM, and Flash-Lite before paid calls.'],
      ['Soft-Budget Daily Fuse Meter', 'Tracks daily tenant soft units and prevents runaway token spikes.'],
      ['Payload Delta Compression', 'Syncs incremental updates rather than full collection rewrites.'],
      ['Client-Side Pre-Compute Offloading', 'Runs audio VAD, frame diffing, hashing, and UI filtering on device.'],
      ['Cloud Storage SHA-256 Deduplication', 'Identifies identical assets across the library to reclaim duplicate storage.'],
      ['Smart TTL Ephemeral Cache Cleanup', 'Evicts expired cache entries, share links, and replay nonces lazily.'],
      ['Token-Count Pre-Flight Estimator', 'Bounds prompt sizes and memory context before upstream model calls.'],
      ['Streaming Early-Abort Controller', 'Cancels upstream LLM HTTP/WebSocket streams instantly on user stop.'],
      ['Lightweight Vector Quantization', 'Uses compact normalized 64-dim semantic vectors for sub-millisecond search.'],
      ['Static Asset Long-Cache & PWA Precache', 'Serves frontend bundles locally via Service Worker to cut egress.'],
      ['Demo Sandbox Strict Quota Cap', 'Enforces rate limits and isolation on temporary demo sessions.'],
      ['Idle WebSocket Hibernation', 'Closes silent Live streams after 60s inactivity to keep server RAM free.'],
      ['Conditional HTTP ETag / 304 Responses', 'Minimizes redundant JSON transfers across diagnostics and catalogs.'],
      ['Single-Pass JSON Structured Output', 'Extracts structured JSON schemas in a single inference pass.'],
      ['Adaptive Max-Output-Tokens Cap', 'Matches output token budgets to task complexity automatically.'],
      ['Zero-Cost Local Telemetry Ring Buffer', 'Keeps runtime metrics in bounded memory without paid log ingestion.'],
      ['Real-Time Cost-Saved Live Ledger', 'Reports cache hits and estimated USD savings in System Control Center.'],
    ],
  },
  {
    id: 'tools_mcp_workflows',
    label: 'External Tools, MCP Protocol & Workflows',
    blazeDefault: 'zero_idle',
    items: [
      ['Model Context Protocol (MCP) Server Bridge', 'Publishes standard MCP manifest exposing RaOne tools dynamically.'],
      ['OpenAPI/Swagger 1-Click Tool Importer', 'Parses OpenAPI JSON specs into callable plugin endpoint descriptors.'],
      ['Event-Driven Visual Workflow Rules', 'Automates post-mission memory saves, webhooks, and PDF briefs cleanly.'],
      ['Exponential Backoff & Jitter Retry', 'Retries transient upstream HTTP/provider glitches safely without floods.'],
      ['Readability Web-Article Extractor', 'Strips scripts/styles from fetched HTML into clean text summaries.'],
      ['Multi-Tab Parallel Research Aggregator', 'Runs concurrent web research and asset lookups in one parallel step.'],
      ['Idempotent Webhook Delivery Key', 'Deduplicates payment and plugin webhook deliveries via event keys.'],
      ['OAuth/BYOK Zero-Secret Browser Relay', 'Keeps all provider and plugin secrets encrypted strictly server-side.'],
      ['Scheduled Digest Trigger Hooks (Opt-In)', 'Fires on explicit user or mission completion events with $0 idle cron.'],
      ['GitHub Repo Structure & Diff Inspector', 'Decomposes file trees and computes line-level unified diffs cleanly.'],
      ['Structured RSS / News Feed Poller (On-Demand)', 'Fetches public feeds safely via SSRF guard only on explicit demand.'],
      ['Cross-Plugin Pipeline Chaining', 'Passes mission outputs cleanly into connected workflow automation rules.'],
      ['Schema-Validated Tool Output Guard', 'Repairs or bounds malformed tool JSON responses before agent crashes.'],
      ['Offline Action Queue & Auto-Sync', 'Queues failed offline mutations locally and flushes automatically online.'],
      ['Local LLM Auto-Discovery & Health Ping', 'Probes configured Ollama/LM Studio servers with loopback guard.'],
      ['Sandboxed Code-Snippet Evaluator', 'Executes deterministic JavaScript/math checks inside isolated VM contexts.'],
      ['Dynamic Form & JSON Payload Builder', 'Validates and builds clean structured payloads for any of 200 skills.'],
      ['Bulk Library Asset Zip Bundler', 'Archives multiple selected studio files into one streaming PK ZIP.'],
      ['Plugin Failure Circuit Breaker', 'Isolates failing third-party webhooks so core missions finish cleanly.'],
      ['Unified Tool Telemetry & Latency Heatmap', 'Tracks skill execution timing and success rates per workspace.'],
    ],
  },
  {
    id: 'sinhala_ux_collab',
    label: 'Sinhala/Singlish Natural Intelligence & Collaboration',
    blazeDefault: 'client_offload',
    items: [
      ['Deep Singlish Intent & Slang Normalizer', 'Translates natural Singlish phrases like hadala diyan into clean specs.'],
      ['Pure Sinhala Unicode Technical Explainer', 'Explains advanced AI and coding architectures clearly in Sinhala.'],
      ['Live Shareable Collaboration Rooms', 'Shares formatted results via ?room=id with real-time teammate comments.'],
      ['Universal / Command Palette', 'Opens fast navigation and studio triggers anywhere via / or Ctrl+Space.'],
      ['30-Second Interactive Guided Tour', 'Walks first-time users through Voice, Agent, Studios, and Security.'],
      ['High-Contrast & Accessibility Mode', 'Boosts borders and text legibility with a persistent accessibility toggle.'],
      ['Keyboard-First Power Shortcuts', 'Supports Ctrl+J, Ctrl+Shift+K, /, Ctrl+Space, and Esc across workspaces.'],
      ['Progressive Disclosure Clean UI', 'Keeps the primary workspace uncluttered while advanced tools sit 1 click away.'],
      ['Offline-Ready Installable PWA', 'Installs cleanly on mobile and desktop with offline queue resilience.'],
      ['Seamless Demo-to-Full Account Migration', 'Allows friends to test cleanly in Demo Sandbox or sign in via Google.'],
      ['Smart Quick-Action Chips', 'Suggests one-click follow-up actions after every autonomous mission.'],
      ['LaTeX Math & Mermaid Diagram Renderer', 'Renders mathematical equations and diagrams cleanly inside chat.'],
      ['Multi-Device Responsive Studio Dock', 'Adapts cleanly across desktop, tablet, and mobile viewports.'],
      ['Sri Lankan Time, LKR Currency & Context Preset', 'Supports LKR calculations, Colombo time, and local SME templates.'],
      ['Zero-Friction Error Recovery Hints', 'Surfaces human-readable remediation steps instead of raw errors.'],
      ['Smart Prompt Enhancer Button', 'Upgrades short user drafts into high-precision studio prompts in 1 click.'],
      ['Pinned & Folder-Tagged Conversations', 'Organizes missions and chats cleanly into pin and folder scopes.'],
      ['Live Typing & Agent Thought Stream', 'Streams supervisor decisions, skill matches, and progress in real time.'],
      ['1-Click System Self-Diagnostic & Repair', 'Runs full encryption, provider, persistence, and audit diagnostics on demand.'],
      ['Adaptive Novice-to-Pro UI Mode', 'Scales smoothly from natural chat commands to full 200-skill power mode.'],
    ],
  },
];

export const SUPER_LOGICS_200: SuperLogicDefinition[] = (() => {
  const list: SuperLogicDefinition[] = [];
  let num = 1;
  for (const cat of LOGIC_CATEGORIES) {
    for (const [title, summary] of cat.items) {
      list.push({
        num,
        id: `L${String(num).padStart(3, '0')}`,
        categoryId: cat.id,
        categoryLabel: cat.label,
        title,
        summary,
        tier: num <= 100 ? 'core_v1' : 'hyper_v2',
        blazeMode: cat.blazeDefault,
        status: 'active',
      });
      num++;
    }
  }
  return list;
})();

const SKILL_PACKS: Array<{
  id: SkillPackId;
  label: string;
  defaultScope: SkillPermissionScope;
  defaultRole: SkillSubAgentRole;
  defaultStudio: SkillStudioTarget;
  items: Array<[string, string, SkillPermissionScope?, SkillSubAgentRole?, SkillStudioTarget?, string[]?]>;
}> = [
  {
    id: 'fullstack_dev',
    label: 'Full-Stack App, Frontend, UI/UX & Backend Engineering',
    defaultScope: 'workspace_write',
    defaultRole: 'coder',
    defaultStudio: 'code',
    items: [
      ['React-Vite SPA Architect', 'Generates responsive React + TypeScript + Tailwind SPA blueprints.', 'workspace_write', 'coder', 'code', ['react', 'vite', 'spa', 'app', 'frontend', 'website']],
      ['Express REST API Builder', 'Synthesizes typed Express REST endpoints and middleware.', 'workspace_write', 'coder', 'code', ['express', 'api', 'rest', 'backend', 'route']],
      ['WebSocket Real-Time Server', 'Designs bi-directional WebSocket room and telemetry servers.', 'workspace_write', 'coder', 'code', ['websocket', 'realtime', 'ws', 'socket']],
      ['Tailwind Design System Crafter', 'Builds dark/light theme palettes, spacing scales, and tokens.', 'compute_sandbox', 'coder', 'code', ['tailwind', 'css', 'theme', 'design']],
      ['Interactive Dashboard Generator', 'Creates KPI dashboards with charts, filters, and tabular numbers.', 'workspace_write', 'coder', 'code', ['dashboard', 'kpi', 'chart', 'admin']],
      ['Landing Page & SaaS Conversion Builder', 'Builds responsive hero, pricing, and FAQ web pages.', 'workspace_write', 'coder', 'code', ['landing', 'saas', 'hero', 'pricing', 'website']],
      ['E-Commerce Cart & Checkout Flow', 'Synthesizes product catalogs, cart state, and LKR/USD totals.', 'workspace_write', 'coder', 'code', ['ecommerce', 'shop', 'cart', 'checkout', 'store']],
      ['Form Validation & Multi-Step Wizard', 'Generates validated multi-step forms with error states.', 'workspace_write', 'coder', 'code', ['form', 'wizard', 'validation']],
      ['State Management Architect', 'Designs clean Context/Hook/Reducer client state architecture.', 'compute_sandbox', 'coder', 'code', ['state', 'hooks', 'context', 'store']],
      ['Canvas & 2D Interactive Game Coder', 'Builds 2D HTML5 Canvas loops, physics, and scoreboards.', 'workspace_write', 'coder', 'code', ['game', 'canvas', '2d', 'arcade']],
      ['SVG Micro-Animation & Icon Designer', 'Creates crisp geometric inline SVGs and CSS animations.', 'compute_sandbox', 'creative', 'code', ['svg', 'icon', 'animation']],
      ['Mock-to-Real API Bridge Synthesizer', 'Converts frontend mock fetch calls into Express backend stubs.', 'compute_sandbox', 'coder', 'code', ['mock', 'bridge', 'backend', 'api']],
      ['Authentication UI & Session Guard', 'Designs protected route wrappers and login/session flows.', 'workspace_write', 'security', 'code', ['auth', 'login', 'session', 'jwt']],
      ['Data Table Virtualizer & Exporter', 'Builds sortable, searchable tables with safe CSV export.', 'workspace_write', 'coder', 'code', ['table', 'csv', 'grid', 'sort']],
      ['Markdown & Rich-Text Editor Integrator', 'Wires sanitized Markdown previewers with DOMPurify.', 'workspace_write', 'coder', 'code', ['markdown', 'editor', 'dompurify']],
      ['Internationalization (i18n) Multi-Lang Wiring', 'Structures Sinhala, English, and Tamil UI translation maps.', 'compute_sandbox', 'coder', 'code', ['i18n', 'sinhala', 'translation', 'language']],
      ['Accessibility (WCAG AA) Auto-Remediator', 'Audits HTML/CSS files for WCAG contrast, labels, and landmarks.', 'read_only', 'qa_critic', 'code', ['wcag', 'a11y', 'accessibility', 'audit']],
      ['TypeScript Strict Type Refiner', 'Replaces loose types with strict interfaces and generics.', 'compute_sandbox', 'coder', 'code', ['typescript', 'types', 'strict', 'refactor']],
      ['Legacy JS-to-Modern TS Migrator', 'Upgrades ES5/CJS scripts into typed ES modules.', 'compute_sandbox', 'coder', 'code', ['migrate', 'javascript', 'typescript']],
      ['Codebase Architecture Explainer', 'Extracts component graphs and SVG ERDs from project files.', 'read_only', 'planner', 'code', ['architecture', 'erd', 'diagram', 'explain']],
    ],
  },
  {
    id: 'cloud_devops',
    label: 'Cloud, Firebase, DevOps, CI/CD & Performance',
    defaultScope: 'compute_sandbox',
    defaultRole: 'coder',
    defaultStudio: 'code',
    items: [
      ['Firestore Data Modeler', 'Designs multi-tenant Firestore collections and composite indexes.', 'compute_sandbox', 'planner', 'code', ['firestore', 'nosql', 'schema', 'database']],
      ['Firestore Security Rules Crafter', 'Authors tenant-isolated, field-validated Firestore security rules.', 'compute_sandbox', 'security', 'code', ['firestore rules', 'rules', 'security']],
      ['Cloud Storage Lifecycle & Rules Manager', 'Configures tenant-scoped GCS/Storage rules and signed streaming.', 'compute_sandbox', 'security', 'code', ['storage', 'gcs', 'bucket', 'rules']],
      ['Firebase Blaze Zero-Idle Optimizer', 'Audits polling loops and write patterns to keep idle cost $0.00.', 'read_only', 'analyst', 'settings', ['blaze', 'cost', 'idle', 'quota', 'firebase']],
      ['Dockerfile Multi-Stage Optimizer', 'Produces slim, non-root Node/Vite production Dockerfiles.', 'compute_sandbox', 'coder', 'code', ['docker', 'dockerfile', 'container']],
      ['Cloud Run Auto-Scale Configurator', 'Generates scale-to-zero Cloud Run deployment manifests.', 'compute_sandbox', 'coder', 'code', ['cloud run', 'deploy', 'autoscale']],
      ['GitHub Actions CI/CD Pipeline Writer', 'Creates lint, test, build, and deploy CI workflows.', 'compute_sandbox', 'coder', 'code', ['github actions', 'ci', 'cd', 'pipeline']],
      ['Vite Bundle Analyzer & Tree-Shaker', 'Identifies oversized dependencies and optimizes chunk splits.', 'read_only', 'analyst', 'code', ['vite', 'bundle', 'performance', 'chunks']],
      ['PWA Service Worker & Offline Strategist', 'Configures Workbox runtime caches and web manifests.', 'compute_sandbox', 'coder', 'code', ['pwa', 'offline', 'service worker', 'manifest']],
      ['Environment & Secrets Config Validator', 'Audits .env.example separation without exposing secret values.', 'read_only', 'security', 'settings', ['env', 'secrets', 'config']],
      ['Memory Leak & Event-Listener Auditor', 'Finds uncleaned intervals, streams, and socket listeners.', 'read_only', 'qa_critic', 'code', ['memory leak', 'cleanup', 'timers']],
      ['Database Query & Index Tuner', 'Identifies collection scans and proposes targeted composite indexes.', 'read_only', 'analyst', 'code', ['query', 'index', 'latency']],
      ['CDN Cache-Control Header Architect', 'Defines ETag and max-age rules across static and API routes.', 'compute_sandbox', 'coder', 'code', ['cdn', 'cache-control', 'etag']],
      ['Zero-Downtime Blue/Green Rollout Planner', 'Plans safe staged traffic splits and rollback triggers.', 'compute_sandbox', 'planner', 'settings', ['rollout', 'blue green', 'release']],
      ['Load-Testing Scenario Generator', 'Writes synthetic HTTP concurrency and latency test scripts.', 'compute_sandbox', 'qa_critic', 'code', ['load test', 'benchmark', 'stress']],
      ['Structured Cloud Logging Formatter', 'Formats PII-safe structured JSON logs with request correlation IDs.', 'compute_sandbox', 'coder', 'code', ['logging', 'telemetry', 'json']],
      ['Health-Check & Readiness Probe Builder', 'Adds diagnostic health endpoints checking storage and config.', 'compute_sandbox', 'coder', 'code', ['health', 'probe', 'diagnostics']],
      ['Disaster Recovery & Backup Planner', 'Creates encrypted export and restoration runbooks.', 'compute_sandbox', 'planner', 'settings', ['backup', 'recovery', 'restore']],
      ['DNS, SSL & Custom Domain Troubleshooter', 'Validates origin allowlists, CORS, and HTTPS domain configs.', 'read_only', 'security', 'settings', ['dns', 'ssl', 'cors', 'domain']],
      ['Cost Forecasting & FinOps Auditor', 'Calculates live cache savings and daily soft-budget headroom.', 'read_only', 'analyst', 'settings', ['finops', 'cost', 'budget', 'savings']],
    ],
  },
  {
    id: 'cyber_security',
    label: 'Cyber Security Auditing, Hardening, Auth & Compliance',
    defaultScope: 'read_only',
    defaultRole: 'security',
    defaultStudio: 'settings',
    items: [
      ['OWASP Top-10 Code Auditor', 'Scans HTML/JS/TS code for XSS, injection, and unsafe sinks.', 'read_only', 'security', 'code', ['owasp', 'xss', 'sqli', 'security audit']],
      ['Secret & API Key Leak Scanner', 'Detects Gemini, AWS, Stripe, GitHub, and private key patterns.', 'read_only', 'security', 'code', ['secret', 'key leak', 'token', 'scan']],
      ['CSP & Security Headers Crafter', 'Builds tight Content-Security-Policy and HSTS header configs.', 'compute_sandbox', 'security', 'code', ['csp', 'hsts', 'headers']],
      ['CSRF & Origin Validation Hardener', 'Audits state-changing routes for origin and header protections.', 'read_only', 'security', 'code', ['csrf', 'origin', 'cors']],
      ['SSRF URL & IP Range Filterer', 'Validates outbound HTTPS targets against private/metadata IPs.', 'read_only', 'security', 'plugins', ['ssrf', 'url', 'ip', 'dns']],
      ['Cryptographic Envelope Designer', 'Audits HKDF, AES-256-GCM, scrypt, and HMAC-SHA256 usage.', 'read_only', 'security', 'settings', ['crypto', 'aes', 'hkdf', 'encryption']],
      ['JWT & Session Lifecycle Reviewer', 'Inspects token TTLs, revocation epochs, and cookie flags.', 'read_only', 'security', 'settings', ['jwt', 'session', 'cookie', 'auth']],
      ['RBAC & Multi-Tenant Isolation Auditor', 'Verifies strict tenant-scoped access checks across collections.', 'read_only', 'security', 'settings', ['rbac', 'tenant', 'idor', 'isolation']],
      ['Input Schema & Prototype-Pollution Guard', 'Sanitizes __proto__ and prototype keys from untrusted JSON.', 'compute_sandbox', 'security', 'code', ['prototype pollution', 'sanitize', 'schema']],
      ['File Upload Magic-Byte Validator', 'Verifies binary file signatures against MIME type spoofing.', 'read_only', 'security', 'library', ['upload', 'magic bytes', 'binary']],
      ['DOMPurify & Safe HTML Renderer', 'Sanitizes untrusted HTML, SVG, and Markdown before display.', 'compute_sandbox', 'security', 'code', ['dompurify', 'svg', 'sanitize', 'html']],
      ['Rate-Limiter & Brute-Force Shield', 'Computes sliding-window limits per IP and tenant action.', 'compute_sandbox', 'security', 'settings', ['rate limit', 'brute force', 'ddos']],
      ['Prompt Injection Red-Team Tester', 'Detects and neutralizes instruction-hijack patterns in text.', 'read_only', 'security', 'chat', ['prompt injection', 'jailbreak', 'red team']],
      ['PII Redaction & GDPR Compliance Helper', 'Masks NICs, emails, phone numbers, and cards in text.', 'compute_sandbox', 'security', 'document', ['pii', 'redact', 'gdpr', 'privacy']],
      ['Dependency Vulnerability Triager', 'Reviews external CDN hosts and package risks.', 'read_only', 'security', 'code', ['dependency', 'cdn', 'cve', 'supply chain']],
      ['Audit Log Integrity Verifier', 'Verifies tamper-evident SHA-256 hash links across audit trails.', 'read_only', 'security', 'settings', ['audit log', 'hash chain', 'verify']],
      ['Webhook Signature Validator', 'Generates and verifies HMAC-SHA256 webhook signatures.', 'compute_sandbox', 'security', 'plugins', ['webhook', 'hmac', 'signature']],
      ['Threat Model (STRIDE) Architect', 'Maps assets, trust boundaries, and STRIDE mitigations.', 'compute_sandbox', 'security', 'document', ['threat model', 'stride', 'architecture']],
      ['Incident Response Playbook Writer', 'Generates immediate containment and token-rotation checklists.', 'compute_sandbox', 'security', 'document', ['incident', 'playbook', 'breach']],
      ['Enterprise SEO & Safe Metadata Auditor', 'Validates OpenGraph, canonical tags, robots, and JSON-LD.', 'read_only', 'qa_critic', 'code', ['seo', 'opengraph', 'metadata', 'schema']],
    ],
  },
  {
    id: 'deep_research',
    label: 'Deep Research, Web Intelligence & Data Extraction',
    defaultScope: 'external_network',
    defaultRole: 'researcher',
    defaultStudio: 'chat',
    items: [
      ['Multi-Query Web Deep Researcher', 'Breaks topics into targeted sub-queries and synthesizes briefs.', 'external_network', 'researcher', 'chat', ['research', 'search', 'web', 'investigate']],
      ['Clean Article & Table Scraper', 'Fetches verified HTTPS pages via DNS-pinned SSRF guard.', 'external_network', 'researcher', 'chat', ['fetch', 'url', 'scrape', 'article']],
      ['Cross-Source Fact Verifier', 'Checks claims for corroboration across multiple references.', 'external_network', 'qa_critic', 'chat', ['verify', 'fact check', 'source']],
      ['Competitor Landscape Analyzer', 'Compares competing tools, pricing, and feature tradeoffs.', 'external_network', 'researcher', 'document', ['competitor', 'compare', 'market']],
      ['Academic Paper & ArXiv Summarizer', 'Distills methodology, benchmarks, and conclusions clearly.', 'read_only', 'researcher', 'document', ['paper', 'arxiv', 'academic', 'research']],
      ['Technology Stack Trend Scout', 'Evaluates frameworks, SDK versions, and adoption tradeoffs.', 'external_network', 'researcher', 'chat', ['tech stack', 'framework', 'trend']],
      ['Pricing & SaaS Tier Extractor', 'Structures SaaS plans, limits, and overage rules into tables.', 'compute_sandbox', 'analyst', 'document', ['pricing', 'saas', 'tiers']],
      ['Patent & Prior-Art Keyword Explorer', 'Expands technical concepts into structured search keywords.', 'compute_sandbox', 'researcher', 'chat', ['patent', 'keywords', 'prior art']],
      ['Real-Time News & Market Pulse Brief', 'Summarizes breaking updates into scannable executive bullets.', 'external_network', 'researcher', 'chat', ['news', 'pulse', 'brief']],
      ['Regulatory & Policy Lookup Helper', 'Summarizes compliance guidelines cleanly (non-legal advice).', 'read_only', 'researcher', 'document', ['policy', 'compliance', 'regulation']],
      ['YouTube/Podcast Transcript Synthesizer', 'Turns raw transcripts into action items and key takeaways.', 'compute_sandbox', 'analyst', 'document', ['transcript', 'youtube', 'podcast', 'summary']],
      ['Structured Entity Extractor', 'Extracts emails, URLs, numbers, and dates into structured JSON.', 'compute_sandbox', 'analyst', 'document', ['extract', 'entities', 'json']],
      ['Citation & Bibliography Formatter', 'Formats source URLs and titles into consistent reference lists.', 'compute_sandbox', 'analyst', 'document', ['citation', 'bibliography', 'reference']],
      ['Bias & Credibility Evaluator', 'Flags promotional language and unverified assertions in drafts.', 'read_only', 'qa_critic', 'document', ['bias', 'credibility', 'review']],
      ['Sri Lanka Local Market Researcher', 'Researches local Sri Lankan businesses, LKR pricing, and context.', 'external_network', 'researcher', 'chat', ['sri lanka', 'colombo', 'lkr', 'local']],
      ['API Documentation Quick-Reader', 'Condenses technical docs into runnable request examples.', 'compute_sandbox', 'coder', 'code', ['api docs', 'quickstart', 'sdk']],
      ['Changelog & Release Notes Tracker', 'Isolates breaking changes and migration steps from release notes.', 'compute_sandbox', 'coder', 'code', ['changelog', 'release notes', 'upgrade']],
      ['Customer Review Sentiment Miner', 'Groups user feedback into pain points, praise, and requests.', 'compute_sandbox', 'analyst', 'document', ['sentiment', 'reviews', 'feedback']],
      ['FAQ & Knowledge-Base Generator', 'Drafts clear customer FAQ pairs from product notes.', 'compute_sandbox', 'researcher', 'document', ['faq', 'knowledge base', 'support']],
      ['Executive Deep-Dive Dossier Compiler', 'Compiles gathered research into a downloadable PDF brief.', 'workspace_write', 'researcher', 'document', ['dossier', 'pdf', 'executive report']],
    ],
  },
  {
    id: 'data_analytics',
    label: 'Data Science, Analytics, SQL/NoSQL & Forecasting',
    defaultScope: 'compute_sandbox',
    defaultRole: 'analyst',
    defaultStudio: 'document',
    items: [
      ['CSV & Excel Automated EDA Profiler', 'Computes row counts, column stats, nulls, and numeric ranges.', 'compute_sandbox', 'analyst', 'document', ['csv', 'eda', 'profile', 'stats']],
      ['Natural-Language-to-SQL Crafter', 'Translates English/Singlish queries into parameterized SQL.', 'compute_sandbox', 'analyst', 'code', ['sql', 'postgres', 'query']],
      ['Spreadsheet Formula Architect', 'Builds safe sanitized SUM, AVERAGE, MIN, MAX, COUNT formulas.', 'compute_sandbox', 'analyst', 'document', ['excel', 'formula', 'spreadsheet', 'xlsx']],
      ['Cohort & Retention Metrics Calculator', 'Computes churn, LTV, CAC, and payback metrics in sandboxed JS.', 'compute_sandbox', 'analyst', 'document', ['cohort', 'ltv', 'cac', 'churn', 'saas']],
      ['Time-Series Trend & Seasonality Analyzer', 'Calculates moving averages, growth rates, and deltas.', 'compute_sandbox', 'analyst', 'document', ['timeseries', 'trend', 'forecast']],
      ['A/B Test Statistical Significance Checker', 'Computes conversion lift and z-score significance safely.', 'compute_sandbox', 'analyst', 'document', ['ab test', 'conversion', 'statistics']],
      ['Data Cleaning & Normalization Transformer', 'Deduplicates records and standardizes dates and phone formats.', 'compute_sandbox', 'analyst', 'document', ['clean', 'normalize', 'dedupe']],
      ['JSON/XML-to-Tabular Converter', 'Flattens nested JSON arrays into clean Markdown/CSV tables.', 'compute_sandbox', 'analyst', 'document', ['json', 'csv', 'table', 'convert']],
      ['KPI Dashboard Metric Definer', 'Selects actionable North-Star and guardrail KPIs per domain.', 'read_only', 'planner', 'document', ['kpi', 'metrics', 'north star']],
      ['Anomaly & Spike Detector', 'Flags statistical outliers (>2 sigma) across numeric series.', 'compute_sandbox', 'analyst', 'document', ['anomaly', 'outlier', 'spike']],
      ['RFM Customer Segmentation Engine', 'Buckets customer metrics into Recency, Frequency, Monetary tiers.', 'compute_sandbox', 'analyst', 'document', ['rfm', 'segmentation', 'customers']],
      ['Funnel Drop-Off Bottleneck Analyzer', 'Calculates stage-to-stage conversion percentages and leaks.', 'compute_sandbox', 'analyst', 'document', ['funnel', 'dropoff', 'conversion']],
      ['Unit Economics & Break-Even Modeler', 'Computes fixed/variable break-even volume and gross margin.', 'compute_sandbox', 'analyst', 'document', ['break even', 'margin', 'unit economics']],
      ['Survey & Poll Crosstab Synthesizer', 'Aggregates survey counts and percentages into clean charts.', 'compute_sandbox', 'analyst', 'document', ['survey', 'poll', 'crosstab']],
      ['SVG Statistical Chart Generator', 'Injects crisp responsive SVG bar charts directly into Markdown.', 'compute_sandbox', 'analyst', 'document', ['chart', 'svg', 'graph', 'plot']],
      ['Synthetic Realistic Test-Data Generator', 'Creates realistic non-PII sample datasets for UI/API testing.', 'compute_sandbox', 'coder', 'code', ['mock data', 'synthetic', 'fixtures']],
      ['Regex Pattern Builder & Tester', 'Builds and tests regular expressions against sample strings.', 'compute_sandbox', 'coder', 'code', ['regex', 'pattern', 'match']],
      ['Database Normalization Advisor', 'Reviews entities for 1NF-3NF structure and relation keys.', 'read_only', 'planner', 'code', ['normalization', 'erd', 'relations']],
      ['Prompt Evaluation & Rubric Scorer', 'Scores mission outputs across completeness and grounding rubrics.', 'read_only', 'qa_critic', 'settings', ['eval', 'rubric', 'score', 'quality']],
      ['Automated Weekly Analytics Brief Writer', 'Formats numbers and trends into a concise summary brief.', 'compute_sandbox', 'analyst', 'document', ['weekly', 'analytics', 'brief']],
    ],
  },
  {
    id: 'creative_media',
    label: 'Vision, Design, Branding, Video & Audio Production',
    defaultScope: 'workspace_write',
    defaultRole: 'creative',
    defaultStudio: 'vision',
    items: [
      ['Brand Identity & Logo Concept Creator', 'Generates logo imagery and cohesive brand palettes in Vision Studio.', 'workspace_write', 'creative', 'vision', ['logo', 'brand', 'identity', 'icon']],
      ['Photorealistic Product Shot Director', 'Directs studio lighting, angle, and lens prompts for products.', 'workspace_write', 'creative', 'vision', ['product photo', 'studio', 'photoreal']],
      ['UI Wireframe & Mockup Concept Artist', 'Creates visual app screen moodboards and layout concepts.', 'workspace_write', 'creative', 'vision', ['wireframe', 'mockup', 'ui concept']],
      ['Vision Mask Inpainting & Object Editor', 'Guides precision masked region replacements cleanly.', 'workspace_write', 'creative', 'vision', ['inpaint', 'mask', 'edit photo']],
      ['Image Style Transfer & Upscale Enhancer', 'Transforms visual styles and enhances clarity up to 4K specs.', 'workspace_write', 'creative', 'vision', ['upscale', 'style transfer', '4k']],
      ['Social Media Carousel & Poster Designer', 'Formats multi-aspect visual sets for campaigns.', 'workspace_write', 'creative', 'vision', ['poster', 'carousel', 'thumbnail', 'social']],
      ['Cinema Storyboard & Shot-List Planner', 'Builds a 5-scene visual storyboard with camera and pacing specs.', 'compute_sandbox', 'creative', 'cinema', ['storyboard', 'cinema', 'scenes', 'shot list']],
      ['Short-Form Reels/TikTok Hook Scriptwriter', 'Writes high-retention opening hooks and 30s visual beats.', 'compute_sandbox', 'creative', 'cinema', ['reels', 'tiktok', 'shorts', 'hook']],
      ['AI Video Motion Prompt Director', 'Compiles camera pan, tilt, dolly, and lighting motion prompts.', 'workspace_write', 'creative', 'cinema', ['video', 'motion', 'veo', 'camera']],
      ['Music Lyrics & Song Structure Composer', 'Crafts verse, chorus, and bridge lyrics in Sinhala or English.', 'compute_sandbox', 'creative', 'music', ['lyrics', 'song', 'music', 'verse']],
      ['Soundtrack & Background Jingle Architect', 'Defines BPM, key, instrumentation, and mood for Music Studio.', 'workspace_write', 'creative', 'music', ['soundtrack', 'jingle', 'bpm', 'lyria']],
      ['Procedural SVG Album & Podcast Cover Artist', 'Creates crisp zero-cost SVG geometric cover artwork.', 'compute_sandbox', 'creative', 'music', ['album cover', 'cover art', 'svg']],
      ['Color Harmony & Contrast Palette Generator', 'Generates accessible WCAG-safe hex palettes and gradients.', 'compute_sandbox', 'creative', 'vision', ['palette', 'hex', 'colors', 'contrast']],
      ['Brand Voice & Copywriting Style Guide', 'Defines brand adjectives, tone pillars, and sample headlines.', 'compute_sandbox', 'creative', 'document', ['brand voice', 'copywriting', 'tagline']],
      ['Video Caption, SRT & Timestamp Generator', 'Formats clean time-coded SRT subtitle blocks from scripts.', 'compute_sandbox', 'creative', 'cinema', ['srt', 'subtitles', 'captions']],
      ['Infographic Layout Blueprint Designer', 'Structures data steps into scannable visual panels.', 'compute_sandbox', 'creative', 'vision', ['infographic', 'diagram', 'layout']],
      ['Character Consistency Sheet Director', 'Locks deterministic brand seed tokens for consistent characters.', 'compute_sandbox', 'creative', 'vision', ['character', 'seed', 'consistency']],
      ['Photography Composition & Lighting Coach', 'Recommends focal length, aperture, and lighting setups.', 'read_only', 'creative', 'vision', ['photography', 'lighting', 'lens']],
      ['Brand-Safe Negative Prompt Guard', 'Applies commercial-safe filtering and negative prompt guardrails.', 'read_only', 'security', 'vision', ['brand safety', 'negative prompt', 'safe']],
      ['360-Campaign Creative Asset Packager', 'Orchestrates logo, web page, storyboard, and brief together.', 'workspace_write', 'creative', 'vision', ['campaign', 'launch', '360', 'bundle']],
    ],
  },
  {
    id: 'docs_legal_finance',
    label: 'Executive Documents, Legal, Finance & Business Strategy',
    defaultScope: 'workspace_write',
    defaultRole: 'analyst',
    defaultStudio: 'document',
    items: [
      ['True DOCX Business Proposal Architect', 'Compiles real formatted Word proposals into Document Studio.', 'workspace_write', 'analyst', 'document', ['docx', 'word', 'proposal']],
      ['Print-Ready PDF Executive Report Maker', 'Compiles structured downloadable PDF reports cleanly.', 'workspace_write', 'analyst', 'document', ['pdf', 'report', 'brief']],
      ['Multi-Workbook Excel Financial Builder', 'Generates real .xlsx spreadsheets with sanitized formulas.', 'workspace_write', 'analyst', 'document', ['xlsx', 'excel', 'financial', 'sheet']],
      ['Investor Pitch Deck (PPTX) Architect', 'Builds slide-paced PowerPoint pitch decks in .pptx format.', 'workspace_write', 'analyst', 'document', ['pptx', 'slides', 'pitch deck', 'powerpoint']],
      ['Contract Clause Risk & Red-Flag Reviewer', 'Analyzes contracts for liability, indemnity, and auto-renewal risks.', 'read_only', 'security', 'document', ['contract', 'risk', 'clause', 'legal']],
      ['SLA & Terms-of-Service Drafter', 'Drafts structured SaaS Terms, Privacy, and SLA outlines.', 'compute_sandbox', 'analyst', 'document', ['sla', 'terms', 'privacy policy']],
      ['Quotation, Invoice & PO Generator', 'Computes line totals, taxes, and discounts cleanly in LKR/USD.', 'compute_sandbox', 'analyst', 'document', ['invoice', 'quotation', 'quote', 'tax']],
      ['Meeting Minutes & Action-Item PDF Summarizer', 'Converts raw transcripts into action-item PDF summaries.', 'workspace_write', 'analyst', 'document', ['meeting', 'minutes', 'action items']],
      ['Business Plan & Lean Canvas Strategist', 'Structures Value Prop, Channels, Revenue, and Cost tables.', 'compute_sandbox', 'planner', 'document', ['business plan', 'lean canvas', 'startup']],
      ['Go-To-Market (GTM) Launch Playbook Maker', 'Builds phased launch calendars, channels, and KPI targets.', 'compute_sandbox', 'planner', 'document', ['gtm', 'launch', 'marketing plan']],
      ['SOP (Standard Operating Procedure) Writer', 'Creates step-by-step operational checklists and owners.', 'compute_sandbox', 'planner', 'document', ['sop', 'manual', 'procedure']],
      ['Grant, RFP & Tender Response Writer', 'Maps proposal sections against formal requirement checklists.', 'compute_sandbox', 'analyst', 'document', ['rfp', 'tender', 'grant']],
      ['Resume/CV & Cover Letter Tailor', 'Optimizes CV bullet impact and ATS keyword alignment.', 'compute_sandbox', 'analyst', 'document', ['resume', 'cv', 'cover letter', 'ats']],
      ['Bilingual Parallel Sinhala-English Formatter', 'Builds dual-language Sinhala + English parallel brief tables.', 'compute_sandbox', 'analyst', 'document', ['bilingual', 'sinhala english', 'parallel']],
      ['Budget & Cashflow Runway Planner', 'Models monthly burn, runway months, and sensitivity scenarios.', 'compute_sandbox', 'analyst', 'document', ['budget', 'cashflow', 'runway']],
      ['Pricing Strategy & Packaging Optimizer', 'Designs Freemium, Pro, and Enterprise tier structures.', 'compute_sandbox', 'planner', 'document', ['pricing strategy', 'tiers', 'packaging']],
      ['Stakeholder Update & Board Memo Writer', 'Formats concise Wins, Metrics, Risks, and Next Steps memos.', 'compute_sandbox', 'analyst', 'document', ['board memo', 'update', 'stakeholder']],
      ['Negotiation Script & Counter-Offer Coach', 'Prepares BATNA points and respectful counter-offer phrasing.', 'read_only', 'planner', 'chat', ['negotiation', 'counter offer', 'client']],
      ['Document Comparison Redline Reporter', 'Diffs two contract/doc versions into a clear comparison matrix.', 'read_only', 'qa_critic', 'document', ['compare', 'redline', 'diff', 'drafts']],
      ['Academic & Technical Whitepaper Formatter', 'Structures Abstract, Architecture, Evaluation, and References.', 'compute_sandbox', 'researcher', 'document', ['whitepaper', 'technical paper', 'abstract']],
    ],
  },
  {
    id: 'api_mcp_auto',
    label: 'API Integration, MCP Connectors, Webhooks & Automation',
    defaultScope: 'external_network',
    defaultRole: 'coder',
    defaultStudio: 'plugins',
    items: [
      ['MCP Tool Schema Designer', 'Inspects and extends RaOne Model Context Protocol tool manifests.', 'read_only', 'coder', 'plugins', ['mcp', 'schema', 'tools', 'protocol']],
      ['OpenAPI 3.1 Spec Parser & Connector', 'Parses OpenAPI JSON specs into live plugin endpoint actions.', 'compute_sandbox', 'coder', 'plugins', ['openapi', 'swagger', 'spec', 'connector']],
      ['Webhook Event Router & Payload Mapper', 'Dispatches signed outbound webhook alerts with user approval.', 'external_network', 'coder', 'plugins', ['webhook', 'slack', 'discord', 'notify']],
      ['IFTTT Visual Workflow Rule Crafter', 'Creates automated event rules on mission or asset completion.', 'workspace_write', 'planner', 'plugins', ['workflow', 'automation', 'ifttt', 'rule']],
      ['Slack / Discord / Telegram Alert Formatter', 'Formats concise structured webhook notification payloads.', 'compute_sandbox', 'coder', 'plugins', ['slack', 'discord', 'telegram', 'alert']],
      ['Email & Transactional Template Builder', 'Generates responsive HTML + plain-text email templates.', 'compute_sandbox', 'coder', 'code', ['email', 'template', 'transactional']],
      ['Payment & Billing Webhook Strategist', 'Designs idempotent payment webhook handlers and signature checks.', 'compute_sandbox', 'security', 'code', ['payment', 'stripe', 'payhere', 'billing']],
      ['Calendar & Scheduling Link Integrator', 'Formats Asia/Colombo & UTC timezone-aware calendar payloads.', 'compute_sandbox', 'coder', 'plugins', ['calendar', 'schedule', 'timezone']],
      ['CRM Lead Enrichment & Scoring Pipeline', 'Structures lead attributes and scores qualification readiness.', 'compute_sandbox', 'analyst', 'plugins', ['crm', 'lead', 'scoring']],
      ['Google Workspace / Sheets Sync Helper', 'Formats tabular arrays cleanly for Workspace/CSV import.', 'compute_sandbox', 'analyst', 'document', ['sheets', 'workspace', 'csv', 'sync']],
      ['GitHub Issue, PR & Release Automator', 'Generates structured PR summaries, labels, and release notes.', 'compute_sandbox', 'coder', 'code', ['github', 'pr', 'issue', 'release']],
      ['E-Commerce Inventory & Order Sync Mapper', 'Maps SKU, stock delta, and order webhook JSON structures.', 'compute_sandbox', 'coder', 'plugins', ['inventory', 'sku', 'order', 'sync']],
      ['Rate-Limited Batch Queue Processor', 'Chunks bulk payloads with backoff and retry intervals.', 'compute_sandbox', 'coder', 'code', ['queue', 'batch', 'throttle']],
      ['GraphQL Query & Fragment Crafter', 'Writes clean minimal GraphQL queries and variable schemas.', 'compute_sandbox', 'coder', 'code', ['graphql', 'query', 'mutation']],
      ['OAuth 2.0 / PKCE Flow Architect', 'Designs secure client-side PKCE and Bearer relay flows.', 'read_only', 'security', 'plugins', ['oauth', 'pkce', 'token']],
      ['Error-Retry & Dead-Letter Queue Handler', 'Implements idempotent offline queue and retry backoffs.', 'compute_sandbox', 'coder', 'code', ['retry', 'dlq', 'offline queue']],
      ['Local LLM (Ollama/LM Studio) Bridge Tuner', 'Tests and configures local OpenAI-compatible model endpoints.', 'read_only', 'coder', 'settings', ['ollama', 'lm studio', 'local llm']],
      ['Browser Extension / Bookmarklet Scripter', 'Creates lightweight compliant browser productivity snippets.', 'compute_sandbox', 'coder', 'code', ['extension', 'bookmarklet', 'browser']],
      ['RSS / Atom Feed Aggregator Skill', 'Fetches and summarizes public XML/RSS feeds on demand.', 'external_network', 'researcher', 'plugins', ['rss', 'feed', 'atom', 'digest']],
      ['Cross-Studio Pipeline Orchestrator', 'Coordinates plugins, files library, and studios inside one mission.', 'workspace_write', 'planner', 'plugins', ['orchestrate', 'pipeline', 'cross-studio']],
    ],
  },
  {
    id: 'sinhala_srilanka',
    label: 'Sinhala/Singlish Localization, Sri Lanka Business & Education',
    defaultScope: 'compute_sandbox',
    defaultRole: 'researcher',
    defaultStudio: 'chat',
    items: [
      ['Singlish-to-Technical Spec Translator', 'Converts Singlish prompts into precise engineering requirements.', 'read_only', 'planner', 'chat', ['singlish', 'sinhala', 'translate', 'sudda', 'hadanna']],
      ['Simple Sinhala Concept Tutor', 'Explains technical topics clearly in beginner-friendly Sinhala.', 'read_only', 'researcher', 'chat', ['tutor', 'explain', 'sinhala', 'teach']],
      ['Sinhala Formal Letter & Official Notice Drafter', 'Writes formal Sinhala administrative and business letters.', 'compute_sandbox', 'analyst', 'document', ['letter', 'lipiya', 'formal', 'sinhala']],
      ['Sinhala Marketing & Social Ad Copywriter', 'Creates engaging Sinhala + English ad copy for local audiences.', 'compute_sandbox', 'creative', 'chat', ['ad copy', 'facebook', 'tiktok', 'marketing']],
      ['Sri Lanka LKR Pricing & SME POS Designer', 'Designs LKR currency pricing, cash/QR POS UIs, and tax logic.', 'workspace_write', 'coder', 'code', ['pos', 'lkr', 'rupees', 'shop', 'kade']],
      ['O/L, A/L & University Study Guide Maker', 'Builds short notes, key definitions, and practice MCQs.', 'compute_sandbox', 'researcher', 'document', ['study', 'ol', 'al', 'exam', 'notes']],
      ['Sinhala-English Technical Glossary Builder', 'Maps English tech/business terms with plain Sinhala meanings.', 'compute_sandbox', 'researcher', 'document', ['glossary', 'dictionary', 'terms']],
      ['Tourism & Hospitality Itinerary Planner', 'Plans Sri Lanka route itineraries, timings, and LKR budgets.', 'compute_sandbox', 'planner', 'document', ['tourism', 'travel', 'itinerary', 'sri lanka']],
      ['Local Restaurant & Retail Menu/Catalog Builder', 'Builds QR digital menus and WhatsApp catalog layouts.', 'workspace_write', 'coder', 'code', ['menu', 'restaurant', 'catalog', 'qr']],
      ['Freelance & Export Service Proposal Coach', 'Crafts high-trust proposals for international freelance clients.', 'compute_sandbox', 'analyst', 'document', ['freelance', 'fiverr', 'upwork', 'proposal']],
      ['Sinhala Podcast & YouTube Script Crafter', 'Writes natural spoken-style scripts with timing cues.', 'compute_sandbox', 'creative', 'document', ['podcast', 'youtube', 'script', 'narration']],
      ['Bilingual Customer Support Macro Designer', 'Builds polite Sinhala + English customer reply templates.', 'compute_sandbox', 'analyst', 'document', ['support', 'customer', 'reply', 'macro']],
      ['Grammar, Spelling & Unicode Normalizer', 'Cleans broken whitespace and Unicode punctuation in drafts.', 'compute_sandbox', 'qa_critic', 'document', ['unicode', 'grammar', 'clean text']],
      ['Interview Prep Coach (Sinhala + English)', 'Generates role-specific interview questions and crisp answers.', 'read_only', 'researcher', 'chat', ['interview', 'job', 'career', 'prep']],
      ['Personal Budget & Savings Goal Tracker', 'Calculates monthly LKR expense categories and savings goals.', 'compute_sandbox', 'analyst', 'document', ['budget', 'savings', 'expense', 'lkr']],
      ['Small Business Digitalization Advisor', 'Plans practical low-cost digital tools for local SMEs.', 'read_only', 'planner', 'chat', ['sme', 'business', 'digital', 'low cost']],
      ['Cultural & Holiday Campaign Calendar Maker', 'Organizes seasonal Sri Lankan Awurudu/Vesak/Holiday campaigns.', 'compute_sandbox', 'planner', 'document', ['calendar', 'awurudu', 'holiday', 'campaign']],
      ['Voice-Friendly Narration Script Formatter', 'Adds clear pacing and punctuation for J.A.R.V.I.S. speech.', 'compute_sandbox', 'creative', 'chat', ['voice', 'tts', 'narration', 'speech']],
      ['WhatsApp Business Catalog & Auto-Reply Structurer', 'Organizes product FAQs and quick-reply trees for SMEs.', 'compute_sandbox', 'planner', 'document', ['whatsapp', 'catalog', 'auto reply']],
      ['Community Workshop & Presentation Script Maker', 'Structures hands-on workshop agendas and slide briefs.', 'compute_sandbox', 'planner', 'document', ['workshop', 'training', 'presentation']],
    ],
  },
  {
    id: 'jarvis_meta',
    label: 'J.A.R.V.I.S. Co-Pilot, Self-Debugging, Testing & Meta-Skills',
    defaultScope: 'read_only',
    defaultRole: 'qa_critic',
    defaultStudio: 'settings',
    items: [
      ['J.A.R.V.I.S. Live Screen Error Diagnoser', 'Analyzes pasted console errors or stack traces to diagnose root causes.', 'read_only', 'coder', 'code', ['error', 'stack trace', 'debug', 'console']],
      ['Live UI/UX Critique Overlay', 'Reviews layout spacing, contrast, and hierarchy against guidelines.', 'read_only', 'qa_critic', 'code', ['ui critique', 'ux', 'contrast', 'layout']],
      ['Autonomous Unit Test Suite Generator', 'Generates node:test / assertion specs for JS/TS functions.', 'compute_sandbox', 'qa_critic', 'code', ['unit test', 'test', 'assert', 'spec']],
      ['End-to-End Smoke Flow Verifier', 'Verifies core API health, encryption, and persistence paths.', 'read_only', 'qa_critic', 'settings', ['smoke test', 'e2e', 'verify', 'diagnostics']],
      ['Self-Healing Retry & Patch Skill', 'Diagnoses tool or syntax failures and applies targeted repair patches.', 'compute_sandbox', 'coder', 'code', ['self heal', 'patch', 'fix', 'auto repair']],
      ['Mission Decomposition & DAG Planner', 'Builds a multi-agent DAG plan across specialized roles and skills.', 'read_only', 'planner', 'chat', ['dag', 'plan', 'decompose', 'swarm']],
      ['Critic & Red-Team Pre-Flight Reviewer', 'Inspects deliverables for completeness, secrets, and broken links.', 'read_only', 'qa_critic', 'settings', ['critic', 'red team', 'review']],
      ['Long-Term Memory Curator Skill', 'Deduplicates and stores high-salience facts safely per tenant.', 'workspace_write', 'planner', 'chat', ['memory', 'remember', 'save fact']],
      ['Cross-Session Project Context Restorer', 'Queries ranked memories and graph links to restore prior context.', 'read_only', 'planner', 'chat', ['restore', 'context', 'history', 'memory']],
      ['Workspace Health & Quota Diagnostic Skill', 'Inspects Blaze idle posture, soft-budget units, and audit chain.', 'read_only', 'analyst', 'settings', ['health', 'quota', 'diagnostics', 'blaze']],
      ['Collaboration Room & Share Curator', 'Packages summaries into live collaborative share rooms.', 'workspace_write', 'analyst', 'chat', ['share', 'room', 'collaborate']],
      ['Vault Deduplication & Cleanup Optimizer', 'Scans Files Library SHA-256 hashes to find reclaimable duplicates.', 'read_only', 'analyst', 'library', ['dedup', 'duplicate', 'library', 'cleanup']],
      ['Offline Queue Conflict Resolver', 'Inspects and resolves queued offline mutations safely.', 'read_only', 'coder', 'settings', ['offline', 'queue', 'sync']],
      ['Prompt Optimization & Few-Shot Crafter', 'Upgrades brief prompts with role, constraints, and examples.', 'read_only', 'planner', 'chat', ['prompt', 'enhance', 'optimize', 'few shot']],
      ['Rubber-Duck Live Coding Partner', 'Evaluates system tradeoffs, edge cases, and test strategies.', 'read_only', 'planner', 'code', ['architecture', 'tradeoffs', 'rubber duck']],
      ['Dependency Upgrade Impact Analyzer', 'Assesses breaking API surface risks across module upgrades.', 'read_only', 'qa_critic', 'code', ['upgrade', 'dependencies', 'breaking']],
      ['Telemetry & Latency Bottleneck Pinpointer', 'Identifies slow steps and caching opportunities in pipelines.', 'read_only', 'analyst', 'settings', ['latency', 'bottleneck', 'telemetry']],
      ['Automated Release Readiness Checklist', 'Checks build, lint, tests, rules, SEO, and PWA readiness.', 'high_risk_deploy', 'qa_critic', 'settings', ['release', 'checklist', 'deploy bundle']],
      ['Guided Interactive Onboarding Coach', 'Recommends exact studios, shortcuts, and starter flows.', 'read_only', 'planner', 'chat', ['tour', 'onboarding', 'help', 'shortcuts']],
      ['Meta-Skill Synthesizer', 'Composes reusable multi-skill workflow macros stored per tenant.', 'workspace_write', 'planner', 'plugins', ['macro', 'meta skill', 'compose', 'workflow']],
    ],
  },
];

export const SUPER_SKILLS_200: SuperSkillDefinition[] = (() => {
  const list: SuperSkillDefinition[] = [];
  let num = 1;
  for (const pack of SKILL_PACKS) {
    for (const entry of pack.items) {
      const [name, description, scopeOpt, roleOpt, studioOpt, kwOpt] = entry;
      const permissionScope = scopeOpt || pack.defaultScope;
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      list.push({
        num,
        id: `S${String(num).padStart(3, '0')}`,
        slug,
        packId: pack.id,
        packLabel: pack.label,
        name,
        description,
        permissionScope,
        requiresApproval:
          permissionScope === 'external_network' || permissionScope === 'high_risk_deploy',
        subAgentRole: roleOpt || pack.defaultRole,
        studioTarget: studioOpt || pack.defaultStudio,
        keywords: kwOpt || [slug.replace(/_/g, ' ')],
      });
      num++;
    }
  }
  return list;
})();

export function getSkillById(skillId: string): SuperSkillDefinition | undefined {
  const clean = String(skillId || '').trim().toUpperCase();
  return SUPER_SKILLS_200.find((s) => s.id === clean || s.slug === skillId.trim().toLowerCase());
}

export interface MatchedSkillResult {
  skill: SuperSkillDefinition;
  score: number;
  matchedTerms: string[];
}

export function matchSkillsForGoal(goal: string, limit = 8): {
  normalizedGoal: string;
  detectedSinglish: boolean;
  matches: MatchedSkillResult[];
} {
  const norm = normalizeSinglishIntent(goal);
  const haystack = `${norm.original} ${norm.normalized}`.toLowerCase();
  const tokens = Array.from(
    new Set(
      haystack
        .replace(/[^a-z0-9\u0D80-\u0DFF\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2)
    )
  );

  const scored: MatchedSkillResult[] = [];
  for (const skill of SUPER_SKILLS_200) {
    let score = 0;
    const matchedTerms: string[] = [];

    for (const kw of skill.keywords) {
      const kl = kw.toLowerCase();
      if (haystack.includes(kl)) {
        score += kl.includes(' ') ? 5 : 3.5;
        matchedTerms.push(kw);
      }
    }

    const nameWords = skill.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    for (const w of nameWords) {
      if (tokens.includes(w)) {
        score += 1.6;
        if (!matchedTerms.includes(w)) matchedTerms.push(w);
      }
    }

    const descWords = skill.description.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    for (const w of descWords) {
      if (tokens.includes(w)) {
        score += 0.7;
      }
    }

    if (score > 0) {
      scored.push({
        skill,
        score: Number(score.toFixed(2)),
        matchedTerms: matchedTerms.slice(0, 5),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.skill.num - b.skill.num);

  // Guarantee helpful defaults when generic prompt matches lightly
  if (scored.length === 0) {
    const defaults = ['S186', 'S061', 'S001', 'S122', 'S187'];
    for (const id of defaults) {
      const s = getSkillById(id);
      if (s) scored.push({ skill: s, score: 1, matchedTerms: ['default_swarm'] });
    }
  }

  return {
    normalizedGoal: norm.normalized,
    detectedSinglish: norm.detectedSinglish,
    matches: scored.slice(0, Math.max(1, Math.min(20, limit))),
  };
}
