import type { Fx } from '../core/Fx';

/**
 * Level-up effects (cosmetics.ts): what bursts out of the hero on a level-up. Pure show – the
 * knockback every level-up has is the same whichever is equipped. Built from Fx's pooled flashes,
 * rings, bolts and emitters, so they cost nothing between level-ups.
 */
type Play = (fx: Fx, x: number, y: number, later: (ms: number, fn: () => void) => void) => void;

const TAU = Math.PI * 2;

/** a flash that drifts (vx, vy px/s) as it fades */
function mote(fx: Fx, x: number, y: number, r0: number, r1: number, tint: number, dur: number, vx: number, vy: number, alpha = 1) {
  const e = fx.flash(x, y, r0, r1, tint, dur, alpha);
  e.vx = vx;
  e.vy = vy;
}

export const LEVEL_UP_FX: Record<string, Play> = {
  // the plain one: a golden ring
  default: (fx, x, y) => {
    fx.ring(x, y, 8, 120, 0xffe080, 0.6, 1);
  },

  'lvl:nova': (fx, x, y, later) => {
    fx.explosion(x, y, 70, 'fire', true);
    for (let i = 0; i < 3; i++) later(i * 110, () => fx.ring(x, y, 10, 120 + i * 50, i % 2 ? 0xffc060 : 0xff5a1a, 0.55, 1));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      mote(fx, x, y, 8, 3, 0xff7a20, 0.6, Math.cos(a) * 220, Math.sin(a) * 220, 0.9);
    }
  },

  'lvl:thunder': (fx, x, y, later) => {
    fx.flash(x, y, 30, 160, 0x9ab0ff, 0.35, 0.5);
    for (let i = 0; i < 8; i++)
      later(i * 45, () => {
        const a = Math.random() * TAU;
        const d = 30 + Math.random() * 70;
        const tx = x + Math.cos(a) * d;
        const ty = y + Math.sin(a) * d;
        fx.bolt(tx + (Math.random() - 0.5) * 40, ty - 220, tx, ty, 0x9ab0ff, 2.5, 0.28);
        fx.flash(tx, ty, 6, 40, 0xe8f0ff, 0.25, 1);
        fx.sparks.explode(6, tx, ty);
      });
    later(380, () => fx.ring(x, y, 10, 140, 0xc8d8ff, 0.4, 0.9));
  },

  'lvl:frost': (fx, x, y, later) => {
    fx.flash(x, y, 10, 70, 0xd8f4ff, 0.4, 1);
    fx.frostE.explode(30, x, y);
    // six petals of ice that open out, then a second ring of six between them
    for (let k = 0; k < 2; k++)
      later(k * 140, () => {
        for (let i = 0; i < 6; i++) {
          const a = ((i + k * 0.5) / 6) * TAU;
          mote(fx, x, y, 14, 6, k ? 0x7ac8ff : 0xbfe8ff, 0.55, Math.cos(a) * 170, Math.sin(a) * 170, 1);
        }
      });
    later(160, () => fx.ring(x, y, 8, 110, 0x5ab8ff, 0.5, 0.9));
  },

  'lvl:souls': (fx, x, y, later) => {
    fx.flash(x, y, 10, 60, 0xa0f0ff, 0.5, 0.9);
    // a pillar of souls going up...
    for (let i = 0; i < 18; i++) later(i * 18, () => mote(fx, x + (Math.random() - 0.5) * 18, y, 6, 3, i % 2 ? 0x5a9cff : 0xd8f6ff, 0.7, 0, -260 - Math.random() * 120, 1));
    // ...and raining down all around
    later(420, () => {
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * TAU;
        const d = 20 + Math.random() * 90;
        mote(fx, x + Math.cos(a) * d, y + Math.sin(a) * d - 90, 5, 2, 0xa0f0ff, 0.5, 0, 180, 0.9);
      }
      fx.ring(x, y, 10, 120, 0x6ac8ff, 0.5, 0.8);
    });
  },

  'lvl:venom': (fx, x, y, later) => {
    fx.decal(x, y, 70, 0x3a8a20, 0.9, 0.5, 0);
    fx.flash(x, y, 20, 110, 0x80ff40, 0.6, 0.6);
    fx.venomE.explode(40, x, y);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + Math.random() * 0.3;
      later(i * 20, () => mote(fx, x, y, 10, 22, 0x9aff5a, 0.8, Math.cos(a) * 90, Math.sin(a) * 90, 0.5));
    }
    later(120, () => fx.ring(x, y, 10, 120, 0x9aff5a, 0.5, 0.8));
  },

  'lvl:ashtide': (fx, x, y, later) => {
    fx.decal(x, y, 30, 0x0a0608, 0.6, 0.9, 0);
    fx.smoke.explode(18, x, y);
    fx.ring(x, y, 10, 200, 0x9a2050, 0.7, 1);
    later(90, () => fx.ring(x, y, 10, 170, 0xff3050, 0.55, 0.8));
    fx.embers.explode(36, x, y);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      mote(fx, x, y, 7, 2, i % 3 ? 0xff3050 : 0xff8ac0, 0.7, Math.cos(a) * 260, Math.sin(a) * 260, 0.8);
    }
    fx.shake(0.35);
  },

  'lvl:eclipse': (fx, x, y, later) => {
    // the sun goes dark...
    fx.decal(x, y, 90, 0x000000, 0.55, 0.85, 0);
    fx.ring(x, y, 70, 30, 0xfff0b0, 0.45, 1);
    // ...then flares
    later(320, () => {
      fx.flash(x, y, 20, 180, 0xfff6c8, 0.45, 1);
      fx.ring(x, y, 20, 220, 0xffd060, 0.6, 1);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        mote(fx, x + Math.cos(a) * 30, y + Math.sin(a) * 30, 6, 2, 0xfff0b0, 0.6, Math.cos(a) * 200, Math.sin(a) * 200, 1);
      }
      fx.sparks.explode(30, x, y);
      fx.shake(0.3);
    });
  },
};

export function playLevelUp(id: string | null, fx: Fx, x: number, y: number, later: (ms: number, fn: () => void) => void) {
  (LEVEL_UP_FX[id ?? 'default'] ?? LEVEL_UP_FX.default)(fx, x, y, later);
}
