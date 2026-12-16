-- ===========================================================================
-- LessFun security hardening
-- ---------------------------------------------------------------------------
-- Fixes the beta's biggest holes:
--   * passwords move out of public.users into an unexposed table, hashed with
--     bcrypt (pgcrypto) instead of stored as plain text;
--   * sign-in/sign-up go through SECURITY DEFINER functions that return an
--     opaque session token;
--   * RLS on users/wallets/scores now requires that token (sent as the
--     x-lessfun-token header), so the public anon key can no longer read
--     passwords, take over accounts, or rewrite anyone's Coins/stats;
--   * owner-only writes are enforced in the database, not just the UI.
--
-- Run this once in Supabase -> SQL Editor. It is written to be re-runnable.
-- IMPORTANT: deploy the matching docs/app.js at the same time, and force a
-- password reset for any account whose old password was exposed.
-- ===========================================================================

begin;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 0. Preflight: unique usernames are required for the relationships below.
-- ---------------------------------------------------------------------------
do $$
begin
    if exists (
        select 1 from public.users
        group by lower(username)
        having count(*) > 1
    ) then
        raise exception 'Duplicate usernames (case-insensitive) exist in public.users. Resolve them, then re-run this migration.';
    end if;
end $$;

create unique index if not exists lessfun_users_username_uidx
    on public.users (username);
create unique index if not exists lessfun_users_username_lower_uidx
    on public.users (lower(username));

-- ---------------------------------------------------------------------------
-- 1. Secrets table — never exposed through the Data API.
-- ---------------------------------------------------------------------------
create table if not exists public.user_secrets (
    username      text primary key
                  references public.users(username) on update cascade on delete cascade,
    password_hash text        not null,
    updated_at    timestamptz not null default now()
);

alter table public.user_secrets enable row level security;
revoke all on public.user_secrets from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Opaque sessions (the browser stores only the token).
-- ---------------------------------------------------------------------------
create table if not exists public.sessions (
    token      text primary key default encode(gen_random_bytes(32), 'hex'),
    username   text        not null
               references public.users(username) on update cascade on delete cascade,
    created_at timestamptz not null default now(),
    last_seen  timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists lessfun_sessions_username_idx on public.sessions (username);
create index if not exists lessfun_sessions_expires_idx  on public.sessions (expires_at);

alter table public.sessions enable row level security;
revoke all on public.sessions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Sign-in throttling.
-- ---------------------------------------------------------------------------
create table if not exists public.auth_attempts (
    username     text primary key,
    attempts     integer     not null default 0,
    window_start timestamptz not null default now()
);

alter table public.auth_attempts enable row level security;
revoke all on public.auth_attempts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Migrate every existing plain-text password to bcrypt, then drop it.
-- ---------------------------------------------------------------------------
insert into public.user_secrets (username, password_hash)
select username, crypt(password, gen_salt('bf', 10))
from public.users
where password is not null
  and btrim(password) <> ''
on conflict (username) do nothing;

alter table public.users drop column if exists password;

-- ---------------------------------------------------------------------------
-- 5. Current user resolver — reads the session token from the request header.
--    Callable by anon because RLS policies need it; it can only reveal the
--    caller's own username.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_current_user()
returns text
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
    select s.username
    from public.sessions s
    join public.users u on u.username = s.username
    where s.token = nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-lessfun-token'
      and s.expires_at > now()
    limit 1
$$;

revoke all on function public.lessfun_current_user() from public;
grant execute on function public.lessfun_current_user() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Safe user shape returned to the browser.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_public_user(u public.users)
returns jsonb
language sql
stable
as $$
    select jsonb_build_object(
        'username',    u.username,
        'avatar',      coalesce(u.avatar, ''),
        'isAdmin',     coalesce(u.is_admin, false),
        'developer',   coalesce(u.developer, false),
        'adminPowers', coalesce(u.admin_powers, ''),
        'banned',      coalesce(u.banned, false)
    )
$$;

revoke all on function public.lessfun_public_user(public.users) from public;

-- ---------------------------------------------------------------------------
-- 7. Auth RPCs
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
    if not coalesce((select registration_open from public.site_settings where id = 1), true) then
        return jsonb_build_object('ok', false, 'error', 'Registration is closed.');
    end if;
    if p_password is null or length(p_password) < 6 then
        return jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
    end if;
    if exists (select 1 from public.users where lower(username) = lower(v_user)) then
        return jsonb_build_object('ok', false, 'error', 'Username taken');
    end if;

    insert into public.users (username, banned)
    values (v_user, false)
    returning * into v_row;

    insert into public.user_secrets (username, password_hash)
    values (v_user, crypt(p_password, gen_salt('bf', 10)));

    insert into public.sessions (username) values (v_user) returning token into v_token;

    return jsonb_build_object('ok', true, 'token', v_token, 'user', public.lessfun_public_user(v_row));
end;
$$;

create or replace function public.lessfun_signin(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user     text := btrim(coalesce(p_username, ''));
    v_row      public.users;
    v_hash     text;
    v_token    text;
    v_attempts integer;
    v_window   timestamptz;
begin
    if v_user = '' or p_password is null then
        return jsonb_build_object('ok', false, 'error', 'Invalid username or password');
    end if;

    select attempts, window_start into v_attempts, v_window
    from public.auth_attempts where username = lower(v_user);

    if found and v_window > now() - interval '15 minutes' and v_attempts >= 10 then
        return jsonb_build_object('ok', false, 'error', 'Too many sign-in attempts. Try again in a few minutes.');
    end if;

    select * into v_row
    from public.users
    where lower(username) = lower(v_user)
    limit 1;

    if not found then
        insert into public.auth_attempts (username, attempts, window_start)
        values (lower(v_user), 1, now())
        on conflict (username) do update set
            attempts = case when auth_attempts.window_start < now() - interval '15 minutes'
                            then 1 else auth_attempts.attempts + 1 end,
            window_start = case when auth_attempts.window_start < now() - interval '15 minutes'
                                then now() else auth_attempts.window_start end;
        return jsonb_build_object('ok', false, 'error', 'Invalid username or password');
    end if;

    select password_hash into v_hash
    from public.user_secrets where username = v_row.username;

    if v_hash is null or crypt(p_password, v_hash) is distinct from v_hash then
        insert into public.auth_attempts (username, attempts, window_start)
        values (lower(v_user), 1, now())
        on conflict (username) do update set
            attempts = case when auth_attempts.window_start < now() - interval '15 minutes'
                            then 1 else auth_attempts.attempts + 1 end,
            window_start = case when auth_attempts.window_start < now() - interval '15 minutes'
                                then now() else auth_attempts.window_start end;
        return jsonb_build_object('ok', false, 'error', 'Invalid username or password');
    end if;

    if coalesce(v_row.banned, false) then
        return jsonb_build_object('ok', false, 'error', 'This account has been banned.');
    end if;

    delete from public.auth_attempts where username = lower(v_user);

    insert into public.sessions (username) values (v_row.username) returning token into v_token;

    return jsonb_build_object('ok', true, 'token', v_token, 'user', public.lessfun_public_user(v_row));
end;
$$;

create or replace function public.lessfun_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_token text := nullif(btrim(coalesce(p_token, '')), '');
    v_row   public.users;
begin
    if v_token is null then
        return jsonb_build_object('ok', false);
    end if;

    select u.* into v_row
    from public.sessions s
    join public.users u on u.username = s.username
    where s.token = v_token
      and s.expires_at > now();

    if not found then
        return jsonb_build_object('ok', false);
    end if;

    update public.sessions set last_seen = now() where token = v_token;

    return jsonb_build_object('ok', true, 'user', public.lessfun_public_user(v_row));
end;
$$;

create or replace function public.lessfun_logout(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
    delete from public.sessions where token = nullif(btrim(coalesce(p_token, '')), '');
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.lessfun_change_password(p_token text, p_old text, p_new text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_token text := nullif(btrim(coalesce(p_token, '')), '');
    v_user  text;
    v_hash  text;
begin
    if p_new is null or length(p_new) < 6 then
        return jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
    end if;

    select username into v_user
    from public.sessions
    where token = v_token and expires_at > now();

    if v_user is null then
        return jsonb_build_object('ok', false, 'error', 'Not signed in.');
    end if;

    select password_hash into v_hash from public.user_secrets where username = v_user;

    if v_hash is null or crypt(p_old, v_hash) is distinct from v_hash then
        return jsonb_build_object('ok', false, 'error', 'Current password is wrong.');
    end if;

    update public.user_secrets
    set password_hash = crypt(p_new, gen_salt('bf', 10)), updated_at = now()
    where username = v_user;

    delete from public.sessions where username = v_user and token is distinct from v_token;

    return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Owner RPCs (password + account creation live in the secret table)
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_owner_reset_password(p_token text, p_username text, p_new text)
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
    if p_new is null or length(p_new) < 6 then
        return jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
    end if;
    if not exists (select 1 from public.users where username = v_user) then
        return jsonb_build_object('ok', false, 'error', 'No such account.');
    end if;

    insert into public.user_secrets (username, password_hash)
    values (v_user, crypt(p_new, gen_salt('bf', 10)))
    on conflict (username) do update
        set password_hash = excluded.password_hash, updated_at = now();

    delete from public.sessions where username = v_user;

    return jsonb_build_object('ok', true);
end;
$$;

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
    if p_password is null or length(p_password) < 6 then
        return jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
    end if;
    if exists (select 1 from public.users where lower(username) = lower(v_user)) then
        return jsonb_build_object('ok', false, 'error', 'Username taken');
    end if;

    insert into public.users (username, banned) values (v_user, false);
    insert into public.user_secrets (username, password_hash)
    values (v_user, crypt(p_password, gen_salt('bf', 10)));

    return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.lessfun_signup(text, text)                to anon, authenticated;
grant execute on function public.lessfun_signin(text, text)                to anon, authenticated;
grant execute on function public.lessfun_session(text)                     to anon, authenticated;
grant execute on function public.lessfun_logout(text)                      to anon, authenticated;
grant execute on function public.lessfun_change_password(text, text, text) to anon, authenticated;
grant execute on function public.lessfun_owner_reset_password(text, text, text) to anon, authenticated;
grant execute on function public.lessfun_owner_create_user(text, text, text)    to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9. Row Level Security — replace the `using (true)` write policies.
-- ---------------------------------------------------------------------------
alter table public.users    enable row level security;
alter table public.wallets  enable row level security;
alter table public.scores   enable row level security;

-- Users ---------------------------------------------------------------------
drop policy if exists "lessfun_users_read"        on public.users;
drop policy if exists "lessfun_users_insert"      on public.users;
drop policy if exists "lessfun_users_update"      on public.users;
drop policy if exists "lessfun_users_delete"      on public.users;

drop policy if exists "lessfun_users_select_v2"   on public.users;
drop policy if exists "lessfun_users_update_self" on public.users;
drop policy if exists "lessfun_users_update_owner" on public.users;
drop policy if exists "lessfun_users_delete_owner" on public.users;

create policy "lessfun_users_select_v2"
    on public.users for select
    to anon, authenticated
    using (true);

create policy "lessfun_users_update_self"
    on public.users for update
    to anon, authenticated
    using (username = (select public.lessfun_current_user()))
    with check (username = (select public.lessfun_current_user()));

create policy "lessfun_users_update_owner"
    on public.users for update
    to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason')
    with check ((select public.lessfun_current_user()) = 'TotallyMason');

create policy "lessfun_users_delete_owner"
    on public.users for delete
    to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason');

-- No INSERT policy: accounts are created by lessfun_signup / owner RPC only.

-- Wallets -------------------------------------------------------------------
drop policy if exists "lessfun_wallets_read"        on public.wallets;
drop policy if exists "lessfun_wallets_insert"      on public.wallets;
drop policy if exists "lessfun_wallets_update"      on public.wallets;
drop policy if exists "lessfun_wallets_delete"      on public.wallets;

drop policy if exists "lessfun_wallets_select_v2"   on public.wallets;
drop policy if exists "lessfun_wallets_insert_self" on public.wallets;
drop policy if exists "lessfun_wallets_update_self" on public.wallets;
drop policy if exists "lessfun_wallets_insert_owner" on public.wallets;
drop policy if exists "lessfun_wallets_update_owner" on public.wallets;
drop policy if exists "lessfun_wallets_delete_owner" on public.wallets;

create policy "lessfun_wallets_select_v2"
    on public.wallets for select
    to anon, authenticated
    using (true);

create policy "lessfun_wallets_insert_self"
    on public.wallets for insert
    to anon, authenticated
    with check (username = (select public.lessfun_current_user()));

create policy "lessfun_wallets_update_self"
    on public.wallets for update
    to anon, authenticated
    using (username = (select public.lessfun_current_user()))
    with check (username = (select public.lessfun_current_user()));

create policy "lessfun_wallets_insert_owner"
    on public.wallets for insert
    to anon, authenticated
    with check ((select public.lessfun_current_user()) = 'TotallyMason');

create policy "lessfun_wallets_update_owner"
    on public.wallets for update
    to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason')
    with check ((select public.lessfun_current_user()) = 'TotallyMason');

create policy "lessfun_wallets_delete_owner"
    on public.wallets for delete
    to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason');

-- Scores --------------------------------------------------------------------
drop policy if exists "lessfun_scores_read"          on public.scores;
drop policy if exists "lessfun_scores_insert"        on public.scores;
drop policy if exists "lessfun_scores_delete"        on public.scores;

drop policy if exists "lessfun_scores_select_v2"     on public.scores;
drop policy if exists "lessfun_scores_insert_self"   on public.scores;
drop policy if exists "lessfun_scores_delete_owner"  on public.scores;

create policy "lessfun_scores_select_v2"
    on public.scores for select
    to anon, authenticated
    using (true);

create policy "lessfun_scores_insert_self"
    on public.scores for insert
    to anon, authenticated
    with check (username = (select public.lessfun_current_user()));

create policy "lessfun_scores_delete_owner"
    on public.scores for delete
    to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason');

-- Keep the DML grants that RLS still needs, but accounts are only created by
-- the SECURITY DEFINER signup/owner functions.
revoke insert on public.users from anon, authenticated;
grant select, update, delete on public.users   to anon, authenticated;
grant select, insert, update, delete on public.wallets to anon, authenticated;
grant select, insert, delete         on public.scores  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Block privilege escalation on self-service user updates.
--     Requests from the dashboard/CLI (no request.headers) are allowed.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_guard_user_update()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
    if coalesce(current_setting('request.headers', true), '') = '' then
        return new; -- SQL editor / service context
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
    return new;
end;
$$;

drop trigger if exists lessfun_guard_user_update on public.users;
create trigger lessfun_guard_user_update
    before update on public.users
    for each row execute function public.lessfun_guard_user_update();

-- ---------------------------------------------------------------------------
-- 11. Hygiene
-- ---------------------------------------------------------------------------
delete from public.sessions where expires_at < now();

-- Tell PostgREST to pick up the new schema immediately.
notify pgrst, 'reload schema';

commit;
