import { useEffect, useState } from 'react';
import { BottomHudBar } from './components/BottomHudBar';
import { GeodesicVisualizer } from './components/GeodesicVisualizer';
import { SettingsModal } from './components/SettingsModal';
import { ToolsSidePanel } from './components/ToolsSidePanel';
import { TopHudBar } from './components/TopHudBar';
import { useJarvisSession } from './hooks/useJarvisSession';
import { JarvisSettings } from './types/jarvis';

const SETTINGS_STORAGE_KEY = 'jarvis_hud_settings_v1';

const DEFAULT_SETTINGS: JarvisSettings = {
  bridgeUrl: 'http://localhost:8000/api/tools',
  voiceName: 'Zephyr',
  wakeWordEnabled: true,
};

function loadInitialSettings(): JarvisSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<JarvisSettings>;
    return {
      bridgeUrl:
        typeof parsed.bridgeUrl === 'string' && parsed.bridgeUrl.trim()
          ? parsed.bridgeUrl
          : DEFAULT_SETTINGS.bridgeUrl,
      voiceName: parsed.voiceName ?? DEFAULT_SETTINGS.voiceName,
      wakeWordEnabled:
        typeof parsed.wakeWordEnabled === 'boolean'
          ? parsed.wakeWordEnabled
          : DEFAULT_SETTINGS.wakeWordEnabled,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<JarvisSettings>(loadInitialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const {
    assistantState,
    isSessionActive,
    isWakeListening,
    wakeSupported,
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
  } = useJarvisSession(settings);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  return (
    <div
      data-assistant-state={assistantState}
      className="h-screen w-screen overflow-hidden bg-[#030708] text-slate-100 flex flex-col"
    >
      <TopHudBar
        assistantState={assistantState}
        isSessionActive={isSessionActive}
        bridgeUrl={settings.bridgeUrl}
        bridgeHealth={bridgeHealth}
        onRefreshBridge={refreshBridgeHealth}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
        <GeodesicVisualizer
          assistantState={assistantState}
          tools={tools}
          inputAnalyserRef={inputAnalyserRef}
          outputAnalyserRef={outputAnalyserRef}
          paused={settingsOpen}
        />

        <ToolsSidePanel tools={tools} onClearHistory={clearTools} />
      </main>

      <BottomHudBar
        isSessionActive={isSessionActive}
        isWakeListening={isWakeListening}
        wakeSupported={wakeSupported}
        transcripts={transcripts}
        onToggleWakeSleep={toggleWakeSleep}
        onSendTextCommand={sendTextCommand}
        onSimulateTool={simulateToolCall}
        onSimulateWake={simulateWakeTrigger}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        wakeSupported={wakeSupported}
        serverCapabilities={serverCapabilities}
        onSave={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
