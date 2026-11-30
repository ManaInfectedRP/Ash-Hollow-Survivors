/**
 * Spell icons: 16×16 pixel art drawn in code, each showing what the spell does (the item atlas only
 * has weapons and gear). Rendered once to data URLs and used by <Icon id="spell:<id>">.
 */
type C = CanvasRenderingContext2D;
const N = 16;

function px(c: C, x: number, y: number, col: string) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  c.fillStyle = col;
  c.fillRect(x, y, 1, 1);
}
function line(c: C, x0: number, y0: number, x1: number, y1: number, col: string) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) px(c, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, col);
}
function disc(c: C, cx: number, cy: number, r: number, col: string) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) px(c, x, y, col);
}
/** a circle outline, optionally drawn only every `dash` steps around */
function ring(c: C, cx: number, cy: number, r: number, col: string, from = 0, to = Math.PI * 2, dash = 0) {
  const steps = Math.ceil(r * 8);
  for (let i = 0; i <= steps; i++) {
    if (dash && Math.floor(i / dash) % 2) continue;
    const a = from + ((to - from) * i) / steps;
    px(c, cx - 0.5 + Math.cos(a) * r, cy - 0.5 + Math.sin(a) * r, col);
  }
}
function erase(c: C, cx: number, cy: number, r: number) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) c.clearRect(x, y, 1, 1);
}
/** a 1px dark outline around everything drawn, so icons read on any background */
function outline(c: C, col = '#0b0810') {
  const img = c.getImageData(0, 0, N, N);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : img.data[(y * N + x) * 4 + 3]);
  const marks: [number, number][] = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (a(x, y) === 0 && (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1))) marks.push([x, y]);
  for (const [x, y] of marks) px(c, x, y, col);
}

const DRAW: Record<string, (c: C) => void> = {
  // a homing soul: blue orb with a comet tail
  bolt(c) {
    for (let i = 0; i < 7; i++) {
      px(c, 2 + i, 13 - i, i < 3 ? '#2a5aa8' : '#4a90e0');
      px(c, 3 + i, 13 - i, i < 3 ? '#1e3e78' : '#2a5aa8');
    }
    disc(c, 10.5, 5.5, 3.4, '#4aa8ff');
    disc(c, 10.5, 5.5, 2.2, '#bfe8ff');
    px(c, 9, 4, '#ffffff');
    px(c, 14, 10, '#bfe8ff');
    px(c, 4, 4, '#9ad0ff');
  },
  // a fireball
  ember(c) {
    px(c, 3, 12, '#b02810');
    px(c, 4, 11, '#ff6a1a');
    px(c, 3, 11, '#ff6a1a');
    px(c, 5, 11, '#b02810');
    px(c, 4, 12, '#b02810');
    px(c, 5, 10, '#ffa030');
    disc(c, 9.5, 6.5, 4.6, '#b02810');
    disc(c, 9.5, 6.5, 3.7, '#ff6a1a');
    disc(c, 10, 6, 2.4, '#ffc040');
    disc(c, 10.3, 5.7, 1.2, '#fff3c0');
    px(c, 2, 7, '#ffa030');
    px(c, 13, 13, '#ff6a1a');
  },
  // swords circling a centre
  blades(c) {
    ring(c, 8, 8, 6.2, '#4a8ad0', 0, Math.PI * 2, 2);
    disc(c, 8, 8, 1.4, '#9ad0ff');
    for (const deg of [-60, 60, 180]) {
      const a = (deg * Math.PI) / 180;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let t = 3; t <= 7; t++) px(c, 7.5 + ca * t, 7.5 + sa * t, t === 7 ? '#ffffff' : '#dfeefc');
      px(c, 7.5 + ca * 3 - sa, 7.5 + sa * 3 + ca, '#c0a050');
      px(c, 7.5 + ca * 3 + sa, 7.5 + sa * 3 - ca, '#c0a050');
    }
  },
  // a spinning axe with its return arc
  axes(c) {
    ring(c, 8, 8, 6.8, '#ffa060', Math.PI * 0.55, Math.PI * 1.25, 1);
    px(c, 2, 11, '#ffa060');
    px(c, 1, 10, '#ffa060');
    line(c, 4, 12, 10, 6, '#7a4a20');
    disc(c, 11, 5, 3.4, '#c8d0d8');
    disc(c, 11.5, 4.5, 2, '#e8eef4');
    erase(c, 8.6, 7.6, 1.8);
    line(c, 4, 12, 10, 6, '#7a4a20');
  },
  // three thrown knives with speed lines
  knives(c) {
    const knife = (x: number, y: number) => {
      px(c, x, y, '#6a4020');
      px(c, x + 1, y, '#6a4020');
      for (let i = 2; i < 6; i++) px(c, x + i, y, '#dfe8f0');
      px(c, x + 6, y, '#ffffff');
      px(c, x - 2, y, '#5a6a80');
      px(c, x - 4, y, '#3a4a60');
    };
    knife(6, 4);
    knife(8, 8);
    knife(5, 12);
  },
  // a snowflake
  frost(c) {
    line(c, 8, 1, 8, 14, '#bfe8ff');
    line(c, 2, 4, 14, 11, '#bfe8ff');
    line(c, 2, 11, 14, 4, '#bfe8ff');
    for (const [x, y] of [
      [7, 2],
      [9, 2],
      [7, 13],
      [9, 13],
      [3, 3],
      [13, 12],
      [3, 12],
      [13, 3],
    ])
      px(c, x, y, '#7ac8ff');
    disc(c, 8.5, 7.5, 1.6, '#ffffff');
  },
  // a storm cloud and its bolt
  storm(c) {
    disc(c, 5, 6, 3.2, '#4a5068');
    disc(c, 9.5, 4.8, 3.8, '#4a5068');
    disc(c, 12.5, 6.5, 2.7, '#4a5068');
    disc(c, 9, 4, 2, '#7a8098');
    disc(c, 5, 5.3, 1.6, '#6a7088');
    const bolt: [number, number][] = [
      [9, 8],
      [7, 11],
      [10, 11],
      [7, 15],
    ];
    for (let i = 0; i < bolt.length - 1; i++) {
      line(c, bolt[i][0], bolt[i][1], bolt[i + 1][0], bolt[i + 1][1], '#ffe860');
      line(c, bolt[i][0] + 1, bolt[i][1], bolt[i + 1][0] + 1, bolt[i + 1][1], '#fff8c0');
    }
  },
  // a burning star coming down: a thick fiery trail into a glowing rock
  meteor(c) {
    for (let i = 0; i < 9; i++) {
      const col = i < 3 ? '#8a1a0a' : i < 6 ? '#e04a10' : '#ff9a20';
      for (let w = -1; w <= 1; w++) px(c, i + 1 + w, i + 1 - w, w === 0 && i > 4 ? '#ffd060' : col);
    }
    disc(c, 11, 11, 3.9, '#ff7a1a');
    disc(c, 11, 11, 2.9, '#ffd060');
    disc(c, 11.4, 11.4, 1.7, '#fff6d0');
    px(c, 15, 9, '#ffa030');
    px(c, 9, 15, '#ffa030');
    px(c, 15, 14, '#ff6a1a');
  },
  // a holy circle on the ground with pillars of light rising from it
  aura(c) {
    for (const [x, top] of [
      [3, 5],
      [6, 2],
      [9, 2],
      [12, 5],
    ] as const)
      for (let y = top; y < 11; y++) px(c, x, y, y < top + 2 ? '#fff9d8' : '#ffe890');
    for (let x = 1; x < 15; x++) {
      const t = (x - 7.5) / 6.5;
      const h = Math.sqrt(Math.max(0, 1 - t * t)) * 2.6;
      for (let y = Math.ceil(11 - h); y <= Math.floor(11 + h); y++) px(c, x, y, '#b08a20');
      px(c, x, 11 - h, '#ffd060');
      px(c, x, 11 + h, '#ffd060');
    }
    disc(c, 8, 11.5, 1.6, '#fff6c0');
  },
  // a bolt jumping between three bodies
  chain(c) {
    const nodes: [number, number][] = [
      [2, 12],
      [8, 3],
      [14, 11],
    ];
    const zig = (a: [number, number], b: [number, number]) => {
      const m: [number, number] = [(a[0] + b[0]) / 2 + 1.5, (a[1] + b[1]) / 2 + 1];
      line(c, a[0], a[1], m[0], m[1], '#7ac8ff');
      line(c, m[0], m[1], b[0], b[1], '#e0f6ff');
    };
    zig(nodes[0], nodes[1]);
    zig(nodes[1], nodes[2]);
    for (const [x, y] of nodes) {
      disc(c, x + 0.5, y + 0.5, 1.8, '#9ad8ff');
      px(c, x, y, '#ffffff');
    }
  },
  // a scythe and its sweep
  scythe(c) {
    ring(c, 8, 9, 6.5, '#c0a8ff', Math.PI * 0.95, Math.PI * 1.85, 1);
    line(c, 3, 14, 10, 3, '#6a4a2a');
    const blade: [number, number][] = [
      [10, 3],
      [9, 2],
      [8, 2],
      [7, 2],
      [6, 2],
      [5, 3],
      [4, 4],
      [3, 5],
    ];
    for (const [x, y] of blade) px(c, x, y, '#e4e8f0');
    for (const [x, y] of blade.slice(1, 6)) px(c, x, y + 1, '#8a90a8');
  },
  // a poison pool with bubbles
  venom(c) {
    for (let x = 1; x < 15; x++) {
      const t = (x - 7.5) / 6.5;
      const h = Math.sqrt(Math.max(0, 1 - t * t)) * 2.4;
      for (let y = Math.round(12 - h); y <= Math.round(12 + h); y++) px(c, x, y, '#3a8a20');
    }
    for (let x = 4; x < 12; x++) px(c, x, 11, '#6ad040');
    px(c, 5, 11, '#b6ff80');
    ring(c, 6, 7, 1.6, '#9aff5a');
    ring(c, 10.5, 5, 2, '#9aff5a');
    px(c, 8, 2, '#9aff5a');
    px(c, 10, 5, '#d0ffa0');
  },
  // a beam of light from a bright flare
  lance(c) {
    for (let x = 4; x < 16; x++) {
      px(c, x, 6, '#ff9a30');
      px(c, x, 10, '#ff9a30');
      px(c, x, 7, '#ffd070');
      px(c, x, 9, '#ffd070');
      px(c, x, 8, '#ffffff');
    }
    line(c, 3, 3, 3, 13, '#fff3c0');
    line(c, 0, 8, 6, 8, '#ffffff');
    px(c, 1, 5, '#ffe7a0');
    px(c, 5, 11, '#ffe7a0');
    px(c, 1, 11, '#ffe7a0');
    px(c, 5, 5, '#ffe7a0');
    disc(c, 3.5, 8.5, 1.6, '#ffffff');
  },
  // a purple spiral
  vortex(c) {
    ring(c, 8, 8, 7, '#4a2aa0', 0, Math.PI * 2, 2);
    for (let th = 0; th < Math.PI * 4.2; th += 0.12) {
      const r = 0.45 * th;
      const col = r > 4.5 ? '#8a4aff' : r > 2.5 ? '#c08aff' : '#f0e0ff';
      px(c, 7.5 + Math.cos(th) * r, 7.5 + Math.sin(th) * r, col);
    }
    px(c, 8, 8, '#ffffff');
  },
  // a shield with orbit arcs
  aegis(c) {
    ring(c, 8, 8, 7.3, '#80c0ff', -0.9, 0.2, 0);
    ring(c, 8, 8, 7.3, '#80c0ff', 2.2, 3.3, 0);
    const rows: [number, number, number][] = [
      [3, 5, 10],
      [4, 4, 11],
      [5, 4, 11],
      [6, 4, 11],
      [7, 4, 11],
      [8, 4, 11],
      [9, 5, 10],
      [10, 5, 10],
      [11, 6, 9],
      [12, 7, 8],
    ];
    for (const [y, x0, x1] of rows)
      for (let x = x0; x <= x1; x++) px(c, x, y, x === x0 || x === x1 || y === 3 || y === 12 ? '#7a5a20' : '#c8a040');
    line(c, 7, 4, 7, 10, '#fff0b0');
    line(c, 8, 4, 8, 10, '#fff0b0');
    line(c, 5, 6, 10, 6, '#fff0b0');
  },
  // rings of lightning pulsing out
  shock(c) {
    ring(c, 8, 8, 6.6, '#3a8ae0', 0, Math.PI * 2, 3);
    ring(c, 8, 8, 4, '#9ad8ff');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      px(c, 7.5 + Math.cos(a) * 6.6, 7.5 + Math.sin(a) * 6.6, '#e0f6ff');
    }
    disc(c, 8, 8, 1.8, '#e0f6ff');
    px(c, 7, 7, '#ffffff');
    line(c, 8, 1, 9, 3, '#e0f6ff');
    line(c, 14, 9, 12, 10, '#e0f6ff');
    line(c, 3, 13, 4, 11, '#e0f6ff');
  },
};

const cache = new Map<string, string>();

/** data URL of a spell's icon ('' when unknown or there is no DOM) */
export function spellIcon(id: string) {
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

export const SPELL_ICON_IDS = Object.keys(DRAW);
