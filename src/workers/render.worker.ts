import { Frame } from "../render/frame.ts";
import type { RenderInit } from "../render/renderPool.ts";
import { RayShader } from "../render/rayShader.ts";
import { renderLoop } from "../render/schedule.ts";
import { Tracer } from "../render/tracer.ts";
import { ChunkStore } from "../world/chunkStore.ts";

self.onmessage = ({ data }: MessageEvent<RenderInit>) => {
  renderLoop(new Frame(data.frame), new RayShader(new Tracer(new ChunkStore(data.store), data.content)), (tag) => self.postMessage(tag));
};
