-- LessFun RLS hardening
-- Run after global.sql. Tightens write access.

-- Generic: drop permissive public write policies on key tables.
do $$
declare t text;
begin
  for t in select unnest(array['posts','post_replies','post_reactions','reply_reactions','scores','wallets','wallet_items','friendships','direct_messages','coin_gifts','user_presence','site_settings','shorts','users']) loop
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
  end loop;
end $$;

-- Posts
create policy posts_insert_self on public.posts for insert with check (username = (select lessfun_current_user()));
create policy posts_update_self on public.posts for update using (username = (select lessfun_current_user())) with check (username = (select lessfun_current_user()));
create policy posts_delete_self_or_owner on public.posts for delete using (username = (select lessfun_current_user()) or (select lessfun_current_user()) = 'TotallyMason');

-- Scores
create policy scores_insert_self on public.scores for insert with check (username = (select lessfun_current_user()));
create policy scores_delete_owner on public.scores for delete using ((select lessfun_current_user()) = 'TotallyMason');

-- Wallets
create policy wallets_insert_self on public.wallets for insert with check (username = (select lessfun_current_user()) or (select lessfun_current_user()) = 'TotallyMason');
create policy wallets_update_self_or_owner on public.wallets for update using (username = (select lessfun_current_user()) or (select lessfun_current_user()) = 'TotallyMason') with check (username = (select lessfun_current_user()) or (select lessfun_current_user()) = 'TotallyMason');
create policy wallets_delete_owner on public.wallets for delete using ((select lessfun_current_user()) = 'TotallyMason');

-- Wallet items
create policy wallet_items_insert_self on public.wallet_items for insert with check (username = (select lessfun_current_user()) or (select lessfun_current_user()) = 'TotallyMason');
create policy wallet_items_delete_self_or_owner on public.wallet_items for delete using (username = (select lessfun_current_user()) or (select lessfun_current_user()) = 'TotallyMason');

-- Site settings: only owner writes
create policy site_settings_write_owner on public.site_settings for all using ((select lessfun_current_user()) = 'TotallyMason') with check ((select lessfun_current_user()) = 'TotallyMason');

-- User presence: self only
create policy user_presence_write_self on public.user_presence for all using (username = (select lessfun_current_user())) with check (username = (select lessfun_current_user()));

-- Shorts: owner only insert
create policy shorts_insert_owner on public.shorts for insert with check ((select lessfun_current_user()) = 'TotallyMason');
create policy shorts_delete_owner on public.shorts for delete using ((select lessfun_current_user()) = 'TotallyMason');
