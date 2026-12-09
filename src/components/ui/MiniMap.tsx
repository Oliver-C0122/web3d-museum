import { useEffect, useRef } from 'react';
import { ARTIFACTS, GALLERY_BOUNDS } from '../../data/artifacts';
import { liveCameraPose, useExhibitionStore } from '../../stores/useExhibitionStore';

const SVG_W = 168;
const SVG_H = 126;
const PAD = 12;

function worldToMap(x: number, z: number): [number, number] {
  const innerW = SVG_W - PAD * 2;
  const innerH = SVG_H - PAD * 2;
  const mx = PAD + ((x + GALLERY_BOUNDS.width * 0.5) / GALLERY_BOUNDS.width) * innerW;
  const my = PAD + ((z + GALLERY_BOUNDS.depth * 0.5) / GALLERY_BOUNDS.depth) * innerH;
  return [mx, my];
}

/**
 * Interactive 2D architectural floorplan of the 108㎡ hall.
 * Camera indicator updates at 60fps via rAF directly on the SVG <g> transform (zero React re-renders).
 */
export function MiniMap() {
  const showMiniMap = useExhibitionStore((s) => s.showMiniMap);
  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const selectArtifact = useExhibitionStore((s) => s.selectArtifact);
  const camMarkerRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!showMiniMap) return;
    let rafId = 0;

    const tick = () => {
      if (camMarkerRef.current) {
        const [mx, my] = worldToMap(liveCameraPose.x, liveCameraPose.z);
        const deg = (liveCameraPose.yaw * 180) / Math.PI;
        camMarkerRef.current.setAttribute(
          'transform',
          `translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${deg.toFixed(1)})`
        );
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [showMiniMap]);

  if (!showMiniMap) return null;

  return (
    <div className="pointer-events-auto fixed bottom-20 left-3 z-20 overflow-hidden rounded-2xl border border-white/12 bg-[#101218]/82 p-2.5 shadow-xl backdrop-blur-xl sm:bottom-5 sm:left-5">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <span className="text-[10px] font-medium tracking-[0.16em] text-stone-400">
          展厅平面导览 · 108㎡
        </span>
        <span className="font-mono text-[9px] text-amber-300/80">N ↑</span>
      </div>

      <svg
        width={SVG_W}
        height={SVG_H}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="block rounded-xl bg-[#0a0c10]"
      >
        {/* Outer architectural gallery perimeter */}
        <rect
          x={PAD}
          y={PAD}
          width={SVG_W - PAD * 2}
          height={SVG_H - PAD * 2}
          rx={3}
          fill="#12151d"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth={1.2}
        />

        {/* North apse niche outline */}
        <rect
          x={SVG_W * 0.5 - 20}
          y={PAD}
          width={40}
          height={10}
          fill="rgba(212,163,74,0.12)"
          stroke="rgba(212,163,74,0.3)"
          strokeWidth={0.8}
        />

        {/* Central dais */}
        <rect
          x={SVG_W * 0.5 - 14}
          y={worldToMap(0, -0.35)[1] - 14}
          width={28}
          height={28}
          rx={2}
          fill="rgba(255,255,255,0.03)"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth={0.8}
        />

        {/* South viewing bench */}
        <rect
          x={SVG_W * 0.5 - 12}
          y={worldToMap(0, 2.95)[1] - 3}
          width={24}
          height={6}
          rx={1.5}
          fill="rgba(255,255,255,0.12)"
        />

        {/* 6 clickable exhibit markers */}
        {ARTIFACTS.map((art) => {
          const [mx, my] = worldToMap(art.pedestal.position[0], art.pedestal.position[2]);
          const isSelected = activeArtifactId === art.id;
          return (
            <g
              key={art.id}
              transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)})`}
              onClick={() => selectArtifact(art.id)}
              className="cursor-pointer"
            >
              <title>{`${art.code} ${art.name}`}</title>
              {isSelected && (
                <circle r={10} fill="rgba(245,197,99,0.22)" stroke="#f5c563" strokeWidth={0.9} />
              )}
              <circle
                r={6.5}
                fill={isSelected ? '#f5c563' : '#1b1f2a'}
                stroke={art.accentColor}
                strokeWidth={1.2}
              />
              <text
                y={2.8}
                textAnchor="middle"
                fontSize={7.5}
                fontWeight={600}
                fill={isSelected ? '#0b0c10' : '#e7e5e4'}
                style={{ fontFamily: 'ui-monospace, monospace' }}
              >
                {art.order}
              </text>
            </g>
          );
        })}

        {/* Live camera position & viewing cone */}
        <g ref={camMarkerRef} transform={`translate(${SVG_W / 2}, ${SVG_H - 22})`}>
          <path
            d="M 0 0 L -9 -18 A 18 18 0 0 1 9 -18 Z"
            fill="rgba(245, 197, 99, 0.25)"
          />
          <circle r={3.5} fill="#fbbf24" stroke="#0b0c10" strokeWidth={1.2} />
        </g>
      </svg>
    </div>
  );
}
