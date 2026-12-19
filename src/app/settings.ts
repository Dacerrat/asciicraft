/** Everything that can be tuned. Any of them can be set in the address, e.g. `?radius=4&threads=3`. */
export interface Settings {
  seed: number;
  /** View distance in chunks of 32 m. */
  radius: number;
  /** Threads that draw. */
  threads: number;
  /** Threads that create terrain. */
  generators: number;
  fov: number;
  targetFps: number;
  /** Fixed number of columns, or 0 to adapt it to the speed of the computer. */
  cols: number;
  /** Extra rays on the edges of things. */
  smooth: boolean;
}

export function readSettings(query: string, cores: number): Settings {
  const q = new URLSearchParams(query);
  const number = (name: string, fallback: number, min: number, max: number) => {
    const v = Number(q.get(name) ?? NaN);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
  };
  return {
    seed: number("seed", 1, -(2 ** 31), 2 ** 31 - 1),
    radius: number("radius", 6, 2, 14),
    // Leaves one core for the page itself. More than 8 threads barely helps at these sizes.
    threads: number("threads", Math.max(1, Math.min(8, cores - 1)), 1, 32),
    generators: number("generators", cores >= 8 ? 2 : 1, 1, 8),
    fov: number("fov", 80, 40, 120),
    targetFps: number("fps", 60, 20, 240),
    cols: number("cols", 0, 0, 320),
    smooth: number("smooth", 1, 0, 1) === 1,
  };
}
