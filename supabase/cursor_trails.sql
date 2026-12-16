-- Add cursor trails to the server item catalogue.
-- Run this once in the Supabase SQL editor after server_purchases.sql.
begin;

insert into public.store_items (item_id, kind, name, price, active) values
    ('cursor_none', 'cosmetic', 'No Trail', 0, true),
    ('cursor_spark', 'cosmetic', 'Spark Trail', 300, true),
    ('cursor_neon', 'cosmetic', 'Neon Trail', 600, true),
    ('cursor_rose', 'cosmetic', 'Rose Trail', 700, true),
    ('cursor_fire', 'cosmetic', 'Fire Trail', 800, true),
    ('cursor_ice', 'cosmetic', 'Ice Trail', 800, true),
    ('cursor_rainbow', 'cosmetic', 'Rainbow Trail', 1500, true)
on conflict (item_id) do update
    set kind = excluded.kind,
        name = excluded.name,
        price = excluded.price,
        active = true;

commit;
