import { useEffect } from 'react';
import { bus } from '../game/bus';
import { useGame } from '../stores/game';
import { Icon, Stars } from './common';

export function LevelUp() {
  const screen = useGame((s) => s.screen);
  const offers = useGame((s) => s.offers);
  const title = useGame((s) => s.offerTitle);
  const chest = title.startsWith('Treasure');
  const open = screen === 'levelup';

  // number keys pick a card, Enter / Space closes a chest
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (chest && (e.key === 'Enter' || e.key === ' ')) bus.emit('pick', -1);
      const n = Number(e.key);
      if (!chest && n >= 1 && n <= offers.length) bus.emit('pick', n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, chest, offers.length]);

  if (!open) return null;
  return (
    <div className="modal levelup">
      <h2>{chest ? title : 'Level up'}</h2>
      {!chest && <p className="sub">{title} · choose a gift of the flame</p>}
      <div className="cards">
        {offers.map((o, i) => (
          <button key={`${o.id}-${i}`} className={`card ${chest ? 'got' : ''} ${o.kind === 'prestige' ? 'prestige' : ''}`} onClick={() => !chest && bus.emit('pick', i)} disabled={chest}>
            <div className="card-icon">
              <Icon id={o.icon} size={40} />
            </div>
            <div className="card-body">
              <div className="card-name">
                {o.name}
                {o.kind === 'prestige' ? (
                  <span className="tag prestige">prestige {'★'.repeat(Math.min(o.prestige ?? 1, 5))}</span>
                ) : o.isNew ? (
                  <span className="tag new">new</span>
                ) : o.level > 0 ? (
                  <span className="tag">lv {o.level}</span>
                ) : null}
                {o.kind === 'weapon' && !o.isNew && <Stars n={o.prestige} />}
              </div>
              <div className="card-desc">{o.desc}</div>
              <div className="card-kind">{o.kind === 'weapon' ? 'spell' : o.kind === 'prestige' ? 'spell · starts over, stronger' : o.kind === 'passive' ? 'relic' : ''}</div>
            </div>
            {!chest && <kbd>{i + 1}</kbd>}
          </button>
        ))}
      </div>
      {chest && (
        <button className="btn primary" onClick={() => bus.emit('pick', -1)}>
          Take it
        </button>
      )}
    </div>
  );
}
