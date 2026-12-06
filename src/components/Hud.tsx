import { useEffect, useState } from 'react';
import { DeepActions } from './Deep';
import { bus } from '../game/bus';
import { useGame } from '../stores/game';
import { Icon, Pips, Stars, fmtNum, fmtTime } from './common';

function Banner() {
  const banner = useGame((s) => s.banner);
  const [shown, setShown] = useState<{ text: string; id: number } | null>(null);
  useEffect(() => {
    if (!banner) return;
    setShown(banner);
    const t = window.setTimeout(() => setShown(null), 3200);
    return () => clearTimeout(t);
  }, [banner]);
  if (!shown) return null;
  return (
    <div className="banner" key={shown.id}>
      {shown.text}
    </div>
  );
}

function Toast() {
  const toast = useGame((s) => s.toast);
  const [shown, setShown] = useState<{ text: string; id: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = window.setTimeout(() => setShown(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return (
    <div className="toast" key={shown.id}>
      {shown.text}
    </div>
  );
}

export function Hud() {
  const screen = useGame((s) => s.screen);
  const hud = useGame((s) => s.hud);
  const weapons = useGame((s) => s.weapons);
  const passives = useGame((s) => s.passives);
  const boss = useGame((s) => s.boss);
  const showFlow = useGame((s) => s.showFlow);
  const endless = useGame((s) => s.endless);
  const deep = useGame((s) => s.deep);
  if (screen === 'title') return null;
  return (
    <div className="hud">
      <div className="xpbar">
        <div className="fill" style={{ width: `${Math.min(100, (hud.xp / hud.xpNext) * 100)}%` }} />
        <span className="lv">LV {hud.level}</span>
      </div>
      <div className="hud-top">
        <div className="slots">
          <div className="row">
            {weapons.map((w) => (
              <div className={`slot ${w.prestige ? 'prestiged' : ''}`} key={w.id} title={`${w.name} – level ${w.level}${w.prestige ? `, prestige ${w.prestige}` : ''}`}>
                <Stars n={w.prestige} />
                <Icon id={w.icon} size={24} />
                <Pips level={w.level} max={w.max} />
              </div>
            ))}
          </div>
          <div className="row">
            {passives.map((p) => (
              <div className="slot small" key={p.id} title={`${p.name} – level ${p.level}`}>
                <Icon id={p.icon} size={18} />
                <Pips level={p.level} max={p.max} />
              </div>
            ))}
          </div>
        </div>
        <div className="clock">
          {fmtTime(hud.time)}
          <div className={`momentum ${hud.momentum >= 0.999 ? 'full' : ''}`} title="Momentum: keep moving for up to +30% XP and +20% damage">
            <div className="fill" style={{ width: `${hud.momentum * 100}%` }} />
          </div>
          {endless && <div className="endless-tag">ENDLESS ×2</div>}
          {deep && (
            <div className="deep-hud" title="Follow the Ember Cart to the vein. Outside its light the Hollow Dark stacks on you. Inside it, every kill heals you a little (Ember Leech).">
              <div className="deep-depth">
                DEPTH {deep.depth}
                {deep.city ? ' · CITY' : ''} · <Icon id="titanite" size={9} /> {deep.titanite}
              </div>
              <div className="deep-track">
                <div className="fill" style={{ width: `${deep.progress * 100}%` }} />
                <span className="cart" style={{ left: `${deep.progress * 100}%` }} />
              </div>
              {deep.waiting && <div className="deep-note">the cart waits</div>}
              {deep.phase === 'vein' && <div className="deep-note goal">{deep.near ? 'touch the crystal' : 'go to the cyan crystal'}</div>}
              {deep.phase === 'guard' && <div className="deep-note goal">slay the last wave</div>}
              {deep.phase === 'loot' && <div className="deep-note goal">take the guardians' chest</div>}
              {deep.dark > 0 && <div className={`deep-dark ${deep.dark >= 20 ? 'deep' : ''}`}>◐ {deep.dark} dark</div>}
            </div>
          )}
        </div>
        <div className="counters">
          <div className="kills">
            <span className="skull">☠</span> {fmtNum(hud.kills)}
          </div>
          <div className="goldc">
            <span className="coin" /> {fmtNum(hud.gold)}
          </div>
          <div className="horde">
            horde <b>{fmtNum(hud.enemies)}</b>
          </div>
          <div className="perf">
            {hud.fps} fps{showFlow ? ` · field ${hud.fieldMs.toFixed(1)} ms` : ''}
          </div>
          <div className="hud-buttons">
            <button className={`hbtn ${showFlow ? 'on' : ''}`} onClick={() => bus.emit('flow')} title="Show the flow field (F)">
              ⇶
            </button>
            <button className="hbtn" onClick={() => bus.emit('pause')} title="Pause (Esc)">
              ❚❚
            </button>
          </div>
        </div>
      </div>
      {boss && (
        <div className="bossbar">
          <div className="name">{boss.name}</div>
          <div className="bar">
            <div className="fill" style={{ width: `${(boss.hp / boss.max) * 100}%` }} />
          </div>
        </div>
      )}
      <DeepActions />
      <Banner />
      <Toast />
    </div>
  );
}
