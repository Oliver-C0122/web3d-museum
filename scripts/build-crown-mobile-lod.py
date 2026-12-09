#!/usr/bin/env python3
"""
Adaptive Spatial Vertex-Clustering Mobile LOD Builder for the Nine-Dragon Phoenix Crown.
Reads public/models/phoenix-crown.glb and writes public/models/phoenix-crown-mobile.glb:
 - Preserves all 17 shared meshes, 12 PBR materials, and 135 instanced nodes
 - Reduces total instanced triangles from ~486k down to ~135k (~72% reduction)
 - Reduces GLB binary payload from 2.66 MB down to ~1.0 MB for low-end WeChat mobile GPUs
"""
import json
import math
import os
import struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IN_PATH = os.path.join(ROOT, "public", "models", "phoenix-crown.glb")
OUT_PATH = os.path.join(ROOT, "public", "models", "phoenix-crown-mobile.glb")

# Per-mesh clustering grid resolution (higher = more detail preserved, lower = stronger decimation)
MESH_GRID_STEPS = {
    "04_Master_Kingfisher_Phoenix": 32,
    "08_Master_Bobin_Wing": 36,
    "08b_Master_Bobin_Wing_R": 36,
    "03_Master_Gold_Dragon": 34,
    "05b_Crown_Pearl_Lattice": 58,
    "06a_Master_Gem_Medallion_Ruby": 18,
    "06b_Master_Gem_Medallion_Sapphire": 18,
    "05_Master_Cloud_Plaque": 20,
    "01_Crown_Body_Shell": 40,
}


def read_accessor(gltf, bin_data, acc_idx):
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    ctype = acc["componentType"]
    atype = acc["type"]

    fmt_map = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
    comp_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    ncomp = comp_map[atype]
    fmt = "<" + fmt_map[ctype] * ncomp
    stride = bv.get("byteStride") or struct.calcsize(fmt)

    out = []
    for i in range(count):
        base = offset + i * stride
        vals = struct.unpack_from(fmt, bin_data, base)
        out.append(vals[0] if ncomp == 1 else vals)
    return out


def cluster_decimate_primitive(positions, indices, grid_steps):
    if not positions or not indices:
        return positions, [(0.0, 1.0, 0.0)] * len(positions), indices

    min_x = min(p[0] for p in positions)
    min_y = min(p[1] for p in positions)
    min_z = min(p[2] for p in positions)
    max_x = max(p[0] for p in positions)
    max_y = max(p[1] for p in positions)
    max_z = max(p[2] for p in positions)

    span = max(max_x - min_x, max_y - min_y, max_z - min_z, 1e-6)
    cell = span / float(grid_steps)
    inv_cell = 1.0 / cell

    cell_to_new = {}
    sums = []
    counts = []
    old_to_new = [0] * len(positions)

    for idx, (x, y, z) in enumerate(positions):
        key = (
            int(math.floor((x - min_x) * inv_cell)),
            int(math.floor((y - min_y) * inv_cell)),
            int(math.floor((z - min_z) * inv_cell)),
        )
        nid = cell_to_new.get(key)
        if nid is None:
            nid = len(sums)
            cell_to_new[key] = nid
            sums.append([x, y, z])
            counts.append(1)
        else:
            s = sums[nid]
            s[0] += x
            s[1] += y
            s[2] += z
            counts[nid] += 1
        old_to_new[idx] = nid

    new_positions = [
        (s[0] / c, s[1] / c, s[2] / c) for s, c in zip(sums, counts)
    ]

    # Filter collapsed & duplicate triangles
    seen_tris = set()
    new_indices = []
    for t in range(0, len(indices), 3):
        a = old_to_new[indices[t]]
        b = old_to_new[indices[t + 1]]
        c = old_to_new[indices[t + 2]]
        if a == b or b == c or c == a:
            continue
        tri_key = tuple(sorted((a, b, c)))
        if tri_key in seen_tris:
            continue
        seen_tris.add(tri_key)
        new_indices.extend((a, b, c))

    # Recompute smooth area-weighted vertex normals
    normals = [[0.0, 0.0, 0.0] for _ in range(len(new_positions))]
    for t in range(0, len(new_indices), 3):
        ia, ib, ic = new_indices[t], new_indices[t + 1], new_indices[t + 2]
        ax, ay, az = new_positions[ia]
        bx, by, bz = new_positions[ib]
        cx, cy, cz = new_positions[ic]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        for vid in (ia, ib, ic):
            normals[vid][0] += nx
            normals[vid][1] += ny
            normals[vid][2] += nz

    final_normals = []
    for nx, ny, nz in normals:
        l = math.sqrt(nx * nx + ny * ny + nz * nz)
        if l > 1e-8:
            final_normals.append((nx / l, ny / l, nz / l))
        else:
            final_normals.append((0.0, 1.0, 0.0))

    return new_positions, final_normals, new_indices


def main():
    with open(IN_PATH, "rb") as f:
        raw = f.read()
    json_len = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len + 8
    bin_len = struct.unpack_from("<I", raw, 20 + json_len)[0]
    bin_data = raw[bin_off : bin_off + bin_len]

    new_bin = bytearray()
    new_buffer_views = []
    new_accessors = []
    new_meshes = []

    def append_bytes(b, target):
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        offset = len(new_bin)
        new_bin.extend(b)
        bv_idx = len(new_buffer_views)
        new_buffer_views.append({
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(b),
            "target": target,
        })
        return bv_idx

    inst_counts = {}
    for node in gltf["nodes"]:
        if "mesh" in node:
            mi = node["mesh"]
            inst_counts[mi] = inst_counts.get(mi, 0) + 1

    orig_inst_tris = 0
    lod_inst_tris = 0

    for mi, mesh in enumerate(gltf["meshes"]):
        mname = mesh.get("name", f"Mesh_{mi}")
        steps = MESH_GRID_STEPS.get(mname)
        new_prims = []

        for prim in mesh["primitives"]:
            pos = read_accessor(gltf, bin_data, prim["attributes"]["POSITION"])
            norm = (
                read_accessor(gltf, bin_data, prim["attributes"]["NORMAL"])
                if "NORMAL" in prim["attributes"]
                else [(0.0, 1.0, 0.0)] * len(pos)
            )
            indices = (
                read_accessor(gltf, bin_data, prim["indices"])
                if "indices" in prim
                else list(range(len(pos)))
            )

            orig_inst_tris += (len(indices) // 3) * inst_counts.get(mi, 0)

            if steps is not None and len(indices) >= 900:
                pos, norm, indices = cluster_decimate_primitive(pos, indices, steps)

            if not indices:
                continue

            lod_inst_tris += (len(indices) // 3) * inst_counts.get(mi, 0)

            # Pack POSITION
            pos_bytes = bytearray()
            mins = [1e9, 1e9, 1e9]
            maxs = [-1e9, -1e9, -1e9]
            for x, y, z in pos:
                pos_bytes.extend(struct.pack("<fff", x, y, z))
                if x < mins[0]: mins[0] = x
                if y < mins[1]: mins[1] = y
                if z < mins[2]: mins[2] = z
                if x > maxs[0]: maxs[0] = x
                if y > maxs[1]: maxs[1] = y
                if z > maxs[2]: maxs[2] = z
            pos_bv = append_bytes(bytes(pos_bytes), 34962)
            pos_acc = len(new_accessors)
            new_accessors.append({
                "bufferView": pos_bv,
                "componentType": 5126,
                "count": len(pos),
                "type": "VEC3",
                "min": mins,
                "max": maxs,
            })

            # Pack NORMAL
            norm_bytes = bytearray()
            for nx, ny, nz in norm:
                norm_bytes.extend(struct.pack("<fff", nx, ny, nz))
            norm_bv = append_bytes(bytes(norm_bytes), 34962)
            norm_acc = len(new_accessors)
            new_accessors.append({
                "bufferView": norm_bv,
                "componentType": 5126,
                "count": len(norm),
                "type": "VEC3",
            })

            # Pack INDICES
            use_u32 = len(pos) > 65535
            idx_fmt = "<I" if use_u32 else "<H"
            idx_bytes = bytearray()
            for iv in indices:
                idx_bytes.extend(struct.pack(idx_fmt, iv))
            idx_bv = append_bytes(bytes(idx_bytes), 34963)
            idx_acc = len(new_accessors)
            new_accessors.append({
                "bufferView": idx_bv,
                "componentType": 5125 if use_u32 else 5123,
                "count": len(indices),
                "type": "SCALAR",
            })

            np = {
                "attributes": {"POSITION": pos_acc, "NORMAL": norm_acc},
                "indices": idx_acc,
                "mode": 4,
            }
            if "material" in prim:
                np["material"] = prim["material"]
            new_prims.append(np)

        new_meshes.append({"name": mname, "primitives": new_prims})

    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "web3d-museum-mobile-lod"},
        "scene": gltf.get("scene", 0),
        "scenes": gltf["scenes"],
        "nodes": gltf["nodes"],
        "materials": gltf["materials"],
        "meshes": new_meshes,
        "accessors": new_accessors,
        "bufferViews": new_buffer_views,
        "buffers": [{"byteLength": len(new_bin)}],
    }

    json_bytes = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    with open(OUT_PATH, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total_len))
        f.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
        f.write(json_bytes)
        f.write(struct.pack("<I4s", len(new_bin), b"BIN\x00"))
        f.write(new_bin)

    in_mb = os.path.getsize(IN_PATH) / (1024 * 1024)
    out_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(
        f"[crown-lod] Built mobile LOD -> public/models/phoenix-crown-mobile.glb "
        f"({out_mb:.2f} MB vs {in_mb:.2f} MB | instanced tris: {lod_inst_tris:,} vs {orig_inst_tris:,})"
    )


if __name__ == "__main__":
    main()
