-- The odds favourite of a match as it stood when its prediction opened (10 minutes after the toss).
-- When the astrologer has no pattern for the time of a match, the team that was NOT the favourite at
-- that moment gets 65% and keeps it for the whole match, however the odds move later. Written once
-- (the first time the server sees the odds after the prediction opens), never changed.
-- Read and written only by server code with the service role: RLS on, no policies, no grants.
create table if not exists public.match_lock (
  event text primary key,
  favourite text not null,
  locked_at timestamptz not null default now()
);

alter table public.match_lock enable row level security;
revoke all on public.match_lock from anon, authenticated;
