import type Phaser from 'phaser';
import { CELL } from '../constants';
import type { World } from './World';

/**
 * Flow field around the player.
 *
 * An N×N cell window is centred on the player's cell. A Dijkstra pass (Dial's bucket queue, octile
 * costs 10 / 14, no corner cutting) fills `dist` with the path length from every cell to the player,
 * then every cell stores the direction to its cheapest neighbour. Thousands of enemies then steer
 * around obstacles with a single array lookup each – the cost is per cell, not per enemy.
 *
 * Direction indices: 0..7 = E, SE, S, SW, W, NW, N, NE; 8 = the goal cell; 9 = unreachable / none.
 */
export const DIR_GOAL = 8;
export const DIR_NONE = 9;
const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];
export const FDX = new Float32Array(10);
export const FDY = new Float32Array(10);
for (let k = 0; k < 8; k++) {
  const l = Math.hypot(DX[k], DY[k]);
  FDX[k] = DX[k] / l;
  FDY[k] = DY[k] / l;
}

const UNREACHED = 0xffffffff;
const BUCKETS = 15; // > max edge cost (14)

export class FlowField {
  /** window size in cells (112 × 16px = 1792px square: everything that isn't relocated stays inside) */
  readonly n = 112;
  /** global cell coordinates of the window's top-left cell */
  ox = 0;
  oy = 0;
  readonly blocked: Uint8Array;
  readonly dist: Uint32Array;
  readonly dir: Uint8Array;
  private solid: Uint8Array;
  /** neighbour index offsets in DX/DY order */
  private off: Int32Array;
  /** BUCKETS stacks of n×n cells, flat */
  private bk: Int32Array;
  private blen = new Int32Array(BUCKETS);
  /** global cell the field was last built for */
  private goalGX = Number.NaN;
  private goalGY = Number.NaN;
  private sinceBuild = 0;
  /** last build time in ms (shown in the debug overlay) */
  buildMs = 0;
  builds = 0;

  constructor(private world: World) {
    const nn = this.n * this.n;
    this.blocked = new Uint8Array(nn);
    this.dist = new Uint32Array(nn);
    this.dir = new Uint8Array(nn).fill(DIR_NONE);
    this.solid = new Uint8Array(nn);
    this.bk = new Int32Array(BUCKETS * nn);
    this.off = new Int32Array(DX.map((dx, k) => DY[k] * this.n + dx));
  }

  /** Rebuild when the player has entered a new cell (at most ~12× a second). Returns true when rebuilt. */
  update(dt: number, px: number, py: number, force = false) {
    this.sinceBuild += dt;
    const gx = Math.floor(px / CELL);
    const gy = Math.floor(py / CELL);
    if (!force && gx === this.goalGX && gy === this.goalGY) return false;
    if (!force && this.sinceBuild < 0.08) return false;
    this.build(gx, gy);
    return true;
  }

  build(gx: number, gy: number) {
    const t0 = performance.now();
    const n = this.n;
    const half = n >> 1;
    this.goalGX = gx;
    this.goalGY = gy;
    this.sinceBuild = 0;
    this.ox = gx - half;
    this.oy = gy - half;
    const blocked = this.blocked;
    const dist = this.dist;
    const dir = this.dir;
    this.world.fillBlocked(this.ox, this.oy, n, blocked);
    const goal = half * n + half;
    blocked[goal] = 0;
    // the search runs on a copy whose border ring is solid, so neighbours never need bounds checks
    const solid = this.solid;
    solid.set(blocked);
    for (let i = 0; i < n; i++) solid[i] = solid[(n - 1) * n + i] = solid[i * n] = solid[i * n + n - 1] = 1;
    solid[goal] = 0;
    const OFF = this.off;
    dist.fill(UNREACHED);
    const nn = n * n;
    const bk = this.bk;
    const blen = this.blen;
    blen.fill(0);
    dist[goal] = 0;
    bk[blen[0]++] = goal;
    let pending = 1;

    // ---- Dijkstra with a circular bucket queue (Dial's algorithm); a bucket only ever holds one
    // distance value at a time, so each fits in n×n slots
    for (let d = 0; pending > 0; d++) {
      const b = d % BUCKETS;
      const base = b * nn;
      while (blen[b] > 0) {
        const c = bk[base + --blen[b]];
        pending--;
        if (dist[c] !== d) continue; // stale entry: reached cheaper already
        for (let k = 0; k < 8; k++) {
          const ni = c + OFF[k];
          if (solid[ni]) continue;
          let nd: number;
          if (k & 1) {
            // no squeezing diagonally between two obstacles
            if (solid[c + OFF[k - 1]] || solid[c + OFF[(k + 1) & 7]]) continue;
            nd = d + 14;
          } else nd = d + 10;
          if (nd < dist[ni]) {
            dist[ni] = nd;
            const nb = nd % BUCKETS;
            bk[nb * nn + blen[nb]++] = ni;
            pending++;
          }
        }
      }
    }

    // ---- every cell points at its cheapest neighbour
    dir.fill(DIR_NONE);
    for (let cy = 1; cy < n - 1; cy++)
      for (let cx = 1; cx < n - 1; cx++) {
        const c = cy * n + cx;
        if (c === goal) {
          dir[c] = DIR_GOAL;
          continue;
        }
        const inWall = solid[c] === 1;
        // a cell inside an obstacle points at its best free neighbour (enemies pushed into a wall walk out)
        let best = inWall ? UNREACHED : dist[c];
        let bkk = DIR_NONE;
        for (let k = 0; k < 8; k++) {
          const ni = c + OFF[k];
          if (solid[ni]) continue;
          if (!inWall && k & 1 && (solid[c + OFF[k - 1]] || solid[c + OFF[(k + 1) & 7]])) continue;
          const dn = dist[ni];
          if (dn < best || (inWall && bkk === DIR_NONE)) {
            best = dn;
            bkk = k;
          }
        }
        dir[c] = bkk;
      }
    this.buildMs = performance.now() - t0;
    this.builds++;
  }

  /** Direction index at a world point (DIR_NONE outside the window). */
  dirAt(x: number, y: number) {
    const gx = Math.floor(x / CELL) - this.ox;
    const gy = Math.floor(y / CELL) - this.oy;
    if (gx < 0 || gy < 0 || gx >= this.n || gy >= this.n) return DIR_NONE;
    return this.dir[gy * this.n + gx];
  }

  /**
   * How far the player has to walk (px) to reach a world point: Infinity if it is rock, walled off
   * (a sealed cache, the far side of a wall) or outside the window.
   */
  walkDist(x: number, y: number) {
    const gx = Math.floor(x / CELL) - this.ox;
    const gy = Math.floor(y / CELL) - this.oy;
    if (gx < 0 || gy < 0 || gx >= this.n || gy >= this.n) return Infinity;
    const i = gy * this.n + gx;
    const d = this.dist[i];
    return this.blocked[i] === 1 || d === UNREACHED ? Infinity : (d * CELL) / 10;
  }

  blockedAt(x: number, y: number) {
    const gx = Math.floor(x / CELL) - this.ox;
    const gy = Math.floor(y / CELL) - this.oy;
    if (gx < 0 || gy < 0 || gx >= this.n || gy >= this.n) return this.world.isBlockedAt(x, y);
    return this.blocked[gy * this.n + gx] === 1;
  }

  /** Debug overlay: an arrow per visible cell, coloured by distance; obstacles in red. */
  draw(g: Phaser.GameObjects.Graphics, view: Phaser.Geom.Rectangle) {
    g.clear();
    const n = this.n;
    const x0 = Math.max(0, Math.floor(view.x / CELL) - this.ox);
    const y0 = Math.max(0, Math.floor(view.y / CELL) - this.oy);
    const x1 = Math.min(n - 1, Math.floor(view.right / CELL) - this.ox);
    const y1 = Math.min(n - 1, Math.floor(view.bottom / CELL) - this.oy);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const c = cy * n + cx;
        const wx = (cx + this.ox) * CELL;
        const wy = (cy + this.oy) * CELL;
        if (this.blocked[c]) {
          g.fillStyle(0xff3030, 0.25).fillRect(wx, wy, CELL, CELL);
          continue;
        }
        const d = this.dist[c];
        if (d === UNREACHED) continue;
        const k = Math.min(1, d / 2400);
        const col = ((60 + 195 * (1 - k)) << 16) | ((120 + 100 * k) << 8) | 255;
        const di = this.dir[c];
        const mx = wx + CELL / 2;
        const my = wy + CELL / 2;
        if (di >= 8) {
          g.fillStyle(0xffffff, 0.8).fillCircle(mx, my, 2);
          continue;
        }
        const ex = mx + FDX[di] * 6;
        const ey = my + FDY[di] * 6;
        g.lineStyle(1, col, 0.55).lineBetween(mx - FDX[di] * 4, my - FDY[di] * 4, ex, ey);
        g.fillStyle(col, 0.8).fillRect(ex - 1, ey - 1, 2, 2);
      }
  }
}
