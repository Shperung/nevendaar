import { Container, FillGradient, Graphics, Text } from 'pixi.js';
import { TILE_H, TILE_W, UNIT_HEIGHT } from '../config';

/** Effect lifetime and the final part of it spent fading out (ms). */
const LIFE = 1500;
const FADE = 600;
const GOLD = 0xf0dca0;
const COLUMN = { w: 56, h: UNIT_HEIGHT * 2 };

/**
 * Placeholder level-up effect in the world layer: a ground ring widening around the hero, a pale
 * gold light column (additive) and a rising «Новий рівень!» caption. Follows the hero, then
 * destroys itself.
 */
export class LevelUpFx extends Container {
  private age = 0;
  private readonly ring = new Graphics({ blendMode: 'add' });
  private readonly caption = new Text({
    text: 'Новий рівень!',
    resolution: window.devicePixelRatio,
    anchor: { x: 0.5, y: 1 },
    style: {
      fontSize: 18,
      fill: GOLD,
      fontFamily: 'Georgia, serif',
      fontWeight: 'bold',
      stroke: { color: 0x000000, width: 3 },
    },
  });

  constructor() {
    super({ eventMode: 'none' });
    // Vertical gradient: transparent at the top, brightest at the hero's feet.
    const fade = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(240, 220, 160, 0)' },
        { offset: 1, color: 'rgba(240, 220, 160, 0.55)' },
      ],
    });
    const column = new Graphics({ blendMode: 'add' })
      .rect(-COLUMN.w / 2, -COLUMN.h, COLUMN.w, COLUMN.h)
      .fill(fade);
    this.addChild(this.ring, column, this.caption);
  }

  /** Advances by `dtMs` and moves to the hero's feet (world screen pixels); false once finished. */
  update(dtMs: number, heroScreen: { x: number; y: number }): boolean {
    this.age += dtMs;
    if (this.age >= LIFE) {
      this.destroy({ children: true });
      return false;
    }
    const t = this.age / LIFE;
    this.position.set(heroScreen.x, heroScreen.y);
    // Just in front of the hero (render.ts sorts by screen y).
    this.zIndex = heroScreen.y + 1;
    this.alpha = Math.min(1, (LIFE - this.age) / FADE);
    // Iso ellipse 2:1 like a tile, widening from a third of a tile to a full one.
    const r = (TILE_W / 2) * (0.35 + 0.65 * t);
    this.ring
      .clear()
      .ellipse(0, 0, r, (r * TILE_H) / TILE_W)
      .stroke({ color: GOLD, width: 3, alpha: 0.8 * (1 - t) });
    this.caption.y = -UNIT_HEIGHT - 10 - 40 * t;
    return true;
  }
}
