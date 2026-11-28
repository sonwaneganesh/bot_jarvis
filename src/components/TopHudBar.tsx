import React from 'react';
import { RefreshCw, Settings } from 'lucide-react';
import { AssistantState, BridgeHealth } from '../types/jarvis';
import { extractBridgeHostLabel } from '../utils/wakeWord';

interface TopHudBarProps {
  assistantState: AssistantState;
  isSessionActive: boolean;
  bridgeUrl: string;
  bridgeHealth: BridgeHealth;
  onRefreshBridge: () => void;
  onOpenSettings: () => void;
}

export const TopHudBar: React.FC<TopHudBarProps> = ({
  assistantState,
  isSessionActive,
  bridgeUrl,
  bridgeHealth,
  onRefreshBridge,
  onOpenSettings,
}) => {
  const hostLabel = extractBridgeHostLabel(bridgeUrl);
  const statusLabel = isSessionActive ? 'LIVE' : 'STANDBY';
  const bridgeStatusText =
    bridgeHealth.status === 'online'
      ? `ONLINE${bridgeHealth.latencyMs !== undefined ? ` · ${bridgeHealth.latencyMs}ms` : ''}`
      : bridgeHealth.status === 'checking'
      ? 'PROBING'
      : 'OFFLINE';

  return (
    <header className="relative z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 h-14 border-b border-cyan-500/15 bg-[#050c0e]/92 shrink-0">
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        <span
          className="font-display text-base sm:text-xl font-bold tracking-[0.14em] sm:tracking-[0.18em] text-white whitespace-nowrap shrink-0"
          style={{ textShadow: '0 0 18px rgba(0, 240, 255, 0.35)' }}
        >
          J.A.R.V.I.S.
        </span>

        <span className="hidden sm:inline text-slate-600" aria-hidden="true">
          /
        </span>

        <div
          data-testid="system-status-badge"
          className={`flex items-center gap-1.5 sm:gap-2 font-mono text-[11px] sm:text-xs tracking-wider uppercase whitespace-nowrap shrink-0 px-2 sm:px-2.5 py-1 rounded border ${
            isSessionActive
              ? 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200'
              : 'border-slate-700/80 bg-slate-900/60 text-slate-300'
          }`}
        >
          {isSessionActive && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-cyan-400"
              aria-hidden="true"
            />
          )}
          <span>{statusLabel}</span>
          {assistantState === 'EXECUTING_TOOL' && (
            <span className="hidden sm:inline text-amber-300">· TOOL ACTIVE</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onRefreshBridge}
          title="Recheck Local Pi Bridge connection"
          aria-label={`Local Pi Bridge ${hostLabel} ${bridgeStatusText}. Click to recheck.`}
          className="flex items-center gap-1.5 sm:gap-2 h-10 px-2.5 sm:px-3 rounded border border-cyan-500/20 bg-[#071114]/80 hover:border-cyan-400/45 hover:bg-cyan-950/30 transition-colors text-[11px] sm:text-xs font-mono whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              bridgeHealth.status === 'online'
                ? 'bg-emerald-400'
                : bridgeHealth.status === 'checking'
                ? 'bg-amber-400'
                : 'bg-rose-400'
            }`}
            aria-hidden="true"
          />
          <span className="hidden md:inline text-slate-400">PI BRIDGE</span>
          <span className="hidden sm:inline text-slate-200 max-w-[140px] md:max-w-none truncate">
            {hostLabel}
          </span>
          <span
            className={
              bridgeHealth.status === 'online'
                ? 'text-emerald-300'
                : bridgeHealth.status === 'checking'
                ? 'text-amber-300'
                : 'text-rose-300'
            }
          >
            <span className="sm:hidden">
              {bridgeHealth.status === 'online'
                ? 'BRIDGE ON'
                : bridgeHealth.status === 'checking'
                ? 'PROBING'
                : 'OFFLINE'}
            </span>
            <span className="hidden sm:inline">{bridgeStatusText}</span>
          </span>
          <RefreshCw
            className={`w-3.5 h-3.5 text-slate-400 ${
              bridgeHealth.status === 'checking' ? 'animate-spin' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="flex items-center justify-center w-10 h-10 rounded border border-cyan-500/20 bg-[#071114]/80 text-slate-200 hover:text-cyan-200 hover:border-cyan-400/50 hover:bg-cyan-950/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
