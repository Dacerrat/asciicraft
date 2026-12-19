import { CHUNK, CHUNK_BITS, COLUMN_CHUNKS, WORLD_HEIGHT } from "../core/layout.ts";
import { ChunkStore, chunkOf } from "./chunkStore.ts";

/** A request to fill one column. `slots` belong to the generator until it answers. */
export interface ColumnJob { cx: number; cz: number; slots: number[] }
export interface ColumnResult extends ColumnJob { used: number }

/** Sends a job to a generator thread. Answers go to `World.receive`. */
export type SendJob = (job: ColumnJob) => void;

interface Column { cx: number; cz: number; ready: boolean }

/**
 * Keeps the area around the player loaded and is the only way to change blocks.
 * Lives on the main thread. `update` must run between two frames, never during one.
 */
export class World {
  readonly store: ChunkStore;
  private readonly send: SendJob;
  private readonly maxJobs: number;
  private readonly free: number[] = [];
  private readonly columns = new Map<string, Column>();
  private readonly answers: ColumnResult[] = [];
  /** Player changes by column, then by position. They survive unloading. */
  private readonly edits = new Map<string, Map<number, number>>();
  private wanted: { cx: number; cz: number }[] = [];
  private jobs = 0;
  private started = false;

  constructor(radius: number, maxJobs: number, send: SendJob) {
    this.store = ChunkStore.create(radius, maxJobs * COLUMN_CHUNKS);
    this.send = send; this.maxJobs = maxJobs;
    for (let i = this.store.capacity - 1; i >= 0; i--) this.free.push(i);
  }

  get loadedColumns() { let n = 0; for (const c of this.columns.values()) if (c.ready) n++; return n; }
  get pendingColumns() { return this.wanted.length + this.jobs; }
  get freeSlots() { return this.free.length; }
  isLoaded(x: number, z: number) { return this.columns.get(key(chunkOf(x), chunkOf(z)))?.ready ?? false; }

  /** A generator finished. The result waits here until the next `update`. */
  receive(result: ColumnResult) { this.answers.push(result); }

  /** Moves the loaded area to the player, shows finished columns and asks for missing ones. */
  update(x: number, z: number) {
    const cx = chunkOf(x), cz = chunkOf(z);
    if (!this.started || cx !== this.store.centerX || cz !== this.store.centerZ) {
      this.started = true;
      this.store.setCenter(cx, cz);
      for (const [k, c] of this.columns) if (!this.store.keeps(c.cx, c.cz)) this.unload(k, c);
      this.wanted = this.missingColumns(cx, cz);
    }
    for (const a of this.answers.splice(0)) this.show(a);
    while (this.jobs < this.maxJobs && this.wanted.length) {
      const c = this.wanted.pop()!;
      this.columns.set(key(c.cx, c.cz), { ...c, ready: false });
      this.jobs++;
      this.send({ ...c, slots: this.free.splice(-COLUMN_CHUNKS) });
    }
  }

  /** Changes a block now if its column is loaded, and remembers it either way. */
  setBlock(x: number, y: number, z: number, id: number) {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    const cx = x >> CHUNK_BITS, cz = z >> CHUNK_BITS, k = key(cx, cz);
    let column = this.edits.get(k);
    if (!column) this.edits.set(k, (column = new Map()));
    column.set(editIndex(x, y, z), id);
    if (this.columns.get(k)?.ready) this.apply(x, y, z, id);
  }

  private apply(x: number, y: number, z: number, id: number) {
    const i = this.store.tableIndex(x >> CHUNK_BITS, y >> CHUNK_BITS, z >> CHUNK_BITS);
    if (!this.store.table[i]) {
      if (!id) return;
      const slot = this.free.pop()!;
      this.store.clearSlot(slot);
      this.store.table[i] = slot + 1;
    }
    this.store.writeBlock(this.store.table[i] - 1, x, y, z, id);
  }

  private show(a: ColumnResult) {
    this.jobs--;
    const k = key(a.cx, a.cz), column = this.columns.get(k);
    // The player may have left, or left and come back, while the column was being made.
    if (!column || column.ready || !this.store.keeps(a.cx, a.cz)) {
      this.free.push(...a.slots);
      if (column && !column.ready) this.columns.delete(k);
      return;
    }
    column.ready = true;
    a.slots.forEach((slot, cy) => {
      if (a.used & (1 << cy)) this.store.table[this.store.tableIndex(a.cx, cy, a.cz)] = slot + 1;
      else this.free.push(slot);
    });
    for (const [i, id] of this.edits.get(k) ?? []) {
      this.apply(a.cx * CHUNK + (i % CHUNK), (i / (CHUNK * CHUNK)) | 0, a.cz * CHUNK + (((i / CHUNK) | 0) % CHUNK), id);
    }
  }

  private unload(k: string, c: Column) {
    // While it is being made, its slots belong to the generator: `show` gives them back.
    if (!c.ready) return;
    for (let cy = 0; cy < COLUMN_CHUNKS; cy++) {
      const i = this.store.tableIndex(c.cx, cy, c.cz);
      if (this.store.table[i]) { this.free.push(this.store.table[i] - 1); this.store.table[i] = 0; }
    }
    this.columns.delete(k);
  }

  /** Nearest last, so the next one is a cheap `pop`. */
  private missingColumns(cx: number, cz: number) {
    const r = this.store.radius, list: { cx: number; cz: number; d: number }[] = [];
    for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
      if (!this.columns.has(key(x, z))) list.push({ cx: x, cz: z, d: (x - cx) ** 2 + (z - cz) ** 2 });
    }
    return list.sort((a, b) => b.d - a.d).map(({ cx, cz }) => ({ cx, cz }));
  }
}

const key = (cx: number, cz: number) => `${cx},${cz}`;
const editIndex = (x: number, y: number, z: number) => (y * CHUNK + (z & (CHUNK - 1))) * CHUNK + (x & (CHUNK - 1));

