import { useEffect } from 'react';
import { Scene } from './components/canvas/Scene';
import { ArtifactDrawer } from './components/ui/ArtifactDrawer';
import { HotspotsOverlay } from './components/ui/HotspotsOverlay';
import { LoadingScreen } from './components/ui/LoadingScreen';
import { MiniMap } from './components/ui/MiniMap';
import { PerfHUD } from './components/ui/PerfHUD';
import { TourControls } from './components/ui/TourControls';
import { TopBar } from './components/ui/TopBar';
import { WebGLFallback } from './components/ui/WebGLFallback';
import { useExhibitionStore } from './stores/useExhibitionStore';

export default function App() {
  // Keyboard shortcuts for desktop visitors & QA testers (Esc back, Space tour pause, M map, P perf)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const store = useExhibitionStore.getState();
      if (e.key === 'Escape') {
        if (store.activeHotspotId) {
          store.selectHotspot(null);
        } else if (store.activeArtifactId) {
          store.selectArtifact(null);
        } else if (store.mode === 'overview') {
          store.resetEntrance();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        store.toggleMiniMap();
      } else if (e.key === 'p' || e.key === 'P') {
        store.togglePerf();
      } else if (e.key === ' ' && store.mode === 'tour') {
        e.preventDefault();
        store.toggleTourPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#0b0c10]">
      {/* Pure 3D WebGL Museum Scene */}
      <Scene />

      {/* 2D Projected Spatial Badges & 3D Hotspot Pins */}
      <HotspotsOverlay />

      {/* 2D Editorial UI Overlays */}
      <TopBar />
      <PerfHUD />
      <ArtifactDrawer />
      <MiniMap />
      <TourControls />
      <LoadingScreen />
      <WebGLFallback />
    </main>
  );
}
