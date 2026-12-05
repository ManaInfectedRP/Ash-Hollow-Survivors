import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';

/**
 * Player projectiles (soul bolts, ember orbs, knives, axes): a pool of Images. Each projectile keeps
 * the ids it already hit so piercing shots damage each enemy once.
 */
export type ProjKind = 'orb' | 'fire' | 'knife' | 'axe';

export interface ProjOpts {
  kind: ProjKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  pierce: number;
  r: number;
  life: number;
  src: number;
  knock?: number;
  /** explode on impact / at the end (radius, damage) */
  boom?: { r: number; dmg: number };
  /** enemy id to home in on */
  target?: number;
  /** fly out, then come back to the player */
  boomerang?: boolean;
  /** weapon sheet for knives / axes */
  sheet?: string;
  scale?: number;
  /** leave a trail of drifting motes (the ranger's gale shot) */
  trail?: boolean;
}

interface Proj extends ProjOpts {
  on: boolean;
  t: number;
  hits: Int32Array;
  nh: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  ang: number;
  bossHit: Set<number>;
  returned: boolean;
}

const STEPS = 72;

export class Projectiles {
  private pool: Proj[] = [];

  constructor(private g: GameScene) {}

  private take(): Proj {
    for (const p of this.pool) if (!p.on) return p;
    const img = this.g.add.image(0, 0, 'orb').setDepth(DEPTH.PROJ);
    const glow = this.g.add.image(0, 0, 'glow').setDepth(DEPTH.PROJ - 1).setBlendMode(Phaser.BlendModes.ADD);
    const p = { on: false, img, glow, hits: new Int32Array(64), nh: 0, bossHit: new Set<number>() } as unknown as Proj;
    this.pool.push(p);
    return p;
  }

  fire(o: ProjOpts) {
    const p = this.take();
    Object.assign(p, { boom: undefined, target: -1, boomerang: false, sheet: undefined, knock: 40, scale: 1, trail: false }, o);
    p.on = true;
    p.t = 0;
    p.nh = 0;
    p.returned = false;
    p.bossHit.clear();
    p.ang = Math.atan2(o.vy, o.vx);
    const img = p.img.setVisible(true).setPosition(o.x, o.y).setRotation(0).setScale(p.scale ?? 1).setAlpha(1);
    const glow = p.glow.setVisible(true).setPosition(o.x, o.y);
    img.setBlendMode(Phaser.BlendModes.NORMAL).clearTint();
    // the equipped spell effect (only while the spells are drawing)
    const fx = this.g.fx;
    const light = fx.lightTint;
    switch (o.kind) {
      case 'orb':
        img.setTexture(light === null ? 'orb' : 'wisp').setBlendMode(Phaser.BlendModes.ADD);
        glow.setTint(fx.tint(0x5ab8ff)).setScale(0.55).setAlpha(0.6);
        break;
      case 'fire':
        img.setTexture(light === null ? 'fireball' : 'wisp').setBlendMode(Phaser.BlendModes.ADD);
        glow.setTint(fx.tint(0xff7a20)).setScale(0.8).setAlpha(0.7);
        break;
      case 'knife':
      case 'axe':
        img.setTexture(o.sheet!, this.frameFor(p.ang));
        glow.setTint(fx.tint(o.kind === 'axe' ? 0xffa060 : 0xc8e0ff)).setScale(0.45).setAlpha(light === null ? 0.35 : 0.6);
        break;
    }
    if (light !== null) img.setTint(o.kind === 'orb' || o.kind === 'fire' ? fx.tint(o.kind === 'orb' ? 0x6ac8ff : 0xff8a30) : light);
    return p;
  }

  private frameFor(ang: number) {
    const deg = (ang * 180) / Math.PI;
    const idx = (((Math.round(deg / 5) % STEPS) + STEPS) % STEPS) | 0;
    return `r${idx}`;
  }

  clear() {
    for (const p of this.pool) if (p.on) this.end(p, false);
  }

  private end(p: Proj, boom: boolean) {
    p.on = false;
    p.img.setVisible(false);
    p.glow.setVisible(false);
    if (boom && p.boom) this.g.explode(p.x, p.y, p.boom.r, p.boom.dmg, p.src, 'fire');
  }

  update(dt: number) {
    const g = this.g;
    const h = g.horde;
    const pl = g.player;
    for (const p of this.pool) {
      if (!p.on) continue;
      p.t += dt;
      // homing soul bolts
      if (p.kind === 'orb' && p.target !== undefined && p.target >= 0) {
        if (h.state[p.target] === 1) {
          const dx = h.x[p.target] - p.x;
          const dy = h.y[p.target] - p.y;
          const want = Math.atan2(dy, dx);
          let da = want - p.ang;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          p.ang += Math.max(-6 * dt, Math.min(6 * dt, da));
          const sp = Math.hypot(p.vx, p.vy);
          p.vx = Math.cos(p.ang) * sp;
          p.vy = Math.sin(p.ang) * sp;
        } else p.target = h.nearest(p.x, p.y, 160);
      }
      if (p.boomerang) {
        if (p.t > 0.5) {
          if (!p.returned) {
            // on the way back it can hit everything again
            p.returned = true;
            p.nh = 0;
            p.bossHit.clear();
          }
          const dx = pl.x - p.x;
          const dy = pl.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          const sp = Math.min(360, Math.hypot(p.vx, p.vy) + 520 * dt);
          p.vx += ((dx / d) * sp - p.vx) * Math.min(1, 5 * dt);
          p.vy += ((dy / d) * sp - p.vy) * Math.min(1, 5 * dt);
          if (d < 14 && p.t > 0.8) {
            this.end(p, false);
            continue;
          }
        } else {
          p.vx *= Math.pow(0.25, dt);
          p.vy *= Math.pow(0.25, dt);
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // ---- hits
      const n = h.query(p.x, p.y, p.r, h.buf2, 64);
      let ended = false;
      for (let q = 0; q < n && !ended; q++) {
        const j = h.buf2[q];
        let seen = false;
        for (let s = 0, m = Math.min(p.nh, p.hits.length); s < m; s++)
          if (p.hits[s] === j) {
            seen = true;
            break;
          }
        if (seen) continue;
        p.hits[p.nh++ % p.hits.length] = j;
        const sp = Math.hypot(p.vx, p.vy) || 1;
        h.damage(j, p.dmg, p.src, (p.vx / sp) * (p.knock ?? 40), (p.vy / sp) * (p.knock ?? 40));
        if (p.kind !== 'fire') g.fx.hitSpark(h.x[j], h.y[j]);
        if (p.boom) {
          this.end(p, true);
          ended = true;
        } else if (--p.pierce < 0) {
          this.end(p, false);
          ended = true;
        }
      }
      if (ended) continue;
      for (const b of g.bosses) {
        if (b.dead || p.bossHit.has(b.uid)) continue;
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.def.r + p.r) ** 2) {
          p.bossHit.add(b.uid);
          b.damage(p.dmg, p.src);
          if (p.boom) {
            this.end(p, true);
            ended = true;
            break;
          } else if (--p.pierce < 0) {
            this.end(p, false);
            ended = true;
            break;
          }
        }
      }
      if (ended) continue;
      if (p.t >= p.life) {
        this.end(p, true);
        continue;
      }

      // ---- visuals
      p.glow.setPosition(p.x, p.y);
      if (p.kind === 'axe') {
        p.ang += dt * 14;
        p.img.setFrame(this.frameFor(p.ang));
        if (g.fx.theme && Math.random() < 0.3) g.fx.motes.emitParticleAt(p.x, p.y, 1);
      } else if (p.kind === 'knife') {
        p.img.setFrame(this.frameFor(Math.atan2(p.vy, p.vx)));
        if ((p.trail || g.fx.theme) && Math.random() < (p.trail ? 0.8 : 0.35)) g.fx.motes.emitParticleAt(p.x - p.vx * 0.02, p.y - p.vy * 0.02, 1);
      }
      else if (p.kind === 'orb') {
        if (Math.random() < 0.5) g.fx.motes.emitParticleAt(p.x, p.y, 1);
      } else if (p.kind === 'fire') {
        if (Math.random() < 0.7) g.fx.embers.emitParticleAt(p.x + (Math.random() - 0.5) * 6, p.y + (Math.random() - 0.5) * 6, 1);
        p.img.setRotation(p.t * 8);
      }
      p.img.setPosition(p.x, p.y);
      const fade = Math.min(1, (p.life - p.t) / 0.15);
      if (fade < 1) p.img.setAlpha(fade);
    }
  }
}
