import Phaser from 'phaser';
import { CELL, DEPTH } from '../constants';
import { ENEMIES, enemyIndex, type EnemyDef } from '../data/enemies';
import type { GameScene } from '../scenes/GameScene';
import { DIR_GOAL, FDX, FDY } from './FlowField';


/** Bob with its frame writable (typed protected in Phaser's d.ts, but a plain field at runtime). */
export type BobX = Omit<Phaser.GameObjects.Bob, 'frame'> & { frame: Phaser.Textures.Frame };
/**
 * The horde: up to MAX enemies in structure-of-arrays typed arrays (no per-enemy objects).
 *
 * - Movement: each enemy reads the flow-field direction of its cell, steers its velocity toward it,
 *   is pushed apart from its neighbours (spatial hash, capped checks) and slides along obstacles.
 * - Spatial hash: rebuilt every frame (linked lists in typed arrays) – used for separation and for
 *   every spell's hit query.
 * - Rendering: one Phaser Blitter per enemy sheet, one Bob per enemy. Off-screen bobs get alpha 0,
 *   which the Blitter skips, so only what's on screen is drawn.
 */
export const MAX_ENEMIES = 50000;
const HC = 24; // spatial hash cell (px)
const HW = 256; // hash window in cells (6144px square around the player)
export const F_ELITE = 1;
export const F_STRAIGHT = 2;
/** the Gilded Wanderer: flees, never hurts, drops a fortune */
export const F_GILDED = 4;
/** Ember Bearer: every 10,000th spawned enemy glows and carries an Ember Shard */
export const F_BEARER = 8;
export const BEARER_EVERY = 10000;
const MAX_BEARERS = 3;

const TINT_ELITE = 0xffcf6a;
const TINT_FROST = 0x8fd0ff;
const TINT_ROOT = 0x9ab070;
const TINT_PLAGUE = 0xb8e070;
const TINT_HIT = 0xff7070;

interface TypeRt {
  def: EnemyDef;
  blitter: Phaser.GameObjects.Blitter;
  pool: BobX[];
  walk: Phaser.Textures.Frame[];
  hurt: Phaser.Textures.Frame;
  dead: Phaser.Textures.Frame;
  fw: number;
  fh: number;
}

export class Horde {
  readonly x = new Float32Array(MAX_ENEMIES);
  readonly y = new Float32Array(MAX_ENEMIES);
  readonly vx = new Float32Array(MAX_ENEMIES);
  readonly vy = new Float32Array(MAX_ENEMIES);
  readonly kx = new Float32Array(MAX_ENEMIES);
  readonly ky = new Float32Array(MAX_ENEMIES);
  readonly hp = new Float32Array(MAX_ENEMIES);
  readonly maxHp = new Float32Array(MAX_ENEMIES);
  readonly r = new Float32Array(MAX_ENEMIES);
  readonly dmgMul = new Float32Array(MAX_ENEMIES);
  readonly flash = new Float32Array(MAX_ENEMIES);
  readonly freeze = new Float32Array(MAX_ENEMIES);
  /** the hold is roots / an iron trap rather than ice (only changes the tint) */
  readonly rooted = new Uint8Array(MAX_ENEMIES);
  /** seconds of the Plague Doctor's contagion left (0 = healthy; only changes the tint here) */
  readonly infect = new Float32Array(MAX_ENEMIES);
  readonly anim = new Float32Array(MAX_ENEMIES);
  readonly timer = new Float32Array(MAX_ENEMIES);
  /** game time until which orbiting blades / aura can't hit this enemy again */
  readonly orbitT = new Float32Array(MAX_ENEMIES);
  /** game time until which Aegis Ward shields can't bash it again */
  readonly shieldT = new Float32Array(MAX_ENEMIES);
  /** id of the last nova / shockwave that hit it */
  readonly stamp = new Uint32Array(MAX_ENEMIES);
  /** 1 = nothing solid between it and the player (last check) */
  private los = new Uint8Array(MAX_ENEMIES);
  readonly type = new Uint8Array(MAX_ENEMIES);
  /** 0 free, 1 alive, 2 dying */
  readonly state = new Uint8Array(MAX_ENEMIES);
  readonly flags = new Uint8Array(MAX_ENEMIES);
  private tintNow = new Uint32Array(MAX_ENEMIES);
  private bobs: (BobX | null)[] = new Array(MAX_ENEMIES).fill(null);

  /** dense list of used slots (alive + dying) */
  private active = new Int32Array(MAX_ENEMIES);
  private pos = new Int32Array(MAX_ENEMIES);
  count = 0;
  /** alive (state 1) */
  alive = 0;
  private freeList = new Int32Array(MAX_ENEMIES);
  private freeTop = MAX_ENEMIES;

  // spatial hash
  private head = new Int32Array(HW * HW);
  private next = new Int32Array(MAX_ENEMIES);
  private hx0 = 0;
  private hy0 = 0;
  /** query result buffers (a second one for nested queries, e.g. chain lightning) */
  readonly buf = new Int32Array(MAX_ENEMIES);
  readonly buf2 = new Int32Array(MAX_ENEMIES);

  readonly types: TypeRt[];
  private frameNo = 0;

  constructor(private g: GameScene) {
    for (let i = 0; i < MAX_ENEMIES; i++) this.freeList[i] = MAX_ENEMIES - 1 - i;
    this.types = ENEMIES.map((def) => {
      const blitter = g.add.blitter(0, 0, def.key).setDepth(DEPTH.ENEMY);
      const tex = g.textures.get(def.key);
      const walk = ['walk0', 'walk1', 'walk2', 'walk3'].map((n) => tex.get(n));
      return { def, blitter, pool: [], walk, hurt: tex.get('hurt'), dead: tex.get('dead'), fw: walk[0].width, fh: walk[0].height };
    });
  }

  private readonly bearerType = enemyIndex('bearer');
  /** spawn count at which the next Ember Bearer is due (the first plain enemy from then on becomes one) */
  private bearerDue = BEARER_EVERY;
  /** enemies spawned this run (every BEARER_EVERY-th becomes an Ember Bearer) */
  spawned = 0;
  /** Ember Bearers alive */
  bearers = 0;

  get free() {
    return this.freeTop;
  }

  spawn(t: number, x: number, y: number, hpMul: number, flags = 0, speedMul = 1): number {
    if (this.freeTop === 0) return -1;
    const i = this.freeList[--this.freeTop];
    this.spawned++;
    // an Ember Bearer takes the place of a plain enemy, with its own (burning) sheet
    // due, rather than exactly the 10,000th: an elite or a boss's minion there doesn't skip a whole round
    const bearer = this.spawned >= this.bearerDue && !this.g.attract && !(flags & ~F_STRAIGHT) && this.bearers < MAX_BEARERS;
    if (bearer) {
      this.bearerDue = this.spawned + BEARER_EVERY;
      t = this.bearerType;
      flags = F_BEARER;
    }
    const rt = this.types[t];
    const d = rt.def;
    const elite = flags & F_ELITE;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = this.vy[i] = this.kx[i] = this.ky[i] = 0;
    this.hp[i] = this.maxHp[i] = d.hp * hpMul * (elite ? 25 : 1);
    this.r[i] = d.r * (elite ? 1.2 : 1);
    this.dmgMul[i] = (elite ? 1.5 : 1) * speedMul;
    this.flash[i] = this.freeze[i] = this.rooted[i] = this.infect[i] = 0;
    this.anim[i] = Math.random() * 4;
    this.timer[i] = 2 + Math.random() * 3;
    this.orbitT[i] = 0;
    this.shieldT[i] = 0;
    this.stamp[i] = 0;
    this.los[i] = 0;
    this.type[i] = t;
    this.state[i] = 1;
    this.flags[i] = flags;
    let bob = rt.pool.pop();
    if (!bob) bob = rt.blitter.create(0, 0, rt.walk[0]) as unknown as BobX;
    else bob.setVisible(true);
    bob.frame = rt.walk[0];
    bob.alpha = 0;
    const tint = elite ? TINT_ELITE : 0xffffff;
    bob.tint = tint;
    this.tintNow[i] = tint;
    this.bobs[i] = bob;
    this.pos[i] = this.count;
    this.active[this.count++] = i;
    this.alive++;
    if (flags & F_STRAIGHT) this.timer[i] = 12;
    if (bearer) {
      this.hp[i] = this.maxHp[i] = this.hp[i] * 8;
      this.bearers++;
      this.g.incursions.trackBearer(i);
    }
    return i;
  }

  private release(i: number) {
    const bob = this.bobs[i]!;
    bob.setVisible(false);
    this.types[this.type[i]].pool.push(bob);
    this.bobs[i] = null;
    if (this.state[i] === 1) this.alive--;
    this.state[i] = 0;
    const p = this.pos[i];
    const last = this.active[--this.count];
    this.active[p] = last;
    this.pos[last] = p;
    this.freeList[this.freeTop++] = i;
  }

  /** hold an enemy in place (roots, traps): like a freeze, with an earthy tint */
  root(i: number, t: number) {
    if (this.state[i] !== 1) return;
    if (this.freeze[i] < t) this.freeze[i] = t;
    this.rooted[i] = 1;
  }

  /** Apply damage; returns true when it killed. `src` indexes the damage-by-spell stats. */
  damage(i: number, dmg: number, src: number, kx = 0, ky = 0) {
    if (this.state[i] !== 1) return false;
    const dealt = Math.min(dmg, this.hp[i]);
    this.hp[i] -= dmg;
    this.g.stats.add(src, dealt);
    this.g.dmgNums.enemy(this.x[i], this.y[i] - this.types[this.type[i]].def.hh - 3, dmg, 40);
    this.flash[i] = 0.09;
    const heavy = this.types[this.type[i]].def.heavy ?? 0;
    const k = (this.flags[i] & (F_ELITE | F_GILDED | F_BEARER) ? 0.2 : 1) * (1 - heavy);
    this.kx[i] += kx * k;
    this.ky[i] += ky * k;
    if (this.hp[i] <= 0) {
      this.kill(i);
      return true;
    }
    return false;
  }

  kill(i: number, silent = false) {
    if (this.state[i] !== 1) return;
    this.state[i] = 2;
    this.alive--;
    if (this.flags[i] & F_BEARER) this.bearers--;
    this.timer[i] = 0.35;
    const rt = this.types[this.type[i]];
    const bob = this.bobs[i]!;
    bob.frame = rt.dead;
    if (!silent) this.g.onEnemyKilled(i, rt.def);
  }

  /** kill every enemy standing (the cheat menu); returns how many */
  killAll() {
    let n = 0;
    for (let k = this.count - 1; k >= 0; k--) {
      const i = this.active[k];
      if (this.state[i] === 1 && !(this.flags[i] & F_BEARER)) {
        this.kill(i);
        n++;
      }
    }
    return n;
  }

  /** remove everything (run reset) */
  clear() {
    for (let k = this.count - 1; k >= 0; k--) this.release(this.active[k]);
  }

  // ------------------------------------------------------------------ spatial hash

  private buildHash(px: number, py: number) {
    this.hx0 = Math.floor(px / HC) * HC - (HW / 2) * HC;
    this.hy0 = Math.floor(py / HC) * HC - (HW / 2) * HC;
    const head = this.head;
    head.fill(-1);
    const { x, y, state, next, active } = this;
    const hx0 = this.hx0;
    const hy0 = this.hy0;
    for (let k = 0; k < this.count; k++) {
      const i = active[k];
      if (state[i] !== 1) continue;
      let cx = Math.floor((x[i] - hx0) / HC);
      let cy = Math.floor((y[i] - hy0) / HC);
      cx = cx < 0 ? 0 : cx >= HW ? HW - 1 : cx;
      cy = cy < 0 ? 0 : cy >= HW ? HW - 1 : cy;
      const c = cy * HW + cx;
      next[i] = head[c];
      head[c] = i;
    }
  }

  /** Alive enemies whose body overlaps the circle; ids are written to `out`, returns the count. */
  query(px: number, py: number, rad: number, out: Int32Array = this.buf, max = MAX_ENEMIES) {
    const pad = rad + 14;
    const c0x = Math.max(0, Math.floor((px - pad - this.hx0) / HC));
    const c1x = Math.min(HW - 1, Math.floor((px + pad - this.hx0) / HC));
    const c0y = Math.max(0, Math.floor((py - pad - this.hy0) / HC));
    const c1y = Math.min(HW - 1, Math.floor((py + pad - this.hy0) / HC));
    const { x, y, r, state, next, head } = this;
    let n = 0;
    for (let cy = c0y; cy <= c1y; cy++)
      for (let cx = c0x; cx <= c1x; cx++)
        for (let j = head[cy * HW + cx]; j !== -1; j = next[j]) {
          if (state[j] !== 1) continue;
          const dx = x[j] - px;
          const dy = y[j] - py;
          const lim = rad + r[j];
          if (dx * dx + dy * dy <= lim * lim) {
            out[n++] = j;
            if (n >= max) return n;
          }
        }
    return n;
  }

  /** nearest alive enemy within maxR (or -1) */
  nearest(px: number, py: number, maxR: number) {
    for (let rad = 80; ; rad = Math.min(maxR, rad * 2)) {
      const n = this.query(px, py, rad, this.buf2);
      if (n > 0) {
        let best = -1;
        let bd = Infinity;
        for (let k = 0; k < n; k++) {
          const j = this.buf2[k];
          const d = (this.x[j] - px) ** 2 + (this.y[j] - py) ** 2;
          if (d < bd) {
            bd = d;
            best = j;
          }
        }
        return best;
      }
      if (rad >= maxR) return -1;
    }
  }

  /** up to k nearest alive enemies within maxR, nearest first */
  nearestK(px: number, py: number, maxR: number, k: number, out: number[]) {
    out.length = 0;
    const n = this.query(px, py, maxR, this.buf2);
    if (!n) return out;
    const buf = this.buf2;
    const { x, y } = this;
    const taken = new Set<number>();
    for (let s = 0; s < k && s < n; s++) {
      let best = -1;
      let bd = Infinity;
      for (let q = 0; q < n; q++) {
        const j = buf[q];
        if (taken.has(j)) continue;
        const d = (x[j] - px) ** 2 + (y[j] - py) ** 2;
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      if (best < 0) break;
      taken.add(best);
      out.push(best);
    }
    return out;
  }

  /** a random alive enemy inside the rectangle (or -1) */
  randomIn(view: Phaser.Geom.Rectangle) {
    if (!this.alive) return -1;
    for (let tries = 0; tries < 24; tries++) {
      const i = this.active[Math.floor(Math.random() * this.count)];
      if (this.state[i] === 1 && view.contains(this.x[i], this.y[i])) return i;
    }
    return -1;
  }

  // ------------------------------------------------------------------ simulation

  /** true when no solid flow-field cell lies on the segment (sampled every 10px) */
  private lineClear(x0: number, y0: number, x1: number, y1: number, d: number) {
    const f = this.g.field;
    const n = f.n;
    const blk = f.blocked;
    const steps = Math.ceil(d / 10);
    const sx = (x1 - x0) / steps;
    const sy = (y1 - y0) / steps;
    let x = x0;
    let y = y0;
    for (let s = 1; s < steps; s++) {
      x += sx;
      y += sy;
      const gx = Math.floor(x / CELL) - f.ox;
      const gy = Math.floor(y / CELL) - f.oy;
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) return false;
      if (blk[gy * n + gx]) return false;
    }
    return true;
  }

  update(dt: number, time: number) {
    const g = this.g;
    const p = g.player;
    const px = p.x;
    const py = p.y;
    this.frameNo++;
    this.buildHash(px, py);

    const field = g.field;
    const N = field.n;
    const fox = field.ox;
    const foy = field.oy;
    const fdir = field.dir;
    const fblk = field.blocked;
    const view = g.cameras.main.worldView;
    const vx0 = view.x - 40;
    const vy0 = view.y - 40;
    const vx1 = view.right + 40;
    const vy1 = view.bottom + 60;
    const halfDiag = Math.hypot(view.width, view.height) / 2;
    // a bigger horde spreads further: don't recycle the outer ranks of a 15000 crowd
    const farR = halfDiag + 300 + Math.min(900, this.alive * 0.045);
    // line-of-sight checks get rarer per enemy as the horde grows (same total cost)
    const losEvery = this.alive > 25000 ? 48 : this.alive > 9000 ? 24 : 12;
    const farR2 = farR * farR;
    const pr = p.radius;
    const harmless = g.attract || p.dead;

    const { x, y, vx, vy, kx, ky, r, state, flags, type, flash, freeze, anim, timer, head, next, tintNow, los } = this;
    const hx0 = this.hx0;
    const hy0 = this.hy0;
    const steer = Math.min(1, 7 * dt);
    const kdecay = Math.pow(0.0008, dt); // knockback fades fast
    let touchDmg = 0;

    for (let k = this.count - 1; k >= 0; k--) {
      const i = this.active[k];
      const rt = this.types[type[i]];
      const def = rt.def;
      const bob = this.bobs[i]!;

      if (state[i] === 2) {
        timer[i] -= dt;
        if (timer[i] <= 0) {
          this.release(i);
          continue;
        }
        const a = Math.min(1, timer[i] / 0.25);
        const on = x[i] > vx0 && x[i] < vx1 && y[i] > vy0 && y[i] < vy1;
        bob.alpha = on ? a : 0;
        continue;
      }

      let ex = x[i];
      let ey = y[i];
      const dx = px - ex;
      const dy = py - ey;
      const d2 = dx * dx + dy * dy;
      const fl = flags[i];

      if (fl & F_STRAIGHT) {
        // swarm members fly a fixed line and vanish
        timer[i] -= dt;
        if (timer[i] <= 0 && (ex < vx0 || ex > vx1 || ey < vy0 || ey > vy1)) {
          state[i] = 1;
          this.release(i);
          continue;
        }
      } else if (d2 > farR2 && !(fl & F_GILDED)) {
        // left far behind: reappear on the opposite side, ahead of the player (in the Deep: down the tunnel)
        if (g.deep) {
          const pt = g.deep.spawnPoint();
          if (pt) {
            x[i] = pt[0];
            y[i] = pt[1];
            vx[i] = vy[i] = 0;
          }
          continue;
        }
        const d = Math.sqrt(d2);
        const nx = px + (dx / d) * (halfDiag + 50) + (Math.random() - 0.5) * 80;
        const ny = py + (dy / d) * (halfDiag + 50) + (Math.random() - 0.5) * 80;
        if (def.fly || !field.blockedAt(nx, ny)) {
          x[i] = nx;
          y[i] = ny;
          vx[i] = vy[i] = 0;
        }
        continue;
      }

      if (flash[i] > 0) flash[i] -= dt;
      const frozen = freeze[i] > 0;
      let spd = 0;
      if (frozen) {
        freeze[i] -= dt;
        if (freeze[i] <= 0) this.rooted[i] = 0;
        vx[i] *= 0.5;
        vy[i] *= 0.5;
      } else if (!(fl & F_STRAIGHT)) {
        const d = Math.sqrt(d2) || 1;
        let ux = dx / d;
        let uy = dy / d;
        if (!def.fly && d > 36) {
          const gx = Math.floor(ex / CELL) - fox;
          const gy = Math.floor(ey / CELL) - foy;
          // line of sight, re-checked every 12th frame (staggered): with a clear line walk straight
          // at the player, so the crowd closes in radially instead of along the field's 8 directions
          if ((i + this.frameNo) % losEvery === 0) los[i] = this.lineClear(ex, ey, px, py, d) ? 1 : 0;
          if (los[i]) {
            /* direct */
          } else if (gx >= 0 && gy >= 0 && gx < N && gy < N) {
            const di = fdir[gy * N + gx];
            if (di < DIR_GOAL) {
              ux = FDX[di];
              uy = FDY[di];
            }
          }
        }
        spd = def.speed * (fl & F_ELITE ? 1.1 : 1) * g.hordeSpeed;
        if (fl & F_GILDED) {
          // runs from you; circles away when it has some room
          if (d < 260) {
            ux = -dx / d;
            uy = -dy / d;
          } else {
            ux = -dy / d;
            uy = dx / d;
          }
          spd = def.speed * 1.15;
        } else if (def.ranged) {
          // archers hold at range and shoot
          if (d < 110) spd = -def.speed * 0.6;
          else if (d < 170) spd = 0;
          timer[i] -= dt;
          if (timer[i] <= 0 && d < 260 && !harmless) {
            timer[i] = 2.6 + Math.random() * 1.8;
            g.shots.fire(ex, ey - 4, dx / d, dy / d, 90, def.dmg);
          }
        }
        vx[i] += (ux * spd - vx[i]) * steer;
        vy[i] += (uy * spd - vy[i]) * steer;
      }

      // ---- separation: push away from up to 8 neighbours in the 3×3 hash cells
      let sx = 0;
      let sy = 0;
      const hcx = Math.floor((ex - hx0) / HC);
      const hcy = Math.floor((ey - hy0) / HC);
      // off-screen enemies separate every other frame (twice as hard) – nobody sees the difference
      const offscreen = ex < vx0 - 60 || ex > vx1 + 60 || ey < vy0 - 60 || ey > vy1 + 60;
      const sepK = offscreen ? 2 : 1;
      if (offscreen && ((i + this.frameNo) & 1) === 1) {
        /* skip this frame */
      } else if (hcx > 0 && hcy > 0 && hcx < HW - 1 && hcy < HW - 1) {
        const ri = r[i];
        let checks = 0;
        outer: for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            for (let j = head[(hcy + oy) * HW + hcx + ox]; j !== -1; j = next[j]) {
              if (j === i) continue;
              let ddx = ex - x[j];
              let ddy = ey - y[j];
              const rr = (ri + r[j]) * 0.95;
              const dd = ddx * ddx + ddy * ddy;
              if (dd < rr * rr) {
                if (dd < 0.0001) {
                  ddx = Math.random() - 0.5;
                  ddy = Math.random() - 0.5;
                }
                const dl = Math.sqrt(dd) || 0.5;
                const push = ((rr - dl) / dl) * 0.35 * sepK;
                sx += ddx * push;
                sy += ddy * push;
              }
              if (++checks >= 8) break outer;
            }
          }
        const sl = sx * sx + sy * sy;
        if (sl > 4) {
          const s = 2 / Math.sqrt(sl);
          sx *= s;
          sy *= s;
        }
      }

      let nx = ex + (vx[i] + kx[i]) * dt + sx;
      let ny = ey + (vy[i] + ky[i]) * dt + sy;
      kx[i] *= kdecay;
      ky[i] *= kdecay;

      // ---- slide along obstacles (walkers only)
      if (!def.fly) {
        let gx = Math.floor(nx / CELL) - fox;
        let gy = Math.floor(ey / CELL) - foy;
        if (gx >= 0 && gy >= 0 && gx < N && gy < N && fblk[gy * N + gx]) {
          // already inside a wall (pushed in by the crowd)? let it walk out along the field
          const cgx = Math.floor(ex / CELL) - fox;
          if (!(cgx >= 0 && cgx < N && fblk[gy * N + cgx])) nx = ex;
        }
        gx = Math.floor(nx / CELL) - fox;
        gy = Math.floor(ny / CELL) - foy;
        if (gx >= 0 && gy >= 0 && gx < N && gy < N && fblk[gy * N + gx]) {
          const cgy = Math.floor(ey / CELL) - foy;
          if (!(cgy >= 0 && cgy < N && fblk[cgy * N + gx])) ny = ey;
        }
      }

      // ---- the player: crowd around them, contact damage
      const pdx = nx - px;
      const pdy = ny - py;
      const pd2 = pdx * pdx + pdy * pdy;
      const minD = pr + r[i];
      if (pd2 < minD * minD) {
        if (!frozen) touchDmg = Math.max(touchDmg, def.dmg * this.dmgMul[i]);
        const pd = Math.sqrt(pd2) || 1;
        const push = minD * 0.75 - pd;
        if (push > 0) {
          nx += (pdx / pd) * push * 0.5;
          ny += (pdy / pd) * push * 0.5;
        }
      }
      ex = nx;
      ey = ny;
      x[i] = ex;
      y[i] = ey;

      // ---- draw (off-screen bobs are skipped by the Blitter via alpha 0)
      if (ex < vx0 || ex > vx1 || ey < vy0 || ey > vy1) {
        if (bob.alpha !== 0) bob.alpha = 0;
        continue;
      }
      if (bob.alpha !== 1) bob.alpha = 1;
      let fr: Phaser.Textures.Frame;
      if (flash[i] > 0) fr = rt.hurt;
      else {
        if (!frozen) anim[i] += dt * (3 + Math.abs(spd) * 0.09);
        fr = rt.walk[(anim[i] | 0) & 3];
      }
      if (bob.frame !== fr) bob.frame = fr;
      const tint = frozen ? (this.rooted[i] ? TINT_ROOT : TINT_FROST) : flash[i] > 0 ? TINT_HIT : fl & (F_ELITE | F_GILDED) ? TINT_ELITE : this.infect[i] > 0 ? TINT_PLAGUE : 0xffffff;
      if (tintNow[i] !== tint) {
        bob.tint = tint;
        tintNow[i] = tint;
      }
      const vxi = vx[i];
      if (vxi < -2) bob.flipX = true;
      else if (vxi > 2) bob.flipX = false;
      bob.x = Math.round(ex - rt.fw / 2);
      bob.y = Math.round(ey + def.hh - rt.fh);
    }

    if (touchDmg > 0 && !harmless) p.hurt(touchDmg);
    void time;
  }
}
