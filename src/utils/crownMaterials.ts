import * as THREE from 'three';

interface CrownMicroTextures {
  // High-craft 256x256 packed RGBA procedural maps for seamless 3D triplanar physical shaders
  goldDetail: THREE.DataTexture;
  featherDetail: THREE.DataTexture;
  silkDetail: THREE.DataTexture;
  gemDetail: THREE.DataTexture;
  pearlDetail: THREE.DataTexture;
  // Lightweight tangent-space normal maps for low-tier / mobile WeChat MeshStandardMaterial fallback
  goldNormal: THREE.DataTexture;
  featherNormal: THREE.DataTexture;
  silkNormal: THREE.DataTexture;
}

let cachedMicroTextures: CrownMicroTextures | null = null;

function fract(x: number): number {
  return x - Math.floor(x);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hash2(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function hash2Pair(ix: number, iy: number): [number, number] {
  const a = fract(Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123);
  const b = fract(Math.sin(ix * 269.5 + iy * 183.3) * 43758.5453123);
  return [a, b];
}

/**
 * Tileable 2D value noise with integer period `period` so 256x256 procedural textures
 * wrap seamlessly across edges with zero visible repetition seams.
 */
function tileNoise(u: number, v: number, period: number, seedOffset = 0): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((iy % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const n00 = hash2(x0 + seedOffset, y0 + seedOffset * 1.7);
  const n10 = hash2(x1 + seedOffset, y0 + seedOffset * 1.7);
  const n01 = hash2(x0 + seedOffset, y1 + seedOffset * 1.7);
  const n11 = hash2(x1 + seedOffset, y1 + seedOffset * 1.7);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileFbm(u: number, v: number, basePeriod: number, octaves: number, seed = 0): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u, v, period, seed + o * 19.3);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Tileable Voronoi cellular distance returning { d1, edge, id } where `edge = d2 - d1`
 * cleanly traces natural crystal fracture planes and hand-hammered gold dimples.
 */
function tileVoronoi(
  u: number,
  v: number,
  cells: number,
  seed = 0
): { d1: number; edge: number; id: number } {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);

  let d1 = 10.0;
  let d2 = 10.0;
  let bestId = 0.0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      const [rx, ry] = hash2Pair(wx + seed * 13, wy + seed * 29);
      const px = cx + 0.12 + rx * 0.76;
      const py = cy + 0.12 + ry * 0.76;
      const dx = px - x;
      const dy = py - y;
      const dist = Math.hypot(dx, dy);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        bestId = rx;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return { d1, edge: d2 - d1, id: bestId };
}

function createPackedDataTexture(
  size: number,
  sampleRGBA: (u: number, v: number) => [number, number, number, number]
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = sampleRGBA(x / size, v);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(clamp01(r) * 255);
      data[idx + 1] = Math.round(clamp01(g) * 255);
      data[idx + 2] = Math.round(clamp01(b) * 255);
      data[idx + 3] = Math.round(clamp01(a) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createNormalFromHeightField(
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
  tex.colorSpace = THREE.NoColorSpace;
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

  // 1) Chased 24K imperial gold filigree, hand-hammered dimples & fine granulation (金丝累丝与錾花微纹)
  //    R=height, G=roughnessMod, B=cavityAO, A=granulationSparkle
  const goldDetail = createPackedDataTexture(256, (u, v) => {
    const hammer = tileVoronoi(u, v, 10, 1);
    const fineCell = tileVoronoi(u, v, 26, 5);
    const braid = 0.5 + 0.5 * Math.sin((u * 16 + v * 16) * Math.PI * 2);
    const cross = 0.5 + 0.5 * Math.sin((u * 16 - v * 16) * Math.PI * 2);
    const brush = tileFbm(u * 2.0, v * 0.5, 16, 3, 11);
    const micro = tileFbm(u, v, 24, 3, 27);

    const hammerHeight = clamp01(1.0 - hammer.d1 * 0.85);
    const height = clamp01(
      hammerHeight * 0.34 +
        (braid * 0.65 + cross * 0.35) * 0.28 +
        (1.0 - fineCell.d1) * 0.2 +
        micro * 0.18
    );
    const rough = clamp01(0.14 + (1.0 - height) * 0.54 + (brush - 0.5) * 0.22);
    const cavityAO = clamp01(0.5 + height * 0.5 - (hammer.edge < 0.08 ? 0.12 : 0.0));
    const sparkle = clamp01(
      Math.pow(clamp01(1.0 - fineCell.d1 * 1.5), 3.4) * 0.9 + micro * 0.1
    );
    return [height, rough, cavityAO, sparkle];
  });

  // 2) Sleek, silky directional iridescent kingfisher feather barbules (点翠翠羽纤丝微纹 - 无颗粒杂讯)
  //    R=barbHeight, G=barbCreviceAO, B=structuralHueShift, A=microRoughness
  const featherDetail = createPackedDataTexture(256, (u, v) => {
    const warp = (tileFbm(u, v, 4, 2, 3) - 0.5) * 0.045;
    const uW = fract(u + warp);
    // Long, sleek parallel silky barbules with fine secondary sheen fibers (matching macro 图6 & 图7)
    const primaryBarb =
      0.5 + 0.5 * Math.sin((uW * 44 + Math.sin(v * Math.PI * 2) * 0.25) * Math.PI * 2);
    const fineBarb = 0.5 + 0.5 * Math.sin((uW * 88 + v * 2.0) * Math.PI * 2);
    // Occasional delicate organic feather-barb parting line
    const splitNoise = tileFbm(uW * 1.0, v * 0.25, 12, 2, 41);
    const splitGap = splitNoise < 0.2 ? (0.2 - splitNoise) * 2.8 : 0.0;
    const height = clamp01(primaryBarb * 0.64 + fineBarb * 0.26 + 0.1 - splitGap * 0.45);
    const ao = clamp01(0.56 + height * 0.44 - splitGap * 0.32);
    // Gentle long-strand turquoise <-> cerulean structural feather streak variation
    const bundleShift = tileFbm(uW * 1.0, v * 0.5, 6, 3, 63);
    const rough = clamp01(0.18 + (1.0 - height) * 0.48 + splitGap * 0.22);
    return [height, ao, bundleShift, rough];
  });

  // 3) Palace silk twill & brocade weave (宫廷孔雀蓝斜纹丝带 / 紫罗兰织锦 / 翠绿罗纱 / 朱红丝缎)
  //    R=weaveHeight, G=yarnAO, B=agedMottle, A=silkCrownSheen
  const silkDetail = createPackedDataTexture(256, (u, v) => {
    // Crisp 2/2 diagonal twill rib matching macro photo 图8 Bo-bin ribbons!
    const diagPhase = fract(u * 28 + v * 28);
    const twillRib = 0.5 + 0.5 * Math.sin(diagPhase * Math.PI * 2);
    const warp = 0.5 + 0.5 * Math.sin(u * 56 * Math.PI * 2);
    const weft = 0.5 + 0.5 * Math.sin(v * 56 * Math.PI * 2);
    const crossWeave = Math.max(warp * 0.85, weft * 0.85);
    const height = clamp01(twillRib * 0.58 + crossWeave * 0.32 + 0.1);
    const ao = clamp01(0.38 + height * 0.62);
    const agedMottle = tileFbm(u, v, 6, 4, 83);
    const crownSheen = clamp01(Math.pow(height, 1.45) * 0.82 + agedMottle * 0.18);
    return [height, ao, agedMottle, crownSheen];
  });

  // 4) Natural Ming tumbled cabochon corundum / spinel inclusions (红蓝宝石天然晶体包体、锋利冰裂与丝状云雾)
  //    R=sharpCrystalFractureVeins, G=mineralColorZoning, B=cabochonMicroSurface, A=internalCleavageGlint
  const gemDetail = createPackedDataTexture(256, (u, v) => {
    const wx = (tileFbm(u, v, 4, 3, 9) - 0.5) * 0.12;
    const wy = (tileFbm(u, v, 4, 3, 21) - 0.5) * 0.12;
    const wu = fract(u + wx);
    const wv = fract(v + wy);
    const v1 = tileVoronoi(wu, wv, 5, 7);
    const v2 = tileVoronoi(fract(u - wy * 0.65), fract(v + wx * 0.65), 10, 13);

    // Razor-sharp translucent crystal cleavage veils (not muddy blobs!)
    const primaryVein = Math.exp(-v1.edge * 34.0);
    const fineVein = Math.exp(-v2.edge * 40.0) * 0.6;
    // Fine intersecting rutile silk needles characteristic of natural Kashmir/Burmese corundum
    const silk1 = Math.pow(0.5 + 0.5 * Math.sin((wu * 20 + wv * 7) * Math.PI * 2), 8.0) * 0.32;
    const silk2 = Math.pow(0.5 + 0.5 * Math.sin((wu * 8 - wv * 21) * Math.PI * 2), 8.0) * 0.25;
    const fractures = clamp01(primaryVein * 0.85 + fineVein * 0.45 + (silk1 + silk2) * 0.5);

    const zoning = clamp01(tileFbm(wu, wv, 4, 4, 31) * 0.72 + v1.id * 0.28);

    // Hand-tumbled organic antique cabochon surface wave & occasional tiny mineral pit
    const gentleWave = tileFbm(u, v, 5, 3, 53);
    const pit = v2.d1 < 0.12 ? (0.12 - v2.d1) * 2.8 : 0.0;
    const microSurf = clamp01(0.5 + (gentleWave - 0.5) * 0.62 - pit * 0.36);

    // Sharp crystalline internal cleavage mirror flashes
    const glint = clamp01(Math.pow(clamp01(1.0 - v2.edge * 6.5), 5.0) * (0.45 + 0.55 * v2.id));
    return [fractures, zoning, microSurf, glint];
  });

  // 5) Archival Ming baroque freshwater pearl nacre & organic growth rings (400年天然淡水巴洛克珍珠珠光与微纹)
  //    R=baroqueHeight, G=nacreThickness, B=antiqueTintMottle, A=microRoughness
  const pearlDetail = createPackedDataTexture(256, (u, v) => {
    const dimple = tileFbm(u, v, 4, 3, 71);
    const rings = 0.5 + 0.5 * Math.sin((v * 10 + (dimple - 0.5) * 1.3) * Math.PI * 2);
    const microBlemish = tileVoronoi(u, v, 8, 17);
    const pit = microBlemish.d1 < 0.15 ? (0.15 - microBlemish.d1) * 2.1 : 0.0;
    const height = clamp01(dimple * 0.62 + rings * 0.26 + 0.12 - pit * 0.34);
    const nacre = clamp01(tileFbm(u, v, 3, 3, 89) * 0.65 + rings * 0.35);
    const mottle = tileFbm(u, v, 5, 3, 103);
    const rough = clamp01(0.14 + (1.0 - dimple) * 0.34 + pit * 0.5);
    return [height, nacre, mottle, rough];
  });

  // Lightweight fallback normal maps for low-tier / mobile WeChat MeshStandardMaterial
  const goldNormal = createNormalFromHeightField(
    128,
    (u, v) => {
      const braid = Math.sin((u * 18 + v * 18) * Math.PI * 2) * 0.32;
      const cross = Math.sin((u * 18 - v * 18) * Math.PI * 2) * 0.16;
      const grain = (tileNoise(u, v, 32, 3) - 0.5) * 0.24;
      return 0.5 + braid + cross + grain;
    },
    1.15,
    10
  );

  const featherNormal = createNormalFromHeightField(
    128,
    (u, v) => {
      const barbs = Math.sin((u * 48 + Math.sin(v * Math.PI * 4) * 0.5) * Math.PI * 2) * 0.42;
      const shaft = Math.sin(v * Math.PI * 8) * 0.1;
      return 0.5 + barbs + shaft;
    },
    1.35,
    8
  );

  const silkNormal = createNormalFromHeightField(
    128,
    (u, v) => {
      const diag = Math.sin((u * 32 + v * 32) * Math.PI * 2) * 0.3;
      const warp = Math.sin(u * Math.PI * 48) * 0.2;
      return 0.5 + diag + warp;
    },
    1.05,
    14
  );

  cachedMicroTextures = {
    goldDetail,
    featherDetail,
    silkDetail,
    gemDetail,
    pearlDetail,
    goldNormal,
    featherNormal,
    silkNormal,
  };
  return cachedMicroTextures;
}

/**
 * Generates clean triplanar box-projected UVs on geometries that lack TEXCOORD_0
 * so fallback micro-normal maps on mobile low-tier wrap seamlessly without stretching.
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
 * Empress Xiaoduan Nine-Dragon Nine-Phoenix Crown (图1–图9) under AgX chiaroscuro lighting.
 */
const CROWN_PALETTE: Record<string, string> = {
  Mat_Imperial_Gold: '#ffd652',
  Mat_Antique_Gold: '#70420c',
  Mat_Kingfisher_Blue: '#079ce8',
  Mat_Kingfisher_Deep: '#04429a',
  Mat_Bobin_Teal: '#0b4d8e',
  Mat_Bobin_VioletTrim: '#48285a',
  Mat_CrownSilk_Green: '#16603e',
  Mat_RimSilk_Red: '#b62c1e',
  Mat_Pearl: '#e8d9bc',
  Mat_Ruby: '#9a0c2c',
  Mat_Sapphire: '#112e84',
  Mat_Coral_Accent: '#e44c1e',
};

type CrownShaderKind =
  | 'gold_imperial'
  | 'gold_antique'
  | 'kingfisher_blue'
  | 'kingfisher_deep'
  | 'bobin_teal'
  | 'silk_green'
  | 'silk_red'
  | 'silk_violet'
  | 'pearl'
  | 'gem_ruby'
  | 'gem_sapphire'
  | 'coral';

const SHARED_CROWN_VERT_PARS = /* glsl */ `
attribute float aCrownAO;
varying float vCrownAO;
varying vec3 vCrownLocalPos;
varying vec3 vCrownLocalNormal;
varying vec3 vCrownWorldPos;
varying vec3 vCrownWorldNormal;

float crownOrgDisp(vec3 wp, float freq) {
  vec3 q = wp * freq;
  float h1 = sin(q.x + sin(q.y * 1.13 + q.z * 0.71)) * cos(q.y * 0.91 - q.z * 1.27);
  float h2 = sin(q.z * 1.63 + q.x * 1.37) * cos(q.x * 1.49 - q.y * 1.53);
  return h1 * 0.65 + h2 * 0.35;
}
`;

const SHARED_CROWN_VERT_BODY = /* glsl */ `
vCrownAO = aCrownAO > 0.01 ? aCrownAO : 1.0;
vCrownLocalPos = position;
vCrownLocalNormal = normalize(objectNormal);
vec4 crownWP = vec4(transformed, 1.0);
vec3 crownWN = objectNormal;
#ifdef USE_INSTANCING
  crownWP = instanceMatrix * crownWP;
  crownWN = mat3(instanceMatrix) * crownWN;
#endif
crownWP = modelMatrix * crownWP;
crownWN = normalize(mat3(modelMatrix) * crownWN);
vCrownWorldPos = crownWP.xyz;
vCrownWorldNormal = crownWN;
`;

const SHARED_CROWN_FRAG_HELPERS = /* glsl */ `
uniform sampler2D uCrownDetailTex;
varying float vCrownAO;
varying vec3 vCrownLocalPos;
varying vec3 vCrownLocalNormal;
varying vec3 vCrownWorldPos;
varying vec3 vCrownWorldNormal;

// Branchless triplanar sampling keeps 2x2 pixel quad mipmap derivatives uniform on Metal/ANGLE!
vec4 crownTriplanar(sampler2D tex, vec3 p, vec3 n, float scale) {
  vec3 w = pow(abs(normalize(n)) + 1e-4, vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec4 sx = texture2D(tex, p.zy * scale);
  vec4 sy = texture2D(tex, p.xz * scale);
  vec4 sz = texture2D(tex, p.xy * scale);
  return sx * w.x + sy * w.y + sz * w.z;
}

float crownHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float crownNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = crownHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = crownHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = crownHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = crownHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = crownHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = crownHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = crownHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = crownHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

// Tangent-free Mikkelsen surface-gradient bump perturbation (zero UV seams, zoom-invariant physical relief)
vec3 crownPerturbNormal(vec3 surfPos, vec3 surfNorm, float heightVal, float bumpMeters) {
  vec3 dPosX = dFdx(surfPos);
  vec3 dPosY = dFdy(surfPos);
  float dHdx = dFdx(heightVal);
  float dHdy = dFdy(heightVal);
  vec3 r1 = cross(dPosY, surfNorm);
  vec3 r2 = cross(surfNorm, dPosX);
  float det = dot(dPosX, r1);
  float absDet = abs(det);
  if (absDet < 1e-12) return surfNorm;
  vec3 grad = (det >= 0.0 ? 1.0 : -1.0) * (dHdx * r1 + dHdy * r2);
  float gradLen = length(grad);
  float maxGrad = absDet * 1.15 / max(bumpMeters, 1e-6);
  if (gradLen > maxGrad) grad *= (maxGrad / gradLen);
  return normalize(absDet * surfNorm - bumpMeters * grad);
}
`;

// Physically-based baked 3D Contact AO + Lagarde specular occlusion hook with per-material crevice calibration
function makeCrownAOFragment(aoFloor: number, directMin: number): string {
  return /* glsl */ `
float crownGeoAO = clamp(mix(${aoFloor.toFixed(2)}, 1.0, clamp(vCrownAO, 0.0, 1.0)), ${aoFloor.toFixed(2)}, 1.0);
reflectedLight.indirectDiffuse *= crownGeoAO;
reflectedLight.directDiffuse *= mix(${directMin.toFixed(2)}, 1.0, crownGeoAO);
reflectedLight.directSpecular *= mix(${(directMin + 0.08).toFixed(2)}, 1.0, crownGeoAO);
#if defined( USE_CLEARCOAT )
  clearcoatSpecularIndirect *= crownGeoAO;
  clearcoatSpecularDirect *= mix(${(directMin + 0.14).toFixed(2)}, 1.0, crownGeoAO);
#endif
#if defined( USE_SHEEN )
  sheenSpecularIndirect *= crownGeoAO;
#endif
#if defined( USE_ENVMAP ) && defined( STANDARD )
  float crownAODotNV = saturate( dot( geometryNormal, geometryViewDir ) );
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( crownAODotNV, crownGeoAO, material.roughness );
#endif
`;
}

function attachCrownPhysicalShader(
  phys: THREE.MeshPhysicalMaterial,
  kind: CrownShaderKind,
  detailTex: THREE.DataTexture
): void {
  phys.customProgramCacheKey = () => `crown_phys_v3_photo_${kind}`;
  phys.onBeforeCompile = (shader) => {
    shader.uniforms.uCrownDetailTex = { value: detailTex };

    // Subtle organic vertex deformation for baroque freshwater pearls & hand-tumbled raw cabochon stones!
    let vertDeformNormal = '';
    let vertDeformPos = '';
    if (kind === 'pearl') {
      // Every pearl gets a subtly unique irregular freshwater baroque contour (±0.24mm) matching 图6/图7/图8!
      vertDeformNormal = /* glsl */ `
        vec4 crownRawWP = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          crownRawWP = instanceMatrix * crownRawWP;
        #endif
        crownRawWP = modelMatrix * crownRawWP;
        float crownEps = 0.0005;
        float crownD0 = crownOrgDisp(crownRawWP.xyz, 310.0);
        vec3 crownDGrad = vec3(
          crownOrgDisp(crownRawWP.xyz + vec3(crownEps, 0.0, 0.0), 310.0) - crownD0,
          crownOrgDisp(crownRawWP.xyz + vec3(0.0, crownEps, 0.0), 310.0) - crownD0,
          crownOrgDisp(crownRawWP.xyz + vec3(0.0, 0.0, crownEps), 310.0) - crownD0
        ) / crownEps;
        objectNormal = normalize(objectNormal - crownDGrad * 0.00018);
      `;
      vertDeformPos = /* glsl */ `
        transformed += normalize(normal) * (crownD0 * 0.00024);
      `;
    } else if (kind === 'gem_ruby' || kind === 'gem_sapphire') {
      // Subtle hand-tumbled raw antique Ming pebble contour (±0.38mm) — breaks up CG ellipsoid perfection!
      vertDeformNormal = /* glsl */ `
        vec4 crownRawWP = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          crownRawWP = instanceMatrix * crownRawWP;
        #endif
        crownRawWP = modelMatrix * crownRawWP;
        float crownEps = 0.0012;
        float crownD0 = crownOrgDisp(crownRawWP.xyz, 118.0);
        vec3 crownDGrad = vec3(
          crownOrgDisp(crownRawWP.xyz + vec3(crownEps, 0.0, 0.0), 118.0) - crownD0,
          crownOrgDisp(crownRawWP.xyz + vec3(0.0, crownEps, 0.0), 118.0) - crownD0,
          crownOrgDisp(crownRawWP.xyz + vec3(0.0, 0.0, crownEps), 118.0) - crownD0
        ) / crownEps;
        objectNormal = normalize(objectNormal - crownDGrad * 0.00024);
      `;
      vertDeformPos = /* glsl */ `
        transformed += normalize(normal) * (crownD0 * 0.00038);
      `;
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHARED_CROWN_VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${vertDeformNormal}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertDeformPos}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${SHARED_CROWN_VERT_BODY}`);

    let mapInjection = '';
    let roughInjection = '';
    let normalInjection = '';
    let clearcoatNormalInjection = '';
    let opticalInjection = '';

    if (kind === 'gold_imperial' || kind === 'gold_antique') {
      const isImperial = kind === 'gold_imperial';
      mapInjection = /* glsl */ `
        vec4 crownGoldSample = crownTriplanar(uCrownDetailTex, vCrownLocalPos, vCrownLocalNormal, ${isImperial ? '62.0' : '68.0'});
        // Blazing sunlit 24K raised palace gold contrasted against deep dark oxidized crevices (图5 & 图8!)
        float crownGoldMicroAO = mix(${isImperial ? '0.84' : '0.44'}, 1.16, crownGoldSample.b);
        vec3 crownPatinaTint = mix(vec3(0.84, 0.56, 0.18), vec3(1.10, 1.00, 0.82), crownGoldSample.b);
        vec3 crownCavityPatina = mix(vec3(0.58, 0.36, 0.12), vec3(1.0), smoothstep(0.20, 0.68, vCrownAO));
        diffuseColor.rgb *= crownGoldMicroAO * crownPatinaTint * crownCavityPatina;
      `;
      roughInjection = /* glsl */ `
        roughnessFactor = clamp(
          ${isImperial ? '0.08 + crownGoldSample.g * 0.19' : '0.26 + crownGoldSample.g * 0.28'} + (1.0 - vCrownAO) * 0.15,
          0.06,
          0.66
        );
      `;
      normalInjection = /* glsl */ `
        normal = crownPerturbNormal(-vViewPosition, normal, crownGoldSample.r, ${isImperial ? '0.00017' : '0.00024'});
      `;
      opticalInjection = /* glsl */ `
        // Crisp 24K filigree granulation specular glints under museum fiber-optic spotlights
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownNdV = saturate(dot(crownN, crownV));
        vec3 crownKeyDir = normalize(vec3(0.45, 0.78, 0.43));
        vec3 crownHalf = normalize(crownV + crownKeyDir);
        float crownGlint = pow(saturate(dot(crownN, crownHalf)), 50.0) * crownGoldSample.a * clamp(vCrownAO, 0.28, 1.0);
        outgoingLight += vec3(1.06, 0.72, 0.14) * crownGlint * ${isImperial ? '0.56' : '0.16'};
        outgoingLight += diffuseColor.rgb * pow(1.0 - crownNdV, 3.0) * clamp(vCrownAO, 0.28, 1.0) * ${isImperial ? '0.06' : '0.025'};
      `;
    } else if (kind === 'kingfisher_blue' || kind === 'kingfisher_deep') {
      const isDeep = kind === 'kingfisher_deep';
      mapInjection = /* glsl */ `
        // Align sleek parallel kingfisher barbules along feather sweep (X across barbs, Y along rachis)
        vec3 crownFeatherCoord = vec3(vCrownLocalPos.x * 1.15, vCrownLocalPos.y * 0.48, vCrownLocalPos.z * 1.15);
        vec4 crownFeather = crownTriplanar(uCrownDetailTex, crownFeatherCoord, vCrownLocalNormal, 44.0);
        // Authentic vivid Ming electric kingfisher turquoise-cerulean blades & royal cobalt spines (exact match to 图6 & 图7!)
        vec3 crownTurquoise = ${isDeep ? 'vec3(0.0018, 0.11, 0.48)' : 'vec3(0.0022, 0.44, 0.80)'};
        vec3 crownCobalt = ${isDeep ? 'vec3(0.0006, 0.016, 0.13)' : 'vec3(0.0012, 0.068, 0.30)'};
        float crownMix = clamp(crownFeather.b * 0.46 + crownFeather.r * 0.54, 0.0, 1.0);
        vec3 crownFeatherCol = mix(crownCobalt, crownTurquoise, crownMix);
        // Subtle aged antique cloisonne warmth tucked only into tightest wire crevices
        vec3 crownEdgeAge = mix(vec3(0.90, 0.82, 0.70), vec3(1.0), smoothstep(0.22, 0.56, vCrownAO));
        diffuseColor.rgb = crownFeatherCol * mix(0.68, 1.20, crownFeather.g) * crownEdgeAge;
      `;
      roughInjection = /* glsl */ `
        roughnessFactor = clamp(${isDeep ? '0.24' : '0.17'} + crownFeather.a * 0.22, 0.13, 0.48);
      `;
      normalInjection = /* glsl */ `
        normal = crownPerturbNormal(-vViewPosition, normal, crownFeather.r, 0.00021);
      `;
      opticalInjection = /* glsl */ `
        // Electric turquoise-cerulean structural feather iridescence & silky anisotropic barbule gleam (zero white glare!)
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownNdV = saturate(dot(crownN, crownV));
        vec3 crownStructShift = mix(vec3(0.0018, 0.072, 0.36), vec3(0.004, 0.52, 0.92), pow(crownNdV, 0.70));
        vec3 crownBarbDir = normalize(vec3(0.0, 1.0, 0.0) - crownN * crownN.y + vec3(1e-4));
        vec3 crownKeyDir = normalize(vec3(0.45, 0.78, 0.43));
        vec3 crownHalf = normalize(crownV + crownKeyDir);
        float crownTdotH = dot(crownBarbDir, crownHalf);
        float crownAniso = pow(sqrt(max(0.0, 1.0 - crownTdotH * crownTdotH)), 18.0);
        float crownFacing = saturate(dot(crownN, crownKeyDir) * 0.68 + 0.32) * clamp(vCrownAO, 0.42, 1.0);
        outgoingLight *= mix(vec3(0.76, 0.88, 1.14), vec3(1.02, 1.16, 1.06), crownNdV);
        outgoingLight += crownStructShift * crownAniso * crownFacing * crownFeather.g * ${isDeep ? '0.14' : '0.26'};
      `;
    } else if (kind === 'bobin_teal') {
      // Strictly preserves deep royal peacock-blue (#0b4d8e -> linear 0.0033, 0.074, 0.268) with crisp twill weave (图8!)
      mapInjection = /* glsl */ `
        vec4 crownSilk = crownTriplanar(uCrownDetailTex, vCrownLocalPos, vCrownLocalNormal, 78.0);
        vec3 crownDeepNavy = vec3(0.0009, 0.015, 0.068);
        vec3 crownRoyalPeacock = vec3(0.0048, 0.125, 0.39);
        vec3 crownTwillCol = mix(crownDeepNavy, crownRoyalPeacock, crownSilk.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, crownTwillCol, 0.70) * mix(0.56, 1.18, crownSilk.g);
      `;
      roughInjection = /* glsl */ `
        roughnessFactor = clamp(0.22 + (1.0 - crownSilk.a) * 0.34, 0.18, 0.62);
      `;
      normalInjection = /* glsl */ `
        normal = crownPerturbNormal(-vViewPosition, normal, crownSilk.r, 0.00025);
      `;
      opticalInjection = /* glsl */ `
        // Crisp diagonal silk twill ridge sheen matching macro photo 图8 (zero aqua/lavender shift!)
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownRim = pow(1.0 - saturate(dot(crownN, crownV)), 2.5);
        outgoingLight += vec3(0.015, 0.15, 0.38) * crownRim * crownSilk.a * vCrownAO * 0.16;
      `;
    } else if (kind === 'silk_green' || kind === 'silk_red' || kind === 'silk_violet') {
      const scale = kind === 'silk_violet' ? '92.0' : kind === 'silk_red' ? '78.0' : '68.0';
      const bump = kind === 'silk_violet' ? '0.00023' : '0.00019';
      const sheenGlow =
        kind === 'silk_green'
          ? 'vec3(0.018, 0.14, 0.062)'
          : kind === 'silk_red'
            ? 'vec3(0.32, 0.028, 0.014)'
            : 'vec3(0.085, 0.036, 0.125)';
      mapInjection = /* glsl */ `
        vec4 crownSilk = crownTriplanar(uCrownDetailTex, vCrownLocalPos, vCrownLocalNormal, ${scale});
        // Crisp woven palace silk gauze/satin micro-AO & antique tonal mottling
        diffuseColor.rgb *= mix(0.62, 1.14, crownSilk.g) * mix(0.84, 1.14, crownSilk.b);
      `;
      roughInjection = /* glsl */ `
        roughnessFactor = clamp(${kind === 'silk_green' ? '0.72' : kind === 'silk_red' ? '0.48' : '0.52'} + (1.0 - crownSilk.a) * 0.24, 0.38, 0.94);
      `;
      normalInjection = /* glsl */ `
        normal = crownPerturbNormal(-vViewPosition, normal, crownSilk.r, ${bump});
      `;
      opticalInjection = /* glsl */ `
        // Velvety palace silk grazing fiber luster attenuated cleanly inside baked contact shadows
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownVelvet = pow(1.0 - saturate(dot(crownN, crownV)), 2.9);
        outgoingLight += ${sheenGlow} * crownVelvet * (0.45 + 0.55 * crownSilk.a) * vCrownAO * 0.12;
      `;
    } else if (kind === 'pearl') {
      mapInjection = /* glsl */ `
        vec4 crownPearl = crownTriplanar(uCrownDetailTex, vCrownLocalPos, vCrownLocalNormal, 96.0);
        // Fast organic per-pearl antique tone & warmth variation (single 3D noise + smooth trig -> 2x faster!)
        float crownBeadTone = crownNoise3(vCrownWorldPos * 150.0);
        float crownBeadWarmth = 0.5 + 0.5 * sin(vCrownWorldPos.x * 230.0 + vCrownWorldPos.y * 175.0 - vCrownWorldPos.z * 210.0);
        vec3 crownChampagne = vec3(1.08, 0.91, 0.62);
        vec3 crownSilverIvory = vec3(0.78, 0.80, 0.74);
        vec3 crownRoseCream = vec3(1.0, 0.84, 0.71);
        vec3 crownPearlVar = mix(crownSilverIvory, crownChampagne, crownBeadWarmth);
        crownPearlVar = mix(crownPearlVar, crownRoseCream, smoothstep(0.60, 0.92, crownBeadTone) * 0.42);
        diffuseColor.rgb *= crownPearlVar * (0.80 + 0.32 * crownBeadTone) * (0.92 + 0.12 * crownPearl.b);
      `;
      roughInjection = /* glsl */ `
        roughnessFactor = clamp(0.055 + crownPearl.a * 0.13 + (1.0 - crownBeadTone) * 0.045, 0.04, 0.23);
      `;
      normalInjection = /* glsl */ `
        // Organic freshwater baroque dimpling & nacre growth rings
        normal = crownPerturbNormal(-vViewPosition, normal, crownPearl.r, 0.00012);
      `;
      clearcoatNormalInjection = /* glsl */ `
        #ifdef USE_CLEARCOAT
          clearcoatNormal = crownPerturbNormal(-vViewPosition, clearcoatNormal, crownPearl.r, 0.00005);
        #endif
      `;
      opticalInjection = /* glsl */ `
        // Authentic sculpted baroque pearl contrast: luminous satin ivory core + deep dark nacre rim + orient!
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownNdV = saturate(dot(crownN, crownV));
        vec3 crownKeyDir = normalize(vec3(0.45, 0.78, 0.43));
        float crownWrap = saturate((dot(crownN, crownKeyDir) + 0.42) / 1.42);
        float crownShoulder = smoothstep(0.08, 0.54, crownNdV) * (1.0 - smoothstep(0.54, 0.96, crownNdV));
        vec3 crownOrient = mix(vec3(0.92, 0.58, 0.46), vec3(0.46, 0.72, 0.64), crownPearl.g);
        float crownPearlAO = clamp(vCrownAO, 0.24, 1.0);
        outgoingLight *= mix(0.58, 1.09, pow(crownNdV, 0.52));
        outgoingLight += diffuseColor.rgb * vec3(1.02, 0.80, 0.48) * crownWrap * crownPearlAO * 0.052;
        outgoingLight += crownOrient * crownShoulder * crownPearlAO * (0.036 + 0.030 * crownPearl.g);
      `;
    } else if (kind === 'gem_ruby' || kind === 'gem_sapphire') {
      const isRuby = kind === 'gem_ruby';
      mapInjection = /* glsl */ `
        // Refracted parallax optical volume sampling in world space (real corundum IOR = 1.77!)
        vec3 crownWorldV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownWorldN = normalize(vCrownWorldNormal);
        vec3 crownRefractW = refract(-crownWorldV, crownWorldN, 1.0 / 1.77);
        vec3 crownPIn = vCrownWorldPos + crownRefractW * 0.0058;

        vec4 crownGemSurf = crownTriplanar(uCrownDetailTex, vCrownWorldPos, crownWorldN, 42.0);
        vec4 crownGemIn = crownTriplanar(uCrownDetailTex, crownPIn, crownWorldN, 66.0);

        // Per-stone mineral individuality (different stones naturally vary in saturation & silk cloudiness like 图6/图7!)
        float crownStoneVar = crownNoise3(vCrownWorldPos * 20.0);
        float crownCrystalVeins = clamp(crownGemIn.r * 0.82 + crownGemSurf.r * 0.26, 0.0, 1.0);
        float crownMineralCloud = clamp(crownGemIn.g * 0.64 + crownGemSurf.g * 0.36, 0.0, 1.0);
        float crownNdVgem = saturate(dot(crownWorldN, crownWorldV));

        // High-contrast transparent optical absorption (deep dark rim -> glowing translucent crystal heart!)
        ${
          isRuby
            ? /* glsl */ `
        vec3 crownGemDeep = vec3(0.018, 0.0003, 0.0028);
        vec3 crownGemRich = mix(vec3(0.28, 0.002, 0.024), vec3(0.58, 0.011, 0.064), crownStoneVar);
        vec3 crownGemSilk = vec3(0.88, 0.11, 0.22);
        `
            : /* glsl */ `
        vec3 crownGemDeep = vec3(0.0007, 0.0026, 0.034);
        vec3 crownGemRich = mix(vec3(0.005, 0.020, 0.19), vec3(0.062, 0.125, 0.44), crownStoneVar);
        vec3 crownGemSilk = vec3(0.20, 0.32, 0.68);
        `
        }
        float crownCoreTrans = pow(crownNdVgem, 0.80) * (0.62 + 0.38 * crownMineralCloud);
        vec3 crownGemBody = mix(crownGemDeep, crownGemRich, 0.15 + 0.85 * crownCoreTrans);
        crownGemBody = mix(crownGemBody, crownGemSilk, pow(crownCrystalVeins, 1.18) * ${isRuby ? '0.40' : '0.46'} * (0.45 + 0.55 * crownNdVgem));
        diffuseColor.rgb = crownGemBody;
      `;
      roughInjection = /* glsl */ `
        // Glassy mirror-polished antique cabochon (0.024–0.07) with subtle natural mineral surface pits
        roughnessFactor = clamp(0.024 + (1.0 - crownGemSurf.b) * 0.11 + crownCrystalVeins * 0.028, 0.02, 0.17);
      `;
      normalInjection = /* glsl */ `
        // Subtle organic hand-tumbled raw cabochon surface irregularity
        normal = crownPerturbNormal(-vViewPosition, normal, crownGemSurf.b, 0.00017);
      `;
      clearcoatNormalInjection = /* glsl */ `
        #ifdef USE_CLEARCOAT
          clearcoatNormal = crownPerturbNormal(-vViewPosition, clearcoatNormal, crownGemSurf.b, 0.000075);
        #endif
      `;
      opticalInjection = /* glsl */ `
        // Cabochon internal lens caustic crescent, backlit translucency for hanging drops & cleavage sparkles!
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownNdV = saturate(dot(crownN, crownV));
        vec3 crownKeyDir = normalize(vec3(0.45, 0.78, 0.43));
        float crownCausticCrescent = pow(saturate(dot(-crownN, crownKeyDir) * 0.74 + 0.40), 2.5) * pow(crownNdV, 0.60);
        float crownBacklit = pow(saturate(dot(crownV, -crownKeyDir + crownN * 0.35)), 2.4) * (0.45 + 0.55 * crownMineralCloud);
        float crownForwardFire = pow(saturate(dot(crownN, crownKeyDir)), 2.0) * (0.28 + 0.72 * crownCrystalVeins);
        float crownCleavage = (crownGemIn.a * 0.85 + crownGemSurf.a * 0.3) * pow(saturate(dot(crownN, normalize(crownV + crownKeyDir))), 24.0);
        ${
          isRuby
            ? /* glsl */ `
        vec3 crownFireColor = vec3(0.90, 0.015, 0.090);
        vec3 crownVeinGlow = vec3(0.98, 0.15, 0.26);
        `
            : /* glsl */ `
        vec3 crownFireColor = vec3(0.042, 0.175, 0.78);
        vec3 crownVeinGlow = vec3(0.24, 0.44, 0.96);
        `
        }
        float crownGemAO = clamp(vCrownAO, 0.44, 1.0);
        outgoingLight += crownFireColor * (crownCausticCrescent * 0.54 + crownBacklit * 0.36 + crownForwardFire * 0.22) * crownGemAO;
        outgoingLight += crownVeinGlow * (pow(crownCrystalVeins, 1.25) * 0.11 * crownNdV + crownCleavage * 0.85) * crownGemAO;
      `;
    } else if (kind === 'coral') {
      mapInjection = /* glsl */ `
        vec4 crownCoral = crownTriplanar(uCrownDetailTex, vCrownLocalPos, vCrownLocalNormal, 72.0);
        diffuseColor.rgb *= mix(0.88, 1.12, crownCoral.b);
      `;
      roughInjection = /* glsl */ `
        roughnessFactor = clamp(0.15 + crownCoral.a * 0.13, 0.11, 0.32);
      `;
      normalInjection = /* glsl */ `
        normal = crownPerturbNormal(-vViewPosition, normal, crownCoral.r, 0.00010);
      `;
      opticalInjection = /* glsl */ `
        vec3 crownV = normalize(cameraPosition - vCrownWorldPos);
        vec3 crownN = normalize(vCrownWorldNormal);
        float crownWaxy = pow(1.0 - saturate(dot(crownN, crownV)), 2.2);
        outgoingLight += vec3(0.68, 0.09, 0.016) * crownWaxy * vCrownAO * 0.13;
      `;
    }

    const aoFloor =
      kind === 'kingfisher_blue'
        ? 0.46
        : kind === 'gold_imperial'
          ? 0.34
          : kind === 'gem_ruby' || kind === 'gem_sapphire'
            ? 0.42
            : kind === 'pearl'
              ? 0.24
              : 0.14;
    const directMin =
      kind === 'silk_green' || kind === 'silk_red' || kind === 'bobin_teal'
        ? 0.34
        : kind === 'gold_antique'
          ? 0.28
          : 0.52;
    const aoFragment = makeCrownAOFragment(aoFloor, directMin);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHARED_CROWN_FRAG_HELPERS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${mapInjection}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughInjection}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normalInjection}`)
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>\n${clearcoatNormalInjection}`
      )
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${aoFragment}`)
      .replace(
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;\n${opticalInjection}`
      );
  };
}

/**
 * Upgrades flat PBR materials on the Nine-Dragon Phoenix Crown into photorealistic museum
 * MeshPhysicalMaterials with baked 3D contact AO, tangent-free triplanar micro-surfaces,
 * organic baroque pearl & tumbled cabochon micro-forms, optical gemstone refraction &
 * crystalline inclusions, anisotropic kingfisher iridescence, chased 24K gold granulation,
 * and woven palace silk twill.
 */
export function enhanceCrownMaterial(
  mat: THREE.Material,
  enableHighShaderFeatures: boolean
): THREE.Material {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
  const name = mat.name || '';
  if (!name.startsWith('Mat_')) return mat;

  const textures = getCrownMicroTextures();
  const calibratedColor = CROWN_PALETTE[name]
    ? new THREE.Color(CROWN_PALETTE[name])
    : mat.color.clone();

  // Keep lightweight MeshStandardMaterial on low tier to save fragment shader cost on mobile WeChat
  if (!enableHighShaderFeatures) {
    mat.color.copy(calibratedColor);
    if (name.includes('Gold')) {
      mat.normalMap = textures.goldNormal;
      mat.normalScale.set(0.26, 0.26);
      mat.metalness = name === 'Mat_Imperial_Gold' ? 0.96 : 0.89;
      mat.roughness = name === 'Mat_Imperial_Gold' ? 0.18 : 0.36;
    } else if (name.includes('Kingfisher') || name.includes('Bobin_Teal')) {
      mat.normalMap = name === 'Mat_Bobin_Teal' ? textures.silkNormal : textures.featherNormal;
      mat.normalScale.set(0.32, 0.32);
      mat.roughness = name === 'Mat_Bobin_Teal' ? 0.34 : 0.26;
      mat.metalness = name === 'Mat_Bobin_Teal' ? 0.14 : 0.3;
    } else if (name.includes('Silk') || name.includes('VioletTrim')) {
      mat.normalMap = textures.silkNormal;
      mat.normalScale.set(0.28, 0.28);
      mat.roughness = name === 'Mat_CrownSilk_Green' ? 0.78 : 0.62;
    } else if (name === 'Mat_Pearl') {
      mat.metalness = 0.18;
      mat.roughness = 0.16;
    } else if (name === 'Mat_Ruby' || name === 'Mat_Sapphire') {
      mat.metalness = 0.06;
      mat.roughness = 0.07;
    }
    mat.envMapIntensity = 1.4;
    mat.needsUpdate = true;
    return mat;
  }

  const phys = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: calibratedColor,
    metalness: mat.metalness,
    roughness: mat.roughness,
    envMapIntensity: 1.55,
  });

  if (name === 'Mat_Imperial_Gold' || name === 'Mat_Antique_Gold') {
    const isImperial = name === 'Mat_Imperial_Gold';
    phys.metalness = isImperial ? 0.98 : 0.9;
    phys.roughness = isImperial ? 0.16 : 0.36;
    phys.envMapIntensity = isImperial ? 2.05 : 1.25;
    phys.clearcoat = isImperial ? 0.12 : 0.04;
    phys.clearcoatRoughness = 0.15;
    attachCrownPhysicalShader(
      phys,
      isImperial ? 'gold_imperial' : 'gold_antique',
      textures.goldDetail
    );
  } else if (name === 'Mat_Bobin_Teal') {
    // Authentic deep royal peacock-cerulean blue Bo-bin lattice (richer blue hue matching 图1 & 图8!)
    phys.roughness = 0.32;
    phys.metalness = 0.15;
    phys.envMapIntensity = 1.35;
    phys.iridescence = 0.32;
    phys.iridescenceIOR = 1.38;
    phys.iridescenceThicknessRange = [340, 420];
    phys.sheen = 0.48;
    phys.sheenColor = new THREE.Color('#3888d9');
    phys.sheenRoughness = 0.42;
    phys.clearcoat = 0.14;
    phys.clearcoatRoughness = 0.3;
    attachCrownPhysicalShader(phys, 'bobin_teal', textures.silkDetail);
  } else if (name === 'Mat_Kingfisher_Blue' || name === 'Mat_Kingfisher_Deep') {
    const isDeep = name === 'Mat_Kingfisher_Deep';
    // Tinted structural metallic reflection with minimal white clearcoat preserves saturated kingfisher blue
    phys.roughness = isDeep ? 0.26 : 0.21;
    phys.metalness = isDeep ? 0.38 : 0.34;
    phys.envMapIntensity = 1.5;
    phys.iridescence = 0.4;
    phys.iridescenceIOR = 1.42;
    phys.iridescenceThicknessRange = [330, 410];
    phys.sheen = 0.2;
    phys.sheenColor = new THREE.Color(isDeep ? '#0a60d8' : '#0ca8f8');
    phys.sheenRoughness = 0.34;
    phys.clearcoat = 0.04;
    phys.clearcoatRoughness = 0.26;
    attachCrownPhysicalShader(
      phys,
      isDeep ? 'kingfisher_deep' : 'kingfisher_blue',
      textures.featherDetail
    );
  } else if (name === 'Mat_Pearl') {
    // Archival freshwater baroque pearls: warm champagne orient & deep specular depth (no chalky sheen wash)
    phys.roughness = 0.09;
    phys.metalness = 0.24;
    phys.envMapIntensity = 2.15;
    phys.clearcoat = 1.0;
    phys.clearcoatRoughness = 0.025;
    phys.iridescence = 0.45;
    phys.iridescenceIOR = 1.34;
    phys.iridescenceThicknessRange = [290, 440];
    phys.sheen = 0.0;
    attachCrownPhysicalShader(phys, 'pearl', textures.pearlDetail);
  } else if (name === 'Mat_Ruby' || name === 'Mat_Sapphire') {
    phys.roughness = 0.05;
    phys.metalness = 0.05;
    phys.ior = 1.77;
    phys.clearcoat = 1.0;
    phys.clearcoatRoughness = 0.025;
    phys.specularIntensity = 1.0;
    phys.reflectivity = 1.0;
    phys.envMapIntensity = 2.15;
    attachCrownPhysicalShader(
      phys,
      name === 'Mat_Ruby' ? 'gem_ruby' : 'gem_sapphire',
      textures.gemDetail
    );
  } else if (name === 'Mat_Coral_Accent') {
    phys.roughness = 0.18;
    phys.metalness = 0.02;
    phys.ior = 1.56;
    phys.clearcoat = 0.76;
    phys.clearcoatRoughness = 0.12;
    phys.envMapIntensity = 1.35;
    attachCrownPhysicalShader(phys, 'coral', textures.pearlDetail);
  } else if (
    name === 'Mat_CrownSilk_Green' ||
    name === 'Mat_RimSilk_Red' ||
    name === 'Mat_Bobin_VioletTrim'
  ) {
    phys.roughness = name === 'Mat_CrownSilk_Green' ? 0.78 : name === 'Mat_RimSilk_Red' ? 0.52 : 0.58;
    phys.metalness = 0.02;
    phys.envMapIntensity = name === 'Mat_CrownSilk_Green' ? 0.76 : 0.96;
    phys.sheen = name === 'Mat_CrownSilk_Green' ? 0.84 : name === 'Mat_RimSilk_Red' ? 0.72 : 0.56;
    phys.sheenRoughness = name === 'Mat_CrownSilk_Green' ? 0.62 : 0.46;
    phys.sheenColor =
      name === 'Mat_Bobin_VioletTrim'
        ? new THREE.Color('#8d6ca0')
        : name === 'Mat_RimSilk_Red'
          ? new THREE.Color('#e25c46')
          : new THREE.Color('#309060');
    attachCrownPhysicalShader(
      phys,
      name === 'Mat_CrownSilk_Green'
        ? 'silk_green'
        : name === 'Mat_RimSilk_Red'
          ? 'silk_red'
          : 'silk_violet',
      textures.silkDetail
    );
  }

  mat.dispose();
  return phys;
}

export function disposeCrownMicroTextures(): void {
  if (!cachedMicroTextures) return;
  cachedMicroTextures.goldDetail.dispose();
  cachedMicroTextures.featherDetail.dispose();
  cachedMicroTextures.silkDetail.dispose();
  cachedMicroTextures.gemDetail.dispose();
  cachedMicroTextures.pearlDetail.dispose();
  cachedMicroTextures.goldNormal.dispose();
  cachedMicroTextures.featherNormal.dispose();
  cachedMicroTextures.silkNormal.dispose();
  cachedMicroTextures = null;
}
