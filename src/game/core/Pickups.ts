import Phaser from 'phaser';
import { DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';

/**
 * Rare floor items (Ash & Hollow atlas sprites): bread heals, a lost soul pulls every gem,
 * an ember shard blasts the whole screen, and chests (from elites and bosses) hold upgrades.
 */
export type PickupKind = 'bread' | 'soul' | 'bomb' | 'chest' | DeepPickup;
/** the Ashen Deep's loot: banked or carried by the Deep itself */
export type DeepPickup = 'titanite' | 'brimstone' | 'torch' | 'powder' | 'omen';
const TEX: Record<PickupKind, string> = {
  bread: 'item:bread',
  soul: 'item:soul_lost_knight',
  bomb: 'item:flask_shard',
  chest: 'chest',
  titanite: 'item:titanite',
  brimstone: 'item:ember_herb',
  torch: 'prop:torch',
  powder: 'prop:barrel',
  omen: 'item:soul_nameless',
};
const GLOW: Record<PickupKind, number> = {
  bread: 0xffd090,
  soul: 0x80d0ff,
  bomb: 0xff8030,
  chest: 0xffe070,
  titanite: 0xa0c8ff,
  brimstone: 0xffe040,
  torch: 0xffa040,
  powder: 0xff7030,
  omen: 0xd0a0ff,
};
const TINT: Partial<Record<PickupKind, number>> = { brimstone: 0xffe060, powder: 0xb08060 };
/** these stay until taken (the rest blink and go) */
const KEEP = new Set<PickupKind>(['chest', 'titanite', 'brimstone', 'torch', 'powder', 'omen']);

export interface Pickup {
  kind: PickupKind;
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  t: number;
  /** seconds on the ground */
  age: number;
}

/** floor items blink from BLINK_AT and are gone at DESPAWN_AT (chests stay until taken) */
const BLINK_AT = 90;
const DESPAWN_AT = 120;

export class Pickups {
  private list: Pickup[] = [];

  constructor(private g: GameScene) {}

  drop(kind: PickupKind, x: number, y: number) {
    const img = this.g.add.image(x, y, TEX[kind]).setDepth(DEPTH.PICKUPS);
    if (kind === 'chest') img.setScale(1.25);
    if (TINT[kind] !== undefined) img.setTint(TINT[kind]);
    const glow = this.g.add
      .image(x, y, 'glow')
      .setTint(GLOW[kind])
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(kind === 'chest' ? 1.1 : 0.7)
      .setAlpha(0.6)
      .setDepth(DEPTH.PICKUPS - 1);
    this.list.push({ kind, x, y, img, glow, t: Math.random() * 5, age: 0 });
  }

  /** direction to the nearest chest (for the HUD arrow) */
  /** the chests lying about now */
  chests() {
    return this.list.filter((p) => p.kind === 'chest');
  }

  nearestChest() {
    let best: Pickup | null = null;
    let bd = Infinity;
    for (const p of this.list)
      if (p.kind === 'chest') {
        const d = (p.x - this.g.player.x) ** 2 + (p.y - this.g.player.y) ** 2;
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
    return best;
  }

  clear() {
    for (const p of this.list) {
      p.img.destroy();
      p.glow.destroy();
    }
    this.list = [];
  }

  update(dt: number) {
    const pl = this.g.player;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.t += dt;
      p.age += dt;
      if (!KEEP.has(p.kind) && p.age >= DESPAWN_AT) {
        this.g.fx.smoke.emitParticleAt(p.x, p.y, 3);
        p.img.destroy();
        p.glow.destroy();
        this.list.splice(i, 1);
        continue;
      }
      const bobY = Math.sin(p.t * 3) * 2;
      p.img.setPosition(p.x, p.y + bobY);
      p.glow.setPosition(p.x, p.y + bobY).setAlpha(0.45 + Math.sin(p.t * 5) * 0.15);
      if (!KEEP.has(p.kind) && p.age >= BLINK_AT) {
        // blinking, faster in the last 10 seconds
        const rate = p.age >= DESPAWN_AT - 10 ? 12 : 5;
        const on = Math.floor(p.age * rate) % 2 === 0;
        p.img.setAlpha(on ? 1 : 0.15);
        p.glow.setAlpha(on ? 0.5 : 0);
      }
      if (pl.dead || this.g.attract) continue;
      const reach = p.kind === 'chest' ? 14 : Math.max(14, pl.stats.magnet * 0.5);
      if ((p.x - pl.x) ** 2 + (p.y - pl.y) ** 2 < reach * reach) {
        this.collect(p);
        p.img.destroy();
        p.glow.destroy();
        this.list.splice(i, 1);
      }
    }
  }

  private collect(p: Pickup) {
    const g = this.g;
    switch (p.kind) {
      case 'bread':
        g.player.heal(30, true);
        sfx.heal();
        g.fx.flash(g.player.x, g.player.y, 10, 40, 0x90ff90, 0.5, 0.8);
        break;
      case 'soul':
        g.gems.vacuum();
        sfx.pickup();
        g.fx.ring(g.player.x, g.player.y, 10, 300, 0x80d0ff, 0.6, 0.8);
        break;
      case 'bomb':
        sfx.explosion(true);
        g.screenBlast();
        break;
      case 'chest':
        sfx.chest();
        g.fx.flash(p.x, p.y, 10, 70, 0xffe070, 0.6, 1);
        g.queueChest();
        break;
      default:
        g.deep?.collect(p.kind);
    }
  }
}
