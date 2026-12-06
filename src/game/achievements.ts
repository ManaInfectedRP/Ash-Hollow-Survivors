import { create } from 'zustand';
import { BOSSES } from './data/bosses';
import { CHARACTERS } from './data/characters';
import { MAX_SPELLS } from './weapons/arsenal';
import { ASCEND, STARTERS, SHOP, useMeta } from './meta';
import type { Difficulty } from './difficulty';
import { sfx } from './systems/Sfx';
import { COSMETICS, achEmbers, useCos } from './cosmetics';

/**
 * Achievements: unlocked once, kept forever (a death never takes one away), each paying a little
 * gold into the bank. Saved in localStorage next to the meta save.
 */
export type AchGroup = 'night' | 'slaughter' | 'bosses' | 'power' | 'events' | 'deep' | 'collection';

export const ACH_GROUPS: { id: AchGroup; name: string }[] = [
  { id: 'night', name: 'The Night' },
  { id: 'slaughter', name: 'Slaughter' },
  { id: 'bosses', name: 'Great Souls' },
  { id: 'power', name: 'Power' },
  { id: 'events', name: 'Omens' },
  { id: 'deep', name: 'The Ashen Deep' },
  { id: 'collection', name: 'The Bonfire' },
];

/** lifetime counters and best runs, for the counting achievements and their progress bars */
export interface AchStats {
  kills: number;
  runs: number;
  deaths: number;
  goldBanked: number;
  bestKills: number;
  bestTime: number;
  bestLevel: number;
  /** longest time reached in the endless night (game clock, so it starts past 15:00) */
  bestEndless: number;
  bestPrestige: number;
  /** the deepest Ashen Deep node cleared */
  deepest?: number;
  /** heroes that have slain the Ashen King */
  kingHeroes: string[];
  /** deaths per hero */
  heroDeaths: Record<string, number>;
}

export interface AchDef {
  id: string;
  group: AchGroup;
  name: string;
  desc: string;
  /** atlas item, or 'spell:<id>' */
  icon: string;
  /** gold paid into the bank on unlock */
  reward: number;
  /** [now, goal] for a progress bar */
  progress?: (s: AchStats) => [number, number];
}

/** each great soul's achievement: its name and icon */
const BOSS_ACH: Record<string, [string, string]> = {
  warden: ['Wardenfall', 'warden_plate'],
  shepherd: ['A Scattered Flock', 'bone_scythe'],
  eye: ['The Eye Closes', 'soul_nameless'],
  colossus: ['The Mire Drains', 'mire_leathers'],
  matriarch: ['The Thaw', 'frostbound_mantle'],
};

export const ACHIEVEMENTS: AchDef[] = [
  // the night
  { id: 'survive5', group: 'night', name: 'Embers Remain', desc: 'Survive 5 minutes', icon: 'ember_herb', reward: 50, progress: (s) => [s.bestTime, 300] },
  { id: 'survive10', group: 'night', name: 'Into the Dark', desc: 'Survive 10 minutes', icon: 'flame_shortsword', reward: 150, progress: (s) => [s.bestTime, 600] },
  { id: 'king', group: 'night', name: 'Ashes to Ashes', desc: 'Slay the Ashen King', icon: 'ashen_regalia', reward: 500 },
  { id: 'kingHard', group: 'night', name: 'Tempered in Ash', desc: 'Slay the Ashen King on Hard', icon: 'obsidian_shield', reward: 1000 },
  { id: 'kingBloodbath', group: 'night', name: 'Drowned in Blood', desc: 'Slay the Ashen King on Bloodbath', icon: 'venom_longsword', reward: 750 },
  { id: 'kingApocalypse', group: 'night', name: 'The Apocalypse Ends', desc: 'Slay the Ashen King in an Apocalypse horde', icon: 'legion_plate', reward: 1000 },
  { id: 'endless30', group: 'night', name: 'Deeper Still', desc: 'Reach 30:00 in the endless night', icon: 'frost_spear', reward: 750, progress: (s) => [s.bestEndless, 1800] },
  { id: 'endless60', group: 'night', name: 'Night Without End', desc: 'Reach 60:00 in the endless night', icon: 'ashen_greatsword', reward: 2000, progress: (s) => [s.bestEndless, 3600] },
  { id: 'death', group: 'night', name: 'You Died', desc: 'Every flame goes out once', icon: 'soul_lost_knight', reward: 25 },
  {
    id: 'skillIssue',
    group: 'night',
    name: 'Skill Issue',
    desc: 'Die 5 times with the same hero',
    icon: 'soul_nameless',
    reward: 100,
    progress: (s) => [Math.max(0, ...Object.values(s.heroDeaths)), 5],
  },

  // slaughter
  // one run
  { id: 'kills10k', group: 'slaughter', name: 'Thinning the Herd', desc: 'Slay 10,000 in one run', icon: 'shortsword', reward: 150, progress: (s) => [s.bestKills, 10000] },
  { id: 'kills25k', group: 'slaughter', name: 'Reaper of the Hollow', desc: 'Slay 25,000 in one run', icon: 'greataxe', reward: 400, progress: (s) => [s.bestKills, 25000] },
  { id: 'kills50k', group: 'slaughter', name: 'Mountains of Bone', desc: 'Slay 50,000 in one run', icon: 'flame_greataxe', reward: 1000, progress: (s) => [s.bestKills, 50000] },
  { id: 'kills100k', group: 'slaughter', name: 'The Ash Tide', desc: 'Slay 100,000 in one run', icon: 'frost_greataxe', reward: 2500, progress: (s) => [s.bestKills, 100000] },
  // in all
  { id: 'life1m', group: 'slaughter', name: 'The Long Harvest', desc: 'Slay 1,000,000 in total', icon: 'gladiator_blades', reward: 1000, progress: (s) => [s.kills, 1000000] },
  { id: 'life5m', group: 'slaughter', name: 'Ash Upon Ash', desc: 'Slay 5,000,000 in total', icon: 'cloudbreaker', reward: 2500, progress: (s) => [s.kills, 5000000] },
  { id: 'life10m', group: 'slaughter', name: 'The Grey Wastes', desc: 'Slay 10,000,000 in total', icon: 'rapier', reward: 5000, progress: (s) => [s.kills, 10000000] },
  { id: 'life25m', group: 'slaughter', name: 'The Endless Pyre', desc: 'Slay 25,000,000 in total', icon: 'ashen_greatsword', reward: 10000, progress: (s) => [s.kills, 25000000] },

  // great souls (every boss but the King, who has the night's own)
  ...BOSSES.filter((b) => !b.final).map<AchDef>((b, i) => ({
    id: `boss_${b.id}`,
    group: 'bosses',
    name: BOSS_ACH[b.id]?.[0] ?? `${b.name} falls`,
    desc: `Slay ${b.name.replace(/^The /, 'the ')}`,
    icon: BOSS_ACH[b.id]?.[1] ?? 'knight_armor',
    reward: 100 + 50 * i,
  })),

  // power
  { id: 'level50', group: 'power', name: 'Kindled Soul', desc: 'Reach level 50 in one run', icon: 'titanite', reward: 200, progress: (s) => [s.bestLevel, 50] },
  { id: 'level100', group: 'power', name: 'Blazing Soul', desc: 'Reach level 100 in one run', icon: 'flame_longsword', reward: 500, progress: (s) => [s.bestLevel, 100] },
  { id: 'grimoire', group: 'power', name: 'Full Grimoire', desc: `Carry ${MAX_SPELLS} spells at once`, icon: 'sand_scepter', reward: 300 },
  { id: 'prestige1', group: 'power', name: 'Reforged', desc: 'Prestige a spell', icon: 'whale_scale', reward: 150, progress: (s) => [s.bestPrestige, 1] },
  { id: 'prestige3', group: 'power', name: 'Thrice Reforged', desc: 'Prestige one spell three times', icon: 'frost_longsword', reward: 500, progress: (s) => [s.bestPrestige, 3] },

  // omens
  { id: 'deep1', group: 'deep', name: 'Into the Deep', desc: 'Clear a node of the Ashen Deep', icon: 'titanite', reward: 100 },
  { id: 'deep10', group: 'deep', name: 'Deeper Down', desc: 'Clear depth 10 of the Ashen Deep', icon: 'frost_spear', reward: 400, progress: (s) => [s.deepest ?? 0, 10] },
  { id: 'deep25', group: 'deep', name: 'The Bottomless', desc: 'Clear depth 25 of the Ashen Deep', icon: 'obsidian_shield', reward: 1500, progress: (s) => [s.deepest ?? 0, 25] },
  { id: 'deepCity', group: 'deep', name: 'Ruin Delver', desc: 'Clear a ruined city in the Ashen Deep', icon: 'ashen_regalia', reward: 300 },
  { id: 'deepExpedition', group: 'deep', name: 'Back from Below', desc: 'Bring an expedition of 3 nodes or more home', icon: 'hunter_leathers', reward: 250 },
  { id: 'gilded', group: 'events', name: "Fortune's Fool", desc: 'Slay a Gilded Wanderer', icon: 'buckler', reward: 200 },
  { id: 'shard', group: 'events', name: 'Scorched Earth', desc: 'Set off an Ember Shard', icon: 'flask_shard', reward: 50 },
  { id: 'shrine', group: 'events', name: 'Keeper of the Flame', desc: 'Kindle a bonfire shrine', icon: 'ember_robes', reward: 100 },
  { id: 'rekindle', group: 'events', name: 'Rise Again', desc: 'Rise from death with Rekindle', icon: 'white_kimono', reward: 150 },

  // the bonfire
  { id: 'hero1', group: 'collection', name: 'A New Face', desc: 'Unlock a hero in the Store', icon: 'garb', reward: 100 },
  {
    id: 'heroAll',
    group: 'collection',
    name: 'The Full Company',
    desc: 'Own every hero',
    icon: 'knight_armor',
    reward: 2000,
    progress: () => [useMeta.getState().chars.length, CHARACTERS.length],
  },
  { id: 'capstone', group: 'collection', name: 'Mastery', desc: 'Buy the last node of a skill-tree branch', icon: 'tower_shield', reward: 300 },
  { id: 'ascend', group: 'collection', name: 'Ascended', desc: 'Buy a rank of Ascension', icon: 'ashen_greatsword', reward: 1000 },
  { id: 'bank10k', group: 'collection', name: 'Hoarder', desc: 'Bank 10,000 gold from runs', icon: 'wooden_shield', reward: 300, progress: (s) => [s.goldBanked, 10000] },
  { id: 'kingHeroes4', group: 'collection', name: 'Many Hands', desc: 'Slay the Ashen King with 4 different heroes', icon: 'twin_daggers', reward: 1000, progress: (s) => [s.kingHeroes.length, 4] },
  {
    id: 'kingHeroesAll',
    group: 'collection',
    name: 'Every Flame',
    desc: 'Slay the Ashen King with every hero',
    icon: 'white_cloak',
    reward: 5000,
    progress: (s) => [s.kingHeroes.length, CHARACTERS.length],
  },
];

const byId = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

// ------------------------------------------------------------------ store

const KEY = 'ash-survivors-achievements';

const ZERO: AchStats = { kills: 0, runs: 0, deaths: 0, goldBanked: 0, bestKills: 0, bestTime: 0, bestLevel: 0, bestEndless: 0, bestPrestige: 0, kingHeroes: [], heroDeaths: {} };

interface Saved {
  /** id -> when it was unlocked (ms) */
  unlocked: Record<string, number>;
  stats: AchStats;
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const st = { ...ZERO, ...(s.stats ?? {}) };
    if (!Array.isArray(st.kingHeroes)) st.kingHeroes = [];
    if (!st.heroDeaths || typeof st.heroDeaths !== 'object') st.heroDeaths = {};
    const unlocked: Record<string, number> = {};
    for (const [id, t] of Object.entries(s.unlocked ?? {})) if (byId.has(id)) unlocked[id] = Number(t) || Date.now();
    return { unlocked, stats: st };
  } catch {
    return { unlocked: {}, stats: { ...ZERO } };
  }
}

function persist(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ unlocked: s.unlocked, stats: s.stats }));
  } catch {
    /* private mode */
  }
}

interface AchState extends Saved {
  /** unlocks waiting to be shown, oldest first */
  queue: string[];
  /** the popup is done with the first one */
  shift: () => void;
}

export const useAch = create<AchState>((set) => ({
  ...load(),
  queue: [],
  shift: () => set((s) => ({ queue: s.queue.slice(1) })),
}));

// ------------------------------------------------------------------ unlocking

function unlock(id: string) {
  const s = useAch.getState();
  const def = byId.get(id);
  if (!def || s.unlocked[id]) return;
  const unlocked = { ...s.unlocked, [id]: Date.now() };
  useAch.setState({ unlocked, queue: [...s.queue, id] });
  persist({ unlocked, stats: useAch.getState().stats });
  if (def.reward > 0) useMeta.getState().grant(def.reward);
  syncCosmetics();
  sfx.achievement();
}

/** the cosmetic an achievement unlocks, if any */
export const achReward = (achId: string) => COSMETICS.find((c) => c.ach === achId);

/** Embers for every unlocked achievement (paid once each, older saves included) and the reward skins */
function syncCosmetics() {
  const { unlocked } = useAch.getState();
  const cos = useCos.getState();
  useCos.setState({ achUnlocked: unlocked });
  for (const id of Object.keys(unlocked)) {
    const def = byId.get(id);
    if (def && !cos.paid.includes(id)) useCos.getState().payAch(id, achEmbers(def.reward));
  }
}

/** every counting achievement whose bar is full */
function checkProgress() {
  const { stats, unlocked } = useAch.getState();
  for (const a of ACHIEVEMENTS) {
    if (!a.progress || unlocked[a.id]) continue;
    const [now, goal] = a.progress(stats);
    if (now >= goal) unlock(a.id);
  }
}

function patchStats(p: Partial<AchStats>) {
  useAch.setState({ stats: { ...useAch.getState().stats, ...p } });
}

/** Store and skill-tree achievements: checked whenever the meta save changes. */
function checkMeta() {
  const m = useMeta.getState();
  if (m.chars.some((c) => !STARTERS.includes(c))) unlock('hero1');
  const capstones = new Set(SHOP.filter((d) => !SHOP.some((x) => x.req === d.id)).map((d) => d.id));
  for (const ranks of Object.values(m.trees)) {
    if (Object.entries(ranks).some(([id, r]) => r > 0 && capstones.has(id))) unlock('capstone');
    if ((ranks[ASCEND.id] ?? 0) > 0) unlock('ascend');
  }
  checkProgress();
}

// ------------------------------------------------------------------ hooks for the game

/** what a run looks like right now (the scene reports it 10 times a second) */
export interface RunSnapshot {
  kills: number;
  time: number;
  level: number;
  endless: boolean;
  spells: number;
  prestige: number;
}

let live = false;
let lastKills = 0;
let saveT = 0;

export const ach = {
  /** a real run starts (the title screen's attract mode is never one) */
  runStart() {
    live = true;
    lastKills = 0;
    saveT = performance.now();
    patchStats({ runs: useAch.getState().stats.runs + 1 });
  },
  /** the scene is going away (or it's the attract mode): no more counting */
  runStop() {
    if (live) ach.save();
    live = false;
  },
  tick(r: RunSnapshot) {
    if (!live) return;
    const s = useAch.getState().stats;
    const add = Math.max(0, r.kills - lastKills);
    lastKills = r.kills;
    patchStats({
      kills: s.kills + add,
      bestKills: Math.max(s.bestKills, r.kills),
      bestTime: Math.max(s.bestTime, r.time),
      bestLevel: Math.max(s.bestLevel, r.level),
      bestEndless: r.endless ? Math.max(s.bestEndless, r.time) : s.bestEndless,
      bestPrestige: Math.max(s.bestPrestige, r.prestige),
    });
    if (r.spells >= MAX_SPELLS) unlock('grimoire');
    checkProgress();
    // lifetime kills are written every few seconds, not 10 times a second
    if (performance.now() - saveT > 5000) ach.save();
  },
  bossKilled(bossId: string, final: boolean, run: { difficulty: Difficulty; horde: number; charId: string }) {
    if (!live) return;
    if (!final) return unlock(`boss_${bossId}`);
    unlock('king');
    if (run.difficulty === 'hard') unlock('kingHard');
    if (run.difficulty === 'bloodbath') unlock('kingBloodbath');
    if (run.horde >= 3) unlock('kingApocalypse');
    const heroes = useAch.getState().stats.kingHeroes;
    if (!heroes.includes(run.charId)) patchStats({ kingHeroes: [...heroes, run.charId] });
    checkProgress();
  },
  /** one-off things that happen in a run */
  event(id: 'gilded' | 'shard' | 'shrine' | 'rekindle') {
    if (!live) return;
    unlock(id);
  },
  /** an Ashen Deep node was cleared */
  deep(depth: number, city: boolean) {
    if (!live) return;
    patchStats({ deepest: Math.max(useAch.getState().stats.deepest ?? 0, depth) });
    unlock('deep1');
    if (city) unlock('deepCity');
    checkProgress();
  },
  /** an expedition made it back to the surface */
  deepHome(nodes: number) {
    if (nodes >= 3) unlock('deepExpedition');
  },
  /** the run ended in a death */
  died(charId: string) {
    if (!live) return;
    const s = useAch.getState().stats;
    patchStats({ deaths: s.deaths + 1, heroDeaths: { ...s.heroDeaths, [charId]: (s.heroDeaths[charId] ?? 0) + 1 } });
    unlock('death');
    checkProgress();
    ach.save();
  },
  banked(gold: number) {
    if (!live || gold <= 0) return;
    patchStats({ goldBanked: useAch.getState().stats.goldBanked + gold });
    checkProgress();
  },
  save() {
    saveT = performance.now();
    const { unlocked, stats } = useAch.getState();
    persist({ unlocked, stats });
  },
};

/** for the menu: how many there are, and how many are done */
export const achCount = () => ({ done: Object.keys(useAch.getState().unlocked).length, total: ACHIEVEMENTS.length });

// the Store and the skill trees: check now (saves from before achievements) and on every change
useMeta.subscribe(checkMeta);
checkMeta();
syncCosmetics();
