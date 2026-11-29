import { useState, useRef, useCallback, useEffect } from 'react';
import { getActiveAuthToken } from '../utils/authFetch.ts';
import { getApiBaseUrl } from '../utils/api.ts';

export type JarvisVoiceName = 'Zephyr' | 'Fenrir' | 'Kore' | 'Puck' | 'Charon';

export interface JarvisLiveTranscriptEntry {
  id: string;
  role: 'user' | 'jarvis' | 'system';
  text: string;
  timestamp: string;
}

export interface HudAnnotation {
  id: string;
  label: string;
  box2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0..1000
  severity: 'info' | 'warning' | 'error';
}

export interface UseJarvisLiveOptions {
  onWorkspaceNavigate?: (target: string) => void;
  onLaunchMissionFromVoice?: (goal: string) => void;
  onMemoryUpdated?: () => void;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

function buildJarvisWebSocketUrl(): string {
  const base = getApiBaseUrl();
  if (base) {
    const parsed = new URL(base);
    const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${parsed.host}/api/jarvis/live`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/jarvis/live`;
}

export function useJarvisLive(options: UseJarvisLiveOptions = {}) {
  const [connectionState, setConnectionState] = useState<
    'idle' | 'connecting' | 'live' | 'fallback' | 'error'
  >('idle');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isScreenShareActive, setIsScreenShareActive] = useState(false);
  const [isJarvisSpeaking, setIsJarvisSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [transcriptEntries, setTranscriptEntries] = useState<JarvisLiveTranscriptEntry[]>([]);

  // Super Logics 01–10: Adaptive VAD, Diff-Frame Skip, Urgency Tone, Silent Whisper, HUD Annotations
  const [vadEnabled, setVadEnabled] = useState(true);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [staticFramesSkipped, setStaticFramesSkipped] = useState(0);
  const [detectedUrgency, setDetectedUrgency] = useState<'calm' | 'normal' | 'urgent'>('normal');
  const [silentMode, setSilentMode] = useState(false);
  const [hudAnnotations, setHudAnnotations] = useState<HudAnnotation[]>([]);
  const [hazardAlert, setHazardAlert] = useState<string | null>(null);
  const [lastSkillResult, setLastSkillResult] = useState<{
    skillId: string;
    skillName: string;
    summary: string;
    dryRun?: boolean;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef<boolean>(false);
  const vadEnabledRef = useRef<boolean>(true);
  const noiseFloorRef = useRef<number>(0.012);
  const speechBurstFramesRef = useRef<number>(0);

  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const videoIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevGrayFrameRef = useRef<Uint8Array | null>(null);

  const navCbRef = useRef(options.onWorkspaceNavigate);
  const missionCbRef = useRef(options.onLaunchMissionFromVoice);
  const memoryCbRef = useRef(options.onMemoryUpdated);

  useEffect(() => {
    navCbRef.current = options.onWorkspaceNavigate;
    missionCbRef.current = options.onLaunchMissionFromVoice;
    memoryCbRef.current = options.onMemoryUpdated;
  }, [options.onWorkspaceNavigate, options.onLaunchMissionFromVoice, options.onMemoryUpdated]);

  const appendTranscript = useCallback(
    (role: JarvisLiveTranscriptEntry['role'], text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setTranscriptEntries((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && Date.now() - new Date(last.timestamp).getTime() < 4500) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: `${last.text} ${clean}`.replace(/\s+/g, ' ').trim(),
            timestamp: new Date().toISOString(),
          };
          return updated.slice(-40);
        }
        return [
          ...prev.slice(-39),
          {
            id: `jtr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            role,
            text: clean,
            timestamp: new Date().toISOString(),
          },
        ];
      });
    },
    []
  );

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore already-stopped audio source
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsJarvisSpeaking(false);
  }, []);

  const stopVideoCapture = useCallback(() => {
    if (videoIntervalRef.current) {
      clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }
    if (videoElementRef.current) {
      videoElementRef.current.srcObject = null;
    }
    prevGrayFrameRef.current = null;
    setIsCameraActive(false);
    setIsScreenShareActive(false);
    setHudAnnotations([]);
  }, []);

  const stopSession = useCallback(() => {
    stopVideoCapture();
    stopPlaybackQueue();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, 'User ended session');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setAudioLevel(0);
    setConnectionState('idle');
  }, [stopPlaybackQueue, stopVideoCapture]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const schedulePcmAudioPlayback = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Audio);
    if (!float32.length) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(new Float32Array(float32), 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setIsJarvisSpeaking(true);

    // Reflect real model playback intensity on HUD meter
    let peak = 0;
    for (let i = 0; i < float32.length; i += 24) {
      const abs = Math.abs(float32[i]);
      if (abs > peak) peak = abs;
    }
    setAudioLevel(Math.min(100, Math.round(peak * 140)));

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsJarvisSpeaking(false);
        setAudioLevel(0);
      }
    };

    source.start(startAt);
  }, []);

  const startSession = useCallback(
    async (opts?: { voiceName?: JarvisVoiceName; extendedThinking?: boolean; silentMode?: boolean }) => {
      stopSession();
      setLiveError(null);
      setStaticFramesSkipped(0);
      setHudAnnotations([]);
      setHazardAlert(null);
      setLastSkillResult(null);
      setSilentMode(Boolean(opts?.silentMode));
      setConnectionState('connecting');

      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = micStream;

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        const token = await getActiveAuthToken();
        const ws = new WebSocket(buildJarvisWebSocketUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'auth',
              token: token || undefined,
              voiceName: opts?.voiceName || 'Zephyr',
              extendedThinking: Boolean(opts?.extendedThinking),
              silentMode: Boolean(opts?.silentMode),
            })
          );
        };

        ws.onmessage = (event) => {
          let msg: any;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            setConnectionState('live');
            appendTranscript(
              'system',
              `J.A.R.V.I.S. Live connected (${msg.model} · Voice: ${msg.voiceName}${msg.silentMode ? ' · Silent Whisper' : ''}). Speak naturally in Sinhala, Singlish, or English.`
            );

            // Start 16kHz PCM microphone capture pipeline with Adaptive Noise-Gate & VAD (Logic 01 & 02)
            const source = inputCtx.createMediaStreamSource(micStream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
              if (isMutedRef.current) return;
              const samples = e.inputBuffer.getChannelData(0);

              let sumSq = 0;
              for (let i = 0; i < samples.length; i += 8) {
                sumSq += samples[i] * samples[i];
              }
              const rms = Math.sqrt(sumSq / Math.max(1, samples.length / 8));
              if (activeSourcesRef.current.size === 0) {
                setAudioLevel(Math.min(100, Math.round(rms * 320)));
              }

              // Adaptive noise floor calibration when idle
              if (rms < noiseFloorRef.current * 1.3) {
                noiseFloorRef.current = noiseFloorRef.current * 0.92 + Math.max(0.006, rms) * 0.08;
              }
              const gateThreshold = Math.max(0.014, noiseFloorRef.current * 1.9);
              const isVoiceActive = rms >= gateThreshold;
              setVadSpeaking(isVoiceActive);

              if (isVoiceActive) {
                speechBurstFramesRef.current = Math.min(20, speechBurstFramesRef.current + 1);
              } else {
                speechBurstFramesRef.current = Math.max(0, speechBurstFramesRef.current - 1);
              }

              if (speechBurstFramesRef.current >= 8 || rms > 0.16) {
                setDetectedUrgency('urgent');
              } else if (speechBurstFramesRef.current <= 1) {
                setDetectedUrgency('calm');
              } else {
                setDetectedUrgency('normal');
              }

              // Skip pure ambient silence when VAD is enabled to save up to 60% bandwidth/tokens
              if (vadEnabledRef.current && !isVoiceActive && speechBurstFramesRef.current === 0) {
                return;
              }

              const b64 = float32ToPcm16Base64(samples);
              wsRef.current.send(JSON.stringify({ type: 'audio', data: b64 }));
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          } else if (msg.type === 'audio' && typeof msg.data === 'string') {
            schedulePcmAudioPlayback(msg.data);
          } else if (msg.type === 'interrupted') {
            stopPlaybackQueue();
          } else if (msg.type === 'input_transcription' && msg.text) {
            appendTranscript('user', msg.text);
          } else if (msg.type === 'output_transcription' && msg.text) {
            appendTranscript('jarvis', msg.text);
          } else if (msg.type === 'hud_annotation' && msg.annotation) {
            const ann = msg.annotation as HudAnnotation;
            setHudAnnotations((prev) => [...prev.slice(-4), ann]);
          } else if (msg.type === 'hazard_alert' && msg.message) {
            setHazardAlert(String(msg.message));
            appendTranscript('system', String(msg.message));
          } else if (msg.type === 'skill_result' && msg.skillId) {
            setLastSkillResult({
              skillId: String(msg.skillId),
              skillName: String(msg.skillName || msg.skillId),
              summary: String(msg.summary || ''),
              dryRun: Boolean(msg.dryRun),
            });
            appendTranscript('system', `[Skill ${msg.skillId}] ${msg.summary}`);
          } else if (msg.type === 'status' && msg.state === 'idle_sleep') {
            appendTranscript(
              'system',
              msg.message || 'Auto-Idle Sleep activated after 60s silence ($0 Blaze protection).'
            );
            setConnectionState('idle');
          } else if (msg.type === 'workspace_navigate' && msg.target) {
            navCbRef.current?.(msg.target);
          } else if (msg.type === 'launch_agent_mission' && msg.goal) {
            missionCbRef.current?.(msg.goal);
          } else if (msg.type === 'memory_updated') {
            memoryCbRef.current?.();
          } else if (msg.type === 'error') {
            const message = msg.message || 'Live connection error.';
            setLiveError(message);
            if (msg.code === 'GEMINI_KEY_MISSING' || msg.code === 'LIVE_CONNECT_FAILED') {
              setConnectionState('fallback');
            } else {
              setConnectionState('error');
            }
          }
        };

        ws.onerror = () => {
          setLiveError('Live WebSocket connection interrupted. You can use Autonomous Agent & Hybrid Voice right away.');
          setConnectionState('fallback');
        };

        ws.onclose = () => {
          setConnectionState((prev) => (prev === 'error' || prev === 'fallback' ? prev : 'idle'));
        };
      } catch (err: any) {
        setLiveError(err?.message || 'Microphone permission denied or unavailable.');
        setConnectionState('error');
      }
    },
    [appendTranscript, schedulePcmAudioPlayback, stopPlaybackQueue, stopSession]
  );

  const toggleMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      return next;
    });
  }, []);

  const toggleVad = useCallback(() => {
    setVadEnabled((prev) => {
      const next = !prev;
      vadEnabledRef.current = next;
      return next;
    });
  }, []);

  const toggleSilentMode = useCallback(() => {
    setSilentMode((prev) => {
      const next = !prev;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'config', silentMode: next }));
      }
      return next;
    });
  }, []);

  const clearAnnotations = useCallback(() => {
    setHudAnnotations([]);
  }, []);

  const clearHazardAlert = useCallback(() => {
    setHazardAlert(null);
  }, []);

  const triggerBargeIn = useCallback(() => {
    stopPlaybackQueue();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'barge_in' }));
    }
  }, [stopPlaybackQueue]);

  const sendTextNudge = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'text', text: clean, urgency: detectedUrgency })
        );
        appendTranscript('user', clean);
      }
    },
    [appendTranscript, detectedUrgency]
  );

  const startVisionStream = useCallback(
    async (mode: 'camera' | 'screen', previewEl?: HTMLVideoElement | null) => {
      stopVideoCapture();
      try {
        const stream =
          mode === 'camera'
            ? await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } })
            : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 2 } });

        videoStreamRef.current = stream;
        if (previewEl) {
          videoElementRef.current = previewEl;
          previewEl.srcObject = stream;
          previewEl.play().catch(() => {});
        } else {
          const hiddenVideo = document.createElement('video');
          hiddenVideo.muted = true;
          hiddenVideo.playsInline = true;
          hiddenVideo.srcObject = stream;
          await hiddenVideo.play().catch(() => {});
          videoElementRef.current = hiddenVideo;
        }

        if (!canvasRef.current) {
          canvasRef.current = document.createElement('canvas');
        }
        if (!diffCanvasRef.current) {
          diffCanvasRef.current = document.createElement('canvas');
          diffCanvasRef.current.width = 32;
          diffCanvasRef.current.height = 18;
        }
        prevGrayFrameRef.current = null;

        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          stopVideoCapture();
        });

        setIsCameraActive(mode === 'camera');
        setIsScreenShareActive(mode === 'screen');

        // Strictly <= 1 FPS JPEG streaming + Logic 03 Smart Static Diff-Frame Skip
        videoIntervalRef.current = setInterval(() => {
          const v = videoElementRef.current;
          const canvas = canvasRef.current;
          const diffCanvas = diffCanvasRef.current;
          const ws = wsRef.current;
          if (!v || !canvas || !ws || ws.readyState !== WebSocket.OPEN) return;
          if (!v.videoWidth || !v.videoHeight) return;

          if (diffCanvas) {
            const dctx = diffCanvas.getContext('2d', { willReadFrequently: true });
            if (dctx) {
              dctx.drawImage(v, 0, 0, 32, 18);
              const imgData = dctx.getImageData(0, 0, 32, 18).data;
              const gray = new Uint8Array(32 * 18);
              for (let i = 0, p = 0; i < imgData.length; i += 4, p++) {
                gray[p] = (imgData[i] * 30 + imgData[i + 1] * 59 + imgData[i + 2] * 11) / 100;
              }
              if (prevGrayFrameRef.current) {
                let deltaSum = 0;
                for (let p = 0; p < gray.length; p++) {
                  deltaSum += Math.abs(gray[p] - prevGrayFrameRef.current[p]);
                }
                const meanAbsDelta = deltaSum / gray.length;
                if (meanAbsDelta < 2.2) {
                  setStaticFramesSkipped((c) => c + 1);
                  return;
                }
              }
              prevGrayFrameRef.current = gray;
            }
          }

          const targetW = Math.min(640, v.videoWidth);
          const targetH = Math.round((targetW * v.videoHeight) / v.videoWidth);
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx2d = canvas.getContext('2d');
          if (!ctx2d) return;
          ctx2d.drawImage(v, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          const b64 = dataUrl.split(',')[1];
          if (b64) {
            ws.send(JSON.stringify({ type: 'video', data: b64 }));
          }
        }, 1000);
      } catch (err: any) {
        setLiveError(err?.message || `Unable to start ${mode} sharing.`);
      }
    },
    [stopVideoCapture]
  );

  return {
    connectionState,
    isMicMuted,
    isCameraActive,
    isScreenShareActive,
    isJarvisSpeaking,
    audioLevel,
    liveError,
    transcriptEntries,
    vadEnabled,
    vadSpeaking,
    staticFramesSkipped,
    detectedUrgency,
    silentMode,
    hudAnnotations,
    hazardAlert,
    lastSkillResult,
    startSession,
    stopSession,
    toggleMute,
    toggleVad,
    toggleSilentMode,
    clearAnnotations,
    clearHazardAlert,
    triggerBargeIn,
    sendTextNudge,
    startVisionStream,
    stopVideoCapture,
  };
}
