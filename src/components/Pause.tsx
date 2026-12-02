import { useState } from 'react';
import { bus } from '../game/bus';
import { sfx } from '../game/systems/Sfx';
import { useGame } from '../stores/game';
import { Icon, Pips, Stars } from './common';

export function Pause() {
  const screen = useGame((s) => s.screen);
  const weapons = useGame((s) => s.weapons);
  const passives = useGame((s) => s.passives);
  const showFlow = useGame((s) => s.showFlow);
  const showDmg = useGame((s) => s.showDmg);
  const setShowDmg = useGame((s) => s.setShowDmg);
  const autoPick = useGame((s) => s.autoPick);
  const setAutoPick = useGame((s) => s.setAutoPick);
  const [muted, setMuted] = useState(sfx.muted);
  const [music, setMusic] = useState(sfx.musicOn);
  const [giveUp, setGiveUp] = useState(false);
  if (screen !== 'paused') {
    if (giveUp) setGiveUp(false);
    return null;
  }
  return (
    <div className="modal pause">
      <h2>Paused</h2>
      <div className="loadout">
        {[...weapons, ...passives].map((s) => (
          <div className="lo" key={s.id}>
            <Icon id={s.icon} size={28} />
            <div>
              <div>
                {s.name} <Stars n={s.prestige} />
              </div>
              <Pips level={s.level} max={s.max} />
            </div>
          </div>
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
          <input type="checkbox" checked={showFlow} onChange={() => bus.emit('flow')} /> Flow field
        </label>
        <label>
          <input type="checkbox" checked={showDmg} onChange={(e) => setShowDmg(e.target.checked)} /> Damage numbers
        </label>
        <label>
          <input type="checkbox" checked={autoPick} onChange={(e) => setAutoPick(e.target.checked)} /> Auto-pick upgrades
        </label>
      </div>
      <div className="actions">
        <button className="btn primary" onClick={() => bus.emit('resume')}>
          Resume
        </button>
        {giveUp ? (
          <button className="btn danger" onClick={() => bus.emit('quit')} title="Counts as a death: no gold, and this hero's skill tree burns">
            Give up · lose gold and blessings?
          </button>
        ) : (
          <button className="btn" onClick={() => setGiveUp(true)}>
            Give up
          </button>
        )}
      </div>
    </div>
  );
}
