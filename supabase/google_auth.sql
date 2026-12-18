-- LessFun Google sign-in bridge.
-- Run this in the Supabase SQL editor after global.sql.
-- Requires Google provider enabled in Supabase Auth and a Google client ID/secret.

create table if not exists public.oauth_accounts (
    provider            text not null,
    provider_user_id    text not null,
    username            text not null
                        references public.users(username)
                        on update cascade on delete cascade,
    created_at          timestamptz not null default now(),
    primary key (provider, provider_user_id)
);

alter table public.oauth_accounts enable row level security;
revoke all on public.oauth_accounts from anon, authenticated;

create or replace function public.lessfun_google_signin()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_uid   text := auth.uid()::text;
    v_jwt   jsonb := auth.jwt();
    v_email text := nullif(btrim(coalesce(v_jwt ->> 'email', '')), '');
    v_name  text := nullif(btrim(coalesce(v_jwt ->> 'name', v_jwt ->> 'full_name', '')), '');
    v_base  text;
    v_username text;
    v_row   public.users;
    v_token text;
    v_i     integer := 0;
begin
    if v_uid is null then
        return jsonb_build_object('ok', false, 'error', 'Not signed in with Google.');
    end if;

    select u.* into v_row
    from public.oauth_accounts o
    join public.users u on u.username = o.username
    where o.provider = 'google' and o.provider_user_id = v_uid;

    if found then
        if v_row.banned then
            return jsonb_build_object('ok', false, 'error', 'This account is banned.');
        end if;
        insert into public.sessions (username) values (v_row.username) returning token into v_token;
        return jsonb_build_object('ok', true, 'token', v_token, 'user', public.lessfun_public_user(v_row));
    end if;

    v_base := coalesce(v_name, split_part(coalesce(v_email, 'google_user'), '@', 1), 'google_user');
    v_base := regexp_replace(v_base, '[^A-Za-z0-9_.-]', '', 'g');
    if length(v_base) < 3 then
        v_base := 'user' || substr(v_uid, 1, 6);
    end if;
    if length(v_base) > 20 then
        v_base := substr(v_base, 1, 20);
    end if;

    v_username := v_base;
    while exists (select 1 from public.users where lower(username) = lower(v_username)) loop
        v_i := v_i + 1;
        v_username := substr(v_base, 1, greatest(1, 20 - length(v_i::text))) || v_i::text;
        if v_i > 9999 then
            return jsonb_build_object('ok', false, 'error', 'Could not create a unique username.');
        end if;
    end loop;

    insert into public.users (username, banned, verified, is_bot)
    values (v_username, false, true, false)
    returning * into v_row;

    insert into public.wallets (username) values (v_username)
    on conflict (username) do nothing;

    insert into public.oauth_accounts (provider, provider_user_id, username)
    values ('google', v_uid, v_username);

    insert into public.sessions (username) values (v_username) returning token into v_token;

    return jsonb_build_object('ok', true, 'token', v_token, 'user', public.lessfun_public_user(v_row));
end;
$$;

grant execute on function public.lessfun_google_signin() to authenticated;
