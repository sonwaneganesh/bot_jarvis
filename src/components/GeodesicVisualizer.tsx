import React, { useEffect, useMemo, useRef } from 'react';
import { AssistantState, ToolExecutionRecord } from '../types/jarvis';
import {
  computeWaveRingPoint,
  createGeodesicIcosahedron,
  projectPoint,
  rotatePoint3D,
} from '../utils/geodesicMath';
import {
  getCoreStatusBanner,
  TELEMETRY_SEGMENT_COUNT,
} from '../utils/jarvisState';

interface GeodesicVisualizerProps {
  assistantState: AssistantState;
  tools: ToolExecutionRecord[];
  inputAnalyserRef: React.RefObject<AnalyserNode | null>;
  outputAnalyserRef: React.RefObject<AnalyserNode | null>;
  paused?: boolean;
}

function readAnalyserEnergy(analyser: AnalyserNode | null, buffer: Uint8Array<ArrayBuffer>): number {
  if (!analyser) return 0;
  analyser.getByteFrequencyData(buffer);
  let sum = 0;
  const count = Math.min(48, buffer.length);
  for (let i = 0; i < count; i++) {
    sum += buffer[i];
  }
  return count > 0 ? sum / (count * 255) : 0;
}

export const GeodesicVisualizer: React.FC<GeodesicVisualizerProps> = ({
  assistantState,
  tools,
  inputAnalyserRef,
  outputAnalyserRef,
  paused = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef(assistantState);
  const toolsRef = useRef(tools);
  const pausedRef = useRef(paused);

  useEffect(() => {
    stateRef.current = assistantState;
  }, [assistantState]);

  useEffect(() => {
    toolsRef.current = tools;
  }, [tools]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const geodesic = useMemo(() => createGeodesicIcosahedron(1), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const freqBuffer = new Uint8Array(new ArrayBuffer(128));

    let width = container.clientWidth;
    let height = container.clientHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const updateSize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
    };

    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let smoothedEnergy = 0;
    let ringAngle = 0;
    let rotX = 0.25;
    let rotY = 0;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const motionFactor = reducedMotion ? 0.18 : 1;
      elapsed += dt * motionFactor;

      const currentState = stateRef.current;
      const activeTools = toolsRef.current;

      // Sample real Web Audio AnalyserNodes (mic input + Gemini 24kHz output)
      const inEnergy = readAnalyserEnergy(inputAnalyserRef.current, freqBuffer);
      const outEnergy = readAnalyserEnergy(outputAnalyserRef.current, freqBuffer);
      let rawEnergy = Math.max(inEnergy * 1.35, outEnergy * 1.45);

      // Subtle organic harmonic motion when speaking or running tools if audio stream is quiet
      if (currentState === 'SPEAKING' && rawEnergy < 0.12) {
        rawEnergy = 0.22 + 0.1 * Math.sin(elapsed * 9.5);
      } else if (currentState === 'LISTENING' && rawEnergy < 0.05) {
        rawEnergy = 0.08 + 0.03 * Math.sin(elapsed * 3.5);
      } else if (currentState === 'EXECUTING_TOOL') {
        rawEnergy = Math.max(rawEnergy, 0.16 + 0.06 * Math.sin(elapsed * 7));
      }

      smoothedEnergy += (rawEnergy - smoothedEnergy) * Math.min(1, dt * 10);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.47;
      const minDim = Math.min(width, height);
      const outerRadius = Math.max(96, Math.min(minDim * 0.34, 240));
      const ringRadius = outerRadius * 0.56;
      const coreRadius = outerRadius * (0.25 + smoothedEnergy * 0.055);

      // Background deep atmospheric teal aura
      const auraIntensity =
        currentState === 'IDLE'
          ? 0.1 + 0.03 * Math.sin(elapsed * 1.2)
          : currentState === 'SPEAKING'
          ? 0.24 + smoothedEnergy * 0.18
          : 0.17 + smoothedEnergy * 0.12;

      const bgGlow = ctx.createRadialGradient(cx, cy, coreRadius * 0.2, cx, cy, outerRadius * 1.5);
      bgGlow.addColorStop(0, `rgba(0, 240, 255, ${auraIntensity})`);
      bgGlow.addColorStop(0.45, `rgba(13, 148, 136, ${auraIntensity * 0.45})`);
      bgGlow.addColorStop(1, 'rgba(3, 7, 8, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, width, height);

      // Faint concentric radar hairline circles around the core
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * 1.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 1. OUTER ENERGY WAVE: Multi-layered undulating teal particle/mesh ring
      const wavePointsCount = 160;
      const layers = 6;
      const waveLayers: Array<Array<{ x: number; y: number }>> = [];

      for (let layer = 0; layer < layers; layer++) {
        const pts: Array<{ x: number; y: number }> = [];
        const layerRadius =
          outerRadius * (0.89 + layer * 0.026) * (1 + smoothedEnergy * 0.06);
        for (let i = 0; i < wavePointsCount; i++) {
          const angle = (i / wavePointsCount) * Math.PI * 2;
          const pt = computeWaveRingPoint({
            angle,
            baseRadius: layerRadius,
            time: elapsed * (currentState === 'IDLE' ? 0.85 : 1.55),
            audioEnergy:
              currentState === 'IDLE' ? 0.06 + 0.02 * Math.sin(elapsed) : smoothedEnergy + 0.14,
            layerOffset: layer * 0.92,
            centerX: cx,
            centerY: cy,
          });
          pts.push({ x: pt.x, y: pt.y });
        }
        waveLayers.push(pts);
      }

      // Draw fine mesh cross-filaments between adjacent wave layers
      ctx.save();
      ctx.lineWidth = 0.7;
      for (let layer = 0; layer < layers - 1; layer++) {
        const aPts = waveLayers[layer];
        const bPts = waveLayers[layer + 1];
        ctx.strokeStyle =
          currentState === 'IDLE'
            ? 'rgba(20, 184, 166, 0.16)'
            : 'rgba(0, 240, 255, 0.24)';
        ctx.beginPath();
        for (let i = 0; i < wavePointsCount; i += 2) {
          const nextIdx = (i + 3) % wavePointsCount;
          ctx.moveTo(aPts[i].x, aPts[i].y);
          ctx.lineTo(bPts[nextIdx].x, bPts[nextIdx].y);
        }
        ctx.stroke();
      }

      // Draw fluid wave ribbon contours + luminous crest particles
      for (let layer = 0; layer < layers; layer++) {
        const pts = waveLayers[layer];
        const baseAlpha =
          currentState === 'IDLE'
            ? 0.2 + layer * 0.045
            : 0.3 + layer * 0.075 + smoothedEnergy * 0.25;
        ctx.strokeStyle =
          layer % 2 === 0
            ? `rgba(0, 240, 255, ${Math.min(0.85, baseAlpha)})`
            : `rgba(20, 184, 166, ${Math.min(0.82, baseAlpha)})`;
        ctx.lineWidth = layer === layers - 1 ? 1.4 : 0.95;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.stroke();

        // Micro-particles along wave mesh
        ctx.fillStyle = `rgba(165, 243, 252, ${Math.min(0.92, baseAlpha + 0.16)})`;
        for (let i = layer; i < pts.length; i += 3) {
          const p = pts[i];
          ctx.fillRect(p.x - 0.75, p.y - 0.75, 1.5, 1.5);
        }
      }
      ctx.restore();

      // 2. MIDDLE TELEMETRY RING: 48 discrete rectangular blocks
      const ringSpeed =
        currentState === 'IDLE'
          ? 0.14
          : currentState === 'EXECUTING_TOOL'
          ? 1.15
          : currentState === 'SPEAKING'
          ? 0.72
          : 0.45;
      ringAngle += dt * ringSpeed * motionFactor;

      const runningSegments = new Set<number>();
      const completedSegments = new Set<number>();
      const nowMs = Date.now();
      for (const tool of activeTools) {
        if (tool.status === 'RUNNING') {
          runningSegments.add(tool.segmentIndex);
          runningSegments.add((tool.segmentIndex + 1) % TELEMETRY_SEGMENT_COUNT);
        } else if (
          tool.status === 'COMPLETED' &&
          tool.completedAt &&
          nowMs - tool.completedAt < 5000
        ) {
          completedSegments.add(tool.segmentIndex);
        }
      }

      ctx.save();
      // Subtle hairline guide rings flanking the segmented blocks
      ctx.strokeStyle =
        currentState === 'IDLE'
          ? 'rgba(0, 240, 255, 0.1)'
          : 'rgba(0, 240, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius - 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius + 10, 0, Math.PI * 2);
      ctx.stroke();

      const blockWidth = Math.max(4, outerRadius * 0.028);
      const blockHeight = Math.max(7, outerRadius * 0.052);
      const pulsePhase = Math.sin(elapsed * 8) > 0;

      for (let i = 0; i < TELEMETRY_SEGMENT_COUNT; i++) {
        const theta = ringAngle + (i / TELEMETRY_SEGMENT_COUNT) * Math.PI * 2;
        const bx = cx + Math.cos(theta) * ringRadius;
        const by = cy + Math.sin(theta) * ringRadius;

        let fill = 'rgba(0, 240, 255, 0.22)';
        let glowFill: string | null = null;

        if (currentState === 'EXECUTING_TOOL') {
          const isToolHighlight = runningSegments.has(i) || i % 6 === 0;
          if (isToolHighlight) {
            const amberTurn = (i % 2 === 0) === pulsePhase;
            fill = amberTurn ? '#f59e0b' : '#00f0ff';
            glowFill = amberTurn
              ? 'rgba(245, 158, 11, 0.35)'
              : 'rgba(0, 240, 255, 0.35)';
          } else {
            fill = 'rgba(0, 240, 255, 0.28)';
          }
        } else if (completedSegments.has(i)) {
          fill = '#10b981';
          glowFill = 'rgba(16, 185, 129, 0.35)';
        } else if (currentState === 'SPEAKING') {
          const waveGlow = 0.45 + 0.45 * Math.sin(theta * 3 - elapsed * 6);
          fill = `rgba(0, 240, 255, ${Math.min(0.95, waveGlow + smoothedEnergy * 0.4)})`;
          if (waveGlow > 0.65) glowFill = 'rgba(0, 240, 255, 0.24)';
        } else if (currentState === 'LISTENING') {
          const active = i % 3 === 0 ? 0.72 : 0.34;
          fill = `rgba(0, 240, 255, ${Math.min(0.95, active + smoothedEnergy * 0.4)})`;
        } else {
          const breath = 0.16 + 0.08 * Math.sin(elapsed * 1.4 + i * 0.25);
          fill = `rgba(0, 240, 255, ${breath})`;
        }

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(theta + Math.PI / 2);
        if (glowFill) {
          ctx.fillStyle = glowFill;
          ctx.fillRect(
            -blockWidth * 0.9,
            -blockHeight * 0.75,
            blockWidth * 1.8,
            blockHeight * 1.5
          );
        }
        ctx.fillStyle = fill;
        ctx.fillRect(-blockWidth / 2, -blockHeight / 2, blockWidth, blockHeight);
        ctx.restore();
      }
      ctx.restore();

      // 3. INNER CORE: Rotating 3D geodesic wireframe icosahedron in crisp white + #00f0ff outer glow
      const spinScale =
        currentState === 'IDLE'
          ? 0.32
          : currentState === 'SPEAKING'
          ? 0.95 + smoothedEnergy * 0.7
          : 0.62;
      rotY += dt * 0.55 * spinScale * motionFactor;
      rotX += dt * 0.31 * spinScale * motionFactor;

      const coreBreath =
        currentState === 'IDLE' ? 1 + 0.03 * Math.sin(elapsed * 1.8) : 1 + smoothedEnergy * 0.18;
      const effectiveCoreRadius = coreRadius * coreBreath;

      // Translucent spherical inner plasma glow
      const coreHalo = ctx.createRadialGradient(
        cx,
        cy,
        effectiveCoreRadius * 0.1,
        cx,
        cy,
        effectiveCoreRadius * 1.85
      );
      const haloAlpha =
        currentState === 'IDLE'
          ? 0.24
          : currentState === 'SPEAKING'
          ? 0.55 + smoothedEnergy * 0.25
          : 0.38 + smoothedEnergy * 0.2;
      coreHalo.addColorStop(0, `rgba(224, 252, 255, ${haloAlpha * 0.65})`);
      coreHalo.addColorStop(0.45, `rgba(0, 240, 255, ${haloAlpha * 0.5})`);
      coreHalo.addColorStop(1, 'rgba(0, 240, 255, 0)');

      ctx.fillStyle = coreHalo;
      ctx.beginPath();
      ctx.arc(cx, cy, effectiveCoreRadius * 1.85, 0, Math.PI * 2);
      ctx.fill();

      // Project geodesic vertices
      const projected = geodesic.vertices.map((v) =>
        projectPoint(rotatePoint3D(v, rotX, rotY), effectiveCoreRadius, cx, cy, 3.2)
      );

      // Batched wireframe passes (back edges, cyan outer glow, crisp front white lines)
      ctx.save();
      ctx.lineCap = 'round';
      const stateDim = currentState === 'IDLE' ? 0.68 : 1;

      // Pass A: Back-facing subtle edges
      ctx.strokeStyle = `rgba(0, 240, 255, ${0.26 * stateDim})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (const [iA, iB] of geodesic.edges) {
        const pA = projected[iA];
        const pB = projected[iB];
        if ((pA.z + pB.z) * 0.5 <= 0) {
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
        }
      }
      ctx.stroke();

      // Pass B: Cyan outer glow around front edges
      ctx.strokeStyle = `rgba(0, 240, 255, ${(0.34 + smoothedEnergy * 0.3) * stateDim})`;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      for (const [iA, iB] of geodesic.edges) {
        const pA = projected[iA];
        const pB = projected[iB];
        if ((pA.z + pB.z) * 0.5 > 0) {
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
        }
      }
      ctx.stroke();

      // Pass C: Crisp white front wireframe
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.92 * stateDim})`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Highlight front geodesic vertices
      ctx.fillStyle =
        currentState === 'IDLE'
          ? 'rgba(0, 240, 255, 0.65)'
          : 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      for (const p of projected) {
        if (p.z > 0.15) {
          ctx.moveTo(p.x + 1.4, p.y);
          ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.restore();

      if (!pausedRef.current) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [geodesic, inputAnalyserRef, outputAnalyserRef, paused]);

  const bannerText = getCoreStatusBanner(assistantState);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full min-h-[340px] flex items-center justify-center overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="jarvis-visualizer-canvas"
        data-assistant-state={assistantState}
        className="w-full h-full block"
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-4 sm:bottom-7 flex flex-col items-center justify-center px-4 z-10">
        <div
          data-testid="core-status-banner"
          className="font-mono text-xs sm:text-sm tracking-[0.22em] uppercase text-center px-4 py-1.5 rounded border border-cyan-400/20 bg-[#030708]/90 text-cyan-200/90 tabular-nums"
        >
          {bannerText}
        </div>
      </div>
    </div>
  );
};
