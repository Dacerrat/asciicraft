/** Screen widths to choose from, in characters. */
export const COLUMN_STEPS = [120, 160, 200, 240, 280, 320];
const SLOW_FRAMES = 20, FAST_FRAMES = 120;
/** Only grows if the bigger screen would still leave this part of the time free. */
const HEADROOM = 0.75;

/**
 * Chooses how many characters to draw so the game keeps its speed. It drops quickly when images
 * take too long and grows slowly, only when the next size should clearly fit.
 */
export class Quality {
  private step: number;
  private slow = 0; private fast = 0;
  private readonly budget: number;
  private readonly fixed: number;

  constructor(targetFps: number, fixedCols = 0) {
    this.budget = 1000 / targetFps; this.fixed = fixedCols;
    this.step = COLUMN_STEPS.indexOf(240);
  }

  get cols() { return this.fixed || COLUMN_STEPS[this.step]; }

  /** Reports how long an image took. Returns true if the size changed. */
  report(ms: number): boolean {
    if (this.fixed) return false;
    const grown = this.step + 1 < COLUMN_STEPS.length ? ms * (COLUMN_STEPS[this.step + 1] / COLUMN_STEPS[this.step]) ** 2 : Infinity;
    this.slow = ms > this.budget ? this.slow + 1 : Math.max(0, this.slow - 1);
    this.fast = grown < this.budget * HEADROOM ? this.fast + 1 : 0;
    const change = this.slow >= SLOW_FRAMES && this.step > 0 ? -1 : this.fast >= FAST_FRAMES ? 1 : 0;
    if (!change) return false;
    this.step += change; this.slow = this.fast = 0;
    return true;
  }
}
