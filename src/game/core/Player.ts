import Phaser from 'phaser';
import { CELL, DEPTH } from '../constants';
import type { CharacterDef } from '../data/characters';
import type { GameScene } from '../scenes/GameScene';
import { stick } from '../bus';
import { sfx } from '../systems/Sfx';
import { useGame } from '../../stores/game';
import { SRC_BLAST } from '../weapons/weapons';
import { ach } from '../achievements';
import type { WeaponFx } from '../cosmetics';
import { WEAPON_AURA } from '../gfx/weaponFx';
import { useCheats } from '../cheats';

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
/** px from the sprite's feet up to the helmet lamp: heroes with a tall hat wear the helmet higher */
const LAMP_UP: Record<string, number> = { witchhunter: 27, plague: 27 };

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
  revivesUsed = 0;
  /**
   * Momentum 0..1: fills while you keep moving (~8 s), drains once you stand still. At full: +30% XP
   * and +20% spell damage.
   */
  momentum = 0;
  /** seconds spent inside a small circle (STILL_R) – the Grasping Dead come after GRASP_AFTER */
  stillT = 0;
  private anchorX = 0;
  private anchorY = 0;
  private graspCd = 0;
  private warned = false;
  private hurtT = 0;
  private sprite: Phaser.GameObjects.Sprite;
  /** the sheet being worn: the hero's own, or an outfit's (cosmetics.ts) */
  sheet: string;
  private weapon: Phaser.GameObjects.Image;
  /** the equipped spell effect's glow behind the held weapon */
  private weaponGlow: Phaser.GameObjects.Image;
  /** the spell effect's tint for the held weapon (used when no weapon skin is worn) */
  private spellTint: number | null = null;
  /** the weapon skin worn: its sheet (texture key) and what it sheds, or none */
  heldKey: string;
  private wfx: WeaponFx | null = null;
  private aura: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private auraAcc = 0;
  /** a miner's helmet lamp (the Deep's outfits): a glow on the brow, drawn over the dark. Looks only */
  private lamp: Phaser.GameObjects.Image | null = null;
  /** click to move: where the mouse sent the hero (null: nowhere). A key, the stick, arriving or a wall ends it */
  walkTo: { x: number; y: number } | null = null;
  private walkStuck = 0;
  private walkMark: Phaser.GameObjects.Graphics;
  /** how much bigger the outfit draws the hero (the Yeti): looks only, the hitbox stays */
  private size = 1;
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
    sheet?: string,
  ) {
    this.x = x;
    this.y = y;
    this.shadow = g.add.image(x, y, 'shadow').setDepth(DEPTH.PLAYER - 1).setScale(1.1, 1);
    this.sheet = sheet && g.textures.exists(sheet) ? sheet : char.sheet;
    this.sprite = g.add.sprite(x, y + this.hh, this.sheet, 'idle0').setOrigin(0.5, 1).setDepth(DEPTH.PLAYER);
    this.sprite.play(`${this.sheet}-idle`);
    this.weaponGlow = g.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PLAYER).setScale(0.5).setVisible(false);
    this.heldKey = `weapon-${char.held}`;
    this.weapon = g.add.image(x, y, this.heldKey, 'r0').setDepth(DEPTH.PLAYER + 1);
    this.bar = g.add.graphics().setDepth(DEPTH.PLAYER + 2);
    this.bones = g.cache.json.get('player-bones') as Record<string, Bone>;
    this.follow = g.add.zone(x, y, 1, 1);
    this.walkMark = g.add.graphics().setDepth(DEPTH.PLAYER - 2);
    const kb = g.input.keyboard;
    if (kb)
      this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT', false) as Record<string, Phaser.Input.Keyboard.Key>;
  }

  /** put on another outfit (its sheet must be loaded) */
  setSheet(key: string) {
    if (key === this.sheet || !this.g.textures.exists(key)) return;
    this.sheet = key;
    const frame = this.sprite.frame.name;
    this.sprite.stop();
    this.sprite.setTexture(key, frame);
    if (!this.dead) this.sprite.play(`${key}-${this.moving ? 'run' : 'idle'}`);
  }

  /** light the outfit's helmet lamp (a colour), or put it out (null) */
  setLamp(color: number | null) {
    if (color === null) {
      this.lamp?.destroy();
      this.lamp = null;
      return;
    }
    // over the Ashen Deep's darkness (which sits at PLAYER + 4), so the lamp burns in the black
    this.lamp ??= this.g.add.image(this.x, this.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PLAYER + 6);
    this.lamp.setTint(color);
    this.placeLamp();
  }

  /** the lamp on the helmet's front: where tools/miners.py draws it, a little above the head's top */
  private placeLamp() {
    const l = this.lamp;
    if (!l) return;
    const s = this.sprite;
    if (this.dead || !s.visible) {
      l.setVisible(false);
      return;
    }
    const k = this.size;
    const up = LAMP_UP[this.char.id] ?? 23;
    const flicker = 0.85 + 0.1 * Math.sin(performance.now() / 90) + 0.05 * Math.sin(performance.now() / 37);
    l.setPosition(s.x + 4.5 * k * this.facing, s.y - up * k)
      .setScale(0.26 * k * flicker)
      .setAlpha(0.9 * s.alpha)
      .setVisible(true);
  }

  /** draw the hero (and the weapon in hand, and the shadow) this much bigger */
  setSize(k: number) {
    this.size = k;
    this.sprite.setScale(k);
    this.shadow.setScale(1.1 * k, k);
    this.placeWeapon();
  }

  /** the equipped spell effect colors the weapon in hand and lights it from behind (null: none) */
  setWeaponTint(tint: number | null) {
    this.spellTint = tint;
    this.applyWeaponLook();
  }

  /**
   * Wear a weapon skin (its sheet must be loaded) or, with null, the hero's own weapon. A skin's own
   * colors and aura win over the spell effect's tint.
   */
  setWeaponSkin(key: string | null, wfx: WeaponFx | null) {
    const k = key && this.g.textures.exists(key) ? key : `weapon-${this.char.held}`;
    if (k !== this.heldKey) {
      this.heldKey = k;
      this.weapon.setTexture(k, this.weapon.frame.name);
    }
    this.wfx = key ? wfx : null;
    this.aura?.destroy();
    this.aura = null;
    if (this.wfx) this.aura = this.g.add.particles(0, 0, 'px', WEAPON_AURA[this.wfx].cfg).setDepth(DEPTH.PLAYER + 2);
    this.applyWeaponLook();
  }

  private applyWeaponLook() {
    const glow = this.wfx ? WEAPON_AURA[this.wfx].glow : this.spellTint;
    if (this.wfx || this.spellTint === null) this.weapon.clearTint();
    else this.weapon.setTint(this.spellTint);
    if (glow === null) this.weaponGlow.setVisible(false);
    else this.weaponGlow.setTint(glow);
  }

  /** glow color behind the held weapon, or none */
  private get glowOn() {
    return this.wfx !== null || this.spellTint !== null;
  }

  applyStats(s: Stats) {
    const ratio = this.hp / this.stats.maxHp;
    const grew = s.maxHp - this.stats.maxHp;
    this.stats = s;
    this.hp = Math.min(s.maxHp, grew > 0 ? this.hp + grew : ratio * s.maxHp);
  }

  hurt(dmg: number) {
    if (this.dead || this.invuln > 0 || this.g.attract || useCheats.getState().god) return;
    const d = Math.max(1, dmg * this.g.enemyDmgMul - this.stats.armor);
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

  /**
   * Life lost to the Hollow Dark (the Ashen Deep): no armor, no flinch, no invulnerability window.
   * Rekindle still saves you.
   */
  drain(dmg: number) {
    if (this.dead || dmg <= 0 || this.g.attract || useCheats.getState().god) return;
    this.hp -= dmg;
    this.g.dmgNums.player(this.x, this.y - this.hh - 8, dmg);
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
    this.xp += v * this.stats.growth * (1 + 0.3 * this.momentum);
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = xpFor(this.level);
      this.g.queueLevelUp();
    }
  }

  /** Momentum for moving, the Grasping Dead for standing still. */
  private updateStillness(dt: number) {
    const g = this.g;
    const STILL_R = 40;
    const GRASP_AFTER = 10;
    if ((this.x - this.anchorX) ** 2 + (this.y - this.anchorY) ** 2 > STILL_R * STILL_R) {
      this.anchorX = this.x;
      this.anchorY = this.y;
      this.stillT = 0;
    } else this.stillT += dt;
    // ~8 s of walking fills it; once still for a second it drains in ~4 s
    if (this.moving && this.stillT < 1) this.momentum = Math.min(1, this.momentum + dt / 8);
    else if (this.stillT >= 1) this.momentum = Math.max(0, this.momentum - dt / 4);
    if (this.momentum > 0.6 && Math.random() < this.momentum * 0.4) g.fx.embers.emitParticleAt(this.x + (Math.random() - 0.5) * 10, this.y + this.hh - 2, 1);

    // the cheat menu can keep the dead in the ground
    if (g.attract || useCheats.getState().noGrasp) return;
    this.graspCd -= dt;
    if (this.stillT < GRASP_AFTER || this.graspCd > 0) return;
    // the dead reach up where you stand: a mark, then hands from the ground
    this.graspCd = 1.6;
    const gx = this.x;
    const gy = this.y;
    g.fx.decal(gx, gy + 4, 22, 0xff2030, 0.9, 0.15, 0.6);
    if (!this.warned) {
      this.warned = true;
      useGame.getState().set({ toast: { text: 'The dead grasp at those who stand still – keep moving!', id: performance.now() } });
    }
    // erupts on the game clock (not real time), so it never lands during a level-up or pause
    this.grasps.push({ x: gx, y: gy, t: 0.9 });
  }

  /** pending hands from the ground */
  private grasps: { x: number; y: number; t: number }[] = [];
  /** tentacles out of the ground right now */
  private tentacles: { img: Phaser.GameObjects.Image; t: number; phase: number }[] = [];

  private updateGrasps(dt: number) {
    const g = this.g;
    for (let i = this.tentacles.length - 1; i >= 0; i--) {
      const te = this.tentacles[i];
      te.t += dt;
      if (te.t < 0) continue;
      const sy = te.t < 0.12 ? te.t / 0.12 : te.t < 0.55 ? 1 : Math.max(0, 1 - (te.t - 0.55) / 0.25);
      te.img.setScale(1.2, 1.2 * sy).setRotation(Math.sin(te.t * 9 + te.phase) * 0.12);
      if (te.t > 0.8) {
        te.img.destroy();
        this.tentacles.splice(i, 1);
      }
    }
    for (let i = this.grasps.length - 1; i >= 0; i--) {
      const gr = this.grasps[i];
      gr.t -= dt;
      if (gr.t > 0) continue;
      this.grasps.splice(i, 1);
      if (this.dead || g.attract || useCheats.getState().noGrasp) continue;
      const { x: gx, y: gy } = gr;
      // tentacles like the Unblinking Eye's: they shoot up, sway, and sink back into the ground
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + Math.random();
        const hx = gx + Math.cos(a) * 11;
        const hy = gy + Math.sin(a) * 7 + 6;
        const img = g.add.image(hx, hy, 'eye-tendril').setOrigin(0.5, 1).setScale(1.2, 0).setDepth(DEPTH.PLAYER + 1);
        this.tentacles.push({ img, t: -k * 0.05, phase: Math.random() * 6 });
      }
      g.fx.explosion(gx, gy + 6, 16, 'dark', true);
      sfx.bones();
      if ((this.x - gx) ** 2 + (this.y - gy) ** 2 < 22 * 22) {
        const minutes = g.director.t / 60;
        this.hurt(8 + minutes * 1.5);
        this.slow(0.6);
      }
    }
  }

  /** Rekindle (shop): rise with half HP, blasting the horde back */
  private rekindle() {
    this.revivesUsed++;
    ach.event('rekindle');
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

  die() {
    this.dead = true;
    this.walkTo = null;
    this.walkMark.clear();
    this.lamp?.setVisible(false);
    this.sprite.stop();
    this.sprite.setFrame('dead');
    this.weapon.setVisible(false);
    this.weaponGlow.setVisible(false);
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
      if (mx || my || stick.active) this.walkTo = null;
      else if (this.walkTo) {
        const dx = this.walkTo.x - this.x;
        const dy = this.walkTo.y - this.y;
        const d = Math.hypot(dx, dy);
        if (d < 3) this.walkTo = null;
        else {
          // full speed until the last step, which lands on the spot instead of overshooting it
          const m = Math.min(1, d / Math.max(1e-3, this.stats.speed * dt));
          mx = (dx / d) * Math.max(0.2, m);
          my = (dy / d) * Math.max(0.2, m);
        }
      }
    }
    const x0 = this.x;
    const y0 = this.y;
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
      // walking into a wall (or a crowd) on a click: give up rather than push at it forever
      if (this.walkTo) {
        const got = Math.hypot(this.x - x0, this.y - y0);
        this.walkStuck = got < sp * 0.25 ? this.walkStuck + dt : 0;
        if (this.walkStuck > 0.35) this.walkTo = null;
      }
    }
    this.drawWalkMark();

    if (this.invuln > 0) this.invuln -= dt;
    this.updateStillness(dt);
    this.updateGrasps(dt);
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (Math.random() < 0.3) this.g.fx.frostE.emitParticleAt(this.x + (Math.random() - 0.5) * 10, this.y + 6, 1);
    }
    if (this.stats.regen > 0) this.heal(this.stats.regen * dt);

    // ---- sprite
    const s = this.sprite;
    const anim = `${this.sheet}-${this.moving ? 'run' : 'idle'}`;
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
    this.placeLamp();
    this.shed(dt);

    // ---- HP bar under the feet
    const b = this.bar;
    b.clear();
    if (!this.g.attract) {
      const w = 20;
      const bx = Math.round(this.x - w / 2);
      const by = Math.round(this.y + this.hh + 3);
      b.fillStyle(0x000000, 0.7).fillRect(bx - 1, by - 1, w + 2, 4);
      b.fillStyle(0x5a0d14, 1).fillRect(bx, by, w, 2);
      b.fillStyle(0xe02838, 1).fillRect(bx, by, Math.round(w * Math.min(1, Math.max(0, this.hp / this.stats.maxHp))), 2);
    }
  }

  /** a small ring on the ground where a click sent the hero */
  private drawWalkMark() {
    const g = this.walkMark;
    g.clear();
    const t = this.walkTo;
    if (!t) return;
    const p = 0.5 + 0.5 * Math.sin(performance.now() / 120);
    g.lineStyle(1, 0xffd070, 0.55 + 0.35 * p);
    g.strokeEllipse(t.x, t.y, 9 + 3 * p, 5 + 1.5 * p);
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
      this.weaponGlow.setVisible(false);
      return;
    }
    const fw = s.frame.width;
    const fh = s.frame.height;
    const k = this.size;
    const lx = (b.x + 0.5 - fw / 2 + (this.char.holdForward ?? 0)) * k;
    // staves and bows keep their own angle, swaying a little with the rig's
    const hold = this.char.holdAngle;
    const a = hold === undefined ? b.a : hold + (b.a - 70) * 0.15;
    const idx = (((Math.round(a / 5) % 72) + 72) % 72) | 0;
    this.weapon
      .setFrame(`r${idx}`)
      .setPosition(s.x + lx * this.facing, s.y + (-fh + b.y + 0.5) * k)
      .setScale(this.facing * k, k)
      .setAlpha(s.alpha)
      .setVisible(true);
    if (this.glowOn) {
      const pulse = 0.35 + 0.12 * Math.sin(performance.now() / 180);
      this.weaponGlow.setPosition(this.weapon.x, this.weapon.y).setAlpha(pulse * s.alpha).setVisible(true);
    }
  }

  /** a weapon skin's motes, shed along the blade from the hand to the tip */
  private shed(dt: number) {
    if (!this.aura || !this.wfx || !this.weapon.visible) return;
    this.auraAcc += dt * WEAPON_AURA[this.wfx].rate * (0.4 + 0.6 * this.g.fx.quality) * (this.moving ? 1.4 : 1);
    if (this.auraAcc < 1) return;
    const n = Math.floor(this.auraAcc);
    this.auraAcc -= n;
    const idx = Number(this.weapon.frame.name.slice(1)) || 0;
    const a = (idx * 5 * Math.PI) / 180;
    const dx = Math.cos(a) * this.facing;
    const dy = Math.sin(a);
    const len = (this.weapon.frame.width / 2 - 2) * this.size;
    for (let i = 0; i < n; i++) {
      const t = 0.25 + Math.random() * 0.75;
      this.aura.emitParticleAt(this.weapon.x + dx * len * t, this.weapon.y + dy * len * t, 1);
    }
  }

  destroy() {
    for (const te of this.tentacles) te.img.destroy();
    this.tentacles = [];
    this.sprite.destroy();
    this.weapon.destroy();
    this.weaponGlow.destroy();
    this.lamp?.destroy();
    this.walkMark.destroy();
    this.aura?.destroy();
    this.shadow.destroy();
    this.bar.destroy();
    this.follow.destroy();
  }
}
