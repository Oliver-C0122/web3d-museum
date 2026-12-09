#!/usr/bin/env python3
"""
Museum Archival PBR Texture Synthesis Engine (numpy + Pillow)
Generates museum-photography-calibrated Albedo (JPEG), Normal (PNG), and ORM (R=AO, G=Roughness, B=Metalness PNG)
maps + relief heightfields for all 5 procedural exhibits and the 108㎡ architectural museum hall.

Design principles:
  - Authentic museum color science (restrained saturation, natural mineral patina, warm sweet-white glaze,
    deep Sumali-Qing indigo cobalt, subdued Houmuwu-style antique dark bronze, luminous warm Ru celadon)
  - Curvature + Cavity AO physics: patina/dust settles in recesses, raised ridges catch burnished highlights
  - Zero synthetic math-grid artifacts: multi-octave domain-warped FBM, organic stress-fracture crackle,
    and supersampled calligraphic brushwork for Ming porcelain.
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK_TEX = os.path.join(ROOT, "scripts", "generated_textures")
PUB_TEX = os.path.join(ROOT, "public", "textures")
os.makedirs(WORK_TEX, exist_ok=True)
os.makedirs(PUB_TEX, exist_ok=True)


# ---------------------------------------------------------------------------
# Vectorized Periodic FBM & Domain Warping (fast in numpy!)
# ---------------------------------------------------------------------------
def periodic_value_noise(h: int, w: int, freq_y: int, freq_x: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    grid = rng.random((freq_y, freq_x), dtype=np.float32)

    ys = np.linspace(0, freq_y, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, freq_x, w, endpoint=False, dtype=np.float32)
    yi = np.floor(ys).astype(np.int32)
    xi = np.floor(xs).astype(np.int32)
    yf = ys - yi
    xf = xs - xi

    # Quintic smoothstep for zero grid-axis artifacts
    u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)

    yi1 = (yi + 1) % freq_y
    xi1 = (xi + 1) % freq_x

    a = grid[np.ix_(yi, xi)]
    b = grid[np.ix_(yi, xi1)]
    c = grid[np.ix_(yi1, xi)]
    d = grid[np.ix_(yi1, xi1)]

    top = a + (b - a) * u[None, :]
    bot = c + (d - c) * u[None, :]
    return top + (bot - top) * v[:, None]


def fbm_2d(h: int, w: int, base_freq: int, octaves: int = 5, seed: int = 42, lacunarity: int = 2, gain: float = 0.5) -> np.ndarray:
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    freq = base_freq
    for i in range(octaves):
        acc += amp * periodic_value_noise(h, w, freq, freq, seed + i * 97)
        norm += amp
        amp *= gain
        freq = min(h // 2, max(2, freq * lacunarity))
    return acc / max(norm, 1e-6)


def sample_bilinear_periodic(img: np.ndarray, y_coords: np.ndarray, x_coords: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    y = np.mod(y_coords, h)
    x = np.mod(x_coords, w)
    y0 = np.floor(y).astype(np.int32)
    x0 = np.floor(x).astype(np.int32)
    y1 = (y0 + 1) % h
    x1 = (x0 + 1) % w
    fy = (y - y0).astype(np.float32)
    fx = (x - x0).astype(np.float32)
    return (
        img[y0, x0] * (1 - fx) * (1 - fy)
        + img[y0, x1] * fx * (1 - fy)
        + img[y1, x0] * (1 - fx) * fy
        + img[y1, x1] * fx * fy
    )


def domain_warped_fbm(size: int, base_freq: int, warp_px: float, seed: int) -> np.ndarray:
    base = fbm_2d(size, size, base_freq, octaves=5, seed=seed)
    wx = (fbm_2d(size, size, max(2, base_freq // 2), octaves=4, seed=seed + 313) - 0.5) * 2.0 * warp_px
    wy = (fbm_2d(size, size, max(2, base_freq // 2), octaves=4, seed=seed + 733) - 0.5) * 2.0 * warp_px
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    return sample_bilinear_periodic(base, yy + wy, xx + wx)


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def pack_rgb_u8(r: np.ndarray, g: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Explicit channel-safe RGB uint8 packer (avoids NumPy temporary-elision aliasing on Python 3.14)."""
    h, w = r.shape
    out = np.empty((h, w, 3), dtype=np.uint8)
    out[:, :, 0] = np.clip(np.asarray(r, dtype=np.float32) * 255.0, 0.0, 255.0).astype(np.uint8)
    out[:, :, 1] = np.clip(np.asarray(g, dtype=np.float32) * 255.0, 0.0, 255.0).astype(np.uint8)
    out[:, :, 2] = np.clip(np.asarray(b, dtype=np.float32) * 255.0, 0.0, 255.0).astype(np.uint8)
    return out


def height_to_normal_rgb(h_arr: np.ndarray, strength: float = 2.5) -> np.ndarray:
    # Periodic Sobel gradient in float64 with explicit np.divide to avoid
    # CPython 3.14 + NumPy 2.2 temporary-elision aliasing on local arrays.
    h64 = np.asarray(h_arr, dtype=np.float64)
    tl = np.roll(np.roll(h64, 1, axis=0), 1, axis=1)
    tc = np.roll(h64, 1, axis=0)
    tr = np.roll(np.roll(h64, 1, axis=0), -1, axis=1)
    ml = np.roll(h64, 1, axis=1)
    mr = np.roll(h64, -1, axis=1)
    bl = np.roll(np.roll(h64, -1, axis=0), 1, axis=1)
    bc = np.roll(h64, -1, axis=0)
    br = np.roll(np.roll(h64, -1, axis=0), -1, axis=1)

    dx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * (0.25 * strength)
    dy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * (0.25 * strength)

    nx = -dx
    ny = dy  # OpenGL/glTF +Y up tangent space
    denom = np.sqrt(np.square(nx) + np.square(ny) + 1.0)

    r = np.divide(nx, denom) * 0.5 + 0.5
    g = np.divide(ny, denom) * 0.5 + 0.5
    b = np.divide(1.0, denom) * 0.5 + 0.5
    out = pack_rgb_u8(r, g, b)
    assert out[:, :, 2].mean() > 200.0, f"Invalid tangent normal Z mean: {out[:, :, 2].mean()}"
    return out


def save_jpg(arr_u8: np.ndarray, path: str, quality: int = 90):
    Image.fromarray(arr_u8, mode="RGB").save(path, format="JPEG", quality=quality, optimize=True, subsampling=1)
    print(f"  [tex] {os.path.relpath(path, ROOT)} ({os.path.getsize(path)/1024:.1f} KB)")


def save_png(arr_u8: np.ndarray, path: str):
    Image.fromarray(arr_u8, mode="RGB").save(path, format="PNG", optimize=True)
    print(f"  [tex] {os.path.relpath(path, ROOT)} ({os.path.getsize(path)/1024:.1f} KB)")


def blur_array(arr: np.ndarray, radius: float) -> np.ndarray:
    im = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L")
    im = im.filter(ImageFilter.GaussianBlur(radius=radius))
    return np.asarray(im, dtype=np.float32) / 255.0


def catmull_rom_chain(pts, samples_per_seg=12):
    """Interpolate a smooth C1 cubic Catmull-Rom curve through control points."""
    if len(pts) < 2:
        return pts
    ext = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(samples_per_seg):
            t = s / float(samples_per_seg)
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                (2 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    out.append(pts[-1])
    return out


def draw_tapered_stroke(draw, pts, w_start, w_mid, w_end, fill_val):
    """Draw a continuous smooth calligraphic tapered brushstroke along a curve."""
    n = len(pts)
    for i in range(n):
        t = i / max(1, n - 1)
        w = (1 - t) * (1 - t) * w_start + 2 * (1 - t) * t * w_mid + t * t * w_end
        r = max(1.0, w * 0.5)
        x, y = pts[i]
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill_val)
        if i > 0:
            draw.line([pts[i - 1], pts[i]], fill=fill_val, width=max(1, int(round(w))))


# ---------------------------------------------------------------------------
# 1. Shang Dynasty Bronze Square Ding (Houmuwu / Da Ke Ding museum patina & relief)
# ---------------------------------------------------------------------------
def build_bronze_textures():
    print("[synth] 1/6 Shang Bronze Taotie + Leiwen patina & relief maps...")
    S = 1024

    H_BIG = 2048
    img = Image.new("L", (H_BIG, H_BIG), 44)
    draw = ImageDraw.Draw(img)

    # A) Dense authentic squared-spiral Leiwen (云雷纹) carved background
    cell = 64
    for gy in range(0, H_BIG, cell):
        for gx in range(0, H_BIG, cell):
            pad = 7
            x0, y0, x1, y1 = gx + pad, gy + pad, gx + cell - pad, gy + cell - pad
            draw.rectangle([x0, y0, x1, y1], outline=120, width=5)
            draw.rectangle([x0 + 13, y0 + 13, x1 - 13, y1 - 13], outline=115, width=5)
            if ((gx // cell) + (gy // cell)) % 2 == 0:
                draw.line([x0, y0 + 18, x0 + 13, y0 + 18], fill=44, width=6)
                draw.line([x1 - 13, y1 - 18, x1, y1 - 18], fill=118, width=5)
            else:
                draw.line([x1, y0 + 18, x1 - 13, y0 + 18], fill=44, width=6)
                draw.line([x0, y1 - 18, x0 + 13, y1 - 18], fill=118, width=5)

    # B) Top & bottom framed Kui-dragon frieze bands (smooth curved 夔龙纹饰带)
    for band_y0, band_y1 in [(96, 330), (1740, 1945)]:
        draw.rectangle([0, band_y0, H_BIG, band_y0 + 26], fill=195)
        draw.rectangle([0, band_y1 - 26, H_BIG, band_y1], fill=195)
        cy = (band_y0 + band_y1) // 2
        for side in (-1, 1):
            for k in range(3):
                bx = H_BIG // 2 + side * (220 + k * 270)
                kui_curve = catmull_rom_chain([
                    (bx - side * 115, cy - 28),
                    (bx - side * 42, cy - 52),
                    (bx + side * 38, cy + 44),
                    (bx + side * 108, cy + 16),
                ], 10)
                draw_tapered_stroke(draw, kui_curve, 26, 32, 18, 186)
                draw_tapered_stroke(draw, kui_curve, 12, 16, 8, 224)
                draw.ellipse([bx - 22, cy - 22, bx + 22, cy + 22], fill=218, outline=80, width=6)

    # C) Symmetrical high-relief sculpted Shang Taotie monster mask (smooth curvilinear casting!)
    cx = H_BIG // 2
    draw.rounded_rectangle([cx - 50, 510, cx + 50, 1525], radius=32, fill=215, outline=72, width=10)
    draw.rounded_rectangle([cx - 22, 560, cx + 22, 1465], radius=14, fill=244)

    for side in (-1, 1):
        # Prominent recessed socket + protruding almond eye + raised pupil (臣字目)
        ex = cx + side * 270
        ey = 1045
        draw.ellipse([ex - 152, ey - 104, ex + 152, ey + 104], fill=76, outline=196, width=18)
        draw.ellipse([ex - 104, ey - 66, ex + 104, ey + 66], fill=226, outline=104, width=10)
        draw.ellipse([ex - 42, ey - 42, ex + 42, ey + 42], fill=252)

        # Sweeping organic C-curled giant ram horns (smooth cubic spline + tapered bronze casting!)
        horn_c = catmull_rom_chain([
            (cx + side * 78, 765),
            (cx + side * 235, 608),
            (cx + side * 495, 552),
            (cx + side * 725, 648),
            (cx + side * 812, 825),
            (cx + side * 738, 975),
            (cx + side * 602, 950),
            (cx + side * 562, 835),
        ], 14)
        draw_tapered_stroke(draw, horn_c, 96, 84, 46, 198)
        draw_tapered_stroke(draw, horn_c, 52, 46, 22, 238)
        draw_tapered_stroke(draw, horn_c, 16, 14, 7, 118)

        # Smooth sweeping brow crest above eye
        brow_c = catmull_rom_chain([
            (cx + side * 116, 912),
            (cx + side * 272, 838),
            (cx + side * 442, 888),
            (cx + side * 478, 1020),
        ], 12)
        draw_tapered_stroke(draw, brow_c, 42, 48, 26, 208)
        draw_tapered_stroke(draw, brow_c, 18, 22, 10, 240)

        # Smooth curled lower cheek & hooked jaw scrolls (卷尾下颌)
        jaw_c = catmull_rom_chain([
            (cx + side * 84, 1345),
            (cx + side * 235, 1472),
            (cx + side * 448, 1495),
            (cx + side * 655, 1392),
            (cx + side * 768, 1212),
            (cx + side * 692, 1108),
            (cx + side * 592, 1185),
        ], 14)
        draw_tapered_stroke(draw, jaw_c, 74, 66, 38, 196)
        draw_tapered_stroke(draw, jaw_c, 34, 30, 16, 232)

        # Flanking carved outer dragon-ear scrolls
        ear_c = catmull_rom_chain([
            (cx + side * 862, 675),
            (cx + side * 956, 880),
            (cx + side * 946, 1210),
            (cx + side * 848, 1450),
        ], 14)
        draw_tapered_stroke(draw, ear_c, 44, 56, 38, 188)
        draw_tapered_stroke(draw, ear_c, 18, 24, 14, 226)

    # Soften sharp vector edges into realistic sand-cast molten bronze bevels & downsample to 1024
    img_soft = img.filter(ImageFilter.GaussianBlur(radius=4.2)).resize((S, S), Image.Resampling.LANCZOS)
    relief = np.asarray(img_soft, dtype=np.float32) / 255.0

    # Add realistic fine sand-cast bronze surface pitting & subtle hammered unevenness
    cast_grain = fbm_2d(S, S, 24, octaves=4, seed=101)
    micro_pit = fbm_2d(S, S, 96, octaves=3, seed=109)
    height = np.clip(relief * 0.86 + (cast_grain - 0.5) * 0.11 + (micro_pit - 0.5) * 0.06, 0.0, 1.0)

    # Save grayscale displacement heightmap for exact 1:1 3D mesh relief alignment!
    Image.fromarray(np.clip(relief * 255.0, 0, 255).astype(np.uint8), mode="L").save(
        os.path.join(WORK_TEX, "bronze_height.png")
    )

    # Compute Cavity AO and Edge Wear Curvature from heightfield
    blur_wide = blur_array(height, 14.0)
    blur_tight = blur_array(height, 3.5)
    cavity = np.clip((blur_wide - height) * 3.2 + (1.0 - smoothstep(0.18, 0.56, relief)) * 0.65, 0.0, 1.0)
    wear = np.clip((height - blur_tight) * 4.5 + smoothstep(0.68, 0.94, relief) * 0.55, 0.0, 1.0)

    # Organic mineral weathering clouds (sage patina + faint loess earth + trace cuprite rust)
    mineral_cloud = domain_warped_fbm(S, 6, 48.0, seed=211)
    earth_cloud = domain_warped_fbm(S, 8, 36.0, seed=223)
    cuprite_cloud = domain_warped_fbm(S, 10, 28.0, seed=239)

    # Authentic National Museum dark olive-charcoal bronze ("黑漆古") — restrained, zero cartoon teal!
    patina_mask = np.clip(cavity * (0.48 + 0.52 * smoothstep(0.32, 0.72, mineral_cloud)) + smoothstep(0.66, 0.92, mineral_cloud) * 0.25 - wear * 0.55, 0.0, 0.86)
    earth_mask = np.clip(cavity * smoothstep(0.58, 0.88, earth_cloud) * 0.45, 0.0, 0.45)
    cuprite_mask = np.clip(smoothstep(0.76, 0.94, cuprite_cloud) * (1.0 - wear) * 0.28, 0.0, 0.28)

    # Color layers (museum photography sRGB values, dignified low saturation)
    bronze_dark = np.array([52.0, 50.0, 42.0], dtype=np.float32) / 255.0
    bronze_worn = np.array([104.0, 92.0, 68.0], dtype=np.float32) / 255.0
    patina_sage = np.array([96.0, 122.0, 108.0], dtype=np.float32) / 255.0  # powdery sage-celadon malachite
    earth_loess = np.array([122.0, 104.0, 82.0], dtype=np.float32) / 255.0
    cuprite_rust = np.array([116.0, 64.0, 48.0], dtype=np.float32) / 255.0

    # Base metal blended with worn raised edges & subtle organic mottling
    base = bronze_dark[None, None, :] * (1.0 - wear[:, :, None] * 0.65) + bronze_worn[None, None, :] * (wear[:, :, None] * 0.65)
    base *= (0.88 + 0.24 * cast_grain[:, :, None])

    col = base * (1.0 - patina_mask[:, :, None]) + patina_sage[None, None, :] * patina_mask[:, :, None]
    col = col * (1.0 - earth_mask[:, :, None]) + earth_loess[None, None, :] * earth_mask[:, :, None]
    col = col * (1.0 - cuprite_mask[:, :, None]) + cuprite_rust[None, None, :] * cuprite_mask[:, :, None]

    # Ambient occlusion crevice darkening
    ao = np.clip(1.0 - cavity * 0.52, 0.42, 1.0)
    col = np.clip(col * (0.78 + 0.22 * ao[:, :, None]), 0.0, 1.0)

    # Physical ORM map: R=AO, G=Roughness, B=Metalness
    roughness = np.clip(0.32 + patina_mask * 0.50 + earth_mask * 0.45 - wear * 0.12 + (micro_pit - 0.5) * 0.08, 0.20, 0.94)
    metalness = np.clip(0.86 - patina_mask * 0.72 - earth_mask * 0.65 + wear * 0.08, 0.08, 0.94)

    orm_u8 = pack_rgb_u8(ao, roughness, metalness)
    orm_384 = Image.fromarray(orm_u8, mode="RGB").resize((384, 384), Image.Resampling.LANCZOS)
    norm_384 = Image.fromarray(height_to_normal_rgb(height, strength=3.2), mode="RGB").resize((384, 384), Image.Resampling.LANCZOS)

    save_jpg(np.clip(col * 255.0, 0, 255).astype(np.uint8), os.path.join(WORK_TEX, "bronze_albedo.jpg"), quality=90)
    orm_384.save(os.path.join(WORK_TEX, "bronze_orm.png"), optimize=True)
    norm_384.save(os.path.join(WORK_TEX, "bronze_normal.png"), optimize=True)
    print(f"  [tex] bronze_orm.png ({os.path.getsize(os.path.join(WORK_TEX, 'bronze_orm.png'))/1024:.1f} KB), bronze_normal.png ({os.path.getsize(os.path.join(WORK_TEX, 'bronze_normal.png'))/1024:.1f} KB)")


# ---------------------------------------------------------------------------
# 2. Northern Song Ru Ware Sky-Blue Celadon (Organic Crab-Claw Ice Crackle)
# ---------------------------------------------------------------------------
def build_celadon_textures():
    print("[synth] 2/6 Song Ru Celadon organic crab-claw ice-crackle glaze maps...")
    S = 1024

    # Draw organic irregular stress-fracture crackle on supersampled 2048 canvas using
    # perturbed jittered Delaunay-like stress web + oblique crab-claw secondary fractures!
    BIG = 2048
    crack_iron = Image.new("L", (BIG, BIG), 0)
    crack_gold = Image.new("L", (BIG, BIG), 0)
    crack_ghost = Image.new("L", (BIG, BIG), 0)
    d_iron = ImageDraw.Draw(crack_iron)
    d_gold = ImageDraw.Draw(crack_gold)
    d_ghost = ImageDraw.Draw(crack_ghost)

    rng = np.random.default_rng(709)

    # Recursive stochastic fracture splitting produces genuine ceramic cooling crackle
    # (T-junctions where new cracks terminate cleanly against earlier cooling cracks — authentic glaze physics!)
    segments = []  # (x0, y0, x1, y1, tier)

    def trace_crack(x, y, angle, length, tier, depth):
        pts = [(x, y)]
        steps = max(4, int(length / 26))
        step_len = length / steps
        cur_a = angle
        cx, cy = x, y
        for s in range(steps):
            cur_a += rng.normal(0.0, 0.14 if tier == 0 else 0.22)
            nx = cx + math.cos(cur_a) * step_len
            ny = cy + math.sin(cur_a) * step_len
            pts.append((nx, ny))
            # Spawn oblique crab-claw branch cracks at ~55-85 degrees
            if depth < 2 and s > 0 and s < steps - 1 and rng.random() < (0.34 if tier == 0 else 0.22):
                branch_dir = 1.0 if rng.random() < 0.5 else -1.0
                b_ang = cur_a + branch_dir * rng.uniform(0.88, 1.48)
                b_len = length * rng.uniform(0.32, 0.62)
                trace_crack(nx, ny, b_ang, b_len, min(2, tier + 1), depth + 1)
            cx, cy = nx, ny
        segments.append((pts, tier))

    # Seed primary cooling fracture veins across tile (with periodic wrap copies for seamlessness!)
    for _ in range(38):
        sx = rng.uniform(0, BIG)
        sy = rng.uniform(0, BIG)
        ang = rng.uniform(0, math.pi * 2)
        ln = rng.uniform(220, 560)
        trace_crack(sx, sy, ang, ln, 0, 0)

    # Additional fine gold-thread and subtle mica-flake secondary fractures
    for _ in range(95):
        sx = rng.uniform(0, BIG)
        sy = rng.uniform(0, BIG)
        ang = rng.uniform(0, math.pi * 2)
        ln = rng.uniform(90, 260)
        trace_crack(sx, sy, ang, ln, 1 if rng.random() < 0.55 else 2, 1)

    for pts, tier in segments:
        # Tile periodically across edges (-BIG, 0, +BIG)
        for ox in (-BIG, 0, BIG):
            for oy in (-BIG, 0, BIG):
                shifted = [(p[0] + ox, p[1] + oy) for p in pts]
                xs = [p[0] for p in shifted]
                ys = [p[1] for p in shifted]
                if max(xs) < -20 or min(xs) > BIG + 20 or max(ys) < -20 or min(ys) > BIG + 20:
                    continue
                if tier == 0:
                    d_iron.line(shifted, fill=215, width=2)
                    d_ghost.line([(p[0] + 3, p[1] + 2) for p in shifted], fill=95, width=5)
                elif tier == 1:
                    d_gold.line(shifted, fill=190, width=2)
                    d_ghost.line([(p[0] + 2, p[1] + 2) for p in shifted], fill=65, width=3)
                else:
                    d_ghost.line(shifted, fill=110, width=2)

    iron = np.asarray(crack_iron.filter(ImageFilter.GaussianBlur(0.6)).resize((S, S), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    gold = np.asarray(crack_gold.filter(ImageFilter.GaussianBlur(0.5)).resize((S, S), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    ghost = np.asarray(crack_ghost.filter(ImageFilter.GaussianBlur(1.4)).resize((S, S), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    # Milky luminous Ru Ware glaze cloudiness (玛瑙入釉乳浊感 + 垂直挂釉厚薄过渡)
    cloud_macro = domain_warped_fbm(S, 4, 52.0, seed=719)
    cloud_fine = fbm_2d(S, S, 18, octaves=4, seed=727)
    pinholes = smoothstep(0.84, 0.95, fbm_2d(S, S, 128, octaves=2, seed=733))  # 寥若晨星棕眼

    # Vertical glaze pooling: slightly warmer pale sky-cream near lip (top y=0 -> v=1), richer misty jade-celadon at belly
    vy = np.linspace(1.0, 0.0, S, dtype=np.float32)[:, None]
    lip_thin = smoothstep(0.86, 1.0, vy) * 0.16
    waist_pool = np.sin(vy * math.pi)

    # Authentic Taipei Palace Museum Ru Celadon sky-blue (温润天青微暖玉色)
    base_r = (0.555 + (cloud_macro - 0.5) * 0.055 + (cloud_fine - 0.5) * 0.02 + lip_thin * 0.36) * (0.94 + 0.07 * waist_pool)
    base_g = (0.675 + (cloud_macro - 0.5) * 0.048 + (cloud_fine - 0.5) * 0.02 + lip_thin * 0.16) * (0.94 + 0.07 * waist_pool)
    base_b = (0.670 + (cloud_macro - 0.5) * 0.044 + (cloud_fine - 0.5) * 0.02 + lip_thin * 0.04) * (0.94 + 0.07 * waist_pool)

    # Oblique ice-flake light reflection halo beside fissures (蝉翼冰裂片反光)
    r = base_r + ghost * 0.065
    g = base_g + ghost * 0.070
    b = base_b + ghost * 0.065

    # Subtle sepia-iron primary hairlines (restrained opacity so it looks delicate, never cartoon!)
    iron_w = iron * 0.32
    r = r * (1 - iron_w) + 0.31 * iron_w
    g = g * (1 - iron_w) + 0.31 * iron_w
    b = b * (1 - iron_w) + 0.28 * iron_w

    # Warm translucent tea-amber secondary hairlines (金丝)
    gold_w = gold * 0.24 * (1 - iron)
    r = r * (1 - gold_w) + 0.67 * gold_w
    g = g * (1 - gold_w) + 0.56 * gold_w
    b = b * (1 - gold_w) + 0.39 * gold_w

    # Tiny subtle glaze pinhole specks
    r -= pinholes * 0.06
    g -= pinholes * 0.06
    b -= pinholes * 0.05

    col_u8 = pack_rgb_u8(r, g, b)
    height = np.clip(0.52 - iron * 0.14 - gold * 0.08 - pinholes * 0.16 + (cloud_fine - 0.5) * 0.05, 0.0, 1.0)
    norm_512 = Image.fromarray(height_to_normal_rgb(height, strength=1.0), mode="RGB").resize((512, 512), Image.Resampling.LANCZOS)

    save_jpg(col_u8, os.path.join(WORK_TEX, "celadon_albedo.jpg"), quality=92)
    norm_512.save(os.path.join(WORK_TEX, "celadon_normal.png"), optimize=True)


# ---------------------------------------------------------------------------
# 3. Ming Yongle Blue-and-White Porcelain Moonflask (Organic Calligraphic Lotus Brushwork)
# ---------------------------------------------------------------------------
def draw_rounded_lotus_petal(draw_wash, draw_ink, cx, cy, angle, length, width, fill_val, is_front=True):
    """Draw a lush rounded scalloped Ming Yongle calligraphic lotus petal with white reserve edge."""
    ca, sa = math.cos(angle), math.sin(angle)
    px, py = -sa, ca

    def pt(along, across):
        return (cx + ca * along + px * across, cy + sa * along + py * across)

    # Smooth 28-point rounded teardrop / scalloped lotus petal silhouette (NO diamond angles!)
    outer = []
    inner = []
    steps = 28
    for i in range(steps):
        u = i / float(steps) * math.pi * 2
        # Heart-like rounded Ming petal contour (full rounded upper lobes + delicate central point)
        along = (0.5 - 0.5 * math.cos(u)) * length
        t = along / max(length, 1e-5)
        lobe = math.sin(t * math.pi) ** 0.72 * (1.0 + 0.16 * math.sin(t * math.pi * 2))
        across = math.copysign(1.0, math.sin(u)) * abs(math.sin(u)) ** 0.55 * lobe * width * 0.5
        outer.append(pt(along, across))
        inner.append(pt(along * 0.80 + length * 0.08, across * 0.68))

    draw_wash.polygon(outer, fill=fill_val)
    if is_front:
        # Traditional Chinese blue-and-white white reserve rim (留白) + deep inner heart wash
        draw_wash.polygon(inner, fill=min(255, int(fill_val * 1.38)))
        draw_ink.line(outer + [outer[0]], fill=228, width=5, joint="curve")
        draw_ink.line([pt(length * 0.16, 0), pt(length * 0.68, 0)], fill=205, width=4)
    else:
        draw_ink.line(outer + [outer[0]], fill=185, width=4, joint="curve")


def draw_ming_lotus_blossom(draw_wash, draw_ink, cx, cy, radius, rot):
    """Draw a lush rounded multi-tiered Ming Yongle lotus blossom (饱满双层缠枝莲)."""
    for i in range(8):
        a = rot + (i + 0.5) * (math.pi * 2 / 8)
        draw_rounded_lotus_petal(draw_wash, draw_ink, cx, cy, a, radius * 1.02, radius * 0.48, 108, is_front=False)
    for i in range(8):
        a = rot + i * (math.pi * 2 / 8)
        draw_rounded_lotus_petal(draw_wash, draw_ink, cx, cy, a, radius * 0.90, radius * 0.56, 148, is_front=True)
    r_core = radius * 0.24
    draw_wash.ellipse([cx - r_core, cy - r_core, cx + r_core, cy + r_core], fill=135, outline=235, width=5)
    # Tiny lotus seed dots inside pod
    for k in range(6):
        sa = rot + k * (math.pi * 2 / 6)
        sx = cx + math.cos(sa) * r_core * 0.52
        sy = cy + math.sin(sa) * r_core * 0.52
        draw_ink.ellipse([sx - 4, sy - 4, sx + 4, sy + 4], fill=240)
    draw_ink.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=240)


def draw_acanthus_leaf(draw_wash, draw_ink, sx, sy, angle, length, curve_sign=1.0):
    """Draw a broad flowing calligraphic Ming lotus scroll leaf (饱满青花卷草叶)."""
    pts_top = []
    pts_bot = []
    spine = []
    steps = 16
    for i in range(steps + 1):
        t = i / float(steps)
        ang = angle + curve_sign * (t ** 1.35) * 1.15
        x = sx + math.cos(ang) * length * t
        y = sy + math.sin(ang) * length * t
        spine.append((x, y))
        nx, ny = -math.sin(ang), math.cos(ang)
        w = length * 0.26 * (math.sin(t * math.pi) ** 0.85) * (1.0 - 0.18 * t)
        pts_top.append((x + nx * w, y + ny * w))
        pts_bot.append((x - nx * w * 0.72, y - ny * w * 0.72))
    poly = pts_top + list(reversed(pts_bot))
    draw_wash.polygon(poly, fill=142)
    draw_ink.line(poly + [poly[0]], fill=215, width=4, joint="curve")
    draw_ink.line(spine[:12], fill=195, width=3)


def build_moonflask_textures():
    print("[synth] 3/6 Ming Yongle Sumali-Qing calligraphic blue-and-white porcelain maps...")
    S = 1024
    BIG = 2048
    cx = cy = BIG // 2

    wash_img = Image.new("L", (BIG, BIG), 0)
    ink_img = Image.new("L", (BIG, BIG), 0)
    dw = ImageDraw.Draw(wash_img)
    di = ImageDraw.Draw(ink_img)

    # 1) Central raised boss: Lush Yongle 8-petal Baoxiang Lotus Rosette
    draw_ming_lotus_blossom(dw, di, cx, cy, radius=275, rot=0.0)

    for rad, w in [(298, 10), (324, 5), (802, 10), (828, 5)]:
        di.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=228, width=w)

    # 2) Clean, graceful S-scroll lotus vine + lush curling leaves + 6 rounded Ming lotus blossoms
    vine_pts = []
    num_steps = 360
    for i in range(num_steps + 1):
        a = (i / num_steps) * math.pi * 2
        r = 562 + 108 * math.sin(a * 6)
        vine_pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    draw_tapered_stroke(di, vine_pts, 11, 11, 11, 212)

    for k in range(6):
        base_a = k * (math.pi * 2 / 6) + math.pi / 6
        for side_dir, r_start, r_end, d_ang in [(1, 562, 418, 0.24), (-1, 562, 708, -0.22)]:
            t_pts = []
            for s in range(22):
                t = s / 21.0
                a = base_a + d_ang * t + 0.14 * side_dir * math.sin(t * math.pi)
                r = r_start + (r_end - r_start) * t
                t_pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
            draw_tapered_stroke(di, t_pts, 10, 8, 4, 200)
            draw_acanthus_leaf(dw, di, t_pts[7][0], t_pts[7][1], base_a + side_dir * 1.15, 138, curve_sign=side_dir)
            draw_acanthus_leaf(dw, di, t_pts[14][0], t_pts[14][1], base_a + side_dir * 0.35, 105, curve_sign=-side_dir)

        fa = k * (math.pi * 2 / 6)
        fr = 565 + (20 if k % 2 == 0 else -16)
        fx = cx + math.cos(fa) * fr
        fy = cy + math.sin(fa) * fr
        draw_ming_lotus_blossom(dw, di, fx, fy, radius=136 if k % 2 == 0 else 120, rot=fa + 0.15)

    # 3) Outer border: Shaded Ming Ruyi Cloud Lappet Collar (如意云头纹 — graceful trefoil inner scrolls, no dots!)
    lappets = 16
    for i in range(lappets):
        a0 = (i / lappets) * math.pi * 2
        a1 = ((i + 1) / lappets) * math.pi * 2
        am = 0.5 * (a0 + a1)
        poly = []
        inner_poly = []
        for s in range(21):
            t = s / 20.0
            a = a0 + (a1 - a0) * t
            arch = math.sin(t * math.pi)
            r = 834 + 114 * (arch ** 0.72) + 14 * math.sin(t * math.pi * 3)
            poly.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
            r_in = 846 + 76 * (arch ** 0.75)
            inner_poly.append((cx + math.cos(a) * r_in, cy + math.sin(a) * r_in))
        poly.append((cx + math.cos(a1) * 834, cy + math.sin(a1) * 834))
        poly.append((cx + math.cos(a0) * 834, cy + math.sin(a0) * 834))
        dw.polygon(poly, fill=104)
        dw.polygon(inner_poly, fill=152)
        di.line(poly[:-1], fill=218, width=5, joint="curve")
        # Delicate miniature trefoil cloud heart inside each lappet
        draw_acanthus_leaf(dw, di, cx + math.cos(am) * 860, cy + math.sin(am) * 860, am + 0.5, 42, 1.0)
        draw_acanthus_leaf(dw, di, cx + math.cos(am) * 860, cy + math.sin(am) * 860, am - 0.5, 42, -1.0)

    # Simulate hand-painted cobalt ink diffusion (晕散) + authentic brushwork absorption into porcelain glaze!
    wash_blur = np.asarray(wash_img.filter(ImageFilter.GaussianBlur(5.5)).resize((S, S), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    ink_crisp = np.asarray(ink_img.filter(ImageFilter.GaussianBlur(1.4)).resize((S, S), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    ink_halo = np.asarray(ink_img.filter(ImageFilter.GaussianBlur(7.5)).resize((S, S), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0

    # Organic Sumali-Qing brush wash variation & dark crystalline iron-oxide spots (苏麻离青铁锈斑)
    brush_grain = domain_warped_fbm(S, 14, 18.0, seed=401)
    iron_noise = fbm_2d(S, S, 64, octaves=4, seed=409)
    glaze_warmth = fbm_2d(S, S, 6, octaves=3, seed=419)

    cobalt_density = np.clip(wash_blur * 0.72 + ink_crisp * 0.88 + ink_halo * 0.18, 0.0, 1.0)
    cobalt = np.clip(cobalt_density * (0.76 + 0.42 * brush_grain), 0.0, 1.0)

    # Authentic iron-oxide crystallization strictly where brush pooled heavy cobalt ink!
    iron_spots = smoothstep(0.60, 0.84, cobalt) * smoothstep(0.56, 0.82, iron_noise)

    # Warm creamy Jingdezhen sweet-white porcelain glaze (甜白釉 — warm ivory-milk, NOT cold pure white!)
    porcelain = np.stack([
        0.910 + (glaze_warmth - 0.5) * 0.025,
        0.896 + (glaze_warmth - 0.5) * 0.024,
        0.858 + (glaze_warmth - 0.5) * 0.028,
    ], axis=-1)

    # Deep antique Ming Sumali-Qing Prussian-indigo cobalt (深沉靛青, multi-stop ink wash ramp!)
    mid_blue = np.array([62.0, 92.0, 148.0], dtype=np.float32) / 255.0
    deep_indigo = np.array([21.0, 40.0, 92.0], dtype=np.float32) / 255.0
    iron_crystal = np.array([24.0, 22.0, 28.0], dtype=np.float32) / 255.0

    t_mid = smoothstep(0.0, 0.55, cobalt)[:, :, None]
    t_deep = smoothstep(0.42, 0.95, cobalt)[:, :, None]
    blue_tone = mid_blue[None, None, :] * (1.0 - t_deep) + deep_indigo[None, None, :] * t_deep
    col = porcelain * (1.0 - t_mid) + blue_tone * t_mid
    col = col * (1.0 - iron_spots[:, :, None] * 0.78) + iron_crystal[None, None, :] * (iron_spots[:, :, None] * 0.78)

    # Porcelain glaze micro orange-peel normal + ORM (iron spots slightly rougher & subtly metallic!)
    peel = fbm_2d(512, 512, 32, octaves=3, seed=431)
    iron_512 = np.asarray(
        Image.fromarray(np.clip(iron_spots * 255, 0, 255).astype(np.uint8)).resize((512, 512), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0
    glaze_h = np.clip(0.5 + (peel - 0.5) * 0.09 - iron_512 * 0.14, 0.0, 1.0)
    norm_512 = height_to_normal_rgb(glaze_h, strength=0.7)

    orm_512_u8 = pack_rgb_u8(
        np.ones((512, 512), dtype=np.float32),
        np.clip(0.11 + iron_512 * 0.24 + (peel - 0.5) * 0.03, 0.08, 0.42),
        np.clip(0.02 + iron_512 * 0.28, 0.02, 0.35),
    )

    save_jpg(np.clip(col * 255.0, 0, 255).astype(np.uint8), os.path.join(WORK_TEX, "moonflask_albedo.jpg"), quality=92)
    save_png(norm_512, os.path.join(WORK_TEX, "moonflask_normal.png"))
    save_png(orm_512_u8, os.path.join(WORK_TEX, "moonflask_orm.png"))

    # Separate 512x512 Neck & Foot Painted Banana-Leaf + Key-Fret Band matching exact same warm glaze & cobalt!
    B = 512
    b_ink = Image.new("L", (B, B), 0)
    db = ImageDraw.Draw(b_ink)
    for y_line in [48, 62, 255, 445, 462]:
        db.line([0, y_line, B, y_line], fill=225, width=4)
    # Upright Ming banana leaves (蕉叶纹)
    leaves = 10
    lw = B / leaves
    for i in range(leaves):
        lx = (i + 0.5) * lw
        poly = [
            (lx - lw * 0.38, 246),
            (lx - lw * 0.30, 145),
            (lx, 74),
            (lx + lw * 0.30, 145),
            (lx + lw * 0.38, 246),
        ]
        db.polygon(poly, fill=125, outline=235)
        db.line([(lx, 84), (lx, 244)], fill=235, width=3)
    # Classical square key-fret (回纹)
    frets = 12
    fw = B / frets
    for i in range(frets):
        x0 = i * fw + 5
        x1 = (i + 1) * fw - 5
        db.rectangle([x0, 295, x1, 415], outline=215, width=4)
        db.rectangle([x0 + 10, 315, x1 - 10, 395], outline=200, width=3)

    b_arr = np.asarray(b_ink.filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255.0
    b_brush = fbm_2d(B, B, 16, octaves=3, seed=443)
    bcob = np.clip(b_arr * (0.80 + 0.34 * b_brush), 0.0, 1.0)
    b_porc = np.array([0.910, 0.896, 0.858], dtype=np.float32)[None, None, :]
    b_col = b_porc * (1.0 - bcob[:, :, None]) + deep_indigo[None, None, :] * bcob[:, :, None]
    save_jpg(np.clip(b_col * 255.0, 0, 255).astype(np.uint8), os.path.join(WORK_TEX, "moonflask_band.jpg"), quality=90)


# ---------------------------------------------------------------------------
# 4. Liangzhu Ceremonial Nephrite Jade (Cloudy Tremolite Veins, Chicken-Bone White & Russet Patina)
# ---------------------------------------------------------------------------
def build_jade_textures():
    print("[synth] 4/6 Liangzhu nephrite jade veining, calcified ivory & incised micro-carving maps...")
    S = 1024

    # Domain-warped fibrous tremolite mineral structure (天然软玉云絮交织结构)
    w1 = domain_warped_fbm(S, 4, 85.0, seed=503)
    w2 = domain_warped_fbm(S, 9, 54.0, seed=521)
    mineral_grain = fbm_2d(S, S, 36, octaves=4, seed=541)

    # Irregular mineral fissures (天然沁纹) where honey-russet earth iron stains seeped in over 5000 years
    fissure_field = np.abs(domain_warped_fbm(S, 5, 70.0, seed=557) - 0.5)
    fissure_mask = smoothstep(0.032, 0.004, fissure_field)

    # Calcified chicken-bone white alteration clouds (鸡骨白受沁)
    calcified = smoothstep(0.48, 0.82, w1 * 0.72 + w2 * 0.28)
    # Warm honey-amber & russet iron patina (黄沁 / 铁锈沁)
    russet = np.clip(smoothstep(0.60, 0.88, domain_warped_fbm(S, 6, 42.0, seed=569)) * 0.65 + fissure_mask * 0.78, 0.0, 0.88)

    # Pure organic fibrous nephrite stone (zero synthetic wallpaper pattern!)
    # Subtle micro-incised horizontal register sheen only whispered in normal map, never dark grid lines
    yy = np.linspace(0, 1, S, dtype=np.float32)[:, None]
    micro_polish = np.sin(yy * math.pi * 120.0) * 0.015

    # Authentic Liangzhu Museum nephrite colors (restrained antique olive-cream, chicken-bone ivory, warm russet)
    jade_mutton = np.array([182.0, 179.0, 154.0], dtype=np.float32) / 255.0
    jade_deep = np.array([138.0, 143.0, 118.0], dtype=np.float32) / 255.0
    ivory_bone = np.array([220.0, 214.0, 198.0], dtype=np.float32) / 255.0
    russet_earth = np.array([136.0, 96.0, 56.0], dtype=np.float32) / 255.0

    col = jade_deep[None, None, :] * (1.0 - w2[:, :, None]) + jade_mutton[None, None, :] * w2[:, :, None]
    col = col * (1.0 - calcified[:, :, None] * 0.74) + ivory_bone[None, None, :] * (calcified[:, :, None] * 0.74)
    col = col * (1.0 - russet[:, :, None] * 0.56) + russet_earth[None, None, :] * (russet[:, :, None] * 0.56)
    col = np.clip(col * (0.93 + 0.14 * mineral_grain[:, :, None]), 0.0, 1.0)

    # Height & ORM (polished jade = waxy glossy ~0.16; calcified chicken-bone white = slightly chalkier ~0.38!)
    height = np.clip(0.55 - fissure_mask * 0.22 + (mineral_grain - 0.5) * 0.09 + micro_polish, 0.0, 1.0)
    ao = np.clip(1.0 - fissure_mask * 0.28, 0.64, 1.0)
    roughness = np.clip(0.15 + calcified * 0.24 + russet * 0.16 + fissure_mask * 0.22, 0.12, 0.64)
    metalness = np.full((S, S), 0.02, dtype=np.float32)

    orm_384 = Image.fromarray(pack_rgb_u8(ao, roughness, metalness), mode="RGB").resize((384, 384), Image.Resampling.LANCZOS)
    norm_384 = Image.fromarray(height_to_normal_rgb(height, strength=1.25), mode="RGB").resize((384, 384), Image.Resampling.LANCZOS)

    save_jpg(np.clip(col * 255.0, 0, 255).astype(np.uint8), os.path.join(WORK_TEX, "jade_albedo.jpg"), quality=90)
    orm_384.save(os.path.join(WORK_TEX, "jade_orm.png"), optimize=True)
    norm_384.save(os.path.join(WORK_TEX, "jade_normal.png"), optimize=True)


# ---------------------------------------------------------------------------
# 5. Tang Dynasty Imperial Chased Gilt-Bronze (Fish-Roe Stippling + Floral Arabesque)
# ---------------------------------------------------------------------------
def build_gilt_textures():
    print("[synth] 5/6 Tang imperial chased 22K hammered antique gold & fish-roe stippling maps...")
    S = 384
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S

    # Authentic Tang goldsmith dense microscopic fish-roe stippling (细密鱼子纹) + organic hand-hammered facets
    grid = 68.0
    fx = (xx * grid) % 1.0 - 0.5
    fy = (yy * grid) % 1.0 - 0.5
    fr = np.sqrt(fx * fx + fy * fy)
    stipple = smoothstep(0.42, 0.24, fr) * (1.0 - smoothstep(0.22, 0.10, fr))

    hammer = domain_warped_fbm(S, 14, 18.0, seed=607)
    tarnish = domain_warped_fbm(S, 5, 42.0, seed=619)
    micro_brush = fbm_2d(S, S, 72, octaves=3, seed=631)

    # Pure museum antique hammered gold surface (zero ugly math stripes; 3D petals & filigree provide silhouette!)
    height = np.clip(0.48 + stipple * 0.14 + (hammer - 0.5) * 0.28 + (micro_brush - 0.5) * 0.10, 0.0, 1.0)
    age_mask = smoothstep(0.36, 0.78, tarnish)

    # Authentic Hejiacun / Famen Temple antique 22K imperial palace gold + subtle warm aged bronze patina
    gold_hi = np.array([218.0, 174.0, 82.0], dtype=np.float32) / 255.0
    gold_aged = np.array([156.0, 118.0, 52.0], dtype=np.float32) / 255.0
    col = gold_hi[None, None, :] * (1.0 - age_mask[:, :, None] * 0.46) + gold_aged[None, None, :] * (age_mask[:, :, None] * 0.46)
    col = np.clip(col * (0.92 + 0.16 * hammer[:, :, None]), 0.0, 1.0)

    ao = np.clip(0.76 + 0.24 * height, 0.68, 1.0)
    roughness = np.clip(0.20 + age_mask * 0.18 + (1.0 - hammer) * 0.09, 0.16, 0.48)
    metalness = np.clip(0.96 - age_mask * 0.10, 0.82, 0.98)

    save_jpg(np.clip(col * 255.0, 0, 255).astype(np.uint8), os.path.join(WORK_TEX, "gilt_albedo.jpg"), quality=90)
    save_png(pack_rgb_u8(ao, roughness, metalness), os.path.join(WORK_TEX, "gilt_orm.png"))
    save_png(height_to_normal_rgb(height, strength=1.5), os.path.join(WORK_TEX, "gilt_normal.png"))


# ---------------------------------------------------------------------------
# 6. 108㎡ Architectural Museum Stone Floor & Venetian Lime-Plaster Wall PBR Sets
# ---------------------------------------------------------------------------
def build_gallery_arch_textures():
    print("[synth] 6/6 Architectural honed limestone floor & museum Venetian plaster PBR maps...")
    S = 512

    # A) Honed dark architectural basalt-limestone 2x2 large-format slabs
    vein = domain_warped_fbm(S, 6, 42.0, seed=809)
    grain = fbm_2d(S, S, 28, octaves=4, seed=821)
    fleck = smoothstep(0.78, 0.92, fbm_2d(S, S, 96, octaves=2, seed=829))

    # Subtle slab-to-slab tonal variation + crisp fine recessed mortar joints (2x2 grid)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    tx = np.floor(xx * 2.0).astype(np.int32)
    ty = np.floor(yy * 2.0).astype(np.int32)
    slab_offsets = np.array([[0.0, 0.022], [-0.016, 0.010]], dtype=np.float32)
    slab_tone = slab_offsets[ty, tx]

    fx = (xx * 2.0) % 1.0
    fy = (yy * 2.0) % 1.0
    seam_dist = np.minimum(np.minimum(fx, 1.0 - fx), np.minimum(fy, 1.0 - fy))
    seam = smoothstep(0.004, 0.011, seam_dist)

    base = (0.195 + slab_tone + (vein - 0.5) * 0.055 + (grain - 0.5) * 0.028 + fleck * 0.022) * (0.62 + 0.38 * seam)
    # Warm-neutral dark museum basalt-limestone (slightly warm slate, NOT cold blue-grey)
    floor_col_u8 = pack_rgb_u8(base * 1.01, base * 1.00, base * 1.02)
    floor_h = np.clip(0.55 * seam + 0.25 + (vein - 0.5) * 0.08 + (grain - 0.5) * 0.06, 0.0, 1.0)
    floor_rough = np.clip(0.46 + (1.0 - vein) * 0.16 + (1.0 - seam) * 0.35, 0.32, 0.92)

    save_jpg(floor_col_u8, os.path.join(PUB_TEX, "terrazzo_albedo.jpg"), quality=90)
    save_png(height_to_normal_rgb(floor_h, strength=1.4), os.path.join(PUB_TEX, "terrazzo_normal.png"))
    save_png(pack_rgb_u8(floor_rough, floor_rough, floor_rough), os.path.join(PUB_TEX, "terrazzo_roughness.png"))

    # B) Hand-troweled luxury museum Venetian warm charcoal-taupe lime plaster
    trowel_sweep = domain_warped_fbm(S, 4, 64.0, seed=907)
    mineral_cloud = domain_warped_fbm(S, 10, 32.0, seed=919)
    fine_sand = fbm_2d(S, S, 48, octaves=3, seed=929)

    p_base = 0.225 + (trowel_sweep - 0.5) * 0.065 + (mineral_cloud - 0.5) * 0.032 + (fine_sand - 0.5) * 0.018
    wall_col_u8 = pack_rgb_u8(p_base * 1.03, p_base * 0.99, p_base * 0.95)
    wall_h = np.clip(0.5 + (trowel_sweep - 0.5) * 0.22 + (fine_sand - 0.5) * 0.12, 0.0, 1.0)

    save_jpg(wall_col_u8, os.path.join(PUB_TEX, "plaster_albedo.jpg"), quality=90)
    save_png(height_to_normal_rgb(wall_h, strength=1.15), os.path.join(PUB_TEX, "plaster_normal.png"))


def main():
    build_bronze_textures()
    build_celadon_textures()
    build_moonflask_textures()
    build_jade_textures()
    build_gilt_textures()
    build_gallery_arch_textures()
    print("[synth] All archival museum PBR texture sets synthesized cleanly.")


if __name__ == "__main__":
    main()
