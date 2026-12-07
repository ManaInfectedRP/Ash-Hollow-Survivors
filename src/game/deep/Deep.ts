import Phaser from 'phaser';
import { CELL, DEPTH } from '../constants';
import { BOSSES } from '../data/bosses';
import { F_ELITE } from '../core/Horde';
import type { Pickup } from '../core/Pickups';
import { useGame } from '../../stores/game';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';
import { SRC_BLAST } from '../weapons/weapons';
import { ach } from '../achievements';
import type { Tunnel } from './Tunnel';
import { Crates, LAMP_BONUS } from './Crates';
import { cityBossIndex, deepStats, mineBiome, nodeAt, nodeTitanite, omenDef, type DeepNode, type OmenId } from './defs';
import { isCleared, useDeep, type DeepLoot } from './deepMeta';

/**
 * The Ashen Deep: one node of the mine. The Ember Cart rolls along the rail from the start chamber
 * to the vein, but only while you stay close to it. Its lantern is the only safe light (with the
 * torches you throw): outside it the Hollow Dark gathers on you, a stack at a time, and every stack
 * burns a share of your life each second. In the light, every kill feeds you a little life back
 * (Ember Leech); the dark drinks it instead.
 *
 * Side pockets in the dark hold loot; hidden caches lie behind cracked rock that only a powder keg
 * opens. At the vein its guardians wake – golden elites, or in a ruined city a great soul. Slay them,
 * take their chests, and the node is cleared and pays out.
 */

/** cart speed along the rail (px/s) */
const SPEED = 28;
/** the cart sprite's scale and its pivot (between the wheels), and where its torch and candle burn (px from the pivot, facing east) */
const CART_K = 1.6;
const CART_OY = 21.5 / 24;
const TORCH_AT = [(2.5 - 14) * CART_K, (1.5 - 21.5) * CART_K] as const;
const CANDLE_AT = [(23.5 - 14) * CART_K, (3.5 - 21.5) * CART_K] as const;
/** the cart only rolls while you are this close (px) */
const LEASH = 140;
/** radius of the cart's safe light (px) */
const LIGHT = 150;
/** a torch's light (px) */
const TORCH_LIGHT = 95;
/** Hollow Dark stacks gained per second outside the light, lost per second inside */
const DARK_GAIN = 3.5;
const DARK_LOSS = 15;
const DARK_MAX = 99;
/** share of max life each stack burns per second */
const DARK_BURN = 0.005;
/** Ember Leech: each kill while you stand in the light heals this share of max life... */
const LEECH = 0.01;
/** ...up to this share of max life per second */
const LEECH_CAP = 0.04;
/** the darkness drawn over the world */
const DARK_COLOR = 0x07050c;
const DARK_ALPHA = 0.96;
const CITY_DARK = 0x03120a;
const CITY_DARK_ALPHA = 0.9;
/** the tunnel holds this share of a normal wave */
/** how close to the vein's crystal you must be to touch it (px) */
const WAKE_R = 110;
export const DEEP_HORDE = 0.14;

/** riding the rail, at the vein's crystal, fighting its last wave, taking the chests, on the way out */
type Phase = 'ride' | 'vein' | 'guard' | 'loot' | 'exit';

/** one node of an expedition: where it is, and what the expedition carries into it */
export interface DeepRun {
  x: number;
  y: number;
  /** the Omen armed for the whole expedition */
  omen: OmenId | null;
  /** loot gathered so far on this expedition (banked only at the surface) */
  loot: DeepLoot;
  torches: number;
  powder: number;
  /** nodes cleared so far on this expedition */
  nodes: number;
  /** lantern crates broken on this expedition: each one more light */
  lamps?: number;
}

interface Torch {
  x: number;
  y: number;
  /** seconds left to burn */
  life: number;
  /** flight: from (fx, fy), 0..1 */
  fx: number;
  fy: number;
  fly: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
}

interface Keg {
  x: number;
  y: number;
  fx: number;
  fy: number;
  fly: number;
  fuse: number;
  img: Phaser.GameObjects.Image;
}

export class Deep {
  /** distance of the cart along the rail (px) */
  cartS = 40;
  /** Hollow Dark stacks on the player */
  dark = 0;
  /** the cart is waiting for you */
  waiting = false;
  phase: Phase = 'ride';
  /** you are inside a safe light */
  lit = true;
  readonly node: DeepNode;
  readonly depth: number;
  /** this node was never cleared before: full rewards */
  readonly firstTime: boolean;
  torches: number;
  powder: number;
  readonly stats = deepStats(useDeep.getState().ups);
  /** the light the upgrades give, before the expedition's lantern crates */
  private readonly baseLight = this.stats.lightMul;
  /** crates, barrels and sacks to break */
  readonly crates: Crates;
  /** the rail distance nearest the player (px), tracked every frame */
  private playerS = 0;
  private burnAcc = 0;
  private burnT = 0;
  private leechAcc = 0;
  private leechT = 0;
  private exitT = 0;
  private waitNagT = 0;
  /** the vein's crystal, waiting to be touched, and where it stands */
  private crystal: Phaser.GameObjects.Image | null = null;
  private crystalGlow: Phaser.GameObjects.Image | null = null;
  private crystalX = 0;
  private crystalY = 0;
  /** the last wave's enemy slots still standing */
  private wave = new Set<number>();
  /** chests already lying about when the last wave woke (the pockets' and caches'): optional loot */
  private sideChests = new Set<Pickup>();
  /** time to the next head count of the last wave */
  private guardCheck = 0;
  private lights: Torch[] = [];
  private kegs: Keg[] = [];
  private cart: Phaser.GameObjects.Image;
  private lantern: Phaser.GameObjects.Image;
  private candle: Phaser.GameObjects.Image;
  private rails: Phaser.GameObjects.Graphics;
  private rt: Phaser.GameObjects.RenderTexture;
  private stamp: Phaser.GameObjects.Image;
  private time = 0;

  constructor(
    private g: GameScene,
    readonly tunnel: Tunnel,
    readonly run: DeepRun,
  ) {
    this.node = nodeAt(run.x, run.y);
    this.depth = run.y;
    this.firstTime = !isCleared(run.x, run.y);
    this.torches = run.torches;
    this.powder = run.powder;
    Deep.textures(g);
    this.rails = g.add.graphics().setDepth(DEPTH.DECOR + 2);
    this.drawRails();
    const p = tunnel.pointAt(this.cartS);
    this.cart = g.add.image(p.x, p.y, 'deep-cart').setOrigin(0.5, CART_OY).setScale(CART_K).setDepth(DEPTH.PLAYER - 1);
    this.lantern = g.add.image(p.x, p.y, 'glow').setTint(0xffb060).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PLAYER + 6).setScale(0.9);
    this.candle = g.add.image(p.x, p.y, 'glow').setTint(0xffe0a0).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PLAYER + 6).setScale(0.32);
    const cam = g.cameras.main;
    this.rt = g.add.renderTexture(0, 0, cam.width, cam.height).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.PLAYER + 4);
    this.stamp = g.make.image({ key: 'deep-light', add: false });
    this.placeLoot();
    this.stats.lightMul = this.baseLight * (1 + LAMP_BONUS * (run.lamps ?? 0));
    this.crates = new Crates({ g, tunnel, depth: this.depth, addLamp: () => this.addLamp() });
  }

  get biome() {
    return mineBiome(this.node.biome);
  }

  get light() {
    return LIGHT * this.stats.lightMul;
  }

  /** enemies are tougher the deeper you go */
  get hpMul() {
    return 1 + (this.depth - 1) * 0.12;
  }

  /** and they (and the dark) bite harder */
  get dmgMul() {
    return 1 + (this.depth - 1) * 0.08;
  }

  /** Director start time: the deeper the node, the later the wave it opens on */
  static startTime(depth: number) {
    return Math.min(780, 30 + (depth - 1) * 45);
  }

  /** loot in the dark: one thing per side pocket, a richer haul in each hidden cache */
  private placeLoot() {
    const pk = this.g.pickups;
    const kinds = ['chest', 'titanite', 'brimstone', 'torch', 'powder', 'bomb'] as const;
    for (const p of this.tunnel.pockets) {
      const r = Math.random();
      const k = r < 0.2 ? 'chest' : r < 0.45 ? 'titanite' : r < 0.62 ? 'brimstone' : r < 0.77 ? 'torch' : r < 0.9 ? 'powder' : 'bomb';
      pk.drop(k, p.x, p.y);
    }
    for (const c of this.tunnel.caches) {
      pk.drop('chest', c.x, c.y);
      pk.drop('titanite', c.x - 18, c.y + 10);
      pk.drop(kinds[2 + Math.floor(Math.random() * 3)], c.x + 18, c.y + 10);
    }
  }

  /** the cart's sprite and the light that cuts the darkness, drawn once */
  private static textures(g: GameScene) {
    if (!g.textures.exists('deep-cart')) {
      // a plank tub on an iron rim, heaped with coal and glowing brimstone; a torch wedged in its back
      // corner, and a candle stub on the front one whose wax has run down the side
      const rows = [
        '..F.........................',
        '.fhF........................',
        '.fhf........................',
        '.opo...................F....',
        '..t...................fhf...',
        '..t......oooooooo......o....',
        '..T......oCcCYCCo......xx...',
        '..t....oCCyYcCCCCco....xX...',
        '...t..oCcCCCCcCyYCco...xX...',
        '...T.oCCycCCyCcCCCyco..xX...',
        '..IiocyCCCcCCCCcCyCCco.xX...',
        '..otooooooooooooooooooxoox..',
        '..oIIiIiiiiiiiiIiiiiiixixx..',
        '..oikkkkkkkkkkkkkkkkkkxkXo..',
        '...oinbwBnbwBnbwBnbwBnxio...',
        '...oibbwBbbwBbbwBbbwBbXiX...',
        '....oibbwBbbwBbbwBbbwBio....',
        '....oibbwBbbwBbbwBbbwBio....',
        '....oinbwBnbwBnbwBnbwBio....',
        '.....oikkkkkkkkkkkkkkio.....',
        '.....oooooooooooooooooo.....',
        '.....oWGWo........oWGWo.....',
        '.....oWWWo........oWWWo.....',
        '......ooo..........ooo......',
      ];
      const pal: Record<string, string> = {
        o: '#120c10', I: '#b8bec8', i: '#7a808a', k: '#3a3c44', w: '#4a2a14', b: '#a0602a', B: '#c88440', n: '#8a8f99',
        G: '#9aa0aa', W: '#2a2a30', C: '#2a242c', c: '#463c46', y: '#e8a830', Y: '#fff0a0',
        t: '#6a4424', T: '#4a2e18', p: '#2a1a10', F: '#ffd070', f: '#ff8a30', h: '#fff6d0', x: '#f2ecd8', X: '#c8bfa4',
      };
      const tex = g.textures.createCanvas('deep-cart', rows[0].length, rows.length)!;
      rows.forEach((row, y) =>
        [...row].forEach((ch, x) => {
          if (ch === '.') return;
          tex.context.fillStyle = pal[ch];
          tex.context.fillRect(x, y, 1, 1);
        }),
      );
      tex.refresh();
    }
    if (!g.textures.exists('deep-crack')) {
      // a slab of rock split by glowing fissures
      const tex = g.textures.createCanvas('deep-crack', 16, 16)!;
      const c = tex.context;
      c.fillStyle = '#3a3238';
      c.fillRect(0, 0, 16, 16);
      c.fillStyle = '#4c4248';
      c.fillRect(0, 0, 16, 2);
      c.fillStyle = '#ff8a30';
      for (const [x, y] of [[3, 2], [4, 3], [4, 4], [5, 5], [6, 6], [6, 7], [7, 8], [9, 8], [10, 9], [11, 10], [11, 11], [12, 12], [5, 9], [4, 10], [3, 11], [8, 4], [9, 3], [10, 3]]) c.fillRect(x, y, 1, 1);
      c.fillStyle = '#ffd070';
      for (const [x, y] of [[5, 5], [7, 8], [11, 10]]) c.fillRect(x, y, 1, 1);
      tex.refresh();
    }
    if (!g.textures.exists('deep-light')) {
      const S = 256;
      const tex = g.textures.createCanvas('deep-light', S, S)!;
      const c = tex.context;
      const grd = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.62, 'rgba(255,255,255,1)');
      grd.addColorStop(0.86, 'rgba(255,255,255,0.35)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = grd;
      c.fillRect(0, 0, S, S);
      tex.refresh();
    }
  }

  /** two iron rails on wooden sleepers, from the start chamber to the vein */
  private drawRails() {
    const t = this.tunnel;
    const gr = this.rails;
    for (let s = 0; s <= t.length; s += 12) {
      const p = t.pointAt(s);
      gr.lineStyle(3, 0x3a2a1e, 1);
      gr.lineBetween(p.x - p.ty * 8, p.y + p.tx * 8, p.x + p.ty * 8, p.y - p.tx * 8);
    }
    for (const side of [-5, 5]) {
      gr.lineStyle(1.5, 0x8a8f99, 1);
      gr.beginPath();
      for (let s = 0; s <= t.length; s += 16) {
        const p = t.pointAt(s);
        const x = p.x - p.ty * side;
        const y = p.y + p.tx * side;
        if (s === 0) gr.moveTo(x, y);
        else gr.lineTo(x, y);
      }
      gr.strokePath();
    }
  }

  get cartX() {
    return this.cart.x;
  }

  get cartY() {
    return this.cart.y;
  }

  /** 0..1 of the way to the vein */
  get progress() {
    return Math.min(1, this.cartS / this.tunnel.length);
  }

  /**
   * A spawn point in the tunnel just out of sight: mostly further down the rail, sometimes back the
   * way you came. Null if none was found this time.
   */
  spawnPoint(extra = 0): [number, number] | null {
    const g = this.g;
    const t = this.tunnel;
    const p = g.player;
    const v = g.cameras.main.worldView;
    const R = Math.hypot(v.width, v.height) / 2 + 24 + extra;
    for (let tries = 0; tries < 6; tries++) {
      const ahead = Math.random() < 0.65;
      const s = ahead ? this.playerS + R + Math.random() * 160 : this.playerS - R - Math.random() * 160;
      let x: number;
      let y: number;
      if (s > t.length || s < 0) {
        const c = s > t.length ? t.end : t.start;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * c.r * 0.8;
        x = c.x + Math.cos(a) * r;
        y = c.y + Math.sin(a) * r;
      } else {
        const q = t.pointAt(s);
        const off = (Math.random() * 2 - 1) * (t.halfWidthAt(s) - 14);
        x = q.x - q.ty * off;
        y = q.y + q.tx * off;
      }
      if (!t.isOpenAt(x, y)) continue;
      if (Math.hypot(x - p.x, y - p.y) < R * 0.8) continue;
      return [x, y];
    }
    return null;
  }

  /** a lantern crate's oil: the cart (and every torch) burns brighter for the rest of the expedition */
  private addLamp() {
    const g = this.g;
    this.run.lamps = (this.run.lamps ?? 0) + 1;
    this.stats.lightMul = this.baseLight * (1 + LAMP_BONUS * this.run.lamps);
    g.toast(`Lantern oil: +${Math.round(LAMP_BONUS * 100 * this.run.lamps)}% light this expedition`);
    g.fx.ring(this.cart.x, this.cart.y - 8, 10, this.light, 0xffd890, 0.6, 0.6);
    sfx.chest();
  }

  update(dt: number) {
    const g = this.g;
    const p = g.player;
    const t = this.tunnel;
    this.time += dt;
    this.crates.update();
    this.playerS = t.nearestS(p.x, p.y, this.playerS);

    // ---- the cart rolls while you are near it
    const dCart = Math.hypot(p.x - this.cart.x, p.y - this.cart.y);
    this.waiting = this.phase === 'ride' && dCart > LEASH;
    if (this.phase === 'ride') {
      if (!this.waiting) this.cartS = Math.min(t.length, this.cartS + SPEED * this.stats.speedMul * dt);
      else {
        this.waitNagT -= dt;
        if (this.waitNagT <= 0 && dCart > LEASH * 1.6) {
          this.waitNagT = 25;
          g.banner('The cart waits for you');
        }
      }
      if (this.cartS >= t.length) this.reachVein();
    }
    const c = t.pointAt(this.cartS);
    const bob = this.waiting || this.phase !== 'ride' ? 0 : Math.sin(this.time * 14) * 0.5;
    this.cart.setPosition(c.x, c.y + bob).setFlipX(c.tx < 0);
    const flick = 0.85 + 0.1 * Math.sin(this.time * 9) + 0.05 * Math.sin(this.time * 23);
    // the torch burns at the cart's back corner, the candle at its front (the sprite flips with the rail)
    const face = c.tx < 0 ? -1 : 1;
    this.lantern.setPosition(c.x + TORCH_AT[0] * face, c.y + bob + TORCH_AT[1]).setAlpha(0.55 * flick);
    const flick2 = 0.8 + 0.12 * Math.sin(this.time * 13 + 1) + 0.08 * Math.sin(this.time * 31);
    this.candle.setPosition(c.x + CANDLE_AT[0] * face, c.y + bob + CANDLE_AT[1]).setAlpha(0.7 * flick2);

    this.updateTorches(dt);
    this.updateKegs(dt);

    // ---- the Hollow Dark
    let lit = dCart < this.light * 0.95;
    if (!lit) for (const l of this.lights) if (l.fly >= 1 && Math.hypot(p.x - l.x, p.y - l.y) < TORCH_LIGHT * this.stats.lightMul * 0.9) lit = true;
    this.lit = lit;
    if (lit) this.dark = Math.max(0, this.dark - DARK_LOSS * dt);
    else if (!p.dead) this.dark = Math.min(DARK_MAX, this.dark + DARK_GAIN * this.stats.darkMul * dt * (1 + this.depth * 0.02));
    if (this.dark >= 1 && !p.dead) {
      this.burnAcc += Math.floor(this.dark) * DARK_BURN * p.stats.maxHp * this.dmgMul * dt;
      this.burnT -= dt;
      if (this.burnT <= 0) {
        this.burnT = 0.5;
        p.drain(this.burnAcc);
        this.burnAcc = 0;
      }
    } else this.burnAcc = 0;

    // Ember Leech: what the kills fed you, paid out twice a second (capped)
    this.leechT -= dt;
    if (this.leechT <= 0) {
      this.leechT = 0.5;
      const heal = Math.min(this.leechAcc, LEECH_CAP * p.stats.maxHp * 0.5);
      this.leechAcc = 0;
      if (heal > 0 && !p.dead && p.hp < p.stats.maxHp) p.heal(heal, true);
    }
    if (!lit && Math.random() < Math.min(0.6, this.dark * 0.02)) g.fx.motes.emitParticleAt(p.x + (Math.random() - 0.5) * 18, p.y - Math.random() * 20, 1);

    // ---- the vein: its guardians, then their chests, then the way on
    if (this.phase === 'vein' && this.crystal) {
      const pulse = 0.75 + 0.2 * Math.sin(this.time * 4);
      this.crystalGlow?.setScale(0.6 + 0.12 * Math.sin(this.time * 4)).setAlpha(pulse);
      this.crystal.setScale(1.6 + 0.05 * Math.sin(this.time * 4));
    }
    if (this.phase === 'guard') {
      // a head count now and then, so a slot lost some other way never holds the node shut
      this.guardCheck -= dt;
      if (this.guardCheck <= 0) {
        this.guardCheck = 0.5;
        for (const i of this.wave) if (g.horde.state[i] !== 1) this.wave.delete(i);
      }
      if (!g.bosses.length && !this.wave.size) this.clearVein();
    }
    // the guardians' chests fly to you
    if (this.phase === 'loot')
      for (const c of g.pickups.chests()) {
        if (this.sideChests.has(c)) continue;
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const d = Math.hypot(dx, dy);
        if (d > 1) {
          const step = Math.min(d, (120 + d * 2) * dt);
          c.x += (dx / d) * step;
          c.y += (dy / d) * step;
        }
      }
    // only the guardians' chests hold the way on; the pockets' and caches' are yours to leave
    if (this.phase === 'loot' && !g.pickups.chests().some((c) => !this.sideChests.has(c)) && useGame.getState().screen === 'playing') {
      this.phase = 'exit';
      this.exitT = 2;
    }
    if (this.phase === 'exit') {
      this.exitT -= dt;
      if (this.exitT <= 0) g.finish('win');
    }
  }

  // ------------------------------------------------------------------ torches and powder

  /** where a throw lands: up to `dist` px along your heading, short of any rock */
  private throwTarget(dist: number) {
    const p = this.g.player;
    let x = p.x;
    let y = p.y;
    for (let d = 8; d <= dist; d += 8) {
      const nx = p.x + p.aimX * d;
      const ny = p.y + p.aimY * d;
      if (!this.tunnel.isOpenAt(nx, ny)) break;
      x = nx;
      y = ny;
    }
    return { x, y };
  }

  /** Q: throw a torch – a safe light of its own for a while */
  throwTorch() {
    const g = this.g;
    if (this.torches <= 0 || g.player.dead) return;
    this.torches--;
    const p = g.player;
    const { x, y } = this.throwTarget(70);
    const img = g.add.image(p.x, p.y, 'prop:torch').setOrigin(0.5, 1).setDepth(DEPTH.PLAYER + 5);
    const glow = g.add.image(x, y, 'glow').setTint(0xffa040).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PLAYER + 6).setAlpha(0);
    this.lights.push({ x, y, life: this.stats.torchLife, fx: p.x, fy: p.y - 8, fly: 0, img, glow });
    sfx.ember();
  }

  /** E: throw a powder keg – it bursts after a short fuse and blasts cracked rock open */
  throwPowder() {
    const g = this.g;
    if (this.powder <= 0 || g.player.dead) return;
    this.powder--;
    const p = g.player;
    const { x, y } = this.throwTarget(90);
    const img = g.add.image(p.x, p.y, 'prop:barrel').setScale(0.8).setDepth(DEPTH.PLAYER + 5).setTint(0xb08060);
    this.kegs.push({ x, y, fx: p.x, fy: p.y - 8, fly: 0, fuse: 1.3, img });
  }

  private updateTorches(dt: number) {
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const l = this.lights[i];
      if (l.fly < 1) {
        l.fly = Math.min(1, l.fly + dt / 0.35);
        const k = l.fly;
        l.img.setPosition(l.fx + (l.x - l.fx) * k, l.fy + (l.y - l.fy) * k - Math.sin(k * Math.PI) * 18).setAngle(k * 360);
        if (l.fly >= 1) l.img.setPosition(l.x, l.y).setAngle(0).setDepth(DEPTH.PROPS);
        continue;
      }
      l.life -= dt;
      const fade = Math.min(1, l.life / 3);
      const f = 0.85 + 0.15 * Math.sin(this.time * 11 + i);
      l.glow.setPosition(l.x, l.y - 12).setAlpha(0.55 * f * fade).setScale(1.1);
      if (Math.random() < 0.3) this.g.fx.embers.emitParticleAt(l.x + (Math.random() - 0.5) * 4, l.y - 14, 1);
      if (l.life <= 0) {
        l.img.destroy();
        l.glow.destroy();
        this.lights.splice(i, 1);
      }
    }
  }

  private updateKegs(dt: number) {
    const g = this.g;
    for (let i = this.kegs.length - 1; i >= 0; i--) {
      const k = this.kegs[i];
      if (k.fly < 1) {
        k.fly = Math.min(1, k.fly + dt / 0.4);
        const f = k.fly;
        k.img.setPosition(k.fx + (k.x - k.fx) * f, k.fy + (k.y - k.fy) * f - Math.sin(f * Math.PI) * 22).setAngle(f * 540);
        if (k.fly >= 1) k.img.setPosition(k.x, k.y).setAngle(0);
        continue;
      }
      k.fuse -= dt;
      if (Math.random() < 0.7) g.fx.embers.emitParticleAt(k.x + 3, k.y - 8, 1);
      k.img.setTint(Math.floor(this.time * 10) % 2 ? 0xffd0a0 : 0xb08060);
      if (k.fuse <= 0) {
        k.img.destroy();
        this.kegs.splice(i, 1);
        this.blast(k.x, k.y);
      }
    }
  }

  private blast(x: number, y: number) {
    const g = this.g;
    const r = this.stats.blastR;
    // strong enough to clear the dead of this depth, and a solid hit on anything bigger
    const dmg = 120 * g.director.hpMul * this.stats.blastDmg;
    g.explode(x, y, r, dmg, SRC_BLAST, 'fire', true);
    g.fx.shake(0.6);
    const cells = this.tunnel.breakCracks(x, y, r + 12);
    if (cells.length) {
      g.world.invalidate(cells);
      g.field.update(0, g.player.x, g.player.y, true);
      g.banner('The cracked wall gives way');
    }
  }

  // ------------------------------------------------------------------ loot and the vein

  /** a Deep pickup was collected */
  collect(kind: 'titanite' | 'brimstone' | 'torch' | 'powder' | 'omen') {
    const g = this.g;
    const loot = this.run.loot;
    if (kind === 'titanite') {
      const n = Math.round((6 + this.depth * 2) * this.stats.titaniteMul);
      loot.titanite += n;
      g.toast(`+${n} Titanite`);
    } else if (kind === 'brimstone') {
      const got = useDeep.getState().addFuel(20 + this.depth * 3);
      g.toast(got > 0 ? `+${got} Brimstone` : 'The Brimstone bunker is full');
    } else if (kind === 'torch') {
      this.torches = Math.min(this.stats.torches, this.torches + 1);
      g.toast('+1 torch');
    } else if (kind === 'powder') {
      this.powder = Math.min(this.stats.powder, this.powder + 1);
      g.toast('+1 powder keg');
    } else {
      const id = this.biome.omen;
      loot.omens[id] = (loot.omens[id] ?? 0) + 1;
      g.toast(`${omenDef(id).name} found`);
    }
    sfx.pickup();
  }

  /** an enemy fell (its slot still holds it): Ember Leech, and the vein's guardians */
  onKill(i: number) {
    if (this.lit) this.leechAcc += LEECH * this.g.player.stats.maxHp;
    if (this.phase === 'guard') this.wave.delete(i);
  }

  /** the cart is at the vein: its crystal waits to be touched */
  private reachVein() {
    const g = this.g;
    this.phase = 'vein';
    const e = this.tunnel.end;
    let x = e.x + 30;
    const y = e.y;
    for (let k = 0; k < 10 && !this.tunnel.isOpenAt(x, y); k++) x -= CELL;
    this.crystalX = x;
    this.crystalY = y;
    // over the dark, so it burns there
    this.crystalGlow = g.add.image(x, y - 16, 'glow').setTint(0x40d8ff).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.PLAYER + 6);
    this.crystal = g.add
      .image(x, y, 'b:crystal')
      .setOrigin(0.5, 0.9)
      .setScale(1.6)
      .setTint(0x70f0ff)
      .setDepth(DEPTH.PLAYER + 5)
      .setInteractive({ useHandCursor: true });
    this.crystal.on('pointerdown', () => this.wake());
    g.banner("The vein: touch its crystal to wake the last wave");
    sfx.pickup();
  }

  /** close enough to the crystal to touch it */
  get nearCrystal() {
    const p = this.g.player;
    return this.phase === 'vein' && Math.hypot(p.x - this.crystalX, p.y - this.crystalY) <= WAKE_R;
  }

  /**
   * Touch the vein's crystal (a click or tap on it, the HUD's button, Space): it shatters, and the last
   * wave wakes around it, the guardians among them. Slay all of it to clear the node.
   */
  wake() {
    const g = this.g;
    if (this.phase !== 'vein' || !this.crystal) return;
    if (!this.nearCrystal) {
      g.toast('Get closer to the crystal');
      return;
    }
    this.phase = 'guard';
    this.sideChests = new Set(g.pickups.chests());
    const x = this.crystalX;
    const y = this.crystalY;
    this.crystal.destroy();
    this.crystalGlow?.destroy();
    this.crystal = null;
    this.crystalGlow = null;
    g.fx.motes.emitParticleAt(x, y - 12, 24);
    g.fx.shake(0.5);
    sfx.roar();

    // a spot on open rock-free floor around the crystal
    const spot = (r0: number, r1: number): [number, number] => {
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = r0 + Math.random() * (r1 - r0);
        const sx = x + Math.cos(a) * r;
        const sy = y + Math.sin(a) * r;
        if (this.tunnel.isOpenAt(sx, sy)) return [sx, sy];
      }
      return [x, y];
    };
    const hpMul = g.director.hpMul;
    // the rank and file of the night as it stands
    const n = Math.min(40, 12 + 2 * this.depth);
    for (let k = 0; k < n; k++) {
      const [sx, sy] = spot(80, 170);
      const i = g.horde.spawn(g.director.pickType(), sx, sy, hpMul);
      if (i >= 0) this.wave.add(i);
    }
    if (this.node.city) {
      const def = BOSSES[cityBossIndex(this.depth)];
      g.spawnBoss(def, x, y);
      g.banner(`The last wave, and the city's guardian: ${def.name}`);
      return;
    }
    // golden elites of the toughest kind about
    const type = g.director.toughest();
    const e = 2 + Math.floor(this.depth / 8);
    for (let k = 0; k < e; k++) {
      const [sx, sy] = spot(30, 70);
      const i = g.horde.spawn(type, sx, sy, hpMul, F_ELITE);
      if (i >= 0) this.wave.add(i);
    }
    g.banner("The last wave wakes: slay them all");
  }

  /** the last wave is down: the node is cleared and pays */
  private clearVein() {
    const g = this.g;
    this.phase = 'loot';
    const n = this.node;
    const loot = this.run.loot;
    const ti = Math.round(nodeTitanite(n, this.firstTime) * this.stats.titaniteMul);
    loot.titanite += ti;
    const parts = [`+${ti} Titanite`];
    if (n.kind === 'gold') {
      const gold = (60 + 15 * this.depth) * (this.firstTime ? 1 : 0.5);
      g.arsenal.gold += gold;
      parts.push(`+${Math.round(gold)} gold`);
    }
    if (this.firstTime && (n.kind === 'omen' || n.city)) {
      const id = this.biome.omen;
      loot.omens[id] = (loot.omens[id] ?? 0) + 1;
      parts.push(omenDef(id).name);
    }
    this.run.nodes++;
    useDeep.getState().clearNode(n.x, n.y);
    ach.deep(this.depth, n.city);
    g.banner(`The vein is yours: ${parts.join(' · ')}`);
    sfx.victory();
  }

  /** the darkness over the world, cut by the cart's lantern, your torches and a faint glow around you */
  render() {
    const g = this.g;
    const cam = g.cameras.main;
    const rt = this.rt;
    if (rt.width !== cam.width || rt.height !== cam.height) rt.resize(cam.width, cam.height);
    const v = cam.worldView;
    rt.clear();
    // a ruined city's dark is a little thinner and green, so its glowing streets show through
    if (this.node.city) rt.fill(CITY_DARK, CITY_DARK_ALPHA);
    else rt.fill(DARK_COLOR, DARK_ALPHA);
    const tex = 256;
    const st = this.stamp;
    st.setScale(((this.light / 0.8) * 2) / tex).setAlpha(1);
    rt.erase(st, this.cart.x - v.x, this.cart.y - 8 - v.y);
    for (const l of this.lights) {
      if (l.fly < 1) continue;
      const f = Math.min(1, l.life / 3) * (0.92 + 0.08 * Math.sin(this.time * 11));
      st.setScale(((TORCH_LIGHT * this.stats.lightMul) / 0.8) * 2 / tex).setAlpha(f);
      rt.erase(st, l.x - v.x, l.y - 10 - v.y);
    }
    const p = g.player;
    if (!p.dead) {
      st.setScale(110 / tex).setAlpha(0.7);
      rt.erase(st, p.x - v.x, p.y - 8 - v.y);
    }
  }

  /** for the HUD */
  hud() {
    return {
      depth: this.depth,
      progress: this.progress,
      dark: Math.floor(this.dark),
      waiting: this.waiting,
      phase: this.phase,
      near: this.nearCrystal,
      torches: this.torches,
      torchMax: this.stats.torches,
      powder: this.powder,
      powderMax: this.stats.powder,
      titanite: this.run.loot.titanite,
      biome: this.biome.name,
      city: this.node.city,
    };
  }

  destroy() {
    for (const l of this.lights) {
      l.img.destroy();
      l.glow.destroy();
    }
    for (const k of this.kegs) k.img.destroy();
    this.crystal?.destroy();
    this.crystalGlow?.destroy();
    this.rt.destroy();
    this.stamp.destroy();
    this.cart.destroy();
    this.lantern.destroy();
    this.candle.destroy();
    this.rails.destroy();
    this.crates.destroy();
  }
}
