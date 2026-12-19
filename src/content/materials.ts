/**
 * What things are made of. To add a material, add one entry here: nothing else needs to change.
 * The characters identify the material, so two materials should not share the same set.
 */
export const MATERIALS = [
  { name: "air", color: [0, 0, 0], chars: " " },
  { name: "grass", color: [112, 164, 68], chars: "\"',." },
  { name: "dirt", color: [150, 104, 66], chars: ":~;:" },
  { name: "stone", color: [148, 148, 156], chars: "#=+#" },
  { name: "wood", color: [158, 104, 58], chars: "|!H|" },
  { name: "leaves", color: [54, 148, 62], chars: "&%@8" },
] as const satisfies readonly { name: string; color: readonly [number, number, number]; chars: string }[];

export type MaterialName = (typeof MATERIALS)[number]["name"];

const ids = new Map(MATERIALS.map((m, i) => [m.name as string, i]));
export function materialId(name: MaterialName): number {
  return ids.get(name)!;
}

/** Every character the game can draw, in atlas order. The first one is the blank. */
export const CHARSET = [...new Set(MATERIALS.flatMap((m) => [...m.chars]))].sort();
