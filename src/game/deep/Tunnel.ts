import { CELL } from '../constants';
import { hash2, mulberry32 } from '../rng';
import type { MineBiomeId } from './defs';

/**
 * One node of the Ashen Deep: a winding mine tunnel cut through solid rock. A rail runs down its
 * middle from the start chamber (where you arrive) to the end chamber (the vein), and a few side
 * pockets hang off it in the dark, each reached by a narrow crawlway.
 *
 * Behind the walls lie hidden caches, sealed off by a cracked stretch of rock that only a powder keg
 * opens.
 *
 * Everything is decided from the seed up front and rasterized into one grid of open cells, which
 * the World reads instead of placing biome props: a cell outside the tunnel is rock.
 */
export interface Chamber {
  x: number;
  y: number;
  r: number;
}

/** rail sample spacing (px) */
const STEP = 16;
/** a cracked plug's radius, and its length from the tunnel's wall to the cache (px) */
const CRACK_R = 28;
const PLUG = 100;

export class Tunnel {
  /** rail samples, every STEP px along the rail */
  readonly px: Float32Array;
  readonly py: Float32Array;
  /** tunnel half-width at each sample (px) */
  readonly hw: Float32Array;
  /** rail length (px) */
  readonly length: number;
  readonly start: Chamber;
  readonly end: Chamber;
  /** side pockets off the tunnel, in the dark */
  readonly pockets: Chamber[] = [];
  /** hidden caches behind cracked rock */
  readonly caches: Chamber[] = [];
  private gx0: number;
  private gy0: number;
  private gw: number;
  private gh: number;
  /** 0 rock, 1 open, 2 cracked rock (opens to a powder keg) */
  private open: Uint8Array;

  constructor(
    private seed: number,
    sx: number,
    sy: number,
    readonly biome: MineBiomeId = 'mines',
    /** a city node: a bigger hall at the vein */
    readonly city = false,
    length = 4800,
  ) {
    const rnd = mulberry32(seed);
    const n = Math.ceil(length / STEP) + 1;
    this.length = (n - 1) * STEP;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.hw = new Float32Array(n);

    // the rail: heads east, its heading drifting toward a new target every so often
    let a = 0;
    let target = 0;
    let x = sx;
    let y = sy;
    const ph1 = rnd() * 10;
    const ph2 = rnd() * 10;
    for (let i = 0; i < n; i++) {
      if (i % 22 === 0) target = (rnd() - 0.5) * 1.5;
      a += (target - a) * 0.06;
      this.px[i] = x;
      this.py[i] = y;
      this.hw[i] = 70 + 18 * Math.sin(i * 0.045 + ph1) + 10 * Math.sin(i * 0.11 + ph2);
      x += Math.cos(a) * STEP;
      y += Math.sin(a) * STEP;
    }
    // the start chamber sits a little behind the rail's first sleeper, the vein at its end
    this.start = { x: sx - 30, y: sy, r: 130 };
    this.end = { x: this.px[n - 1] + 60, y: this.py[n - 1], r: city ? 220 : 170 };

    // side pockets, alternating sides at random, away from both chambers
    const np = 4;
    for (let k = 0; k < np; k++) {
      const s = this.length * (0.15 + (0.7 * (k + rnd() * 0.6)) / np);
      const p = this.pointAt(s);
      const side = rnd() < 0.5 ? -1 : 1;
      const off = this.halfWidthAt(s) + 90 + rnd() * 50;
      this.pockets.push({ x: p.x - p.ty * off * side, y: p.y + p.tx * off * side, r: 58 + rnd() * 28 });
    }

    // hidden caches: behind a cracked plug that starts in the tunnel's own wall, so you see it as you
    // pass. A spot is only taken where the cache and the plug are well clear of everything else that is
    // open, so the crack is the only way in
    for (let k = 0; k < 2; k++) {
      for (let tries = 0; tries < 40; tries++) {
        const s = this.length * (0.2 + 0.4 * k + rnd() * 0.3);
        const p = this.pointAt(s);
        const side = rnd() < 0.5 ? -1 : 1;
        const r = 44 + rnd() * 12;
        const off = this.halfWidthAt(s) + PLUG + r + rnd() * 16;
        const c = { x: p.x - p.ty * off * side, y: p.y + p.tx * off * side, r };
        if (this.cacheClear(c)) {
          this.caches.push(c);
          break;
        }
      }
    }

    // ---- rasterize the open cells
    const margin = 260;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, this.px[i]);
      y0 = Math.min(y0, this.py[i]);
      x1 = Math.max(x1, this.px[i]);
      y1 = Math.max(y1, this.py[i]);
    }
    for (const c of [this.start, this.end, ...this.pockets, ...this.caches]) {
      x0 = Math.min(x0, c.x - c.r);
      y0 = Math.min(y0, c.y - c.r);
      x1 = Math.max(x1, c.x + c.r);
      y1 = Math.max(y1, c.y + c.r);
    }
    this.gx0 = Math.floor((x0 - margin) / CELL);
    this.gy0 = Math.floor((y0 - margin) / CELL);
    this.gw = Math.ceil((x1 + margin) / CELL) - this.gx0;
    this.gh = Math.ceil((y1 + margin) / CELL) - this.gy0;
    this.open = new Uint8Array(this.gw * this.gh);

    for (let i = 0; i < n; i++) this.carve(this.px[i], this.py[i], this.hw[i]);
    this.carve(this.start.x, this.start.y, this.start.r);
    this.carve(this.end.x, this.end.y, this.end.r);
    for (const p of this.pockets) {
      // a crawlway from the rail to the pocket
      const s = this.nearestS(p.x, p.y);
      const q = this.pointAt(s);
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      for (let t = 0; t <= d; t += 8) this.carve(q.x + ((p.x - q.x) * t) / d, q.y + ((p.y - q.y) * t) / d, 22);
      this.carve(p.x, p.y, p.r);
    }
    for (const c of this.caches) {
      const { q, d, a } = this.cachePassage(c);
      // the cracked plug runs from inside the tunnel (only its rock cells crack) to the cache, and is
      // wider than a crawlway, so no open cell slips around it
      for (let t = a - 12; t <= d - c.r; t += 6) this.carve(q.x + ((c.x - q.x) * t) / d, q.y + ((c.y - q.y) * t) / d, CRACK_R, 2);
      this.carve(c.x, c.y, c.r);
    }
    this.sealCaches();
  }

  /** a cache's way in: straight from the rail point nearest it, `d` px long, cracked from the tunnel's wall (`a` px) on */
  private cachePassage(c: Chamber) {
    const s = this.nearestS(c.x, c.y);
    const q = this.pointAt(s);
    const d = Math.hypot(c.x - q.x, c.y - q.y);
    return { q, d, a: this.halfWidthAt(s) };
  }

  /** the cache keeps its distance from every other open place, and its plug from all but the tunnel it opens on */
  private cacheClear(c: Chamber) {
    const { q, d, a } = this.cachePassage(c);
    // a plug too short would be no wall at all
    if (d - c.r - a < PLUG - 24) return false;
    const gap = 40;
    const far = (x: number, y: number, r: number, ox: number, oy: number, or: number) => Math.hypot(x - ox, y - oy) > r + or + gap;
    // the cache itself, and the plug past its first few cells (its face is in the tunnel's wall)
    const pts: [number, number, number, boolean][] = [[c.x, c.y, c.r, true]];
    for (let t = a + 24; t < d - c.r; t += 12) pts.push([q.x + ((c.x - q.x) * t) / d, q.y + ((c.y - q.y) * t) / d, CRACK_R, false]);
    for (const [x, y, r, chamber] of pts) {
      for (let i = 0; i < this.px.length; i++) {
        const dd = Math.hypot(x - this.px[i], y - this.py[i]);
        // the cache well away from the tunnel; the plug only has to stay out of it
        if (chamber ? dd <= r + this.hw[i] + gap : dd <= this.hw[i] + 12) return false;
      }
      for (const o of [this.start, this.end, ...this.pockets, ...this.caches]) if (!far(x, y, r, o.x, o.y, o.r)) return false;
      // the pockets' crawlways
      for (const p of this.pockets) {
        const pq = this.pointAt(this.nearestS(p.x, p.y));
        const pd = Math.hypot(p.x - pq.x, p.y - pq.y) || 1;
        for (let t = 0; t <= pd; t += 12) if (!far(x, y, r, pq.x + ((p.x - pq.x) * t) / pd, pq.y + ((p.y - pq.y) * t) / pd, 22)) return false;
      }
    }
    return true;
  }

  /**
   * The last word on the caches: walk the open cells from the start chamber, corners included, and
   * any cache that walk reaches has a leak. That one stops being a cache (no loot), and its crack
   * goes, so no cracked wall leads to nothing.
   */
  private sealCaches() {
    const { gw, gh, open } = this;
    const seen = new Uint8Array(gw * gh);
    const sx = Math.floor(this.start.x / CELL) - this.gx0;
    const sy = Math.floor(this.start.y / CELL) - this.gy0;
    const stack = [sy * gw + sx];
    seen[stack[0]] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % gw;
      const y = (i - x) / gw;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const j = ny * gw + nx;
          if (seen[j] || open[j] !== 1) continue;
          seen[j] = 1;
          stack.push(j);
        }
    }
    for (let k = this.caches.length - 1; k >= 0; k--) {
      const c = this.caches[k];
      const i = (Math.floor(c.y / CELL) - this.gy0) * gw + (Math.floor(c.x / CELL) - this.gx0);
      if (!seen[i]) continue;
      this.caches.splice(k, 1);
      const { q, d, a } = this.cachePassage(c);
      for (let t = a - 12; t <= d - c.r; t += 6) this.carve(q.x + ((c.x - q.x) * t) / d, q.y + ((c.y - q.y) * t) / d, CRACK_R + CELL, 1, true);
    }
  }

  /** open every cell within r px of (x, y), with a ragged edge (or mark it cracked: v = 2) */
  private carve(x: number, y: number, r: number, v = 1, onlyCracks = false) {
    const gx0 = Math.floor((x - r - CELL) / CELL);
    const gy0 = Math.floor((y - r - CELL) / CELL);
    const gx1 = Math.ceil((x + r + CELL) / CELL);
    const gy1 = Math.ceil((y + r + CELL) / CELL);
    for (let gy = gy0; gy <= gy1; gy++)
      for (let gx = gx0; gx <= gx1; gx++) {
        const lx = gx - this.gx0;
        const ly = gy - this.gy0;
        if (lx < 0 || ly < 0 || lx >= this.gw || ly >= this.gh) continue;
        const cx = (gx + 0.5) * CELL;
        const cy = (gy + 0.5) * CELL;
        const jag = ((hash2(gx, gy, this.seed) & 7) - 3.5) * 2.5;
        const i = ly * this.gw + lx;
        if (Math.hypot(cx - x, cy - y) > r + jag || this.open[i] === 1) continue;
        if (!onlyCracks || this.open[i] === 2) this.open[i] = v;
      }
  }

  /** is this global cell part of the tunnel? */
  isOpen(gx: number, gy: number) {
    const lx = gx - this.gx0;
    const ly = gy - this.gy0;
    if (lx < 0 || ly < 0 || lx >= this.gw || ly >= this.gh) return false;
    return this.open[ly * this.gw + lx] === 1;
  }

  /** cracked rock, which a powder keg blasts open */
  isCrack(gx: number, gy: number) {
    const lx = gx - this.gx0;
    const ly = gy - this.gy0;
    if (lx < 0 || ly < 0 || lx >= this.gw || ly >= this.gh) return false;
    return this.open[ly * this.gw + lx] === 2;
  }

  /** blast open the cracked rock within r px of (x, y); returns the cells opened */
  breakCracks(x: number, y: number, r: number): [number, number][] {
    const out: [number, number][] = [];
    const gx0 = Math.floor((x - r) / CELL);
    const gy0 = Math.floor((y - r) / CELL);
    const gx1 = Math.floor((x + r) / CELL);
    const gy1 = Math.floor((y + r) / CELL);
    for (let gy = gy0; gy <= gy1; gy++)
      for (let gx = gx0; gx <= gx1; gx++) {
        if (!this.isCrack(gx, gy)) continue;
        if (Math.hypot((gx + 0.5) * CELL - x, (gy + 0.5) * CELL - y) > r) continue;
        this.open[(gy - this.gy0) * this.gw + (gx - this.gx0)] = 1;
        out.push([gx, gy]);
      }
    // a crack is one wall: once it gives, all of it goes
    if (out.length)
      for (let again = true; again; ) {
        again = false;
        for (let gy = this.gy0; gy < this.gy0 + this.gh; gy++)
          for (let gx = this.gx0; gx < this.gx0 + this.gw; gx++)
            if (this.isCrack(gx, gy) && (this.isOpenRaw(gx - 1, gy) || this.isOpenRaw(gx + 1, gy) || this.isOpenRaw(gx, gy - 1) || this.isOpenRaw(gx, gy + 1)) && out.some(([ax, ay]) => Math.abs(ax - gx) + Math.abs(ay - gy) <= 2)) {
              this.open[(gy - this.gy0) * this.gw + (gx - this.gx0)] = 1;
              out.push([gx, gy]);
              again = true;
            }
      }
    return out;
  }

  private isOpenRaw(gx: number, gy: number) {
    return this.isOpen(gx, gy);
  }

  isOpenAt(x: number, y: number) {
    return this.isOpen(Math.floor(x / CELL), Math.floor(y / CELL));
  }

  /** position and unit tangent of the rail `s` px from its start (clamped) */
  pointAt(s: number) {
    const n = this.px.length;
    const f = Math.max(0, Math.min(n - 1.001, s / STEP));
    const i = Math.floor(f);
    const t = f - i;
    const x = this.px[i] + (this.px[i + 1] - this.px[i]) * t;
    const y = this.py[i] + (this.py[i + 1] - this.py[i]) * t;
    const dx = this.px[i + 1] - this.px[i];
    const dy = this.py[i + 1] - this.py[i];
    const d = Math.hypot(dx, dy) || 1;
    return { x, y, tx: dx / d, ty: dy / d };
  }

  halfWidthAt(s: number) {
    const i = Math.max(0, Math.min(this.hw.length - 1, Math.round(s / STEP)));
    return this.hw[i];
  }

  /**
   * Distance along the rail of its sample nearest to (x, y). With a hint (a recent answer) only the
   * samples around it are searched.
   */
  nearestS(x: number, y: number, hint = -1) {
    const n = this.px.length;
    let i0 = 0;
    let i1 = n - 1;
    if (hint >= 0) {
      const h = Math.round(hint / STEP);
      i0 = Math.max(0, h - 40);
      i1 = Math.min(n - 1, h + 40);
    }
    let best = Infinity;
    let bi = 0;
    for (let i = i0; i <= i1; i++) {
      const d = (this.px[i] - x) ** 2 + (this.py[i] - y) ** 2;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    return bi * STEP;
  }
}
