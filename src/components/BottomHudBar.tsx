import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Terminal } from 'lucide-react';
import { TranscriptEntry } from '../types/jarvis';
import { formatTelemetryTime } from '../utils/jarvisState';

interface BottomHudBarProps {
  isSessionActive: boolean;
  isWakeListening: boolean;
  wakeSupported: boolean;
  transcripts: TranscriptEntry[];
  onToggleWakeSleep: () => void;
  onSendTextCommand: (text: string) => void;
  onSimulateTool: (preset: 'iot' | 'sensor' | 'openclaw') => void;
  onSimulateWake: () => void;
}

export const BottomHudBar: React.FC<BottomHudBarProps> = ({
  isSessionActive,
  isWakeListening,
  wakeSupported,
  transcripts,
  onToggleWakeSleep,
  onSendTextCommand,
  onSimulateTool,
  onSimulateWake,
}) => {
  const [commandInput, setCommandInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcripts]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    onSendTextCommand(commandInput);
    setCommandInput('');
  };

  return (
    <footer className="relative z-20 border-t border-cyan-500/15 bg-[#050c0e]/92 px-4 sm:px-6 py-3 shrink-0">
      <div className="flex flex-col xl:flex-row xl:items-center gap-3">
        {/* Live scrolling transcript subtitle */}
        <div
          ref={scrollRef}
          data-testid="transcript-feed"
          aria-live="polite"
          className="flex-1 h-[72px] overflow-y-auto hud-scroll rounded-lg border border-cyan-500/15 bg-[#030708]/75 px-3 py-1.5 space-y-1"
        >
          {transcripts.slice(-6).map((entry) => (
            <div key={entry.id} className="flex items-baseline gap-2 text-xs leading-snug">
              <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                {formatTelemetryTime(entry.timestamp)}
              </span>
              <span
                className={`font-mono text-[11px] uppercase tracking-wider shrink-0 ${
                  entry.speaker === 'jarvis'
                    ? 'text-cyan-300'
                    : entry.speaker === 'user'
                    ? 'text-emerald-300'
                    : 'text-slate-400'
                }`}
              >
                {entry.speaker === 'jarvis'
                  ? 'J.A.R.V.I.S.'
                  : entry.speaker === 'user'
                  ? 'You'
                  : 'System'}
              </span>
              <span className="text-slate-200">{entry.text}</span>
            </div>
          ))}
        </div>

        {/* Text prompt + Wake/Sleep + Quick-Test Tool Simulation controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
            <label htmlFor="jarvis-text-command" className="sr-only">
              Send text message to J.A.R.V.I.S.
            </label>
            <input
              id="jarvis-text-command"
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="Send command..."
              className="h-10 w-40 sm:w-48 px-3 rounded border border-cyan-500/20 bg-[#030708]/85 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
            <button
              type="submit"
              aria-label="Send command"
              className="flex items-center justify-center w-10 h-10 rounded border border-cyan-500/25 bg-[#071114] text-cyan-200 hover:border-cyan-400/60 hover:bg-cyan-950/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <button
            type="button"
            onClick={onToggleWakeSleep}
            className={`flex items-center gap-2 h-10 px-4 rounded font-display text-sm font-semibold tracking-wider whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              isSessionActive
                ? 'bg-rose-500/15 border border-rose-400/45 text-rose-200 hover:bg-rose-500/25'
                : 'bg-cyan-500/20 border border-cyan-400/60 text-cyan-100 hover:bg-cyan-500/30'
            }`}
          >
            {isSessionActive ? (
              <>
                <MicOff className="w-4 h-4" aria-hidden="true" />
                <span>Sleep</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>Wake</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSimulateWake}
            className="flex items-center gap-1.5 h-10 px-3 rounded border border-cyan-500/20 bg-[#071114] text-xs font-mono text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span>Simulate Wake</span>
          </button>

          <button
            type="button"
            onClick={() => onSimulateTool('iot')}
            className="flex items-center gap-1.5 h-10 px-3 rounded border border-cyan-500/20 bg-[#071114] text-xs font-mono text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>Test IoT</span>
          </button>

          <button
            type="button"
            onClick={() => onSimulateTool('openclaw')}
            className="flex items-center gap-1.5 h-10 px-3 rounded border border-cyan-500/20 bg-[#071114] text-xs font-mono text-slate-200 hover:border-amber-400/50 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Terminal className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Test Agent</span>
          </button>

          {!isSessionActive && (
            <span className="hidden 2xl:inline font-mono text-[11px] text-slate-400 whitespace-nowrap">
              {wakeSupported
                ? isWakeListening
                  ? 'Wake listener armed'
                  : 'Wake listener idle'
                : 'Manual Wake ready'}
            </span>
          )}
        </div>
      </div>
    </footer>
  );
};
