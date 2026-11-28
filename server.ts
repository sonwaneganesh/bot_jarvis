import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  Behavior,
  FunctionDeclaration,
  FunctionResponseScheduling,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const LIVE_MODEL = 'models/gemini-2.5-flash-native-audio-preview-09-2025';

const VALID_VOICES = new Set(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir']);

function isGeminiKeyConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() !== '' && key !== 'MY_GEMINI_API_KEY');
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const controlIotDeviceDecl: FunctionDeclaration = {
  name: 'control_iot_device',
  description:
    'Controls a smart-home IoT device via the local Raspberry Pi Home Assistant bridge. Runs asynchronously without blocking speech.',
  behavior: Behavior.NON_BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      entity_id: {
        type: Type.STRING,
        description:
          'Home Assistant entity identifier, e.g. light.living_room, climate.study, switch.coffee_maker.',
      },
      action: {
        type: Type.STRING,
        description: 'Action to execute: turn_on, turn_off, or set_value.',
      },
      value: {
        type: Type.STRING,
        description:
          'Optional value when action is set_value (e.g. brightness percentage, temperature, or mode).',
      },
    },
    required: ['entity_id', 'action'],
  },
};

const getIotSensorDecl: FunctionDeclaration = {
  name: 'get_iot_sensor',
  description:
    'Queries the current state or telemetry reading of an IoT sensor from the local Raspberry Pi bridge.',
  behavior: Behavior.NON_BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      entity_id: {
        type: Type.STRING,
        description:
          'Sensor entity identifier, e.g. sensor.room_temperature, sensor.energy_draw, binary_sensor.front_door.',
      },
    },
    required: ['entity_id'],
  },
};

const delegateOpenclawAgentDecl: FunctionDeclaration = {
  name: 'delegate_openclaw_agent',
  description:
    'Dispatches an asynchronous background job to a specialized OpenClaw agent on the local cluster and notifies the user upon completion.',
  behavior: Behavior.NON_BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      agent_role: {
        type: Type.STRING,
        description:
          'Specialist agent role: coder, researcher, sysadmin, or automation.',
      },
      task: {
        type: Type.STRING,
        description: 'Clear description of the task for the agent to perform.',
      },
    },
    required: ['agent_role', 'task'],
  },
};

const JARVIS_SYSTEM_INSTRUCTION = `You are J.A.R.V.I.S., a sleek, composed, witty, and highly efficient smart-home AI assistant running on the user's Raspberry Pi display.
Speak concisely and naturally, with subtle dry British wit and calm confidence.
Address the user naturally (occasionally "sir" or "ma'am" is fine, never overly stiff or verbose).
When executing IoT commands or delegating tasks to OpenClaw agents, acknowledge the background dispatch in a single crisp sentence and do not stall the conversation.
When an asynchronous tool response arrives later, summarize the outcome clearly and briefly when idle.`;

// Simulated local Pi state for optional /api/demo-bridge/tools testing
const demoDeviceStates = new Map<string, { state: string; value?: string; unit?: string }>([
  ['light.living_room', { state: 'on', value: '72%' }],
  ['light.workshop', { state: 'off', value: '0%' }],
  ['climate.study', { state: 'heat', value: '21.5', unit: '°C' }],
  ['sensor.room_temperature', { state: '22.4', unit: '°C' }],
  ['sensor.pi_cpu_temp', { state: '46.2', unit: '°C' }],
  ['sensor.energy_draw', { state: '318', unit: 'W' }],
]);

interface DemoAgentJob {
  job_id: string;
  agent_role: string;
  task: string;
  status: 'running' | 'completed';
  createdAt: number;
  summary?: string;
}

const demoOpenClawJobs = new Map<string, DemoAgentJob>();

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/status', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiKeyConfigured(),
      liveModel: LIVE_MODEL,
    });
  });

  // Built-in optional Demo Bridge (mirrors the Raspberry Pi bridge contract)
  app.get('/api/demo-bridge/tools/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: 'built-in-demo',
      device_count: demoDeviceStates.size,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/demo-bridge/tools/iot', (req, res) => {
    const { entity_id, action, value } = req.body ?? {};
    if (!entity_id || !action) {
      res.status(400).json({ error: 'entity_id and action are required' });
      return;
    }

    const nextState =
      action === 'turn_on'
        ? 'on'
        : action === 'turn_off'
        ? 'off'
        : String(value ?? 'updated');

    const prev: { state?: string; value?: string; unit?: string } =
      demoDeviceStates.get(String(entity_id)) ?? {};
    const record = {
      ...prev,
      state: nextState,
      value: value !== undefined ? String(value) : prev.value,
    };
    demoDeviceStates.set(String(entity_id), record);

    res.json({
      ok: true,
      entity_id,
      action,
      ...record,
      updated_at: new Date().toISOString(),
    });
  });

  app.get('/api/demo-bridge/tools/iot/state', (req, res) => {
    const entityId = String(req.query.entity_id ?? '').trim();
    if (!entityId) {
      res.status(400).json({ error: 'entity_id query parameter is required' });
      return;
    }
    const existing = demoDeviceStates.get(entityId) ?? {
      state: 'nominal',
      value: '21.8',
      unit: entityId.includes('temp') ? '°C' : undefined,
    };
    res.json({
      ok: true,
      entity_id: entityId,
      ...existing,
      sampled_at: new Date().toISOString(),
    });
  });

  app.post('/api/demo-bridge/tools/openclaw', (req, res) => {
    const { agent_role = 'automation', task = '' } = req.body ?? {};
    if (!String(task).trim()) {
      res.status(400).json({ error: 'task is required' });
      return;
    }

    const jobId = `oc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const job: DemoAgentJob = {
      job_id: jobId,
      agent_role: String(agent_role),
      task: String(task),
      status: 'running',
      createdAt: Date.now(),
    };
    demoOpenClawJobs.set(jobId, job);

    setTimeout(() => {
      const current = demoOpenClawJobs.get(jobId);
      if (current) {
        current.status = 'completed';
        current.summary = `[${current.agent_role}] Completed: ${current.task}`;
      }
    }, 2200);

    res.status(202).json(job);
  });

  app.get('/api/demo-bridge/tools/openclaw/:jobId', (req, res) => {
    const job = demoOpenClawJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    res.json(job);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url ?? '';
    if (!reqUrl.startsWith('/ws/live')) {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage) => {
    const parsedUrl = new URL(req.url ?? '/ws/live', `http://${req.headers.host ?? 'localhost'}`);
    const requestedVoice = parsedUrl.searchParams.get('voice') ?? 'Zephyr';
    const voiceName = VALID_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';

    if (!isGeminiKeyConfigured()) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          error:
            'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        })
      );
      clientWs.close(1008, 'Missing API key');
      return;
    }

    let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let closed = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      liveSession = await ai.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
          tools: [
            {
              functionDeclarations: [
                controlIotDeviceDecl,
                getIotSensorDecl,
                delegateOpenclawAgentDecl,
              ],
            },
          ],
        },
        callbacks: {
          onopen: () => {
            // Wait for setupComplete before notifying client session_ready
          },
          onmessage: (message: LiveServerMessage) => {
            if (message.setupComplete) {
              safeSend({ type: 'session_ready', model: LIVE_MODEL, voiceName });
            }

            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              safeSend({
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              safeSend({
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }

            if (content?.turnComplete) {
              safeSend({ type: 'turn_complete' });
            }

            for (const call of message.toolCall?.functionCalls ?? []) {
              safeSend({
                type: 'tool_call',
                call: {
                  id: call.id ?? `tool-${Date.now()}`,
                  name: call.name ?? 'unknown_tool',
                  args: (call.args ?? {}) as Record<string, unknown>,
                },
              });
            }
          },
          onerror: (err: unknown) => {
            safeSend({
              type: 'error',
              error:
                err instanceof Error ? err.message : 'Gemini Live upstream error',
            });
          },
          onclose: (ev?: { code?: number; reason?: string }) => {
            if (!closed) {
              if (ev?.reason) {
                safeSend({ type: 'error', error: `Gemini Live closed: ${ev.reason}` });
              }
              safeSend({ type: 'session_closed' });
            }
          },
        },
      });
    } catch (err) {
      safeSend({
        type: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Failed to initialize Gemini Live session',
      });
      clientWs.close(1011, 'Gemini Live init failed');
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          id?: string;
          name?: string;
          response?: Record<string, unknown>;
        };

        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'tool_response' && msg.id && msg.name) {
          liveSession.sendToolResponse({
            functionResponses: [
              {
                id: msg.id,
                name: msg.name,
                response: msg.response ?? { ok: true },
                scheduling: FunctionResponseScheduling.WHEN_IDLE,
              },
            ],
          });
        }
      } catch (err) {
        console.error('Invalid client WebSocket frame:', err);
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`J.A.R.V.I.S. server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start J.A.R.V.I.S. server:', err);
  process.exit(1);
});
