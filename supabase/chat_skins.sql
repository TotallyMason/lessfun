-- Add Milo chat skins to the server item catalogue.
-- Run this once in the Supabase SQL editor after server_purchases.sql.
begin;

insert into public.store_items (item_id, kind, name, price, active) values
    ('chat_classic', 'cosmetic', 'Classic Dark', 0, true),
    ('chat_aurora', 'cosmetic', 'Aurora Chat', 350, true),
    ('chat_sunset', 'cosmetic', 'Sunset Chat', 450, true),
    ('chat_ocean', 'cosmetic', 'Ocean Chat', 550, true),
    ('chat_lime', 'cosmetic', 'Lime Chat', 650, true),
    ('chat_rose', 'cosmetic', 'Rose Chat', 750, true),
    ('chat_gold', 'cosmetic', 'Gold Chat', 1000, true),
    ('chat_candy', 'cosmetic', 'Candy Chat', 1200, true),
    ('chat_cyber', 'cosmetic', 'Cyber Chat', 1600, true)
on conflict (item_id) do update
    set kind = excluded.kind,
        name = excluded.name,
        price = excluded.price,
        active = true;

commit;
