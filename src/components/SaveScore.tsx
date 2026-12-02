import { useState } from 'react';
import { bus } from '../game/bus';
import { lastName, online, saveScore, wasSaved, type SaveOutcome } from '../game/leaderboard';
import { sfx } from '../game/systems/Sfx';
import { useGame, type RunResult } from '../stores/game';

/** "Leave your name": the results screen's form that saves the run to the Top 10. */
export function SaveScore({ result }: { result: RunResult }) {
  const [name, setName] = useState(lastName);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SaveOutcome | null>(null);
  const already = wasSaved(result.runId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    const out = await saveScore(result, name);
    setBusy(false);
    setDone(out);
    if (out.remote.state === 'sent' && out.remote.top10) sfx.victory();
    else sfx.menu(true);
  };

  const showTop10 = () => {
    useGame.getState().set({ titleView: 'top10' });
    bus.emit('quit');
  };

  if (done) {
    const rm = done.remote;
    return (
      <div className="save-score saved">
        <p>
          {rm.state === 'sent' ? (
            rm.top10 ? (
              <>
                <b className="rank-big">#{rm.rank}</b> in the world. Your name stands in the Top 10!
              </>
            ) : (
              <>Saved: #{rm.rank} in the world. The Top 10 is still out of reach.</>
            )
          ) : rm.state === 'queued' ? (
            <>Saved on this device. It goes to the world board as soon as you're online.</>
          ) : (
            <>Saved on this device{done.localRank ? ` (#${done.localRank})` : ''}.</>
          )}
        </p>
        <button className="btn small" onClick={showTop10}>
          View Top 10
        </button>
      </div>
    );
  }

  if (already) {
    return (
      <div className="save-score saved">
        <p>This run's score is already saved.</p>
      </div>
    );
  }

  return (
    <form className="save-score" onSubmit={submit}>
      <label htmlFor="score-name">{result.canContinue ? 'Leave your name now, or Continue and leave it when the night ends' : 'Leave your name on the Top 10'}</label>
      <div className="save-row">
        <input
          id="score-name"
          value={name}
          maxLength={16}
          placeholder="Your name"
          autoComplete="nickname"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          // keep the game's own shortcuts (F, P, Esc) out of the text field
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
        />
        <button className="btn primary" type="submit" disabled={busy || !name.trim()}>
          {busy ? 'Saving…' : 'Save score'}
        </button>
      </div>
      {!online() && <span className="save-note">This build has no online board: the score stays on this device.</span>}
    </form>
  );
}
