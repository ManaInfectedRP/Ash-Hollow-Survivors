import { useState } from 'react';
import { CHARACTERS } from '../game/data/characters';
import { COSMETICS, IAP_MODE, KINDS, PACKS, PER_HERO, cosById, isOwned, onSale, outfitSheet, outfitsFor, seasonNow, useCos, weaponSheet, type CosKind, type CosmeticDef } from '../game/cosmetics';
import { useCheats } from '../game/cheats';
import { calendarSeason, daysLeft, nextMonthName, seasonById } from '../game/seasons';
import { ACHIEVEMENTS } from '../game/achievements';
import { useMeta } from '../game/meta';
import { sfx } from '../game/systems/Sfx';
import { Portrait } from './Title';
import { Pager, fmtNum, useShort } from './common';

/** the premium currency's mark */
export const Ember = ({ big = false }: { big?: boolean }) => <span className={`ember ${big ? 'big' : ''}`} aria-label="Embers" />;

export function EmberBank() {
  const embers = useCos((s) => s.embers);
  return (
    <div className="bank embers-bank">
      <Ember big /> {fmtNum(embers)}
    </div>
  );
}

/** how a cosmetic looks: an outfit on its hero, or a small looping preview of the effect */
export function CosPreview({ def, heroId, scale: scale0 = 2 }: { def: CosmeticDef | null; heroId: string; scale?: number }) {
  // a little smaller on a phone held sideways, so a page of cards fits the height
  const scale = useShort() ? Math.min(scale0, 1.5) : scale0;
  const hero = CHARACTERS.find((c) => c.id === heroId) ?? CHARACTERS[0];
  if (!def || def.kind === 'outfit') return <Portrait sheet={def ? outfitSheet(def, heroId) : hero.sheet} scale={scale} />;
  const [a, b] = def.colors;
  if (def.kind === 'weapon') {
    // the weapon (or the hero's own, for the plain card) over a glow in its colors
    const key = def.wfx ? weaponSheet(def, heroId) : `weapon-${hero.held}`;
    return (
      <span
        className={`cos-fx weapon wfx-${def.wfx ?? 'none'}`}
        style={
          {
            '--a': a,
            '--b': b,
            width: 48 * scale,
            height: 32 * scale,
          } as React.CSSProperties
        }
      >
        <img src={`assets/sprites/wicon-${key}.png`} alt="" draggable={false} />
        {def.wfx && (
          <>
            <i />
            <i />
            <i />
          </>
        )}
      </span>
    );
  }
  return (
    <span
      className={`cos-fx ${def.kind} ${def.id.replace(':', '-')}`}
      style={
        {
          '--a': a,
          '--b': b,
          width: 48 * scale,
          height: 32 * scale,
        } as React.CSSProperties
      }
    >
      <i />
      <i />
      <i />
    </span>
  );
}

const achName = (id?: string) => ACHIEVEMENTS.find((a) => a.id === id)?.name ?? '';

/** a hero to show outfits for: only heroes you own */
function HeroPick({ hero, setHero }: { hero: string; setHero: (h: string) => void }) {
  const owned = useMeta((s) => s.chars);
  return (
    <div className="cos-heroes" role="tablist" aria-label="Hero">
      {CHARACTERS.filter((c) => owned.includes(c.id)).map((c) => (
        <button key={c.id} role="tab" aria-selected={c.id === hero} className={c.id === hero ? 'on' : ''} onClick={() => (setHero(c.id), sfx.menu(true))} title={c.name}>
          <Portrait sheet={c.sheet} scale={1} />
        </button>
      ))}
    </div>
  );
}

function KindTabs({ kind, setKind }: { kind: CosKind; setKind: (k: CosKind) => void }) {
  return (
    <div className="tabs" role="tablist">
      {KINDS.map((k) => (
        <button key={k.id} role="tab" aria-selected={k.id === kind} className={k.id === kind ? 'on' : ''} onClick={() => (setKind(k.id), sfx.menu(true))}>
          {k.name}
        </button>
      ))}
    </div>
  );
}

const firstOwnedHero = () => {
  const chars = useMeta.getState().chars;
  const last = (() => {
    try {
      return localStorage.getItem('ash-survivors-char');
    } catch {
      return null;
    }
  })();
  return last && chars.includes(last) ? last : (chars[0] ?? CHARACTERS[0].id);
};

/** the cosmetics for one kind (and hero, for outfits): the holiday's on sale first, past holidays' last */
function itemsFor(kind: CosKind, hero: string) {
  const list = PER_HERO.includes(kind) ? outfitsFor(hero, kind) : COSMETICS.filter((c) => c.kind === kind);
  const rank = (d: CosmeticDef) => (!d.season ? 1 : onSale(d) ? 0 : isOwned(d.id) ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

/** how long a holiday's things are on sale: "27 days left" (or the cheat menu's pick) */
const saleLeft = () => {
  if (seasonNow() !== calendarSeason()) return 'cheat menu';
  const n = daysLeft();
  return n === 1 ? 'last day' : `${n} days left`;
};

/** a holiday cosmetic's tag: on sale now, or when it comes back */
function SeasonTag({ def }: { def: CosmeticDef }) {
  if (!def.season) return null;
  const s = seasonById.get(def.season)!;
  return <span className={`cos-season ${onSale(def) ? 'live' : ''}`}>{onSale(def) ? `${s.icon} ${s.name} · ${saleLeft()}` : `${s.icon} ${s.name} · back in ${nextMonthName(def.season)}`}</span>;
}

/** the holiday that's on, over the Store */
function SeasonBanner() {
  const id = seasonNow();
  if (!id) return null;
  const s = seasonById.get(id)!;
  return (
    <p className={`season-banner season-${id}`}>
      {s.icon} <b>{s.name} is here!</b> <span>Holiday outfits, weapons and effects are on sale this month only ({saleLeft()}).</span>{' '}
      <span className="sb-more">Bought ones are yours for good.</span>
    </p>
  );
}

// ------------------------------------------------------------------ Store: buy

/** the Store's Cosmetics tab: buy outfits and effects with Embers */
export function CosmeticsStore({ onEmbers }: { onEmbers: () => void }) {
  const [kind, setKind] = useState<CosKind>('outfit');
  const [hero, setHero] = useState(firstOwnedHero);
  const embers = useCos((s) => s.embers);
  useCos((s) => s.owned);
  useCos((s) => s.achUnlocked);
  useCheats((s) => s.season);
  const buy = useCos((s) => s.buy);
  const items = itemsFor(kind, hero);
  return (
    <>
      <SeasonBanner />
      <div className="cos-bar">
        <KindTabs kind={kind} setKind={setKind} />
        {PER_HERO.includes(kind) && <HeroPick hero={hero} setHero={setHero} />}
      </div>
      <Pager
        items={items}
        className="cos-grid"
        reset={`${kind}:${hero}`}
        render={(d) => {
          const owned = isOwned(d.id);
          const can = !owned && d.price !== undefined && embers >= d.price;
          return (
            <div key={d.id} className={`cos-card ${owned ? 'owned' : ''} ${d.ach ? 'ach' : ''} ${d.season ? `season season-${d.season}` : ''} ${!owned && !onSale(d) ? 'locked' : ''}`}>
              <CosPreview def={d} heroId={hero} />
              <b className="cos-name">{d.name}</b>
              <SeasonTag def={d} />
              <span className="cos-desc">{d.desc}</span>
              {owned ? (
                <span className="cos-state">✔ Owned · wear it in Skins</span>
              ) : d.ach ? (
                <span className="cos-state locked">🏆 {achName(d.ach)}</span>
              ) : !onSale(d) ? (
                <span className="cos-state locked">🔒 Back in {nextMonthName(d.season!)}</span>
              ) : (
                <button
                  className={`btn small ${can ? 'gold' : ''}`}
                  onClick={() => {
                    if (buy(d.id)) sfx.chest();
                    else onEmbers();
                  }}
                  title={can ? `Buy ${d.name}` : 'Not enough Embers'}
                >
                  <Ember /> {fmtNum(d.price ?? 0)}
                </button>
              )}
            </div>
          );
        }}
      />
    </>
  );
}

/** the Store's Embers tab: Ember packs */
export function EmberPacks() {
  const buyPack = useCos((s) => s.buyPack);
  const [got, setGot] = useState<string | null>(null);
  const test = IAP_MODE === 'test';
  return (
    <>
      <p className="sub">Embers buy outfits and effects. They never buy power: everything in the night is earned in the night. Every achievement pays a few Embers too.</p>
      <div className="pack-grid">
        {PACKS.map((p) => (
          <button
            key={p.id}
            className={`pack-card ${p.tag ? 'tagged' : ''}`}
            disabled={!test}
            onClick={() => {
              if (buyPack(p.id)) {
                sfx.chest();
                setGot(p.id);
              }
            }}
          >
            {p.tag && <span className="pack-tag">{p.tag}</span>}
            <span className="pack-pile" data-size={p.id} aria-hidden>
              <Ember big />
              <Ember big />
              <Ember big />
            </span>
            <b>
              <Ember /> {fmtNum(p.embers)}
            </b>
            <span className="pack-bonus">{p.bonus ? `+${fmtNum(p.bonus)} bonus` : ' '}</span>
            <span className="pack-price">{test ? p.price : '🔒 at release'}</span>
          </button>
        ))}
      </div>
      <p className="iap-note">
        {test
          ? got
            ? `Test purchase: +${fmtNum((PACKS.find((p) => p.id === got)?.embers ?? 0) + (PACKS.find((p) => p.id === got)?.bonus ?? 0))} Embers. No money was charged.`
            : 'Test mode: packs are free and nothing is charged.'
          : 'Ember packs open at release.'}
      </p>
    </>
  );
}

// ------------------------------------------------------------------ Skins: wear

/**
 * The Skins page: put on what you own. Outfits are per hero; the level-up and spell effects go with
 * every hero. Changes show at once, in a run too (from the pause menu).
 */
export function Skins({ onClose, heroId, onStore }: { onClose: () => void; heroId?: string; onStore?: () => void }) {
  const [kind, setKind] = useState<CosKind>('outfit');
  const [hero, setHero] = useState(() => heroId ?? firstOwnedHero());
  const equipped = useCos((s) => s.equipped);
  useCos((s) => s.owned);
  useCos((s) => s.achUnlocked);
  useCheats((s) => s.season);
  const equip = useCos((s) => s.equip);
  const items = itemsFor(kind, hero);
  const current = kind === 'outfit' || kind === 'weapon' ? (equipped[kind][hero] ?? null) : equipped[kind];
  const heroName = CHARACTERS.find((c) => c.id === hero)?.name;
  const blurb = KINDS.find((k) => k.id === kind)!.blurb;
  const ownedCount = COSMETICS.filter((c) => isOwned(c.id)).length;
  const name = (id: string | null) => (id ? cosById.get(id)?.name : null);

  const wear = (id: string | null) => {
    equip(kind, id, hero);
    sfx.menu(true);
  };

  return (
    <div className="modal shop skins">
      <header className="page-head">
        <h2>Skins</h2>
        <KindTabs kind={kind} setKind={setKind} />
        <EmberBank />
      </header>
      <p className="sub page-sub">
        {ownedCount} / {COSMETICS.length} collected · {heroId ? 'changes show the moment you resume' : 'what you wear shows in every run'}
      </p>
      {PER_HERO.includes(kind) && !heroId && <HeroPick hero={hero} setHero={setHero} />}
      <p className="cos-blurb">
        {blurb} <b>Wearing: {name(current) ?? (PER_HERO.includes(kind) ? 'their own' : 'the plain one')}</b>
      </p>
      <Pager
        items={[null, ...items]}
        className="cos-grid"
        reset={`${kind}:${hero}`}
        render={(d) =>
          d === null ? (
            <button key="plain" className={`cos-card owned ${current === null ? 'on' : ''}`} onClick={() => wear(null)}>
              <CosPreview
                def={
                  kind === 'outfit'
                    ? null
                    : {
                        id: `${kind}:plain`,
                        kind,
                        name: '',
                        desc: '',
                        colors: kind === 'levelup' ? ['#a07828', '#ffe080'] : ['#5ab8ff', '#ffc060'],
                      }
                }
                heroId={hero}
              />
              <b className="cos-name">{PER_HERO.includes(kind) ? 'Default' : 'Plain'}</b>
              <span className="cos-desc">{kind === 'outfit' ? `The ${heroName}'s own look.` : kind === 'weapon' ? `The ${heroName}'s own weapon.` : 'As the game made it.'}</span>
              <span className="cos-state">{current === null ? '● Equipped' : 'Equip'}</span>
            </button>
          ) : (
            (() => {
              const owned = isOwned(d.id);
              const on = current === d.id;
              return (
                <button
                  key={d.id}
                  className={`cos-card ${owned ? 'owned' : 'locked'} ${on ? 'on' : ''} ${d.ach ? 'ach' : ''} ${d.season ? `season season-${d.season}` : ''}`}
                  disabled={!owned}
                  onClick={() => owned && wear(d.id)}
                >
                  <CosPreview def={d} heroId={hero} />
                  <b className="cos-name">{d.name}</b>
                  {!owned && <SeasonTag def={d} />}
                  <span className="cos-desc">{d.desc}</span>
                  <span className={`cos-state ${owned ? '' : 'locked'}`}>
                    {on ? (
                      '● Equipped'
                    ) : owned ? (
                      'Equip'
                    ) : d.ach ? (
                      `🏆 ${achName(d.ach)}`
                    ) : !onSale(d) ? (
                      `🔒 Back in ${nextMonthName(d.season!)}`
                    ) : (
                      <>
                        🔒 <Ember /> {fmtNum(d.price ?? 0)} in the Store
                      </>
                    )}
                  </span>
                </button>
              );
            })()
          )
        }
      />
      <div className="actions">
        <button className="btn primary" onClick={onClose}>
          Back
        </button>
        {onStore && (
          <button className="btn gold" onClick={onStore}>
            Store
          </button>
        )}
      </div>
    </div>
  );
}
