import { create } from 'zustand';
import { DEEP_UPS, OMENS, deepStats, nodeKey, upCost, type DeepUpId, type OmenId } from './defs';

/**
 * What the Ashen Deep keeps between visits (localStorage): Brimstone (the cart's fuel), Titanite (for
 * the upgrades), the upgrades themselves, the nodes cleared on the depth map (wiped when an
 * expedition is lost, while those ever cleared are remembered for their half pay), the deepest depth, and
 * the Omens found. An expedition's own loot is only added here when you return to the surface.
 *
 * Each hero's build is kept too: the spells, passives and level it rode home with. The next expedition
 * with that hero starts from it; an expedition lost (a death, or giving up) loses it.
 */
const KEY = 'ash-survivors-deep';

interface Saved {
  brimstone: number;
  titanite: number;
  ups: Partial<Record<DeepUpId, number>>;
  /** the nodes cleared since the last expedition was lost: where the next one can start */
  cleared: string[];
  /** every node ever cleared, lost expedition or not: those pay half */
  ever: string[];
  maxDepth: number;
  omens: Partial<Record<OmenId, number>>;
  /** the Omen armed for the next expedition */
  armed: OmenId | null;
  /** each hero's build, as it last came home */
  builds: Record<string, DeepBuild>;
}

/** a hero's build between expeditions */
export interface DeepBuild {
  weapons: { id: string; level: number; prestige: number }[];
  passives: [string, number][];
  level: number;
  xp: number;
  xpNext: number;
}

function validBuild(b: unknown): b is DeepBuild {
  const o = b as DeepBuild;
  return !!o && Array.isArray(o.weapons) && Array.isArray(o.passives) && o.level >= 1 && Number.isFinite(o.xp) && o.xpNext > 0;
}

/** a new miner starts with a full first tank */
const FRESH: Saved = { brimstone: 300, titanite: 0, ups: {}, cleared: [], ever: [], maxDepth: 0, omens: {}, armed: null, builds: {} };

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    if (!s) return { ...FRESH };
    return {
      brimstone: Math.max(0, Math.floor(s.brimstone ?? FRESH.brimstone)),
      titanite: Math.max(0, Math.floor(s.titanite ?? 0)),
      ups: s.ups && typeof s.ups === 'object' ? s.ups : {},
      cleared: Array.isArray(s.cleared) ? s.cleared : [],
      ever: Array.isArray(s.ever) ? s.ever : Array.isArray(s.cleared) ? s.cleared : [],
      maxDepth: Math.max(0, Math.floor(s.maxDepth ?? 0)),
      omens: s.omens && typeof s.omens === 'object' ? s.omens : {},
      armed: OMENS.some((o) => o.id === s.armed) ? (s.armed as OmenId) : null,
      builds: Object.fromEntries(Object.entries(s.builds && typeof s.builds === 'object' ? s.builds : {}).filter(([, b]) => validBuild(b))),
    };
  } catch {
    return { ...FRESH };
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** loot an expedition brings home */
export interface DeepLoot {
  titanite: number;
  omens: Partial<Record<OmenId, number>>;
}

interface DeepState extends Saved {
  /** fuel for a ride; false if there isn't enough */
  spendFuel: (n: number) => boolean;
  /** Brimstone mined (in the Night or found in the Deep), up to what the bunker holds */
  addFuel: (n: number) => number;
  buyUp: (id: DeepUpId) => boolean;
  /** a node was cleared */
  clearNode: (x: number, y: number) => void;
  /** an expedition was lost (a death, or giving up): the depth map is dark again from depth 1 */
  loseProgress: () => void;
  /** the expedition made it home */
  bankLoot: (l: DeepLoot) => void;
  arm: (id: OmenId | null) => void;
  /** the armed Omen is spent on an expedition */
  useArmed: () => OmenId | null;
  /** a hero came home: keep its build for the next expedition */
  keepBuild: (heroId: string, b: DeepBuild) => void;
  /** a hero's expedition was lost, and its build with it */
  loseBuild: (heroId: string) => void;
  /** the cheat menu */
  grant: (titanite: number, brimstone: number) => void;
}

export const useDeep = create<DeepState>((set, get) => {
  const commit = (patch: Partial<Saved>) => {
    const s = get();
    const next: Saved = { brimstone: s.brimstone, titanite: s.titanite, ups: s.ups, cleared: s.cleared, ever: s.ever, maxDepth: s.maxDepth, omens: s.omens, armed: s.armed, builds: s.builds, ...patch };
    save(next);
    set(next);
  };
  return {
    ...load(),
    spendFuel: (n) => {
      if (get().brimstone < n) return false;
      commit({ brimstone: get().brimstone - n });
      return true;
    },
    addFuel: (n) => {
      const s = get();
      const cap = deepStats(s.ups).fuelCap;
      const got = Math.max(0, Math.min(Math.floor(n), cap - s.brimstone));
      if (got > 0) commit({ brimstone: s.brimstone + got });
      return got;
    },
    buyUp: (id) => {
      const s = get();
      const d = DEEP_UPS.find((u) => u.id === id);
      const r = s.ups[id] ?? 0;
      if (!d || r >= d.max) return false;
      const c = upCost(d, r);
      if (s.titanite < c) return false;
      commit({ titanite: s.titanite - c, ups: { ...s.ups, [id]: r + 1 } });
      return true;
    },
    clearNode: (x, y) => {
      const s = get();
      const k = nodeKey(x, y);
      commit({ cleared: s.cleared.includes(k) ? s.cleared : [...s.cleared, k], ever: s.ever.includes(k) ? s.ever : [...s.ever, k], maxDepth: Math.max(s.maxDepth, y) });
    },
    loseProgress: () => {
      if (get().cleared.length) commit({ cleared: [] });
    },
    bankLoot: (l) => {
      const s = get();
      const omens = { ...s.omens };
      for (const [id, n] of Object.entries(l.omens)) omens[id as OmenId] = (omens[id as OmenId] ?? 0) + (n ?? 0);
      commit({ titanite: s.titanite + Math.max(0, Math.floor(l.titanite)), omens });
    },
    arm: (id) => {
      if (id && !(get().omens[id] ?? 0)) return;
      commit({ armed: id });
    },
    useArmed: () => {
      const s = get();
      const id = s.armed;
      if (!id || !(s.omens[id] ?? 0)) {
        if (id) commit({ armed: null });
        return null;
      }
      commit({ armed: null, omens: { ...s.omens, [id]: (s.omens[id] ?? 0) - 1 } });
      return id;
    },
    keepBuild: (heroId, b) => commit({ builds: { ...get().builds, [heroId]: b } }),
    loseBuild: (heroId) => {
      const { [heroId]: gone, ...rest } = get().builds;
      if (gone) commit({ builds: rest });
    },
    grant: (titanite, brimstone) => {
      const s = get();
      commit({ titanite: s.titanite + titanite, brimstone: Math.min(deepStats(s.ups).fuelCap, s.brimstone + brimstone) });
    },
  };
});

/** has this node ever been cleared (it pays half)? */
export const isCleared = (x: number, y: number) => useDeep.getState().ever.includes(nodeKey(x, y));
