import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

const HDR_URL = `${import.meta.env.BASE_URL}hdr/museum_studio_1k.hdr`;

/**
 * Loads the local 1K Radiance HDRI environment map via RGBELoader + PMREMGenerator
 * for realistic metallic gold, bronze patina, jade sheen and glazed porcelain reflections.
 * Strictly disposes PMREM render targets & source textures on unmount.
 */
export function Lights() {
  const { gl, scene } = useThree();
  const setLoadProgress = useExhibitionStore((s) => s.setLoadProgress);

  useEffect(() => {
    let disposed = false;
    let envRT: THREE.WebGLRenderTarget | null = null;
    let rawTex: THREE.DataTexture | null = null;

    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const loader = new RGBELoader();
    loader.setDataType(THREE.HalfFloatType);

    setLoadProgress({ currentItem: '加载 1K 展厅环境光贴图 (HDRI)...' });

    loader.load(
      HDR_URL,
      (texture) => {
        if (disposed) {
          texture.dispose();
          pmrem.dispose();
          return;
        }
        rawTex = texture;
        texture.mapping = THREE.EquirectangularReflectionMapping;
        envRT = pmrem.fromEquirectangular(texture);
        scene.environment = envRT.texture;
        // Free intermediate equirectangular texture immediately to save mobile GPU RAM
        texture.dispose();
        rawTex = null;
        pmrem.dispose();
      },
      undefined,
      (err) => {
        console.warn('[Lights] Failed to load local HDRI, falling back to key lights:', err);
        pmrem.dispose();
      }
    );

    return () => {
      disposed = true;
      if (scene.environment && envRT && scene.environment === envRT.texture) {
        scene.environment = null;
      }
      if (envRT) envRT.dispose();
      if (rawTex) rawTex.dispose();
    };
  }, [gl, scene, setLoadProgress]);

  return (
    <>
      {/* Restrained chiaroscuro museum ambient fill so dark lacquer, gold and jade retain deep rich contrast */}
      <hemisphereLight args={['#f0e4d0', '#121318', 0.3]} />

      {/* Warm gallery key illumination (3400K museum halogen feel, crisp modeling without washing out colors) */}
      <directionalLight
        position={[3.4, 4.3, 2.9]}
        intensity={1.25}
        color="#ffedd4"
      />

      {/* Cool subtle architectural rim separation on opposite flank */}
      <directionalLight
        position={[-4.2, 3.5, -2.6]}
        intensity={0.48}
        color="#bcd5fa"
      />

      {/* Focused warm museum spotlight highlighting the Nine-Dragon Phoenix Crown */}
      <pointLight
        position={[0.25, 3.1, 0.55]}
        intensity={4.2}
        distance={6.2}
        decay={2}
        color="#ffe4bc"
      />

      {/* Warm alcove accent spotlight framing the Tang Gilt Censer */}
      <pointLight
        position={[0, 2.95, -3.0]}
        intensity={2.8}
        distance={5.0}
        decay={2}
        color="#ffe0ae"
      />
    </>
  );
}
