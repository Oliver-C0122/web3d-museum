import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { ArtifactItem } from '../../data/artifacts';
import { useExhibitionStore } from '../../stores/useExhibitionStore';
import { loadArtifactGLB, releaseArtifactGLB } from '../../utils/decoders';
import { ContactShadowPlane } from './ContactShadowPlane';

interface ArtifactModelProps {
  artifact: ArtifactItem;
  onLoaded: (id: string) => void;
  onProgress: (id: string, ratio: number) => void;
}

export function ArtifactModel({ artifact, onLoaded, onProgress }: ArtifactModelProps) {
  const { gl } = useThree();
  const [modelGroup, setModelGroup] = useState<THREE.Group | null>(null);
  const [loadError, setLoadError] = useState(false);

  const activeArtifactId = useExhibitionStore((s) => s.activeArtifactId);
  const hoveredArtifactId = useExhibitionStore((s) => s.hoveredArtifactId);
  const qualityTier = useExhibitionStore((s) => s.qualityTier);
  const selectArtifact = useExhibitionStore((s) => s.selectArtifact);
  const setHoveredArtifact = useExhibitionStore((s) => s.setHoveredArtifact);

  const hasMobileLod = Boolean(artifact.mobileModelUrl);
  const resolvedUrl =
    qualityTier === 'low' && artifact.mobileModelUrl
      ? artifact.mobileModelUrl
      : artifact.modelUrl;
  const enableHighShader = hasMobileLod ? qualityTier !== 'low' : true;

  const isActive = activeArtifactId === artifact.id;
  const isHovered = hoveredArtifactId === artifact.id;

  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloMeshRef = useRef<THREE.Mesh>(null);
  const pointerDownRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);

    loadArtifactGLB(
      resolvedUrl,
      gl,
      (ratio) => {
        if (!cancelled) onProgress(artifact.id, ratio);
      },
      enableHighShader
    )
      .then((group) => {
        if (cancelled) {
          releaseArtifactGLB(resolvedUrl, enableHighShader);
          return;
        }
        setModelGroup(group);
        onProgress(artifact.id, 1);
        onLoaded(artifact.id);
      })
      .catch((err) => {
        console.error(`[ArtifactModel] Failed to load ${artifact.id}:`, err);
        if (!cancelled) {
          setLoadError(true);
          onProgress(artifact.id, 1);
          onLoaded(artifact.id);
        }
      });

    return () => {
      cancelled = true;
      setModelGroup(null);
      releaseArtifactGLB(resolvedUrl, enableHighShader);
    };
  }, [artifact.id, resolvedUrl, enableHighShader, gl, onLoaded, onProgress]);

  // Smooth zero-GC glow pulse on the pedestal selection ring
  useFrame((state, delta) => {
    if (!haloMatRef.current || !haloMeshRef.current) return;
    const dt = Math.min(delta, 0.05);
    const targetOpacity = isActive ? 0.62 : isHovered ? 0.42 : 0.12;
    haloMatRef.current.opacity +=
      (targetOpacity - haloMatRef.current.opacity) * (1 - Math.exp(-8 * dt));

    if (isActive) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 2.4) * 0.018;
      haloMeshRef.current.scale.set(pulse, pulse, 1);
    } else {
      haloMeshRef.current.scale.set(1, 1, 1);
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownRef.current.x = e.clientX;
    pointerDownRef.current.y = e.clientY;
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const dx = e.clientX - pointerDownRef.current.x;
    const dy = e.clientY - pointerDownRef.current.y;
    if (Math.hypot(dx, dy) > 8) return;
    selectArtifact(artifact.id);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHoveredArtifact(artifact.id);
    document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = () => {
    setHoveredArtifact(null);
    document.body.style.cursor = 'auto';
  };

  const [px, py, pz] = artifact.pedestal.position;
  const plinthTopY = py + artifact.pedestal.height;
  const ringRadius = Math.min(artifact.pedestal.width, artifact.pedestal.depth) * 0.41;

  return (
    <group
      name={`Artifact_${artifact.id}`}
      position={[px, plinthTopY, pz]}
      rotation={[0, artifact.pedestal.yaw, 0]}
    >
      {/* Baked soft contact shadow right on the exhibition plinth top */}
      <ContactShadowPlane radius={ringRadius * 0.92} opacity={0.85} />

      {/* Subtle architectural selection/hover ring around the artifact base */}
      <mesh
        ref={haloMeshRef}
        position={[0, 0.005, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <ringGeometry args={[ringRadius * 0.88, ringRadius * 0.93, 48]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color={artifact.accentColor}
          transparent
          opacity={0.12}
          depthWrite={false}
        />
      </mesh>

      {/* Loaded, normalized & auto-instanced GLB artifact */}
      {modelGroup && (
        <primitive
          object={modelGroup}
          onPointerDown={handlePointerDown}
          onClick={handleClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        />
      )}

      {/* Generous invisible hit envelope so thin crown ornaments are effortless to tap on mobile */}
      {!isActive && (
        <mesh
          position={[0, artifact.modelHeight * 0.5, 0]}
          onPointerDown={handlePointerDown}
          onClick={handleClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        >
          <cylinderGeometry
            args={[ringRadius * 0.72, ringRadius * 0.78, artifact.modelHeight + 0.08, 16]}
          />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}

      {/* Subtle loading placeholder shimmer while streaming */}
      {!modelGroup && !loadError && (
        <mesh position={[0, artifact.modelHeight * 0.42, 0]} raycast={() => null}>
          <octahedronGeometry args={[0.09, 1]} />
          <meshStandardMaterial
            color={artifact.accentColor}
            wireframe
            transparent
            opacity={0.45}
          />
        </mesh>
      )}
    </group>
  );
}
