import type { BiomeId } from '../core/Biomes';
import { hash2 } from '../rng';

/** the Ashen Deep is still being balanced: offered only with ?debug */
export const DEEP_OPEN = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

/**
 * The Ashen Deep's data: the mine biomes, the Omens they yield, the Titanite upgrades bought between
 * expeditions, and the depth map – an endless grid of nodes, column x and depth y, each one decided
 * by its coordinates alone so the map is the same for every visit.
 */

// ------------------------------------------------------------------ mine biomes

export type MineBiomeId = 'mines' | 'fungal' | 'frozen' | 'magma' | 'sulphur';

export interface MineBiome {
  id: MineBiomeId;
  name: string;
  /** the surface biome whose ground the tunnel floor is drawn with */
  ground: BiomeId;
  /** the rock's colour, as per-channel multipliers on the darkened ground */
  rock: [number, number, number];
  /** boulder textures along the walls */
  boulders: string[];
  /** floor decor: [texture, chance per open cell, glow colour?, tint?] */
  decor: [string, number, number?, number?][];
  /** the Omen this biome yields */
  omen: OmenId;
  /** map colour */
  color: string;
}

export const MINE_BIOMES: MineBiome[] = [
  {
    id: 'mines',
    name: 'The Hollow Mines',
    ground: 'grave',
    rock: [1, 0.95, 1.05],
    boulders: ['b:rock', 'b:basalt'],
    decor: [
      ['prop:bone', 0.005],
      ['prop:skull', 0.003],
      ['b:pebbles', 0.022, undefined, 0x9a90a0],
      ['prop:glow_mushroom', 0.005, 0x60ffc0],
    ],
    omen: 'bone',
    color: '#8a7a90',
  },
  {
    id: 'fungal',
    name: 'The Fungal Hollows',
    ground: 'mire',
    rock: [0.85, 1.05, 0.95],
    boulders: ['b:mossrock'],
    decor: [
      ['prop:glow_mushroom', 0.02, 0x60ffc0],
      ['b:reeds', 0.012],
      ['prop:bone', 0.003, undefined, 0x9aa890],
    ],
    omen: 'spore',
    color: '#4aa080',
  },
  {
    id: 'frozen',
    name: 'The Frozen Depths',
    ground: 'frost',
    rock: [0.8, 0.92, 1.2],
    boulders: ['b:snowrock', 'b:crystal'],
    decor: [
      ['b:iceshard', 0.015],
      ['b:snowtuft', 0.01],
      ['prop:skull', 0.002, undefined, 0xa8c8ff],
    ],
    omen: 'frost',
    color: '#7aa8e0',
  },
  {
    id: 'magma',
    name: 'The Magma Fissure',
    ground: 'embers',
    rock: [1.2, 0.85, 0.75],
    boulders: ['b:obsidian', 'b:basalt'],
    decor: [
      ['b:vent', 0.008, 0xff6a20],
      ['b:ashpile', 0.014],
      ['prop:skull', 0.002, undefined, 0x806060],
    ],
    omen: 'ember',
    color: '#e0603a',
  },
  {
    id: 'sulphur',
    name: 'The Sulphur Vents',
    ground: 'wastes',
    rock: [1.15, 1.1, 0.7],
    boulders: ['b:sandrock'],
    decor: [
      ['b:pebbles', 0.02, undefined, 0xe8d070],
      ['b:scrub', 0.008, undefined, 0xc8c060],
      ['prop:bone', 0.004],
    ],
    omen: 'storm',
    color: '#d8c040',
  },
];

export const mineBiome = (id: MineBiomeId) => MINE_BIOMES.find((b) => b.id === id) ?? MINE_BIOMES[0];

// ------------------------------------------------------------------ omens

export type OmenId = 'bone' | 'spore' | 'frost' | 'ember' | 'storm';

export interface OmenDef {
  id: OmenId;
  name: string;
  desc: string;
  icon: string;
  /** tint of the omen's icon and pickup */
  tint: number;
  /** spells offered three times as often */
  boost: string[];
  /** spells never offered as new ones */
  ban: string[];
  /** relic offers weighted by this */
  relics?: number;
}

/**
 * Omens are found in the Deep and armed before an expedition: for its whole length they bend the
 * level-up cards toward one kind of magic (and away from its opposite).
 */
export const OMENS: OmenDef[] = [
  {
    id: 'bone',
    name: 'Bone Omen',
    desc: 'Blades, bones and the dead are offered 3× as often; relics 1.5×.',
    icon: 'soul_nameless',
    tint: 0xe8e0d0,
    boost: ['blades', 'axes', 'scythe', 'bonespear', 'raise', 'burst', 'skulls', 'bonestorm'],
    ban: [],
    relics: 1.5,
  },
  {
    id: 'spore',
    name: 'Spore Omen',
    desc: 'Poison, rot and roots are offered 3× as often.',
    icon: 'soul_nameless',
    tint: 0x60e0a0,
    boost: ['venom', 'miasma', 'contagion', 'blight', 'thorns', 'rats'],
    ban: [],
  },
  {
    id: 'frost',
    name: 'Frost Omen',
    desc: 'Frost and wind are offered 3× as often. No new fire spells.',
    icon: 'soul_nameless',
    tint: 0x90c8ff,
    boost: ['frost', 'gale', 'snare', 'aegis'],
    ban: ['ember', 'meteor', 'holywater'],
  },
  {
    id: 'ember',
    name: 'Ember Omen',
    desc: 'Fire and holy light are offered 3× as often. No new frost spells.',
    icon: 'soul_nameless',
    tint: 0xff8040,
    boost: ['ember', 'meteor', 'aura', 'holywater', 'sigil'],
    ban: ['frost', 'gale'],
  },
  {
    id: 'storm',
    name: 'Storm Omen',
    desc: 'Lightning and light are offered 3× as often.',
    icon: 'soul_nameless',
    tint: 0xfff080,
    boost: ['storm', 'chain', 'shock', 'lance', 'bolt', 'silver'],
    ban: [],
  },
];

export const omenDef = (id: OmenId) => OMENS.find((o) => o.id === id)!;

// ------------------------------------------------------------------ upgrades

export type DeepUpId = 'lantern' | 'ward' | 'tank' | 'torches' | 'torchlife' | 'powder' | 'blast' | 'charge' | 'axle' | 'pick';

export interface DeepUpDef {
  id: DeepUpId;
  name: string;
  icon: string;
  max: number;
  /** Titanite for the first rank (later ranks cost more) */
  cost: number;
  desc: string;
}

export const DEEP_UPS: DeepUpDef[] = [
  { id: 'lantern', name: 'Lantern Oil', icon: 'deep:lantern', max: 5, cost: 40, desc: "+12% to the cart's light" },
  { id: 'ward', name: 'Ashen Ward', icon: 'deep:ward', max: 5, cost: 50, desc: 'The Hollow Dark gathers 12% slower' },
  { id: 'tank', name: 'Brimstone Bunker', icon: 'deep:tank', max: 5, cost: 30, desc: '+100 Brimstone you can store' },
  { id: 'torches', name: 'Torch Satchel', icon: 'deep:torches', max: 4, cost: 35, desc: '+1 torch carried' },
  { id: 'torchlife', name: 'Pitch-Soaked Torches', icon: 'deep:torchlife', max: 4, cost: 30, desc: 'Torches burn 25% longer' },
  { id: 'powder', name: 'Powder Horn', icon: 'deep:powder', max: 4, cost: 45, desc: '+1 powder keg carried' },
  { id: 'blast', name: 'Wider Kegs', icon: 'deep:blast', max: 4, cost: 40, desc: 'Powder kegs blast 15% wider' },
  { id: 'charge', name: 'Packed Powder', icon: 'deep:charge', max: 5, cost: 35, desc: 'Powder kegs deal 40% more damage' },
  { id: 'axle', name: 'Greased Axles', icon: 'deep:axle', max: 5, cost: 40, desc: 'The cart rolls 15% faster' },
  { id: 'pick', name: "Prospector's Pick", icon: 'deep:pick', max: 5, cost: 45, desc: '+15% Titanite found' },
];

export const upCost = (d: DeepUpDef, rank: number) => Math.round((d.cost * Math.pow(rank + 1, 1.5)) / 5) * 5;

/** what the upgrades come to */
export function deepStats(ups: Partial<Record<DeepUpId, number>>) {
  const r = (id: DeepUpId) => ups[id] ?? 0;
  return {
    lightMul: 1 + 0.12 * r('lantern'),
    darkMul: Math.pow(0.88, r('ward')),
    fuelCap: 300 + 100 * r('tank'),
    torches: 2 + r('torches'),
    /** seconds a torch burns */
    torchLife: 25 * (1 + 0.25 * r('torchlife')),
    powder: 1 + r('powder'),
    /** a powder keg's blast radius (px) */
    blastR: 64 * (1 + 0.15 * r('blast')),
    blastDmg: 1 + 0.4 * r('charge'),
    speedMul: 1 + 0.15 * r('axle'),
    titaniteMul: 1 + 0.15 * r('pick'),
  };
}

// ------------------------------------------------------------------ the depth map

export type NodeKind = 'titanite' | 'gold' | 'omen' | 'cache';

export interface DeepNode {
  x: number;
  /** depth, 1 and down */
  y: number;
  key: string;
  biome: MineBiomeId;
  kind: NodeKind;
  /** a ruined city: a great soul guards its vein */
  city: boolean;
  /** the tunnel's seed */
  seed: number;
}

const MAP_SEED = 0x0de6;

export const nodeKey = (x: number, y: number) => `${x},${y}`;

export function nodeAt(x: number, y: number): DeepNode {
  const h = (salt: number) => hash2(x, y, MAP_SEED + salt) / 4294967296;
  // biomes come in regions 4 columns wide and 6 deep; the first three depths are always the mines
  const region = hash2(Math.floor(x / 4), Math.floor((y - 1) / 6), MAP_SEED + 7) / 4294967296;
  const biome: MineBiomeId = y <= 3 ? 'mines' : MINE_BIOMES[Math.floor(region * MINE_BIOMES.length)].id;
  const city = y % 5 === 0 && (((x % 3) + 3) % 3 === 0);
  const r = h(1) * (y >= 3 ? 10.5 : 9);
  const kind: NodeKind = r < 4 ? 'titanite' : r < 7 ? 'gold' : r < 9 ? 'cache' : 'omen';
  return { x, y, key: nodeKey(x, y), biome, kind, city, seed: hash2(x, y, MAP_SEED + 3) };
}

/** the great soul in a city's vein: a later one every five depths, the Ashen King from depth 30 */
export const cityBossIndex = (depth: number) => Math.min(5, Math.max(0, Math.floor(depth / 5) - 1));

/** Brimstone to ride into a node: deeper costs more, and going down costs more than going sideways */
export const travelCost = (to: DeepNode, down: boolean) => (down ? 20 + 2 * to.y : 12 + to.y);

/** the nodes one step on from a node: left, right and down (never back up) */
export const neighbours = (x: number, y: number) => [nodeAt(x - 1, y), nodeAt(x + 1, y), nodeAt(x, y + 1)];

/** Titanite a cleared node pays */
export function nodeTitanite(n: DeepNode, firstTime: boolean) {
  let t = 8 + n.y * 2;
  if (n.kind === 'titanite') t += 25 + n.y * 4;
  if (n.kind === 'cache') t += 12 + n.y * 2;
  if (n.city) t *= 2;
  return firstTime ? t : Math.ceil(t / 2);
}
