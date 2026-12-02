import { bus } from '../game/bus';
import { useGame } from '../stores/game';
import { useMeta } from '../game/meta';
import { Icon, Stars, fmtNum, fmtTime } from './common';
import { SaveScore } from './SaveScore';
import { TOP10_OPEN } from '../game/leaderboard';

export function GameOver() {
  const screen = useGame((s) => s.screen);
  const r = useGame((s) => s.result);
  const bank = useMeta((s) => s.gold);
  if (screen !== 'over' || !r) return null;
  const total = r.damage.reduce((a, b) => a + b.dmg, 0) || 1;
  return (
    <div className="modal over">
      <h2 className={r.victory ? 'win' : 'lose'}>{r.victory ? 'The flame endures' : r.endless ? 'The endless night claims you' : 'You died'}</h2>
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
      {TOP10_OPEN && <SaveScore key={r.runId + (r.endless ? '-e' : '')} result={r} />}
      <p className="gold-line">
        <span className="coin" /> +{fmtNum(r.gold)} gold banked · {fmtNum(bank)} to spend in the shop
      </p>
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
          <button className="btn danger continue" onClick={() => bus.emit('continue')} title="Keep this run going: twice the spawn rate, twice the enemy damage">
            Continue · Endless night
            <span className="sub-label">×2 enemies · ×2 damage</span>
          </button>
        )}
        <button className={`btn ${r.canContinue ? '' : 'primary'}`} onClick={() => bus.emit('retry')}>
          Again
        </button>
        <button className="btn" onClick={() => bus.emit('quit')}>
          Main menu
        </button>
      </div>
    </div>
  );
}
