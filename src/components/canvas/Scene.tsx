import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { ARTIFACTS, ENTRANCE_CAMERA } from '../../data/artifacts';
import { useDeviceTier } from '../../hooks/useDeviceTier';
import { useWebGLContextGuard } from '../../hooks/useWebGLContextGuard';
import { useExhibitionStore } from '../../stores/useExhibitionStore';
import { clearAllModelCaches } from '../../utils/decoders';
import { ArtifactModel } from './ArtifactModel';
import { CameraRig } from './CameraRig';
import { HotspotsProjector } from './Hotspots';
import { Lights } from './Lights';
import { MuseumRoom } from './MuseumRoom';
import { PerfSampler } from './PerfMonitor';

export function Scene() {
  const device = useDeviceTier();
  const bindContextGuard = useWebGLContextGuard();
  const showPerf = useExhibitionStore((s) => s.showPerf);
  const setLoadProgress = useExhibitionStore((s) => s.setLoadProgress);

  const progressMapRef = useRef<Record<string, number>>({});
  const loadedIdsRef = useRef<Set<string>>(new Set());
  const cleanupGuardRef = useRef<(() => void) | null>(null);
  const [heroShadowNonce, setHeroShadowNonce] = useState(0);

  const updateAggregateProgress = useCallback(
    (label?: string) => {
      const total = ARTIFACTS.length;
      let sum = 0;
      for (const art of ARTIFACTS) {
        sum += progressMapRef.current[art.id] ?? 0;
      }
      const loaded = loadedIdsRef.current.size;
      const percent = Math.min(100, Math.round((sum / total) * 100));
      const heroReady = loadedIdsRef.current.has('phoenix-crown');
      const allReady = loaded >= total;

      setLoadProgress({
        loaded,
        total,
        percent: allReady ? 100 : percent,
        currentItem: label ?? (allReady ? '展厅加载完成' : '加载馆藏数字文物...'),
        ready: allReady || (heroReady && percent >= 85),
      });
    },
    [setLoadProgress]
  );

  const handleArtifactProgress = useCallback(
    (id: string, ratio: number) => {
      progressMapRef.current[id] = Math.max(progressMapRef.current[id] ?? 0, ratio);
      const art = ARTIFACTS.find((a) => a.id === id);
      updateAggregateProgress(art ? `正在加载：${art.name}` : undefined);
    },
    [updateAggregateProgress]
  );

  const handleArtifactLoaded = useCallback(
    (id: string) => {
      loadedIdsRef.current.add(id);
      progressMapRef.current[id] = 1;
      if (id === 'phoenix-crown') {
        setHeroShadowNonce((n) => n + 1);
      }
      updateAggregateProgress();
    },
    [updateAggregateProgress]
  );

  useEffect(() => {
    return () => {
      cleanupGuardRef.current?.();
      clearAllModelCaches();
    };
  }, []);

  return (
    <div className="relative h-full w-full touch-none">
      <Canvas
        shadows="soft"
        dpr={device.dpr}
        camera={{
          fov: device.isMobile ? 52 : 44,
          near: 0.08,
          far: 45,
          position: ENTRANCE_CAMERA.position,
        }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          alpha: false,
          stencil: false,
          toneMapping: THREE.AgXToneMapping,
          toneMappingExposure: 1.03,
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          // Static one-shot 2048px hero shadow map: 0 shadow draw calls & 0.00ms cost after initial bake!
          gl.shadowMap.autoUpdate = false;
          gl.shadowMap.needsUpdate = true;
          cleanupGuardRef.current?.();
          cleanupGuardRef.current = bindContextGuard(gl.domElement);
        }}
      >
        <color attach="background" args={['#090a0e']} />
        <fog attach="fog" args={['#090a0e', 12, 24]} />

        <Lights
          enableHeroShadows={device.tier !== 'low'}
          heroShadowNonce={heroShadowNonce}
        />

        <MuseumRoom
          maxAnisotropy={device.maxAnisotropy}
          enableVitrineGlass={device.enableVitrineGlass}
        />

        {ARTIFACTS.map((artifact) => (
          <ArtifactModel
            key={artifact.id}
            artifact={artifact}
            onLoaded={handleArtifactLoaded}
            onProgress={handleArtifactProgress}
          />
        ))}

        <CameraRig />
        <HotspotsProjector />
        {showPerf && <PerfSampler />}
      </Canvas>
      {/* Subtle museum optical lens vignette framing the chiaroscuro exhibition viewport */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(0,0,0,0) 56%, rgba(4,5,9,0.28) 100%)',
        }}
      />
    </div>
  );
}
