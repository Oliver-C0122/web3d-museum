#!/usr/bin/env python3
"""
Route 3 Automation · Cycles Global Illumination (GI) Lightmap Baker for the 108㎡ Gallery (Blender 4.x)

Usage:
  blender --background --python blender/bake_gallery_lightmap.py -- --samples 128 --size 2048

Builds the exact 12m x 9m x 4.6m minimalist museum hall matching src/data/artifacts.ts
and src/components/canvas/MuseumRoom.tsx, lights it with physically-based skylight area
diffusers and aimed track spotlights, and bakes denoised Cycles Direct+Indirect irradiance
directly into:
  - public/textures/hall_floor_lightmap.png
  - public/textures/hall_wall_lightmap.png
"""
import argparse
import math
import os
import sys

import bpy

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_DIR = os.path.join(ROOT_DIR, "public", "textures")

# Exact Three.js -> Blender coordinate mapping: Three (x, y, z) => Blender (x, -z, y)
ROOM_W = 12.0
ROOM_D = 9.0
ROOM_H = 4.6

PEDESTALS = [
    {"name": "Ped_M01_Crown", "shape": "cylinder", "pos": (0.0, 0.35, 0.0), "w": 1.24, "d": 1.24, "h": 0.96, "yaw": 0.0},
    {"name": "Ped_M02_Bronze", "shape": "box", "pos": (-3.85, 1.95, 0.0), "w": 0.88, "d": 0.88, "h": 0.92, "yaw": 0.52},
    {"name": "Ped_M03_Celadon", "shape": "box", "pos": (3.85, 1.95, 0.0), "w": 0.88, "d": 0.88, "h": 0.92, "yaw": -0.52},
    {"name": "Ped_M04_Moonflask", "shape": "box", "pos": (-3.85, -1.55, 0.0), "w": 0.88, "d": 0.88, "h": 0.92, "yaw": 1.08},
    {"name": "Ped_M05_Jade", "shape": "box", "pos": (3.85, -1.55, 0.0), "w": 0.88, "d": 0.88, "h": 0.92, "yaw": -1.08},
    {"name": "Ped_M06_Censer", "shape": "box", "pos": (0.0, 3.45, 0.0), "w": 1.06, "d": 0.92, "h": 0.98, "yaw": 0.0},
]


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--samples", type=int, default=128)
    p.add_argument("--size", type=int, default=1024, help="Floor lightmap resolution (1024 or 2048)")
    return p.parse_args(argv)


def make_matte_material(name: str, color=(0.75, 0.75, 0.75, 1.0), roughness=0.85):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_box(name, loc, dims, rot_z=0.0, mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = dims
    obj.rotation_euler = (0.0, 0.0, rot_z)
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build_gallery_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.use_denoising = True
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False  # Pure lighting irradiance for Three.js lightMap!
    scene.render.bake.margin = 12

    # Dark night museum world background
    world = bpy.data.worlds.new("MuseumWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.02, 0.022, 0.026, 1.0)
    bg.inputs["Strength"].default_value = 0.25

    mat_floor = make_matte_material("BakeFloorMat", (0.72, 0.72, 0.74, 1.0), 0.55)
    mat_wall = make_matte_material("BakeWallMat", (0.70, 0.69, 0.67, 1.0), 0.88)
    mat_arch = make_matte_material("BakeArchMat", (0.24, 0.25, 0.28, 1.0), 0.78)
    mat_ped = make_matte_material("BakePedMat", (0.16, 0.17, 0.20, 1.0), 0.55)

    # 1. Floor plane matching MuseumRoom.tsx UV [0..1]
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.name = "GalleryFloor"
    floor.scale = (ROOM_W, ROOM_D, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    floor.data.materials.append(mat_floor)

    # 2. North reference wall for wall lightmap bake
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, ROOM_D * 0.5, ROOM_H * 0.5), rotation=(math.pi * 0.5, 0.0, 0.0))
    north_wall = bpy.context.active_object
    north_wall.name = "GalleryNorthWall"
    north_wall.scale = (ROOM_W, ROOM_H, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    north_wall.data.materials.append(mat_wall)

    # Other 3 enclosure walls (contribute realistic GI bounce & corner shadows)
    add_box("Wall_South", (0.0, -ROOM_D * 0.5 - 0.05, ROOM_H * 0.5), (ROOM_W, 0.1, ROOM_H), mat=mat_wall)
    add_box("Wall_West", (-ROOM_W * 0.5 - 0.05, 0.0, ROOM_H * 0.5), (0.1, ROOM_D, ROOM_H), mat=mat_wall)
    add_box("Wall_East", (ROOM_W * 0.5 + 0.05, 0.0, ROOM_H * 0.5), (0.1, ROOM_D, ROOM_H), mat=mat_wall)

    # Ceiling slab & coffer soffit beams
    add_box("Ceiling_Slab", (0.0, 0.0, ROOM_H + 0.05), (ROOM_W, ROOM_D, 0.1), mat=mat_arch)
    add_box("Beam_N", (0.0, 2.7, ROOM_H - 0.16), (ROOM_W, 3.6, 0.32), mat=mat_arch)
    add_box("Beam_S", (0.0, -2.7, ROOM_H - 0.16), (ROOM_W, 3.6, 0.32), mat=mat_arch)
    add_box("Beam_W", (-4.1, 0.0, ROOM_H - 0.16), (3.8, 2.0, 0.32), mat=mat_arch)
    add_box("Beam_E", (4.1, 0.0, ROOM_H - 0.16), (3.8, 2.0, 0.32), mat=mat_arch)

    # North apse pilasters, central dais & south lounge bench
    add_box("Pilaster_L", (-1.42, 4.22, 1.95), (0.42, 0.56, 3.9), mat=mat_arch)
    add_box("Pilaster_R", (1.42, 4.22, 1.95), (0.42, 0.56, 3.9), mat=mat_arch)
    add_box("Pilaster_Top", (0.0, 4.22, 3.68), (3.26, 0.56, 0.44), mat=mat_arch)
    add_box("Center_Dais", (0.0, 0.35, 0.025), (2.35, 2.35, 0.05), mat=mat_arch)
    add_box("South_Bench", (0.0, -2.95, 0.24), (2.1, 0.56, 0.48), mat=mat_arch)

    # 6 Pedestals (cast real soft contact AO onto floor)
    for ped in PEDESTALS:
        px, py, _ = ped["pos"]
        if ped["shape"] == "cylinder":
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=48, radius=ped["w"] * 0.5, depth=ped["h"], location=(px, py, ped["h"] * 0.5)
            )
            obj = bpy.context.active_object
            obj.name = ped["name"]
            obj.data.materials.append(mat_ped)
        else:
            add_box(ped["name"], (px, py, ped["h"] * 0.5), (ped["w"], ped["d"], ped["h"]), ped["yaw"], mat=mat_ped)

    # 3. Physically-calibrated Museum Lighting
    # Central skylight area light
    bpy.ops.object.light_add(type="AREA", location=(0.0, 0.0, ROOM_H - 0.12))
    sky = bpy.context.active_object
    sky.data.shape = "RECTANGLE"
    sky.data.size = 4.2
    sky.data.size_y = 1.7
    sky.data.energy = 140.0
    sky.data.color = (1.0, 0.95, 0.87)

    # 6 Focused gallery museum track spotlights aimed at each pedestal
    for ped in PEDESTALS:
        px, py, _ = ped["pos"]
        bpy.ops.object.light_add(type="SPOT", location=(px, py - 0.35, ROOM_H - 0.55))
        spot = bpy.context.active_object
        spot.data.energy = 95.0 if ped["name"] == "Ped_M01_Crown" else 68.0
        spot.data.color = (1.0, 0.91, 0.78)
        spot.data.spot_size = math.radians(52.0)
        spot.data.spot_blend = 0.65
        spot.data.shadow_soft_size = 0.18

    return floor, north_wall


def bake_target_image(obj, filepath: str, width: int, height: int):
    mat = obj.data.materials[0]
    nt = mat.node_tree
    img = bpy.data.images.new(name=os.path.basename(filepath), width=width, height=height, alpha=False)
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    for n in nt.nodes:
        n.select = False
    tex_node.select = True
    nt.nodes.active = tex_node

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    print(f"[route3-gi] Baking Cycles GI lightmap -> {filepath} ({width}x{height})...")
    bpy.ops.object.bake(type="DIFFUSE")
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    print(f"[route3-gi] Saved {filepath}")


def main():
    args = parse_args()
    os.makedirs(TEX_DIR, exist_ok=True)
    floor, north_wall = build_gallery_scene()
    bpy.context.scene.cycles.samples = args.samples

    bake_target_image(floor, os.path.join(TEX_DIR, "hall_floor_lightmap.png"), args.size, args.size)
    bake_target_image(north_wall, os.path.join(TEX_DIR, "hall_wall_lightmap.png"), args.size, args.size // 2)
    print("[route3-gi] Cycles gallery GI baking complete! Re-run `npm run qa:assets` to verify budgets.")


if __name__ == "__main__":
    main()
