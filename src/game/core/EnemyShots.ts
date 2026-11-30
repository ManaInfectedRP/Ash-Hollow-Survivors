import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';

/** Archer bolts: slow glowing shots (a Blitter, no rotation needed). */
const MAX = 400;

export class EnemyShots {
  private x = new Float32Array(MAX);
  private y = new Float32Array(MAX);
  private vx = new Float32Array(MAX);
  private vy = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private dmg = new Float32Array(MAX);
  private on = new Uint8Array(MAX);
  private bobs: Phaser.GameObjects.Bob[] = [];
  private cursor = 0;

  constructor(private g: GameScene) {
    const bl = g.add.blitter(0, 0, 'eshot').setDepth(DEPTH.SHOTS).setBlendMode(Phaser.BlendModes.ADD);
    for (let i = 0; i < MAX; i++) {
      const b = bl.create(0, 0);
      b.setVisible(false);
      this.bobs.push(b);
    }
  }

  fire(x: number, y: number, dx: number, dy: number, speed: number, dmg: number) {
    for (let n = 0; n < MAX; n++) {
      const i = (this.cursor + n) % MAX;
      if (this.on[i]) continue;
      this.cursor = i + 1;
      this.on[i] = 1;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = dx * speed;
      this.vy[i] = dy * speed;
      this.life[i] = 4;
      this.dmg[i] = dmg;
      this.bobs[i].setVisible(true);
      sfx.shoot();
      return;
    }
  }

  clear() {
    for (let i = 0; i < MAX; i++) if (this.on[i]) this.kill(i);
  }

  /** frost nova and the like wipe shots inside the radius */
  clearIn(x: number, y: number, r: number) {
    for (let i = 0; i < MAX; i++) if (this.on[i] && (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2 < r * r) this.kill(i);
  }

  private kill(i: number) {
    this.on[i] = 0;
    this.bobs[i].setVisible(false);
  }

  update(dt: number) {
    const p = this.g.player;
    for (let i = 0; i < MAX; i++) {
      if (!this.on[i]) continue;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.kill(i);
        continue;
      }
      if ((this.x[i] - p.x) ** 2 + (this.y[i] - p.y) ** 2 < (p.radius + 3) ** 2 && !this.g.attract) {
        p.hurt(this.dmg[i]);
        this.kill(i);
        continue;
      }
      const b = this.bobs[i];
      b.x = this.x[i] - 5;
      b.y = this.y[i] - 5;
    }
  }
}
