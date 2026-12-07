-- CodeRoom recordings. Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
create table if not exists public.coderoom_updates (
  id    bigint generated always as identity primary key,
  room  text   not null check (room ~ '^coderoom-[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$'),
  t     bigint not null,
  u     text   not null
);
create index if not exists coderoom_updates_room_id on public.coderoom_updates (room, id);
create index if not exists coderoom_updates_t on public.coderoom_updates (t);

-- Only the sync server (service/secret key) touches this table. No policies = no access for anon/authenticated keys.
alter table public.coderoom_updates enable row level security;
revoke all on public.coderoom_updates from anon, authenticated;
