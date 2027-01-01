-- Karaoke Private-Event App — Supabase Schema
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New Query).

-- 1. Event State (single-row table for the active private event)
create table if not exists public.event_state (
  id integer primary key default 1 check (id = 1),
  accepting_requests boolean not null default true,
  queue_ending boolean not null default false,
  event_ended boolean not null default false,
  playback_status text not null default 'idle' check (playback_status in ('idle', 'playing', 'paused', 'transition')),
  current_item_id uuid null,
  playback_position_sec double precision not null default 0,
  updated_at timestamptz not null default now()
);

-- Seed the singleton row
insert into public.event_state (id)
values (1)
on conflict (id) do nothing;

-- 2. Queue Items (ordered playlist of YouTube & local video songs)
create table if not exists public.queue_items (
  id uuid primary key default gen_random_uuid(),
  singer_name text not null,
  song_title text not null,
  artist text not null default '',
  source_type text not null check (source_type in ('youtube', 'local')),
  youtube_video_id text null,
  youtube_url text null,
  local_file_id text null,
  local_file_name text null,
  artwork_url text null,
  position integer not null,
  status text not null default 'queued' check (status in ('queued', 'playing', 'completed', 'skipped')),
  created_at timestamptz not null default now()
);

create index if not exists queue_items_status_position_idx
  on public.queue_items (status, position);

-- 3. Guest Requests (incoming submissions from /request)
create table if not exists public.guest_requests (
  id uuid primary key default gen_random_uuid(),
  guest_name text not null,
  song_title text not null,
  artist text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  assigned_queue_item_id uuid null references public.queue_items(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists guest_requests_status_created_idx
  on public.guest_requests (status, created_at);

-- 4. Updated-at trigger for event_state
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists event_state_set_updated_at on public.event_state;
create trigger event_state_set_updated_at
  before update on public.event_state
  for each row
  execute function public.set_updated_at();

-- 5. Row Level Security (MVP private-event access via anon key)
-- Note: No user accounts/login per scope. Guests only insert into guest_requests
-- and read event_state; operator & display read/write all three tables.
alter table public.event_state enable row level security;
alter table public.queue_items enable row level security;
alter table public.guest_requests enable row level security;

drop policy if exists "Allow anon all on event_state" on public.event_state;
create policy "Allow anon all on event_state"
  on public.event_state for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon all on queue_items" on public.queue_items;
create policy "Allow anon all on queue_items"
  on public.queue_items for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon all on guest_requests" on public.guest_requests;
create policy "Allow anon all on guest_requests"
  on public.guest_requests for all
  to anon, authenticated
  using (true)
  with check (true);

-- 6. Enable Supabase Realtime on all 3 tables
alter publication supabase_realtime add table public.event_state;
alter publication supabase_realtime add table public.queue_items;
alter publication supabase_realtime add table public.guest_requests;

-- 7. Saved Default Karaoke Versions (Hot-Call presets synced across devices)
create table if not exists public.default_versions (
  id text primary key,
  song_title text not null,
  artist text not null default '',
  tag text null,
  video_id text not null,
  video_title text not null,
  channel_title text not null default '',
  thumbnail_url text not null default '',
  saved_at timestamptz not null default now()
);

alter table public.default_versions enable row level security;

drop policy if exists "Allow anon all on default_versions" on public.default_versions;
create policy "Allow anon all on default_versions"
  on public.default_versions for all
  to anon, authenticated
  using (true)
  with check (true);

alter publication supabase_realtime add table public.default_versions;
