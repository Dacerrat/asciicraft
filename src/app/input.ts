/** Keyboard and mouse. Keys are named by their position, so they work on any keyboard layout. */
export class Input {
  private readonly down = new Set<string>();
  private turnX = 0; private turnY = 0;

  constructor(target: HTMLElement) {
    target.addEventListener("click", () => { void Promise.resolve(target.requestPointerLock()).catch(() => {}); });
    document.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement !== target) return;
      this.turnX += e.movementX; this.turnY += e.movementY;
    });
    addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space") e.preventDefault();
      this.down.add(e.code);
    });
    addEventListener("keyup", (e) => this.down.delete(e.code));
    addEventListener("blur", () => this.down.clear());
  }

  /** 1, 0 or -1 depending on which of two keys is pressed. */
  axis(positive: string, negative: string) { return Number(this.down.has(positive)) - Number(this.down.has(negative)); }
  pressed(code: string) { return this.down.has(code); }

  /** Mouse movement since the last call, in pixels. */
  takeTurn() {
    const turn = { x: this.turnX, y: this.turnY };
    this.turnX = this.turnY = 0;
    return turn;
  }
}
