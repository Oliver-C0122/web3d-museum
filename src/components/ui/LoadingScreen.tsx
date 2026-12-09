import { useEffect, useState } from 'react';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

export function LoadingScreen() {
  const loadProgress = useExhibitionStore((s) => s.loadProgress);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!loadProgress.ready) return;
    const timer = window.setTimeout(() => setHidden(true), 550);
    return () => window.clearTimeout(timer);
  }, [loadProgress.ready]);

  if (hidden) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0c10] px-6 text-center transition-opacity duration-500 ${
        loadProgress.ready ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle golden gallery emblem */}
      <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/35 bg-amber-500/5 shadow-[0_0_40px_rgba(212,163,74,0.16)]">
        <div className="h-5 w-5 rotate-45 border border-amber-300/80" />
      </div>

      <p className="mb-2 text-[11px] font-medium tracking-[0.34em] text-amber-300/80 uppercase">
        Digital Museum Exhibition
      </p>
      <h1 className="text-2xl font-light tracking-[0.18em] text-stone-100 sm:text-3xl">
        云端博物 · 线上 3D 数字展厅
      </h1>
      <p className="mt-2.5 text-xs tracking-[0.14em] text-stone-400">
        明清宫廷礼冠与历代青铜玉瓷特展 · 108㎡ 沉浸式虚拟展馆
      </p>

      {/* Progress bar */}
      <div className="mt-9 w-full max-w-xs">
        <div className="h-[2px] w-full overflow-hidden rounded-full bg-stone-800">
          <div
            className="h-full bg-gradient-to-r from-amber-500/80 via-amber-300 to-amber-200 transition-all duration-150 ease-out"
            style={{ width: `${loadProgress.ready ? 100 : Math.max(6, loadProgress.percent)}%` }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-stone-400">
          <span className="max-w-[75%] truncate text-left">{loadProgress.currentItem}</span>
          <span className="font-mono text-amber-300/90">{loadProgress.percent}%</span>
        </div>
      </div>

      <p className="mt-10 text-[10px] tracking-[0.16em] text-stone-500">
        本地 WASM 解码器 · 烘焙光影 · 移动端流畅优化
      </p>
    </div>
  );
}
