# Top 10 API

A Cloudflare Worker between the game and the Postgres database (Neon). The game is a static page, so it must
never hold the database connection string: the Worker keeps it as a secret and offers two routes.

| Route | Does |
|---|---|
| `GET /top10` | the ten best runs: `{ scores: [{ name, hero, score, kills, time_s, level, best_skill, difficulty, horde, victory, created_at }] }` |
| `POST /scores` | saves one run, `{ name, hero, score, kills, time, level, bestSkill, difficulty, horde, victory, runId }`, and answers `{ rank, top10 }` |

It checks every field (name 1–16 printable characters, known difficulty, numbers in range, a score no higher than
the kills and time allow) and saves each `runId` once. It is still a hobby board: anyone can post a plausible
made-up score.

## Setup

```bash
cd server
npm install
# server/.env.local (gitignored):  DATABASE_URL=postgresql://…
npm run setup      # creates the scores table (schema.sql); safe to run again
npm run dev        # the API on http://localhost:8787 for `npm run dev` of the game
```

The game's own `.env.development.local` (repo root, gitignored) points at it and unlocks the Top 10 locally:
`VITE_SCORES_API=http://localhost:8787` and `VITE_TOP10=on`.

## Deploy

```bash
npx wrangler login
npx wrangler secret put DATABASE_URL   # paste the connection string
npm run deploy                         # prints https://ash-hollow-scores.<you>.workers.dev
```

Then set the repository variables **SCORES_API** to that URL and **TOP10** to `on` (the Top 10 stays locked in the game until then) (GitHub → Settings → Secrets and variables →
Actions → Variables) and push: the Pages build bakes it in. `ALLOWED_ORIGINS` in `wrangler.toml` lists the sites
that may call the API.
