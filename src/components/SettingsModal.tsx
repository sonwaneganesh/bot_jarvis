import React, { useEffect, useState } from 'react';
import { Server, Volume2, X } from 'lucide-react';
import { JarvisSettings, ServerCapabilities, VoiceName } from '../types/jarvis';
import { validateBridgeUrl } from '../utils/wakeWord';

interface SettingsModalProps {
  open: boolean;
  settings: JarvisSettings;
  wakeSupported: boolean;
  serverCapabilities: ServerCapabilities;
  onSave: (next: JarvisSettings) => void;
  onClose: () => void;
}

const VOICES: VoiceName[] = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  wakeSupported,
  serverCapabilities,
  onSave,
  onClose,
}) => {
  const [bridgeUrl, setBridgeUrl] = useState(settings.bridgeUrl);
  const [voiceName, setVoiceName] = useState<VoiceName>(settings.voiceName);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(settings.wakeWordEnabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBridgeUrl(settings.bridgeUrl);
      setVoiceName(settings.voiceName);
      setWakeWordEnabled(settings.wakeWordEnabled);
      setError(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateBridgeUrl(bridgeUrl);
    if (!check.valid || !check.normalized) {
      setError(check.error ?? 'Invalid bridge endpoint URL.');
      return;
    }
    onSave({
      bridgeUrl: check.normalized,
      voiceName,
      wakeWordEnabled,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jarvis-settings-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-cyan-500/25 bg-[#061013] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-cyan-500/15">
          <h2
            id="jarvis-settings-title"
            className="font-display text-base font-semibold tracking-wider text-white"
          >
            System & Bridge Configuration
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="flex items-center justify-center w-9 h-9 rounded text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Local Pi Bridge Endpoint */}
          <div>
            <label
              htmlFor="bridge-url-input"
              className="block text-xs font-mono uppercase tracking-wider text-cyan-200 mb-2"
            >
              Local Pi Bridge Endpoint
            </label>
            <input
              id="bridge-url-input"
              type="text"
              value={bridgeUrl}
              onChange={(e) => {
                setBridgeUrl(e.target.value);
                setError(null);
              }}
              placeholder="http://localhost:8000/api/tools"
              className="w-full h-11 px-3 rounded border border-cyan-500/25 bg-[#030708] font-mono text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            {error && (
              <p role="alert" className="mt-1.5 text-xs text-rose-300">
                {error}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBridgeUrl('http://localhost:8000/api/tools');
                  setError(null);
                }}
                className="px-2.5 py-1 rounded border border-cyan-500/20 bg-[#071418] text-xs font-mono text-slate-300 hover:text-cyan-200 hover:border-cyan-400/50 transition-colors"
              >
                Reset to localhost:8000
              </button>
              <button
                type="button"
                onClick={() => {
                  setBridgeUrl('/api/demo-bridge/tools');
                  setError(null);
                }}
                className="px-2.5 py-1 rounded border border-cyan-500/20 bg-[#071418] text-xs font-mono text-cyan-200 hover:border-cyan-400/60 transition-colors"
              >
                Use Built-in Demo Bridge
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Routes non-blocking calls to /iot, /iot/state, and /openclaw on your Raspberry Pi or demo bridge.
            </p>
          </div>

          {/* Voice Persona */}
          <div>
            <label
              htmlFor="voice-select"
              className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-cyan-200 mb-2"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voice Persona</span>
            </label>
            <select
              id="voice-select"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as VoiceName)}
              className="w-full h-11 px-3 rounded border border-cyan-500/25 bg-[#030708] text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              {VOICES.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Wake Word Detection Toggle */}
          <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-cyan-500/15 bg-[#030708]/60">
            <div>
              <label
                htmlFor="wake-word-checkbox"
                className="text-sm font-medium text-slate-100 block"
              >
                Wake Word Detection (&ldquo;Hey Jarvis&rdquo;)
              </label>
              <p className="text-xs text-slate-400 mt-0.5">
                {wakeSupported
                  ? 'Uses Chromium Web Speech API in standby mode.'
                  : 'Web Speech API unavailable in this browser; use Wake button.'}
              </p>
            </div>
            <input
              id="wake-word-checkbox"
              type="checkbox"
              checked={wakeWordEnabled}
              onChange={(e) => setWakeWordEnabled(e.target.checked)}
              className="w-5 h-5 accent-cyan-400 rounded cursor-pointer"
            />
          </div>

          {/* Server-Side Gemini Engine Status (read-only) */}
          <div className="p-3 rounded-lg border border-cyan-500/15 bg-[#030708]/60 flex items-start gap-3">
            <Server className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-xs">
              <p className="font-medium text-slate-200">
                Gemini Live Engine · {serverCapabilities.liveModel}
              </p>
              <p className="text-slate-400 mt-0.5">
                {serverCapabilities.geminiConfigured
                  ? 'Server-side credentials active via environment configuration.'
                  : 'Configure GEMINI_API_KEY in Settings > Secrets to enable live voice.'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-cyan-500/15">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded border border-slate-700 text-sm text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
