-- React App: a record of questions asked to the in-app helper, used to limit how many each person
-- can ask and so how much the Claude API costs. It stores no question text, only who asked and when.
-- Paste this whole file into Supabase > SQL Editor and press Run. It is safe to run twice.

create table if not exists public.helper_log (
  id bigint generated always as identity primary key,
  -- "u:<user id>" for a signed-in person, "ip:<hash>" for anyone else (a coach or a visitor).
  who text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists helper_log_who_created on public.helper_log (who, created_at desc);
create index if not exists helper_log_created on public.helper_log (created_at desc);

-- Nobody reads or writes this table from the app. Only the app-helper function does.
alter table public.helper_log enable row level security;

