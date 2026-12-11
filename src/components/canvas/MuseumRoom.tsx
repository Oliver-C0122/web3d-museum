import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARTIFACTS, GALLERY_BOUNDS } from '../../data/artifacts';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

const TEX_BASE = `${import.meta.env.BASE_URL}textures/`;
const FLOOR_NORMAL_SCALE = new THREE.Vector2(0.35, 0.35);
const WALL_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);

interface MuseumRoomProps {
  maxAnisotropy: number;
  enableVitrineGlass: boolean;
}

/**
 * Normalize geometry attributes before merging static architectural meshes so
 * the entire 108㎡ museum room + 6 pedestals costs < 10 Draw Calls!
 */
function mergeStatic(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geoms.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) throw new Error('[MuseumRoom] Failed to merge architectural geometries');
  return merged;
}

/**
 * Clamp and push a clicked floor point out of pedestal footprints so smooth
 * click-to-teleport always lands at a comfortable viewing clearance.
 */
function resolveWalkableFloorPoint(x: number, z: number): [number, number, number] {
  let rx = Math.max(GALLERY_BOUNDS.walkMinX, Math.min(GALLERY_BOUNDS.walkMaxX, x));
  let rz = Math.max(GALLERY_BOUNDS.walkMinZ, Math.min(GALLERY_BOUNDS.walkMaxZ, z));

  for (const art of ARTIFACTS) {
    const [px, , pz] = art.pedestal.position;
    const minRadius = Math.max(art.pedestal.width, art.pedestal.depth) * 0.5 + 0.72;
    const dx = rx - px;
    const dz = rz - pz;
    const dist = Math.hypot(dx, dz);
    if (dist < minRadius) {
      const safeDist = dist > 1e-4 ? dist : 1;
      const nx = dist > 1e-4 ? dx / safeDist : 0;
      const nz = dist > 1e-4 ? dz / safeDist : 1;
      rx = px + nx * minRadius;
      rz = pz + nz * minRadius;
    }
  }

  rx = Math.max(GALLERY_BOUNDS.walkMinX, Math.min(GALLERY_BOUNDS.walkMaxX, rx));
  rz = Math.max(GALLERY_BOUNDS.walkMinZ, Math.min(GALLERY_BOUNDS.walkMaxZ, rz));
  return [rx, 0, rz];
}

export function MuseumRoom({ maxAnisotropy, enableVitrineGlass }: MuseumRoomProps) {
  const { gl } = useThree();
  const teleportTo = useExhibitionStore((s) => s.teleportTo);
  const selectArtifact = useExhibitionStore((s) => s.selectArtifact);
  const setHoveredArtifact = useExhibitionStore((s) => s.setHoveredArtifact);
  const teleportTarget = useExhibitionStore((s) => s.teleportTarget);
  const teleportNonce = useExhibitionStore((s) => s.teleportNonce);

  const hoverRingRef = useRef<THREE.Mesh>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const pulseMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const hoverVisibleRef = useRef(false);
  const pulseAgeRef = useRef(99);
  const pointerDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Load baked static lightmaps & archival architectural stone/plaster PBR texture maps
  const textures = useMemo(() => {
    const loader = new THREE.TextureLoader();

    const floorAlbedo = loader.load(`${TEX_BASE}terrazzo_albedo.jpg`);
    floorAlbedo.colorSpace = THREE.SRGBColorSpace;
    floorAlbedo.wrapS = THREE.RepeatWrapping;
    floorAlbedo.wrapT = THREE.RepeatWrapping;
    floorAlbedo.repeat.set(5, 3.75);

    const floorNormal = loader.load(`${TEX_BASE}terrazzo_normal.png`);
    floorNormal.colorSpace = THREE.NoColorSpace;
    floorNormal.wrapS = THREE.RepeatWrapping;
    floorNormal.wrapT = THREE.RepeatWrapping;
    floorNormal.repeat.set(5, 3.75);

    const floorRoughness = loader.load(`${TEX_BASE}terrazzo_roughness.png`);
    floorRoughness.colorSpace = THREE.NoColorSpace;
    floorRoughness.wrapS = THREE.RepeatWrapping;
    floorRoughness.wrapT = THREE.RepeatWrapping;
    floorRoughness.repeat.set(5, 3.75);

    const floorLightmap = loader.load(`${TEX_BASE}hall_floor_lightmap.png`);
    floorLightmap.colorSpace = THREE.LinearSRGBColorSpace;

    const wallAlbedo = loader.load(`${TEX_BASE}plaster_albedo.jpg`);
    wallAlbedo.colorSpace = THREE.SRGBColorSpace;
    wallAlbedo.wrapS = THREE.RepeatWrapping;
    wallAlbedo.wrapT = THREE.RepeatWrapping;
    wallAlbedo.repeat.set(4, 1.8);

    const wallNormal = loader.load(`${TEX_BASE}plaster_normal.png`);
    wallNormal.colorSpace = THREE.NoColorSpace;
    wallNormal.wrapS = THREE.RepeatWrapping;
    wallNormal.wrapT = THREE.RepeatWrapping;
    wallNormal.repeat.set(4, 1.8);

    const wallLightmap = loader.load(`${TEX_BASE}hall_wall_lightmap.png`);
    wallLightmap.colorSpace = THREE.LinearSRGBColorSpace;

    return {
      floorAlbedo,
      floorNormal,
      floorRoughness,
      floorLightmap,
      wallAlbedo,
      wallNormal,
      wallLightmap,
    };
  }, []);

  useEffect(() => {
    const cap = Math.min(maxAnisotropy, gl.capabilities.getMaxAnisotropy());
    textures.floorAlbedo.anisotropy = cap;
    textures.floorNormal.anisotropy = cap;
    textures.wallAlbedo.anisotropy = cap;
    textures.wallNormal.anisotropy = cap;
    textures.floorAlbedo.needsUpdate = true;
    textures.wallAlbedo.needsUpdate = true;
  }, [gl, maxAnisotropy, textures]);

  useEffect(() => {
    return () => {
      textures.floorAlbedo.dispose();
      textures.floorNormal.dispose();
      textures.floorRoughness.dispose();
      textures.floorLightmap.dispose();
      textures.wallAlbedo.dispose();
      textures.wallNormal.dispose();
      textures.wallLightmap.dispose();
    };
  }, [textures]);

  // Trigger subtle teleport ripple animation when user taps floor
  useEffect(() => {
    if (teleportTarget && teleportNonce > 0) {
      pulseAgeRef.current = 0;
      if (pulseRingRef.current) {
        pulseRingRef.current.position.set(teleportTarget[0], 0.012, teleportTarget[2]);
        pulseRingRef.current.visible = true;
      }
    }
  }, [teleportTarget, teleportNonce]);

  // Build merged architectural geometries (floor with uv2, walls with uv2, ceiling coffer, pedestals & brass trims)
  const archGeoms = useMemo(() => {
    const W = GALLERY_BOUNDS.width;
    const D = GALLERY_BOUNDS.depth;
    const H = GALLERY_BOUNDS.height;

    // 1) Floor plane with explicit uv1 (lightMap) matching full room [0..1]
    const floorGeom = new THREE.PlaneGeometry(W, D, 1, 1);
    floorGeom.rotateX(-Math.PI / 2);
    const floorUV = floorGeom.attributes.uv;
    floorGeom.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(floorUV.array), 2));

    // 2) Four architectural perimeter walls (each keeps UV [0..1] for baked wall lightmap!)
    const makeWall = (width: number, height: number, x: number, z: number, rotY: number) => {
      const g = new THREE.PlaneGeometry(width, height, 1, 1);
      g.rotateY(rotY);
      g.translate(x, height * 0.5, z);
      return g;
    };
    const wallParts = [
      makeWall(W, H, 0, -D * 0.5, 0),            // North wall
      makeWall(W, H, 0, D * 0.5, Math.PI),      // South entrance wall
      makeWall(D, H, -W * 0.5, 0, Math.PI / 2), // West wall
      makeWall(D, H, W * 0.5, 0, -Math.PI / 2), // East wall
    ];
    const wallsGeom = mergeStatic(wallParts);
    for (const p of wallParts) p.dispose();
    wallsGeom.setAttribute(
      'uv1',
      new THREE.BufferAttribute(new Float32Array(wallsGeom.attributes.uv.array), 2)
    );

    // 3) Architectural trim, north apse portal pilasters, ceiling coffer frame & recessed baseboards
    const stoneTrimParts: THREE.BufferGeometry[] = [];

    // Perimeter dark architectural ceiling surround & recessed central coffer beams
    const ceilingSlab = new THREE.PlaneGeometry(W, D);
    ceilingSlab.rotateX(Math.PI / 2);
    ceilingSlab.translate(0, H, 0);
    stoneTrimParts.push(ceilingSlab);

    // Coffered ceiling soffit beams framing the central skylight well
    const beamConfigs: [number, number, number, number, number, number][] = [
      [0, H - 0.16, -2.7, W, 0.32, 3.6],
      [0, H - 0.16, 2.7, W, 0.32, 3.6],
      [-4.1, H - 0.16, 0, 3.8, 0.32, 2.0],
      [4.1, H - 0.16, 0, 3.8, 0.32, 2.0],
    ];
    for (const [x, y, z, bw, bh, bd] of beamConfigs) {
      const b = new THREE.BoxGeometry(bw, bh, bd);
      b.translate(x, y, z);
      stoneTrimParts.push(b);
    }

    // North apse architectural shrine niche pilasters framing Exhibit M-06
    const pilasterConfigs: [number, number, number, number, number, number][] = [
      [-1.42, 1.95, -4.22, 0.42, 3.9, 0.56],
      [1.42, 1.95, -4.22, 0.42, 3.9, 0.56],
      [0, 3.68, -4.22, 3.26, 0.44, 0.56],
      // Subtle floor dais step beneath the centerpiece Phoenix Crown
      [0, 0.025, -0.35, 2.35, 0.05, 2.35],
    ];
    for (const [x, y, z, pw, ph, pd] of pilasterConfigs) {
      const g = new THREE.BoxGeometry(pw, ph, pd);
      g.translate(x, y, z);
      stoneTrimParts.push(g);
    }

    // Perimeter dark recessed baseboard molding
    const baseConfigs: [number, number, number, number, number, number][] = [
      [0, 0.07, -D * 0.5 + 0.02, W, 0.14, 0.04],
      [0, 0.07, D * 0.5 - 0.02, W, 0.14, 0.04],
      [-W * 0.5 + 0.02, 0.07, 0, 0.04, 0.14, D],
      [W * 0.5 - 0.02, 0.07, 0, 0.04, 0.14, D],
    ];
    for (const [x, y, z, bw, bh, bd] of baseConfigs) {
      const g = new THREE.BoxGeometry(bw, bh, bd);
      g.translate(x, y, z);
      stoneTrimParts.push(g);
    }

    // Minimalist gallery bench in south-center lounge zone
    const benchSeat = new THREE.BoxGeometry(2.1, 0.09, 0.56);
    benchSeat.translate(0, 0.44, 2.95);
    stoneTrimParts.push(benchSeat);
    for (const bx of [-0.78, 0.78]) {
      const leg = new THREE.BoxGeometry(0.14, 0.4, 0.48);
      leg.translate(bx, 0.2, 2.95);
      stoneTrimParts.push(leg);
    }

    // Architectural ceiling track-lighting rails & sculpted museum spotlight canisters
    const trackConfigs: [number, number, number, number, number, number][] = [
      [-3.7, H - 0.36, -0.2, 0.055, 0.045, 5.2],
      [3.7, H - 0.36, -0.2, 0.055, 0.045, 5.2],
      [0, H - 0.36, -3.15, 2.4, 0.045, 0.055],
    ];
    for (const [x, y, z, tw, th, td] of trackConfigs) {
      const rail = new THREE.BoxGeometry(tw, th, td);
      rail.translate(x, y, z);
      stoneTrimParts.push(rail);
    }
    for (const art of ARTIFACTS) {
      const [px, , pz] = art.pedestal.position;
      const sx = px === 0 ? 0 : Math.sign(px) * 3.7;
      const sz = pz === -0.35 ? -0.92 : pz;
      const stem = new THREE.CylinderGeometry(0.014, 0.014, 0.14, 10);
      stem.translate(sx, H - 0.44, sz);
      stoneTrimParts.push(stem);

      const can = new THREE.CylinderGeometry(0.046, 0.054, 0.16, 16);
      can.rotateX(pz < 0 ? 0.22 : -0.18);
      can.translate(sx, H - 0.54, sz);
      stoneTrimParts.push(can);
    }

    const architectureGeom = mergeStatic(stoneTrimParts);
    for (const p of stoneTrimParts) p.dispose();

    // 4) All 6 exhibition pedestals merged into 1 matte-stone mesh + 1 brushed-brass accent mesh
    const pedestalStoneParts: THREE.BufferGeometry[] = [];
    const brassTrimParts: THREE.BufferGeometry[] = [];

    // Ceiling skylight recessed warm-brass trim rails
    const railConfigs: [number, number, number, number, number, number][] = [
      [0, H - 0.325, -0.92, 4.45, 0.03, 0.04],
      [0, H - 0.325, 0.92, 4.45, 0.03, 0.04],
      [-2.22, H - 0.325, 0, 0.04, 0.03, 1.88],
      [2.22, H - 0.325, 0, 0.04, 0.03, 1.88],
    ];
    for (const [x, y, z, rw, rh, rd] of railConfigs) {
      const g = new THREE.BoxGeometry(rw, rh, rd);
      g.translate(x, y, z);
      brassTrimParts.push(g);
    }

    for (const art of ARTIFACTS) {
      const { shape, position, width, depth, height, yaw } = art.pedestal;
      const [px, py, pz] = position;

      if (shape === 'cylinder') {
        const radius = width * 0.5;
        // Stepped recessed plinth kick base
        const kick = new THREE.CylinderGeometry(radius * 0.9, radius * 0.94, 0.1, 48);
        kick.translate(px, py + 0.05, pz);
        pedestalStoneParts.push(kick);

        // Main circular drum plinth
        const body = new THREE.CylinderGeometry(radius, radius, height - 0.12, 56);
        body.translate(px, py + 0.1 + (height - 0.12) * 0.5, pz);
        pedestalStoneParts.push(body);

        // Upper beveled exhibition deck
        const topCap = new THREE.CylinderGeometry(radius * 0.96, radius * 1.01, 0.024, 56);
        topCap.translate(px, py + height - 0.012, pz);
        pedestalStoneParts.push(topCap);

        // Brushed champagne-brass ring collar
        const brassRing = new THREE.TorusGeometry(radius + 0.004, 0.008, 12, 56);
        brassRing.rotateX(Math.PI / 2);
        brassRing.translate(px, py + height - 0.03, pz);
        brassTrimParts.push(brassRing);

        const baseRing = new THREE.TorusGeometry(radius * 0.92, 0.006, 10, 48);
        baseRing.rotateX(Math.PI / 2);
        baseRing.translate(px, py + 0.105, pz);
        brassTrimParts.push(baseRing);

        // Refined museum architectural stone & brushed-bronze crown mount stand (冠架)
        const standFootLower = new THREE.CylinderGeometry(0.118, 0.128, 0.012, 48);
        standFootLower.translate(px, py + height + 0.006, pz);
        pedestalStoneParts.push(standFootLower);

        const standFootUpper = new THREE.CylinderGeometry(0.096, 0.112, 0.012, 48);
        standFootUpper.translate(px, py + height + 0.018, pz);
        pedestalStoneParts.push(standFootUpper);

        const standFootCollar = new THREE.TorusGeometry(0.114, 0.0028, 10, 48);
        standFootCollar.rotateX(Math.PI / 2);
        standFootCollar.translate(px, py + height + 0.012, pz);
        brassTrimParts.push(standFootCollar);

        const standBaseSleeve = new THREE.CylinderGeometry(0.016, 0.024, 0.024, 24);
        standBaseSleeve.translate(px, py + height + 0.036, pz);
        brassTrimParts.push(standBaseSleeve);

        const standPost = new THREE.CylinderGeometry(0.0095, 0.013, 0.148, 24);
        standPost.translate(px, py + height + 0.106, pz);
        brassTrimParts.push(standPost);

        const standCradle = new THREE.TorusGeometry(0.078, 0.0052, 12, 40);
        standCradle.rotateX(Math.PI / 2);
        standCradle.translate(px, py + height + 0.176, pz);
        brassTrimParts.push(standCradle);

        const standCradleCushion = new THREE.TorusGeometry(0.078, 0.0036, 10, 40);
        standCradleCushion.rotateX(Math.PI / 2);
        standCradleCushion.translate(px, py + height + 0.181, pz);
        pedestalStoneParts.push(standCradleCushion);
      } else {
        // Rectangular architectural plinth with recessed shadow-reveal kick base
        const kick = new THREE.BoxGeometry(width * 0.88, 0.09, depth * 0.88);
        kick.rotateY(yaw);
        kick.translate(px, py + 0.045, pz);
        pedestalStoneParts.push(kick);

        const body = new THREE.BoxGeometry(width, height - 0.11, depth);
        body.rotateY(yaw);
        body.translate(px, py + 0.09 + (height - 0.11) * 0.5, pz);
        pedestalStoneParts.push(body);

        const topCap = new THREE.BoxGeometry(width * 0.98, 0.022, depth * 0.98);
        topCap.rotateY(yaw);
        topCap.translate(px, py + height - 0.011, pz);
        pedestalStoneParts.push(topCap);

        // Recessed champagne-brass top inset strip
        const trim = new THREE.BoxGeometry(width + 0.012, 0.014, depth + 0.012);
        trim.rotateY(yaw);
        trim.translate(px, py + height - 0.032, pz);
        brassTrimParts.push(trim);
      }
    }

    const pedestalsGeom = mergeStatic(pedestalStoneParts);
    const brassGeom = mergeStatic(brassTrimParts);
    for (const p of pedestalStoneParts) p.dispose();
    for (const p of brassTrimParts) p.dispose();

    // 5) Central skylight emissive diffuser panel
    const skylightGeom = new THREE.PlaneGeometry(4.36, 1.78);
    skylightGeom.rotateX(Math.PI / 2);
    skylightGeom.translate(0, H - 0.03, 0);

    // 6) Merged angled museum exhibit nameplates (文物铭牌) on all 6 pedestals (1 Draw Call!)
    const plaqueParts: THREE.BufferGeometry[] = [];
    const totalPlaques = ARTIFACTS.length;
    ARTIFACTS.forEach((art, idx) => {
      const { shape, position, width, depth, height, yaw } = art.pedestal;
      const [px, py, pz] = position;
      const plaqueW = 0.25;
      const plaqueH = 0.095;
      const g = new THREE.PlaneGeometry(plaqueW, plaqueH);

      // Slice UV vertically to address row `idx` in the shared 6-row plaque atlas
      const uvAttr = g.attributes.uv;
      const vMax = 1 - idx / totalPlaques;
      const vMin = 1 - (idx + 1) / totalPlaques;
      for (let i = 0; i < uvAttr.count; i++) {
        const rawV = uvAttr.getY(i);
        uvAttr.setY(i, vMin + rawV * (vMax - vMin));
      }

      // Tilt plaque upward by 38deg for effortless museum reading & mount on front lip
      g.rotateX(-0.66);
      const frontOffset = (shape === 'cylinder' ? width * 0.5 : depth * 0.5) - 0.055;
      g.translate(0, height + 0.032, frontOffset);
      g.rotateY(yaw);
      g.translate(px, py, pz);
      plaqueParts.push(g);

      // Subtle dark-brass backing block beneath the tilted plaque
      const mount = new THREE.BoxGeometry(plaqueW + 0.012, 0.018, plaqueH * 0.88);
      mount.rotateX(0.9);
      mount.translate(0, height + 0.024, frontOffset - 0.006);
      mount.rotateY(yaw);
      mount.translate(px, py, pz);
      brassTrimParts.push(mount);
    });
    const plaquesGeom = mergeStatic(plaqueParts);
    for (const p of plaqueParts) p.dispose();

    // Anti-glare hero vitrine top & bottom delicate brass micro-bezel rings
    const heroPed = ARTIFACTS[0].pedestal;
    const vitTopRing = new THREE.TorusGeometry(0.52, 0.007, 10, 56);
    vitTopRing.rotateX(Math.PI / 2);
    vitTopRing.translate(heroPed.position[0], heroPed.height + 0.84, heroPed.position[2]);
    brassTrimParts.push(vitTopRing);

    const vitBotRing = new THREE.TorusGeometry(0.52, 0.007, 10, 56);
    vitBotRing.rotateX(Math.PI / 2);
    vitBotRing.translate(heroPed.position[0], heroPed.height + 0.006, heroPed.position[2]);
    brassTrimParts.push(vitBotRing);

    // Re-merge brass geom to include 6 plaque backing mounts & 2 vitrine bezel rings
    const extraBrassParts = brassTrimParts.slice(-8);
    const finalBrassGeom = mergeStatic([brassGeom, ...extraBrassParts]);
    brassGeom.dispose();
    for (const p of extraBrassParts) p.dispose();

    return {
      floorGeom,
      wallsGeom,
      architectureGeom,
      pedestalsGeom,
      brassGeom: finalBrassGeom,
      skylightGeom,
      plaquesGeom,
    };
  }, []);

  useEffect(() => {
    return () => {
      archGeoms.floorGeom.dispose();
      archGeoms.wallsGeom.dispose();
      archGeoms.architectureGeom.dispose();
      archGeoms.pedestalsGeom.dispose();
      archGeoms.brassGeom.dispose();
      archGeoms.skylightGeom.dispose();
      archGeoms.plaquesGeom.dispose();
    };
  }, [archGeoms]);

  // Shared 2D Canvas texture atlas for all 6 museum exhibit nameplates (1 texture, 1 Draw Call)
  const plaqueAtlas = useMemo(() => {
    const canvas = document.createElement('canvas');
    const rowH = 128;
    canvas.width = 512;
    canvas.height = rowH * ARTIFACTS.length;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ARTIFACTS.forEach((art, idx) => {
        const y0 = idx * rowH;
        ctx.fillStyle = '#0e1016';
        ctx.fillRect(0, y0, 512, rowH);

        ctx.strokeStyle = 'rgba(212, 163, 74, 0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(8, y0 + 8, 496, rowH - 16);

        ctx.fillStyle = '#d9b46c';
        ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`${art.code}  ·  ${art.dynasty.split('（')[0]}`, 26, y0 + 44);

        ctx.fillStyle = '#f5f5f4';
        ctx.font = '500 32px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText(art.name, 26, y0 + 92);
      });
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      plaqueAtlas.dispose();
    };
  }, [plaqueAtlas]);

  // Animate click-to-teleport floor ripple cleanly (zero allocations!)
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (hoverRingRef.current) {
      hoverRingRef.current.visible = hoverVisibleRef.current;
    }
    if (pulseRingRef.current && pulseMatRef.current && pulseAgeRef.current < 1.1) {
      pulseAgeRef.current += dt;
      const t = Math.min(1, pulseAgeRef.current / 0.85);
      const scale = 0.65 + t * 1.55;
      pulseRingRef.current.scale.set(scale, scale, 1);
      pulseMatRef.current.opacity = (1 - t) * 0.72;
      if (t >= 1) {
        pulseRingRef.current.visible = false;
      }
    }
  });

  const handleFloorPointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownPosRef.current.x = e.clientX;
    pointerDownPosRef.current.y = e.clientY;
  };

  const handleFloorPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (hoverRingRef.current) {
      const [wx, , wz] = resolveWalkableFloorPoint(e.point.x, e.point.z);
      hoverRingRef.current.position.set(wx, 0.009, wz);
      hoverVisibleRef.current = true;
    }
  };

  const handleFloorPointerOut = () => {
    hoverVisibleRef.current = false;
  };

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const dx = e.clientX - pointerDownPosRef.current.x;
    const dy = e.clientY - pointerDownPosRef.current.y;
    // Ignore orbit drag gestures so mobile swipes never cause unintended teleports
    if (Math.hypot(dx, dy) > 8) return;

    const safePoint = resolveWalkableFloorPoint(e.point.x, e.point.z);
    teleportTo(safePoint);
  };

  const heroCrown = ARTIFACTS[0];

  return (
    <group name="MuseumRoom">
      {/* Honed architectural basalt-limestone gallery floor with PBR normal/roughness + baked GI lightmap */}
      <mesh
        geometry={archGeoms.floorGeom}
        onPointerDown={handleFloorPointerDown}
        onPointerMove={handleFloorPointerMove}
        onPointerOut={handleFloorPointerOut}
        onClick={handleFloorClick}
      >
        <meshStandardMaterial
          color="#9c9ea4"
          map={textures.floorAlbedo}
          normalMap={textures.floorNormal}
          normalScale={FLOOR_NORMAL_SCALE}
          roughnessMap={textures.floorRoughness}
          roughness={1.0}
          lightMap={textures.floorLightmap}
          lightMapIntensity={1.2}
          metalness={0.05}
          envMapIntensity={0.42}
        />
      </mesh>

      {/* Hand-troweled museum Venetian lime-plaster walls with micro-normal + baked GI lightmap */}
      <mesh geometry={archGeoms.wallsGeom}>
        <meshStandardMaterial
          color="#b2ada6"
          map={textures.wallAlbedo}
          normalMap={textures.wallNormal}
          normalScale={WALL_NORMAL_SCALE}
          lightMap={textures.wallLightmap}
          lightMapIntensity={1.18}
          roughness={0.88}
          metalness={0.01}
          envMapIntensity={0.25}
        />
      </mesh>

      {/* Merged architectural ceiling coffers, north apse pilasters, baseboards & bench */}
      <mesh geometry={archGeoms.architectureGeom}>
        <meshStandardMaterial
          color="#17191f"
          roughness={0.8}
          metalness={0.05}
          envMapIntensity={0.35}
        />
      </mesh>

      {/* Merged dark honed-marble pedestals for all 6 artifacts (1 Draw Call! Receives static crown shadow!) */}
      <mesh geometry={archGeoms.pedestalsGeom} receiveShadow>
        <meshStandardMaterial
          color="#0e1015"
          roughness={0.54}
          metalness={0.08}
          envMapIntensity={0.42}
        />
      </mesh>

      {/* Merged champagne-brass pedestal & skylight trim accents (1 Draw Call!) */}
      <mesh geometry={archGeoms.brassGeom} receiveShadow>
        <meshStandardMaterial
          color="#b8985a"
          roughness={0.28}
          metalness={0.88}
          envMapIntensity={1.25}
        />
      </mesh>

      {/* Soft recessed gallery skylight diffuser */}
      <mesh geometry={archGeoms.skylightGeom}>
        <meshBasicMaterial color="#f2e7d3" />
      </mesh>

      {/* Merged museum exhibit nameplates (文物铭牌) across all 6 pedestals (1 Draw Call) */}
      <mesh geometry={archGeoms.plaquesGeom} raycast={() => null}>
        <meshStandardMaterial
          map={plaqueAtlas}
          roughness={0.32}
          metalness={0.18}
          envMapIntensity={0.6}
        />
      </mesh>

      {/* Optional ultra-subtle museum low-iron glass display hood for centerpiece crown (skipped on low-end mobile tier) */}
      {enableVitrineGlass && heroCrown.pedestal.hasGlassVitrine && (
        <mesh
          position={[
            heroCrown.pedestal.position[0],
            heroCrown.pedestal.height + 0.42,
            heroCrown.pedestal.position[2],
          ]}
          raycast={() => null}
        >
          <cylinderGeometry args={[0.52, 0.52, 0.84, 48, 1, true]} />
          <meshPhysicalMaterial
            color="#eef6ff"
            transparent
            opacity={0.055}
            roughness={0.03}
            metalness={0.04}
            reflectivity={0.92}
            envMapIntensity={1.25}
            depthWrite={false}
            side={THREE.FrontSide}
          />
        </mesh>
      )}

      {/* Invisible pedestal click proxies so tapping a plinth focuses its artifact */}
      {ARTIFACTS.map((art) => (
        <mesh
          key={`ped-hit-${art.id}`}
          position={[
            art.pedestal.position[0],
            art.pedestal.height * 0.5,
            art.pedestal.position[2],
          ]}
          rotation={[0, art.pedestal.yaw, 0]}
          onClick={(e) => {
            e.stopPropagation();
            selectArtifact(art.id);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHoveredArtifact(art.id);
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            setHoveredArtifact(null);
            document.body.style.cursor = 'auto';
          }}
        >
          {art.pedestal.shape === 'cylinder' ? (
            <cylinderGeometry
              args={[art.pedestal.width * 0.52, art.pedestal.width * 0.52, art.pedestal.height, 20]}
            />
          ) : (
            <boxGeometry args={[art.pedestal.width, art.pedestal.height, art.pedestal.depth]} />
          )}
          <meshBasicMaterial visible={false} />
        </mesh>
      ))}

      {/* Floor hover reticle indicator for click-to-teleport */}
      <mesh
        ref={hoverRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        raycast={() => null}
      >
        <ringGeometry args={[0.16, 0.21, 32]} />
        <meshBasicMaterial color="#d9b46c" transparent opacity={0.45} depthWrite={false} />
      </mesh>

      {/* Floor click ripple feedback */}
      <mesh
        ref={pulseRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        raycast={() => null}
      >
        <ringGeometry args={[0.14, 0.22, 32]} />
        <meshBasicMaterial
          ref={pulseMatRef}
          color="#f3d48c"
          transparent
          opacity={0}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
