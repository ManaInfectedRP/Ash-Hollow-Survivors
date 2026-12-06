import { useEffect } from 'react';
import { ACHIEVEMENTS, ACH_GROUPS, achReward, useAch } from '../game/achievements';
import { achEmbers } from '../game/cosmetics';
import { Icon, Pager, fmtNum, useShort } from './common';
import { Ember } from './Cosmetics';

/** a progress number: times as mm:ss, the rest as plain counts */
const fmtProgress = (id: string, n: number) => {
  if (id.startsWith('survive') || id.startsWith('endless')) {
    const s = Math.floor(n);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  return fmtNum(n);
};

const groupName = new Map(ACH_GROUPS.map((g) => [g.id, g.name]));
const groupAt = new Map(ACH_GROUPS.map((g, i) => [g.id, i]));
/** every achievement, its group's in order */
const ORDERED = [...ACHIEVEMENTS].sort((a, b) => groupAt.get(a.group)! - groupAt.get(b.group)!);

/** The Achievements page from the main menu: a page of them at a time, in their groups' order. */
export function Achievements({ onClose }: { onClose: () => void }) {
  const unlocked = useAch((s) => s.unlocked);
  const stats = useAch((s) => s.stats);
  const done = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
  const earned = ACHIEVEMENTS.reduce((g, a) => g + (unlocked[a.id] ? a.reward : 0), 0);
  const short = useShort();

  return (
    <div className="modal achievements">
      <h2>Achievements</h2>
      <p className="sub">
        {done} / {ACHIEVEMENTS.length} unlocked · <span className="coin" /> {fmtNum(earned)} gold earned · {fmtNum(stats.kills)} slain in all
      </p>
      <div className="ach-bar" aria-hidden>
        <div style={{ width: `${(done / ACHIEVEMENTS.length) * 100}%` }} />
      </div>
      <Pager
        items={ORDERED}
        className="ach-grid"
        cols={2}
        rows={short ? 2 : 4}
        render={(a) => {
          const at = unlocked[a.id];
          const prog = !at && a.progress ? a.progress(stats) : null;
          const skin = achReward(a.id);
          return (
            <div key={a.id} className={`ach ${at ? 'got' : ''}`} title={at ? `Unlocked ${new Date(at).toLocaleDateString()}` : ''}>
              <span className="ach-icon">
                <Icon id={a.icon} size={32} />
              </span>
              <span className="ach-text">
                <small className="ach-group">{groupName.get(a.group)}</small>
                <b>{a.name}</b>
                <span className="ach-desc">{a.desc}</span>
                {skin && <span className="ach-skin">★ Skin: {skin.name}</span>}
                {prog && (
                  <span className="ach-prog">
                    <span className="ach-prog-bar">
                      <i style={{ width: `${Math.min(100, (prog[0] / prog[1]) * 100)}%` }} />
                    </span>
                    {fmtProgress(a.id, Math.min(prog[0], prog[1]))} / {fmtProgress(a.id, prog[1])}
                  </span>
                )}
              </span>
              <span className="ach-reward">
                {at ? (
                  '✔'
                ) : (
                  <>
                    <span className="coin" /> {fmtNum(a.reward)}
                    <br />
                    <Ember /> {achEmbers(a.reward)}
                  </>
                )}
              </span>
            </div>
          );
        }}
      />
      <div className="actions">
        <button className="btn primary" onClick={onClose}>
          Back
        </button>
      </div>
    </div>
  );
}

/** "Achievement unlocked" in the corner, one at a time, on every screen. */
export function AchievementPopup() {
  const id = useAch((s) => s.queue[0]);
  useEffect(() => {
    if (!id) return;
    const t = window.setTimeout(() => useAch.getState().shift(), 3800);
    return () => clearTimeout(t);
  }, [id]);
  const a = id ? ACHIEVEMENTS.find((x) => x.id === id) : null;
  if (!a) return null;
  const skin = achReward(a.id);
  return (
    <div className="ach-pop" key={id} role="status">
      <span className="ach-icon">
        <Icon id={a.icon} size={32} />
      </span>
      <span className="ach-text">
        <small>Achievement unlocked</small>
        <b>{a.name}</b>
        <span className="ach-desc">
          {a.desc} · <span className="coin" /> +{fmtNum(a.reward)} · <Ember /> +{achEmbers(a.reward)}
        </span>
        {skin && <span className="ach-skin">★ New skin: {skin.name}</span>}
      </span>
    </div>
  );
}
