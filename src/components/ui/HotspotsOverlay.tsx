import { ARTIFACTS, getArtifactById } from '../../data/artifacts';
import { useExhibitionStore } from '../../stores/useExhibitionStore';
import { exhibitBadgeElements, hotspotPinElements } from '../canvas/Hotspots';

/**
 * Pure 2D DOM layer positioned every frame directly by HotspotsProjector via transform3d.
 * Crisp Retina text, reliable mobile touch hit targets, zero React re-renders per frame.
 */
export function HotspotsOverlay() {
  const mode = useExhibitionStore((s) => s.mode);
  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const activeHotspotId = useExhibitionStore((s) => s.activeHotspotId);
  const hoveredArtifactId = useExhibitionStore((s) => s.hoveredArtifactId);
  const selectArtifact = useExhibitionStore((s) => s.selectArtifact);
  const selectHotspot = useExhibitionStore((s) => s.selectHotspot);

  const activeArtifact = getArtifactById(activeArtifactId);
  const showHotspots = Boolean(activeArtifact && (mode === 'focus' || mode === 'tour'));

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Floating exhibit code badges when roaming or in overview */}
      {ARTIFACTS.map((art) => {
        const isHovered = hoveredArtifactId === art.id;
        return (
          <button
            key={`badge-${art.id}`}
            type="button"
            ref={(el) => {
              if (el) exhibitBadgeElements.set(art.id, el);
              else exhibitBadgeElements.delete(art.id);
            }}
            onClick={() => selectArtifact(art.id)}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className={`group fixed left-0 top-0 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-md transition-colors duration-200 ${
              isHovered
                ? 'border-amber-300/70 bg-[#14161e]/92 text-amber-100 shadow-[0_0_20px_rgba(212,163,74,0.28)]'
                : 'border-white/15 bg-[#0e1016]/72 text-stone-200 hover:border-amber-300/60 hover:text-amber-100'
            }`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: art.accentColor }}
            />
            <span className="font-mono text-[10px] text-amber-300/90">{art.code}</span>
            <span className="max-w-[112px] truncate font-normal tracking-wide">
              {art.name}
            </span>
          </button>
        );
      })}

      {/* 3D spatial detail hotspot pins when inspecting an exhibit */}
      {showHotspots &&
        activeArtifact?.hotspots.map((hs) => {
          const isSelected = activeHotspotId === hs.id;
          return (
            <button
              key={`hs-${hs.id}`}
              type="button"
              ref={(el) => {
                if (el) hotspotPinElements.set(hs.id, el);
                else hotspotPinElements.delete(hs.id);
              }}
              onClick={() => selectHotspot(isSelected ? null : hs.id)}
              style={{ opacity: 0, willChange: 'transform, opacity' }}
              className={`group fixed left-0 top-0 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs shadow-lg backdrop-blur-md transition-colors ${
                isSelected
                  ? 'border-amber-300 bg-amber-400/90 text-stone-950 font-medium shadow-[0_0_24px_rgba(245,197,99,0.5)]'
                  : 'border-amber-300/55 bg-[#12141c]/82 text-amber-100 hover:bg-amber-400/25'
              }`}
            >
              <span className="relative flex h-4 w-4 items-center justify-center rounded-full bg-amber-400/25 font-mono text-[10px]">
                {!isSelected && (
                  <span className="absolute inset-0 animate-ping rounded-full bg-amber-300/40" />
                )}
                <span className="relative">{hs.shortTag}</span>
              </span>
              <span className="whitespace-nowrap tracking-wide">{hs.label}</span>
            </button>
          );
        })}
    </div>
  );
}
