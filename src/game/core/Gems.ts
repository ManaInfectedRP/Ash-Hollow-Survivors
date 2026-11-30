import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';


/** Bob with its frame writable (typed protected in Phaser's d.ts, but a plain field at runtime). */
export type BobX = Omit<Phaser.GameObjects.Bob, 'frame'> & { frame: Phaser.Textures.Frame };
/**
 * XP gems, same typed-array + Blitter approach as the horde. When too many lie around, new drops are
 * merged into one big red gem (so a 5000-kill screen never means 5000 gems).
 */
const MAX = 4500;
const MERGE_AT = MAX - 200;

export class Gems {
  private x = new Float32Array(MAX);
  private y = new Float32Array(MAX);
  private v = new Float32Array(MAX);
  private val = new Float32Array(MAX);
  /** 0 free, 1 lying, 2 flying to the player */
  private st = new Uint8Array(MAX);
  /** 0 = XP gem, 1 = gold coin */
  private kind = new Uint8Array(MAX);
  private bobs: BobX[] = [];
  private frames: Phaser.Textures.Frame[];
  private blitter: Phaser.GameObjects.Blitter;
  private active = new Int32Array(MAX);
  private pos = new Int32Array(MAX);
  private count = 0;
  private freeList = new Int32Array(MAX);
  private freeTop = MAX;
  private bank = -1;
  private t = 0;

  constructor(private g: GameScene) {
    this.blitter = g.add.blitter(0, 0, 'gems').setDepth(DEPTH.GEMS);
    const tex = g.textures.get('gems');
    this.frames = ['g0', 'g1', 'g2', 'coin'].map((n) => tex.get(n));
    for (let i = 0; i < MAX; i++) {
      this.freeList[i] = MAX - 1 - i;
      const b = this.blitter.create(0, 0, this.frames[0]) as unknown as BobX;
      b.setVisible(false);
      this.bobs.push(b);
    }
  }

  get size() {
    return this.count;
  }

  private frameFor(v: number) {
    return this.frames[v >= 25 ? 2 : v >= 5 ? 1 : 0];
  }

  /** a gold coin worth `value` (never merged: if the floor is full it is paid out at once) */
  coin(x: number, y: number, value: number) {
    if (this.freeTop === 0) {
      this.g.collectGold(value);
      return;
    }
    const i = this.spawn(x, y, value);
    this.kind[i] = 1;
    this.bobs[i].frame = this.frames[3];
  }

  add(x: number, y: number, value: number) {
    if (this.count >= MERGE_AT || this.freeTop === 0) {
      if (this.bank >= 0 && this.st[this.bank] !== 0) {
        this.val[this.bank] += value;
        this.bobs[this.bank].frame = this.frames[2];
        return;
      }
      if (this.freeTop === 0) return;
      this.bank = this.spawn(x, y, value);
      this.bobs[this.bank].frame = this.frames[2];
      return;
    }
    this.spawn(x, y, value);
  }

  private spawn(x: number, y: number, value: number) {
    const i = this.freeList[--this.freeTop];
    this.x[i] = x;
    this.y[i] = y;
    this.v[i] = 0;
    this.val[i] = value;
    this.st[i] = 1;
    this.kind[i] = 0;
    const b = this.bobs[i];
    b.frame = this.frameFor(value);
    b.setVisible(true);
    this.pos[i] = this.count;
    this.active[this.count++] = i;
    return i;
  }

  private release(i: number) {
    this.st[i] = 0;
    this.bobs[i].setVisible(false);
    if (i === this.bank) this.bank = -1;
    const p = this.pos[i];
    const last = this.active[--this.count];
    this.active[p] = last;
    this.pos[last] = p;
    this.freeList[this.freeTop++] = i;
  }

  /** every gem on the map flies to the player */
  vacuum() {
    for (let k = 0; k < this.count; k++) this.st[this.active[k]] = 2;
  }

  clear() {
    for (let k = this.count - 1; k >= 0; k--) this.release(this.active[k]);
  }

  update(dt: number) {
    this.t += dt;
    const p = this.g.player;
    const px = p.x;
    const py = p.y;
    const mr = p.stats.magnet;
    const mr2 = mr * mr;
    const view = this.g.cameras.main.worldView;
    const vx0 = view.x - 8;
    const vy0 = view.y - 8;
    const vx1 = view.right + 8;
    const vy1 = view.bottom + 8;
    const { x, y, v, st, val, bobs } = this;
    for (let k = this.count - 1; k >= 0; k--) {
      const i = this.active[k];
      const dx = px - x[i];
      const dy = py - y[i];
      const d2 = dx * dx + dy * dy;
      if (st[i] === 1 && d2 < mr2 && !p.dead) {
        st[i] = 2;
        v[i] = -60; // a little hop away first, like a pull starting
      }
      if (st[i] === 2) {
        const d = Math.sqrt(d2) || 1;
        v[i] = Math.min(520, v[i] + 900 * dt);
        const step = Math.min(d, v[i] * dt);
        x[i] += (dx / d) * step;
        y[i] += (dy / d) * step;
        if (d < 8 && !p.dead) {
          if (this.kind[i]) this.g.collectGold(val[i]);
          else {
            p.gainXp(val[i]);
            sfx.gem();
          }
          this.release(i);
          continue;
        }
      }
      const b = bobs[i];
      if (x[i] < vx0 || x[i] > vx1 || y[i] < vy0 || y[i] > vy1) {
        if (b.alpha !== 0) b.alpha = 0;
        continue;
      }
      if (b.alpha !== 1) b.alpha = 1;
      b.x = Math.round(x[i] - 5);
      b.y = Math.round(y[i] - 8 + (st[i] === 1 ? Math.sin(this.t * 4 + i) * 1.5 : 0));
    }
  }
}
