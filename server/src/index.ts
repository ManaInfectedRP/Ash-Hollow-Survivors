/**
 * Top 10 API for Ash & Hollow: Survivors. A Cloudflare Worker (any fetch-style runtime works) that
 * keeps the database connection string server-side; the game only ever talks to these two routes:
 *
 *   GET  /top10   → { scores: Row[] }               the ten best runs
 *   POST /scores  → { id, rank, top10: boolean }    save one run (validated; one row per runId)
 *
 * Env: DATABASE_URL (secret), ALLOWED_ORIGINS (comma list, optional; '*' when unset).
 */
import { neon } from '@neondatabase/serverless';

export interface Env {
  DATABASE_URL: string;
  ALLOWED_ORIGINS?: string;
}

const DIFFICULTIES = ['easy', 'normal', 'hard', 'bloodbath'];
const ID = /^[a-z0-9_-]{1,24}$/;

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '*').split(',').map((s) => s.trim());
  const ok = allowed.includes('*') || allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? (allowed.includes('*') ? '*' : origin) : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

const int = (v: unknown, min: number, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/** a display name: printable, single spaces, 1–16 characters */
const cleanName = (v: unknown) => {
  if (typeof v !== 'string') return null;
  const s = v
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length >= 1 && [...s].length <= 16 ? s : null;
};

const TOP10 = `select name, hero, score, kills, time_s, level, best_skill, difficulty, horde, victory, created_at
  from scores order by score desc, created_at asc limit 10`;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    if (!env.DATABASE_URL) return json({ error: 'not configured' }, 500, h);
    const sql = neon(env.DATABASE_URL);

    try {
      if (req.method === 'GET' && path.endsWith('/top10')) {
        const rows = await sql.query(TOP10);
        return json({ scores: rows }, 200, { ...h, 'Cache-Control': 'no-store' });
      }

      if (req.method === 'POST' && path.endsWith('/scores')) {
        if (Number(req.headers.get('Content-Length') ?? 0) > 4096) return json({ error: 'too large' }, 413, h);
        const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
        if (!b) return json({ error: 'bad json' }, 400, h);
        const row = {
          name: cleanName(b.name),
          hero: typeof b.hero === 'string' && ID.test(b.hero) ? b.hero : null,
          score: int(b.score, 0, 1e9),
          kills: int(b.kills, 0, 1e9),
          time: int(b.time, 0, 86400),
          level: int(b.level, 1, 100000),
          best: b.bestSkill == null ? null : typeof b.bestSkill === 'string' && ID.test(b.bestSkill) ? b.bestSkill : undefined,
          difficulty: typeof b.difficulty === 'string' && DIFFICULTIES.includes(b.difficulty) ? b.difficulty : null,
          horde: int(b.horde, 1, 3),
          victory: !!b.victory,
          runId: typeof b.runId === 'string' && /^[a-z0-9-]{4,40}$/.test(b.runId) ? b.runId : null,
        };
        const bad = Object.entries(row).find(([k, v]) => v === null && k !== 'best') ?? (row.best === undefined ? ['bestSkill'] : null);
        if (bad) return json({ error: `invalid ${bad[0]}` }, 400, h);
        // a run can't score more than its kills and seconds allow (×2 for Hard, + the King's bonus)
        if (row.score! > (row.kills! + row.time! * 5 + 10000) * 2) return json({ error: 'invalid score' }, 400, h);

        const ins = await sql.query(
          `insert into scores (name, hero, score, kills, time_s, level, best_skill, difficulty, horde, victory, run_id)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           on conflict (run_id) do nothing returning id`,
          [row.name, row.hero, row.score, row.kills, row.time, row.level, row.best ?? null, row.difficulty, row.horde, row.victory, row.runId],
        );
        const [{ rank }] = (await sql.query('select count(*)::int + 1 as rank from scores where score > $1', [row.score])) as { rank: number }[];
        return json({ id: ins[0]?.id ?? null, duplicate: !ins.length, rank, top10: rank <= 10 }, 200, h);
      }

      return json({ error: 'not found' }, 404, h);
    } catch (e) {
      console.error(e);
      return json({ error: 'server error' }, 500, h);
    }
  },
};
