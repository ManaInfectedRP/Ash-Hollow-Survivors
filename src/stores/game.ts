import { create } from 'zustand';
import type { Difficulty } from '../game/difficulty';

export type Screen = 'title' | 'playing' | 'levelup' | 'paused' | 'over';

/** the title screen's pages: the main menu, the three Play steps, and the side pages */
export type TitleView = 'main' | 'hero' | 'difficulty' | 'horde' | 'store' | 'skins' | 'top10' | 'achievements' | 'settings' | 'deep';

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
  /** 0..1 */
  momentum: number;
}

export interface DeepHud {
  depth: number;
  /** 0..1 of the way to the vein */
  progress: number;
  /** Hollow Dark stacks */
  dark: number;
  /** the cart is waiting for you */
  waiting: boolean;
  phase: 'ride' | 'vein' | 'guard' | 'loot' | 'exit';
  /** close enough to touch the vein's crystal */
  near: boolean;
  torches: number;
  torchMax: number;
  powder: number;
  powderMax: number;
  /** Titanite gathered on this expedition */
  titanite: number;
  biome: string;
  city: boolean;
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
  /** enemies (bosses included) still alive when you fell / when the run was won */
  remaining: number;
  /** the Ashen King fell (or a checkpoint came) and this run can go on into the endless night */
  canContinue: boolean;
  /** the run ended during the endless night */
  endless: boolean;
  /** an endless-night checkpoint (not an end): cash out, or go on */
  checkpoint: boolean;
  /** on a death: the gold that wasn't banked, and the skill-tree ranks that burned */
  goldLost: number;
  blessingsLost: number;
  charId: string;
  difficulty: Difficulty;
  /** horde size multiplier (1-3) */
  horde: number;
  /** the spell that dealt the most damage (weapon id) */
  bestSkill: string | null;
  score: number;
  /** the cheat menu was used: no achievements, no Top 10 */
  cheated: boolean;
  /** an Ashen Deep node: its depth (no Top 10 for the Deep) */
  deep?: number;
  /** the Ashen Deep: the node just played and what the expedition carries */
  deepRun?: { x: number; y: number; titanite: number; omens: Partial<Record<string, number>>; nodes: number; gold: number };
  /** one id per run: its score is saved once */
  runId: string;
}

interface GameState {
  screen: Screen;
  titleView: TitleView;
  hud: Hud;
  weapons: Slot[];
  passives: Slot[];
  offers: Offer[];
  offerTitle: string;
  boss: { name: string; hp: number; max: number } | null;
  /** the Ashen Deep's HUD (null outside the Deep) */
  deep: DeepHud | null;
  banner: { text: string; id: number } | null;
  result: RunResult | null;
  /** the endless night is on (HUD tag) */
  endless: boolean;
  /** the hero out on the run (the pause menu's Skins page) */
  hero: string | null;
  showFlow: boolean;
  /** floating damage numbers (saved) */
  showDmg: boolean;
  setShowDmg: (on: boolean) => void;
  /** take the first level-up card (and open chests) automatically (saved) */
  autoPick: boolean;
  setAutoPick: (on: boolean) => void;
  /** a small note under the clock (what auto-pick took) */
  toast: { text: string; id: number } | null;
  set: (p: Partial<GameState>) => void;
}

export const useGame = create<GameState>((set) => ({
  screen: 'title',
  titleView: 'main',
  hud: { hp: 100, maxHp: 100, xp: 0, xpNext: 1, level: 1, time: 0, kills: 0, enemies: 0, fps: 60, gold: 0, fieldMs: 0, momentum: 0 },
  weapons: [],
  passives: [],
  offers: [],
  offerTitle: '',
  boss: null,
  deep: null,
  banner: null,
  result: null,
  endless: false,
  hero: null,
  showFlow: false,
  showDmg: (() => {
    try {
      return localStorage.getItem('ash-survivors-dmgnums') !== '0';
    } catch {
      return true;
    }
  })(),
  autoPick: (() => {
    try {
      return localStorage.getItem('ash-survivors-autopick') === '1';
    } catch {
      return false;
    }
  })(),
  setAutoPick: (on) => {
    try {
      localStorage.setItem('ash-survivors-autopick', on ? '1' : '0');
    } catch {
      /* private mode */
    }
    set({ autoPick: on });
  },
  toast: null,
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
