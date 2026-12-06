import { bus } from '../game/bus';
import { useGame } from '../stores/game';
import { useMeta } from '../game/meta';
import { Icon, Stars, fmtNum, fmtTime } from './common';
import { SaveScore } from './SaveScore';
import { TOP10_OPEN } from '../game/leaderboard';
import { DeepOver } from './Deep';

export function GameOver() {
  const screen = useGame((s) => s.screen);
  const r = useGame((s) => s.result);
  const bank = useMeta((s) => s.gold);
  if (screen !== 'over' || !r) return null;
  if (r.deepRun) return <DeepOver />;
  const total = r.damage.reduce((a, b) => a + b.dmg, 0) || 1;
  return (
    <div className="modal over">
      <h2 className={r.victory ? 'win' : 'lose'}>
        {r.deep
          ? r.victory
            ? `Depth ${r.deep} cleared`
            : 'The Deep keeps you'
          : r.checkpoint
            ? 'Dawn is still far'
            : r.victory
              ? 'The flame endures'
              : r.endless
                ? 'The endless night claims you'
                : 'You died'}
      </h2>
      {r.deep !== undefined && <p className="sub">The Ashen Deep is a prototype: no Top 10, and your blessings were never at stake.</p>}
      {r.checkpoint && <p className="sub">{fmtTime(r.time)} into the night. Take what you carry home, or go deeper.</p>}
      <div className="summary">
        <div>
          <b>{fmtTime(r.time)}</b>survived
        </div>
        <div>
          <b>{fmtNum(r.kills)}</b>slain
        </div>
        <div>
          <b>{r.level}</b>level
        </div>
        <div className="remaining">
          <b>{fmtNum(r.remaining)}</b>remaining enemies
        </div>
        <div className="score">
          <b>{fmtNum(r.score)}</b>score
        </div>
      </div>
      {r.cheated && <p className="cheat-note">Cheats were on – no achievements or Top 10 for this run.</p>}
      {TOP10_OPEN && !r.cheated && r.deep === undefined && <SaveScore key={r.runId + (r.endless ? '-e' : '')} result={r} />}
      {r.victory ? (
        <p className="gold-line">
          <span className="coin" /> +{fmtNum(r.gold)} gold banked · {fmtNum(bank)} to spend in the Store · {r.character}'s blessings are kept
        </p>
      ) : (
        <p className="gold-line lost">
          <span className="coin" /> {r.goldLost > 0 ? `${fmtNum(r.goldLost)} gold lost in the dark` : 'No gold carried out'}
          {r.blessingsLost > 0 && ` · ${r.character}'s ${r.blessingsLost} blessing${r.blessingsLost === 1 ? '' : 's'} burned away`}
        </p>
      )}
      <table className="dmg">
        <tbody>
          {r.damage.map((d) => (
            <tr key={d.id}>
              <td>
                <Icon id={d.icon} size={20} />
              </td>
              <td>
                {d.name} <Stars n={d.prestige} />
              </td>
              <td className="n">{fmtNum(d.dmg)}</td>
              <td className="share">
                <div style={{ width: `${(d.dmg / total) * 100}%` }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions">
        {r.canContinue && (
          <button
            className="btn danger continue"
            onClick={() => bus.emit('continue')}
            title={`Keep this run going: twice the spawn rate, twice the enemy damage. Die out there and the gold since now, and ${r.character}'s blessings, are lost.`}
          >
            {r.checkpoint ? 'Go deeper' : 'Continue · Endless night'}
            <span className="sub-label">{r.checkpoint ? 'next chance to leave in 15 min' : '×2 enemies · ×2 damage'} · blessings at stake</span>
          </button>
        )}
        <button className={`btn ${r.canContinue ? '' : 'primary'}`} onClick={() => bus.emit('retry')}>
          Again
        </button>
        <button className={`btn ${r.canContinue ? 'primary' : ''}`} onClick={() => bus.emit('quit')}>
          Main menu{r.victory ? ' · saved' : ''}
        </button>
      </div>
    </div>
  );
}
