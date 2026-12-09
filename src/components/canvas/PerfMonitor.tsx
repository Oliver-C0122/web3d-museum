import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerfTelemetry } from '../../stores/useExhibitionStore';

/**
 * Shared mutable telemetry written by PerfSampler inside Canvas and displayed
 * by PerfHUD outside Canvas (zero per-frame React state updates).
 */
export const livePerfTelemetry: PerfTelemetry = {
  fps: 60,
  frameMs: 16.6,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
};

/**
 * Lightweight QA telemetry sampler mirroring r3f-perf counters
 * (Draw Calls, Triangles, Geometries, Textures, Rolling FPS).
 */
export function PerfSampler() {
  const { gl } = useThree();
  const framesRef = useRef(0);
  const accumTimeRef = useRef(0);

  useFrame((_, delta) => {
    framesRef.current += 1;
    accumTimeRef.current += delta;

    if (accumTimeRef.current >= 0.25) {
      const fps = Math.round(framesRef.current / accumTimeRef.current);
      const frameMs = (accumTimeRef.current / framesRef.current) * 1000;
      livePerfTelemetry.fps = fps;
      livePerfTelemetry.frameMs = frameMs;
      livePerfTelemetry.drawCalls = gl.info.render.calls;
      livePerfTelemetry.triangles = gl.info.render.triangles;
      livePerfTelemetry.geometries = gl.info.memory.geometries;
      livePerfTelemetry.textures = gl.info.memory.textures;
      framesRef.current = 0;
      accumTimeRef.current = 0;
    }
  });

  return null;
}
