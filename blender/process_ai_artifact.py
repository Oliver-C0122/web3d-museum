#!/usr/bin/env python3
"""
Route 1 Automation · AI High-Poly / Photogrammetry -> Museum-Grade Web 3D GLB Pipeline (Blender 4.x)

Usage:
  blender --background --python blender/process_ai_artifact.py -- \
    --input raw_ai/tripo_bronze_ding.glb \
    --output raw_models/bronze-ding.glb \
    --height 0.54 \
    --target-tris 45000 \
    --tex-size 2048 \
    --preset bronze

What this script automates in one headless pass:
  1. Imports high-poly .glb / .gltf / .obj / .fbx from Tripo / Rodin / Hunyuan3D / Meshy / Polycam
  2. Joins parts, cleans loose geometry, recalculates consistent outward normals
  3. Normalizes real-world height (meters), aligns bottom-center to (0, 0, 0), applies transforms
  4. Duplicates high-poly -> generates mobile-safe low-poly via Decimate to --target-tris
  5. Smart UV Unwraps low-poly with clean non-overlapping bake margins
  6. Bakes High-to-Low Tangent Normal, Ambient Occlusion (AO) & Diffuse Albedo in Cycles
  7. Builds a glTF-2.0 Principled BSDF material tuned to museum preset (bronze/porcelain/jade/gold/lacquer/stone)
  8. Packs textures and exports clean .glb ready for `npm run optimize:assets` & `npm run qa:assets`
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    p = argparse.ArgumentParser(description="AI High-Poly -> Low-Poly Baked Museum GLB Pipeline")
    p.add_argument("--input", required=True, help="Source high-poly .glb/.gltf/.obj/.fbx")
    p.add_argument("--output", required=True, help="Output normalized baked .glb path")
    p.add_argument("--height", type=float, default=0.50, help="Target display height in meters (default: 0.50)")
    p.add_argument("--target-tris", type=int, default=45000, help="Target triangle count for mobile low-poly (default: 45000)")
    p.add_argument("--tex-size", type=int, default=2048, help="Baked texture resolution (1024 or 2048)")
    p.add_argument(
        "--preset",
        choices=["bronze", "porcelain", "jade", "gold", "lacquer", "stone"],
        default="bronze",
        help="Museum PBR material calibration preset",
    )
    p.add_argument("--samples", type=int, default=32, help="Cycles AO bake samples (default: 32)")
    p.add_argument("--cage-extrusion", type=float, default=0.015, help="High-to-low ray extrusion in meters")
    return p.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_cycles(samples: int):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 8
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.use_clear = True

    # Prefer Apple Silicon Metal GPU when available
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        has_gpu = False
        for d in prefs.devices:
            if d.type == "METAL":
                d.use = True
                has_gpu = True
        scene.cycles.device = "GPU" if has_gpu else "CPU"
    except Exception:
        scene.cycles.device = "CPU"


def import_source_model(filepath: str):
    ext = os.path.splitext(filepath)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=filepath)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=filepath)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=filepath)
    else:
        raise ValueError(f"Unsupported input format: {ext}")

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects found in {filepath}")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    high = bpy.context.view_layer.objects.active
    high.name = "Artifact_HighPoly"
    return high


def normalize_transform(obj, target_height: float):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # Apply existing hierarchy transforms
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Clean loose geometry & fix face winding
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.delete_loose()
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Compute world-space bounding box
    bbox = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    min_x = min(v.x for v in bbox)
    max_x = max(v.x for v in bbox)
    min_y = min(v.y for v in bbox)
    max_y = max(v.y for v in bbox)
    min_z = min(v.z for v in bbox)
    max_z = max(v.z for v in bbox)

    cur_h = max(max_z - min_z, 1e-6)
    scale = target_height / cur_h
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    obj.location = (-cx * scale, -cy * scale, -min_z * scale)
    obj.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()


def count_triangles(obj) -> int:
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def build_lowpoly(high, target_tris: int):
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    bpy.context.view_layer.objects.active = high
    bpy.ops.object.duplicate()
    low = bpy.context.view_layer.objects.active
    low.name = "Artifact_LowPoly"

    orig_tris = count_triangles(low)
    print(f"[route1] High-poly triangles: {orig_tris:,} -> target: {target_tris:,}")

    if orig_tris > target_tris:
        ratio = max(0.02, min(1.0, float(target_tris) / float(orig_tris)))
        mod = low.modifiers.new(name="DecimateMobile", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    final_tris = count_triangles(low)
    print(f"[route1] Low-poly triangles after Decimate: {final_tris:,}")

    # Fresh clean Smart UV unwrap for baked 2K maps
    while len(low.data.uv_layers) > 0:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name="BakeUV")

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()
    return low


def create_bake_image(name: str, size: int, is_non_color: bool = False):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = "Non-Color" if is_non_color else "sRGB"
    return img


def bake_pass(high, low, target_node, bake_type: str, extrusion: float):
    scene = bpy.context.scene
    scene.render.bake.cage_extrusion = extrusion
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True

    mat = low.data.materials[0]
    nodes = mat.node_tree.nodes
    for n in nodes:
        n.select = False
    target_node.select = True
    nodes.active = target_node

    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low

    print(f"[route1] Baking {bake_type} ({target_node.image.size[0]}px)...")
    bpy.ops.object.bake(type=bake_type)
    target_node.image.pack()


def wire_museum_material(high, low, tex_size: int, preset: str, extrusion: float):
    low.data.materials.clear()
    mat = bpy.data.materials.new(name=f"Mat_Museum_{preset.capitalize()}")
    mat.use_nodes = True
    low.data.materials.append(mat)

    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)

    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Bake targets
    albedo_img = create_bake_image("Baked_Albedo", tex_size, is_non_color=False)
    normal_img = create_bake_image("Baked_Normal", tex_size, is_non_color=True)
    ao_img = create_bake_image("Baked_AO", tex_size, is_non_color=True)

    albedo_node = nodes.new("ShaderNodeTexImage")
    albedo_node.image = albedo_img
    albedo_node.location = (-560, 260)

    normal_node = nodes.new("ShaderNodeTexImage")
    normal_node.image = normal_img
    normal_node.location = (-560, -280)

    ao_node = nodes.new("ShaderNodeTexImage")
    ao_node.image = ao_img
    ao_node.location = (-560, -20)

    # Execute high-to-low Cycles bakes BEFORE connecting outputs that might cause circular dependencies
    bake_pass(high, low, normal_node, "NORMAL", extrusion)
    bake_pass(high, low, ao_node, "AO", extrusion)
    if high.data.materials:
        bake_pass(high, low, albedo_node, "DIFFUSE", extrusion)
    else:
        # Neutral museum base when source high-poly has no color material
        albedo_img.generated_color = (0.35, 0.38, 0.34, 1.0)

    # Normal Map hookup
    norm_map = nodes.new("ShaderNodeNormalMap")
    norm_map.location = (-180, -280)
    norm_map.inputs["Strength"].default_value = 1.0
    links.new(normal_node.outputs["Color"], norm_map.inputs["Color"])
    links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # Multiply subtle cavity AO into Albedo for richer crevices on mobile WebGL
    mix_ao = nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.55 if preset in ("bronze", "jade", "stone") else 0.35
    mix_ao.location = (-180, 220)
    links.new(albedo_node.outputs["Color"], mix_ao.inputs[6])
    links.new(ao_node.outputs["Color"], mix_ao.inputs[7])
    links.new(mix_ao.outputs[2], bsdf.inputs["Base Color"])

    # Preset-specific museum PBR physical calibration
    if preset == "porcelain":
        bsdf.inputs["Metallic"].default_value = 0.02
        bsdf.inputs["Roughness"].default_value = 0.13
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.05
    elif preset == "lacquer":
        bsdf.inputs["Metallic"].default_value = 0.02
        bsdf.inputs["Roughness"].default_value = 0.16
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.04
    elif preset == "jade":
        bsdf.inputs["Metallic"].default_value = 0.02
        bsdf.inputs["Roughness"].default_value = 0.22
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.72
            bsdf.inputs["Coat Roughness"].default_value = 0.14
    elif preset == "gold":
        bsdf.inputs["Metallic"].default_value = 0.94
        bsdf.inputs["Roughness"].default_value = 0.24
    elif preset == "bronze":
        # Drive Roughness & Metallic from AO cavity: recesses stay matte patina, ridges stay metallic!
        ramp_r = nodes.new("ShaderNodeMapRange")
        ramp_r.location = (-180, 20)
        ramp_r.inputs["From Min"].default_value = 0.25
        ramp_r.inputs["From Max"].default_value = 0.95
        ramp_r.inputs["To Min"].default_value = 0.82
        ramp_r.inputs["To Max"].default_value = 0.30
        links.new(ao_node.outputs["Color"], ramp_r.inputs["Value"])
        links.new(ramp_r.outputs["Result"], bsdf.inputs["Roughness"])

        ramp_m = nodes.new("ShaderNodeMapRange")
        ramp_m.location = (-180, -130)
        ramp_m.inputs["From Min"].default_value = 0.25
        ramp_m.inputs["From Max"].default_value = 0.95
        ramp_m.inputs["To Min"].default_value = 0.16
        ramp_m.inputs["To Max"].default_value = 0.88
        links.new(ao_node.outputs["Color"], ramp_m.inputs["Value"])
        links.new(ramp_m.outputs["Result"], bsdf.inputs["Metallic"])
    else:  # stone
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.78


def export_glb(low, output_path: str):
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low

    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
    )
    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"[route1] Exported baked museum GLB -> {output_path} ({size_mb:.2f} MB)")


def main():
    args = parse_args()
    reset_scene()
    configure_cycles(args.samples)
    high = import_source_model(args.input)
    normalize_transform(high, args.height)
    low = build_lowpoly(high, args.target_tris)
    wire_museum_material(high, low, args.tex_size, args.preset, args.cage_extrusion)
    export_glb(low, args.output)


if __name__ == "__main__":
    main()
