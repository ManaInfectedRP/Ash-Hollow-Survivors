import { bus } from '../game/bus';
import { useGame } from '../stores/game';
import { useMeta } from '../game/meta';
import { Icon, Stars, fmtNum, fmtTime } from './common';

export function GameOver() {
  const screen = useGame((s) => s.screen);
  const r = useGame((s) => s.result);
  const bank = useMeta((s) => s.gold);
  if (screen !== 'over' || !r) return null;
  const total = r.damage.reduce((a, b) => a + b.dmg, 0) || 1;
  return (
    <div className="modal over">
      <h2 className={r.victory ? 'win' : 'lose'}>{r.victory ? 'The flame endures' : 'You died'}</h2>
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
      </div>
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
        <button className="btn primary" onClick={() => bus.emit('retry')}>
          Again
        </button>
        <button className="btn" onClick={() => bus.emit('quit')}>
          Title
        </button>
      </div>
    </div>
  );
}
