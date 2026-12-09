import { useCallback, useEffect, useRef } from 'react';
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
          toneMappingExposure: 1.0,
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          cleanupGuardRef.current?.();
          cleanupGuardRef.current = bindContextGuard(gl.domElement);
        }}
      >
        <color attach="background" args={['#0c0d11']} />
        <fog attach="fog" args={['#0c0d11', 12, 24]} />

        <Lights />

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
    </div>
  );
}
