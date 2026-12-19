import assert from "node:assert/strict";
import { test } from "node:test";
import { blockId } from "../src/content/content.ts";
import { BRICKS_PER_CHUNK, CHUNK_VOLUME, COLUMN_CHUNKS, blockIndex, brickIndex } from "../src/core/layout.ts";
import { hash } from "../src/core/random.ts";
import { ChunkStore } from "../src/world/chunkStore.ts";
import { World } from "../src/world/world.ts";
import { content, emptySlots, loadedWorld, SEED } from "./support.ts";
import { Generator } from "../src/world/generator.ts";

const stone = blockId(content, "stone");

/** Every brick must count exactly the blocks it contains, or rays would skip solid things. */
function checkBricks(store: ChunkStore, slot: number) {
  const count = new Uint8Array(BRICKS_PER_CHUNK);
  for (let y = 0; y < 32; y++) for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++)
    if (store.blocks[slot * CHUNK_VOLUME + blockIndex(x, y, z)]) count[brickIndex(x, y, z)]++;
  assert.deepEqual(store.bricks.slice(slot * BRICKS_PER_CHUNK, (slot + 1) * BRICKS_PER_CHUNK), count);
}

test("a column is the same whoever makes it, in any order, and in reused memory", () => {
  const slots = emptySlots(), take = (g: Generator, dirty: boolean, before: [number, number][]) => {
    const store = ChunkStore.create(2, 0);
    if (dirty) { store.blocks.fill(9); store.bricks.fill(9); }
    for (const [x, z] of before) g.generate(store, x, z, slots);
    const used = g.generate(store, -3, 8, slots);
    for (const s of slots) checkBricks(store, s);
    return { used, blocks: store.blocks.slice(0, COLUMN_CHUNKS * CHUNK_VOLUME) };
  };
  const a = take(new Generator(content, SEED), false, []), b = take(new Generator(content, SEED), true, [[-3, 7], [100, 100], [-4, 8]]);
  assert.equal(a.used, b.used); assert.deepEqual(a.blocks, b.blocks);
  assert.notDeepEqual(a.blocks, take(new Generator(content, SEED + 1), false, []).blocks);
});

test("trees are complete across column borders", () => {
  const { world, generator } = loadedWorld(3);
  const treeBlocks = new Set(content.trees.flatMap((t) => [...t.blocks].filter(Boolean)));
  let whole = 0, crossing = 0;
  const [tree] = content.trees, [w, h, d] = tree.size;
  for (let z = -60; z < 60; z++) for (let x = -60; x < 60; x++) {
    const y = generator.height(x, z), root = tree.blocks[tree.anchor[0] + w * tree.anchor[2]];
    if (world.store.getBlock(x, y, z) !== root) continue;
    for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) for (let i = 0; i < w; i++) {
      const id = tree.blocks[i + w * (k + d * j)];
      if (!id) continue;
      const got = world.store.getBlock(x - tree.anchor[0] + i, y + j, z - tree.anchor[2] + k);
      // Another tree or a hill may already fill the place, but it can never be a hole.
      assert.ok(got === id || treeBlocks.has(got) || (got > 0 && got <= stone), `hole at ${i},${j},${k}`);
    }
    whole++;
    if ((x - 3) >> 5 !== (x + 3) >> 5 || (z - 3) >> 5 !== (z + 3) >> 5) crossing++;
  }
  assert.ok(whole > 5 && crossing > 1, `${whole} trees, ${crossing} crossing`);
});

test("travelling far loads what is near, never leaks memory and gives the same world on return", () => {
  const { world, settle, generator } = loadedWorld(2);
  const free = world.freeSlots, total = world.store.capacity;
  const sample = () => Array.from({ length: 400 }, (_, i) => world.store.getBlock(Math.floor(hash(i, 1, 0) * 100) - 50, Math.floor(hash(i, 2, 0) * 60), Math.floor(hash(i, 3, 0) * 100) - 50));
  const before = sample();
  for (let i = 1; i <= 40; i++) {
    const x = i * 37, z = -i * 53;
    settle(x, z);
    assert.ok(world.isLoaded(x, z)); assert.ok(world.store.getBlock(x, generator.height(x, z) - 1, z) > 0);
  }
  assert.equal(world.store.getBlock(0, 1, 0), 0, "far chunks are unloaded");
  settle(0, 0);
  assert.deepEqual(sample(), before);
  const used = new Set([...world.store.table].filter(Boolean));
  assert.equal(used.size + world.freeSlots, total, "every slot is either in use once or free");
  assert.ok(Math.abs(world.freeSlots - free) <= 24 * COLUMN_CHUNKS);
});

test("slots survive a player who leaves before the terrain is ready", () => {
  const { world, jobs, generator, settle } = loadedWorld(2);
  for (let i = 0; i < 30; i++) {
    world.update(i % 2 ? 5000 : i * 400, 0);
    // Answer only some requests, late and in reverse order.
    for (const j of jobs.splice(0, i % 3).reverse()) world.receive({ ...j, used: generator.generate(world.store, j.cx, j.cz, j.slots) });
  }
  settle(0, 0);
  assert.equal(new Set([...world.store.table].filter(Boolean)).size + world.freeSlots, world.store.capacity);
  assert.equal(world.store.getBlock(3, generator.height(3, 3) - 1, 3) > 0, true);
});

test("changes keep brick counts right and survive unloading, even in empty air", () => {
  const { world, settle } = loadedWorld(2), s = world.store;
  const changes: [number, number, number, number][] = [[-1, 100, -33, stone], [0, 127, 0, stone], [5, 2, 5, 0], [5, 3, 5, 0], [31, 64, 31, stone]];
  for (let i = 0; i < 2000; i++) changes.push([Math.floor(hash(i, 4, 0) * 64) - 32, Math.floor(hash(i, 5, 0) * 128), Math.floor(hash(i, 6, 0) * 64) - 32, hash(i, 7, 0) < 0.5 ? stone : 0]);
  const expected = new Map<string, number>();
  for (const [x, y, z, id] of changes) { world.setBlock(x, y, z, id); expected.set(`${x},${y},${z}`, id); }
  const check = () => {
    for (const [k, id] of expected) { const [x, y, z] = k.split(",").map(Number); assert.equal(s.getBlock(x, y, z), id, k); }
    for (const v of s.table) if (v) checkBricks(s, v - 1);
  };
  check();
  settle(3000, 3000);
  world.setBlock(40, 90, 40, stone); expected.set("40,90,40", stone);
  settle(0, 0);
  check();
  world.setBlock(0, -1, 0, stone); world.setBlock(0, 128, 0, stone);
});

test("the number of jobs in flight never passes the limit", () => {
  let sent = 0;
  const w = new World(4, 3, () => { sent++; });
  for (let i = 0; i < 5; i++) w.update(i * 100, 0);
  assert.equal(sent, 3);
});
