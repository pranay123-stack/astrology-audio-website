-- Two prediction ways per match, recorded and checked separately: the default odds rule (10
-- minutes after the toss) and the astrologer's pattern (15 minutes after the toss). A match now
-- has up to one record per way, so the key becomes (event, pick_source).
alter table public.match_prediction drop constraint if exists match_prediction_pkey;
alter table public.match_prediction add constraint match_prediction_pkey primary key (event, pick_source);
