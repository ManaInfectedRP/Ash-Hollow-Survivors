import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { BossDef } from '../data/bosses';
import type { GameScene } from '../scenes/GameScene';
import { rand } from '../rng';
import { sfx } from '../systems/Sfx';
import { Boss } from './Boss';

type EyeState = 'float' | 'aim' | 'beam' | 'grasp' | 'volley' | 'summon';

interface Tendril {
  x: number;
  y: number;
  t: number;
  img: Phaser.GameObjects.Image;
  struck: boolean;
}

const AIM = 0.95;
const BEAM = 1.4;
const BEAM_LEN = 340;
const GRASP = 0.9;

/**
 * The Unblinking Eye: it floats at a distance instead of walking up to you, and its iris follows
 * you around. Attacks, in rotation:
 *  - Gaze beam: a red sightline tracks you, locks, then a laser sweeps through the spot.
 *  - Grasping tendrils: red marks bloom around you, then tentacles burst out of the ground.
 *  - Blood volley: three rings of glowing shots.
 *  - Every fourth attack it blinks in a ring of wisps.
 */
export class WatcherBoss extends Boss {
  private iris: Phaser.GameObjects.Image;
  private gfx: Phaser.GameObjects.Graphics;
  private st: EyeState = 'float';
  private bobT = Math.random() * 10;
  private fy = 0;
  private aimA = 0;
  private beamA0 = 0;
  private beamDir = 1;
  private volleyN = 0;
  private volleyT = 0;
  private scorchT = 0;
  private strafe = Math.random() < 0.5 ? 1 : -1;
  private tendrils: Tendril[] = [];
  private spots: [number, number][] = [];

  constructor(g: GameScene, def: BossDef, x: number, y: number, hpMul: number) {
    super(g, def, x, y, hpMul);
    this.iris = g.add.image(x, y, 'eye-iris', 'iris').setDepth(DEPTH.BOSS + 1);
    this.gfx = g.add.graphics().setDepth(DEPTH.FX).setBlendMode(Phaser.BlendModes.ADD);
    this.shadow.setScale(3.2, 1.6).setAlpha(0.7);
    this.cd = 2.5;
  }

  /** the eye's centre (it bobs in the air) */
  private get ex() {
    return this.x;
  }
  private get ey() {
    return this.y + this.fy;
  }

  update(dt: number) {
    if (this.dead) return;
    const g = this.g;
    const p = g.player;
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.t += dt;
    this.cd -= dt;
    this.bobT += dt;
    this.fy = Math.sin(this.bobT * 2.2) * 3;
    const def = this.def;
    this.gfx.clear();

    switch (this.st) {
      case 'float': {
        // hover at range, drifting sideways around the player
        const want = d > 170 ? 1 : d < 110 ? -0.8 : 0;
        const sp = def.speed * (d > 420 ? 3.5 : 1);
        const px = -dy / d;
        const py = dx / d;
        this.x += ((dx / d) * want + px * 0.55 * this.strafe) * sp * dt;
        this.y += ((dy / d) * want + py * 0.55 * this.strafe) * sp * dt;
        if (Math.random() < dt * 0.3) this.strafe *= -1;
        this.anim += dt * 5;
        this.setFrame(`walk${(this.anim | 0) & 3}`);
        if (this.cd <= 0 && d < 320) this.pick();
        break;
      }
      case 'aim': {
        this.setFrame('wind');
        // the sightline follows you, then locks for the last moment
        if (this.t < AIM - 0.3) this.aimA = Math.atan2(p.y - this.ey, p.x - this.ex);
        const flick = 0.35 + 0.3 * Math.sin(this.t * 40);
        const ex = this.ex + Math.cos(this.aimA) * BEAM_LEN;
        const ey = this.ey + Math.sin(this.aimA) * BEAM_LEN;
        this.gfx.lineStyle(this.t > AIM - 0.3 ? 2 : 1, 0xff2030, flick).lineBetween(this.ex, this.ey, ex, ey);
        if (this.t >= AIM) {
          this.st = 'beam';
          this.t = 0;
          // the sweep passes through where you stood
          this.beamDir = Math.random() < 0.5 ? 1 : -1;
          this.beamA0 = this.aimA - this.beamDir * 0.55;
          sfx.lance();
          sfx.roar();
          g.fx.shake(0.35);
        }
        break;
      }
      case 'beam': {
        this.setFrame('strike');
        const k = this.t / BEAM;
        const a = this.beamA0 + this.beamDir * 1.1 * k;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ex = this.ex + ca * BEAM_LEN;
        const ey = this.ey + sa * BEAM_LEN;
        const w = 9 + Math.random() * 3;
        this.gfx.lineStyle(w * 2.2, 0xff1020, 0.22).lineBetween(this.ex, this.ey, ex, ey);
        this.gfx.lineStyle(w, 0xff5030, 0.7).lineBetween(this.ex, this.ey, ex, ey);
        this.gfx.lineStyle(w * 0.35, 0xffffff, 1).lineBetween(this.ex, this.ey, ex, ey);
        this.gfx.fillStyle(0xffd0a0, 0.8).fillCircle(this.ex, this.ey, 6 + Math.random() * 2);
        // the beam burns a trail where it touches the ground
        const t = Math.max(0, Math.min(BEAM_LEN, (p.x - this.ex) * ca + (p.y - this.ey) * sa));
        const hit = Math.hypot(this.ex + ca * t - p.x, this.ey + sa * t - p.y) < w * 0.5 + p.radius;
        if (hit && !g.attract) p.hurt(def.dmg * 0.8);
        this.scorchT -= dt;
        if (this.scorchT <= 0) {
          this.scorchT = 0.08;
          const gx = this.ex + ca * BEAM_LEN * 0.7;
          const gy = this.ey + sa * BEAM_LEN * 0.7;
          g.fx.scorch(gx, gy, 9);
          g.fx.embers.emitParticleAt(gx, gy, 3);
        }
        if (this.t >= BEAM) this.toFloat(2.2);
        break;
      }
      case 'grasp':
        this.setFrame('wind');
        if (this.t >= GRASP) {
          for (const [sx, sy] of this.spots) this.erupt(sx, sy);
          this.spots = [];
          sfx.slam();
          g.fx.shake(0.4);
          this.toFloat(2);
        }
        break;
      case 'volley':
        this.setFrame('strike');
        this.volleyT -= dt;
        if (this.volleyT <= 0) {
          const n = 18;
          const off = this.volleyN % 2 ? Math.PI / n : 0;
          for (let i = 0; i < n; i++) {
            const a = off + (i / n) * Math.PI * 2;
            g.shots.fire(this.ex + Math.cos(a) * 10, this.ey + Math.sin(a) * 10, Math.cos(a), Math.sin(a), 80, def.dmg * 0.5);
          }
          g.fx.flash(this.ex, this.ey, 8, 40, 0xff4060, 0.25, 0.8);
          this.volleyN++;
          this.volleyT = 0.38;
          if (this.volleyN >= 3) this.toFloat(2);
        }
        break;
      case 'summon':
        this.setFrame('wind');
        if (this.t > 0.8) {
          const n = 30;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            g.horde.spawn(this.minion, this.x + Math.cos(a) * 60, this.y + Math.sin(a) * 60, g.director.hpMul);
          }
          g.fx.ring(this.ex, this.ey, 16, 90, 0xff4060, 0.5, 0.9);
          this.toFloat(2.4);
        }
        break;
    }

    this.updateTendrils(dt);

    // body, shadow, and the iris looking at you
    this.sprite.setPosition(Math.round(this.x), Math.round(this.y + def.hh + this.fy));
    this.shadow.setPosition(this.x, this.y + 44).setAlpha(0.55 + this.fy * 0.03);
    const look = Math.min(1, d / 60);
    const angry = this.st === 'aim' || this.st === 'grasp' || this.st === 'summon';
    this.iris
      .setFrame(angry ? 'wide' : 'iris')
      .setPosition(Math.round(this.ex + (dx / d) * 5 * look), Math.round(this.ey + (dy / d) * 4 * look))
      .setScale(this.st === 'beam' ? 1.15 : 1);
    if (this.flashT > 0) this.iris.setTintFill(0xffffff);
    else this.iris.clearTint();
    this.common(dt, d, this.ey - 34);
  }

  private pick() {
    this.moves++;
    this.t = 0;
    const g = this.g;
    const p = g.player;
    if (this.moves % 4 === 0) {
      this.st = 'summon';
      sfx.summon();
      return;
    }
    const roll = (this.moves + Math.floor(Math.random() * 3)) % 3;
    if (roll === 0) {
      this.st = 'aim';
      sfx.charge();
    } else if (roll === 1) {
      this.st = 'grasp';
      // one right where you're heading, the rest around you
      this.spots = [[p.x + p.aimX * 22, p.y + p.aimY * 22]];
      const n = 4 + Math.min(3, Math.floor(this.moves / 4));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = rand(28, 80);
        this.spots.push([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r]);
      }
      for (const [sx, sy] of this.spots) g.fx.decal(sx, sy, 15, 0xff2030, GRASP, 0.12, 0.6);
      sfx.charge();
    } else {
      this.st = 'volley';
      this.volleyN = 0;
      this.volleyT = 0.35;
      sfx.charge();
    }
  }

  private erupt(x: number, y: number) {
    const g = this.g;
    const img = g.add.image(x, y + 4, 'eye-tendril').setOrigin(0.5, 1).setScale(1.3, 0).setDepth(DEPTH.BOSS);
    this.tendrils.push({ x, y, t: 0, img, struck: false });
    g.fx.explosion(x, y, 16, 'dark', true);
  }

  private updateTendrils(dt: number) {
    const g = this.g;
    const p = g.player;
    for (let i = this.tendrils.length - 1; i >= 0; i--) {
      const te = this.tendrils[i];
      te.t += dt;
      // shoot up, sway, sink back down
      const sy = te.t < 0.12 ? te.t / 0.12 : te.t < 0.55 ? 1 : Math.max(0, 1 - (te.t - 0.55) / 0.25);
      te.img.setScale(1.3, 1.3 * sy).setRotation(Math.sin(te.t * 9) * 0.12);
      if (!te.struck && te.t >= 0.08) {
        te.struck = true;
        if ((p.x - te.x) ** 2 + (p.y - te.y) ** 2 < (p.radius + 12) ** 2 && !g.attract) p.hurt(this.def.dmg * 1.2);
        g.knockback(te.x, te.y, 26, 260);
      }
      if (te.t > 0.8) {
        te.img.destroy();
        this.tendrils.splice(i, 1);
      }
    }
  }

  private toFloat(cd: number) {
    this.st = 'float';
    this.t = 0;
    this.cd = cd;
  }

  protected die() {
    this.iris.setVisible(false);
    this.gfx.clear();
    for (const te of this.tendrils) te.img.destroy();
    this.tendrils = [];
    super.die();
    this.g.time.delayedCall(1300, () => {
      this.iris.destroy();
      this.gfx.destroy();
    });
  }

  destroy() {
    super.destroy();
    this.iris.destroy();
    this.gfx.destroy();
    for (const te of this.tendrils) te.img.destroy();
  }
}
