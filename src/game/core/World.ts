import Phaser from 'phaser';
import { CELL, CHUNK, CHUNK_PX, DEPTH } from '../constants';
import { hash2, mulberry32 } from '../rng';
import { B, BiomeMap, BIOMES, TILE } from './Biomes';
import type { Tunnel } from '../deep/Tunnel';
import { mineBiome } from '../deep/defs';
import { EDGES, FILL, FILLS, RIMS, SHADE } from '../gfx/biomeArt';

/**
 * The endless world. It is cut into 32×32-cell chunks that are generated on demand from a seed.
 * Every chunk knows the biome of its ground-lattice vertices (see Biomes.ts); its ground is baked
 * once, when it comes near the camera, from the biomes' fills and 9-slice edges, and its props come
 * from the biome they stand in: tombstones and crypts in the graveyard, trees on the plain, cacti in
 * the wastes, dead trees in the mire, ice in the frozen reach, obsidian in the ember fields.
 * Solid props mark cells in the chunk's `blocked` grid, which the flow field and all movement read.
 */
interface PropSpec {
  tex: string;
  /** global cell of the prop's top-left */
  gx: number;
  gy: number;
  scale: number;
  solid: boolean;
  glow?: number;
  tint?: number;
}
interface GroundSlot {
  tex: Phaser.Textures.CanvasTexture;
  img: Phaser.GameObjects.Image;
}
interface Chunk {
  cx: number;
  cy: number;
  blocked: Uint8Array;
  props: PropSpec[];
  /** biome per ground-lattice vertex, VN×VN (the last row/column is shared with the next chunk) */
  verts: Uint8Array;
  objs: Phaser.GameObjects.GameObject[] | null;
  glows: { img: Phaser.GameObjects.Image; base: number; ph: number }[];
  ground: GroundSlot | null;
  queued: boolean;
}

/** what a biome's generator can do inside a chunk */
interface Gen {
  /** a solid prop covering s×s cells at local cell (lx, ly) */
  place: (tex: string, lx: number, ly: number, s?: number, tint?: number, glow?: number) => boolean;
  decor: (tex: string, lx: number, ly: number, glow?: number, tint?: number) => void;
  rnd: () => number;
  R: (n: number) => number;
}

const key = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);
/** ground tiles per chunk side */
const TN = CHUNK_PX / TILE;
const VN = TN + 1;

/** a ruined city's walls: dark green stone (per-channel multipliers, as MineBiome.rock) */
const CITY_ROCK: [number, number, number] = [0.58, 0.95, 0.7];
/** and what lies about its streets: urns, green crystals, braziers of green fire, the odd skull */
const CITY_DECOR: [string, number, number?, number?][] = [
  ['b:urn', 0.006, undefined, 0xa8b8a8],
  ['b:crystal', 0.0035, 0x40ff90, 0x80ffc0],
  ['b:brazier', 0.0018, 0x50ff90, 0x90c8a0],
  ['prop:skull', 0.0025, undefined, 0x9ab0a0],
  ['b:pebbles', 0.012, undefined, 0x7a9a88],
];
const CANDLE = 0xffb050;
const TORCH = 0xff9a40;
const MUSH = 0x60ffc0;
const LAVA = 0xff6a20;
const FROZEN = 0xa8c8ff;
const CHARRED = 0x806060;

// ------------------------------------------------------------------ biome features (one per roll)

const FEATURES: Record<string, (g: Gen, lx: number, ly: number) => void> = {
  grave: ({ place, decor, rnd, R }, lx, ly) => {
    const kind = rnd();
    if (kind < 0.28) {
      // a ruined wall: a row of pillars with a gap
      const horiz = rnd() < 0.5;
      const len = 3 + R(7);
      const gap = len > 4 ? 1 + R(len - 2) : -1;
      for (let i = 0; i < len; i++) if (i !== gap) place('prop:pillar', lx + (horiz ? i * 2 : 0), ly + (horiz ? 0 : i * 2));
    } else if (kind < 0.46) {
      // an open crypt: a pillar enclosure open on one side, a coffin and candles inside
      const w = 4 + R(3);
      const h = 4 + R(2);
      const open = R(4);
      for (let i = 0; i < w; i++) {
        if (open !== 0 || i === 0 || i === w - 1) place('prop:pillar', lx + i * 2, ly);
        if (open !== 1 || i === 0 || i === w - 1) place('prop:pillar', lx + i * 2, ly + (h - 1) * 2);
      }
      for (let j = 1; j < h - 1; j++) {
        if (open !== 2) place('prop:pillar', lx, ly + j * 2);
        if (open !== 3) place('prop:pillar', lx + (w - 1) * 2, ly + j * 2);
      }
      place('prop:coffin', lx + w - 1, ly + h - 1);
      decor('prop:candle', lx + 3, ly + 3, CANDLE);
      decor('prop:candle', lx + w * 2 - 4, ly + h * 2 - 4, CANDLE);
    } else if (kind < 0.74) {
      // rows of graves
      const cols = 2 + R(3);
      const rows = 2 + R(2);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) if (rnd() < 0.85) place(rnd() < 0.3 ? 'prop:tombstone_cracked' : 'prop:tombstone', lx + c * 4, ly + r * 4);
    } else if (kind < 0.86) {
      place('prop:gargoyle', lx, ly);
      decor('prop:torch', lx - 1, ly + 1, TORCH);
      decor('prop:torch', lx + 2, ly + 1, TORCH);
    } else {
      // supply heap
      const n = 2 + R(3);
      for (let i = 0; i < n; i++) place(rnd() < 0.5 ? 'prop:barrel' : 'prop:crate', lx + (i % 2) * 2, ly + Math.floor(i / 2) * 2);
    }
  },

  // the plain stays open: many rolls place nothing
  plain: ({ place, decor, rnd, R }, lx, ly) => {
    const kind = rnd();
    if (kind < 0.35) return;
    if (kind < 0.58) {
      // a lone tree with a bush or two at its feet
      place('b:tree', lx, ly);
      if (rnd() < 0.6) place('b:bush', lx + 2, ly + 1);
      if (rnd() < 0.3) place('b:bush', lx - 2, ly + 1);
      decor('b:flowers', lx + 1, ly + 3);
    } else if (kind < 0.8) {
      // a copse
      const n = 3 + R(4);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const d = 1 + rnd() * 5;
        place(rnd() < 0.65 ? 'b:tree' : 'b:bush', lx + Math.round(Math.cos(a) * d), ly + Math.round(Math.sin(a) * d));
      }
      for (let i = 0; i < 3; i++) decor('b:tallgrass', lx + R(9) - 4, ly + R(9) - 4);
    } else if (kind < 0.93) {
      // a scatter of boulders
      const n = 2 + R(2);
      for (let i = 0; i < n; i++) place('b:rock', lx + i * 2 + R(2), ly + R(3));
      decor('b:pebbles', lx + 1, ly + 3);
    } else {
      // a felled tree: a stump in a ring of flowers
      place('b:stump', lx, ly);
      for (let i = 0; i < 4; i++) decor('b:flowers', lx + R(5) - 2, ly + R(5) - 1);
    }
  },

  wastes: ({ place, decor, rnd, R }, lx, ly) => {
    const kind = rnd();
    if (kind < 0.36) {
      // a stand of cacti
      const n = 2 + R(4);
      for (let i = 0; i < n; i++) place('b:cactus', lx + R(9), ly + R(7));
      decor('b:scrub', lx + 4, ly + 4);
    } else if (kind < 0.6) {
      // a sandstone outcrop
      const n = 3 + R(4);
      const horiz = rnd() < 0.5;
      for (let i = 0; i < n; i++) place('b:sandrock', lx + (horiz ? i * 2 : R(2)), ly + (horiz ? R(2) : i * 2));
    } else if (kind < 0.78) {
      // the bones of something huge
      place('b:ribs', lx, ly);
      place('b:ribs', lx + 2, ly);
      decor('prop:skull', lx + 5, ly + 1);
      for (let i = 0; i < 3; i++) decor('prop:bone', lx + R(7) - 1, ly + 2 + R(3));
    } else if (kind < 0.92) {
      // an abandoned camp: urns and a crate
      const n = 2 + R(3);
      for (let i = 0; i < n; i++) place('b:urn', lx + (i % 3) * 2, ly + Math.floor(i / 3) * 2);
      if (rnd() < 0.5) place('prop:crate', lx + 6, ly);
    } else {
      // a ring of standing stones around an old skull
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        place('b:sandrock', lx + 3 + Math.round(Math.cos(a) * 4), ly + 3 + Math.round(Math.sin(a) * 4));
      }
      decor('prop:skull', lx + 4, ly + 4);
    }
  },

  mire: ({ place, decor, rnd, R }, lx, ly) => {
    const kind = rnd();
    if (kind < 0.4) {
      // a drowned grove
      const n = 2 + R(4);
      for (let i = 0; i < n; i++) place('b:deadtree', lx + R(10), ly + R(8));
      for (let i = 0; i < 3; i++) decor('b:reeds', lx + R(10), ly + R(8));
    } else if (kind < 0.62) {
      // a ring of glowing mushrooms around a mossy stone
      place('b:mossrock', lx + 2, ly + 2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        decor('prop:glow_mushroom', lx + 3 + Math.round(Math.cos(a) * 3), ly + 3 + Math.round(Math.sin(a) * 3), MUSH);
      }
    } else if (kind < 0.8) {
      // a sunken coffin with a lantern left by someone
      place('prop:coffin', lx, ly, 2, 0x9aa890);
      decor('prop:lantern', lx + 3, ly + 1, 0xffc070);
      decor('b:reeds', lx - 1, ly + 2);
    } else {
      const n = 2 + R(3);
      for (let i = 0; i < n; i++) place('b:mossrock', lx + i * 2, ly + R(3));
    }
  },

  frost: ({ place, decor, rnd, R }, lx, ly) => {
    const kind = rnd();
    if (kind < 0.34) {
      // a crystal field
      const n = 2 + R(4);
      for (let i = 0; i < n; i++) place('b:crystal', lx + R(9), ly + R(7));
      for (let i = 0; i < 3; i++) decor('b:iceshard', lx + R(10), ly + R(8));
    } else if (kind < 0.68) {
      // a pine wood
      const n = 3 + R(5);
      for (let i = 0; i < n; i++) place('b:pine', lx + R(12), ly + R(9));
      decor('b:snowtuft', lx + 5, ly + 5);
    } else if (kind < 0.84) {
      const n = 2 + R(3);
      for (let i = 0; i < n; i++) place('b:snowrock', lx + i * 2 + R(2), ly + R(3));
    } else {
      // a frozen shrine: an iced-over gargoyle between crystals
      place('prop:gargoyle', lx + 2, ly, 2, FROZEN);
      place('b:crystal', lx, ly);
      place('b:crystal', lx + 4, ly);
      decor('b:iceshard', lx + 3, ly + 3);
    }
  },

  embers: ({ place, decor, rnd, R }, lx, ly) => {
    const kind = rnd();
    if (kind < 0.38) {
      // obsidian spires
      const n = 2 + R(4);
      for (let i = 0; i < n; i++) place('b:obsidian', lx + R(9), ly + R(7));
      decor('b:vent', lx + 4, ly + 4, LAVA);
    } else if (kind < 0.58) {
      // a pair of braziers on a burned road
      place('b:brazier', lx, ly, 2, undefined, 0xff8a30);
      place('b:brazier', lx + 6, ly, 2, undefined, 0xff8a30);
      decor('b:ashpile', lx + 3, ly + 1);
    } else if (kind < 0.8) {
      const n = 2 + R(3);
      for (let i = 0; i < n; i++) place('b:basalt', lx + i * 2 + R(2), ly + R(3));
    } else {
      // a ridge of basalt and obsidian
      const len = 3 + R(4);
      for (let i = 0; i < len; i++) if (rnd() < 0.85) place(rnd() < 0.4 ? 'b:obsidian' : 'b:basalt', lx + i * 2, ly + R(2));
      decor('prop:torch', lx + 1, ly + 3, TORCH);
    }
  },
};

/** small walk-over decorations, picked by a roll in [0, 1) */
const DECOR: Record<string, (g: Gen, lx: number, ly: number, t: number) => void> = {
  grave: ({ decor }, lx, ly, t) => {
    if (t < 0.3) decor('prop:bone', lx, ly);
    else if (t < 0.5) decor('prop:skull', lx, ly);
    else if (t < 0.68) decor('prop:glow_mushroom', lx, ly, MUSH);
    else if (t < 0.85) decor('prop:candle', lx, ly, CANDLE);
    else if (t < 0.93) decor('prop:torch', lx, ly, TORCH);
    else decor('prop:tombstone_cracked', lx, ly);
  },
  plain: ({ decor }, lx, ly, t) => {
    if (t < 0.4) decor('b:tallgrass', lx, ly);
    else if (t < 0.78) decor('b:flowers', lx, ly);
    else decor('b:pebbles', lx, ly);
  },
  wastes: ({ decor }, lx, ly, t) => {
    if (t < 0.45) decor('b:scrub', lx, ly);
    else if (t < 0.7) decor('prop:bone', lx, ly);
    else if (t < 0.82) decor('prop:skull', lx, ly);
    else decor('b:pebbles', lx, ly, undefined, 0xd8b890);
  },
  mire: ({ decor }, lx, ly, t) => {
    if (t < 0.45) decor('b:reeds', lx, ly);
    else if (t < 0.72) decor('prop:glow_mushroom', lx, ly, MUSH);
    else if (t < 0.85) decor('prop:bone', lx, ly, undefined, 0x9aa890);
    else if (t < 0.92) decor('prop:lantern', lx, ly, 0xffc070);
    else decor('b:pebbles', lx, ly);
  },
  frost: ({ decor }, lx, ly, t) => {
    if (t < 0.45) decor('b:snowtuft', lx, ly);
    else if (t < 0.75) decor('b:iceshard', lx, ly);
    else if (t < 0.88) decor('prop:skull', lx, ly, undefined, FROZEN);
    else decor('prop:bone', lx, ly, undefined, FROZEN);
  },
  embers: ({ decor }, lx, ly, t) => {
    if (t < 0.4) decor('b:ashpile', lx, ly);
    else if (t < 0.65) decor('b:vent', lx, ly, LAVA);
    else if (t < 0.82) decor('prop:skull', lx, ly, undefined, CHARRED);
    else if (t < 0.92) decor('prop:torch', lx, ly, TORCH);
    else decor('prop:bone', lx, ly, undefined, CHARRED);
  },
};

export class World {
  private chunks = new Map<number, Chunk>();
  private shown = new Set<Chunk>();
  private time = 0;
  readonly map: BiomeMap;

  // ground baking: one shared pixel buffer, pooled chunk textures, and a queue so a row of chunks
  // coming into view is baked over a few frames instead of in one hitch
  private pix = new ImageData(CHUNK_PX, CHUNK_PX);
  private pix32 = new Uint32Array(this.pix.data.buffer);
  private free: GroundSlot[] = [];
  private slots: GroundSlot[] = [];
  private queue: Chunk[] = [];
  private static texN = 0;

  constructor(
    private scene: Phaser.Scene,
    private seed: number,
    private spawnX: number,
    private spawnY: number,
    /** the Ashen Deep: the world is solid rock except this tunnel */
    readonly tunnel: Tunnel | null = null,
  ) {
    this.map = new BiomeMap(seed, spawnX, spawnY);
  }

  chunk(cx: number, cy: number): Chunk {
    const k = key(cx, cy);
    let c = this.chunks.get(k);
    if (!c) {
      c = this.generate(cx, cy);
      this.chunks.set(k, c);
    }
    return c;
  }

  isBlockedCell(gx: number, gy: number) {
    const cx = Math.floor(gx / CHUNK);
    const cy = Math.floor(gy / CHUNK);
    const c = this.chunk(cx, cy);
    return c.blocked[(gy - cy * CHUNK) * CHUNK + (gx - cx * CHUNK)] === 1;
  }

  isBlockedAt(x: number, y: number) {
    return this.isBlockedCell(Math.floor(x / CELL), Math.floor(y / CELL));
  }

  /** biome index at world px (the nearest ground vertex) */
  biomeAt(x: number, y: number) {
    const cx = Math.floor(x / CHUNK_PX);
    const cy = Math.floor(y / CHUNK_PX);
    const c = this.chunk(cx, cy);
    const i = Math.round((x - cx * CHUNK_PX) / TILE);
    const j = Math.round((y - cy * CHUNK_PX) / TILE);
    return c.verts[j * VN + i];
  }

  /** Copy the blocked flags of the n×n cell window at global cell (gx0, gy0) into `out` (row-major). */
  fillBlocked(gx0: number, gy0: number, n: number, out: Uint8Array) {
    const cx0 = Math.floor(gx0 / CHUNK);
    const cy0 = Math.floor(gy0 / CHUNK);
    const cx1 = Math.floor((gx0 + n - 1) / CHUNK);
    const cy1 = Math.floor((gy0 + n - 1) / CHUNK);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.chunk(cx, cy);
        const bx = cx * CHUNK;
        const by = cy * CHUNK;
        const x0 = Math.max(gx0, bx);
        const x1 = Math.min(gx0 + n, bx + CHUNK);
        const y0 = Math.max(gy0, by);
        const y1 = Math.min(gy0 + n, by + CHUNK);
        for (let gy = y0; gy < y1; gy++) {
          const src = (gy - by) * CHUNK - bx;
          const dst = (gy - gy0) * n - gx0;
          for (let gx = x0; gx < x1; gx++) out[dst + gx] = c.blocked[src + gx];
        }
      }
  }

  private generate(cx: number, cy: number): Chunk {
    const rnd = mulberry32(hash2(cx, cy, this.seed));
    const blocked = new Uint8Array(CHUNK * CHUNK);
    const props: PropSpec[] = [];
    const ox = cx * CHUNK;
    const oy = cy * CHUNK;
    const sgx = this.spawnX / CELL;
    const sgy = this.spawnY / CELL;
    const R = (n: number) => Math.floor(rnd() * n);

    const verts = new Uint8Array(VN * VN);
    if (this.tunnel) {
      verts.fill(B[mineBiome(this.tunnel.biome).ground]);
      return this.generateTunnel(cx, cy, verts, rnd);
    }
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) verts[j * VN + i] = this.map.atVertex(cx * TN + i, cy * TN + j);
    const cellsPerTile = TILE / CELL;
    const biomeOf = (lx: number, ly: number) => {
      const i = Math.max(0, Math.min(TN, Math.round(lx / cellsPerTile)));
      const j = Math.max(0, Math.min(TN, Math.round(ly / cellsPerTile)));
      return BIOMES[verts[j * VN + i]].id;
    };

    const g: Gen = {
      rnd,
      R,
      place: (tex, lx, ly, s = 2, tint, glow) => {
        if (lx < 0 || ly < 0 || lx + s > CHUNK || ly + s > CHUNK) return false;
        // keep a clearing around the spawn point
        if (Math.hypot(ox + lx + s / 2 - sgx, oy + ly + s / 2 - sgy) < 11) return false;
        for (let y = ly; y < ly + s; y++) for (let x = lx; x < lx + s; x++) if (blocked[y * CHUNK + x]) return false;
        for (let y = ly; y < ly + s; y++) for (let x = lx; x < lx + s; x++) blocked[y * CHUNK + x] = 1;
        props.push({ tex, gx: ox + lx, gy: oy + ly, scale: s, solid: true, tint, glow });
        return true;
      },
      decor: (tex, lx, ly, glow, tint) => {
        if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK || blocked[ly * CHUNK + lx]) return;
        props.push({ tex, gx: ox + lx, gy: oy + ly, scale: 1, solid: false, glow, tint });
      },
    };

    const features = 1 + R(4);
    for (let f = 0; f < features; f++) {
      const lx = 2 + R(CHUNK - 10);
      const ly = 2 + R(CHUNK - 10);
      FEATURES[biomeOf(lx + 3, ly + 3)](g, lx, ly);
    }
    const nd = 10 + R(16);
    for (let i = 0; i < nd; i++) {
      const t = rnd();
      const lx = R(CHUNK);
      const ly = R(CHUNK);
      DECOR[biomeOf(lx, ly)](g, lx, ly, t);
    }
    return { cx, cy, blocked, props, verts, objs: null, glows: [], ground: null, queued: false };
  }

  /**
   * A chunk of the Ashen Deep: rock wherever the tunnel isn't, boulders along its walls, the biome's
   * decor on its floor, and glowing cracks where a powder keg would open the way to a hidden cache.
   */
  private generateTunnel(cx: number, cy: number, verts: Uint8Array, rnd: () => number): Chunk {
    const t = this.tunnel!;
    const mb = mineBiome(t.biome);
    const decor = t.city ? CITY_DECOR : mb.decor;
    const boulders = t.city ? ['b:basalt', 'b:rock'] : mb.boulders;
    const blocked = new Uint8Array(CHUNK * CHUNK);
    const props: PropSpec[] = [];
    const ox = cx * CHUNK;
    const oy = cy * CHUNK;
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) blocked[ly * CHUNK + lx] = t.isOpen(ox + lx, oy + ly) ? 0 : 1;
    for (let ly = 0; ly < CHUNK; ly++)
      for (let lx = 0; lx < CHUNK; lx++) {
        const gx = ox + lx;
        const gy = oy + ly;
        if (t.isCrack(gx, gy)) {
          props.push({ tex: 'deep-crack', gx, gy, scale: 1, solid: true, glow: 0xff7a30 });
          continue;
        }
        if (blocked[ly * CHUNK + lx]) {
          // now and then a boulder fallen against the cliff face
          if (lx < CHUNK - 1 && ly < CHUNK - 1 && rnd() < 0.08 && t.isOpen(gx, gy + 2) && !t.isOpen(gx + 1, gy) && !t.isOpen(gx, gy + 1) && !t.isOpen(gx + 1, gy + 1))
            props.push({ tex: boulders[Math.floor(rnd() * boulders.length)], gx, gy, scale: 2, solid: true, tint: t.city ? 0x7a9a88 : 0x9a90a0 });
          continue;
        }
        let r = rnd();
        for (const [tex, p, glow, tint] of decor) {
          if (r < p) {
            props.push({ tex, gx, gy, scale: 1, solid: false, glow, tint });
            break;
          }
          r -= p;
        }
      }
    return { cx, cy, blocked, props, verts, objs: null, glows: [], ground: null, queued: false };
  }

  /** forget the chunks around these cells (cracked rock blown open): they regenerate from the tunnel */
  invalidate(cells: [number, number][]) {
    const done = new Set<number>();
    for (const [gx, gy] of cells)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const k = key(Math.floor((gx + dx) / CHUNK), Math.floor((gy + dy) / CHUNK));
          if (done.has(k)) continue;
          done.add(k);
          const c = this.chunks.get(k);
          if (!c) continue;
          if (c.objs || c.ground) this.hide(c);
          this.queue = this.queue.filter((q) => q !== c);
          this.chunks.delete(k);
        }
  }

  private static rockTops = new Map<string, Uint32Array>();
  private static grainT: Uint16Array | null = null;
  /** 128×128 random grain (2 px per grain), shared by every rock pixel */
  private static grain() {
    if (!World.grainT) {
      World.grainT = new Uint16Array(128 * 128);
      for (let i = 0; i < World.grainT.length; i++) World.grainT[i] = hash2(i & 127, i >> 7, 5) & 0xffff;
    }
    return World.grainT;
  }
  private static wobbleT: { nx: Float32Array; ny: Float32Array; nxy: Float32Array } | null = null;
  /** the rock outline's wobble: three waves that each repeat every 1024 px (no seam) */
  private static wobble() {
    if (!World.wobbleT) {
      const mk = (a: number, k1: number, k2: number, ph: number) => {
        const f = new Float32Array(1024);
        for (let i = 0; i < 1024; i++) f[i] = a * Math.sin((i * k1 * Math.PI * 2) / 1024 + ph) + a * 0.5 * Math.sin((i * k2 * Math.PI * 2) / 1024 + ph * 2);
        return f;
      };
      World.wobbleT = { nx: mk(0.09, 31, 83, 0.4), ny: mk(0.09, 37, 71, 1.9), nxy: mk(0.07, 21, 59, 3.1) };
    }
    return World.wobbleT;
  }

  // scratch buffers for bakeRock: the chunk plus a margin, one byte per pixel
  private static RM = 16;
  private static RW = CHUNK_PX + 2 * World.RM;
  private rOpen = new Uint8Array(World.RW * World.RW);
  private rBelow = new Uint8Array(World.RW * World.RW);
  private rAbove = new Uint8Array(World.RW * World.RW);
  private rSide = new Uint8Array(World.RW * World.RW);
  private rRockAbove = new Uint8Array(World.RW * World.RW);
  private rRockSide = new Uint8Array(World.RW * World.RW);

  /**
   * The tunnel's rock, drawn over the baked floor pixel by pixel. Its outline is the open cells
   * smoothed (interpolated between cell centres) and frayed with noise, so walls run in organic
   * curves instead of 16 px steps:
   * - the rock's top: near-black stone, grained and veined;
   * - where the floor lies below (the wall facing down at you): a cliff face of layered stone with a
   *   lit lip along its top, its foot in shadow and a shadow cast onto the floor;
   * - where the floor lies beside or above: a pale lip that frays into the ground, so the side walls
   *   and the bottom wall share one edge, turned to face the floor.
   */
  /**
   * A ruined city's floor: flagstones of dark green-grey stone in a running bond, each its own shade,
   * their joints glowing a faint green as if lit from beneath.
   */
  private static cityFloor(wx: number, wy: number) {
    const SH = 12;
    const SW = 18;
    const row = Math.floor(wy / SH);
    const sx = wx + (row & 1 ? SW >> 1 : 0);
    const col = Math.floor(sx / SW);
    const lx = sx - col * SW;
    const ly = wy - row * SH;
    const h = hash2(col, row, 0x5c17) >>> 0;
    const gr = World.grain()[((wy >> 1) & 127) * 128 + ((wx >> 1) & 127)];
    let r: number;
    let g: number;
    let b: number;
    if (lx === 0 || ly === 0) {
      // the joint: a dim green glow, brighter in places
      const bright = ((h >> 5) & 7) === 0 || ((wx * 7 + wy * 3 + (h & 31)) % 23 === 0);
      r = bright ? 52 : 22;
      g = bright ? 150 : 74;
      b = bright ? 92 : 46;
    } else {
      const v = 50 + (h & 15) + (gr & 7) - (((h >> 4) & 3) === 0 ? 8 : 0);
      // lit along the top-left of each stone, worn darker toward its bottom-right
      const edge = ly === 1 || lx === 1 ? 10 : ly === SH - 1 || lx === SW - 1 ? -9 : 0;
      r = (v + edge) * 0.82;
      g = (v + edge) * 0.98;
      b = (v + edge) * 0.86;
    }
    return (0xff000000 | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
  }

  private bakeRock(c: Chunk) {
    const out = this.pix32;
    const W = CHUNK_PX;
    const t = this.tunnel!;
    // a ruined city's walls are dark green stone, whatever the region around it
    const [mr, mg, mbb] = t.city ? CITY_ROCK : mineBiome(t.biome).rock;
    const city = t.city;
    const RM = World.RM;
    const RW = World.RW;
    const x0 = c.cx * CHUNK_PX - RM;
    const y0 = c.cy * CHUNK_PX - RM;
    const O = this.rOpen;

    // ---- the smoothed open mask: bilinear between cell centres, plus a wobble. A block between four
    // cell centres that agree can't be flipped by the wobble (|wobble| < 0.5) and is filled at once.
    const { nx, ny, nxy } = World.wobble();
    const H = CELL / 2;
    const bx0 = Math.floor((x0 - H) / CELL);
    const by0 = Math.floor((y0 - H) / CELL);
    const bx1 = Math.floor((x0 + RW - 1 - H) / CELL);
    const by1 = Math.floor((y0 + RW - 1 - H) / CELL);
    for (let bj = by0; bj <= by1; bj++)
      for (let bi = bx0; bi <= bx1; bi++) {
        const c00 = t.isOpen(bi, bj) ? 1 : 0;
        const c10 = t.isOpen(bi + 1, bj) ? 1 : 0;
        const c01 = t.isOpen(bi, bj + 1) ? 1 : 0;
        const c11 = t.isOpen(bi + 1, bj + 1) ? 1 : 0;
        // the block's pixels, clipped to the buffer
        const wxa = bi * CELL + H;
        const wya = bj * CELL + H;
        const xa = Math.max(0, wxa - x0);
        const ya = Math.max(0, wya - y0);
        const xb = Math.min(RW, wxa + CELL - x0);
        const yb = Math.min(RW, wya + CELL - y0);
        const sum = c00 + c10 + c01 + c11;
        if (sum === 0 || sum === 4) {
          for (let y = ya; y < yb; y++) O.fill(sum ? 1 : 0, y * RW + xa, y * RW + xb);
          continue;
        }
        for (let y = ya; y < yb; y++) {
          const wy = y0 + y;
          const ty = (wy - wya) / CELL;
          const l = c00 + (c01 - c00) * ty;
          const r = c10 + (c11 - c10) * ty;
          const nyv = ny[wy & 1023];
          for (let x = xa; x < xb; x++) {
            const wx = x0 + x;
            const v = l + (r - l) * ((wx - wxa) / CELL) + nx[wx & 1023] + nyv + nxy[(wx + wy) & 1023];
            O[y * RW + x] = v >= 0.5 ? 1 : 0;
          }
        }
      }

    // ---- distances (capped at 255): to the floor below / above / beside, to the rock above / beside
    const B = this.rBelow;
    const A = this.rAbove;
    const S = this.rSide;
    const RA = this.rRockAbove;
    const RS = this.rRockSide;
    for (let x = 0; x < RW; x++) {
      let d = 255;
      for (let y = RW - 1; y >= 0; y--) {
        const i = y * RW + x;
        d = O[i] ? 0 : Math.min(255, d + 1);
        B[i] = d;
      }
      d = 255;
      let r = 255;
      for (let y = 0; y < RW; y++) {
        const i = y * RW + x;
        d = O[i] ? 0 : Math.min(255, d + 1);
        A[i] = d;
        r = O[i] ? Math.min(255, r + 1) : 0;
        RA[i] = r;
      }
    }
    for (let y = 0; y < RW; y++) {
      let d = 255;
      let r = 255;
      for (let x = 0; x < RW; x++) {
        const i = y * RW + x;
        d = O[i] ? 0 : Math.min(255, d + 1);
        S[i] = d;
        r = O[i] ? Math.min(255, r + 1) : 0;
        RS[i] = r;
      }
      d = 255;
      r = 255;
      for (let x = RW - 1; x >= 0; x--) {
        const i = y * RW + x;
        d = O[i] ? 0 : Math.min(255, d + 1);
        if (d < S[i]) S[i] = d;
        r = O[i] ? Math.min(255, r + 1) : 0;
        if (r < RS[i]) RS[i] = r;
      }
    }

    const rgb = (r: number, g: number, b: number) =>
      (0xff000000 | (Math.max(0, Math.min(255, Math.round(b * mbb))) << 16) | (Math.max(0, Math.min(255, Math.round(g * mg))) << 8) | Math.max(0, Math.min(255, Math.round(r * mr)))) >>> 0;
    const shade = (p: number, k: number) => {
      const r = Math.min(255, ((p & 255) * k) >> 8);
      const g = Math.min(255, (((p >>> 8) & 255) * k) >> 8);
      const b = Math.min(255, (((p >>> 16) & 255) * k) >> 8);
      return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    };
    const FACE = 14;
    const rockAt = (wx: number, wy: number, h: number, d: number) => {
      let v = 20 + (h & 7) + Math.max(0, 10 - d);
      if (((h >> 3) & 63) === 0) v += 16;
      if ((wx + wy) % 9 === 0 && (h & 3) === 0) v += 8;
      return rgb(v, v * 0.94, v * 1.04);
    };
    // the rock's top away from any edge repeats every 256 px: drawn once per biome
    const topKey = t.city ? `${t.biome}-city` : t.biome;
    let rockTop = World.rockTops.get(topKey);
    if (!rockTop) {
      rockTop = new Uint32Array(256 * 256);
      const gr = World.grain();
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) rockTop[(y << 8) | x] = rockAt(x, y, gr[((y >> 1) & 127) * 128 + ((x >> 1) & 127)], 99);
      World.rockTops.set(topKey, rockTop);
    }

    for (let py = 0; py < W; py++) {
      const y = py + RM;
      const wy = y0 + y;
      for (let px = 0; px < W; px++) {
        const x = px + RM;
        const i = y * RW + x;
        const o = py * W + px;
        const wx = x0 + x;
        if (O[i]) {
          // the floor: shadow at the foot of a cliff face, a little shade along the walls
          // (the floor is lifted a little, so it reads against the dark rock)
          let k = 330;
          const ra = RA[i];
          if (ra <= 6) k = 150 + ra * 30;
          const rs = RS[i];
          if (rs <= 3) k = Math.min(k, 230 + rs * 25);
          out[o] = shade(city ? World.cityFloor(wx, wy) : out[o], k);
          continue;
        }
        const h = World.grain()[((wy >> 1) & 127) * 128 + ((wx >> 1) & 127)];
        const below = B[i];
        // ---- the cliff face
        if (below <= FACE) {
          const fromBottom = below - 1;
          let v: number;
          if (city) {
            // a city's walls are laid in courses of blocks
            const course = wy >> 2;
            v = 84 + (course & 1 ? 8 : 0) + (h & 7);
            if ((wy & 3) === 3) v -= 22;
            else if ((wx + (course & 1) * 5) % 10 === 0) v -= 26;
          } else {
            const band = (wy + Math.round(1.5 * Math.sin(wx * 0.21))) >> 2;
            v = 88 + (band & 1 ? 12 : 0) + (h & 7);
            if ((band & 3) === 3 && ((h >> 4) & 3) === 0) v -= 24; // a seam between the layers
            if ((wx + (band & 1) * 3) % 13 === 0 && h & 1) v -= 20; // a crack down the face
          }
          v -= fromBottom * 1.5; // lit from below by the tunnel, darker toward the top
          if (fromBottom >= FACE - 2) v = 132 + (h & 7); // the lit lip along its top
          if (fromBottom === 0) v = 44; // its foot
          out[o] = rgb(v, v * 0.93, v * 0.86);
          continue;
        }
        // ---- a lip facing the floor beside or above
        const d = Math.min(A[i], S[i]);
        if (d <= 2) {
          const v = 118 + (h & 15);
          out[o] = rgb(v, v * 0.93, v * 0.86);
          continue;
        }
        if (d <= 4) {
          const v = 54 + (h & 7);
          out[o] = rgb(v, v * 0.93, v * 0.88);
          continue;
        }
        // ---- the rock's top
        out[o] = d >= 10 ? rockTop[((wy & 255) << 8) | (wx & 255)] : rockAt(wx, wy, h, d);
      }
    }
  }

  // ------------------------------------------------------------------ ground

  /** Composite the chunk's ground: per tile, the lowest biome's fill, then each higher biome's 9-slice piece. */
  private bake(c: Chunk) {
    const out = this.pix32;
    const V = c.verts;
    const tx0 = c.cx * TN;
    const ty0 = c.cy * TN;
    const W = CHUNK_PX;
    const M = FILL - 1;
    for (let tj = 0; tj < TN; tj++)
      for (let ti = 0; ti < TN; ti++) {
        const a = V[tj * VN + ti];
        const b = V[tj * VN + ti + 1];
        const cc = V[(tj + 1) * VN + ti];
        const d = V[(tj + 1) * VN + ti + 1];
        const low = Math.min(a, b, cc, d);
        const high = Math.max(a, b, cc, d);
        // fills line up with the world, so the 256 px pattern runs on across chunks
        const wx = (c.cx * CHUNK_PX + ti * TILE) & M;
        const wy = (c.cy * CHUNK_PX + tj * TILE) & M;
        const dx = ti * TILE;
        const dy = tj * TILE;
        const base = FILLS[low];
        for (let py = 0; py < TILE; py++) {
          const src = ((wy + py) & M) * FILL + wx;
          out.set(base.subarray(src, src + TILE), (dy + py) * W + dx);
        }
        if (low === high) continue;
        const variant = ((tx0 + ti) & 3) | (((ty0 + tj) & 3) << 2);
        for (let L = low + 1; L <= high; L++) {
          if (a !== L && b !== L && cc !== L && d !== L) continue;
          const m = (a >= L ? 1 : 0) | (b >= L ? 2 : 0) | (cc >= L ? 4 : 0) | (d >= L ? 8 : 0);
          const e = EDGES[L][variant * 16 + m];
          const fill = FILLS[L];
          const rim = RIMS[L];
          const k = Math.round(SHADE[L] * 256);
          for (let py = 0; py < TILE; py++) {
            const src = ((wy + py) & M) * FILL + wx;
            const row = (dy + py) * W + dx;
            const er = py * TILE;
            for (let px = 0; px < TILE; px++) {
              const v = e[er + px];
              if (v === 0) continue;
              const di = row + px;
              if (v === 3) out[di] = fill[src + px];
              else if (v === 2) out[di] = rim;
              else {
                // the shadow the higher ground casts on the lower
                const p = out[di];
                const r = ((p & 255) * k) >> 8;
                const gg = (((p >>> 8) & 255) * k) >> 8;
                const bb = (((p >>> 16) & 255) * k) >> 8;
                out[di] = (0xff000000 | (bb << 16) | (gg << 8) | r) >>> 0;
              }
            }
          }
        }
      }
    if (this.tunnel) this.bakeRock(c);
    let slot = this.free.pop();
    if (!slot) {
      const k = `gchunk${World.texN++}`;
      const tex = this.scene.textures.createCanvas(k, CHUNK_PX, CHUNK_PX)!;
      const img = this.scene.add.image(0, 0, k).setOrigin(0).setDepth(DEPTH.GROUND);
      slot = { tex, img };
      this.slots.push(slot);
    }
    slot.tex.context.putImageData(this.pix, 0, 0);
    slot.tex.refresh();
    slot.img.setPosition(c.cx * CHUNK_PX, c.cy * CHUNK_PX).setVisible(true);
    c.ground = slot;
  }

  // ------------------------------------------------------------------ props

  private show(c: Chunk) {
    const s = this.scene;
    const objs: Phaser.GameObjects.GameObject[] = [];
    for (const p of c.props) {
      const x = p.gx * CELL + (p.scale * CELL) / 2;
      const y = p.gy * CELL + p.scale * CELL;
      if (p.solid) {
        objs.push(s.add.image(x, y - 2, 'shadow').setScale(p.scale * 0.9, p.scale * 0.7).setDepth(DEPTH.PROPS - 1).setAlpha(0.55));
        const img = s.add.image(x, y, p.tex).setOrigin(0.5, 1).setScale(p.scale).setDepth(DEPTH.PROPS);
        if (p.tint !== undefined) img.setTint(p.tint);
        objs.push(img);
      } else {
        const img = s.add.image(x, y, p.tex).setOrigin(0.5, 1).setDepth(DEPTH.DECOR).setAlpha(0.9);
        if (p.tint !== undefined) img.setTint(p.tint);
        objs.push(img);
      }
      if (p.glow) {
        const small = p.tex === 'prop:glow_mushroom' || p.tex === 'b:vent';
        const img = s.add
          .image(x, y - (p.solid ? 10 * p.scale : 10), 'glow')
          .setTint(p.glow)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(small ? 0.7 : 1.3)
          .setDepth(DEPTH.DECOR + 1);
        const base = small ? 0.3 : 0.45;
        img.setAlpha(base);
        c.glows.push({ img, base, ph: Math.random() * 10 });
        objs.push(img);
      }
    }
    c.objs = objs;
    this.shown.add(c);
  }

  private hide(c: Chunk) {
    if (c.objs) for (const o of c.objs) o.destroy();
    c.objs = null;
    c.glows = [];
    if (c.ground) {
      c.ground.img.setVisible(false);
      this.free.push(c.ground);
      c.ground = null;
    }
    this.shown.delete(c);
  }

  /** Create prop sprites and ground for chunks around the view and drop the far ones. */
  update(dt: number, view: Phaser.Geom.Rectangle) {
    this.time += dt;
    const m = CHUNK_PX / 2;
    const cx0 = Math.floor((view.x - m) / CHUNK_PX);
    const cy0 = Math.floor((view.y - m) / CHUNK_PX);
    const cx1 = Math.floor((view.right + m) / CHUNK_PX);
    const cy1 = Math.floor((view.bottom + m) / CHUNK_PX);
    // chunks the camera actually sees right now are baked at once, the margin over the next frames
    const vx0 = Math.floor(view.x / CHUNK_PX);
    const vy0 = Math.floor(view.y / CHUNK_PX);
    const vx1 = Math.floor(view.right / CHUNK_PX);
    const vy1 = Math.floor(view.bottom / CHUNK_PX);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.chunk(cx, cy);
        if (!c.objs) this.show(c);
        if (!c.ground) {
          if (cx >= vx0 && cx <= vx1 && cy >= vy0 && cy <= vy1) this.bake(c);
          else if (!c.queued) {
            c.queued = true;
            this.queue.push(c);
          }
        }
      }
    for (const c of this.shown) {
      if (c.cx < cx0 - 1 || c.cx > cx1 + 1 || c.cy < cy0 - 1 || c.cy > cy1 + 1) this.hide(c);
      else
        for (const g of c.glows) {
          const t = this.time * 7 + g.ph;
          g.img.setAlpha(g.base * (0.8 + 0.12 * Math.sin(t) + 0.08 * Math.sin(t * 2.7)));
        }
    }
    while (this.queue.length) {
      const c = this.queue.shift()!;
      c.queued = false;
      if (c.objs && !c.ground) {
        this.bake(c);
        break;
      }
    }
    // forget generated data far away (it regenerates identically from the seed)
    if (this.chunks.size > 900) {
      const mx = (cx0 + cx1) / 2;
      const my = (cy0 + cy1) / 2;
      for (const [k, c] of this.chunks) if (!c.objs && Math.abs(c.cx - mx) + Math.abs(c.cy - my) > 14) this.chunks.delete(k);
    }
  }

  destroy() {
    for (const c of [...this.shown]) this.hide(c);
    this.chunks.clear();
    this.queue = [];
    for (const s of this.slots) {
      s.img.destroy();
      this.scene.textures.remove(s.tex);
    }
    this.slots = [];
    this.free = [];
  }
}
