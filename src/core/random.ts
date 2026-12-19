/** Repeatable randomness: the same numbers always give the same result, on any thread. */

/** Integer hash of a position, in [0, 1). */
export function hash(x: number, y: number, z: number, seed = 0): number {
  let h = Math.imul(x, 0x165667b1) ^ Math.imul(y, 0x27d4eb2f) ^ Math.imul(z, 0x5bd1e995) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca77);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae3d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise in [-1, 1] with features about one unit wide. */
export function noise2(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(x0, 0, z0, seed), b = hash(x0 + 1, 0, z0, seed);
  const c = hash(x0, 0, z0 + 1, seed), d = hash(x0 + 1, 0, z0 + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/** Several sizes of noise added together, in [-1, 1]. */
export function fractalNoise2(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0, size = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x / size, z / size, seed + i) * size;
    total += size;
    size *= 0.5;
  }
  return sum / total;
}
