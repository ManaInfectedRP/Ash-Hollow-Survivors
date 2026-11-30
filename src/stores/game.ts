import { create } from 'zustand';

export type Screen = 'title' | 'playing' | 'levelup' | 'paused' | 'over';

export interface Offer {
  kind: 'weapon' | 'passive' | 'heal' | 'gold' | 'prestige';
  id: string;
  name: string;
  icon: string;
  /** level after taking it */
  level: number;
  isNew: boolean;
  desc: string;
  /** prestige stars the spell has (after taking this, for a prestige offer) */
  prestige?: number;
}

export interface Slot {
  id: string;
  name: string;
  icon: string;
  level: number;
  max: number;
  prestige?: number;
}

export interface Hud {
  hp: number;
  maxHp: number;
  xp: number;
  xpNext: number;
  level: number;
  time: number;
  kills: number;
  enemies: number;
  fps: number;
  gold: number;
  fieldMs: number;
}

export interface DamageRow {
  id: string;
  name: string;
  icon: string;
  dmg: number;
  level: number;
  prestige?: number;
}

export interface RunResult {
  victory: boolean;
  time: number;
  kills: number;
  level: number;
  gold: number;
  character: string;
  damage: DamageRow[];
}

interface GameState {
  screen: Screen;
  hud: Hud;
  weapons: Slot[];
  passives: Slot[];
  offers: Offer[];
  offerTitle: string;
  boss: { name: string; hp: number; max: number } | null;
  banner: { text: string; id: number } | null;
  result: RunResult | null;
  showFlow: boolean;
  /** floating damage numbers (saved) */
  showDmg: boolean;
  setShowDmg: (on: boolean) => void;
  set: (p: Partial<GameState>) => void;
}

export const useGame = create<GameState>((set) => ({
  screen: 'title',
  hud: { hp: 100, maxHp: 100, xp: 0, xpNext: 1, level: 1, time: 0, kills: 0, enemies: 0, fps: 60, gold: 0, fieldMs: 0 },
  weapons: [],
  passives: [],
  offers: [],
  offerTitle: '',
  boss: null,
  banner: null,
  result: null,
  showFlow: false,
  showDmg: (() => {
    try {
      return localStorage.getItem('ash-survivors-dmgnums') !== '0';
    } catch {
      return true;
    }
  })(),
  setShowDmg: (on) => {
    try {
      localStorage.setItem('ash-survivors-dmgnums', on ? '1' : '0');
    } catch {
      /* private mode */
    }
    set({ showDmg: on });
  },
  set: (p) => set(p),
}));
