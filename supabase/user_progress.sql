-- LessFun — cross-device progress sync.
--
-- Run this once in the Supabase SQL editor:
--   Project -> SQL Editor -> New query -> paste -> Run
--
-- Stores a JSON blob of a signed-in user's local progress (best scores,
-- settings, recent games, season progress, etc.) keyed by username so it can
-- be restored on another device.

create table if not exists public.user_progress (
    username   text        primary key,
    data       jsonb       not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
);

alter table public.user_progress enable row level security;

drop policy if exists "lessfun_user_progress_read" on public.user_progress;
create policy "lessfun_user_progress_read"
    on public.user_progress for select
    using (true);

drop policy if exists "lessfun_user_progress_insert" on public.user_progress;
create policy "lessfun_user_progress_insert"
    on public.user_progress for insert
    with check (true);

drop policy if exists "lessfun_user_progress_update" on public.user_progress;
create policy "lessfun_user_progress_update"
    on public.user_progress for update
    using (true)
    with check (true);

drop policy if exists "lessfun_user_progress_delete" on public.user_progress;
create policy "lessfun_user_progress_delete"
    on public.user_progress for delete
    using (true);

grant select, insert, update, delete on public.user_progress to anon, authenticated;