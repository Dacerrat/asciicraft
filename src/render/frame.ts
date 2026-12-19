import { CHARSET } from "../content/materials.ts";

/** Pixels of one character. */
export const GLYPH_W = 6, GLYPH_H = 12;
/** Opacity steps used to smooth the edges of the characters. */
export const GLYPH_LEVELS = 8;
export const MAX_COLS = 320, MAX_ROWS = 128;
/** Rows of characters that a thread takes at a time. */
export const BAND_ROWS = 4;

/** Where the camera is and what the light is like. Plain numbers, copied to shared memory each frame. */
export interface View {
  x: number; y: number; z: number; yaw: number; pitch: number;
  /** Width of one character, at distance 1. */
  cell: number;
  /** Distance at which everything has faded into the sky. */
  fogEnd: number;
  /** Direction towards the sun or moon, length 1. */
  sunX: number; sunY: number; sunZ: number;
  sunLight: number; ambient: number;
  zenithR: number; zenithG: number; zenithB: number;
  horizonR: number; horizonG: number; horizonB: number;
}
const VIEW_KEYS: (keyof View)[] = [
  "x", "y", "z", "yaw", "pitch", "cell", "fogEnd", "sunX", "sunY", "sunZ", "sunLight", "ambient",
  "zenithR", "zenithG", "zenithB", "horizonR", "horizonG", "horizonB",
];

export const DAYLIGHT = {
  sunX: 0.4806, sunY: 0.7209, sunZ: 0.4993, sunLight: 0.62, ambient: 0.42,
  zenithR: 76, zenithG: 136, zenithB: 210, horizonR: 176, horizonG: 208, horizonB: 232,
};

export interface FrameShared { control: SharedArrayBuffer; view: SharedArrayBuffer; cells: SharedArrayBuffer; glyphs: SharedArrayBuffer; pixels: SharedArrayBuffer }

/** One image in progress, in memory shared by the main thread and the render threads. */
export class Frame {
  readonly shared: FrameShared;
  readonly control: Int32Array;
  /** What each ray found: character, text colour, background colour, distance and kind of surface. */
  readonly glyph: Uint8Array; readonly fg: Uint32Array; readonly bg: Uint32Array; readonly depth: Float32Array;
  readonly surface: Uint8Array;
  /** Opacity, 0 to GLYPH_LEVELS - 1, of every pixel of every character. */
  readonly glyphs: Uint8Array;
  /** Finished image, 0xAABBGGRR, rows packed to the current width. */
  readonly pixels: Uint32Array;
  private readonly viewData: Float64Array;

  static create(): Frame {
    const n = MAX_COLS * MAX_ROWS;
    const frame = new Frame({
      control: new SharedArrayBuffer(16 * 4),
      view: new SharedArrayBuffer(VIEW_KEYS.length * 8),
      cells: new SharedArrayBuffer(n * 14),
      glyphs: new SharedArrayBuffer(CHARSET.length * GLYPH_W * GLYPH_H),
      pixels: new SharedArrayBuffer(n * GLYPH_W * GLYPH_H * 4),
    });
    frame.smooth = true;
    return frame;
  }

  constructor(shared: FrameShared) {
    const n = MAX_COLS * MAX_ROWS;
    this.shared = shared;
    this.control = new Int32Array(shared.control);
    this.viewData = new Float64Array(shared.view);
    this.fg = new Uint32Array(shared.cells, 0, n); this.bg = new Uint32Array(shared.cells, n * 4, n);
    this.depth = new Float32Array(shared.cells, n * 8, n); this.glyph = new Uint8Array(shared.cells, n * 12, n);
    this.surface = new Uint8Array(shared.cells, n * 13, n);
    this.glyphs = new Uint8Array(shared.glyphs);
    this.pixels = new Uint32Array(shared.pixels);
  }

  get cols() { return this.control[COLS]; }
  get rows() { return this.control[ROWS]; }
  setSize(cols: number, rows: number) {
    if (cols > MAX_COLS || rows > MAX_ROWS) throw new Error(`screen too large: ${cols}x${rows}`);
    this.control[COLS] = cols; this.control[ROWS] = rows;
  }

  /** Whether edges get extra rays. */
  get smooth() { return this.control[SMOOTH] === 1; }
  set smooth(on: boolean) { this.control[SMOOTH] = on ? 1 : 0; }

  writeView(v: View) { VIEW_KEYS.forEach((k, i) => { this.viewData[i] = v[k]; }); }
  readView(into: View) { for (let i = 0; i < VIEW_KEYS.length; i++) into[VIEW_KEYS[i]] = this.viewData[i]; }
}

/** Positions inside `Frame.control`. The thread protocol is explained in `schedule.ts`. */
export const SEQUENCE = 0, NEXT_TRACE = 1, TRACED = 2, NEXT_PAINT = 3, PAINTED = 4, QUIT = 5, COLS = 6, ROWS = 7, SMOOTH = 8;

export const blankView = (): View => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, cell: 0, fogEnd: 1, ...DAYLIGHT });

/** Width of a character so that `cols` of them cover the horizontal field of view. */
export const cellSize = (cols: number, fovDegrees: number) => (2 * Math.tan((fovDegrees * Math.PI) / 360)) / cols;
