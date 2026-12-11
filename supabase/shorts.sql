-- ============================================================
-- LessFun Shorts System - Supabase Setup
-- Run this in Supabase SQL Editor (Dashboard > SQL Editor)
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLE: shorts
-- ------------------------------------------------------------
create table if not exists public.shorts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade,
    title text,
    description text,
    video_url text not null,
    thumbnail_url text,
    duration_seconds int,
    width int,
    height int,
    game_id int default 0,
    tags text[] default '{}',
    created_at timestamptz default now(),
    plays int default 0
);

-- Indexes
create index if not exists shorts_user_id_idx on public.shorts (user_id);
create index if not exists shorts_created_at_idx on public.shorts (created_at desc);
create index if not exists shorts_game_id_idx on public.shorts (game_id);

-- ------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (RLS)
-- ------------------------------------------------------------
alter table public.shorts enable row level security;

-- Anyone can view shorts
create policy "Public read access"
    on public.shorts
    for select
    using (true);

-- Authenticated users can insert
create policy "Authenticated insert"
    on public.shorts
    for insert
    with check (auth.role() = 'authenticated');

-- Owners can update their own shorts
create policy "Owner update"
    on public.shorts
    for update
    using (auth.uid() = user_id);

-- Owners can delete their own shorts
create policy "Owner delete"
    on public.shorts
    for delete
    using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- 3. STORAGE BUCKET: shorts
-- ------------------------------------------------------------
-- Create the bucket (public = true for video playback)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'shorts',
    'shorts',
    true,
    104857600,  -- 100MB
    array['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------
-- 4. STORAGE POLICIES
-- ------------------------------------------------------------
-- Public read access for video playback
create policy "Public read shorts videos"
    on storage.objects
    for select
    using (bucket_id = 'shorts');

-- Authenticated users can upload
create policy "Authenticated upload shorts"
    on storage.objects
    for insert
    with check (
        bucket_id = 'shorts'
        and auth.role() = 'authenticated'
    );

-- Owners can update their own videos
create policy "Owner update shorts"
    on storage.objects
    for update
    using (
        bucket_id = 'shorts'
        and auth.uid() = owner
    );

-- Owners can delete their own videos
create policy "Owner delete shorts"
    on storage.objects
    for delete
    using (
        bucket_id = 'shorts'
        and auth.uid() = owner
    );

-- ------------------------------------------------------------
-- 5. HELPER FUNCTION: Increment play count
-- ------------------------------------------------------------
create or replace function increment_short_play(short_id uuid)
returns void
language plpgsql
security definer
as $$
begin
    update public.shorts
    set plays = plays + 1
    where id = short_id;
end;
$$;

-- ------------------------------------------------------------
-- 6. OPTIONAL: Trigger to update plays on video play event
-- (Call increment_short_play(short_id) from client when video starts)
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- VERIFICATION QUERIES (run after setup)
-- ------------------------------------------------------------
-- Check table exists
-- select * from public.shorts limit 1;

-- Check bucket exists
-- select * from storage.buckets where id = 'shorts';

-- Check policies
-- select * from pg_policies where tablename = 'shorts';
-- select * from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like '%shorts%';

-- ------------------------------------------------------------
-- NOTES
-- ------------------------------------------------------------
-- 1. Video playback uses the public URL from Supabase Storage
--    Format: https://<project>.supabase.co/storage/v1/object/public/shorts/<path>
--
-- 2. The client uploads to: storage.from('shorts').upload('<user_id>/<timestamp>.<ext>', file)
--
-- 3. Get public URL with: storage.from('shorts').getPublicUrl(path)
--
-- 4. To enable random ordering, add:
--    create extension if not exists pgcrypto;
--    create index shorts_random_idx on public.shorts using hash (id);
--    Then query with: order by gen_random_uuid()
--
-- 4. Max file size: 100MB (configured in bucket)
--    Allowed types: video/mp4, video/webm, video/quicktime, video/x-m4v