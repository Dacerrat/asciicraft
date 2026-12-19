import { traceRows } from "../src/render/draw.ts";
import { RayShader } from "../src/render/rayShader.ts";
import { Tracer } from "../src/render/tracer.ts";
import { content, frameOf, loadedWorld, viewAt } from "../test/support.ts";

/**
 * How restless the image is while moving: between two images in a row, how many characters that
 * still show the same kind of surface change their letter, and how much their brightness changes.
 */
const COLS = 240, ROWS = 80, FRAMES = 40, RADIUS = 4;
const { world, generator } = loadedWorld(RADIUS), ground = generator.height(0, 0);
const ray = new RayShader(new Tracer(world.store, content));
const light = (c: number) => ((c & 255) * 3 + ((c >> 8) & 255) * 6 + ((c >> 16) & 255)) / 10;
const moves: Record<string, (i: number) => [number, number, number, number]> = {
  "walking ahead": (i) => [0.5, 2, 0.5 - i * 0.075, 0], "walking sideways": (i) => [0.5 + i * 0.075, 2, 0.5, 0],
  "flying": (i) => [0.5, 16, 0.5 - i * 0.2, 0], "turning": (i) => [0.5, 6, 0.5, i * 0.01],
};
for (const [name, at] of Object.entries(moves)) {
  let a = frameOf(COLS, ROWS), b = frameOf(COLS, ROWS), same = 0, letters = 0, change = 0;
  for (let i = 0; i < FRAMES; i++) {
    const [x, up, z, yaw] = at(i);
    b.writeView(viewAt(x, ground + up, z, yaw, -0.1, COLS, RADIUS)); traceRows(b, ray, 0, ROWS);
    if (i) for (let k = 0; k < COLS * ROWS; k++) if (b.surface[k] && b.surface[k] === a.surface[k]) {
      same++; if (a.glyph[k] !== b.glyph[k]) letters++;
      change += Math.abs(light(a.fg[k]) - light(b.fg[k]));
    }
    [a, b] = [b, a];
  }
  console.log(`${name.padEnd(17)} letters changed ${((letters / same) * 100).toFixed(1)} %   brightness change ${(change / same).toFixed(1)}`);
}
