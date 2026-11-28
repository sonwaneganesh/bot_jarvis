export type AssistantState = 'IDLE' | 'LISTENING' | 'SPEAKING' | 'EXECUTING_TOOL';

export type VoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export type ToolName =
  | 'control_iot_device'
  | 'get_iot_sensor'
  | 'delegate_openclaw_agent';

export type ToolExecutionStatus = 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface ToolExecutionRecord {
  id: string;
  name: ToolName | string;
  args: Record<string, unknown>;
  status: ToolExecutionStatus;
  startedAt: number;
  completedAt?: number;
  result?: unknown;
  error?: string;
  segmentIndex: number;
}

export interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'jarvis' | 'system';
  text: string;
  timestamp: number;
  interim?: boolean;
}

export interface JarvisSettings {
  bridgeUrl: string;
  voiceName: VoiceName;
  wakeWordEnabled: boolean;
}

export interface BridgeHealth {
  status: 'checking' | 'online' | 'offline';
  latencyMs?: number;
  lastCheckedAt?: number;
  error?: string;
}

export interface ServerCapabilities {
  geminiConfigured: boolean;
  liveModel: string;
}
