/**
 * Synthesizes subtle, crisp sci-fi audio cues via Web Audio API without external audio files.
 */
function createChimeContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  return new Ctx();
}

export function playActivationChime(): void {
  const ctx = createChimeContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, now);
  master.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
  master.connect(ctx.destination);

  const notes = [587.33, 880, 1174.66]; // D5 -> A5 -> D6 crystalline triad
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const toneGain = ctx.createGain();
    osc.type = idx === 2 ? 'triangle' : 'sine';
    const start = now + idx * 0.055;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.015, start + 0.16);

    toneGain.gain.setValueAtTime(0.001, start);
    toneGain.gain.exponentialRampToValueAtTime(idx === 2 ? 0.45 : 0.7, start + 0.015);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

    osc.connect(toneGain);
    toneGain.connect(master);
    osc.start(start);
    osc.stop(start + 0.36);
  });

  setTimeout(() => {
    void ctx.close().catch(() => {});
  }, 600);
}

export function playSleepChime(): void {
  const ctx = createChimeContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(660, now);
  osc.frequency.exponentialRampToValueAtTime(330, now + 0.24);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.28);

  setTimeout(() => {
    void ctx.close().catch(() => {});
  }, 400);
}
