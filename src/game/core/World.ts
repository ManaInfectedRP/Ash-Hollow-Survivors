import Phaser from 'phaser';
import { CELL, CHUNK, CHUNK_PX, DEPTH } from '../constants';
import { hash2, mulberry32 } from '../rng';
import { BiomeMap, BIOMES, TILE } from './Biomes';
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
