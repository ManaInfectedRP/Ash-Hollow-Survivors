import { create } from 'zustand';
import { CHARACTERS } from './data/characters';
import { useCheats } from './cheats';
import { calendarSeason, type Season } from './seasons';
import { DEEP_OPEN } from './deep/defs';

/**
 * Cosmetics: outfits, level-up effects and spell effects. They change how a run looks and never how
 * it plays. Bought with Embers (the premium currency, from Ember packs or a little from every
 * achievement) or unlocked by the hardest achievements. Saved in localStorage.
 *
 * Outfit sheets are made by tools/skins.py: skin-<hero>-<skin>.png/.json, the hero's own frames
 * repainted, so they animate exactly like the hero. The holiday outfits (tools/holiday.py) are sold
 * only in their holiday's month (seasons.ts), and kept for good once bought.
 */
export type CosKind = 'outfit' | 'weapon' | 'levelup' | 'spell';

/** kinds worn per hero (the rest go with every hero) */
export const PER_HERO: CosKind[] = ['outfit', 'weapon'];

/**
 * What a weapon skin sheds along the blade (Player draws it), and its glow. Ids match the weapon
 * themes of tools/skins.py.
 */
export type WeaponFx =
  | 'ember' | 'frost' | 'venom' | 'void' | 'soul' | 'holy' | 'blood' | 'storm' | 'sakura' | 'tide' | 'ash' | 'blaze' | 'prism'
  // the holiday ones (tools/holiday.py): stripes out from the hand
  | 'candy' | 'eggshell' | 'maypole' | 'jack';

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
  /** weapon: the theme (sheet wskin-<held>-<theme>, and its particles) */
  wfx?: WeaponFx;
  /** weapon: an Ash & Hollow weapon sheet used as it is, in place of a generated one */
  sheet?: string;
  /** swatch for the Skins page: [main, accent] */
  colors: [string, string];
  /** a holiday's: sold only in its month */
  season?: Season;
  /** outfit: the hero is drawn this much bigger (the Yeti) */
  scale?: number;
  /** outfit: a lamp on the helmet that glows this colour (the Deep's miners): looks only */
  lamp?: number;
}

export const KINDS: { id: CosKind; name: string; blurb: string }[] = [
  { id: 'outfit', name: 'Outfits', blurb: 'What your hero wears into the night.' },
  { id: 'weapon', name: 'Weapons', blurb: 'The weapon in your hero’s hand: a new look, and what it sheds as you fight.' },
  { id: 'levelup', name: 'Level-up', blurb: 'What bursts out of you on every level-up.' },
  { id: 'spell', name: 'Spell effects', blurb: 'The color of every spell, blast and blade you cast – and of the weapon in your hand.' },
];

/** the Ashen Deep's outfits for every hero, earned down there; ids match tools/miners.py */
const DEEP_OUTFITS: CosmeticDef[] = [
  { id: 'outfit:miner', kind: 'outfit', skin: 'miner', name: 'Ember Miner', desc: 'Every hero. Canvas, coal dust and a brass helmet, its lamp lit. Clear a node of the Ashen Deep.', ach: 'deep1', colors: ['#a07a44', '#ffe080'], lamp: 0xfff0b0 },
  { id: 'outfit:cavedweller', kind: 'outfit', skin: 'cavedweller', name: 'Cave Dweller', desc: 'Every hero. Grey rags, sunless skin, eyes that catch the light, a candle on an iron pot. Bring an expedition of 3 nodes home.', ach: 'deepExpedition', colors: ['#4e5238', '#ff8a30'], lamp: 0xff9a40 },
  { id: 'outfit:deepdelver', kind: 'outfit', skin: 'deepdelver', name: 'Deep Delver', desc: 'Every hero. Crystal-iron plate with titanite burning in its brow. Clear depth 10 of the Ashen Deep.', ach: 'deep10', colors: ['#1e2638', '#70c8ff'], lamp: 0x70c8ff },
];

const OUTFIT_PRICE = 800;
const WEAPON_PRICE = 650;
const LEVELUP_PRICE = 500;
const SPELL_PRICE = 650;
const HOLIDAY = { outfit: 900, weapon: 700, levelup: 600, spell: 700 };

/** the holiday outfits every hero can wear: [skin id, name, desc, main, accent, season, scale?] (ids match tools/holiday.py) */
const HOLIDAY_OUTFITS: [string, string, string, string, string, Season, number?][] = [
  ['santa', 'Santa', 'Red coat, white trim, a hat and a beard to match.', '#b81a24', '#ffffff', 'xmas'],
  ['reindeer', 'Reindeer', 'Antlers, a red scarf and a nose that glows.', '#7a4218', '#e03a3a', 'xmas'],
  ['yeti', 'Yeti', 'White fur from head to foot. The Yeti stands a head taller than the rest.', '#e8eef6', '#5ab0ff', 'xmas', 1.25],
  ['grinch', 'Grinch', 'Green fur, a stolen Santa coat and a nasty grin.', '#4a8a28', '#e03a3a', 'xmas'],
  ['chick', 'Easter Chick', 'Fluffy, yellow and freshly hatched.', '#f0c820', '#ff8a10', 'easter'],
  ['paintedegg', 'Painted Egg', 'Pastel stripes and a cap of eggshell.', '#f0a8d0', '#a8d8f0', 'easter'],
  ['easterbunny', 'Easter Bunny', 'White fur, pink nose, ears up.', '#eceaf4', '#ffa0c0', 'easter'],
  ['flowercrown', 'Flower Crown', 'White linen and a crown of summer flowers.', '#f8f8f0', '#4a8aff', 'midsummer'],
  ['folkdrakt', 'Folk Dress', 'Blue and yellow, a red band and a red ribbon.', '#2050b0', '#ffd030', 'midsummer'],
  ['midnightsun', 'Midnight Sun', 'A straw hat, shades and a coral summer coat.', '#e86a50', '#1a9090', 'midsummer'],
  ['pumpkinhead', 'Pumpkin Head', 'A carved head that glows from inside.', '#e06a10', '#3e1a5c', 'halloween'],
  ['skeleton', 'Skeleton', 'Black cloth and bare bones.', '#18141c', '#eee8d6', 'halloween'],
  ['vampire', 'Vampire', 'Pale, fanged, and dressed for the night.', '#22121c', '#e01a2a', 'halloween'],
  ['witch', 'Witch', 'A tall hat, green skin and violet robes.', '#3a1a5a', '#80f040', 'halloween'],
];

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

const WFX_WORD: Record<WeaponFx, string> = {
  ember: 'embers', frost: 'frost', venom: 'venom', void: 'void sparks', soul: 'souls', holy: 'holy light', blood: 'blood',
  storm: 'sparks of lightning', sakura: 'petals', tide: 'sea spray', ash: 'ash and cinders', blaze: 'light', prism: 'every color',
  candy: 'snowflakes', eggshell: 'feathers', maypole: 'petals', jack: 'ghostly flames',
};

/** each hero's two Store weapons: [id, name, theme, main, accent, existing sheet?] */
const HERO_WEAPONS: Record<string, [string, string, WeaponFx, string, string, string?][]> = {
  knight: [['emberblade', 'Ember Blade', 'ember', '#e05a10', '#ffd060', 'weapon-flame_longsword'], ['frostbite', 'Frostbite', 'frost', '#4aa0e0', '#ffffff', 'weapon-frost_longsword']],
  adept: [['rimefang', 'Rimefang', 'frost', '#4aa0e0', '#ffffff', 'weapon-frost_shortsword'], ['voidedge', 'Voidedge', 'void', '#7020c0', '#f0d0ff']],
  warden: [['emberlance', 'Emberlance', 'ember', '#e05a10', '#ffd060'], ['soulpike', 'Soulpike', 'soul', '#3a8ae0', '#e8f8ff']],
  hunter: [['venomfang', 'Venomfang', 'venom', '#40a020', '#e0ffb0'], ['shadowfang', 'Shadowfang', 'void', '#7020c0', '#f0d0ff']],
  pilgrim: [['sakura', 'Petal Knife', 'sakura', '#d070a0', '#ffffff'], ['soulknife', 'Soulknife', 'soul', '#3a8ae0', '#e8f8ff']],
  reaper: [['hellreap', 'Hellreaper', 'ember', '#e05a10', '#ffd060'], ['plaguescythe', 'Plague Scythe', 'venom', '#40a020', '#e0ffb0']],
  tempest: [['stormcaller', 'Stormcaller', 'storm', '#7a88a8', '#ffe040'], ['tidebreaker', 'Tidebreaker', 'tide', '#1a7a80', '#40e0d0']],
  regent: [['sunblade', 'Sunblade', 'holy', '#e0b840', '#ffffff'], ['bloodcrown', 'Bloodcrown', 'blood', '#a01020', '#ffb0a0']],
  witchhunter: [['arbalest', 'Holy Arbalest', 'holy', '#e0b840', '#ffffff'], ['hexbow', 'Hexbow', 'void', '#7020c0', '#f0d0ff']],
  ranger: [['frostwood', 'Frostwood Bow', 'frost', '#4aa0e0', '#ffffff'], ['emberbow', 'Emberbow', 'ember', '#e05a10', '#ffd060']],
  plague: [['brimstone', 'Brimstone Censer', 'ember', '#e05a10', '#ffd060'], ['miasma', 'Miasma Censer', 'venom', '#40a020', '#e0ffb0']],
  necro: [['lichstaff', 'Lich Staff', 'frost', '#4aa0e0', '#ffffff'], ['bloodstaff', 'Blood Staff', 'blood', '#a01020', '#ffb0a0']],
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
  // ---- holiday outfits for every hero, only in their month
  ...HOLIDAY_OUTFITS.map<CosmeticDef>(([skin, name, desc, a, b, season, scale]) => ({
    id: `outfit:${skin}`,
    kind: 'outfit',
    skin,
    name,
    desc: `Every hero. ${desc}`,
    price: HOLIDAY.outfit,
    season,
    scale,
    colors: [a, b],
  })),
  { id: 'outfit:gildedflame', kind: 'outfit', skin: 'gildedflame', name: 'Gilded Flame', desc: 'Every hero. Slay the Ashen King with every hero.', ach: 'kingHeroesAll', colors: ['#d09a20', '#ffc040'] },
  // ---- the Ashen Deep's outfits (tools/miners.py): a helmet whose lamp burns, from the Deep's achievements
  ...(DEEP_OPEN ? DEEP_OUTFITS : []),

  // ---- weapons: two per hero in the Store
  ...CHARACTERS.flatMap((c) =>
    (HERO_WEAPONS[c.id] ?? []).map<CosmeticDef>(([id, name, wfx, a, b, sheet]) => ({
      id: `weapon:${c.id}:${id}`,
      kind: 'weapon',
      name,
      desc: `For the ${c.name}. Sheds ${WFX_WORD[wfx]} as you fight.`,
      price: WEAPON_PRICE,
      hero: c.id,
      wfx,
      sheet,
      colors: [a, b],
    })),
  ),
  // ---- weapons for every hero, from hard achievements
  { id: 'weapon:ash', kind: 'weapon', wfx: 'ash', name: 'Tempered in Ash', desc: 'Every hero. Black iron, white-hot edges. Slay the Ashen King on Hard.', ach: 'kingHard', colors: ['#1e1a1e', '#ff5a10'] },
  { id: 'weapon:blaze', kind: 'weapon', wfx: 'blaze', name: 'Blazing Soul', desc: 'Every hero. A weapon of living light. Reach level 100 in one run.', ach: 'level100', colors: ['#e07a18', '#fff6d8'] },
  { id: 'weapon:prism', kind: 'weapon', wfx: 'prism', name: 'Thrice-Forged', desc: 'Every hero. Every color, hilt to tip. Prestige one spell three times.', ach: 'prestige3', colors: ['#ff40a0', '#40f0ff'] },
  // ---- holiday weapons for every hero
  { id: 'weapon:candy', kind: 'weapon', wfx: 'candy', name: 'Candy Cane', desc: 'Every hero. Red and white stripes; sheds snowflakes.', price: HOLIDAY.weapon, season: 'xmas', colors: ['#d81e28', '#ffffff'] },
  { id: 'weapon:eggshell', kind: 'weapon', wfx: 'eggshell', name: 'Painted Egg', desc: 'Every hero. Pastel stripes; sheds feathers and confetti.', price: HOLIDAY.weapon, season: 'easter', colors: ['#f0a8d0', '#a8d8f0'] },
  { id: 'weapon:maypole', kind: 'weapon', wfx: 'maypole', name: 'Maypole', desc: 'Every hero. Blue, yellow and green; sheds petals.', price: HOLIDAY.weapon, season: 'midsummer', colors: ['#2a6ad8', '#ffd030'] },
  { id: 'weapon:jack', kind: 'weapon', wfx: 'jack', name: "Jack-o'-Blade", desc: 'Every hero. Orange and black; sheds ghostly flames.', price: HOLIDAY.weapon, season: 'halloween', colors: ['#ff7a10', '#1e1418'] },

  // ---- level-up effects
  { id: 'lvl:nova', kind: 'levelup', name: 'Ember Nova', desc: 'A ring of fire rolls out from you.', price: LEVELUP_PRICE, colors: ['#ff5a1a', '#ffc060'] },
  { id: 'lvl:thunder', kind: 'levelup', name: 'Thunderclap', desc: 'Lightning strikes all around you.', price: LEVELUP_PRICE, colors: ['#5a6aff', '#e8f0ff'] },
  { id: 'lvl:frost', kind: 'levelup', name: 'Frost Bloom', desc: 'A flower of ice bursts open at your feet.', price: LEVELUP_PRICE, colors: ['#5ab8ff', '#d8f4ff'] },
  { id: 'lvl:souls', kind: 'levelup', name: 'Soul Fountain', desc: 'A pillar of souls rises up and rains down.', price: LEVELUP_PRICE, colors: ['#3a8aff', '#a0f0ff'] },
  { id: 'lvl:venom', kind: 'levelup', name: 'Toxic Bloom', desc: 'A cloud of green venom bursts out.', price: LEVELUP_PRICE, colors: ['#3a8a20', '#9aff5a'] },
  { id: 'lvl:ashtide', kind: 'levelup', name: 'Ash Tide', desc: 'A black shockwave and a storm of ash. Slay 100,000 in one run.', ach: 'kills100k', colors: ['#1a1418', '#ff3050'] },
  { id: 'lvl:presents', kind: 'levelup', name: 'Snowfall', desc: 'A burst of snow and wrapped presents.', price: HOLIDAY.levelup, season: 'xmas', colors: ['#d81e28', '#ffffff'] },
  { id: 'lvl:egghunt', kind: 'levelup', name: 'Egg Hunt', desc: 'Painted eggs and feathers fly everywhere.', price: HOLIDAY.levelup, season: 'easter', colors: ['#f0a8d0', '#fff6a0'] },
  { id: 'lvl:maypole', kind: 'levelup', name: 'Maypole Dance', desc: 'Blue and yellow flowers spin up around you.', price: HOLIDAY.levelup, season: 'midsummer', colors: ['#2a6ad8', '#ffd030'] },
  { id: 'lvl:bats', kind: 'levelup', name: 'Bat Swarm', desc: 'A flock of bats bursts out under an orange flash.', price: HOLIDAY.levelup, season: 'halloween', colors: ['#1e1418', '#ff7a10'] },
  { id: 'lvl:eclipse', kind: 'levelup', name: 'Eclipse', desc: 'The sun goes dark around you, then flares. Slay 10,000,000 in total.', ach: 'life10m', colors: ['#000000', '#fff0b0'] },

  // ---- spell effects
  { id: 'spell:infernal', kind: 'spell', name: 'Infernal', desc: 'Every spell burns red-orange.', price: SPELL_PRICE, colors: ['#ff3a10', '#ffb060'] },
  { id: 'spell:spectral', kind: 'spell', name: 'Spectral', desc: 'Every spell glows ghostly cyan.', price: SPELL_PRICE, colors: ['#20d0ff', '#c0f8ff'] },
  { id: 'spell:void', kind: 'spell', name: 'Void', desc: 'Every spell turns deep violet.', price: SPELL_PRICE, colors: ['#7a20ff', '#e0a0ff'] },
  { id: 'spell:gilded', kind: 'spell', name: 'Gilded', desc: 'Every spell shines gold.', price: SPELL_PRICE, colors: ['#e0a020', '#fff0a0'] },
  { id: 'spell:venom', kind: 'spell', name: 'Venomous', desc: 'Every spell drips toxic green.', price: SPELL_PRICE, colors: ['#40c020', '#c0ff80'] },
  { id: 'spell:bloodmoon', kind: 'spell', name: 'Blood Moon', desc: 'Every spell bleeds crimson. Slay the Ashen King in an Apocalypse horde.', ach: 'kingApocalypse', colors: ['#8a0010', '#ff4050'] },
  { id: 'spell:candy', kind: 'spell', name: 'Candy Cane', desc: 'Every spell in red and white, with a touch of green.', price: HOLIDAY.spell, season: 'xmas', colors: ['#e01a2a', '#ffffff'] },
  { id: 'spell:pastel', kind: 'spell', name: 'Pastel', desc: 'Every spell in soft Easter colors.', price: HOLIDAY.spell, season: 'easter', colors: ['#f0a8d0', '#a8d8f0'] },
  { id: 'spell:midsummer', kind: 'spell', name: 'Midsummer', desc: 'Every spell in blue and yellow.', price: HOLIDAY.spell, season: 'midsummer', colors: ['#2a6ad8', '#ffd030'] },
  { id: 'spell:hallow', kind: 'spell', name: 'Hallowed', desc: 'Every spell in pumpkin orange, violet and slime green.', price: HOLIDAY.spell, season: 'halloween', colors: ['#ff7a10', '#8a40e0'] },
  { id: 'spell:prism', kind: 'spell', name: 'Prismatic', desc: 'Every spell in every color at once. Slay 25,000,000 in total.', ach: 'life25m', colors: ['#ff40a0', '#40f0ff'] },
];

export const cosById = new Map(COSMETICS.map((c) => [c.id, c]));

/** the holiday the Store is in now (the calendar, or the cheat menu's pick) */
export function seasonNow(): Season | null {
  const o = useCheats.getState().season;
  return o === 'auto' ? calendarSeason() : o === 'none' ? null : o;
}

/** can be bought now: not a holiday's, or its holiday is on */
export const onSale = (def: CosmeticDef) => !def.season || def.season === seasonNow();

/** the sheet an outfit gives a hero */
export const outfitSheet = (def: CosmeticDef, heroId: string) => `skin-${heroId}-${def.skin}`;

/** outfits (or weapons) a hero can use: their own two, and every hero's achievement ones */
export const outfitsFor = (heroId: string, kind: CosKind = 'outfit') => COSMETICS.filter((c) => c.kind === kind && (!c.hero || c.hero === heroId));

/** the weapon sheet a weapon skin gives a hero (texture key = file name) */
export const weaponSheet = (def: CosmeticDef, heroId: string) => {
  const held = CHARACTERS.find((c) => c.id === heroId)?.held ?? CHARACTERS[0].held;
  return def.sheet ?? `wskin-${held}-${def.wfx}`;
};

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
  /** per hero: the weapon skin id */
  weapon: Record<string, string>;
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
    const perHero = (rec: Record<string, string> | undefined, kind: CosKind) => {
      const out: Record<string, string> = {};
      for (const [h, id] of Object.entries(rec ?? {})) if (cosById.get(id)?.kind === kind) out[h] = id;
      return out;
    };
    const outfit = perHero(eq.outfit, 'outfit');
    const weapon = perHero(eq.weapon, 'weapon');
    const pick = (id: unknown, kind: CosKind) => (typeof id === 'string' && cosById.get(id)?.kind === kind ? id : null);
    return {
      embers: Math.max(0, Math.floor(Number(s.embers) || 0)),
      owned,
      equipped: { outfit, weapon, levelup: pick(eq.levelup, 'levelup'), spell: pick(eq.spell, 'spell') },
      paid: Array.isArray(s.paid) ? s.paid.filter((x) => typeof x === 'string') : [],
    };
  } catch {
    return { embers: 0, owned: [], equipped: { outfit: {}, weapon: {}, levelup: null, spell: null }, paid: [] };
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
  /** the cheat menu: Embers, and every cosmetic that can be bought */
  cheatEmbers: (n: number) => void;
  cheatOwnAll: () => void;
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
      if (!def || def.price === undefined || owned.includes(id) || embers < def.price || !onSale(def)) return false;
      commit({ embers: embers - def.price, owned: [...owned, id] });
      return true;
    },
    equip: (kind, id, heroId) => {
      const s = get();
      if (id !== null) {
        const def = cosById.get(id);
        if (!def || def.kind !== kind || !isOwned(id)) return;
        if (def.hero && def.hero !== heroId) return;
      }
      if (kind === 'outfit' || kind === 'weapon') {
        if (!heroId) return;
        const rec = { ...s.equipped[kind] };
        if (id) rec[heroId] = id;
        else delete rec[heroId];
        commit({ equipped: { ...s.equipped, [kind]: rec } });
      } else commit({ equipped: { ...s.equipped, [kind]: id } });
    },
    buyPack: (packId) => {
      const p = PACKS.find((x) => x.id === packId);
      if (!p || IAP_MODE !== 'test') return false;
      commit({ embers: get().embers + p.embers + p.bonus });
      return true;
    },
    cheatEmbers: (n) => commit({ embers: get().embers + n }),
    cheatOwnAll: () => commit({ owned: COSMETICS.filter((c) => c.price !== undefined).map((c) => c.id) }),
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
  if (def.ach && useCheats.getState().allSkins) return true;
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

/** how much bigger the hero's outfit draws them (1: as they are) */
export function scaleFor(heroId: string) {
  const id = useCos.getState().equipped.outfit[heroId];
  const def = id ? cosById.get(id) : undefined;
  return def && isOwned(def.id) ? (def.scale ?? 1) : 1;
}

/** the glow of the helmet lamp the hero's outfit has, if it has one */
export function lampFor(heroId: string) {
  const id = useCos.getState().equipped.outfit[heroId];
  const def = id ? cosById.get(id) : undefined;
  return def && isOwned(def.id) ? (def.lamp ?? null) : null;
}

/** the hero's equipped weapon skin (if still owned): its sheet and what it sheds */
export function weaponFor(heroId: string): { sheet: string; wfx: WeaponFx } | null {
  const id = useCos.getState().equipped.weapon[heroId];
  const def = id ? cosById.get(id) : undefined;
  if (!def || !isOwned(def.id) || !def.wfx) return null;
  return { sheet: weaponSheet(def, heroId), wfx: def.wfx };
}

/** the equipped level-up / spell effect (if still owned) */
export function equippedFx(kind: 'levelup' | 'spell') {
  const id = useCos.getState().equipped[kind];
  return id && isOwned(id) ? id : null;
}

// the cheat menu's "Achievement skins": everything that shows what's owned looks again
useCheats.subscribe((s, p) => {
  if (s.allSkins !== p.allSkins) useCos.setState({ achUnlocked: { ...useCos.getState().achUnlocked } });
});
