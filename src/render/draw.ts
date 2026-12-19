import { GLYPH_H, GLYPH_LEVELS, GLYPH_W, type Frame } from "./frame.ts";
import { BLANK, SKY_DEPTH, type RayShader } from "./rayShader.ts";

/** First pass: one ray per character for the rows [from, to). Only writes those rows. */
export function traceRows(frame: Frame, ray: RayShader, from: number, to: number) {
  const { glyph, fg, bg, depth, surface, cols } = frame;
  ray.begin(frame);
  for (let r = from, i = from * cols; r < to; r++) for (let c = 0; c < cols; c++, i++) {
    ray.shoot(c + 0.5, r + 0.5);
    glyph[i] = ray.glyph; fg[i] = ray.fg; bg[i] = ray.bg; depth[i] = ray.depth; surface[i] = ray.surface;
  }
}

/** Characters on an edge are cut into square tiles of 3x3 pixels, each with a ray of its own. */
const TILE = 3, ACROSS = GLYPH_W / TILE, DOWN = GLYPH_H / TILE;
const tileColor = new Uint32Array(ACROSS * DOWN);
/** 1 where the tile shows the same surface as the centre of the character, so the letter goes there. */
const tileText = new Uint8Array(ACROSS * DOWN);
const mix = new Uint32Array(GLYPH_LEVELS);
/** Darkens the far side of an edge a little, so near shapes stand out. */
const EDGE_SHADE = 0.82;
/** Smallest colour difference, adding red, green and blue, that deserves a smooth edge: up close and far away. */
const NEAR_CONTRAST = 25, FAR_CONTRAST = 80, FAR_EDGE = 50;

/** Second pass: turns the characters of the rows [from, to) into pixels. Needs the first pass to be complete. */
export function paintRows(frame: Frame, ray: RayShader, from: number, to: number) {
  const { glyph, fg, bg, depth, surface, glyphs, pixels, cols, rows, smooth } = frame, stride = cols * GLYPH_W;
  ray.begin(frame);
  for (let r = from, i = from * cols; r < to; r++) for (let c = 0; c < cols; c++, i++) {
    let left = c > 0 && differs(surface, depth, i, i - 1), right = c < cols - 1 && differs(surface, depth, i, i + 1);
    let up = r > 0 && differs(surface, depth, i, i - cols), down = r < rows - 1 && differs(surface, depth, i, i + cols);
    const start = r * GLYPH_H * stride + c * GLYPH_W;

    let f = fg[i], b = bg[i];
    if (surface[i] !== 0 && (left || right || up || down)) {
      const d = depth[i], gap = 0.6 + d * 0.12;
      if ((left && d - depth[i - 1] > gap) || (right && d - depth[i + 1] > gap) || (up && d - depth[i - cols] > gap) || (down && d - depth[i + cols] > gap)) {
        f = darker(f); b = darker(b);
      }
    }
    // Extra rays are the expensive part: leaves against other leaves look the same without them.
    const least = depth[i] < FAR_EDGE ? NEAR_CONTRAST + (FAR_CONTRAST - NEAR_CONTRAST) * (depth[i] / FAR_EDGE) : FAR_CONTRAST;
    left &&= contrast(bg[i], bg[i - 1]) > least; right &&= contrast(bg[i], bg[i + 1]) > least;
    up &&= contrast(bg[i], bg[i - cols]) > least; down &&= contrast(bg[i], bg[i + cols]) > least;
    const edge = left || right || up || down;
    if (glyph[i] !== BLANK) fillMix(f, b);

    if (!edge || !smooth) {
      if (glyph[i] === BLANK) {
        for (let y = 0, p = start; y < GLYPH_H; y++, p += stride) for (let x = 0; x < GLYPH_W; x++) pixels[p + x] = b;
      } else {
        let src = glyph[i] * GLYPH_W * GLYPH_H;
        for (let y = 0, p = start; y < GLYPH_H; y++, p += stride) for (let x = 0; x < GLYPH_W; x++) pixels[p + x] = mix[glyphs[src++]];
      }
      continue;
    }

    // Nothing can be much closer than what the neighbours see, so these rays skip the way there.
    let near = depth[i];
    if (left) near = Math.min(near, depth[i - 1]); if (right) near = Math.min(near, depth[i + 1]);
    if (up) near = Math.min(near, depth[i - cols]); if (down) near = Math.min(near, depth[i + cols]);
    near = near * 0.9 - 0.5;
    for (let ty = 0, n = 0; ty < DOWN; ty++) for (let tx = 0; tx < ACROSS; tx++, n++) {
      tileText[n] = 1;
      // Only the tiles next to something different can show it.
      if (!((tx === 0 ? left : right) || (ty < DOWN / 2 ? up : down))) continue;
      ray.shoot(c + (tx + 0.5) / ACROSS, r + (ty + 0.5) / DOWN, near > 0 ? near : 0);
      if (ray.surface === surface[i] && !jump(ray.depth, depth[i], (ray.surface & 1) === 1)) continue;
      tileText[n] = 0; tileColor[n] = ray.flat;
    }
    const blank = glyph[i] === BLANK;
    let src = glyph[i] * GLYPH_W * GLYPH_H;
    for (let y = 0, p = start; y < GLYPH_H; y++, p += stride) {
      const row = ((y / TILE) | 0) * ACROSS;
      for (let x = 0; x < GLYPH_W; x++, src++) {
        const n = row + ((x / TILE) | 0);
        pixels[p + x] = tileText[n] === 0 ? tileColor[n] : blank ? b : mix[glyphs[src]];
      }
    }
  }
}

function differs(surface: Uint8Array, depth: Float32Array, i: number, j: number): boolean {
  if (surface[i] !== surface[j]) return true;
  return surface[i] !== 0 && jump(depth[i], depth[j], (surface[i] & 1) === 1);
}

/** Ground seen at a low angle changes distance quickly without being an edge, so it gets more margin. */
function jump(a: number, b: number, facesUp: boolean): boolean {
  if (a === SKY_DEPTH || b === SKY_DEPTH) return a !== b;
  const near = a < b ? a : b;
  return (a > b ? a - b : b - a) > 0.6 + near * (facesUp ? 0.4 : 0.12);
}

/** How different two colours are, adding red, green and blue. */
function contrast(a: number, b: number): number {
  return Math.abs((a & 255) - (b & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs(((a >> 16) & 255) - ((b >> 16) & 255));
}

function darker(c: number): number {
  return 0xff000000 | ((((c >> 16) & 255) * EDGE_SHADE) << 16) | ((((c >> 8) & 255) * EDGE_SHADE) << 8) | ((c & 255) * EDGE_SHADE);
}

/** Colours from background to letter, one per opacity step. */
function fillMix(f: number, b: number) {
  const bR = b & 255, bG = (b >> 8) & 255, bB = (b >> 16) & 255;
  const dR = (f & 255) - bR, dG = ((f >> 8) & 255) - bG, dB = ((f >> 16) & 255) - bB;
  for (let k = 0; k < GLYPH_LEVELS; k++) {
    const q = k / (GLYPH_LEVELS - 1);
    mix[k] = 0xff000000 | ((bB + dB * q) << 16) | ((bG + dG * q) << 8) | (bR + dR * q);
  }
}
