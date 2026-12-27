-- LessFun — switch the community bot from Milo to Helios.
-- Run once in Supabase -> SQL Editor. Re-runnable.
-- New replies and reactions now post as Helios, and old Milo bot rows move to Helios.

begin;

create or replace function public.lessfun_is_reserved_username(p text)
returns boolean
language sql
immutable
as $$
    select
        public.lessfun_normalize_username(p) = 'milo'
        or regexp_replace(public.lessfun_normalize_username(p), '[^a-z0-9]', '', 'g') = 'milo'
        or public.lessfun_normalize_username(p) like '%milo%'
        or public.lessfun_normalize_username(p) = 'helios'
        or regexp_replace(public.lessfun_normalize_username(p), '[^a-z0-9]', '', 'g') = 'helios'
        or public.lessfun_normalize_username(p) like '%helios%'
$$;

alter table public.users disable trigger lessfun_guard_user_update;
update public.users
set username = 'Helios', banned = false, verified = true, is_bot = true
where username = 'Milo'
  and not exists (select 1 from public.users u where u.username = 'Helios');
alter table public.users enable trigger lessfun_guard_user_update;

insert into public.users (username, banned, verified, is_bot)
values ('Helios', false, true, true)
on conflict (username) do update set banned = false, verified = true, is_bot = true;

update public.posts set username = 'Helios' where username = 'Milo';
update public.post_replies set username = 'Helios' where username = 'Milo';

delete from public.post_reactions m
where m.username = 'Milo'
  and exists (
      select 1 from public.post_reactions h
      where h.username = 'Helios' and h.post_id = m.post_id and h.reaction = m.reaction
  );
update public.post_reactions set username = 'Helios' where username = 'Milo';

delete from public.reply_reactions m
where m.username = 'Milo'
  and exists (
      select 1 from public.reply_reactions h
      where h.username = 'Helios' and h.reply_id = m.reply_id and h.reaction = m.reaction
  );
update public.reply_reactions set username = 'Helios' where username = 'Milo';

update public.user_presence set username = 'Helios'
where username = 'Milo'
  and not exists (select 1 from public.user_presence p where p.username = 'Helios');
delete from public.user_presence where username = 'Milo';
insert into public.user_presence (username, last_seen)
values ('Helios', now())
on conflict (username) do update set last_seen = now();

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
        return jsonb_build_object('ok', false, 'error', 'Helios is busy.');
    end if;

    insert into public.post_reactions (post_id, username, reaction)
    values (p_post_id, 'Helios', v_reaction)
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
        return jsonb_build_object('ok', false, 'error', 'Helios is busy.');
    end if;

    insert into public.post_replies (post_id, username, content, idempotency_key)
    values (p_post_id, 'Helios', v_text, nullif(btrim(coalesce(p_idempotency_key, '')), ''))
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

grant execute on function public.lessfun_milo_react(bigint, text) to anon, authenticated;
grant execute on function public.lessfun_milo_reply(bigint, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
