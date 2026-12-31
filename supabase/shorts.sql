-- LessFun Shorts: vertical videos for the top-bar Shorts section.
-- Run this once in the Supabase SQL editor, then upload from Owner Console → Shorts.

create extension if not exists pgcrypto;

create table if not exists public.shorts (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    title text not null,
    caption text,
    video_path text not null,
    poster_path text,
    video_url text not null,
    poster_url text,
    duration numeric,
    likes integer not null default 0,
    created_by text not null default 'TotallyMason'
);

alter table public.shorts enable row level security;

grant select on public.shorts to anon, authenticated;
grant insert, delete on public.shorts to anon, authenticated;

drop policy if exists shorts_read on public.shorts;
create policy shorts_read on public.shorts for select using (true);

drop policy if exists shorts_insert_owner on public.shorts;
create policy shorts_insert_owner on public.shorts for insert to anon, authenticated
    with check ((select public.lessfun_current_user()) = 'TotallyMason');

drop policy if exists shorts_delete_owner on public.shorts;
create policy shorts_delete_owner on public.shorts for delete to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason');

-- Public bucket for video files and cover frames.
insert into storage.buckets (id, name, public, file_size_limit)
values ('shorts', 'shorts', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists shorts_storage_read on storage.objects;
create policy shorts_storage_read on storage.objects for select
    using (bucket_id = 'shorts');

drop policy if exists shorts_storage_insert_owner on storage.objects;
create policy shorts_storage_insert_owner on storage.objects for insert to anon, authenticated
    with check (bucket_id = 'shorts' and (select public.lessfun_current_user()) = 'TotallyMason');

drop policy if exists shorts_storage_delete_owner on storage.objects;
create policy shorts_storage_delete_owner on storage.objects for delete to anon, authenticated
    using (bucket_id = 'shorts' and (select public.lessfun_current_user()) = 'TotallyMason');
