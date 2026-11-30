import type Phaser from 'phaser';
import { mulberry32 } from '../rng';

/** Procedural textures: glows, rings, orbs, gems and the tiling graveyard ground. */
function canvas(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h)!;
  draw(tex.context);
  tex.refresh();
  return tex;
}

function radial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, stops: [number, string][]) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

export function buildTextures(scene: Phaser.Scene) {
  canvas(scene, 'px', 2, 2, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 2, 2);
  });
  canvas(scene, 'glow', 64, 64, (c) =>
    radial(c, 32, 32, 32, [
      [0, 'rgba(255,255,255,1)'],
      [0.25, 'rgba(255,255,255,0.55)'],
      [0.6, 'rgba(255,255,255,0.14)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  );
  canvas(scene, 'ring', 128, 128, (c) =>
    radial(c, 64, 64, 64, [
      [0, 'rgba(255,255,255,0)'],
      [0.7, 'rgba(255,255,255,0.05)'],
      [0.88, 'rgba(255,255,255,0.9)'],
      [0.93, 'rgba(255,255,255,1)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  );
  canvas(scene, 'disc', 128, 128, (c) =>
    radial(c, 64, 64, 64, [
      [0, 'rgba(255,255,255,0.35)'],
      [0.85, 'rgba(255,255,255,0.5)'],
      [0.95, 'rgba(255,255,255,1)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  );
  canvas(scene, 'smoke', 32, 32, (c) =>
    radial(c, 16, 16, 16, [
      [0, 'rgba(255,255,255,0.8)'],
      [0.6, 'rgba(255,255,255,0.35)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  );
  canvas(scene, 'scorch', 64, 64, (c) => {
    const rnd = mulberry32(7);
    radial(c, 32, 32, 32, [
      [0, 'rgba(8,4,4,0.85)'],
      [0.55, 'rgba(14,8,6,0.55)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    c.fillStyle = 'rgba(4,2,2,0.6)';
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 10 + rnd() * 18;
      c.fillRect(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 2, 2);
    }
  });
  canvas(scene, 'shadow', 16, 6, (c) => {
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath();
    c.ellipse(8, 3, 8, 3, 0, 0, Math.PI * 2);
    c.fill();
  });
  canvas(scene, 'spark', 7, 7, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(3, 0, 1, 7);
    c.fillRect(0, 3, 7, 1);
    c.fillRect(2, 2, 3, 3);
  });
  canvas(scene, 'orb', 14, 14, (c) => {
    radial(c, 7, 7, 7, [
      [0, '#ffffff'],
      [0.35, '#d8f6ff'],
      [0.6, 'rgba(90,200,255,0.8)'],
      [1, 'rgba(40,90,255,0)'],
    ]);
  });
  canvas(scene, 'fireball', 18, 18, (c) => {
    radial(c, 9, 9, 9, [
      [0, '#fffbe0'],
      [0.3, '#ffd060'],
      [0.6, 'rgba(255,110,20,0.85)'],
      [1, 'rgba(200,30,0,0)'],
    ]);
  });
  canvas(scene, 'eshot', 10, 10, (c) => {
    radial(c, 5, 5, 5, [
      [0, '#ffe6ff'],
      [0.4, '#ff5aa0'],
      [1, 'rgba(120,0,60,0)'],
    ]);
  });
  canvas(scene, 'shard', 4, 6, (c) => {
    c.fillStyle = '#dff6ff';
    c.fillRect(1, 0, 2, 6);
    c.fillRect(0, 2, 4, 2);
  });

  // XP gems: small blue, green, big red (merged)
  const gems = canvas(scene, 'gems', 40, 12, (c) => {
    const gem = (ox: number, w: number, h: number, dark: string, mid: string, light: string) => {
      const cx = ox + 5;
      const top = 6 - h / 2;
      for (let y = 0; y < h; y++) {
        const half = Math.round((y < h / 2 ? y / (h / 2) : (h - 1 - y) / (h / 2)) * (w / 2));
        for (let x = -half; x <= half; x++) {
          c.fillStyle = x < 0 && y < h / 2 ? light : x > 0 || y > h / 2 ? dark : mid;
          c.fillRect(cx + x, top + y, 1, 1);
        }
      }
      c.fillStyle = '#ffffff';
      c.fillRect(cx - 1, top + 2, 1, 1);
    };
    gem(0, 6, 8, '#1d4fb8', '#3c8cff', '#a8dcff');
    gem(10, 6, 9, '#1b8a3c', '#3ed46a', '#b6ffc8');
    gem(20, 8, 11, '#a0142a', '#ff3a52', '#ffc0c8');
    // gold coin
    const rows = ['..xxxx..', '.xyyyyx.', 'xyywwyyx', 'xyywyyyx', 'xyyyyyzx', 'xyyyyzzx', '.xyzzzx.', '..xxxx..'];
    const col: Record<string, string> = { x: '#6a4410', y: '#f0c040', w: '#fff6c0', z: '#c08a20' };
    rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && ((c.fillStyle = col[ch]), c.fillRect(31 + x, 2 + y, 1, 1))));
  });
  gems.add('g0', 0, 0, 0, 10, 12);
  gems.add('g1', 0, 10, 0, 10, 12);
  gems.add('g2', 0, 20, 0, 10, 12);
  gems.add('coin', 0, 30, 0, 10, 12);

  canvas(scene, 'chest', 16, 14, (c) => {
    c.fillStyle = '#3a210f';
    c.fillRect(1, 3, 14, 10);
    c.fillStyle = '#7a4a1c';
    c.fillRect(2, 4, 12, 8);
    c.fillStyle = '#9a6228';
    c.fillRect(2, 4, 12, 3);
    c.fillStyle = '#e8c050';
    c.fillRect(1, 7, 14, 1);
    c.fillRect(7, 6, 2, 4);
    c.fillRect(1, 3, 1, 10);
    c.fillRect(14, 3, 1, 10);
    c.fillStyle = '#fff3a0';
    c.fillRect(7, 7, 1, 1);
  });

  buildGround(scene);
}

/** A 256×256 seamless tile of dark earth, moss, pebbles and cracks. */
function buildGround(scene: Phaser.Scene) {
  const S = 256;
  canvas(scene, 'ground', S, S, (ctx) => {
    const rnd = mulberry32(1337);
    const img = ctx.createImageData(S, S);
    const d = img.data;
    // tileable value noise (lattice wraps)
    const lattice = (n: number) => {
      const v = new Float32Array(n * n);
      for (let i = 0; i < v.length; i++) v[i] = rnd();
      return (x: number, y: number) => {
        const fx = (x / S) * n;
        const fy = (y / S) * n;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const at = (i: number, j: number) => v[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        return a + (b - a) * sy;
      };
    };
    const n1 = lattice(4);
    const n2 = lattice(8);
    const n3 = lattice(32);
    const set = (x: number, y: number, r: number, g: number, b: number) => {
      const i = ((((y % S) + S) % S) * S + (((x % S) + S) % S)) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    };
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const n = n1(x, y) * 0.55 + n2(x, y) * 0.3 + n3(x, y) * 0.15;
        const moss = Math.max(0, Math.min(1, (n - 0.5) * 3));
        const j = (rnd() - 0.5) * 6;
        // dirt #221c22 → moss #19221b
        const r = 34 - 9 * moss + j;
        const g = 28 + 6 * moss + j;
        const b = 34 - 7 * moss + j;
        set(x, y, r, g, b);
      }
    // pebbles
    for (let i = 0; i < 220; i++) {
      const x = Math.floor(rnd() * S);
      const y = Math.floor(rnd() * S);
      const w = 1 + Math.floor(rnd() * 3);
      const h = 1 + Math.floor(rnd() * 2);
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) set(x + xx, y + yy, 50, 46, 56);
      set(x, y, 66, 62, 72);
      set(x, y + h, 18, 15, 20);
    }
    // cracks
    for (let i = 0; i < 40; i++) {
      let x = Math.floor(rnd() * S);
      let y = Math.floor(rnd() * S);
      const len = 5 + Math.floor(rnd() * 14);
      for (let k = 0; k < len; k++) {
        set(x, y, 16, 13, 18);
        x += rnd() < 0.5 ? 1 : 0;
        y += rnd() < 0.6 ? 1 : -1 + Math.floor(rnd() * 2);
      }
    }
    // grass tufts
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(rnd() * S);
      const y = Math.floor(rnd() * S);
      const blades = 2 + Math.floor(rnd() * 3);
      for (let b = 0; b < blades; b++) {
        const h = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < h; k++) set(x + b - 1, y - k, 38, 54 + k * 6, 34);
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
