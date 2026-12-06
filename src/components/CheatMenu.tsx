import { useEffect, useState } from 'react';
import { bus } from '../game/bus';
import { DEBUG, cheating, useCheats, type CheatAction, type CheatFlags } from '../game/cheats';
import { BOSSES } from '../game/data/bosses';
import { useDeep } from '../game/deep/deepMeta';
import { useMeta } from '../game/meta';
import { useCos } from '../game/cosmetics';
import { SEASONS } from '../game/seasons';
import { sfx } from '../game/systems/Sfx';
import { useGame } from '../stores/game';
import { CLIP_SECONDS, toggle as recToggle, useRec } from '../game/recorder';

const TOGGLES: { id: keyof CheatFlags; label: string; hint: string }[] = [
  { id: 'god', label: 'God mode', hint: 'Take no damage' },
  { id: 'noGrasp', label: 'No tentacles', hint: 'The Grasping Dead never rise where you stand still' },
  { id: 'noSpawns', label: 'Freeze the night', hint: 'No new enemies, events or bosses; the clock stops' },
  { id: 'oneHit', label: 'One-hit kills', hint: '×1000 damage' },
  { id: 'rapid', label: 'Rapid fire', hint: 'Cooldowns ×0.25' },
  { id: 'magnet', label: 'Mega magnet', hint: 'Pickup range ×12' },
  { id: 'allSkins', label: 'Achievement skins', hint: 'Wear every achievement skin (looks only)' },
];

const RUN: { id: CheatAction; label: string }[] = [
  { id: 'level', label: 'Level +1' },
  { id: 'level10', label: 'Level +10' },
  { id: 'maxSpells', label: 'Max all spells' },
  { id: 'heal', label: 'Full heal' },
  { id: 'killAll', label: 'Kill all' },
  { id: 'killBosses', label: 'Kill bosses' },
  { id: 'skip', label: 'Skip 1 min' },
  { id: 'runGold', label: '+1,000 gold' },
  { id: 'chest', label: 'Open a chest' },
  { id: 'shard', label: 'Ember Shard' },
];

const EVENTS = ['portal', 'rift', 'shrine', 'bloodmoon', 'gilded'];
const SPEEDS = [0.5, 1, 2, 4];

/**
 * The cheat menu, only with ?debug in the URL. ` (backquote) opens and closes it. Toggles are
 * saved; a run that uses any cheat gets no achievements and no Top 10. F2 (or the ● button) records a
 * clip, see recorder.ts.
 */
export function CheatMenu() {
  if (!DEBUG) return null;
  return <Menu />;
}

function Menu() {
  const [open, setOpen] = useState(false);
  const [boss, setBoss] = useState(BOSSES[0].id);
  const flags = useCheats();
  const screen = useGame((s) => s.screen);
  const inRun = screen !== 'title' && screen !== 'over';
  const on = cheating();

  const rec = useRec();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Backquote') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === 'F2' && !e.repeat) {
        e.preventDefault();
        recToggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const act = (id: CheatAction, arg?: string) => {
    sfx.menu(true);
    bus.emit('cheat', id, arg);
  };

  // while recording the debug buttons hide so they stay out of the clip (the countdown is in the tab title)
  if (rec.recording) return null;

  if (!open)
    return (
      <>
        <button className={`cheat-fab ${on ? 'on' : ''}`} onClick={() => setOpen(true)} title="Cheats (`)">
          ☠
        </button>
        <button className="rec-fab" onClick={recToggle} disabled={rec.busy} title={`Record a ${CLIP_SECONDS}s clip (F2; F2 again stops early)`}>
          ●
        </button>
      </>
    );

  return (
    <div className="cheat-menu" role="dialog" aria-label="Cheats">
      <header>
        <b>☠ Cheats</b>
        <span className="cheat-key">`</span>
        <button className="cheat-x" onClick={() => setOpen(false)} aria-label="Close">
          ✕
        </button>
      </header>
      <p className="cheat-warn">{on ? 'Cheats on: this run gets no achievements or Top 10.' : 'Any cheat turns off achievements for the run.'}</p>

      <h4>Toggles</h4>
      <div className="cheat-toggles">
        {TOGGLES.map((t) => (
          <label key={t.id} title={t.hint}>
            <input type="checkbox" checked={!!flags[t.id]} onChange={(e) => flags.set({ [t.id]: e.target.checked })} /> {t.label}
          </label>
        ))}
      </div>
      <div className="cheat-row">
        <span>Speed</span>
        {SPEEDS.map((s) => (
          <button key={s} className={flags.speed === s ? 'on' : ''} onClick={() => flags.set({ speed: s })}>
            ×{s}
          </button>
        ))}
      </div>

      <h4>Run {inRun ? '' : <small>(start a run)</small>}</h4>
      <div className="cheat-grid">
        {RUN.map((r) => (
          <button key={r.id} disabled={!inRun} onClick={() => act(r.id)}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="cheat-row">
        <select value={boss} onChange={(e) => setBoss(e.target.value)} disabled={!inRun}>
          {BOSSES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <button disabled={!inRun} onClick={() => act('boss', boss)}>
          Spawn
        </button>
      </div>
      <div className="cheat-grid">
        {EVENTS.map((e) => (
          <button key={e} disabled={!inRun} onClick={() => act('incursion', e)}>
            {e}
          </button>
        ))}
      </div>
      <button className="cheat-danger" disabled={!inRun} onClick={() => act('die')}>
        Die now
      </button>

      <h4>Account</h4>
      <div className="cheat-grid">
        <button onClick={() => (useMeta.getState().grant(10000), sfx.coin())}>+10,000 gold</button>
        <button onClick={() => (useDeep.getState().grant(1000, 9999), sfx.coin())}>+1,000 Titanite, full Brimstone</button>
        <button onClick={() => (useCos.getState().cheatEmbers(5000), sfx.coin())}>+5,000 Embers</button>
        <button onClick={() => (useMeta.getState().unlockHeroes(), sfx.chest())}>All heroes</button>
        <button onClick={() => (useCos.getState().cheatOwnAll(), sfx.chest())}>All cosmetics</button>
      </div>
      <div className="cheat-row" title="Which holiday the Store sells (looks only: not a cheat for the run)">
        <span>Holiday</span>
        {(['auto', 'none'] as const).map((k) => (
          <button key={k} className={flags.season === k ? 'on' : ''} onClick={() => flags.set({ season: k })}>
            {k === 'auto' ? 'Calendar' : 'None'}
          </button>
        ))}
        {SEASONS.map((x) => (
          <button key={x.id} className={flags.season === x.id ? 'on' : ''} onClick={() => flags.set({ season: x.id })} title={x.name}>
            {x.icon}
          </button>
        ))}
      </div>
      <button className="cheat-reset" onClick={() => flags.reset()}>
        Turn every cheat off
      </button>
    </div>
  );
}
