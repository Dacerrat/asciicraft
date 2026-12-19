import { BRICKS_PER_CHUNK, CHUNK, CHUNK_BITS, CHUNK_VOLUME, COLUMN_CHUNKS, WORLD_HEIGHT, blockIndex, brickIndex } from "../core/layout.ts";

export interface ChunkStoreShared {
  radius: number; tableSide: number; capacity: number;
  view: SharedArrayBuffer; table: SharedArrayBuffer; blocks: SharedArrayBuffer; bricks: SharedArrayBuffer;
}

/**
 * The loaded part of the world, in memory shared by every thread.
 *
 * Chunks live in a fixed number of slots, so memory never grows while playing. A table says which
 * slot holds each chunk; it wraps around, so moving through the world never shifts data.
 *
 * Who may write, and when:
 * - the table, the view and visible chunks: only the main thread, only between two frames;
 * - a slot that is not in the table yet: only the generator thread it was given to.
 */
export class ChunkStore {
  readonly shared: ChunkStoreShared;
  /** Chunks visible in each direction around the centre. */
  readonly radius: number;
  readonly capacity: number;
  /** Slot + 1 for each chunk in the window; 0 means empty or not loaded. */
  readonly table: Uint16Array;
  /** Block ids, CHUNK_VOLUME per slot. */
  readonly blocks: Uint16Array;
  /** Number of non-empty blocks in each brick, BRICKS_PER_CHUNK per slot. */
  readonly bricks: Uint8Array;
  private readonly view: Int32Array;
  private readonly mask: number;
  private readonly side: number;

  /** `spare` slots are for chunks being generated that are not visible yet. */
  static create(radius: number, spare: number): ChunkStore {
    let tableSide = 1;
    while (tableSide < 2 * (radius + KEEP_MARGIN) + 1) tableSide *= 2;
    const capacity = (2 * (radius + KEEP_MARGIN) + 1) ** 2 * COLUMN_CHUNKS + spare;
    if (capacity >= 0xffff) throw new Error(`view radius too large: ${radius}`);
    return new ChunkStore({
      radius, tableSide, capacity,
      view: new SharedArrayBuffer(8),
      table: new SharedArrayBuffer(tableSide * tableSide * COLUMN_CHUNKS * 2),
      blocks: new SharedArrayBuffer(capacity * CHUNK_VOLUME * 2),
      bricks: new SharedArrayBuffer(capacity * BRICKS_PER_CHUNK),
    });
  }

  /** Opens a store created on another thread. */
  constructor(shared: ChunkStoreShared) {
    this.shared = shared;
    this.radius = shared.radius; this.capacity = shared.capacity;
    this.side = shared.tableSide; this.mask = shared.tableSide - 1;
    this.view = new Int32Array(shared.view);
    this.table = new Uint16Array(shared.table);
    this.blocks = new Uint16Array(shared.blocks);
    this.bricks = new Uint8Array(shared.bricks);
  }

  get centerX() { return this.view[0]; }
  get centerZ() { return this.view[1]; }
  setCenter(cx: number, cz: number) { this.view[0] = cx; this.view[1] = cz; }

  get bytes() {
    return this.shared.blocks.byteLength + this.shared.bricks.byteLength + this.shared.table.byteLength;
  }

  tableIndex(cx: number, cy: number, cz: number): number {
    return ((cz & this.mask) * this.side + (cx & this.mask)) * COLUMN_CHUNKS + cy;
  }

  /** Whether a chunk column is close enough to be kept in memory. */
  keeps(cx: number, cz: number): boolean {
    const r = this.radius + KEEP_MARGIN;
    return Math.abs(cx - this.centerX) <= r && Math.abs(cz - this.centerZ) <= r;
  }

  /** Slot that holds a chunk, or -1 if it is empty, not loaded or outside the world. */
  slotAt(cx: number, cy: number, cz: number): number {
    if (cy < 0 || cy >= COLUMN_CHUNKS || !this.keeps(cx, cz)) return -1;
    return this.table[this.tableIndex(cx, cy, cz)] - 1;
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    const slot = this.slotAt(x >> CHUNK_BITS, y >> CHUNK_BITS, z >> CHUNK_BITS);
    return slot < 0 ? 0 : this.blocks[slot * CHUNK_VOLUME + blockIndex(x, y, z)];
  }

  /** Changes one block inside a slot and keeps its brick count right. */
  writeBlock(slot: number, x: number, y: number, z: number, id: number) {
    const i = slot * CHUNK_VOLUME + blockIndex(x, y, z), before = this.blocks[i];
    if (before === id) return;
    this.blocks[i] = id;
    if (!before) this.bricks[slot * BRICKS_PER_CHUNK + brickIndex(x, y, z)]++;
    else if (!id) this.bricks[slot * BRICKS_PER_CHUNK + brickIndex(x, y, z)]--;
  }

  clearSlot(slot: number) {
    this.blocks.fill(0, slot * CHUNK_VOLUME, (slot + 1) * CHUNK_VOLUME);
    this.bricks.fill(0, slot * BRICKS_PER_CHUNK, (slot + 1) * BRICKS_PER_CHUNK);
  }
}

/** Columns this far past the view stay loaded, so walking back and forth over a border costs nothing. */
export const KEEP_MARGIN = 1;

export const chunkOf = (v: number) => Math.floor(v / CHUNK);
