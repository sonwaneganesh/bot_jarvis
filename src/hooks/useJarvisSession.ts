import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AssistantState,
  BridgeHealth,
  JarvisSettings,
  ServerCapabilities,
  ToolExecutionRecord,
  TranscriptEntry,
} from '../types/jarvis';
import {
  base64ToInt16Pcm,
  downsampleFloat32,
  float32ToInt16Pcm,
  int16PcmToBase64,
  int16PcmToFloat32,
} from '../utils/audioPcm';
import {
  assignTelemetrySegment,
  resolveAssistantState,
} from '../utils/jarvisState';
import { detectWakeWord } from '../utils/wakeWord';
import { playActivationChime, playSleepChime } from '../services/chime';
import {
  checkBridgeHealth,
  executeBridgeTool,
  ToolCallPayload,
} from '../services/toolBridge';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function useJarvisSession(settings: JarvisSettings) {
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isWakeListening, setIsWakeListening] = useState(false);
  const [wakeSupported] = useState(() => getSpeechRecognitionCtor() !== null);
  const [micAvailable, setMicAvailable] = useState<boolean | null>(null);
  const [tools, setTools] = useState<ToolExecutionRecord[]>([]);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([
    {
      id: 'init-1',
      speaker: 'system',
      text: "Audio core initialized. Say 'Hey Jarvis' or select Wake to open the Gemini Live channel.",
      timestamp: Date.now(),
    },
  ]);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth>({
    status: 'checking',
  });
  const [serverCapabilities, setServerCapabilities] = useState<ServerCapabilities>({
    geminiConfigured: true,
    liveModel: 'gemini-3.8-live',
  });

  // Mutable refs for 60fps canvas & audio callbacks (prevents stale closures)
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isSessionActiveRef = useRef(false);
  const settingsRef = useRef(settings);
  const speakingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    isSessionActiveRef.current = isSessionActive;
  }, [isSessionActive]);

  const activeTurnSpeakerRef = useRef<'user' | 'jarvis' | null>(null);

  const appendTranscript = useCallback(
    (speaker: TranscriptEntry['speaker'], text: string, interim = false) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setTranscripts((prev) => {
        const last = prev[prev.length - 1];
        // Deduplicate identical consecutive transcript from same speaker
        if (last && last.speaker === speaker && last.text === cleaned) {
          return prev;
        }
        // Merge streaming chunks within the active voice turn
        if (
          last &&
          last.speaker === speaker &&
          speaker !== 'system' &&
          (last.interim || activeTurnSpeakerRef.current === speaker)
        ) {
          const mergedText = cleaned.startsWith(last.text)
            ? cleaned
            : last.text.endsWith(cleaned)
            ? last.text
            : `${last.text} ${cleaned}`.replace(/\s+/g, ' ').trim();
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: mergedText,
            interim,
            timestamp: Date.now(),
          };
          return updated.slice(-40);
        }
        if (speaker !== 'system') {
          activeTurnSpeakerRef.current = speaker;
        }
        return [
          ...prev.slice(-39),
          {
            id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            speaker,
            text: cleaned,
            timestamp: Date.now(),
            interim,
          },
        ];
      });
    },
    []
  );

  // Probe server capabilities once on mount
  useEffect(() => {
    fetch('/api/status')
      .then((res) => res.json())
      .then((data: ServerCapabilities) => {
        setServerCapabilities(data);
      })
      .catch(() => {});
  }, []);

  // Poll Local Pi Bridge health periodically and whenever bridgeUrl changes
  const refreshBridgeHealth = useCallback(async () => {
    setBridgeHealth((prev) => ({ ...prev, status: 'checking' }));
    const health = await checkBridgeHealth(settings.bridgeUrl);
    setBridgeHealth(health);
  }, [settings.bridgeUrl]);

  useEffect(() => {
    void refreshBridgeHealth();
  }, [refreshBridgeHealth]);

  useEffect(() => {
    if (bridgeHealth.status !== 'online' && !settings.bridgeUrl.startsWith('/')) {
      return;
    }
    const interval = window.setInterval(() => {
      void refreshBridgeHealth();
    }, 15000);
    return () => window.clearInterval(interval);
  }, [bridgeHealth.status, refreshBridgeHealth, settings.bridgeUrl]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setIsSpeaking(false);
  }, []);

  const playPcm24Chunk = useCallback((base64Data: string) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!outputCtxRef.current) {
      const ctx = new AudioCtx({ sampleRate: 24000 });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(ctx.destination);
      outputCtxRef.current = ctx;
      outputAnalyserRef.current = analyser;
    }

    const ctx = outputCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const pcm16 = base64ToInt16Pcm(base64Data);
    if (pcm16.length === 0) return;

    const float32 = int16PcmToFloat32(pcm16);
    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outputAnalyserRef.current ?? ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.01, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setIsSpeaking(true);

    if (speakingTimerRef.current !== null) {
      window.clearTimeout(speakingTimerRef.current);
    }

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        speakingTimerRef.current = window.setTimeout(() => {
          if (activeSourcesRef.current.size === 0) {
            setIsSpeaking(false);
          }
        }, 120);
      }
    };
  }, []);

  const runToolCall = useCallback(
    async (call: ToolCallPayload) => {
      const segmentIndex = assignTelemetrySegment(call.id);
      const startedAt = Date.now();

      setTools((prev) => [
        {
          id: call.id,
          name: call.name,
          args: call.args,
          status: 'RUNNING',
          startedAt,
          segmentIndex,
        },
        ...prev.slice(0, 24),
      ]);

      try {
        const result = await executeBridgeTool(settingsRef.current.bridgeUrl, call);
        setTools((prev) =>
          prev.map((item) =>
            item.id === call.id
              ? {
                  ...item,
                  status: 'COMPLETED',
                  completedAt: Date.now(),
                  result,
                }
              : item
          )
        );

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'tool_response',
              id: call.id,
              name: call.name,
              response: { status: 'completed', data: result },
            })
          );
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Tool execution failed';
        setTools((prev) =>
          prev.map((item) =>
            item.id === call.id
              ? {
                  ...item,
                  status: 'FAILED',
                  completedAt: Date.now(),
                  error: errorMsg,
                }
              : item
          )
        );

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'tool_response',
              id: call.id,
              name: call.name,
              response: { status: 'failed', error: errorMsg },
            })
          );
        }
      }
    },
    []
  );

  const stopWakeRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // ignore if already stopped
      }
      recognitionRef.current = null;
    }
    setIsWakeListening(false);
  }, []);

  const stopLiveSession = useCallback(
    (playCue = true) => {
      if (playCue && isSessionActiveRef.current) {
        playSleepChime();
      }

      isSessionActiveRef.current = false;
      setIsSessionActive(false);
      stopPlaybackQueue();

      if (processorRef.current) {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
        processorRef.current = null;
      }

      if (micStreamRef.current) {
        for (const track of micStreamRef.current.getTracks()) {
          track.stop();
        }
        micStreamRef.current = null;
      }

      if (inputCtxRef.current) {
        void inputCtxRef.current.close().catch(() => {});
        inputCtxRef.current = null;
      }
      inputAnalyserRef.current = null;

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    },
    [stopPlaybackQueue]
  );

  const startLiveSession = useCallback(
    async (triggerSource: 'wake_word' | 'manual' = 'manual') => {
      if (isSessionActiveRef.current) return;

      // Release wake-word mic lock first
      stopWakeRecognition();
      playActivationChime();

      isSessionActiveRef.current = true;
      setIsSessionActive(true);
      appendTranscript(
        'system',
        triggerSource === 'wake_word'
          ? 'Wake word "Hey Jarvis" detected. Opening Gemini Live voice channel...'
          : 'Voice channel activated.'
      );

      // Connect WebSocket to server Gemini Live bridge immediately
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/live?voice=${encodeURIComponent(
        settingsRef.current.voiceName
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            error?: string;
            call?: ToolCallPayload;
          };

          if (msg.type === 'session_ready') {
            appendTranscript('system', 'Gemini Live session synchronized.');
          } else if (msg.type === 'audio' && msg.data) {
            playPcm24Chunk(msg.data);
          } else if (msg.type === 'input_transcript' && msg.text) {
            appendTranscript('user', msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            appendTranscript('jarvis', msg.text);
          } else if (msg.type === 'turn_complete') {
            activeTurnSpeakerRef.current = null;
          } else if (msg.type === 'interrupted') {
            activeTurnSpeakerRef.current = null;
            stopPlaybackQueue();
          } else if (msg.type === 'tool_call' && msg.call) {
            void runToolCall(msg.call);
          } else if (msg.type === 'error' && msg.error) {
            appendTranscript('system', msg.error);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (isSessionActiveRef.current) {
          stopLiveSession(false);
        }
      };

      // Allow Web Speech API to release the hardware mic cleanly before getUserMedia
      if (triggerSource === 'wake_word') {
        await new Promise((r) => setTimeout(r, 150));
      }
      if (!isSessionActiveRef.current) return;

      // Initialize microphone audio capture (16kHz PCM)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (!isSessionActiveRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        setMicAvailable(true);
        micStreamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        inputCtxRef.current = inputCtx;

        const source = inputCtx.createMediaStreamSource(stream);
        const analyser = inputCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        inputAnalyserRef.current = analyser;

        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Route mic -> analyser -> processor -> silent gain -> destination
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        source.connect(analyser);
        analyser.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          const currentWs = wsRef.current;
          if (!currentWs || currentWs.readyState !== WebSocket.OPEN) return;

          const raw = event.inputBuffer.getChannelData(0);
          const downsampled = downsampleFloat32(
            raw,
            inputCtx.sampleRate,
            16000
          );
          const pcm16 = float32ToInt16Pcm(downsampled);
          const base64 = int16PcmToBase64(pcm16);
          currentWs.send(JSON.stringify({ type: 'audio', data: base64 }));
        };
      } catch {
        setMicAvailable(false);
        appendTranscript(
          'system',
          'Microphone unavailable in this browser context. Text prompts and tool simulations remain active.'
        );
      }
    },
    [
      appendTranscript,
      playPcm24Chunk,
      runToolCall,
      stopLiveSession,
      stopPlaybackQueue,
      stopWakeRecognition,
    ]
  );

  // Idle wake-word listener loop ("Hey Jarvis")
  useEffect(() => {
    if (isSessionActive || !settings.wakeWordEnabled) {
      stopWakeRecognition();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let cancelled = false;
    let restartTimer: number | null = null;

    const launchRecognition = () => {
      if (cancelled || isSessionActiveRef.current) return;
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const phrase = event.results[i][0]?.transcript ?? '';
          if (detectWakeWord(phrase)) {
            cancelled = true;
            void startLiveSession('wake_word');
            return;
          }
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setIsWakeListening(false);
          cancelled = true;
        }
      };

      rec.onend = () => {
        setIsWakeListening(false);
        if (!cancelled && !isSessionActiveRef.current && settingsRef.current.wakeWordEnabled) {
          restartTimer = window.setTimeout(launchRecognition, 600);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        setIsWakeListening(true);
      } catch {
        setIsWakeListening(false);
      }
    };

    launchRecognition();

    return () => {
      cancelled = true;
      if (restartTimer !== null) window.clearTimeout(restartTimer);
      stopWakeRecognition();
    };
  }, [isSessionActive, settings.wakeWordEnabled, startLiveSession, stopWakeRecognition]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopLiveSession(false);
      stopWakeRecognition();
      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopLiveSession, stopWakeRecognition]);

  const toggleWakeSleep = useCallback(() => {
    if (isSessionActiveRef.current) {
      stopLiveSession(true);
      appendTranscript('system', 'Returned to standby mode.');
    } else {
      void startLiveSession('manual');
    }
  }, [appendTranscript, startLiveSession, stopLiveSession]);

  const sendTextCommand = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      appendTranscript('user', cleaned);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'text', text: cleaned }));
      } else {
        appendTranscript(
          'system',
          'Live WebSocket is not connected yet. Activate Wake mode to stream to Gemini Live.'
        );
      }
    },
    [appendTranscript]
  );

  const simulateToolCall = useCallback(
    async (preset: 'iot' | 'sensor' | 'openclaw') => {
      const id = `sim-${Date.now().toString(36)}`;
      let call: ToolCallPayload;

      if (preset === 'iot') {
        call = {
          id,
          name: 'control_iot_device',
          args: {
            entity_id: 'light.living_room',
            action: 'set_value',
            value: '65%',
          },
        };
        appendTranscript(
          'jarvis',
          'Adjusting living room illumination to 65 percent now.'
        );
      } else if (preset === 'sensor') {
        call = {
          id,
          name: 'get_iot_sensor',
          args: {
            entity_id: 'sensor.room_temperature',
          },
        };
        appendTranscript(
          'jarvis',
          'Polling ambient temperature telemetry from the local bridge.'
        );
      } else {
        call = {
          id,
          name: 'delegate_openclaw_agent',
          args: {
            agent_role: 'sysadmin',
            task: 'Inspect Raspberry Pi thermal load and active container health',
          },
        };
        appendTranscript(
          'jarvis',
          'Dispatching the sysadmin OpenClaw agent in the background. I shall report back once complete.'
        );
      }

      await runToolCall(call);
    },
    [appendTranscript, runToolCall]
  );

  const clearTools = useCallback(() => {
    setTools([]);
  }, []);

  const simulateWakeTrigger = useCallback(() => {
    if (isSessionActiveRef.current) {
      appendTranscript('user', 'Hey Jarvis');
      playActivationChime();
      return;
    }
    appendTranscript('user', 'Hey Jarvis');
    void startLiveSession('wake_word');
  }, [appendTranscript, startLiveSession]);

  const assistantState: AssistantState = resolveAssistantState({
    isSessionActive,
    isSpeaking,
    tools,
  });

  return {
    assistantState,
    isSessionActive,
    isSpeaking,
    isWakeListening,
    wakeSupported,
    micAvailable,
    tools,
    transcripts,
    bridgeHealth,
    serverCapabilities,
    inputAnalyserRef,
    outputAnalyserRef,
    toggleWakeSleep,
    sendTextCommand,
    simulateToolCall,
    simulateWakeTrigger,
    clearTools,
    refreshBridgeHealth,
    appendTranscript,
  };
}
