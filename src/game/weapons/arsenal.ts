import { useCheats } from '../cheats';
import type { Offer, Slot } from '../../stores/game';
import { BASE_STATS, type Stats } from '../core/Player';
import type { GameScene } from '../scenes/GameScene';
import { PRESTIGE_MUL, WEAPONS, type Weapon } from './weapons';
import { applyMeta } from '../meta';
import { omenDef } from '../deep/defs';

/** Passive relics: each level adds a flat step to one stat. */
export interface PassiveDef {
  id: string;
  name: string;
  icon: string;
  max: number;
  desc: string;
  apply: (s: Stats, lv: number) => void;
}

export const PASSIVES: PassiveDef[] = [
  { id: 'might', name: 'Titanite Core', icon: 'titanite', max: 5, desc: '+10% damage', apply: (s, l) => (s.might += 0.1 * l) },
  { id: 'haste', name: 'Ember Herb', icon: 'ember_herb', max: 5, desc: '-7% cooldowns', apply: (s, l) => (s.cooldown *= Math.pow(0.93, l)) },
  { id: 'swift', name: 'Hunter Boots', icon: 'hunter_leathers', max: 5, desc: '+8% move speed', apply: (s, l) => (s.speed *= 1 + 0.08 * l) },
  { id: 'magnet', name: "Knight's Soul", icon: 'soul_lost_knight', max: 5, desc: '+30% pickup range', apply: (s, l) => (s.magnet *= 1 + 0.3 * l) },
  { id: 'vigor', name: 'Estus Flask', icon: 'flask', max: 5, desc: '+20 max HP', apply: (s, l) => (s.maxHp += 20 * l) },
  { id: 'area', name: 'Whale Scale', icon: 'whale_scale', max: 5, desc: '+10% area', apply: (s, l) => (s.area += 0.1 * l) },
  { id: 'echo', name: 'Ember Shard', icon: 'flask_shard', max: 2, desc: '+1 projectile / strike', apply: (s, l) => (s.amount += l) },
  { id: 'regen', name: 'Hearth Bread', icon: 'bread', max: 5, desc: '+0.3 HP per second', apply: (s, l) => (s.regen += 0.3 * l) },
  { id: 'armor', name: 'Kite Shield', icon: 'kite_shield', max: 5, desc: '+1 armor', apply: (s, l) => (s.armor += l) },
  { id: 'velocity', name: 'Duelist Rapier', icon: 'rapier', max: 5, desc: '+12% projectile speed, +10% duration', apply: (s, l) => ((s.projSpeed += 0.12 * l), (s.duration += 0.1 * l)) },
];

/** every hero can carry all 8 spells it knows; passives stay at 6 */
export const MAX_SPELLS = 8;
export const MAX_PASSIVES = 6;

/** The player's spells and relics: offers, upgrades and stat recalculation. */
export class Arsenal {
  weapons: Weapon[] = [];
  passives = new Map<string, number>();
  gold = 0;

  constructor(private g: GameScene) {}

  addWeapon(id: string) {
    const src = WEAPONS.findIndex((w) => w.id === id);
    const def = WEAPONS[src];
    // sprites a spell makes up front take the equipped spell effect too
    const w = this.g.fx.themed(() => def.make(this.g, def, src));
    this.weapons.push(w);
    return w;
  }

  recalc() {
    const s: Stats = { ...BASE_STATS };
    const b = this.g.player.char.bonus;
    s.maxHp += b.maxHp ?? 0;
    s.might += b.might ?? 0;
    s.area += b.area ?? 0;
    s.speed *= 1 + (b.speed ?? 0);
    s.magnet *= 1 + (b.magnet ?? 0);
    s.cooldown *= 1 - (b.cooldown ?? 0);
    s.armor += b.armor ?? 0;
    s.duration += b.duration ?? 0;
    applyMeta(s, this.g.player.char.id);
    for (const [id, lv] of this.passives) PASSIVES.find((p) => p.id === id)!.apply(s, lv);
    // the cheat menu (?debug)
    const c = useCheats.getState();
    if (c.oneHit) s.might *= 1000;
    if (c.rapid) s.cooldown *= 0.25;
    if (c.magnet) s.magnet *= 12;
    this.g.player.applyStats(s);
  }

  /** n distinct random offers (owned things that can still grow, new things while slots are free) */
  offers(n = 3): Offer[] {
    const pool: { o: Offer; w: number }[] = [];
    // an Omen armed for a Deep expedition bends the cards toward its kind of magic
    const omenId = this.g.deep?.run.omen;
    const omen = omenId ? omenDef(omenId) : null;
    const om = (id: string) => (omen?.boost.includes(id) ? 3 : 1);
    for (const w of this.weapons)
      if (w.level < w.def.max)
        pool.push({ o: { kind: 'weapon', id: w.def.id, name: w.def.name, icon: w.def.icon, level: w.level + 1, isNew: false, desc: w.def.desc[w.level], prestige: w.prestige }, w: 1.4 * om(w.def.id) });
      else {
        // maxed: offer to start it over for a permanent damage bonus
        const p = w.prestige + 1;
        const total = Math.pow(PRESTIGE_MUL, p);
        pool.push({
          o: {
            kind: 'prestige',
            id: w.def.id,
            name: w.def.name,
            icon: w.def.icon,
            level: 1,
            isNew: false,
            desc: `Back to level 1 – ×${PRESTIGE_MUL} damage for good (×${+total.toFixed(2)} in total)`,
            prestige: p,
          },
          w: 1.2 * om(w.def.id),
        });
      }
    if (this.weapons.length < MAX_SPELLS)
      for (const d of WEAPONS)
        if (this.g.player.char.spells.includes(d.id) && !this.weapons.some((w) => w.def === d) && !omen?.ban.includes(d.id))
          pool.push({ o: { kind: 'weapon', id: d.id, name: d.name, icon: d.icon, level: 1, isNew: true, desc: d.desc[0] }, w: om(d.id) });
    for (const p of PASSIVES) {
      const lv = this.passives.get(p.id);
      const rw = omen?.relics ?? 1;
      if (lv !== undefined && lv < p.max) pool.push({ o: { kind: 'passive', id: p.id, name: p.name, icon: p.icon, level: lv + 1, isNew: false, desc: p.desc }, w: rw });
      else if (lv === undefined && this.passives.size < MAX_PASSIVES) pool.push({ o: { kind: 'passive', id: p.id, name: p.name, icon: p.icon, level: 1, isNew: true, desc: p.desc }, w: 0.7 * rw });
    }
    const out: Offer[] = [];
    while (out.length < n && pool.length) {
      const total = pool.reduce((a, b) => a + b.w, 0);
      let r = Math.random() * total;
      let k = 0;
      for (; k < pool.length - 1; k++) {
        r -= pool[k].w;
        if (r <= 0) break;
      }
      out.push(pool[k].o);
      pool.splice(k, 1);
    }
    if (!out.length) {
      out.push({ kind: 'heal', id: 'heal', name: 'Bonfire Rest', icon: 'flask', level: 0, isNew: false, desc: 'Restore 40 HP' });
      out.push({ kind: 'gold', id: 'gold', name: 'Ash Gold', icon: 'titanite', level: 0, isNew: false, desc: '+50 gold' });
    }
    return out;
  }

  take(o: Offer) {
    if (o.kind === 'weapon') {
      const w = this.weapons.find((x) => x.def.id === o.id);
      if (w) w.levelUp();
      else this.addWeapon(o.id);
    } else if (o.kind === 'prestige') {
      this.weapons.find((x) => x.def.id === o.id)?.doPrestige();
    } else if (o.kind === 'passive') {
      this.passives.set(o.id, (this.passives.get(o.id) ?? 0) + 1);
      this.recalc();
    } else if (o.kind === 'heal') this.g.player.heal(40, true);
    else this.gold += 50;
  }

  /** a free random upgrade (treasure chests) – an existing thing if possible */
  randomUpgrade(): Offer | null {
    // never a prestige: resetting a spell is the player's call
    const owned = this.offers(8).filter((o) => !o.isNew && o.kind !== 'heal' && o.kind !== 'gold' && o.kind !== 'prestige');
    return owned[0] ?? this.offers(8).find((o) => o.kind !== 'prestige') ?? null;
  }

  slots(): { weapons: Slot[]; passives: Slot[] } {
    return {
      weapons: this.weapons.map((w) => ({ id: w.def.id, name: w.def.name, icon: w.def.icon, level: w.level, max: w.def.max, prestige: w.prestige })),
      passives: [...this.passives].map(([id, lv]) => {
        const p = PASSIVES.find((x) => x.id === id)!;
        return { id, name: p.name, icon: p.icon, level: lv, max: p.max };
      }),
    };
  }

  update(dt: number) {
    this.g.fx.themed(() => {
      for (const w of this.weapons) w.update(dt);
    });
  }

  destroy() {
    for (const w of this.weapons) w.destroy();
    this.weapons = [];
  }
}
