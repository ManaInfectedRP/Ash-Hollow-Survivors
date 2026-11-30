import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { BossDef } from '../data/bosses';
import { enemyIndex } from '../data/enemies';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';
import { DIR_GOAL, FDX, FDY } from './FlowField';

type State = 'walk' | 'wind' | 'strike' | 'dashWind' | 'dash' | 'summon' | 'recover' | 'sig';

/** something thrown or dropped that lands on a marked spot */
interface Fall {
  img: Phaser.GameObjects.Image;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
  delay: number;
  dur: number;
  kind: 'bone' | 'meteor' | 'glob';
  marked: boolean;
}
/** a poison pool on the ground */
interface Pool {
  x: number;
  y: number;
  r: number;
  t: number;
  life: number;
  tick: number;
  disc: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
}
/** an expanding ring you have to dodge (step through it, or outrun it) */
interface Wave {
  x: number;
  y: number;
  r: number;
  max: number;
  speed: number;
  hit: boolean;
  dmg: number;
  frost: boolean;
  delay: number;
}

/** A great soul: walks the flow field, telegraphs slams, dashes and summons minions. */
export class Boss {
  private static next = 1;
  readonly uid = Boss.next++;
  readonly sprite: Phaser.GameObjects.Sprite;
  protected shadow: Phaser.GameObjects.Image;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dead = false;
  /** game time until which orbit blades / aura can't hit again */
  orbitT = 0;
  /** id of the last nova that hit it */
  stamp = 0;
  protected state: State = 'walk';
  protected t = 0;
  protected cd = 3;
  protected anim = 0;
  protected flashT = 0;
  protected dashX = 0;
  protected dashY = 0;
  protected moves = 0;
  protected minion: number;
  /** damage taken since the last floating number */
  protected dmgAcc = 0;
  protected dmgT = 0;
  // signature attacks
  private falls: Fall[] = [];
  private pools: Pool[] = [];
  private waves: Wave[] = [];
  private hazardGfx: Phaser.GameObjects.Graphics | null = null;
  /** height above the ground (the Warden's leap) */
  private lift = 0;
  private leapX0 = 0;
  private leapY0 = 0;
  private leapX1 = 0;
  private leapY1 = 0;
  private sigStep = 0;
  /** the Ashen King below half HP */
  private enraged = false;

  constructor(
    protected g: GameScene,
    readonly def: BossDef,
    x: number,
    y: number,
    hpMul: number,
  ) {
    this.x = x;
    this.y = y;
    this.hp = this.maxHp = def.hp * hpMul;
    this.minion = enemyIndex(def.minion);
    this.shadow = g.add.image(x, y, 'shadow').setScale(def.r / 5, def.r / 9).setDepth(DEPTH.BOSS - 1);
    this.sprite = g.add.sprite(x, y + def.hh, def.key, 'walk0').setOrigin(0.5, 1).setDepth(DEPTH.BOSS);
  }

  damage(dmg: number, src: number) {
    if (this.dead) return;
    const dealt = Math.min(dmg, this.hp);
    this.hp -= dmg;
    this.g.stats.add(src, dealt);
    this.dmgAcc += dmg;
    this.flashT = 0.06;
    if (this.hp <= 0) this.die();
  }

  protected setFrame(name: string) {
    if (this.sprite.frame.name !== name) this.sprite.setFrame(name);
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
    const def = this.def;

    switch (this.state) {
      case 'walk': {
        let ux = dx / d;
        let uy = dy / d;
        const di = g.field.dirAt(this.x, this.y);
        if (di < DIR_GOAL && d > 50) {
          ux = FDX[di];
          uy = FDY[di];
        }
        // fall back in if the player outran it
        const sp = def.speed * (d > 400 ? 3 : 1);
        this.x += ux * sp * dt;
        this.y += uy * sp * dt;
        this.anim += dt * 6;
        this.setFrame(`walk${(this.anim | 0) & 3}`);
        if (this.cd <= 0 && d < 280) this.pickAttack(d);
        break;
      }
      case 'wind':
        this.setFrame(def.windF);
        if (this.t > 0.95) {
          this.state = 'strike';
          this.t = 0;
          this.setFrame(def.strikeF);
          sfx.slam();
          g.fx.explosion(this.x, this.y + 4, def.slamR, 'dark');
          g.fx.shake(0.5);
          if (d < def.slamR + p.radius) p.hurt(def.dmg * 1.4);
          g.knockback(this.x, this.y, def.slamR * 1.2, 320);
        }
        break;
      case 'strike':
        if (this.t > 0.45) this.toWalk(2.2);
        break;
      case 'dashWind':
        this.setFrame(def.windF);
        if (this.t > 0.6) {
          this.state = 'dash';
          this.t = 0;
          sfx.roar();
        }
        break;
      case 'dash': {
        this.setFrame(def.strikeF);
        this.x += this.dashX * 330 * dt;
        this.y += this.dashY * 330 * dt;
        if (Math.random() < 0.6) g.fx.smoke.emitParticleAt(this.x, this.y + 8, 1);
        g.knockback(this.x, this.y, def.r + 14, 240);
        if (this.t > 0.6) this.toWalk(1.8);
        break;
      }
      case 'summon':
        this.setFrame(def.windF);
        if (this.t > 0.8) {
          const n = 24 + Math.min(40, this.moves * 4);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            g.horde.spawn(this.minion, this.x + Math.cos(a) * 70, this.y + Math.sin(a) * 70, g.director.hpMul);
          }
          g.fx.ring(this.x, this.y, 20, 90, 0xb070ff, 0.5, 0.9);
          this.toWalk(2.5);
        }
        break;
      case 'recover':
        if (this.t > 0.4) this.toWalk(1);
        break;
      case 'sig':
        this.updateSig(dt);
        break;
    }
    this.updateHazards(dt);
    // the Ashen King's fury
    if (def.sig === 'meteors' && !this.enraged && this.hp < this.maxHp * 0.5) {
      this.enraged = true;
      g.banner('The Ashen King burns with fury');
      sfx.roar();
      g.fx.explosion(this.x, this.y, 90, 'fire');
    }

    this.sprite.setPosition(Math.round(this.x), Math.round(this.y + def.hh - this.lift));
    this.shadow.setPosition(this.x, this.y + def.hh - 2).setScale((def.r / 5) * (1 - this.lift / 140), (def.r / 9) * (1 - this.lift / 140));
    if (this.state === 'walk' || this.state === 'recover') this.sprite.setFlipX(dx < 0);
    // no contact damage while it is in the air
    this.common(dt, this.lift > 6 ? 1e9 : d);
    if (this.enraged && this.flashT <= 0) this.sprite.setTint(0xffb090);
  }

  /** shared by every boss: floating damage numbers, contact damage, the hit flash */
  protected common(dt: number, d: number, numberY = this.y - this.def.hh - 18) {
    const g = this.g;
    const p = g.player;
    this.dmgT -= dt;
    if (this.dmgT <= 0 && this.dmgAcc > 0) {
      this.dmgT = 0.15;
      g.dmgNums.boss(this.x, numberY, this.dmgAcc);
      this.dmgAcc = 0;
    }
    if (d < this.def.r + p.radius + 2 && !g.attract) p.hurt(this.def.dmg);
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.sprite.setTintFill(0xffffff);
    } else this.sprite.clearTint();
  }

  private pickAttack(d: number) {
    this.moves++;
    this.t = 0;
    const g = this.g;
    if (this.moves % 4 === 0) {
      this.state = 'summon';
      sfx.summon();
      return;
    }
    if (this.def.sig && (this.moves % 4 === 2 || (this.enraged && this.moves % 4 === 3))) {
      this.startSig();
      return;
    }
    if (d < this.def.slamR * 1.6 || Math.random() < 0.4) {
      this.state = 'wind';
      sfx.charge();
      // the telegraph: a red disc that fills in
      g.fx.decal(this.x, this.y + 4, this.def.slamR, 0xff2030, 0.95, 0.12, 0.55);
      return;
    }
    this.state = 'dashWind';
    const dx = g.player.x - this.x;
    const dy = g.player.y - this.y;
    const l = Math.hypot(dx, dy) || 1;
    this.dashX = dx / l;
    this.dashY = dy / l;
    this.sprite.setFlipX(dx < 0);
    sfx.charge();
    for (let i = 1; i <= 6; i++) g.fx.decal(this.x + this.dashX * i * 32, this.y + this.dashY * i * 32, 14, 0xff2030, 0.6, 0.45, 0.1);
  }

  protected toWalk(cd: number) {
    this.state = 'walk';
    this.t = 0;
    this.cd = cd * (this.enraged ? 0.65 : 1);
  }

  // ------------------------------------------------------------------ signature attacks

  private startSig() {
    const g = this.g;
    const p = g.player;
    this.state = 'sig';
    this.t = 0;
    this.sigStep = 0;
    switch (this.def.sig) {
      case 'leap':
        // crouch, then come down where you are standing now
        this.leapX0 = this.x;
        this.leapY0 = this.y;
        this.leapX1 = p.x + p.aimX * 20;
        this.leapY1 = p.y + p.aimY * 20;
        g.fx.decal(this.leapX1, this.leapY1, 62, 0xff2030, 1.05, 0.1, 0.55);
        sfx.charge();
        break;
      case 'bonerain':
      case 'spit':
        sfx.charge();
        break;
      case 'frostnova':
        g.fx.decal(this.x, this.y + 4, 70, 0x8fd0ff, 0.8, 0.1, 0.45);
        sfx.charge();
        break;
      case 'meteors':
        sfx.summon();
        break;
    }
  }

  private updateSig(dt: number) {
    const g = this.g;
    const p = g.player;
    const def = this.def;
    void dt;
    switch (def.sig) {
      // ---- Hollow Warden: Quake Leap
      case 'leap': {
        if (this.t < 0.45) this.setFrame('crouch');
        else if (this.t < 1.05) {
          if (this.sigStep === 0) {
            this.sigStep = 1;
            sfx.roar();
          }
          this.setFrame('air');
          const k = (this.t - 0.45) / 0.6;
          this.x = this.leapX0 + (this.leapX1 - this.leapX0) * k;
          this.y = this.leapY0 + (this.leapY1 - this.leapY0) * k;
          this.lift = Math.sin(Math.PI * k) * 70;
        } else if (this.sigStep === 1) {
          this.sigStep = 2;
          this.lift = 0;
          this.x = this.leapX1;
          this.y = this.leapY1;
          this.setFrame(def.strikeF);
          sfx.slam();
          g.fx.explosion(this.x, this.y, 62, 'dark');
          g.fx.shake(0.7);
          if (Math.hypot(p.x - this.x, p.y - this.y) < 62 + p.radius && !g.attract) p.hurt(def.dmg * 1.5);
          g.knockback(this.x, this.y, 90, 380);
          this.waves.push({ x: this.x, y: this.y, r: 30, max: 240, speed: 240, hit: false, dmg: def.dmg, frost: false, delay: 0 });
        } else if (this.t > 1.6) this.toWalk(2);
        break;
      }
      // ---- Bone Shepherd: Bone Rain
      case 'bonerain': {
        this.setFrame(this.t < 0.5 ? 'raise' : def.strikeF);
        const waves = [0.5, 1.0, 1.5];
        if (this.sigStep < waves.length && this.t >= waves[this.sigStep]) {
          this.sigStep++;
          const spots: [number, number][] = [[p.x + p.aimX * 16, p.y + p.aimY * 16]];
          for (let i = 0; i < 7; i++) {
            const a = Math.random() * Math.PI * 2;
            const r = 20 + Math.random() * 90;
            spots.push([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r]);
          }
          for (const [tx, ty] of spots) this.drop('bone', tx, ty, tx, ty - 220, 0.75, Math.random() * 0.15);
        }
        if (this.t > 2.6) this.toWalk(2);
        break;
      }
      // ---- Mire Colossus: Bile Spit
      case 'spit': {
        this.setFrame(this.t < 0.55 ? 'spitW' : 'spitS');
        if (this.sigStep === 0 && this.t >= 0.55) {
          this.sigStep = 1;
          sfx.splat();
          const lead = 30;
          const spots: [number, number][] = [
            [p.x + p.aimX * lead, p.y + p.aimY * lead],
            [p.x + (Math.random() - 0.5) * 120, p.y + (Math.random() - 0.5) * 90],
            [p.x + (Math.random() - 0.5) * 120, p.y + (Math.random() - 0.5) * 90],
          ];
          spots.forEach(([tx, ty], i) => this.drop('glob', tx, ty, this.x, this.y - 22, 0.8, i * 0.12));
        }
        if (this.t > 1.5) this.toWalk(2.2);
        break;
      }
      // ---- Frost Matriarch: Frozen Nova
      case 'frostnova': {
        this.setFrame(this.t < 0.8 ? 'raise' : 'novaS');
        if (this.sigStep === 0 && this.t >= 0.8) {
          this.sigStep = 1;
          sfx.frost();
          g.fx.flash(this.x, this.y, 10, 90, 0x8fd0ff, 0.4, 0.9);
          g.fx.frostE.explode(30, this.x, this.y);
          this.waves.push({ x: this.x, y: this.y, r: 24, max: 230, speed: 210, hit: false, dmg: def.dmg * 0.8, frost: true, delay: 0 });
          this.waves.push({ x: this.x, y: this.y, r: 24, max: 230, speed: 210, hit: false, dmg: def.dmg * 0.8, frost: true, delay: 0.55 });
        }
        if (this.t > 2) this.toWalk(2.2);
        break;
      }
      // ---- Ashen King: Sovereign's Fall (more meteors in his fury)
      case 'meteors': {
        this.setFrame(this.t < 0.6 ? 'cast' : def.strikeF);
        if (this.sigStep === 0 && this.t >= 0.6) {
          this.sigStep = 1;
          const n = this.enraged ? 16 : 8;
          for (let i = 0; i < n; i++) {
            const lead = i === 0 ? 0 : 1;
            const a = Math.random() * Math.PI * 2;
            const r = lead * (25 + Math.random() * 110);
            const tx = p.x + p.aimX * 20 + Math.cos(a) * r;
            const ty = p.y + p.aimY * 20 + Math.sin(a) * r;
            this.drop('meteor', tx, ty, tx - 140, ty - 300, 0.85, i * 0.13);
          }
          g.fx.flash(this.x, this.y - 20, 10, 60, 0xffa040, 0.4, 0.9);
        }
        if (this.t > 2.8) this.toWalk(2);
        break;
      }
    }
  }

  /** throw / drop something from (sx, sy) onto (tx, ty), marking the spot first */
  private drop(kind: Fall['kind'], tx: number, ty: number, sx: number, sy: number, dur: number, delay: number) {
    const g = this.g;
    const tex = kind === 'bone' ? 'prop:bone' : 'fireball';
    const img = g.add.image(sx, sy, tex).setDepth(DEPTH.FX).setVisible(false);
    if (kind === 'meteor') img.setBlendMode(Phaser.BlendModes.ADD).setScale(2);
    if (kind === 'glob') img.setTint(0x80ff40).setScale(1.5);
    if (kind === 'bone') img.setScale(1.6);
    this.falls.push({ img, sx, sy, tx, ty, t: 0, delay, dur, kind, marked: false });
  }

  private updateHazards(dt: number) {
    const g = this.g;
    const p = g.player;
    const def = this.def;
    // ---- falling / flying things
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      if (!f.marked) {
        f.marked = true;
        const r = f.kind === 'meteor' ? 30 : f.kind === 'glob' ? 30 : 13;
        g.fx.decal(f.tx, f.ty, r, f.kind === 'glob' ? 0x60d020 : 0xff2030, f.dur, 0.1, 0.55);
        f.img.setVisible(true);
      }
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      let x: number;
      let y: number;
      if (f.kind === 'glob') {
        // a lobbed arc
        x = f.sx + (f.tx - f.sx) * k;
        y = f.sy + (f.ty - f.sy) * k - Math.sin(Math.PI * k) * 80;
        if (Math.random() < 0.5) g.fx.venomE.emitParticleAt(x, y, 1);
      } else {
        const e = k * k;
        x = f.sx + (f.tx - f.sx) * e;
        y = f.sy + (f.ty - f.sy) * e;
        if (f.kind === 'meteor' && Math.random() < 0.9) g.fx.embers.emitParticleAt(x, y, 2);
      }
      f.img.setPosition(x, y).setRotation(f.t * (f.kind === 'bone' ? 14 : 8));
      if (k < 1) continue;
      // landed
      f.img.destroy();
      this.falls.splice(i, 1);
      const d = Math.hypot(p.x - f.tx, p.y - f.ty);
      if (f.kind === 'bone') {
        g.fx.smoke.emitParticleAt(f.tx, f.ty, 3);
        sfx.bones();
        if (d < 13 + p.radius && !g.attract) p.hurt(def.dmg * 0.8);
      } else if (f.kind === 'meteor') {
        g.fx.explosion(f.tx, f.ty, 30, 'fire');
        sfx.explosion(false);
        if (d < 30 + p.radius && !g.attract) p.hurt(def.dmg);
      } else {
        sfx.splat();
        g.fx.venomE.explode(14, f.tx, f.ty);
        if (d < 26 + p.radius && !g.attract) p.hurt(def.dmg * 0.6);
        const disc = g.add.image(f.tx, f.ty, 'disc').setTint(0x3a8a20).setAlpha(0.4).setScale(34 / 62).setDepth(DEPTH.TELEGRAPH);
        const glow = g.add.image(f.tx, f.ty, 'glow').setTint(0x80ff40).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.25).setScale(34 / 26).setDepth(DEPTH.TELEGRAPH + 1);
        this.pools.push({ x: f.tx, y: f.ty, r: 34, t: 0, life: 4, tick: 0, disc, glow });
      }
    }
    // ---- bile pools: burn while you stand in them
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const o = this.pools[i];
      o.t += dt;
      const fade = Math.min(1, (o.life - o.t) / 0.5);
      o.disc.setAlpha(0.4 * fade);
      o.glow.setAlpha((0.22 + Math.sin(o.t * 7) * 0.05) * fade);
      if (Math.random() < 0.4) g.fx.venomE.emitParticleAt(o.x + (Math.random() - 0.5) * o.r, o.y + (Math.random() - 0.5) * o.r * 0.6, 1);
      o.tick -= dt;
      if (o.tick <= 0 && (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < o.r * o.r && !g.attract) {
        o.tick = 0.5;
        p.hurt(def.dmg * 0.35);
      }
      if (o.t >= o.life) {
        o.disc.destroy();
        o.glow.destroy();
        this.pools.splice(i, 1);
      }
    }
    // ---- shockwave / frost rings
    if (this.waves.length && !this.hazardGfx) this.hazardGfx = g.add.graphics().setDepth(DEPTH.FX).setBlendMode(Phaser.BlendModes.ADD);
    const gx = this.hazardGfx;
    gx?.clear();
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      if (w.delay > 0) {
        w.delay -= dt;
        if (w.delay <= 0 && w.frost) sfx.frost();
        continue;
      }
      w.r += w.speed * dt;
      const fade = 1 - w.r / w.max;
      const col = w.frost ? 0x9ad8ff : 0xffa060;
      gx!.lineStyle(8, col, 0.25 * fade).strokeCircle(w.x, w.y, w.r);
      gx!.lineStyle(3, w.frost ? 0xffffff : 0xffe0b0, 0.9 * fade).strokeCircle(w.x, w.y, w.r);
      if (w.frost && Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        g.fx.frostE.emitParticleAt(w.x + Math.cos(a) * w.r, w.y + Math.sin(a) * w.r, 1);
      }
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (!w.hit && Math.abs(d - w.r) < 7 + p.radius && !g.attract) {
        w.hit = true;
        p.hurt(w.dmg);
        if (w.frost) p.slow(2.5);
      }
      if (w.r >= w.max) this.waves.splice(i, 1);
    }
  }

  private clearHazards() {
    for (const f of this.falls) f.img.destroy();
    for (const o of this.pools) {
      o.disc.destroy();
      o.glow.destroy();
    }
    this.falls = [];
    this.pools = [];
    this.waves = [];
    this.hazardGfx?.destroy();
    this.hazardGfx = null;
    this.lift = 0;
  }

  protected die() {
    this.dead = true;
    const g = this.g;
    this.clearHazards();
    this.setFrame('dead');
    this.sprite.clearTint();
    sfx.roar();
    // a chain of explosions, then it crumbles
    for (let i = 0; i < 9; i++)
      g.time.delayedCall(i * 130, () => {
        const ex = this.x + (Math.random() - 0.5) * 50;
        const ey = this.y + (Math.random() - 0.5) * 40;
        g.fx.explosion(ex, ey, 30 + Math.random() * 30, i % 3 === 0 ? 'holy' : 'fire');
        sfx.explosion(i === 8);
      });
    g.time.delayedCall(1300, () => {
      g.fx.explosion(this.x, this.y, 120, 'holy');
      g.fx.shake(0.9);
      for (let i = 0; i < 30; i++) g.gems.add(this.x + (Math.random() - 0.5) * 80, this.y + (Math.random() - 0.5) * 80, 30);
      g.pickups.drop('chest', this.x, this.y);
      for (let i = 0; i < 16; i++) g.gems.coin(this.x + (Math.random() - 0.5) * 70, this.y + (Math.random() - 0.5) * 70, 10);
      this.sprite.destroy();
      this.shadow.destroy();
      g.onBossKilled(this);
    });
  }

  destroy() {
    this.clearHazards();
    this.sprite.destroy();
    this.shadow.destroy();
  }
}
