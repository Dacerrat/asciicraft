import { buildContent } from "../content/content.ts";
import { CHUNK } from "../core/layout.ts";
import { DAYLIGHT, Frame, cellSize } from "../render/frame.ts";
import { RenderPool } from "../render/renderPool.ts";
import type { GeneratorInit } from "../workers/generator.worker.ts";
import { Generator } from "../world/generator.ts";
import { World, type ColumnResult } from "../world/world.ts";
import { Flight } from "./flight.ts";
import { Input } from "./input.ts";
import { Quality } from "./quality.ts";
import { Screen } from "./screen.ts";
import type { Settings } from "./settings.ts";

export interface Stats {
  fps: number; frameMs: number; slowestMs: number; cols: number; rows: number;
  threads: number; columns: number; pending: number; memoryMb: number; x: number; y: number; z: number;
}

const JOBS_PER_GENERATOR = 2;
const LONGEST_STEP = 0.1;
const STATS_EVERY = 500;

/** Joins the parts of the game and runs them in order, once per image. */
export class Game {
  private readonly settings: Settings;
  private readonly frame = Frame.create();
  private readonly world: World;
  private readonly pool: RenderPool;
  private readonly screen: Screen;
  private readonly input: Input;
  private readonly quality: Quality;
  private readonly camera = new Flight();
  private readonly onStats: (s: Stats) => void;
  private resized = true;

  constructor(canvas: HTMLCanvasElement, settings: Settings, onStats: (s: Stats) => void, onError: (message: string) => void) {
    this.settings = settings; this.onStats = onStats;
    this.frame.smooth = settings.smooth;
    const content = buildContent();

    const generators = Array.from({ length: settings.generators }, () =>
      watch(new Worker(new URL("../workers/generator.worker.ts", import.meta.url), { type: "module" }), onError));
    let next = 0;
    this.world = new World(settings.radius, settings.generators * JOBS_PER_GENERATOR, (job) => generators[next++ % generators.length].postMessage(job));
    for (const g of generators) {
      const init: GeneratorInit = { store: this.world.store.shared, content, seed: settings.seed };
      g.postMessage(init);
      g.onmessage = ({ data }: MessageEvent<ColumnResult>) => this.world.receive(data);
    }

    this.pool = new RenderPool(this.frame, this.world.store.shared, content, settings.threads, (init, onFinished) => {
      const w = watch(new Worker(new URL("../workers/render.worker.ts", import.meta.url), { type: "module" }), onError);
      w.onmessage = ({ data }: MessageEvent<number>) => onFinished(data);
      w.postMessage(init);
    });

    this.screen = new Screen(canvas, this.frame);
    this.input = new Input(canvas);
    this.quality = new Quality(settings.targetFps, settings.cols);
    addEventListener("resize", () => { this.resized = true; });
    this.camera.y = new Generator(content, settings.seed).height(0, 0) + 14;
    this.camera.pitch = -0.15;
  }

  async run(): Promise<never> {
    const times: number[] = [];
    let last = performance.now(), statsAt = last, frames = 0;
    for (;;) {
      await nextScreenRefresh();
      const now = performance.now(), seconds = Math.min(LONGEST_STEP, (now - last) / 1000);
      last = now;

      // Between images: the only moment when the world may change.
      this.camera.move(this.input, seconds);
      this.world.update(this.camera.x, this.camera.z);
      if (this.resized) { this.resized = false; this.screen.resize(this.frame, this.quality.cols); }

      // During the image: the threads read the world, and nobody writes to it.
      const { x, y, z, yaw, pitch } = this.camera;
      await this.pool.render({
        x, y, z, yaw, pitch, ...DAYLIGHT,
        cell: cellSize(this.frame.cols, this.settings.fov), fogEnd: this.settings.radius * CHUNK,
      });
      this.screen.show(this.frame);

      const ms = performance.now() - now;
      times.push(ms); frames++;
      if (this.quality.report(ms)) this.resized = true;
      if (now - statsAt >= STATS_EVERY) {
        this.onStats({
          fps: (frames * 1000) / (now - statsAt), frameMs: times.reduce((a, b) => a + b, 0) / times.length, slowestMs: Math.max(...times),
          cols: this.frame.cols, rows: this.frame.rows, threads: this.pool.threads, columns: this.world.loadedColumns,
          pending: this.world.pendingColumns, memoryMb: this.world.store.bytes / 2 ** 20, x, y, z,
        });
        times.length = 0; frames = 0; statsAt = now;
      }
    }
  }
}

const nextScreenRefresh = () => new Promise<number>((done) => requestAnimationFrame(done));

function watch(worker: Worker, onError: (message: string) => void): Worker {
  worker.onerror = (e) => onError(e.message || "a thread could not start");
  return worker;
}
