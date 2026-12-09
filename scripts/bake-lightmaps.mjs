#!/usr/bin/env node
/**
 * High-Precision Static Lightmap & Architectural Surface Baker (Route 3 Upgrade)
 * Simulates Cycles global illumination for the 108㎡ minimalist museum gallery:
 *  - Rectangular skylight diffuser soft GI bounce
 *  - Warm museum track spotlight cones centered over all 6 exhibits
 *  - Multi-radius soft contact AO beneath pedestals, central dais step, lounge bench & walls
 *  - North apse shrine niche warm vertical accent wash
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG } from './lib/png.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const texDir = path.join(rootDir, 'public', 'textures');
fs.mkdirSync(texDir, { recursive: true });

const ROOM_W = 12.0;
const ROOM_D = 9.0;

const PEDESTALS = [
  { x: 0.0, z: -0.35, rx: 0.64, rz: 0.64, spotStrength: 1.05, round: true },
  { x: -3.85, z: -1.95, rx: 0.46, rz: 0.46, spotStrength: 0.88, round: false },
  { x: 3.85, z: -1.95, rx: 0.46, rz: 0.46, spotStrength: 0.88, round: false },
  { x: -3.85, z: 1.55, rx: 0.46, rz: 0.46, spotStrength: 0.84, round: false },
  { x: 3.85, z: 1.55, rx: 0.46, rz: 0.46, spotStrength: 0.84, round: false },
  { x: 0.0, z: -3.45, rx: 0.54, rz: 0.47, spotStrength: 0.96, round: false },
];

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function toByte(v) {
  return Math.round(clamp(v, 0, 1) * 255);
}

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function bakeFloorLightmap() {
  const w = 1024;
  const h = 1024;
  const px = new Uint8Array(w * h * 3);

  for (let py = 0; py < h; py++) {
    const v = (py + 0.5) / h;
    const z = (0.5 - v) * ROOM_D;

    for (let pxIdx = 0; pxIdx < w; pxIdx++) {
      const u = (pxIdx + 0.5) / w;
      const x = (u - 0.5) * ROOM_W;

      // Rectangular central ceiling skylight GI wash (4.4m x 1.8m overhead aperture)
      const skyDx = Math.max(0, Math.abs(x) - 2.1);
      const skyDz = Math.max(0, Math.abs(z) - 0.85);
      const skyDist = Math.hypot(skyDx, skyDz);
      const skylight = 0.21 + 0.27 * Math.exp(-(skyDist * skyDist) / 7.5);

      let r = skylight * 0.93;
      let g = skylight * 0.95;
      let b = skylight * 1.03;

      // Warm museum gallery track spotlights projecting soft pools around each pedestal
      for (const ped of PEDESTALS) {
        const dx = x - ped.x;
        const dz = z - ped.z;
        const d2 = dx * dx + dz * dz;
        const tightBeam = Math.exp(-d2 / 1.45) * 0.36 * ped.spotStrength;
        const softBounce = Math.exp(-d2 / 4.2) * 0.22 * ped.spotStrength;
        const beam = tightBeam + softBounce;
        r += beam * 1.1;
        g += beam * 0.95;
        b += beam * 0.74;
      }

      // Wall perimeter + north apse pilaster ambient occlusion
      const wallDistX = ROOM_W * 0.5 - Math.abs(x);
      const wallDistZ = ROOM_D * 0.5 - Math.abs(z);
      const minWallDist = Math.min(wallDistX, wallDistZ);
      const wallAO = 0.42 + 0.58 * (1 - Math.exp(-minWallDist / 0.58));

      // Central dais step subtle rim contact AO (2.35m x 2.35m centered at z=-0.35)
      const daisDx = Math.max(0, Math.abs(x) - 1.18);
      const daisDz = Math.max(0, Math.abs(z + 0.35) - 1.18);
      const daisDist = Math.hypot(daisDx, daisDz);
      const daisAO = daisDist > 0 ? 0.68 + 0.32 * (1 - Math.exp(-daisDist / 0.22)) : 1.0;

      // South lounge bench footprint AO (2.1m x 0.56m at z=2.95)
      const benchDx = Math.max(0, Math.abs(x) - 1.02);
      const benchDz = Math.max(0, Math.abs(z - 2.95) - 0.26);
      const benchDist = Math.hypot(benchDx, benchDz);
      const benchAO = 0.45 + 0.55 * (1 - Math.exp(-benchDist / 0.28));

      // Pedestal footprint soft two-stage contact shadow AO
      let pedAO = 1.0;
      for (const ped of PEDESTALS) {
        let edgeDist;
        if (ped.round) {
          edgeDist = Math.max(0, Math.hypot(x - ped.x, z - ped.z) - ped.rx * 0.88);
        } else {
          const ndx = Math.max(0, Math.abs(x - ped.x) - ped.rx * 0.86);
          const ndz = Math.max(0, Math.abs(z - ped.z) - ped.rz * 0.86);
          edgeDist = Math.hypot(ndx, ndz);
        }
        const tight = 0.20 + 0.80 * (1 - Math.exp(-edgeDist / 0.16));
        const wide = 0.62 + 0.38 * (1 - Math.exp(-edgeDist / 0.55));
        pedAO = Math.min(pedAO, tight * wide);
      }

      const ao = wallAO * daisAO * benchAO * pedAO;
      const idx = (py * w + pxIdx) * 3;
      px[idx] = toByte(r * ao);
      px[idx + 1] = toByte(g * ao);
      px[idx + 2] = toByte(b * ao);
    }
  }

  const outPath = path.join(texDir, 'hall_floor_lightmap.png');
  const buf = encodePNG(w, h, px, 3);
  fs.writeFileSync(outPath, buf);
  console.log(`[lightmap] Baked 1.5K floor GI lightmap -> public/textures/hall_floor_lightmap.png (${(buf.length / 1024).toFixed(1)} KB)`);
}

function bakeWallLightmap() {
  const w = 1024;
  const h = 512;
  const px = new Uint8Array(w * h * 3);

  const washes = [0.16, 0.5, 0.84];

  for (let py = 0; py < h; py++) {
    const v = 1 - (py + 0.5) / h;

    for (let pxIdx = 0; pxIdx < w; pxIdx++) {
      const u = (pxIdx + 0.5) / w;

      // Upper recessed architectural ceiling cove grazing light
      const coveGlow = Math.exp(-Math.pow((1 - v) / 0.24, 1.9)) * 0.48;
      let r = 0.25 + coveGlow * 1.08;
      let g = 0.25 + coveGlow * 0.96;
      let b = 0.27 + coveGlow * 0.82;

      // Gallery track spotlight scallops illuminating wall bays & central north shrine niche
      for (const wx of washes) {
        const isCenter = wx === 0.5;
        const dx = (u - wx) * (isCenter ? 3.8 : 4.5);
        const dy = (v - 0.56) * 1.85;
        const cone = Math.exp(-(dx * dx * 1.7 + dy * dy * 1.35)) * (isCenter ? 0.54 : 0.40);
        r += cone * 1.1;
        g += cone * 0.94;
        b += cone * 0.74;
      }

      // Recessed baseboard shadow reveal + corner AO
      const floorAO = 0.38 + 0.62 * (1 - Math.exp(-v / 0.14));
      const ceilEdgeAO = 0.82 + 0.18 * (1 - Math.exp(-(1 - v) / 0.05));
      const sideDist = Math.min(u, 1 - u);
      const cornerAO = 0.52 + 0.48 * (1 - Math.exp(-sideDist / 0.085));
      const ao = floorAO * ceilEdgeAO * cornerAO;

      const idx = (py * w + pxIdx) * 3;
      px[idx] = toByte(r * ao);
      px[idx + 1] = toByte(g * ao);
      px[idx + 2] = toByte(b * ao);
    }
  }

  const outPath = path.join(texDir, 'hall_wall_lightmap.png');
  const buf = encodePNG(w, h, px, 3);
  fs.writeFileSync(outPath, buf);
  console.log(`[lightmap] Baked 1.5K wall GI lightmap -> public/textures/hall_wall_lightmap.png (${(buf.length / 1024).toFixed(1)} KB)`);
}

function generateFloorStoneTexture() {
  const s = 512;
  const px = new Uint8Array(s * s * 3);
  const grid = 2;

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n1 = smoothNoise((u * 8) % 8, (v * 8) % 8);
      const n2 = smoothNoise((u * 24) % 24, (v * 24) % 24);
      const tileX = Math.floor(u * grid);
      const tileY = Math.floor(v * grid);
      const tileTone = (hash2(tileX + 1.3, tileY + 4.7) - 0.5) * 0.026;

      const fx = (u * grid) % 1;
      const fy = (v * grid) % 1;
      const seam = fx < 0.008 || fx > 0.992 || fy < 0.008 || fy > 0.992 ? 0.68 : 1.0;

      const base = (0.172 + tileTone + (n1 - 0.5) * 0.032 + (n2 - 0.5) * 0.018) * seam;
      const idx = (y * s + x) * 3;
      px[idx] = toByte(base * 1.02);
      px[idx + 1] = toByte(base * 1.0);
      px[idx + 2] = toByte(base * 1.04);
    }
  }

  const outPath = path.join(texDir, 'terrazzo_albedo.png');
  const buf = encodePNG(s, s, px, 3);
  fs.writeFileSync(outPath, buf);
  console.log(`[lightmap] Generated stone tile texture -> public/textures/terrazzo_albedo.png (${(buf.length / 1024).toFixed(1)} KB)`);
}

function generateWallPlasterTexture() {
  const s = 512;
  const px = new Uint8Array(s * s * 3);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n1 = smoothNoise((u * 10) % 10, (v * 10) % 10);
      const n2 = smoothNoise((u * 36) % 36, (v * 36) % 36);
      const base = 0.215 + (n1 - 0.5) * 0.03 + (n2 - 0.5) * 0.014;
      const idx = (y * s + x) * 3;
      px[idx] = toByte(base * 1.02);
      px[idx + 1] = toByte(base * 0.99);
      px[idx + 2] = toByte(base * 0.97);
    }
  }

  const outPath = path.join(texDir, 'plaster_albedo.png');
  const buf = encodePNG(s, s, px, 3);
  fs.writeFileSync(outPath, buf);
  console.log(`[lightmap] Generated plaster texture -> public/textures/plaster_albedo.png (${(buf.length / 1024).toFixed(1)} KB)`);
}

function main() {
  bakeFloorLightmap();
  bakeWallLightmap();
  console.log('[lightmap] Gallery GI floor & wall lightmaps complete.');
}

main();
