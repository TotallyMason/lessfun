-- ===========================================================================
-- LessFun security and economy fixes — 2026-12-16
-- ---------------------------------------------------------------------------
-- Run this once in Supabase -> SQL Editor. It is safe to run more than once.
--
-- Fixes:
--   * site_settings can only be changed by the owner
--   * posts, replies and reactions can only be created by the signed-in user
--   * users can only edit/delete their own community rows (owner/admins can moderate)
--   * signup respects the registration_open site switch
--   * Milo bot replies and reactions go through rate-limited RPCs
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_normalize_username(p text)
returns text
language sql
immutable
as $$
    select trim(both ' _.,-!?' from lower(regexp_replace(coalesce(p, ''), '[\u200b\u200c\u200d\ufeff]', '', 'g')))
$$;

create or replace function public.lessfun_is_reserved_username(p text)
returns boolean
language sql
immutable
as $$
    select
        public.lessfun_normalize_username(p) = 'milo'
        or regexp_replace(public.lessfun_normalize_username(p), '[^a-z0-9]', '', 'g') = 'milo'
        or public.lessfun_normalize_username(p) like '%milo%'
$$;

create or replace function public.lessfun_is_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.users u
        where u.username = public.lessfun_current_user()
          and (
              u.username = 'TotallyMason'
              or coalesce(u.is_admin, false)
              or coalesce(u.admin_powers, '') ~ '(^|,)\s*(manage_posts|manage_replies|manage_community)\s*(,|$)'
          )
    )
$$;

revoke all on function public.lessfun_is_moderator() from public;
grant execute on function public.lessfun_is_moderator() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Signup respects registration_open
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_signup(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user  text := btrim(coalesce(p_username, ''));
    v_token text;
    v_row   public.users;
begin
    if length(v_user) < 3 or length(v_user) > 20 then
        return jsonb_build_object('ok', false, 'error', 'Username must be 3-20 characters.');
    end if;
    if v_user !~ '^[A-Za-z0-9_.-]+$' then
        return jsonb_build_object('ok', false, 'error', 'Username may only use letters, numbers, dot, dash and underscore.');
    end if;
    if public.lessfun_is_reserved_username(v_user) then
        return jsonb_build_object('ok', false, 'error', 'That username is reserved.');
    end if;
    if not coalesce((select registration_open from public.site_settings where id = 1), true) then
        return jsonb_build_object('ok', false, 'error', 'Registration is closed.');
    end if;
    if p_password is null or length(p_password) < 6 then
        return jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
    end if;
    if exists (select 1 from public.users where lower(username) = lower(v_user)) then
        return jsonb_build_object('ok', false, 'error', 'Username taken');
    end if;

    insert into public.users (username, banned, verified, is_bot)
    values (v_user, false, false, false)
    returning * into v_row;

    insert into public.user_secrets (username, password_hash)
    values (v_user, crypt(p_password, gen_salt('bf', 10)));

    insert into public.sessions (username) values (v_user) returning token into v_token;

    return jsonb_build_object('ok', true, 'token', v_token, 'user', public.lessfun_public_user(v_row));
end;
$$;

grant execute on function public.lessfun_signup(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Site settings: owner only writes
-- ---------------------------------------------------------------------------
drop policy if exists "lessfun_site_settings_insert" on public.site_settings;
create policy "lessfun_site_settings_insert"
    on public.site_settings for insert
    to anon, authenticated
    with check (public.lessfun_current_user() = 'TotallyMason');

drop policy if exists "lessfun_site_settings_update" on public.site_settings;
create policy "lessfun_site_settings_update"
    on public.site_settings for update
    to anon, authenticated
    using (public.lessfun_current_user() = 'TotallyMason')
    with check (public.lessfun_current_user() = 'TotallyMason');

drop policy if exists "lessfun_site_settings_delete" on public.site_settings;
create policy "lessfun_site_settings_delete"
    on public.site_settings for delete
    to anon, authenticated
    using (public.lessfun_current_user() = 'TotallyMason');

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
drop policy if exists "lessfun_posts_insert" on public.posts;
create policy "lessfun_posts_insert"
    on public.posts for insert
    to anon, authenticated
    with check (
        username = public.lessfun_current_user()
        and (
            coalesce((select community_open from public.site_settings where id = 1), true)
            or public.lessfun_current_user() = 'TotallyMason'
        )
    );

drop policy if exists "lessfun_posts_update" on public.posts;
create policy "lessfun_posts_update"
    on public.posts for update
    to anon, authenticated
    using (
        username = public.lessfun_current_user()
        or public.lessfun_is_moderator()
    )
    with check (
        username = public.lessfun_current_user()
        or public.lessfun_is_moderator()
    );

drop policy if exists "lessfun_posts_delete" on public.posts;
create policy "lessfun_posts_delete"
    on public.posts for delete
    to anon, authenticated
    using (
        username = public.lessfun_current_user()
        or public.lessfun_is_moderator()
    );

-- ---------------------------------------------------------------------------
-- Replies
-- ---------------------------------------------------------------------------
drop policy if exists "lessfun_post_replies_insert" on public.post_replies;
create policy "lessfun_post_replies_insert"
    on public.post_replies for insert
    to anon, authenticated
    with check (
        username = public.lessfun_current_user()
        and (
            coalesce((select community_open from public.site_settings where id = 1), true)
            or public.lessfun_current_user() = 'TotallyMason'
        )
    );

drop policy if exists "lessfun_post_replies_delete" on public.post_replies;
create policy "lessfun_post_replies_delete"
    on public.post_replies for delete
    to anon, authenticated
    using (
        username = public.lessfun_current_user()
        or public.lessfun_is_moderator()
    );

-- ---------------------------------------------------------------------------
-- Reactions
-- ---------------------------------------------------------------------------
drop policy if exists "lessfun_post_reactions_insert" on public.post_reactions;
create policy "lessfun_post_reactions_insert"
    on public.post_reactions for insert
    to anon, authenticated
    with check (
        username = public.lessfun_current_user()
        and (
            coalesce((select community_open from public.site_settings where id = 1), true)
            or public.lessfun_current_user() = 'TotallyMason'
        )
    );

drop policy if exists "lessfun_post_reactions_delete" on public.post_reactions;
create policy "lessfun_post_reactions_delete"
    on public.post_reactions for delete
    to anon, authenticated
    using (
        username = public.lessfun_current_user()
        or public.lessfun_is_moderator()
    );

drop policy if exists "lessfun_reply_reactions_insert" on public.reply_reactions;
create policy "lessfun_reply_reactions_insert"
    on public.reply_reactions for insert
    to anon, authenticated
    with check (
        username = public.lessfun_current_user()
        and (
            coalesce((select community_open from public.site_settings where id = 1), true)
            or public.lessfun_current_user() = 'TotallyMason'
        )
    );

drop policy if exists "lessfun_reply_reactions_delete" on public.reply_reactions;
create policy "lessfun_reply_reactions_delete"
    on public.reply_reactions for delete
    to anon, authenticated
    using (
        username = public.lessfun_current_user()
        or public.lessfun_is_moderator()
    );

-- ---------------------------------------------------------------------------
-- Milo bot RPCs
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_milo_react(p_post_id bigint, p_reaction text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_reaction text := coalesce(nullif(btrim(p_reaction), ''), '👋');
begin
    if not exists (select 1 from public.posts where id = p_post_id) then
        return jsonb_build_object('ok', false, 'error', 'Post not found.');
    end if;
    if length(v_reaction) > 16 then
        return jsonb_build_object('ok', false, 'error', 'Invalid reaction.');
    end if;
    if not public.lessfun_milo_bot_rate_check('reaction') then
        return jsonb_build_object('ok', false, 'error', 'Milo is busy.');
    end if;

    insert into public.post_reactions (post_id, username, reaction)
    values (p_post_id, 'Milo', v_reaction)
    on conflict (post_id, username, reaction) do nothing;

    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.lessfun_milo_reply(p_post_id bigint, p_content text, p_idempotency_key text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_id   bigint;
    v_text text := btrim(coalesce(p_content, ''));
begin
    if v_text = '' or length(v_text) > 20000 then
        return jsonb_build_object('ok', false, 'error', 'Invalid reply content.');
    end if;
    if not exists (select 1 from public.posts where id = p_post_id) then
        return jsonb_build_object('ok', false, 'error', 'Post not found.');
    end if;
    if not public.lessfun_milo_bot_rate_check('reply') then
        return jsonb_build_object('ok', false, 'error', 'Milo is busy.');
    end if;

    insert into public.post_replies (post_id, username, content, idempotency_key)
    values (p_post_id, 'Milo', v_text, nullif(btrim(coalesce(p_idempotency_key, '')), ''))
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

grant execute on function public.lessfun_milo_react(bigint, text) to anon, authenticated;
grant execute on function public.lessfun_milo_reply(bigint, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
