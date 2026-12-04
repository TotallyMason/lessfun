-- ===========================================================================
-- LessFun: remove throwaway verification accounts
-- ---------------------------------------------------------------------------
-- These were created only to test the phase 1-3 security work. They have no
-- real players. Run once in the Supabase SQL Editor; it is safe to re-run.
-- ===========================================================================

begin;

create temp table __lessfun_test_users (username text primary key) on commit drop;
insert into __lessfun_test_users (username) values
    ('__lftest_263396'),
    ('__lfecon_264284'),
    ('__lfecon_b_264284'),
    ('__lfbuy_265068'),
    ('__lfbuy_b_265068');

delete from public.coin_gifts
where sender in (select username from __lessfun_test_users)
   or recipient in (select username from __lessfun_test_users);

delete from public.wallet_award_log
where username in (select username from __lessfun_test_users);

delete from public.wallet_items
where username in (select username from __lessfun_test_users);

delete from public.wallets
where username in (select username from __lessfun_test_users);

delete from public.sessions
where username in (select username from __lessfun_test_users);

delete from public.user_secrets
where username in (select username from __lessfun_test_users);

delete from public.users
where username in (select username from __lessfun_test_users);

commit;
