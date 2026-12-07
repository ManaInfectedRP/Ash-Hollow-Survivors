import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';
import { ENEMIES } from '../data/enemies';
import { sfx } from '../systems/Sfx';
import { rand } from '../rng';

/**
 * The spells. Each fires on its own, VS-style; levels 1..8 add count, damage, area and so on.
 * `src` is the spell's index in WEAPONS – it keys the damage-dealt stats on the results screen.
 */
/** each prestige multiplies a spell's damage by this (compounding) */
export const PRESTIGE_MUL = 1.5;

export abstract class Weapon {
  level = 1;
  /** times this spell was taken past max level and restarted at 1 */
  prestige = 0;
  constructor(
    protected g: GameScene,
    readonly def: WeaponDef,
    readonly src: number,
  ) {}
  abstract update(dt: number): void;
  levelUp() {
    this.level = Math.min(this.def.max, this.level + 1);
  }
  destroy() {}
  protected get s() {
    return this.g.player.stats;
  }
  /** damage multiplier: the player's might times the spell's prestige bonus */
  get might() {
    return this.g.player.stats.might * Math.pow(PRESTIGE_MUL, this.prestige) * this.g.buffMight * (1 + 0.2 * this.g.player.momentum);
  }
  /** back to level 1 with a permanent damage bonus */
  doPrestige() {
    this.prestige++;
    this.level = 1;
  }
  protected at(l: number) {
    return this.level >= l ? 1 : 0;
  }
}

export interface WeaponDef {
  id: string;
  name: string;
  icon: string;
  max: number;
  /** text per level, index 0 = what it does when new */
  desc: string[];
  make: (g: GameScene, def: WeaponDef, src: number) => Weapon;
}

// ------------------------------------------------------------------ Soul Bolt
class SoulBolt extends Weapon {
  private t = 0.4;
  private out: number[] = [];
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const count = 1 + L(2) + L(4) + L(6) + this.s.amount;
    const dmg = (10 + 5 * L(3) + 6 * L(7)) * this.might;
    const p = this.g.player;
    const targets = this.g.horde.nearestK(p.x, p.y, 320, count, this.out);
    if (!targets.length) {
      this.t = 0.2;
      return;
    }
    this.t = (L(8) ? 0.75 : 1) * this.s.cooldown;
    const sp = 270 * this.s.projSpeed;
    for (let k = 0; k < count; k++) {
      const j = targets[k % targets.length];
      const a = Math.atan2(this.g.horde.y[j] - p.y, this.g.horde.x[j] - p.x) + (k >= targets.length ? rand(-0.5, 0.5) : 0);
      this.g.proj.fire({ kind: 'orb', x: p.x, y: p.y - 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, pierce: L(5) + L(8), r: 5, life: 1.6 * this.s.duration, src: this.src, target: j, knock: 30 });
    }
    sfx.bolt();
  }
}

// ------------------------------------------------------------------ Ember Orb
class EmberOrb extends Weapon {
  private t = 0.6;
  private out: number[] = [];
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const p = this.g.player;
    const near = this.g.horde.nearestK(p.x, p.y, 280, 14, this.out);
    if (!near.length) {
      this.t = 0.25;
      return;
    }
    this.t = 2.1 * this.s.cooldown;
    const count = 1 + L(2) + L(5) + 2 * L(8) + this.s.amount;
    const r = 34 * (1 + 0.25 * L(3) + 0.25 * L(6)) * this.s.area;
    const dmg = (22 + 10 * L(4) + 16 * L(7)) * this.might;
    const sp = 220 * this.s.projSpeed;
    for (let k = 0; k < count; k++) {
      const j = near[Math.floor(Math.random() * near.length)];
      const tx = this.g.horde.x[j] + rand(-10, 10);
      const ty = this.g.horde.y[j] + rand(-10, 10);
      const d = Math.hypot(tx - p.x, ty - p.y);
      const a = Math.atan2(ty - p.y, tx - p.x);
      this.g.proj.fire({ kind: 'fire', x: p.x, y: p.y - 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: dmg * 0.4, pierce: 0, r: 6, life: d / sp + 0.05, src: this.src, boom: { r, dmg }, scale: 1 + 0.15 * L(6) });
    }
    sfx.ember();
  }
}

// ------------------------------------------------------------------ Orbiting Blades
class Blades extends Weapon {
  private imgs: Phaser.GameObjects.Image[] = [];
  private glows: Phaser.GameObjects.Image[] = [];
  private ang = 0;
  update(dt: number) {
    const L = this.at.bind(this);
    const count = 2 + L(2) + L(4) + L(6) + 2 * L(8) + this.s.amount;
    // a tight orbit: the horde presses right up against you, the blades must cut that front rank
    const rad = 28 * (1 + 0.18 * L(3) + 0.12 * L(7)) * this.s.area;
    const dmg = (15 + 6 * L(3) + 10 * L(7)) * this.might;
    this.ang += dt * (3 + 1.2 * L(5)) * this.s.projSpeed;
    while (this.imgs.length < count) {
      this.imgs.push(this.g.add.image(0, 0, 'weapon-longsword', 'r0').setDepth(DEPTH.PROJ));
      this.glows.push(this.g.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0x9ad0ff).setAlpha(0.45).setScale(0.6).setDepth(DEPTH.PROJ - 1));
    }
    while (this.imgs.length > count) {
      this.imgs.pop()!.destroy();
      this.glows.pop()!.destroy();
    }
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    const now = g.clock;
    for (let k = 0; k < count; k++) {
      const a = this.ang + (k / count) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // the grip sits on the orbit, the blade points outward
      const gx = p.x + ca * rad;
      const gy = p.y - 4 + sa * rad;
      const deg = (a * 180) / Math.PI;
      const idx = (((Math.round(deg / 5) % 72) + 72) % 72) | 0;
      this.imgs[k].setPosition(gx, gy).setFrame(`r${idx}`);
      const hx = gx + ca * 9;
      const hy = gy + sa * 9;
      this.glows[k].setPosition(hx, hy);
      // the whole blade cuts: one hit zone at the guard, one at the tip
      for (const off of [-6, 12]) {
        const n = h.query(gx + ca * off, gy + sa * off, 11, h.buf2, 64);
        for (let q = 0; q < n; q++) {
          const j = h.buf2[q];
          if (h.orbitT[j] > now) continue;
          h.orbitT[j] = now + 0.35;
          // light knockback: shoving them out of the orbit only cost the next hit
          h.damage(j, dmg, this.src, ca * 50, sa * 50);
          g.fx.hitSpark(h.x[j], h.y[j]);
          sfx.blade();
        }
      }
      for (const b of g.bosses)
        if (!b.dead && b.orbitT <= now && (b.x - hx) ** 2 + (b.y - hy) ** 2 < (b.def.r + 10) ** 2) {
          b.orbitT = now + 0.3;
          b.damage(dmg, this.src);
        }
    }
  }
  destroy() {
    for (const i of this.imgs) i.destroy();
    for (const i of this.glows) i.destroy();
  }
}

// ------------------------------------------------------------------ Ashen Axes
class Axes extends Weapon {
  private t = 0.8;
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    this.t = 1.8 * this.s.cooldown;
    const count = 1 + L(2) + L(5) + L(7) + this.s.amount;
    const dmg = (20 + 10 * L(3) + 12 * L(6)) * this.might;
    const scale = (1 + 0.35 * L(8)) * Math.sqrt(this.s.area);
    const p = this.g.player;
    const a0 = Math.random() * Math.PI * 2;
    const sp = 300 * this.s.projSpeed;
    for (let k = 0; k < count; k++) {
      const a = a0 + (k / count) * Math.PI * 2;
      this.g.proj.fire({ kind: 'axe', sheet: 'weapon-greataxe', x: p.x, y: p.y - 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, pierce: 8 + 6 * L(4), r: 11 * scale, life: 2.4 * this.s.duration, src: this.src, boomerang: true, knock: 90, scale });
    }
    sfx.axe();
  }
}

// ------------------------------------------------------------------ Knives
class Knives extends Weapon {
  private t = 0.3;
  private burst = 0;
  private burstT = 0;
  update(dt: number) {
    const L = this.at.bind(this);
    this.t -= dt;
    if (this.t <= 0) {
      this.t = (0.55 - 0.1 * L(6)) * this.s.cooldown;
      this.burst = 1 + L(2) + L(3) + L(6) + 2 * L(8) + this.s.amount;
      this.burstT = 0;
    }
    if (this.burst <= 0) return;
    this.burstT -= dt;
    if (this.burstT > 0) return;
    this.burstT = 0.045;
    this.burst--;
    const p = this.g.player;
    const dmg = (8 + 5 * L(4) + 6 * L(7)) * this.might;
    const off = rand(-6, 6);
    const sp = 430 * this.s.projSpeed;
    const ax = p.aimX;
    const ay = p.aimY;
    this.g.proj.fire({ kind: 'knife', sheet: 'weapon-dagger', x: p.x - ay * off, y: p.y - 4 + ax * off, vx: ax * sp, vy: ay * sp, dmg, pierce: L(5) + L(8), r: 5, life: 0.9 * this.s.duration, src: this.src, knock: 50 });
    sfx.knife();
  }
}

// ------------------------------------------------------------------ Frost Nova
class FrostNova extends Weapon {
  private t = 1;
  private novas: { x: number; y: number; t: number; r: number; dmg: number; freeze: number; id: number }[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 3.4 * (L(5) ? 0.82 : 1) * this.s.cooldown;
      const r = 74 * (1 + 0.22 * L(2) + 0.22 * L(6)) * this.s.area;
      const dmg = (9 + 7 * L(3) + 12 * L(7)) * this.might;
      const freeze = (1 + 0.6 * L(4)) * this.s.duration;
      const cast = (delay: number) =>
        g.time.delayedCall(delay, () => {
          this.novas.push({ x: p.x, y: p.y, t: 0, r, dmg, freeze, id: nextStamp() });
          g.fx.ring(p.x, p.y, 6, r, 0xbfe8ff, 0.4, 1);
          g.fx.flash(p.x, p.y, 10, r * 0.9, 0x5ab8ff, 0.45, 0.55);
          g.fx.frostE.explode(Math.round(30 * g.fx.quality), p.x, p.y);
          g.shots.clearIn(p.x, p.y, r);
          sfx.frost();
        });
      cast(0);
      if (L(8)) cast(350);
    }
    const h = g.horde;
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i];
      n.t += dt;
      const k = Math.min(1, n.t / 0.4);
      const rr = n.r * (1 - (1 - k) * (1 - k));
      const c = h.query(n.x, n.y, rr, h.buf2);
      for (let q = 0; q < c; q++) {
        const j = h.buf2[q];
        if (h.stamp[j] === n.id) continue;
        h.stamp[j] = n.id;
        const dx = h.x[j] - n.x;
        const dy = h.y[j] - n.y;
        const d = Math.hypot(dx, dy) || 1;
        h.freeze[j] = n.freeze;
        h.rooted[j] = 0;
        h.damage(j, n.dmg, this.src, (dx / d) * 60, (dy / d) * 60);
      }
      for (const b of g.bosses)
        if (!b.dead && (b.x - n.x) ** 2 + (b.y - n.y) ** 2 < rr * rr && b.stamp !== n.id) {
          b.stamp = n.id;
          b.damage(n.dmg, this.src);
        }
      if (k >= 1) this.novas.splice(i, 1);
    }
  }
}

// ------------------------------------------------------------------ Storm Call
class Storm extends Weapon {
  private t = 1;
  private hit = new Set<number>();
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    this.t = 2 * (L(6) ? 0.82 : 1) * this.s.cooldown;
    const strikes = 3 + L(2) + L(5) + 2 * L(8) + this.s.amount;
    const dmg = (34 + 14 * L(3) + 12 * L(7)) * this.might;
    const chains = 3 + L(4) + 2 * L(7);
    const splash = 30 * Math.sqrt(this.s.area);
    const view = g.cameras.main.worldView;
    let any = false;
    for (let s = 0; s < strikes; s++) {
      let j = h.randomIn(view);
      if (j < 0) continue;
      any = true;
      // a bolt from the sky…
      const x = h.x[j];
      const y = h.y[j];
      g.fx.bolt(x + rand(-30, 30), view.y - 10, x, y, 0xb8c8ff, 2, 0.22);
      g.fx.explosion(x, y, splash, 'storm', false);
      g.hitCircle(x, y, splash, dmg * 0.6, this.src, 60);
      h.damage(j, dmg, this.src);
      // …then it arcs from body to body
      this.hit.clear();
      this.hit.add(j);
      let cx = x;
      let cy = y;
      let cd = dmg;
      for (let c = 0; c < chains; c++) {
        const n = h.query(cx, cy, 80, h.buf2, 48);
        let best = -1;
        let bd = Infinity;
        for (let q = 0; q < n; q++) {
          const k = h.buf2[q];
          if (this.hit.has(k)) continue;
          const d = (h.x[k] - cx) ** 2 + (h.y[k] - cy) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        if (best < 0) break;
        j = best;
        this.hit.add(j);
        g.fx.bolt(cx, cy, h.x[j], h.y[j], 0x9ab0ff, 1, 0.16);
        cd *= 0.8;
        cx = h.x[j];
        cy = h.y[j];
        h.damage(j, cd, this.src);
      }
    }
    for (const b of g.bosses)
      if (!b.dead && view.contains(b.x, b.y) && Math.random() < 0.6) {
        g.fx.bolt(b.x + rand(-20, 20), view.y - 10, b.x, b.y - 10, 0xb8c8ff, 3, 0.25);
        b.damage(dmg, this.src);
        any = true;
      }
    if (any) sfx.thunder();
    else this.t = 0.3;
  }
}

// ------------------------------------------------------------------ Ashfall (meteors)
interface Meteor {
  img: Phaser.GameObjects.Image;
  tx: number;
  ty: number;
  t: number;
  delay: number;
  r: number;
  dmg: number;
  marked: boolean;
}
class Ashfall extends Weapon {
  private t = 1.2;
  private falling: Meteor[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 4.4 * (L(6) ? 0.8 : 1) * this.s.cooldown;
      const count = 2 + L(2) + L(5) + L(7) + this.s.amount;
      const r = 50 * (1 + 0.25 * L(3) + 0.2 * L(8)) * this.s.area;
      const dmg = (55 + 25 * L(4) + 35 * L(8)) * this.might;
      const view = g.cameras.main.worldView;
      for (let k = 0; k < count; k++) {
        const j = h.randomIn(view);
        const tx = j >= 0 ? h.x[j] : g.player.x + rand(-150, 150);
        const ty = j >= 0 ? h.y[j] : g.player.y + rand(-100, 100);
        const img = g.add.image(tx, ty, 'fireball').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.FX).setVisible(false).setScale(2.2);
        this.falling.push({ img, tx, ty, t: 0, delay: k * 0.18, r, dmg, marked: false });
      }
    }
    const FALL = 0.6;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const m = this.falling[i];
      if (m.delay > 0) {
        m.delay -= dt;
        continue;
      }
      if (!m.marked) {
        m.marked = true;
        g.fx.decal(m.tx, m.ty, m.r * 0.9, 0xff5020, FALL, 0.05, 0.35);
        m.img.setVisible(true);
      }
      m.t += dt;
      const k = Math.min(1, m.t / FALL);
      const sx = m.tx - 140 * (1 - k);
      const sy = m.ty - 300 * (1 - k);
      m.img.setPosition(sx, sy).setRotation(m.t * 10);
      if (Math.random() < 0.9) {
        g.fx.embers.emitParticleAt(sx, sy, 2);
        if (Math.random() < 0.3) g.fx.smoke.emitParticleAt(sx, sy, 1);
      }
      if (k >= 1) {
        m.img.destroy();
        this.falling.splice(i, 1);
        g.explode(m.tx, m.ty, m.r, m.dmg, this.src, 'fire', true);
      }
    }
  }
  destroy() {
    for (const m of this.falling) m.img.destroy();
  }
}

// ------------------------------------------------------------------ Hallowed Ground (aura)
class Hallowed extends Weapon {
  private t = 0;
  private glow: Phaser.GameObjects.Image;
  private ring: Phaser.GameObjects.Image;
  private pulse = 0;
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    this.glow = g.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe7a0).setAlpha(0.22).setDepth(DEPTH.GEMS - 1);
    this.ring = g.add.image(0, 0, 'ring').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd060).setAlpha(0.3).setDepth(DEPTH.GEMS - 1);
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const r = 34 * (1 + 0.15 * L(2) + 0.15 * L(4) + 0.2 * L(7)) * this.s.area;
    this.pulse += dt;
    const breathe = 1 + Math.sin(this.pulse * 3) * 0.04;
    this.glow.setPosition(p.x, p.y).setScale((r / 30) * breathe);
    this.ring.setPosition(p.x, p.y).setScale((r / 58) * breathe);
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.45 * (L(5) ? 0.75 : 1) * this.s.cooldown;
    const dmg = (4 + 2 * L(3) + 3 * L(6) + 4 * L(8)) * this.might;
    g.hitCircle(p.x, p.y, r, dmg, this.src, 70);
    g.fx.ring(p.x, p.y, r * 0.85, r * 1.02, 0xfff0b0, 0.3, 0.35);
    sfx.aura();
  }
  destroy() {
    this.glow.destroy();
    this.ring.destroy();
  }
}

// ------------------------------------------------------------------ Aegis Ward
class AegisWard extends Weapon {
  private imgs: Phaser.GameObjects.Image[] = [];
  private glows: Phaser.GameObjects.Image[] = [];
  private ang = Math.random() * Math.PI * 2;
  private bossT = new Map<number, number>();
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    const count = 2 + L(2) + L(4) + L(6) + 2 * L(8) + this.s.amount;
    const rad = 52 * (1 + 0.15 * L(3) + 0.15 * L(7)) * this.s.area;
    const dmg = (8 + 4 * L(5) + 6 * L(7)) * this.might;
    const knock = 380 * (1 + 0.3 * L(3));
    const scale = (1 + 0.25 * L(6) + 0.25 * L(8)) * Math.sqrt(this.s.area);
    // slower than the blades, and the other way round
    this.ang -= dt * 1.8 * this.s.projSpeed;
    while (this.imgs.length < count) {
      this.glows.push(g.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe08a).setAlpha(0.35).setDepth(DEPTH.PROJ - 1));
      this.imgs.push(g.add.image(0, 0, 'shield-tower_shield', 's').setDepth(DEPTH.PROJ));
    }
    while (this.imgs.length > count) {
      this.imgs.pop()!.destroy();
      this.glows.pop()!.destroy();
    }
    const now = g.clock;
    const hitR = 9 * scale + 2;
    for (let k = 0; k < count; k++) {
      const a = this.ang + (k / count) * Math.PI * 2;
      const x = p.x + Math.cos(a) * rad;
      const y = p.y - 4 + Math.sin(a) * rad;
      // the shield's face turned outward
      this.imgs[k].setPosition(x, y).setRotation(a + Math.PI / 2).setScale(scale);
      this.glows[k].setPosition(x, y).setScale(0.5 * scale);
      const n = h.query(x, y, hitR, h.buf2, 64);
      for (let q = 0; q < n; q++) {
        const j = h.buf2[q];
        if (h.shieldT[j] > now) continue;
        h.shieldT[j] = now + 0.6;
        // bashed away from you, not just from the shield
        const dx = h.x[j] - p.x;
        const dy = h.y[j] - p.y;
        const d = Math.hypot(dx, dy) || 1;
        h.damage(j, dmg, this.src, (dx / d) * knock, (dy / d) * knock);
        g.fx.hitSpark(h.x[j], h.y[j]);
        sfx.shieldBash();
      }
      for (const b of g.bosses) {
        if (b.dead || (this.bossT.get(b.uid) ?? 0) > now) continue;
        if ((b.x - x) ** 2 + (b.y - y) ** 2 < (b.def.r + hitR) ** 2) {
          this.bossT.set(b.uid, now + 0.5);
          b.damage(dmg * 2, this.src);
          sfx.shieldBash();
        }
      }
      // archer bolts and blood volleys stop dead on a shield
      g.shots.clearIn(x, y, hitR + 2);
    }
  }
  destroy() {
    for (const i of this.imgs) i.destroy();
    for (const i of this.glows) i.destroy();
  }
}

/** globally unique ids for "hit once per cast" effects (novas, sweeps, lances) */
let STAMP = 1;
const nextStamp = () => STAMP++;

// ------------------------------------------------------------------ Chain Lightning
class ChainLightning extends Weapon {
  private t = 0.5;
  private out: number[] = [];
  private hit = new Set<number>();
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    const chains = 1 + L(2) + L(5) + L(8) + this.s.amount;
    const starts = h.nearestK(p.x, p.y, 200 * Math.sqrt(this.s.area), chains, this.out);
    if (!starts.length) {
      this.t = 0.25;
      return;
    }
    this.t = (1.6 - 0.25 * L(8)) * this.s.cooldown;
    const jumps = 8 + 4 * L(3) + 5 * L(6) + 8 * L(8);
    const reach = 90 * Math.sqrt(this.s.area);
    for (const first of starts) {
      this.hit.clear();
      let j = first;
      let cx = p.x;
      let cy = p.y - 6;
      let dmg = (30 + 12 * L(4) + 20 * L(7)) * this.might;
      const splash = 16 * Math.sqrt(this.s.area);
      for (let n = 0; n <= jumps && j >= 0; n++) {
        this.hit.add(j);
        const tx = h.x[j];
        const ty = h.y[j];
        g.fx.bolt(cx, cy, tx, ty, 0x9ae8ff, n === 0 ? 2 : 1, 0.2);
        g.fx.hitSpark(tx, ty);
        // each strike crackles out into the bodies around it
        g.hitCircle(tx, ty, splash, dmg * 0.4, this.src, 30);
        h.damage(j, dmg, this.src, 0, 0);
        dmg *= 0.95;
        cx = tx;
        cy = ty;
        // the next link: nearest body not yet struck
        const c = h.query(cx, cy, reach, h.buf2, 64);
        let best = -1;
        let bd = Infinity;
        for (let q = 0; q < c; q++) {
          const k = h.buf2[q];
          if (this.hit.has(k)) continue;
          const d = (h.x[k] - cx) ** 2 + (h.y[k] - cy) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        j = best;
      }
      // a boss in reach of the last link takes a strike too
      for (const b of g.bosses)
        if (!b.dead && (b.x - cx) ** 2 + (b.y - cy) ** 2 < (reach + b.def.r) ** 2) {
          g.fx.bolt(cx, cy, b.x, b.y - 10, 0x9ae8ff, 2, 0.2);
          b.damage(dmg * 2, this.src);
        }
    }
    g.fx.flash(p.x, p.y - 6, 4, 22, 0x9ae8ff, 0.18, 0.8);
    sfx.zap();
  }
}

// ------------------------------------------------------------------ Shock Nova
interface ShockWave {
  x: number;
  y: number;
  t: number;
  delay: number;
  r: number;
  dmg: number;
  id: number;
  started: boolean;
}
class ShockNova extends Weapon {
  private t = 0.6;
  private waves: ShockWave[] = [];
  private static GROW = 0.42;
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      // pulse speed: faster at levels 3 and 6
      this.t = 2 * Math.pow(0.82, L(3) + L(6)) * this.s.cooldown;
      // spell echo: extra rings right behind the first
      const echoes = L(2) + L(5) + L(8) + this.s.amount;
      const r = 130 * (1 + 0.2 * L(8)) * this.s.area;
      const dmg = (18 + 10 * L(4) + 16 * L(7)) * this.might;
      for (let e = 0; e <= echoes; e++) this.waves.push({ x: p.x, y: p.y, t: 0, delay: e * 0.25, r, dmg: dmg * (e ? 0.9 : 1), id: nextStamp(), started: false });
    }
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      if (w.delay > 0) {
        w.delay -= dt;
        continue;
      }
      if (!w.started) {
        // each ring leaves from where you are now (echoes follow you)
        w.started = true;
        w.x = p.x;
        w.y = p.y;
        g.fx.ring(w.x, w.y, 6, w.r, 0xb8e0ff, ShockNova.GROW + 0.05, 1);
        g.fx.flash(w.x, w.y, 4, 26, 0x9ad0ff, 0.2, 0.9);
        sfx.shock();
      }
      w.t += dt;
      const k = Math.min(1, w.t / ShockNova.GROW);
      const rr = w.r * (1 - (1 - k) * (1 - k));
      // crackling arcs along the front
      for (let c = 0; c < 3; c++) {
        const a = Math.random() * Math.PI * 2;
        const a2 = a + (Math.random() - 0.5) * 0.5;
        g.fx.bolt(w.x + Math.cos(a) * (rr - 6), w.y + Math.sin(a) * (rr - 6), w.x + Math.cos(a2) * (rr + 4), w.y + Math.sin(a2) * (rr + 4), 0xc8e8ff, 1, 0.08);
      }
      const n = h.query(w.x, w.y, rr, h.buf2);
      for (let q = 0; q < n; q++) {
        const j = h.buf2[q];
        if (h.stamp[j] === w.id) continue;
        h.stamp[j] = w.id;
        const dx = h.x[j] - w.x;
        const dy = h.y[j] - w.y;
        const d = Math.hypot(dx, dy) || 1;
        h.damage(j, w.dmg, this.src, (dx / d) * 70, (dy / d) * 70);
        g.fx.hitSpark(h.x[j], h.y[j]);
      }
      for (const b of g.bosses)
        if (!b.dead && b.stamp !== w.id && (b.x - w.x) ** 2 + (b.y - w.y) ** 2 < (rr + b.def.r) ** 2) {
          b.stamp = w.id;
          b.damage(w.dmg, this.src);
        }
      if (k >= 1) this.waves.splice(i, 1);
    }
  }
}

// ------------------------------------------------------------------ Reaper's Sweep
/**
 * A spectral scythe blade that runs once round the hero at the sweep's reach. Only the blade and a
 * thin fading wake are drawn, out on the rim where it hits: however far upgrades push the reach,
 * the middle (the hero and the horde around it) stays clear to see.
 */
class ReaperSweep extends Weapon {
  private t = 0.8;
  private sweeps: { t: number; delay: number; a0: number; dir: number; r: number; dmg: number; id: number; prev: number }[] = [];
  /** the wake, additive */
  private gfx: Phaser.GameObjects.Graphics;
  /** the blades, solid */
  private blade: Phaser.GameObjects.Graphics;
  private static DUR = 0.34;
  /** how much of the circle the blade spans, and its wake at most (radians) */
  private static SPAN = 0.42;
  private static WAKE = 1.5;
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    this.gfx = g.add.graphics().setDepth(DEPTH.PROJ - 1).setBlendMode(Phaser.BlendModes.ADD);
    this.blade = g.add.graphics().setDepth(DEPTH.PROJ);
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 2.6 * (L(5) ? 0.75 : 1) * this.s.cooldown;
      const n = 1 + L(2) + L(8) + this.s.amount;
      const r = 64 * (1 + 0.2 * L(3) + 0.2 * L(6)) * this.s.area;
      const dmg = (40 + 18 * L(4) + 30 * L(7)) * this.might;
      const a0 = Math.atan2(p.aimY, p.aimX);
      for (let k = 0; k < n; k++) this.sweeps.push({ t: 0, delay: k * 0.22, a0: a0 + k * Math.PI, dir: k % 2 ? -1 : 1, r, dmg, id: nextStamp(), prev: 0 });
    }
    this.gfx.clear();
    this.blade.clear();
    for (let i = this.sweeps.length - 1; i >= 0; i--) {
      const s = this.sweeps[i];
      if (s.delay > 0) {
        s.delay -= dt;
        if (s.delay <= 0) sfx.sweep();
        continue;
      }
      if (s.t === 0) sfx.sweep();
      s.t += dt;
      const k = Math.min(1, s.t / ReaperSweep.DUR);
      const TAU = Math.PI * 2;
      // hits: everything whose angle the blade passed this frame
      const c = h.query(p.x, p.y, s.r + 6, h.buf2);
      for (let q = 0; q < c; q++) {
        const j = h.buf2[q];
        if (h.stamp[j] === s.id) continue;
        const dx = h.x[j] - p.x;
        const dy = h.y[j] - p.y;
        let rel = ((Math.atan2(dy, dx) - s.a0) * s.dir) % TAU;
        if (rel < 0) rel += TAU;
        if (rel < s.prev * TAU - 0.05 || rel > k * TAU + 0.05) continue;
        h.stamp[j] = s.id;
        const d = Math.hypot(dx, dy) || 1;
        h.damage(j, s.dmg, this.src, (dx / d) * 60, (dy / d) * 60);
      }
      for (const b of g.bosses)
        if (!b.dead && b.stamp !== s.id && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (s.r + b.def.r) ** 2 && k > 0.5) {
          b.stamp = s.id;
          b.damage(s.dmg, this.src);
        }
      s.prev = k;
      this.draw(s.a0 + s.dir * k * TAU, s.dir, s.r, k);
      if (k >= 1) this.sweeps.splice(i, 1);
    }
  }

  /** the blade with its tip at angle `a` on the rim, and the wake behind it, fading out as the sweep ends */
  private draw(a: number, dir: number, r: number, k: number) {
    const p = this.g.player;
    const cx = p.x;
    const cy = p.y - 4;
    const fade = k > 0.82 ? (1 - k) / 0.18 : 1;
    // the wake: a thin line just inside the rim, brightest at the blade
    const wake = Math.min(k * Math.PI * 2, ReaperSweep.WAKE);
    const N = 10;
    for (let i = 0; i < N; i++) {
      const f0 = i / N;
      const f1 = (i + 1) / N;
      this.gfx.lineStyle(2, 0xd0b8ff, 0.5 * (1 - f0) * fade);
      this.gfx.beginPath();
      this.gfx.arc(cx, cy, r - 3, a - dir * wake * f1, a - dir * wake * f0, dir < 0);
      this.gfx.strokePath();
    }
    // the blade: a crescent along the rim, its point leading, thickest a third of the way back,
    // a few px deep at most whatever the reach
    const span = Math.min(ReaperSweep.SPAN, 46 / r);
    const deep = Math.min(9, 4 + r * 0.03);
    const M = 12;
    const outer: Phaser.Types.Math.Vector2Like[] = [];
    const inner: Phaser.Types.Math.Vector2Like[] = [];
    for (let i = 0; i <= M; i++) {
      const f = i / M; // 0 at the point, 1 at the heel
      const ang = a - dir * span * f;
      const w = deep * Math.sin(Math.PI * Math.min(1, f * 1.6) * 0.5) * (1 - 0.35 * f);
      outer.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
      inner.push({ x: cx + Math.cos(ang) * (r - w), y: cy + Math.sin(ang) * (r - w) });
    }
    const shape = [...outer, ...inner.reverse()];
    this.blade.fillStyle(0x2a1838, 0.9 * fade);
    this.blade.fillPoints(shape.map((v) => ({ x: v.x + 1, y: v.y + 1 })), true);
    this.blade.fillStyle(0xeae2ff, 0.92 * fade);
    this.blade.fillPoints(shape, true);
    // a cold edge along the cutting side
    this.blade.lineStyle(1, 0xffffff, 0.9 * fade);
    this.blade.beginPath();
    this.blade.moveTo(outer[0].x, outer[0].y);
    for (let i = 1; i < outer.length; i++) this.blade.lineTo(outer[i].x, outer[i].y);
    this.blade.strokePath();
    this.gfx.fillStyle(0xb89aff, 0.35 * fade);
    this.gfx.fillCircle(outer[0].x, outer[0].y, 3);
  }

  destroy() {
    this.gfx.destroy();
    this.blade.destroy();
  }
}

// ------------------------------------------------------------------ Venom Mire
interface Pool {
  x: number;
  y: number;
  r: number;
  t: number;
  life: number;
  tick: number;
  dmg: number;
  disc: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
}
class VenomMire extends Weapon {
  private t = 0.8;
  private pools: Pool[] = [];
  private out: number[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const near = h.nearestK(p.x, p.y, 240, 20, this.out);
      if (!near.length) this.t = 0.3;
      else {
        this.t = 3 * this.s.cooldown;
        const n = 1 + L(2) + L(5) + this.s.amount;
        const r = 30 * (1 + 0.25 * L(3) + 0.25 * L(6) + 0.5 * L(8)) * this.s.area;
        const life = 3 * (1 + 0.5 * L(4) + 0.5 * L(8)) * this.s.duration;
        const dmg = (6 + 4 * L(4) + 7 * L(7)) * this.might;
        for (let k = 0; k < n; k++) {
          const j = near[Math.floor(Math.random() * near.length)];
          const x = h.x[j] + rand(-12, 12);
          const y = h.y[j] + rand(-12, 12);
          const disc = g.add.image(x, y, 'disc').setTint(0x3a8a20).setAlpha(0).setScale(r / 62).setDepth(DEPTH.TELEGRAPH);
          const glow = g.add.image(x, y, 'glow').setTint(0x80ff40).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(r / 26).setDepth(DEPTH.TELEGRAPH + 1);
          this.pools.push({ x, y, r, t: 0, life, tick: 0, dmg, disc, glow });
          g.fx.venomE.explode(Math.round(10 * g.fx.quality), x, y);
        }
        sfx.poison();
      }
    }
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const o = this.pools[i];
      o.t += dt;
      const fadeIn = Math.min(1, o.t / 0.2);
      const fadeOut = Math.min(1, (o.life - o.t) / 0.4);
      const a = Math.max(0, Math.min(fadeIn, fadeOut));
      o.disc.setAlpha(0.3 * a);
      o.glow.setAlpha((0.16 + Math.sin(o.t * 8) * 0.04) * a);
      if (Math.random() < 0.5 * g.fx.quality) g.fx.venomE.emitParticleAt(o.x + rand(-o.r, o.r) * 0.7, o.y + rand(-o.r, o.r) * 0.5, 1);
      o.tick -= dt;
      if (o.tick <= 0) {
        o.tick = 0.3;
        g.hitCircle(o.x, o.y, o.r, o.dmg, this.src, 0);
      }
      if (o.t >= o.life) {
        o.disc.destroy();
        o.glow.destroy();
        this.pools.splice(i, 1);
      }
    }
  }
  destroy() {
    for (const o of this.pools) {
      o.disc.destroy();
      o.glow.destroy();
    }
  }
}

// ------------------------------------------------------------------ Radiant Lance
class RadiantLance extends Weapon {
  private t = 0.6;
  private beams: { x: number; y: number; a: number; len: number; w: number; t: number }[] = [];
  private gfx: Phaser.GameObjects.Graphics;
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    this.gfx = g.add.graphics().setDepth(DEPTH.PROJ).setBlendMode(Phaser.BlendModes.ADD);
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const target = h.nearest(p.x, p.y, 300);
      if (target < 0) this.t = 0.3;
      else {
        this.t = 2.2 * this.s.cooldown;
        const n = 1 + L(2) + L(5) + 2 * L(8) + this.s.amount;
        const len = 280 * (1 + 0.2 * L(6)) * this.s.area;
        const w = 9 * (1 + 0.35 * L(3) + 0.35 * L(6)) * Math.sqrt(this.s.area);
        const dmg = (40 + 20 * L(4) + 32 * L(7)) * this.might;
        const base = Math.atan2(h.y[target] - p.y, h.x[target] - p.x);
        for (let k = 0; k < n; k++) {
          const a = base + (k === 0 ? 0 : (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI * 2) / Math.max(n, 3));
          this.fire(p.x, p.y - 6, a, len, w, dmg);
        }
        sfx.lance();
      }
    }
    // the beams linger a moment and fade
    this.gfx.clear();
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.t += dt;
      const k = 1 - b.t / 0.3;
      if (k <= 0) {
        this.beams.splice(i, 1);
        continue;
      }
      const ex = b.x + Math.cos(b.a) * b.len;
      const ey = b.y + Math.sin(b.a) * b.len;
      this.gfx.lineStyle(b.w * 2.2 * k, 0xffb040, 0.25 * k).lineBetween(b.x, b.y, ex, ey);
      this.gfx.lineStyle(b.w * k, 0xffe7a0, 0.7 * k).lineBetween(b.x, b.y, ex, ey);
      this.gfx.lineStyle(Math.max(1, b.w * 0.35 * k), 0xffffff, k).lineBetween(b.x, b.y, ex, ey);
    }
  }
  private fire(x: number, y: number, a: number, len: number, w: number, dmg: number) {
    const g = this.g;
    const h = g.horde;
    const id = nextStamp();
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let s = 6; s < len; s += w * 1.2) {
      const cx = x + ca * s;
      const cy = y + sa * s;
      const c = h.query(cx, cy, w, h.buf2);
      for (let q = 0; q < c; q++) {
        const j = h.buf2[q];
        if (h.stamp[j] === id) continue;
        h.stamp[j] = id;
        h.damage(j, dmg, this.src, ca * 90, sa * 90);
      }
    }
    for (const b of g.bosses) {
      if (b.dead) continue;
      const t = Math.max(0, Math.min(len, (b.x - x) * ca + (b.y - y) * sa));
      if ((x + ca * t - b.x) ** 2 + (y + sa * t - b.y) ** 2 < (w + b.def.r) ** 2) b.damage(dmg, this.src);
    }
    this.beams.push({ x, y, a, len, w, t: 0 });
    g.fx.flash(x, y, 6, 30, 0xffe7a0, 0.25, 1);
    for (let s = 0; s < 6; s++) g.fx.sparks.emitParticleAt(x + ca * len * Math.random(), y + sa * len * Math.random(), 2);
  }
  destroy() {
    this.gfx.destroy();
  }
}

// ------------------------------------------------------------------ Soul Vortex
interface Vortex {
  x: number;
  y: number;
  r: number;
  t: number;
  tick: number;
  dmg: number;
  boom: number;
  /** most enemies it pulls at once */
  cap: number;
  rings: Phaser.GameObjects.Image[];
  glow: Phaser.GameObjects.Image;
}
class SoulVortex extends Weapon {
  private t = 1.5;
  private list: Vortex[] = [];
  private static LIFE = 2.2;
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    this.t -= dt;
    if (this.t <= 0) {
      const view = g.cameras.main.worldView;
      const n = 1 + L(2) + L(8) + this.s.amount;
      let made = 0;
      for (let k = 0; k < n; k++) {
        const j = h.randomIn(view);
        if (j < 0) continue;
        made++;
        const x = h.x[j];
        const y = h.y[j];
        const r = 70 * (1 + 0.2 * L(3) + 0.2 * L(6)) * this.s.area;
        const rings = [0, 1].map((m) =>
          g.add
            .image(x, y, 'ring')
            .setTint(m ? 0xd08aff : 0x6a3aff)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setAlpha(0)
            .setDepth(DEPTH.FX - 2),
        );
        const glow = g.add.image(x, y, 'glow').setTint(0x9a5aff).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(DEPTH.FX - 2);
        this.list.push({ x, y, r, t: 0, tick: 0, dmg: (4 + 3 * L(4)) * this.might, boom: (60 + 30 * L(4) + 50 * L(7)) * this.might, rings, glow, cap: 90 + 30 * this.level });
      }
      this.t = made ? 6 * (L(5) ? 0.8 : 1) * this.s.cooldown : 0.4;
      if (made) sfx.vortex();
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      v.t += dt;
      const k = v.t / SoulVortex.LIFE;
      // pull everything nearby into the eye
      // a vortex can only hold so many souls (more per level) – it no longer drags the whole
      // screen into one clump for its own implosion and starves your close-range spells
      const pullR = v.r * 1.5;
      const c = h.query(v.x, v.y, pullR, h.buf2, v.cap);
      const pull = 220 * dt * 8;
      for (let q = 0; q < c; q++) {
        const j = h.buf2[q];
        const dx = v.x - h.x[j];
        const dy = v.y - h.y[j];
        const d = Math.hypot(dx, dy) || 1;
        if (d < 6) continue;
        // inward plus a swirl
        h.kx[j] += ((dx / d) * 0.8 - (dy / d) * 0.6) * pull;
        h.ky[j] += ((dy / d) * 0.8 + (dx / d) * 0.6) * pull;
      }
      v.tick -= dt;
      if (v.tick <= 0) {
        v.tick = 0.35;
        g.hitCircle(v.x, v.y, v.r * 0.5, v.dmg, this.src, 0);
      }
      const a = Math.min(1, v.t / 0.25);
      v.rings[0].setAlpha(0.7 * a).setRotation(-v.t * 6).setScale((v.r / 58) * (1 - 0.3 * k));
      v.rings[1].setAlpha(0.5 * a).setRotation(v.t * 9).setScale((v.r / 58) * (0.6 - 0.25 * k));
      v.glow.setAlpha(0.5 * a).setScale((v.r / 30) * 0.6);
      if (Math.random() < 0.8 * g.fx.quality) {
        const ang = Math.random() * Math.PI * 2;
        g.fx.motes.emitParticleAt(v.x + Math.cos(ang) * v.r, v.y + Math.sin(ang) * v.r, 1);
      }
      if (k >= 1) {
        // implosion
        this.implode(v);
        g.fx.ring(v.x, v.y, v.r, 8, 0xd08aff, 0.3, 1);
        for (const r of v.rings) r.destroy();
        v.glow.destroy();
        this.list.splice(i, 1);
      }
    }
  }
  /** the implosion: full damage in the eye, half at the edge */
  private implode(v: Vortex) {
    const g = this.g;
    const h = g.horde;
    const R = v.r * 0.8;
    g.fx.explosion(v.x, v.y, R, 'soul');
    sfx.explosion(true);
    const n = h.query(v.x, v.y, R, h.buf2);
    for (let q = 0; q < n; q++) {
      const j = h.buf2[q];
      const dx = h.x[j] - v.x;
      const dy = h.y[j] - v.y;
      const d = Math.hypot(dx, dy) || 1;
      const k = 1 - 0.5 * Math.min(1, d / R);
      h.damage(j, v.boom * k, this.src, (dx / d) * 150, (dy / d) * 150);
    }
    for (const b of g.bosses) if (!b.dead && (b.x - v.x) ** 2 + (b.y - v.y) ** 2 < (R + b.def.r) ** 2) b.damage(v.boom, this.src);
  }

  destroy() {
    for (const v of this.list) {
      for (const r of v.rings) r.destroy();
      v.glow.destroy();
    }
  }
}

// ================================================================== Witch Hunter
// ------------------------------------------------------------------ Silver Bolts
class SilverBolts extends Weapon {
  private t = 0.5;
  private out: number[] = [];
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const count = 1 + L(2) + L(5) + 2 * L(8) + this.s.amount;
    const targets = g.horde.nearestK(p.x, p.y, 340, count, this.out);
    if (!targets.length) {
      this.t = 0.2;
      return;
    }
    this.t = 1.15 * (L(6) ? 0.78 : 1) * this.s.cooldown;
    const dmg = (18 + 8 * L(3) + 12 * L(7)) * this.might;
    const sp = 520 * this.s.projSpeed;
    for (let k = 0; k < count; k++) {
      const j = targets[k % targets.length];
      const a = Math.atan2(g.horde.y[j] - p.y, g.horde.x[j] - p.x) + (k >= targets.length ? rand(-0.25, 0.25) : 0);
      g.proj.fire({ kind: 'knife', sheet: 'weapon-silver_bolt', x: p.x, y: p.y - 5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, pierce: 1 + 2 * L(4) + 2 * L(8), r: 5, life: 0.9 * this.s.duration, src: this.src, knock: 70 });
    }
    sfx.crossbow();
  }
}

// ------------------------------------------------------------------ Holy Water
interface Flask {
  img: Phaser.GameObjects.Image;
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  t: number;
  dur: number;
}
class HolyWater extends Weapon {
  private t = 0.9;
  private flasks: Flask[] = [];
  protected pools: Pool[] = [];
  private out: number[] = [];
  protected flaskTex = 'flask';
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const near = h.nearestK(p.x, p.y, 260, 20, this.out);
      if (!near.length) this.t = 0.3;
      else {
        this.t = 3.2 * this.s.cooldown;
        const n = 1 + L(2) + L(5) + 2 * L(8) + this.s.amount;
        for (let k = 0; k < n; k++) {
          const j = near[Math.floor(Math.random() * near.length)];
          const tx = h.x[j] + rand(-10, 10);
          const ty = h.y[j] + rand(-10, 10);
          const d = Math.hypot(tx - p.x, ty - p.y);
          const img = g.add.image(p.x, p.y - 6, this.flaskTex).setDepth(DEPTH.PROJ).setVisible(false);
          this.flasks.push({ img, x0: p.x, y0: p.y - 6, tx, ty, t: -k * 0.09, dur: 0.35 + d / 700 });
        }
        sfx.knife();
      }
    }
    for (let i = this.flasks.length - 1; i >= 0; i--) {
      const f = this.flasks[i];
      f.t += dt;
      if (f.t < 0) continue;
      const k = Math.min(1, f.t / f.dur);
      // lobbed in a high arc, tumbling
      f.img
        .setVisible(true)
        .setPosition(f.x0 + (f.tx - f.x0) * k, f.y0 + (f.ty - f.y0) * k - Math.sin(k * Math.PI) * 46)
        .setRotation(f.t * 11);
      if (k < 1) continue;
      f.img.destroy();
      this.flasks.splice(i, 1);
      this.shatter(f.tx, f.ty);
    }
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const o = this.pools[i];
      o.t += dt;
      const a = Math.max(0, Math.min(Math.min(1, o.t / 0.15), Math.min(1, (o.life - o.t) / 0.4)));
      o.disc.setAlpha(0.3 * a);
      o.glow.setAlpha((0.22 + Math.sin(o.t * 9) * 0.06) * a);
      this.sparkle(o);
      o.tick -= dt;
      if (o.tick <= 0) {
        o.tick = 0.3;
        this.poolTick(o);
      }
      if (o.t >= o.life) {
        o.disc.destroy();
        o.glow.destroy();
        this.pools.splice(i, 1);
      }
    }
  }
  protected sparkle(o: Pool) {
    const g = this.g;
    if (Math.random() < 0.6 * g.fx.quality) g.fx.sparks.emitParticleAt(o.x + rand(-o.r, o.r) * 0.7, o.y + rand(-o.r, o.r) * 0.45, 1);
  }
  protected poolTick(o: Pool) {
    this.g.hitCircle(o.x, o.y, o.r, o.dmg, this.src, 0);
  }
  /** the flask breaks: a splash, then a pool of blessed flame */
  protected shatter(x: number, y: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const r = 28 * (1 + 0.25 * L(3) + 0.25 * L(6)) * this.s.area;
    const dmg = (7 + 5 * L(4) + 8 * L(7)) * this.might;
    const life = 2.6 * (1 + 0.4 * L(4)) * this.s.duration;
    g.fx.flash(x, y, 4, r * 1.1, 0xfff0b0, 0.3, 0.8);
    g.fx.ring(x, y, 4, r, 0xd8f0ff, 0.3, 0.7);
    g.hitCircle(x, y, r * 0.8, dmg * 2, this.src, 60);
    const disc = g.add.image(x, y, 'disc').setTint(0xffc850).setAlpha(0).setScale(r / 62).setDepth(DEPTH.TELEGRAPH);
    const glow = g.add.image(x, y, 'glow').setTint(0xfff0a0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(r / 30).setDepth(DEPTH.TELEGRAPH + 1);
    this.pools.push({ x, y, r, t: 0, life, tick: 0.15, dmg, disc, glow });
    sfx.shatter();
  }
  destroy() {
    for (const f of this.flasks) f.img.destroy();
    for (const o of this.pools) {
      o.disc.destroy();
      o.glow.destroy();
    }
  }
}

// ------------------------------------------------------------------ Iron Snares
interface Trap {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  /** seconds until it can fire (being set down, re-arming) */
  wait: number;
  sprung: boolean;
  shut: number;
  rearms: number;
  life: number;
}
class IronSnares extends Weapon {
  private t = 0.4;
  private traps: Trap[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    const max = 2 + L(2) + L(5) + this.s.amount;
    this.t -= dt;
    if (this.t <= 0 && this.traps.filter((t) => !t.sprung).length < max) {
      this.t = 0.7 * this.s.cooldown;
      // set down on the way the horde is coming
      const j = h.nearest(p.x, p.y, 220);
      let x: number;
      let y: number;
      if (j >= 0) {
        const d = Math.hypot(h.x[j] - p.x, h.y[j] - p.y) || 1;
        const s = Math.min(d * 0.55, 70);
        x = p.x + ((h.x[j] - p.x) / d) * s + rand(-22, 22);
        y = p.y + ((h.y[j] - p.y) / d) * s + rand(-22, 22);
      } else {
        const a = Math.random() * Math.PI * 2;
        x = p.x + Math.cos(a) * rand(30, 80);
        y = p.y + Math.sin(a) * rand(30, 80);
      }
      const img = g.add.image(x, y, 'trap').setDepth(DEPTH.TELEGRAPH + 2).setScale(1 + 0.35 * L(6)).setAlpha(0);
      this.traps.push({ img, x, y, wait: 0.25, sprung: false, shut: 0, rearms: L(8), life: 14 });
    }
    const jaws = 16 * (1 + 0.35 * L(6)) * this.s.area;
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      t.life -= dt;
      if (t.sprung) {
        t.shut -= dt;
        if (t.shut > 0) t.img.setAlpha(Math.min(1, t.shut / 0.3));
        else if (t.rearms > 0) {
          t.rearms--;
          t.sprung = false;
          t.wait = 0.3;
          t.img.setTexture('trap').setAlpha(1);
        } else {
          t.img.destroy();
          this.traps.splice(i, 1);
        }
        continue;
      }
      t.img.setAlpha(Math.min(1, t.img.alpha + dt * 5));
      if (t.life <= 0) {
        t.img.destroy();
        this.traps.splice(i, 1);
        continue;
      }
      if (t.wait > 0) {
        t.wait -= dt;
        continue;
      }
      let hit = h.query(t.x, t.y, 9, h.buf2, 1) > 0;
      if (!hit) for (const b of g.bosses) if (!b.dead && (b.x - t.x) ** 2 + (b.y - t.y) ** 2 < (b.def.r + 6) ** 2) hit = true;
      if (hit) this.spring(t, jaws);
    }
  }
  private spring(t: Trap, r: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const dmg = (30 + 20 * L(3) + 30 * L(7)) * this.might;
    const hold = (1.6 + 0.9 * L(4)) * this.s.duration;
    const n = h.query(t.x, t.y, r, h.buf2);
    for (let q = 0; q < n; q++) {
      const j = h.buf2[q];
      h.root(j, hold);
      h.damage(j, dmg, this.src);
    }
    for (const b of g.bosses) if (!b.dead && (b.x - t.x) ** 2 + (b.y - t.y) ** 2 < (r + b.def.r) ** 2) b.damage(dmg, this.src);
    t.sprung = true;
    t.shut = 0.9;
    t.img.setTexture('trap_shut');
    g.fx.flash(t.x, t.y, 4, r * 1.2, 0xc8d0e0, 0.18, 0.6);
    for (let s = 0; s < 4; s++) g.fx.sparks.emitParticleAt(t.x + rand(-6, 6), t.y + rand(-3, 3), 1);
    sfx.snap();
  }
  destroy() {
    for (const t of this.traps) t.img.destroy();
  }
}

// ------------------------------------------------------------------ Banishing Sigil
interface Sigil {
  x: number;
  y: number;
  r: number;
  t: number;
  delay: number;
  dmg: number;
  spin: number;
}
const SIGIL_TIME = 0.9;
class BanishingSigil extends Weapon {
  private t = 1.1;
  private sigils: Sigil[] = [];
  private out: number[] = [];
  private gfx: Phaser.GameObjects.Graphics;
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    this.gfx = g.add.graphics().setDepth(DEPTH.TELEGRAPH + 3).setBlendMode(Phaser.BlendModes.ADD);
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const near = h.nearestK(p.x, p.y, 300, 24, this.out);
      if (!near.length) this.t = 0.3;
      else {
        this.t = 3.6 * (L(5) ? 0.78 : 1) * this.s.cooldown;
        const n = 1 + L(2) + L(6) + this.s.amount;
        const r = 40 * (1 + 0.25 * L(3) + 0.25 * L(7)) * this.s.area;
        const dmg = (45 + 40 * L(4) + 60 * L(8)) * this.might;
        for (let k = 0; k < n; k++) {
          const j = near[Math.floor(Math.random() * near.length)];
          this.sigils.push({ x: h.x[j], y: h.y[j], r, t: 0, delay: k * 0.2, dmg, spin: Math.random() * Math.PI });
        }
        sfx.holy();
      }
    }
    const gf = this.gfx.clear();
    for (let i = this.sigils.length - 1; i >= 0; i--) {
      const s = this.sigils[i];
      if (s.delay > 0) {
        s.delay -= dt;
        continue;
      }
      s.t += dt;
      const k = Math.min(1, s.t / SIGIL_TIME);
      const a = 0.25 + 0.65 * k;
      const rr = s.r * (0.6 + 0.4 * Math.min(1, k * 3));
      const rot = s.spin + s.t * 1.6;
      // two rings and a five-pointed star, burning brighter until it fires
      gf.lineStyle(2, 0xffd060, a).strokeCircle(s.x, s.y, rr);
      gf.lineStyle(1, 0xfff0b0, a * 0.8).strokeCircle(s.x, s.y, rr * 0.78);
      gf.lineStyle(1.5, 0xffe7a0, a);
      gf.beginPath();
      for (let v = 0; v <= 5; v++) {
        const ang = rot + ((v * 2) % 5) * ((Math.PI * 2) / 5) - Math.PI / 2;
        const vx = s.x + Math.cos(ang) * rr * 0.76;
        const vy = s.y + Math.sin(ang) * rr * 0.76;
        if (v === 0) gf.moveTo(vx, vy);
        else gf.lineTo(vx, vy);
      }
      gf.strokePath();
      if (k < 1) continue;
      this.sigils.splice(i, 1);
      g.fx.flash(s.x, s.y - 30, 10, s.r * 1.3, 0xfff6c8, 0.35, 0.9);
      g.explode(s.x, s.y, s.r, s.dmg, this.src, 'holy');
    }
  }
  destroy() {
    this.gfx.destroy();
  }
}

// ================================================================== Elf Ranger
// ------------------------------------------------------------------ Elven Arrows
class ElvenArrows extends Weapon {
  private t = 0.4;
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const j = g.horde.nearest(p.x, p.y, 320);
    if (j < 0) {
      this.t = 0.2;
      return;
    }
    this.t = 0.95 * (L(6) ? 0.78 : 1) * this.s.cooldown;
    const count = 3 + L(2) + L(5) + 2 * L(8) + this.s.amount;
    const dmg = (9 + 5 * L(3) + 7 * L(7)) * this.might;
    const sp = 480 * this.s.projSpeed;
    const base = Math.atan2(g.horde.y[j] - p.y, g.horde.x[j] - p.x);
    // a fan: wider with more arrows, but never more than ~50°
    const spread = Math.min(0.9, 0.16 * (count - 1));
    for (let k = 0; k < count; k++) {
      const a = base + (count > 1 ? (k / (count - 1) - 0.5) * spread : 0);
      g.proj.fire({ kind: 'knife', sheet: 'weapon-arrow', x: p.x, y: p.y - 5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, pierce: L(4) + L(8), r: 5, life: 0.85 * this.s.duration, src: this.src, knock: 45 });
    }
    sfx.bow();
  }
}

// ------------------------------------------------------------------ Arrow Rain
interface FallingArrow {
  img: Phaser.GameObjects.Image;
  tx: number;
  ty: number;
  t: number;
  delay: number;
  /** after landing: how long it stays stuck in the ground */
  stuck: number;
}
const RAIN_FALL = 0.32;
class ArrowRain extends Weapon {
  private t = 1;
  private arrows: FallingArrow[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 3.8 * (L(6) ? 0.78 : 1) * this.s.cooldown;
      const volleys = 1 + L(5) + L(8);
      const per = 10 + 4 * L(2) + 6 * L(8) + 2 * this.s.amount;
      const r = 44 * (1 + 0.25 * L(3)) * this.s.area;
      const view = g.cameras.main.worldView;
      for (let v = 0; v < volleys; v++) {
        const j = h.randomIn(view);
        const cx = j >= 0 ? h.x[j] : g.player.x + rand(-120, 120);
        const cy = j >= 0 ? h.y[j] : g.player.y + rand(-90, 90);
        g.fx.decal(cx, cy, r, 0xc8e0a0, 1.2 + v * 0.4, 0.04, 0.22);
        for (let k = 0; k < per; k++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * r;
          const img = g.add.image(0, 0, 'weapon-arrow', 'r16').setDepth(DEPTH.PROJ).setVisible(false);
          this.arrows.push({ img, tx: cx + Math.cos(a) * d, ty: cy + Math.sin(a) * d * 0.8, t: 0, delay: v * 0.4 + Math.random() * 0.75, stuck: 0 });
        }
      }
    }
    const dmg = (10 + 4 * L(4) + 6 * L(7)) * this.might;
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      if (a.delay > 0) {
        a.delay -= dt;
        if (a.delay <= 0) sfx.bow();
        continue;
      }
      if (a.stuck > 0) {
        a.stuck -= dt;
        a.img.setAlpha(Math.min(1, a.stuck / 0.25));
        if (a.stuck <= 0) {
          a.img.destroy();
          this.arrows.splice(i, 1);
        }
        continue;
      }
      a.t += dt;
      const k = Math.min(1, a.t / RAIN_FALL);
      a.img.setVisible(true).setPosition(a.tx - 30 * (1 - k), a.ty - 150 * (1 - k) - 6);
      if (k < 1) continue;
      // it lands: a small hit where it strikes, then it stays stuck in the ground for a moment
      g.hitCircle(a.tx, a.ty, 11, dmg, this.src, 25);
      a.stuck = 0.6;
      a.img.setDepth(DEPTH.TELEGRAPH + 2);
      if (Math.random() < 0.4) g.fx.hitSpark(a.tx, a.ty);
    }
  }
  destroy() {
    for (const a of this.arrows) a.img.destroy();
  }
}

// ------------------------------------------------------------------ Thornroot
interface Thorns {
  x: number;
  y: number;
  r: number;
  t: number;
  delay: number;
  hold: number;
  dmg: number;
  /** spike angles and lengths */
  spikes: number[];
  burst: boolean;
}
class Thornroot extends Weapon {
  private t = 0.8;
  private patches: Thorns[] = [];
  private out: number[] = [];
  private gfx: Phaser.GameObjects.Graphics;
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    this.gfx = g.add.graphics().setDepth(DEPTH.TELEGRAPH + 3);
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const near = h.nearestK(p.x, p.y, 300, 20, this.out);
      if (!near.length) this.t = 0.3;
      else {
        this.t = 2.8 * this.s.cooldown;
        const n = 2 + L(2) + L(5) + 2 * L(8) + this.s.amount;
        const r = 22 * (1 + 0.3 * L(6)) * this.s.area;
        const dmg = (14 + 8 * L(3) + 12 * L(7)) * this.might;
        const hold = (1.2 + 0.8 * L(4)) * this.s.duration;
        for (let k = 0; k < n; k++) {
          const j = near[Math.floor(Math.random() * near.length)];
          const spikes: number[] = [];
          for (let s = 0; s < 9; s++) spikes.push(rand(0, Math.PI * 2), rand(0.35, 1));
          this.patches.push({ x: h.x[j] + rand(-6, 6), y: h.y[j] + rand(-6, 6), r, t: 0, delay: k * 0.07, hold, dmg, spikes, burst: false });
        }
      }
    }
    const gf = this.gfx.clear();
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const o = this.patches[i];
      if (o.delay > 0) {
        o.delay -= dt;
        continue;
      }
      if (!o.burst) {
        o.burst = true;
        const c = h.query(o.x, o.y, o.r, h.buf2);
        for (let q = 0; q < c; q++) {
          const j = h.buf2[q];
          h.root(j, o.hold);
          h.damage(j, o.dmg, this.src);
        }
        for (const b of g.bosses) if (!b.dead && (b.x - o.x) ** 2 + (b.y - o.y) ** 2 < (o.r + b.def.r) ** 2) b.damage(o.dmg, this.src);
        g.fx.decal(o.x, o.y, o.r, 0x3a5a22, o.hold + 0.3, 0.35, 0);
        g.fx.venomE.explode(Math.round(6 * g.fx.quality), o.x, o.y);
        sfx.thorns();
      }
      o.t += dt;
      const grow = Math.min(1, o.t / 0.14);
      const fade = Math.min(1, (o.hold - o.t) / 0.35);
      if (fade <= 0) {
        this.patches.splice(i, 1);
        continue;
      }
      // brambles: thorny spikes bursting up out of the ground
      for (let s = 0; s < o.spikes.length; s += 2) {
        const a = o.spikes[s];
        const len = o.spikes[s + 1] * o.r * grow;
        const bx = o.x + Math.cos(a) * o.r * 0.55 * o.spikes[s + 1];
        const by = o.y + Math.sin(a) * o.r * 0.35 * o.spikes[s + 1];
        const tipX = bx + Math.cos(a) * len * 0.25;
        const tipY = by - len * 0.9;
        gf.fillStyle(0x2a3a1a, fade).fillTriangle(bx - 3, by, bx + 3, by, tipX, tipY);
        gf.fillStyle(0x5a7a32, fade).fillTriangle(bx - 1.5, by, bx + 1.5, by, tipX, tipY + 1);
        gf.fillStyle(0xc8d890, fade).fillRect(tipX - 0.5, tipY, 1, 1);
      }
    }
  }
  destroy() {
    this.gfx.destroy();
  }
}

// ------------------------------------------------------------------ Gale Shot
class GaleShot extends Weapon {
  private t = 1;
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const j = g.horde.nearest(p.x, p.y, 340);
    if (j < 0) {
      this.t = 0.3;
      return;
    }
    this.t = 2.6 * (L(5) ? 0.75 : 1) * this.s.cooldown;
    const n = 1 + L(2) + L(6) + 2 * L(8) + this.s.amount;
    const dmg = (30 + 20 * L(3) + 30 * L(7)) * this.might;
    const big = 1 + 0.35 * L(4);
    const sp = 560 * this.s.projSpeed;
    const base = Math.atan2(g.horde.y[j] - p.y, g.horde.x[j] - p.x);
    for (let k = 0; k < n; k++) {
      const a = base + (k === 0 ? 0 : (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI * 2) / Math.max(n, 3));
      g.proj.fire({ kind: 'knife', sheet: 'weapon-arrow', x: p.x, y: p.y - 5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, pierce: 9999, r: 10 * big * Math.sqrt(this.s.area), life: 1.1 * this.s.duration, src: this.src, knock: 200 * big, scale: 1.7 * big, trail: true });
    }
    g.fx.ring(p.x, p.y - 4, 4, 26, 0xd8f0ff, 0.25, 0.6);
    sfx.gale();
  }
}

// ================================================================== Plague Doctor
// ------------------------------------------------------------------ Miasma
/** a choking cloud that drifts after you and rots everything inside */
class Miasma extends Weapon {
  private t = 0.3;
  private cx = 0;
  private cy = 0;
  private puffs: Phaser.GameObjects.Image[] = [];
  private age = 0;
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    this.cx = g.player.x;
    this.cy = g.player.y;
    for (let k = 0; k < 6; k++) this.puffs.push(g.add.image(0, 0, 'glow').setTint(k % 2 ? 0x6a9a30 : 0x8aba40).setAlpha(0.16).setDepth(DEPTH.GEMS - 1));
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const r = 40 * (1 + 0.2 * L(2) + 0.2 * L(5) + 0.3 * L(8)) * this.s.area;
    // the cloud lags behind you a little, like smoke
    const k = Math.min(1, dt * 3.5);
    this.cx += (p.x - this.cx) * k;
    this.cy += (p.y - this.cy) * k;
    this.age += dt;
    this.puffs.forEach((img, i) => {
      const a = this.age * (0.5 + i * 0.07) + (i * Math.PI * 2) / this.puffs.length;
      const d = r * (0.35 + 0.15 * Math.sin(this.age * 1.3 + i));
      img.setPosition(this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d * 0.7).setScale((r / 34) * (0.8 + 0.2 * Math.sin(this.age * 2 + i)));
    });
    if (Math.random() < 0.7 * g.fx.quality) g.fx.venomE.emitParticleAt(this.cx + rand(-r, r) * 0.7, this.cy + rand(-r, r) * 0.5, 1);
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.55 * (L(4) ? 0.75 : 1) * this.s.cooldown;
    const dmg = (3 + 2 * L(3) + 3 * L(6) + 3 * L(8)) * (L(7) ? 1.3 : 1) * this.might;
    g.hitCircle(this.cx, this.cy, r, dmg, this.src, 0);
    sfx.miasma();
  }
  destroy() {
    for (const img of this.puffs) img.destroy();
  }
}

// ------------------------------------------------------------------ Contagion
const SICK_CAP = 140;
/** a sickness that eats at its victims and leaps to their neighbours when they die */
class Contagion extends Weapon {
  private t = 0.6;
  private tick = 0.5;
  private sick: number[] = [];
  private out: number[] = [];
  /** its own query buffer: spreading runs inside other spells' hit loops */
  private near = new Int32Array(64);
  private onKill = (i: number, x: number, y: number) => this.spread(i, x, y);
  constructor(g: GameScene, def: WeaponDef, src: number) {
    super(g, def, src);
    g.killHooks.add(this.onKill);
  }
  private get hold() {
    return 3 * (1 + 0.25 * this.at(8)) * this.s.duration;
  }
  /** mark an enemy sick (Blight Flask uses this too) */
  infect(j: number) {
    const h = this.g.horde;
    if (h.state[j] !== 1) return;
    if (h.infect[j] <= 0) {
      // a cap on the sick at once keeps the plague from eating a whole horde in seconds
      if (this.sick.length >= SICK_CAP + 40 * this.at(8)) return;
      this.sick.push(j);
    }
    h.infect[j] = this.hold;
  }
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const n = 3 + L(2) + 2 * L(6) + this.s.amount;
      const near = h.nearestK(p.x, p.y, 300, n, this.out);
      if (!near.length) this.t = 0.3;
      else {
        this.t = 2.4 * (L(5) ? 0.75 : 1) * this.s.cooldown;
        for (const j of near) {
          this.infect(j);
          g.fx.venomE.explode(Math.round(4 * g.fx.quality), h.x[j], h.y[j]);
        }
        sfx.poison();
      }
    }
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.5;
    const dmg = (3 + 2 * L(3) + 3 * L(7)) * this.might;
    // rebuilt each tick: a death in here can spread the sickness and add to the new list
    const list = this.sick;
    this.sick = [];
    for (const j of list) {
      if (h.state[j] !== 1 || h.infect[j] <= 0) continue;
      h.infect[j] -= 0.5;
      h.damage(j, dmg, this.src);
      if (h.state[j] === 1 && h.infect[j] > 0) this.sick.push(j);
      else if (h.state[j] === 1) h.infect[j] = 0;
    }
  }
  /** a sick enemy died: the sickness leaps to the nearest healthy ones */
  private spread(i: number, x: number, y: number) {
    const h = this.g.horde;
    if (h.infect[i] <= 0) return;
    h.infect[i] = 0;
    const L = this.at.bind(this);
    const n = h.query(x, y, 34 * (1 + 0.3 * L(4)) * this.s.area, this.near, this.near.length);
    let left = 1 + L(4) + L(8);
    for (let q = 0; q < n && left > 0; q++) {
      const j = this.near[q];
      if (j === i || h.infect[j] > 0) continue;
      this.infect(j);
      left--;
    }
    if (Math.random() < 0.5) this.g.fx.venomE.explode(Math.round(5 * this.g.fx.quality), x, y);
  }
  destroy() {
    this.g.killHooks.delete(this.onKill);
    for (const j of this.sick) this.g.horde.infect[j] = 0;
  }
}

// ------------------------------------------------------------------ Blight Flask
/** Holy Water's dark twin: flasks of plague that leave festering pools (and spread Contagion) */
class BlightFlask extends HolyWater {
  protected flaskTex = 'blight_flask';
  private buf = new Int32Array(48);
  protected sparkle(o: Pool) {
    const g = this.g;
    if (Math.random() < 0.6 * g.fx.quality) g.fx.venomE.emitParticleAt(o.x + rand(-o.r, o.r) * 0.7, o.y + rand(-o.r, o.r) * 0.45, 1);
  }
  protected poolTick(o: Pool) {
    const g = this.g;
    g.hitCircle(o.x, o.y, o.r, o.dmg, this.src, 0);
    // wading through a pool makes you sick, if the Plague Doctor knows Contagion
    const c = g.arsenal.weapons.find((w) => w.def.id === 'contagion') as Contagion | undefined;
    if (!c) return;
    const n = g.horde.query(o.x, o.y, o.r, this.buf, this.buf.length);
    for (let q = 0; q < n; q++) c.infect(this.buf[q]);
  }
  protected shatter(x: number, y: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const r = 30 * (1 + 0.25 * L(3) + 0.25 * L(6)) * this.s.area;
    const dmg = (5 + 3 * L(4) + 5 * L(7)) * this.might;
    const life = 3 * (1 + 0.4 * L(4)) * this.s.duration;
    g.fx.ring(x, y, 4, r, 0xb8f070, 0.3, 0.7);
    g.fx.venomE.explode(Math.round(14 * g.fx.quality), x, y);
    g.hitCircle(x, y, r * 0.8, dmg * 1.5, this.src, 50);
    const disc = g.add.image(x, y, 'disc').setTint(0x4a7a1a).setAlpha(0).setScale(r / 62).setDepth(DEPTH.TELEGRAPH);
    const glow = g.add.image(x, y, 'glow').setTint(0x9aff50).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(r / 32).setDepth(DEPTH.TELEGRAPH + 1);
    this.pools.push({ x, y, r, t: 0, life, tick: 0.15, dmg, disc, glow });
    sfx.shatter();
    sfx.poison();
  }
}

// ------------------------------------------------------------------ Rat Tide
interface Rat {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  delay: number;
  life: number;
  bite: number;
  step: number;
}
/** a pack of plague rats pours out in a line and tears through the horde */
class RatTide extends Weapon {
  private t = 1.2;
  private rats: Rat[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      const j = h.nearest(p.x, p.y, 360);
      if (j < 0) this.t = 0.3;
      else {
        this.t = 3.4 * (L(6) ? 0.75 : 1) * this.s.cooldown;
        const n = 6 + 2 * L(2) + 3 * L(5) + 4 * L(8) + 2 * this.s.amount;
        const a = Math.atan2(h.y[j] - p.y, h.x[j] - p.x);
        const sp = 240 * (L(4) ? 1.25 : 1) * this.s.projSpeed;
        const life = 1.5 * (L(4) ? 1.3 : 1) * this.s.duration;
        // a ragged rank, side by side across the line of the run
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * 7 + rand(-2, 2);
          const x = p.x + nx * off - Math.cos(a) * rand(4, 18);
          const y = p.y + ny * off - Math.sin(a) * rand(4, 18);
          const img = g.add.image(x, y, 'rat0').setDepth(DEPTH.PROJ).setVisible(false).setFlipX(Math.cos(a) < 0);
          const s = sp * rand(0.9, 1.1);
          this.rats.push({ img, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, delay: rand(0, 0.25), life, bite: 0, step: rand(0, 1) });
        }
        sfx.rats();
      }
    }
    const dmg = (6 + 3 * L(3) + 5 * L(7)) * this.might;
    for (let i = this.rats.length - 1; i >= 0; i--) {
      const r = this.rats[i];
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.life -= dt;
      if (r.life <= 0) {
        r.img.destroy();
        this.rats.splice(i, 1);
        continue;
      }
      // scurrying: a little weave, two frames
      r.step += dt * 14;
      r.x += r.vx * dt;
      r.y += r.vy * dt + Math.sin(r.step * 0.7) * 0.4;
      r.img.setVisible(true).setPosition(r.x, r.y).setTexture(Math.floor(r.step) % 2 ? 'rat1' : 'rat0').setAlpha(Math.min(1, r.life / 0.25));
      r.bite -= dt;
      if (r.bite <= 0) {
        r.bite = 0.14;
        g.hitCircle(r.x, r.y, 7, dmg, this.src, 25);
      }
    }
  }
  destroy() {
    for (const r of this.rats) r.img.destroy();
  }
}

// ================================================================== Necromancer
// ------------------------------------------------------------------ Bone Spear
class BoneSpear extends Weapon {
  private t = 0.5;
  private out: number[] = [];
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const count = 1 + L(2) + L(5) + 2 * L(8) + this.s.amount;
    const targets = g.horde.nearestK(p.x, p.y, 340, count, this.out);
    if (!targets.length) {
      this.t = 0.2;
      return;
    }
    this.t = 1.1 * (L(6) ? 0.78 : 1) * this.s.cooldown;
    const dmg = (24 + 12 * L(3) + 18 * L(7)) * this.might;
    const sp = 500 * this.s.projSpeed;
    for (let k = 0; k < count; k++) {
      const j = targets[k % targets.length];
      const a = Math.atan2(g.horde.y[j] - p.y, g.horde.x[j] - p.x) + (k >= targets.length ? rand(-0.25, 0.25) : 0);
      g.proj.fire({ kind: 'knife', sheet: 'weapon-bone_spear', x: p.x, y: p.y - 5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, pierce: 4 + 2 * L(4) + 4 * L(8), r: 5, life: 1 * this.s.duration, src: this.src, knock: 90 });
    }
    sfx.boneSpear();
  }
}

// ------------------------------------------------------------------ Raise Dead
interface Thrall {
  spr: Phaser.GameObjects.Sprite;
  key: string;
  hh: number;
  x: number;
  y: number;
  life: number;
  max: number;
  atk: number;
  aim: number;
  target: number;
  anim: number;
  speed: number;
}
const THRALL_TINT = 0x9affb4;
/** what crawls up out of the ground when no fresh dead are near */
const THRALL_KINDS = ['hollow', 'ghoul', 'mummy', 'legionary'].map((id) => ENEMIES.findIndex((e) => e.id === id));
/** thralls rise around you, ghost-green, and turn on the horde (the fresh dead first) */
class RaiseDead extends Weapon {
  private t = 1.2;
  private thralls: Thrall[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 3.6 * (L(6) ? 0.75 : 1) * this.s.cooldown;
      const cap = 6 + 2 * L(3) + 3 * L(7) + 2 * this.s.amount;
      let n = Math.min(1 + L(2) + L(5) + 2 * L(8) + this.s.amount, cap - this.thralls.length);
      if (n > 0) sfx.raise();
      // the freshest dead near you get up first, wearing the face they died with
      for (let k = g.corpses.length - 1; k >= 0 && n > 0; k--) {
        const c = g.corpses[k];
        if (c.used || g.clock - c.t > 6 || (c.x - p.x) ** 2 + (c.y - p.y) ** 2 > 280 * 280) continue;
        c.used = true;
        n--;
        this.rise(c.x, c.y, c.type);
      }
      // no dead to hand: thralls claw their way up out of the ground around you
      for (; n > 0; n--) {
        const a = rand(0, Math.PI * 2);
        const d = rand(26, 46);
        this.rise(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.7, THRALL_KINDS[Math.floor(Math.random() * THRALL_KINDS.length)]);
      }
    }
    const dmg = (15 + 7 * L(4) + 11 * L(8)) * this.might;
    // every claw lands as a cleave: one thrall against a horde has to hit many at once
    const cleave = 28 * (1 + 0.25 * L(4) + 0.25 * L(8)) * this.s.area;
    for (let i = this.thralls.length - 1; i >= 0; i--) {
      const o = this.thralls[i];
      o.life -= dt;
      if (o.life <= 0) {
        g.fx.venomE.explode(Math.round(5 * g.fx.quality), o.x, o.y);
        o.spr.destroy();
        this.thralls.splice(i, 1);
        continue;
      }
      // pick a target now and then: the nearest of the horde
      o.aim -= dt;
      if (o.aim <= 0 || o.target < 0 || h.state[o.target] !== 1) {
        o.aim = 0.3;
        o.target = h.nearest(o.x, o.y, 170);
      }
      let tx = p.x;
      let ty = p.y;
      let reach = 40;
      if (o.target >= 0) {
        tx = h.x[o.target];
        ty = h.y[o.target];
        reach = 11 + h.r[o.target];
      }
      const dx = tx - o.x;
      const dy = ty - o.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > reach) {
        o.x += (dx / d) * o.speed * dt;
        o.y += (dy / d) * o.speed * dt;
        o.anim += dt * 8;
        if (Math.abs(dx) > 2) o.spr.setFlipX(dx < 0);
      } else if (o.target >= 0) {
        o.atk -= dt;
        if (o.atk <= 0) {
          o.atk = 0.4;
          const cx = (o.x + tx) / 2;
          const cy = (o.y + ty) / 2;
          g.hitCircle(cx, cy, cleave, dmg, this.src, 70);
          g.fx.ring(cx, cy, cleave * 0.3, cleave, 0x7dff9a, 0.2, 0.55);
          if (Math.random() < 0.4) g.fx.hitSpark(tx, ty);
        }
      }
      const fade = Math.min(1, o.life / 0.4, (o.max - o.life) / 0.3);
      o.spr
        .setPosition(Math.round(o.x), Math.round(o.y + o.hh))
        .setFrame(`walk${Math.floor(o.anim) % 4}`)
        .setAlpha(0.85 * fade);
      if (Math.random() < 0.08 * g.fx.quality) g.fx.motes.emitParticleAt(o.x, o.y - 4, 1);
    }
  }
  private rise(x: number, y: number, type: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const def = ENEMIES[type];
    const life = 8 * (1 + 0.25 * L(4)) * this.s.duration;
    const spr = g.add.sprite(x, y + def.hh, def.key, 'walk0').setOrigin(0.5, 1).setTint(THRALL_TINT).setDepth(DEPTH.ENEMY + 1).setAlpha(0);
    this.thralls.push({ spr, key: def.key, hh: def.hh, x, y, life, max: life, atk: 0.3, aim: 0, target: -1, anim: 0, speed: Math.max(70, def.speed * 1.8) });
    g.fx.ring(x, y, 2, 18, 0x7dff9a, 0.35, 0.7);
    g.fx.venomE.explode(Math.round(6 * g.fx.quality), x, y);
  }
  destroy() {
    for (const o of this.thralls) o.spr.destroy();
  }
}

// ------------------------------------------------------------------ Corpse Burst
/** fresh corpses swell and burst. A burst can't set off another in the same cast: no chains */
class CorpseBurst extends Weapon {
  private t = 1.4;
  update(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    const L = this.at.bind(this);
    const g = this.g;
    const p = g.player;
    const n = 3 + L(2) + L(6) + 2 * L(8) + this.s.amount;
    const r = 38 * (1 + 0.25 * L(3) + 0.25 * L(7)) * this.s.area;
    const dmg = (38 + 20 * L(4) + 32 * L(8)) * this.might;
    // choose first, then burst: the dead this cast makes wait for the next one
    const picks = [];
    for (let k = g.corpses.length - 1; k >= 0 && picks.length < n; k--) {
      const c = g.corpses[k];
      if (c.used || g.clock - c.t > 5 || (c.x - p.x) ** 2 + (c.y - p.y) ** 2 > 300 * 300) continue;
      c.used = true;
      picks.push(c);
    }
    if (!picks.length) {
      this.t = 0.3;
      return;
    }
    this.t = 2.1 * (L(5) ? 0.75 : 1) * this.s.cooldown;
    picks.forEach((c, k) =>
      g.time.delayedCall(k * 70, () => {
        if (!g.arsenal.weapons.includes(this)) return;
        g.fx.explosion(c.x, c.y, r, 'dark');
        g.fx.venomE.explode(Math.round(8 * g.fx.quality), c.x, c.y);
        g.hitCircle(c.x, c.y, r, dmg, this.src, 140);
        sfx.corpseBurst();
      }),
    );
  }
}

// ------------------------------------------------------------------ Bone Storm
interface Squall {
  x: number;
  y: number;
  t: number;
  life: number;
  r: number;
  dmg: number;
  tick: number;
  aim: number;
  target: number;
  spin: number;
  shards: Phaser.GameObjects.Image[];
  /** the whirling dust under the shards */
  dust: Phaser.GameObjects.Image;
}
const SHARDS = 12;
/** whirlwinds of bone shards that roam into the horde and grind up everything inside */
class BoneStorm extends Weapon {
  private t = 1;
  private storms: Squall[] = [];
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    this.t -= dt;
    if (this.t <= 0) {
      if (!h.alive) this.t = 0.4;
      else {
        this.t = 4.2 * (L(6) ? 0.78 : 1) * this.s.cooldown;
        const n = 1 + L(2) + L(5) + L(8) + this.s.amount;
        const r = 34 * (1 + 0.25 * L(3) + 0.25 * L(7)) * this.s.area;
        const life = 3.5 * (1 + 0.3 * L(4)) * this.s.duration;
        const dmg = (7 + 4 * L(4) + 6 * L(7)) * this.might;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + rand(0, 1);
          const shards: Phaser.GameObjects.Image[] = [];
          for (let i = 0; i < SHARDS; i++) shards.push(g.add.image(0, 0, 'weapon-bone_spear', 'r0').setDepth(DEPTH.PROJ).setScale(0.7).setAlpha(0));
          const dust = g.add.image(p.x, p.y, 'disc').setTint(0xc8bea0).setAlpha(0).setScale(r / 62, (r / 62) * 0.6).setDepth(DEPTH.TELEGRAPH + 1);
          this.storms.push({ x: p.x + Math.cos(a) * 20, y: p.y + Math.sin(a) * 14, t: 0, life, r, dmg, tick: 0, aim: 0, target: -1, spin: rand(0, 6), shards, dust });
        }
        sfx.boneStorm();
      }
    }
    for (let i = this.storms.length - 1; i >= 0; i--) {
      const o = this.storms[i];
      o.t += dt;
      if (o.t >= o.life) {
        for (const sh of o.shards) sh.destroy();
        o.dust.destroy();
        this.storms.splice(i, 1);
        continue;
      }
      // it hunts: drifts toward the nearest knot of the horde, never far from you
      o.aim -= dt;
      if (o.aim <= 0 || o.target < 0 || h.state[o.target] !== 1) {
        o.aim = 0.5;
        o.target = h.nearest(o.x, o.y, 220);
      }
      let tx = p.x;
      let ty = p.y;
      if (o.target >= 0 && (h.x[o.target] - p.x) ** 2 + (h.y[o.target] - p.y) ** 2 < 300 * 300) {
        tx = h.x[o.target];
        ty = h.y[o.target];
      }
      const dx = tx - o.x;
      const dy = ty - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = Math.min(d / dt, 75);
      o.x += (dx / d) * sp * dt;
      o.y += (dy / d) * sp * dt;
      o.tick -= dt;
      if (o.tick <= 0) {
        o.tick = 0.2;
        g.hitCircle(o.x, o.y, o.r, o.dmg, this.src, 0);
        // a gentle pull keeps the caught inside the storm
        g.knockback(o.x, o.y, o.r * 1.2, -35);
      }
      // the shards: three rings spinning at different speeds, each flying along its circle
      o.spin += dt * 7;
      const fade = Math.min(1, o.t / 0.25, (o.life - o.t) / 0.35);
      o.dust.setPosition(o.x, o.y).setAlpha(0.16 * fade).setRotation(o.spin * 0.5);
      o.shards.forEach((sh, k) => {
        const ring = k % 3;
        const a = o.spin * (1 + ring * 0.35) + (k / SHARDS) * Math.PI * 2;
        const rr = o.r * (0.35 + ring * 0.3);
        const deg = ((a + Math.PI / 2) * 180) / Math.PI;
        sh.setPosition(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr * 0.6 - 4)
          .setFrame(`r${(((Math.round(deg / 5) % 72) + 72) % 72) | 0}`)
          .setAlpha(0.9 * fade);
      });
      if (Math.random() < 0.3 * g.fx.quality) g.fx.smoke.emitParticleAt(o.x + rand(-o.r, o.r) * 0.6, o.y + rand(-o.r, o.r) * 0.4, 1);
    }
  }
  destroy() {
    for (const o of this.storms) {
      for (const sh of o.shards) sh.destroy();
      o.dust.destroy();
    }
  }
}

// ------------------------------------------------------------------ Summon Skulls
interface Skull {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  /** 0 circling, 1 diving at a foe, 2 flying home */
  st: 0 | 1 | 2;
  tx: number;
  ty: number;
  cd: number;
}
/**
 * Burning skulls circle the Necromancer. Each dives at the foe closest to him, bursts against it
 * (hurting and shoving back everything around) and flies home. They guard: the nearest foe first.
 */
class SummonSkulls extends Weapon {
  private skulls: Skull[] = [];
  private spin = 0;
  update(dt: number) {
    const L = this.at.bind(this);
    const g = this.g;
    const h = g.horde;
    const p = g.player;
    const n = 3 + L(2) + L(4) + L(5) + 2 * L(8) + this.s.amount;
    while (this.skulls.length < n) {
      const img = g.add.image(p.x, p.y, 'skull_minion').setDepth(DEPTH.PROJ + 1);
      this.skulls.push({ img, x: p.x, y: p.y - 10, st: 2, tx: 0, ty: 0, cd: this.skulls.length * 0.15 });
    }
    const orbit = 26 * (1 + 0.1 * L(3));
    const reach = 120 * (1 + 0.15 * L(6)) * this.s.area;
    const r = 22 * (1 + 0.25 * L(3) + 0.25 * L(7)) * this.s.area;
    const dmg = (12 + 6 * L(4) + 10 * L(7)) * this.might;
    const rest = 0.65 * (L(6) ? 0.75 : 1) * this.s.cooldown;
    this.spin += dt * 2.6;
    this.skulls.forEach((k, i) => {
      const a = this.spin + (i / this.skulls.length) * Math.PI * 2;
      const hx = p.x + Math.cos(a) * orbit;
      const hy = p.y - 6 + Math.sin(a) * orbit * 0.6;
      k.cd -= dt;
      if (k.st === 0) {
        k.x = hx;
        k.y = hy;
        if (k.cd <= 0) {
          // guard first: the foe closest to him
          const j = h.nearest(p.x, p.y, reach);
          if (j >= 0) {
            k.st = 1;
            k.tx = h.x[j] + rand(-4, 4);
            k.ty = h.y[j] + rand(-4, 4);
          } else k.cd = 0.15;
        }
      } else {
        const tx = k.st === 1 ? k.tx : hx;
        const ty = k.st === 1 ? k.ty : hy;
        const dx = tx - k.x;
        const dy = ty - k.y;
        const d = Math.hypot(dx, dy) || 1;
        const step = (k.st === 1 ? 360 : 300) * dt;
        if (d <= step) {
          k.x = tx;
          k.y = ty;
          if (k.st === 1) {
            // the skull bursts against the horde: everything around is hit and shoved off
            g.hitCircle(k.x, k.y, r, dmg, this.src, 160);
            g.fx.ring(k.x, k.y, r * 0.3, r, 0x7dff9a, 0.25, 0.7);
            g.fx.venomE.explode(Math.round(5 * g.fx.quality), k.x, k.y);
            sfx.skull();
            k.st = 2;
          } else {
            k.st = 0;
            k.cd = rest;
          }
        } else {
          k.x += (dx / d) * step;
          k.y += (dy / d) * step;
          if (Math.random() < 0.4 * g.fx.quality) g.fx.motes.emitParticleAt(k.x, k.y, 1);
        }
        if (Math.abs(dx) > 1) k.img.setFlipX(dx < 0);
      }
      k.img.setPosition(Math.round(k.x), Math.round(k.y + Math.sin(this.spin * 3 + i) * 1.5));
    });
  }
  destroy() {
    for (const k of this.skulls) k.img.destroy();
  }
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'bolt',
    name: 'Soul Bolt',
    icon: 'spell:bolt',
    max: 8,
    desc: ['Lost souls hunt the nearest foes.', '+1 bolt', '+5 damage', '+1 bolt', 'Pierces +1', '+1 bolt', '+6 damage', 'Pierces +1, fires faster'],
    make: (g, d, s) => new SoulBolt(g, d, s),
  },
  {
    id: 'ember',
    name: 'Ember Orb',
    icon: 'spell:ember',
    max: 8,
    desc: ['Hurls orbs of flame that burst on impact.', '+1 orb', '+25% blast radius', '+10 damage', '+1 orb', '+25% blast radius', '+16 damage', '+2 orbs'],
    make: (g, d, s) => new EmberOrb(g, d, s),
  },
  {
    id: 'blades',
    name: 'Spectral Blades',
    icon: 'spell:blades',
    max: 8,
    desc: ['Swords circle you, cutting all they pass.', '+1 blade', '+6 damage, wider orbit', '+1 blade', 'Spins faster', '+1 blade', '+10 damage, wider orbit', '+2 blades'],
    make: (g, d, s) => new Blades(g, d, s),
  },
  {
    id: 'axes',
    name: 'Ashen Axes',
    icon: 'spell:axes',
    max: 8,
    desc: ['Hurls axes that cleave out and fly back.', '+1 axe', '+10 damage', 'Cleaves +6 more', '+1 axe', '+12 damage', '+1 axe', 'Bigger axes'],
    make: (g, d, s) => new Axes(g, d, s),
  },
  {
    id: 'knives',
    name: 'Hunter Knives',
    icon: 'spell:knives',
    max: 8,
    desc: ['A stream of knives where you are heading.', '+1 knife', '+1 knife', '+5 damage', 'Pierces +1', '+1 knife, throws faster', '+6 damage', '+2 knives, pierces +1'],
    make: (g, d, s) => new Knives(g, d, s),
  },
  {
    id: 'frost',
    name: 'Frost Nova',
    icon: 'spell:frost',
    max: 8,
    desc: ['A freezing blast that locks foes in ice.', '+22% radius', '+7 damage', 'Freezes longer', 'Casts faster', '+22% radius', '+12 damage', 'Casts twice'],
    make: (g, d, s) => new FrostNova(g, d, s),
  },
  {
    id: 'storm',
    name: 'Storm Call',
    icon: 'spell:storm',
    max: 8,
    desc: ['Lightning strikes and arcs between foes.', '+1 strike', '+14 damage', '+1 arc', '+1 strike', 'Strikes faster', '+2 arcs, +12 damage', '+2 strikes'],
    make: (g, d, s) => new Storm(g, d, s),
  },
  {
    id: 'meteor',
    name: 'Ashfall',
    icon: 'spell:meteor',
    max: 8,
    desc: ['Burning stars crash into the horde.', '+1 meteor', '+25% blast radius', '+25 damage', '+1 meteor', 'Falls more often', '+1 meteor', '+35 damage, bigger blasts'],
    make: (g, d, s) => new Ashfall(g, d, s),
  },
  {
    id: 'aura',
    name: 'Hallowed Ground',
    icon: 'spell:aura',
    max: 8,
    desc: ['Holy light burns all who come close.', 'Wider', '+2 damage', 'Wider', 'Burns faster', '+3 damage', 'Much wider', '+4 damage'],
    make: (g, d, s) => new Hallowed(g, d, s),
  },
  {
    id: 'chain',
    name: 'Chain Lightning',
    icon: 'spell:chain',
    max: 8,
    desc: ['A bolt leaps from you through a line of foes.', '+1 chain', '+4 jumps', '+12 damage', '+1 chain', '+5 jumps', '+20 damage', '+1 chain, +8 jumps, casts faster'],
    make: (g, d, s) => new ChainLightning(g, d, s),
  },
  {
    id: 'scythe',
    name: "Reaper's Sweep",
    icon: 'spell:scythe',
    max: 8,
    desc: ['A great scythe reaps a full circle around you.', '+1 sweep (reverse)', '+20% reach', '+18 damage', 'Sweeps more often', '+20% reach', '+30 damage', '+1 sweep'],
    make: (g, d, s) => new ReaperSweep(g, d, s),
  },
  {
    id: 'venom',
    name: 'Venom Mire',
    icon: 'spell:venom',
    max: 8,
    desc: ['Poison pools burn all who wade through.', '+1 pool', '+25% pool size', '+4 damage, lasts longer', '+1 pool', '+25% pool size', '+7 damage', 'Huge, long-lasting pools'],
    make: (g, d, s) => new VenomMire(g, d, s),
  },
  {
    id: 'lance',
    name: 'Radiant Lance',
    icon: 'spell:lance',
    max: 8,
    desc: ['A beam of light pierces everything in a line.', '+1 lance', 'Wider beam', '+20 damage', '+1 lance', 'Wider and longer', '+32 damage', '+2 lances'],
    make: (g, d, s) => new RadiantLance(g, d, s),
  },
  {
    id: 'vortex',
    name: 'Soul Vortex',
    icon: 'spell:vortex',
    max: 8,
    desc: ['A vortex drags the horde in, then implodes.', '+1 vortex', '+20% size', 'Stronger pull and implosion', 'Opens more often', '+20% size', '+50 implosion damage', '+1 vortex'],
    make: (g, d, s) => new SoulVortex(g, d, s),
  },
  {
    id: 'aegis',
    name: 'Aegis Ward',
    icon: 'spell:aegis',
    max: 8,
    desc: ['Shields circle you and bash the horde away. They block enemy shots.', '+1 shield', 'Harder bash, wider orbit', '+1 shield', '+4 damage', '+1 shield, bigger shields', '+6 damage, wider orbit', '+2 shields, bigger shields'],
    make: (g, d, s) => new AegisWard(g, d, s),
  },
  {
    id: 'shock',
    name: 'Shock Nova',
    icon: 'spell:shock',
    max: 8,
    desc: ['Rings of lightning pulse out from you.', '+1 echo', 'Pulses faster', '+10 damage', '+1 echo', 'Pulses faster', '+16 damage', '+1 echo, wider rings'],
    make: (g, d, s) => new ShockNova(g, d, s),
  },
  // ---- Witch Hunter
  {
    id: 'silver',
    name: 'Silver Bolts',
    icon: 'spell:silver',
    max: 8,
    desc: ['Heavy silver bolts punch through the nearest foes.', '+1 bolt', '+8 damage', 'Pierces +2', '+1 bolt', 'Fires faster', '+12 damage', '+2 bolts, pierces +2'],
    make: (g, d, s) => new SilverBolts(g, d, s),
  },
  {
    id: 'holywater',
    name: 'Holy Water',
    icon: 'spell:holywater',
    max: 8,
    desc: ['Lobs flasks of holy water that burst into blessed flame.', '+1 flask', '+25% pool size', '+5 damage, burns longer', '+1 flask', '+25% pool size', '+8 damage', '+2 flasks'],
    make: (g, d, s) => new HolyWater(g, d, s),
  },
  {
    id: 'snare',
    name: 'Iron Snares',
    icon: 'spell:snare',
    max: 8,
    desc: ['Sets iron traps that snap shut on the horde and hold it fast.', '+1 trap', '+20 damage', 'Holds longer', '+1 trap', 'Bigger jaws', '+30 damage', 'Traps re-arm once'],
    make: (g, d, s) => new IronSnares(g, d, s),
  },
  {
    id: 'sigil',
    name: 'Banishing Sigil',
    icon: 'spell:sigil',
    max: 8,
    desc: ['Brands a holy sigil under the horde, then banishes all inside.', '+1 sigil', '+25% size', '+40 damage', 'Brands more often', '+1 sigil', '+25% size', '+60 damage'],
    make: (g, d, s) => new BanishingSigil(g, d, s),
  },
  // ---- Elf Ranger
  {
    id: 'arrows',
    name: 'Elven Arrows',
    icon: 'spell:arrows',
    max: 8,
    desc: ['A fan of arrows flies at the nearest foe.', '+1 arrow', '+5 damage', 'Pierces +1', '+1 arrow', 'Fires faster', '+7 damage', '+2 arrows, pierces +1'],
    make: (g, d, s) => new ElvenArrows(g, d, s),
  },
  {
    id: 'rain',
    name: 'Arrow Rain',
    icon: 'spell:rain',
    max: 8,
    desc: ['Arrows hail down on a patch of the horde.', '+4 arrows', '+25% area', '+4 damage', '+1 volley', 'Falls more often', '+6 damage', '+1 volley, +6 arrows'],
    make: (g, d, s) => new ArrowRain(g, d, s),
  },
  {
    id: 'thorns',
    name: 'Thornroot',
    icon: 'spell:thorns',
    max: 8,
    desc: ['Thorny roots burst from the ground and hold the horde.', '+1 patch', '+8 damage', 'Roots hold longer', '+1 patch', 'Wider patches', '+12 damage', '+2 patches'],
    make: (g, d, s) => new Thornroot(g, d, s),
  },
  {
    id: 'gale',
    name: 'Gale Shot',
    icon: 'spell:gale',
    max: 8,
    desc: ['A charged arrow of wind tears through every foe in a line.', '+1 arrow', '+20 damage', 'Bigger arrow, harder push', 'Fires faster', '+1 arrow', '+30 damage', '+2 arrows'],
    make: (g, d, s) => new GaleShot(g, d, s),
  },
  // ---- Plague Doctor
  {
    id: 'miasma',
    name: 'Miasma',
    icon: 'spell:miasma',
    max: 8,
    desc: ['A choking cloud follows you and rots all inside.', '+20% cloud size', '+2 damage', 'Chokes faster', '+20% cloud size', '+3 damage', '+30% damage', 'Huge cloud, +3 damage'],
    make: (g, d, s) => new Miasma(g, d, s),
  },
  {
    id: 'contagion',
    name: 'Contagion',
    icon: 'spell:contagion',
    max: 8,
    desc: ['Infects the nearest foes. When the sick die, it leaps to their neighbours.', '+1 victim', '+2 damage', 'Leaps further, to +1 more', 'Infects more often', '+2 victims', '+3 damage', 'Lasts longer, leaps to +1 more'],
    make: (g, d, s) => new Contagion(g, d, s),
  },
  {
    id: 'blight',
    name: 'Blight Flask',
    icon: 'spell:blight',
    max: 8,
    desc: ['Lobs flasks of plague that leave festering pools. Pools spread Contagion.', '+1 flask', '+25% pool size', '+3 damage, festers longer', '+1 flask', '+25% pool size', '+5 damage', '+2 flasks'],
    make: (g, d, s) => new BlightFlask(g, d, s),
  },
  {
    id: 'rats',
    name: 'Rat Tide',
    icon: 'spell:rats',
    max: 8,
    desc: ['A pack of plague rats pours through the horde, biting all in its path.', '+2 rats', '+3 damage', 'Faster rats, longer runs', '+3 rats', 'Comes more often', '+5 damage', '+4 rats'],
    make: (g, d, s) => new RatTide(g, d, s),
  },
  // ---- Necromancer
  {
    id: 'bonespear',
    name: 'Bone Spear',
    icon: 'spell:bonespear',
    max: 8,
    desc: ['Hurls spears of bone that skewer a line of foes.', '+1 spear', '+12 damage', 'Pierces +2', '+1 spear', 'Hurls faster', '+18 damage', '+2 spears, pierces +4'],
    make: (g, d, s) => new BoneSpear(g, d, s),
  },
  {
    id: 'raise',
    name: 'Raise Dead',
    icon: 'spell:raise',
    max: 8,
    desc: ['Thralls claw up out of the ground beside you and cleave the horde. The fresh dead rise first.', '+1 thrall per cast', '+2 thralls at once', '+7 damage, wider cleaves, thralls last longer', '+1 thrall per cast', 'Raises more often', '+3 thralls at once', '+2 thralls per cast, +11 damage, wider cleaves'],
    make: (g, d, s) => new RaiseDead(g, d, s),
  },
  {
    id: 'burst',
    name: 'Corpse Burst',
    icon: 'spell:burst',
    max: 8,
    desc: ['Fresh corpses swell and burst, tearing into the horde.', '+1 corpse', '+25% blast radius', '+20 damage', 'Bursts more often', '+1 corpse', '+25% blast radius', '+2 corpses, +32 damage'],
    make: (g, d, s) => new CorpseBurst(g, d, s),
  },
  {
    id: 'skulls',
    name: 'Summon Skulls',
    icon: 'spell:skulls',
    max: 8,
    desc: ['Burning skulls circle you, dive at the nearest foe and burst, hurling the horde back.', '+1 skull', '+25% burst size', '+1 skull, +6 damage', '+1 skull', 'Dive more often, from further', '+25% burst size, +10 damage', '+2 skulls'],
    make: (g, d, s) => new SummonSkulls(g, d, s),
  },
  {
    id: 'bonestorm',
    name: 'Bone Storm',
    icon: 'spell:bonestorm',
    max: 8,
    desc: ['Whirlwinds of bone shards roam into the horde, grinding up all inside.', '+1 storm', '+25% storm size', '+4 damage, rages longer', '+1 storm', 'Summoned more often', '+25% size, +6 damage', '+1 storm'],
    make: (g, d, s) => new BoneStorm(g, d, s),
  },
];

/** stats index for the ember-shard screen blast */
export const SRC_BLAST = WEAPONS.length;
