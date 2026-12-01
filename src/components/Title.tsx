import { useState } from 'react';
import { bus } from '../game/bus';
import { CHARACTERS } from '../game/data/characters';
import { WEAPONS } from '../game/weapons/weapons';
import { sfx } from '../game/systems/Sfx';
import { useGame } from '../stores/game';
import { Icon, fmtNum } from './common';
import { Shop } from './Shop';
import { CHAR_PRICES, useMeta } from '../game/meta';

const LAST_KEY = 'ash-survivors-char';
const PER_PAGE = 4;
const HORDE_KEY = 'ash-survivors-horde';
const HORDES = [
  { mul: 1, label: 'Horde', peak: '5k' },
  { mul: 2, label: 'Legion', peak: '10k' },
  { mul: 3, label: 'Apocalypse', peak: '15k+' },
];

/** the idle frame of a player sheet (48×32 frames, 384×192 sheet) at 3× */
export function Portrait({ sheet, scale = 3 }: { sheet: string; scale?: number }) {
  return (
    <div
      className="portrait"
      style={{
        width: 48 * scale,
        height: 32 * scale,
        backgroundImage: `url(assets/sprites/${sheet}.png)`,
        backgroundSize: `${384 * scale}px ${192 * scale}px`,
      }}
    />
  );
}

export function Title() {
  const screen = useGame((s) => s.screen);
  const [sel, setSel] = useState(() => {
    try {
      const last = localStorage.getItem(LAST_KEY);
      return last && useMeta.getState().chars.includes(last) ? last : CHARACTERS[0].id;
    } catch {
      return CHARACTERS[0].id;
    }
  });
  const [muted, setMuted] = useState(sfx.muted);
  const [music, setMusic] = useState(sfx.musicOn);
  const [shop, setShop] = useState(false);
  // open on the page that holds the remembered hero
  const [page, setPage] = useState(() => Math.max(0, Math.floor(CHARACTERS.findIndex((c) => c.id === sel) / PER_PAGE)));
  const pages = Math.ceil(CHARACTERS.length / PER_PAGE);
  const [horde, setHorde] = useState(() => {
    try {
      return Number(localStorage.getItem(HORDE_KEY)) || 2;
    } catch {
      return 2;
    }
  });
  const gold = useMeta((s) => s.gold);
  const owned = useMeta((s) => s.chars);
  const showDmg = useGame((s) => s.showDmg);
  const setShowDmg = useGame((s) => s.setShowDmg);
  const autoPick = useGame((s) => s.autoPick);
  const setAutoPick = useGame((s) => s.setAutoPick);
  if (screen !== 'title') return null;
  if (shop) return <Shop onClose={() => (sfx.menu(false), setShop(false))} />;
  const char = CHARACTERS.find((c) => c.id === sel) ?? CHARACTERS[0];
  const locked = !owned.includes(char.id);
  const price = CHAR_PRICES[char.id] ?? 0;
  const start = (mode: 'normal' | 'bloodbath') => {
    if (locked) return;
    try {
      localStorage.setItem(LAST_KEY, char.id);
    } catch {
      /* private mode */
    }
    sfx.resume();
    sfx.menu(true);
    try {
      localStorage.setItem(HORDE_KEY, String(horde));
    } catch {
      /* private mode */
    }
    bus.emit('start', char.id, mode, horde);
  };
  const startWeapon = WEAPONS.find((w) => w.id === char.start)!;

  return (
    <div className="title-screen">
      <div className="title-card">
        <h1>
          <span className="t-small">Ash &amp; Hollow</span>
          Survivors
        </h1>
        <p className="tagline">The bonfires are out. The dead number in thousands. Last until the Ashen King falls.</p>

        <div className="roster-row">
          <button className="page-arrow" disabled={page === 0} onClick={() => (setPage(page - 1), sfx.menu(false))} aria-label="Previous heroes">
            ‹
          </button>
          <div className="roster">
          {CHARACTERS.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE).map((c) => (
            <button
              key={c.id}
              className={`char ${c.id === sel ? 'sel' : ''} ${owned.includes(c.id) ? '' : 'locked'}`}
              onClick={() => setSel(c.id)}
              onDoubleClick={() => start('normal')}
            >
              <Portrait sheet={c.sheet} scale={2} />
              <span className="cname">{c.name}</span>
              {/* always rendered (hidden when owned) so every card is the same height */}
              <span className={`lock ${owned.includes(c.id) ? 'owned' : ''}`}>
                <span className="coin" /> {fmtNum(CHAR_PRICES[c.id] ?? 0)}
              </span>
            </button>
          ))}
          </div>
          <button className="page-arrow" disabled={page >= pages - 1} onClick={() => (setPage(page + 1), sfx.menu(true))} aria-label="More heroes">
            ›
          </button>
        </div>
        <div className="page-dots">
          {Array.from({ length: pages }, (_, i) => (
            <i key={i} className={i === page ? 'on' : ''} onClick={() => setPage(i)} />
          ))}
        </div>

        <div className="char-info">
          <Portrait sheet={char.sheet} scale={3} />
          <div>
            <h2>{char.name}</h2>
            <p>{char.blurb}</p>
            <div className="spellbook" aria-label="Spells this hero can learn">
              {char.spells.map((id) => {
                const w = WEAPONS.find((x) => x.id === id)!;
                return (
                  <span key={id} className={id === char.start ? 'first' : ''} title={`${w.name} – ${w.desc[0]}`}>
                    <Icon id={w.icon} size={20} />
                  </span>
                );
              })}
            </div>
            <p className="starts">
              <Icon id={startWeapon.icon} size={24} /> Starts with <b>{startWeapon.name}</b> · {char.bonusText}
            </p>
          </div>
        </div>

        <div className="actions">
          {locked ? (
            <button className="btn gold" onClick={() => (sfx.resume(), sfx.menu(true), setShop(true))} title="Heroes are bought in the Shop">
              🔒 Locked · <span className="coin" /> {fmtNum(price)} in the Shop
            </button>
          ) : (
            <button className="btn primary" onClick={() => start('normal')}>
              Begin the Night
            </button>
          )}
          <button className="btn danger" disabled={locked} onClick={() => start('bloodbath')} title="Start at minute 6 with five spells: 5000 enemies at once (half gold)">
            Bloodbath · {horde * 5}k
          </button>
          <button className="btn gold" onClick={() => (sfx.resume(), sfx.menu(true), setShop(true))}>
            Shop · <span className="coin" /> {fmtNum(gold)}
          </button>
        </div>

        <div className="horde-pick">
          {HORDES.map((h) => (
            <button key={h.mul} className={`hp ${h.mul === horde ? 'sel' : ''}`} onClick={() => setHorde(h.mul)} title={`About ${h.peak} enemies at once from minute 6`}>
              <b>{h.label}</b>
              <span>{h.peak} dead at once</span>
            </button>
          ))}
        </div>

        <div className="toggles">
          <label>
            <input type="checkbox" checked={!muted} onChange={(e) => (sfx.setMuted(!e.target.checked), setMuted(!e.target.checked))} /> Sound
          </label>
          <label>
            <input type="checkbox" checked={music} onChange={(e) => (sfx.setMusicOn(e.target.checked), setMusic(e.target.checked))} /> Music
          </label>
          <label>
            <input type="checkbox" checked={showDmg} onChange={(e) => setShowDmg(e.target.checked)} /> Damage numbers
          </label>
          <label>
            <input type="checkbox" checked={autoPick} onChange={(e) => setAutoPick(e.target.checked)} /> Auto-pick upgrades
          </label>
        </div>
        <p className="hint">Move with WASD / arrows or drag on touch · spells cast themselves · Esc pauses · F shows the flow field</p>
      </div>
    </div>
  );
}
