-- LessFun Leaderboards + referral sign-up bonus.
-- Run in Supabase SQL editor after global.sql.

-- 1. Referral reward rule: 200 Coins for a new account that used an invite link.
insert into public.economy_rules (source, max_per_call, cooldown_seconds, daily_cap)
values ('referral', 200, 0, 200)
on conflict (source) do update
    set max_per_call = excluded.max_per_call,
        cooldown_seconds = excluded.cooldown_seconds,
        daily_cap = excluded.daily_cap;

-- 2. lessfun_signup gains an optional p_ref referral code.
--    A new account with a non-empty code (not its own username) starts with
--    100 + 200 = 300 Coins and logs the bonus under the 'referral' source.
drop function if exists public.lessfun_signup(text, text);

create or replace function public.lessfun_signup(p_username text, p_password text, p_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user  text := btrim(coalesce(p_username, ''));
    v_ref   text := left(btrim(coalesce(p_ref, '')), 40);
    v_token text;
    v_row   public.users;
    v_bonus integer := 0;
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
    if p_password is null or length(p_password) < 1 then
        return jsonb_build_object('ok', false, 'error', 'Password must not be empty.');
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

    if v_ref <> '' and lower(v_ref) <> lower(v_user) then
        v_bonus := 200;
        perform set_config('lessfun.internal_wallet_write', '1', true);

        insert into public.wallets (username, shells, total_earned)
        values (v_user, 100 + v_bonus, v_bonus)
        on conflict (username) do update
            set shells = public.wallets.shells + v_bonus,
                total_earned = public.wallets.total_earned + v_bonus,
                updated_at = now();

        insert into public.wallet_award_log (username, source, amount)
        values (v_user, 'referral', v_bonus);
    end if;

    return jsonb_build_object(
        'ok', true,
        'token', v_token,
        'user', public.lessfun_public_user(v_row),
        'referralBonus', v_bonus
    );
end;
$$;

grant execute on function public.lessfun_signup(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
