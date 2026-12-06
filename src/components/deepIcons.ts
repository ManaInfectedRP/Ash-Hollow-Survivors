/**
 * The Ashen Deep's icons: 16×16 miner's gear drawn in code (lantern, helmet, powder kegs, the cart's
 * wheel...), rendered once to data URLs and used by <Icon id="deep:<id>">.
 */
type C = CanvasRenderingContext2D;
const N = 16;

const IRON = '#5a5a66';
const STEEL = '#8a8f99';
const WOOD = '#6a4a30';
const OAK = '#8a6440';
const BRASS = '#d8b048';
const BRASS_D = '#9a7428';
const FLAME = '#ff9a30';
const FLAME_H = '#ffd070';
const WHITE = '#fff4c0';
const SULPHUR = '#ffe040';
const SULPHUR_D = '#c8a020';
const POWDER = '#2a2630';
const RED = '#c83a28';

function px(c: C, x: number, y: number, col: string) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  c.fillStyle = col;
  c.fillRect(x, y, 1, 1);
}
function rect(c: C, x: number, y: number, w: number, h: number, col: string) {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
}
function line(c: C, x0: number, y0: number, x1: number, y1: number, col: string) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) px(c, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, col);
}
function disc(c: C, cx: number, cy: number, r: number, col: string) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) px(c, x, y, col);
}
function ring(c: C, cx: number, cy: number, r: number, col: string) {
  const steps = Math.ceil(r * 8);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    px(c, cx - 0.5 + Math.cos(a) * r, cy - 0.5 + Math.sin(a) * r, col);
  }
}
/** a 1px dark outline around everything drawn */
function outline(c: C, col = '#0b0810') {
  const img = c.getImageData(0, 0, N, N);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : img.data[(y * N + x) * 4 + 3]);
  const marks: [number, number][] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (a(x, y) === 0 && (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1))) marks.push([x, y]);
  for (const [x, y] of marks) px(c, x, y, col);
}

/** a little flame, its base at (x, y) */
function flame(c: C, x: number, y: number, s = 1) {
  disc(c, x + 0.5, y - 1.5 * s, 2 * s, FLAME);
  line(c, x, y - 2 - 2 * s, x, y - 4 - 2 * s, FLAME);
  disc(c, x + 0.5, y - 1.5 * s, 1.1 * s, FLAME_H);
  px(c, x, y - 1, WHITE);
}

/** a powder keg, top-left at (x, y) */
function keg(c: C, x: number, y: number, w = 7, h = 8) {
  rect(c, x, y, w, h, OAK);
  rect(c, x + 1, y, 1, h, WOOD);
  rect(c, x + w - 2, y, 1, h, WOOD);
  rect(c, x, y + 1, w, 1, IRON);
  rect(c, x, y + h - 2, w, 1, IRON);
}

const DRAW: Record<string, (c: C) => void> = {
  // Lantern Oil: the cart's lantern, burning bright
  lantern: (c) => {
    line(c, 6, 1, 9, 1, STEEL);
    px(c, 5, 2, STEEL);
    px(c, 10, 2, STEEL);
    rect(c, 5, 3, 6, 1, IRON);
    rect(c, 4, 4, 8, 1, STEEL);
    rect(c, 5, 5, 6, 6, FLAME_H);
    rect(c, 7, 6, 2, 4, WHITE);
    px(c, 7, 9, FLAME);
    px(c, 8, 9, FLAME);
    for (const x of [5, 10]) line(c, x, 5, x, 10, IRON);
    rect(c, 4, 11, 8, 1, STEEL);
    rect(c, 5, 12, 6, 1, IRON);
    px(c, 2, 7, FLAME_H);
    px(c, 13, 7, FLAME_H);
    px(c, 3, 4, FLAME);
    px(c, 12, 4, FLAME);
  },
  // Ashen Ward: a miner's helmet, its lamp holding the dark back
  ward: (c) => {
    disc(c, 8, 10, 5.2, BRASS);
    c.clearRect(0, 10, N, 6);
    rect(c, 1, 10, 14, 2, BRASS_D);
    line(c, 5, 6, 7, 5, '#f0d070');
    disc(c, 8, 7.5, 1.8, WHITE);
    px(c, 8, 7, '#ffffff');
    line(c, 10, 6, 14, 3, FLAME_H);
    line(c, 10, 8, 15, 7, FLAME_H);
    px(c, 14, 5, FLAME_H);
    rect(c, 4, 12, 8, 2, '#4a3a30');
  },
  // Brimstone Bunker: a crate heaped with sulphur
  tank: (c) => {
    rect(c, 2, 8, 12, 7, OAK);
    for (const y of [10, 12]) rect(c, 2, y, 12, 1, WOOD);
    rect(c, 2, 8, 1, 7, WOOD);
    rect(c, 13, 8, 1, 7, WOOD);
    line(c, 3, 8, 5, 4, SULPHUR);
    line(c, 5, 4, 7, 8, SULPHUR_D);
    line(c, 6, 8, 9, 2, SULPHUR);
    line(c, 9, 2, 11, 8, SULPHUR_D);
    rect(c, 7, 5, 2, 3, SULPHUR);
    line(c, 10, 8, 12, 5, SULPHUR);
    line(c, 12, 5, 13, 8, SULPHUR_D);
    px(c, 8, 3, WHITE);
  },
  // Torch Satchel: a leather bag with torches poking out
  torches: (c) => {
    line(c, 5, 8, 4, 2, WOOD);
    line(c, 10, 8, 11, 3, WOOD);
    flame(c, 4, 3, 0.9);
    flame(c, 11, 4, 0.9);
    rect(c, 2, 8, 12, 7, '#7a4a2a');
    rect(c, 2, 8, 12, 2, '#5a3420');
    rect(c, 7, 9, 2, 2, BRASS);
    line(c, 2, 14, 13, 14, '#5a3420');
  },
  // Pitch-Soaked Torches: one torch, dripping burning pitch
  torchlife: (c) => {
    line(c, 4, 15, 9, 7, WOOD);
    line(c, 5, 15, 10, 7, OAK);
    rect(c, 8, 5, 4, 3, '#3a2a24');
    flame(c, 10, 5, 1.3);
    px(c, 8, 9, POWDER);
    px(c, 8, 10, POWDER);
    px(c, 12, 9, FLAME);
  },
  // Powder Horn: a brass-capped horn on its strap
  powder: (c) => {
    for (let i = 0; i <= 10; i++) {
      const x = 3 + i;
      const y = 12 - i * 0.8 - Math.sin((i / 10) * Math.PI) * 1.5;
      const r = 0.8 + i * 0.17;
      disc(c, x, y, r, i < 2 ? BRASS : '#d8c8a0');
    }
    disc(c, 13.5, 4, 1.8, BRASS_D);
    line(c, 3, 13, 12, 14, '#5a3420');
    px(c, 2, 12, POWDER);
  },
  // Wider Kegs: a keg in the middle of its own blast
  blast: (c) => {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
      line(c, 8 + dx * 5, 8 + dy * 5, 8 + dx * 7.5, 8 + dy * 7.5, FLAME);
      px(c, 8 + dx * 7.5, 8 + dy * 7.5, FLAME_H);
    }
    keg(c, 5, 4, 6, 8);
  },
  // Packed Powder: a keg marked for danger, its fuse lit
  charge: (c) => {
    keg(c, 3, 5, 9, 10);
    line(c, 5, 8, 9, 12, RED);
    line(c, 9, 8, 5, 12, RED);
    line(c, 8, 5, 10, 2, '#a89880');
    px(c, 11, 1, FLAME_H);
    px(c, 12, 2, FLAME);
    px(c, 11, 3, FLAME);
    disc(c, 13, 13, 1.6, POWDER);
  },
  // Greased Axles: the cart's iron wheel on its rail
  axle: (c) => {
    ring(c, 8, 7, 5, STEEL);
    ring(c, 8, 7, 4.2, IRON);
    line(c, 8, 3, 8, 11, IRON);
    line(c, 4, 7, 12, 7, IRON);
    disc(c, 8, 7, 1.6, BRASS);
    rect(c, 1, 13, 14, 1, STEEL);
    rect(c, 2, 14, 2, 1, WOOD);
    rect(c, 7, 14, 2, 1, WOOD);
    rect(c, 12, 14, 2, 1, WOOD);
    px(c, 12, 11, '#303040');
    px(c, 12, 12, '#303040');
  },
  // Prospector's Pick: a pickaxe struck into a titanite vein
  pick: (c) => {
    // the vein: a pale blue crystal in a lump of rock
    disc(c, 10.5, 11.5, 4.2, '#4a4450');
    disc(c, 10, 11, 3.2, '#5e5866');
    line(c, 9, 13, 11, 8, '#a8d8ff');
    line(c, 10, 13, 12, 9, '#e8f4ff');
    px(c, 13, 12, '#a8d8ff');
    px(c, 8, 10, '#a8d8ff');
    // the haft, then the iron head across its top
    line(c, 2, 14, 9, 4, OAK);
    line(c, 3, 14, 9, 5, WOOD);
    line(c, 4, 3, 7, 2, STEEL);
    line(c, 7, 2, 10, 3, STEEL);
    line(c, 10, 3, 13, 6, STEEL);
    line(c, 4, 4, 7, 3, IRON);
    line(c, 10, 4, 12, 6, IRON);
    px(c, 3, 4, '#c8ccd4');
    px(c, 13, 7, '#c8ccd4');
    px(c, 14, 9, WHITE);
  },
  // a forgotten cache: an iron-banded chest, its lock gleaming
  cache: (c) => {
    // the lid, rounded
    rect(c, 3, 4, 10, 1, WOOD);
    rect(c, 2, 5, 12, 3, OAK);
    rect(c, 2, 5, 12, 1, '#a07a50');
    // the body
    rect(c, 2, 8, 12, 6, OAK);
    rect(c, 2, 8, 12, 1, WOOD);
    rect(c, 2, 13, 12, 1, WOOD);
    // iron bands
    for (const x of [4, 11]) rect(c, x, 4, 1, 10, IRON);
    // the lock
    rect(c, 7, 7, 2, 3, BRASS);
    px(c, 7, 7, '#fff0a0');
    px(c, 8, 9, BRASS_D);
  },
  // Brimstone: the cart's fuel, a sulphur crystal
  brimstone: (c) => {
    line(c, 4, 14, 6, 6, SULPHUR);
    line(c, 6, 6, 8, 14, SULPHUR_D);
    rect(c, 5, 9, 2, 5, SULPHUR);
    line(c, 7, 14, 10, 2, SULPHUR);
    line(c, 10, 2, 12, 14, SULPHUR_D);
    rect(c, 9, 6, 2, 8, SULPHUR);
    px(c, 10, 4, WHITE);
    px(c, 9, 7, WHITE);
  },
};

const cache = new Map<string, string>();

export function deepIcon(id: string) {
  const hit = cache.get(id);
  if (hit !== undefined) return hit;
  let url = '';
  const draw = DRAW[id];
  if (draw && typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    cv.width = N;
    cv.height = N;
    const c = cv.getContext('2d')!;
    draw(c);
    outline(c);
    url = cv.toDataURL();
  }
  cache.set(id, url);
  return url;
}
