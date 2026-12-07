import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';
import { rand } from '../rng';
import { sfx } from '../systems/Sfx';
import { F_BEARER, F_GILDED } from './Horde';
import { enemyIndex } from '../data/enemies';
import { ach } from '../achievements';
import { useDeep } from '../deep/deepMeta';

/** can the player walk to (x, y) – and not the long way round, through half the mine? */
function walkable(g: GameScene, x: number, y: number, room = 0) {
  const f = g.field;
  const w = f.walkDist(x, y);
  const d = Math.hypot(x - g.player.x, y - g.player.y);
  if (w > d * 2.5 + 80) return false;
  return !room || (!f.blockedAt(x + room, y) && !f.blockedAt(x - room, y));
}

/**
 * Somewhere dMin..dMax px from the player (squashed by `ys` up and down) to put an event, on ground
 * the player can walk to with `room` px clear either side: never in the rock, nor somewhere a wall
 * shuts off (a sealed cache, the far side of the Deep's walls). Tries nearer rings if the far ones
 * are all rock, then the mine's own rail, and at worst puts it at the player's feet.
 */
function eventSpot(g: GameScene, dMin: number, dMax: number, ys = 0.8, room = 16): [number, number] {
  const p = g.player;
  for (let shrink = 1; shrink > 0.3; shrink *= 0.65)
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(dMin, dMax) * shrink;
      const x = p.x + Math.cos(a) * d;
      const y = p.y + Math.sin(a) * d * ys;
      if (walkable(g, x, y, room)) return [x, y];
    }
  // the Deep's tunnel: along the rail, ahead or behind
  const t = g.deep?.tunnel;
  if (t) {
    const s = t.nearestS(p.x, p.y);
    for (const d of [dMax, dMin, dMin / 2])
      for (const sign of [1, -1]) {
        const q = t.pointAt(s + sign * d);
        if (walkable(g, q.x, q.y, room)) return [q.x, q.y];
      }
  }
  return [p.x, p.y];
}

/**
 * Random events that tear the world open near the player:
 *
 * - Void Portal: a purple circle spreads across the ground, then pours monsters out of it for a few
 *   seconds and collapses.
 * - Rift: 3–5 holes crack open around the player, joined by crackling chains. Each hole spits out
 *   monsters; touching a chain hurts, so the rift fences you in until it seals.
 */
interface Incursion {
  update(dt: number): boolean; // true = finished
  destroy(): void;
  /** something worth an arrow at the screen edge while it's off screen */
  target?(): { x: number; y: number; color: number } | null;
  /** only one of these at a time */
  kind?: IncursionKind;
}

const VOID = 0x8a3aff;
const VOID_LIGHT = 0xd8a8ff;
const RIFT = 0xff3a5a;

// ------------------------------------------------------------------ Void Portal
class VoidPortal implements Incursion {
  private t = 0;
  private spawned = 0;
  private acc = 0;
  private disc: Phaser.GameObjects.Image;
  private rings: Phaser.GameObjects.Image[];
  private glow: Phaser.GameObjects.Image;
  private static OPEN = 1.6;
  private static POUR = 4.5;
  private static CLOSE = 0.7;

  constructor(
    private g: GameScene,
    private x: number,
    private y: number,
    private r: number,
    private total: number,
  ) {
    this.disc = g.add.image(x, y, 'disc').setTint(VOID).setAlpha(0).setScale(0.01).setDepth(DEPTH.TELEGRAPH);
    this.rings = [0, 1, 2].map((k) =>
      g.add
        .image(x, y, 'ring')
        .setTint(k === 1 ? VOID_LIGHT : VOID)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0)
        .setDepth(DEPTH.TELEGRAPH + 1),
    );
    this.glow = g.add.image(x, y, 'glow').setTint(VOID).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(DEPTH.TELEGRAPH + 1);
    g.banner('A void portal tears open');
    sfx.vortex();
  }

  update(dt: number) {
    const g = this.g;
    this.t += dt;
    const { OPEN, POUR, CLOSE } = VoidPortal;
    let size: number;
    if (this.t < OPEN) {
      // the circle spreads, with a rumble of sparks along its edge
      const k = this.t / OPEN;
      size = 1 - (1 - k) * (1 - k);
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        g.fx.motes.emitParticleAt(this.x + Math.cos(a) * this.r * size, this.y + Math.sin(a) * this.r * size, 1);
      }
      if (this.t + dt >= OPEN) {
        g.fx.flash(this.x, this.y, 10, this.r * 1.4, VOID_LIGHT, 0.4, 0.9);
        g.fx.shake(0.25);
        sfx.summon();
      }
    } else if (this.t < OPEN + POUR) {
      size = 1;
      // pour the horde out, fastest in the middle of the window
      const k = (this.t - OPEN) / POUR;
      const rate = (this.total / POUR) * (1.4 - Math.abs(k - 0.5) * 1.6);
      this.acc += rate * dt;
      let n = Math.floor(this.acc);
      this.acc -= n;
      while (n-- > 0 && this.spawned < this.total) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * this.r * 0.85;
        const sx = this.x + Math.cos(a) * d;
        const sy = this.y + Math.sin(a) * d;
        if (g.horde.spawn(g.director.pickType(), sx, sy, g.director.hpMul) >= 0) {
          this.spawned++;
          if (this.spawned % 3 === 0) g.fx.flash(sx, sy, 2, 12, VOID_LIGHT, 0.25, 0.8);
        }
      }
    } else {
      const k = (this.t - OPEN - POUR) / CLOSE;
      size = Math.max(0, 1 - k * k);
      if (k >= 1) {
        g.fx.ring(this.x, this.y, this.r, 4, VOID_LIGHT, 0.35, 1);
        g.fx.flash(this.x, this.y, this.r * 0.8, 4, VOID, 0.3, 0.8);
        return true;
      }
    }
    const r = this.r * size;
    const pulse = 1 + Math.sin(this.t * 6) * 0.04;
    this.disc.setScale((r / 62) * pulse).setAlpha(0.32);
    this.rings[0].setScale(r / 58).setRotation(this.t * 1.5).setAlpha(0.75);
    this.rings[1].setScale((r / 58) * 0.66).setRotation(-this.t * 3).setAlpha(0.6);
    this.rings[2].setScale((r / 58) * 0.33).setRotation(this.t * 5).setAlpha(0.8);
    this.glow.setScale((r / 30) * 0.7 * pulse).setAlpha(0.45);
    return false;
  }

  destroy() {
    this.disc.destroy();
    for (const r of this.rings) r.destroy();
    this.glow.destroy();
  }
}

// ------------------------------------------------------------------ Rift
interface Hole {
  x: number;
  y: number;
  pit: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  acc: number;
}
class Rift implements Incursion {
  private t = 0;
  private holes: Hole[] = [];
  private gfx: Phaser.GameObjects.Graphics;
  private boltT = 0;
  private perHole: number;
  private static OPEN = 1.2;
  private static LIVE = 7;
  private static CLOSE = 0.6;
  private static R = 14;

  constructor(
    private g: GameScene,
    cx: number,
    cy: number,
    count: number,
    total: number,
    private dmg: number,
  ) {
    this.perHole = total / count;
    // holes on a rough ring around the player, so the chains fence them in
    const a0 = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = a0 + (i / count) * Math.PI * 2 + rand(-0.25, 0.25);
      const d = rand(120, 170);
      let x = cx + Math.cos(a) * d;
      let y = cy + Math.sin(a) * d * 0.8;
      // a hole in the rock (or behind a wall) would pour the dead out where no one can reach them
      if (!walkable(g, x, y)) [x, y] = eventSpot(g, 120, 170, 0.8, 0);
      const pit = g.add.image(x, y, 'scorch').setTint(0x200008).setScale(0.01).setDepth(DEPTH.TELEGRAPH);
      const ring = g.add.image(x, y, 'ring').setTint(RIFT).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(DEPTH.TELEGRAPH + 1);
      const glow = g.add.image(x, y, 'glow').setTint(RIFT).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(DEPTH.TELEGRAPH + 1);
      this.holes.push({ x, y, pit, ring, glow, acc: 0 });
    }
    this.gfx = g.add.graphics().setDepth(DEPTH.TELEGRAPH + 2).setBlendMode(Phaser.BlendModes.ADD);
    g.banner('The ground splits open');
    sfx.slam();
    g.fx.shake(0.35);
  }

  /** chains are live (and hurt) between open holes */
  private get chainsLive() {
    return this.t > Rift.OPEN && this.t < Rift.OPEN + Rift.LIVE;
  }

  update(dt: number) {
    const g = this.g;
    this.t += dt;
    const { OPEN, LIVE, CLOSE, R } = Rift;
    let size: number;
    if (this.t < OPEN) {
      const k = this.t / OPEN;
      size = 1 - (1 - k) * (1 - k);
      if (Math.random() < 0.5) {
        const h = this.holes[Math.floor(Math.random() * this.holes.length)];
        g.fx.smoke.emitParticleAt(h.x, h.y, 1);
      }
      if (this.t + dt >= OPEN) {
        for (const h of this.holes) g.fx.explosion(h.x, h.y, 22, 'dark', false);
        sfx.thunder();
      }
    } else if (this.t < OPEN + LIVE) {
      size = 1 + Math.sin(this.t * 7) * 0.06;
      for (const h of this.holes) {
        h.acc += (this.perHole / LIVE) * dt;
        let n = Math.floor(h.acc);
        h.acc -= n;
        while (n-- > 0) {
          const a = Math.random() * Math.PI * 2;
          const id = g.horde.spawn(g.director.pickType(), h.x + Math.cos(a) * 4, h.y + Math.sin(a) * 4, g.director.hpMul);
          if (id >= 0) {
            // they climb out flung outward a little
            g.horde.kx[id] = Math.cos(a) * 90;
            g.horde.ky[id] = Math.sin(a) * 90;
          }
        }
        if (Math.random() < 0.3) g.fx.embers.emitParticleAt(h.x + rand(-6, 6), h.y + rand(-4, 4), 1);
      }
    } else {
      const k = (this.t - OPEN - LIVE) / CLOSE;
      size = Math.max(0, 1 - k);
      if (k >= 1) {
        for (const h of this.holes) g.fx.flash(h.x, h.y, 16, 2, RIFT, 0.3, 0.8);
        return true;
      }
    }
    for (const h of this.holes) {
      h.pit.setScale((R / 22) * size).setAlpha(0.95);
      h.ring.setScale((R / 58) * 1.3 * size).setRotation(this.t * 2).setAlpha(0.8 * Math.min(1, size));
      h.glow.setScale((R / 30) * 1.6 * size).setAlpha(0.4 * Math.min(1, size));
    }
    this.drawChains(dt);
    return false;
  }

  private drawChains(dt: number) {
    const g = this.g;
    const gfx = this.gfx;
    gfx.clear();
    const n = this.holes.length;
    const live = this.chainsLive;
    const forming = this.t < Rift.OPEN ? this.t / Rift.OPEN : 1;
    // a steady chain line, plus fresh lightning crackling along it
    this.boltT -= dt;
    const crackle = live && this.boltT <= 0;
    if (crackle) this.boltT = 0.11;
    const p = g.player;
    for (let i = 0; i < n; i++) {
      const a = this.holes[i];
      const b = this.holes[(i + 1) % n];
      const ex = a.x + (b.x - a.x) * forming;
      const ey = a.y + (b.y - a.y) * forming;
      gfx.lineStyle(live ? 3 : 1, RIFT, live ? 0.35 : 0.2).lineBetween(a.x, a.y, ex, ey);
      // chain links
      const len = Math.hypot(ex - a.x, ey - a.y);
      const links = Math.floor(len / 10);
      gfx.fillStyle(0xffb0c0, live ? 0.7 : 0.35);
      for (let l = 1; l < links; l++) {
        const k = l / links;
        gfx.fillRect(a.x + (ex - a.x) * k - 1, a.y + (ey - a.y) * k - 1, 2, 2);
      }
      if (crackle && Math.random() < 0.7) g.fx.bolt(a.x, a.y, b.x, b.y, 0xff6a8a, 1, 0.14);
      // touching a live chain burns
      if (live && !p.dead && !g.attract) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
        if (d < p.radius + 3) {
          p.hurt(this.dmg);
          g.fx.sparks.emitParticleAt(p.x, p.y, 4);
        }
      }
    }
  }

  destroy() {
    for (const h of this.holes) {
      h.pit.destroy();
      h.ring.destroy();
      h.glow.destroy();
    }
    this.gfx.destroy();
  }
}

// ------------------------------------------------------------------ Ember Bearer
/** the glow and sparks around an Ember Bearer (spawned by the horde, every 10,000th enemy) */
class EmberBearer implements Incursion {
  readonly kind = 'bearer' as const;
  private t = 0;
  private glow: Phaser.GameObjects.Image;

  constructor(
    private g: GameScene,
    private id: number,
  ) {
    this.glow = g.add.image(g.horde.x[id], g.horde.y[id], 'glow').setTint(0xff6a10).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.ENEMY - 1);
  }

  private get alive() {
    const h = this.g.horde;
    return h.state[this.id] === 1 && (h.flags[this.id] & F_BEARER) !== 0;
  }

  target() {
    return this.alive ? { x: this.g.horde.x[this.id], y: this.g.horde.y[this.id], color: 0xff7a20 } : null;
  }

  update(dt: number) {
    if (!this.alive) return true;
    this.t += dt;
    const h = this.g.horde;
    const x = h.x[this.id];
    const y = h.y[this.id] - 4;
    const pulse = 1 + Math.sin(this.t * 7) * 0.15;
    this.glow.setPosition(x, y).setScale(0.75 * pulse).setAlpha(0.6);
    if (Math.random() < 0.6) this.g.fx.embers.emitParticleAt(x + rand(-6, 6), y + rand(-8, 4), 1);
    return false;
  }

  destroy() {
    this.glow.destroy();
  }
}

// ------------------------------------------------------------------ Gilded Wanderer
class GildedWanderer implements Incursion {
  readonly kind = 'gilded' as const;
  private t = 0;
  private id: number;
  private glow: Phaser.GameObjects.Image;
  private halo: Phaser.GameObjects.Image;
  private static LIFE = 25;

  constructor(private g: GameScene) {
    const h = g.horde;
    let pt = g.director.ringPoint(-40);
    if (!pt || !walkable(g, pt[0], pt[1])) pt = eventSpot(g, 200, 300, 0.8, 0);
    this.id = h.spawn(enemyIndex('lantern'), pt[0], pt[1], g.director.hpMul * 60, F_GILDED);
    if (this.id >= 0) h.dmgMul[this.id] = 0; // it never fights back
    this.glow = g.add.image(pt[0], pt[1], 'glow').setTint(0xffd040).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.ENEMY - 1);
    this.halo = g.add.image(pt[0], pt[1], 'ring').setTint(0xffe890).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.ENEMY - 1);
    g.banner('A Gilded Wanderer appears!');
    sfx.chest();
  }

  private get alive() {
    const h = this.g.horde;
    return this.id >= 0 && h.state[this.id] === 1 && (h.flags[this.id] & F_GILDED) !== 0;
  }

  target() {
    return this.alive ? { x: this.g.horde.x[this.id], y: this.g.horde.y[this.id], color: 0xffd040 } : null;
  }

  update(dt: number) {
    const g = this.g;
    const h = g.horde;
    this.t += dt;
    if (!this.alive) return true; // slain (the loot is handled by the scene)
    const x = h.x[this.id];
    const y = h.y[this.id] - 6;
    const far = Math.hypot(x - g.player.x, y - g.player.y) > 750;
    if (this.t > GildedWanderer.LIFE || far) {
      // it slips away
      g.fx.flash(x, y, 10, 50, 0xffe890, 0.5, 1);
      g.fx.sparks.explode(20, x, y);
      h.kill(this.id, true);
      g.banner('The Gilded Wanderer escaped…');
      return true;
    }
    const pulse = 1 + Math.sin(this.t * 6) * 0.12;
    this.glow.setPosition(x, y).setScale(0.9 * pulse).setAlpha(0.55);
    this.halo.setPosition(x, y).setScale(0.32 * pulse).setAlpha(0.5).setRotation(this.t * 2);
    if (Math.random() < 0.5) g.fx.embers.emitParticleAt(x + rand(-8, 8), y + rand(-10, 6), 1);
    return false;
  }

  destroy() {
    this.glow.destroy();
    this.halo.destroy();
  }
}

// ------------------------------------------------------------------ Blood Moon
class BloodMoon implements Incursion {
  readonly kind = 'bloodmoon' as const;
  private t = 0;
  private veil: Phaser.GameObjects.Rectangle;
  private moon: Phaser.GameObjects.Image;
  private moonGlow: Phaser.GameObjects.Image;
  private static LIFE = 30;

  constructor(private g: GameScene) {
    const cam = g.cameras.main;
    this.veil = g.add.rectangle(0, 0, cam.width, cam.height, 0x900010, 0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.TOP - 3);
    this.moonGlow = g.add.image(0, 0, 'glow').setTint(0xff2030).setBlendMode(Phaser.BlendModes.ADD).setScrollFactor(0).setDepth(DEPTH.TOP - 2).setAlpha(0);
    this.moon = g.add.image(0, 0, 'disc').setTint(0xc01020).setScrollFactor(0).setDepth(DEPTH.TOP - 2).setAlpha(0).setScale(0.22);
    g.bloodMoon = true;
    g.hordeSpeed = 1.35;
    g.banner('A Blood Moon rises – double XP & gold');
    sfx.roar();
  }

  update(dt: number) {
    const g = this.g;
    this.t += dt;
    const L = BloodMoon.LIFE;
    const a = Math.min(1, this.t / 1.5, (L - this.t) / 1.5);
    const cam = g.cameras.main;
    this.veil.setSize(cam.width, cam.height).setFillStyle(0x900010, 0.17 * a);
    const mx = cam.width - 46;
    const my = 52;
    this.moon.setPosition(mx, my).setAlpha(0.9 * a);
    this.moonGlow.setPosition(mx, my).setScale(1.6 + Math.sin(this.t * 2) * 0.1).setAlpha(0.6 * a);
    if (this.t >= L) {
      g.banner('The Blood Moon sets');
      return true;
    }
    return false;
  }

  destroy() {
    this.g.bloodMoon = false;
    this.g.hordeSpeed = 1;
    this.veil.destroy();
    this.moon.destroy();
    this.moonGlow.destroy();
  }
}

// ------------------------------------------------------------------ Bonfire Shrine
class BonfireShrine implements Incursion {
  readonly kind = 'shrine' as const;
  private t = 0;
  private charge = 0;
  private done = false;
  private parts: Phaser.GameObjects.Image[] = [];
  private flame: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private zone: Phaser.GameObjects.Image;
  private gfx: Phaser.GameObjects.Graphics;
  private x: number;
  private y: number;
  private static LIFE = 40;
  private static R = 30;
  private static NEED = 2.5;

  constructor(private g: GameScene) {
    const [x, y] = eventSpot(g, 230, 320);
    this.x = x;
    this.y = y;
    this.zone = g.add.image(x, y, 'disc').setTint(0xff9030).setAlpha(0.18).setScale(BonfireShrine.R / 62).setDepth(DEPTH.TELEGRAPH);
    // a ring of skulls and candles around a fire
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.parts.push(g.add.image(x + Math.cos(a) * 14, y + Math.sin(a) * 9 + 4, i % 2 ? 'prop:skull' : 'prop:candle').setOrigin(0.5, 1).setDepth(DEPTH.PROPS));
    }
    this.parts.push(g.add.image(x, y + 6, 'prop:bone').setDepth(DEPTH.PROPS));
    this.glow = g.add.image(x, y - 6, 'glow').setTint(0xff9a40).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PROPS + 1);
    this.flame = g.add.image(x, y - 6, 'fireball').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PROPS + 2).setScale(1.3);
    this.gfx = g.add.graphics().setDepth(DEPTH.FX);
    g.banner('A bonfire flares up nearby');
    sfx.ember();
  }

  target() {
    return this.done ? null : { x: this.x, y: this.y, color: 0xff9a40 };
  }

  update(dt: number) {
    const g = this.g;
    const p = g.player;
    this.t += dt;
    const flick = 1 + Math.sin(this.t * 13) * 0.08 + Math.sin(this.t * 7.3) * 0.06;
    this.flame.setScale(1.3 * flick, 1.5 * flick);
    this.glow.setScale(1.5 * flick).setAlpha(this.done ? 0.3 : 0.6);
    if (Math.random() < 0.4) g.fx.embers.emitParticleAt(this.x + rand(-4, 4), this.y - 10, 1);
    this.gfx.clear();
    if (this.done) {
      // burns down after its gift
      const k = (this.t - this.doneT) / 1.5;
      this.flame.setAlpha(1 - k);
      this.zone.setAlpha(0.18 * (1 - k));
      return k >= 1;
    }
    const inside = (p.x - this.x) ** 2 + (p.y - this.y) ** 2 < BonfireShrine.R ** 2 && !p.dead;
    this.charge = Math.max(0, this.charge + (inside ? dt : -dt * 0.7));
    if (this.charge > 0) {
      const k = this.charge / BonfireShrine.NEED;
      this.gfx.lineStyle(3, 0x000000, 0.5).strokeCircle(this.x, this.y, BonfireShrine.R + 3);
      this.gfx.lineStyle(2, 0xffc060, 1);
      this.gfx.beginPath();
      this.gfx.arc(this.x, this.y, BonfireShrine.R + 3, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
      this.gfx.strokePath();
    }
    this.zone.setAlpha(inside ? 0.3 : 0.18);
    if (this.charge >= BonfireShrine.NEED) this.reward();
    if (this.t > BonfireShrine.LIFE && !this.done) {
      g.banner('The bonfire gutters out');
      return true;
    }
    return false;
  }

  private doneT = 0;
  private reward() {
    const g = this.g;
    const p = g.player;
    this.done = true;
    this.doneT = this.t;
    ach.event('shrine');
    g.fx.flash(this.x, this.y, 10, 90, 0xffc060, 0.6, 1);
    g.fx.ring(this.x, this.y, 10, 120, 0xffe0a0, 0.5, 1);
    g.knockback(this.x, this.y, 90, 420);
    sfx.levelUp();
    const r = Math.random();
    if (r < 0.34) {
      p.heal(p.stats.maxHp, true);
      p.shield(3);
      g.banner('Kindled: fully healed');
    } else if (r < 0.67) {
      g.pickups.drop('chest', this.x, this.y + 18);
      g.banner('The flame leaves a gift');
    } else {
      g.blessMight(1.5, 20);
      g.banner('Ember Blessing: +50% damage for 20s');
    }
  }

  destroy() {
    for (const o of this.parts) o.destroy();
    this.flame.destroy();
    this.glow.destroy();
    this.zone.destroy();
    this.gfx.destroy();
  }
}

// ------------------------------------------------------------------ Brimstone vein

/**
 * A Brimstone vein breaks the surface: stand at it for a moment to mine the Ember Cart's fuel for
 * the Ashen Deep. What you mine is stored at once (up to what the bunker holds).
 */
class BrimstoneVein implements Incursion {
  readonly kind = 'brimstone' as const;
  private t = 0;
  private charge = 0;
  private done = false;
  private parts: Phaser.GameObjects.Image[] = [];
  private glow: Phaser.GameObjects.Image;
  private gfx: Phaser.GameObjects.Graphics;
  private x: number;
  private y: number;
  private static LIFE = 45;
  private static R = 28;
  private static NEED = 2;

  constructor(private g: GameScene) {
    const [x, y] = eventSpot(g, 220, 300);
    this.x = x;
    this.y = y;
    for (const [dx, dy, s] of [[-8, 2, 1.6], [6, 0, 2], [0, 6, 1.3], [12, 6, 1.1]] as const)
      this.parts.push(g.add.image(x + dx, y + dy, 'b:crystal').setOrigin(0.5, 1).setScale(s).setTint(0xffd040).setDepth(DEPTH.PROPS));
    this.glow = g.add.image(x, y - 10, 'glow').setTint(0xffd040).setBlendMode(Phaser.BlendModes.ADD).setScale(1.6).setDepth(DEPTH.PROPS + 1);
    this.gfx = g.add.graphics().setDepth(DEPTH.FX);
    g.banner('A Brimstone vein breaks the surface');
    sfx.ember();
  }

  target() {
    return this.done ? null : { x: this.x, y: this.y, color: 0xffd040 };
  }

  update(dt: number) {
    const g = this.g;
    const p = g.player;
    this.t += dt;
    this.glow.setAlpha((this.done ? 0.2 : 0.5) * (0.85 + 0.15 * Math.sin(this.t * 6)));
    this.gfx.clear();
    if (this.done) {
      const k = (this.t - this.doneT) / 1.2;
      for (const o of this.parts) o.setAlpha(1 - k);
      return k >= 1;
    }
    if (Math.random() < 0.25) g.fx.embers.emitParticleAt(this.x + rand(-10, 10), this.y - 12, 1);
    const inside = (p.x - this.x) ** 2 + (p.y - this.y) ** 2 < BrimstoneVein.R ** 2 && !p.dead;
    this.charge = Math.max(0, this.charge + (inside ? dt : -dt * 0.7));
    if (this.charge > 0) {
      const k = this.charge / BrimstoneVein.NEED;
      this.gfx.lineStyle(3, 0x000000, 0.5).strokeCircle(this.x, this.y, BrimstoneVein.R + 3);
      this.gfx.lineStyle(2, 0xffd040, 1);
      this.gfx.beginPath();
      this.gfx.arc(this.x, this.y, BrimstoneVein.R + 3, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
      this.gfx.strokePath();
    }
    if (this.charge >= BrimstoneVein.NEED) this.mine();
    if (this.t > BrimstoneVein.LIFE && !this.done) {
      g.banner('The vein sinks back into the earth');
      return true;
    }
    return false;
  }

  private doneT = 0;
  private mine() {
    const g = this.g;
    this.done = true;
    this.doneT = this.t;
    const got = useDeep.getState().addFuel(30 + Math.floor(g.director.t / 60) * 4);
    g.fx.flash(this.x, this.y, 10, 80, 0xffd040, 0.6, 1);
    sfx.pickup();
    g.banner(got > 0 ? `+${got} Brimstone for the Ember Cart` : 'Your Brimstone bunker is full');
  }

  destroy() {
    for (const o of this.parts) o.destroy();
    this.glow.destroy();
    this.gfx.destroy();
  }
}

// ------------------------------------------------------------------ manager

export type IncursionKind = 'portal' | 'rift' | 'gilded' | 'bloodmoon' | 'shrine' | 'bearer' | 'brimstone';

export class Incursions {
  private list: Incursion[] = [];
  /** arrows at the screen edge pointing at off-screen events */
  private arrows: Phaser.GameObjects.Graphics;
  private t = 0;

  constructor(private g: GameScene) {
    this.arrows = g.add.graphics().setScrollFactor(0).setDepth(DEPTH.TOP);
  }

  get active() {
    return this.list.length;
  }

  /** a horde enemy just became an Ember Bearer: give it its glow (and an edge arrow) */
  trackBearer(id: number) {
    this.list.push(new EmberBearer(this.g, id));
  }

  has(kind: IncursionKind) {
    return this.list.some((x) => x.kind === kind);
  }

  start(kind: IncursionKind) {
    const g = this.g;
    const p = g.player;
    // one Blood Moon / shrine / wanderer at a time
    if ((kind === 'gilded' || kind === 'bloodmoon' || kind === 'shrine' || kind === 'brimstone') && this.list.some((x) => x.kind === kind)) return;
    if (kind === 'brimstone') return void this.list.push(new BrimstoneVein(g));
    if (kind === 'gilded') return void this.list.push(new GildedWanderer(g));
    if (kind === 'bloodmoon') return void this.list.push(new BloodMoon(g));
    if (kind === 'shrine') return void this.list.push(new BonfireShrine(g));
    const mul = g.hordeMul;
    const minutes = g.director.t / 60;
    if (kind === 'portal') {
      // somewhere on screen, not on top of the player
      const [x, y] = eventSpot(g, 150, 210, 0.7, 0);
      const total = Math.round((120 + minutes * 25) * mul);
      this.list.push(new VoidPortal(g, x, y, 62, Math.min(total, g.horde.free - 200)));
    } else {
      const count = 3 + Math.floor(Math.random() * 3);
      const total = Math.round((100 + minutes * 22) * mul);
      this.list.push(new Rift(g, p.x, p.y, count, Math.min(total, g.horde.free - 200), 10 + minutes * 1.5));
    }
  }

  update(dt: number) {
    this.t += dt;
    for (let i = this.list.length - 1; i >= 0; i--)
      if (this.list[i].update(dt)) {
        this.list[i].destroy();
        this.list.splice(i, 1);
      }
    this.drawArrows();
  }

  private drawArrows() {
    const g = this.arrows;
    g.clear();
    const cam = this.g.cameras.main;
    const v = cam.worldView;
    const cx = cam.width / 2;
    const cy = cam.height / 2;
    for (const inc of this.list) {
      const tg = inc.target?.();
      if (!tg || v.contains(tg.x, tg.y)) continue;
      // clamp the direction to the screen edge (with a margin under the HUD)
      const dx = tg.x - (v.x + v.width / 2);
      const dy = tg.y - (v.y + v.height / 2);
      const a = Math.atan2(dy, dx);
      const mx = cx - 18;
      const my = cy - 30;
      const k = Math.min(mx / Math.abs(Math.cos(a) || 1e-6), my / Math.abs(Math.sin(a) || 1e-6));
      const ax = cx + Math.cos(a) * k;
      const ay = cy + 8 + Math.sin(a) * k;
      const pulse = 1 + Math.sin(this.t * 8) * 0.15;
      const s = 7 * pulse;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      g.fillStyle(0x000000, 0.6).fillTriangle(ax + ca * (s + 2), ay + sa * (s + 2), ax - sa * (s * 0.8 + 2) - ca * 4, ay + ca * (s * 0.8 + 2) - sa * 4, ax + sa * (s * 0.8 + 2) - ca * 4, ay - ca * (s * 0.8 + 2) - sa * 4);
      g.fillStyle(tg.color, 1).fillTriangle(ax + ca * s, ay + sa * s, ax - sa * s * 0.7 - ca * 3, ay + ca * s * 0.7 - sa * 3, ax + sa * s * 0.7 - ca * 3, ay - ca * s * 0.7 - sa * 3);
    }
  }
}
