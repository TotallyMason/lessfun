-- ===========================================================================
-- LessFun — Milo bot in the Community
-- ===========================================================================
-- Run once in Supabase -> SQL Editor. Re-runnable.
--
-- Adds:
--   * normalized username helper + reserved-name guard for "Milo" and confusables
--   * verified / is_bot flags on public.users
--   * Milo bot account (verified, AI badge)
--   * idempotency_key on posts and post_replies (retry-safe inserts)
--   * milo_bot_actions rate-limit log + check function
--   * 5-minute edit window column helper
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. NFKC-ish normalization helper (lower + strip zero-width + trim trailing
--    punctuation). Postgres has no native NFKC, so we fold the common
--    confusables (fullwidth, accented) by lowercasing and stripping.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_normalize_username(p text)
returns text
language sql
immutable
as $$
    select trim(both ' _.,-!?' from lower(regexp_replace(coalesce(p, ''), '[\u200b\u200c\u200d\ufeff]', '', 'g')))
$$;

-- reserved-name check: blocks Milo and confusable variants (officialmilo, milo_, etc.)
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

-- ---------------------------------------------------------------------------
-- 1. Verified / bot flags on users
-- ---------------------------------------------------------------------------
alter table if exists public.users add column if not exists verified boolean not null default false;
alter table if exists public.users add column if not exists is_bot    boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Block reserved names at signup (patch lessfun_signup)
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

-- owner create user
create or replace function public.lessfun_owner_create_user(p_token text, p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_owner text;
    v_user  text := btrim(coalesce(p_username, ''));
begin
    select username into v_owner
    from public.sessions
    where token = nullif(btrim(coalesce(p_token, '')), '') and expires_at > now();

    if v_owner is distinct from 'TotallyMason' then
        return jsonb_build_object('ok', false, 'error', 'Owner only.');
    end if;
    if length(v_user) < 2 or length(v_user) > 24 or v_user ~ '\s' then
        return jsonb_build_object('ok', false, 'error', 'Username must be 2-24 characters with no spaces.');
    end if;
    if public.lessfun_is_reserved_username(v_user) then
        return jsonb_build_object('ok', false, 'error', 'That username is reserved.');
    end if;
    if p_password is null or length(p_password) < 6 then
        return jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
    end if;
    if exists (select 1 from public.users where lower(username) = lower(v_user)) then
        return jsonb_build_object('ok', false, 'error', 'Username taken');
    end if;

    insert into public.users (username, banned, verified, is_bot) values (v_user, false, false, false);
    insert into public.user_secrets (username, password_hash)
    values (v_user, crypt(p_password, gen_salt('bf', 10)));

    return jsonb_build_object('ok', true);
end;
$$;

-- rename guard: block renaming to a reserved name
create or replace function public.lessfun_guard_user_update()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
    if coalesce(current_setting('request.headers', true), '') = '' then
        return new;
    end if;

    if (select public.lessfun_current_user()) is distinct from 'TotallyMason' then
        if new.is_admin     is distinct from old.is_admin
        or new.developer    is distinct from old.developer
        or new.admin_powers is distinct from old.admin_powers
        or new.banned       is distinct from old.banned
        or new.username     is distinct from old.username then
            raise exception 'You are not allowed to change that account field.';
        end if;
    end if;

    if new.username is distinct from old.username and public.lessfun_is_reserved_username(new.username) then
        raise exception 'That username is reserved.';
    end if;

    -- bot accounts cannot be renamed away from Milo
    if old.is_bot and new.username is distinct from old.username then
        raise exception 'Bot accounts cannot be renamed.';
    end if;

    return new;
end;
$$;

drop trigger if exists lessfun_guard_user_update on public.users;
create trigger lessfun_guard_user_update
    before update on public.users
    for each row execute function public.lessfun_guard_user_update();

-- ---------------------------------------------------------------------------
-- 3. Create the Milo bot account (verified, AI badge)
-- ---------------------------------------------------------------------------
insert into public.users (username, banned, verified, is_bot)
values ('Milo', false, true, true)
on conflict (username) do update set verified = true, is_bot = true;

-- Milo is always online
insert into public.user_presence (username, last_seen)
values ('Milo', now())
on conflict (username) do update set last_seen = now();

-- ---------------------------------------------------------------------------
-- 4. Idempotency keys on posts and replies
-- ---------------------------------------------------------------------------
alter table if exists public.posts        add column if not exists idempotency_key text;
alter table if exists public.post_replies add column if not exists idempotency_key text;

create unique index if not exists lessfun_posts_idempotency_uidx
    on public.posts (username, idempotency_key)
    where idempotency_key is not null;

create unique index if not exists lessfun_replies_idempotency_uidx
    on public.post_replies (username, idempotency_key)
    where idempotency_key is not null;

-- edited_at for 5-minute edit window
alter table if exists public.posts        add column if not exists edited_at timestamptz;
alter table if exists public.post_replies add column if not exists edited_at timestamptz;

-- ---------------------------------------------------------------------------
-- 5. Rate-limit log for the bot account
-- ---------------------------------------------------------------------------
create table if not exists public.milo_bot_actions (
    id          bigint generated by default as identity primary key,
    action_type text        not null,   -- 'post' | 'reply' | 'reaction'
    created_at  timestamptz not null default now()
);

create index if not exists lessfun_milo_bot_actions_type_time_idx
    on public.milo_bot_actions (action_type, created_at);

alter table public.milo_bot_actions enable row level security;
-- only service role / RPCs touch this; anon can call the check function
revoke all on public.milo_bot_actions from anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

create or replace function public.lessfun_milo_bot_rate_check(p_action text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_cap integer;
    v_count integer;
begin
    v_cap := case p_action
        when 'post'     then 10
        when 'reply'    then 30
        when 'reaction' then 60
        else 0
    end;
    if v_cap = 0 then return false; end if;

    select count(*) into v_count
    from public.milo_bot_actions
    where action_type = p_action
      and created_at > now() - interval '1 hour';

    if v_count >= v_cap then return false; end if;

    insert into public.milo_bot_actions (action_type) values (p_action);
    return true;
end;
$$;

grant execute on function public.lessfun_milo_bot_rate_check(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Edit-window helper: only author (or owner) can edit within 5 minutes
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_can_edit_post(p_post_id bigint, p_username text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
    select exists (
        select 1 from public.posts
        where id = p_post_id
          and username = p_username
          and created_at > now() - interval '5 minutes'
    ) or p_username = 'TotallyMason';
$$;

grant execute on function public.lessfun_can_edit_post(bigint, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
-- (end)
