-- Model Lab: a test account sends each dictation to several AI models at once,
-- sees the answers unnamed as A, B and C, and marks what each got wrong. Used
-- to choose the report model on accuracy and cost. Off for everyone else.
alter table users add column lab_enabled boolean not null default false;

create table lab_runs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  template_name text,
  dictation     text not null,
  created_at    timestamptz not null default now(),
  -- Set when the doctor has judged the answers.
  judged_at     timestamptz
);
create index lab_runs_user_idx on lab_runs (user_id, created_at);

create table lab_answers (
  run_id             uuid not null references lab_runs(id) on delete cascade,
  model              text not null,
  -- The letter the doctor saw for this answer; the order is shuffled per run.
  label              text not null,
  result             jsonb,
  error              text,
  input_tokens       integer not null default 0,
  output_tokens      integer not null default 0,
  cache_read_tokens  integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_usd           numeric(10, 6),
  duration_ms        integer,
  -- What the doctor marked: correct, missed, invented, side_number, impression, edits.
  issues             text[] not null default '{}',
  best               boolean not null default false,
  primary key (run_id, model)
);
