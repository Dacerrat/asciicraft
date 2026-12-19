import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { paintRows, traceRows } from "../src/render/draw.ts";
import { RayShader } from "../src/render/rayShader.ts";
import { Tracer } from "../src/render/tracer.ts";
import { content, frameOf, loadedWorld, viewAt } from "../test/support.ts";

/**
 * Saves the image of one view as a PNG, without a browser.
 * node bench/picture.ts out.png [height above ground] [yaw] [pitch] [smooth 0/1] [glyphs as digits 0-7]
 */
const [file, up = "16", yaw = "0", pitch = "-0.15", smooth = "1", glyphs = ""] = process.argv.slice(2);
if (!file) throw new Error("missing output file");
const COLS = 240, ROWS = 75, RADIUS = 6;
const { world, generator } = loadedWorld(RADIUS, 0, 0, 1), frame = frameOf(COLS, ROWS);
if (glyphs.length === frame.glyphs.length) frame.glyphs.set([...glyphs].map(Number));
frame.smooth = smooth === "1";
frame.writeView(viewAt(0, generator.height(0, 0) + Number(up), 0, Number(yaw), Number(pitch), COLS, RADIUS));
const ray = new RayShader(new Tracer(world.store, content));
traceRows(frame, ray, 0, ROWS); paintRows(frame, ray, 0, ROWS);

const w = COLS * 6, h = ROWS * 12, rows = Buffer.alloc(h * (w * 4 + 1)), bytes = Buffer.from(frame.shared.pixels);
for (let y = 0; y < h; y++) bytes.copy(rows, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
const part = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]));
