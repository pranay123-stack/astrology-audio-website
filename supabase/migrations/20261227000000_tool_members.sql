-- Tool members: people the astrologer gives an email + password so they can use the KP Chart and
-- Nakshatra Dasha tools without the free-try limit. Accounts are made by an administrator in
-- Admin › Members (no self sign-up). Read and written only by server code with the service role:
-- RLS is on with no policies, and the default grants to anon/authenticated are taken away.
create table public.tool_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.tool_members enable row level security;
revoke all on public.tool_members from anon, authenticated;
