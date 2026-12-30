-- The prediction record: the first prediction that named a team while it was open (10 minutes
-- after the toss until the end), and, once the match is over, whether that team won (pass / fail).
-- Plus ESPN's cricket scoreboard for yesterday, today and tomorrow (UTC), saved by the 2-minute
-- poll, so the web host (which ESPN refuses) can list matches and read their winners.
-- Every 5 minutes the database asks the site to record predictions for open matches nobody has
-- opened yet and to settle finished ones (POST /api/nakshatra/tick; it only reads public data and
-- writes these records, so it needs no secret).
-- Read and written only by server code with the service role: RLS on, no policies, no grants.
create table if not exists public.match_prediction (
  event text primary key,
  league text not null,
  league_name text not null,
  start_at timestamptz not null,
  home text not null,
  away text not null,
  pick_team text not null,
  pick_source text not null check (pick_source in ('pattern', 'odds')),
  favourite text,
  odds_home numeric,
  odds_away numeric,
  predicted_at timestamptz not null default now(),
  winner text,
  result text check (result in ('pass', 'fail', 'no_result')),
  settled_at timestamptz
);
create index if not exists match_prediction_unsettled on public.match_prediction (start_at) where result is null;
alter table public.match_prediction enable row level security;
revoke all on public.match_prediction from anon, authenticated;

create table if not exists public.espn_header (
  day text primary key,
  body jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.espn_header enable row level security;
revoke all on public.espn_header from anon, authenticated;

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
  foreach d in array array[(now() at time zone 'utc')::date - 1, (now() at time zone 'utc')::date, (now() at time zone 'utc')::date + 1] loop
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
    insert into public.espn_header (day, body, fetched_at) values (to_char(d, 'YYYYMMDD'), header, now())
      on conflict (day) do update set body = excluded.body, fetched_at = excluded.fetched_at;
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
  delete from public.espn_header where fetched_at < now() - interval '30 days';
  return found_count;
end;
$$;

revoke all on function public.poll_match_toss() from public, anon, authenticated;

create or replace function public.nakshatra_tick()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  res extensions.http_response;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '60');
  res := extensions.http((
    'POST', 'https://kpastrocric.com/api/nakshatra/tick',
    array[extensions.http_header('User-Agent', 'AstroCricket-DB/1.0')], 'application/json', '{}')::extensions.http_request);
  return res.status;
exception when others then
  return -1;
end;
$$;
revoke all on function public.nakshatra_tick() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'nakshatra-tick';
select cron.schedule('nakshatra-tick', '*/5 * * * *', 'select public.nakshatra_tick()');
