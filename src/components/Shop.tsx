import { useState } from 'react';
import { CHAR_PRICES, treeRanks, treeValue, useMeta } from '../game/meta';
import { SkillTree } from './SkillTree';
import { CHARACTERS } from '../game/data/characters';
import { WEAPONS } from '../game/weapons/weapons';
import { Portrait } from './Title';
import { sfx } from '../game/systems/Sfx';
import { Icon, fmtNum } from './common';
import { CosmeticsStore, EmberBank, EmberPacks } from './Cosmetics';
import { DEEP_OPEN, DeepUpgrades } from './Deep';
import { useDeep } from '../game/deep/deepMeta';

export type StoreTab = 'heroes' | 'cosmetics' | 'embers' | 'deep';
const TABS: { id: StoreTab; name: string }[] = [
  { id: 'heroes', name: 'Heroes' },
  ...(DEEP_OPEN ? [{ id: 'deep' as const, name: 'The Deep' }] : []),
  { id: 'cosmetics', name: 'Cosmetics' },
  { id: 'embers', name: 'Embers' },
];

function TitaniteBank() {
  const ti = useDeep((s) => s.titanite);
  return (
    <div className="bank">
      <Icon id="titanite" size={14} /> {fmtNum(ti)} Titanite
    </div>
  );
}

/**
 * The Store: unlock heroes with banked gold, then open a hero to buy blessings in their own skill
 * tree. A hero's tree burns away when they die on a run.
 */
export function Shop({ onClose, hero = null, tab: tab0 = 'heroes' }: { onClose: () => void; hero?: string | null; tab?: StoreTab }) {
  const [tab, setTab] = useState<StoreTab>(tab0);
  const gold = useMeta((s) => s.gold);
  const chars = useMeta((s) => s.chars);
  const trees = useMeta((s) => s.trees);
  const buyChar = useMeta((s) => s.buyChar);
  const [open, setOpen] = useState<string | null>(() => (hero && useMeta.getState().chars.includes(hero) ? hero : null));

  const bank = (
    <div className="bank">
      <span className="coin" /> {fmtNum(gold)}
    </div>
  );

  if (open) return <HeroTree charId={open} bank={bank} onBack={() => (setOpen(null), sfx.menu(false))} />;

  const tabs = (
    <div className="tabs store-tabs" role="tablist">
      {TABS.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === tab} className={t.id === tab ? 'on' : ''} onClick={() => (setTab(t.id), sfx.menu(true))}>
          {t.name}
        </button>
      ))}
    </div>
  );
  const head = (title: string, bankEl: React.ReactNode, sub?: string) => (
    <>
      <header className="page-head">
        <h2>{title}</h2>
        {tabs}
        {bankEl}
      </header>
      {sub && <p className="sub page-sub">{sub}</p>}
    </>
  );

  const back = (
    <div className="actions">
      <button className="btn primary" onClick={onClose}>
        Back
      </button>
    </div>
  );

  if (tab === 'deep')
    return (
      <div className="modal shop">
        {head('The Deep', <TitaniteBank />, 'Titanite from the Ashen Deep buys a brighter lantern, longer torches and bigger blasts. These are never lost.')}
        <DeepUpgrades />
        {back}
      </div>
    );

  if (tab !== 'heroes')
    return (
      <div className="modal shop">
        {head(tab === 'embers' ? 'Embers' : 'Cosmetics', <EmberBank />)}
        {tab === 'cosmetics' ? <CosmeticsStore onEmbers={() => (setTab('embers'), sfx.menu(true))} /> : <EmberPacks />}
        {back}
      </div>
    );

  return (
    <div className="modal shop">
      {head('The Bonfire', bank, "Unlock a hero, then open them to buy blessings in their own tree. Die, and that hero's tree burns.")}
      <div className="shop-chars">
        {CHARACTERS.map((c) => {
          const owned = chars.includes(c.id);
          const price = CHAR_PRICES[c.id] ?? 0;
          const can = !owned && gold >= price;
          const spell = WEAPONS.find((w) => w.id === c.start)!;
          const ranks = treeRanks(trees[c.id]);
          return (
            <button
              key={c.id}
              className={`shop-char ${owned ? 'owned' : ''} ${can ? 'can' : ''} ${c.id === hero ? 'hl' : ''}`}
              disabled={!owned && !can}
              title={owned ? `Open ${c.name}'s skill tree` : `Unlock ${c.name}`}
              onClick={() => {
                if (owned) {
                  setOpen(c.id);
                  sfx.menu(true);
                } else if (buyChar(c.id)) sfx.chest();
              }}
            >
              <Portrait sheet={c.sheet} scale={2} />
              <div className="card-name">{c.name}</div>
              <div className="card-spell" title={spell.name}>
                {spell.name}
              </div>
              <div className="card-bonus" title={c.bonusText}>
                {c.bonusText}
              </div>
              <div className="spellbook small">
                {c.spells.map((id) => {
                  const w = WEAPONS.find((x) => x.id === id)!;
                  return (
                    <span key={id} title={w.name}>
                      <Icon id={w.icon} size={12} />
                    </span>
                  );
                })}
              </div>
              <div className="price">
                {owned ? (
                  <span className="ranks">{ranks ? `${ranks} blessing${ranks === 1 ? '' : 's'}` : 'No blessings'}</span>
                ) : (
                  <>
                    🔒 <span className="coin" /> {fmtNum(price)}
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
      <div className="actions">
        <button className="btn primary" onClick={onClose}>
          Back
        </button>
      </div>
    </div>
  );
}

/** one hero's skill tree */
function HeroTree({ charId, bank, onBack }: { charId: string; bank: React.ReactNode; onBack: () => void }) {
  const c = CHARACTERS.find((x) => x.id === charId)!;
  const ranks = useMeta((s) => s.trees[charId]);
  const refund = useMeta((s) => s.refund);
  const [confirm, setConfirm] = useState(false);
  const spent = treeRanks(ranks) > 0;
  return (
    <div className="modal shop hero-tree">
      <div className="hero-head">
        <Portrait sheet={c.sheet} scale={2} />
        <div>
          <h2>{c.name}</h2>
          <p className="sub page-sub">Blessings for {c.name} alone. They burn away if {c.name} dies – slay the Ashen King to keep them.</p>
        </div>
      </div>
      {bank}
      <SkillTree key={charId} charId={charId} />
      <div className="actions">
        <button className="btn primary" onClick={onBack}>
          All heroes
        </button>
        {spent &&
          (confirm ? (
            <button
              className="btn danger"
              onClick={() => {
                refund(charId);
                setConfirm(false);
                sfx.menu(false);
              }}
            >
              Refund {fmtNum(treeValue(ranks ?? {}))} gold?
            </button>
          ) : (
            <button className="btn" onClick={() => setConfirm(true)}>
              Refund
            </button>
          ))}
      </div>
    </div>
  );
}
