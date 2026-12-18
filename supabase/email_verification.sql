alter table public.users add column if not exists email text;

create unique index if not exists lessfun_users_email_lower_uidx
    on public.users (lower(email)) where email is not null;

create or replace function public.lessfun_signup(p_username text, p_password text, p_email text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user  text := btrim(coalesce(p_username, ''));
    v_email text := lower(btrim(coalesce(p_email, '')));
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

    if v_email <> '' then
        if v_email !~ '^[^@]+@[^@]+\.[^@]+$' then
            return jsonb_build_object('ok', false, 'error', 'Invalid email address.');
        end if;
        if not exists (select 1 from auth.users where lower(email) = v_email and email_confirmed_at is not null) then
            return jsonb_build_object('ok', false, 'error', 'Email not verified.');
        end if;
        if exists (select 1 from public.users where lower(email) = v_email) then
            return jsonb_build_object('ok', false, 'error', 'Email already used.');
        end if;
    end if;

    insert into public.users (username, banned, verified, is_bot, email)
    values (v_user, false, (v_email <> ''), false, nullif(v_email, ''))
    returning * into v_row;

    insert into public.user_secrets (username, password_hash)
    values (v_user, crypt(p_password, gen_salt('bf', 10)));

    insert into public.sessions (username) values (v_user) returning token into v_token;

    return jsonb_build_object('ok', true, 'token', v_token, 'user', public.lessfun_public_user(v_row));
end;
$$;

grant execute on function public.lessfun_signup(text, text, text) to anon, authenticated;