-- ===========================================================================
-- LessFun server-owned purchases (phase 3)
-- ---------------------------------------------------------------------------
-- Until now a player could edit wallets.inventory / wallets.equipped and give
-- themselves every cosmetic and car. This migration makes ownership a server
-- fact:
--
--   * store_items   — the authoritative id/price catalogue (generated from the
--                     client's COSMETICS and CAR_CATALOG, so prices match).
--   * wallet_items  — which account owns which item, written only by the buy
--                     and cookie-box RPCs.
--   * lessfun_buy   — checks the server price, debits atomically, records
--                     ownership, and credits the owner's cut.
--   * lessfun_sell  — refunds half the server price only for items that were
--                     bought (not cookie-box freebies) and removes ownership.
--   * lessfun_cookie_box — grants one unowned cosmetic, non-sellable.
--
-- Existing inventory/cars are backfilled into wallet_items first, so nobody
-- loses what they already own. Run after economy_guards.sql. Re-runnable.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Optional wallet columns (wallet_sync.sql may not have been applied).
-- ---------------------------------------------------------------------------
alter table public.wallets add column if not exists cars jsonb not null default '[]'::jsonb;
alter table public.wallets add column if not exists equipped_car text;
alter table public.wallets add column if not exists achievements jsonb not null default '[]'::jsonb;
alter table public.wallets add column if not exists stats jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- 1. Catalogue
-- ---------------------------------------------------------------------------
create table if not exists public.store_items (
    item_id    text primary key,
    kind       text    not null check (kind in ('cosmetic', 'car')),
    name       text    not null default '',
    price      integer not null check (price >= 0),
    active     boolean not null default true,
    created_at timestamptz not null default now()
);

alter table public.store_items enable row level security;
revoke all on public.store_items from anon, authenticated;

-- Generated from docs/app.js (COSMETICS + CAR_CATALOG). If those catalogues
-- change, regenerate this block so server prices stay in sync.
insert into public.store_items (item_id, kind, name, price) values
    ('theme_aurora', 'cosmetic', 'Aurora Glass', 0),
    ('theme_sunset', 'cosmetic', 'Sunset Drive', 500),
    ('theme_ocean', 'cosmetic', 'Ocean Signal', 650),
    ('theme_lime', 'cosmetic', 'Lime Circuit', 800),
    ('theme_rose', 'cosmetic', 'Rose Quartz', 950),
    ('theme_mono', 'cosmetic', 'Monochrome', 1200),
    ('theme_gold', 'cosmetic', 'Gold Coast', 1800),
    ('frame_none', 'cosmetic', 'No Frame', 0),
    ('frame_gold', 'cosmetic', 'Gold Ring', 600),
    ('frame_cyan', 'cosmetic', 'Cyan Pulse', 750),
    ('frame_rose', 'cosmetic', 'Rose Halo', 850),
    ('frame_lime', 'cosmetic', 'Lime Halo', 900),
    ('frame_rainbow', 'cosmetic', 'Prism Ring', 1600),
    ('chat_classic', 'cosmetic', 'Classic Dark', 0),
    ('chat_aurora', 'cosmetic', 'Aurora Chat', 350),
    ('chat_sunset', 'cosmetic', 'Sunset Chat', 450),
    ('chat_ocean', 'cosmetic', 'Ocean Chat', 550),
    ('chat_lime', 'cosmetic', 'Lime Chat', 650),
    ('chat_rose', 'cosmetic', 'Rose Chat', 750),
    ('chat_gold', 'cosmetic', 'Gold Chat', 1000),
    ('chat_candy', 'cosmetic', 'Candy Chat', 1200),
    ('chat_cyber', 'cosmetic', 'Cyber Chat', 1600),
    ('cursor_none', 'cosmetic', 'No Trail', 0),
    ('cursor_spark', 'cosmetic', 'Spark Trail', 300),
    ('cursor_neon', 'cosmetic', 'Neon Trail', 600),
    ('cursor_rose', 'cosmetic', 'Rose Trail', 700),
    ('cursor_fire', 'cosmetic', 'Fire Trail', 800),
    ('cursor_ice', 'cosmetic', 'Ice Trail', 800),
    ('cursor_rainbow', 'cosmetic', 'Rainbow Trail', 1500),
    ('paint_rust', 'cosmetic', 'Rust Bucket', 0),
    ('paint_coral', 'cosmetic', 'Coral Cruiser', 0),
    ('paint_sunset', 'cosmetic', 'Sunset Amber', 250),
    ('paint_lagoon', 'cosmetic', 'Lagoon Teal', 350),
    ('paint_grape', 'cosmetic', 'Grape Soda', 500),
    ('paint_midnight', 'cosmetic', 'Midnight', 650),
    ('paint_gold', 'cosmetic', 'Gold Rush', 1200),
    ('paint_rose', 'cosmetic', 'Rosé Rush', 700),
    ('paint_ocean', 'cosmetic', 'Deep Ocean', 750),
    ('paint_ember', 'cosmetic', 'Ember', 800),
    ('paint_pearl', 'cosmetic', 'Pearl White', 950),
    ('paint_royal', 'cosmetic', 'Royal Purple', 1100),
    ('paint_chrome', 'cosmetic', 'Chrome', 1600),
    ('paint_neon', 'cosmetic', 'Neon Lime', 1800),
    ('paint_toxic', 'cosmetic', 'Toxic Green', 2000),
    ('paint_copper', 'cosmetic', 'Copper Coast', 320),
    ('paint_sky', 'cosmetic', 'Sky Blue', 420),
    ('paint_mint', 'cosmetic', 'Mint Cream', 480),
    ('paint_cherry', 'cosmetic', 'Cherry Red', 620),
    ('paint_lavender', 'cosmetic', 'Lavender Haze', 760),
    ('paint_stealth', 'cosmetic', 'Stealth Grey', 1450),
    ('body_classic', 'cosmetic', 'Classic Cruiser', 0),
    ('body_buggy', 'cosmetic', 'Dune Buggy', 350),
    ('body_wagon', 'cosmetic', 'Surf Wagon', 450),
    ('body_truck', 'cosmetic', 'Beach Truck', 600),
    ('body_racer', 'cosmetic', 'Track Racer', 850),
    ('body_van', 'cosmetic', 'Camper Van', 900),
    ('body_roadster', 'cosmetic', 'Open Roadster', 1000),
    ('body_muscle', 'cosmetic', 'Muscle Car', 1150),
    ('body_limo', 'cosmetic', 'Stretch Limo', 1300),
    ('body_cyber', 'cosmetic', 'Cyber Wedge', 1500),
    ('body_retro', 'cosmetic', 'Retro Fin', 1650),
    ('body_taxi', 'cosmetic', 'Coast Taxi', 1800),
    ('body_monster', 'cosmetic', 'Monster Truck', 2200),
    ('body_phantom', 'cosmetic', 'Phantom GT', 2800),
    ('body_f1', 'cosmetic', 'F1 Open-Wheel', 4500),
    ('body_bus', 'cosmetic', 'City Bus', 2600),
    ('body_beater', 'cosmetic', 'Free Beater', 0),
    ('body_offroad', 'cosmetic', 'Off-Road Rig', 2400),
    ('body_gt', 'cosmetic', 'GT3 Coupe', 3600),
    ('body_super', 'cosmetic', 'Supercar', 5200),
    ('engine_stock', 'cosmetic', 'Stock Engine', 0),
    ('engine_v8', 'cosmetic', 'Chrome V8', 500),
    ('engine_turbo', 'cosmetic', 'Turbo Spool', 650),
    ('engine_electric', 'cosmetic', 'Electric Core', 800),
    ('engine_diesel', 'cosmetic', 'Diesel Stack', 900),
    ('engine_twin', 'cosmetic', 'Twin Side Pipes', 1100),
    ('engine_hybrid', 'cosmetic', 'Hybrid Drive', 1250),
    ('engine_jet', 'cosmetic', 'Jet Turbine', 1600),
    ('engine_rocket', 'cosmetic', 'Rocket Pack', 1900),
    ('engine_quantum', 'cosmetic', 'Quantum Core', 2400),
    ('engine_solar', 'cosmetic', 'Solar Sail', 2700),
    ('engine_nitro', 'cosmetic', 'Nitro Burner', 3200),
    ('engine_hyper', 'cosmetic', 'Hyper V12', 3800),
    ('engine_fusion', 'cosmetic', 'Fusion Reactor', 4600),
    ('engine_lawnmower', 'cosmetic', 'Free Lawnmower', 0),
    ('engine_v16', 'cosmetic', 'V16 Titan', 3600),
    ('engine_plasma', 'cosmetic', 'Plasma Drive', 5200),
    ('aero_stock', 'cosmetic', 'Stock Aero', 0),
    ('aero_splitter', 'cosmetic', 'Carbon Splitter', 700),
    ('aero_wing', 'cosmetic', 'GT Rear Wing', 1100),
    ('aero_diffuser', 'cosmetic', 'Rear Diffuser', 1500),
    ('aero_active', 'cosmetic', 'Active Aero Pack', 2800),
    ('aero_broken', 'cosmetic', 'Free Broken Wing', 0),
    ('aero_gt3', 'cosmetic', 'GT3 Aero', 2200),
    ('aero_ground', 'cosmetic', 'Ground Effect', 3000),
    ('kit_stock', 'cosmetic', 'Stock Body', 0),
    ('kit_widebody', 'cosmetic', 'Widebody Kit', 900),
    ('kit_track', 'cosmetic', 'Track Kit', 1600),
    ('kit_rally', 'cosmetic', 'Rally Kit', 2100),
    ('kit_hyper', 'cosmetic', 'Hyper Kit', 3200),
    ('kit_rust', 'cosmetic', 'Free Rust Kit', 0),
    ('kit_gt3', 'cosmetic', 'GT3 Kit', 2400),
    ('kit_offroad', 'cosmetic', 'Off-Road Kit', 2600),
    ('board_teal', 'cosmetic', 'Teal Board', 0),
    ('board_flame', 'cosmetic', 'Flame Board', 300),
    ('board_ice', 'cosmetic', 'Ice Board', 450),
    ('board_rainbow', 'cosmetic', 'Rainbow Board', 900),
    ('board_void', 'cosmetic', 'Void Board', 1500),
    ('board_sunset', 'cosmetic', 'Sunset Board', 500),
    ('board_mint', 'cosmetic', 'Mint Board', 550),
    ('board_tiger', 'cosmetic', 'Tiger Board', 800),
    ('board_pearl', 'cosmetic', 'Pearl Board', 1100),
    ('board_galaxy', 'cosmetic', 'Galaxy Board', 1300),
    ('board_lava', 'cosmetic', 'Lava Board', 1400),
    ('board_candy', 'cosmetic', 'Candy Stripe', 620),
    ('board_neon', 'cosmetic', 'Neon Fin', 780),
    ('board_sakura', 'cosmetic', 'Sakura Board', 880),
    ('board_storm', 'cosmetic', 'Storm Rider', 1250),
    ('wheel_stock', 'cosmetic', 'Stock Wheels', 0),
    ('wheel_white', 'cosmetic', 'White Walls', 450),
    ('wheel_gold', 'cosmetic', 'Gold Rims', 500),
    ('wheel_teal', 'cosmetic', 'Teal Rims', 550),
    ('wheel_red', 'cosmetic', 'Red Rims', 600),
    ('wheel_chrome', 'cosmetic', 'Chrome Rims', 700),
    ('wheel_violet', 'cosmetic', 'Violet Rims', 800),
    ('wheel_black', 'cosmetic', 'Blackout Rims', 300),
    ('wheel_blue', 'cosmetic', 'Ocean Rims', 620),
    ('wheel_orange', 'cosmetic', 'Sunset Rims', 680),
    ('wheel_rose', 'cosmetic', 'Rose Rims', 760),
    ('wheel_hologram', 'cosmetic', 'Hologram Rims', 1500),
    ('trail_none', 'cosmetic', 'No Trail', 0),
    ('trail_flame', 'cosmetic', 'Flame Trail', 450),
    ('trail_ice', 'cosmetic', 'Ice Trail', 550),
    ('trail_toxic', 'cosmetic', 'Toxic Trail', 650),
    ('trail_royal', 'cosmetic', 'Royal Trail', 750),
    ('trail_gold', 'cosmetic', 'Gold Trail', 1000),
    ('trail_rainbow', 'cosmetic', 'Rainbow Trail', 1400),
    ('trail_cyan', 'cosmetic', 'Cyan Streak', 520),
    ('trail_pink', 'cosmetic', 'Pink Streak', 620),
    ('trail_violet', 'cosmetic', 'Violet Streak', 820),
    ('trail_ember', 'cosmetic', 'Ember Streak', 980),
    ('trail_starlight', 'cosmetic', 'Starlight Trail', 1700),
    ('umbrella_classic', 'cosmetic', 'Classic Mix', 0),
    ('umbrella_coral', 'cosmetic', 'Coral Beach', 300),
    ('umbrella_yellow', 'cosmetic', 'Sunny Beach', 300),
    ('umbrella_mint', 'cosmetic', 'Mint Beach', 350),
    ('umbrella_ocean', 'cosmetic', 'Ocean Beach', 400),
    ('umbrella_rainbow', 'cosmetic', 'Rainbow Beach', 900),
    ('umbrella_pink', 'cosmetic', 'Pink Sands', 340),
    ('umbrella_lime', 'cosmetic', 'Lime Shore', 420),
    ('umbrella_purple', 'cosmetic', 'Purple Tide', 470),
    ('umbrella_sunset', 'cosmetic', 'Sunset Stripes', 720),
    ('umbrella_teal', 'cosmetic', 'Teal Tide', 440),
    ('umbrella_cream', 'cosmetic', 'Cream Sands', 400),
    ('theme_crimson', 'cosmetic', 'Crimson Rush', 1400),
    ('theme_forest', 'cosmetic', 'Forest Trail', 1250),
    ('theme_candy', 'cosmetic', 'Candy Shop', 1600),
    ('theme_noir', 'cosmetic', 'Noir Film', 2000),
    ('theme_cyber', 'cosmetic', 'Cyberdeck', 2400),
    ('theme_christmas', 'cosmetic', 'Christmas Event', 0),
    ('frame_snow', 'cosmetic', 'Snow Ring', 0),
    ('frame_emerald', 'cosmetic', 'Emerald Ring', 900),
    ('frame_ruby', 'cosmetic', 'Ruby Ring', 1100),
    ('frame_ocean', 'cosmetic', 'Ocean Ring', 1000),
    ('frame_fire', 'cosmetic', 'Fire Ring', 1500),
    ('frame_galaxy', 'cosmetic', 'Galaxy Ring', 2200),
    ('paint_candy', 'cosmetic', 'Candy Apple', 450),
    ('paint_forest', 'cosmetic', 'Forest Green', 400),
    ('paint_ice', 'cosmetic', 'Ice Blue', 520),
    ('paint_sand', 'cosmetic', 'Desert Sand', 380),
    ('paint_plum', 'cosmetic', 'Plum Crazy', 480),
    ('paint_electric', 'cosmetic', 'Electric Lime', 700),
    ('board_carbon', 'cosmetic', 'Carbon Deck', 500),
    ('board_gold', 'cosmetic', 'Gold Deck', 900),
    ('board_reef', 'cosmetic', 'Reef Deck', 650),
    ('trail_sunset', 'cosmetic', 'Sunset Trail', 700),
    ('trail_electric', 'cosmetic', 'Electric Trail', 760),
    ('trail_blood', 'cosmetic', 'Blood Trail', 860),
    ('paint_candycane', 'cosmetic', 'Candy Cane', 350),
    ('paint_holly', 'cosmetic', 'Holly Green', 400),
    ('paint_snowfall', 'cosmetic', 'Snowfall White', 550),
    ('paint_elf', 'cosmetic', 'Elf Green', 650),
    ('paint_goldstar', 'cosmetic', 'Gold Star', 900),
    ('wheel_candy', 'cosmetic', 'Candy Rims', 450),
    ('wheel_holly', 'cosmetic', 'Holly Rims', 500),
    ('wheel_snow', 'cosmetic', 'Snow Rims', 550),
    ('trail_snowfall', 'cosmetic', 'Snowfall Trail', 600),
    ('trail_candycane', 'cosmetic', 'Candy Cane Trail', 700),
    ('board_santa', 'cosmetic', 'Santa Board', 800),
    ('umbrella_candy', 'cosmetic', 'Candy Cane Umbrella', 500),
    ('car_santa', 'car', 'North Pole Santa''s Sleigh', 0),
    ('car_001', 'car', 'BMW M3 Competition', 31300),
    ('car_002', 'car', 'BMW M5 CS', 36500),
    ('car_003', 'car', 'BMW M2', 28600),
    ('car_004', 'car', 'BMW M4 CSL', 33700),
    ('car_005', 'car', 'BMW M8 Competition', 36100),
    ('car_006', 'car', 'BMW i4 M50', 24800),
    ('car_007', 'car', 'BMW i7 M70', 30100),
    ('car_008', 'car', 'BMW X5 M Competition', 32700),
    ('car_009', 'car', 'BMW XM Label', 35800),
    ('car_010', 'car', 'BMW Z4 M40i', 22900),
    ('car_011', 'car', 'Tesla Model S Plaid', 48000),
    ('car_012', 'car', 'Tesla Model 3 Performance', 28700),
    ('car_013', 'car', 'Tesla Model X Plaid', 40500),
    ('car_014', 'car', 'Tesla Model Y Performance', 25800),
    ('car_015', 'car', 'Tesla Cybertruck Cyberbeast', 31500),
    ('car_016', 'car', 'Toyota GR Supra', 23600),
    ('car_017', 'car', 'Toyota GR86', 14700),
    ('car_018', 'car', 'Toyota GR Corolla', 18500),
    ('car_019', 'car', 'Toyota GR Yaris', 17800),
    ('car_020', 'car', 'Toyota Land Cruiser', 11300),
    ('car_021', 'car', 'Toyota Tundra TRD Pro', 13100),
    ('car_022', 'car', 'Toyota Camry TRD', 16000),
    ('car_023', 'car', 'Toyota Prius', 8800),
    ('car_024', 'car', 'Toyota 2000GT', 11000),
    ('car_025', 'car', 'Porsche 911 GT3 RS', 32900),
    ('car_026', 'car', 'Porsche 911 Turbo S', 40100),
    ('car_027', 'car', 'Porsche 718 Cayman GT4 RS', 34100),
    ('car_028', 'car', 'Porsche Taycan Turbo S', 34300),
    ('car_029', 'car', 'Porsche Panamera Turbo S', 37100),
    ('car_030', 'car', 'Porsche 918 Spyder', 47300),
    ('car_031', 'car', 'Porsche Carrera GT', 37600),
    ('car_032', 'car', 'Porsche Macan GTS', 26500),
    ('car_033', 'car', 'Porsche Cayenne Turbo GT', 35600),
    ('car_034', 'car', 'Ferrari SF90 Stradale', 48700),
    ('car_035', 'car', 'Ferrari 296 GTB', 43400),
    ('car_036', 'car', 'Ferrari F8 Tributo', 42300),
    ('car_037', 'car', 'Ferrari 812 Competizione', 44800),
    ('car_038', 'car', 'Ferrari Roma', 37200),
    ('car_039', 'car', 'Ferrari Portofino M', 37000),
    ('car_040', 'car', 'Ferrari LaFerrari', 49000),
    ('car_041', 'car', 'Ferrari Enzo', 42000),
    ('car_042', 'car', 'Ferrari F40', 34000),
    ('car_043', 'car', 'Lamborghini Revuelto', 50300),
    ('car_044', 'car', 'Lamborghini Huracan STO', 37200),
    ('car_045', 'car', 'Lamborghini Aventador SVJ', 45000),
    ('car_046', 'car', 'Lamborghini Urus Performante', 36500),
    ('car_047', 'car', 'Lamborghini Gallardo LP570', 36900),
    ('car_048', 'car', 'Lamborghini Murcielago LP670', 40800),
    ('car_049', 'car', 'Lamborghini Countach LP5000', 28700),
    ('car_050', 'car', 'McLaren 765LT', 42500),
    ('car_051', 'car', 'McLaren 720S', 42500),
    ('car_052', 'car', 'McLaren Artura', 40200),
    ('car_053', 'car', 'McLaren Senna', 43600),
    ('car_054', 'car', 'McLaren P1', 47800),
    ('car_055', 'car', 'McLaren F1', 46200),
    ('car_056', 'car', 'McLaren 750S', 42100),
    ('car_057', 'car', 'Audi RS3', 28600),
    ('car_058', 'car', 'Audi RS6 Avant', 35300),
    ('car_059', 'car', 'Audi R8 V10 Performance', 38600),
    ('car_060', 'car', 'Audi TT RS', 27500),
    ('car_061', 'car', 'Audi e-tron GT RS', 29900),
    ('car_062', 'car', 'Audi RS7 Sportback', 35600),
    ('car_063', 'car', 'Audi RS Q8', 34400),
    ('car_064', 'car', 'Audi Quattro Sport', 20700),
    ('car_065', 'car', 'Mercedes-AMG GT Black Series', 40300),
    ('car_066', 'car', 'Mercedes-AMG One', 51400),
    ('car_067', 'car', 'Mercedes-AMG C63', 33700),
    ('car_068', 'car', 'Mercedes-AMG E63', 33400),
    ('car_069', 'car', 'Mercedes-AMG G63', 24000),
    ('car_070', 'car', 'Mercedes-AMG SL63', 35600),
    ('car_071', 'car', 'Mercedes-AMG SLS', 35100),
    ('car_072', 'car', 'Mercedes-Benz 300SL Gullwing', 16500),
    ('car_073', 'car', 'Mercedes-AMG GT 63 S', 37300),
    ('car_074', 'car', 'Nissan GT-R Nismo', 39400),
    ('car_075', 'car', 'Nissan Z Performance', 23100),
    ('car_076', 'car', 'Nissan Silvia S15', 16300),
    ('car_077', 'car', 'Nissan Skyline R34 GT-R', 24900),
    ('car_078', 'car', 'Nissan 370Z Nismo', 21800),
    ('car_079', 'car', 'Nissan Leaf e+', 7600),
    ('car_080', 'car', 'Nissan Ariya e-4orce', 17700),
    ('car_081', 'car', 'Nissan Patrol Nismo', 17600),
    ('car_082', 'car', 'Honda Civic Type R', 23300),
    ('car_083', 'car', 'Honda NSX Type S', 36100),
    ('car_084', 'car', 'Honda S2000', 18400),
    ('car_085', 'car', 'Honda Integra Type R', 14500),
    ('car_086', 'car', 'Honda Accord Sport', 11700),
    ('car_087', 'car', 'Honda CR-V', 9500),
    ('car_088', 'car', 'Ford Mustang GT', 27200),
    ('car_089', 'car', 'Ford Mustang Shelby GT500', 36700),
    ('car_090', 'car', 'Ford GT', 41600),
    ('car_091', 'car', 'Ford F-150 Raptor R', 24900),
    ('car_092', 'car', 'Ford Bronco Raptor', 15100),
    ('car_093', 'car', 'Ford Focus RS', 23600),
    ('car_094', 'car', 'Ford Fiesta ST', 14100),
    ('car_095', 'car', 'Ford GT40', 22100),
    ('car_096', 'car', 'Ford Escort RS Cosworth', 16200),
    ('car_097', 'car', 'Chevrolet Corvette Z06', 37700),
    ('car_098', 'car', 'Chevrolet Corvette ZR1', 55200),
    ('car_099', 'car', 'Chevrolet Camaro ZL1', 37600),
    ('car_100', 'car', 'Chevrolet Camaro SS', 26700),
    ('car_101', 'car', 'Chevrolet Silverado ZR2', 13300),
    ('car_102', 'car', 'Chevrolet Bolt EV', 9200),
    ('car_103', 'car', 'Chevrolet Blazer EV SS', 24200),
    ('car_104', 'car', 'Chevrolet C8 Stingray', 34500),
    ('car_105', 'car', 'Dodge Challenger Hellcat', 39100),
    ('car_106', 'car', 'Dodge Charger SRT Hellcat', 38500),
    ('car_107', 'car', 'Dodge Viper ACR', 33900),
    ('car_108', 'car', 'Dodge Hornet R/T', 14500),
    ('car_109', 'car', 'Dodge Durango SRT Hellcat', 35500),
    ('car_110', 'car', 'Subaru WRX STI', 21300),
    ('car_111', 'car', 'Subaru WRX', 17500),
    ('car_112', 'car', 'Subaru BRZ', 14700),
    ('car_113', 'car', 'Subaru Forester', 9200),
    ('car_114', 'car', 'Subaru Impreza 22B STi', 20700),
    ('car_115', 'car', 'Mitsubishi Lancer Evo X', 20200),
    ('car_116', 'car', 'Mitsubishi Lancer Evo IX', 20800),
    ('car_117', 'car', 'Mitsubishi Eclipse GSX', 15500),
    ('car_118', 'car', 'Mitsubishi Pajero Evolution', 13900),
    ('car_119', 'car', 'Mazda MX-5 Miata', 13900),
    ('car_120', 'car', 'Mazda RX-7 Spirit R', 20800),
    ('car_121', 'car', 'Mazda RX-8', 15900),
    ('car_122', 'car', 'Mazda Mazda3 Turbo', 15000),
    ('car_123', 'car', 'Mazda CX-5', 12500),
    ('car_124', 'car', 'Hyundai i30 N', 19200),
    ('car_125', 'car', 'Hyundai Veloster N', 18900),
    ('car_126', 'car', 'Hyundai Ioniq 5 N', 31000),
    ('car_127', 'car', 'Hyundai Elantra N', 19300),
    ('car_128', 'car', 'Kia Stinger GT', 24300),
    ('car_129', 'car', 'Kia EV6 GT', 29500),
    ('car_130', 'car', 'Kia Telluride', 13200),
    ('car_131', 'car', 'Kia Sportage', 10300),
    ('car_132', 'car', 'Volkswagen Golf R', 21200),
    ('car_133', 'car', 'Volkswagen Golf GTI', 18100),
    ('car_134', 'car', 'Volkswagen ID.4 GTX', 13300),
    ('car_135', 'car', 'Volkswagen Arteon R', 20400),
    ('car_136', 'car', 'Volkswagen Beetle RSi', 14300),
    ('car_137', 'car', 'Volvo S60 Polestar', 24300),
    ('car_138', 'car', 'Volvo XC90 Recharge', 16800),
    ('car_139', 'car', 'Volvo 240 Turbo', 10400),
    ('car_140', 'car', 'Jaguar F-Type R', 33800),
    ('car_141', 'car', 'Jaguar XJ220', 39000),
    ('car_142', 'car', 'Jaguar I-Pace', 18300),
    ('car_143', 'car', 'Aston Martin Valkyrie', 53600),
    ('car_144', 'car', 'Aston Martin DBS Superleggera', 42000),
    ('car_145', 'car', 'Aston Martin Vantage', 38700),
    ('car_146', 'car', 'Aston Martin DB5', 15300),
    ('car_147', 'car', 'Aston Martin Vulcan', 44100),
    ('car_148', 'car', 'Bentley Continental GT Speed', 39600),
    ('car_149', 'car', 'Bentley Bentayga Speed', 35100),
    ('car_150', 'car', 'Bentley Speed 8', 39600),
    ('car_151', 'car', 'Rolls-Royce Phantom', 25600),
    ('car_152', 'car', 'Rolls-Royce Ghost Black Badge', 27100),
    ('car_153', 'car', 'Rolls-Royce Cullinan', 25900),
    ('car_154', 'car', 'Lotus Emira V6', 27900),
    ('car_155', 'car', 'Lotus Evija', 71200),
    ('car_156', 'car', 'Lotus Elise', 18200),
    ('car_157', 'car', 'Lotus Exige Cup 430', 30100),
    ('car_158', 'car', 'Bugatti Chiron Super Sport', 74700),
    ('car_159', 'car', 'Bugatti Veyron 16.4', 57900),
    ('car_160', 'car', 'Bugatti Bolide', 66800),
    ('car_161', 'car', 'Koenigsegg Jesko Absolut', 81400),
    ('car_162', 'car', 'Koenigsegg Regera', 67400),
    ('car_163', 'car', 'Koenigsegg Agera RS', 66500),
    ('car_164', 'car', 'Pagani Huayra BC', 49800),
    ('car_165', 'car', 'Pagani Zonda R', 47800),
    ('car_166', 'car', 'Rimac Nevera', 79200),
    ('car_167', 'car', 'Rimac Concept One', 55600),
    ('car_168', 'car', 'Lucid Air Sapphire', 53700),
    ('car_169', 'car', 'Lucid Air Grand Touring', 36400),
    ('car_170', 'car', 'Rivian R1T Quad', 30800),
    ('car_171', 'car', 'Rivian R1S Quad', 30800),
    ('car_172', 'car', 'Jeep Wrangler Rubicon 392', 18300),
    ('car_173', 'car', 'Jeep Grand Cherokee Trackhawk', 35400),
    ('car_174', 'car', 'Jeep Gladiator Mojave', 10400),
    ('car_175', 'car', 'Land Rover Defender V8', 24000),
    ('car_176', 'car', 'Land Rover Range Rover Sport SVR', 32200),
    ('car_177', 'car', 'Land Rover Discovery', 15200),
    ('car_178', 'car', 'Mini Cooper JCW GP', 21800),
    ('car_179', 'car', 'Mini Countryman JCW', 20700),
    ('car_180', 'car', 'Peugeot 208 GTi', 14200),
    ('car_181', 'car', 'Peugeot 205 GTi', 9800),
    ('car_182', 'car', 'Renault Megane RS Trophy', 21000),
    ('car_183', 'car', 'Renault Clio Williams', 10800),
    ('car_184', 'car', 'Alfa Romeo Giulia GTAm', 33800),
    ('car_185', 'car', 'Alfa Romeo 4C', 21100),
    ('car_186', 'car', 'Alfa Romeo 8C Competizione', 29200),
    ('car_187', 'car', 'Maserati MC20', 38700),
    ('car_188', 'car', 'Maserati Ghibli Trofeo', 36800),
    ('car_189', 'car', 'Lexus LFA', 36000),
    ('car_190', 'car', 'Lexus IS 500 F Sport', 23800),
    ('car_191', 'car', 'Lexus RC F', 27000),
    ('car_192', 'car', 'Acura NSX Type S', 36100),
    ('car_193', 'car', 'Acura Integra Type S', 20500),
    ('car_194', 'car', 'Infiniti Q60 Red Sport', 23100),
    ('car_195', 'car', 'Infiniti Q50 Red Sport', 22800),
    ('car_196', 'car', 'Cadillac CT5-V Blackwing', 38200),
    ('car_197', 'car', 'Cadillac Escalade-V', 24500),
    ('car_198', 'car', 'Cadillac Celestiq', 25700),
    ('car_199', 'car', 'Shelby Cobra 427', 27500),
    ('car_200', 'car', 'Shelby GT500 Super Snake', 42000),
    ('car_201', 'car', 'BMW M3 CS', 26000),
    ('car_202', 'car', 'BMW M4 GTS', 23300),
    ('car_203', 'car', 'BMW M6 Gran Coupe', 29100),
    ('car_204', 'car', 'BMW X3 M Competition', 20200),
    ('car_205', 'car', 'BMW i5 M60', 28600),
    ('car_206', 'car', 'Tesla Model S Long Range', 32900),
    ('car_207', 'car', 'Tesla Model 3 Long Range', 18600),
    ('car_208', 'car', 'Tesla Model X Long Range', 28900),
    ('car_209', 'car', 'Tesla Model Y Long Range', 14700),
    ('car_210', 'car', 'Tesla Roadster 2', 51800),
    ('car_211', 'car', 'Toyota Supra 2.0', 12600),
    ('car_212', 'car', 'Toyota Celica GT-Four', 12600),
    ('car_213', 'car', 'Toyota MR2 Turbo', 12300),
    ('car_214', 'car', 'Toyota Hilux GR Sport', 8600),
    ('car_215', 'car', 'Toyota bZ4X', 8300),
    ('car_216', 'car', 'Porsche 911 Carrera S', 20800),
    ('car_217', 'car', 'Porsche 911 GT2 RS', 34600),
    ('car_218', 'car', 'Porsche 718 Boxster GTS', 18600),
    ('car_219', 'car', 'Porsche Cayman S', 18600),
    ('car_220', 'car', 'Porsche 959', 20800),
    ('car_221', 'car', 'Ferrari 488 Pista', 35200),
    ('car_222', 'car', 'Ferrari 599 GTO', 32500),
    ('car_223', 'car', 'Ferrari 360 Challenge', 19300),
    ('car_224', 'car', 'Ferrari California T', 26600),
    ('car_225', 'car', 'Ferrari 12Cilindri', 41300),
    ('car_226', 'car', 'Lamborghini Huracan Performante', 30800),
    ('car_227', 'car', 'Lamborghini Aventador SV', 36900),
    ('car_228', 'car', 'Lamborghini Diablo SV', 25400),
    ('car_229', 'car', 'Lamborghini Urus S', 28300),
    ('car_230', 'car', 'Lamborghini Sesto Elemento', 27400),
    ('car_231', 'car', 'McLaren 570S', 27100),
    ('car_232', 'car', 'McLaren 600LT', 28600),
    ('car_233', 'car', 'McLaren 675LT', 32600),
    ('car_234', 'car', 'McLaren Speedtail', 53700),
    ('car_235', 'car', 'McLaren Sabre', 41400),
    ('car_236', 'car', 'Audi RS4 Avant', 20800),
    ('car_237', 'car', 'Audi RS5 Sportback', 20800),
    ('car_238', 'car', 'Audi S8', 27100),
    ('car_239', 'car', 'Audi R8 GT', 29300),
    ('car_240', 'car', 'Audi RS e-tron GT', 31100),
    ('car_241', 'car', 'Mercedes-AMG A45 S', 19500),
    ('car_242', 'car', 'Mercedes-AMG CLA45 S', 19500),
    ('car_243', 'car', 'Mercedes-AMG GT R', 27800),
    ('car_244', 'car', 'Mercedes-AMG S63', 39700),
    ('car_245', 'car', 'Mercedes-AMG GLC63', 28900),
    ('car_246', 'car', 'Mercedes-Benz 190E 2.5-16', 11700),
    ('car_247', 'car', 'Mercedes-Benz 560SEC', 14300),
    ('car_248', 'car', 'Mercedes-Benz E500', 15200),
    ('car_249', 'car', 'Mercedes-Benz SL55', 23300),
    ('car_250', 'car', 'Mercedes-Benz G500', 16100),
    ('car_251', 'car', 'Nissan 300ZX Twin Turbo', 14600),
    ('car_252', 'car', 'Nissan Pulsar GTI-R', 11600),
    ('car_253', 'car', 'Nissan Stagea 260RS', 13500),
    ('car_254', 'car', 'Nissan Titan Pro-4X', 15500),
    ('car_255', 'car', 'Nissan Sakura', 8300),
    ('car_256', 'car', 'Honda Civic Si', 10500),
    ('car_257', 'car', 'Honda Prelude Type SH', 11300),
    ('car_258', 'car', 'Honda Accord Type R', 11300),
    ('car_259', 'car', 'Honda Fit RS', 7100),
    ('car_260', 'car', 'Honda Passport TrailSport', 10900),
    ('car_261', 'car', 'Ford Mustang Mach 1', 22200),
    ('car_262', 'car', 'Ford Focus ST', 13700),
    ('car_263', 'car', 'Ford Puma ST', 10300),
    ('car_264', 'car', 'Ford Ranger Raptor', 15600),
    ('car_265', 'car', 'Ford Capri RS', 8500),
    ('car_266', 'car', 'Chevrolet Camaro 1LE', 21300),
    ('car_267', 'car', 'Chevrolet Corvette Grand Sport', 21600),
    ('car_268', 'car', 'Chevrolet C10 Restomod', 20000),
    ('car_269', 'car', 'Chevrolet Tahoe RST', 16200),
    ('car_270', 'car', 'Chevrolet Cruze Diesel', 8000),
    ('car_271', 'car', 'Dodge Challenger R/T', 17700),
    ('car_272', 'car', 'Dodge Charger Scat Pack', 23000),
    ('car_273', 'car', 'Dodge Dart SRT4', 9900),
    ('car_274', 'car', 'Dodge Neon SRT-4', 11700),
    ('car_275', 'car', 'Dodge Magnum SRT8', 19900),
    ('car_276', 'car', 'Subaru Legacy GT', 12900),
    ('car_277', 'car', 'Subaru Outback Wilderness', 9900),
    ('car_278', 'car', 'Subaru Crosstrek Wilderness', 7100),
    ('car_279', 'car', 'Subaru BRZ tS', 11600),
    ('car_280', 'car', 'Subaru SVX', 11700),
    ('car_281', 'car', 'Mitsubishi Galant VR-4', 13700),
    ('car_282', 'car', 'Mitsubishi Starion ESI-R', 9900),
    ('car_283', 'car', 'Mitsubishi 3000GT VR-4', 15300),
    ('car_284', 'car', 'Mitsubishi Outlander PHEV', 9400),
    ('car_285', 'car', 'Mitsubishi Mirage Ralliart', 5700),
    ('car_286', 'car', 'Mazda MX-5 RF', 9700),
    ('car_287', 'car', 'Mazda Mazdaspeed3', 13100),
    ('car_288', 'car', 'Mazda RX-3', 6900),
    ('car_289', 'car', 'Mazda CX-60', 12400),
    ('car_290', 'car', 'Mazda Cosmo Sport', 6900),
    ('car_291', 'car', 'Hyundai i20 N', 10500),
    ('car_292', 'car', 'Hyundai Sonata N Line', 14100),
    ('car_293', 'car', 'Hyundai Tucson N Line', 7300),
    ('car_294', 'car', 'Hyundai Kona N', 10500),
    ('car_295', 'car', 'Hyundai N Vision 74', 32900),
    ('car_296', 'car', 'Kia Forte GT', 10500),
    ('car_297', 'car', 'Kia K5 GT', 14100),
    ('car_298', 'car', 'Kia Sorento SX', 10700),
    ('car_299', 'car', 'Kia EV9 GT', 20200),
    ('car_300', 'car', 'Kia Cerato GT', 10500),
    ('car_301', 'car', 'Volkswagen Golf R 20 Years', 15800),
    ('car_302', 'car', 'Volkswagen Polo GTI', 10600),
    ('car_303', 'car', 'Volkswagen Touareg R', 17900),
    ('car_304', 'car', 'Volkswagen Jetta GLI', 11600),
    ('car_305', 'car', 'Volkswagen ID. Buzz', 16100),
    ('car_306', 'car', 'Volvo V60 Polestar', 21300),
    ('car_307', 'car', 'Volvo C30 T5', 11600),
    ('car_308', 'car', 'Volvo 850 R', 12000),
    ('car_309', 'car', 'Volvo EX30', 16400),
    ('car_310', 'car', 'Volvo S90 Recharge', 21300),
    ('car_311', 'car', 'Jaguar XKR-S', 26000),
    ('car_312', 'car', 'Jaguar F-Pace SVR', 22300),
    ('car_313', 'car', 'Jaguar E-Type', 13100),
    ('car_314', 'car', 'Jaguar XJ220S', 33400),
    ('car_315', 'car', 'Jaguar XE SV Project 8', 28600),
    ('car_316', 'car', 'Aston Martin DB11', 30800),
    ('car_317', 'car', 'Aston Martin Virage', 23200),
    ('car_318', 'car', 'Aston Martin Rapide S', 26600),
    ('car_319', 'car', 'Aston Martin One-77', 37300),
    ('car_320', 'car', 'Aston Martin Valhalla', 51700),
    ('car_321', 'car', 'Bentley Continental GTC', 26000),
    ('car_322', 'car', 'Bentley Flying Spur', 30500),
    ('car_323', 'car', 'Bentley Mulsanne', 24000),
    ('car_324', 'car', 'Bentley Bacalar', 31700),
    ('car_325', 'car', 'Bentley Batur', 36900),
    ('car_326', 'car', 'Rolls-Royce Dawn', 27100),
    ('car_327', 'car', 'Rolls-Royce Wraith', 30500),
    ('car_328', 'car', 'Rolls-Royce Ghost', 27100),
    ('car_329', 'car', 'Rolls-Royce Spectre', 27800),
    ('car_330', 'car', 'Rolls-Royce Silver Shadow', 10000),
    ('car_331', 'car', 'Lotus Esprit V8', 16700),
    ('car_332', 'car', 'Lotus Evora GT430', 20200),
    ('car_333', 'car', 'Lotus Europa', 7600),
    ('car_334', 'car', 'Lotus Emira V6 First Edition', 18900),
    ('car_335', 'car', 'Lotus Eletre R', 41900),
    ('car_336', 'car', 'Bugatti Divo', 79600),
    ('car_337', 'car', 'Bugatti Centodieci', 81700),
    ('car_338', 'car', 'Bugatti La Voiture Noire', 79600),
    ('car_339', 'car', 'Bugatti EB110', 26600),
    ('car_340', 'car', 'Bugatti Tourbillon', 85800),
    ('car_341', 'car', 'Koenigsegg CC850', 74800),
    ('car_342', 'car', 'Koenigsegg One:1', 72100),
    ('car_343', 'car', 'Koenigsegg Jesko Attack', 82100),
    ('car_344', 'car', 'Koenigsegg Gemera', 84200),
    ('car_345', 'car', 'Koenigsegg CC8S', 32000),
    ('car_346', 'car', 'Pagani Zonda Cinque', 32900),
    ('car_347', 'car', 'Pagani Huayra Roadster', 38100),
    ('car_348', 'car', 'Pagani Utopia', 43100),
    ('car_349', 'car', 'Pagani Zonda F', 29300),
    ('car_350', 'car', 'Pagani Huayra R', 42200),
    ('car_351', 'car', 'Rimac Nevera R', 92100),
    ('car_352', 'car', 'Rimac Concept S', 55900),
    ('car_353', 'car', 'Rimac Nevera Time Attack', 88700),
    ('car_354', 'car', 'Rimac Concept Two', 88700),
    ('car_355', 'car', 'Rimac Nevera 15th', 88700),
    ('car_356', 'car', 'Lucid Air Pure', 20200),
    ('car_357', 'car', 'Lucid Air Touring', 30200),
    ('car_358', 'car', 'Lucid Gravity GT', 37500),
    ('car_359', 'car', 'Lucid Air Dream Edition', 58100),
    ('car_360', 'car', 'Lucid Gravity Dream', 37500),
    ('car_361', 'car', 'Rivian R1T Dual', 21800),
    ('car_362', 'car', 'Rivian R1S Dual', 21800),
    ('car_363', 'car', 'Rivian R2', 17600),
    ('car_364', 'car', 'Rivian R3X', 17600),
    ('car_365', 'car', 'Rivian R1T Tri', 38700),
    ('car_366', 'car', 'Jeep Wrangler 4xe', 17700),
    ('car_367', 'car', 'Jeep Compass Trailhawk', 7800),
    ('car_368', 'car', 'Jeep Renegade Trailhawk', 7000),
    ('car_369', 'car', 'Jeep Wagoneer', 16200),
    ('car_370', 'car', 'Jeep Grand Cherokee Limited', 11200),
    ('car_371', 'car', 'Land Rover Range Rover SV', 25600),
    ('car_372', 'car', 'Land Rover Defender 130', 18600),
    ('car_373', 'car', 'Land Rover Freelander', 9200),
    ('car_374', 'car', 'Land Rover Range Rover Evoque', 11300),
    ('car_375', 'car', 'Land Rover Series III', 5500),
    ('car_376', 'car', 'Mini Cooper S', 10500),
    ('car_377', 'car', 'Mini Cooper SE', 11100),
    ('car_378', 'car', 'Mini Clubman JCW', 14600),
    ('car_379', 'car', 'Mini Paceman JCW', 8300),
    ('car_380', 'car', 'Mini Moke', 6600),
    ('car_381', 'car', 'Peugeot 308 GTi', 13200),
    ('car_382', 'car', 'Peugeot 508 PSE', 16800),
    ('car_383', 'car', 'Peugeot 405 Mi16', 8800),
    ('car_384', 'car', 'Peugeot 3008 GT', 8500),
    ('car_385', 'car', 'Peugeot RCZ R', 13400),
    ('car_386', 'car', 'Renault Clio RS 182', 9600),
    ('car_387', 'car', 'Renault Megane R.S. 300', 14600),
    ('car_388', 'car', 'Renault Alpine A110 R', 14600),
    ('car_389', 'car', 'Renault Twingo GT', 6900),
    ('car_390', 'car', 'Renault Zoe E-Tech', 7900),
    ('car_391', 'car', 'Alfa Romeo Giulietta QV', 12000),
    ('car_392', 'car', 'Alfa Romeo Brera', 12900),
    ('car_393', 'car', 'Alfa Romeo 159 GTA', 12900),
    ('car_394', 'car', 'Alfa Romeo Tonale Veloce', 10700),
    ('car_395', 'car', 'Alfa Romeo Giulia QV', 24000),
    ('car_396', 'car', 'Maserati Quattroporte Trofeo', 28200),
    ('car_397', 'car', 'Maserati Levante Trofeo', 24400),
    ('car_398', 'car', 'Maserati GranTurismo Folgore', 37400),
    ('car_399', 'car', 'Maserati Bora', 14900),
    ('car_400', 'car', 'Maserati Merak', 10000),
    ('car_401', 'car', 'Lexus LC500', 22200),
    ('car_402', 'car', 'Lexus GS F', 22100),
    ('car_403', 'car', 'Lexus IS F', 19500),
    ('car_404', 'car', 'Lexus UX F Sport', 7000),
    ('car_405', 'car', 'Lexus LX600', 15800),
    ('car_406', 'car', 'Acura TLX Type S', 16800),
    ('car_407', 'car', 'Acura MDX Type S', 13600),
    ('car_408', 'car', 'Acura RSX Type S', 10800),
    ('car_409', 'car', 'Acura RDX A-Spec', 10400),
    ('car_410', 'car', 'Acura ZDX Type S', 20000),
    ('car_411', 'car', 'Infiniti QX80', 17600),
    ('car_412', 'car', 'Infiniti QX55', 10200),
    ('car_413', 'car', 'Infiniti G37 IPL', 16500),
    ('car_414', 'car', 'Infiniti M56', 19600),
    ('car_415', 'car', 'Infiniti Q50 Eau Rouge', 26900),
    ('car_416', 'car', 'Cadillac CT4-V Blackwing', 22400),
    ('car_417', 'car', 'Cadillac XT6 Sport', 11800),
    ('car_418', 'car', 'Cadillac Lyriq-V', 25900),
    ('car_419', 'car', 'Cadillac Eldorado', 10000),
    ('car_420', 'car', 'Cadillac CTS-V', 31300),
    ('car_421', 'car', 'Shelby GT350R', 25200),
    ('car_422', 'car', 'Shelby GT500KR', 45800),
    ('car_423', 'car', 'Shelby Cobra Daytona', 18400),
    ('car_424', 'car', 'Shelby Mustang Super Snake', 41600),
    ('car_425', 'car', 'Shelby Series 1', 21100),
    ('car_426', 'car', 'Genesis G80 3.5T', 17700),
    ('car_427', 'car', 'Genesis G90', 19200),
    ('car_428', 'car', 'Genesis GV70 3.5T', 14400),
    ('car_429', 'car', 'Genesis GV80', 14400),
    ('car_430', 'car', 'Genesis G70 Shooting Brake', 12500),
    ('car_431', 'car', 'Polestar Polestar 3', 21000),
    ('car_432', 'car', 'Polestar Polestar 4', 22500),
    ('car_433', 'car', 'Polestar Polestar 6', 44300),
    ('car_434', 'car', 'Polestar Polestar 2 BST 270', 22400),
    ('car_435', 'car', 'Polestar Polestar 5', 44300),
    ('car_436', 'car', 'BYD Seal U', 21700),
    ('car_437', 'car', 'BYD Han DM-i', 24300),
    ('car_438', 'car', 'BYD Tang EV', 21000),
    ('car_439', 'car', 'BYD Atto 3', 7800),
    ('car_440', 'car', 'BYD Yangwang U9', 68900),
    ('car_441', 'car', 'Nio ET7', 31400),
    ('car_442', 'car', 'Nio ET9', 34500),
    ('car_443', 'car', 'Nio ES8', 27500),
    ('car_444', 'car', 'Nio EP9', 72100),
    ('car_445', 'car', 'Nio EC6', 19600),
    ('car_446', 'car', 'Xiaomi SU7', 14600),
    ('car_447', 'car', 'Xiaomi SU7 Pro', 18900),
    ('car_448', 'car', 'Xiaomi SU7 Max', 32900),
    ('car_449', 'car', 'Xiaomi YU7', 29600),
    ('car_450', 'car', 'Xiaomi SU7 Ultra', 81000),
    ('car_451', 'car', 'Pininfarina Battista', 88400),
    ('car_452', 'car', 'Pininfarina Battista Anniversario', 88400),
    ('car_453', 'car', 'Pininfarina B95', 88400),
    ('car_454', 'car', 'Pininfarina Pura Vision', 47200),
    ('car_455', 'car', 'Pininfarina Sergio', 26700),
    ('car_456', 'car', 'Hennessey Venom F5', 86700),
    ('car_457', 'car', 'Hennessey Venom GT', 66200),
    ('car_458', 'car', 'Hennessey Exorcist', 51800),
    ('car_459', 'car', 'Hennessey Mammoth 1000', 47800),
    ('car_460', 'car', 'Hennessey VelociRaptor', 25300),
    ('car_461', 'car', 'SSC Tuatara', 85300),
    ('car_462', 'car', 'SSC Ultimate Aero', 68900),
    ('car_463', 'car', 'SSC Tuatara Striker', 85300),
    ('car_464', 'car', 'SSC Tuatara Aggressor', 85300),
    ('car_465', 'car', 'SSC Ultimate Aero TT', 62400),
    ('car_466', 'car', 'Zenvo TSR-S', 62100),
    ('car_467', 'car', 'Zenvo ST1', 57700),
    ('car_468', 'car', 'Zenvo Aurora', 87400),
    ('car_469', 'car', 'Zenvo TSR', 62100),
    ('car_470', 'car', 'Zenvo ST1 Powertrain', 57700),
    ('car_471', 'car', 'Apollo IE', 39700),
    ('car_472', 'car', 'Apollo Intensa Emozione', 39700),
    ('car_473', 'car', 'Apollo Evo', 40100),
    ('car_474', 'car', 'Apollo Project Evo', 40100),
    ('car_475', 'car', 'Apollo Arrow', 51800),
    ('car_476', 'car', 'Noble M600', 31700),
    ('car_477', 'car', 'Noble M500', 23600),
    ('car_478', 'car', 'Noble M12', 31700),
    ('car_479', 'car', 'Noble M400', 18900),
    ('car_480', 'car', 'Noble M600 Speedster', 31700),
    ('car_481', 'car', 'Caterham Seven 620R', 14900),
    ('car_482', 'car', 'Caterham Seven 420', 9600),
    ('car_483', 'car', 'Caterham Seven 170', 6000),
    ('car_484', 'car', 'Caterham Super Seven', 8000),
    ('car_485', 'car', 'Caterham Seven CSR', 12900),
    ('car_486', 'car', 'Morgan Plus Six', 16100),
    ('car_487', 'car', 'Morgan Plus Four', 12800),
    ('car_488', 'car', 'Morgan Aero 8', 17400),
    ('car_489', 'car', 'Morgan 3 Wheeler', 5800),
    ('car_490', 'car', 'Morgan Super 3', 7200),
    ('car_491', 'car', 'TVR Griffith', 23600),
    ('car_492', 'car', 'TVR Sagaris', 19000),
    ('car_493', 'car', 'TVR Tuscan Speed Six', 16700),
    ('car_494', 'car', 'TVR Cerbera Speed 12', 40100),
    ('car_495', 'car', 'TVR Chimaera', 16200),
    ('car_496', 'car', 'De Tomaso P72', 34600),
    ('car_497', 'car', 'De Tomaso Pantera', 15800),
    ('car_498', 'car', 'De Tomaso Mangusta', 11700),
    ('car_499', 'car', 'De Tomaso Guara', 13700),
    ('car_500', 'car', 'De Tomaso Vallelunga', 8500),
    ('car_gen_001', 'car', 'BMW M3 Competition S', 26600),
    ('car_gen_002', 'car', 'BMW M5 CS RS', 34300),
    ('car_gen_003', 'car', 'BMW M2 GT', 29500),
    ('car_gen_004', 'car', 'BMW M4 CSL Track', 37700),
    ('car_gen_005', 'car', 'BMW M8 Competition Sport', 43700),
    ('car_gen_006', 'car', 'BMW i4 M50 Plus', 21100),
    ('car_gen_007', 'car', 'BMW i7 M70 Edition', 28300),
    ('car_gen_008', 'car', 'BMW X5 M Competition Club', 33700),
    ('car_gen_009', 'car', 'BMW XM Label Performance', 40100),
    ('car_gen_010', 'car', 'BMW Z4 M40i Limited', 27700),
    ('car_gen_011', 'car', 'Tesla Model S Plaid S', 40800),
    ('car_gen_012', 'car', 'Tesla Model 3 Performance RS', 27000),
    ('car_gen_013', 'car', 'Tesla Model X Plaid GT', 41700),
    ('car_gen_014', 'car', 'Tesla Model Y Performance Track', 28900),
    ('car_gen_015', 'car', 'Tesla Cybertruck Cyberbeast Sport', 38100),
    ('car_gen_016', 'car', 'Toyota GR Supra Plus', 20100),
    ('car_gen_017', 'car', 'Toyota GR86 Edition', 13800),
    ('car_gen_018', 'car', 'Toyota GR Corolla Club', 19100),
    ('car_gen_019', 'car', 'Toyota GR Yaris Performance', 19900),
    ('car_gen_020', 'car', 'Toyota Land Cruiser Limited', 13700),
    ('car_gen_021', 'car', 'Toyota Tundra TRD Pro S', 11100),
    ('car_gen_022', 'car', 'Toyota Camry TRD RS', 15000),
    ('car_gen_023', 'car', 'Toyota Prius GT', 9100),
    ('car_gen_024', 'car', 'Toyota 2000GT Track', 12300),
    ('car_gen_025', 'car', 'Porsche 911 GT3 RS Sport', 39800),
    ('car_gen_026', 'car', 'Porsche 911 Turbo S Plus', 34100),
    ('car_gen_027', 'car', 'Porsche 718 Cayman GT4 RS Edition', 32100),
    ('car_gen_028', 'car', 'Porsche Taycan Turbo S Club', 35300),
    ('car_gen_029', 'car', 'Porsche Panamera Turbo S Performance', 41600),
    ('car_gen_030', 'car', 'Porsche 918 Spyder Limited', 57200),
    ('car_gen_031', 'car', 'Porsche Carrera GT S', 32000),
    ('car_gen_032', 'car', 'Porsche Macan GTS RS', 24900),
    ('car_gen_033', 'car', 'Porsche Cayenne Turbo GT GT', 36700),
    ('car_gen_034', 'car', 'Ferrari SF90 Stradale Track', 54500),
    ('car_gen_035', 'car', 'Ferrari 296 GTB Sport', 52500),
    ('car_gen_036', 'car', 'Ferrari F8 Tributo Plus', 36000),
    ('car_gen_037', 'car', 'Ferrari 812 Competizione Edition', 42100),
    ('car_gen_038', 'car', 'Ferrari Roma Club', 38300),
    ('car_gen_039', 'car', 'Ferrari Portofino M Performance', 41400),
    ('car_gen_040', 'car', 'Ferrari LaFerrari Limited', 59300),
    ('car_gen_041', 'car', 'Ferrari Enzo S', 35700),
    ('car_gen_042', 'car', 'Ferrari F40 RS', 32000),
    ('car_gen_043', 'car', 'Lamborghini Revuelto GT', 51800),
    ('car_gen_044', 'car', 'Lamborghini Huracan STO Track', 41700),
    ('car_gen_045', 'car', 'Lamborghini Aventador SVJ Sport', 54500),
    ('car_gen_046', 'car', 'Lamborghini Urus Performante Plus', 31000),
    ('car_gen_047', 'car', 'Lamborghini Gallardo LP570 Edition', 34700),
    ('car_gen_048', 'car', 'Lamborghini Murcielago LP670 Club', 42000),
    ('car_gen_049', 'car', 'Lamborghini Countach LP5000 Performance', 32100),
    ('car_gen_050', 'car', 'McLaren 765LT Limited', 51400),
    ('car_gen_051', 'car', 'McLaren 720S S', 36100),
    ('car_gen_052', 'car', 'McLaren Artura RS', 37800),
    ('car_gen_053', 'car', 'McLaren Senna GT', 44900),
    ('car_gen_054', 'car', 'McLaren P1 Track', 53500),
    ('car_gen_055', 'car', 'McLaren F1 Sport', 55900),
    ('car_gen_056', 'car', 'McLaren 750S Plus', 35800),
    ('car_gen_057', 'car', 'Audi RS3 Edition', 26900),
    ('car_gen_058', 'car', 'Audi RS6 Avant Club', 36400),
    ('car_gen_059', 'car', 'Audi R8 V10 Performance Performance', 43200),
    ('car_gen_060', 'car', 'Audi TT RS Limited', 33300),
    ('car_gen_061', 'car', 'Audi e-tron GT RS S', 25400),
    ('car_gen_062', 'car', 'Audi RS7 Sportback RS', 33500),
    ('car_gen_063', 'car', 'Audi RS Q8 GT', 35400),
    ('car_gen_064', 'car', 'Audi Quattro Sport Track', 23200),
    ('car_gen_065', 'car', 'Mercedes-AMG GT Black Series Sport', 48800),
    ('car_gen_066', 'car', 'Mercedes-AMG One Plus', 43700),
    ('car_gen_067', 'car', 'Mercedes-AMG C63 Edition', 31700),
    ('car_gen_068', 'car', 'Mercedes-AMG E63 Club', 34400),
    ('car_gen_069', 'car', 'Mercedes-AMG G63 Performance', 26900),
    ('car_gen_070', 'car', 'Mercedes-AMG SL63 Limited', 43100),
    ('car_gen_071', 'car', 'Mercedes-AMG SLS S', 29800),
    ('car_gen_072', 'car', 'Mercedes-Benz 300SL Gullwing RS', 15500),
    ('car_gen_073', 'car', 'Mercedes-AMG GT 63 S GT', 38400),
    ('car_gen_074', 'car', 'Nissan GT-R Nismo Track', 44100),
    ('car_gen_075', 'car', 'Nissan Z Performance Sport', 28000),
    ('car_gen_076', 'car', 'Nissan Silvia S15 Plus', 13900),
    ('car_gen_077', 'car', 'Nissan Skyline R34 GT-R Edition', 23400),
    ('car_gen_078', 'car', 'Nissan 370Z Nismo Club', 22500),
    ('car_gen_079', 'car', 'Nissan Leaf e+ Performance', 8500),
    ('car_gen_080', 'car', 'Nissan Ariya e-4orce Limited', 21400),
    ('car_gen_081', 'car', 'Nissan Patrol Nismo S', 15000),
    ('car_gen_082', 'car', 'Honda Civic Type R RS', 21900),
    ('car_gen_083', 'car', 'Honda NSX Type S GT', 37200),
    ('car_gen_084', 'car', 'Honda S2000 Track', 20600),
    ('car_gen_085', 'car', 'Honda Integra Type R Sport', 17500),
    ('car_gen_086', 'car', 'Honda Accord Sport Plus', 9900),
    ('car_gen_087', 'car', 'Honda CR-V Edition', 8900),
    ('car_gen_088', 'car', 'Ford Mustang GT Club', 28000),
    ('car_gen_089', 'car', 'Ford Mustang Shelby GT500 Performance', 41100),
    ('car_gen_090', 'car', 'Ford GT Limited', 50300),
    ('car_gen_091', 'car', 'Ford F-150 Raptor R S', 21200),
    ('car_gen_092', 'car', 'Ford Bronco Raptor RS', 14200),
    ('car_gen_093', 'car', 'Ford Focus RS GT', 24300),
    ('car_gen_094', 'car', 'Ford Fiesta ST Track', 15800),
    ('car_gen_095', 'car', 'Ford GT40 Sport', 26700),
    ('car_gen_096', 'car', 'Ford Escort RS Cosworth Plus', 13800),
    ('car_gen_097', 'car', 'Chevrolet Corvette Z06 Edition', 35400),
    ('car_gen_098', 'car', 'Chevrolet Corvette ZR1 Club', 56900),
    ('car_gen_099', 'car', 'Chevrolet Camaro ZL1 Performance', 42100),
    ('car_gen_100', 'car', 'Chevrolet Camaro SS Limited', 32300),
    ('car_gen_101', 'car', 'Chevrolet Silverado ZR2 S', 11300),
    ('car_gen_102', 'car', 'Chevrolet Bolt EV RS', 8600),
    ('car_gen_103', 'car', 'Chevrolet Blazer EV SS GT', 24900),
    ('car_gen_104', 'car', 'Chevrolet C8 Stingray Track', 38600),
    ('car_gen_105', 'car', 'Dodge Challenger Hellcat Sport', 47300),
    ('car_gen_106', 'car', 'Dodge Charger SRT Hellcat Plus', 32700),
    ('car_gen_107', 'car', 'Dodge Viper ACR Edition', 31900),
    ('car_gen_108', 'car', 'Dodge Hornet R/T Club', 14900),
    ('car_gen_109', 'car', 'Dodge Durango SRT Hellcat Performance', 39800),
    ('car_gen_110', 'car', 'Subaru WRX STI Limited', 25800),
    ('car_gen_111', 'car', 'Subaru WRX S', 14900),
    ('car_gen_112', 'car', 'Subaru BRZ RS', 13800),
    ('car_gen_113', 'car', 'Subaru Forester GT', 9500),
    ('car_gen_114', 'car', 'Subaru Impreza 22B STi Track', 23200),
    ('car_gen_115', 'car', 'Mitsubishi Lancer Evo X Sport', 24400),
    ('car_gen_116', 'car', 'Mitsubishi Lancer Evo IX Plus', 17700),
    ('car_gen_117', 'car', 'Mitsubishi Eclipse GSX Edition', 14600),
    ('car_gen_118', 'car', 'Mitsubishi Pajero Evolution Club', 14300),
    ('car_gen_119', 'car', 'Mazda MX-5 Miata Performance', 15600),
    ('car_gen_120', 'car', 'Mazda RX-7 Spirit R Limited', 25200),
    ('car_gen_121', 'car', 'Mazda RX-8 S', 13500),
    ('car_gen_122', 'car', 'Mazda Mazda3 Turbo RS', 14100),
    ('car_gen_123', 'car', 'Mazda CX-5 GT', 12900),
    ('car_gen_124', 'car', 'Hyundai i30 N Track', 21500),
    ('car_gen_125', 'car', 'Hyundai Veloster N Sport', 22900),
    ('car_gen_126', 'car', 'Hyundai Ioniq 5 N Plus', 26400),
    ('car_gen_127', 'car', 'Hyundai Elantra N Edition', 18100),
    ('car_gen_128', 'car', 'Kia Stinger GT Club', 25000),
    ('car_gen_129', 'car', 'Kia EV6 GT Performance', 33000),
    ('car_gen_130', 'car', 'Kia Telluride Limited', 16000),
    ('car_gen_131', 'car', 'Kia Sportage S', 8800),
    ('car_gen_132', 'car', 'Volkswagen Golf R RS', 19900),
    ('car_gen_133', 'car', 'Volkswagen Golf GTI GT', 18600),
    ('car_gen_134', 'car', 'Volkswagen ID.4 GTX Track', 14900),
    ('car_gen_135', 'car', 'Volkswagen Arteon R Sport', 24700),
    ('car_gen_136', 'car', 'Volkswagen Beetle RSi Plus', 12200),
    ('car_gen_137', 'car', 'Volvo S60 Polestar Edition', 22800),
    ('car_gen_138', 'car', 'Volvo XC90 Recharge Club', 17300),
    ('car_gen_139', 'car', 'Volvo 240 Turbo Performance', 11600),
    ('car_gen_140', 'car', 'Jaguar F-Type R Limited', 40900),
    ('car_gen_141', 'car', 'Jaguar XJ220 S', 33200),
    ('car_gen_142', 'car', 'Jaguar I-Pace RS', 17200),
    ('car_gen_143', 'car', 'Aston Martin Valkyrie GT', 55200),
    ('car_gen_144', 'car', 'Aston Martin DBS Superleggera Track', 47000),
    ('car_gen_145', 'car', 'Aston Martin Vantage Sport', 46800),
    ('car_gen_146', 'car', 'Aston Martin DB5 Plus', 13000),
    ('car_gen_147', 'car', 'Aston Martin Vulcan Edition', 41500),
    ('car_gen_148', 'car', 'Bentley Continental GT Speed Club', 40800),
    ('car_gen_149', 'car', 'Bentley Bentayga Speed Performance', 39300),
    ('car_gen_150', 'car', 'Bentley Speed 8 Limited', 47900),
    ('car_gen_151', 'car', 'Rolls-Royce Phantom S', 21800),
    ('car_gen_152', 'car', 'Rolls-Royce Ghost Black Badge RS', 25500),
    ('car_gen_153', 'car', 'Rolls-Royce Cullinan GT', 26700),
    ('car_gen_154', 'car', 'Lotus Emira V6 Track', 31200),
    ('car_gen_155', 'car', 'Lotus Evija Sport', 86200),
    ('car_gen_156', 'car', 'Lotus Elise Plus', 15500),
    ('car_gen_157', 'car', 'Lotus Exige Cup 430 Edition', 28300),
    ('car_gen_158', 'car', 'Bugatti Chiron Super Sport Club', 76900),
    ('car_gen_159', 'car', 'Bugatti Veyron 16.4 Performance', 64800),
    ('car_gen_160', 'car', 'Bugatti Bolide Limited', 80800),
    ('car_gen_161', 'car', 'Koenigsegg Jesko Absolut S', 69200),
    ('car_gen_162', 'car', 'Koenigsegg Regera RS', 63400),
    ('car_gen_163', 'car', 'Koenigsegg Agera RS GT', 68500),
    ('car_gen_164', 'car', 'Pagani Huayra BC Track', 55800),
    ('car_gen_165', 'car', 'Pagani Zonda R Sport', 57800),
    ('car_gen_166', 'car', 'Rimac Nevera Plus', 67300),
    ('car_gen_167', 'car', 'Rimac Concept One Edition', 52300),
    ('car_gen_168', 'car', 'Lucid Air Sapphire Club', 55300),
    ('car_gen_169', 'car', 'Lucid Air Grand Touring Performance', 40800),
    ('car_gen_170', 'car', 'Rivian R1T Quad Limited', 37300),
    ('car_gen_171', 'car', 'Rivian R1S Quad S', 26200),
    ('car_gen_172', 'car', 'Jeep Wrangler Rubicon 392 RS', 17200),
    ('car_gen_173', 'car', 'Jeep Grand Cherokee Trackhawk GT', 36500),
    ('car_gen_174', 'car', 'Jeep Gladiator Mojave Track', 11600),
    ('car_gen_175', 'car', 'Land Rover Defender V8 Sport', 29000),
    ('car_gen_176', 'car', 'Land Rover Range Rover Sport SVR Plus', 27400),
    ('car_gen_177', 'car', 'Land Rover Discovery Edition', 14300),
    ('car_gen_178', 'car', 'Mini Cooper JCW GP Club', 22500),
    ('car_gen_179', 'car', 'Mini Countryman JCW Performance', 23200),
    ('car_gen_180', 'car', 'Peugeot 208 GTi Limited', 17200),
    ('car_gen_181', 'car', 'Peugeot 205 GTi S', 8300),
    ('car_gen_182', 'car', 'Renault Megane RS Trophy RS', 19700),
    ('car_gen_183', 'car', 'Renault Clio Williams GT', 11100),
    ('car_gen_184', 'car', 'Alfa Romeo Giulia GTAm Track', 37900),
    ('car_gen_185', 'car', 'Alfa Romeo 4C Sport', 25500),
    ('car_gen_186', 'car', 'Alfa Romeo 8C Competizione Plus', 24800),
    ('car_gen_187', 'car', 'Maserati MC20 Edition', 36400),
    ('car_gen_188', 'car', 'Maserati Ghibli Trofeo Club', 37900),
    ('car_gen_189', 'car', 'Lexus LFA Performance', 40300),
    ('car_gen_190', 'car', 'Lexus IS 500 F Sport Limited', 28800),
    ('car_gen_191', 'car', 'Lexus RC F S', 23000),
    ('car_gen_192', 'car', 'Acura NSX Type S RS', 33900),
    ('car_gen_193', 'car', 'Acura Integra Type S GT', 21100),
    ('car_gen_194', 'car', 'Infiniti Q60 Red Sport Track', 25900),
    ('car_gen_195', 'car', 'Infiniti Q50 Red Sport Sport', 27600),
    ('car_gen_196', 'car', 'Cadillac CT5-V Blackwing Plus', 32500),
    ('car_gen_197', 'car', 'Cadillac Escalade-V Edition', 23000),
    ('car_gen_198', 'car', 'Cadillac Celestiq Club', 26500),
    ('car_gen_199', 'car', 'Shelby Cobra 427 Performance', 30800),
    ('car_gen_200', 'car', 'Shelby GT500 Super Snake Limited', 50800),
    ('car_gen_201', 'car', 'BMW M3 CS S', 22100),
    ('car_gen_202', 'car', 'BMW M4 GTS RS', 21900),
    ('car_gen_203', 'car', 'BMW M6 Gran Coupe GT', 30000),
    ('car_gen_204', 'car', 'BMW X3 M Competition Track', 22600),
    ('car_gen_205', 'car', 'BMW i5 M60 Sport', 34600),
    ('car_gen_206', 'car', 'Tesla Model S Long Range Plus', 28000),
    ('car_gen_207', 'car', 'Tesla Model 3 Long Range Edition', 17500),
    ('car_gen_208', 'car', 'Tesla Model X Long Range Club', 29800),
    ('car_gen_209', 'car', 'Tesla Model Y Long Range Performance', 16500),
    ('car_gen_210', 'car', 'Tesla Roadster 2 Limited', 62700),
    ('car_gen_211', 'car', 'Toyota Supra 2.0 S', 10700),
    ('car_gen_212', 'car', 'Toyota Celica GT-Four RS', 11800),
    ('car_gen_213', 'car', 'Toyota MR2 Turbo GT', 12700),
    ('car_gen_214', 'car', 'Toyota Hilux GR Sport Track', 9600),
    ('car_gen_215', 'car', 'Toyota bZ4X Sport', 10000),
    ('car_gen_216', 'car', 'Porsche 911 Carrera S Plus', 17700),
    ('car_gen_217', 'car', 'Porsche 911 GT2 RS Edition', 32500),
    ('car_gen_218', 'car', 'Porsche 718 Boxster GTS Club', 19200),
    ('car_gen_219', 'car', 'Porsche Cayman S Performance', 20800),
    ('car_gen_220', 'car', 'Porsche 959 Limited', 25200),
    ('car_gen_221', 'car', 'Ferrari 488 Pista S', 29900),
    ('car_gen_222', 'car', 'Ferrari 599 GTO RS', 30600),
    ('car_gen_223', 'car', 'Ferrari 360 Challenge GT', 19900),
    ('car_gen_224', 'car', 'Ferrari California T Track', 29800),
    ('car_gen_225', 'car', 'Ferrari 12Cilindri Sport', 50000),
    ('car_gen_226', 'car', 'Lamborghini Huracan Performante Plus', 26200),
    ('car_gen_227', 'car', 'Lamborghini Aventador SV Edition', 34700),
    ('car_gen_228', 'car', 'Lamborghini Diablo SV Club', 26200),
    ('car_gen_229', 'car', 'Lamborghini Urus S Performance', 31700),
    ('car_gen_230', 'car', 'Lamborghini Sesto Elemento Limited', 33200),
    ('car_gen_231', 'car', 'McLaren 570S S', 23000),
    ('car_gen_232', 'car', 'McLaren 600LT RS', 26900),
    ('car_gen_233', 'car', 'McLaren 675LT GT', 33600),
    ('car_gen_234', 'car', 'McLaren Speedtail Track', 60100),
    ('car_gen_235', 'car', 'McLaren Sabre Sport', 50100),
    ('car_gen_236', 'car', 'Audi RS4 Avant Plus', 17700),
    ('car_gen_237', 'car', 'Audi RS5 Sportback Edition', 19600),
    ('car_gen_238', 'car', 'Audi S8 Club', 27900),
    ('car_gen_239', 'car', 'Audi R8 GT Performance', 32800),
    ('car_gen_240', 'car', 'Audi RS e-tron GT Limited', 37600),
    ('car_gen_241', 'car', 'Mercedes-AMG A45 S S', 16600),
    ('car_gen_242', 'car', 'Mercedes-AMG CLA45 S RS', 18300),
    ('car_gen_243', 'car', 'Mercedes-AMG GT R GT', 28600),
    ('car_gen_244', 'car', 'Mercedes-AMG S63 Track', 44500),
    ('car_gen_245', 'car', 'Mercedes-AMG GLC63 Sport', 35000),
    ('car_gen_246', 'car', 'Mercedes-Benz 190E 2.5-16 Plus', 9900),
    ('car_gen_247', 'car', 'Mercedes-Benz 560SEC Edition', 13400),
    ('car_gen_248', 'car', 'Mercedes-Benz E500 Club', 15700),
    ('car_gen_249', 'car', 'Mercedes-Benz SL55 Performance', 26100),
    ('car_gen_250', 'car', 'Mercedes-Benz G500 Limited', 19500),
    ('car_gen_251', 'car', 'Nissan 300ZX Twin Turbo S', 12400),
    ('car_gen_252', 'car', 'Nissan Pulsar GTI-R RS', 10900),
    ('car_gen_253', 'car', 'Nissan Stagea 260RS GT', 13900),
    ('car_gen_254', 'car', 'Nissan Titan Pro-4X Track', 17400),
    ('car_gen_255', 'car', 'Nissan Sakura Sport', 10000),
    ('car_gen_256', 'car', 'Honda Civic Si Plus', 8900),
    ('car_gen_257', 'car', 'Honda Prelude Type SH Edition', 10600),
    ('car_gen_258', 'car', 'Honda Accord Type R Club', 11600),
    ('car_gen_259', 'car', 'Honda Fit RS Performance', 8000),
    ('car_gen_260', 'car', 'Honda Passport TrailSport Limited', 13200),
    ('car_gen_261', 'car', 'Ford Mustang Mach 1 S', 18900),
    ('car_gen_262', 'car', 'Ford Focus ST RS', 12900),
    ('car_gen_263', 'car', 'Ford Puma ST GT', 10600),
    ('car_gen_264', 'car', 'Ford Ranger Raptor Track', 17500),
    ('car_gen_265', 'car', 'Ford Capri RS Sport', 10300),
    ('car_gen_266', 'car', 'Chevrolet Camaro 1LE Plus', 18100),
    ('car_gen_267', 'car', 'Chevrolet Corvette Grand Sport Edition', 20300),
    ('car_gen_268', 'car', 'Chevrolet C10 Restomod Club', 20600),
    ('car_gen_269', 'car', 'Chevrolet Tahoe RST Performance', 18100),
    ('car_gen_270', 'car', 'Chevrolet Cruze Diesel Limited', 9700),
    ('car_gen_271', 'car', 'Dodge Challenger R/T S', 15000),
    ('car_gen_272', 'car', 'Dodge Charger Scat Pack RS', 21600),
    ('car_gen_273', 'car', 'Dodge Dart SRT4 GT', 10200),
    ('car_gen_274', 'car', 'Dodge Neon SRT-4 Track', 13100),
    ('car_gen_275', 'car', 'Dodge Magnum SRT8 Sport', 24100),
    ('car_gen_276', 'car', 'Subaru Legacy GT Plus', 11000),
    ('car_gen_277', 'car', 'Subaru Outback Wilderness Edition', 9300),
    ('car_gen_278', 'car', 'Subaru Crosstrek Wilderness Club', 7300),
    ('car_gen_279', 'car', 'Subaru BRZ tS Performance', 13000),
    ('car_gen_280', 'car', 'Subaru SVX Limited', 14200),
    ('car_gen_281', 'car', 'Mitsubishi Galant VR-4 S', 11600),
    ('car_gen_282', 'car', 'Mitsubishi Starion ESI-R RS', 9300),
    ('car_gen_283', 'car', 'Mitsubishi 3000GT VR-4 GT', 15800),
    ('car_gen_284', 'car', 'Mitsubishi Outlander PHEV Track', 10500),
    ('car_gen_285', 'car', 'Mitsubishi Mirage Ralliart Sport', 6900),
    ('car_gen_286', 'car', 'Mazda MX-5 RF Plus', 8200),
    ('car_gen_287', 'car', 'Mazda Mazdaspeed3 Edition', 12300),
    ('car_gen_288', 'car', 'Mazda RX-3 Club', 7100),
    ('car_gen_289', 'car', 'Mazda CX-60 Performance', 13900),
    ('car_gen_290', 'car', 'Mazda Cosmo Sport Limited', 8300),
    ('car_gen_291', 'car', 'Hyundai i20 N S', 8900),
    ('car_gen_292', 'car', 'Hyundai Sonata N Line RS', 13300),
    ('car_gen_293', 'car', 'Hyundai Tucson N Line GT', 7500),
    ('car_gen_294', 'car', 'Hyundai Kona N Track', 11800),
    ('car_gen_295', 'car', 'Hyundai N Vision 74 Sport', 39800),
    ('car_gen_296', 'car', 'Kia Forte GT Plus', 8900),
    ('car_gen_297', 'car', 'Kia K5 GT Edition', 13300),
    ('car_gen_298', 'car', 'Kia Sorento SX Club', 11000),
    ('car_gen_299', 'car', 'Kia EV9 GT Performance', 22600),
    ('car_gen_300', 'car', 'Kia Cerato GT Limited', 12700),
    ('car_gen_301', 'car', 'Volkswagen Golf R 20 Years S', 13400),
    ('car_gen_302', 'car', 'Volkswagen Polo GTI RS', 10000),
    ('car_gen_303', 'car', 'Volkswagen Touareg R GT', 18400),
    ('car_gen_304', 'car', 'Volkswagen Jetta GLI Track', 13000),
    ('car_gen_305', 'car', 'Volkswagen ID. Buzz Sport', 19500),
    ('car_gen_306', 'car', 'Volvo V60 Polestar Plus', 18100),
    ('car_gen_307', 'car', 'Volvo C30 T5 Edition', 10900),
    ('car_gen_308', 'car', 'Volvo 850 R Club', 12400),
    ('car_gen_309', 'car', 'Volvo EX30 Performance', 18400),
    ('car_gen_310', 'car', 'Volvo S90 Recharge Limited', 25800),
    ('car_gen_311', 'car', 'Jaguar XKR-S S', 22100),
    ('car_gen_312', 'car', 'Jaguar F-Pace SVR RS', 21000),
    ('car_gen_313', 'car', 'Jaguar E-Type GT', 13500),
    ('car_gen_314', 'car', 'Jaguar XJ220S Track', 37400),
    ('car_gen_315', 'car', 'Jaguar XE SV Project 8 Sport', 34600),
    ('car_gen_316', 'car', 'Aston Martin DB11 Plus', 26200),
    ('car_gen_317', 'car', 'Aston Martin Virage Edition', 21800),
    ('car_gen_318', 'car', 'Aston Martin Rapide S Club', 27400),
    ('car_gen_319', 'car', 'Aston Martin One-77 Performance', 41800),
    ('car_gen_320', 'car', 'Aston Martin Valhalla Limited', 62600),
    ('car_gen_321', 'car', 'Bentley Continental GTC S', 22100),
    ('car_gen_322', 'car', 'Bentley Flying Spur RS', 28700),
    ('car_gen_323', 'car', 'Bentley Mulsanne GT', 24700),
    ('car_gen_324', 'car', 'Bentley Bacalar Track', 35500),
    ('car_gen_325', 'car', 'Bentley Batur Sport', 44600),
    ('car_gen_326', 'car', 'Rolls-Royce Dawn Plus', 23000),
    ('car_gen_327', 'car', 'Rolls-Royce Wraith Edition', 28700),
    ('car_gen_328', 'car', 'Rolls-Royce Ghost Club', 27900),
    ('car_gen_329', 'car', 'Rolls-Royce Spectre Performance', 31100),
    ('car_gen_330', 'car', 'Rolls-Royce Silver Shadow Limited', 12100),
    ('car_gen_331', 'car', 'Lotus Esprit V8 S', 14200),
    ('car_gen_332', 'car', 'Lotus Evora GT430 RS', 19000),
    ('car_gen_333', 'car', 'Lotus Europa GT', 7800),
    ('car_gen_334', 'car', 'Lotus Emira V6 First Edition Track', 21200),
    ('car_gen_335', 'car', 'Lotus Eletre R Sport', 50700),
    ('car_gen_336', 'car', 'Bugatti Divo Plus', 67700),
    ('car_gen_337', 'car', 'Bugatti Centodieci Edition', 76800),
    ('car_gen_338', 'car', 'Bugatti La Voiture Noire Club', 82000),
    ('car_gen_339', 'car', 'Bugatti EB110 Performance', 29800),
    ('car_gen_340', 'car', 'Bugatti Tourbillon Limited', 103800),
    ('car_gen_341', 'car', 'Koenigsegg CC850 S', 63600),
    ('car_gen_342', 'car', 'Koenigsegg One:1 RS', 67800),
    ('car_gen_343', 'car', 'Koenigsegg Jesko Attack GT', 84600),
    ('car_gen_344', 'car', 'Koenigsegg Gemera Track', 94300),
    ('car_gen_345', 'car', 'Koenigsegg CC8S Sport', 38700),
    ('car_gen_346', 'car', 'Pagani Zonda Cinque Plus', 28000),
    ('car_gen_347', 'car', 'Pagani Huayra Roadster Edition', 35800),
    ('car_gen_348', 'car', 'Pagani Utopia Club', 44400),
    ('car_gen_349', 'car', 'Pagani Zonda F Performance', 32800),
    ('car_gen_350', 'car', 'Pagani Huayra R Limited', 51100),
    ('car_gen_351', 'car', 'Rimac Nevera R S', 78300),
    ('car_gen_352', 'car', 'Rimac Concept S RS', 52500),
    ('car_gen_353', 'car', 'Rimac Nevera Time Attack GT', 91400),
    ('car_gen_354', 'car', 'Rimac Concept Two Track', 99300),
    ('car_gen_355', 'car', 'Rimac Nevera 15th Sport', 107300),
    ('car_gen_356', 'car', 'Lucid Air Pure Plus', 17200),
    ('car_gen_357', 'car', 'Lucid Air Touring Edition', 28400),
    ('car_gen_358', 'car', 'Lucid Gravity GT Club', 38600),
    ('car_gen_359', 'car', 'Lucid Air Dream Edition Performance', 65100),
    ('car_gen_360', 'car', 'Lucid Gravity Dream Limited', 45400),
    ('car_gen_361', 'car', 'Rivian R1T Dual S', 18500),
    ('car_gen_362', 'car', 'Rivian R1S Dual RS', 20500),
    ('car_gen_363', 'car', 'Rivian R2 GT', 18100),
    ('car_gen_364', 'car', 'Rivian R3X Track', 19700),
    ('car_gen_365', 'car', 'Rivian R1T Tri Sport', 46800),
    ('car_gen_366', 'car', 'Jeep Wrangler 4xe Plus', 15000),
    ('car_gen_367', 'car', 'Jeep Compass Trailhawk Edition', 7300),
    ('car_gen_368', 'car', 'Jeep Renegade Trailhawk Club', 7200),
    ('car_gen_369', 'car', 'Jeep Wagoneer Performance', 18100),
    ('car_gen_370', 'car', 'Jeep Grand Cherokee Limited Limited', 13600),
    ('car_gen_371', 'car', 'Land Rover Range Rover SV S', 21800),
    ('car_gen_372', 'car', 'Land Rover Defender 130 RS', 17500),
    ('car_gen_373', 'car', 'Land Rover Freelander GT', 9500),
    ('car_gen_374', 'car', 'Land Rover Range Rover Evoque Track', 12700),
    ('car_gen_375', 'car', 'Land Rover Series III Sport', 6700),
    ('car_gen_376', 'car', 'Mini Cooper S Plus', 8900),
    ('car_gen_377', 'car', 'Mini Cooper SE Edition', 10400),
    ('car_gen_378', 'car', 'Mini Clubman JCW Club', 15000),
    ('car_gen_379', 'car', 'Mini Paceman JCW Performance', 9300),
    ('car_gen_380', 'car', 'Mini Moke Limited', 8000),
    ('car_gen_381', 'car', 'Peugeot 308 GTi S', 11200),
    ('car_gen_382', 'car', 'Peugeot 508 PSE RS', 15800),
    ('car_gen_383', 'car', 'Peugeot 405 Mi16 GT', 9100),
    ('car_gen_384', 'car', 'Peugeot 3008 GT Track', 9500),
    ('car_gen_385', 'car', 'Peugeot RCZ R Sport', 16200),
    ('car_gen_386', 'car', 'Renault Clio RS 182 Plus', 8200),
    ('car_gen_387', 'car', 'Renault Megane R.S. 300 Edition', 13700),
    ('car_gen_388', 'car', 'Renault Alpine A110 R Club', 15000),
    ('car_gen_389', 'car', 'Renault Twingo GT Performance', 7700),
    ('car_gen_390', 'car', 'Renault Zoe E-Tech Limited', 9600),
    ('car_gen_391', 'car', 'Alfa Romeo Giulietta QV S', 10200),
    ('car_gen_392', 'car', 'Alfa Romeo Brera RS', 12100),
    ('car_gen_393', 'car', 'Alfa Romeo 159 GTA GT', 13300),
    ('car_gen_394', 'car', 'Alfa Romeo Tonale Veloce Track', 12000),
    ('car_gen_395', 'car', 'Alfa Romeo Giulia QV Sport', 29000),
    ('car_gen_396', 'car', 'Maserati Quattroporte Trofeo Plus', 24000),
    ('car_gen_397', 'car', 'Maserati Levante Trofeo Edition', 22900),
    ('car_gen_398', 'car', 'Maserati GranTurismo Folgore Club', 38500),
    ('car_gen_399', 'car', 'Maserati Bora Performance', 16700),
    ('car_gen_400', 'car', 'Maserati Merak Limited', 12100),
    ('car_gen_401', 'car', 'Lexus LC500 S', 18900),
    ('car_gen_402', 'car', 'Lexus GS F RS', 20800),
    ('car_gen_403', 'car', 'Lexus IS F GT', 20100),
    ('car_gen_404', 'car', 'Lexus UX F Sport Track', 7800),
    ('car_gen_405', 'car', 'Lexus LX600 Sport', 19100),
    ('car_gen_406', 'car', 'Acura TLX Type S Plus', 14300),
    ('car_gen_407', 'car', 'Acura MDX Type S Edition', 12800),
    ('car_gen_408', 'car', 'Acura RSX Type S Club', 11100),
    ('car_gen_409', 'car', 'Acura RDX A-Spec Performance', 11600),
    ('car_gen_410', 'car', 'Acura ZDX Type S Limited', 24200),
    ('car_gen_411', 'car', 'Infiniti QX80 S', 15000),
    ('car_gen_412', 'car', 'Infiniti QX55 RS', 9600),
    ('car_gen_413', 'car', 'Infiniti G37 IPL GT', 17000),
    ('car_gen_414', 'car', 'Infiniti M56 Track', 22000),
    ('car_gen_415', 'car', 'Infiniti Q50 Eau Rouge Sport', 32500),
    ('car_gen_416', 'car', 'Cadillac CT4-V Blackwing Plus', 19000),
    ('car_gen_417', 'car', 'Cadillac XT6 Sport Edition', 11100),
    ('car_gen_418', 'car', 'Cadillac Lyriq-V Club', 26700),
    ('car_gen_419', 'car', 'Cadillac Eldorado Performance', 11200),
    ('car_gen_420', 'car', 'Cadillac CTS-V Limited', 37900),
    ('car_gen_421', 'car', 'Shelby GT350R S', 21400),
    ('car_gen_422', 'car', 'Shelby GT500KR RS', 43100),
    ('car_gen_423', 'car', 'Shelby Cobra Daytona GT', 19000),
    ('car_gen_424', 'car', 'Shelby Mustang Super Snake Track', 46600),
    ('car_gen_425', 'car', 'Shelby Series 1 Sport', 25500),
    ('car_gen_426', 'car', 'Genesis G80 3.5T Plus', 15000),
    ('car_gen_427', 'car', 'Genesis G90 Edition', 18000),
    ('car_gen_428', 'car', 'Genesis GV70 3.5T Club', 14800),
    ('car_gen_429', 'car', 'Genesis GV80 Performance', 16100),
    ('car_gen_430', 'car', 'Genesis G70 Shooting Brake Limited', 15100),
    ('car_gen_431', 'car', 'Polestar Polestar 3 S', 17900),
    ('car_gen_432', 'car', 'Polestar Polestar 4 RS', 21200),
    ('car_gen_433', 'car', 'Polestar Polestar 6 GT', 45600),
    ('car_gen_434', 'car', 'Polestar Polestar 2 BST 270 Track', 25100),
    ('car_gen_435', 'car', 'Polestar Polestar 5 Sport', 53600),
    ('car_gen_436', 'car', 'BYD Seal U Plus', 18400),
    ('car_gen_437', 'car', 'BYD Han DM-i Edition', 22800),
    ('car_gen_438', 'car', 'BYD Tang EV Club', 21600),
    ('car_gen_439', 'car', 'BYD Atto 3 Performance', 8700),
    ('car_gen_440', 'car', 'BYD Yangwang U9 Limited', 83400),
    ('car_gen_441', 'car', 'Nio ET7 S', 26700),
    ('car_gen_442', 'car', 'Nio ET9 RS', 32400),
    ('car_gen_443', 'car', 'Nio ES8 GT', 28300),
    ('car_gen_444', 'car', 'Nio EP9 Track', 80800),
    ('car_gen_445', 'car', 'Nio EC6 Sport', 23700),
    ('car_gen_446', 'car', 'Xiaomi SU7 Plus', 12400),
    ('car_gen_447', 'car', 'Xiaomi SU7 Pro Edition', 17800),
    ('car_gen_448', 'car', 'Xiaomi SU7 Max Club', 33900),
    ('car_gen_449', 'car', 'Xiaomi YU7 Performance', 33200),
    ('car_gen_450', 'car', 'Xiaomi SU7 Ultra Limited', 98000),
    ('car_gen_451', 'car', 'Pininfarina Battista S', 75100),
    ('car_gen_452', 'car', 'Pininfarina Battista Anniversario RS', 83100),
    ('car_gen_453', 'car', 'Pininfarina B95 GT', 91100),
    ('car_gen_454', 'car', 'Pininfarina Pura Vision Track', 52900),
    ('car_gen_455', 'car', 'Pininfarina Sergio Sport', 32300),
    ('car_gen_456', 'car', 'Hennessey Venom F5 Plus', 73700),
    ('car_gen_457', 'car', 'Hennessey Venom GT Edition', 62200),
    ('car_gen_458', 'car', 'Hennessey Exorcist Club', 53400),
    ('car_gen_459', 'car', 'Hennessey Mammoth 1000 Performance', 53500),
    ('car_gen_460', 'car', 'Hennessey VelociRaptor Limited', 30600),
    ('car_gen_461', 'car', 'SSC Tuatara S', 72500),
    ('car_gen_462', 'car', 'SSC Ultimate Aero RS', 64800),
    ('car_gen_463', 'car', 'SSC Tuatara Striker GT', 87900),
    ('car_gen_464', 'car', 'SSC Tuatara Aggressor Track', 95500),
    ('car_gen_465', 'car', 'SSC Ultimate Aero TT Sport', 75500),
    ('car_gen_466', 'car', 'Zenvo TSR-S Plus', 52800),
    ('car_gen_467', 'car', 'Zenvo ST1 Edition', 54200),
    ('car_gen_468', 'car', 'Zenvo Aurora Club', 90000),
    ('car_gen_469', 'car', 'Zenvo TSR Performance', 69600),
    ('car_gen_470', 'car', 'Zenvo ST1 Powertrain Limited', 69800),
    ('car_gen_471', 'car', 'Apollo IE S', 33700),
    ('car_gen_472', 'car', 'Apollo Intensa Emozione RS', 37300),
    ('car_gen_473', 'car', 'Apollo Evo GT', 41300),
    ('car_gen_474', 'car', 'Apollo Project Evo Track', 44900),
    ('car_gen_475', 'car', 'Apollo Arrow Sport', 62700),
    ('car_gen_476', 'car', 'Noble M600 Plus', 26900),
    ('car_gen_477', 'car', 'Noble M500 Edition', 22200),
    ('car_gen_478', 'car', 'Noble M12 Club', 32700),
    ('car_gen_479', 'car', 'Noble M400 Performance', 21200),
    ('car_gen_480', 'car', 'Noble M600 Speedster Limited', 38400),
    ('car_gen_481', 'car', 'Caterham Seven 620R S', 12700),
    ('car_gen_482', 'car', 'Caterham Seven 420 RS', 9000),
    ('car_gen_483', 'car', 'Caterham Seven 170 GT', 6200),
    ('car_gen_484', 'car', 'Caterham Super Seven Track', 9000),
    ('car_gen_485', 'car', 'Caterham Seven CSR Sport', 15600),
    ('car_gen_486', 'car', 'Morgan Plus Six Plus', 13700),
    ('car_gen_487', 'car', 'Morgan Plus Four Edition', 12000),
    ('car_gen_488', 'car', 'Morgan Aero 8 Club', 17900),
    ('car_gen_489', 'car', 'Morgan 3 Wheeler Performance', 6500),
    ('car_gen_490', 'car', 'Morgan Super 3 Limited', 8700),
    ('car_gen_491', 'car', 'TVR Griffith S', 20100),
    ('car_gen_492', 'car', 'TVR Sagaris RS', 17900),
    ('car_gen_493', 'car', 'TVR Tuscan Speed Six GT', 17200),
    ('car_gen_494', 'car', 'TVR Cerbera Speed 12 Track', 44900),
    ('car_gen_495', 'car', 'TVR Chimaera Sport', 19600),
    ('car_gen_496', 'car', 'De Tomaso P72 Plus', 29400),
    ('car_gen_497', 'car', 'De Tomaso Pantera Edition', 14900),
    ('car_gen_498', 'car', 'De Tomaso Mangusta Club', 12100),
    ('car_gen_499', 'car', 'De Tomaso Guara Performance', 15300)
on conflict (item_id) do update
    set kind = excluded.kind,
        name = excluded.name,
        price = excluded.price,
        active = true;


-- ---------------------------------------------------------------------------
-- 2. Ownership ledger
-- ---------------------------------------------------------------------------
create table if not exists public.wallet_items (
    username    text not null
                references public.users(username) on update cascade on delete cascade,
    item_id     text not null
                references public.store_items(item_id) on update cascade on delete cascade,
    source      text not null default 'buy'
                check (source in ('buy', 'legacy', 'cookie_box', 'free')),
    acquired_at timestamptz not null default now(),
    primary key (username, item_id)
);

create index if not exists lessfun_wallet_items_user_idx on public.wallet_items (username);

alter table public.wallet_items enable row level security;
revoke all on public.wallet_items from anon, authenticated;

drop policy if exists "lessfun_wallet_items_select" on public.wallet_items;
create policy "lessfun_wallet_items_select"
    on public.wallet_items for select
    to anon, authenticated
    using (
        username = (select public.lessfun_current_user())
        or (select public.lessfun_current_user()) = 'TotallyMason'
        or coalesce(current_setting('request.headers', true), '') = ''
    );

-- The owner console can grant or revoke items; normal players cannot write
-- this table at all (buy/sell go through the SECURITY DEFINER RPCs).
drop policy if exists "lessfun_wallet_items_owner_insert" on public.wallet_items;
create policy "lessfun_wallet_items_owner_insert"
    on public.wallet_items for insert
    to anon, authenticated
    with check ((select public.lessfun_current_user()) = 'TotallyMason');

drop policy if exists "lessfun_wallet_items_owner_delete" on public.wallet_items;
create policy "lessfun_wallet_items_owner_delete"
    on public.wallet_items for delete
    to anon, authenticated
    using ((select public.lessfun_current_user()) = 'TotallyMason');

grant select, insert, delete on public.wallet_items to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Backfill what people already own.
--    Cosmetics live in wallets.inventory; cars live in wallets.cars and/or in
--    the equipped._purchases blob used by older clients.
-- ---------------------------------------------------------------------------
insert into public.wallet_items (username, item_id, source)
select distinct w.username, owned.item_id, 'legacy'
from public.wallets w
join public.users u on u.username = w.username
cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(w.inventory) = 'array' then w.inventory else '[]'::jsonb end
) as owned(item_id)
join public.store_items s on s.item_id = owned.item_id and s.kind = 'cosmetic'
on conflict (username, item_id) do nothing;

insert into public.wallet_items (username, item_id, source)
select distinct w.username, owned.item_id, 'legacy'
from public.wallets w
join public.users u on u.username = w.username
cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(w.cars) = 'array' then w.cars else '[]'::jsonb end
) as owned(item_id)
join public.store_items s on s.item_id = owned.item_id and s.kind = 'car'
on conflict (username, item_id) do nothing;

insert into public.wallet_items (username, item_id, source)
select distinct w.username, owned.item_id, 'legacy'
from public.wallets w
join public.users u on u.username = w.username
cross join lateral jsonb_array_elements_text(
    case
        when jsonb_typeof(w.equipped -> '_purchases' -> 'cars') = 'array'
        then w.equipped -> '_purchases' -> 'cars'
        else '[]'::jsonb
    end
) as owned(item_id)
join public.store_items s on s.item_id = owned.item_id and s.kind = 'car'
on conflict (username, item_id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Buy — server price, atomic debit, owned cut to TotallyMason.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_buy(p_token text, p_item_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user  text;
    v_item  public.store_items;
    v_owned boolean;
    v_bal   integer;
begin
    select username into v_user
    from public.sessions
    where token = nullif(btrim(coalesce(p_token, '')), '')
      and expires_at > now();

    if v_user is null then
        return jsonb_build_object('ok', false, 'error', 'Sign in first.');
    end if;

    select * into v_item
    from public.store_items
    where item_id = btrim(coalesce(p_item_id, '')) and active;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'That item is not for sale.');
    end if;

    select exists(
        select 1 from public.wallet_items
        where username = v_user and item_id = v_item.item_id
    ) into v_owned;

    if v_owned then
        return jsonb_build_object('ok', true, 'already', true, 'item_id', v_item.item_id,
                                  'price', v_item.price, 'shells', coalesce((select shells from public.wallets where username = v_user), 100));
    end if;

    perform set_config('lessfun.internal_wallet_write', '1', true);

    if v_item.price > 0 then
        update public.wallets
        set shells = shells - v_item.price,
            updated_at = now()
        where username = v_user
          and shells >= v_item.price
        returning shells into v_bal;

        if not found then
            return jsonb_build_object('ok', false, 'error', 'Not enough Coins.');
        end if;

        if v_user is distinct from 'TotallyMason' then
            insert into public.wallets (username, shells)
            values ('TotallyMason', v_item.price)
            on conflict (username) do update
                set shells = public.wallets.shells + excluded.shells,
                    updated_at = now();
        end if;
    else
        select shells into v_bal from public.wallets where username = v_user;
    end if;

    insert into public.wallet_items (username, item_id, source)
    values (v_user, v_item.item_id, case when v_item.price > 0 then 'buy' else 'free' end)
    on conflict (username, item_id) do nothing;

    return jsonb_build_object(
        'ok', true,
        'item_id', v_item.item_id,
        'kind', v_item.kind,
        'price', v_item.price,
        'shells', coalesce(v_bal, 100)
    );
end;
$$;

grant execute on function public.lessfun_buy(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Sell — half the server price, bought items only.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_sell(p_token text, p_item_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user    text;
    v_item    public.store_items;
    v_source  text;
    v_refund  integer;
    v_bal     integer;
begin
    select username into v_user
    from public.sessions
    where token = nullif(btrim(coalesce(p_token, '')), '')
      and expires_at > now();

    if v_user is null then
        return jsonb_build_object('ok', false, 'error', 'Sign in first.');
    end if;

    select * into v_item
    from public.store_items
    where item_id = btrim(coalesce(p_item_id, ''));

    if not found or v_item.price <= 0 then
        return jsonb_build_object('ok', false, 'error', 'That item cannot be sold.');
    end if;

    select source into v_source
    from public.wallet_items
    where username = v_user and item_id = v_item.item_id;

    if v_source is null then
        return jsonb_build_object('ok', false, 'error', 'You do not own that item.');
    end if;

    if v_source not in ('buy', 'legacy') then
        return jsonb_build_object('ok', false, 'error', 'That item was a free gift and cannot be sold.');
    end if;

    v_refund := floor(v_item.price / 2);

    perform set_config('lessfun.internal_wallet_write', '1', true);

    delete from public.wallet_items
    where username = v_user and item_id = v_item.item_id;

    insert into public.wallets (username, shells, total_earned)
    values (v_user, v_refund, 0)
    on conflict (username) do update
        set shells = public.wallets.shells + excluded.shells,
            updated_at = now()
    returning shells into v_bal;

    return jsonb_build_object('ok', true, 'item_id', v_item.item_id, 'refund', v_refund, 'shells', v_bal);
end;
$$;

grant execute on function public.lessfun_sell(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Cookie box — one unowned cosmetic per 10 minutes, not sellable.
-- ---------------------------------------------------------------------------
create or replace function public.lessfun_cookie_box(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_user text;
    v_last timestamptz;
    v_item public.store_items;
begin
    select username into v_user
    from public.sessions
    where token = nullif(btrim(coalesce(p_token, '')), '')
      and expires_at > now();

    if v_user is null then
        return jsonb_build_object('ok', false, 'error', 'Sign in first.');
    end if;

    select max(acquired_at) into v_last
    from public.wallet_items
    where username = v_user and source = 'cookie_box';

    if v_last is not null and v_last > now() - interval '10 minutes' then
        return jsonb_build_object('ok', false, 'error', 'The next Cookie box unlocks in a few minutes.');
    end if;

    select s.* into v_item
    from public.store_items s
    where s.kind = 'cosmetic'
      and s.price > 0
      and not exists (
          select 1 from public.wallet_items w
          where w.username = v_user and w.item_id = s.item_id
      )
    order by random()
    limit 1;

    if not found then
        return jsonb_build_object('ok', true, 'item_id', null);
    end if;

    insert into public.wallet_items (username, item_id, source)
    values (v_user, v_item.item_id, 'cookie_box')
    on conflict (username, item_id) do nothing;

    return jsonb_build_object('ok', true, 'item_id', v_item.item_id, 'name', v_item.name);
end;
$$;

grant execute on function public.lessfun_cookie_box(text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
