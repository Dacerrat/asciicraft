import type { Content } from "../content/content.ts";
import { BRICK, BRICKS_PER_CHUNK, CHUNK, CHUNK_BITS, CHUNK_MASK, CHUNK_VOLUME, MICRO, MICRO_VOLUME, WORLD_HEIGHT, brickIndex } from "../core/layout.ts";
import type { ChunkStore } from "../world/chunkStore.ts";

/** How much of the flat face shows on detailed blocks, against the rounded direction. */
const FACE = 0.5;
/** At this distance micro-voxels are smaller than a character and only the rounded direction is left. */
const FACE_RANGE = 18;
const SMALLEST = 1e-12;

/**
 * Finds what a ray hits. This is the hottest code in the game: it runs for every character of every
 * frame, so it allocates nothing and leaves its answer in the public fields.
 *
 * It looks at the largest empty thing around the ray (chunk, then brick, then block) and jumps to
 * its far side in one step.
 */
export class Tracer {
  t = 0;
  nx = 0; ny = 0; nz = 0;
  material = 0;
  /** Block that was hit. */
  x = 0; y = 0; z = 0;

  private readonly store: ChunkStore;
  private readonly table: Uint16Array; private readonly blocks: Uint16Array; private readonly bricks: Uint8Array;
  private readonly materialOf: Uint8Array; private readonly detailOf: Uint16Array;
  private readonly voxels: Uint8Array; private readonly normals: Int8Array;

  constructor(store: ChunkStore, content: Content) {
    this.store = store;
    this.table = store.table; this.blocks = store.blocks; this.bricks = store.bricks;
    this.materialOf = content.material; this.detailOf = content.detail;
    this.voxels = content.voxels; this.normals = content.normals;
  }

  /** The direction must have length 1. Returns false if there is nothing between `minT` and `maxT`. */
  trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, minT = 0): boolean {
    const { store, table, blocks, bricks } = this;
    // A tiny slope instead of zero avoids dividing by zero and never moves the hit noticeably.
    if (dx < SMALLEST && dx > -SMALLEST) dx = SMALLEST;
    if (dy < SMALLEST && dy > -SMALLEST) dy = SMALLEST;
    if (dz < SMALLEST && dz > -SMALLEST) dz = SMALLEST;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;

    const minX = (store.centerX - store.radius) * CHUNK, maxX = (store.centerX + store.radius + 1) * CHUNK;
    const minZ = (store.centerZ - store.radius) * CHUNK, maxZ = (store.centerZ + store.radius + 1) * CHUNK;
    let t = minT, end = maxT, axis = 1;
    let a = ((dx > 0 ? minX : maxX) - ox) * ix, b = ((dx > 0 ? maxX : minX) - ox) * ix;
    if (a > t) { t = a; axis = 0; } if (b < end) end = b;
    a = ((dy > 0 ? 0 : WORLD_HEIGHT) - oy) * iy; b = ((dy > 0 ? WORLD_HEIGHT : 0) - oy) * iy;
    if (a > t) { t = a; axis = 1; } if (b < end) end = b;
    a = ((dz > 0 ? minZ : maxZ) - oz) * iz; b = ((dz > 0 ? maxZ : minZ) - oz) * iz;
    if (a > t) { t = a; axis = 2; } if (b < end) end = b;
    if (t >= end) return false;

    let x = clamp(Math.floor(ox + dx * t), minX, maxX - 1);
    let y = clamp(Math.floor(oy + dy * t), 0, WORLD_HEIGHT - 1);
    let z = clamp(Math.floor(oz + dz * t), minZ, maxZ - 1);

    while (t < end) {
      let size = CHUNK;
      const slot = table[store.tableIndex(x >> CHUNK_BITS, y >> CHUNK_BITS, z >> CHUNK_BITS)] - 1;
      if (slot >= 0) {
        size = BRICK;
        if (bricks[slot * BRICKS_PER_CHUNK + brickIndex(x, y, z)] !== 0) {
          size = 1;
          const id = blocks[slot * CHUNK_VOLUME + (((y & CHUNK_MASK) << (2 * CHUNK_BITS)) | ((z & CHUNK_MASK) << CHUNK_BITS) | (x & CHUNK_MASK))];
          if (id !== 0) {
            const detail = this.detailOf[id];
            if (detail === 0) {
              this.t = t; this.material = this.materialOf[id];
              this.nx = axis === 0 ? (dx > 0 ? -1 : 1) : 0;
              this.ny = axis === 1 ? (dy > 0 ? -1 : 1) : 0;
              this.nz = axis === 2 ? (dz > 0 ? -1 : 1) : 0;
              this.x = x; this.y = y; this.z = z;
              return true;
            }
            if (this.traceDetail(detail - 1, ox - x, oy - y, oz - z, dx, dy, dz, ix, iy, iz, t, axis, end)) {
              this.x = x; this.y = y; this.z = z;
              return true;
            }
          }
        }
      }
      // Jump to the far side of the empty cell.
      const lowX = x & -size, lowY = y & -size, lowZ = z & -size;
      const sideX = dx > 0 ? lowX + size : lowX, sideY = dy > 0 ? lowY + size : lowY, sideZ = dz > 0 ? lowZ + size : lowZ;
      const tx = (sideX - ox) * ix, ty = (sideY - oy) * iy, tz = (sideZ - oz) * iz;
      if (tx <= ty && tx <= tz) {
        t = tx; axis = 0; x = dx > 0 ? sideX : sideX - 1;
        if (size > 1) { y = clamp(Math.floor(oy + dy * t), lowY, lowY + size - 1); z = clamp(Math.floor(oz + dz * t), lowZ, lowZ + size - 1); }
      } else if (ty <= tz) {
        t = ty; axis = 1; y = dy > 0 ? sideY : sideY - 1;
        if (y < 0 || y >= WORLD_HEIGHT) return false;
        if (size > 1) { x = clamp(Math.floor(ox + dx * t), lowX, lowX + size - 1); z = clamp(Math.floor(oz + dz * t), lowZ, lowZ + size - 1); }
      } else {
        t = tz; axis = 2; z = dz > 0 ? sideZ : sideZ - 1;
        if (size > 1) { x = clamp(Math.floor(ox + dx * t), lowX, lowX + size - 1); y = clamp(Math.floor(oy + dy * t), lowY, lowY + size - 1); }
      }
    }
    return false;
  }

  /** Walks the micro-voxels of one block. The origin is relative to the block's corner. */
  private traceDetail(
    detail: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
    ix: number, iy: number, iz: number, t: number, axis: number, end: number,
  ): boolean {
    const { voxels } = this, base = detail * MICRO_VOLUME;
    let x = clamp(Math.floor((ox + dx * t) * MICRO), 0, MICRO - 1);
    let y = clamp(Math.floor((oy + dy * t) * MICRO), 0, MICRO - 1);
    let z = clamp(Math.floor((oz + dz * t) * MICRO), 0, MICRO - 1);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const addX = Math.abs(ix) / MICRO, addY = Math.abs(iy) / MICRO, addZ = Math.abs(iz) / MICRO;
    let tx = ((x + (dx > 0 ? 1 : 0)) / MICRO - ox) * ix;
    let ty = ((y + (dy > 0 ? 1 : 0)) / MICRO - oy) * iy;
    let tz = ((z + (dz > 0 ? 1 : 0)) / MICRO - oz) * iz;
    while (t < end) {
      const i = base + (y * MICRO + z) * MICRO + x, material = voxels[i];
      if (material !== 0) {
        const n = this.normals, rounded = n[i * 4] !== 0 || n[i * 4 + 1] !== 0 || n[i * 4 + 2] !== 0;
        const face = !rounded ? 1 : t < FACE_RANGE ? FACE * (1 - t / FACE_RANGE) : 0;
        const nx = n[i * 4] / 127 + (axis === 0 ? -stepX * face : 0);
        const ny = n[i * 4 + 1] / 127 + (axis === 1 ? -stepY * face : 0);
        const nz = n[i * 4 + 2] / 127 + (axis === 2 ? -stepZ * face : 0);
        const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + SMALLEST);
        this.t = t; this.material = material;
        this.nx = nx * l; this.ny = ny * l; this.nz = nz * l;
        return true;
      }
      if (tx <= ty && tx <= tz) { t = tx; tx += addX; x += stepX; axis = 0; if (x < 0 || x >= MICRO) return false; }
      else if (ty <= tz) { t = ty; ty += addY; y += stepY; axis = 1; if (y < 0 || y >= MICRO) return false; }
      else { t = tz; tz += addZ; z += stepZ; axis = 2; if (z < 0 || z >= MICRO) return false; }
    }
    return false;
  }
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
