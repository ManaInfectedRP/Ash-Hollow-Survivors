import { create } from 'zustand';
import type { Stats } from './core/Player';

/**
 * Between-run progression: gold collected in a run is banked when it ends, and spent in the
 * title-screen shop on permanent ranks that apply to every later run. Saved in localStorage.
 */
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
}

export const SHOP: ShopDef[] = [
  { id: 'might', name: 'Might', icon: 'titanite', max: 5, cost: 150, desc: '+5% damage', apply: (s, r) => (s.might += 0.05 * r) },
  { id: 'vigor', name: 'Vigor', icon: 'flask', max: 5, cost: 120, desc: '+10 max HP', apply: (s, r) => (s.maxHp += 10 * r) },
  { id: 'armor', name: 'Armor', icon: 'kite_shield', max: 3, cost: 300, desc: '+1 armor', apply: (s, r) => (s.armor += r) },
  { id: 'regen', name: 'Recovery', icon: 'bread', max: 5, cost: 150, desc: '+0.1 HP per second', apply: (s, r) => (s.regen += 0.1 * r) },
  { id: 'haste', name: 'Haste', icon: 'ember_herb', max: 5, cost: 200, desc: '-3% cooldowns', apply: (s, r) => (s.cooldown *= Math.pow(0.97, r)) },
  { id: 'area', name: 'Reach', icon: 'whale_scale', max: 3, cost: 250, desc: '+5% area', apply: (s, r) => (s.area += 0.05 * r) },
  { id: 'swift', name: 'Swiftness', icon: 'hunter_leathers', max: 3, cost: 120, desc: '+5% move speed', apply: (s, r) => (s.speed *= 1 + 0.05 * r) },
  { id: 'magnet', name: 'Magnetism', icon: 'soul_lost_knight', max: 3, cost: 100, desc: '+15% pickup range', apply: (s, r) => (s.magnet *= 1 + 0.15 * r) },
  { id: 'growth', name: 'Growth', icon: 'white_cloak', max: 5, cost: 180, desc: '+5% experience', apply: (s, r) => (s.growth += 0.05 * r) },
  { id: 'greed', name: 'Greed', icon: 'buckler', max: 5, cost: 150, desc: '+10% gold', apply: (s, r) => (s.greed += 0.1 * r) },
  { id: 'amount', name: 'Echoes', icon: 'flask_shard', max: 1, cost: 3000, desc: '+1 projectile / strike for every spell', apply: (s, r) => (s.amount += r) },
  { id: 'revival', name: 'Rekindle', icon: 'white_kimono', max: 1, cost: 1500, desc: 'Rise once from death with half HP', apply: (s, r) => (s.revival += r) },
];

/** price of buying rank `rank + 1` */
export const costOf = (d: ShopDef, rank: number) => Math.round((d.cost * Math.pow(rank + 1, 1.4)) / 10) * 10;

const KEY = 'ash-survivors-meta';

/** characters you own from the start; the rest are bought in the shop */
export const STARTERS = ['knight', 'adept'];
export const CHAR_PRICES: Record<string, number> = { warden: 400, hunter: 600, pilgrim: 900, reaper: 1200, tempest: 1500, regent: 2000 };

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
    const d = SHOP.find((x) => x.id === id);
    const { gold, ranks, chars } = get();
    const r = ranks[id] ?? 0;
    if (!d || r >= d.max) return false;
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
}
