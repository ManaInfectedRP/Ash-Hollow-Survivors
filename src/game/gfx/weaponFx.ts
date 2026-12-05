import type Phaser from 'phaser';
import type { WeaponFx } from '../cosmetics';

/**
 * What a weapon skin sheds along the blade while it's held: an emitter config, the glow behind it,
 * and how many motes a second. Embers rise, venom and blood drip, frost and petals drift down.
 */
export interface WeaponAura {
  glow: number;
  rate: number;
  cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
}

const base = (tint: number[], speedY: [number, number], life: [number, number], extra: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {}) => ({
  lifespan: { min: life[0], max: life[1] },
  speedX: { min: -8, max: 8 },
  speedY: { min: speedY[0], max: speedY[1] },
  scale: { start: 1, end: 0 },
  alpha: { start: 1, end: 0 },
  tint,
  blendMode: 'ADD' as const,
  emitting: false,
  ...extra,
});

export const WEAPON_AURA: Record<WeaponFx, WeaponAura> = {
  ember: { glow: 0xff6a20, rate: 14, cfg: base([0xfff0b0, 0xffa030, 0xff5a10], [-40, -15], [350, 700]) },
  frost: { glow: 0x6ac8ff, rate: 10, cfg: base([0xffffff, 0xbfe8ff, 0x7ac8ff], [4, 18], [500, 900]) },
  venom: { glow: 0x60d030, rate: 10, cfg: base([0xd0ff90, 0x9aff5a, 0x40a020], [20, 45], [400, 700]) },
  void: { glow: 0x9040ff, rate: 12, cfg: base([0xf0d0ff, 0xb060ff, 0x7020c0], [-15, 15], [300, 600], { speedX: { min: -15, max: 15 } }) },
  soul: { glow: 0x5aa0ff, rate: 10, cfg: base([0xe8f8ff, 0x8ad0ff, 0x3a8ae0], [-30, -10], [500, 900]) },
  holy: { glow: 0xffd060, rate: 10, cfg: base([0xffffff, 0xfff0a0, 0xe0b840], [-25, -5], [400, 800]) },
  blood: { glow: 0xd02030, rate: 9, cfg: base([0xff8070, 0xe03040, 0xa01020], [25, 55], [350, 650], { blendMode: 'NORMAL' }) },
  storm: { glow: 0xffe040, rate: 12, cfg: base([0xffffff, 0xffffd0, 0xffe040], [-30, 30], [120, 260], { speedX: { min: -40, max: 40 } }) },
  sakura: { glow: 0xff90c0, rate: 7, cfg: base([0xffffff, 0xffb0d0, 0xd070a0], [10, 25], [700, 1200], { speedX: { min: -20, max: 5 }, blendMode: 'NORMAL' }) },
  tide: { glow: 0x40e0d0, rate: 10, cfg: base([0xd0fff8, 0x40e0d0, 0x1a7a80], [-25, -5], [400, 800]) },
  ash: { glow: 0xff5a10, rate: 16, cfg: base([0xffd080, 0xff5a10, 0x3a3034], [-35, -12], [400, 900]) },
  blaze: { glow: 0xffe0a0, rate: 16, cfg: base([0xffffff, 0xfff6d8, 0xffc850], [-45, -20], [300, 600]) },
  prism: { glow: 0xffffff, rate: 16, cfg: base([0xff4060, 0xffc040, 0x60ff80, 0x40d0ff, 0xa060ff, 0xff60e0], [-30, -8], [400, 800]) },
  candy: { glow: 0xff4050, rate: 9, cfg: base([0xffffff, 0xf0f6ff, 0xff4050], [8, 22], [700, 1200], { speedX: { min: -14, max: 14 }, blendMode: 'NORMAL' }) },
  eggshell: { glow: 0xffc0e0, rate: 9, cfg: base([0xffb0d8, 0xa8d8f0, 0xd0f0a8, 0xfff0a0], [-20, 10], [500, 900], { speedX: { min: -20, max: 20 }, blendMode: 'NORMAL' }) },
  maypole: { glow: 0xffe060, rate: 8, cfg: base([0x4a8aff, 0xffd030, 0xffffff, 0x70d050], [6, 20], [700, 1200], { speedX: { min: -16, max: 6 }, blendMode: 'NORMAL' }) },
  jack: { glow: 0xff7a10, rate: 13, cfg: base([0xffc060, 0xff7a10, 0x9a40ff, 0x60ff60], [-40, -15], [350, 700]) },
};
