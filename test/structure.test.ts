import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { COLUMN_STEPS, Quality } from "../src/app/quality.ts";
import { readSettings } from "../src/app/settings.ts";
import { CHARSET, MATERIALS } from "../src/content/materials.ts";

/** Which folders each folder may use. It keeps the parts replaceable and free of cycles. */
const MAY_USE: Record<string, string[]> = {
  core: [], content: ["core"], world: ["core", "content"], render: ["core", "content", "world"],
  workers: ["content", "world", "render"], app: ["core", "content", "world", "render", "workers"],
};

test("each folder only uses the folders below it, and only `app` and `workers` touch the browser", () => {
  const src = new URL("../src/", import.meta.url);
  for (const [folder, allowed] of Object.entries(MAY_USE)) for (const file of readdirSync(new URL(folder, src))) {
    const code = readFileSync(new URL(`${folder}/${file}`, src), "utf8"), where = `${folder}/${file}`;
    for (const [, from] of code.matchAll(/(?:from|import)\s+"(\.[^"]+)"/g)) {
      const target = from.startsWith("./") ? folder : from.split("/")[1];
      assert.ok(target === folder || allowed.includes(target), `${where} must not use ${target}`);
    }
    if (folder !== "app" && folder !== "workers") assert.doesNotMatch(code, /\b(document|window|navigator|self)\./, where);
    assert.ok(code.split("\n").length <= 250, `${where} is too long: split it`);
  }
  assert.deepEqual(readdirSync(src).sort(), Object.keys(MAY_USE).sort());
});

test("no two materials look the same", () => {
  const seen = new Set<string>();
  for (const m of MATERIALS) { const k = [...new Set(m.chars)].sort().join(""); assert.ok(!seen.has(k), m.name); seen.add(k); }
  assert.ok(CHARSET.includes(" "));
});

test("the screen shrinks when slow, grows only with room to spare and then stays put", () => {
  const settle = (msPerChar: number) => {
    const q = new Quality(60); let changes = 0;
    for (let i = 0; i < 5000; i++) if (q.report(msPerChar * q.cols ** 2)) changes++;
    let late = 0; for (let i = 0; i < 5000; i++) if (q.report(msPerChar * q.cols ** 2)) late++;
    assert.equal(late, 0, "no back and forth"); return q.cols;
  };
  assert.equal(settle(1e-6), COLUMN_STEPS.at(-1)); assert.equal(settle(1), COLUMN_STEPS[0]);
  const middle = settle(16 / 220 ** 2); assert.ok(middle >= 160 && middle <= 240);
  const fixed = new Quality(60, 100); assert.equal(fixed.report(1000), false); assert.equal(fixed.cols, 100);
});

test("settings ignore nonsense and stay in range", () => {
  const s = readSettings("?radius=999&threads=abc&seed=-7", 4);
  assert.deepEqual([s.radius, s.threads, s.seed, s.generators], [14, 3, -7, 1]);
});
