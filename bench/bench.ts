import { availableParallelism } from "node:os";
import { CHUNK } from "../src/core/layout.ts";
import { RenderPool } from "../src/render/renderPool.ts";
import { Generator } from "../src/world/generator.ts";
import { content, emptySlots, frameOf, loadedWorld, spawnNodeThread, viewAt } from "../test/support.ts";

const RADIUS = 6, COLS = 240, ROWS = 80, FRAMES = 60;
const sorted = (v: number[]) => v.sort((a, b) => a - b), at = (v: number[], q: number) => v[Math.floor((v.length - 1) * q)].toFixed(1);

const { world, generator } = loadedWorld(RADIUS), ground = generator.height(0, 0);
console.log(`World: ${world.loadedColumns} columns, ${(world.store.bytes / 2 ** 20).toFixed(0)} MB, view ${RADIUS * CHUNK} m`);

const g = new Generator(content, 9), times: number[] = [];
for (let i = 0; i < 150; i++) { const t = performance.now(); g.generate(world.store, 1000 + i, 0, emptySlots().map((s) => world.store.capacity - 1 - s)); times.push(performance.now() - t); }
sorted(times); console.log(`Terrain: ${at(times, 0.5)} ms per column (95%: ${at(times, 0.95)})`);

const views = { forest: [2, 0], "just above": [12, -0.1], "from high": [50, -0.5] } as const;
console.log(`Image ${COLS}x${ROWS}, ms: middle value (95%)`);
for (const smooth of [false, true]) for (const threads of [1, 3, 8].filter((n) => n < availableParallelism())) {
  const frame = frameOf(COLS, ROWS), pool = new RenderPool(frame, world.store.shared, content, threads, spawnNodeThread), line: string[] = [];
  frame.smooth = smooth;
  for (const [name, [up, pitch]] of Object.entries(views)) {
    const ms: number[] = [];
    for (let i = 0; i < FRAMES + 20; i++) {
      const t = performance.now();
      await pool.render(viewAt(0.5, ground + up, 0.5, i * 0.1, pitch, COLS, RADIUS));
      if (i >= 20) ms.push(performance.now() - t);
    }
    sorted(ms); line.push(`${name} ${at(ms, 0.5)} (${at(ms, 0.95)})`);
  }
  console.log(`  ${threads} threads, smooth ${smooth ? "on " : "off"}: ${line.join("   ")}`);
  pool.stop();
}
