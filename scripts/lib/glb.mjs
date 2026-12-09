/**
 * Spec-compliant glTF 2.0 Binary (.glb) builder & normalizer.
 * Supports PBR metallic-roughness, embedded PNG textures, normal maps,
 * KHR_materials_clearcoat, and root-transform normalization of existing GLBs.
 */
import fs from 'node:fs';
import * as THREE from 'three';

function pad4(buf, padByte = 0x00) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  const pad = Buffer.alloc(4 - rem, padByte);
  return Buffer.concat([buf, pad]);
}

function computeMinMax(arr, stride) {
  const min = new Array(stride).fill(Infinity);
  const max = new Array(stride).fill(-Infinity);
  for (let i = 0; i < arr.length; i += stride) {
    for (let k = 0; k < stride; k++) {
      const v = arr[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max };
}

/**
 * Normalize an array of { geometry: THREE.BufferGeometry, materialIndex: number }
 * so the combined model sits centered at X=0, Z=0 and bottom Y=0, scaled to targetHeight.
 */
export function normalizeParts(parts, targetHeight) {
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) {
      box.union(part.geometry.boundingBox);
    }
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 1e-6 ? targetHeight / size.y : 1;
  const mat = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

  for (const part of parts) {
    part.geometry.applyMatrix4(mat);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
}

/**
 * Serialize meshes, materials, and embedded PNG buffers into a glTF 2.0 .glb Buffer.
 * @param {object} spec
 * @param {string} spec.name
 * @param {Array<{name: string, geometry: THREE.BufferGeometry, materialIndex: number}>} spec.parts
 * @param {Array<object>} spec.materials - glTF material definitions (texture indices refer to spec.textures)
 * @param {Array<{name: string, pngBuffer: Buffer}>} [spec.textures]
 */
export function buildGLB({ name, parts, materials, textures = [] }) {
  const binChunks = [];
  let binOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const images = [];
  const gltfTextures = [];
  const samplers = [];

  function appendBytes(buf, target) {
    // Align to 4-byte boundary
    const alignedOffset = Math.ceil(binOffset / 4) * 4;
    if (alignedOffset > binOffset) {
      binChunks.push(Buffer.alloc(alignedOffset - binOffset, 0));
      binOffset = alignedOffset;
    }
    const bvIndex = bufferViews.length;
    const bv = {
      buffer: 0,
      byteOffset: binOffset,
      byteLength: buf.length,
    };
    if (target) bv.target = target;
    bufferViews.push(bv);
    binChunks.push(buf);
    binOffset += buf.length;
    return bvIndex;
  }

  if (textures.length > 0) {
    samplers.push({
      magFilter: 9729, // LINEAR
      minFilter: 9987, // LINEAR_MIPMAP_LINEAR
      wrapS: 10497, // REPEAT
      wrapT: 10497, // REPEAT
    });
    for (const tex of textures) {
      const dataBuf = tex.buffer || tex.pngBuffer;
      const mimeType = tex.mimeType || 'image/png';
      const bvIdx = appendBytes(dataBuf);
      const imgIdx = images.length;
      images.push({
        name: tex.name,
        mimeType,
        bufferView: bvIdx,
      });
      gltfTextures.push({
        sampler: 0,
        source: imgIdx,
      });
    }
  }

  const meshes = [];
  const nodes = [];
  const childIndices = [];

  for (const part of parts) {
    const geom = part.geometry;
    if (!geom.attributes.normal) geom.computeVertexNormals();

    const posAttr = geom.attributes.position;
    const normAttr = geom.attributes.normal;
    const uvAttr = geom.attributes.uv;
    const indexAttr = geom.index;

    const posData = new Float32Array(posAttr.array);
    const normData = new Float32Array(normAttr.array);
    const { min: posMin, max: posMax } = computeMinMax(posData, 3);

    const posBV = appendBytes(Buffer.from(posData.buffer, posData.byteOffset, posData.byteLength), 34962);
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posBV,
      componentType: 5126, // FLOAT
      count: posAttr.count,
      type: 'VEC3',
      min: posMin,
      max: posMax,
    });

    const normBV = appendBytes(Buffer.from(normData.buffer, normData.byteOffset, normData.byteLength), 34962);
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBV,
      componentType: 5126,
      count: normAttr.count,
      type: 'VEC3',
    });

    const attributes = {
      POSITION: posAcc,
      NORMAL: normAcc,
    };

    if (uvAttr) {
      const uvData = new Float32Array(uvAttr.array);
      const uvBV = appendBytes(Buffer.from(uvData.buffer, uvData.byteOffset, uvData.byteLength), 34962);
      const uvAcc = accessors.length;
      accessors.push({
        bufferView: uvBV,
        componentType: 5126,
        count: uvAttr.count,
        type: 'VEC2',
      });
      attributes.TEXCOORD_0 = uvAcc;
    }

    const primitive = {
      attributes,
      material: part.materialIndex,
      mode: 4, // TRIANGLES
    };

    if (indexAttr) {
      const useUint32 = posAttr.count > 65535;
      const idxData = useUint32
        ? new Uint32Array(indexAttr.array)
        : new Uint16Array(indexAttr.array);
      const idxBV = appendBytes(Buffer.from(idxData.buffer, idxData.byteOffset, idxData.byteLength), 34963);
      const idxAcc = accessors.length;
      accessors.push({
        bufferView: idxBV,
        componentType: useUint32 ? 5125 : 5123,
        count: indexAttr.count,
        type: 'SCALAR',
      });
      primitive.indices = idxAcc;
    }

    const meshIndex = meshes.length;
    meshes.push({
      name: part.name,
      primitives: [primitive],
    });

    const nodeIndex = nodes.length;
    nodes.push({
      name: part.name,
      mesh: meshIndex,
    });
    childIndices.push(nodeIndex);
  }

  const rootIndex = nodes.length;
  nodes.push({
    name,
    children: childIndices,
  });

  const usesClearcoat = materials.some(
    (m) => m.extensions && m.extensions.KHR_materials_clearcoat
  );

  const binBody = pad4(Buffer.concat(binChunks), 0x00);

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'web3d-museum-asset-pipeline',
    },
    scene: 0,
    scenes: [{ name, nodes: [rootIndex] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBody.length }],
  };

  if (usesClearcoat) {
    gltf.extensionsUsed = ['KHR_materials_clearcoat'];
  }
  if (images.length > 0) {
    gltf.images = images;
    gltf.textures = gltfTextures;
    gltf.samplers = samplers;
  }

  const jsonBody = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const totalLength = 12 + 8 + jsonBody.length + 8 + binBody.length;

  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBody.length, 0);
  jsonHeader.write('JSON', 4, 'ascii');

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBody.length, 0);
  binHeader.write('BIN\0', 4, 'ascii');

  return Buffer.concat([header, jsonHeader, jsonBody, binHeader, binBody]);
}

/**
 * Normalize an existing GLB file in place by wrapping its root scene nodes under a
 * single normalization transform node so bottom-center sits exactly at (0, 0, 0)
 * and total height equals targetHeight (meters), keeping instanced geometry intact!
 */
export function normalizeExistingGLB(inputPath, outputPath, targetHeight) {
  const buf = fs.readFileSync(inputPath);
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'glTF') throw new Error(`Not a valid GLB: ${inputPath}`);

  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonStart = 20;
  const gltf = JSON.parse(buf.toString('utf8', jsonStart, jsonStart + jsonChunkLen));
  const binChunkOffset = jsonStart + jsonChunkLen;
  const binChunkLen = buf.readUInt32LE(binChunkOffset);
  const binData = buf.subarray(binChunkOffset + 8, binChunkOffset + 8 + binChunkLen);

  // Compute exact world-space bounding box of all referenced nodes
  const worldBox = new THREE.Box3();
  const tempMat = new THREE.Matrix4();
  const tempPos = new THREE.Vector3();

  function getLocalMatrix(node) {
    const m = new THREE.Matrix4();
    if (node.matrix) {
      m.fromArray(node.matrix);
    } else {
      const t = node.translation ? new THREE.Vector3(...node.translation) : new THREE.Vector3();
      const q = node.rotation ? new THREE.Quaternion(...node.rotation) : new THREE.Quaternion();
      const s = node.scale ? new THREE.Vector3(...node.scale) : new THREE.Vector3(1, 1, 1);
      m.compose(t, q, s);
    }
    return m;
  }

  function visit(nodeIndex, parentMat) {
    const node = gltf.nodes[nodeIndex];
    const local = getLocalMatrix(node);
    const world = new THREE.Matrix4().multiplyMatrices(parentMat, local);

    if (typeof node.mesh === 'number') {
      const mesh = gltf.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        const acc = gltf.accessors[prim.attributes.POSITION];
        if (acc.min && acc.max) {
          // Transform all 8 corners of local AABB
          for (let ix = 0; ix < 2; ix++) {
            for (let iy = 0; iy < 2; iy++) {
              for (let iz = 0; iz < 2; iz++) {
                tempPos.set(
                  ix ? acc.max[0] : acc.min[0],
                  iy ? acc.max[1] : acc.min[1],
                  iz ? acc.max[2] : acc.min[2]
                );
                tempPos.applyMatrix4(world);
                worldBox.expandByPoint(tempPos);
              }
            }
          }
        }
      }
    }

    if (node.children) {
      for (const childIdx of node.children) {
        visit(childIdx, world);
      }
    }
  }

  const scene = gltf.scenes[gltf.scene ?? 0];
  tempMat.identity();
  for (const rootIdx of scene.nodes) {
    visit(rootIdx, tempMat);
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  worldBox.getSize(size);
  worldBox.getCenter(center);

  const scale = size.y > 1e-6 ? targetHeight / size.y : 1;
  const tx = -center.x * scale;
  const ty = -worldBox.min.y * scale;
  const tz = -center.z * scale;

  const wrapperIdx = gltf.nodes.length;
  gltf.nodes.push({
    name: 'NormalizedRoot',
    children: [...scene.nodes],
    translation: [tx, ty, tz],
    scale: [scale, scale, scale],
  });
  scene.nodes = [wrapperIdx];

  const jsonBody = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const binBody = pad4(Buffer.from(binData), 0x00);
  const totalLength = 12 + 8 + jsonBody.length + 8 + binBody.length;

  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBody.length, 0);
  jsonHeader.write('JSON', 4, 'ascii');

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBody.length, 0);
  binHeader.write('BIN\0', 4, 'ascii');

  const outBuf = Buffer.concat([header, jsonHeader, jsonBody, binHeader, binBody]);
  fs.writeFileSync(outputPath, outBuf);

  return {
    originalSize: [size.x, size.y, size.z],
    normalizedHeight: targetHeight,
    scale,
    bytes: outBuf.length,
  };
}
