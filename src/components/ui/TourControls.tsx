import {
  ChevronLeft,
  ChevronRight,
  Footprints,
  Pause,
  Play,
  Route,
  Square,
} from 'lucide-react';
import { ARTIFACTS } from '../../data/artifacts';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

export function TourControls() {
  const mode = useExhibitionStore((s) => s.mode);
  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const tourIndex = useExhibitionStore((s) => s.tourIndex);
  const tourPaused = useExhibitionStore((s) => s.tourPaused);
  const showControlsHint = useExhibitionStore((s) => s.showControlsHint);

  const startTour = useExhibitionStore((s) => s.startTour);
  const stopTour = useExhibitionStore((s) => s.stopTour);
  const toggleTourPause = useExhibitionStore((s) => s.toggleTourPause);
  const stepTour = useExhibitionStore((s) => s.stepTour);
  const goToTourStop = useExhibitionStore((s) => s.goToTourStop);
  const selectArtifact = useExhibitionStore((s) => s.selectArtifact);
  const dismissControlsHint = useExhibitionStore((s) => s.dismissControlsHint);

  const isTour = mode === 'tour';
  const currentStop = ARTIFACTS[tourIndex] ?? ARTIFACTS[0];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3 pb-3 sm:pb-4">
      {/* Subtle one-time touch/mouse gesture guide */}
      {showControlsHint && !isTour && (
        <button
          type="button"
          onClick={dismissControlsHint}
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-[#101218]/78 px-3.5 py-1.5 text-[11px] text-stone-300 backdrop-blur-md transition hover:border-amber-400/35 hover:text-stone-100"
        >
          <Footprints className="h-3.5 w-3.5 text-amber-300" />
          <span>点击地面平滑漫游 · 单指拖拽旋转 · 双指缩放 · 点击文物特写</span>
        </button>
      )}

      {/* Main bottom dock */}
      {isTour ? (
        <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-[#101218]/88 px-3 py-2 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepTour(-1)}
              aria-label="上一站"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-300 hover:bg-white/10 hover:text-white active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleTourPause}
              aria-label={tourPaused ? '继续导览' : '暂停导览'}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-400/30 active:scale-95"
            >
              {tourPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => stepTour(1)}
              aria-label="下一站"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-300 hover:bg-white/10 hover:text-white active:scale-95"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-xs font-medium text-stone-100">
              {currentStop.code} · {currentStop.name}
            </p>
            <div className="mt-1.5 flex items-center justify-center gap-1.5">
              {ARTIFACTS.map((art, idx) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => goToTourStop(idx)}
                  aria-label={`跳至第 ${idx + 1} 站：${art.name}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === tourIndex
                      ? 'w-5 bg-amber-300'
                      : 'w-1.5 bg-stone-600 hover:bg-stone-400'
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={stopTour}
            title="退出自动导览"
            className="flex items-center gap-1 rounded-xl border border-white/10 px-2.5 py-1.5 text-[11px] text-stone-300 transition hover:bg-white/10 hover:text-white active:scale-95"
          >
            <Square className="h-3 w-3" />
            <span>退出</span>
          </button>
        </div>
      ) : (
        <div className="pointer-events-auto flex max-w-full items-center gap-1.5 rounded-2xl border border-white/12 bg-[#101218]/84 p-1.5 shadow-2xl backdrop-blur-xl">
          <button
            type="button"
            onClick={startTour}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400/90 to-amber-300/90 px-3 py-1.5 text-xs font-medium text-stone-950 shadow-[0_0_20px_rgba(212,163,74,0.3)] transition hover:brightness-105 active:scale-95"
          >
            <Route className="h-3.5 w-3.5" />
            <span>一键导览</span>
          </button>

          <div className="h-4 w-px bg-white/10" />

          {/* Quick exhibit selector pills */}
          <div className="flex items-center gap-1 overflow-x-auto pr-1">
            {ARTIFACTS.map((art) => {
              const selected = activeArtifactId === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => selectArtifact(selected ? null : art.id)}
                  title={`${art.code} ${art.name}`}
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs transition active:scale-95 ${
                    selected
                      ? 'bg-white/15 text-amber-200 ring-1 ring-amber-400/40'
                      : 'text-stone-300 hover:bg-white/8 hover:text-stone-100'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: art.accentColor }}
                  />
                  <span className="font-mono text-[11px]">{art.order}</span>
                  <span className="hidden max-w-[76px] truncate lg:inline">
                    {art.name.slice(0, 5)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
