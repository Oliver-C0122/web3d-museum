import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ENTRANCE_CAMERA,
  GALLERY_BOUNDS,
  OVERVIEW_CAMERA,
  getArtifactById,
  getArtifactFocusPose,
  getHotspotFocusPose,
} from '../../data/artifacts';
import { liveCameraPose, useExhibitionStore } from '../../stores/useExhibitionStore';

const TOUR_DWELL_SECONDS = 7.5;
const TRANSITION_DURATION_MS = 820;

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

/**
 * Touch-friendly damped camera rig built on OrbitControls.
 * Supports:
 * - Single-finger drag / mouse orbit rotation + pinch-zoom (zero nauseating virtual joysticks)
 * - Click-floor smooth glide teleportation
 * - Frame-rate-independent smooth cubic transitions for exhibit focus, hotspot push-in & overview
 * - Desktop drawer-aware projection centering (PerspectiveCamera.setViewOffset) so focused
 *   artifacts sit cleanly in the unobstructed center-left gallery area
 * - One-click guided tour auto-advancement (pauses immediately when user takes manual control)
 * - Strict zero-GC allocation inside useFrame!
 */
export function CameraRig() {
  const { camera, gl, size } = useThree();

  const mode = useExhibitionStore((s) => s.mode);
  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const activeHotspotId = useExhibitionStore((s) => s.activeHotspotId);
  const teleportTarget = useExhibitionStore((s) => s.teleportTarget);
  const teleportNonce = useExhibitionStore((s) => s.teleportNonce);
  const cameraResetNonce = useExhibitionStore((s) => s.cameraResetNonce);
  const tourPaused = useExhibitionStore((s) => s.tourPaused);
  const stepTour = useExhibitionStore((s) => s.stepTour);

  const controlsRef = useRef<OrbitControls | null>(null);

  // Pre-allocated scratch vectors (zero GC in useFrame!)
  const startPosRef = useRef(new THREE.Vector3(...ENTRANCE_CAMERA.position));
  const startTargetRef = useRef(new THREE.Vector3(...ENTRANCE_CAMERA.target));
  const desiredPosRef = useRef(new THREE.Vector3(...ENTRANCE_CAMERA.position));
  const desiredTargetRef = useRef(new THREE.Vector3(...ENTRANCE_CAMERA.target));
  const lookDirScratchRef = useRef(new THREE.Vector3());

  const transitionStartMsRef = useRef(0);
  const transitioningRef = useRef(false);
  const userInteractingRef = useRef(false);
  const tourElapsedRef = useRef(0);
  const viewOffsetXRef = useRef(0);
  const viewOffsetYRef = useRef(0);

  const beginTransition = (pos: [number, number, number], target: [number, number, number]) => {
    const controls = controlsRef.current;
    if (!controls) return;
    startPosRef.current.copy(camera.position);
    startTargetRef.current.copy(controls.target);
    desiredPosRef.current.set(...pos);
    desiredTargetRef.current.set(...target);
    transitionStartMsRef.current = performance.now();
    transitioningRef.current = true;
  };

  // Initialize OrbitControls once
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.68;
    controls.zoomSpeed = 0.85;
    controls.enablePan = false; // Click floor to move; prevents disorienting mobile drift
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 0.32;
    controls.maxDistance = 6.2;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    camera.position.set(...ENTRANCE_CAMERA.position);
    controls.target.set(...ENTRANCE_CAMERA.target);
    controls.update();

    const onStart = () => {
      userInteractingRef.current = true;
      transitioningRef.current = false;
      tourElapsedRef.current = 0;
    };
    const onEnd = () => {
      userInteractingRef.current = false;
    };

    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    controlsRef.current = controls;

    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      controls.dispose();
      controlsRef.current = null;
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.clearViewOffset();
      }
    };
  }, [camera, gl]);

  // React to mode / artifact / hotspot / reset changes
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (mode === 'overview') {
      controls.minDistance = 2.2;
      controls.maxDistance = 8.8;
      controls.maxPolarAngle = Math.PI * 0.47;
      beginTransition(OVERVIEW_CAMERA.position, OVERVIEW_CAMERA.target);
      return;
    }

    const artifact = getArtifactById(activeArtifactId);
    if (artifact && (mode === 'focus' || mode === 'tour')) {
      const hotspot = activeHotspotId
        ? artifact.hotspots.find((h) => h.id === activeHotspotId)
        : undefined;

      const pose = hotspot
        ? getHotspotFocusPose(artifact, hotspot)
        : getArtifactFocusPose(artifact);

      controls.minDistance = 0.28;
      controls.maxDistance = 2.8;
      controls.maxPolarAngle = Math.PI * 0.56;
      beginTransition(pose.position, pose.target);
      tourElapsedRef.current = 0;
      return;
    }

    if (mode === 'roam' && !teleportTarget) {
      controls.minDistance = 0.6;
      controls.maxDistance = 6.2;
      controls.maxPolarAngle = Math.PI * 0.485;
      beginTransition(ENTRANCE_CAMERA.position, ENTRANCE_CAMERA.target);
    }
  }, [mode, activeArtifactId, activeHotspotId, cameraResetNonce, teleportTarget]);

  // React to floor-click smooth glide teleportation
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !teleportTarget || teleportNonce === 0) return;

    const [tx, , tz] = teleportTarget;
    lookDirScratchRef.current.subVectors(controls.target, camera.position);
    lookDirScratchRef.current.y = 0;
    if (lookDirScratchRef.current.lengthSq() < 0.05) {
      lookDirScratchRef.current.set(-tx, 0, -0.35 - tz);
    }
    if (lookDirScratchRef.current.lengthSq() < 0.05) {
      lookDirScratchRef.current.set(0, 0, -1);
    }
    lookDirScratchRef.current.normalize();

    controls.minDistance = 0.65;
    controls.maxDistance = 5.4;
    controls.maxPolarAngle = Math.PI * 0.485;
    beginTransition(
      [tx, GALLERY_BOUNDS.eyeHeight, tz],
      [tx + lookDirScratchRef.current.x * 1.9, 1.22, tz + lookDirScratchRef.current.z * 1.9]
    );
  }, [teleportTarget, teleportNonce, camera]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const dt = Math.min(delta, 0.05);

    // Smoothly offset projection center so focused exhibits never hide behind
    // desktop right-side ArtifactDrawer OR mobile bottom-sheet ArtifactDrawer!
    if (camera instanceof THREE.PerspectiveCamera && size.width > 0 && size.height > 0) {
      const hasDrawer = Boolean(activeArtifactId) && (mode === 'focus' || mode === 'tour');
      const isDesktop = size.width >= 768;
      const targetOffsetX = hasDrawer && isDesktop ? Math.min(148, size.width * 0.115) : 0;
      const targetOffsetY = hasDrawer && !isDesktop ? Math.min(145, size.height * 0.165) : 0;

      const diffX = targetOffsetX - viewOffsetXRef.current;
      const diffY = targetOffsetY - viewOffsetYRef.current;
      const step = Math.min(1, 0.22 + dt * 8);

      if (Math.abs(diffX) > 0.4 || Math.abs(diffY) > 0.4) {
        viewOffsetXRef.current += diffX * step;
        viewOffsetYRef.current += diffY * step;
        camera.setViewOffset(
          size.width,
          size.height,
          viewOffsetXRef.current,
          viewOffsetYRef.current,
          size.width,
          size.height
        );
      } else if (targetOffsetX === 0 && targetOffsetY === 0) {
        if (viewOffsetXRef.current !== 0 || viewOffsetYRef.current !== 0) {
          viewOffsetXRef.current = 0;
          viewOffsetYRef.current = 0;
          camera.clearViewOffset();
        }
      } else {
        viewOffsetXRef.current = targetOffsetX;
        viewOffsetYRef.current = targetOffsetY;
        camera.setViewOffset(
          size.width,
          size.height,
          viewOffsetXRef.current,
          viewOffsetYRef.current,
          size.width,
          size.height
        );
      }
    }

    // Wall-clock cubic ease-out transition (consistent timing on both 60fps & low-FPS devices)
    if (transitioningRef.current && !userInteractingRef.current) {
      const elapsed = performance.now() - transitionStartMsRef.current;
      const rawT = Math.min(1, Math.max(0, elapsed / TRANSITION_DURATION_MS));
      const eased = easeOutCubic(rawT);

      camera.position.lerpVectors(startPosRef.current, desiredPosRef.current, eased);
      controls.target.lerpVectors(startTargetRef.current, desiredTargetRef.current, eased);

      if (rawT >= 1) {
        camera.position.copy(desiredPosRef.current);
        controls.target.copy(desiredTargetRef.current);
        transitioningRef.current = false;
      }
    }

    // Gentle orbital drift during active guided tour once camera settles
    if (mode === 'tour' && !tourPaused && !userInteractingRef.current && !transitioningRef.current) {
      tourElapsedRef.current += dt;
      const offsetX = camera.position.x - controls.target.x;
      const offsetZ = camera.position.z - controls.target.z;
      const angle = 0.14 * dt;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      camera.position.x = controls.target.x + offsetX * cos - offsetZ * sin;
      camera.position.z = controls.target.z + offsetX * sin + offsetZ * cos;

      if (tourElapsedRef.current >= TOUR_DWELL_SECONDS) {
        tourElapsedRef.current = 0;
        stepTour(1);
      }
    }

    controls.update();

    // Clamp camera safely inside architectural gallery interior
    const halfW = GALLERY_BOUNDS.width * 0.5 - 0.34;
    const halfD = GALLERY_BOUNDS.depth * 0.5 - 0.12;
    camera.position.x = Math.max(-halfW, Math.min(halfW, camera.position.x));
    camera.position.z = Math.max(-halfD, Math.min(halfD, camera.position.z));
    camera.position.y = Math.max(0.55, Math.min(GALLERY_BOUNDS.height - 0.36, camera.position.y));

    // Zero-GC shared telemetry for 2D MiniMap
    liveCameraPose.x = camera.position.x;
    liveCameraPose.y = camera.position.y;
    liveCameraPose.z = camera.position.z;
    lookDirScratchRef.current.subVectors(controls.target, camera.position);
    liveCameraPose.yaw = Math.atan2(lookDirScratchRef.current.x, -lookDirScratchRef.current.z);
  });

  return null;
}
