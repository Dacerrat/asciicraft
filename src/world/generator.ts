import { blockId, type Content, type Structure } from "../content/content.ts";
import { BRICK, BRICKS_PER_CHUNK, CHUNK, CHUNK_VOLUME, COLUMN_CHUNKS, WORLD_HEIGHT, blockIndex, brickIndex } from "../core/layout.ts";
import { fractalNoise2, hash } from "../core/random.ts";
import type { ChunkStore } from "./chunkStore.ts";

/** At most one tree per square of this side. */
const TREE_GRID = 7;
const TREE_CHANCE = 0.55;
const DIRT_DEPTH = 3;

/**
 * Creates chunk columns. A column depends only on the seed and its position, never on which
 * columns exist already or on the order they are created.
 */
export class Generator {
  private readonly content: Content;
  private readonly seed: number;
  private readonly grass: number; private readonly dirt: number; private readonly stone: number;
  private readonly heights = new Int32Array(CHUNK * CHUNK);

  constructor(content: Content, seed: number) {
    this.content = content; this.seed = seed;
    this.grass = blockId(content, "grass"); this.dirt = blockId(content, "dirt"); this.stone = blockId(content, "stone");
  }

  /** Number of solid blocks at a position, not counting trees. */
  height(x: number, z: number): number {
    const hills = fractalNoise2(x / 90, z / 90, this.seed, 4) * 14;
    const wide = fractalNoise2(x / 400, z / 400, this.seed + 100, 2) * 16;
    return Math.max(1, Math.min(WORLD_HEIGHT - 16, Math.floor(36 + hills + wide)));
  }

  /** Fills one slot per chunk of the column, bottom first. Returns a bit per chunk that has blocks. */
  generate(store: ChunkStore, cx: number, cz: number, slots: readonly number[]): number {
    const { blocks, bricks } = store, { heights, grass, dirt, stone } = this;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    for (const s of slots) store.clearSlot(s);

    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const h = heights[z * CHUNK + x] = this.height(x0 + x, z0 + z);
      for (let y = 0; y < h; y++) {
        blocks[slots[(y / CHUNK) | 0] * CHUNK_VOLUME + blockIndex(x, y, z)] = y === h - 1 ? grass : y >= h - 1 - DIRT_DEPTH ? dirt : stone;
      }
      // Count a whole brick-high run at a time instead of block by block.
      for (let y = 0; y < h; y += BRICK) bricks[slots[(y / CHUNK) | 0] * BRICKS_PER_CHUNK + brickIndex(x, y, z)] += Math.min(BRICK, h - y);
    }
    this.plantTrees(store, x0, z0, slots);

    let used = 0;
    for (let cy = 0; cy < COLUMN_CHUNKS; cy++) {
      const b = slots[cy] * BRICKS_PER_CHUNK;
      for (let i = b; i < b + BRICKS_PER_CHUNK; i++) if (bricks[i]) { used |= 1 << cy; break; }
    }
    return used;
  }

  /** Looks at every tree that could reach this column, in a fixed order, and writes only its part. */
  private plantTrees(store: ChunkStore, x0: number, z0: number, slots: readonly number[]) {
    const reach = Math.max(...this.content.trees.map((t) => Math.max(t.size[0], t.size[2])));
    const from = (v: number) => Math.floor((v - reach) / TREE_GRID), to = (v: number) => Math.floor((v + CHUNK + reach) / TREE_GRID);
    for (let gz = from(z0); gz <= to(z0); gz++) for (let gx = from(x0); gx <= to(x0); gx++) {
      const rnd = (n: number) => hash(gx, n, gz, this.seed + 7);
      if (rnd(0) >= TREE_CHANCE) continue;
      const x = gx * TREE_GRID + Math.floor(rnd(1) * TREE_GRID), z = gz * TREE_GRID + Math.floor(rnd(2) * TREE_GRID);
      const tree = this.content.trees[Math.floor(rnd(3) * this.content.trees.length)];
      this.place(store, tree, x, this.height(x, z), z, x0, z0, slots);
    }
  }

  private place(store: ChunkStore, s: Structure, x: number, y: number, z: number, x0: number, z0: number, slots: readonly number[]) {
    const [w, h, d] = s.size, ox = x - s.anchor[0], oy = y - s.anchor[1], oz = z - s.anchor[2];
    for (let k = Math.max(0, z0 - oz); k < d && oz + k < z0 + CHUNK; k++)
      for (let i = Math.max(0, x0 - ox); i < w && ox + i < x0 + CHUNK; i++)
        for (let j = 0; j < h; j++) {
          const id = s.blocks[i + w * (k + d * j)], wy = oy + j;
          if (!id || wy < 0 || wy >= WORLD_HEIGHT) continue;
          const slot = slots[(wy / CHUNK) | 0];
          if (store.blocks[slot * CHUNK_VOLUME + blockIndex(ox + i, wy, oz + k)] === 0) store.writeBlock(slot, ox + i, wy, oz + k, id);
        }
  }
}
