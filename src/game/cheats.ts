import { create } from 'zustand';
import { SEASONS, type Season } from './seasons';

/**
 * The cheat menu: only with ?debug in the URL. Toggles are saved (so a reload keeps them); actions
 * go to the running scene over the bus ('cheat', action, arg). A run that uses any cheat gets no
 * achievements and can't be saved to the Top 10.
 */
export const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

export interface CheatFlags {
  /** take no damage */
  god: boolean;
  /** the Grasping Dead never rise where you stand still */
  noGrasp: boolean;
  /** the director stops: no new enemies, events or bosses */
  noSpawns: boolean;
  /** ×1000 damage */
  oneHit: boolean;
  /** cooldowns ×0.25 */
  rapid: boolean;
  /** pickup range ×12 */
  magnet: boolean;
  /** game speed */
  speed: number;
  /** wear the achievement skins without the achievements (looks only: not a cheat for the run) */
  allSkins: boolean;
  /** the holiday the Store thinks it is: 'auto' (the calendar), 'none', or one holiday */
  season: 'auto' | 'none' | Season;
}

const OFF: CheatFlags = { god: false, noGrasp: false, noSpawns: false, oneHit: false, rapid: false, magnet: false, speed: 1, allSkins: false, season: 'auto' };
const KEY = 'ash-survivors-cheats';

function load(): CheatFlags {
  if (!DEBUG) return { ...OFF };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CheatFlags>;
    const out = { ...OFF };
    for (const k of Object.keys(OFF) as (keyof CheatFlags)[]) if (typeof s[k] === typeof OFF[k]) (out as Record<string, unknown>)[k] = s[k];
    out.speed = [0.5, 1, 2, 4].includes(out.speed) ? out.speed : 1;
    if (out.season !== 'auto' && out.season !== 'none' && !SEASONS.some((x) => x.id === out.season)) out.season = 'auto';
    return out;
  } catch {
    return { ...OFF };
  }
}

interface CheatState extends CheatFlags {
  set: (p: Partial<CheatFlags>) => void;
  reset: () => void;
}

export const useCheats = create<CheatState>((set, get) => {
  const commit = (p: Partial<CheatFlags>) => {
    set(p);
    const s = get();
    const flags: CheatFlags = { god: s.god, noGrasp: s.noGrasp, noSpawns: s.noSpawns, oneHit: s.oneHit, rapid: s.rapid, magnet: s.magnet, speed: s.speed, allSkins: s.allSkins, season: s.season };
    try {
      localStorage.setItem(KEY, JSON.stringify(flags));
    } catch {
      /* private mode */
    }
  };
  return { ...load(), set: commit, reset: () => commit({ ...OFF }) };
});

/** a cheat is on (anything but the defaults) */
export function cheating() {
  const s = useCheats.getState();
  return s.god || s.noGrasp || s.noSpawns || s.oneHit || s.rapid || s.magnet || s.speed !== 1;
}

export type CheatAction =
  | 'level'
  | 'level10'
  | 'maxSpells'
  | 'heal'
  | 'killAll'
  | 'killBosses'
  | 'boss'
  | 'skip'
  | 'runGold'
  | 'chest'
  | 'shard'
  | 'incursion'
  | 'die';
