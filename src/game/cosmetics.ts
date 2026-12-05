import { create } from 'zustand';
import { CHARACTERS } from './data/characters';

/**
 * Cosmetics: outfits, level-up effects and spell effects. They change how a run looks and never how
 * it plays. Bought with Embers (the premium currency, from Ember packs or a little from every
 * achievement) or unlocked by the hardest achievements. Saved in localStorage.
 *
 * Outfit sheets are made by tools/skins.py: skin-<hero>-<skin>.png/.json, the hero's own frames
 * repainted, so they animate exactly like the hero.
 */
export type CosKind = 'outfit' | 'levelup' | 'spell';

export interface CosmeticDef {
  id: string;
  kind: CosKind;
  name: string;
  desc: string;
  /** price in Embers; none for an achievement reward */
  price?: number;
  /** achievement that unlocks it (and it can't be bought) */
  ach?: string;
  /** outfit for one hero only; an outfit without one is worn by every hero */
  hero?: string;
  /** outfit: the skin id in the sheet name (skin-<hero>-<skin>) */
  skin?: string;
  /** swatch for the Skins page: [main, accent] */
  colors: [string, string];
}

export const KINDS: { id: CosKind; name: string; blurb: string }[] = [
  { id: 'outfit', name: 'Outfits', blurb: 'What your hero wears into the night.' },
  { id: 'levelup', name: 'Level-up', blurb: 'What bursts out of you on every level-up.' },
  { id: 'spell', name: 'Spell effects', blurb: 'The color of every spell, blast and blade you cast – and of the weapon in your hand.' },
];

const OUTFIT_PRICE = 800;
const LEVELUP_PRICE = 500;
const SPELL_PRICE = 650;

/** each hero's two Store outfits: [skin id, name, main, accent] (ids match tools/skins.py) */
const HERO_OUTFITS: Record<string, [string, string, string, string][]> = {
  knight: [['crimson', 'Crimson Vow', '#c8383a', '#e0b850'], ['obsidian', 'Obsidian Oath', '#302c3a', '#f0c850']],
  adept: [['frostfire', 'Frostfire', '#2a6a9a', '#ff8a30'], ['voidcinder', 'Void Cinder', '#4a2070', '#d060ff']],
  warden: [['winterbane', "Winter's Bane", '#243458', '#d8e0ee'], ['aurora', 'Aurora', '#1a6a5a', '#ff70c0']],
  hunter: [['nightstalker', 'Nightstalker', '#261e34', '#b050e0'], ['autumnfang', 'Autumn Fang', '#8a4018', '#e05a20']],
  pilgrim: [['sakura', 'Sakura', '#e890b0', '#ffb0d8'], ['mourning', 'Mourning Veil', '#22222a', '#c8ccd8']],
  reaper: [['bonewhite', 'Bonewhite', '#a89e86', '#9ad070'], ['plaguerot', 'Plague Rot', '#3a5420', '#b0ff30']],
  tempest: [['thunderhead', 'Thunderhead', '#3e4658', '#ffe040'], ['abyssal', 'Abyssal Tide', '#0e4250', '#40f0e0']],
  regent: [['sunforged', 'Sunforged', '#c09030', '#ffffff'], ['usurper', 'Ashen Usurper', '#3e3434', '#e03020']],
  witchhunter: [['inquisitor', 'Inquisitor', '#c8c4bc', '#c01a20'], ['hexbound', 'Hexbound', '#3e1a5c', '#50ff60']],
  ranger: [['moonwood', 'Moonwood', '#34446a', '#e0e8ff'], ['emberleaf', 'Emberleaf', '#8a2a16', '#ffd040']],
  plague: [['blackdeath', 'Black Death', '#201a20', '#d01020'], ['alchemist', 'Alchemist', '#8a6024', '#30e0d0']],
  necro: [['lich', 'Lich King', '#1e4462', '#9af0ff'], ['bloodrite', 'Blood Rite', '#5e1018', '#ff2a2a']],
};

export const COSMETICS: CosmeticDef[] = [
  // ---- outfits: two per hero in the Store
  ...CHARACTERS.flatMap((c) =>
    (HERO_OUTFITS[c.id] ?? []).map<CosmeticDef>(([skin, name, a, b]) => ({
      id: `outfit:${c.id}:${skin}`,
      kind: 'outfit',
      name,
      desc: `An outfit for the ${c.name}.`,
      price: OUTFIT_PRICE,
      hero: c.id,
      skin,
      colors: [a, b],
    })),
  ),
  // ---- outfits for every hero, from the hardest achievements
  { id: 'outfit:blooddrowned', kind: 'outfit', skin: 'blooddrowned', name: 'Blood-Drowned', desc: 'Every hero. Slay the Ashen King on Bloodbath.', ach: 'kingBloodbath', colors: ['#5a0810', '#ff2020'] },
  { id: 'outfit:starless', kind: 'outfit', skin: 'starless', name: 'Starless Night', desc: 'Every hero. Reach 60:00 in the endless night.', ach: 'endless60', colors: ['#121636', '#a0c0ff'] },
  { id: 'outfit:gildedflame', kind: 'outfit', skin: 'gildedflame', name: 'Gilded Flame', desc: 'Every hero. Slay the Ashen King with every hero.', ach: 'kingHeroesAll', colors: ['#d09a20', '#ffc040'] },

  // ---- level-up effects
  { id: 'lvl:nova', kind: 'levelup', name: 'Ember Nova', desc: 'A ring of fire rolls out from you.', price: LEVELUP_PRICE, colors: ['#ff5a1a', '#ffc060'] },
  { id: 'lvl:thunder', kind: 'levelup', name: 'Thunderclap', desc: 'Lightning strikes all around you.', price: LEVELUP_PRICE, colors: ['#5a6aff', '#e8f0ff'] },
  { id: 'lvl:frost', kind: 'levelup', name: 'Frost Bloom', desc: 'A flower of ice bursts open at your feet.', price: LEVELUP_PRICE, colors: ['#5ab8ff', '#d8f4ff'] },
  { id: 'lvl:souls', kind: 'levelup', name: 'Soul Fountain', desc: 'A pillar of souls rises up and rains down.', price: LEVELUP_PRICE, colors: ['#3a8aff', '#a0f0ff'] },
  { id: 'lvl:venom', kind: 'levelup', name: 'Toxic Bloom', desc: 'A cloud of green venom bursts out.', price: LEVELUP_PRICE, colors: ['#3a8a20', '#9aff5a'] },
  { id: 'lvl:ashtide', kind: 'levelup', name: 'Ash Tide', desc: 'A black shockwave and a storm of ash. Slay 100,000 in one run.', ach: 'kills100k', colors: ['#1a1418', '#ff3050'] },
  { id: 'lvl:eclipse', kind: 'levelup', name: 'Eclipse', desc: 'The sun goes dark around you, then flares. Slay 10,000,000 in total.', ach: 'life10m', colors: ['#000000', '#fff0b0'] },

  // ---- spell effects
  { id: 'spell:infernal', kind: 'spell', name: 'Infernal', desc: 'Every spell burns red-orange.', price: SPELL_PRICE, colors: ['#ff3a10', '#ffb060'] },
  { id: 'spell:spectral', kind: 'spell', name: 'Spectral', desc: 'Every spell glows ghostly cyan.', price: SPELL_PRICE, colors: ['#20d0ff', '#c0f8ff'] },
  { id: 'spell:void', kind: 'spell', name: 'Void', desc: 'Every spell turns deep violet.', price: SPELL_PRICE, colors: ['#7a20ff', '#e0a0ff'] },
  { id: 'spell:gilded', kind: 'spell', name: 'Gilded', desc: 'Every spell shines gold.', price: SPELL_PRICE, colors: ['#e0a020', '#fff0a0'] },
  { id: 'spell:venom', kind: 'spell', name: 'Venomous', desc: 'Every spell drips toxic green.', price: SPELL_PRICE, colors: ['#40c020', '#c0ff80'] },
  { id: 'spell:bloodmoon', kind: 'spell', name: 'Blood Moon', desc: 'Every spell bleeds crimson. Slay the Ashen King in an Apocalypse horde.', ach: 'kingApocalypse', colors: ['#8a0010', '#ff4050'] },
  { id: 'spell:prism', kind: 'spell', name: 'Prismatic', desc: 'Every spell in every color at once. Slay 25,000,000 in total.', ach: 'life25m', colors: ['#ff40a0', '#40f0ff'] },
];

export const cosById = new Map(COSMETICS.map((c) => [c.id, c]));

/** the sheet an outfit gives a hero */
export const outfitSheet = (def: CosmeticDef, heroId: string) => `skin-${heroId}-${def.skin}`;

/** outfits a hero can wear: their own two, and every hero's achievement outfits */
export const outfitsFor = (heroId: string) => COSMETICS.filter((c) => c.kind === 'outfit' && (!c.hero || c.hero === heroId));

// ------------------------------------------------------------------ Ember packs (premium currency)

export interface EmberPack {
  id: string;
  embers: number;
  /** bonus Embers on top, shown as "+N" */
  bonus: number;
  price: string;
  tag?: string;
}

export const PACKS: EmberPack[] = [
  { id: 'pack_s', embers: 500, bonus: 0, price: '$4.99' },
  { id: 'pack_m', embers: 1000, bonus: 100, price: '$9.99' },
  { id: 'pack_l', embers: 2000, bonus: 400, price: '$19.99', tag: 'Popular' },
  { id: 'pack_xl', embers: 5000, bonus: 1500, price: '$49.99', tag: 'Best value' },
];

/**
 * How Ember packs are bought. 'test' (the dev server, or VITE_IAP=test) hands the Embers out at once
 * and charges nothing: for trying the Skins page. Anything else keeps packs closed until a payment
 * provider (Steam, the app stores, Stripe…) is wired in behind `buyPack`.
 */
export const IAP_MODE: 'test' | 'closed' = import.meta.env.VITE_IAP === 'test' || (import.meta.env.DEV && import.meta.env.VITE_IAP !== 'closed') ? 'test' : 'closed';

/** Embers an achievement pays on top of its gold */
export const achEmbers = (goldReward: number) => Math.max(5, Math.round(goldReward / 20 / 5) * 5);

// ------------------------------------------------------------------ store

const KEY = 'ash-survivors-cosmetics';

export interface Equipped {
  /** per hero: the outfit cosmetic id, or none for the hero's own look */
  outfit: Record<string, string>;
  levelup: string | null;
  spell: string | null;
}

interface Saved {
  embers: number;
  /** bought cosmetics */
  owned: string[];
  equipped: Equipped;
  /** achievements whose Embers were already paid */
  paid: string[];
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const owned = Array.isArray(s.owned) ? s.owned.filter((id) => cosById.has(id)) : [];
    const eq = s.equipped ?? ({} as Partial<Equipped>);
    const outfit: Record<string, string> = {};
    for (const [h, id] of Object.entries(eq.outfit ?? {})) if (cosById.get(id)?.kind === 'outfit') outfit[h] = id;
    const pick = (id: unknown, kind: CosKind) => (typeof id === 'string' && cosById.get(id)?.kind === kind ? id : null);
    return {
      embers: Math.max(0, Math.floor(Number(s.embers) || 0)),
      owned,
      equipped: { outfit, levelup: pick(eq.levelup, 'levelup'), spell: pick(eq.spell, 'spell') },
      paid: Array.isArray(s.paid) ? s.paid.filter((x) => typeof x === 'string') : [],
    };
  } catch {
    return { embers: 0, owned: [], equipped: { outfit: {}, levelup: null, spell: null }, paid: [] };
  }
}

function persist(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ embers: s.embers, owned: s.owned, equipped: s.equipped, paid: s.paid }));
  } catch {
    /* private mode */
  }
}

interface CosState extends Saved {
  /** achievement ids unlocked (mirrored from achievements.ts, which owns them) */
  achUnlocked: Record<string, number>;
  buy: (id: string) => boolean;
  /** put on (or, with null, take off) a cosmetic; outfits are per hero */
  equip: (kind: CosKind, id: string | null, heroId?: string) => void;
  /** an Ember pack: granted at once in test mode */
  buyPack: (packId: string) => boolean;
  /** an achievement's Embers (once per achievement) */
  payAch: (achId: string, embers: number) => void;
}

export const useCos = create<CosState>((set, get) => {
  const commit = (patch: Partial<Saved>) => {
    const s = get();
    const next: Saved = { embers: s.embers, owned: s.owned, equipped: s.equipped, paid: s.paid, ...patch };
    persist(next);
    set(next);
  };
  return {
    ...load(),
    achUnlocked: {},
    buy: (id) => {
      const def = cosById.get(id);
      const { embers, owned } = get();
      if (!def || def.price === undefined || owned.includes(id) || embers < def.price) return false;
      commit({ embers: embers - def.price, owned: [...owned, id] });
      return true;
    },
    equip: (kind, id, heroId) => {
      const s = get();
      if (id !== null) {
        const def = cosById.get(id);
        if (!def || def.kind !== kind || !isOwned(id)) return;
        if (kind === 'outfit' && def.hero && def.hero !== heroId) return;
      }
      if (kind === 'outfit') {
        if (!heroId) return;
        const outfit = { ...s.equipped.outfit };
        if (id) outfit[heroId] = id;
        else delete outfit[heroId];
        commit({ equipped: { ...s.equipped, outfit } });
      } else commit({ equipped: { ...s.equipped, [kind]: id } });
    },
    buyPack: (packId) => {
      const p = PACKS.find((x) => x.id === packId);
      if (!p || IAP_MODE !== 'test') return false;
      commit({ embers: get().embers + p.embers + p.bonus });
      return true;
    },
    payAch: (achId, n) => {
      const s = get();
      if (s.paid.includes(achId)) return;
      commit({ embers: s.embers + n, paid: [...s.paid, achId] });
    },
  };
});

/** bought, or its achievement is done */
export function isOwned(id: string) {
  const def = cosById.get(id);
  if (!def) return false;
  const s = useCos.getState();
  return def.ach ? !!s.achUnlocked[def.ach] : s.owned.includes(id);
}

/** the sheet a hero runs with: their equipped outfit's, or their own */
export function sheetFor(heroId: string) {
  const c = CHARACTERS.find((x) => x.id === heroId);
  const id = useCos.getState().equipped.outfit[heroId];
  const def = id ? cosById.get(id) : undefined;
  if (def && isOwned(def.id)) return outfitSheet(def, heroId);
  return c?.sheet ?? CHARACTERS[0].sheet;
}

/** the equipped level-up / spell effect (if still owned) */
export function equippedFx(kind: 'levelup' | 'spell') {
  const id = useCos.getState().equipped[kind];
  return id && isOwned(id) ? id : null;
}
