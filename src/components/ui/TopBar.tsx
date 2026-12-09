import { Activity, Compass, Map as MapIcon, RotateCcw } from 'lucide-react';
import { useExhibitionStore, type CameraMode } from '../../stores/useExhibitionStore';

const MODE_LABELS: Record<CameraMode, string> = {
  roam: '自由漫游',
  focus: '展品特写',
  overview: '全馆鸟瞰',
  tour: '路线导览',
};

export function TopBar() {
  const mode = useExhibitionStore((s) => s.mode);
  const showMiniMap = useExhibitionStore((s) => s.showMiniMap);
  const showPerf = useExhibitionStore((s) => s.showPerf);
  const enterOverview = useExhibitionStore((s) => s.enterOverview);
  const resetEntrance = useExhibitionStore((s) => s.resetEntrance);
  const toggleMiniMap = useExhibitionStore((s) => s.toggleMiniMap);
  const togglePerf = useExhibitionStore((s) => s.togglePerf);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4">
      {/* Left: Museum title + live mode badge */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-[#101218]/78 px-3 py-2 backdrop-blur-md sm:gap-3 sm:px-3.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/35 bg-amber-400/10">
          <div className="h-2.5 w-2.5 rotate-45 border border-amber-300" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="whitespace-nowrap text-xs font-medium tracking-[0.1em] text-stone-100 sm:text-sm sm:tracking-[0.12em]">
              云端博物
            </span>
            <span className="whitespace-nowrap rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-amber-300">
              {MODE_LABELS[mode]}
            </span>
          </div>
          <p className="hidden text-[10px] tracking-[0.12em] text-stone-400 sm:block">
            历代瑰宝数字典藏馆 · 6 件馆藏珍品
          </p>
        </div>
      </div>

      {/* Right: Camera & QA controls */}
      <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#101218]/78 p-1.5 backdrop-blur-md">
        <button
          type="button"
          onClick={resetEntrance}
          title="回到展厅入口视角"
          className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-stone-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">入口</span>
        </button>

        <button
          type="button"
          onClick={() => (mode === 'overview' ? resetEntrance() : enterOverview())}
          title="切换全馆鸟瞰视角"
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs transition active:scale-95 ${
            mode === 'overview'
              ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40'
              : 'text-stone-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">全馆</span>
        </button>

        <button
          type="button"
          onClick={toggleMiniMap}
          title="展开/收起平面导览图"
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs transition active:scale-95 ${
            showMiniMap
              ? 'bg-white/12 text-stone-100'
              : 'text-stone-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">平面图</span>
        </button>

        <button
          type="button"
          onClick={togglePerf}
          title="QA 性能监控面板（Draw Calls / FPS / 显存）"
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs transition active:scale-95 ${
            showPerf
              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
              : 'text-stone-400 hover:bg-white/10 hover:text-stone-200'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          <span className="hidden md:inline">QA</span>
        </button>
      </div>
    </header>
  );
}
