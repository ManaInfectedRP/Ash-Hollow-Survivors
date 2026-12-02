import { create } from 'zustand';
import type { Stats } from './core/Player';

/**
 * Between-run progression: gold collected in a run is banked when it ends, and spent in the
 * title-screen shop on permanent ranks that apply to every later run. Saved in localStorage.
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
export const CHAR_PRICES: Record<string, number> = { warden: 400, hunter: 600, pilgrim: 900, reaper: 1200, tempest: 1500, regent: 2000, witchhunter: 2400, ranger: 2800 };

interface Saved {
  gold: number;
  ranks: Record<string, number>;
  chars: string[];
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const chars = [...new Set([...STARTERS, ...(Array.isArray(s.chars) ? s.chars : [])])];
    return { gold: Math.max(0, Math.floor(s.gold ?? 0)), ranks: s.ranks ?? {}, chars };
  } catch {
    return { gold: 0, ranks: {}, chars: [...STARTERS] };
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode: progress lasts for this session only */
  }
}

interface MetaState extends Saved {
  buy: (id: string) => boolean;
  buyChar: (id: string) => boolean;
  refund: () => void;
  addGold: (n: number) => void;
}

export const useMeta = create<MetaState>((set, get) => ({
  ...load(),
  buy: (id) => {
    const { gold, ranks, chars } = get();
    const r = ranks[id] ?? 0;
    if (id === ASCEND.id) {
      if (!allMastered(ranks)) return false;
      const c = ascendCost(r);
      if (gold < c) return false;
      const next = { gold: gold - c, ranks: { ...ranks, [id]: r + 1 }, chars };
      save(next);
      set(next);
      return true;
    }
    const d = SHOP.find((x) => x.id === id);
    if (!d || r >= d.max || !isUnlocked(d, ranks)) return false;
    const c = costOf(d, r);
    if (gold < c) return false;
    const next = { gold: gold - c, ranks: { ...ranks, [id]: r + 1 }, chars };
    save(next);
    set(next);
    return true;
  },
  buyChar: (id) => {
    const { gold, ranks, chars } = get();
    const price = CHAR_PRICES[id];
    if (price === undefined || chars.includes(id) || gold < price) return false;
    const next = { gold: gold - price, ranks, chars: [...chars, id] };
    save(next);
    set(next);
    return true;
  },
  /** sell every rank back at full price (characters stay yours) */
  refund: () => {
    const { gold, ranks, chars } = get();
    let back = 0;
    for (const d of SHOP) for (let r = 0; r < (ranks[d.id] ?? 0); r++) back += costOf(d, r);
    for (let r = 0; r < (ranks[ASCEND.id] ?? 0); r++) back += ascendCost(r);
    const next = { gold: gold + back, ranks: {}, chars };
    save(next);
    set(next);
  },
  addGold: (n) => {
    const { gold, ranks, chars } = get();
    const next = { gold: gold + Math.max(0, Math.floor(n)), ranks, chars };
    save(next);
    set(next);
  },
}));

/** apply every bought rank to a stat block */
export function applyMeta(s: Stats) {
  const ranks = useMeta.getState().ranks;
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
