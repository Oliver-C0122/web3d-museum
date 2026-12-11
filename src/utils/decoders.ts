import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bakeCrownContactAO } from './crownAO';
import {
  disposeCrownMicroTextures,
  enhanceCrownMaterial,
  ensureBoxProjectedUVs,
} from './crownMaterials';
import { disposeObject3D } from './dispose';

const DECODER_BASE = `${import.meta.env.BASE_URL}decoders/`;

let dracoLoaderSingleton: DRACOLoader | null = null;
let ktx2LoaderSingleton: KTX2Loader | null = null;
let ktx2SupportDetected = false;

interface CachedAsset {
  promise: Promise<THREE.Group>;
  scene?: THREE.Group;
  refCount: number;
}

const modelCache = new Map<string, CachedAsset>();

export function getLocalDracoLoader(): DRACOLoader {
  if (!dracoLoaderSingleton) {
    dracoLoaderSingleton = new DRACOLoader();
    dracoLoaderSingleton.setDecoderPath(`${DECODER_BASE}draco/gltf/`);
    dracoLoaderSingleton.setDecoderConfig({ type: 'wasm' });
  }
  return dracoLoaderSingleton;
}

export function getLocalKTX2Loader(renderer?: THREE.WebGLRenderer): KTX2Loader {
  if (!ktx2LoaderSingleton) {
    ktx2LoaderSingleton = new KTX2Loader();
    ktx2LoaderSingleton.setTranscoderPath(`${DECODER_BASE}basis/`);
  }
  if (renderer && !ktx2SupportDetected) {
    ktx2LoaderSingleton.detectSupport(renderer);
    ktx2SupportDetected = true;
  }
  return ktx2LoaderSingleton;
}

export function createConfiguredGLTFLoader(renderer?: THREE.WebGLRenderer): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setDRACOLoader(getLocalDracoLoader());
  loader.setKTX2Loader(getLocalKTX2Loader(renderer));
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

/**
 * Auto-instance repeated (geometry, material) Mesh pairs inside a loaded GLTF scene
 * into THREE.InstancedMesh, and inject micro-PBR textures/physical iridescence on
 * the Nine-Dragon Phoenix Crown materials.
 */
function optimizeSceneDrawCalls(
  root: THREE.Object3D,
  isCrownAsset: boolean,
  enableHighShaderFeatures: boolean
): THREE.Group {
  root.updateMatrixWorld(true);

  if (isCrownAsset && enableHighShaderFeatures) {
    bakeCrownContactAO(root);
  }

  const buckets = new Map<
    string,
    {
      geometry: THREE.BufferGeometry;
      material: THREE.Material | THREE.Material[];
      matrices: THREE.Matrix4[];
      name: string;
    }
  >();

  const uniqueGeoms = new Map<THREE.BufferGeometry, number>();
  const uniqueMats = new Map<THREE.Material | THREE.Material[], number>();
  const upgradedMats = new Map<THREE.Material, THREE.Material>();
  let geomIdSeq = 0;
  let matIdSeq = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.SkinnedMesh) return;
    if (!obj.geometry || !obj.material) return;

    if (isCrownAsset) {
      ensureBoxProjectedUVs(obj.geometry);
    }

    let gid = uniqueGeoms.get(obj.geometry);
    if (gid === undefined) {
      gid = geomIdSeq++;
      uniqueGeoms.set(obj.geometry, gid);
    }
    let mid = uniqueMats.get(obj.material);
    if (mid === undefined) {
      mid = matIdSeq++;
      uniqueMats.set(obj.material, mid);
    }

    const key = `${gid}_${mid}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        geometry: obj.geometry,
        material: obj.material,
        matrices: [],
        name: obj.name || `Mesh_${gid}`,
      };
      buckets.set(key, bucket);
    }
    bucket.matrices.push(obj.matrixWorld.clone());
  });

  const optimized = new THREE.Group();
  optimized.name = root.name || 'OptimizedArtifact';

  for (const bucket of buckets.values()) {
    const resolveMaterial = (m: THREE.Material): THREE.Material => {
      if (isCrownAsset) {
        let upgraded = upgradedMats.get(m);
        if (!upgraded) {
          upgraded = enhanceCrownMaterial(m, enableHighShaderFeatures);
          upgradedMats.set(m, upgraded);
        }
        return upgraded;
      }
      if (m instanceof THREE.MeshStandardMaterial) {
        m.envMapIntensity = Math.max(m.envMapIntensity, 1.25);
        m.needsUpdate = true;
      }
      return m;
    };

    const finalMaterial = Array.isArray(bucket.material)
      ? bucket.material.map(resolveMaterial)
      : resolveMaterial(bucket.material);

    const matName = Array.isArray(finalMaterial)
      ? finalMaterial[0]?.name || ''
      : finalMaterial.name || '';
    // All crown geometry casts into the static 2048px hero shadow map (0ms/frame after bake);
    // receiveShadow targets broad silk, feather & Bo-bin surfaces while pearls/gold/gems use 3D Contact AO (locked 60 FPS!)
    const crownReceivesShadow =
      isCrownAsset &&
      enableHighShaderFeatures &&
      (matName.includes('Silk') ||
        matName.includes('Bobin') ||
        matName.includes('Kingfisher'));

    if (bucket.matrices.length > 1) {
      const inst = new THREE.InstancedMesh(
        bucket.geometry,
        finalMaterial,
        bucket.matrices.length
      );
      inst.name = `${bucket.name}_Instanced(${bucket.matrices.length})`;
      for (let i = 0; i < bucket.matrices.length; i++) {
        inst.setMatrixAt(i, bucket.matrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingBox();
      inst.computeBoundingSphere();
      inst.frustumCulled = true;
      if (isCrownAsset && enableHighShaderFeatures) {
        inst.castShadow = true;
        inst.receiveShadow = crownReceivesShadow;
      }
      optimized.add(inst);
    } else {
      const mesh = new THREE.Mesh(bucket.geometry, finalMaterial);
      mesh.name = bucket.name;
      mesh.applyMatrix4(bucket.matrices[0]);
      mesh.frustumCulled = true;
      if (isCrownAsset && enableHighShaderFeatures) {
        mesh.castShadow = true;
        mesh.receiveShadow = crownReceivesShadow;
      }
      optimized.add(mesh);
    }
  }

  return optimized;
}

function makeCacheKey(url: string, enableHighShader: boolean): string {
  return `${url}::${enableHighShader ? 'hi' : 'lo'}`;
}

/**
 * Load and cache a GLB asset with local Draco/KTX2/Meshopt decoders + draw-call instancing.
 */
export function loadArtifactGLB(
  url: string,
  renderer?: THREE.WebGLRenderer,
  onProgress?: (ratio: number) => void,
  enableHighShader = true
): Promise<THREE.Group> {
  const key = makeCacheKey(url, enableHighShader);
  const existing = modelCache.get(key);
  if (existing) {
    existing.refCount += 1;
    return existing.promise;
  }

  const isCrownAsset = url.includes('phoenix-crown');
  const loader = createConfiguredGLTFLoader(renderer);
  const entry: CachedAsset = {
    refCount: 1,
    promise: new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        url,
        (gltf: GLTF) => {
          const optimized = optimizeSceneDrawCalls(
            gltf.scene,
            isCrownAsset,
            enableHighShader
          );
          entry.scene = optimized;
          resolve(optimized);
        },
        (evt) => {
          if (onProgress && evt.total > 0) {
            onProgress(Math.min(1, evt.loaded / evt.total));
          }
        },
        (err) => {
          modelCache.delete(key);
          reject(err);
        }
      );
    }),
  };

  modelCache.set(key, entry);
  return entry.promise;
}

/**
 * Release a cached GLB and dispose GPU buffers when its refCount drops to zero.
 */
export function releaseArtifactGLB(
  url: string,
  enableHighShader = true,
  forceDispose = false
): void {
  const key = makeCacheKey(url, enableHighShader);
  const entry = modelCache.get(key);
  if (!entry) return;
  entry.refCount -= 1;
  if (forceDispose || entry.refCount <= 0) {
    if (entry.scene) {
      disposeObject3D(entry.scene);
    }
    modelCache.delete(key);
  }
}

export function clearAllModelCaches(): void {
  for (const [, entry] of modelCache) {
    if (entry.scene) disposeObject3D(entry.scene);
  }
  modelCache.clear();
  disposeCrownMicroTextures();
}
