import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';
import {
  isFirebaseAuthRequired,
  verifyFirebaseBearerToken,
  verifySignedDemoSessionToken,
} from './server_security.ts';
import { getStructuredPersistenceProvider, logCloudEvent } from './server_cloud_persistence.ts';
import { getTenantByokKeys } from './server_tenant_store.ts';
import { addJarvisMemoryFact, listJarvisMemory } from './server_jarvis_agent.ts';
import { listUnifiedLibraryAssets } from './server_library_engine.ts';
import { scanTextForLeakedSecrets } from './server_super_security.ts';
import { getSkillById, matchSkillsForGoal } from './server_v2_skills_catalog.ts';
import { executeSandboxedSkill } from './server_v2_hyper_engine.ts';

const ALLOWED_VOICES = new Set(['Zephyr', 'Fenrir', 'Kore', 'Puck', 'Charon']);
const MAX_LIVE_SESSION_MS = 15 * 60 * 1000;
const IDLE_SLEEP_MS = 60 * 1000;
const AUTH_HANDSHAKE_TIMEOUT_MS = 6000;

interface LiveClientAuthMsg {
  type: 'auth';
  token?: string;
  voiceName?: string;
  extendedThinking?: boolean;
  silentMode?: boolean;
  languageHint?: string;
}

async function resolveWebSocketTenant(rawToken: string | undefined): Promise<{
  ok: boolean;
  tenantId: string;
  uid: string;
  isDemo: boolean;
  reason?: string;
}> {
  const token = String(rawToken || '').trim();
  if (token.startsWith('raone_demo_v1.')) {
    let revokedBeforeMs = 0;
    try {
      const cfg = await getStructuredPersistenceProvider().readSharedCollection<{
        revokedBeforeMs?: number;
      } | null>('demo_auth_config', null);
      if (cfg && typeof cfg.revokedBeforeMs === 'number') {
        revokedBeforeMs = cfg.revokedBeforeMs;
      }
    } catch {
      // default 0
    }
    const claims = verifySignedDemoSessionToken(token, revokedBeforeMs);
    if (!claims) {
      return { ok: false, tenantId: 'guest_workspace', uid: 'guest', isDemo: false, reason: 'Invalid or expired demo session.' };
    }
    return { ok: true, tenantId: claims.tenantId, uid: claims.uid, isDemo: true };
  }

  if (token) {
    try {
      const decoded = await verifyFirebaseBearerToken(token);
      return { ok: true, tenantId: `user_${decoded.uid}`, uid: decoded.uid, isDemo: false };
    } catch (err: any) {
      return { ok: false, tenantId: 'guest_workspace', uid: 'guest', isDemo: false, reason: err?.message || 'Invalid Firebase token.' };
    }
  }

  if (isFirebaseAuthRequired()) {
    return {
      ok: false,
      tenantId: 'guest_workspace',
      uid: 'guest',
      isDemo: false,
      reason: 'Sign in or activate Demo Login to start J.A.R.V.I.S. Live.',
    };
  }

  return { ok: true, tenantId: 'guest_workspace', uid: 'guest', isDemo: false };
}

function sendJson(ws: WebSocket, payload: Record<string, any>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachJarvisLiveWebSocketServer(
  httpServer: HttpServer,
  serverGeminiKey: string
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
    const pathname = String(req.url || '').split('?')[0];
    if (pathname !== '/api/jarvis/live') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let authenticated = false;
    let tenantId = 'guest_workspace';
    let liveSession: any = null;
    let isClosing = false;
    let silentMode = false;
    let idleSleepTimer: ReturnType<typeof setTimeout> | null = null;

    const resetIdleSleepWatchdog = () => {
      if (idleSleepTimer) clearTimeout(idleSleepTimer);
      idleSleepTimer = setTimeout(() => {
        if (isClosing || !authenticated) return;
        sendJson(clientWs, {
          type: 'status',
          state: 'idle_sleep',
          message: 'Paused after 60s silence to keep Blaze & Gemini API costs at $0.00. Tap Wake to resume.',
        });
        try {
          liveSession?.close?.();
        } catch {
          // ignore
        }
        liveSession = null;
        clientWs.close(1000, 'Idle sleep guard triggered');
      }, IDLE_SLEEP_MS);
      idleSleepTimer.unref?.();
    };

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      clearTimeout(authTimer);
      clearTimeout(maxSessionTimer);
      if (idleSleepTimer) clearTimeout(idleSleepTimer);
      try {
        liveSession?.close?.();
      } catch {
        // ignore close race
      }
      liveSession = null;
    };

    const authTimer = setTimeout(() => {
      if (!authenticated) {
        sendJson(clientWs, {
          type: 'error',
          code: 'AUTH_TIMEOUT',
          message: 'J.A.R.V.I.S. Live authentication timed out.',
        });
        clientWs.close(4001, 'Auth timeout');
      }
    }, AUTH_HANDSHAKE_TIMEOUT_MS);
    authTimer.unref?.();

    const maxSessionTimer = setTimeout(() => {
      sendJson(clientWs, {
        type: 'status',
        state: 'session_limit_reached',
        message: 'Live voice session reached 15-minute idle/Blaze protection limit. Tap Start to resume.',
      });
      clientWs.close(1000, 'Session duration limit');
    }, MAX_LIVE_SESSION_MS);
    maxSessionTimer.unref?.();

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (rawData) => {
      let msg: any;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      if (!authenticated) {
        if (msg?.type !== 'auth') {
          sendJson(clientWs, {
            type: 'error',
            code: 'AUTH_REQUIRED',
            message: 'First WebSocket frame must be auth.',
          });
          clientWs.close(4001, 'Auth required');
          return;
        }
        clearTimeout(authTimer);
        const authMsg = msg as LiveClientAuthMsg;
        const resolved = await resolveWebSocketTenant(authMsg.token);
        if (!resolved.ok) {
          sendJson(clientWs, {
            type: 'error',
            code: 'UNAUTHORIZED',
            message: resolved.reason || 'Authentication required.',
          });
          clientWs.close(4001, 'Unauthorized');
          return;
        }

        authenticated = true;
        tenantId = resolved.tenantId;
        silentMode = Boolean(authMsg.silentMode);
        resetIdleSleepWatchdog();

        const byok = await getTenantByokKeys(tenantId).catch(() => ({} as any));
        const effectiveKey = byok?.geminiApiKey || serverGeminiKey;
        if (!effectiveKey) {
          sendJson(clientWs, {
            type: 'error',
            code: 'GEMINI_KEY_MISSING',
            message:
              'Gemini Live requires GEMINI_API_KEY (or your BYOK Gemini key in Settings). Switched cleanly to Hybrid Voice & Agent mode.',
          });
          clientWs.close(1000, 'Missing Gemini key');
          return;
        }

        const voiceName = ALLOWED_VOICES.has(String(authMsg.voiceName || ''))
          ? String(authMsg.voiceName)
          : 'Zephyr';
        const useExtended = Boolean(authMsg.extendedThinking);
        const model = useExtended ? 'gemini-3.8-live-extended-thinking' : 'gemini-3.8-live';

        const memories = await listJarvisMemory(tenantId).catch(() => []);
        const memorySummary =
          memories.length > 0
            ? `\n\nPERSISTENT USER MEMORY:\n${memories.map((m) => `- ${m.fact}`).join('\n')}`
            : '';

        try {
          const useDirectGeminiWs = effectiveKey.startsWith('AIza');
          const ai = new GoogleGenAI({
            apiKey: effectiveKey,
            httpOptions: {
              ...(useDirectGeminiWs ? { baseUrl: 'https://generativelanguage.googleapis.com' } : {}),
              headers: { 'User-Agent': 'aistudio-build' },
            },
          });

          const sessionConfig: Record<string, any> = {
            responseModalities: silentMode ? [Modality.TEXT] : [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: `You are J.A.R.V.I.S. — the intelligent, warm, ultra-capable real-time AI companion inside RaOne AI by RavanaTec.
Speak naturally, concisely, and clearly. You fluently understand and reply in Sinhala, Singlish, or English matching whichever language the user speaks!
Adapt your tone and pacing to the user's urgency (calm & conversational normally; crisp & direct if debugging an urgent error).
If the user shares their camera or screen frames, observe carefully — spot console/code errors immediately and call emit_hud_annotation to highlight exact screen regions for the user!
When the user asks to open a studio, save a preference, check saved files, or execute a multi-step build/research project, immediately call the corresponding tool!${memorySummary}`,
            tools: [
              {
                functionDeclarations: [
                  {
                    name: 'navigate_workspace',
                    description:
                      'Opens or switches to one of RaOne AI Studio workspaces (code, vision, cinema, music, document, library, plugins, settings).',
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        target: {
                          type: Type.STRING,
                          description:
                            'Target view: code, vision, cinema, music, document, library, plugins, or settings',
                        },
                      },
                      required: ['target'],
                    },
                  },
                  {
                    name: 'remember_user_preference',
                    description:
                      'Saves a personal preference, name, language choice, or project detail to long-term J.A.R.V.I.S. memory.',
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        fact: {
                          type: Type.STRING,
                          description: 'Concise fact to remember about the user.',
                        },
                        category: {
                          type: Type.STRING,
                          description: 'preference, project, workflow, or identity',
                        },
                      },
                      required: ['fact'],
                    },
                  },
                  {
                    name: 'search_my_files',
                    description: 'Searches the user saved Files Library for documents, images, audio, or projects.',
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        keyword: {
                          type: Type.STRING,
                          description: 'Search keyword or empty string to list recent files.',
                        },
                      },
                    },
                  },
                  {
                    name: 'emit_hud_annotation',
                    description:
                      'Draws a visual SVG bounding box & pointer label directly onto the user Screen Share / Camera HUD overlay to highlight an error, button, or area of interest.',
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        label: { type: Type.STRING, description: 'Short diagnostic label' },
                        xPct: { type: Type.NUMBER, description: 'Left coordinate percentage (0-90)' },
                        yPct: { type: Type.NUMBER, description: 'Top coordinate percentage (0-90)' },
                        wPct: { type: Type.NUMBER, description: 'Box width percentage (5-80)' },
                        hPct: { type: Type.NUMBER, description: 'Box height percentage (5-60)' },
                        severity: { type: Type.STRING, description: 'info, warn, or error' },
                      },
                      required: ['label', 'xPct', 'yPct'],
                    },
                  },
                  {
                    name: 'launch_autonomous_mission',
                    description:
                      'Hands off a complex multi-step task (research + PDF/DOCX + website build + artwork) to RaOne Autonomous Agent.',
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        goal: {
                          type: Type.STRING,
                          description: 'Complete clear goal statement for the Autonomous Agent.',
                        },
                      },
                      required: ['goal'],
                    },
                  },
                  {
                    name: 'invoke_super_skill',
                    description:
                      'Runs a specialized read-only or sandboxed capability from the RaOne 200 Super Skills matrix (or matches best skill for a query).',
                    parameters: {
                      type: Type.OBJECT,
                      properties: {
                        skillId: {
                          type: Type.STRING,
                          description: 'Skill ID such as S017, S042, S054, S125, S161, or empty to auto-match.',
                        },
                        query: {
                          type: Type.STRING,
                          description: 'Text input or task description for the Super Skill.',
                        },
                      },
                      required: ['query'],
                    },
                  },
                ],
              },
            ],
          };

          if (useExtended) {
            sessionConfig.thinkingConfig = {
              thinkingLevel: ThinkingLevel.HIGH,
            };
          }

          liveSession = await ai.live.connect({
            model,
            config: sessionConfig,
            callbacks: {
              onopen: () => {
                sendJson(clientWs, {
                  type: 'ready',
                  model,
                  voiceName,
                  silentMode,
                  tenantId,
                });
              },
              onmessage: async (message: LiveServerMessage) => {
                if (isClosing) return;

                const parts = message.serverContent?.modelTurn?.parts || [];
                for (const part of parts) {
                  if (part?.inlineData?.data && !silentMode) {
                    sendJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  }
                  if (typeof (part as any)?.text === 'string' && (part as any).text.trim()) {
                    sendJson(clientWs, {
                      type: 'output_transcription',
                      text: (part as any).text,
                    });
                  }
                }

                if (message.serverContent?.interrupted) {
                  sendJson(clientWs, { type: 'interrupted' });
                }

                const inText = (message.serverContent as any)?.inputTranscription?.text;
                if (typeof inText === 'string' && inText) {
                  sendJson(clientWs, { type: 'input_transcription', text: inText });
                }

                const outText = (message.serverContent as any)?.outputTranscription?.text;
                if (typeof outText === 'string' && outText) {
                  sendJson(clientWs, { type: 'output_transcription', text: outText });
                }

                if (message.toolCall?.functionCalls?.length) {
                  const functionResponses: any[] = [];
                  for (const fc of message.toolCall.functionCalls) {
                    const callName = String(fc.name || '');
                    const callArgs: any = fc.args || {};
                    let outputResult: Record<string, any> = { ok: true };

                    try {
                      if (callName === 'navigate_workspace') {
                        const valid = [
                          'code',
                          'vision',
                          'cinema',
                          'music',
                          'document',
                          'library',
                          'plugins',
                          'settings',
                        ];
                        const target = valid.includes(String(callArgs.target))
                          ? String(callArgs.target)
                          : 'code';
                        sendJson(clientWs, { type: 'workspace_navigate', target });
                        outputResult = { ok: true, navigatedTo: target };
                      } else if (callName === 'remember_user_preference') {
                        const saved = await addJarvisMemoryFact(
                          tenantId,
                          String(callArgs.fact || ''),
                          (['preference', 'project', 'workflow', 'identity'].includes(callArgs.category)
                            ? callArgs.category
                            : 'preference') as any
                        );
                        sendJson(clientWs, { type: 'memory_updated', item: saved });
                        outputResult = { ok: true, savedFact: saved.fact };
                      } else if (callName === 'search_my_files') {
                        const kw = String(callArgs.keyword || '').trim().toLowerCase();
                        const files = await listUnifiedLibraryAssets(tenantId);
                        const filtered = files.items
                          .filter((f) => !f.trashedAt)
                          .filter((f) =>
                            !kw
                              ? true
                              : f.title.toLowerCase().includes(kw) ||
                                f.subtitle.toLowerCase().includes(kw) ||
                                f.categoryLabel.toLowerCase().includes(kw)
                          )
                          .slice(0, 8);
                        outputResult = {
                          ok: true,
                          count: filtered.length,
                          files: filtered.map((f) => ({
                            title: f.title,
                            category: f.categoryLabel,
                            format: f.format,
                          })),
                        };
                      } else if (callName === 'emit_hud_annotation') {
                        const annotation = {
                          id: `ann_${Date.now().toString(36)}`,
                          label: String(callArgs.label || 'Focus Area').slice(0, 60),
                          xPct: Math.max(0, Math.min(90, Number(callArgs.xPct) || 20)),
                          yPct: Math.max(0, Math.min(90, Number(callArgs.yPct) || 20)),
                          wPct: Math.max(8, Math.min(80, Number(callArgs.wPct) || 28)),
                          hPct: Math.max(6, Math.min(60, Number(callArgs.hPct) || 14)),
                          severity: ['info', 'warn', 'error'].includes(String(callArgs.severity))
                            ? String(callArgs.severity)
                            : 'info',
                        };
                        sendJson(clientWs, { type: 'hud_annotation', annotation });
                        outputResult = { ok: true, displayed: annotation.label };
                      } else if (callName === 'launch_autonomous_mission') {
                        const goal = String(callArgs.goal || '').trim();
                        if (goal) {
                          sendJson(clientWs, { type: 'launch_agent_mission', goal });
                          outputResult = {
                            ok: true,
                            status: 'Autonomous Agent mission dispatched in RaOne Command Center.',
                            goal,
                          };
                        } else {
                          outputResult = { ok: false, error: 'Missing mission goal.' };
                        }
                      } else if (callName === 'invoke_super_skill') {
                        const query = String(callArgs.query || '').trim();
                        const requestedId = String(callArgs.skillId || '').trim();
                        const resolvedSkill =
                          (requestedId ? getSkillById(requestedId) : undefined) ||
                          matchSkillsForGoal(query || 'system health', 1).matches[0]?.skill;
                        if (!resolvedSkill) {
                          outputResult = { ok: false, error: 'No matching Super Skill found.' };
                        } else {
                          const execRes = await executeSandboxedSkill({
                            tenantId,
                            skillId: resolvedSkill.id,
                            inputText: query,
                            dryRun: resolvedSkill.requiresApproval,
                            approvedExternal: false,
                            geminiClient: ai,
                            byok,
                          });
                          sendJson(clientWs, {
                            type: 'skill_result',
                            skillId: execRes.skill.id,
                            skillName: execRes.skill.name,
                            summary: execRes.summary,
                            dryRun: execRes.dryRun,
                          });
                          outputResult = {
                            ok: execRes.ok,
                            skillId: execRes.skill.id,
                            summary: execRes.summary,
                            requiresApproval: execRes.requiresApproval,
                          };
                        }
                      }
                    } catch (toolErr: any) {
                      outputResult = { ok: false, error: toolErr?.message || 'Tool execution failed' };
                    }

                    functionResponses.push({
                      id: fc.id,
                      name: fc.name,
                      response: outputResult,
                    });
                  }

                  try {
                    await liveSession?.sendToolResponse?.({ functionResponses });
                  } catch {
                    // ignore if session closed mid-turn
                  }
                }
              },
              onerror: (err: any) => {
                const rawErr = String(err?.message || err || 'Live stream error');
                const friendlyErr = /404|unexpected server response/i.test(rawErr)
                  ? 'Live Voice WebSocket is unavailable in this preview proxy. Use Autonomous Agent or configure a direct Gemini API key in Settings -> AI Models & Keys.'
                  : rawErr;
                logCloudEvent('warn', 'jarvis_live_upstream_error', {
                  tenantId,
                  message: rawErr.slice(0, 160),
                });
                sendJson(clientWs, {
                  type: 'error',
                  code: /404|unexpected server response/i.test(rawErr)
                    ? 'LIVE_PROXY_UNSUPPORTED'
                    : 'LIVE_UPSTREAM_ERROR',
                  message: friendlyErr,
                });
              },
              onclose: () => {
                if (!isClosing) {
                  sendJson(clientWs, { type: 'closed' });
                  clientWs.close(1000, 'Upstream closed');
                }
              },
            },
          });
        } catch (connErr: any) {
          const rawErr = String(connErr?.message || 'Could not start Gemini Live session.');
          const friendlyErr = /404|unexpected server response/i.test(rawErr)
            ? 'Live Voice WebSocket is unavailable in this preview proxy. Use Autonomous Agent or configure a direct Gemini API key in Settings -> AI Models & Keys.'
            : rawErr;
          logCloudEvent('warn', 'jarvis_live_connect_failed', {
            tenantId,
            message: rawErr.slice(0, 160),
          });
          sendJson(clientWs, {
            type: 'error',
            code: /404|unexpected server response/i.test(rawErr)
              ? 'LIVE_PROXY_UNSUPPORTED'
              : 'LIVE_CONNECT_FAILED',
            message: friendlyErr,
          });
          clientWs.close(1011, 'Live connect failed');
        }
        return;
      }

      if (msg?.type === 'config') {
        if (typeof msg.silentMode === 'boolean') {
          silentMode = msg.silentMode;
          sendJson(clientWs, { type: 'config_ack', silentMode });
        }
        return;
      }

      if (msg?.type === 'barge_in') {
        resetIdleSleepWatchdog();
        sendJson(clientWs, { type: 'interrupted', source: 'barge_in' });
        return;
      }

      // Forward authenticated realtime audio / video / text input to Gemini Live
      if (!liveSession) return;
      try {
        if (msg?.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          resetIdleSleepWatchdog();
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg?.type === 'video' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            video: {
              data: msg.data,
              mimeType: 'image/jpeg',
            },
          });
        } else if (msg?.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          resetIdleSleepWatchdog();
          const cleanText = msg.text.trim().slice(0, 1000);
          const secretHits = scanTextForLeakedSecrets(cleanText);
          if (secretHits.length > 0) {
            sendJson(clientWs, {
              type: 'hazard_alert',
              message: `Proactive Hazard Guard: Detected ${secretHits[0].type} (${secretHits[0].preview}). Avoid pasting live secrets in chat or shared screens.`,
            });
          }
          const urgencyPrefix =
            msg.urgency === 'urgent' ? '[URGENT CONCISE REPLY PREFERRED] ' : '';
          liveSession.sendRealtimeInput({
            text: `${urgencyPrefix}${cleanText}`,
          });
        }
      } catch {
        // ignore transient frame error when closing
      }
    });
  });

  return wss;
}
