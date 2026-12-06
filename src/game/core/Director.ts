import { RUN_SECONDS } from '../constants';
import { BOSSES } from '../data/bosses';
import { ENEMIES, WAVES, enemyIndex } from '../data/enemies';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';
import { F_ELITE, F_STRAIGHT, MAX_ENEMIES } from './Horde';
import type { IncursionKind } from './Incursions';
import { DEEP_HORDE } from '../deep/Deep';
import { DEEP_OPEN } from '../deep/defs';

/** the events that fit in a tunnel */
const DEEP_EVENTS: RandomEvent[] = ['encircle', 'portal', 'shrine'];

export type RandomEvent = 'encircle' | 'swarm' | Exclude<IncursionKind, 'bearer'>;

/** the random event list: relative weights; `unique` ones never overlap themselves */
export const EVENTS: { id: RandomEvent; w: number; unique?: boolean }[] = [
  { id: 'encircle', w: 1 },
  { id: 'swarm', w: 1 },
  { id: 'portal', w: 1 },
  { id: 'rift', w: 1 },
  { id: 'shrine', w: 0.8, unique: true },
  { id: 'bloodmoon', w: 0.6, unique: true },
  { id: 'gilded', w: 0.6, unique: true },
  // fuel for the Ashen Deep's cart (only while the Deep is open)
  { id: 'brimstone', w: DEEP_OPEN ? 0.7 : 0, unique: true },
];

/**
 * Pacing: keeps the horde at the wave's target size (thousands from minute 3 on), spawning just
 * outside the screen – more of them ahead of where the player is heading – and fires the events:
 * encirclements, wisp swarms that sweep across the screen, golden elites and the bosses.
 */
export class Director {
  t: number;
  hpMul = 1;
  target = 0;
  private acc = 0;
  private nextElite: number;
  /** next random event (one timer, one weighted roll) */
  private nextEvent: number;
  private lastEvent: RandomEvent | null = null;
  private bossIdx = 0;
  private pools: { idx: number; w: number }[][];

  constructor(
    private g: GameScene,
    t0 = 0,
  ) {
    this.t = t0;
    this.nextElite = Math.max(45, t0 + 20);
    this.nextEvent = Math.max(50, t0 + 20) + Math.random() * 15;
    while (this.bossIdx < BOSSES.length && BOSSES[this.bossIdx].at <= t0) this.bossIdx++;
    this.pools = WAVES.map((w) => w.pool.map(([id, wt]) => ({ idx: enemyIndex(id), w: wt })));
  }

  private wave() {
    return Math.min(WAVES.length - 1, Math.floor(this.t / 60));
  }

  /** the toughest kind in the current wave's pool (golden elites, the Deep's vein guardians) */
  toughest() {
    const pool = this.pools[this.wave()];
    return pool.reduce((a, b) => (ENEMIES[b.idx].hp > ENEMIES[a.idx].hp ? b : a)).idx;
  }

  pickType(m = this.wave()) {
    const pool = this.pools[m];
    let r = Math.random() * pool.reduce((a, b) => a + b.w, 0);
    for (const p of pool) if ((r -= p.w) <= 0) return p.idx;
    return pool[0].idx;
  }

  /** a point just outside the view; biased ahead of the player's heading */
  ringPoint(extra = 0): [number, number] | null {
    const g = this.g;
    if (g.deep) return g.deep.spawnPoint(extra);
    const p = g.player;
    const v = g.cameras.main.worldView;
    const R = Math.hypot(v.width, v.height) / 2 + 24 + extra;
    for (let tries = 0; tries < 5; tries++) {
      let a = Math.random() * Math.PI * 2;
      if (p.moving && Math.random() < 0.45) a = Math.atan2(p.aimY, p.aimX) + (Math.random() - 0.5) * 2;
      const rr = R + Math.random() * 90;
      const x = p.x + Math.cos(a) * rr;
      const y = p.y + Math.sin(a) * rr;
      if (!g.field.blockedAt(x, y)) return [x, y];
    }
    return null;
  }

  update(dt: number) {
    const g = this.g;
    const h = g.horde;
    this.t += dt;
    const m = this.wave();
    const w = WAVES[m];
    const nw = WAVES[Math.min(WAVES.length - 1, m + 1)];
    const f = (this.t % 60) / 60;
    const overtime = this.t > RUN_SECONDS ? 1 + (this.t - RUN_SECONDS) / 40 : 1;
    this.target = Math.min(MAX_ENEMIES - 600, (w.target + (nw.target - w.target) * f) * (g.attract ? 0.3 : g.hordeMul * (g.bloodMoon ? 1.3 : 1) * (g.endless ? 2 : 1) * (g.deep ? DEEP_HORDE : 1)));
    this.hpMul = (w.hp + (nw.hp - w.hp) * f) * overtime * (g.attract ? 1 : g.diff.hp) * (g.deep?.hpMul ?? 1);

    // ---- keep the horde topped up
    const deficit = this.target - h.alive;
    if (deficit > 0) {
      this.acc += Math.max(40, deficit * 3) * dt * (g.endless ? 2 : 1);
      let n = Math.min(Math.floor(this.acc), 160 * g.hordeMul, h.free - 50);
      this.acc -= Math.floor(this.acc);
      while (n-- > 0) {
        const pt = this.ringPoint();
        if (pt) h.spawn(this.pickType(m), pt[0], pt[1], this.hpMul);
      }
    }
    if (g.attract) return;

    // ---- events
    if (this.t >= this.nextEvent) {
      this.nextEvent = this.t + 40 + Math.random() * 30;
      this.rollEvent();
    }
    // (no stray elites while the Deep's vein guardians are up: they would count as guardians)
    if (this.t >= this.nextElite && !(g.deep && g.deep.phase !== 'ride')) {
      this.nextElite += 55;
      const pt = this.ringPoint();
      if (pt) {
        // the toughest kind in the current pool
        const pool = this.pools[m];
        const big = pool.reduce((a, b) => (ENEMIES[b.idx].hp > ENEMIES[a.idx].hp ? b : a)).idx;
        h.spawn(big, pt[0], pt[1], this.hpMul, F_ELITE);
      }
    }
    // the Deep has no schedule: its guardian waits at the vein
    if (!g.deep && this.bossIdx < BOSSES.length && this.t >= BOSSES[this.bossIdx].at) {
      const def = BOSSES[this.bossIdx++];
      const pt = this.ringPoint(-10) ?? [g.player.x + 200, g.player.y];
      g.spawnBoss(def, pt[0], pt[1]);
    }
  }

  /**
   * One timer, one roll: pick a random event from the weighted list – never the same one twice in a
   * row, and not one that can only run once while it is still going.
   */
  rollEvent() {
    const g = this.g;
    const pool = EVENTS.filter((e) => e.w > 0 && e.id !== this.lastEvent && !(e.unique && g.incursions.has(e.id as IncursionKind)) && (!g.deep || DEEP_EVENTS.includes(e.id)));
    let r = Math.random() * pool.reduce((a, e) => a + e.w, 0);
    const ev = pool.find((e) => (r -= e.w) <= 0) ?? pool[0];
    this.lastEvent = ev.id;
    if (ev.id === 'encircle') this.encircle();
    else if (ev.id === 'swarm') this.swarm();
    else g.incursions.start(ev.id);
  }

  /** a closing ring of the dead all around the player */
  encircle() {
    const g = this.g;
    const p = g.player;
    const v = g.cameras.main.worldView;
    const R = Math.hypot(v.width, v.height) / 2 + 20;
    const n = Math.min(g.horde.free - 100, Math.round((260 + this.t * 0.7) * g.hordeMul));
    const type = this.pickType();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 * 2; // two layers
      const rr = R + (i % 2) * 18;
      const x = p.x + Math.cos(a) * rr;
      const y = p.y + Math.sin(a) * rr;
      if (!g.field.blockedAt(x, y)) g.horde.spawn(type, x, y, this.hpMul);
    }
    g.banner('The dead close in');
    sfx.summon();
  }

  /** a river of wisps flying straight across the screen */
  swarm() {
    const g = this.g;
    const p = g.player;
    const v = g.cameras.main.worldView;
    const a = Math.random() * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const R = Math.hypot(v.width, v.height) / 2 + 40;
    const n = Math.min(g.horde.free - 100, 220 * g.hordeMul);
    const type = enemyIndex(Math.random() < 0.5 ? 'skywisp' : 'wraith');
    for (let i = 0; i < n; i++) {
      const off = (Math.random() - 0.5) * 140;
      const back = Math.random() * 160;
      const x = p.x - dx * (R + back) - dy * off;
      const y = p.y - dy * (R + back) + dx * off;
      const id = g.horde.spawn(type, x, y, this.hpMul * 0.6, F_STRAIGHT);
      if (id >= 0) {
        g.horde.vx[id] = dx * 120;
        g.horde.vy[id] = dy * 120;
      }
    }
    g.banner('A swarm approaches');
    sfx.roar();
  }
}
