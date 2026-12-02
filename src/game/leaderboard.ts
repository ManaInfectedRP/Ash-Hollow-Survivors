import type { Difficulty } from './difficulty';
import type { RunResult } from '../stores/game';

/**
 * The Top 10. Saved scores always go to this device's own list; when the game was built with a
 * scores API (VITE_SCORES_API, see server/) they are also pushed online. A score saved while offline
 * waits in a queue and is sent the next time the game is online.
 */
export interface ScoreRow {
  name: string;
  hero: string;
  score: number;
  kills: number;
  time_s: number;
  level: number;
  best_skill: string | null;
  difficulty: Difficulty;
  horde: number;
  victory: boolean;
  created_at: string;
}

interface Pending {
  name: string;
  hero: string;
  score: number;
  kills: number;
  time: number;
  level: number;
  bestSkill: string | null;
  difficulty: Difficulty;
  horde: number;
  victory: boolean;
  runId: string;
}

/**
 * The Top 10 is locked until release: the menu entry is greyed out, the results screen has no name
 * field and the game never calls the API. Unlock it with VITE_TOP10=on at build time
 * (the TOP10 Actions variable for GitHub Pages, .env.development.local for `npm run dev`).
 */
export const TOP10_OPEN = import.meta.env.VITE_TOP10 === 'on';

/** the scores API; empty while the Top 10 is locked, so nothing below can reach the network */
export const API = TOP10_OPEN ? ((import.meta.env.VITE_SCORES_API as string | undefined) ?? '').replace(/\/+$/, '') : '';
export const online = () => !!API;

const LOCAL_KEY = 'ash-survivors-scores';
const QUEUE_KEY = 'ash-survivors-score-queue';
const NAME_KEY = 'ash-survivors-name';
const SAVED_KEY = 'ash-survivors-saved-runs';

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T;
  } catch {
    return fallback;
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
};

export const lastName = () => read<string>(NAME_KEY, '');
export const localTop = () => read<ScoreRow[]>(LOCAL_KEY, []).slice(0, 10);
export const wasSaved = (runId: string) => read<string[]>(SAVED_KEY, []).includes(runId);

export interface SaveOutcome {
  /** placement on this device's list (1-based), or 0 when it didn't make it */
  localRank: number;
  /** 'sent' with its world rank, 'queued' (offline / server down) or 'off' (no API built in) */
  remote: { state: 'sent'; rank: number; top10: boolean } | { state: 'queued' } | { state: 'off' };
}

async function post(p: Pending) {
  const res = await fetch(`${API}/scores`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as { rank: number; top10: boolean };
}

export async function saveScore(r: RunResult, name: string): Promise<SaveOutcome> {
  const p: Pending = {
    name: name.trim().slice(0, 16),
    hero: r.charId,
    score: r.score,
    kills: r.kills,
    time: Math.floor(r.time),
    level: r.level,
    bestSkill: r.bestSkill,
    difficulty: r.difficulty,
    horde: r.horde,
    victory: r.victory || r.endless,
    runId: r.runId,
  };
  write(NAME_KEY, p.name);
  write(SAVED_KEY, [...read<string[]>(SAVED_KEY, []), r.runId].slice(-50));

  const row: ScoreRow = {
    name: p.name,
    hero: p.hero,
    score: p.score,
    kills: p.kills,
    time_s: p.time,
    level: p.level,
    best_skill: p.bestSkill,
    difficulty: p.difficulty,
    horde: p.horde,
    victory: p.victory,
    created_at: new Date().toISOString(),
  };
  const list = [...read<ScoreRow[]>(LOCAL_KEY, []), row].sort((a, b) => b.score - a.score).slice(0, 10);
  write(LOCAL_KEY, list);
  const localRank = list.indexOf(row) + 1;

  if (!API) return { localRank, remote: { state: 'off' } };
  try {
    const res = await post(p);
    return { localRank, remote: { state: 'sent', rank: res.rank, top10: res.top10 } };
  } catch (e) {
    // a rejected score (4xx) would fail forever: only network trouble and server errors are retried
    const status = (e as { status?: number }).status;
    if (!status || status >= 500) write(QUEUE_KEY, [...read<Pending[]>(QUEUE_KEY, []), p].slice(-20));
    return { localRank, remote: { state: 'queued' } };
  }
}

let flushing = false;
/** send scores that were saved while offline */
export async function flushQueue() {
  if (!API || flushing || !navigator.onLine) return;
  const queue = read<Pending[]>(QUEUE_KEY, []);
  if (!queue.length) return;
  flushing = true;
  const left: Pending[] = [];
  for (const p of queue) {
    try {
      await post(p);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (!status || status >= 500) left.push(p);
    }
  }
  write(QUEUE_KEY, left);
  flushing = false;
}

export const queued = () => read<Pending[]>(QUEUE_KEY, []).length;

export async function worldTop(): Promise<ScoreRow[]> {
  const res = await fetch(`${API}/top10`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { scores: ScoreRow[] }).scores;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushQueue());
  void flushQueue();
}
