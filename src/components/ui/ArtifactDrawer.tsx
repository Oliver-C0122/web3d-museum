import { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Sparkles,
  X,
} from 'lucide-react';
import { ARTIFACTS, getArtifactById } from '../../data/artifacts';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

export function ArtifactDrawer() {
  const mode = useExhibitionStore((s) => s.mode);
  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const activeHotspotId = useExhibitionStore((s) => s.activeHotspotId);
  const selectArtifact = useExhibitionStore((s) => s.selectArtifact);
  const selectHotspot = useExhibitionStore((s) => s.selectHotspot);
  const stepTour = useExhibitionStore((s) => s.stepTour);

  const [mobileExpanded, setMobileExpanded] = useState(true);

  const artifact = getArtifactById(activeArtifactId);
  if (!artifact || (mode !== 'focus' && mode !== 'tour')) return null;

  const activeHotspot = artifact.hotspots.find((h) => h.id === activeHotspotId);
  const currentIdx = ARTIFACTS.findIndex((a) => a.id === artifact.id);

  const handleStep = (delta: number) => {
    if (mode === 'tour') {
      stepTour(delta);
    } else {
      const next = ARTIFACTS[(currentIdx + delta + ARTIFACTS.length) % ARTIFACTS.length];
      selectArtifact(next.id);
    }
  };

  return (
    <aside
      aria-label="展品详情卡片"
      className={`pointer-events-auto fixed inset-x-3 bottom-[68px] z-20 flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#101218]/86 shadow-2xl backdrop-blur-xl transition-all duration-300 sm:bottom-24 md:inset-x-auto md:bottom-20 md:right-5 md:top-20 md:w-[368px] ${
        mobileExpanded ? 'max-h-[38vh] md:max-h-none' : 'max-h-[66px] md:max-h-none'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: artifact.accentColor }}
            />
            <span className="font-mono text-[11px] tracking-wider text-amber-300/90">
              {artifact.code}
            </span>
            <span className="truncate text-[11px] text-stone-400">{artifact.dynasty}</span>
          </div>
          <h2 className="mt-1 truncate text-base font-medium tracking-wide text-stone-100 sm:text-lg">
            {artifact.name}
          </h2>
          <p className="hidden truncate text-[11px] tracking-wide text-stone-500 sm:block">
            {artifact.englishName}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setMobileExpanded((v) => !v)}
            aria-label={mobileExpanded ? '收起展品简介' : '展开展品简介'}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-400 hover:bg-white/10 hover:text-stone-100 md:hidden"
          >
            {mobileExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => selectArtifact(null)}
            aria-label="关闭展品卡片并返回漫游"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-400 transition hover:bg-white/10 hover:text-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-xs leading-relaxed text-stone-300">
        {/* 3D Hotspot quick-jump chips */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-amber-300/90 uppercase">
              <Crosshair className="h-3.5 w-3.5" />
              3D 细节热点定位
            </span>
            {activeHotspot && (
              <button
                type="button"
                onClick={() => selectHotspot(null)}
                className="text-[11px] text-stone-400 underline decoration-stone-600 underline-offset-2 hover:text-stone-200"
              >
                恢复全器视角
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {artifact.hotspots.map((hs) => {
              const selected = hs.id === activeHotspotId;
              return (
                <button
                  key={hs.id}
                  type="button"
                  onClick={() => selectHotspot(selected ? null : hs.id)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition active:scale-95 ${
                    selected
                      ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                      : 'border-white/12 bg-white/5 text-stone-300 hover:border-amber-400/40 hover:text-amber-100'
                  }`}
                >
                  <span className="font-mono text-[10px] text-amber-300">{hs.shortTag}</span>
                  <span>{hs.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Hotspot Detail Callout */}
        {activeHotspot && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-400/8 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>{activeHotspot.title}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-200">
              {activeHotspot.description}
            </p>
            <p className="mt-2 border-t border-amber-400/20 pt-1.5 text-[11px] text-amber-300/85">
              {activeHotspot.craftNote}
            </p>
          </div>
        )}

        {/* Provenance summary */}
        <p className="text-[13px] leading-6 text-stone-200">{artifact.summary}</p>

        {/* Artifact metadata grid */}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-[11px]">
          <div>
            <span className="text-stone-500">器物类别</span>
            <p className="mt-0.5 text-stone-200">{artifact.category}</p>
          </div>
          <div>
            <span className="text-stone-500">展区位置</span>
            <p className="mt-0.5 text-stone-200">{artifact.collection.split(' · ')[0]}</p>
          </div>
          <div className="col-span-2">
            <span className="text-stone-500">实测尺寸</span>
            <p className="mt-0.5 text-stone-200">{artifact.dimensions}</p>
          </div>
          <div className="col-span-2">
            <span className="text-stone-500">材质工艺</span>
            <p className="mt-0.5 text-stone-200">{artifact.material}</p>
          </div>
        </div>

        {/* Curator notes */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium tracking-wider text-stone-400">策展赏析</p>
          <ul className="space-y-1.5 text-xs text-stone-300">
            {artifact.curatorNotes.map((note, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-400/70" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Footer navigation */}
      <div className="flex items-center justify-between border-t border-white/10 bg-black/25 px-3 py-2.5">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs text-stone-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>上一件</span>
        </button>

        <span className="font-mono text-[11px] text-stone-400">
          {currentIdx + 1} / {ARTIFACTS.length}
        </span>

        <button
          type="button"
          onClick={() => handleStep(1)}
          className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs text-stone-300 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <span>下一件</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
