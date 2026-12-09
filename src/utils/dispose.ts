import * as THREE from 'three';

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'lightMap',
  'emissiveMap',
  'bumpMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'envMap',
] as const;

export function disposeMaterial(material: THREE.Material | THREE.Material[] | null | undefined): void {
  if (!material) return;
  const list = Array.isArray(material) ? material : [material];
  for (const mat of list) {
    const record = mat as unknown as Record<string, unknown>;
    for (const key of MATERIAL_TEXTURE_KEYS) {
      const value = record[key];
      if (value instanceof THREE.Texture) {
        value.dispose();
      }
    }
    mat.dispose();
  }
}

/**
 * Recursively dispose every BufferGeometry, Material, and Texture inside an Object3D subtree
 * to keep mobile WeChat WKWebView GPU memory clean across exhibit switches and unmounts.
 */
export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry instanceof THREE.BufferGeometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) materials.add(m);
      } else {
        materials.add(mesh.material);
      }
    }
    if (obj instanceof THREE.InstancedMesh) {
      obj.dispose();
    }
  });

  for (const geom of geometries) {
    geom.dispose();
  }
  for (const mat of materials) {
    disposeMaterial(mat);
  }
}
