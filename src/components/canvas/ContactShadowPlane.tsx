import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

let sharedShadowTexture: THREE.CanvasTexture | null = null;
let sharedShadowRefCount = 0;

/**
 * Generates a soft baked radial contact shadow texture once and shares it across
 * all exhibit pedestals (zero per-frame shadow render pass, minimal WKWebView GPU RAM).
 */
function acquireContactShadowTexture(): THREE.CanvasTexture {
  sharedShadowRefCount += 1;
  if (sharedShadowTexture) return sharedShadowTexture;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.48);
    grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.38, 'rgba(0, 0, 0, 0.44)');
    grad.addColorStop(0.72, 'rgba(0, 0, 0, 0.14)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedShadowTexture = tex;
  return tex;
}

function releaseContactShadowTexture(): void {
  sharedShadowRefCount -= 1;
  if (sharedShadowRefCount <= 0 && sharedShadowTexture) {
    sharedShadowTexture.dispose();
    sharedShadowTexture = null;
    sharedShadowRefCount = 0;
  }
}

interface ContactShadowPlaneProps {
  radius?: number;
  opacity?: number;
  yOffset?: number;
}

export function ContactShadowPlane({
  radius = 0.56,
  opacity = 0.82,
  yOffset = 0.003,
}: ContactShadowPlaneProps) {
  const texture = useMemo(() => acquireContactShadowTexture(), []);

  useEffect(() => {
    return () => {
      releaseContactShadowTexture();
    };
  }, []);

  return (
    <mesh
      position={[0, yOffset, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      raycast={() => null}
    >
      <planeGeometry args={[radius * 2, radius * 2]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        depthWrite={false}
      />
    </mesh>
  );
}
