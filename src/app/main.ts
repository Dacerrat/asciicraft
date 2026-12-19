import { Game, type Stats } from "./game.ts";
import { readSettings } from "./settings.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#screen")!;
const panel = document.querySelector<HTMLElement>("#stats")!;
const message = document.querySelector<HTMLElement>("#message")!;

function fail(text: string) { message.textContent = text; message.hidden = false; }

function showStats(s: Stats) {
  panel.textContent =
    `${s.fps.toFixed(0)} FPS   ${s.frameMs.toFixed(1)} ms (max ${s.slowestMs.toFixed(1)})\n` +
    `${s.cols}×${s.rows} characters   ${s.threads} threads\n` +
    `${s.columns} columns, ${s.pending} pending   ${s.memoryMb.toFixed(0)} MB\n` +
    `x ${s.x.toFixed(0)}  y ${s.y.toFixed(0)}  z ${s.z.toFixed(0)}`;
}

addEventListener("keydown", (e) => { if (e.code === "F3") { e.preventDefault(); panel.hidden = !panel.hidden; } });

if (!crossOriginIsolated) {
  fail("This browser does not let threads share memory. Open the game with 'npm run dev' or 'npm run preview' on localhost.");
} else {
  const problem = (e: unknown) => fail(`The game has stopped: ${e instanceof Error ? e.message : String(e)}`);
  try {
    new Game(canvas, readSettings(location.search, navigator.hardwareConcurrency), showStats, problem).run().catch(problem);
  } catch (e) { problem(e); }
}
