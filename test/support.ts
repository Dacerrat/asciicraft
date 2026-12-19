import { Worker } from "node:worker_threads";
import { buildContent } from "../src/content/content.ts";
import { COLUMN_CHUNKS } from "../src/core/layout.ts";
import { DAYLIGHT, Frame, cellSize, type View } from "../src/render/frame.ts";
import type { SpawnRenderThread } from "../src/render/renderPool.ts";
import { Generator } from "../src/world/generator.ts";
import { World, type ColumnJob } from "../src/world/world.ts";

export const content = buildContent();
export const SEED = 5;

/** A world whose columns are made at once, on this thread. */
export function loadedWorld(radius: number, x = 0, z = 0, seed = SEED) {
  const jobs: ColumnJob[] = [], generator = new Generator(content, seed);
  const world = new World(radius, 4, (j) => jobs.push(j));
  const settle = (px: number, pz: number) => {
    world.update(px, pz);
    while (world.pendingColumns) {
      for (const j of jobs.splice(0)) world.receive({ ...j, used: generator.generate(world.store, j.cx, j.cz, j.slots) });
      world.update(px, pz);
    }
  };
  settle(x, z);
  return { world, generator, jobs, settle };
}

export const viewAt = (x: number, y: number, z: number, yaw: number, pitch: number, cols: number, radius: number): View =>
  ({ x, y, z, yaw, pitch, ...DAYLIGHT, cell: cellSize(cols, 80), fogEnd: radius * 32 });

/** Characters need some shape for the paint pass; any pattern will do. */
export function frameOf(cols: number, rows: number) {
  const f = Frame.create(); f.setSize(cols, rows);
  for (let i = 0; i < f.glyphs.length; i++) f.glyphs[i] = (i * 5) % 8;
  return f;
}

export const spawnNodeThread: SpawnRenderThread = (init, onFinished) => {
  const w = new Worker(new URL("./renderThread.ts", import.meta.url), { workerData: init });
  w.on("message", onFinished);
  w.on("error", (e) => { throw e; });
};

export const emptySlots = (n = COLUMN_CHUNKS) => Array.from({ length: n }, (_, i) => i);
