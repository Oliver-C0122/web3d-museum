import * as THREE from 'three';

interface CrownMicroTextures {
  goldNormal: THREE.DataTexture;
  featherNormal: THREE.DataTexture;
  silkNormal: THREE.DataTexture;
}

let cachedMicroTextures: CrownMicroTextures | null = null;

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createNormalDataTexture(
  size: number,
  sampleHeight: (u: number, v: number) => number,
  strength: number,
  repeat: number
): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = sampleHeight(x / size, v);
    }
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function getCrownMicroTextures(): CrownMicroTextures {
  if (cachedMicroTextures) return cachedMicroTextures;

  // 1) Chased court gold filigree twisted wire grain (金丝累丝微纹)
  const goldNormal = createNormalDataTexture(
    128,
    (u, v) => {
      const braid = Math.sin((u * 18 + v * 18) * Math.PI * 2) * 0.35;
      const cross = Math.sin((u * 18 - v * 18) * Math.PI * 2) * 0.18;
      const grain = (hash2(Math.floor(u * 128), Math.floor(v * 128)) - 0.5) * 0.2;
      return 0.5 + braid + cross + grain;
    },
    1.1,
    10
  );

  // 2) Directional kingfisher feather barbules (点翠翠羽纤丝微纹)
  const featherNormal = createNormalDataTexture(
    128,
    (u, v) => {
      const barbs = Math.sin((u * 42 + Math.sin(v * Math.PI * 4) * 0.6) * Math.PI * 2) * 0.42;
      const shaft = Math.sin(v * Math.PI * 8) * 0.12;
      return 0.5 + barbs + shaft;
    },
    1.35,
    8
  );

  // 3) Fine court brocade silk twill weave (宫廷罗纱织纹)
  const silkNormal = createNormalDataTexture(
    128,
    (u, v) => {
      const warp = Math.sin(u * Math.PI * 48) * 0.25;
      const weft = Math.sin((v * 48 + u * 12) * Math.PI) * 0.25;
      return 0.5 + warp + weft;
    },
    1.0,
    14
  );

  cachedMicroTextures = { goldNormal, featherNormal, silkNormal };
  return cachedMicroTextures;
}

/**
 * Generates clean triplanar box-projected UVs on geometries that lack TEXCOORD_0
 * so procedural micro-normal maps wrap seamlessly without stretching.
 */
export function ensureBoxProjectedUVs(geometry: THREE.BufferGeometry): void {
  if (geometry.attributes.uv) return;
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  if (!pos) return;

  const uvs = new Float32Array(pos.count * 2);
  const scale = 8.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 0;
    const nz = norm ? Math.abs(norm.getZ(i)) : 1;

    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nx >= ny && nx >= nz) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Authentic museum photography color palette calibrated to the National Museum of China's
 * Empress Xiaoduan Nine-Dragon Nine-Phoenix Crown under AgX museum lighting:
 * rich burnished 22K palace gold, deep peacock kingfisher feathers, velvety dark emerald court silk,
 * pigeon-blood rubies, Kashmir sapphires, and warm natural antique pearls.
 */
const CROWN_PALETTE: Record<string, string> = {
  Mat_Imperial_Gold: '#d9ad3f',
  Mat_Antique_Gold: '#9c7022',
  Mat_Kingfisher_Blue: '#0a68a8',
  Mat_Kingfisher_Deep: '#06326b',
  Mat_Bobin_Teal: '#0b4d8e',
  Mat_Bobin_VioletTrim: '#6b457c',
  Mat_CrownSilk_Green: '#0b3526',
  Mat_RimSilk_Red: '#7e1815',
  Mat_Pearl: '#ddd0b8',
  Mat_Ruby: '#b82349',
  Mat_Sapphire: '#21459a',
  Mat_Coral_Accent: '#b8391c',
};

/**
 * Upgrades flat PBR materials on the Nine-Dragon Phoenix Crown into museum-grade
 * MeshPhysicalMaterials with chased gold micro-normals, iridescent kingfisher feathers,
 * nacreous pearl sheen, corundum gemstone clearcoat, and woven silk micro-bump.
 */
export function enhanceCrownMaterial(
  mat: THREE.Material,
  enableHighShaderFeatures: boolean
): THREE.Material {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
  const name = mat.name || '';
  if (!name.startsWith('Mat_')) return mat;

  const { goldNormal, featherNormal, silkNormal } = getCrownMicroTextures();
  const calibratedColor = CROWN_PALETTE[name]
    ? new THREE.Color(CROWN_PALETTE[name])
    : mat.color.clone();

  // Keep lightweight MeshStandardMaterial on low tier to save fragment shader cost on mobile WeChat
  if (!enableHighShaderFeatures) {
    mat.color.copy(calibratedColor);
    if (name.includes('Gold')) {
      mat.normalMap = goldNormal;
      mat.normalScale.set(0.24, 0.24);
      mat.metalness = 0.94;
      mat.roughness = name === 'Mat_Imperial_Gold' ? 0.22 : 0.34;
    } else if (name.includes('Kingfisher') || name.includes('Bobin_Teal')) {
      mat.normalMap = featherNormal;
      mat.normalScale.set(0.32, 0.32);
      mat.roughness = 0.3;
      mat.metalness = 0.22;
    } else if (name.includes('Silk') || name.includes('VioletTrim')) {
      mat.normalMap = silkNormal;
      mat.normalScale.set(0.28, 0.28);
      mat.roughness = 0.68;
    }
    mat.envMapIntensity = 1.3;
    mat.needsUpdate = true;
    return mat;
  }

  const phys = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: calibratedColor,
    metalness: mat.metalness,
    roughness: mat.roughness,
    envMapIntensity: 1.4,
  });

  if (name === 'Mat_Imperial_Gold' || name === 'Mat_Antique_Gold') {
    phys.normalMap = goldNormal;
    phys.normalScale.set(0.32, 0.32);
    phys.metalness = name === 'Mat_Imperial_Gold' ? 0.96 : 0.91;
    phys.roughness = name === 'Mat_Imperial_Gold' ? 0.21 : 0.33;
    phys.clearcoat = 0.18;
    phys.clearcoatRoughness = 0.22;
  } else if (name === 'Mat_Bobin_Teal') {
    // Authentic deep royal peacock-cerulean blue Bo-bin lattice (richer blue hue matching 图1 & 图8!)
    phys.normalMap = silkNormal;
    phys.normalScale.set(0.45, 0.45);
    phys.roughness = 0.34;
    phys.metalness = 0.14;
    phys.iridescence = 0.32;
    phys.iridescenceIOR = 1.38;
    phys.iridescenceThicknessRange = [340, 420];
    phys.sheen = 0.48;
    phys.sheenColor = new THREE.Color('#3888d9');
    phys.sheenRoughness = 0.42;
    phys.clearcoat = 0.22;
    phys.clearcoatRoughness = 0.28;
  } else if (name === 'Mat_Kingfisher_Blue' || name === 'Mat_Kingfisher_Deep') {
    phys.normalMap = featherNormal;
    phys.normalScale.set(0.42, 0.42);
    phys.roughness = 0.26;
    phys.metalness = 0.22;
    phys.iridescence = 0.52;
    phys.iridescenceIOR = 1.4;
    phys.iridescenceThicknessRange = [330, 420];
    phys.sheen = 0.58;
    phys.sheenColor = new THREE.Color('#32a8e8');
    phys.sheenRoughness = 0.34;
    phys.clearcoat = 0.34;
    phys.clearcoatRoughness = 0.2;
  } else if (name === 'Mat_Pearl') {
    // Archival freshwater baroque pearls: warm champagne orient & deep specular depth (no chalky sheen wash)
    phys.roughness = 0.14;
    phys.metalness = 0.12;
    phys.clearcoat = 0.96;
    phys.clearcoatRoughness = 0.06;
    phys.iridescence = 0.36;
    phys.iridescenceIOR = 1.35;
    phys.iridescenceThicknessRange = [280, 430];
    phys.sheen = 0.0;
  } else if (name === 'Mat_Ruby' || name === 'Mat_Sapphire' || name === 'Mat_Coral_Accent') {
    phys.roughness = name === 'Mat_Coral_Accent' ? 0.24 : 0.05;
    phys.metalness = 0.04;
    phys.ior = 1.77;
    phys.clearcoat = 1.0;
    phys.clearcoatRoughness = 0.03;
    phys.reflectivity = 0.98;
  } else if (
    name === 'Mat_CrownSilk_Green' ||
    name === 'Mat_RimSilk_Red' ||
    name === 'Mat_Bobin_VioletTrim'
  ) {
    phys.normalMap = silkNormal;
    phys.normalScale.set(0.42, 0.42);
    phys.roughness = 0.64;
    phys.metalness = 0.03;
    phys.sheen = 0.78;
    phys.sheenRoughness = 0.52;
    phys.sheenColor =
      name === 'Mat_Bobin_VioletTrim'
        ? new THREE.Color('#a47eb8')
        : calibratedColor.clone().offsetHSL(0, 0.04, 0.14);
  }

  mat.dispose();
  return phys;
}

export function disposeCrownMicroTextures(): void {
  if (!cachedMicroTextures) return;
  cachedMicroTextures.goldNormal.dispose();
  cachedMicroTextures.featherNormal.dispose();
  cachedMicroTextures.silkNormal.dispose();
  cachedMicroTextures = null;
}
