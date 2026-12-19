import type { Content } from "../content/content.ts";
import { ChunkStore, type ChunkStoreShared } from "../world/chunkStore.ts";
import { Generator } from "../world/generator.ts";
import type { ColumnJob, ColumnResult } from "../world/world.ts";

export interface GeneratorInit { store: ChunkStoreShared; content: Content; seed: number }

let store: ChunkStore, generator: Generator;

self.onmessage = ({ data }: MessageEvent<GeneratorInit | ColumnJob>) => {
  if ("seed" in data) {
    store = new ChunkStore(data.store);
    generator = new Generator(data.content, data.seed);
    return;
  }
  const result: ColumnResult = { ...data, used: generator.generate(store, data.cx, data.cz, data.slots) };
  self.postMessage(result);
};
