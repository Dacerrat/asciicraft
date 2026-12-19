import assert from "node:assert/strict";
import { test } from "node:test";
import { blockId } from "../src/content/content.ts";
import { MICRO, MICRO_VOLUME, WORLD_HEIGHT } from "../src/core/layout.ts";
import { hash } from "../src/core/random.ts";
import { paintRows, traceRows } from "../src/render/draw.ts";
import { RayShader } from "../src/render/rayShader.ts";
import { RenderPool } from "../src/render/renderPool.ts";
import { Tracer } from "../src/render/tracer.ts";
import { content, frameOf, loadedWorld, spawnNodeThread, viewAt } from "./support.ts";

const { world, generator } = loadedWorld(3), store = world.store;

/** The simplest correct tracer: walks one micro-voxel at a time through the public `getBlock`. */
function slowTrace(o: number[], d: number[], maxT: number) {
  const cell = o.map((v) => Math.floor(v * MICRO)), step = d.map(Math.sign);
  const next = cell.map((c, i) => ((c + (d[i] > 0 ? 1 : 0)) / MICRO - o[i]) / d[i]), add = d.map((v) => 1 / MICRO / Math.abs(v));
  for (let t = 0; t < maxT;) {
    const [x, y, z] = cell.map((c) => Math.floor(c / MICRO)), id = store.getBlock(x, y, z), detail = content.detail[id];
    const m = cell.map((c) => c & (MICRO - 1));
    const material = detail ? content.voxels[(detail - 1) * MICRO_VOLUME + (m[1] * MICRO + m[2]) * MICRO + m[0]] : content.material[id];
    if (material) return { t, material };
    const a = next.indexOf(Math.min(...next));
    t = next[a]; next[a] += add[a]; cell[a] += step[a];
    if (cell[1] < 0 || cell[1] >= WORLD_HEIGHT * MICRO) return null;
  }
  return null;
}

test("the fast tracer agrees with the simple one on thousands of rays", () => {
  const tracer = new Tracer(store, content); let hits = 0, leaves = 0;
  for (let i = 0; i < 4000; i++) {
    const x = hash(i, 1, 1) * 60 - 30, z = hash(i, 2, 1) * 60 - 30, o = [x, generator.height(Math.floor(x), Math.floor(z)) + 0.1 + hash(i, 3, 1) * 12, z];
    const d = [hash(i, 4, 1) * 2 - 1, hash(i, 5, 1) * 1.4 - 0.9, hash(i, 6, 1) * 2 - 1], l = Math.hypot(...d); for (let k = 0; k < 3; k++) d[k] /= l;
    const got = tracer.trace(o[0], o[1], o[2], d[0], d[1], d[2], 60), want = slowTrace(o, d, 60);
    assert.equal(got, want !== null, `ray ${i}`);
    if (!want) continue;
    hits++; if (content.detail[store.getBlock(tracer.x, tracer.y, tracer.z)]) leaves++;
    assert.ok(Math.abs(tracer.t - want.t) < 1e-6, `ray ${i}: ${tracer.t} and ${want.t}`);
    assert.equal(tracer.material, want.material);
    assert.ok(Math.abs(Math.hypot(tracer.nx, tracer.ny, tracer.nz) - 1) < 1e-3);
  }
  assert.ok(hits > 2000 && leaves > 200, `${hits} hits, ${leaves} on detailed blocks`);
});

test("straight rays, cameras above the world and maximum distance work", () => {
  const tracer = new Tracer(store, content), h = generator.height(4, 4);
  for (let x = 0; x < 20; x++) {
    const free = { x: x + 0.5, z: 4.5 }, top = [...Array(WORLD_HEIGHT).keys()].reverse().find((y) => store.getBlock(x, y, 4))!;
    if (content.detail[store.getBlock(x, top, 4)]) continue;
    assert.ok(tracer.trace(free.x, 200, free.z, 0, -1, 0, 300)); assert.ok(Math.abs(tracer.t - (200 - top - 1)) < 1e-6);
    assert.deepEqual([tracer.x, tracer.y, tracer.z, tracer.ny], [x, top, 4, 1]);
    assert.equal(tracer.trace(free.x, 200, free.z, 0, -1, 0, 50), false);
  }
  assert.equal(tracer.trace(4.5, h + 40, 4.5, 0, 1, 0, 300), false);
  assert.equal(tracer.trace(1e6, 50, 0, 1, 0, 0, 100), false, "outside the loaded area there is only sky");
});

const camera = (cols: number) => viewAt(3.5, generator.height(3, 3) + 18, 3.5, 0.7, -0.3, cols, 3);

test("any number of threads draws exactly the same image", async () => {
  const cols = 120, rows = 41, alone = frameOf(cols, rows), ray = new RayShader(new Tracer(store, content));
  alone.writeView(camera(cols));
  traceRows(alone, ray, 0, rows); paintRows(alone, ray, 0, rows);
  const size = cols * rows * 72, want = alone.pixels.slice(0, size);
  assert.ok(new Set(want).size > 200, "the image is not empty");
  for (const threads of [1, 3, 8]) {
    const frame = frameOf(cols, rows), pool = new RenderPool(frame, store.shared, content, threads, spawnNodeThread);
    await pool.render(camera(cols));
    assert.deepEqual(frame.pixels.slice(0, size), want, `${threads} threads`);
    pool.stop();
  }
});

test("hundreds of images with changing size, view and world never mix or hang", async () => {
  const frame = frameOf(40, 20), pool = new RenderPool(frame, store.shared, content, 12, spawnNodeThread);
  const stone = blockId(content, "stone"), check = frameOf(40, 20), ray = new RayShader(new Tracer(store, content));
  for (let i = 0; i < 400; i++) {
    const cols = 24 + (i * 7) % 60, rows = 8 + (i * 5) % 40, view = { ...camera(cols), yaw: i * 0.3 };
    world.setBlock(5 + (i % 5), generator.height(5, 5) + 3, 8, i % 2 ? stone : 0);
    frame.setSize(cols, rows);
    await pool.render(view);
    if (i % 10) continue;
    check.setSize(cols, rows); check.writeView(view); traceRows(check, ray, 0, rows); paintRows(check, ray, 0, rows);
    const n = cols * rows * 72;
    assert.deepEqual(frame.pixels.slice(0, n), check.pixels.slice(0, n), `image ${i}`);
  }
  pool.stop();
});

test("smoothing changes the edges and nothing else", () => {
  const cols = 120, rows = 41, ray = new RayShader(new Tracer(store, content));
  const draw = (smooth: boolean) => {
    const f = frameOf(cols, rows); f.smooth = smooth; f.writeView(camera(cols));
    traceRows(f, ray, 0, rows); paintRows(f, ray, 0, rows); return f;
  };
  const a = draw(false), b = draw(true); let changed = 0;
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
    const i = r * cols + c, skyAround = [0, 1, -1, cols, -cols].every((k) => a.surface[i + k] === 0);
    let same = true;
    for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) { const p = (r * 12 + y) * cols * 6 + c * 6 + x; if (a.pixels[p] !== b.pixels[p]) same = false; }
    if (!same) { changed++; assert.ok(!skyAround, "open sky is left alone"); }
  }
  assert.ok(changed > 50 && changed < cols * rows * 0.6, `${changed} characters`);
});
