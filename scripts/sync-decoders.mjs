#!/usr/bin/env node
/**
 * Sync local Draco, Basis (KTX2) and Meshopt WASM/JS decoders from node_modules/three
 * into public/decoders/ so domestic WeChat / offline clients never hit blocked overseas CDNs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const threeLibsDir = path.join(rootDir, 'node_modules', 'three', 'examples', 'jsm', 'libs');
const outDir = path.join(rootDir, 'public', 'decoders');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function main() {
  if (!fs.existsSync(threeLibsDir)) {
    console.error(`[sync-decoders] Missing Three.js libs at ${threeLibsDir}. Run npm install first.`);
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });

  const dracoSrc = path.join(threeLibsDir, 'draco');
  const basisSrc = path.join(threeLibsDir, 'basis');
  const meshoptSrc = path.join(threeLibsDir, 'meshopt_decoder.module.js');

  copyDir(dracoSrc, path.join(outDir, 'draco'));
  copyDir(basisSrc, path.join(outDir, 'basis'));
  fs.copyFileSync(meshoptSrc, path.join(outDir, 'meshopt_decoder.module.js'));

  const copied = [];
  function walk(dir, rel = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      const r = path.join(rel, entry.name);
      if (entry.isDirectory()) walk(p, r);
      else copied.push(`${r} (${(fs.statSync(p).size / 1024).toFixed(1)} KB)`);
    }
  }
  walk(outDir);

  console.log(`[sync-decoders] Synced ${copied.length} local decoder files to public/decoders/:`);
  for (const item of copied) console.log(`  - ${item}`);
}

main();
