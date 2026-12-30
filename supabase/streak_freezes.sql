-- LessFun Streak Freeze: buy for 500 Coins in the Store.
-- One freeze covers one missed day and keeps the daily streak.

alter table public.wallets
    add column if not exists streak_freezes integer not null default 0 check (streak_freezes >= 0);

alter table public.wallets
    add column if not exists streak_freeze_used_day date;

notify pgrst, 'reload schema';
