import Phaser from 'phaser';
import { CELL, DEPTH } from '../constants';
import type { GameScene } from '../scenes/GameScene';
import { sfx } from '../systems/Sfx';
import type { Tunnel } from './Tunnel';

/**
 * Crates, barrels and sacks left lying along the Ashen Deep's tunnels. Walk into one, or catch it in
 * a blast or a spell's area, and it breaks. Most hold nothing, or a little gold or experience; the
 * marked ones always pay: a TNT crate a powder keg, a crate of torches a torch, and a lantern crate
 * oil for the cart's lamp (more light for the rest of the expedition).
 */
export type CrateKind = 'crate' | 'barrel' | 'sack' | 'tnt' | 'torch' | 'lamp';

/** the cart's light, per lantern crate broken on this expedition */
export const LAMP_BONUS = 0.08;

interface Crate {
  kind: CrateKind;
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
  /** the lantern crate's glow, which shows through the dark */
  glow: Phaser.GameObjects.Image | null;
}

/** what a Deep node does when a crate pays out */
export interface CrateHost {
  readonly g: GameScene;
  readonly tunnel: Tunnel;
  readonly depth: number;
  /** a lantern crate was broken: more light for the rest of the expedition */
  addLamp(): void;
}

const SCALE = 1;
/** how close the hero has to come to break one by walking into it (px) */
const TOUCH = 13;

// prettier-ignore
const SPRITES: Record<CrateKind, string[]> = {
  crate: [
    'oooooooooooooooooo',
    'onBBBBBBBBBBBBBBno',
    'oBbbbwbbbwbbbwbbBo',
    'oBbbbwbbbwbbbwbBBo',
    'oBbbbwbbbwbbbwBwBo',
    'oBbbbwbbbwbbbBwbBo',
    'oBbbbwbbbwbBBwbbBo',
    'oBbbbwbbbwBwwwbbBo',
    'oBbbbwbbbBwbbwbbBo',
    'oBbbbwbbBwbbbwbbBo',
    'oBbbbwbBwwbbbwbbBo',
    'oBbbbBBwbwbbbwbbBo',
    'oBbbBwwbbwbbbwbbBo',
    'oBbBwwbbbwbbbwbbBo',
    'oBBwbwbbbwbbbwbbBo',
    'oBbbbwbbbwbbbwbbBo',
    'onBBBBBBBBBBBBBBno',
    'oooooooooooooooooo',
  ],
  barrel: [
    '...oooooooo...',
    '..oHHHHHHHHo..',
    '.oLLLLLLLLLLo.',
    '.oBLBBBBBBLBo.',
    '.owwBBBBBBwwo.',
    '.oBBwbbwbbwDo.',
    'owBBwbbwbbwDDo',
    'oIIIIbbwbiiiio',
    'okkkkIIIIkkkko',
    'owBbwkkkkbwDDo',
    'owBbwbbwbbwDDo',
    'owBbwbbwbbwDDo',
    'owBbwbbwbbwDDo',
    'owBBwbbwbbwDDo',
    'oIIIIbbwbiiiio',
    '.okkkIIIIkkko.',
    '.oBBwkkkkbwDo.',
    '..oBwbbwbbwo..',
    '...oooooooo...',
  ],
  sack: [
    '......oooo......',
    '..oooosShSoooo..',
    '.oShhSoSSSoShhso',
    '.oSssSsSssssSsso',
    '.osssoooooosssdo',
    '..ooooccccccooo.',
    '.....orccccro...',
    '....oossssssoo..',
    '...osSSSsssssso.',
    '..osSShhSSsssso.',
    '.osSShhhSSssssdo',
    '.osSShhhSSssssdo',
    '.osSSShSSSsssddo',
    '.ossSSSSSsssssdo',
    '.osssssssssdddo.',
    'oosssssssssddoo.',
    '.oooooooooooooo.',
  ],
  tnt: [
    '.............kF...',
    '............k.....',
    'oooooooooooooooooo',
    'onqqqqqqqqqqqqqqno',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'okkYYkkYYkkYYkkYYo',
    'okYYkkYYkkYYkkYYko',
    'oYYkkYYkkYYkkYYkko',
    'oYkkYYkkYYkkYYkkYo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'oqRRRwRRRwRRRwRRqo',
    'onqqqqqqqqqqqqqqno',
    'oooooooooooooooooo',
  ],
  torch: [
    '...oo........oo...',
    '..oppo..oo..oppo..',
    '..orro.oppo.orro..',
    '..oBbo.orro.oBbo..',
    '..oBbo.oBbo.oBbo..',
    'oooooooooooooooooo',
    'onBBBBBBBBBBBBBBno',
    'oBbbbwbbbwbbbwbbBo',
    'oBbbbwbbbwbbbwbBBo',
    'oBbbbwbbbwbbbwBwBo',
    'oBbbbwbbbwbbbBwbBo',
    'oBbbbwbbbwbBBwbbBo',
    'oBbbbwbbbwBwwwbbBo',
    'oBbbbwbbbBwbbwbbBo',
    'oBbbbwbbBwbbbwbbBo',
    'oBbbbwbBwwbbbwbbBo',
    'oBbbbBBwbwbbbwbbBo',
    'oBbbBwwbbwbbbwbbBo',
    'oBbBwwbbbwbbbwbbBo',
    'oBBwbwbbbwbbbwbbBo',
    'oBbbbwbbbwbbbwbbBo',
    'onBBBBBBBBBBBBBBno',
    'oooooooooooooooooo',
  ],
  lamp: [
    '.......oooo.......',
    '........yy........',
    '......yggggy......',
    '......ygGGgy......',
    '......ygGggy......',
    '......yggggy......',
    '......YYYYYY......',
    'oooooooooooooooooo',
    'onBBBBBBBBBBBBBBno',
    'oBbbbwbbbwbbbwbbBo',
    'oBbbbwbbbwbbbwbBBo',
    'oBbbbwbbbwbbbwBwBo',
    'oBbbbwbbbwbbbBwbBo',
    'oBbbbwbbbwbBBwbbBo',
    'oBbbbwbbbwBwwwbbBo',
    'oBbbbwbbbBwbbwbbBo',
    'oBbbbwbbBwbbbwbbBo',
    'oBbbbwbBwwbbbwbbBo',
    'oBbbbBBwbwbbbwbbBo',
    'oBbbBwwbbwbbbwbbBo',
    'oBbBwwbbbwbbbwbbBo',
    'oBBwbwbbbwbbbwbbBo',
    'oBbbbwbbbwbbbwbbBo',
    'onBBBBBBBBBBBBBBno',
    'oooooooooooooooooo',
  ],
};

// prettier-ignore
const PAL: Record<string, string> = {
  o: '#120c10', w: '#4a2a14', b: '#a0602a', B: '#c88440', n: '#8a8f99', i: '#7a808a', I: '#b8bec8', k: '#3a3c44', s: '#9a8858', h: '#e0cf98', S: '#c4ae74', c: '#4a3a24', d: '#5a4a34', r: '#c8a860', R: '#a02418', q: '#d84a2a', x: '#f2ecd8', L: '#d8944c', H: '#e8aa62', D: '#7a4420', t: '#6a4424', T: '#4a2e18', p: '#2a1a10', F: '#ffd070', f: '#ff8a30', y: '#c89430', Y: '#f0c860', g: '#ffe0a0', G: '#fff6d0',
};

export class Crates {
  private list: Crate[] = [];
  private splinters: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(private host: CrateHost) {
    const g = host.g;
    Crates.textures(g);
    this.splinters = g.add
      .particles(0, 0, 'px', {
        speed: { min: 50, max: 130 },
        angle: { min: 200, max: 340 },
        gravityY: 260,
        lifespan: { min: 350, max: 600 },
        scale: { start: 1.6, end: 0.6 },
        tint: [0xa0602a, 0xc88440, 0x4a2a14, 0x7a808a],
        emitting: false,
      })
      .setDepth(DEPTH.FX);
    this.place();
  }

  private static textures(g: GameScene) {
    for (const [kind, rows] of Object.entries(SPRITES)) {
      const key = `deep-${kind}`;
      if (g.textures.exists(key)) continue;
      const tex = g.textures.createCanvas(key, rows[0].length, rows.length)!;
      rows.forEach((row, y) =>
        [...row].forEach((ch, x) => {
          if (ch === '.') return;
          tex.context.fillStyle = PAL[ch];
          tex.context.fillRect(x, y, 1, 1);
        }),
      );
      tex.refresh();
    }
  }

  /** which crate: mostly plain ones, now and then a marked one */
  private static pick(): CrateKind {
    const r = Math.random();
    if (r < 0.1) return 'tnt';
    if (r < 0.22) return 'torch';
    if (r < 0.28) return 'lamp';
    return r < 0.52 ? 'crate' : r < 0.76 ? 'barrel' : 'sack';
  }

  /** a few along the walls of the tunnel, out of the cart's way, and one or two in some of the pockets */
  private place() {
    const t = this.host.tunnel;
    const want = Math.min(18, 11 + Math.floor(this.host.depth / 2));
    const spots: [number, number][] = [];
    const roomy = (x: number, y: number) => t.isOpenAt(x, y) && t.isOpenAt(x - CELL, y) && t.isOpenAt(x + CELL, y) && t.isOpenAt(x, y + CELL);
    const apart = (x: number, y: number) => spots.every(([ox, oy]) => Math.hypot(ox - x, oy - y) > 56);
    for (let tries = 0; spots.length < want && tries < want * 12; tries++) {
      const s = t.length * (0.06 + Math.random() * 0.9);
      const p = t.pointAt(s);
      const side = Math.random() < 0.5 ? -1 : 1;
      const off = t.halfWidthAt(s) * (0.5 + Math.random() * 0.32);
      const x = p.x - p.ty * off * side;
      const y = p.y + p.tx * off * side;
      if (roomy(x, y) && apart(x, y)) spots.push([x, y]);
    }
    for (const pk of t.pockets) {
      if (Math.random() < 0.45) continue;
      for (let k = 0; k < 2; k++) {
        const a = Math.random() * Math.PI * 2;
        const x = pk.x + Math.cos(a) * pk.r * 0.55;
        const y = pk.y + Math.sin(a) * pk.r * 0.55;
        if (roomy(x, y) && apart(x, y)) spots.push([x, y]);
      }
    }
    for (const [x, y] of spots) this.add(Crates.pick(), x, y);
  }

  private add(kind: CrateKind, x: number, y: number) {
    const g = this.host.g;
    const img = g.add
      .image(x, y, `deep-${kind}`)
      .setOrigin(0.5, 0.85)
      .setScale(SCALE)
      .setFlipX(Math.random() < 0.5 && kind !== 'tnt')
      .setDepth(DEPTH.PROPS + 2);
    // the lantern's glass glows over the dark, so you can find it
    const glow = kind === 'lamp' ? g.add.image(x, y - 18, 'glow').setTint(0xffd890).setBlendMode(Phaser.BlendModes.ADD).setScale(0.24).setDepth(DEPTH.PLAYER + 6) : null;
    this.list.push({ kind, x, y, img, glow });
  }

  update() {
    const p = this.host.g.player;
    if (p.dead) return;
    const pulse = 0.55 + 0.15 * Math.sin(performance.now() / 260);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      c.glow?.setAlpha(pulse);
      if (Math.abs(p.x - c.x) < TOUCH && Math.abs(p.y - (c.y - 7)) < TOUCH) this.smash(i);
    }
  }

  /** a blast or a spell's area went off here */
  hit(x: number, y: number, r: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if ((c.x - x) ** 2 + (c.y - 7 - y) ** 2 < (r + 9) ** 2) this.smash(i);
    }
  }

  private smash(i: number) {
    const c = this.list[i];
    this.list.splice(i, 1);
    const host = this.host;
    const g = host.g;
    this.splinters.explode(c.kind === 'sack' ? 8 : 14, c.x, c.y - 8);
    g.fx.shake(0.12);
    sfx.crate();
    c.img.destroy();
    c.glow?.destroy();
    const pk = g.pickups;
    if (c.kind === 'tnt') pk.drop('powder', c.x, c.y);
    else if (c.kind === 'torch') pk.drop('torch', c.x, c.y);
    else if (c.kind === 'lamp') host.addLamp();
    else {
      // plain: half are empty, the rest hold a little gold or experience
      const r = Math.random();
      if (r < 0.32) {
        const n = 2 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) g.gems.coin(c.x + (Math.random() - 0.5) * 18, c.y + (Math.random() - 0.5) * 12, 2 + host.depth);
      } else if (r < 0.5) {
        for (let k = 0; k < 3; k++) g.gems.add(c.x + (Math.random() - 0.5) * 18, c.y + (Math.random() - 0.5) * 12, 3 + host.depth * 2);
      }
    }
  }

  destroy() {
    for (const c of this.list) {
      c.img.destroy();
      c.glow?.destroy();
    }
    this.list = [];
    this.splinters.destroy();
  }
}
