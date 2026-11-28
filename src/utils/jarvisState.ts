import { AssistantState, ToolExecutionRecord } from '../types/jarvis';

export const TELEMETRY_SEGMENT_COUNT = 48;

/**
 * Resolves the authoritative HUD & visualizer state from live session, speech, and tool activity.
 */
export function resolveAssistantState(params: {
  isSessionActive: boolean;
  isSpeaking: boolean;
  tools: ToolExecutionRecord[];
}): AssistantState {
  const hasRunningTool = params.tools.some((t) => t.status === 'RUNNING');
  if (hasRunningTool) return 'EXECUTING_TOOL';
  if (!params.isSessionActive) return 'IDLE';
  if (params.isSpeaking) return 'SPEAKING';
  return 'LISTENING';
}

/**
 * Maps a tool call ID deterministically to a segment index on the middle telemetry ring.
 */
export function assignTelemetrySegment(
  toolId: string,
  segmentCount: number = TELEMETRY_SEGMENT_COUNT
): number {
  let hash = 0;
  for (let i = 0; i < toolId.length; i++) {
    hash = (hash * 31 + toolId.charCodeAt(i)) >>> 0;
  }
  return hash % Math.max(1, segmentCount);
}

/**
 * Returns the canonical status banner label shown beneath the geodesic core.
 */
export function getCoreStatusBanner(state: AssistantState): string {
  switch (state) {
    case 'IDLE':
      return "STANDBY — SAY 'HEY JARVIS'";
    case 'LISTENING':
      return 'LISTENING — VOICE CHANNEL OPEN';
    case 'SPEAKING':
      return 'SPEAKING — AUDIO RESPONSE ACTIVE';
    case 'EXECUTING_TOOL':
      return 'EXECUTING BACKGROUND TASK';
  }
}

/**
 * Formats a timestamp (ms) into HH:MM:SS local clock format for tabular telemetry.
 */
export function formatTelemetryTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
