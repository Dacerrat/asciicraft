import type { Input } from "./input.ts";

const SPEED = 12, FAST_SPEED = 60, TURN = 0.0025, LIMIT = 1.55;

/** Free camera for looking at the world. The player with gravity will replace it. */
export class Flight {
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0;

  move(input: Input, seconds: number) {
    const turn = input.takeTurn();
    this.yaw += turn.x * TURN;
    this.pitch = Math.max(-LIMIT, Math.min(LIMIT, this.pitch - turn.y * TURN));
    const ahead = input.axis("KeyW", "KeyS"), side = input.axis("KeyD", "KeyA"), up = input.axis("Space", "ShiftLeft");
    const length = Math.hypot(ahead, side, up);
    if (!length) return;
    const step = ((input.pressed("KeyE") ? FAST_SPEED : SPEED) * seconds) / length;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.x += (s * ahead + c * side) * step;
    this.z += (-c * ahead + s * side) * step;
    this.y = Math.max(1, Math.min(250, this.y + up * step));
  }
}
