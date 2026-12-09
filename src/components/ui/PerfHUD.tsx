import { useEffect, useState } from 'react';
import { useExhibitionStore, type PerfTelemetry, type QualityTier } from '../../stores/useExhibitionStore';
import { livePerfTelemetry } from '../canvas/PerfMonitor';

const TIERS: { id: QualityTier; label: string }[] = [
  { id: 'high', label: '高 (2x)' },
  { id: 'medium', label: '中 (2x)' },
  { id: 'low', label: '低 (1.5x)' },
];

/**
 * QA Engineering Telemetry HUD (r3f-perf equivalent).
 * Monitors real-time FPS, Draw Calls (redline <= 100), Triangles, Geometries, Textures,
 * and allows QA engineers to toggle Device Quality Tier / DPR on the fly.
 */
export function PerfHUD() {
  const showPerf = useExhibitionStore((s) => s.showPerf);
  const qualityTier = useExhibitionStore((s) => s.qualityTier);
  const setQualityTier = useExhibitionStore((s) => s.setQualityTier);
  const [snap, setSnap] = useState<PerfTelemetry>(() => ({ ...livePerfTelemetry }));

  useEffect(() => {
    if (!showPerf) return;
    const id = window.setInterval(() => {
      setSnap({ ...livePerfTelemetry });
    }, 250);
    return () => window.clearInterval(id);
  }, [showPerf]);

  if (!showPerf) return null;

  const fpsColor =
    snap.fps >= 50 ? 'text-emerald-400' : snap.fps >= 30 ? 'text-amber-300' : 'text-rose-400';
  const callsColor =
    snap.drawCalls <= 100
      ? 'text-emerald-400'
      : snap.drawCalls <= 140
        ? 'text-amber-300'
        : 'text-rose-400';

  return (
    <div className="pointer-events-auto fixed left-3 top-16 z-30 w-56 rounded-2xl border border-emerald-400/25 bg-[#0a0d12]/88 p-3 font-mono text-[11px] text-stone-200 shadow-2xl backdrop-blur-xl sm:left-5 sm:top-[74px]">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
        <span className="whitespace-nowrap text-[10px] font-semibold tracking-wider text-emerald-300">
          QA PERF
        </span>
        <span className="whitespace-nowrap text-[10px] text-amber-300/90">
          {qualityTier === 'low' ? 'MOBILE LOD · 1.5x' : 'HERO · 2.0x'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
        <span className="text-stone-400">FPS / Frame</span>
        <span className={`text-right font-semibold ${fpsColor}`}>
          {snap.fps} ({snap.frameMs.toFixed(1)}ms)
        </span>

        <span className="text-stone-400">Draw Calls</span>
        <span className={`text-right font-semibold ${callsColor}`}>
          {snap.drawCalls} / 100
        </span>

        <span className="text-stone-400">Triangles</span>
        <span className="text-right text-stone-100">
          {(snap.triangles / 1000).toFixed(1)}k
        </span>

        <span className="text-stone-400">Geometries</span>
        <span className="text-right text-stone-200">{snap.geometries}</span>

        <span className="text-stone-400">Textures</span>
        <span className="text-right text-stone-200">{snap.textures}</span>
      </div>

      {/* Live device tier switch for QA testing */}
      <div className="mt-2.5 border-t border-white/10 pt-2">
        <p className="mb-1.5 text-[10px] text-stone-400">画质分级模拟 (DPR 降级验证)</p>
        <div className="grid grid-cols-3 gap-1">
          {TIERS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setQualityTier(t.id)}
              className={`rounded-lg py-1 text-[10px] transition ${
                qualityTier === t.id
                  ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40'
                  : 'bg-white/5 text-stone-400 hover:bg-white/10 hover:text-stone-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
