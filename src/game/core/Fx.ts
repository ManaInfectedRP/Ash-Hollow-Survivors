import Phaser from 'phaser';
import { DEPTH } from '../constants';
import { rand } from '../rng';

/**
 * Visual effects: pooled additive flashes / shockwave rings / scorch marks driven by one update loop
 * (no tweens), particle emitters, lightning drawn into a single Graphics, and a trauma-based screen
 * shake. Death bursts are budgeted per second so a 400-kill explosion stays fast.
 */
interface Eff {
  img: Phaser.GameObjects.Image;
  on: boolean;
  t: number;
  dur: number;
  s0: number;
  s1: number;
  a0: number;
  a1: number;
  vx: number;
  vy: number;
}
interface Bolt {
  pts: number[];
  life: number;
  dur: number;
  color: number;
  w: number;
}

export type BoomKind = 'fire' | 'frost' | 'soul' | 'holy' | 'storm' | 'dark';
const KIND_TINT: Record<BoomKind, [number, number]> = {
  fire: [0xffc060, 0xff5a1a],
  frost: [0xd8f4ff, 0x5ab8ff],
  soul: [0xd8f6ff, 0x5a9cff],
  holy: [0xfff6c8, 0xffd060],
  storm: [0xe8f0ff, 0x9ab0ff],
  dark: [0xff8ac0, 0x9a2050],
};

/**
 * A spell effect (cosmetic): while the player's spells run, every color they ask for is turned to
 * this hue, lightness kept, so a frost nova stays pale and a blast stays hot, just in the theme's color.
 */
export interface SpellTheme {
  /** 0-360, 'prism' for every hue at once, or 'palette' for a few colors mixed (see `palette`) */
  hue: number | 'prism' | 'palette';
  /** saturation floor 0..1 */
  sat: number;
  /** lightness multiplier */
  light: number;
  /** 'palette': [hue 0-360, saturation 0..1] each; a saturation of 0 is white */
  palette?: [number, number][];
}

export const SPELL_THEMES: Record<string, SpellTheme> = {
  'spell:infernal': { hue: 14, sat: 0.95, light: 1 },
  'spell:spectral': { hue: 190, sat: 0.9, light: 1.05 },
  'spell:void': { hue: 272, sat: 0.85, light: 0.95 },
  'spell:gilded': { hue: 44, sat: 0.9, light: 1.05 },
  'spell:venom': { hue: 105, sat: 0.85, light: 1 },
  'spell:bloodmoon': { hue: 352, sat: 1, light: 0.85 },
  'spell:prism': { hue: 'prism', sat: 0.9, light: 1 },
  // the holiday ones: a few colors mixed
  'spell:candy': { hue: 'palette', sat: 0.95, light: 1, palette: [[355, 0.95], [355, 0.95], [0, 0], [130, 0.75]] },
  'spell:pastel': { hue: 'palette', sat: 0.75, light: 1.3, palette: [[330, 0.8], [200, 0.8], [95, 0.7], [50, 0.9], [270, 0.7]] },
  'spell:midsummer': { hue: 'palette', sat: 0.95, light: 1.05, palette: [[215, 0.95], [50, 1], [215, 0.95], [50, 1], [120, 0.6]] },
  'spell:hallow': { hue: 'palette', sat: 0.95, light: 1, palette: [[26, 1], [26, 1], [275, 0.85], [105, 0.9]] },
};

function hsl(h: number, s: number, l: number) {
  const k = (n: number) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

function toHsl(c: number): [number, number, number] {
  const r = ((c >> 16) & 255) / 255;
  const g = ((c >> 8) & 255) / 255;
  const b = (c & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : mx === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  return [h, s, l];
}

/** a hue (0..1) and saturation to paint with: the theme's, a hue of the rainbow, or one of the palette */
function themePick(t: SpellTheme): [number, number] {
  if (t.hue === 'prism') return [(performance.now() / 2400 + Math.random() * 0.35) % 1, t.sat];
  if (t.hue === 'palette') {
    const p = t.palette!;
    const [h, s] = p[Math.floor(Math.random() * p.length)];
    return [h / 360, s];
  }
  return [t.hue / 360, t.sat];
}

/** a color in the theme's hue */
export function themeColor(c: number, t: SpellTheme) {
  const [, s, l] = toHsl(c);
  const [h, ts] = themePick(t);
  // a white of the palette: the color's brightness, without its color
  if (ts === 0) return hsl(0, 0, Math.min(0.97, 0.6 + l * 0.4));
  // white (an untinted glow) becomes a pale wash of the theme
  if (s < 0.1 && l > 0.85) return hsl(h, ts, 0.8);
  return hsl(h, Math.max(s, ts * 0.85), Math.min(0.92, l * t.light));
}

/** the tint for an untinted sprite (a thrown blade, the weapon in hand): light, so it shades rather than paints */
export const themeLight = (t: SpellTheme) => {
  const [h, s] = themePick(t);
  return hsl(h, s, s === 0 ? 0.95 : 0.72);
};

/** a theme's particle colors: the rainbow, the palette, or the given colors turned to its hue */
const themePal = (t: SpellTheme, n: number[]) =>
  t.hue === 'prism'
    ? [0xff4060, 0xffc040, 0x60ff80, 0x40d0ff, 0xa060ff, 0xff60e0]
    : t.hue === 'palette'
      ? t.palette!.flatMap(([h, s]) => (s === 0 ? [0xffffff, 0xf0f0f4] : [hsl(h / 360, s, 0.55 * Math.min(1.3, t.light)), hsl(h / 360, s, Math.min(0.85, 0.72 * t.light))]))
      : n.map((c) => themeColor(c, t));

/** depths the player's spells draw at (telegraph discs, the aura under the gems, projectiles and fx) */
const SPELL_DEPTH = (d: number) => (d >= DEPTH.TELEGRAPH && d <= DEPTH.TELEGRAPH + 3) || d === DEPTH.GEMS - 1 || (d >= DEPTH.PROJ - 2 && d <= DEPTH.FX + 2);

type Emitters = Record<'embers' | 'sparks' | 'motes' | 'frostE' | 'venomE', Phaser.GameObjects.Particles.ParticleEmitter>;

export class Fx {
  private add: Eff[] = [];
  private norm: Eff[] = [];
  /** pixel sprites over the fight (holiday level-ups) */
  private top: Eff[] = [];
  private scorches: Phaser.GameObjects.Image[] = [];
  private scorchI = 0;
  private bolts: Bolt[] = [];
  private gfx: Phaser.GameObjects.Graphics;
  embers: Phaser.GameObjects.Particles.ParticleEmitter;
  sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  gore: Phaser.GameObjects.Particles.ParticleEmitter;
  motes: Phaser.GameObjects.Particles.ParticleEmitter;
  frostE: Phaser.GameObjects.Particles.ParticleEmitter;
  smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  venomE: Phaser.GameObjects.Particles.ParticleEmitter;
  private trauma = 0;
  private deathBudget = 0;
  /** 0..1 – fewer particles when the frame rate drops */
  quality = 1;
  /** the equipped spell effect, or none */
  theme: SpellTheme | null = null;
  themeId: string | null = null;
  /** inside `themed()`: the player's spells are drawing */
  private themeOn = false;
  private plain!: Emitters;
  private themedE: Emitters | null = null;
  /** each spell emitter's texture and depth, for its themed copy */
  private cfg = {} as Record<keyof Emitters, [string, number]>;

  constructor(private scene: Phaser.Scene) {
    const mk = (blend: boolean, depth: number) => {
      const img = scene.add.image(0, 0, 'glow').setVisible(false).setDepth(depth);
      if (blend) img.setBlendMode(Phaser.BlendModes.ADD);
      return { img, on: false, t: 0, dur: 1, s0: 1, s1: 1, a0: 1, a1: 0, vx: 0, vy: 0 };
    };
    for (let i = 0; i < 260; i++) this.add.push(mk(true, DEPTH.FX));
    for (let i = 0; i < 80; i++) this.norm.push(mk(false, DEPTH.TELEGRAPH));
    for (let i = 0; i < 60; i++) this.top.push(mk(false, DEPTH.FX));
    for (let i = 0; i < 48; i++) this.scorches.push(scene.add.image(0, 0, 'scorch').setVisible(false).setDepth(DEPTH.SCORCH));
    this.gfx = scene.add.graphics().setDepth(DEPTH.FX + 1).setBlendMode(Phaser.BlendModes.ADD);

    this.embers = scene.add
      .particles(0, 0, 'px', {
        lifespan: { min: 300, max: 800 },
        speed: { min: 40, max: 200 },
        angle: { min: 0, max: 360 },
        scale: { start: 1.4, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffffff, 0xffe08a, 0xffa030, 0xff6020],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(DEPTH.FX);
    this.sparks = scene.add
      .particles(0, 0, 'spark', {
        lifespan: { min: 120, max: 320 },
        speed: { min: 60, max: 220 },
        angle: { min: 0, max: 360 },
        scale: { start: 0.9, end: 0 },
        tint: [0xffffff, 0xd0e4ff],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(DEPTH.FX);
    this.gore = scene.add
      .particles(0, 0, 'px', {
        lifespan: { min: 250, max: 520 },
        speed: { min: 20, max: 90 },
        angle: { min: 0, max: 360 },
        scale: { start: 1.1, end: 0.3 },
        alpha: { start: 0.9, end: 0 },
        tint: [0x6a0d12, 0x3a0a10, 0x2a2430, 0x4a4250],
        emitting: false,
      })
      .setDepth(DEPTH.ENEMY + 1);
    this.motes = scene.add
      .particles(0, 0, 'px', {
        lifespan: { min: 250, max: 500 },
        speed: { min: 5, max: 30 },
        angle: { min: 0, max: 360 },
        scale: { start: 1, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint: [0xd8f6ff, 0x6ac8ff],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(DEPTH.PROJ - 1);
    this.frostE = scene.add
      .particles(0, 0, 'shard', {
        lifespan: { min: 350, max: 750 },
        speed: { min: 50, max: 170 },
        angle: { min: 0, max: 360 },
        rotate: { min: 0, max: 360 },
        scale: { start: 1, end: 0.2 },
        alpha: { start: 1, end: 0 },
        tint: [0xffffff, 0xbfe8ff, 0x7ac8ff],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(DEPTH.FX);
    this.venomE = scene.add
      .particles(0, 0, 'px', {
        lifespan: { min: 400, max: 900 },
        speedX: { min: -12, max: 12 },
        speedY: { min: -40, max: -12 },
        scale: { start: 1.3, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint: [0x9aff5a, 0x5ad030, 0xd0ff90],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(DEPTH.FX - 1);
    this.smoke = scene.add
      .particles(0, 0, 'smoke', {
        lifespan: { min: 500, max: 1100 },
        speed: { min: 8, max: 45 },
        angle: { min: 0, max: 360 },
        scale: { start: 0.6, end: 1.6 },
        alpha: { start: 0.35, end: 0 },
        tint: [0x2a2228, 0x3a3034, 0x1a1418],
        emitting: false,
      })
      .setDepth(DEPTH.FX - 1);
    this.plain = { embers: this.embers, sparks: this.sparks, motes: this.motes, frostE: this.frostE, venomE: this.venomE };
    for (const k of Object.keys(this.plain) as (keyof Emitters)[]) {
      const e = this.plain[k];
      this.cfg[k] = [e.texture.key, e.depth];
    }
  }

  /** equip a spell effect (or none): themed copies of the spell emitters are made once */
  setTheme(id: string | null) {
    if (id === this.themeId) return;
    this.themeId = id;
    this.theme = id ? (SPELL_THEMES[id] ?? null) : null;
    if (this.themedE) for (const e of Object.values(this.themedE)) e.destroy();
    this.themedE = null;
    const t = this.theme;
    this.themedFrom.clear();
    this.retint();
    if (!t) return;
    const pal = (n: number[]) => themePal(t, n);
    const make = (k: keyof Emitters, extra: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) => {
      const [tex, depth] = this.cfg[k];
      return this.scene.add.particles(0, 0, tex, { emitting: false, blendMode: 'ADD', ...extra }).setDepth(depth);
    };
    this.themedE = {
      embers: make('embers', { lifespan: { min: 300, max: 800 }, speed: { min: 40, max: 200 }, angle: { min: 0, max: 360 }, scale: { start: 1.4, end: 0 }, alpha: { start: 1, end: 0 }, tint: pal([0xffffff, 0xffe08a, 0xffa030, 0xff6020]) }),
      sparks: make('sparks', { lifespan: { min: 120, max: 320 }, speed: { min: 60, max: 220 }, angle: { min: 0, max: 360 }, scale: { start: 0.9, end: 0 }, tint: pal([0xffffff, 0xd0e4ff]) }),
      motes: make('motes', { lifespan: { min: 250, max: 500 }, speed: { min: 5, max: 30 }, angle: { min: 0, max: 360 }, scale: { start: 1, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: pal([0xd8f6ff, 0x6ac8ff]) }),
      frostE: make('frostE', { lifespan: { min: 350, max: 750 }, speed: { min: 50, max: 170 }, angle: { min: 0, max: 360 }, rotate: { min: 0, max: 360 }, scale: { start: 1, end: 0.2 }, alpha: { start: 1, end: 0 }, tint: pal([0xffffff, 0xbfe8ff, 0x7ac8ff]) }),
      venomE: make('venomE', { lifespan: { min: 400, max: 900 }, speedX: { min: -12, max: 12 }, speedY: { min: -40, max: -12 }, scale: { start: 1.3, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: pal([0x9aff5a, 0x5ad030, 0xd0ff90]) }),
    };
  }

  /**
   * Run the player's spells: colors they draw with are turned to the spell effect's, and the sprites
   * they make on the way (at spell depths) are tinted to match.
   */
  themed<T>(fn: () => T): T {
    const t = this.theme;
    const list = this.scene.children.list;
    const n0 = list.length;
    if (t && this.themedE) {
      this.themeOn = true;
      Object.assign(this, this.themedE);
    }
    try {
      return fn();
    } finally {
      if (this.themeOn) {
        Object.assign(this, this.plain);
        this.themeOn = false;
      }
      for (let i = n0; i < list.length; i++) {
        const o = list[i] as Phaser.GameObjects.Image;
        if (!(o instanceof Phaser.GameObjects.Image) || !SPELL_DEPTH(o.depth) || this.spellObjs.has(o)) continue;
        // remember the spell's own color, so another spell effect (or none) can be put on later
        const base = o.isTinted ? (t ? (this.themedFrom.get(o.tintTopLeft) ?? o.tintTopLeft) : o.tintTopLeft) : null;
        this.spellObjs.set(o, base);
        if (t) o.setTint(base === null ? themeLight(t) : themeColor(base, t));
      }
    }
  }

  /** sprites the spells made, and their own tint (null: untinted) */
  private spellObjs = new Map<Phaser.GameObjects.Image, number | null>();
  /** themed color -> the color it came from (for sprites tinted inside the scope) */
  private themedFrom = new Map<number, number>();

  /** recolor every sprite the spells made to the current spell effect (or back to their own) */
  private retint() {
    const t = this.theme;
    for (const [o, base] of this.spellObjs) {
      if (!o.scene) {
        this.spellObjs.delete(o);
        continue;
      }
      if (t) o.setTint(base === null ? themeLight(t) : themeColor(base, t));
      else if (base === null) o.clearTint();
      else o.setTint(base);
    }
  }

  /** a spell's color, in the spell effect's hue while the spells are drawing */
  tint(c: number) {
    if (!this.themeOn || !this.theme) return c;
    const out = themeColor(c, this.theme);
    if (this.themedFrom.size < 4096) this.themedFrom.set(out, c);
    return out;
  }

  /** for an untinted sprite: the theme's light tint, or none */
  get lightTint() {
    return this.themeOn && this.theme ? themeLight(this.theme) : null;
  }

  private take(pool: Eff[]) {
    for (const e of pool) if (!e.on) return e;
    // all busy: recycle the oldest-looking one
    let best = pool[0];
    for (const e of pool) if (e.t / e.dur > best.t / best.dur) best = e;
    return best;
  }

  /** an additive glow that scales from s0 to s1 and fades out */
  flash(x: number, y: number, r0: number, r1: number, tint: number, dur: number, alpha = 1, tex = 'glow') {
    const e = this.take(this.add);
    const base = tex === 'ring' ? 58 : tex === 'disc' ? 62 : 30;
    e.on = true;
    e.t = 0;
    e.dur = dur;
    e.s0 = r0 / base;
    e.s1 = r1 / base;
    e.a0 = alpha;
    e.a1 = 0;
    e.vx = e.vy = 0;
    e.img.setTexture(tex).setPosition(x, y).setTint(this.tint(tint)).setScale(e.s0).setAlpha(alpha).setVisible(true).setRotation(0);
    return e;
  }

  /** a little pixel sprite flying (vx, vy px/s) over the fight, fading out: gifts, eggs, bats */
  sprite(x: number, y: number, tex: string, scale: number, tint: number, dur: number, vx: number, vy: number) {
    const e = this.take(this.top);
    e.on = true;
    e.t = 0;
    e.dur = dur;
    e.s0 = e.s1 = scale;
    e.a0 = 1;
    e.a1 = 0;
    e.vx = vx;
    e.vy = vy;
    e.img.setTexture(tex).setPosition(x, y).setTint(tint).setScale(scale).setAlpha(1).setVisible(true).setFlipX(vx < 0);
    return e;
  }

  ring(x: number, y: number, r0: number, r1: number, tint: number, dur: number, alpha = 1) {
    return this.flash(x, y, r0, r1, tint, dur, alpha, 'ring');
  }

  /** a non-additive decal under the fight (telegraphs) */
  decal(x: number, y: number, r: number, tint: number, dur: number, a0: number, a1: number, tex = 'disc') {
    const e = this.take(this.norm);
    e.on = true;
    e.t = 0;
    e.dur = dur;
    e.s0 = e.s1 = r / 62;
    e.a0 = a0;
    e.a1 = a1;
    e.vx = e.vy = 0;
    e.img.setTexture(tex).setPosition(x, y).setTint(this.tint(tint)).setScale(e.s0).setAlpha(a0).setVisible(true);
    return e;
  }

  scorch(x: number, y: number, r: number) {
    const s = this.scorches[this.scorchI++ % this.scorches.length];
    s.setPosition(x, y)
      .setScale((r / 30) * rand(0.85, 1.1))
      .setRotation(rand(0, 6.28))
      .setAlpha(0.8)
      .setVisible(true);
    s.setData('t', 0);
  }

  /** a jagged electric arc */
  bolt(x0: number, y0: number, x1: number, y1: number, color = 0xc8d8ff, w = 2, dur = 0.18) {
    const pts: number[] = [x0, y0];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const segs = Math.max(3, Math.round(len / 14));
    const nx = -dy / (len || 1);
    const ny = dx / (len || 1);
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = (Math.random() - 0.5) * Math.min(22, len * 0.18);
      pts.push(x0 + dx * t + nx * off, y0 + dy * t + ny * off);
    }
    pts.push(x1, y1);
    this.bolts.push({ pts, life: dur, dur, color: this.tint(color), w });
  }

  /** a composite explosion: core flash, shockwave, embers, smoke, scorch and shake */
  explosion(x: number, y: number, r: number, kind: BoomKind = 'fire', scorch = true) {
    const [c0, c1] = KIND_TINT[kind];
    const q = this.quality;
    this.flash(x, y, r * 0.4, r * 1.25, c0, 0.22, 1);
    this.flash(x, y, r * 0.6, r * 1.7, c1, 0.38, 0.7);
    this.ring(x, y, r * 0.3, r * 1.15, c0, 0.3, 0.9);
    const n = Math.round(Math.min(40, 6 + r * 0.35) * q);
    if (kind === 'frost') this.frostE.explode(n, x, y);
    else if (kind === 'fire' || kind === 'dark') {
      this.embers.explode(n, x, y);
      this.smoke.explode(Math.round(n / 4), x, y);
    } else this.sparks.explode(n, x, y);
    if (scorch && kind !== 'frost') this.scorch(x, y, r * 0.75);
    this.shake(Math.min(0.6, r / 220));
  }

  /** small burst where an enemy dies (budgeted) */
  death(x: number, y: number) {
    if (this.deathBudget <= 0) return;
    this.deathBudget--;
    this.gore.explode(Math.round(5 * this.quality) + 1, x, y);
  }

  hitSpark(x: number, y: number) {
    if (this.deathBudget <= 0) return;
    this.sparks.explode(2, x, y);
  }

  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private pruneT = 0;

  update(dt: number) {
    // forget spell sprites that are gone (some spells make and destroy one per cast)
    if ((this.pruneT += dt) > 5) {
      this.pruneT = 0;
      for (const o of this.spellObjs.keys()) if (!o.scene) this.spellObjs.delete(o);
    }
    // ~90 death bursts per second at full quality
    this.deathBudget = Math.min(30, this.deathBudget + dt * 90 * this.quality);
    for (const pool of [this.add, this.norm, this.top])
      for (const e of pool) {
        if (!e.on) continue;
        e.t += dt;
        const k = e.t / e.dur;
        if (k >= 1) {
          e.on = false;
          e.img.setVisible(false);
          continue;
        }
        const ease = 1 - (1 - k) * (1 - k);
        e.img.setScale(e.s0 + (e.s1 - e.s0) * ease);
        e.img.setAlpha(e.a0 + (e.a1 - e.a0) * k);
        if (e.vx || e.vy) e.img.setPosition(e.img.x + e.vx * dt, e.img.y + e.vy * dt);
      }
    for (const s of this.scorches) {
      if (!s.visible) continue;
      const t = (s.getData('t') as number) + dt;
      s.setData('t', t);
      if (t > 6) s.setVisible(false);
      else if (t > 4) s.setAlpha(0.8 * (1 - (t - 4) / 2));
    }
    const g = this.gfx;
    g.clear();
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      const a = b.life / b.dur;
      g.lineStyle(b.w * 3, b.color, 0.25 * a);
      g.strokePoints(this.toPts(b.pts), false);
      g.lineStyle(b.w, 0xffffff, a);
      g.strokePoints(this.toPts(b.pts), false);
    }
    // trauma shake: squared falloff feels punchy without being nauseating
    const cam = this.scene.cameras.main;
    if (this.trauma > 0.02) {
      const s = this.trauma * this.trauma * 7;
      cam.setFollowOffset(rand(-s, s), rand(-s, s));
    } else cam.setFollowOffset(0, 0);
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
  }

  private tmp: Phaser.Math.Vector2[] = [];
  private toPts(p: number[]) {
    const n = p.length / 2;
    while (this.tmp.length < n) this.tmp.push(new Phaser.Math.Vector2());
    const out = this.tmp.slice(0, n);
    for (let i = 0; i < n; i++) out[i].set(p[i * 2], p[i * 2 + 1]);
    return out;
  }
}
