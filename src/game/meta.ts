import { create } from 'zustand';
import type { Stats } from './core/Player';

/**
 * Between-run progression: gold carried out of a won run is banked and spent in the Store, on
 * heroes and on each hero's own skill tree. Saved in localStorage.
 */
export type Branch = 'wrath' | 'fortune' | 'survival';

export interface ShopDef {
  id: string;
  name: string;
  icon: string;
  max: number;
  /** price of the first rank; later ranks cost more */
  cost: number;
  /** what one rank gives */
  desc: string;
  apply: (s: Stats, rank: number) => void;
  /** skill-tree branch */
  branch: Branch;
  /** the node before it in its branch: it needs at least one rank first */
  req?: string;
}

/**
 * The Bonfire skill tree: three branches out of the bonfire, each node unlocked by the one before it.
 * Order within a branch = order here (cheap first, a capstone last).
 */
export const SHOP: ShopDef[] = [
  // Wrath: more damage, faster spells, a capstone that adds a projectile to everything
  { id: 'might', branch: 'wrath', name: 'Might', icon: 'titanite', max: 5, cost: 150, desc: '+5% damage', apply: (s, r) => (s.might += 0.05 * r) },
  { id: 'haste', branch: 'wrath', req: 'might', name: 'Haste', icon: 'ember_herb', max: 5, cost: 200, desc: '-3% cooldowns', apply: (s, r) => (s.cooldown *= Math.pow(0.97, r)) },
  { id: 'area', branch: 'wrath', req: 'haste', name: 'Reach', icon: 'whale_scale', max: 3, cost: 250, desc: '+5% area', apply: (s, r) => (s.area += 0.05 * r) },
  { id: 'amount', branch: 'wrath', req: 'area', name: 'Echoes', icon: 'flask_shard', max: 1, cost: 3000, desc: '+1 projectile / strike for every spell', apply: (s, r) => (s.amount += r) },
  // Fortune: pick things up, move, level and earn faster
  { id: 'magnet', branch: 'fortune', name: 'Magnetism', icon: 'soul_lost_knight', max: 3, cost: 100, desc: '+15% pickup range', apply: (s, r) => (s.magnet *= 1 + 0.15 * r) },
  { id: 'swift', branch: 'fortune', req: 'magnet', name: 'Swiftness', icon: 'hunter_leathers', max: 3, cost: 120, desc: '+5% move speed', apply: (s, r) => (s.speed *= 1 + 0.05 * r) },
  { id: 'growth', branch: 'fortune', req: 'swift', name: 'Growth', icon: 'white_cloak', max: 5, cost: 180, desc: '+5% experience', apply: (s, r) => (s.growth += 0.05 * r) },
  { id: 'greed', branch: 'fortune', req: 'growth', name: 'Greed', icon: 'buckler', max: 5, cost: 150, desc: '+10% gold', apply: (s, r) => (s.greed += 0.1 * r) },
  // Survival: health, recovery, armor, and a second life
  { id: 'vigor', branch: 'survival', name: 'Vigor', icon: 'flask', max: 5, cost: 120, desc: '+10 max HP', apply: (s, r) => (s.maxHp += 10 * r) },
  { id: 'regen', branch: 'survival', req: 'vigor', name: 'Recovery', icon: 'bread', max: 5, cost: 150, desc: '+0.1 HP per second', apply: (s, r) => (s.regen += 0.1 * r) },
  { id: 'armor', branch: 'survival', req: 'regen', name: 'Armor', icon: 'kite_shield', max: 3, cost: 300, desc: '+1 armor', apply: (s, r) => (s.armor += r) },
  { id: 'revival', branch: 'survival', req: 'armor', name: 'Rekindle', icon: 'white_kimono', max: 1, cost: 1500, desc: 'Rise once from death with half HP', apply: (s, r) => (s.revival += r) },
];

export const BRANCHES: { id: Branch; name: string }[] = [
  { id: 'wrath', name: 'Wrath' },
  { id: 'fortune', name: 'Fortune' },
  { id: 'survival', name: 'Survival' },
];

/**
 * Ascension: the node under the bonfire that appears once every blessing is mastered. No rank limit;
 * each rank costs 30% more than the last.
 */
export const ASCEND = {
  id: 'ascend',
  name: 'Ascension',
  icon: 'ashen_greatsword',
  desc: '+3% damage, +10 max HP, +2% XP',
};
export const ascendCost = (rank: number) => Math.round((1000 * Math.pow(1.3, rank)) / 10) * 10;
/** every blessing at its max rank */
export const allMastered = (ranks: Record<string, number>) => SHOP.every((d) => (ranks[d.id] ?? 0) >= d.max);

/** a node can be bought once the node before it has a rank (ranks bought before the tree stay valid) */
export const isUnlocked = (d: ShopDef, ranks: Record<string, number>) => !d.req || (ranks[d.req] ?? 0) > 0;

/** price of buying rank `rank + 1` */
export const costOf = (d: ShopDef, rank: number) => Math.round((d.cost * Math.pow(rank + 1, 1.4)) / 10) * 10;

const KEY = 'ash-survivors-meta';

/** characters you own from the start; the rest are bought in the shop */
export const STARTERS = ['knight', 'adept'];
export const CHAR_PRICES: Record<string, number> = { warden: 400, hunter: 600, pilgrim: 900, reaper: 1200, tempest: 1500, regent: 2000, witchhunter: 2400, ranger: 2800, plague: 3200, necro: 3600 };

export type Ranks = Record<string, number>;
const NONE: Ranks = {};

/**
 * Every hero has a skill tree of their own. Dying (or giving up) loses the run's gold and burns
 * that hero's tree down to nothing; slaying the Ashen King, or cashing out at one of the endless
 * night's checkpoints, banks the gold and keeps the tree.
 */
interface Saved {
  gold: number;
  chars: string[];
  trees: Record<string, Ranks>;
  /** the hero out on a run right now: if the page closes mid-run, that run counts as a death */
  active: string | null;
}

/** gold that one tree's ranks cost */
export function treeValue(ranks: Ranks) {
  let v = 0;
  for (const d of SHOP) for (let r = 0; r < (ranks[d.id] ?? 0); r++) v += costOf(d, r);
  for (let r = 0; r < (ranks[ASCEND.id] ?? 0); r++) v += ascendCost(r);
  return v;
}

/** total ranks bought in a tree */
export const treeRanks = (ranks: Ranks | undefined) => Object.values(ranks ?? NONE).reduce((a, b) => a + b, 0);

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved> & { ranks?: Ranks };
    const chars = [...new Set([...STARTERS, ...(Array.isArray(s.chars) ? s.chars : [])])];
    let gold = Math.max(0, Math.floor(s.gold ?? 0));
    const trees: Record<string, Ranks> = s.trees && typeof s.trees === 'object' ? { ...s.trees } : {};
    // the old shared tree: there's no telling which hero it belonged to, so it's sold back
    if (s.ranks && !s.trees) gold += treeValue(s.ranks);
    const active = typeof s.active === 'string' ? s.active : null;
    // a run that never ended (tab closed, page reloaded) is a run that was lost
    if (active) delete trees[active];
    const out = { gold, chars, trees, active: null };
    if (active || s.ranks) save(out);
    return out;
  } catch {
    return { gold: 0, chars: [...STARTERS], trees: {}, active: null };
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ gold: s.gold, chars: s.chars, trees: s.trees, active: s.active }));
  } catch {
    /* private mode: progress lasts for this session only */
  }
}

interface MetaState extends Saved {
  buy: (charId: string, id: string) => boolean;
  buyChar: (id: string) => boolean;
  /** sell a hero's ranks back at full price */
  refund: (charId: string) => void;
  /** a run starts (or goes on into the endless night): its hero's tree is now at stake */
  beginRun: (charId: string) => void;
  /** the run is safe: bank its gold, the tree stays */
  bank: (gold: number) => void;
  /** the run was lost: no gold, and the hero's tree is gone. Returns the ranks that burned. */
  lose: (charId: string) => number;
  /** gold straight into the bank (an achievement's reward), whatever the run is doing */
  grant: (gold: number) => void;
  /** own every hero (the cheat menu) */
  unlockHeroes: () => void;
}

export const useMeta = create<MetaState>((set, get) => {
  const commit = (patch: Partial<Saved>) => {
    const s = get();
    const next: Saved = { gold: s.gold, chars: s.chars, trees: s.trees, active: s.active, ...patch };
    save(next);
    set(next);
  };
  return {
    ...load(),
    buy: (charId, id) => {
      const { gold, trees, chars } = get();
      if (!chars.includes(charId)) return false;
      const ranks = trees[charId] ?? NONE;
      const r = ranks[id] ?? 0;
      let c: number;
      if (id === ASCEND.id) {
        if (!allMastered(ranks)) return false;
        c = ascendCost(r);
      } else {
        const d = SHOP.find((x) => x.id === id);
        if (!d || r >= d.max || !isUnlocked(d, ranks)) return false;
        c = costOf(d, r);
      }
      if (gold < c) return false;
      commit({ gold: gold - c, trees: { ...trees, [charId]: { ...ranks, [id]: r + 1 } } });
      return true;
    },
    buyChar: (id) => {
      const { gold, chars } = get();
      const price = CHAR_PRICES[id];
      if (price === undefined || chars.includes(id) || gold < price) return false;
      commit({ gold: gold - price, chars: [...chars, id] });
      return true;
    },
    refund: (charId) => {
      const { gold, trees } = get();
      const back = treeValue(trees[charId] ?? NONE);
      const rest = { ...trees };
      delete rest[charId];
      commit({ gold: gold + back, trees: rest });
    },
    beginRun: (charId) => commit({ active: charId }),
    bank: (n) => commit({ gold: get().gold + Math.max(0, Math.floor(n)), active: null }),
    grant: (n) => commit({ gold: get().gold + Math.max(0, Math.floor(n)) }),
    unlockHeroes: () => commit({ chars: [...new Set([...get().chars, ...Object.keys(CHAR_PRICES)])] }),
    lose: (charId) => {
      const { trees } = get();
      const burned = treeRanks(trees[charId]);
      const rest = { ...trees };
      delete rest[charId];
      commit({ trees: rest, active: null });
      return burned;
    },
  };
});

/** apply every rank a hero has bought to a stat block */
export function applyMeta(s: Stats, charId: string) {
  const ranks = useMeta.getState().trees[charId] ?? NONE;
  for (const d of SHOP) {
    const r = ranks[d.id] ?? 0;
    if (r > 0) d.apply(s, r);
  }
  const a = ranks[ASCEND.id] ?? 0;
  if (a > 0) {
    s.might += 0.03 * a;
    s.maxHp += 10 * a;
    s.growth += 0.02 * a;
  }
}
