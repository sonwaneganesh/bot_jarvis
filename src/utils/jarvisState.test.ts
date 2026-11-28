import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignTelemetrySegment,
  getCoreStatusBanner,
  resolveAssistantState,
  TELEMETRY_SEGMENT_COUNT,
} from './jarvisState';
import { ToolExecutionRecord } from '../types/jarvis';

const sampleCompletedTool: ToolExecutionRecord = {
  id: 't1',
  name: 'control_iot_device',
  args: { entity_id: 'light.living_room', action: 'turn_on' },
  status: 'COMPLETED',
  startedAt: 1000,
  completedAt: 1200,
  segmentIndex: 3,
};

const sampleRunningTool: ToolExecutionRecord = {
  ...sampleCompletedTool,
  id: 't2',
  status: 'RUNNING',
};

test('resolveAssistantState prioritizes active tool execution over speech/listening', () => {
  assert.equal(
    resolveAssistantState({ isSessionActive: false, isSpeaking: false, tools: [] }),
    'IDLE'
  );
  assert.equal(
    resolveAssistantState({ isSessionActive: true, isSpeaking: false, tools: [] }),
    'LISTENING'
  );
  assert.equal(
    resolveAssistantState({ isSessionActive: true, isSpeaking: true, tools: [] }),
    'SPEAKING'
  );
  assert.equal(
    resolveAssistantState({
      isSessionActive: true,
      isSpeaking: true,
      tools: [sampleCompletedTool, sampleRunningTool],
    }),
    'EXECUTING_TOOL'
  );
});

test('assignTelemetrySegment returns deterministic index within bounds', () => {
  const idxA = assignTelemetrySegment('call-abc-123');
  const idxB = assignTelemetrySegment('call-abc-123');
  assert.equal(idxA, idxB);
  assert.ok(idxA >= 0 && idxA < TELEMETRY_SEGMENT_COUNT);
});

test('getCoreStatusBanner includes standby wake phrase in IDLE', () => {
  assert.equal(getCoreStatusBanner('IDLE'), "STANDBY — SAY 'HEY JARVIS'");
  assert.ok(getCoreStatusBanner('EXECUTING_TOOL').includes('EXECUTING'));
});
