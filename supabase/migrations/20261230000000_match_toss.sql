-- Match tosses, with the time each was first seen on ESPN. ESPN gives the toss result but not its
-- time, so the database asks ESPN every 2 minutes (pg_cron + the http extension; the live web host
-- cannot reach ESPN) and records the moment a toss first appears. The Nakshatra Dasha prediction
-- opens 10 minutes after that moment.
-- Read and written only by server code with the service role: RLS is on with no policies, and the
-- default grants to anon/authenticated are taken away.
create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.match_toss (
  event text primary key,
  league text not null,
  start_at timestamptz not null,
  toss_text text not null,
  first_seen timestamptz not null default now()
);

alter table public.match_toss enable row level security;
revoke all on public.match_toss from anon, authenticated;

-- One poll: every match on ESPN's cricket scoreboard (yesterday and today, UTC) that has not finished,
-- starts between 6 hours ago and 75 minutes from now, and has no recorded toss yet, is looked up.
create or replace function public.poll_match_toss()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  ua constant text := 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';
  d date;
  res extensions.http_response;
  header jsonb;
  ev record;
  summary jsonb;
  toss text;
  found_count integer := 0;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '10');
  foreach d in array array[(now() at time zone 'utc')::date - 1, (now() at time zone 'utc')::date] loop
    begin
      res := extensions.http((
        'GET',
        'https://site.api.espn.com/apis/personalized/v2/scoreboard/header?sport=cricket&dates=' || to_char(d, 'YYYYMMDD'),
        array[extensions.http_header('User-Agent', ua)], null, null)::extensions.http_request);
    exception when others then
      continue;
    end;
    if res.status <> 200 then continue; end if;
    header := res.content::jsonb;
    for ev in
      select l->>'id' as league, e->>'id' as event, (e->>'date')::timestamptz as start_at
      from jsonb_array_elements(coalesce(header->'sports'->0->'leagues', '[]')) l,
           jsonb_array_elements(coalesce(l->'events', '[]')) e
      where coalesce(e->>'status', '') <> 'post'
        and (e->>'date')::timestamptz between now() - interval '6 hours' and now() + interval '75 minutes'
        and not exists (select 1 from public.match_toss t where t.event = e->>'id')
    loop
      begin
        res := extensions.http((
          'GET',
          'https://site.api.espn.com/apis/site/v2/sports/cricket/' || ev.league || '/summary?event=' || ev.event,
          array[extensions.http_header('User-Agent', ua)], null, null)::extensions.http_request);
      exception when others then
        continue;
      end;
      if res.status <> 200 then continue; end if;
      summary := res.content::jsonb;
      select n->>'text' into toss
      from jsonb_array_elements(coalesce(summary->'notes', '[]')) n
      where n->>'type' = 'toss' and coalesce(n->>'text', '') <> ''
      limit 1;
      if toss is not null then
        insert into public.match_toss (event, league, start_at, toss_text)
        values (ev.event, ev.league, ev.start_at, toss)
        on conflict (event) do nothing;
        found_count := found_count + 1;
      end if;
      toss := null;
    end loop;
  end loop;
  -- Keep a month of history.
  delete from public.match_toss where start_at < now() - interval '30 days';
  return found_count;
end;
$$;

revoke all on function public.poll_match_toss() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'poll-match-toss';
select cron.schedule('poll-match-toss', '*/2 * * * *', 'select public.poll_match_toss()');
