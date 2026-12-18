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
        if new.is_admin is distinct from old.is_admin
        or new.developer is distinct from old.developer
        or new.admin_powers is distinct from old.admin_powers
        or new.banned is distinct from old.banned then
            raise exception 'You are not allowed to change that account field.';
        end if;
        if new.username is distinct from old.username
           and coalesce(current_setting('lessfun.allow_username_change', true), '') is distinct from '1' then
            raise exception 'You are not allowed to change that account field.';
        end if;
    end if;

    if new.username is distinct from old.username and public.lessfun_is_reserved_username(new.username) then
        raise exception 'That username is reserved.';
    end if;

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