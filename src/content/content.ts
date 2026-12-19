import { MICRO, MICRO_VOLUME } from "../core/layout.ts";
import { materialId, type MaterialName } from "./materials.ts";
import { growTree, type DetailedShape } from "./tree.ts";

/** A group of blocks placed together, such as a tree. 0 means "leave what was there". */
export interface Structure {
  size: [number, number, number];
  anchor: [number, number, number];
  /** Block ids, x first, then z, then y. */
  blocks: Uint16Array;
}

/**
 * Everything the threads need to know about blocks. Built once on the main thread; the typed
 * arrays live in shared memory, so sending this to a thread does not copy them.
 */
export interface Content {
  /** Stable names by block id. Saved worlds must refer to names, never to ids. */
  names: string[];
  /** Material of each block. For detailed blocks, the most common one. */
  material: Uint8Array;
  /** 0 for a full cube, otherwise the position of its detail + 1. */
  detail: Uint16Array;
  /** Material of every micro-voxel of every detailed block. */
  voxels: Uint8Array;
  /** Rounded surface direction of every micro-voxel: x, y, z and one unused byte. */
  normals: Int8Array;
  trees: Structure[];
}

const CUBES: MaterialName[] = ["grass", "dirt", "stone", "wood", "leaves"];
export const TREE_VARIANTS = 4;

export function buildContent(): Content {
  const names = ["air"], material = [0], detail = [0];
  const details: { voxels: Uint8Array; normals: Int8Array }[] = [];

  for (const name of CUBES) { names.push(name); material.push(materialId(name)); detail.push(0); }

  const addStructure = (name: string, shape: DetailedShape): Structure => {
    const [w, h, d] = shape.size, blocks = new Uint16Array(shared(w * h * d * 2));
    const normals = roundedNormals(shape);
    for (let y = 0, cell = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++, cell++) {
      const part = cutBlock(shape, normals, x, y, z);
      if (!part) continue;
      details.push(part);
      blocks[cell] = names.length;
      names.push(`${name}:${x},${y},${z}`);
      material.push(mostCommon(part.voxels));
      detail.push(details.length);
    }
    return { size: shape.size, anchor: shape.anchor, blocks };
  };
  const trees = Array.from({ length: TREE_VARIANTS }, (_, i) => addStructure(`tree${i}`, growTree(i)));

  if (names.length > 0xffff) throw new Error(`too many blocks: ${names.length}`);
  const out: Content = {
    names, trees,
    material: new Uint8Array(shared(material.length)),
    detail: new Uint16Array(shared(detail.length * 2)),
    voxels: new Uint8Array(shared(details.length * MICRO_VOLUME)),
    normals: new Int8Array(shared(details.length * MICRO_VOLUME * 4)),
  };
  out.material.set(material); out.detail.set(detail);
  details.forEach((p, i) => { out.voxels.set(p.voxels, i * MICRO_VOLUME); out.normals.set(p.normals, i * MICRO_VOLUME * 4); });
  return out;
}

export function blockId(content: Content, name: string): number {
  const id = content.names.indexOf(name);
  if (id < 0) throw new Error(`unknown block: ${name}`);
  return id;
}

const shared = (bytes: number) => new SharedArrayBuffer(bytes);

function cutBlock(shape: DetailedShape, normals: Int8Array, bx: number, by: number, bz: number) {
  const w = shape.size[0] * MICRO, d = shape.size[2] * MICRO;
  const voxels = new Uint8Array(MICRO_VOLUME), out = new Int8Array(MICRO_VOLUME * 4);
  let used = false;
  for (let y = 0, i = 0; y < MICRO; y++) for (let z = 0; z < MICRO; z++) for (let x = 0; x < MICRO; x++, i++) {
    const src = bx * MICRO + x + w * (bz * MICRO + z + d * (by * MICRO + y));
    voxels[i] = shape.voxels[src];
    if (voxels[i]) { used = true; for (let k = 0; k < 3; k++) out[i * 4 + k] = normals[src * 3 + k]; }
  }
  return used ? { voxels, normals: out } : null;
}

/** Points each voxel away from the filled space around it, so small voxels get smooth light. */
function roundedNormals(shape: DetailedShape): Int8Array {
  const [w, h, d] = shape.size.map((s) => s * MICRO), v = shape.voxels, out = new Int8Array(v.length * 3), R = 2;
  for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++, i++) {
    if (!v[i]) continue;
    // Buried voxels only show when a neighbour block is removed; their flat face is enough then.
    if (x && y && z && x < w - 1 && y < h - 1 && z < d - 1 && v[i - 1] && v[i + 1] && v[i - w] && v[i + w] && v[i - w * d] && v[i + w * d]) continue;
    let gx = 0, gy = 0, gz = 0;
    for (let b = Math.max(-R, -y); b <= R && y + b < h; b++)
      for (let c = Math.max(-R, -z); c <= R && z + c < d; c++)
        for (let a = Math.max(-R, -x); a <= R && x + a < w; a++)
          if (v[i + a + w * (c + d * b)]) { gx -= a; gy -= b; gz -= c; }
    const l = Math.hypot(gx, gy, gz);
    if (l) { out[i * 3] = (gx / l) * 127; out[i * 3 + 1] = (gy / l) * 127; out[i * 3 + 2] = (gz / l) * 127; }
  }
  return out;
}

function mostCommon(values: Uint8Array): number {
  const count = new Uint32Array(256);
  for (const v of values) if (v) count[v]++;
  return count.indexOf(Math.max(...count));
}
