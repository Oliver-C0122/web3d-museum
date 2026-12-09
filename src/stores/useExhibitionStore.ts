import { create } from 'zustand';
import { ARTIFACTS, type Vec3 } from '../data/artifacts';

export type CameraMode = 'roam' | 'focus' | 'overview' | 'tour';
export type QualityTier = 'high' | 'medium' | 'low';

export interface LoadProgressState {
  loaded: number;
  total: number;
  percent: number;
  currentItem: string;
  ready: boolean;
}

export interface PerfTelemetry {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

/**
 * Zero-GC mutable telemetry shared between CameraRig (writes in useFrame)
 * and MiniMap (reads via rAF) so 60fps camera motion never triggers React setState!
 */
export const liveCameraPose = {
  x: 0,
  y: 1.66,
  z: 3.65,
  yaw: 0,
};

interface ExhibitionState {
  mode: CameraMode;
  activeArtifactId: string | null;
  activeHotspotId: string | null;
  hoveredArtifactId: string | null;

  teleportTarget: Vec3 | null;
  teleportNonce: number;
  cameraResetNonce: number;

  tourIndex: number;
  tourPaused: boolean;

  showMiniMap: boolean;
  showPerf: boolean;
  showControlsHint: boolean;

  qualityTier: QualityTier;
  contextLost: boolean;
  loadProgress: LoadProgressState;

  // Actions
  selectArtifact: (id: string | null) => void;
  selectHotspot: (hotspotId: string | null) => void;
  setHoveredArtifact: (id: string | null) => void;
  teleportTo: (point: Vec3) => void;
  enterOverview: () => void;
  resetEntrance: () => void;

  startTour: () => void;
  stopTour: () => void;
  toggleTourPause: () => void;
  stepTour: (delta: number) => void;
  goToTourStop: (index: number) => void;

  toggleMiniMap: () => void;
  togglePerf: () => void;
  dismissControlsHint: () => void;

  setQualityTier: (tier: QualityTier) => void;
  setContextLost: (lost: boolean) => void;
  setLoadProgress: (patch: Partial<LoadProgressState>) => void;
}

const initialPerf =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('perf') === '1';

export const useExhibitionStore = create<ExhibitionState>((set, get) => ({
  mode: 'roam',
  activeArtifactId: null,
  activeHotspotId: null,
  hoveredArtifactId: null,

  teleportTarget: null,
  teleportNonce: 0,
  cameraResetNonce: 0,

  tourIndex: 0,
  tourPaused: false,

  showMiniMap: typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  showPerf: initialPerf,
  showControlsHint: true,

  qualityTier: 'high',
  contextLost: false,
  loadProgress: {
    loaded: 0,
    total: 1,
    percent: 0,
    currentItem: '初始化展厅环境...',
    ready: false,
  },

  selectArtifact: (id) => {
    if (!id) {
      set({
        activeArtifactId: null,
        activeHotspotId: null,
        mode: 'roam',
      });
      return;
    }
    set({
      activeArtifactId: id,
      activeHotspotId: null,
      mode: 'focus',
      showControlsHint: false,
    });
  },

  selectHotspot: (hotspotId) => {
    set({ activeHotspotId: hotspotId });
  },

  setHoveredArtifact: (id) => {
    if (get().hoveredArtifactId !== id) {
      set({ hoveredArtifactId: id });
    }
  },

  teleportTo: (point) => {
    set((s) => ({
      mode: 'roam',
      activeArtifactId: null,
      activeHotspotId: null,
      teleportTarget: point,
      teleportNonce: s.teleportNonce + 1,
      showControlsHint: false,
    }));
  },

  enterOverview: () => {
    set((s) => ({
      mode: 'overview',
      activeArtifactId: null,
      activeHotspotId: null,
      cameraResetNonce: s.cameraResetNonce + 1,
      showControlsHint: false,
    }));
  },

  resetEntrance: () => {
    set((s) => ({
      mode: 'roam',
      activeArtifactId: null,
      activeHotspotId: null,
      teleportTarget: null,
      cameraResetNonce: s.cameraResetNonce + 1,
    }));
  },

  startTour: () => {
    const first = ARTIFACTS[0];
    set({
      mode: 'tour',
      tourIndex: 0,
      tourPaused: false,
      activeArtifactId: first.id,
      activeHotspotId: null,
      showControlsHint: false,
    });
  },

  stopTour: () => {
    set({
      mode: get().activeArtifactId ? 'focus' : 'roam',
      tourPaused: false,
    });
  },

  toggleTourPause: () => {
    set((s) => ({ tourPaused: !s.tourPaused }));
  },

  stepTour: (delta) => {
    const { tourIndex } = get();
    const nextIdx = (tourIndex + delta + ARTIFACTS.length) % ARTIFACTS.length;
    set({
      mode: 'tour',
      tourIndex: nextIdx,
      activeArtifactId: ARTIFACTS[nextIdx].id,
      activeHotspotId: null,
    });
  },

  goToTourStop: (index) => {
    const clamped = Math.max(0, Math.min(ARTIFACTS.length - 1, index));
    set({
      mode: 'tour',
      tourIndex: clamped,
      activeArtifactId: ARTIFACTS[clamped].id,
      activeHotspotId: null,
    });
  },

  toggleMiniMap: () => set((s) => ({ showMiniMap: !s.showMiniMap })),
  togglePerf: () => set((s) => ({ showPerf: !s.showPerf })),
  dismissControlsHint: () => set({ showControlsHint: false }),

  setQualityTier: (qualityTier) => set({ qualityTier }),
  setContextLost: (contextLost) => set({ contextLost }),

  setLoadProgress: (patch) =>
    set((s) => ({
      loadProgress: { ...s.loadProgress, ...patch },
    })),
}));
