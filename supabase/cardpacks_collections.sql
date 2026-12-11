-- LessFun — Card Packs album sync.
--
-- Run this once in the Supabase dashboard:
--   Project -> SQL Editor -> New query -> paste -> Run
--
-- Stores each signed-in player's cardpacks collection (owned cards, foils,
-- coins, packs opened) so it syncs across devices. Sync is blocked for
-- guests — they keep localStorage only.

create table if not exists public.cardpacks_collections (
    username    text        primary key,
    collection  jsonb       not null default '{}'::jsonb,
    updated_at  timestamptz not null default now()
);

alter table public.cardpacks_collections enable row level security;

drop policy if exists "lessfun_cardpacks_collections_read" on public.cardpacks_collections;
create policy "lessfun_cardpacks_collections_read"
    on public.cardpacks_collections for select
    using (true);

drop policy if exists "lessfun_cardpacks_collections_write" on public.cardpacks_collections;
create policy "lessfun_cardpacks_collections_write"
    on public.cardpacks_collections for all
    using (true)
    with check (true);

grant select, insert, update, delete on public.cardpacks_collections to anon, authenticated;
