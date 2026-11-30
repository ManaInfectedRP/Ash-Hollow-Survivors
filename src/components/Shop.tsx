import { useState } from 'react';
import { CHAR_PRICES, SHOP, STARTERS, costOf, useMeta } from '../game/meta';
import { CHARACTERS } from '../game/data/characters';
import { WEAPONS } from '../game/weapons/weapons';
import { Portrait } from './Title';
import { sfx } from '../game/systems/Sfx';
import { Icon, Pips, fmtNum } from './common';

/** The bonfire shop: permanent ranks bought with banked gold. */
export function Shop({ onClose }: { onClose: () => void }) {
  const gold = useMeta((s) => s.gold);
  const ranks = useMeta((s) => s.ranks);
  const buy = useMeta((s) => s.buy);
  const refund = useMeta((s) => s.refund);
  const chars = useMeta((s) => s.chars);
  const buyChar = useMeta((s) => s.buyChar);
  const [confirm, setConfirm] = useState(false);
  const spent = Object.values(ranks).some((r) => r > 0);

  return (
    <div className="modal shop">
      <h2>The Bonfire</h2>
      <p className="sub">Gold carried out of the night buys strength for every run after.</p>
      <div className="bank">
        <span className="coin" /> {fmtNum(gold)}
      </div>
      <h3 className="shop-head">Heroes</h3>
      <div className="shop-chars">
        {CHARACTERS.filter((c) => !STARTERS.includes(c.id)).map((c) => {
          const owned = chars.includes(c.id);
          const price = CHAR_PRICES[c.id] ?? 0;
          const can = !owned && gold >= price;
          const spell = WEAPONS.find((w) => w.id === c.start)!;
          return (
            <button key={c.id} className={`shop-char ${owned ? 'owned' : ''} ${can ? 'can' : ''}`} disabled={!can} onClick={() => buyChar(c.id) && sfx.chest()}>
              <Portrait sheet={c.sheet} scale={2} />
              <div className="card-name">{c.name}</div>
              <div className="card-desc">
                {spell.name} · {c.bonusText}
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
                  'owned'
                ) : (
                  <>
                    <span className="coin" /> {fmtNum(price)}
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
      <h3 className="shop-head">Blessings</h3>
      <div className="shop-grid">
        {SHOP.map((d) => {
          const r = ranks[d.id] ?? 0;
          const maxed = r >= d.max;
          const cost = costOf(d, r);
          const can = !maxed && gold >= cost;
          return (
            <button
              key={d.id}
              className={`shop-item ${maxed ? 'maxed' : ''} ${can ? 'can' : ''}`}
              disabled={!can}
              onClick={() => {
                if (buy(d.id)) sfx.pickup();
              }}
            >
              <div className="card-icon">
                <Icon id={d.icon} size={32} />
              </div>
              <div className="card-body">
                <div className="card-name">{d.name}</div>
                <div className="card-desc">{d.desc}</div>
                <Pips level={r} max={d.max} />
              </div>
              <div className="price">
                {maxed ? (
                  'max'
                ) : (
                  <>
                    <span className="coin" /> {fmtNum(cost)}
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
        {spent &&
          (confirm ? (
            <button
              className="btn danger"
              onClick={() => {
                refund();
                setConfirm(false);
                sfx.menu(false);
              }}
            >
              Refund everything?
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
