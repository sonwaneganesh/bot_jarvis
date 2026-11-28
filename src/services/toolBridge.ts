import { BridgeHealth } from '../types/jarvis';

export interface ToolCallPayload {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

function trimBaseUrl(bridgeUrl: string): string {
  return bridgeUrl.trim().replace(/\/+$/, '');
}

/**
 * Probes the configured Local Pi Bridge health endpoint.
 */
export async function checkBridgeHealth(bridgeUrl: string): Promise<BridgeHealth> {
  const base = trimBaseUrl(bridgeUrl);
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);

  try {
    const res = await fetch(`${base}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - started);
    if (!res.ok) {
      return {
        status: 'offline',
        latencyMs,
        lastCheckedAt: Date.now(),
        error: `HTTP ${res.status}`,
      };
    }
    return {
      status: 'online',
      latencyMs,
      lastCheckedAt: Date.now(),
    };
  } catch (err) {
    return {
      status: 'offline',
      lastCheckedAt: Date.now(),
      error: err instanceof Error ? err.message : 'Unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dispatches non-blocking tool calls to the configurable Local Pi Bridge endpoints:
 * - control_iot_device -> POST {base}/iot
 * - get_iot_sensor     -> GET  {base}/iot/state?entity_id=...
 * - delegate_openclaw_agent -> POST {base}/openclaw (+ async polling if job_id returned)
 */
export async function executeBridgeTool(
  bridgeUrl: string,
  call: ToolCallPayload
): Promise<Record<string, unknown>> {
  const base = trimBaseUrl(bridgeUrl);
  const args = call.args || {};

  if (call.name === 'control_iot_device') {
    const res = await fetch(`${base}/iot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entity_id: args.entity_id,
        action: args.action,
        value: args.value,
      }),
    });
    if (!res.ok) {
      throw new Error(`IoT control failed (${res.status} ${res.statusText})`);
    }
    return (await res.json()) as Record<string, unknown>;
  }

  if (call.name === 'get_iot_sensor') {
    const entityId = String(args.entity_id ?? '');
    const res = await fetch(
      `${base}/iot/state?entity_id=${encodeURIComponent(entityId)}`,
      { method: 'GET' }
    );
    if (!res.ok) {
      throw new Error(`Sensor query failed (${res.status} ${res.statusText})`);
    }
    return (await res.json()) as Record<string, unknown>;
  }

  if (call.name === 'delegate_openclaw_agent') {
    const dispatchRes = await fetch(`${base}/openclaw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent_role: args.agent_role,
        task: args.task,
      }),
    });
    if (!dispatchRes.ok) {
      throw new Error(
        `OpenClaw dispatch failed (${dispatchRes.status} ${dispatchRes.statusText})`
      );
    }

    const initial = (await dispatchRes.json()) as Record<string, unknown>;
    const jobId = initial.job_id ? String(initial.job_id) : null;
    const status = String(initial.status ?? '').toLowerCase();

    if (!jobId || status === 'completed' || status === 'done') {
      return initial;
    }

    // Poll for async completion up to 45 seconds
    const maxAttempts = 30;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((r) => setTimeout(r, 1200));
      const pollRes = await fetch(
        `${base}/openclaw/${encodeURIComponent(jobId)}`,
        { method: 'GET' }
      );
      if (!pollRes.ok) {
        throw new Error(`OpenClaw poll failed (${pollRes.status})`);
      }
      const pollData = (await pollRes.json()) as Record<string, unknown>;
      const pollStatus = String(pollData.status ?? '').toLowerCase();
      if (pollStatus === 'completed' || pollStatus === 'done') {
        return pollData;
      }
      if (pollStatus === 'failed' || pollStatus === 'error') {
        throw new Error(
          String(pollData.error ?? 'OpenClaw agent task failed')
        );
      }
    }

    return {
      ...initial,
      status: 'running_in_background',
      message: 'Agent job still running in background.',
    };
  }

  throw new Error(`Unknown tool "${call.name}"`);
}
