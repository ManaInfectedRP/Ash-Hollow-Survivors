import { useEffect, useState } from 'react';
import { bus } from '../game/bus';
import { CHARACTERS } from '../game/data/characters';
import { WEAPONS } from '../game/weapons/weapons';
import { sfx } from '../game/systems/Sfx';
import { useGame, type TitleView } from '../stores/game';
import { Icon, fmtNum } from './common';
import { Shop, type StoreTab } from './Shop';
import { Ember, Skins } from './Cosmetics';
import { sheetFor, useCos } from '../game/cosmetics';
import { Settings } from './Settings';
import { Leaderboard } from './Leaderboard';
import { Achievements } from './Achievements';
import { CHAR_PRICES, treeRanks, useMeta } from '../game/meta';
import { DIFFICULTIES, difficultyOf, type Difficulty } from '../game/difficulty';
import { TOP10_OPEN } from '../game/leaderboard';
import { ACHIEVEMENTS, useAch } from '../game/achievements';
import { DEEP_OPEN, DeepMap } from './Deep';

const LAST_KEY = 'ash-survivors-char';
const PER_PAGE = 4;
const HORDE_KEY = 'ash-survivors-horde';
const DIFF_KEY = 'ash-survivors-difficulty';

export const HORDES = [
  { mul: 1, label: 'Horde', peak: '5k' },
  { mul: 2, label: 'Legion', peak: '10k' },
  { mul: 3, label: 'Apocalypse', peak: '15k+' },
];

const load = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const save = (key: string, v: string) => {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode */
  }
};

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

const STEPS: { id: TitleView; label: string }[] = [
  { id: 'hero', label: 'Hero' },
  { id: 'difficulty', label: 'Difficulty' },
  { id: 'horde', label: 'Horde' },
];

/** where Back / Esc leads from each page */
const BACK: Partial<Record<TitleView, TitleView>> = { deep: 'main', hero: 'main', difficulty: 'hero', horde: 'difficulty', store: 'main', skins: 'main', top10: 'main', achievements: 'main', settings: 'main' };

export function Title() {
  const screen = useGame((s) => s.screen);
  const view = useGame((s) => s.titleView);
  const setView = (v: TitleView) => useGame.getState().set({ titleView: v });
  const [sel, setSel] = useState(() => {
    const last = load(LAST_KEY);
    return last && useMeta.getState().chars.includes(last) ? last : CHARACTERS[0].id;
  });
  // the page to return to when the Store closes (it can be opened from the hero step)
  const [storeBack, setStoreBack] = useState<TitleView>('main');
  // the hero the Store opens on (from the hero step), or the hero list
  const [storeHero, setStoreHero] = useState<string | null>(null);
  const [storeTab, setStoreTab] = useState<StoreTab>('heroes');
  const embers = useCos((s) => s.embers);
  // re-render when an outfit is put on, so the portraits wear it
  useCos((s) => s.equipped);
  useCos((s) => s.achUnlocked);
  // open on the page that holds the remembered hero
  const [page, setPage] = useState(() => Math.max(0, Math.floor(CHARACTERS.findIndex((c) => c.id === sel) / PER_PAGE)));
  const pages = Math.ceil(CHARACTERS.length / PER_PAGE);
  const [horde, setHorde] = useState(() => Number(load(HORDE_KEY)) || 2);
  const [diff, setDiff] = useState<Difficulty>(() => difficultyOf(load(DIFF_KEY) ?? 'normal').id);
  const [exitNote, setExitNote] = useState(false);
  const gold = useMeta((s) => s.gold);
  const owned = useMeta((s) => s.chars);
  const trees = useMeta((s) => s.trees);
  const achDone = useAch((s) => Object.keys(s.unlocked).length);

  const go = (v: TitleView, forward = true) => {
    sfx.resume();
    sfx.menu(forward);
    setExitNote(false);
    setView(v);
  };
  const back = () => {
    const b = view === 'store' ? storeBack : BACK[view];
    if (b) go(b, false);
  };

  useEffect(() => {
    if (screen !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (screen !== 'title') return null;

  if (view === 'store') return <Shop key={storeTab} onClose={back} hero={storeHero} tab={storeTab} />;
  if (view === 'skins') return <Skins onClose={back} onStore={() => (setStoreBack('skins'), setStoreHero(null), setStoreTab('cosmetics'), go('store'))} />;
  if (view === 'settings') return <Settings onClose={back} />;
  if (view === 'achievements') return <Achievements onClose={back} />;
  if (view === 'top10' && TOP10_OPEN) return <Leaderboard onClose={back} />;

  const char = CHARACTERS.find((c) => c.id === sel) ?? CHARACTERS[0];
  const locked = !owned.includes(char.id);
  const price = CHAR_PRICES[char.id] ?? 0;
  const startWeapon = WEAPONS.find((w) => w.id === char.start)!;
  const d = difficultyOf(diff);

  const start = () => {
    if (locked) return;
    save(LAST_KEY, char.id);
    save(HORDE_KEY, String(horde));
    save(DIFF_KEY, diff);
    sfx.resume();
    sfx.menu(true);
    // coming back from the run lands on the main menu
    setView('main');
    bus.emit('start', char.id, diff === 'bloodbath' ? 'bloodbath' : 'normal', horde, diff);
  };

  const exit = () => {
    sfx.menu(false);
    window.close();
    // browsers only let a page close a window that a script opened; if we're still here, say so
    window.setTimeout(() => setExitNote(true), 250);
  };

  if (view === 'deep')
    return (
      <DeepMap
        charId={char.id}
        diff={diff === 'bloodbath' ? 'normal' : diff}
        onBack={back}
        onStore={() => (setStoreBack('deep'), setStoreHero(null), setStoreTab('deep'), go('store'))}
      />
    );

  if (view === 'main') {
    return (
      <div className="title-screen">
        <div className="title-card main">
          <h1 className="logo-title">
            <img className="logo" src="assets/ui/logo.webp" alt="Ash & Hollow" width={1400} height={154} draggable={false} />
            <span className="logo-sub">Survivors</span>
          </h1>
          <p className="tagline">The bonfires are out. The dead number in thousands. Last until the Ashen King falls.</p>
          <nav className="main-menu">
            <button className="btn primary menu-btn" autoFocus onClick={() => go('hero')}>
              Play
            </button>
            {DEEP_OPEN && (
              <button className="btn menu-btn deep-btn" onClick={() => go('deep')} title="Follow the Ember Cart down into the mine">
                The Ashen Deep
              </button>
            )}
            <button className="btn gold menu-btn" onClick={() => (setStoreBack('main'), setStoreHero(null), setStoreTab('heroes'), go('store'))}>
              Store <span className="menu-aside"><span className="coin" /> {fmtNum(gold)}</span>
            </button>
            <button className="btn menu-btn skins-btn" onClick={() => go('skins')}>
              Skins <span className="menu-aside"><Ember /> {fmtNum(embers)}</span>
            </button>
            <button className="btn menu-btn" disabled={!TOP10_OPEN} onClick={() => go('top10')} title={TOP10_OPEN ? '' : 'The Top 10 opens at release'}>
              {TOP10_OPEN ? 'Top 10' : <>🔒 Top 10 <span className="menu-aside">at release</span></>}
            </button>
            <button className="btn menu-btn" onClick={() => go('achievements')}>
              Achievements <span className="menu-aside">{achDone} / {ACHIEVEMENTS.length}</span>
            </button>
            <button className="btn menu-btn" onClick={() => go('settings')}>
              Settings
            </button>
            <button className="btn menu-btn" onClick={exit}>
              Exit
            </button>
          </nav>
          {exitNote && <p className="exit-note">The browser won't let the game close this tab. Close it yourself to leave.</p>}
          <p className="hint">Move with WASD / arrows, a click, or drag on touch · spells cast themselves · Esc pauses</p>
        </div>
      </div>
    );
  }

  const stepIdx = STEPS.findIndex((s) => s.id === view);
  const crumbs = (
    <ol className="steps">
      {STEPS.map((s, i) => (
        <li key={s.id} className={i === stepIdx ? 'on' : i < stepIdx ? 'done' : ''}>
          <button disabled={i > stepIdx || (i > 0 && locked)} onClick={() => go(s.id, false)}>
            <b>{i + 1}</b> {s.label}
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="title-screen">
      <div className="title-card">
        <h2 className="step-title">{view === 'hero' ? 'Choose your hero' : view === 'difficulty' ? 'Choose the difficulty' : 'How many dead?'}</h2>
        {crumbs}

        {view === 'hero' && (
          <>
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
                    onDoubleClick={() => owned.includes(c.id) && go('difficulty')}
                  >
                    <Portrait sheet={sheetFor(c.id)} scale={2} />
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
              <Portrait sheet={sheetFor(char.id)} scale={3} />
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
                {!locked && (
                  <p className="starts blessings">
                    {treeRanks(trees[char.id]) ? `${treeRanks(trees[char.id])} blessings – lost if ${char.name} dies` : 'No blessings yet – buy them in the skill tree'}
                  </p>
                )}
              </div>
            </div>
            <div className="actions">
              <button className="btn" onClick={back}>
                Back
              </button>
              {locked ? (
                <button className="btn gold" onClick={() => (setStoreBack('hero'), setStoreHero(char.id), setStoreTab('heroes'), go('store'))} title="Heroes are unlocked in the Store">
                  🔒 Locked · <span className="coin" /> {fmtNum(price)} in the Store
                </button>
              ) : (
                <>
                  <button className="btn gold" onClick={() => (setStoreBack('hero'), setStoreHero(char.id), setStoreTab('heroes'), go('store'))} title={`Open ${char.name}'s skill tree`}>
                    Skill tree
                  </button>
                  <button className="btn primary" onClick={() => go('difficulty')}>
                    Next
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {view === 'difficulty' && (
          <>
            <div className="pick-grid four">
              {DIFFICULTIES.map((x) => (
                <button key={x.id} className={`pick-card diff-${x.id} ${x.id === diff ? 'sel' : ''}`} onClick={() => setDiff(x.id)} onDoubleClick={() => go('horde')}>
                  <b>{x.name}</b>
                  <span className="pick-desc">{x.desc}</span>
                  <span className="pick-stats">
                    <span>Enemy health ×{x.hp}</span>
                    <span>Damage taken ×{x.dmg}</span>
                    <span>Gold ×{x.gold}</span>
                    <span className="score-mul">Score ×{x.score}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="actions">
              <button className="btn" onClick={back}>
                Back
              </button>
              <button className="btn primary" onClick={() => go('horde')}>
                Next
              </button>
            </div>
          </>
        )}

        {view === 'horde' && (
          <>
            <div className="pick-grid">
              {HORDES.map((h) => (
                <button key={h.mul} className={`pick-card horde ${h.mul === horde ? 'sel' : ''}`} onClick={() => setHorde(h.mul)} onDoubleClick={start}>
                  <b>{h.label}</b>
                  <span className="pick-big">{h.peak}</span>
                  <span className="pick-desc">{diff === 'bloodbath' ? 'dead at once from the very start' : 'dead at once from minute 6'}</span>
                </button>
              ))}
            </div>
            <div className="run-summary">
              <Portrait sheet={sheetFor(char.id)} scale={1} /> {char.name} · {d.name} · {HORDES.find((h) => h.mul === horde)?.label}
            </div>
            <div className="actions">
              <button className="btn" onClick={back}>
                Back
              </button>
              {DEEP_OPEN && (
                <button className="btn deep-btn" onClick={() => (save(LAST_KEY, char.id), save(DIFF_KEY, diff), go('deep'))} title="Take this hero down into the Ashen Deep">
                  The Ashen Deep
                </button>
              )}
              <button className={`btn ${diff === 'bloodbath' ? 'danger' : 'primary'}`} onClick={start}>
                {diff === 'bloodbath' ? 'Begin the Bloodbath' : 'Begin the Night'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
