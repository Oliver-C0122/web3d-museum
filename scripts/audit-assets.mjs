#!/usr/bin/env node
/**
 * QA Engineering Asset Budget Auditor (TECH_STACK.md §4.1)
 * Verifies:
 *  - Single .glb file size <= 5 MB
 *  - Desktop Hero gallery total payload <= 10 MB
 *  - Mobile WeChat LOD gallery total payload <= 10 MB (uses phoenix-crown-mobile.glb)
 *  - Embedded & standalone texture resolution <= 2048 x 2048
 *  - Local Draco / Basis(KTX2) / Meshopt WASM decoders present under public/decoders/
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

const BUDGET = {
  maxSingleModelMB: 5.0,
  maxTotalGalleryMB: 10.0,
  maxTextureDim: 2048,
  warnTriangles: 100_000,
};

function readImageDimensions(buf) {
  // PNG IHDR
  if (buf.length >= 24 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // JPEG SOF0 / SOF1 / SOF2
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return {
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      const segLen = buf.readUInt16BE(i + 2);
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  return null;
}

function inspectGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'glTF') throw new Error(`Invalid GLB header in ${filePath}`);

  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;

  const meshTris = (gltf.meshes || []).map((mesh) => {
    let t = 0;
    for (const prim of mesh.primitives || []) {
      const count =
        typeof prim.indices === 'number'
          ? gltf.accessors[prim.indices].count
          : gltf.accessors[prim.attributes.POSITION].count;
      t += Math.floor(count / 3);
    }
    return t;
  });

  const uniqueTris = meshTris.reduce((a, b) => a + b, 0);
  let instancedTris = 0;
  let meshNodeCount = 0;
  for (const node of gltf.nodes || []) {
    if (typeof node.mesh === 'number') {
      meshNodeCount += 1;
      instancedTris += meshTris[node.mesh] || 0;
    }
  }

  let maxTexW = 0;
  let maxTexH = 0;
  for (const img of gltf.images || []) {
    if (typeof img.bufferView === 'number') {
      const bv = gltf.bufferViews[img.bufferView];
      const slice = buf.subarray(
        binOffset + (bv.byteOffset || 0),
        binOffset + (bv.byteOffset || 0) + bv.byteLength
      );
      const dims = readImageDimensions(slice);
      if (dims) {
        maxTexW = Math.max(maxTexW, dims.width);
        maxTexH = Math.max(maxTexH, dims.height);
      }
    }
  }

  return {
    file: path.basename(filePath),
    bytes: buf.length,
    sizeMB: buf.length / (1024 * 1024),
    uniqueTris,
    instancedTris,
    meshes: (gltf.meshes || []).length,
    meshNodes: meshNodeCount,
    materials: (gltf.materials || []).length,
    images: (gltf.images || []).length,
    maxTexDim: Math.max(maxTexW, maxTexH),
  };
}

function main() {
  let failures = 0;
  let warnings = 0;
  let desktopModelBytes = 0;
  let mobileModelBytes = 0;
  let envAndTexBytes = 0;

  console.log('\n=== Web 3D Museum · QA Asset Budget Audit ===\n');

  const modelsDir = path.join(publicDir, 'models');
  const modelFiles = fs.existsSync(modelsDir)
    ? fs.readdirSync(modelsDir).filter((f) => f.endsWith('.glb')).sort()
    : [];

  console.log('1) 3D Artifact Models (public/models/*.glb):');
  for (const file of modelFiles) {
    const fullPath = path.join(modelsDir, file);
    const info = inspectGLB(fullPath);

    // Desktop loads hero crown + 5 exhibits; Mobile WeChat loads mobile-lod crown + 5 exhibits
    if (file === 'phoenix-crown-mobile.glb') {
      mobileModelBytes += info.bytes;
    } else if (file === 'phoenix-crown.glb') {
      desktopModelBytes += info.bytes;
    } else {
      desktopModelBytes += info.bytes;
      mobileModelBytes += info.bytes;
    }

    const sizeOk = info.sizeMB <= BUDGET.maxSingleModelMB;
    const texOk = info.maxTexDim <= BUDGET.maxTextureDim;
    const triWarn = info.uniqueTris > BUDGET.warnTriangles;

    if (!sizeOk || !texOk) failures += 1;
    if (triWarn) warnings += 1;

    const status = !sizeOk || !texOk ? 'FAIL' : triWarn ? 'WARN' : 'PASS';
    console.log(
      `  [${status}] ${info.file.padEnd(26)} | ${info.sizeMB.toFixed(2)} MB | ` +
        `uniqueTris=${info.uniqueTris.toLocaleString().padStart(7)} | ` +
        `instTris=${info.instancedTris.toLocaleString().padStart(7)} | ` +
        `maxTex=${String(info.maxTexDim || 'none').padStart(4)}`
    );
  }

  console.log('\n2) HDRI & Baked Gallery Textures:');
  for (const sub of ['hdr', 'textures']) {
    const dir = path.join(publicDir, sub);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      const fullPath = path.join(dir, file);
      if (fs.statSync(fullPath).isDirectory()) continue;
      const bytes = fs.statSync(fullPath).size;
      envAndTexBytes += bytes;
      let dimsLabel = '-';
      if (file.endsWith('.png') || file.endsWith('.jpg') || file.endsWith('.jpeg')) {
        const dims = readImageDimensions(fs.readFileSync(fullPath));
        if (dims) {
          dimsLabel = `${dims.width}x${dims.height}`;
          if (Math.max(dims.width, dims.height) > BUDGET.maxTextureDim) {
            failures += 1;
            console.log(`  [FAIL] ${sub}/${file} exceeds ${BUDGET.maxTextureDim}px (${dimsLabel})`);
            continue;
          }
        }
      }
      console.log(
        `  [PASS] ${(sub + '/' + file).padEnd(34)} | ${(bytes / 1024).toFixed(1).padStart(7)} KB | dim=${dimsLabel}`
      );
    }
  }

  console.log('\n3) Local WASM/JS Decoders (WeChat / Domestic Network Safe):');
  const requiredDecoders = [
    'decoders/draco/gltf/draco_decoder.wasm',
    'decoders/draco/gltf/draco_wasm_wrapper.js',
    'decoders/basis/basis_transcoder.wasm',
    'decoders/basis/basis_transcoder.js',
    'decoders/meshopt_decoder.module.js',
  ];
  for (const rel of requiredDecoders) {
    const exists = fs.existsSync(path.join(publicDir, rel));
    if (!exists) failures += 1;
    console.log(`  [${exists ? 'PASS' : 'FAIL'}] public/${rel}`);
  }

  const desktopMB = (desktopModelBytes + envAndTexBytes) / (1024 * 1024);
  const mobileMB = (mobileModelBytes + envAndTexBytes) / (1024 * 1024);
  const desktopOk = desktopMB <= BUDGET.maxTotalGalleryMB;
  const mobileOk = mobileMB <= BUDGET.maxTotalGalleryMB;
  if (!desktopOk || !mobileOk) failures += 1;

  console.log('\n4) Summary:');
  console.log(
    `  [${desktopOk ? 'PASS' : 'FAIL'}] Desktop Hero Payload (Hero Crown + 5 GLBs + HDRI + Lightmaps): ${desktopMB.toFixed(2)} MB / ${BUDGET.maxTotalGalleryMB.toFixed(1)} MB`
  );
  console.log(
    `  [${mobileOk ? 'PASS' : 'FAIL'}] Mobile WeChat Payload (Mobile LOD + 5 GLBs + HDRI + Lightmaps): ${mobileMB.toFixed(2)} MB / ${BUDGET.maxTotalGalleryMB.toFixed(1)} MB`
  );
  console.log(`  Result: ${failures} failure(s), ${warnings} advisory warning(s)\n`);

  if (failures > 0) process.exit(1);
}

main();
