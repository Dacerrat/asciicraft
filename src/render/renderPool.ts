import type { Content } from "../content/content.ts";
import type { ChunkStoreShared } from "../world/chunkStore.ts";
import type { Frame, FrameShared, View } from "./frame.ts";
import { startFrame, stopThreads } from "./schedule.ts";

export interface RenderInit { frame: FrameShared; store: ChunkStoreShared; content: Content }
/** Starts one render thread. Browsers and Node do it differently, so the caller provides it. */
export type SpawnRenderThread = (init: RenderInit, onFinished: (tag: number) => void) => void;

/** Main-thread side of the render threads. Draws one image at a time. */
export class RenderPool {
  readonly threads: number;
  private readonly frame: Frame;
  private waiting: { tag: number; done: () => void } | null = null;

  constructor(frame: Frame, store: ChunkStoreShared, content: Content, threads: number, spawn: SpawnRenderThread) {
    this.frame = frame; this.threads = threads;
    for (let i = 0; i < threads; i++) spawn({ frame: frame.shared, store, content }, (tag) => {
      if (this.waiting?.tag !== tag) return;
      const { done } = this.waiting;
      this.waiting = null; done();
    });
  }

  /** The world must not change until the promise resolves. */
  render(view: View): Promise<void> {
    if (this.waiting) throw new Error("the previous image is not finished");
    this.frame.writeView(view);
    return new Promise((done) => { this.waiting = { tag: startFrame(this.frame), done }; });
  }

  stop() { stopThreads(this.frame); }
}
