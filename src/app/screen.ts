import { CHARSET } from "../content/materials.ts";
import { GLYPH_H, GLYPH_LEVELS, GLYPH_W, MAX_ROWS, type Frame } from "../render/frame.ts";

/** Puts finished images on the page. The threads already made every pixel; this only copies them. */
export class Screen {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private image!: ImageData; private pixels!: Uint32Array;

  constructor(canvas: HTMLCanvasElement, frame: Frame) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false })!;
    drawGlyphs(frame.glyphs);
  }

  /** Sets the width in characters; the height follows the shape of the window. */
  resize(frame: Frame, cols: number) {
    const rows = Math.max(1, Math.min(MAX_ROWS, Math.round((cols * GLYPH_W * innerHeight) / (innerWidth * GLYPH_H))));
    frame.setSize(cols, rows);
    this.canvas.width = cols * GLYPH_W; this.canvas.height = rows * GLYPH_H;
    this.image = this.context.createImageData(this.canvas.width, this.canvas.height);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  show(frame: Frame) {
    this.pixels.set(frame.pixels.subarray(0, this.pixels.length));
    this.context.putImageData(this.image, 0, 0);
  }
}

/** Draws each character once and stores how opaque each of its pixels is. */
function drawGlyphs(out: Uint8Array) {
  const canvas = document.createElement("canvas");
  canvas.width = GLYPH_W; canvas.height = GLYPH_H * CHARSET.length;
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.font = `bold ${GLYPH_H - 1}px Consolas, "DejaVu Sans Mono", monospace`;
  c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff";
  CHARSET.forEach((ch, i) => c.fillText(ch, GLYPH_W / 2, (i + 0.5) * GLYPH_H + 0.5, GLYPH_W));
  const data = c.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 0; i < out.length; i++) out[i] = Math.round((data[i * 4 + 3] / 255) * (GLYPH_LEVELS - 1));
}
