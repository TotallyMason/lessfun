/* ============================================================
   New Vespera — a top-down open-city crime sandbox set in New Vespera
   Steal cars, run jobs, outrun the heat. Canvas 2D, no engine.
   ============================================================ */
(function () {
    'use strict';

    var CELL = 720; 
    var ROAD = 300; 
    var HALF = (CELL - ROAD) / 2;          
    var WALK = 16;
    var RB_X = CELL * 0.5, RB_Y = CELL * 0.5; // spawn roundabout centre
    var RB_ISLAND = 62, RB_OUTER = 160, RB_RING = [84, 113, 142];
    var GRID = 101;                        // half-extent in blocks — a 203 × 203 prebuilt city
    var CITY_NAME = 'NEW VESPERA';
    var BATTERY_KEY = 'lessfun_city_battery';
    function loadBattery() { try { var v = parseInt(localStorage.getItem(BATTERY_KEY), 10); if (isNaN(v)) return 100; return Math.max(0, Math.min(100, v)); } catch (e) { return 100; } }
    function saveBattery() { try { localStorage.setItem(BATTERY_KEY, String(cityBattery)); } catch (e) {} }
    var cityBattery = loadBattery();
    var cityBatteryDrainT = 0;
    var cityBatteryDrainInterval = 10;
    var ALERT_SETTINGS_KEY = 'lessfun_city_alerts';
    function loadAlertSettings() { try { return JSON.parse(localStorage.getItem(ALERT_SETTINGS_KEY) || '{}') || {}; } catch (e) { return {}; } }
    function saveAlertSettings(s) { try { localStorage.setItem(ALERT_SETTINGS_KEY, JSON.stringify(s || {})); } catch (e) {} }
    var alertSettings = loadAlertSettings();
    if (typeof alertSettings.volume !== 'number') alertSettings.volume = 80;
    if (typeof alertSettings.muted !== 'boolean') alertSettings.muted = false;
    if (!alertSettings.tone) alertSettings.tone = 'ding';
    var LOW_POWER_KEY = 'lessfun_city_lowpower';
    function loadLowPower() { try { return localStorage.getItem(LOW_POWER_KEY) === '1'; } catch (e) { return false; } }
    function saveLowPower(v) { try { localStorage.setItem(LOW_POWER_KEY, v ? '1' : '0'); } catch (e) {} }
    var cityLowPower = loadLowPower();
    var cityLowPowerReplaying = false;
    var DISPLAY_SIZE_KEY = 'lessfun_city_display_size';
    var DISPLAY_BRIGHT_KEY = 'lessfun_city_display_bright';
    function loadDisplaySize() { try { var v = Number(localStorage.getItem(DISPLAY_SIZE_KEY)); return (v >= 50 && v <= 150) ? v : 100; } catch (e) { return 100; } }
    function loadDisplayBright() { try { var v = Number(localStorage.getItem(DISPLAY_BRIGHT_KEY)); return (v >= 1 && v <= 100) ? v : 100; } catch (e) { return 100; } }
    function saveDisplaySize(v) { try { localStorage.setItem(DISPLAY_SIZE_KEY, String(v)); } catch (e) {} }
    function saveDisplayBright(v) { try { localStorage.setItem(DISPLAY_BRIGHT_KEY, String(v)); } catch (e) {} }
    var cityDisplaySize = loadDisplaySize();
    var cityDisplayBrightness = loadDisplayBright();
    var BATTERY_USAGE_KEY = 'lessfun_city_battery_usage';
    var BATTERY_USAGE_TIME_KEY = 'lessfun_city_battery_usage_time';
    function loadBatteryUsage() {
        try {
            var t = parseInt(localStorage.getItem(BATTERY_USAGE_TIME_KEY), 10);
            if (isNaN(t) || (Date.now() - t) > 5 * 60 * 1000) return [0,0,0,0,0];
            var raw = localStorage.getItem(BATTERY_USAGE_KEY);
            var arr = raw ? JSON.parse(raw) : null;
            if (Array.isArray(arr) && arr.length === 5) return arr.map(function (n) { var v = Number(n); return isNaN(v) ? 0 : Math.max(0, Math.min(100, v)); });
        } catch (e) {}
        return [0,0,0,0,0];
    }
    function saveBatteryUsage() { try { localStorage.setItem(BATTERY_USAGE_KEY, JSON.stringify(cityBatteryUsage)); localStorage.setItem(BATTERY_USAGE_TIME_KEY, String(Date.now())); } catch (e) {} }
    var cityBatteryUsage = loadBatteryUsage();
    var cityBatteryUsageT = 0;
    var cityBatteryLast = cityBattery;
    var LOOP_R = 21, BELT_R = 38;          // ring highways, measured in blocks from the centre
    var JAIL_I = -15, JAIL_J = 14;         // Vespera Police jail, a real building downtown
    var ONSEN_I = -52, ONSEN_J = 30;       // Tamagawa Onsen, a real building in the suburbs
    var BANK_I = -24, BANK_J = 10;         // Mizuho Bank, left of spawn
    var RANGE_I = 1, RANGE_J = 0;          // Vespera Shooting Range, by the spawn roads
    var YEN_INFL = 160;                    // hyperinflation: every yen amount in the city is 160x
    function y(n) { return n * YEN_INFL; } // inflate a base-yen amount (prices, fares, payouts, pay)
    var QUAKE_SLOT = 150;                  // wall-clock seconds per schedule slot — quakes hit everyone at once
    // deterministic per-slot quake: ~42% of slots shake; magnitude 0.5–9.9 on a steep
    // power curve — small quakes are common, M6+ ~6%, M8+ ~2.5%, M9+ ~1%
    function quakeSlotInfo(slot) {
        var h = hash(S.seed * 0.913 + 11, slot * 3.77);
        if (h > 0.42) return null;
        var r = hash(slot * 9.13, S.seed * 1.31);
        var mag = 0.5 + 9.4 * Math.pow(r, 9);
        var start = slot * QUAKE_SLOT + 20 + hash(slot * 2.17, S.seed * 2.3) * (QUAKE_SLOT - 50);
        var dur = 5 + hash(slot * 4.19, S.seed * 3.1) * 5;
        return { start: start, dur: dur, mag: mag };
    }
    var CHUNK = 6;                         // blocks per streaming chunk (~3.7k world px)
    var CHUNK_CACHE = 1;                   // chunks kept loaded around the player
    var TAU = Math.PI * 2;
    var WORLD_MIN = -GRID * CELL - HALF - 400;
    var WORLD_MAX = GRID * CELL + HALF + 400;
    var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif';

    var canvas = null, ctx = null, stage = null, resizeObs = null, hudCanvas = null, hudCtx = null, minimapCanvas = null, minimapCtx = null;
    var _hudFxState = 0, hudGlass = null, _hudGlassKey = '';
    var raf = 0, running = false, lastFrame = 0;
    var W = 1200, H = 720, DPR = 1;
    var RES_SCALE = 0.30; // render at 30% of the screen's real resolution, upscaled pixelated (retro)
    var keys = {};
    var cityAvoidDebug = true;
    var cheatBuf = '';
    var pointer = { x: 0, y: 0, wx: 0, wy: 0, active: false };
    var joy = { active: false, id: -1, x: 0, y: 0, cx: 0, cy: 0, r: 54, dx: 0, dy: 0 };
    var asphalt = null;
    var glowCache = {};
    var sound = { ctx: null, master: null, buffers: {}, loops: {}, loading: false, crashCd: 0, unlockT: 0 };
    var AUDIO_FILES = {
        engine: 'engine.wav', gun: 'gun_shot.mp3', siren: 'siren.mp3',
        door: 'door.m4a', tank: 'tank.m4a', crash: 'crash.m4a', radio: 'siren.mp3',
        heartbeat: 'heartbeat.mp3', gun_reload: 'gun_reload.mp3',
        rotor: 'rotor.mp3', hover: 'hover.mp3', arrival: 'arrival.mp3', tokyo: 'tokyo_station.mp3',
        earthquake: 'earthquake.wav', familymart: 'familymart.mp3',
        dontdontdonki: 'YTSave.to_YouTube_Media_BlvadQCsAps_DONKI-日文主題曲_008_vbr.mp3'
    };
    var AUDIO_VER = '20261581';

    var PED_COLORS = ['#ffd166', '#5fe7ff', '#ff6f91', '#7dffb0', '#c084fc', '#ff9d5c', '#dfe8f2'];
    var PED_SKINS = ['#f2c9a4', '#e4ab7e', '#cf9068', '#b4744d', '#8e5737', '#6e402a'];
    var PED_PANTS = ['#1a202b', '#252d3a', '#3b3028', '#2c293c', '#444b52', '#5b4a3a'];
    var PED_HAIR = ['#15110d', '#2b1d13', '#4a3323', '#6b4c31', '#9a7a51', '#c1ad8b'];
    var CAR_COLORS = ['#d94f4f', '#4f7fd9', '#d9c04f', '#e6ebf2', '#333a44', '#7a4fd9', '#4fd9a7', '#c46a2e'];
    var CAR_STYLES = ['sedan', 'coupe', 'coupe_rt', 'hatch', 'wagon', 'van', 'van_custom', 'pickup', 'suv', 'taxi', 'sports', 'electric_sedan', 'limo', 'truck', 'bus', 'motorcycle', 'kei', 'drift', 'ambulance', 'firetruck', 'mixer', 'yatai'];
    var PED_ROLES = ['local', 'local', 'business', 'tourist', 'worker', 'courier', 'jogger', 'elder', 'student', 'schoolgirl', 'salaryman', 'vendor'];
    var PED_HATS = ['', '#f0c96a', '#e8eef5', '#d94f4f', '#5fe7ff', '#242b36'];

    function carMass(car) {
        if (!car) return 1;
        if (car.kind === 'tank') return 4;
        if (car.style === 'bus' || car.style === 'firetruck' || car.style === 'mixer' || car.style === 'truck') return 2.5;
        if (car.style === 'motorcycle') return 0.4;
        if (car.style === 'compact' || car.style === 'coupe' || car.style === 'drift') return 0.8;
        return 1;
    }

    function carDims(style) {
        if (style === 'motorcycle') return { w: 34, h: 12 };
        if (style === 'bus') return { w: 96, h: 32 };
        if (style === 'truck') return { w: 64, h: 27 };
        if (style === 'firetruck') return { w: 66, h: 28 };
        if (style === 'mixer') return { w: 64, h: 27 };
        if (style === 'limo') return { w: 88, h: 22 };
        if (style === 'pickup') return { w: 54, h: 25 };
        if (style === 'ambulance') return { w: 52, h: 26 };
        if (style === 'suv') return { w: 50, h: 26 };
        if (style === 'van') return { w: 50, h: 26 };
        if (style === 'van_custom') return { w: 52, h: 27 };
        if (style === 'yatai') return { w: 50, h: 25 };
        if (style === 'wagon') return { w: 50, h: 24 };
        if (style === 'sports') return { w: 47, h: 22 };
        if (style === 'electric_sedan') return { w: 48, h: 24 };
        if (style === 'drift') return { w: 47, h: 22 };
        if (style === 'coupe') return { w: 45, h: 22 };
        if (style === 'coupe_rt') return { w: 44, h: 21 };
        if (style === 'hatch') return { w: 44, h: 23 };
        if (style === 'kei') return { w: 38, h: 19 };
        if (style === 'roadster') return { w: 44, h: 21 };
        if (style === 'minivan') return { w: 54, h: 27 };
        if (style === 'compact') return { w: 42, h: 21 };
        if (style === 'sedan_lux') return { w: 50, h: 24 };
        if (style === 'ute') return { w: 56, h: 26 };
        if (style === 'coupe_gt') return { w: 46, h: 22 };
        if (style === 'micro') return { w: 36, h: 18 };
        if (style === 'panel') return { w: 58, h: 27 };
        if (style === 'cabrio') return { w: 44, h: 22 };
        if (style === 'wagon_x') return { w: 52, h: 24 };
        return { w: 46, h: 24 };
    }

    function carHealth(style) {
        if (style === 'kei') return 100;
        if (style === 'drift' || style === 'yatai') return 120;
        if (style === 'coupe_rt') return 150;
        if (style === 'electric_sedan') return 160;
        if (style === 'van_custom') return 180;
        if (style === 'mixer') return 200;
        if (style === 'firetruck') return 220;
        return 140;
    }

    function pickCarStyle(kind, tid) {
        if (kind === 'police') return 'cruiser';
        if (kind === 'tank') return 'tank';
        var parked = ['sedan', 'coupe', 'coupe_rt', 'hatch', 'wagon', 'van', 'van_custom', 'suv', 'pickup', 'taxi', 'sports', 'electric_sedan', 'motorcycle', 'kei', 'kei', 'yatai', 'roadster', 'minivan', 'compact', 'sedan_lux', 'ute', 'coupe_gt', 'bus', 'bus', 'bus', 'panel', 'cabrio', 'wagon_x'];
        var traffic = ['sedan', 'sedan', 'coupe', 'coupe_rt', 'hatch', 'wagon', 'van', 'van_custom', 'suv', 'suv', 'pickup', 'taxi', 'sports', 'electric_sedan', 'limo', 'truck', 'bus', 'bus', 'bus', 'bus', 'motorcycle', 'motorcycle', 'kei', 'kei', 'kei', 'drift', 'drift', 'ambulance', 'firetruck', 'mixer', 'yatai', 'roadster', 'minivan', 'compact', 'sedan_lux', 'ute', 'coupe_gt', 'bus', 'panel', 'cabrio', 'wagon_x'];
        var pool = kind === 'parked' ? parked : traffic;
        // not seed-locked: each client rolls its own fleet; multiplayer syncs positions every 0.5s
        return pool[Math.floor(Math.random() * pool.length) % pool.length];
    }
    var BUILDINGS = [
        { roof: '#181f29', wall: '#12161d', trim: '#232c38' },
        { roof: '#191823', wall: '#131218', trim: '#242033' },
        { roof: '#171e22', wall: '#10161a', trim: '#1f2c33' },
        { roof: '#1e1a18', wall: '#151110', trim: '#2b2622' },
        { roof: '#141b20', wall: '#0d1114', trim: '#1d2c33' }
    ];
    var NEON = ['#ff4d6d', '#5fe7ff', '#ffd166', '#7dffb0', '#c084fc', '#ff9d5c'];
    // vending machine body colors (red Coke, white coffee, blue Pepsi, midnight) + matching glow
    var VEND_COLORS = ['#c22f35', '#e9e9ee', '#2b6fd6', '#2e3440'];
    var VEND_GLOWS = ['#ff9d8a', '#fff3d6', '#9fdcff', '#c9d6e2'];

    var cityMp = {
        active: false, ready: false, channel: null, id: '', name: '',
        players: [], remotes: {}, lastSend: 0, status: '', joinedAt: 0,
        rideId: '', rideDist: 0, rideTaxi: false, rideHost: '',
        lastCabX: 0, lastCabY: 0, hostId: '', lastWorldSend: 0, tempInit: false,
        channelName: 'lessfun-city-heat-public-v1',
        pendingCallTo: ''
    };

    var S = {
        started: false, over: false, time: 0, seed: 0,
        blocks: [], buildings: [], trees: [], props: [], cars: [], peds: [],
        bullets: [], parts: [], pickups: [], skids: [], poles: [], wireSpans: [],
        zooAnimals: [], boats: [],
        player: null,         cam: { x: 0, y: 0, zoom: 1, rot: 0, killZoomT: 0, killCamT: 0, killX: 0, killY: 0 },
        mission: null, missionsDone: 0, missionCool: 0,
        wanted: 0, wantedCool: 0, wantedFlash: 0, crimes: 0,
        toast: '', toastColor: '#eaf6ff', toastT: 0,
        hintT: 0, trafficTimer: 0, copTimer: 0, trafficTarget: 36, garageSpawned: false,
        carSeq: 0,
        nav: { points: [], old: null, mix: 1, key: '', t: 0, px: 0, py: 0, goalX: 0, goalY: 0, dist: 0 },
        anim: null, tankTimer: 0, fade: null,
        helis: [], heliTimer: 0,
        hidden: false, redCd: 0, inBox: false,
        lastSeen: { x: 0, y: 0 }, killReason: '', wantedReason: '',
        scene: 'city', wh: null, whSave: null, whJob: null, talk: null, npcChat: null,
        chunks: {}, chunkQ: [], chunkKey: '', district: '',
        footCops: [], footTimer: 0, arrestT: 0, jailed: false, jailT: 0, copCap: 5,
        best: 0, phone: { x: 0, y: 0 }, enteredCar: false,
        mapOpen: false, waypoint: null, pois: [], mapHits: [], mapCanvas: null, mapKey: '', heatBuf: null,
        home: null, shift: null, totalEarned: 0, saveT: 0,
        atmHoldStart: 0, atmRobbed: false,
        taxi: null, taxiFleet: null,
        heist: null, heistCool: 0,
        followCar: null, followTimer: 0, roadRageTarget: null, roadRagePed: null, roadRageWait: 0,
        tornado: null, tornadoPending: null, tornadoAutoT: 120,
        tsunami: null, tsunamiPending: null, tsunamiAutoT: 120,
        temp: 30, shots: 0, shotHeatLevel: 0
    };

    var OUTFITS = [
        { name: 'Street Cyan', jacket: '#5fe7ff', trim: '#1a5566', pants: '#101722', skin: '#f0d6b8', hair: '#141b24', boots: '#070b10' },
        { name: 'Neon Pink', jacket: '#ff6f91', trim: '#7a2a45', pants: '#1a1424', skin: '#f0d6b8', hair: '#3a2233', boots: '#0a0a12' },
        { name: 'Gold Suit', jacket: '#ffd166', trim: '#8a6a1f', pants: '#2a2418', skin: '#f0d6b8', hair: '#2a1d15', boots: '#171208' },
        { name: 'Shadow', jacket: '#2b3140', trim: '#0b0e14', pants: '#0b0e14', skin: '#e0b48f', hair: '#101010', boots: '#05070a' },
        { name: 'Emerald', jacket: '#7dffb0', trim: '#1f5a3a', pants: '#101f18', skin: '#e8c09a', hair: '#2a1d15', boots: '#07130c' },
        { name: 'Royal Purple', jacket: '#c084fc', trim: '#4a2a7a', pants: '#1a1424', skin: '#f0d6b8', hair: '#2a1d15', boots: '#0c0814' },
        { name: 'White Cloth', jacket: '#f5f7fb', trim: '#d7dde8', pants: '#eef1f6', skin: '#f0d6b8', hair: '#141b24', boots: '#b8bec8' }
    ];
    var OUTFIT_KEY = 'lessfun_city_outfit';
    function loadOutfit() {
        try {
            var n = parseInt(localStorage.getItem(OUTFIT_KEY), 10);
            if (!isFinite(n) || n < 0 || n >= OUTFITS.length) return 0;
            return n;
        } catch (e) { return 0; }
    }
    function saveOutfit() {
        if (!S.player) return;
        try { localStorage.setItem(OUTFIT_KEY, String(Number(S.player.outfit) || 0)); } catch (e) {}
    }
    function playerOutfit() {
        var p = S.player;
        var i = p ? clamp(p.outfit || 0, 0, OUTFITS.length - 1) : 0;
        return OUTFITS[i];
    }
    var SKINS = ['#f0d6b8', '#e8c09a', '#d8a67c', '#c68e62', '#a86b45', '#7d4c2e'];
    var SKIN_KEY = 'lessfun_city_skin';
    function loadSkin() {
        try {
            var n = parseInt(localStorage.getItem(SKIN_KEY), 10);
            if (!isFinite(n) || n < 0 || n >= SKINS.length) return 0;
            return n;
        } catch (e) { return 0; }
    }
    function saveSkin() {
        if (!S.player) return;
        try { localStorage.setItem(SKIN_KEY, String(Number(S.player.skin) || 0)); } catch (e) {}
    }
    var PHONE_CASE_KEY = 'lessfun_phone_case';
    var PHONE_CASES = ['#ff4d6d', '#4da6ff', '#ffd166', '#7dffb0', '#ffffff', '#000000', '#b388ff'];
    function loadPhoneCase() {
        try { var c = localStorage.getItem(PHONE_CASE_KEY); if (PHONE_CASES.indexOf(c) >= 0) return c; } catch (e) {}
        return null;
    }
    function savePhoneCase(c) {
        try { if (c) localStorage.setItem(PHONE_CASE_KEY, c); else localStorage.removeItem(PHONE_CASE_KEY); } catch (e) {}
    }
    function applyPhoneCase() {
        var el = document.getElementById('chPhone');
        if (!el) return;
        var c = loadPhoneCase();
        if (c) { el.classList.add('has-case'); el.style.setProperty('--case-color', c); }
        else { el.classList.remove('has-case'); el.style.removeProperty('--case-color'); }
    }
    var PHONE_MODEL_KEY = 'lessfun_phone_model';
    function loadPhoneModel() {
        try { return localStorage.getItem(PHONE_MODEL_KEY) || null; } catch (e) { return null; }
    }
    function savePhoneModel(model) {
        try { if (model) localStorage.setItem(PHONE_MODEL_KEY, model); else localStorage.removeItem(PHONE_MODEL_KEY); } catch (e) {}
    }
    function playerSkin() {
        var p = S.player;
        var i = p ? clamp(p.skin || 0, 0, SKINS.length - 1) : 0;
        return SKINS[i];
    }
    function citySetSkin(i) {
        var idx = clamp(Number(i) || 0, 0, SKINS.length - 1);
        if (S.player) { S.player.skin = idx; saveSkin(); }
        var els = document.querySelectorAll('.ch-skin-swatch');
        for (var k = 0; k < els.length; k++) {
            els[k].classList.toggle('is-on', Number(els[k].getAttribute('data-skin')) === idx);
        }
    }
    var HAIRS = [
        { name: 'Short Black', color: '#141b24', style: 'short' },
        { name: 'Brown Crop', color: '#4a3323', style: 'short' },
        { name: 'Blonde Spikes', color: '#d9b36c', style: 'spiky' },
        { name: 'Long Raven', color: '#1a1f2b', style: 'long' },
        { name: 'Red Bun', color: '#8a2f1f', style: 'bun' },
        { name: 'Silver Mohawk', color: '#c9d2dd', style: 'mohawk' },
        { name: 'Bald', color: '#000000', style: 'bald' }
    ];
    var HAIR_KEY = 'lessfun_city_hair';
    function loadHair() {
        try {
            var n = parseInt(localStorage.getItem(HAIR_KEY), 10);
            if (!isFinite(n) || n < 0 || n >= HAIRS.length) return 0;
            return n;
        } catch (e) { return 0; }
    }
    function saveHair() {
        if (!S.player) return;
        try { localStorage.setItem(HAIR_KEY, String(Number(S.player.hair) || 0)); } catch (e) {}
    }
    function playerHair() {
        var p = S.player;
        var i = p ? clamp(p.hair || 0, 0, HAIRS.length - 1) : 0;
        return HAIRS[i];
    }
    function citySetHair(i) {
        var idx = clamp(Number(i) || 0, 0, HAIRS.length - 1);
        if (S.player) { S.player.hair = idx; saveHair(); }
        var els = document.querySelectorAll('.ch-hair-swatch');
        for (var k = 0; k < els.length; k++) {
            els[k].classList.toggle('is-on', Number(els[k].getAttribute('data-hair')) === idx);
        }
    }

    /* ------------------------- bank heists ------------------------- */
    var HEIST_TARGETS = [
        { name: 'Mizuho Bank', interior: 'KESSLER BANK', x: (BANK_I + 0.5) * CELL, y: (BANK_J + 0.5) * CELL, payout: y(3400), drill: 14, wanted: 'the Mizuho Bank robbery', label: 'DRILL THE VAULT' },
        { name: 'Ginza Jewelry', interior: 'GINZA JEWELRY', x: (16 + 0.5) * CELL, y: (-4 + 0.5) * CELL, payout: y(2800), drill: 11, wanted: 'the Ginza jewelry heist', label: 'CRACK THE SAFE' },
        { name: 'Kabukicho Casino Vault', interior: 'CASINO VAULT', x: (0 + 0.5) * CELL, y: (17 + 0.5) * CELL, payout: y(4200), drill: 17, wanted: 'the casino vault job', label: 'BREACH THE VAULT' },
        { name: 'Port Armored Truck', interior: 'ARMORED TRUCK', x: (58 + 0.5) * CELL, y: (64 + 0.5) * CELL, payout: y(2600), drill: 9, wanted: 'the armored truck robbery', label: 'OPEN THE TRUCK' }
    ];
    var HEIST_DROPS = [
        { name: 'Wharf 9 Freight', x: (58 + 0.5) * CELL, y: (68 + 0.5) * CELL },
        { name: 'Chiba Salvage', x: (27 + 0.5) * CELL, y: (8 + 0.5) * CELL },
        { name: 'Tomei Truck Stop', x: (-27 + 0.5) * CELL, y: (-8 + 0.5) * CELL }
    ];
    var HEIST_BASE_PAY = y(3400);
    var HEIST_DRILL_TIME = 14;
    var HEIST_ESCAPE_BASE = 40;
    var HEIST_ESCAPE_PER_UNIT = 380;

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function len(x, y) { return Math.sqrt(x * x + y * y); }
    function vib(ms) { try { if (navigator && navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
    function norm(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
    function hash(a, b) {
        var n = Math.sin(a * 127.1 + b * 311.7 + S.seed * 0.017) * 43758.5453123;
        return n - Math.floor(n);
    }
    function inView(x, y, pad) {
        var vw = W / S.cam.zoom, vh = H / S.cam.zoom;
        return Math.abs(x - S.cam.x) < vw / 2 + (pad || 120) && Math.abs(y - S.cam.y) < vh / 2 + (pad || 120);
    }
    function distToPlayer(x, y) {
        var p = S.player;
        if (!p) return 99999;
        return len(x - p.x, y - p.y);
    }
    function playerX() { var p = S.player; return p.car ? p.car.x : p.x; }
    function playerY() { var p = S.player; return p.car ? p.car.y : p.y; }

    function speak(name, line) {
        S.talk = { name: name || 'VESPERA', line: line, t: 8 };
    }

    /* ------------------------- NPC Dialogue (Gemma 3:1B via Worker) ------------------------- */

    // LLM Worker service for NPC dialogue generation
    var llmService = null;
    var llmLoading = false;
    var llmProgress = 0;

    // Main thread communication handler for LLM worker
    function initLlmService() {
        // DISABLED: NPCs use fallback dialogue only (no LLM)
        llmService = { ready: false, loading: false, callbacks: {}, messageId: 0, init: function() { return Promise.resolve(false); }, generate: function() { return Promise.resolve(null); } };
        return Promise.resolve(false);
    }
    
    // Generate NPC dialogue through the Cloudflare Worker, with a local fallback.
    async function generateNpdialogue(npc, context) {
        var role = (npc && npc.role) || 'local';
        var name = (npc && npc.name) || role;
        var activity = (context && context.activity) || 'walking around the city';
        var situation = (context && context.situation) || 'general';
        var dist = (context && context.distance != null) ? context.distance : null;
        var distText = dist != null ? ' The player is about ' + Math.round(dist) + ' units away from you.' : '';
        var systemPrompt = 'You are ' + name + ', a ' + role + ' in the cyberpunk city of Vespera. ' +
            'You are currently ' + activity + '.' + distText + ' The player is talking to you. ' +
            'Reply with one short, natural line in character. Stay under 120 characters. ' +
            'Do not mention being an AI or a language model.';
        var userMessage = (context && context.message) ? String(context.message) : 'Hello. What are you up to?';
        var userPrompt = 'Player: ' + userMessage;
        try {
            var res = await fetch('https://milo-proxy.masonwongyijie-c99.workers.dev', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: 'nemotron-3.5-super-vl-120b-a12b',
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt }
                    ],
                    temperature: 0.9,
                    max_tokens: 100,
                    stream: false,
                    chat_template_kwargs: { enable_thinking: false }
                })
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            var data = await res.json();
            var content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
            if (content) return String(content).trim().replace(/^["']|["']$/g, '').slice(0, 160);
        } catch (e) {
            console.log('NPC dialogue failed, using fallback:', e.message);
        }
        return generateFallbackDialogue(npc, context);
    }

    // Fallback dialogue generator for when LLM isn't ready
    function generateFallbackDialogue(npc, context) {
        var cityThemes = [
            'The neon signs never go out in Vespera.',
            'I used to work the night shift at the casino.',
            'The docks have been quiet lately - too quiet.',
            'Keep your distance from the cops on the beltway.',
            'There\'s a hidden entrance to the city from the subway.',
            'I heard the mayor is taking bribes from the casino.',
            'The water taste funny since the dam update.',
            'Never trust the ambulance drivers at night.',
            'There\'s a stash of yen behind the old mural.',
            'The street cats have taken over the alleyways.'
        ];
        
        var baseLine = cityThemes[Math.floor(Math.random() * cityThemes.length)];
        
        // Add context-specific variations
        if (context.situation === 'police') {
            baseLine += ' Keep your head down.';
        } else if (context.situation === 'urgent') {
            baseLine += ' You don\'t have much time.';
        } else if (context.situation === 'safe') {
            baseLine += ' It\'s quiet tonight.';
        }
        
        return baseLine;
    }

    // Simple random fallback for timeout/error cases
    function getRandomFallbackDialogue() {
        const fallbacks = [
            "Hello there! The city is bustling today.",
            "I've got some business to attend to, sorry.",
            "The neon lights are beautiful tonight, aren't they?",
            "Watch out for the rain - it's been coming down hard.",
            "You look like someone who appreciates good style.",
            "There's a great food stall down the street, try it!",
            "The skyline looks incredible from up here.",
            "I heard there's a new club opening near the docks.",
            "Take care, the streets can be dangerous at night.",
            "Nice weather we're having - for now."
        ];
        return fallbacks[Math.floor(Math.random() * fallbacks.length)];
    }

    // Initialize LLM service when game starts
    function startChatSystem() {
        if (!llmService) {
            llmService = initLlmService();
            llmService.init().catch(e => {
                console.log('LLM initialization will retry on next game start');
            });
        }
    }

    var PED_LINES = [
        'Beautiful day to get robbed in Vespera.',
        'You look like you need a job. Try the casino or the diner.',
        'The beltway is fast if you can dodge the trucks.',
        'I heard the jail only takes your yen. Not your guns.',
        'Buy a place in the suburbs. Trust me.',
        'The Commercial District has everything. Even a realty desk.',
        'Do not swim in the docks. Just do not.',
        'My cousin deals cards at the Golden Ace.',
        'Keep your head down around the cops.',
        'If you find a yellow phone, pick it up.'
    ];

    function toast(text, color) {
        S.toast = text;
        S.toastColor = color || '#eaf6ff';
        S.toastT = 2.6;
    }

    /* ------------------------- audio ------------------------- */

    function cityGlobalMuted() {
        try { return localStorage.getItem('lessfun_mute_all') === 'true'; } catch (e) { return false; }
    }
    function citySetMuted(on) {
        if (!sound.master) return;
        try { sound.master.gain.value = on ? 0 : 0.85; } catch (e) {}
    }
    function initAudio() {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!sound.ctx) {
            try { sound.ctx = new AC(); } catch (e) { return; }
            var comp = sound.ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.knee.value = 24;
            comp.ratio.value = 8;
            comp.attack.value = 0.004;
            comp.release.value = 0.22;
            sound.master = sound.ctx.createGain();
            sound.master.gain.value = cityGlobalMuted() ? 0 : 0.85;
            sound.master.connect(comp);
            comp.connect(sound.ctx.destination);
            loadAudio();
        }
        if (sound.ctx.state === 'suspended') {
            try { sound.ctx.resume(); } catch (e) {}
        }
    }

    function loadAudio() {
        if (!sound.ctx || sound.loading) return;
        sound.loading = true;

        function fetchAudio(name, attempt) {
            fetch('audio/city/' + AUDIO_FILES[name] + '?v=' + AUDIO_VER)
                .then(function (res) {
                    if (!res.ok) throw new Error('audio');
                    return res.arrayBuffer();
                })
                .then(function (buf) { return sound.ctx.decodeAudioData(buf); })
                .then(function (decoded) { sound.buffers[name] = decoded; })
                .catch(function () {
                    if (attempt < 2 && sound.ctx) {
                        setTimeout(function () { fetchAudio(name, attempt + 1); }, 450);
                    }
                });
        }

        Object.keys(AUDIO_FILES).forEach(function (name) { fetchAudio(name, 0); });
    }

    function startAudioLoop(name, bufferName) {
        var loop = sound.loops[name];
        if (loop) return loop;
        if (!sound.ctx || !sound.buffers[bufferName]) return null;
        var src = sound.ctx.createBufferSource();
        src.buffer = sound.buffers[bufferName];
        src.loop = true;
        var gain = sound.ctx.createGain();
        gain.gain.value = 0;
        var pan = sound.ctx.createStereoPanner ? sound.ctx.createStereoPanner() : null;
        src.connect(gain);
        if (pan) { gain.connect(pan); pan.connect(sound.master); }
        else gain.connect(sound.master);
        try { src.start(0); } catch (e) { return null; }
        loop = sound.loops[name] = { src: src, gain: gain, pan: pan };
        return loop;
    }

    function setAudioLoop(name, bufferName, vol, rate, panVal) {
        if (!sound.ctx) return;
        if (vol <= 0.001 && !sound.loops[name]) return;
        var loop = startAudioLoop(name, bufferName);
        if (!loop) return;
        var t = sound.ctx.currentTime;
        loop.gain.gain.setTargetAtTime(Math.max(0, vol), t, 0.07);
        if (loop.src.playbackRate) loop.src.playbackRate.setTargetAtTime(clamp(rate || 1, 0.25, 3), t, 0.06);
        if (loop.pan) loop.pan.pan.setTargetAtTime(clamp(panVal || 0, -1, 1), t, 0.09);
    }

    function playSfx(name, vol, rate, dur, panVal) {
        if (!sound.ctx || !sound.buffers[name]) return;
        var src = sound.ctx.createBufferSource();
        src.buffer = sound.buffers[name];
        src.playbackRate.value = clamp(rate || 1, 0.25, 3);
        var gain = sound.ctx.createGain();
        gain.gain.value = Math.max(0, vol);
        var pan = sound.ctx.createStereoPanner ? sound.ctx.createStereoPanner() : null;
        src.connect(gain);
        if (pan) { pan.pan.value = clamp(panVal || 0, -1, 1); gain.connect(pan); pan.connect(sound.master); }
        else gain.connect(sound.master);
        var t = sound.ctx.currentTime;
        if (dur && dur > 0) {
            gain.gain.setValueAtTime(gain.gain.value, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
            try { src.stop(t + dur + 0.03); } catch (e) {}
        }
        try { src.start(0); } catch (e) {}
    }

    // Play a clip and cut it off at an exact time — no fade ramp, so long jingles
    // (like the FamilyMart chime) stop cleanly instead of fading to nothing.
    function playSfxClip(name, vol, rate, dur, panVal) {
        if (!sound.ctx || !sound.buffers[name]) return;
        var src = sound.ctx.createBufferSource();
        src.buffer = sound.buffers[name];
        src.playbackRate.value = clamp(rate || 1, 0.25, 3);
        var gain = sound.ctx.createGain();
        gain.gain.value = Math.max(0, vol);
        var pan = sound.ctx.createStereoPanner ? sound.ctx.createStereoPanner() : null;
        src.connect(gain);
        if (pan) { pan.pan.value = clamp(panVal || 0, -1, 1); gain.connect(pan); pan.connect(sound.master); }
        else gain.connect(sound.master);
        var t = sound.ctx.currentTime;
        try { src.start(t); } catch (e) {}
        if (dur && dur > 0) { try { src.stop(t + dur); } catch (e) {} }
    }

    function stopAudioLoop(name) {
        var loop = sound.loops[name];
        if (!loop) return;
        try { loop.src.stop(); } catch (e) {}
        try { loop.src.disconnect(); } catch (e) {}
        delete sound.loops[name];
    }

    function stopAllAudio() {
        Object.keys(sound.loops).forEach(stopAudioLoop);
        if (sound.ctx) {
            try { sound.ctx.close(); } catch (e) {}
        }
        sound.ctx = null;
        sound.master = null;
        sound.buffers = {};
        sound.loops = {};
        sound.loading = false;
    }

    function nearestHeat(x, y, range) {
        var best = null, bd = range || 1900;
        for (var i = 0; i < S.cars.length; i++) {
            var c = S.cars[i];
            if (c.dead || c === S.player.car || !c.police) continue;
            var d = len(c.x - x, c.y - y);
            if (d < bd) { bd = d; best = c; }
        }
        return best;
    }

    function updateAudio(dt) {
        if (!sound.ctx) return;
        if (sound.crashCd > 0) sound.crashCd -= dt;
        var p = S.player;
        if (!p) return;
        var car = p.car;
        var live = S.started && !S.over;

        if (live && car && !car.tank) {
            var sp = len(car.vx, car.vy);
            var rev = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
            var rate = 0.62 + Math.min(1.45, Math.abs(rev) / 560 * 1.35);
            if (rev < -20) rate *= 0.82;
            setAudioLoop('engine', 'engine', 0.22 + Math.min(0.28, sp / 900), rate, 0);
        } else {
            setAudioLoop('engine', 'engine', 0, 1, 0);
        }

        if (live && car && car.tank) {
            var tsp = len(car.vx, car.vy);
            setAudioLoop('tank', 'tank', 0.42 + Math.min(0.16, tsp / 900), 0.95 + Math.min(0.18, tsp / 700), 0);
        } else {
            var et = null, etd = 1300;
            if (live) {
                for (var ti = 0; ti < S.cars.length; ti++) {
                    var tc = S.cars[ti];
                    if (!tc.tank || !tc.police || tc.dead) continue;
                    var td = len(tc.x - playerX(), tc.y - playerY());
                    if (td < etd) { etd = td; et = tc; }
                }
            }
            if (et) {
                setAudioLoop('tank', 'tank', clamp(1 - etd / 1300, 0, 1) * 0.3, 0.9, clamp((et.x - playerX()) / 700, -1, 1));
            } else if (sound.loops.tank) {
                setAudioLoop('tank', 'tank', 0, 1, 0);
            }
        }

        // nearest helicopter we're NOT flying in (police choppers + parked choppers)
        var heliNear = null, heliDist = 2600;
        var pHeli = S.player && S.player.car && S.player.car.heli;
        if (!pHeli) {
            for (var hi = 0; hi < S.helis.length; hi++) {
                var hd = len(S.helis[hi].x - playerX(), S.helis[hi].y - playerY());
                if (hd < heliDist) { heliDist = hd; heliNear = S.helis[hi]; }
            }
            for (var ci = 0; ci < S.cars.length; ci++) {
                var hc = S.cars[ci];
                if (!hc.heli || hc.dead || (S.player && hc === S.player.car)) continue;
                var cd = len(hc.x - playerX(), hc.y - playerY());
                if (cd < heliDist) { heliDist = cd; heliNear = hc; }
            }
        }
        if (pHeli) {
            // in the chopper ourselves: close blades loop, constant volume
            setAudioLoop('rotor', 'rotor', 0.42, 1.9, 0);
            if (sound.loops.hover) setAudioLoop('hover', 'hover', 0, 1, 0);
        } else if (heliNear) {
            // close to a helicopter but not in it: distant hovering, softer the farther away
            setAudioLoop('hover', 'hover', clamp(1 - heliDist / 2600, 0, 1) * 0.6, 1, clamp((heliNear.x - playerX()) / 900, -1, 1));
            if (sound.loops.rotor) setAudioLoop('rotor', 'rotor', 0, 1.7, 0);
        } else {
            if (sound.loops.rotor) setAudioLoop('rotor', 'rotor', 0, 1.7, 0);
            if (sound.loops.hover) setAudioLoop('hover', 'hover', 0, 1, 0);
        }

        var cop = live && S.wanted > 0.05 ? nearestHeat(playerX(), playerY(), 1900) : null;
        
        // Heartbeat sound when wanted but no immediate police threat
        if (S.wanted > 0.05 && !cop && !sound.loops.heartbeat) {
            setAudioLoop('heartbeat', 'heartbeat', 0.15, 1, 0);
        } else if ((S.wanted <= 0.05 || cop) && sound.loops.heartbeat) {
            setAudioLoop('heartbeat', 'heartbeat', 0, 1, 0);
        }
        
        if (cop) {
            var d = len(cop.x - playerX(), cop.y - playerY());
            var vol = clamp(1 - d / 1700, 0, 1) * 0.46;
            var pan = clamp((cop.x - playerX()) / 620, -1, 1);
            // Use new cinematic police siren with varying pitch for drama
            var sirenRate = 0.9 + Math.sin(S.time * 0.02) * 0.1;
            setAudioLoop('sirenCop', 'siren', vol, sirenRate, pan);
            
            // Play radio chatter during high wanted levels (uses same siren buffer as fallback)
            if (S.wanted > 0.5 && !sound.loops.radio) {
                setAudioLoop('radio', 'siren', clamp(vol * 0.3, 0, 0.15), 0.95 + Math.sin(S.time * 0.04) * 0.05, pan);
            } else if (S.wanted <= 0.5 && sound.loops.radio) {
                setAudioLoop('radio', 'siren', 0, 0.95, 0);
            }
        } else {
            setAudioLoop('sirenCop', 'siren', 0, 1, 0);
            setAudioLoop('radio', 'siren', 0, 0.95, 0);
        }
    }

    /* ------------------------- world ------------------------- */

    function buildingHeight(kind, seed) {
        var t = hash(seed, 26);
        if (kind === 'downtown') return 78 + t * 112;
        if (kind === 'casino') return 46 + t * 74;
        if (kind === 'apartment') return 34 + t * 46;
        if (kind === 'house') return 12 + t * 10;
        if (kind === 'warehouse') return 20 + t * 16;
        if (kind === 'hangar') return 16 + t * 12;
        if (kind === 'restaurant') return 16 + t * 14;
        if (kind === 'landmark') return 60 + t * 90;
        if (kind === 'shop') return 24 + t * 30;
        if (kind === 'jail') return 54 + t * 20;
        if (kind === 'shooting') return 78 + t * 18;
        return 26 + t * 38;
    }

    function kindPalette(kind, seed) {
        var pal = {
            downtown: { roof: '#2a3a4a', wall: '#1b2a38', trim: '#4d7893' },
            casino: { roof: '#3a2b46', wall: '#261c33', trim: '#8b5fb0' },
            house: { roof: '#3a2f24', wall: '#2a221a', trim: '#6b5a45' },
            warehouse: { roof: '#2c3a40', wall: '#1e2a2f', trim: '#4f6a72' },
            hangar: { roof: '#333a40', wall: '#242a30', trim: '#5c6a73' },
            restaurant: { roof: '#3a2a22', wall: '#2a1e18', trim: '#7a4a35' },
            apartment: { roof: '#302e3a', wall: '#211f2a', trim: '#514a66' },
            landmark: { roof: '#3a352a', wall: '#282419', trim: '#7d6a3d' },
            shop: { roof: '#3c2c40', wall: '#2a1f2e', trim: '#8a5f9c' },
            jail: { roof: '#2c3b4d', wall: '#1d2a38', trim: '#587a9c' },
            hospital: { roof: '#1a3a3a', wall: '#122a2a', trim: '#4affdd' },
            shooting: { roof: '#7a1c1c', wall: '#4a1111', trim: '#ff5a4d' }
        }[kind];
        return pal || BUILDINGS[Math.floor(hash(seed, 2) * BUILDINGS.length) % BUILDINGS.length];
    }

    function addBuilding(x, y, w, h, seed, bcx, bcy, kind) {
        kind = kind || 'office';
        var pal = kindPalette(kind, seed);
        var units = [];
        var count = 1 + Math.floor(hash(seed, 4) * 3);
        for (var i = 0; i < count; i++) {
            var uw = 12 + hash(seed + i, 6) * 26;
            var uh = 10 + hash(seed + i, 8) * 22;
            units.push({
                x: x + 10 + hash(seed + i, 10) * Math.max(4, w - uw - 20),
                y: y + 10 + hash(seed + i, 12) * Math.max(4, h - uh - 20),
                w: uw, h: uh
            });
        }
        var neonChance = kind === 'casino' ? 1 : (kind === 'restaurant' || kind === 'shop' ? 0.85 : (kind === 'house' ? 0 : 0.22));
        var neon = hash(seed, 14) < neonChance ? NEON[Math.floor(hash(seed, 16) * NEON.length) % NEON.length] : null;
        // Warehouses get an open loading bay on the side facing the road.
        var bay = null;
        var bayChance = kind === 'warehouse' ? 0.94 : (kind === 'hangar' ? 0.5 : (kind === 'downtown' ? 0.05 : 0.36));
        if (hash(seed, 24) < bayChance && w > 158 && h > 158) {
            var dep = 78;
            var span = Math.min(108, Math.min(w, h) - 44);
            var mx = x + w / 2, my = y + h / 2;
            var ox = mx - (bcx == null ? mx : bcx);
            var oy = my - (bcy == null ? my : bcy);
            if (Math.abs(ox) >= Math.abs(oy)) {
                bay = ox >= 0
                    ? { x: x + w - dep, y: my - span / 2, w: dep, h: span, side: 'right' }
                    : { x: x, y: my - span / 2, w: dep, h: span, side: 'left' };
            } else {
                bay = oy >= 0
                    ? { x: mx - span / 2, y: y + h - dep, w: span, h: dep, side: 'bottom' }
                    : { x: mx - span / 2, y: y, w: span, h: dep, side: 'top' };
            }
        }
        S.buildings.push({
            x: x, y: y, w: w, h: h, roof: pal.roof, wall: pal.wall, trim: pal.trim,
            units: units, neon: neon, ant: hash(seed, 18) < 0.4,
            antX: x + 14 + hash(seed, 20) * Math.max(4, w - 28),
            antY: y + 14 + hash(seed, 22) * Math.max(4, h - 28),
            bay: bay, warehouse: !!bay, kind: kind, hgt: buildingHeight(kind, seed), seed: seed
        });
    }

    function genCity(cx, cy, seed, kind) {
        kind = kind || 'office';
        var inner = HALF - WALK - 6;
        var wide = kind === 'warehouse' || kind === 'hangar';
        if (wide || hash(seed, 30) < 0.2) {
            var w = inner * (1.28 + hash(seed, 32) * 0.2);
            var h = inner * (1.24 + hash(seed, 34) * 0.22);
            addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.5, cx, cy, kind);
            if (kind === 'warehouse' && hash(seed, 36) < 0.5) {
                S.props.push({ x: cx + inner * 0.2, y: cy - inner * 0.32, w: 46, h: 22, a: 0, kind: 'container' });
            }
            return;
        }
        var cells = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        var skipChance = kind === 'downtown' ? 0.28 : (kind === 'casino' ? 0.2 : 0.14);
        for (var i = 0; i < 4; i++) {
            if (hash(seed + i * 1.7, 40) < skipChance) continue;
            var qx = cells[i][0], qy = cells[i][1];
            var bw = inner * (0.52 + hash(seed + i, 42) * 0.3);
            var bh = inner * (0.52 + hash(seed + i, 44) * 0.3);
            var px = cx + qx * inner * 0.5 + (hash(seed + i, 46) - 0.5) * 14;
            var py = cy + qy * inner * 0.5 + (hash(seed + i, 48) - 0.5) * 14;
            addBuilding(px - bw / 2, py - bh / 2, bw, bh, seed + i * 3.3, cx, cy, kind);
        }
    }

    function genHouses(cx, cy, seed) {
        var inner = HALF - WALK - 10;
        var n = 3 + Math.floor(hash(seed, 130) * 3);
        for (var i = 0; i < n; i++) {
            var qx = i % 2 === 0 ? -1 : 1;
            var qy = i < 2 ? -1 : 1;
            var w = 118 + hash(seed + i, 132) * 52;
            var h = 100 + hash(seed + i, 134) * 46;
            var px = cx + qx * inner * 0.46 + (hash(seed + i, 136) - 0.5) * 18;
            var py = cy + qy * inner * 0.46 + (hash(seed + i, 138) - 0.5) * 18;
            addBuilding(px - w / 2, py - h / 2, w, h, seed + i * 2.3, cx, cy, 'house');
            S.props.push({ x: px + (qx > 0 ? -w * 0.18 : w * 0.18), y: py + h * 0.68, w: 34, h: 22, a: 0, kind: 'driveway' });
        }
        for (var t = 0; t < 4; t++) {
            S.trees.push({
                x: cx + (hash(seed + t, 142) - 0.5) * (HALF - WALK - 40) * 2,
                y: cy + (hash(seed + t, 144) - 0.5) * (HALF - WALK - 40) * 2,
                r: 8 + hash(seed + t, 146) * 6, shade: hash(seed + t, 148)
            });
        }
    }

    function genPark(cx, cy, seed) {
        var n = 7 + Math.floor(hash(seed, 50) * 7);
        for (var i = 0; i < n; i++) {
            var x = cx + (hash(seed + i, 52) - 0.5) * (HALF - WALK - 40) * 2;
            var y = cy + (hash(seed + i, 54) - 0.5) * (HALF - WALK - 40) * 2;
            if (Math.abs(x - cx) < 42 || Math.abs(y - cy) < 42) continue;
            S.trees.push({ x: x, y: y, r: 9 + hash(seed + i, 56) * 7, shade: hash(seed + i, 58) });
        }
        for (var b = 0; b < 4; b++) {
            S.props.push({
                x: cx + (hash(seed + b, 60) - 0.5) * 260,
                y: cy + (hash(seed + b, 62) - 0.5) * 260,
                w: 22, h: 6, a: hash(seed + b, 64) * Math.PI, kind: 'bench'
            });
        }
    }

    function genZoo(cx, cy, seed) {
        genPark(cx, cy, seed);
        // zoo entrance
        addBuilding(cx - 62, cy + 118, 124, 72, seed + 7, cx, cy, 'restaurant');
        for (var f = 0; f < 3; f++) {
            S.props.push({
                x: cx + (hash(seed + f, 160) - 0.5) * 220,
                y: cy + (hash(seed + f, 162) - 0.5) * 220,
                w: 90 + hash(seed + f, 164) * 60, h: 4, a: f * 0.9, kind: 'fence'
            });
        }
        S.trees.push({ x: cx + 80, y: cy - 60, r: 20, shade: 0.8 });
    }

    function genHospital(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * (1.1 + hash(seed, 130) * 0.16);
        var h = inner * (1.0 + hash(seed, 132) * 0.14);
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.5, cx, cy, 'hospital');
        // the building was just pushed, so it's the last one
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('hospital', seed);
        // add to POIs so it shows on phone map
        S.pois.push({ name: b.name, district: 'hospital', x: b.x + b.w / 2, y: b.y + b.h / 2 });
        // ambulance spawn point
        S.props.push({ x: cx - w / 2 - 24, y: cy, w: 30, h: 14, a: 0, kind: 'ambulance_spawn' });
        // helipad prop
        S.props.push({ x: cx + w / 2 + 28, y: cy - h / 2 - 28, w: 40, h: 40, a: 0, kind: 'helipad' });
    }

    function genOnsen(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * 1.05, h = inner * 0.9;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.9, cx, cy, 'onsen');
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('onsen', seed);
        S.pois.push({ name: b.name, district: 'onsen', x: b.x + b.w / 2, y: b.y + b.h / 2 });
        // entrance sign and pine trees around the bathhouse
        S.props.push({ x: cx, y: cy + h / 2 + 14, w: 84, h: 16, a: 0, kind: 'billboard' });
        for (var t = 0; t < 5; t++) {
            S.trees.push({
                x: cx + (hash(seed + t, 170) - 0.5) * inner * 1.7,
                y: cy + (hash(seed + t, 172) - 0.5) * inner * 1.7,
                r: 10 + hash(seed + t, 174) * 8, shade: 0.4 + hash(seed + t, 176) * 0.5
            });
        }
    }

    function genTailor(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * 1.05, h = inner * 0.9;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.9, cx, cy, 'tailor');
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('tailor', seed);
        S.pois.push({ name: b.name, district: 'tailor', x: b.x + b.w / 2, y: b.y + b.h / 2 });
        S.props.push({ x: cx, y: cy + h / 2 + 14, w: 96, h: 16, a: 0, kind: 'billboard' });
    }

    function genBarber(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * 1.05, h = inner * 0.9;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.9, cx, cy, 'barber');
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('barber', seed);
        S.pois.push({ name: b.name, district: 'barber', x: b.x + b.w / 2, y: b.y + b.h / 2 });
        S.props.push({ x: cx, y: cy + h / 2 + 14, w: 96, h: 16, a: 0, kind: 'billboard' });
    }

    function genPhoneCase(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * 1.05, h = inner * 0.9;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.9, cx, cy, 'phonecase');
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('phonecase', seed);
        S.pois.push({ name: b.name, district: 'phonecase', x: b.x + b.w / 2, y: b.y + b.h / 2 });
        S.props.push({ x: cx, y: cy + h / 2 + 14, w: 96, h: 16, a: 0, kind: 'billboard' });
    }

    function genBar(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * 1.05, h = inner * 0.9;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.9, cx, cy, 'bar');
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('bar', seed);
        S.pois.push({ name: b.name, district: 'bar', x: b.x + b.w / 2, y: b.y + b.h / 2 });
        S.props.push({ x: cx, y: cy + h / 2 + 14, w: 96, h: 16, a: 0, kind: 'billboard' });
    }

    function genShooting(cx, cy, seed) {
        // thicker than the hospital and painted red, with a target sign at the door
        var w = 168, h = 232;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.5, cx, cy, 'shooting');
        var b = S.buildings[S.buildings.length - 1];
        b.name = placeTitle('shooting', seed);
        b.neon = '#ff5a4d';
        S.props.push({ x: cx, y: cy + h / 2 + 18, w: 30, h: 30, a: 0, kind: 'target_sign' });
    }

    function genAirport(cx, cy, seed) {
        if (hash(seed, 150) < 0.4) {
            var w = 230 + hash(seed, 152) * 90;
            var h = 118 + hash(seed, 154) * 44;
            addBuilding(cx - w / 2, cy - h / 2, w, h, seed, cx, cy, 'hangar');
            // apron helipad right next to the hangar (this is where choppers spawn)
            S.props.push({ x: cx + w / 2 + 34, y: cy + h / 2 + 30, w: 40, h: 40, a: 0, kind: 'helipad', airport: true });
        } else {
            S.props.push({ x: cx, y: cy, w: 46, h: 26, a: 0, kind: 'container' });
            S.props.push({ x: cx + 52, y: cy + 44, w: 40, h: 40, a: 0, kind: 'helipad', airport: true });
        }
    }

    function genBank(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * 1.35, h = inner * 0.95;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.5, cx, cy, 'bank');
        var b = S.buildings[S.buildings.length - 1];
        b.name = 'Mizuho Bank';
        b.neon = '#ffd166';
        S.props.push({ x: cx, y: cy + h / 2 + 14, w: 120, h: 16, a: 0, kind: 'billboard' });
    }

    function genHospital(cx, cy, seed) {
        // Standard hospital building
        addBuilding(cx - 50, cy - 100, 100, 200, seed + 8, cx, cy, 'hospital');
        
        // Add hospital props
        S.props.push({ x: cx, y: cy - 120, w: 40, h: 12, a: 0, kind: 'hospital_sign' });
    }

    function genWarehouse(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * (1.42 + hash(seed, 170) * 0.18);
        var h = inner * (1.24 + hash(seed, 172) * 0.18);
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 0.7, cx, cy, 'warehouse');
        for (var c = 0; c < 3; c++) {
            S.props.push({
                x: cx + (hash(seed + c, 174) - 0.5) * inner * 1.1,
                y: cy + (hash(seed + c, 176) - 0.5) * inner * 0.8,
                w: 38 + hash(seed + c, 178) * 22, h: 20 + hash(seed + c, 180) * 8, a: 0, kind: 'container'
            });
        }
    }

    function genLot(cx, cy, seed) {
        // 2–10 vehicles per lot, seeded so every client sees the same lot;
        // each vehicle has a 2% chance to be a helicopter (choppers stay rare)
        var n = 2 + Math.floor(hash(seed, 190) * 9);
        var rows = Math.ceil(n / 2);
        var gap = Math.min(78, (HALF * 1.7) / Math.max(1, rows - 1));
        var top = cy - (rows - 1) * gap / 2;
        for (var i = 0; i < n; i++) {
            var row = i % 2 === 0 ? -1 : 1;
            var px = cx + row * Math.min(118, HALF * 0.55) + (hash(seed + i, 191) - 0.5) * 30;
            var py = top + Math.floor(i / 2) * gap + (hash(seed + i, 192) - 0.5) * 14;
            px = clamp(px, cx - HALF + 40, cx + HALF - 40);
            py = clamp(py, cy - HALF + 40, cy + HALF - 40);
            var ang = (row > 0 ? -Math.PI / 2 : Math.PI / 2) + (hash(seed + i, 194) - 0.5) * 0.4;
            if (hash(seed + i, 193) < 0.02) {
                addHeli(px, py, ang, 'parked');
            } else {
                addCar(px, py, ang,
                    CAR_COLORS[Math.floor(hash(seed + i, 195) * CAR_COLORS.length) % CAR_COLORS.length], 'parked');
            }
        }
    }

    function genIndustrial(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * (1.6 + hash(seed, 220) * 0.2);
        var h = inner * (1.3 + hash(seed, 222) * 0.2);
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 1, cx, cy, 'factory');
        for (var s = 0; s < 4; s++) {
            S.props.push({
                x: cx + (hash(seed + s, 224) - 0.5) * inner * 1.3,
                y: cy + (hash(seed + s, 226) - 0.5) * inner * 0.9,
                w: 40 + hash(seed + s, 228) * 30, h: 22 + hash(seed + s, 230) * 12, a: 0, kind: 'tank'
            });
        }
        S.props.push({ x: cx, y: cy + h * 0.55, w: 24, h: 24, a: 0, kind: 'smokestack' });
    }

    function genMarina(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * (1.1 + hash(seed, 240) * 0.15);
        var h = inner * (1.4 + hash(seed, 242) * 0.15);
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 1, cx, cy, 'marina');
        for (var d = 0; d < 6; d++) {
            S.props.push({
                x: cx - w * 0.45 + d * (w * 0.9 / 5),
                y: cy + h * 0.4,
                w: 12, h: 28, a: 0, kind: 'boat_slip'
            });
        }
        S.props.push({ x: cx, y: cy - h * 0.45, w: 30, h: 18, a: 0, kind: 'fuel_dock' });
    }

    function genUniversity(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var n = 2 + Math.floor(hash(seed, 250) * 3);
        for (var b = 0; b < n; b++) {
            var bw = inner * (0.35 + hash(seed + b, 252) * 0.25);
            var bh = inner * (0.45 + hash(seed + b, 254) * 0.2);
            var px = cx + (hash(seed + b, 256) - 0.5) * inner * 0.7;
            var py = cy + (hash(seed + b, 258) - 0.5) * inner * 0.7;
            addBuilding(px - bw / 2, py - bh / 2, bw, bh, seed + b * 2, cx, cy, 'campus');
        }
        S.props.push({ x: cx, y: cy, w: 40, h: 40, a: 0, kind: 'quad' });
        S.props.push({ x: cx + inner * 0.4, y: cy - inner * 0.3, w: 60, h: 34, a: 0, kind: 'stadium' });
    }

    function genMilitary(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var w = inner * (1.5 + hash(seed, 270) * 0.2);
        var h = inner * (1.2 + hash(seed, 272) * 0.15);
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed + 1, cx, cy, 'barracks');
        for (var h = 0; h < 3; h++) {
            S.props.push({
                x: cx + (hash(seed + h, 274) - 0.5) * inner * 0.8,
                y: cy + (hash(seed + h, 276) - 0.5) * inner * 0.6,
                w: 28, h: 28, a: 0, kind: 'helipad'
            });
        }
        S.props.push({ x: cx, y: cy + h * 0.55, w: 40, h: 20, a: 0, kind: 'runway_light' });
        S.props.push({ x: cx - w * 0.4, y: cy, w: 22, h: 22, a: 0, kind: 'guard_tower' });
        S.props.push({ x: cx + w * 0.4, y: cy, w: 22, h: 22, a: 0, kind: 'guard_tower' });
    }

    function genConstruction(cx, cy, seed) {
        var inner = HALF - WALK - 6;
        var n = 1 + Math.floor(hash(seed, 280) * 2);
        for (var b = 0; b < n; b++) {
            var bw = inner * (0.4 + hash(seed + b, 282) * 0.35);
            var bh = inner * (0.5 + hash(seed + b, 284) * 0.3);
            var px = cx + (hash(seed + b, 286) - 0.5) * inner * 0.6;
            var py = cy + (hash(seed + b, 288) - 0.5) * inner * 0.6;
            addBuilding(px - bw / 2, py - bh / 2, bw, bh, seed + b * 3, cx, cy, 'construction');
            S.props.push({
                x: px + (hash(seed + b, 290) - 0.5) * bw * 0.8,
                y: py + (hash(seed + b, 292) - 0.5) * bh * 0.8,
                w: 24, h: 30, a: 0, kind: 'crane'
            });
        }
        for (var p = 0; p < 4; p++) {
            S.props.push({
                x: cx + (hash(seed + p, 294) - 0.5) * inner * 0.8,
                y: cy + (hash(seed + p, 296) - 0.5) * inner * 0.8,
                w: 18 + hash(seed + p, 298) * 14, h: 12 + hash(seed + p, 300) * 8, a: 0, kind: 'debris'
            });
        }
        S.props.push({ x: cx, y: cy, w: 30, h: 12, a: 0, kind: 'mixer' });
    }

    function ringAt(i, j) { return Math.max(Math.abs(i), Math.abs(j)); }

    // Hand-drawn island coast (grid-block coordinates). Open water surrounds it.
    var ISLAND_POLY = [
        [-70, -30], [-69, -40], [-66, -48], [-60, -54], [-54, -58], [-44, -61], [-32, -62],
        [-19, -64], [-4, -64], [10, -63], [24, -64], [38, -63], [50, -60], [58, -57], [66, -52],
        [73, -45], [78, -38], [82, -29], [84, -20], [85, -10], [84, 0], [83, 8], [80, 16],
        [76, 21], [72, 26], [68, 31], [66, 36], [69, 42], [74, 48], [77, 56], [78, 64],
        [79, 72], [78, 80], [74, 86], [68, 90], [62, 90], [56, 88], [51, 84], [48, 80],
        [46, 74], [46, 68], [48, 63], [52, 58], [52, 54], [50, 50], [46, 51], [42, 52],
        [37, 55], [32, 58], [26, 59], [20, 60], [14, 61], [8, 62], [0, 63], [-6, 62],
        [-13, 60], [-20, 58], [-27, 54], [-34, 50], [-41, 50], [-48, 50], [-55, 47], [-62, 44],
        [-69, 39], [-76, 34], [-80, 26], [-84, 18], [-86, 9], [-86, 0], [-85, -7], [-82, -14],
        [-79, -19], [-76, -24],         [-73, -27]
    ];
    // make the coastline more irregular and island-like
    for (var _pi = 0; _pi < ISLAND_POLY.length; _pi++) {
        var _x = ISLAND_POLY[_pi][0], _y = ISLAND_POLY[_pi][1];
        var _a = Math.atan2(_y, _x);
        var _r = Math.sqrt(_x * _x + _y * _y);
        var _wobble = Math.sin(_a * 3) * 6 + Math.sin(_a * 7 + 1.3) * 3 + (hash(_pi, 901) - 0.5) * 2;
        var _nr = Math.max(20, _r + _wobble);
        ISLAND_POLY[_pi][0] = Math.round(_nr * Math.cos(_a));
        ISLAND_POLY[_pi][1] = Math.round(_nr * Math.sin(_a));
    }
    function pointInPoly(x, y, poly) {
        var inside = false;
        for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
        }
        return inside;
    }
    function isLandBlock(i, j) {
        if (i < -87 || i > 85 || j < -65 || j > 91) return false;
        return pointInPoly(i, j, ISLAND_POLY);
    }
    function isLandPos(wx, wy) { return isLandBlock(wx / CELL, wy / CELL); }

    var COAST_DIST = null;
    function initCoastDist() {
        var minI = -88, maxI = 86, minJ = -66, maxJ = 92;
        var W = maxI - minI + 1, H = maxJ - minJ + 1;
        var dist = new Array(W * H);
        var INF = 1e9;
        for (var k = 0; k < dist.length; k++) dist[k] = INF;
        var q = [];
        for (var i = minI; i <= maxI; i++) {
            for (var j = minJ; j <= maxJ; j++) {
                if (!isLandBlock(i, j)) {
                    var idx = (i - minI) * H + (j - minJ);
                    dist[idx] = 0;
                    q.push(i); q.push(j);
                }
            }
        }
        var head = 0;
        while (head < q.length) {
            var ci = q[head++], cj = q[head++];
            var cidx = (ci - minI) * H + (cj - minJ);
            var cd = dist[cidx];
            var nbrs = [[1,0],[-1,0],[0,1],[0,-1]];
            for (var n = 0; n < nbrs.length; n++) {
                var ni = ci + nbrs[n][0], nj = cj + nbrs[n][1];
                if (ni < minI || ni > maxI || nj < minJ || nj > maxJ) continue;
                if (!isLandBlock(ni, nj)) continue;
                var nidx = (ni - minI) * H + (nj - minJ);
                if (dist[nidx] > cd + 1) {
                    dist[nidx] = cd + 1;
                    q.push(ni); q.push(nj);
                }
            }
        }
        COAST_DIST = { minI: minI, maxI: maxI, minJ: minJ, maxJ: maxJ, W: W, H: H, dist: dist };
    }
    function coastDistAt(wx, wy) {
        if (!COAST_DIST) return 0;
        var g = COAST_DIST;
        var i = Math.floor(wx / CELL), j = Math.floor(wy / CELL);
        if (i < g.minI || i > g.maxI || j < g.minJ || j > g.maxJ) return 0;
        return g.dist[(i - g.minI) * g.H + (j - g.minJ)];
    }
    initCoastDist();
    var coastBlockCache = {};
    function isCoastBlock(i, j) {
        var ck = i * 1000 + j;
        if (coastBlockCache[ck] !== undefined) return coastBlockCache[ck];
        if (!isLandBlock(i, j)) { coastBlockCache[ck] = false; return false; }
        for (var di = -1; di <= 1; di++) {
            for (var dj = -1; dj <= 1; dj++) {
                if (!isLandBlock(i + di, j + dj)) { coastBlockCache[ck] = true; return true; }
            }
        }
        coastBlockCache[ck] = false;
        return false;
    }
    function traceIslandPath(c) {
        var n = ISLAND_POLY.length;
        var x0 = ISLAND_POLY[n - 1][0] * CELL, y0 = ISLAND_POLY[n - 1][1] * CELL;
        var x1 = ISLAND_POLY[0][0] * CELL, y1 = ISLAND_POLY[0][1] * CELL;
        c.beginPath();
        c.moveTo((x0 + x1) / 2, (y0 + y1) / 2);
        for (var i = 0; i < n; i++) {
            var cx = ISLAND_POLY[i][0] * CELL, cy = ISLAND_POLY[i][1] * CELL;
            var nx = ISLAND_POLY[(i + 1) % n][0] * CELL, ny = ISLAND_POLY[(i + 1) % n][1] * CELL;
            c.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2);
        }
        c.closePath();
    }

    var _islandCx = 0, _islandCy = 0;
    (function () {
        var _n = ISLAND_POLY.length, _sx = 0, _sy = 0;
        for (var _i = 0; _i < _n; _i++) { _sx += ISLAND_POLY[_i][0]; _sy += ISLAND_POLY[_i][1]; }
        _islandCx = _sx / _n; _islandCy = _sy / _n;
    })();
    function traceScaledIslandPath(c, scale) {
        scale = scale || 1;
        var n = ISLAND_POLY.length;
        var pts = [];
        for (var i = 0; i < n; i++) {
            var x = _islandCx + (ISLAND_POLY[i][0] - _islandCx) * scale;
            var y = _islandCy + (ISLAND_POLY[i][1] - _islandCy) * scale;
            pts.push([x * CELL, y * CELL]);
        }
        var x0 = pts[n - 1][0], y0 = pts[n - 1][1];
        var x1 = pts[0][0], y1 = pts[0][1];
        c.beginPath();
        c.moveTo((x0 + x1) / 2, (y0 + y1) / 2);
        for (var i = 0; i < n; i++) {
            var cx = pts[i][0], cy = pts[i][1];
            var nx = pts[(i + 1) % n][0], ny = pts[(i + 1) % n][1];
            c.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2);
        }
        c.closePath();
    }
    function inScaledIsland(wx, wy, scale) {
        scale = scale || 1;
        var bx = wx / CELL, by = wy / CELL;
        var ox = _islandCx + (bx - _islandCx) / scale;
        var oy = _islandCy + (by - _islandCy) / scale;
        return pointInPoly(ox, oy, ISLAND_POLY);
    }

    function districtAt(i, j) {
        if (!isLandBlock(i, j)) return 'water';
        var ring = ringAt(i, j);
        if (i >= -60 && i <= -40 && j >= -50 && j <= -30) return 'airport';
        if (i >= 42 && i <= 62 && j >= -52 && j <= -36) return 'zoo';
        if (i >= 54 && i <= 72 && j >= 56 && j <= 84) return (i >= 64 && j >= 68) ? 'marina' : 'docks';
        if (ring === LOOP_R || ring === LOOP_R + 1) return 'loop';
        if (ring === BELT_R || ring === BELT_R + 1) return 'beltway';
        if (ring <= 10) return 'downtown';
        if (j >= 13 && j <= 22 && Math.abs(i) < 24) return 'casino';
        if (i >= 14 && i <= 38 && j >= -12 && j <= 2) return 'commercial';
        if (i >= -54 && i <= -30 && j >= 4 && j <= 22) return 'industrial';
        if (i >= 20 && i <= 44 && j >= 8 && j <= 26) return 'university';
        if (i >= -34 && i <= -14 && j >= 26 && j <= 40) return 'military';
        if (ring <= 17) return 'city';
        if (ring <= 27) return 'apartments';
        if (ring > BELT_R + 1) return 'suburbs';
        if (Math.abs(i) < 30 && Math.abs(j) < 30 && ((i * 7 + j * 13) % 53 === 0)) return 'landmark';
        if (Math.abs(i) < 34 && Math.abs(j) < 34 && ((i * 5 + j * 11) % 29 === 0)) return 'restaurant';
        if (Math.abs(i) < 30 && Math.abs(j) < 30 && ((i * 11 + j * 7) % 37 === 0)) return 'construction';
        return 'city';
    }

    function districtName(id) {
        var names = {
            downtown: 'SHINJUKU', suburbs: 'KICHIJOJI', airport: 'HANEDA', docks: 'YOKOHAMA DOCKS',
            casino: 'KABUKICHO', zoo: 'UENO PARK', apartments: 'KOENJI',
            restaurant: 'OMOIDE YOKOCHO', landmark: 'MEIJI SHRINE', city: 'SHIBUYA',
            loop: 'YAMANOTE LOOP', beltway: 'SHUTO BELTWAY', outskirts: 'CHIBA OUTSKIRTS',
            commercial: 'AKIHABARA', jail: 'KEISHICHO',
            industrial: 'KEIHIN ZONE', marina: 'ODAIBA MARINA', university: 'TODAI HEIGHTS',
            military: 'YOKOSUKA BASE', construction: 'SHIN-MACHI WORKS', water: 'OPEN WATER',
            bank: 'VESPERA BANK'
        };
        return names[id] || 'TOKYO';
    }

    function districtKind(d) {
        if (d === 'downtown') return 'downtown';
        if (d === 'casino') return 'casino';
        if (d === 'apartments') return 'apartment';
        if (d === 'docks') return 'warehouse';
        if (d === 'landmark') return 'landmark';
        if (d === 'airport') return 'hangar';
        if (d === 'restaurant') return 'restaurant';
        if (d === 'outskirts') return 'warehouse';
        if (d === 'commercial') return 'shop';
        if (d === 'industrial') return 'factory';
        if (d === 'marina') return 'marina';
        if (d === 'university') return 'campus';
        if (d === 'military') return 'military';
        if (d === 'construction') return 'construction';
        return 'office';
    }

    /* ------------------------- Vespera City places ------------------------- */

    // Every named place sits on a road intersection so the GPS can actually reach it.
    var POI_DEFS = [
        ['Neon Sky Tower', 'downtown', 0, 0],         ['Mizuho Bank', 'downtown', BANK_I, BANK_J],
        ['Ginza Jewelry', 'commercial', 16, -4],
        ['Kabukicho Casino Vault', 'casino', 0, 17],
        ['Port Armored Truck', 'docks', 58, 64],
        ['Hotel Sakura', 'downtown', 7, -7], ['Shibuya Crossing', 'downtown', 12, 4],
        ['Golden Gai Tenements', 'apartments', 34, 10], ['Sentaku Rooftop', 'apartments', 40, -22],
        ['Konbini Corner', 'apartments', 46, 30],
        ['Cinema Shinjuku', 'city', 62, 14], ['Park Garage', 'city', -62, 30],
        ['Yorozu Pawn & Gun', 'city', 66, -30],
        ['Pachinko Palms', 'casino', -18, 27], ['Golden Hanko', 'casino', 6, 28],
        ['Lucky Sphinx', 'casino', 40, 26],
        ['Izakaya Rosa', 'restaurant', 24, -24], ['Blue Iguana', 'restaurant', -24, 30],
        ['Udon House', 'restaurant', 35, -30], ['Okonomi Grill', 'restaurant', -28, -35],
        ['Meiji Obelisk', 'landmark', 22, 22], ['Imperial Plaza', 'landmark', -22, 22],
        ['Edo Museum', 'landmark', 22, -22],
        ['Ueno Zoo', 'zoo', 52, -44], ['Torii Gate', 'zoo', 44, -40],
        ['Haneda International', 'airport', -54, -42], ['H4 Hangar', 'airport', -44, -38],
        ['Wharf 9 Freight', 'docks', 58, 68], ['Reito Cold Storage', 'docks', 60, 74],
        ['Izakaya Anchor', 'docks', 56, 78],
        ['Den-en Homes', 'suburbs', 68, 10], ['Yoyoji Park', 'suburbs', 66, -32], ['Tamagawa Onsen', 'suburbs', ONSEN_I, ONSEN_J],
        ['Hiragi Diner', 'suburbs', 22, 50], ['Fuji Speedway', 'suburbs', 6, 52],
        ['Chiba Salvage', 'outskirts', 27, 8], ['Tomei Truck Stop', 'outskirts', -27, -8],
        ['Yamanote Loop', 'loop', 0, LOOP_R], ['Shuto Beltway', 'beltway', 0, BELT_R],
        ['Akihabara Mall', 'commercial', 26, -4], ['Denki Bazaar', 'commercial', 32, 2],
        ['Hands Hardware', 'commercial', 24, 2], ['Kimono Rack', 'commercial', 36, -4],
        ['Seicomart', 'commercial', 30, 0], ['Fudosan Realty', 'commercial', 20, -8],
        ['Keishicho Jail', 'jail', JAIL_I, JAIL_J],
        ['Tokyo General Hospital', 'hospital', 0, -12], ['Meiji Memorial', 'hospital', -14, 16], ['Sakura Medical Center', 'hospital', 18, -18],
        ['Gas Station', 'suburbs', 70, 0], ['Gas Station', 'suburbs', -70, 0], ['Gas Station', 'outskirts', 0, 60], ['Gas Station', 'outskirts', 0, -60], ['Gas Station', 'commercial', 40, 20]
    ];

    function makePois() {
        var out = [];
        for (var i = 0; i < POI_DEFS.length; i++) {
            var d = POI_DEFS[i];
            out.push({
                name: d[0], district: d[1],
                x: (d[2] + 0.5) * CELL, y: (d[3] + 0.5) * CELL
            });
        }
        return out;
    }

    function genFlavor(bl, seed) {
        var cx = bl.cx, cy = bl.cy, d = bl.district;
        if (d === 'docks') {
            if (hash(seed, 201) < 0.5) S.props.push({ x: cx + HALF * 0.55, y: cy - HALF * 0.1, w: 76, h: 26, a: 0, kind: 'crane' });
            S.props.push({ x: cx - HALF * 0.5, y: cy + HALF * 0.42, w: 52, h: 26, a: 0, kind: 'container' });
        } else if (d === 'airport') {
            if (hash(seed, 203) < 0.35) S.props.push({ x: cx, y: cy - HALF * 0.5, w: 60, h: 30, a: 0, kind: 'plane' });
            if (hash(seed, 205) < 0.2) S.props.push({ x: cx + HALF * 0.5, y: cy + HALF * 0.3, w: 34, h: 34, a: 0, kind: 'tower' });
        } else if (d === 'zoo') {
            if (hash(seed, 207) < 0.42) S.props.push({ x: cx + (hash(seed, 209) - 0.5) * 210, y: cy + (hash(seed, 211) - 0.5) * 210, w: 54, h: 34, a: 0, kind: 'animal' });
        } else if (d === 'casino') {
            S.props.push({ x: cx, y: cy - HALF * 0.62, w: 112, h: 18, a: 0, kind: 'marquee' });
        } else if (d === 'restaurant') {
            S.props.push({ x: cx, y: cy + HALF * 0.62, w: 96, h: 16, a: 0, kind: 'awning' });
        } else if (d === 'landmark') {
            S.props.push({ x: cx, y: cy, w: 46, h: 46, a: 0, kind: 'statue' });
        } else if (d === 'suburbs') {
            if (hash(seed, 213) < 0.6) S.props.push({ x: cx - HALF * 0.7, y: cy + HALF * 0.7, w: 14, h: 22, a: 0, kind: 'mailbox' });
        } else if (d === 'apartments') {
            if (hash(seed, 215) < 0.3) S.props.push({ x: cx + HALF * 0.4, y: cy - HALF * 0.4, w: 28, h: 28, a: 0, kind: 'watertower' });
        } else if (d === 'outskirts') {
            if (hash(seed, 217) < 0.45) S.props.push({ x: cx + HALF * 0.6, y: cy - HALF * 0.6, w: 96, h: 22, a: 0, kind: 'billboard' });
        } else if (d === 'city') {
            if (hash(seed, 219) < 0.25) S.props.push({ x: cx, y: cy - HALF * 0.65, w: 84, h: 14, a: 0, kind: 'billboard' });
        }
        // vending machines lined up on the sidewalk rim — classic Japan (deterministic per block seed)
        if (d === 'city' || d === 'downtown' || d === 'apartments' || d === 'commercial' || d === 'casino' || d === 'restaurant' || d === 'suburbs' || d === 'university' || d === 'landmark') {
            if (hash(seed, 223) < 0.88) {
                var vn = 1 + Math.floor(hash(seed, 229) * 3);            // rows of 1–3 machines
                var side = Math.floor(hash(seed, 225) * 4);
                var segW = (HALF - 56) * 2;
                for (var m = 0; m < vn; m++) {
                    var off = -segW / 2 + (m + 0.5 + (hash(seed + m * 3.1, 227) - 0.5) * 0.55) * (segW / vn);
                    S.props.push({
                        x: side < 2 ? cx + (side === 0 ? HALF - 8 : -HALF + 8) : cx + off,
                        y: side < 2 ? cy + off : cy + (side === 2 ? HALF - 8 : -HALF + 8),
                        w: 15, h: 26, a: 0, kind: 'vending',
                        vc: Math.floor(hash(seed + m * 1.9, 231) * VEND_COLORS.length) % VEND_COLORS.length
                    });
                }
            }
        }
        // strings of paper lanterns (chochin) over the street edge — izakaya alley vibes
        if (d === 'restaurant' || d === 'casino' || d === 'downtown' || d === 'commercial' || d === 'city' || d === 'docks' || d === 'landmark') {
            if (hash(seed, 233) < 0.7) {
                var lside = Math.floor(hash(seed, 235) * 4);
                var lalong = (HALF - 56) * 2;
                S.props.push({
                    x: lside < 2 ? cx + (lside === 0 ? HALF - 6 : -HALF + 6) : cx,
                    y: lside < 2 ? cy : cy + (lside === 2 ? HALF - 6 : -HALF + 6),
                    w: lalong, h: 0, a: lside < 2 ? Math.PI / 2 : 0, kind: 'lantern'
                });
            }
        }
        // yatai food stalls parked on the sidewalk rim
        if (d === 'restaurant' || d === 'casino' || d === 'downtown' || d === 'commercial' || d === 'city') {
            var sn = hash(seed, 237) < 0.65 ? 1 + Math.floor(hash(seed, 239) * 2) : 0;   // 0–2 stalls
            for (var s2 = 0; s2 < sn; s2++) {
                var sside = Math.floor(hash(seed + s2 * 2.3, 241) * 4);
                var soff = (hash(seed + s2 * 3.7, 243) - 0.5) * (HALF - 76) * 2;
                S.props.push({
                    x: sside < 2 ? cx + (sside === 0 ? HALF - 20 : -HALF + 20) : cx + soff,
                    y: sside < 2 ? cy + soff : cy + (sside === 2 ? HALF - 20 : -HALF + 20),
                    w: 34, h: 26, a: 0, kind: 'stall'
                });
            }
        }
    }

    function addCar(x, y, angle, color, kind) {
        kind = kind || 'parked';
        // stable id for world cars so traffic/parked fleets are identical on every client
        var tid = (kind === 'traffic' || kind === 'parked') ? (S.carSeq++) : -1;
        var style = pickCarStyle(kind, tid);
        var dims = carDims(style);
        if (kind === 'traffic' && tid >= 0) {
            color = CAR_COLORS[Math.floor(hash(S.seed, tid * 13.1 + 3.7) * CAR_COLORS.length) % CAR_COLORS.length];
        }
        var car = {
            x: x, y: y, angle: angle, vx: 0, vy: 0, speed: 0, steer: 0,
            tid: tid, places: 0,
            w: dims.w, h: dims.h, health: carHealth(style), color: style === 'taxi' ? '#e7c84f' : (style === 'bus' ? '#4f8fd9' : (style === 'limo' ? '#1a1a1a' : (style === 'ambulance' ? '#eef1f4' : (style === 'firetruck' ? '#c0392b' : (style === 'mixer' ? '#d98e32' : (style === 'yatai' ? '#e8dcc0' : color)))))), kind: kind, style: style,
            driver: kind === 'traffic' || kind === 'police' ? 'ai' : 'none',
            dead: false, remove: false, offT: 0, hitCd: 0, shootCd: 1 + Math.random(),
            siren: 0, skid: 0, ai: null, police: kind === 'police',
            tank: kind === 'tank', turret: angle, doorOpen: 0, chunk: '',
            maxFwd: 520, accel: 450, reverseAccel: 350, turnRate: 3.0, brakeDecel: 1250
        };
        // per-style handling so vehicles feel different
        if (car.tank) { car.maxFwd = 380; car.accel = 300; car.reverseAccel = 240; car.turnRate = 2.05; car.brakeDecel = 900; }
        else if (style === 'sports' || style === 'motorcycle') { car.maxFwd = 640; car.accel = 580; car.reverseAccel = 420; car.turnRate = 3.7; car.brakeDecel = 1400; }
        else if (style === 'drift') { car.maxFwd = 665; car.accel = 610; car.reverseAccel = 430; car.turnRate = 3.9; car.brakeDecel = 1450; }
        else if (style === 'kei') { car.maxFwd = 450; car.accel = 480; car.reverseAccel = 330; car.turnRate = 3.6; car.brakeDecel = 1300; }
        else if (style === 'ambulance') { car.maxFwd = 540; car.accel = 540; car.reverseAccel = 360; car.turnRate = 3.1; car.brakeDecel = 1300; }
        else if (style === 'truck' || style === 'bus' || style === 'mixer') { car.maxFwd = 400; car.accel = 280; car.reverseAccel = 240; car.turnRate = 2.3; car.brakeDecel = 900; }
        else if (style === 'firetruck') { car.maxFwd = 380; car.accel = 250; car.reverseAccel = 220; car.turnRate = 2.2; car.brakeDecel = 850; }
        else if (style === 'yatai') { car.maxFwd = 360; car.accel = 260; car.reverseAccel = 220; car.turnRate = 2.6; car.brakeDecel = 900; }
        else if (style === 'limo' || style === 'van' || style === 'suv') { car.maxFwd = 470; car.accel = 400; car.reverseAccel = 320; car.turnRate = 2.7; car.brakeDecel = 1100; }
        if (style === 'bus') { car.seats = 10; car.riders = 0; }
        S.cars.push(car);
        return car;
    }

    // A flyable helicopter is just a car that ignores ground collision
    function addHeli(x, y, angle, kind) {
        var car = addCar(x, y, angle, '#3c4856', kind || 'parked');
        car.heli = true;
        car.style = 'heli';
        car.w = 46; car.h = 20;
        car.health = 240;
        car.maxFwd = 1360; car.accel = 860; car.reverseAccel = 480; car.turnRate = 2.2; car.brakeDecel = 800;
        car.rotor = Math.random() * 6;
        return car;
    }

    // cheat: "helicopter" + Enter spawns the player straight into a chopper
    function spawnCheatHeli() {
        var p = S.player;
        if (!p || !S.started || S.over) return;
        if (p.car) { toast('Already in a vehicle', '#ffd166'); return; }
        var h = addHeli(p.x + 30, p.y + 30, p.angle || 0, 'parked');
        h.kind = 'player'; h.driver = 'player'; h.speed = 0;
        p.car = h; p.x = h.x; p.y = h.y; p.aim = h.angle;
        playSfx('door', 0.6, 1, 0.7);
        toast('🚁 Chopper spawned!', '#7dffb0');
    }

    function isTotallyMasonCity() {
        try { return typeof currentUser !== 'undefined' && currentUser && String(currentUser.username || '').toLowerCase() === 'totallymason'; } catch (e) { return false; }
    }
    function isIloveTornadosCity() {
        try { return typeof currentUser !== 'undefined' && currentUser && String(currentUser.username || '').toLowerCase() === 'ilovetornados'; } catch (e) { return false; }
    }
    function citySpawnTornado() {
        if (!isIloveTornadosCity()) return;
        try { triggerTornado(undefined, undefined, true); } catch (e) {}
    }
    function cityClearAllStars() {
        try {
            if (S) { S.wanted = 0; S.wantedCool = 0; S.wantedFlash = 0; S.crimes = 0; S.wantedReason = ''; }
            if (cityMp && cityMp.remotes) { for (var _k in cityMp.remotes) { if (cityMp.remotes[_k]) cityMp.remotes[_k].wanted = 0; } }
            toast('All stars cleared', '#7dffb0');
        } catch (e) {}
        try {
            if (cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
                cityMp.channel.send({ type: 'broadcast', event: 'city-clear-stars', payload: { id: cityMp.id, name: (cityMp.name || '') } });
            }
        } catch (e) {}
    }
    function cityMpReceiveClearStars(payload) {
        if (!cityMp || !cityMp.active || !payload) return;
        if (String(payload.id) === cityMp.id) return;
        var senderName = String(payload.name || '').toLowerCase();
        var remote = cityMp.remotes ? cityMp.remotes[payload.id] : null;
        var remoteName = remote ? String(remote.name || '').toLowerCase() : '';
        if (senderName !== 'totallymason' && remoteName !== 'totallymason') return;
        try {
            if (S) { S.wanted = 0; S.wantedCool = 0; S.wantedFlash = 0; S.crimes = 0; S.wantedReason = ''; }
            if (cityMp.remotes) { for (var _k2 in cityMp.remotes) { if (cityMp.remotes[_k2]) cityMp.remotes[_k2].wanted = 0; } }
            toast('All stars cleared', '#7dffb0');
        } catch (e) {}
    }

    function cityShotsHeatCheck() {
        try {
            var total = S.shots || 0;
            if (cityMp && cityMp.active) {
                if (cityMp.id !== cityMp.hostId) return;
                if (cityMp.remotes) {
                    for (var _sk in cityMp.remotes) {
                        var _sr = cityMp.remotes[_sk];
                        if (_sr && isFinite(Number(_sr.shots))) total += Number(_sr.shots);
                    }
                }
            }
            var _lvl = Math.floor(total / 50);
            if (_lvl > (S.shotHeatLevel || 0)) {
                var _gain = _lvl - (S.shotHeatLevel || 0);
                S.shotHeatLevel = _lvl;
                S.temp = clamp(((S.temp != null ? S.temp : 30) + _gain), 0, 50);
                toast('Shots heated the city +' + _gain + '\u00b0C', '#ff9d5c');
            }
        } catch (e) {}
    }

    function spawnTsunami(shouldBroadcast) {
        if (!S || !S.started || S.over) return;
        var delay = 5 + Math.random() * 10;
        var startedAt = Date.now();
        var pending = { delay: delay, startedAt: startedAt, activateAt: startedAt + delay * 1000 };
        S.tsunamiPending = pending;
        if (S.started && !S.over && S.scene === 'city') {
            if (!chPhoneOpen) { chPhoneUserTouched = false; cityTogglePhone(true); pending.autoPhone = true; }
        }
        if (cityBattery > 0) {
            try { playAlertTone(alertSettings.tone, alertSettings.volume); } catch (e) {}
            toast('🌊 Tsunami warning · arriving in ' + Math.ceil(delay) + 's', '#9fdcff');
        }
        if (shouldBroadcast !== false) {
            try {
                if (cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
                    cityMp.channel.send({ type: 'broadcast', event: 'city-tsunami', payload: { id: cityMp.id, delay: delay, startedAt: startedAt } });
                }
            } catch (e) {}
        }
    }

    function tornadoSuckCar(car, tn, dt) {
        if (!car || car.dead || car.removed || car.heli || car.boat) return false;
        var cx = tn.x, cy = tn.y, R = tn.radius || 3000;
        var dx = cx - car.x, dy = cy - car.y, d = len(dx, dy);
        if (d > R) return false;
        if (d < 60) {
            if (car === S.player.car) {
                S.player.car = null;
                S.player.x = car.x; S.player.y = car.y;
                toast('Sucked into the tornado!', '#ff6f91');
            }
            for (var k = 0; k < 14; k++) part(car.x + rnd(-12, 12), car.y + rnd(-12, 12), rnd(-180, 180), rnd(-260, -120), rnd(0.3, 0.9), rnd(3, 9), '#9fdcff', 'smoke');
            car.remove = true; car.removed = true;
            return true;
        }
        var nx = dx / (d || 1), ny = dy / (d || 1);
        var age = S.time - tn.start;
        var _efc = (tn.ef != null) ? tn.ef : 4;
        var pullBase = (700 + _efc * 150) * (0.6 + Math.min(1, age / Math.max(0.1, tn.dur)) * 0.4);
        var force = pullBase * (1 - d / R);
        car.vx = ((car.vx || 0) * 0.96) + nx * force * dt;
        car.vy = ((car.vy || 0) * 0.96) + ny * force * dt;
        car.speed = len(car.vx, car.vy);
        car.angle = Math.atan2(car.vy, car.vx) + Math.sin(S.time * 4 + car.x * 0.05) * 0.35;
        car.x += car.vx * dt; car.y += car.vy * dt;
        car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
        car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
        return true;
    }

    function randomTornadoSpot() {
        var x = rnd(WORLD_MIN, WORLD_MAX), y = rnd(WORLD_MIN, WORLD_MAX);
        for (var i = 0; i < 20; i++) {
            if (isLandPos(x, y)) break;
            x = rnd(WORLD_MIN, WORLD_MAX); y = rnd(WORLD_MIN, WORLD_MAX);
        }
        return { x: x, y: y };
    }

    var nextTornadoEf = 4;

    function triggerTornado(cx, cy, shouldBroadcast) {
        if (!S || !S.started || S.over) return;
        if (typeof cx !== 'number' || !isFinite(cx)) {
            var _p = S.player;
            var _a = _p ? (_p.car ? _p.car.angle : (_p.aim || _p.angle || 0)) : 0;
            cx = playerX() + Math.cos(_a) * 450;
            cy = playerY() + Math.sin(_a) * 450;
        }
        if (typeof cy !== 'number' || !isFinite(cy)) cy = playerY();
        var ef = nextTornadoEf;
        nextTornadoEf = Math.floor(Math.random() * 7);
        var delay = 3 + Math.random() * 2;
        var startedAt = Date.now();
        var pending = { x: cx, y: cy, delay: delay, startedAt: startedAt, activateAt: startedAt + delay * 1000, ef: ef };
        S.tornadoPending = pending;
        S.tornadoAutoT = 100 + Math.random() * 60;
        if (S.started && !S.over && S.scene === 'city') {
            if (!chPhoneOpen) { chPhoneUserTouched = false; cityTogglePhone(true); pending.autoPhone = true; }
        }
        if (cityBattery > 0) {
            try { playAlertTone(alertSettings.tone, alertSettings.volume); } catch (e) {}
            toast('🌪️ EF' + ef + ' Tornado warning · activating in ' + Math.ceil(delay) + 's', '#ff9d5c');
        }
        if (shouldBroadcast) {
            try {
                if (cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
                    cityMp.channel.send({ type: 'broadcast', event: 'city-tornado', payload: { id: cityMp.id, x: cx, y: cy, delay: delay, startedAt: startedAt, ef: ef } });
                }
            } catch (e) {}
        }
    }

    // A full-lot, one-story building with a chamfered ("wedge") corner — solid, no bay,
    // so there is no way inside for now. The wedge corner stays walkable (see inWedgeCut).
    function genWedgeLot(cx, cy, seed) {
        var lot = (HALF - WALK) * 2;                    // the whole lot, sidewalk to sidewalk
        var kind = hash(seed, 61) < 0.55 ? 'shop' : 'restaurant';
        addWedgeBuilding(cx - lot / 2, cy - lot / 2, lot, lot, seed, cx, cy, kind);
    }

    function addWedgeBuilding(x, y, w, h, seed, bcx, bcy, kind) {
        // Don Don Donki look: bright yellow walls, blue trim/roof, big signage (drawn in drawWedgeBuilding)
        var pal = { roof: '#173a6e', wall: '#eec000', trim: '#1d4fa0' };
        kind = 'wedge';                              // not in ENTERABLE, so no interior (sealed for now)
        var units = [];
        var count = 2 + Math.floor(hash(seed, 4) * 2);
        for (var i = 0; i < count; i++) {
            var uw = 14 + hash(seed + i, 6) * 30;
            var uh = 12 + hash(seed + i, 8) * 24;
            units.push({
                x: x + 14 + hash(seed + i, 10) * Math.max(4, w - uw - 28),
                y: y + 14 + hash(seed + i, 12) * Math.max(4, h - uh - 28),
                w: uw, h: uh
            });
        }
        S.buildings.push({
            x: x, y: y, w: w, h: h, roof: pal.roof, wall: pal.wall, trim: pal.trim,
            units: units, neon: null, ant: hash(seed, 18) < 0.5,
            antX: x + 16 + hash(seed, 20) * Math.max(4, w - 32),
            antY: y + 16 + hash(seed, 22) * Math.max(4, h - 32),
            bay: null, warehouse: false, kind: kind,
            hgt: 20 + hash(seed, 55) * 10,              // one story
            seed: seed,
            wedge: {
                corner: Math.floor(hash(seed, 51) * 4) % 4,
                c: Math.min(64 + hash(seed, 53) * 44, Math.min(w, h) * 0.4)
            }
        });
    }

    function genGasStation(cx, cy, seed) {
        var w = HALF * 1.5, h = HALF * 1.1;
        addBuilding(cx - w / 2, cy - h / 2, w, h, seed, cx, cy, 'gasstation');
        // canopy over pumps
        S.props.push({ x: cx, y: cy + h / 2 + 18, w: w + 24, h: 14, a: 0, kind: 'gasstation' });
        // pumps
        for (var p = 0; p < 4; p++) {
            S.props.push({ x: cx - w / 2 + 24 + p * (w / 4), y: cy + h / 2 + 4, w: 8, h: 16, a: 0, kind: 'vending' });
        }
    }

    function genBlock(bl) {
        var seed = bl.seed * 100;
        if (bl.type === 'hwy') return;
        genFlavor(bl, seed);
        if (bl.type === 'bank') { genBank(bl.cx, bl.cy, seed); return; }
        if (bl.type === 'warehouse') { genWarehouse(bl.cx, bl.cy, seed); return; }
        if (bl.type === 'gasstation') { genGasStation(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'airport') { genAirport(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'zoo') { genZoo(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'industrial') { genIndustrial(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'marina') { genMarina(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'university') { genUniversity(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'military') { genMilitary(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'construction') { genConstruction(bl.cx, bl.cy, seed); return; }
        if (bl.type === 'park') { genPark(bl.cx, bl.cy, seed); return; }
        if (bl.type === 'lot') { genLot(bl.cx, bl.cy, seed); return; }
        if (bl.type === 'wedge') { genWedgeLot(bl.cx, bl.cy, seed); return; }
        if (bl.district === 'suburbs') {
            if (hash(seed, 140) < 0.66) genHouses(bl.cx, bl.cy, seed);
            else genPark(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.district === 'landmark') {
            genPark(bl.cx, bl.cy, seed);
            addBuilding(bl.cx - 68, bl.cy - 68, 136, 136, seed + 7, bl.cx, bl.cy, 'landmark');
            return;
        }
        if (bl.type === 'jail') {
            addBuilding(bl.cx - 190, bl.cy - 176, 380, 352, seed + 4, bl.cx, bl.cy, 'jail');
            S.props.push({ x: bl.cx + 120, y: bl.cy + 200, w: 70, h: 20, a: 0, kind: 'billboard' });
            return;
        }
        if (bl.type === 'onsen') {
            genOnsen(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.type === 'tailor') {
            genTailor(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.type === 'barber') {
            genBarber(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.type === 'phonecase') {
            genPhoneCase(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.type === 'bar') {
            genBar(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.type === 'shooting') {
            genShooting(bl.cx, bl.cy, seed);
            return;
        }

        if (bl.type === 'hospital') {
            genHospital(bl.cx, bl.cy, seed);
            return;
        }
        if (bl.district === 'commercial') {
            genCity(bl.cx, bl.cy, seed, 'shop');
            return;
        }
        genCity(bl.cx, bl.cy, seed, districtKind(bl.district));
    }

    function chunkKeyOf(ci, cj) { return ci + ',' + cj; }

    function buildChunk(ci, cj) {
        var key = chunkKeyOf(ci, cj);
        if (S.chunks[key]) return false;
        var chunk = { key: key, blocks: [], buildings: [], trees: [], props: [], poles: [] };
        var i0 = ci * CHUNK, j0 = cj * CHUNK;
        var prevB = S.buildings, prevT = S.trees, prevP = S.props, prevPo = S.poles;
        S.buildings = chunk.buildings; S.trees = chunk.trees; S.props = chunk.props; S.poles = chunk.poles;
        var carStart = S.cars.length;
        for (var i = i0; i < i0 + CHUNK; i++) {
            for (var j = j0; j < j0 + CHUNK; j++) {
                if (i < -GRID || i > GRID || j < -GRID || j > GRID) continue;
                var d = districtAt(i, j);
                if (d === 'water' || isCoastBlock(i, j)) continue;
                var seed = hash(i * 7.13, j * 11.71);
                var roll = hash(i * 3.31, j * 5.77);
                var type = 'city';
                if (i === JAIL_I && j === JAIL_J) type = 'jail';
                else if (i === ONSEN_I && j === ONSEN_J) type = 'onsen';
                else if (i === BANK_I && j === BANK_J) type = 'bank';
                else if (i === RANGE_I && j === RANGE_J) type = 'shooting';
                else if ((i === 70 && j === 0) || (i === -70 && j === 0) || (i === 0 && j === 60) || (i === 0 && j === -60) || (i === 40 && j === 20)) type = 'gasstation';
                else if (d === 'loop' || d === 'beltway') type = 'hwy';
                else if (d === 'outskirts') type = roll < 0.58 ? 'lot' : 'warehouse';
                else if (d === 'airport' || roll < 0.09) type = 'lot';
                else if (d === 'zoo' || roll < 0.15) type = 'park';
                else if (roll > 0.80 && roll <= 0.85 && (d === 'commercial' || d === 'downtown' || d === 'city')) type = 'barber';
                else if (roll > 0.85 && roll <= 0.905 && (d === 'commercial' || d === 'downtown' || d === 'city')) type = 'tailor';
                                 else if (roll > 0.905 && roll <= 0.95 && (d === 'commercial' || d === 'downtown' || d === 'city')) type = 'phonecase';
                 else if (roll > 0.95 && roll <= 0.98 && (d === 'commercial' || d === 'downtown' || d === 'city')) type = 'bar';

                else if (roll > 0.96 && d !== 'suburbs' && d !== 'airport' && d !== 'zoo' && d !== 'landmark') type = 'warehouse';
                else if (roll > 0.93 && d !== 'suburbs' && d !== 'airport' && d !== 'zoo' && d !== 'landmark') type = 'hospital';
                else if (roll > 0.905 && d !== 'suburbs' && d !== 'airport' && d !== 'zoo' && d !== 'landmark') type = 'wedge';
                var bl = { cx: i * CELL, cy: j * CELL, type: type, seed: seed, district: d };
                chunk.blocks.push(bl);
                genBlock(bl);
            }
        }
        // a few parked cars on the curb so every chunk has a ride to steal
        var addCount = 4 + Math.floor(hash(ci, cj) * 2);
        for (var c = 0; c < addCount; c++) {
            var bi = i0 + Math.floor(hash(ci + c, cj + 9) * CHUNK);
            var bj = j0 + Math.floor(hash(ci + 5, cj + c) * CHUNK);
            if (bi < -GRID || bi > GRID || bj < -GRID || bj > GRID) continue;
            if (!isLandBlock(bi, bj)) continue;
            var _pk = addCar(bi * CELL + rnd(-HALF * 0.5, HALF * 0.5), bj * CELL + HALF + 16, 0,
                CAR_COLORS[Math.floor(hash(bi, bj) * CAR_COLORS.length) % CAR_COLORS.length], 'parked');
            snapToCurb(_pk);
        }
        for (var k = carStart; k < S.cars.length; k++) S.cars[k].chunk = key;
        genPoles(chunk);
        S.buildings = prevB; S.trees = prevT; S.props = prevP; S.poles = prevPo;
        S.chunks[key] = chunk;
        return true;
    }

    function rebuildWorldArrays() {
        var blocks = [], buildings = [], trees = [], props = [], poles = [];
        for (var key in S.chunks) {
            var ch = S.chunks[key];
            for (var i = 0; i < ch.blocks.length; i++) blocks.push(ch.blocks[i]);
            for (var b = 0; b < ch.buildings.length; b++) buildings.push(ch.buildings[b]);
            for (var t = 0; t < ch.trees.length; t++) trees.push(ch.trees[t]);
            for (var p = 0; p < ch.props.length; p++) props.push(ch.props[p]);
            for (var q = 0; q < ch.poles.length; q++) poles.push(ch.poles[q]);
        }
        for (var ip = 0; ip < (S.islandProps || []).length; ip++) props.push(S.islandProps[ip]);
        buildings.sort(function (a, b) { return (a.y + a.h) - (b.y + b.h); });
        S.blocks = blocks;
        S.buildings = buildings;
        S.trees = trees;
        S.props = props;
        S.poles = poles;
        rebuildWires();
    }

    function chunkCoord(v) { return Math.floor(v / (CELL * CHUNK)); }

    function queueChunk(ci, cj) {
        var key = chunkKeyOf(ci, cj);
        if (S.chunks[key]) return;
        for (var i = 0; i < S.chunkQ.length; i++) if (S.chunkQ[i] === key) return;
        S.chunkQ.push(key);
    }

    function streamWorld(force) {
        var px = playerX(), py = playerY();
        var ci = chunkCoord(px), cj = chunkCoord(py);
        var key = chunkKeyOf(ci, cj);
        var changed = force || key !== S.chunkKey;
        S.chunkKey = key;
        if (!S.chunks[key]) {
            buildChunk(ci, cj);
            changed = true;
        }
        if (changed) {
            for (var di = -CHUNK_CACHE; di <= CHUNK_CACHE; di++) {
                for (var dj = -CHUNK_CACHE; dj <= CHUNK_CACHE; dj++) {
                    queueChunk(ci + di, cj + dj);
                }
            }
            rebuildWorldArrays();
        }
        for (var ck in S.chunks) {
            var parts = ck.split(',');
            var dci = Number(parts[0]), dcj = Number(parts[1]);
            if (Math.abs(dci - ci) > CHUNK_CACHE + 1 || Math.abs(dcj - cj) > CHUNK_CACHE + 1) {
                delete S.chunks[ck];
                for (var c = 0; c < S.cars.length; c++) {
                    if (S.cars[c].chunk === ck && (!S.player || S.cars[c] !== S.player.car)) S.cars[c].remove = true;
                }
                changed = true;
            }
        }
        if (changed) rebuildWorldArrays();
    }

    function streamTick() {
        if (!S.chunkQ.length) return;
        var key = S.chunkQ.shift();
        var parts = key.split(',');
        if (buildChunk(Number(parts[0]), Number(parts[1]))) rebuildWorldArrays();
    }

    function buildWorld() {
        S.blocks = [];
        S.buildings = [];
        S.trees = [];
        S.props = [];
        S.cars = [];
        S.peds = [];
        S.bullets = [];
        S.parts = [];
        S.pickups = [];
        S.skids = [];
        S.poles = [];
        S.wireSpans = [];
        S.chunks = {};
        S.chunkQ = [];
        S.chunkKey = '';
        S.district = '';
        streamWorld(true);
        while (S.chunkQ.length) {
            var qk = S.chunkQ.shift();
            var qp = qk.split(',');
            buildChunk(Number(qp[0]), Number(qp[1]));
        }
        buildIslandFeatures();
        rebuildWorldArrays();
    }

    var BOAT_LOOP = [
        [0, -80], [34, -78], [62, -72], [84, -58], [98, -38], [104, -14], [104, 10], [99, 32],
        [90, 50], [86, 68], [96, 86], [92, 100], [76, 106], [58, 104], [44, 94], [26, 80],
        [4, 76], [-20, 76], [-46, 72], [-68, 64], [-88, 50], [-100, 34], [-104, 14], [-104, -6],
        [-98, -30], [-86, -52], [-68, -68], [-38, -78]
    ];
    var BOAT_LOOP_SEG = [], BOAT_LOOP_LEN = 0;
    function initBoatLoop() {
        if (BOAT_LOOP_SEG.length) return;
        var acc = 0;
        for (var i = 0; i < BOAT_LOOP.length; i++) {
            var a = BOAT_LOOP[i], b = BOAT_LOOP[(i + 1) % BOAT_LOOP.length];
            var x1 = a[0] * CELL, y1 = a[1] * CELL, x2 = b[0] * CELL, y2 = b[1] * CELL;
            var d = len(x2 - x1, y2 - y1);
            BOAT_LOOP_SEG.push({ x1: x1, y1: y1, x2: x2, y2: y2, d: d, start: acc, a: Math.atan2(y2 - y1, x2 - x1) });
            acc += d;
        }
        BOAT_LOOP_LEN = acc;
    }
    function boatLoopPos(dist) {
        initBoatLoop();
        dist = ((dist % BOAT_LOOP_LEN) + BOAT_LOOP_LEN) % BOAT_LOOP_LEN;
        for (var i = 0; i < BOAT_LOOP_SEG.length; i++) {
            var s = BOAT_LOOP_SEG[i];
            if (dist <= s.start + s.d) {
                var u = (dist - s.start) / s.d;
                return { x: s.x1 + (s.x2 - s.x1) * u, y: s.y1 + (s.y2 - s.y1) * u, a: s.a };
            }
        }
        var s0 = BOAT_LOOP_SEG[0];
        return { x: s0.x1, y: s0.y1, a: s0.a };
    }

    function addBoat(x, y, angle, kind, color) {
        kind = kind || 'parked';
        var car = addCar(x, y, angle, color || '#e9eef4', kind);
        car.boat = true;
        car.style = 'boat';
        car.w = 58; car.h = 24;
        car.health = 260;
        car.maxFwd = 620; car.accel = 320; car.reverseAccel = 220; car.turnRate = 1.9; car.brakeDecel = 560;
        car.driver = kind === 'parked' ? 'none' : 'ai';
        car.ai = null;
        if (kind === 'police') { car.police = true; car.siren = 0; }
        return car;
    }

    function updateBoats(dt) {
        var p = S.player;
        for (var i = 0; i < S.cars.length; i++) {
            var b = S.cars[i];
            if (!b.boat || b.dead || b.remove) continue;
            if (b === (p && p.car)) continue;
            if (b.kind === 'police' && b.driver === 'ai' && S.wanted >= 1 && p) {
                b.siren += dt;
                var want = Math.atan2(p.y - b.y, p.x - b.x);
                b.angle = norm(b.angle + clamp(norm(want - b.angle), -1.7 * dt, 1.7 * dt));
                var csp = 380;
                var nx = b.x + Math.cos(b.angle) * csp * dt;
                var ny = b.y + Math.sin(b.angle) * csp * dt;
                if (!isLandPos(nx, ny)) { b.x = nx; b.y = ny; }
                else { b.angle = norm(b.angle + 1.4 * dt); }
                b.speed = csp; b.vx = Math.cos(b.angle) * csp; b.vy = Math.sin(b.angle) * csp;
                continue;
            }
            if (b.boatAI && b.driver === 'ai') {
                b.boatAI.along += b.boatAI.dir * b.boatAI.speed * dt;
                var pos = boatLoopPos(b.boatAI.along);
                b.x = pos.x; b.y = pos.y;
                b.angle = pos.a + (b.boatAI.dir < 0 ? Math.PI : 0);
                b.speed = b.boatAI.speed;
                b.vx = Math.cos(pos.a) * b.boatAI.speed * b.boatAI.dir;
                b.vy = Math.sin(pos.a) * b.boatAI.speed * b.boatAI.dir;
                if (b.kind === 'police') b.siren += dt;
            } else {
                b.speed *= Math.max(0, 1 - 2 * dt);
                b.vx *= Math.max(0, 1 - 2 * dt);
                b.vy *= Math.max(0, 1 - 2 * dt);
            }
        }
    }

    function buildIslandFeatures() {
        S.islandProps = [];
        S.boats = [];
        initBoatLoop();
        var loopCount = 9;
        for (var i = 0; i < loopCount; i++) {
            var along = (i / loopCount) * BOAT_LOOP_LEN + (i * 1733) % 900;
            var bp = boatLoopPos(along);
            var kinds = ['yacht', 'fishing', 'speedboat'];
            var bk = kinds[i % kinds.length];
            var bcol = bk === 'yacht' ? '#e9eef4' : (bk === 'fishing' ? '#3f6f8a' : '#c0392b');
            var boat = addBoat(bp.x, bp.y, bp.a, 'traffic', bcol);
            boat.boatKind = bk;
            boat.boatAI = { along: along, speed: 90 + (i % 4) * 24, dir: i % 2 ? -1 : 1 };
        }
        // police boats patrol the loop
        for (var pb = 0; pb < 2; pb++) {
            var pal = (pb === 0 ? 0.22 : 0.72) * BOAT_LOOP_LEN;
            var pp = boatLoopPos(pal);
            var policeBoat = addBoat(pp.x, pp.y, pp.a, 'police', '#2f5f96');
            policeBoat.boatKind = 'police';
            policeBoat.boatAI = { along: pal, speed: 110, dir: 1 };
        }
        // boats moored at the south docks
        var dockSpots = [
            { x: 45.8 * CELL, y: 70 * CELL, a: Math.PI / 2, c: '#e9eef4' },
            { x: 45.8 * CELL, y: 72.5 * CELL, a: Math.PI / 2, c: '#3f6f8a' },
            { x: 46.75 * CELL, y: 77 * CELL, a: Math.PI / 2, c: '#c0392b' },
            { x: 60 * CELL, y: 89.45 * CELL, a: Math.PI, c: '#e9eef4' }
        ];
        for (var ds = 0; ds < dockSpots.length; ds++) {
            var dsp = dockSpots[ds];
            var db = addBoat(dsp.x, dsp.y, dsp.a, 'parked', dsp.c);
            db.boatKind = ds % 3 === 0 ? 'yacht' : (ds % 3 === 1 ? 'fishing' : 'speedboat');
        }
        S.zooAnimals = [];
        var paddocks = [
            { i: 48, j: -47, kind: 'panda' },
            { i: 57, j: -47, kind: 'elephant' },
            { i: 48, j: -41, kind: 'giraffe' },
            { i: 57, j: -41, kind: 'lion' }
        ];
        for (var p = 0; p < paddocks.length; p++) {
            var pd = paddocks[p];
            var cx = pd.i * CELL, cy = pd.j * CELL - 34;
            var pw = 340, ph = 280;
            S.islandProps.push({ x: cx, y: cy, w: pw, h: ph, a: 0, kind: 'enclosure' });
            var n = 2 + (p % 2);
            for (var a = 0; a < n; a++) {
                S.zooAnimals.push({
                    kind: pd.kind,
                    x: cx + rnd(-pw * 0.3, pw * 0.3),
                    y: cy + rnd(-ph * 0.3, ph * 0.3),
                    x0: cx - pw / 2 + 34, x1: cx + pw / 2 - 34,
                    y0: cy - ph / 2 + 34, y1: cy + ph / 2 - 34,
                    ang: Math.random() * TAU, angle: 0, moving: false, t: Math.random() * 2,
                    speed: 20 + Math.random() * 24, size: 0.85 + Math.random() * 0.35
                });
            }
        }
        // wooden piers at the dock
        S.islandProps.push({ x: 48 * CELL, y: 76 * CELL, w: 30, h: 190, a: 0, kind: 'pier' });
        S.islandProps.push({ x: 58 * CELL, y: 90 * CELL, w: 170, h: 26, a: 0, kind: 'pier' });
    }

    function updateZoo(dt) {
        for (var i = 0; i < S.zooAnimals.length; i++) {
            var a = S.zooAnimals[i];
            a.t -= dt;
            if (a.t <= 0) {
                a.t = 1.4 + Math.random() * 3.2;
                a.ang = Math.random() * TAU;
                a.moving = Math.random() < 0.75;
            }
            if (a.moving) {
                a.x += Math.cos(a.ang) * a.speed * dt;
                a.y += Math.sin(a.ang) * a.speed * dt;
                a.angle = a.ang;
            }
            if (a.x < a.x0) { a.x = a.x0; a.ang = Math.PI - a.ang; a.angle = a.ang; }
            if (a.x > a.x1) { a.x = a.x1; a.ang = Math.PI - a.ang; a.angle = a.ang; }
            if (a.y < a.y0) { a.y = a.y0; a.ang = -a.ang; a.angle = a.ang; }
            if (a.y > a.y1) { a.y = a.y1; a.ang = -a.ang; a.angle = a.ang; }
        }
    }

    /* ------------------------- utility poles (denchu) + power lines ------------------------- */
    // Poles are static world geometry: placed per street line at fixed global coordinates
    // (phase from hash), so every client generates the identical pole field from S.seed.

    function genPoles(chunk) {
        for (var bi = 0; bi < chunk.blocks.length; bi++) {
            var bl = chunk.blocks[bi];
            if (bl.type === 'hwy' || bl.district === 'airport') continue;
            var bxi = Math.round(bl.cx / CELL), byj = Math.round(bl.cy / CELL);
            var sparse = bl.type === 'park' || bl.type === 'lot';
            // each block edge faces one street line; poles stand on the sidewalk rim, 8px inside the block edge
            var sides = [
                { axis: 'v', line: bxi, side: -1, f: bl.cx + HALF - 8, c: bl.cy },
                { axis: 'v', line: bxi - 1, side: 1, f: bl.cx - HALF + 8, c: bl.cy },
                { axis: 'h', line: byj, side: -1, f: bl.cy + HALF - 8, c: bl.cx },
                { axis: 'h', line: byj - 1, side: 1, f: bl.cy - HALF + 8, c: bl.cx }
            ];
            for (var si = 0; si < 4; si++) {
                var sd = sides[si];
                if (hash(bl.seed, 311 + si) < 0.38) continue;   // many street sides stay pole-free
                if (sparse && hash(bl.seed, 301 + si) < 0.5) continue;
                var spacing = 258 + hash(sd.line * 1.31 + si, sd.side * 7.77 + 3) * 62;
                var phase0 = hash(sd.line * 3.17 + sd.side * 13.1, 991.7) * spacing;
                // keep 46px clear of the block corners (intersections / crosswalks live out there)
                var k0 = Math.ceil((sd.c - HALF + 46 - phase0) / spacing);
                var k1 = Math.floor((sd.c + HALF - 46 - phase0) / spacing);
                for (var k = k0; k <= k1; k++) {
                    var a = phase0 + k * spacing;
                    var px = sd.axis === 'v' ? sd.f : a;
                    var py = sd.axis === 'v' ? a : sd.f;
                    if (poleBlocked(chunk, px, py)) continue;
                    chunk.poles.push({
                        x: px, y: py, axis: sd.axis, line: sd.line, side: sd.side,
                        along: a, hgt: 148 + hash(px * 0.31, py * 0.17) * 26,
                        xf: hash(px * 1.3, py * 0.7) < 0.16,
                        key: sd.axis + '|' + sd.line + '|' + sd.side,
                        seed: hash(px, py), drop: poleDrop(chunk, px, py)
                    });
                }
            }
        }
    }

    function poleBlocked(chunk, px, py) {
        var i, b, pr;
        // never inside a building footprint (the collision map) or in front of a loading-bay doorway
        for (i = 0; i < chunk.buildings.length; i++) {
            b = chunk.buildings[i];
            if (px > b.x - 6 && px < b.x + b.w + 6 && py > b.y - 6 && py < b.y + b.h + 6) return true;
            if (b.bay) {
                var bay = b.bay;
                if (px > bay.x - 26 && px < bay.x + bay.w + 26 && py > bay.y - 26 && py < bay.y + bay.h + 26) return true;
            }
        }
        // keep clear of ground props (vending machines, yatai stalls, mailboxes, billboards)
        for (i = 0; i < chunk.props.length; i++) {
            pr = chunk.props[i];
            if (pr.kind !== 'vending' && pr.kind !== 'stall' && pr.kind !== 'mailbox' && pr.kind !== 'billboard') continue;
            var dx = px - pr.x, dy = py - pr.y;
            if (dx * dx + dy * dy < 26 * 26) return true;
        }
        for (i = 0; i < chunk.poles.length; i++) {
            var q = chunk.poles[i];
            var ddx = px - q.x, ddy = py - q.y;
            if (ddx * ddx + ddy * ddy < 24 * 24) return true;
        }
        return false;
    }

    function poleDrop(chunk, px, py) {
        // service drop: a short line from the pole to the nearest building edge
        var best = null, bestD = 46;
        for (var i = 0; i < chunk.buildings.length; i++) {
            var b = chunk.buildings[i];
            var cx = clamp(px, b.x, b.x + b.w), cy = clamp(py, b.y, b.y + b.h);
            var d = len(px - cx, py - cy);
            if (d < bestD) { bestD = d; best = { x: cx, y: cy, b: b }; }
        }
        if (!best || hash(px, py + 9) >= 0.55) return null;
        if (best.b.bay) {
            var bay = best.b.bay;
            if (best.x > bay.x - 2 && best.x < bay.x + bay.w + 2 && best.y > bay.y - 2 && best.y < bay.y + bay.h + 2) return null;
        }
        return { x: best.x, y: best.y };
    }

    function rebuildWires() {
        // chain poles that share a street line + side into wire spans (chains cross chunk borders)
        var groups = {};
        for (var i = 0; i < S.poles.length; i++) {
            var p = S.poles[i];
            var g = groups[p.key];
            if (!g) g = groups[p.key] = [];
            g.push(p);
        }
        var spans = [];
        for (var key in groups) {
            var gg = groups[key];
            gg.sort(function (a, b) { return a.along - b.along; });
            for (var k = 1; k < gg.length; k++) {
                var gap = gg[k].along - gg[k - 1].along;
                if (gap > 20 && gap < 820) spans.push({ p1: gg[k - 1], p2: gg[k] });
            }
        }
        S.wireSpans = spans;
    }

    // A kerbside parking spot near the player: on a block edge, 16px into the road, clear of junctions.
    function parkPoint(minD, maxD) {
        var p = S.player || { x: 0, y: 0 };
        for (var t = 0; t < 24; t++) {
            var bi = clamp(Math.floor(p.x / CELL) + Math.floor(rnd(-6, 7)), -GRID, GRID);
            var bj = clamp(Math.floor(p.y / CELL) + Math.floor(rnd(-6, 7)), -GRID, GRID);
            var d = len(bi * CELL - p.x, bj * CELL - p.y);
            if (d < minD || d > maxD || !isLandBlock(bi, bj) || isCoastBlock(bi, bj)) continue;
            var cx = bi * CELL, cy = bj * CELL;
            var off = rnd(-HALF + 44, HALF - 44);
            var side = Math.floor(Math.random() * 4);
            if (side === 0) return { x: cx + HALF + 16, y: cy + off };
            if (side === 1) return { x: cx - HALF - 16, y: cy + off };
            if (side === 2) return { x: cx + off, y: cy + HALF + 16 };
            return { x: cx + off, y: cy - HALF - 16 };
        }
        return randomRoadPoint(minD, maxD);
    }

    // Pull a freshly parked car out of the traffic lanes and against the kerb
    // (only when it's on a road stretch, not inside a junction).
    function snapToCurb(car) {
        if (!car || car.heli) return;
        var mx = ((car.x - CELL * 0.5) % CELL + CELL) % CELL;
        var my = ((car.y - CELL * 0.5) % CELL + CELL) % CELL;
        var onV = mx < ROAD / 2 || mx > CELL - ROAD / 2;
        var onH = my < ROAD / 2 || my > CELL - ROAD / 2;
        if (onV && !onH) {
            if (my > 170 && my < CELL - 170) {
                var roadX = Math.round((car.x - CELL * 0.5) / CELL) * CELL + CELL * 0.5;
                var off = car.x - roadX;
                if (Math.abs(off) < ROAD / 2 - 24) car.x = roadX + (off >= 0 ? 1 : -1) * (ROAD / 2 - 16);
            }
        } else if (onH && !onV) {
            if (mx > 170 && mx < CELL - 170) {
                var roadY = Math.round((car.y - CELL * 0.5) / CELL) * CELL + CELL * 0.5;
                var off2 = car.y - roadY;
                if (Math.abs(off2) < ROAD / 2 - 24) car.y = roadY + (off2 >= 0 ? 1 : -1) * (ROAD / 2 - 16);
            }
        }
    }

    function randomRoadPoint(minD, maxD) {
        var p = S.player || { x: 0, y: 0 };
        var rad = clamp(Math.ceil((maxD || 2400) / CELL), 2, 14);
        for (var t = 0; t < 48; t++) {
            var i = clamp(Math.floor(p.x / CELL) + Math.floor(rnd(-rad, rad + 1)), -GRID, GRID);
            var j = clamp(Math.floor(p.y / CELL) + Math.floor(rnd(-rad, rad + 1)), -GRID, GRID);
            var x = (i + 0.5) * CELL + rnd(-34, 34);
            var y = (j + 0.5) * CELL + rnd(-34, 34);
            var d = len(x - p.x, y - p.y);
            if (d >= minD && d <= maxD && isLandPos(x, y)) return { x: x, y: y };
        }
        var i2 = clamp(Math.floor(p.x / CELL) + Math.floor(rnd(-3, 4)), -GRID, GRID);
        var j2 = clamp(Math.floor(p.y / CELL) + Math.floor(rnd(-3, 4)), -GRID, GRID);
        if (!isLandBlock(i2, j2)) { i2 = 0; j2 = 0; }
        return { x: (i2 + 0.5) * CELL, y: (j2 + 0.5) * CELL };
    }

    function spawnPickups() {
        for (var i = 0; i < 16; i++) {
            var pt = randomRoadPoint(240, 2600);
            S.pickups.push({ x: pt.x, y: pt.y, kind: i % 5 === 0 ? 'health' : 'cash', t: Math.random() * 6 });
        }
    }

    function makePed(bx, bj, s) {
        var h = HALF - 12;
        var perimeter = h * 8;
        var role = PED_ROLES[Math.floor(Math.random() * PED_ROLES.length) % PED_ROLES.length];
        var scooter = role === 'elder' ? Math.random() < 0.6 : Math.random() < 0.09;
        return {
            id: (S.pedSeq = (S.pedSeq || 0) + 1),   // stable id so MP world sync can match peds
            bi: bx, bj: bj, s: s == null ? Math.random() * perimeter : s,
            dir: Math.random() < 0.5 ? 1 : -1, speed: scooter ? rnd(14, 23) : rnd(28, 52),
            x: 0, y: 0, angle: 0, color: PED_COLORS[Math.floor(Math.random() * PED_COLORS.length) % PED_COLORS.length],
            skin: PED_SKINS[Math.floor(Math.random() * PED_SKINS.length) % PED_SKINS.length],
            pants: PED_PANTS[Math.floor(Math.random() * PED_PANTS.length) % PED_PANTS.length],
            hair: PED_HAIR[Math.floor(Math.random() * PED_HAIR.length) % PED_HAIR.length],
            role: role, hat: role === 'worker' || role === 'courier' ? '#f0c96a' : (role === 'jogger' ? '' : (role === 'salaryman' ? '#5e6a78' : (role === 'schoolgirl' ? '' : PED_HATS[Math.floor(Math.random() * PED_HATS.length) % PED_HATS.length]))),
            scooter: scooter, bag: role === 'courier' || role === 'schoolgirl' || Math.random() < 0.27,
            bagType: role === 'courier' ? 'courier' : (role === 'schoolgirl' ? 'school' : (role === 'salaryman' ? 'briefcase' : 'regular')),
            state: 'walk', down: 0, flee: 0, free: false, cross: null, anim: Math.random() * 6
        };
    }

    function pedPoint(ped) {
        var h = HALF - 12, per = h * 8;
        var s = ((ped.s % per) + per) % per;
        if (s < 2 * h) return { x: ped.bi * CELL - h + s, y: ped.bj * CELL - h, a: 0 };
        if (s < 4 * h) return { x: ped.bi * CELL + h, y: ped.bj * CELL - h + (s - 2 * h), a: Math.PI / 2 };
        if (s < 6 * h) return { x: ped.bi * CELL + h - (s - 4 * h), y: ped.bj * CELL + h, a: Math.PI };
        return { x: ped.bi * CELL - h, y: ped.bj * CELL + h - (s - 6 * h), a: -Math.PI / 2 };
    }

    function onBeltway(x, y) {
        var ring = ringAt(Math.round(x / CELL), Math.round(y / CELL));
        return ring >= BELT_R - 1 && ring <= BELT_R + 2;
    }

    // Vespera Beltway train: a single track loop around the beltway with 4 stations
    var TRAIN_R = BELT_R * CELL;
    var TRAIN_SIDE = TRAIN_R * 2;
    var TRAIN_PERIM = TRAIN_SIDE * 4;
    var TRAIN_STATIONS = [
        { t: TRAIN_SIDE * 0.5, x: 0, y: -TRAIN_R, name: 'VESPERA NORTH' },
        { t: TRAIN_SIDE * 1.5, x: TRAIN_R, y: 0, name: 'VESPERA EAST' },
        { t: TRAIN_SIDE * 2.5, x: 0, y: TRAIN_R, name: 'VESPERA SOUTH' },
        { t: TRAIN_SIDE * 3.5, x: -TRAIN_R, y: 0, name: 'VESPERA WEST' }
    ];
    function trainPoint(t) {
        t = ((t % TRAIN_PERIM) + TRAIN_PERIM) % TRAIN_PERIM;
        var side = Math.floor(t / TRAIN_SIDE);
        var u = t - side * TRAIN_SIDE;
        if (side === 0) return { x: -TRAIN_R + u, y: -TRAIN_R, ang: 0 };
        if (side === 1) return { x: TRAIN_R, y: -TRAIN_R + u, ang: Math.PI / 2 };
        if (side === 2) return { x: TRAIN_R - u, y: TRAIN_R, ang: Math.PI };
        return { x: -TRAIN_R, y: TRAIN_R - u, ang: -Math.PI / 2 };
    }
    function updateTrain(dt) {
        if (!S.train)         S.train = { t: 0, stopT: 0, speed: 3000 };
        var tr = S.train;
        if (tr.stopT > 0) { tr.stopT -= dt; return; }
        var prev = tr.t;
        tr.t = (tr.t + tr.speed * dt) % TRAIN_PERIM;
        for (var i = 0; i < TRAIN_STATIONS.length; i++) {
            var st = TRAIN_STATIONS[i];
            var d = ((st.t - prev) % TRAIN_PERIM + TRAIN_PERIM) % TRAIN_PERIM;
            if (d > 0 && d <= 16) { tr.t = st.t; tr.stopT = 2.5; try { toast('Arriving at ' + st.name, '#9feaff'); } catch (e) {} break; }
        }
    }
    function trainInteract() {
        var p = S.player;
        if (!p || p.car) return false;
        if (S.trainRide) {
            for (var i = 0; i < TRAIN_STATIONS.length; i++) {
                var st = TRAIN_STATIONS[i];
                if (len(p.x - st.x, p.y - st.y) < 170) {
                    S.trainRide = false;
                    p.x = st.x + 60; p.y = st.y + 30;
                    toast('Off the train \u00b7 ' + st.name, '#9feaff');
                    return true;
                }
            }
            toast('Ride to a station to get off', '#ffd166');
            return true;
        }
        for (var j = 0; j < TRAIN_STATIONS.length; j++) {
            var s2 = TRAIN_STATIONS[j];
            if (len(p.x - s2.x, p.y - s2.y) < 150) {
                if (p.cash < 500) { toast('Need \u00a5500 for a train ticket', '#ff9aa8'); return true; }
                p.cash -= 500;
                S.trainRide = true;
                S.saveT = 0.1;
                toast('Ticket \u00a5500 \u00b7 ' + s2.name + ' \u00b7 All aboard', '#7dffb0');
                return true;
            }
        }
        return false;
    }

    function nudgeOffBeltway(o) {
        if (!onBeltway(o.x, o.y)) return;
        var i = Math.round(o.x / CELL), j = Math.round(o.y / CELL);
        var out = (BELT_R + 6) * CELL;
        if (Math.abs(i) >= Math.abs(j)) o.x = i < 0 ? -out : out;
        else o.y = j < 0 ? -out : out;
    }

    // Pick a block near (x, y) that is not on the beltway.
    function safePedBlock(x, y) {
        var bi = 0, bj = 0;
        for (var tries = 0; tries < 14; tries++) {
            bi = clamp(Math.round(x / CELL) + Math.floor(rnd(-3, 4)), -GRID, GRID);
            bj = clamp(Math.round(y / CELL) + Math.floor(rnd(-3, 4)), -GRID, GRID);
            if (!onBeltway(bi * CELL, bj * CELL) && isLandBlock(bi, bj)) return { i: bi, j: bj };
        }
        var pi = clamp(Math.round(x / CELL), -GRID, GRID), pj = clamp(Math.round(y / CELL), -GRID, GRID);
        if (isLandBlock(pi, pj)) return { i: pi, j: pj };
        if (Math.abs(bi) >= Math.abs(bj)) bi = (bi < 0 ? -1 : 1) * (BELT_R + 8);
        else bj = (bj < 0 ? -1 : 1) * (BELT_R + 8);
        return { i: clamp(bi, -GRID, GRID), j: clamp(bj, -GRID, GRID) };
    }

    function spawnPedNear(x, y) {
        var blk = safePedBlock(x, y);
        var bi = blk.i, bj = blk.j;
        var ped = makePed(bi, bj);
        var pt = pedPoint(ped);
        ped.x = pt.x; ped.y = pt.y;
        S.peds.push(ped);
        return ped;
    }

    function avoidBeltway(car) {
        if (car.x === undefined || car.y === undefined) return;
        nudgeOffBeltway(car);
    }

    function placeTraffic(car) {
        var p = S.player || { x: 0, y: 0 };
        // rolled per client (not seed-locked); the MP host syncs real positions every 0.5s
        var axis = 'x', sign = 1, off = 900, x = p.x + 60, y = p.y, ok = false;
        for (var tryN = 0; tryN < 14 && !ok; tryN++) {
            var h1 = Math.random(), h2 = Math.random(), h3 = Math.random();
            axis = h1 < 0.5 ? 'x' : 'y';
            sign = h2 < 0.5 ? 1 : -1;
            off = tryN < 8 ? 820 + h3 * 580 : 160 + h3 * 320;
            if (axis === 'x') {
                var k = clamp(Math.round(p.y / CELL - 0.5), -GRID, GRID - 1);
                var roadY = (k + 0.5) * CELL;
                x = p.x - sign * off;
                y = roadY + (sign > 0 ? 34 : -34);
            } else {
                var k2 = clamp(Math.round(p.x / CELL - 0.5), -GRID, GRID - 1);
                var roadX = (k2 + 0.5) * CELL;
                y = p.y - sign * off;
                x = roadX + (sign > 0 ? -34 : 34);
            }
            ok = isLandPos(x, y) && !isCoastBlock(Math.round(x / CELL), Math.round(y / CELL));
        }
        if (!ok) {
            axis = 'x'; sign = 1;
            var k3 = clamp(Math.round(p.y / CELL - 0.5), -GRID, GRID - 1);
            y = (k3 + 0.5) * CELL; x = p.x + 50;
        }
        // heavier / slower vehicle types cruise slower; still deterministic per tid
        var mph0 = 50 + Math.floor(Math.random() * 9) * 5;
        var spd = mph0 * 4.47;
        car.x = x; car.y = y;
        if (axis === 'x') car.angle = sign > 0 ? 0 : Math.PI;
        else car.angle = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
        car.ai = { axis: axis, sign: sign, speed: spd, speedMph: mph0, speedTimer: 5, lane: Math.floor(Math.random() * 3), laneChangeCd: 0 };
        car.speed = 0;
        car.vx = 0; car.vy = 0;
        car.dead = false;
        car.health = carHealth(car.style);
        car.idleT = 0;
        avoidBeltway(car);
    }

    // A car that is not parked and has sat still for 10 seconds is dead weight:
    // move it to another road somewhere out of sight.
    function respawnIdleCar(car) {
        if (!car) return;
        car.idleT = 0;
        if (car.kind === 'traffic') { placeTraffic(car); return; }
        var pt = parkPoint(950, 1900);
        car.x = pt.x;
        car.y = pt.y;
        car.speed = 0; car.vx = 0; car.vy = 0;
        car.dead = false; car.remove = false; car.removed = false;
        car.health = Math.max(car.health || 0, carHealth(car.style));
        car.angle = Math.atan2(playerY() - pt.y, playerX() - pt.x);
        if (car.police) car.ai = { chase: true };
    }

    var SAVE_KEY = 'lessfun_city_vespera_save';
    function loadSave() {
        try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function writeSave() {
        if (!S.player) return;
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify({
                cash: Math.round(S.player.cash * 100) / 100,
                hp: Math.round((S.player.hp || 100) * 10) / 10,
                home: S.home, missions: S.missionsDone, earned: Math.floor(S.totalEarned || 0),
                best: Math.floor(S.best || 0),
                infl: 1   // save already in inflated (160x) yen
            }));
        } catch (e) {}
    }

    function resetGame() {
        keys = {};
        pointer.active = false;
        S.time = 0;
        S.seed = 2187; // fixed seed: the map is prebuilt, the same city every run
        S.over = false;
        S.started = false;
        S.wanted = 0; S.wantedCool = 0; S.wantedFlash = 0; S.crimes = 0; S.temp = 21 + Math.floor(Math.random() * 14);
        S.missionsDone = 0; S.missionCool = 0;
        S.anim = null; S.tankTimer = 0; S.fade = null;
        S.carSeq = 0;
        S.heliTimer = 0; S.helis = [];
        S.roadblockTimer = 0;
        S.hidden = false; S.redCd = 0; S.inBox = false;
        S.killReason = ''; S.wantedReason = '';
        S.scene = 'city'; S.wh = null; S.whSave = null; S.whJob = null; S.talk = null; S.npcChat = null;
        S.footCops = []; S.footTimer = 0; S.arrestT = 0; S.jailed = false; S.jailT = 0; S.copCap = 5;
        var jailEl = document.getElementById('chJail');
        if (jailEl) jailEl.classList.remove('is-on');
        if (S.player && !S.player.phoneModel) S.player.phoneModel = 'iphone18pro';
        var phoneBtn = document.getElementById('chPhoneBtn');
        if (phoneBtn) phoneBtn.style.display = '';
        applyPhoneCase();
        S.toast = ''; S.toastT = 0; S.hintT = 0;
        S.trafficTimer = 0; S.copTimer = 0;
        S.garageSpawned = false;
        S.quake = { t: 0, dur: 0, mag: 0, warned: false, warnMag: 0, warnThreshold: 0, warnedFor: 0, slot: -1, autoPhone: false, alertOn: false };
        S.enteredCar = false;
        S.tornadoAutoT = 100 + Math.random() * 60;
        S.tempTimer = 0;
        S.tempTick = 0;
        S.cookT = 0;
        S.drinkBoostT = 0;
        S.drunkT = 0;
        S.drunk = false;
        S.slightlyDrunk = false;
        S.crashShake = 0;
        S.recoilX = 0;
        S.recoilY = 0;
        S.hurtFlash = 0;
        S.hurtDir = 0;
        S.hurtDirT = 0;
        S.hpLag = 100;
        S.player = {
            x: RB_X, y: RB_Y + 42, angle: 0, aim: 0,
            hp: 100, maxHp: 100, car: null, cash: 0, ammo: 12, reload: 0, fireCd: 0, fireKick: 0, muzzleT: 0, muzzleSeed: 0, recoilHeat: 0, enterHidden: false,
            hurtT: 0, hurtAng: 0, hurtDirX: 0, hurtDirY: 0, pushVx: 0, pushVy: 0,
            footAnim: 0, sprint: false, lastShot: 0, infYen: false, phoneModel: 'iphone18pro', outfit: loadOutfit(), skin: loadSkin(), hair: loadHair()
        };
        S.cam.x = S.player.x;
        S.cam.y = S.player.y;
        S.lastSeen.x = S.player.x;
        S.lastSeen.y = S.player.y;
        S.cam.zoom = 1.5;
        S.cam.killZoomT = 0;
        S.cam.killCamT = 0;
        buildWorld();
        addCar(60, -HALF - 16, 0, '#d9c04f', 'parked');   // kerbside, not in the junction
        // parked choppers on helipads — airport apron first, then hospital / military base
        var pads = [];
        for (var hp = 0; hp < S.props.length; hp++) {
            var pr = S.props[hp];
            if (pr.kind === 'helipad') pads.push(pr);
        }
        pads.sort(function (a, b) { return (b.airport ? 1 : 0) - (a.airport ? 1 : 0); });
        for (var hh = 0; hh < Math.min(3, pads.length); hh++) {
            addHeli(pads[hh].x + 8, pads[hh].y + 8, hash(S.seed, hh * 9.3) * TAU, 'parked');
        }
        // lucky break: sometimes a chopper is left idling right next to spawn
        if (Math.random() < 0.12) {
            addHeli(RB_X, RB_Y + 330, Math.PI / 2, 'parked');
            toast('Lucky — someone left a chopper idling nearby!', '#7dffb0');
        }
        S.phone = { x: CELL * 2.5, y: CELL * 0.5 };
        S.mission = {
            stage: 'idle', x: S.phone.x, y: S.phone.y, timer: 0, reward: y(320),
            target: null, title: 'Find the yellow phone'
        };
        S.nav.points = [];
        S.nav.old = null;
        S.nav.mix = 1;
        S.nav.key = '';
        S.nav.t = 0;
        S.waypoint = null;
        S.mapOpen = false;
        S.pois = makePois();
        S.mapCanvas = null;
        S.mapHits = [];
        S.taxi = null;
        S.ambulance = null;
        S.pedAmb = [];
        S.taxiFleet = makeTaxiFleet();
        taxiDraft = null;
        var confirmEl = document.getElementById('chTaxiConfirm');
        if (confirmEl) { confirmEl.classList.remove('is-on'); confirmEl.setAttribute('aria-hidden', 'true'); }
        S.heist = heistOffer();
        S.heistCool = 0;
        spawnPickups();
        for (var i = 0; i < S.trafficTarget; i++) {
            var car = addCar(0, 0, 0, CAR_COLORS[i % CAR_COLORS.length], 'traffic');
            placeTraffic(car);
        }
        for (var j = 0; j < 84; j++) spawnPedNear(S.player.x, S.player.y);
        S.hintT = 14;
        try { S.best = Number(localStorage.getItem('lessfun_city_best') || 0) || 0; } catch (e) { S.best = 0; }
        var sv = loadSave();
        // one-time migration: pre-inflation saves get their yen multiplied by 160x
        var inflMigrated = Number(sv.infl) === 1;
        if (!inflMigrated) S.best *= YEN_INFL;
        S.home = sv.home || null;
        var _svHp = Number(sv.hp);
        if (!isFinite(_svHp) || _svHp <= 0) _svHp = 100;
        S.player.hp = Math.max(1, Math.min(S.player.maxHp || 100, _svHp));
        S._hpLast = S.player.hp;
        S.player.cash = Math.max(0, (Number(sv.cash) || 0) * (inflMigrated ? 1 : YEN_INFL));
        S.missionsDone = Math.max(S.missionsDone, Number(sv.missions) || 0);
        S.totalEarned = Math.max(0, (Number(sv.earned) || 0) * (inflMigrated ? 1 : YEN_INFL));
        // the account TotallyMason gets infinite yen
        try {
            if (typeof currentUser !== 'undefined' && currentUser && String(currentUser.username || '').toLowerCase() === 'totallymason') S.player.infYen = true;
        } catch (e) {}
        if (S.player.infYen) S.player.cash = Infinity;
        if (S.player.cash > S.best) S.best = S.player.cash;
    }

    /* ------------------------- public city multiplayer ------------------------- */

    function cityMpSanitizeName(value) {
        return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 16);
    }

    function cityMpClient() {
        try {
            if (typeof nasWs !== 'undefined' && nasWs && nasWs.enabled) return nasWs;
            return (typeof supabaseClient !== 'undefined' && supabaseClient) ? supabaseClient : null;
        } catch (e) {
            return null;
        }
    }

    function cityMpMakeId() {
        try {
            if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
        } catch (e) {}
        return 'city-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    }

    function cityMpDisplayName() {
        var name = '';
        try {
            if (typeof currentUser !== 'undefined' && currentUser && currentUser.username && currentUser.username !== 'Guest' && currentUser.username !== 'Anonymous-Guest') name = currentUser.username;
        } catch (e) {}
        return cityMpSanitizeName(name) || 'Driver';
    }

    function cityMpJoin() {
        if (cityMp.active) return true;
        var client = cityMpClient();
        if (!client) {
            toast('Public city is unavailable right now', '#ff9aa8');
            return false;
        }
        cityMp.id = cityMpMakeId();
        cityMp.name = cityMpDisplayName();
        cityMp.joinedAt = Date.now();
        cityMp.players = [];
        cityMp.remotes = {};
        cityMp.lastSend = 0;
        cityMp.ready = false;
        cityMp.active = true;
        window.cityMultiplayerActive = true;
        try { if (typeof window.touchPresence === 'function') window.touchPresence(); } catch (e) {}
        cityMp.rideId = '';
        cityMp.status = 'Connecting…';
        var channel = client.channel(cityMp.channelName, {
            config: { presence: { key: cityMp.id } }
        });
        cityMp.channel = channel;
        channel.on('broadcast', { event: 'city-state' }, function (message) {
            cityMpReceive(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-hit' }, function (message) {
            cityMpTakeHit(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-world' }, function (message) {
            cityMpReceiveWorld(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-atm-gift' }, function (message) {
            cityMpReceiveAtmGift(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-med-transfer' }, function (message) {
            cityMpReceiveMedTransfer(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-tornado' }, function (message) {
            cityMpReceiveTornado(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-tsunami' }, function (message) {
            cityMpReceiveTsunami(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-quake' }, function (message) {
            cityMpReceiveQuake(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-clear-stars' }, function (message) {
            cityMpReceiveClearStars(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-carjack' }, function (message) {
            cityMpReceiveCarjack(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-wa' }, function (message) {
            cityMpReceiveWa(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-wa-ack' }, function (message) {
            cityMpReceiveWaAck(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-wa-typing' }, function (message) {
            cityMpReceiveWaTyping(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-call-pickup' }, function (message) {
            cityMpReceiveCallPickup(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-rtc-offer' }, function (message) {
            cityMpReceiveRtcOffer(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-rtc-answer' }, function (message) {
            cityMpReceiveRtcAnswer(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-rtc-ice' }, function (message) {
            cityMpReceiveRtcIce(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-call-end' }, function (message) {
            cityMpReceiveCallEnd(message && message.payload);
        });
        channel.on('broadcast', { event: 'city-call' }, function (message) {
            cityMpReceiveCall(message && message.payload);
        });
        channel.on('presence', { event: 'sync' }, function () { cityMpSync(); });
        channel.on('presence', { event: 'join' }, function () { cityMpSync(); });
        channel.on('presence', { event: 'leave' }, function () { cityMpSync(); });
        channel.subscribe(function (status) {
            if (cityMp.channel !== channel) return;
            if (status === 'SUBSCRIBED') {
                cityMp.ready = true;
                cityMp.status = 'Online';
                var tracked = channel.track({ id: cityMp.id, name: cityMp.name, joinedAt: cityMp.joinedAt });
                if (tracked && tracked.catch) tracked.catch(function () {});
                toast('Public city · ghost drivers enabled', '#9feaff');
                cityMpSync();
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                cityMp.ready = false;
                toast('Public city could not connect · driving solo', '#ff9aa8');
                cityMpLeave(true);
            }
        });
        return true;
    }

    function cityMpLeave(quiet) {
        var wasActive = cityMp.active || cityMp.channel;
        var channel = cityMp.channel;
        cityMp.channel = null;
        cityMp.active = false;
        window.cityMultiplayerActive = false;
        try { if (typeof window.touchPresence === 'function') window.touchPresence(); } catch (e) {}
        cityMp.ready = false;
        cityMp.players = [];
        cityMp.remotes = {};
        cityMp.rideId = '';
        if (channel) {
            try {
                var left = channel.untrack();
                if (left && left.catch) left.catch(function () {});
            } catch (e) {}
            var client = cityMpClient();
            if (client && client.removeChannel) {
                try {
                    var removed = client.removeChannel(channel);
                    if (removed && removed.catch) removed.catch(function () {});
                } catch (e) {}
            }
        }
        if (!quiet && wasActive) toast('Left the public city', '#9fb3c8');
    }

    function cityMpSync() {
        if (!cityMp.channel || !cityMp.active) return;
        var state = {};
        try { state = cityMp.channel.presenceState() || {}; } catch (e) { state = {}; }
        var players = [];
        var seen = {};
        Object.keys(state).forEach(function (key) {
            var entries = state[key] || [];
            for (var i = 0; i < entries.length; i++) {
                var entry = entries[i];
                if (!entry || !entry.id || seen[String(entry.id)]) continue;
                seen[String(entry.id)] = true;
                players.push({ id: String(entry.id), name: cityMpSanitizeName(entry.name) || 'Driver' });
            }
        });
        if (!seen[cityMp.id]) players.push({ id: cityMp.id, name: cityMp.name || 'Driver' });
        cityMp.players = players;
        // host = lowest player id; the host's traffic/pedestrian world is authoritative
        var ids = players.map(function (pl) { return pl.id; }).sort();
        cityMp.hostId = ids[0] || cityMp.id;
        Object.keys(cityMp.remotes).forEach(function (id) {
            if (!seen[id]) delete cityMp.remotes[id];
        });
    }

    function cityMpReceive(payload) {
        if (!cityMp.active || !payload || !payload.id || String(payload.id) === cityMp.id) return;
        var x = Number(payload.x), y = Number(payload.y);
        if (!isFinite(x) || !isFinite(y)) return;
        var style = String(payload.style || 'sedan');
        if (CAR_STYLES.indexOf(style) < 0 && style !== 'cruiser' && style !== 'tank' && style !== 'heli') style = 'sedan';
        var color = String(payload.color || '#e8eef6');
        if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#e8eef6';
        var id = String(payload.id);
        var remote = cityMp.remotes[id];
        if (!remote) {
            remote = { id: id, x: clamp(x, WORLD_MIN, WORLD_MAX), y: clamp(y, WORLD_MIN, WORLD_MAX), angle: 0 };
            cityMp.remotes[id] = remote;
        }
        remote.name = cityMpSanitizeName(payload.name) || 'Driver';
        if (window.cityTeleportTo && remote.name === window.cityTeleportTo && S.player) {
            S.player.x = remote.tx || remote.x;
            S.player.y = remote.ty || remote.y;
            S.player.angle = remote.tAngle || 0;
            window.cityTeleportTo = '';
        }
        remote.tx = clamp(x, WORLD_MIN, WORLD_MAX);
        remote.ty = clamp(y, WORLD_MIN, WORLD_MAX);
        remote.tAngle = Number(payload.angle) || 0;
        remote.car = !!payload.car;
        remote.mode = payload.mode === 'interior' ? 'interior' : 'city';
        var _prevWhKey = remote.whKey || '';
        remote.whKey = String(payload.whKey || '');
        var _rix = Number(payload.ix), _riy = Number(payload.iy);
        remote.tix = isFinite(_rix) ? clamp(_rix, -4000, 4000) : 0;
        remote.tiy = isFinite(_riy) ? clamp(_riy, -4000, 4000) : 0;
        remote.tia = Number(payload.ia) || 0;
        if (!remote.whKey || _prevWhKey !== remote.whKey) { remote.ix = null; remote.iy = null; }
        remote.color = color;
        remote.style = style;
        remote.police = !!payload.police;
        remote.tank = !!payload.tank;
        remote.venmoAccept = (payload.venmoAccept === 'none' || payload.venmoAccept === 'friends') ? payload.venmoAccept : 'all';
        remote.venmoMessages = (payload.venmoMessages !== false);
        remote.wanted = clamp(Number(payload.wanted) || 0, 0, 6);
        var _rtemp = Number(payload.temp);
        if (isFinite(_rtemp)) {
            remote.temp = clamp(_rtemp, 0, 50);
            var _senderIsMason = remote.name && String(remote.name).toLowerCase() === 'totallymason';
            var _senderIsHost = cityMp.hostId && String(payload.id) === String(cityMp.hostId);
            if (_senderIsMason || _senderIsHost) S.temp = remote.temp;
        }
        var _rshots = Number(payload.shots);
        if (isFinite(_rshots)) remote.shots = Math.max(0, Math.floor(_rshots));
        if (cityMp.id === cityMp.hostId) cityShotsHeatCheck();
        remote.phone = String(payload.phone || '');
        remote.maxHp = Math.max(1, Number(payload.maxHp) || 100);
        remote.hp = clamp(Number(payload.hp) || remote.maxHp, 0, remote.maxHp);
        remote.outfit = clamp(Number(payload.outfit) || 0, 0, OUTFITS.length - 1);
        remote.skin = clamp(Number(payload.skin) || 0, 0, SKINS.length - 1);
        remote.hair = clamp(Number(payload.hair) || 0, 0, HAIRS.length - 1);
        remote.taxi = null;
        if (payload.taxi && typeof payload.taxi === 'object') {
            var tx = Number(payload.taxi.x), ty = Number(payload.taxi.y);
            if (isFinite(tx) && isFinite(ty)) {
                remote.taxi = {
                    tx: clamp(tx, WORLD_MIN, WORLD_MAX),
                    ty: clamp(ty, WORLD_MIN, WORLD_MAX),
                    tAngle: Number(payload.taxi.a) || 0,
                    cls: payload.taxi.cls === 'van' ? 'van' : (payload.taxi.cls === 'luxury' ? 'luxury' : 'standard'),
                    seats: clamp(Math.round(Number(payload.taxi.seats) || 4), 1, 6),
                    people: clamp(Math.round(Number(payload.taxi.people) || 1), 1, 6),
                    riders: clamp(Math.round(Number(payload.taxi.riders) || 1), 0, 6),
                    dest: String(payload.taxi.dest || '').slice(0, 40),
                    state: String(payload.taxi.state || 'coming').slice(0, 12)
                };
                if (!remote.taxiX) { remote.taxiX = remote.taxi.tx; remote.taxiY = remote.taxi.ty; }
            }
        }
        remote.units = Array.isArray(payload.units) ? payload.units.slice(0, 32) : [];
        // keep local damage state for the other player's police so we can shoot them
        var prevHp = remote.unitHp || {};
        var prevDead = remote.unitDead || {};
        var freshHp = {}, freshDead = {};
        for (var ui = 0; ui < remote.units.length; ui++) {
            var u = remote.units[ui];
            if (!u) continue;
            var uk = cityMpUnitKey(u);
            if (prevDead[uk]) { freshDead[uk] = true; freshHp[uk] = 0; }
            else if (prevHp[uk] != null) { freshHp[uk] = prevHp[uk]; }
            else freshHp[uk] = u.h || (u.t === 'foot' ? 68 : (u.t === 'tank' ? 900 : 140));
        }
        remote.unitHp = freshHp;
        remote.unitDead = freshDead;
        var wasRidingWith = remote.rideWith || '';
        remote.rideWith = payload.rideWith ? String(payload.rideWith) : '';
        remote.lastSeen = Date.now();
        if (chPhoneApp === 'phone') try { updateWhatsAppUi(); } catch (e) {}
        // someone hopped into the local player's car
        if (remote.rideWith && remote.rideWith === cityMp.id && wasRidingWith !== cityMp.id && remote.name) {
            var myTaxi = S.taxi;
            if (myTaxi && myTaxi.car) {
                toast(remote.name + ' joined your taxi', '#ffd166');
            } else {
                toast(remote.name + ' is riding with you', '#9feaff');
            }
        }
    }

    // Stable-ish key for a remote police unit so local damage sticks between packets.
    function cityMpUnitKey(u) {
        return u.t + ':' + Math.round(u.x / 26) + ':' + Math.round(u.y / 26);
    }

    /* Shooting another player's police helps them shake the heat.
       We damage the ghost unit locally and ping the owner so their copy takes it too. */
    function cityMpDamageRemoteUnit(ownerId, unit, dmg) {
        var r = cityMp.remotes[ownerId];
        if (!r || !r.units) return false;
        if (!r.unitHp) r.unitHp = {};
        if (!r.unitDead) r.unitDead = {};
        var key = cityMpUnitKey(unit);
        if (r.unitDead[key]) return false;
        var hp = r.unitHp[key];
        if (hp == null) hp = unit.h || (unit.t === 'foot' ? 68 : (unit.t === 'tank' ? 900 : 140));
        hp -= dmg;
        r.unitHp[key] = hp;
        if (hp <= 0) {
            r.unitDead[key] = true;
            toast('Cop disabled — ' + (r.name || 'driver') + ' is free', '#7dffb0');
        } else {
            toast('Helping ' + (r.name || 'driver') + ' — cop hit', '#9feaff');
        }
        // tell the owner so their real cop takes the damage
        try {
            if (cityMp.channel && cityMp.channel.send) {
                var sent = cityMp.channel.send({
                    type: 'broadcast',
                    event: 'city-hit',
                    payload: { id: cityMp.id, target: ownerId, t: unit.t, x: unit.x, y: unit.y, d: dmg }
                });
                if (sent && sent.catch) sent.catch(function () {});
            }
        } catch (e) {}
        return true;
    }

    // Another player shot one of our cops — apply the damage to our real unit.
    function cityMpTakeHit(payload) {
        if (!payload || payload.target !== cityMp.id || !S.player) return;
        var x = Number(payload.x), y = Number(payload.y);
        if (!isFinite(x) || !isFinite(y)) return;
        var dmg = clamp(Number(payload.d) || 0, 0, 60);
        if (dmg <= 0) return;
        var t = String(payload.t || 'police');
        var best = null, bd = 90;
        var i, u;
        if (t === 'foot') {
            for (i = 0; i < S.footCops.length; i++) {
                u = S.footCops[i];
                if (!u) continue;
                var fd = len(u.x - x, u.y - y);
                if (fd < bd) { bd = fd; best = { kind: 'foot', ref: u }; }
            }
        } else {
            for (i = 0; i < S.cars.length; i++) {
                u = S.cars[i];
                if (!u || u.dead || u.removed) continue;
                if (t === 'tank' ? !u.tank : (!u.police || u.tank)) continue;
                var cd = len(u.x - x, u.y - y);
                if (cd < bd) { bd = cd; best = { kind: 'car', ref: u }; }
            }
        }
        if (!best) return;
        if (best.kind === 'foot') {
            best.ref.hp -= dmg;
            if (best.ref.hp <= 0) {
                var idx = S.footCops.indexOf(best.ref);
                if (idx >= 0) S.footCops.splice(idx, 1);
                toast('A friendly took out one of your officers', '#ffd166');
            }
        } else {
            damageCar(best.ref, dmg);
            toast('A friendly hit your cop', '#ffd166');
        }
    }

    function cityMpCollectUnits(px, py) {
        var out = [];
        var cap = 24;
        // police cars + tanks
        for (var i = 0; i < S.cars.length && out.length < cap; i++) {
            var c = S.cars[i];
            if (!c || c.dead || c.removed) continue;
            if (!c.police && !c.tank) continue;
            if (len(c.x - px, c.y - py) > 2400) continue;
            out.push({ t: c.tank ? 'tank' : 'police', x: c.x, y: c.y, a: c.angle || 0, h: Math.max(1, Math.round(c.health || 0)) });
        }
        // ground officers
        for (var i = 0; i < S.footCops.length && out.length < cap; i++) {
            var f = S.footCops[i];
            if (!f) continue;
            if (len(f.x - px, f.y - py) > 2400) continue;
            out.push({ t: 'foot', x: f.x, y: f.y, a: f.angle || 0, h: Math.max(1, Math.round(f.hp || 0)) });
        }
        // helicopters
        for (var i = 0; i < S.helis.length && out.length < cap; i++) {
            var h = S.helis[i];
            if (!h) continue;
            if (len(h.x - px, h.y - py) > 3000) continue;
            out.push({ t: 'heli', x: h.x, y: h.y, a: h.angle || 0, h: 220 });
        }
        return out;
    }

    function cityMpSend() {
        if (!cityMp.active || !cityMp.ready || !cityMp.channel || !S.player) return;
        var p = S.player;
        var car = p.car;
        // a taxi we're riding is shared with everyone so other players can see it
        var taxi = null;
        if (S.taxi && S.taxi.car) {
            var t = S.taxi;
            var riders = 1 + cityMpRideCount(cityMp.id);
            taxi = {
                x: t.car.x, y: t.car.y, a: t.car.angle || 0,
                cls: t.class || 'standard',
                seats: t.class === 'van' ? 6 : 4,
                people: t.people || 1,
                riders: riders,
                dest: t.dest ? t.dest.name : '',
                state: t.state || 'coming'
            };
        }
        var inInterior = S.scene === 'wh';
        var rangeKey = (inInterior && S.wh && S.wh.b) ? (Math.round(S.wh.b.x) + ',' + Math.round(S.wh.b.y)) : '';
        var worldX = inInterior && S.whSave ? S.whSave.x : (car ? car.x : p.x);
        var worldY = inInterior && S.whSave ? S.whSave.y : (car ? car.y : p.y);
        var sent = cityMp.channel.send({
            type: 'broadcast',
            event: 'city-state',
            payload: {
                id: cityMp.id,
                name: cityMp.name,
                x: worldX,
                y: worldY,
                angle: car ? car.angle : p.aim,
                car: !!car,
                color: car ? car.color : '#5fe7ff',
                style: car ? (car.style || 'sedan') : 'sedan',
                police: car ? !!car.police : false,
                tank: car ? !!car.tank : false,
                wanted: S.wanted || 0,
                temp: (S.temp != null ? S.temp : 30),
                shots: (S.shots || 0),
                phone: playerPhoneNumber,
                hp: Math.round(S.player.hp || 100),
                maxHp: Math.round(S.player.maxHp || 100),
                outfit: S.player.outfit || 0,
                skin: S.player.skin || 0,
                hair: S.player.hair || 0,
                taxi: taxi,
                mode: S.scene === 'wh' ? 'interior' : 'city',
                whKey: rangeKey,
                ix: rangeKey ? p.x : 0,
                iy: rangeKey ? p.y : 0,
                ia: rangeKey ? p.aim : 0,
                rideWith: cityMp.rideId || '',
                venmoAccept: (loadSettings().venmoAccept || 'all'),
                venmoMessages: (loadSettings().venmoMessages !== false),
                units: cityMpCollectUnits(car ? car.x : p.x, car ? car.y : p.y)
            }
        });
        if (sent && sent.catch) sent.catch(function () {});
    }

    // host broadcasts the traffic + pedestrian world every 0.5s so everyone sees the same city
    function cityMpSendWorld() {
        if (!cityMp.active || !cityMp.channel || !S.player) return;
        var cars = [];
        for (var i = 0; i < S.cars.length && cars.length < 90; i++) {
            var c = S.cars[i];
            if (!c || c.dead || c.remove || c.police || c.tank || c.heli || c.boat || c.tid == null || c.tid < 0) continue;
            cars.push([c.tid, Math.round(c.x), Math.round(c.y), Math.round((c.angle || 0) * 100) / 100]);
        }
        var peds = [];
        for (var j = 0; j < S.peds.length && peds.length < 120; j++) {
            var p = S.peds[j];
            if (!p || p.id == null) continue;
            peds.push([p.id, Math.round(p.x), Math.round(p.y)]);
        }
        var sent = cityMp.channel.send({
            type: 'broadcast',
            event: 'city-world',
            payload: { id: cityMp.id, cars: cars, peds: peds }
        });
        if (sent && sent.catch) sent.catch(function () {});
    }

    function cityMpReceiveWorld(payload) {
        if (!cityMp.active || !payload || String(payload.id) === cityMp.id) return;
        if (cityMp.id === cityMp.hostId) return;   // only the host's world is authoritative
        if (Array.isArray(payload.cars)) {
            for (var i = 0; i < payload.cars.length; i++) {
                var w = payload.cars[i];
                if (!w || w.length < 4) continue;
                for (var j = 0; j < S.cars.length; j++) {
                    var c = S.cars[j];
                    if (c && c.tid === w[0] && !c.police && !c.tank && !c.heli && !c.boat && !c.dead) {
                        c.tx = w[1]; c.ty = w[2]; c.ta = w[3]; c.sync = true;
                        break;
                    }
                }
            }
        }
        if (Array.isArray(payload.peds)) {
            for (var k = 0; k < payload.peds.length; k++) {
                var pw = payload.peds[k];
                if (!pw || pw.length < 3) continue;
                for (var m = 0; m < S.peds.length; m++) {
                    var pd = S.peds[m];
                    if (pd && pd.id === pw[0]) {
                        pd.tx = pw[1]; pd.ty = pw[2]; pd.sync = true;
                        break;
                    }
                }
            }
        }
    }

    function cityMpReceiveAtmGift(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.to) !== cityMp.id) return;
        var _mode = (loadSettings().venmoAccept || 'all');
        if (_mode === 'none') { toast('This user does not accept payments.', '#ff9aa8'); return; }
        var amt = Number(payload.amount) || 0;
        if (amt <= 0) return;
        var p = S.player;
        if (p) { p.cash += amt; S.saveT = 0.1; }
        var _msg = (payload.message ? String(payload.message).trim().slice(0, 60) : '');
        var _showMsg = (loadSettings().venmoMessages !== false) && _msg;
        var _from = payload.fromName || 'someone';
        if (!chPhoneOpen) try { cityTogglePhone(true); } catch (e) {}
        try { cityPhoneIslandShow('+\u00a5' + amt.toLocaleString() + ' from ' + _from, '\ud83d\udcb8'); } catch (e) {}
        toast('Venmo received \u00b7 +\u00a5' + amt.toLocaleString() + ' from ' + _from + (_showMsg ? ' \u00b7 ' + _msg : ''), '#7dffb0');
    }

    function cityMpReceiveMedTransfer(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.to) !== cityMp.id) return;
        var amt = Math.floor(Number(payload.amount) || 0);
        if (amt <= 0) return;
        var p = S.player;
        if (!p) return;
        var maxHp = p.maxHp || 100;
        p.hp = Math.min(maxHp, (p.hp || 0) + amt);
        S.saveT = 0.1;
        toast('SugoiMed received \u00b7 +' + amt + '% health from ' + (payload.fromName || 'someone'), '#7dffb0');
    }

    function cityMpReceiveTornado(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.id) === cityMp.id) return;
        var x = Number(payload.x), y = Number(payload.y);
        if (!isFinite(x) || !isFinite(y)) return;
        var delay = Number(payload.delay);
        if (!isFinite(delay) || delay <= 0) delay = 3 + Math.random() * 2;
        var startedAt = Number(payload.startedAt);
        if (!isFinite(startedAt)) startedAt = Date.now();
        var _ef = Number(payload.ef);
        if (!isFinite(_ef)) _ef = 4;
        _ef = Math.max(0, Math.min(6, Math.round(_ef)));
        // schedule pending locally with the same activation time
        var pending = { x: x, y: y, delay: delay, startedAt: startedAt, activateAt: startedAt + delay * 1000, ef: _ef };
        S.tornadoPending = pending;
        S.tornadoAutoT = 100 + Math.random() * 60;
        if (S.started && !S.over && S.scene === 'city') {
            if (!chPhoneOpen) { chPhoneUserTouched = false; cityTogglePhone(true); pending.autoPhone = true; }
        }
        if (cityBattery > 0) {
            try { playAlertTone(alertSettings.tone, alertSettings.volume); } catch (e) {}
            toast('🌪️ EF' + _ef + ' Tornado warning · activating in ' + Math.ceil(delay) + 's', '#ff9d5c');
        }
    }

    function cityMpReceiveTsunami(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.id) === cityMp.id) return;
        var delay = Number(payload.delay);
        if (!isFinite(delay) || delay <= 0) delay = 5 + Math.random() * 10;
        var startedAt = Number(payload.startedAt);
        if (!isFinite(startedAt)) startedAt = Date.now();
        var pending = { delay: delay, startedAt: startedAt, activateAt: startedAt + delay * 1000 };
        S.tsunamiPending = pending;
        S.tsunamiAutoT = 100 + Math.random() * 60;
        if (S.started && !S.over && S.scene === 'city') {
            if (!chPhoneOpen) { chPhoneUserTouched = false; cityTogglePhone(true); pending.autoPhone = true; }
        }
        if (cityBattery > 0) {
            try { playAlertTone(alertSettings.tone, alertSettings.volume); } catch (e) {}
            toast('🌊 Tsunami warning · arriving in ' + Math.ceil(delay) + 's', '#9fdcff');
        }
    }

    function cityMpReceiveCarjack(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.target) !== cityMp.id) return;
        var p = S.player;
        if (!p || !p.car) return;
        var car = p.car;
        car.vx = 0; car.vy = 0; car.speed = 0; car.driver = 'none';
        if (car.kind === 'player') car.kind = 'parked';
        p.car = null;
        var sideX = -Math.sin(car.angle), sideY = Math.cos(car.angle);
        var px = car.x + sideX * 34, py = car.y + sideY * 34;
        var fixed = pushCircle(px, py, 11);
        p.x = clamp(fixed.x, WORLD_MIN, WORLD_MAX);
        p.y = clamp(fixed.y, WORLD_MIN, WORLD_MAX);
        p.angle = car.angle;
        p.aim = car.angle;
        toast('Your car was stolen!', '#ff9aa8');
        playSfx('crash', 0.32, 1.2, 0.38);
    }

    function cityMpReceiveQuake(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.id) === cityMp.id) return;
        var mag = Number(payload.mag);
        if (!isFinite(mag)) mag = 4;
        mag = Math.max(0.5, Math.min(9.9, mag));
        var dur = Number(payload.dur);
        if (!isFinite(dur) || dur <= 0) dur = 5 + Math.random() * 5;
        var startedAt = Number(payload.startedAt);
        if (!isFinite(startedAt)) startedAt = Date.now();
        var warnDur = Number(payload.warnDur);
        if (!isFinite(warnDur) || warnDur <= 0) warnDur = 5;
        var shakeAt = startedAt + warnDur * 1000;
        var shakeEnd = shakeAt + dur * 1000;
        S.quake = { t: 0, dur: dur, mag: mag, warned: true, warnMag: mag, warnThreshold: warnDur, warnedFor: shakeAt / 1000, slot: -999, autoPhone: false, alertOn: false, manualWarnUntil: shakeAt / 1000, manualShakeUntil: shakeEnd / 1000, manualMag: mag, manualDur: dur, manualStarted: false };
        if (!cityLowPower && cityBattery > 0 && S.started && !S.over && S.scene === 'city' && !chPhoneOpen) {
            chPhoneUserTouched = false;
            cityTogglePhone(true);
            S.quake.autoPhone = true;
        }
        if (cityBattery > 0) {
            playDing();
            toast('\u7dca\u6025\u5730\u9707\u901f\u5831 \u00b7 earthquake early warning' + (mag >= 6 ? ' \u00b7 M' + mag.toFixed(1) + '!' : ''), '#ff9d5c');
        }
        quakeWarnTick(warnDur, mag, false);
    }

    function cityMpUpdate(dt) {
        if (!cityMp.active) return;
        var now = Date.now();
        if (cityMp.ready && now - cityMp.lastSend >= 100) {
            cityMp.lastSend = now;
            cityMpSend();
        }
        if (cityMp.ready && cityMp.id === cityMp.hostId && now - (cityMp.lastWorldSend || 0) >= 500) {
            cityMp.lastWorldSend = now;
            cityMpSendWorld();
        }
        Object.keys(cityMp.remotes).forEach(function (id) {
            var remote = cityMp.remotes[id];
            if (!remote || now - (remote.lastSeen || 0) > 6000) {
                delete cityMp.remotes[id];
                return;
            }
            var k = Math.min(1, dt * 9);
            remote.x += (remote.tx - remote.x) * k;
            remote.y += (remote.ty - remote.y) * k;
            remote.angle += norm(remote.tAngle - remote.angle) * k;
            // smooth the shared taxi too
            if (remote.taxi) {
                if (remote.taxiX == null) { remote.taxiX = remote.taxi.tx; remote.taxiY = remote.taxi.ty; }
                remote.taxiX += (remote.taxi.tx - remote.taxiX) * k;
                remote.taxiY += (remote.taxi.ty - remote.taxiY) * k;
                remote.taxi.x = remote.taxiX;
                remote.taxi.y = remote.taxiY;
                remote.taxi.angle = remote.taxi.angle == null ? remote.taxi.tAngle : remote.taxi.angle;
                remote.taxi.angle += norm(remote.taxi.tAngle - remote.taxi.angle) * k;
            }
            // smooth a friend walking inside the same shooting range
            if (remote.whKey) {
                if (remote.ix == null || remote.iy == null) { remote.ix = remote.tix; remote.iy = remote.tiy; remote.ia = remote.tia; }
                remote.ix += (remote.tix - remote.ix) * k;
                remote.iy += (remote.tiy - remote.iy) * k;
                remote.ia = (remote.ia || 0) + norm((remote.tia || 0) - (remote.ia || 0)) * k;
            }
        });
        // riding in someone else's car: stay in the passenger seat
        if (cityMp.rideId) {
            var host = cityMp.remotes[cityMp.rideId];
            // riding in someone else's taxi: follow the cab itself
            if (cityMp.rideTaxi) {
                var cab = host && host.taxi;
                if (!cab || host.mode !== 'city' || cab.state === 'paid') {
                    cityMpExitCar(cab && cab.state === 'paid' ? 'The ride is over' : 'The taxi is gone · you are on foot');
                } else if (S.player) {
                    var pp = S.player;
                    pp.car = null;
                    var seats2 = [[-10, 7], [-10, -7], [6, -7], [6, 7], [-16, 0], [16, 0]];
                    var seat2 = 0;
                    Object.keys(cityMp.remotes).forEach(function (id) {
                        var rr = cityMp.remotes[id];
                        if (rr && rr.rideWith === cityMp.rideId && id < cityMp.id) seat2++;
                    });
                    var so2 = seats2[seat2 % seats2.length];
                    var ha2 = cab.angle || 0;
                    pp.x = cab.x + Math.cos(ha2) * so2[0] - Math.sin(ha2) * so2[1];
                    pp.y = cab.y + Math.sin(ha2) * so2[0] + Math.cos(ha2) * so2[1];
                    pp.aim = ha2;
                    cityMp.rideDist += len(cab.x - (cityMp.lastCabX || cab.x), cab.y - (cityMp.lastCabY || cab.y));
                    cityMp.lastCabX = cab.x; cityMp.lastCabY = cab.y;
                }
                return;
            }
            if (!host || !host.car || host.mode !== 'city') {
                cityMpExitCar(host ? 'You hop out' : 'The driver is gone · you are on foot');
            } else if (S.player) {
                var p = S.player;
                p.car = null;
                var seats = [[-10, 7], [-10, -7], [6, -7]];
                var seat = 0;
                Object.keys(cityMp.remotes).forEach(function (id) {
                    var rr = cityMp.remotes[id];
                    if (rr && rr.rideWith === cityMp.rideId && id < cityMp.id) seat++;
                });
                var so = seats[seat % seats.length];
                var ha = host.angle || 0;
                p.x = host.x + Math.cos(ha) * so[0] - Math.sin(ha) * so[1];
                p.y = host.y + Math.sin(ha) * so[0] + Math.cos(ha) * so[1];
                p.aim = ha;
            }
        }
    }

    function drawRemotePlayers(under) {
        if (!cityMp.active) return;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r || r.mode !== 'city' || r.rideWith) return;
            if (!inView(r.x, r.y, 140)) return;
            // someone sitting in their own taxi is drawn as the taxi instead
            if (r.taxi && r.taxi.state === 'riding') return;
            var _under = !r.car && playerOccludedByBuilding(r.x, r.y);
            if (!!under !== _under) return;
            if (r.car) {
                if (r.style === 'heli') {
                    // remote player flying a chopper: draw it as a real helicopter, airborne
                    drawHeli({ x: r.x, y: r.y, angle: r.angle, rotor: S.time * 24, orbit: 0, alt: 1 });
                } else {
                    var dims = r.tank ? { w: 72, h: 38 } : carDims(r.style);
                    drawCar({
                        x: r.x, y: r.y, angle: r.angle, w: dims.w, h: dims.h,
                        color: r.color, style: r.style, kind: 'remote', police: r.police,
                        tank: r.tank, turret: r.angle, dead: false, removed: false,
                        doorOpen: 0, siren: S.time * 8, health: 100, speed: 0, vx: 0, vy: 0
                    });
                }
            } else {
                // a pedestrian halo so other players stand out from the crowd
                var ro = OUTFITS[clamp(Number(r.outfit) || 0, 0, OUTFITS.length - 1)] || OUTFITS[0];
                var rsk = SKINS[clamp(Number(r.skin) || 0, 0, SKINS.length - 1)] || SKINS[0];
                var rh = HAIRS[clamp(Number(r.hair) || 0, 0, HAIRS.length - 1)] || HAIRS[0];
                drawGlow(r.x, r.y, 42, ro.jacket, 0.3);
                drawPed({
                    x: r.x, y: r.y, angle: r.angle, color: ro.jacket,
                    skin: rsk, pants: ro.pants, hair: rh.color, hairStyle: rh.style,
                    bag: false, scooter: false, hat: '', role: 'local',
                    state: 'walk', anim: S.time * 8 + id.length, speed: 0, free: false
                });
            }
        });
    }

    // Friends standing inside the same building interior.
    function drawRemoteRangePlayers(key) {
        if (!cityMp.active || !key) return;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r || r.mode !== 'interior' || r.whKey !== key) return;
            if (r.ix == null || r.iy == null) return;
            var ro = OUTFITS[clamp(Number(r.outfit) || 0, 0, OUTFITS.length - 1)] || OUTFITS[0];
            var rsk = SKINS[clamp(Number(r.skin) || 0, 0, SKINS.length - 1)] || SKINS[0];
            var rh = HAIRS[clamp(Number(r.hair) || 0, 0, HAIRS.length - 1)] || HAIRS[0];
            drawGlow(r.ix, r.iy, 42, ro.jacket, 0.3);
            drawPed({
                x: r.ix, y: r.iy, angle: r.ia || 0, color: ro.jacket,
                skin: rsk, pants: ro.pants, hair: rh.color, hairStyle: rh.style,
                bag: false, scooter: false, hat: '', role: 'local',
                state: 'walk', anim: S.time * 8 + id.length, speed: 0, free: false
            });
        });
    }

    function drawRemoteUnits() {
        if (!cityMp.active) return;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r || r.mode !== 'city' || !Array.isArray(r.units)) return;
            for (var i = 0; i < r.units.length; i++) {
                var u = r.units[i];
                if (!u || !isFinite(u.x) || !isFinite(u.y)) continue;
                // skip cops we already took out
                if (r.unitDead && r.unitDead[cityMpUnitKey(u)]) continue;
                if (!inView(u.x, u.y, 90)) continue;
                if (u.t === 'heli') {
                    drawHeli({ x: u.x, y: u.y, angle: u.a || 0, rotor: S.time * 6, orbit: 0 });
                } else if (u.t === 'foot') {
                    drawFootCop({ x: u.x, y: u.y, angle: u.a || 0, anim: S.time * 13 + i });
                    // friendly-fire marker so other players know this cop can be shot
                    ctx.strokeStyle = 'rgba(125,255,176,.5)';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.arc(u.x, u.y, 13, 0, Math.PI * 2);
                    ctx.stroke();
                } else {
                    drawCar({
                        x: u.x, y: u.y, angle: u.a || 0, w: u.t === 'tank' ? 72 : 52, h: u.t === 'tank' ? 38 : 26,
                        color: u.t === 'tank' ? '#6b7280' : '#1e3a5f', style: 'sedan', kind: 'remote',
                        police: u.t === 'police', tank: u.t === 'tank', turret: u.a || 0,
                        dead: false, removed: false, doorOpen: 0, siren: S.time * 8,
                        health: 100, speed: 0, vx: 0, vy: 0
                    });
                    // friendly-fire marker so other players know this cop can be shot
                    ctx.strokeStyle = 'rgba(125,255,176,.5)';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.arc(u.x, u.y, u.t === 'tank' ? 40 : 30, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
        });
    }

    function drawRemoteTaxis() {
        if (!cityMp.active) return;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r || r.mode !== 'city' || !r.taxi) return;
            var t = r.taxi;
            if (!isFinite(t.x) || !isFinite(t.y)) return;
            if (!inView(t.x, t.y, 140)) return;
            var w = t.cls === 'van' ? 56 : 48;
            var h = t.cls === 'van' ? 28 : 24;
            var col = t.cls === 'luxury' ? '#1a1a2e' : (t.cls === 'van' ? '#e8c450' : '#e7c84f');
            drawCar({
                x: t.x, y: t.y, angle: t.angle || 0, w: w, h: h,
                color: col, style: 'taxi', kind: 'remote', police: false, tank: false,
                turret: 0, dead: false, removed: false, doorOpen: 0, siren: 0,
                health: 100, speed: 0, vx: 0, vy: 0
            });
            // roof sign
            ctx.save();
            ctx.translate(t.x, t.y);
            ctx.rotate(t.angle || 0);
            ctx.fillStyle = '#f5f9ff';
            roundPath(ctx, -7, -5, 14, 10, 3);
            ctx.fill();
            ctx.fillStyle = '#1b2330';
            ctx.font = '800 6px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('TAXI', 0, 2);
            ctx.restore();
            // free-seat badge
            var free = Math.max(0, t.seats - t.riders);
            var label = free > 0 ? ('TAXI · ' + free + ' free') : 'TAXI · FULL';
            ctx.font = '800 8px ' + FONT;
            var lw = ctx.measureText(label).width;
            var bx = t.x - lw / 2 - 6, by = t.y - 42;
            ctx.fillStyle = 'rgba(5,10,16,.8)';
            roundPath(ctx, bx, by, lw + 12, 14, 6);
            ctx.fill();
            ctx.strokeStyle = free > 0 ? 'rgba(125,255,176,.6)' : 'rgba(255,138,154,.6)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = free > 0 ? '#a8ffcb' : '#ff9aa8';
            ctx.textAlign = 'center';
            ctx.fillText(label, t.x, by + 10);
            ctx.textAlign = 'left';
        });
    }

    function drawRemoteTags() {
        if (!cityMp.active || !S.cam) return;
        ctx.textBaseline = 'alphabetic';
        var z = S.cam.zoom || 1;
        var count = 0;
        var _inRangeWh = S.scene === 'wh' && S.wh && S.wh.b;
        var _rangeKey = _inRangeWh ? (Math.round(S.wh.b.x) + ',' + Math.round(S.wh.b.y)) : '';
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r) return;
            var _tx = r.x, _ty = r.y;
            if (r.mode === 'city') {
                if (!r.car && playerOccludedByBuilding(r.x, r.y)) return;
            } else if (_inRangeWh && r.whKey === _rangeKey && r.ix != null && r.iy != null) {
                _tx = r.ix; _ty = r.iy;
            } else return;
            var _rs = worldToScreen(_tx, _ty);
            var sx = _rs.x;
            var sy = _rs.y;
            if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) return;
            count++;
            if (count > 12) return;
            ctx.font = '800 9px ' + FONT;
            var tw = ctx.measureText(r.name || 'Driver').width;
            var bx = sx - tw / 2 - 7, by = sy - (r.car ? 34 : 26);
            ctx.fillStyle = 'rgba(5,10,16,.8)';
            roundPath(ctx, bx, by, tw + 14, 16, 7);
            ctx.fill();
            ctx.strokeStyle = 'rgba(95,231,255,.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#c8f7ff';
            ctx.textAlign = 'center';
            ctx.fillText(r.name || 'Driver', sx, by + 11);
            // wanted stars above the head
            var want = Math.ceil(clamp(r.wanted || 0, 0, 6));
            if (want > 0) {
                var sr = 5.5;
                var gap = sr * 2.4;
                var startX = sx - (gap * (want - 1)) / 2;
                var starY = by - 9;
                for (var si = 0; si < want; si++) {
                    starPath(startX + si * gap, starY, sr);
                    ctx.fillStyle = '#ffd166';
                    ctx.strokeStyle = 'rgba(0,0,0,.65)';
                    ctx.lineWidth = 1.5;
                    ctx.fill();
                    ctx.stroke();
                }
            }
            // health bar under the wanted stars
            var maxHp = Math.max(1, Number(r.maxHp) || 100);
            var hp = clamp(Number(r.hp) || maxHp, 0, maxHp);
            var barW = Math.max(18, tw - 4);
            var barH = 3;
            var barX = sx - barW / 2;
            var barY = by + 18;
            ctx.fillStyle = 'rgba(0,0,0,.55)';
            roundPath(ctx, barX, barY, barW, barH, 1.5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.75)';
            ctx.lineWidth = 1;
            roundPath(ctx, barX, barY, barW, barH, 1.5);
            ctx.stroke();
            ctx.fillStyle = hp / maxHp > 0.5 ? '#7dffb0' : (hp / maxHp > 0.25 ? '#ffd166' : '#ff6f91');
            roundPath(ctx, barX, barY, barW * (hp / maxHp), barH, 1.5);
            ctx.fill();
            ctx.textAlign = 'left';
        });
    }

    /* ------------------------- shared cars (driver + passenger) ------------------------- */

    function cityMpRideCount(driverId) {
        var n = 0;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (r && r.rideWith === driverId) n++;
        });
        return n;
    }

    // the closest car another player is driving, if it still has a free seat
    function cityMpNearestCar() {
        if (!cityMp.active || !S.player || S.scene !== 'city') return null;
        var p = S.player, best = null, bd = 96;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r || !r.car || r.mode !== 'city' || r.rideWith) return;
            // taxis get their own boarding flow
            if (r.taxi && r.taxi.state === 'riding') return;
            var d = len(r.x - p.x, r.y - p.y);
            if (d < bd) { bd = d; best = { id: id, remote: r, d: d }; }
        });
        return best;
    }

    // The closest other player's taxi with a free seat.
    function cityMpNearestTaxi() {
        if (!cityMp.active || !S.player || S.scene !== 'city') return null;
        var p = S.player, best = null, bd = 110;
        Object.keys(cityMp.remotes).forEach(function (id) {
            var r = cityMp.remotes[id];
            if (!r || r.mode !== 'city' || !r.taxi) return;
            var t = r.taxi;
            // only group taxis (booked for more than one person) can be shared
            if ((t.people || 1) < 2) return;
            // and only if a seat is actually free
            if (t.seats - t.riders < 1) return;
            if (t.state !== 'coming' && t.state !== 'waiting' && t.state !== 'riding') return;
            var d = len(t.x - p.x, t.y - p.y);
            if (d < bd) { bd = d; best = { id: id, remote: r, taxi: t, d: d }; }
        });
        return best;
    }

    // Hop into another player's taxi and ride along with them.
    function cityMpBoardTaxi(entry) {
        if (!entry || !cityMp.active || !S.player) return false;
        if (cityMp.rideId || S.player.car) return false;
        var t = entry.taxi;
        var free = t.seats - t.riders;
        if (free < 1) { toast('That taxi is full', '#ffd166'); return false; }
        cityMp.rideId = entry.id;
        cityMp.rideTaxi = true;
        cityMp.rideHost = entry.id;
        cityMp.rideDist = 0;
        S.player.x = t.x;
        S.player.y = t.y;
        S.player.aim = t.angle || 0;
        playSfx('door', 0.5, 1.02, 0.6);
        toast('Riding with ' + (entry.remote.name || 'another driver') + ' · taxi', '#ffd166');
        cityMpSend();
        return true;
    }

    /* The first player in a car drives it; anyone else who gets in rides along. */
    function cityMpBoard(entry) {
        if (!entry || !cityMp.active || !S.player) return false;
        if (cityMp.rideId || S.player.car) return false;
        if (cityMpRideCount(entry.id) >= 3) {
            toast('That car is full', '#ffd166');
            return false;
        }
        cityMp.rideId = entry.id;
        S.player.x = entry.remote.x;
        S.player.y = entry.remote.y;
        S.player.aim = entry.remote.angle || 0;
        playSfx('door', 0.5, 1.02, 0.6);
        toast('Riding with ' + (entry.remote.name || 'another driver'), '#9feaff');
        cityMpSend();
        return true;
    }

    // Steal another player's police car / tank / helicopter: take over as driver.
    function cityMpStealCar(entry) {
        if (!entry || !cityMp.active || !S.player) return false;
        if (cityMp.rideId || S.player.car) return false;
        var r = entry.remote;
        if (!r || !r.car) return false;
        var style = String(r.style || 'sedan');
        var heli = (style === 'heli') || !!r.heli;
        var tank = !!r.tank;
        var police = !!r.police;
        var color = String(r.color || '#e8eef6');
        if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#e8eef6';
        if (cityMp.channel && cityMp.channel.send) {
            try {
                cityMp.channel.send({ type: 'broadcast', event: 'city-carjack', payload: { from: cityMp.id, target: entry.id, x: r.x, y: r.y, angle: r.angle, style: style, color: color, police: police, tank: tank, heli: heli } });
            } catch (e) {}
        }
        var car;
        if (heli) {
            car = addHeli(r.x, r.y, r.angle || 0, 'parked');
        } else {
            car = addCar(r.x, r.y, r.angle || 0, color, 'parked');
            car.style = (tank ? 'tank' : style);
            var dims = carDims(car.style);
            car.w = dims.w; car.h = dims.h;
            car.color = color;
            car.police = police;
            car.tank = tank;
        }
        car.kind = 'player';
        car.driver = 'player';
        car.speed = 0;
        car.vx = 0; car.vy = 0;
        if (police && !tank && !heli) { car.police = false; crime(1.0, 'stealing a police car'); }
        if (tank) { car.police = false; car.tank = true; crime(1.3, 'stealing a tank'); }
        if (heli) { car.police = false; car.heli = true; crime(1.0, 'stealing a helicopter'); }
        if (tank) { car.maxFwd = 380; car.accel = 300; car.reverseAccel = 240; car.turnRate = 2.05; car.brakeDecel = 900; }
        S.player.car = car;
        S.player.x = car.x;
        S.player.y = car.y;
        S.player.aim = car.angle;
        playSfx('door', 0.68, 0.9, 0.7);
        toast(police ? 'Police car stolen' : (tank ? 'Tank stolen' : (heli ? 'Chopper stolen' : 'Car stolen')), '#ffd166');
        cityMpSend();
        return true;
    }

    function cityMpExitCar(msg) {
        if (!cityMp.rideId) return;
        var host = cityMp.remotes[cityMp.rideId];
        var p = S.player;
        var wasTaxi = cityMp.rideTaxi;
        var cab = host && host.taxi;
        var dist = cityMp.rideDist || 0;
        cityMp.rideId = '';
        cityMp.rideTaxi = false;
        cityMp.rideHost = '';
        cityMp.rideDist = 0;
        cityMp.lastCabX = 0; cityMp.lastCabY = 0;
        if (p) {
            var a = 0, bx = p.x, by = p.y;
            if (wasTaxi && cab) {
                // step out beside the cab itself
                a = cab.angle || 0;
                bx = cab.x; by = cab.y;
            } else if (host) {
                a = host.angle || 0;
                bx = host.x; by = host.y;
            }
            p.x = bx - Math.sin(a) * 34;
            p.y = by + Math.cos(a) * 34;
            var fixed = pushCircle(p.x, p.y, 11);
            p.x = clamp(fixed.x, WORLD_MIN, WORLD_MAX);
            p.y = clamp(fixed.y, WORLD_MIN, WORLD_MAX);
            // shared rides charge your own share of the fare
            if (wasTaxi && dist > 40) {
                var share = taxiFareFor(dist);
                if (cab && cab.cls === 'luxury') share += 8;
                else if (cab && cab.cls === 'van') share += 4;
                share = Math.round(Math.min(share, Math.max(0, p.cash)) * 100) / 100;
                if (share > 0) {
                    p.cash = Math.round((p.cash - share) * 100) / 100;
                    toast('Shared ride · \u00a5' + share.toFixed(2) + ' · ' + formatMeters(dist), '#ffd166');
                } else {
                    toast(msg || 'You hop out of the taxi', '#9feaff');
                }
            } else {
                toast(msg || (wasTaxi ? 'You hop out of the taxi' : 'On foot'), '#9feaff');
            }
        } else {
            toast(msg || (wasTaxi ? 'You hop out of the taxi' : 'On foot'), '#9feaff');
        }
        playSfx('door', 0.5, 0.98, 0.6);
        cityMpSend();
    }

    function cityStartMultiplayer() {
        cityMpJoin();
        try { if (window.trackSeasonChallenge) window.trackSeasonChallenge('multiplayer_join', 1); } catch (e) {}
        cityStart();
    }

    /* ------------------------- input ------------------------- */

    function isGame() {
        return typeof currentGameId !== 'undefined' && currentGameId === 18;
    }

    function keyDown(e) {
        if (!isGame() || !S.started || S.over) return;
        // typing in the phone's place search must not drive or shoot
        var tgt = e.target;
        if (tgt && tgt.tagName && /^(input|textarea|select)$/i.test(tgt.tagName)) return;
        initAudio();
        var k = String(e.key || '').toLowerCase();
        if (S.npcChat) {
            if (k === 'escape') { S.npcChat = null; e.preventDefault(); return; }
            if (k === 'enter') {
                var _c = S.npcChat;
                var _t = (_c.text || '').trim();
                if (!_t) { S.npcChat = null; e.preventDefault(); return; }
                if (_c.busy) { e.preventDefault(); return; }
                _c.busy = true; _c.text = '';
                var _ped = _c.ped;
                var _d = (_c.ped && S.player) ? len(_c.ped.x - S.player.x, _c.ped.y - S.player.y) : (_c.distance || 0);
                _c.distance = _d;
                generateNpdialogue(_ped, { situation: 'chat', activity: _c.activity, message: _t, distance: _d }).then(function (line) {
                    _c.busy = false;
                    speak(_ped.name || 'Local', line);
                    if (Math.random() < 0.5) { S.npcChat = null; }
                });
                e.preventDefault();
                return;
            }
            if (k === 'backspace') { S.npcChat.text = (S.npcChat.text || '').slice(0, -1); e.preventDefault(); return; }
            if (k.length === 1) {
                if ((S.npcChat.text || '').length < 120) S.npcChat.text = (S.npcChat.text || '') + k;
                e.preventDefault();
                return;
            }
            e.preventDefault();
            return;
        }
        if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(k) >= 0) e.preventDefault();
        keys[k] = true;
        if (e.repeat) return;
        // cheat: type "helicopter" then Enter anywhere on the map to spawn in a chopper
        if (k === 'enter') {
            if (cheatBuf.slice(-10) === 'helicopter') { cheatBuf = ''; spawnCheatHeli(); }
            if (cheatBuf.slice(-7) === 'tornado' && isTotallyMasonCity()) { cheatBuf = ''; triggerTornado(undefined, undefined, true); }
            if (cheatBuf.slice(-6) === 'health' && isTotallyMasonCity()) { cheatBuf = ''; S.godHealth = true; if (S.player) { S.player.maxHp = S.player.maxHp || 100; S.player.hp = S.player.maxHp; } toast('Infinite health enabled', '#7dffb0'); }
            if (cheatBuf.slice(-10) === 'earthquake' && isTotallyMasonCity()) { cheatBuf = ''; triggerQuakeCheat(true); }
            if (cheatBuf.slice(-7) === 'tsunami' && isTotallyMasonCity()) { cheatBuf = ''; spawnTsunami(); }
            if (isTotallyMasonCity()) {
                var _cheatNum = parseInt(cheatBuf, 10);
                if (!isNaN(_cheatNum) && _cheatNum >= 0 && _cheatNum <= 50 && String(_cheatNum) === cheatBuf) { cheatBuf = ''; S.temp = _cheatNum; toast('Temp set to ' + _cheatNum + '\u00b0C', '#9feaff'); }
            }
            if (cheatBuf.slice(-2) === 'tp' && isTotallyMasonCity()) { cheatBuf = ''; S.teleportMode = true; S.mapOpen = true; S.mapHits = []; toast('Click map to teleport', '#9feaff'); }
            if (cheatBuf.slice(-2) === 'cs' && isTotallyMasonCity()) { cheatBuf = ''; cityClearAllStars(); }
            if (cheatBuf === 'n' && isTotallyMasonCity()) { cheatBuf = ''; cityAvoidDebug = !cityAvoidDebug; toast(cityAvoidDebug ? 'Avoid vision ON' : 'Avoid vision OFF', '#9feaff'); }
            if (cheatBuf.slice(-4) === 'call' && isTotallyMasonCity()) { cheatBuf = ''; triggerIncomingCall('Unknown Caller', true); }
            return;
        }
        if (k.length === 1 && ((k >= 'a' && k <= 'z') || (k >= '0' && k <= '9'))) cheatBuf = (cheatBuf + k).slice(-16);
        if (k === 'm') { S.mapOpen = !S.mapOpen; S.mapHits = []; return; }
        if (k === 'escape' && S.mapOpen) { S.mapOpen = false; S.teleportMode = false; return; }
        if (k === 'n') {
            if (S.waypoint) { S.waypoint = null; S.nav.key = ''; toast('Route cleared'); }
            return;
        }
        if (k === 'j') {
            S.adas = !S.adas;
            toast(S.adas ? 'ADAS on' : 'ADAS off', '#9feaff');
            return;
        }
        if ((k === 'w' || k === 's') && S.adas) {
            S.adas = false;
            toast('ADAS off', '#9feaff');
        }
        if (k === 'p') {
            if (!S.player || !S.player.phoneModel) {
                toast('Buy a phone at the start screen', '#ff9aa8');
                return;
            }
            cityTogglePhone(); return;
        }
        if (S.mapOpen) return;
        if (k === 'e') {
            interact();
        }
        else if (k === 'r') startReload();
        else if (k === 'f' || k === ' ') {
            if (k === ' ' && S.player.car) return;   // handbrake while driving
            firePlayer();                          // shoot / drive-by
        }
    }

    function keyUp(e) {
        if (!isGame()) return;
        var k = String(e.key || '').toLowerCase();
        keys[k] = false;
    }

    var padHeld = {};
    function pollGamepad() {
        if (!navigator.getGamepads) return;
        var gp = null;
        try {
            var pads = navigator.getGamepads();
            for (var i = 0; i < pads.length; i++) { if (pads[i] && pads[i].connected) { gp = pads[i]; break; } }
        } catch (e) { return; }
        var want = {};
        if (gp && S.started && !S.over) {
            var tgt = document.activeElement;
            var typing = tgt && tgt.tagName && /^(input|textarea|select)$/i.test(tgt.tagName);
            if (!typing) {
                var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
                var dz = 0.25;
                if (ax < -dz) want.a = true;
                if (ax > dz) want.d = true;
                if (ay < -dz) want.w = true;
                if (ay > dz) want.s = true;
                if (ay < -dz) want.arrowup = true;
                if (ay > dz) want.arrowdown = true;
                if (ax < -dz) want.arrowleft = true;
                if (ax > dz) want.arrowright = true;
                var b = gp.buttons || [];
                if (b[12] && b[12].pressed) { want.w = true; want.arrowup = true; }
                if (b[13] && b[13].pressed) { want.s = true; want.arrowdown = true; }
                if (b[14] && b[14].pressed) { want.a = true; want.arrowleft = true; }
                if (b[15] && b[15].pressed) { want.d = true; want.arrowright = true; }
                if (b[7] && b[7].value > 0.1) want.w = true;
                if (b[6] && b[6].value > 0.1) want.s = true;
                if (b[4] && b[4].pressed) want[' '] = true;
                var edge = function (idx) { return b[idx] && b[idx].pressed && !padHeld['b' + idx]; };
                if (edge(0)) interact();
                if (edge(1)) startReload();
                if (edge(2)) firePlayer();
                if (edge(3)) cityTogglePhone();
                if (edge(8)) cityTogglePhone();
                if (edge(9)) { S.mapOpen = !S.mapOpen; S.mapHits = []; }
            }
        }
        if (gp && gp.buttons) for (var bi = 0; bi < gp.buttons.length; bi++) padHeld['b' + bi] = !!(gp.buttons[bi] && gp.buttons[bi].pressed);
        var all = ['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
        for (var k = 0; k < all.length; k++) {
            var key = all[k];
            if (want[key]) { keys[key] = true; padHeld[key] = true; }
            else if (padHeld[key]) { keys[key] = false; padHeld[key] = false; }
        }
    }

    function canvasPoint(e) {
        var rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function pointerMove(e) {
        if (!isGame()) return;
        var pt = canvasPoint(e);
        pointer.x = pt.x; pointer.y = pt.y;
        pointer.active = true;
        var _p = screenToWorld(pt.x, pt.y);
        pointer.wx = _p.x;
        pointer.wy = _p.y;
    }

    function pointerDown(e) {
        if (!isGame() || !S.started || S.over) return;
        initAudio();
        pointerMove(e);
        if (S.mapOpen) { handleMapClick(pointer.x, pointer.y); return; }
        var mr = minimapRect();
        if (pointer.x >= mr.x && pointer.x <= mr.x + mr.size && pointer.y >= mr.y && pointer.y <= mr.y + mr.size) {
            S.mapOpen = true;
            S.mapHits = [];
            return;
        }
        if (e.pointerType === 'touch') return;
        if (e.button === 0) firePlayer();
    }

    function bindInput() {
        document.addEventListener('keydown', keyDown);
        document.addEventListener('keyup', keyUp);
        if (canvas) {
            canvas.addEventListener('pointermove', pointerMove);
            canvas.addEventListener('pointerdown', pointerDown);
        }
        var joyEl = document.getElementById('chJoy');
        if (joyEl) {
            joyEl.addEventListener('pointerdown', joyDown);
            document.addEventListener('pointermove', joyMove);
            document.addEventListener('pointerup', joyUp);
            document.addEventListener('pointercancel', joyUp);
            drawJoyCanvas();
        }
    }

    function unbindInput() {
        document.removeEventListener('keydown', keyDown);
        document.removeEventListener('keyup', keyUp);
        if (canvas) {
            canvas.removeEventListener('pointermove', pointerMove);
            canvas.removeEventListener('pointerdown', pointerDown);
        }
        var joyEl = document.getElementById('chJoy');
        if (joyEl) {
            joyEl.removeEventListener('pointerdown', joyDown);
            document.removeEventListener('pointermove', joyMove);
            document.removeEventListener('pointerup', joyUp);
            document.removeEventListener('pointercancel', joyUp);
        }
        joy.active = false;
        joy.id = -1;
        joy.dx = 0;
        joy.dy = 0;
        applyJoyKeys();
    }

    function cityTouch(action, on) {
        if (!S.started || S.over) return;
        initAudio();
        if (action === 'fire') { keys.fire = !!on; if (on) firePlayer(); return; }
        if (action === 'enter') { if (on) interact(); return; }
        if (action === 'brake') { keys[' '] = !!on; return; }
        var map = { up: 'w', down: 's', left: 'a', right: 'd' };
        keys[map[action] || action] = !!on;
    }

    // Joystick pointer handling
    function joyDown(e) {
        if (!S.started || S.over) return;
        var joyEl = document.getElementById('chJoy');
        if (!joyEl) return;
        var rect = joyEl.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        joy.cx = cx;
        joy.cy = cy;
        joy.r = rect.width / 2;
        joy.active = true;
        joy.id = e.pointerId;
        var dx = e.clientX - cx;
        var dy = e.clientY - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > joy.r) {
            dx = dx / dist * joy.r;
            dy = dy / dist * joy.r;
        }
        joy.dx = dx / joy.r;
        joy.dy = dy / joy.r;
        updateJoyKnob();
        applyJoyKeys();
        e.preventDefault();
    }

    function joyMove(e) {
        if (!joy.active || e.pointerId !== joy.id) return;
        var dx = e.clientX - joy.cx;
        var dy = e.clientY - joy.cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > joy.r) {
            dx = dx / dist * joy.r;
            dy = dy / dist * joy.r;
        }
        joy.dx = dx / joy.r;
        joy.dy = dy / joy.r;
        updateJoyKnob();
        applyJoyKeys();
        e.preventDefault();
    }

    function joyUp(e) {
        if (!joy.active || e.pointerId !== joy.id) return;
        joy.active = false;
        joy.id = -1;
        joy.dx = 0;
        joy.dy = 0;
        updateJoyKnob();
        applyJoyKeys();
        e.preventDefault();
    }

    function updateJoyKnob() {
        var knob = document.getElementById('chJoyKnob');
        if (knob) {
            knob.style.transform = 'translate(' + (joy.dx * joy.r * 0.8) + 'px, ' + (joy.dy * joy.r * 0.8) + 'px)';
        }
    }

    function applyJoyKeys() {
        // Deadzone
        var dz = 0.1;
        var inCar = S.player && S.player.car;
        if (inCar) {
            // Car controls: up=throttle, down=brake/reverse, left/right=steer
            keys.w = joy.active && joy.dy < -dz;
            keys.s = joy.active && joy.dy > dz;
            keys.a = joy.active && joy.dx < -dz;
            keys.d = joy.active && joy.dx > dz;
        } else {
            // On foot: world-space movement (could add relative-to-camera later)
            keys.w = joy.active && joy.dy < -dz;
            keys.s = joy.active && joy.dy > dz;
            keys.a = joy.active && joy.dx < -dz;
            keys.d = joy.active && joy.dx > dz;
        }
    }

    function drawJoyCanvas() {
        var canvas = document.getElementById('chJoyCanvas');
        if (!canvas) return;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = canvas.width, h = canvas.height;
        var dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);
        var cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 2;
        // Base ring
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(12,20,29,0.6)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(160,200,235,0.3)';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Directional quadrants (subtle)
        ctx.fillStyle = 'rgba(95,231,255,0.08)';
        for (var i = 0; i < 4; i++) {
            var a = i * Math.PI / 2 - Math.PI / 4;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, r, a, a + Math.PI / 2);
            ctx.closePath();
            ctx.fill();
        }
        // Cardinal direction marks
        ctx.strokeStyle = 'rgba(95,231,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r + 8);
        ctx.lineTo(cx, cy - r + 20);
        ctx.moveTo(cx, cy + r - 8);
        ctx.lineTo(cx, cy + r - 20);
        ctx.moveTo(cx - r + 8, cy);
        ctx.lineTo(cx - r + 20, cy);
        ctx.moveTo(cx + r - 8, cy);
        ctx.lineTo(cx + r - 20, cy);
        ctx.stroke();
        // Center dot
        ctx.fillStyle = 'rgba(95,231,255,0.5)';
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
    }

    /* ------------------------- phone panel ------------------------- */

    var chPhoneOpen = false, chPhoneT = 0, phonePoweredOff = false, phoneLocked = false;
    var chPhoneDrag = null, chPhoneOff = { x: 0, y: 0 };
    var chPhoneUserTouched = false;   // set when the player opens the phone themselves
         var chPhoneApp = 'home';
    var chPhoneClosing = false;
    var chPhoneLastOpenIconRect = null;
     var phoneDial = '';
    var chStocks = [
        { sym: 'VES', name: 'Vespera Tech', price: 120, shares: 0 },
        { sym: 'NRT', name: 'Narita Air', price: 85, shares: 0 },
        { sym: 'KBD', name: 'Kabuki Bank', price: 200, shares: 0 },
        { sym: 'ZOO', name: 'Zoo Ent.', price: 45, shares: 0 }
    ];
    var chStocksT = 0;

    function cityPhoneSetApp(app) {
        // capture the icon rect before the home screen is hidden
        var _openIconRect = null;
        if (app !== 'home') {
            var _openIcon = document.querySelector('#chPhoneHome .ch-home-app[data-app="' + app + '"]');
            if (_openIcon) _openIconRect = _openIcon.getBoundingClientRect();
        }
        // closing an app: animate it back to its icon, then set home
        if (app === 'home' && chPhoneApp !== 'home' && !chPhoneClosing) {
            var _closeIdMap = { taxi:'chPhoneTaxi', jobs:'chPhoneJobs', garage:'chPhoneGarage', settings:'chPhoneSettings', battery:'chPhoneBatteryView', alerts:'chPhoneAlerts', display:'chPhoneDisplay', venmo:'chPhoneVenmo', venmosettings:'chPhoneVenmoSettings', phonesettings:'chPhonePhoneSettings', wallpaper:'chPhoneWallpaper', sugoimed:'chPhoneSugoiMed', stocks:'chPhoneStocks', weather:'chPhoneWeather', lessfun:'chPhoneLessFun', phone:'chPhonePhone' };
            var _homeEl = document.getElementById('chPhoneHome');
            if (_homeEl) _homeEl.classList.add('is-on');
            var _closeEl = document.getElementById(_closeIdMap[chPhoneApp] || '');
            var _closeRect = chPhoneLastOpenIconRect;
            if (_closeEl && _closeRect && _closeEl.animate) {
                chPhoneClosing = true;
                var _cer = _closeEl.getBoundingClientRect();
                var _cox = _closeRect.left + _closeRect.width / 2 - _cer.left;
                var _coy = _closeRect.top + _closeRect.height / 2 - _cer.top;
                _closeEl.style.transformOrigin = _cox + 'px ' + _coy + 'px';
                var _closeAnim = _closeEl.animate([
                    { opacity: 1, transform: 'scale(1)', borderRadius: '0px' },
                    { opacity: 0, transform: 'scale(0.05)', borderRadius: '16px' }
                ], { duration: 336, easing: 'cubic-bezier(.22, 1, .36, 1)' });
                var _homeClose = document.getElementById('chPhoneHome');
                if (_homeClose && _homeClose.animate) {
                    var _ha = _homeClose.animate([{ transform: 'scale(0.88)' }, { transform: 'scale(1)' }], { duration: 700, easing: 'cubic-bezier(.22, 1, .36, 1)' });
                    _ha.onfinish = function() { _homeClose.style.transform = ''; };
                }
                _closeAnim.onfinish = function() {
                    _closeEl.style.opacity = '0';
                    cityPhoneSetApp('home');
                    _closeEl.style.transform = '';
                    _closeEl.style.opacity = '';
                    _closeEl.style.transformOrigin = '';
                    _closeEl.style.borderRadius = '';
                };
                return;
            }
        }
        chPhoneApp = (app === 'taxi' || app === 'jobs' || app === 'garage' || app === 'settings' || app === 'battery' || app === 'alerts' || app === 'display' || app === 'venmo' || app === 'venmosettings' || app === 'sugoimed' || app === 'stocks' || app === 'weather' || app === 'lessfun' || app === 'phone' || app === 'phonesettings' || app === 'wallpaper') ? app : 'home';
        var home = document.getElementById('chPhoneHome');
        var taxi = document.getElementById('chPhoneTaxi');
        var jobs = document.getElementById('chPhoneJobs');
        var garage = document.getElementById('chPhoneGarage');
        var settings = document.getElementById('chPhoneSettings');
        var battery = document.getElementById('chPhoneBatteryView');
        var alerts = document.getElementById('chPhoneAlerts');
        var display = document.getElementById('chPhoneDisplay');
        if (home) home.classList.toggle('is-on', chPhoneApp === 'home');
        if (taxi) taxi.classList.toggle('is-app-open', chPhoneApp === 'taxi');
        if (jobs) jobs.classList.toggle('is-app-open', chPhoneApp === 'jobs');
        if (garage) garage.classList.toggle('is-app-open', chPhoneApp === 'garage');
        if (settings) settings.classList.toggle('is-app-open', chPhoneApp === 'settings');
        if (battery) battery.classList.toggle('is-app-open', chPhoneApp === 'battery');
        if (alerts) alerts.classList.toggle('is-app-open', chPhoneApp === 'alerts');
        if (display) display.classList.toggle('is-app-open', chPhoneApp === 'display');
        var venmo = document.getElementById('chPhoneVenmo');
        if (venmo) venmo.classList.toggle('is-app-open', chPhoneApp === 'venmo');
        var venmosettings = document.getElementById('chPhoneVenmoSettings');
        if (venmosettings) venmosettings.classList.toggle('is-app-open', chPhoneApp === 'venmosettings');
        var phonesettings = document.getElementById('chPhonePhoneSettings');
        if (phonesettings) phonesettings.classList.toggle('is-app-open', chPhoneApp === 'phonesettings');
        var wallpaper = document.getElementById('chPhoneWallpaper');
        if (wallpaper) wallpaper.classList.toggle('is-app-open', chPhoneApp === 'wallpaper');
        var sugoimed = document.getElementById('chPhoneSugoiMed');
        if (sugoimed) sugoimed.classList.toggle('is-app-open', chPhoneApp === 'sugoimed');
        var stocks = document.getElementById('chPhoneStocks');
        if (stocks) stocks.classList.toggle('is-app-open', chPhoneApp === 'stocks');
        var weather = document.getElementById('chPhoneWeather');
        if (weather) weather.classList.toggle('is-app-open', chPhoneApp === 'weather');
        var lessfun = document.getElementById('chPhoneLessFun');
        if (lessfun) lessfun.classList.toggle('is-app-open', chPhoneApp === 'lessfun');
        if (chPhoneApp === 'lessfun') {
            var lfFrame = document.getElementById('chLessFunFrame');
            if (lfFrame && (!lfFrame.getAttribute('src') || lfFrame.getAttribute('src') === 'about:blank')) lfFrame.src = 'index.html';
            cityLessFunFit();
            setTimeout(cityLessFunFit, 60);
        }
        var phone = document.getElementById('chPhonePhone');
        if (phone) phone.classList.toggle('is-app-open', chPhoneApp === 'phone');
        if (chPhoneApp === 'phone') {
            phoneDial = '';
            cityPhoneUpdateDial();
        }
        if (chPhoneApp === 'battery') updatePhoneBatteryUi();
        if (chPhoneApp === 'alerts') updatePhoneAlertsUi();
        if (chPhoneApp === 'display') updatePhoneDisplayUi();
        if (chPhoneApp === 'venmo') updatePhoneVenmoUi();
        if (chPhoneApp === 'venmosettings') updatePhoneVenmoSettingsUi();
        if (chPhoneApp === 'phonesettings') updatePhonePhoneSettingsUi();
        if (chPhoneApp === 'wallpaper') { cityPhoneApplyWallpaper(); updatePhonePhoneSettingsUi(); }
        if (chPhoneApp === 'phone') updateWhatsAppUi();
        if (chPhoneApp === 'sugoimed') updatePhoneSugoiMedUi();
        if (chPhoneApp === 'stocks') updatePhoneStocksUi();
        if (chPhoneApp === 'weather') updatePhoneWeatherUi();
        if (chPhoneApp === 'home') {
            var s = document.getElementById('chPhoneSearch');
            if (s) { s.classList.remove('is-on'); s.setAttribute('aria-hidden', 'true'); }
            var c = document.getElementById('chTaxiConfirm');
            if (c) { c.classList.remove('is-on'); c.setAttribute('aria-hidden', 'true'); }
            taxiDraft = null;
        }
        var targetEl =
            chPhoneApp === 'taxi' ? taxi :
            chPhoneApp === 'jobs' ? jobs :
            chPhoneApp === 'garage' ? garage :
            chPhoneApp === 'settings' ? settings :
            chPhoneApp === 'battery' ? battery :
            chPhoneApp === 'alerts' ? alerts :
            chPhoneApp === 'display' ? display :
            chPhoneApp === 'venmo' ? venmo :
            chPhoneApp === 'venmosettings' ? venmosettings :
            chPhoneApp === 'phonesettings' ? phonesettings :
            chPhoneApp === 'wallpaper' ? wallpaper :
            chPhoneApp === 'sugoimed' ? sugoimed :
            chPhoneApp === 'stocks' ? stocks :
            chPhoneApp === 'weather' ? weather :
            chPhoneApp === 'lessfun' ? lessfun :
            chPhoneApp === 'phone' ? phone :
            null;
        if (targetEl) {
            if (_openIconRect && targetEl.animate) {
                var ir = _openIconRect, er = targetEl.getBoundingClientRect();
                var ox = ir.left + ir.width / 2 - er.left;
                var oy = ir.top + ir.height / 2 - er.top;
                var maxR = Math.ceil(Math.max(
                    Math.hypot(ox, oy), Math.hypot(er.width - ox, oy),
                    Math.hypot(ox, er.height - oy), Math.hypot(er.width - ox, er.height - oy)
                )) + 4;
                if (targetEl._openAnim) { try { targetEl._openAnim.cancel(); } catch (e) {} }
                targetEl.style.transformOrigin = ox + 'px ' + oy + 'px';
                chPhoneLastOpenIconRect = _openIconRect;
                targetEl._openAnim = targetEl.animate([
                    { opacity: 0, transform: 'scale(0.05)', borderRadius: '16px' },
                    { opacity: 1, transform: 'scale(1)', borderRadius: '0px' }
                ], { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' });
                var _homeOpen = document.getElementById('chPhoneHome');
                if (_homeOpen) _homeOpen.classList.add('is-on');
                if (_homeOpen && _homeOpen.animate) {
                    var _hoa = _homeOpen.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.88)' }], { duration: 700, easing: 'cubic-bezier(.22, 1, .36, 1)' });
                    _hoa.onfinish = function() {
                        if (chPhoneApp !== 'home' && !phoneLocked) _homeOpen.classList.remove('is-on');
                        _homeOpen.style.transform = '';
                    };
                }
            }
        }
        updatePhoneTaxiUi();
        updatePhoneJobsUi();
        updatePhoneGarageUi();
        updatePhoneSettingsUi();
        chPhoneClosing = false;
        drawPhoneMap();
    }

    function cityLessFunFit() {
        var wrap = document.getElementById('chLessFunWrap');
        var frame = document.getElementById('chLessFunFrame');
        if (!wrap || !frame) return;
        var w = wrap.clientWidth, h = wrap.clientHeight;
        if (!w || !h) return;
        var scale = w / 390;
        frame.style.transform = 'scale(' + scale + ')';
        frame.style.height = Math.ceil(h / scale) + 'px';
    }



    function cityPhoneUpdateDial() {
        var el = document.getElementById('chPhoneDialDisplay');
        if (el) el.textContent = phoneDial || '';
    }
    function cityPhoneDial(digit) {
        phoneDial += String(digit || '');
        cityPhoneUpdateDial();
    }
    function cityPhoneBackspace() {
        phoneDial = phoneDial.slice(0, -1);
        cityPhoneUpdateDial();
    }
    function cityPhoneCall() {
        if (phoneDial === '911') {
            cityPhoneSetApp('home');
            try { citySugoiCallAmbulance(); } catch (e) {}
        } else if (/^\d{4}$/.test(phoneDial) && cityMp.active) {
            var target = null, targetId = '';
            Object.keys(cityMp.remotes).forEach(function (id) {
                var r = cityMp.remotes[id];
                if (r && r.phone === phoneDial) { target = r; targetId = id; }
            });
            if (targetId) {
                cityMp.pendingCallTo = targetId;
                try {
                    cityMp.channel.send({
                        type: 'broadcast', event: 'city-call',
                        payload: { fromId: cityMp.id, fromName: cityMp.name, fromPhone: playerPhoneNumber, toId: targetId, toPhone: phoneDial }
                    });
                } catch (e) {}
                toast('Calling ' + phoneDial + '...', '#7dffb0');
            } else {
                toast('Number not in service', '#ff9aa8');
            }
        } else {
            toast('Number not in service', '#ff9aa8');
        }
        phoneDial = '';
        cityPhoneUpdateDial();
    }

    function updatePhoneJobsUi() {
        var list = document.getElementById('chJobsList');
        if (!list) return;
        var cards = [];
        var active = 0;
        var m = S.mission;
        if (m) {
            if (m.stage === 'idle') {
                cards.push('<div class="ch-job-card"><div class="ch-job-name">Find the yellow phone</div><div class="ch-job-sub">A job giver is waiting at the yellow phone \u00b7 ' + formatMeters(len(S.phone.x - playerX(), S.phone.y - playerY())) + ' away</div><div class="ch-job-row"><span class="ch-job-pay">\u00a5' + y(320).toLocaleString() + '+</span><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityPhoneJobRoute(\'mission\')">ROUTE</button></div></div>');
            } else {
                active++;
                cards.push('<div class="ch-job-card"><div class="ch-job-name">' + m.title + '</div><div class="ch-job-sub">' + formatMeters(len(m.x - playerX(), m.y - playerY())) + ' away \u00b7 ' + Math.max(0, Math.ceil(m.timer)) + 's left</div><div class="ch-job-row"><span class="ch-job-pay">\u00a5' + Math.round(m.reward).toLocaleString() + '</span><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityPhoneJobRoute(\'mission\')">ROUTE</button></div></div>');
            }
        }
        var h = S.heist;
        if (h) {
            active++;
            var tp = heistTargetPoint();
            var sub = h.stage === 'escape' ? ('Drop the loot at ' + h.dropName) : (h.stage === 'scout' ? ('Case the target at ' + h.name) : ('Inside the job \u00b7 ' + h.name));
            if (tp) sub += ' \u00b7 ' + formatMeters(len(tp.x - playerX(), tp.y - playerY())) + ' away';
            cards.push('<div class="ch-job-card is-heist"><div class="ch-job-name">' + (h.stage === 'escape' ? 'Bank job \u00b7 escape' : 'Bank job \u00b7 ' + h.name) + '</div><div class="ch-job-sub">' + sub + '</div><div class="ch-job-row"><span class="ch-job-pay">\u00a5' + Math.round(h.payout).toLocaleString() + '</span>' + (tp ? '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityPhoneJobRoute(\'heist\')">ROUTE</button>' : '') + '</div></div>');
        }
        var wj = S.whJob;
        if (wj && !wj.done) {
            active++;
            cards.push('<div class="ch-job-card"><div class="ch-job-name">Steal a ' + wj.colorName + ' car</div><div class="ch-job-sub">' + wj.giver + ' \u00b7 park it outside the warehouse' + (wj.timed ? ' \u00b7 ' + Math.max(0, Math.ceil(wj.timer)) + 's left' : '') + '</div><div class="ch-job-row"><span class="ch-job-pay">\u00a5' + Math.round(wj.reward).toLocaleString() + '</span></div></div>');
        }
        if (!cards.length) cards.push('<div class="ch-job-empty">No active jobs. Take one below.</div>');
        cards.push('<div class="ch-jobs-section">OPEN JOBS</div>');
        for (var k = 0; k < JOB_TYPE_KEYS.length; k++) {
            var key = JOB_TYPE_KEYS[k], jd = JOB_DEFS[key];
            cards.push('<div class="ch-job-card ch-job-offer"><div class="ch-job-name">' + jd.name + '</div><div class="ch-job-sub">' + jd.pickup + ' \u00b7 ' + jd.pickupTime + 's to reach it</div><div class="ch-job-row"><span class="ch-job-pay">\u00a5' + missionRewardFor(key).toLocaleString() + '</span><button type="button" class="ch-job-route ch-job-take" onpointerdown="event.preventDefault();cityPhoneTakeJob(\'' + key + '\')">TAKE</button></div></div>');
        }
        var html = cards.join('');
        var count = document.getElementById('chJobsCount');
        if (count) count.textContent = active + ' ACTIVE';
        if (list._qh !== html) { list.innerHTML = html; list._qh = html; }
    }

    function cityPhoneTakeJob(type) {
        if (startMissionType(type)) updatePhoneJobsUi();
    }

    var GARAGE_KEY = 'lessfun_city_garage';
    var chGarageSel = 0;
    function loadGarage() {
        try { return JSON.parse(localStorage.getItem(GARAGE_KEY) || '[]') || []; } catch (e) { return []; }
    }
    function saveGarage(list) {
        try { localStorage.setItem(GARAGE_KEY, JSON.stringify(list || [])); } catch (e) {}
    }
    function cityPhoneGarageSelect(i) {
        chGarageSel = clamp(Math.floor(Number(i) || 0), 0, 2);
        updatePhoneGarageUi();
    }
    function updatePhoneGarageUi() {
        var listEl = document.getElementById('chGarageList');
        if (!listEl) return;
        var list = loadGarage();
        var saved = 0;
        var html = '';
        for (var i = 0; i < 3; i++) {
            var it = list[i];
            var selStyle = (i === chGarageSel) ? 'cursor:pointer;outline:2px solid #3da5ff;outline-offset:-1px;box-shadow:0 0 0 2px rgba(61,165,255,.35);' : 'cursor:pointer;';
            if (!it) {
                html += '<div class="ch-job-card" style="' + selStyle + 'min-height:54px;" onpointerdown="event.preventDefault();cityPhoneGarageSelect(' + i + ')"><div class="ch-job-name">Slot ' + (i + 1) + '</div><div class="ch-job-sub">Empty slot</div></div>';
            } else {
                saved++;
                html += '<div class="ch-job-card" style="' + selStyle + 'min-height:54px;" onpointerdown="event.preventDefault();cityPhoneGarageSelect(' + i + ')"><div class="ch-job-name">' + String(it.style || 'car') + '</div><div class="ch-job-sub">Slot ' + (i + 1) + ' \u00b7 saved car</div><div class="ch-job-row"><span class="ch-job-pay" style="background:' + (it.color || '#888') + ';width:14px;height:14px;border-radius:3px;display:inline-block"></span><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityPhoneGarageSpawn(' + i + ')">SPAWN</button><button type="button" class="ch-job-route ch-job-take" onpointerdown="event.preventDefault();cityPhoneGarageRemove(' + i + ')">X</button></div></div>';
            }
        }
        var count = document.getElementById('chGarageCount');
        if (count) count.textContent = saved + ' SAVED';
        var saveBtn = document.getElementById('chGarageSaveBtn');
        if (saveBtn) saveBtn.textContent = 'SAVE CURRENT TO SLOT ' + (chGarageSel + 1);
        if (listEl._qh !== html) { listEl.innerHTML = html; listEl._qh = html; }
    }
    function cityPhoneGarageSave() {
        var car = S.player && S.player.car;
        if (!car) { toast('Get in a car first', '#ff6f91'); return; }
        var list = loadGarage();
        while (list.length < 3) list.push(null);
        list[chGarageSel] = { style: car.style, color: car.color };
        saveGarage(list.slice(0, 3));
        updatePhoneGarageUi();
        toast('Car saved to slot ' + (chGarageSel + 1), '#7dffb0');
    }
    function cityPhoneGarageSpawn(i) {
        var list = loadGarage();
        var it = list[i];
        if (!it || !S.player) return;
        var p = S.player;
        var targetStyle = it.style || 'sedan';
        var best = null, bd = Infinity;
        for (var ci = 0; ci < S.cars.length; ci++) {
            var c = S.cars[ci];
            if (!c || c.dead || c.removed || c.remove || c.boat) continue;
            if (c === p.car) continue;
            if (c.style !== targetStyle) continue;
            if (c.kind === 'police' || c.kind === 'ambulance' || c.kind === 'taxi' || c.kind === 'roadblock') continue;
            var d = len(c.x - p.x, c.y - p.y);
            if (d < bd) { bd = d; best = c; }
        }
        var car = best;
        if (car) {
            car.x = p.x + 50; car.y = p.y + 50;
            car.angle = p.angle || 0;
            car.speed = 0; car.vx = 0; car.vy = 0;
            car.driver = 'none'; car.ai = null;
            car.dead = false; car.remove = false; car.removed = false;
            if (car.kind === 'player') car.kind = 'parked';
            if (it.color) car.color = it.color;
            car.garage = true;
            toast('Moved ' + car.style + ' to you', '#7dffb0');
        } else if (targetStyle === 'heli') {
            car = addHeli(p.x + 50, p.y + 50, p.angle || 0, 'parked');
            car.garage = true;
            toast('Spawned ' + car.style, '#7dffb0');
        } else if (targetStyle === 'tank') {
            car = addCar(p.x + 50, p.y + 50, p.angle || 0, it.color || '#68714d', 'tank');
            car.style = 'tank';
            car.w = 72; car.h = 38;
            car.health = 900;
            car.police = false;
            car.tank = true;
            car.turret = car.angle;
            car.color = it.color || '#68714d';
            car.driver = 'none'; car.dead = false; car.garage = true;
            toast('Spawned ' + car.style, '#7dffb0');
        } else {
            car = addCar(p.x + 50, p.y + 50, p.angle || 0, it.color || '#888', 'parked');
            car.style = it.style || car.style;
            if (car.style === 'cruiser') car.police = true;
            var dims = (typeof carDims === 'function') ? carDims(car.style) : { w: car.w, h: car.h };
            car.w = dims.w; car.h = dims.h;
            car.health = (typeof carHealth === 'function') ? carHealth(car.style) : car.health;
            car.color = it.color || car.color;
            car.driver = 'none'; car.dead = false; car.garage = true;
            toast('Spawned ' + car.style, '#7dffb0');
        }
        updatePhoneGarageUi();
    }
    function cityPhoneGarageRemove(i) {
        var list = loadGarage();
        while (list.length < 3) list.push(null);
        if (i < 0 || i >= 3) return;
        list[i] = null;
        saveGarage(list.slice(0, 3));
        updatePhoneGarageUi();
    }

    function cityPhoneVenmoPreview() {
        var amtEl = document.getElementById('chVenmoAmt');
        var feeEl = document.getElementById('chVenmoFee');
        var amt = Math.floor(parseFloat(amtEl ? amtEl.value : '0') || 0);
        if (amt <= 0) { if (feeEl) feeEl.textContent = ''; return; }
        var fee = Math.round(amt * 0.15);
        var recv = amt - fee;
        if (feeEl) feeEl.textContent = 'Recipient gets \u00a5' + recv.toLocaleString() + ' · fee \u00a5' + fee.toLocaleString();
    }

    function updatePhoneVenmoUi() {
        var p = S.player;
        var cashEl = document.getElementById('chVenmoCash');
        if (cashEl && p) cashEl.textContent = '\u00a5' + (p.cash || 0).toLocaleString();
        var sel = document.getElementById('chVenmoTo');
        if (sel) {
            var prev = sel.value;
            sel.innerHTML = '';
            var players = (cityMp && cityMp.players) ? cityMp.players : [];
            var me = cityMp ? cityMp.id : null;
            var opts = 0;
            for (var i = 0; i < players.length; i++) {
                var pl = players[i];
                if (!pl || String(pl.id) === String(me)) continue;
                var o = document.createElement('option');
                o.value = pl.id;
                o.textContent = pl.name || pl.id;
                sel.appendChild(o);
                opts++;
            }
            if (!opts) {
                var o2 = document.createElement('option');
                o2.value = '';
                o2.textContent = 'No players online';
                sel.appendChild(o2);
            } else if (prev) {
                sel.value = prev;
            }
        }
        cityPhoneVenmoRecipientChanged();
        cityPhoneVenmoPreview();
    }

    function cityPhoneVenmoRecipientChanged() {
        var sel = document.getElementById('chVenmoTo');
        var status = document.getElementById('chVenmoRecipientStatus');
        var msgInput = document.getElementById('chVenmoMsg');
        var toId = sel ? sel.value : '';
        var remote = toId ? cityMp.remotes[toId] : null;
        if (!remote) {
            if (status) status.textContent = '';
            if (msgInput) { msgInput.disabled = false; msgInput.placeholder = "What's it for?"; }
            return;
        }
        var parts = [];
        if (remote.venmoAccept === 'none') parts.push('This user does not accept payments.');
        else if (remote.venmoAccept === 'friends') parts.push('Accepts payments from friends.');
        else parts.push('Accepts payments.');
        if (remote.venmoMessages === false) parts.push('This user does not accept messages.');
        if (status) status.textContent = parts.join(' ');
        if (msgInput) {
            msgInput.disabled = (remote.venmoMessages === false);
            msgInput.placeholder = (remote.venmoMessages === false) ? 'This user does not accept messages.' : "What's it for?";
        }
    }

    var venmoInstant = true;
    function cityVenmoSetInstant(on) {
        venmoInstant = !!on;
        var inst = document.getElementById('chVenmoInstant');
        var slow = document.getElementById('chVenmoSlow');
        if (inst) { inst.style.borderColor = on ? '#007aff' : '#ddd'; var d1 = inst.querySelector('div'); if (d1) d1.style.color = on ? '#007aff' : '#000'; }
        if (slow) { slow.style.borderColor = on ? '#ddd' : '#007aff'; var d2 = slow.querySelector('div'); if (d2) d2.style.color = on ? '#000' : '#007aff'; }
        cityPhoneVenmoPreview();
    }
    function cityPhoneVenmoPreview() {
        var p = S.player;
        var input = document.getElementById('chVenmoAmtInput');
        var amt = input && input.value ? Math.floor(parseFloat(input.value) || 0) : (p ? (p.cash || 0) : 0);
        if (amt <= 0 && p) amt = p.cash || 0;
        var fee = venmoInstant ? Math.min(Math.round(amt * 0.015), 15000) : 0;
        var amtEl = document.getElementById('chVenmoAmt');
        var balEl = document.getElementById('chVenmoBal');
        var feeEl = document.getElementById('chVenmoFee');
        if (amtEl) amtEl.textContent = '\u00a5' + (amt - fee).toLocaleString();
        var p2 = S.player;
        if (balEl && p2) balEl.textContent = '\u00a5' + (p2.cash || 0).toLocaleString();
        if (feeEl) feeEl.textContent = '\u00a5' + fee.toLocaleString();
    }
    function cityPhoneVenmoSend() {
        var p = S.player;
        if (!p) return;
        var sel = document.getElementById('chVenmoTo');
        var toId = sel ? sel.value : '';
        if (!toId) { toast('No recipient selected', '#ff9aa8'); return; }
        var input = document.getElementById('chVenmoAmtInput');
        var amt = input && input.value ? Math.floor(parseFloat(input.value) || 0) : (p.cash || 0);
        if (amt <= 0) { toast('Enter an amount', '#ff9aa8'); return; }
        var fee = venmoInstant ? Math.min(Math.round(amt * 0.015), 15000) : 0;
        var recv = amt - fee;
        var remote = cityMp.remotes[toId];
        if (remote && remote.venmoAccept === 'none') { toast('This user does not accept payments.', '#ff9aa8'); return; }
        p.cash -= amt;
        S.saveT = 0.1;
        var msgEl = document.getElementById('chVenmoMsg');
        var msg = msgEl ? String(msgEl.value || '').trim().slice(0, 60) : '';
        if (remote && remote.venmoMessages === false) msg = '';
        if (cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
            try {
                cityMp.channel.send({ type: 'broadcast', event: 'city-atm-gift', payload: { from: cityMp.id, fromName: cityMp.name, to: toId, amount: recv, message: msg } });
            } catch (e) {}
        }
        if (msgEl) msgEl.value = '';
        var status = document.getElementById('chVenmoStatus');
        if (status) status.textContent = 'Sent \u00a5' + recv.toLocaleString() + ' (fee \u00a5' + fee.toLocaleString() + ')';
        toast('Venmo sent \u00a5' + recv.toLocaleString() + ' · fee \u00a5' + fee.toLocaleString(), '#7dffb0');
        cityPhoneVenmoPreview();
        return;
    }

    function updatePhoneSugoiMedUi() {
        var p = S.player;
        var hpEl = document.getElementById('chSugoiHealthVal');
        if (hpEl && p) hpEl.textContent = Math.round(p.hp || 0) + '%';
        var countEl = document.getElementById('chSugoiHealth');
        if (countEl && p) countEl.textContent = Math.round(p.hp || 0) + '% HP';
        var cashEl = document.getElementById('chSugoiCash');
        if (cashEl && p) cashEl.textContent = '\u00a5' + (p.cash || 0).toLocaleString();
        var sel = document.getElementById('chSugoiTo');
        if (sel) {
            var prev = sel.value;
            sel.innerHTML = '';
            var players = (cityMp && cityMp.players) ? cityMp.players : [];
            var me = cityMp ? cityMp.id : null;
            var opts = 0;
            for (var i = 0; i < players.length; i++) {
                var pl = players[i];
                if (!pl || String(pl.id) === String(me)) continue;
                var o = document.createElement('option');
                o.value = pl.id;
                o.textContent = pl.name || pl.id;
                sel.appendChild(o);
                opts++;
            }
            if (!opts) {
                var o2 = document.createElement('option');
                o2.value = '';
                o2.textContent = 'No players online';
                sel.appendChild(o2);
            } else if (prev) {
                sel.value = prev;
            }
        }
        var statusEl = document.getElementById('chSugoiStatus');
        var callBtn = document.getElementById('chSugoiCallBtn');
        var a = S.ambulance;
        if (statusEl && a) {
            if (a.state === 'searching') statusEl.textContent = 'Calling an ambulance\u2026';
            else if (a.state === 'coming' && a.car) statusEl.textContent = 'Ambulance on the way \u00b7 ' + formatMeters(len(a.car.x - playerX(), a.car.y - playerY()));
            else if (a.state === 'waiting') statusEl.textContent = 'Ambulance is here \u00b7 get in';
            else if (a.state === 'riding' && a.car) statusEl.textContent = 'To ' + a.dest.name + ' \u00b7 ' + formatMeters(len(a.dest.x - a.car.x, a.dest.y - a.car.y)) + ' \u00b7 300 mph';
            else if (a.state === 'done') statusEl.textContent = 'Arrived at ' + a.dest.name;
        }
        if (callBtn) callBtn.textContent = (a && a.state !== 'done') ? 'AMBULANCE CALLED' : 'CALL AMBULANCE \u00b7 \u00a55,000';
    }

    function citySugoiNearestHospital(px, py) {
        if (typeof px !== 'number' || !isFinite(px)) px = playerX();
        if (typeof py !== 'number' || !isFinite(py)) py = playerY();
        var best = null, bd = Infinity;
        if (S.buildings) {
            for (var i = 0; i < S.buildings.length; i++) {
                var b = S.buildings[i];
                if (!b || b.kind !== 'hospital') continue;
                var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
                var d = len(cx - px, cy - py);
                if (d < bd) {
                    bd = d;
                    best = { x: cx, y: Math.min(WORLD_MAX, b.y + b.h + 26), name: b.name || 'Hospital' };
                }
            }
        }
        if (S.pois) {
            for (var j = 0; j < S.pois.length; j++) {
                var poi = S.pois[j];
                if (!poi || poi.district !== 'hospital') continue;
                var d2 = len(poi.x - px, poi.y - py);
                if (d2 < bd) {
                    bd = d2;
                    best = { x: poi.x, y: poi.y + HALF + 40, name: poi.name || 'Hospital' };
                }
            }
        }
        return best;
    }

    function citySugoiBuyHealth() {
        var p = S.player;
        if (!p) return;
        var status = document.getElementById('chSugoiStatus');
        var maxHp = p.maxHp || 100;
        if (p.hp >= maxHp) {
            if (status) status.textContent = 'Health is already full';
            toast('Health is already full', '#ffd166');
            return;
        }
        if ((p.cash || 0) < 100) {
            if (status) status.textContent = 'Not enough cash';
            toast('Not enough cash', '#ff9aa8');
            return;
        }
        p.cash -= 100;
        p.hp = Math.min(maxHp, p.hp + 1);
        S.saveT = 0.1;
        if (status) status.textContent = 'Bought +1% health for \u00a5100';
        toast('+1% health \u00b7 \u00a5100', '#7dffb0');
        updatePhoneSugoiMedUi();
    }

    function citySugoiCallAmbulance() {
        var p = S.player;
        if (!p) return;
        var status = document.getElementById('chSugoiStatus');
        if (S.scene === 'wh') {
            if (status) status.textContent = 'Step outside first';
            toast('Step outside first', '#ffd166');
            return;
        }
        if (S.ambulance && S.ambulance.state !== 'done') {
            if (status) status.textContent = 'Ambulance already called';
            toast('Ambulance already called', '#ffd166');
            return;
        }
        if (S.taxi && S.taxi.state !== 'paid') {
            if (status) status.textContent = 'Finish your taxi ride first';
            toast('Finish your taxi ride first', '#ff9aa8');
            return;
        }
        if ((p.cash || 0) < 5000) {
            if (status) status.textContent = 'Not enough cash';
            toast('Not enough cash', '#ff9aa8');
            return;
        }
        var hosp = citySugoiNearestHospital();
        if (!hosp) {
            if (status) status.textContent = 'No hospital found';
            toast('No hospital found', '#ff9aa8');
            return;
        }
        p.cash -= 5000;
        S.saveT = 0.1;
        S.ambulance = {
            state: 'searching', car: null,
            dest: { x: hosp.x, y: hosp.y, name: hosp.name },
            dispatchT: rnd(1.5, 3),
            route: [], idx: 1,
            cruise: 560, cruiseFast: 300 / 0.24,
            trip: 0, waitT: 0, parkT: 0,
            retargetT: 0.8, chaseCd: 0, routeGoalX: playerX(), routeGoalY: playerY()
        };
        if (status) status.textContent = 'Calling an ambulance\u2026';
        toast('Ambulance called \u00b7 \u00a55,000', '#7dffb0');
        updatePhoneSugoiMedUi();
    }

    function citySugoiAmbulanceSpawn(a) {
        var n = nodeAt(playerX(), playerY());
        var axis = Math.random() < 0.5 ? 'h' : 'v';
        var off = (1 + Math.floor(Math.random() * 2)) * (Math.random() < 0.5 ? -1 : 1);
        var ni = n.i + (axis === 'h' ? off : Math.floor(Math.random() * 5) - 2);
        var nj = n.j + (axis === 'v' ? off : Math.floor(Math.random() * 5) - 2);
        ni = clamp(ni, -GRID + 1, GRID - 1);
        nj = clamp(nj, -GRID + 1, GRID - 1);
        var start = nodePoint(ni, nj);
        var car = addCar(start.x, start.y, 0, '#eef1f4', 'ambulance');
        car.style = 'ambulance';
        car.color = '#eef1f4';
        car.kind = 'ambulance';
        car.w = 52; car.h = 26;
        car.angle = Math.atan2(playerY() - start.y, playerX() - start.x);
        a.car = car;
        a.state = 'coming';
        a.route = computeRoute(start.x, start.y, playerX(), playerY());
        a.idx = 1;
        a.routeGoalX = playerX(); a.routeGoalY = playerY();
        a.retargetT = 0.8;
        toast('Ambulance on the way \u00b7 ' + formatMeters(len(car.x - playerX(), car.y - playerY())) + ' away', '#7dffb0');
        updatePhoneSugoiMedUi();
    }

    function citySugoiAmbulanceArrive() {
        var a = S.ambulance;
        if (!a || !a.car) return;
        a.car.speed = 0; a.car.vx = 0; a.car.vy = 0;
        if (a.state === 'coming') {
            a.state = 'waiting';
            a.waitT = 2.5;
            toast('Ambulance is here', '#7dffb0');
            vib(30);
            updatePhoneSugoiMedUi();
        } else if (a.state === 'riding') {
            citySugoiAmbulanceDropOff();
        }
    }

    function citySugoiAmbulanceBoard() {
        var a = S.ambulance, p = S.player;
        if (!a || !a.car || !p) return;
        p.car = a.car;
        p.x = a.car.x; p.y = a.car.y;
        a.state = 'riding';
        a.trip = 0;
        a.route = computeRoute(a.car.x, a.car.y, a.dest.x, a.dest.y);
        a.idx = 1;
        playSfx('door', 0.5, 1.02, 0.6);
        toast('On board \u00b7 heading to ' + a.dest.name + ' \u00b7 300 mph', '#7dffb0');
        updatePhoneSugoiMedUi();
    }

    function citySugoiAmbulanceDropOff() {
        var a = S.ambulance, p = S.player;
        if (!a || !a.car || !p) return;
        var car = a.car;
        car.speed = 0; car.vx = 0; car.vy = 0;
        p.car = null;
        p.x = car.x + 32; p.y = car.y + 28;
        var fixed = pushCircle(p.x, p.y, 11);
        p.x = fixed.x; p.y = fixed.y;
        a.state = 'done';
        a.parkT = 10;
        playSfx('door', 0.5, 0.98, 0.6);
        toast('Arrived at ' + a.dest.name, '#7dffb0');
        updatePhoneSugoiMedUi();
    }

    function updateAmbulance(dt) {
        var a = S.ambulance;
        if (!a) return;
        if (a.state === 'searching') {
            a.dispatchT -= dt;
            if (a.dispatchT <= 0) citySugoiAmbulanceSpawn(a);
            return;
        }
        var car = a.car;
        if (!car) return;
        if ((a.state === 'coming' || a.state === 'waiting') && S.player && !S.player.car && len(S.player.x - car.x, S.player.y - car.y) < 92) {
            a.state = 'waiting';
            citySugoiAmbulanceBoard();
            return;
        }
        if (a.state === 'done') {
            a.parkT -= dt;
            if (a.parkT <= 0) { car.remove = true; S.ambulance = null; }
            return;
        }
        if (a.state === 'waiting') {
            car.speed = 0; car.vx = 0; car.vy = 0;
            return;
        }
        if (a.state !== 'coming' && a.state !== 'riding') return;
        if (a.state === 'coming') {
            if (len(playerX() - car.x, playerY() - car.y) < 95) { citySugoiAmbulanceArrive(); return; }
            a.retargetT -= dt;
            a.chaseCd = Math.max(0, (a.chaseCd || 0) - dt);
            if (a.retargetT <= 0) {
                a.retargetT = 0.9;
                if (len(playerX() - car.x, playerY() - car.y) < 95) { citySugoiAmbulanceArrive(); return; }
                if (a.chaseCd <= 0 && len(playerX() - a.routeGoalX, playerY() - a.routeGoalY) > 320) {
                    a.chaseCd = 1.6;
                    a.route = computeRoute(car.x, car.y, playerX(), playerY());
                    a.idx = 1;
                    var cdx = Math.cos(car.angle), cdy = Math.sin(car.angle);
                    for (var ci = 1; ci < a.route.length - 1; ci++) {
                        var pdx = a.route[ci].x - car.x, pdy = a.route[ci].y - car.y;
                        if (cdx * pdx + cdy * pdy > -60) { a.idx = ci; break; }
                    }
                    a.routeGoalX = playerX();
                    a.routeGoalY = playerY();
                }
            }
        }
        var route = a.route || [];
        if (a.idx >= route.length) { citySugoiAmbulanceArrive(); return; }
        if (a.idx < route.length - 1) {
            var st = route[a.idx];
            var sdx = st.x - car.x, sdy = st.y - car.y;
            var sd = len(sdx, sdy);
            var sAhead = Math.cos(car.angle) * sdx + Math.sin(car.angle) * sdy;
            if (sd < 90 && sAhead < -0.15 * sd) a.idx++;
        }
        var target = route[a.idx];
        var d = len(target.x - car.x, target.y - car.y);
        if (d < 26 + Math.min(car.speed * 0.05, 2500)) {
            a.idx++;
            if (a.idx >= route.length) { citySugoiAmbulanceArrive(); return; }
            target = route[a.idx];
            d = len(target.x - car.x, target.y - car.y);
        }
        var aimX = target.x, aimY = target.y;
        var next = route[a.idx + 1];
        var cornerSlow = 1;
        if (next) {
            var look = clamp(60 + car.speed * 0.16, 60, 140);
            if (d < look) {
                var here = Math.atan2(target.y - car.y, target.x - car.x);
                var after = Math.atan2(next.y - target.y, next.x - target.x);
                if (Math.abs(norm(after - here)) < 1.5) {
                    var f = 0.35 * (1 - d / look);
                    aimX = target.x * (1 - f) + next.x * f;
                    aimY = target.y * (1 - f) + next.y * f;
                }
                if (Math.abs(norm(after - here)) > 0.7 && d < Math.max(150, car.speed * 0.22)) cornerSlow = 0.55;
            }
        }
        var want = Math.atan2(aimY - car.y, aimX - car.x);
        var diff = norm(want - car.angle);
        var turnRate = (a.state === 'riding' ? 5.2 : 3.6);
        if (Math.abs(diff) > 1.2) turnRate *= 1.5;
        car.angle = norm(car.angle + clamp(diff, -turnRate * dt, turnRate * dt));
        var corner = clamp(1 - Math.abs(diff) * 1.1, 0.2, 1) * cornerSlow;
        var cruise = a.state === 'riding' ? a.cruiseFast : a.cruise;
        var cap = cruise * corner;
        if (Math.abs(diff) > 1.2) cap = Math.min(cap, cruise * 0.3);
        var response = cap < car.speed ? 3.4 : 1.35;
        car.speed += (cap - car.speed) * Math.min(1, dt * response);
        if (car.speed < 6) car.speed = 0;
        car.vx = Math.cos(car.angle) * car.speed;
        car.vy = Math.sin(car.angle) * car.speed;
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        if (a.state === 'riding') {
            a.trip += car.speed * dt;
            S.player.x = car.x; S.player.y = car.y;
            S.player.aim = car.angle;
        }
    }

    function dispatchPedAmbulance(ped) {
        if (!S || !S.started || S.over || !ped) return;
        if (ped.ambHailed) return;
        if (ped.x == null || ped.y == null) return;
        ped.ambHailed = true;
        var hosp = citySugoiNearestHospital(ped.x, ped.y) || { x: ped.x, y: ped.y, name: 'Hospital' };
        S.pedAmb = S.pedAmb || [];
        S.pedAmb.push({
            ped: ped, car: null, state: 'searching',
            dest: { x: hosp.x, y: hosp.y, name: hosp.name },
            dispatchT: rnd(0.8, 2.2),
            route: [], idx: 1, cruise: 560,
            retargetT: 0.8, chaseCd: 0, routeGoalX: ped.x, routeGoalY: ped.y,
            loadT: 0, parkT: 0
        });
    }

    function spawnPedAmbulance(a) {
        var ped = a.ped;
        if (!ped) { a.state = 'done'; a.parkT = 0.2; return; }
        var n = nodeAt(ped.x, ped.y);
        var axis = Math.random() < 0.5 ? 'h' : 'v';
        var off = (1 + Math.floor(Math.random() * 2)) * (Math.random() < 0.5 ? -1 : 1);
        var ni = n.i + (axis === 'h' ? off : Math.floor(Math.random() * 5) - 2);
        var nj = n.j + (axis === 'v' ? off : Math.floor(Math.random() * 5) - 2);
        ni = clamp(ni, -GRID + 1, GRID - 1);
        nj = clamp(nj, -GRID + 1, GRID - 1);
        var start = nodePoint(ni, nj);
        var car = addCar(start.x, start.y, 0, '#eef1f4', 'ambulance');
        car.style = 'ambulance';
        car.color = '#eef1f4';
        car.kind = 'ambulance';
        car.w = 52; car.h = 26;
        car.npcAmb = true;
        car.angle = Math.atan2(ped.y - start.y, ped.x - start.x);
        a.car = car;
        a.state = 'coming';
        a.route = computeRoute(start.x, start.y, ped.x, ped.y);
        a.idx = 1;
        a.routeGoalX = ped.x; a.routeGoalY = ped.y;
        a.retargetT = 0.8;
    }

    function updatePedAmbulances(dt) {
        var list = S.pedAmb;
        if (!list || !list.length) return;
        for (var i = list.length - 1; i >= 0; i--) {
            var a = list[i];
            if (a.state === 'searching') {
                a.dispatchT -= dt;
                if (a.dispatchT <= 0) spawnPedAmbulance(a);
                continue;
            }
            var car = a.car;
            if (!car) continue;
            if (a.state === 'done') {
                a.parkT -= dt;
                if (a.parkT <= 0) { car.remove = true; list.splice(i, 1); }
                continue;
            }
            var ped = a.ped;
            if (a.state === 'loading') {
                car.speed = 0; car.vx = 0; car.vy = 0;
                a.loadT -= dt;
                if (a.loadT <= 0) {
                    if (ped) {
                        var pi = S.peds.indexOf(ped);
                        if (pi >= 0) S.peds.splice(pi, 1);
                        if (S.roadRagePed === ped) S.roadRagePed = null;
                    }
                    a.ped = null;
                    a.state = 'riding';
                    a.route = computeRoute(car.x, car.y, a.dest.x, a.dest.y);
                    a.idx = 1;
                    a.cruise = 700;
                    playSfx('door', 0.4, 1.0, 0.5);
                }
                continue;
            }
            if (a.state !== 'coming' && a.state !== 'riding') continue;
            if (a.state === 'coming') {
                if (!ped) { car.speed = 0; car.vx = 0; car.vy = 0; a.state = 'done'; a.parkT = 0.2; continue; }
                if (len(ped.x - car.x, ped.y - car.y) < 70) {
                    car.speed = 0; car.vx = 0; car.vy = 0;
                    a.state = 'loading';
                    a.loadT = 1.1;
                    continue;
                }
                a.retargetT -= dt;
                if (a.retargetT <= 0) {
                    a.retargetT = 1.0;
                    if (len(ped.x - a.routeGoalX, ped.y - a.routeGoalY) > 120) {
                        a.route = computeRoute(car.x, car.y, ped.x, ped.y);
                        a.idx = 1;
                        var cdx = Math.cos(car.angle), cdy = Math.sin(car.angle);
                        for (var ci = 1; ci < a.route.length - 1; ci++) {
                            var pdx = a.route[ci].x - car.x, pdy = a.route[ci].y - car.y;
                            if (cdx * pdx + cdy * pdy > -60) { a.idx = ci; break; }
                        }
                        a.routeGoalX = ped.x; a.routeGoalY = ped.y;
                    }
                }
            }
            var route = a.route || [];
            if (a.idx >= route.length) {
                if (a.state === 'coming') {
                    if (ped) {
                        a.route = computeRoute(car.x, car.y, ped.x, ped.y);
                        a.idx = 1;
                        continue;
                    }
                    a.state = 'done'; a.parkT = 0.2;
                } else {
                    car.speed = 0; car.vx = 0; car.vy = 0;
                    a.state = 'done';
                    a.parkT = 0.5;
                }
                continue;
            }
            if (a.idx < route.length - 1) {
                var st = route[a.idx];
                var sdx = st.x - car.x, sdy = st.y - car.y;
                var sd = len(sdx, sdy);
                var sAhead = Math.cos(car.angle) * sdx + Math.sin(car.angle) * sdy;
                if (sd < 90 && sAhead < -0.15 * sd) a.idx++;
            }
            var target = route[a.idx];
            var d = len(target.x - car.x, target.y - car.y);
            if (d < 26 + Math.min(car.speed * 0.05, 2500)) {
                a.idx++;
                if (a.idx >= route.length) continue;
                target = route[a.idx];
                d = len(target.x - car.x, target.y - car.y);
            }
            var aimX = target.x, aimY = target.y;
            var next = route[a.idx + 1];
            if (next) {
                var look = clamp(60 + car.speed * 0.16, 60, 140);
                if (d < look) {
                    var here = Math.atan2(target.y - car.y, target.x - car.x);
                    var after = Math.atan2(next.y - target.y, next.x - target.x);
                    if (Math.abs(norm(after - here)) < 1.5) {
                        var f = 0.35 * (1 - d / look);
                        aimX = target.x * (1 - f) + next.x * f;
                        aimY = target.y * (1 - f) + next.y * f;
                    }
                }
            }
            var want = Math.atan2(aimY - car.y, aimX - car.x);
            var diff = norm(want - car.angle);
            var turnRate = 3.6;
            if (Math.abs(diff) > 1.2) turnRate *= 1.5;
            car.angle = norm(car.angle + clamp(diff, -turnRate * dt, turnRate * dt));
            var corner = clamp(1 - Math.abs(diff) * 1.1, 0.2, 1);
            var cap = a.cruise * corner;
            if (Math.abs(diff) > 1.2) cap = Math.min(cap, a.cruise * 0.3);
            var response = cap < car.speed ? 3.4 : 1.35;
            car.speed += (cap - car.speed) * Math.min(1, dt * response);
            if (car.speed < 6) car.speed = 0;
            car.vx = Math.cos(car.angle) * car.speed;
            car.vy = Math.sin(car.angle) * car.speed;
            car.x += car.vx * dt;
            car.y += car.vy * dt;
        }
    }

    function citySugoiTransfer() {
        var p = S.player;
        if (!p) return;
        var sel = document.getElementById('chSugoiTo');
        var amtEl = document.getElementById('chSugoiAmt');
        var status = document.getElementById('chSugoiStatus');
        var toId = sel ? sel.value : '';
        var amt = Math.floor(parseFloat(amtEl ? amtEl.value : '0') || 0);
        if (!toId) {
            if (status) status.textContent = 'No player selected';
            toast('No player selected', '#ff9aa8');
            return;
        }
        if (amt <= 0) {
            if (status) status.textContent = 'Enter a health amount';
            toast('Enter a health amount', '#ff9aa8');
            return;
        }
        if ((p.hp || 0) - amt < 1) {
            if (status) status.textContent = 'Not enough health';
            toast('Not enough health', '#ff9aa8');
            return;
        }
        p.hp -= amt;
        S.saveT = 0.1;
        if (cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
            try {
                cityMp.channel.send({ type: 'broadcast', event: 'city-med-transfer', payload: { from: cityMp.id, fromName: cityMp.name, to: toId, amount: amt } });
            } catch (e) {}
        }
        if (status) status.textContent = 'Gave ' + amt + '% health';
        toast('Gave ' + amt + '% health', '#7dffb0');
        if (amtEl) amtEl.value = '';
        updatePhoneSugoiMedUi();
    }

    var SETTINGS_KEY = 'lessfun_city_settings';
    function loadSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) { return {}; } }
    function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s || {})); } catch (e) {} }
    var PHONE_NUMBER_KEY = 'lessfun_city_phone_number';
    function loadPhoneNumber() {
        try { var n = localStorage.getItem(PHONE_NUMBER_KEY); if (/^\d{4}$/.test(n)) return n; } catch (e) {}
        var n = String(Math.floor(1000 + Math.random() * 9000));
        try { localStorage.setItem(PHONE_NUMBER_KEY, n); } catch (e) {}
        return n;
    }
    function savePhoneNumber(n) { try { localStorage.setItem(PHONE_NUMBER_KEY, String(n)); } catch (e) {} }
    function rollPhoneNumber() {
        var n = String(Math.floor(1000 + Math.random() * 9000));
        savePhoneNumber(n);
        playerPhoneNumber = n;
        updatePhonePhoneSettingsUi();
        toast('New number: ' + n, '#7dffb0');
    }
    var playerPhoneNumber = loadPhoneNumber();
    function settingsIconSvg(kind) {
        if (kind === 'battery') return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.6" y="4" width="11.6" height="8" rx="1.8" fill="none" stroke="#fff" stroke-width="1.4"/><rect x="3.6" y="6" width="6.8" height="4" rx=".7" fill="#fff"/><path d="M14.4 6.7v2.6" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>';
        if (kind === 'alerts') return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.8 12h8.4l-1.1-1.6V7a3.1 3.1 0 0 0-6.2 0v3.4L3.8 12Z" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><path d="M6.6 13.3a1.4 1.4 0 0 0 2.8 0" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></svg>';
        if (kind === 'display') return '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="#fff"/><g stroke="#fff" stroke-width="1.4" stroke-linecap="round"><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/></g></svg>';
        if (kind === 'wallpaper') return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2" fill="none" stroke="#fff" stroke-width="1.4"/><circle cx="10.5" cy="6.2" r="1.2" fill="#fff"/><path d="m2.8 11.2 3.1-3.1 2.4 2.4 2.1-2.1 2.9 2.8" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
        if (kind === 'venmo') return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 4.3h3.1l1.8 5.2 3.6-5.2h2.9l-4.1 8.2H7.3L3.2 4.3Z" fill="#fff"/></svg>';
        return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.3a5.4 5.4 0 0 0-4.7 8.1L2.5 13.5l3.4-.8A5.4 5.4 0 1 0 8 2.3Z" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><path d="M5.6 6.2c.2.8.8 1.9 1.4 2.5.6.6 1.7 1.2 2.5 1.4" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></svg>';
    }
    function citySettingsSearchFilter(q) {
        var list = document.getElementById('chSettingsList');
        if (!list) return;
        var query = String(q || '').trim().toLowerCase();
        var groups = list.querySelectorAll('.ch-settings-group');
        for (var g = 0; g < groups.length; g++) {
            var rows = groups[g].querySelectorAll('.ch-settings-row');
            var any = false;
            for (var r = 0; r < rows.length; r++) {
                var match = !query || (rows[r].textContent || '').toLowerCase().indexOf(query) >= 0;
                rows[r].style.display = match ? '' : 'none';
                if (match) any = true;
            }
            groups[g].style.display = any ? '' : 'none';
        }
    }
    function updatePhoneSettingsUi() {
        var list = document.getElementById('chSettingsList');
        if (!list) return;
        var uname = (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? currentUser.username : 'Guest';
        function row(app, icon, label) {
            return '<button type="button" class="ch-settings-row" onclick="cityPhoneSetApp(\'' + app + '\')"><span class="ch-settings-icon is-' + icon + '">' + settingsIconSvg(icon) + '</span><span class="ch-settings-name">' + label + '</span><span class="ch-settings-chevron">\u203a</span></button>';
        }
        var avatar = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17.5" fill="none" stroke="#0a84ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="0.1 7.4"/><circle cx="20" cy="20" r="10" fill="#0a84ff"/><circle cx="20" cy="17" r="3.3" fill="#fff"/><path d="M13.9 28c1.7-4.4 10.5-4.4 12.2 0" fill="#fff"/></svg>';
        var html = '<div class="ch-settings-group"><button type="button" class="ch-settings-row ch-settings-account" onclick="cityOpenVesperaStats()"><span class="ch-settings-avatar">' + avatar + '</span><span class="ch-settings-text"><span class="ch-settings-name">' + uname + '</span><span class="ch-settings-sub">LessFun Account</span></span><span class="ch-settings-chevron">\u203a</span></button></div>';
        html += '<div class="ch-settings-group">' + row('battery', 'battery', 'Battery') + row('alerts', 'alerts', 'Alerts') + row('display', 'display', 'Display') + '</div>';
        html += '<div class="ch-settings-group">' + row('wallpaper', 'wallpaper', 'Wallpaper') + row('venmosettings', 'venmo', 'Venmo') + row('phonesettings', 'whatsapp', 'WhatsApp') + '</div>';
        if (list._qh !== html) { list.innerHTML = html; list._qh = html; }
        var search = document.getElementById('chSettingsSearch');
        if (search) citySettingsSearchFilter(search.value);
    }
    function updatePhoneBatteryUi() {
        var cv = document.getElementById('chBatteryChart');
        if (!cv) return;
        var g = cv.getContext('2d');
        if (!g) return;
        var w = cv.width, h = cv.height;
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#0a2233';
        g.fillRect(0, 0, w, h);
        var max = 1;
        for (var i = 0; i < cityBatteryUsage.length; i++) if (cityBatteryUsage[i] > max) max = cityBatteryUsage[i];
        var bw = w / 5;
        var chartH = h - 8;
        for (var i = 0; i < 5; i++) {
            var val = cityBatteryUsage[i] || 0;
            var bh = (val / max) * chartH;
            var x = i * bw;
            g.fillStyle = '#7dffb0';
            g.fillRect(x + 4, h - bh, bw - 8, bh);
        }
        // estimated time remaining
        var total = 0, count = 0;
        for (var j = 0; j < cityBatteryUsage.length; j++) {
            if (cityBatteryUsage[j] > 0) { total += cityBatteryUsage[j]; count++; }
        }
        var est = '--';
        if (count > 0) {
            var avg = total / count;
            if (avg > 0) {
                var mins = cityBattery / avg;
                var m = Math.floor(mins);
                var s = Math.round((mins - m) * 60);
                if (s === 60) { m++; s = 0; }
                est = m + 'M' + (s < 10 ? '0' + s : s) + 'S';
            }
        }
        var estEl = document.getElementById('chBatteryEst');
        if (estEl) estEl.textContent = 'Estimated time remaining: ' + est;
        var lpBtn = document.getElementById('chBatteryLowPowerBtn');
        if (lpBtn) lpBtn.textContent = 'LOW POWER: ' + (cityLowPower ? 'ON' : 'OFF');
    }
    function applyDisplaySettings() { chPhoneApplyTransform(); }
    function updatePhoneDisplayUi() {
        var sv = document.getElementById('chDisplaySizeVal');
        if (sv) sv.textContent = cityDisplaySize + '%';
        var bv = document.getElementById('chDisplayBrightVal');
        if (bv) bv.textContent = cityDisplayBrightness + '%';
    }
    function cityDisplaySizeSet(v) { cityDisplaySize = Number(v); saveDisplaySize(cityDisplaySize); var sv = document.getElementById('chDisplaySizeVal'); if (sv) sv.textContent = cityDisplaySize + '%'; applyDisplaySettings(); }
    function cityDisplayBrightSet(v) { cityDisplayBrightness = Number(v); saveDisplayBright(cityDisplayBrightness); var bv = document.getElementById('chDisplayBrightVal'); if (bv) bv.textContent = cityDisplayBrightness + '%'; applyDisplaySettings(); }
    function cityAlertVolume(v) { alertSettings.volume = Number(v); saveAlertSettings(alertSettings); updatePhoneAlertsUi(); }
    function cityAlertMute() { alertSettings.muted = !alertSettings.muted; saveAlertSettings(alertSettings); updatePhoneAlertsUi(); }
    function cityAlertTone(t) { alertSettings.tone = t; saveAlertSettings(alertSettings); updatePhoneAlertsUi(); }
    function playAlertTone(tone, vol) {
        if (!sound.ctx || !sound.master) return;
        if (alertSettings.muted || cityGlobalMuted()) return;
        var scale = Math.max(0, Math.min(1, (vol || 0) / 100));
        var t = sound.ctx.currentTime;
        var notes = tone === 'chime' ? [659.25, 783.99, 987.77] : (tone === 'beep' ? [440] : [880, 880, 659.25]);
        for (var i = 0; i < notes.length; i++) {
            var o = sound.ctx.createOscillator();
            var g = sound.ctx.createGain();
            o.type = tone === 'beep' ? 'sine' : 'square';
            o.frequency.value = notes[i];
            var st = t + i * 0.16;
            g.gain.setValueAtTime(0.0001, st);
            g.gain.exponentialRampToValueAtTime(0.16 * scale, st + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, st + 0.3);
            o.connect(g); g.connect(sound.master);
            try { o.start(st); o.stop(st + 0.32); } catch (e) {}
        }
    }
    function cityAlertTest() { if (alertSettings.muted) { toast('Alerts muted', '#ff9aa8'); return; } playAlertTone(alertSettings.tone, alertSettings.volume); }
    function applyLowPowerUI() { applyDisplaySettings(); }
    function cityToggleLowPower() { cityLowPower = !cityLowPower; saveLowPower(cityLowPower); applyLowPowerUI(); updatePhoneSettingsUi(); updatePhoneBatteryUi(); toast(cityLowPower ? 'Low power on' : 'Low power off', '#7dffb0'); }
    function updatePhoneAlertsUi() {
        var list = document.getElementById('chAlertsList');
        if (!list) return;
        var vol = alertSettings.volume;
        var muted = alertSettings.muted;
        var tone = alertSettings.tone;
        var html = '';
        html += '<div class="ch-job-card"><div class="ch-job-name">Volume</div><div class="ch-job-sub">' + vol + '%</div><div class="ch-job-row"><input type="range" min="0" max="100" value="' + vol + '" oninput="cityAlertVolume(this.value)" style="width:100%;"></div></div>';
        html += '<div class="ch-job-card"><div class="ch-job-name">Mute</div><div class="ch-job-sub">' + (muted ? 'Muted' : 'On') + '</div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertMute()">' + (muted ? 'UNMUTE' : 'MUTE') + '</button></div></div>';
        html += '<div class="ch-job-card"><div class="ch-job-name">Tone</div><div class="ch-job-sub">' + tone + '</div><div class="ch-job-row">' +
            '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTone(\'ding\')">DING</button>' +
            '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTone(\'chime\')">CHIME</button>' +
            '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTone(\'beep\')">BEEP</button>' +
        '</div></div>';
        html += '<div class="ch-job-card"><div class="ch-job-name">Test</div><div class="ch-job-sub">Play selected tone</div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTest()">TEST</button></div></div>';
        if (list._qh !== html) { list.innerHTML = html; list._qh = html; }
    }
    function updatePhoneStocksUi() {
        var list = document.getElementById('chStocksList');
        if (!list) return;
        var html = '';
        for (var i = 0; i < chStocks.length; i++) {
            var s = chStocks[i];
            html += '<div class="ch-job-card"><div class="ch-job-name">' + s.sym + ' · ' + s.name + '</div>' +
                '<div class="ch-job-sub">Price: \u00a5' + s.price + ' · Shares: ' + s.shares + '</div>' +
                '<div class="ch-job-row">' +
                    '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityStockBuy(' + i + ')">BUY</button>' +
                    '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityStockSell(' + i + ')">SELL</button>' +
                '</div></div>';
        }
        var cash = S.player ? (S.player.infYen ? '∞' : Math.floor(S.player.cash)) : 0;
        html += '<div class="ch-job-card"><div class="ch-job-name">Cash</div><div class="ch-job-sub">\u00a5' + cash + '</div></div>';
        if (list._qh !== html) { list.innerHTML = html; list._qh = html; }
    }
    function cityStockBuy(i) {
        if (!S.player) return;
        var s = chStocks[i];
        if (S.player.infYen) { s.shares++; updatePhoneStocksUi(); toast('Bought ' + s.sym, '#7dffb0'); return; }
        if (S.player.cash < s.price) { toast('Not enough yen', '#ff6f91'); return; }
        S.player.cash -= s.price;
        s.shares++;
        updatePhoneStocksUi();
        toast('Bought ' + s.sym, '#7dffb0');
    }
    function cityStockSell(i) {
        if (!S.player) return;
        var s = chStocks[i];
        if (s.shares <= 0) { toast('No shares to sell', '#ff6f91'); return; }
        s.shares--;
        if (!S.player.infYen) S.player.cash += s.price;
        updatePhoneStocksUi();
        toast('Sold ' + s.sym, '#7dffb0');
    }
    function cityTempStep(tick) {
        return hash(17.3, tick * 1.91 + 4) < 0.5 ? 1 : -1;
    }
    function cityWeatherKind(temp) {
        if (temp >= 34) return 'sunny';
        if (temp >= 16) return 'partly';
        if (temp >= 6) return 'cloudy';
        return 'clear';
    }
    function weatherIconSvg(kind) {
        var cloud = '<path d="M10 27h17a5.5 5.5 0 0 0 1-10.9 8 8 0 0 0-15.6-1.9A6.2 6.2 0 0 0 10 27Z" fill="#fff"/>';
        if (kind === 'sunny') {
            return '<svg viewBox="0 0 36 36" aria-hidden="true"><g stroke="#ffd447" stroke-width="2.2" stroke-linecap="round"><path d="M18 4.5v4M18 27.5v4M4.5 18h4M27.5 18h4M8.5 8.5l2.8 2.8M24.7 24.7l2.8 2.8M27.5 8.5l-2.8 2.8M11.3 24.7l-2.8 2.8"/></g><circle cx="18" cy="18" r="7" fill="#ffd447"/></svg>';
        }
        if (kind === 'clear') {
            return '<svg viewBox="0 0 36 36" aria-hidden="true"><g stroke="#cfeaff" stroke-width="2.2" stroke-linecap="round"><path d="M18 4.5v4M18 27.5v4M4.5 18h4M27.5 18h4M8.5 8.5l2.8 2.8M24.7 24.7l2.8 2.8M27.5 8.5l-2.8 2.8M11.3 24.7l-2.8 2.8"/></g><circle cx="18" cy="18" r="7" fill="#e8f7ff"/></svg>';
        }
        if (kind === 'partly') {
            return '<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="24" cy="12" r="5.5" fill="#ffd447"/>' + cloud + '</svg>';
        }
        return '<svg viewBox="0 0 36 36" aria-hidden="true">' + cloud + '</svg>';
    }
    function cityWeatherReport() {
        var base = Number(S.temp);
        if (!isFinite(base)) base = 25;
        base = clamp(base, 0, 50);
        var tick = S.tempTick || 0;
        var hourly = [Math.round(base)];
        var sim = base;
        for (var i = 1; i <= 6; i++) {
            sim = clamp(sim + cityTempStep(tick + i), 0, 50);
            hourly.push(Math.round(sim));
        }
        var kind = cityWeatherKind(base);
        var cond = kind === 'sunny' ? 'Sunny & Hot' : (kind === 'partly' ? 'Partly Cloudy' : (kind === 'cloudy' ? 'Cool & Cloudy' : 'Cold & Clear'));
        var minutes = [];
        for (var m = 1; m <= 6; m++) {
            var mt = hourly[m];
            minutes.push({ label: '+' + m + 'm', temp: mt, kind: cityWeatherKind(mt), pct: Math.round(clamp(mt / 50, 0, 1) * 100) });
        }
        var futureTemps = hourly.slice(1);
        return { base: base, now: Math.round(base), kind: kind, cond: cond, hourly: hourly, minutes: minutes, hi: Math.max.apply(null, futureTemps), lo: Math.min.apply(null, futureTemps), key: hourly.join(',') + '|' + cond + '|' + kind };
    }
    function updatePhoneWeatherUi() {
        var root = document.getElementById('chPhoneWeather');
        if (!root) return;
        var r = cityWeatherReport();
        if (root._weatherKey === r.key) return;
        root._weatherKey = r.key;
        var tempEl = document.getElementById('chWeatherTemp');
        if (tempEl) tempEl.textContent = r.now + '\u00b0';
        var condEl = document.getElementById('chWeatherCond');
        if (condEl) condEl.textContent = r.cond;
        var condIconEl = document.getElementById('chWeatherCondIcon');
        if (condIconEl) condIconEl.innerHTML = weatherIconSvg(r.kind);
        var hlEl = document.getElementById('chWeatherHL');
        if (hlEl) hlEl.textContent = 'Next 6m H:' + r.hi + '\u00b0 L:' + r.lo + '\u00b0';
        var hoursEl = document.getElementById('chWeatherHours');
        if (hoursEl) {
            var labels = ['Now', '+1m', '+2m', '+3m', '+4m', '+5m'];
            var hh = '';
            for (var i = 0; i < 6; i++) {
                var hk = cityWeatherKind(r.hourly[i]);
                hh += '<div class="ch-weather-hour"><span class="ch-weather-hour-label">' + labels[i] + '</span><span class="ch-weather-hour-icon">' + weatherIconSvg(hk) + '</span><span class="ch-weather-hour-temp">' + r.hourly[i] + '\u00b0</span></div>';
            }
            hoursEl.innerHTML = hh;
        }
        var daysEl = document.getElementById('chWeatherDays');
        if (daysEl) {
            var dh = '<div class="ch-weather-days-head"><div class="ch-weather-card-title">Estimated next 6 min</div><span class="ch-weather-card-sub">Temperature (\u00b0C) \u00b7 bar scale 0\u201350\u00b0C</span></div>';
            for (var j = 0; j < r.minutes.length; j++) {
                var mn = r.minutes[j];
                dh += '<div class="ch-weather-day"><span class="ch-weather-day-name">' + mn.label + '</span><span class="ch-weather-day-icon">' + weatherIconSvg(mn.kind) + '</span><span class="ch-weather-day-temp">' + mn.temp + '\u00b0</span><span class="ch-weather-day-bar"><i style="width:' + mn.pct + '%"></i></span></div>';
            }
            daysEl.innerHTML = dh;
        }
    }
    function cityPhoneSettingsToggle(key) {
        var s = loadSettings();
        s[key] = !s[key];
        saveSettings(s);
        updatePhoneSettingsUi();
        toast((s[key] ? 'On' : 'Off'), '#7dffb0');
    }
    function cityVenmoSetAccept(mode) {
        var s = loadSettings();
        s.venmoAccept = (mode === 'none' || mode === 'friends') ? mode : 'all';
        saveSettings(s);
        updatePhoneSettingsUi();
        updatePhoneVenmoSettingsUi();
        toast('Venmo: ' + s.venmoAccept, '#7dffb0');
    }
    function updatePhoneVenmoSettingsUi() {
        var s = loadSettings();
        var mode = s.venmoAccept || 'all';
        var msgs = (s.venmoMessages !== false);
        var allBtn = document.getElementById('chVenmoAcceptAllBtn');
        var noneBtn = document.getElementById('chVenmoDeclineAllBtn');
        var friendsBtn = document.getElementById('chVenmoFriendsBtn');
        if (allBtn) allBtn.classList.toggle('ch-job-take', mode === 'all');
        if (noneBtn) noneBtn.classList.toggle('ch-job-take', mode === 'none');
        if (friendsBtn) friendsBtn.classList.toggle('ch-job-take', mode === 'friends');
        var am = document.getElementById('chVenmoAcceptMsgBtn');
        var dm = document.getElementById('chVenmoDeclineMsgBtn');
        if (am) am.classList.toggle('ch-job-take', msgs);
        if (dm) dm.classList.toggle('ch-job-take', !msgs);
    }

    function cityWaAccept(mode) {
        var s = loadSettings();
        s.waAccept = (mode === 'none' || mode === 'friends') ? mode : 'all';
        saveSettings(s);
        updatePhoneSettingsUi();
        updatePhonePhoneSettingsUi();
        toast('Messages: ' + s.waAccept, '#7dffb0');
    }
    function cityWaSound(tone) {
        var s = loadSettings();
        s.waSound = (tone === 'chime' || tone === 'beep') ? tone : 'ding';
        saveSettings(s);
        updatePhonePhoneSettingsUi();
        toast('Sound: ' + s.waSound, '#7dffb0');
    }
    function cityWaTestSound() {
        var s = loadSettings();
        var tone = s.waSound || 'ding';
        var vol = 90;
        try { playAlertTone(tone, vol); } catch (e) {}
        toast('Playing ' + tone, '#7dffb0');
    }
    function updatePhonePhoneSettingsUi() {
        var s = loadSettings();
        var mode = s.waAccept || 'all';
        var allBtn = document.getElementById('chWaAcceptAllBtn');
        var noneBtn = document.getElementById('chWaDeclineAllBtn');
        var friendsBtn = document.getElementById('chWaFriendsBtn');
        if (allBtn) allBtn.classList.toggle('ch-job-take', mode === 'all');
        if (noneBtn) noneBtn.classList.toggle('ch-job-take', mode === 'none');
        if (friendsBtn) friendsBtn.classList.toggle('ch-job-take', mode === 'friends');
        var sound = s.waSound || 'ding';
        var dingBtn = document.getElementById('chWaSoundDingBtn');
        var chimeBtn = document.getElementById('chWaSoundChimeBtn');
        var beepBtn = document.getElementById('chWaSoundBeepBtn');
        if (dingBtn) dingBtn.classList.toggle('ch-job-take', sound === 'ding');
        if (chimeBtn) chimeBtn.classList.toggle('ch-job-take', sound === 'chime');
        if (beepBtn) beepBtn.classList.toggle('ch-job-take', sound === 'beep');
        var idxEl = document.getElementById('chPhoneWallpaperIndex');
        var s2 = loadSettings();
        var idx = s2.phoneWallpaper || 1;
        if (idxEl) idxEl.textContent = idx + '/50';
        var idxEl2 = document.getElementById('chPhoneWallpaperIndex2');
        if (idxEl2) idxEl2.textContent = idx + '/50';
    }

    function cityPhoneWallpaperPrev() {
        var s = loadSettings();
        var idx = (s.phoneWallpaper || 1) - 1;
        if (idx < 1) idx = 50;
        s.phoneWallpaper = idx;
        saveSettings(s);
        cityPhoneApplyWallpaper();
        updatePhonePhoneSettingsUi();
    }
    function cityPhoneWallpaperNext() {
        var s = loadSettings();
        var idx = (s.phoneWallpaper || 1) + 1;
        if (idx > 50) idx = 1;
        s.phoneWallpaper = idx;
        saveSettings(s);
        cityPhoneApplyWallpaper();
        updatePhonePhoneSettingsUi();
    }
    function cityPhoneApplyWallpaper() {
        var s = loadSettings();
        var idx = s.phoneWallpaper || 1;
        var scr = document.querySelector('.ch-phone-screen');
        if (scr) scr.style.backgroundImage = 'url("wallpapers/wallpaper' + idx + '.jpg")';
        var home = document.getElementById('chPhoneHome');
        if (home) home.style.backgroundImage = 'url("wallpapers/wallpaper' + idx + '.jpg")';
        var lock = document.getElementById('chPhoneLock');
        if (lock) lock.style.backgroundImage = 'url("wallpapers/wallpaper' + idx + '.jpg")';
        var wp = document.getElementById('chPhoneWallpaper');
        if (wp) wp.style.backgroundImage = 'url("wallpapers/wallpaper' + idx + '.jpg")';
        var idxEl = document.getElementById('chPhoneWallpaperIndex');
        if (idxEl) idxEl.textContent = idx + '/50';
        var idxEl2 = document.getElementById('chPhoneWallpaperIndex2');
        if (idxEl2) idxEl2.textContent = idx + '/50';
    }

    function cityVenmoSetMessages(on) {
        var s = loadSettings();
        s.venmoMessages = !!on;
        saveSettings(s);
        updatePhoneSettingsUi();
        updatePhoneVenmoSettingsUi();
        toast('Venmo messages: ' + (on ? 'accepted' : 'declined'), '#7dffb0');
    }
    function cityPhoneSettingsInfo(name) {
        toast(name + ' is not available in this build', '#ff6f91');
    }

    function updatePhoneAlertsUi() {
        var list = document.getElementById('chAlertsList');
        if (!list) return;
        var vol = alertSettings.volume;
        var muted = alertSettings.muted;
        var tone = alertSettings.tone;
        var html = '';
        html += '<div class="ch-job-card"><div class="ch-job-name">Volume</div><div class="ch-job-sub">' + vol + '%</div><div class="ch-job-row"><input type="range" min="0" max="100" value="' + vol + '" oninput="cityAlertVolume(this.value)" style="width:100%;"></div></div>';
        html += '<div class="ch-job-card"><div class="ch-job-name">Mute</div><div class="ch-job-sub">' + (muted ? 'Muted' : 'On') + '</div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertMute()">' + (muted ? 'UNMUTE' : 'MUTE') + '</button></div></div>';
        html += '<div class="ch-job-card"><div class="ch-job-name">Tone</div><div class="ch-job-sub">' + tone + '</div><div class="ch-job-row">' +
            '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTone(\'ding\')">DING</button>' +
            '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTone(\'chime\')">CHIME</button>' +
            '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTone(\'beep\')">BEEP</button>' +
        '</div></div>';
        html += '<div class="ch-job-card"><div class="ch-job-name">Test</div><div class="ch-job-sub">Play selected tone</div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityAlertTest()">TEST</button></div></div>';
        if (list._qh !== html) { list.innerHTML = html; list._qh = html; }
    }

    function cityPhoneJobRoute(kind) {
        if (kind === 'mission') {
            var m = S.mission;
            if (!m) return;
            setWaypointAt(m.x, m.y, m.title || 'Job');
        } else if (kind === 'heist' && S.heist) {
            var tp = heistTargetPoint();
            if (tp) setWaypointAt(tp.x, tp.y, tp.name || 'Bank job');
        }
        updatePhoneJobsUi();
    }

    /* The phone is a live city map. It is always centred on the player, so it
       re-centres itself as you drive or run. */
    function drawPhoneMap() {
        var cv = document.getElementById('chPhoneMap');
        if (!cv || !S.player) return;
        var rect = cv.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) return;
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
        if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
        var g = cv.getContext('2d');
        if (!g) return;
        var now = new Date();
        var timeText = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
        var clock = document.getElementById('chPhoneClock');
        if (clock) clock.textContent = timeText;
        var hClock = document.getElementById('chHomeClock');
        if (hClock) hClock.textContent = timeText;
        var hDate = document.getElementById('chHomeDate');
        if (hDate) hDate.textContent = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()] + ' \u00b7 ' + (now.getMonth() + 1) + '/' + now.getDate();
        var lClock = document.getElementById('chLockClock');
        if (lClock) lClock.textContent = timeText;
        var lDate = document.getElementById('chLockDate');
        if (lDate) lDate.textContent = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'][now.getDay()] + ', ' + (now.getMonth() + 1) + '/' + now.getDate();
        updatePhoneTaxiUi();
        updatePhoneJobsUi();
        updatePhoneGarageUi();
        updatePhoneSettingsUi();
        if (chPhoneApp === 'battery') updatePhoneBatteryUi();
        if (chPhoneApp === 'alerts') updatePhoneAlertsUi();
        if (chPhoneApp === 'display') updatePhoneDisplayUi();
        if (chPhoneApp === 'venmo') updatePhoneVenmoUi();
        if (chPhoneApp === 'venmosettings') updatePhoneVenmoSettingsUi();
        if (chPhoneApp === 'weather') updatePhoneWeatherUi();
        var batEl = document.getElementById('chPhoneBattery');
        if (batEl) { batEl.textContent = cityBattery + '%'; batEl.style.color = cityBattery <= 20 ? '#ff6f91' : ''; }
        cityPhoneUpdateBatteryState();
        var w = rect.width, h = rect.height;
        var px = playerX(), py = playerY();
        var range = CELL * 7;
        // fit the longer side so the tall screen is filled edge to edge
        var sc = Math.max(w, h) / (range * 2);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#0a2233';
        g.fillRect(0, 0, w, h);
        g.save();
        g.beginPath();
        g.rect(0, 0, w, h);
        g.clip();
        g.translate(w / 2, h / 2);
        g.scale(sc, sc);
        g.translate(-px, -py);
        g.save();
        traceIslandPath(g);
        g.strokeStyle = 'rgba(120,205,255,.32)';
        g.lineWidth = 1.6 / sc;
        g.stroke();
        g.restore();
        g.save();
        traceIslandPath(g);
        g.clip();
        g.fillStyle = '#0b1119';
        g.fillRect(px - range - CELL, py - range - CELL, (range + CELL) * 2, (range + CELL) * 2);

        // streets — blue reads as clear traffic
        g.strokeStyle = 'rgba(88,140,235,.2)';
        g.lineWidth = ROAD * 0.85;
        g.beginPath();
        var k0 = Math.floor((px - range) / CELL) - 1, k1 = Math.ceil((px + range) / CELL) + 1;
        var j0 = Math.floor((py - range) / CELL) - 1, j1 = Math.ceil((py + range) / CELL) + 1;
        for (var i = k0; i <= k1; i++) {
            var rx = (i + 0.5) * CELL;
            g.moveTo(rx, py - range);
            g.lineTo(rx, py + range);
        }
        for (var j = j0; j <= j1; j++) {
            var ry = (j + 0.5) * CELL;
            g.moveTo(px - range, ry);
            g.lineTo(px + range, ry);
        }
        g.stroke();

        // traffic: each road stretch is blue when clear, orange when busy, red when jammed
        var jam = {};
        var cci, car2, key2, lx2, ly2, onX2, onY2;
        for (cci = 0; cci < S.cars.length; cci++) {
            car2 = S.cars[cci];
            if (!car2 || car2.dead) continue;
            if (Math.abs(car2.x - px) > range || Math.abs(car2.y - py) > range) continue;
            lx2 = (Math.round(car2.x / CELL - 0.5) + 0.5) * CELL;
            ly2 = (Math.round(car2.y / CELL - 0.5) + 0.5) * CELL;
            onX2 = Math.abs(car2.x - lx2);
            onY2 = Math.abs(car2.y - ly2);
            if (onX2 > 30 && onY2 > 30) continue;   // parked off the road
            if (onX2 <= onY2) key2 = 'v' + Math.round(car2.x / CELL - 0.5) + ':' + Math.floor(car2.y / CELL);
            else key2 = 'h' + Math.round(car2.y / CELL - 0.5) + ':' + Math.floor(car2.x / CELL);
            jam[key2] = (jam[key2] || 0) + (Math.abs(car2.speed || 0) < 22 ? 2 : 1);
        }
        var segClear = [], segBusy = [], segJam = [];
        var vi2, vj2, dens;
        for (vi2 = k0; vi2 <= k1; vi2++) {
            var vlineX = (vi2 + 0.5) * CELL;
            for (vj2 = j0; vj2 <= j1; vj2++) {
                dens = jam['v' + vi2 + ':' + vj2] || 0;
                if (!dens) continue;
                var vArr = dens >= 4 ? segJam : (dens >= 2 ? segBusy : segClear);
                vArr.push(vlineX, (vj2 - 0.5) * CELL, vlineX, (vj2 + 0.5) * CELL);
            }
        }
        for (vj2 = j0; vj2 <= j1; vj2++) {
            var hlineY = (vj2 + 0.5) * CELL;
            for (vi2 = k0; vi2 <= k1; vi2++) {
                dens = jam['h' + vj2 + ':' + vi2] || 0;
                if (!dens) continue;
                var hArr = dens >= 4 ? segJam : (dens >= 2 ? segBusy : segClear);
                hArr.push((vi2 - 0.5) * CELL, hlineY, (vi2 + 0.5) * CELL, hlineY);
            }
        }
        function strokeSegs(arr, color) {
            if (!arr.length) return;
            g.strokeStyle = color;
            g.lineWidth = ROAD * 0.95;
            g.lineCap = 'round';
            g.beginPath();
            for (var si = 0; si < arr.length; si += 4) {
                g.moveTo(arr[si], arr[si + 1]);
                g.lineTo(arr[si + 2], arr[si + 3]);
            }
            g.stroke();
        }
        strokeSegs(segClear, '#4d8dff');
        strokeSegs(segBusy, '#ff9f4d');
        strokeSegs(segJam, '#ff4d63');
        g.lineCap = 'butt';

        // ring highways
        g.strokeStyle = 'rgba(255,224,150,.3)';
        g.lineWidth = ROAD * 1.8;
        [LOOP_R, BELT_R].forEach(function (r) {
            var e = (r + 1) * CELL;
            g.strokeRect(-e, -e, e * 2, e * 2);
        });

        // GPS route
        if (S.nav.points.length > 1) {
            var navColor = S.waypoint ? '#ffd166' : (S.mission && S.mission.stage === 'deliver' ? '#7dffb0' : '#5fe7ff');
            g.strokeStyle = hexRgba(navColor, 0.9);
            g.lineWidth = 2.2 / sc;
            var liveCtx = ctx;
            ctx = g;
            routePath(S.nav.points);
            g.stroke();
            ctx = liveCtx;
        }

        // current job / route target
        var m = S.mission;
        var goal = null;
        if (S.waypoint) goal = { x: S.waypoint.x, y: S.waypoint.y, color: '#ffd166' };
        else if (m && m.stage !== 'idle') goal = { x: m.x, y: m.y, color: m.stage === 'deliver' ? '#a8ffcb' : '#ffd166' };
        else if (m) goal = { x: S.phone.x, y: S.phone.y, color: '#ffd166' };
        if (goal) {
            g.fillStyle = goal.color;
            g.beginPath();
            g.arc(goal.x, goal.y, 5 / sc, 0, TAU);
            g.fill();
            g.strokeStyle = hexRgba(goal.color, 0.45);
            g.lineWidth = 1.6 / sc;
            g.beginPath();
            g.arc(goal.x, goal.y, 10 / sc, 0, TAU);
            g.stroke();
        }

        // other players in the public city
        if (cityMp.active) {
            for (var id in cityMp.remotes) {
                var rem = cityMp.remotes[id];
                if (!rem) continue;
                g.fillStyle = '#9feaff';
                g.beginPath();
                g.arc(rem.x, rem.y, 4 / sc, 0, TAU);
                g.fill();
            }
        }

        // police cars nearby
        for (var pci = 0; pci < S.cars.length; pci++) {
            var pc = S.cars[pci];
            if (!pc || pc.dead || pc.boat || pc.kind !== 'police') continue;
            if (Math.abs(pc.x - px) > range || Math.abs(pc.y - py) > range) continue;
            g.fillStyle = '#ff5a6e';
            g.beginPath();
            g.arc(pc.x, pc.y, 3.2 / sc, 0, TAU);
            g.fill();
            if (S.wanted >= 1) {
                g.strokeStyle = 'rgba(255,90,110,.5)';
                g.lineWidth = 1.4 / sc;
                g.beginPath();
                g.arc(pc.x, pc.y, 6 / sc, 0, TAU);
                g.stroke();
            }
        }

        // taxi route: to you while it is coming, to the destination while you ride
        var tAx = S.taxi;
        if (tAx && tAx.car && (tAx.state === 'coming' || tAx.state === 'riding')) {
            if (tAx.mapRoute && tAx.mapRoute.length > 1) {
                g.strokeStyle = 'rgba(240,201,63,.9)';
                g.lineWidth = 2 / sc;
                g.setLineDash([7 / sc, 6 / sc]);
                var liveCtx2 = ctx;
                ctx = g;
                routePath(tAx.mapRoute);
                g.stroke();
                ctx = liveCtx2;
                g.setLineDash([]);
            }
        }

        g.restore();
        g.restore();

        // you, always dead centre: a small blue dot with a white ring and a facing cone
        var pAng = (S.player.car && S.player.car.angle != null) ? S.player.car.angle : (S.player.angle || 0);
        g.save();
        g.translate(w / 2, h / 2);
        g.rotate(pAng);
        g.fillStyle = 'rgba(47,107,255,.32)';
        g.beginPath();
        g.moveTo(24, 0);
        g.lineTo(5, -7);
        g.lineTo(5, 7);
        g.closePath();
        g.fill();
        g.restore();
        g.fillStyle = '#2f6bff';
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(w / 2, h / 2, 5, 0, TAU);
        g.fill();
        g.stroke();

        // goal distance tag
        if (goal) {
            var gsx = w / 2 + (goal.x - px) * sc;
            var gsy = h / 2 + (goal.y - py) * sc;
            if (gsx > 16 && gsx < w - 16 && gsy > 52 && gsy < h - 16) {
                var gtxt = formatMeters(len(goal.x - px, goal.y - py));
                g.font = '800 6px ' + FONT;
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                var gtw = g.measureText(gtxt).width;
                var gtx = clamp(gsx, gtw / 2 + 3, w - gtw / 2 - 3);
                g.fillStyle = 'rgba(8,12,18,.8)';
                g.fillRect(gtx - gtw / 2 - 3, gsy + 11, gtw + 6, 10);
                g.fillStyle = goal.color;
                g.fillText(gtxt, gtx, gsy + 16.2);
                g.textAlign = 'left';
            }
        }

        // small compass
        g.save();
        g.translate(w - 17, 48);
        g.fillStyle = 'rgba(8,12,18,.72)';
        g.strokeStyle = 'rgba(160,215,255,.3)';
        g.lineWidth = 1;
        g.beginPath();
        g.arc(0, 0, 9, 0, TAU);
        g.fill();
        g.stroke();
        g.fillStyle = '#ff7d8c';
        g.beginPath();
        g.moveTo(0, -7);
        g.lineTo(3, -1.5);
        g.lineTo(-3, -1.5);
        g.closePath();
        g.fill();
        g.fillStyle = '#eaf4ff';
        g.font = '800 6px ' + FONT;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('N', 0, 3);
        g.restore();

        // named buildings and places in view
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.font = '700 6px ' + FONT;
        var cands = [], lbi, poi;
        for (lbi = 0; lbi < S.pois.length; lbi++) {
            poi = S.pois[lbi];
            var sx = w / 2 + (poi.x - px) * sc;
            var sy = h / 2 + (poi.y - py) * sc;
            if (sx < 4 || sx > w - 4 || sy < 26 || sy > h - 4) continue;
            cands.push({ n: poi.name, x: sx, y: sy, d: len(poi.x - px, poi.y - py) });
        }
        cands.sort(function (a, b) { return a.d - b.d; });
        var placed = [];
        for (lbi = 0; lbi < cands.length && placed.length < 6; lbi++) {
            var lb = cands[lbi];
            var tw2 = g.measureText(lb.n).width;
            var lx3 = clamp(lb.x + 4, 3, Math.max(3, w - tw2 - 3));
            var ly3 = clamp(lb.y - 4, 26, h - 6);
            var clash = false;
            for (var pi2 = 0; pi2 < placed.length; pi2++) {
                var pb = placed[pi2];
                if (Math.abs(pb.x - lx3) < (pb.w + tw2) / 2 + 6 && Math.abs(pb.y - ly3) < 9) { clash = true; break; }
            }
            if (clash) continue;
            placed.push({ x: lx3, y: ly3, w: tw2 });
            g.fillStyle = 'rgba(8,12,18,.72)';
            g.fillRect(lx3 - 2, ly3 - 4, tw2 + 4, 9);
            g.fillStyle = '#ffd9e4';
            g.fillText(lb.n, lx3, ly3);
        }

        // the hired taxi, drawn as a little car on the map
        if (tAx && tAx.car) {
            var tsx = w / 2 + (tAx.car.x - px) * sc;
            var tsy = h / 2 + (tAx.car.y - py) * sc;
            if (tsx > -30 && tsx < w + 30 && tsy > 0 && tsy < h) {
                // keep the cab clear of the taxi sheet along the bottom
                var csx = clamp(tsx, 14, w - 14);
                var csy = clamp(tsy, 34, h - Math.min(h * 0.3, 96));
                drawPhoneTaxiSprite(g, csx, csy, tAx.car.angle, 18);
                var tLabel = tAx.state === 'riding' ? 'YOUR TAXI' : 'TAXI ' + formatMeters(len(tAx.car.x - px, tAx.car.y - py));
                g.font = '800 6px ' + FONT;
                g.textAlign = 'center';
                var tw3 = g.measureText(tLabel).width;
                var lx4 = clamp(csx, tw3 / 2 + 3, w - tw3 / 2 - 3);
                g.fillStyle = 'rgba(8,12,18,.78)';
                g.fillRect(lx4 - tw3 / 2 - 2, csy - 22, tw3 + 4, 9);
                g.fillStyle = '#ffe9a8';
                g.fillText(tLabel, lx4, csy - 17.5);
                g.textAlign = 'left';
            }
        }

        // other players' shared taxis on the map
        if (cityMp.active) {
            Object.keys(cityMp.remotes).forEach(function (id) {
                var r = cityMp.remotes[id];
                if (!r || r.mode !== 'city' || !r.taxi) return;
                var ct = r.taxi;
                if ((ct.people || 1) < 2) return;
                var csx2 = w / 2 + (ct.x - px) * sc;
                var csy2 = h / 2 + (ct.y - py) * sc;
                if (csx2 < -30 || csx2 > w + 30 || csy2 < 0 || csy2 > h) return;
                var cxs = clamp(csx2, 14, w - 14);
                var cys = clamp(csy2, 34, h - Math.min(h * 0.3, 96));
                drawPhoneTaxiSprite(g, cxs, cys, ct.angle || 0, 14);
                var free2 = Math.max(0, ct.seats - ct.riders);
                var cLabel = free2 > 0 ? ('TAXI ' + free2 + ' FREE') : 'TAXI FULL';
                g.font = '800 6px ' + FONT;
                g.textAlign = 'center';
                var tw4 = g.measureText(cLabel).width;
                var lx5 = clamp(cxs, tw4 / 2 + 3, w - tw4 / 2 - 3);
                g.fillStyle = 'rgba(8,12,18,.78)';
                g.fillRect(lx5 - tw4 / 2 - 2, cys - 18, tw4 + 4, 9);
                g.fillStyle = free2 > 0 ? '#a8ffcb' : '#ff9aa8';
                g.fillText(cLabel, lx5, cys - 13.5);
                g.textAlign = 'left';
            });
        }

        // centre reticle
        g.strokeStyle = 'rgba(255,190,220,.4)';
        g.lineWidth = 1;
        g.beginPath();
        g.arc(w / 2, h / 2, 14, 0, TAU);
        g.stroke();
    }

    function cityPhoneEnsureDeadOverlay() {
        var scr = document.querySelector('.ch-phone-screen');
        if (!scr || document.getElementById('chPhoneDead')) return;
        var d = document.createElement('div');
        d.id = 'chPhoneDead';
        d.className = 'ch-phone-dead';
        d.innerHTML = '<div class="ch-phone-dead-text">0%<br>Charge to use</div>';
        scr.appendChild(d);
    }
    function cityPhoneUpdateBatteryState() {
        cityPhoneEnsureDeadOverlay();
        var d = document.getElementById('chPhoneDead');
        if (d) d.classList.toggle('is-on', cityBattery <= 0);
    }
    function cityTogglePhone(force) {
        if (!S.player || !S.player.phoneModel) { toast('Buy a phone first', '#ff9aa8'); return; }
        var next = (typeof force === 'boolean') ? force : !chPhoneOpen;
        // a manual toggle means the player is using the phone — don't auto-close it
        if (typeof force !== 'boolean') chPhoneUserTouched = true;
        chPhoneOpen = next;
        var el = document.getElementById('chPhone');
        if (el) {
            el.classList.toggle('is-on', next);
            el.classList.toggle('is-iphone13', !!(S.player && S.player.phoneModel === 'iphone13'));
            applyPhoneCase();
            el.setAttribute('aria-hidden', next ? 'false' : 'true');
            applyDisplaySettings();
            if (next && !el._hapticBound) {
                el._hapticBound = true;
                el.addEventListener('pointerdown', function () { if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} }, { passive: true });
            }
        }
        var btn = document.getElementById('chPhoneBtn');
        if (btn) btn.classList.toggle('is-on', next);
        if (next) { cityPhoneSetApp('home'); cityPhoneUpdateBatteryState(); cityPhoneApplyWallpaper(); cityPhonePowerApply(); }
    }
    function cityPhonePowerToggle() {
        var wasLocked = phoneLocked;
        phoneLocked = !phoneLocked;
        phonePoweredOff = phoneLocked;
        if (wasLocked && !phoneLocked) {
            var lockEl = document.getElementById('chPhoneLock');
            var homeEl = document.getElementById('chPhoneHome');
            if (homeEl) homeEl.classList.add('is-on');
            if (homeEl && homeEl.animate) {
                homeEl.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' });
            }
            if (lockEl && lockEl.animate) {
                var outAnim = lockEl.animate([{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(-10px) scale(1.03)' }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' });
                outAnim.onfinish = function() {
                    if (!phoneLocked) {
                        lockEl.classList.remove('is-on');
                        lockEl.style.transform = ''; lockEl.style.opacity = '';
                    }
                    try { outAnim.cancel(); } catch (e) {}
                };
            } else if (lockEl) lockEl.classList.remove('is-on');
            cityPhonePowerApply();
            return;
        }
        if (chPhoneApp !== 'home') {
            chPhoneApp = 'home';
            chPhoneClosing = false;
            cityPhoneSetApp('home');
        }
        var lockReset = document.getElementById('chPhoneLock');
        if (lockReset && lockReset.getAnimations) {
            lockReset.getAnimations().forEach(function(a) { try { a.cancel(); } catch (e) {} });
            lockReset.style.opacity = ''; lockReset.style.transform = '';
        }
        cityPhoneLockApply();
        cityPhonePowerApply();
    }
    function cityPhoneLockApply() {
        var lock = document.getElementById('chPhoneLock');
        var home = document.getElementById('chPhoneHome');
        if (lock) lock.classList.toggle('is-on', phoneLocked);
        if (home) home.classList.toggle('is-on', !phoneLocked && chPhoneApp === 'home');
    }
    function cityPhonePowerApply() {
        var el = document.getElementById('chPhoneBlackout');
        var phone = document.getElementById('chPhone');
        if (el) el.classList.toggle('is-on', phonePoweredOff);
        if (phone) phone.classList.toggle('is-powered-off', phonePoweredOff);
    }

    /* Drag the handset anywhere on screen: hold the glass and move it. */
    function chPhoneApplyTransform() {
        var el = document.getElementById('chPhone');
        if (!el) return;
        el.style.setProperty('--phone-tx', Math.round(chPhoneOff.x) + 'px');
        el.style.setProperty('--phone-ty', Math.round(chPhoneOff.y) + 'px');
        el.style.setProperty('--phone-scale', String(cityDisplaySize / 100));
        el.style.transformOrigin = 'center center';
        var filter = 'brightness(' + (cityDisplayBrightness / 100) + ')';
        if (cityLowPower) filter += ' brightness(0.55)';
        el.style.filter = filter;
    }
    function chPhoneApplyOffset() { chPhoneApplyTransform(); }

    function chPhoneResetOffset() {
        chPhoneOff.x = 0; chPhoneOff.y = 0;
        chPhoneDrag = null;
        chPhoneApplyOffset();
    }

    function chPhonePointerDown(e) {
        if (!chPhoneOpen) return;
        var el = document.getElementById('chPhone');
        if (!el) return;
        var t = e.target;
        if (t && t.closest && t.closest('button,input,textarea,select,.ch-phone-search,.ch-taxi-actions,.ch-taxi-confirm,.ch-phone-island')) return;
        var stageEl = document.getElementById('chStage') || el.parentElement;
        var r = el.getBoundingClientRect();
        var sr = stageEl ? stageEl.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
        chPhoneDrag = {
            id: e.pointerId, x: e.clientX, y: e.clientY,
            left: r.left, top: r.top, w: r.width, h: r.height,
            sr: sr, baseX: chPhoneOff.x, baseY: chPhoneOff.y
        };
        el.classList.add('is-dragging');
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
    }

    function chPhonePointerMove(e) {
        if (!chPhoneDrag || e.pointerId !== chPhoneDrag.id) return;
        var d = chPhoneDrag;
        var nx = d.left + (e.clientX - d.x);
        var ny = d.top + (e.clientY - d.y);
        nx = clamp(nx, d.sr.left + 4, Math.max(d.sr.left + 4, d.sr.right - d.w - 4));
        ny = clamp(ny, d.sr.top + 4, Math.max(d.sr.top + 4, d.sr.bottom - d.h - 4));
        chPhoneOff.x = d.baseX + (nx - d.left);
        chPhoneOff.y = d.baseY + (ny - d.top);
        chPhoneApplyOffset();
        e.preventDefault();
    }

    function chPhonePointerUp(e) {
        if (!chPhoneDrag || (e.pointerId != null && e.pointerId !== chPhoneDrag.id)) return;
        chPhoneDrag = null;
        var el = document.getElementById('chPhone');
        if (el) {
            el.classList.remove('is-dragging');
            try {
                if (e.pointerId != null) el.releasePointerCapture(e.pointerId);
            } catch (err) {}
        }
    }

    function bindPhoneDrag() {
        var el = document.getElementById('chPhone');
        if (!el || el.dataset.chDrag === '1') return;
        el.dataset.chDrag = '1';
        el.addEventListener('pointerdown', chPhonePointerDown);
        el.addEventListener('pointermove', chPhonePointerMove);
        el.addEventListener('pointerup', chPhonePointerUp);
        el.addEventListener('pointercancel', chPhonePointerUp);
    }

    /* ------------------------- taxi service ------------------------- */

    var TAXI_NAMES = ['Maya', 'Andre', 'Sofia', 'Marcus', 'Priya', 'Diego', 'Nadia', 'Ezra', 'Lena', 'Kofi', 'Rosa', 'Tariq', 'Ines', 'Boris', 'Yara', 'Hugo', 'Mei', 'Oskar', 'Fatima', 'Nico', 'Aisha', 'Pavel', 'Lucia', 'Ramon', 'Zoe', 'Amir', 'Greta', 'Jonas', 'Selma', 'Victor', 'Noor', 'Felix'];
    var TAXI_COMPANIES = ['Sakura Cab', 'Yamanote Line', 'Night Owl Cab', 'Shuto Cars', 'Sunset Taxi', 'Beltway Kanko'];
    
    /* ------------------------- Story Mode ------------------------- */
    var STORY_LINES = [
        'You wake up in a cheap motel, a burner phone ringing in your pocket. Your contact said the job would be at the old pier, but who knows what you\'ll find in Vespera.',
        'The city hums with secrets. Every building has a story, every street hides a deal. You\'ve got skills, but Vespera doesn\'t give second chances.',
        'They say the Mizuho Bank job was the last of its kind. They’re wrong. The money is still out there, buried in warehouse districts you shouldn\'t visit after dark.',
        'Your heat is up. Cops, rivals, now the city itself. One wrong move and you\'re another name on the wall at Vespera Police jail.',
        'There’s a way out. A car you haven\'t driven, a route you haven\'t taken. In Vespera, survival isn\'t about being the best—it\'s about being the last one standing.',
        'The story you choose right now will determine how this city remembers you. Good ending, bad ending, or something in between.'
    ];
    
    var storyMode = {
        active: false,
        chapter: 1,
        choices: [],
        karma: 0,
        endings: {
            survivor: 0,   // stealth/quiet approach
            racer: 0,      // speed/high chaos
            kingpin: 0     // money/dominance
        },
        checkpoints: []
    };

    // 70-150 drivers are on shift every time you join, each with their own car and plate.
    function makeTaxiFleet() {
        var count = 70 + Math.floor(Math.random() * 81);
        var drivers = [];
        for (var i = 0; i < count; i++) {
            var first = TAXI_NAMES[Math.floor(Math.random() * TAXI_NAMES.length)];
            drivers.push({
                name: first + ' ' + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + '.',
                company: TAXI_COMPANIES[i % TAXI_COMPANIES.length],
                plate: 'NV-' + (100 + Math.floor(Math.random() * 900)),
                skill: 0.88 + Math.random() * 0.12
            });
        }
        return { drivers: drivers, count: count };
    }

    function formatMeters(d) {
        d = Math.max(0, d || 0);
        if (d < 950) return Math.round(d) + ' m';
        return (d / 1000).toFixed(1) + ' km';
    }

    function taxiFareFor(meters) {
        // one yen per ten metres, rounded to the nearest yen (1 yen per 10 km) — inflated 160x
        return y(Math.round(Math.max(0, meters) * 0.0001 * 100) / 100);
    }

    function cityTaxiCancel() {
        var t = S.taxi;
        if (!t) return;
        if (t.state === 'riding') { toast('Ask the driver to pull over first', '#ff9d5c'); return; }
        if (t.state === 'searching' || t.state === 'coming' || t.state === 'waiting') {
            var fee = 0;
            if (t.priority || t.class === 'luxury' || t.class === 'van') {
                var base = 0;
                if (t.priority) base += y(10);
                if (t.class === 'luxury') base += y(8);
                else if (t.class === 'van') base += y(4);
                fee = Math.ceil(base * 0.10);
            }
            if (fee > 0) {
                var p = S.player;
                if (p && p.cash >= fee) {
                    p.cash = Math.round((p.cash - fee) * 100) / 100;
                    toast('Cancelled \u00b7 10% fee \u00a5' + fee.toFixed(2), '#ff9d5c');
                } else {
                    toast('Cancelled \u00b7 fee \u00a5' + fee.toFixed(2) + ' (waived \u2014 insufficient yen)', '#9feaff');
                }
            } else {
                toast('Taxi cancelled', '#9feaff');
            }
        }
        if (t.car) t.car.remove = true;
        S.taxi = null;
        updatePhoneTaxiUi();
    }

    var taxiDraft = null;

    var TAXI_CHAT = {
        start: [
            'Buckle up. We will take the quiet streets.',
            'You look like you have had a day. Sit back.',
            'Nice night for a ride. Smells like rain.',
            'I know a shortcut. Everyone says that, but I mean it.'
        ],
        ride: [
            'This city changes every block. You blink, another tower.',
            'See that corner? Used to be a diner. Now it is a parking lot.',
            'Everybody in Vespera is running from something.',
            'If the light is yellow, that means go. Legally, I mean.',
            'My cousin drives the night bus. Slower than me, better stories.',
            'The casino strip looks better from a distance. Everything does.',
            'I have been driving this cab for eleven years. Same city, new skyline.',
            'If you need a place to eat, avoid the pier. Trust me.',
            'Rain tomorrow. The whole city drives like it has never seen water.'
        ],
        wanted: [
            'You have got heat on you. I can lose them, but it costs extra.',
            'Keep your head down. The cops know my plate.',
            'I am not stopping for any blue lights. Hold on.'
        ],
        near: [
            'This is you. Watch the curb on the way out.',
            'Almost there. Try not to leave anything on the seat.',
            'Your stop is just ahead.'
        ],
        thanks: [
            'Thanks for riding. Tip your driver, or do not.',
            'Stay out of trouble. Or do not. I am not your dad.',
            'Take care out there.'
        ],
        priority: [
            'You paid for priority, so we are not stopping for anybody.',
            'Priority ride. That means I drive like I mean it.'
        ],
        waiting: [
            'Your friends coming, or are we leaving?',
            'I can wait, but the meter is already running in my head.'
        ]
    };

    function taxiPickLine(t, key) {
        var pool = TAXI_CHAT[key] || TAXI_CHAT.ride;
        var line = pool[Math.floor(Math.random() * pool.length) % pool.length];
        if (pool.length > 1 && line === t.lastLine) {
            line = pool[(pool.indexOf(line) + 1) % pool.length];
        }
        t.lastLine = line;
        return line;
    }

    function taxiSay(t, key) {
        if (!t || !t.driver) return;
        var first = String(t.driver.name || 'Driver').split(' ')[0];
        toast(first + ': \u201c' + taxiPickLine(t, key) + '\u201d', '#ffd166');
    }

    function taxiPeopleLabel(n) {
        return n === 1 ? '1 person' : n + ' people';
    }

    // Opening the confirm sheet: the ride is not booked until Start ride is pressed.
    function cityTaxiHail(poi) {
        if (!S.player || !S.started) return;
        var dest = poi;
        if (!dest) {
            var best = null, bd = Infinity;
            for (var i = 0; i < S.pois.length; i++) {
                var d = len(S.pois[i].x - playerX(), S.pois[i].y - playerY());
                if (d < bd) { bd = d; best = S.pois[i]; }
            }
            dest = best;
        }
        if (!dest) { toast('Nowhere to go to', '#9fb3c8'); return; }
        if (S.taxi && S.taxi.state === 'riding') { toast('Already on a trip', '#ffd166'); return; }
        if (S.ambulance && S.ambulance.state === 'riding') { toast('Already on a trip', '#ffd166'); return; }
        taxiDraft = { x: dest.x, y: dest.y, name: dest.name, people: 1, priority: false, class: 'standard' };
        cityPhoneSearch(false);
        renderTaxiConfirm();
        var panel = document.getElementById('chTaxiConfirm');
        if (panel) { panel.classList.add('is-on'); panel.setAttribute('aria-hidden', 'false'); }
        updatePhoneTaxiUi();
    }

    function renderTaxiConfirm() {
        var d = taxiDraft;
        if (!d) return;
        var forEl = document.getElementById('chConfirmFor');
        var peopleEl = document.getElementById('chConfirmPeople');
        var destEl = document.getElementById('chConfirmDest');
        var pr = document.getElementById('chConfirmPriority');
        var sv = document.getElementById('chConfirmSaver');
        var sc = document.getElementById('chConfirmClass');
        var max = d.class === 'van' ? 6 : 4;
        if (forEl) forEl.textContent = taxiPeopleLabel(d.people) + (d.class === 'van' ? ' · 6 seats' : ' · 4 seats');
        if (peopleEl) peopleEl.textContent = String(d.people);
        if (destEl) destEl.textContent = 'To ' + d.name;
        if (pr) {
            pr.classList.toggle('is-on', !!d.priority);
            pr.setAttribute('aria-checked', d.priority ? 'true' : 'false');
        }
        if (sv) {
            sv.classList.toggle('is-on', !d.priority);
            sv.setAttribute('aria-checked', !d.priority ? 'true' : 'false');
        }
        // class chips
        ['standard','luxury','van','heli'].forEach(function(c){
            var btn = document.getElementById('chTaxiClass-' + c);
            if (btn) {
                btn.classList.toggle('is-on', d.class === c);
                btn.setAttribute('aria-checked', d.class === c ? 'true' : 'false');
            }
        });
    }

    function cityTaxiPeople(delta) {
        if (!taxiDraft) return;
        var max = taxiDraft.class === 'van' ? 6 : 4;
        taxiDraft.people = clamp(Math.round(taxiDraft.people + delta), 1, max);
        renderTaxiConfirm();
    }

    function cityTaxiSetClass(cls) {
        if (!taxiDraft) return;
        taxiDraft.class = cls;
        if (cls === 'van' && taxiDraft.people > 6) taxiDraft.people = 6;
        else if (cls !== 'van' && taxiDraft.people > 4) taxiDraft.people = 4;
        renderTaxiConfirm();
    }

    function cityTaxiSetPriority(on) {
        if (!taxiDraft) return;
        taxiDraft.priority = !!on;
        renderTaxiConfirm();
    }

    function cityTaxiConfirmBack() {
        var panel = document.getElementById('chTaxiConfirm');
        if (panel) { panel.classList.remove('is-on'); panel.setAttribute('aria-hidden', 'true'); }
        taxiDraft = null;
        cityPhoneSearch(true);
    }

    function cityTaxiBegin() {
        if (!taxiDraft || !S.player || !S.started) return;
        var draft = taxiDraft;
        var fleet = S.taxiFleet;
        if (!fleet || !fleet.drivers.length) { toast('No taxis on shift', '#ff9d5c'); return; }
        if (S.ambulance && S.ambulance.state !== 'done') { toast('Ambulance is on the way', '#ffd166'); return; }
        if (S.taxi) {
            if (S.taxi.state === 'riding') { toast('Already on a trip', '#ffd166'); return; }
            if (S.taxi.car) S.taxi.car.remove = true;
            S.taxi = null;
        }
        var driver = fleet.drivers[Math.floor(Math.random() * fleet.drivers.length)];
        var priority = !!draft.priority;
        var cls = draft.class || 'standard';
        var classSurcharge = cls === 'luxury' ? y(8) : cls === 'van' ? y(4) : 0;
        // Super taxi gets 10x speed multiplier for cruise control
        var classCruiseMult = cls === 'van' ? 0.82 : cls === 'luxury' ? 0.96 : 0.9;
        var fareMult = cls === 'heli' ? 1.5 : 1;
        var isStoryTaxi = cls === 'story';
        if (isStoryTaxi) {
            classSurcharge = y(15);
            classCruiseMult = 1.0;
        }
        S.taxi = {
            state: 'searching', car: null, driver: driver,
            dest: { x: draft.x, y: draft.y, name: draft.name },
            people: draft.people, priority: priority, class: cls,
            surcharge: priority ? y(10) : 0, classSurcharge: classSurcharge, fareMult: fareMult,
            // saver hunts the fleet for a while; priority jumps the queue
            dispatchT: priority ? rnd(2.5, 5) : rnd(10, 25),
            route: [], idx: 1,
            cruise: cls === 'heli' ? 375 * 4.47 : (priority ? 555 + driver.skill * 90 : 430 + driver.skill * 90) * classCruiseMult,
            trip: 0, fare: 0, waitT: 0, parkT: 0,
            talkT: 1.8, saidStart: false, nearSaid: false, lastLine: '',
            retargetT: 0.8, chaseCd: 0, routeGoalX: playerX(), routeGoalY: playerY(), uiT: 0,
            isStory: isStoryTaxi
        };
        taxiDraft = null;
        var panel = document.getElementById('chTaxiConfirm');
        if (panel) { panel.classList.remove('is-on'); panel.setAttribute('aria-hidden', 'true'); }
        toast(cls === 'heli' ? (priority ? 'Priority helicopter requested \u00b7 finding a pilot' : 'Finding a helicopter near you\u2026') : (priority ? 'Priority taxi requested \u00b7 finding a driver' : 'Finding a taxi near you\u2026'), '#ffd166');
        updatePhoneTaxiUi();
    }

    function cityTaxiSpawn(t) {
        var a = nodeAt(playerX(), playerY());
        var axis = Math.random() < 0.5 ? 'h' : 'v';
        var off = (t.priority ? 1 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 4)) * (Math.random() < 0.5 ? -1 : 1);
        var ni = a.i + (axis === 'h' ? off : Math.floor(Math.random() * 5) - 2);
        var nj = a.j + (axis === 'v' ? off : Math.floor(Math.random() * 5) - 2);
        ni = clamp(ni, -GRID + 1, GRID - 1);
        nj = clamp(nj, -GRID + 1, GRID - 1);
        var start = nodePoint(ni, nj);
        var cls = t.class || 'standard';
        var car;
        if (cls === 'heli') {
            car = addHeli(start.x, start.y, 0, 'taxi');
            car.kind = 'taxi';
        } else {
            var carColor = cls === 'luxury' ? '#1a1a2e' : cls === 'van' ? '#e8c450' : '#e7c84f';
            var carW = cls === 'van' ? 56 : 48;
            var carH = cls === 'van' ? 28 : 24;
            car = addCar(start.x, start.y, 0, carColor, 'taxi');
            car.style = 'taxi';
            car.h = carH; car.w = carW; // super car has sports car proportions
        }
        if (cls === 'story') {
            car.h = 22; car.w = 44; // sports car
            car.maxFwd = 480; // normal speed - story mode focuses on narrative
            car.accel = 350;
            car.turnRate = 2.0;
            car.brakeDecel = 700;
            car.color = '#e7c84f'; // gold-ish for story mode
        }
        car.class = cls;
        car.angle = Math.atan2(playerY() - start.y, playerX() - start.x);
        t.car = car;
        t.state = 'coming';
        t.route = cls === 'heli' ? [] : computeRoute(start.x, start.y, playerX(), playerY());
        t.idx = 1;
        t.routeGoalX = playerX();
        t.routeGoalY = playerY();
        t.retargetT = 0.8;
        toast((cls === 'heli' ? 'Helicopter booked' : 'Taxi booked') + ' \u00b7 ' + t.driver.name + ' \u00b7 ' + formatMeters(len(car.x - playerX(), car.y - playerY())) + ' away', '#ffd166');
        updatePhoneTaxiUi();
    }

    // The host can leave the pickup with fewer riders than selected.
    function cityTaxiGoNow() {
        var t = S.taxi;
        if (!t || t.state !== 'waiting') return;
        taxiBoard();
    }

    function taxiArrive() {
        var t = S.taxi;
        if (!t || !t.car) return;
        t.car.speed = 0; t.car.vx = 0; t.car.vy = 0;
        if (t.state === 'coming') {
            t.state = 'waiting';
            var groupWait = t.people > 1 && cityMp.active;
            t.waitT = groupWait ? 90 : 1.1;
            if (groupWait) {
                toast('Taxi here \u00b7 waiting for your riders', '#ffd166');
            } else {
                toast('Your taxi is here \u00b7 ' + t.driver.name, '#ffd166');
            }
            vib(30);
            updatePhoneTaxiUi();
        } else if (t.state === 'riding') {
            taxiDropOff();
        }
    }

    function taxiBoard() {
        var t = S.taxi, p = S.player;
        if (!t || !t.car || !p) return;
        p.car = t.car;
        p.x = t.car.x; p.y = t.car.y;
        t.state = 'riding';
        t.trip = 0;
        t.route = computeRoute(t.car.x, t.car.y, t.dest.x, t.dest.y);
        t.idx = 1;
        t.talkT = 1.8;
        t.saidStart = false;
        t.nearSaid = false;
        playSfx('door', 0.5, 1.02, 0.6);
        if (t.class === 'luxury') {
            // bodyguards / valets appear briefly around the limo
            for (var i = 0; i < 2; i++) {
                var ang = t.car.angle + (i === 0 ? -1.1 : 1.1);
                var px = t.car.x + Math.cos(ang) * 32;
                var py = t.car.y + Math.sin(ang) * 32;
                addPed(px, py, 'suit', 1.8);
            }
        }
        var group = t.people > 1 ? ' \u00b7 ' + taxiPeopleLabel(t.people) : '';
        toast('On board' + group + ' \u00b7 heading to ' + t.dest.name, '#7dffb0');
        updatePhoneTaxiUi();
    }

    function taxiDropOff() {
        var t = S.taxi, p = S.player;
        if (!t || !t.car || !p) return;
        var car = t.car;
        car.speed = 0; car.vx = 0; car.vy = 0;
        var meters = Math.round(t.trip);
        var surcharge = t.priority ? y(10) : 0;
        var classSurcharge = t.classSurcharge || (t.class === 'luxury' ? y(8) : t.class === 'van' ? y(4) : 0);
        var fareMult = t.fareMult || (t.class === 'heli' ? 1.5 : 1);
        var fare = Math.min((taxiFareFor(meters) + surcharge + classSurcharge) * fareMult, Math.max(0, p.cash));
        p.cash = Math.round((p.cash - fare) * 100) / 100;
        p.car = null;
        p.x = car.x + 32; p.y = car.y + 28;
        var fixed = pushCircle(p.x, p.y, 11);
        p.x = fixed.x; p.y = fixed.y;
        t.state = 'paid';
        t.fare = fare;
        t.parkT = 16;
        t.route = [];
        playSfx('door', 0.5, 0.98, 0.6);
        var extra = [];
        if (surcharge) extra.push('priority +\u00a5' + y(10));
        if (classSurcharge) extra.push((t.class === 'luxury' ? 'luxury +\u00a5' + y(8) : 'van +\u00a5' + y(4)));
        if (t.class === 'heli') extra.push('helicopter +50%');
        toast('Fare \u00a5' + fare.toFixed(2) + (extra.length ? ' \u00b7 ' + extra.join(' \u00b7 ') : '') + ' \u00b7 ' + formatMeters(meters), '#7dffb0');
        updatePhoneTaxiUi();
    }

    function updateTaxi(dt) {
        var t = S.taxi;
        if (!t) return;
        if (t.state === 'searching') {
            t.dispatchT -= dt;
            t.uiT = (t.uiT || 0) - dt;
            if (t.uiT <= 0) { t.uiT = 0.5; updatePhoneTaxiUi(); }
            if (t.dispatchT <= 0) cityTaxiSpawn(t);
            return;
        }
        var car = t.car;
        if (!car) return;
        if (t.state === 'paid') {
            t.parkT -= dt;
            if (t.parkT <= 0) { car.remove = true; S.taxi = null; updatePhoneTaxiUi(); }
            return;
        }
        if (t.state === 'waiting') {
            t.waitT -= dt;
            car.speed = 0; car.vx = 0; car.vy = 0;
            var groupWait = t.people > 1 && cityMp.active;
            if (groupWait) {
                var need = Math.max(1, t.people - 1);
                var have = cityMpRideCount(cityMp.id);
                t.uiT = (t.uiT || 0) - dt;
                if (t.uiT <= 0) { t.uiT = 0.4; updatePhoneTaxiUi(); }
                if (have >= need) { taxiBoard(); return; }
                if (t.waitT <= 0) { taxiBoard(); return; }
                return;
            }
            if (t.waitT <= 0) taxiBoard();
            return;
        }
        if (t.state !== 'coming' && t.state !== 'riding') return;

        if (t.class === 'heli') {
            var hgx = t.state === 'riding' ? t.dest.x : playerX();
            var hgy = t.state === 'riding' ? t.dest.y : playerY();
            var hgd = len(hgx - car.x, hgy - car.y);
            if (t.state === 'coming' && hgd < 95) { taxiArrive(); return; }
            if (t.state === 'riding' && hgd < 120) { taxiArrive(); return; }
            var hWant = Math.atan2(hgy - car.y, hgx - car.x);
            var hDiff = norm(hWant - car.angle);
            var hTurn = 2.6 * (t.driver.skill || 0.95);
            car.angle = norm(car.angle + clamp(hDiff, -hTurn * dt, hTurn * dt));
            var hCap = t.cruise * clamp(1 - Math.abs(hDiff) * 0.45, 0.35, 1);
            car.speed += (hCap - car.speed) * Math.min(1, dt * 1.8);
            car.vx = Math.cos(car.angle) * car.speed;
            car.vy = Math.sin(car.angle) * car.speed;
            car.x += car.vx * dt;
            car.y += car.vy * dt;
            car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
            car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
            car.rotor = (car.rotor || 0) + dt * 26;
            if (t.state === 'riding') {
                t.trip += car.speed * dt;
                S.player.x = car.x; S.player.y = car.y;
                S.player.aim = car.angle;
                t.talkT -= dt;
                if (t.talkT <= 0) {
                    if (!t.saidStart) { t.saidStart = true; taxiSay(t, t.priority ? 'priority' : 'start'); }
                    else taxiSay(t, 'ride');
                    t.talkT = rnd(9, 15);
                }
            }
            return;
        }

        // keep a light phone-map route for the cab; only while the phone is up
        if (chPhoneOpen && t.class !== 'heli') {
            t.mapT = (t.mapT || 0) - dt;
            if (t.mapT <= 0) {
                t.mapT = 0.5;
                var mapGoal = t.state === 'riding' ? t.dest : { x: playerX(), y: playerY() };
                t.mapRoute = computeRoute(car.x, car.y, mapGoal.x, mapGoal.y);
            }
        }
        if (t.state === 'coming') {
            // Normal taxi behavior - chasing is allowed for regular taxis
            var shouldChase = true;
            if (len(playerX() - car.x, playerY() - car.y) < 95) { taxiArrive(); return; }
            t.retargetT -= dt;
            t.chaseCd = Math.max(0, (t.chaseCd || 0) - dt);
            if (t.retargetT <= 0) {
                t.retargetT = shouldChase ? 0.9 : 2.0;
                if (len(playerX() - car.x, playerY() - car.y) < 95) { taxiArrive(); return; }
                if (shouldChase && t.chaseCd <= 0 && len(playerX() - t.routeGoalX, playerY() - t.routeGoalY) > 320) {
                    t.chaseCd = 1.6;
                    t.route = computeRoute(car.x, car.y, playerX(), playerY());
                    t.idx = 1;
                    // don't turn back for a grid node the cab has already passed
                    var cdx = Math.cos(car.angle), cdy = Math.sin(car.angle);
                    for (var ci = 1; ci < t.route.length - 1; ci++) {
                        var pdx = t.route[ci].x - car.x, pdy = t.route[ci].y - car.y;
                        if (cdx * pdx + cdy * pdy > -60) { t.idx = ci; break; }
                    }
                    t.routeGoalX = playerX();
                    t.routeGoalY = playerY();
                }
            }
        }

        var route = t.route || [];
        if (t.idx >= route.length) { taxiArrive(); return; }
        // Skip a waypoint the cab has already rolled past; one at a time so a
        // dense route can't teleport the aim point and make it loop.
        if (t.idx < route.length - 1) {
            var st = route[t.idx];
            var sdx = st.x - car.x, sdy = st.y - car.y;
            var sd = len(sdx, sdy);
            var sAhead = Math.cos(car.angle) * sdx + Math.sin(car.angle) * sdy;
            if (sd < 90 && sAhead < -0.15 * sd) t.idx++;
        }
        var target = route[t.idx];
        var d = len(target.x - car.x, target.y - car.y);
        // Skip waypoints if we're very close (but not too aggressive at high speeds)
        if (d < 26 + Math.min(car.speed * 0.05, 2500)) {
            t.idx++;
            if (t.idx >= route.length) { taxiArrive(); return; }
            target = route[t.idx];
            d = len(target.x - car.x, target.y - car.y);
        }
        // Aim at the waypoint, blending a little toward the next one only when it
        // continues roughly the same way. Blending across a sharp corner makes the
        // aim point swing behind the cab and sends it round in circles.
        var aimX = target.x, aimY = target.y;
        var next = route[t.idx + 1];
        if (next) {
            var look = clamp(60 + car.speed * 0.16, 60, 140);
            if (d < look) {
                var here = Math.atan2(target.y - car.y, target.x - car.x);
                var after = Math.atan2(next.y - target.y, next.x - target.x);
                if (Math.abs(norm(after - here)) < 1.5) {
                    var f = 0.35 * (1 - d / look);
                    aimX = target.x * (1 - f) + next.x * f;
                    aimY = target.y * (1 - f) + next.y * f;
                }
            }
        }
        var want = Math.atan2(aimY - car.y, aimX - car.x);
        var diff = norm(want - car.angle);
        // turn harder at low speed so the cab can pivot out of a dead end
        var turnRate = (t.state === 'riding' ? 2.9 : 3.5) * (t.driver.skill || 0.95);
        if (Math.abs(diff) > 1.2) turnRate *= 1.5;
        
        car.angle = norm(car.angle + clamp(diff, -turnRate * dt, turnRate * dt));
        var corner = clamp(1 - Math.abs(diff) * 1.1, 0.2, 1);
        var cap = t.cruise * corner;
        if (Math.abs(diff) > 1.2) cap = Math.min(cap, t.cruise * 0.3);
        if (t.state === 'riding') cap *= 1.08;
        var response = cap < car.speed ? 3.4 : 1.35;
        car.speed += (cap - car.speed) * Math.min(1, dt * response);
        if (car.speed < 6) car.speed = 0;
        car.vx = Math.cos(car.angle) * car.speed;
        car.vy = Math.sin(car.angle) * car.speed;
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        if (t.state === 'riding') {
            t.trip += car.speed * dt;
            S.player.x = car.x; S.player.y = car.y;
            S.player.aim = car.angle;
            t.talkT -= dt;
            if (t.talkT <= 0) {
                if (!t.saidStart) {
                    t.saidStart = true;
                    taxiSay(t, t.priority ? 'priority' : 'start');
                } else if (S.wanted >= 1 && Math.random() < 0.6) {
                    taxiSay(t, 'wanted');
                } else {
                    taxiSay(t, 'ride');
                }
                t.talkT = rnd(9, 15);
            }
            if (!t.nearSaid && len(t.dest.x - car.x, t.dest.y - car.y) < 800) {
                t.nearSaid = true;
                taxiSay(t, 'near');
                t.talkT = Math.max(t.talkT, 9);
            }
        }
    }

    function cityPhoneSearch(open) {
        var el = document.getElementById('chPhoneSearch');
        if (!el) return;
        el.classList.toggle('is-on', !!open);
        el.setAttribute('aria-hidden', open ? 'false' : 'true');
        if (open) {
            cityPhoneSearchFilter('');
            var input = document.getElementById('chTaxiQuery');
            if (input) { try { input.focus({ preventScroll: true }); } catch (e) {} }
        }
    }

    function cityPhoneSearchFilter(q) {
        var list = document.getElementById('chTaxiList');
        if (!list) return;
        var needle = String(q || '').trim().toLowerCase();
        var items = [];
        if (S.pois) {
            for (var i = 0; i < S.pois.length; i++) {
                var poi = S.pois[i];
                if (needle && poi.name.toLowerCase().indexOf(needle) < 0) continue;
                items.push({ poi: poi, d: len(poi.x - playerX(), poi.y - playerY()) });
            }
        }
        // also include generated hospitals
        if (S.buildings) {
            for (var i = 0; i < S.buildings.length; i++) {
                var b = S.buildings[i];
                if (b.kind !== 'hospital' && b.kind !== 'phonecase' && b.kind !== 'bar' && b.kind !== 'shooting') continue;
                var name = b.name || (b.kind === 'shooting' ? 'Vespera Shooting Range' : 'Hospital');
                if (needle && name.toLowerCase().indexOf(needle) < 0) continue;
                var destX = b.x + b.w / 2, destY = b.kind === 'shooting' ? b.y + b.h + 26 : b.y + b.h / 2;
                items.push({ poi: { name: name, x: destX, y: destY, district: b.kind === 'shooting' ? 'shooting' : 'hospital', isBuilding: true }, d: len(destX - playerX(), destY - playerY()) });
            }
        }
        items.sort(function (a, b) { return a.d - b.d; });
        list.innerHTML = '';
        if (!items.length) {
            var empty = document.createElement('div');
            empty.className = 'ch-search-empty';
            empty.textContent = 'No place matches that name.';
            list.appendChild(empty);
            return;
        }
        var max = Math.min(items.length, 14);
        for (var k = 0; k < max; k++) {
            (function (it) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'ch-search-item';
                var nm = document.createElement('span');
                nm.className = 'ch-search-name';
                nm.textContent = it.poi.name;
                var dd = document.createElement('span');
                dd.className = 'ch-search-dist';
                dd.textContent = formatMeters(it.d);
                btn.appendChild(nm);
                btn.appendChild(dd);
                btn.addEventListener('click', function () {
                    cityTaxiHail(it.poi);
                    cityPhoneSearch(false);
                });
                list.appendChild(btn);
            })(items[k]);
        }
    }

    function updatePhoneTaxiUi() {
        var titleEl = document.getElementById('chTaxiTitle');
        var subEl = document.getElementById('chTaxiSub');
        var countEl = document.getElementById('chTaxiCount');
        var cancelEl = document.getElementById('chTaxiCancelBtn');
        var startEl = document.getElementById('chTaxiStartBtn');
        var searchEl = document.getElementById('chTaxiSearchBtn');
        if (!titleEl || !subEl) return;
        var fleet = S.taxiFleet;
        if (countEl) countEl.textContent = (fleet ? fleet.count : 0) + ' DRIVERS';
        var t = S.taxi;
        if (cancelEl) cancelEl.style.display = (t && (t.state === 'searching' || t.state === 'coming' || t.state === 'waiting')) ? '' : 'none';
        var groupWait = !!(t && t.state === 'waiting' && t.people > 1 && cityMp.active);
        if (startEl) {
            startEl.style.display = groupWait ? '' : 'none';
            if (groupWait) {
                startEl.textContent = 'START RIDE';
            }
        }
        if (searchEl) searchEl.style.display = (t && t.state !== 'paid') ? 'none' : '';
        if (!t) {
            titleEl.textContent = 'No taxi booked';
            subEl.textContent = 'Tap SEARCH to book a ride';
            return;
        }
        var dx = playerX(), dy = playerY();
        if (t.state === 'searching') {
            var wait = Math.max(1, Math.ceil(t.dispatchT));
            titleEl.textContent = t.priority ? 'Priority taxi \u00b7 ' + wait + 's' : 'Finding a taxi \u00b7 ' + wait + 's';
            subEl.textContent = t.priority
                ? 'Priority +\u00a5' + y(10) + ' \u00b7 ' + taxiPeopleLabel(t.people) + ' \u00b7 to ' + t.dest.name
                : 'Saver \u00b7 usually 10\u201325s \u00b7 ' + taxiPeopleLabel(t.people);
        } else if (t.state === 'coming') {
            var away = len(t.car.x - dx, t.car.y - dy);
            var etaToYou = Math.max(1, Math.round(away / Math.max(1, t.cruise)));
            var toDest = len(t.dest.x - t.car.x, t.dest.y - t.car.y);
            var etaToDest = Math.max(1, Math.round(toDest / Math.max(1, t.cruise)));
            titleEl.textContent = 'Taxi arriving \u00b7 ' + formatMeters(away);
            subEl.textContent = t.driver.name + ' \u00b7 ' + t.driver.company + ' \u00b7 to you ~' + etaToYou + 's \u00b7 to dest ~' + etaToDest + 's';
        } else if (t.state === 'waiting') {
            if (groupWait) {
                var need2 = Math.max(1, t.people - 1);
                var have2 = cityMpRideCount(cityMp.id);
                titleEl.textContent = 'Taxi here \u00b7 waiting for riders';
                subEl.textContent = have2 + ' of ' + need2 + ' riders aboard \u00b7 tap start when ready';
            } else {
                var toDest = len(t.dest.x - t.car.x, t.dest.y - t.car.y);
                var etaToDest = Math.max(1, Math.round(toDest / Math.max(1, t.cruise)));
                titleEl.textContent = 'Your taxi is here';
                subEl.textContent = t.driver.name + ' \u00b7 ' + t.driver.plate + ' \u00b7 to ' + t.dest.name + ' \u00b7 ~' + etaToDest + 's';
            }
        } else if (t.state === 'riding') {
            var left = len(t.dest.x - t.car.x, t.dest.y - t.car.y);
            var etaToDest = Math.max(1, Math.round(left / Math.max(1, t.cruise)));
            var fareNow = (taxiFareFor(t.trip) + (t.priority ? y(10) : 0) + (t.classSurcharge || 0)) * (t.fareMult || 1);
            titleEl.textContent = 'To ' + t.dest.name;
            subEl.textContent = formatMeters(left) + ' left \u00b7 ~' + etaToDest + 's \u00b7 \u00a5' + fareNow.toFixed(2) + (t.priority ? ' incl. priority' : '');
        } else if (t.state === 'paid') {
            titleEl.textContent = 'Trip complete';
            subEl.textContent = 'Fare \u00a5' + t.fare.toFixed(2) + (t.priority ? ' \u00b7 priority' : '') + ' \u00b7 thanks for riding';
        }
    }

    // A top-down car drawn in phone screen pixels: a proper little cab.
    function drawPhoneTaxiSprite(g, sx, sy, ang, s) {
        var L = s, W = s * 0.48;
        g.save();
        g.translate(sx, sy);
        g.rotate(ang);
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.beginPath();
        if (g.roundRect) g.roundRect(-L * 0.5 + 1.5, -W * 0.5 + 2, L, W, 3);
        else g.rect(-L * 0.5 + 1.5, -W * 0.5 + 2, L, W);
        g.fill();
        // wheels
        g.fillStyle = '#141821';
        var wx = L * 0.27, wy = W * 0.5 + 1;
        g.fillRect(wx - L * 0.14, -wy - 1, L * 0.26, 3);
        g.fillRect(wx - L * 0.14, wy - 2, L * 0.26, 3);
        g.fillRect(-wx - L * 0.12, -wy - 1, L * 0.26, 3);
        g.fillRect(-wx - L * 0.12, wy - 2, L * 0.26, 3);
        // body
        g.fillStyle = '#f0c93f';
        g.strokeStyle = 'rgba(12,14,18,.85)';
        g.lineWidth = 1;
        g.beginPath();
        if (g.roundRect) g.roundRect(-L * 0.5, -W * 0.5, L, W, 3.4);
        else g.rect(-L * 0.5, -W * 0.5, L, W);
        g.fill();
        g.stroke();
        // roof / cabin
        g.fillStyle = '#d9b32e';
        g.beginPath();
        if (g.roundRect) g.roundRect(-L * 0.2, -W * 0.36, L * 0.42, W * 0.72, 2);
        else g.rect(-L * 0.2, -W * 0.36, L * 0.42, W * 0.72);
        g.fill();
        // windscreen + rear window
        g.fillStyle = 'rgba(150,215,255,.85)';
        g.beginPath();
        g.moveTo(L * 0.23, -W * 0.36);
        g.lineTo(L * 0.34, -W * 0.24);
        g.lineTo(L * 0.34, W * 0.24);
        g.lineTo(L * 0.23, W * 0.36);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(130,190,235,.6)';
        g.fillRect(-L * 0.24, -W * 0.3, L * 0.05, W * 0.6);
        // roof sign
        g.fillStyle = '#fff6c9';
        g.fillRect(-L * 0.06, -W * 0.16, L * 0.12, W * 0.32);
        // headlights
        g.fillStyle = '#fff8dc';
        g.fillRect(L * 0.46, -W * 0.34, 1.6, W * 0.16);
        g.fillRect(L * 0.46, W * 0.18, 1.6, W * 0.16);
        g.restore();
    }

    var chJoy = { active: false, cx: 0, cy: 0, dx: 0, dy: 0, pointerId: null };
    function cityJoyStart(e) {
        if (!S.started || S.over) return;
        initAudio();
        var el = document.getElementById('chJoy');
        if (!el) return;
        var r = el.getBoundingClientRect();
        chJoy.cx = r.left + r.width / 2;
        chJoy.cy = r.top + r.height / 2;
        chJoy.active = true;
        chJoy.pointerId = e.pointerId;
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        cityJoyMove(e);
        e.preventDefault();
    }
    function cityJoyMove(e) {
        if (!chJoy.active) return;
        var el = document.getElementById('chJoy');
        if (!el) return;
        var r = el.getBoundingClientRect();
        var cx = r.left + r.width / 2;
        var cy = r.top + r.height / 2;
        var radius = Math.min(r.width, r.height) / 2 - 6;
        var dx = e.clientX - cx;
        var dy = e.clientY - cy;
        var m = Math.hypot(dx, dy);
        if (m > radius) { dx = dx / m * radius; dy = dy / m * radius; }
        chJoy.dx = dx; chJoy.dy = dy;
        var knob = document.getElementById('chJoyKnob');
        if (knob) knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        // map to keys with deadzone
        var dead = 8;
        var ax = Math.abs(dx), ay = Math.abs(dy);
        keys.w = keys.arrowup = (dy < -dead);
        keys.s = keys.arrowdown = (dy > dead);
        keys.a = keys.arrowleft = (dx < -dead);
        keys.d = keys.arrowright = (dx > dead);
        e.preventDefault();
    }
    function cityJoyEnd(e) {
        if (!chJoy.active) return;
        chJoy.active = false;
        chJoy.dx = 0; chJoy.dy = 0;
        var knob = document.getElementById('chJoyKnob');
        if (knob) knob.style.transform = 'translate(0px,0px)';
        keys.w = keys.arrowup = false;
        keys.s = keys.arrowdown = false;
        keys.a = keys.arrowleft = false;
        keys.d = keys.arrowright = false;
        try {
            var el = document.getElementById('chJoy');
            if (el && chJoy.pointerId != null) el.releasePointerCapture(chJoy.pointerId);
        } catch (err) {}
        chJoy.pointerId = null;
    }

    /* ------------------------- player ------------------------- */

    function nearestCar() {
        var p = S.player, best = null, bd = 76;
        for (var i = 0; i < S.cars.length; i++) {
            var c = S.cars[i];
            if (c.dead) continue;
            if (S.taxi && c === S.taxi.car) continue;
            if (S.ambulance && c === S.ambulance.car) continue;
            if (c.npcAmb) continue;
            var d = len(c.x - p.x, c.y - p.y);
            var reach = c.boat ? 200 : 76;
            if (d < reach && (best === null || d < bd)) { bd = d; best = c; }
        }
        return best;
    }

    function nearestAIBoat(x, y, range) {
        var best = null, bd = range || 160;
        for (var i = 0; i < S.cars.length; i++) {
            var c = S.cars[i];
            if (!c.boat || c.dead || c.remove || c.driver !== 'ai') continue;
            var d = len(c.x - x, c.y - y);
            if (d < bd) { bd = d; best = c; }
        }
        return best;
    }

    function boardOtherBoat(nb) {
        var p = S.player, old = p && p.car;
        if (!p || !old || !nb) return;
        var dirX = -Math.sin(nb.angle), dirY = Math.cos(nb.angle);
        var wasPolice = nb.police || nb.kind === 'police';
        old.driver = 'none'; old.vx = old.vy = 0; old.speed = 0; old.kind = 'parked';
        nb.driver = 'none'; nb.ai = null; nb.kind = 'player'; nb.speed = 0; nb.vx = 0; nb.vy = 0;
        if (wasPolice) { nb.police = false; crime(0.8, 'stealing a police boat'); }
        else crime(0.35, 'stealing a boat');
        p.car = nb; p.x = nb.x; p.y = nb.y; p.aim = nb.angle;
        S.peds.push({
            id: (S.pedSeq = (S.pedSeq || 0) + 1),
            x: nb.x + dirX * 30, y: nb.y + dirY * 30, angle: nb.angle + rnd(-0.3, 0.3),
            color: PED_COLORS[Math.floor(Math.random() * PED_COLORS.length) % PED_COLORS.length],
            state: 'thrown', throwT: 0, down: 0, flee: 0, free: false, z: 0, vz: 190, airT: 0, bounce: 1, landT: 0,
            vx: dirX * rnd(150, 230) + rnd(-40, 40),
            vy: dirY * rnd(150, 230) + rnd(-40, 40),
            spin: rnd(-8, 8), speed: 0, bi: 0, bj: 0, s: 0, dir: 1, anim: 0
        });
        playSfx('crash', 0.32, 1.2, 0.38);
        toast(wasPolice ? 'Police boat commandeered' : 'Boat commandeered', '#ffd166');
    }

    function interact() {
        var p = S.player;
        if (!p || !S.started || S.over || S.anim || S.jailed) return;
        if (cityMp.rideId) { cityMpExitCar('You hop out'); return; }
        if (S.taxi && S.taxi.state === 'riding') { toast('Sit back — the driver has this', '#ffd166'); return; }
        if (S.taxi && S.taxi.state === 'waiting' && !p.car && S.taxi.car && len(S.taxi.car.x - p.x, S.taxi.car.y - p.y) < 96) { taxiBoard(); return; }
        if (S.ambulance && S.ambulance.state === 'riding') { toast('Sit back — the driver has this', '#ffd166'); return; }
        if (S.ambulance && S.ambulance.state === 'waiting' && !p.car && S.ambulance.car && len(S.ambulance.car.x - p.x, S.ambulance.car.y - p.y) < 96) { citySugoiAmbulanceBoard(); return; }
        // another player's taxi with a free seat is right here: ride along
        if (!p.car && cityMp.active) {
            var sharedTaxi = cityMpNearestTaxi();
            if (sharedTaxi && cityMpBoardTaxi(sharedTaxi)) return;
        }
        // another player's car is right here: steal police/tank/heli, otherwise ride along
        if (!p.car && cityMp.active) {
            var ride = cityMpNearestCar();
            if (ride) {
                var _rr = ride.remote;
                if (_rr && (_rr.police || _rr.heli)) {
                    if (cityMpStealCar(ride)) return;
                } else if (cityMpBoard(ride)) return;
            }
        }
        if (S.scene === 'wh') { whInteract(); return; }
        if (p.car && p.car.boat) {
            var otherBoat = nearestAIBoat(p.car.x, p.car.y, 160);
            if (otherBoat) { boardOtherBoat(otherBoat); return; }
        }
        if (p.car) { toggleCar(); return; }
        if (heistInteract()) return;
        if (trainInteract()) return;
        var vm = nearestVending();
        if (vm) { vendDrink(vm); return; }
        var stl = nearestStall();
        if (stl) {
            if (S.player.cash < 50000) { toast('Need \u00a550000 for a battery pack', '#ff9aa8'); return; }
            var _sdx = p.x - stl.x, _sdy = p.y - stl.y, _sd = len(_sdx, _sdy) || 1;
            var _sreach = Math.min(_sd, (stl.w || 34) * 0.5 + 12);
            var _stx = stl.x + (_sdx / _sd) * _sreach, _sty = stl.y + (_sdy / _sd) * _sreach;
            var _sf = pushCircle(_stx, _sty, 11);
            S.anim = {
                type: 'stallBuy', t: 0, dur: 0.58,
                fromX: p.x, fromY: p.y, toX: _sf.x, toY: _sf.y,
                angle: Math.atan2(stl.y - _sf.y, stl.x - _sf.x)
            };
            playSfx('door', 0.3, 1.45, 0.3);
            return;
        }
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (!b.bay) continue;
            if (nearBayDoor(b, p.x, p.y)) { enterWarehouse(b); return; }
        }
        var place = nearestPlace();
        if (place) { enterPlace(place); return; }
        var ped = nearestCityPed();
        if (ped) {
            var role = ped.role || 'local';
            var activity = ped.scooter ? 'riding a scooter' : (ped.state === 'walk' ? 'walking along the street' : (ped.state || 'standing around'));
            if (ped.bagType === 'courier') activity += ' with a courier bag';
            else if (ped.bagType === 'school') activity += ' with a school bag';
            else if (ped.bagType === 'briefcase') activity += ' with a briefcase';
            var _dist = len(ped.x - p.x, ped.y - p.y);
            if (Math.random() < 0.5) {
                speak(ped.name || 'Local', (['Not now.', 'Busy.', 'Move along.', 'I do not have time.', '...'][Math.floor(Math.random()*5)]));
                playSfx('door', 0.25, 1.5, 0.2);
                return;
            }
            S.npcChat = { ped: ped, text: '', activity: activity, busy: false, distance: _dist };
            playSfx('door', 0.25, 1.5, 0.2);
            return;
        }
        toggleCar();
    }

    function toggleCar() {
        var p = S.player;
        if (!p || !S.started || S.over || S.anim) return;
        if (cityMp.rideId) { toast('Press E to hop out first', '#ffd166'); return; }
        if (S.taxi && S.taxi.state === 'riding') { toast('Sit back — the driver has this', '#ffd166'); return; }
        if (S.ambulance && S.ambulance.state === 'riding') { toast('Sit back — the driver has this', '#ffd166'); return; }
        if (p.car) {
            var car = p.car;
            if (len(car.vx, car.vy) > (car.heli ? 60 : (car.boat ? 90 : 220))) { toast(car.heli ? 'Hover to a stop before hopping out' : (car.boat ? 'Slow down to step off' : 'Slow down before getting out'), '#ffd166'); return; }
            var sideX = -Math.sin(car.angle), sideY = Math.cos(car.angle);
            var px = car.x + sideX * 34, py = car.y + sideY * 34;
            if (car.boat) {
                var tries = [[px, py], [car.x - sideX * 34, car.y - sideY * 34], [car.x + Math.cos(car.angle) * 50, car.y + Math.sin(car.angle) * 50], [car.x - Math.cos(car.angle) * 50, car.y - Math.sin(car.angle) * 50]];
                var landSpot = null;
                for (var bsp = 0; bsp < tries.length; bsp++) {
                    var tf = pushCircle(tries[bsp][0], tries[bsp][1], 11);
                    if (isLandPos(tf.x, tf.y) && !insideBuildingRaw(tf.x, tf.y)) { landSpot = tf; break; }
                }
                if (!landSpot) { toast('Bring the boat to shore to get out', '#ff9d5c'); return; }
                px = landSpot.x; py = landSpot.y;
            }
            var fixed = pushCircle(px, py, 11);
            px = fixed.x; py = fixed.y;
            if (car.heli && insideBuildingRaw(px, py)) { toast("Can't set down on a roof — find open ground", '#ff9d5c'); return; }
            car.vx = car.vy = 0; car.speed = 0; car.driver = 'none';
            if (car.kind === 'player') car.kind = 'parked';
            if (!car.boat) snapToCurb(car);
            p.car = null;
            p.x = car.x; p.y = car.y;
            p.angle = car.angle;
            S.anim = {
                type: 'exit', t: 0, dur: 0.4, car: car,
                fromX: car.x, fromY: car.y, toX: px, toY: py, angle: car.angle
            };
            playSfx('door', 0.55, 1.04, 0.7);
            toast('On foot', '#9feaff');
            return;
        }
        var car = nearestCar();
        if (!car) { toast('No car nearby', '#9fb3c8'); return; }
        var stolen = car.driver === 'ai';
        var dirX = -Math.sin(car.angle), dirY = Math.cos(car.angle);
        var doorOff = (car.h || 24) * 0.5 + 14;
        car.vx = car.vy = 0; car.speed = 0; car.driver = 'none'; car.ai = null;
        S.anim = {
            type: 'enter', t: 0, dur: stolen ? 1.05 : 0.78, car: car,
            fromX: p.x, fromY: p.y, toX: car.x, toY: car.y,
            doorX: car.x + dirX * doorOff, doorY: car.y + dirY * doorOff,
            fromAngle: p.angle || p.aim || car.angle,
            stolen: stolen, sideX: dirX, sideY: dirY, phase: 1, u: 0,
            enterT: stolen ? 0.4 : 0.48, slamDone: false, driverSpawned: false,
            driverColor: PED_COLORS[Math.floor(Math.random() * PED_COLORS.length) % PED_COLORS.length],
            toastText: car.boat ? 'Boat commandeered' : (car.heli ? 'Chopper commandeered' : (car.tank ? 'Tank stolen' : (stolen ? 'Carjacked' : '')))
        };
        if (stolen) {
            scarePeds(car.x, car.y, 340);
            crime(car.boat ? 0.8 : (car.heli ? 1.0 : (car.tank ? 1.3 : 0.7)), car.boat ? 'stealing a boat' : (car.heli ? 'stealing a helicopter' : (car.tank ? 'stealing a tank' : 'stealing a car')));
            playSfx('crash', 0.22, 1.45, 0.22);
        }
        playSfx('door', stolen ? 0.62 : 0.5, stolen ? 1.12 : 1.1, 0.55);
    }

    function updateAnim(dt) {
        var a = S.anim;
        if (!a) return false;
        var p = S.player;
        a.t += dt;
        var u = clamp(a.t / a.dur, 0, 1);
        var e = u * u * (3 - 2 * u);
        if (a.type === 'enter') {
            a.u = u;
            var _enterT = a.enterT || 0.5;
            if (u < _enterT) {
                a.phase = 1;
                p.enterHop = 0; p.enterSpin = 0;
                var _e1 = clamp(u / _enterT, 0, 1);
                var _s1 = _e1 * _e1 * _e1 * (_e1 * (_e1 * 6 - 15) + 10);
                p.x = a.fromX + (a.doorX - a.fromX) * _s1;
                p.y = a.fromY + (a.doorY - a.fromY) * _s1;
                var _wdx = a.doorX - p.x, _wdy = a.doorY - p.y;
                if (len(_wdx, _wdy) > 1.5) p.angle += norm(Math.atan2(_wdy, _wdx) - p.angle) * Math.min(1, dt * 14);
                else p.angle += norm(a.car.angle - p.angle) * Math.min(1, dt * 14);
                p.aim = p.angle;
                p.footAnim += dt * (a.stolen ? 22 : 16);
                var _doorE = clamp(_e1 / 0.82, 0, 1);
                var _dS = _doorE * _doorE * (3 - 2 * _doorE);
                a.car.doorOpen = _dS < 1 ? _dS * (1 + 0.12 * Math.sin(_doorE * Math.PI)) : _dS;
                if (_e1 > 0.12 && _e1 < 0.95 && Math.random() < dt * 14) {
                    part(p.x + rnd(-5, 5), p.y + rnd(-4, 4), rnd(-25, 25), rnd(-30, -5), rnd(0.35, 0.6), rnd(2, 4), 'rgba(200,210,220,.35)', 'smoke');
                }
                if (a.stolen && !a.driverSpawned && _e1 >= 0.72) {
                    a.driverSpawned = true;
                    var ex = a.car.x + a.sideX * 30, ey = a.car.y + a.sideY * 30;
                    if (!onBeltway(ex, ey)) S.peds.push({
                        id: (S.pedSeq = (S.pedSeq || 0) + 1),
                        x: ex, y: ey, angle: a.car.angle + rnd(-0.4, 0.4),
                        color: a.driverColor,
                        state: 'thrown', throwT: 0, down: 0, flee: 0, free: false, z: 0, vz: 260, airT: 0, bounce: 1, landT: 0,
                        vx: a.sideX * rnd(220, 300) + rnd(-60, 60) - Math.cos(a.car.angle) * 40,
                        vy: a.sideY * rnd(220, 300) + rnd(-60, 60) - Math.sin(a.car.angle) * 40,
                        spin: rnd(-11, 11), speed: 0, bi: 0, bj: 0, s: 0, dir: 1, anim: 0
                    });
                    for (var _yank = 0; _yank < 10; _yank++) {
                        part(ex + rnd(-6, 6), ey + rnd(-6, 6), a.sideX * rnd(40, 150) + rnd(-90, 90), a.sideY * rnd(40, 150) + rnd(-90, 90), rnd(0.2, 0.45), rnd(1.2, 2.8), _yank % 3 === 0 ? '#ffd166' : '#ffe6c8', 'spark');
                    }
                    part(ex, ey, 0, 0, 0.34, 9, '#ffd166', 'shock');
                    for (var _yd = 0; _yd < 5; _yd++) part(ex + rnd(-8, 8), ey + rnd(-8, 8), rnd(-40, 40), rnd(-40, 40), rnd(0.4, 0.7), rnd(4, 7), 'rgba(190,200,210,.5)', 'smoke');
                    S.crashShake = Math.max(S.crashShake || 0, 0.24);
                    playSfx('door', 0.55, 0.86, 0.35);
                }
            } else {
                a.phase = 2;
                if (a.car.doorOpen < 1) a.car.doorOpen = 1;
                var _e2 = clamp((u - _enterT) / (1 - _enterT), 0, 1);
                var _s2 = _e2 * _e2 * (3 - 2 * _e2);
                p.x = a.doorX + (a.car.x - a.doorX) * _s2;
                p.y = a.doorY + (a.car.y - a.doorY) * _s2;
                p.angle += norm(a.car.angle - p.angle) * Math.min(1, dt * 12);
                p.aim = p.angle;
                p.footAnim += dt * 8;
                p.enterHop = Math.sin(_s2 * Math.PI) * (a.stolen ? 30 : 20);
                p.enterSpin = _s2 * _s2 * (a.stolen ? 3.4 : 1.9);
                var _closeStart = 0.72;
                if (u < _closeStart) a.car.doorOpen = 1 + Math.sin((u - _enterT) / (_closeStart - _enterT) * Math.PI) * 0.05;
                else {
                    var _ct = clamp((u - _closeStart) / 0.12, 0, 1);
                    a.car.doorOpen = Math.max(0, 1 - _ct * _ct * (3 - 2 * _ct));
                    if (_ct > 0.35 && _ct < 0.5) a.car.doorOpen += Math.sin((_ct - 0.35) * 2 * Math.PI) * 0.08;
                }
                if (!a.slamDone && u >= _closeStart + 0.085) {
                    a.slamDone = true;
                    a.car.doorOpen = 0;
                    part(a.doorX, a.doorY, 0, 0, 0.3, 8, '#9feaff', 'shock');
                    for (var _sl = 0; _sl < 8; _sl++) {
                        part(a.doorX + rnd(-8, 8), a.doorY + rnd(-8, 8), a.sideX * rnd(20, 100) + rnd(-70, 70), a.sideY * rnd(20, 100) + rnd(-70, 70), rnd(0.3, 0.65), rnd(3, 6), 'rgba(190,200,210,.5)', 'smoke');
                    }
                    for (var _ss = 0; _ss < 5; _ss++) {
                        part(a.doorX + rnd(-5, 5), a.doorY + rnd(-5, 5), rnd(-90, 90), rnd(-90, 90), rnd(0.15, 0.32), rnd(1, 2.2), '#ffe6a8', 'spark');
                    }
                    S.crashShake = Math.max(S.crashShake || 0, 0.2);
                    playSfx('door', 0.66, 0.86, 0.42);
                }
            }
            if (u >= 1) {
                var car = a.car;
                car.kind = 'player';
                car.driver = 'player';
                car.speed = 0;
                car.doorOpen = 0;
                p.enterHop = 0; p.enterSpin = 0;
                if (car.police) { car.police = false; crime(0.4, car.boat ? 'stealing a police boat' : 'stealing a police car'); }
                p.car = car;
                p.x = car.x; p.y = car.y;
                p.aim = car.angle;
                for (var _fin = 0; _fin < 8; _fin++) {
                    part(car.x + rnd(-18, 18), car.y + rnd(-14, 14), rnd(-60, 60), rnd(-70, -10), rnd(0.4, 0.75), rnd(4, 8), 'rgba(185,195,205,.45)', 'smoke');
                }
                part(car.x, car.y, 0, 0, 0.42, 12, a.stolen ? '#ffd166' : '#9feaff', 'shock');
                S.crashShake = Math.max(S.crashShake || 0, 0.16);
                playSfx('crash', 0.16, a.stolen ? 0.8 : 1.15, 0.32);
                if (a.toastText) toast(a.toastText, a.stolen ? '#ffd166' : '#9feaff');
                S.enteredCar = true;
                S.hintT = 10;
                S.anim = null;
            }
        } else if (a.type === 'enterBuilding') {
            a.u = u;
            var _bSplit = 0.62;
            var _bfx = Math.cos(a.facing || 0), _bfy = Math.sin(a.facing || 0);
            if (u < _bSplit) {
                a.phase = 1;
                var _bE = u / _bSplit;
                var _bS = _bE * _bE * (3 - 2 * _bE);
                p.x = a.fromX + (a.doorX - a.fromX) * _bS;
                p.y = a.fromY + (a.doorY - a.fromY) * _bS;
                var _bdx = a.doorX - p.x, _bdy = a.doorY - p.y;
                var _bAng = len(_bdx, _bdy) > 1.5 ? Math.atan2(_bdy, _bdx) : (a.facing || 0);
                p.angle += norm(_bAng - p.angle) * Math.min(1, dt * 12);
                p.aim = p.angle;
                p.footAnim += dt * 15;
            } else {
                a.phase = 2;
                var _bE2 = clamp((u - _bSplit) / (1 - _bSplit), 0, 1);
                var _bS2 = _bE2 * _bE2 * (3 - 2 * _bE2);
                p.x = a.doorX + _bfx * 22 * _bS2;
                p.y = a.doorY + _bfy * 22 * _bS2;
                p.angle += norm((a.facing || 0) - p.angle) * Math.min(1, dt * 12);
                p.aim = p.angle;
                p.footAnim += dt * 6;
            }
            if (u >= 1 && !a.done) {
                a.done = true;
                p.enterHidden = true;
                fadeTransition(a.then);
            }
        } else if (a.type === 'arrest') {
            a.u = u;
            if (!a.done) {
                var _as = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
                var tt = a.t;
                var T1 = 0.55, T2 = 0.85, T3 = 1.2, T4 = 1.3, T5 = 1.62, T6 = 2.28, T7 = 2.34, T8 = 2.66, T9 = 2.68, T10 = 2.86;
                var C = a.car;
                C.siren += dt * 1.7;
                // police car door: cops get out first, then the rear door opens for the player
                if (tt < 0.5) C.doorOpen = _as(tt / 0.12) * (1 - _as((tt - 0.32) / 0.14));
                else if (tt < T9) C.doorOpen = _as((tt - 2.24) / 0.14);
                else if (tt < T10) C.doorOpen = 1 - _as((tt - T9) / (T10 - T9));
                else C.doorOpen = 0;
                if (a.pCar) {
                    a.pCar.doorOpen = tt < 0.36 ? _as(tt / 0.16) : 1 - _as((tt - 0.36) / 0.22);
                    if (tt > 0.6) a.pCar.doorOpen = 0;
                }
                // player facing: hands up at first, spun around, then walked to the car
                var ang;
                if (tt < T2) ang = a.startAng + norm(a.faceCop - a.startAng) * _as(tt / 0.42);
                else if (tt < T3) ang = a.faceCop + Math.PI * _as((tt - T2) / (T3 - T2));
                else if (tt < T5) ang = a.faceAway;
                else if (tt < T5 + 0.3) ang = a.faceAway + norm(a.endAng - a.faceAway) * _as((tt - T5) / 0.3);
                else ang = a.endAng;
                p.angle = ang;
                p.aim = ang;
                p.arrestPose = tt < T2 + 0.12 ? 2 : 1;
                var pxp, pyp;
                if (tt < T5) {
                    var ex = a.fromCar ? _as((tt - 0.06) / 0.44) : 1;
                    pxp = a.fromCar ? a.pStartX + (a.p0x - a.pStartX) * ex : a.p0x;
                    pyp = a.fromCar ? a.pStartY + (a.p0y - a.pStartY) * ex : a.p0y;
                    if (a.fromCar && ex > 0 && ex < 1) { pyp += Math.sin(ex * Math.PI) * 2.5; p.footAnim += dt * 14; }
                    else if (!a.fromCar) p.footAnim += dt * 2;
                    if (tt >= T4) {
                        var tug = 1 - clamp((tt - T4) / (T5 - T4), 0, 1);
                        pxp += Math.cos(ang + Math.PI * 0.5) * Math.sin((tt - T4) * 26) * 1.6 * tug;
                        pyp += Math.sin(ang + Math.PI * 0.5) * Math.sin((tt - T4) * 26) * 1.6 * tug;
                    }
                } else if (tt < T7) {
                    var es = _as((tt - T5) / (T6 - T5));
                    pxp = a.p0x + (a.endX - a.p0x) * es;
                    pyp = a.p0y + (a.endY - a.p0y) * es;
                    if (es < 1) p.footAnim += dt * 14;
                } else if (tt < T8) {
                    var en = _as((tt - T7) / (T8 - T7));
                    pxp = a.endX + (C.x - a.endX) * en;
                    pyp = a.endY + (C.y - a.endY) * en;
                    p.arrestHide = clamp((tt - T7) / (T8 - T7), 0, 1);
                } else {
                    pxp = C.x; pyp = C.y;
                    p.arrestHide = 0;
                    p.enterHidden = true;
                    p.arrestPose = 0;
                }
                p.x = pxp; p.y = pyp;
                // handcuff click
                if (!a.cuffDone && tt >= T4) {
                    a.cuffDone = true;
                    a.hx = p.x - Math.cos(ang) * 7.4;
                    a.hy = p.y - Math.sin(ang) * 7.4;
                    for (var _ci = 0; _ci < 8; _ci++) part(a.hx, a.hy, rnd(-80, 80), rnd(-80, 80), rnd(0.14, 0.34), rnd(1, 2.2), '#e6f4ff', 'spark');
                    part(a.hx, a.hy, 0, 0, 0.32, 6, '#cfe6ff', 'shock');
                    playSfx('gun_reload', 0.34, 1.5, 0.2);
                    S.crashShake = Math.max(S.crashShake || 0, 0.1);
                }
                // police car door shut
                if (!a.thumpDone && tt >= T10) {
                    a.thumpDone = true;
                    var tdx = C.x + a.nx * ((C.h || 24) * 0.5 + 8), tdy = C.y + a.ny * ((C.h || 24) * 0.5 + 8);
                    for (var _di = 0; _di < 6; _di++) part(tdx + rnd(-4, 4), tdy + rnd(-4, 4), a.nx * rnd(10, 50) + rnd(-20, 20), a.ny * rnd(10, 50) + rnd(-20, 20), rnd(0.35, 0.7), rnd(4, 7), 'rgba(190,200,210,.55)', 'smoke');
                    part(tdx, tdy, 0, 0, 0.28, 6, '#ffd166', 'shock');
                    playSfx('door', 0.6, 0.92, 0.4);
                    S.crashShake = Math.max(S.crashShake || 0, 0.16);
                }
                // lead officer and second officer
                var leadRun = _as(tt / T1);
                var lx, ly, gx, gy;
                if (tt < T1) {
                    lx = a.c1x + (a.standX - a.c1x) * leadRun;
                    ly = a.c1y + (a.standY - a.c1y) * leadRun;
                } else if (tt < T5) {
                    lx = a.standX; ly = a.standY;
                } else if (tt < T6) {
                    var es2 = _as((tt - T5) / (T6 - T5));
                    lx = a.standX + (a.copEndX - a.standX) * es2;
                    ly = a.standY + (a.copEndY - a.standY) * es2;
                } else {
                    lx = a.copEndX; ly = a.copEndY;
                }
                if (tt >= T8 && tt < T9) {
                    var inC = _as((tt - T8) / (T9 - T8));
                    lx = lx + (a.doorX - lx) * inC;
                    ly = ly + (a.doorY - ly) * inC;
                }
                var gStart = _as((tt - 0.08) / (T1 - 0.08));
                if (tt < T1) {
                    gx = a.c2x + (a.guardX - a.c2x) * gStart;
                    gy = a.c2y + (a.guardY - a.c2y) * gStart;
                } else if (tt < T5) {
                    gx = a.guardX; gy = a.guardY;
                } else if (tt < T6) {
                    var es3 = _as((tt - T5) / (T6 - T5));
                    gx = a.guardX + (a.guardEndX - a.guardX) * es3;
                    gy = a.guardY + (a.guardEndY - a.guardY) * es3;
                } else {
                    gx = a.guardEndX; gy = a.guardEndY;
                }
                if (tt >= T8 && tt < T9) {
                    var inG = _as((tt - T8) / (T9 - T8));
                    gx = gx + (a.doorX - gx) * inG;
                    gy = gy + (a.doorY - gy) * inG;
                }
                a.lx = lx; a.ly = ly;
                a.gx = gx; a.gy = gy;
                var ltx = tt < T8 ? p.x : a.doorX, lty = tt < T8 ? p.y : a.doorY;
                a.lang = Math.atan2(lty - ly, ltx - lx);
                a.gang = Math.atan2(lty - gy, ltx - gx);
                var lMove = tt < T1 || (tt > T5 && tt < T6) || tt >= T8;
                a.lanim += dt * (lMove ? 17 : 2);
                a.ganim += dt * (lMove ? 17 : 2);
                a.showLead = tt < T9;
                a.showGuard = tt < T9;
            }
            if (u >= 1 && !a.done) {
                a.done = true;
                fadeTransition(busted);
            }
        } else if (a.type === 'stallBuy') {
            p.x = a.fromX + (a.toX - a.fromX) * e;
            p.y = a.fromY + (a.toY - a.fromY) * e;
            p.angle += norm(a.angle - p.angle) * Math.min(1, dt * 14);
            p.aim = p.angle;
            if (u < 1) p.footAnim += dt * 14;
            if (!a.pulsed && u >= 0.55) {
                a.pulsed = true;
                var _hx = p.x + Math.cos(p.aim) * 10, _hy = p.y + Math.sin(p.aim) * 10;
                part(_hx, _hy, 0, 0, 0.34, 5, '#ffd166', 'shock');
                for (var _sb = 0; _sb < 4; _sb++) part(_hx, _hy, rnd(-60, 60), rnd(-90, -20), rnd(0.2, 0.4), rnd(1, 2.2), '#ffd166', 'spark');
                playSfx('gun_reload', 0.4, 1.55, 0.22);
            }
            if (u >= 1) {
                p.x = a.toX; p.y = a.toY;
                p.angle = a.angle; p.aim = a.angle;
                if (S.player.cash >= 50000) {
                    S.player.cash -= 50000;
                    cityBattery = 100; saveBattery(); cityPhoneUpdateBatteryState();
                    cityBatteryLast = cityBattery;
                    S.saveT = 0.1;
                    for (var _sc = 0; _sc < 12; _sc++) part(p.x + rnd(-10, 10), p.y - 8 + rnd(-10, 10), rnd(-90, 90), rnd(-150, -30), rnd(0.35, 0.7), rnd(1.4, 3), '#7dffb0', 'spark');
                    part(p.x, p.y - 8, 0, 0, 0.48, 8, '#7dffb0', 'shock');
                    toast('Battery pack \u00b7 100% charge \u00b7 -\u00a550000', '#7dffb0');
                }
                S.anim = null;
            }
        } else {
            p.x = a.fromX + (a.toX - a.fromX) * e;
            p.y = a.fromY + (a.toY - a.fromY) * e;
            p.angle = a.angle;
            p.aim = a.angle;
            p.footAnim += dt * 10;
            a.car.doorOpen = Math.sin(u * Math.PI);
            if (u >= 1) {
                p.x = a.toX; p.y = a.toY;
                a.car.doorOpen = 0;
                S.anim = null;
            }
        }
        return true;
    }

    function startReload() {
        var p = S.player;
        if (!p || p.car || S.anim) return;
        if (p.reload > 0 || p.ammo >= 12) return;
        p.reload = 0.95;
        playSfx('gun_reload', 0.5, 1, 0.42);
    }

    function aimAngle() {
        var p = S.player;
        if (p.car) return p.car.angle;
        if (pointer.active) {
            return Math.atan2(pointer.wy - p.y, pointer.wx - p.x);
        }
        var best = null, bd = 520;
        for (var i = 0; i < S.cars.length; i++) {
            if (S.cars[i].kind !== 'police' || S.cars[i].dead) continue;
            var d = len(S.cars[i].x - p.x, S.cars[i].y - p.y);
            if (d < bd) { bd = d; best = S.cars[i]; }
        }
        if (best) return Math.atan2(best.y - p.y, best.x - p.x);
        return p.angle;
    }

    function firePlayer() {
        var p = S.player;
        if (!p || !S.started || S.over || S.anim) return;
        if (p.fireCd > 0 || p.reload > 0) return;
        var inRange = S.scene === 'wh' && S.wh && S.wh.kind === 'shooting';
        var inTank = !!(p.car && p.car.tank);
        if (!inTank) {
            if (p.reload > 0 || p.ammo <= 0) { startReload(); return; }
            p.ammo -= 1;
        }
        p.fireCd = inTank ? 0.4 : 0.145;
        p.fireKick = 1.15;
        p.muzzleT = 0.11;
        p.muzzleSeed = Math.random();
        p.recoilHeat = Math.min(1, (p.recoilHeat || 0) + (inTank ? 0.45 : 0.32));
        var ang, ox, oy;
        if (p.car) {
            ang = p.car.angle;
            ox = p.car.x + Math.cos(ang) * (inTank ? 44 : 26);
            oy = p.car.y + Math.sin(ang) * (inTank ? 44 : 26);
        } else {
            ang = aimAngle();
            p.aim = ang;
            ox = p.x + Math.cos(ang) * 13;
            oy = p.y + Math.sin(ang) * 13;
        }
        var _rkick = inTank ? 18 : 7.5;
        S.recoilX = clamp((S.recoilX || 0) - Math.cos(ang) * _rkick, -36, 36);
        S.recoilY = clamp((S.recoilY || 0) - Math.sin(ang) * _rkick, -36, 36);
        if (p.car) {
            var _cpush = inTank ? 9 : 2.2;
            p.car.vx -= Math.cos(ang) * _cpush;
            p.car.vy -= Math.sin(ang) * _cpush;
        } else {
            p.x -= Math.cos(ang) * 1.15;
            p.y -= Math.sin(ang) * 1.15;
        }
        var _spread = inTank ? 0.02 : (0.012 + (p.recoilHeat || 0) * 0.05);
        if (inTank) {
            spawnBullet(ox, oy, ang + rnd(-_spread, _spread), 900, 'player', true);
            vib(16);
            playSfx('crash', 0.35, 1.0, 0.45);
        } else {
            spawnBullet(ox, oy, ang + rnd(-_spread, _spread), 1280, 'player');
            if (inRange) S.bullets[S.bullets.length - 1].inRange = true;
            vib(6);
            playSfx('gun', 0.62, rnd(0.94, 1.06), 0.36);
        }
        var _puffs = inTank ? 6 : 3;
        var _sparks = inTank ? 8 : 5;
        for (var i = 0; i < _sparks; i++) {
            part(ox, oy, Math.cos(ang) * rnd(40, 190) + rnd(-50, 50), Math.sin(ang) * rnd(40, 190) + rnd(-50, 50), rnd(0.08, 0.2), rnd(1, 2.4), '#ffe6a8', 'spark');
        }
        for (var sm = 0; sm < _puffs; sm++) {
            part(ox + Math.cos(ang) * rnd(2, 10), oy + Math.sin(ang) * rnd(2, 10),
                Math.cos(ang) * rnd(18, 70) + rnd(-14, 14), Math.sin(ang) * rnd(18, 70) + rnd(-14, 14),
                rnd(0.28, 0.5), inTank ? rnd(3.5, 6) : rnd(2.2, 4.2), '#9aa3ad', 'smoke');
        }
        if (!inTank) {
            var _ejx = -Math.sin(ang), _ejy = Math.cos(ang);
            var _cl = rnd(0.45, 0.7);
            S.parts.push({
                x: ox - Math.cos(ang) * 7, y: oy - Math.sin(ang) * 7,
                vx: _ejx * rnd(50, 105) - Math.cos(ang) * rnd(10, 45),
                vy: _ejy * rnd(50, 105) - Math.sin(ang) * rnd(10, 45),
                life: _cl, max: _cl, size: rnd(1.3, 1.8), color: '#f2c15a', kind: 'casing', spin: rnd(10, 18), rot: rnd(0, TAU)
            });
        }
        if (!inTank && p.ammo <= 0) startReload();
        if (!inRange) {
            S.shots = (S.shots || 0) + 1;
            cityShotsHeatCheck();
            scarePeds(playerX(), playerY(), 420);
            if (S.wanted > 0.2 || nearWitness()) crime(0.08);
        }
    }

    function nearWitness() {
        for (var i = 0; i < S.peds.length; i++) {
            if (S.peds[i].state !== 'down' && len(S.peds[i].x - playerX(), S.peds[i].y - playerY()) < 340) return true;
        }
        for (var j = 0; j < S.cars.length; j++) {
            if (S.cars[j].kind === 'police' && !S.cars[j].dead && len(S.cars[j].x - playerX(), S.cars[j].y - playerY()) < 520) return true;
        }
        return false;
    }

    var JOB_DEFS = {
        package: { name: 'Package run', pickup: 'Pick up the package', deliver: 'Deliver it to the drop', pickupTime: 78, deliverTime: 58, base: 320, step: 140, color: '#ffd166' },
        cash: { name: 'Yen pickup', pickup: 'Grab the yen stash', deliver: 'Drop the yen at the hideout', pickupTime: 64, deliverTime: 52, base: 420, step: 160, color: '#ffd166' },
        escort: { name: 'Informant ride', pickup: 'Pick up the informant', deliver: 'Get them to safety', pickupTime: 92, deliverTime: 64, base: 520, step: 180, color: '#ffd166' },
        timed: { name: 'Rush delivery', pickup: 'Rush delivery', deliver: 'Rush it to the drop', pickupTime: 46, deliverTime: 38, base: 260, step: 120, color: '#ff9aa8' },
        vip: { name: 'VIP ride', pickup: 'Pick up the VIP', deliver: 'Take the VIP to the hotel', pickupTime: 90, deliverTime: 56, base: 600, step: 200, color: '#ffd166' },
        fragile: { name: 'Fragile cargo', pickup: 'Collect the fragile cargo', deliver: 'Deliver it in one piece', pickupTime: 74, deliverTime: 50, base: 380, step: 150, color: '#ffd166' },
        night: { name: 'Night courier', pickup: 'Grab the night parcel', deliver: 'Drop it at the lockup', pickupTime: 82, deliverTime: 56, base: 480, step: 170, color: '#ffd166' }
    };
    var JOB_TYPE_KEYS = ['package', 'cash', 'escort', 'timed', 'vip', 'fragile', 'night'];

    function missionRewardFor(type) {
        var def = JOB_DEFS[type] || JOB_DEFS.package;
        return y(def.base + (S.missionsDone || 0) * def.step);
    }

    function startMissionType(type) {
        if (S.taxi && S.taxi.state !== 'paid') { toast('Finish the taxi ride first', '#ff9aa8'); return false; }
        if (S.ambulance && S.ambulance.state !== 'done') { toast('Finish your ambulance ride first', '#ff9aa8'); return false; }
        var m = S.mission;
        if (m.stage !== 'idle') { toast('Finish your current job first', '#ff9aa8'); return false; }
        var key = JOB_DEFS[type] ? type : 'package';
        var def = JOB_DEFS[key];
        var target = randomRoadPoint(700, 2200);
        m.type = key;
        m.stage = 'pickup';
        m.target = target;
        m.x = target.x; m.y = target.y;
        m.timer = def.pickupTime;
        m.title = def.pickup;
        m.reward = missionRewardFor(key);
        toast('Job started · ' + def.name.toLowerCase(), def.color);
        return true;
    }

    function startMission() {
        // you cannot pick up work from the back of a taxi
        if (S.taxi && S.taxi.state !== 'paid') return;
        if (S.ambulance && S.ambulance.state !== 'done') return;
        startMissionType(JOB_TYPE_KEYS[Math.floor(Math.random() * JOB_TYPE_KEYS.length)]);
    }

    function updateMission(dt) {
        var m = S.mission;
        if (!m) return;
        if (m.stage === 'idle') {
            if (S.missionCool <= 0 && len(playerX() - m.x, playerY() - m.y) < 82) startMission();
            return;
        }
        m.timer -= dt;
        if (m.timer <= 0) {
            m.stage = 'idle';
            m.x = S.phone.x; m.y = S.phone.y;
            m.title = 'Find the yellow phone';
            S.missionCool = 6;
            toast('Job failed · out of time', '#ff6f91');
            return;
        }
        if (len(playerX() - m.x, playerY() - m.y) > 86) return;
        if (m.stage === 'pickup') {
            var target = randomRoadPoint(650, 2200);
            m.stage = 'deliver';
            m.target = target;
            m.x = target.x; m.y = target.y;
            var def = JOB_DEFS[m.type] || JOB_DEFS.package;
            m.timer = def.deliverTime;
            m.title = def.deliver;
            toast(def.deliver, '#7dffb0');
        } else {
            S.player.cash += m.reward;
            S.missionsDone += 1;
            try { if (window.trackSeasonChallenge) window.trackSeasonChallenge('vespera_job', 1); } catch (e) {}
            m.stage = 'idle';
            m.x = S.phone.x; m.y = S.phone.y;
            m.title = 'Find the yellow phone';
            S.missionCool = 5;
            m.reward += y(140);
            toast('Job complete · +\u00a5' + (m.reward - y(140)).toLocaleString(), '#7dffb0');
        }
    }

    /* ------------------------- navigation ------------------------- */

    function nodeAt(x, y) {
        return {
            i: clamp(Math.round(x / CELL - 0.5), -GRID, GRID - 1),
            j: clamp(Math.round(y / CELL - 0.5), -GRID, GRID - 1)
        };
    }

    function nodePoint(i, j) {
        return { x: (i + 0.5) * CELL, y: (j + 0.5) * CELL };
    }

    function computeRoute(sx, sy, gx, gy) {
        var a = nodeAt(sx, sy), b = nodeAt(gx, gy);
        var N = GRID * 2;
        var start = (a.j + GRID) * N + (a.i + GRID);
        var goal = (b.j + GRID) * N + (b.i + GRID);
        var pts = [{ x: sx, y: sy }];
        if (start === goal) {
            pts.push({ x: gx, y: gy });
            return pts;
        }
        var prev = new Int32Array(N * N);
        prev.fill(-1);
        prev[start] = start;
        var queue = [start], head = 0, found = false;
        while (head < queue.length) {
            var cur = queue[head++];
            if (cur === goal) { found = true; break; }
            var ci = cur % N, cj = (cur - ci) / N;
            if (ci > 0 && prev[cur - 1] < 0) { prev[cur - 1] = cur; queue.push(cur - 1); }
            if (ci < N - 1 && prev[cur + 1] < 0) { prev[cur + 1] = cur; queue.push(cur + 1); }
            if (cj > 0 && prev[cur - N] < 0) { prev[cur - N] = cur; queue.push(cur - N); }
            if (cj < N - 1 && prev[cur + N] < 0) { prev[cur + N] = cur; queue.push(cur + N); }
        }
        if (!found) {
            pts.push({ x: gx, y: gy });
            return pts;
        }
        var nodePath = [], node = goal;
        while (node !== start) {
            nodePath.push(node);
            node = prev[node];
        }
        nodePath.push(start);
        nodePath.reverse();
        for (var n = 0; n < nodePath.length; n++) {
            var idx = nodePath[n];
            var ii = idx % N, jj = (idx - ii) / N;
            var pt = nodePoint(ii - GRID, jj - GRID);
            var last = pts[pts.length - 1];
            if (len(pt.x - last.x, pt.y - last.y) < 6) continue;
            pts.push(pt);
        }
        var tail = pts[pts.length - 1];
        if (len(gx - tail.x, gy - tail.y) > 6) pts.push({ x: gx, y: gy });
        return pts;
    }

    function navTarget() {
        if (S.waypoint) return { x: S.waypoint.x, y: S.waypoint.y, label: S.waypoint.name, waypoint: true };
        var m = S.mission;
        if (m && m.stage !== 'idle') return { x: m.x, y: m.y, label: m.title, waypoint: false };
        var h = heistTargetPoint();
        if (h) {
            if (h.kind === 'bank' && len(playerX() - h.x, playerY() - h.y) > 2600) return null;
            return { x: h.x, y: h.y, label: h.name, waypoint: false };
        }
        return null;
    }

    function pathLength(pts) {
        var total = 0;
        for (var i = 1; i < pts.length; i++) total += len(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        return total;
    }

    // Prefer a route that leaves in the direction the car is already pointing.
    function routeScore(pts, sx, sy, heading) {
        var total = pathLength(pts);
        if (pts.length > 1) {
            var first = Math.atan2(pts[1].y - sy, pts[1].x - sx);
            var diff = Math.abs(norm(first - heading));
            total += diff > Math.PI * 0.62 ? 2600 : diff * 260;
        }
        return total;
    }

    function routeForPlayer(gx, gy) {
        var p = S.player;
        var sx = playerX(), sy = playerY();
        var best = computeRoute(sx, sy, gx, gy);
        if (!p.car) return best;
        // Also try starting from the next junction ahead, so pulling away never needs a 180.
        var h = p.car.angle;
        var ahead = computeRoute(sx + Math.cos(h) * CELL * 1.1, sy + Math.sin(h) * CELL * 1.1, gx, gy);
        if (ahead.length < 2) return best;
        var merged = [{ x: sx, y: sy }].concat(ahead);
        return routeScore(merged, sx, sy, h) < routeScore(best, sx, sy, h) ? merged : best;
    }

    function updateNav(dt) {
        var n = S.nav, p = S.player;
        if (!p) return;
        var target = navTarget();
        if (!target) {
            n.t = 0;
            n.points = [];
            n.old = null;
            n.mix = 1;
            n.key = '';
            n.dist = 0;
            n.goalX = null; n.goalY = null;
            return;
        }
        if (n.mix < 1) {
            n.mix = Math.min(1, n.mix + dt * 3.2);
            if (n.mix >= 1) n.old = null;
        }
        var px = playerX(), py = playerY();
        var heading = p.car ? p.car.angle : null;
        // Only re-route because of car rotation once it has swung 70° from the heading used last time.
        var turned = heading != null && n.h != null && Math.abs(norm(heading - n.h)) > Math.PI * (70 / 180);
        var key = (target.waypoint ? 'w' : 'm') + '|' + Math.round(target.x) + '|' + Math.round(target.y);
        if (key !== n.key || !n.points.length || len(px - n.px, py - n.py) > 70 || turned) {
            var next = routeForPlayer(target.x, target.y);
            if (n.points.length > 1) { n.old = n.points; n.mix = 0; }
            n.points = next;
            n.key = key;
            n.h = heading;
            n.px = px;
            n.py = py;
            n.t = 0;
        }
        n.goalX = target.x;
        n.goalY = target.y;
        n.dist = len(target.x - px, target.y - py);
        if (target.waypoint && n.dist < 100) {
            var arrived = target.label;
            S.waypoint = null;
            n.points = [];
            n.key = '';
            n.dist = 0;
            toast('Arrived · ' + arrived, '#ffd166');
        }
    }

    /* ------------------------- traffic lights ------------------------- */

    function onRoad(x, y) {
        var mx = ((x - CELL * 0.5) % CELL + CELL) % CELL;
        var my = ((y - CELL * 0.5) % CELL + CELL) % CELL;
        return mx < ROAD / 2 || mx > CELL - ROAD / 2 || my < ROAD / 2 || my > CELL - ROAD / 2;
    }

    function lightState(axis) {
        // Traffic lights removed: every junction flows freely.
        return 'go';
    }

    function checkRedLight(car) {
        var ix = Math.round(car.x / CELL - 0.5), iy = Math.round(car.y / CELL - 0.5);
        var cx = (ix + 0.5) * CELL, cy = (iy + 0.5) * CELL;
        var inside = Math.abs(car.x - cx) < 72 && Math.abs(car.y - cy) < 72;
        if (!inside) { S.inBox = false; return; }
        if (S.inBox) return;
        S.inBox = true;
        if (S.redCd > 0) return;
        if (len(car.vx, car.vy) < 55) return;
        var axis = Math.abs(car.vx) >= Math.abs(car.vy) ? 'x' : 'y';
        if (lightState(axis) === 'stop') {
            crime(0.6, 'running a red light');
            S.redCd = 7;
            toast('RED LIGHT · HEAT +', '#ff9d5c');
        }
    }

    function crime(amount, reason) {
        var before = Math.floor(S.wanted);
        S.wanted = clamp(S.wanted + amount, 0, 6);
        S.wantedCool = 7;
        S.crimes += amount;
        if (reason) S.wantedReason = reason;
        if (Math.floor(S.wanted) > before) S.wantedFlash = 1.7;
    }

    /* ------------------------- update ------------------------- */

    function update(dt) {
        updateFade(dt);
        pollGamepad();
        if (!S.player) return;
        if (S.player.infYen) S.player.cash = Infinity;   // TotallyMason: yen stays infinite
        S.time += dt;
        // automatic tornado timer (moved up so it always runs)
        if (S.started && !S.over && (!cityMp.active || isTotallyMasonCity()) && !S.tornado && !S.tornadoPending) {
            if (!S.tornadoAutoT || S.tornadoAutoT <= 0) S.tornadoAutoT = 100 + Math.random() * 60;
            S.tornadoAutoT -= dt;
            if (S.tornadoAutoT <= 0) {
                S.tornadoAutoT = 100 + Math.random() * 60;
                var _tspot = randomTornadoSpot();
                try { triggerTornado(_tspot.x, _tspot.y, true); } catch (e) { console.error(e); }
            }
        }
        // automatic tsunami timer
        if (S.started && !S.over && (!cityMp.active || isTotallyMasonCity()) && !S.tsunami && !S.tsunamiPending) {
            if (!S.tsunamiAutoT || S.tsunamiAutoT <= 0) S.tsunamiAutoT = 50 + Math.random() * 950;
            S.tsunamiAutoT -= dt;
            if (S.tsunamiAutoT <= 0) {
                S.tsunamiAutoT = 50 + Math.random() * 950;
                try { spawnTsunami(true); } catch (e) { console.error(e); }
            }
        }
        if (S.drinkBoostT > 0) {
            S.drinkBoostT -= dt;
            if (S.drinkBoostT < 0) S.drinkBoostT = 0;
        }
        if (S.drunkT > 0) {
            S.drunkT -= dt;
            if (S.drunkT <= 165 && !S.drunk) { S.drunk = true; S.slightlyDrunk = false; toast('DRUNK', '#ff9aa8'); }
            else if (S.drunkT > 165) { S.slightlyDrunk = true; }
            if (S.drunkT < 0) { S.drunkT = 0; S.drunk = false; S.slightlyDrunk = false; }
        } else {
            S.drunk = false; S.slightlyDrunk = false;
        }
        if (S.crashShake > 0) { S.crashShake -= dt; if (S.crashShake < 0) S.crashShake = 0; }
        if (S.recoilX) S.recoilX += (0 - S.recoilX) * Math.min(1, dt * 16);
        if (S.recoilY) S.recoilY += (0 - S.recoilY) * Math.min(1, dt * 16);
        var _fxState = S.drunk ? 2 : (S.slightlyDrunk ? 1 : 0);
        if (canvas && (_fxState !== _hudFxState || _fxState > 0)) {
            _hudFxState = _fxState;
            canvas.style.filter = _fxState === 2 ? 'blur(4px) hue-rotate(20deg) saturate(1.6)' : (_fxState === 1 ? 'blur(1px) hue-rotate(5deg)' : '');
            if (_fxState === 2) canvas.style.transform = 'scale(1.03) translate(' + (Math.sin(S.time*4)*6) + 'px,' + (Math.cos(S.time*3)*5) + 'px)';
            else if (_fxState === 1) canvas.style.transform = 'scale(1.01) translate(' + (Math.sin(S.time*2)*2) + 'px,0px)';
            else canvas.style.transform = '';
        }
        if (S.started && !S.over && chPhoneOpen && !phonePoweredOff) {
            if (chPhoneApp === 'sugoimed') {
                S.sugoiUiT = (S.sugoiUiT || 0) - dt;
                if (S.sugoiUiT <= 0) { S.sugoiUiT = 0.25; updatePhoneSugoiMedUi(); }
            }
            var interval = cityLowPower ? (chPhoneApp === 'home' ? 60 : 10) : (chPhoneApp === 'home' ? 10 : 3);
            var displayFactor = (cityDisplaySize / 100) * (cityDisplayBrightness / 100);
            if (displayFactor < 0.01) displayFactor = 0.01;
            interval = interval / displayFactor;
            if (S.player && S.player.phoneModel === 'iphone13') interval = interval / 3.333;
            if (cityBatteryDrainInterval !== interval) {
                cityBatteryDrainInterval = interval;
                cityBatteryDrainT = 0;
            }
            cityBatteryDrainT += dt;
            if (cityBatteryDrainT >= interval) {
                cityBatteryDrainT -= interval;
                if (cityBattery > 0) { cityBattery -= 1; saveBattery(); }
                cityPhoneUpdateBatteryState();
            }
        }
        if (S.started && !S.over) {
            if (S.tempTimer == null) S.tempTimer = 0;
            S.tempTimer += dt;
            if (S.tempTimer >= 60) {
                S.tempTimer -= 60;
                S.tempTick = (S.tempTick || 0) + 1;
                S.temp = clamp((S.temp != null ? S.temp : 30) + cityTempStep(S.tempTick), 0, 50);
            }
            if (S.temp > 40 && S.player && !S.godHealth) {
                S.cookT = (S.cookT || 0) + dt;
                while (S.cookT >= 1 && !S.over) {
                    S.cookT -= 1;
                    S.player.hp = Math.max(0, (S.player.hp || 0) - 1);
                    if (S.player.hp <= 0) {
                        S.killReason = 'Cooked in the extreme heat.';
                        gameOver();
                        break;
                    }
                }
            } else {
                S.cookT = 0;
            }
            cityBatteryUsageT += dt;
            if (cityBatteryUsageT >= 60) {
                cityBatteryUsageT -= 60;
                var used = cityBatteryLast - cityBattery;
                if (used < 0) used = 0;
                cityBatteryUsage.push(used);
                if (cityBatteryUsage.length > 5) cityBatteryUsage.shift();
                saveBatteryUsage();
                cityBatteryLast = cityBattery;
            }
        }
        // keep routing to a tracked remote player up to date
        if (S.waypoint && S.waypoint.targetId && cityMp.active) {
            var tr = cityMp.remotes[S.waypoint.targetId];
            if (tr && tr.mode === 'city') {
                var snapped = snapRoad(tr.x, tr.y);
                S.waypoint.x = snapped.x; S.waypoint.y = snapped.y;
                S.nav.key = '';
            } else {
                S.waypoint.targetId = null;
            }
        }
        if (S.mapOpen) {
            if (S.tornadoPending) {
                var _tpMap = S.tornadoPending;
                var _secLeftMap = Math.max(0, (_tpMap.activateAt - Date.now()) / 1000);
                tornadoWarnTick(_secLeftMap, _tpMap.ef);
            }
            if (S.tsunamiPending) {
                var _tspMap = S.tsunamiPending;
                var _tsSecLeftMap = Math.max(0, (_tspMap.activateAt - Date.now()) / 1000);
                tsunamiWarnTick(_tsSecLeftMap);
            }
            return;
        }
        if (S.toastT > 0) S.toastT -= dt;
        if (S.talk) { S.talk.t -= dt; if (S.talk.t <= 0) S.talk = null; }
        if (S.cam.killZoomT > 0) {
            S.cam.killZoomT -= dt;
            var _kzb = clamp(Math.min(W / 1180, H / 760), 0.6, 1.35) * 1.5;
            if (S.cam.killZoomT <= 0) { S.cam.killZoomT = 0; S.cam.zoom = _kzb; }
            else { S.cam.zoom = _kzb * (1 + 0.25 * (S.cam.killZoomT / 0.2)); }
        }
        if (S.npcChat) {
            var _np = S.npcChat.ped;
            var _pp = S.player;
            if (!_np || !_pp || _np.state === 'down') { S.npcChat = null; }
            else {
                var _dd = len(_np.x - _pp.x, _np.y - _pp.y);
                if (_dd > 200) { S.npcChat = null; speak((_np.name || 'Local'), '...'); }
                else { S.npcChat.distance = _dd; }
            }
        }
        if (S.hintT > 0) S.hintT -= dt;
        if (S.wantedFlash > 0) S.wantedFlash -= dt;
        if (S.missionCool > 0) S.missionCool -= dt;
        if (S.heistCool > 0) S.heistCool -= dt;
        if (S.player && S.player.hp !== S._hpLast) { S._hpLast = S.player.hp; S.saveT = 0.1; }
        if (S.player) {
            if (S.hpLag == null) S.hpLag = S.player.hp;
            if (S.hpLag > S.player.hp) S.hpLag = Math.max(S.player.hp, S.hpLag - dt * (10 + (S.hpLag - S.player.hp) * 2.2));
            else S.hpLag = S.player.hp;
        }
        if (S.saveT > 0) { S.saveT -= dt; if (S.saveT <= 0) writeSave(); }

        // stream the city in chunks: generate ahead, discard what is behind
        streamWorld(false);
        streamTick();
        var pd = districtAt(Math.round(playerX() / CELL), Math.round(playerY() / CELL));
        if (pd !== S.district) {
            if (S.district) toast(districtName(pd), '#5fe7ff');
            S.district = pd;
        }

        var p = S.player;
        if (p.fireCd > 0) p.fireCd -= dt;
        if (p.fireKick > 0) p.fireKick = Math.max(0, p.fireKick - dt * 11);
        if (p.muzzleT > 0) p.muzzleT = Math.max(0, p.muzzleT - dt);
        if (p.recoilHeat > 0) p.recoilHeat = Math.max(0, p.recoilHeat - dt * 1.3);
        if (p.hurtT > 0) { p.hurtT = Math.max(0, p.hurtT - dt); if (p.hurtT === 0) p.hurtAng = 0; }
        if (p.pushVx) { p.pushVx *= Math.max(0, 1 - 7 * dt); if (Math.abs(p.pushVx) < 4) p.pushVx = 0; }
        if (p.pushVy) { p.pushVy *= Math.max(0, 1 - 7 * dt); if (Math.abs(p.pushVy) < 4) p.pushVy = 0; }
        if (S.hurtFlash > 0) S.hurtFlash = Math.max(0, S.hurtFlash - dt * 2.2);
        if (S.hurtDirT > 0) S.hurtDirT = Math.max(0, S.hurtDirT - dt);
        if (p.reload > 0) {
            p.reload -= dt;
            if (p.reload <= 0) { p.reload = 0; p.ammo = 12; }
        }
        if (S.redCd > 0) S.redCd -= dt;
        if (S.jailed) {
            if (S.jailT > 0) S.jailT -= dt;
            if (S.scene === 'wh' && S.wh) {
                updatePlayerIndoor(dt);
                updateWhScene(dt);
                cityMpUpdate(dt);
                updateCamera(dt);
                clampWhCamera();
                updateParticles(dt);
                updateQuake(dt);
            }
            if (S.jailT <= 0) releaseFromJail();
            return;
        }
        if (S.scene === 'wh') {
            updatePlayerIndoor(dt);
            updateWhScene(dt);
            cityMpUpdate(dt);
            if (S.wh && S.wh.kind === 'shooting') {
                if (keys.fire) firePlayer();
                updateRangeBullets(dt);
            }
            updateCamera(dt);
            clampWhCamera();
            updateParticles(dt);
            coolHeatIndoors(dt);
            updateQuake(dt);
            return;
        }
        var animating = updateAnim(dt);
        if (keys.fire) firePlayer();

        if (!animating) {
            if (p.car) {
                updatePlayerCar(dt);
            } else updatePlayerFoot(dt);
        }
        updateHide();
        updateArrest(dt);
        checkWhJob(dt);
        updateHeist(dt);

        updateCamera(dt);
        updateTraffic(dt);
        updateBoats(dt);
        updatePolice(dt);
        updateHelis(dt);
        updateCars(dt);
        updateTaxi(dt);
        updateAmbulance(dt);
        updatePedAmbulances(dt);
        updatePeds(dt);
        if (S.tornado) {
            for (var _ti = S.cars.length - 1; _ti >= 0; _ti--) {
                var _car = S.cars[_ti];
                if (!_car || _car.dead || _car.removed || _car.heli || _car.boat) continue;
                if (_car.driver === 'ai' || _car.police || _car === S.player.car) continue;
                tornadoSuckCar(_car, S.tornado, dt);
            }
            var _tn = S.tornado;
            // move the tornado in a random cardinal direction at a random speed
            var _age = S.time - _tn.start;
            var _seg = Math.floor(_age / 2.5);
            var _dir = _seg % 4; // 0 up, 1 right, 2 down, 3 left
            var _speedTier = Math.floor(_age / 2.0) % 3; // 0 slow, 1 medium, 2 fast
            var _efm = (_tn.ef != null) ? _tn.ef : 4;
            var _baseSpeed = 80 + _efm * 25;
            var _speed = [_baseSpeed, _baseSpeed * 2, _baseSpeed * 3.5][_speedTier];
            var _vx = 0, _vy = 0;
            if (_dir === 0) _vy = -_speed;
            else if (_dir === 1) _vx = _speed;
            else if (_dir === 2) _vy = _speed;
            else _vx = -_speed;
            _tn.x += _vx * dt;
            _tn.y += _vy * dt;
            _tn.x = clamp(_tn.x, WORLD_MIN, WORLD_MAX);
            _tn.y = clamp(_tn.y, WORLD_MIN, WORLD_MAX);
            if (Math.random() < dt * 50) part(_tn.x + rnd(-60, 60), _tn.y + rnd(-60, 60), rnd(-180, 180), rnd(-320, -180), rnd(0.4, 1.0), rnd(3, 10), '#d8c8a0', 'smoke');
            if (Math.random() < dt * 28) part(_tn.x + rnd(-25, 25), _tn.y + rnd(-25, 25), rnd(-140, 140), rnd(-260, -140), rnd(0.3, 0.8), rnd(3, 8), '#9fdcff', 'smoke');
            if (S.time - _tn.start >= _tn.dur) S.tornado = null;
            var _tdd = len(_tn.x - playerX(), _tn.y - playerY());
            var _tvol = clamp(1 - _tdd / 3750, 0.12, 0.62);
            setAudioLoop('tornado', 'earthquake', _tvol, 0.5, clamp((_tn.x - playerX()) / 900, -1, 1));
        } else {
            stopAudioLoop('tornado');
        }
        updateZoo(dt);
        updateBullets(dt);
        updateParticles(dt);
        updatePickups(dt);
        updateQuake(dt);
        if (S.tornadoPending) {
            var _tp = S.tornadoPending;
            var _secLeft = Math.max(0, (_tp.activateAt - Date.now()) / 1000);
            tornadoWarnTick(_secLeft, _tp.ef);
            if (Date.now() >= _tp.activateAt) {
                var _ageOffset = Math.max(0, (Date.now() - _tp.startedAt) / 1000);
                var _ef = (_tp.ef != null) ? _tp.ef : 4;
                S.tornado = { x: _tp.x, y: _tp.y, start: S.time - _ageOffset, dur: 12 + _ef * 2, radius: 2250 + _ef * 500, ef: _ef };
                S.temp = clamp(((S.temp != null ? S.temp : 30) + 1), 0, 50);
                S.tornadoPending = null;
                tornadoWarnHide();
                for (var _bp = 0; _bp < 48; _bp++) part(_tp.x + rnd(-20, 20), _tp.y + rnd(-20, 20), rnd(-320, 320), rnd(-320, 320), rnd(0.4, 1.2), rnd(4, 12), _bp < 24 ? '#9fdcff' : '#ffe6a8', 'smoke');
                try { playSfx('earthquake', 1, 0.6, 0, 0); } catch (e) {}
                toast('\ud83c\udf2a\ufe0f Tornado!', '#9fdcff');
                vib(300);
            }
        }
        if (S.tsunamiPending) {
            var _tsp = S.tsunamiPending;
            var _tsSecLeft = Math.max(0, (_tsp.activateAt - Date.now()) / 1000);
            tsunamiWarnTick(_tsSecLeft);
            if (Date.now() >= _tsp.activateAt) {
                S.tsunami = { start: S.time, dur: 60 };
                S.temp = clamp(((S.temp != null ? S.temp : 30) - 1), 0, 50);
                S.tsunamiPending = null;
                tsunamiWarnHide();
                toast('🌊 Tsunami!', '#9fdcff');
                vib(500);
            }
        }
        if (S.tsunami) {
            var _ts = S.tsunami;
            var _tsAge = S.time - _ts.start;
            var _tsProgress;
            var _tsReceding = false;
            if (_tsAge < _ts.dur) {
                _tsProgress = (_tsAge / _ts.dur) * 40;
            } else {
                _tsReceding = true;
                var _rrAge = _tsAge - _ts.dur;
                var _rrDur = 20;
                _tsProgress = 40 * (1 - _rrAge / _rrDur);
                if (_tsProgress < 0) _tsProgress = 0;
            }
            if (_tsProgress > 40) _tsProgress = 40;
            _ts.progress = _tsProgress;
            _ts.receding = _tsReceding;
            // sweep cars and peds in flooded zone (only while flooding)
            if (!_tsReceding) {
            for (var _tsi = S.cars.length - 1; _tsi >= 0; _tsi--) {
                var _tsc = S.cars[_tsi];
                if (!_tsc || _tsc.dead || _tsc.removed || _tsc.heli || _tsc.boat) continue;
                var _tscd = coastDistAt(_tsc.x, _tsc.y);
                if (_tscd > 0 && _tscd <= _tsProgress) {
                    for (var _tsk = 0; _tsk < 12; _tsk++) part(_tsc.x + rnd(-8, 8), _tsc.y + rnd(-8, 8), rnd(-200, 200), rnd(-300, -120), rnd(0.3, 0.9), rnd(3, 8), '#9fdcff', 'smoke');
                    if (_tsc === S.player.car) { S.player.car = null; S.player.x = _tsc.x; S.player.y = _tsc.y; toast('Your car was swept away!', '#ff6f91'); }
                    _tsc.remove = true; _tsc.removed = true;
                }
            }
            for (var _tsp2 = S.peds.length - 1; _tsp2 >= 0; _tsp2--) {
                var _tsped = S.peds[_tsp2];
                if (!_tsped || _tsped.dead) continue;
                var _tspd = coastDistAt(_tsped.x, _tsped.y);
                if (_tspd > 0 && _tspd <= _tsProgress) { S.peds.splice(_tsp2, 1); }
            }
            // player on foot
            if (S.player && !S.player.car) {
                var _tsppd = coastDistAt(S.player.x, S.player.y);
                if (_tsppd > 0 && _tsppd <= _tsProgress) {
                    if (!S.godHealth) {
                        S.player.hp = Math.max(0, (S.player.hp || 100) - 40 * dt);
                        if (S.player.hp <= 0 && !S.over) { S.over = true; S.started = false; S.tsunami = null; tsunamiWarnHide(); toast('Swept away by the tsunami', '#ff6f91'); }
                    }
                }
            }
            }
            if (_tsAge >= _ts.dur + 20) {
                S.tsunami = null;
                S.temp = clamp(((S.temp != null ? S.temp : 30) - 1), 0, 50);
                tsunamiWarnHide();
                toast('The water receded', '#7dffb0');
            }
        }
        chStocksT += dt;
        if (chStocksT >= 4) {
            chStocksT = 0;
            for (var _si = 0; _si < chStocks.length; _si++) {
                chStocks[_si].price = Math.max(1, Math.round(chStocks[_si].price + rnd(-12, 12)));
            }
            if (chPhoneApp === 'stocks') updatePhoneStocksUi();
        }
        updateMission(dt);
        updateNav(dt);
        cityMpUpdate(dt);
        updateWanted(dt);
        collideCars();
        checkFootTraffic();

        // burn off the heat — ducking into a warehouse bay cools it fast
        if (S.hidden) {
            S.wantedCool = 0;
            S.wanted = Math.max(0, S.wanted - dt * 0.8);
            if (S.wanted <= 0.05) clearPolice();
        } else {
            S.lastSeen.x = playerX();
            S.lastSeen.y = playerY();
            if (S.wantedCool > 0) S.wantedCool -= dt;
            else if (S.wanted > 0) S.wanted = Math.max(0, S.wanted - dt * 0.24);
            if (S.wanted <= 0.05) clearPolice();
        }
        var _partCap = (window.innerWidth < 700 || window.innerHeight < 520) ? 140 : 240;
        if (S.parts.length > _partCap) S.parts.splice(0, S.parts.length - _partCap);
        if (S.skids.length > 300) S.skids.splice(0, S.skids.length - 300);
    }

    function coolHeatIndoors(dt) {
        if (S.wanted <= 0) return;
        S.wantedCool = 0;
        S.wanted = Math.max(0, S.wanted - dt * 0.62);
        if (S.wanted <= 0.05) clearPolice();
    }

    /* Once the heat is gone, every cop on the map goes with it: cruisers,
       tanks, roadblocks, foot officers and the chopper. */
    function clearPolice() {
        var mine = S.player && S.player.car;
        var any = S.wanted > 0 || S.footCops.length > 0 || S.helis.length > 0;
        if (!any) {
            for (var i = 0; i < S.cars.length; i++) {
                if (S.cars[i].police && S.cars[i] !== mine) { any = true; break; }
            }
        }
        if (!any) return;
        S.wanted = 0;
        S.wantedCool = 0;
        S.arrestT = 0;
        S.copTimer = 5;
        S.roadblockTimer = 3;
        S.footCops = [];
        S.helis = [];
        S.cars = S.cars.filter(function (c) { return !c.police || c === mine || c.garage || c.keepForArrest; });
    }

    function updateHide() {
        var p = S.player;
        var was = S.hidden;
        S.hidden = false;
        if (p && !p.car) {
            for (var i = 0; i < S.buildings.length; i++) {
                var b = S.buildings[i];
                if (!b.bay) continue;
                if (inBay(b, p.x, p.y)) { S.hidden = true; break; }
            }
        }
        if (S.hidden && !was) toast('Hidden in the warehouse', '#7dffb0');
    }

    function updateWanted(dt) {
        S.tankTimer = Math.max(0, S.tankTimer - dt);
        S.heliTimer = Math.max(0, S.heliTimer - dt);
        if (S.wanted <= 0.35) {
            if (S.helis.length) S.helis = [];
            if (S.footCops.length) S.footCops = [];
            if (S.cars.length > 60) S.cars = S.cars.filter(function (c) { return !c.remove; });
            return;
        }
        if (S.wanted >= 3.95 && S.tankTimer <= 0) {
            var tankCount = 0;
            for (var t = 0; t < S.cars.length; t++) {
                if (S.cars[t].tank && S.cars[t].police && !S.cars[t].dead && S.cars[t] !== S.player.car) tankCount++;
            }
            var tankCap = S.wanted >= 5.95 ? 3 : 1;
            if (tankCount < tankCap) {
                spawnTank();
                S.tankTimer = S.wanted >= 5.95 ? 12 : 34;
            }
        }
        if (S.wanted >= 4.95 && S.heliTimer <= 0) {
            var heliCap = S.wanted >= 5.95 ? 3 : 1;
            if (S.helis.length < heliCap) {
                spawnHeli();
                S.heliTimer = S.wanted >= 5.95 ? 18 : 55;
            }
        }
        if (S.wanted < 3.4 && S.helis.length) S.helis = [];
        // roadblocks at every wanted level
        S.roadblockTimer -= dt;
        if (S.wanted > 0.35 && S.roadblockTimer <= 0) {
            spawnRoadblock();
            S.roadblockTimer = S.wanted >= 3 ? 9 : 13;
        }
        if (S.wanted <= 0.35) {
            for (var rb = 0; rb < S.cars.length; rb++) {
                if (S.cars[rb].kind === 'roadblock') S.cars[rb].remove = true;
            }
        }
        var level = Math.min(6, Math.ceil(S.wanted));
        S.copCap = level <= 1 ? 5 : (level >= 6 ? 15 : 10);
        var live = 0;
        for (var i = 0; i < S.cars.length; i++) {
            if (S.cars[i].kind === 'police' && !S.cars[i].dead && !S.cars[i].tank) live++;
        }
        S.copTimer -= dt;
        if (live < S.copCap && S.copTimer <= 0) {
            spawnCop();
            S.copTimer = level <= 1 ? 1.7 : (level >= 6 ? 0.7 : 1.1);
        }
        updateFootCops(dt, level);
    }

    function updateShopsMusic(dt) {
        // Play Don Don Donki music when player is near a yatai/stall (food cart)
        var p = S.player;
        if (!p) return;
        
        var closestDist = 9999;
        for (var i = 0; i < S.props.length; i++) {
            var pr = S.props[i];
            if (pr.kind !== 'stall') continue;
            var d = len(p.x - pr.x, p.y - pr.y);
            if (d < closestDist) closestDist = d;
        }
        
        var vol = clamp(1 - closestDist / 200, 0, 1);
        if (!S.donDonMusicPlaying) {
            if (vol > 0.1) {
                setAudioLoop('dontdontdonki', 'dontdontdonki', vol, 1, 0);
                S.donDonMusicPlaying = true;
            }
        } else {
            setAudioLoop('dontdontdonki', 'dontdontdonki', vol, 1, 0);
            if (vol < 0.05) {
                setAudioLoop('dontdontdonki', 'dontdontdonki', 0, 1, 0);
                S.donDonMusicPlaying = false;
            }
        }
    }

    function spawnFootCop(swat) {
        var ang = Math.random() * TAU;
        var off = rnd(620, 980);
        S.footCops.push({
            x: clamp(playerX() + Math.cos(ang) * off, WORLD_MIN + 40, WORLD_MAX - 40),
            y: clamp(playerY() + Math.sin(ang) * off, WORLD_MIN + 40, WORLD_MAX - 40),
            angle: Math.random() * TAU, anim: Math.random() * 6,
            shootCd: swat ? rnd(0.6, 1.2) : rnd(0.8, 1.8),
            hp: swat ? 170 : 68, offT: 0, swat: !!swat
        });
    }

    function updateFootCops(dt, level) {
        if (level < 2) {
            if (S.footCops.length) S.footCops = [];
            return;
        }
        S.footTimer -= dt;
        var footCap = level >= 6 ? 40 : 25;
        var swatChance = level >= 6 ? 1 : (level >= 4 ? 0.45 : 0);
        if (S.footCops.length < footCap && S.footTimer <= 0) {
            spawnFootCop(level >= 2 && (level >= 6 || Math.random() < swatChance));
            S.footTimer = level >= 6 ? 0.06 : (level >= 4 ? 0.12 : 0.16);
        }
        var tx = S.hidden ? S.lastSeen.x : playerX();
        var ty = S.hidden ? S.lastSeen.y : playerY();
        for (var i = S.footCops.length - 1; i >= 0; i--) {
            var c = S.footCops[i];
            c.anim += dt * 13;
            c.shootCd -= dt;
            var dx = tx - c.x, dy = ty - c.y;
            var d = len(dx, dy) || 1;
            if (d > 2800) { S.footCops.splice(i, 1); continue; }
            if (!inView(c.x, c.y, 80)) c.offT = (c.offT || 0) + dt;
            else c.offT = 0;
            if (c.offT > 2.2 && d > 950) {
                S.footCops.splice(i, 1);
                S.footTimer = Math.min(S.footTimer || 0, 0.08);
                continue;
            }
            c.angle += norm(Math.atan2(dy, dx) - c.angle) * Math.min(1, dt * 6);
            if (d > 120) {
                var step = c.swat ? 156 : 134;
                var nx = c.x + Math.cos(c.angle) * step * dt;
                var ny = c.y + Math.sin(c.angle) * step * dt;
                var fixed = pushCircle(nx, ny, 9);
                c.x = clamp(fixed.x, WORLD_MIN + 30, WORLD_MAX - 30);
                c.y = clamp(fixed.y, WORLD_MIN + 30, WORLD_MAX - 30);
            }
            if (!S.hidden && d < 440 && c.shootCd <= 0 && lineClear(c.x, c.y, tx, ty)) {
                var aim = Math.atan2(dy, dx) + rnd(-0.09, 0.09);
                spawnBullet(c.x + Math.cos(aim) * 14, c.y + Math.sin(aim) * 14, aim, 900, 'cop');
                c.shootCd = rnd(1.1, 2.2);
                playSfx('gun', clamp(1 - d / 1100, 0, 1) * 0.4, rnd(0.92, 1.06), 0.34, clamp((c.x - playerX()) / 700, -1, 1));
            }
        }
    }

    function updatePlayerFoot(dt) {
        var p = S.player;
        if (S.tornado) {
            var tn = S.tornado;
            var cx = tn.x, cy = tn.y, R = tn.radius || 3000;
            var dx = cx - p.x, dy = cy - p.y, d = len(dx, dy);
            if (d < R) {
                if (d < 50 && !S.godHealth) { S.killReason = 'Sucked into a tornado.'; S.tornado = null; S.tornadoPending = null; tornadoWarnHide(); try { stopAudioLoop('tornado'); } catch (e) {} cityTogglePhone(false); gameOver(); return; }
                var nx = dx / (d || 1), ny = dy / (d || 1);
                var age = S.time - tn.start;
                var _efp = (tn.ef != null) ? tn.ef : 4;
                var pullBase = (800 + _efp * 150) * (0.6 + Math.min(1, age / Math.max(0.1, tn.dur)) * 0.4);
                var force = pullBase * (1 - d / R);
                p.vx = ((p.vx || 0) * 0.95) + nx * force * dt;
                p.vy = ((p.vy || 0) * 0.95) + ny * force * dt;
                p.x += p.vx * dt; p.y += p.vy * dt;
                var fixed = pushCircle(p.x, p.y, 11);
                p.x = clamp(fixed.x, WORLD_MIN, WORLD_MAX);
                p.y = clamp(fixed.y, WORLD_MIN, WORLD_MAX);
            }
        }
        // a passenger rides along in another player's car, so no walking
        if (cityMp.rideId) return;
        var ox = p.x, oy = p.y;
        var dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
        var dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
        p.sprint = !!(keys.shift);
        var speed = (p.sprint ? 188 : 122) * (S.drinkBoostT > 0 ? 2 : 1);
        if (dx || dy) {
            var m = len(dx, dy);
            dx /= m; dy /= m;
            p.x += dx * speed * dt;
            p.y += dy * speed * dt;
            if (!pointer.active) p.angle = Math.atan2(dy, dx);
            p.footAnim += dt * (p.sprint ? 15 : 10);
        } else {
            p.footAnim += dt * 2;
        }
        if (p.pushVx || p.pushVy) {
            p.x += p.pushVx * dt;
            p.y += p.pushVy * dt;
        }
        var fixed = pushCircle(p.x, p.y, 11);
        p.x = clamp(fixed.x, WORLD_MIN, WORLD_MAX);
        p.y = clamp(fixed.y, WORLD_MIN, WORLD_MAX);
        // a warehouse bay is walkable, the rest of the footprint is solid wall
        if (insideBuildingRaw(p.x, p.y) && !inAnyBay(p.x, p.y)) { p.x = ox; p.y = oy; }
        if (!isLandPos(p.x, p.y)) {
            if (isLandPos(ox, oy)) { p.x = ox; p.y = oy; }
            else { p.x = RB_X; p.y = RB_Y + 42; }
        }
        if (pointer.active) p.aim = aimAngle();
        else p.aim = p.angle;
    }

    function updatePlayerCar(dt) {
        var p = S.player, car = p.car;
        // A hired taxi drives itself — the player is a passenger.
        if (S.taxi && S.taxi.state === 'riding' && car === S.taxi.car) return;
        if (S.ambulance && S.ambulance.state === 'riding' && car === S.ambulance.car) return;
        if (S.tornado && car && !car.heli) {
            var _tdp = len(car.x - S.tornado.x, car.y - S.tornado.y);
            if (_tdp < (S.tornado.radius || 3000)) {
                tornadoSuckCar(car, S.tornado, dt);
                p.x = car.x; p.y = car.y; p.aim = car.angle;
                return;
            }
        }
        var fx = Math.cos(car.angle), fy = Math.sin(car.angle);
        var rx = -fy, ry = fx;
        var vl = car.vx * fx + car.vy * fy;
        var vt = car.vx * rx + car.vy * ry;
        var throttle = keys.w || keys.arrowup;
        var brake = keys.s || keys.arrowdown;
        var hand = !!keys[' '];
        var maxFwd = car.maxFwd || (car.tank ? 380 : 520);
        var accel = car.accel || (car.tank ? 300 : 450);
        var reverseAccel = car.reverseAccel || (car.tank ? 240 : 350);
        var brakeDecel = car.brakeDecel || (car.tank ? 900 : 1250);
        var turnRate = car.turnRate || (car.tank ? 2.05 : 3.0);
        var grounded = !car.heli && !car.boat;
        var driftT = car.driftT || 0;
        if (grounded && hand && Math.abs(vl) > 80) driftT = Math.max(driftT, 1.2);
        else if (driftT > 0) driftT = Math.max(0, driftT - dt);
        car.driftT = driftT;
        var grip;
        if (grounded) {
            if (car.tank) grip = hand ? 2.2 : 6.4;
            else if (hand) grip = car.style === 'drift' ? 0.8 : 1.05;
            else if (driftT > 0) grip = throttle ? 2.4 : 3.6;
            else grip = car.style === 'drift' ? 5.6 : 7.2;
        } else {
            grip = hand ? 1.9 : (car.tank ? 6.4 : 8.8);
        }
        // ADAS: adaptive cruise control
        var adasTargetMph = 0;
        if (S.adas && S.player && S.player.car === car) {
            var _lead = null, _leadGap = Infinity;
            var _cars2 = S.cars || [];
            for (var _ai = 0; _ai < _cars2.length; _ai++) {
                var _oc = _cars2[_ai];
                if (!_oc || _oc.dead || _oc.remove || _oc === car) continue;
                var _crx = _oc.x - car.x, _cry = _oc.y - car.y;
                var _fwd = fx * _crx + fy * _cry;
                if (_fwd < 0) continue;
                var _lat = Math.abs(fx * _cry - fy * _crx);
                if (_lat > 12) continue;
                if (_fwd < _leadGap) { _leadGap = _fwd; _lead = _oc; }
            }
            S.adasLeadGap = _lead ? Math.round(_leadGap) : null;
            var _cruiseMph = 80;
            var _turning = keys['a'] || keys['d'] || keys['arrowleft'] || keys['arrowright'];
            if (_turning) { if (!S.adasTurnT) S.adasTurnT = 0; S.adasTurnT += dt; }
            else S.adasTurnT = 0;
            // detect intersection: near a road crossing
            var _nearIntersect = (Math.abs(car.x % CELL) < 100 || Math.abs(car.x % CELL) > CELL - 100) && (Math.abs(car.y % CELL) < 100 || Math.abs(car.y % CELL) > CELL - 100);
            if (S.adasTurnT >= 1) _cruiseMph = 50;
            else if (S.adasTurnT >= 0.5) _cruiseMph = 75;
            else if (S.adasTurnT >= 0.3) _cruiseMph = 90;
            if (_nearIntersect) _cruiseMph = Math.min(_cruiseMph, 80);
            var _veryClose = (Math.abs(car.x % CELL) < 40 || Math.abs(car.x % CELL) > CELL - 40) && (Math.abs(car.y % CELL) < 40 || Math.abs(car.y % CELL) > CELL - 40);
            if (_veryClose) _cruiseMph = Math.min(_cruiseMph, 50);
            var _targetSpeed = _cruiseMph * 4.47;
            if (_lead) {
                var _leadSpeed = _lead.speed || 0;
                if (_leadGap < 200 && _leadSpeed < _targetSpeed) _targetSpeed = _leadSpeed;
                if (_leadGap < 80) _targetSpeed = Math.min(_targetSpeed, _leadSpeed);
            }
            // keep safe gap to car behind
            var _behind = null, _behindGap = Infinity;
            for (var _bi = 0; _bi < _cars2.length; _bi++) {
                var _bc = _cars2[_bi];
                if (!_bc || _bc.dead || _bc.remove || _bc === car) continue;
                var _brx = _bc.x - car.x, _bry = _bc.y - car.y;
                var _bfwd = fx * _brx + fy * _bry;
                if (_bfwd >= 0) continue;
                var _blat = Math.abs(fx * _bry - fy * _brx);
                if (_blat > 12) continue;
                var _bgap = -_bfwd;
                if (_bgap < _behindGap) { _behindGap = _bgap; _behind = _bc; }
            }
            if (_behind && _behindGap < 60) {
                var _bspeed = _behind.speed || 0;
                if (_bspeed > vl) _targetSpeed = Math.max(_targetSpeed, _bspeed);
            }
            // slow for pedestrians ahead
            var _peds = S.peds || [];
            for (var _pi = 0; _pi < _peds.length; _pi++) {
                var _ped = _peds[_pi];
                if (!_ped) continue;
                var _prx = _ped.x - car.x, _pry = _ped.y - car.y;
                var _pfwd = fx * _prx + fy * _pry;
                if (_pfwd < 0 || _pfwd > 120) continue;
                var _plat = Math.abs(fx * _pry - fy * _prx);
                if (_plat > 8) continue;
                if (_pfwd < 40) _targetSpeed = 0;
                else _targetSpeed = Math.min(_targetSpeed, 20 * 4.47);
            }
            // smooth target speed
            if (S.adasSmoothSpeed === undefined) S.adasSmoothSpeed = vl;
            S.adasSmoothSpeed += (_targetSpeed - S.adasSmoothSpeed) * Math.min(1, dt * 1.5);
            var _smoothTarget = S.adasSmoothSpeed;
            adasTargetMph = Math.round(_smoothTarget / 4.47);
            S.adasTargetMph = adasTargetMph;
            // apply control
            if (vl < _smoothTarget - 3) { throttle = true; brake = false; }
            else if (vl > _smoothTarget + 3) { throttle = false; brake = true; }
            else { throttle = false; brake = false; }
            // steer to stay in lane (keep current, no active steering change)
        }
        if (!S.adas) { S.adasTargetMph = 0; S.adasSmoothSpeed = undefined; S.adasLeadGap = null; }
        // Emergency avoidance: predict pedestrian collisions up to 5s ahead.
        var _emerg = false;
        var _avoidDir = 0;
        var _steerSum = 0;
        var _ttc = Infinity;
        try {
            var _cvx = car.vx || 0, _cvy = car.vy || 0;
            var _peds = (S.peds || []);
            for (var _pi = 0; _pi < _peds.length; _pi++) {
                var _ped = _peds[_pi];
                if (!_ped || _ped.dead) continue;
                var _prx = _ped.x - car.x, _pry = _ped.y - car.y;
                var _dist = Math.sqrt(_prx * _prx + _pry * _pry);
                if (_dist > 120) continue;
                var _fx = Math.cos(car.angle || 0), _fy = Math.sin(car.angle || 0);
                if (_fx * _prx + _fy * _pry < 0) continue; // ped behind
                var _plat = Math.abs(_fx * _pry - _fy * _prx);
                if (_plat > 8) continue; // not in my path
                var _psp = _ped.speed || 0;
                var _pvx = Math.cos(_ped.angle || 0) * _psp;
                var _pvy = Math.sin(_ped.angle || 0) * _psp;
                var _rvx = _pvx - _cvx, _rvy = _pvy - _cvy;
                var _rr = _rvx * _rvx + _rvy * _rvy;
                if (_rr < 1e-6) continue;
                var _t = -(_prx * _rvx + _pry * _rvy) / _rr;
                if (_t < 0 || _t > 2) continue;
                var _cx = _prx + _rvx * _t, _cy = _pry + _rvy * _t;
                var _cd = Math.sqrt(_cx * _cx + _cy * _cy);
                if (_cd > 26) continue;
                _emerg = true;
                _ttc = Math.min(_ttc, _t);
                var _cross = _cvx * _pry - _cvy * _prx;
                _steerSum += _cross > 0 ? 1 : -1;
                try { _ped._hlUntil = (S.time || 0) + 2; } catch (e) {}
            }
            // Car avoidance disabled: was braking for cars on the left/right.
        } catch (e) {}
        if (_steerSum !== 0) _avoidDir = _steerSum > 0 ? 1 : -1;
        if (_emerg) {
            var _tStop = Math.abs(vl) / (brakeDecel || 1250);
            if (_ttc > _tStop + 0.4) {
                // enough time: brake
                throttle = false;
                brake = true;
            } else if (Math.abs(vl) >= 60) {
                // not enough time: gentle swerve + brake
                throttle = false;
                brake = true;
                car._emergSteer = Math.max(-1, Math.min(1, _steerSum)) * 0.55;
                car._swerveUntil = (S.time || 0) + 0.8;
            } else {
                // too slow to swerve safely: brake hard
                throttle = false;
                brake = true;
                car._emergSteer = 0;
            }
        }
        if (!_emerg) { car._emergSteer = 0; car._swerveUntil = 0; }
        if (throttle) vl += (vl < -10 ? 880 : accel) * dt;
        if (brake) {
            if (_emerg) vl = Math.max(0, vl - brakeDecel * dt);
            else if (vl > 8) vl -= brakeDecel * dt;
            else vl -= reverseAccel * dt;
        }
        if (!throttle && !brake) vl *= Math.max(0, 1 - 0.6 * dt);
        vt *= Math.exp(-grip * dt);
        var steer = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
        if (car._emergSteer && (S.time || 0) < (car._swerveUntil || 0)) { steer = car._emergSteer; car.steer = car._emergSteer; }
        else { car._emergSteer = 0; car.steer += (steer - car.steer) * Math.min(1, dt * 8); }
        var absVl = Math.abs(vl);
        var turn = car.steer * turnRate * clamp(absVl / 120, 0, 1) * (vl < 0 ? -1 : 1);
        // Reduce turn sensitivity at high speeds to prevent spinning
        if (absVl > 140) {
            turn *= clamp(140 / absVl, 0.42, 1);
        }
        if (hand) turn *= 1.5;
        else if (grounded && driftT > 0) turn *= 1.12;
        car.angle += turn * dt;
        if (grounded && vl > 50) {
            var slipAng = Math.atan2(vt, Math.max(50, vl));
            if (Math.abs(slipAng) > 0.01) {
                var align = (Math.abs(car.steer) < 0.2 ? (hand ? 0.6 : 3.2) : 1.0) * clamp(vl / 220, 0, 1);
                if (driftT > 0) align *= 0.55;
                car.angle += slipAng * align * dt;
            }
        }
        car.angle = norm(car.angle);
        if (hand) vl *= Math.max(0, 1 - 0.55 * dt);
        vl = clamp(vl, -210, maxFwd);
        car.vx = fx * vl + rx * vt;
        car.vy = fy * vl + ry * vt;
        var cox = car.x, coy = car.y;
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        if (car.boat) {
            if (isLandPos(car.x, car.y)) {
                car.x = cox; car.y = coy;
                car.vx *= -0.25; car.vy *= -0.25;
            }
        } else if (!car.heli && !isLandPos(car.x, car.y)) {
            car.x = cox; car.y = coy;
            car.vx *= -0.25; car.vy *= -0.25;
        }
        car.speed = len(car.vx, car.vy);
        if (car.heli || car.boat) {
            // choppers and boats ignore buildings and roads — only world bounds apply
            car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
            car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
            if (car.heli) {
                car.rotor = (car.rotor || 0) + dt * 26;
                car.exhaustCd = (car.exhaustCd || 0) - dt;
                if (car.exhaustCd <= 0) {
                    car.exhaustCd = rnd(0.1, 0.18);
                    part(car.x - Math.cos(car.angle) * 34, car.y - Math.sin(car.angle) * 34,
                        -Math.cos(car.angle) * rnd(20, 55) + rnd(-18, 18), -Math.sin(car.angle) * rnd(20, 55) + rnd(-18, 18),
                        rnd(0.5, 0.9), rnd(2.5, 4.5), '#9aa3ad', 'smoke');
                }
                car.washCd = (car.washCd || 0) - dt;
                if (car.washCd <= 0) {
                    car.washCd = 0.08;
                    for (var _wi = 0; _wi < 4; _wi++) {
                        var _wa = car.rotor * 0.4 + _wi * (TAU / 4) + rnd(-0.4, 0.4);
                        var _wr = rnd(38, 62);
                        part(car.x + Math.cos(_wa) * _wr, car.y + Math.sin(_wa) * _wr,
                            Math.cos(_wa) * rnd(40, 90), Math.sin(_wa) * rnd(40, 90),
                            rnd(0.35, 0.6), rnd(1.6, 3.2), 'rgba(180,175,160,.55)', 'spark');
                    }
                }
            }
        } else {
            resolveCarWorld(car);
            checkRedLight(car);
        }
        // rubber marks from the rear wheels
        if (!car.heli && ((hand && car.speed > 110) || (Math.abs(vt) > 78 && car.speed > 150))) {
            car.skid -= dt;
            if (car.skid <= 0) {
                car.skid = 0.035;
                var bx = car.x - fx * 15, by = car.y - fy * 15;
                S.skids.push({ x1: bx + rx * 8, y1: by + ry * 8, x2: bx + rx * 8 + fx * 6, y2: by + ry * 8 + fy * 6, t: S.time });
                S.skids.push({ x1: bx - rx * 8, y1: by - ry * 8, x2: bx - rx * 8 + fx * 6, y2: by - ry * 8 + fy * 6, t: S.time });
            }
        }
        p.x = car.x; p.y = car.y;
        p.aim = car.angle;
        if (car.tank) car.turret = car.angle;
        // hitting people (a chopper flies over them instead)
        if (!car.heli) {
            for (var i = 0; i < S.peds.length; i++) {
                var ped = S.peds[i];
                if (ped.state === 'down' || ped.state === 'thrown') continue;
                if (len(ped.x - car.x, ped.y - car.y) < 26 && car.speed > 65) {
                    knockPed(ped, false, car.vx, car.vy);
                    car.vx *= 0.94; car.vy *= 0.94;
                }
            }
        }
        // bus: pick up pedestrians when moving slowly
        if (car.style === 'bus' && car.speed < 90 && (car.riders || 0) < (car.seats || 10)) {
            for (var bi = 0; bi < S.peds.length; bi++) {
                var bped = S.peds[bi];
                if (!bped || bped.state === 'down') continue;
                if (len(bped.x - car.x, bped.y - car.y) < 46) {
                    S.peds.splice(bi, 1);
                    car.riders = (car.riders || 0) + 1;
                    toast('Bus ' + car.riders + '/' + (car.seats || 10), '#7dffb0');
                    break;
                }
            }
        }
    }

    function cityIsMobile() {
        try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true; } catch (e) {}
        return false;
    }
    function worldToScreen(wx, wy) {
        var z = S.cam.zoom || 1;
        var rot = S.cam.rot || 0;
        var cos = Math.cos(rot), sin = Math.sin(rot);
        var dx = (wx - S.cam.x) * z;
        var dy = (wy - S.cam.y) * z;
        return { x: W / 2 + (dx * cos - dy * sin), y: H / 2 + (dx * sin + dy * cos) };
    }
    function screenToWorld(sx, sy) {
        var z = S.cam.zoom || 1;
        var rot = S.cam.rot || 0;
        var cos = Math.cos(rot), sin = Math.sin(rot);
        var dx = (sx - W / 2) / z;
        var dy = (sy - H / 2) / z;
        return { x: S.cam.x + (dx * cos + dy * sin), y: S.cam.y + (-dx * sin + dy * cos) };
    }
    function updateCamera(dt) {
        var p = S.player;
        if (!p) return;
        var px = p.car ? p.car.x : p.x;
        var py = p.car ? p.car.y : p.y;
        var tx, ty;
        if (S.cam.killCamT > 0) {
            S.cam.killCamT -= dt;
            var midX = (px + (S.cam.killX || px)) * 0.5;
            var midY = (py + (S.cam.killY || py)) * 0.5;
            tx = midX; ty = midY;
            S.cam.x += (tx - S.cam.x) * Math.min(1, dt * 2.2);
            S.cam.y += (ty - S.cam.y) * Math.min(1, dt * 2.2);
        } else {
            tx = px; ty = py;
            if (p.car) { tx += p.car.vx * 0.2; ty += p.car.vy * 0.2; }
            S.cam.x += (tx - S.cam.x) * Math.min(1, dt * 5.5);
            S.cam.y += (ty - S.cam.y) * Math.min(1, dt * 5.5);
        }
        var base = Math.min(W / 1180, H / 760);
        base = clamp(base, 0.6, 1.35);
        var sp = p.car ? len(p.car.vx, p.car.vy) : 0;
        var target = base * (S.scene === 'wh' ? 1 : 1.5) * (1 - Math.min(0.17, sp / 3700));
        if (S.cam.killCamT > 0) {
            var _kdx = Math.abs(px - (S.cam.killX || px));
            var _kdy = Math.abs(py - (S.cam.killY || py));
            var _fitW = Math.max(1, W / 2 - 80);
            var _fitH = Math.max(1, H / 2 - 80);
            var _fitZoom = Math.min(_fitW / Math.max(1, _kdx / 2), _fitH / Math.max(1, _kdy / 2));
            target = Math.max(0.25, Math.min(target, _fitZoom));
        }
        var _zoomRate = S.cam.killCamT > 0 ? 6.0 : 2.2;
        S.cam.zoom += (target - S.cam.zoom) * Math.min(1, dt * _zoomRate);
        // On mobile, in a car, rotate the world so the car always faces up.
        var _rot = 0;
        if (cityIsMobile() && p && p.car) _rot = -(p.car.angle + Math.PI / 2);
        S.cam.rot = _rot;
    }

    /* ------------------------- traffic & police ------------------------- */

    /* ------------------------- earthquakes ------------------------- */

    // envelope 0..mag, ramps in and out over the quake duration
    function quakeEnv() {
        var q = S.quake;
        if (!q || q.t <= 0 || q.dur <= 0) return 0;
        return Math.sin(Math.PI * (1 - q.t / q.dur)) * q.mag;
    }

    // J-Alert style chime, synthesized (three-note square wave)
    function playDing() {
        if (alertSettings.muted || cityGlobalMuted()) return;
        if (!sound.ctx || !sound.master) return;
        var t = sound.ctx.currentTime;
        var notes = [880, 880, 659.25];
        for (var i = 0; i < notes.length; i++) {
            var o = sound.ctx.createOscillator();
            var g = sound.ctx.createGain();
            o.type = 'square';
            o.frequency.value = notes[i];
            var st = t + i * 0.16;
            g.gain.setValueAtTime(0.0001, st);
            g.gain.exponentialRampToValueAtTime(0.16 * Math.max(0, Math.min(1, (alertSettings.volume || 80) / 100)), st + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, st + 0.3);
            o.connect(g); g.connect(sound.master);
            try { o.start(st); o.stop(st + 0.32); } catch (e) {}
        }
    }

    function cityPhoneAlertIn(el, label, icon, onTap) {
        if (!el) return;
        var wasOff = !el.classList.contains('is-on') || el.classList.contains('is-dismissing');
        if (el._outTimer) { clearTimeout(el._outTimer); el._outTimer = 0; }
        if (wasOff) {
            el.classList.remove('is-dismissing');
            void el.offsetWidth;
        }
        el.classList.add('is-on');
        if (wasOff && label) {
            try { cityPhoneIslandShow(label, icon, onTap); } catch (e) {}
        } else if (label) {
            try { cityPhoneIslandSet(label, icon, onTap); } catch (e) {}
        }
    }
    function cityPhoneAlertOut(el, clearHtml) {
        if (!el) return;
        if (!el.classList.contains('is-on')) {
            if (clearHtml) { el.innerHTML = ''; el._ta = ''; el._qa = ''; }
            return;
        }
        if (el.classList.contains('is-dismissing')) return;
        el.classList.add('is-dismissing');
        if (clearHtml) { try { cityPhoneIslandHide(); } catch (e) {} }
        if (el._outTimer) clearTimeout(el._outTimer);
        el._outTimer = setTimeout(function () {
            el._outTimer = 0;
            if (!el) return;
            el.classList.remove('is-on', 'is-dismissing');
            if (clearHtml) { el.innerHTML = ''; el._ta = ''; el._qa = ''; }
        }, 330);
    }

    // emergency alerts now use only the Dynamic Island
    function quakeWarnTick(secLeft, mag, active) {
        if (!document.getElementById('chPhone')) return;
        var _isl = active ? ('Shaking now \u00b7 M' + mag.toFixed(1)) : (secLeft <= 0 ? 'Shaking now' : ('Shaking in ' + Math.max(1, Math.min(10, Math.ceil(secLeft))) + 's'));
        cityPhoneIslandSet(_isl, '\u26a0\ufe0f');
        var q = S.quake;
        if (q) q.alertOn = true;
    }
    function quakeWarnHide() {
        var q = S.quake;
        if (q && q.alertOn) {
            try { cityPhoneIslandHide(); } catch (e) {}
            if (q.autoPhone && !chPhoneUserTouched && chPhoneOpen) cityTogglePhone(false);
            q.autoPhone = false;
            q.warned = false;
            chPhoneUserTouched = false;
        }
        if (q) q.alertOn = false;
        var el = document.getElementById('chQuakeWarn');
        if (el) { el.classList.remove('is-on', 'is-dismissing'); el.innerHTML = ''; el._qa = ''; el._dismissed = false; }
    }
    function tornadoWarnTick(secLeft, ef) {
        if (!document.getElementById('chPhone')) return;
        cityPhoneIslandSet('Activating in ' + Math.max(1, Math.ceil(secLeft)) + 's', '\ud83c\udf2a\ufe0f');
    }
    function tornadoWarnHide() {
        try { cityPhoneIslandHide(); } catch (e) {}
        var el = document.getElementById('chTornadoWarn');
        if (el) { el.classList.remove('is-on', 'is-dismissing'); el.innerHTML = ''; el._ta = ''; el._dismissed = false; }
    }
    function tsunamiWarnTick(secLeft) {
        if (!document.getElementById('chPhone')) return;
        cityPhoneIslandSet('Arriving in ' + Math.max(1, Math.ceil(secLeft)) + 's', '\ud83c\udf0a');
    }
    function tsunamiWarnHide() {
        try { cityPhoneIslandHide(); } catch (e) {}
        var el = document.getElementById('chTsunamiWarn');
        if (el) { el.classList.remove('is-on', 'is-dismissing'); el.innerHTML = ''; el._ta = ''; el._dismissed = false; }
    }

    var incomingCall = null;
    var incomingCallTimer = null;
    var activeCall = null;
    var waChats = {};
    var waSelected = '';
    var waUnread = {};
    var cityWaAlertTimer = null;
    var waTyping = {};
    var waMsgSeq = 0;
    function triggerIncomingCall(caller, force, meta) {
        meta = meta || {};
        var s = loadSettings();
        var mode = s.callAccept || 'all';
        if (!force && mode === 'none') { toast('Call blocked by your settings', '#ff9aa8'); return; }
        if (incomingCallTimer) { clearInterval(incomingCallTimer); incomingCallTimer = null; }
        incomingCall = { caller: caller || 'Unknown Caller', left: 5, fromId: meta.fromId || '', fromPhone: meta.fromPhone || '' };
        var phone = document.getElementById('chPhone');
        if (!phone) return;
        var scr = phone.querySelector('.ch-phone-screen');
        if (!scr) return;
        var el = document.getElementById('chPhoneCallWarn');
        if (!el) {
            el = document.createElement('div');
            el.id = 'chPhoneCallWarn';
            el.className = 'ch-quake-warn';
            scr.appendChild(el);
        }
        function render() {
            if (!incomingCall) return;
            var html = '<div class="ch-qw-head"><span class="ch-qw-icon">\ud83d\udcde</span>' +
                '<div class="ch-qw-titles"><b>Incoming Call</b><small>now</small></div></div>' +
                '<b class="ch-qw-ja">' + (incomingCall.caller) + '</b>' +
                '<p>Ringing...</p>' +
                '<em>' + Math.max(1, incomingCall.left) + 's</em>' +
                '<div style="margin-top:8px;"><button type="button" class="ch-job-route" id="chPhoneCallPickupBtn" onpointerdown="event.preventDefault();cityPhoneCallPickup()">PICK UP</button></div>';
            if (el._ta !== html) { el.innerHTML = html; el._ta = html; }
            cityPhoneAlertIn(el, 'Call · ' + (incomingCall.caller || 'Unknown'), '\ud83d\udcde');
        }
        render();
        try { playAlertTone('ding', 90); } catch (e) {}
        incomingCallTimer = setInterval(function () {
            if (!incomingCall) { clearInterval(incomingCallTimer); incomingCallTimer = null; return; }
            incomingCall.left -= 1;
            if (incomingCall.left <= 0) {
                clearInterval(incomingCallTimer); incomingCallTimer = null;
                var e2 = document.getElementById('chPhoneCallWarn');
                if (e2) cityPhoneAlertOut(e2, true);
                toast('Missed call from ' + incomingCall.caller, '#ff9aa8');
                incomingCall = null;
                return;
            }
            try { playAlertTone('ding', 90); } catch (e) {}
            render();
        }, 1000);
    }
    function cityMpReceiveCall(payload) {
        if (!cityMp.active || !payload) return;
        if (String(payload.toId) !== cityMp.id) return;
        var s = loadSettings();
        var mode = s.callAccept || 'all';
        if (mode === 'none') return;
        if (cityBattery <= 0) return;
        if (!chPhoneOpen) try { cityTogglePhone(); } catch (e) {}
        triggerIncomingCall(payload.fromName || (payload.fromPhone ? ('Caller ' + payload.fromPhone) : 'Unknown Caller'), true, { fromId: payload.fromId, fromPhone: payload.fromPhone });
    }

    function cityPhoneCallPickup() {
        if (!incomingCall) return;
        if (incomingCallTimer) { clearInterval(incomingCallTimer); incomingCallTimer = null; }
        var caller = incomingCall.caller;
        var fromId = incomingCall.fromId;
        incomingCall = null;
        var el = document.getElementById('chPhoneCallWarn');
        if (el) cityPhoneAlertOut(el, true);
        if (fromId && cityMp.active) {
            try { cityMpStartCallAsCallee(fromId); } catch (e) {}
            try { cityMp.channel.send({ type: 'broadcast', event: 'city-call-pickup', payload: { fromId: cityMp.id, toId: fromId } }); } catch (e) {}
        } else {
            toast('Call connected with ' + caller, '#7dffb0');
        }
    }

    function cityMpShowInCall(peerId) {
        var name = peerId;
        var r = cityMp.remotes[peerId];
        if (r && r.name) name = r.name;
        var phone = document.getElementById('chPhone');
        if (!phone) return;
        var scr = phone.querySelector('.ch-phone-screen');
        if (!scr) return;
        var el = document.getElementById('chPhoneInCall');
        if (!el) { el = document.createElement('div'); el.id = 'chPhoneInCall'; el.className = 'ch-quake-warn'; scr.appendChild(el); }
        var html = '<div class="ch-qw-head"><span class="ch-qw-icon">\ud83d\udcde</span><div class="ch-qw-titles"><b>In Call</b><small>connected</small></div></div>' +
            '<b class="ch-qw-ja">' + name + '</b>' +
            '<p>Voice call in progress</p>' +
            '<div style="margin-top:8px;"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityMpHangupCall()">HANG UP</button></div>';
        if (el._ta !== html) { el.innerHTML = html; el._ta = html; }
        cityPhoneAlertIn(el, 'Call · ' + name, '\ud83d\udcde');
        if (!chPhoneOpen) try { cityTogglePhone(true); } catch (e) {}
    }
    function cityMpCreatePeer(peerId, isCaller) {
        if (activeCall) return;
        var pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        activeCall = { peerId: peerId, pc: pc, localStream: null, remoteAudio: null, isCaller: !!isCaller };
        cityMpShowInCall(peerId);
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
            if (!activeCall || activeCall.pc !== pc) return;
            activeCall.localStream = stream;
            stream.getTracks().forEach(function (t) { pc.addTrack(t, stream); });
            if (isCaller) {
                pc.createOffer().then(function (offer) { return pc.setLocalDescription(offer); }).then(function () {
                    try { cityMp.channel.send({ type: 'broadcast', event: 'city-rtc-offer', payload: { fromId: cityMp.id, toId: peerId, sdp: pc.localDescription } }); } catch (e) {}
                }).catch(function () {});
            }
        }).catch(function () { toast('Mic permission denied', '#ff9aa8'); cityMpHangupCall(); });
        pc.ontrack = function (e) {
            if (!activeCall || activeCall.pc !== pc) return;
            if (!activeCall.remoteAudio) { activeCall.remoteAudio = new Audio(); activeCall.remoteAudio.autoplay = true; }
            activeCall.remoteAudio.srcObject = e.streams[0];
            try { activeCall.remoteAudio.play(); } catch (err) {}
        };
        pc.onicecandidate = function (e) {
            if (e.candidate) {
                try { cityMp.channel.send({ type: 'broadcast', event: 'city-rtc-ice', payload: { fromId: cityMp.id, toId: peerId, candidate: e.candidate } }); } catch (err) {}
            }
        };
    }
    function cityMpStartCallAsCaller(targetId) { cityMpCreatePeer(targetId, true); }
    function cityMpStartCallAsCallee(callerId) { cityMpCreatePeer(callerId, false); }
    function cityMpHangupCall() {
        var peerId = activeCall ? activeCall.peerId : '';
        if (activeCall) {
            if (activeCall.pc) try { activeCall.pc.close(); } catch (e) {}
            if (activeCall.localStream) try { activeCall.localStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
            if (activeCall.remoteAudio) try { activeCall.remoteAudio.pause(); activeCall.remoteAudio.srcObject = null; } catch (e) {}
        }
        activeCall = null;
        cityMp.pendingCallTo = '';
        var el = document.getElementById('chPhoneInCall');
        if (el) cityPhoneAlertOut(el, true);
        if (peerId && cityMp.active) try { cityMp.channel.send({ type: 'broadcast', event: 'city-call-end', payload: { fromId: cityMp.id, toId: peerId } }); } catch (e) {}
        toast('Call ended', '#9fb3c8');
    }
    function cityMpReceiveCallPickup(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        if (cityMp.pendingCallTo && cityMp.pendingCallTo === payload.fromId) {
            cityMp.pendingCallTo = '';
            cityMpStartCallAsCaller(payload.fromId);
        }
    }
    function cityMpReceiveRtcOffer(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        if (!activeCall) cityMpStartCallAsCallee(payload.fromId);
        var pc = activeCall && activeCall.pc;
        if (!pc) return;
        pc.setRemoteDescription(new RTCSessionDescription(payload.sdp)).then(function () {
            return pc.createAnswer();
        }).then(function (answer) {
            return pc.setLocalDescription(answer);
        }).then(function () {
            try { cityMp.channel.send({ type: 'broadcast', event: 'city-rtc-answer', payload: { fromId: cityMp.id, toId: payload.fromId, sdp: pc.localDescription } }); } catch (e) {}
        }).catch(function () {});
    }
    function cityMpReceiveRtcAnswer(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        var pc = activeCall && activeCall.pc;
        if (!pc) return;
        try { pc.setRemoteDescription(new RTCSessionDescription(payload.sdp)); } catch (e) {}
    }
    function cityMpReceiveRtcIce(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        var pc = activeCall && activeCall.pc;
        if (!pc) return;
        try { pc.addIceCandidate(new RTCIceCandidate(payload.candidate)); } catch (e) {}
    }
    function cityMpReceiveCallEnd(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        if (!activeCall) return;
        // cleanup without re-sending
        if (activeCall.pc) try { activeCall.pc.close(); } catch (e) {}
        if (activeCall.localStream) try { activeCall.localStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        if (activeCall.remoteAudio) try { activeCall.remoteAudio.pause(); activeCall.remoteAudio.srcObject = null; } catch (e) {}
        activeCall = null;
        cityMp.pendingCallTo = '';
        var el = document.getElementById('chPhoneInCall');
        if (el) cityPhoneAlertOut(el, true);
        toast('Call ended', '#9fb3c8');
    }

    function cityWaSelect(id) {
        waSelected = id;
        if (waUnread[id]) { waUnread[id] = 0; }
        // mark received messages as read
        var arr = waChats[id] || [];
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].from === 'them' && arr[i].status !== 'read' && arr[i].id) {
                arr[i].status = 'read';
                try { cityMp.channel.send({ type: 'broadcast', event: 'city-wa-ack', payload: { fromId: cityMp.id, toId: id, msgId: arr[i].id, status: 'read' } }); } catch (e) {}
            }
        }
        updateWhatsAppUi();
    }
    function cityWaTyping() {
        if (!waSelected || !cityMp.active) return;
        var now = Date.now();
        if (!cityWaTyping._last || now - cityWaTyping._last > 2000) {
            cityWaTyping._last = now;
            try { cityMp.channel.send({ type: 'broadcast', event: 'city-wa-typing', payload: { fromId: cityMp.id, toId: waSelected } }); } catch (e) {}
        }
    }
    function cityWaSend() {
        if (!waSelected || !cityMp.active) return;
        var input = document.getElementById('chWaInput');
        if (!input) return;
        var text = String(input.value || '').trim();
        if (!text) return;
        var target = cityMp.remotes[waSelected];
        if (!target) { toast('Contact offline', '#ff9aa8'); return; }
        if (!waChats[waSelected]) waChats[waSelected] = [];
        var msgId = cityMp.id + '-' + (++waMsgSeq);
        waChats[waSelected].push({ id: msgId, from: 'me', text: text, t: Date.now(), status: 'sent' });
        try {
            cityMp.channel.send({ type: 'broadcast', event: 'city-wa', payload: { fromId: cityMp.id, fromName: cityMp.name, toId: waSelected, text: text, msgId: msgId } });
        } catch (e) {}
        input.value = '';
        updateWhatsAppUi();
    }
    function cityMpReceiveWa(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        var fromId = String(payload.fromId || '');
        if (!fromId) return;
        var s = loadSettings();
        var mode = s.waAccept || 'all';
        if (mode === 'none') return;
        if (cityBattery <= 0) return;
        if (!waChats[fromId]) waChats[fromId] = [];
        var msg = { id: payload.msgId || '', from: 'them', text: String(payload.text || ''), t: Date.now(), name: payload.fromName || 'Driver', status: 'delivered' };
        waChats[fromId].push(msg);
        // send delivered ack
        try { cityMp.channel.send({ type: 'broadcast', event: 'city-wa-ack', payload: { fromId: cityMp.id, toId: fromId, msgId: payload.msgId, status: 'delivered' } }); } catch (e) {}
        if (waSelected === fromId) {
            // mark read
            try { cityMp.channel.send({ type: 'broadcast', event: 'city-wa-ack', payload: { fromId: cityMp.id, toId: fromId, msgId: payload.msgId, status: 'read' } }); } catch (e) {}
            msg.status = 'read';
        }
        if (!chPhoneOpen) try { cityTogglePhone(true); } catch (e) {}
        try { cityWaShowAlert(payload.fromName || 'Driver', String(payload.text || ''), fromId); } catch (e) {}
        try { playAlertTone(s.waSound || 'ding', 90); } catch (e) {}
        if (waSelected !== fromId) {
            waUnread[fromId] = (waUnread[fromId] || 0) + 1;
        }
        updateWhatsAppUi();
    }
    function cityMpReceiveWaAck(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        var msgId = payload.msgId;
        if (!msgId) return;
        // find message in any chat
        Object.keys(waChats).forEach(function (cid) {
            var arr = waChats[cid];
            for (var i = 0; i < arr.length; i++) {
                if (arr[i].id === msgId) {
                    arr[i].status = payload.status || arr[i].status;
                }
            }
        });
        updateWhatsAppUi();
    }
    function cityMpReceiveWaTyping(payload) {
        if (!payload || String(payload.toId) !== cityMp.id) return;
        var fromId = String(payload.fromId || '');
        if (!fromId) return;
        waTyping[fromId] = Date.now();
        updateWhatsAppUi();
        setTimeout(function () { updateWhatsAppUi(); }, 3100);
    }
    function cityWaShowAlert(name, text, fromId) {
        var phone = document.getElementById('chPhone');
        if (!phone) return;
        var scr = phone.querySelector('.ch-phone-screen');
        if (!scr) return;
        var el = document.getElementById('chPhoneWaWarn');
        if (!el) { el = document.createElement('div'); el.id = 'chPhoneWaWarn'; el.className = 'ch-quake-warn'; scr.appendChild(el); }
        var html = '<div class="ch-qw-head"><span class="ch-qw-icon" style="background:linear-gradient(160deg,#25d366,#128c7e);">\ud83d\udcac</span><div class="ch-qw-titles"><b>WhatsApp</b><small>now</small></div></div>' +
            '<b class="ch-qw-ja">' + name + '</b>' +
            '<p>' + (text || '') + '</p>';
        if (el._ta !== html) { el.innerHTML = html; el._ta = html; }
        var from = fromId ? String(fromId) : '';
        cityPhoneAlertIn(el, 'Message · ' + name, '\ud83d\udcac', from ? function () {
            var card = document.getElementById('chPhoneWaWarn');
            if (card) cityPhoneAlertOut(card, true);
            if (cityWaAlertTimer) { clearTimeout(cityWaAlertTimer); cityWaAlertTimer = null; }
            cityPhoneSetApp('phone');
            cityWaSelect(from);
        } : null);
        el.onclick = function (e) { if (e) e.stopPropagation(); cityPhoneAlertOut(el, true); };
        if (cityWaAlertTimer) clearTimeout(cityWaAlertTimer);
        cityWaAlertTimer = setTimeout(function () { var e2 = document.getElementById('chPhoneWaWarn'); if (e2) cityPhoneAlertOut(e2, true); }, 5000);
    }
    function updateWhatsAppUi() {
        var contactsEl = document.getElementById('chWaContacts');
        var chatEl = document.getElementById('chWaChat');
        if (!contactsEl || !chatEl) return;
        // contacts
        var ids = Object.keys(cityMp.remotes || {});
        var chtml = '';
        for (var i = 0; i < ids.length; i++) {
            var r = cityMp.remotes[ids[i]];
            if (!r) continue;
            var name = r.name || 'Driver';
            var unread = waUnread[ids[i]] || 0;
            var sel = (waSelected === ids[i]) ? ' is-sel' : '';
            chtml += '<button type="button" class="ch-wa-contact' + sel + '" onpointerdown="event.preventDefault();cityWaSelect(\'' + ids[i] + '\')">' +
                '<span class="ch-wa-cname">' + name + '</span>' +
                (unread ? '<span class="ch-wa-badge">' + unread + '</span>' : '') +
            '</button>';
        }
        if (!ids.length) chtml = '<div class="ch-wa-empty">No contacts online</div>';
        if (contactsEl._qh !== chtml) { contactsEl.innerHTML = chtml; contactsEl._qh = chtml; }
        // chat
        var msgs = waSelected ? (waChats[waSelected] || []) : [];
        var rsel = waSelected ? cityMp.remotes[waSelected] : null;
        var title = rsel ? (rsel.name || 'Driver') : 'Select a chat';
        var statusText = '';
        if (rsel) {
            var ls = rsel.lastSeen || 0;
            if (Date.now() - ls < 10000) statusText = 'online';
            else if (ls) statusText = 'last seen ' + new Date(ls).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        var typing = waSelected && waTyping[waSelected] && (Date.now() - waTyping[waSelected] < 3000);
        var mhtml = '<div class="ch-wa-title">' + title + (statusText ? ' <span class="ch-wa-status">' + statusText + '</span>' : '') + '</div>' +
            '<div class="ch-wa-msgs" id="chWaMsgs">';
        for (var j = 0; j < msgs.length; j++) {
            var m = msgs[j];
            var time = new Date(m.t || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            var ticks = '';
            if (m.from === 'me') {
                if (m.status === 'read') ticks = ' <span class="ch-wa-ticks read">\u2713\u2713</span>';
                else if (m.status === 'delivered') ticks = ' <span class="ch-wa-ticks">\u2713\u2713</span>';
                else ticks = ' <span class="ch-wa-ticks">\u2713</span>';
            }
            mhtml += '<div class="ch-wa-msg ' + (m.from === 'me' ? 'me' : 'them') + '">' + (m.text || '') + '<div class="ch-wa-meta">' + time + ticks + '</div></div>';
        }
        if (typing) mhtml += '<div class="ch-wa-typing">typing…</div>';
        mhtml += '</div>' +
            '<div class="ch-wa-input-row">' +
                '<input id="chWaInput" class="ch-wa-input" type="text" placeholder="Message" oninput="cityWaTyping()" onkeydown="if(event.key===\'Enter\'){event.preventDefault();cityWaSend();}">' +
                '<button type="button" class="ch-wa-send" onpointerdown="event.preventDefault();cityWaSend()">Send</button>' +
            '</div>';
        if (chatEl._qh !== mhtml) { chatEl.innerHTML = mhtml; chatEl._qh = mhtml; }
        // auto select first contact
        if (!waSelected && ids.length) { waSelected = ids[0]; updateWhatsAppUi(); }
    }

    function triggerQuakeCheat(shouldBroadcast) {
        if (!S || !S.started || S.over) return;
        var mag = 0.5 + Math.random() * 9.4;
        var dur = 5 + Math.random() * 5;
        var warnDur = 5;
        var now = Date.now();
        var shakeAt = now + warnDur * 1000;
        var shakeEnd = shakeAt + dur * 1000;
        S.quake = { t: 0, dur: dur, mag: mag, warned: true, warnMag: mag, warnThreshold: warnDur, warnedFor: shakeAt / 1000, slot: -999, autoPhone: false, alertOn: false, manualWarnUntil: shakeAt / 1000, manualShakeUntil: shakeEnd / 1000, manualMag: mag, manualDur: dur, manualStarted: false };
        if (!cityLowPower && cityBattery > 0 && S.started && !S.over && S.scene === 'city' && !chPhoneOpen) {
            chPhoneUserTouched = false;
            cityTogglePhone(true);
            S.quake.autoPhone = true;
        }
        if (cityBattery > 0) {
            playDing();
            toast('\u7dca\u6025\u5730\u9707\u901f\u5831 \u00b7 earthquake early warning' + (mag >= 6 ? ' \u00b7 M' + mag.toFixed(1) + '!' : ''), '#ff9d5c');
        }
        quakeWarnTick(warnDur, mag, false);
        if (shouldBroadcast && cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
            try { cityMp.channel.send({ type: 'broadcast', event: 'city-quake', payload: { id: cityMp.id, mag: mag, dur: dur, startedAt: now, warnDur: warnDur } }); } catch (e) {}
        }
    }

    function updateQuake(dt) {
        var q = S.quake;
        if (!q) { q = S.quake = { t: 0, dur: 0, mag: 0, warned: false, warnMag: 0, warnThreshold: 0, warnedFor: 0, slot: -1, autoPhone: false, alertOn: false }; return; }
        var _now = Date.now() / 1000;
        // manual warning phase
        if (q.manualWarnUntil && _now < q.manualWarnUntil) {
            var _secLeft = q.manualWarnUntil - _now;
            quakeWarnTick(_secLeft, q.mag, false);
            return;
        }
        // manual shake phase
        if (q.manualShakeUntil && _now < q.manualShakeUntil && !q.manualStarted) {
            q.manualStarted = true;
            q.alertOn = true;
            q.t = q.dur;
            if (sound.buffers.earthquake) playSfx('earthquake', Math.min(1, 0.5 + q.mag * 0.1), Math.max(0.45, 1.1 - q.mag * 0.06), 0, 0);
            else playSfx('crash', 0.6, 0.4, 0, 0);
            toast('EARTHQUAKE \u00b7 M' + q.mag.toFixed(1), '#ff9d5c');
            if (S.player && S.scene !== 'wh') {
                var _loss = Math.round(q.mag * 10);
                if (!S.godHealth) { hurtPlayer(_loss, null, null); }
                else { S.player.hp = S.player.maxHp || 100; }
                toast('Not in shelter \u00b7 -' + _loss + ' HP', '#ff6f91');
                if (!S.godHealth && S.player.hp <= 0) { S.killReason = 'The earthquake got you.'; gameOver(); }
            }
            quakeWarnTick(0, q.mag, true);
            return;
        }
        if (q.manualShakeUntil && _now < q.manualShakeUntil) {
            q.t = Math.max(0, q.manualShakeUntil - _now);
            quakeWarnTick(0, q.mag, true);
            return;
        }
        // manual cleanup
        if (q.manualWarnUntil || q.manualShakeUntil) {
            q.manualWarnUntil = 0;
            q.manualShakeUntil = 0;
            q.manualStarted = false;
            q.t = 0;
            q.dur = 0;
            q.mag = 0;
            q.alertOn = false;
            quakeWarnHide();
            if (q.autoPhone && !chPhoneUserTouched && chPhoneOpen) cityTogglePhone(false);
            q.autoPhone = false;
            return;
        }
        // wall-clock schedule: every client (and every multiplayer player) shakes at the same moment
        var now = Date.now() / 1000;
        var slot = Math.max(0, Math.floor(now / QUAKE_SLOT));
        var cur = quakeSlotInfo(slot);
        var shaking = false;
        if (cur && now >= cur.start && now < cur.start + cur.dur) {
            shaking = true;
            if (q.slot !== slot) {
                q.slot = slot;
                q.dur = cur.dur;
                q.mag = cur.mag;
                toast('EARTHQUAKE \u00b7 hold on' + (cur.mag >= 6 ? ' \u00b7 M' + cur.mag.toFixed(1) + '!!' : ''), '#ff9d5c');
                if (sound.buffers.earthquake) playSfx('earthquake', Math.min(1, 0.5 + cur.mag * 0.1), Math.max(0.45, 1.1 - cur.mag * 0.06), 0, 0);
                else playSfx('crash', 0.6, 0.4, 0, 0);
                if (S.player && S.scene !== 'wh') {
                    var loss = Math.round(cur.mag * 10);
                    if (S.godHealth) S.player.hp = Math.max(0, (S.player.hp || 0) - loss); else hurtPlayer(loss, null, null);
                    toast('Not in shelter \u00b7 -' + loss + ' HP', '#ff6f91');
                                         if (!S.godHealth && S.player.hp <= 0) { S.killReason = 'The earthquake got you.'; gameOver(); }
                }
            }
            q.t = Math.max(0, cur.start + cur.dur - now);
        } else {
            q.t = 0;
            q.slot = -1;
            q.dur = 0;
            q.mag = 0;
        }
        // find the next quake: later in this slot, or in one of the next slots
        var next = (cur && now < cur.start) ? cur : null;
        for (var s = slot + 1; s <= slot + 3 && !next; s++) { var ni = quakeSlotInfo(s); if (ni) next = ni; }
        var secLeft = next ? next.start - now : Infinity;

        if (shaking) {
            // the alert stays up and flips to "SHAKING NOW" (never a stale countdown)
            quakeWarnTick(0, q.mag, true);
            return;
        }
        if (next && q.warnedFor !== next.start) { q.warnedFor = next.start; q.warnThreshold = 10 + Math.random() * 10; }
        if (next && secLeft <= (q.warnThreshold || 15) && secLeft > 0) {
            // phone pops up with the J-Alert warning and a ding
            if (!q.warned) {
                q.warned = true;
                q.warnMag = next.mag;
                if (!cityLowPower && cityBattery > 0 && S.started && !S.over && S.scene === 'city' && !chPhoneOpen) {
                    chPhoneUserTouched = false;   // scoped to this alert window
                    cityTogglePhone(true);
                    q.autoPhone = true;
                }
                if (cityBattery > 0) {
                    playDing();
                    toast('\u7dca\u6025\u5730\u9707\u901f\u5831 \u00b7 earthquake early warning' + (next.mag >= 6 ? ' \u00b7 M' + next.mag.toFixed(1) + '!' : ''), '#ff9d5c');
                }
            }
            quakeWarnTick(secLeft, q.warnMag, false);
            return;
        }
        // nothing imminent — clear the alert so it can't go stale
        q.warned = false;
        quakeWarnHide();
    }

    function roundaboutStart(car, ai) {
        var lane = clamp(ai.lane || 0, 0, 2);
        var offs = [40, 90, 140];
        var r = RB_RING[lane];
        var alpha = ai.axis === 'x' ? (ai.sign > 0 ? 0 : Math.PI) : (ai.sign > 0 ? Math.PI / 2 : -Math.PI / 2);
        var phi = Math.asin(Math.min(0.92, offs[lane] / r));
        var thetaIn = alpha + Math.PI - phi;
        var thetaOut = thetaIn - (Math.PI - 2 * phi);
        ai.rb = {
            phase: 'in', lane: lane, r: r, speed: clamp(ai.speed * 0.32, 70, 125),
            ex: RB_X + Math.cos(thetaIn) * r, ey: RB_Y + Math.sin(thetaIn) * r,
            exitTheta: thetaOut, axis: ai.axis, sign: ai.sign, alpha: alpha
        };
        ai.turning = false; ai.signalT = 0; ai.pendingTurn = null;
        car.turnSignal = 0;
    }

    function roundaboutAheadSpeed(car, want, nearPeds) {
        var fx = Math.cos(car.angle), fy = Math.sin(car.angle);
        for (var i = 0; i < S.cars.length; i++) {
            var oc = S.cars[i];
            if (oc === car || oc.dead || oc.remove || oc.heli) continue;
            var rx = oc.x - car.x, ry = oc.y - car.y;
            if (Math.abs(rx) > 170 || Math.abs(ry) > 170) continue;
            var fwd = rx * fx + ry * fy;
            if (fwd <= 2 || fwd > 100) continue;
            var lat = Math.abs(-rx * fy + ry * fx);
            if (lat < 20) {
                var lim = Math.max(40, (fwd - 28) * 2.4);
                if (lim < want) want = lim;
            }
        }
        for (var p = 0; p < nearPeds.length; p++) {
            var pd = nearPeds[p];
            if (!pd || pd.dead) continue;
            var prx = pd.x - car.x, pry = pd.y - car.y;
            if (Math.abs(prx) > 110 || Math.abs(pry) > 110) continue;
            var pf = prx * fx + pry * fy;
            if (pf > 8 && pf < 88 && Math.abs(-prx * fy + pry * fx) < 26) want = Math.min(want, 28);
        }
        return want;
    }

    function roundaboutUpdate(car, ai, dt, nearPeds) {
        var rb = ai.rb;
        var cx = RB_X, cy = RB_Y;
        if (rb.phase === 'in') {
            var dx = rb.ex - car.x, dy = rb.ey - car.y;
            var dist = len(dx, dy);
            if (dist <= 22 + car.speed * dt) {
                var cur = Math.atan2(car.y - cy, car.x - cx);
                while (cur < rb.exitTheta) cur += TAU;
                while (cur >= rb.exitTheta + TAU) cur -= TAU;
                rb.theta = cur;
                rb.rCur = len(car.x - cx, car.y - cy) || rb.r;
                rb.phase = 'ring';
            } else {
                var wantAng = Math.atan2(dy, dx);
                car.angle += norm(wantAng - car.angle) * Math.min(1, dt * 6);
                var wantIn = Math.min(ai.speed, rb.speed + Math.max(0, dist - 20) * 1.45);
                wantIn = roundaboutAheadSpeed(car, wantIn, nearPeds);
                car.brake = car.speed > wantIn + 20;
                car.speed += (wantIn - car.speed) * Math.min(1, dt * 2.6);
                car.x += Math.cos(car.angle) * car.speed * dt;
                car.y += Math.sin(car.angle) * car.speed * dt;
                return;
            }
        }
        rb.rCur += (rb.r - rb.rCur) * Math.min(1, dt * 2.6);
        var want = roundaboutAheadSpeed(car, rb.speed, nearPeds);
        car.brake = car.speed > want + 18;
        car.speed += (want - car.speed) * Math.min(1, dt * 3);
        var nextTheta = rb.theta - (car.speed / Math.max(rb.r, 46)) * dt;
        if (nextTheta <= rb.exitTheta) {
            car.x = cx + Math.cos(rb.exitTheta) * rb.rCur;
            car.y = cy + Math.sin(rb.exitTheta) * rb.rCur;
            ai.axis = rb.axis; ai.sign = rb.sign; ai.lane = rb.lane;
            ai.rb = null; ai.turnCooldown = Math.max(ai.turnCooldown || 0, 3);
            ai.signalT = 0; ai.pendingTurn = null; ai.turning = false;
            car.angle = rb.alpha;
            car.speed = Math.min(Math.max(car.speed, rb.speed), ai.speed * 0.6);
            car.brake = false;
            return;
        }
        rb.theta = nextTheta;
        car.x = cx + Math.cos(nextTheta) * rb.rCur;
        car.y = cy + Math.sin(nextTheta) * rb.rCur;
        var tang = nextTheta - Math.PI / 2;
        car.angle += norm(tang - car.angle) * Math.min(1, dt * 9);
    }

    function updateTraffic(dt) {
        S.trafficTimer -= dt;
        var live = 0;
        S._slowFrame = (S._slowFrame || 0) + 1;
        var _slowTick = (S._slowFrame % 6) === 0;
        var _pxT = playerX(), _pyT = playerY();
        var _nearPeds = [];
        if (S.peds) {
            for (var _npi = 0; _npi < S.peds.length; _npi++) {
                var _np = S.peds[_npi];
                if (_np && !_np.dead && Math.abs(_np.x - _pxT) < 1600 && Math.abs(_np.y - _pyT) < 1600) _nearPeds.push(_np);
            }
        }
        var _viewRT = Math.max(W, H) / (S.cam.zoom || 1) * 0.75 + 500;
        var _tgrid = {}, _tcell = 200;
        for (var _gi = 0; _gi < S.cars.length; _gi++) {
            var _gc = S.cars[_gi];
            if (!_gc || _gc.dead || _gc.remove) continue;
            var _gk = Math.floor(_gc.x / _tcell) + ':' + Math.floor(_gc.y / _tcell);
            (_tgrid[_gk] || (_tgrid[_gk] = [])).push(_gc);
        }
        function _tnear(c) {
            var out = [];
            var gx = Math.floor(c.x / _tcell), gy = Math.floor(c.y / _tcell);
            for (var xx = gx - 1; xx <= gx + 1; xx++) {
                for (var yy = gy - 1; yy <= gy + 1; yy++) {
                    var arr = _tgrid[xx + ':' + yy];
                    if (arr) { for (var z = 0; z < arr.length; z++) out.push(arr[z]); }
                }
            }
            return out;
        }
        for (var i = 0; i < S.cars.length; i++) {
            var car = S.cars[i];
            if (car.kind !== 'traffic' || car.boat || car.driver !== 'ai' || car.dead) continue;
            live++;
            if (S.tornado && !car.heli) {
                var _tdt = len(car.x - S.tornado.x, car.y - S.tornado.y);
                if (_tdt < (S.tornado.radius || 3000)) { tornadoSuckCar(car, S.tornado, dt); continue; }
            }
            var _farT = len(car.x - _pxT, car.y - _pyT) > _viewRT;
            if (_farT && !_slowTick) continue;
            var ai = car.ai;
            if (!ai) { placeTraffic(car); continue; }
            var _noTurn = S.joinNoTurnUntil && Date.now() < S.joinNoTurnUntil;
            var _aiFar = len(car.x - _pxT, car.y - _pyT) > 1400;
            if (ai.speedTimer != null) {
                ai.speedTimer -= dt;
                if (ai.speedTimer <= 0) {
                    var _delta = Math.random() < 0.5 ? -5 : 5;
                    ai.speedMph = Math.max(50, Math.min(90, (ai.speedMph || 70) + _delta));
                    ai.speed = ai.speedMph * 4.47;
                    ai.speedTimer = 5;
                }
            }
            // MP world sync: ease toward the host's broadcast position (every 0.5s)
            if (car.sync && car.tx != null) {
                var sk = Math.min(1, dt * 5);
                car.x += (car.tx - car.x) * sk;
                car.y += (car.ty - car.y) * sk;
                car.angle += norm(car.ta - car.angle) * sk;
                if (Math.abs(car.tx - car.x) < 3 && Math.abs(car.ty - car.y) < 3) car.sync = false;
            }
            var _rbDx = RB_X - car.x, _rbDy = RB_Y - car.y;
            var _rbDist = len(_rbDx, _rbDy);
            var _rbToward = Math.cos(car.angle || 0) * _rbDx + Math.sin(car.angle || 0) * _rbDy;
            if (!ai.rb && !ai.turning && _rbDist < 380 && _rbToward > 8 && _rbDist > RB_ISLAND + 14) roundaboutStart(car, ai);
            if (ai.rb) {
                roundaboutUpdate(car, ai, dt, _nearPeds);
                car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
                car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
                continue;
            }
            var along = ai.axis === 'x' ? car.x : car.y;
            var off = ((along - CELL * 0.5) % CELL + CELL) % CELL;
            var gap = ai.sign > 0 ? CELL - off : off;
            if (gap < 1) gap = CELL;
            var st = lightState(ai.axis);
            var want = ai.speed;
            if (st === 'stop' && gap < 180) want = Math.max(0, (gap - 74) * 1.6);
            else if (st === 'slow' && gap < 130) want = ai.speed * 0.5;
            // brake for other cars / obstacles ahead on the same lane
            var leadCar = null, leadGap = Infinity;
            if (!_aiFar) {
                var _nearT = _tnear(car);
                for (var j = 0; j < _nearT.length; j++) {
                    var o = _nearT[j];
                    if (o === car || o.dead || o.remove) continue;
                    if (ai.axis === 'x') {
                        if (Math.abs(o.y - car.y) > 46) continue;
                        if (ai.sign > 0 && o.x > car.x) { var g = o.x - car.x; if (g < leadGap) { leadGap = g; leadCar = o; } }
                        else if (ai.sign < 0 && o.x < car.x) { var g = car.x - o.x; if (g < leadGap) { leadGap = g; leadCar = o; } }
                    } else {
                        if (Math.abs(o.x - car.x) > 46) continue;
                        if (ai.sign > 0 && o.y > car.y) { var g = o.y - car.y; if (g < leadGap) { leadGap = g; leadCar = o; } }
                        else if (ai.sign < 0 && o.y < car.y) { var g = car.y - o.y; if (g < leadGap) { leadGap = g; leadCar = o; } }
                    }
                }
            }
            var braking = false;
            if (leadCar) {
                var safe = (car.w + leadCar.w) * 0.5 + 22;
                if (leadGap <= safe + 6) { want = 0; braking = true; }
                else if (leadGap < safe + 150) {
                    var t = (leadGap - safe) / 150;
                    if (t < 0) t = 0; if (t > 1) t = 1;
                    want = Math.min(want, ai.speed * t + 8);
                    if (want < ai.speed * 0.45) braking = true;
                }
            }
            // stop for pedestrians ahead (checked every 3rd frame per car)
            car._pedCheck = (car._pedCheck || 0) + 1;
            if (!_aiFar && _nearPeds.length && (car._pedCheck % 3 === 0)) {
                for (var pi = 0; pi < _nearPeds.length; pi++) {
                    var pd = _nearPeds[pi];
                    if (!pd || pd.dead) continue;
                    var ddx = pd.x - car.x, ddy = pd.y - car.y;
                    if (ai.axis === 'x') {
                        var fwd = ddx * ai.sign;
                        if (fwd > 10 && fwd < 110 && Math.abs(ddy) < 30) { want = 0; braking = true; }
                    } else {
                        var fwd2 = ddy * ai.sign;
                        if (fwd2 > 10 && fwd2 < 110 && Math.abs(ddx) < 30) { want = 0; braking = true; }
                    }
                }
            }
            if (ai.turning) want *= 0.45;
            car.brake = braking;
            car.speed += (want - car.speed) * Math.min(1, dt * 2.6);
            var nx = car.x + (ai.axis === 'x' ? ai.sign * car.speed * dt : 0);
            var ny = car.y + (ai.axis === 'y' ? ai.sign * car.speed * dt : 0);
            // earthquake: cars slow down and swerve sideways (capped so M9.9 doesn't fling them)
            var qe = Math.min(quakeEnv(), 2.2);
            if (qe > 0) {
                car.speed = Math.max(0, car.speed - qe * 90 * dt);
                var wob = Math.sin(S.time * 11 + (car.tid || 0) * 3.7) * qe * 60;
                if (ai.axis === 'x') ny += wob * dt; else nx += wob * dt;
            }
            if (onBeltway(nx, ny)) {
                // the beltway has no cross traffic: turn around at its edge
                ai.sign = -ai.sign;
                car.speed = 0;
                nx = car.x; ny = car.y;
                // Occasionally turn at beltway intersections
                if (!_noTurn && hash(car.x, car.y) < 0.08 && !ai.turning) {
                    ai.turning = true;
                    ai.turnTimer = 2 + Math.random() * 3;
                }
            }
            // Turn at intersections occasionally: signal ~2s before arrival, then take a smooth curve
            if (!onBeltway(nx, ny) && !ai.turning) {
                var _step = ai.sign > 0 ? 1 : -1;
                var _apos = ai.axis === 'x' ? car.x : car.y;
                var _nextK = ai.sign > 0 ? Math.ceil(_apos / CELL - 0.5) : Math.floor(_apos / CELL - 0.5);
                var _nextPos = (_nextK + 0.5) * CELL;
                var _distNext = Math.abs(_nextPos - _apos);
                var _speedNow = Math.max(car.speed, 80);
                if (ai.signalT > 0) {
                    ai.signalT -= dt;
                    if (ai.signalT <= 0) {
                        ai.signalT = 0;
                        var _pt = ai.pendingTurn;
                        ai.pendingTurn = null;
                        if (_pt && !_noTurn) {
                            var _roadCenter = Math.round((ai.axis === 'x' ? car.y : car.x) / CELL - 0.5);
                            _roadCenter = (_roadCenter + 0.5) * CELL;
                            var _icx = ai.axis === 'x' ? _nextPos : _roadCenter;
                            var _icy = ai.axis === 'x' ? _roadCenter : _nextPos;
                            var _laneX = _icx + (_pt.sign > 0 ? -34 : 34);
                            var _laneY = _icy + (_pt.sign > 0 ? 34 : -34);
                            ai.turning = true;
                            ai.turnTimer = 0.7;
                            ai.turnDur = 0.7;
                            ai.oldAxis = ai.axis;
                            ai.oldSign = ai.sign;
                            ai.turnTargetAxis = _pt.axis;
                            ai.turnTargetSign = _pt.sign;
                            ai.turnSX = car.x; ai.turnSY = car.y;
                            if (_pt.axis === 'y') {
                                ai.turnEX = _laneX;
                                ai.turnEY = _icy + _pt.sign * 90;
                                ai.turnCX = _laneX;
                                ai.turnCY = car.y;
                            } else {
                                ai.turnEX = _icx + _pt.sign * 90;
                                ai.turnEY = _laneY;
                                ai.turnCX = car.x;
                                ai.turnCY = _laneY;
                            }
                        }
                    }
                } else if (!_noTurn && !(ai.turnCooldown > 0) && car.speed > 50 && _distNext < _speedNow * 2.1 && _distNext > 8) {
                    if (Math.random() < 0.02) {
                        var _tA = ai.axis === 'x' ? 'y' : 'x';
                        var _tS = ai.axis === 'x' ? ai.sign : -ai.sign;
                        ai.signalT = Math.max(0.25, _distNext / _speedNow);
                        ai.pendingTurn = { axis: _tA, sign: _tS };
                        ai.turnCooldown = 60 + Math.random() * 60;
                        var _hx = ai.axis === 'x' ? ai.sign : 0, _hy = ai.axis === 'y' ? ai.sign : 0;
                        var _nxh = _tA === 'x' ? _tS : 0, _nyh = _tA === 'y' ? _tS : 0;
                        car.turnSignal = (_hx * _nyh - _hy * _nxh) > 0 ? 1 : -1;
                    }
                } else if (!(ai.signalT > 0)) {
                    car.turnSignal = 0;
                }
            } else if (!ai.turning) {
                car.turnSignal = 0;
            }
            if (ai.turnCooldown > 0) ai.turnCooldown -= dt;
            if (ai.turning) {
                ai.turnTimer -= dt;
                var _u = clamp(1 - ai.turnTimer / ai.turnDur, 0, 1);
                var _eu = _u * _u * (3 - 2 * _u);
                nx = (1 - _eu) * (1 - _eu) * ai.turnSX + 2 * (1 - _eu) * _eu * ai.turnCX + _eu * _eu * ai.turnEX;
                ny = (1 - _eu) * (1 - _eu) * ai.turnSY + 2 * (1 - _eu) * _eu * ai.turnCY + _eu * _eu * ai.turnEY;
                var _toAng = ai.turnTargetAxis === 'x' ? (ai.turnTargetSign > 0 ? 0 : Math.PI) : (ai.turnTargetSign > 0 ? Math.PI / 2 : -Math.PI / 2);
                car.angle += norm(_toAng - car.angle) * Math.min(1, dt * 10);
                if (ai.turnTimer <= 0) {
                    ai.turning = false;
                    ai.axis = ai.turnTargetAxis;
                    ai.sign = ai.turnTargetSign;
                    car.turnSignal = 0;
                    car.x = ai.turnEX; car.y = ai.turnEY;
                }
            }
            // strictly one-way lanes: steer to the correct side for our direction
            var _laneK = Math.round((ai.axis === 'x' ? car.y : car.x) / CELL - 0.5);
            var _laneCenter = (_laneK + 0.5) * CELL;
            var _laneOffsets = ai.axis === 'x' ? (ai.sign > 0 ? [40, 90, 140] : [-40, -90, -140]) : (ai.sign > 0 ? [-40, -90, -140] : [40, 90, 140]);
            var _laneOff = _laneOffsets[ai.lane || 0];
            var _laneTarget = _laneCenter + _laneOff;
            var _laneK2 = Math.min(1, dt * 2.5);
            if (!ai.turning) {
                if (ai.axis === 'x') ny += (_laneTarget - ny) * _laneK2;
                else nx += (_laneTarget - nx) * _laneK2;
            }
            // avoid driving into another car (any angle): stop if the move would overlap
            var blocked = false;
            var _rbNear = len(car.x - RB_X, car.y - RB_Y) < RB_OUTER + 95;
            if (!ai.turning && car.speed > 0 && !_aiFar && !_rbNear) {
                var _nearT2 = _tnear(car);
                for (var k = 0; k < _nearT2.length; k++) {
                    var oc = _nearT2[k];
                    if (oc === car || oc.dead || oc.remove) continue;
                    var cca = Math.abs(Math.cos(car.angle)), csa = Math.abs(Math.sin(car.angle));
                    var oca = Math.abs(Math.cos(oc.angle || 0)), osa = Math.abs(Math.sin(oc.angle || 0));
                    var hw = (car.w * cca + car.h * csa) * 0.5;
                    var hh = (car.w * csa + car.h * cca) * 0.5;
                    var ohw = (oc.w * oca + oc.h * osa) * 0.5;
                    var ohh = (oc.w * osa + oc.h * oca) * 0.5;
                    if (Math.abs(nx - oc.x) < hw + ohw - 3 && Math.abs(ny - oc.y) < hh + ohh - 3) { blocked = true; break; }
                }
            }
            if (blocked) {
                car.speed = 0; car.brake = true; nx = car.x; ny = car.y;
                if (!ai.laneChangeCd || ai.laneChangeCd <= 0) {
                    if (ai.lane > 0) ai.lane -= 1;
                    else if (ai.lane < 2) ai.lane += 1;
                    ai.laneChangeCd = 2.5;
                }
            }
            if (ai.laneChangeCd > 0) ai.laneChangeCd -= dt;
            if (!ai.turning) {
                if (ai.axis === 'x') ny += (_laneTarget - ny) * Math.min(1, dt * 6);
                else nx += (_laneTarget - nx) * Math.min(1, dt * 6);
            }
            car.x = nx;
            car.y = ny;
            var targetAng = ai.axis === 'x' ? (ai.sign > 0 ? 0 : Math.PI) : (ai.sign > 0 ? Math.PI / 2 : -Math.PI / 2);
            if (!ai.turning) {
                car.angle = targetAng;
            }
            car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
            car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
            if (car.x <= WORLD_MIN + 10 || car.x >= WORLD_MAX - 10 || car.y <= WORLD_MIN + 10 || car.y >= WORLD_MAX - 10 || !isLandPos(car.x, car.y) || distToPlayer(car.x, car.y) > 3000) {
                placeTraffic(car);
            }
        }
        if (live < S.trafficTarget && S.trafficTimer <= 0) {
            var car2 = addCar(0, 0, 0, CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], 'traffic');
            placeTraffic(car2);
            S.trafficTimer = 0.6;
        }
    }

    function spawnCop() {
        var p = S.player;
        var off = rnd(820, 1120);
        var ang = Math.random() * TAU;
        var test = { x: playerX() + Math.cos(ang) * off, y: playerY() + Math.sin(ang) * off };
        // snap to the nearest road corridor
        if (Math.abs(Math.cos(ang)) > Math.abs(Math.sin(ang))) {
            var k = clamp(Math.round(test.y / CELL - 0.5), -GRID, GRID - 1);
            test.y = (k + 0.5) * CELL;
        } else {
            var k2 = clamp(Math.round(test.x / CELL - 0.5), -GRID, GRID - 1);
            test.x = (k2 + 0.5) * CELL;
        }
        var cop = addCar(test.x, test.y, Math.atan2(playerY() - test.y, playerX() - test.x), '#e9eef6', 'police');
        cop.health = 250;
        cop.ai = { chase: true };
        cop.shootCd = 1.2;
        cop.siren = Math.random() * 10;
        cop.skill = rnd(0.62, 0.82);
        cop.brain = Math.random() * 10;
        cop.offT = 0;
        S.copTimer = 2.2;
    }

    function spawnTank() {
        var pt = randomRoadPoint(1150, 1650);
        var tank = addCar(pt.x, pt.y, Math.atan2(playerY() - pt.y, playerX() - pt.x), '#68714d', 'tank');
        tank.w = 72;
        tank.h = 38;
        tank.health = 900;
        tank.police = true;
        tank.tank = true;
        tank.turret = tank.angle;
        tank.shootCd = 2.4;
        tank.ai = { chase: true };
        tank.speed = 0;
        toast(S.wanted >= 5.95 ? 'TANK INBOUND · SIX STARS' : 'TANK INBOUND · FOUR STARS', '#ff6f91');
        playSfx('tank', 0.55, 0.9, 2.6);
    }

    function spawnHeli() {
        var ang = Math.random() * TAU;
        var d = 1050;
        S.helis.push({
            x: playerX() + Math.cos(ang) * d,
            y: playerY() + Math.sin(ang) * d,
            angle: 0, rotor: Math.random() * 6, orbit: Math.random() * TAU,
            alt: 1, vx: 0, vy: 0, muzzleT: 0, muzzleAng: 0,
            washCd: 0, exhaustCd: 0, beacon: Math.random() * TAU,
            shootCd: 2.2, burst: 0, burstCd: 0
        });
        toast(S.wanted >= 5.95 ? 'POLICE CHOPPER INBOUND · SIX STARS' : 'POLICE CHOPPER INBOUND · FIVE STARS', '#ff6f91');
    }

    function spawnRoadblock() {
        // place a line of parked cars across the nearest road corridor to the player
        var px = playerX(), py = playerY();
        // pick a road line roughly between player and a random direction
        var ang = Math.random() * TAU;
        var dist = rnd(320, 720);
        var cx = px + Math.cos(ang) * dist;
        var cy = py + Math.sin(ang) * dist;
        var horizontal = Math.abs(Math.cos(ang)) < Math.abs(Math.sin(ang));
        // snap to road grid
        if (horizontal) {
            var k = clamp(Math.round(cy / CELL - 0.5), -GRID, GRID - 1);
            cy = (k + 0.5) * CELL;
        } else {
            var k2 = clamp(Math.round(cx / CELL - 0.5), -GRID, GRID - 1);
            cx = (k2 + 0.5) * CELL;
        }
        var perp = horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 };
        var along = horizontal ? { x: 0, y: 1 } : { x: 1, y: 0 };
        for (var i = -1; i <= 1; i++) {
            var bx = cx + perp.x * i * 26;
            var by = cy + perp.y * i * 26;
            var car = addCar(bx, by, Math.atan2(along.y, along.x), '#f0c96a', 'roadblock');
            car.kind = 'roadblock';
            car.driver = 'none';
            car.police = true;
            car.health = 120;
            car.ai = null;
        }
        // cones (props) for visibility
        for (var j = -2; j <= 2; j++) {
            S.props.push({ x: cx + perp.x * j * 13, y: cy + perp.y * j * 13 + along.x * 0, w: 6, h: 6, a: 0, kind: 'cone' });
        }
    }

    function updateHelis(dt) {
        if (!S.helis.length) return;
        var p = S.player;
        if (!p) { S.helis = []; return; }
        var tx = S.hidden ? S.lastSeen.x : playerX();
        var ty = S.hidden ? S.lastSeen.y : playerY();
        for (var i = S.helis.length - 1; i >= 0; i--) {
            var h = S.helis[i];
            h.rotor += dt * 24;
            var dx = tx - h.x, dy = ty - h.y;
            var d = len(dx, dy) || 1;
            var vx = 0, vy = 0;
            if (d > 430) { vx = dx / d * 250; vy = dy / d * 250; }
            else if (d < 220) { vx = -dx / d * 165; vy = -dy / d * 165; }
            else {
                h.orbit += dt * 0.9;
                vx = Math.cos(h.orbit) * 130;
                vy = Math.sin(h.orbit) * 130;
            }
            h.vx = vx; h.vy = vy;
            h.x += vx * dt;
            h.y += vy * dt;
            h.angle += norm(Math.atan2(ty - h.y, tx - h.x) - h.angle) * Math.min(1, dt * 3);
            if (h.burst > 0) {
                h.burstCd -= dt;
                if (h.burstCd <= 0) {
                    h.burst--;
                    h.burstCd = 0.14;
                    var aim = Math.atan2(ty - h.y, tx - h.x) + rnd(-0.07, 0.07);
                    spawnBullet(h.x + Math.cos(aim) * 26, h.y + Math.sin(aim) * 26, aim, 1080, 'heli');
                    h.muzzleT = 0.12; h.muzzleAng = aim;
                    for (var _hs = 0; _hs < 6; _hs++) {
                        part(h.x + Math.cos(aim) * 28, h.y + Math.sin(aim) * 28,
                            Math.cos(aim) * rnd(60, 220) + rnd(-40, 40), Math.sin(aim) * rnd(60, 220) + rnd(-40, 40),
                            rnd(0.08, 0.18), rnd(1.2, 2.6), '#ffe6a8', 'spark');
                    }
                    for (var _hp = 0; _hp < 3; _hp++) {
                        part(h.x + Math.cos(aim) * rnd(2, 10), h.y + Math.sin(aim) * rnd(2, 10),
                            Math.cos(aim) * rnd(20, 60) + rnd(-12, 12), Math.sin(aim) * rnd(20, 60) + rnd(-12, 12),
                            rnd(0.25, 0.45), rnd(2.5, 4), '#9aa3ad', 'smoke');
                    }
                    playSfx('gun', clamp(1 - d / 1500, 0, 1) * 0.42, 0.6, 0.34, clamp((h.x - playerX()) / 800, -1, 1));
                }
            }
            h.shootCd -= dt;
            if (!S.hidden && h.shootCd <= 0 && d < 780 && lineClear(h.x, h.y, tx, ty)) {
                h.burst = 3;
                h.burstCd = 0;
                h.shootCd = rnd(2.6, 3.8);
            }
            // muzzle flash decay
            if (h.muzzleT > 0) h.muzzleT = Math.max(0, h.muzzleT - dt);
            // beacon phase
            h.beacon = (h.beacon || 0) + dt * 3.6;
            // exhaust smoke from rear rotor/engine
            h.exhaustCd = (h.exhaustCd || 0) - dt;
            if (h.exhaustCd <= 0) {
                h.exhaustCd = rnd(0.12, 0.2);
                var rx = h.x - Math.cos(h.angle) * 34;
                var ry = h.y - Math.sin(h.angle) * 34;
                part(rx, ry, -Math.cos(h.angle) * rnd(20, 55) + rnd(-18, 18), -Math.sin(h.angle) * rnd(20, 55) + rnd(-18, 18), rnd(0.5, 0.9), rnd(2.5, 4.5), '#9aa3ad', 'smoke');
            }
            // rotor wash dust on ground when low
            h.washCd = (h.washCd || 0) - dt;
            if (h.washCd <= 0 && (h.alt || 1) > 0.3) {
                h.washCd = 0.08;
                var wnum = 4;
                for (var wi = 0; wi < wnum; wi++) {
                    var wa = (h.rotor || 0) * 0.4 + wi * (TAU / wnum) + rnd(-0.4, 0.4);
                    var wr = rnd(38, 62);
                    part(h.x + Math.cos(wa) * wr, h.y + Math.sin(wa) * wr,
                        Math.cos(wa) * rnd(40, 90), Math.sin(wa) * rnd(40, 90),
                        rnd(0.35, 0.6), rnd(1.6, 3.2), 'rgba(180,175,160,.55)', 'spark');
                }
            }
            if (S.wanted < 1 && d > 1500) S.helis.splice(i, 1);
        }
    }

    function updatePolice(dt) {
        for (var i = 0; i < S.cars.length; i++) {
            var car = S.cars[i];
            if (!car.police || car.dead || car.boat) continue;
            if (car === S.player.car) continue;
            if (car.keepForArrest) continue;
            if (S.tornado && !car.heli) {
                var _tdp2 = len(car.x - S.tornado.x, car.y - S.tornado.y);
                if (_tdp2 < (S.tornado.radius || 3000)) { tornadoSuckCar(car, S.tornado, dt); continue; }
            }
            car.siren += dt;
            car.shootCd -= dt;
            var tx, ty;
            if (S.roadRagePed && S.roadRagePed.state !== 'down') { tx = S.roadRagePed.x; ty = S.roadRagePed.y; }
            else if (S.hidden) { tx = S.lastSeen.x; ty = S.lastSeen.y; }
            else { tx = playerX(); ty = playerY(); }
            var d = len(tx - car.x, ty - car.y);
            if (car.tank && !car.garage && S.wanted < 1) { car.remove = true; continue; }
            if (d > 2800 && S.wanted < 1 && !car.tank) { car.remove = true; continue; }
            if (S.hidden && d < 240) { car.remove = true; continue; }
            // Cruisers that fall out of the camera and far behind are recycled:
            // the chase keeps its current pressure but nobody is left driving
            // around an empty part of the city forever.
            if (!car.tank) {
                if (!inView(car.x, car.y, 110)) car.offT = (car.offT || 0) + dt;
                else car.offT = 0;
                if (car.offT > 1.8 && d > 900) {
                    car.remove = true;
                    S.copTimer = Math.min(S.copTimer || 0, 0.12);
                    continue;
                }
            }
            var want = Math.atan2(ty - car.y, tx - car.x);
            var skill = car.skill || 0.72;
            var brain = car.brain || 0;
            want += Math.sin(S.time * 1.7 + brain) * 0.075 + Math.sin(S.time * 0.63 + brain * 2) * 0.035;
            var diff = norm(want - car.angle);
            var pan = clamp((car.x - playerX()) / 700, -1, 1);
            if (car.tank) {
                if (!car.turret) car.turret = car.angle;
                car.turret += norm(want - car.turret) * Math.min(1, dt * 1.7);
                car.angle += clamp(diff, -1.7 * dt, 1.7 * dt);
                var tankTarget = d > 460 ? 215 : (d > 180 ? 150 : 60);
                car.speed += clamp(tankTarget - car.speed, -430 * dt, 380 * dt);
                car.vx = Math.cos(car.angle) * car.speed;
                car.vy = Math.sin(car.angle) * car.speed;
                car.x += car.vx * dt;
                car.y += car.vy * dt;
                car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
                car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
                resolveCarWorld(car);
                if (!S.hidden && d < 980 && car.shootCd <= 0 && lineClear(car.x, car.y, tx, ty)) {
                    var taim = car.turret + rnd(-0.025, 0.025);
                    spawnBullet(car.x + Math.cos(taim) * 44, car.y + Math.sin(taim) * 44, taim, 760, 'tank');
                    car.shootCd = rnd(2.2, 3.1);
                    playSfx('gun', clamp(1 - d / 1300, 0, 1) * 0.75, 0.42, 0.72, pan);
                    for (var tf = 0; tf < 7; tf++) {
                        part(car.x + Math.cos(taim) * 46, car.y + Math.sin(taim) * 46,
                            Math.cos(taim) * rnd(80, 240) + rnd(-60, 60), Math.sin(taim) * rnd(80, 240) + rnd(-60, 60),
                            rnd(0.12, 0.3), rnd(2, 4), '#ffd166', 'spark');
                    }
                    scarePeds(car.x, car.y, 380);
                }
                continue;
            }
            // keep cruisers on the street instead of driving into buildings
            var look = 76;
            var aheadX = car.x + Math.cos(car.angle) * look;
            var aheadY = car.y + Math.sin(car.angle) * look;
            if (!onRoad(aheadX, aheadY)) {
                var lX = car.x + Math.cos(car.angle - 0.7) * look;
                var lY = car.y + Math.sin(car.angle - 0.7) * look;
                var rX = car.x + Math.cos(car.angle + 0.7) * look;
                var rY = car.y + Math.sin(car.angle + 0.7) * look;
                if (onRoad(lX, lY) && !onRoad(rX, rY)) want -= 0.62;
                else if (onRoad(rX, rY) && !onRoad(lX, lY)) want += 0.62;
                else want += (car.side || (car.side = Math.random() < 0.5 ? 1 : -1)) * 0.62;
            }
            var turnRate = car.offT > 0 ? 1.65 : 2.35;
            car.angle += clamp(norm(want - car.angle), -turnRate * dt, turnRate * dt);
            var target = (d > 420 ? 305 : (d > 170 ? 220 : 80)) * skill;
            car.speed += clamp(target - car.speed, -680 * dt, 360 * dt);
            car.vx = Math.cos(car.angle) * car.speed;
            car.vy = Math.sin(car.angle) * car.speed;
            car.x += car.vx * dt;
            car.y += car.vy * dt;
            car.x = clamp(car.x, WORLD_MIN, WORLD_MAX);
            car.y = clamp(car.y, WORLD_MIN, WORLD_MAX);
            resolveCarWorld(car);
            if (!S.hidden && S.wanted >= 2.6 && d < 540 && car.shootCd <= 0 && lineClear(car.x, car.y, tx, ty)) {
                var aim = Math.atan2(ty - car.y, tx - car.x) + rnd(-0.08, 0.08);
                spawnBullet(car.x + Math.cos(aim) * 26, car.y + Math.sin(aim) * 26, aim, 980, 'cop');
                car.shootCd = rnd(0.8, 1.5);
                playSfx('gun', clamp(1 - d / 1200, 0, 1) * 0.5, rnd(0.9, 1.04), 0.42, pan);
                part(car.x + Math.cos(aim) * 28, car.y + Math.sin(aim) * 28, 0, 0, 0.12, 2, '#ffd166', 'spark');
            }
        }
    }

    function startArrest() {
        var p = S.player;
        if (!p || S.jailed || S.over) return;
        var C = null, bd = 340;
        for (var i = 0; i < S.cars.length; i++) {
            var c = S.cars[i];
            if (!c.police || c.dead || c.tank || c.remove || c === p.car) continue;
            var d = len(c.x - p.x, c.y - p.y);
            if (d < bd) { bd = d; C = c; }
        }
        if (!C) { busted(); return; }
        S.arrestT = 0;
        S.wanted = 0;
        S.wantedCool = 0;
        S.wantedReason = '';
        C.keepForArrest = true;
        C.vx = C.vy = 0; C.speed = 0; C.driver = 'none'; C.shootCd = 999; C.doorOpen = 0;
        S.footCops = [];
        S.helis = [];
        for (var j = 0; j < S.cars.length; j++) {
            if (S.cars[j] !== C && S.cars[j].police) S.cars[j].remove = true;
        }
        var a = {
            type: 'arrest', t: 0, dur: 3.0, u: 0, car: C,
            pCar: null, fromCar: false,
            lanim: 0, ganim: 0, showLead: false, showGuard: false,
            cuffDone: false, thumpDone: false
        };
        p.enterHidden = false;
        p.arrestHide = 0;
        p.arrestPose = 2;
        var p0x = p.x, p0y = p.y;
        a.startAng = p.angle || 0;
        if (p.car) {
            var pc = p.car;
            a.pCar = pc;
            a.fromCar = true;
            a.pStartX = p.x; a.pStartY = p.y;
            pc.vx = pc.vy = 0; pc.speed = 0; pc.driver = 'none'; pc.shootCd = 999;
            if (pc.kind === 'player') pc.kind = 'parked';
            p.car = null;
            var poff = (pc.h || 24) * 0.5 + 16;
            var pf = pushCircle(pc.x + (-Math.sin(pc.angle)) * poff, pc.y + Math.cos(pc.angle) * poff, 11);
            p0x = pf.x; p0y = pf.y;
            a.startAng = pc.angle + Math.PI / 2;
            p.angle = a.startAng; p.aim = a.startAng;
        }
        a.p0x = p0x; a.p0y = p0y;
        p.x = p0x; p.y = p0y;
        var nx = -Math.sin(C.angle), ny = Math.cos(C.angle);
        var fx = Math.cos(C.angle), fy = Math.sin(C.angle);
        var doorOff = (C.h || 24) * 0.5 + 12;
        var doorX = C.x + nx * doorOff, doorY = C.y + ny * doorOff;
        a.nx = nx; a.ny = ny; a.doorX = doorX; a.doorY = doorY;
        a.c1x = doorX + fx * 10; a.c1y = doorY + fy * 10;
        a.c2x = doorX - fx * 8; a.c2y = doorY - fy * 8;
        var tdx = doorX - p0x, tdy = doorY - p0y, tdist = len(tdx, tdy) || 1;
        var tux = tdx / tdist, tuy = tdy / tdist;
        a.faceCop = Math.atan2(tuy, tux);
        a.faceAway = a.faceCop + Math.PI;
        var standD = Math.min(15.5, Math.max(6, tdist - 6));
        a.standX = p0x + tux * standD; a.standY = p0y + tuy * standD;
        a.guardX = p0x - tuy * 16 + tux * 3; a.guardY = p0y + tux * 16 + tuy * 3;
        var eoff = doorOff + 14;
        var endX = C.x + nx * eoff, endY = C.y + ny * eoff;
        a.endX = endX; a.endY = endY;
        a.endAng = Math.atan2(-ny, -nx);
        a.copEndX = endX + fx * 9; a.copEndY = endY + fy * 9;
        a.guardEndX = endX - fx * 12; a.guardEndY = endY - fy * 12;
        a.lx = a.c1x; a.ly = a.c1y; a.lang = a.faceCop;
        a.gx = a.c2x; a.gy = a.c2y; a.gang = a.faceCop;
        S.anim = a;
        playSfx('door', 0.45, 1.05, 0.35);
        vib([30, 30, 30]);
    }

    function updateArrest(dt) {
        if (S.jailed || S.scene !== 'city' || S.over) return;
        if (S.anim && S.anim.type === 'arrest') { S.arrestT = 0; return; }
        var p = S.player;
        var level = Math.ceil(S.wanted);
        if (level < 1 || level > 2) { S.arrestT = 0; return; }
        var px = playerX(), py = playerY();
        var slow = p.car ? len(p.car.vx, p.car.vy) < 58 : true;
        var near = false;
        if (slow) {
            for (var i = 0; i < S.cars.length; i++) {
                var c = S.cars[i];
                if (!c.police || c.dead || c.tank) continue;
                if (len(c.x - px, c.y - py) < 110) { near = true; break; }
            }
        }
        if (near) {
            S.arrestT += dt;
            if (S.arrestT >= 2.4) { startArrest(); return; }
        } else {
            S.arrestT = Math.max(0, S.arrestT - dt * 2.2);
        }
    }

    function busted() {
        if (S.jailed || S.over) return;
        var p = S.player;
        S.anim = null;
        p.enterHidden = false;
        p.arrestPose = 0;
        p.arrestHide = 0;
        S.jailed = true;
        S.jailT = 20;
        vib([80, 40, 80]);
        S.arrestT = 0;
        S.shift = null;
        S.hidden = false;
        S.wanted = 0;
        S.wantedCool = 0;
        S.wantedReason = '';
        S.heist = null;
        S.heistCool = 60;
        // jail takes the money you are carrying
        p.cash = 0;
        S.saveT = 0.1;
        if (p.car) {
            var car = p.car;
            car.driver = 'none';
            car.vx = car.vy = 0;
            car.speed = 0;
            if (car.kind === 'player') car.kind = 'parked';
            snapToCurb(car);
            p.x = car.x; p.y = car.y;
            p.car = null;
        }
        p.hp = Math.max(60, p.hp);
        S.footCops = [];
        S.helis = [];
        for (var i = 0; i < S.cars.length; i++) {
            if (S.cars[i].police) S.cars[i].remove = true;
        }
        var jb = null;
        for (var b = 0; b < S.buildings.length; b++) {
            if (S.buildings[b].kind === 'jail') { jb = S.buildings[b]; break; }
        }
        if (!jb) {
            jb = {
                x: JAIL_I * CELL - CELL / 2, y: JAIL_J * CELL - CELL / 2,
                w: CELL, h: CELL, kind: 'jail', seed: 7, bay: null, warehouse: false
            };
        }
        playSfx('door', 0.65, 0.7, 1.3);
        fadeTransition(function () {
            S.whSave = { x: jb.x + jb.w / 2, y: jb.y + jb.h + 70 };
            S.scene = 'wh';
            S.wh = buildPlaceInterior(jb);
            p.x = 0;
            p.y = -40;
            p.angle = -Math.PI / 2;
            p.aim = -Math.PI / 2;
            p.footAnim = 0;
            S.cam.x = p.x;
            S.cam.y = p.y;
            S.talk = null;
        });
        toast('Busted \u00b7 yen seized \u00b7 you are in the precinct cells', '#ff9aa8');
    }

    function releaseFromJail() {
        S.jailed = false;
        S.jailT = 0;
        var p = S.player;
        fadeTransition(function () {
            S.scene = 'city';
            S.wh = null;
            S.talk = null;
            p.x = JAIL_I * CELL + CELL / 2;
            p.y = JAIL_J * CELL + CELL / 2 + 120;
            p.angle = Math.PI / 2;
            p.aim = Math.PI / 2;
            p.hp = 100;
            p.car = null;
            S.cam.x = p.x;
            S.cam.y = p.y;
        });
        S.wanted = 0;
        S.wantedCool = 0;
        S.arrestT = 0;
        S.copTimer = 6;
        toast('Out of jail \u00b7 they kept your guns and your ride', '#9fb3c8');
    }

    /* ------------------------- warehouse interior ------------------------- */

    var CAR_COLOR_NAMES = {
        '#d94f4f': 'red', '#4f7fd9': 'blue', '#d9c04f': 'yellow', '#e6ebf2': 'white',
        '#333a44': 'black', '#7a4fd9': 'purple', '#4fd9a7': 'green', '#c46a2e': 'orange'
    };
    var NPC_COLORS = ['#c98a5b', '#8b6fd9', '#5bc9a0', '#d98b5b', '#6b9bd9'];

    function buildWarehouseInterior(b, idx) {
        var w = 1560, h = 1080;
        var seed = idx * 3.77 + 1.3;
        var names = ['Rico', 'Nadia', 'Vex', 'Tomas', 'June'];
        var lines = [
            'This is our shop. Nobody walks in here but us.',
            'The cops never look inside a warehouse. Remember that.',
            'Bring us cars, we pay you. Simple as that.',
            'Keep your head down out there.',
            'Talk to Rico if you want work.'
        ];
        var slots = [
            { x: -430, y: -170 }, { x: -110, y: -300 }, { x: 260, y: -150 },
            { x: 480, y: 130 }, { x: -360, y: 190 }
        ];
        var npcs = [];
        for (var i = 0; i < names.length; i++) {
            npcs.push({
                x: slots[i].x, y: slots[i].y, angle: Math.PI / 2,
                name: names[i], line: lines[i],
                color: NPC_COLORS[i % NPC_COLORS.length],
                anim: Math.random() * 6, homeX: slots[i].x, homeY: slots[i].y,
                drift: Math.random() * TAU, speed: rnd(0.25, 0.55),
                kind: i === 0 ? 'fixer' : 'talk'
            });
        }
        var crates = [];
        for (var c = 0; c < 18; c++) {
            var cx = -w / 2 + 140 + hash(seed, c) * (w - 280);
            var cy = -h / 2 + 140 + hash(seed, c + 40) * (h - 280);
            if (Math.abs(cx) < 190 && cy > h / 2 - 240) continue;
            if (Math.abs(cx) < 220 && Math.abs(cy) < 120) continue;
            crates.push({
                x: cx, y: cy,
                w: 52 + hash(seed, c + 80) * 38,
                h: 46 + hash(seed, c + 120) * 32
            });
        }
        return {
            b: b, idx: idx, w: w, h: h, npcs: npcs, crates: crates, stations: [], furn: [],
            name: 'WAREHOUSE ' + (Math.abs(idx) % 89 + 11),
            door: { x: 0, y: h / 2 - 30, w: 170, h: 60 }
        };
    }

    /* ------------------------- enterable places ------------------------- */

         var ENTERABLE = { casino: 1, restaurant: 1, apartment: 1, house: 1, shop: 1, jail: 1, hospital: 1, onsen: 1, wedge: 1, gasstation: 1, tailor: 1, barber: 1, phonecase: 1, bar: 1, shooting: 1 };
    var PLACE_TITLES = {
        casino: ['PACHINKO PALMS', 'GOLDEN HANKO CASINO', 'LUCKY SPHINX', 'KABUKICHO CASINO'],
        restaurant: ['RAMEN ICHIBA', 'IZAKAYA BLUE', 'UDON HOUSE', 'OKONOMI GRILL', 'HIRAGI DINER'],
        wedge: ['DON DON DONKI'],
        apartment: ['KOENJI APARTMENTS', 'SAKURA LOFTS', 'KAEDE COURT'],
        house: ['DEN-EN HOME', 'SAKURA GROVE HOUSE', 'KAEDE HOUSE'],
        shop: ['KONBINI MART', 'DENKI BAZAAR', 'HANDS HARDWARE', 'KIMONO RACK', 'SEICOMART', 'FUDOSAN REALTY'],
        jail: ['KEISHICHO PRECINCT \u00b7 JAIL'],
        warehouse: ['SOUKO WAREHOUSE'],
        hospital: ['TOKYO GENERAL HOSPITAL', 'MEIJI MEMORIAL', 'SAKURA MEDICAL CENTER', 'KEIJI HOSPITAL', 'SHINJUKU CLINIC'],
        onsen: ['TAMAGAWA ONSEN', 'KUSATSU SPRINGS', 'ONSEN YU', 'HOT SPRING INN'],
        tailor: ['AURELIA TAILORS', 'SILK & THREAD', 'MIDNIGHT OUTFITS'],
        barber: ['THE GOLDEN COMB', 'SHINJUKU CUTS', 'BLADE & FADE'],
        phonecase: ['PHONE CASE SHOP', 'CASE & COLOR', 'SHELL WORKS'],
        bar: ['THE DRUNKEN CRANE', 'SAKURA BAR', 'NEON TAP'],
        shooting: ['VESPERA SHOOTING RANGE'],
        gasstation: ['GAS STATION']
    };
    var PLACE_SUBS = {
        casino: 'BET AT THE PACHINKO \u00b7 WORK THE TABLES',
        restaurant: 'EAT \u00b7 WORK THE KITCHEN',
        apartment: 'MANSIONS FOR SALE',
        house: 'FOR SALE \u00b7 DEN-EN CHO',
        shop: 'SHOP \u00b7 FUDOSAN IN THE BACK',
        jail: 'CELL BLOCK \u00b7 POLICE GUARD',
        warehouse: 'NO COPS \u00b7 NO GUNS',
        hospital: 'ER \u00b7 NURSE STATION',
        onsen: 'SOAK IN THE HOT WATER \u00b7 FULL HEAL',
        tailor: 'CHANGE YOUR OUTFIT \u00b7 LOSE THE COPS',
        barber: 'NEW HAIR \u00b7 LOSE THE COPS',
        phonecase: 'PHONE CASE \u00b7 \u00a55000',
        bar: 'BEER \u00b7 \u00a515000',
        shooting: 'FIVE TARGETS \u00b7 FREE SHOOTING \u00b7 NO COPS',
        wedge: 'HUGE EMPTY HALL \u00b7 NOTHING INSIDE YET',
        gasstation: 'VENDING \u00b7 CHECKOUT \u00b7 CASHIER'
    };
    var SHOP_ITEMS = [
        { name: 'Snack & coffee', cost: y(40), effect: 'heal' },
        { name: 'Ammo box (+24)', cost: y(80), effect: 'ammo' },
        { name: 'Body armour', cost: y(120), effect: 'armour' },
        { name: 'Fresh outfit', cost: y(150), effect: 'style' },
        { name: 'Lottery ticket', cost: y(50), effect: 'lotto' },
        { name: 'Realty licence', cost: 0, effect: 'job' },
    ];
    var ROLE_INFO = {
        dealer: { pay: y(9), verb: 'deal a hand' },
        chef: { pay: y(7), verb: 'cook an order' },
        guard: { pay: y(6), verb: 'walk the block' },
        realtor: { pay: y(11), verb: 'show a home' },
        nurse: { pay: y(8), verb: 'tend to patients' },
        attendant: { pay: y(5), verb: 'scrub the tubs' }
    };

    function placeTitle(kind, seed) {
        var list = PLACE_TITLES[kind] || PLACE_TITLES.warehouse;
        return list[Math.floor(hash(seed, 301) * list.length) % list.length];
    }

    function nearestPlace() {
        var p = S.player, best = null, bd = 96;
        if (!p || p.car) return null;
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (!ENTERABLE[b.kind]) continue;
            var dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w));
            var dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
            var d = len(dx, dy);
            if (d < bd) { bd = d; best = b; }
        }
        return best;
    }

    function nearestVending() {
        var p = S.player, best = null, bd = 54;
        if (!p || p.car) return null;
        for (var i = 0; i < S.props.length; i++) {
            var pr = S.props[i];
            if (pr.kind !== 'vending') continue;
            var d = len(pr.x - p.x, pr.y - p.y);
            if (d < bd) { bd = d; best = pr; }
        }
        return best;
    }
    function nearestPhoneStore() {
        var p = S.player, best = null, bd = 140;
        if (!p || p.car) return null;
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (b.kind !== 'phone_store') continue;
            var dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w));
            var dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
            var d = len(dx, dy);
            if (d < bd) { bd = d; best = b; }
        }
        return best;
    }
    function cityOpenPhoneStore() {
        var el = document.getElementById('chPhoneStore');
        if (el) el.classList.add('is-on');
    }
    function cityClosePhoneStore() {
        var el = document.getElementById('chPhoneStore');
        if (el) el.classList.remove('is-on');
    }
    function cityOpenVesperaStats() {
        var body = document.getElementById('chVesperaStatsBody');
        if (body) {
            var p = S.player || {};
            body.innerHTML =
                '<div class="ch-vespera-stat">Cash: \u00a5' + (p.cash || 0).toLocaleString() + '</div>' +
                '<div class="ch-vespera-stat">HP: ' + (p.hp || 0) + '/' + (p.maxHp || 100) + '</div>' +
                '<div class="ch-vespera-stat">Missions done: ' + (S.missionsDone || 0) + '</div>' +
                '<div class="ch-vespera-stat">Wanted: ' + (S.wanted || 0) + '</div>' +
                '<div class="ch-vespera-stat">Crimes: ' + (S.crimes || 0) + '</div>' +
                '<div class="ch-vespera-stat">Phone: ' + (p.phoneModel || 'none') + '</div>';
        }
        var el = document.getElementById('chVesperaStats');
        if (el) el.classList.add('is-on');
    }
    function cityCloseVesperaStats() {
        var el = document.getElementById('chVesperaStats');
        if (el) el.classList.remove('is-on');
    }
    function cityOpenPhoneCase() {
        var el = document.getElementById('chPhoneCase');
        if (el) el.classList.add('is-on');
    }
    function cityConfirmPhoneCase() {
        var input = document.getElementById('chPhoneCaseColor');
        var c = input ? input.value : null;
        if (c) { savePhoneCase(c); applyPhoneCase(); }
        var el = document.getElementById('chPhoneCase');
        if (el) el.classList.remove('is-on');
        toast('Phone case applied', '#7dffb0');
    }
    function cityCancelPhoneCase() {
        if (S.player) S.player.cash += 5000;
        var el = document.getElementById('chPhoneCase');
        if (el) el.classList.remove('is-on');
        toast('Refunded \u00a55000', '#ff9aa8');
    }
    function cityBuyPhone(model) {
        var p = S.player;
        if (!p) return;
        var price = model === 'iphone13' ? 36999 : 219999;
        if (p.cash < price) { toast('Need \u00a5' + price.toLocaleString() + ' for ' + (model === 'iphone13' ? 'iPhone 13' : 'iPhone 18 Pro'), '#ff9aa8'); return; }
        p.cash -= price;
        p.phoneModel = model;
        var btn = document.getElementById('chPhoneBtn');
        if (btn) btn.style.display = '';
        var phoneEl = document.getElementById('chPhone');
        if (phoneEl) phoneEl.classList.toggle('is-iphone13', model === 'iphone13');
        toast((model === 'iphone13' ? 'iPhone 13' : 'iPhone 18 Pro') + ' purchased', '#7dffb0');
        cityClosePhoneStore();
    }
    function cityChoosePhone(model) {
        savePhoneModel(model);
        if (S.player) S.player.phoneModel = model;
        var phoneBtn = document.getElementById('chPhoneBtn');
        if (phoneBtn) phoneBtn.style.display = '';
        var phoneEl = document.getElementById('chPhone');
        if (phoneEl) phoneEl.classList.toggle('is-iphone13', model === 'iphone13');
        toast((model === 'iphone13' ? 'iPhone 13' : 'iPhone 18 Pro') + ' selected', '#7dffb0');
    }
    function nearestStall() {
        var p = S.player, best = null, bd = 54;
        if (!p || p.car) return null;
        for (var i = 0; i < S.props.length; i++) {
            var pr = S.props[i];
            if (pr.kind !== 'stall') continue;
            var d = len(pr.x - p.x, pr.y - p.y);
            if (d < bd) { bd = d; best = pr; }
        }
        return best;
    }
    function nearestGasStation() {
        var p = S.player, best = null, bd = 90;
        if (!p) return null;
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (b.kind !== 'gasstation') continue;
            var dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w));
            var dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
            var d = len(dx, dy);
            if (d < bd) { bd = d; best = b; }
        }
        return best;
    }

    function vendDrink(vm) {
        var p = S.player;
        if (p.cash < y(30)) { toast('Need \u00a5' + y(30) + ' for a drink', '#ff9aa8'); return; }
        p.cash -= y(30);
        p.hp = Math.min(100, p.hp + 15);
        S.saveT = 0.1;
        playSfx('door', 0.35, 1.9, 0.25);
        // the FamilyMart chime when you buy from the machine
        playSfxClip('familymart', 0.85, 1, 5.2);
        toast('Vending machine \u00b7 cold drink \u00b7 +15 HP \u00b7 -\u00a5' + y(30), '#7dffb0');
    }

    function buildPlaceInterior(b) {
        var idx = S.buildings.indexOf(b);
        var wh = buildWarehouseInterior(b, idx);
        var kind = b.kind === 'house' ? 'house' : b.kind;
        wh.kind = kind;
        wh.name = placeTitle(kind, idx + 1);
        wh.subtitle = PLACE_SUBS[kind] || PLACE_SUBS.warehouse;
        if (kind === 'gasstation') {
            wh.w = 1200; wh.h = 900;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.furn.push({ x: 0, y: -260, w: 360, h: 54, type: 'counter' });
            wh.vending = [ { x: -320, y: -40, smashed: false }, { x: -320, y: 120, smashed: false }, { x: 320, y: -40, smashed: false } ];
            wh.register = { x: 0, y: -230, money: 100000, taken: false };
            var _cashier = { x: 0, y: -300, angle: Math.PI / 2, name: 'Cashier', line: 'Can I help you?', color: NPC_COLORS[0], anim: 0, homeX: 0, homeY: -300, drift: 0, speed: 0.2, kind: 'cashier', role: 'cashier', hp: 100, alive: true, alerted: false, lines: ['Can I help you?', 'We close at midnight.', 'Try the vending machines.'] };
            wh.npcs = [ _cashier ];
            wh.cashier = _cashier;
            wh.name = 'GAS STATION';
            wh.subtitle = 'VENDING \u00b7 CHECKOUT \u00b7 CASHIER';
            wh.homePrice = 0;
            return wh;
        }
        if (kind === 'wedge') {
            // the Don Don Donki: enterable now, but a huge empty hall — nothing inside yet
            wh.w = 3400; wh.h = 2400;
            wh.npcs = [];
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            // rows and rows of battery packs or energy drinks (50/50)
            for (var _br = 0; _br < 5; _br++) {
                for (var _bc = 0; _bc < 7; _bc++) {
                    if (Math.random() < 0.5) {
                        wh.stations.push({ x: -1200 + _bc * 400, y: -800 + _br * 400, type: 'battery', label: 'BATTERY PACK \u00a550000' });
                    } else {
                        wh.stations.push({ x: -1200 + _bc * 400, y: -800 + _br * 400, type: 'drink', label: 'ENERGY DRINK \u00a515000' });
                    }
                }
            }
            wh.name = 'DON DON DONKI';
            wh.subtitle = 'BATTERY PACKS \u00b7 ROWS AND ROWS';
            wh.homePrice = 0;
            return wh;
        }
        if (kind === 'tailor') {
            wh.w = 1200; wh.h = 900;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.furn.push({ x: 0, y: -260, w: 360, h: 54, type: 'counter' });
            wh.stations.push({ x: 0, y: -40, type: 'outfit', label: 'CHANGE OUTFIT \u00b7 CLEAR STARS' });
            wh.npcs = [];
            wh.name = placeTitle('tailor', idx + 1);
            wh.subtitle = PLACE_SUBS.tailor;
            wh.homePrice = 0;
            return wh;
        }
        if (kind === 'barber') {
            wh.w = 1200; wh.h = 900;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.furn.push({ x: 0, y: -260, w: 360, h: 54, type: 'counter' });
            wh.stations.push({ x: 0, y: -40, type: 'hair', label: 'CHANGE HAIR \u00b7 CLEAR STARS' });
            wh.npcs = [];
            wh.name = placeTitle('barber', idx + 1);
            wh.subtitle = PLACE_SUBS.barber;
            wh.homePrice = 0;
            return wh;
        }
        if (kind === 'phonecase') {
            wh.w = 1200; wh.h = 900;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.furn.push({ x: 0, y: -260, w: 360, h: 54, type: 'counter' });
            wh.stations.push({ x: 0, y: -40, type: 'phonecase', label: 'PHONE CASE \u00b7 \u00a55000' });
            wh.npcs = [];
            wh.name = placeTitle('phonecase', idx + 1);
            wh.subtitle = 'PHONE CASE';
            wh.homePrice = 0;
            return wh;
        }
        if (kind === 'bar') {
            wh.w = 1200; wh.h = 900;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.furn.push({ x: 0, y: -260, w: 360, h: 54, type: 'counter' });
            wh.stations.push({ x: 0, y: -40, type: 'bar', label: 'BEER \u00b7 \u00a515000' });
            wh.npcs = [];
            wh.name = placeTitle('bar', idx + 1);
            wh.subtitle = 'BAR';
            wh.homePrice = 0;
            return wh;
        }
        if (kind === 'jail') {
            wh.w = 1560; wh.h = 1080;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.homePrice = 0;
            wh.name = placeTitle('jail', idx + 1);
            wh.subtitle = PLACE_SUBS.jail;
            wh.door = { x: 0, y: wh.h / 2 - 30, w: 170, h: 60 };
            wh.cells = [
                { x: -330, y: -310, w: 300, h: 280, no: '01' },
                { x: 0, y: -310, w: 300, h: 280, no: '02' },
                { x: 330, y: -310, w: 300, h: 280, no: '03' }
            ];
            wh.stations.push({ x: -300, y: 62, type: 'job', label: 'GUARD POST' });
            wh.npcs = [
                { x: -300, y: -118, angle: Math.PI / 2, name: 'Sgt. Hale', line: 'The guard post pays if you want the work.', color: '#3c5f96', anim: 0, homeX: -300, homeY: -118, drift: 0, speed: 0.12, kind: 'manager', role: 'guard', lines: ['The guard post pays if you want the work.', 'Twenty seconds and you are out.', 'Keep walking, inmate.'] },
                { x: 180, y: -126, angle: Math.PI / 2, name: 'Officer Rae', line: 'Cell block is that way. Do not run.', color: '#2c4670', anim: 1.2, homeX: 180, homeY: -126, drift: 0.6, speed: 0.16, kind: 'talk', role: 'guard', lines: ['Cell block is that way. Do not run.', 'Keep walking, inmate.', 'Twenty seconds and you are out.'] },
                { x: 545, y: 128, angle: Math.PI, name: 'Officer Vic', line: 'No visitors without a badge.', color: '#2c4670', anim: 2.4, homeX: 545, homeY: 128, drift: 1.1, speed: 0.16, kind: 'talk', role: 'guard', lines: ['No visitors without a badge.', 'The cells are full tonight.', 'Mind the yellow line.'] }
            ];
            wh.managerRole = 'guard';
            return wh;
        }
        if (kind === 'shooting') {
            wh.w = 1440; wh.h = 800;
            wh.crates = [];
            wh.stations = [];
            wh.furn = [];
            wh.homePrice = 0;
            wh.name = placeTitle('shooting', idx + 1);
            wh.subtitle = PLACE_SUBS.shooting;
            wh.door = { x: 0, y: wh.h / 2 - 30, w: 170, h: 60 };
            wh.barrier = { x: 0, y: 70, w: 1360, h: 34 };
            wh.lanes = [-360, -180, 0, 180, 360];
            wh.dummies = [];
            for (var _shd = 0; _shd < wh.lanes.length; _shd++) {
                wh.dummies.push({ x: wh.lanes[_shd], y: -150, down: false, t: 0, downAng: -Math.PI / 2, rise: 0, wob: _shd * 1.3 });
            }
            wh.npcs = [{ x: -560, y: 190, angle: 0, name: 'Ranger', line: 'Five targets. Shoot them and they bounce back up in two seconds.', color: '#b13a35', anim: 0, homeX: -560, homeY: 190, drift: 0, speed: 0.12, kind: 'talk', lines: ['Five targets. Shoot them and they bounce back up in two seconds.', 'Aim over the barrier. The dummies are tough.', 'No cops inside. Fire away.'] }];
            wh.managerRole = 'talk';
            return wh;
        }
        wh.crates = [];
        wh.stations = [];
        wh.furn = [];
        var hw = wh.w / 2, hh = wh.h / 2;
        // furniture
        var tables = kind === 'casino' ? [[-380, -120], [0, -180], [380, -120], [-200, 130], [200, 130]] :
            (kind === 'restaurant' ? [[-300, -70], [0, -70], [300, -70], [-200, 170], [200, 170]] :
            (kind === 'shop' ? [[-260, -40], [-260, 120], [120, -40], [120, 120]] :
            (kind === 'apartment' || kind === 'house' ? [[-380, -60], [380, -60], [0, 190]] : [])));
        for (var t = 0; t < tables.length; t++) {
            wh.furn.push({ x: tables[t][0], y: tables[t][1], w: 74, h: 74, type: kind === 'casino' ? 'table' : 'table' });
        }
        if (kind === 'restaurant') wh.furn.push({ x: 0, y: -260, w: 300, h: 54, type: 'counter' });
        if (kind === 'shop') wh.furn.push({ x: 0, y: -300, w: 340, h: 54, type: 'counter' });
        if (kind === 'apartment' || kind === 'house') {
            wh.furn.push({ x: -400, y: 190, w: 180, h: 70, type: 'sofa' });
            wh.furn.push({ x: 380, y: 190, w: 150, h: 96, type: 'bed' });
        }
        if (kind === 'jail') {
            wh.furn.push({ x: -300, y: 130, w: 300, h: 220, type: 'cell' });
            wh.furn.push({ x: 0, y: 130, w: 300, h: 220, type: 'cell' });
        }
        if (kind === 'hospital') {
            wh.furn.push({ x: -360, y: -300, w: 120, h: 200, type: 'bed' });
            wh.furn.push({ x: -180, y: -300, w: 120, h: 200, type: 'bed' });
            wh.furn.push({ x: 0, y: -300, w: 120, h: 200, type: 'bed' });
            wh.furn.push({ x: 180, y: -300, w: 120, h: 200, type: 'bed' });
            wh.furn.push({ x: 360, y: -300, w: 120, h: 200, type: 'bed' });
            wh.furn.push({ x: 0, y: -280, w: 340, h: 54, type: 'counter' });
        }
        if (kind === 'onsen') {
            wh.furn.push({ x: 0, y: -180, w: 460, h: 220, type: 'pool' });
            wh.furn.push({ x: -430, y: 210, w: 150, h: 80, type: 'sofa' });
            wh.furn.push({ x: 430, y: 210, w: 150, h: 80, type: 'sofa' });
        }
        // NPCs & dialogue
        var names = ['Della', 'Moss', 'Tino', 'Rae', 'Vic', 'Nia'];
        var pools = {
            casino: ['House always wins. Unless you are the house.', 'The wheel is hot tonight.', 'Dealer work? Talk to Della at the desk.', 'I lost the rent in ten minutes flat.', 'Nice suit. New in town?'],
            restaurant: ['The griddle is always on.', 'Order the noodles. Trust me.', 'Chef work? The kitchen always needs hands.', 'This used to be a bank, you know.'],
            apartment: ['Two bedrooms, hot water, no questions.', 'The landlord is by the front desk.', 'The lift has been broken since spring.', 'Rent is cheap if you pay in yen.'],
            house: ['Quiet street. Good schools. Cheap roof.', 'The owner is out front. Ask about the price.', 'We keep to ourselves out here.'],
            shop: ['Everything has a price. Even the staff.', 'The realty desk is in the back.', 'Buy something or move along.', 'We take yen and we take chances.'],
            jail: ['Keep walking, inmate.', 'Twenty seconds and you are out.', 'The guard post pays if you want the work.', 'Cell block is that way. Do not run.'],
            hospital: ['We take all cases. Yen or insurance.', 'The ER is busy tonight.', 'Nurse shift? Talk to the charge nurse at the desk.', 'You look like you have been through it.', 'Stabilized. Discharging in an hour.'],
            onsen: ['Milky water, 42 degrees. Best in Kichijoji.', 'The bath heals what the city breaks.', 'Towel is at the desk. Attendant shift pays if you ask.', 'No running on the wet stones.'],
            tailor: ['New look, same you.', 'The right outfit clears a lot of trouble.', 'Pick a colour. The police will not know you.', 'Suits, jackets, boots. Try something bold.'],
            barber: ['Sit down. Let us fix that hair.', 'A new cut and the cops walk right past you.', 'Spikes, buns, mohawks. Pick your style.', 'No questions, just a sharp cut.'],
            warehouse: ['This is our shop. Nobody walks in here but us.']
        };
        var lines = pools[kind] || pools.warehouse;
        var slots = [[-320, -300], [0, -330], [320, -300], [-300, 250], [300, 250], [0, 330]];
        var managerRole = kind === 'casino' ? 'dealer' : (kind === 'restaurant' ? 'chef' : (kind === 'jail' ? 'guard' : (kind === 'shop' ? 'realtor' : (kind === 'hospital' ? 'nurse' : (kind === 'onsen' ? 'attendant' : 'landlord')))));
        wh.managerRole = managerRole;
        for (var i = 0; i < 5; i++) {
            wh.npcs[i].name = names[i];
            wh.npcs[i].line = lines[i % lines.length];
            wh.npcs[i].x = slots[i][0];
            wh.npcs[i].y = slots[i][1];
            wh.npcs[i].homeX = slots[i][0];
            wh.npcs[i].homeY = slots[i][1];
            wh.npcs[i].kind = i === 0 ? 'manager' : 'talk';
            wh.npcs[i].role = managerRole;
            wh.npcs[i].lines = [lines[i % lines.length], lines[(i + 1) % lines.length], lines[(i + 2) % lines.length]];
        }
        // stations
        if (kind === 'casino') {
            wh.stations.push({ x: 0, y: 80, type: 'gamble', label: 'GAMBLE \u00a5' + y(100) });
            wh.stations.push({ x: -380, y: 230, type: 'job', label: 'DEALER DESK' });
        } else if (kind === 'restaurant') {
            wh.stations.push({ x: 0, y: -190, type: 'eat', label: 'EAT \u00a5' + y(40) });
            wh.stations.push({ x: -360, y: 210, type: 'job', label: 'KITCHEN' });
        } else if (kind === 'shop') {
            wh.stations.push({ x: 0, y: -230, type: 'battery', label: 'BATTERY PACK \u00a550000' });
            wh.stations.push({ x: 340, y: 220, type: 'job', label: 'REALTY DESK' });
        } else if (kind === 'jail') {
            wh.stations.push({ x: 0, y: 340, type: 'job', label: 'GUARD POST' });
        } else if (kind === 'hospital') {
            wh.stations.push({ x: 0, y: -180, type: 'heal', label: 'EMERGENCY ROOM  \u00a5' + y(100) });
            wh.stations.push({ x: 0, y: -80, type: 'heal_full', label: 'FULL RECOVERY  \u00a5' + y(500) });
            wh.stations.push({ x: -360, y: 220, type: 'job', label: 'NURSE DESK' });
        } else if (kind === 'onsen') {
            wh.stations.push({ x: 0, y: 40, type: 'onsen', label: 'SOAK \u00b7 \u00a5' + y(200) + ' \u00b7 FULL HEAL' });
            wh.stations.push({ x: -360, y: 250, type: 'job', label: 'ONSEN DESK' });
        } else if (kind === 'tailor') {
            wh.stations.push({ x: 0, y: -40, type: 'outfit', label: 'CHANGE OUTFIT \u00b7 CLEAR STARS' });
        } else if (kind === 'barber') {
            wh.stations.push({ x: 0, y: -40, type: 'hair', label: 'CHANGE HAIR \u00b7 CLEAR STARS' });
        } else if (kind === 'phonecase') {
            wh.stations.push({ x: 0, y: -40, type: 'phonecase', label: 'PHONE CASE \u00b7 \u00a55000' });
        }
        wh.homePrice = kind === 'house' ? y(6500) : y(3200);
        return wh;
    }

    /* ------------------------- scene fade transition ------------------------- */
    // Fade the screen to black, switch scenes at full black, then fade back in.

    function fadeTransition(thenFn) {
        if (S.fade) { if (thenFn) thenFn(); return; }   // already mid-fade: switch immediately
        S.fade = { t: 0, dur: 0.38, dir: 1, then: thenFn || null };
    }

    function updateFade(dt) {
        var f = S.fade;
        if (!f) return;
        f.t += dt;
        if (f.t >= f.dur) {
            if (f.dir === 1) {
                var fn = f.then;
                S.fade = { t: 0, dur: 0.45, dir: -1, then: null };
                if (fn) fn();
            } else {
                S.fade = null;
            }
        }
    }

    function cityFixBlack() {
        S.fade = null;
        S.over = false;
        S.started = true;
        S.scene = 'city';
        if (S.player) { S.cam.x = S.player.x; S.cam.y = S.player.y; }
        toast('Screen fixed', '#7dffb0');
    }

    function buildingEntryPoint(b, p) {
        var dl = Math.abs(p.x - b.x), dr = Math.abs(p.x - (b.x + b.w));
        var dtp = Math.abs(p.y - b.y), db = Math.abs(p.y - (b.y + b.h));
        var m = Math.min(dl, dr, dtp, db);
        if (m === dl) return { x: b.x - 5, y: clamp(p.y, b.y + 24, b.y + b.h - 24), facing: 0 };
        if (m === dr) return { x: b.x + b.w + 5, y: clamp(p.y, b.y + 24, b.y + b.h - 24), facing: Math.PI };
        if (m === dtp) return { x: clamp(p.x, b.x + 24, b.x + b.w - 24), y: b.y - 5, facing: Math.PI / 2 };
        return { x: clamp(p.x, b.x + 24, b.x + b.w - 24), y: b.y + b.h + 5, facing: -Math.PI / 2 };
    }

    function startBuildingEnterAnim(doorX, doorY, facing, thenFn) {
        var p = S.player;
        if (!p || p.car || S.anim || S.fade) return false;
        var dist = len(doorX - p.x, doorY - p.y);
        p.enterHidden = false;
        S.anim = {
            type: 'enterBuilding', t: 0, dur: clamp(0.38 + dist / 320, 0.45, 0.8), phase: 1, u: 0,
            fromX: p.x, fromY: p.y, doorX: doorX, doorY: doorY, facing: facing || 0, then: thenFn || null
        };
        return true;
    }

    function drawBuildingEntryDoor(a) {
        var u = a.u || 0;
        var open = u < 0.45 ? clamp(u / 0.45, 0, 1) : 1;
        if (u > 0.85) open = clamp(1 - (u - 0.85) / 0.15, 0, 1);
        ctx.save();
        ctx.translate(a.doorX, a.doorY);
        drawGlow(0, 0, 54 + open * 14, '#ffd98a', 0.16 + open * 0.28);
        ctx.rotate(a.facing || 0);
        var g = ctx.createLinearGradient(-4, 0, -70, 0);
        g.addColorStop(0, 'rgba(255,214,138,' + (0.34 * open).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(255,214,138,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-2, -11); ctx.lineTo(-70, -30); ctx.lineTo(-70, 30); ctx.lineTo(-2, 11);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(4,6,10,.88)';
        roundPath(ctx, -5, -12, 10, 24, 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,220,150,' + (0.5 + open * 0.42).toFixed(2) + ')';
        roundPath(ctx, -3, -9, 6, 18, 1.4);
        ctx.fill();
        ctx.save();
        ctx.translate(0, -12);
        ctx.rotate(open * 1.2);
        ctx.fillStyle = '#2b3440';
        roundPath(ctx, -1.8, 0, 3.6, 24, 1.3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,224,160,.45)';
        ctx.fillRect(-0.8, 3, 1.6, 7);
        ctx.restore();
        ctx.restore();
    }

    function enterPlace(b) {
        var p = S.player;
        if (!p || p.car || S.scene === 'wh' || !b) return;
        if (S.heist && S.heist.stage === 'escape') {
            toast('No time to hide \u00b7 get to ' + S.heist.dropName, '#ffd166');
            return;
        }
        playSfx('door', 0.6, 0.92, 1.2);
        // Play Don Don Donki store music instantly
        if (b.kind === 'shop') {
            setAudioLoop('dontdontdonki', 'dontdontdonki', 0.7, 1, 0);
            S.donDonMusicPlaying = true;
        }
        var _saveX = p.x, _saveY = p.y;
        var _door = buildingEntryPoint(b, p);
        if (!startBuildingEnterAnim(_door.x, _door.y, _door.facing, function () {
            S.anim = null;
            p.enterHidden = false;
            S.whSave = { x: _saveX, y: _saveY };
            S.scene = 'wh';
            S.wh = buildPlaceInterior(b);
            p.x = 0;
            p.y = S.wh.h / 2 - 120;
            p.angle = -Math.PI / 2;
            p.aim = -Math.PI / 2;
            p.footAnim = 0;
            S.cam.x = p.x;
            S.cam.y = p.y;
            S.talk = null;
            toast(S.wh.name + ' \u00b7 walk up to somebody and press E', '#7dffb0');
        })) return;
    }

    function nearestStation() {
        var wh = S.wh, p = S.player;
        if (!wh || !p) return null;
        var best = null, bd = 92;
        var list = wh.stations || [];
        for (var i = 0; i < list.length; i++) {
            var st = list[i];
            var d = len(st.x - p.x, st.y - p.y);
            if (d < bd) { bd = d; best = st; }
        }
        return best;
    }

    function heistOffer() {
        var target = HEIST_TARGETS[Math.floor(Math.random() * HEIST_TARGETS.length) % HEIST_TARGETS.length];
        var drop = HEIST_DROPS[Math.floor(Math.random() * HEIST_DROPS.length) % HEIST_DROPS.length];
        return {
            stage: 'scout', name: target.name, target: target,
            x: target.x, y: target.y,
            payout: target.payout, drill: target.drill, drillT: 0, timer: 0,
            dropName: drop.name, dropX: drop.x, dropY: drop.y
        };
    }

    function heistEscapeTime() {
        var h = S.heist;
        if (!h) return HEIST_ESCAPE_BASE;
        var d = len(h.dropX - h.x, h.dropY - h.y);
        return Math.round(HEIST_ESCAPE_BASE + d / HEIST_ESCAPE_PER_UNIT);
    }

    function heistTargetPoint() {
        var h = S.heist;
        if (!h) return null;
        if (h.stage === 'escape') return { x: h.dropX, y: h.dropY, name: h.dropName, kind: 'drop' };
        return { x: h.x, y: h.y, name: h.name, kind: 'bank' };
    }

    function buildBankInterior(b, target) {
        target = target || HEIST_TARGETS[0];
        var wh = buildWarehouseInterior(b, 611);
        wh.kind = 'bank';
        wh.name = target.interior;
        wh.subtitle = target.label + ' \u00b7 ALARM \u00b7 GETAWAY';
        wh.crates = [];
        wh.furn = [
            { x: 0, y: -330, w: 460, h: 54, type: 'counter' },
            { x: -430, y: -70, w: 84, h: 84, type: 'table' },
            { x: 430, y: -70, w: 84, h: 84, type: 'table' },
            { x: -430, y: 210, w: 130, h: 62, type: 'sofa' },
            { x: 430, y: 210, w: 130, h: 62, type: 'sofa' }
        ];
        var slots = [[-300, -10], [300, -10], [-170, 250], [170, 250], [0, 320]];
        var names = ['Teller Ana', 'Guard Pike', 'Clerk Moss', 'Customer Rae', 'Manager Voss'];
        var lines = [
            'The vault is on a timer. Always is.',
            'One wrong move and the alarm goes.',
            'Mizuho keeps the real money in the basement.',
            'I am only here to deposit a cheque.',
            'You did not hear this from me: the drill is loud.'
        ];
        for (var i = 0; i < wh.npcs.length; i++) {
            var n = wh.npcs[i], s = slots[i % slots.length];
            n.name = names[i % names.length];
            n.line = lines[i % lines.length];
            n.lines = [n.line];
            n.x = s[0]; n.y = s[1];
            n.homeX = s[0]; n.homeY = s[1];
            n.kind = 'talk';
            n.role = 'teller';
        }
        wh.vault = { x: 0, y: -150 };
        wh.stations = [{ x: 0, y: -150, type: 'vault', label: target.label }];
        // ATMs along the back wall
        wh.stations.push({ x: -320, y: 260, type: 'atm', label: 'ATM \u00b7 USE' });
        wh.stations.push({ x: 320, y: 260, type: 'atm', label: 'ATM \u00b7 USE' });
        wh.furn.push({ x: -320, y: 260, w: 60, h: 40, type: 'atm' });
        wh.furn.push({ x: 320, y: 260, w: 60, h: 40, type: 'atm' });
        return wh;
    }

    function startHeist() {
        var p = S.player, h = S.heist;
        if (!p || !h || h.stage !== 'scout' || p.car) return;
        var t = h.target || HEIST_TARGETS[0];
        var b = {
            x: h.x - CELL / 2, y: h.y - CELL / 2,
            w: CELL, h: CELL, kind: 'bank', seed: 91, bay: null
        };
        S.whSave = { x: p.x, y: p.y };
        S.scene = 'wh';
        S.wh = buildBankInterior(b, t);
        p.x = 0;
        p.y = S.wh.h / 2 - 130;
        p.angle = -Math.PI / 2;
        p.aim = -Math.PI / 2;
        p.footAnim = 0;
        S.cam.x = p.x;
        S.cam.y = p.y;
        S.talk = null;
        h.stage = 'vault';
        h.drillT = 0;
        playSfx('door', 0.6, 0.92, 1.2);
        toast('Inside ' + t.name + ' \u00b7 ' + t.label.toLowerCase() + ', then run', '#ffd166');
    }

    function heistVaultInteract() {
        var h = S.heist;
        if (!h) return;
        if (h.stage === 'vault') {
            h.stage = 'drill';
            h.drillT = 0;
            S.wh.stations[0].label = 'DRILLING 0%';
            h.drillTime = h.drill || HEIST_DRILL_TIME;
            playSfx('door', 0.4, 0.55, 1.3);
            toast('Drill running \u00b7 stay by the vault', '#ffd166');
            return;
        }
        if (h.stage === 'drill') {
            toast('Drilling \u00b7 ' + Math.floor(100 * h.drillT / (h.drill || HEIST_DRILL_TIME)) + '% \u00b7 stay close', '#ffd166');
            return;
        }
        if (h.stage === 'grab') {
            h.stage = 'escape';
            h.timer = heistEscapeTime();
            S.wanted = Math.max(S.wanted, 3.2);
            S.wantedReason = (h.target && h.target.wanted) ? h.target.wanted : 'the heist';
            S.wh.stations[0].label = 'LOOT SECURED';
            playSfx('door', 0.6, 1.15, 1.1);
            toast('Loot secured \u00b7 get out and reach ' + h.dropName, '#7dffb0');
            return;
        }
        if (h.stage === 'escape') toast('Get out and reach ' + h.dropName, '#ffd166');
    }

    function heistInteract() {
        var h = S.heist, p = S.player;
        if (!h || !p || p.car || S.scene !== 'city') return false;
        if (h.stage === 'scout' && len(p.x - h.x, p.y - h.y) < 130) {
            startHeist();
            return true;
        }
        if (h.stage === 'escape' && len(p.x - h.dropX, p.y - h.dropY) < 150) {
            finishHeist();
            return true;
        }
        return false;
    }

    function failHeist(message) {
        if (!S.heist) return;
        S.heist = null;
        S.heistCool = 60;
        toast(message || 'The job fell apart.', '#ff6f91');
    }

    function finishHeist() {
        var h = S.heist;
        if (!h || h.stage !== 'escape') return;
        var payout = h.payout + y(Math.min(1500, Math.max(0, Math.ceil(h.timer))) * 12);
        S.player.cash += payout;
        S.totalEarned += payout;
        S.missionsDone = (S.missionsDone || 0) + 1;
        try { if (window.trackSeasonChallenge) window.trackSeasonChallenge('vespera_heist', 1); } catch (e) {}
        S.heist = null;
        S.heistCool = 150;
        S.wanted = 0;
        S.wantedCool = 0;
        S.wantedReason = '';
        clearPolice();
        S.saveT = 0.1;
        playSfx('door', 0.6, 1.15, 1.2);
        toast('Loot delivered \u00b7 +\u00a5' + payout.toLocaleString(), '#7dffb0');
    }

    function updateHeist(dt) {
        var h = S.heist;
        if (!h) {
            if (S.heistCool <= 0) S.heist = heistOffer();
            return;
        }
        if (h.stage === 'escape' && S.scene === 'city') {
            h.timer -= dt;
            if (h.timer <= 0) failHeist('The drop went cold. The money is gone.');
        }
    }

    function startShift(role) {
        var info = ROLE_INFO[role];
        if (!info) { toast('No work here right now', '#9fb3c8'); return; }
        S.shift = { role: role, pay: info.pay, verb: info.verb, left: 45, cd: 0, earned: 0, acts: 0 };
        toast('Shift started as ' + role.toUpperCase() + ' \u00b7 E at the station to work', '#7dffb0');
    }

    function workShift() {
        var s = S.shift;
        if (!s) return;
        if (s.cd > 0) return;
        s.cd = 0.65;
        s.left = Math.max(0, s.left);
        S.player.cash += s.pay;
        S.totalEarned += s.pay;
        s.earned += s.pay;
        s.acts += 1;
        S.saveT = 0.1;
        toast('+\u00a5' + s.pay + ' \u00b7 ' + s.verb + ' (' + s.acts + ' done)', '#7dffb0');
        playSfx('door', 0.22, 1.6, 0.18);
    }

    function runStation(st) {
        var p = S.player, wh = S.wh;
        var clerk = wh.npcs && wh.npcs[0] ? wh.npcs[0].name : 'Staff';
        if (st.type === 'vault') { heistVaultInteract(); return; }
        if (st.type === 'atm') { cityAtmOpen(); return; }
        if (st.type === 'job') {
            if (!S.shift) startShift(wh.managerRole === 'landlord' ? 'realtor' : wh.managerRole);
            else workShift();
            return;
        }
        if (st.type === 'gamble') {
            if (p.cash < y(100)) { toast('Need \u00a5' + y(100) + ' to sit at the table', '#ff9aa8'); return; }
            p.cash -= y(100);
            if (Math.random() < 0.45) { p.cash += y(220); toast('WINNER \u00b7 +\u00a5' + y(220), '#7dffb0'); speak(clerk, 'Beginner\u2019s luck. The house remembers.'); }
            else { toast('House wins \u00b7 -\u00a5' + y(100), '#ff6f91'); speak(clerk, 'House wins. Want to go again?'); }
            S.saveT = 0.1;
            return;
        }
        if (st.type === 'eat') {
            if (p.cash < y(40)) { toast('Need \u00a5' + y(40) + ' for a meal', '#ff9aa8'); return; }
            p.cash -= y(40);
            p.hp = 100;
            speak(clerk, 'One hot plate, on the house grill. You look like you needed it.');
            S.saveT = 0.1;
            toast('Hot meal \u00b7 health restored', '#7dffb0');
            return;
        }
        if (st.type === 'buy') {
            var item = SHOP_ITEMS[Math.floor(hash(wh.b.seed || 1, 333) * SHOP_ITEMS.length) % SHOP_ITEMS.length];
            if (p.cash < item.cost) { toast('Need \u00a5' + item.cost + ' for ' + item.name, '#ff9aa8'); return; }
            p.cash -= item.cost;
            if (item.effect === 'heal') p.hp = 100;
            else if (item.effect === 'ammo') p.ammo = Math.min(36, p.ammo + 24);
            else if (item.effect === 'armour') p.hp = 100;
            else if (item.effect === 'battery') { cityBattery = 100; saveBattery(); cityPhoneUpdateBatteryState(); toast('Battery charged to 100% \u00b7 -\u00a5' + item.cost, '#7dffb0'); }
            else if (item.effect === 'lotto') {
                var prize = Math.random() < 0.12 ? y(300) : 0;
                p.cash += prize;
                if (prize) toast('Lottery pays \u00b7 +\u00a5' + prize, '#7dffb0');
            }
            S.saveT = 0.1;
            speak(clerk, 'Pleasure doing business. ' + item.name + ', no refunds.');
            toast('Bought ' + item.name + ' \u00b7 -\u00a5' + item.cost, '#7dffb0');
        }
                if (st.type === 'drink') {
            if (p.cash < 15000) { toast('Need \u00a515000 for an energy drink', '#ff9aa8'); return; }
            p.cash -= 15000;
            S.drinkBoostT = 120;
            S.saveT = 0.1;
            speak(clerk, 'One energy drink. You will feel it.');
            toast('Energy drink \u00b7 2x speed \u00b7 2:00', '#7dffb0');
            return;
        }
        if (st.type === 'battery') {
            if (p.cash < 50000) { toast('Need \u00a550000 for a battery pack', '#ff9aa8'); return; }
            p.cash -= 50000;
            cityBattery = 100; saveBattery(); cityPhoneUpdateBatteryState(); cityBatteryLast = cityBattery;
            S.saveT = 0.1;
            speak(clerk, 'Full charge. Plug in and go.');
            toast('Battery pack \u00b7 100% charge \u00b7 -\u00a550000', '#7dffb0');
            return;
        }
        if (st.type === 'heal') {
            if (p.cash < y(100)) { toast('Need \u00a5' + y(100) + ' for emergency treatment', '#ff9aa8'); return; }
            p.cash -= y(100);
            p.hp = Math.min(100, p.hp + 50);
            speak(clerk, 'Stabilized. Take it easy for a few days.');
            S.saveT = 0.1;
            toast('Treated \u00b7 +50 HP', '#7dffb0');
            return;
        }
        if (st.type === 'heal_full') {
            if (p.cash < y(500)) { toast('Need \u00a5' + y(500).toLocaleString() + ' for full recovery', '#ff9aa8'); return; }
            p.cash -= y(500);
            p.hp = 100;
            speak(clerk, 'Good as new. Try not to come back in a body bag.');
            S.saveT = 0.1;
            toast('Full recovery \u00b7 HP 100%', '#7dffb0');
            return;
        }
        if (st.type === 'onsen') {
            if (p.cash < y(200)) { toast('Need \u00a5' + y(200).toLocaleString() + ' for the bath', '#ff9aa8'); return; }
            p.cash -= y(200);
            p.hp = 100;
            speak(clerk, 'Milky water, 42 degrees. Come back anytime.');
            S.saveT = 0.1;
            toast('Soaked in the onsen \u00b7 HP 100%', '#7dffb0');
            playSfx('door', 0.3, 0.75, 0.6);
            return;
        }
        if (st.type === 'outfit') {
            var nextO = ((Number(p.outfit) || 0) + 1) % OUTFITS.length;
            p.outfit = nextO;
            saveOutfit();
            var hadHeat = S.wanted > 0 || S.footCops.length > 0 || S.helis.length > 0;
            S.wanted = 0;
            S.wantedCool = 0;
            S.wantedFlash = 0;
            S.wantedReason = '';
            clearPolice();
            S.saveT = 0.1;
            playSfx('door', 0.4, 1.4, 0.8);
            speak(clerk, 'New look, new record. Nobody saw a thing.');
            toast('Outfit: ' + OUTFITS[nextO].name + (hadHeat ? ' \u00b7 stars cleared' : ''), '#7dffb0');
            return;
        }
        if (st.type === 'hair') {
            var nextH = ((Number(p.hair) || 0) + 1) % HAIRS.length;
            p.hair = nextH;
            saveHair();
            var hadHeatH = S.wanted > 0 || S.footCops.length > 0 || S.helis.length > 0;
            S.wanted = 0;
            S.wantedCool = 0;
            S.wantedFlash = 0;
            S.wantedReason = '';
            clearPolice();
            S.saveT = 0.1;
            playSfx('door', 0.4, 1.4, 0.8);
            speak(clerk, 'Fresh cut. Nobody will recognise you.');
            toast('Hair: ' + HAIRS[nextH].name + (hadHeatH ? ' \u00b7 stars cleared' : ''), '#7dffb0');
            return;
        }
        if (st.type === 'phonecase') {
            if (p.cash < 5000) { toast('Need \u00a55000', '#ff9aa8'); return; }
            p.cash -= 5000;
            cityOpenPhoneCase();
            playSfx('door', 0.4, 1.4, 0.8);
            return;
        }
        if (st.type === 'bar') {
            if (p.cash < 15000) { toast('Need \u00a515000', '#ff9aa8'); return; }
            if (S.drunk) { S.wanted = Math.min(6, S.wanted + 1); toast('Drunk in public \u00b7 +1 star', '#ff9aa8'); }
            p.cash -= 15000;
            S.drunkT = 180;
            S.drunk = false;
            S.saveT = 0.1;
            playSfx('door', 0.4, 1.4, 0.8);
            toast('Beer \u00b7 DRINK 3:00', '#7dffb0');
            return;
        }
    }

    function nearAtm() {
        if (S.scene !== 'wh' || !S.wh) return false;
        var st = nearestStation();
        return !!(st && st.type === 'atm');
    }

    function cityAtmOpen() {
        var panel = document.getElementById('chAtm');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'chAtm';
            panel.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9999;background:#0b1220;color:#e9eef2;border:1px solid #2a3a55;border-radius:12px;padding:18px;min-width:300px;box-shadow:0 10px 40px rgba(0,0,0,.6);font-family:inherit;';
            panel.innerHTML =
                '<div style="font-weight:700;margin-bottom:8px;">ATM</div>' +
                '<div style="margin-bottom:10px;">Cash: <b id="chAtmCash">\u00a50</b></div>' +
                '<div style="margin-bottom:10px;"><button type="button" id="chAtmClose" style="padding:8px 12px;">Close</button></div>' +
                '<div style="border-top:1px solid #2a3a55;padding-top:10px;margin-top:6px;">' +
                '<div style="font-weight:600;margin-bottom:6px;">Transfer to player (15% fee)</div>' +
                '<select id="chAtmTo" style="width:100%;padding:6px;margin-bottom:6px;"></select>' +
                '<input id="chAtmAmt" type="number" placeholder="Amount" style="width:100%;padding:6px;margin-bottom:6px;" min="1"/>' +
                '<button type="button" id="chAtmSend" style="padding:8px 12px;">Send</button>' +
                '<div id="chAtmFee" style="margin-top:6px;font-size:12px;opacity:.8;"></div>' +
                '</div>';
            document.body.appendChild(panel);
        }
        cityAtmRefresh();
        panel.style.display = 'block';
        var closeBtn = document.getElementById('chAtmClose');
        if (closeBtn) closeBtn.onclick = function () { cityAtmClose(); };
        var sendBtn = document.getElementById('chAtmSend');
        if (sendBtn) sendBtn.onclick = function () { cityAtmTransfer(); };
        var amtInput = document.getElementById('chAtmAmt');
        if (amtInput) amtInput.oninput = function () { cityAtmUpdateFee(); };
    }

    function cityAtmClose() {
        var panel = document.getElementById('chAtm');
        if (panel) panel.style.display = 'none';
    }

    function cityAtmRefresh() {
        var p = S.player;
        var cashEl = document.getElementById('chAtmCash');
        if (cashEl && p) cashEl.textContent = '\u00a5' + (p.cash || 0).toLocaleString();
        // populate recipients
        var sel = document.getElementById('chAtmTo');
        if (sel) {
            var prev = sel.value;
            sel.innerHTML = '';
            var players = (cityMp && cityMp.players) ? cityMp.players : [];
            var me = cityMp ? cityMp.id : null;
            var opts = 0;
            for (var i = 0; i < players.length; i++) {
                var pl = players[i];
                if (!pl || String(pl.id) === String(me)) continue;
                var o = document.createElement('option');
                o.value = pl.id;
                o.textContent = pl.name || pl.id;
                sel.appendChild(o);
                opts++;
            }
            if (opts === 0) {
                var o2 = document.createElement('option');
                o2.value = '';
                o2.textContent = 'No other players online';
                sel.appendChild(o2);
            }
            if (prev) sel.value = prev;
        }
        cityAtmUpdateFee();
    }

    function cityAtmUpdateFee() {
        var amtEl = document.getElementById('chAtmAmt');
        var feeEl = document.getElementById('chAtmFee');
        if (!amtEl || !feeEl) return;
        var amt = parseFloat(amtEl.value) || 0;
        var fee = Math.round(amt * 0.15);
        var recv = amt - fee;
        feeEl.textContent = 'Fee 15%: \u00a5' + fee.toLocaleString() + ' · recipient gets \u00a5' + recv.toLocaleString();
    }

    function cityAtmTransfer() {
        var p = S.player;
        if (!p) return;
        var sel = document.getElementById('chAtmTo');
        var amtEl = document.getElementById('chAtmAmt');
        var toId = sel ? sel.value : '';
        var amt = Math.floor(parseFloat(amtEl ? amtEl.value : '0') || 0);
        if (!toId) { toast('No recipient selected', '#ff9aa8'); return; }
        if (amt <= 0) { toast('Enter an amount', '#ff9aa8'); return; }
        if (p.cash < amt) { toast('Not enough cash', '#ff9aa8'); return; }
        var fee = Math.round(amt * 0.15);
        var recv = amt - fee;
        p.cash -= amt;
        S.saveT = 0.1;
        // broadcast to recipient
        if (cityMp && cityMp.active && cityMp.channel && cityMp.channel.send) {
            try {
                cityMp.channel.send({ type: 'broadcast', event: 'city-atm-gift', payload: { from: cityMp.id, fromName: cityMp.name, to: toId, amount: recv } });
            } catch (e) {}
        }
        toast('Sent \u00a5' + recv.toLocaleString() + ' to recipient (fee \u00a5' + fee.toLocaleString() + ')', '#7dffb0');
        cityAtmRefresh();
    }

    function buyHome(wh, b) {
        var p = S.player;
        if (S.home) { toast('You already own ' + S.home.name, '#ffd166'); return; }
        var price = wh.homePrice;
        if (p.cash < price) { toast('Need \u00a5' + price.toLocaleString() + ' for this place', '#ff9aa8'); return; }
        p.cash -= price;
        S.home = { name: wh.name, x: b ? (b.x + b.w / 2) : wh.b.x + wh.b.w / 2, y: b ? (b.y + b.h / 2) : wh.b.y + wh.b.h / 2, price: price };
        S.totalEarned += 0;
        writeSave();
        toast('Bought ' + wh.name + ' \u00b7 pinned on the map', '#7dffb0');
    }

    function enterWarehouse(b) {
        var p = S.player;
        if (!p || p.car || S.scene === 'wh') return;
        if (S.heist && S.heist.stage === 'escape') {
            toast('No time to hide \u00b7 get to ' + S.heist.dropName, '#ffd166');
            return;
        }
        playSfx('door', 0.6, 0.92, 1.2);
        // Play Don Don Donki store music instantly
        if (b.kind === 'shop') {
            setAudioLoop('dontdontdonki', 'dontdontdonki', 0.7, 1, 0);
            S.donDonMusicPlaying = true;
        }
        var _saveX = p.x, _saveY = p.y;
        var bay = b.bay;
        var doorX = bay ? bay.x + bay.w / 2 : b.x + b.w / 2;
        var doorY = bay ? bay.y + bay.h / 2 : b.y + b.h + 5;
        var facing = bay ? Math.atan2(b.y + b.h / 2 - doorY, b.x + b.w / 2 - doorX) : -Math.PI / 2;
        if (!startBuildingEnterAnim(doorX, doorY, facing, function () {
            S.anim = null;
            p.enterHidden = false;
            S.whSave = { x: _saveX, y: _saveY };
            S.scene = 'wh';
            S.wh = buildWarehouseInterior(b, S.buildings.indexOf(b));
            p.x = 0;
            p.y = S.wh.h / 2 - 120;
            p.angle = -Math.PI / 2;
            p.aim = -Math.PI / 2;
            p.footAnim = 0;
            S.cam.x = p.x;
            S.cam.y = p.y;
            S.hidden = false;
            S.talk = null;
            toast(S.wh.name + ' · walk up to somebody and press E', '#7dffb0');
        })) return;
    }

    function exitWarehouse() {
        if (S.scene !== 'wh') return;
        var p = S.player;
        var heistMsg = null, heistColor = '#9feaff';
        if (S.wh && S.wh.kind === 'bank' && S.heist) {
            if (S.heist.stage === 'escape') {
                heistMsg = 'Get to ' + S.heist.dropName;
                heistColor = '#ffd166';
            } else {
                S.heist = null;
                S.heistCool = 30;
                heistMsg = 'You backed out \u00b7 the job is off';
                heistColor = '#ff9aa8';
            }
        }
        if (S.shift) { writeSave(); toast('Shift ended · ¥' + S.shift.earned + ' earned', '#ffd166'); S.shift = null; }
        for (var bi = S.bullets.length - 1; bi >= 0; bi--) { if (S.bullets[bi] && S.bullets[bi].inRange) S.bullets.splice(bi, 1); }
        var save = S.whSave;
        playSfx('door', 0.55, 0.88, 1.1);
        // Stop Don Don Donki store music when exiting shop
        if (S.wh && S.wh.kind === 'shop') {
            setAudioLoop('dontdontdonki', 'dontdontdonki', 0, 1, 0);
            S.donDonMusicPlaying = false;
        }
        fadeTransition(function () {
            S.scene = 'city';
            S.wh = null;
            S.talk = null;
            if (save) { p.x = save.x; p.y = save.y; }
            S.cam.x = p.x;
            S.cam.y = p.y;
            S.hidden = false;
        });
        toast(heistMsg || 'Back on the street', heistColor);
    }

    function whPush(px, py, r) {
        var wh = S.wh;
        px = clamp(px, -wh.w / 2 + 46, wh.w / 2 - 46);
        py = clamp(py, -wh.h / 2 + 46, wh.h / 2 - 46);
        for (var i = 0; i < wh.crates.length; i++) {
            var c = wh.crates[i];
            var hx = c.w / 2 + r, hy = c.h / 2 + r;
            var dx = px - c.x, dy = py - c.y;
            if (Math.abs(dx) < hx && Math.abs(dy) < hy) {
                if (hx - Math.abs(dx) < hy - Math.abs(dy)) px = c.x + (dx < 0 ? -hx : hx);
                else py = c.y + (dy < 0 ? -hy : hy);
            }
        }
        if (wh.kind === 'shooting' && wh.barrier) {
            var _br = wh.barrier;
            var _bhx = _br.w / 2 + r, _bhy = _br.h / 2 + r;
            var _bdx = px - _br.x, _bdy = py - _br.y;
            if (Math.abs(_bdx) < _bhx && Math.abs(_bdy) < _bhy) py = _br.y + (_bdy < 0 ? -_bhy : _bhy);
        }
        if (wh.kind === 'jail' && wh.cells) {
            for (var _ji = 0; _ji < wh.cells.length; _ji++) {
                var _cl = wh.cells[_ji];
                var _chx = _cl.w / 2 + r, _chy = _cl.h / 2 + r;
                var _cdx = px - _cl.x, _cdy = py - _cl.y;
                if (Math.abs(_cdx) < _chx && Math.abs(_cdy) < _chy) {
                    if (_chx - Math.abs(_cdx) < _chy - Math.abs(_cdy)) px = _cl.x + (_cdx < 0 ? -_chx : _chx);
                    else py = _cl.y + (_cdy < 0 ? -_chy : _chy);
                }
            }
        }
        return { x: px, y: py };
    }

    function updatePlayerIndoor(dt) {
        var p = S.player;
        var dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
        var dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
        p.sprint = !!keys.shift;
        var speed = (p.sprint ? 176 : 128) * (S.drinkBoostT > 0 ? 2 : 1);
        if (dx || dy) {
            var m = len(dx, dy);
            dx /= m; dy /= m;
            p.x += dx * speed * dt;
            p.y += dy * speed * dt;
            p.angle = Math.atan2(dy, dx);
            p.footAnim += dt * (p.sprint ? 14 : 9);
        } else {
            p.footAnim += dt * 2;
        }
        var fixed = whPush(p.x, p.y, 12);
        p.x = fixed.x;
        p.y = fixed.y;
        p.aim = p.angle;
    }

    function updateWhScene(dt) {
        var wh = S.wh;
        if (!wh) return;
        var p = S.player;
        if (S.shift) {
            var sh = S.shift;
            if (sh.cd > 0) sh.cd -= dt;
            if (wh.kind !== 'warehouse') {
                sh.left -= dt;
                if (sh.left <= 0) {
                    toast('Shift over \u00b7 earned \u00a5' + sh.earned, '#ffd166');
                    S.shift = null;
                    writeSave();
                }
            }
        }
        if (S.talk) {
            S.talk.t -= dt;
            if (S.talk.t <= 0) S.talk = null;
        }
        if (S.heist && wh.kind === 'bank' && wh.vault) {
            var h = S.heist, v = wh.vault;
            if (h.stage === 'drill') {
                var dtl = h.drill || HEIST_DRILL_TIME;
                if (len(p.x - v.x, p.y - v.y) < 150) h.drillT += dt;
                if (h.drillT >= dtl) {
                    h.stage = 'grab';
                    wh.stations[0].label = 'GRAB THE YEN';
                    toast('Vault open \u00b7 grab the yen', '#7dffb0');
                    playSfx('door', 0.5, 1.3, 0.9);
                } else if (wh.stations[0]) {
                    wh.stations[0].label = 'DRILLING ' + Math.min(99, Math.floor(100 * h.drillT / dtl)) + '%';
                }
            }
        }
        if (wh.kind === 'shooting' && wh.dummies) {
            for (var sd = 0; sd < wh.dummies.length; sd++) {
                var dm = wh.dummies[sd];
                if (dm.down) {
                    dm.t += dt;
                    if (dm.t >= 2) { dm.down = false; dm.t = 0; dm.rise = 0.32; }
                } else if (dm.rise > 0) {
                    dm.rise = Math.max(0, dm.rise - dt);
                }
            }
        }
        for (var i = 0; i < wh.npcs.length; i++) {
            var n = wh.npcs[i];
            n.anim += dt * 1.6;
            n.drift += rnd(-0.6, 0.6) * dt;
            var tx = n.homeX + Math.cos(n.drift) * 46;
            var ty = n.homeY + Math.sin(n.drift) * 46;
            n.x += (tx - n.x) * Math.min(1, dt * n.speed);
            n.y += (ty - n.y) * Math.min(1, dt * n.speed);
            var facing = Math.atan2(p.y - n.y, p.x - n.x);
            if (len(p.x - n.x, p.y - n.y) < 190) {
                n.angle += norm(facing - n.angle) * Math.min(1, dt * 4);
            } else {
                n.angle += norm(Math.atan2(ty - n.y, tx - n.x) - n.angle) * Math.min(1, dt * 2);
            }
        }
    }

    function clampWhCamera() {
        var wh = S.wh;
        if (!wh) return;
        var halfW = W / (2 * S.cam.zoom), halfH = H / (2 * S.cam.zoom);
        var limX = Math.max(0, wh.w / 2 - halfW + 40);
        var limY = Math.max(0, wh.h / 2 - halfH + 40);
        S.cam.x = clamp(S.cam.x, -limX, limX);
        S.cam.y = clamp(S.cam.y, -limY, limY);
    }

    function nearestCityPed() {
        var p = S.player, best = null, bd = 84;
        if (!p || p.car) return null;
        for (var i = 0; i < S.peds.length; i++) {
            var ped = S.peds[i];
            if (ped.state === 'down') continue;
            var d = len(ped.x - p.x, ped.y - p.y);
            if (d < bd) { bd = d; best = ped; }
        }
        return best;
    }

    function nearestWhNpc() {
        var wh = S.wh;
        if (!wh) return null;
        var p = S.player, best = null, bd = 84;
        for (var i = 0; i < wh.npcs.length; i++) {
            var d = len(wh.npcs[i].x - p.x, wh.npcs[i].y - p.y);
            if (d < bd) { bd = d; best = wh.npcs[i]; }
        }
        return best;
    }

    function nearWhDoor() {
        var wh = S.wh;
        if (!wh) return false;
        var p = S.player;
        return Math.abs(p.x - wh.door.x) < 110 && p.y > wh.h / 2 - 150;
    }

    function whInteract() {
        var wh = S.wh;
        if (!wh) return;
        if (wh.kind === 'gasstation') { gasStationInteract(); return; }
        if (nearWhDoor()) {
            if (wh.kind === 'jail' && S.jailed && S.jailT > 0) {
                toast('Cell is locked \u00b7 ' + Math.ceil(S.jailT) + 's left', '#ff9aa8');
                return;
            }
            exitWarehouse();
            return;
        }
        var st = nearestStation();
        if (st) { runStation(st); return; }
        var npc = nearestWhNpc();
        if (!npc) { toast('Nobody close enough to talk to', '#9fb3c8'); return; }
        if (npc.kind === 'manager') {
            if (wh.kind === 'apartment' || wh.kind === 'house') {
                speak(npc.name, S.home
                    ? 'You already own ' + S.home.name + '. One place is enough for anybody.'
                    : 'This one is \u00a5' + wh.homePrice.toLocaleString() + '. Yen on the spot and the keys are yours.');
                buyHome(wh, wh.b);
                return;
            }
            if (S.shift) {
                speak(npc.name, 'You are still on the clock. \u00a5' + S.shift.earned + ' so far \u2014 get back to the station.');
                return;
            }
            speak(npc.name, 'You want the ' + (wh.managerRole || 'job') + ' shift? It pays \u00a5' + (ROLE_INFO[wh.managerRole] ? ROLE_INFO[wh.managerRole].pay : 8) + ' a go. Press E at the station and keep working.');
            startShift(npc.role || wh.managerRole);
            return;
        }
        if (npc.kind === 'fixer') {
            if (!S.whJob) startWhJob(npc);
            else if (S.whJob.done) toast(npc.name + ': "Clean car. There is more work if you want it."', '#7dffb0');
            else if (S.whJob.timed) toast(npc.name + ': "' + Math.ceil(S.whJob.timer) + ' seconds. Go."', '#ffd166');
            else toast(npc.name + ': "Still waiting on that ' + S.whJob.colorName + ' car."', '#ffd166');
            return;
        }
        npc.talkIdx = ((npc.talkIdx || 0) + 1) % (npc.lines ? npc.lines.length : 1);
        S.talk = { name: npc.name, line: npc.lines ? npc.lines[npc.talkIdx] : npc.line, t: 8 };
        playSfx('door', 0.3, 1.4, 0.25);
    }

    function gasStationInteract() {
        var wh = S.wh, p = S.player;
        if (!wh || !p) return;
        if (nearWhDoor()) { exitWarehouse(); return; }
        // vending machines
        for (var i = 0; i < (wh.vending || []).length; i++) {
            var v = wh.vending[i];
            if (len(v.x - p.x, v.y - p.y) < 46) {
                if (v.smashed) { toast('Smashed \u00b7 nothing left', '#7f93a6'); return; }
                vendDrink(v); v.smashed = false;
                return;
            }
        }
        // register
        if (wh.register && !wh.register.taken && wh.cashier && !wh.cashier.alive) {
            if (len(wh.register.x - p.x, wh.register.y - p.y) < 52) {
                p.cash += wh.register.money;
                wh.register.taken = true;
                S.saveT = 0.1;
                toast('Took \u00a5' + wh.register.money.toLocaleString() + ' from the register', '#7dffb0');
                return;
            }
        }
        // cashier
        var c = wh.cashier;
        if (c && c.alive && len(c.x - p.x, c.y - p.y) < 84) {
            // she gives money but reports for 5 stars
            p.cash += 50000;
            S.wanted = 5;
            S.wantedCool = 7;
            S.wantedFlash = 1.7;
            S.saveT = 0.1;
            speak(c.name, 'Here, take it. I am calling the cops.');
            try {
                generateNpdialogue(c, { activity: 'working the register', situation: 'urgent', message: 'The player is robbing me.' }).then(function (line) { if (line) speak(c.name, line); });
            } catch (e) {}
            toast('Cashier paid you \u00a550000 \u00b7 5 stars', '#ff9aa8');
            return;
        }
        toast('Nobody close enough to talk to', '#9fb3c8');
    }

    function startWhJob(npc) {
        var hex = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
        var timed = Math.random() < 0.45;
        var reward = y(400 + Math.floor(Math.random() * 7) * 50);
        if (timed) reward = Math.round(reward * 1.6 / y(50)) * y(50);
        S.whJob = {
            color: hex,
            colorName: CAR_COLOR_NAMES[hex] || 'clean',
            reward: reward,
            giver: npc.name,
            done: false,
            timed: timed,
            limit: timed ? 75 : 0,
            timer: timed ? 75 : 0,
            bay: S.wh.b.bay
        };
        S.talk = {
            name: npc.name,
            line: timed
                ? 'A ' + S.whJob.colorName + ' car, and you have seventy-five seconds. Move.'
                : 'Bring me a ' + S.whJob.colorName + ' car. Park it outside and the yen is yours.',
            t: 8
        };
        toast((timed ? 'Rush job: ' : 'Job: ') + 'steal a ' + S.whJob.colorName + ' car and park it outside · \u00a5' + reward, '#7dffb0');
    }

    function checkWhJob(dt) {
        var job = S.whJob;
        var p = S.player;
        if (!job || job.done || !p) return;
        if (job.timed && S.scene === 'city') {
            job.timer -= dt;
            if (job.timer <= 0) {
                S.whJob = null;
                toast('Job blown · ' + job.giver + ' wanted that ' + job.colorName + ' car', '#ff6f91');
                return;
            }
        }
        if (S.scene !== 'city' || !p.car || !job.bay) return;
        var bay = job.bay;
        var bcx = bay.x + bay.w / 2, bcy = bay.y + bay.h / 2;
        if (p.car.color !== job.color) return;
        if (len(p.car.x - bcx, p.car.y - bcy) > 260) return;
        job.done = true;
        p.cash += job.reward;
        S.missionsDone = (S.missionsDone || 0) + 1;
        toast('Delivered to ' + job.giver + ' · +\u00a5' + job.reward, '#7dffb0');
        playSfx('door', 0.5, 1.15, 0.7);
    }

    function drawWhNpc(n) {
        ctx.save();
        ctx.translate(n.x, n.y);
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.beginPath();
        ctx.ellipse(1, 4, 8, 5, 0, 0, TAU);
        ctx.fill();
        ctx.rotate(n.angle);
        var stride = Math.sin(n.anim * 2) * 2.4;
        ctx.strokeStyle = '#11161d';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-1, -2.6);
        ctx.lineTo(-1 + stride, -5.6);
        ctx.moveTo(-1, 2.6);
        ctx.lineTo(-1 - stride, 5.6);
        ctx.stroke();
        ctx.fillStyle = n.color;
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#e2b48c';
        ctx.beginPath();
        ctx.arc(5, 0, 3.6, 0, TAU);
        ctx.fill();
        if (n.role === 'guard') {
            ctx.fillStyle = '#13223b';
            ctx.beginPath(); ctx.arc(3.6, 0, 4.6, 0, TAU); ctx.fill();
            ctx.fillStyle = '#e8c25c';
            ctx.beginPath(); ctx.arc(3.6, 0, 1.5, 0, TAU); ctx.fill();
        }
        ctx.restore();
        if (inView(n.x, n.y, 60)) {
            ctx.font = '800 8px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillStyle = n.kind === 'fixer' ? 'rgba(255,214,102,.9)' : 'rgba(190,215,235,.75)';
            ctx.fillText(n.name.toUpperCase(), n.x, n.y - 16);
            if ((n.kind === 'fixer' && !S.whJob) || (n.kind === 'manager' && !S.shift)) {
                var bob = Math.sin(S.time * 3) * 2;
                ctx.fillStyle = '#7dffb0';
                ctx.fillText('!', n.x, n.y - 27 + bob);
            }
            ctx.textAlign = 'left';
        }
    }

    function drawRangeDummy(dm) {
        var PEACH = '#ffcfa4', PEACH_HI = 'rgba(255,244,228,.6)', PEACH_SH = 'rgba(196,112,66,.38)', LINE = 'rgba(120,58,28,.6)';
        if (dm.down) {
            // knocked flat: lies on the floor until it pops back up
            ctx.save();
            ctx.translate(dm.x, dm.y + 4);
            ctx.fillStyle = 'rgba(0,0,0,.4)';
            ctx.beginPath(); ctx.ellipse(0, 4, 15, 6, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = '#3a3f47';
            roundPath(ctx, -13, -2, 26, 8, 3); ctx.fill();
            ctx.rotate(dm.downAng);
            // shadow of the fallen dummy
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            ctx.beginPath(); ctx.ellipse(18, 6, 24, 8, 0, 0, TAU); ctx.fill();
            // inflated body on its side, feet by the stand, head toward the backstop
            ctx.fillStyle = PEACH;
            ctx.beginPath(); ctx.ellipse(20, 0, 17, 8.6, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = PEACH_SH;
            ctx.beginPath(); ctx.ellipse(20, 4.4, 14, 3.6, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = PEACH_HI;
            ctx.beginPath(); ctx.ellipse(14, -3.4, 8, 2.2, 0, 0, TAU); ctx.fill();
            ctx.strokeStyle = LINE; ctx.lineWidth = 1.1;
            ctx.beginPath(); ctx.ellipse(20, 0, 17, 8.6, 0, 0, TAU); ctx.stroke();
            ctx.fillStyle = PEACH;
            ctx.beginPath(); ctx.arc(40, 0, 7, 0, TAU); ctx.fill();
            ctx.fillStyle = PEACH_HI;
            ctx.beginPath(); ctx.ellipse(37.6, -2.6, 2.8, 1.8, -0.5, 0, TAU); ctx.fill();
            ctx.strokeStyle = LINE; ctx.beginPath(); ctx.arc(40, 0, 7, 0, TAU); ctx.stroke();
            ctx.fillStyle = PEACH;
            ctx.beginPath(); ctx.ellipse(18, 8.5, 5.6, 3, 0.5, 0, TAU); ctx.fill();
            ctx.restore();
            // hit flash and 2 second countdown ring
            if (dm.t < 0.18) drawGlow(dm.x, dm.y - 16, 46, '#ffe4c4', 0.5 * (1 - dm.t / 0.18));
            ctx.strokeStyle = 'rgba(255,220,180,.55)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(dm.x, dm.y - 2, 20, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(dm.t / 2, 0, 1));
            ctx.stroke();
            return;
        }
        var pop = dm.rise > 0 ? Math.sin((1 - dm.rise / 0.32) * Math.PI) : 0;
        var sway = Math.sin(S.time * 1.7 + dm.wob) * 0.05;
        ctx.save();
        ctx.translate(dm.x, dm.y);
        // floor shadow
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.beginPath(); ctx.ellipse(0, 3, 15, 6, 0, 0, TAU); ctx.fill();
        // steel stand base
        ctx.fillStyle = '#3a3f47';
        roundPath(ctx, -14, -3, 28, 9, 3); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        ctx.fillRect(-11, -2, 22, 2);
        // spring neck
        ctx.strokeStyle = '#9aa4b0'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        ctx.beginPath();
        for (var sp = 0; sp <= 4; sp++) { ctx.lineTo(-5 + sp * 2.5, -6 - (sp % 2) * 3); }
        ctx.stroke();
        // inflated peach dummy: squash then pop back upright
        ctx.translate(0, -pop * 10);
        ctx.scale(1 + pop * 0.16, 1 - pop * 0.14);
        ctx.rotate(sway);
        // plump body
        ctx.fillStyle = PEACH;
        ctx.beginPath(); ctx.ellipse(0, -25, 11.5, 15, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = PEACH_SH;
        ctx.beginPath(); ctx.ellipse(0.8, -18, 9.2, 7.4, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = PEACH_HI;
        ctx.beginPath(); ctx.ellipse(-4.4, -31, 3.6, 6.2, -0.35, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(3.8, -33, 1.8, 4.2, 0.25, 0, TAU); ctx.fill();
        ctx.strokeStyle = LINE; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(0, -25, 11.5, 15, 0, 0, TAU); ctx.stroke();
        // inflatable seam ring
        ctx.strokeStyle = 'rgba(176,96,52,.35)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.ellipse(0, -21, 10.6, 8.6, 0, 0, TAU); ctx.stroke();
        // stubby inflated arms
        ctx.fillStyle = PEACH;
        ctx.beginPath(); ctx.ellipse(-12.6, -28, 3.8, 6.6, 0.45, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(12.6, -28, 3.8, 6.6, -0.45, 0, TAU); ctx.fill();
        ctx.strokeStyle = LINE;
        ctx.beginPath(); ctx.ellipse(-12.6, -28, 3.8, 6.6, 0.45, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(12.6, -28, 3.8, 6.6, -0.45, 0, TAU); ctx.stroke();
        ctx.fillStyle = PEACH_HI;
        ctx.beginPath(); ctx.ellipse(-12.2, -30.5, 1.3, 3.2, 0.45, 0, TAU); ctx.fill();
        // inflated head
        ctx.fillStyle = PEACH;
        ctx.beginPath(); ctx.arc(0, -44, 7.4, 0, TAU); ctx.fill();
        ctx.fillStyle = PEACH_HI;
        ctx.beginPath(); ctx.ellipse(-2.5, -47, 3, 1.9, -0.5, 0, TAU); ctx.fill();
        ctx.strokeStyle = LINE;
        ctx.beginPath(); ctx.arc(0, -44, 7.4, 0, TAU); ctx.stroke();
        // neck seam
        ctx.strokeStyle = 'rgba(176,96,52,.45)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, -36.5, 4, 0.15, Math.PI - 0.15); ctx.stroke();
        ctx.restore();
        // pop-up puff
        if (dm.rise > 0) drawGlow(dm.x, dm.y - 20, 40, '#ffe4c4', 0.35 * pop);
    }

    function drawJailInterior(wh, hw, hh) {
        var inX0 = -hw + 46, inX1 = hw - 46, inY0 = -hh + 46, inY1 = hh - 46;
        // ---- polished police tile floor ----
        ctx.fillStyle = '#101a2b';
        ctx.fillRect(inX0, inY0, inX1 - inX0, inY1 - inY0);
        var tile = 78, tr = 0;
        for (var ty = inY0; ty < inY1; ty += tile, tr++) {
            for (var tx = inX0, tc = 0; tx < inX1; tx += tile, tc++) {
                if ((tr + tc) & 1) {
                    ctx.fillStyle = 'rgba(130,170,225,.05)';
                    ctx.fillRect(tx, ty, Math.min(tile, inX1 - tx), Math.min(tile, inY1 - ty));
                }
            }
        }
        ctx.strokeStyle = 'rgba(120,160,215,.09)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (var gx = inX0 + tile; gx < inX1; gx += tile) { ctx.moveTo(gx, inY0); ctx.lineTo(gx, inY1); }
        for (var gy = inY0 + tile; gy < inY1; gy += tile) { ctx.moveTo(inX0, gy); ctx.lineTo(inX1, gy); }
        ctx.stroke();
        var pools = [[-430, 300], [0, 280], [430, 300], [-300, -90], [300, -90], [-450, 30], [450, 30]];
        for (var pl = 0; pl < pools.length; pl++) drawGlow(pools[pl][0], pools[pl][1], 250, '#bfe0ff', 0.065);
        // ---- walls: deep police navy with blue and gold stripes ----
        ctx.fillStyle = '#1b2c47';
        ctx.fillRect(-hw, -hh, wh.w, 46);
        ctx.fillRect(-hw, hh - 46, wh.w, 46);
        ctx.fillRect(-hw, -hh, 46, wh.h);
        ctx.fillRect(hw - 46, -hh, 46, wh.h);
        ctx.strokeStyle = 'rgba(150,190,240,.22)';
        ctx.lineWidth = 2;
        ctx.strokeRect(inX0, inY0, inX1 - inX0, inY1 - inY0);
        ctx.fillStyle = '#2e5b94';
        ctx.fillRect(-hw + 4, -hh + 14, wh.w - 8, 4);
        ctx.fillRect(-hw + 4, hh - 20, wh.w - 8, 4);
        ctx.fillRect(-hw + 14, -hh + 4, 4, wh.h - 8);
        ctx.fillRect(hw - 18, -hh + 4, 4, wh.h - 8);
        ctx.fillStyle = '#d9b24a';
        ctx.fillRect(-hw + 4, -hh + 20, wh.w - 8, 1.6);
        ctx.fillRect(-hw + 4, hh - 23, wh.w - 8, 1.6);
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.fillRect(inX0, inY1 - 6, inX1 - inX0, 6);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#dfeaf6';
        ctx.font = '800 15px ' + FONT;
        ctx.fillText('KEISHICHO POLICE  \u00b7  CELL BLOCK', 0, -hh + 34);
        ctx.textAlign = 'left';
        // security cameras in the top corners
        var cams = [[inX0 + 20, -hh + 60], [inX1 - 20, -hh + 60]];
        for (var cm = 0; cm < cams.length; cm++) {
            ctx.fillStyle = '#0c1522';
            roundPath(ctx, cams[cm][0] - 12, cams[cm][1] - 8, 24, 14, 4); ctx.fill();
            ctx.fillStyle = '#8aa4c2';
            roundPath(ctx, cams[cm][0] - 7, cams[cm][1] - 5, 12, 8, 3); ctx.fill();
            ctx.fillStyle = (Math.sin(S.time * 4 + cm) > 0) ? '#ff5a5a' : '#571414';
            ctx.beginPath(); ctx.arc(cams[cm][0] + 9, cams[cm][1] - 3, 2, 0, TAU); ctx.fill();
        }
        // blue guidance lane from the exit to the cells
        ctx.strokeStyle = 'rgba(90,150,225,.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-96, 450); ctx.lineTo(-96, -110);
        ctx.moveTo(96, 450); ctx.lineTo(96, -110);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(217,178,74,.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 14]);
        ctx.beginPath(); ctx.moveTo(0, 440); ctx.lineTo(0, -104); ctx.stroke();
        ctx.setLineDash([]);
        // police emblem on the entrance floor
        ctx.save();
        ctx.translate(0, 190);
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = '#3d6ea8'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, 62, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#d9b24a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 52, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#e7c463';
        ctx.beginPath();
        for (var sp = 0; sp < 10; sp++) {
            var sa = -Math.PI / 2 + sp * Math.PI / 5;
            var sr = sp % 2 ? 12 : 27;
            if (sp === 0) ctx.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
            else ctx.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#6f8fb5';
        ctx.font = '800 9px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('KEISHICHO PRECINCT', 0, 44);
        ctx.restore();
        // ---- evidence cabinets left of the cell block ----
        var cabs = [[-604, -372], [-604, -258]];
        for (var cb = 0; cb < cabs.length; cb++) {
            var bcx = cabs[cb][0], bcy = cabs[cb][1];
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            roundPath(ctx, bcx - 74, bcy - 38, 156, 84, 5); ctx.fill();
            ctx.fillStyle = '#33465d';
            roundPath(ctx, bcx - 78, bcy - 42, 156, 84, 5); ctx.fill();
            ctx.strokeStyle = 'rgba(170,205,245,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(bcx - 72, bcy - 36, 144, 6);
            ctx.strokeStyle = 'rgba(10,18,28,.6)'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(bcx - 72, bcy); ctx.lineTo(bcx + 72, bcy); ctx.stroke();
            ctx.fillStyle = '#d9b24a';
            roundPath(ctx, bcx - 34, bcy - 26, 68, 13, 2); ctx.fill();
            ctx.fillStyle = '#1a2433'; ctx.font = '800 7px ' + FONT; ctx.textAlign = 'center';
            ctx.fillText('EVIDENCE', bcx, bcy - 16);
            ctx.fillStyle = '#9fb6cf';
            ctx.fillRect(bcx - 18, bcy + 22, 36, 5);
            ctx.fillRect(bcx - 18, bcy + 32, 36, 5);
            ctx.textAlign = 'left';
        }
        // ---- cork notice board with wanted posters right of the cell block ----
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        roundPath(ctx, 521, -431, 176, 158, 6); ctx.fill();
        ctx.fillStyle = '#2a3b52';
        roundPath(ctx, 524, -436, 176, 158, 6); ctx.fill();
        ctx.fillStyle = '#7a5b3a';
        roundPath(ctx, 534, -426, 156, 138, 3); ctx.fill();
        var pxs = [576, 612, 648];
        for (var pj = 0; pj < 3; pj++) {
            var px = pxs[pj], py = -398 + (pj === 1 ? 16 : 0);
            ctx.fillStyle = '#e8e2d2';
            roundPath(ctx, px - 15, py - 20, 30, 42, 2); ctx.fill();
            ctx.fillStyle = '#c9a35a';
            ctx.fillRect(px - 15, py - 20, 30, 8);
            ctx.fillStyle = '#7c8aa0';
            ctx.beginPath(); ctx.arc(px, py - 3, 6, 0, TAU); ctx.fill();
            ctx.fillStyle = '#6e604c';
            ctx.fillRect(px - 10, py + 8, 20, 2); ctx.fillRect(px - 8, py + 13, 16, 2);
            ctx.fillStyle = '#d94f4f';
            ctx.beginPath(); ctx.arc(px, py - 22, 2.2, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = 'rgba(220,235,250,.65)';
        ctx.font = '800 8px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('WANTED', 612, -308);
        ctx.textAlign = 'left';
        // ---- three holding cells along the back wall ----
        for (var ci = 0; ci < (wh.cells || []).length; ci++) {
            var c = wh.cells[ci];
            var cl = c.x - c.w / 2, ct = c.y - c.h / 2;
            var frontY = ct + c.h;
            ctx.fillStyle = '#1a2332';
            ctx.fillRect(cl, ct, c.w, c.h);
            var cg = ctx.createLinearGradient(0, ct, 0, ct + c.h);
            cg.addColorStop(0, 'rgba(0,0,0,.4)');
            cg.addColorStop(0.45, 'rgba(0,0,0,0)');
            cg.addColorStop(1, 'rgba(0,0,0,.25)');
            ctx.fillStyle = cg;
            ctx.fillRect(cl, ct, c.w, c.h);
            // small barred window on the back wall
            ctx.fillStyle = '#0d1520';
            ctx.fillRect(c.x - 46, ct + 14, 92, 30);
            ctx.fillStyle = '#1d3b5f';
            ctx.fillRect(c.x - 42, ct + 17, 84, 24);
            ctx.fillStyle = 'rgba(170,210,255,.35)';
            ctx.fillRect(c.x - 42, ct + 17, 84, 6);
            ctx.strokeStyle = '#0a1018'; ctx.lineWidth = 3;
            for (var wb = -30; wb <= 30; wb += 15) {
                ctx.beginPath(); ctx.moveTo(c.x + wb, ct + 14); ctx.lineTo(c.x + wb, ct + 44); ctx.stroke();
            }
            // bunk bed
            var bx = c.x - 114, by = ct + 60;
            ctx.fillStyle = '#0b121b';
            ctx.fillRect(bx - 4, by - 4, 128, 62);
            ctx.fillStyle = '#3b4c63';
            ctx.fillRect(bx, by, 120, 54);
            ctx.fillStyle = '#556a86';
            ctx.fillRect(bx + 2, by + 2, 116, 50);
            ctx.fillStyle = '#c9d3df';
            roundPath(ctx, bx + 4, by + 4, 112, 46, 6); ctx.fill();
            ctx.fillStyle = '#33557f';
            roundPath(ctx, bx + 46, by + 3, 72, 48, 5); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.14)';
            ctx.fillRect(bx + 50, by + 8, 64, 5);
            ctx.fillStyle = '#eef3f8';
            roundPath(ctx, bx + 9, by + 10, 30, 30, 7); ctx.fill();
            ctx.fillStyle = 'rgba(70,90,115,.35)';
            ctx.fillRect(bx + 13, by + 28, 22, 2);
            ctx.strokeStyle = '#141d29'; ctx.lineWidth = 2;
            ctx.strokeRect(bx, by, 120, 54);
            // toilet and sink on the right side
            var txo = c.x + 98, tyo = ct + 112;
            ctx.fillStyle = '#c8d2dd';
            roundPath(ctx, txo - 15, tyo - 22, 30, 16, 4); ctx.fill();
            ctx.fillStyle = '#e6edf4';
            ctx.beginPath(); ctx.ellipse(txo, tyo + 2, 13, 10, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = '#9fb0c2';
            ctx.beginPath(); ctx.ellipse(txo, tyo + 2, 8, 6, 0, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(20,30,45,.4)'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.ellipse(txo, tyo + 2, 13, 10, 0, 0, TAU); ctx.stroke();
            ctx.fillStyle = '#c8d2dd';
            roundPath(ctx, txo - 14, ct + 66, 28, 20, 5); ctx.fill();
            ctx.fillStyle = '#8fa3ba';
            ctx.beginPath(); ctx.ellipse(txo, ct + 76, 9, 6, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = '#dbe6f0';
            ctx.fillRect(txo - 2, ct + 60, 4, 8);
            // chalk tally marks
            ctx.strokeStyle = 'rgba(220,230,240,.35)'; ctx.lineWidth = 1.4;
            for (var tl = 0; tl < 4; tl++) {
                ctx.beginPath();
                ctx.moveTo(c.x - 56 + tl * 8, ct + 156);
                ctx.lineTo(c.x - 56 + tl * 8, ct + 172);
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.moveTo(c.x - 60, ct + 168); ctx.lineTo(c.x - 28, ct + 160); ctx.stroke();
            // cell number stencil
            ctx.fillStyle = 'rgba(160,200,235,.32)';
            ctx.font = '800 26px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText(c.no, c.x, frontY - 78);
            ctx.textAlign = 'left';
            // ---- steel bars across the front (south) side ----
            var barTop = frontY - 58, barBot = frontY - 2;
            ctx.fillStyle = 'rgba(0,0,0,.5)';
            ctx.fillRect(cl - 4, frontY, c.w + 8, 8);
            for (var bar = cl + 9; bar < cl + c.w - 4; bar += 16) {
                ctx.fillStyle = '#39485c';
                ctx.fillRect(bar, barTop, 4.5, barBot - barTop);
                ctx.fillStyle = '#8ea4bf';
                ctx.fillRect(bar, barTop, 1.4, barBot - barTop);
            }
            ctx.fillStyle = '#2a3647';
            ctx.fillRect(cl - 2, barTop, c.w + 4, 6);
            ctx.fillRect(cl - 2, barBot - 5, c.w + 4, 6);
            ctx.fillStyle = 'rgba(190,210,235,.55)';
            ctx.fillRect(cl - 2, barTop, c.w + 4, 1.6);
            ctx.fillStyle = '#1d2836';
            ctx.fillRect(cl - 8, ct, 10, c.h);
            ctx.fillRect(cl + c.w - 2, ct, 10, c.h);
            ctx.fillStyle = 'rgba(190,210,235,.35)';
            ctx.fillRect(cl - 8, ct, 2, c.h);
            ctx.fillRect(cl + c.w - 2, ct, 2, c.h);
            // heavy steel frame around the whole cell
            ctx.strokeStyle = '#0a1019'; ctx.lineWidth = 5;
            ctx.strokeRect(cl, ct, c.w, c.h);
            ctx.strokeStyle = 'rgba(150,180,215,.28)'; ctx.lineWidth = 1.5;
            ctx.strokeRect(cl + 3, ct + 3, c.w - 6, c.h - 6);
            // gold lock plate on the gate
            ctx.fillStyle = '#c9a646';
            roundPath(ctx, cl + c.w - 46, frontY - 46, 22, 26, 4); ctx.fill();
            ctx.fillStyle = '#1a2230';
            ctx.beginPath(); ctx.arc(cl + c.w - 35, frontY - 35, 4, 0, TAU); ctx.fill();
            ctx.fillStyle = '#1a2230';
            ctx.fillRect(cl + c.w - 37, frontY - 34, 4, 9);
        }
        // ---- visitor bench right of the aisle ----
        var bench = function (bx, by, bw) {
            ctx.fillStyle = 'rgba(0,0,0,.4)';
            roundPath(ctx, bx - bw / 2 + 4, by - 25 + 6, bw, 50, 6); ctx.fill();
            ctx.fillStyle = '#1c2634';
            roundPath(ctx, bx - bw / 2, by - 25, bw, 50, 6); ctx.fill();
            for (var sl = 0; sl < 4; sl++) {
                ctx.fillStyle = sl === 1 ? '#8a6844' : '#7a5b3c';
                roundPath(ctx, bx - bw / 2 + 6, by - 22 + sl * 11, bw - 12, 8, 3); ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,.08)';
                ctx.fillRect(bx - bw / 2 + 10, by - 21 + sl * 11, bw - 20, 2);
            }
            ctx.fillStyle = '#0f1722';
            ctx.fillRect(bx - bw / 2 + 10, by - 26, 8, 52);
            ctx.fillRect(bx + bw / 2 - 18, by - 26, 8, 52);
        };
        bench(330, -30, 300);
        // ---- lockers along the left wall ----
        for (var lk = 0; lk < 5; lk++) {
            var lky = 22 + lk * 82;
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            roundPath(ctx, inX0 + 20, lky + 4, 48, 76, 4); ctx.fill();
            ctx.fillStyle = '#3a4d64';
            roundPath(ctx, inX0 + 16, lky, 48, 76, 4); ctx.fill();
            ctx.strokeStyle = 'rgba(170,205,245,.3)'; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.1)';
            ctx.fillRect(inX0 + 21, lky + 6, 38, 4);
            ctx.fillStyle = 'rgba(10,18,28,.5)';
            ctx.fillRect(inX0 + 25, lky + 15, 30, 2);
            ctx.fillRect(inX0 + 25, lky + 20, 30, 2);
            ctx.fillRect(inX0 + 25, lky + 54, 30, 2);
            ctx.fillRect(inX0 + 25, lky + 59, 30, 2);
            ctx.fillStyle = '#d9b24a';
            roundPath(ctx, inX0 + 29, lky + 32, 22, 10, 2); ctx.fill();
            ctx.fillStyle = '#c7d4e4';
            ctx.fillRect(inX0 + 55, lky + 36, 4, 10);
        }
        // ---- water cooler and coffee machine along the right wall ----
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        roundPath(ctx, inX1 - 66, 154, 44, 78, 6); ctx.fill();
        ctx.fillStyle = '#d7e1ec';
        roundPath(ctx, inX1 - 70, 150, 44, 78, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(120,150,185,.5)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#4b9fd8';
        roundPath(ctx, inX1 - 62, 152, 28, 26, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.fillRect(inX1 - 58, 156, 6, 16);
        ctx.fillStyle = '#8fa3ba';
        ctx.fillRect(inX1 - 56, 188, 4, 10);
        ctx.fillRect(inX1 - 44, 188, 4, 10);
        ctx.fillStyle = '#33465d';
        roundPath(ctx, inX1 - 62, 204, 28, 14, 3); ctx.fill();
        ctx.fillStyle = '#1c2634';
        roundPath(ctx, inX1 - 74, 304, 62, 98, 6); ctx.fill();
        ctx.fillStyle = '#2b3a4f';
        roundPath(ctx, inX1 - 70, 308, 54, 90, 5); ctx.fill();
        ctx.fillStyle = '#11202f';
        roundPath(ctx, inX1 - 62, 316, 38, 20, 3); ctx.fill();
        ctx.fillStyle = 'rgba(120,220,190,.6)';
        ctx.fillRect(inX1 - 58, 320, 18, 3);
        ctx.fillRect(inX1 - 58, 327, 28, 2);
        ctx.fillStyle = '#c9a646';
        ctx.beginPath(); ctx.arc(inX1 - 58, 348, 3.4, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(inX1 - 42, 348, 3.4, 0, TAU); ctx.fill();
        ctx.fillStyle = '#0a111a';
        roundPath(ctx, inX1 - 58, 368, 30, 18, 3); ctx.fill();
        ctx.fillStyle = '#3b4c63';
        ctx.fillRect(inX1 - 70, 398, 54, 5);
        // ---- guard desk with monitors ----
        var dx0 = -500, dyy = -62, dw = 400, dh = 64;
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        roundPath(ctx, dx0 + 5, dyy + 7, dw, dh, 8); ctx.fill();
        ctx.fillStyle = '#2f3f55';
        roundPath(ctx, dx0, dyy, dw, dh, 8); ctx.fill();
        ctx.fillStyle = '#3d516b';
        roundPath(ctx, dx0, dyy, dw, dh - 24, 8); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.1)';
        ctx.fillRect(dx0 + 10, dyy + 4, dw - 20, 4);
        ctx.strokeStyle = 'rgba(170,205,245,.25)'; ctx.lineWidth = 1.5;
        roundPath(ctx, dx0, dyy, dw, dh, 8); ctx.stroke();
        ctx.fillStyle = '#d9b24a';
        ctx.fillRect(dx0 + 14, dyy + dh - 13, dw - 28, 3);
        ctx.fillStyle = 'rgba(230,240,250,.6)';
        ctx.font = '800 7px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('SERGEANT', -300, dyy + dh - 4);
        ctx.textAlign = 'left';
        var monX = [-112, 0, 112];
        for (var mi = 0; mi < 3; mi++) {
            var mx = -300 + monX[mi], my = -60;
            ctx.fillStyle = '#0a0f17';
            roundPath(ctx, mx - 32, my - 20, 64, 44, 4); ctx.fill();
            ctx.fillStyle = '#0f2233';
            roundPath(ctx, mx - 27, my - 15, 54, 34, 2); ctx.fill();
            if (mi === 0) {
                ctx.fillStyle = 'rgba(110,220,180,.55)';
                ctx.fillRect(mx - 25, my - 13, 50, 3);
                for (var sb2 = -21; sb2 <= 21; sb2 += 9) ctx.fillRect(mx + sb2, my - 10, 2, 24);
            } else if (mi === 1) {
                ctx.fillStyle = 'rgba(120,180,255,.5)';
                ctx.fillRect(mx - 24, my - 12, 46, 22);
                ctx.fillStyle = 'rgba(10,24,40,.3)';
                ctx.fillRect(mx - 18, my - 6, 18, 3);
                ctx.fillRect(mx, my + 2, 16, 3);
            } else {
                ctx.strokeStyle = 'rgba(255,200,110,.55)'; ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (var wv = -24; wv <= 24; wv += 4) {
                    var wp = my + 6 + Math.sin(wv * 0.3 + mi) * 5;
                    if (wv === -24) ctx.moveTo(mx + wv, wp); else ctx.lineTo(mx + wv, wp);
                }
                ctx.stroke();
            }
            ctx.fillStyle = 'rgba(255,255,255,.08)';
            ctx.fillRect(mx - 27, my - 15 + ((S.time * 26 + mi * 13) % 34), 54, 2);
            ctx.fillStyle = '#0a0f17';
            ctx.fillRect(mx - 8, my + 22, 16, 5);
        }
        // keyboard and desk items
        ctx.fillStyle = '#0d131c';
        roundPath(ctx, -300, -20, 74, 14, 3); ctx.fill();
        ctx.fillStyle = 'rgba(170,200,230,.35)';
        for (var kk = 0; kk < 8; kk++) ctx.fillRect(-294 + kk * 8, -16, 5, 2.4);
        ctx.fillStyle = '#e8e2d2';
        roundPath(ctx, -414, -34, 30, 38, 2); ctx.save(); ctx.restore();
        ctx.fillStyle = 'rgba(90,80,65,.5)';
        ctx.fillRect(-408, -26, 18, 2); ctx.fillRect(-408, -20, 14, 2);
        ctx.fillStyle = '#c5d0dd';
        ctx.beginPath(); ctx.arc(-180, -40, 9, 0, TAU); ctx.fill();
        ctx.fillStyle = '#4a3428';
        ctx.beginPath(); ctx.arc(-180, -40, 6.2, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#c5d0dd'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(-171, -40, 5, -1.2, 1.2); ctx.stroke();
        drawGlow(-462, -50, 110, '#ffe2a8', 0.2);
    }

    function drawShootingRange(wh, hw, hh) {
        var br = wh.barrier || { x: 0, y: 70, w: hw * 2 - 92, h: 34 };
        var lanes = wh.lanes || [-360, -180, 0, 180, 360];
        var x0 = -hw + 46, x1 = hw - 46;
        var top = -hh + 46;
        // ---- steel backstop / bullet trap along the far wall ----
        ctx.fillStyle = '#191b1f';
        ctx.fillRect(x0, top, x1 - x0, 84);
        ctx.fillStyle = 'rgba(255,255,255,.05)';
        for (var bp = x0; bp < x1; bp += 60) {
            ctx.beginPath();
            ctx.moveTo(bp, top + 4);
            ctx.lineTo(bp + 34, top);
            ctx.lineTo(bp + 60, top + 78);
            ctx.lineTo(bp + 26, top + 84);
            ctx.closePath();
            ctx.fill();
        }
        for (var hb = x0; hb < x1; hb += 36) {
            ctx.fillStyle = (Math.floor((hb - x0) / 36) % 2 === 0) ? 'rgba(255,214,102,.5)' : 'rgba(20,20,24,.85)';
            ctx.fillRect(hb, top, 36, 7);
        }
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.fillRect(x0, top + 80, x1 - x0, 4);
        for (var dn = 0; dn < 46; dn++) {
            var ddx = x0 + 20 + hash(dn * 3.7, 11.3) * (x1 - x0 - 40);
            var ddy = top + 16 + hash(dn * 5.1, 7.9) * 56;
            ctx.fillStyle = 'rgba(0,0,0,.4)';
            ctx.beginPath(); ctx.arc(ddx, ddy, 2.2, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(255,220,200,.32)';
            ctx.beginPath(); ctx.arc(ddx - 0.7, ddy - 0.7, 1.1, 0, TAU); ctx.fill();
        }
        // ---- shooting lanes ----
        var laneTop = top + 84;
        var laneBottom = br.y - br.h / 2;
        var laneX0 = lanes[0] - 90, laneX1 = lanes[lanes.length - 1] + 90;
        for (var l = 0; l < lanes.length; l++) {
            var lx = lanes[l];
            ctx.fillStyle = l % 2 ? 'rgba(255,255,255,.035)' : 'rgba(255,90,70,.06)';
            ctx.fillRect(lx - 90, laneTop, 180, laneBottom - laneTop);
            ctx.fillStyle = 'rgba(190,40,34,.22)';
            ctx.fillRect(lx - 74, laneTop + 10, 148, 8);
            ctx.fillStyle = 'rgba(255,214,180,.8)';
            ctx.font = '800 15px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText(String(l + 1), lx, top + 36);
            if (l < lanes.length - 1) {
                var dvx = lx + 90;
                ctx.strokeStyle = 'rgba(255,180,160,.18)';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(dvx, laneTop); ctx.lineTo(dvx, laneBottom); ctx.stroke();
                ctx.fillStyle = '#3c424c';
                for (var dp = laneTop + 16; dp < laneBottom; dp += 38) {
                    ctx.beginPath(); ctx.arc(dvx, dp, 3, 0, TAU); ctx.fill();
                }
            }
        }
        ctx.textAlign = 'left';
        ctx.strokeStyle = 'rgba(255,180,160,.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(laneX0, laneTop); ctx.lineTo(laneX0, laneBottom);
        ctx.moveTo(laneX1, laneTop); ctx.lineTo(laneX1, laneBottom);
        ctx.stroke();
        var dMarks = [[-20, '5M'], [-90, '10M']];
        for (var m = 0; m < dMarks.length; m++) {
            var my = dMarks[m][0];
            ctx.strokeStyle = 'rgba(255,214,180,.16)';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(laneX0 + 4, my); ctx.lineTo(laneX1 - 4, my); ctx.stroke();
            ctx.fillStyle = 'rgba(255,214,180,.5)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText(dMarks[m][1], laneX0 + 8, my - 4);
        }
        // ---- firing line and shooter floor ----
        var flY = 126;
        ctx.strokeStyle = 'rgba(255,214,102,.7)';
        ctx.lineWidth = 4;
        ctx.setLineDash([22, 16]);
        ctx.beginPath(); ctx.moveTo(x0 + 6, flY); ctx.lineTo(x1 - 6, flY); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,214,102,.55)';
        ctx.font = '800 9px ' + FONT;
        ctx.fillText('FIRING LINE', x0 + 12, flY + 14);
        ctx.textAlign = 'right';
        ctx.fillText('NO COPS INSIDE', x1 - 12, flY + 14);
        ctx.textAlign = 'center';
        for (var fn = 0; fn < lanes.length; fn++) {
            ctx.fillStyle = 'rgba(255,214,180,.2)';
            ctx.font = '800 34px ' + FONT;
            ctx.fillText(String(fn + 1), lanes[fn], 250);
        }
        ctx.textAlign = 'left';
        // shooter benches: ammo boxes and ear muffs at each stall
        for (var sb = 0; sb < lanes.length; sb++) {
            var sx = lanes[sb];
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            roundPath(ctx, sx - 52, 174, 104, 26, 5); ctx.fill();
            ctx.fillStyle = '#4a2a22';
            roundPath(ctx, sx - 52, 170, 104, 24, 5); ctx.fill();
            ctx.strokeStyle = 'rgba(255,150,120,.3)'; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.08)';
            ctx.fillRect(sx - 46, 172, 92, 4);
            ctx.fillStyle = '#5d6b3a';
            roundPath(ctx, sx - 40, 173, 26, 16, 3); ctx.fill();
            ctx.fillStyle = '#d9c06a';
            ctx.fillRect(sx - 37, 176, 20, 3);
            ctx.fillStyle = '#3f4a2c';
            roundPath(ctx, sx - 8, 175, 18, 12, 2); ctx.fill();
            ctx.strokeStyle = '#20242b'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(sx + 28, 180, 7, Math.PI, TAU); ctx.stroke();
            ctx.fillStyle = '#15181d';
            ctx.beginPath(); ctx.arc(sx + 20, 181, 3.4, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + 36, 181, 3.4, 0, TAU); ctx.fill();
        }
        // lockers along the right wall
        for (var lk = 0; lk < 5; lk++) {
            var lky = 176 + lk * 42;
            ctx.fillStyle = '#3a1717';
            roundPath(ctx, x1 - 58, lky, 46, 38, 4); ctx.fill();
            ctx.strokeStyle = 'rgba(255,150,120,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.1)';
            ctx.fillRect(x1 - 52, lky + 5, 34, 3);
            ctx.fillStyle = '#d9c06a';
            ctx.beginPath(); ctx.arc(x1 - 56, lky + 20, 2.4, 0, TAU); ctx.fill();
        }
        // shooting mats along the left wall
        for (var mt2 = 0; mt2 < 3; mt2++) {
            ctx.fillStyle = 'rgba(20,30,24,.55)';
            roundPath(ctx, x0 + 12, 176 + mt2 * 56, 40, 46, 5); ctx.fill();
            ctx.strokeStyle = 'rgba(120,180,140,.25)'; ctx.lineWidth = 1.5; ctx.stroke();
        }
        // ---- barrier in the middle ----
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.fillRect(x0, br.y - br.h / 2 + 7, x1 - x0, br.h);
        ctx.fillStyle = '#262a31';
        roundPath(ctx, x0, br.y - br.h / 2, x1 - x0, br.h, 6); ctx.fill();
        ctx.fillStyle = '#a52822';
        roundPath(ctx, x0, br.y - br.h / 2, x1 - x0, br.h - 9, 6); ctx.fill();
        ctx.fillStyle = 'rgba(255,160,140,.28)';
        ctx.fillRect(x0 + 8, br.y - br.h / 2 + 3, x1 - x0 - 16, 4);
        ctx.fillStyle = 'rgba(0,0,0,.25)';
        ctx.fillRect(x0 + 6, br.y + br.h / 2 - 13, x1 - x0 - 12, 4);
        for (var hz = 0; hz < 42; hz += 14) {
            ctx.fillStyle = (hz / 14) % 2 ? 'rgba(255,214,102,.7)' : 'rgba(30,26,24,.8)';
            ctx.fillRect(x0 + hz, br.y - br.h / 2 + 2, 14, br.h - 13);
            ctx.fillRect(x1 - 14 - hz, br.y - br.h / 2 + 2, 14, br.h - 13);
        }
        for (var pb = 0; pb < lanes.length; pb++) {
            var px2 = lanes[pb];
            ctx.fillStyle = '#2b3038';
            roundPath(ctx, px2 - 30, br.y - br.h / 2 - 3, 60, 12, 4); ctx.fill();
            ctx.fillStyle = 'rgba(255,170,150,.35)';
            ctx.fillRect(px2 - 24, br.y - br.h / 2 - 1, 48, 2.5);
            ctx.fillStyle = '#171b21';
            roundPath(ctx, px2 - 9, br.y - br.h / 2 - 6, 18, 9, 3); ctx.fill();
        }
        for (var bk = 0; bk < 14; bk++) {
            var bx2 = x0 + 14 + bk * ((x1 - x0 - 28) / 13);
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            ctx.beginPath(); ctx.arc(bx2, br.y + br.h / 2 - 6, 2, 0, TAU); ctx.fill();
        }
        // ---- the five peach dummies at the end ----
        for (var d = 0; d < (wh.dummies || []).length; d++) drawRangeDummy(wh.dummies[d]);
    }

    function drawRangeFx() {
        // tracers
        for (var i = 0; i < S.bullets.length; i++) {
            var bu = S.bullets[i];
            if (!bu.inRange) continue;
            var tx = bu.x - bu.vx * 0.05, ty = bu.y - bu.vy * 0.05;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';
            var g = ctx.createLinearGradient(tx, ty, bu.x, bu.y);
            g.addColorStop(0, 'rgba(255,160,60,0)');
            g.addColorStop(0.55, 'rgba(255,190,85,.28)');
            g.addColorStop(1, 'rgba(255,232,170,.82)');
            ctx.strokeStyle = g; ctx.lineWidth = 7;
            ctx.beginPath(); ctx.moveTo(bu.x, bu.y); ctx.lineTo(tx, ty); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,250,225,.88)'; ctx.lineWidth = 2.4;
            ctx.beginPath(); ctx.moveTo(bu.x, bu.y); ctx.lineTo(bu.x - bu.vx * 0.024, bu.y - bu.vy * 0.024); ctx.stroke();
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#fffdf0';
            ctx.beginPath(); ctx.arc(bu.x, bu.y, 1.9, 0, TAU); ctx.fill();
            ctx.restore();
        }
        // muzzle smoke, casings, sparks and hit effects
        for (var j = 0; j < S.parts.length; j++) {
            var pa = S.parts[j];
            var a = Math.max(0, pa.life / pa.max);
            if (pa.kind === 'smoke') {
                ctx.fillStyle = hexRgba(pa.color || '#5a6068', a * 0.42);
                ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.size, 0, TAU); ctx.fill();
            } else if (pa.kind === 'fire') {
                ctx.fillStyle = 'rgba(255,' + Math.floor(120 + 110 * a) + ',60,' + (a * 0.85).toFixed(3) + ')';
                ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.size, 0, TAU); ctx.fill();
            } else if (pa.kind === 'casing') {
                ctx.save();
                ctx.translate(pa.x, pa.y);
                ctx.rotate(pa.rot || 0);
                ctx.globalAlpha = Math.min(1, a * 2.2);
                ctx.fillStyle = '#f2c15a';
                ctx.fillRect(-pa.size, -pa.size * 0.42, pa.size * 2, pa.size * 0.84);
                ctx.fillStyle = 'rgba(255,246,205,.85)';
                ctx.fillRect(-pa.size * 0.6, -pa.size * 0.36, pa.size * 0.55, pa.size * 0.3);
                ctx.restore();
            } else if (pa.kind === 'shock') {
                ctx.strokeStyle = hexRgba(pa.color || '#ffd166', a * 0.72);
                ctx.lineWidth = Math.max(1, 4 * a);
                ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.size, 0, TAU); ctx.stroke();
            } else if (pa.kind === 'dmgtext') {
                ctx.save();
                ctx.globalAlpha = Math.min(1, a * 2.2);
                ctx.font = '800 ' + (16 + (1 - a) * 6).toFixed(1) + 'px ' + FONT;
                ctx.textAlign = 'center';
                ctx.lineWidth = 5;
                ctx.strokeStyle = 'rgba(20,4,8,.9)';
                ctx.strokeText(pa.text, pa.x, pa.y);
                ctx.fillStyle = pa.color || '#ff8a9a';
                ctx.fillText(pa.text, pa.x, pa.y);
                ctx.restore();
            } else {
                ctx.strokeStyle = hexRgba(pa.color || '#ffe6a8', a * 0.9);
                ctx.lineWidth = pa.size;
                ctx.beginPath();
                ctx.moveTo(pa.x, pa.y);
                ctx.lineTo(pa.x - pa.vx * 0.02, pa.y - pa.vy * 0.02);
                ctx.stroke();
            }
        }
    }

    function drawWarehouseScene() {
        var wh = S.wh;
        if (!wh) return;
        var hw = wh.w / 2, hh = wh.h / 2;
        var kind = wh.kind || 'warehouse';
        var floorCol = {
            casino: '#22182c', restaurant: '#241c16', apartment: '#1e1c26',
            house: '#1c241b', shop: '#231b26', jail: '#141c26',
            bank: '#1a2029', warehouse: '#171b21', hospital: '#182c2c', metro: '#1a253a', shooting: '#2b1414'
        }[kind] || '#171b21';
        // floor
        ctx.fillStyle = floorCol;
        ctx.fillRect(-hw, -hh, wh.w, wh.h);
        ctx.strokeStyle = 'rgba(120,150,180,.07)';
        ctx.lineWidth = 1;
        for (var gx = -hw + 60; gx < hw; gx += 120) {
            ctx.beginPath(); ctx.moveTo(gx, -hh); ctx.lineTo(gx, hh); ctx.stroke();
        }
        for (var gy = -hh + 60; gy < hh; gy += 120) {
            ctx.beginPath(); ctx.moveTo(-hw, gy); ctx.lineTo(hw, gy); ctx.stroke();
        }
        // painted safety lane
        ctx.strokeStyle = 'rgba(255,214,102,.18)';
        ctx.lineWidth = 5;
        ctx.setLineDash([26, 22]);
        ctx.strokeRect(-hw + 70, -hh + 70, wh.w - 140, wh.h - 140);
        ctx.setLineDash([]);
        // walls
        ctx.fillStyle = kind === 'shooting' ? '#4c1414' : '#242c38';
        ctx.fillRect(-hw, -hh, wh.w, 46);
        ctx.fillRect(-hw, hh - 46, wh.w, 46);
        ctx.fillRect(-hw, -hh, 46, wh.h);
        ctx.fillRect(hw - 46, -hh, 46, wh.h);
        ctx.strokeStyle = 'rgba(255,255,255,.06)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-hw + 46, -hh + 46, wh.w - 92, wh.h - 92);
        // hazard stripes on the wall base
        for (var hs = -hw + 60; hs < hw - 60; hs += 46) {
            ctx.fillStyle = (Math.floor(hs / 46) % 2 === 0) ? 'rgba(255,214,102,.16)' : 'rgba(20,24,30,.5)';
            ctx.fillRect(hs, hh - 54, 46, 8);
        }
        if (kind === 'jail') drawJailInterior(wh, hw, hh);
        // exit door
        var d = wh.door;
        ctx.fillStyle = '#0a0e13';
        ctx.fillRect(d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
        ctx.strokeStyle = nearWhDoor() ? 'rgba(125,255,176,.9)' : 'rgba(255,214,102,.45)';
        ctx.lineWidth = 3;
        ctx.strokeRect(d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
        ctx.fillStyle = nearWhDoor() ? '#7dffb0' : 'rgba(255,214,102,.7)';
        ctx.font = '800 9px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('EXIT', d.x, d.y + 3);
        ctx.textAlign = 'left';
        drawGlow(d.x, d.y, 150, '#ffd9a0', 0.1);
        if (kind === 'shooting') drawShootingRange(wh, hw, hh);
        // furniture
        for (var f = 0; f < (wh.furn || []).length; f++) {
            var fu = wh.furn[f];
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            ctx.fillRect(fu.x - fu.w / 2 + 4, fu.y - fu.h / 2 + 5, fu.w, fu.h);
            ctx.fillStyle = fu.type === 'sofa' ? '#4a3f5c' : (fu.type === 'bed' ? '#5a4550' : (fu.type === 'cell' ? '#27313d' : (fu.type === 'pool' ? '#2e6f8e' : '#4a3a2a')));
            roundPath(ctx, fu.x - fu.w / 2, fu.y - fu.h / 2, fu.w, fu.h, fu.type === 'table' ? fu.w / 2 : 6);
            ctx.fill();
            if (fu.type === 'table') {
                ctx.strokeStyle = 'rgba(255,255,255,.18)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(fu.x, fu.y, fu.w / 2 - 6, 0, TAU);
                ctx.stroke();
                ctx.fillStyle = (kind === 'casino') ? '#ffd166' : '#e9eef2';
                ctx.beginPath();
                ctx.arc(fu.x, fu.y, 5, 0, TAU);
                ctx.fill();
            } else if (fu.type === 'counter') {
                ctx.strokeStyle = 'rgba(255,214,102,.4)';
                ctx.lineWidth = 2;
                ctx.strokeRect(fu.x - fu.w / 2 + 6, fu.y - fu.h / 2 + 6, fu.w - 12, fu.h - 12);
            } else if (fu.type === 'cell') {
                ctx.strokeStyle = 'rgba(160,190,215,.5)';
                ctx.lineWidth = 3;
                for (var bar = -fu.w / 2 + 8; bar < fu.w / 2 - 4; bar += 18) {
                    ctx.beginPath();
                    ctx.moveTo(fu.x + bar, fu.y - fu.h / 2 + 4);
                    ctx.lineTo(fu.x + bar, fu.y + fu.h / 2 - 4);
                    ctx.stroke();
                }
            } else if (fu.type === 'sofa') {
                ctx.fillStyle = 'rgba(255,255,255,.1)';
                ctx.fillRect(fu.x - fu.w / 2 + 8, fu.y - fu.h / 2 + 8, fu.w - 16, fu.h - 16);
            } else if (fu.type === 'pool') {
                // hot water with slow moving ripples
                ctx.strokeStyle = 'rgba(180,235,255,.4)';
                ctx.lineWidth = 2;
                for (var wy = -fu.h / 2 + 24; wy < fu.h / 2 - 12; wy += 34) {
                    ctx.beginPath();
                    for (var wx = fu.x - fu.w / 2 + 16; wx <= fu.x + fu.w / 2 - 16; wx += 18) {
                        ctx.lineTo(wx, fu.y + wy + Math.sin(wx * 0.08 + S.time * 2) * 4);
                    }
                    ctx.stroke();
                }
            }
        }
        // gas station interior props
        if (kind === 'gasstation') {
            // vending machines
            for (var vm = 0; vm < (wh.vending || []).length; vm++) {
                var v = wh.vending[vm];
                ctx.save();
                ctx.translate(v.x, v.y);
                ctx.fillStyle = v.smashed ? '#2a2f38' : '#2b6fd6';
                ctx.fillRect(-22, -34, 44, 68);
                ctx.fillStyle = v.smashed ? '#555' : '#9fdcff';
                ctx.fillRect(-16, -28, 32, 40);
                ctx.fillStyle = '#111';
                ctx.fillRect(-16, 16, 32, 12);
                ctx.restore();
            }
            // register
            if (wh.register && !wh.register.taken) {
                var rg = wh.register;
                ctx.fillStyle = '#1a2230';
                ctx.fillRect(rg.x - 26, rg.y - 14, 52, 28);
                ctx.fillStyle = '#ffd166';
                ctx.font = '800 8px ' + FONT;
                ctx.textAlign = 'center';
                ctx.fillText('REGISTER', rg.x, rg.y + 4);
                ctx.textAlign = 'left';
            }
        }
        // bank vault
        if (kind === 'bank' && wh.vault) {
            var vv = wh.vault;
            ctx.fillStyle = 'rgba(0,0,0,.45)';
            ctx.fillRect(vv.x - 96 + 5, vv.y - 66 + 6, 192, 132);
            ctx.fillStyle = '#2b3542';
            roundPath(ctx, vv.x - 96, vv.y - 66, 192, 132, 10);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,209,102,.55)';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.fillStyle = '#3d4a5a';
            ctx.beginPath();
            ctx.arc(vv.x, vv.y, 30, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,209,102,.7)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(vv.x, vv.y, 18, 0, TAU);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(vv.x, vv.y);
            ctx.lineTo(vv.x + 14, vv.y - 10);
            ctx.stroke();
            for (var vb = 0; vb < 4; vb++) {
                ctx.fillStyle = 'rgba(220,235,248,.35)';
                ctx.fillRect(vv.x - 82 + vb * 54, vv.y - 54, 8, 8);
                ctx.fillRect(vv.x - 82 + vb * 54, vv.y + 46, 8, 8);
            }
        }
        // interaction stations
        for (var s = 0; s < (wh.stations || []).length; s++) {
            var st = wh.stations[s];
            var near = S.player && len(st.x - S.player.x, st.y - S.player.y) < 92;
            var pulse = 0.5 + Math.sin(S.time * 3.4) * 0.5;
            if (st.type === 'battery') {
                var _bw = 44, _bh = 24;
                ctx.strokeStyle = near ? 'rgba(125,255,176,.95)' : 'rgba(255,214,102,' + (0.3 + pulse * 0.3) + ')';
                ctx.lineWidth = 3;
                ctx.strokeRect(st.x - _bw/2, st.y - _bh/2, _bw, _bh);
                ctx.fillRect(st.x + _bw/2, st.y - 6, 6, 12);
                ctx.fillStyle = near ? 'rgba(125,255,176,.6)' : 'rgba(255,214,102,.35)';
                ctx.fillRect(st.x - _bw/2 + 4, st.y - _bh/2 + 4, (_bw - 8) * (0.6 + pulse * 0.4), _bh - 8);
            } else if (st.type === 'drink') {
                // drink can icon
                var _cw = 18, _ch = 30;
                ctx.strokeStyle = near ? 'rgba(125,255,176,.95)' : 'rgba(255,120,180,' + (0.4 + pulse * 0.3) + ')';
                ctx.lineWidth = 3;
                ctx.strokeRect(st.x - _cw/2, st.y - _ch/2, _cw, _ch);
                ctx.fillStyle = near ? 'rgba(125,255,176,.6)' : 'rgba(255,120,180,.45)';
                ctx.fillRect(st.x - _cw/2 + 3, st.y - _ch/2 + 4, _cw - 6, _ch - 8);
                ctx.fillStyle = near ? '#7dffb0' : '#ff9aa8';
                ctx.fillRect(st.x - 4, st.y - _ch/2 - 4, 8, 4);
            } else {
            ctx.strokeStyle = near ? 'rgba(125,255,176,.95)' : 'rgba(255,214,102,' + (0.3 + pulse * 0.3) + ')';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(st.x, st.y, 34 + pulse * 4, 0, TAU);
            ctx.stroke();
            }
            ctx.font = '800 9px ' + FONT;
            ctx.fillStyle = near ? '#7dffb0' : 'rgba(255,214,102,.75)';
            ctx.textAlign = 'center';
            ctx.fillText(st.label, st.x, st.y - 44);
            ctx.textAlign = 'left';
        }
        // crates
        for (var i = 0; i < (kind === 'warehouse' ? wh.crates.length : 0); i++) {
            var c = wh.crates[i];
            ctx.fillStyle = 'rgba(0,0,0,.4)';
            ctx.fillRect(c.x - c.w / 2 + 4, c.y - c.h / 2 + 5, c.w, c.h);
            ctx.fillStyle = '#4a3a2a';
            ctx.fillRect(c.x - c.w / 2, c.y - c.h / 2, c.w, c.h);
            ctx.strokeStyle = 'rgba(255,214,102,.22)';
            ctx.lineWidth = 2;
            ctx.strokeRect(c.x - c.w / 2 + 3, c.y - c.h / 2 + 3, c.w - 6, c.h - 6);
            ctx.beginPath();
            ctx.moveTo(c.x - c.w / 2 + 3, c.y);
            ctx.lineTo(c.x + c.w / 2 - 3, c.y);
            ctx.stroke();
        }
        // people
        for (var n = 0; n < wh.npcs.length; n++) {
            if (wh.npcs[n].kind === 'cashier' && !wh.npcs[n].alive) continue;
            drawWhNpc(wh.npcs[n]);
        }
        // friends inside the same building
        if (wh.b) drawRemoteRangePlayers(Math.round(wh.b.x) + ',' + Math.round(wh.b.y));
        // player
        drawPlayerFoot();
        if (kind === 'shooting') drawRangeFx();
        // overhead lamps
        if (kind !== 'jail') {
            for (var lx = -hw + 260; lx < hw; lx += 420) {
                for (var ly = -hh + 240; ly < hh; ly += 380) {
                    drawGlow(lx, ly, 300, '#ffe6b8', 0.07);
                }
            }
        }
    }

    function drawWhHUD() {
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        var wh = S.wh;
        if (!wh) return;
        glass(14, 14, 268, 66, 16);
        ctx.fillStyle = 'rgba(160,200,225,.55)';
        ctx.font = '800 8px ' + FONT;
        ctx.fillText('INSIDE', 30, 34);
        ctx.fillStyle = '#eaf6ff';
        ctx.font = '800 17px ' + FONT;
        ctx.fillText(wh.name, 30, 56);
        ctx.fillStyle = 'rgba(160,200,225,.6)';
        ctx.font = '700 8px ' + FONT;
        ctx.fillText(wh.subtitle || 'NO COPS · NO GUNS', 30, 70);

        // shift card
        if (S.shift) {
            var scx = W - 268, scy = 14;
            glass(scx, scy, 254, 76, 16);
            ctx.fillStyle = 'rgba(160,200,225,.6)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText('WORKING SHIFT', scx + 16, scy + 22);
            ctx.fillStyle = '#ffd166';
            ctx.font = '800 13px ' + FONT;
            ctx.fillText(S.shift.role.toUpperCase(), scx + 16, scy + 42);
            ctx.fillStyle = 'rgba(180,205,225,.75)';
            ctx.font = '700 9px ' + FONT;
            ctx.fillText('\u00a5' + S.shift.pay + ' / ' + S.shift.verb + ' · ' + Math.max(0, Math.ceil(S.shift.left)) + 's', scx + 16, scy + 58);
            ctx.textAlign = 'right';
            ctx.fillStyle = '#7dffb0';
            ctx.fillText('\u00a5' + S.shift.earned, scx + 238, scy + 42);
            ctx.textAlign = 'left';
        } else if ((wh.kind === 'apartment' || wh.kind === 'house') && !S.home) {
            var hcx = W - 268, hcy = 14;
            glass(hcx, hcy, 254, 62, 16);
            ctx.fillStyle = 'rgba(160,200,225,.6)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText('FOR SALE', hcx + 16, hcy + 22);
            ctx.fillStyle = '#ffd166';
            ctx.font = '800 14px ' + FONT;
            ctx.fillText('\u00a5' + wh.homePrice.toLocaleString(), hcx + 16, hcy + 42);
        }

        if (S.heist && wh.kind === 'bank') {
            var bh = S.heist;
            var bhw = Math.min(300, W - 40), bhx = W / 2 - bhw / 2, bhy = 14;
            glass(bhx, bhy, bhw, 72, 16);
            ctx.fillStyle = 'rgba(160,200,225,.6)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText('HEIST \u00b7 ' + (bh.target ? bh.target.interior : 'KESSLER BANK'), bhx + 16, bhy + 20);
            ctx.fillStyle = bh.stage === 'grab' ? '#7dffb0' : (bh.stage === 'escape' ? '#a8ffcb' : '#ff9d5c');
            ctx.font = '800 13px ' + FONT;
            if (bh.stage === 'vault') ctx.fillText('Drill the vault', bhx + 16, bhy + 42);
            else if (bh.stage === 'drill') ctx.fillText('Drilling \u00b7 ' + Math.floor(100 * bh.drillT / (bh.drill || HEIST_DRILL_TIME)) + '%', bhx + 16, bhy + 42);
            else if (bh.stage === 'grab') ctx.fillText('Grab the yen', bhx + 16, bhy + 42);
            else ctx.fillText('Loot secured \u00b7 leave', bhx + 16, bhy + 42);
            var bp = bh.stage === 'drill' ? clamp(bh.drillT / (bh.drill || HEIST_DRILL_TIME), 0, 1) : (bh.stage === 'vault' ? 0 : 1);
            ctx.fillStyle = 'rgba(255,255,255,.1)';
            roundPath(ctx, bhx + 16, bhy + 54, bhw - 32, 6, 3);
            ctx.fill();
            ctx.fillStyle = bh.stage === 'grab' || bh.stage === 'escape' ? '#7dffb0' : '#ff9d5c';
            roundPath(ctx, bhx + 16, bhy + 54, Math.max(2, (bhw - 32) * bp), 6, 3);
            ctx.fill();
        }

        // jail sentence
        if (S.jailed) {
            var jcx = W / 2 - 95, jcy = 14;
            glass(jcx, jcy, 190, 54, 14);
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(160,200,225,.65)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText('SENTENCE', W / 2, jcy + 20);
            ctx.fillStyle = '#ffd166';
            ctx.font = '800 20px ' + FONT;
            ctx.fillText(Math.max(0, Math.ceil(S.jailT)) + 's', W / 2, jcy + 44);
            ctx.textAlign = 'left';
        }

        // job card
        if (S.whJob) {
            var jx = W - 268, jy = 14;
            glass(jx, jy, 254, S.whJob.done ? 62 : 86, 16);
            ctx.fillStyle = 'rgba(160,200,225,.55)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText(S.whJob.done ? 'JOB DONE' : 'JOB', jx + 16, jy + 22);
            ctx.fillStyle = S.whJob.done ? '#7dffb0' : '#ffd166';
            ctx.font = '800 13px ' + FONT;
            ctx.fillText(S.whJob.done ? 'Paid \u00a5' + S.whJob.reward : 'Steal a ' + S.whJob.colorName + ' car', jx + 16, jy + 42);
            if (!S.whJob.done) {
                ctx.fillStyle = 'rgba(180,205,225,.7)';
                ctx.font = '700 9px ' + FONT;
                ctx.fillText('Park it outside · \u00a5' + S.whJob.reward, jx + 16, jy + 58);
                if (S.whJob.timed) {
                    ctx.fillStyle = S.whJob.timer < 20 ? '#ff6f91' : '#ffd166';
                    ctx.textAlign = 'right';
                    ctx.fillText(Math.ceil(S.whJob.timer) + 's', jx + 238, jy + 42);
                    ctx.textAlign = 'left';
                }
                ctx.fillStyle = S.whJob.color;
                roundPath(ctx, jx + 16, jy + 66, 26, 12, 4);
                ctx.fill();
            }
        }

        // dialogue
        if (S.talk) {
            var bw = Math.min(620, W - 80);
            var bx = (W - bw) / 2;
            var by = H - 132;
            glass(bx, by, bw, 86, 18);
            ctx.fillStyle = '#7dffb0';
            ctx.font = '800 9px ' + FONT;
            ctx.fillText(S.talk.name.toUpperCase(), bx + 22, by + 26);
            ctx.fillStyle = '#eaf6ff';
            ctx.font = '700 13px ' + FONT;
            wrapText(S.talk.line, bx + 22, by + 48, bw - 44, 17);
        }

        // heat follows you inside and burns off while you hide out
        var whHeatY = H - (W < 760 ? 198 : 92);
        drawHeatBox(16, whHeatY, 208, 60);
        if (S.wanted > 0.05) {
            ctx.font = '800 10px ' + FONT;
            var ctxt = 'COOLING OFF';
            var cwid = ctx.measureText(ctxt).width + 34;
            glass(16, whHeatY - 40, cwid, 30, 15);
            ctx.fillStyle = '#7dffb0';
            ctx.textAlign = 'center';
            ctx.fillText(ctxt, 16 + cwid / 2, whHeatY - 20);
            ctx.textAlign = 'left';
        }

        // interaction prompt
        var npc = nearestWhNpc();
        var stn = nearestStation();
        var prompt = null;
        if (nearWhDoor()) prompt = (wh.kind === 'jail' && S.jailed && S.jailT > 0) ? 'CELL LOCKED · ' + Math.ceil(S.jailT) + 's' : 'E · leave';
        else if (stn) prompt = 'E · ' + stn.label;
        else if (npc) prompt = 'E · talk to ' + npc.name;
        if (prompt) {
            ctx.font = '800 10px ' + FONT;
            var pw = ctx.measureText(prompt).width + 34;
            var px = (W - pw) / 2;
            glass(px, H - 46, pw, 30, 15);
            ctx.fillStyle = '#7dffb0';
            ctx.textAlign = 'center';
            ctx.fillText(prompt, W / 2, H - 27);
            ctx.textAlign = 'left';
        }
    }

    function wrapText(text, x, y, maxWidth, lineHeight) {
        var words = String(text).split(' ');
        var line = '';
        for (var i = 0; i < words.length; i++) {
            var test = line ? line + ' ' + words[i] : words[i];
            if (ctx.measureText(test).width > maxWidth && line) {
                ctx.fillText(line, x, y);
                line = words[i];
                y += lineHeight;
            } else {
                line = test;
            }
        }
        if (line) ctx.fillText(line, x, y);
    }

    function updateCars(dt) {
        for (var i = 0; i < S.cars.length; i++) {
            var car = S.cars[i];
            if (car.hitCd > 0) car.hitCd -= dt;
            if (car.hitT > 0) car.hitT = Math.max(0, car.hitT - dt);
            if (car.hitShake > 0) car.hitShake = Math.max(0, car.hitShake - dt * 1.8);
            if (!car.dead && !car.remove && !car.heli && car.health != null) {
                var _maxCarHp = carHealth(car.style) || 140;
                var _carHpFrac = car.health / _maxCarHp;
                if (car.hitT > 0 || _carHpFrac < 0.45) {
                    if (Math.random() < dt * (car.hitT > 0 ? 20 : (_carHpFrac < 0.2 ? 13 : 4.5))) {
                        var _smx = car.x - Math.cos(car.angle || 0) * (car.w || 46) * 0.34 + rnd(-4, 4);
                        var _smy = car.y - Math.sin(car.angle || 0) * (car.w || 46) * 0.34 + rnd(-4, 4);
                        part(_smx, _smy, rnd(-10, 10), rnd(-26, -7), rnd(0.55, 1.3), rnd(4, 9), '#7a8088', 'smoke');
                    }
                }
                if (_carHpFrac < 0.18 && Math.random() < dt * 9) {
                    var _ffx = car.x + Math.cos(car.angle || 0) * (car.w || 46) * 0.22 + rnd(-5, 5);
                    var _ffy = car.y + Math.sin(car.angle || 0) * (car.w || 46) * 0.22 + rnd(-4, 4);
                    part(_ffx, _ffy, rnd(-16, 16), rnd(-34, -10), rnd(0.3, 0.6), rnd(4, 8), '#ff8a3d', 'fire');
                }
            }
            if (car.av) {
                car.angle += car.av * dt;
                car.av *= Math.max(0, 1 - 2.2 * dt);
                if (Math.abs(car.av) < 0.01) car.av = 0;
            }
            // any unoccupied AI car stuck in place for 10 s is swapped for a moving one
            if (!car.dead && !car.remove && car.driver === 'ai' && car !== S.player.car && !car.boat) {
                var moving = Math.abs(car.speed || 0) > 10 || len(car.vx || 0, car.vy || 0) > 10;
                car.idleT = moving ? 0 : (car.idleT || 0) + dt;
                if (car.idleT >= 10) respawnIdleCar(car);
            } else {
                car.idleT = 0;
            }
            if (car.remove) car.removed = true;
            if (car.dead) {
                car.vx *= Math.max(0, 1 - 3 * dt);
                car.vy *= Math.max(0, 1 - 3 * dt);
                if (Math.random() < dt * 3) {
                    part(car.x + rnd(-12, 12), car.y + rnd(-10, 10), rnd(-8, 8), rnd(-26, -8), rnd(0.5, 1.2), rnd(5, 11), '#2c3038', 'smoke');
                }
            }
        }
        if (S.cars.length > 70) {
            S.cars = S.cars.filter(function (c) { return !c.removed || c === S.player.car; });
        }
    }

    function collideCars() {
        var car = S.player.car;
        if (!car || car.heli) return; // choppers fly past traffic
        if (S.taxi && S.taxi.state === 'riding') return;
        if (S.ambulance && S.ambulance.state === 'riding') return;
        for (var i = 0; i < S.cars.length; i++) {
            var other = S.cars[i];
            if (other === car || other.dead || other.removed) continue;
            var dx = other.x - car.x, dy = other.y - car.y;
            var d = len(dx, dy);
            if (d > 42) continue;
            if (d < 1) { dx = 1; dy = 0; d = 1; }
            var nx = dx / d, ny = dy / d;
            var overlap = 40 - d;
            car.x -= nx * overlap * 0.55;
            car.y -= ny * overlap * 0.55;
            other.x += nx * overlap * 0.45;
            other.y += ny * overlap * 0.45;
            var rel = len(car.vx - other.vx, car.vy - other.vy);
            if (car.hitCd <= 0) {
                car.hitCd = 0.2;
                if (rel > 55) {
                    var _cmx = (car.x + other.x) / 2, _cmy = (car.y + other.y) / 2;
                    damageCar(car, rel * 0.016, _cmx, _cmy);
                    other.playerHit = true;
                    damageCar(other, rel * 0.026, _cmx, _cmy);
                    if (rel > 130 && sound.crashCd <= 0) {
                        playSfx('crash', clamp(rel / 620, 0.18, 0.7), rnd(0.82, 1.08), 0.55);
                        sound.crashCd = 0.3;
                    }
                    for (var s = 0; s < 6; s++) {
                        part((car.x + other.x) / 2, (car.y + other.y) / 2, rnd(-120, 120), rnd(-120, 120), rnd(0.12, 0.3), rnd(1, 2.4), '#ffe6a8', 'spark');
                    }
                }
                if (other.kind === 'police') crime(0.05, 'ramming a police car');
            }
            var vn = (car.vx - other.vx) * nx + (car.vy - other.vy) * ny;
            if (vn > 0) {
                var m1 = carMass(car), m2 = carMass(other);
                var e = 0.45;
                var j = -(1 + e) * vn / (1 / m1 + 1 / m2);
                car.vx += (j * nx) / m1;
                car.vy += (j * ny) / m1;
                other.vx -= (j * nx) / m2;
                other.vy -= (j * ny) / m2;
                // friction: reduce tangential slippage
                var tx = -ny, ty = nx;
                var vt = (car.vx - other.vx) * tx + (car.vy - other.vy) * ty;
                var jt = -vt / (1 / m1 + 1 / m2);
                car.vx += (jt * tx) / m1;
                car.vy += (jt * ty) / m1;
                other.vx -= (jt * tx) / m2;
                other.vy -= (jt * ty) / m2;
                // head-on vs side impact
                var dot = Math.abs(nx * Math.cos(car.angle) + ny * Math.sin(car.angle));
                if (dot > 0.7) {
                    // head-on: stop forward motion
                    car.vx *= 0.25; car.vy *= 0.25;
                    other.vx *= 0.25; other.vy *= 0.25;
                } else {
                    // side impact: spin
                    var cross = (car.x - other.x) * (car.vy - other.vy) - (car.y - other.y) * (car.vx - other.vx);
                    car.av = (car.av || 0) + cross * 0.0006;
                    other.av = (other.av || 0) - cross * 0.0005;
                }
                // visual feedback on heavy hits
                if (vn > 80) {
                    var hx = (car.x + other.x) / 2, hy = (car.y + other.y) / 2;
                    var n = Math.min(14, Math.floor(vn / 18));
                    for (var g = 0; g < n; g++) {
                        part(hx + rnd(-10, 10), hy + rnd(-10, 10), rnd(-180, 180), rnd(-180, 180), rnd(0.15, 0.45), rnd(1.5, 3.5), g < n / 2 ? '#dff3ff' : '#ffe6a8', g < n / 2 ? 'spark' : 'spark');
                    }
                    S.crashShake = Math.min(0.35, 0.06 + vn / 1600);
                }
            }
        }
    }

    function checkFootTraffic() {
        var p = S.player;
        if (!p || p.car || S.anim || cityMp.rideId) return;
        for (var i = 0; i < S.cars.length; i++) {
            var car = S.cars[i];
            if (car.dead || car.speed < 110) continue;
            if (car.kind !== 'traffic' && car.kind !== 'police') continue;
            if (len(car.x - p.x, car.y - p.y) < 24) {
                                                 hurtPlayer(26, car.x, car.y); vib(40);

                var nx = p.x - car.x, ny = p.y - car.y, m = len(nx, ny) || 1;
                p.x += nx / m * 28; p.y += ny / m * 28;
                toast('Watch the traffic!', '#ff9d5c');
                if (!S.godHealth && p.hp <= 0) { S.killReason = 'A car ran you down.'; gameOver(); }
                break;
            }
        }
    }

    function hurtPlayer(amount, srcX, srcY) {
        var p = S.player;
        if (!p || !(amount > 0)) return;
        if (S.anim && S.anim.type === 'arrest') return;
        if (S.godHealth) { p.hp = p.maxHp || 100; return; }
        var before = p.hp || 0;
        p.hp = Math.max(0, before - amount);
        if (p.hp >= before) return;
        var dx = 0, dy = 0;
        if (srcX != null && srcY != null) {
            dx = p.x - srcX; dy = p.y - srcY;
            var d = len(dx, dy);
            if (d > 0.001) { dx /= d; dy /= d; }
            else { dx = -Math.cos(p.angle || 0); dy = -Math.sin(p.angle || 0); }
        } else {
            var ra = (p.angle || 0) + Math.PI + rnd(-0.9, 0.9);
            dx = Math.cos(ra); dy = Math.sin(ra);
        }
        p.hurtT = Math.max(p.hurtT || 0, 0.38);
        p.hurtAng = (p.hurtAng || 0) + (Math.random() < 0.5 ? -1 : 1) * Math.min(0.55, 0.14 + amount * 0.011);
        p.hurtDirX = dx; p.hurtDirY = dy;
        if (!p.car) {
            var kb = 26 + Math.min(96, amount * 2.4);
            p.pushVx = (p.pushVx || 0) + dx * kb;
            p.pushVy = (p.pushVy || 0) + dy * kb;
        }
        S.hurtFlash = Math.min(1, (S.hurtFlash || 0) + 0.34 + Math.min(0.66, amount / 55));
        S.hurtDir = Math.atan2(dy, dx);
        S.hurtDirT = 0.85;
        S.crashShake = Math.min(0.42, Math.max(S.crashShake || 0, 0.06 + Math.min(0.22, amount / 180)));
        var kick = Math.min(18, 4 + amount * 0.45);
        S.recoilX = clamp((S.recoilX || 0) + dx * kick, -30, 30);
        S.recoilY = clamp((S.recoilY || 0) + dy * kick, -30, 30);
        var n = Math.min(12, 4 + Math.floor(amount / 10));
        var ha = Math.atan2(dy, dx);
        for (var i = 0; i < n; i++) {
            var sa = ha + rnd(-0.95, 0.95), sp = rnd(45, 185);
            part(p.x + dx * 4, p.y + dy * 4, Math.cos(sa) * sp + dx * 45, Math.sin(sa) * sp + dy * 45,
                rnd(0.22, 0.5), rnd(1.4, 3.1), '#ff4d6d', i % 3 === 0 ? 'spark' : 'blood');
        }
        var dstack = 0;
        for (var dsi = 0; dsi < S.parts.length; dsi++) {
            if (S.parts[dsi].kind === 'dmgtext' && S.parts[dsi].life > 0.55) dstack++;
        }
        S.parts.push({ x: p.x + rnd(-6, 6), y: p.y - 24 - Math.min(3, dstack) * 17, vx: rnd(-10, 10), vy: -54, life: 0.95, max: 0.95, size: 1, color: amount >= 20 ? '#ff5c6c' : '#ffb0bb', kind: 'dmgtext', text: '-' + Math.round(amount) });
        if (p.car) p.car.hitT = Math.max(p.car.hitT || 0, 0.28);
        S.saveT = 0.1;
    }

    function damageCar(car, amount, hitX, hitY) {
        if (!car || car.dead) return;
        if (S.godHealth && car === S.player.car) { car.health = car.health || 9999; if (car.health < 9999) car.health = 9999; return; }
        amount = Math.max(0, amount);
        car.health -= amount;
        if (amount > 0) {
            car.hitT = Math.max(car.hitT || 0, 0.26);
            car.hitShake = Math.max(car.hitShake || 0, Math.min(0.28, 0.08 + amount * 0.004));
            car.hitSeed = Math.random();
            if (hitX != null && hitY != null) {
                var hdx = hitX - car.x, hdy = hitY - car.y;
                var ca = Math.cos(car.angle || 0), sa2 = Math.sin(car.angle || 0);
                car.hitLx = clamp(hdx * ca + hdy * sa2, -(car.w || 46) * 0.5, (car.w || 46) * 0.5);
                car.hitLy = clamp(-hdx * sa2 + hdy * ca, -(car.h || 24) * 0.5, (car.h || 24) * 0.5);
            } else {
                car.hitLx = rnd(-(car.w || 46) * 0.3, (car.w || 46) * 0.3);
                car.hitLy = rnd(-(car.h || 24) * 0.3, (car.h || 24) * 0.3);
            }
            car.dents = car.dents || [];
            if (car.dents.length < 8) car.dents.push({ x: car.hitLx, y: car.hitLy, s: rnd(2.2, 4.2) });
        }
        if (car.health <= 0) explodeCar(car);
    }

    function explodeCar(car) {
        if (car.dead) return;
        car.dead = true;
        car.health = 0;
        car.kind = car === S.player.car ? 'wreck' : 'wreck';
        car.driver = 'none';
        car.vx = car.vy = 0;
        S.crashShake = Math.min(0.55, Math.max(S.crashShake || 0, 0.34));
        part(car.x, car.y, 0, 0, 0.45, 10, '#ffd166', 'shock');
        part(car.x, car.y, 0, 0, 0.32, 5, '#fff2cf', 'shock');
        for (var i = 0; i < 38; i++) {
            part(car.x + rnd(-18, 18), car.y + rnd(-14, 14), rnd(-230, 230), rnd(-230, 230),
                rnd(0.25, 1), rnd(4, 13), i < 8 ? '#fff2c4' : (i < 22 ? '#ff8a3d' : (i < 30 ? '#4a4f57' : '#2a2e35')), i < 22 ? 'fire' : 'smoke');
        }
        for (var gs = 0; gs < 10; gs++) part(car.x + rnd(-10, 10), car.y + rnd(-8, 8), rnd(-260, 260), rnd(-260, 260), rnd(0.3, 0.7), rnd(1, 2.5), '#dff3ff', 'spark');
        for (var ec = 0; ec < S.cars.length; ec++) {
            var eo = S.cars[ec];
            if (!eo || eo === car || eo.dead || eo.removed) continue;
            var edx = eo.x - car.x, edy = eo.y - car.y, ed = len(edx, edy);
            if (ed > 0.1 && ed < 130) {
                var ef = 1 - ed / 130;
                eo.vx = (eo.vx || 0) + edx / ed * 150 * ef;
                eo.vy = (eo.vy || 0) + edy / ed * 150 * ef;
                eo.av = (eo.av || 0) + (edx > 0 ? 1 : -1) * 1.8 * ef;
                eo.hitT = Math.max(eo.hitT || 0, 0.22);
            }
        }
        if (S.player.car === car) {
            S.player.car = null;
            S.player.x = car.x - Math.sin(car.angle) * 32;
            S.player.y = car.y + Math.cos(car.angle) * 32;
            var fixed = pushCircle(S.player.x, S.player.y, 11);
            S.player.x = fixed.x; S.player.y = fixed.y;
                                     hurtPlayer(34, car.x, car.y); vib(60);

            toast('Your car is wrecked', '#ff6f91');
            if (!S.godHealth && S.player.hp <= 0) { S.killReason = S.drunk ? 'Driving under the influence.' : 'Your car blew up with you in it.'; gameOver(); }
        }
        if (car.police && car.playerHit) crime(0.25, 'destroying a police car');
    }

    function knockPed(ped, shot, hitVx, hitVy) {
        if (!ped || ped.state === 'down' || ped.state === 'thrown') return;
        ped.state = 'thrown';
        ped.dead = true;
        if (ped.roadRage) { ped.roadRage = false; if (S.roadRagePed === ped) S.roadRagePed = null; }
        ped.down = 6;
        var hv = len(hitVx || 0, hitVy || 0);
        if (hv < 0.001) { hitVx = ped.x - playerX(); hitVy = ped.y - playerY(); hv = len(hitVx, hitVy) || 1; }
        var hsp = shot ? 170 : clamp(210 + hv * 0.24, 230, 460);
        ped.vx = (hitVx / hv) * hsp + rnd(-30, 30);
        ped.vy = (hitVy / hv) * hsp + rnd(-30, 30);
        ped.spin = shot ? rnd(-11, 11) : (Math.random() < 0.5 ? -1 : 1) * clamp(8 + hv * 0.014, 8, 15) + rnd(-2, 2);
        ped.angle = Math.atan2(ped.vy, ped.vx) + rnd(-0.35, 0.35);
        ped.z = 0;
        ped.vz = shot ? 155 : clamp(190 + hv * 0.26, 200, 350);
        ped.airT = 0;
        ped.bounce = shot ? 0 : 1;
        ped.landT = 0;
        ped.throwT = 0;
        var _ux = hitVx / hv, _uy = hitVy / hv;
        for (var bi = 0; bi < 9; bi++) {
            var _spread = bi < 5 ? 1.1 : 0.45;
            part(ped.x + rnd(-4, 4), ped.y + rnd(-4, 4), _ux * rnd(40, 150) + rnd(-110, 110) * _spread, _uy * rnd(40, 150) + rnd(-110, 110) * _spread, rnd(0.22, 0.55), rnd(1.2, 2.8), bi % 3 === 0 ? '#ff4d6d' : (bi % 3 === 1 ? '#ffb0bb' : '#ffd166'), bi % 3 === 0 ? 'blood' : 'spark');
        }
        for (var di = 0; di < 5; di++) part(ped.x + rnd(-8, 8), ped.y + rnd(-8, 8), _ux * rnd(-30, 90) + rnd(-60, 60), _uy * rnd(-30, 90) + rnd(-60, 60), rnd(0.28, 0.48), rnd(1.4, 3), '#d8d3ca', 'smoke');
        part(ped.x, ped.y, 0, 0, 0.22, shot ? 4 : 6, shot ? '#ffe7b0' : '#fff4dc', 'shock');
        dispatchPedAmbulance(ped);
        crime(shot ? 1.1 : 0.85, shot ? 'shooting people' : 'attacking people');
        // camera zooms in slightly on the kill, then back (desktop only)
        if (!cityIsMobile()) {
            S.cam.killZoomT = 0.2;
            S.cam.zoom = clamp(Math.min(W / 1180, H / 760), 0.6, 1.35) * 1.5 * 1.25;
            S.cam.killCamT = 5;
            S.cam.killX = ped.x;
            S.cam.killY = ped.y;
        }
        // npc drops a bag with cash that you can pick up
        var amt = 10000 + Math.floor(Math.random() * 25001);
        S.pickups.push({ x: ped.x, y: ped.y, kind: 'bag', t: 0, cash: amt, drop: true });
        for (var i = 0; i < 5; i++) {
            part(ped.x, ped.y, rnd(-80, 80), rnd(-80, 80), rnd(0.2, 0.5), rnd(1, 3), '#ffd166', 'spark');
        }
    }

    /* ------------------------- peds ------------------------- */

    function scarePeds(x, y, radius) {
        for (var i = 0; i < S.peds.length; i++) {
            var ped = S.peds[i];
            if (ped.state === 'down') continue;
            if (len(ped.x - x, ped.y - y) < radius) {
                ped.flee = rnd(2.5, 5);
                ped.free = true;
                ped.fleeX = x; ped.fleeY = y;
            }
        }
    }

    function updatePeds(dt) {
        var p = S.player;
        var _slowPed = ((S._slowFrame || 0) % 6) === 0;
        var _pxP = playerX(), _pyP = playerY();
        var _viewRP = Math.max(W, H) / (S.cam.zoom || 1) * 0.75 + 400;
        for (var i = 0; i < S.peds.length; i++) {
            var ped = S.peds[i];
            if (len(ped.x - _pxP, ped.y - _pyP) > _viewRP && !_slowPed) continue;
            if (S.tornado) {
                var _tn = S.tornado;
                var _cx = _tn.x, _cy = _tn.y, _R = _tn.radius || 3000;
                var _dx = _cx - ped.x, _dy = _cy - ped.y, _d = len(_dx, _dy);
                if (_d < _R) {
                    if (_d < 50) { S.peds.splice(i, 1); i--; continue; }
                    var _nx = _dx / (_d || 1), _ny = _dy / (_d || 1);
                    var _age = S.time - _tn.start;
                    var _efpd = (_tn.ef != null) ? _tn.ef : 4;
                    var _pullBase = (800 + _efpd * 150) * (0.6 + Math.min(1, _age / Math.max(0.1, _tn.dur)) * 0.4);
                    var _force = _pullBase * (1 - _d / _R);
                    ped.vx = ((ped.vx || 0) * 0.96) + _nx * _force * dt;
                    ped.vy = ((ped.vy || 0) * 0.96) + _ny * _force * dt;
                    ped.x += ped.vx * dt; ped.y += ped.vy * dt;
                    var _fr = pushCircle(ped.x, ped.y, 7);
                    ped.x = _fr.x; ped.y = _fr.y;
                    ped.anim += dt * 7;
                    ped.angle = Math.atan2(ped.vy, ped.vx) + Math.sin(S.time * 6 + ped.x * 0.1) * 0.8;
                    continue;
                }
            }
            if (ped.state === 'thrown') {
                ped.airT = (ped.airT || 0) + dt;
                if (ped.z == null) ped.z = 0;
                if (ped.vz == null) ped.vz = 0;
                ped.vz -= 760 * dt;
                ped.z += ped.vz * dt;
                ped.x += ped.vx * dt;
                ped.y += ped.vy * dt;
                var _drag = ped.z > 0 ? 1.15 : 4.6;
                var _damp = Math.max(0, 1 - _drag * dt);
                ped.vx *= _damp; ped.vy *= _damp;
                ped.angle += (ped.spin || 0) * dt;
                ped.spin = (ped.spin || 0) * Math.max(0, 1 - 0.9 * dt);
                if (ped.z <= 0 && ped.vz <= 0) {
                    ped.z = 0;
                    if ((ped.bounce || 0) > 0 && Math.abs(ped.vz) > 75) {
                        ped.bounce--;
                        ped.vz = -ped.vz * 0.36;
                        ped.spin *= 0.62;
                        ped.vx *= 0.68; ped.vy *= 0.68;
                        var _bf = pushCircle(ped.x, ped.y, 7);
                        ped.x = _bf.x; ped.y = _bf.y;
                        for (var _bd = 0; _bd < 5; _bd++) part(ped.x + rnd(-7, 7), ped.y + rnd(-7, 7), rnd(-75, 75), rnd(-75, 75), rnd(0.2, 0.4), rnd(1, 2.4), '#d8d3ca', 'smoke');
                    } else {
                        ped.vz = 0;
                        ped.spin = 0;
                        var _lf = pushCircle(ped.x, ped.y, 7);
                        ped.x = _lf.x; ped.y = _lf.y;
                        ped.state = 'down';
                        ped.down = 5;
                        ped.landT = 0.26;
                        for (var ts = 0; ts < 4; ts++) part(ped.x + rnd(-7, 7), ped.y + rnd(-7, 7), rnd(-85, 85), rnd(-85, 85), rnd(0.18, 0.38), rnd(1, 2.2), '#e6e2d8', 'smoke');
                    }
                }
                if (ped.airT > 3.5) {
                    var _sf = pushCircle(ped.x, ped.y, 7);
                    ped.x = _sf.x; ped.y = _sf.y;
                    ped.state = 'down'; ped.down = 5; ped.z = 0; ped.vz = 0; ped.spin = 0; ped.landT = 0.26;
                }
                continue;
            }
            if (ped.state === 'down') {
                if (ped.landT > 0) ped.landT = Math.max(0, ped.landT - dt);
                if (ped.dead) continue;
                ped.down -= dt;
                if (ped.down <= 0) {
                    ped.state = 'walk'; ped.free = false;
                    var blk = safePedBlock(playerX(), playerY());
                    ped.bi = blk.i;
                    ped.bj = blk.j;
                    ped.s = Math.random() * (HALF - 12) * 8;
                    ped.dir = Math.random() < 0.5 ? 1 : -1;
                }
                continue;
            }
            // MP world sync: ease toward the host's broadcast position (every 0.5s)
            if (ped.sync && ped.tx != null) {
                var pk2 = Math.min(1, dt * 5);
                ped.x += (ped.tx - ped.x) * pk2;
                ped.y += (ped.ty - ped.y) * pk2;
                if (Math.abs(ped.tx - ped.x) < 3 && Math.abs(ped.ty - ped.y) < 3) ped.sync = false;
                continue;
            }
            // earthquake: pedestrians sometimes stumble and fall
            var qe3 = Math.min(quakeEnv(), 2.2);
            if (qe3 > 0.25 && ped.state === 'walk' && Math.random() < dt * 0.10 * qe3) {
                ped.state = 'down'; ped.down = 1.6 + Math.random() * 2.6;
                continue;
            }
            ped.anim += dt * (ped.flee > 0 ? 15 : (ped.scooter ? 3 : 7));
            if (ped.flee > 0) {
                ped.flee -= dt;
                var ax = ped.x - (ped.fleeX || p.x), ay = ped.y - (ped.fleeY || p.y);
                var m = len(ax, ay) || 1;
                ped.angle = Math.atan2(ay / m, ax / m);
                ped.x += Math.cos(ped.angle) * 120 * dt;
                ped.y += Math.sin(ped.angle) * 120 * dt;
                var fr = pushCircle(ped.x, ped.y, 7);
                ped.x = fr.x; ped.y = fr.y;
            } else if (ped.free) {
                if (Math.random() < dt * 0.7) ped.angle += rnd(-1.4, 1.4);
                ped.x += Math.cos(ped.angle) * ped.speed * 0.7 * dt;
                ped.y += Math.sin(ped.angle) * ped.speed * 0.7 * dt;
                var ff = pushCircle(ped.x, ped.y, 7);
                ped.x = ff.x; ped.y = ff.y;
            } else if (ped.cross) {
                // mid-road: walk straight to the far sidewalk
                var c = ped.cross, cdx = c.tx - ped.x, cdy = c.ty - ped.y, cd = len(cdx, cdy) || 1;
                var csp = ped.speed * 1.15;
                ped.angle = Math.atan2(cdy, cdx);
                if (cd <= csp * dt + 2) {
                    ped.x = c.tx; ped.y = c.ty; ped.cross = null;
                    // adopt the block on the far side and resume the perimeter walk there
                    var nbi = clamp(Math.round(ped.x / CELL), -GRID, GRID);
                    var nbj = clamp(Math.round(ped.y / CELL), -GRID, GRID);
                    var hh = HALF - 12;
                    var ox = ped.x - nbi * CELL, oy = ped.y - nbj * CELL;
                    ped.bi = nbi; ped.bj = nbj;
                    ped.s = (ox > 0 ? (oy < 0 ? 2 * hh : 4 * hh) : (oy < 0 ? 0 : 6 * hh));
                } else {
                    ped.x += cdx / cd * csp * dt;
                    ped.y += cdy / cd * csp * dt;
                }
            } else {
                var h3 = HALF - 12, per3 = h3 * 8;
                var sPrev = ((ped.s % per3) + per3) % per3;
                ped.s += ped.dir * ped.speed * dt;
                var pt = pedPoint(ped);
                ped.x = pt.x; ped.y = pt.y;
                ped.angle = pt.a + (ped.dir < 0 ? Math.PI : 0);
                // reaching a corner: 55% chance to cross straight over the road ahead
                var ePrev = Math.floor(sPrev / (2 * h3));
                var eNew = Math.floor((((ped.s % per3) + per3) % per3) / (2 * h3));
                if (eNew !== ePrev && Math.random() < 0.55) {
                    var ctx2 = ped.x + Math.cos(ped.angle) * (CELL - 2 * h3);
                    var cty = ped.y + Math.sin(ped.angle) * (CELL - 2 * h3);
                    if (!onBeltway(ctx2, cty) && isLandPos(ctx2, cty)) ped.cross = { tx: ctx2, ty: cty };
                } else if (Math.random() < dt * 0.07) {
                    // mid-side jaywalk: step straight off the kerb and across the road
                    var ocx = ped.bi * CELL, ocy = ped.bj * CELL;
                    var ox2 = ped.x - ocx, oy2 = ped.y - ocy;
                    var om = len(ox2, oy2) || 1;
                    var jx = ped.x + ox2 / om * (CELL - 2 * h3), jy = ped.y + oy2 / om * (CELL - 2 * h3);
                    if (!onBeltway(jx, jy) && isLandPos(jx, jy)) ped.cross = { tx: jx, ty: jy };
                }
            }
            ped.x = clamp(ped.x, WORLD_MIN, WORLD_MAX);
            ped.y = clamp(ped.y, WORLD_MIN, WORLD_MAX);
            if (!ped.cross && (onBeltway(ped.x, ped.y) || !isLandPos(ped.x, ped.y) || distToPlayer(ped.x, ped.y) > 2500)) {
                ped.free = false;
                var blk2 = safePedBlock(playerX(), playerY());
                ped.bi = blk2.i;
                ped.bj = blk2.j;
                ped.s = Math.random() * (HALF - 12) * 8;
                ped.dir = Math.random() < 0.5 ? 1 : -1;
                var pt2 = pedPoint(ped);
                ped.x = pt2.x; ped.y = pt2.y;
            }
        }
    }

    /* ------------------------- bullets ------------------------- */

    function spawnBullet(x, y, angle, speed, from, isShell) {
        var shell = from === 'tank' || !!isShell;
        S.bullets.push({
            x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
            life: shell ? 2.4 : 1.5, from: from, shell: shell
        });
    }

    function updateBullets(dt) {
        for (var i = S.bullets.length - 1; i >= 0; i--) {
            var b = S.bullets[i];
            b.life -= dt;
            if (b.life <= 0) { S.bullets.splice(i, 1); continue; }
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            var hit = false;
            // world
            if (pointInBuilding(b.x, b.y)) {
                var sparks = b.shell ? 12 : 4;
                for (var s = 0; s < sparks; s++) part(b.x, b.y, rnd(-120, 120), rnd(-120, 120), rnd(0.1, 0.3), rnd(1, b.shell ? 4 : 2), b.shell ? '#ffb347' : '#d8dde5', b.shell && s < 4 ? 'fire' : 'spark');
                if (b.shell) playSfx('crash', 0.38, 1.1, 0.42);
                hit = true;
            }
            if (!hit && b.from === 'player' && S.footCops.length) {
                for (var fc = 0; fc < S.footCops.length; fc++) {
                    var officer = S.footCops[fc];
                    if (len(officer.x - b.x, officer.y - b.y) < 14) {
                        officer.hp -= 34;
                        for (var fs = 0; fs < 4; fs++) {
                            part(b.x, b.y, rnd(-90, 90), rnd(-90, 90), rnd(0.1, 0.3), rnd(1, 2.6), '#ffd166', 'spark');
                        }
                        if (officer.hp <= 0) {
                            S.footCops.splice(fc, 1);
                            crime(0.5, 'shooting at police');
                        }
                        hit = true;
                        break;
                    }
                }
            }
            // another player's police — shooting them helps that player lose heat
            if (!hit && b.from === 'player' && cityMp.active) {
                var ownerIds = Object.keys(cityMp.remotes);
                for (var oi = 0; oi < ownerIds.length && !hit; oi++) {
                    var orr = cityMp.remotes[ownerIds[oi]];
                    if (!orr || orr.mode !== 'city' || !orr.units || !orr.units.length) continue;
                    for (var ru = 0; ru < orr.units.length; ru++) {
                        var ru2 = orr.units[ru];
                        if (!ru2 || ru2.t === 'heli') continue;
                        var rad = ru2.t === 'tank' ? 34 : (ru2.t === 'foot' ? 15 : 24);
                        if (len(ru2.x - b.x, ru2.y - b.y) > rad) continue;
                        var dmg = b.shell ? 60 : 16;
                        if (cityMpDamageRemoteUnit(ownerIds[oi], ru2, dmg)) {
                            for (var rs = 0; rs < 5; rs++) {
                                part(b.x, b.y, rnd(-120, 120), rnd(-120, 120), rnd(0.1, 0.3), rnd(1, 2.4), '#9feaff', 'spark');
                            }
                        }
                        hit = true;
                        break;
                    }
                }
            }
            if (!hit && b.from === 'player') {
                for (var j = 0; j < S.peds.length; j++) {
                    var ped = S.peds[j];
                    if (ped.state !== 'down' && ped.state !== 'thrown' && len(ped.x - b.x, ped.y - b.y) < 13) { knockPed(ped, true, b.vx, b.vy); hit = true; break; }
                }
            }
            // gas station interior: cashier, vending machines, alert
            if (!hit && S.scene === 'wh' && S.wh && S.wh.kind === 'gasstation') {
                var whg = S.wh;
                if (whg.cashier && whg.cashier.alive && len(whg.cashier.x - b.x, whg.cashier.y - b.y) < 14) {
                    whg.cashier.alive = false;
                    whg.cashier.hp = 0;
                    crime(0.5, 'shooting a cashier');
                    toast('Cashier down \u00b7 register unlocked', '#ff9aa8');
                    for (var gs = 0; gs < 6; gs++) part(b.x, b.y, rnd(-90, 90), rnd(-90, 90), rnd(0.2, 0.45), rnd(1, 3), '#ff9d5c', 'spark');
                    playSfx('gun', 0.4, 1.2, 0.3);
                    hit = true;
                }
                if (!hit) {
                    for (var gvm = 0; gvm < (whg.vending || []).length; gvm++) {
                        var gv = whg.vending[gvm];
                        if (gv.smashed) continue;
                        if (len(gv.x - b.x, gv.y - b.y) < 22) {
                            gv.smashed = true;
                            var gloot = y(10 + Math.floor(Math.random() * 31));
                            if (b.from === 'player') {
                                S.player.cash += gloot;
                                crime(0.3, 'smashing a vending machine');
                                toast('Smashed the vending machine \u00b7 +\u00a5' + gloot + ' \u00b7 HEAT +', '#ff9d5c');
                            }
                            for (var gvs = 0; gvs < 6; gvs++) part(gv.x, gv.y, rnd(-90, 90), rnd(-90, 90), rnd(0.2, 0.45), rnd(1, 3), '#9fdcff', 'spark');
                            playSfx('crash', 0.4, 1.4, 0.4);
                            if (whg.cashier && whg.cashier.alive && !whg.cashier.alerted) {
                                whg.cashier.alerted = true;
                                speak(whg.cashier.name, 'Hey! What are you doing?!');
                                try { generateNpdialogue(whg.cashier, { activity: 'working the register', situation: 'urgent', message: 'Someone is shooting in my store.' }).then(function (line) { if (line) speak(whg.cashier.name, line); }); } catch (e) {}
                            }
                            hit = true;
                            break;
                        }
                    }
                }
                if (!hit && whg.cashier && whg.cashier.alive && !whg.cashier.alerted) {
                    // shooting something else (walls/counter) alerts the cashier
                    whg.cashier.alerted = true;
                    speak(whg.cashier.name, 'I am calling the police!');
                    try { generateNpdialogue(whg.cashier, { activity: 'working the register', situation: 'urgent', message: 'Someone fired a gun in my store.' }).then(function (line) { if (line) speak(whg.cashier.name, line); }); } catch (e) {}
                }
            }
            // bullets smash vending machines: loose change + heat
            if (!hit) {
                for (var v = 0; v < S.props.length; v++) {
                    var vp = S.props[v];
                    if (vp.kind !== 'vending' || vp.smashed) continue;
                    if (len(vp.x - b.x, vp.y - b.y) < 20) {
                        vp.smashed = true;
                        var loot = y(10 + Math.floor(Math.random() * 31));
                        if (b.from === 'player') {
                            S.player.cash += loot;
                            crime(0.3, 'smashing a vending machine');
                            toast('Smashed the vending machine \u00b7 +\u00a5' + loot + ' \u00b7 HEAT +', '#ff9d5c');
                        }
                        for (var vs = 0; vs < 6; vs++) part(vp.x, vp.y, rnd(-90, 90), rnd(-90, 90), rnd(0.2, 0.45), rnd(1, 3), '#9fdcff', 'spark');
                        playSfx('crash', 0.4, 1.4, 0.4);
                        hit = true;
                        break;
                    }
                }
            }
            if (!hit) {
                for (var k = 0; k < S.cars.length; k++) {
                    var car = S.cars[k];
                    if (car.dead || car === S.player.car) continue;
                    if (b.from !== 'player' && (car.kind === 'police' || car.tank)) continue;
                    if (len(car.x - b.x, car.y - b.y) < (b.shell ? 31 : 21)) {
                        if (b.from === 'player') car.playerHit = true;
                        damageCar(car, b.from === 'player' ? (b.shell ? 34 : 15) : (b.shell ? 75 : 7), b.x, b.y);
                        if (b.from === 'player' && (car.kind === 'police' || car.tank)) crime(0.35, 'shooting at police');
                        for (var s2 = 0; s2 < (b.shell ? 12 : 5); s2++) part(b.x, b.y, rnd(-130, 130), rnd(-130, 130), rnd(0.1, 0.35), rnd(1, b.shell ? 4 : 2.4), b.shell ? '#ffb347' : '#ffe6a8', b.shell && s2 < 4 ? 'fire' : 'spark');
                        if (b.shell) playSfx('crash', 0.5, 0.95, 0.5);
                        hit = true;
                        break;
                    }
                }
            }
            if (!hit) {
                var p = S.player;
                if (b.from === 'cop' || b.from === 'tank' || b.from === 'heli') {
                    var shell = b.shell;
                    var air = b.from === 'heli';
                    if (p.car && len(p.car.x - b.x, p.car.y - b.y) < (shell ? 34 : 24)) {
                        damageCar(p.car, shell ? 30 : 8, b.x, b.y);
                        hurtPlayer(shell ? 16 : 2, b.x, b.y); vib(shell ? 30 : 8);

                        if (shell) toast('Tank shell!', '#ff6f91');
                        if (!S.godHealth && p.hp <= 0) {
                            S.killReason = shell ? 'A tank shell wrecked your car.'
                                : (air ? 'The police chopper shot your car to pieces.' : 'The police shot your car to pieces.');
                            gameOver();
                        }
                        hit = true;
                    } else if (!p.car && len(p.x - b.x, p.y - b.y) < (shell ? 20 : 11)) {
                        hurtPlayer(shell ? 34 : 9, b.x, b.y); vib(shell ? 50 : 12);

                        toast(shell ? 'Tank shell!' : (air ? 'Chopper fire!' : 'Taking fire'), '#ff6f91');
                        hit = true;
                        if (!S.godHealth && p.hp <= 0) {
                            S.killReason = shell ? 'A tank shell took you out.'
                                : (air ? 'A police chopper shot you down.' : 'An officer shot you down.');
                            gameOver();
                        }
                    }
                }
            }
            if (hit) S.bullets.splice(i, 1);
        }
    }

    function rangeSegDist(px, py, ax, ay, bx, by) {
        var vx = bx - ax, vy = by - ay;
        var l2 = vx * vx + vy * vy;
        var t = l2 > 0 ? clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1) : 0;
        return len(px - (ax + vx * t), py - (ay + vy * t));
    }

    // Shooting range: bullets fly over the barrier and knock the peach targets down.
    function updateRangeBullets(dt) {
        var wh = S.wh;
        if (!wh) return;
        var hw = wh.w / 2, hh = wh.h / 2;
        for (var i = S.bullets.length - 1; i >= 0; i--) {
            var b = S.bullets[i];
            if (!b.inRange) continue;
            var px0 = b.x, py0 = b.y;
            b.life -= dt;
            if (b.life <= 0) { S.bullets.splice(i, 1); continue; }
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            var hit = false;
            if (wh.dummies) {
                for (var d = 0; d < wh.dummies.length; d++) {
                    var dm = wh.dummies[d];
                    if (dm.down) continue;
                    if (rangeSegDist(dm.x, dm.y - 28, px0, py0, b.x, b.y) < 26) {
                        dm.down = true;
                        dm.t = 0;
                        dm.rise = 0;
                        dm.downAng = Math.atan2(b.vy, b.vx);
                        for (var p2 = 0; p2 < 8; p2++) {
                            part(dm.x + rnd(-10, 10), dm.y - 18 + rnd(-12, 12), rnd(-140, 140), rnd(-140, 140), rnd(0.18, 0.4), rnd(1.4, 3.4), '#ffb08a', p2 < 3 ? 'shock' : 'spark');
                        }
                        for (var p3 = 0; p3 < 4; p3++) {
                            part(dm.x + rnd(-8, 8), dm.y - 20 + rnd(-10, 10), rnd(-40, 40), rnd(-70, -20), rnd(0.3, 0.5), rnd(3, 5), '#ffe0c4', 'smoke');
                        }
                        S.parts.push({ x: dm.x, y: dm.y - 52, vx: 0, vy: -34, life: 0.65, max: 0.65, size: 10, color: '#ffe9cf', kind: 'dmgtext', text: 'HIT' });
                        playSfx('crash', 0.2, 1.5, 0.25);
                        hit = true;
                        break;
                    }
                }
            }
            // walls and the steel backstop
            if (!hit && (b.x < -hw + 46 || b.x > hw - 46 || b.y < -hh + 46 || b.y > hh - 46)) {
                for (var s = 0; s < 5; s++) part(b.x, b.y, rnd(-110, 110), rnd(-110, 110), rnd(0.1, 0.28), rnd(1, 2.4), '#ffd0a0', 'spark');
                playSfx('crash', 0.16, 1.3, 0.2);
                hit = true;
            }
            if (hit) S.bullets.splice(i, 1);
        }
    }

    function inBay(b, x, y) {
        var bay = b.bay;
        if (!bay) return false;
        return x > bay.x - 2 && x < bay.x + bay.w + 2 && y > bay.y - 2 && y < bay.y + bay.h + 2;
    }

    function nearBayDoor(b, x, y, r) {
        if (!b.bay) return false;
        if (inBay(b, x, y)) return true;
        var bay = b.bay;
        var cx = clamp(x, bay.x, bay.x + bay.w);
        var cy = clamp(y, bay.y, bay.y + bay.h);
        var d = r || 46;
        return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= d * d;
    }

    function inAnyBay(x, y) {
        for (var i = 0; i < S.buildings.length; i++) {
            if (S.buildings[i].bay && inBay(S.buildings[i], x, y)) return true;
        }
        return false;
    }

    // True when (x,y) falls inside a wedge building's chamfered corner — that triangle
    // is cut away, so it is NOT solid (you can walk into the wedge corner).
    function inWedgeCut(b, x, y) {
        var w = b.wedge;
        if (!w) return false;
        var c = w.c, X = b.x, Y = b.y;
        if (w.corner === 0) { var ax = X + b.w - c, ay = Y + b.h - c; return x > ax && y > ay && (x - ax) + (y - ay) > c; }
        if (w.corner === 1) { var bx = X + c, by = Y + b.h - c; return x < bx && y > by && (bx - x) + (y - by) > c; }
        if (w.corner === 2) { var cx2 = X + b.w - c, cy2 = Y + c; return x > cx2 && y < cy2 && (x - cx2) + (cy2 - y) > c; }
        var dx = X + c, dy = Y + c; return x < dx && y < dy && (dx - x) + (dy - y) > c;
    }

    function insideBuildingRaw(x, y) {
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) {
                if (inWedgeCut(b, x, y)) continue;
                return true;
            }
        }
        return false;
    }

    function playerOccludedByBuilding(x, y) {
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            var lift = Math.min(165, (b.hgt || 24) * 0.8);
            if (x < b.x || x > b.x + b.w || y < b.y - lift || y > b.y + b.h) continue;
            if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h && !inWedgeCut(b, x, y) && !inBay(b, x, y)) continue;
            return true;
        }
        return false;
    }

    function pointInBuilding(x, y) {
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) {
                if (inWedgeCut(b, x, y)) continue;
                if (inBay(b, x, y)) continue;
                return true;
            }
        }
        return false;
    }

    function lineClear(x1, y1, x2, y2) {
        var dx = x2 - x1, dy = y2 - y1;
        var steps = Math.min(30, Math.ceil(len(dx, dy) / 60));
        for (var i = 1; i < steps; i++) {
            var t = i / steps;
            if (pointInBuilding(x1 + dx * t, y1 + dy * t)) return false;
        }
        return true;
    }

    /* ------------------------- particles & pickups ------------------------- */

    function part(x, y, vx, vy, life, size, color, kind) {
        S.parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, kind: kind || 'spark' });
    }

    function updateParticles(dt) {
        for (var i = S.parts.length - 1; i >= 0; i--) {
            var p = S.parts[i];
            p.life -= dt;
            if (p.life <= 0) { S.parts.splice(i, 1); continue; }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.kind === 'smoke') {
                p.vx *= Math.max(0, 1 - 1.3 * dt);
                p.vy *= Math.max(0, 1 - 1.3 * dt);
                p.size += 16 * dt;
            } else if (p.kind === 'fire') {
                p.vx *= Math.max(0, 1 - 2 * dt);
                p.vy *= Math.max(0, 1 - 2 * dt);
                p.size += 9 * dt;
            } else if (p.kind === 'casing') {
                p.vx *= Math.max(0, 1 - 2.8 * dt);
                p.vy *= Math.max(0, 1 - 2.8 * dt);
                p.rot = (p.rot || 0) + (p.spin || 0) * dt;
            } else if (p.kind === 'blood') {
                p.vx *= Math.max(0, 1 - 2.8 * dt);
                p.vy = (p.vy || 0) * Math.max(0, 1 - 2.8 * dt) + 30 * dt;
            } else if (p.kind === 'shock') {
                p.vx = 0; p.vy = 0;
                p.size += 190 * dt;
            } else if (p.kind === 'dmgtext') {
                p.vx *= Math.max(0, 1 - 2 * dt);
                p.vy *= Math.max(0, 1 - 1.5 * dt);
            } else if (p.kind === 'snow') {
                p.vy = Math.min(p.vy + 16 * dt, 36);                     // gentle terminal fall
                p.vx += Math.sin(S.time * 1.6 + p.x * 0.02) * 24 * dt;    // sway in the breeze
                p.vx *= Math.max(0, 1 - 0.5 * dt);
            } else {
                p.vx *= Math.max(0, 1 - 4.5 * dt);
                p.vy *= Math.max(0, 1 - 4.5 * dt);
            }
        }
    }

    function updatePickups(dt) {
        var px = playerX(), py = playerY();
        for (var i = 0; i < S.pickups.length; i++) {
            var pk = S.pickups[i];
            pk.t += dt;
            if (len(pk.x - px, pk.y - py) > 30) continue;
            if (pk.kind === 'bag') {
                S.player.cash += pk.cash || y(100);
                toast('+\u00a5' + (pk.cash || y(100)).toLocaleString(), '#ffd166');
                S.pickups.splice(i, 1); i--;
            } else if (pk.kind === 'cash') {
                S.player.cash += y(60);
                toast('+\u00a5' + y(60), '#7dffb0');
                var pt = randomRoadPoint(700, 2400);
                pk.x = pt.x; pk.y = pt.y;
            } else {
                S.player.hp = Math.min(100, S.player.hp + 30);
                toast('+30 health', '#7dffb0');
                var pt2 = randomRoadPoint(700, 2400);
                pk.x = pt2.x; pk.y = pt2.y;
            }
            for (var j = 0; j < 8; j++) part(px, py, rnd(-100, 100), rnd(-100, 100), rnd(0.2, 0.5), rnd(1, 3), pk.kind === 'bag' ? '#ffd166' : (pk.kind === 'cash' ? '#7dffb0' : '#ff6f91'), 'spark');
            if (pk.kind === 'bag') continue;
        }
    }

    /* ------------------------- collisions ------------------------- */

    function pushCircle(px, py, r, solidBay) {
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (px + r < b.x || px - r > b.x + b.w || py + r < b.y || py - r > b.y + b.h) continue;
            if (b.bay && !solidBay && inBay(b, px, py)) continue;
            if (inWedgeCut(b, px, py)) continue;
            var cx = clamp(px, b.x, b.x + b.w);
            var cy = clamp(py, b.y, b.y + b.h);
            var dx = px - cx, dy = py - cy;
            var d2 = dx * dx + dy * dy;
            if (d2 >= r * r) continue;
            if (d2 > 0.0001) {
                var d = Math.sqrt(d2);
                px = cx + dx / d * r;
                py = cy + dy / d * r;
            } else {
                var dl = px - b.x, dr = b.x + b.w - px, dtp = py - b.y, db = b.y + b.h - py;
                var m = Math.min(dl, dr, dtp, db);
                if (m === dl) px = b.x - r;
                else if (m === dr) px = b.x + b.w + r;
                else if (m === dtp) py = b.y - r;
                else py = b.y + b.h + r;
            }
        }
        if (solidBay) {
            var rdx = px - RB_X, rdy = py - RB_Y, rr = RB_ISLAND + r;
            var rd2 = rdx * rdx + rdy * rdy;
            if (rd2 < rr * rr) {
                var rd = Math.sqrt(rd2) || 0.001;
                px = RB_X + rdx / rd * rr;
                py = RB_Y + rdy / rd * rr;
            }
        }
        return { x: px, y: py };
    }

    function resolveCarWorld(car) {
        var r = 16;
        var fixed = pushCircle(car.x, car.y, r, true);
        if (fixed.x === car.x && fixed.y === car.y) return;
        var nx = fixed.x - car.x, ny = fixed.y - car.y;
        var m = len(nx, ny) || 1;
        nx /= m; ny /= m;
        car.x = fixed.x; car.y = fixed.y;
        var vn = car.vx * nx + car.vy * ny;
        if (vn < 0) {
            car.vx -= vn * nx * 1.35;
            car.vy -= vn * ny * 1.35;
            var impact = -vn;
            if (impact > 140) {
                damageCar(car, impact * 0.05);
                for (var i = 0; i < 7; i++) {
                    part(car.x + nx * 14, car.y + ny * 14, rnd(-140, 140) + nx * 100, rnd(-140, 140) + ny * 100, rnd(0.12, 0.35), rnd(1, 2.6), '#ffe6a8', 'spark');
                }
            }
        }
        var speed = len(car.vx, car.vy);
        if (car.speed > 180 && speed < car.speed * 0.45) damageCar(car, car.speed * 0.03);
    }

    /* ------------------------- rendering ------------------------- */

    function roundPath(c, x, y, w, h, r) {
        r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
        c.beginPath();
        c.moveTo(x + r, y);
        c.lineTo(x + w - r, y);
        c.quadraticCurveTo(x + w, y, x + w, y + r);
        c.lineTo(x + w, y + h - r);
        c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        c.lineTo(x + r, y + h);
        c.quadraticCurveTo(x, y + h, x, y + h - r);
        c.lineTo(x, y + r);
        c.quadraticCurveTo(x, y, x + r, y);
        c.closePath();
    }

    function hexRgba(hex, a) {
        var n = parseInt(hex.slice(1), 16);
        return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }

    function glowSprite(color) {
        if (glowCache[color]) return glowCache[color];
        var c = document.createElement('canvas');
        c.width = c.height = 128;
        var g = c.getContext('2d');
        var grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grd.addColorStop(0, hexRgba(color, 0.82));
        grd.addColorStop(0.38, hexRgba(color, 0.3));
        grd.addColorStop(1, hexRgba(color, 0));
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        glowCache[color] = c;
        return c;
    }

    function glowVisible(x, y, r) {
        if (!ctx.getTransform) return true;
        var _gm = ctx.getTransform();
        var _gsx = _gm.a * x + _gm.c * y + _gm.e;
        var _gsy = _gm.b * x + _gm.d * y + _gm.f;
        var _gsc = Math.sqrt(Math.abs(_gm.a * _gm.d - _gm.b * _gm.c));
        var _gsr = r * _gsc;
        return _gsx + _gsr >= 0 && _gsx - _gsr <= ctx.canvas.width && _gsy + _gsr >= 0 && _gsy - _gsr <= ctx.canvas.height;
    }

    function drawGlow(x, y, r, color, alpha) {
        if (!glowVisible(x, y, r)) return;
        var g = glowSprite(color);
        ctx.globalAlpha = alpha;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(g, x - r, y - r, r * 2, r * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }

    function drawGlowBatch(list) {
        var any = false;
        for (var _gi = 0; _gi < list.length; _gi++) {
            var _gl = list[_gi];
            if (!glowVisible(_gl[0], _gl[1], _gl[2])) continue;
            if (!any) { ctx.globalCompositeOperation = 'lighter'; any = true; }
            ctx.globalAlpha = _gl[4];
            var _gg = glowSprite(_gl[3]);
            ctx.drawImage(_gg, _gl[0] - _gl[2], _gl[1] - _gl[2], _gl[2] * 2, _gl[2] * 2);
        }
        if (any) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
    }

    function buildAsphalt() {
        var c = document.createElement('canvas');
        c.width = c.height = 96;
        var g = c.getContext('2d');
        g.fillStyle = '#0a0d13';
        g.fillRect(0, 0, 96, 96);
        for (var i = 0; i < 300; i++) {
            g.fillStyle = 'rgba(255,255,255,' + (0.004 + Math.random() * 0.014) + ')';
            g.fillRect(Math.random() * 96, Math.random() * 96, 1, 1);
        }
        for (var j = 0; j < 8; j++) {
            g.fillStyle = 'rgba(0,0,0,.22)';
            g.fillRect(Math.random() * 96, Math.random() * 96, 18, 1);
        }
        asphalt = ctx.createPattern(c, 'repeat');
    }

    // Smooths a polyline into quadratic curves through the segment midpoints so the
    // GPS line flows around corners instead of snapping at right angles.
    function routePath(pts) {
        ctx.beginPath();
        if (!pts || pts.length < 2) return;
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 2) {
            ctx.lineTo(pts[1].x, pts[1].y);
            return;
        }
        for (var i = 1; i < pts.length - 1; i++) {
            var mx = (pts[i].x + pts[i + 1].x) / 2;
            var my = (pts[i].y + pts[i + 1].y) / 2;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    }

    function drawRouteChevron(x, y, angle, color, z) {
        var s = 8 / z;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillStyle = hexRgba(color, 0.78);
        ctx.beginPath();
        ctx.moveTo(s, 0);
        ctx.lineTo(-s * 0.8, s * 0.85);
        ctx.lineTo(-s * 0.3, 0);
        ctx.lineTo(-s * 0.8, -s * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawNavRoute() {
        var m = S.mission, n = S.nav;
        if (!n || n.points.length < 2) return;
        var color = S.waypoint ? '#ffd166' : (m && m.stage === 'deliver' ? '#7dffb0' : '#5fe7ff');
        var z = S.cam.zoom;
        var pts = n.points;
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // crossfade the previous route out so a re-route does not snap
        if (n.old && n.old.length > 1 && n.mix < 1) {
            ctx.strokeStyle = hexRgba(color, 0.4 * (1 - n.mix));
            ctx.lineWidth = 8 / z;
            routePath(n.old);
            ctx.stroke();
        }

        // soft glow bed
        ctx.strokeStyle = hexRgba(color, 0.09);
        ctx.lineWidth = 34 / z;
        routePath(pts);
        ctx.stroke();

        // flowing dashes
        ctx.strokeStyle = hexRgba(color, 0.58);
        ctx.lineWidth = 8 / z;
        ctx.setLineDash([22 / z, 17 / z]);
        ctx.lineDashOffset = -S.time * 76;
        routePath(pts);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;

        // direction chevrons
        var carry = 0, next = 110;
        for (var i = 1; i < pts.length; i++) {
            var ax = pts[i - 1].x, ay = pts[i - 1].y;
            var bx = pts[i].x, by = pts[i].y;
            var dx = bx - ax, dy = by - ay;
            var seg = len(dx, dy);
            if (seg < 1) continue;
            var ang = Math.atan2(dy, dx);
            while (carry + seg >= next) {
                var t = (next - carry) / seg;
                drawRouteChevron(ax + dx * t, ay + dy * t, ang, color, z);
                next += 185;
            }
            carry += seg;
        }

        // pulse on corners so turns are easy to spot
        for (var c = 1; c < pts.length - 1; c++) {
            var a1 = Math.atan2(pts[c].y - pts[c - 1].y, pts[c].x - pts[c - 1].x);
            var a2 = Math.atan2(pts[c + 1].y - pts[c].y, pts[c + 1].x - pts[c].x);
            if (Math.abs(norm(a2 - a1)) < 0.55) continue;
            var pulse = 0.5 + Math.sin(S.time * 4 + c) * 0.5;
            ctx.strokeStyle = hexRgba(color, 0.25 + pulse * 0.28);
            ctx.lineWidth = 3 / z;
            ctx.beginPath();
            ctx.arc(pts[c].x, pts[c].y, (9 + pulse * 4) / z, 0, TAU);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawRailBlock(bl, horiz) {
        // ballast bed
        ctx.fillStyle = '#221f1a';
        ctx.fillRect(bl.cx - HALF, bl.cy - HALF, HALF * 2, HALF * 2);
        ctx.fillStyle = 'rgba(60,52,42,.5)';
        if (horiz) ctx.fillRect(bl.cx - HALF, bl.cy - 46, HALF * 2, 92);
        else ctx.fillRect(bl.cx - 46, bl.cy - HALF, 92, HALF * 2);
        // sleepers
        ctx.strokeStyle = '#4a3a2a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        if (horiz) {
            for (var sx = bl.cx - HALF + 12; sx < bl.cx + HALF - 4; sx += 20) {
                ctx.moveTo(sx, bl.cy - 34);
                ctx.lineTo(sx, bl.cy + 34);
            }
        } else {
            for (var sy = bl.cy - HALF + 12; sy < bl.cy + HALF - 4; sy += 20) {
                ctx.moveTo(bl.cx - 34, sy);
                ctx.lineTo(bl.cx + 34, sy);
            }
        }
        ctx.stroke();
        // steel rails
        ctx.strokeStyle = 'rgba(205,220,235,.75)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (horiz) {
            ctx.moveTo(bl.cx - HALF, bl.cy - 18);
            ctx.lineTo(bl.cx + HALF, bl.cy - 18);
            ctx.moveTo(bl.cx - HALF, bl.cy + 18);
            ctx.lineTo(bl.cx + HALF, bl.cy + 18);
        } else {
            ctx.moveTo(bl.cx - 18, bl.cy - HALF);
            ctx.lineTo(bl.cx - 18, bl.cy + HALF);
            ctx.moveTo(bl.cx + 18, bl.cy - HALF);
            ctx.lineTo(bl.cx + 18, bl.cy + HALF);
        }
        ctx.stroke();
        // centre rail highlight
        ctx.strokeStyle = 'rgba(255,255,255,.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (horiz) { ctx.moveTo(bl.cx - HALF, bl.cy - 19.5); ctx.lineTo(bl.cx + HALF, bl.cy - 19.5); }
        else { ctx.moveTo(bl.cx - 19.5, bl.cy - HALF); ctx.lineTo(bl.cx - 19.5, bl.cy + HALF); }
        ctx.stroke();
    }

    function drawHighwayBlock(bl) {
        var i = Math.round(bl.cx / CELL), j = Math.round(bl.cy / CELL);
        var horiz = Math.abs(j) >= Math.abs(i);
        if (bl.district === 'beltway') { drawRailBlock(bl, horiz); return; }
        ctx.fillStyle = '#1c2129';
        ctx.fillRect(bl.cx - HALF, bl.cy - HALF, HALF * 2, HALF * 2);
        // hard shoulder
        ctx.fillStyle = '#232a33';
        if (horiz) ctx.fillRect(bl.cx - HALF, bl.cy - HALF, HALF * 2, 26);
        else ctx.fillRect(bl.cx - HALF, bl.cy - HALF, 26, HALF * 2);
        // guard rails on the outer edge
        ctx.strokeStyle = 'rgba(190,210,225,.34)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        if (horiz) {
            ctx.moveTo(bl.cx - HALF, bl.cy - HALF + 7);
            ctx.lineTo(bl.cx + HALF, bl.cy - HALF + 7);
            ctx.moveTo(bl.cx - HALF, bl.cy + HALF - 7);
            ctx.lineTo(bl.cx + HALF, bl.cy + HALF - 7);
        } else {
            ctx.moveTo(bl.cx - HALF + 7, bl.cy - HALF);
            ctx.lineTo(bl.cx - HALF + 7, bl.cy + HALF);
            ctx.moveTo(bl.cx + HALF - 7, bl.cy - HALF);
            ctx.lineTo(bl.cx + HALF - 7, bl.cy + HALF);
        }
        ctx.stroke();
        // double yellow median + lane dashes
        ctx.strokeStyle = 'rgba(255,209,102,.6)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (horiz) {
            ctx.moveTo(bl.cx - HALF + 26, bl.cy);
            ctx.lineTo(bl.cx + HALF - 26, bl.cy);
        } else {
            ctx.moveTo(bl.cx, bl.cy - HALF + 26);
            ctx.lineTo(bl.cx, bl.cy + HALF - 26);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(235,240,245,.3)';
        ctx.lineWidth = 3;
        ctx.setLineDash([34, 30]);
        ctx.beginPath();
        if (horiz) {
            ctx.moveTo(bl.cx - HALF + 20, bl.cy - HALF * 0.5);
            ctx.lineTo(bl.cx + HALF - 20, bl.cy - HALF * 0.5);
            ctx.moveTo(bl.cx - HALF + 20, bl.cy + HALF * 0.5);
            ctx.lineTo(bl.cx + HALF - 20, bl.cy + HALF * 0.5);
        } else {
            ctx.moveTo(bl.cx - HALF * 0.5, bl.cy - HALF + 20);
            ctx.lineTo(bl.cx - HALF * 0.5, bl.cy + HALF - 20);
            ctx.moveTo(bl.cx + HALF * 0.5, bl.cy - HALF + 20);
            ctx.lineTo(bl.cx + HALF * 0.5, bl.cy + HALF - 20);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        
        // Traffic light poles at intersections
        if (hash(bl.cx / 100, bl.cy / 100) < 0.15) {
            var poleX = horiz ? bl.cx : bl.cx - HALF + 10;
            var poleY = horiz ? bl.cy - HALF + 10 : bl.cy;
            
            // Pole
            ctx.fillStyle = '#4a5058';
            ctx.fillRect(poleX - 2, poleY, 4, 18);
            
            // Traffic light housing
            ctx.fillStyle = '#2c323a';
            ctx.fillRect(poleX - 6, poleY - 22, 12, 12);
            ctx.strokeStyle = '#1a1e25';
            ctx.lineWidth = 1;
            ctx.strokeRect(poleX - 6, poleY - 22, 12, 12);
            
            // Light bulbs (yellow/orange for city)
            ctx.fillStyle = '#ffd166';
            ctx.beginPath();
            ctx.arc(poleX, poleY - 17, 2.2, 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#ff9d5c';
            ctx.beginPath();
            ctx.arc(poleX, poleY - 11, 2.2, 0, TAU);
            ctx.fill();
        }
    }

    /* ------------------------- overhead layer: wires + denchu ------------------------- */

    function wireStroke(sp, wi, ox, oy) {
        // one catenary-ish wire of a span; wi: -1 = shadow centre line, 0..3 = power, 4 = telecom bundle
        var p1 = sp.p1, p2 = sp.p2;
        var lift = wi === 4 ? 9 : 0;
        var ax = p1.x + ox, ay = p1.y - p1.hgt + 8 + oy + lift;
        var bx = p2.x + ox, by = p2.y - p2.hgt + 8 + oy + lift;
        var dx = bx - ax, dy = by - ay;
        var gap = Math.sqrt(dx * dx + dy * dy);
        if (gap < 8) return;
        var nx = -dy / gap, ny = dx / gap;                  // perpendicular to the span
        var off = (wi >= 0 && wi < 4) ? (wi - 1.5) * 3.4 : 0;
        var sag = Math.min(gap * 0.05 + 4 + (wi < 0 ? 0 : wi * 1.1), 58);
        ctx.beginPath();
        ctx.moveTo(ax + nx * off, ay + ny * off);
        ctx.quadraticCurveTo((ax + bx) / 2 + nx * off, (ay + by) / 2 + ny * off + sag, bx + nx * off, by + ny * off);
        ctx.stroke();
    }

    // Roof/ground polygon of a wedge building: rect with one chamfered corner.
    // corner: 0 = bottom-right, 1 = bottom-left, 2 = top-right, 3 = top-left.
    function wedgePoly(X, Y, w, h, corner, c) {
        ctx.beginPath();
        if (corner === 0) {
            ctx.moveTo(X, Y); ctx.lineTo(X + w, Y); ctx.lineTo(X + w, Y + h - c);
            ctx.lineTo(X + w - c, Y + h); ctx.lineTo(X, Y + h);
        } else if (corner === 1) {
            ctx.moveTo(X, Y); ctx.lineTo(X + w, Y); ctx.lineTo(X + w, Y + h);
            ctx.lineTo(X + c, Y + h); ctx.lineTo(X, Y + h - c);
        } else if (corner === 2) {
            ctx.moveTo(X, Y + c); ctx.lineTo(X, Y + h); ctx.lineTo(X + w, Y + h);
            ctx.lineTo(X + w, Y); ctx.lineTo(X + w - c, Y);
        } else {
            ctx.moveTo(X + c, Y); ctx.lineTo(X + w, Y); ctx.lineTo(X + w, Y + h);
            ctx.lineTo(X, Y + h); ctx.lineTo(X, Y + c);
        }
        ctx.closePath();
    }

    function drawWedgeOpenGround(view) {
        for (var i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            if (!b.wedge) continue;
            if (b.x + b.w + 12 < view.l || b.x - 12 > view.r || b.y + b.h + 12 < view.t || b.y - 12 > view.b) continue;
            var X = b.x, Y = b.y, w = b.w, h = b.h, c = b.wedge.c, corner = b.wedge.corner;
            var x1, y1, x2, y2, x3, y3;
            if (corner === 0) { x1 = X + w; y1 = Y + h; x2 = X + w - c; y2 = Y + h; x3 = X + w; y3 = Y + h - c; }
            else if (corner === 1) { x1 = X; y1 = Y + h; x2 = X + c; y2 = Y + h; x3 = X; y3 = Y + h - c; }
            else if (corner === 2) { x1 = X + w; y1 = Y; x2 = X + w - c; y2 = Y; x3 = X + w; y3 = Y + c; }
            else { x1 = X; y1 = Y; x2 = X + c; y2 = Y; x3 = X; y3 = Y + c; }
            ctx.beginPath();
            ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
            ctx.fillStyle = 'rgba(28,74,82,.72)';
            ctx.fill();
            ctx.save();
            ctx.clip();
            ctx.strokeStyle = 'rgba(95,225,240,.28)';
            ctx.lineWidth = 2;
            var cx = (x1 + x2 + x3) / 3, cy = (y1 + y2 + y3) / 3;
            var span = c * 2;
            for (var k = -4; k <= 4; k++) {
                var off = k * 14;
                ctx.beginPath();
                ctx.moveTo(cx - span + off, cy - span);
                ctx.lineTo(cx + span + off, cy + span);
                ctx.stroke();
            }
            ctx.restore();
            ctx.strokeStyle = 'rgba(105,230,245,.75)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
            ctx.stroke();
        }
    }

    function drawWedgeBuilding(b, lift) {
        var c = b.wedge.c, X = b.x, Y = b.y, w = b.w, h = b.h;
        // ground shadow (offset down-right, chamfered)
        ctx.fillStyle = 'rgba(0,0,0,.36)';
        wedgePoly(X + 9, Y + 11, w, h, b.wedge.corner, c);
        ctx.fill();
        // front (south) facade, stopping at the chamfer
        var fx2 = b.wedge.corner === 0 ? X + w - c : X + w;
        ctx.fillStyle = b.wall;
        ctx.fillRect(X, Y + h - lift, fx2 - X, lift + 1);
        ctx.fillStyle = 'rgba(255,255,255,.05)';
        ctx.fillRect(X, Y + h - lift, fx2 - X, 3);
        // Don Don Donki facade: blue sign band with bold yellow letters + blue base stripe + penguin
        var sbY = Y + h - lift - 15;
        ctx.fillStyle = '#1d4fa0';
        ctx.fillRect(X + 6, sbY, fx2 - X - 12, 13);
        ctx.fillStyle = '#ffe93a';
        ctx.font = '900 10px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('DON DON DONKI', (X + fx2) / 2, sbY + 10.5);
        ctx.textAlign = 'left';
        drawGlow((X + fx2) / 2, sbY + 6, 90, '#ffd83a', 0.2);
        ctx.fillStyle = '#1d4fa0';
        ctx.fillRect(X, Y + h - 5, fx2 - X, 5);
        var pxx = X + 20, pyy = sbY - 8;
        ctx.fillStyle = '#eef4ff';
        ctx.beginPath(); ctx.ellipse(pxx, pyy, 6, 8, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#20242c';
        ctx.beginPath(); ctx.arc(pxx - 2.2, pyy - 3, 1, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(pxx + 2.2, pyy - 3, 1, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff9d2e';
        ctx.beginPath(); ctx.moveTo(pxx - 2, pyy); ctx.lineTo(pxx + 2, pyy); ctx.lineTo(pxx, pyy + 3); ctx.closePath(); ctx.fill();
        // the diagonal wedge face on the south side (corners 0 and 1)
        if (b.wedge.corner === 0 || b.wedge.corner === 1) {
            ctx.beginPath();
            if (b.wedge.corner === 0) {
                ctx.moveTo(X + w - c, Y + h - lift);
                ctx.lineTo(X + w, Y + h - lift - c);
                ctx.lineTo(X + w, Y + h - c);
                ctx.lineTo(X + w - c, Y + h);
            } else {
                ctx.moveTo(X + c, Y + h - lift);
                ctx.lineTo(X, Y + h - lift - c);
                ctx.lineTo(X, Y + h - c);
                ctx.lineTo(X + c, Y + h);
            }
            ctx.closePath();
            ctx.fillStyle = b.wall;
            ctx.fill();
            ctx.fillStyle = 'rgba(0,0,0,.24)';
            ctx.fill();
            // one lit window on the diagonal face
            if (hash(b.seed || 1, 71) > 0.3) {
                ctx.fillStyle = 'rgba(255,224,150,.75)';
                var wx = b.wedge.corner === 0 ? X + w - c * 0.62 : X + c * 0.62;
                ctx.fillRect(wx - 5, Y + h - lift * 0.5 - 4, 10, 8);
            }
        }
        // lit windows along the front facade
        if (lift > 12) {
            var wcols = Math.max(2, Math.floor((fx2 - X) / 64));
            for (var wc = 0; wc < wcols; wc++) {
                var lit = hash((b.seed || 1) + wc * 17.3, (b.antX || 1) * 0.13) > 0.35;
                if (!lit) continue;
                ctx.fillStyle = 'rgba(255,224,150,' + (0.5 + hash(wc, b.seed || 3) * 0.45).toFixed(2) + ')';
                ctx.fillRect(X + 12 + wc * (fx2 - X - 24) / wcols, Y + h - lift + 8, 10, 7);
            }
        }
        // roof slab: chamfered polygon lifted up-screen
        ctx.fillStyle = b.roof;
        wedgePoly(X, Y - lift, w, h, b.wedge.corner, c);
        ctx.fill();
        ctx.strokeStyle = hexRgba(b.trim, 0.85);
        ctx.lineWidth = 2;
        wedgePoly(X, Y - lift, w, h, b.wedge.corner, c);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,.32)';
        ctx.fillRect(X, Y - lift + h - 4, fx2 - X, 3);
        // rooftop units, clipped to the roof polygon
        ctx.save();
        wedgePoly(X, Y - lift, w, h, b.wedge.corner, c);
        ctx.clip();
        for (var u = 0; u < b.units.length; u++) {
            var un = b.units[u];
            ctx.fillStyle = 'rgba(0,0,0,.3)';
            ctx.fillRect(un.x + 2, un.y - lift + 3, un.w, un.h);
            ctx.fillStyle = '#3a4048';
            ctx.fillRect(un.x, un.y - lift, un.w, un.h);
            ctx.fillStyle = 'rgba(255,255,255,.09)';
            ctx.fillRect(un.x, un.y - lift, un.w, 2);
        }
        ctx.restore();
        // antenna
        if (b.ant) {
            var on = (Math.sin(S.time * 2.4 + b.antX) > 0);
            ctx.fillStyle = on ? '#ff5a5a' : '#5b2222';
            ctx.beginPath();
            ctx.arc(b.antX, b.antY - lift, 2.2, 0, TAU);
            ctx.fill();
        }
        // big rooftop sign slab (kept clear of the chamfered corner)
        var sl = X + 26, sr = X + w - 26;
        if (b.wedge.corner === 2) sr = Math.min(sr, X + w - c - 10);
        if (b.wedge.corner === 3) sl = Math.max(sl, X + c + 10);
        if (sr - sl > 130) {
            var sy = Y - lift + 8;
            ctx.fillStyle = '#eec000';
            ctx.fillRect(sl, sy, sr - sl, 20);
            ctx.strokeStyle = '#1d4fa0';
            ctx.lineWidth = 2;
            ctx.strokeRect(sl, sy, sr - sl, 20);
            ctx.fillStyle = '#1d4fa0';
            ctx.font = '900 13px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('DON DON DONKI', (sl + sr) / 2, sy + 15);
            ctx.textAlign = 'left';
            drawGlow((sl + sr) / 2, sy + 10, 120, '#ffe93a', 0.22);
        }
    }

    function drawPoleShadows(view) {
        if (!S.poles.length) return;
        var i, p;
        ctx.fillStyle = 'rgba(0,0,0,.30)';
        for (i = 0; i < S.poles.length; i++) {
            p = S.poles[i];
            if (!inView(p.x, p.y, 340)) continue;
            ctx.beginPath();
            ctx.ellipse(p.x + 5, p.y + 6, 5.5, 3.2, 0, 0, TAU);
            ctx.fill();
        }
        if (S.wireSpans.length) {
            ctx.strokeStyle = 'rgba(0,0,0,.22)';
            ctx.lineWidth = 1.4;
            for (i = 0; i < S.wireSpans.length; i++) {
                var sp = S.wireSpans[i];
                if (!inView((sp.p1.x + sp.p2.x) / 2, (sp.p1.y + sp.p2.y) / 2, 640)) continue;
                wireStroke(sp, -1, 4.5, 5.5);
            }
        }
        ctx.strokeStyle = 'rgba(0,0,0,.12)';
        ctx.lineWidth = 1;
        for (i = 0; i < S.poles.length; i++) {
            p = S.poles[i];
            if (!p.drop || !inView(p.x, p.y, 340)) continue;
            ctx.beginPath();
            ctx.moveTo(p.x + 4, p.y + 5);
            ctx.lineTo(p.drop.x + 4, p.drop.y + 5);
            ctx.stroke();
        }
    }

    function drawPole(p) {
        var top = p.y - p.hgt;
        // grey concrete shaft
        ctx.fillStyle = '#99a1a9';
        ctx.fillRect(p.x - 2.6, top, 5.2, p.hgt);
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.fillRect(p.x + 0.9, top, 1.7, p.hgt);
        ctx.fillStyle = 'rgba(255,255,255,.13)';
        ctx.fillRect(p.x - 2.6, top, 1.4, p.hgt);
        // yellow/black hazard bands near the base
        ctx.save();
        ctx.beginPath();
        ctx.rect(p.x - 2.6, p.y - 20, 5.2, 20);
        ctx.clip();
        ctx.fillStyle = '#e3c22e';
        ctx.fillRect(p.x - 2.6, p.y - 20, 5.2, 20);
        ctx.fillStyle = '#15161a';
        for (var s = -22; s < 2; s += 9) {
            ctx.beginPath();
            ctx.moveTo(p.x - 4, p.y + s);
            ctx.lineTo(p.x + 4, p.y + s + 7);
            ctx.lineTo(p.x + 4, p.y + s + 11);
            ctx.lineTo(p.x - 4, p.y + s + 4);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
        // vertical address plate
        ctx.fillStyle = '#dfe4e9';
        ctx.fillRect(p.x - 2.9, p.y - p.hgt * 0.55, 5.8, 10);
        ctx.fillStyle = '#3a4048';
        ctx.fillRect(p.x - 1.8, p.y - p.hgt * 0.55 + 2.5, 3.6, 1.2);
        ctx.fillRect(p.x - 1.8, p.y - p.hgt * 0.55 + 5.5, 3.6, 1.2);
        // pole-mounted transformer (occasional cylinder)
        if (p.xf) {
            var ty = p.y - p.hgt * 0.74;
            ctx.fillStyle = '#6b737d';
            ctx.fillRect(p.x - 5.5, ty, 11, 16);
            ctx.fillStyle = '#59616a';
            ctx.beginPath(); ctx.ellipse(p.x, ty, 5.5, 2.4, 0, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.32)';
            ctx.lineWidth = 1;
            for (var r = 1; r < 4; r++) {
                ctx.beginPath();
                ctx.moveTo(p.x - 5.5, ty + r * 4);
                ctx.lineTo(p.x + 5.5, ty + r * 4);
                ctx.stroke();
            }
        }
        // horizontal cross-arms (perpendicular to the wire run) + insulators
        var arm = 15;
        ctx.fillStyle = '#7e868f';
        if (p.axis === 'v') {
            ctx.fillRect(p.x - arm, top + 6, arm * 2, 3.6);
            ctx.fillRect(p.x - arm * 0.68, top + 15, arm * 1.36, 3);
            ctx.fillStyle = '#cfd6dd';
            ctx.beginPath(); ctx.arc(p.x - arm, top + 5, 1.8, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(p.x + arm, top + 5, 1.8, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(p.x - arm * 0.68, top + 14, 1.5, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(p.x + arm * 0.68, top + 14, 1.5, 0, TAU); ctx.fill();
        } else {
            ctx.fillRect(p.x - 1.8, top + 6 - arm, 3.6, arm * 2);
            ctx.fillRect(p.x - 1.5, top + 15 - arm * 0.68, 3, arm * 1.36);
            ctx.fillStyle = '#cfd6dd';
            ctx.beginPath(); ctx.arc(p.x, top + 6 - arm, 1.8, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(p.x, top + 6 + arm, 1.8, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(p.x, top + 15 - arm * 0.68, 1.5, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(p.x, top + 15 + arm * 0.68, 1.5, 0, TAU); ctx.fill();
        }
        // cap
        ctx.fillStyle = '#6a7178';
        ctx.fillRect(p.x - 3, top - 2.5, 6, 3);
    }

    function drawOverhead(view) {
        if (!S.poles.length) return;
        var z = S.cam.zoom, vw = W / z, vh = H / z;
        var i, p, sp, wi;
        ctx.save();
        // overhead layer stays under tall building roofs: punch the roof rects out of the clip
        ctx.beginPath();
        ctx.rect(view.l - 600, view.t - 600, vw + 1200, vh + 1200);
        for (i = 0; i < S.buildings.length; i++) {
            var b = S.buildings[i];
            var lift = Math.min(165, (b.hgt || 24) * 0.8);
            if (b.x + b.w < view.l - 100 || b.x > view.r + 100 || b.y + b.h < view.t - 100 - lift || b.y - lift > view.b + 100) continue;
            ctx.rect(b.x, b.y - lift, b.w, b.h);
        }
        ctx.clip('evenodd');
        // 4 thin parallel power lines + 1 thicker bundled telecom cable per span, with sag
        for (i = 0; i < S.wireSpans.length; i++) {
            sp = S.wireSpans[i];
            var mx = (sp.p1.x + sp.p2.x) / 2, my = (sp.p1.y + sp.p2.y) / 2;
            if (!inView(mx, my, 720)) continue;
            var fade = 1;
            if (S.player) fade = 0.55 + 0.45 * clamp((len(mx - S.player.x, my - S.player.y) - 110) / 170, 0, 1);
            for (wi = 0; wi < 5; wi++) {
                ctx.strokeStyle = 'rgba(168,188,212,' + ((wi === 4 ? 0.9 : 0.72) * fade).toFixed(3) + ')';
                ctx.lineWidth = wi === 4 ? 2.8 : 1.4;
                wireStroke(sp, wi, 0, 0);
            }
        }
        // service drops to adjacent building edges
        ctx.lineWidth = 1.1;
        for (i = 0; i < S.poles.length; i++) {
            p = S.poles[i];
            if (!p.drop || !inView(p.x, p.y, 340)) continue;
            var f2 = S.player ? 0.55 + 0.45 * clamp((len(p.x - S.player.x, p.y - S.player.y) - 110) / 170, 0, 1) : 1;
            ctx.strokeStyle = 'rgba(150,170,196,' + (0.66 * f2).toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - p.hgt + 10);
            ctx.quadraticCurveTo((p.x + p.drop.x) / 2, (p.y - p.hgt + 10 + p.drop.y - 30) / 2 + 7, p.drop.x, p.drop.y - 30);
            ctx.stroke();
        }
        // the poles themselves
        for (i = 0; i < S.poles.length; i++) {
            p = S.poles[i];
            if (!inView(p.x, p.y, 300)) continue;
            drawPole(p);
        }
        ctx.restore();
    }

    function drawWater(view) {
        var sea = ctx.createLinearGradient(0, view.t, 0, view.b);
        sea.addColorStop(0, '#082035');
        sea.addColorStop(0.5, '#0a2b45');
        sea.addColorStop(1, '#071c2e');
        ctx.fillStyle = sea;
        ctx.fillRect(view.l - 4, view.t - 4, (view.r - view.l) + 8, (view.b - view.t) + 8);
        ctx.strokeStyle = 'rgba(140,210,235,.13)';
        ctx.lineWidth = 2;
        var st = 150;
        var x0 = Math.floor(view.l / st) * st, y0 = Math.floor(view.t / st) * st;
        for (var x = x0; x < view.r + st; x += st) {
            for (var y = y0; y < view.b + st; y += st) {
                var ph = Math.sin(S.time * 0.9 + x * 0.01 + y * 0.013);
                ctx.beginPath();
                ctx.moveTo(x - 34 + ph * 10, y);
                ctx.quadraticCurveTo(x, y - 7 + ph * 5, x + 34 + ph * 10, y);
                ctx.stroke();
            }
        }
    }

    function drawShoreline() {
        traceIslandPath(ctx);
        ctx.strokeStyle = 'rgba(226,205,150,.38)';
        ctx.lineWidth = 16;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(170,230,250,.55)';
        ctx.lineWidth = 4;
        ctx.stroke();
    }

    function drawBoats(view) {
        for (var i = 0; i < S.boats.length; i++) {
            var b = S.boats[i];
            var t = S.time * b.sp + b.ph;
            var x = b.cx * CELL + Math.cos(t) * b.r;
            var y = b.cy * CELL + Math.sin(t) * b.r * 0.55;
            if (x < view.l - 140 || x > view.r + 140 || y < view.t - 140 || y > view.b + 140) continue;
            var ang = Math.atan2(Math.cos(t) * b.r * 0.55, -Math.sin(t) * b.r);
            var bob = Math.sin(S.time * 1.8 + i) * 1.5;
            ctx.save();
            ctx.translate(x, y + bob);
            ctx.rotate(ang);
            ctx.strokeStyle = 'rgba(190,235,250,.28)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-22, 7); ctx.lineTo(-46, 13);
            ctx.moveTo(-22, -7); ctx.lineTo(-46, -13);
            ctx.stroke();
            ctx.fillStyle = 'rgba(0,0,0,.28)';
            ctx.beginPath(); ctx.ellipse(3, 4, 24, 9, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = b.kind === 'yacht' ? '#e9eef4' : (b.kind === 'fishing' ? '#3f6f8a' : '#c0392b');
            ctx.beginPath();
            ctx.moveTo(-24, -8);
            ctx.lineTo(14, -9);
            ctx.lineTo(26, 0);
            ctx.lineTo(14, 9);
            ctx.lineTo(-24, 8);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'rgba(20,40,60,.75)';
            ctx.fillRect(-8, -4, 14, 8);
            if (b.kind === 'yacht') {
                ctx.fillStyle = '#f2f6fa';
                ctx.fillRect(-2, -6, 8, 12);
                ctx.fillStyle = '#5fe7ff';
                ctx.fillRect(-1, -3, 3, 6);
            } else if (b.kind === 'fishing') {
                ctx.strokeStyle = '#d9c9a0';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-4, -20); ctx.stroke();
                ctx.fillStyle = '#b5533c';
                ctx.fillRect(-3, -22, 12, 6);
            } else {
                ctx.fillStyle = '#1b2a38';
                ctx.fillRect(-12, -3, 6, 6);
            }
            ctx.restore();
        }
    }

    function drawBoatCar(b) {
        var speed = Math.abs(b.speed || 0);
        var bob = Math.sin(S.time * 2.1 + b.x * 0.001) * 1.6;
        ctx.save();
        ctx.translate(b.x, b.y + bob);
        ctx.rotate(b.angle || 0);
        var wk = clamp(speed / 200, 0, 1.4);
        if (wk > 0.05) {
            ctx.strokeStyle = 'rgba(205,240,255,' + (0.22 + wk * 0.3).toFixed(2) + ')';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-26, 7); ctx.lineTo(-46 - wk * 24, 13 + wk * 8);
            ctx.moveTo(-26, -7); ctx.lineTo(-46 - wk * 24, -13 - wk * 8);
            ctx.stroke();
        }
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.beginPath(); ctx.ellipse(3, 5, 28, 10, 0, 0, TAU); ctx.fill();
        if (b.kind === 'police') {
            var fl = Math.sin((b.siren || S.time) * 9) > 0;
            ctx.fillStyle = fl ? '#ff4d5a' : '#4d8cff';
            ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
        }
        var hull = b.kind === 'police' ? '#2f5f96' : (b.color || '#e9eef4');
        ctx.fillStyle = hull;
        ctx.beginPath();
        ctx.moveTo(-27, -9);
        ctx.lineTo(15, -10);
        ctx.lineTo(30, 0);
        ctx.lineTo(15, 10);
        ctx.lineTo(-27, 9);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(16,26,36,.7)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        if (b.kind === 'police') {
            ctx.fillStyle = '#eef3f8';
            ctx.fillRect(-8, -7, 24, 14);
            ctx.fillStyle = '#1c2f4a';
            ctx.fillRect(2, -4, 10, 8);
            var fl2 = Math.sin((b.siren || S.time) * 9) > 0;
            ctx.fillStyle = fl2 ? '#ff4d5a' : '#4d8cff';
            ctx.fillRect(-6, -3, 6, 6);
            ctx.fillStyle = fl2 ? '#4d8cff' : '#ff4d5a';
            ctx.fillRect(1, -3, 6, 6);
            ctx.restore();
            return;
        }
        ctx.fillStyle = 'rgba(20,40,60,.75)';
        ctx.fillRect(-9, -4, 14, 8);
        var bk = b.boatKind || 'yacht';
        if (bk === 'yacht') {
            ctx.fillStyle = '#f2f6fa';
            ctx.fillRect(-3, -6, 9, 12);
            ctx.fillStyle = '#5fe7ff';
            ctx.fillRect(-2, -3, 4, 6);
        } else if (bk === 'fishing') {
            ctx.strokeStyle = '#d9c9a0';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-5, -22); ctx.stroke();
            ctx.fillStyle = '#b5533c';
            ctx.fillRect(-4, -24, 13, 7);
        } else {
            ctx.fillStyle = '#1b2a38';
            ctx.fillRect(-14, -3, 7, 6);
        }
        ctx.restore();
    }

    function drawWaterVehicles(view) {
        for (var i = 0; i < S.cars.length; i++) {
            var c = S.cars[i];
            if (!c || c.dead || c.remove) continue;
            if (c.x < view.l - 160 || c.x > view.r + 160 || c.y < view.t - 160 || c.y > view.b + 160) continue;
            if (c.boat) drawBoatCar(c);
            else if (c.heli) drawHeli({ x: c.x, y: c.y, angle: c.angle, rotor: c.rotor || 0, orbit: 0, alt: c === S.player.car ? 1 : 0 });
        }
        for (var h = 0; h < S.helis.length; h++) drawHeli(S.helis[h]);
    }

    function drawZooAnimal(a) {
        var s = a.size || 1;
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(a.angle || 0);
        ctx.scale(s, s);
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath(); ctx.ellipse(2, 4, 17, 10, 0, 0, TAU); ctx.fill();
        var body = '#b9a07c', accent = '#7a6448';
        if (a.kind === 'panda') { body = '#f2f2f2'; accent = '#1a1a1a'; }
        else if (a.kind === 'elephant') { body = '#7f8a95'; accent = '#5c6670'; }
        else if (a.kind === 'giraffe') { body = '#e0b84f'; accent = '#8a5a22'; }
        else if (a.kind === 'lion') { body = '#c9953f'; accent = '#7a4f1a'; }
        ctx.fillStyle = body;
        ctx.beginPath(); ctx.ellipse(0, 0, 18, 10, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(15, 0, a.kind === 'elephant' ? 8 : 7, 0, TAU); ctx.fill();
        ctx.fillStyle = accent;
        ctx.fillRect(-12, -9, 4, 6); ctx.fillRect(-12, 3, 4, 6);
        ctx.fillRect(4, -9, 4, 6); ctx.fillRect(4, 3, 4, 6);
        if (a.kind === 'panda') {
            ctx.fillStyle = '#1a1a1a';
            ctx.beginPath(); ctx.arc(20, 0, 3, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(8, 8, 4, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(8, -8, 4, 0, TAU); ctx.fill();
        } else if (a.kind === 'elephant') {
            ctx.strokeStyle = body; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(21, 0); ctx.quadraticCurveTo(28, 3, 26, 10); ctx.stroke();
            ctx.fillStyle = body; ctx.beginPath(); ctx.arc(12, 0, 6, 0, TAU); ctx.fill();
        } else if (a.kind === 'giraffe') {
            ctx.strokeStyle = accent; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(-2, -6); ctx.lineTo(-2, -22); ctx.stroke();
            ctx.fillStyle = body; ctx.beginPath(); ctx.arc(-2, -23, 5, 0, TAU); ctx.fill();
            ctx.fillStyle = accent;
            for (var sp = 0; sp < 3; sp++) ctx.fillRect(-10 + sp * 8, -3, 4, 4);
        } else if (a.kind === 'lion') {
            ctx.fillStyle = accent;
            ctx.beginPath(); ctx.arc(14, 0, 10, 0, TAU); ctx.fill();
            ctx.fillStyle = body;
            ctx.beginPath(); ctx.arc(16, 0, 6, 0, TAU); ctx.fill();
        }
        ctx.restore();
    }

    var PROP_COLORS = {
        fence: '#8391a0', container: '#3f5f70', driveway: '#22272e',
        crane: '#8896a3', plane: '#c9d6e2', tower: '#7c8b99', animal: '#3f5a3f',
        marquee: '#3a2b46', awning: '#b5533c', statue: '#8b8578',
        mailbox: '#6c7a86', watertower: '#5b6a78', billboard: '#2f3a46', vending: '#c22f35',
        lantern: '#2a2018', stall: '#8a3b2e', pier: '#5b4630', target_sign: '#3a1010'
    };
    function drawRoundabout(view) {
        if (RB_X + RB_OUTER + 24 < view.l || RB_X - RB_OUTER - 24 > view.r || RB_Y + RB_OUTER + 24 < view.t || RB_Y - RB_OUTER - 24 > view.b) return;
        var cx = RB_X, cy = RB_Y;
        ctx.beginPath();
        ctx.arc(cx, cy, RB_OUTER, 0, TAU);
        ctx.fillStyle = '#0b0f16';
        ctx.fill();
        ctx.strokeStyle = 'rgba(225,234,246,.32)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.save();
        ctx.strokeStyle = 'rgba(222,204,150,.28)';
        ctx.lineWidth = 2;
        ctx.setLineDash([22, 18]);
        var edgeR = [RB_RING[0] + (RB_RING[1] - RB_RING[0]) / 2, RB_RING[1] + (RB_RING[2] - RB_RING[1]) / 2];
        for (var e = 0; e < edgeR.length; e++) {
            ctx.beginPath();
            ctx.arc(cx, cy, edgeR[e], 0, TAU);
            ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(235,240,245,.25)';
        for (var a = 0; a < 8; a++) {
            var th = a * TAU / 8 + 0.4;
            ctx.save();
            ctx.translate(cx + Math.cos(th) * RB_RING[1], cy + Math.sin(th) * RB_RING[1]);
            ctx.rotate(th - Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(10, 0); ctx.lineTo(-6, -6); ctx.lineTo(-2, 0); ctx.lineTo(-6, 6);
            ctx.closePath(); ctx.fill();
            ctx.restore();
        }
        ctx.fillStyle = 'rgba(235,240,245,.26)';
        var armA = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
        var lanesOff = [40, 90, 140];
        for (var aa = 0; aa < 4; aa++) {
            var ang = armA[aa], ux = Math.cos(ang), uy = Math.sin(ang);
            var rnx = -uy, rny = ux;
            for (var li = 0; li < 3; li++) {
                var bx = cx - ux * (RB_OUTER + 16) + rnx * lanesOff[li];
                var by = cy - uy * (RB_OUTER + 16) + rny * lanesOff[li];
                ctx.save();
                ctx.translate(bx, by);
                ctx.rotate(ang);
                ctx.beginPath();
                ctx.moveTo(10, 0); ctx.lineTo(-7, -6); ctx.lineTo(-7, 6);
                ctx.closePath(); ctx.fill();
                ctx.restore();
            }
        }
        ctx.restore();
        ctx.beginPath(); ctx.arc(cx, cy, RB_ISLAND + 3, 0, TAU);
        ctx.fillStyle = '#2b3440'; ctx.fill();
        ctx.strokeStyle = '#4b5768'; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, RB_ISLAND - 2, 0, TAU);
        ctx.fillStyle = '#1a212b'; ctx.fill();
        ctx.strokeStyle = 'rgba(190,205,225,.12)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx, cy, RB_ISLAND - 12, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 27, 0, TAU);
        ctx.fillStyle = '#10261a'; ctx.fill();
        ctx.strokeStyle = '#2c4a36'; ctx.lineWidth = 3; ctx.stroke();
        for (var f = 0; f < 12; f++) {
            var fa = f * TAU / 12 + 0.2;
            var fr = 20 + (f % 3) * 2.5;
            ctx.fillStyle = f % 2 ? '#e8b86b' : '#d96a7a';
            ctx.beginPath(); ctx.arc(cx + Math.cos(fa) * fr, cy + Math.sin(fa) * fr, 1.8, 0, TAU); ctx.fill();
        }
        ctx.beginPath(); ctx.arc(cx, cy, 17, 0, TAU);
        ctx.fillStyle = '#26394d'; ctx.fill();
        ctx.strokeStyle = '#5d7891'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 11.5, 0, TAU);
        ctx.fillStyle = '#1f5f80'; ctx.fill();
        ctx.strokeStyle = 'rgba(150,225,255,.4)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx - 2, cy - 2, 7, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, TAU);
        ctx.fillStyle = '#93a9bf'; ctx.fill();
    }

    function drawWorld() {
        var z = S.cam.zoom;
        var vw = W / z, vh = H / z;
        var view = { l: S.cam.x - vw / 2, t: S.cam.y - vh / 2, r: S.cam.x + vw / 2, b: S.cam.y + vh / 2 };
        
        // Night sky: deep navy gradient with fixed stars and a moon
        var skyGrad = ctx.createLinearGradient(0, 0, 0, H / 2);
        skyGrad.addColorStop(0, '#04060c');
        skyGrad.addColorStop(0.5, '#0a1020');
        skyGrad.addColorStop(1, '#05070c');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(view.l - 4, view.t - 4, vw + 8, vh + 8);
        var sg = 190;
        var sx0 = Math.floor(view.l / sg) * sg, sy0 = Math.floor(view.t / sg) * sg;
        for (var sx = sx0; sx < view.r + sg; sx += sg) {
            for (var sy = sy0; sy < view.b + sg; sy += sg) {
                var sh = hash(sx, sy);
                if (sh > 0.42) continue;
                ctx.globalAlpha = 0.2 + sh * 0.65;
                ctx.fillStyle = '#dceaff';
                ctx.fillRect(sx + sh * sg * 0.8, sy + hash(sx + 9, sy + 3) * sg * 0.8, 0.6 + hash(sy, sx) * 1.1, 0.6 + hash(sy, sx) * 1.1);
            }
        }
        ctx.globalAlpha = 1;

        // Moon
        if (S.time > 0) {
            var moonX = view.l + vw * 0.75 + Math.sin(S.time * 0.3) * 40;
            var moonY = view.t + vh * 0.22 + Math.cos(S.time * 0.2) * 30;
            var moonGlow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, 90);
            moonGlow.addColorStop(0, 'rgba(210, 225, 255, 0.5)');
            moonGlow.addColorStop(1, 'rgba(160, 180, 255, 0)');
            ctx.fillStyle = moonGlow;
            ctx.beginPath();
            ctx.arc(moonX, moonY, 90, 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#dfe8f5';
            ctx.beginPath(); ctx.arc(moonX, moonY, 15, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(150,165,195,.45)';
            ctx.beginPath(); ctx.arc(moonX - 5, moonY - 3, 3.6, 0, TAU); ctx.fill();
            ctx.beginPath(); ctx.arc(moonX + 6, moonY + 5, 2.6, 0, TAU); ctx.fill();
        }

        // open water around the island, then the island land (everything else clipped to it)
        drawWater(view);
        ctx.save();
        traceIslandPath(ctx);
        ctx.clip();

        // Road surface
        ctx.fillStyle = asphalt || '#0a0d13';
        var roadShade = ctx.createLinearGradient(view.l - 4, view.t - 4, view.l - 4, view.b + 4);
        roadShade.addColorStop(0, '#0a0d12');
        roadShade.addColorStop(0.5, '#070a0f');
        roadShade.addColorStop(1, '#04060a');
        ctx.fillStyle = roadShade;
        ctx.fillRect(view.l - 4, view.t - 4, vw + 8, vh + 8);

        var i, b, bl;
        var inner = HALF - WALK;

        for (i = 0; i < S.blocks.length; i++) {
            bl = S.blocks[i];
            if (bl.cx < view.l - HALF - 60 || bl.cx > view.r + HALF + 60 || bl.cy < view.t - HALF - 60 || bl.cy > view.b + HALF + 60) continue;
            if (bl.type === 'hwy') { drawHighwayBlock(bl); continue; }
            // sidewalk plate, tinted by district
            ctx.fillStyle = '#141920';
            ctx.fillRect(bl.cx - HALF, bl.cy - HALF, HALF * 2, HALF * 2);
            ctx.strokeStyle = hexRgba(DISTRICT_ACCENT[bl.district] || '#96aabe', 0.2);
            ctx.lineWidth = 1;
            ctx.strokeRect(bl.cx - HALF + 0.5, bl.cy - HALF + 0.5, HALF * 2 - 1, HALF * 2 - 1);
            // interior
            if (bl.type === 'park') {
                ctx.fillStyle = '#0c1811';
                ctx.fillRect(bl.cx - inner, bl.cy - inner, inner * 2, inner * 2);
                ctx.fillStyle = '#191713';
                ctx.fillRect(bl.cx - 13, bl.cy - inner, 26, inner * 2);
                ctx.fillRect(bl.cx - inner, bl.cy - 13, inner * 2, 26);
                if (bl.seed < 0.55) {
                    ctx.fillStyle = '#0a1a26';
                    ctx.beginPath();
                    ctx.ellipse(bl.cx + 62, bl.cy - 46, 46, 30, -0.3, 0, TAU);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(120,200,230,.16)';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
            } else if (bl.type === 'lot') {
                ctx.fillStyle = '#0e1116';
                ctx.fillRect(bl.cx - inner, bl.cy - inner, inner * 2, inner * 2);
                if (bl.district === 'airport') {
                    ctx.strokeStyle = 'rgba(235,240,245,.42)';
                    ctx.lineWidth = 6;
                    ctx.setLineDash([46, 34]);
                    ctx.beginPath();
                    ctx.moveTo(bl.cx, bl.cy - inner + 12);
                    ctx.lineTo(bl.cx, bl.cy + inner - 12);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = 'rgba(235,240,245,.5)';
                    for (var rw = 0; rw < 6; rw++) {
                        ctx.fillRect(bl.cx - 54 + rw * 18, bl.cy - inner + 8, 9, 26);
                        ctx.fillRect(bl.cx - 54 + rw * 18, bl.cy + inner - 34, 9, 26);
                    }
                }
                ctx.strokeStyle = 'rgba(235,240,245,.13)';
                ctx.lineWidth = 2;
                if (bl.district !== 'airport') for (var pk = -2; pk <= 2; pk++) {
                    ctx.beginPath();
                    ctx.moveTo(bl.cx + pk * 46, bl.cy - inner + 16);
                    ctx.lineTo(bl.cx + pk * 46, bl.cy - 34);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(bl.cx + pk * 46, bl.cy + 34);
                    ctx.lineTo(bl.cx + pk * 46, bl.cy + inner - 16);
                    ctx.stroke();
                }
            } else {
                ctx.fillStyle = DISTRICT_GROUND[bl.district] || '#10141b';
                ctx.fillRect(bl.cx - inner, bl.cy - inner, inner * 2, inner * 2);
                // a district-coloured kerb line keeps every neighbourhood readable
                ctx.strokeStyle = hexRgba(DISTRICT_ACCENT[bl.district] || '#96aabe', 0.16);
                ctx.lineWidth = 3;
                ctx.strokeRect(bl.cx - inner + 2, bl.cy - inner + 2, inner * 2 - 4, inner * 2 - 4);
            }
        }

        // lane dashes
        ctx.strokeStyle = 'rgba(222,204,150,.22)';
        ctx.lineWidth = 2;
        ctx.setLineDash([26, 24]);
        var k0 = Math.floor(view.l / CELL) - 1, k1 = Math.ceil(view.r / CELL) + 1;
        for (i = k0; i <= k1; i++) {
            var rx = (i + 0.5) * CELL;
            ctx.beginPath();
            if (Math.abs(rx - RB_X) < 1) {
                if (view.t < RB_Y - RB_OUTER - 8) { ctx.moveTo(rx, view.t); ctx.lineTo(rx, RB_Y - RB_OUTER - 8); }
                if (view.b > RB_Y + RB_OUTER + 8) { ctx.moveTo(rx, RB_Y + RB_OUTER + 8); ctx.lineTo(rx, view.b); }
            } else {
                ctx.moveTo(rx, view.t);
                ctx.lineTo(rx, view.b);
            }
            ctx.stroke();
        }
        var j0 = Math.floor(view.t / CELL) - 1, j1 = Math.ceil(view.b / CELL) + 1;
        for (i = j0; i <= j1; i++) {
            var ry = (i + 0.5) * CELL;
            ctx.beginPath();
            if (Math.abs(ry - RB_Y) < 1) {
                if (view.l < RB_X - RB_OUTER - 8) { ctx.moveTo(view.l, ry); ctx.lineTo(RB_X - RB_OUTER - 8, ry); }
                if (view.r > RB_X + RB_OUTER + 8) { ctx.moveTo(RB_X + RB_OUTER + 8, ry); ctx.lineTo(view.r, ry); }
            } else {
                ctx.moveTo(view.l, ry);
                ctx.lineTo(view.r, ry);
            }
            ctx.stroke();
        }
        ctx.setLineDash([]);

        // crosswalks
        ctx.fillStyle = 'rgba(235,240,245,.13)';
        for (var ix = k0; ix <= k1; ix++) {
            for (var iy = j0; iy <= j1; iy++) {
                var cx = (ix + 0.5) * CELL, cy = (iy + 0.5) * CELL;
                if (cx < view.l - ROAD || cx > view.r + ROAD || cy < view.t - ROAD || cy > view.b + ROAD) continue;
                if (Math.abs(cx - RB_X) < 1 && Math.abs(cy - RB_Y) < 1) continue;
                for (var s = 0; s < 5; s++) {
                    var off = -ROAD / 2 + 18 + s * 22;
                    ctx.fillRect(cx + off, cy - ROAD / 2 + 6, 11, 8);
                    ctx.fillRect(cx + off, cy + ROAD / 2 - 14, 11, 8);
                    ctx.fillRect(cx - ROAD / 2 + 6, cy + off, 8, 11);
                    ctx.fillRect(cx + ROAD / 2 - 14, cy + off, 8, 11);
                }
            }
        }

        drawRoundabout(view);

        // streetlight pools — the main warm light at night
        var _slGlows = [];
        for (var lx = k0; lx <= k1; lx++) {
            for (var ly = j0; ly <= j1; ly++) {
                var gx = (lx + 0.5) * CELL, gy = (ly + 0.5) * CELL;
                if (gx < view.l - 260 || gx > view.r + 260 || gy < view.t - 260 || gy > view.b + 260) continue;
                _slGlows.push([gx, gy, 200, '#ffd9a0', 0.3]);
            }
        }
        if (_slGlows.length) drawGlowBatch(_slGlows);

        // coastal blocks are sandy beach (no buildings or roads there)
        var cb0 = Math.floor(view.l / CELL) - 1, cb1 = Math.ceil(view.r / CELL) + 1;
        var cd0 = Math.floor(view.t / CELL) - 1, cd1 = Math.ceil(view.b / CELL) + 1;
        for (var cbx = cb0; cbx <= cb1; cbx++) {
            for (var cby = cd0; cby <= cd1; cby++) {
                if (!isCoastBlock(cbx, cby)) continue;
                var csh = hash(cbx * 1.7, cby * 2.3);
                var cx = cbx * CELL, cy = cby * CELL;
                var grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, CELL * 1.6);
                grd.addColorStop(0, csh > 0.5 ? '#c7ad7b' : '#bea26f');
                grd.addColorStop(0.55, csh > 0.5 ? 'rgba(199,173,123,.7)' : 'rgba(190,162,111,.7)');
                grd.addColorStop(1, 'rgba(199,173,123,0)');
                ctx.fillStyle = grd;
                ctx.fillRect(cx - CELL * 1.6, cy - CELL * 1.6, CELL * 3.2, CELL * 3.2);
                ctx.fillStyle = 'rgba(255,244,214,.25)';
                for (var sb = 0; sb < 4; sb++) {
                    var shx = cx - CELL / 2 + hash(cbx + sb * 3.1, cby + sb * 1.7) * CELL;
                    var shy = cy - CELL / 2 + hash(cbx + sb * 5.3, cby + sb * 2.9) * CELL;
                    ctx.fillRect(shx, shy, 3, 2);
                }
            }
        }

        // ground shadows for utility poles and wires (under everything dynamic)
        drawPoleShadows(view);

        // live route to the current job
        drawNavRoute();

        drawWedgeOpenGround(view);
        var _bEnterIn = !!(S.anim && S.anim.type === 'enterBuilding' && S.anim.phase === 2);
        var _playerOccluded = _bEnterIn || !!(S.player && !S.player.car && !cityMp.rideId && !S.trainRide && playerOccludedByBuilding(S.player.x, S.player.y));
        drawRemotePlayers(true);
        if (_playerOccluded) drawPlayerFoot();

        // buildings — extruded GTA2-style blocks with lit facades
        for (i = 0; i < S.buildings.length; i++) {
            b = S.buildings[i];
            var lift = Math.min(165, (b.hgt || 24) * 0.8);
            if (b.x + b.w < view.l - 60 || b.x > view.r + 60 || b.y + b.h < view.t - 60 - lift || b.y > view.b + 60) continue;
            if (b.wedge) { drawWedgeBuilding(b, lift); continue; }
            // ground shadow, softer and wider
            var _bg = b._grads;
            if (!_bg) {
                var shG = ctx.createLinearGradient(b.x + 6, b.y + b.h + 4, b.x + 6, b.y + b.h + 18);
                shG.addColorStop(0, 'rgba(0,0,0,.42)');
                shG.addColorStop(1, 'rgba(0,0,0,0)');
                var sideG = ctx.createLinearGradient(b.x + b.w, b.y - lift, b.x + b.w + 8, b.y - lift);
                sideG.addColorStop(0, 'rgba(0,0,0,.46)');
                sideG.addColorStop(1, 'rgba(0,0,0,.22)');
                var wallG = ctx.createLinearGradient(b.x, b.y + b.h - lift, b.x, b.y + b.h + 1);
                wallG.addColorStop(0, 'rgba(255,255,255,0.14)');
                wallG.addColorStop(0.5, 'rgba(255,255,255,0.04)');
                wallG.addColorStop(1, 'rgba(0,0,0,0.18)');
                var roofG = ctx.createLinearGradient(b.x, b.y - lift, b.x, b.y - lift + b.h);
                roofG.addColorStop(0, hexRgba(b.roof, 1));
                roofG.addColorStop(1, 'rgba(0,0,0,0.22)');
                _bg = b._grads = { sh: shG, side: sideG, wall: wallG, roof: roofG };
            }
            ctx.fillStyle = _bg.sh;
            ctx.fillRect(b.x + 6, b.y + b.h + 4, b.w + 8, 16);
            // right side face gives the block real volume
            ctx.fillStyle = _bg.side;
            ctx.beginPath();
            ctx.moveTo(b.x + b.w, b.y - lift);
            ctx.lineTo(b.x + b.w + 8, b.y - lift + 6);
            ctx.lineTo(b.x + b.w + 8, b.y + b.h + 6);
            ctx.lineTo(b.x + b.w, b.y + b.h);
            ctx.closePath();
            ctx.fill();
            // front facade with vertical gradient
            ctx.fillStyle = b.wall;
            ctx.fillRect(b.x, b.y + b.h - lift, b.w, lift + 1);
            ctx.fillStyle = _bg.wall;
            ctx.fillRect(b.x, b.y + b.h - lift, b.w, lift + 1);
            ctx.fillStyle = 'rgba(255,255,255,.08)';
            ctx.fillRect(b.x, b.y + b.h - lift, b.w, 3);
            ctx.fillStyle = 'rgba(0,0,0,.18)';
            ctx.fillRect(b.x, b.y + b.h - 4, b.w, 4);
            // lit windows on the facade, with soft glow
            if (lift > 26 && b.kind !== 'house') {
                var wins = b._wins;
                if (!wins) {
                    wins = b._wins = [];
                    var wcols = Math.max(1, Math.floor(b.w / 58));
                    var wrows = Math.max(1, Math.floor(lift / 42));
                    for (var wr = 0; wr < wrows; wr++) {
                        for (var wc = 0; wc < wcols; wc++) {
                            var lit = hash((b.seed || 1) + wc * 17.3, (b.antX || 1) * 0.13 + wr * 9.1) > 0.3;
                            if (!lit) continue;
                            wins.push({
                                x: b.x + 12 + wc * (b.w - 24) / wcols,
                                y: b.y + b.h - lift + 10 + wr * (lift - 14) / wrows,
                                c: 'rgba(255,224,150,' + (0.55 + hash(wc + wr, b.seed || 3) * 0.4).toFixed(2) + ')'
                            });
                        }
                    }
                }
                ctx.shadowColor = 'rgba(255,224,150,.55)';
                ctx.shadowBlur = 6;
                for (var wi = 0; wi < wins.length; wi++) {
                    var win = wins[wi];
                    ctx.fillStyle = win.c;
                    ctx.fillRect(win.x, win.y, 11, 9);
                }
                ctx.shadowBlur = 0;
            }
            // roof slab, lifted up the screen
            ctx.fillStyle = b.roof;
            ctx.fillRect(b.x, b.y - lift, b.w, b.h);
            ctx.fillStyle = _bg.roof;
            ctx.fillRect(b.x, b.y - lift, b.w, b.h);
            ctx.fillStyle = hexRgba(b.trim, 0.8);
            ctx.fillRect(b.x, b.y - lift, b.w, 2);
            ctx.fillRect(b.x, b.y - lift, 2, b.h);
            ctx.fillStyle = 'rgba(0,0,0,.32)';
            ctx.fillRect(b.x, b.y - lift + b.h - 4, b.w, 3);
            ctx.fillRect(b.x + b.w - 4, b.y - lift, 3, b.h);
            for (var u = 0; u < b.units.length; u++) {
                var un = b.units[u];
                ctx.fillStyle = 'rgba(0,0,0,.3)';
                ctx.fillRect(un.x + 2, un.y - lift + 3, un.w, un.h);
                ctx.fillStyle = '#3a4048';
                ctx.fillRect(un.x, un.y - lift, un.w, un.h);
                ctx.fillStyle = 'rgba(255,255,255,.09)';
                ctx.fillRect(un.x, un.y - lift, un.w, 2);
            }
            if (b.ant) {
                var on = (Math.sin(S.time * 2.4 + b.antX) > 0);
                ctx.fillStyle = on ? '#ff5a5a' : '#5b2222';
                ctx.beginPath();
                ctx.arc(b.antX, b.antY - lift, 2.2, 0, TAU);
                ctx.fill();
            }
            if (b.bay) {
                var bay = b.bay;
                var inHere = S.hidden && S.player && inBay(b, S.player.x, S.player.y);
                ctx.fillStyle = '#0a0e13';
                ctx.fillRect(bay.x, bay.y, bay.w, bay.h);
                ctx.fillStyle = 'rgba(140,170,200,.12)';
                ctx.fillRect(bay.x + 4, bay.y + 4, bay.w - 8, bay.h - 8);
                ctx.strokeStyle = inHere ? 'rgba(125,255,176,.85)' : 'rgba(255,214,102,.42)';
                ctx.lineWidth = 2;
                ctx.strokeRect(bay.x + 1, bay.y + 1, bay.w - 2, bay.h - 2);
                ctx.fillStyle = inHere ? 'rgba(125,255,176,.95)' : 'rgba(255,214,102,.6)';
                ctx.font = '800 7px ' + FONT;
                ctx.textAlign = 'center';
                ctx.fillText('WAREHOUSE', bay.x + bay.w / 2, bay.y + bay.h / 2 + 2.5);
                ctx.textAlign = 'left';
                if (inHere) drawGlow(bay.x + bay.w / 2, bay.y + bay.h / 2, 90, '#7dffb0', 0.16);
            }
        }

        if (S.anim && S.anim.type === 'enterBuilding') drawBuildingEntryDoor(S.anim);

        // park trees and benches
        for (i = 0; i < S.trees.length; i++) {
            var tr = S.trees[i];
            if (tr.x < view.l - 80 || tr.x > view.r + 80 || tr.y < view.t - 80 || tr.y > view.b + 80) continue;
            ctx.fillStyle = 'rgba(0,0,0,.32)';
            ctx.beginPath();
            ctx.ellipse(tr.x + 5, tr.y + 6, tr.r * 0.9, tr.r * 0.7, 0, 0, TAU);
            ctx.fill();
            ctx.fillStyle = tr.shade > 0.5 ? '#245233' : '#1f472c';
            ctx.beginPath();
            ctx.arc(tr.x, tr.y, tr.r, 0, TAU);
            ctx.fill();
            ctx.fillStyle = 'rgba(120,200,130,.16)';
            ctx.beginPath();
            ctx.arc(tr.x - tr.r * 0.25, tr.y - tr.r * 0.25, tr.r * 0.62, 0, TAU);
            ctx.fill();
        }
        for (i = 0; i < S.props.length; i++) {
            var pr = S.props[i];
            if (pr.x < view.l - 220 || pr.x > view.r + 220 || pr.y < view.t - 220 || pr.y > view.b + 220) continue;
            ctx.save();
            ctx.translate(pr.x, pr.y);
            ctx.rotate(pr.a);
            ctx.fillStyle = 'rgba(0,0,0,.3)';
            ctx.fillRect(-pr.w / 2 + 2, -pr.h / 2 + 2, pr.w, pr.h);
            ctx.fillStyle = pr.kind === 'vending' ? VEND_COLORS[pr.vc || 0] : (PROP_COLORS[pr.kind] || '#4a3a2a');
            ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
            if (pr.kind === 'enclosure') {
                ctx.fillStyle = '#1c3a22';
                ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
                ctx.fillStyle = '#16301c';
                ctx.fillRect(-pr.w / 2 + 14, -pr.h / 2 + 14, pr.w - 28, pr.h - 28);
                ctx.strokeStyle = '#c9b98f';
                ctx.lineWidth = 6;
                ctx.strokeRect(-pr.w / 2 + 3, -pr.h / 2 + 3, pr.w - 6, pr.h - 6);
                ctx.fillStyle = '#8b7a55';
                for (var ex = -pr.w / 2 + 10; ex < pr.w / 2; ex += 28) {
                    ctx.fillRect(ex, -pr.h / 2 - 6, 5, 12);
                    ctx.fillRect(ex, pr.h / 2 - 6, 5, 12);
                }
                ctx.fillStyle = '#2a5b8a';
                ctx.beginPath(); ctx.ellipse(pr.w * 0.18, -pr.h * 0.14, 34, 22, 0, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(160,220,245,.4)'; ctx.lineWidth = 2; ctx.stroke();
            } else if (pr.kind === 'crane') {
                ctx.strokeStyle = '#a8b6c2';
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.moveTo(-pr.w / 2 + 6, 0);
                ctx.lineTo(pr.w / 2 - 4, 0);
                ctx.stroke();
                ctx.fillStyle = '#c8d4de';
                ctx.fillRect(pr.w / 2 - 20, -9, 16, 18);
                ctx.fillStyle = 'rgba(255,209,102,.5)';
                ctx.fillRect(-pr.w / 2 + 10, -3, 6, 6);
            } else if (pr.kind === 'plane') {
                ctx.fillStyle = '#dfe8f2';
                ctx.beginPath();
                ctx.ellipse(0, 0, pr.w * 0.3, pr.h * 0.32, 0, 0, TAU);
                ctx.fill();
                ctx.fillStyle = '#b9c8d6';
                ctx.fillRect(-pr.w * 0.08, -pr.h * 0.9, pr.w * 0.16, pr.h * 1.8);
                ctx.fillStyle = '#8fa2b4';
                ctx.fillRect(-pr.w * 0.34, -pr.h * 0.62, pr.w * 0.16, pr.h * 0.24);
            } else if (pr.kind === 'tower') {
                ctx.fillStyle = '#8d9daa';
                ctx.beginPath();
                ctx.arc(0, 0, pr.w * 0.34, 0, TAU);
                ctx.fill();
                ctx.strokeStyle = '#d9e6f2';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(0, -pr.h * 0.9);
                ctx.stroke();
                ctx.fillStyle = '#ff6f91';
                ctx.beginPath();
                ctx.arc(0, -pr.h * 0.9, 4, 0, TAU);
                ctx.fill();
            } else if (pr.kind === 'animal') {
                ctx.fillStyle = '#4b6b4b';
                ctx.beginPath();
                ctx.ellipse(0, 0, pr.w * 0.36, pr.h * 0.3, 0, 0, TAU);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(pr.w * 0.26, 0, pr.h * 0.18, 0, TAU);
                ctx.fill();
                ctx.strokeStyle = '#31502f';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(-pr.w * 0.2, -pr.h * 0.26); ctx.lineTo(-pr.w * 0.28, -pr.h * 0.44);
                ctx.moveTo(-pr.w * 0.2, pr.h * 0.26); ctx.lineTo(-pr.w * 0.28, pr.h * 0.44);
                ctx.stroke();
            } else if (pr.kind === 'marquee') {
                ctx.fillStyle = '#1b1424';
                ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
                var neon = NEON[Math.floor(hash(pr.x, pr.y) * NEON.length) % NEON.length];
                ctx.strokeStyle = hexRgba(neon, 0.95);
                ctx.lineWidth = 3;
                ctx.strokeRect(-pr.w / 2 + 4, -pr.h / 2 + 4, pr.w - 8, pr.h - 8);
                ctx.fillStyle = neon;
                for (var mb = 0; mb < 5; mb++) ctx.fillRect(-pr.w / 2 + 8 + mb * (pr.w - 16) / 5, -pr.h / 2 + 5, 3, 3);
                drawGlow(pr.x, pr.y, 130, neon, 0.22);
            } else if (pr.kind === 'awning') {
                ctx.fillStyle = '#d8d2c6';
                for (var aw = 0; aw < 6; aw++) {
                    ctx.fillStyle = aw % 2 ? '#c4553f' : '#efe6d6';
                    ctx.fillRect(-pr.w / 2 + aw * pr.w / 6, -pr.h / 2, pr.w / 6, pr.h);
                }
            } else if (pr.kind === 'statue') {
                ctx.fillStyle = 'rgba(0,0,0,.35)';
                ctx.beginPath();
                ctx.arc(3, 4, pr.w * 0.36, 0, TAU);
                ctx.fill();
                ctx.fillStyle = '#9c9689';
                ctx.fillRect(-pr.w * 0.34, -pr.h * 0.34, pr.w * 0.68, pr.h * 0.68);
                ctx.fillStyle = '#d6cfbf';
                ctx.beginPath();
                ctx.moveTo(0, -pr.h * 0.55);
                ctx.lineTo(pr.w * 0.14, -pr.h * 0.1);
                ctx.lineTo(-pr.w * 0.14, -pr.h * 0.1);
                ctx.closePath();
                ctx.fill();
            } else if (pr.kind === 'mailbox') {
                ctx.fillStyle = '#7f8e9b';
                ctx.fillRect(-3, -pr.h / 2, 6, pr.h);
                ctx.fillStyle = '#b9c8d6';
                ctx.beginPath();
                ctx.arc(0, -pr.h / 2, 6, 0, TAU);
                ctx.fill();
            } else if (pr.kind === 'watertower') {
                ctx.strokeStyle = '#7b8b99';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(-pr.w / 2, -pr.h / 2); ctx.lineTo(pr.w / 2, pr.h / 2);
                ctx.moveTo(pr.w / 2, -pr.h / 2); ctx.lineTo(-pr.w / 2, pr.h / 2);
                ctx.stroke();
                ctx.fillStyle = '#8fa2b4';
                ctx.beginPath();
                ctx.arc(0, 0, pr.w * 0.34, 0, TAU);
                ctx.fill();
            } else if (pr.kind === 'billboard') {
                ctx.fillStyle = '#1a2029';
                ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
                ctx.fillStyle = 'rgba(255,209,102,.75)';
                ctx.fillRect(-pr.w / 2 + 6, -pr.h / 2 + 5, pr.w - 12, 5);
                ctx.fillStyle = 'rgba(95,231,255,.55)';
                ctx.fillRect(-pr.w / 2 + 6, pr.h / 2 - 10, pr.w * 0.55, 4);
            } else if (pr.kind === 'target_sign') {
                // red bullseye sign in front of the shooting range door
                ctx.fillStyle = '#3a1010';
                roundPath(ctx, -pr.w / 2, -pr.h / 2, pr.w, pr.h, 6);
                ctx.fill();
                ctx.strokeStyle = '#ffb3a8';
                ctx.lineWidth = 2;
                ctx.stroke();
                var _tr = pr.w * 0.36;
                ctx.fillStyle = '#f6f1e8';
                ctx.beginPath(); ctx.arc(0, 0, _tr, 0, TAU); ctx.fill();
                ctx.fillStyle = '#d62828';
                ctx.beginPath(); ctx.arc(0, 0, _tr * 0.74, 0, TAU); ctx.fill();
                ctx.fillStyle = '#f6f1e8';
                ctx.beginPath(); ctx.arc(0, 0, _tr * 0.45, 0, TAU); ctx.fill();
                ctx.fillStyle = '#d62828';
                ctx.beginPath(); ctx.arc(0, 0, _tr * 0.2, 0, TAU); ctx.fill();
                drawGlow(0, 0, 80, '#ff5a4d', 0.26);
            } else if (pr.kind === 'vending') {
                if (pr.smashed) {
                    ctx.fillStyle = '#14171c';
                    ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
                    ctx.strokeStyle = 'rgba(190,220,240,.3)';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(-pr.w / 2 + 3, -2); ctx.lineTo(0, 3); ctx.lineTo(pr.w / 2 - 3, -4);
                    ctx.stroke();
                } else {
                    // glass front with rows of drinks, glowing sign strip at the bottom
                    ctx.fillStyle = 'rgba(200,232,250,.88)';
                    ctx.fillRect(-pr.w / 2 + 3, -pr.h / 2 + 3, pr.w - 6, pr.h * 0.58);
                    for (var vr = 0; vr < 3; vr++) {
                        for (var vc = 0; vc < 3; vc++) {
                            ctx.fillStyle = NEON[Math.floor(hash(pr.x + vc * 7.3, pr.y + vr * 13.1) * NEON.length) % NEON.length];
                            ctx.fillRect(-pr.w / 2 + 4.5 + vc * 3.4, -pr.h / 2 + 5.5 + vr * 4.6, 2.4, 3.4);
                        }
                    }
                    ctx.fillStyle = '#ffd166';
                    ctx.fillRect(-pr.w / 2 + 3, pr.h / 2 - 7, pr.w - 6, 4);
                    drawGlow(pr.x, pr.y, 95, VEND_GLOWS[pr.vc || 0], 0.26);
                }
            } else if (pr.kind === 'lantern') {
                // catenary string with glowing paper lanterns (drawn in local, rotated coords)
                ctx.strokeStyle = 'rgba(40,32,24,.9)';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(-pr.w / 2, 0);
                ctx.quadraticCurveTo(0, 18, pr.w / 2, 0);
                ctx.stroke();
                var ln = Math.max(2, Math.floor(pr.w / 34));
                for (var li = 0; li <= ln; li++) {
                    var t = li / ln;
                    var lx = -pr.w / 2 + pr.w * t;
                    var ly = 2 * (1 - t) * t * 18;      // quadratic bezier sag
                    var warm = 0.75 + 0.25 * Math.sin(S.time * 2.2 + li * 1.7 + pr.x);
                    drawGlow(lx, ly + 8, 26, '#ffb37a', 0.14 * warm + 0.05);
                    ctx.fillStyle = 'rgba(255,150,80,' + (0.88 * warm).toFixed(2) + ')';
                    ctx.beginPath(); ctx.ellipse(lx, ly + 8, 5.5, 7, 0, 0, TAU); ctx.fill();
                    ctx.fillStyle = 'rgba(122,30,20,.9)';
                    ctx.fillRect(lx - 3, ly + 1, 6, 2);
                    ctx.fillRect(lx - 3, ly + 14, 6, 2);
                }
            } else if (pr.kind === 'stall') {
                // yatai food stall: cart body, striped awning, hanging lantern, battery packs
                ctx.fillStyle = '#5a2a1e';
                roundPath(ctx, -pr.w / 2, -pr.h / 2 + 7, pr.w, pr.h - 7, 3); ctx.fill();
                ctx.fillStyle = '#7a3a28';
                for (var plank = 0; plank < 3; plank++) {
                    ctx.fillRect(-pr.w / 2 + 2, -pr.h / 2 + 9 + plank * 5, pr.w - 4, 1.2);
                }
                ctx.fillStyle = '#3a1a12';
                ctx.fillRect(-pr.w / 2 + 2, -pr.h / 2 + 8, pr.w - 4, 2);
                // striped awning with scalloped edge
                for (var si = 0; si < 5; si++) {
                    ctx.fillStyle = si % 2 ? '#f7efe2' : '#c0392b';
                    ctx.fillRect(-pr.w / 2 + si * (pr.w / 5), -pr.h / 2 - 1, pr.w / 5, 8);
                }
                ctx.fillStyle = '#c0392b';
                for (var sc = 0; sc < 5; sc++) {
                    ctx.beginPath();
                    ctx.arc(-pr.w / 2 + sc * (pr.w / 5) + pr.w / 10, -pr.h / 2 + 7, pr.w / 10, 0, Math.PI);
                    ctx.fill();
                }
                ctx.strokeStyle = 'rgba(30,24,18,.9)';
                ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(pr.w / 2 - 5, -pr.h / 2 + 8); ctx.lineTo(pr.w / 2 - 5, -pr.h / 2 + 12); ctx.stroke();
                // seller behind the counter
                ctx.fillStyle = '#f2e6d0';
                ctx.beginPath(); ctx.arc(2, -pr.h / 2 + 2, 3.2, 0, TAU); ctx.fill();
                ctx.fillStyle = '#2a2a3a';
                ctx.fillRect(0, -pr.h / 2 + 5, 5, 6);
                ctx.fillStyle = '#e8e0d0';
                ctx.fillRect(0.5, -pr.h / 2 + 7, 4, 4);
                // battery packs on the counter
                for (var bp = 0; bp < 3; bp++) {
                    var bx = -pr.w / 2 + 6 + bp * 9;
                    ctx.fillStyle = '#2a3a4a';
                    ctx.fillRect(bx, -pr.h / 2 + 10, 7, 5);
                    ctx.fillStyle = '#7dffb0';
                    ctx.fillRect(bx + 1, -pr.h / 2 + 11, 5, 1);
                    ctx.fillStyle = '#ffd166';
                    ctx.fillRect(bx + 5, -pr.h / 2 + 12, 1, 2);
                }
                // hanging lantern
                var stw = 0.75 + 0.25 * Math.sin(S.time * 2.6 + pr.y);
                ctx.fillStyle = 'rgba(255,160,90,' + (0.9 * stw).toFixed(2) + ')';
                ctx.beginPath(); ctx.ellipse(pr.w / 2 - 5, -pr.h / 2 + 15, 3, 4, 0, 0, TAU); ctx.fill();
                drawGlow(0, -2, 55, '#ffb37a', 0.13);
            } else if (pr.kind === 'gasstation') {
                // simple gas station: canopy + pumps
                ctx.fillStyle = '#3a4a5a';
                ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
                ctx.fillStyle = '#5a7a5a';
                ctx.fillRect(-pr.w / 2 + 4, -pr.h / 2 + 4, pr.w - 8, 8);
                ctx.fillStyle = '#d8e8ff';
                ctx.fillRect(-pr.w / 2 + 6, -pr.h / 2 + 14, 6, 12);
                ctx.fillRect(pr.w / 2 - 12, -pr.h / 2 + 14, 6, 12);
                ctx.fillStyle = '#ffd166';
                ctx.fillRect(-pr.w / 2 + 2, pr.h / 2 - 6, pr.w - 4, 4);
                drawGlow(pr.x, pr.y, 80, '#9fe3ff', 0.18);
            }
            if (pr.kind === 'container') {
                ctx.strokeStyle = 'rgba(0,0,0,.35)';
                ctx.lineWidth = 1;
                for (var rib = -pr.w / 2 + 6; rib < pr.w / 2 - 3; rib += 8) {
                    ctx.beginPath();
                    ctx.moveTo(rib, -pr.h / 2 + 2);
                    ctx.lineTo(rib, pr.h / 2 - 2);
                    ctx.stroke();
                }
            }
            ctx.restore();
        }

        // zoo animals roaming inside their enclosures
        for (i = 0; i < S.zooAnimals.length; i++) {
            var za = S.zooAnimals[i];
            if (za.x < view.l - 80 || za.x > view.r + 80 || za.y < view.t - 80 || za.y > view.b + 80) continue;
            drawZooAnimal(za);
        }

        // neon signs
        var _neonGlows = [];
        for (i = 0; i < S.buildings.length; i++) {
            b = S.buildings[i];
            if (!b.neon) continue;
            if (b.x + b.w < view.l - 80 || b.x > view.r + 80 || b.y + b.h < view.t - 80 || b.y > view.b + 80) continue;
            ctx.strokeStyle = hexRgba(b.neon, 0.9);
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(b.x + 9, b.y + 7);
            ctx.lineTo((b.wedge && b.wedge.corner === 2 ? b.x + b.w - b.wedge.c : b.x + b.w) - 9, b.y + 7);
            ctx.stroke();
            _neonGlows.push([b.x + b.w / 2, b.y + 7, 62, b.neon, 0.28]);
        }
        if (_neonGlows.length) drawGlowBatch(_neonGlows);

        // floating shop icons above every tailor and barber shop
        for (i = 0; i < S.buildings.length; i++) {
            b = S.buildings[i];
            if (b.kind !== 'tailor' && b.kind !== 'barber') continue;
            if (b.x + b.w < view.l - 80 || b.x > view.r + 80 || b.y + b.h < view.t - 200 || b.y > view.b + 80) continue;
            var _tl = Math.min(165, (b.hgt || 24) * 0.8);
            var _ix = b.x + b.w / 2, _iy = b.y + b.h - _tl - 26 + Math.sin(S.time * 2.4 + b.x * 0.01) * 4;
                                                   drawGlow(_ix, _iy, 46, b.kind === 'barber' ? '#ff9dcf' : (b.kind === 'phonecase' ? '#b388ff' : (b.kind === 'bar' ? '#ff9d5c' : '#ffd166')), 0.35);
            ctx.save();
            ctx.translate(_ix, _iy);
            if (b.kind === 'tailor') {
                ctx.fillStyle = '#ffd166';
                ctx.beginPath();
                ctx.moveTo(-11, -9);
                ctx.lineTo(-4, -12);
                ctx.quadraticCurveTo(0, -7, 4, -12);
                ctx.lineTo(11, -9);
                ctx.lineTo(15, -2);
                ctx.lineTo(10, 1);
                ctx.lineTo(8, -2);
                ctx.lineTo(8, 11);
                ctx.lineTo(-8, 11);
                ctx.lineTo(-8, -2);
                ctx.lineTo(-10, 1);
                ctx.lineTo(-15, -2);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = '#8a6a1f';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.fillStyle = '#7a2a45';
                ctx.fillRect(-1, -1, 2, 8);
            } else {
                ctx.fillStyle = '#ff9dcf';
                ctx.beginPath();
                ctx.arc(0, -1, 11, Math.PI, TAU);
                ctx.lineTo(11, 5);
                ctx.quadraticCurveTo(6, 2, 4, 11);
                ctx.lineTo(-4, 11);
                ctx.quadraticCurveTo(-6, 2, -11, 5);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = '#8a2f4f';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.strokeStyle = 'rgba(255,255,255,.55)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(-2, -2, 5.5, Math.PI * 1.1, Math.PI * 1.55);
                ctx.stroke();
                ctx.fillStyle = '#8a2f4f';
                ctx.fillRect(-1, -9, 2, 6);
            }
            ctx.restore();
        }

        // floating target icon above the shooting range
        for (i = 0; i < S.buildings.length; i++) {
            b = S.buildings[i];
            if (b.kind !== 'shooting') continue;
            if (b.x + b.w < view.l - 80 || b.x > view.r + 80 || b.y + b.h < view.t - 200 || b.y > view.b + 80) continue;
            var _rgl = Math.min(165, (b.hgt || 24) * 0.8);
            var _rgx = b.x + b.w / 2, _rgy = b.y + b.h - _rgl - 26 + Math.sin(S.time * 2.4 + b.x * 0.01) * 4;
            drawGlow(_rgx, _rgy, 50, '#ff5a4d', 0.4);
            ctx.save();
            ctx.translate(_rgx, _rgy);
            ctx.fillStyle = '#f6f1e8'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
            ctx.fillStyle = '#d62828'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
            ctx.fillStyle = '#f6f1e8'; ctx.beginPath(); ctx.arc(0, 0, 6.2, 0, TAU); ctx.fill();
            ctx.fillStyle = '#d62828'; ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, TAU); ctx.fill();
            ctx.restore();
        }

        if (S.tsunami) {
            var _tsprog = S.tsunami.progress || 0;
            var _g = COAST_DIST;
            if (_g) {
                ctx.save();
                var _i0 = Math.floor(view.l / CELL) - 1, _i1 = Math.ceil(view.r / CELL) + 1;
                var _j0 = Math.floor(view.t / CELL) - 1, _j1 = Math.ceil(view.b / CELL) + 1;
                for (var _ci = _i0; _ci <= _i1; _ci++) {
                    if (_ci < _g.minI || _ci > _g.maxI) continue;
                    for (var _cj = _j0; _cj <= _j1; _cj++) {
                        if (_cj < _g.minJ || _cj > _g.maxJ) continue;
                        if (!isLandBlock(_ci, _cj)) continue;
                        var _cd = _g.dist[(_ci - _g.minI) * _g.H + (_cj - _g.minJ)];
                        if (_cd <= 0) continue;
                        var _a = _tsprog - _cd + 1;
                        if (_a <= 0) continue;
                        if (_a > 1) _a = 1;
                        // water color with subtle variation
                        var _blue = 120 + Math.floor(Math.sin(_ci * 0.7 + _cj * 0.5 + S.time * 1.3) * 25);
                        ctx.fillStyle = 'rgba(20, ' + _blue + ', 200, ' + (0.45 * _a).toFixed(3) + ')';
                        ctx.fillRect(_ci * CELL, _cj * CELL, CELL, CELL);
                        // foam at the wave front
                        if (_cd > _tsprog - 1.2 && _cd <= _tsprog + 0.2) {
                            ctx.fillStyle = 'rgba(220,240,255,' + (0.5 * _a).toFixed(3) + ')';
                            ctx.fillRect(_ci * CELL, _cj * CELL, CELL, CELL);
                        }
                    }
                }
                // animated flow lines
                ctx.globalAlpha = 0.18;
                ctx.strokeStyle = 'rgba(200,230,255,0.6)';
                ctx.lineWidth = 1;
                var _flow = (S.time * 60) % CELL;
                for (var _fl = 0; _fl < 8; _fl++) {
                    var _fy = view.t + ((_fl * 97 + _flow) % (view.b - view.t));
                    ctx.beginPath();
                    ctx.moveTo(view.l, _fy);
                    ctx.lineTo(view.r, _fy + Math.sin(S.time * 2 + _fl) * 3);
                    ctx.stroke();
                }
                ctx.globalAlpha = 1;
                ctx.restore();
            }
        }

        // skid marks
        if (S.skids.length) {
            ctx.strokeStyle = 'rgba(5,6,8,.42)';
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (i = 0; i < S.skids.length; i++) {
                var sk = S.skids[i];
                if (S.time - sk.t > 10) continue;
                if (!inView(sk.x1, sk.y1, 120)) continue;
                ctx.moveTo(sk.x1, sk.y1);
                ctx.lineTo(sk.x2, sk.y2);
            }
            ctx.stroke();
            ctx.lineCap = 'butt';
        }

        // mission marker
        if (S.mission) drawMissionMarker(view);
        if (S.heist) drawHeistMarker(view);
        if (S.waypoint) {
            drawGlow(S.waypoint.x, S.waypoint.y, 110, '#ffd166', 0.34);
            ctx.save();
            ctx.translate(S.waypoint.x, S.waypoint.y);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#ffd166';
            ctx.strokeStyle = 'rgba(8,12,18,.8)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.rect(-17, -17, 34, 34);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }

        // phone store icon
        for (i = 0; i < S.buildings.length; i++) {
            b = S.buildings[i];
            if (b.kind !== 'phone_store') continue;
            if (b.x + b.w < view.l - 60 || b.x > view.r + 60 || b.y + b.h < view.t - 60 || b.y > view.b + 60) continue;
            ctx.save();
            ctx.font = 'bold 28px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#5fe7ff';
            ctx.fillText('\ud83d\udcf1', b.x + b.w / 2, b.y - 8);
            ctx.restore();
        }
        for (i = 0; i < S.buildings.length; i++) {
            b = S.buildings[i];
            if (b.kind !== 'phonecase') continue;
            if (b.x + b.w < view.l - 60 || b.x > view.r + 60 || b.y + b.h < view.t - 60 || b.y > view.b + 60) continue;
            ctx.save();
            ctx.font = 'bold 28px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#b388ff';
            ctx.fillText('\ud83d\udcf1', b.x + b.w / 2, b.y - 8);
            ctx.restore();
        }

        // pickups (only near the camera)
        for (i = 0; i < S.pickups.length; i++) {
            var pk3 = S.pickups[i];
            if (pk3.x < view.l - 60 || pk3.x > view.r + 60 || pk3.y < view.t - 60 || pk3.y > view.b + 60) continue;
            drawPickup(pk3);
        }

        // peds (only near the camera)
        for (i = 0; i < S.peds.length; i++) {
            var pd3 = S.peds[i];
            if (pd3.x < view.l - 90 || pd3.x > view.r + 90 || pd3.y < view.t - 90 || pd3.y > view.b + 90) continue;
            drawPed(pd3);
        }

        // police on foot (only near the camera)
        for (i = 0; i < S.footCops.length; i++) {
            var fc = S.footCops[i];
            if (!fc || fc.x < view.l - 90 || fc.x > view.r + 90 || fc.y < view.t - 90 || fc.y > view.b + 90) continue;
            drawFootCop(fc);
        }

        // player climbing into a car is drawn under the car body so the roof hides them
        var _enterInCar = !!(S.anim && S.anim.type === 'enter' && S.anim.phase === 2);
        if (_enterInCar && !S.player.car && !cityMp.rideId && !S.trainRide && !_playerOccluded) drawPlayerFoot();

        // cars — only near the camera (helis and boats are drawn above the water after the island clip)
        for (i = 0; i < S.cars.length; i++) {
            var dc = S.cars[i];
            if (dc.x < view.l - 140 || dc.x > view.r + 140 || dc.y < view.t - 140 || dc.y > view.b + 140) continue;
            if (dc.heli || dc.boat) continue;
            drawCar(dc);
        }

        // Vespera Beltway train, stations and car crossings
        if (S.train) {
            for (var tci = 0; tci < 3; tci++) {
                var tt = ((S.train.t - tci * 120) % TRAIN_PERIM + TRAIN_PERIM) % TRAIN_PERIM;
                var tp = trainPoint(tt);
                if (tp.x < view.l - 220 || tp.x > view.r + 220 || tp.y < view.t - 220 || tp.y > view.b + 220) continue;
                ctx.save();
                ctx.translate(tp.x, tp.y);
                ctx.rotate(tp.ang);
                // shadow
                ctx.fillStyle = 'rgba(0,0,0,.35)';
                ctx.beginPath(); ctx.ellipse(0, 0, 58, 18, 0, 0, TAU); ctx.fill();
                // body
                var body = tci === 0 ? '#e6edf5' : '#b8c4d2';
                ctx.fillStyle = body;
                roundPath(ctx, -55, -15, 110, 30, 6); ctx.fill();
                // roof
                ctx.fillStyle = 'rgba(255,255,255,.18)';
                roundPath(ctx, -53, -15, 106, 8, 4); ctx.fill();
                // red belt stripe
                ctx.fillStyle = '#e04b3a'; ctx.fillRect(-55, -2.5, 110, 5);
                // windows
                ctx.fillStyle = '#1b2c3f';
                for (var twi = -46; twi <= 30; twi += 16) { ctx.fillRect(twi, -9, 11, 18); ctx.fillStyle = 'rgba(120,180,230,.35)'; ctx.fillRect(twi + 1, -8, 9, 16); ctx.fillStyle = '#1b2c3f'; }
                // door line on lead car
                if (tci === 0) { ctx.strokeStyle = 'rgba(20,30,40,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-8, -15); ctx.lineTo(-8, 15); ctx.stroke(); }
                // wheels
                ctx.fillStyle = '#1a1f26';
                for (var wxi = -40; wxi <= 40; wxi += 26) { ctx.beginPath(); ctx.arc(wxi, -17, 4.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(wxi, 17, 4.5, 0, TAU); ctx.fill(); }
                // coupler to next car
                if (tci < 2) { ctx.fillStyle = '#6a7585'; ctx.fillRect(52, -3, 6, 6); }
                // outline
                ctx.strokeStyle = '#16202c'; ctx.lineWidth = 1.6; roundPath(ctx, -55, -15, 110, 30, 6); ctx.stroke();
                // headlights (lead car front)
                if (tci === 0) {
                    ctx.fillStyle = '#fff5c2';
                    ctx.beginPath(); ctx.arc(52, -8, 3.5, 0, TAU); ctx.fill();
                    ctx.beginPath(); ctx.arc(52, 8, 3.5, 0, TAU); ctx.fill();
                    ctx.fillStyle = 'rgba(255,245,194,.25)';
                    ctx.beginPath(); ctx.arc(62, 0, 12, 0, TAU); ctx.fill();
                }
                // tail light (last car rear)
                if (tci === 2) {
                    ctx.fillStyle = '#ff4040';
                    ctx.beginPath(); ctx.arc(-52, -8, 2.5, 0, TAU); ctx.fill();
                    ctx.beginPath(); ctx.arc(-52, 8, 2.5, 0, TAU); ctx.fill();
                }
                ctx.restore();
            }
        }
        for (var tsi = 0; tsi < TRAIN_STATIONS.length; tsi++) {
            var stn = TRAIN_STATIONS[tsi];
            if (stn.x < view.l - 300 || stn.x > view.r + 300 || stn.y < view.t - 300 || stn.y > view.b + 300) continue;
            ctx.save();
            ctx.translate(stn.x, stn.y);
            ctx.rotate(tsi * Math.PI / 2);
            // platform deck with tactile edge
            ctx.fillStyle = '#8b95a3';
            roundPath(ctx, -140, 24, 280, 46, 4); ctx.fill();
            ctx.fillStyle = '#e8edf3';
            roundPath(ctx, -138, 28, 276, 16, 2); ctx.fill();
            ctx.fillStyle = '#ffd166';
            ctx.fillRect(-138, 24, 276, 4);
            // canopy pillars and roof
            ctx.fillStyle = '#39434f';
            for (var spi = -110; spi <= 110; spi += 55) ctx.fillRect(spi - 2, 44, 4, 28);
            ctx.fillStyle = '#232c36';
            roundPath(ctx, -114, 70, 228, 12, 3); ctx.fill();
            ctx.fillStyle = '#3d4a59';
            roundPath(ctx, -114, 70, 228, 4, 2); ctx.fill();
            // benches
            ctx.fillStyle = '#6d4c33';
            ctx.fillRect(-78, 50, 34, 7);
            ctx.fillRect(44, 50, 34, 7);
            ctx.fillStyle = '#4b3322';
            ctx.fillRect(-72, 57, 4, 8); ctx.fillRect(-54, 57, 4, 8);
            ctx.fillRect(50, 57, 4, 8); ctx.fillRect(68, 57, 4, 8);
            // ticket machine
            ctx.fillStyle = '#1f6fd1';
            roundPath(ctx, 88, 40, 22, 30, 3); ctx.fill();
            ctx.fillStyle = '#d7ecff';
            ctx.fillRect(92, 44, 14, 10);
            ctx.fillStyle = '#ffd166';
            ctx.fillRect(92, 58, 14, 4);
            // hanging station sign
            ctx.fillStyle = '#121a24';
            roundPath(ctx, -74, 34, 148, 18, 4); ctx.fill();
            ctx.strokeStyle = 'rgba(255,209,102,.55)'; ctx.lineWidth = 1; ctx.stroke();
            ctx.fillStyle = '#ffd166'; ctx.font = '800 10px ' + FONT; ctx.textAlign = 'center';
            ctx.fillText(stn.name + ' \u00b7 \u00a5500', 0, 47);
            var _trainHere = S.train && S.train.stopT > 0 && Math.abs(S.train.t - stn.t) < 5;
            if (_trainHere) {
                var _bp = 0.7 + Math.sin(S.time * 6) * 0.3;
                ctx.globalAlpha = _bp;
                ctx.fillStyle = '#7dffb0';
                ctx.font = '800 11px ' + FONT;
                ctx.fillText(S.trainRide ? 'PRESS E TO EXIT' : 'PRESS E TO BOARD', 0, 18);
                ctx.globalAlpha = 1;
            }
            ctx.restore();
        }
        for (var cxi = 0; cxi < 4; cxi++) {
            for (var cxs = 0; cxs < 2; cxs++) {
                var ctp = trainPoint((cxi + (cxs ? 0.28 : 0.72)) * TRAIN_SIDE);
                if (ctp.x < view.l - 100 || ctp.x > view.r + 100 || ctp.y < view.t - 100 || ctp.y > view.b + 100) continue;
                // gate down if a train is near
                var gateDown = false;
                if (S.train) {
                    for (var gti = 0; gti < 3; gti++) {
                        var gtt = ((S.train.t - gti * 120) % TRAIN_PERIM + TRAIN_PERIM) % TRAIN_PERIM;
                        var gtp = trainPoint(gtt);
                        if (Math.hypot(gtp.x - ctp.x, gtp.y - ctp.y) < 230) { gateDown = true; break; }
                    }
                }
                ctx.save(); ctx.translate(ctp.x, ctp.y); ctx.rotate(ctp.ang);
                // road surface
                ctx.fillStyle = 'rgba(225,230,238,.85)'; ctx.fillRect(-16, -42, 32, 84);
                ctx.fillStyle = '#1c2129';
                for (var ckd = -36; ckd < 40; ckd += 16) ctx.fillRect(-16, ckd, 32, 7);
                ctx.fillStyle = '#ffd166'; ctx.fillRect(-3, -42, 6, 84);
                // gate posts
                ctx.fillStyle = '#d9dee6';
                ctx.fillRect(-26, -46, 6, 14);
                ctx.fillRect(20, -46, 6, 14);
                ctx.fillRect(-26, 32, 6, 14);
                ctx.fillRect(20, 32, 6, 14);
                // gate arms
                if (gateDown) {
                    ctx.fillStyle = '#e04b3a';
                    ctx.fillRect(-46, -6, 92, 5);
                    ctx.fillStyle = '#ffd166';
                    for (var gai = -40; gai < 44; gai += 12) ctx.fillRect(gai, -6, 6, 5);
                } else {
                    ctx.fillStyle = '#7dffb0';
                    ctx.fillRect(-26, -46, 6, 6);
                    ctx.fillRect(20, -46, 6, 6);
                    ctx.fillRect(-26, 40, 6, 6);
                    ctx.fillRect(20, 40, 6, 6);
                }
                ctx.restore();
            }
        }
        // public-city ghost drivers
        drawRemotePlayers();
        // other players' shared taxis
        drawRemoteTaxis();
        // other players' police / officers / choppers / tanks (visual only)
        drawRemoteUnits();

        // player on foot (a passenger is inside someone else's car)
        if (!S.player.car && !cityMp.rideId && !S.trainRide && !_playerOccluded && !_enterInCar) drawPlayerFoot();
        if (S.anim && S.anim.type === 'arrest') drawArrestAnim(S.anim);

        // bullets (only near the camera)
        for (i = 0; i < S.bullets.length; i++) {
            var bu = S.bullets[i];
            if (!inView(bu.x, bu.y, 60)) continue;
            if (bu.shell) {
                drawGlow(bu.x, bu.y, 30, '#ff9d5c', 0.45);
                ctx.strokeStyle = 'rgba(255,170,90,.45)';
                ctx.lineWidth = 4;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(bu.x, bu.y);
                ctx.lineTo(bu.x - bu.vx * 0.012, bu.y - bu.vy * 0.012);
                ctx.stroke();
                ctx.fillStyle = '#ffe2a0';
                ctx.beginPath();
                ctx.arc(bu.x, bu.y, 4.2, 0, TAU);
                ctx.fill();
                ctx.fillStyle = '#ff7a3d';
                ctx.beginPath();
                ctx.arc(bu.x - bu.vx * 0.006, bu.y - bu.vy * 0.006, 2.4, 0, TAU);
                ctx.fill();
            } else {
                var _isCop = bu.from === 'cop';
                var _btx = bu.x - bu.vx * 0.05, _bty = bu.y - bu.vy * 0.05;
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.lineCap = 'round';
                var _tg = ctx.createLinearGradient(_btx, _bty, bu.x, bu.y);
                _tg.addColorStop(0, _isCop ? 'rgba(255,90,70,0)' : 'rgba(255,160,60,0)');
                _tg.addColorStop(0.55, _isCop ? 'rgba(255,110,85,.24)' : 'rgba(255,190,85,.28)');
                _tg.addColorStop(1, _isCop ? 'rgba(255,165,140,.75)' : 'rgba(255,232,170,.82)');
                ctx.strokeStyle = _tg;
                ctx.lineWidth = 8.5;
                ctx.beginPath();
                ctx.moveTo(bu.x, bu.y);
                ctx.lineTo(_btx, _bty);
                ctx.stroke();
                ctx.strokeStyle = _isCop ? 'rgba(255,120,95,.3)' : 'rgba(255,170,70,.3)';
                ctx.lineWidth = 4.2;
                ctx.beginPath();
                ctx.moveTo(bu.x, bu.y);
                ctx.lineTo(bu.x - bu.vx * 0.028, bu.y - bu.vy * 0.028);
                ctx.stroke();
                var _cg = ctx.createLinearGradient(_btx, _bty, bu.x, bu.y);
                _cg.addColorStop(0, _isCop ? 'rgba(255,190,160,0)' : 'rgba(255,245,200,0)');
                _cg.addColorStop(0.5, _isCop ? 'rgba(255,220,200,.8)' : 'rgba(255,250,225,.88)');
                _cg.addColorStop(1, '#fffdf2');
                ctx.strokeStyle = _cg;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(bu.x, bu.y);
                ctx.lineTo(bu.x - bu.vx * 0.032, bu.y - bu.vy * 0.032);
                ctx.stroke();
                ctx.globalCompositeOperation = 'source-over';
                ctx.fillStyle = _isCop ? '#fff0e8' : '#fffdf0';
                ctx.beginPath();
                ctx.arc(bu.x, bu.y, 1.9, 0, TAU);
                ctx.fill();
                drawGlow(bu.x, bu.y, 10, _isCop ? '#ff9a85' : '#ffd88a', 0.48);
                ctx.restore();
            }
        }

        // particles (only what's near the camera)
        for (i = 0; i < S.parts.length; i++) {
            var pa = S.parts[i];
            if (pa.x < view.l - 60 || pa.x > view.r + 60 || pa.y < view.t - 60 || pa.y > view.b + 60) continue;
            var a = Math.max(0, pa.life / pa.max);
            if (pa.kind === 'smoke') {
                ctx.fillStyle = hexRgba(pa.color || '#5a6068', a * 0.42);
                ctx.beginPath();
                ctx.arc(pa.x, pa.y, pa.size, 0, TAU);
                ctx.fill();
            } else if (pa.kind === 'fire') {
                ctx.fillStyle = 'rgba(255,' + Math.floor(120 + 110 * a) + ',60,' + (a * 0.85).toFixed(3) + ')';
                ctx.beginPath();
                ctx.arc(pa.x, pa.y, pa.size, 0, TAU);
                ctx.fill();
            } else if (pa.kind === 'casing') {
                ctx.save();
                ctx.translate(pa.x, pa.y);
                ctx.rotate(pa.rot || 0);
                ctx.globalAlpha = Math.min(1, a * 2.2);
                ctx.fillStyle = '#f2c15a';
                ctx.fillRect(-pa.size, -pa.size * 0.42, pa.size * 2, pa.size * 0.84);
                ctx.fillStyle = 'rgba(255,246,205,.85)';
                ctx.fillRect(-pa.size * 0.6, -pa.size * 0.36, pa.size * 0.55, pa.size * 0.3);
                ctx.restore();
            } else if (pa.kind === 'blood') {
                ctx.fillStyle = 'rgba(255,58,82,' + (a * 0.9).toFixed(3) + ')';
                ctx.beginPath();
                ctx.ellipse(pa.x, pa.y, pa.size * 1.25, pa.size * 0.72, Math.atan2(pa.vy, pa.vx), 0, TAU);
                ctx.fill();
            } else if (pa.kind === 'shock') {
                ctx.strokeStyle = hexRgba(pa.color || '#ffd166', a * 0.72);
                ctx.lineWidth = Math.max(1, 4 * a);
                ctx.beginPath();
                ctx.arc(pa.x, pa.y, pa.size, 0, TAU);
                ctx.stroke();
            } else if (pa.kind === 'dmgtext') {
                ctx.save();
                ctx.globalAlpha = Math.min(1, a * 2.2);
                ctx.font = '800 ' + (16 + (1 - a) * 6).toFixed(1) + 'px ' + FONT;
                ctx.textAlign = 'center';
                ctx.lineWidth = 5;
                ctx.strokeStyle = 'rgba(20,4,8,.9)';
                ctx.strokeText(pa.text, pa.x, pa.y);
                ctx.fillStyle = pa.color || '#ff8a9a';
                ctx.fillText(pa.text, pa.x, pa.y);
                ctx.restore();
            } else if (pa.kind === 'snow') {
                // tumbling snowflake
                ctx.save();
                ctx.translate(pa.x, pa.y);
                ctx.rotate(Math.sin(S.time * 1.4 + pa.x * 0.05) * 0.8);
                ctx.strokeStyle = hexRgba(pa.color, a * 0.85);
                ctx.lineWidth = Math.max(1, pa.size * 0.3);
                ctx.lineCap = 'round';
                for (var sk = 0; sk < 3; sk++) {
                    var sang = (Math.PI / 3) * sk;
                    ctx.beginPath();
                    ctx.moveTo(-Math.cos(sang) * pa.size, -Math.sin(sang) * pa.size);
                    ctx.lineTo(Math.cos(sang) * pa.size, Math.sin(sang) * pa.size);
                    ctx.stroke();
                }
                ctx.restore();
            } else {
                ctx.strokeStyle = hexRgba(pa.color || '#ffe6a8', a * 0.9);
                ctx.lineWidth = pa.size;
                ctx.beginPath();
                ctx.moveTo(pa.x, pa.y);
                ctx.lineTo(pa.x - pa.vx * 0.02, pa.y - pa.vy * 0.02);
                ctx.stroke();
            }
        }

        if (S.tornado) {
            var _tn = S.tornado;
            var _cx = _tn.x, _cy = _tn.y;
            var _age = S.time - _tn.start;
            var _a = Math.max(0, 1 - _age / _tn.dur);
            ctx.save();
            var _grd = ctx.createRadialGradient(_cx, _cy, 0, _cx, _cy, 900);
            _grd.addColorStop(0, 'rgba(180,220,255,' + (0.35 * _a).toFixed(3) + ')');
            _grd.addColorStop(0.5, 'rgba(120,180,255,' + (0.18 * _a).toFixed(3) + ')');
            _grd.addColorStop(1, 'rgba(120,180,255,0)');
            ctx.fillStyle = _grd;
            ctx.beginPath(); ctx.arc(_cx, _cy, 900, 0, TAU); ctx.fill();
            ctx.globalAlpha = _a;
            for (var _r = 0; _r < 6; _r++) {
                var _rr = 75 + _r * 100;
                var _ang = S.time * (2.2 + _r * 0.35) + _r * 1.1;
                ctx.strokeStyle = 'rgba(200,235,255,' + (0.55 - _r * 0.07).toFixed(3) + ')';
                ctx.lineWidth = Math.max(1, 3.5 - _r * 0.4);
                ctx.beginPath();
                ctx.arc(_cx, _cy, _rr, _ang, _ang + Math.PI * 1.5);
                ctx.stroke();
            }
            for (var _arm = 0; _arm < 3; _arm++) {
                ctx.strokeStyle = 'rgba(230,245,255,' + (0.85 - _arm * 0.2).toFixed(3) + ')';
                ctx.lineWidth = Math.max(1, 2.6 - _arm * 0.4);
                ctx.beginPath();
                for (var _s = 0; _s <= 72; _s++) {
                    var _frac = _s / 72;
                    var _rr2 = 20 + _frac * 500;
                    var _ang2 = _frac * Math.PI * 5 + S.time * (3.2 + _arm * 0.6) + _arm * 2.09;
                    var _px = _cx + Math.cos(_ang2) * _rr2;
                    var _py = _cy + Math.sin(_ang2) * _rr2;
                    if (_s === 0) ctx.moveTo(_px, _py); else ctx.lineTo(_px, _py);
                }
                ctx.stroke();
            }
            ctx.fillStyle = 'rgba(255,240,200,' + (0.9 * _a).toFixed(3) + ')';
            for (var _d = 0; _d < 16; _d++) {
                var _da = S.time * 2.4 + _d * 0.39;
                var _dr = 125 + (_d % 6) * 70;
                var _dx = _cx + Math.cos(_da) * _dr;
                var _dy = _cy + Math.sin(_da) * _dr;
                ctx.beginPath(); ctx.arc(_dx, _dy, 1.8 + (_d % 3), 0, TAU); ctx.fill();
            }
            ctx.strokeStyle = 'rgba(200,235,255,' + (0.22 * _a).toFixed(3) + ')';
            ctx.lineWidth = 1.2;
            for (var _w = 0; _w < 12; _w++) {
                var _wa = S.time * 1.3 + _w * 0.52;
                ctx.beginPath();
                ctx.moveTo(_cx, _cy);
                ctx.lineTo(_cx + Math.cos(_wa) * 300, _cy + Math.sin(_wa) * 300);
                ctx.stroke();
            }
            if (Math.sin(S.time * 0.9) > 0.93) {
                ctx.globalAlpha = 0.35 * _a;
                ctx.fillStyle = '#ffffff';
                ctx.beginPath(); ctx.arc(_cx, _cy, 400, 0, TAU); ctx.fill();
                ctx.globalAlpha = _a;
            }
            ctx.fillStyle = 'rgba(15,25,40,' + (0.9 * _a).toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(_cx, _cy, 26, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(220,240,255,' + (0.7 * _a).toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(_cx, _cy, 11, 0, TAU); ctx.fill();
            ctx.restore();
        }

        // overhead layer: power lines + denchu above characters/vehicles, under roofs and UI
        drawOverhead(view);
        ctx.restore();
        drawShoreline();
        drawWaterVehicles(view);
    }

    function drawHeistMarker(view) {
        var h = S.heist;
        if (!h) return;
        var tp = heistTargetPoint();
        if (!tp) return;
        if (tp.x < view.l - 140 || tp.x > view.r + 140 || tp.y < view.t - 140 || tp.y > view.b + 140) return;
        var color = h.stage === 'escape' ? '#7dffb0' : '#ff9d5c';
        var pulse = 1 + Math.sin(S.time * 4.2) * 0.08;
        ctx.fillStyle = hexRgba(color, 0.1);
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 60 * pulse, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexRgba(color, 0.8);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 46 * pulse, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = hexRgba(color, 0.35);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 66 * pulse, 0, TAU);
        ctx.stroke();
        drawGlow(tp.x, tp.y, 110, color, 0.24);
        ctx.fillStyle = color;
        ctx.font = '800 10px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText(h.stage === 'escape' ? 'DROP' : 'BANK', tp.x, tp.y + 4);
        if (h.stage === 'escape') {
            ctx.font = '700 9px ' + FONT;
            ctx.fillText(Math.max(0, Math.ceil(h.timer)) + 's', tp.x, tp.y + 18);
        }
        ctx.textAlign = 'left';
    }

    function drawMissionMarker(view) {
        var m = S.mission;
        if (!m || (m.x < view.l - 120 || m.x > view.r + 120 || m.y < view.t - 120 || m.y > view.b + 120)) return;
        var color = m.stage === 'deliver' ? '#7dffb0' : '#ffd166';
        var pulse = 1 + Math.sin(S.time * 4) * 0.08;
        ctx.fillStyle = hexRgba(color, 0.12);
        ctx.beginPath();
        ctx.arc(m.x, m.y, 52 * pulse, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexRgba(color, 0.8);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 40 * pulse, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = hexRgba(color, 0.4);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 58 * pulse, 0, TAU);
        ctx.stroke();
        drawGlow(m.x, m.y, 90, color, 0.22);
        if (m.stage === 'idle') {
            ctx.fillStyle = color;
            ctx.font = '700 11px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('JOB', m.x, m.y + 4);
        }
    }

    function drawPickup(pk) {
        if (!inView(pk.x, pk.y, 60)) return;
        var bob = Math.sin(pk.t * 3 + pk.x) * 4;
        var y = pk.y + bob;
        if (pk.kind === 'bag') {
            drawGlow(pk.x, y, 46, '#ffd166', 0.28);
            ctx.fillStyle = '#3a2a0a';
            ctx.strokeStyle = '#ffd166';
            ctx.lineWidth = 2;
            roundPath(ctx, pk.x - 12, y - 9, 24, 18, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ffe08a';
            ctx.font = '800 10px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('\u00a5', pk.x, y + 4);
            return;
        }
        if (pk.kind === 'cash') {
            drawGlow(pk.x, y, 46, '#7dffb0', 0.25);
            ctx.fillStyle = '#173d2a';
            ctx.strokeStyle = '#7dffb0';
            ctx.lineWidth = 2;
            roundPath(ctx, pk.x - 10, y - 7, 20, 14, 3);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#9dffc9';
            ctx.font = '800 11px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('\u00a5', pk.x, y + 4);
        } else {
            drawGlow(pk.x, y, 46, '#ff8fa3', 0.22);
            ctx.fillStyle = '#3a1820';
            ctx.strokeStyle = '#ff8fa3';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pk.x, y, 9, 0, TAU);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ffd9df';
            ctx.fillRect(pk.x - 1.5, y - 5, 3, 10);
            ctx.fillRect(pk.x - 5, y - 1.5, 10, 3);
        }
    }

    function drawScooterBody(ped) {
        // mobility scooter, drawn under the rider in local walking space
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath();
        ctx.ellipse(0, 3.4, 9, 4, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#0a0f15';
        ctx.beginPath();
        ctx.arc(-7, -4, 2.1, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-7, 4, 2.1, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(7, -4, 2.1, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(7, 4, 2.1, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(190,210,225,.25)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(-7, -4, 1.1, 0, TAU);
        ctx.arc(7, 4, 1.1, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = ped.color;
        roundPath(ctx, -9, -3.2, 18, 6.4, 2.6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.5)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.fillStyle = '#151f2b';
        roundPath(ctx, -5.5, -2.5, 8, 5, 1.5);
        ctx.fill();
        ctx.fillStyle = '#b9c7d4';
        roundPath(ctx, 6.3, -3.1, 3.1, 6.2, 1.1);
        ctx.fill();
        ctx.strokeStyle = '#596b7c';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(7.8, -3.4);
        ctx.lineTo(9.2, -6.1);
        ctx.stroke();
        ctx.fillStyle = '#f0c96a';
        ctx.beginPath();
        ctx.arc(9.2, -6.2, 1, 0, TAU);
        ctx.fill();
    }

    var pedSpriteCache = {}, pedSpriteKeys = [], PED_SPRITE_MAX = 512;

    function pedSpriteFor(ped, strideQ) {
        var key = (ped.color || '') + '|' + (ped.skin || '') + '|' + (ped.pants || '') + '|' + (ped.hair || '') + '|' + (ped.hairStyle || '') + '|' + (ped.bag ? (ped.bagType || 'school') : '') + '|' + (ped.hat || '') + '|' + strideQ;
        var sp = pedSpriteCache[key];
        if (sp) return sp;
        var c = document.createElement('canvas');
        c.width = c.height = 32;
        var g = c.getContext('2d');
        g.setTransform(1, 0, 0, 1, 16, 16);
        var realCtx = ctx;
        ctx = g;
        var tmp = Object.create(ped);
        tmp.x = 0; tmp.y = 0; tmp.angle = 0; tmp.state = 'walk'; tmp.scooter = false;
        tmp.anim = Math.asin(Math.max(-1, Math.min(1, strideQ / 4)));
        tmp._spriteRendering = true;
        drawPed(tmp);
        ctx = realCtx;
        pedSpriteCache[key] = c;
        pedSpriteKeys.push(key);
        if (pedSpriteKeys.length > PED_SPRITE_MAX) {
            delete pedSpriteCache[pedSpriteKeys.shift()];
        }
        return c;
    }

    function drawPed(ped) {
        if (!ped._spriteRendering && !inView(ped.x, ped.y, 40)) return;
        if (!ped._spriteRendering && cityAvoidDebug && ped._hlUntil && ped._hlUntil > (S.time || 0)) {
            var _pp = 0.5 + 0.5 * Math.sin((S.time || 0) * 8);
            ctx.save();
            ctx.strokeStyle = 'rgba(255,60,60,' + (0.6 + _pp * 0.4).toFixed(2) + ')';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(ped.x, ped.y, 16 + _pp * 6, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        // The city runs most of the time at a wide zoom where the walked sprite
        // is a dozen pixels tall: draw a cheap silhouette instead of the full body.
        if (!ped._spriteRendering && S.cam.zoom < 0.8) { drawPedLite(ped); return; }
        if (!ped._spriteRendering && ped.state !== 'thrown' && ped.state !== 'down' && !ped.scooter) {
            var _strideQ = Math.round(Math.sin(ped.anim) * 2) * 2;
            var _ps = pedSpriteFor(ped, _strideQ);
            ctx.save();
            ctx.translate(ped.x, ped.y);
            ctx.rotate(ped.angle);
            ctx.drawImage(_ps, -16, -16, 32, 32);
            ctx.restore();
            return;
        }
        var skin = ped.skin || '#d8a67c';
        var pants = ped.pants || '#161b23';
        var hair = ped.hair || '#2a1d15';
        ctx.save();
        ctx.translate(ped.x, ped.y);
        if (ped.state === 'thrown') {
            var _lift = Math.max(0, Math.min(1, (ped.z || 0) / 44));
            var _fl = Math.sin((ped.airT || 0) * 22) * 2.2;
            ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0.16, 0.38 - _lift * 0.2).toFixed(2) + ')';
            ctx.beginPath();
            ctx.ellipse(1.5, 4.2, 12.4 - _lift * 4.4, 6.2 - _lift * 2, 0, 0, TAU);
            ctx.fill();
            ctx.save();
            ctx.translate(0, -_lift * 7);
            var _sc = 1 + _lift * 0.34;
            ctx.scale(_sc, _sc);
            ctx.rotate(ped.angle + 0.9);
            ctx.strokeStyle = pants;
            ctx.lineWidth = 2.7;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-1, -2.2);
            ctx.lineTo(-8.6, -6.6 - _fl);
            ctx.moveTo(-1, 2.2);
            ctx.lineTo(-8.9, 5.6 + _fl);
            ctx.stroke();
            ctx.strokeStyle = '#0a0d12';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-8.6, -6.6 - _fl);
            ctx.lineTo(-10.6, -5.2 - _fl);
            ctx.moveTo(-8.9, 5.6 + _fl);
            ctx.lineTo(-10.9, 6.8 + _fl);
            ctx.stroke();
            ctx.fillStyle = ped.color;
            ctx.beginPath();
            ctx.ellipse(0, 0, 8.6, 5.2, 0, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.55)';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.17)';
            ctx.beginPath();
            ctx.ellipse(-0.8, -1.3, 5.6, 2, 0, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = ped.color;
            ctx.lineWidth = 2.3;
            ctx.beginPath();
            ctx.moveTo(1, -3.4);
            ctx.lineTo(6.4 + _fl, -8.2);
            ctx.moveTo(1, 3.4);
            ctx.lineTo(6.2 - _fl, 8);
            ctx.stroke();
            ctx.fillStyle = skin;
            ctx.beginPath();
            ctx.arc(6.6 + _fl, -8.3, 1.45, 0, TAU);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(6.4 - _fl, 8.1, 1.45, 0, TAU);
            ctx.fill();
            ctx.fillStyle = skin;
            ctx.beginPath();
            ctx.arc(8.2, 0, 3.55, 0, TAU);
            ctx.fill();
            ctx.fillStyle = hair;
            ctx.beginPath();
            ctx.arc(7.5, 0, 3.1, Math.PI * 0.52, Math.PI * 1.48);
            ctx.fill();
            if (ped.bag) {
                ctx.fillStyle = '#202833';
                roundPath(ctx, -5.2, 1.8, 4.2, 3.2, 1);
                ctx.fill();
            }
            ctx.restore();
            ctx.restore();
            return;
        }
        if (ped.state === 'down') {
            var _settle = ped.landT > 0 ? ped.landT / 0.26 : 0;
            if (_settle > 0) {
                var _wob = Math.sin(_settle * Math.PI * 3) * _settle * 0.1;
                ctx.scale(1 + _wob, 1 - _wob);
            }
            ctx.rotate(ped.angle + 0.9);
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            ctx.beginPath();
            ctx.ellipse(2, 4, 11, 6.4, 0, 0, TAU);
            ctx.fill();
            // sprawled legs
            ctx.strokeStyle = pants;
            ctx.lineWidth = 2.7;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-1, -2.2);
            ctx.lineTo(-8, -6.4);
            ctx.moveTo(-1, 2.2);
            ctx.lineTo(-9, 5.2);
            ctx.stroke();
            // jacket and shoulders
            ctx.fillStyle = ped.color;
            ctx.beginPath();
            ctx.ellipse(0, 0, 8.4, 5.2, 0, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.55)';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,.16)';
            ctx.beginPath();
            ctx.ellipse(-0.7, -1.3, 5.6, 2, 0, 0, TAU);
            ctx.fill();
            // arm flung back
            ctx.strokeStyle = ped.color;
            ctx.lineWidth = 2.3;
            ctx.beginPath();
            ctx.moveTo(1, 3.4);
            ctx.lineTo(5.5, 7.2);
            ctx.stroke();
            ctx.fillStyle = skin;
            ctx.beginPath();
            ctx.arc(5.7, 7.3, 1.4, 0, TAU);
            ctx.fill();
            // head
            ctx.fillStyle = skin;
            ctx.beginPath();
            ctx.arc(8, 0, 3.5, 0, TAU);
            ctx.fill();
            ctx.fillStyle = hair;
            ctx.beginPath();
            ctx.arc(7.4, 0, 3.1, Math.PI * 0.52, Math.PI * 1.48);
            ctx.fill();
            if (ped.bag) {
                // draw different bag types: schoolbag, courier bag, briefcase
                if (ped.bagType === 'briefcase') {
                    // briefcase - rectangle with handle
                    ctx.fillStyle = '#4a5568';
                    roundPath(ctx, -4.5, -5.8, 4, 3.8, 0.5);
                    ctx.fill();
                    ctx.strokeStyle = '#2d3748';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.fillStyle = '#e2e8f0';
                    roundPath(ctx, -4.2, -5.5, 3.4, 3.2, 0.3);
                    ctx.fill();
                } else if (ped.bagType === 'courier') {
                    // courier bag - rounded backpack style
                    ctx.fillStyle = '#202833';
                    roundPath(ctx, -4.5, -6.2, 4.5, 3.4, 1);
                    ctx.fill();
                    ctx.strokeStyle = '#0c1118';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.fillStyle = '#3a4252';
                    roundPath(ctx, -4.2, -5.9, 4.2, 3.1, 0.8);
                    ctx.fill();
                } else {
                    // schoolbag - rectangle with buckles
                    ctx.fillStyle = '#202833';
                    roundPath(ctx, -4.2, -6.2, 4.2, 3.4, 1);
                    ctx.fill();
                    ctx.strokeStyle = '#0c1118';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    // buckle strap
                    ctx.strokeStyle = '#a3d9ff';
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.moveTo(-4.2, -4.8);
                    ctx.lineTo(-1.8, -4.8);
                    ctx.stroke();
                    ctx.strokeStyle = '#a3d9ff';
                    ctx.beginPath();
                    ctx.moveTo(-2.8, -3.8);
                    ctx.lineTo(-2.8, -5.8);
                    ctx.stroke();
                }
            }
            ctx.restore();
            return;
        }
        ctx.rotate(ped.angle);
        var stride = Math.sin(ped.anim) * 4;
        ctx.fillStyle = 'rgba(0,0,0,.42)';
        ctx.beginPath();
        ctx.ellipse(1.5, 3.8, 8.2, 4.6, 0, 0, TAU);
        ctx.fill();
        if (ped.scooter) drawScooterBody(ped);
        // back leg and shoe
        ctx.strokeStyle = pants;
        ctx.lineWidth = 2.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, -2.4);
        ctx.lineTo(-2.6 + stride, -5.6);
        ctx.stroke();
        ctx.strokeStyle = '#0a0d12';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-2.8 + stride, -5.7);
        ctx.lineTo(-0.7 + stride, -5.7);
        ctx.stroke();
        // front leg and shoe
        ctx.strokeStyle = pants;
        ctx.lineWidth = 2.7;
        ctx.beginPath();
        ctx.moveTo(-2, 2.4);
        ctx.lineTo(-2.6 - stride, 5.6);
        ctx.stroke();
        ctx.strokeStyle = '#0a0d12';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-2.8 - stride, 5.7);
        ctx.lineTo(-0.7 - stride, 5.7);
        ctx.stroke();
        // jacket
        ctx.fillStyle = ped.color;
        roundPath(ctx, -6.2, -4.6, 11.4, 9.2, 3.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.52)';
        ctx.lineWidth = 1.15;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        roundPath(ctx, -4.8, -3.6, 7.2, 2.3, 1.1);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.2)';
        roundPath(ctx, -5.2, 2.7, 8.4, 1.4, 0.7);
        ctx.fill();
        // collar and centre seam
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.arc(4.1, 0, 1.55, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.3)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(1.8, 0);
        ctx.lineTo(-4.8, 0);
        ctx.stroke();
        if (ped.bag) {
            // draw different bag types: schoolbag, courier bag, briefcase
            if (ped.bagType === 'briefcase') {
                // briefcase - rectangle with handle
                ctx.strokeStyle = '#4a5568';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.moveTo(1.8, -3.2);
                ctx.lineTo(-4.2, 3.5);
                ctx.stroke();
                ctx.fillStyle = '#4a5568';
                roundPath(ctx, -5.6, 2.9, 4.3, 3.2, 1);
                ctx.fill();
                ctx.strokeStyle = '#2d3748';
                ctx.lineWidth = 1;
                ctx.stroke();
                // briefcase handle
                ctx.strokeStyle = '#e2e8f0';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(-4.2, -0.8);
                ctx.lineTo(-2.5, -0.8);
                ctx.stroke();
            } else if (ped.bagType === 'courier') {
                // courier bag - rounded backpack style
                ctx.strokeStyle = '#10151c';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.moveTo(1.8, -3.2);
                ctx.lineTo(-4.2, 3.5);
                ctx.stroke();
                ctx.fillStyle = '#1a2028';
                roundPath(ctx, -5.6, 2.9, 4.3, 3.2, 1);
                ctx.fill();
                ctx.strokeStyle = 'rgba(140,165,190,.35)';
                ctx.lineWidth = 0.7;
                ctx.stroke();
            } else {
                // schoolbag - rectangle with buckles
                ctx.strokeStyle = '#10151c';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.moveTo(1.8, -3.2);
                ctx.lineTo(-4.2, 3.5);
                ctx.stroke();
                ctx.fillStyle = '#202833';
                roundPath(ctx, -5.6, 2.9, 4.3, 3.2, 1);
                ctx.fill();
                ctx.strokeStyle = 'rgba(140,165,190,.35)';
                ctx.lineWidth = 0.7;
                ctx.stroke();
                // buckle strap
                ctx.strokeStyle = '#a3d9ff';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(-4.2, -1.4);
                ctx.lineTo(-1.8, -1.4);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(-2.8, -0.4);
                ctx.lineTo(-2.8, -2.4);
                ctx.stroke();
            }
        }
        // arms and hands
        ctx.strokeStyle = ped.color;
        ctx.lineWidth = 2.35;
        ctx.beginPath();
        ctx.moveTo(0.2, -4.1);
        ctx.lineTo(3 + stride * 0.5, -6.2);
        ctx.moveTo(0.2, 4.1);
        ctx.lineTo(3 - stride * 0.5, 6.2);
        ctx.stroke();
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.arc(3.1 + stride * 0.5, -6.25, 1.35, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(3.1 - stride * 0.5, 6.25, 1.35, 0, TAU);
        ctx.fill();
        // head, neck and hair
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.arc(5.6, 0, 3.45, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.35)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
        if (ped.hairStyle !== 'bald') {
            ctx.fillStyle = hair;
            ctx.beginPath();
            ctx.arc(4.8, 0, 3.15, Math.PI * 0.48, Math.PI * 1.52);
            ctx.fill();
            if (ped.hairStyle === 'long') {
                ctx.beginPath();
                ctx.ellipse(3.3, 0, 2.1, 3.2, 0, 0, TAU);
                ctx.fill();
            } else if (ped.hairStyle === 'spiky') {
                for (var hs = -2; hs <= 2; hs++) {
                    ctx.beginPath();
                    ctx.moveTo(4.8 + hs * 1.05, -2.9);
                    ctx.lineTo(5.4 + hs * 1.05, -5.1);
                    ctx.lineTo(5.9 + hs * 1.05, -2.7);
                    ctx.closePath();
                    ctx.fill();
                }
            } else if (ped.hairStyle === 'bun') {
                ctx.beginPath();
                ctx.arc(2.1, 0, 1.8, 0, TAU);
                ctx.fill();
            } else if (ped.hairStyle === 'mohawk') {
                ctx.fillRect(2.2, -1.5, 2.5, 3);
            }
        }
        if (ped.hat) {
            ctx.fillStyle = ped.hat;
            ctx.beginPath();
            ctx.arc(4.7, 0, 2.6, 0, TAU);
            ctx.fill();
            ctx.fillStyle = 'rgba(0,0,0,.35)';
            ctx.fillRect(6.5, -2.3, 1.7, 4.6);
        }
        ctx.fillStyle = 'rgba(255,255,255,.17)';
        ctx.beginPath();
        ctx.arc(7, -1, 0.9, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    /* Low-zoom pedestrian: five fills instead of the full ~25-op body. Keeps the
       jacket, skin and hair colours so the crowd still reads as people. */
    function drawPedLite(ped) {
        var skin = ped.skin || '#d8a67c';
        var hair = ped.hair || '#2a1d15';
        ctx.save();
        ctx.translate(ped.x, ped.y);
        if (ped.state === 'thrown') {
            var _lift = Math.max(0, Math.min(1, (ped.z || 0) / 44));
            ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0.16, 0.4 - _lift * 0.2).toFixed(2) + ')';
            ctx.beginPath();
            ctx.ellipse(1, 2.6, 8.4 - _lift * 3, 4.6 - _lift * 1.5, 0, 0, TAU);
            ctx.fill();
            ctx.save();
            ctx.translate(0, -_lift * 5);
            var _sc = 1 + _lift * 0.3;
            ctx.scale(_sc, _sc);
            ctx.rotate(ped.angle + 0.9);
            ctx.fillStyle = ped.color;
            roundPath(ctx, -6, -3.4, 14, 6.8, 3);
            ctx.fill();
            ctx.fillStyle = skin;
            ctx.beginPath();
            ctx.arc(9, 0, 3.2, 0, TAU);
            ctx.fill();
            ctx.fillStyle = hair;
            ctx.beginPath();
            ctx.arc(8.3, 0, 2.7, Math.PI * 0.5, Math.PI * 1.5);
            ctx.fill();
            ctx.restore();
            ctx.restore();
            return;
        }
        ctx.rotate(ped.angle);
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.beginPath();
        ctx.ellipse(1, 2.6, 7.6, 4.4, 0, 0, TAU);
        ctx.fill();
        if (ped.state === 'down') {
            ctx.fillStyle = ped.color;
            roundPath(ctx, -6, -3.4, 14, 6.8, 3);
            ctx.fill();
            ctx.fillStyle = skin;
            ctx.beginPath();
            ctx.arc(9, 0, 3.2, 0, TAU);
            ctx.fill();
            ctx.restore();
            return;
        }
        ctx.fillStyle = ped.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.4, 4.4, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.arc(5.1, 0, 2.9, 0, TAU);
        ctx.fill();
        ctx.fillStyle = hair;
        ctx.beginPath();
        ctx.arc(4.5, 0, 2.5, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();
        ctx.restore();
    }

    function drawFootCop(c) {
        if (!inView(c.x, c.y, 40)) return;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.fillStyle = 'rgba(0,0,0,.42)';
        ctx.beginPath();
        ctx.ellipse(1.2, 4.2, 8, 4.8, 0, 0, TAU);
        ctx.fill();
        ctx.rotate(c.angle);
        var stride = Math.sin(c.anim) * 3.6;
        // legs
        ctx.strokeStyle = '#0d1625';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, -2.5);
        ctx.lineTo(-2.6 + stride, -5.4);
        ctx.moveTo(-2, 2.5);
        ctx.lineTo(-2.6 - stride, 5.4);
        ctx.stroke();
        ctx.strokeStyle = '#070b11';
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.moveTo(-2.8 + stride, -5.5);
        ctx.lineTo(-0.6 + stride, -5.5);
        ctx.moveTo(-2.8 - stride, 5.5);
        ctx.lineTo(-0.6 - stride, 5.5);
        ctx.stroke();
        // duty vest
        ctx.fillStyle = c.swat ? '#262626' : '#1d3354';
        roundPath(ctx, -6.3, -4.7, 11.5, 9.4, 3.2);
        ctx.fill();
        ctx.strokeStyle = '#0a111c';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = c.swat ? '#404040' : '#2c4a70';
        roundPath(ctx, -2.8, -3.7, 5.6, 7.4, 1.8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.13)';
        roundPath(ctx, -5, -3.7, 2, 5.4, 0.8);
        ctx.fill();
        // belt and buckle
        ctx.fillStyle = '#080d15';
        roundPath(ctx, -3.8, -4.8, 2.3, 9.6, 0.8);
        ctx.fill();
        ctx.fillStyle = '#d7b45a';
        ctx.fillRect(-3.5, -0.8, 1.7, 1.7);
        // badge and shoulder radio
        ctx.fillStyle = '#f0c96a';
        ctx.beginPath();
        ctx.arc(2.3, -1.5, 1.15, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#0b111a';
        roundPath(ctx, 0.4, -5.8, 2.1, 2.4, 0.7);
        ctx.fill();
        ctx.strokeStyle = '#8796a7';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(1.5, -5.8);
        ctx.lineTo(1.5, -7.2);
        ctx.stroke();
        // holstered sidearm
        ctx.fillStyle = '#080d13';
        roundPath(ctx, -4.4, 3.8, 3.2, 2.2, 0.7);
        ctx.fill();
        // arms and hands
        ctx.strokeStyle = '#1d3354';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0.5, -4.1);
        ctx.lineTo(3.2 + stride * 0.45, -6.1);
        ctx.moveTo(0.5, 4.1);
        ctx.lineTo(3.2 - stride * 0.45, 6.1);
        ctx.stroke();
        ctx.fillStyle = '#e2b48c';
        ctx.beginPath();
        ctx.arc(3.3 + stride * 0.45, -6.2, 1.35, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(3.3 - stride * 0.45, 6.2, 1.35, 0, TAU);
        ctx.fill();
        // head under peaked cap
        ctx.fillStyle = '#e2b48c';
        ctx.beginPath();
        ctx.arc(5.3, 0, 3.35, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#142744';
        ctx.beginPath();
        ctx.arc(4.8, 0, 3.5, Math.PI * 0.44, Math.PI * 1.56);
        ctx.fill();
        ctx.fillStyle = '#0a1019';
        roundPath(ctx, 6.6, -2.4, 2.4, 4.8, 1);
        ctx.fill();
        ctx.fillStyle = '#f0c96a';
        ctx.beginPath();
        ctx.arc(6.1, 0, 0.8, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    function drawArrestAnim(a) {
        if (!a) return;
        var C = a.car;
        if (!C) return;
        var tt = a.t;
        var T4 = 1.3, T10 = 2.86;
        if (a.showGuard) drawFootCop({ x: a.gx, y: a.gy, angle: a.gang, anim: a.ganim, swat: false });
        if (a.showLead) drawFootCop({ x: a.lx, y: a.ly, angle: a.lang, anim: a.lanim, swat: false });
        // handcuff click flash
        if (tt >= T4 && tt < T4 + 0.34 && !a.thumpDone) {
            var k = (tt - T4) / 0.34;
            drawGlow(a.hx, a.hy, 34 * (0.6 + k * 0.6), '#cfe6ff', 0.55 * (1 - k));
            ctx.save();
            ctx.translate(a.hx, a.hy);
            ctx.strokeStyle = 'rgba(225,242,255,' + (0.85 * (1 - k)).toFixed(2) + ')';
            ctx.lineWidth = 1.6 * (1 - k * 0.5);
            ctx.beginPath();
            ctx.arc(0, 0, 3 + k * 15, 0, TAU);
            ctx.stroke();
            ctx.restore();
        }
        // door shut thump
        if (tt >= T10 && tt < T10 + 0.34) {
            var k2 = (tt - T10) / 0.34;
            var dxr = C.x + a.nx * ((C.h || 24) * 0.5 + 8), dyr = C.y + a.ny * ((C.h || 24) * 0.5 + 8);
            drawGlow(dxr, dyr, 40 * (0.6 + k2), '#ffd166', 0.3 * (1 - k2));
            ctx.strokeStyle = 'rgba(255,220,150,' + (0.55 * (1 - k2)).toFixed(2) + ')';
            ctx.lineWidth = 1.8 * (1 - k2 * 0.5);
            ctx.beginPath();
            ctx.arc(dxr, dyr, 3 + k2 * 18, 0, TAU);
            ctx.stroke();
        }
    }

    function drawMuzzleFlash(scale) {
        var p = S.player;
        var mt = p && p.muzzleT || 0;
        if (mt <= 0) return;
        var k = clamp(mt / 0.11, 0, 1);
        var sc = (scale || 1) * (0.78 + 0.3 * k);
        var seed = p.muzzleSeed || 0;
        var skew = (seed - 0.5) * 0.8;
        ctx.save();
        ctx.rotate(skew);
        drawGlow(10 * sc, 0, 44 * sc, '#ff9b3d', 0.28 * k);
        drawGlow(6 * sc, 0, 25 * sc, '#ffd27a', 0.46 * k);
        drawGlow(2 * sc, 0, 14 * sc, '#fff8dc', 0.62 * k);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1;
        var fl = 32 * sc * (0.78 + 0.32 * k) * (0.86 + seed * 0.28);
        var side = (7.2 + seed * 3.4) * sc;
        var side2 = (6.6 + (1 - seed) * 3.2) * sc;
        ctx.fillStyle = 'rgba(255,164,54,' + (0.92 * k).toFixed(2) + ')';
        ctx.beginPath();
        ctx.moveTo(-2 * sc, 0);
        ctx.lineTo(fl * 0.2, -side * 0.7);
        ctx.lineTo(fl * 0.58, -side2 * 0.45);
        ctx.lineTo(fl, 0);
        ctx.lineTo(fl * 0.54, side2 * 0.52);
        ctx.lineTo(fl * 0.22, side * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,248,214,' + (0.96 * k).toFixed(2) + ')';
        ctx.beginPath();
        ctx.moveTo(-1 * sc, 0);
        ctx.lineTo(fl * 0.24, -side * 0.33);
        ctx.lineTo(fl * 0.64, 0);
        ctx.lineTo(fl * 0.24, side * 0.33);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,214,120,' + (0.85 * k).toFixed(2) + ')';
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.5 * sc;
        ctx.beginPath();
        ctx.moveTo(3 * sc, -side * 0.42);
        ctx.lineTo(11 * sc + seed * 9 * sc, -side * 1.4);
        ctx.moveTo(3 * sc, side * 0.42);
        ctx.lineTo(10 * sc + (1 - seed) * 9 * sc, side * 1.3);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,240,' + (0.92 * k).toFixed(2) + ')';
        ctx.beginPath();
        ctx.ellipse(fl * 0.15, 0, fl * 0.14, Math.max(1.1, side * 0.3), 0, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    function drawPlayerFoot() {
        var p = S.player;
        if (!p || p.enterHidden) return;
        if (!inView(p.x, p.y, 40)) return;
        var _enterP = (S.anim && S.anim.type === 'enter' && S.anim.phase === 2) ? clamp((S.anim.u - (S.anim.enterT || 0.5)) / (1 - (S.anim.enterT || 0.5)), 0, 1) : 0;
        var _bEnterP = (S.anim && S.anim.type === 'enterBuilding' && S.anim.phase === 2) ? clamp((S.anim.u - 0.62) / 0.38, 0, 1) : 0;
        var _hurt = p.hurtT > 0 ? clamp(p.hurtT / 0.38, 0, 1) : 0;
        var _arrestHide = p.arrestHide || 0;
        ctx.save();
        ctx.translate(p.x + Math.sin(S.time * 92) * _hurt * 1.5, p.y + Math.cos(S.time * 71) * _hurt * 1.1);
        if (_enterP > 0) {
            ctx.translate(0, -(p.enterHop || 0));
            ctx.rotate(p.enterSpin || 0);
            ctx.scale(1 - _enterP * 0.46, 1 - _enterP * 0.46);
        } else if (_bEnterP > 0) ctx.scale(1 - _bEnterP * 0.22, 1 - _bEnterP * 0.22);
        else if (_arrestHide > 0) {
            ctx.globalAlpha = 1 - _arrestHide * 0.9;
            ctx.scale(1 - _arrestHide * 0.34, 1 - _arrestHide * 0.34);
        }
        if (_hurt > 0) {
            ctx.rotate((p.hurtAng || 0) * _hurt);
            ctx.scale(1 + _hurt * 0.1, 1 - _hurt * 0.06);
        }
        ctx.fillStyle = 'rgba(0,0,0,.44)';
        ctx.beginPath();
        ctx.ellipse(2, 4.4, 8.6, 5.2, 0, 0, TAU);
        ctx.fill();
        ctx.rotate(p.aim);
        var o = playerOutfit();
        var sc = playerSkin();
        var hh = playerHair();
        var stride = Math.sin(p.footAnim) * 4;
        // legs and boots
        ctx.strokeStyle = o.pants;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, -2.6);
        ctx.lineTo(-2.6 + stride, -5.9);
        ctx.moveTo(-2, 2.6);
        ctx.lineTo(-2.6 - stride, 5.9);
        ctx.stroke();
        ctx.strokeStyle = o.boots;
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.moveTo(-2.8 + stride, -6);
        ctx.lineTo(-0.6 + stride, -6);
        ctx.moveTo(-2.8 - stride, 6);
        ctx.lineTo(-0.6 - stride, 6);
        ctx.stroke();
        // jacket
        ctx.fillStyle = o.jacket;
        roundPath(ctx, -6.4, -4.8, 11.8, 9.6, 3.4);
        ctx.fill();
        ctx.strokeStyle = o.trim;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.3)';
        roundPath(ctx, -4.9, -3.8, 6.8, 2.2, 1);
        ctx.fill();
        ctx.fillStyle = o.trim;
        roundPath(ctx, -5.4, 3.1, 7.6, 1.5, 0.7);
        ctx.fill();
        // zip and collar
        ctx.strokeStyle = 'rgba(7,28,36,.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-4.8, 0);
        ctx.lineTo(1.8, 0);
        ctx.stroke();
        ctx.fillStyle = sc;
        ctx.beginPath();
        ctx.arc(4.1, 0, 1.5, 0, TAU);
        ctx.fill();
        if (p.arrestPose === 1) {
            // cuffed arms behind the back
            var _cuffGl = 0.5 + Math.sin(S.time * 9) * 0.5;
            ctx.strokeStyle = o.jacket;
            ctx.lineWidth = 2.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0.4, 4.2);
            ctx.lineTo(-3.8, 5.5);
            ctx.lineTo(-7.1, 1.7);
            ctx.moveTo(0.4, -4.2);
            ctx.lineTo(-3.8, -5.5);
            ctx.lineTo(-7.1, -1.7);
            ctx.stroke();
            ctx.fillStyle = sc;
            ctx.beginPath();
            ctx.arc(-7.4, 1.5, 1.45, 0, TAU);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(-7.4, -1.5, 1.45, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = '#c9d6e4';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.arc(-7.35, 1.4, 1.9, 0, TAU);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(-7.35, -1.4, 1.9, 0, TAU);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(240,250,255,' + (0.45 + _cuffGl * 0.55).toFixed(2) + ')';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(-6.3, 0.4);
            ctx.lineTo(-6.3, -0.4);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + _cuffGl * 0.65).toFixed(2) + ')';
            ctx.beginPath();
            ctx.arc(-8.9 + _cuffGl * 0.8, -2.9, 0.7, 0, TAU);
            ctx.fill();
        } else if (p.arrestPose === 2) {
            // hands raised
            var _upWob = Math.sin(S.time * 11) * 0.5;
            ctx.strokeStyle = o.jacket;
            ctx.lineWidth = 2.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0.5, 4.2);
            ctx.lineTo(4.4 + _upWob, 6.2);
            ctx.lineTo(6.4 + _upWob, 4.4);
            ctx.moveTo(0.5, -4.2);
            ctx.lineTo(4.4 - _upWob, -6.2);
            ctx.lineTo(6.4 - _upWob, -4.4);
            ctx.stroke();
            ctx.fillStyle = sc;
            ctx.beginPath();
            ctx.arc(6.7 + _upWob, 4.1, 1.45, 0, TAU);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(6.7 - _upWob, -4.1, 1.45, 0, TAU);
            ctx.fill();
        } else {
        // left arm (comes forward to support the gun while firing)
        var gunKick = p.fireKick || 0;
        var sup = clamp(gunKick * 1.05, 0, 1);
        var lhx = 2.6 - stride * 0.4 + sup * 3.8;
        var lhy = 6.4 - sup * 7.7;
        ctx.strokeStyle = o.jacket;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0.5, 4.2);
        ctx.lineTo(lhx, lhy);
        ctx.stroke();
        ctx.fillStyle = sc;
        ctx.beginPath();
        ctx.arc(lhx + 0.1, lhy + 0.1, 1.4, 0, TAU);
        ctx.fill();
        // gun arm with recoil and reload pose
        var reloadP = p.reload > 0 ? clamp(1 - p.reload / 0.95, 0, 1) : 0;
        var gunBack = gunKick * 3.4;
        var gunRot = -gunKick * 0.24 + (reloadP > 0 ? Math.sin(reloadP * Math.PI) * 0.55 : 0);
        ctx.save();
        ctx.translate(1, -3.7);
        ctx.rotate(gunRot);
        ctx.translate(-1, 3.7);
        ctx.strokeStyle = o.jacket;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(1, -3.7);
        ctx.lineTo(7.4 - gunBack * 0.65, -2.2 + gunKick * 0.4);
        ctx.stroke();
        ctx.fillStyle = sc;
        ctx.beginPath();
        ctx.arc(8 - gunBack * 0.85, -2.1 + gunKick * 0.45, 1.55, 0, TAU);
        ctx.fill();
        ctx.save();
        ctx.translate(8.2 - gunBack, -2.8);
        ctx.rotate(-gunKick * 0.05);
        ctx.fillStyle = '#171d26';
        roundPath(ctx, 0, 0, 6.6, 2.7, 0.8);
        ctx.fill();
        ctx.strokeStyle = '#05080d';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.fillStyle = '#aebbc8';
        ctx.fillRect(5.5, 0.4, 1.5, 1.9);
        if (reloadP > 0.2 && reloadP < 0.75) {
            var _magT = (reloadP - 0.2) / 0.55;
            ctx.fillStyle = '#202733';
            ctx.fillRect(1.9, 3.2 + Math.sin(_magT * Math.PI) * 3.8, 2.1, 4.6);
            ctx.fillStyle = '#0a0e14';
            ctx.fillRect(2.35, 3.7 + Math.sin(_magT * Math.PI) * 3.8, 0.8, 3.1);
        }
        ctx.translate(7.2, 1.35);
        drawMuzzleFlash(1);
        ctx.restore();
        ctx.restore();
        }
        // head with dark hair
        ctx.fillStyle = sc;
        ctx.beginPath();
        ctx.arc(5.6, 0, 3.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.45)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        if (hh.style !== 'bald') {
            ctx.fillStyle = hh.color;
            ctx.beginPath();
            ctx.arc(4.8, 0, 3.25, Math.PI * 0.46, Math.PI * 1.54);
            ctx.fill();
            if (hh.style === 'long') {
                ctx.beginPath();
                ctx.ellipse(3.2, 0, 2.2, 3.35, 0, 0, TAU);
                ctx.fill();
            } else if (hh.style === 'spiky') {
                for (var hp = -2; hp <= 2; hp++) {
                    ctx.beginPath();
                    ctx.moveTo(4.8 + hp * 1.1, -2.95);
                    ctx.lineTo(5.45 + hp * 1.1, -5.3);
                    ctx.lineTo(6.0 + hp * 1.1, -2.75);
                    ctx.closePath();
                    ctx.fill();
                }
            } else if (hh.style === 'bun') {
                ctx.beginPath();
                ctx.arc(2.05, 0, 1.9, 0, TAU);
                ctx.fill();
            } else if (hh.style === 'mohawk') {
                ctx.fillRect(2.2, -1.55, 2.6, 3.1);
            }
        }
        ctx.fillStyle = 'rgba(255,255,255,.28)';
        ctx.beginPath();
        ctx.arc(7.1, -1.1, 0.95, 0, TAU);
        ctx.fill();
        ctx.restore();
        if (_hurt > 0) {
            var _hfx = p.x - (p.hurtDirX || 0) * 7, _hfy = p.y - (p.hurtDirY || 0) * 7;
            drawGlow(_hfx, _hfy, 44, '#ff4d6d', 0.42 * _hurt);
            ctx.save();
            ctx.translate(_hfx, _hfy);
            ctx.rotate(Math.atan2(-(p.hurtDirY || 0), -(p.hurtDirX || 0)));
            ctx.globalAlpha = _hurt * 0.9;
            ctx.strokeStyle = '#fff0f2';
            ctx.lineWidth = 2.2;
            var _fl = 9 + (1 - _hurt) * 16;
            ctx.beginPath();
            ctx.moveTo(0, 0); ctx.lineTo(_fl, 0);
            ctx.moveTo(0, 0); ctx.lineTo(-_fl * 0.45, -_fl * 0.5);
            ctx.moveTo(0, 0); ctx.lineTo(-_fl * 0.45, _fl * 0.5);
            ctx.stroke();
            ctx.restore();
        }
    }

    function drawTrafficLight(x, y, state) {
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        roundPath(ctx, x - 6, y - 16, 12, 32, 5);
        ctx.fill();
        ctx.fillStyle = '#171c23';
        roundPath(ctx, x - 5, y - 15, 10, 30, 4);
        ctx.fill();
        var cols = [
            { c: '#ff3b52', on: state === 'stop' },
            { c: '#ffc24a', on: state === 'slow' },
            { c: '#5dff9b', on: state === 'go' }
        ];
        for (var i = 0; i < 3; i++) {
            var ly = y - 9 + i * 9;
            ctx.globalAlpha = cols[i].on ? 1 : 0.2;
            ctx.fillStyle = cols[i].c;
            ctx.beginPath();
            ctx.arc(x, ly, 3.1, 0, TAU);
            ctx.fill();
            ctx.globalAlpha = 1;
            if (cols[i].on) drawGlow(x, ly, 24, cols[i].c, 0.5);
        }
    }

    function drawHeli(h) {
        if (!inView(h.x, h.y, 170)) return;
        var alt = (h.alt == null ? 1 : h.alt);
        var vx = h.vx || 0, vy = h.vy || 0;
        var spd = len(vx, vy);
        var bob = Math.sin(S.time * 3.1 + (h.orbit || 0)) * (1.4 + (1 - alt) * 1.4);
        // banking roll from velocity vs heading
        var fx = Math.cos(h.angle), fy = Math.sin(h.angle);
        var cross = vx * fy - vy * fx;
        var bank = clamp(cross / 260, -0.42, 0.42);
        var lx = S.hidden ? S.lastSeen.x : playerX();
        var ly = S.hidden ? S.lastSeen.y : playerY();
        if (len(lx - h.x, ly - h.y) < 950) drawGlow(lx, ly, 96, '#cfe6ff', 0.15);
        // soft ground shadow (tight when landed, far + big when airborne), lags behind
        var shx = 6 + alt * 30 - vx * 0.06;
        var shy = 10 + alt * 78 - vy * 0.06;
        ctx.fillStyle = 'rgba(0,0,0,.2)';
        ctx.beginPath();
        ctx.ellipse(h.x + shx, h.y + shy, 38 - alt * 5 + spd * 0.03, 18 - alt * 2 + spd * 0.015, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.26)';
        ctx.beginPath();
        ctx.ellipse(h.x + shx - 2, h.y + shy - 4, 24 - alt * 3, 11 - alt, 0, 0, TAU);
        ctx.fill();
        // rotor wash ring on ground
        if (alt > 0.25) {
            ctx.save();
            ctx.globalAlpha = 0.18 * alt;
            ctx.strokeStyle = 'rgba(200,195,180,.6)';
            ctx.lineWidth = 1.4;
            var wr = 52 + Math.sin(S.time * 6 + (h.orbit || 0)) * 6;
            ctx.beginPath();
            ctx.ellipse(h.x + shx, h.y + shy, wr, wr * 0.46, 0, 0, TAU);
            ctx.stroke();
            ctx.globalAlpha = 0.1;
            ctx.beginPath();
            ctx.ellipse(h.x + shx, h.y + shy, wr * 0.62, wr * 0.3, 0, 0, TAU);
            ctx.stroke();
            ctx.restore();
        }
        ctx.save();
        ctx.translate(h.x, h.y + bob - alt * 16);
        ctx.rotate(h.angle + bank * 0.55);
        // tail boom tapering into the hull
        ctx.fillStyle = '#2a3340';
        ctx.beginPath();
        ctx.moveTo(-24, -6);
        ctx.lineTo(-59, -3.6);
        ctx.lineTo(-59, 3.6);
        ctx.lineTo(-24, 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#111821';
        ctx.lineWidth = 1;
        ctx.stroke();
        // horizontal stabilizer and fin
        ctx.fillStyle = '#3c4856';
        ctx.beginPath();
        ctx.moveTo(-50, 0);
        ctx.lineTo(-58, -10);
        ctx.lineTo(-54, 0);
        ctx.lineTo(-58, 10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4b5968';
        ctx.fillRect(-63, -9, 7, 18);
        ctx.strokeStyle = '#141b24';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-63, -9, 7, 18);
        // spinning tail rotor (faster, blurred)
        ctx.save();
        ctx.translate(-60, 0);
        ctx.rotate(h.rotor * 2.6);
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = '#dbeaf7';
        ctx.lineWidth = 1.6;
        for (var tr = 0; tr < 4; tr++) {
            var ta = tr * Math.PI / 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ta) * -9, Math.sin(ta) * -9);
            ctx.lineTo(Math.cos(ta) * 9, Math.sin(ta) * 9);
            ctx.stroke();
        }
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, TAU);
        ctx.fillStyle = '#9fd0ff';
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
        // main hull
        ctx.fillStyle = '#e8eff7';
        ctx.beginPath();
        ctx.moveTo(-25, -7);
        ctx.quadraticCurveTo(-21, -13, -8, -13.5);
        ctx.quadraticCurveTo(13, -14, 22, -8);
        ctx.quadraticCurveTo(27, -4.5, 27, 0);
        ctx.quadraticCurveTo(27, 4.5, 22, 8);
        ctx.quadraticCurveTo(13, 14, -8, 13.5);
        ctx.quadraticCurveTo(-21, 13, -25, 7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#9aa9b8';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        // belly shading and rear engine deck
        ctx.fillStyle = 'rgba(40,54,68,.3)';
        roundPath(ctx, -22, 6.5, 33, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#c5d2df';
        roundPath(ctx, -21, -11, 18, 22, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,90,110,.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        // cockpit glass with frame and reflection
        ctx.fillStyle = '#17232f';
        roundPath(ctx, 3, -9.5, 20, 19, 7);
        ctx.fill();
        ctx.strokeStyle = '#6d8296';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(129,203,235,.27)';
        ctx.beginPath();
        ctx.moveTo(8, -7);
        ctx.lineTo(18, -6);
        ctx.lineTo(14, 2);
        ctx.lineTo(7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(220,240,255,.5)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(5, -6);
        ctx.lineTo(5, 6);
        ctx.stroke();
        // doors, police stripe and handles
        ctx.strokeStyle = 'rgba(90,108,126,.7)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-5, -12);
        ctx.lineTo(-5, 12);
        ctx.moveTo(2, -10);
        ctx.lineTo(2, 10);
        ctx.stroke();
        ctx.fillStyle = 'rgba(42,80,124,.9)';
        roundPath(ctx, -21, -13, 24, 1.8, 0.8);
        ctx.fill();
        roundPath(ctx, -21, 11.2, 24, 1.8, 0.8);
        ctx.fill();
        ctx.fillStyle = '#253b56';
        ctx.fillRect(-3, -12.5, 2.4, 1.4);
        ctx.fillRect(-3, 11.1, 2.4, 1.4);
        // skids and struts (bounce with engine)
        var skidBob = Math.sin(S.time * 14 + (h.orbit || 0)) * 0.6;
        ctx.strokeStyle = '#7f8e9d';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-15, -18 + skidBob);
        ctx.lineTo(15, -18 + skidBob);
        ctx.moveTo(-15, 18 + skidBob);
        ctx.lineTo(15, 18 + skidBob);
        ctx.stroke();
        ctx.strokeStyle = '#5f7080';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-8, -13);
        ctx.lineTo(-8, -18 + skidBob);
        ctx.moveTo(-8, 13);
        ctx.lineTo(-8, 18 + skidBob);
        ctx.moveTo(9, -12);
        ctx.lineTo(9, -18 + skidBob);
        ctx.moveTo(9, 12);
        ctx.lineTo(9, 18 + skidBob);
        ctx.stroke();
        // nose searchlight (sweeping beam)
        var sweep = Math.sin(S.time * 1.7 + (h.orbit || 0)) * 0.35;
        ctx.fillStyle = '#d9e6f0';
        ctx.beginPath();
        ctx.arc(24, 0, 2.4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff2c7';
        ctx.beginPath();
        ctx.arc(25, 0, 1.2, 0, TAU);
        ctx.fill();
        // searchlight beam cone on ground
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = '#fff2c7';
        ctx.beginPath();
        var bx = 26, by = 0;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(sweep) * 150, by + Math.sin(sweep) * 150 - 40);
        ctx.lineTo(bx + Math.cos(sweep) * 150, by + Math.sin(sweep) * 150 + 40);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        // rotor disc and blades (motion blur)
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = '#9fd0ff';
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.4;
        ctx.strokeStyle = '#d5e8f7';
        ctx.lineWidth = 2.4;
        for (var r = 0; r < 4; r++) {
            var a = h.rotor + r * Math.PI / 4;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * -51, Math.sin(a) * -51);
            ctx.lineTo(Math.cos(a) * 51, Math.sin(a) * 51);
            ctx.stroke();
        }
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#26313d';
        ctx.beginPath();
        ctx.arc(0, 0, 5.6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#8a9bab';
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
        // rotating beacon lights on top
        var be = h.beacon || S.time * 3.6;
        drawGlow(-4, -10, 14, Math.sin(be) > 0 ? '#ff4d6d' : '#4d8dff', 0.6);
        drawGlow(4, -10, 14, Math.sin(be) > 0 ? '#4d8dff' : '#ff4d6d', 0.6);
        ctx.restore();
        // muzzle flash for police/player heli
        var mt = h.muzzleT || (h === S.player.car ? (S.player.muzzleT || 0) : 0);
        if (mt > 0) {
            var ma = h.muzzleAng || h.angle;
            var mk = clamp(mt / 0.12, 0, 1);
            ctx.save();
            ctx.translate(h.x + Math.cos(ma) * 30, h.y + Math.sin(ma) * 30);
            ctx.rotate(ma);
            drawGlow(0, 0, 40 * mk, '#ff9b3d', 0.35 * mk);
            drawGlow(0, 0, 20 * mk, '#fff8dc', 0.55 * mk);
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.95 * mk;
            ctx.fillStyle = '#ffaa3d';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(34 * mk, -6 * mk);
            ctx.lineTo(46 * mk, 0);
            ctx.lineTo(34 * mk, 6 * mk);
            ctx.closePath();
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
            ctx.restore();
        }
        // siren beacons (existing)
        var fl = Math.sin(S.time * 16) > 0;
        drawGlow(h.x - 6, h.y + bob, 30, fl ? '#ff4d6d' : '#4d8dff', 0.5);
        drawGlow(h.x + 6, h.y + bob, 30, fl ? '#4d8dff' : '#ff4d6d', 0.5);
    }

    function carCabin(style, L, Wd) {
        var back, front, inset;
        if (style === 'coupe') {
            back = -L * 0.29; front = L * 0.10; inset = 4.4;
        } else if (style === 'hatch') {
            back = -L * 0.35; front = L * 0.20; inset = 4.0;
        } else if (style === 'wagon') {
            back = -L * 0.38; front = L * 0.22; inset = 3.6;
        } else if (style === 'van') {
            back = -L * 0.38; front = L * 0.28; inset = 2.7;
        } else if (style === 'pickup') {
            back = -L * 0.04; front = L * 0.25; inset = 4.4;
        } else if (style === 'sports') {
            back = -L * 0.30; front = L * 0.05; inset = 4.8;
        } else if (style === 'suv') {
            back = -L * 0.36; front = L * 0.19; inset = 3.2;
        } else if (style === 'limo') {
            back = -L * 0.34; front = L * 0.25; inset = 3.8;
        } else if (style === 'truck') {
            back = L * 0.03; front = L * 0.30; inset = 3.5;
        } else if (style === 'bus') {
            back = -L * 0.37; front = L * 0.30; inset = 2.2;
        } else if (style === 'kei') {
            back = -L * 0.34; front = L * 0.30; inset = 2.2;
        } else if (style === 'drift') {
            back = -L * 0.30; front = L * 0.05; inset = 4.8;
        } else if (style === 'ambulance') {
            back = -L * 0.38; front = L * 0.28; inset = 2.7;
        } else if (style === 'firetruck') {
            back = L * 0.02; front = L * 0.30; inset = 3.4;
        } else if (style === 'mixer') {
            back = L * 0.03; front = L * 0.30; inset = 3.5;
        } else if (style === 'yatai') {
            back = -L * 0.30; front = L * 0.26; inset = 3.0;
        } else if (style === 'roadster') {
            back = -L * 0.32; front = L * 0.02; inset = 5.0;
        } else if (style === 'minivan') {
            back = -L * 0.40; front = L * 0.30; inset = 2.4;
        } else if (style === 'compact') {
            back = -L * 0.28; front = L * 0.18; inset = 4.0;
        } else if (style === 'sedan_lux') {
            back = -L * 0.30; front = L * 0.20; inset = 3.6;
        } else if (style === 'ute') {
            back = L * 0.10; front = L * 0.30; inset = 3.6;
        } else if (style === 'coupe_gt') {
            back = -L * 0.31; front = L * 0.04; inset = 5.2;
        } else if (style === 'micro') {
            back = -L * 0.30; front = L * 0.26; inset = 2.6;
        } else if (style === 'panel') {
            back = -L * 0.42; front = L * 0.32; inset = 2.0;
        } else if (style === 'cabrio') {
            back = -L * 0.32; front = L * 0.06; inset = 4.6;
        } else if (style === 'wagon_x') {
            back = -L * 0.40; front = L * 0.24; inset = 3.2;
        } else {
            back = -L * 0.23; front = L * 0.16; inset = 4.2;
        }
        return { back: back, front: front, inset: inset };
    }

    function carBodyPath(L, Wd) {
        ctx.beginPath();
        ctx.moveTo(-L / 2 + 7, -Wd / 2);
        ctx.lineTo(L / 2 - 8, -Wd / 2);
        ctx.quadraticCurveTo(L / 2, -Wd / 2, L / 2, -Wd / 2 + 6);
        ctx.lineTo(L / 2 + 1.2, -Wd * 0.18);
        ctx.quadraticCurveTo(L / 2 + 1.7, 0, L / 2 + 1.2, Wd * 0.18);
        ctx.lineTo(L / 2, Wd / 2 - 6);
        ctx.quadraticCurveTo(L / 2, Wd / 2, L / 2 - 8, Wd / 2);
        ctx.lineTo(-L / 2 + 7, Wd / 2);
        ctx.quadraticCurveTo(-L / 2, Wd / 2, -L / 2, Wd / 2 - 7);
        ctx.lineTo(-L / 2, -Wd / 2 + 7);
        ctx.quadraticCurveTo(-L / 2, -Wd / 2, -L / 2 + 7, -Wd / 2);
        ctx.closePath();
    }

    function drawCar(car) {
        if (car.removed || !inView(car.x, car.y, 80)) return;
        if (cityAvoidDebug && car._hlUntil && car._hlUntil > (S.time || 0)) {
            var _cp = 0.5 + 0.5 * Math.sin((S.time || 0) * 8);
            ctx.save();
            ctx.strokeStyle = 'rgba(255,60,60,' + (0.6 + _cp * 0.4).toFixed(2) + ')';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(car.x, car.y, 26 + _cp * 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        if (!car.dead) {
            // every car throws a soft headlight beam and red tail glow at night
            var hfx = Math.cos(car.angle), hfy = Math.sin(car.angle);
            var _carGlows = [];
            if (!(car.kind === 'parked' && car.driver !== 'ai')) {
                _carGlows.push([car.x + hfx * (car.w / 2 + 8), car.y + hfy * (car.w / 2 + 8), 62, '#ffe6b8', car === S.player.car ? 0.3 : 0.15]);
                _carGlows.push([car.x - hfx * (car.w / 2 + 4), car.y - hfy * (car.w / 2 + 4), 34, '#ff5a45', 0.12]);
            }
            if (car.turnSignal) {
                var _tblink = Math.sin(S.time * 12) > 0;
                if (_tblink) {
                    var _tsg = car.turnSignal;
                    var _trx = -hfy, _try = hfx;
                    var _tsx = car.x - hfx * (car.w / 2 - 6) + _trx * _tsg * (car.h / 2 + 2);
                    var _tsy = car.y - hfy * (car.w / 2 - 6) + _try * _tsg * (car.h / 2 + 2);
                    _carGlows.push([_tsx, _tsy, 26, '#ffb020', 0.7]);
                    var _tfx = car.x + hfx * (car.w / 2 - 6) + _trx * _tsg * (car.h / 2 + 2);
                    var _tfy = car.y + hfy * (car.w / 2 - 6) + _try * _tsg * (car.h / 2 + 2);
                    _carGlows.push([_tfx, _tfy, 26, '#ffb020', 0.7]);
                }
            }
            if (car === S.player.car) {
                var fx = Math.cos(car.angle), fy = Math.sin(car.angle);
                var rx = -fy, ry = fx;
                _carGlows.push([car.x + fx * 30 + rx * 8, car.y + fy * 30 + ry * 8, 95, '#ffe6b8', 0.32]);
                _carGlows.push([car.x + fx * 30 - rx * 8, car.y + fy * 30 - ry * 8, 95, '#ffe6b8', 0.32]);
                if (keys[' '] && car.speed > 40) {
                    _carGlows.push([car.x - fx * 26, car.y - fy * 26, 50, '#ff5a45', 0.22]);
                }
            }
            if (car.police && !car.tank) {
                var flash = Math.sin(car.siren * 14) > 0;
                var sx = car.x - Math.cos(car.angle) * 2;
                var sy = car.y - Math.sin(car.angle) * 2;
                _carGlows.push([sx + Math.cos(car.angle + Math.PI / 2) * 5, sy + Math.sin(car.angle + Math.PI / 2) * 5, 66, flash ? '#ff4d6d' : '#4d8dff', 0.42]);
                _carGlows.push([sx - Math.cos(car.angle + Math.PI / 2) * 5, sy - Math.sin(car.angle + Math.PI / 2) * 5, 66, flash ? '#4d8dff' : '#ff4d6d', 0.42]);
            }
            if (!car.police && car.style === 'ambulance') {
                var aflash = Math.sin(S.time * 14) > 0;
                _carGlows.push([car.x, car.y, 62, aflash ? '#ff5a5a' : '#f4f7fa', 0.38]);
            }
            var _glowMaxHp = carHealth(car.style) || 140;
            if (car.health != null && car.health < _glowMaxHp * 0.45) {
                var _flick = 0.65 + 0.35 * Math.sin(S.time * 17 + (car.hitSeed || 0) * 9);
                _carGlows.push([car.x + hfx * 8, car.y + hfy * 8, 34, '#ff7a35', (car.health < _glowMaxHp * 0.18 ? 0.34 : 0.14) * _flick]);
            }
            if (_carGlows.length) drawGlowBatch(_carGlows);
        }
        var _carHit = car.hitT > 0 ? clamp(car.hitT / 0.26, 0, 1) : 0;
        var _carShake = Math.min(1, (car.hitShake || 0) * 4);
        var _carJx = _carHit > 0 ? Math.sin(S.time * 105 + (car.hitSeed || 0) * 6) * (1.2 + _carShake * 2.2) : 0;
        var _carJy = _carHit > 0 ? Math.cos(S.time * 88 + (car.hitSeed || 0) * 5) * (1 + _carShake * 1.8) : 0;
        ctx.save();
        ctx.translate(car.x + _carJx, car.y + _carJy);
        ctx.rotate(car.angle + (_carHit > 0 ? Math.sin(S.time * 70 + (car.hitSeed || 0) * 9) * _carHit * 0.035 : 0));
        var L = car.w, Wd = car.h;
        var style = car.style || 'sedan';
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.beginPath();
        ctx.ellipse(2, 4, L / 2 + 1, Wd / 2 + 1, 0, 0, TAU);
        ctx.fill();
        if (car.dead) {
            // burnt shell with exposed wheels and a cracked glasshouse
            ctx.fillStyle = '#080a0b';
            for (var ds = -1; ds <= 1; ds += 2) {
                for (var da = 0; da < 2; da++) {
                    var dwx = da ? L * 0.27 : -L * 0.29;
                    ctx.beginPath();
                    ctx.arc(dwx, ds * (Wd / 2), 3.2, 0, TAU);
                    ctx.fill();
                }
            }
            ctx.fillStyle = '#1e1c19';
            carBodyPath(L, Wd);
            ctx.fill();
            ctx.strokeStyle = '#070808';
            ctx.lineWidth = 1.8;
            ctx.stroke();
            var dcab = carCabin(style, L, Wd);
            ctx.fillStyle = '#292520';
            roundPath(ctx, dcab.back, -Wd / 2 + dcab.inset + 0.6, dcab.front - dcab.back, Wd - dcab.inset * 2 - 1.2, 3.5);
            ctx.fill();
            ctx.fillStyle = '#0b0c0d';
            roundPath(ctx, dcab.back + 2.5, -Wd / 2 + dcab.inset + 2, dcab.front - dcab.back - 5, Wd - dcab.inset * 2 - 4, 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(175,145,105,.25)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(dcab.back + 3, -Wd / 2 + dcab.inset + 2.5);
            ctx.lineTo(dcab.front - 3, Wd / 2 - dcab.inset - 2.5);
            ctx.moveTo(dcab.front - 4, -Wd / 2 + dcab.inset + 2);
            ctx.lineTo(dcab.back + 4, Wd / 2 - dcab.inset - 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(0,0,0,.65)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-L * 0.4, -Wd / 2 + 3);
            ctx.lineTo(-L * 0.16, -2);
            ctx.moveTo(L * 0.35, Wd / 2 - 3);
            ctx.lineTo(L * 0.12, 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(230,125,62,.35)';
            ctx.beginPath();
            ctx.arc(-L * 0.2, 1, 1.4, 0, TAU);
            ctx.fill();
            ctx.restore();
            return;
        }
        if (car.tank) {
            // track units with visible road wheels
            ctx.fillStyle = '#11150e';
            roundPath(ctx, -L / 2, -Wd / 2 - 3, L, 7.5, 2.5);
            ctx.fill();
            roundPath(ctx, -L / 2, Wd / 2 - 4.5, L, 7.5, 2.5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(142,153,112,.24)';
            ctx.lineWidth = 1;
            for (var tr = -L / 2 + 7; tr < L / 2 - 4; tr += 8) {
                ctx.beginPath();
                ctx.moveTo(tr, -Wd / 2 - 2.4);
                ctx.lineTo(tr, -Wd / 2 + 3.2);
                ctx.moveTo(tr, Wd / 2 - 3.2);
                ctx.lineTo(tr, Wd / 2 + 2.4);
                ctx.stroke();
            }
            for (var tw = -L / 2 + 8; tw < L / 2 - 5; tw += 13) {
                ctx.fillStyle = '#252b1d';
                ctx.beginPath();
                ctx.arc(tw, -Wd / 2 - 0.4, 2.4, 0, TAU);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(tw, Wd / 2 + 0.4, 2.4, 0, TAU);
                ctx.fill();
            }
            // hull
            ctx.fillStyle = '#68714d';
            roundPath(ctx, -L / 2 + 2, -Wd / 2 + 4, L - 4, Wd - 8, 3.5);
            ctx.fill();
            ctx.strokeStyle = '#242a18';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = 'rgba(35,40,26,.5)';
            roundPath(ctx, -L / 2 + 8, -Wd / 2 + 7, L - 16, 5, 2);
            ctx.fill();
            roundPath(ctx, -L / 2 + 8, Wd / 2 - 12, L - 16, 5, 2);
            ctx.fill();
            // camouflage and stowage
            ctx.fillStyle = 'rgba(38,45,27,.8)';
            ctx.beginPath();
            ctx.ellipse(-L * 0.23, -5, L * 0.13, 3.8, 0.2, 0, TAU);
            ctx.ellipse(L * 0.16, 6, L * 0.11, 3.4, -0.3, 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#4b5438';
            roundPath(ctx, -L * 0.42, -Wd / 2 + 6, 10, Wd - 12, 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.4)';
            ctx.lineWidth = 0.8;
            ctx.stroke();
            // turret and long barrel
            ctx.save();
            ctx.rotate((car.turret || car.angle) - car.angle);
            ctx.fillStyle = 'rgba(0,0,0,.3)';
            roundPath(ctx, 4, -2.1, L * 0.5, 5.4, 2);
            ctx.fill();
            ctx.fillStyle = '#4d5738';
            ctx.fillRect(0, -3, L * 0.52, 6);
            ctx.strokeStyle = '#222817';
            ctx.lineWidth = 1.1;
            ctx.strokeRect(0, -3, L * 0.52, 6);
            ctx.fillStyle = '#3b442d';
            roundPath(ctx, L * 0.48, -4.6, 7, 9.2, 1.8);
            ctx.fill();
            ctx.strokeStyle = '#1d2215';
            ctx.lineWidth = 0.9;
            ctx.stroke();
            ctx.fillStyle = '#5e6844';
            ctx.beginPath();
            ctx.arc(0, 0, 12, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = '#242a19';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = '#465033';
            ctx.beginPath();
            ctx.arc(-1.4, 0, 7.2, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(210,225,190,.28)';
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.fillStyle = '#2b3020';
            ctx.beginPath();
            ctx.arc(-1.4, -2.6, 2.2, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = '#1b1f12';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(-8, 4);
            ctx.lineTo(-11, 10);
            ctx.stroke();
            ctx.restore();
            // headlights and tail lamps
            ctx.fillStyle = '#ffe9b0';
            ctx.fillRect(L / 2 - 8, -Wd / 2 + 6, 3, 5);
            ctx.fillRect(L / 2 - 8, Wd / 2 - 11, 3, 5);
            ctx.fillStyle = 'rgba(255,70,60,.8)';
            ctx.fillRect(-L / 2 + 5, -Wd / 2 + 6, 2.2, 4);
            ctx.fillRect(-L / 2 + 5, Wd / 2 - 10, 2.2, 4);
            ctx.restore();
            return;
        }
        if (style === 'motorcycle') {
            // two wheels, a slim frame and a rider leaning into the bars
            ctx.fillStyle = '#070b0f';
            roundPath(ctx, -L * 0.43, -2.1, 8, 4.2, 2);
            ctx.fill();
            roundPath(ctx, L * 0.27, -2.1, 8, 4.2, 2);
            ctx.fill();
            ctx.fillStyle = car.color;
            roundPath(ctx, -L * 0.28, -2.3, L * 0.55, 4.6, 1.8);
            ctx.fill();
            ctx.strokeStyle = '#0b1016';
            ctx.lineWidth = 0.9;
            ctx.stroke();
            ctx.fillStyle = '#2a3441';
            roundPath(ctx, -L * 0.05, -4.1, L * 0.2, 8.2, 2);
            ctx.fill();
            ctx.fillStyle = '#111820';
            roundPath(ctx, -L * 0.29, -3.2, L * 0.19, 6.4, 2);
            ctx.fill();
            ctx.strokeStyle = '#aab8c5';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(L * 0.2, -5.4);
            ctx.lineTo(L * 0.2, 5.4);
            ctx.stroke();
            // rider
            ctx.fillStyle = '#202a36';
            roundPath(ctx, -5.5, -4.2, 10, 8.4, 3.2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.55)';
            ctx.lineWidth = 0.9;
            ctx.stroke();
            ctx.strokeStyle = '#364455';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-2, -4);
            ctx.lineTo(3.4, -5.4);
            ctx.moveTo(-2, 4);
            ctx.lineTo(3.4, 5.4);
            ctx.stroke();
            ctx.fillStyle = '#d8a67c';
            ctx.beginPath();
            ctx.arc(5.6, 0, 3.2, 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#d8e3ec';
            ctx.beginPath();
            ctx.arc(5.2, 0, 3.1, Math.PI * 0.6, Math.PI * 1.4);
            ctx.fill();
            ctx.fillStyle = '#ffe9b0';
            ctx.fillRect(L * 0.34, -1, 2.2, 2);
            ctx.restore();
            return;
        }
        // tyres at the corners, partly hidden by the shell
        var _wheelTurn = (car === S.player.car) ? (car.steer || 0) * 0.55 : 0;
        for (var side = -1; side <= 1; side += 2) {
            for (var axle = 0; axle < 2; axle++) {
                var wx = axle ? L * 0.27 : -L * 0.29;
                var wy = side * (Wd / 2 + 0.6);
                ctx.save();
                ctx.translate(wx, wy);
                if (axle) ctx.rotate(_wheelTurn);
                ctx.fillStyle = '#080b0f';
                roundPath(ctx, -5.7, -2.6, 11.4, 5.2, 2.2);
                ctx.fill();
                ctx.strokeStyle = 'rgba(175,195,215,.18)';
                ctx.lineWidth = 0.7;
                ctx.stroke();
                ctx.fillStyle = 'rgba(145,160,175,.35)';
                roundPath(ctx, -2.2, -0.9, 4.4, 1.8, 0.8);
                ctx.fill();
                ctx.restore();
            }
        }
        // tapered body shell
        ctx.fillStyle = car.color;
        carBodyPath(L, Wd);
        ctx.fill();
        ctx.strokeStyle = 'rgba(4,7,11,.8)';
        ctx.lineWidth = 1.15;
        ctx.stroke();
        // bumpers and side shading
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        roundPath(ctx, L / 2 - 2.6, -Wd / 2 + 3.5, 3.2, Wd - 7, 1.4);
        ctx.fill();
        roundPath(ctx, -L / 2 + 0.4, -Wd / 2 + 3.5, 2.6, Wd - 7, 1.2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.17)';
        roundPath(ctx, -L * 0.38, -Wd / 2 + 2.8, L * 0.72, 2.1, 1);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        roundPath(ctx, -L * 0.39, Wd / 2 - 4.6, L * 0.72, 2.2, 1);
        ctx.fill();
        // glasshouse with a body-coloured roof, windshield and rear glass
        var cab = carCabin(style, L, Wd);
        ctx.fillStyle = '#0a1119';
        roundPath(ctx, cab.back, -Wd / 2 + cab.inset, cab.front - cab.back, Wd - cab.inset * 2, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.55)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
        var roofBack = cab.back + 2.4;
        var roofFront = cab.front - (style === 'van' || style === 'ambulance' ? 2.6 : 4.4);
        ctx.fillStyle = car.color;
        roundPath(ctx, roofBack, -Wd / 2 + cab.inset + 1.6, roofFront - roofBack, Wd - cab.inset * 2 - 3.2, 2.8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.14)';
        roundPath(ctx, roofBack + 1, -Wd / 2 + cab.inset + 2.2, roofFront - roofBack - 2, 1.7, 0.8);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.2)';
        roundPath(ctx, roofBack + 1, Wd / 2 - cab.inset - 3.9, roofFront - roofBack - 2, 1.5, 0.7);
        ctx.fill();
        // windshield reflection
        ctx.fillStyle = 'rgba(142,205,235,.24)';
        roundPath(ctx, roofFront + 0.3, -Wd / 2 + cab.inset + 1.6, 1.8, Wd - cab.inset * 2 - 3.2, 0.8);
        ctx.fill();
        if (style === 'sedan' || style === 'coupe' || style === 'hatch') {
            var sunX = (roofBack + roofFront) / 2;
            ctx.fillStyle = 'rgba(4,12,18,.5)';
            roundPath(ctx, sunX - 3.2, -2.6, 6.4, 5.2, 1.2);
            ctx.fill();
        }
        if (style === 'wagon' || style === 'van' || style === 'ambulance') {
            ctx.strokeStyle = 'rgba(225,235,245,.35)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(roofBack + 1, -Wd / 2 + cab.inset + 2.6);
            ctx.lineTo(roofFront - 1, -Wd / 2 + cab.inset + 2.6);
            ctx.moveTo(roofBack + 1, Wd / 2 - cab.inset - 3.2);
            ctx.lineTo(roofFront - 1, Wd / 2 - cab.inset - 3.2);
            ctx.stroke();
        }
        // panel seams, handles and mirrors
        ctx.strokeStyle = 'rgba(0,0,0,.3)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(cab.back - 3.1, -Wd / 2 + 2.2);
        ctx.lineTo(cab.back - 3.1, Wd / 2 - 2.2);
        ctx.moveTo(cab.front + 3.2, -Wd / 2 + 2.2);
        ctx.lineTo(cab.front + 3.2, Wd / 2 - 2.2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(230,240,250,.42)';
        ctx.fillRect(cab.back - 1.8, -Wd / 2 + 3.4, 3.2, 1.1);
        ctx.fillRect(cab.back - 1.8, Wd / 2 - 4.5, 3.2, 1.1);
        ctx.fillStyle = '#080c11';
        ctx.fillRect(cab.front + 1.5, -Wd / 2 - 2.1, 2.8, 2);
        ctx.fillRect(cab.front + 1.5, Wd / 2 + 0.1, 2.8, 2);
        ctx.fillStyle = car.color;
        ctx.fillRect(cab.front + 1.5, -Wd / 2 - 2.6, 2.6, 1.1);
        ctx.fillRect(cab.front + 1.5, Wd / 2 + 1.5, 2.6, 1.1);
        // hood and boot creases
        ctx.strokeStyle = 'rgba(0,0,0,.18)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(cab.front + 5, -Wd / 2 + 4);
        ctx.lineTo(cab.front + 5, Wd / 2 - 4);
        ctx.moveTo(cab.back - 4.8, -Wd / 2 + 4);
        ctx.lineTo(cab.back - 4.8, Wd / 2 - 4);
        ctx.stroke();
        // pickups, trucks and buses get their own rear bodywork
        if (style === 'pickup') {
            ctx.fillStyle = 'rgba(4,9,13,.72)';
            roundPath(ctx, -L / 2 + 3, -Wd / 2 + 5, Math.max(7, cab.back - (-L / 2 + 3) - 3), Wd - 10, 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(220,235,245,.2)';
            ctx.lineWidth = 0.8;
            for (var pr = -L / 2 + 7; pr < cab.back - 4; pr += 5) {
                ctx.beginPath();
                ctx.moveTo(pr, -Wd / 2 + 6);
                ctx.lineTo(pr, Wd / 2 - 6);
                ctx.stroke();
            }
        } else if (style === 'truck') {
            ctx.fillStyle = '#9ba9b5';
            roundPath(ctx, -L / 2 + 3, -Wd / 2 + 4, Math.max(10, cab.back - (-L / 2 + 3) - 3), Wd - 8, 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(30,42,54,.7)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(50,65,80,.55)';
            for (var tr = -L / 2 + 8; tr < cab.back - 3; tr += 7) {
                ctx.beginPath();
                ctx.moveTo(tr, -Wd / 2 + 6);
                ctx.lineTo(tr, Wd / 2 - 6);
                ctx.stroke();
            }
        } else if (style === 'bus') {
            ctx.fillStyle = 'rgba(5,12,18,.72)';
            roundPath(ctx, cab.back + 3, -Wd / 2 + 4, cab.front - cab.back - 7, 3.2, 1);
            ctx.fill();
            roundPath(ctx, cab.back + 3, Wd / 2 - 7.2, cab.front - cab.back - 7, 3.2, 1);
            ctx.fill();
            ctx.fillStyle = '#f0c96a';
            ctx.fillRect(cab.front - 11, -2.2, 3, 4.4);
            // passenger silhouettes in the windows (up to 10 riders)
            for (var _bpi = 0; _bpi < (car.riders || 0) && _bpi < (car.seats || 10); _bpi++) {
                var _bpx = cab.back + 8 + (_bpi % 5) * ((cab.front - cab.back - 16) / 4);
                var _bpy = _bpi < 5 ? -Wd / 2 + 5.6 : Wd / 2 - 6.4;
                ctx.fillStyle = '#ffe6b8';
                ctx.beginPath(); ctx.arc(_bpx, _bpy, 1.4, 0, TAU); ctx.fill();
            }
        } else if (style === 'taxi') {
            var tx = (roofBack + roofFront) / 2;
            ctx.fillStyle = '#fff1bc';
            roundPath(ctx, tx - 5, -2.2, 10, 4.4, 1.3);
            ctx.fill();
            ctx.strokeStyle = '#3b3425';
            ctx.lineWidth = 0.6;
            ctx.stroke();
            ctx.fillStyle = 'rgba(20,24,26,.78)';
            for (var tc = 0; tc < 5; tc++) {
                ctx.fillRect(-L * 0.39 + tc * 6, -Wd / 2 + 1.1, 3, 1.3);
                ctx.fillRect(-L * 0.39 + tc * 6, Wd / 2 - 2.4, 3, 1.3);
            }
        } else if (style === 'sports') {
            ctx.fillStyle = '#141b22';
            roundPath(ctx, -L / 2 - 1, -Wd / 2 + 3, 3.4, Wd - 6, 1);
            ctx.fill();
        } else if (style === 'limo') {
            ctx.strokeStyle = 'rgba(0,0,0,.3)';
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(-L * 0.04, -Wd / 2 + 2.2);
            ctx.lineTo(-L * 0.04, Wd / 2 - 2.2);
            ctx.moveTo(roofBack + 3, -Wd / 2 + 2.2);
            ctx.lineTo(roofBack + 3, Wd / 2 - 2.2);
            ctx.stroke();
        } else if (style === 'kei') {
            // boxy kei car: roof box and chunky bumper overriders
            var kx = (roofBack + roofFront) / 2;
            ctx.fillStyle = '#10151c';
            roundPath(ctx, kx - 4.5, -3, 9, 6, 1.6);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.5)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
            ctx.fillStyle = 'rgba(10,14,18,.85)';
            roundPath(ctx, L / 2 - 1, -Wd / 2 + 3, 2.6, Wd - 6, 1);
            ctx.fill();
            roundPath(ctx, -L / 2 - 1.4, -Wd / 2 + 3, 2.6, Wd - 6, 1);
            ctx.fill();
        } else if (style === 'drift') {
            // big rear wing on struts + a racing stripe down the middle
            ctx.fillStyle = 'rgba(10,14,18,.92)';
            roundPath(ctx, -L / 2 - 3.6, -Wd / 2 + 4, 3.4, Wd - 8, 1);
            ctx.fill();
            ctx.strokeStyle = 'rgba(10,14,18,.9)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(-L / 2 - 0.4, -Wd * 0.22);
            ctx.lineTo(-L / 2 - 3.4, -Wd * 0.22);
            ctx.moveTo(-L / 2 - 0.4, Wd * 0.22);
            ctx.lineTo(-L / 2 - 3.4, Wd * 0.22);
            ctx.stroke();
            ctx.fillStyle = 'rgba(240,244,250,.85)';
            roundPath(ctx, roofBack, -1.5, roofFront - roofBack, 3, 1);
            ctx.fill();
            roundPath(ctx, cab.front + 5, -1.3, L / 2 - 9 - cab.front, 2.6, 1);
            ctx.fill();
        } else if (style === 'ambulance') {
            // red livery stripes along the flanks + a cross on the roof
            ctx.fillStyle = '#c0392b';
            roundPath(ctx, -L * 0.46, -Wd / 2 + 2.2, L * 0.92, 2.6, 1);
            ctx.fill();
            roundPath(ctx, -L * 0.46, Wd / 2 - 4.8, L * 0.92, 2.6, 1);
            ctx.fill();
            var ax = (roofBack + roofFront) / 2;
            ctx.fillRect(ax - 1.3, -4.2, 2.6, 8.4);
            ctx.fillRect(ax - 4.2, -1.3, 8.4, 2.6);
            ctx.fillStyle = 'rgba(192,57,43,.9)';
            roundPath(ctx, ax - 2.4, -Wd / 2 + cab.inset + 2.4, 4.8, 2, 0.8);
            ctx.fill();
        } else if (style === 'firetruck') {
            // ladder lashed along the roof + a hose reel at the rear
            ctx.strokeStyle = '#d8dde3';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(-L / 2 + 7, -Wd / 2 + cab.inset + 2);
            ctx.lineTo(cab.back - 2, -Wd / 2 + cab.inset + 2);
            ctx.moveTo(-L / 2 + 7, Wd / 2 - cab.inset - 2);
            ctx.lineTo(cab.back - 2, Wd / 2 - cab.inset - 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(216,221,227,.75)';
            ctx.lineWidth = 0.8;
            for (var fr = -L / 2 + 9; fr < cab.back - 3; fr += 5) {
                ctx.beginPath();
                ctx.moveTo(fr, -Wd / 2 + cab.inset + 2);
                ctx.lineTo(fr, Wd / 2 - cab.inset - 2);
                ctx.stroke();
            }
            ctx.fillStyle = '#7a1f18';
            ctx.beginPath();
            ctx.arc(-L * 0.30, 0, 4.4, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(20,8,6,.7)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,90,80,.95)';
            roundPath(ctx, cab.front - 6, -2, 3, 4, 0.8);
            ctx.fill();
        } else if (style === 'mixer') {
            // spinning drum over the rear axle, drawn with spiral ribs
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(-L * 0.20, 0, L * 0.185, Wd * 0.40, 0, 0, TAU);
            ctx.fillStyle = '#8f9aa6';
            ctx.fill();
            ctx.clip();
            ctx.strokeStyle = 'rgba(40,52,64,.55)';
            ctx.lineWidth = 1.6;
            for (var ms = -Wd * 0.45; ms < Wd * 0.5; ms += 5) {
                ctx.beginPath();
                ctx.moveTo(-L * 0.20 - L * 0.19, ms);
                ctx.lineTo(-L * 0.20 + L * 0.19, ms - 7);
                ctx.stroke();
            }
            ctx.restore();
            ctx.strokeStyle = 'rgba(20,28,36,.8)';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.ellipse(-L * 0.20, 0, L * 0.185, Wd * 0.40, 0, 0, TAU);
            ctx.stroke();
        } else if (style === 'yatai') {
            // striped canvas awning over the stall + hanging lantern + red round sign
            var awW = cab.back - (-L / 2 + 2);
            ctx.fillStyle = '#c8452c';
            roundPath(ctx, -L / 2 + 2, -Wd / 2 - 2.6, awW, Wd + 5.2, 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(240,235,220,.9)';
            for (var ys = -L / 2 + 5; ys < cab.back - 2; ys += 6) {
                ctx.fillRect(ys, -Wd / 2 - 2.6, 3, Wd + 5.2);
            }
            ctx.strokeStyle = 'rgba(60,20,12,.5)';
            ctx.lineWidth = 0.8;
            roundPath(ctx, -L / 2 + 2, -Wd / 2 - 2.6, awW, Wd + 5.2, 2);
            ctx.stroke();
            ctx.fillStyle = '#ffd166';
            ctx.beginPath();
            ctx.arc(cab.front + 6, Wd / 2 + 0.5, 2.3, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(90,50,10,.7)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
            var yx = (roofBack + roofFront) / 2;
            ctx.fillStyle = '#c8452c';
            ctx.beginPath();
            ctx.arc(yx, Wd / 2 - cab.inset - 1.6, 3, 0, TAU);
            ctx.fill();
        } else if (style === 'roadster') {
            // low open two-seater: stripe + short windscreen
            ctx.fillStyle = 'rgba(255,255,255,.22)';
            ctx.fillRect(cab.back + 1, -1.2, cab.front - cab.back - 2, 2.4);
            ctx.fillStyle = 'rgba(126,196,226,.55)';
            roundPath(ctx, cab.front - 6, -Wd / 2 + 3, 7, Wd - 6, 1.5);
            ctx.fill();
        } else if (style === 'cabrio') {
            // open top with a roll bar
            ctx.strokeStyle = 'rgba(220,235,245,.55)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc((cab.back + cab.front) / 2, 0, 3.2, Math.PI, TAU);
            ctx.stroke();
            ctx.fillStyle = 'rgba(20,24,26,.35)';
            ctx.fillRect(cab.back + 2, -Wd / 2 + 2, cab.front - cab.back - 4, Wd - 4);
        } else if (style === 'minivan') {
            // boxy body with big side windows
            ctx.fillStyle = 'rgba(126,196,226,.45)';
            ctx.fillRect(cab.back + 4, -Wd / 2 + 3, cab.front - cab.back - 8, 4);
            ctx.fillRect(cab.back + 4, Wd / 2 - 7, cab.front - cab.back - 8, 4);
            ctx.fillStyle = 'rgba(5,12,18,.55)';
            roundPath(ctx, cab.back + 3, -Wd / 2 + 3, cab.front - cab.back - 6, Wd - 6, 2);
            ctx.fill();
        } else if (style === 'panel') {
            // solid box van, sliding door line
            ctx.fillStyle = 'rgba(5,12,18,.7)';
            roundPath(ctx, cab.back + 2, -Wd / 2 + 2, cab.front - cab.back - 4, Wd - 4, 1.5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(220,235,245,.35)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(cab.back + 8, -Wd / 2 + 3);
            ctx.lineTo(cab.back + 8, Wd / 2 - 3);
            ctx.stroke();
        } else if (style === 'ute') {
            // open cargo bed
            ctx.fillStyle = 'rgba(4,9,13,.6)';
            roundPath(ctx, -L / 2 + 3, -Wd / 2 + 5, Math.max(7, cab.back - (-L / 2 + 3) - 3), Wd - 10, 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(220,235,245,.25)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(cab.back - 2, -Wd / 2 + 4);
            ctx.lineTo(cab.back - 2, Wd / 2 - 4);
            ctx.stroke();
        } else if (style === 'compact') {
            // small hatch with a rear light bar
            ctx.fillStyle = '#ff5a45';
            ctx.fillRect(cab.back - 1, -Wd / 2 + 2, 2.5, Wd - 4);
        } else if (style === 'sedan_lux') {
            // long hood with a chrome strip
            ctx.fillStyle = 'rgba(220,235,245,.45)';
            ctx.fillRect(cab.front - 12, -1, 10, 2);
        } else if (style === 'coupe_gt') {
            // rear spoiler
            ctx.fillStyle = '#111';
            ctx.fillRect(cab.back - 6, -Wd / 2 - 3, 8, 1.5);
            ctx.fillRect(cab.back - 6, Wd / 2 + 1.5, 8, 1.5);
        } else if (style === 'micro') {
            // bubble roof
            ctx.fillStyle = 'rgba(126,196,226,.45)';
            ctx.beginPath();
            ctx.arc((cab.back + cab.front) / 2, 0, Math.min(4, Wd / 2 - 2), 0, Math.PI, true);
            ctx.fill();
        } else if (style === 'wagon_x') {
            // roof rails
            ctx.strokeStyle = 'rgba(220,235,245,.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cab.back + 2, -Wd / 2 - 1);
            ctx.lineTo(cab.front - 2, -Wd / 2 - 1);
            ctx.moveTo(cab.back + 2, Wd / 2 + 1);
            ctx.lineTo(cab.front - 2, Wd / 2 + 1);
            ctx.stroke();
        } else if (style === 'sedan') {
            // chrome grille bars on the hood
            ctx.fillStyle = 'rgba(220,235,245,.5)';
            for (var sgi = 0; sgi < 3; sgi++) ctx.fillRect(L / 2 - 9, -Wd / 2 + 4 + sgi * 2.2, 5, 1);
        } else if (style === 'electric_sedan') {
            // blue EV stripe and charge port
            ctx.fillStyle = 'rgba(90,190,255,.85)';
            ctx.fillRect(-L * 0.40, -1.2, L * 0.80, 2.4);
            ctx.fillStyle = '#9fdcff';
            ctx.beginPath(); ctx.arc(-L / 2 + 7, 0, 2.4, 0, TAU); ctx.fill();
        } else if (style === 'van_custom') {
            // roof vent and side stripe
            ctx.fillStyle = 'rgba(5,12,18,.7)';
            roundPath(ctx, (cab.back + cab.front) / 2 - 8, -5, 16, 10, 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,120,80,.85)';
            ctx.fillRect(-L * 0.40, -Wd / 2 + 2.4, L * 0.80, 2);
        } else if (style === 'coupe_rt') {
            // twin racing stripes
            ctx.fillStyle = 'rgba(245,245,245,.85)';
            ctx.fillRect(-L * 0.42, -2.8, L * 0.84, 2.2);
            ctx.fillRect(-L * 0.42, 0.6, L * 0.84, 2.2);
        } else if (style === 'hatch') {
            // roof antenna
            ctx.strokeStyle = 'rgba(220,235,245,.6)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(cab.back + 3, 0); ctx.lineTo(cab.back + 3, -3); ctx.stroke();
        } else if (style === 'wagon') {
            // roof rack
            ctx.strokeStyle = 'rgba(220,235,245,.5)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cab.back + 2, -Wd / 2 - 1);
            ctx.lineTo(cab.front - 4, -Wd / 2 - 1);
            ctx.moveTo(cab.back + 2, Wd / 2 + 1);
            ctx.lineTo(cab.front - 4, Wd / 2 + 1);
            ctx.stroke();
        } else if (style === 'suv') {
            // roof rack and rear spare tire
            ctx.strokeStyle = 'rgba(220,235,245,.45)';
            ctx.lineWidth = 1;
            ctx.strokeRect(cab.back + 4, -Wd / 2 + 2, cab.front - cab.back - 10, Wd - 4);
            ctx.fillStyle = '#1a1e24';
            ctx.beginPath(); ctx.arc(-L / 2 + 2.5, 0, 3.6, 0, TAU); ctx.fill();
        }

        // opening door while entering / leaving
        if (car.doorOpen > 0.02) {
            ctx.save();
            ctx.translate(L * 0.28, Wd / 2 - 0.8);
            ctx.rotate(-car.doorOpen * 1.25);
            ctx.fillStyle = car.color;
            roundPath(ctx, -L * 0.33, -1.2, L * 0.33, 4.2, 1.6);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.55)';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(126,196,226,.45)';
            roundPath(ctx, -L * 0.26, -0.2, L * 0.16, 2.1, 0.8);
            ctx.fill();
            ctx.fillStyle = 'rgba(230,240,250,.5)';
            ctx.fillRect(-L * 0.1, 1.3, 2.7, 0.9);
            ctx.restore();
        }
        if (car.police) {
            // dark livery band along the shoulders
            ctx.fillStyle = 'rgba(24,43,70,.95)';
            roundPath(ctx, -L * 0.43, -Wd / 2 + 1.4, L * 0.58, 2.2, 1);
            ctx.fill();
            roundPath(ctx, -L * 0.43, Wd / 2 - 3.6, L * 0.58, 2.2, 1);
            ctx.fill();
            // low-profile roof lightbar, split blue / red
            var barX = (roofBack + roofFront) / 2;
            ctx.fillStyle = '#0a1019';
            roundPath(ctx, barX - 2.8, -Wd / 2 + cab.inset + 3.4, 5.6, Wd - cab.inset * 2 - 6.8, 1.3);
            ctx.fill();
            ctx.fillStyle = 'rgba(84,137,255,.98)';
            roundPath(ctx, barX - 2.1, -Wd / 2 + cab.inset + 4, 4.2, (Wd - cab.inset * 2 - 8) / 2, 0.8);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,68,86,.98)';
            roundPath(ctx, barX - 2.1, 0.1, 4.2, (Wd - cab.inset * 2 - 8) / 2, 0.8);
            ctx.fill();
            // push bar
            ctx.strokeStyle = '#111a25';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(L / 2 + 0.6, -Wd / 2 + 5.4);
            ctx.lineTo(L / 2 + 2.8, -Wd / 2 + 6.6);
            ctx.lineTo(L / 2 + 2.8, Wd / 2 - 6.6);
            ctx.lineTo(L / 2 + 0.6, Wd / 2 - 5.4);
            ctx.stroke();
            // spotlight by the A-pillar
            ctx.fillStyle = '#1a2532';
            ctx.beginPath();
            ctx.arc(cab.front + 1.2, -5, 1.5, 0, TAU);
            ctx.fill();
        }
        // headlights, taillights and plate
        var braking = (car === S.player.car && keys[' '] && car.speed > 25) || (car.driver === 'ai' && car.brake);
        ctx.fillStyle = '#ffeab5';
        roundPath(ctx, L / 2 - 4.4, -Wd / 2 + 3.6, 3.1, 3.6, 1);
        ctx.fill();
        roundPath(ctx, L / 2 - 4.4, Wd / 2 - 7.2, 3.1, 3.6, 1);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        ctx.fillRect(L / 2 - 3.7, -Wd / 2 + 4.2, 1.6, 1.2);
        ctx.fillRect(L / 2 - 3.7, Wd / 2 - 6.6, 1.6, 1.2);
        ctx.fillStyle = braking ? '#ff3b4d' : 'rgba(255,68,62,.86)';
        roundPath(ctx, -L / 2 + 0.8, -Wd / 2 + 3.8, 3, 4.2, 1);
        ctx.fill();
        roundPath(ctx, -L / 2 + 0.8, Wd / 2 - 8, 3, 4.2, 1);
        ctx.fill();
        if (braking) {
            drawGlowBatch([[-L / 2 - 2, -Wd / 2 + 6, 22, '#ff4052', 0.24], [-L / 2 - 2, Wd / 2 - 6, 22, '#ff4052', 0.24]]);
        }
        ctx.fillStyle = 'rgba(235,225,190,.9)';
        roundPath(ctx, -L / 2 + 1.2, -2.6, 1.5, 5.2, 0.4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,180,90,.8)';
        ctx.fillRect(L / 2 - 2.6, -Wd / 2 + 8, 1.2, 1.2);
        ctx.fillRect(L / 2 - 2.6, Wd / 2 - 9.2, 1.2, 1.2);
        ctx.fillStyle = '#080b0e';
        ctx.beginPath();
        ctx.arc(-L / 2 + 2.1, Wd / 2 - 3.1, 1.2, 0, TAU);
        ctx.fill();
        if (car === S.player.car && (S.player.muzzleT || 0) > 0) {
            ctx.save();
            ctx.translate(car.tank ? L / 2 + 7 : L / 2 + 3, 0);
            drawMuzzleFlash(car.tank ? 1.8 : 0.9);
            ctx.restore();
        }
        var _dmgFrac = clamp(1 - (car.health == null ? 1 : car.health / (carHealth(style) || 140)), 0, 1);
        if (car.health != null && car.health < (carHealth(style) || 140) * 0.45) {
            var _wreckF = clamp(1 - car.health / ((carHealth(style) || 140) * 0.45), 0, 1);
            ctx.save();
            for (var _sp = 0; _sp < 3; _sp++) {
                var _st = ((S.time * (0.32 + _sp * 0.07) + _sp * 0.37 + (car.hitSeed || 0)) % 1);
                var _smx2 = -L * 0.34 - _st * 26, _smy2 = -2 + Math.sin((S.time + _sp) * 4) * 3 - _st * 7;
                ctx.fillStyle = 'rgba(150,156,164,' + ((1 - _st) * (0.16 + _wreckF * 0.2)).toFixed(3) + ')';
                ctx.beginPath(); ctx.arc(_smx2, _smy2, 4 + _st * 13, 0, TAU); ctx.fill();
            }
            if (car.health < (carHealth(style) || 140) * 0.18) {
                var _flk = 0.7 + 0.3 * Math.sin(S.time * 21 + (car.hitSeed || 0) * 8);
                drawGlow(L * 0.18, 0, 26, '#ff8a3d', 0.42 * _flk);
                ctx.fillStyle = 'rgba(255,140,50,' + (0.78 * _flk).toFixed(3) + ')';
                ctx.beginPath();
                ctx.moveTo(L * 0.12, 0);
                ctx.quadraticCurveTo(L * 0.18, -8 * _flk, L * 0.24, -1.5);
                ctx.quadraticCurveTo(L * 0.28, 2, L * 0.20, 5 * _flk);
                ctx.quadraticCurveTo(L * 0.15, 2, L * 0.12, 0);
                ctx.fill();
                ctx.fillStyle = 'rgba(255,225,150,' + (0.85 * _flk).toFixed(3) + ')';
                ctx.beginPath();
                ctx.moveTo(L * 0.14, 0);
                ctx.quadraticCurveTo(L * 0.18, -4 * _flk, L * 0.21, 0);
                ctx.quadraticCurveTo(L * 0.18, 2.5, L * 0.14, 0);
                ctx.fill();
            }
            ctx.restore();
        }
        if (_dmgFrac > 0.25 || _carHit > 0) {
            if (car.dents && car.dents.length) {
                for (var _di = 0; _di < car.dents.length; _di++) {
                    var _dn = car.dents[_di];
                    ctx.fillStyle = 'rgba(8,10,13,' + (0.28 + _dmgFrac * 0.34).toFixed(3) + ')';
                    ctx.beginPath();
                    ctx.ellipse(_dn.x, _dn.y, _dn.s * 1.35, _dn.s * 0.85, 0.4, 0, TAU);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(230,240,250,.25)';
                    ctx.lineWidth = 0.7;
                    ctx.beginPath();
                    ctx.moveTo(_dn.x - _dn.s, _dn.y - _dn.s * 0.3);
                    ctx.lineTo(_dn.x + _dn.s * 0.2, _dn.y + _dn.s * 0.2);
                    ctx.lineTo(_dn.x + _dn.s, _dn.y - _dn.s * 0.4);
                    ctx.stroke();
                }
            }
            if (_dmgFrac > 0.5) {
                ctx.strokeStyle = 'rgba(225,240,255,' + (0.25 + _dmgFrac * 0.3).toFixed(3) + ')';
                ctx.lineWidth = 0.7;
                var _gx = cab.front - 2, _gy = -Wd * 0.18;
                ctx.beginPath();
                ctx.moveTo(_gx, _gy);
                ctx.lineTo(_gx - 4, _gy + 3);
                ctx.lineTo(_gx - 2, _gy + 7);
                ctx.moveTo(_gx - 4, _gy + 3);
                ctx.lineTo(_gx - 7, _gy + 1);
                ctx.stroke();
                ctx.fillStyle = 'rgba(16,18,22,' + (0.34 * _dmgFrac).toFixed(3) + ')';
                ctx.beginPath();
                ctx.ellipse(L * 0.24, 1, L * 0.18, Wd * 0.32, 0.25, 0, TAU);
                ctx.fill();
            }
            if (_carHit > 0) {
                ctx.globalAlpha = _carHit * 0.55;
                ctx.fillStyle = '#fff2e2';
                carBodyPath(L, Wd);
                ctx.fill();
                ctx.globalAlpha = 1;
            }
        }
        ctx.restore();
    }

    /* ------------------------- HUD ------------------------- */

    function glass(x, y, w, h, r) {
        ctx.fillStyle = 'rgba(7,11,17,.55)';
        roundPath(ctx, x, y, w, h, r);
        ctx.fill();
        ctx.strokeStyle = 'rgba(160,200,235,.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    function starPath(x, y, r) {
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
            var rad = i % 2 === 0 ? r : r * 0.45;
            var a = -Math.PI / 2 + i * Math.PI / 5;
            var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
    }

    function drawHeatBox(boxX, boxY, boxW, boxH) {
        var airMax = S.wanted >= 4.95;
        var swatHeat = S.wanted >= 5.95;
        var tankHeat = S.wanted >= 3.95;
        var pulse = 0.5 + 0.5 * Math.sin(S.time * (airMax ? 28 : 12));
        if (airMax) drawGlow(boxX + boxW / 2, boxY + boxH / 2, 165, '#ff4d6d', 0.12 + pulse * 0.09);
        if (swatHeat) drawGlow(boxX + boxW / 2, boxY + boxH / 2, 180, '#a855f7', 0.14 + pulse * 0.1);
        glass(boxX, boxY, boxW, boxH, 15);
        ctx.fillStyle = 'rgba(160,200,225,.55)';
        ctx.font = '800 8px ' + FONT;
        ctx.fillText('HEAT', boxX + 14, boxY + 16);
        ctx.textAlign = 'right';
        if (airMax) {
            ctx.fillStyle = Math.sin(S.time * 30) > 0 ? '#ff9aa8' : '#ff4d6d';
            ctx.fillText('CHOPPER', boxX + boxW - 14, boxY + 16);
        } else if (tankHeat) {
            ctx.fillStyle = Math.sin(S.time * 22) > 0 ? '#ffd166' : '#ff9d5c';
            ctx.fillText('TANK', boxX + boxW - 14, boxY + 16);
        } else if (S.wanted > 0.05) {
            var flash = S.wantedFlash > 0 && Math.sin(S.time * 24) > 0;
            ctx.fillStyle = flash ? '#ff8a9a' : 'rgba(255,120,140,.8)';
            ctx.fillText('WANTED', boxX + boxW - 14, boxY + 16);
        } else {
            ctx.fillStyle = 'rgba(140,190,220,.55)';
            ctx.fillText('CLEAN', boxX + boxW - 14, boxY + 16);
        }
        ctx.textAlign = 'left';
        for (var i = 0; i < 6; i++) {
            var a = clamp(S.wanted - i, 0, 1);
            var starX = boxX + 15 + i * 31;
            var starY = boxY + 39;
            ctx.globalAlpha = 0.15;
            ctx.fillStyle = '#ffffff';
            starPath(starX, starY, 12);
            ctx.fill();
            if (a > 0) {
                var pop = a >= 1 ? 1 + Math.sin(S.time * (airMax ? 32 : 15) + i * 0.9) * 0.08 : 1;
                ctx.globalAlpha = 0.55 + a * 0.45;
                ctx.fillStyle = i < 3 ? '#ffd166' : (i < 5 ? '#ff4d6d' : '#a855f7');
                ctx.save();
                ctx.translate(starX, starY);
                ctx.scale(pop, pop);
                starPath(0, 0, 12);
                ctx.fill();
                ctx.restore();
            }
        }
        ctx.globalAlpha = 1;
    }

    var hudStaticCache = null, hudStaticKey = '';

    function hudStaticFor(hudX, hudY, hudW, hudH, compactHud, healthX, healthLabelY, heatX) {
        var _hdpr = Math.min(2, window.devicePixelRatio || 1);
        var _key = W + ',' + H + ',' + _hdpr + ',' + (compactHud ? 1 : 0);
        if (hudStaticCache && hudStaticKey === _key) return hudStaticCache;
        var c = document.createElement('canvas');
        c.width = Math.max(2, Math.round(hudW * _hdpr));
        c.height = Math.max(2, Math.round(hudH * _hdpr));
        var g = c.getContext('2d');
        g.setTransform(_hdpr, 0, 0, _hdpr, -hudX * _hdpr, -hudY * _hdpr);
        var realCtx = ctx;
        ctx = g;
        glass(hudX, hudY, hudW, hudH, 18);
        ctx.fillStyle = 'rgba(160,200,225,.55)';
        ctx.font = '800 8px ' + FONT;
        ctx.fillText('YEN', hudX + 16, hudY + 18);
        ctx.fillStyle = 'rgba(160,200,225,.5)';
        ctx.font = '700 8px ' + FONT;
        ctx.fillText('HEALTH', healthX, healthLabelY);
        ctx.fillStyle = 'rgba(160,200,225,.62)';
        ctx.font = '800 8px ' + FONT;
        ctx.fillText('HEAT', heatX, hudY + 18);
        ctx = realCtx;
        hudStaticCache = c;
        hudStaticKey = _key;
        return c;
    }

    function drawHUD() {
        var p = S.player;
        if (!p) return;
        if (S.scene === 'wh') { var _g = document.getElementById('chHudGlass'); if (_g) _g.style.display = 'none'; drawWhHUD(); return; }
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';

        // One dashboard keeps yen, heat and the current job together.
        var m = S.mission;
        var compactHud = W < 560;
        var hudH = compactHud ? 156 : 96;
        var hudX = 14, hudY = 14, hudW = W - 32;
        if (!hudGlass) hudGlass = document.getElementById('chHudGlass');
        var _hudGlassKey2 = hudX + ',' + hudY + ',' + hudW + ',' + hudH;
        if (hudGlass && _hudGlassKey2 !== _hudGlassKey) {
            _hudGlassKey = _hudGlassKey2;
            hudGlass.style.display = 'block';
            hudGlass.style.left = hudX + 'px'; hudGlass.style.top = hudY + 'px';
            hudGlass.style.width = hudW + 'px'; hudGlass.style.height = hudH + 'px';
        }
        var healthX = compactHud ? hudX + 16 : hudX + 150;
        var healthLabelY = compactHud ? hudY + 64 : hudY + 18;
        var healthBarY = compactHud ? hudY + 71 : hudY + 25;
        var heatX = compactHud ? hudX + hudW * 0.62 : hudX + hudW * 0.42;
        var _hsc = hudStaticFor(hudX, hudY, hudW, hudH, compactHud, healthX, healthLabelY, heatX);
        ctx.save();
        ctx.setTransform(Math.min(2, window.devicePixelRatio || 1), 0, 0, Math.min(2, window.devicePixelRatio || 1), 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(_hsc, hudX, hudY, hudW, hudH);
        ctx.restore();
        ctx.fillStyle = '#b9ffcf';
        ctx.font = '800 20px ' + FONT;
        ctx.fillText(p.infYen ? '\u00a5\u221e' : '\u00a5' + Math.floor(Math.max(0, p.cash)).toLocaleString(), hudX + 16, hudY + 40);
        if (S.drunkT > 0) {
            var _ddm = Math.floor(S.drunkT / 60);
            var _dds = Math.floor(S.drunkT % 60);
            ctx.textAlign = 'center';
            ctx.fillStyle = S.drunk ? '#ff4d6d' : '#ff9aa8';
            ctx.font = '800 12px ' + FONT;
            var _label = S.drunk ? 'DRUNK' : (S.slightlyDrunk ? 'SLIGHTLY DRUNK' : 'DRINK');
            ctx.fillText(_label + ' ' + _ddm + ':' + (_dds < 10 ? '0' : '') + _dds, W / 2, 44);
            ctx.textAlign = 'left';
        } else if (S.drinkBoostT > 0) {
            var _dm = Math.floor(S.drinkBoostT / 60);
            var _ds = Math.floor(S.drinkBoostT % 60);
            ctx.textAlign = 'right';
            ctx.fillStyle = '#ff9aa8';
            ctx.font = '800 12px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('DRINK ' + _dm + ':' + (_ds < 10 ? '0' : '') + _ds, W / 2, 44);
            ctx.textAlign = 'left';
            ctx.textAlign = 'left';
        }
        if (S.adas) {
            ctx.textAlign = 'center';
            ctx.fillStyle = '#9feaff';
            ctx.font = '800 13px ' + FONT;
            var _gapTxt = S.adasLeadGap != null ? ('  gap ' + S.adasLeadGap) : '';
            ctx.fillText('ADAS  ' + (S.adasTargetMph || 0) + ' mph' + _gapTxt, W / 2, 28);
            ctx.textAlign = 'left';
        }
        ctx.fillStyle = 'rgba(255,255,255,.1)';
        roundPath(ctx, healthX, healthBarY, 84, 7, 4);
        ctx.fill();
        var hp = clamp(p.hp / 100, 0, 1);
        var hpLag = clamp((S.hpLag != null ? S.hpLag : p.hp) / 100, 0, 1);
        if (hpLag > hp) {
            ctx.fillStyle = 'rgba(255,235,235,.85)';
            roundPath(ctx, healthX, healthBarY, Math.max(2, 84 * hpLag), 7, 4);
            ctx.fill();
        }
        var _hpJit = S.hurtFlash > 0 ? Math.sin(S.time * 95) * Math.min(2.5, S.hurtFlash * 3) : 0;
        ctx.fillStyle = S.hurtFlash > 0.15 ? '#ffdbe0' : (hp > 0.5 ? '#7dffb0' : (hp > 0.25 ? '#ffd166' : '#ff6f91'));
        roundPath(ctx, healthX + _hpJit, healthBarY, Math.max(2, 84 * hp), 7, 4);
        ctx.fill();
        ctx.fillStyle = '#dceaf5';
        ctx.font = '700 10px ' + FONT;
        var status = p.car ? (p.car.heli ? 'IN CHOPPER' : 'IN CAR') : (p.sprint ? 'RUNNING' : 'ON FOOT');
        ctx.fillText(status, hudX + 16, compactHud ? hudY + 88 : hudY + 78);

        ctx.fillStyle = 'rgba(170,205,230,.65)';
        ctx.font = '600 9px ' + FONT;
        var weapon = p.car ? (p.car.tank ? 'TANK SHELL · ∞ · F' : (p.car.heli ? 'AIR-TO-GROUND · F' : 'DRIVE-BY · F')) : (p.reload > 0 ? 'RELOADING…' : 'PISTOL ' + p.ammo + '/12 · R');
        ctx.fillText(weapon, hudX + 16, compactHud ? hudY + 104 : hudY + 94);
        if (p.car) {
            ctx.fillStyle = 'rgba(160,200,225,.65)';
            ctx.font = '600 9px ' + FONT;

        }

        var heatGap = compactHud ? 21 : 23;
        var heatR = compactHud ? 8 : 9;
        var jobX = compactHud ? hudX + 16 : hudX + hudW * 0.68;
        var jobY = compactHud ? hudY + 106 : hudY;
        var jobW = compactHud ? hudW - 32 : hudX + hudW - 18 - jobX;
        ctx.fillStyle = 'rgba(160,200,225,.62)';
        ctx.font = '800 8px ' + FONT;
        var heatState = S.wanted <= 0.05 ? 'CLEAN' : (S.wanted >= 5.95 ? 'SWAT' : (S.wanted >= 4.95 ? 'CHOPPER' : (S.wanted >= 3.95 ? 'TANK' : 'WANTED')));
        ctx.textAlign = 'right';
        ctx.fillStyle = heatState === 'CLEAN' ? 'rgba(140,190,220,.55)' : '#ff9aa8';
        ctx.fillText(heatState, heatX + (compactHud ? 100 : 126), hudY + 18);
        ctx.textAlign = 'left';
        var starRowW = 5 * heatGap + 2 * heatR;
        var starStart = heatX + ((compactHud ? 100 : 126) - starRowW) / 2;
        for (var hi = 0; hi < 6; hi++) {
            var ha = clamp(S.wanted - hi, 0, 1);
            var hsx = starStart + hi * heatGap;
            var hsy = hudY + 43;
            ctx.globalAlpha = 0.15;
            ctx.fillStyle = '#ffffff';
            starPath(hsx, hsy, heatR);
            ctx.fill();
            if (ha > 0) {
                var hpop = ha >= 1 ? 1 + Math.sin(S.time * 15 + hi * 0.9) * 0.08 : 1;
                ctx.globalAlpha = 0.55 + ha * 0.45;
                ctx.fillStyle = hi < 3 ? '#ffd166' : (hi < 5 ? '#ff4d6d' : '#a855f7');
                ctx.save();
                ctx.translate(hsx, hsy);
                ctx.scale(hpop, hpop);
                starPath(0, 0, heatR);
                ctx.fill();
                ctx.restore();
            }
        }
        ctx.globalAlpha = 1;

        // thermometer (visual only for now): half full, blue at bottom to red at top
        var thermoX = starStart + starRowW + 12;
        var thermoY = hudY + 14;
        var thermoW = 7;
        var thermoH = 46;
        var bulbR = 6;
        var bulbY = thermoY + thermoH + bulbR - 2;
        // tube background
        ctx.fillStyle = 'rgba(0,0,0,.5)';
        roundPath(ctx, thermoX, thermoY, thermoW, thermoH, thermoW / 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(thermoX + thermoW / 2, bulbY, bulbR, 0, TAU);
        ctx.fill();
        // fill (half): bottom half of tube + bulb
        var thermoGrad = ctx.createLinearGradient(thermoX, thermoY + thermoH, thermoX, thermoY);
        thermoGrad.addColorStop(0, '#3b82f6');
        thermoGrad.addColorStop(0.5, '#ff9d5c');
        thermoGrad.addColorStop(1, '#ef4444');
        var thermoFill = clamp(((S.temp != null ? S.temp : 30) / 50), 0, 1);
        var thermoFillH = thermoH * thermoFill;
        ctx.fillStyle = thermoGrad;
        ctx.fillRect(thermoX + 1.5, thermoY + thermoH - thermoFillH, thermoW - 3, thermoFillH);
        ctx.beginPath();
        ctx.arc(thermoX + thermoW / 2, bulbY, bulbR - 1.5, 0, TAU);
        ctx.fill();
        // outline
        ctx.strokeStyle = 'rgba(160,200,225,.7)';
        ctx.lineWidth = 1;
        roundPath(ctx, thermoX, thermoY, thermoW, thermoH, thermoW / 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(thermoX + thermoW / 2, bulbY, bulbR, 0, TAU);
        ctx.stroke();
        // cap at top
        ctx.fillStyle = 'rgba(160,200,225,.7)';
        roundPath(ctx, thermoX - 1, thermoY - 3, thermoW + 2, 4, 2);
        ctx.fill();
        // tick marks on the right
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.lineWidth = 1;
        for (var ti = 0; ti <= 4; ti++) {
            var ty = thermoY + (thermoH / 4) * ti;
            ctx.beginPath();
            ctx.moveTo(thermoX + thermoW + 2, ty);
            ctx.lineTo(thermoX + thermoW + 6, ty);
            ctx.stroke();
        }
        // Celsius label: 30 (middle of 0-50 range)
        ctx.fillStyle = 'rgba(220,235,250,.85)';
        ctx.font = '700 9px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText(Math.round(S.temp != null ? S.temp : 30) + '\u00b0C', thermoX + thermoW / 2, bulbY + bulbR + 13);
        ctx.textAlign = 'left';

        var jobLabel = 'JOB';
        var jobTitle = m ? (m.stage === 'idle' ? 'YELLOW PHONE' : m.title.toUpperCase()) : 'NO JOB';
        var jobSub = m
            ? (m.stage === 'idle' ? 'walk up to start a job' : (Math.max(1, Math.round((S.nav.dist || len(m.x - playerX(), m.y - playerY())) / 8)) + ' m · ' + Math.max(0, Math.ceil(m.timer)) + 's'))
            : '';
        if (S.waypoint && (!m || m.stage === 'idle')) {
            jobLabel = 'ROUTE';
            jobTitle = S.waypoint.name.toUpperCase();
            jobSub = Math.max(1, Math.round((S.nav.dist || 0) / 8)) + ' m · N TO CLEAR';
        }
        ctx.fillStyle = 'rgba(160,200,225,.62)';
        ctx.font = '800 8px ' + FONT;
        ctx.fillText(jobLabel, jobX, jobY + 18);
        ctx.fillStyle = m && m.stage === 'deliver' ? '#a8ffcb' : '#ffe2a0';
        ctx.font = '800 10px ' + FONT;
        var jobTitleMax = jobW - 12;
        var jobTitleText = jobTitle;
        while (jobTitleText.length > 4 && ctx.measureText(jobTitleText).width > jobTitleMax) jobTitleText = jobTitleText.slice(0, -2);
        ctx.fillText(jobTitleText, jobX, jobY + 44);
        ctx.fillStyle = 'rgba(195,240,255,.8)';
        ctx.font = '600 8px ' + FONT;
        ctx.fillText(jobSub, jobX, jobY + 62);
        if (m && m.stage !== 'idle') {
            var jp = clamp(1 - m.timer / (m.stage === 'pickup' ? 78 : 58), 0, 1);
            ctx.fillStyle = 'rgba(255,255,255,.09)';
            roundPath(ctx, jobX, jobY + 75, Math.max(20, jobW - 12), 4, 2);
            ctx.fill();
            ctx.fillStyle = m.stage === 'deliver' ? '#a8ffcb' : '#ffd166';
            roundPath(ctx, jobX, jobY + 75, Math.max(2, (jobW - 12) * jp), 4, 2);
            ctx.fill();
        }
        if (cityMp.active) {
            ctx.textAlign = 'right';
            ctx.fillStyle = '#9feaff';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText('ONLINE · ' + (cityMp.players.length || 1), hudX + hudW - 16, hudY + 18);
            ctx.textAlign = 'left';
        }

        var dashBottom = hudY + hudH + 8;
        if (S.hidden) {
            ctx.font = '800 10px ' + FONT;
            var htxt = 'HIDDEN · HEAT COOLING';
            var hwid = ctx.measureText(htxt).width + 34;
            glass(hudX, dashBottom, hwid, 30, 15);
            ctx.fillStyle = '#7dffb0';
            ctx.textAlign = 'center';
            ctx.fillText(htxt, hudX + hwid / 2, dashBottom + 20);
            ctx.textAlign = 'left';
            dashBottom += 38;
        }

        // pull-over meter (one and two stars)
        if (S.arrestT > 0.02) {
            var ap = clamp(S.arrestT / 2.4, 0, 1);
            var aw = 226, ax = hudX, ay = dashBottom;
            glass(ax, ay, aw, 44, 13);
            ctx.font = '800 9px ' + FONT;
            ctx.fillStyle = Math.sin(S.time * 18) > 0 ? '#ffd166' : '#ff9d5c';
            ctx.fillText('PULL OVER · GETTING BUSTED', ax + 14, ay + 18);
            ctx.fillStyle = 'rgba(255,255,255,.1)';
            roundPath(ctx, ax + 14, ay + 26, aw - 28, 8, 4);
            ctx.fill();
            ctx.fillStyle = ap > 0.66 ? '#ff5a70' : '#ffd166';
            roundPath(ctx, ax + 14, ay + 26, (aw - 28) * ap, 8, 4);
            ctx.fill();
        }

        // heist card
        if (S.heist && (S.heist.stage === 'escape' || S.heist.stage === 'scout')) {
            var hh = S.heist;
            var nearBank = len(playerX() - hh.x, playerY() - hh.y) < 1500;
            if (hh.stage === 'escape' || nearBank) {
                var hcw = Math.min(320, W - 40);
                var hcy = dashBottom;
                glass(hudX, hcy, hcw, 66, 16);
                ctx.fillStyle = 'rgba(160,200,225,.6)';
                ctx.font = '800 8px ' + FONT;
                ctx.fillText(hh.stage === 'escape' ? 'HEIST \u00b7 LOOT' : 'HEIST \u00b7 KESSLER BANK', hudX + 16, hcy + 20);
                ctx.fillStyle = hh.stage === 'escape' ? '#a8ffcb' : '#ff9d5c';
                ctx.font = '800 12px ' + FONT;
                if (hh.stage === 'escape') {
                    ctx.fillText('Drop at ' + hh.dropName, hudX + 16, hcy + 40);
                    ctx.fillStyle = 'rgba(200,230,245,.75)';
                    ctx.font = '700 9px ' + FONT;
                    ctx.fillText('\u00a5' + (hh.payout + y(Math.min(1500, Math.max(0, Math.ceil(hh.timer))) * 12)).toLocaleString() + ' waiting', hudX + 16, hcy + 56);
                    ctx.textAlign = 'right';
                    ctx.fillStyle = hh.timer < 20 ? '#ff6f91' : '#ffd166';
                    ctx.font = '800 16px ' + FONT;
                    ctx.fillText(Math.max(0, Math.ceil(hh.timer)) + 's', hudX + hcw - 16, hcy + 40);
                    ctx.textAlign = 'left';
                } else {
                    ctx.fillText('E at the bank to start', hudX + 16, hcy + 40);
                    ctx.fillStyle = 'rgba(200,230,245,.75)';
                    ctx.font = '700 9px ' + FONT;
                    ctx.fillText('\u00a5' + hh.payout.toLocaleString() + ' \u00b7 drill, grab, escape', hudX + 16, hcy + 56);
                }
                dashBottom += 76;
            }
        }

        // enterable place prompt
        if (!S.player.car) {
            var place = nearestPlace();
            if (place) {
                var placeName = place.kind === 'apartment' || place.kind === 'house'
                    ? placeTitle(place.kind, S.buildings.indexOf(place) + 1)
                    : placeTitle(place.kind, S.buildings.indexOf(place) + 1);
                ctx.font = '800 10px ' + FONT;
                var ptxt = 'E · enter ' + placeName;
                var pwid = ctx.measureText(ptxt).width + 34;
                var pxx = (W - pwid) / 2;
                glass(pxx, H - 118, pwid, 30, 15);
                ctx.fillStyle = '#ffd166';
                ctx.textAlign = 'center';
                ctx.fillText(ptxt, W / 2, H - 99);
                ctx.textAlign = 'left';
            }
        }
        // warehouse entry prompt
        if (!S.player.car) {
            for (var wb = 0; wb < S.buildings.length; wb++) {
                var wbl = S.buildings[wb];
                if (!wbl.bay) continue;
                if (!nearBayDoor(wbl, S.player.x, S.player.y)) continue;
                ctx.font = '800 10px ' + FONT;
                var wtxt = 'E · enter the warehouse';
                var wwid = ctx.measureText(wtxt).width + 34;
                var wx = (W - wwid) / 2;
                glass(wx, H - 118, wwid, 30, 15);
                ctx.fillStyle = '#7dffb0';
                ctx.textAlign = 'center';
                ctx.fillText(wtxt, W / 2, H - 99);
                ctx.textAlign = 'left';
                break;
            }
        }

        // shared taxi prompt — another player's cab with a free seat
        if (!S.player.car && cityMp.active && !cityMp.rideId) {
            var sharedT = cityMpNearestTaxi();
            if (sharedT) {
                var sfree = Math.max(0, sharedT.taxi.seats - sharedT.taxi.riders);
                var stxt = 'E · JOIN ' + (sharedT.remote.name || 'TAXI') + "'S TAXI · " + sfree + ' FREE';
                ctx.font = '800 10px ' + FONT;
                var swid = ctx.measureText(stxt).width + 34;
                var sx = (W - swid) / 2;
                glass(sx, H - 118, swid, 30, 15);
                ctx.fillStyle = '#ffd166';
                ctx.textAlign = 'center';
                ctx.fillText(stxt, W / 2, H - 99);
                ctx.textAlign = 'left';
            }
        }

        // heist entry / hand-off prompt
        if (!S.player.car && S.heist) {
            var ht = heistTargetPoint();
            if (ht && len(S.player.x - ht.x, S.player.y - ht.y) < 145) {
                var htxt = S.heist.stage === 'escape' ? 'E \u00b7 HAND OFF THE LOOT' : 'E \u00b7 CASE THE BANK';
                ctx.font = '800 10px ' + FONT;
                var hwid2 = ctx.measureText(htxt).width + 34;
                var hx2 = (W - hwid2) / 2;
                glass(hx2, H - 118, hwid2, 30, 15);
                ctx.fillStyle = S.heist.stage === 'escape' ? '#7dffb0' : '#ff9d5c';
                ctx.textAlign = 'center';
                ctx.fillText(htxt, W / 2, H - 99);
                ctx.textAlign = 'left';
            }
        }

        // vending machine prompt
        if (!S.player.car) {
            var vmp = nearestVending();
            if (vmp) {
                var vtxt = vmp.smashed ? 'smashed \u00b7 nothing left' : 'E \u00b7 drink \u00a5' + y(30) + ' \u00b7 +15 HP';
                ctx.font = '800 10px ' + FONT;
                var vwid = ctx.measureText(vtxt).width + 34;
                var vx2 = (W - vwid) / 2;
                glass(vx2, H - 118, vwid, 30, 15);
                ctx.fillStyle = vmp.smashed ? '#7f93a6' : '#9fdcff';
                ctx.textAlign = 'center';
                ctx.fillText(vtxt, W / 2, H - 99);
                ctx.textAlign = 'left';
            }
        }

        // yatai stall (battery pack) prompt
        if (!S.player.car) {
            var stlp = nearestStall();
            if (stlp) {
                var stxt = 'E \u00b7 charge \u00a550000 \u00b7 100%';
                ctx.font = '800 10px ' + FONT;
                var stwid = ctx.measureText(stxt).width + 34;
                var stx = (W - stwid) / 2;
                glass(stx, H - 118, stwid, 30, 15);
                ctx.fillStyle = '#9fdcff';
                ctx.textAlign = 'center';
                ctx.fillText(stxt, W / 2, H - 99);
                ctx.textAlign = 'left';
            }
        }

        drawGoalPointer();

        // prompt
        if (!p.car && S.started) {
            var car = nearestCar();
            if (car) {
                var txt = car.driver === 'ai' ? 'E · STEAL CAR' : 'E · GET IN';
                ctx.font = '800 11px ' + FONT;
                var tw2 = ctx.measureText(txt).width;
                var px2 = W / 2 - tw2 / 2 - 18;
                glass(px2, H - 78, tw2 + 36, 32, 16);
                ctx.fillStyle = '#ffe2a0';
                ctx.textAlign = 'center';
                ctx.fillText(txt, W / 2, H - 57);
                ctx.textAlign = 'left';
            }
        }

        // hint
        var hintAlpha = S.hintT > 0 ? 1 : 0.38;
        ctx.globalAlpha = hintAlpha;
        ctx.fillStyle = 'rgba(210,230,245,.8)';
        ctx.font = '600 9px ' + FONT;
        var hint;
        if (S.trainRide) {
            var _nx = null;
            if (S.train) {
                var _bestD = 1e9;
                for (var _ni = 0; _ni < TRAIN_STATIONS.length; _ni++) {
                    var _st = TRAIN_STATIONS[_ni];
                    var _dd = ((_st.t - (S.train.t || 0)) % TRAIN_PERIM + TRAIN_PERIM) % TRAIN_PERIM;
                    if (_dd > 0 && _dd < _bestD) { _bestD = _dd; _nx = _st.name; }
                }
            }
            hint = 'Riding train' + (_nx ? ' · next stop: ' + _nx : '') + ' · E to exit at a station';
        } else {
            hint = p.car
                ? 'WASD drive · SPACE handbrake · F drive-by · E get out · P phone · R reload'
                : 'WASD walk · SHIFT sprint · E take a car · F / SPACE shoot · P phone · R reload';
        }
        ctx.fillText(hint, 18, H - 18);
        ctx.globalAlpha = 1;

        // dialogue
        if (S.talk) {
            var dbw = Math.min(620, W - 80);
            var dbx = (W - dbw) / 2;
            var dby = H - 178;
            glass(dbx, dby, dbw, 78, 18);
            ctx.fillStyle = '#ffd166';
            ctx.font = '800 9px ' + FONT;
            ctx.fillText(String(S.talk.name).toUpperCase(), dbx + 22, dby + 24);
            ctx.fillStyle = '#eaf6ff';
            ctx.font = '700 13px ' + FONT;
            wrapText(S.talk.line, dbx + 22, dby + 46, dbw - 44, 17);
        }

        // npc chat input
        if (S.npcChat) {
            var cbw = Math.min(620, W - 80);
            var cbx = (W - cbw) / 2;
            var cby = H - 110;
            glass(cbx, cby, cbw, 46, 16);
            ctx.fillStyle = '#ffd166';
            ctx.font = '800 9px ' + FONT;
            ctx.fillText(String((S.npcChat.ped && S.npcChat.ped.name) || 'LOCAL').toUpperCase() + (S.npcChat.busy ? '  (thinking...)' : ''), cbx + 22, cby + 16);
            ctx.fillStyle = '#eaf6ff';
            ctx.font = '700 13px ' + FONT;
            var _inp = (S.npcChat.text || '') + (S.npcChat.busy ? '' : '_');
            wrapText(_inp, cbx + 22, cby + 34, cbw - 44, 17);
            ctx.fillStyle = 'rgba(210,230,245,.6)';
            ctx.font = '600 9px ' + FONT;
            ctx.fillText('Type and press Enter to talk · Esc to leave', cbx + 22, cby + 44);
        }

        // toast
        if (S.toastT > 0 && S.toast) {
            var ta = Math.min(1, S.toastT / 0.35);
            ctx.globalAlpha = ta;
            ctx.font = '800 11px ' + FONT;
            var tw3 = ctx.measureText(S.toast).width;
            var tx = W / 2 - tw3 / 2 - 18;
            glass(tx, H - 124, tw3 + 36, 34, 17);
            ctx.fillStyle = S.toastColor;
            ctx.textAlign = 'center';
            ctx.fillText(S.toast, W / 2, H - 102);
            ctx.textAlign = 'left';
            ctx.globalAlpha = 1;
        }

        // crosshair
        var _inShootingRange = (S.scene === 'wh' && S.wh && S.wh.kind === 'shooting');
        if (!p.car && (pointer.active || _inShootingRange) && S.started && !S.over) {
            var _cx = pointer.active ? pointer.x : (W / 2);
            var _cy = pointer.active ? pointer.y : (H / 2);
            if (_cx > 0 && _cx < W && _cy > 0 && _cy < H) {
                ctx.strokeStyle = 'rgba(255,240,200,.6)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(_cx, _cy, 7, 0, TAU);
                ctx.moveTo(_cx - 12, _cy);
                ctx.lineTo(_cx - 4, _cy);
                ctx.moveTo(_cx + 4, _cy);
                ctx.lineTo(_cx + 12, _cy);
                ctx.moveTo(_cx, _cy - 12);
                ctx.lineTo(_cx, _cy - 4);
                ctx.moveTo(_cx, _cy + 4);
                ctx.lineTo(_cx, _cy + 12);
                ctx.stroke();
            }
        }

        // speed
        if (p.car) {
            var mph = Math.round(len(p.car.vx, p.car.vy) * 0.24);
            ctx.textAlign = 'right';
            ctx.fillStyle = 'rgba(190,225,245,.6)';
            ctx.font = '800 8px ' + FONT;
            ctx.fillText('MPH', W - 20, H - 12);
            ctx.fillStyle = '#eaf6ff';
            ctx.font = '800 22px ' + FONT;
            ctx.fillText(String(mph), W - 52, H - 12);
            ctx.textAlign = 'left';
        }
    }

    /* ------------------------- big city map ------------------------- */

    var DISTRICT_GROUND = {
        downtown: '#121826', suburbs: '#12201a', airport: '#181d21', docks: '#101d26',
        casino: '#1e1326', zoo: '#0f2417', apartments: '#181522', restaurant: '#1e150f',
        landmark: '#1a1712', city: '#131924', loop: '#151a21', beltway: '#151a21', outskirts: '#16180f',
        commercial: '#1a1620', jail: '#111826'
    };
    var MAP_TINTS = {
        downtown: '#2a3b52', suburbs: '#2a4a33', airport: '#3a4248', docks: '#254456',
        casino: '#4a2f5c', zoo: '#2a5538', apartments: '#3b3150', restaurant: '#4d3727',
        landmark: '#4a4230', city: '#2f3b4e', loop: '#4c442c', beltway: '#4c442c', outskirts: '#343a2c',
        commercial: '#583a63', jail: '#27384f', marina: '#224a5c', water: '#0c2a40'
    };
    var DISTRICT_ACCENT = {
        downtown: '#5fe7ff', suburbs: '#7dffb0', airport: '#dfe8f2', docks: '#4fb0c8',
        casino: '#c084fc', zoo: '#8be08b', apartments: '#a89bc4', restaurant: '#ff9d5c',
        landmark: '#ffd166', city: '#7fa5c4', loop: '#ffd166', beltway: '#ffd166', outskirts: '#9aa38f',
        commercial: '#ff7fd1', jail: '#8fb8ff'
    };
    var MAP_LABELS = [
        ['DOWNTOWN', 0, 0], ['DOWNTOWN LOOP', 0, LOOP_R], ['THE OUTSKIRTS', 0, LOOP_R + 5],
        ['APARTMENTS', 28, 6], ['MIDTOWN', 46, -10],         ['CASINO STRIP', 0, 18],
        ['RESTAURANT ROW', 24, -22], ['THE DOCKS', 60, 68], ['AIRPORT', -52, -42],
        ['CITY ZOO', 52, -44], ['THE SUBURBS', 68, 6], ['VESPERA BELTWAY', 0, BELT_R],
        ['COMMERCIAL DISTRICT', 26, -6], ['POLICE JAIL', JAIL_I, JAIL_J], ['BANK', BANK_I, BANK_J]
    ];

    function snapRoad(x, y) {
        var a = nodeAt(x, y);
        return nodePoint(a.i, a.j);
    }

    function setWaypointAt(wx, wy, name) {
        var pt = snapRoad(wx, wy);
        S.waypoint = { x: pt.x, y: pt.y, name: name || 'Custom route' };
        S.nav.key = '';
        S.nav.t = 0;
        S.mapOpen = false;
        toast('Route set · ' + S.waypoint.name, '#ffd166');
    }

    var USE_ORGANIC_MAP = true;
    function buildMapCanvas() {
        var _style = USE_ORGANIC_MAP ? 'organic' : 'classic';
        if (S.mapCanvas && S.mapCanvas._seed === S.seed && S.mapCanvas._style === _style) return;
        if (USE_ORGANIC_MAP) { buildMapCanvasOrganic(); return; }
        buildMapCanvasClassic();
    }
    function buildMapCanvasClassic() {
        if (S.mapCanvas && S.mapCanvas._seed === S.seed && S.mapCanvas._style === 'classic') return;
        var N = 1200;
        if (!S.mapCanvas) {
            S.mapCanvas = document.createElement('canvas');
            S.mapCanvas.width = N; S.mapCanvas.height = N;
        }
        var g = S.mapCanvas.getContext('2d');
        g.clearRect(0, 0, N, N);
        g.fillStyle = '#070b11';
        g.fillRect(0, 0, N, N);
        var per = N / (GRID * 2 + 1);
        for (var i = -GRID; i <= GRID; i++) {
            for (var j = -GRID; j <= GRID; j++) {
                var d = districtAt(i, j);
                var bx = (i + GRID) * per, by = (j + GRID) * per;
                if (d === 'loop' || d === 'beltway' || d === 'water') {
                    g.fillStyle = MAP_TINTS[d];
                    g.fillRect(bx, by, per + 0.6, per + 0.6);
                } else {
                    g.fillStyle = MAP_TINTS[d] || '#2f3b4e';
                    g.fillRect(bx + per * 0.1, by + per * 0.1, per * 0.8, per * 0.8);
                }
            }
        }
        // ring highway centre lines
        g.strokeStyle = 'rgba(255,224,150,.85)';
        g.lineWidth = Math.max(1, per * 0.9);
        g.setLineDash([per * 2, per * 1.4]);
        [LOOP_R, BELT_R].forEach(function (r) {
            var a = (r + 1 + GRID) * per;
            var sz = per * 2;
            g.strokeRect(a, a, sz, sz);
        });
        g.setLineDash([]);
        S.mapCanvas._seed = S.seed;
        S.mapCanvas._style = 'classic';
    }

    function buildMapCanvasOrganic() {
        if (!S.mapCanvas) {
            S.mapCanvas = document.createElement('canvas');
            S.mapCanvas.width = 1200; S.mapCanvas.height = 1200;
        }
        var N = 1200;
        var g = S.mapCanvas.getContext('2d');
        g.clearRect(0, 0, N, N);
        // water base so gaps read as water, not black voids
        g.fillStyle = '#0c2a40';
        g.fillRect(0, 0, N, N);
        var per = N / (GRID * 2 + 1);
        function hsh(a, b) { var v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); }
        // district tiles: small jitter + rounded corners + slight overlap
        for (var i = -GRID; i <= GRID; i++) {
            for (var j = -GRID; j <= GRID; j++) {
                var d = districtAt(i, j);
                if (d === 'water') continue;
                var col = MAP_TINTS[d] || '#2f3b4e';
                var bx = (i + GRID) * per, by = (j + GRID) * per;
                var jx = (hsh(i, j) - 0.5) * per * 0.42;
                var jy = (hsh(j, i) - 0.5) * per * 0.42;
                var w = per * 1.08 + (hsh(i + 1, j) - 0.5) * per * 0.18;
                var hh = per * 1.08 + (hsh(i, j + 1) - 0.5) * per * 0.18;
                var r = Math.max(1.5, per * 0.32);
                g.fillStyle = col;
                roundPath(g, bx + per * 0.0 + jx, by + per * 0.0 + jy, w, hh, r);
                g.fill();
            }
        }
        // ring highways as curved rounded rectangles
        g.strokeStyle = 'rgba(255,224,150,.72)';
        g.lineWidth = Math.max(1, per * 0.9);
        g.setLineDash([per * 2, per * 1.4]);
        [LOOP_R, BELT_R].forEach(function (r) {
            var a = (r + 1 + GRID) * per;
            var sz = per * 2;
            var rad = per * 4.5;
            var wob = (hsh(r, r) - 0.5) * per * 1.2;
            roundPath(g, a + wob, a - wob, sz - per * 1.2, sz - per * 1.2, rad);
            g.stroke();
        });
        g.setLineDash([]);
        // a few curved street lines for an organic feel
        g.strokeStyle = 'rgba(255,255,255,.07)';
        g.lineWidth = Math.max(1, per * 0.32);
        for (var k = 0; k < 22; k++) {
            var sx = hsh(k, 1) * N, sy = hsh(k, 2) * N;
            var c1x = sx + (hsh(k, 3) - 0.5) * N * 0.35;
            var c1y = sy + (hsh(k, 4) - 0.5) * N * 0.35;
            var ex = sx + (hsh(k, 5) - 0.5) * N * 0.5;
            var ey = sy + (hsh(k, 6) - 0.5) * N * 0.5;
            g.beginPath();
            g.moveTo(sx, sy);
            g.quadraticCurveTo(c1x, c1y, ex, ey);
            g.stroke();
        }
        S.mapCanvas._seed = S.seed;
        S.mapCanvas._style = 'organic';
    }

    function drawBigMap() {
        ctx.fillStyle = '#05070c';
        ctx.fillRect(0, 0, W, H);

        var pad = Math.max(12, Math.min(W, H) * 0.022);
        var headerH = 70, footerH = 44;
        var ms = Math.max(180, Math.min(W - pad * 2 - 52, H - pad * 2 - headerH - footerH - 20, 860));
        var panelW = ms + 52;
        var panelH = headerH + ms + footerH;
        var px = (W - panelW) / 2, py = (H - panelH) / 2;

        ctx.save();
        roundPath(ctx, px, py, panelW, panelH, 22);
        ctx.fillStyle = 'rgba(9,14,22,.98)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,200,255,.24)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.clip();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#f2f8ff';
        ctx.font = '900 21px ' + FONT;
        ctx.fillText(CITY_NAME, px + 26, py + 38);
        ctx.fillStyle = '#7fa5c4';
        ctx.font = '700 9px ' + FONT;
        ctx.fillText('CITY MAP · ' + S.pois.length + ' NAMED PLACES · CLICK TO ROUTE', px + 27, py + 55);

        var close = { x: px + panelW - 30, y: py + 30, r: 16 };
        ctx.beginPath();
        ctx.arc(close.x, close.y, close.r, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,.1)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.28)';
        ctx.stroke();
        ctx.fillStyle = '#eaf6ff';
        ctx.font = '800 14px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('\u00d7', close.x, close.y + 5);
        ctx.textAlign = 'left';

        var ox = px + (panelW - ms) / 2, oy = py + headerH;
        var sc = ms / (GRID * CELL * 2);
        var cxw = ox + ms / 2, cyw = oy + ms / 2;
        function mapX(wx) { return cxw + wx * sc; }
        function mapY(wy) { return cyw + wy * sc; }

        ctx.fillStyle = '#0a0f16';
        ctx.fillRect(ox - 6, oy - 6, ms + 12, ms + 12);
        buildMapCanvas();
        ctx.drawImage(S.mapCanvas, ox, oy, ms, ms);

        // island coastline outline
        ctx.save();
        ctx.translate(cxw, cyw);
        ctx.scale(sc, sc);
        traceIslandPath(ctx);
        ctx.strokeStyle = 'rgba(120,205,255,.5)';
        ctx.lineWidth = 1.8 / sc;
        ctx.stroke();
        ctx.restore();
        // train stations
        if (typeof TRAIN_STATIONS !== 'undefined') {
            for (var tsm = 0; tsm < TRAIN_STATIONS.length; tsm++) {
                var tsmn = TRAIN_STATIONS[tsm];
                ctx.fillStyle = '#ffd166';
                ctx.fillRect(mapX(tsmn.x) - 4, mapY(tsmn.y) - 4, 8, 8);
                ctx.fillStyle = 'rgba(255,209,102,.85)';
                ctx.font = '700 8px ' + FONT;
                ctx.textAlign = 'center';
                ctx.fillText(tsmn.name.replace('VESPERA ', ''), mapX(tsmn.x), mapY(tsmn.y) - 7);
            }
        }
        // beltway track loop
        ctx.strokeStyle = 'rgba(205,220,235,.5)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(mapX(-TRAIN_R), mapY(-TRAIN_R), mapX(TRAIN_R) - mapX(-TRAIN_R), mapY(TRAIN_R) - mapY(-TRAIN_R));

        // keep labels from stacking on top of each other
        var placed = [];
        function canPlace(box) {
            for (var q = 0; q < placed.length; q++) {
                var o = placed[q];
                if (box.x < o.x + o.w && box.x + box.w > o.x && box.y < o.y + o.h && box.y + box.h > o.y) return false;
            }
            placed.push(box);
            return true;
        }

        // district names
        ctx.textAlign = 'center';
        ctx.font = '900 ' + (ms < 460 ? 9 : 10) + 'px ' + FONT;
        for (var li = 0; li < MAP_LABELS.length; li++) {
            var lab = MAP_LABELS[li];
            var lx = mapX(lab[1] * CELL), ly = mapY(lab[2] * CELL);
            if (lx < ox + 26 || lx > ox + ms - 26 || ly < oy + 12 || ly > oy + ms - 12) continue;
            var lw = ctx.measureText(lab[0]).width + 12;
            if (!canPlace({ x: lx - lw / 2, y: ly - 9, w: lw, h: 16 })) continue;
            ctx.fillStyle = 'rgba(5,8,12,.72)';
            roundPath(ctx, lx - lw / 2, ly - 9, lw, 16, 5);
            ctx.fill();
            ctx.fillStyle = 'rgba(210,232,248,.85)';
            ctx.fillText(lab[0], lx, ly + 3);
        }

        // named places — dots always show, names are placed only where they fit
        S.mapHits = [];
        ctx.font = '700 ' + (ms < 460 ? 8 : 9) + 'px ' + FONT;
        for (var i = 0; i < S.pois.length; i++) {
            var poi = S.pois[i];
            var sx = mapX(poi.x), sy = mapY(poi.y);
            if (sx < ox || sx > ox + ms || sy < oy || sy > oy + ms) continue;
            var accent = DISTRICT_ACCENT[poi.district] || '#9fc5df';
            ctx.fillStyle = accent;
            ctx.beginPath();
            ctx.arc(sx, sy, 2.6, 0, TAU);
            ctx.fill();
            var right = sx < ox + ms * 0.68;
            var tx = right ? sx + 6 : sx - 6;
            ctx.textAlign = right ? 'left' : 'right';
            var tw = ctx.measureText(poi.name).width;
            var bx = right ? tx : tx - tw;
            var box = { x: bx - 3, y: sy - 8, w: tw + 6, h: 14 };
            var visible = canPlace(box);
            if (visible) {
                ctx.lineWidth = 3;
                ctx.strokeStyle = '#05070c';
                ctx.strokeText(poi.name, tx, sy + 3);
                ctx.fillStyle = 'rgba(226,240,252,.94)';
                ctx.fillText(poi.name, tx, sy + 3);
            }
            S.mapHits.push({ sx: sx, sy: sy, wx: poi.x, wy: poi.y, name: poi.name, box: box });
        }
        ctx.textAlign = 'left';

        // hovered place: always name it, even when its label was crowded out
        if (pointer.active) {
            for (var hi = 0; hi < S.mapHits.length; hi++) {
                var hh = S.mapHits[hi];
                var hb = hh.box;
                var inBox2 = hb && pointer.x >= hb.x && pointer.x <= hb.x + hb.w && pointer.y >= hb.y && pointer.y <= hb.y + hb.h;
                if (!inBox2 && len(pointer.x - hh.sx, pointer.y - hh.sy) >= 14) continue;
                ctx.beginPath();
                ctx.arc(hh.sx, hh.sy, 6, 0, TAU);
                ctx.strokeStyle = '#ffd166';
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.font = '700 10px ' + FONT;
                var hlabel = hh.name + '  \u00b7  ' + formatMeters(len(hh.wx - playerX(), hh.wy - playerY()));
                var htw = ctx.measureText(hlabel).width;
                var hbx = clamp(hh.sx - htw / 2 - 8, ox + 4, ox + ms - htw - 20);
                var hby = hh.sy - 30 < oy + 4 ? hh.sy + 12 : hh.sy - 30;
                ctx.fillStyle = 'rgba(8,12,18,.94)';
                roundPath(ctx, hbx, hby, htw + 16, 18, 6);
                ctx.fill();
                ctx.strokeStyle = 'rgba(255,209,102,.6)';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = '#fff3cf';
                ctx.textAlign = 'left';
                ctx.fillText(hlabel, hbx + 8, hby + 13);
                break;
            }
        }

        // active route
        if (S.nav.points.length > 1) {
            var navColor = S.waypoint ? '#ffd166' : (S.mission && S.mission.stage === 'deliver' ? '#7dffb0' : '#5fe7ff');
            ctx.strokeStyle = hexRgba(navColor, 0.85);
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (var n = 0; n < S.nav.points.length; n++) {
                var np = S.nav.points[n];
                if (n === 0) ctx.moveTo(mapX(np.x), mapY(np.y));
                else ctx.lineTo(mapX(np.x), mapY(np.y));
            }
            ctx.stroke();
        }

        // waypoint + mission + player
        if (S.home) {
            var hmx = mapX(S.home.x), hmy = mapY(S.home.y);
            ctx.fillStyle = '#7dffb0';
            ctx.beginPath();
            ctx.moveTo(hmx, hmy - 8);
            ctx.lineTo(hmx + 7, hmy + 5);
            ctx.lineTo(hmx - 7, hmy + 5);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#05070c';
            ctx.lineWidth = 1.2;
            ctx.stroke();
        }
        if (S.waypoint) {
            var wxp = mapX(S.waypoint.x), wyp = mapY(S.waypoint.y);
            ctx.save();
            ctx.translate(wxp, wyp);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#ffd166';
            ctx.fillRect(-4, -4, 8, 8);
            ctx.restore();
        }
        if (S.mission) {
            ctx.fillStyle = S.mission.stage === 'deliver' ? '#7dffb0' : '#ffd166';
            ctx.beginPath();
            ctx.arc(mapX(S.mission.x), mapY(S.mission.y), 3.4, 0, TAU);
            ctx.fill();
        }
        if (S.heist) {
            var htp2 = heistTargetPoint();
            if (htp2) {
                ctx.fillStyle = S.heist.stage === 'escape' ? '#7dffb0' : '#ff9d5c';
                ctx.save();
                ctx.translate(mapX(htp2.x), mapY(htp2.y));
                ctx.rotate(Math.PI / 4);
                ctx.fillRect(-4, -4, 8, 8);
                ctx.restore();
            }
        }
        for (var pbi = 0; pbi < S.cars.length; pbi++) {
            var pcar = S.cars[pbi];
            if (!pcar || pcar.dead || pcar.boat || pcar.kind !== 'police') continue;
            var psx = mapX(pcar.x), psy = mapY(pcar.y);
            if (psx < ox || psx > ox + ms || psy < oy || psy > oy + ms) continue;
            ctx.fillStyle = '#ff5a6e';
            ctx.beginPath();
            ctx.arc(psx, psy, 2.6, 0, TAU);
            ctx.fill();
            if (S.wanted >= 1) {
                ctx.strokeStyle = 'rgba(255,90,110,.55)';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(psx, psy, 5.5, 0, TAU);
                ctx.stroke();
            }
        }
        if (S.tornado) {
            var tmx = mapX(S.tornado.x), tmy = mapY(S.tornado.y);
            var _pulse = 1 + Math.sin(S.time * 4) * 0.35;
            ctx.fillStyle = '#9fdcff';
            ctx.beginPath(); ctx.arc(tmx, tmy, 6 * _pulse, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(159,220,255,.7)';
            ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.arc(tmx, tmy, 11, 0, TAU); ctx.stroke();
            ctx.fillStyle = '#eaf6ff';
            ctx.font = '700 9px ' + FONT;
            ctx.textAlign = 'center';
            ctx.fillText('TORNADO', tmx, tmy - 14);
            ctx.textAlign = 'left';
        }
        var p = S.player;
        var pwx = mapX(playerX()), pwy = mapY(playerY());
        ctx.save();
        ctx.translate(pwx, pwy);
        ctx.rotate((p.car ? p.car.angle : p.angle) + Math.PI / 2);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(6, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();

        // other players on the city map (real-time)
        if (cityMp.active) {
            S.remoteMapHits = [];
            Object.keys(cityMp.remotes).forEach(function (id) {
                var r = cityMp.remotes[id];
                if (!r) return;
                var rx = mapX(r.x), ry = mapY(r.y);
                if (rx < ox || rx > ox + ms || ry < oy || ry > oy + ms) return;
                // marker
                ctx.save();
                ctx.translate(rx, ry);
                ctx.rotate((r.angle || 0) + Math.PI / 2);
                ctx.fillStyle = '#5fe7ff';
                ctx.beginPath();
                ctx.moveTo(0, -7);
                ctx.lineTo(5, 5);
                ctx.lineTo(0, 2);
                ctx.lineTo(-5, 5);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,.6)';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.restore();
                // name label
                ctx.font = '700 9px ' + FONT;
                ctx.textAlign = 'center';
                ctx.fillStyle = 'rgba(5,8,12,.85)';
                var ntw = ctx.measureText(r.name || 'Driver').width;
                roundPath(ctx, rx - ntw / 2 - 6, ry - 22, ntw + 12, 14, 4);
                ctx.fill();
                ctx.fillStyle = '#9feaff';
                ctx.fillText(r.name || 'Driver', rx, ry - 12);
                ctx.textAlign = 'left';
                S.remoteMapHits.push({ id: id, sx: rx, sy: ry, wx: r.x, wy: r.y, name: r.name || 'Driver' });
            });
            // shared taxis from other players
            Object.keys(cityMp.remotes).forEach(function (id) {
                var r2 = cityMp.remotes[id];
                if (!r2 || r2.mode !== 'city' || !r2.taxi) return;
                var ct2 = r2.taxi;
                if ((ct2.people || 1) < 2) return;
                var tx2 = mapX(ct2.x), ty2 = mapY(ct2.y);
                if (tx2 < ox || tx2 > ox + ms || ty2 < oy || ty2 > oy + ms) return;
                var free3 = Math.max(0, ct2.seats - ct2.riders);
                ctx.save();
                ctx.translate(tx2, ty2);
                ctx.rotate((ct2.angle || 0) + Math.PI / 2);
                ctx.fillStyle = free3 > 0 ? '#ffd166' : '#9aa6b4';
                ctx.beginPath();
                ctx.moveTo(0, -7);
                ctx.lineTo(5, 5);
                ctx.lineTo(0, 2);
                ctx.lineTo(-5, 5);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,.6)';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.restore();
                ctx.font = '700 8px ' + FONT;
                ctx.textAlign = 'center';
                var tlabel = free3 > 0 ? ('TAXI ' + free3 + ' FREE') : 'TAXI FULL';
                var tlw = ctx.measureText(tlabel).width;
                ctx.fillStyle = 'rgba(5,8,12,.85)';
                roundPath(ctx, tx2 - tlw / 2 - 5, ty2 - 21, tlw + 10, 13, 4);
                ctx.fill();
                ctx.fillStyle = free3 > 0 ? '#ffe9a8' : '#c3ccd6';
                ctx.fillText(tlabel, tx2, ty2 - 11.5);
                ctx.textAlign = 'left';
            });
        } else {
            S.remoteMapHits = [];
        }

        // legend + footer
        ctx.font = '700 8px ' + FONT;
        ctx.fillStyle = 'rgba(160,200,225,.7)';
        var lgx = ox, lgy = oy + ms + 18;
        ctx.strokeStyle = 'rgba(255,209,102,.8)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(lgx, lgy);
        ctx.lineTo(lgx + 22, lgy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillText('RING HIGHWAY', lgx + 28, lgy + 3);
        ctx.fillStyle = 'rgba(160,200,225,.55)';
        ctx.textAlign = 'right';
        ctx.fillText('M / ESC CLOSE · N CLEAR ROUTE · CLICK ANYWHERE ON THE MAP', ox + ms, lgy + 3);
        ctx.textAlign = 'left';

        // compass
        ctx.save();
        ctx.translate(ox + ms - 18, oy + 18);
        ctx.fillStyle = 'rgba(5,8,12,.72)';
        ctx.strokeStyle = 'rgba(160,215,255,.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ff7d8c';
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(3.5, -1.5);
        ctx.lineTo(-3.5, -1.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#eaf4ff';
        ctx.font = '800 7px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('N', 0, 4);
        ctx.restore();

        // scale bar
        var barVals = [1000, 2000, 5000, 10000, 20000, 50000];
        var barW = 0, barTxt = '';
        for (var bi = 0; bi < barVals.length; bi++) {
            var bw = barVals[bi] * sc;
            if (bw >= 34 && bw <= 110) { barW = bw; barTxt = (barVals[bi] / 1000) + ' km'; break; }
        }
        if (!barW) { barW = 5000 * sc; barTxt = '5 km'; }
        var sbx = ox + 10, sby = oy + ms - 12;
        ctx.fillStyle = 'rgba(5,8,12,.7)';
        roundPath(ctx, sbx - 5, sby - 16, barW + 14, 22, 5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(200,230,255,.75)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sbx, sby - 4);
        ctx.lineTo(sbx, sby);
        ctx.lineTo(sbx + barW, sby);
        ctx.lineTo(sbx + barW, sby - 4);
        ctx.stroke();
        ctx.fillStyle = 'rgba(210,232,248,.85)';
        ctx.font = '700 7px ' + FONT;
        ctx.textAlign = 'left';
        ctx.fillText(barTxt, sbx, sby - 6);

        ctx.restore();
        S.mapGeom = { ox: ox, oy: oy, ms: ms, sc: sc, close: close };
    }

    function handleMapClick(px, py) {
        var g = S.mapGeom;
        if (!g) return;
        if (S.teleportMode) {
            if (len(px - g.close.x, py - g.close.y) < g.close.r + 8) { S.mapOpen = false; S.teleportMode = false; return; }
            if (px < g.ox || px > g.ox + g.ms || py < g.oy || py > g.oy + g.ms) { S.mapOpen = false; S.teleportMode = false; return; }
            var twx = (px - (g.ox + g.ms / 2)) / g.sc;
            var twy = (py - (g.oy + g.ms / 2)) / g.sc;
            var tpt = snapRoad(twx, twy);
            if (S.player) {
                if (S.player.car) { S.player.car.x = tpt.x; S.player.car.y = tpt.y; }
                S.player.x = tpt.x; S.player.y = tpt.y;
            }
            S.mapOpen = false; S.teleportMode = false;
            toast('Teleported', '#7dffb0');
            return;
        }
        if (len(px - g.close.x, py - g.close.y) < g.close.r + 8) { S.mapOpen = false; return; }
        if (px < g.ox || px > g.ox + g.ms || py < g.oy || py > g.oy + g.ms) { S.mapOpen = false; return; }
        if (Array.isArray(S.remoteMapHits)) {
            for (var ri = 0; ri < S.remoteMapHits.length; ri++) {
                var rh = S.remoteMapHits[ri];
                if (len(px - rh.sx, py - rh.sy) < 16) {
                    setWaypointAt(rh.wx, rh.wy, rh.name);
                    if (S.waypoint) S.waypoint.targetId = rh.id;
                    toast('Routing to ' + rh.name, '#9feaff');
                    return;
                }
            }
        }
        for (var i = 0; i < S.mapHits.length; i++) {
            var h = S.mapHits[i];
            var inBox = h.box && px >= h.box.x && px <= h.box.x + h.box.w && py >= h.box.y && py <= h.box.y + h.box.h;
            if (inBox || len(px - h.sx, py - h.sy) < 14) {
                setWaypointAt(h.wx, h.wy, h.name);
                return;
            }
        }
        var wx = (px - (g.ox + g.ms / 2)) / g.sc;
        var wy = (py - (g.oy + g.ms / 2)) / g.sc;
        setWaypointAt(wx, wy, 'Custom route');
    }

    function drawGoalPointer() {
        var m = S.mission;
        var target = S.waypoint || (m && m.stage !== 'idle' ? m : null);
        if (!target || !S.started) return;
        var z = S.cam.zoom;
        var _gs = worldToScreen(target.x, target.y);
        var gx = _gs.x;
        var gy = _gs.y;
        var pad = 52, top = 72;
        var msize = Math.min(160, Math.floor(Math.min(W, H) * 0.22));
        var bot = H - msize - 74 - (S.player.car ? 34 : 0);
        if (gx > pad && gx < W - pad && gy > top && gy < bot) return;
        var cx = W / 2, cy = H / 2;
        var ang = Math.atan2(gy - cy, gx - cx);
        var ex = clamp(gx, pad, W - pad);
        var ey = clamp(gy, top, bot);
        var color = S.waypoint ? '#ffd166' : (m.stage === 'deliver' ? '#7dffb0' : '#ffe2a0');
        drawGlow(ex, ey, 36, color, 0.4);
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(7,11,17,.8)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexRgba(color, 0.6);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-4, 7);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-4, -7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        var txt = Math.max(1, Math.round((S.nav.dist || 0) / 8)) + ' m';
        ctx.font = '800 9px ' + FONT;
        ctx.textAlign = 'center';
        var tw = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(7,11,17,.75)';
        roundPath(ctx, ex - tw / 2 - 6, ey + 19, tw + 12, 15, 8);
        ctx.fill();
        ctx.fillStyle = '#dff4ff';
        ctx.fillText(txt, ex, ey + 30);
        ctx.textAlign = 'left';
    }

    function minimapRect() {
        var coarse = false;
        try { coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
        var frac = coarse ? 0.28 : 0.22;
        var cap = coarse ? 220 : 160;
        var size = Math.min(cap, Math.floor(Math.min(W, H) * frac));
        return { size: size, x: W - size - 16, y: H - size - 16 - (S.player && S.player.car ? 34 : 0) };
    }

    function drawMinimap() {
        var mr = minimapRect();
        var size = mr.size, mx = mr.x, my = mr.y;
        var px = playerX(), py = playerY();
        var range = CELL * 4.1;
        var sc = size / (range * 2);
        ctx.textAlign = 'right';
        ctx.font = '800 9px ' + FONT;
        ctx.fillStyle = 'rgba(160,200,225,.62)';
        ctx.fillText(districtName(S.district), mx + size, my - 8);
        ctx.textAlign = 'left';

        ctx.save();
        roundPath(ctx, mx, my, size, size, 14);
        ctx.fillStyle = '#0a2233';
        ctx.fill();
        ctx.save();
        roundPath(ctx, mx, my, size, size, 12);
        ctx.clip();
        ctx.translate(mx + size / 2, my + size / 2);
        ctx.scale(sc, sc);
        ctx.translate(-px, -py);
        ctx.save();
        traceIslandPath(ctx);
        ctx.clip();
        ctx.fillStyle = '#0b1119';
        ctx.fillRect(px - range - CELL, py - range - CELL, (range + CELL) * 2, (range + CELL) * 2);

        ctx.strokeStyle = 'rgba(180,205,225,.22)';
        ctx.lineWidth = ROAD * 0.9;
        ctx.beginPath();
        var k0 = Math.floor((px - range) / CELL) - 1;
        var k1 = Math.ceil((px + range) / CELL) + 1;
        var j0 = Math.floor((py - range) / CELL) - 1;
        var j1 = Math.ceil((py + range) / CELL) + 1;
        for (var i = k0; i <= k1; i++) {
            var rx = (i + 0.5) * CELL;
            ctx.moveTo(rx, py - range);
            ctx.lineTo(rx, py + range);
        }
        for (var j = j0; j <= j1; j++) {
            var ry = (j + 0.5) * CELL;
            ctx.moveTo(px - range, ry);
            ctx.lineTo(px + range, ry);
        }
        ctx.stroke();

        // GPS route
        if (S.nav.points.length > 1) {
            var navColor = S.waypoint ? '#ffd166' : (S.mission && S.mission.stage === 'deliver' ? '#7dffb0' : '#5fe7ff');
            ctx.strokeStyle = hexRgba(navColor, 0.22);
            ctx.lineWidth = 5 / sc;
            routePath(S.nav.points);
            ctx.stroke();
            ctx.strokeStyle = hexRgba(navColor, 0.82);
            ctx.lineWidth = 1.8 / sc;
            ctx.setLineDash([5 / sc, 4 / sc]);
            routePath(S.nav.points);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // mission
        if (S.mission) {
            ctx.fillStyle = S.mission.stage === 'deliver' ? '#7dffb0' : '#ffd166';
            ctx.beginPath();
            ctx.arc(S.mission.x, S.mission.y, 4 / sc, 0, TAU);
            ctx.fill();
        }
        // bank heist
        if (S.heist) {
            var htp = heistTargetPoint();
            if (htp) {
                ctx.fillStyle = S.heist.stage === 'escape' ? '#7dffb0' : '#ff9d5c';
                ctx.save();
                ctx.translate(htp.x, htp.y);
                ctx.rotate(Math.PI / 4);
                ctx.fillRect(-3 / sc, -3 / sc, 6 / sc, 6 / sc);
                ctx.restore();
            }
        }
        // owned home
        if (S.home) {
            ctx.save();
            ctx.translate(S.home.x, S.home.y);
            ctx.fillStyle = '#7dffb0';
            ctx.beginPath();
            ctx.moveTo(0, -7 / sc * 2);
            ctx.lineTo(6 / sc * 2, 5 / sc * 2);
            ctx.lineTo(-6 / sc * 2, 5 / sc * 2);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        // custom waypoint
        if (S.waypoint) {
            ctx.save();
            ctx.translate(S.waypoint.x, S.waypoint.y);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#ffd166';
            ctx.fillRect(-3.4 / sc, -3.4 / sc, 6.8 / sc, 6.8 / sc);
            ctx.restore();
        }
        // pickups
        ctx.fillStyle = '#7dffb0';
        for (var p = 0; p < S.pickups.length; p++) {
            var pk = S.pickups[p];
            if (pk.kind !== 'cash') continue;
            ctx.beginPath();
            ctx.arc(pk.x, pk.y, 2.4 / sc, 0, TAU);
            ctx.fill();
        }
        // cars
        for (var c = 0; c < S.cars.length; c++) {
            var car = S.cars[c];
            if (car.dead || car.removed) continue;
            if (car.tank && car.police) {
                ctx.fillStyle = '#ffb347';
                ctx.beginPath();
                ctx.arc(car.x, car.y, 5 / sc, 0, TAU);
                ctx.fill();
            } else if (car.kind === 'police') {
                ctx.fillStyle = '#ff5a70';
                ctx.beginPath();
                ctx.arc(car.x, car.y, 3.4 / sc, 0, TAU);
                ctx.fill();
            } else if (car !== S.player.car) {
                ctx.fillStyle = 'rgba(190,205,220,.42)';
                var cs = 2.4 / sc;
                ctx.fillRect(car.x - cs / 2, car.y - cs / 2, cs, cs);
            }
        }
        // foot officers
        for (var fo = 0; fo < S.footCops.length; fo++) {
            ctx.fillStyle = 'rgba(120,170,255,.8)';
            var fs = 2.2 / sc;
            ctx.fillRect(S.footCops[fo].x - fs / 2, S.footCops[fo].y - fs / 2, fs, fs);
        }
        // train stations
        if (typeof TRAIN_STATIONS !== 'undefined') {
            for (var tsi2 = 0; tsi2 < TRAIN_STATIONS.length; tsi2++) {
                var tst = TRAIN_STATIONS[tsi2];
                var tdx = tst.x - px, tdy = tst.y - py;
                if (Math.abs(tdx) > range || Math.abs(tdy) > range) continue;
                ctx.fillStyle = '#ffd166';
                var tsz = 4.5 / sc;
                ctx.save();
                ctx.translate(tst.x, tst.y);
                ctx.rotate(Math.PI / 4);
                ctx.fillRect(-tsz / 2, -tsz / 2, tsz, tsz);
                ctx.restore();
            }
        }
        // warehouse job drop-off
        if (S.whJob && !S.whJob.done && S.whJob.bay) {
            var jbx = S.whJob.bay.x + S.whJob.bay.w / 2;
            var jby = S.whJob.bay.y + S.whJob.bay.h / 2;
            var jp = 0.5 + Math.sin(S.time * 5) * 0.5;
            ctx.fillStyle = 'rgba(125,255,176,' + (0.45 + jp * 0.45).toFixed(2) + ')';
            ctx.beginPath();
            ctx.arc(jbx, jby, 4.6 / sc, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(125,255,176,.45)';
            ctx.lineWidth = 1.4 / sc;
            ctx.beginPath();
            ctx.arc(jbx, jby, (7 + jp * 3) / sc, 0, TAU);
            ctx.stroke();
        }
        // police choppers
        for (var hh = 0; hh < S.helis.length; hh++) {
            ctx.fillStyle = '#ff9d5c';
            ctx.beginPath();
            ctx.arc(S.helis[hh].x, S.helis[hh].y, 4.6 / sc, 0, TAU);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,157,92,.45)';
            ctx.lineWidth = 1.4 / sc;
            ctx.beginPath();
            ctx.arc(S.helis[hh].x, S.helis[hh].y, 8 / sc, 0, TAU);
            ctx.stroke();
        }
        // other players
        if (cityMp.active) {
            Object.keys(cityMp.remotes).forEach(function (rid) {
                var rr = cityMp.remotes[rid];
                if (!rr) return;
                var dx = rr.x - px, dy = rr.y - py;
                if (Math.abs(dx) > range || Math.abs(dy) > range) return;
                ctx.fillStyle = '#9feaff';
                ctx.beginPath();
                ctx.arc(rr.x, rr.y, 3.2 / sc, 0, TAU);
                ctx.fill();
                ctx.strokeStyle = 'rgba(5,10,16,.7)';
                ctx.lineWidth = 1 / sc;
                ctx.stroke();
            });
        }
        // player
        var ang = S.player.car ? S.player.car.angle : S.player.aim;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.fillStyle = '#5fe7ff';
        ctx.beginPath();
        ctx.moveTo(6 / sc, 0);
        ctx.lineTo(-4 / sc, 3.6 / sc);
        ctx.lineTo(-4 / sc, -3.6 / sc);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.restore();
        ctx.restore();

        ctx.strokeStyle = 'rgba(160,200,235,.2)';
        ctx.lineWidth = 1;
        roundPath(ctx, mx + 0.5, my + 0.5, size - 1, size - 1, 14);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.1)';
        ctx.beginPath();
        ctx.moveTo(mx + size / 2, my + 8);
        ctx.lineTo(mx + size / 2, my + 18);
        ctx.stroke();
        ctx.fillStyle = 'rgba(190,220,240,.55)';
        ctx.font = '800 7px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('N', mx + size / 2, my + 7);
        ctx.textAlign = 'left';
        ctx.restore();
    }

    var cityMinimapLastDraw = 0;

    function drawMinimapCanvas() {
        if (!minimapCanvas || !minimapCtx) return;
        if (!S.started || S.mapOpen || S.scene === 'wh' || !S.player) {
            if (minimapCanvas.style.display !== 'none') minimapCanvas.style.display = 'none';
            return;
        }
        var _now = performance.now();
        if (cityMinimapLastDraw && _now - cityMinimapLastDraw < 100) return;
        cityMinimapLastDraw = _now;
        if (minimapCanvas.style.display !== 'block') minimapCanvas.style.display = 'block';
        var mr = minimapRect();
        var _mdpr = Math.min(2, window.devicePixelRatio || 1);
        var _padL = 140, _padT = 24, _padB = 2;
        var _cw = mr.size + _padL, _ch = mr.size + _padT + _padB;
        var _bw = Math.max(2, Math.round(_cw * _mdpr)), _bh = Math.max(2, Math.round(_ch * _mdpr));
        if (minimapCanvas.width !== _bw || minimapCanvas.height !== _bh) {
            minimapCanvas.width = _bw;
            minimapCanvas.height = _bh;
        }
        var _ox = mr.x - _padL, _oy = mr.y - _padT;
        minimapCanvas.style.left = _ox + 'px';
        minimapCanvas.style.top = _oy + 'px';
        minimapCanvas.style.width = _cw + 'px';
        minimapCanvas.style.height = _ch + 'px';
        minimapCtx.setTransform(1, 0, 0, 1, 0, 0);
        minimapCtx.clearRect(0, 0, _bw, _bh);
        minimapCtx.setTransform(_mdpr, 0, 0, _mdpr, -_ox * _mdpr, -_oy * _mdpr);
        var _realCtx = ctx;
        ctx = minimapCtx;
        drawMinimap();
        ctx = _realCtx;
    }

    /* ------------------------- lifecycle ------------------------- */

    function resize() {
        if (!stage || !canvas) return;
        var rect = stage.getBoundingClientRect();
        W = Math.max(340, Math.round(rect.width));
        H = Math.max(260, Math.round(rect.height));
        DPR = Math.min(2, window.devicePixelRatio || 1) * RES_SCALE; // low-res backing store: 30% of real device pixels
        canvas.width = Math.max(2, Math.round(W * DPR));
        canvas.height = Math.max(2, Math.round(H * DPR));
        if (hudCanvas) {
            var _hdpr = Math.min(2, window.devicePixelRatio || 1);
            hudCanvas.width = Math.max(2, Math.round(W * _hdpr));
            hudCanvas.height = Math.max(2, Math.round(H * _hdpr));
        }
    }

    var lastRender = 0;
    var cityHudLastDraw = 0, cityHudDrawn = false;
    var cityFpsFrames = 0;
    var cityFpsStart = 0;
    var cityLastFps = 0;
    var cityFpsEl = null;
    var cityShowFps = true;
    try { cityShowFps = localStorage.getItem('lessfun_show_fps') !== '0'; } catch (e) {}
    function citySetShowFps(on) {
        cityShowFps = !!on;
        try { localStorage.setItem('lessfun_show_fps', cityShowFps ? '1' : '0'); } catch (e) {}
        if (cityFpsEl) cityFpsEl.style.display = cityShowFps ? '' : 'none';
    }
    window.citySetShowFps = citySetShowFps;
    function frame(ts) {
        if (!running) return;
        raf = requestAnimationFrame(frame);
        if (!lastFrame) { lastFrame = ts; lastRender = ts; }
        lastFrame = ts;
        var dt = lastRender ? Math.min(0.05, (ts - lastRender) / 1000) : 0;
        lastRender = ts;
        if (!cityFpsStart) cityFpsStart = ts;
        cityFpsFrames++;
        if (ts - cityFpsStart >= 1000) {
            cityLastFps = cityFpsFrames / ((ts - cityFpsStart) / 1000);
            cityFpsFrames = 0;
            cityFpsStart = ts;
            if (cityFpsEl) cityFpsEl.textContent = Math.round(cityLastFps) + ' FPS';
        }
        if (S.started && !S.over) {
            update(dt);
            updateTrain(dt);
            if (S.trainRide && S.train && S.player && !S.player.car) {
                var _tp = trainPoint(S.train.t);
                S.player.x = _tp.x; S.player.y = _tp.y;
            }
        } else {
            S.time += dt;
            updateCamera(dt);
        }
        if (chPhoneOpen) {
            chPhoneT += dt;
            if (chPhoneT >= 0.05) { chPhoneT = 0; drawPhoneMap(); }
        }
        updateAudio(dt);
        render();
        drawMinimapCanvas();
    }

    function render() {
        if (!ctx) return;
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (!S.started && cityHudDrawn && hudCtx && hudCanvas) {
            hudCtx.setTransform(1, 0, 0, 1, 0, 0);
            hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
            cityHudDrawn = false;
        }
        if (S.mapOpen) {
            if (cityHudDrawn && hudCtx && hudCanvas) {
                hudCtx.setTransform(1, 0, 0, 1, 0, 0);
                hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
                cityHudDrawn = false;
            }
            drawBigMap(); return;
        }
        var z = S.cam.zoom;
        var shx = 0, shy = 0;
        var qe = quakeEnv();
        if (qe > 0) { var sm = Math.min(qe * 12, 90); shx = (Math.random() * 2 - 1) * sm; shy = (Math.random() * 2 - 1) * sm; }
        if (S.tornado) {
            var _tnd = len(S.tornado.x - playerX(), S.tornado.y - playerY());
            if (_tnd < 3250) {
                var _tnsm = (1 - _tnd / 3250) * 16;
                shx += (Math.random() * 2 - 1) * _tnsm;
                shy += (Math.random() * 2 - 1) * _tnsm;
            }
        }
        if (S.crashShake > 0) {
            var csm = S.crashShake * 60;
            shx += (Math.random() * 2 - 1) * csm;
            shy += (Math.random() * 2 - 1) * csm;
        }
        if (S.recoilX || S.recoilY) {
            shx += S.recoilX || 0;
            shy += S.recoilY || 0;
        }
        var _rot = S.cam.rot || 0;
        var _cos = Math.cos(_rot), _sin = Math.sin(_rot);
        ctx.setTransform(DPR * z * _cos, DPR * z * _sin, -DPR * z * _sin, DPR * z * _cos, DPR * (W / 2) + DPR * shx - DPR * z * (S.cam.x * _cos - S.cam.y * _sin), DPR * (H / 2) + DPR * shy - DPR * z * (S.cam.x * _sin + S.cam.y * _cos));
        if (S.scene === 'wh') drawWarehouseScene();
        else drawWorld();
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        drawRemoteTags();
        // cold shimmer (wavy air) when temp <= 15
        if (S.started && S.temp != null && S.temp <= 15) {
            var _ca = clamp((15 - S.temp) / 15, 0, 1);
            if (_ca > 0.03) {
            var _csw = ctx.canvas.width, _csh = ctx.canvas.height, _cs = DPR || 1;
            if (!S.heatBuf) S.heatBuf = document.createElement('canvas');
            var _cb = S.heatBuf;
            if (_cb.width !== _csw || _cb.height !== _csh) { _cb.width = _csw; _cb.height = _csh; }
            var _cctx = _cb.getContext('2d');
            _cctx.clearRect(0, 0, _csw, _csh);
            _cctx.drawImage(ctx.canvas, 0, 0);
            var _ctile = Math.max(8, Math.round(72 * _cs));
            var _cpad = Math.max(1, Math.round(2 * _cs));
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, _csw, _csh);
            ctx.drawImage(_cb, 0, 0);
            ctx.beginPath();
            ctx.rect(0, 0, _csw, _csh);
            ctx.clip();
            for (var _cty = 0; _cty < _csh + _ctile; _cty += _ctile) {
                for (var _ctx = 0; _ctx < _csw + _ctile; _ctx += _ctile) {
                    var _lctx = (_ctx + _ctile / 2) / _cs, _lcty = (_cty + _ctile / 2) / _cs;
                    var _cox = Math.sin(_lcty * 0.05 + S.time * 3.0 + Math.sin(_lctx * 0.02) * 2) * (_ca * 2.5) * _cs;
                    var _coy = Math.cos(_lctx * 0.04 + S.time * 2.2 + _lcty * 0.01) * (_ca * 2) * _cs;
                    var _sx = _ctx - _cpad, _sy = _cty - _cpad, _ex = _ctx + _ctile + _cpad, _ey = _cty + _ctile + _cpad;
                    var _clx = Math.max(0, _sx), _cly = Math.max(0, _sy), _crx = Math.min(_csw, _ex), _cry = Math.min(_csh, _ey);
                    if (_crx <= _clx || _cry <= _cly) continue;
                    ctx.drawImage(_cb, _clx, _cly, _crx - _clx, _cry - _cly, _clx + _cox, _cly + _coy, _crx - _clx, _cry - _cly);
                }
            }
            ctx.restore();
            }
        }
        // heat shimmer (wavy air) when it is hot
        var _hotOn = S.started && S.temp != null && S.temp >= 33;
        var _ha = _hotOn ? clamp((S.temp - 33) / 14, 0, 1) : 0;
        if (_hotOn && _ha > 0.02) {
            var _hsw = ctx.canvas.width, _hsh = ctx.canvas.height, _hs = DPR || 1;
            if (!S.heatBuf) S.heatBuf = document.createElement('canvas');
            var _hb = S.heatBuf;
            if (_hb.width !== _hsw || _hb.height !== _hsh) { _hb.width = _hsw; _hb.height = _hsh; }
            var _hctx = _hb.getContext('2d');
            _hctx.clearRect(0, 0, _hsw, _hsh);
            _hctx.drawImage(ctx.canvas, 0, 0);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, _hsw, _hsh);
            ctx.drawImage(_hb, 0, 0);
            ctx.beginPath();
            ctx.rect(0, 0, _hsw, _hsh);
            ctx.clip();
            // two layers of rising hot-air columns
            var _t = S.time;
            var _tile = Math.max(8, Math.round(72 * _hs));
            var _hpad = Math.max(1, Math.round(2 * _hs));
            for (var _ly = 0; _ly < 2; _ly++) {
                var _ls = _ly === 0 ? 1 : -0.8;
                var _loff = _ly * 19;
                var _lamp = _ly === 0 ? 1 : 0.62;
                for (var _ty = 0; _ty < _hsh + _tile; _ty += _tile) {
                    for (var _tx = 0; _tx < _hsw + _tile; _tx += _tile) {
                        var _tcy = (_ty + _tile / 2) / _hs;
                        var _tcx = (_tx + _tile / 2) / _hs;
                        var _w1 = Math.sin(_tcy * 0.05 - _t * 4.6 * _ls + _loff + Math.sin(_tcx * 0.014 + _t * 0.7) * 2.4);
                        var _w2 = Math.sin(_tcx * 0.024 + _t * 2.2 * _ls + _loff * 0.5 + _tcy * 0.019);
                        var _gust = 0.55 + 0.45 * Math.sin(_tcy * 0.008 - _t * 0.9 + _tcx * 0.005 + _loff);
                        var _ox = (_w1 * 0.75 + _w2 * 0.35) * (_ha * 8.5) * _lamp * _gust * _hs;
                        var _oy = Math.cos(_tcx * 0.03 - _t * 3.4 * _ls + _tcy * 0.02 + _loff) * (_ha * 4.6) * _lamp * _gust * _hs;
                        var _sx2 = _tx - _hpad, _sy2 = _ty - _hpad, _ex2 = _tx + _tile + _hpad, _ey2 = _ty + _tile + _hpad;
                        var _clx2 = Math.max(0, _sx2), _cly2 = Math.max(0, _sy2), _crx2 = Math.min(_hsw, _ex2), _cry2 = Math.min(_hsh, _ey2);
                        if (_crx2 <= _clx2 || _cry2 <= _cly2) continue;
                        ctx.drawImage(_hb, _clx2, _cly2, _crx2 - _clx2, _cry2 - _cly2, _clx2 + _ox, _cly2 + _oy, _crx2 - _clx2, _cry2 - _cly2);
                    }
                }
            }
            ctx.fillStyle = 'rgba(255,176,88,' + (0.03 + _ha * 0.055 + Math.sin(_t * 3.3) * 0.012).toFixed(3) + ')';
            ctx.fillRect(0, 0, _hsw, _hsh);
            ctx.restore();
        }
        if (S.started) {
            var _hudNow = performance.now();
            if (!cityHudLastDraw || _hudNow - cityHudLastDraw >= 32) {
                cityHudLastDraw = _hudNow;
                if (hudCtx && hudCanvas) {
                    var _mainCtx = ctx;
                    var _hdpr2 = Math.min(2, window.devicePixelRatio || 1);
                    hudCtx.setTransform(1, 0, 0, 1, 0, 0);
                    hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
                    ctx = hudCtx;
                    ctx.setTransform(_hdpr2, 0, 0, _hdpr2, 0, 0);
                    drawHUD();
                    ctx = _mainCtx;
                    cityHudDrawn = true;
                } else {
                    drawHUD();
                }
            }
        }
        // red vignette for high temp
        if (S.started && S.temp != null && S.temp >= 40) {
            var _ha2 = clamp(((S.temp || 35) - 35) / 15, 0, 1);
            var _vg2 = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.6);
            _vg2.addColorStop(0, 'rgba(255,60,40,0)');
            _vg2.addColorStop(1, 'rgba(255,60,40,' + (0.12 + _ha2 * 0.3).toFixed(3) + ')');
            ctx.fillStyle = _vg2;
            ctx.fillRect(0, 0, W, H);
        }
        // cold effect: blue vignette + frost/mist
        if (S.started && S.temp != null && S.temp <= 15) {
            var _ca2 = clamp((20 - (S.temp || 20)) / 20, 0, 1);
            var _vgc = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.15, W / 2, H / 2, Math.hypot(W, H) * 0.55);
            _vgc.addColorStop(0, 'rgba(80,140,255,0)');
            _vgc.addColorStop(1, 'rgba(80,140,255,' + (0.25 + _ca2 * 0.45).toFixed(3) + ')');
            ctx.fillStyle = _vgc;
            ctx.fillRect(0, 0, W, H);
            // mist overlay
            ctx.fillStyle = 'rgba(200,225,255,' + (0.08 + _ca2 * 0.18).toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
            // frost particles
            var _frostN = Math.floor(40 + _ca2 * 60);
            ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + _ca2 * 0.5).toFixed(3) + ')';
            for (var _fi = 0; _fi < _frostN; _fi++) {
                var _fx = ((_fi * 97 + Math.floor(S.time * 60)) % W);
                var _fy = ((_fi * 53 + Math.floor(S.time * 40)) % H);
                ctx.fillRect(_fx, _fy, 2.5, 2.5);
            }
        }
        // damage flash and directional hit marker
        if (S.started && S.hurtFlash > 0) {
            var _hf = clamp(S.hurtFlash, 0, 1);
            var _hgr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * (0.18 + (1 - _hf) * 0.12), W / 2, H / 2, Math.hypot(W, H) * 0.62);
            _hgr.addColorStop(0, 'rgba(255,40,70,0)');
            _hgr.addColorStop(0.62, 'rgba(255,36,64,' + (_hf * 0.3).toFixed(3) + ')');
            _hgr.addColorStop(1, 'rgba(220,10,40,' + (_hf * 0.82).toFixed(3) + ')');
            ctx.fillStyle = _hgr;
            ctx.fillRect(0, 0, W, H);
            if (S.hurtDirT > 0) {
                var _ha3 = clamp(S.hurtDirT / 0.85, 0, 1);
                var _dirTo = S.hurtDir + Math.PI;
                var _dax = W / 2 + Math.cos(_dirTo) * Math.min(W, H) * 0.33;
                var _day = H / 2 + Math.sin(_dirTo) * Math.min(W, H) * 0.33;
                ctx.save();
                ctx.translate(_dax, _day);
                ctx.rotate(_dirTo);
                ctx.globalAlpha = _ha3 * 0.85;
                ctx.strokeStyle = '#ffd6dc';
                ctx.lineWidth = 4;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.arc(0, 0, 18, Math.PI * 0.72, Math.PI * 1.28);
                ctx.stroke();
                ctx.fillStyle = '#ff4d6d';
                ctx.beginPath();
                ctx.moveTo(10, 0); ctx.lineTo(23, -7); ctx.lineTo(23, 7); ctx.closePath(); ctx.fill();
                ctx.restore();
            }
        }
        // low-health dim and vignette — you are about to faint
        if (S.started && S.player && !S.over && S.player.hp < 30) {
            var _frac = clamp(1 - S.player.hp / 30, 0, 1);
            var _pulse = 0.85 + 0.15 * Math.sin(S.time * 3.5);
            ctx.fillStyle = 'rgba(4,6,10,' + (0.22 + _frac * 0.28).toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
            var _cx = W / 2, _cy = H / 2;
            var _rIn = Math.max(1, Math.min(W, H) * (0.32 - _frac * 0.1) * _pulse);
            var _rOut = Math.hypot(W, H) * 0.62;
            var _vg = ctx.createRadialGradient(_cx, _cy, _rIn, _cx, _cy, _rOut);
            _vg.addColorStop(0, 'rgba(0,0,0,0)');
            _vg.addColorStop(0.6, 'rgba(0,0,0,' + (0.35 + _frac * 0.3).toFixed(3) + ')');
            _vg.addColorStop(1, 'rgba(0,0,0,' + (0.85 + _frac * 0.1).toFixed(3) + ')');
            ctx.fillStyle = _vg;
            ctx.fillRect(0, 0, W, H);
        }
        // scene-transition fade overlay (black out / fade in from black)
        if (S.fade) {
            var fa = clamp(S.fade.dir === 1 ? S.fade.t / S.fade.dur : 1 - S.fade.t / S.fade.dur, 0, 1);
            ctx.fillStyle = 'rgba(2,3,6,' + fa.toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
        }
    }

    function updateBestDom() {
        var el = document.getElementById('chBest');
        if (el) el.textContent = '\u00a5' + Math.floor(S.best || 0).toLocaleString();
    }

    function deathSentence() {
        var how = S.killReason || 'You got taken down by the city.';
        if (Math.floor(S.wanted) >= 1) {
            if (S.wantedReason) return how + ' You were wanted for ' + S.wantedReason + '.';
            return how + ' The whole city was on you.';
        }
        return how;
    }

    function gameOver() {
        if (S.over) return;
        S.over = true;
        S.started = false;
        S.heist = null;
        S.tsunami = null;
        S.tsunamiPending = null;
        S.tsunamiAutoT = 120;
        tsunamiWarnHide();
        cityTogglePhone(false);
        var cash = S.player.infYen ? 999999999 : Math.max(0, Math.floor(S.player.cash));
        if (S.player) { S.player.hp = S.player.maxHp || 100; S._hpLast = S.player.hp; }
        try { writeSave(); } catch (e) {}
        if (cash > S.best) {
            S.best = cash;
            try { localStorage.setItem('lessfun_city_best', String(cash)); } catch (e) {}
        }
        if (typeof awardRunCoins === 'function') awardRunCoins(Math.max(5, Math.round(cash / 45)), Math.max(0, Math.round((S.time || 0) * 1000)));

        if (typeof saveScore === 'function') saveScore('New Vespera', cash);
        var cashEl = document.getElementById('chOverCash');
        var bestEl = document.getElementById('chOverBest');
        var jobsEl = document.getElementById('chOverJobs');
        if (cashEl) cashEl.textContent = S.player.infYen ? '\u00a5\u221e' : '\u00a5' + cash.toLocaleString();
        if (bestEl) bestEl.textContent = S.best === Infinity ? '\u00a5\u221e' : '\u00a5' + Math.floor(S.best).toLocaleString();
        if (jobsEl) jobsEl.textContent = String(S.missionsDone);
        var reasonEl = document.getElementById('chOverReason');
        if (reasonEl) reasonEl.textContent = deathSentence();
        var over = document.getElementById('chOver');
        if (over) over.classList.add('is-on');
        updateBestDom();
    }

    // JR-style station announcement: "This train has arrived at New Vespera…",
    // played alongside the Tokyo Station ambience track (each starts when loaded)
    function playArrivalJingle(tries) {
        if (sound.buffers.arrival && !playArrivalJingle.doneA) { playArrivalJingle.doneA = true; playSfx('arrival', 0.9, 1, 0, 0); }
        if (sound.buffers.tokyo && !playArrivalJingle.doneT) { playArrivalJingle.doneT = true; playSfx('tokyo', 0.55, 1, 0, 0); }
        if ((playArrivalJingle.doneA && playArrivalJingle.doneT) || (tries || 0) >= 25) return;
        setTimeout(function () { playArrivalJingle((tries || 0) + 1); }, 300);
    }

    function cityStart() {
        var menu = document.getElementById('chMenu');
        if (menu) menu.classList.remove('is-on');
        initAudio();
        playArrivalJingle(0);

        S.started = true;
        S.over = false;
        S.joinNoTurnUntil = Date.now() + 5000;
        S.hintT = 14;

        lastFrame = 0;
    }

    function cityRestart() {
        var over = document.getElementById('chOver');
        if (over) over.classList.remove('is-on');
        initAudio();
        resetGame();
        updateBestDom();
        var menu = document.getElementById('chMenu');
        if (menu) menu.classList.remove('is-on');
        S.started = true;
        lastFrame = 0;
        toast('New city · new run', '#9feaff');
    }

    function open() {
        if (typeof currentGameId !== 'undefined') currentGameId = 18;
        if (typeof trackRecentGame === 'function') trackRecentGame(18);
        if (window.Games3D && window.Games3D.stop) window.Games3D.stop();
        if (typeof arcadeMp !== 'undefined' && arcadeMp.connected && typeof arcadeMpLeave === 'function') arcadeMpLeave(true);
        document.getElementById('modalGameTitle').textContent = 'New Vespera';
        var body = document.getElementById('modalGameBody');
        body.innerHTML =
            '<div class="ch-wrap">' +
                '<div class="ch-stage" id="chStage">' +
                    '<canvas id="chCanvas" class="ch-canvas"></canvas>' +
                    '<canvas id="chMinimapCanvas" style="position:absolute;pointer-events:none;z-index:2;display:none;"></canvas>' +
                    '<canvas id="chHudCanvas" class="ch-hud-canvas"></canvas>' +
                    '<div id="chFps" style="position:absolute;top:8px;right:10px;z-index:30;font:700 12px/1.2 system-ui,sans-serif;color:#9feaff;background:rgba(0,0,0,.45);padding:3px 8px;border-radius:6px;pointer-events:none;">-- FPS</div>' +
                    '<div class="ch-menu is-on" id="chMenu">' +
                        '<video class="bg-video ch-menu-video" src="video/japan-is-beautiful.mp4" autoplay muted loop playsinline preload="auto"></video>' +
                        '<div class="ch-menu-shade"></div>' +
                        '<div class="ch-menu-card ch-menu-split">' +
                            '<div class="ch-menu-left">' +
                                '<div class="ch-controls">' +
                                    '<div><b>WASD</b><span>drive / walk</span></div>' +
                                    '<div><b>SPACE</b><span>handbrake</span></div>' +
                                    '<div class="ch-skin"><b>SKIN</b><span class="ch-skin-swatches">' + SKINS.map(function (c, si) { return '<button type="button" class="ch-skin-swatch' + (si === loadSkin() ? ' is-on' : '') + '" data-skin="' + si + '" style="background:' + c + '" aria-label="Skin colour ' + (si + 1) + '" onclick="citySetSkin(' + si + ')"></button>'; }).join('') + '</span></div>' +
                                    '<div><b>F</b><span>shoot / drive-by</span></div>' +
                                    '<div><b>P</b><span>phone (or PHONE button)</span></div>' +
                                    '<div><b>SHIFT</b><span>sprint</span></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-menu-right">' +
                                '<h2>New Vespera</h2>' +
                                '<button type="button" class="ch-play" onclick="cityStart()">Start game</button>' +
                                '<button type="button" class="ch-back ch-mp" onclick="cityStartMultiplayer()">NVO · New Vespera Online</button>' +
                                '<button type="button" class="ch-back" onclick="closeGame()">Back to Games</button>' +
                                '<div class="ch-best">Best haul <b id="chBest">\u00a50</b></div>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-over" id="chOver">' +
                        '<div class="ch-over-card">' +
                            '<div class="ch-wasted">wasted</div>' +
                            '<p class="ch-over-reason" id="chOverReason">You ran out of health.</p>' +
                            '<div class="ch-over-stats">' +
                                '<div><small>CASH</small><b id="chOverCash">\u00a50</b></div>' +
                                '<div><small>BEST</small><b id="chOverBest">\u00a50</b></div>' +
                                '<div><small>JOBS</small><b id="chOverJobs">0</b></div>' +
                            '</div>' +
                            '<button type="button" class="ch-play" onclick="cityRestart()">Run it again</button>' +
                            '<button type="button" class="ch-back" onclick="closeGame()">Back to Games</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-jail" id="chJail">' +
                        '<div class="ch-jail-card">' +
                            '<div class="ch-wasted ch-busted">busted</div>' +
                            '<p class="ch-over-reason">The cops ran you down and booked you. Your guns and ride are gone — your yen stays with you.</p>' +
                            '<div class="ch-jail-count"><b id="chJailTime">30</b><small>SECONDS IN THE CELL</small></div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-phone-store" id="chPhoneStore">' +
                        '<div class="ch-phone-store-card">' +
                            '<div class="ch-phone-store-title">Phone Store</div>' +
                            '<button type="button" class="ch-phone-store-item" onclick="cityBuyPhone(\'iphone13\')">iPhone 13 — \u00a536,999 (0.3x battery)</button>' +
                            '<button type="button" class="ch-phone-store-item" onclick="cityBuyPhone(\'iphone18pro\')">iPhone 18 Pro — \u00a5219,999 (1x battery)</button>' +
                            '<button type="button" class="ch-phone-store-close" onpointerdown="event.preventDefault();cityClosePhoneStore()">Close</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-phone-case" id="chPhoneCase">' +
                        '<div class="ch-phone-case-card">' +
                            '<div class="ch-phone-case-title">Phone Case Color</div>' +
                            '<input type="color" id="chPhoneCaseColor" value="#b388ff">' +
                            '<div class="ch-phone-case-actions">' +
                                '<button type="button" onpointerdown="event.preventDefault();cityConfirmPhoneCase()">Confirm</button>' +
                                '<button type="button" onpointerdown="event.preventDefault();cityCancelPhoneCase()">Cancel</button>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-vespera-stats" id="chVesperaStats">' +
                        '<div class="ch-vespera-stats-card">' +
                            '<div class="ch-vespera-stats-title">New Vespera Stats</div>' +
                            '<div class="ch-vespera-stats-body" id="chVesperaStatsBody"></div>' +
                            '<button type="button" class="ch-phone-store-close" onpointerdown="event.preventDefault();cityCloseVesperaStats()">Close</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-touch" id="chTouch">' +
                        '<div class="ch-joy" id="chJoy">' +
                            '<canvas class="ch-joy-canvas" id="chJoyCanvas" width="108" height="108"></canvas>' +
                            '<div class="ch-joy-knob" id="chJoyKnob"></div>' +
                        '</div>' +
                        '<div class="ch-touch-actions">' +
                            '<button type="button" class="is-fire" onpointerdown="event.preventDefault();cityTouch(\'fire\',true)" onpointerup="cityTouch(\'fire\',false)" onpointercancel="cityTouch(\'fire\',false)" onpointerleave="cityTouch(\'fire\',false)">FIRE</button>' +
                            '<button type="button" onpointerdown="event.preventDefault();cityTouch(\'enter\',true)">E</button>' +
                            '<button type="button" class="ch-phone-btn" id="chPhoneBtn" aria-label="Phone" onpointerdown="event.preventDefault();cityTogglePhone()">PHONE</button>' +
                            '<button type="button" onpointerdown="event.preventDefault();cityTouch(\'brake\',true)" onpointerup="cityTouch(\'brake\',false)" onpointercancel="cityTouch(\'brake\',false)" onpointerleave="cityTouch(\'brake\',false)">DRIFT</button>' +
                            (isIloveTornadosCity() ? '<button type="button" class="is-tornado" onpointerdown="event.preventDefault();citySpawnTornado()">TORNADO</button>' : '') +
                        '</div>' +
                    '</div>' +
                    '<div class="ch-phone" id="chPhone" aria-hidden="true">' +
                                                    '<button type="button" class="ch-phone-power" id="chPhonePower" aria-label="Power" onpointerdown="event.preventDefault();cityPhonePowerToggle()"></button>' +
                                                    '<div class="ch-phone-screen">' +
                            '<canvas class="ch-phone-map" id="chPhoneMap"></canvas>' +
                            '<div class="ch-phone-island" id="chPhoneIsland" onpointerdown="cityPhoneIslandPress()"><div class="ch-island-content" id="chPhoneIslandContent"></div></div>' +
                            '<div class="ch-phone-blackout" id="chPhoneBlackout"></div>' +
                            '<div class="ch-phone-lock" id="chPhoneLock">' +
                                '<div class="ch-lock-clock" id="chLockClock">--:--</div>' +
                                '<div class="ch-lock-date" id="chLockDate"></div>' +
                                '<div class="ch-lock-hint">Press power to unlock</div>' +
                            '</div>' +
                            '<div class="ch-phone-top"><span class="ch-phone-clock" id="chPhoneClock">--:--</span><span class="ch-phone-status-right"><span class="ch-phone-signal" aria-hidden="true"><span></span><span></span><span></span><span></span></span><span class="ch-phone-wifi" aria-hidden="true"><svg viewBox="0 0 16 16" width="9" height="9" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 5.5C4.5 2 11.5 2 15 5.5"/><path d="M3.5 8C6 5.5 10 5.5 12.5 8"/><path d="M6 10.5C7.1 9.4 8.9 9.4 10 10.5"/><circle cx="8" cy="13" r="0.9" fill="#fff" stroke="none"/></svg></span><span id="chPhoneBattery">' + cityBattery + '%</span></span></div>' +
                            '<div class="ch-phone-home is-on" id="chPhoneHome">' +
                                '<div class="ch-home-clock" id="chHomeClock">--:--</div>' +
                                '<div class="ch-home-date" id="chHomeDate"></div>' +
                                '<div class="ch-home-apps">' +
                                    '<button type="button" class="ch-home-app" data-app="taxi" onpointerdown="event.preventDefault();cityPhoneSetApp(\'taxi\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/taxi-app.png" alt="Taxi"></span>' +
                                        '<span class="ch-home-app-name">GO</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="jobs" onpointerdown="event.preventDefault();cityPhoneSetApp(\'jobs\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/yolo-app.png" alt="Yolo"></span>' +
                                        '<span class="ch-home-app-name">Yolo</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="garage" onpointerdown="event.preventDefault();cityPhoneSetApp(\'garage\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/garage-app.png" alt="Garage"></span>' +
                                        '<span class="ch-home-app-name">Garage</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="settings" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/settings-app.png" alt="Settings"></span>' +
                                        '<span class="ch-home-app-name">Settings</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="venmo" onpointerdown="event.preventDefault();cityPhoneSetApp(\'venmo\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/venmo-app.png" alt="Venmo"></span>' +
                                        '<span class="ch-home-app-name">Venmo</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="weather" onpointerdown="event.preventDefault();cityPhoneSetApp(\'weather\')">' +
                                        '<span class="ch-home-app-icon ch-weather-app-icon"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="24" cy="12" r="6" fill="#ffd447"/><path d="M7 28h21a6 6 0 0 0 1-11.8 8.8 8.8 0 0 0-16.8-2.3A6.5 6.5 0 0 0 7 28Z" fill="#fff"/></svg></span>' +
                                        '<span class="ch-home-app-name">Weather</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="sugoimed" onpointerdown="event.preventDefault();cityPhoneSetApp(\'sugoimed\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/sugoimed-app.png" alt="SugoiMed"></span>' +
                                        '<span class="ch-home-app-name">SugoiMed</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="stocks" onpointerdown="event.preventDefault();cityPhoneSetApp(\'stocks\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/tradingview-app.png" alt="TradingView"></span>' +
                                        '<span class="ch-home-app-name">TradingView</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="lessfun" onpointerdown="event.preventDefault();cityPhoneSetApp(\'lessfun\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/favicon-32.png" alt="LessFun"></span>' +
                                        '<span class="ch-home-app-name">LessFun</span>' +
                                    '</button>' +
                                    '<button type="button" class="ch-home-app" data-app="phone" onpointerdown="event.preventDefault();cityPhoneSetApp(\'phone\')">' +
                                        '<span class="ch-home-app-icon"><img src="icons/whatsapp-app.png" alt="WhatsApp"></span>' +
                                        '<span class="ch-home-app-name">WhatsApp</span>' +
                                    '</button>' +
                                '</div>' +
                                '<div class="ch-home-hint">Q Search</div>' +
                            '</div>' +
                            '<div class="ch-weather" id="chPhoneWeather">' +
                                '<button type="button" class="ch-weather-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button>' +
                                '<div class="ch-weather-scroll">' +
                                    '<div class="ch-weather-top">' +
                                        '<div class="ch-weather-kicker">MY LOCATION</div>' +
                                        '<div class="ch-weather-city">New Vespera</div>' +
                                        '<div class="ch-weather-temp" id="chWeatherTemp">--\u00b0</div>' +
                                        '<div class="ch-weather-cond" id="chWeatherCond">Partly Cloudy</div>' +
                                        '<div class="ch-weather-hl" id="chWeatherHL">Next 6m H:--\u00b0 L:--\u00b0</div>' +
                                    '</div>' +
                                    '<div class="ch-weather-card ch-weather-conds">' +
                                        '<div class="ch-weather-card-head">' +
                                            '<div><div class="ch-weather-card-title">Conditions</div><span class="ch-weather-card-sub">Temperature (\u00b0C) \u00b7 now to +5 min</span></div>' +
                                            '<div class="ch-weather-tab-icons"><span class="is-on" id="chWeatherCondIcon"></span></div>' +
                                        '</div>' +
                                        '<div class="ch-weather-hours" id="chWeatherHours"></div>' +
                                    '</div>' +
                                    '<div class="ch-weather-card ch-weather-days" id="chWeatherDays"></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-taxi" id="chPhoneTaxi">' +
                                '<div class="ch-taxi-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-taxi-badge">GO</span><span class="ch-taxi-count" id="chTaxiCount">-- DRIVERS</span></div>' +
                                '<div class="ch-taxi-title" id="chTaxiTitle">No taxi booked</div>' +
                                '<div class="ch-taxi-sub" id="chTaxiSub">Tap SEARCH to book a ride</div>' +
                                '<div class="ch-taxi-actions">' +
                                    '<button type="button" class="ch-taxi-btn" id="chTaxiSearchBtn" onpointerdown="event.preventDefault();cityPhoneSearch(true)">SEARCH</button>' +
                                    '<button type="button" class="ch-taxi-btn ch-taxi-cancel" id="chTaxiCancelBtn" style="display:none;" onpointerdown="event.preventDefault();cityTaxiCancel()">CANCEL</button>' +
                                    '<button type="button" class="ch-taxi-btn ch-taxi-start" id="chTaxiStartBtn" style="display:none;" onpointerdown="event.preventDefault();cityTaxiGoNow()">START RIDE</button>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneJobs">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">Yolo</span><span class="ch-jobs-count" id="chJobsCount">0 ACTIVE</span></div>' +
                                '<div class="ch-jobs-list" id="chJobsList"></div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneSettings">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">Settings</span><span class="ch-jobs-count" id="chSettingsCount">WALLPAPER</span></div>' +
                                '<div class="ch-settings-search-wrap"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.5 10.5 3.5 3.5"/></svg><input id="chSettingsSearch" class="ch-settings-search" type="search" placeholder="Search" autocomplete="off" oninput="citySettingsSearchFilter(this.value)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="5.5" y="2.5" width="5" height="8" rx="2.5"/><path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14M6 14h4"/></svg></div>' +
                                '<div class="ch-jobs-list" id="chSettingsList"></div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneBatteryView">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">\u2039</button><span class="ch-jobs-title">Battery</span><span class="ch-jobs-count" id="chBatteryCount">USAGE</span></div>' +
                                '<div class="ch-jobs-list" style="padding:8px;"><canvas id="chBatteryChart" width="280" height="180" style="width:100%;height:180px;"></canvas><div id="chBatteryEst" style="text-align:center;font-size:11px;color:#9fb3c8;padding-top:6px;">Estimated time remaining: --</div><div style="text-align:center;padding-top:8px;"><button type="button" class="ch-job-route" id="chBatteryLowPowerBtn" onpointerdown="event.preventDefault();cityToggleLowPower()">LOW POWER: ' + (cityLowPower ? 'ON' : 'OFF') + '</button></div></div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneAlerts">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">\u2039</button><span class="ch-jobs-title">Alerts</span><span class="ch-jobs-count" id="chAlertsCount">SETTINGS</span></div>' +
                                '<div class="ch-jobs-list" id="chAlertsList"></div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneStocks">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">TradingView</span><span class="ch-jobs-count" id="chStocksCount">MARKET</span></div>' +
                                '<div class="ch-jobs-list" id="chStocksList"></div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneDisplay">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">\u2039</button><span class="ch-jobs-title">Display</span><span class="ch-jobs-count" id="chDisplayCount">SETTINGS</span></div>' +
                                '<div class="ch-jobs-list" style="padding:8px;">' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Size</div><div class="ch-job-sub"><span id="chDisplaySizeVal">' + cityDisplaySize + '%</span></div><div class="ch-job-row"><input type="range" min="50" max="150" value="' + cityDisplaySize + '" oninput="cityDisplaySizeSet(this.value)" style="width:100%;"></div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Brightness</div><div class="ch-job-sub"><span id="chDisplayBrightVal">' + cityDisplayBrightness + '%</span></div><div class="ch-job-row"><input type="range" min="1" max="100" value="' + cityDisplayBrightness + '" oninput="cityDisplayBrightSet(this.value)" style="width:100%;"></div></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneVenmoSettings">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">\u2039</button><span class="ch-jobs-title">Venmo</span><span class="ch-jobs-count" id="chVenmoSettingsCount">SETTINGS</span></div>' +
                                '<div class="ch-jobs-list" style="padding:8px;">' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Payments</div><div class="ch-job-sub">Choose who can pay you</div><div class="ch-job-row">' +
                                        '<button type="button" class="ch-job-route" id="chVenmoAcceptAllBtn" onpointerdown="event.preventDefault();cityVenmoSetAccept(\'all\')">Accept All</button>' +
                                        '<button type="button" class="ch-job-route" id="chVenmoDeclineAllBtn" onpointerdown="event.preventDefault();cityVenmoSetAccept(\'none\')">Decline All</button>' +
                                        '<button type="button" class="ch-job-route" id="chVenmoFriendsBtn" onpointerdown="event.preventDefault();cityVenmoSetAccept(\'friends\')">Accept from Friends</button>' +
                                    '</div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Messages</div><div class="ch-job-sub">Choose who can message you</div><div class="ch-job-row">' +
                                        '<button type="button" class="ch-job-route" id="chVenmoAcceptMsgBtn" onpointerdown="event.preventDefault();cityVenmoSetMessages(true)">Accept Messages</button>' +
                                        '<button type="button" class="ch-job-route" id="chVenmoDeclineMsgBtn" onpointerdown="event.preventDefault();cityVenmoSetMessages(false)">Decline Messages</button>' +
                                    '</div></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhonePhoneSettings">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">\u2039</button><span class="ch-jobs-title">WhatsApp</span><span class="ch-jobs-count">MESSAGES</span></div>' +
                                '<div class="ch-jobs-list" style="padding:8px;">' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Messages</div><div class="ch-job-sub">Choose who can message you</div><div class="ch-job-row">' +
                                        '<button type="button" class="ch-job-route" id="chWaAcceptAllBtn" onpointerdown="event.preventDefault();cityWaAccept(\'all\')">Accept All</button>' +
                                        '<button type="button" class="ch-job-route" id="chWaDeclineAllBtn" onpointerdown="event.preventDefault();cityWaAccept(\'none\')">Decline All</button>' +
                                        '<button type="button" class="ch-job-route" id="chWaFriendsBtn" onpointerdown="event.preventDefault();cityWaAccept(\'friends\')">Accept from Friends</button>' +
                                    '</div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Message sound</div><div class="ch-job-sub">Choose a tone</div><div class="ch-job-row">' +
                                        '<button type="button" class="ch-job-route" id="chWaSoundDingBtn" onpointerdown="event.preventDefault();cityWaSound(\'ding\')">DING</button>' +
                                        '<button type="button" class="ch-job-route" id="chWaSoundChimeBtn" onpointerdown="event.preventDefault();cityWaSound(\'chime\')">CHIME</button>' +
                                        '<button type="button" class="ch-job-route" id="chWaSoundBeepBtn" onpointerdown="event.preventDefault();cityWaSound(\'beep\')">BEEP</button>' +
                                    '</div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Test</div><div class="ch-job-sub">Play selected tone</div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityWaTestSound()">TEST</button></div></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneWallpaper">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'settings\')">\u2039</button><span class="ch-jobs-title">Wallpaper</span><span class="ch-jobs-count" id="chPhoneWallpaperIndex">1/50</span></div>' +
                                '<div class="ch-jobs-list" style="padding:8px;">' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Wallpaper</div><div class="ch-job-sub">Choose phone wallpaper</div><div class="ch-job-row">' +
                                        '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityPhoneWallpaperPrev()">\u2039</button>' +
                                        '<span id="chPhoneWallpaperIndex2" class="ch-job-sub" style="margin:0 8px;">1/50</span>' +
                                        '<button type="button" class="ch-job-route" onpointerdown="event.preventDefault();cityPhoneWallpaperNext()">\u203a</button>' +
                                    '</div></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneGarage">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">Garage</span><span class="ch-jobs-count" id="chGarageCount">0 SAVED</span></div>' +
                                '<div class="ch-jobs-list" id="chGarageList"></div>' +
                                '<div class="ch-taxi-actions" style="padding:8px 10px;">' +
                                    '<button type="button" class="ch-taxi-btn" id="chGarageSaveBtn" onpointerdown="event.preventDefault();cityPhoneGarageSave()">SAVE CURRENT</button>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneVenmo">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-count" id="chVenmoCount">VENMO</span></div>' +
                                '<div class="ch-jobs-list" style="padding:0;background:#fff;color:#000;">' +
                                    '<div style="text-align:center;padding:12px 0;"><div style="font-size:28px;font-weight:800;" id="chVenmoAmt">\u00a50</div><div style="font-size:12px;color:#666;">Your Venmo balance is <span id="chVenmoBal">\u00a50</span></div><input id="chVenmoAmtInput" type="number" min="1" placeholder="Amount" style="width:80%;padding:6px;margin-top:8px;" oninput="cityPhoneVenmoPreview()"></div>' +
                                    '<div style="display:flex;gap:8px;padding:8px 0;">' +
                                        '<button type="button" id="chVenmoInstant" style="flex:1;padding:12px;border:0;border-radius:10px;background:#fff;" onclick="cityVenmoSetInstant(true)"><div style="font-size:16px;font-weight:700;color:#007aff;">Instant</div><div style="font-size:11px;color:#666;">1.5% fee (max \u00a515,000)</div></button>' +
                                        '<button type="button" id="chVenmoSlow" style="flex:1;padding:12px;border:0;border-radius:10px;background:#fff;" onclick="cityVenmoSetInstant(false)"><div style="font-size:16px;font-weight:700;">1-3 Sec</div><div style="font-size:11px;color:#666;">No Fee</div></button>' +
                                    '</div>' +
                                    '<div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid #eee;"><span>Fee</span><span id="chVenmoFee">\u00a50</span></div>' +
                                    '<div style="padding:8px 0;border-top:1px solid #eee;"><span>Transfer to</span><select id="chVenmoTo" style="width:100%;padding:6px;margin-top:4px;" onchange="cityPhoneVenmoRecipientChanged()"></select></div>' +
                                    '<div style="padding:8px 0;border-top:1px solid #eee;"><span>Message</span><input id="chVenmoMsg" type="text" maxlength="60" placeholder="What\'s it for?" style="width:100%;padding:6px;margin-top:4px;box-sizing:border-box;"></div>' +
                                    '<div style="font-size:11px;color:#666;padding:8px 0;">Transfer speed depends on your bank and could take up to 30 minutes.</div>' +
                                    '<button type="button" style="width:100%;padding:12px;border:0;border-radius:10px;background:#2ecc71;color:#fff;font-weight:700;" onclick="cityPhoneVenmoSend()">Transfer</button>' +
                                    '<div id="chVenmoStatus" style="font-size:12px;opacity:.8;padding:4px 0;"></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneSugoiMed">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">SugoiMed</span><span class="ch-jobs-count" id="chSugoiHealth">--% HP</span></div>' +
                                '<div class="ch-jobs-list" style="padding:8px;">' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Health: <b id="chSugoiHealthVal">--%</b></div><div class="ch-job-sub">Cash: <span id="chSugoiCash">\u00a50</span></div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Buy health</div><div class="ch-job-sub">1% for \u00a5100</div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();citySugoiBuyHealth()">BUY +1% \u00b7 \u00a5100</button></div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Ambulance</div><div class="ch-job-sub">Comes to you, then takes you to the nearest hospital · \u00a55,000</div><div class="ch-job-row"><button type="button" class="ch-job-route" id="chSugoiCallBtn" onpointerdown="event.preventDefault();citySugoiCallAmbulance()">CALL AMBULANCE \u00b7 \u00a55,000</button></div></div>' +
                                    '<div class="ch-job-card"><div class="ch-job-name">Give health</div><div class="ch-job-sub">Give your health to another player</div><div class="ch-job-row"><select id="chSugoiTo" style="width:100%;padding:6px;"></select></div><div class="ch-job-row"><input id="chSugoiAmt" type="number" min="1" placeholder="Health %" style="width:100%;padding:6px;"></div><div class="ch-job-row"><button type="button" class="ch-job-route" onpointerdown="event.preventDefault();citySugoiTransfer()">GIVE HEALTH</button></div></div>' +
                                    '<div id="chSugoiStatus" style="font-size:12px;opacity:.8;padding:4px 0;"></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhoneLessFun">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">LessFun</span><span class="ch-jobs-count">LIVE</span></div>' +
                                '<div class="ch-lessfun-wrap" id="chLessFunWrap"><iframe id="chLessFunFrame" class="ch-lessfun-frame" title="LessFun" src="about:blank"></iframe></div>' +
                            '</div>' +
                            '<div class="ch-phone-jobs" id="chPhonePhone">' +
                                '<div class="ch-jobs-head"><button type="button" class="ch-taxi-home" aria-label="Home" onpointerdown="event.preventDefault();cityPhoneSetApp(\'home\')">\u2039</button><span class="ch-jobs-title">WhatsApp</span><span class="ch-jobs-count" id="chWaCount">CHATS</span></div>' +
                                '<div class="ch-wa-wrap">' +
                                    '<div class="ch-wa-contacts" id="chWaContacts"></div>' +
                                    '<div class="ch-wa-chat" id="chWaChat"></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="ch-phone-search" id="chPhoneSearch" aria-hidden="true">' +
                                '<div class="ch-search-bar">' +
                                    '<input class="ch-search-input" id="chTaxiQuery" type="search" placeholder="Where to?" autocomplete="off" oninput="cityPhoneSearchFilter(this.value)">' +
                                    '<button type="button" class="ch-search-close" onpointerdown="event.preventDefault();cityPhoneSearch(false)">\u00d7</button>' +
                                '</div>' +
                                '<div class="ch-search-list" id="chTaxiList"></div>' +
                            '</div>' +
                            '<div class="ch-taxi-confirm" id="chTaxiConfirm" aria-hidden="true">' +
                                '<div class="ch-confirm-head">' +
                                    '<button type="button" class="ch-confirm-back" aria-label="Back" onpointerdown="event.preventDefault();cityTaxiConfirmBack()">\u2039</button>' +
                                    '<span>Confirm details</span>' +
                                '</div>' +
                                '<div class="ch-confirm-car">' +
                                    '<svg viewBox="0 0 120 60" aria-hidden="true">' +
                                        '<ellipse cx="60" cy="50" rx="40" ry="7" fill="rgba(0,0,0,.45)"/>' +
                                        '<path d="M18 42c0-6 4-9 10-10l10-13c3-4 6-5 11-5h24c5 0 8 1 11 5l10 13c6 1 10 4 10 10v5c0 3-2 5-5 5H23c-3 0-5-2-5-5z" fill="#eef3f8"/>' +
                                        '<path d="M40 22h38l8 10H33z" fill="#9fb4c7"/>' +
                                        '<path d="M46 24h11v8H40zM60 24h12l6 8H60z" fill="#243243"/>' +
                                        '<circle cx="34" cy="47" r="7" fill="#151b24"/><circle cx="34" cy="47" r="3" fill="#5b6a7a"/>' +
                                        '<circle cx="88" cy="47" r="7" fill="#151b24"/><circle cx="88" cy="47" r="3" fill="#5b6a7a"/>' +
                                        '<rect x="52" y="12" width="16" height="5" rx="2.5" fill="#f0c93f"/>' +
                                    '</svg>' +
                                '</div>' +
                                '<div class="ch-confirm-title"><b>Taxi</b><span class="ch-confirm-seats">4 seats</span><span class="ch-confirm-for" id="chConfirmFor">1 person</span></div>' +
                                '<div class="ch-confirm-dest" id="chConfirmDest">To \u2014</div>' +
                                '<div class="ch-confirm-people">' +
                                    '<span>People</span>' +
                                    '<div class="ch-confirm-step">' +
                                        '<button type="button" aria-label="Fewer people" onpointerdown="event.preventDefault();cityTaxiPeople(-1)">\u2212</button>' +
                                        '<b id="chConfirmPeople">1</b>' +
                                        '<button type="button" aria-label="More people" onpointerdown="event.preventDefault();cityTaxiPeople(1)">+</button>' +
                                    '</div>' +
                                '</div>' +
                                '<div class="ch-confirm-class" id="chConfirmClass">' +
                                    '<span>Class</span>' +
                                    '<div class="ch-confirm-chips">' +
                                        '<button type="button" class="ch-confirm-chip is-on" id="chTaxiClass-standard" role="radio" aria-checked="true" onpointerdown="event.preventDefault();cityTaxiSetClass(\'standard\')"><b>Standard</b><small>+\u00a5' + y(0) + ' · 90% speed</small></button>' +
                                        '<button type="button" class="ch-confirm-chip" id="chTaxiClass-luxury" role="radio" aria-checked="false" onpointerdown="event.preventDefault();cityTaxiSetClass(\'luxury\')"><b>Luxury</b><small>+\u00a5' + y(8) + ' · 96% speed · black</small></button>' +
                                        '<button type="button" class="ch-confirm-chip" id="chTaxiClass-van" role="radio" aria-checked="false" onpointerdown="event.preventDefault();cityTaxiSetClass(\'van\')"><b>Van</b><small>+\u00a5' + y(4) + ' · 6 seats · 82% speed</small></button>' +
                                        '<button type="button" class="ch-confirm-chip" id="chTaxiClass-heli" role="radio" aria-checked="false" onpointerdown="event.preventDefault();cityTaxiSetClass(\'heli\')"><b>Helicopter</b><small>+50% fare · 375 mph · 4 seats</small></button>' +
                                    '</div>' +
                                '</div>' +
                                '<button type="button" class="ch-confirm-opt" id="chConfirmPriority" role="radio" aria-checked="false" onpointerdown="event.preventDefault();cityTaxiSetPriority(true)">' +
                                    '<span class="ch-confirm-radio"></span>' +
                                    '<span class="ch-confirm-opt-text"><b>Priority</b><small>Found in seconds</small></span>' +
                                    '<span class="ch-confirm-price">+\u00a5' + y(10) + '</span>' +
                                '</button>' +
                                '<button type="button" class="ch-confirm-opt is-on" id="chConfirmSaver" role="radio" aria-checked="true" onpointerdown="event.preventDefault();cityTaxiSetPriority(false)">' +
                                    '<span class="ch-confirm-radio"></span>' +
                                    '<span class="ch-confirm-opt-text"><b>Saver</b><small>10\u201325s search</small></span>' +
                                    '<span class="ch-confirm-price">Included</span>' +
                                '</button>' +
                                '<button type="button" class="ch-confirm-start" onpointerdown="event.preventDefault();cityTaxiBegin()">Start ride</button>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        document.getElementById('gameModal').style.display = 'flex';
        canvas = document.getElementById('chCanvas');
        hudCanvas = document.getElementById('chHudCanvas');
        minimapCanvas = document.getElementById('chMinimapCanvas');
        stage = document.getElementById('chStage');
        ctx = canvas ? canvas.getContext('2d') : null;
        hudCtx = hudCanvas ? hudCanvas.getContext('2d') : null;
        minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
        cityMinimapLastDraw = 0;
        cityFpsEl = document.getElementById('chFps');
        if (cityFpsEl) cityFpsEl.style.display = cityShowFps ? '' : 'none';
        if (!ctx) { alert('New Vespera could not start on this browser.'); return; }
        cityPhoneEnsureDeadOverlay();
        cityPhoneUpdateBatteryState();
        buildAsphalt();
        resize();
        if (window.ResizeObserver && stage) {
            resizeObs = new ResizeObserver(resize);
            resizeObs.observe(stage);
        }
        resetGame();
        updateBestDom();
        chPhoneOpen = false;
        chPhoneT = 0;
        cityTogglePhone(false);
        chPhoneResetOffset();
        bindPhoneDrag();
        bindInput();
        running = true;
        lastFrame = 0;
        cityFpsFrames = 0;
        cityFpsStart = 0;
        cityLastFps = 0;
        if (cityFpsEl) cityFpsEl.textContent = '-- FPS';
        raf = requestAnimationFrame(frame);
    }

    function cleanup() {
        running = false;
        chPhoneOpen = false;
        cityTogglePhone(false);
        cityMpLeave(true);
        stopAllAudio();
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        unbindInput();
        S.started = false;
        S.over = false;
        S.parts = [];
        S.bullets = [];
        S.skids = [];
        S.cars = [];
        S.peds = [];
        S.pickups = [];
        S.helis = [];
        S.buildings = [];
        S.blocks = [];
        S.trees = [];
        S.player = null;
        S.mapOpen = false;
        S.waypoint = null;
        S.mapCanvas = null;
        S.pois = [];
        S.taxi = null;
        S.ambulance = null;
        S.pedAmb = [];
        S.taxiFleet = null;
        if (minimapCanvas) minimapCanvas.style.display = 'none';
        minimapCanvas = null;
        minimapCtx = null;
        cityMinimapLastDraw = 0;
        hudStaticCache = null;
        hudStaticKey = '';
        canvas = null;
        stage = null;
        ctx = null;
    }

    /* ------------------------- helpers ------------------------- */

    function vw() { return W / S.cam.zoom; }
    function vh() { return H / S.cam.zoom; }

    // Inject CSS for LLM loading screen
    (function injectLlmStyles() {
        var css = `
            .ch-llm-loading {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.85);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 9999;
                opacity: 1;
                transition: opacity 0.3s;
            }
            .ch-llm-loading.is-fading {
                opacity: 0;
                pointer-events: none;
            }
            .ch-llm-content {
                background: rgba(26, 32, 44, 0.95);
                backdrop-filter: blur(12px);
                border: 1px solid rgba(255,255,255,0.1);
                border-radius: 16px;
                padding: 32px;
                max-width: 480px;
                text-align: center;
                box-shadow: 0 25px 50px rgba(0,0,0,0.5);
            }
            .ch-llm-content h3 {
                margin: 0 0 16px 0;
                color: #fff;
                font-size: 20px;
                font-weight: 800;
            }
            .ch-llm-content p {
                margin: 0 0 24px 0;
                color: #a0aec0;
                font-size: 14px;
                line-height: 1.5;
            }
            .ch-loading-bar {
                background: rgba(255,255,255,0.05);
                border-radius: 10px;
                height: 12px;
                overflow: hidden;
                margin: 0 0 20px 0;
            }
            .ch-loading-progress {
                height: 100%;
                background: linear-gradient(90deg, #3b82f6, #7c3aed);
                border-radius: 10px;
                transition: width 0.2s;
                width: 0%;
            }
            .ch-loading-text {
                margin: 0 0 24px 0;
                color: #cbd5e1;
                font-size: 12px;
            }
            .ch-skip-btn, .ch-play-btn {
                background: transparent;
                border: 1px solid rgba(255,255,255,0.2);
                color: #fff;
                padding: 10px 20px;
                border-radius: 8px;
                font-size: 13px;
                cursor: pointer;
                transition: all 0.2s;
                margin: 0 8px;
            }
            .ch-skip-btn:hover, .ch-play-btn:hover {
                background: rgba(255,255,255,0.1);
            }
            .ch-skip-btn {
                background: rgba(239,68,68,0.2);
                border-color: rgba(239,68,68,0.5);
            }
            .ch-skip-btn:hover {
                background: rgba(239,68,68,0.3);
            }
            .ch-play-btn {
                background: rgba(59,130,246,0.2);
                border-color: rgba(59,130,246,0.5);
            }
            .ch-play-btn:hover {
                background: rgba(59,130,246,0.3);
            }
            .ch-btn-group {
                display: flex;
                justify-content: center;
                flex-wrap: wrap;
            }
        `;
        
        var style = document.createElement('style');
        style.textContent = css;
        document.head.appendChild(style);
    })();

    window.openCityGame = open;
    window.cityDebug = function () { return S; };
    window.cityMpDebug = function () {
        return {
            active: cityMp.active, ready: cityMp.ready, status: cityMp.status,
            players: cityMp.players.slice(), remotes: Object.keys(cityMp.remotes).length,
            remoteList: Object.keys(cityMp.remotes).map(function (id) {
                var r = cityMp.remotes[id];
                return { id: id, name: r.name, car: !!r.car, mode: r.mode, x: Math.round(r.x), y: Math.round(r.y), ride: r.rideWith, onScreen: inView(r.x, r.y, 80),
                    taxi: r.taxi ? { x: Math.round(r.taxi.x), y: Math.round(r.taxi.y), cls: r.taxi.cls, seats: r.taxi.seats, people: r.taxi.people, riders: r.taxi.riders, state: r.taxi.state } : null };
            }),
            rideId: cityMp.rideId,
            rideTaxi: cityMp.rideTaxi,
            channel: cityMp.channelName
        };
    };
    // test hook: pretend another player is nearby with a shared group taxi
    window.cityMpFakeTaxi = function (opts) {
        opts = opts || {};
        var id = opts.id || 'fake-peer-1';
        var p = S.player;
        var tx = opts.x != null ? opts.x : (p ? p.x + (opts.off || 40) : 0);
        var ty = opts.y != null ? opts.y : (p ? p.y : 0);
        cityMp.active = true;
        var r = cityMp.remotes[id];
        if (!r) { r = { id: id, x: tx, y: ty, angle: 0 }; cityMp.remotes[id] = r; }
        r.name = opts.name || 'FakeDriver';
        r.tx = tx; r.ty = ty; r.x = tx; r.y = ty;
        r.tAngle = opts.angle || 0; r.angle = opts.angle || 0;
        r.car = false; r.mode = 'city'; r.rideWith = ''; r.wanted = 0;
        r.lastSeen = Date.now();
        r.taxi = {
            tx: tx, ty: ty, tAngle: opts.angle || 0, angle: opts.angle || 0,
            x: tx, y: ty, taxiX: tx, taxiY: ty,
            cls: opts.cls || 'standard',
            seats: opts.seats || 4,
            people: opts.people || 2,
            riders: opts.riders != null ? opts.riders : 1,
            dest: opts.dest || 'Neon Sky Tower',
            state: opts.state || 'riding'
        };
        return cityMpDebug();
    };
    window.cityAudioDebug = function () {
        return {
            state: sound.ctx ? sound.ctx.state : null,
            ready: Object.keys(sound.buffers),
            loops: Object.keys(sound.loops),
            master: sound.master ? sound.master.gain.value : 0
        };
    };
    window.cityGameOver = gameOver;
    window.cityCleanup = cleanup;
    window.cityStart = cityStart;
    window.cityStartMultiplayer = cityStartMultiplayer;
    window.cityRestart = cityRestart;
    window.citySetSkin = citySetSkin;
    window.citySetHair = citySetHair;
    window.cityTouch = cityTouch;
    window.citySpawnTornado = citySpawnTornado;
    window.cityTogglePhone = cityTogglePhone;
    window.cityBuyPhone = cityBuyPhone;
    window.cityChoosePhone = cityChoosePhone;
    window.cityClosePhoneStore = cityClosePhoneStore;
    window.cityOpenVesperaStats = cityOpenVesperaStats;
    window.cityCloseVesperaStats = cityCloseVesperaStats;
    window.cityOpenPhoneCase = cityOpenPhoneCase;
    window.cityConfirmPhoneCase = cityConfirmPhoneCase;
    window.cityCancelPhoneCase = cityCancelPhoneCase;
    window.cityOpenPhoneStore = cityOpenPhoneStore;
    window.citySetMuted = citySetMuted;
    window.cityFixBlack = cityFixBlack;
    var cityPhoneIslandTimer = null;
    var cityPhoneIslandBumpTimer = null;
    var cityPhoneIslandTap = null;
    function cityPhoneIslandPress() {
        var el = document.getElementById('chPhoneIsland');
        if (!el || el.classList.contains('is-tappable')) return;
        vib(10);
        el.classList.remove('is-bump', 'is-pulse');
        void el.offsetWidth;
        el.classList.add('is-bump');
        if (cityPhoneIslandBumpTimer) clearTimeout(cityPhoneIslandBumpTimer);
        cityPhoneIslandBumpTimer = setTimeout(function () {
            var e2 = document.getElementById('chPhoneIsland');
            if (e2) e2.classList.remove('is-bump');
            cityPhoneIslandBumpTimer = null;
        }, 200);
    }
    function cityPhoneIslandApplyTap(el, onTap) {
        cityPhoneIslandTap = typeof onTap === 'function' ? onTap : null;
        if (!el) return;
        el.classList.toggle('is-tappable', !!cityPhoneIslandTap);
        el.onclick = cityPhoneIslandTap ? function (e) {
            if (e) { e.stopPropagation(); e.preventDefault(); }
            var fn = cityPhoneIslandTap;
            cityPhoneIslandHide();
            if (fn) { try { fn(); } catch (e) {} }
        } : null;
    }
    function cityPhoneIslandCollapse() {
        var e2 = document.getElementById('chPhoneIsland');
        if (e2) {
            e2.classList.remove('is-expanded', 'is-pulse', 'is-tappable', 'is-bump');
            e2.onclick = null;
        }
        if (cityPhoneIslandBumpTimer) { clearTimeout(cityPhoneIslandBumpTimer); cityPhoneIslandBumpTimer = null; }
        cityPhoneIslandTap = null;
        cityPhoneIslandTimer = null;
    }
    function cityPhoneIslandSet(text, icon, onTap) {
        var el = document.getElementById('chPhoneIsland');
        var content = document.getElementById('chPhoneIslandContent');
        if (!el) return;
        var full = (icon ? icon + '  ' : '') + (text || '');
        var changed = !content || content.textContent !== full;
        if (changed && content) content.textContent = full;
        if (!el.classList.contains('is-expanded')) {
            cityPhoneIslandShow(text, icon, onTap);
            return;
        }
        cityPhoneIslandApplyTap(el, onTap);
        if (cityPhoneIslandTimer) clearTimeout(cityPhoneIslandTimer);
        cityPhoneIslandTimer = setTimeout(cityPhoneIslandCollapse, 3500);
    }
    function cityPhoneIslandShow(text, icon, onTap) {
        var el = document.getElementById('chPhoneIsland');
        var content = document.getElementById('chPhoneIslandContent');
        if (!el) return;
        if (content) content.textContent = (icon ? icon + '  ' : '') + (text || '');
        cityPhoneIslandApplyTap(el, onTap);
        el.classList.remove('is-pulse', 'is-bump');
        if (cityPhoneIslandBumpTimer) { clearTimeout(cityPhoneIslandBumpTimer); cityPhoneIslandBumpTimer = null; }
        void el.offsetWidth;
        el.classList.add('is-expanded', 'is-pulse');
        if (cityPhoneIslandTimer) clearTimeout(cityPhoneIslandTimer);
        cityPhoneIslandTimer = setTimeout(cityPhoneIslandCollapse, 3500);
    }
    function cityPhoneIslandHide() {
        var el = document.getElementById('chPhoneIsland');
        if (el) {
            el.classList.remove('is-expanded', 'is-pulse', 'is-tappable', 'is-bump');
            el.onclick = null;
        }
        if (cityPhoneIslandBumpTimer) { clearTimeout(cityPhoneIslandBumpTimer); cityPhoneIslandBumpTimer = null; }
        cityPhoneIslandTap = null;
        if (cityPhoneIslandTimer) { clearTimeout(cityPhoneIslandTimer); cityPhoneIslandTimer = null; }
    }
    window.cityPhoneSetApp = cityPhoneSetApp;
    window.cityPhonePowerToggle = cityPhonePowerToggle;
    window.cityPhoneIslandShow = cityPhoneIslandShow;
    window.cityPhoneIslandPress = cityPhoneIslandPress;
    window.cityPhoneWallpaperPrev = cityPhoneWallpaperPrev;
    window.cityPhoneWallpaperNext = cityPhoneWallpaperNext;
    window.cityWaAccept = cityWaAccept;
    window.cityWaSound = cityWaSound;
    window.cityWaTestSound = cityWaTestSound;
    window.cityWaSelect = cityWaSelect;
    window.cityWaSend = cityWaSend;
    window.cityMpHangupCall = cityMpHangupCall;
    window.triggerIncomingCall = triggerIncomingCall;
    window.cityPhoneCallPickup = cityPhoneCallPickup;
    window.rollPhoneNumber = rollPhoneNumber;
    window.cityPhoneDial = cityPhoneDial;
    window.cityPhoneBackspace = cityPhoneBackspace;
    window.cityPhoneCall = cityPhoneCall;
    window.cityPhoneUpdateDial = cityPhoneUpdateDial;
    window.cityPhoneJobRoute = cityPhoneJobRoute;
    window.cityPhoneTakeJob = cityPhoneTakeJob;
    window.cityPhoneGarageSave = cityPhoneGarageSave;
    window.cityPhoneGarageSelect = cityPhoneGarageSelect;
    window.cityPhoneGarageSpawn = cityPhoneGarageSpawn;
    window.cityPhoneGarageRemove = cityPhoneGarageRemove;
    window.cityPhoneVenmoSend = cityPhoneVenmoSend;
    window.cityVenmoSetInstant = cityVenmoSetInstant;
    window.cityPhoneVenmoPreview = cityPhoneVenmoPreview;
    window.cityPhoneVenmoRecipientChanged = cityPhoneVenmoRecipientChanged;
    window.citySugoiBuyHealth = citySugoiBuyHealth;
    window.citySugoiCallAmbulance = citySugoiCallAmbulance;
    window.citySugoiTransfer = citySugoiTransfer;
    window.cityVenmoSetAccept = cityVenmoSetAccept;
    window.cityVenmoSetMessages = cityVenmoSetMessages;
    window.cityPhoneSettingsToggle = cityPhoneSettingsToggle;
    window.cityPhoneSettingsInfo = cityPhoneSettingsInfo;
    window.cityAlertVolume = cityAlertVolume;
    window.cityAlertMute = cityAlertMute;
    window.cityAlertTone = cityAlertTone;
    window.cityAlertTest = cityAlertTest;
    window.cityStockBuy = cityStockBuy;
    window.cityStockSell = cityStockSell;
    window.cityToggleLowPower = cityToggleLowPower;
    window.cityDisplaySizeSet = cityDisplaySizeSet;
    window.cityDisplayBrightSet = cityDisplayBrightSet;
    window.cityPhoneSearch = cityPhoneSearch;
    window.cityPhoneSearchFilter = cityPhoneSearchFilter;
    window.cityTaxiCancel = cityTaxiCancel;
    window.cityTaxiHail = cityTaxiHail;
    window.cityTaxiPeople = cityTaxiPeople;
    window.cityTaxiSetClass = cityTaxiSetClass;
    window.cityTaxiSetPriority = cityTaxiSetPriority;
    window.cityTaxiConfirmBack = cityTaxiConfirmBack;
    window.cityTaxiBegin = cityTaxiBegin;
    window.cityTaxiGoNow = cityTaxiGoNow;
    window.cityAtmOpen = cityAtmOpen;
    window.cityAtmClose = cityAtmClose;
    window.cityAtmTransfer = cityAtmTransfer;
    try { window.addEventListener('beforeunload', saveBatteryUsage); } catch (e) {}
    try { document.addEventListener('visibilitychange', function () { if (document.hidden) saveBatteryUsage(); }); } catch (e) {} try { document.addEventListener('pointerdown', function (e) {
        if (!cityLowPower || cityLowPowerReplaying) return;
        var phone = document.getElementById('chPhone');
        if (!phone || !phone.classList.contains('is-on')) return;
        if (!e.target || !phone.contains(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        var target = e.target;
        cityLowPowerReplaying = true;
        setTimeout(function () {
            cityLowPowerReplaying = false;
            try { target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, view: window })); } catch (err) {}
        }, 300);
    }, true); } catch (e) {}
})();
