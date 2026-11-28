import { Graphics } from 'pixi.js';

/** Black screen over the game area for map transitions: fade out, switch, fade in. */
export class Fade extends Graphics {
  private from = 0;
  private to = 0;
  private duration = 0;
  private age = 0;

  constructor() {
    // Larger than any screen; the side panel is drawn above it.
    super({ eventMode: 'none', alpha: 0 });
    this.rect(0, 0, 1e5, 1e5).fill(0x000000);
  }

  fadeOut(sec: number): void {
    this.start(1, sec);
  }

  fadeIn(sec: number): void {
    this.start(0, sec);
  }

  /** Advances by `dtMs`; true once the current fade has finished. */
  update(dtMs: number): boolean {
    this.age += dtMs / 1000;
    const t = this.duration > 0 ? Math.min(1, this.age / this.duration) : 1;
    this.alpha = this.from + (this.to - this.from) * t;
    return t >= 1;
  }

  private start(to: number, sec: number): void {
    this.from = this.alpha;
    this.to = to;
    this.duration = sec;
    this.age = 0;
  }
}
