import React from 'react';
import { CheckCircle2, Cpu, Loader2, XCircle } from 'lucide-react';
import { ToolExecutionRecord } from '../types/jarvis';
import { formatTelemetryTime } from '../utils/jarvisState';

interface ToolsSidePanelProps {
  tools: ToolExecutionRecord[];
  onClearHistory: () => void;
}

function summarizeArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args);
  if (entries.length === 0) return 'No arguments';
  return entries
    .map(([key, val]) => `${key}: ${typeof val === 'string' ? val : JSON.stringify(val)}`)
    .join(' · ');
}

function summarizeResult(result: unknown): string {
  if (!result) return 'Executed';
  if (typeof result === 'string') return result;
  if (typeof result === 'object') {
    const obj = result as Record<string, unknown>;
    if (obj.summary) return String(obj.summary);
    if (obj.state !== undefined) {
      return `state=${String(obj.state)}${obj.value !== undefined ? ` (${String(obj.value)}${obj.unit ? ` ${String(obj.unit)}` : ''})` : ''}`;
    }
    return JSON.stringify(obj);
  }
  return String(result);
}

export const ToolsSidePanel: React.FC<ToolsSidePanelProps> = ({
  tools,
  onClearHistory,
}) => {
  const runningCount = tools.filter((t) => t.status === 'RUNNING').length;

  return (
    <aside
      aria-label="Active and recent background tools"
      data-testid="tools-side-panel"
      className="relative z-20 w-full lg:w-[340px] xl:w-[368px] shrink-0 border-t lg:border-t-0 lg:border-l border-cyan-500/15 bg-[#050c0e]/92 flex flex-col max-h-[240px] lg:max-h-none"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-cyan-500/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold tracking-wider text-slate-100 truncate">
            Active & Recent Tools
          </h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {runningCount > 0 ? `${runningCount} active` : `${tools.length} logged`}
          </span>
          {tools.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs text-slate-400 hover:text-cyan-200 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 px-1.5 py-0.5 rounded"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto hud-scroll p-3 space-y-2.5">
        {tools.length === 0 ? (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-4 py-6 border border-dashed border-cyan-500/15 rounded-lg bg-[#030708]/40">
            <p className="text-sm text-slate-300 font-medium">
              No background tools triggered
            </p>
            <p className="mt-1 text-xs text-slate-400 max-w-[26ch]">
              IoT device commands, sensor reads, and OpenClaw agent jobs appear here in real time.
            </p>
          </div>
        ) : (
          tools.map((tool) => (
            <article
              key={tool.id}
              data-testid={`tool-card-${tool.status}`}
              className="p-3 rounded-lg border border-cyan-500/15 bg-[#071114]/85 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-cyan-100 truncate">
                  {tool.name}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[11px] font-medium whitespace-nowrap shrink-0 border ${
                    tool.status === 'RUNNING'
                      ? 'border-amber-400/35 bg-amber-500/10 text-amber-300'
                      : tool.status === 'COMPLETED'
                      ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-400/35 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {tool.status === 'RUNNING' && (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  )}
                  {tool.status === 'COMPLETED' && (
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  )}
                  {tool.status === 'FAILED' && (
                    <XCircle className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{tool.status}</span>
                </span>
              </div>

              <p className="mt-1.5 text-xs font-mono text-slate-300 break-words">
                {summarizeArgs(tool.args)}
              </p>

              {(tool.result || tool.error) && (
                <p
                  className={`mt-1.5 text-xs font-mono break-words ${
                    tool.error ? 'text-rose-300' : 'text-emerald-300/90'
                  }`}
                >
                  {tool.error ? tool.error : summarizeResult(tool.result)}
                </p>
              )}

              <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                <span>Started {formatTelemetryTime(tool.startedAt)}</span>
                {tool.completedAt && (
                  <span>{tool.completedAt - tool.startedAt} ms</span>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </aside>
  );
};
