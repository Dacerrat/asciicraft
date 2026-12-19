import { MICRO } from "../core/layout.ts";
import { hash } from "../core/random.ts";
import { materialId } from "./materials.ts";

/** A solid shape sampled at micro-voxel size. `size` is in blocks; the origin is the base of the trunk. */
export interface DetailedShape {
  size: [number, number, number];
  /** Block of the shape that sits on the ground position. */
  anchor: [number, number, number];
  /** Material per micro-voxel, x first, then z, then y. */
  voxels: Uint8Array;
}

type Point = [number, number, number];
interface Limb { from: Point; to: Point; startRadius: number; endRadius: number }
interface Crown { centre: Point; radius: number }

const SIZE: Point = [7, 8, 7];
const ANCHOR: Point = [3, 0, 3];

/** Grows one tree. Different variants give different trees; the same variant is always identical. */
export function growTree(variant: number): DetailedShape {
  const rnd = (n: number) => hash(n, variant, 0, 1234);
  const height = 4.3 + rnd(0) * 0.9;
  const lean: Point = [(rnd(1) - 0.5) * 0.4, height, (rnd(2) - 0.5) * 0.4];
  const limbs: Limb[] = [
    { from: [0, 0, 0], to: [0, 1.2, 0], startRadius: 0.42, endRadius: 0.27 },
    { from: [0, 1.2, 0], to: lean, startRadius: 0.27, endRadius: 0.16 },
  ];
  const crowns: Crown[] = [
    { centre: [lean[0], height + 0.8, lean[2]], radius: 1.35 },
    { centre: [0, height, 0], radius: 1.2 },
  ];
  const branches = 4 + Math.floor(rnd(3) * 2);
  for (let i = 0; i < branches; i++) {
    const angle = ((i + rnd(10 + i) * 0.6) / branches) * Math.PI * 2;
    const reach = 1.3 + rnd(20 + i) * 0.3, start = height * (0.5 + rnd(30 + i) * 0.15);
    const tip: Point = [Math.cos(angle) * reach, start + 1.2 + rnd(40 + i) * 0.3, Math.sin(angle) * reach];
    limbs.push({ from: [0, start, 0], to: tip, startRadius: 0.15, endRadius: 0.08 });
    crowns.push({ centre: [tip[0], tip[1] + 0.5, tip[2]], radius: 0.95 + rnd(50 + i) * 0.2 });
  }

  const wood = materialId("wood"), leaves = materialId("leaves");
  const [w, h, d] = SIZE.map((s) => s * MICRO);
  const voxels = new Uint8Array(w * h * d);
  for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++, i++) {
    const p: Point = [(x + 0.5) / MICRO - ANCHOR[0] - 0.5, (y + 0.5) / MICRO, (z + 0.5) / MICRO - ANCHOR[2] - 0.5];
    if (limbs.some((l) => insideLimb(l, p))) voxels[i] = wood;
    else {
      const rough = hash(x >> 1, y >> 1, z >> 1, variant) * 0.3;
      if (crowns.some((c) => Math.hypot(p[0] - c.centre[0], (p[1] - c.centre[1]) * 1.15, p[2] - c.centre[2]) < c.radius - rough)) voxels[i] = leaves;
    }
  }
  return { size: SIZE, anchor: ANCHOR, voxels };
}

function insideLimb(l: Limb, p: Point): boolean {
  const e = l.to.map((v, i) => v - l.from[i]), q = p.map((v, i) => v - l.from[i]);
  const along = (q[0] * e[0] + q[1] * e[1] + q[2] * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2);
  const k = Math.max(0, Math.min(1, along));
  return Math.hypot(q[0] - e[0] * k, q[1] - e[1] * k, q[2] - e[2] * k) < l.startRadius + (l.endRadius - l.startRadius) * k;
}
