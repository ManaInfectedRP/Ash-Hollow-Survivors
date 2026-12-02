-- The Top 10 table. Run once with `npm run setup` in server/ (safe to run again).
create table if not exists scores (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 16),
  hero text not null check (char_length(hero) between 1 and 24),
  score integer not null check (score between 0 and 1000000000),
  kills integer not null check (kills between 0 and 1000000000),
  time_s integer not null check (time_s between 0 and 86400),
  level integer not null check (level between 1 and 100000),
  best_skill text check (char_length(best_skill) <= 24),
  difficulty text not null check (difficulty in ('easy', 'normal', 'hard', 'bloodbath')),
  horde smallint not null check (horde between 1 and 3),
  victory boolean not null default false,
  -- one row per run: saving the same run twice is a no-op
  run_id text not null unique check (char_length(run_id) between 4 and 40)
);

create index if not exists scores_score_idx on scores (score desc, created_at);
