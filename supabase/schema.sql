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

-- ---------------------------------------------------------------------------------------------
-- Interviews: one row per room an interviewer starts while signed in. Owners only (row level security).
-- ---------------------------------------------------------------------------------------------
create table if not exists public.interviews (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  room        text not null unique check (room ~ '^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$'),
  title       text not null check (char_length(title) between 1 and 120),
  candidate   text check (candidate is null or char_length(candidate) <= 80),
  created_at  timestamptz not null default now(),
  report      jsonb,
  report_at   timestamptz,
  ended_at    timestamptz
);
-- Added after the first release; safe to run on an existing project.
alter table public.interviews add column if not exists ended_at timestamptz;
alter table public.interviews add column if not exists duration_min int check (duration_min is null or duration_min between 5 and 240);
alter table public.interviews add column if not exists notes text check (notes is null or char_length(notes) <= 10000);
alter table public.interviews add column if not exists scorecard jsonb;
alter table public.interviews add column if not exists share_token text unique check (share_token is null or share_token ~ '^[a-f0-9]{32}$');
create index if not exists interviews_owner_created on public.interviews (owner_id, created_at desc);

alter table public.interviews enable row level security;

drop policy if exists "owner reads own interviews"   on public.interviews;
drop policy if exists "owner creates own interviews" on public.interviews;
drop policy if exists "owner updates own interviews" on public.interviews;
drop policy if exists "owner deletes own interviews" on public.interviews;

create policy "owner reads own interviews"   on public.interviews for select to authenticated using (owner_id = auth.uid());
create policy "owner creates own interviews" on public.interviews for insert to authenticated with check (owner_id = auth.uid());
create policy "owner updates own interviews" on public.interviews for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes own interviews" on public.interviews for delete to authenticated using (owner_id = auth.uid());

revoke all on public.interviews from anon;
grant select, insert, update, delete on public.interviews to authenticated;
