#!/usr/bin/env node
/**
 * Production GLB compression pipeline using @gltf-transform/cli (TECH_STACK.md §3.3).
 *
 * Usage:
 *   node scripts/optimize-assets.mjs --mode webp   # Plan A: Meshopt + WebP (zero extra native tools)
 *   node scripts/optimize-assets.mjs --mode ktx2   # Plan B: Meshopt + KTX2 ETC1S (requires KTX-Software toktx)
 *
 * Reads raw models from ./raw_models/*.glb (or overrides public/models/*.glb if --in-place)
 * and outputs compressed .glb files into public/models/.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const modeIdx = args.indexOf('--mode');
const mode = modeIdx >= 0 ? args[modeIdx + 1] : 'webp';
const inPlace = args.includes('--in-place');

const srcDir = inPlace
  ? path.join(rootDir, 'public', 'models')
  : path.join(rootDir, 'raw_models');
const outDir = path.join(rootDir, 'public', 'models');

function hasCommand(cmd) {
  const res = spawnSync('which', [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function main() {
  if (!hasCommand('gltf-transform')) {
    console.error('[optimize-assets] `gltf-transform` CLI is not installed on this machine.');
    console.error('Install once on a networked machine via:');
    console.error('  npm install -g @gltf-transform/cli');
    process.exit(1);
  }

  if (mode === 'ktx2' && !hasCommand('toktx')) {
    console.error('[optimize-assets] Plan B (ktx2) requires KTX-Software (`toktx`) in PATH.');
    console.error('Install via Homebrew: brew install ktx-software  (or switch to --mode webp)');
    process.exit(1);
  }

  if (!fs.existsSync(srcDir)) {
    console.log(`[optimize-assets] Source directory ${srcDir} does not exist.`);
    console.log('Place raw Blender/Smithsonian .glb models in raw_models/ or pass --in-place.');
    process.exit(0);
  }

  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.glb'));
  if (files.length === 0) {
    console.log(`[optimize-assets] No .glb files found in ${srcDir}.`);
    return;
  }

  fs.mkdirSync(outDir, { recursive: true });

  for (const file of files) {
    const input = path.join(srcDir, file);
    const output = path.join(outDir, file);
    const temp = path.join(outDir, `.tmp_${file}`);

    const beforeKB = fs.statSync(input).size / 1024;
    console.log(`[optimize-assets] Compressing ${file} (${beforeKB.toFixed(1)} KB) via mode=${mode}...`);

    if (mode === 'ktx2') {
      execFileSync('gltf-transform', [
        'optimize',
        input,
        temp,
        '--compress',
        'meshopt',
        '--texture-size',
        '2048',
      ], { stdio: 'inherit' });
      execFileSync('gltf-transform', ['etc1s', temp, output, '--quality', '192'], {
        stdio: 'inherit',
      });
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    } else {
      execFileSync('gltf-transform', [
        'optimize',
        input,
        temp,
        '--compress',
        'meshopt',
        '--texture-compress',
        'webp',
        '--texture-size',
        '2048',
      ], { stdio: 'inherit' });
      fs.renameSync(temp, output);
    }

    const afterKB = fs.statSync(output).size / 1024;
    const ratio = ((1 - afterKB / beforeKB) * 100).toFixed(1);
    console.log(`  -> Done: ${afterKB.toFixed(1)} KB (${ratio}% reduction)`);
  }
}

main();
