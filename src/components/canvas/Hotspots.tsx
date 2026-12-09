import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import {
  ARTIFACTS,
  artifactLocalToWorld,
  getArtifactById,
} from '../../data/artifacts';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

/**
 * Shared DOM ref registry populated by the 2D HotspotsOverlay and driven directly
 * from R3F's useFrame via style.transform — giving crisp 60fps Retina 3D pins
 * with ZERO React setState calls per frame!
 */
export const hotspotPinElements = new Map<string, HTMLButtonElement>();
export const exhibitBadgeElements = new Map<string, HTMLButtonElement>();

/**
 * Lives inside <Canvas>. Projects active artifact hotspot coordinates and overview/roam
 * exhibit labels into viewport pixel coordinates every frame with zero heap allocations.
 */
export function HotspotsProjector() {
  const { camera, size } = useThree();
  const mode = useExhibitionStore((s) => s.mode);
  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const activeHotspotId = useExhibitionStore((s) => s.activeHotspotId);

  const scratchVec = useRef(new THREE.Vector3());

  useFrame(() => {
    // Sync camera world matrices after CameraRig updates OrbitControls so 3D pins
    // lock pixel-exact to the rendered frame with zero 1-frame projection lag.
    camera.updateMatrixWorld();

    const halfW = size.width * 0.5;
    const halfH = size.height * 0.5;

    // 1. Project active artifact 3D detail hotspots
    const activeArtifact = getArtifactById(activeArtifactId);
    if (activeArtifact && (mode === 'focus' || mode === 'tour')) {
      const [cx, , cz] = activeArtifact.pedestal.position;
      const camDx = camera.position.x - cx;
      const camDz = camera.position.z - cz;
      const camHorizLen = Math.hypot(camDx, camDz) || 1;

      for (const hs of activeArtifact.hotspots) {
        const el = hotspotPinElements.get(hs.id);
        if (!el) continue;

        // When zoomed into a specific detail hotspot, hide other pins (especially far-side
        // pins that would visually float across the close-up craftwork) for unobstructed viewing!
        if (activeHotspotId && activeHotspotId !== hs.id) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const [wx, wy, wz] = artifactLocalToWorld(activeArtifact, hs.localPosition);

        // Hide hotspots anchored directly on the opposite far hemisphere of the artifact
        // while still keeping side-visible pins (e.g. Bo-bin wings) clickable in front view
        if (!activeHotspotId) {
          const hx = wx - cx;
          const hz = wz - cz;
          const hLen = Math.hypot(hx, hz);
          if (hLen > 0.08) {
            const facingDot = (hx * camDx + hz * camDz) / (hLen * camHorizLen);
            if (facingDot < -0.58) {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              continue;
            }
          }
        }

        scratchVec.current.set(wx, wy, wz);
        scratchVec.current.project(camera);

        const inFront = scratchVec.current.z >= -1 && scratchVec.current.z <= 1;
        const sx = (scratchVec.current.x * 0.5 + 0.5) * size.width;
        const sy = (-scratchVec.current.y * 0.5 + 0.5) * size.height;
        const inView =
          inFront && sx > 24 && sx < size.width - 24 && sy > 56 && sy < size.height - 64;

        if (inView) {
          el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
          el.style.opacity = activeHotspotId === hs.id ? '0.92' : '1';
          el.style.pointerEvents = 'auto';
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }
    }

    // 2. Project floating exhibit nameplate badges in overview / roam mode
    const showBadges = mode === 'overview' || mode === 'roam';
    for (const art of ARTIFACTS) {
      const el = exhibitBadgeElements.get(art.id);
      if (!el) continue;
      if (!showBadges) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const [wx, wy, wz] = artifactLocalToWorld(art, [0, art.modelHeight + 0.22, 0]);
      scratchVec.current.set(wx, wy, wz);
      const dist = camera.position.distanceTo(scratchVec.current);
      scratchVec.current.project(camera);

      const inFront = scratchVec.current.z >= -1 && scratchVec.current.z <= 1;
      const sx = scratchVec.current.x * halfW + halfW;
      const sy = -scratchVec.current.y * halfH + halfH;
      const inView =
        inFront &&
        sx > 48 &&
        sx < size.width - 48 &&
        sy > 68 &&
        sy < size.height - 104 &&
        (mode === 'overview' || dist < 6.8);

      if (inView) {
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        el.style.opacity = mode === 'overview' ? '0.96' : '0.88';
        el.style.pointerEvents = 'auto';
      } else {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }
    }
  });

  return null;
}
