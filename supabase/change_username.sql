-- LessFun change username.
-- Run in Supabase SQL editor after global.sql.

create or replace function public.lessfun_change_username(p_token text, p_new_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_token text := nullif(btrim(coalesce(p_token, '')), '');
    v_user  text;
    v_new   text := btrim(coalesce(p_new_username, ''));
    v_row   public.users;
    v_rec   record;
begin
    select username into v_user
    from public.sessions
    where token = v_token and expires_at > now();

    if v_user is null then
        return jsonb_build_object('ok', false, 'error', 'Not signed in.');
    end if;

    if length(v_new) < 3 or length(v_new) > 20 then
        return jsonb_build_object('ok', false, 'error', 'Username must be 3-20 characters.');
    end if;
    if v_new !~ '^[A-Za-z0-9_.-]+$' then
        return jsonb_build_object('ok', false, 'error', 'Username may only use letters, numbers, dot, dash and underscore.');
    end if;
    if public.lessfun_is_reserved_username(v_new) then
        return jsonb_build_object('ok', false, 'error', 'That username is reserved.');
    end if;
    if exists (select 1 from public.users where lower(username) = lower(v_new)) then
        return jsonb_build_object('ok', false, 'error', 'Username taken');
    end if;
    if lower(v_new) = lower(v_user) then
        select * into v_row from public.users where username = v_user;
        return jsonb_build_object('ok', true, 'user', public.lessfun_public_user(v_row));
    end if;

    -- Changing a username costs 10,000 Coins.
    if not exists (select 1 from public.wallets where username = v_user and shells >= 10000) then
        return jsonb_build_object('ok', false, 'error', 'You need 10,000 Coins to change your username.');
    end if;

    perform set_config('lessfun.internal_wallet_write', '1', true);
    update public.wallets
    set shells = shells - 10000,
        updated_at = now()
    where username = v_user
      and shells >= 10000;
    if not found then
        return jsonb_build_object('ok', false, 'error', 'You need 10,000 Coins to change your username.');
    end if;

    -- Allow this change through the user update guard.
    perform set_config('lessfun.allow_username_change', '1', true);

    -- Update the users row first so foreign keys can cascade.
    update public.users set username = v_new where username = v_user;

    -- Update any remaining tables that store a username column.
    for v_rec in
        select c.table_name
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema and t.table_name = c.table_name
        where c.table_schema = 'public'
          and c.column_name = 'username'
          and t.table_type = 'BASE TABLE'
          and c.table_name <> 'users'
    loop
        execute format('update public.%I set username = $1 where username = $2', v_rec.table_name)
            using v_new, v_user;
    end loop;

    select * into v_row from public.users where username = v_new;
    return jsonb_build_object('ok', true, 'user', public.lessfun_public_user(v_row));
end;
$$;

grant execute on function public.lessfun_change_username(text, text) to anon, authenticated;