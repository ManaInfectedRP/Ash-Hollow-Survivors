import { useEffect, useState } from 'react';
import { CHARACTERS } from '../game/data/characters';
import { WEAPONS } from '../game/weapons/weapons';
import { difficultyOf } from '../game/difficulty';
import { flushQueue, localTop, online, queued, worldTop, type ScoreRow } from '../game/leaderboard';
import { sfx } from '../game/systems/Sfx';
import { Portrait } from './Title';
import { Icon, fmtNum, fmtTime } from './common';

type Tab = 'world' | 'local';

/** the hero column: portrait + name (unknown ids from the server just show as text) */
function Hero({ id }: { id: string }) {
  const c = CHARACTERS.find((x) => x.id === id);
  if (!c) return <span>{id}</span>;
  return (
    <span className="lb-hero">
      <Portrait sheet={c.sheet} scale={1} />
      {c.name}
    </span>
  );
}

function Skill({ id }: { id: string | null }) {
  const w = id ? WEAPONS.find((x) => x.id === id) : null;
  if (!w) return <span className="lb-none">–</span>;
  return (
    <span className="lb-skill">
      <Icon id={w.icon} size={18} />
      {w.name}
    </span>
  );
}

export function ScoreTable({ rows, highlight }: { rows: ScoreRow[]; highlight?: (r: ScoreRow) => boolean }) {
  if (!rows.length) return <p className="lb-empty">No scores yet. Fall in the night and leave your name.</p>;
  return (
    <div className="lb-wrap">
      <table className="lb">
        <thead>
          <tr>
            <th>#</th>
            <th>Name</th>
            <th>Hero</th>
            <th className="n">Slain</th>
            <th>Best skill</th>
            <th className="lb-opt">Mode</th>
            <th className="n">Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`${i < 3 ? `top${i + 1}` : ''} ${highlight?.(r) ? 'me' : ''}`}>
              <td className="rank">{i + 1}</td>
              <td className="lb-name">{r.name}</td>
              <td>
                <Hero id={r.hero} />
              </td>
              <td className="n">{fmtNum(r.kills)}</td>
              <td>
                <Skill id={r.best_skill} />
              </td>
              <td className="lb-opt lb-mode">
                <span className={`chip diff-${r.difficulty}`}>{difficultyOf(r.difficulty).name}</span>
                <span className="lb-time">{fmtTime(r.time_s)}{r.victory ? ' ♛' : ''}</span>
              </td>
              <td className="n score">{fmtNum(r.score)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Top 10 page: the world board (from the scores API) and this device's own best runs. */
export function Leaderboard({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(online() ? 'world' : 'local');
  const [rows, setRows] = useState<ScoreRow[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (tab === 'local') {
      setRows(localTop());
      setError('');
      return;
    }
    let live = true;
    setRows(null);
    setError('');
    void flushQueue()
      .then(worldTop)
      .then((r) => live && setRows(r))
      .catch(() => live && setError(navigator.onLine ? 'The board could not be reached. Try again in a moment.' : 'You are offline. Showing nothing until the connection is back.'));
    return () => {
      live = false;
    };
  }, [tab, reload]);

  const waiting = queued();
  return (
    <div className="modal top10">
      <h2>Top 10</h2>
      <div className="tabs">
        <button className={tab === 'world' ? 'on' : ''} disabled={!online()} onClick={() => (setTab('world'), sfx.menu(true))} title={online() ? '' : 'This build has no online board'}>
          World
        </button>
        <button className={tab === 'local' ? 'on' : ''} onClick={() => (setTab('local'), sfx.menu(true))}>
          This device
        </button>
      </div>
      {error ? (
        <p className="lb-empty">
          {error}{' '}
          <button className="btn small" onClick={() => setReload(reload + 1)}>
            Retry
          </button>
        </p>
      ) : rows ? (
        <ScoreTable rows={rows} />
      ) : (
        <p className="lb-empty">Asking the bonfire…</p>
      )}
      {waiting > 0 && <p className="sub">{waiting} saved score{waiting > 1 ? 's' : ''} will be sent when you're back online.</p>}
      <div className="actions">
        <button className="btn primary" onClick={onClose}>
          Back
        </button>
      </div>
    </div>
  );
}
