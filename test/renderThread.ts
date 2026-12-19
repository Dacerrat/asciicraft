import { parentPort, workerData } from "node:worker_threads";
import { Frame } from "../src/render/frame.ts";
import type { RenderInit } from "../src/render/renderPool.ts";
import { RayShader } from "../src/render/rayShader.ts";
import { renderLoop } from "../src/render/schedule.ts";
import { Tracer } from "../src/render/tracer.ts";
import { ChunkStore } from "../src/world/chunkStore.ts";

const init = workerData as RenderInit;
renderLoop(new Frame(init.frame), new RayShader(new Tracer(new ChunkStore(init.store), init.content)), (tag) => parentPort!.postMessage(tag));
