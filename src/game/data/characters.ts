/** Playable characters: an Ash & Hollow armor sheet, the weapon they hold and the spell they start with. */
export interface CharacterDef {
  id: string;
  name: string;
  sheet: string;
  /** weapon-<id> sheet held on the player.bones rig */
  held: string;
  start: string;
  /** the only spells this hero can learn (8 of them, the starting spell first) */
  spells: string[];
  blurb: string;
  bonus: Partial<Record<'maxHp' | 'might' | 'area' | 'speed' | 'magnet' | 'cooldown' | 'armor', number>>;
  bonusText: string;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'knight',
    name: 'Ashen Knight',
    sheet: 'player-knight_armor',
    held: 'longsword',
    start: 'blades',
    spells: ['blades', 'aegis', 'axes', 'knives', 'scythe', 'aura', 'ember', 'frost'],
    blurb: 'A sworn blade of the old court. Spectral swords circle at his side.',
    bonus: { maxHp: 30, armor: 1 },
    bonusText: '+30 max HP, +1 armor',
  },
  {
    id: 'adept',
    name: 'Ember Adept',
    sheet: 'player-ember_robes',
    held: 'flame_shortsword',
    start: 'ember',
    spells: ['ember', 'shock', 'meteor', 'bolt', 'storm', 'chain', 'frost', 'knives'],
    blurb: 'Keeper of the last bonfire. Hurls orbs of living flame.',
    bonus: { might: 0.1 },
    bonusText: '+10% might',
  },
  {
    id: 'warden',
    name: 'Frost Warden',
    sheet: 'player-frostbound_mantle',
    held: 'frost_spear',
    start: 'frost',
    spells: ['frost', 'aegis', 'venom', 'storm', 'chain', 'blades', 'axes', 'aura'],
    blurb: 'Walks the frozen mire. Every breath is a blizzard.',
    bonus: { area: 0.1 },
    bonusText: '+10% area',
  },
  {
    id: 'hunter',
    name: 'Hollow Hunter',
    sheet: 'player-hunter_leathers',
    held: 'dagger',
    start: 'knives',
    spells: ['knives', 'axes', 'blades', 'scythe', 'venom', 'ember', 'frost', 'bolt'],
    blurb: 'Quick hands, quicker feet. Throws a storm of knives.',
    bonus: { speed: 0.12 },
    bonusText: '+12% move speed',
  },
  {
    id: 'pilgrim',
    name: 'Soul Pilgrim',
    sheet: 'player-white_kimono',
    held: 'bridal_knife',
    start: 'bolt',
    spells: ['bolt', 'aegis', 'vortex', 'lance', 'aura', 'chain', 'frost', 'venom'],
    blurb: 'Gathers lost souls and sends them hunting.',
    bonus: { magnet: 0.4 },
    bonusText: '+40% pickup range',
  },
  {
    id: 'reaper',
    name: 'Grave Reaper',
    sheet: 'player-warden_plate',
    held: 'bone_scythe',
    start: 'scythe',
    spells: ['scythe', 'vortex', 'venom', 'bolt', 'axes', 'blades', 'frost', 'meteor'],
    blurb: 'Gravekeeper of the old crypts. Harvests the dead in great circles.',
    bonus: { maxHp: 20, might: 0.05 },
    bonusText: '+20 max HP, +5% might',
  },
  {
    id: 'tempest',
    name: 'Tempest Herald',
    sheet: 'player-whale_scale',
    held: 'cloudbreaker',
    start: 'chain',
    spells: ['chain', 'shock', 'storm', 'lance', 'frost', 'bolt', 'aura', 'vortex'],
    blurb: 'Sworn to the storm above the sea. Lightning leaps from hand to horde.',
    bonus: { speed: 0.06, magnet: 0.2 },
    bonusText: '+6% speed, +20% pickup range',
  },
  {
    id: 'regent',
    name: 'Ash Regent',
    sheet: 'player-ashen_regalia',
    held: 'ashen_greatsword',
    start: 'meteor',
    spells: ['meteor', 'shock', 'ember', 'lance', 'aura', 'vortex', 'storm', 'chain'],
    blurb: "Heir to the Ashen Throne. Calls burning stars down on the dead.",
    bonus: { cooldown: 0.08 },
    bonusText: '-8% cooldowns',
  },
  {
    id: 'witchhunter',
    name: 'Witch Hunter',
    sheet: 'player-witch_hunter_coat',
    held: 'crossbow',
    start: 'silver',
    spells: ['silver', 'holywater', 'snare', 'sigil', 'lance', 'aura', 'ember', 'aegis'],
    blurb: 'Silver, holy water and iron. Hunts what hides in the dark.',
    bonus: { armor: 1, might: 0.05 },
    bonusText: '+1 armor, +5% might',
  },
  {
    id: 'ranger',
    name: 'Elf Ranger',
    sheet: 'player-elven_leathers',
    held: 'elven_bow',
    start: 'arrows',
    spells: ['arrows', 'rain', 'thorns', 'gale', 'venom', 'frost', 'storm', 'blades'],
    blurb: 'Last archer of the silver wood. Her arrows never miss.',
    bonus: { speed: 0.08, magnet: 0.2 },
    bonusText: '+8% speed, +20% pickup range',
  },
];

/** Sheets the boot scene has to load for the roster. */
export const PLAYER_SHEETS = CHARACTERS.map((c) => c.sheet);
export const HELD_WEAPONS = CHARACTERS.map((c) => c.held);
