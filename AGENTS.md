# Web 3D Digital Museum (`web3d-museum`) · Project Memory & Engineering Rules

> This file is automatically loaded by Antigravity / AI coding assistants when working inside `/Users/wenxuanchen/web3d-museum`.
> For the full architecture diagram, visual/UX design specs, Route 1/2/3 fine-modeling roadmap, and Phoenix Crown sculpting record, read [`docs/ARCHITECTURE_AND_ROADMAP.md`](./docs/ARCHITECTURE_AND_ROADMAP.md).

## Key Locations
- **Master Architecture, Design & Roadmap**: `docs/ARCHITECTURE_AND_ROADMAP.md`
- **Tech Stack & Quick Commands**: `TECH_STACK.md`
- **Blender 4.x Route 1 & Route 3 Scripts**: `blender/process_ai_artifact.py`, `blender/bake_gallery_lightmap.py`, `blender/WORKFLOW_ROUTE1_AND_3.md`
- **Paired Hero Artifact Source Repo**: `/Users/wenxuanchen/nine_dragon_phoenix_crown_3d/`
- **Museum Reference Photos (Phoenix Crown)**: `/Users/wenxuanchen/Desktop/明礼华章-九龙九凤冠参考图/`

## Core Stack & Visual Pipeline
- `TypeScript 5.9` + `React 19.2` + `Vite 7.3` + `Tailwind CSS 4.2` + `Three.js 0.182` + `@react-three/fiber 9.5` + `Zustand 5.0`
- Rendering: `THREE.AgXToneMapping` (`exposure = 1.0`), `SRGBColorSpace`, local 1K Chiaroscuro HDRI (`public/hdr/museum_studio_1k.hdr`), static baked lightmaps (`public/textures/hall_floor_lightmap.png`, `hall_wall_lightmap.png`), first-frame baked `<ContactShadowPlane />`.
- Static museum cards only (no AI voice/TTS unless explicitly requested).
- Offline/local asset safety: All Draco / Basis(KTX2) / Meshopt WASM decoders MUST load from `public/decoders/` (synced via `npm run sync:decoders`). Never rely on external CDNs.

## Non-Negotiable QA Redlines (`npm run qa:assets`)
- Single `.glb` file <= `5.0 MB`; textures <= `2048 x 2048`.
- **Desktop Hero Payload** (6 exhibits + HDRI + lightmaps) <= **`10.0 MB`** (current baseline: `9.86 MB`).
- **Mobile WeChat Payload** (`phoenix-crown-mobile.glb` + 5 exhibits + HDRI + lightmaps) <= **`10.0 MB`** (current baseline: `7.48 MB`).
- Draw Calls <= `100` (crown auto-instanced via `THREE.InstancedMesh` in `src/utils/decoders.ts`).
- Strict GPU cleanup via `src/utils/dispose.ts`, `webglcontextlost` recovery via `useWebGLContextGuard`, adaptive DPR via `useDeviceTier`, zero heap allocations & zero React `setState` inside `useFrame`.

## Standard Update Workflow & Known Gotchas
1. **Syncing Phoenix Crown changes**: Never `cp` raw `nine_dragon_phoenix_crown_assembly.glb` directly over `public/models/phoenix-crown.glb` (the raw origin sits at the lower rim, causing the Bo-bin wings to sink through the plinth). Always normalize via:
   ```bash
   node scripts/generate-museum-assets.mjs
   python3 scripts/build-crown-mobile-lod.py
   npm run qa:assets && npm run build
   ```
2. **Offline Texture Synthesis (`scripts/synthesize-museum-textures.py`)**: On CPython 3.14 + NumPy 2.2.6, avoid chained inline temporary array expressions in `height_to_normal_rgb` (triggers temporary-elision channel aliasing); always compute in `float64` with explicit `np.divide` and keep the `assert out[:, :, 2].mean() > 200.0` check.
3. **3D Hotspots (`src/components/canvas/Hotspots.tsx`)**: Always keep `camera.updateMatrixWorld()` at the top of `HotspotsProjector`'s `useFrame` to eliminate 1-frame camera projection lag, and keep far-hemisphere culling (`facingDot < -0.58`) + unselected pin hiding when `activeHotspotId` is active.
4. **Crown Micro-PBR Calibration (`src/utils/crownMaterials.ts`)**: Keep `Mat_Bobin_Teal` deep royal peacock-blue (`#0b4d8e`, `sheenColor: '#3888d9'`, `iridescenceThicknessRange: [340, 420]`) to avoid aqua/lavender shifts, and keep `Mat_Pearl` (`#ddd0b8`) with `sheen = 0.0` so pearls preserve 3D specular depth instead of washing out chalky white.
