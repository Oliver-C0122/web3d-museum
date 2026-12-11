#!/usr/bin/env node
/**
 * High-Craft Museum GLB Builder & Normalizer:
 * Combines sculpted museum 3D geometry with archival PBR texture maps synthesized by
 * scripts/synthesize-museum-textures.py (JPEG 1K Albedo + lossless PNG Normal & ORM).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildGLB, normalizeExistingGLB, normalizeParts } from './lib/glb.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const modelsDir = path.join(rootDir, 'public', 'models');
const hdrDir = path.join(rootDir, 'public', 'hdr');
const synthDir = path.join(rootDir, 'scripts', 'generated_textures');

fs.mkdirSync(modelsDir, { recursive: true });
fs.mkdirSync(hdrDir, { recursive: true });

function loadSynthTexture(filename) {
  const fullPath = path.join(synthDir, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing synthesized texture ${fullPath}. Run scripts/synthesize-museum-textures.py first.`);
  }
  const ext = path.extname(filename).toLowerCase();
  return {
    name: path.basename(filename, ext),
    buffer: fs.readFileSync(fullPath),
    mimeType: ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png',
  };
}

/**
 * Decode an 8-bit grayscale PNG (written by Pillow) into { width, height, data: Uint8Array }
 * so 3D mesh displacement matches the synthesized relief albedo/normal pixel-for-pixel!
 */
function readGrayscalePNG(filename) {
  const buf = fs.readFileSync(path.join(synthDir, filename));
  let offset = 8;
  let width = 0;
  let height = 0;
  const idatChunks = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const out = new Uint8Array(width * height);
  const stride = width + 1;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * stride];
    for (let x = 0; x < width; x++) {
      const val = raw[y * stride + 1 + x];
      const a = x > 0 ? out[y * width + x - 1] : 0;
      const b = y > 0 ? out[(y - 1) * width + x] : 0;
      const c = x > 0 && y > 0 ? out[(y - 1) * width + x - 1] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        recon = (val + pr) & 0xff;
      }
      out[y * width + x] = recon;
    }
  }
  return { width, height, data: out };
}

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function safeMerge(geoms, weldTolerance = 1e-4) {
  const prepared = geoms.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      const uvs = new Float32Array(count * 2);
      const pos = g.attributes.position;
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = pos.getX(i) * 2.5 + 0.5;
        uvs[i * 2 + 1] = pos.getY(i) * 2.5 + 0.5;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) throw new Error('Failed to merge geometries');
  if (weldTolerance > 0) {
    const indexed = mergeVertices(merged, weldTolerance);
    merged.dispose();
    return indexed;
  }
  return merged;
}

// ---------------------------------------------------------------------------
// 1. 1K Radiance RGBE HDRI (.hdr) calibrated for warm museum chiaroscuro & AgX
// ---------------------------------------------------------------------------
function floatToRGBE(r, g, b) {
  const v = Math.max(r, g, b);
  if (v < 1e-32) return [0, 0, 0, 0];
  const e = Math.ceil(Math.log2(v));
  const m = v * Math.pow(2, -e);
  if (m < 0.5) {
    const e2 = e - 1;
    const s2 = Math.pow(2, -e2) * 256.0;
    return [
      Math.min(255, Math.floor(r * s2)),
      Math.min(255, Math.floor(g * s2)),
      Math.min(255, Math.floor(b * s2)),
      Math.max(0, Math.min(255, e2 + 128)),
    ];
  }
  const scale = Math.pow(2, -e) * 256.0;
  return [
    Math.min(255, Math.floor(r * scale)),
    Math.min(255, Math.floor(g * scale)),
    Math.min(255, Math.floor(b * scale)),
    Math.max(0, Math.min(255, e + 128)),
  ];
}

function generateMuseumStudioHDR() {
  const w = 1024;
  const h = 512;
  const header = Buffer.from(
    `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\nEXPOSURE=1.0\n\n-Y ${h} +X ${w}\n`,
    'ascii'
  );
  const chunks = [header];
  const rowR = new Uint8Array(w);
  const rowG = new Uint8Array(w);
  const rowB = new Uint8Array(w);
  const rowE = new Uint8Array(w);

  function rleEncodeChannel(data) {
    const out = [];
    let i = 0;
    while (i < data.length) {
      let run = 1;
      while (i + run < data.length && run < 127 && data[i + run] === data[i]) run++;
      if (run >= 4) {
        out.push(128 + run, data[i]);
        i += run;
      } else {
        const start = i;
        let len = 0;
        while (i < data.length && len < 128) {
          let nextRun = 1;
          while (i + nextRun < data.length && nextRun < 4 && data[i + nextRun] === data[i]) nextRun++;
          if (nextRun >= 4 && len > 0) break;
          i++;
          len++;
        }
        out.push(len);
        for (let k = start; k < start + len; k++) out.push(data[k]);
      }
    }
    return Buffer.from(out);
  }

  // Museum gallery deep chiaroscuro envelope + crisp high-CRI fiber-optic jewelry pinpoint spots
  // (Deeper dark reflection gaps + sharper HDR peaks create photographic catchlights on pearls, gems & 24K gold!)
  const panels = [
    { az: 0.0, el: 1.32, sx: 1.15, sy: 0.22, col: [3.4, 3.05, 2.58] },
    { az: 0.78, el: 0.52, sx: 0.4, sy: 0.25, col: [5.0, 4.25, 3.22] },
    { az: -0.98, el: 0.44, sx: 0.35, sy: 0.28, col: [1.95, 2.4, 3.05] },
    { az: -2.42, el: 0.5, sx: 0.32, sy: 0.22, col: [3.4, 2.75, 1.92] },
    { az: 2.38, el: 0.42, sx: 0.28, sy: 0.25, col: [1.65, 2.0, 2.55] },
    { az: 1.57, el: 0.12, sx: 0.46, sy: 0.075, col: [0.82, 0.68, 0.52] },
    { az: -1.57, el: 0.12, sx: 0.46, sy: 0.075, col: [0.64, 0.74, 0.88] },
    // Razor-crisp museum fiber-optic vitrine pinpoint jewelry spotlights (starry micro-catchlights!)
    { az: 0.46, el: 0.88, sx: 0.052, sy: 0.052, col: [32.0, 28.4, 22.8] },
    { az: -0.48, el: 0.8, sx: 0.048, sy: 0.048, col: [26.0, 24.5, 22.5] },
    { az: 1.22, el: 0.62, sx: 0.05, sy: 0.05, col: [24.0, 21.0, 16.5] },
    { az: -1.28, el: 0.65, sx: 0.048, sy: 0.048, col: [19.0, 21.5, 25.5] },
    { az: 2.6, el: 0.72, sx: 0.052, sy: 0.052, col: [23.0, 20.4, 16.2] },
    { az: -2.56, el: 0.76, sx: 0.05, sy: 0.05, col: [24.5, 21.5, 17.0] },
    { az: 0.08, el: 1.18, sx: 0.058, sy: 0.058, col: [28.0, 25.4, 21.6] },
    { az: 0.85, el: 0.26, sx: 0.044, sy: 0.044, col: [16.0, 14.2, 11.2] },
  ];

  const scanHeader = Buffer.from([2, 2, (w >> 8) & 0xff, w & 0xff]);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const el = (0.5 - v) * Math.PI;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const az = (u - 0.5) * Math.PI * 2;
      let r, g, b;
      if (el >= 0) {
        const t = el / (Math.PI * 0.5);
        r = 0.038 + 0.068 * t;
        g = 0.04 + 0.066 * t;
        b = 0.048 + 0.072 * t;
      } else {
        const t = clamp(-el / (Math.PI * 0.5));
        r = 0.036 * (1 - 0.62 * t);
        g = 0.034 * (1 - 0.62 * t);
        b = 0.034 * (1 - 0.58 * t);
      }
      for (const p of panels) {
        let daz = az - p.az;
        while (daz > Math.PI) daz -= Math.PI * 2;
        while (daz < -Math.PI) daz += Math.PI * 2;
        const del = el - p.el;
        const d2 = Math.pow(daz / p.sx, 4) + Math.pow(del / p.sy, 4);
        const wgt = Math.exp(-d2 * 1.55);
        r += p.col[0] * wgt;
        g += p.col[1] * wgt;
        b += p.col[2] * wgt;
      }
      const [rb, gb, bb, eb] = floatToRGBE(r, g, b);
      rowR[x] = rb;
      rowG[x] = gb;
      rowB[x] = bb;
      rowE[x] = eb;
    }
    chunks.push(
      scanHeader,
      rleEncodeChannel(rowR),
      rleEncodeChannel(rowG),
      rleEncodeChannel(rowB),
      rleEncodeChannel(rowE)
    );
  }
  const outPath = path.join(hdrDir, 'museum_studio_1k.hdr');
  const hdrBuf = Buffer.concat(chunks);
  fs.writeFileSync(outPath, hdrBuf);
  console.log(`[assets] Generated chiaroscuro 1K HDRI -> public/hdr/museum_studio_1k.hdr (${(hdrBuf.length / 1024).toFixed(1)} KB)`);
}

// ---------------------------------------------------------------------------
// 2. Exhibit M-01: Nine-Dragon Phoenix Crown (Hero Normalized)
// ---------------------------------------------------------------------------
function buildPhoenixCrown() {
  const srcPath = '/Users/wenxuanchen/nine_dragon_phoenix_crown_3d/nine_dragon_phoenix_crown_assembly.glb';
  const outPath = path.join(modelsDir, 'phoenix-crown.glb');
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Expected local Phoenix Crown GLB at ${srcPath}`);
  }
  const info = normalizeExistingGLB(srcPath, outPath, 0.56);
  console.log(
    `[assets] Normalized Phoenix Crown (Hero) -> public/models/phoenix-crown.glb (${(info.bytes / 1024 / 1024).toFixed(2)} MB)`
  );
}

// ---------------------------------------------------------------------------
// 3. Exhibit M-02: Shang Dynasty Bronze Square Ding (1:1 Relief Displaced from bronze_height.png)
// ---------------------------------------------------------------------------
function buildBronzeDing() {
  const hMap = readGrayscalePNG('bronze_height.png');
  const sampleHeight = (u, v) => {
    const px = Math.max(0, Math.min(hMap.width - 1, Math.round(u * (hMap.width - 1))));
    const py = Math.max(0, Math.min(hMap.height - 1, Math.round((1 - v) * (hMap.height - 1))));
    return hMap.data[py * hMap.width + px] / 255.0;
  };

  const bronzeGeoms = [];
  const flangeGeoms = [];

  // Sculpted cauldron body with 1:1 displacement matching archival Taotie relief texture!
  const body = new THREE.BoxGeometry(0.42, 0.26, 0.32, 48, 30, 36);
  const bPos = body.attributes.position;
  const bUv = body.attributes.uv;

  for (let i = 0; i < bPos.count; i++) {
    let x = bPos.getX(i);
    let y = bPos.getY(i);
    let z = bPos.getZ(i);

    const yn = (y + 0.13) / 0.26;
    const taper = 0.87 + 0.145 * yn + 0.024 * Math.sin(yn * Math.PI);
    const isTop = y > 0.124;
    const isBottom = y < -0.124;

    if (!isTop && !isBottom) {
      const onZFace = Math.abs(Math.abs(z) - 0.16) < 0.002;
      const onXFace = Math.abs(Math.abs(x) - 0.21) < 0.002;
      if (onZFace) {
        const u = (x + 0.21) / 0.42;
        const relief = sampleHeight(u, yn);
        z += Math.sign(z) * (relief - 0.22) * 0.009;
        bUv.setXY(i, u, yn);
      } else if (onXFace) {
        const u = (z + 0.16) / 0.32;
        const relief = sampleHeight(u, yn);
        x += Math.sign(x) * (relief - 0.22) * 0.009;
        bUv.setXY(i, u, yn);
      }
    }
    x *= taper;
    z *= taper;
    if (isTop && Math.abs(x) < 0.168 && Math.abs(z) < 0.122) {
      y -= 0.135;
    }
    bPos.setXYZ(i, x, y + 0.345, z);
  }
  body.computeVertexNormals();
  bronzeGeoms.push(body);

  // Flared stepped lip rim molding (折沿口缘)
  const rimParts = [
    [0, 0.48, 0.166, 0.46, 0.022, 0.042],
    [0, 0.48, -0.166, 0.46, 0.022, 0.042],
    [0.218, 0.48, 0, 0.042, 0.022, 0.355],
    [-0.218, 0.48, 0, 0.042, 0.022, 0.355],
  ];
  for (const [x, y, z, w, h, d] of rimParts) {
    const g = new THREE.BoxGeometry(w, h, d, 6, 2, 6);
    g.translate(x, y, z);
    flangeGeoms.push(g);
  }

  // Four cylindrical ritual pillar legs with matching dark antique cast bronze collars
  const legOffsets = [
    [-0.146, -0.106],
    [0.146, -0.106],
    [-0.146, 0.106],
    [0.146, 0.106],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.CylinderGeometry(0.035, 0.025, 0.25, 32, 12);
    leg.translate(lx, 0.125, lz);
    flangeGeoms.push(leg);

    const foot = new THREE.CylinderGeometry(0.026, 0.032, 0.024, 28);
    foot.translate(lx, 0.012, lz);
    flangeGeoms.push(foot);

    for (const [ry, rRad, tube] of [[0.218, 0.036, 0.007], [0.192, 0.034, 0.005], [0.168, 0.032, 0.004]]) {
      const collar = new THREE.TorusGeometry(rRad, tube, 12, 28);
      collar.rotateX(Math.PI / 2);
      collar.translate(lx, ry, lz);
      flangeGeoms.push(collar);
    }
  }

  // Twin upright arched loop handles (双立耳) cast from unified aged bronze
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.198, 0.478, -0.062),
      new THREE.Vector3(side * 0.208, 0.592, -0.056),
      new THREE.Vector3(side * 0.211, 0.628, 0),
      new THREE.Vector3(side * 0.208, 0.592, 0.056),
      new THREE.Vector3(side * 0.198, 0.478, 0.062),
    ]);
    flangeGeoms.push(new THREE.TubeGeometry(curve, 40, 0.0155, 16, false));
    const innerRib = new THREE.TubeGeometry(curve, 32, 0.006, 10, false);
    innerRib.translate(side * 0.012, 0, 0);
    flangeGeoms.push(innerRib);
  }

  // Eight integrally-cast notched serrated flanges (扉棱) in dark antique bronze
  const flangeCoords = [
    [-0.212, 0.345, 0.162, Math.PI * 0.25],
    [0.212, 0.345, 0.162, -Math.PI * 0.25],
    [-0.212, 0.345, -0.162, -Math.PI * 0.25],
    [0.212, 0.345, -0.162, Math.PI * 0.25],
    [0, 0.345, 0.17, 0],
    [0, 0.345, -0.17, 0],
    [0.22, 0.345, 0, Math.PI * 0.5],
    [-0.22, 0.345, 0, Math.PI * 0.5],
  ];
  for (const [fx, fy, fz, rotY] of flangeCoords) {
    const spine = new THREE.BoxGeometry(0.011, 0.23, 0.012);
    spine.rotateY(rotY);
    spine.translate(fx, fy, fz);
    flangeGeoms.push(spine);
    for (let s = 0; s < 8; s++) {
      const tooth = new THREE.BoxGeometry(0.014, 0.019, 0.023);
      tooth.rotateY(rotY);
      tooth.translate(fx, fy - 0.102 + s * 0.029, fz);
      flangeGeoms.push(tooth);
    }
  }

  const parts = [
    { name: 'Bronze_Cauldron_Taotie', geometry: safeMerge(bronzeGeoms), materialIndex: 0 },
    { name: 'Bronze_Cast_Structure', geometry: safeMerge(flangeGeoms), materialIndex: 1 },
  ];
  normalizeParts(parts, 0.54);

  const glb = buildGLB({
    name: 'Shang_Bronze_Fangding',
    parts,
    textures: [
      loadSynthTexture('bronze_albedo.jpg'),
      loadSynthTexture('bronze_orm.png'),
      loadSynthTexture('bronze_normal.png'),
    ],
    materials: [
      {
        name: 'Mat_Shang_Bronze_Taotie',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicRoughnessTexture: { index: 1 },
          metallicFactor: 1.0,
          roughnessFactor: 1.0,
        },
        occlusionTexture: { index: 1, strength: 0.9 },
        normalTexture: { index: 2, scale: 1.2 },
      },
      {
        name: 'Mat_Shang_Bronze_CastDark',
        pbrMetallicRoughness: {
          baseColorFactor: [0.24, 0.23, 0.19, 1.0],
          metallicFactor: 0.76,
          roughnessFactor: 0.42,
        },
        normalTexture: { index: 2, scale: 0.38 },
      },
    ],
  });

  const outPath = path.join(modelsDir, 'bronze-ding.glb');
  fs.writeFileSync(outPath, glb);
  console.log(`[assets] Built Bronze Ding (archival patina + 1:1 relief) -> public/models/bronze-ding.glb (${(glb.length / 1024).toFixed(1)} KB)`);
}

// ---------------------------------------------------------------------------
// 4. Exhibit M-03: Northern Song Ru Celadon Meiping Vase (Archival Crab-Claw Crackle)
// ---------------------------------------------------------------------------
function buildCeladonMeiping() {
  const profileCtrl = [
    new THREE.Vector2(0.056, 0.009),
    new THREE.Vector2(0.068, 0.016),
    new THREE.Vector2(0.072, 0.058),
    new THREE.Vector2(0.088, 0.148),
    new THREE.Vector2(0.119, 0.258),
    new THREE.Vector2(0.143, 0.348),
    new THREE.Vector2(0.146, 0.400),
    new THREE.Vector2(0.125, 0.444),
    new THREE.Vector2(0.067, 0.469),
    new THREE.Vector2(0.032, 0.479),
    new THREE.Vector2(0.031, 0.499),
    new THREE.Vector2(0.0435, 0.513),
    new THREE.Vector2(0.040, 0.518),
    new THREE.Vector2(0.025, 0.506),
    new THREE.Vector2(0.022, 0.465),
  ];

  const sampled = new THREE.SplineCurve(profileCtrl).getPoints(120);
  for (const pt of sampled) {
    const r1 = Math.exp(-Math.pow((pt.y - 0.375) / 0.0042, 2)) * 0.0034;
    const r2 = Math.exp(-Math.pow((pt.y - 0.358) / 0.0042, 2)) * 0.0030;
    const r3 = Math.exp(-Math.pow((pt.y - 0.188) / 0.0045, 2)) * 0.0024;
    pt.x += r1 + r2 + r3;
  }

  const glazeBody = new THREE.LatheGeometry(sampled, 92);
  glazeBody.computeVertexNormals();

  const footPts = [
    new THREE.Vector2(0.001, 0.010),
    new THREE.Vector2(0.052, 0.010),
    new THREE.Vector2(0.056, 0.0),
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.069, 0.016),
  ];
  const footGeom = new THREE.LatheGeometry(footPts, 68);
  footGeom.computeVertexNormals();

  const parts = [
    { name: 'Celadon_Glaze_Body', geometry: glazeBody, materialIndex: 0 },
    { name: 'Stoneware_Foot', geometry: footGeom, materialIndex: 1 },
  ];
  normalizeParts(parts, 0.5);

  const glb = buildGLB({
    name: 'Song_Ru_Celadon_Meiping',
    parts,
    textures: [
      loadSynthTexture('celadon_albedo.jpg'),
      loadSynthTexture('celadon_normal.png'),
    ],
    materials: [
      {
        name: 'Mat_Ru_Celadon_Glaze',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.01,
          roughnessFactor: 0.15,
        },
        normalTexture: { index: 1, scale: 0.28 },
        extensions: {
          KHR_materials_clearcoat: {
            clearcoatFactor: 1.0,
            clearcoatRoughnessFactor: 0.055,
          },
        },
      },
      {
        name: 'Mat_Sesame_Stoneware',
        pbrMetallicRoughness: {
          baseColorFactor: [0.36, 0.32, 0.29, 1.0],
          metallicFactor: 0.0,
          roughnessFactor: 0.86,
        },
      },
    ],
  });

  const outPath = path.join(modelsDir, 'celadon-meiping.glb');
  fs.writeFileSync(outPath, glb);
  console.log(`[assets] Built Celadon Meiping (archival crab-claw glaze) -> public/models/celadon-meiping.glb (${(glb.length / 1024).toFixed(1)} KB)`);
}

// ---------------------------------------------------------------------------
// 5. Exhibit M-04: Ming Yongle Blue-and-White Porcelain Moonflask (Calligraphic Lotus)
// ---------------------------------------------------------------------------
function buildBlueWhiteMoonflask() {
  const belly = new THREE.SphereGeometry(0.165, 80, 64);
  const pos = belly.attributes.position;
  const uv = belly.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const pu = clamp((x / 0.165) * 0.48 + 0.5, 0.01, 0.99);
    const pv = clamp((y / 0.165) * 0.48 + 0.5, 0.01, 0.99);
    uv.setXY(i, pu, pv);

    z *= 0.45;
    const rXY = Math.hypot(x, y);
    const boss = Math.exp(-Math.pow(rXY / 0.052, 2)) * 0.012;
    z += Math.sign(z || 1) * boss;
    pos.setXYZ(i, x, y + 0.215, z);
  }
  belly.computeVertexNormals();

  const neckProfile = [
    new THREE.Vector2(0.052, 0.345),
    new THREE.Vector2(0.042, 0.366),
    new THREE.Vector2(0.032, 0.396),
    new THREE.Vector2(0.030, 0.425),
    new THREE.Vector2(0.043, 0.449),
    new THREE.Vector2(0.038, 0.469),
    new THREE.Vector2(0.032, 0.483),
    new THREE.Vector2(0.0365, 0.493),
    new THREE.Vector2(0.025, 0.489),
    new THREE.Vector2(0.022, 0.445),
  ];
  const neck = new THREE.LatheGeometry(new THREE.SplineCurve(neckProfile).getPoints(52), 64);

  const foot = new THREE.CylinderGeometry(0.088, 0.098, 0.062, 56);
  foot.scale(1.0, 1.0, 0.56);
  foot.translate(0, 0.031, 0);

  const handleGeoms = [];
  for (const side of [-1, 1]) {
    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.034, 0.438, 0),
      new THREE.Vector3(side * 0.098, 0.446, 0),
      new THREE.Vector3(side * 0.133, 0.405, 0),
      new THREE.Vector3(side * 0.146, 0.345, 0),
      new THREE.Vector3(side * 0.125, 0.304, 0),
    ]);
    const handle = new THREE.TubeGeometry(hCurve, 40, 0.0115, 16, false);
    handle.scale(1.0, 1.0, 0.72);
    handleGeoms.push(handle);

    const ruyi = new THREE.SphereGeometry(0.0165, 18, 14);
    ruyi.scale(0.85, 1.12, 0.65);
    ruyi.translate(side * 0.128, 0.304, 0);
    handleGeoms.push(ruyi);
  }

  const parts = [
    { name: 'Moonflask_Medallion_Body', geometry: belly, materialIndex: 0 },
    { name: 'Moonflask_Neck_And_Foot', geometry: safeMerge([neck, foot]), materialIndex: 1 },
    { name: 'Moonflask_Ruyi_Handles', geometry: safeMerge(handleGeoms), materialIndex: 2 },
  ];
  normalizeParts(parts, 0.48);

  const glb = buildGLB({
    name: 'Ming_BlueWhite_Moonflask',
    parts,
    textures: [
      loadSynthTexture('moonflask_albedo.jpg'),
      loadSynthTexture('moonflask_orm.png'),
      loadSynthTexture('moonflask_normal.png'),
      loadSynthTexture('moonflask_band.jpg'),
    ],
    materials: [
      {
        name: 'Mat_Yongle_Moonflask_Body',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicRoughnessTexture: { index: 1 },
          metallicFactor: 1.0,
          roughnessFactor: 1.0,
        },
        normalTexture: { index: 2, scale: 0.25 },
        extensions: {
          KHR_materials_clearcoat: {
            clearcoatFactor: 1.0,
            clearcoatRoughnessFactor: 0.04,
          },
        },
      },
      {
        name: 'Mat_Yongle_Neck_Band',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 3 },
          metallicFactor: 0.02,
          roughnessFactor: 0.12,
        },
        extensions: {
          KHR_materials_clearcoat: {
            clearcoatFactor: 1.0,
            clearcoatRoughnessFactor: 0.045,
          },
        },
      },
      {
        name: 'Mat_SweetWhite_Glaze',
        pbrMetallicRoughness: {
          baseColorFactor: [0.91, 0.896, 0.858, 1.0],
          metallicFactor: 0.02,
          roughnessFactor: 0.12,
        },
        extensions: {
          KHR_materials_clearcoat: {
            clearcoatFactor: 1.0,
            clearcoatRoughnessFactor: 0.045,
          },
        },
      },
    ],
  });

  const outPath = path.join(modelsDir, 'blue-white-moonflask.glb');
  fs.writeFileSync(outPath, glb);
  console.log(`[assets] Built Blue-and-White Moonflask (calligraphic lotus + iron spots) -> public/models/blue-white-moonflask.glb (${(glb.length / 1024).toFixed(1)} KB)`);
}

// ---------------------------------------------------------------------------
// 6. Exhibit M-05: Liangzhu Jade Cong (Sculpted Corner Masks + Archival Nephrite Veins)
// ---------------------------------------------------------------------------
function buildJadeCong() {
  const jadeGeoms = [];
  const tierCount = 4;
  const tierHeight = 0.082;
  const gap = 0.008;

  for (let t = 0; t < tierCount; t++) {
    const scale = 0.91 + (t / (tierCount - 1)) * 0.11;
    const half = 0.115 * scale;
    const ch = 0.018 * scale;
    const fluteW = 0.023 * scale;
    const fluteD = 0.012 * scale;
    const baseY = 0.025 + t * (tierHeight + gap);

    const shape = new THREE.Shape();
    shape.moveTo(-half + ch, -half);
    shape.lineTo(-fluteW, -half);
    shape.lineTo(-fluteW * 0.7, -half + fluteD);
    shape.lineTo(fluteW * 0.7, -half + fluteD);
    shape.lineTo(fluteW, -half);
    shape.lineTo(half - ch, -half);
    shape.lineTo(half, -half + ch);

    shape.lineTo(half, -fluteW);
    shape.lineTo(half - fluteD, -fluteW * 0.7);
    shape.lineTo(half - fluteD, fluteW * 0.7);
    shape.lineTo(half, fluteW);
    shape.lineTo(half, half - ch);
    shape.lineTo(half - ch, half);

    shape.lineTo(fluteW, half);
    shape.lineTo(fluteW * 0.7, half - fluteD);
    shape.lineTo(-fluteW * 0.7, half - fluteD);
    shape.lineTo(-fluteW, half);
    shape.lineTo(-half + ch, half);
    shape.lineTo(-half, half - ch);

    shape.lineTo(-half, fluteW);
    shape.lineTo(-half + fluteD, fluteW * 0.7);
    shape.lineTo(-half + fluteD, -fluteW * 0.7);
    shape.lineTo(-half, -fluteW);
    shape.lineTo(-half, -half + ch);
    shape.closePath();

    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.072, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const tier = new THREE.ExtrudeGeometry(shape, {
      depth: tierHeight,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.0035,
      bevelSegments: 3,
      curveSegments: 32,
    });
    tier.rotateX(-Math.PI / 2);
    tier.translate(0, baseY, 0);
    jadeGeoms.push(tier);

    const corners = [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    for (const [cx, cz] of corners) {
      for (const barYOffset of [0.064, 0.051]) {
        const barX = new THREE.BoxGeometry(0.068 * scale, 0.0065, 0.007);
        barX.translate(cx * (half - 0.036 * scale), baseY + barYOffset, cz * (half + 0.002));
        jadeGeoms.push(barX);

        const barZ = new THREE.BoxGeometry(0.007, 0.0065, 0.068 * scale);
        barZ.translate(cx * (half + 0.002), baseY + barYOffset, cz * (half - 0.036 * scale));
        jadeGeoms.push(barZ);
      }
      const eye1 = new THREE.TorusGeometry(0.009 * scale, 0.0026, 8, 18);
      eye1.scale(1.25, 0.85, 0.55);
      eye1.translate(cx * (half - 0.036 * scale), baseY + 0.032, cz * (half + 0.003));
      jadeGeoms.push(eye1);

      const eye2 = new THREE.TorusGeometry(0.009 * scale, 0.0026, 8, 18);
      eye2.rotateY(Math.PI / 2);
      eye2.scale(0.55, 0.85, 1.25);
      eye2.translate(cx * (half + 0.003), baseY + 0.032, cz * (half - 0.036 * scale));
      jadeGeoms.push(eye2);

      const bridge = new THREE.BoxGeometry(0.022 * scale, 0.009, 0.022 * scale);
      bridge.rotateY(Math.PI / 4);
      bridge.translate(cx * (half - 0.006 * scale), baseY + 0.016, cz * (half - 0.006 * scale));
      jadeGeoms.push(bridge);
    }
  }

  const totalH = 0.025 + tierCount * (tierHeight + gap) + 0.022;
  const collarProfile = [
    new THREE.Vector2(0.070, 0.0),
    new THREE.Vector2(0.088, 0.0),
    new THREE.Vector2(0.090, 0.024),
    new THREE.Vector2(0.084, 0.028),
    new THREE.Vector2(0.084, totalH - 0.028),
    new THREE.Vector2(0.090, totalH - 0.024),
    new THREE.Vector2(0.088, totalH),
    new THREE.Vector2(0.070, totalH),
    new THREE.Vector2(0.068, totalH - 0.008),
    new THREE.Vector2(0.068, 0.008),
    new THREE.Vector2(0.070, 0.0),
  ];
  jadeGeoms.push(new THREE.LatheGeometry(collarProfile, 68));

  const mergedJade = safeMerge(jadeGeoms);
  // Apply clean triplanar box-projected UVs so mineral veining flows naturally across every face & corner!
  const jPos = mergedJade.attributes.position;
  const jNorm = mergedJade.attributes.normal;
  const jUv = new Float32Array(jPos.count * 2);
  for (let i = 0; i < jPos.count; i++) {
    const x = jPos.getX(i);
    const y = jPos.getY(i);
    const z = jPos.getZ(i);
    const nx = Math.abs(jNorm.getX(i));
    const ny = Math.abs(jNorm.getY(i));
    const nz = Math.abs(jNorm.getZ(i));
    if (ny >= nx && ny >= nz) {
      jUv[i * 2] = x * 2.8 + 0.5;
      jUv[i * 2 + 1] = z * 2.8 + 0.5;
    } else if (nx >= nz) {
      jUv[i * 2] = z * 2.8 + 0.5;
      jUv[i * 2 + 1] = y * 2.4;
    } else {
      jUv[i * 2] = x * 2.8 + 0.5;
      jUv[i * 2 + 1] = y * 2.4;
    }
  }
  mergedJade.setAttribute('uv', new THREE.BufferAttribute(jUv, 2));

  const parts = [{ name: 'Liangzhu_Jade_Cong_Carved', geometry: mergedJade, materialIndex: 0 }];
  normalizeParts(parts, 0.42);

  const glb = buildGLB({
    name: 'Liangzhu_Jade_Cong',
    parts,
    textures: [
      loadSynthTexture('jade_albedo.jpg'),
      loadSynthTexture('jade_orm.png'),
      loadSynthTexture('jade_normal.png'),
    ],
    materials: [
      {
        name: 'Mat_Liangzhu_Nephrite',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicRoughnessTexture: { index: 1 },
          metallicFactor: 1.0,
          roughnessFactor: 1.0,
        },
        occlusionTexture: { index: 1, strength: 0.75 },
        normalTexture: { index: 2, scale: 0.42 },
        extensions: {
          KHR_materials_clearcoat: {
            clearcoatFactor: 0.78,
            clearcoatRoughnessFactor: 0.14,
          },
        },
      },
    ],
  });

  const outPath = path.join(modelsDir, 'jade-cong.glb');
  fs.writeFileSync(outPath, glb);
  console.log(`[assets] Built Jade Cong (triplanar archival nephrite) -> public/models/jade-cong.glb (${(glb.length / 1024).toFixed(1)} KB)`);
}

// ---------------------------------------------------------------------------
// 7. Exhibit M-06: Tang Dynasty Gilt-Bronze Lotus Censer (Antique Hammered 22K Gold + Stippling)
// ---------------------------------------------------------------------------
function buildGiltCenser() {
  const goldGeoms = [];
  const silverInlayGeoms = [];

  const stemProfile = [
    new THREE.Vector2(0.095, 0.0),
    new THREE.Vector2(0.120, 0.008),
    new THREE.Vector2(0.114, 0.026),
    new THREE.Vector2(0.088, 0.052),
    new THREE.Vector2(0.044, 0.088),
    new THREE.Vector2(0.030, 0.132),
    new THREE.Vector2(0.044, 0.154),
    new THREE.Vector2(0.029, 0.176),
    new THREE.Vector2(0.052, 0.215),
    new THREE.Vector2(0.125, 0.248),
    new THREE.Vector2(0.145, 0.295),
    new THREE.Vector2(0.152, 0.338),
    new THREE.Vector2(0.168, 0.352),
    new THREE.Vector2(0.142, 0.354),
  ];
  goldGeoms.push(new THREE.LatheGeometry(new THREE.SplineCurve(stemProfile).getPoints(92), 76));

  const petalCount = 12;
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const aOff = a + Math.PI / petalCount;

    const petal = new THREE.SphereGeometry(0.035, 16, 12);
    petal.scale(0.92, 1.58, 0.34);
    petal.rotateX(-0.22);
    petal.rotateY(a);
    petal.translate(Math.sin(a) * 0.138, 0.294, Math.cos(a) * 0.138);
    goldGeoms.push(petal);

    const petal2 = new THREE.SphereGeometry(0.029, 14, 10);
    petal2.scale(0.85, 1.48, 0.28);
    petal2.rotateX(-0.16);
    petal2.rotateY(aOff);
    petal2.translate(Math.sin(aOff) * 0.134, 0.308, Math.cos(aOff) * 0.134);
    goldGeoms.push(petal2);

    const bPetal = new THREE.SphereGeometry(0.029, 14, 10);
    bPetal.scale(0.88, 1.38, 0.32);
    bPetal.rotateX(0.55);
    bPetal.rotateY(aOff);
    bPetal.translate(Math.sin(aOff) * 0.094, 0.042, Math.cos(aOff) * 0.094);
    goldGeoms.push(bPetal);
  }

  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const bead = new THREE.SphereGeometry(0.0062, 10, 8);
    bead.translate(Math.sin(a) * 0.164, 0.352, Math.cos(a) * 0.164);
    goldGeoms.push(bead);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const bead = new THREE.SphereGeometry(0.0055, 8, 8);
    bead.translate(Math.sin(a) * 0.043, 0.154, Math.cos(a) * 0.043);
    goldGeoms.push(bead);
  }

  const lidBase = new THREE.TorusGeometry(0.138, 0.011, 14, 52);
  lidBase.rotateX(Math.PI / 2);
  lidBase.translate(0, 0.358, 0);
  goldGeoms.push(lidBase);

  const smokeCore = new THREE.SphereGeometry(0.123, 40, 22, 0, Math.PI * 2, 0, Math.PI * 0.5);
  smokeCore.scale(1, 0.92, 1);
  smokeCore.translate(0, 0.356, 0);
  silverInlayGeoms.push(smokeCore);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ribA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.sin(a) * 0.138, 0.358, Math.cos(a) * 0.138),
      new THREE.Vector3(Math.sin(a + 0.18) * 0.128, 0.422, Math.cos(a + 0.18) * 0.128),
      new THREE.Vector3(Math.sin(a + 0.30) * 0.078, 0.468, Math.cos(a + 0.30) * 0.078),
      new THREE.Vector3(Math.sin(a + 0.24) * 0.025, 0.488, Math.cos(a + 0.24) * 0.025),
    ]);
    goldGeoms.push(new THREE.TubeGeometry(ribA, 22, 0.0058, 10, false));

    const ribB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.sin(a) * 0.138, 0.358, Math.cos(a) * 0.138),
      new THREE.Vector3(Math.sin(a - 0.18) * 0.128, 0.422, Math.cos(a - 0.18) * 0.128),
      new THREE.Vector3(Math.sin(a - 0.30) * 0.078, 0.468, Math.cos(a - 0.30) * 0.078),
      new THREE.Vector3(Math.sin(a - 0.24) * 0.025, 0.488, Math.cos(a - 0.24) * 0.025),
    ]);
    goldGeoms.push(new THREE.TubeGeometry(ribB, 22, 0.0046, 8, false));
  }

  for (const [ry, rad] of [[0.408, 0.124], [0.456, 0.088]]) {
    const midRing = new THREE.TorusGeometry(rad, 0.0055, 10, 48);
    midRing.rotateX(Math.PI / 2);
    midRing.translate(0, ry, 0);
    goldGeoms.push(midRing);
  }

  const finialPts = [
    new THREE.Vector2(0.038, 0.482),
    new THREE.Vector2(0.026, 0.496),
    new THREE.Vector2(0.014, 0.508),
    new THREE.Vector2(0.025, 0.528),
    new THREE.Vector2(0.019, 0.556),
    new THREE.Vector2(0.006, 0.580),
    new THREE.Vector2(0.001, 0.592),
  ];
  goldGeoms.push(new THREE.LatheGeometry(new THREE.SplineCurve(finialPts).getPoints(34), 36));

  for (const [ry, r] of [[0.132, 0.034], [0.176, 0.034], [0.346, 0.156]]) {
    const ring = new THREE.TorusGeometry(r, 0.0045, 10, 42);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, ry, 0);
    silverInlayGeoms.push(ring);
  }

  const parts = [
    { name: 'Tang_Gilt_Gold_Filigree', geometry: safeMerge(goldGeoms), materialIndex: 0 },
    { name: 'Tang_Oxidized_Silver_Core', geometry: safeMerge(silverInlayGeoms), materialIndex: 1 },
  ];
  normalizeParts(parts, 0.52);

  const glb = buildGLB({
    name: 'Tang_Gilt_Lotus_Censer',
    parts,
    textures: [
      loadSynthTexture('gilt_albedo.jpg'),
      loadSynthTexture('gilt_orm.png'),
      loadSynthTexture('gilt_normal.png'),
    ],
    materials: [
      {
        name: 'Mat_Tang_Imperial_Gilt',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicRoughnessTexture: { index: 1 },
          metallicFactor: 1.0,
          roughnessFactor: 1.0,
        },
        occlusionTexture: { index: 1, strength: 0.65 },
        normalTexture: { index: 2, scale: 0.45 },
      },
      {
        name: 'Mat_Oxidized_Silver_Inlay',
        pbrMetallicRoughness: {
          baseColorFactor: [0.17, 0.16, 0.19, 1.0],
          metallicFactor: 0.88,
          roughnessFactor: 0.40,
        },
      },
    ],
  });

  const outPath = path.join(modelsDir, 'gilt-censer.glb');
  fs.writeFileSync(outPath, glb);
  console.log(`[assets] Built Tang Gilt Censer (archival hammered 22K gold) -> public/models/gilt-censer.glb (${(glb.length / 1024).toFixed(1)} KB)`);
}

function main() {
  generateMuseumStudioHDR();
  buildPhoenixCrown();
  buildBronzeDing();
  buildCeladonMeiping();
  buildBlueWhiteMoonflask();
  buildJadeCong();
  buildGiltCenser();
  console.log('[assets] All archival-textured museum GLBs built cleanly.');
}

main();
