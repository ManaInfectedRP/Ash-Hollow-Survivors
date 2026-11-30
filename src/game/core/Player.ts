import Phaser from 'phaser';
import { CELL, DEPTH } from '../constants';
import type { CharacterDef } from '../data/characters';
import type { GameScene } from '../scenes/GameScene';
import { stick } from '../bus';
import { sfx } from '../systems/Sfx';
import { SRC_BLAST } from '../weapons/weapons';

export interface Stats {
  maxHp: number;
  might: number;
  /** cooldown multiplier (lower = faster) */
  cooldown: number;
  area: number;
  amount: number;
  speed: number;
  magnet: number;
  regen: number;
  armor: number;
  projSpeed: number;
  duration: number;
  growth: number;
  /** gold multiplier */
  greed: number;
  /** extra lives */
  revival: number;
}

export const BASE_STATS: Stats = {
  maxHp: 100,
  might: 1,
  cooldown: 1,
  area: 1,
  amount: 0,
  speed: 78,
  magnet: 38,
  regen: 0,
  armor: 0,
  projSpeed: 1,
  duration: 1,
  growth: 1,
  greed: 1,
  revival: 0,
};

/**
 * XP to the next level. Kills come by the hundred per second later on, so the curve is superlinear:
 * ~25 at level 2, ~270 at 10, ~2400 at 30.
 */
export const xpFor = (level: number) => Math.round(5 + 8 * level + 1.2 * Math.pow(level, 2.2));

interface Bone {
  x: number;
  y: number;
  a: number;
  show: boolean;
}

/** The survivor: 8-way movement (keys or touch stick), the held weapon on the Ash & Hollow bone rig. */
export class Player {
  x: number;
  y: number;
  readonly radius = 7;
  readonly hh = 12;
  stats: Stats = { ...BASE_STATS };
  hp = 100;
  level = 1;
  xp = 0;
  xpNext = xpFor(1);
  dead = false;
  /** last movement direction (knives fly this way) */
  aimX = 1;
  aimY = 0;
  facing = 1;
  moving = false;
  private invuln = 0;
  /** seconds of frost slow left */
  private slowT = 0;
  private revivesUsed = 0;
  private hurtT = 0;
  private sprite: Phaser.GameObjects.Sprite;
  private weapon: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;
  private bar: Phaser.GameObjects.Graphics;
  private bones: Record<string, Bone>;
  private keys: Record<string, Phaser.Input.Keyboard.Key> | null = null;
  private autoT = 0;
  readonly follow: Phaser.GameObjects.Zone;

  constructor(
    private g: GameScene,
    readonly char: CharacterDef,
    x: number,
    y: number,
  ) {
    this.x = x;
    this.y = y;
    this.shadow = g.add.image(x, y, 'shadow').setDepth(DEPTH.PLAYER - 1).setScale(1.1, 1);
    this.sprite = g.add.sprite(x, y + this.hh, char.sheet, 'idle0').setOrigin(0.5, 1).setDepth(DEPTH.PLAYER);
    this.sprite.play(`${char.sheet}-idle`);
    this.weapon = g.add.image(x, y, `weapon-${char.held}`, 'r0').setDepth(DEPTH.PLAYER + 1);
    this.bar = g.add.graphics().setDepth(DEPTH.PLAYER + 2);
    this.bones = g.cache.json.get('player-bones') as Record<string, Bone>;
    this.follow = g.add.zone(x, y, 1, 1);
    const kb = g.input.keyboard;
    if (kb)
      this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT', false) as Record<string, Phaser.Input.Keyboard.Key>;
  }

  applyStats(s: Stats) {
    const ratio = this.hp / this.stats.maxHp;
    const grew = s.maxHp - this.stats.maxHp;
    this.stats = s;
    this.hp = Math.min(s.maxHp, grew > 0 ? this.hp + grew : ratio * s.maxHp);
  }

  hurt(dmg: number) {
    if (this.dead || this.invuln > 0 || this.g.attract) return;
    const d = Math.max(1, dmg - this.stats.armor);
    this.hp -= d;
    this.g.dmgNums.player(this.x, this.y - this.hh - 8, d);
    this.invuln = 0.45;
    this.hurtT = 0.2;
    sfx.hurt();
    this.g.fx.shake(0.18);
    this.g.fx.flash(this.x, this.y, 6, 26, 0xff3030, 0.25, 0.6);
    if (this.hp <= 0) {
      this.hp = 0;
      if (this.revivesUsed < this.stats.revival) this.rekindle();
      else this.die();
    }
  }

  /** `show` floats a green number (pickups; not the per-frame regen) */
  /** a few seconds of invulnerability (shrine) */
  shield(seconds: number) {
    this.invuln = Math.max(this.invuln, seconds);
  }

  /** frost: move at 45% speed for a while */
  slow(seconds: number) {
    this.slowT = Math.max(this.slowT, seconds);
  }

  heal(n: number, show = false) {
    const before = this.hp;
    this.hp = Math.min(this.stats.maxHp, this.hp + n);
    if (show) this.g.dmgNums.player(this.x, this.y - this.hh - 8, this.hp - before, true);
  }

  gainXp(v: number) {
    if (this.dead) return;
    this.xp += v * this.stats.growth;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = xpFor(this.level);
      this.g.queueLevelUp();
    }
  }

  /** Rekindle (shop): rise with half HP, blasting the horde back */
  private rekindle() {
    this.revivesUsed++;
    this.hp = this.stats.maxHp * 0.5;
    this.invuln = 2.5;
    const g = this.g;
    g.fx.explosion(this.x, this.y, 110, 'holy', false);
    g.fx.ring(this.x, this.y, 10, 220, 0xffe080, 0.8, 1);
    g.knockback(this.x, this.y, 200, 600);
    g.hitCircle(this.x, this.y, 110, 200 * this.stats.might, SRC_BLAST, 300);
    sfx.chest();
    g.banner('Rekindled');
  }

  private die() {
    this.dead = true;
    this.sprite.stop();
    this.sprite.setFrame('dead');
    this.weapon.setVisible(false);
    this.bar.clear();
    sfx.death();
    this.g.onPlayerDied();
  }

  update(dt: number) {
    if (this.dead) {
      this.shadow.setPosition(this.x, this.y + this.hh);
      return;
    }
    let mx = 0;
    let my = 0;
    if (this.g.attract) {
      // title screen: wander in slow loops so the horde has something to chase
      this.autoT += dt;
      mx = Math.cos(this.autoT * 0.35);
      my = Math.sin(this.autoT * 0.5) * 0.8;
    } else {
      const k = this.keys;
      if (k) {
        if (k.A.isDown || k.LEFT.isDown) mx -= 1;
        if (k.D.isDown || k.RIGHT.isDown) mx += 1;
        if (k.W.isDown || k.UP.isDown) my -= 1;
        if (k.S.isDown || k.DOWN.isDown) my += 1;
      }
      if (stick.active) {
        mx = stick.x;
        my = stick.y;
      }
    }
    const len = Math.hypot(mx, my);
    this.moving = len > 0.15;
    if (this.moving) {
      const m = Math.min(1, len);
      mx /= len;
      my /= len;
      this.aimX = mx;
      this.aimY = my;
      const sp = this.stats.speed * m * dt * (this.slowT > 0 ? 0.45 : 1);
      this.move(mx * sp, my * sp);
      if (Math.abs(mx) > 0.2) this.facing = mx < 0 ? -1 : 1;
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (Math.random() < 0.3) this.g.fx.frostE.emitParticleAt(this.x + (Math.random() - 0.5) * 10, this.y + 6, 1);
    }
    if (this.stats.regen > 0) this.heal(this.stats.regen * dt);

    // ---- sprite
    const s = this.sprite;
    const anim = `${this.char.sheet}-${this.moving ? 'run' : 'idle'}`;
    if (this.hurtT > 0) {
      this.hurtT -= dt;
      if (s.anims.isPlaying) s.stop();
      s.setFrame('hurt');
    } else if (!s.anims.isPlaying || s.anims.currentAnim?.key !== anim) s.play(anim);
    s.setFlipX(this.facing < 0);
    s.setPosition(Math.round(this.x), Math.round(this.y + this.hh));
    s.setAlpha(this.invuln > 0 && Math.floor(this.invuln * 20) % 2 === 0 ? 0.55 : 1);
    if (this.slowT > 0) s.setTint(0x9ad8ff);
    else s.clearTint();
    this.shadow.setPosition(this.x, this.y + this.hh - 1);
    this.follow.setPosition(this.x, this.y);
    this.placeWeapon();

    // ---- HP bar under the feet
    const b = this.bar;
    b.clear();
    if (!this.g.attract) {
      const w = 20;
      const bx = Math.round(this.x - w / 2);
      const by = Math.round(this.y + this.hh + 3);
      b.fillStyle(0x000000, 0.7).fillRect(bx - 1, by - 1, w + 2, 4);
      b.fillStyle(0x5a0d14, 1).fillRect(bx, by, w, 2);
      b.fillStyle(0xe02838, 1).fillRect(bx, by, Math.round((w * this.hp) / this.stats.maxHp), 2);
    }
  }

  private move(dx: number, dy: number) {
    const w = this.g.world;
    const r = this.radius;
    const nx = this.x + dx;
    const sx = Math.sign(dx);
    if (!sx || (!w.isBlockedAt(nx + sx * r, this.y - r * 0.6) && !w.isBlockedAt(nx + sx * r, this.y + r * 0.6))) this.x = nx;
    const ny = this.y + dy;
    const sy = Math.sign(dy);
    if (!sy || (!w.isBlockedAt(this.x - r * 0.6, ny + sy * r) && !w.isBlockedAt(this.x + r * 0.6, ny + sy * r))) this.y = ny;
    // never end up inside a prop (spawned into one, pushed by a boss)
    if (w.isBlockedAt(this.x, this.y)) {
      for (let k = 1; k < 6; k++) {
        const cx = this.x;
        const cy = this.y;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (!w.isBlockedAt(cx + ox * k * CELL, cy + oy * k * CELL)) {
            this.x = cx + ox * k * CELL;
            this.y = cy + oy * k * CELL;
            return;
          }
        }
      }
    }
  }

  /** the held weapon on the frame's weapon bone (mirrored when facing left) */
  private placeWeapon() {
    const s = this.sprite;
    const b = this.bones[s.frame.name];
    if (!b?.show) {
      this.weapon.setVisible(false);
      return;
    }
    const fw = s.frame.width;
    const fh = s.frame.height;
    const lx = b.x + 0.5 - fw / 2;
    const idx = (((Math.round(b.a / 5) % 72) + 72) % 72) | 0;
    this.weapon
      .setFrame(`r${idx}`)
      .setPosition(s.x + lx * this.facing, s.y - fh + b.y + 0.5)
      .setScale(this.facing, 1)
      .setAlpha(s.alpha)
      .setVisible(true);
  }

  destroy() {
    this.sprite.destroy();
    this.weapon.destroy();
    this.shadow.destroy();
    this.bar.destroy();
    this.follow.destroy();
  }
}
