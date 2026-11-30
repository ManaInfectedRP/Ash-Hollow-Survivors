import Phaser from 'phaser';
import { CELL, CHUNK, CHUNK_PX, DEPTH } from '../constants';
import { hash2, mulberry32 } from '../rng';

/**
 * The endless graveyard. The world is cut into 32×32-cell chunks that are generated on demand from a
 * seed: ruined pillar walls, open crypts, grave rows and statues (solid, 2×2 cells each) plus bones,
 * candles, mushrooms and torches (decor). Solid props mark cells in the chunk's `blocked` grid, which
 * the flow field and all movement read. Sprites only exist for chunks near the camera.
 */
interface PropSpec {
  tex: string;
  /** global cell of the prop's top-left */
  gx: number;
  gy: number;
  scale: number;
  solid: boolean;
  glow?: number;
}
interface Chunk {
  cx: number;
  cy: number;
  blocked: Uint8Array;
  props: PropSpec[];
  objs: Phaser.GameObjects.GameObject[] | null;
  glows: { img: Phaser.GameObjects.Image; base: number; ph: number }[];
}

const key = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);

export class World {
  private chunks = new Map<number, Chunk>();
  private shown = new Set<Chunk>();
  private time = 0;

  constructor(
    private scene: Phaser.Scene,
    private seed: number,
    private spawnX: number,
    private spawnY: number,
  ) {}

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

    /** a solid prop covering s×s cells at local cell (lx, ly) */
    const place = (tex: string, lx: number, ly: number, s = 2) => {
      if (lx < 0 || ly < 0 || lx + s > CHUNK || ly + s > CHUNK) return false;
      // keep a clearing around the spawn point
      if (Math.hypot(ox + lx + s / 2 - sgx, oy + ly + s / 2 - sgy) < 11) return false;
      for (let y = ly; y < ly + s; y++) for (let x = lx; x < lx + s; x++) if (blocked[y * CHUNK + x]) return false;
      for (let y = ly; y < ly + s; y++) for (let x = lx; x < lx + s; x++) blocked[y * CHUNK + x] = 1;
      props.push({ tex, gx: ox + lx, gy: oy + ly, scale: s, solid: true });
      return true;
    };
    const decor = (tex: string, lx: number, ly: number, glow?: number) => {
      if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK || blocked[ly * CHUNK + lx]) return;
      props.push({ tex, gx: ox + lx, gy: oy + ly, scale: 1, solid: false, glow });
    };

    const features = 1 + R(4);
    for (let f = 0; f < features; f++) {
      const kind = rnd();
      const lx = 2 + R(CHUNK - 10);
      const ly = 2 + R(CHUNK - 10);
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
        decor('prop:candle', lx + 3, ly + 3, 0xffb050);
        decor('prop:candle', lx + w * 2 - 4, ly + h * 2 - 4, 0xffb050);
      } else if (kind < 0.74) {
        // rows of graves
        const cols = 2 + R(3);
        const rows = 2 + R(2);
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++)
            if (rnd() < 0.85) place(rnd() < 0.3 ? 'prop:tombstone_cracked' : 'prop:tombstone', lx + c * 4, ly + r * 4);
      } else if (kind < 0.86) {
        place('prop:gargoyle', lx, ly);
        decor('prop:torch', lx - 1, ly + 1, 0xff9a40);
        decor('prop:torch', lx + 2, ly + 1, 0xff9a40);
      } else {
        // supply heap
        const n = 2 + R(3);
        for (let i = 0; i < n; i++) place(rnd() < 0.5 ? 'prop:barrel' : 'prop:crate', lx + (i % 2) * 2, ly + Math.floor(i / 2) * 2);
      }
    }

    const nd = 10 + R(16);
    for (let i = 0; i < nd; i++) {
      const t = rnd();
      const lx = R(CHUNK);
      const ly = R(CHUNK);
      if (t < 0.3) decor('prop:bone', lx, ly);
      else if (t < 0.5) decor('prop:skull', lx, ly);
      else if (t < 0.68) decor('prop:glow_mushroom', lx, ly, 0x60ffc0);
      else if (t < 0.85) decor('prop:candle', lx, ly, 0xffb050);
      else if (t < 0.93) decor('prop:torch', lx, ly, 0xff9a40);
      else decor('prop:tombstone_cracked', lx, ly);
    }
    return { cx, cy, blocked, props, objs: null, glows: [] };
  }

  private show(c: Chunk) {
    const s = this.scene;
    const objs: Phaser.GameObjects.GameObject[] = [];
    for (const p of c.props) {
      const x = p.gx * CELL + (p.scale * CELL) / 2;
      const y = p.gy * CELL + p.scale * CELL;
      if (p.solid) {
        objs.push(s.add.image(x, y - 2, 'shadow').setScale(p.scale * 0.9, p.scale * 0.7).setDepth(DEPTH.PROPS - 1).setAlpha(0.55));
        objs.push(s.add.image(x, y, p.tex).setOrigin(0.5, 1).setScale(p.scale).setDepth(DEPTH.PROPS));
      } else {
        objs.push(s.add.image(x, y, p.tex).setOrigin(0.5, 1).setDepth(DEPTH.DECOR).setAlpha(0.9));
      }
      if (p.glow) {
        const img = s.add
          .image(x, y - 10, 'glow')
          .setTint(p.glow)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(p.tex === 'prop:glow_mushroom' ? 0.7 : 1.3)
          .setDepth(DEPTH.DECOR + 1);
        const base = p.tex === 'prop:glow_mushroom' ? 0.3 : 0.45;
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
    this.shown.delete(c);
  }

  /** Create prop sprites for chunks around the view and drop the far ones. */
  update(dt: number, view: Phaser.Geom.Rectangle) {
    this.time += dt;
    const m = CHUNK_PX / 2;
    const cx0 = Math.floor((view.x - m) / CHUNK_PX);
    const cy0 = Math.floor((view.y - m) / CHUNK_PX);
    const cx1 = Math.floor((view.right + m) / CHUNK_PX);
    const cy1 = Math.floor((view.bottom + m) / CHUNK_PX);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.chunk(cx, cy);
        if (!c.objs) this.show(c);
      }
    for (const c of this.shown) {
      if (c.cx < cx0 - 1 || c.cx > cx1 + 1 || c.cy < cy0 - 1 || c.cy > cy1 + 1) this.hide(c);
      else
        for (const g of c.glows) {
          const t = this.time * 7 + g.ph;
          g.img.setAlpha(g.base * (0.8 + 0.12 * Math.sin(t) + 0.08 * Math.sin(t * 2.7)));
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
  }
}
