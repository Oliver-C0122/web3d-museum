import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

const HDR_URL = `${import.meta.env.BASE_URL}hdr/museum_studio_1k.hdr`;

interface LightsProps {
  enableHeroShadows: boolean;
  heroShadowNonce: number;
}

/**
 * Loads the local 1K Radiance HDRI environment map via RGBELoader + PMREMGenerator
 * for realistic metallic gold, bronze patina, jade sheen and glazed porcelain reflections.
 * Pairs with a dedicated static one-shot 2048x2048 shadow-casting museum spotlight tightly
 * framed onto the centerpiece Nine-Dragon Phoenix Crown (~0.45mm shadow texels, 0.00ms/frame).
 */
export function Lights({ enableHeroShadows, heroShadowNonce }: LightsProps) {
  const { gl, scene } = useThree();
  const setLoadProgress = useExhibitionStore((s) => s.setLoadProgress);
  const heroSpotRef = useRef<THREE.SpotLight>(null);

  // Target object centered directly on the Nine-Dragon Phoenix Crown
  const crownTarget = useMemo(() => {
    const t = new THREE.Object3D();
    t.position.set(0, 1.24, -0.35);
    return t;
  }, []);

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

  // Bake static 2048x2048 hero shadow map once after the crown mounts or quality tier switches
  useEffect(() => {
    gl.shadowMap.enabled = true;
    gl.shadowMap.autoUpdate = false;

    if (heroSpotRef.current) {
      heroSpotRef.current.target = crownTarget;
      crownTarget.updateMatrixWorld(true);
      heroSpotRef.current.updateMatrixWorld(true);
    }

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (heroSpotRef.current) {
          crownTarget.updateMatrixWorld(true);
          heroSpotRef.current.shadow.camera.updateProjectionMatrix();
        }
        gl.shadowMap.needsUpdate = true;
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [gl, crownTarget, enableHeroShadows, heroShadowNonce]);

  return (
    <>
      <primitive object={crownTarget} />

      {/* Restrained chiaroscuro museum ambient fill so dark lacquer, gold and jade retain deep rich contrast */}
      <hemisphereLight args={['#eee2cd', '#0f1016', 0.24]} />

      {/* Warm gallery architectural key illumination (balanced so hero shadow spotlight drives crisp crown relief) */}
      <directionalLight
        position={[3.4, 4.3, 2.9]}
        intensity={0.92}
        color="#ffedd4"
      />

      {/* Cool subtle architectural rim separation on opposite flank */}
      <directionalLight
        position={[-4.2, 3.5, -2.6]}
        intensity={0.44}
        color="#b8d2fa"
      />

      {/* Dedicated Hero Museum Fiber-Optic Key Spotlight with static 2048px tight-frustum PCFSoft shadow (~0.45mm texels, 0ms/frame bake!) */}
      <spotLight
        ref={heroSpotRef}
        position={[0.56, 2.40, 0.60]}
        target={crownTarget}
        angle={0.38}
        penumbra={0.62}
        intensity={8.8}
        distance={4.2}
        decay={2}
        color="#ffedd4"
        castShadow={enableHeroShadows}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={0.55}
        shadow-camera-far={2.65}
        shadow-bias={-0.00024}
        shadow-normalBias={0.0030}
        shadow-radius={2.2}
      />

      {/* Restrained rear vitrine accent fill so the 9th phoenix, pearl lotus rosette & dragon clasps gleam cleanly */}
      <pointLight
        position={[-0.24, 2.32, -1.24]}
        intensity={1.9}
        distance={3.6}
        decay={2}
        color="#f2e9da"
      />

      {/* Warm alcove accent spotlight framing the Tang Gilt Censer */}
      <pointLight
        position={[0, 2.95, -3.0]}
        intensity={3.0}
        distance={5.0}
        decay={2}
        color="#ffe0ae"
      />
    </>
  );
}
