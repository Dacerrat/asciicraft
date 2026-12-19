import { CHARSET, MATERIALS } from "../content/materials.ts";
import { hash } from "../core/random.ts";
import { GLYPH_H, GLYPH_W, blankView, type Frame } from "./frame.ts";
import type { Tracer } from "./tracer.ts";

const ASPECT = GLYPH_H / GLYPH_W;
export const SKY_DEPTH = 1e6;
export const BLANK = CHARSET.indexOf(" ");

/** Brightness of the letter, the space around it and a plain patch. Far away the three get closer. */
const TEXT_LIGHT = 1.4, BACK_LIGHT = 0.58, FLAT_LIGHT = 0.84;
/** Part of the view distance at which letters have lost most of their contrast. */
const CALM_DISTANCE = 0.45, CALM = 0.75;

/** Size of the texture patches in characters, close to the camera and from FAR_TEXTURE metres on. */
const NEAR_PATCH = 2.5, FAR_PATCH = 4, FAR_TEXTURE = 40;
/** Limits, in patches per metre. */
const FINEST_GRAIN = 16, COARSEST_GRAIN = 1 / 16;
/** Moves a point slightly into the surface it was found on. */
const INSIDE = 1e-4;
/** How much brightness varies from one patch to another. */
const NOISE_LIGHT = 0.42;

/** Material data as flat arrays, which are faster to read per ray than objects. */
const COLORS = Float64Array.from(MATERIALS.flatMap((m) => [...m.color]));
const CHARS = MATERIALS.map((m) => Uint8Array.from(m.chars, (c) => CHARSET.indexOf(c)));

/** Sends a ray through a point of the screen and works out what to draw there. Allocates nothing. */
export class RayShader {
  glyph = BLANK;
  /** Colours as 0xAABBGGRR: letter, background and the plain mix of both. */
  fg = 0; bg = 0; flat = 0;
  depth = SKY_DEPTH;
  /** Kind of surface: 0 for the sky, otherwise material * 2, plus 1 if it faces up. */
  surface = 0;

  private readonly tracer: Tracer;
  private readonly view = blankView();
  private cols = 0; private rows = 0;
  private cy = 1; private sy = 0; private cp = 1; private sp = 0;

  constructor(tracer: Tracer) { this.tracer = tracer; }

  /** Takes the camera, light and size of the current image. */
  begin(frame: Frame) {
    const v = this.view;
    frame.readView(v);
    this.cols = frame.cols; this.rows = frame.rows;
    this.cy = Math.cos(v.yaw); this.sy = Math.sin(v.yaw); this.cp = Math.cos(v.pitch); this.sp = Math.sin(v.pitch);
  }

  /** `col` and `row` count characters from the top left corner and can have decimals. Ignores anything closer than `from`. */
  shoot(col: number, row: number, from = 0) {
    const { view, cy, sy, cp, sp, tracer } = this, { cell, fogEnd } = view;
    const h = (col - this.cols / 2) * cell, v = (this.rows / 2 - row) * cell * ASPECT;
    let dx = sy * cp + cy * h - sy * sp * v, dy = sp + cp * v, dz = -cy * cp + sy * h + cy * sp * v;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= l; dy *= l; dz *= l;

    const k = Math.max(0, Math.min(1, dy * 1.6 + 0.12));
    const skyR = view.horizonR + (view.zenithR - view.horizonR) * k;
    const skyG = view.horizonG + (view.zenithG - view.horizonG) * k;
    const skyB = view.horizonB + (view.zenithB - view.horizonB) * k;
    if (!tracer.trace(view.x, view.y, view.z, dx, dy, dz, fogEnd, from)) {
      this.glyph = BLANK; this.depth = SKY_DEPTH; this.surface = 0;
      this.fg = this.bg = this.flat = pack(skyR, skyG, skyB);
      return;
    }

    const { t, nx, ny, nz, material } = tracer;
    // A patch of texture must cover a few characters. If it were smaller, every step would read a
    // different patch and the letters would flicker. Flat faces seen at an angle need bigger ones.
    const flatFace = nx === 0 || ny === 0 || nz === 0, slope = Math.abs(dx * nx + dy * ny + dz * nz);
    const chosen = t < FAR_TEXTURE ? NEAR_PATCH + (FAR_PATCH - NEAR_PATCH) * (t / FAR_TEXTURE) : FAR_PATCH;
    const wanted = t * cell * chosen / (flatFace ? Math.sqrt(Math.max(slope, 0.05)) : 1);
    let grain = FINEST_GRAIN;
    while (grain * wanted > 1 && grain > COARSEST_GRAIN) grain *= 0.5;
    // Patches double in size with distance. Each one changes at its own moment, so no ring shows.
    const px = view.x + dx * t - nx * INSIDE, py = view.y + dy * t - ny * INSIDE, pz = view.z + dz * t - nz * INSIDE;
    const toNext = Math.max(0, Math.min(1, grain * wanted * 2 - 1));
    const fine = hash(Math.floor(px * grain), Math.floor(py * grain), Math.floor(pz * grain));
    const half = grain * 0.5, coarse = hash(Math.floor(px * half), Math.floor(py * half), Math.floor(pz * half));
    const letter = (fine * 61) % 1 < toNext ? coarse : fine, noise = fine + (coarse - fine) * toNext;
    const chars = CHARS[material];
    this.glyph = chars[(letter * chars.length) | 0];
    this.depth = t; this.surface = material * 2 + (ny > 0.9 ? 1 : 0);

    const far = t / fogEnd, calmness = Math.min(1, far / CALM_DISTANCE);
    const facing = Math.max(0, nx * view.sunX + ny * view.sunY + nz * view.sunZ);
    const light = (view.ambient * (1 + 0.28 * ny) + view.sunLight * facing) * (1 + (noise - 0.5) * NOISE_LIGHT * (1 - calmness));
    const fog = far * far, near = (1 - fog) * light;
    const R = COLORS[material * 3] * near, G = COLORS[material * 3 + 1] * near, B = COLORS[material * 3 + 2] * near;
    const fR = skyR * fog, fG = skyG * fog, fB = skyB * fog;
    const calm = calmness * CALM;
    const text = TEXT_LIGHT + (FLAT_LIGHT - TEXT_LIGHT) * calm, back = BACK_LIGHT + (FLAT_LIGHT - BACK_LIGHT) * calm;
    this.fg = pack(R * text + fR, G * text + fG, B * text + fB);
    this.bg = pack(R * back + fR, G * back + fG, B * back + fB);
    this.flat = pack(R * FLAT_LIGHT + fR, G * FLAT_LIGHT + fG, B * FLAT_LIGHT + fB);
  }
}

/** 0xAABBGGRR, the order canvas images use on every common processor. */
const pack = (r: number, g: number, b: number) =>
  0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
