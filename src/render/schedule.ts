import { BAND_ROWS, NEXT_PAINT, NEXT_TRACE, PAINTED, QUIT, SEQUENCE, TRACED, type Frame } from "./frame.ts";
import { paintRows, traceRows } from "./draw.ts";
import type { RayShader } from "./rayShader.ts";

/**
 * How the threads share one image.
 *
 * The image is cut into bands of rows. Each thread takes the next free band until none are left, so
 * a thread that gets easy bands simply does more of them. When every band is traced, the threads
 * paint them the same way. The thread that paints the last band announces the image.
 *
 * A thread can wake up late, when the others have already moved on to another image. Every counter
 * therefore carries the number of the image it belongs to (its tag), and a late thread that sees a
 * different tag stops without touching anything.
 *
 * Counter layout: tag (16 bits) | total bands (8 bits) | count (8 bits).
 */
const counter = (tag: number, bands: number) => (tag << 16) | (bands << 8);
const tagOf = (sequence: number) => sequence & 0xffff;

/** Main thread: starts the next image. The previous one must be finished. Returns its tag. */
export function startFrame(frame: Frame): number {
  const c = frame.control, sequence = (c[SEQUENCE] + 1) | 0, tag = tagOf(sequence);
  const start = counter(tag, Math.ceil(frame.rows / BAND_ROWS));
  for (const i of [TRACED, PAINTED, NEXT_TRACE, NEXT_PAINT]) Atomics.store(c, i, start);
  Atomics.store(c, SEQUENCE, sequence);
  Atomics.notify(c, SEQUENCE);
  return tag;
}

export function stopThreads(frame: Frame) {
  Atomics.store(frame.control, QUIT, 1);
  Atomics.add(frame.control, SEQUENCE, 1);
  Atomics.notify(frame.control, SEQUENCE);
}

/** Render thread: draws images until told to stop. Never returns to the event loop meanwhile. */
export function renderLoop(frame: Frame, ray: RayShader, onFinished: (tag: number) => void) {
  const c = frame.control;
  let seen = 0;
  for (;;) {
    Atomics.wait(c, SEQUENCE, seen);
    const now = Atomics.load(c, SEQUENCE);
    if (Atomics.load(c, QUIT)) return;
    if (now === seen) continue;
    seen = now;
    if (work(frame, ray, tagOf(now))) onFinished(tagOf(now));
  }
}

/** Takes bands until the image is done. Returns true for the thread that finished the last one. */
function work(frame: Frame, ray: RayShader, tag: number): boolean {
  const c = frame.control;
  for (let band; (band = take(c, NEXT_TRACE, tag)) >= 0;) {
    traceRows(frame, ray, band * BAND_ROWS, Math.min(frame.rows, (band + 1) * BAND_ROWS));
    if (finish(c, TRACED)) Atomics.notify(c, TRACED);
  }
  for (let v; (v = Atomics.load(c, TRACED)) >>> 16 === tag && (v & 255) < ((v >> 8) & 255);) Atomics.wait(c, TRACED, v);

  let last = false;
  for (let band; (band = take(c, NEXT_PAINT, tag)) >= 0;) {
    paintRows(frame, ray, band * BAND_ROWS, Math.min(frame.rows, (band + 1) * BAND_ROWS));
    last = finish(c, PAINTED);
  }
  return last;
}

/** Reserves the next band of this image, or returns -1. */
function take(c: Int32Array, which: number, tag: number): number {
  for (;;) {
    const v = Atomics.load(c, which), band = v & 255;
    if (v >>> 16 !== tag || band >= ((v >> 8) & 255)) return -1;
    if (Atomics.compareExchange(c, which, v, v + 1) === v) return band;
  }
}

/** Counts one finished band. Returns true if it was the last. */
function finish(c: Int32Array, which: number): boolean {
  const v = Atomics.add(c, which, 1) + 1;
  return (v & 255) === ((v >> 8) & 255);
}
