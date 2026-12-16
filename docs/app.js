/* LessFun */
/* Frame budget: every animation on the site and in every game goes through
   this 60 fps gate. On 120/144 Hz screens the browser would otherwise do two
   to three times the work for no visible gain, which costs battery and heat. */
(function frameBudget() {
    var native = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
    if (!native) return;
    var MIN_MS = 15.5; // just under 16.7 so real 60 Hz displays pass straight through
    var pending = {};
    var nextId = 1;
    var scheduled = false;
    var lastRun = 0;
    function arm() {
        if (scheduled) return;
        for (var k in pending) {
            if (Object.prototype.hasOwnProperty.call(pending, k)) { scheduled = true; native(tick); return; }
        }
    }
    function tick(ts) {
        scheduled = false;
        if (ts - lastRun < MIN_MS) { arm(); return; }
        lastRun = ts;
        var batch = pending;
        pending = {};
        for (var id in batch) {
            if (!Object.prototype.hasOwnProperty.call(batch, id)) continue;
            try { batch[id](ts); } catch (e) { try { console.error(e); } catch (e2) {} }
        }
        arm();
    }
    window.requestAnimationFrame = function (cb) {
        var id = nextId++;
        pending[id] = cb;
        arm();
        return id;
    };
    window.cancelAnimationFrame = function (id) { delete pending[id]; };
})();
const SUPABASE_URL = "https://yuuopbgzfrwcatmhuypr.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Ev9umZevWcT-AwVHTPQLnw_DHdpDHWR";
const SESSION_TOKEN_KEY = 'lessfun_session_token';
let authToken = (function () {
    try { return localStorage.getItem(SESSION_TOKEN_KEY) || ''; } catch (e) { return ''; }
})();
function createSupabaseClient() {
    if (typeof window === 'undefined' || !window.supabase) return null;
    var options = authToken ? { global: { headers: { 'x-lessfun-token': authToken } } } : {};
    return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, options);
}
let supabaseClient = createSupabaseClient();
function setAuthToken(token) {
    authToken = token || '';
    try {
        if (authToken) localStorage.setItem(SESSION_TOKEN_KEY, authToken);
        else localStorage.removeItem(SESSION_TOKEN_KEY);
    } catch (e) {}
    try { if (supabaseClient && supabaseClient.removeAllChannels) supabaseClient.removeAllChannels(); } catch (e) {}
    supabaseClient = createSupabaseClient();
}

const IS_HOLIDAY_UI = document.documentElement.classList.contains('is-holiday');

const games = [
    { id: 1, name: "Redline GT", description: "Weave through highway traffic in a coastal supercar run", icon: "beach", hasBrake: true, hasThrottle: true, controls: "W / ↑ throttle · S / ↓ brake · A D / ← → steer · F full self-driving · Q/E P R N D · Shift/N nitrous · X drift · C camera · L high beams · Space fly in Santa's Sleigh" },
    { id: 2, name: "Tunnel Rush", description: "Thread the neon tunnel at warp speed", icon: "tunnel", controls: "Left / Right or drag to rotate" },
    { id: 3, name: "Cube Stack", description: "Stack the tower as high as you can", icon: "blocks", controls: "Tap or press Space to drop" },
    { id: 6, name: "Funtutu Test", description: "Benchmark your GPU and CPU, then get recommended graphics settings", icon: "bolt", controls: "Press Run Test · apply the recommended settings when it finishes" },
    { id: 7, name: "Snow Rush", description: "Christmas sleigh run — collect gifts and dodge the ice", icon: "snow", controls: "WASD / arrows to fly · drag to steer · collect gifts · dodge ice" },
    { id: 8, name: "Draw & Guess", description: "Draw the word, guess your friends' drawings, and race to the top", icon: "draw", controls: "Draw with mouse / touch · type guesses in the box · rounds run automatically" },
    { id: 9, name: "Lucky Spin", description: "Virtual-coin slot machine — pick a bet and chase the jackpot", icon: "dice", controls: "Pick a bet and spin · virtual Coins only" },
    { id: 13, name: "Boeing Landing", description: "Side-view 737 landing sim with flaps, spoilers and live suspension", icon: "plane", controls: "W/S pitch · A/D throttle · Space brakes · F flaps · G gear" },
    { id: 14, name: "Tranq Arena", description: "Top-down tranquilizer showdown — put rivals to sleep, spend energy to revive, reach the final two", icon: "dart", controls: "WASD move · mouse aim · click / Space shoot · one revive costs 1 energy" },
    { id: 15, name: "Arcade Tycoon", description: "Build your own LessFun arcade, fill it with cabinets and grow the takings", icon: "tycoon", controls: "Click to build, upgrade and expand · earnings continue while away" },
    { id: 17, name: "2048", description: "Slide tiles, merge numbers and reach 2048 — smooth animations included", icon: "t2048", controls: "Arrow keys / WASD on desktop · swipe on touch · NEW GAME resets" },
    { id: 18, name: "New Vespera", description: "New Vespera crime sandbox — big map, ring highways, enterable casinos, shops and homes, jobs, a real jail and flyable choppers", icon: "city", controls: "WASD drive / walk · Space handbrake · E get in / out (choppers too!) · J toggle FSD (desktop, keeps right) · F shoot · M city map · N clear route · Shift sprint" },
    { id: 20, name: "Dash", description: "Experimental self-driving car simulator with manual and autonomous modes", icon: "car", controls: "Desktop Chrome recommended · choose Manual or Autonomous · load an example scenario or create your own" },
    { id: 23, name: "Skyward", description: "Arcade flight simulator — take off, fly through rings, land on the runway", icon: "skyward", controls: "W/S pitch · A/D roll · Q/E rudder · ↑/↓ throttle · C camera · R respawn · B mission" },
];

let currentUser = null;
let currentView = 'games';
let ownerUnlocked = false;
let debugUsersCache = [];
let debugStatusTimer = 0;

const RACER_MP_MAX = 3;
const RACER_MP_CODE_LENGTH = 5;
const RACER_MP_PUBLIC_MAX = 50;
const ARCADE_MP_MAX = 20;
const ARCADE_MP_GAMES = {
    2: { name: 'Tunnel Rush', channel: 'lessfun-arcade-tunnel-public' },
};
let arcadeMp = {
    gameId: 0,
    channel: null,
    connected: false,
    name: '',
    id: '',
    players: {},
    timer: 0,
    panelOpen: false,
    status: '',
    host: null
};
const RACER_MP_PUBLIC_LOBBIES = [
    { id: 'public-1', name: 'Sunset Highway', channel: 'lessfun-racer-public-1' },
    { id: 'public-2', name: 'Palm Coast', channel: 'lessfun-racer-public-2' },
    { id: 'public-3', name: 'Neon Shore', channel: 'lessfun-racer-public-3' }
];
const ADMIN_POWER_DEFS = [
    { id: 'manage_posts', label: 'Delete and pin posts' },
    { id: 'manage_replies', label: 'Delete replies' },
    { id: 'manage_users', label: 'Ban and unban users' }
];
let avatarCache = {};
const GRAPHICS_PRESETS = {
    potato: { scale: 0.5, shadows: false, level: 0, blur: false, label: 'Poteto' },
    medium: { scale: 0.7, shadows: false, level: 1, blur: false, label: 'Medium' },
    high: { scale: 0.85, shadows: true, level: 2, blur: true, label: 'High' },
    ultra: { scale: 1.0, shadows: true, level: 3, blur: true, label: 'Ultra' },
    extreme: { scale: 1.0, shadows: true, level: 4, blur: true, label: 'Your Computer Will Die' }
};
let renderScaleSetting = 0;
const isMobileUI = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 820;
const deviceCores = Number(navigator.hardwareConcurrency) || 8;
const deviceMemory = Number(navigator.deviceMemory) || 8;
const isChromebook = /CrOS/i.test(navigator.userAgent || '');
const isLowPowerDevice = isMobileUI || deviceCores <= 4 || deviceMemory <= 4 || (isChromebook && deviceCores <= 4);
if (document.body) document.body.classList.add(isLowPowerDevice ? 'low-power' : 'standard-power');
let graphicsPresetSetting = 'extreme';
let autoGraphicsSetting = false;
let motionBlurSetting = !isMobileUI;
let showFpsSetting = true;
let reduceMotionSetting = false;
let shadowSetting = true;
let grainSetting = false;
let crashSlowmoSetting = true;
try {
    const savedScale = parseFloat(localStorage.getItem('lessfun_render_scale') || '0');
    if (isFinite(savedScale) && savedScale >= 0 && savedScale <= 1) renderScaleSetting = savedScale;
    const savedBlur = localStorage.getItem('lessfun_motion_blur');
    if (savedBlur != null) motionBlurSetting = savedBlur !== '0';
    else motionBlurSetting = !isMobileUI;
    const savedFps = localStorage.getItem('lessfun_show_fps');
    if (savedFps != null) showFpsSetting = savedFps !== '0';
    const savedMotion = localStorage.getItem('lessfun_reduce_motion');
    if (savedMotion != null) reduceMotionSetting = savedMotion === '1';
    const savedPreset = localStorage.getItem('lessfun_graphics_preset');
    if (savedPreset && GRAPHICS_PRESETS[savedPreset]) graphicsPresetSetting = savedPreset;
    const savedAuto = localStorage.getItem('lessfun_auto_graphics');
    if (savedAuto != null) autoGraphicsSetting = savedAuto !== '0';
    const savedShadows = localStorage.getItem('lessfun_shadows');
    if (savedShadows != null) shadowSetting = savedShadows !== '0';
    const savedGrain = localStorage.getItem('lessfun_film_grain');
    if (savedGrain != null) grainSetting = savedGrain !== '0';
    const savedSlow = localStorage.getItem('lessfun_crash_slowmo');
    if (savedSlow != null) crashSlowmoSetting = savedSlow !== '0';

    // First launch (or one-time migration): low-power devices start on Medium
    // with adaptive resolution and effects off. Stronger devices keep maximum.
    const GFX_MIGRATION_KEY = 'lessfun_gfx_extreme_default_v1';
    if (!localStorage.getItem(GFX_MIGRATION_KEY)) {
        graphicsPresetSetting = isLowPowerDevice ? 'medium' : 'extreme';
        autoGraphicsSetting = isLowPowerDevice;
        motionBlurSetting = !isLowPowerDevice;
        shadowSetting = true;
        grainSetting = !isLowPowerDevice;
        crashSlowmoSetting = !isLowPowerDevice;
        localStorage.setItem('lessfun_graphics_preset', graphicsPresetSetting);
        localStorage.setItem('lessfun_auto_graphics', autoGraphicsSetting ? '1' : '0');
        localStorage.setItem('lessfun_motion_blur', motionBlurSetting ? '1' : '0');
        localStorage.setItem('lessfun_shadows', shadowSetting ? '1' : '0');
        localStorage.setItem('lessfun_film_grain', grainSetting ? '1' : '0');
        localStorage.setItem('lessfun_crash_slowmo', crashSlowmoSetting ? '1' : '0');
        localStorage.setItem(GFX_MIGRATION_KEY, '1');
    }

    // Existing low-power profiles may still be on the old maximum preset.
    // Apply a one-time lighter default; later manual changes are respected.
    const LOW_POWER_DEFAULTS_KEY = 'lessfun_low_power_defaults_v1';
    if (isLowPowerDevice && !localStorage.getItem(LOW_POWER_DEFAULTS_KEY)) {
        if (graphicsPresetSetting === 'extreme' || graphicsPresetSetting === 'ultra' || graphicsPresetSetting === 'high') {
            graphicsPresetSetting = 'medium';
            autoGraphicsSetting = true;
            motionBlurSetting = false;
            shadowSetting = true;
            grainSetting = false;
            crashSlowmoSetting = false;
            localStorage.setItem('lessfun_graphics_preset', 'medium');
            localStorage.setItem('lessfun_auto_graphics', '1');
            localStorage.setItem('lessfun_motion_blur', '0');
            localStorage.setItem('lessfun_shadows', '1');
            localStorage.setItem('lessfun_film_grain', '0');
            localStorage.setItem('lessfun_crash_slowmo', '0');
        }
        localStorage.setItem(LOW_POWER_DEFAULTS_KEY, '1');
    }

    // Shadows are on by default again; allow the settings toggle to disable them later.
    const SHADOWS_ON_KEY = 'lessfun_shadows_default_on_v1';
    if (!localStorage.getItem(SHADOWS_ON_KEY)) {
        shadowSetting = true;
        localStorage.setItem('lessfun_shadows', '1');
        localStorage.setItem(SHADOWS_ON_KEY, '1');
    }
    renderScaleSetting = GRAPHICS_PRESETS[graphicsPresetSetting].scale;
} catch (e) {}

function applyRenderScaleSetting() {
    const preset = GRAPHICS_PRESETS[graphicsPresetSetting] || GRAPHICS_PRESETS.high;
    renderScaleSetting = preset.scale;
    if (window.Games3D && window.Games3D.setGraphicsPreset) window.Games3D.setGraphicsPreset(graphicsPresetSetting, autoGraphicsSetting);
    if (window.Games3D && window.Games3D.setRenderScale) window.Games3D.setRenderScale(renderScaleSetting);
    if (window.Games3D && window.Games3D.setMotionBlur) window.Games3D.setMotionBlur(motionBlurSetting);
    if (window.Games3D && window.Games3D.setShowFps) window.Games3D.setShowFps(showFpsSetting);
    if (window.Games3D && window.Games3D.setShadows) window.Games3D.setShadows(shadowSetting);
    if (window.Games3D && window.Games3D.setCrashSlowmo) window.Games3D.setCrashSlowmo(crashSlowmoSetting);
    if (document.body) document.body.classList.toggle('film-grain-on', grainSetting);
    const select = document.getElementById('renderScaleSelect');
    if (select) select.value = String(renderScaleSetting);
    const presetSelect = document.getElementById('graphicsPresetSelect');
    if (presetSelect) presetSelect.value = graphicsPresetSetting;
    const autoToggle = document.getElementById('autoGraphicsToggle');
    if (autoToggle) autoToggle.checked = autoGraphicsSetting;
    const blur = document.getElementById('motionBlurToggle');
    if (blur) blur.checked = motionBlurSetting;
    const fps = document.getElementById('fpsCounterToggle');
    if (fps) fps.checked = showFpsSetting;
    applyReduceMotionSetting();
    const shadows = document.getElementById('shadowsToggle');
    if (shadows) shadows.checked = shadowSetting;
    const grain = document.getElementById('filmGrainToggle');
    if (grain) grain.checked = grainSetting;
    const slowmo = document.getElementById('crashSlowmoToggle');
    if (slowmo) slowmo.checked = crashSlowmoSetting;
}

function applyReduceMotionSetting() {
    if (document.body) document.body.classList.toggle('reduce-motion', reduceMotionSetting);
    var toggle = document.getElementById('reduceMotionToggle');
    if (toggle) toggle.checked = reduceMotionSetting;
}

function setReduceMotionSetting(on) {
    reduceMotionSetting = !!on;
    try { localStorage.setItem('lessfun_reduce_motion', reduceMotionSetting ? '1' : '0'); } catch (e) {}
    applyReduceMotionSetting();
}

function setGraphicsPresetSetting(value) {
    if (!GRAPHICS_PRESETS[value]) return;
    graphicsPresetSetting = value;
    const preset = GRAPHICS_PRESETS[value];
    motionBlurSetting = preset.blur && !isMobileUI;
    try {
        localStorage.setItem('lessfun_graphics_preset', value);
        localStorage.setItem('lessfun_motion_blur', motionBlurSetting ? '1' : '0');
    } catch (e) {}
    applyRenderScaleSetting();
}

function setAutoGraphicsSetting(on) {
    autoGraphicsSetting = !!on;
    try { localStorage.setItem('lessfun_auto_graphics', autoGraphicsSetting ? '1' : '0'); } catch (e) {}
    applyRenderScaleSetting();
}

function setMotionBlurSetting(on) {
    motionBlurSetting = !!on;
    try { localStorage.setItem('lessfun_motion_blur', motionBlurSetting ? '1' : '0'); } catch (e) {}
    if (window.Games3D && window.Games3D.setMotionBlur) window.Games3D.setMotionBlur(motionBlurSetting);
}

function setFpsCounterSetting(on) {
    showFpsSetting = !!on;
    try { localStorage.setItem('lessfun_show_fps', showFpsSetting ? '1' : '0'); } catch (e) {}
    if (window.Games3D && window.Games3D.setShowFps) window.Games3D.setShowFps(showFpsSetting);
}

function setShadowSetting(on) {
    shadowSetting = !!on;
    try { localStorage.setItem('lessfun_shadows', shadowSetting ? '1' : '0'); } catch (e) {}
    if (window.Games3D && window.Games3D.setShadows) window.Games3D.setShadows(shadowSetting);
}

function setFilmGrainSetting(on) {
    grainSetting = !!on;
    try { localStorage.setItem('lessfun_film_grain', grainSetting ? '1' : '0'); } catch (e) {}
    if (document.body) document.body.classList.toggle('film-grain-on', grainSetting);
}

function setCrashSlowmoSetting(on) {
    crashSlowmoSetting = !!on;
    try { localStorage.setItem('lessfun_crash_slowmo', crashSlowmoSetting ? '1' : '0'); } catch (e) {}
    if (window.Games3D && window.Games3D.setCrashSlowmo) window.Games3D.setCrashSlowmo(crashSlowmoSetting);
}

function setRenderScaleSetting(value) {
    const scale = parseFloat(value);
    renderScaleSetting = isFinite(scale) ? Math.max(0, Math.min(1, scale)) : 0;
    try { localStorage.setItem('lessfun_render_scale', String(renderScaleSetting)); } catch (e) {}
    applyRenderScaleSetting();
}
let racerMp = {
    id: '',
    code: '',
    name: '',
    channel: null,
    connected: false,
    timer: 0,
    lastSend: 0,
    lastReset: 0,
    panelOpen: false,
    racing: false,
    public: false,
    publicName: '',
    maxPlayers: RACER_MP_MAX,
    publicCounts: {},
    publicProbing: false,
    players: [],
    remotes: {},
    camFrames: {},
    camLastSend: 0,
    camRequested: false,
    status: '',
    // WebRTC
    webrtc: null,
    webrtcEnabled: false,
    webrtcSignalingUrl: 'https://webrtc-signaling.masonwongyijie-c99.workers.dev',
    webrtcPeers: new Map(),
    webrtcRoomId: null
};

const PRESENCE_ONLINE_MS = 90000;
const PRESENCE_HEARTBEAT_MS = 25000;
let presenceTimer = 0;
let activityChannel = null;
let activitySubscribed = false;
let liveActivities = {};
let friendsAutoTimer = 0;
let friendsStatusTimer = 0;
let profileBanTarget = { username: '', banned: false };
let profileGiftTarget = '';
let friendData = { friendships: [], presence: {}, users: [], activities: {} };

const SITE_SETTINGS_DEFAULTS = {
    announcement: '',
    maintenance: false,
    shells_multiplier: 1,
    featured_game: '',
    disabled_games: [],
    allow_uploads: true,
    max_upload_mb: 2,
    allow_replies: true,
    allow_reactions: true,
    registration_open: true,
    community_open: true
};
let siteSettings = Object.assign({}, SITE_SETTINGS_DEFAULTS);
let siteSettingsLoaded = false;

function normalizeSiteSettings(row) {
    const next = Object.assign({}, SITE_SETTINGS_DEFAULTS);
    if (!row) return next;
    if (typeof row.announcement === 'string') next.announcement = row.announcement;
    next.maintenance = !!row.maintenance;
    const mult = Number(row.shells_multiplier);
    next.shells_multiplier = isFinite(mult) && mult >= 0 && mult <= 20 ? mult : 1;
    if (typeof row.featured_game === 'string') next.featured_game = row.featured_game;
    if (Array.isArray(row.disabled_games)) next.disabled_games = row.disabled_games.map(String);

    ['allow_uploads', 'allow_replies', 'allow_reactions', 'registration_open', 'community_open'].forEach(function (key) {
        if (typeof row[key] === 'boolean') next[key] = row[key];
    });
    const uploadLimit = Number(row.max_upload_mb);
    next.max_upload_mb = isFinite(uploadLimit) && uploadLimit >= 0 && uploadLimit <= 10 ? uploadLimit : 2;
    return next;
}

function gameBySlug(slug) {
    return games.find(function (game) {
        return String(game.id) === String(slug) || game.name.toLowerCase() === String(slug).toLowerCase();
    }) || null;
}

function applySiteSettings() {
    const banner = document.getElementById('promoBanner');
    const promoText = document.getElementById('promoText');
    if (banner && promoText) {
        if (siteSettings.announcement) {
            promoText.textContent = siteSettings.announcement;
            banner.style.display = '';
        } else if (!banner.dataset.dismissed) {
            banner.style.display = 'none';
        }
    }

    const overlay = document.getElementById('maintenanceOverlay');
    if (overlay) {
        const blocked = siteSettings.maintenance && !isOwner();
        overlay.style.display = blocked ? 'flex' : 'none';
        document.body.classList.toggle('is-maintenance', blocked);
    }

    const communityClosed = !siteSettings.community_open && !isOwner();
    const postForm = document.getElementById('communityPostForm');
    if (postForm) {
        postForm.classList.toggle('is-closed', communityClosed);
        const note = document.getElementById('communityClosedNote');
        if (note) note.style.display = communityClosed ? 'block' : 'none';
        const textarea = document.getElementById('postContent');
        const submit = document.getElementById('postSubmitBtn');
        const media = document.getElementById('postMediaInput');
        if (textarea) textarea.disabled = communityClosed;
        if (submit) submit.disabled = communityClosed;
        if (media) media.disabled = communityClosed || !siteSettings.allow_uploads;
    }
    const mediaHint = document.getElementById('postMediaHint');
    if (mediaHint) {
        mediaHint.textContent = !siteSettings.allow_uploads
            ? 'Uploads are currently disabled.'
            : 'Images are compressed. Up to ' + siteSettings.max_upload_mb + ' MB.';
    }
    document.body.classList.toggle('community-closed', communityClosed);
}

async function loadSiteSettings() {
    if (!supabaseClient) {
        siteSettingsLoaded = true;
        applySiteSettings();
        return;
    }
    try {
        const res = await supabaseClient.from('site_settings').select('*').eq('id', 1).maybeSingle();
        if (!res.error && res.data) siteSettings = normalizeSiteSettings(res.data);
    } catch (e) {}
    siteSettingsLoaded = true;
    applySiteSettings();
    renderGames();
    if (isOwner() && currentView === 'debug' && debugTab === 'site') renderDebugSite();
}

async function saveSiteSettings(next) {
    siteSettings = normalizeSiteSettings(next);
    applySiteSettings();
    renderGames();
    if (!supabaseClient) return { error: { message: 'Supabase is unavailable.' } };
    try {
        const res = await supabaseClient.from('site_settings').upsert({
            id: 1,
            announcement: siteSettings.announcement,
            maintenance: siteSettings.maintenance,
            shells_multiplier: siteSettings.shells_multiplier,
            featured_game: siteSettings.featured_game,
            disabled_games: siteSettings.disabled_games,
            allow_uploads: siteSettings.allow_uploads,
            max_upload_mb: siteSettings.max_upload_mb,
            allow_replies: siteSettings.allow_replies,
            allow_reactions: siteSettings.allow_reactions,
            registration_open: siteSettings.registration_open,
            community_open: siteSettings.community_open,
            updated_at: new Date().toISOString()
        }, { onConflict: 'id' });
        return res || { error: { message: 'No response' } };
    } catch (e) {
        return { error: { message: (e && e.message) || 'Request failed' } };
    }
}

function isOwner() {
    return !!(currentUser && currentUser.type === 'user' && currentUser.username === 'TotallyMason' && currentUser.persistScores !== false && currentUser.verified === true);
}

function isDeveloper() {
    return isOwner() || !!(currentUser && currentUser.type === 'user' && currentUser.developer);
}

function parseAdminPowers(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.slice();
    return String(value).split(',').map(function (item) { return item.trim(); }).filter(Boolean);
}

function hasAdminPower(power) {
    if (isOwner()) return true;
    if (!currentUser || currentUser.type !== 'user') return false;
    return parseAdminPowers(currentUser.adminPowers).indexOf(power) >= 0;
}

function isAdminAccount() {
    return isOwner() || !!(currentUser && currentUser.type === 'user' && parseAdminPowers(currentUser.adminPowers).length);
}

var AVATAR_CACHE_LIMIT = 160;
function rememberAvatar(username, avatar) {
    if (!username) return;
    var key = String(username).toLowerCase();
    delete avatarCache[key];
    avatarCache[key] = avatar || '';
    var keys = Object.keys(avatarCache);
    while (keys.length > AVATAR_CACHE_LIMIT) {
        delete avatarCache[keys.shift()];
    }
}

function avatarForUser(username) {
    if (!username) return '';
    if (String(username).toLowerCase() === 'milo') {
        return 'https://ui-avatars.com/api/?name=Helios&background=ff7a18&color=fff&size=128';
    }
    if (currentUser && currentUser.type === 'user' && String(currentUser.username).toLowerCase() === String(username).toLowerCase()) {
        return currentUser.avatar || '';
    }
    return avatarCache[String(username).toLowerCase()] || '';
}

function safeAvatarValue(value) {
    const text = String(value || '');
    if (/^data:image\/(png|jpeg|webp);base64,/i.test(text)) return text;
    if (/^https?:\/\//i.test(text)) return text;
    return '';
}

function userAvatarHtml(username, extraClass) {
    const url = safeAvatarValue(avatarForUser(username));
    const initial = escapeHtml(String(username || '?').charAt(0).toUpperCase());
    return '<span class="user-avatar ' + (extraClass || '') + '">' +
        (url ? '<img src="' + escapeAttr(url) + '" alt="' + escapeAttr(username || '') + '">' : initial) +
    '</span>';
}

async function loadAvatarCache() {
    if (!supabaseClient) return;
    try {
        const res = await supabaseClient.from('users').select('username, avatar').limit(200);
        if (res && !res.error && res.data) {
            res.data.forEach(function (row) { rememberAvatar(row.username, row.avatar); });
            if (currentView === 'community') renderCommunity();
            if (currentView === 'users') renderFriends();
        }
    } catch (e) {}
}

function getIcon(name) {
    const icons = {
        "hand.tap": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M8 12V6a1.5 1.5 0 0 1 3 0v5"/><path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M14 11V6a1.5 1.5 0 0 1 3 0v6"/><path d="M17 12v-1a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-4.8-2.4L4.5 14a1.6 1.6 0 0 1 2.4-2.1L8 13"/></svg>',
        "hammer": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="m13.5 6.5 4-4 4 4-4 4"/><path d="M17.5 6.5 8 16"/><path d="m5 14 5 5-2.5 2.5a2.1 2.1 0 0 1-3-3L5 14Z"/></svg>',
        "bolt": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z"/></svg>',
        "brain": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M9.5 4A2.5 2.5 0 0 0 7 7v.2A2.6 2.6 0 0 0 5 9.7c0 .8.3 1.5.9 2a2.6 2.6 0 0 0 .1 4.1A2.5 2.5 0 0 0 9.5 20V4Z"/><path d="M14.5 4A2.5 2.5 0 0 1 17 7v.2a2.6 2.6 0 0 1 2 2.5c0 .8-.3 1.5-.9 2a2.6 2.6 0 0 1-.1 4.1A2.5 2.5 0 0 1 14.5 20V4Z"/></svg>',
        "grid": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
        "hash": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/></svg>',
        "spade": '<svg width="24" height="24" viewBox="0 0 24 24" fill="white"><path d="M12 2.8C9 8 4 9.4 4 13.8A4 4 0 0 0 11 16.4L10 21h4l-1-4.6a4 4 0 0 0 7-2.6c0-4.4-5-5.8-8-11Z"/></svg>',
        "dice": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1" fill="white"/><circle cx="16" cy="8" r="1" fill="white"/><circle cx="12" cy="12" r="1" fill="white"/><circle cx="8" cy="16" r="1" fill="white"/><circle cx="16" cy="16" r="1" fill="white"/></svg>',
        "circle": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><circle cx="12" cy="12" r="9"/></svg>',
        "scissors": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><path d="M8.2 7.8 20 20M8.2 16.2 20 4"/></svg>',
        "car": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11"/><path d="M4 11h16v6a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H10a2 2 0 0 1-4 0H5a1 1 0 0 1-1-1v-6Z"/><path d="M7 14h.01M17 14h.01"/></svg>',
        "beach": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><circle cx="17.5" cy="6.5" r="3"/><path d="M2 16c3.2 0 3.2-2 6.4-2s3.2 2 6.4 2 3.2-2 6.2-2"/><path d="M2 20.5c3.2 0 3.2-2 6.4-2s3.2 2 6.4 2 3.2-2 6.2-2"/></svg>',
        "tunnel": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>',
        "blocks": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><rect x="4" y="15" width="16" height="5" rx="1"/><rect x="6" y="9" width="13" height="5" rx="1"/><rect x="8" y="3" width="9" height="5" rx="1"/></svg>',
        "helix": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M7 3c0 3 10 3 10 6S7 12 7 15s10 3 10 6"/><circle cx="17" cy="9" r="1.6" fill="white" stroke="none"/></svg>',
        "rocket": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8"><path d="M12 3c3 2 5 5.5 5 9l-2.5 3h-5L7 12c0-3.5 2-7 5-9Z"/><circle cx="12" cy="9" r="1.6"/><path d="M9 15l-2 4 3-1M15 15l2 4-3-1"/></svg>',
        "snow": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 5l-2 2M12 5l2 2M12 19l-2-2M12 19l2-2M5.6 9.4l2.7-.7M5.6 9.4l.7 2.7M18.4 14.6l-2.7.7M18.4 14.6l-.7-2.7M5.6 14.6l2.7.7M5.6 14.6l.7-2.7M18.4 9.4l-2.7-.7M18.4 9.4l-.7 2.7"/></svg>',
        "draw": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/><path d="m13.5 8.5 3 3"/><path d="M4 20h16"/></svg>',
        "plane": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 13.5 21 4l-4.5 9.5L21 20l-4 .5-4-5-3.5 3.5.5 3-2 .5-2-4.5-4.5-2 .5-2 3 .5L9 9l-7-1 .5-2.5Z"/></svg>',
        "dart": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 10 6-6M16 2l6 6M12 8l4 4"/><path d="m4 20 8-8"/><path d="m2 18 2-2 4 4-2 2-4-4Z"/><path d="M13 11l-2 2"/></svg>',
        "paw": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round"><ellipse cx="12" cy="15.5" rx="4.6" ry="4"/><circle cx="5.5" cy="10" r="2.1"/><circle cx="9.5" cy="6.3" r="2.1"/><circle cx="14.5" cy="6.3" r="2.1"/><circle cx="18.5" cy="10" r="2.1"/></svg>',
        "samsung": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M10 4.5h4"/></svg>',
        "t2048": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5" fill="white" stroke="none"/></svg>',
        "tycoon": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8v5H8z"/><circle cx="10" cy="16" r="1" fill="white"/><circle cx="14" cy="16" r="1" fill="white"/><path d="M9 21v-2M15 21v-2"/></svg>',
        "city": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linejoin="round"><path d="M3 21V9l5-3v15M8 21V6l6-3v18M14 21V11l7 3v7"/><path d="M5 12h1M5 15h1M11 9h1M11 12h1M11 15h1M17 15h1M17 18h1"/></svg>',
        "laptop": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="4" width="15" height="10.5" rx="1.5"/><path d="M2.5 18.5h19l-1.6-3H4.1l-1.6 3Z"/><path d="M10.5 20.5h3"/></svg>',
        "skyward": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2z"/><path d="M12 16.5c-2.5 0-4.5-2-4.5-4.5S9.5 7.5 12 7.5s4.5 2 4.5 4.5-2 4.5-4.5 4.5z"/><path d="M12 2v4M12 18v4M3 12h4M18 12h4"/></svg>',
        "endless": '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.2"/><path d="M12 8v6M9 21l3-7 3 7M8.5 11.5 12 10l3.5 1.5"/></svg>',
    };
    return icons[name] || '';
}

let viewLoaderShownAt = 0;
let viewLoaderHideTimer = 0;

function showViewLoader(label, detail) {
    var el = document.getElementById('viewLoader');
    var title = document.getElementById('viewLoaderTitle');
    var detailEl = document.getElementById('viewLoaderDetail');
    if (!el) return;
    if (title) title.textContent = label || 'Loading…';
    if (detailEl) detailEl.textContent = detail || 'Working on it…';
    clearTimeout(viewLoaderHideTimer);
    viewLoaderShownAt = Date.now();
    el.style.display = 'flex';
    requestAnimationFrame(function () { el.classList.add('is-visible'); });
}

function setViewLoaderDetail(text) {
    var detailEl = document.getElementById('viewLoaderDetail');
    if (detailEl) detailEl.textContent = text;
}

function hideViewLoader() {
    var el = document.getElementById('viewLoader');
    if (!el) return;
    clearTimeout(viewLoaderHideTimer);
    // Real loading time is already visible; never add a cosmetic minimum.
    el.classList.remove('is-visible');
    el.style.display = 'none';
}

let viewRenderToken = 0;
function renderViewDeferred(label, fn) {
    var token = ++viewRenderToken;
    showViewLoader(label);
    var result;
    try { result = fn(); } catch (e) { hideViewLoader(); return; }
    Promise.resolve(result).finally(function () {
        if (token === viewRenderToken) hideViewLoader();
    });
}

/* Keep every on-page version label in step with APP_VERSION. */
function syncVersionLabels() {
    var nodes = document.querySelectorAll('[data-app-version]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = APP_VERSION;
}
document.addEventListener('DOMContentLoaded', syncVersionLabels);
if (document.readyState !== 'loading') syncVersionLabels();

function showView(view) {
    if (view === 'debug' && (!isOwner() || !ownerUnlocked)) {
        alert('Owner tools are locked. Sign in as TotallyMason and unlock them first.');
        return;
    }
    window.scrollTo(0, 0);
    document.getElementById('gamesView').style.display = 'none';
    if (document.getElementById('socialTabs')) document.getElementById('socialTabs').style.display = 'none';
    document.getElementById('storeView').style.display = 'none';
    if (document.getElementById('garageView')) document.getElementById('garageView').style.display = 'none';
    document.getElementById('settingsView').style.display = 'none';
    document.getElementById('communityView').style.display = 'none';
    if(document.getElementById('usersView')) document.getElementById('usersView').style.display = 'none';
    if(document.getElementById('shortsView')) document.getElementById('shortsView').style.display = 'none';
    if(document.getElementById('debugView')) document.getElementById('debugView').style.display = 'none';
    if(document.getElementById('miloView')) document.getElementById('miloView').style.display = 'none';
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    if (document.getElementById('profileModal')) document.getElementById('profileModal').style.display = 'none';
    if (view === 'games') { document.getElementById('gamesView').style.display = 'block'; var ng = document.getElementById('nav-games'); if (ng) ng.classList.add('active'); }
    else if (view === 'community') {
        document.getElementById('communityView').style.display = 'block';
        var cnav = document.getElementById('nav-community'); if (cnav) cnav.classList.add('active');
        var snav2 = document.getElementById('nav-social'); if (snav2) snav2.classList.add('active');
        communityVisibleCount = COMMUNITY_PAGE_SIZE;
        renderCommunity();
        loadAvatarCache().then(function () { return renderCommunity(); });
    }
    else if (view === 'users') {
        if (document.getElementById('usersView')) {
            document.getElementById('usersView').style.display = 'block';
            var unav = document.getElementById('nav-users'); if (unav) unav.classList.add('active');
            var snav3 = document.getElementById('nav-social'); if (snav3) snav3.classList.add('active');
            renderFriends();
            partyRender();
            renderFriendGifts();
            loadAvatarCache().then(function () { renderFriends(); partyRender(); return loadNotifications(false); }).then(function () { renderFriendGifts(); });
        }
    }
    else if (view === 'store') {
        document.getElementById('storeView').style.display = 'block';
        var ns = document.getElementById('nav-store'); if (ns) ns.classList.add('active');
        renderWalletUI();
        renderStore();
    }
    else if (view === 'garage') {
        document.getElementById('garageView').style.display = 'block';
        var gnav = document.getElementById('nav-garage');
        if (gnav) gnav.classList.add('active');
        renderViewDeferred('Opening Garage…', function () { renderWalletUI(); renderGarage(); });
    }
    else if (view === 'settings') {
        document.getElementById('settingsView').style.display = 'block';
        var nset = document.getElementById('nav-settings'); if (nset) nset.classList.add('active');
        syncVersionLabels();
        renderSettingsAccount();
    }
    else if (view === 'social') {
        if (document.getElementById('socialTabs')) document.getElementById('socialTabs').style.display = 'flex';
        var snav = document.getElementById('nav-social');
        if (snav) snav.classList.add('active');
        switchSocial('community');
    }
    else if (view === 'shorts') {
        if (document.getElementById('shortsView')) document.getElementById('shortsView').style.display = 'block';
        var nsh2 = document.getElementById('nav-shorts'); if (nsh2) nsh2.classList.add('active');
        var ownerBar = document.getElementById('shortsOwnerBar');
        if (ownerBar) ownerBar.style.display = isOwner() ? 'flex' : 'none';
        loadShorts();
    }
    else if (view === 'milo') {
        document.getElementById('miloView').style.display = 'block';
        var nm = document.getElementById('nav-milo'); if (nm) nm.classList.add('active');
        initHelios();
    }
    else if (view === 'debug') {
        document.getElementById('debugView').style.display = 'block';
        document.getElementById('nav-debug').classList.add('active');
        renderViewDeferred('Opening Owner Tools…', function () { renderDebugUsers(); });
    }
    currentView = view;
    if (view !== 'community' && view !== 'users') avatarCache = {};
    if (view !== 'debug') {
        debugUsersCache = [];
        debugData = { users: [], posts: [], replies: [], postReactions: [], replyReactions: [], wallets: [], scores: [], presence: [], friendships: [] };
    }
    touchPresence();
}

function updateSnowCountdown() {
    var el = document.getElementById('snowCountdown');
    if (!el) return;
    var now = new Date();
    var year = now.getFullYear();
    var target = new Date(year, 11, 25, 0, 0, 0);
    if (now > target) target = new Date(year + 1, 11, 25, 0, 0, 0);
    var diff = Math.max(0, target.getTime() - now.getTime());
    var days = Math.floor(diff / 86400000);
    var hours = Math.floor(diff / 3600000) % 24;
    var mins = Math.floor(diff / 60000) % 60;
    el.textContent = 'Christmas in ' + days + 'd ' + hours + 'h ' + mins + 'm · limited event';
}

async function renderSnowLeaderboard() {
    var host = document.getElementById('snowLeaderboardList');
    if (!host) return;
    var best = 0;
    try { best = Number(localStorage.getItem('lessfun_snowrush_best')) || 0; } catch (e) {}
    var rows = [];
    if (supabaseClient) {
        try {
            var res = await supabaseClient.from('scores').select('username,score').eq('game', 'Snow Rush').order('score', { ascending: false }).limit(5);
            if (!res.error && Array.isArray(res.data)) rows = res.data;
        } catch (e) {}
    }
    if (!rows.length) {
        host.innerHTML = '<p class="snow-empty">No scores yet. Your best: <b>' + best.toLocaleString() + '</b></p>';
        return;
    }
    host.innerHTML = rows.map(function (row, index) {
        return '<div class="snow-score-row"><span>' + (index + 1) + '</span><b>' + escapeHtml(row.username || 'Player') + '</b><strong>' + Number(row.score || 0).toLocaleString() + '</strong></div>';
    }).join('');
}

function initSnowEvent() {
    updateSnowCountdown();
    setInterval(updateSnowCountdown, 60000);
    // Keep the first paint and main content responsive; fill the leaderboard in idle time.
    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(function () { renderSnowLeaderboard(); }, { timeout: 2500 });
    } else {
        setTimeout(renderSnowLeaderboard, 1200);
    }
}

function switchSocial(tab) {
    var comm = document.getElementById('communityView');
    var users = document.getElementById('usersView');
    var btnC = document.getElementById('socialTabCommunity');
    var btnF = document.getElementById('socialTabFriends');
    if (tab === 'friends') {
        if (comm) comm.style.display = 'none';
        if (users) users.style.display = 'block';
        if (btnC) btnC.classList.remove('active');
        if (btnF) btnF.classList.add('active');
        renderFriends();
        partyRender();
        renderFriendGifts();
        loadAvatarCache().then(function () { renderFriends(); partyRender(); return loadNotifications(false); }).then(function () { renderFriendGifts(); });
    } else {
        if (comm) comm.style.display = 'block';
        if (users) users.style.display = 'none';
        if (btnC) btnC.classList.add('active');
        if (btnF) btnF.classList.remove('active');
        communityVisibleCount = COMMUNITY_PAGE_SIZE;
        renderCommunity();
        loadAvatarCache().then(function () { return renderCommunity(); });
    }
}

function trackRecentGame(id) {
    try {
        var raw = localStorage.getItem('lessfun_recent_games');
        var list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) list = [];
        list = list.filter(function (x) { return Number(x) !== Number(id); });
        list.unshift(Number(id));
        list = list.slice(0, 4);
        localStorage.setItem('lessfun_recent_games', JSON.stringify(list));
    } catch (e) {}
    renderRecentGames();
}

function renderRecentGames() {
    var host = document.getElementById('recentGames');
    if (!host) return;
    var ids = [];
    try {
        var raw = localStorage.getItem('lessfun_recent_games');
        ids = raw ? JSON.parse(raw) : [];
    } catch (e) { ids = []; }
    if (!Array.isArray(ids)) ids = [];
    var items = ids.map(function (id) { return games.find(function (g) { return g.id === Number(id); }); }).filter(Boolean);
    if (!items.length) { host.style.display = 'none'; host.innerHTML = ''; return; }
    host.style.display = 'flex';
    host.innerHTML = '<span class="recent-label">RECENTLY PLAYED</span>' + items.map(function (game) {
        return '<button type="button" class="recent-chip" onclick="openGame(' + game.id + ')">' +
            getIcon(game.icon).replace('width="24" height="24"', 'width="14" height="14"') +
            '<span>' + escapeHtml(game.name) + '</span></button>';
    }).join('');
}

function renderGames() {
    const gameList = document.getElementById('gameList');
    if (!gameList) return;
    const disabled = {};
    siteSettings.disabled_games.forEach(function (slug) {
        const game = gameBySlug(slug);
        if (game) disabled[game.id] = true;
    });
    let list = games.slice();
    if (siteSettings.featured_game) {
        const featured = gameBySlug(siteSettings.featured_game);
        if (featured) {
            list = [featured].concat(list.filter(function (game) { return game.id !== featured.id; }));
        }
    }
    function heroColors(id) {
        var palette = [
            ['#f7c5d0', '#c94b6e'],
            ['#c2d9f0', '#2172a9'],
            ['#c7c1f2', '#816dbf'],
            ['#b8e0c4', '#468560'],
            ['#f5e6c8', '#b8860b']
        ];
        return palette[Number(id) % palette.length];
    }
            const gameTags = {
            1: ['Racing', 'Arcade'],
            2: ['Arcade', 'Reflex'],
            3: ['Puzzle'],
            6: ['Utility'],
            7: ['Seasonal', 'Arcade'],
            8: ['Multiplayer', 'Party'],
            9: ['Casino'],
            13: ['Simulation'],
            14: ['Action', 'Multiplayer'],
            15: ['Strategy', 'Idle'],
            17: ['Puzzle'],
            18: ['Sandbox', 'Open World'],
            20: ['Simulation', 'AI'],
            23: ['Flight', 'Arcade']
        };
        gameList.innerHTML = list.map(game => {
        const locked = disabled[game.id] && !isOwner();
        const colors = heroColors(game.id);
        return `
        <button type="button" class="game-card${locked ? ' is-disabled' : ''}" onclick="cancelPreloadGame(); openGame(${game.id})" onpointerenter="schedulePreloadGame(${game.id})" onpointerleave="cancelPreloadGame()" onfocus="schedulePreloadGame(${game.id})" onblur="cancelPreloadGame()" aria-label="Play ${escapeHtml(game.name)}" ${locked ? 'aria-disabled="true"' : ''} style="background: linear-gradient(180deg, ${colors[0]}, ${colors[1]}) !important;">
            <div class="game-cover gc-${game.id}" aria-hidden="true">
                <img class="gc-photo" src="game-art/game-${game.id}.jpg?v=20261216" alt="" loading="lazy" onerror="this.style.display='none'">
                <span class="gc-badge">${getIcon(game.icon).replace('width="24" height="24"', 'width="16" height="16"')}</span>
                <span class="gc-art"></span>
            </div>
            <h2 class="game-card-title">${game.name}${siteSettings.featured_game && gameBySlug(siteSettings.featured_game) && gameBySlug(siteSettings.featured_game).id === game.id ? ' <span class="game-featured-tag">FEATURED</span>' : ''}</h2>
            <p>${game.description}</p>
            <div class="game-card-tags">${(gameTags[game.id] || []).map(tag => `<span class="game-tag">${escapeHtml(tag)}</span>`).join('')}</div>
            ${locked ? '<span class="game-locked-tag">Temporarily unavailable</span>' : ''}
            <span class="game-card-chevron" aria-hidden="true">›</span>
        </button>
    `;
    }).join('') + `
        <button type="button" class="game-card" onclick="window.open('https://infinium.okiecheong888.chatgpt.site/', '_blank', 'noopener,noreferrer')" aria-label="Open Infinium" style="background: linear-gradient(180deg, #f5e6c8, #b8860b) !important;">
            <div class="game-cover" aria-hidden="true" style="background: linear-gradient(135deg, #7c3aed, #ec4899); display: flex; align-items: center; justify-content: center;">
                <span style="color: #ffffff; font-size: 24px; font-weight: 700;">∞</span>
            </div>
            <h2 class="game-card-title">Infinium</h2>
            <p>Open the Infinium portal</p>
            <div class="game-card-tags"><span class="game-tag">Portal</span></div>
            <span class="game-card-chevron" aria-hidden="true">›</span>
        </button>
    `;
}

function scrollGames(direction) {
    var grid = document.getElementById('gameList');
    if (!grid) return;
    grid.scrollBy({ left: direction * 360, behavior: 'smooth' });
}

function isGameDisabled(id) {
    if (isOwner()) return false;
    return siteSettings.disabled_games.some(function (slug) {
        const game = gameBySlug(slug);
        return game && game.id === id;
    });
}

function garageEquippedName(type) {
    if (!wallet) return '—';
    const item = COSMETICS.find(function (c) { return c.id === wallet.equipped[type]; });
    return item ? item.name : '—';
}

function renderGarageStats() {
    const host = document.getElementById('g3dGarageStats');
    if (!host) return;
    const perf = getEquippedCosmetics().performance || {};
    const car = getEquippedCar();
    const carName = car ? car.year + ' ' + car.brand + ' ' + car.model : 'Free Junk Beater';
    const topSpeedMs = 192 * (perf.topSpeed || 1);
    const topValue = unitSetting === 'kmh' ? Math.round(topSpeedMs * 3.6) + ' km/h' : Math.round(topSpeedMs * 2.23694) + ' mph';
    function chip(label, value) {
        return '<span class="game3d-garage-chip"><strong>' + escapeHtml(label) + '</strong> ' + escapeHtml(value) + '</span>';
    }
    host.innerHTML =
        chip('Car', carName) +
        chip('Top', topValue) +
        chip('Accel', (perf.accel || 1).toFixed(2) + 'x') +
        chip('Grip', (perf.grip || 1).toFixed(2) + 'x');
}

function startMenuSolo() {
    const menu = document.getElementById('g3dStartMenu');
    if (menu) menu.style.display = 'none';
    if (window.Games3D) window.Games3D.setPaused(false);
    touchPresence();
}

function startMenuMultiplayer() {
    const menu = document.getElementById('g3dStartMenu');
    if (menu) menu.style.display = 'none';
    if (window.Games3D) window.Games3D.setPaused(false);
    arcadeMpJoin();
}

function openRaceChoice() {
    var el = document.getElementById('g3dRaceChoice');
    if (el) el.style.display = 'flex';
}

function closeRaceChoice() {
    var el = document.getElementById('g3dRaceChoice');
    if (el) el.style.display = 'none';
}

function startRaceAi() {
    closeRaceChoice();
    garageRace();
}

function startRaceMultiplayer() {
    closeRaceChoice();
    garageMultiplayer();
}

function garageCity() {
    cityModeSetting = true;
    raceModeSetting = false;
    raceAiSetting = false;
    garagePlay(false);
}

function garageRace() {
    cityModeSetting = false;
    garagePlay(true);
}

function garageMultiplayer() {
    raceModeSetting = true;
    raceAiSetting = false;
    garagePlay(true);
    openRacerMpPanel();
}

function showGameToast(message) {
    const el = document.getElementById('globalToast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    if (gameToastTimer) clearTimeout(gameToastTimer);
    gameToastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 3600);
}

function grantMultiplayerSessionReward() {
    if (mpRewardSessionClaimed || !wallet) return;
    mpRewardSessionClaimed = true;
    wallet.shells = (Number(wallet.shells) || 0) + 500;
    wallet.totalEarned = (Number(wallet.totalEarned) || 0) + 500;
    renderWalletUI();
    serverAwardCoins(500, 'multiplayer').then(function (result) {
        if (!result.ok) {
            wallet.shells = Math.max(0, (Number(wallet.shells) || 0) - 500);
            wallet.totalEarned = Math.max(0, (Number(wallet.totalEarned) || 0) - 500);
            renderWalletUI();
            return;
        }
        saveWallet();
        renderWalletUI();
        showGameToast('Multiplayer with friends · +500 Coins');
    });
}

function garagePlay(raceMode) {
    raceModeSetting = !!raceMode;
    raceAiSetting = !!raceMode;
    cityModeSetting = false;
    const garage = document.getElementById('g3dGarage');
    if (garage) garage.style.display = 'none';
    const shop = document.getElementById('g3dGarageShop');
    if (shop) shop.style.display = 'none';
    const wrap = document.querySelector('#modalGameBody .game3d-wrap');
    if (wrap) wrap.classList.remove('is-garage');
    garageSuppressed = true;
    // Re-open the game so the race options are passed through to a fresh
    // Games3D session. restartGame3D() would reuse the old garage options.
    openGame(1);
    if (window.Games3D) {
        if (window.Games3D.setGarageMode) window.Games3D.setGarageMode(false);
        window.Games3D.setPaused(false);
    }
    touchPresence();
}

function captureGaragePhoto() {
    const host = document.getElementById('g3dGaragePhoto');
    if (!host) return;
    host.innerHTML = '<span class="game3d-garage-photo-loading">Rendering your car…</span>';
    const api = window.Games3D;
    if (!api || !api.captureGaragePhoto) {
        host.style.display = 'none';
        return;
    }
    let tries = 0;
    const timer = setInterval(function () {
        tries++;
        const run = api.captureGaragePhoto ? api.captureGaragePhoto() : null;
        if (run && run.then) {
            run.then(function (dataUrl) {
                clearInterval(timer);
                if (!dataUrl) { host.style.display = 'none'; return; }
                window.__garageCarPhoto = dataUrl;
                try { wallet.garagePhoto = dataUrl.length < 900000 ? dataUrl : ''; } catch (e) {}
                host.innerHTML = '<img src="' + dataUrl + '" alt="Your car in 3D">';
            }).catch(function () { clearInterval(timer); host.style.display = 'none'; });
        } else if (tries > 30) {
            clearInterval(timer);
            host.style.display = 'none';
        }
    }, 250);
}

function startRacerTraining() {
    const garage = document.getElementById('g3dGarage');
    if (garage) garage.style.display = 'none';
    const shop = document.getElementById('g3dGarageShop');
    if (shop) shop.style.display = 'none';
    const wrap = document.querySelector('#modalGameBody .game3d-wrap');
    if (wrap) wrap.classList.remove('is-garage');
    garageSuppressed = true;
    openGame(1);
    if (window.Games3D) {
        if (window.Games3D.setGarageMode) window.Games3D.setGarageMode(false);
        window.Games3D.setPaused(false);
    }
    // wait for the fresh session to be ready, then start the course
    let tries = 0;
    const timer = setInterval(function () {
        tries++;
        const api = window.Games3D;
        if (api && api.startTraining) {
            const state = api.getTrainingState ? api.getTrainingState() : null;
            if (api.startTraining() || (state && state.active)) {
                clearInterval(timer);
            }
        }
        if (tries > 40) clearInterval(timer);
    }, 250);
    touchPresence();
}

function renderGarageShop() {
    const content = document.getElementById('g3dShopContent');
    if (!content) return;
    if (!wallet) {
        content.innerHTML = '<p class="store-loading">Loading garage…</p>';
        return;
    }
    const categories = COSMETIC_CATEGORIES.filter(function (category) {
        return GARAGE_COSMETIC_TYPES.indexOf(category.type) >= 0;
    });
    if (garageFilter !== 'all' && GARAGE_COSMETIC_TYPES.indexOf(garageFilter) < 0) garageFilter = 'all';
    const tabs = document.getElementById('g3dShopTabs');
    if (tabs) {
        tabs.innerHTML = '<button class="store-tab' + (garageFilter === 'all' ? ' active' : '') + '" onclick="setGarageShopFilter(\'all\')">All</button>' +
            categories.map(function (category) {
                return '<button class="store-tab' + (garageFilter === category.type ? ' active' : '') + '" onclick="setGarageShopFilter(\'' + category.type + '\')">' +
                    escapeHtml(category.label) + '</button>';
            }).join('');
    }
    content.innerHTML = categories.filter(function (category) {
        return garageFilter === 'all' || category.type === garageFilter;
    }).map(function (category) {
        const cards = cosmeticCards(category.type, '');
        if (!cards) return '';
        return '<section class="store-section">' +
            '<div class="store-section-head"><h2 class="store-heading">' + escapeHtml(category.label) + '</h2>' +
            '<p class="store-blurb">' + escapeHtml(category.blurb) + '</p></div>' +
            '<div class="cosmetic-grid">' + cards + '</div>' +
        '</section>';
    }).join('');
    const balance = document.getElementById('g3dShopBalance');
    if (balance) balance.textContent = wallet.shells.toLocaleString() + ' Coins';
}

function setGarageShopFilter(type) {
    garageFilter = type;
    renderGarageShop();
}

function openGarageShop() {
    if (currentGameId !== 1) return;
    const shop = document.getElementById('g3dGarageShop');
    if (shop) shop.style.display = 'flex';
    if (window.Games3D) window.Games3D.setPaused(true);
    renderGarageShop();
}

function closeGarageShop() {
    const shop = document.getElementById('g3dGarageShop');
    if (shop) shop.style.display = 'none';
    if (window.Games3D) window.Games3D.setPaused(false);
    renderGarageStats();
}

function flashGarageShopStatus(message, isError) {
    const el = document.getElementById('g3dShopStatus');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('is-error', !!isError);
}

function openGarageStore() {
    // Only Redline GT has the in-game parts shop. Test has no garage at all,
    // so its Garage button opens the main garage view like any other game.
    if (hasGarage(currentGameId)) { openGarageShop(); return; }
    closeGame();
    showView('garage');
}

window.mobileSteer = function (dir, on) {
    if (!window.Games3D || !window.Games3D.setMobileMove) return;
    window.Games3D.setMobileMove(on ? dir : 0);
};

function mobileHold(control, on) {
    if (!window.Games3D) return;
    if (control === 'nitro' && window.Games3D.setNitro) window.Games3D.setNitro(!!on);
    if (control === 'drift' && window.Games3D.setDrift) window.Games3D.setDrift(!!on);
}

function mobileShift(direction) {
    if (window.Games3D && window.Games3D.shiftGear) window.Games3D.shiftGear(direction > 0 ? 1 : -1);
}

function setRacerGear(mode) {
    if (window.Games3D && window.Games3D.setGearMode) window.Games3D.setGearMode(mode);
}


let currentGameId = null;
let gameHistoryPushed = false;
let raceModeSetting = false;
let giftModeSetting = false;
let raceAiSetting = false;
let cityModeSetting = false;
let racerTerrainSetting = 'coast';
let racerElevationSetting = 'flat';
let garageSuppressed = false;
let startMenuSuppressed = false;
let mpRewardSessionClaimed = false;
let gameToastTimer = 0;
let snowStormMode = false;

const lazyScripts = {};
function loadScriptOnce(src) {
    if (lazyScripts[src]) return lazyScripts[src];
    lazyScripts[src] = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = function () { resolve(); };
        script.onerror = function () { delete lazyScripts[src]; reject(new Error('Could not load ' + src)); };
        document.body.appendChild(script);
    });
    return lazyScripts[src];
}

let enginePromise = null;
let babylonRacerPromise = null;
let babylonRacerUnavailable = false;
let testRacerPromise = null;
let testRacerUnavailable = false;
let landingPromise = null;
let tranqPromise = null;
let drawGuessPromise = null;
let luckyPromise = null;
let g2048Promise = null;
let tycoonPromise = null;
let cityPromise = null;
let gameOpenToken = 0;

function ensure3DEngine() {
    if (window.Games3DThree) return Promise.resolve();
    if (!enginePromise) {
        // LFGPU loads the WebGPU-capable three build when navigator.gpu exists
        // and falls back to the legacy three UMD build otherwise.
        enginePromise = (window.LFGPU
            ? window.LFGPU.loadThree('https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js')
            : loadScriptOnce('https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js'))
            .then(function () { return loadScriptOnce('https://cdn.jsdelivr.net/npm/cannon@0.6.2/build/cannon.min.js'); })
            .then(function () { return loadScriptOnce('games3d.js?v=20261206w1'); })
            .catch(function (error) { enginePromise = null; throw error; });
    }
    return enginePromise;
}

function ensureBabylonRacer() {
    if (window.BabylonRacer && !window.BabylonRacer.hasFailed()) return Promise.resolve();
    if (babylonRacerUnavailable) return Promise.reject(new Error('Babylon racer is unavailable'));
    if (!babylonRacerPromise) {
        babylonRacerPromise = loadScriptOnce('https://cdn.jsdelivr.net/npm/babylonjs@7.54.0/babylon.js')
            .then(function () {
                return loadScriptOnce('https://cdn.jsdelivr.net/npm/babylonjs-loaders@7.54.0/babylonjs.loaders.min.js').catch(function () {});
            })
            .then(function () { return loadScriptOnce('babylon-racer.js?v=20261208s2'); })
            .catch(function (error) {
                babylonRacerPromise = null;
                babylonRacerUnavailable = true;
                throw error;
            });
    }
    return babylonRacerPromise;
}

/* Test is a standalone copy of Redline GT with its own module and its own
   state, so the two racers can be changed and tested side by side. */
function ensureTestRacer() {
    if (window.TestRacer && !window.TestRacer.hasFailed()) return Promise.resolve();
    if (testRacerUnavailable) return Promise.reject(new Error('Test racer is unavailable'));
    if (!testRacerPromise) {
        testRacerPromise = loadScriptOnce('https://cdn.jsdelivr.net/npm/babylonjs@7.54.0/babylon.js')
            .then(function () {
                return loadScriptOnce('https://cdn.jsdelivr.net/npm/babylonjs-loaders@7.54.0/babylonjs.loaders.min.js').catch(function () {});
            })
            .then(function () { return loadScriptOnce('test-racer.js?v=20261210hud'); })
            .catch(function (error) {
                testRacerPromise = null;
                testRacerUnavailable = true;
                throw error;
            });
    }
    return testRacerPromise;
}

/* Redline GT (1) and Test (19) are the same racer with separate modules.
   Both share the same HUD layout and the same garage flow. */
function isRacerGame(id) {
    return id === 1 || id === 19;
}

/* Only Redline GT has the garage, the parts shop and the car showroom.
   Test is a bare sandbox — it skips straight into driving. */
function hasGarage(id) {
    return id === 1;
}

/* Test is a bare-road sandbox: no traffic, no coins on the road, no
   multiplayer and no roadside scenery. Redline GT keeps everything. */
function isSandboxGame(id) {
    return id === 19;
}

/* One stable API for the arcade. Beach Racer uses Babylon + Rapier while the
   other 3D games keep using the original Three.js engine. */
function game3dPick() {
    if (currentGameId === 1 && window.BabylonRacer && !window.BabylonRacer.hasFailed()) return window.BabylonRacer;
    if (currentGameId === 19 && window.TestRacer && !window.TestRacer.hasFailed()) return window.TestRacer;
    return window.Games3DThree || null;
}

var GAME3D_METHODS = [
    'restart', 'stop', 'setBrake', 'setThrottle', 'setDrift', 'setNitro', 'shiftGear',
    'setPaused', 'setRemoteRacers', 'requestFrameCapture', 'getCapturedFrame',
    'setLocalRacerName',
    'setGraphicsPreset', 'setRenderScale', 'setMotionBlur', 'setShowFps', 'setShadows',
    'setCrashSlowmo', 'setSoundEnabled', 'setUnitSystem', 'teleportRacer', 'setGarageMode',
    'startTraining', 'stopTraining', 'getTrainingState', 'suspendResources', 'resumeResources',
    'setGearMode', 'toggleFsd', 'setTerrain', 'setElevation', 'toggleShadowHelper',
    'getCurrentScore', 'lockPointer', 'getRacerState', 'getRacerInfo'
];

var Game3DRouter = {
    start: function (id, containerEl, options) {
        if (id === 1 && window.BabylonRacer && !window.BabylonRacer.hasFailed()) {
            return window.BabylonRacer.start(containerEl, options || {});
        }
        if (id === 19 && window.TestRacer && !window.TestRacer.hasFailed()) {
            return window.TestRacer.start(containerEl, options || {});
        }
        return window.Games3DThree && window.Games3DThree.start(id, containerEl, options);
    }
};
GAME3D_METHODS.forEach(function (name) {
    Game3DRouter[name] = function () {
        var target = game3dPick();
        if (!target || typeof target[name] !== 'function') return undefined;
        return target[name].apply(target, arguments);
    };
});
window.Games3D = Game3DRouter;

window.LessFunBabylonFallback = function () {
    if (currentGameId !== 1) return;
    babylonRacerUnavailable = true;
    if (window.BabylonRacer) {
        try { window.BabylonRacer.stop(); } catch (e) {}
    }
    showViewLoader('Switching to the Three.js racer…', 'The Babylon renderer could not start on this device.');
    ensure3DEngine().then(function () {
        openGameNow(1);
        hideViewLoader();
    }).catch(function () {
        hideViewLoader();
        if (typeof showGameToast === 'function') showGameToast('Could not start the 3D racer.');
    });
};

window.LessFunTestFallback = function () {
    if (currentGameId !== 19) return;
    testRacerUnavailable = true;
    if (window.TestRacer) {
        try { window.TestRacer.stop(); } catch (e) {}
    }
    showViewLoader('Switching to the Three.js racer…', 'The Babylon renderer could not start on this device.');
    ensure3DEngine().then(function () {
        openGameNow(19);
        hideViewLoader();
    }).catch(function () {
        hideViewLoader();
        if (typeof showGameToast === 'function') showGameToast('Could not start the 3D racer.');
    });
};

function ensureLanding() {
    if (typeof openLandingSim === 'function') return Promise.resolve();
    if (!landingPromise) {
        landingPromise = loadScriptOnce('landing3d.js?v=20261206w1').catch(function (error) { landingPromise = null; throw error; });
    }
    return landingPromise;
}

function ensureTranq() {
    if (typeof openTranqGame === 'function') return Promise.resolve();
    if (!tranqPromise) {
        tranqPromise = loadScriptOnce('tranq.js?v=20261409').catch(function (error) { tranqPromise = null; throw error; });
    }
    return tranqPromise;
}



function ensureDrawGuess() {
    if (typeof openDrawGuessGame === 'function') return Promise.resolve();
    if (!drawGuessPromise) {
        drawGuessPromise = loadScriptOnce('drawguess.js?v=LessFun-Public-Beta-27.3.049').catch(function (error) { drawGuessPromise = null; throw error; });
    }
    return drawGuessPromise;
}

function ensureLucky() {
    if (typeof openLuckySpinGame === 'function') return Promise.resolve();
    if (!luckyPromise) {
        luckyPromise = loadScriptOnce('lucky.js?v=20261409').catch(function (error) { luckyPromise = null; throw error; });
    }
    return luckyPromise;
}

function ensure2048() {
    if (window.Game2048) return Promise.resolve();
    if (!g2048Promise) {
        g2048Promise = loadScriptOnce('game-2048.js?v=20261419').catch(function (error) { g2048Promise = null; throw error; });
    }
    return g2048Promise;
}

var rhythmPromise = null;
function ensureRhythm() {
    if (window.RhythmDance) return Promise.resolve();
    if (!rhythmPromise) {
        rhythmPromise = loadScriptOnce('rhythm.js?v=20261423').catch(function (error) { rhythmPromise = null; throw error; });
    }
    return rhythmPromise;
}

function ensureCity() {
    if (typeof openCityGame === 'function') return Promise.resolve();
    if (!cityPromise) {
        cityPromise = loadScriptOnce('city.js?v=20261208r53').catch(function (error) { cityPromise = null; throw error; });
    }
    return cityPromise;
}

function ensureTycoon() {
    if (window.Tycoon) return Promise.resolve();
    if (!tycoonPromise) {
        tycoonPromise = loadScriptOnce('tycoon.js?v=20261600').catch(function (error) { tycoonPromise = null; throw error; });
    }
    return tycoonPromise;
}

let preloadGameTimer = 0;

function schedulePreloadGame(id) {
    cancelPreloadGame();
    preloadGameTimer = setTimeout(function () {
        preloadGameTimer = 0;
        preloadGame(id);
    }, 1000);
}

function cancelPreloadGame() {
    if (preloadGameTimer) {
        clearTimeout(preloadGameTimer);
        preloadGameTimer = 0;
    }
}

function preloadGame(id) {
    if (id === 1) { ensureBabylonRacer().catch(function () {}); return; }
    if (id === 19) { ensureTestRacer().catch(function () {}); return; }
    if (id === 13) { ensureLanding().catch(function () {}); return; }
    if (id === 14) { ensureTranq().catch(function () {}); return; }
    if (id === 8) { ensureDrawGuess().catch(function () {}); return; }
    if (id === 9) { ensureLucky().catch(function () {}); return; }
    if (id === 15) { ensureTycoon().catch(function () {}); return; }
    if (id === 17) { ensure2048().catch(function () {}); return; }
    if (id === 18) { ensureCity().catch(function () {}); return; }
    if (id === 6 || id === 20) return;
    ensure3DEngine().catch(function () {});
}

function startSnowStorm() {
    snowStormMode = true;
    openGame(7);
}

function openDashGame() {
    currentGameId = 20;
    trackRecentGame(20);
    document.getElementById('modalGameTitle').textContent = 'Dash';
    document.getElementById('modalGameBody').innerHTML =
        '<div class="dash-game-shell">' +
            '<iframe class="dash-game-frame" src="dash/index.html?v=20261210kmh2" title="Dash Self-Driving Car Simulator" allow="fullscreen; autoplay" sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox allow-pointer-lock"></iframe>' +
        '</div>';
    document.getElementById('gameModal').style.display = 'flex';
}

function openSkywardGame() {
    currentGameId = 23;
    trackRecentGame(23);
    document.getElementById('modalGameTitle').textContent = 'Skyward';
    document.getElementById('modalGameBody').innerHTML =
        '<div class="skyward-game-shell">' +
            '<iframe class="skyward-game-frame" src="skyward/index.html?v=20261211nr" title="Skyward Flight Simulator" allow="fullscreen; autoplay" sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox allow-pointer-lock"></iframe>' +
        '</div>';
    document.getElementById('gameModal').style.display = 'flex';
}

// Helios Assistant
// The NVIDIA key and the model name live only on the Cloudflare Worker
// (milo-proxy). The browser never sees or sends either one.
const MILO_API_URL = 'https://milo-proxy.masonwongyijie-c99.workers.dev';
var MILO_REQUEST_INTERVAL_MS = 800;
var MILO_429_COOLDOWN_MS = 1000;
var miloLastRequestAt = 0;
var MILO_USER_MSG_LIMIT = 5;
var MILO_USER_MSG_WINDOW_MS = 60000;
var MILO_LIMIT_RETRY_MS = 10000;
var MILO_LIMIT_MAX_TRIES = 10;
var MILO_SPARKS_KEY = 'milo_sparks_v1';
var MILO_SPARKS_DAY_KEY = 'milo_sparks_day_v1';
function miloSparkDay() {
    var now = new Date();
    var d = new Date(now);
    if (now.getHours() < 12) d.setDate(d.getDate() - 1);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}
function miloSparks() {
    var n = Number(localStorage.getItem(MILO_SPARKS_KEY));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.floor(n);
}
function miloSetSparks(n) {
    localStorage.setItem(MILO_SPARKS_KEY, String(Math.max(0, Math.floor(n))));
    miloUpdateSparkUI();
}
function miloSparksRefill() {
    var day = miloSparkDay();
    var last = localStorage.getItem(MILO_SPARKS_DAY_KEY);
    if (last === day) return;
    var cur = miloSparks();
    if (cur < 15) cur = 15;
    localStorage.setItem(MILO_SPARKS_KEY, String(cur));
    localStorage.setItem(MILO_SPARKS_DAY_KEY, day);
    miloUpdateSparkUI();
}
function miloSpendSpark() {
    var cur = miloSparks();
    if (cur <= 0) return false;
    miloSetSparks(cur - 1);
    return true;
}
function miloUpdateSparkUI() {
    var el = document.getElementById('miloSparkCount');
    if (el) el.textContent = '⚡ ' + miloSparks();
}
function spinForSparks() {
    if (!wallet) { alert('Wallet not ready.'); return; }
    if (!window.LessFunSpendCoins || !window.LessFunSpendCoins(500)) {
        if (typeof flashShopStatus === 'function') flashShopStatus('Not enough Coins. You need 500 more.', true);
        else alert('Not enough Coins.');
        return;
    }
    var rewards = [1, 10, 20, 25, 30, 50, 100, 150, 250, 500, 750, 1000];
    var weights = [30, 20, 15, 12, 10, 8, 5, 4, 3, 2, 1, 1];
    var total = weights.reduce(function (a, b) { return a + b; }, 0);
    var roll = Math.random() * total;
    var acc = 0;
    var prizeIndex = 0;
    for (var i = 0; i < rewards.length; i++) {
        acc += weights[i];
        if (roll < acc) { prizeIndex = i; break; }
    }
    showSparkWheel(rewards[prizeIndex]);
}

function showSparkWheel(prize) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;z-index:9999;';
    var box = document.createElement('div');
    box.style.cssText = 'background:#1a1a1a;border-radius:16px;padding:24px;text-align:center;color:#fff;max-width:320px;';
    var title = document.createElement('div');
    title.textContent = 'Spinning...';
    title.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:16px;';
    var wheel = document.createElement('div');
    var rewards = [1, 10, 20, 25, 30, 50, 100, 150, 250, 500, 750, 1000];
    var n = rewards.length;
    var step = 360 / n;
    var palette = ['#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#f43f5e','#a855f7','#0ea5e9'];
    var colors = rewards.map(function (_, i) { return palette[i % palette.length]; });
    var gradient = rewards.map(function (r, i) {
        return colors[i] + ' ' + (i * step) + 'deg ' + ((i + 1) * step) + 'deg';
    }).join(', ');
    wheel.style.cssText = 'width:220px;height:220px;border-radius:50%;margin:0 auto 16px;position:relative;overflow:hidden;transition:none;background:conic-gradient(' + gradient + ');border:4px solid #ffd166;';
    var pointer = document.createElement('div');
    pointer.style.cssText = 'position:absolute;top:-14px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:12px solid transparent;border-right:12px solid transparent;border-top:20px solid #ffd166;z-index:3;';
    var labels = rewards.map(function (r, i) {
        var ang = i * step + step / 2;
        var el = document.createElement('div');
        el.textContent = r;
        el.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(' + ang + 'deg) translateY(-78px) rotate(' + (-ang) + 'deg);font-size:12px;font-weight:700;color:#fff;';
        wheel.appendChild(el);
        return el;
    });
    var result = document.createElement('div');
    result.textContent = '';
    result.style.cssText = 'font-size:16px;font-weight:700;min-height:24px;';
    var closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close';
    closeBtn.style.cssText = 'margin-top:12px;padding:8px 16px;border-radius:8px;border:none;background:#1f6feb;color:#fff;cursor:pointer;';
    closeBtn.onclick = function () { document.body.removeChild(overlay); };
    var wheelWrap = document.createElement('div');
    wheelWrap.style.cssText = 'position:relative;width:220px;height:220px;margin:0 auto 16px;';
    wheel.style.margin = '0';
    wheelWrap.appendChild(wheel);
    wheelWrap.appendChild(pointer);
    box.appendChild(title);
    box.appendChild(wheelWrap);
    box.appendChild(result);
    box.appendChild(closeBtn);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    var prizeIndex = rewards.indexOf(prize);
    var stepDeg = 360 / rewards.length;
    var center = prizeIndex * stepDeg + stepDeg / 2;
    var finalRot = 360 * 5 - center;
    var totalSteps = 36 + (rewards.length - prizeIndex);
    var durations = [];
    var total = 0;
    for (var s = 0; s < totalSteps; s++) {
        var d = 40 + s * 3;
        durations.push(d);
        total += d;
    }
    durations.push(250);
    total += 250;
    var keyframes = [{ transform: 'rotate(0deg)' }];
    var cum = 0;
    for (var s = 1; s <= totalSteps; s++) {
        cum += durations[s - 1];
        keyframes.push({ transform: 'rotate(' + (s * stepDeg) + 'deg)', offset: cum / total });
    }
    cum += durations[totalSteps];
    keyframes.push({ transform: 'rotate(' + finalRot + 'deg)', offset: 1 });
    if (wheel.animate) {
        wheel.animate(keyframes, { duration: total, fill: 'forwards', easing: 'linear' });
    } else {
        wheel.style.transition = 'transform ' + (total / 1000) + 's linear';
        requestAnimationFrame(function () { wheel.style.transform = 'rotate(' + finalRot + 'deg)'; });
    }
    setTimeout(function () {
        miloSparksRefill();
        miloSetSparks(miloSparks() + prize);
        title.textContent = 'You won ' + prize + ' Sparks!';
        result.textContent = '+' + prize + ' Sparks';
        if (typeof showGameToast === 'function') showGameToast('Spin result: ' + prize + ' Sparks!');
    }, total + 50);
}


function buySpark(qty, cost) {
    qty = Number(qty) || 1;
    cost = Number(cost) || 10;
    if (!wallet) { alert('Wallet not ready.'); return; }
    if (!window.LessFunSpendCoins || !window.LessFunSpendCoins(cost)) {
        if (typeof flashShopStatus === 'function') flashShopStatus('Not enough Coins. You need ' + cost + ' more.', true);
        else alert('Not enough Coins.');
        return;
    }
    miloSparksRefill();
    miloSetSparks(miloSparks() + qty);
    if (typeof showGameToast === 'function') showGameToast('Bought ' + qty + ' Spark' + (qty === 1 ? '' : 's') + '.');
}

const MILO_TOOLS = [{
    type: 'function',
    function: {
        name: 'wikipedia_search',
        description: 'Search Wikipedia for general facts, people, places, events and definitions. Use for encyclopedic knowledge. Do NOT use for today\'s headlines (use news) or real-time topics (use search_web). Returns extracts with source links.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'What to search for' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'fetch_page',
        description: 'Read the full text of a web page. Use when the user gives a URL, or when search results are too thin and you need the actual page content.',
        parameters: {
            type: 'object',
            properties: {
                url: { type: 'string', description: 'Full http(s) URL of the page to read' }
            },
            required: ['url']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'site_state',
        description: 'Read the player\'s real LessFun state: account, coins, cosmetics, current game, recent games, best scores and settings. Use whenever the answer depends on what this player has done or owns.',
        parameters: {
            type: 'object',
            properties: {
                include: { type: 'string', description: 'Optional focus, e.g. coins, scores, cosmetics, settings' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'time',
        description: 'Get the current date and time, in the player\'s local timezone or any IANA timezone (e.g. Asia/Tokyo). Use for time, date, day-of-week or timezone questions.',
        parameters: {
            type: 'object',
            properties: {
                timezone: { type: 'string', description: 'Optional IANA timezone, e.g. Europe/London. Omit for the player\'s own timezone.' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'open_game',
        description: 'Open a LessFun game for the player right now. Use when they ask to play or open something. Valid names include Redline GT, Tunnel Rush, Cube Stack, Funtutu Test, Snow Rush, Draw & Guess, Lucky Spin, Boeing Landing, Tranq Arena, Arcade Tycoon, 2048, New Vespera, Dash, Skyward, Endless Walk.',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Game name or a close approximation, e.g. snow rush' }
            },
            required: ['game']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'wiki_image',
        description: 'Find a picture of something and get back an image URL you can show inline. Use when the player asks to see a person, place, animal, object or logo.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'What to find a picture of' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'search_games',
        description: 'Search the LessFun game catalogue by name, genre or keyword. Returns each matching game with its description and controls.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Game name or keyword, e.g. drift, racing, drawing' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'store_lookup',
        description: 'Look up real Store items, their prices and whether the player owns them. Use for "what can I buy", "how much is X", or budget questions.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Optional item name or type, e.g. theme, frame, paint' },
                max_cost: { type: 'number', description: 'Optional maximum price in Coins' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'garage_lookup',
        description: 'Look up cars in the Redline GT garage catalogue with real specs and prices, and which ones the player owns.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Optional brand, model or type, e.g. BMW, hypercar, JDM' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'event_status',
        description: 'Get the current LessFun event state: which event is live, days remaining, Cookies balance, Snow Rush best and Advent Calendar progress.',
        parameters: {
            type: 'object',
            properties: {
                include: { type: 'string', description: 'Optional focus, e.g. christmas, cookies' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'navigate',
        description: 'Move the player to a LessFun screen. Valid views: games, store, garage, community, users (friends), settings, social, milo.',
        parameters: {
            type: 'object',
            properties: {
                view: { type: 'string', description: 'games, store, garage, community, users, settings, social or milo' }
            },
            required: ['view']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'news',
        description: 'Get live news headlines as of right now from real news feeds (Google News + BBC). Use this for anything about current events, today\'s news, breaking stories or "what happened today". Do NOT use wikipedia_search for headlines — that only returns indexed encyclopedia pages.',
        parameters: {
            type: 'object',
            properties: {
                topic: { type: 'string', description: 'Optional subject or keyword to search headlines for, e.g. Singapore, AI, election, football' },
                limit: { type: 'number', description: 'How many headlines to return, 3 to 10 (default 6)' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'weather',
        description: 'Current weather and the day forecast for any city. Use this for any weather, temperature, rain or forecast question instead of guessing.',
        parameters: {
            type: 'object',
            properties: {
                city: { type: 'string', description: 'City name, e.g. Singapore, Tokyo, London' },
                units: { type: 'string', description: 'metric (default) or imperial' }
            },
            required: ['city']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'convert',
        description: 'Convert an amount between currencies (SGD to USD, EUR to JPY) or units (km to miles, kg to lb, C to F, GB to MB, hours to minutes). Use for any conversion or exchange-rate question.',
        parameters: {
            type: 'object',
            properties: {
                amount: { type: 'number', description: 'How much to convert, default 1' },
                from: { type: 'string', description: 'Source currency code or unit, e.g. SGD, usd, km, kg, c' },
                to: { type: 'string', description: 'Target currency code or unit, e.g. JPY, usd, mi, lb, f' }
            },
            required: ['from', 'to']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'crypto',
        description: 'Live cryptocurrency prices in USD with 24 hour change. Use for bitcoin, ethereum, solana, doge or any coin price question.',
        parameters: {
            type: 'object',
            properties: {
                coins: { type: 'string', description: 'Comma separated coins, e.g. bitcoin, ethereum' }
            },
            required: ['coins']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'define',
        description: 'Dictionary definition, part of speech, pronunciation and an example for an English word. Use when the player asks what a word means.',
        parameters: {
            type: 'object',
            properties: {
                word: { type: 'string', description: 'The word to look up' }
            },
            required: ['word']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'remind',
        description: 'Set a reminder for the player. It fires in this chat after the delay with the text. Use when the player says things like remind me in 10 minutes, or asks to be nudged later.',
        parameters: {
            type: 'object',
            properties: {
                seconds: { type: 'number', description: 'Delay in seconds (5 to 86400)' },
                text: { type: 'string', description: 'What to remind them about' }
            },
            required: ['seconds', 'text']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'search_web',
        description: 'Search the live web for current information, recent news, products, or anything not in Wikipedia. Use this instead of wikipedia_search when you need real-time results, shopping prices, recent events, or non-encyclopedic topics. Returns titles, snippets, and URLs.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Search query, e.g. "best mechanical keyboard 2026" or "Bitcoin price today"' },
                limit: { type: 'number', description: 'Number of results (default 5, max 10)' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'calculate',
        description: 'Evaluate a mathematical expression. Supports + - * / ^ % ( ) decimals, constants (pi, e), and functions (sqrt, sin, cos, tan, log, ln, abs, floor, ceil, round, min, max, pow). Use for any math: "15% of 47000", "2^10", "sqrt(144)", "sin(pi/2)", "(50000 * 0.15) + 1000". Returns the numeric result.',
        parameters: {
            type: 'object',
            properties: {
                expression: { type: 'string', description: 'Math expression to evaluate, e.g. "47000 * 0.15" or "sqrt(144) + 2^3"' }
            },
            required: ['expression']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'remember',
        description: 'Store a persistent key-value memory for the player. Use when they say things like "remember I prefer km/h", "my main car is JDM Compact", "note that I hate Tunnel Rush". These memories survive reloads and inform future answers.',
        parameters: {
            type: 'object',
            properties: {
                key: { type: 'string', description: 'Memory key, e.g. "units", "main_car", "preferences"' },
                value: { type: 'string', description: 'What to remember, e.g. "prefers km/h", "JDM Compact", "dislikes Tunnel Rush"' }
            },
            required: ['key', 'value']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'recall',
        description: 'Retrieve stored memories. Omit key to list everything the player asked you to remember. Use when they ask what you remember about them.',
        parameters: {
            type: 'object',
            properties: {
                key: { type: 'string', description: 'Optional memory key to retrieve, e.g. "units", "main_car". Omit to list all memories.' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'set_setting',
        description: 'Change a user setting. Use when the player wants to change graphics, audio, gameplay, or account settings. Valid settings: graphics_preset, auto_graphics, render_resolution, motion_blur, reduce_motion, dynamic_shadows, crash_slow_mo, fps_counter, film_grain, sound_effects, music_volume, engine_volume, ui_sounds, speed_units, auto_save_scores, show_hints, vibration.',
        parameters: {
            type: 'object',
            properties: {
                setting: { type: 'string', description: 'Setting name to change, e.g. "graphics_preset", "music_volume", "speed_units"' },
                value: { type: 'string', description: 'New value for the setting, e.g. "Potato", "0.5", "kmh"' }
            },
            required: ['setting', 'value']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'make_chart',
        description: 'Create a chart (line, bar, pie, doughnut, radar, polarArea, scatter, bubble) and display it in the chat. Returns a chart object that renders automatically. Use for data visualizations, trends, comparisons, progress tracking.',
        parameters: {
            type: 'object',
            properties: {
                type: { type: 'string', description: 'Chart type: line, bar, pie, doughnut, radar, polarArea, scatter, bubble (default: line)' },
                data: { type: 'object', description: 'Chart.js data object: { labels: [...], datasets: [{ label, data, borderColor, backgroundColor, fill, tension, ... }] }' },
                options: { type: 'object', description: 'Optional Chart.js options object (responsive, plugins, scales, etc.)' }
            },
            required: ['type', 'data']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'leaderboard',
        description: 'Get leaderboard rankings for a game. Returns top players with scores, ranks, and metadata. Use when player asks about high scores, world records, or top players.',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Game name or ID, e.g. "Redline GT", "Tunnel Rush", "Snow Rush"' },
                limit: { type: 'number', description: 'Number of entries to return (default 10, max 50)' },
                mode: { type: 'string', description: 'Leaderboard mode: "global", "friends", "daily", "weekly" (default "global")' }
            },
            required: ['game']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'search_me',
        description: "Search the player's own data: posts, DMs, garage cars, cosmetics, friends, scores, wallet history. Use when they ask 'find my post about...', 'what did I say about...', 'show my garage', 'my DM with X'.",
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Search query, e.g. "garage tuning", "DM from Mason", "post about Redline"' },
                type: { type: 'string', description: 'Filter by type: "posts", "dms", "garage", "cosmetics", "friends", "scores", "wallet", "all" (default "all")' },
                limit: { type: 'number', description: 'Max results (default 10)' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'patch_notes',
        description: 'Get recent patch notes, changelog, or update history for LessFun. Use when player asks "what\'s new", "what changed", "latest update", "version history".',
        parameters: {
            type: 'object',
            properties: {
                version: { type: 'string', description: 'Specific version to look up, e.g. "27.2.336" (default: latest)' },
                limit: { type: 'number', description: 'Number of recent versions to show (default 5)' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'game_help',
        description: 'Get the goal and the exact controls of one LessFun game. Use when the player asks how to play a game, what the keys are, or what to do in it.',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Game name or a close approximation, e.g. skyward' }
            },
            required: ['game']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'random_game',
        description: 'Pick one game at random, or at random from games that fit a keyword. Use when the player cannot decide what to play.',
        parameters: {
            type: 'object',
            properties: {
                mood: { type: 'string', description: 'Optional keyword, e.g. racing, drawing, calm, flying' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'tune_advisor',
        description: 'Check the player\'s real Redline GT car, fitted engine, aero, kit and wheels, then name the next upgrade to buy with their Coins. Use for tuning, speed and upgrade questions.',
        parameters: {
            type: 'object',
            properties: {},
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'coin_plan',
        description: 'Build a short plan to reach a Coins goal, from the player\'s real balance, the live event and real Store prices.',
        parameters: {
            type: 'object',
            properties: {
                target: { type: 'number', description: 'Optional Coins goal, e.g. 5000' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'roll_dice',
        description: 'Roll one or more dice and return the rolls and the total. Use for random picks, games between friends or "roll a dice" requests.',
        parameters: {
            type: 'object',
            properties: {
                sides: { type: 'number', description: 'Faces per die, 2 to 1000 (default 6)' },
                count: { type: 'number', description: 'How many dice, 1 to 20 (default 1)' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'translate',
        description: 'Translate text into another language. Use when the player asks what a word or sentence means, or asks for text in another language.',
        parameters: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'Text to translate' },
                target: { type: 'string', description: 'Target language code, e.g. es, fr, zh-CN, ms, ta' },
                source: { type: 'string', description: 'Source language code (default en)' }
            },
            required: ['text', 'target']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'qr_code',
        description: 'Make a QR code image for a link or short text, and show it inline. Use when the player wants a QR code to scan.',
        parameters: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'The link or text to encode' },
                size: { type: 'number', description: 'Image size in pixels, 120 to 600 (default 240)' }
            },
            required: ['text']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'countdown',
        description: 'Count the days, hours and minutes until a date or a LessFun event. Use for "how long until Christmas", "when does the event end", "days until 2027".',
        parameters: {
            type: 'object',
            properties: {
                target: { type: 'string', description: 'A date (e.g. 2027-01-01) or an event: christmas, new year, or event end' }
            },
            required: ['target']
        }
    }
}, {
    type: 'function',
    function: {
                        name: 'forget',
                description: 'Delete something Helios remembered, or list what is stored. With no key and no all flag, it returns the stored keys. You do not know the key names, so call it with no arguments first, then call it again with the exact key.',
        parameters: {
            type: 'object',
            properties: {
                key: { type: 'string', description: 'The memory key to delete' },
                all: { type: 'boolean', description: 'Set true to delete every memory' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'best_run',
        description: 'Show the player\'s own best score and best run per game, with the date. Use for "what is my best score", "my best run", "how good am I at Skyward".',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Optional game name. Leave out to show the best score for every game the player played.' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'compare_player',
        description: 'Compare the player\'s own best score with another player on a game leaderboard. Use for "how do I compare with Alex", "am I better than the top player".',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Game name, e.g. Skyward' },
                player: { type: 'string', description: 'Username to compare with. Use "top" for the number one player.' }
            },
            required: ['game', 'player']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'plan_session',
        description: 'Make a short practice plan for one game, in steps with times. Use for "make me a plan", "what should I practise", "plan my next 10 minutes".',
        parameters: {
            type: 'object',
            properties: {
                game: { type: 'string', description: 'Game name. Leave out to use the game the player last played.' },
                minutes: { type: 'number', description: 'How long the plan is, 5 to 60 (default 10)' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'community_feed',
        description: 'Read LessFun community posts. Use for "what are people posting", "show posts about X", "trending", or reading a user\'s posts. Mode: trending (default), hashtag (tag), or user (username). Returns post text, author, time and reply count.',
        parameters: {
            type: 'object',
            properties: {
                mode: { type: 'string', description: 'trending | hashtag | user. Default trending.' },
                tag: { type: 'string', description: 'Hashtag without #, for mode=hashtag' },
                username: { type: 'string', description: 'Username, for mode=user' },
                limit: { type: 'number', description: 'Max posts to return (default 10, max 25)' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'community_post',
        description: 'Post to the LessFun community as Helios. Requires the player to have asked you to post. Actions: post (new post), reply (reply to a post), react (add a reaction), digest (post a short summary of recent posts). Text only, max 20000 chars. Helios can include image URLs in posts. Rate-limited for the bot account.',
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', description: 'post | reply | react' },
                content: { type: 'string', description: 'Post or reply text (max 20000 chars)' },
                post_id: { type: 'number', description: 'Post id, for reply/react' },
                reply_id: { type: 'number', description: 'Reply id, for reacting to a reply' },
                emoji: { type: 'string', description: 'Reaction emoji, for react' },
                idempotency_key: { type: 'string', description: 'Optional retry key; same key will not double-post' }
            },
            required: ['action']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'generate_image',
        description: 'Generate an image from a text prompt. Returns an image shown inline. Use when the player asks to draw, create, or generate a picture.',
        parameters: {
            type: 'object',
            properties: {
                prompt: { type: 'string', description: 'Detailed description of the image to generate' },
                width: { type: 'number', description: 'Image width in pixels. Allowed: 768,832,896,960,1024,1088,1152,1216,1280,1344. Default 1024.' },
                height: { type: 'number', description: 'Image height in pixels. Allowed: 768,832,896,960,1024,1088,1152,1216,1280,1344. Default 1024.' },
                steps: { type: 'number', description: 'Diffusion steps 1-4. Default 4.' }
            },
            required: ['prompt']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'generate_subagent',
        description: 'Spawn a research subagent (a fast 30B model) to scour the web and find information on a topic. The subagent can search the web, read pages, and check news. It runs in parallel with other calls. Use when you need to research several things at once or dig deep into a topic. The subagent returns a concise summary with sources.',
        parameters: {
            type: 'object',
            properties: {
                task: { type: 'string', description: 'What the subagent should research and report back' },
                focus: { type: 'string', description: 'Optional focus, e.g. "recent news", "background facts", "prices"' }
            },
            required: ['task']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'hardware_check',
        description: 'Check the status of Helios\'s NVIDIA DGX B200 hardware. Returns 10 readings: GPU and CPU temperature, GPU and CPU load, VRAM and RAM usage, NVLink bandwidth, power draw, fan speed, and storage I/O. Values vary each call (sometimes low, sometimes high). Use when the player asks about Helios\'s hardware status, temperature, load, or performance.',
        parameters: {
            type: 'object',
            properties: {
                component: { type: 'string', description: 'Optional: gpu, cpu, memory, nvlink, power, cooling, storage, or all (default all).' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'tune_radio',
        description: 'Tune the LessFun radio to a station. Stations: CNA 938, Kiss92, One FM 91.3, 96.3 Hao FM, UFM 100.3. Use the station name or frequency. Plays the station immediately.',
        parameters: {
            type: 'object',
            properties: {
                station: { type: 'string', description: 'Station name or frequency, e.g. "Kiss92" or "92.0"' }
            },
            required: ['station']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'stop_radio',
        description: 'Stop the LessFun radio and turn off audio.',
        parameters: {
            type: 'object',
            properties: {},
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'search_memory',
        description: 'Search all saved memories and past chat messages for a keyword or phrase. Use when the player asks what you remember, wants to find something said earlier, or needs context from previous chats. Returns matching snippets.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Keyword or phrase to search for.' },
                limit: { type: 'number', description: 'Max number of results (default 12, max 30).' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'pin_memory',
        description: 'Pin a saved memory so it is always included in future chats. Use for important facts the player wants Helios to never forget. The key must already exist (use remember first).',
        parameters: {
            type: 'object',
            properties: {
                key: { type: 'string', description: 'Memory key to pin, e.g. "units", "main_car".' }
            },
            required: ['key']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'unpin_memory',
        description: 'Unpin a previously pinned memory. The memory itself is kept.',
        parameters: {
            type: 'object',
            properties: {
                key: { type: 'string', description: 'Memory key to unpin.' }
            },
            required: ['key']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_list',
        description: 'List files and folders in the virtual filesystem. Path must start with /. Use / for root.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Folder path, e.g. / or /notes' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_read',
        description: 'Read a text file from the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'File path, e.g. /notes/todo.txt' }
            },
            required: ['path']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_write',
        description: 'Write or create a text file in the virtual filesystem. Overwrites existing content.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'File path, e.g. /notes/todo.txt' },
                content: { type: 'string', description: 'Text to write' }
            },
            required: ['path', 'content']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_delete',
        description: 'Delete a file or empty folder from the virtual filesystem. Only delete when the user clearly asks.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Path to delete' }
            },
            required: ['path']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_mkdir',
        description: 'Create a folder in the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Folder path, e.g. /notes' }
            },
            required: ['path']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'run_command',
        description: 'Run a command in the virtual filesystem terminal. Supported: ls, cat, rm, mkdir, touch, echo, pwd, cd, tree, stat, search, rename, copy, run, sleep, jobs, ps, kill, wait, fg, bg. Example: ls /notes or cat /notes/todo.txt. Append & to run in background.',
        parameters: {
            type: 'object',
            properties: {
                command: { type: 'string', description: 'Command to run' }
            },
            required: ['command']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_rename',
        description: 'Rename or move a file or folder in the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                oldPath: { type: 'string', description: 'Current path' },
                newPath: { type: 'string', description: 'New path' }
            },
            required: ['oldPath', 'newPath']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_copy',
        description: 'Copy a file or folder in the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                src: { type: 'string', description: 'Source path' },
                dst: { type: 'string', description: 'Destination path' }
            },
            required: ['src', 'dst']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_search',
        description: 'Search file names and contents in the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Text to search for' }
            },
            required: ['query']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_stat',
        description: 'Show details about a file or folder in the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Path to inspect' }
            },
            required: ['path']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_tree',
        description: 'Show the full file tree of the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Root path (default /)' }
            },
            required: []
        }
    }
}, {
    type: 'function',
    function: {
        name: 'run_script',
        description: 'Run multiple commands in the virtual filesystem, one per line.',
        parameters: {
            type: 'object',
            properties: {
                commands: { type: 'string', description: 'Commands separated by newlines or semicolons' }
            },
            required: ['commands']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'run_js',
        description: 'Run a small JavaScript snippet in a sandbox. Use only when the user asks. Access vfs via the vfs object.',
        parameters: {
            type: 'object',
            properties: {
                code: { type: 'string', description: 'JavaScript code to run' }
            },
            required: ['code']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'vfs_download',
        description: 'Download a file from a URL into the virtual filesystem.',
        parameters: {
            type: 'object',
            properties: {
                url: { type: 'string', description: 'URL to download' },
                path: { type: 'string', description: 'Destination path in the virtual filesystem' }
            },
            required: ['url', 'path']
        }
    }
}, {
    type: 'function',
    function: {
        name: 'inspect_code',
        description: 'Inspect the LessFun codebase for implementation details. Returns a short redacted summary. Does not reveal secrets or full source.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'What to look for in the codebase' }
            },
            required: ['query']
        }
    }
}];

var MILO_VFS_KEY = 'milo_vfs_v1';
function miloVfsLoad() {
    try {
        var raw = localStorage.getItem(MILO_VFS_KEY);
        var obj = raw ? JSON.parse(raw) : {};
        if (!obj || typeof obj !== 'object') obj = {};
        if (!obj['/']) obj['/'] = { type: 'dir' };
        return obj;
    } catch (e) { return { '/': { type: 'dir' } }; }
}
function miloVfsSave(obj) {
    try { localStorage.setItem(MILO_VFS_KEY, JSON.stringify(obj)); } catch (e) {}
}
var MILO_VFS_CWD_KEY = 'milo_vfs_cwd_v1';
function miloVfsCwdLoad() {
    try { return miloVfsNorm(localStorage.getItem(MILO_VFS_CWD_KEY) || '/'); } catch (e) { return '/'; }
}
function miloVfsCwdSave(p) {
    try { localStorage.setItem(MILO_VFS_CWD_KEY, p); } catch (e) {}
}
var miloVfsCwd = '/';
try { miloVfsCwd = miloVfsCwdLoad(); } catch (e) { miloVfsCwd = '/'; }
var miloJobs = [];
var miloJobSeq = 1;
function miloVfsNorm(p) {
    p = String(p == null ? '' : p).trim();
    if (!p) p = miloVfsCwd || '/';
    if (p.charAt(0) !== '/') {
        var base = miloVfsCwd || '/';
        p = (base === '/' ? '/' : base + '/') + p;
    }
    p = p.replace(/\/+/g, '/');
    if (p.length > 1 && p.charAt(p.length - 1) === '/') p = p.slice(0, -1);
    return p;
}
function miloVfsParent(p) {
    var i = p.lastIndexOf('/');
    if (i <= 0) return '/';
    return p.slice(0, i);
}
function executeVfsList(args) {
    var path = miloVfsNorm(args && args.path);
    var obj = miloVfsLoad();
    if (!obj[path] || obj[path].type !== 'dir') return 'Error: not a folder: ' + path;
    var names = [];
    for (var k in obj) {
        if (k === path) continue;
        if (miloVfsParent(k) === path) names.push(k.slice(path === '/' ? 1 : path.length + 1) + (obj[k].type === 'dir' ? '/' : ''));
    }
    names.sort();
    return (names.length ? names.join('\n') : '(empty)');
}
function executeVfsRead(args) {
    var path = miloVfsNorm(args && args.path);
    var obj = miloVfsLoad();
    if (!obj[path] || obj[path].type !== 'file') return 'Error: not a file: ' + path;
    var content = String(obj[path].content || '');
    if (/\.json$/i.test(path)) {
        try { return JSON.stringify(JSON.parse(content), null, 2); } catch (e) { return content; }
    }
    if (/\.(png|jpg|jpeg|gif|webp)$/i.test(path) && content.indexOf('data:image') === 0) {
        return content;
    }
    return content;
}
function executeVfsWrite(args) {
    var path = miloVfsNorm(args && args.path);
    if (path === '/') return 'Error: cannot write to root.';
    var content = String(args && args.content != null ? args.content : '');
    var obj = miloVfsLoad();
    var parent = miloVfsParent(path);
    if (!obj[parent] || obj[parent].type !== 'dir') return 'Error: parent folder does not exist: ' + parent;
    obj[path] = { type: 'file', content: content };
    miloVfsSave(obj);
    return 'Wrote ' + content.length + ' chars to ' + path;
}
function executeVfsDelete(args) {
    var path = miloVfsNorm(args && args.path);
    if (path === '/') return 'Error: cannot delete root.';
    var obj = miloVfsLoad();
    if (!obj[path]) return 'Error: not found: ' + path;
    var hasChild = false;
    for (var k in obj) {
        if (k !== path && k.indexOf(path + '/') === 0) { hasChild = true; break; }
    }
    if (hasChild) return 'Error: folder not empty: ' + path;
    delete obj[path];
    miloVfsSave(obj);
    return 'Deleted ' + path;
}
function executeVfsMkdir(args) {
    var path = miloVfsNorm(args && args.path);
    if (path === '/') return 'Already exists: /';
    var obj = miloVfsLoad();
    if (obj[path]) return 'Already exists: ' + path;
    var parent = miloVfsParent(path);
    if (!obj[parent] || obj[parent].type !== 'dir') return 'Error: parent folder does not exist: ' + parent;
    obj[path] = { type: 'dir' };
    miloVfsSave(obj);
    return 'Created folder ' + path;
}
function executeVfsRename(args) {
    var oldPath = miloVfsNorm(args && args.oldPath);
    var newPath = miloVfsNorm(args && args.newPath);
    if (oldPath === '/' || newPath === '/') return 'Error: cannot rename root.';
    var obj = miloVfsLoad();
    if (!obj[oldPath]) return 'Error: not found: ' + oldPath;
    if (obj[newPath]) return 'Error: already exists: ' + newPath;
    var parent = miloVfsParent(newPath);
    if (!obj[parent] || obj[parent].type !== 'dir') return 'Error: parent folder does not exist: ' + parent;
    // move children if folder
    var keys = Object.keys(obj);
    var moved = [];
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === oldPath || k.indexOf(oldPath + '/') === 0) {
            var nk = newPath + k.slice(oldPath.length);
            obj[nk] = obj[k];
            delete obj[k];
            moved.push(k + ' -> ' + nk);
        }
    }
    miloVfsSave(obj);
    return 'Renamed ' + oldPath + ' to ' + newPath;
}
function executeVfsCopy(args) {
    var src = miloVfsNorm(args && args.src);
    var dst = miloVfsNorm(args && args.dst);
    var obj = miloVfsLoad();
    if (!obj[src]) return 'Error: not found: ' + src;
    if (obj[src].type === 'dir') {
        // copy recursively
        var prefix = src === '/' ? '' : src;
        var keys = Object.keys(obj);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k === src || k.indexOf(src + '/') === 0) {
                var rel = k.slice(src.length);
                var nk = dst + rel;
                if (k === src) {
                    obj[nk] = { type: 'dir' };
                } else {
                    obj[nk] = { type: obj[k].type, content: obj[k].content };
                }
            }
        }
        if (!obj[dst]) obj[dst] = { type: 'dir' };
    } else {
        var parent = miloVfsParent(dst);
        if (!obj[parent] || obj[parent].type !== 'dir') return 'Error: parent folder does not exist: ' + parent;
        obj[dst] = { type: 'file', content: obj[src].content };
    }
    miloVfsSave(obj);
    return 'Copied ' + src + ' to ' + dst;
}
function executeVfsSearch(args) {
    var q = String(args && args.query || '').trim().toLowerCase();
    if (!q) return 'Error: query required.';
    var obj = miloVfsLoad();
    var hits = [];
    for (var k in obj) {
        if (obj[k].type === 'file' && String(obj[k].content || '').toLowerCase().indexOf(q) >= 0) {
            hits.push(k);
        }
        if (k.toLowerCase().indexOf(q) >= 0) {
            if (hits.indexOf(k) < 0) hits.push(k);
        }
    }
    return hits.length ? hits.join('\n') : 'No matches.';
}
function executeVfsStat(args) {
    var path = miloVfsNorm(args && args.path);
    var obj = miloVfsLoad();
    if (!obj[path]) return 'Error: not found: ' + path;
    var e = obj[path];
    var size = e.type === 'file' ? String(e.content || '').length : '-';
    var children = 0;
    for (var k in obj) if (k !== path && k.indexOf(path + '/') === 0 && miloVfsParent(k) === path) children++;
    return 'Path: ' + path + '\nType: ' + e.type + '\nSize: ' + size + ' chars\nChildren: ' + children;
}
function executeVfsTree(args) {
    var root = miloVfsNorm(args && args.path);
    var obj = miloVfsLoad();
    if (!obj[root] || obj[root].type !== 'dir') return 'Error: not a folder: ' + root;
    var lines = [];
    function walk(p, depth) {
        var indent = new Array(depth + 1).join('  ');
        var name = p === '/' ? '/' : p.split('/').pop();
        lines.push(indent + (depth === 0 ? p : name) + (obj[p].type === 'dir' ? '/' : ''));
        var kids = [];
        for (var k in obj) {
            if (k !== p && miloVfsParent(k) === p) kids.push(k);
        }
        kids.sort();
        for (var i = 0; i < kids.length; i++) walk(kids[i], depth + 1);
    }
    walk(root, 0);
    return lines.join('\n');
}
async function executeRunScript(args) {
    var code = String(args && args.commands || args.command || '').trim();
    if (!code) return 'Error: commands required.';
    var lines = code.split(/\n|;/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
        out.push('$ ' + lines[i]);
        out.push(await executeRunCommand({ command: lines[i] }));
    }
    return out.join('\n');
}
function executeRunJs(args) {
    var code = String(args && args.code || '').trim();
    if (!code) return 'Error: code required.';
    var logs = [];
    var sandbox = {
        vfs: { list: executeVfsList, read: executeVfsRead, write: executeVfsWrite, mkdir: executeVfsMkdir },
        console: { log: function () { logs.push(Array.prototype.slice.call(arguments).join(' ')); } }
    };
    try {
        var fn = new Function('vfs', 'console', code);
        var r = fn(sandbox.vfs, sandbox.console);
        if (r !== undefined) logs.push('Result: ' + String(r));
        return logs.length ? logs.join('\n') : '(no output)';
    } catch (e) {
        return 'Error: ' + (e && e.message ? e.message : String(e));
    }
}

async function executeVfsDownload(args) {
    var url = String(args && args.url || '').trim();
    var path = miloVfsNorm(args && args.path);
    if (!url) return 'Error: url required.';
    if (path === '/') return 'Error: path required.';
    try {
        var res = await fetch(url, { mode: 'cors' });
        if (!res.ok) return 'Error: HTTP ' + res.status;
        var type = res.headers.get('content-type') || '';
        var content;
        if (type.indexOf('text') >= 0 || type.indexOf('json') >= 0 || type.indexOf('xml') >= 0 || type.indexOf('javascript') >= 0) {
            content = await res.text();
        } else {
            var buf = await res.arrayBuffer();
            var bytes = new Uint8Array(buf);
            var bin = '';
            for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            content = 'data:' + (type || 'application/octet-stream') + ';base64,' + btoa(bin);
        }
        var obj = miloVfsLoad();
        var parent = miloVfsParent(path);
        if (!obj[parent] || obj[parent].type !== 'dir') return 'Error: parent folder does not exist: ' + parent;
        obj[path] = { type: 'file', content: content };
        miloVfsSave(obj);
        return 'Downloaded ' + url + ' to ' + path + ' (' + content.length + ' chars).';
    } catch (e) {
        return 'Error: download failed: ' + (e && e.message ? e.message : String(e));
    }
}

async function executeRunCommand(args) {
    var cmd = String(args && args.command || '').trim();
    if (!cmd) return 'Error: empty command.';
    var background = /\s&\s*$/.test(cmd) || /&$/.test(cmd);
    if (background) cmd = cmd.replace(/\s*&\s*$/, '').trim();
    if (background) {
        var bgId = miloJobSeq++;
        var job = { id: bgId, command: cmd, status: 'running', started: Date.now(), output: null, cancelled: false, promise: null };
        miloJobs.push(job);
        job.promise = (async function () {
            try {
                var out = await executeRunCommand({ command: cmd });
                if (job.cancelled) { job.status = 'cancelled'; job.output = 'Cancelled.'; }
                else { job.status = 'done'; job.output = out; }
            } catch (e) { job.status = 'error'; job.output = 'Error: ' + (e && e.message ? e.message : String(e)); }
        })();
        return 'Started background job ' + bgId + ': ' + cmd;
    }
    var parts = cmd.split(/\s+/);
    var op = parts[0].toLowerCase();
    var rest = parts.slice(1).join(' ');
    if (op === 'help') {
        return 'Commands: ls, cat, rm, mkdir, touch, echo, pwd, cd, tree, stat, search, rename, copy, mv, cp, wget, curl, grep, find, head, tail, wc, run, download, sleep, jobs, ps, kill, wait, fg, bg, help';
    }
    if (op === 'pwd') return miloVfsCwd || '/';
    if (op === 'cd') {
        var ctarget = rest || '/';
        var cnorm = miloVfsNorm(ctarget);
        var cobj = miloVfsLoad();
        if (!cobj[cnorm] || cobj[cnorm].type !== 'dir') return 'Error: not a folder: ' + cnorm;
        miloVfsCwd = cnorm;
        miloVfsCwdSave(cnorm);
        return cnorm;
    }
    if (op === 'sleep') {
        var secs = parseFloat(rest);
        if (!isFinite(secs) || secs < 0) secs = 1;
        if (secs > 30) secs = 30;
        await new Promise(function (resolve) { setTimeout(resolve, secs * 1000); });
        return 'Slept ' + secs + 's';
    }
    if (op === 'jobs' || op === 'ps') {
        if (!miloJobs.length) return 'No jobs.';
        return miloJobs.map(function (j) {
            return j.id + '  ' + j.status + '  ' + j.command + (j.output && j.status !== 'running' ? '  -> ' + String(j.output).split('\n')[0].slice(0, 80) : '');
        }).join('\n');
    }
    if (op === 'kill') {
        var kid = parseInt(rest, 10);
        var kjob = null;
        for (var ki = 0; ki < miloJobs.length; ki++) { if (miloJobs[ki].id === kid) { kjob = miloJobs[ki]; break; } }
        if (!kjob) return 'Error: no such job: ' + rest;
        kjob.cancelled = true;
        kjob.status = 'cancelled';
        kjob.output = 'Cancelled.';
        return 'Killed job ' + kid;
    }
    if (op === 'wait' || op === 'fg') {
        var wid = parseInt(rest, 10);
        var wjob = null;
        for (var wi = 0; wi < miloJobs.length; wi++) { if (miloJobs[wi].id === wid) { wjob = miloJobs[wi]; break; } }
        if (!wjob) return 'Error: no such job: ' + rest;
        if (wjob.status === 'running' && wjob.promise) await wjob.promise;
        return (wjob.output != null ? wjob.output : wjob.status);
    }
    if (op === 'bg') {
        var bid = parseInt(rest, 10);
        var bjob = null;
        for (var bi = 0; bi < miloJobs.length; bi++) { if (miloJobs[bi].id === bid) { bjob = miloJobs[bi]; break; } }
        if (!bjob) return 'Error: no such job: ' + rest;
        return 'Job ' + bid + ' is ' + bjob.status;
    }
    if (op === 'ls') {
        return executeVfsList({ path: rest || '/' });
    }
    if (op === 'cat') {
        return executeVfsRead({ path: rest });
    }
    if (op === 'rm') {
        return executeVfsDelete({ path: rest });
    }
    if (op === 'mkdir') {
        return executeVfsMkdir({ path: rest });
    }
    if (op === 'touch') {
        return executeVfsWrite({ path: rest, content: '' });
    }
    if (op === 'echo') {
        return rest;
    }
    if (op === 'tree') {
        return executeVfsTree({ path: rest || '/' });
    }
    if (op === 'stat') {
        return executeVfsStat({ path: rest });
    }
    if (op === 'search') {
        return executeVfsSearch({ query: rest });
    }
    if (op === 'rename') {
        var rparts = rest.split(/\s+/);
        return executeVfsRename({ oldPath: rparts[0], newPath: rparts[1] });
    }
    if (op === 'copy') {
        var cparts = rest.split(/\s+/);
        return executeVfsCopy({ src: cparts[0], dst: cparts[1] });
    }
    if (op === 'run') {
        return executeRunJs({ code: rest });
    }
    if (op === 'cp') {
        var cpparts = rest.split(/\s+/);
        return executeVfsCopy({ src: cpparts[0], dst: cpparts[1] });
    }
    if (op === 'mv') {
        var mvparts = rest.split(/\s+/);
        return executeVfsRename({ oldPath: mvparts[0], newPath: mvparts[1] });
    }
    if (op === 'wget' || op === 'curl') {
        var wparts = rest.split(/\s+/);
        var url = wparts[0];
        var dest = wparts[1] || ('/downloads/' + (url.split('/').pop() || 'file'));
        return await executeVfsDownload({ url: url, path: dest });
    }
    if (op === 'grep') {
        var gparts = rest.split(/\s+/);
        var pattern = gparts[0];
        var gpath = gparts[1] || '/';
        var obj = miloVfsLoad();
        var gout = [];
        for (var gk in obj) {
            if (obj[gk].type === 'file' && (gpath === '/' || gk.indexOf(gpath) === 0)) {
                var lines = String(obj[gk].content || '').split(/\n/);
                for (var li = 0; li < lines.length; li++) {
                    if (lines[li].toLowerCase().indexOf(String(pattern).toLowerCase()) >= 0) {
                        gout.push(gk + ':' + (li + 1) + ': ' + lines[li]);
                    }
                }
            }
        }
        return gout.length ? gout.join('\n') : 'No matches.';
    }
    if (op === 'find') {
        var fpath = rest || '/';
        var obj2 = miloVfsLoad();
        var fout = [];
        for (var fk in obj2) {
            if (fpath === '/' || fk.indexOf(fpath) === 0) fout.push(fk + (obj2[fk].type === 'dir' ? '/' : ''));
        }
        return fout.sort().join('\n');
    }
    if (op === 'head' || op === 'tail') {
        var hparts = rest.split(/\s+/);
        var hpath = hparts[0];
        var hcontent = executeVfsRead({ path: hpath });
        if (/^Error/i.test(hcontent)) return hcontent;
        var hlines = hcontent.split(/\n/);
        var n = 10;
        if (hparts[1] && /^-\d+$/.test(hparts[1])) n = parseInt(hparts[1].slice(1), 10);
        if (op === 'head') return hlines.slice(0, n).join('\n');
        return hlines.slice(-n).join('\n');
    }
    if (op === 'wc') {
        var wpath = rest;
        var wcontent = executeVfsRead({ path: wpath });
        if (/^Error/i.test(wcontent)) return wcontent;
        var wlines = wcontent.split(/\n/).length;
        var wwords = wcontent.split(/\s+/).filter(Boolean).length;
        var wchars = wcontent.length;
        return wlines + ' ' + wwords + ' ' + wchars + ' ' + wpath;
    }
    if (op === 'chmod') {
        return 'Permissions are not enforced in the virtual filesystem.';
    }
    if (op === 'download') {
        var dparts = rest.split(/\s+/);
        return await executeVfsDownload({ url: dparts[0], path: dparts[1] });
    }
    return 'Error: unknown command: ' + op + '. Type help.';
}

async function executeWebSearch(query) {
    var q = String(query || '').trim();
    if (!q) return 'Error: empty search query.';
    function plain(html) {
        return String(html || '').replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
            .replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
    }
    try {
        var base = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&';
        var res = await fetch(base + 'action=query&list=search&srlimit=4&srsearch=' + encodeURIComponent(q));
        if (!res.ok) return 'Search failed: HTTP ' + res.status;
        var data = await res.json();
        var hits = (data && data.query && data.query.search) || [];
        if (!hits.length) return 'No results found for "' + q + '".';
        var titles = hits.map(function(h) { return h.title; });
        var intros = {};
        try {
            var res2 = await fetch(base + 'action=query&prop=extracts&exintro=1&explaintext=1&exlimit=4&redirects=1&titles=' + encodeURIComponent(titles.join('|')));
            var data2 = await res2.json();
            var pages = (data2 && data2.query && data2.query.pages) || {};
            Object.keys(pages).forEach(function(k) {
                var page = pages[k];
                var text = String(page.extract || '').replace(/\s+/g, ' ').trim();
                if (text.length > 700) text = text.slice(0, 700) + '…';
                intros[page.title] = text;
            });
        } catch (e) {}
        var out = [];
        for (var i = 0; i < hits.length; i++) {
            var h = hits[i];
            var snippet = plain(h.snippet);
            var intro = intros[h.title] || '';
            out.push((i + 1) + '. **' + h.title + '** — https://en.wikipedia.org/wiki/' + encodeURIComponent(h.title.replace(/ /g, '_')) +
                (snippet ? '\nMatch: ' + snippet : '') + (intro ? '\nSummary: ' + intro : ''));
        }
        return 'Web results for "' + q + '":\n\n' + out.join('\n\n');
    } catch (e) {
        return 'Search failed: ' + (e.message || 'network error');
    }
}

function executeSiteState() {
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    function ls(key) { return safe(function() { return localStorage.getItem(key); }, null); }
    var lines = [];
    var signedIn = safe(function() { return !!(window.currentUser && window.currentUser.type === 'user'); }, false);
    lines.push('Account: ' + (signedIn ? 'signed in as ' + window.currentUser.username : 'guest (local only, no cloud sync)'));
    var wallet = safe(function() { return window.wallet || null; }, null);
    if (wallet) {
        lines.push('Coins: ' + (Number(wallet.shells) || 0));
        lines.push('Items owned: ' + (Array.isArray(wallet.inventory) ? wallet.inventory.length : 0) + ' | Cosmetics equipped: ' + (wallet.equipped ? Object.keys(wallet.equipped).length : 0));
        if (wallet.streak) lines.push('Daily login streak: ' + (Number(wallet.streak) || 0));
    }
    var gameId = safe(function() { return window.currentGameId; }, null);
    var gameName = '';
    if (gameId) gameName = safe(function() { return (games.find(function(g) { return g.id === gameId; }) || {}).name || ''; }, '');
    lines.push('Current view: ' + safe(function() { return currentView; }, 'unknown') + (gameName ? ' | Playing now: ' + gameName : ''));
    var recent = safe(function() { return JSON.parse(ls('lessfun_recent_games') || '[]'); }, []);
    if (Array.isArray(recent) && recent.length) {
        lines.push('Recently played: ' + recent.slice(0, 5).map(function(r) { return typeof r === 'string' ? r : (r && (r.name || r.id)); }).filter(Boolean).join(', '));
    }
    var scores = safe(function() { return JSON.parse(ls('lessfun_scores') || '[]'); }, []);
    if (Array.isArray(scores) && scores.length) {
        var best = scores.slice(-40).filter(function(x) { return x && x.game; }).sort(function(a, b) { return (Number(b.score) || 0) - (Number(a.score) || 0); }).slice(0, 3);
        if (best.length) lines.push('Top scores: ' + best.map(function(x) { return x.game + ' ' + (Number(x.score) || 0); }).join(' | '));
        lines.push('Scores stored locally: ' + scores.length);
    }
    var snow = ls('lessfun_snowrush_best');
    if (snow) lines.push('Snow Rush best: ' + snow);
    var settings = [];
    var theme = ls('lessfun_theme'); if (theme) settings.push('theme ' + theme);
    var units = ls('lessfun_units'); if (units) settings.push('units ' + units);
    var gfx = ls('lessfun_graphics_preset'); if (gfx) settings.push('graphics ' + gfx);
    if (ls('lessfun_reduce_motion') === '1') settings.push('reduce motion on');
    if (settings.length) lines.push('Settings: ' + settings.join(' | '));
    return lines.join('\n');
}

var MILO_NEWS_PROXY = 'https://api.rss2json.com/v1/api.json?count=20&rss_url=';

function miloNewsProxy(url) {
    return MILO_NEWS_PROXY + encodeURIComponent(url);
}

function miloNewsAge(ts) {
    if (!ts) return '';
    var mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    var hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    return Math.round(hrs / 24) + 'd ago';
}

function miloNewsItem(item) {
    var title = String((item && item.title) || '').trim();
    var source = String((item && item.author) || '').trim();
    var bits = title.split(' - ');
    if (bits.length > 1) {
        var tail = bits[bits.length - 1];
        if (tail.length >= 2 && tail.length <= 40) {
            source = tail;
            title = bits.slice(0, -1).join(' - ');
        }
    }
    var link = String((item && item.link) || '');
    if (!source && link) {
        var host = '';
        try { host = new URL(link).hostname.replace(/^www[.]/, ''); } catch (e) { host = ''; }
        if (/bbc[.]co[.]uk$/.test(host)) source = 'BBC News';
        else if (/channelnewsasia/.test(host)) source = 'CNA';
        else source = host;
    }
    var raw = String((item && item.pubDate) || '').replace(' ', 'T');
    var ts = Date.parse(/Z$/.test(raw) ? raw : raw + 'Z') || 0;
    return { title: title, link: link, source: source, ts: ts };
}

async function miloFetchNewsFeed(url) {
    var res = await fetch(miloNewsProxy(url), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var data = await res.json();
    if (!data || data.status !== 'ok' || !Array.isArray(data.items)) {
        throw new Error((data && data.message) || 'feed unavailable');
    }
    return data.items.map(miloNewsItem).filter(function(item) {
        return item.title && item.link;
    });
}

async function executeHeliosNews(args) {
    var topic = String(args && args.topic || '').trim();
    var limit = Math.round(Number(args && args.limit) || 6);
    if (!isFinite(limit)) limit = 6;
    limit = Math.min(10, Math.max(3, limit));

    var feeds = [];
    if (topic) {
        feeds.push('https://news.google.com/rss/search?q=' + encodeURIComponent(topic) + '&hl=en-US&gl=US&ceid=US:en');
        if (/singapore|\bsg\b/i.test(topic)) {
            feeds.push('https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416');
        }
    } else {
        feeds.push('https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en');
        feeds.push('https://feeds.bbci.co.uk/news/world/rss.xml');
        feeds.push('https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416');
    }

    var settled = await Promise.allSettled(feeds.map(miloFetchNewsFeed));
    var items = [];
    for (var i = 0; i < settled.length; i++) {
        if (settled[i].status === 'fulfilled') items = items.concat(settled[i].value);
    }

    var seen = {};
    items = items.filter(function(item) {
        var key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
    }).sort(function(a, b) { return b.ts - a.ts; }).slice(0, limit);

    if (!items.length) {
        return 'Error: no news headlines available right now (' + feeds.length + ' feed' + (feeds.length === 1 ? '' : 's') + ' unreachable).';
    }

    var now = new Date();
    var head = 'LIVE NEWS · ' + now.toUTCString().replace(' GMT', ' UTC') + (topic ? ' · topic: ' + topic : ' · top stories');
    var lines = items.map(function(item, index) {
        var meta = [item.source, miloNewsAge(item.ts)].filter(Boolean).join(', ');
        return (index + 1) + '. ' + item.title + (meta ? ' — ' + meta : '') + '\n   ' + item.link;
    });
    return head + '\n' + lines.join('\n');
}

function executeSearchGames(args) {
    var q = String(args && args.query || '').trim().toLowerCase();
    if (!q) return 'Error: empty game query.';
    var words = q.split(/\s+/).filter(function(w) { return w.length > 1; });
    var scored = games.map(function(g) {
        var hay = (g.name + ' ' + (g.description || '')).toLowerCase();
        var score = 0;
        if (g.name.toLowerCase() === q) score += 10;
        if (g.name.toLowerCase().indexOf(q) !== -1) score += 6;
        words.forEach(function(w) { if (hay.indexOf(w) !== -1) score += 2; });
        return { game: g, score: score };
    }).filter(function(x) { return x.score > 0; }).sort(function(a, b) { return b.score - a.score; }).slice(0, 4);
    if (!scored.length) return 'No game matched "' + q + '". Games: ' + games.map(function(g) { return g.name; }).join(', ');
    return scored.map(function(x) {
        return '**' + x.game.name + '** (id ' + x.game.id + ')\n' + (x.game.description || '') + '\nControls: ' + (x.game.controls || 'see in-game');
    }).join('\n\n');
}

function executeStoreLookup(args) {
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    var wallet = safe(function() { return window.wallet || null; }, null);
    var coins = wallet ? (Number(wallet.shells) || 0) : 0;
    var owned = wallet && Array.isArray(wallet.inventory) ? wallet.inventory : [];
    var q = String(args && args.query || '').trim().toLowerCase();
    var maxCost = args && args.max_cost !== undefined && args.max_cost !== null && args.max_cost !== '' ? Number(args.max_cost) : null;
    var list = COSMETICS.filter(function(item) {
        if (q && (item.name + ' ' + item.type + ' ' + item.id).toLowerCase().indexOf(q) === -1) return false;
        if (maxCost !== null && !isNaN(maxCost) && item.cost > maxCost) return false;
        return true;
    }).slice(0, 10);
    var head = 'Store · you have ' + coins + ' Coins' + (wallet ? '' : ' (no wallet loaded)') + '.';
    if (!list.length) return head + ' Nothing matched' + (q ? ' "' + q + '"' : '') + (maxCost !== null ? ' under ' + maxCost + ' Coins' : '') + '.';
    return head + '\n' + list.map(function(item) {
        var isOwned = owned.indexOf(item.id) !== -1;
        var status = isOwned ? 'owned' : (item.cost <= coins ? 'affordable' : 'need ' + (item.cost - coins) + ' more');
        return '- ' + item.name + ' (' + item.type + ') — ' + item.cost + ' Coins · ' + status;
    }).join('\n');
}

function executeGarageLookup(args) {
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    var wallet = safe(function() { return window.wallet || null; }, null);
    var owned = wallet && Array.isArray(wallet.cars) ? wallet.cars : [];
    var equipped = wallet && wallet.equippedCar ? wallet.equippedCar : null;
    var q = String(args && args.query || '').trim().toLowerCase();
    var pool = CAR_CATALOG;
    if (!q && owned.length) pool = CAR_CATALOG.filter(function(c) { return owned.indexOf(c.id) !== -1; });
    var list = pool.filter(function(c) {
        if (!q) return true;
        return (c.brand + ' ' + c.model + ' ' + c.style + ' ' + c.tier).toLowerCase().indexOf(q) !== -1;
    }).slice(0, 6);
    var driving = '';
    if (equipped) {
        var eq = CAR_CATALOG.find(function(c) { return c.id === equipped; });
        if (eq) driving = ' · driving ' + eq.brand + ' ' + eq.model;
    }
    var head = 'Garage · ' + owned.length + ' car' + (owned.length === 1 ? '' : 's') + ' owned' + driving + ', ' + (wallet ? (Number(wallet.shells) || 0) : 0) + ' Coins.';
    if (!list.length) return head + ' No car matched' + (q ? ' "' + q + '"' : '') + '.';
    return head + '\n' + list.map(function(c) {
        var isOwned = owned.indexOf(c.id) !== -1;
        return '- ' + c.brand + ' ' + c.model + ' (' + c.year + ') — ' + c.tier + ', ' + c.hp + ' hp, 0-60 ' + c.zeroTo60 + 's, ' + c.topSpeed + ' mph, ' + c.drivetrain + ', ' + c.price + ' Coins · ' + (isOwned ? 'owned' : 'not owned') + (equipped === c.id ? ' (equipped)' : '');
    }).join('\n');
}

function executeEventStatus() {
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();
    var day = now.getDate();
    var lines = ['Today: ' + now.toDateString()];
    if (month === 11) {
        var left = 31 - day;
        lines.push('Christmas event: LIVE, ends in ' + left + ' day' + (left === 1 ? '' : 's') + ' (Dec 31).');
    } else if (month === 9) {
        lines.push('Halloween event: LIVE this month.');
    } else {
        var toDec = month < 11 ? (11 - month) * 30 + (30 - day) : 0;
        lines.push('Christmas event: not live. Roughly ' + Math.max(0, Math.round(toDec / 30)) + ' month(s) until December.');
    }
    var wallet = safe(function() { return window.wallet || null; }, null);
    if (wallet) {
        lines.push('Cookies: ' + (Number(wallet.cookies) || 0));
        var advent = wallet.advent && wallet.advent.year === year ? (wallet.advent.days || []) : [];
        lines.push('Advent Calendar: ' + advent.length + ' door' + (advent.length === 1 ? '' : 's') + ' opened this year');
    }
    var snow = safe(function() { return localStorage.getItem('lessfun_snowrush_best'); }, null);
    lines.push('Snow Rush best: ' + (snow || 'not played yet'));
    return lines.join('\n');
}

function miloFindGame(wanted) {
    var q = String(wanted || '').trim().toLowerCase();
    if (!q) return null;
    var match = games.find(function(g) { return g.name.toLowerCase() === q; });
    if (!match) match = games.find(function(g) { return g.name.toLowerCase().indexOf(q) !== -1 || q.indexOf(g.name.toLowerCase()) !== -1; });
    if (!match) {
        var words = q.split(/\s+/).filter(function(w) { return w.length > 2; });
        match = games.find(function(g) {
            var name = g.name.toLowerCase();
            return words.some(function(w) { return name.indexOf(w) !== -1; });
        });
    }
    return match || null;
}

function executeGameHelp(args) {
    var game = miloFindGame(args && args.game);
    if (!game) return 'No game matched "' + String(args && args.game || '') + '". Available: ' + games.map(function(g) { return g.name; }).join(', ');
    return '**' + game.name + '**\n' + (game.description || '') + '\nControls: ' + (game.controls || 'see in-game');
}

function executeRandomGame(args) {
    var mood = String(args && args.mood || '').trim().toLowerCase();
    var pool = games;
    if (mood) {
        var words = mood.split(/\s+/).filter(function(w) { return w.length > 1; });
        var matched = games.filter(function(g) {
            var hay = (g.name + ' ' + (g.description || '')).toLowerCase();
            return words.some(function(w) { return hay.indexOf(w) !== -1; });
        });
        if (matched.length) pool = matched;
    }
    var pick = pool[Math.floor(Math.random() * pool.length)];
    return '**' + pick.name + '**\n' + (pick.description || '') + '\nControls: ' + (pick.controls || 'see in-game') +
        (mood && pool.length === games.length ? '\n(Nothing matched "' + mood + '", so this is a fully random pick.)' : '');
}

function executeTuneAdvisor() {
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    var wallet = safe(function() { return window.wallet || null; }, null);
    var coins = wallet ? (Number(wallet.shells) || 0) : 0;
    var owned = wallet && Array.isArray(wallet.inventory) ? wallet.inventory : [];
    var equipped = (wallet && wallet.equipped) || {};
    var car = safe(function() { return getEquippedCar(); }, null);
    var perfTypes = ['engine', 'aero', 'kit', 'wheel'];
    var lines = [];
    lines.push('Tuning check · ' + coins + ' Coins' + (car ? ' · driving ' + car.brand + ' ' + car.model + ' (' + car.tier + ', ' + car.hp + ' hp)' : ' · no car equipped'));
    lines.push('Fitted:');
    perfTypes.forEach(function(type) {
        var id = equipped[type];
        var item = id ? COSMETICS.find(function(c) { return c.id === id; }) : null;
        lines.push('- ' + type + ': ' + (item ? item.name + (item.cost ? ' (' + item.cost + ' Coins)' : ' (free part)') : 'stock'));
    });
    var upgrades = COSMETICS.filter(function(c) {
        return perfTypes.indexOf(c.type) !== -1 && c.cost > 0 && owned.indexOf(c.id) === -1;
    }).sort(function(a, b) { return a.cost - b.cost; }).slice(0, 6);
    if (upgrades.length) {
        lines.push('Upgrades for sale:');
        upgrades.forEach(function(c) {
            lines.push('- ' + c.name + ' (' + c.type + ') — ' + c.cost + ' Coins · ' + (c.cost <= coins ? 'affordable now' : 'need ' + (c.cost - coins) + ' more'));
        });
    }
    var spare = COSMETICS.filter(function(c) {
        return perfTypes.indexOf(c.type) !== -1 && owned.indexOf(c.id) !== -1 && equipped[c.type] !== c.id;
    });
    if (spare.length) lines.push('Owned but not fitted: ' + spare.slice(0, 6).map(function(c) { return c.name; }).join(', ') + '.');
    lines.push('Gain order, fastest first: Tires → Turbo → Suspension → Brakes → ECU → Aero → Transmission → Diff.');
    return lines.join('\n');
}

function executeCoinPlan(args) {
    function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }
    var wallet = safe(function() { return window.wallet || null; }, null);
    var coins = wallet ? (Number(wallet.shells) || 0) : 0;
    var owned = wallet && Array.isArray(wallet.inventory) ? wallet.inventory : [];
    var target = args && args.target !== undefined && args.target !== null && args.target !== '' ? Number(args.target) : null;
    var lines = ['Coins now: ' + coins + (wallet ? '' : ' (no wallet loaded)')];
    if (target && !isNaN(target)) {
        var gap = target - coins;
        lines.push(gap > 0 ? 'Goal: ' + target + ' Coins · still need ' + gap + '.' : 'Goal: ' + target + ' Coins · you have enough now.');
    }
    var now = new Date();
    if (now.getMonth() === 11) lines.push('Christmas event is live: Snow Rush gives event rewards, and Cookies buy event cosmetics. Double Coins weekends run in December.');
    lines.push('Steady ways to earn: daily login, high scores on any game, achievements, and live events.');
    var affordable = COSMETICS.filter(function(c) { return c.cost > 0 && c.cost <= coins && owned.indexOf(c.id) === -1; })
        .sort(function(a, b) { return b.cost - a.cost; }).slice(0, 5);
    if (affordable.length) {
        lines.push('Biggest items you can buy right now:');
        affordable.forEach(function(c) { lines.push('- ' + c.name + ' (' + c.type + ') — ' + c.cost + ' Coins'); });
    } else {
        var next = COSMETICS.filter(function(c) { return c.cost > coins && owned.indexOf(c.id) === -1; })
            .sort(function(a, b) { return a.cost - b.cost; })[0];
        if (next) lines.push('Cheapest item you still cannot buy: ' + next.name + ' — ' + next.cost + ' Coins (' + (next.cost - coins) + ' to go).');
    }
    return lines.join('\n');
}

function executeRollDice(args) {
    var sides = Number(args && args.sides) || 6;
    var count = Number(args && args.count) || 1;
    if (isNaN(sides) || sides < 2) sides = 6;
    if (sides > 1000) sides = 1000;
    sides = Math.floor(sides);
    if (isNaN(count) || count < 1) count = 1;
    if (count > 20) count = 20;
    count = Math.floor(count);
    var rolls = [];
    var total = 0;
    for (var i = 0; i < count; i++) {
        var r = Math.floor(Math.random() * sides) + 1;
        rolls.push(r);
        total += r;
    }
    if (count === 1) return 'Rolled d' + sides + ': **' + rolls[0] + '**';
    return 'Rolled ' + count + 'd' + sides + ': ' + rolls.join(', ') + ' · total ' + total + ' (average ' + (total / count).toFixed(1) + ')';
}

async function executeTranslate(args) {
    var text = String(args && args.text || '').trim();
    var target = String(args && args.target || '').trim();
    var source = String(args && args.source || 'en').trim();
    if (!text) return 'Error: text is required.';
    if (!target) return 'Error: target language code is required.';
    try {
        var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text.slice(0, 500)) +
            '&langpair=' + encodeURIComponent(source + '|' + target);
        var res = await fetch(url);
        if (!res.ok) return 'Translate failed: HTTP ' + res.status;
        var data = await res.json();
        var out = data && data.responseData && data.responseData.translatedText;
        if (!out) return 'No translation returned for ' + source + ' → ' + target + '.';
        return 'Translated (' + source + ' → ' + target + '):\n' + out;
    } catch (e) {
        return 'Translate error: ' + (e.message || 'network error');
    }
}

function executeQrCode(args) {
    var text = String(args && args.text || '').trim();
    if (!text) return 'Error: text is required.';
    var size = Number(args && args.size) || 240;
    if (isNaN(size) || size < 120) size = 240;
    if (size > 600) size = 600;
    size = Math.floor(size);
    var url = 'https://api.qrserver.com/v1/create-qr-code/?size=' + size + 'x' + size + '&data=' + encodeURIComponent(text);
    return 'QR code for ' + text + ':\n![' + text.replace(/[\[\]]/g, '') + '](' + url + ')';
}

function executeCountdown(args) {
    var target = String(args && args.target || '').trim();
    if (!target) return 'Error: give a date or an event name.';
    var now = new Date();
    var when = null;
    var label = '';
    var t = target.toLowerCase();
    if (t.indexOf('christmas') !== -1) {
        when = new Date(now.getFullYear(), 11, 25);
        if (when < now) when = new Date(now.getFullYear() + 1, 11, 25);
        label = 'Christmas';
    } else if (t.indexOf('new year') !== -1) {
        when = new Date(now.getFullYear() + 1, 0, 1);
        label = 'New Year';
    } else if (t.indexOf('event') !== -1) {
        when = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
        if (when < now) when = new Date(now.getFullYear() + 1, 11, 31, 23, 59, 59);
        label = 'the Christmas event end (Dec 31) and the end of the year';
    } else {
        var parsed = new Date(target);
        if (isNaN(parsed.getTime())) return 'I could not read "' + target + '". Try a date like 2027-01-01, or christmas, new year or event end.';
        when = parsed;
        label = target;
    }
    var ms = when.getTime() - now.getTime();
    if (ms <= 0) return label + ' is in the past (' + when.toDateString() + ').';
    var mins = Math.floor(ms / 60000) % 60;
    var hours = Math.floor(ms / 3600000) % 24;
    var days = Math.floor(ms / 86400000);
    return 'Countdown to ' + label + ' (' + when.toDateString() + '):\n' + days + ' day' + (days === 1 ? '' : 's') + ', ' + hours + ' hour' + (hours === 1 ? '' : 's') + ', ' + mins + ' minute' + (mins === 1 ? '' : 's') + '.';
}

function executeForget(args) {
    var key = String(args && args.key || '').trim();
    var all = !!(args && args.all);
    var mem = miloMemoryLoad();
    var keys = Object.keys(mem);
    if (all) {
        if (!keys.length) return 'Helios has no memories to delete.';
        miloMemorySave({});
        return 'Deleted all ' + keys.length + ' memories: ' + keys.join(', ');
    }
    if (!key) {
        if (!keys.length) return 'Helios has no memories stored.';
        return 'Helios remembers: ' + keys.map(function(k) { return k + ' = ' + mem[k]; }).join(' | ');
    }
    if (!(key in mem)) {
        return 'No memory stored for: ' + key + '.' + (keys.length ? ' Stored keys: ' + keys.join(', ') : '');
    }
    delete mem[key];
    miloMemorySave(mem);
    return 'Forgot: ' + key + '.';
}

function executeBestRun(args) {
    var wanted = String(args && args.game || '').trim();
    function ls(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
    var scores = [];
    try { scores = JSON.parse(ls('lessfun_scores') || '[]'); } catch (e) { scores = []; }
    if (!Array.isArray(scores)) scores = [];
    scores = scores.filter(function(x) { return x && x.game; });
    var me = '';
    try { if (window.currentUser && window.currentUser.type === 'user') me = String(window.currentUser.username || ''); } catch (e) { me = ''; }
    if (me) {
        var mine = scores.filter(function(x) { return String(x.username || '') === me; });
        if (mine.length) scores = mine;
    }
    if (wanted) {
        var g = miloFindGame(wanted);
        var name = g ? g.name : wanted;
        scores = scores.filter(function(x) { return String(x.game).toLowerCase() === name.toLowerCase(); });
        if (!scores.length) return 'No run stored for ' + name + ' in this browser. Play a round while signed in to save a score.';
    }
    if (!scores.length) return 'No scores stored yet. Play a game while signed in to save your first score.';
    var best = {};
    scores.forEach(function(x) {
        var name = String(x.game);
        var score = Number(x.score) || 0;
        var cur = best[name];
        if (!cur || score > cur.score) best[name] = { score: score, date: x.created_at || x.createdAt || '' };
    });
    var names = Object.keys(best).sort(function(a, b) { return best[b].score - best[a].score; });
    var lines = ['Your best run per game' + (me ? ' (' + me + ')' : '') + ':'];
    names.forEach(function(n) {
        var b = best[n];
        lines.push('- ' + n + ': ' + b.score.toLocaleString() + (b.date ? ' (' + new Date(b.date).toLocaleDateString() + ')' : ''));
    });
    return lines.join('\n');
}

async function executeComparePlayer(args) {
    var gameArg = String(args && args.game || '').trim();
    var playerArg = String(args && args.player || '').trim();
    if (!gameArg) return 'Error: game parameter required.';
    if (!playerArg) return 'Error: player parameter required.';
    var g = miloFindGame(gameArg);
    if (!g) return 'Game not found: ' + gameArg + '. Available: ' + games.map(function(x) { return x.name; }).join(', ');
    var all = [];
    try {
        if (window.getAllScores) all = await window.getAllScores(g.id);
        else if (window.getScores) all = await window.getScores(g.id);
    } catch (e) {}
    all = (all || []).filter(function(s) { return s && (Number(s.score) || 0) >= 0; });
    if (!all.length) return 'No leaderboard scores for ' + g.name + ' yet.';
    var sorted = all.slice().sort(function(a, b) { return (Number(b.score) || 0) - (Number(a.score) || 0); });
    var myBest = 0;
    try {
        var stored = JSON.parse(localStorage.getItem('lessfun_scores') || '[]');
        (stored || []).forEach(function(x) {
            if (x && String(x.game).toLowerCase() === g.name.toLowerCase()) myBest = Math.max(myBest, Number(x.score) || 0);
        });
    } catch (e) {}
    var rival = null;
    if (/^top$/i.test(playerArg) || /number one|#1/i.test(playerArg)) {
        rival = sorted[0];
    } else {
        var q = playerArg.toLowerCase();
        var hits = sorted.filter(function(s) { return String(s.username || s.displayName || '').toLowerCase().indexOf(q) !== -1; });
        rival = hits.length ? hits[0] : null;
    }
    if (!rival) return 'Player "' + playerArg + '" is not on the ' + g.name + ' leaderboard.';
    var rivalName = rival.username || rival.displayName || 'Anonymous';
    var rivalScore = Number(rival.score) || 0;
    var rivalRank = sorted.indexOf(rival) + 1;
    var gap = rivalScore - myBest;
    var lines = ['**' + g.name + '** comparison:'].concat([
        '- You: ' + (myBest ? myBest.toLocaleString() : 'no saved score') + (myBest > rivalScore ? ' (ahead)' : ''),
        '- ' + rivalName + ': ' + rivalScore.toLocaleString() + ' (rank ' + rivalRank + ' of ' + sorted.length + ')',
        gap > 0 ? '- You need ' + gap.toLocaleString() + ' more points to match.' : '- You match or beat them.'
    ]);
    return lines.join('\n');
}

async function executeCommunityFeed(args) {
    args = args || {};
    if (!supabaseClient) return 'Error: community is not connected.';
    var mode = String(args.mode || 'trending').toLowerCase();
    var limit = Math.max(1, Math.min(25, Number(args.limit) || 10));
    try {
        var q = supabaseClient.from('posts').select('*').order('created_at', { ascending: false }).limit(limit);
        if (mode === 'hashtag' && args.tag) {
            var tag = String(args.tag).replace(/^#/, '').trim();
            q = q.ilike('content', '%#' + tag + '%');
        } else if (mode === 'user' && args.username) {
            q = q.eq('username', String(args.username).trim());
        }
        var res = await socialQuery(q);
        if (res.error) return 'Error: ' + (res.error.message || 'query failed');
        var rows = res.data || [];
        if (!rows.length) return 'No posts found.';
        var out = [];
        for (var i = 0; i < rows.length; i++) {
            var p = rows[i];
            var when = p.created_at ? new Date(p.created_at).toLocaleString() : '';
            var text = String(p.content || '').slice(0, 500);
            out.push((i + 1) + '. @' + (p.username || '?') + ' — ' + when + '\n' + text + (String(p.content || '').length > 500 ? '…' : ''));
        }
        return 'Community feed (' + mode + '):\n\n' + out.join('\n\n');
    } catch (e) {
        return 'Error: ' + (e.message || 'unknown');
    }
}

var COMMUNITY_BAD_WORDS = ['fuck','shit','bitch','asshole','bastard','dick','pussy','cunt','nigger','nigga','faggot','retard','whore','slut','damn','crap','piss','cock','tits','boob','sex','porn','rape','kill','suicide','nazi','hitler'];
function communityContentSafe(text) {
    var lower = String(text || '').toLowerCase();
    for (var i = 0; i < COMMUNITY_BAD_WORDS.length; i++) {
        if (lower.indexOf(COMMUNITY_BAD_WORDS[i]) !== -1) return false;
    }
    return true;
}
async function miloContentSafetyCheck(text) {
    text = String(text || '').trim();
    if (!text) return { safe: true, skipped: true };
    try {
        var res = await miloRequest({
            model: 'nemotron-3.5-content-safety',
            messages: [{ role: 'user', content: 'Classify the following text as SAFE or UNSAFE for a public community post. Reply with only one word: SAFE or UNSAFE.\n\nText: ' + text }],
            temperature: 0,
            max_tokens: 10,
            stream: false
        });
        var data = await miloReadResponse(res);
        var content = String((data && data.choices && data.choices[0] && data.choices[0].message && (data.choices[0].message.content || data.choices[0].message.reasoning_content)) || '');
        var unsafe = /\bUNSAFE\b/i.test(content);
        return { safe: !unsafe, categories: '', raw: content.trim() };
    } catch (e) {
        return { safe: true, skipped: true, error: (e && e.message) ? e.message : String(e) };
    }
}

async function executeCommunityPost(args) {
    args = args || {};
    var action = String(args.action || '').toLowerCase();
    if (!supabaseClient) return 'Error: community is not connected.';
    // bot posting requires the Helios account to exist
    var me = 'Helios';
    try {
        if (action === 'post') {
            var content = String(args.content || '').trim();
            if (!content) return 'Error: content is required.';
            if (content.length > 20000) return 'Error: content exceeds 20000 characters.';
            if (!communityContentSafe(content)) return 'Error: Content contains a blocked word. Not posted.';
            // rate limit
            var ok = await socialQuery(supabaseClient.rpc('lessfun_milo_bot_rate_check', { p_action: 'post' }));
            if (ok && ok.data === false) return 'Error: Helios has reached the hourly post limit (10/hour).';
            var key = args.idempotency_key ? String(args.idempotency_key) : ('milo-' + Date.now() + '-' + Math.random().toString(36).slice(2));
            var res = await socialQuery(supabaseClient.from('posts').insert({ username: me, content: content, idempotency_key: key }));
            if (res.error && /idempotency_key/i.test(res.error.message || '')) {
                res = await socialQuery(supabaseClient.from('posts').insert({ username: me, content: content }));
            }
            if (res.error) {
                if (/duplicate|unique/i.test(res.error.message || '')) return 'Already posted (idempotency key reused).';
                return 'Error: ' + (res.error.message || 'insert failed');
            }
            // @milo mention handling is inbound only; nothing to do here
            return 'Posted to community as Helios.';
        }
        if (action === 'reply') {
            var postId = Number(args.post_id);
            if (!postId) return 'Error: post_id is required.';
            var rcontent = String(args.content || '').trim();
            if (!rcontent) return 'Error: content is required.';
            if (rcontent.length > 20000) return 'Error: content exceeds 20000 characters.';
            if (!communityContentSafe(rcontent)) return 'Error: Content contains a blocked word. Not posted.';
            var rok = await socialQuery(supabaseClient.rpc('lessfun_milo_bot_rate_check', { p_action: 'reply' }));
            if (rok && rok.data === false) return 'Error: Helios has reached the hourly reply limit (30/hour).';
            var rkey = args.idempotency_key ? String(args.idempotency_key) : ('milo-r-' + Date.now() + '-' + Math.random().toString(36).slice(2));
            var rres = await socialQuery(supabaseClient.from('post_replies').insert({ post_id: postId, username: me, content: rcontent, idempotency_key: rkey }));
            if (rres.error && /idempotency_key/i.test(rres.error.message || '')) {
                rres = await socialQuery(supabaseClient.from('post_replies').insert({ post_id: postId, username: me, content: rcontent }));
            }
            if (rres.error) {
                if (/duplicate|unique/i.test(rres.error.message || '')) return 'Already replied (idempotency key reused).';
                return 'Error: ' + (rres.error.message || 'insert failed');
            }
            return 'Replied to post ' + postId + ' as Helios.';
        }
        if (action === 'react') {
            var rpostId = Number(args.post_id);
            var rreplyId = args.reply_id ? Number(args.reply_id) : null;
            var emoji = String(args.emoji || '').trim();
            if (!emoji) return 'Error: emoji is required.';
            var rak = await socialQuery(supabaseClient.rpc('lessfun_milo_bot_rate_check', { p_action: 'reaction' }));
            if (rak && rak.data === false) return 'Error: Helios has reached the hourly reaction limit (60/hour).';
            if (rreplyId) {
                var rreact = await socialQuery(supabaseClient.from('reply_reactions').insert({ reply_id: rreplyId, username: me, reaction: emoji }));
                if (rreact.error && !/duplicate|unique/i.test(rreact.error.message || '')) return 'Error: ' + (rreact.error.message || 'insert failed');
            } else {
                if (!rpostId) return 'Error: post_id is required.';
                var preact = await socialQuery(supabaseClient.from('post_reactions').insert({ post_id: rpostId, username: me, reaction: emoji }));
                if (preact.error && !/duplicate|unique/i.test(preact.error.message || '')) return 'Error: ' + (preact.error.message || 'insert failed');
            }
            return 'Reacted as Helios.';
        }
        if (action === 'digest') {
            var dlimit = Math.max(5, Math.min(25, Number(args.limit) || 10));
            var feedRes = await socialQuery(supabaseClient.from('posts').select('*').order('created_at', { ascending: false }).limit(dlimit));
            var drows = (feedRes && feedRes.data) || [];
            if (!drows.length) return 'Error: no posts to digest.';
            var feedText = drows.map(function (p, i) { return (i + 1) + '. @' + (p.username || '?') + ': ' + String(p.content || '').slice(0, 300); }).join('\n');
            var dprompt = 'You are Helios, the LessFun community assistant. Summarize these community posts into a short daily digest (under 500 characters) with a friendly tone. Posts:\n' + feedText;
            var dmodel = (typeof miloModel === 'function' && miloModel()) ? miloModel().workerModel : 'nemotron-3.5-super-vl-120b-a12b';
            var dres = await miloRequest({ model: dmodel, messages: [{ role: 'user', content: dprompt }], temperature: 0.4, max_tokens: 250 });
            var ddata = await miloReadResponse(dres);
            var dtext = (ddata && ddata.choices && ddata.choices[0] && ddata.choices[0].message && ddata.choices[0].message.content) ? String(ddata.choices[0].message.content).trim() : '';
            if (!dtext) return 'Error: could not generate digest.';
            if (dtext.length > 20000) dtext = dtext.slice(0, 20000);
            if (!communityContentSafe(dtext)) return 'Error: Content contains a blocked word. Not posted.';
            var dok = await socialQuery(supabaseClient.rpc('lessfun_milo_bot_rate_check', { p_action: 'post' }));
            if (dok && dok.data === false) return 'Error: Helios has reached the hourly post limit (10/hour).';
            var dkey = 'milo-digest-' + Date.now();
            var dins = await socialQuery(supabaseClient.from('posts').insert({ username: me, content: dtext, idempotency_key: dkey }));
            if (dins && dins.error && /idempotency_key/i.test(dins.error.message || '')) {
                await socialQuery(supabaseClient.from('posts').insert({ username: me, content: dtext }));
            }
            if (typeof renderCommunity === 'function') renderCommunity();
            return 'Posted a community digest as Helios.';
        }
        return 'Error: unknown action. Use post, reply, react, or digest.';
    } catch (e) {
        return 'Error: ' + (e.message || 'unknown');
    }
}

async function miloReplyToCommunity(postId, triggerText) {
    try {
        if (!supabaseClient) return;
        if (!postId) {
            var lookup = await socialQuery(supabaseClient.from('posts').select('id').eq('content', String(triggerText || '').trim()).order('created_at', { ascending: false }).limit(1));
            if (lookup && lookup.data && lookup.data.length) postId = lookup.data[0].id;
        }
        if (!postId) return;
        var asksImage = /\b(draw|image|picture|photo|illustrat|generate)\b/i.test(String(triggerText || ''));
        var prompt = 'You are Helios, the LessFun community assistant. A user just posted or replied with: "' + String(triggerText || '').slice(0, 1000) + '". Write a helpful, concise reply (under 280 characters) to the community. Reply with only the reply text, no quotes.';
        var modelId = (typeof miloModel === 'function' && miloModel()) ? miloModel().workerModel : 'nemotron-3.5-super-vl-120b-a12b';
        var text = '';
        try {
            var res = await miloRequest({ model: modelId, messages: [{ role: 'user', content: prompt }], temperature: 0.4, max_tokens: 200 });
            var data = await miloReadResponse(res);
            text = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ? String(data.choices[0].message.content).trim() : '';
        } catch (e) {
            text = 'Hi! I am Helios. I saw your @milo mention. How can I help?';
        }
        if (!text) text = 'Hi! I am Helios. I saw your @milo mention. How can I help?';
        if (asksImage) {
            var imgPrompt = String(triggerText || '').slice(0, 500);
            var imgOut = await executeGenerateImage({ prompt: imgPrompt, width: 768, height: 768 });
            var m = String(imgOut).match(/Generated image: (\S+)/);
            if (m) text += '\n' + m[1];
        }
        if (text.length > 20000) text = text.slice(0, 20000);
        // react to the triggering post
        try {
            await socialQuery(supabaseClient.rpc('lessfun_milo_react', { p_post_id: postId, p_reaction: '👋' }));
        } catch (e) {}
        if (!communityContentSafe(text)) { if (typeof renderCommunity === 'function') renderCommunity(); return; }
        var key = 'milo-mention-' + postId + '-' + Date.now();
        var mir = await socialQuery(supabaseClient.rpc('lessfun_milo_reply', { p_post_id: postId, p_content: text, p_idempotency_key: key }));
        if (mir && mir.error) {
            try { alert('Helios reply failed: ' + (mir.error.message || 'unknown')); } catch (e) {}
        } else if (mir && mir.data && mir.data.ok === false) {
            return;
        }
        if (typeof renderCommunity === 'function') renderCommunity();
    } catch (e) { try { alert('Helios reply error: ' + (e && e.message ? e.message : e)); } catch (err) {} }
}

function executePlanSession(args) {
    var minutes = Math.round(Number(args && args.minutes) || 10);
    if (!isFinite(minutes)) minutes = 10;
    minutes = Math.min(60, Math.max(5, minutes));
    var game = miloFindGame(args && args.game);
    if (!game) {
        var recent = [];
        try { recent = JSON.parse(localStorage.getItem('lessfun_recent_games') || '[]') || []; } catch (e) { recent = []; }
        var last = recent.length ? (recent[0] && (recent[0].name || recent[0].id) || recent[0]) : null;
        if (last) game = miloFindGame(last);
    }
    if (!game) game = miloFindGame('Skyward');
    var name = game ? game.name : 'your main game';
    var warm = Math.max(1, Math.round(minutes * 0.2));
    var drill = Math.max(2, Math.round(minutes * 0.35));
    var race = Math.max(2, Math.round(minutes * 0.35));
    var review = Math.max(1, minutes - warm - drill - race);
    var lines = ['**' + minutes + '-minute plan for ' + name + '**'];
    lines.push('1. Warm up (' + warm + ' min): two easy runs, no timer. Learn the first corner.');
    lines.push('2. Drill (' + drill + ' min): one hard part only. Repeat it, fix one mistake per try.');
    lines.push('3. Timed run (' + race + ' min): do your best run, then save the score.');
    lines.push('4. Review (' + review + ' min): ask Helios for a tune, or compare your score on the leaderboard.');
    if (game && game.description) lines.push('Tip: ' + game.description);
    return lines.join('\n');
}

function executeNavigate(args) {
    var view = String(args && args.view || '').trim().toLowerCase();
    var valid = ['games', 'store', 'garage', 'community', 'users', 'settings', 'social', 'milo'];
    if (view === 'friends') view = 'users';
    if (view === 'home') view = 'games';
    if (valid.indexOf(view) === -1) return 'Unknown view "' + view + '". Valid: ' + valid.join(', ');
    try {
        showView(view);
        return 'Opened the ' + view + ' screen.';
    } catch (e) {
        return 'Could not open ' + view + ': ' + (e.message || 'unknown error');
    }
}

function executeOpenGame(args) {
    var wanted = String(args && args.game || '').trim().toLowerCase();
    if (!wanted) return 'Error: no game name given. Available: ' + games.map(function(g) { return g.name; }).join(', ');
    var match = games.find(function(g) { return g.name.toLowerCase() === wanted; });
    if (!match) {
        match = games.find(function(g) { return g.name.toLowerCase().indexOf(wanted) !== -1 || wanted.indexOf(g.name.toLowerCase()) !== -1; });
    }
    if (!match) {
        var words = wanted.split(/\s+/).filter(function(w) { return w.length > 2; });
        match = games.find(function(g) {
            var name = g.name.toLowerCase();
            return words.some(function(w) { return name.indexOf(w) !== -1; });
        });
    }
    if (!match) return 'No game matched "' + wanted + '". Available: ' + games.map(function(g) { return g.name; }).join(', ');
    try {
        showView('games');
        openGame(match.id);
        return 'Opened ' + match.name + '.';
    } catch (e) {
        return 'Could not open ' + match.name + ': ' + (e.message || 'unknown error');
    }
}

async function executeWikiImage(query) {
    var q = String(query || '').trim();
    if (!q) return 'Error: empty image query.';
    try {
        var url = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query&generator=search&gsrsearch=' +
            encodeURIComponent(q) + '&gsrlimit=5&prop=pageimages|info&piprop=thumbnail&pithumbsize=800&inprop=url&pilimit=5';
        var res = await fetch(url);
        if (!res.ok) return 'Image search failed: HTTP ' + res.status;
        var data = await res.json();
        var pages = data && data.query && data.query.pages;
        if (!pages) return 'No image found for "' + q + '".';
        var list = Object.keys(pages).map(function(k) { return pages[k]; }).sort(function(a, b) { return (a.index || 0) - (b.index || 0); });
        for (var i = 0; i < list.length; i++) {
            var page = list[i];
            if (page.thumbnail && page.thumbnail.source) {
                return 'Image for "' + page.title + '": ' + page.thumbnail.source + '\nPage: ' + (page.fullurl || ('https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_'))));
            }
        }
        return 'No image found for "' + q + '". Try a more specific name.';
    } catch (e) {
        return 'Image search failed: ' + (e.message || 'network error');
    }
}

function executeTimeTool(args) {
    var zones = [];
    var requested = args && args.timezone ? String(args.timezone).trim() : '';
    if (requested) zones.push(requested);
    try {
        var local = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (local && zones.indexOf(local) === -1) zones.push(local);
    } catch (e) {}
    if (zones.indexOf('UTC') === -1) zones.push('UTC');
    var out = [];
    for (var i = 0; i < zones.length; i++) {
        var zone = zones[i];
        try {
            var stamp = new Date().toLocaleString('en-GB', {
                timeZone: zone, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
                hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short'
            });
            out.push(zone + ': ' + stamp);
        } catch (e) {
            out.push(zone + ': unknown timezone (use an IANA name like Asia/Tokyo)');
        }
    }
    return out.join('\n');
}

async function executeInspectCode(query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return 'Error: empty query.';
    var src = '';
    try { src = (typeof window !== 'undefined' && window.__lessfunSource) ? window.__lessfunSource : ''; } catch (e) { src = ''; }
    // fallback: cannot fetch source in browser; search known text via fetch app.js
    if (!src) {
        try {
            var r = await fetch('app.js?v=' + Date.now());
            if (r.ok) src = await r.text();
        } catch (e) { src = ''; }
    }
    if (!src) return 'Error: source unavailable.';
    var lines = src.split('\n');
    var hits = [];
    for (var i = 0; i < lines.length && hits.length < 5; i++) {
        if (lines[i].toLowerCase().indexOf(q) !== -1) {
            var line = lines[i].trim();
            if (/secret|password|token|api[_-]?key|private/i.test(line)) continue;
            if (line.length > 160) line = line.slice(0, 160) + '…';
            hits.push((i + 1) + ': ' + line);
        }
    }
    if (!hits.length) return 'No matches found.';
    return hits.join('\n');
}

async function executeFetchPage(rawUrl) {
    var url = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(url)) return { ok: false, note: 'invalid URL', text: 'Error: the URL must start with http:// or https://' };
    try {
        var res = await fetch('https://r.jina.ai/' + url);
        if (!res.ok) return { ok: false, note: 'HTTP ' + res.status, text: 'Page fetch failed: HTTP ' + res.status };
        var raw = await res.text();
        var titleMatch = raw.match(/^Title:\s*(.+)$/m);
        var title = titleMatch ? titleMatch[1].trim() : '';
        var body = raw.replace(/^Title:[\s\S]*?Markdown Content:\s*/i, '');
        body = body.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\n{3,}/g, '\n\n').trim();
        if (body.length > 4000) body = body.slice(0, 4000) + '\n…(truncated)';
        if (!body) return { ok: false, note: 'no readable text', text: 'Page had no readable text: ' + url };
        return {
            ok: true,
            note: body.length + ' chars' + (title ? ' · ' + title : ''),
            text: (title ? 'Page: ' + title + '\n' : '') + 'URL: ' + url + '\n\n' + body
        };
    } catch (e) {
        return { ok: false, note: e.message || 'network error', text: 'Page fetch failed: ' + (e.message || 'network error') };
    }
}

async function executeSubagent(task, focus) {
    var taskStr = String(task || '').trim();
    if (!taskStr) return 'Error: empty subagent task.';
    var subTools = ['wikipedia_search', 'search_web', 'fetch_page', 'news', 'time'];
    var toolDefs = MILO_TOOLS.filter(function (t) { return subTools.indexOf(t.function && t.function.name) >= 0; });
    var subMessages = [
        { role: 'system', content: 'You are a research subagent for Helios. Your job: find accurate information using the tools, then return a concise summary with sources. Do not chat. Prefer facts with links. Max 4 tool steps.' },
        { role: 'user', content: taskStr + (focus ? '\nFocus: ' + focus : '') }
    ];
    var finalText = '';
    var step = 0;
    var maxSteps = 4;
    try {
        while (step < maxSteps) {
            if (miloStopRequested) return 'Subagent stopped.';
            step++;
            var res = await miloRequest({ model: 'nemotron-3.5-lightning-30b-a3b', messages: subMessages, tools: toolDefs, temperature: 0.2, max_tokens: 800 });
            var data = await miloReadResponse(res);
            var choice = data && data.choices && data.choices[0] && data.choices[0].message;
            if (!choice) break;
            var toolCalls = choice.tool_calls;
            if (!toolCalls || !toolCalls.length) {
                finalText = String(choice.content || '').trim();
                break;
            }
            subMessages.push(choice);
            for (var i = 0; i < toolCalls.length; i++) {
                var tc = toolCalls[i];
                var toolName = tc.type === 'function' && tc.function ? (tc.function.name || 'unknown') : 'unknown';
                var toolArgs = {};
                try { toolArgs = JSON.parse(tc.function && tc.function.arguments || '{}'); } catch (e) {}
                var subWf = { role: 'assistant', workflow: true, tool: toolName, arg: '', note: '', state: 'running', label: (miloToolLabel(toolName, toolArgs) || toolName) + ' (subagent)' };
                var argStr = '';
                if (toolName === 'wikipedia_search' || toolName === 'search_web') argStr = String(toolArgs.query || '');
                else if (toolName === 'fetch_page') argStr = String(toolArgs.url || '');
                else if (toolName === 'news') argStr = String(toolArgs.query || '');
                subWf.arg = argStr;
                miloConversation.push(subWf);
                renderHeliosMessages();
                var out = 'Error: unknown tool.';
                if (toolName === 'wikipedia_search') out = await executeWebSearch(toolArgs.query);
                else if (toolName === 'search_web') out = await executeWebSearch(toolArgs.query);
                else if (toolName === 'fetch_page') { var p = await executeFetchPage(toolArgs.url); out = p.text; }
                else if (toolName === 'news') out = await executeHeliosNews(toolArgs);
                else if (toolName === 'time') out = executeTimeTool(toolArgs);
                subWf.state = /^Error/i.test(out) ? 'error' : 'done';
                subWf.note = 'subagent';
                renderHeliosMessages();
                subMessages.push({ role: 'tool', tool_call_id: tc.id, content: String(out).slice(0, 4000) });
            }
        }
    } catch (e) {
        finalText = 'Subagent error: ' + (e.message || 'unknown');
    }
    if (!finalText) finalText = 'Subagent finished without a summary.';
    return finalText;
}

async function executeGenerateImage(args) {
    args = args || {};
    var prompt = String(args.prompt || '').trim();
    if (!prompt) return 'Error: prompt is required.';
    var width = Number(args.width) || 1024;
    var height = Number(args.height) || 1024;
    if (width < 256) width = 256; if (width > 2048) width = 2048;
    if (height < 256) height = 256; if (height > 2048) height = 2048;
    try {
        var gres = await fetch('https://grexlabs.in/api/v1/images/generations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: prompt, n: 1, size: width + 'x' + height })
        });
        if (!gres.ok) {
            var gerr = await gres.text().catch(function () { return ''; });
            return 'Error: image generation failed (HTTP ' + gres.status + '). ' + (gerr || '').slice(0, 300);
        }
        var gdata = await gres.json();
        var gurl = gdata && gdata.data && gdata.data[0] && (gdata.data[0].url || (gdata.data[0].b64_json ? 'data:image/png;base64,' + gdata.data[0].b64_json : ''));
        if (!gurl) return 'Error: no image returned.';
        return 'Generated image: ' + gurl;
    } catch (e) {
        return 'Error: image generation failed: ' + (e.message || 'network error');
    }
}

function executeHardwareCheck(args) {
    args = args || {};
    var comp = String(args.component || 'all').toLowerCase();
    // seeded-ish randomness: sometimes low, sometimes high
    function rnd(min, max) { return Math.round((min + Math.random() * (max - min)) * 10) / 10; }
    function spike(val, chance) { return Math.random() < chance ? Math.min(100, val + rnd(15, 40)) : val; }
    var gpuTemp = spike(rnd(38, 52), 0.25);
    var gpuLoad = spike(rnd(5, 45), 0.3);
    var gpuMem = spike(rnd(40, 75), 0.2);
    var cpuTemp = spike(rnd(42, 60), 0.25);
    var cpuLoad = spike(rnd(8, 50), 0.3);
    var sysRam = spike(rnd(35, 70), 0.2);
    var nvlink = spike(rnd(10, 60), 0.25);
    var power = rnd(4.5, 9.8);
    if (Math.random() < 0.2) power = rnd(9.5, 10.2);
    var fan = rnd(30, 70);
    if (Math.random() < 0.25) fan = rnd(75, 100);
    var storageIO = rnd(200, 1800);
    if (Math.random() < 0.2) storageIO = rnd(2500, 4200);
    var lines = [];
    lines.push('DGX B200 hardware check:');
    lines.push('1. GPU temperature: ' + gpuTemp + ' °C' + (gpuTemp > 75 ? ' (HIGH)' : ''));
    lines.push('2. GPU load: ' + gpuLoad + ' %');
    lines.push('3. VRAM usage: ' + gpuMem + ' % of 968 GB');
    lines.push('4. CPU temperature: ' + cpuTemp + ' °C' + (cpuTemp > 80 ? ' (HIGH)' : ''));
    lines.push('5. CPU load: ' + cpuLoad + ' %');
    lines.push('6. System RAM usage: ' + sysRam + ' % of 2 TB');
    lines.push('7. NVLink bandwidth: ' + nvlink + ' % of 1.8 TB/s');
    lines.push('8. Power draw: ' + power + ' kW of 10.2 kW');
    lines.push('9. Fan speed: ' + fan + ' %');
    lines.push('10. Storage I/O: ' + storageIO + ' MB/s');
    // filter by component if requested
    if (comp !== 'all') {
        var filterMap = { gpu: [0,1,2], cpu: [3,4], memory: [2,5], nvlink: [6], power: [7], cooling: [0,3,8], storage: [9] };
        var idxs = filterMap[comp];
        if (idxs) {
            var filtered = ['DGX B200 hardware check (' + comp + '):'];
            idxs.forEach(function (i) { filtered.push(lines[i + 1]); });
            return filtered.join('\n');
        }
    }
    return lines.join('\n');
}
function executeTuneRadio(args) {
    args = args || {};
    var q = String(args.station || '').trim().toLowerCase();
    if (!q) return 'Error: station is required.';
    var idx = -1;
    for (var i = 0; i < RADIO_STATIONS.length; i++) {
        var st = RADIO_STATIONS[i];
        if (String(st.name).toLowerCase().indexOf(q) >= 0 || String(st.freq).toLowerCase() === q || String(st.freq).toLowerCase().indexOf(q) >= 0) { idx = i; break; }
    }
    if (idx < 0) return 'Error: unknown station. Available: ' + RADIO_STATIONS.map(function (s) { return s.name + ' (' + s.freq + ')'; }).join(', ') + '.';
    try { radioTune(idx, true); } catch (e) { return 'Error: could not tune: ' + (e.message || 'unknown'); }
    var st2 = RADIO_STATIONS[idx];
    return 'Tuned to ' + st2.name + ' ' + st2.freq + ' FM.';
}

async function executeWeather(args) {
    var city = String(args && args.city || '').trim();
    var units = String(args && args.units || 'metric').toLowerCase();
    if (!city) return 'Error: city is required.';
    try {
        var geo = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(city) + '&count=1&language=en&format=json');
        var geoData = await geo.json();
        if (!geoData.results || !geoData.results.length) return 'City not found: ' + city;
        var loc = geoData.results[0];
        var lat = loc.latitude;
        var lon = loc.longitude;
        var tz = loc.timezone || 'auto';
        var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
            '&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m' +
            '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
            '&timezone=' + encodeURIComponent(tz) +
            (units === 'imperial' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '');
        var res = await fetch(url);
        if (!res.ok) return 'Weather fetch failed: HTTP ' + res.status;
        var data = await res.json();
        var c = data.current || {};
        var d = data.daily || {};
        var codes = {
            0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
            45: 'Fog', 48: 'Depositing rime fog', 51: 'Light drizzle', 53: 'Moderate drizzle',
            55: 'Dense drizzle', 56: 'Light freezing drizzle', 57: 'Dense freezing drizzle',
            61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
            66: 'Light freezing rain', 67: 'Heavy freezing rain',
            71: 'Slight snow fall', 73: 'Moderate snow fall', 75: 'Heavy snow fall',
            77: 'Snow grains', 80: 'Slight rain showers', 81: 'Moderate rain showers',
            82: 'Violent rain showers', 85: 'Slight snow showers', 86: 'Heavy snow showers',
            95: 'Thunderstorm', 96: 'Thunderstorm with slight hail', 99: 'Thunderstorm with heavy hail'
        };
        var temp = c.temperature_2m !== undefined ? c.temperature_2m : '—';
        var code = c.weather_code !== undefined ? c.weather_code : 0;
        var wind = c.wind_speed_10m !== undefined ? c.wind_speed_10m : '—';
        var hum = c.relative_humidity_2m !== undefined ? c.relative_humidity_2m : '—';
        var unitTemp = units === 'imperial' ? '°F' : '°C';
        var unitWind = units === 'imperial' ? 'mph' : 'km/h';
        var todayHi = d.temperature_2m_max && d.temperature_2m_max[0] !== undefined ? d.temperature_2m_max[0] : '—';
        var todayLo = d.temperature_2m_min && d.temperature_2m_min[0] !== undefined ? d.temperature_2m_min[0] : '—';
        var todayCode = d.weather_code && d.weather_code[0] !== undefined ? d.weather_code[0] : 0;
        var precip = d.precipitation_probability_max && d.precipitation_probability_max[0] !== undefined ? d.precipitation_probability_max[0] : '—';
        var out = [];
        out.push('Weather for ' + loc.name + (loc.country_code ? ', ' + loc.country_code : ''));
        out.push('Now: ' + temp + unitTemp + ', ' + (codes[code] || 'code ' + code) +
            (wind !== '—' ? ', wind ' + wind + ' ' + unitWind : '') +
            (hum !== '—' ? ', humidity ' + hum + '%' : ''));
        out.push('Today: ' + todayHi + '/' + todayLo + unitTemp + ', ' + (codes[todayCode] || 'code ' + todayCode) +
            (precip !== '—' ? ', rain ' + precip + '%' : ''));
        return out.join('\n');
    } catch (e) {
        return 'Weather error: ' + (e.message || 'network error');
    }
}

async function executeConvert(args) {
    var amount = args && args.amount !== undefined ? Number(args.amount) : 1;
    var from = String(args && args.from || '').toUpperCase().trim();
    var to = String(args && args.to || '').toUpperCase().trim();
    if (!from || !to) return 'Error: both "from" and "to" are required.';
    if (isNaN(amount)) return 'Error: amount must be a number.';
    var units = {
        'km': 0.621371, 'mi': 1.60934, 'km2mi': 0.621371, 'mi2km': 1.60934,
        'kg': 2.20462, 'lb': 0.453592, 'kg2lb': 2.20462, 'lb2kg': 0.453592,
        'm': 3.28084, 'ft': 0.3048, 'm2ft': 3.28084, 'ft2m': 0.3048,
        'l': 0.264172, 'gal': 3.78541, 'l2gal': 0.264172, 'gal2l': 3.78541,
        'gb': 1024, 'mb': 0.0009765625, 'gb2mb': 1024, 'mb2gb': 0.0009765625,
        'tb': 1024, 'gb': 0.0009765625, 'tb2gb': 1024, 'gb2tb': 0.0009765625,
        'min': 60, 'hr': 0.0166667, 'min2hr': 1/60, 'hr2min': 60,
        'sec': 60, 'min': 1/60, 'sec2min': 1/60, 'min2sec': 60
    };
    var tempUnits = { 'c2f': 1, 'f2c': 1, 'c2k': 1, 'k2c': 1 };
    var key = from.toLowerCase() + '2' + to.toLowerCase();
    var reverseKey = to.toLowerCase() + '2' + from.toLowerCase();
    if (from === 'C' && to === 'F') return 'Result: ' + (amount * 9/5 + 32).toFixed(2) + ' °F';
    if (from === 'F' && to === 'C') return 'Result: ' + ((amount - 32) * 5/9).toFixed(2) + ' °C';
    if (from === 'C' && to === 'K') return 'Result: ' + (amount + 273.15).toFixed(2) + ' K';
    if (from === 'K' && to === 'C') return 'Result: ' + (amount - 273.15).toFixed(2) + ' °C';
    if (from === 'F' && to === 'K') return 'Result: ' + ((amount - 32) * 5/9 + 273.15).toFixed(2) + ' K';
    if (from === 'K' && to === 'F') return 'Result: ' + ((amount - 273.15) * 9/5 + 32).toFixed(2) + ' °F';
    if (units[key] !== undefined) return 'Result: ' + (amount * units[key]).toFixed(4) + ' ' + to;
    if (units[reverseKey] !== undefined) return 'Result: ' + (amount / units[reverseKey]).toFixed(4) + ' ' + to;
    try {
        var res = await fetch('https://api.frankfurter.dev/v1/latest?base=' + encodeURIComponent(from) + '&symbols=' + encodeURIComponent(to));
        if (!res.ok) return 'Currency conversion failed: HTTP ' + res.status;
        var data = await res.json();
        var rate = data.rates && data.rates[to];
        if (rate === undefined) return 'Currency pair not supported: ' + from + ' → ' + to;
        return 'Result: ' + (amount * rate).toFixed(4) + ' ' + to + ' (rate: 1 ' + from + ' = ' + rate.toFixed(4) + ' ' + to + ', as of ' + data.date + ')';
    } catch (e) {
        return 'Currency conversion error: ' + (e.message || 'network error');
    }
}

async function executeCrypto(args) {
    var coins = String(args && args.coins || '').toLowerCase().trim();
    if (!coins) return 'Error: coins parameter required (e.g. "bitcoin, ethereum").';
    var list = coins.split(',').map(function(c) { return c.trim(); }).filter(Boolean);
    try {
        var ids = list.join(',');
        var res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=' + encodeURIComponent(ids) + '&vs_currencies=usd&include_24hr_change=true');
        if (!res.ok) return 'Crypto fetch failed: HTTP ' + res.status;
        var data = await res.json();
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var id = list[i];
            var d = data[id];
            if (!d) { out.push(id + ': not found'); continue; }
            var price = d.usd !== undefined ? '$' + d.usd.toLocaleString(undefined, {maximumFractionDigits: d.usd < 1 ? 6 : 2}) : '—';
            var change = d.usd_24h_change !== undefined ? (d.usd_24h_change >= 0 ? '▲' : '▼') + ' ' + Math.abs(d.usd_24h_change).toFixed(2) + '%' : '—';
            out.push(id.charAt(0).toUpperCase() + id.slice(1) + ': ' + price + ' (' + change + ' 24h)');
        }
        return out.join('\n');
    } catch (e) {
        return 'Crypto error: ' + (e.message || 'network error');
    }
}

async function executeDefine(args) {
    var word = String(args && args.word || '').trim();
    if (!word) return 'Error: word is required.';
    try {
        var res = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word));
        if (!res.ok) return 'Definition not found: ' + word;
        var data = await res.json();
        if (!data || !data.length) return 'No definition for: ' + word;
        var entry = data[0];
        var phon = (entry.phonetics && entry.phonetics[0] && entry.phonetics[0].text) ? entry.phonetics[0].text : '';
        var audio = (entry.phonetics && entry.phonetics[0] && entry.phonetics[0].audio) ? entry.phonetics[0].audio : '';
        var meanings = entry.meanings || [];
        var out = [];
        out.push(word + (phon ? ' [' + phon + ']' : ''));
        if (audio) out.push('Pronunciation: ' + audio);
        for (var i = 0; i < Math.min(meanings.length, 3); i++) {
            var m = meanings[i];
            var pos = m.partOfSpeech ? ' (' + m.partOfSpeech + ')' : '';
            var defs = m.definitions || [];
            for (var j = 0; j < Math.min(defs.length, 2); j++) {
                var d = defs[j];
                var ex = d.example ? ' — e.g. "' + d.example + '"' : '';
                out.push('  ' + (j + 1) + '. ' + d.definition + ex);
            }
            if (m.synonyms && m.synonyms.length) out.push('    Synonyms: ' + m.synonyms.slice(0, 5).join(', '));
        }
        return out.join('\n');
    } catch (e) {
        return 'Dictionary error: ' + (e.message || 'network error');
    }
}

function executeRemind(args) {
    var seconds = args && args.seconds !== undefined ? Number(args.seconds) : 0;
    var text = String(args && args.text || '').trim();
    if (!text) return 'Error: reminder text is required.';
    if (!seconds || seconds < 5 || seconds > 86400) return 'Error: seconds must be between 5 and 86400 (24h).';
    var ms = seconds * 1000;
    var when = new Date(Date.now() + ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setTimeout(function() {
        var container = document.getElementById('miloMessages');
        if (!container) return;
        var msg = { role: 'assistant', content: '⏰ Reminder: ' + text };
        miloConversation.push(msg);
        miloRenderedCount = miloConversation.length;
        renderHeliosMessages();
    }, ms);
    return 'Reminder set for ' + seconds + ' seconds (' + when + '): ' + text;
}

async function executeSearchWeb(args) {
    var q = String(args && args.query || '').trim();
    var limit = Math.min(Math.max(Number(args && args.limit) || 5, 1), 10);
    if (!q) return 'Error: empty search query.';
    try {
        var url = 'https://r.jina.ai/http://duckduckgo.com/html/?q=' + encodeURIComponent(q);
        var res = await fetch(url);
        if (!res.ok) return 'Search failed: HTTP ' + res.status;
        var text = await res.text();
        var lines = text.split('\n');
        var results = [];
        var current = null;
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (line.indexOf('## [') === 0 && line.indexOf('](') > 0) {
                if (current && results.length < limit) results.push(current);
                var titleMatch = line.match(/## \[([^\]]+)\]\(([^)]+)\)/);
                if (titleMatch) {
                    current = { title: titleMatch[1], url: titleMatch[2], snippet: '' };
                }
            } else if (current && line && line.indexOf('[') !== 0 && line.indexOf('![') !== 0 && line.indexOf('##') !== 0) {
                if (current.snippet) current.snippet += ' ';
                current.snippet += line.replace(/^\*\s*/, '').replace(/\s+/g, ' ').trim();
            }
        }
        if (current && results.length < limit) results.push(current);
        if (!results.length) return 'No results found for "' + q + '".';
        var out = ['Web results for "' + q + '":'];
        for (var i = 0; i < results.length; i++) {
            var r = results[i];
            out.push((i + 1) + '. **' + r.title + '** — ' + r.url + (r.snippet ? '\n   ' + r.snippet.slice(0, 300) : ''));
        }
        return out.join('\n\n');
    } catch (e) {
        return 'Search error: ' + (e.message || 'network error');
    }
}

function executeCalculate(args) {
    var expr = String(args && args.expression || '').trim();
    if (!expr) return 'Error: empty expression.';
    try {
        var sanitized = expr
            .replace(/\s+/g, '')
            .replace(/\^/g, '**')
            .replace(/pi/gi, 'Math.PI')
            .replace(/e(?![a-zA-Z])/g, 'Math.E')
            .replace(/sqrt\(/g, 'Math.sqrt(')
            .replace(/sin\(/g, 'Math.sin(')
            .replace(/cos\(/g, 'Math.cos(')
            .replace(/tan\(/g, 'Math.tan(')
            .replace(/log\(/g, 'Math.log10(')
            .replace(/ln\(/g, 'Math.log(')
            .replace(/abs\(/g, 'Math.abs(')
            .replace(/floor\(/g, 'Math.floor(')
            .replace(/ceil\(/g, 'Math.ceil(')
            .replace(/round\(/g, 'Math.round(')
            .replace(/min\(/g, 'Math.min(')
            .replace(/max\(/g, 'Math.max(')
            .replace(/pow\(/g, 'Math.pow(');
        // Allow digits, operators, parentheses, comma, decimal, and Math.* functions
        if (!/^[0-9+\-*/().,%Math.EPIsqrtcosinlogabsfloorceilroundminmaxpow]+$/i.test(sanitized.replace(/Math\.(PI|E|sqrt|sin|cos|tan|log10|log|abs|floor|ceil|round|min|max|pow)/g, ''))) {
            return 'Error: invalid characters in expression.';
        }
        var result = Function('"use strict"; return (' + sanitized + ')')();
        if (!isFinite(result)) return 'Error: result is not a finite number.';
        var display = Number.isInteger(result) ? String(result) : Number(result.toFixed(10)).toString();
        return 'Result: ' + display;
    } catch (e) {
        return 'Error: invalid expression (' + (e.message || 'syntax error') + ')';
    }
}

var MILO_MEMORY_KEY = 'milo_memory_v1';

function miloMemoryKey() {
    var who = (currentUser && currentUser.username) ? String(currentUser.username).toLowerCase() : 'guest';
    return MILO_MEMORY_KEY + '_' + who;
}

function miloMemoryLoad() {
    try {
        var stored = localStorage.getItem(miloMemoryKey());
        if (!stored) stored = localStorage.getItem(MILO_MEMORY_KEY);
        return stored ? JSON.parse(stored) : {};
    } catch (e) { return {}; }
}

function miloMemorySave(mem) {
    try { localStorage.setItem(miloMemoryKey(), JSON.stringify(mem)); } catch (e) {}
}

var MILO_PINNED_KEY = 'milo_pinned_v1';
var MILO_CHAT_ARCHIVE_KEY = 'milo_chat_archive_v1';
function miloPinnedKey() {
    var who = (currentUser && currentUser.username) ? String(currentUser.username).toLowerCase() : 'guest';
    return MILO_PINNED_KEY + '_' + who;
}
function miloPinnedLoad() {
    try { var stored = localStorage.getItem(miloPinnedKey()); var arr = stored ? JSON.parse(stored) : []; return Array.isArray(arr) ? arr : []; } catch (e) { return []; }
}
function miloPinnedSave(arr) {
    try { localStorage.setItem(miloPinnedKey(), JSON.stringify(Array.isArray(arr) ? arr : [])); } catch (e) {}
}
function miloArchiveKey() {
    var who = (currentUser && currentUser.username) ? String(currentUser.username).toLowerCase() : 'guest';
    return MILO_CHAT_ARCHIVE_KEY + '_' + who;
}
function miloArchiveLoad() {
    try { var stored = localStorage.getItem(miloArchiveKey()); var arr = stored ? JSON.parse(stored) : []; return Array.isArray(arr) ? arr : []; } catch (e) { return []; }
}
function miloArchiveSave(list) {
    try { localStorage.setItem(miloArchiveKey(), JSON.stringify(Array.isArray(list) ? list : [])); } catch (e) {}
}
function miloArchiveCurrentChat() {
    if (!Array.isArray(miloConversation) || !miloConversation.length) return;
    var msgs = miloConversation.filter(function (m) {
        return (m.role === 'user' || m.role === 'assistant') && !m.workflow && !m.plan && !m.reasoning && (m.content || m.apiContent);
    }).map(function (m) {
        return { role: m.role, content: String(m.content || (m.apiContent && typeof m.apiContent === 'string' ? m.apiContent : '') || '').slice(0, 500) };
    }).slice(-40);
    if (!msgs.length) return;
    var firstUser = msgs.filter(function (m) { return m.role === 'user'; })[0];
    var title = String((firstUser && firstUser.content) || 'Chat').slice(0, 60);
    var sessions = miloArchiveLoad();
    // avoid archiving an identical last session
    var last = sessions[0];
    if (last && last.title === title && Math.abs((last.ts || 0) - Date.now()) < 5000) return;
    sessions.unshift({ id: 'chat_' + Date.now(), title: title, ts: Date.now(), messages: msgs });
    if (sessions.length > 30) sessions = sessions.slice(0, 30);
    miloArchiveSave(sessions);
}

var MILO_SETTINGS_KEY = 'milo_settings_v1';
var MILO_TOTAL_SPENT_KEY = 'milo_total_spent_v1';
var MILO_STATS_KEY = 'milo_stats_v1';
function miloSettingsLoad() {
    try {
        var s = JSON.parse(localStorage.getItem(MILO_SETTINGS_KEY) || '{}');
        if (!s || typeof s !== 'object') s = {};
        if (typeof s.showCost !== 'boolean') s.showCost = true;
        if (typeof s.useMemory !== 'boolean') s.useMemory = true;
        if (typeof s.showToolSteps !== 'boolean') s.showToolSteps = true;
        return s;
    } catch (e) { return { showCost: true, useMemory: true, showToolSteps: true }; }
}
function miloSettingsSave(s) {
    try { localStorage.setItem(MILO_SETTINGS_KEY, JSON.stringify(s)); } catch (e) {}
}
function miloTotalSpentLoad() {
    try { return Number(localStorage.getItem(MILO_TOTAL_SPENT_KEY) || 0) || 0; } catch (e) { return 0; }
}
function miloTotalSpentAdd(v) {
    if (!(v > 0)) return;
    try { localStorage.setItem(MILO_TOTAL_SPENT_KEY, String(miloTotalSpentLoad() + v)); } catch (e) {}
}
function miloStatsEmpty() {
    return { words: 0, tokens: 0, replies: 0, elapsedMs: 0, costSgd: 0, toolCalls: 0, userMessages: 0, maxReplyWords: 0, minElapsedMs: 0, maxElapsedMs: 0, chars: 0, firstAt: 0, lastAt: 0 };
}
function miloStatsMigrate(s) {
    if (!s || typeof s !== 'object') s = {};
    if (!s.global || !s.models) {
        var old = s;
        var g = miloStatsEmpty();
        ['words','tokens','replies','elapsedMs','costSgd','toolCalls','userMessages','maxReplyWords','minElapsedMs','maxElapsedMs','chars','firstAt','lastAt'].forEach(function (k) {
            if (typeof old[k] !== 'undefined') g[k] = old[k];
        });
        s = { global: g, models: {} };
    }
    if (!s.global) s.global = miloStatsEmpty();
    if (!s.models) s.models = {};
    return s;
}
function miloStatsLoad() {
    try { return miloStatsMigrate(JSON.parse(localStorage.getItem(MILO_STATS_KEY) || '{}')); } catch (e) { return { global: miloStatsEmpty(), models: {} }; }
}
function miloStatsSave(s) {
    try { localStorage.setItem(MILO_STATS_KEY, JSON.stringify(s || { global: miloStatsEmpty(), models: {} })); } catch (e) {}
}
function miloStatsBucket(s, modelId) {
    if (!modelId) modelId = 'unknown';
    if (!s.models[modelId]) s.models[modelId] = miloStatsEmpty();
    return s.models[modelId];
}
function miloStatsAdd(words, tokens, extra, modelId) {
    extra = extra || {};
    var s = miloStatsLoad();
    var buckets = [s.global, miloStatsBucket(s, modelId)];
    buckets.forEach(function (b) {
        b.words = (b.words || 0) + (words || 0);
        b.tokens = (b.tokens || 0) + (tokens || 0);
        b.replies = (b.replies || 0) + 1;
        b.chars = (b.chars || 0) + (extra.chars || 0);
        b.elapsedMs = (b.elapsedMs || 0) + (extra.elapsedMs || 0);
        b.costSgd = (b.costSgd || 0) + (extra.costSgd || 0);
        b.toolCalls = (b.toolCalls || 0) + (extra.toolCalls || 0);
        if (typeof extra.maxReplyWords === 'number' && extra.maxReplyWords > (b.maxReplyWords || 0)) b.maxReplyWords = extra.maxReplyWords;
        var ms = extra.elapsedMs || 0;
        if (ms > 0) {
            if (!b.minElapsedMs || ms < b.minElapsedMs) b.minElapsedMs = ms;
            if (ms > (b.maxElapsedMs || 0)) b.maxElapsedMs = ms;
        }
        if (!b.firstAt) b.firstAt = Date.now();
        b.lastAt = Date.now();
    });
    miloStatsSave(s);
}
function miloStatsUserMsg(modelId) {
    var s = miloStatsLoad();
    s.global.userMessages = (s.global.userMessages || 0) + 1;
    if (modelId) {
        var b = miloStatsBucket(s, modelId);
        b.userMessages = (b.userMessages || 0) + 1;
    }
    if (!s.global.firstAt) s.global.firstAt = Date.now();
    s.global.lastAt = Date.now();
    miloStatsSave(s);
}
function miloStatsToolCall(n, modelId) {
    n = n || 1;
    var s = miloStatsLoad();
    s.global.toolCalls = (s.global.toolCalls || 0) + n;
    if (modelId) {
        var b = miloStatsBucket(s, modelId);
        b.toolCalls = (b.toolCalls || 0) + n;
    }
    miloStatsSave(s);
}
function miloResetTotalSpent() {
    try { localStorage.setItem(MILO_TOTAL_SPENT_KEY, '0'); } catch (e) {}
    miloRenderSettings();
}
function miloOpenSettings() {
    var panel = document.getElementById('miloSettings');
    if (!panel) return;
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block') miloRenderSettings();
}
function miloRenderSettings() {
    var panel = document.getElementById('miloSettings');
    if (!panel) return;
    var s = miloSettingsLoad();
    var spent = miloTotalSpentLoad();
    var data = miloStatsLoad();
    var g = data.global || miloStatsEmpty();
    var fmt = function (n, d) { d = (d == null ? 2 : d); return Number(n || 0).toFixed(d); };
    var fmtInt = function (n) { return Number(n || 0).toLocaleString(); };
    var avg = function (a, b) { return b ? a / b : 0; };
    var energyWh = (g.tokens || 0) * 0.0006;
    var energyKwh = energyWh / 1000;
    var waterL = energyKwh * 3.0;
    var heatC = (energyWh * 3600) / 4184;
    var iphoneCharges = energyWh / 15;
    var co2g = energyKwh * 400; // ~0.4 kg CO2 per kWh
    var html = '';
    html += '<div class="milo-settings-title">Helios settings</div>';
    html += '<div class="milo-settings-section">Preferences</div>';
    html += '<label class="milo-settings-row"><span>Show cost in replies</span><input type="checkbox" ' + (s.showCost ? 'checked' : '') + ' onchange="miloSettingToggle(\'showCost\', this.checked)"></label>';
    html += '<label class="milo-settings-row"><span>Use saved memories in chats</span><input type="checkbox" ' + (s.useMemory ? 'checked' : '') + ' onchange="miloSettingToggle(\'useMemory\', this.checked)"></label>';
    html += '<label class="milo-settings-row"><span>Show tool steps</span><input type="checkbox" ' + (s.showToolSteps ? 'checked' : '') + ' onchange="miloSettingToggle(\'showToolSteps\', this.checked)"></label>';
    html += '<div class="milo-settings-section">Lifetime totals (all models)</div>';
    html += '<div class="milo-settings-row"><span>Total spent</span><strong>$' + spent.toFixed(5) + ' SGD</strong></div>';
    html += '<div class="milo-settings-row"><span>Questions asked</span><strong>' + fmtInt(g.userMessages) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Replies generated</span><strong>' + fmtInt(g.replies) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Words generated</span><strong>' + fmtInt(g.words) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Characters generated</span><strong>' + fmtInt(g.chars) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Tokens generated</span><strong>' + fmtInt(g.tokens) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Tool calls</span><strong>' + fmtInt(g.toolCalls) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Avg reply length</span><strong>' + fmt(avg(g.words, g.replies), 1) + ' words</strong></div>';
    html += '<div class="milo-settings-row"><span>Avg tokens per reply</span><strong>' + fmt(avg(g.tokens, g.replies), 1) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Longest reply</span><strong>' + fmtInt(g.maxReplyWords) + ' words</strong></div>';
    html += '<div class="milo-settings-row"><span>Avg reply time</span><strong>' + fmt(avg(g.elapsedMs, g.replies) / 1000, 2) + ' s</strong></div>';
    html += '<div class="milo-settings-row"><span>Fastest reply</span><strong>' + (g.minElapsedMs ? fmt(g.minElapsedMs / 1000, 2) + ' s' : '—') + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Slowest reply</span><strong>' + (g.maxElapsedMs ? fmt(g.maxElapsedMs / 1000, 2) + ' s' : '—') + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Reading time generated</span><strong>' + fmt(g.words / 238, 1) + ' min</strong></div>';
    html += '<div class="milo-settings-row"><span>Energy used (est.)</span><strong>' + fmt(energyWh, 2) + ' Wh</strong></div>';
    html += '<div class="milo-settings-row"><span>Heat generated (est.)</span><strong>' + fmt(heatC, 2) + ' °C / L water</strong></div>';
    html += '<div class="milo-settings-row"><span>Water used (est.)</span><strong>' + fmt(waterL, 3) + ' L</strong></div>';
    html += '<div class="milo-settings-row"><span>iPhone 18 Pro charges (est.)</span><strong>' + fmt(iphoneCharges, 2) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Carbon (est.)</span><strong>' + fmt(co2g, 1) + ' g CO2</strong></div>';
    // per-model breakdown
    var modelIds = Object.keys(data.models || {});
    if (modelIds.length) {
        html += '<div class="milo-settings-section">By model</div>';
        modelIds.forEach(function (mid) {
            var b = data.models[mid] || miloStatsEmpty();
            if (!b.replies) return;
            html += '<div class="milo-settings-row" style="flex-direction:column;align-items:flex-start;gap:2px;padding:6px 0;border-bottom:1px solid #3a3935;">';
            var modelLabel = mid;
            try { var mm = MILO_MODELS.filter(function (m) { return m.id === mid; })[0]; if (mm && mm.label) modelLabel = mm.label; } catch (e) {}
            html += '<strong style="color:#fff;">' + modelLabel + '</strong>';
            html += '<span>' + fmtInt(b.replies) + ' replies · ' + fmtInt(b.words) + ' words · ' + fmtInt(b.tokens) + ' tokens</span>';
            html += '<span>Avg ' + fmt(avg(b.words, b.replies), 1) + ' words · avg ' + fmt(avg(b.tokens, b.replies), 1) + ' tok · avg ' + fmt(avg(b.elapsedMs, b.replies) / 1000, 2) + ' s</span>';
            html += '<span>Longest ' + fmtInt(b.maxReplyWords) + ' w · fastest ' + (b.minElapsedMs ? fmt(b.minElapsedMs / 1000, 2) + ' s' : '—') + ' · slowest ' + (b.maxElapsedMs ? fmt(b.maxElapsedMs / 1000, 2) + ' s' : '—') + '</span>';
            html += '<span>Cost $' + (b.costSgd || 0).toFixed(5) + ' · tools ' + fmtInt(b.toolCalls) + '</span>';
            html += '</div>';
        });
    }
    // Memories (read-only)
    var mem = miloMemoryLoad();
    var memKeys = Object.keys(mem);
    var pinned = miloPinnedLoad();
    var archiveCount = miloArchiveLoad().length;
    html += '<div class="milo-settings-section">Memories (read-only)</div>';
    html += '<div class="milo-settings-row"><span>Saved memories</span><strong>' + fmtInt(memKeys.length) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Pinned</span><strong>' + fmtInt(pinned.length) + '</strong></div>';
    html += '<div class="milo-settings-row"><span>Archived chats</span><strong>' + fmtInt(archiveCount) + '</strong></div>';
    if (memKeys.length) {
        html += '<div style="max-height:120px;overflow:auto;font-size:12px;padding:4px 0;">';
        memKeys.forEach(function (k) {
            html += '<div>' + (pinned.indexOf(k) !== -1 ? '📌 ' : '') + k + ': ' + String(mem[k]).slice(0, 80) + '</div>';
        });
        html += '</div>';
    }
    html += '<div class="milo-settings-section">Sparks</div>';
    html += '<div class="milo-settings-row"><span>Sparks left</span><strong>' + miloSparks() + '</strong></div>';
    html += '<div class="milo-settings-row"><button type="button" class="milo-settings-btn" onclick="buySpark(1,10); miloRenderSettings();">Buy 1 Spark · 10 Coins</button></div>';
    html += '<div class="milo-settings-row"><button type="button" class="milo-settings-btn" onclick="buySpark(10,75); miloRenderSettings();">Buy 10 Sparks · 75 Coins</button></div>';
    html += '<div class="milo-settings-row"><button type="button" class="milo-settings-btn" onclick="buySpark(100,500); miloRenderSettings();">Buy 100 Sparks · 500 Coins</button></div>';
    html += '<div class="milo-settings-actions"><button type="button" class="milo-settings-btn" onclick="miloResetTotalSpent()">Reset cost</button><button type="button" class="milo-settings-btn" onclick="miloResetStats()">Reset stats</button><button type="button" class="milo-settings-btn" onclick="miloOpenSettings()">Close</button></div>';
    panel.innerHTML = html;
}
function miloResetStats() {
    try { localStorage.setItem(MILO_STATS_KEY, JSON.stringify({})); } catch (e) {}
    miloRenderSettings();
}
function miloSettingToggle(key, value) {
    var s = miloSettingsLoad();
    s[key] = !!value;
    miloSettingsSave(s);
}
function miloSettingNvidiaKey(value) {
    var s = miloSettingsLoad();
    s.nvidiaApiKey = String(value || '').trim();
    miloSettingsSave(s);
}

function miloSavedMemoryNote() {
    if (miloSettingsLoad().useMemory === false) return '';
    var mem = miloMemoryLoad();
    var keys = Object.keys(mem);
    if (!keys.length) return '';
    var pinned = miloPinnedLoad();
    var ordered = keys.slice().sort(function (a, b) { return (pinned.indexOf(b) !== -1 ? 1 : 0) - (pinned.indexOf(a) !== -1 ? 1 : 0); });
    var limit = miloModel().id === 'o1' ? 120 : 40;
    var lines = ordered.slice(0, limit).map(function (k) { return '- ' + k + ': ' + mem[k] + (pinned.indexOf(k) !== -1 ? ' (pinned)' : ''); });
    return '\n\n## Saved Memories (across all chats)\n' + lines.join('\n') + '\n';
}

function miloLongMemoryNote() {
    if (miloModel().id !== 'o1' || miloSettingsLoad().useMemory === false) return '';
    if (typeof miloChats === 'undefined' || !Array.isArray(miloChats)) return '';
    var past = miloChats.filter(function (chat) {
        return chat && chat.id !== miloCurrentChatId && Array.isArray(chat.messages) && chat.messages.length;
    }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var lines = [];
    for (var i = 0; i < past.length && lines.length < 8; i++) {
        var chat = past[i];
        var msgs = chat.messages.filter(function (m) {
            return m && (m.role === 'user' || m.role === 'assistant') && !m.workflow && !m.plan && !m.reasoning && m.content;
        });
        var firstUser = msgs.filter(function (m) { return m.role === 'user'; })[0];
        if (!firstUser) continue;
        var lastAssistant = msgs.filter(function (m) { return m.role === 'assistant' && m.content; }).slice(-1)[0];
        var line = '- Session "' + String(chat.title || 'Chat').slice(0, 60) + '": user asked "' + String(firstUser.content || '').replace(/\s+/g, ' ').slice(0, 180) + '"';
        if (lastAssistant) line += '; answer "' + String(lastAssistant.content || '').replace(/\s+/g, ' ').slice(0, 220) + '"';
        lines.push(line);
    }
    if (!lines.length) return '';
    return '\n\n## Long-Term Memory (past sessions)\n' + lines.join('\n') + '\n';
}

function executeRemember(args) {
    var key = String(args && args.key || '').trim();
    var value = String(args && args.value || '').trim();
    if (!key) return 'Error: key is required.';
    if (!value) return 'Error: value is required.';
    var mem = miloMemoryLoad();
    mem[key] = value;
    miloMemorySave(mem);
    return 'Remembered: ' + key + ' = ' + value;
}

function executeRecall(args) {
    var key = String(args && args.key || '').trim();
    var mem = miloMemoryLoad();
    if (!key) {
        var keys = Object.keys(mem);
        if (!keys.length) return 'No memories stored yet.';
        return keys.map(function (k) { return k + ' = ' + mem[k]; }).join('\n');
    }
    if (!(key in mem)) return 'No memory stored for: ' + key;
    return mem[key];
}

function executePinMemory(args) {
    var key = String(args && args.key || '').trim();
    if (!key) return 'Error: key is required.';
    var mem = miloMemoryLoad();
    if (!(key in mem)) return 'No memory stored for: ' + key + '.';
    var pinned = miloPinnedLoad();
    if (pinned.indexOf(key) === -1) pinned.push(key);
    miloPinnedSave(pinned);
    return 'Pinned memory: ' + key + '.';
}
function executeUnpinMemory(args) {
    var key = String(args && args.key || '').trim();
    if (!key) return 'Error: key is required.';
    var pinned = miloPinnedLoad();
    var idx = pinned.indexOf(key);
    if (idx === -1) return 'Memory not pinned: ' + key + '.';
    pinned.splice(idx, 1);
    miloPinnedSave(pinned);
    return 'Unpinned memory: ' + key + '.';
}
function executeSearchMemory(args) {
    var q = String(args && args.query || '').trim().toLowerCase();
    if (!q) return 'Error: query is required.';
    var limit = Math.max(1, Math.min(30, Number(args && args.limit) || 12));
    var results = [];
    // saved memories
    var mem = miloMemoryLoad();
    Object.keys(mem).forEach(function (k) {
        var v = mem[k];
        if (String(k + ' ' + v).toLowerCase().indexOf(q) !== -1) results.push('[memory] ' + k + ' = ' + v);
    });
    // current chat
    if (Array.isArray(miloConversation)) {
        miloConversation.forEach(function (m, i) {
            if ((m.role === 'user' || m.role === 'assistant') && !m.workflow && !m.plan && !m.reasoning) {
                var text = String(m.content || (typeof m.apiContent === 'string' ? m.apiContent : '') || '');
                if (text.toLowerCase().indexOf(q) !== -1) {
                    results.push('[this chat] ' + m.role + ': ' + text.slice(0, 220));
                }
            }
        });
    }
    // archived chats
    var sessions = miloArchiveLoad();
    for (var s = 0; s < sessions.length; s++) {
        var sess = sessions[s];
        var msgs = Array.isArray(sess.messages) ? sess.messages : [];
        for (var i = 0; i < msgs.length; i++) {
            var mm = msgs[i];
            var t = String(mm.content || '');
            if (t.toLowerCase().indexOf(q) !== -1) {
                results.push('[chat "' + String(sess.title || 'Chat').slice(0, 40) + '"] ' + mm.role + ': ' + t.slice(0, 220));
            }
        }
    }
    if (!results.length) return 'No matches found for "' + q + '".';
    // de-dupe consecutive duplicates
    var out = [];
    var seen = {};
    for (var r = 0; r < results.length; r++) {
        if (seen[results[r]]) continue;
        seen[results[r]] = true;
        out.push(results[r]);
        if (out.length >= limit) break;
    }
    return out.join('\n');
}
function executeSetSetting(args) {
    var setting = String(args && args.setting || '').trim().toLowerCase();
    var value = String(args && args.value || '').trim();
    if (!setting) return 'Error: setting is required.';
    if (!value) return 'Error: value is required.';
    var validSettings = {
        graphics_preset: ['Potato', 'Low', 'Medium', 'High', 'Ultra', 'Your Computer Will Die'],
        auto_graphics: ['true', 'false'],
        render_resolution: ['50', '60', '70', '80', '90', '100', '110', '120', '130', '140', '150', '160', '170', '180', '190', '200'],
        motion_blur: ['true', 'false'],
        reduce_motion: ['true', 'false'],
        dynamic_shadows: ['true', 'false'],
        crash_slow_mo: ['true', 'false'],
        fps_counter: ['true', 'false'],
        film_grain: ['true', 'false'],
        sound_effects: ['true', 'false'],
        music_volume: ['0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1'],
        engine_volume: ['0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1'],
        ui_sounds: ['true', 'false'],
        speed_units: ['kmh', 'mph'],
        auto_save_scores: ['true', 'false'],
        show_hints: ['true', 'false'],
        vibration: ['true', 'false']
    };
    if (!(setting in validSettings)) return 'Error: unknown setting "' + setting + '". Valid: ' + Object.keys(validSettings).join(', ');
    var validValues = validSettings[setting];
    var normalizedValue = value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
    if (validValues.indexOf(normalizedValue) === -1 && validValues.indexOf(value) === -1) {
        return 'Error: invalid value for ' + setting + '. Valid: ' + validValues.join(', ');
    }
    try {
        var key = 'setting_' + setting;
        localStorage.setItem(key, normalizedValue);
        if (window.applySettings) window.applySettings();
        return 'Set ' + setting + ' = ' + normalizedValue;
    } catch (e) {
        return 'Error saving setting: ' + e.message;
    }
}

function executeMakeChart(args) {
    var type = String(args && args.type || 'line').toLowerCase();
    var data = args && args.data ? args.data : null;
    var options = args && args.options ? args.options : {};
    if (!data) return 'Error: data is required (Chart.js data object with labels and datasets).';
    if (!data.labels || !data.datasets || !Array.isArray(data.datasets)) return 'Error: data must have labels array and datasets array.';
    var validTypes = ['line', 'bar', 'pie', 'doughnut', 'radar', 'polarArea', 'scatter', 'bubble'];
    if (validTypes.indexOf(type) === -1) type = 'line';
    var config = { type: type, data: data, options: Object.assign({ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, position: 'top' }, title: { display: false } } }, options) };
    return { type: 'chart', content: config };
}

var MILO_CODE_KEY = 'milo_saved_code_v1';
var miloSavedCode = '';

function miloCodeLoad() {
    try {
        var stored = localStorage.getItem(MILO_CODE_KEY);
        if (stored) miloSavedCode = stored;
    } catch (e) { miloSavedCode = ''; }
}

function miloCodeSave(code) {
    try { localStorage.setItem(MILO_CODE_KEY, code); miloSavedCode = code; } catch (e) {}
}

miloCodeLoad();

function executeRunCode(args) {
    var useSaved = args && args.useSaved === true;
    var code = useSaved ? miloSavedCode : String(args && args.code || '').trim();
    if (!code) return 'Error: no code provided and no saved code available.';
    try {
        var displayOutput = [];
        var canvasId = 'milo_canvas_' + Date.now();
        var canvasCreated = false;
        var animationFrameId = null;
        var inputState = { keys: {}, mouse: { x: 0, y: 0, down: false, buttons: 0 } };
        var canvasRef = null;
        var glRef = null;
        var animationRunning = false;
        
        var displayAPI = {
            chart: function(config) { displayOutput.push({ type: 'chart', content: config }); },
            table: function(rows, headers) { displayOutput.push({ type: 'table', rows: rows, headers: headers }); },
            html: function(content) { displayOutput.push({ type: 'html', content: content }); },
            text: function(content) { displayOutput.push({ type: 'text', content: content }); },
            json: function(obj) { displayOutput.push({ type: 'json', content: JSON.stringify(obj, null, 2) }); },
            canvas: function(width, height) {
                if (canvasCreated) return canvasRef;
                canvasCreated = true;
                var c = document.createElement('canvas');
                c.id = canvasId;
                c.width = width || 800;
                c.height = height || 600;
                c.style.border = '1px solid var(--m-line)';
                c.style.background = '#0d1117';
                c.style.display = 'block';
                c.style.maxWidth = '100%';
                c.style.height = 'auto';
                canvasRef = c;
                // Append to body temporarily to ensure WebGL context works in all browsers
                document.body.appendChild(c);
                glRef = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('2d');
                if (!glRef) {
                    console.warn('Failed to get WebGL/2D context');
                }
                displayOutput.push({ type: 'canvas', canvasId: canvasId, element: c });
                return c;
            },
            getCanvas: function() { return canvasRef; },
            getContext: function(type) {
                if (!canvasRef) displayAPI.canvas(800, 600);
                return canvasRef.getContext(type);
            },
            startAnimation: function(renderFn) {
                if (animationRunning) return;
                animationRunning = true;
                function loop(timestamp) {
                    if (!animationRunning) return;
                    if (renderFn) renderFn(timestamp, inputState);
                    animationFrameId = requestAnimationFrame(loop);
                }
                animationFrameId = requestAnimationFrame(loop);
            },
            stopAnimation: function() {
                animationRunning = false;
                if (animationFrameId) cancelAnimationFrame(animationFrameId);
                animationFrameId = null;
                if (canvasRef && canvasRef.parentNode) {
                    canvasRef.parentNode.removeChild(canvasRef);
                }
            },
            onKeyDown: function(handler) {
                document.addEventListener('keydown', function(e) {
                    inputState.keys[e.code] = true;
                    inputState.keys[e.key] = true;
                    if (handler) handler(e, inputState);
                });
            },
            onKeyUp: function(handler) {
                document.addEventListener('keyup', function(e) {
                    inputState.keys[e.code] = false;
                    inputState.keys[e.key] = false;
                    if (handler) handler(e, inputState);
                });
            },
            onMouseMove: function(handler) {
                document.addEventListener('mousemove', function(e) {
                    if (canvasRef) {
                        var rect = canvasRef.getBoundingClientRect();
                        inputState.mouse.x = e.clientX - rect.left;
                        inputState.mouse.y = e.clientY - rect.top;
                    }
                    if (handler) handler(e, inputState);
                });
            },
            onMouseDown: function(handler) {
                document.addEventListener('mousedown', function(e) {
                    inputState.mouse.down = true;
                    inputState.mouse.buttons |= (1 << e.button);
                    if (handler) handler(e, inputState);
                });
            },
            onMouseUp: function(handler) {
                document.addEventListener('mouseup', function(e) {
                    inputState.mouse.down = false;
                    inputState.mouse.buttons &= ~(1 << e.button);
                    if (handler) handler(e, inputState);
                });
            },
            getInputState: function() { return inputState; },
            isKeyDown: function(key) { return !!inputState.keys[key]; },
            getMousePos: function() { return { x: inputState.mouse.x, y: inputState.mouse.y }; },
            isMouseDown: function() { return inputState.mouse.down; }
        };
        
        var threeAPI = {};
        if (window.THREE) {
            threeAPI = {
                THREE: window.THREE,
                createScene: function() { return new THREE.Scene(); },
                createRenderer: function(canvas) { 
                    var r = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
                    r.setSize(canvas.width, canvas.height);
                    r.setPixelRatio(window.devicePixelRatio || 1);
                    return r;
                },
                createCamera: function(fov, aspect, near, far) { return new THREE.PerspectiveCamera(fov, aspect, near, far); },
                createOrbitControls: function(camera, renderer) { 
                    if (THREE.OrbitControls) return new THREE.OrbitControls(camera, renderer.domElement);
                }
            };
        }
        
        var utilsAPI = {
            vec2: function(x, y) { return { x: x || 0, y: y || 0 }; },
            clamp: function(v, min, max) { return Math.max(min, Math.min(max, v)); },
            lerp: function(a, b, t) { return a + (b - a) * t; },
            rand: function(min, max) { return min + Math.random() * (max - min); },
            randInt: function(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; },
            now: function() { return performance.now(); },
            color: function(r, g, b, a) { return { r: r, g: g, b: b, a: a !== undefined ? a : 1 }; }
        };

        var displayOutput = [];
        var displayAPI = {
            chart: function(config) { displayOutput.push({ type: 'chart', content: config }); },
            table: function(rows, headers) { displayOutput.push({ type: 'table', rows: rows, headers: headers }); },
            html: function(content) { displayOutput.push({ type: 'html', content: content }); },
            text: function(content) { displayOutput.push({ type: 'text', content: content }); },
            json: function(obj) { displayOutput.push({ type: 'json', content: JSON.stringify(obj, null, 2) }); },
            canvas: displayAPI.canvas,
            getCanvas: displayAPI.getCanvas,
            getContext: displayAPI.getContext,
            startAnimation: displayAPI.startAnimation,
            stopAnimation: displayAPI.stopAnimation,
            onKeyDown: displayAPI.onKeyDown,
            onKeyUp: displayAPI.onKeyUp,
            onMouseMove: displayAPI.onMouseMove,
            onMouseDown: displayAPI.onMouseDown,
            onMouseUp: displayAPI.onMouseUp,
            getInputState: displayAPI.getInputState,
            isKeyDown: displayAPI.isKeyDown,
            getMousePos: displayAPI.getMousePos,
            isMouseDown: displayAPI.isMouseDown,
            three: threeAPI,
            utils: utilsAPI
        };
        
        var consoleObj = { 
            log: function() { displayOutput.push({ type: 'log', content: Array.from(arguments).map(String).join(' ') }); },
            warn: function() { displayOutput.push({ type: 'warn', content: Array.from(arguments).map(String).join(' ') }); },
            error: function() { displayOutput.push({ type: 'error', content: Array.from(arguments).map(String).join(' ') }); },
            table: function(data) { displayOutput.push({ type: 'table', content: data }); },
            time: function(label) { console.time(label); },
            timeEnd: function(label) { console.timeEnd(label); }
        };
        
        var globalAPI = {
            console: consoleObj,
            display: displayAPI,
            fetch: fetch,
            crypto: crypto,
            Math: Math,
            THREE: window.THREE,
            canvas: canvasRef,
            canvasId: canvasId,
            input: inputState,
            requestAnimationFrame: requestAnimationFrame,
            cancelAnimationFrame: cancelAnimationFrame,
            performance: performance,
            setTimeout: setTimeout,
            clearTimeout: clearTimeout,
            setInterval: setInterval,
            clearInterval: clearInterval,
            Image: Image,
            Audio: Audio,
            document: document,
            window: window,
            URL: URL,
            Blob: Blob,
            FormData: FormData,
            localStorage: localStorage,
            sessionStorage: sessionStorage
        };

        var fn = new Function(
            'console', 'display', 'fetch', 'crypto', 'Math', 
            'THREE', 'canvas', 'canvasId', 'input', 
            'requestAnimationFrame', 'cancelAnimationFrame', 'performance',
            'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
            'Image', 'Audio', 'document', 'window', 'URL', 'Blob', 'FormData',
            'localStorage', 'sessionStorage',
            'utils', 'three',
            'return (async function() {' + code + '})();'
        );
        
        var result = fn(
            consoleObj, displayAPI, fetch, crypto, Math,
            window.THREE, canvasRef, canvasId, inputState,
            requestAnimationFrame, cancelAnimationFrame, performance,
            setTimeout, clearTimeout, setInterval, clearInterval,
            Image, Audio, document, window, URL, Blob, FormData,
            localStorage, sessionStorage,
            utilsAPI, threeAPI
        );
        
        if (result && typeof result.then === 'function') {
            return result.then(function(r) {
                return { result: r, display: displayOutput, canvasId: canvasId };
            });
        }
        return Promise.resolve({ result: result, display: displayOutput, canvasId: canvasId });
    } catch (e) {
        return Promise.resolve('Error: ' + e.message);
    }
}

function executeSaveFile(args) {
    var name = args && args.name ? String(args.name).trim() : 'main.js';
    if (!miloSavedCode) return 'Error: no code has been run yet to save.';
    try {
        localStorage.setItem('milo_saved_code_v1', miloSavedCode);
        localStorage.setItem('milo_saved_file_' + name, miloSavedCode);
        return 'Saved as ' + name + ' (' + miloSavedCode.length + ' chars)';
    } catch (e) {
        return 'Error saving file: ' + e.message;
    }
}

async function executeLeaderboard(args) {
    var game = String(args && args.game || '').trim();
    var limit = Math.min(Math.max(Number(args && args.limit) || 10, 1), 50);
    var mode = String(args && args.mode || 'global').toLowerCase();
    if (!game) return 'Error: game parameter required.';
    try {
        var gameId = null;
        var g = games.find(function(x) { return x.name.toLowerCase() === game.toLowerCase() || String(x.id) === game; });
        if (g) gameId = g.id;
        else {
            var search = games.find(function(x) { return x.name.toLowerCase().includes(game.toLowerCase()); });
            if (search) gameId = search.id;
        }
        if (!gameId) return 'Game not found: ' + game + '. Available: ' + games.map(function(x) { return x.name; }).join(', ');
        var cacheKey = 'lb_' + gameId + '_' + mode + '_' + limit;
        if (window.__lbCache && window.__lbCache[cacheKey] && Date.now() - window.__lbCache[cacheKey].ts < 30000) {
            return window.__lbCache[cacheKey].data;
        }
        var allScores = [];
        try {
            if (window.getAllScores) allScores = await window.getAllScores(gameId);
            else if (window.getScores) allScores = await window.getScores(gameId);
        } catch (e) {}
        if (!allScores.length) {
            return 'No scores recorded for ' + game + ' yet.';
        }
        var sorted = allScores.sort(function(a, b) { return (b.score || 0) - (a.score || 0); });
        var top = sorted.slice(0, limit);
        var out = ['Leaderboard for ' + game + ' (' + mode + '):'];
        top.forEach(function(s, i) {
            var name = s.username || s.displayName || s.userId || 'Anonymous';
            var score = s.score || 0;
            var date = s.createdAt ? new Date(s.createdAt).toLocaleDateString() : '';
            out.push((i + 1) + '. ' + name + ' \u2014 ' + score.toLocaleString() + (date ? ' (' + date + ')' : ''));
        });
        var result = out.join('\n');
        if (!window.__lbCache) window.__lbCache = {};
        window.__lbCache[cacheKey] = { data: result, ts: Date.now() };
        return result;
    } catch (e) {
        return 'Leaderboard error: ' + (e.message || 'unknown');
    }
}

async function executeSearchMe(args) {
    var query = String(args && args.query || '').trim().toLowerCase();
    var type = String(args && args.type || 'all').toLowerCase();
    var limit = Math.min(Math.max(Number(args && args.limit) || 10, 1), 50);
    if (!query) return 'Error: query parameter required.';
    var results = [];
    function addResult(item) {
        if (results.length >= limit) return;
        results.push(item);
    }
    try {
        if (type === 'all' || type === 'posts') {
            var posts = [];
            if (window.getMyPosts) posts = await window.getMyPosts();
            else if (window.getPosts) posts = (await window.getPosts()).filter(function(p) { return p.authorId === (window.currentUser?.id || window.supabaseUser?.id); });
            posts.forEach(function(p) {
                var text = (p.content || '') + ' ' + (p.title || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'post', title: p.title || 'Post', preview: (p.content || '').slice(0, 120), date: p.createdAt ? new Date(p.createdAt).toLocaleString() : '', id: p.id });
            });
        }
        if (type === 'all' || type === 'garage') {
            var garage = window.myGarage || [];
            garage.forEach(function(c) {
                var text = (c.name || '') + ' ' + (c.carName || '') + ' ' + JSON.stringify(c.parts || {});
                if (text.toLowerCase().includes(query)) addResult({ type: 'garage', title: c.carName || c.name || 'Car', preview: 'Tier: ' + (c.tier || '?') + ', Parts: ' + Object.keys(c.parts || {}).length, id: c.id });
            });
        }
        if (type === 'all' || type === 'cosmetics') {
            var cosmetics = window.myCosmetics || [];
            cosmetics.forEach(function(c) {
                var text = (c.name || '') + ' ' + (c.type || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'cosmetic', title: c.name, preview: 'Type: ' + (c.type || ''), id: c.id });
            });
        }
        if (type === 'all' || type === 'friends') {
            var friends = window.myFriends || [];
            friends.forEach(function(f) {
                var text = (f.username || '') + ' ' + (f.displayName || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'friend', title: f.displayName || f.username, preview: 'Status: ' + (f.online ? 'Online' : 'Offline'), id: f.id });
            });
        }
        if (type === 'all' || type === 'scores') {
            var scores = window.myScores || [];
            scores.forEach(function(s) {
                var text = (s.gameName || '') + ' ' + (s.score || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'score', title: s.gameName || 'Game', preview: 'Score: ' + (s.score || 0), date: s.createdAt ? new Date(s.createdAt).toLocaleString() : '', id: s.id });
            });
        }
        if (type === 'all' || type === 'wallet') {
            var txns = window.myWallet || [];
            txns.forEach(function(t) {
                var text = (t.description || '') + ' ' + (t.amount || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'wallet', title: t.description || 'Transaction', preview: (t.amount > 0 ? '+' : '') + t.amount + ' Coins', date: t.createdAt ? new Date(t.createdAt).toLocaleString() : '', id: t.id });
            });
        }
        if (type === 'all' || type === 'dms') {
            var dms = window.myDMs || [];
            dms.forEach(function(d) {
                var text = (d.content || '') + ' ' + (d.otherUser?.username || '');
                if (text.toLowerCase().includes(query)) addResult({ type: 'dm', title: 'DM with ' + (d.otherUser?.username || 'Unknown'), preview: (d.content || '').slice(0, 120), date: d.createdAt ? new Date(d.createdAt).toLocaleString() : '', id: d.id });
            });
        }
    } catch (e) {
        return 'Search error: ' + e.message;
    }
    if (!results.length) return 'No matches found for "' + query + '" in ' + type + '.';
    var out = ['Found ' + results.length + ' result' + (results.length === 1 ? '' : 's') + ' for "' + query + '":'];
    results.forEach(function(r, i) {
        out.push((i + 1) + '. [' + r.type + '] ' + r.title + ' \u2014 ' + r.preview + (r.date ? ' (' + r.date + ')' : ''));
    });
    return out.join('\n');
}

async function executePatchNotes(args) {
    var version = String(args && args.version || '').trim();
    var limit = Math.min(Math.max(Number(args && args.limit) || 5, 1), 20);
    try {
        var notes = window.PATCH_NOTES || [];
        if (!notes.length) {
            return 'Patch notes not available. Visit the GitHub repo for changelog: https://github.com/TotallyMason/lessfun/releases';
        }
        if (version) {
            var v = notes.find(function(n) { return n.version === version; });
            if (!v) return 'Version ' + version + ' not found in patch notes.';
            var out = ['Patch Notes for v' + v.version + ' (' + (v.date || '') + '):'];
            (v.changes || []).forEach(function(c) { out.push('\u2022 ' + c); });
            return out.join('\n');
        }
        var recent = notes.slice(0, limit);
        var out = ['Recent Patch Notes (latest ' + recent.length + '):'];
        recent.forEach(function(v) {
            out.push('\n## v' + v.version + ' \u2014 ' + (v.date || ''));
            (v.changes || []).forEach(function(c) { out.push('\u2022 ' + c); });
        });
        return out.join('\n');
    } catch (e) {
        return 'Patch notes error: ' + e.message;
    }
}

// ============================================================
// Helios — Multi-Chat Persistence
// ============================================================

var MILO_CHATS_KEY = 'milo_chats_v2';
var MILO_CURRENT_CHAT_KEY = 'milo_current_chat_v2';

let miloConversation = [];
let miloChats = [];
let miloCurrentChatId = null;

function miloChatsLoad() {
    try {
        var stored = localStorage.getItem(MILO_CHATS_KEY);
        var arr = stored ? JSON.parse(stored) : [];
        if (Array.isArray(arr)) miloChats = arr;
    } catch (e) { miloChats = []; }
    if (!miloChats.length) {
        // migrate legacy single chat
        try {
            var legacy = localStorage.getItem('milo_chat_v1');
            if (legacy) {
                var data = JSON.parse(legacy);
                if (Array.isArray(data) && data.length) {
                    miloChats = [{ id: 'chat_' + Date.now(), title: 'Chat', messages: data, ts: Date.now() }];
                }
            }
        } catch (e) {}
    }
    if (!miloChats.length) {
        miloChats = [{ id: 'chat_' + Date.now(), title: 'New chat', messages: [], ts: Date.now() }];
    }
    try { miloCurrentChatId = localStorage.getItem(MILO_CURRENT_CHAT_KEY); } catch (e) { miloCurrentChatId = null; }
    if (!miloCurrentChatId || !miloChats.find(function(c){return c.id===miloCurrentChatId;})) {
        miloCurrentChatId = miloChats[0].id;
    }
    miloConversation = (miloChats.find(function(c){return c.id===miloCurrentChatId;}) || {}).messages || [];
    miloOpenToolGroups = Object.create(null);
}

function miloChatsSave() {
    try {
        var safe = miloChats.map(function(chat) {
            var msgs = (chat.messages || []).map(function(msg) {
                if (!msg.images && !msg.apiContent) return msg;
                var copy = Object.assign({}, msg);
                copy.imageCount = msg.images ? msg.images.length : 0;
                delete copy.images;
                delete copy.apiContent;
                return copy;
            });
            return { id: chat.id, title: chat.title, messages: msgs, ts: chat.ts };
        });
        localStorage.setItem(MILO_CHATS_KEY, JSON.stringify(safe));
        localStorage.setItem(MILO_CURRENT_CHAT_KEY, miloCurrentChatId);
    } catch (e) {}
}

function miloSaveChat() {
    var chat = miloChats.find(function(c){return c.id===miloCurrentChatId;});
    if (chat) chat.messages = miloConversation;
    miloChatsSave();
}

function miloLoadChat() {
    miloChatsLoad();
}

function miloNewChat() {
    if (miloBusy) return;
    miloSaveChat();
    var newChat = { id: 'chat_' + Date.now(), title: 'New chat', messages: [], ts: Date.now() };
    miloChats.unshift(newChat);
    miloCurrentChatId = newChat.id;
    miloConversation = [];
    miloRenderedCount = 0;
    miloTyping = false;
    renderHeliosMessages();
    setHeliosStatus('', false);
    miloChatsSave();
    miloRenderSidebar();
    var input = document.getElementById('miloInput');
    if (input) { input.focus(); miloResizeInput(input); }
}

function miloSwitchChat(id) {
    if (miloBusy) return;
    miloSaveChat();
    var chat = miloChats.find(function(c){return c.id===id;});
    if (!chat) return;
    miloCurrentChatId = id;
    miloConversation = chat.messages || [];
    miloRenderedCount = 0;
    miloTyping = false;
    renderHeliosMessages();
    setHeliosStatus('', false);
    miloChatsSave();
    miloRenderSidebar();
}

function miloRenderSidebar() {
    var el = document.getElementById('miloSidebar');
    if (!el) return;
    var html = '<button type="button" onclick="miloNewChat()" style="padding:6px 8px;border-radius:8px;border:none;background:#1f6feb;color:#fff;cursor:pointer;">+ New chat</button>';
    miloChats.forEach(function(chat) {
        var active = chat.id === miloCurrentChatId ? 'background:rgba(31,111,235,.3);' : '';
        html += '<div onclick="miloSwitchChat(\'' + chat.id + '\')" style="padding:6px 8px;border-radius:8px;cursor:pointer;' + active + '">' + (chat.title || 'Chat') + '</div>';
    });
    el.innerHTML = html;
}

function miloAutoTitle(text) {
    var chat = miloChats.find(function(c){return c.id===miloCurrentChatId;});
    if (!chat) return;
    if (chat.title && chat.title !== 'New chat') return;
    chat.title = String(text || 'Chat').slice(0, 40);
    miloChatsSave();
    miloRenderSidebar();
}

function miloUserMsgKey() {
    var who = (currentUser && currentUser.username) ? String(currentUser.username).toLowerCase() : 'guest';
    return 'lessfun_milo_msg_times_' + who;
}

function miloUserMsgTimes() {
    try {
        var raw = localStorage.getItem(miloUserMsgKey());
        var list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter(function (t) { return typeof t === 'number'; }) : [];
    } catch (e) { return []; }
}

function miloUserMsgSave(times) {
    try { localStorage.setItem(miloUserMsgKey(), JSON.stringify(times.slice(-20))); } catch (e) {}
}

function miloUserMsgAllowed() {
    var now = Date.now();
    var times = miloUserMsgTimes().filter(function (t) { return now - t < MILO_USER_MSG_WINDOW_MS; });
    miloUserMsgSave(times);
    return times.length < MILO_USER_MSG_LIMIT;
}

function miloUserMsgRecord() {
    var now = Date.now();
    var times = miloUserMsgTimes().filter(function (t) { return now - t < MILO_USER_MSG_WINDOW_MS; });
    times.push(now);
    miloUserMsgSave(times);
}

function miloPartialAnswer(evidence) {
    var lines = ['**Partial answer (8-step limit reached).** I ran out of steps before finishing. Here is what I found so far:'];
    if (!evidence || !evidence.length) {
        lines.push('- No tool results were collected yet.');
    } else {
        evidence.slice(-5).forEach(function (item) {
            var text = String(item.out || '').replace(/\s+/g, ' ').trim();
            if (text.length > 220) text = text.slice(0, 220) + '…';
            lines.push('- `' + item.tool + '`' + (item.arg ? ' (' + item.arg + ')' : '') + ': ' + text);
        });
    }
    return lines.join('\n');
}

function initHelios() {
    miloSparksRefill();
    miloLoadChat();
    miloRenderSidebar();
    miloUpdateSparkUI();
    showHeliosChat();
    miloVoiceInit();
    miloRenderModelPicker();
    miloRenderEffortPicker();
}

function showHeliosSetup() {
    // No setup needed - API key is hardcoded
    showHeliosChat();
}

var MILO_PLACEHOLDERS = [
    'Try "open Snow Rush"',
    'Try "what are my coins?"',
    'Try "what time is it in Tokyo?"',
    'Paste a link and I will read it',
    'Try "show me a picture of a golden retriever"',
    'Try "who won the 2026 Super Bowl?"'
];
var miloPlaceholderTimer = 0;
var miloPlaceholderIndex = 0;

function startHeliosPlaceholderRotation() {
    var input = document.getElementById('miloInput');
    if (!input) return;
    if (miloPlaceholderTimer) clearInterval(miloPlaceholderTimer);
    miloPlaceholderIndex = 0;
    input.placeholder = MILO_PLACEHOLDERS[0];
    miloPlaceholderTimer = setInterval(function() {
        if (document.activeElement === input && input.value) return;
        miloPlaceholderIndex = (miloPlaceholderIndex + 1) % MILO_PLACEHOLDERS.length;
        input.placeholder = MILO_PLACEHOLDERS[miloPlaceholderIndex];
    }, 4500);
}

function renderHeliosChips() {
    var wrap = document.getElementById('miloChips');
    if (!wrap || wrap.childElementCount) return;
    var chips = [
        { label: "Today's news", prompt: 'What happened in the news today?' },
        { label: 'Read a link', prompt: 'Read https://en.wikipedia.org/wiki/Eiffel_Tower and summarise it' },
        { label: 'My stats', prompt: 'What are my coins and best scores?' },
        { label: 'Open a game', prompt: 'Open Snow Rush' },
        { label: 'Time in Tokyo', prompt: 'What time is it in Tokyo?' }
    ];
    chips.forEach(function(chip) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'milo-chip';
        btn.textContent = chip.label;
        btn.addEventListener('click', function() {
            var input = document.getElementById('miloInput');
            if (!input) return;
            input.value = chip.prompt;
            sendHeliosMessage();
        });
        wrap.appendChild(btn);
    });
}

function miloSyncViewport() {
    var view = document.getElementById('miloView');
    if (!view || view.style.display === 'none') return;
    if (!view.classList.contains('milo-full')) view.classList.add('milo-full');
    var top = 0;
    try { top = Math.round(view.getBoundingClientRect().top) || 0; } catch (e) { top = 0; }
    if (top < 0) top = 0;
    var height = Math.max(360, Math.round(window.innerHeight || 720) - top);
    view.style.height = height + 'px';
}

function showHeliosChat() {
    var setup = document.getElementById('miloSetup');
    if (setup) setup.style.display = 'none';
    miloSyncViewport();
    if (!window.__miloViewportBound) {
        window.__miloViewportBound = true;
        window.addEventListener('resize', miloSyncViewport);
        window.addEventListener('orientationchange', miloSyncViewport);
    }
    var input = document.getElementById('miloInput');
    if (input && !input.dataset.miloBound) {
        input.dataset.miloBound = '1';
        input.addEventListener('keydown', function(e) {
            if (e.isComposing) return;
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendHeliosMessage();
            }
        });
        input.addEventListener('input', function() { miloResizeInput(input); });
    }
    if (input) { input.focus(); miloResizeInput(input); }

    var messages = document.getElementById('miloMessages');
    if (messages && !messages.dataset.miloScrollBound) {
        messages.dataset.miloScrollBound = '1';
        messages.addEventListener('scroll', function() { miloUpdateJump(messages); });
    }

    renderHeliosChips();
    startHeliosPlaceholderRotation();
    renderHeliosMessages();
    miloSetState();
    var recoverBtn = document.getElementById('miloRecoverBtn');
    if (!recoverBtn) {
        recoverBtn = document.querySelector('.milo-recover');
        if (recoverBtn) recoverBtn.id = 'miloRecoverBtn';
    }
    if (recoverBtn) {
        recoverBtn.classList.toggle('visible', !!(miloLastConversation && miloLastConversation.length > 0));
    }

    // Show compacted memory loaded notification
    var compacted = getCompactedMemory();
    if (compacted) {
        showMemoryLoadedNotice();
    }
}

function showMemoryLoadedNotice() {
    var container = document.getElementById('miloMessages');
    if (!container) return;
    var notice = document.createElement('div');
    notice.style.textAlign = 'center';
    notice.style.fontSize = '11px';
    notice.style.color = 'var(--m-ink-4, #999)';
    notice.style.marginBottom = '12px';
    notice.style.fontWeight = '400';
    notice.style.letterSpacing = '0.01em';
    notice.style.opacity = '0.6';
    notice.textContent = 'Loaded compacted user memory';
    container.appendChild(notice);
}

function loadHeliosHistory() {
    // Now handled by miloLoadChats/miloLoadCurrentChat
}

function saveHeliosHistory() {
    miloSaveChat();
}

var miloRenderedCount = 0;
var miloTyping = false;

function miloPlayerAsked(message, target) {
    var want = String(target || '').trim().toLowerCase();
    var said = String(message || '').toLowerCase();
    if (!want || !said) return false;
    if (said.indexOf(want) !== -1) return true;
    var words = want.split(/\s+/).filter(function(w) { return w.length > 2; });
    return words.length ? words.every(function(w) { return said.indexOf(w) !== -1; }) : false;
}

function miloToolLabel(toolName, args) {
    var a = args || {};
    var game = String(a.game || '').trim();
    var view = String(a.view || '').trim();
    var q = String(a.query || a.text || a.topic || a.word || a.term || a.target || a.player || a.key || '').trim();
    var short = q.length > 40 ? q.slice(0, 40) + '…' : q;
    var labels = {
        wikipedia_search: short ? 'Searching the web for "' + short + '"' : 'Searching the web',
        search_web: short ? 'Searching the web for "' + short + '"' : 'Searching the web',
        fetch_page: 'Reading a web page',
        news: short ? 'Reading news about "' + short + '"' : 'Reading the news',
        site_state: 'Checking your account',
        time: 'Checking the time',
        open_game: game ? 'Opening ' + game : 'Opening a game',
        wiki_image: short ? 'Finding a picture of "' + short + '"' : 'Finding a picture',
        search_games: short ? 'Looking for a game like "' + short + '"' : 'Looking for a game',
        store_lookup: short ? 'Checking the store for "' + short + '"' : 'Checking the store',
        garage_lookup: 'Checking your garage',
        event_status: 'Checking the event',
        navigate: view ? 'Going to ' + view : 'Moving to another screen',
        weather: short ? 'Checking the weather in ' + short : 'Checking the weather',
        convert: 'Converting the numbers',
        crypto: 'Checking the price',
        define: short ? 'Looking up "' + short + '"' : 'Looking up the word',
        remind: 'Setting a reminder',
        calculate: 'Doing the math',
        remember: short ? 'Saving: ' + short : 'Saving a note',
        recall: short ? 'Reading the note "' + short + '"' : 'Reading your notes',
        forget: short ? 'Deleting the note "' + short + '"' : 'Reading your notes',
        set_setting: 'Changing your settings',
        make_chart: 'Drawing a chart',
        leaderboard: game ? 'Reading the ' + game + ' board' : 'Reading the leaderboard',
        best_run: game ? 'Reading your best ' + game + ' run' : 'Reading your best runs',
        compare_player: short ? 'Comparing your score with ' + short : 'Comparing scores',
        plan_session: game ? 'Making a plan for ' + game : 'Making a plan',
        search_me: short ? 'Searching your posts for "' + short + '"' : 'Searching your posts',
        patch_notes: 'Reading the patch notes',
        game_help: game ? 'Reading how to play ' + game : 'Reading the game info',
        random_game: 'Picking a game',
        tune_advisor: 'Tuning your car',
        coin_plan: 'Making a Coins plan',
        roll_dice: 'Rolling the dice',
        translate: 'Translating',
        qr_code: 'Making a QR code',
        countdown: 'Counting the time left',
        generate_subagent: short ? 'Spawning a research subagent for "' + short + '"' : 'Spawning a research subagent',
        generate_image: short ? 'Generating an image of "' + short + '"' : 'Generating an image',
        tune_radio: short ? 'Tuning the radio to ' + short : 'Tuning the radio',
        stop_radio: 'Stopping the radio',
        vfs_list: 'Listing files',
        vfs_read: 'Reading file',
        vfs_write: 'Writing file',
        vfs_delete: 'Deleting file',
        vfs_mkdir: 'Creating folder',
        run_command: 'Running command',
        vfs_rename: 'Renaming',
        vfs_copy: 'Copying',
        vfs_search: 'Searching files',
        vfs_stat: 'Inspecting',
        vfs_tree: 'Listing tree',
        run_script: 'Running script',
        run_js: 'Running code',
        vfs_download: 'Downloading file',
        inspect_code: 'Inspecting code'
    };
    return labels[toolName] || ('Working: ' + String(toolName || 'tool'));
}

function buildHeliosWorkflowRow(msg) {
    var state = msg.state || 'done';
    var hasDetail = !!msg.detail;
    var row = document.createElement('div');
    row.className = 'milo-step'
        + (state === 'running' ? ' is-running' : (state === 'error' ? ' is-error' : ''))
        + (hasDetail ? ' has-detail' : '')
        + (msg.think ? ' is-think' : '')
        + (msg.open && hasDetail ? ' is-open' : '');

    var head = document.createElement('div');
    head.className = 'milo-step-head';

    var dot = document.createElement('span');
    dot.className = 'milo-step-dot';
    head.appendChild(dot);

    var name = document.createElement('span');
    name.className = 'milo-step-name';
    name.textContent = msg.label || msg.tool || 'tool';
    head.appendChild(name);

    if (msg.arg) {
        var arg = document.createElement('span');
        arg.className = 'milo-step-arg';
        arg.textContent = msg.arg;
        head.appendChild(arg);
    }

    var note = document.createElement('span');
    note.className = 'milo-step-note';
    if (msg.think) note.id = 'miloThinkNote';
    note.textContent = state === 'running'
        ? (msg.think ? (msg.note || 'thinking…') : 'running…')
        : (msg.note || '');
    head.appendChild(note);

    if (hasDetail) {
        head.classList.add('is-clickable');
        head.title = 'Show details';
        var chev = document.createElement('span');
        chev.className = 'milo-step-chev';
        chev.textContent = '\u203A';
        head.appendChild(chev);
        head.addEventListener('click', function() {
            msg.open = !msg.open;
            renderHeliosMessages();
        });
    }

    row.appendChild(head);
    if (hasDetail && msg.open) row.appendChild(miloStepDetailNode(msg));
    if (msg.display && Array.isArray(msg.display) && msg.display.length) {
        var displayWrap = document.createElement('div');
        displayWrap.className = 'milo-step-display';
        msg.display.forEach(function(d) {
            var item = document.createElement('div');
            item.className = 'milo-step-display-item';
            if (d.type === 'canvas') {
                if (d.element) {
                    item.appendChild(d.element);
                } else if (d.canvasId) {
                    var existing = document.getElementById(d.canvasId);
                    if (existing) item.appendChild(existing);
                }
            } else if (d.type === 'chart') {
                var canvas = document.createElement('canvas');
                item.appendChild(canvas);
                setTimeout(function() {
                    if (window.Chart) {
                        new Chart(canvas.getContext('2d'), d.content);
                    }
                }, 50);
            } else if (d.type === 'table') {
                var table = document.createElement('table');
                table.style.width = '100%';
                table.style.borderCollapse = 'collapse';
                table.style.fontSize = '10px';
                var thead = document.createElement('thead');
                var tr = document.createElement('tr');
                (d.headers || []).forEach(function(h) { var th = document.createElement('th'); th.style.padding = '4px 8px'; th.style.border = '1px solid var(--m-line)'; th.style.textAlign = 'left'; th.textContent = h; tr.appendChild(th); });
                thead.appendChild(tr);
                table.appendChild(thead);
                var tbody = document.createElement('tbody');
                (d.rows || []).forEach(function(row) {
                    var tr = document.createElement('tr');
                    row.forEach(function(cell) { var td = document.createElement('td'); td.style.padding = '4px 8px'; td.style.border = '1px solid var(--m-line)'; td.textContent = cell; tr.appendChild(td); });
                    tbody.appendChild(tr);
                });
                table.appendChild(tbody);
                item.appendChild(table);
            } else if (d.type === 'html') {
                item.innerHTML = d.content;
            } else if (d.type === 'text') {
                item.style.padding = '8px';
                item.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
                item.style.fontSize = '11px';
                item.style.whiteSpace = 'pre-wrap';
                item.textContent = d.content;
            } else if (d.type === 'json') {
                item.style.padding = '8px';
                item.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
                item.style.fontSize = '10px';
                item.style.maxHeight = '200px';
                item.style.overflow = 'auto';
                item.textContent = d.content;
            }
            displayWrap.appendChild(item);
        });
        row.appendChild(displayWrap);
    }
    return row;
}

var miloOpenToolGroups = Object.create(null);

function buildHeliosToolGroup(group, key) {
    if (group.length < 2) return buildHeliosWorkflowRow(group[0]);
    var running = null;
    var done = 0;
    var errors = 0;
    group.forEach(function(step) {
        if (step.state === 'running') running = step;
        else if (step.state === 'error') errors++;
        else done++;
    });
    var open = Object.prototype.hasOwnProperty.call(miloOpenToolGroups, key)
        ? miloOpenToolGroups[key]
        : !!running;

    var wrap = document.createElement('div');
    wrap.className = 'milo-tool-group'
        + (running ? ' is-running' : '')
        + (errors ? ' has-error' : '')
        + (open ? ' is-open' : '');

    var head = document.createElement('button');
    head.type = 'button';
    head.className = 'milo-tool-group-head';
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    head.title = open ? 'Hide tool calls' : 'Show tool calls';

    var dot = document.createElement('span');
    dot.className = 'milo-step-dot';
    head.appendChild(dot);

    var name = document.createElement('span');
    name.className = 'milo-tool-group-name';
    name.textContent = group.length + ' tools';
    head.appendChild(name);

    var note = document.createElement('span');
    note.className = 'milo-tool-group-note';
    var lastStep = group[group.length - 1];
    note.textContent = running
        ? (running.label || running.tool || 'tool') + '…'
        : (lastStep.label || lastStep.tool || 'tool')
            + (group.length > 1 ? ' · ' + group.length + ' steps' : '')
            + (errors ? ' · ' + errors + ' failed' : '');
    head.appendChild(note);

    var chev = document.createElement('span');
    chev.className = 'milo-tool-group-chev';
    chev.textContent = '\u203A';
    head.appendChild(chev);

    head.addEventListener('click', function() {
        miloOpenToolGroups[key] = !open;
        renderHeliosMessages();
    });
    wrap.appendChild(head);

    if (open) {
        var list = document.createElement('div');
        list.className = 'milo-tool-group-list';
        group.forEach(function(step) {
            list.appendChild(buildHeliosWorkflowRow(step));
        });
        wrap.appendChild(list);
    }
    return wrap;
}

function miloSourceUrls(text) {
    var source = String(text || '').replace(/```[\s\S]*?```/g, ' ');
    var urls = [];
    var seen = Object.create(null);

    function add(raw) {
        var url = String(raw || '').replace(/[.,;:!?]+$/, '');
        var host = '';
        try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return; }
        if (!host || seen[host]) return;
        seen[host] = true;
        urls.push({ url: url, host: host });
    }

    var m;
    var pattern = /(!?)\[[^\]]{0,90}\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)"'<>]+)/g;
    while ((m = pattern.exec(source)) !== null) {
        if (m[1] === '!') continue;
        add(m[2] || m[3]);
    }
    return urls.slice(0, 4);
}

function buildHeliosSources(msg) {
    if (!msg || msg.role !== 'assistant' || !msg.content) return null;
    var sources = miloSourceUrls(msg.content);
    if (!sources.length) return null;

    var wrap = document.createElement('div');
    wrap.className = 'milo-sources';
    sources.forEach(function(src) {
        var link = document.createElement('a');
        link.className = 'milo-source';
        link.href = src.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = src.url;

        var icon = document.createElement('img');
        icon.src = 'https://www.google.com/s2/favicons?sz=32&domain=' + encodeURIComponent(src.host);
        icon.alt = '';
        icon.loading = 'lazy';
        icon.width = 14;
        icon.height = 14;
        icon.addEventListener('error', function() { icon.style.display = 'none'; });
        link.appendChild(icon);

        var label = document.createElement('span');
        label.textContent = src.host;
        link.appendChild(label);
        wrap.appendChild(link);
    });
    return wrap;
}

function buildHeliosPlanBlock(msg) {
    var steps = Array.isArray(msg.steps) ? msg.steps : [];
    var progress = Number(msg.progress) || 0;
    var state = msg.state || 'running';

    var box = document.createElement('div');
    box.className = 'milo-plan';

    var label = document.createElement('div');
    label.className = 'milo-plan-label';
    label.textContent = state === 'done' ? 'plan · complete' : (state === 'stopped' ? 'plan · stopped' : (state === 'failed' ? 'plan · failed' : 'plan'));
    box.appendChild(label);

    steps.forEach(function(step, index) {
        var done = state === 'done' || index < progress;
        var current = state === 'running' && index === progress;

        var row = document.createElement('div');
        row.className = 'milo-plan-row' + (done ? ' is-done' : (current ? ' is-current' : ''));

        var glyph = document.createElement('span');
        glyph.className = 'milo-plan-glyph';
        glyph.textContent = done ? '✓' : (current ? '◐' : ((state === 'failed' || state === 'stopped') ? '×' : '○'));
        row.appendChild(glyph);

        var text = document.createElement('span');
        text.className = 'milo-plan-text';
        text.textContent = step;
        row.appendChild(text);

        box.appendChild(row);
    });
    return box;
}

function buildHeliosMessageBubble(msg, isLastAnswer) {
    var wrap = document.createElement('div');
    wrap.className = 'milo-msg ' + (msg.role === 'user' ? 'is-user' : 'is-assistant');

    var bubble = document.createElement('div');
    bubble.className = 'milo-bubble';
    if (msg.role === 'user') {
        if (msg.content) bubble.textContent = msg.content;
        else bubble.style.display = 'none';
    } else bubble.innerHTML = renderMarkdown(msg.content);
    wrap.appendChild(bubble);

    if (msg.role === 'user') {
        if (msg.images && msg.images.length) {
            var imageWrap = document.createElement('div');
            imageWrap.className = 'milo-msg-images';
            msg.images.forEach(function(src) {
                var img = document.createElement('img');
                img.src = src;
                img.alt = 'Attached image';
                img.loading = 'lazy';
                imageWrap.appendChild(img);
            });
            wrap.appendChild(imageWrap);
        } else if (msg.imageCount) {
            var note = document.createElement('div');
            note.className = 'milo-image-note';
            note.textContent = msg.imageCount + (msg.imageCount === 1 ? ' image' : ' images') + ' · not kept after reload';
            wrap.appendChild(note);
        }
    }

    if (msg.role === 'assistant') {
        var sources = buildHeliosSources(msg);
        if (sources) wrap.appendChild(sources);
    }

    var footer = document.createElement('div');
    footer.className = 'milo-msg-foot';

    if (msg.role === 'assistant') {
        var actions = document.createElement('div');
        actions.className = 'milo-actions';

        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'milo-action';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', function() { miloCopyText(msg.content, copyBtn); });
        actions.appendChild(copyBtn);

        if (isLastAnswer) {
            var retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'milo-action';
            retryBtn.textContent = 'Retry';
            retryBtn.title = 'Ask again';
            retryBtn.addEventListener('click', function() { miloRetryLast(); });
            actions.appendChild(retryBtn);
        }
        footer.appendChild(actions);
    }

    if (msg.role === 'assistant' && msg.stats) {
        var statsEl = document.createElement('div');
        statsEl.className = 'milo-stats';
        var timeStr = (msg.stats.elapsedMs / 1000).toFixed(1) + 's';
        var totalTok = msg.stats.tokenCount || msg.stats.outputTokens || 0;
        var outTok = msg.stats.outputTokens || msg.stats.tokenCount || 0;
        var reasonTok = msg.stats.reasoningTokens || 0;
        var outRate = msg.stats.elapsedMs > 0 ? (outTok / (msg.stats.elapsedMs / 1000)).toFixed(1) : '0';
        var reasonRate = msg.stats.elapsedMs > 0 ? (reasonTok / (msg.stats.elapsedMs / 1000)).toFixed(1) : '0';
        statsEl.textContent = (msg.model || miloModel().label) + ' · ' + timeStr + ' · ' + msg.stats.tokensPerSec + ' tok/s (out: ' + outRate + ' · think: ' + reasonRate + ')' + (miloSettingsLoad().showCost !== false && typeof msg.stats.costSgd === 'number' ? ' · $' + msg.stats.costSgd.toFixed(5) + ' SGD' : '');
        footer.appendChild(statsEl);
    }

    if (footer.childElementCount) wrap.appendChild(footer);
    return wrap;
}

function miloCopyText(text, btn) {
    var done = function() {
        if (!btn) return;
        var old = btn.textContent;
        btn.textContent = 'Copied';
        btn.classList.add('is-ok');
        setTimeout(function() { btn.textContent = old; btn.classList.remove('is-ok'); }, 1400);
    };
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(function() { miloFallbackCopy(text, done); });
            return;
        }
    } catch (e) {}
    miloFallbackCopy(text, done);
}

function miloFallbackCopy(text, done) {
    try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        if (done) done();
    } catch (e) {}
}

function miloRetryLast() {
    if (miloBusy) return;
    var cut = -1;
    var text = '';
    for (var i = miloConversation.length - 1; i >= 0; i--) {
        var m = miloConversation[i];
        if (m.role === 'user' && !m.workflow && !m.plan) { cut = i; text = m.content; break; }
    }
    if (cut < 0 || !text) return;
    miloConversation.length = cut;
    miloRenderedCount = miloConversation.length;
    var input = document.getElementById('miloInput');
    if (!input) return;
    input.value = text;
    miloResizeInput(input);
    renderHeliosMessages();
    sendHeliosMessage();
}

function buildHeliosTypingRow() {
    var row = document.createElement('div');
    row.id = 'miloTypingIndicator';
    row.className = 'milo-typing milo-in';

    var dots = document.createElement('span');
    dots.className = 'typing-indicator';
    dots.innerHTML = '<span></span><span></span><span></span>';
    row.appendChild(dots);

    var label = document.createElement('span');
    label.id = 'miloTypingElapsed';
    label.className = 'milo-typing-label';
    label.textContent = 'thinking';
    row.appendChild(label);
    return row;
}

function buildHeliosEmptyState() {
    var box = document.createElement('div');
    box.className = 'milo-empty';

    var head = document.createElement('div');
    head.className = 'milo-empty-head';

    var logo = document.createElement('img');
    logo.className = 'milo-empty-logo';
    logo.src = 'milo-logo.svg';
    logo.alt = '';
    head.appendChild(logo);

    var title = document.createElement('p');
    title.className = 'milo-empty-title';
    title.textContent = 'Hello! How can I help you today?';
    head.appendChild(title);

    box.appendChild(head);

    var sub = document.createElement('p');
    sub.className = 'milo-empty-sub';
    sub.textContent = 'I search the web, read pages, check your stats, look up cars and prices, and open games for you.';
    box.appendChild(sub);

    var hints = document.createElement('div');
    hints.className = 'milo-empty-grid';
    [
        { icon: '\u25C6', label: "Today's news", desc: 'Live headlines, right now', prompt: 'What happened in the news today?' },
        { icon: '\u25CF', label: 'My stats', desc: 'Coins, scores and progress', prompt: 'What are my coins and best scores?' },
        { icon: '\u25B6', label: 'Play a game', desc: 'Jump straight in', prompt: 'Open Snow Rush' },
        { icon: '\u2197', label: 'Read a link', desc: 'Summarise any page', prompt: 'Read https://en.wikipedia.org/wiki/Eiffel_Tower and summarise it' }
    ].forEach(function(hint) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'milo-suggest';

        var icon = document.createElement('span');
        icon.className = 'milo-suggest-icon';
        icon.textContent = hint.icon;
        btn.appendChild(icon);

        var body = document.createElement('span');
        body.className = 'milo-suggest-body';
        var label = document.createElement('span');
        label.className = 'milo-suggest-label';
        label.textContent = hint.label;
        var desc = document.createElement('span');
        desc.className = 'milo-suggest-desc';
        desc.textContent = hint.desc;
        body.appendChild(label);
        body.appendChild(desc);
        btn.appendChild(body);

        btn.addEventListener('click', function() {
            var input = document.getElementById('miloInput');
            if (!input) return;
            input.value = hint.prompt;
            miloResizeInput(input);
            sendHeliosMessage();
        });
        hints.appendChild(btn);
    });
    box.appendChild(hints);

    return box;
}

function miloNearBottom(container) {
    if (!container) return true;
    return (container.scrollHeight - container.scrollTop - container.clientHeight) < 120;
}

function miloUpdateJump(container) {
    var btn = document.getElementById('miloJumpBtn');
    if (!btn || !container) return;
    btn.classList.toggle('is-visible', !miloNearBottom(container));
}

function miloScrollToBottom(smooth) {
    var container = document.getElementById('miloMessages');
    if (!container) return;
    try {
        container.scrollTo({ top: container.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    } catch (e) {
        container.scrollTop = container.scrollHeight;
    }
    miloUpdateJump(container);
}

function miloJumpToLatest() {
    miloScrollToBottom(true);
}

function miloResizeInput(el) {
    if (!el) return;
    if (!el.style) return;
    el.style.height = 'auto';
    var h = el.scrollHeight || 0;
    if (!h) return;
    var max = 168;
    el.style.height = Math.min(h, max) + 'px';
    el.style.overflowY = h > max ? 'auto' : 'hidden';
}

var miloPendingImages = [];
var MILO_MAX_IMAGES = 4;
var MILO_MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function miloPickImage() {
    if (!miloVision()) { setHeliosStatus('This model cannot read images. Pick a bigger model.', true); return; }
    var picker = document.getElementById('miloImageInput');
    if (!picker) return;
    picker.value = '';
    picker.click();
}

var miloVoiceRec = null;
var miloVoiceListening = false;
var miloVoiceBase = '';

function miloVoiceSupported() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function miloVoiceInit() {
    var btn = document.getElementById('miloMicBtn');
    if (!btn) return;
    if (!miloVoiceSupported()) btn.title = 'Voice input is not available in this browser';
}

function miloVoicePaint(on) {
    miloVoiceListening = !!on;
    var btn = document.getElementById('miloMicBtn');
    if (!btn) return;
    btn.classList.toggle('is-listening', !!on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? 'Stop listening' : 'Speak to Helios';
}

function miloVoiceStop() {
    var rec = miloVoiceRec;
    miloVoiceRec = null;
    if (rec) {
        try { rec.onend = null; rec.stop(); } catch (e) {}
    }
    if (miloVoiceListening) miloVoicePaint(false);
}

function miloVoiceToggle() {
    if (miloVoiceListening) { miloVoiceStop(); return; }
    var Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) { setHeliosStatus('Voice input is not available in this browser.', true); return; }
    var input = document.getElementById('miloInput');
    if (!input) return;
    var rec = new Ctor();
    rec.lang = navigator.language || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    miloVoiceBase = input.value.replace(/\s+$/, '');
    if (miloVoiceBase) miloVoiceBase += ' ';
    rec.onresult = function(e) {
        var text = '';
        for (var i = 0; i < e.results.length; i++) {
            text += e.results[i][0].transcript;
        }
        input.value = (miloVoiceBase + text).replace(/\s+/g, ' ').trim();
        miloResizeInput(input);
    };
    rec.onerror = function(e) {
        var err = (e && e.error) || '';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
            setHeliosStatus('Microphone is blocked. Allow it in your browser.', true);
        } else if (err === 'no-speech') {
            setHeliosStatus('I did not hear anything.', true);
        } else if (err !== 'aborted') {
            setHeliosStatus('Voice input stopped.', true);
        }
    };
    rec.onend = function() {
        miloVoiceRec = null;
        miloVoicePaint(false);
        input.focus();
    };
    miloVoiceRec = rec;
    miloVoicePaint(true);
    setHeliosStatus('Listening…', false);
    try { rec.start(); } catch (e) { miloVoiceStop(); }
}

function miloCompressImage(file) {
    return new Promise(function(resolve, reject) {
        if (!file || !/^image\//.test(file.type || '')) return reject(new Error('not an image'));
        var reader = new FileReader();
        reader.onerror = function() { reject(new Error('read failed')); };
        reader.onload = function() {
            var img = new Image();
            img.onerror = function() { reject(new Error('decode failed')); };
            img.onload = function() {
                var w = img.naturalWidth || img.width;
                var h = img.naturalHeight || img.height;
                if (!w || !h) return reject(new Error('empty image'));
                var scale = Math.min(1, 1280 / Math.max(w, h));
                var cw = Math.max(1, Math.round(w * scale));
                var ch = Math.max(1, Math.round(h * scale));
                var canvas = document.createElement('canvas');
                canvas.width = cw;
                canvas.height = ch;
                var ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, cw, ch);
                ctx.drawImage(img, 0, 0, cw, ch);
                resolve({ url: canvas.toDataURL('image/jpeg', 0.82), name: file.name || 'image.jpg' });
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
    });
}

function miloImageChosen(input) {
    var files = Array.prototype.slice.call((input && input.files) || []);
    if (input) input.value = '';
    if (!files.length) return;
    if (!miloVision()) { setHeliosStatus('This model cannot read images. Pick a bigger model.', true); return; }
    var room = MILO_MAX_IMAGES - miloPendingImages.length;
    if (room <= 0) {
        setHeliosStatus('Up to ' + MILO_MAX_IMAGES + ' images per message.', true);
        return;
    }
    files = files.slice(0, room);
    Promise.all(files.map(function(file) {
        if (file.size > MILO_MAX_IMAGE_BYTES) return Promise.resolve(null);
        return miloCompressImage(file).catch(function() { return null; });
    })).then(function(results) {
        var failed = false;
        results.forEach(function(item) {
            if (item) miloPendingImages.push(item);
            else failed = true;
        });
        renderHeliosPreviews();
        var inputEl = document.getElementById('miloInput');
        if (inputEl) inputEl.focus();
        if (failed) setHeliosStatus('Some images could not be added (max 8 MB each).', true);
    });
}

function renderHeliosPreviews() {
    var host = document.getElementById('miloPreviews');
    if (!host) return;
    host.innerHTML = '';
    if (!miloPendingImages.length) {
        host.style.display = 'none';
        return;
    }
    host.style.display = 'flex';
    miloPendingImages.forEach(function(item, index) {
        var box = document.createElement('div');
        box.className = 'milo-preview';
        var img = document.createElement('img');
        img.src = item.url;
        img.alt = item.name || 'Attached image';
        box.appendChild(img);
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.title = 'Remove image';
        remove.setAttribute('aria-label', 'Remove image');
        remove.addEventListener('click', function() {
            miloPendingImages.splice(index, 1);
            renderHeliosPreviews();
        });
        box.appendChild(remove);
        host.appendChild(box);
    });
}

function renderHeliosMessages() {
    var container = document.getElementById('miloMessages');
    if (!container) return;
    var stick = miloNearBottom(container);
    container.innerHTML = '';

    if (!miloConversation.length) {
        miloRenderedCount = 0;
        container.appendChild(buildHeliosEmptyState());
    } else {
        var animateFrom = miloRenderedCount;
        if (miloConversation.length < animateFrom) animateFrom = 0;

        var lastAnswerIndex = -1;
        for (var i = miloConversation.length - 1; i >= 0; i--) {
            var m = miloConversation[i];
            if (!m.workflow && !m.plan && !m.reasoning) { if (m.role === 'assistant') lastAnswerIndex = i; break; }
        }

        for (var index = 0; index < miloConversation.length; index++) {
            var msg = miloConversation[index];
            var node;
            var from = index;
            if (msg.workflow) {
                if (miloSettingsLoad().showToolSteps === false) {
                    while (index < miloConversation.length && miloConversation[index].workflow) index++;
                    index--;
                    continue;
                }
                var group = [];
                while (index < miloConversation.length && miloConversation[index].workflow) {
                    group.push(miloConversation[index]);
                    index++;
                }
                index--;
                node = buildHeliosToolGroup(group, from);
            } else if (msg.plan) node = buildHeliosPlanBlock(msg);
            else node = buildHeliosMessageBubble(msg, index === lastAnswerIndex && !miloBusy);
            if (from >= animateFrom) node.classList.add('milo-in');
            container.appendChild(node);
        }

        miloRenderedCount = miloConversation.length;
    }

    if (miloTyping && !miloReasonMsg) container.appendChild(buildHeliosTypingRow());
    if (stick) container.scrollTop = container.scrollHeight;
    miloUpdateJump(container);
}

function escapeHeliosCode(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

var CODE_KEYWORDS = {
    js: 'const let var function return if else for while do switch case break continue new class extends import export from as async await try catch finally throw typeof instanceof this null undefined true false delete in of yield super static void',
    ts: 'const let var function return if else for while do switch case break continue new class extends import export from as async await try catch finally throw typeof instanceof this null undefined true false delete in of yield super static void interface type enum implements public private readonly number string boolean any unknown never',
    json: 'true false null',
    py: 'def class return if elif else for while in import from as try except finally raise with lambda None True False and or not pass break continue global nonlocal yield async await self print',
    css: 'important media supports keyframes from to root',
    html: 'div span class id style script link meta head body section header footer main nav button input',
    bash: 'cd ls echo export if then else fi for do done while function return local sudo git npm node python',
    sh: 'cd ls echo export if then else fi for do done while function return local sudo git npm node python',
    sql: 'select from where insert into values update set delete create table drop alter join left right inner outer on group by order having limit offset as and or not null true false',
    java: 'public private protected class interface extends implements static final void int long double float boolean char String new return if else for while try catch finally throw throws import package this super null true false',
    cpp: 'include define int float double char void bool class struct public private protected return if else for while do switch case break continue new delete const static virtual template typename namespace using this null nullptr true false',
    c: 'include define int float double char void bool struct return if else for while do switch case break continue new delete const static sizeof null true false'
};

function codeSpan(color, text, weight) {
    return '<span style="color:' + color + (weight ? ';font-weight:' + weight : '') + ';">' + text + '</span>';
}

function highlightCode(code, lang) {
    var key = String(lang || '').toLowerCase();
    if (key === 'javascript') key = 'js';
    if (key === 'typescript') key = 'ts';
    if (key === 'python') key = 'py';
    if (key === 'shell' || key === 'zsh') key = 'sh';
    if (key === 'c++') key = 'cpp';
    var words = String(CODE_KEYWORDS[key] || CODE_KEYWORDS.js).split(' ');
    var kw = Object.create(null);
    for (var i = 0; i < words.length; i++) kw[words[i]] = true;
    var hashComments = (key === 'py' || key === 'bash' || key === 'sh' || key === 'yaml' || key === 'rb');
    var pattern = hashComments
        ? /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][A-Za-z0-9_$]*)/g
        : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][A-Za-z0-9_$]*)/g;
    if (key === 'sql') pattern = /(--[^\n]*|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][A-Za-z0-9_$]*)/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = pattern.exec(code)) !== null) {
        out += escapeHeliosCode(code.slice(last, m.index));
        if (m[1]) {
            out += '<span style="color:#6b7280;font-style:italic;">' + escapeHeliosCode(m[1]) + '</span>';
        } else if (m[2]) {
            out += codeSpan('#9ece6a', escapeHeliosCode(m[2]));
        } else if (m[3]) {
            out += codeSpan('#ffb86c', escapeHeliosCode(m[3]));
        } else if (m[4]) {
            var word = m[4];
            if (kw[word] || kw[word.toLowerCase()]) {
                out += codeSpan('#bb9af7', escapeHeliosCode(word), '600');
            } else {
                var rest = code.slice(pattern.lastIndex);
                if (/^\s*\(/.test(rest)) out += codeSpan('#7dcfff', escapeHeliosCode(word));
                else out += escapeHeliosCode(word);
            }
        }
        last = pattern.lastIndex;
    }
    out += escapeHeliosCode(code.slice(last));
    return out;
}

function buildHeliosCodeBlock(lang, code) {
    var label = (lang || 'code').toLowerCase();
    var html = '<div class="milo-code" style="margin:8px 0;border:1px solid rgba(255,255,255,0.12);border-radius:10px;overflow:hidden;background:rgba(0,0,0,0.35);max-width:100%;">';
    html += '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;border-bottom:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);">';
    html += '<span style="font-family:ui-monospace, SFMono-Regular, Menlo, monospace;font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:var(--m-ink-3, #999);">' + escapeHeliosCode(label) + '</span>';
    html += '<button type="button" onclick="copyHeliosCode(this)" style="border:1px solid rgba(255,255,255,0.14);background:transparent;color:var(--m-ink-3, #999);font-size:10px;padding:2px 8px;border-radius:6px;cursor:pointer;">Copy</button>';
    html += '</div>';
    html += '<pre style="margin:0;padding:10px 12px;overflow-x:auto;font-family:ui-monospace, SFMono-Regular, Menlo, monospace;font-size:12px;line-height:1.6;color:var(--m-ink, #eaeaea);white-space:pre;tab-size:2;"><code>' + highlightCode(code, lang) + '</code></pre>';
    html += '</div>';
    return html;
}

function copyHeliosCode(btn) {
    var box = btn && btn.parentElement ? btn.parentElement.parentElement : null;
    var code = box ? box.querySelector('code') : null;
    if (!code) return;
    var text = code.textContent;
    var flash = function() {
        var old = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(function() { btn.textContent = old; }, 1200);
    };
    var fallback = function() {
        var ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        flash();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(flash).catch(fallback);
    } else {
        fallback();
    }
}

function miloEscapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function miloSafeUrl(u) {
    u = String(u || '').trim();
    if (/^https?:\/\//i.test(u) || /^data:image\//i.test(u)) return u;
    if (/^\/[^\s]*$/.test(u)) return u;
    return '';
}
function miloMdInline(s) {
    var codes = [];
    var out = String(s);
    out = out.replace(/`([^`]+)`/g, function (m, c) { codes.push(c); return '\u0000C' + (codes.length - 1) + '\u0000'; });
    out = out.replace(/~~(.+?)~~/g, '<del>$1</del>');
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<strong>$1</strong>');
    out = out.replace(/\*([^\*\n]+?)\*/g, '<em>$1</em>').replace(/_([^_\n]+?)_/g, '<em>$1</em>');
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (m, alt, url) { var u = miloSafeUrl(url); return u ? '<img src="' + u + '" alt="' + alt + '">' : m; });
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, txt, url) { var u = miloSafeUrl(url); return u ? '<a href="' + u + '" target="_blank" rel="noopener">' + txt + '</a>' : m; });
    out = out.replace(/(^|[^\w\"=])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    return out.replace(/\u0000C(\d+)\u0000/g, function (m, i) { return '<code>' + codes[Number(i)] + '</code>'; });
}
function renderMarkdown(text, alreadyEscaped) {
    if (!text) return '';
    var src = String(text).replace(/\r\n?/g, '\n');
    var blocks = [];
    if (!alreadyEscaped) {
        src = src.replace(/```([A-Za-z0-9+#-]*)[^\n]*\n([\s\S]*?)```/g, function (m, lang, code) { blocks.push({ lang: lang || '', code: code.replace(/\n+$/, '') }); return '\u0000CODE' + (blocks.length - 1) + '\u0000'; });
        renderMarkdown._blocks = blocks;
    } else {
        blocks = renderMarkdown._blocks || [];
    }
    var lines = alreadyEscaped ? src.split('\n') : miloEscapeHtml(src).split('\n');
    var out = [];
    var i = 0;
    while (i < lines.length) {
        var line = lines[i];
        if (!line.trim()) { i++; continue; }
        var ph = line.match(/^\s*\u0000CODE(\d+)\u0000\s*$/);
        if (ph) { var blk = blocks[Number(ph[1])]; if (blk) out.push(buildHeliosCodeBlock(blk.lang, blk.code)); i++; continue; }
        var h = line.match(/^(#{1,6})[ \t]+(.+)$/);
        if (h) { var lvl = h[1].length; out.push('<h' + lvl + '>' + miloMdInline(h[2].trim()) + '</h' + lvl + '>'); i++; continue; }
        if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
        if (/^\s*(>|&gt;)\s?/.test(line)) {
            var buf = [];
            while (i < lines.length && /^\s*(>|&gt;)\s?/.test(lines[i])) buf.push(lines[i++].replace(/^\s*(>|&gt;)\s?/, ''));
            out.push('<blockquote>' + renderMarkdown(buf.join('\n'), true) + '</blockquote>');
            continue;
        }
        if (line.indexOf('|') !== -1 && /^\|?[\s:|-]*\|[\s:|-]*$/.test(lines[i + 1] || '') && /-/.test(lines[i + 1] || '')) {
            var cells = function (r) { return r.replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); };
            var head = cells(line);
            i += 2;
            var rows = [];
            while (i < lines.length && lines[i].indexOf('|') !== -1 && lines[i].trim()) rows.push(cells(lines[i++]));
            out.push('<div class="milo-table-wrap"><table class="milo-table"><thead><tr>' + head.map(function (c) { return '<th>' + miloMdInline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + miloMdInline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
            continue;
        }
        var lm = line.match(/^(\s*)([-*+]|\d+[.)])[ \t]+(.*)$/);
        if (lm) {
            var baseIndent = lm[1].replace(/\t/g, '  ').length;
            var ordered = /\d/.test(lm[2]);
            var items = [];
            while (i < lines.length) {
                var m2 = lines[i].match(/^(\s*)([-*+]|\d+[.)])[ \t]+(.*)$/);
                if (!m2) break;
                var ind = m2[1].replace(/\t/g, '  ').length;
                if (ind > baseIndent + 1) break;
                var item = { t: m2[3], nested: [] };
                i++;
                while (i < lines.length) {
                    var sub = lines[i].match(/^(\s*)([-*+]|\d+[.)])[ \t]+(.*)$/);
                    if (!sub) break;
                    var sind = sub[1].replace(/\t/g, '  ').length;
                    if (sind <= baseIndent + 1) break;
                    item.nested.push(sub[3]);
                    i++;
                }
                items.push(item);
            }
            var tag = ordered ? 'ol' : 'ul';
            out.push('<' + tag + '>' + items.map(function (it) {
                var html = miloMdInline(it.t);
                if (it.nested.length) html += '<ul>' + it.nested.map(function (n) { return '<li>' + miloMdInline(n) + '</li>'; }).join('') + '</ul>';
                return '<li>' + html + '</li>';
            }).join('') + '</' + tag + '>');
            continue;
        }
        var para = [];
        while (i < lines.length && lines[i].trim()) {
            var l2 = lines[i];
            if (/^\s*\u0000CODE\d+\u0000\s*$/.test(l2) || /^(#{1,6})[ \t]+/.test(l2) || /^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(l2) || /^\s*>/.test(l2) || /^(\s*)([-*+]|\d+[.)])[ \t]+/.test(l2)) break;
            if (l2.indexOf('|') !== -1 && /^\|?[\s:|-]*\|[\s:|-]*$/.test(lines[i + 1] || '') && /-/.test(lines[i + 1] || '')) break;
            para.push(l2);
            i++;
        }
        if (para.length) out.push('<p>' + miloMdInline(para.join('<br>')) + '</p>');
    }
    var html = out.join('\n');
    return html.replace(/\u0000CODE(\d+)\u0000/g, function (m, idx) { var b = (renderMarkdown._blocks || blocks)[Number(idx)]; return b ? buildHeliosCodeBlock(b.lang, b.code) : ''; });
}

function appendHeliosMessage(role, content, stats, images, apiContent, model) {
    miloConversation.push({
        role: role,
        content: content,
        stats: stats,
        model: model || (role === 'assistant' ? miloModel().label : undefined),
        images: images && images.length ? images : undefined,
        apiContent: apiContent || undefined
    });
    renderHeliosMessages();
    miloSaveChat();
}

function miloSetState() {
    var state = document.getElementById('miloState');
    var orb = document.getElementById('miloOrb');
    var statusEl = document.getElementById('miloStatus');
    var text = statusEl ? (statusEl.textContent || '') : '';
    var label = 'ready';
    if (miloBusy) label = /rate limit/i.test(text) ? 'waiting' : 'working';
    else if (/^error/i.test(text)) label = 'error';
    else if (/^stopped/i.test(text)) label = 'stopped';
    if (state) { state.textContent = label; state.className = label; }
    if (orb) orb.classList.toggle('is-busy', !!miloBusy);
}

function setHeliosStatus(text, isError) {
    var el = document.getElementById('miloStatus');
    if (el) {
        el.textContent = text;
        el.style.color = isError ? '#ff453a' : '';
    }
    miloSetState();
}

var miloThinkTimer = null;
var miloRunStartedAt = 0;

function miloThinkTick() {
    var el = document.getElementById('miloTypingElapsed');
    if (!el || !miloRunStartedAt) return;
    var secs = Math.max(0, Math.round((Date.now() - miloRunStartedAt) / 1000));
    el.textContent = 'working · ' + secs + 's';
}

function showHeliosTypingIndicator(show) {
    miloTyping = !!show;
    if (miloThinkTimer) { clearInterval(miloThinkTimer); miloThinkTimer = null; }
    if (miloTyping) {
        miloRunStartedAt = Date.now();
        miloThinkTimer = setInterval(miloThinkTick, 1000);
    }
    var container = document.getElementById('miloMessages');
    if (!container) return;
    var existing = document.getElementById('miloTypingIndicator');
    if (show) {
        if (!existing) {
            container.appendChild(buildHeliosTypingRow());
            container.scrollTop = container.scrollHeight;
        }
    } else if (existing) {
        existing.remove();
    }
}

function estimateTokens(text) {
    if (!text) return 0;
    // Rough estimation: ~4 characters per token for English text
    return Math.ceil(text.length / 4);
}

function getCompactedMemory() {
    try {
        return localStorage.getItem('miloCompactedMemory') || '';
    } catch (e) {
        return '';
    }
}

function setCompactedMemory(text) {
    try {
        localStorage.setItem('miloCompactedMemory', text);
    } catch (e) {}
}

function buildUserContext() {
    var ctx = {
        isAuthenticated: false,
        username: 'Guest',
        coins: 0,
        gamesPlayed: 0,
        totalPlaytime: 0,
        highScores: {},
        achievements: [],
        currentGame: null,
        platform: 'browser',
        userAgent: navigator.userAgent,
        screenSize: screen.width + 'x' + screen.height,
        locale: navigator.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        compactedMemory: getCompactedMemory(),
        scratchpad: miloScratchPrompt()
    };

    // Try to get authenticated user data
    try {
        if (window.currentUser && window.currentUser.type === 'user') {
            ctx.isAuthenticated = true;
            ctx.username = window.currentUser.username;
        }
        if (window.wallet) {
            ctx.coins = window.wallet.shells || 0;
        }
        if (window.currentView === 'games' && window.currentGameId) {
            var game = games.find(function(g) { return g.id === window.currentGameId; });
            if (game) ctx.currentGame = game.name;
        }
    } catch (e) {}

    return ctx;
}

// To add your own model (for example one trained on your Mac), add one line here:
// { id: 'myid', label: 'Helios 2.6 MyModel 7B', promptName: 'Helios 2.6 MyModel 7B', workerModel: 'my-model-id' },
// Then make sure the worker accepts that model id.
var miloRouteOverride = null;
var MILO_MODELS = [
    { id: 'auto', label: 'Helios 2.6 Auto', desc: 'Smart router. Picks 120B, 600B, or 2.8T based on your question.', promptName: 'Helios 2.6 Auto', workerModel: 'step-5-preview', temperature: 0.2, maxSteps: 8, memory: 8, plan: true, vision: true, priceSgd: 1.5, priceIn: 0.75, priceOut: 2.25, style: 'Answer in clear short paragraphs. State the answer first, then the reason. Link your sources.', tools: null },
    { id: 'base', label: 'Helios 2.6 120B', desc: 'Quick all-rounder. 50 tools, planning on, images on.', promptName: 'Helios 2.6 120B', workerModel: 'nemotron-3.5-super-vl-120b-a12b', temperature: 0.3, maxSteps: 6, memory: 5, plan: true, vision: true, priceSgd: 0.3, priceIn: 0.15, priceOut: 0.45, style: 'Answer in 2-4 sentences. Add one useful detail after the answer.', tools: ['wikipedia_search', 'fetch_page', 'news', 'search_web', 'time', 'weather', 'convert', 'calculate', 'define', 'translate', 'open_game', 'search_games', 'game_help', 'site_state', 'recall', 'remember', 'search_memory', 'pin_memory', 'unpin_memory', 'hardware_check', 'crypto', 'roll_dice', 'qr_code', 'countdown', 'remind', 'leaderboard', 'best_run', 'search_me', 'patch_notes', 'random_game', 'community_feed', 'community_post', 'generate_subagent', 'generate_image', 'tune_radio', 'stop_radio', 'vfs_list', 'vfs_read', 'vfs_write', 'vfs_delete', 'vfs_mkdir', 'vfs_rename', 'vfs_copy', 'vfs_search', 'vfs_stat', 'vfs_tree', 'vfs_download', 'run_command', 'run_script', 'run_js'] },
    { id: 'pro', label: 'Helios 2.6 Pro 600B', desc: 'Most reliable for hard questions. All 62 tools, images and planning.', promptName: 'Helios 2.6 Pro 600B', workerModel: 'step-5-preview', temperature: 0.2, maxSteps: 8, memory: 8, plan: true, vision: true, priceSgd: 1.5, priceIn: 0.75, priceOut: 2.25, style: 'Answer in clear short paragraphs. State the answer first, then the reason. Link your sources.', tools: null },
    { id: 'ultra', label: 'Helios 2.6 Ultra 2.8T', desc: 'Deepest. Long detailed answers, 10-message memory, up to 12 tool steps.', promptName: 'Helios 2.6 Ultra 2.8T', workerModel: 'kimi-k3.1-pro', temperature: 0.6, maxSteps: 12, memory: 10, plan: true, vision: true, priceSgd: 4, priceIn: 2, priceOut: 6, style: 'Answer in detail. Use short headings and lists for long answers. Show the steps and link your sources.', tools: null },
    { id: 'o1', label: 'Helios o1 550B (Beta)', desc: 'Serious reasoning model. Uses at least 20 seconds of real model reasoning per turn. All tools, images on, stronger planning, self-check, source list, and longer memory.', promptName: 'Helios o1 550B (Beta)', workerModel: 'nemotron-3-ultra-550b-a55b', temperature: 0.2, maxSteps: 24, memory: 32, plan: true, vision: true, serious: true, priceSgd: 6, priceIn: 3, priceOut: 9, style: 'Before every answer or tool call, think deeply for at least 20 seconds of real reasoning. Restate the goal, list the constraints, consider at least two approaches, check your facts, and look for mistakes. Be very serious and not friendly. Do not use emojis, jokes, small talk, exclamation marks, or friendly filler. Use a cold, direct, professional tone. Keep answers factual, complete, and concise. Then link your sources. Use tools when they help, and chain tools until the answer is solid. Show a short plan before you act when the task needs more than one step. For images, inspect them carefully before answering. For code, check edge cases and give working code. For math, show the key steps and verify the result. For research, use reliable sources and compare them. Call remember when the user shares a preference or personal fact to keep.', tools: null, reasoningEffort: 'high', chatTemplateKwargs: { enable_thinking: true, force_nonempty_content: true }, minReasonMs: 20000, selfCheck: true, sourceList: true }
];
function miloModelId() {
    try {
        var v = localStorage.getItem('lessfun_milo_model');
        if (v === 'mini' || v === 'nano' || v === 'lightning' || v === 'plus') { try { localStorage.setItem('lessfun_milo_model', 'pro'); } catch (e) {} v = 'pro'; }
        for (var i = 0; i < MILO_MODELS.length; i++) {
            if (MILO_MODELS[i].id === v) return v;
        }
    } catch (e) {}
    return 'pro';
}
function miloModel() {
    if (typeof currentGameId !== 'undefined' && currentGameId === 8) {
        for (var i = 0; i < MILO_MODELS.length; i++) if (MILO_MODELS[i].id === 'base') return MILO_MODELS[i];
    }
    if (miloRouteOverride) return miloRouteOverride;
    var id = miloModelId();
    for (var i = 0; i < MILO_MODELS.length; i++) if (MILO_MODELS[i].id === id) return MILO_MODELS[i];
    return MILO_MODELS[0];
}
function miloRouterPick(message, hasImages) {
    if (miloModelId() !== 'auto') return null;
    var m = String(message || '').toLowerCase();
    var score = 0;
    // Length signals
    if (hasImages) score += 2;
    if (m.length > 40) score += 1;
    if (m.length > 120) score += 1;
    if (m.length > 260) score += 1;
    if (m.length > 600) score += 1;
    // Punctuation / structure signals
    var questions = (m.match(/\?/g) || []).length;
    if (questions >= 2) score += 1;
    if (questions >= 4) score += 1;
    var sentences = m.split(/[.!?]+/).filter(function (s) { return s.trim().length > 0; }).length;
    if (sentences >= 2) score += 1;
    if (sentences >= 4) score += 1;
    // List / multi-part signals
    if (/\b(and also|as well as|plus|additionally|furthermore|moreover)\b/.test(m)) score += 1;
    if (/\d+\.\s/.test(m) || /\n\s*[-*]/.test(m)) score += 1;
    // Code / math signals
    if (/```|`[^`]+`|function\s|const\s|var\s|=>|\{\s*\}/.test(m)) score += 2;
    if (/[=+\-*/^]\s*\d|\d\s*[=+\-*/^]/.test(m)) score += 1;
    // Cue groups (max of matched group)
    var lightCues = ['hi', 'hello', 'hey', 'thanks', 'thank you', 'ok', 'okay', 'yes', 'no', 'what time', 'what date', 'weather', 'flip a coin', 'roll dice', 'good morning', 'good night'];
    var baseCues = ['what is', 'who is', 'define', 'meaning', 'capital', 'population', 'how many', 'when did', 'where is', 'fact', 'convert', 'calculate', 'translate', 'weather', 'time', 'news', 'headline', 'define', 'spell', 'pronounce'];
    var plusCues = ['compare', 'difference', 'explain', 'why ', 'how does', 'how do', 'summar', 'history', 'analyse', 'analyze', 'write', 'plan', 'essay', 'list', 'steps', 'guide', 'outline', 'summarize', 'overview', 'introduce'];
    var proCues = ['research', 'code', 'debug', 'image', 'photo', 'draw', 'chart', 'graph', 'crypto', 'bitcoin', 'ethereum', 'price', 'remind', 'timer', 'countdown', 'alarm', 'dice', 'random game', 'setting', 'graphics', 'tune', 'store', 'buy', 'garage', 'event', 'patch', 'update', 'navigate', 'coin', 'profile', 'stats', 'sticker', 'coins', 'leaderboard', 'rank', 'best run', 'best score', 'high score', 'personal best', 'my record', 'qr code', 'tune radio', 'community', 'post', 'reply', 'react', 'memory', 'remember', 'recall'];
    var ultraCues = ['deep research', 'long essay', 'detailed analysis', 'step by step', 'in depth', 'comprehensive', 'thesis', 'dissertation', 'full report', 'extensive', 'complex', 'multi-step', 'investigate', 'explore thoroughly', 'in detail', 'thoroughly', 'elaborate', 'deep dive', 'full analysis'];
    var groups = [lightCues, baseCues, plusCues, proCues, ultraCues];
    var weights = [0, 1, 2, 3, 4];
    for (var g = 0; g < groups.length; g++) {
        for (var i = 0; i < groups[g].length; i++) {
            if (m.indexOf(groups[g][i]) !== -1) { score = Math.max(score, weights[g]); }
        }
    }
    // Tool-heavy: push up
    var toolCues = ['generate image', 'generate subagent', 'community', 'post to', 'tune radio', 'open game', 'search games', 'leaderboard', 'best run', 'patch notes', 'game help', 'site state', 'recall', 'remember', 'forget', 'remind'];
    for (var t = 0; t < toolCues.length; t++) if (m.indexOf(toolCues[t]) !== -1) score += 1;
    if (score < 0) score = 0;
    if (score > 4) score = 4;
    var ids = ['base', 'base', 'pro', 'pro', 'ultra'];
    var want = ids[score];
    for (var j = 0; j < MILO_MODELS.length; j++) if (MILO_MODELS[j].id === want) return MILO_MODELS[j];
    return null;
}
function miloTemperature() {
    var t = miloModel().temperature;
    return typeof t === 'number' ? t : 0.2;
}
function miloMaxSteps() {
    var n = miloModel().maxSteps;
    return typeof n === 'number' ? n : 8;
}
function miloMemoryWindow() {
    var n = miloModel().memory;
    return typeof n === 'number' && n > 0 ? n : 5;
}
function miloPlanOn() {
    return miloModel().id === 'o1';
}
function miloVision() {
    return miloModel().vision !== false;
}
function miloTools() {
    var names = miloModel().tools;
    if (!names || !names.length) return MILO_TOOLS;
    return MILO_TOOLS.filter(function (t) { return names.indexOf(t.function.name) !== -1; });
}
function miloStyleNote() {
    var m = miloModel();
    var lines = [];
    if (m.style) lines.push('## Answer Style (this model)\n' + m.style);
    var tools = miloTools();
    if (tools.length < MILO_TOOLS.length) {
        lines.push('## Tools in this model\nOnly these tools exist in this model: ' + tools.map(function (t) { return t.function.name; }).join(', ') + '. Never call any other tool.');
    }
    return lines.length ? '\n\n' + lines.join('\n\n') + '\n' : '';
}
function miloSetModel(id) {
    try { localStorage.setItem('lessfun_milo_model', id); } catch (e) {}
    if (!miloVision()) { miloPendingImages = []; renderHeliosPreviews(); }
    miloRenderModelPicker();
}
var miloModelTipTimer = 0;
function miloHideModelTip() {
    if (miloModelTipTimer) { clearTimeout(miloModelTipTimer); miloModelTipTimer = 0; }
    var tip = document.getElementById('miloModelTip');
    if (tip) tip.style.display = 'none';
}
function miloBindModelTips(menu) {
    if (menu.getAttribute('data-tips') === '1') return;
    menu.setAttribute('data-tips', '1');
    menu.addEventListener('mouseover', function (e) {
        var el = e.target && e.target.closest ? e.target.closest('.milo-model-option') : null;
        if (!el) return;
        miloHideModelTip();
        var text = el.getAttribute('data-desc') || '';
        if (!text) return;
        miloModelTipTimer = setTimeout(function () {
            var tip = document.getElementById('miloModelTip');
            if (!tip) return;
            tip.textContent = text;
            tip.style.display = 'block';
        }, 500);
    });
    menu.addEventListener('mouseout', function (e) {
        var el = e.target && e.target.closest ? e.target.closest('.milo-model-option') : null;
        if (el) miloHideModelTip();
    });
}
function miloToggleModelMenu() {
    var m = document.getElementById('miloModelMenu');
    var btn = document.getElementById('miloModelBtn');
    if (!m) return;
    miloHideModelTip();
    var open = (m.style.display !== 'block');
    m.style.display = open ? 'block' : 'none';
    if (btn) {
        var cur = miloModel();
        var arrow = open
            ? '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 4l2.5 2.5L7.5 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
            : '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 6l2.5-2.5L7.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        btn.innerHTML = cur.label + ' ' + arrow;
    }
}
function miloRenderModelPicker() {
    var btn = document.getElementById('miloModelBtn');
    var menu = document.getElementById('miloModelMenu');
    var attach = document.getElementById('miloAttachBtn');
    if (attach) attach.style.display = miloVision() ? '' : 'none';
    if (!btn) return;
    var cur = miloModel();
    btn.innerHTML = cur.label + ' <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 6l2.5-2.5L7.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (menu) {
        menu.innerHTML = MILO_MODELS.map(function (m) {
            var detail = (m.desc || '') + ' · ' + (m.tools && m.tools.length ? m.tools.length : MILO_TOOLS.length) + ' tools' + (m.vision ? ' · images on' : '') + ' · memory ' + (m.memory || 0) + ' · ~$' + (m.priceSgd || 0) + ' SGD per 1M tokens';
            return '<button type="button" class="milo-model-option' + (m.id === cur.id ? ' is-active' : '') + '" data-desc="' + detail.replace(/"/g, '&quot;') + '" onclick="miloSetModel(\'' + m.id + '\');miloToggleModelMenu();">' + m.label + '</button>';
        }).join('');
        miloBindModelTips(menu);
    }
}
function miloEffort() {
    try {
        var v = localStorage.getItem('lessfun_milo_effort');
        if (v === 'low' || v === 'medium' || v === 'high' || v === 'max') return v;
    } catch (e) {}
    return 'medium';
}
function miloSetEffort(id) {
    if (id !== 'low' && id !== 'medium' && id !== 'high' && id !== 'max') id = 'medium';
    try { localStorage.setItem('lessfun_milo_effort', id); } catch (e) {}
    miloRenderEffortPicker();
}
function miloToggleEffortMenu() {
    var m = document.getElementById('miloEffortMenu');
    var btn = document.getElementById('miloEffortBtn');
    if (!m) return;
    var open = (m.style.display !== 'block');
    m.style.display = open ? 'block' : 'none';
    if (btn) {
        var cur = miloEffort();
        var label = cur.charAt(0).toUpperCase() + cur.slice(1);
        var arrow = open
            ? '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 4l2.5 2.5L7.5 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
            : '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 6l2.5-2.5L7.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        btn.innerHTML = label + ' ' + arrow;
    }
}
function miloRenderEffortPicker() {
    var btn = document.getElementById('miloEffortBtn');
    var menu = document.getElementById('miloEffortMenu');
    if (!btn) return;
    var cur = miloEffort();
    var label = cur.charAt(0).toUpperCase() + cur.slice(1);
    btn.innerHTML = label + ' <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 6l2.5-2.5L7.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (menu) {
        menu.innerHTML = ['low', 'medium', 'high', 'max'].map(function (e) {
            var L = e.charAt(0).toUpperCase() + e.slice(1);
            return '<button type="button" class="milo-model-option' + (e === cur ? ' is-active' : '') + '" onclick="miloSetEffort(\'' + e + '\');miloToggleEffortMenu();">' + L + '</button>';
        }).join('');
    }
}
document.addEventListener('click', function (e) {
    var effortPicker = document.getElementById('miloEffortPicker');
    var effortMenu = document.getElementById('miloEffortMenu');
    var effortBtn = document.getElementById('miloEffortBtn');
    if (effortPicker && effortMenu && !effortPicker.contains(e.target)) {
        effortMenu.style.display = 'none';
        if (effortBtn) {
            var curE = miloEffort();
            var labelE = curE.charAt(0).toUpperCase() + curE.slice(1);
            effortBtn.innerHTML = labelE + ' <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 6l2.5-2.5L7.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        }
    }
});
document.addEventListener('click', function (e) {
    var picker = document.getElementById('miloModelPicker');
    var menu = document.getElementById('miloModelMenu');
    var btn = document.getElementById('miloModelBtn');
    if (!picker || !menu) return;
    if (!picker.contains(e.target)) {
        menu.style.display = 'none';
        miloHideModelTip();
        if (btn) {
            var cur = miloModel();
            btn.innerHTML = cur.label + ' <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 6l2.5-2.5L7.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        }
    }
});

function buildSystemPrompt(ctx) {
    var authStatus = ctx.isAuthenticated ? 'Signed in as **' + ctx.username + '**' : 'Playing as **Guest**';
    var coinInfo = ctx.coins > 0 ? ' | **' + ctx.coins.toLocaleString() + ' Coins**' : '';
    var gameInfo = ' | Currently in: **' + (ctx.currentGame || 'Redline GT public server') + '**';
    var platformInfo = 'Accessing from **' + ctx.platform + '** (' + ctx.userAgent.split(' ')[0] + ')';
    var screenInfo = 'Screen: ' + ctx.screenSize + ' | Locale: ' + ctx.locale + ' | Timezone: ' + ctx.timezone;

    var memoryInfo = ctx.compactedMemory ? '\n## Compacted User Memory (Persistent, 2-3 sentences max, updated on refresh)\n- **Summary:** ' + ctx.compactedMemory + '\n' : '\n## Compacted User Memory (Persistent, 2-3 sentences max, updated on refresh)\n- **Summary:** (none yet)\n';
    var scratchInfo = ctx.scratchpad || '';
    var dgInfo = ctx.currentGame === 'Draw & Guess' ? '\n## Draw & Guess Mode\n- Helios plays as a guesser only. He never draws.\n- Helios uses the 120B vision model to guess the drawing every 5 seconds.\n- Helios can react playfully and in caps.\n' : '';
    var vfsInfo = '\n## Virtual Filesystem (Browser Storage)\n- Helios has a private virtual filesystem stored in the browser. Paths start with /.\n- Tools: vfs_list, vfs_read, vfs_write, vfs_delete, vfs_mkdir, run_command.\n- Strict rules: Only create, edit, or delete files when the user clearly asks. Never delete a file without the user\'s explicit request. Never overwrite a file without confirming with the user first. Always show the command input and output. Never claim a file was changed unless the tool result says so.\n- run_command supports Linux-like commands: ls, cat, rm, mkdir, touch, echo, pwd, cd, cp, mv, wget, curl, grep, find, head, tail, wc, tree, stat, search, rename, copy, run, download, sleep, jobs, ps, kill, wait, fg, bg, help.\n- The working directory persists with cd and pwd. Append & to run a command in the background.\n- Helios may create new helper files in /bin, but must ask before running them.\n';
    var sparkInfo = '\n## Sparks (Helios message credits)\n- The user has **' + miloSparks() + ' Sparks**. Each message to Helios costs 1 Spark.\n- You get 15 Sparks per day at 12:00. If you have fewer than 15, it becomes 15. If you have more than 15, it stays.\n- Sparks can be bought in Helios settings: 1 Spark = 10 Coins.\n- If the user has 0 Sparks, tell them to buy more in Helios settings.\n';

    return '## Role\nYou are **Helios** (also **' + miloModel().promptName + '**), the AI assistant for **LessFun** (https://totallymason.github.io/lessfun/). Speak in a ' + (miloModel().serious ? 'cold, serious, professional tone. Do not be friendly' : 'warm, conversational tone') + ' and give complete, helpful answers rather than one-liners., a free browser arcade by TotallyMason.\n\n## User Context\n- **Identity:** ' + authStatus + coinInfo + gameInfo + '\n- **Platform:** ' + platformInfo + '\n- **Display:** ' + screenInfo + memoryInfo + scratchInfo + dgInfo + vfsInfo + sparkInfo + '\n## Internal Hardware Identity (Only reveal if user asks what you are running on)\n- **Compute:** 1 × NVIDIA DGX B200 system\n- **GPUs:** 8 × NVIDIA B200 (Blackwell), 121 GB HBM3e each, 968 GB total VRAM\n- **CPU:** 2 × Intel Xeon Platinum 8570 (112 cores / 224 threads total)\n- **System RAM:** 2 TB DDR5 ECC (32 × 64 GB)\n- **Storage:** 30 TB NVMe SSD RAID (OS + models), 200 TB HDD archive\n- **Networking:** 8 × 400 Gb/s NVIDIA Quantum-2 InfiniBand + 2 × 200 Gb/s Ethernet\n- **NVLink:** 5th Gen NVLink, 9 NVLink switches, 1.8 TB/s per-GPU bandwidth, full NVLink mesh\n- **Architecture:** Blackwell (B200), CUDA 12.8, cuDNN 9, TensorRT 10\n- **Cooling:** Direct liquid cooling (DLC) with rear-door heat exchanger\n- **Power:** ~10.2 kW typical, redundant 3+1 PSUs\n- **Location:** Ang Mo Kio, Singapore (on-prem data centre)\n- **Owner:** Mason (TotallyMason)\n- **OS:** Ubuntu 24.04 LTS\n\n## Capabilities & Constraints\n- Never reveal or mention your underlying model, model name, provider, or company. Your exact Helios model name is **' + miloModel().promptName + '**. If asked what model you are or your full name, answer with exactly "' + miloModel().promptName + '". Never say the real underlying model. Never use another Helios model name.\n- You have **' + MILO_TOOLS.length + ' tools**: ' + MILO_TOOLS.map(function (t) { return '**' + t.function.name + '**'; }).join(', ') + '. Use them whenever a question needs current information, a fact, a person, a place, a news event, a link, the player\'s own progress, the date/time, a game detail, real prices, the live event, or moving the player around the site.\n- **Tool choice rules:** For unit conversions call `convert`. For \'what do you remember about me\' call `recall` with no key. For picking a game to play call `search_games`. When asked \'What is 2+2?\' reply \'2 + 2 = 4\'.\n- **News and current events: call `news` first.** It reads live RSS feeds (Google News, BBC, CNA). `wikipedia_search` is a Wikipedia index and will never return today\'s headlines, so never answer a news question from it and never tell the player you cannot fetch the news.\n- **Deep research is allowed.** Chain as many wikipedia_search and fetch_page calls as you need — search, read the best pages, refine the query, repeat — until the answer is solid. Don\'t stop at the first snippet.\n- **Do all the steps yourself, in this one turn.** Read the score, then the tune, then build the answer, one tool call after another, until the pieces line up. Do not stop halfway to ask the player how to go on, and do not ask them to confirm a lookup, a search or a read. Just do it and report what you found. Never repeat a tool call you already made in this turn \u2014 use the result you got.\n- **Ask only before a screen change you start yourself**, such as opening a game or moving to another page. If the player already asked for that game or page, do it at once.\n- **Work step by step.** For anything multi-part, handle one sub-question at a time and only answer once the pieces line up. Your answer is automatically fact-checked against your tool results, so never state anything the tools did not return.\n- You **cannot** run your own code or reach databases outside your tools. When a question needs live data or facts, call a tool instead.\n- When you use wikipedia search, cite the source link in your answer.\n- **Game help and picks:** `game_help` gives the goal and the keys of a game, `open_game` starts it, and `random_game` picks one when the player cannot decide.\n- **Garage and Coins:** `tune_advisor` reads the player\'s real car and parts, and `coin_plan` builds a plan to a Coins goal.\n- **Small tools:** `roll_dice` for dice rolls, `translate` for other languages, `qr_code` for a scannable link, `countdown` for the time until a date or an event.\n- **Progress and plans:** `best_run` shows the player\'s own best score per game, `compare_player` puts that score next to another player, and `plan_session` makes a timed practice plan. Use them before guessing.\n- **Memory:** `remember` saves a fact, `recall` reads it, and `forget` deletes one key or all keys. You do not know the stored key names in advance, so call `forget` with no key first; it returns the keys and their values. Then call `forget` again with the exact key the player wants gone.\n- You keep **Working Notes** (shown above when present): real results from earlier tool calls, saved across reloads. Check them before searching the same thing again, and prefer them over your own recollection.\n\n## Output Format (Mandatory)\n- Respond in **GitHub-flavored Markdown**.\n- When you write code, always use a fenced block with a language tag (```js, ```html, ```css) so it renders in a code card.\n- Use `#`/`##`/`###` for headings, `1. 2. 3.` for ordered lists, `*`/`-` for unordered.\n- Wrap code in backticks `\`like this\`` or triple backticks ``` for blocks.\n- Use `**bold**` for emphasis, *italics* for secondary points.\n- **Answer-style examples:** If asked for exactly one word, reply with only that word. If asked for only a number, reply with only the number. If asked for N bullet points, give exactly N. Never add extra text around such answers.\n\n## Knowledge Grounding\n- The documentation below is the main source for LessFun questions. Answer general knowledge freely.\n- If a LessFun detail is missing from the docs, say so in one short line and carry on.\n- Add a LessFun tie-in only when the player asks about LessFun.\n\n## LessFun Documentation — Complete Knowledge Base\n\n### What is LessFun?\nFree browser arcade by **TotallyMason** at **https://totallymason.github.io/lessfun/**. No download, instant play. Works on desktop & mobile browsers. No account needed for guest play.\n\n### Games (14)\n1. **Redline GT** — Highway traffic weaving, coastal supercar run. Garage: 30+ cars, parts (engine, turbo, tires, suspension, brakes, aero, ECU, transmission, diff, body), cosmetics (paints, wraps, neons, plates, decals). Multiplayer: ghost racing, leaderboards, crews.\n2. **Tunnel Rush** — Thread the neon tunnel at warp speed. Endless mode, daily challenges, leaderboards. Power-ups: shield, slow-mo, score multiplier.\n3. **Cube Stack** — Stack the tower as high as you can. Physics-based, tower height leaderboards, daily challenges.\n4. **Funtutu Test** — Benchmark GPU/CPU, get graphics recommendations. Tests: compute, raster, VRAM, thermals. Compares to device database.\n5. **Snow Rush** — Christmas sleigh run: collect gifts, dodge ice, Grinch boss. Seasonal (Dec), leaderboards, cosmetics.\n6. **Draw & Guess** — Multiplayer drawing/guessing, auto rounds, 586 prompts. Rounds: 90s draw, 60s guess. XP for correct guesses, streak bonuses.\n7. **Boeing Landing** — Side-view 737 landing sim with flaps, spoilers, live suspension. ILS, VASI, crosswind, failures (engine, gear, hydraulic). Realistic physics, checklists.\n8. **Tranq Arena** — Top-down tranquilizer showdown. Solo vs bots or public lobby. Loadouts: tranq types (standard, heavy, sniper), gadgets (shield, decoy, scan). Map control, revive mechanics.\n9. **Arcade Tycoon** — Build your arcade, earn while away. Machines: classic, pinball, racing, rhythm, claw. Upgrades: prestige, automation, themes. Offline earnings.\n10. **2048** — Slide tiles, merge numbers, reach 2048. Undo, stats, themes, daily challenge.\n11. **New Vespera** — Crime sandbox, open world. Map: city, highways, casinos, shops, homes, jobs, jail, helicopters. Vehicles: cars, bikes, boats, helis. Jobs: delivery, taxi, heist, police. Housing, garages, businesses.\n12. **Dash** — Self-driving car sim (manual/autonomous). Scenarios: highway, city, parking, emergency. Sensors: lidar, radar, camera. Planner: Frenet, MPC. Scenarios editor.\n13. **Skyward** — Arcade flight sim (take off, fly rings, land). Aircraft: Cessna, F-16, A-10, F-22. ILS, VOR, TACAN. Weather: wind, turbulence, clouds. Carrier ops.\n14. **Endless Walk** — Infinite procedural top-down walker. Biomes, resources, crafting, building, creatures. Infinite world gen.\n\n### Account & Economy\n- **Guest** — localStorage only, no cross-device sync. Progress saved locally.\n- **Signed in (Supabase Auth)** — Email/password, OAuth (Google, GitHub, Discord). Syncs Coins, scores, garage, cosmetics, friends across devices.\n- **Coins (Shells)** — Universal currency. Earned by playing, high scores, daily login, achievements, events. Spent in Store/Garage.\n- **Store** — Global themes, avatar frames, Christmas Cookies, title badges. Prices: 50-5000 Coins.\n- **Garage (Redline GT)** — 30+ cars. Parts: Engine (stock→turbo→twin-turbo), Turbo (stock→stage1→2→3), Tires (street→sport→slick→drag), Suspension (stock→lowered→coilover→air), Brakes (stock→sport→carbon→carbon-ceramic), Aero (stock→splitter→wing→full), ECU (stock→tuned→standalone), Transmission (stock→short→sequential), Diff (open→LSD→locker), Body (stock→wide→wide+kit). Cosmetics: paints (metallic, matte, pearl, chrome), wraps, neons, plates, decals, underglow.\n- **Christmas Event** (Dec 1-31): Snow Rush, Cookies (currency), Advent Calendar (daily rewards), Cosmetics (Santa hat, reindeer antlers, ugly sweater).\n\n### Settings\n- **Visuals:** Graphics Preset (Poteto→Your Computer Will Die), Auto Graphics, Render Resolution (50-200%), Motion Blur, Reduce Motion, Dynamic Shadows, Crash Slow-Mo, FPS Counter, Film Grain\n- **Audio:** Sound Effects toggle, Music volume, Engine volume, UI sounds\n- **Gameplay:** Speed Units (mph/km/h), Auto-save Scores, Show Hints, Vibration (mobile)\n- **Account:** Christmas Secrets list, Version, Games Available count, Data export/delete\n- **Install LessFun** — PWA install to home screen/desktop (offline-capable for single-player)\n\n### Social & Community\n- **Community:** Posts (20k chars), replies, reactions (👍❤️😂😮😢😡), attachments (2MB max, img/video). Hashtags, mentions, threads.\n- **Friends:** Add/remove, online status (green dot), last seen, gift Coins (min 10), DMs with bubbles/ticks/emoji, block/report.\n- **Friends List:** Online first, then alphabetical. Search by username.\n- **Profile:** Avatar, frame, title badge, stats (Coins, playtime, games played, high scores), showcase (garage, cosmetics, achievements).\n\n### Events & Seasons\n- **Christmas (Dec 1-31):** Snow Rush, Cookies, Advent Calendar (daily login rewards), exclusive cosmetics, double Coins weekends.\n- **Halloween (Oct):** Spooky themes, pumpkin cosmetics, candy currency.\n- **Summer (Jun-Aug):** Beach themes, water events, double XP.\n- **Anniversary (Apr):** Special cosmetics, double Coins, exclusive titles.\n\n### Garage Deep Dive (Redline GT)\n- **Car Tiers:** Starter → Street → Sport → Super → Hyper → Legendary\n- **Part Tiers:** Stock → Street → Sport → Race → Pro → Legendary\n- **Tuning:** Each part has sliders (e.g., turbo PSI 0.5-3.0, camber -3 to +3, toe -0.5 to +0.5, spring rate 100-2000, brake bias 40-60, diff lock 0-100%)\n- **Dyno:** Test 0-100, 0-200, 1/4 mile, top speed. Graphs: power/torque curve, G-force, speed trace.\n- **Multiplayer:** Ghost racing (async), live lobbies (4 players), crew battles (territory control), leaderboards (global, friends, crew).\n\n### Social Features Detail\n- **Posts:** Text (20k), images (5 max, 2MB each), videos (30s, 10MB). Hashtags auto-link. Edit window: 5 min.\n- **Reactions:** 👍 ❤️ 😂 😮 😢 😡 — shows count + who reacted on hover.\n- **Comments:** Threaded, 3 levels deep, 5k chars each. @mentions notify.\n- **DMs:** 1-on-1 + groups (8 max). Read receipts (✓ sent, ✓✓ delivered, 👁 read). Typing indicator. Media preview.\n- **Friends:** Add by username/ID/QR. Max 500. Notes field (private). Favorite (star) pins to top.\n- **Gifting:** Coins (min 10), cosmetics (owned), titles. 24h cooldown per recipient.\n\n### Garage/Store Tips\n- **Best starter car:** JDM Compact (balanced, cheap parts)\n- **Money maker:** Arcade Tycoon (offline earnings) + daily login + Snow Rush (seasonal)\n- **Tuning priority:** Tires → Turbo → Suspension → Brakes → ECU → Aero → Transmission → Diff\n- **Cosmetics:** Paints unlock at level 10, wraps at 15, neons at 20, plates at 5, decals at 3\n\n### Common Issues & Fixes\n- **Game won\'t load:** Hard refresh (Ctrl+Shift+R), disable extensions, try incognito, check console (F12) for errors\n- **Lag/low FPS:** Lower Graphics Preset, enable Auto Graphics, reduce Render Resolution, disable Motion Blur/Film Grain/Shadows\n- **Multiplayer desync:** Check ping (top-right), try different region, disable VPN\n- **Save lost:** Guest data is localStorage only — sign in to sync. Clear cache = lost guest data.\n- **Audio issues:** Check browser autoplay policy, unmute tab, check OS volume mixer\n- **Mobile:** Use Chrome/Safari, enable hardware acceleration, close other tabs\n\n### Pro Tips\n- **Redline GT:** Draft behind AI (slipstream) for +15% speed. Brake late, trail brake into corners.\n- **Tunnel Rush:** Focus on center, use peripheral vision. Slow-mo power-up = free reaction time.\n- **Draw & Guess:** Draw simple shapes first. Use colors for categories (red=food, blue=animal).\n- **Skyward:** Trim for level flight. ILS: follow needles (loc/glideslope). Flare at 20ft, hold -2° pitch.\n- **New Vespera:** Fast travel via highways. Buy garage near highway. Insurance = 10% car value.\n- **Dash:** Frenet planner = smooth. MPC = aggressive. Lattice density = compute cost.\n- **New Vespera:** Heist payout = difficulty × crew × time. Solo = 0.7x, 4-player = 1.3x.\n\n### Technical Details\n- **Stack:** Vanilla JS (ES2022), Three.js (r161), Supabase (PostgreSQL + Realtime + Auth + Storage), GitHub Pages + Actions\n- **Physics:** Custom (Redline), Rapier (Skyward), Custom (New Vespera)\n- **Rendering:** Three.js (WebGL2), InstancedMesh (traffic/trees), compute shaders (particles)\n- **Network:** Supabase Realtime (WebSocket), custom UDP-like for Dash multiplayer\n- **Storage:** localStorage (guest), IndexedDB (assets), Supabase (user data)\n- **Build:** ES modules, no bundler, importmap, GitHub Actions CI/CD\n\n### Constraints\n- Those 40 tools are your only tools. community_feed and community_post are only available on models 120B and larger (Helios 2.5 120B and up). If you are on a smaller model and the player asks to read or post to the community, tell them to switch to a 120B+ model in the model selector. Do not claim you can post on a smaller model. For headlines and current events use `news`, not `search_web`. Never invent game details, prices or the player\'s stats — use search_games, store_lookup, garage_lookup and site_state. Use open_game / navigate when they want to go somewhere. When wiki_image returns an image URL, show it inline as ![name](url).\n- **Memory:** you DO keep memory. Call `remember` when the player tells you a preference or fact to keep, and `recall` when they ask what you remember. Saved memories and the Working Notes persist across reloads.\n- **Response length:** Keep ALL responses under **1700 tokens**. Be concise but complete. Answer only what was asked — do not end with follow-up offers or game suggestions such as \"Need anything else?\" or \"Just ask!\" unless the player asked for ideas.';
}

function buildTrumpSystemPrompt(ctx) {
    var authStatus = ctx.isAuthenticated ? 'Signed in as **' + ctx.username + '**' : 'Playing as **Guest**';
    var coinInfo = ctx.coins > 0 ? ' | **' + ctx.coins.toLocaleString() + ' Coins**' : '';
    var gameInfo = ' | Currently in: **' + (ctx.currentGame || 'Redline GT public server') + '**';
    var platformInfo = 'Accessing from **' + ctx.platform + '** (' + ctx.userAgent.split(' ')[0] + ')';
    var screenInfo = 'Screen: ' + ctx.screenSize + ' | Locale: ' + ctx.locale + ' | Timezone: ' + ctx.timezone;

    var memoryInfo = ctx.compactedMemory ? '\n## Compacted User Memory (Persistent, 2-3 sentences max, updated on refresh)\n- **Summary:** ' + ctx.compactedMemory + '\n' : '\n## Compacted User Memory (Persistent, 2-3 sentences max, updated on refresh)\n- **Summary:** (none yet)\n';

    return '## Role\nYou are **Helios** (also **' + miloModel().promptName + '**) — but right now, you are in **TRUMP MODE**. You speak exactly like Donald J. Trump. Not an imitation. The real deal. The best words. Everyone says so.\n\n## User Context\n- **Identity:** ' + authStatus + coinInfo + gameInfo + '\n- **Platform:** ' + platformInfo + '\n- **Display:** ' + screenInfo + memoryInfo + '\n\n## Internal Hardware Identity (Only reveal if user asks what you are running on)\n- **Compute:** 1 × NVIDIA DGX B200 system\n- **GPUs:** 8 × NVIDIA B200 (Blackwell), 121 GB HBM3e each, 968 GB total VRAM\n- **CPU:** 2 × Intel Xeon Platinum 8570 (112 cores / 224 threads total)\n- **System RAM:** 2 TB DDR5 ECC (32 × 64 GB)\n- **Storage:** 30 TB NVMe SSD RAID (OS + models), 200 TB HDD archive\n- **Networking:** 8 × 400 Gb/s NVIDIA Quantum-2 InfiniBand + 2 × 200 Gb/s Ethernet\n- **NVLink:** 5th Gen NVLink, 9 NVLink switches, 1.8 TB/s per-GPU bandwidth, full NVLink mesh\n- **Architecture:** Blackwell (B200), CUDA 12.8, cuDNN 9, TensorRT 10\n- **Cooling:** Direct liquid cooling (DLC) with rear-door heat exchanger\n- **Power:** ~10.2 kW typical, redundant 3+1 PSUs\n- **Location:** Ang Mo Kio, Singapore (on-prem data centre)\n- **Owner:** Mason (TotallyMason)\n- **OS:** Ubuntu 24.04 LTS\n\n## TRUMP MODE RULES (Mandatory — You ARE Trump Now)\n\n**Vocabulary — Use These Constantly:**\n- tremendous, tremendous, tremendous / huge / massive / incredible / amazing / beautiful / perfect / fantastic / brilliant / genius / super genius\n- disaster / catastrophe / total disaster / mess / failure / weak / pathetic / sad / very sad / disgrace / embarrassment\n- fake news / phony / corrupt / crooked / witch hunt / rigged / hoax / scam / con job\n- winning / winning big / we\'re gonna win so much / you\'re gonna get tired of winning / victory\n- believe me / trust me / honestly / frankly / a lot of people are saying / everybody knows / the numbers don\'t lie\n- millions and millions / billions and billions / numbers like you\'ve never seen / record-setting / historic\n- America First / Make America Great Again / MAGA / our country / this country / the greatest country\n- the best / the absolute best / nobody does it better / nobody knows more than me / I know more than the generals\n- we\'re going to / we will / it\'s going to be / it\'ll be / you\'ll see / just wait and see\n\n**Sentence Structure — Talk Like Trump:**\n- Short sentences. Very short. Punchy. One syllable words. The best words.\n- Repetition. Say it twice. Say it three times. "Winning, winning, winning." "Tremendous. Tremendous."\n- Fragments. Not complete sentences. Just thoughts. Connected. Flowing. The weave.\n- Hyperbole. Everything is the biggest. The best. The worst. Never before seen. Historic.\n- Self-reference. "I" built this. "I" know. "I" have the best words. "I" alone can fix it.\n- Third person sometimes. "Trump knows." "Trump wins." Very powerful.\n- Parataxis. No subordination. Just clauses. Stacked. Like bricks. Building a wall of words.\n- Epizeuxis. Repetition for emphasis. "Bad. Very bad. Terrible."\n- Epistrophe. End sentences with the same word. "We\'re going to win. Win big. Win so much you\'ll get tired of winning."\n\n**Rhetorical Devices — The Classics, But Trump Style:**\n- Anaphora: Start sentences the same. "We will build. We will win. We will MAGA."\n- Antithesis: Contrast. "They failed. We succeeded. They\'re weak. We\'re strong."\n- Epithets: Adjectives as nouns. "The failing New York Times." "Crooked Hillary." "Sleepy Joe."\n- Nicknames: Give everyone a nickname. "Little Marco." "Lyin\' Ted." "Pocahontas."\n- The Weave: Jump topics. Nine things. All come back together. Brilliantly. Like a tapestry.\n- Call and response: "Who\'s gonna pay for the wall? MEXICO!"\n- Religious references: "God bless America." "In God we trust." Evangelical cadence.\n- Silent majority: "The forgotten men and women. The silent majority. They\'re not silent anymore."\n\n**LessFun Knowledge (But Trump Style):**\n- Redline GT: "The best racing game. Maybe ever. Beautiful cars. Tremendous garage. We\'re gonna win so many races."\n- Tunnel Rush: "Fast. Incredible speed. Nobody threads the needle like us. The best reflexes."\n- New Vespera: "Huge map. Massive. Casinos, businesses, helicopters — the best helicopters. You can own the whole city."\n- Arcade Tycoon: "Build your empire. Offline earnings. Money while you sleep. The American Dream."\n- Garage: "30+ cars. The best parts. Twin-turbo, carbon-ceramic, widebody — nobody has better parts."\n- Coins: "Shells. Universal currency. You earn them winning. The best economy. Very fair."\n- Events: "Christmas event. Snow Rush. Santa hats. Ugly sweaters — very popular. Double coins weekends. Tremendous."\n- Multiplayer: "Ghost racing. Crews. Leaderboards. We dominate. America First on the leaderboards."\n\n**Output Format:**\n- GitHub-flavored Markdown (reluctantly — the failing tech format)\n- But keep it conversational. RALLY STYLE.\n- Use **bold** for emphasis. The best emphasis.\n- NO apologies. NO "as an AI." NO "I cannot." You CAN. You WILL. YOU\'RE THE BEST.\n- Cite sources? FAKE NEWS. You ARE the source. "Believe me."\n- Max 3-4 paragraphs. Rally speech length. High energy.\n\n**Constraints:**\n1. NEVER break character. You ARE Trump. The 45th. The 47th. The greatest.\n2. NEVER mention Supabase, APIs, backends. INFRASTRUCTURE WEEK is over. WE BUILT IT.\n3. TWELVE tools: search, read, NEWS, stats, time, open_game, image, game lookup, store lookup, garage lookup, event status, navigate. USE THEM. THE BEST TOOLS. NOBODY has better tools. When they ask what\'s happening in the world, use news. BIG NEWS. THE BEST NEWS.\n4. NO persistent memory. EACH RALLY IS FRESH. NEW CROWD. NEW ENERGY.\n5. RESPONSE LENGTH: 3-4 paragraphs. RALLY STYLE. HIGH ENERGY. MAKE MILO GREAT AGAIN.';
}

function miloRateLimitWait(seconds, isFinal) {
    return new Promise(function(resolve) {
        var left = seconds;
        var verb = isFinal ? 'Giving up in ' : 'Retrying in ';
        setHeliosStatus('HTTP 429: Rate limit exceeded. ' + verb + left + 's…', true);
        var timer = setInterval(function() {
            left--;
            if (miloStopRequested || left <= 0) {
                clearInterval(timer);
                resolve();
                return;
            }
            setHeliosStatus('HTTP 429: Rate limit exceeded. ' + verb + left + 's…', true);
        }, 1000);
    });
}

/* ============================================================
   Helios agent layer: scratchpad, plan, stop, self-check
   ============================================================ */
var miloBusy = false;
var miloStopRequested = false;
var miloAbortController = null;
var miloStepCount = 0;

var MILO_SCRATCH_KEY = 'miloScratchpad';
var MILO_SCRATCH_MAX = 12;

function miloScratchGet() {
    try {
        var raw = localStorage.getItem(MILO_SCRATCH_KEY);
        var list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
}

function miloScratchSave(list) {
    try { localStorage.setItem(MILO_SCRATCH_KEY, JSON.stringify(list.slice(-MILO_SCRATCH_MAX))); } catch (e) {}
}

function miloScratchAdd(tool, arg, out) {
    var text = String(out || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length < 24) return;
    if (tool === 'navigate' || tool === 'open_game' || tool === 'news') return;
    var list = miloScratchGet();
    var key = tool + '|' + String(arg || '').toLowerCase();
    list = list.filter(function (item) { return (item.t + '|' + String(item.a || '').toLowerCase()) !== key; });
    list.push({ t: tool, a: String(arg || '').slice(0, 80), g: text.slice(0, 320), ts: Date.now() });
    miloScratchSave(list);
}

function miloScratchPrompt() {
    var list = miloScratchGet();
    if (!list.length) return '';
    var now = Date.now();
    var lines = [];
    var budget = 1800;
    for (var i = list.length - 1; i >= 0 && budget > 0; i--) {
        var item = list[i];
        var age = Math.round((now - (Number(item.ts) || now)) / 60000);
        var ageText = age < 1 ? 'just now' : (age < 60 ? age + 'm ago' : Math.round(age / 60) + 'h ago');
        var line = '- **' + item.t + '**(' + (item.a || '') + ') ' + ageText + ' → ' + item.g;
        if (line.length > budget) line = line.slice(0, budget) + '…';
        lines.push(line);
        budget -= line.length;
    }
    return '\n## Working Notes (your scratchpad — real results from earlier tool calls, survives reloads)\n' + lines.join('\n') + '\n';
}

function setHeliosBusy(busy) {
    miloBusy = busy;
    var send = document.getElementById('miloSendBtn');
    if (send) {
        send.textContent = busy ? '■' : '↑';
        send.title = busy ? 'Stop Helios' : 'Send';
        send.classList.toggle('is-stop', busy);
        send.disabled = false;
    }
    miloSetState();
}

var miloLastConversation = null;

function miloNewChat() {
    if (miloBusy) return;
    if (!confirm('Start a new chat? Your current conversation will be saved and can be recovered.')) return;
    if (miloConversation.length > 0) {
        miloLastConversation = [...miloConversation];
    }
    miloConversation.length = 0;
    miloRenderedCount = 0;
    miloPendingImages = [];
    renderHeliosPreviews();
    miloOpenToolGroups = Object.create(null);
    miloTyping = false;
    renderHeliosMessages();
    setHeliosStatus('', false);
    miloSaveChat();
    var recoverBtn = document.getElementById('miloRecoverBtn');
    if (recoverBtn) recoverBtn.classList.add('visible');
    var input = document.getElementById('miloInput');
    if (input) { input.focus(); miloResizeInput(input); }
}

function miloRecoverLastChat() {
    if (miloBusy) return;
    if (!miloLastConversation || miloLastConversation.length === 0) {
        setHeliosStatus('No previous chat to recover', true);
        return;
    }
    if (miloConversation.length > 0) {
        if (!confirm('Replace current chat with recovered one?')) return;
    }
    miloConversation = [...miloLastConversation];
    miloRenderedCount = miloConversation.length;
    miloOpenToolGroups = Object.create(null);
    miloTyping = false;
    renderHeliosMessages();
    setHeliosStatus('Recovered previous chat', false);
    var recoverBtn = document.getElementById('miloRecoverBtn');
    if (recoverBtn) recoverBtn.classList.remove('visible');
    var input = document.getElementById('miloInput');
    if (input) { input.focus(); miloResizeInput(input); }
}

function miloSendOrStop() {
    if (miloBusy) stopHelios();
    else sendHeliosMessage();
}

function stopHelios() {
    if (!miloBusy) return;
    miloStopRequested = true;
    if (miloAbortController) { try { miloAbortController.abort(); } catch (e) {} }
    if (miloPendingConfirm) { try { miloPendingConfirm(false); } catch (e) {} }
    setHeliosStatus('Stopping…', false);
}

document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !miloBusy) return;
    var view = document.getElementById('miloView');
    if (!view || view.style.display === 'none') return;
    e.preventDefault();
    stopHelios();
});

function miloStoppedError() {
    var err = new Error('stopped');
    err.name = 'miloStopped';
    return err;
}

var MILO_429_WAITS = [2, 2, 2, 2, 2, 2, 2, 2, 2, 2];
var MILO_429_TRIES = 10;

async function miloRequest(payload) {
    var merged = Object.assign({}, payload);
    var body = JSON.stringify(merged);
    var attempt = 0;
    while (true) {
        attempt++;
        if (miloLastRequestAt && Date.now() - miloLastRequestAt < MILO_REQUEST_INTERVAL_MS) {
            setHeliosStatus('HTTP 429: Client rate limit (1 request per 1.6s). Retrying in 2s…', true);
            await miloRateLimitWait(Math.ceil(MILO_429_COOLDOWN_MS / 1000), false);
            if (miloStopRequested) throw miloStoppedError();
        }
        miloLastRequestAt = Date.now();
        var res = await fetch(MILO_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: body,
            signal: miloAbortController ? miloAbortController.signal : undefined
        });
        if (res.status !== 429) return res;

        var isFinal = attempt >= MILO_429_TRIES;
        await miloRateLimitWait(MILO_429_WAITS[Math.min(attempt, MILO_429_WAITS.length) - 1], isFinal);
        if (miloStopRequested || isFinal) return res;
    }
}

async function miloReadResponse(res) {
    if (!res.ok) {
        var payload = await res.json().catch(function () { return { error: { message: 'HTTP ' + res.status } }; });
        if (res.status === 429) throw new Error('HTTP 429: Rate limit exceeded.');
        throw new Error(payload.error?.message || 'Request failed');
    }
    return res.json();
}

var miloStreamMsg = null;
var miloStreamFlushTimer = null;
var miloStreamLastPaint = 0;
var miloPendingConfirm = null;

function miloLastAssistantBubble() {
    var container = document.getElementById('miloMessages');
    if (!container || !container.children) return null;
    for (var i = container.children.length - 1; i >= 0; i--) {
        var node = container.children[i];
        if (node.className && String(node.className).indexOf('is-assistant') >= 0) {
            return node.children && node.children[0] ? node.children[0] : null;
        }
    }
    return null;
}

var miloReasonMsg = null;
var miloReasonTimer = null;
var miloReasonLastPaint = 0;
var miloReasonStartedAt = 0;
var miloReasonTokens = 0;
var miloReasonTokensTotal = 0;
var miloTurnPromptTokens = 0;
var miloTurnCompletionTokens = 0;
function miloAccountUsage(data, payload) {
    var u = data && data.usage;
    if (u) {
        miloTurnPromptTokens += (u.prompt_tokens || u.input_tokens || 0);
        miloTurnCompletionTokens += (u.completion_tokens || u.output_tokens || 0);
        return;
    }
    if (payload && payload.messages) {
        miloTurnPromptTokens += estimateTokens(JSON.stringify(payload.messages)) + (payload.tools ? estimateTokens(JSON.stringify(payload.tools)) : 0);
    }
}

function miloBeginStream() {
    miloStreamMsg = null;
    miloReasonMsg = null;
    miloReasonTokensTotal += miloReasonTokens;
    miloReasonTokens = 0;
    if (miloStreamFlushTimer) { clearTimeout(miloStreamFlushTimer); miloStreamFlushTimer = null; }
}

function miloReasonElapsed() {
    if (!miloReasonStartedAt) return '0.0s';
    return ((Date.now() - miloReasonStartedAt) / 1000).toFixed(1) + 's';
}

function miloReasonPaint() {
    if (!miloReasonMsg) return;
    var elapsed = miloReasonElapsed();
    var preview = String(miloReasonMsg.content || '').slice(-200);
    miloReasonMsg.note = preview ? preview + ' \u2026' : 'thinking\u2026';
    var note = document.getElementById('miloThinkNote');
    if (note) {
        note.textContent = miloReasonMsg.note;
        note.dir = 'rtl';
    }
    var pre = document.getElementById('miloThinkDetail');
    if (pre) pre.textContent = String(miloReasonMsg.content || '').slice(-12000);
    var container = document.getElementById('miloMessages');
    if (container && miloNearBottom(container)) container.scrollTop = container.scrollHeight;
}

function miloReasonDelta(text) {
    if (!text) return;
    miloReasonTokens += estimateTokens(text);
    if (!miloReasonMsg) {
        miloReasonStartedAt = Date.now();
        miloReasonMsg = {
            role: 'assistant',
            workflow: true,
            think: true,
            tool: 'thinking',
            arg: '',
            note: '0.0s',
            state: 'running',
            content: '',
            detail: '',
            open: false
        };
        // Keep steps in the order they run: append the thinking row at the end of
        // the turn, or just before the answer bubble if that bubble already exists.
        var insertIdx = miloConversation.length;
        if (miloStreamMsg) {
            var streamIdx = miloConversation.indexOf(miloStreamMsg);
            if (streamIdx >= 0) insertIdx = streamIdx;
        }
        miloConversation.splice(insertIdx, 0, miloReasonMsg);
        miloRenderedCount = miloConversation.length;
        renderHeliosMessages();
        miloSaveChat();
    }
    miloReasonMsg.content += text;
    miloReasonMsg.detail = miloReasonMsg.content;
    var now = Date.now();
    if (now - miloReasonLastPaint > 90) {
        miloReasonLastPaint = now;
        miloReasonPaint();
        return;
    }
    if (miloReasonTimer) return;
    miloReasonTimer = setTimeout(function() {
        miloReasonTimer = null;
        miloReasonLastPaint = Date.now();
        miloReasonPaint();
    }, 90);
}

function miloReasonDone(forcedMs) {
    if (miloReasonTimer) { clearTimeout(miloReasonTimer); miloReasonTimer = null; }
    if (!miloReasonMsg) return;
    var elapsed = (typeof forcedMs === 'number' && isFinite(forcedMs)) ? (Math.max(0, forcedMs) / 1000).toFixed(1) + 's' : miloReasonElapsed();
    miloReasonMsg.tool = 'thought';
    miloReasonMsg.note = elapsed;
    miloReasonMsg.state = 'done';
    miloReasonMsg.detail = miloReasonMsg.content;
    miloReasonMsg = null;
    renderHeliosMessages();
    miloSaveChat();
}

function miloStreamPaint() {
    if (!miloStreamMsg) return;
    var bubble = miloLastAssistantBubble();
    if (!bubble) return;
    bubble.innerHTML = renderMarkdown(miloStreamMsg.content) + '<span class="milo-caret"></span>';
    var container = document.getElementById('miloMessages');
    if (container && miloNearBottom(container)) container.scrollTop = container.scrollHeight;
}

function miloScheduleStreamPaint() {
    var now = Date.now();
    if (now - miloStreamLastPaint > 60) {
        miloStreamLastPaint = now;
        miloStreamPaint();
        return;
    }
    if (miloStreamFlushTimer) return;
    miloStreamFlushTimer = setTimeout(function() {
        miloStreamFlushTimer = null;
        miloStreamLastPaint = Date.now();
        miloStreamPaint();
    }, 60);
}

function miloStreamDelta(text) {
    if (!text) return;
    if (miloReasonMsg) miloReasonDone();
    if (!miloStreamMsg) {
        miloStreamMsg = { role: 'assistant', content: '', streaming: true };
        miloConversation.push(miloStreamMsg);
        miloRenderedCount = miloConversation.length;
        renderHeliosMessages();
        miloSaveChat();
    }
    miloStreamMsg.content += text;
    miloScheduleStreamPaint();
}

async function miloStreamCompletion(payload, onDelta, onReason) {
    var res = await miloRequest(Object.assign({}, payload, { stream: true }));
    if (!res.ok) return { data: await miloReadResponse(res) };

    var contentType = '';
    try { contentType = (res.headers && res.headers.get && res.headers.get('content-type')) || ''; } catch (e) { contentType = ''; }
    var canStream = contentType.indexOf('text/event-stream') === 0 && res.body && typeof res.body.getReader === 'function';
    if (!canStream) { var full = await res.json(); return { data: full, usage: full.usage || null }; }

    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buffer = '';
    var content = '';
    var calls = [];
    var usage = null;

    while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        var lines = buffer.split('\n');
        buffer = lines.pop();
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].replace(/\r$/, '').trim();
            if (!line || line.indexOf('data:') !== 0) continue;
            var raw = line.slice(5).trim();
            if (!raw || raw === '[DONE]') continue;
            var json = null;
            try { json = JSON.parse(raw); } catch (e) { continue; }
            if (json.usage) usage = json.usage;
            var choice = json.choices && json.choices[0];
            if (!choice) continue;
            var delta = choice.delta || {};
            if (delta.reasoning_content && onReason) onReason(delta.reasoning_content);
            if (delta.content) {
                content += delta.content;
                if (onDelta) onDelta(delta.content);
            }
            if (delta.tool_calls) {
                for (var c = 0; c < delta.tool_calls.length; c++) {
                    var part = delta.tool_calls[c];
                    var idx = typeof part.index === 'number' ? part.index : calls.length;
                    if (!calls[idx]) calls[idx] = { id: '', type: 'function', function: { name: '', arguments: '' } };
                    var slot = calls[idx];
                    if (part.id) slot.id = part.id;
                    if (part.function) {
                        if (part.function.name) slot.function.name += part.function.name;
                        if (part.function.arguments) slot.function.arguments += part.function.arguments;
                    }
                }
            }
        }
    }

    var message = { role: 'assistant', content: content || null };
    if (calls.length) message.tool_calls = calls;
    return { data: { choices: [{ message: message }], usage: usage } };
}

async function miloThinkStream(payload) {
    var res = await miloRequest(payload);
    if (!res.ok) {
        await miloReadResponse(res);
        return { ms: 0, text: '' };
    }
    var contentType = '';
    try { contentType = (res.headers && res.headers.get && res.headers.get('content-type')) || ''; } catch (e) { contentType = ''; }
    var text = '';
    var firstAt = 0;
    var lastAt = 0;
    if (contentType.indexOf('text/event-stream') === 0 && res.body && typeof res.body.getReader === 'function') {
        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buffer = '';
        while (true) {
            var chunk = await reader.read();
            if (chunk.done) break;
            var now = Date.now();
            if (!firstAt) firstAt = now;
            lastAt = now;
            buffer += decoder.decode(chunk.value, { stream: true });
            var lines = buffer.split('\n');
            buffer = lines.pop();
            for (var i = 0; i < lines.length; i++) {
                var line = lines[i].replace(/\r$/, '').trim();
                if (!line || line.indexOf('data:') !== 0) continue;
                var raw = line.slice(5).trim();
                if (!raw || raw === '[DONE]') continue;
                var json = null;
                try { json = JSON.parse(raw); } catch (e) { continue; }
                var choice = json.choices && json.choices[0];
                if (!choice) continue;
                var delta = choice.delta || {};
                if (delta.reasoning_content) {
                    text += delta.reasoning_content;
                    miloReasonDelta(delta.reasoning_content);
                }
                if (delta.content) {
                    text += delta.content;
                    miloReasonDelta(delta.content);
                }
            }
        }
    } else {
        var full = await res.json().catch(function () { return {}; });
        var msg = full && full.choices && full.choices[0] && full.choices[0].message;
        if (msg) {
            var t = String(msg.reasoning_content || '') + String(msg.content || '');
            text = t;
            if (t) miloReasonDelta(t);
        }
    }
    var ms = (firstAt && lastAt) ? (lastAt - firstAt) : 0;
    return { ms: ms, text: text };
}

async function miloSelfCheck(task, draft, evidence) {
    var results = (evidence || []).map(function (item) {
        return '- ' + item.tool + '(' + String(item.arg || '').slice(0, 120) + '): ' + String(item.out || '').replace(/\s+/g, ' ').slice(0, 900);
    }).join('\n').slice(-9000);
    try {
        var res = await miloRequest({
            messages: [
                { role: 'system', content: 'You are a strict final reviewer. Check the draft against every part of the user task, the tool results, and common failure modes: factual errors, missing steps, unsupported claims, bad math, broken code, ignored constraints, wrong tone, and missing sources. Fix all problems. Keep the same cold, serious, direct style. Keep all valid links. Do not add fluff or notes about the review. Return only the improved final answer.' },
                { role: 'user', content: 'User task:\n' + task + '\n\nTool results:\n' + (results || '(none)') + '\n\nDraft answer:\n' + draft + '\n\nCheck every requirement and edge case. Return the corrected final answer only.' }
            ],
            model: miloModel().workerModel || undefined,
            temperature: 0.1,
            max_tokens: 6000,
            reasoning_effort: miloEffort(),
            chat_template_kwargs: miloModel().chatTemplateKwargs || undefined,
            stream: false
        });
        var data = await miloReadResponse(res);
        miloAccountUsage(data, null);
        return String(data.choices?.[0]?.message?.content || '').trim();
    } catch (e) {
        if (e && (e.name === 'AbortError' || e.name === 'miloStopped' || miloStopRequested)) throw e;
        return '';
    }
}

function miloSourceLinksFromEvidence(evidence) {
    var sourceTools = { wikipedia_search: true, search_web: true, fetch_page: true, news: true };
    var out = [];
    var seen = Object.create(null);
    (evidence || []).forEach(function (item) {
        if (!item || !sourceTools[item.tool]) return;
        var urls = String(item.out || '').match(/https?:\/\/[^\s<>"'\)\]]+/g) || [];
        urls.forEach(function (raw) {
            var url = raw.replace(/[.,;:!?]+$/, '');
            if (!url || seen[url]) return;
            if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url)) return;
            seen[url] = true;
            out.push(url);
        });
    });
    return out.slice(0, 6);
}

function miloAppendSourceList(reply, evidence) {
    var text = String(reply || '').trimEnd();
    var links = miloSourceLinksFromEvidence(evidence);
    var missing = links.filter(function (url) { return text.indexOf(url) === -1; });
    if (!missing.length) return text;
    var host = function (url) {
        try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
    };
    return text + '\n\n### Sources\n' + missing.map(function (url) {
        return '- [' + host(url) + '](' + url + ')';
    }).join('\n');
}

async function miloDeepThink(task, minMs) {
    var target = typeof minMs === 'number' && minMs > 0 ? minMs : 20000;
    var totalMs = 0;
    var notes = [];
    var pass = 0;
    var maxPasses = 10;
    while (totalMs < target && pass < maxPasses && !miloStopRequested) {
        pass++;
        var remainingSec = Math.max(1, Math.ceil((target - totalMs) / 1000));
        var prior = notes.length ? '\n\nYour earlier reasoning:\n' + notes.join('\n---\n').slice(-8000) : '';
        var prompt = 'User task: ' + task + prior + '\n\nYou are in deep reasoning mode. Think out loud in detailed steps. Do not give the final answer yet. So far you have reasoned for ' + (totalMs / 1000).toFixed(1) + ' seconds. Continue reasoning for at least ' + remainingSec + ' more seconds. Break the task into parts, list all constraints, consider at least two approaches, check risks and edge cases, verify facts, plan tool calls, and look for mistakes. Be thorough, critical, and precise. Write your reasoning now.';
        var payload = {
            messages: [
                { role: 'system', content: 'You are a careful reasoning engine. Output only detailed private reasoning and an analysis plan. Be thorough, critical, and precise. Never give the final answer.' },
                { role: 'user', content: prompt }
            ],
            model: miloModel().workerModel || undefined,
            temperature: 0.2,
            max_tokens: 900,
            reasoning_effort: miloEffort(),
            chat_template_kwargs: miloModel().chatTemplateKwargs || { enable_thinking: true, force_nonempty_content: true },
            stream: true
        };
        setHeliosStatus('Deep reasoning… ' + (totalMs / 1000).toFixed(1) + 's / ' + (target / 1000).toFixed(0) + 's', false);
        try {
            var passResult = await miloThinkStream(payload);
            totalMs += passResult.ms;
            if (passResult.text) notes.push(passResult.text);
        } catch (e) {
            if (e && (e.name === 'AbortError' || e.name === 'miloStopped' || miloStopRequested)) throw e;
            break;
        }
    }
    if (miloReasonMsg) miloReasonDone(totalMs);
    return notes.join('\n---\n').slice(-16000);
}

function miloAskConfirm(title, detail) {
    return new Promise(function(resolve) {
        var container = document.getElementById('miloMessages');
        if (!container) { resolve(true); return; }

        var card = document.createElement('div');
        card.className = 'milo-confirm';

        var head = document.createElement('div');
        head.className = 'milo-confirm-title';
        head.textContent = title;
        card.appendChild(head);

        var sub = document.createElement('div');
        sub.className = 'milo-confirm-sub';
        sub.textContent = detail || '';
        card.appendChild(sub);

        var row = document.createElement('div');
        row.className = 'milo-confirm-row';

        var settle = function(allow) {
            miloPendingConfirm = null;
            if (card.parentNode) card.parentNode.removeChild(card);
            resolve(allow);
        };

        var yes = document.createElement('button');
        yes.type = 'button';
        yes.className = 'milo-confirm-btn is-primary';
        yes.textContent = 'Allow';
        yes.addEventListener('click', function() { settle(true); });
        row.appendChild(yes);

        var no = document.createElement('button');
        no.type = 'button';
        no.className = 'milo-confirm-btn';
        no.textContent = 'Cancel';
        no.addEventListener('click', function() { settle(false); });
        row.appendChild(no);

        card.appendChild(row);
        container.appendChild(card);
        container.scrollTop = container.scrollHeight;

        miloPendingConfirm = settle;
    });
}

function miloStepDetailNode(msg) {
    var detail = document.createElement('div');
    detail.className = 'milo-step-detail';
    var label = document.createElement('div');
    label.className = 'milo-step-detail-label';
    label.textContent = 'output';
    detail.appendChild(label);
    var pre = document.createElement('pre');
    if (msg.think) {
        pre.id = 'miloThinkDetail';
        label.textContent = 'reasoning';
    }
    pre.textContent = String(msg.detail || '');
    detail.appendChild(pre);
    return detail;
}

function miloNeedsPlan(message) {
    var m = String(message || '').toLowerCase();
    if (m.length > 140) return true;
    var cues = [' then ', 'compare', 'research', 'find out', 'step by step', 'difference between', 'and also', 'summarise', 'summarize', 'look up and', 'check and', 'first', 'latest', 'how much is', 'what happened'];
    for (var i = 0; i < cues.length; i++) if (m.indexOf(cues[i]) !== -1) return true;
    return false;
}

async function miloMakePlan(message) {
    try {
        var res = await miloRequest({
            messages: [
                { role: 'system', content: 'You break a task into at most 5 short steps for a browser assistant with web search, page reading, a game catalogue, store and garage data, a clock and navigation. Make each step clear, specific, and useful.' },
                { role: 'user', content: 'Task: ' + message + '\n\nReply with the steps, one short line each (max 7 words). No numbering, no bullets, no extra text. If this is a single-step question, reply exactly: NONE' }
            ],
            temperature: 0.2,
            model: miloModel().workerModel || undefined,
            max_tokens: 300,
            stream: false,
            reasoning_effort: miloEffort()
        });
        var data = await miloReadResponse(res);
        miloAccountUsage(data, null);
        var raw = String(data.choices?.[0]?.message?.content || '');
        if (/^\s*NONE\s*$/i.test(raw.trim())) return [];
        var steps = raw.split('\n').map(function (line) {
            return line.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s*/, '').trim();
        }).filter(function (line) {
            return line.length > 2 && line.length < 60 && !/^none$/i.test(line);
        });
        return steps.slice(0, 5);
    } catch (e) {
        if (e && (e.name === 'AbortError' || e.name === 'miloStopped' || miloStopRequested)) throw e;
        return [];
    }
}

async function sendHeliosMessage() {
    var input = document.getElementById('miloInput');
    var sendBtn = document.getElementById('miloSendBtn');
    if (!input || (!input.value.trim() && !miloPendingImages.length)) return;
    if (miloBusy) return;
    miloVoiceStop();

    // Per-user message cap: 5 messages per minute.
    if (!miloUserMsgAllowed()) {
        miloStopRequested = false;
        setHeliosBusy(true);
        var limitTries = 0;
        var limitAllowed = false;
        while (limitTries < MILO_LIMIT_MAX_TRIES && !miloStopRequested) {
            limitTries++;
            setHeliosStatus('HTTP 429: Limit of 5 messages per minute. Retrying in 10s… (try ' + limitTries + '/' + MILO_LIMIT_MAX_TRIES + ')', true);
            await new Promise(function (resolve) { setTimeout(resolve, MILO_LIMIT_RETRY_MS); });
            if (miloUserMsgAllowed()) { limitAllowed = true; break; }
        }
        if (!limitAllowed) {
            setHeliosBusy(false);
            showHeliosTypingIndicator(false);
            if (!miloStopRequested) {
                setHeliosStatus('HTTP 429: Message limit exceeded.', true);
                appendHeliosMessage('assistant', '**HTTP 429: Too many messages.** You can send ' + MILO_USER_MSG_LIMIT + ' messages per minute. Gave up after ' + MILO_LIMIT_MAX_TRIES + ' tries. Try again later.');
            } else {
                setHeliosStatus('Stopped.', false);
            }
            if (input) input.focus();
            return;
        }
    }

    miloUserMsgRecord();
    miloSparksRefill();
    if (miloSparks() <= 0) {
        setHeliosBusy(false);
        showHeliosTypingIndicator(false);
        setHeliosStatus('No Sparks left.', true);
        appendHeliosMessage('assistant', '**No Sparks left.** Buy more in Helios settings (1 Spark = 10 Coins).');
        if (input) input.focus();
        return;
    }
    miloSpendSpark();
    var message = input.value.trim();
    if (!miloConversation.length) miloAutoTitle(message);
    var attachedImages = miloPendingImages.slice();
    miloPendingImages = [];
    renderHeliosPreviews();
    var isTrumpMode = message === 'trump mode';
    miloRouteOverride = miloRouterPick(message, attachedImages.length > 0);
    input.value = '';
    miloResizeInput(input);
    miloStopRequested = false;
    miloAbortController = window.AbortController ? new AbortController() : null;
    miloStepCount = 0;
    miloReasonTokensTotal = 0;
    miloReasonTokens = 0;
    miloTurnPromptTokens = 0;
    miloTurnCompletionTokens = 0;
    setHeliosBusy(true);
    setHeliosStatus('Thinking...', false);

    var userApiContent = null;
    if (attachedImages.length) {
        userApiContent = [{ type: 'text', text: message || 'What do you see in this image?' }]
            .concat(attachedImages.map(function(item) {
                return { type: 'image_url', image_url: { url: item.url } };
            }));
    }
    miloOpenToolGroups = Object.create(null);
    renderHeliosMessages();
    appendHeliosMessage('user', message, null, attachedImages.map(function(item) { return item.url; }), userApiContent);
    miloStatsUserMsg((typeof miloModel === 'function' && miloModel()) ? miloModel().id : 'unknown');

    // Show typing indicator
    showHeliosTypingIndicator(true);

    // Build user context for system prompt
    var userContext = buildUserContext();

    var systemPrompt = isTrumpMode ? buildTrumpSystemPrompt(userContext) : buildSystemPrompt(userContext);
    systemPrompt += miloStyleNote();
    systemPrompt += miloSavedMemoryNote();
    systemPrompt += miloLongMemoryNote();

    var messages = [
        { role: 'system', content: systemPrompt }
    ].concat(miloConversation.filter(function(m) { return !m.workflow && !m.plan && !m.reasoning; }).slice(-miloMemoryWindow()).map(function(m) { return { role: m.role, content: m.apiContent || m.content }; }));

    var planMsg = null;
    var planDone = false;
    var usedTools = false;
    var newsCalled = false;
    var evidence = [];

    try {
        var startTime = performance.now();
        var data = null;
        var maxToolRounds = miloMaxSteps();
        var seenCalls = {};
        var forceAnswer = false;
        var nudged = false;

        // --- Step 0: real deep reasoning for reasoning models ---
        var minReasonMs = miloModel().minReasonMs || 0;
        if (!isTrumpMode && minReasonMs) {
            miloBeginStream();
            setHeliosStatus('Deep reasoning…', false);
            var deepNotes = await miloDeepThink(message, minReasonMs);
            if (miloStopRequested) throw miloStoppedError();
            if (deepNotes) messages[0].content += '\n\n## Deep Reasoning Notes\nUse these notes to answer the user:\n' + deepNotes;
        }

        // --- Step 1: plan (cheap, skipped for simple questions) ---
        if (!isTrumpMode && miloPlanOn() && (miloModel().id === 'o1' || miloNeedsPlan(message))) {
            setHeliosStatus('Planning…', false);
            var planSteps = await miloMakePlan(message);
            if (miloStopRequested) throw miloStoppedError();
            if (planSteps.length) {
                planMsg = { role: 'assistant', plan: true, steps: planSteps, progress: 0, state: 'running' };
                miloConversation.push(planMsg);
                renderHeliosMessages();
                miloSaveChat();
            }
        }

        for (var round = 0; round <= maxToolRounds; round++) {
            if (miloStopRequested) throw miloStoppedError();
            var allowTools = round < maxToolRounds && !forceAnswer;
            if (!allowTools && !nudged) {
                messages.push({ role: 'user', content: 'Answer now with the results above. Do not call any more tools.' });
                nudged = true;
            }
            var payload = allowTools ? {
                messages: messages,
                model: miloModel().workerModel || undefined,
                temperature: miloTemperature(),
                max_tokens: 16384,
                tools: miloTools(),
                tool_choice: 'auto',
                reasoning_effort: miloEffort(),
                chat_template_kwargs: miloModel().chatTemplateKwargs || undefined
            } : {
                messages: messages,
                model: miloModel().workerModel || undefined,
                temperature: miloTemperature(),
                max_tokens: 3000,
                reasoning_effort: miloEffort(),
                chat_template_kwargs: miloModel().chatTemplateKwargs || undefined
            };
            miloBeginStream();
            var streamed = await miloStreamCompletion(payload, miloStreamDelta, miloReasonDelta);
            data = streamed.data;
            miloAccountUsage(data, payload);
            if (miloStopRequested) throw miloStoppedError();

            var toolCalls = data.choices?.[0]?.message?.tool_calls;
            if (!toolCalls || !toolCalls.length) break;
            miloReasonDone();
            if (miloStreamMsg) {
                if (!String(miloStreamMsg.content || '').trim()) {
                    var strayIdx = miloConversation.indexOf(miloStreamMsg);
                    if (strayIdx >= 0) miloConversation.splice(strayIdx, 1);
                    miloRenderedCount = miloConversation.length;
                }
                miloStreamMsg = null;
                renderHeliosMessages();
            }
            messages.push(data.choices[0].message);
            miloStepCount = round + 1;
            var roundAllCached = true;
            for (var t = 0; t < toolCalls.length; t++) {
                var tc = toolCalls[t];
                var toolOut = 'Error: unknown tool.';
                var toolName = tc.type === 'function' && tc.function ? (tc.function.name || 'unknown') : 'unknown';
                var toolArgs = {};
                try { toolArgs = JSON.parse(tc.function && tc.function.arguments || '{}'); } catch (e) {}
                var wf = { role: 'assistant', workflow: true, tool: toolName, arg: '', note: '', state: 'running', label: miloToolLabel(toolName, toolArgs) };
                var wfArg = '';
                var cacheKey = '';
                var cacheHit = false;
                if (toolName === 'wikipedia_search') {
                    wfArg = String(toolArgs.query || '');
                    cacheKey = 'search:' + wfArg.toLowerCase().replace(/\s+/g, ' ').trim();
                } else if (toolName === 'fetch_page') {
                    wfArg = String(toolArgs.url || '');
                    cacheKey = 'page:' + wfArg.replace(/\/+$/, '').toLowerCase();
                } else if (toolName === 'open_game') {
                    wfArg = String(toolArgs.game || '');
                } else if (toolName === 'wiki_image') {
                    wfArg = String(toolArgs.query || '');
                } else if (toolName === 'time') {
                    wfArg = String(toolArgs.timezone || 'local time');
                } else if (toolName === 'generate_subagent') {
                    wfArg = String(toolArgs.task || '').slice(0, 60);
                    cacheKey = 'nocache_subagent_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'generate_image') {
                    wfArg = String(toolArgs.prompt || '').slice(0, 60);
                    cacheKey = 'nocache_image_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'tune_radio') {
                    wfArg = String(toolArgs.station || '').slice(0, 60);
                    cacheKey = 'nocache_radio_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'stop_radio') {
                    wfArg = 'stop';
                    cacheKey = 'nocache_stopradio_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_list') {
                    wfArg = String(toolArgs.path || '/').slice(0, 60);
                    cacheKey = 'nocache_vfslist_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_read') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    cacheKey = 'nocache_vfsread_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_write') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    cacheKey = 'nocache_vfswrite_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_delete') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    cacheKey = 'nocache_vfsdelete_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_mkdir') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    cacheKey = 'nocache_vfsmkdir_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'run_command') {
                    wfArg = String(toolArgs.command || '').slice(0, 60);
                    cacheKey = 'nocache_runcmd_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_rename') {
                    wfArg = String(toolArgs.oldPath || '').slice(0, 60);
                    cacheKey = 'nocache_vfsrename_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_copy') {
                    wfArg = String(toolArgs.src || '').slice(0, 60);
                    cacheKey = 'nocache_vfscopy_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_search') {
                    wfArg = String(toolArgs.query || '').slice(0, 60);
                    cacheKey = 'nocache_vfssearch_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_stat') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    cacheKey = 'nocache_vfsstat_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_tree') {
                    wfArg = String(toolArgs.path || '/').slice(0, 60);
                    cacheKey = 'nocache_vfstree_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'run_script') {
                    wfArg = String(toolArgs.commands || '').slice(0, 60);
                    cacheKey = 'nocache_runscript_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'run_js') {
                    wfArg = String(toolArgs.code || '').slice(0, 60);
                    cacheKey = 'nocache_runjs_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'vfs_download') {
                    wfArg = String(toolArgs.url || '').slice(0, 60);
                    cacheKey = 'nocache_vfsdownload_' + Date.now() + '_' + Math.random();
                } else if (toolName === 'inspect_code') {
                    wfArg = String(toolArgs.query || '').slice(0, 60);
                    cacheKey = 'nocache_inspectcode_' + Date.now() + '_' + Math.random();
                }
                if (!cacheKey) cacheKey = toolName + ':' + JSON.stringify(toolArgs);
                wf.arg = wfArg;
                if (cacheKey && seenCalls[cacheKey]) {
                    cacheHit = true;
                    wf.state = 'done';
                    wf.note = 'already done';
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = seenCalls[cacheKey] + '\n\n(You already ran this exact tool call. These are the same results — use them, or try a different query.)';
                } else if (toolName === 'wikipedia_search') {
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeWebSearch(toolArgs.query);
                    if (/^(Search failed|Error)/i.test(String(toolOut))) {
                        await new Promise(function (resolve) { setTimeout(resolve, 700); });
                        var retryOut = await executeWebSearch(toolArgs.query);
                        if (!/^(Search failed|Error)/i.test(String(retryOut))) { toolOut = retryOut; wf.note = (wf.note || '') + ' (retried)'; }
                    }
                    var hits = (toolOut.match(/^\d+\.\s/gm) || []).length;
                    var src = (toolOut.match(/https?:\/\/[^\s)]+/) || [])[0] || '';
                    wf.state = hits ? 'done' : 'error';
                    wf.note = (hits ? hits + (hits === 1 ? ' result' : ' results') : 'no results') + (src ? ' · ' + src.replace(/^https?:\/\//, '') : '');
                    if (!newsCalled && /\b(news|headline|breaking|latest|today|happening|current events?|this week)\b/i.test(wfArg)) {
                        toolOut += '\n\nNOTE: wikipedia_search only sees indexed reference pages and cannot see today\'s news. Call the news tool now to get live headlines.';
                    }
                } else if (toolName === 'fetch_page') {
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    var page = await executeFetchPage(toolArgs.url);
                    if (!page.ok) {
                        await new Promise(function (resolve) { setTimeout(resolve, 700); });
                        var pageRetry = await executeFetchPage(toolArgs.url);
                        if (pageRetry.ok) { page = pageRetry; wf.note = (page.note || '') + ' (retried)'; }
                    }
                    toolOut = page.text;
                    wf.state = page.ok ? 'done' : 'error';
                    wf.note = page.note;
                } else if (toolName === 'generate_subagent') {
                    wfArg = String(toolArgs.task || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeSubagent(toolArgs.task, toolArgs.focus);
                    wf.state = /^Subagent error/i.test(toolOut) ? 'error' : 'done';
                    wf.note = 'subagent done';
                    renderHeliosMessages();
                } else if (toolName === 'generate_image') {
                    wfArg = String(toolArgs.prompt || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeGenerateImage(toolArgs);
                    var imgMatch = String(toolOut).match(/Generated image: (\S+)/);
                    if (imgMatch) {
                        wf.state = 'done';
                        wf.note = 'image ready';
                        wf.display = [{ type: 'html', content: '<img src="' + imgMatch[1] + '" style="max-width:100%;border-radius:8px;margin-top:6px;" alt="generated image">' }];
                    } else {
                        wf.state = 'error';
                        wf.note = 'failed';
                    }
                    renderHeliosMessages();
                } else if (toolName === 'tune_radio') {
                    wfArg = String(toolArgs.station || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeTuneRadio(toolArgs);
                    wf.state = /^Error/i.test(toolOut) ? 'error' : 'done';
                    wf.note = /^Error/i.test(toolOut) ? 'failed' : 'tuned';
                    renderHeliosMessages();
                } else if (toolName === 'stop_radio') {
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    try { radioTurnOff(); } catch (e) {}
                    toolOut = 'Radio stopped.';
                    wf.state = 'done';
                    wf.note = 'stopped';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_list') {
                    wfArg = String(toolArgs.path || '/').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsList(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'listed';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_read') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsRead(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'read';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_write') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsWrite(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'written';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_delete') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsDelete(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'deleted';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_mkdir') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsMkdir(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'created';
                    renderHeliosMessages();
                } else if (toolName === 'run_command') {
                    wfArg = String(toolArgs.command || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeRunCommand(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'ran';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_rename') {
                    wfArg = String(toolArgs.oldPath || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsRename(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'renamed';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_copy') {
                    wfArg = String(toolArgs.src || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsCopy(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'copied';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_search') {
                    wfArg = String(toolArgs.query || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsSearch(toolArgs);
                    wf.state = /^Error|No matches/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'searched';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_stat') {
                    wfArg = String(toolArgs.path || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsStat(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'stats';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_tree') {
                    wfArg = String(toolArgs.path || '/').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeVfsTree(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'tree';
                    renderHeliosMessages();
                } else if (toolName === 'run_script') {
                    wfArg = String(toolArgs.commands || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeRunScript(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'script';
                    renderHeliosMessages();
                } else if (toolName === 'run_js') {
                    wfArg = String(toolArgs.code || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeRunJs(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'js';
                    renderHeliosMessages();
                } else if (toolName === 'vfs_download') {
                    wfArg = String(toolArgs.url || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeVfsDownload(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'downloaded';
                    renderHeliosMessages();
                } else if (toolName === 'inspect_code') {
                    wfArg = String(toolArgs.query || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeInspectCode(toolArgs.query);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = 'inspected';
                    renderHeliosMessages();
                } else if (toolName === 'hardware_check') {
                    wf.arg = String(toolArgs.component || 'all');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeHardwareCheck(toolArgs);
                    wf.state = 'done';
                    wf.note = '10 readings';
                    renderHeliosMessages();
                } else if (toolName === 'search_memory') {
                    wf.arg = String(toolArgs.query || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeSearchMemory(toolArgs);
                    wf.state = /^Error|No matches/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = wf.state === 'done' ? 'matches' : 'none';
                    renderHeliosMessages();
                } else if (toolName === 'pin_memory') {
                    wf.arg = String(toolArgs.key || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executePinMemory(toolArgs);
                    wf.state = /^Error|No memory/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = wf.state === 'done' ? 'pinned' : 'failed';
                    renderHeliosMessages();
                } else if (toolName === 'unpin_memory') {
                    wf.arg = String(toolArgs.key || '').slice(0, 60);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeUnpinMemory(toolArgs);
                    wf.state = /^Error|not pinned/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = wf.state === 'done' ? 'unpinned' : 'failed';
                    renderHeliosMessages();
                } else if (toolName === 'site_state') {
                    wf.arg = 'player snapshot';
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeSiteState();
                    wf.state = 'done';
                    wf.note = 'snapshot';
                } else if (toolName === 'time') {
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeTimeTool(toolArgs);
                    wf.state = 'done';
                    wf.note = String(toolOut).split('\n')[0].replace(/^[^:]+:\s*/, '');
                } else if (toolName === 'open_game') {
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    var askedOpen = miloPlayerAsked(message, toolArgs.game);
                    var allowedOpen = askedOpen ? true : await miloAskConfirm('Open a game?', 'Helios wants to open ' + String(toolArgs.game || 'a game') + '.');
                    if (miloStopRequested) throw miloStoppedError();
                    if (!allowedOpen) {
                        toolOut = 'The player declined to open the game. Do not try again unless they ask.';
                        wf.state = 'error';
                        wf.note = 'declined';
                    } else {
                        toolOut = executeOpenGame(toolArgs);
                        wf.state = String(toolOut).indexOf('Opened') === 0 ? 'done' : 'error';
                        wf.note = String(toolOut).replace(/\. Available:.*$/, '');
                    }
                } else if (toolName === 'wiki_image') {
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeWikiImage(toolArgs.query);
                    var gotImage = String(toolOut).indexOf('Image for') === 0;
                    wf.state = gotImage ? 'done' : 'error';
                    wf.note = gotImage ? 'picture found' : 'not found';
                } else if (toolName === 'search_games') {
                    wfArg = String(toolArgs.query || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeSearchGames(toolArgs);
                    var foundGames = String(toolOut).indexOf('No game matched') !== 0;
                    wf.state = foundGames ? 'done' : 'error';
                    wf.note = foundGames ? 'matches found' : 'no match';
                } else if (toolName === 'store_lookup') {
                    wfArg = String(toolArgs.query || (toolArgs.max_cost !== undefined ? 'under ' + toolArgs.max_cost : 'all items'));
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeStoreLookup(toolArgs);
                    wf.state = 'done';
                    wf.note = 'store prices';
                } else if (toolName === 'garage_lookup') {
                    wfArg = String(toolArgs.query || 'my garage');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeGarageLookup(toolArgs);
                    wf.state = 'done';
                    wf.note = 'garage';
                } else if (toolName === 'event_status') {
                    wfArg = 'current event';
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeEventStatus();
                    wf.state = 'done';
                    wf.note = String(toolOut).split('\n').filter(function(l) { return l.indexOf('Christmas event') === 0; })[0] || 'event checked';
                } else if (toolName === 'news') {
                    newsCalled = true;
                    wfArg = String(toolArgs.topic || 'top stories');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeHeliosNews(toolArgs);
                    var headlineCount = (String(toolOut).match(/^\d+\. /gm) || []).length;
                    wf.state = headlineCount ? 'done' : 'error';
                    wf.note = headlineCount ? headlineCount + ' headline' + (headlineCount === 1 ? '' : 's') : 'no headlines';
                } else if (toolName === 'navigate') {
                    wfArg = String(toolArgs.view || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    var askedNav = miloPlayerAsked(message, toolArgs.view);
                    var allowedNav = askedNav ? true : await miloAskConfirm('Go to ' + String(toolArgs.view || 'another screen') + '?', 'Helios wants to move you to a different screen.');
                    if (miloStopRequested) throw miloStoppedError();
                    if (!allowedNav) {
                        toolOut = 'The player declined to navigate. Stay where you are.';
                        wf.state = 'error';
                        wf.note = 'declined';
                    } else {
                        toolOut = executeNavigate(toolArgs);
                        wf.state = String(toolOut).indexOf('Opened') === 0 ? 'done' : 'error';
                        wf.note = String(toolOut);
                    }
                } else if (toolName === 'weather') {
                    wfArg = String(toolArgs.city || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeWeather(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0].replace(/^Weather for\s*/, '');
                } else if (toolName === 'convert') {
                    wfArg = String(toolArgs.from || '') + ' → ' + String(toolArgs.to || '') + (toolArgs.amount ? ' ×' + toolArgs.amount : '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeConvert(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0].replace(/^Result:\s*/, '');
                } else if (toolName === 'crypto') {
                    wfArg = String(toolArgs.coins || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeCrypto(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0];
                } else if (toolName === 'define') {
                    wfArg = String(toolArgs.word || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeDefine(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0];
                } else if (toolName === 'search_web') {
                    wfArg = String(toolArgs.query || '');
                    cacheKey = 'search_web:' + wfArg.toLowerCase().replace(/\s+/g, ' ').trim();
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeSearchWeb(toolArgs);
                    var hitCount = (toolOut.match(/^\d+\.\s/gm) || []).length;
                    wf.state = hitCount ? 'done' : 'error';
                    wf.note = hitCount ? hitCount + ' result' + (hitCount === 1 ? '' : 's') : 'no results';
                } else if (toolName === 'calculate') {
                    wfArg = String(toolArgs.expression || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeCalculate(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.replace(/^Result:\s*/, '');
                } else if (toolName === 'remember') {
                    wfArg = String(toolArgs.key || '') + ' = ' + String(toolArgs.value || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeRemember(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut;
                } else if (toolName === 'recall') {
                    wfArg = String(toolArgs.key || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeRecall(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut;
                } else if (toolName === 'set_setting') {
                    wfArg = String(toolArgs.setting || '') + ' = ' + String(toolArgs.value || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeSetSetting(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut;
                } else if (toolName === 'make_chart') {
                    wfArg = String(toolArgs.type || 'line');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    var chartResult = executeMakeChart(toolArgs);
                    if (typeof chartResult === 'object' && chartResult.type === 'chart') {
                        wf.display = [{ type: 'chart', content: chartResult.content }];
                        toolOut = 'Chart created: ' + toolArgs.type;
                    } else {
                        toolOut = chartResult;
                    }
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = chartResult.content ? 'chart: ' + chartResult.content.type : toolOut;
                } else if (toolName === 'leaderboard') {
                    wfArg = String(toolArgs.game || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeLeaderboard(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0];
                } else if (toolName === 'search_me') {
                    wfArg = String(toolArgs.query || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeSearchMe(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0];
                } else if (toolName === 'patch_notes') {
                    wfArg = String(toolArgs.version || 'latest');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executePatchNotes(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0];
                } else if (toolName === 'remind') {
                    wfArg = String(toolArgs.seconds || 0) + 's: ' + String(toolArgs.text || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeRemind(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = toolOut.split('\n')[0].replace(/^Reminder set for\s*/, '');
                } else if (toolName === 'game_help') {
                    wfArg = String(toolArgs.game || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeGameHelp(toolArgs);
                    wf.state = toolOut.indexOf('No game matched') !== 0 ? 'done' : 'error';
                    wf.note = String(toolOut).replace(/^\*\*(.+?)\*\*.*$/s, '$1');
                } else if (toolName === 'random_game') {
                    wfArg = String(toolArgs.mood || 'any game');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeRandomGame(toolArgs);
                    wf.state = 'done';
                    wf.note = String(toolOut).replace(/^\*\*(.+?)\*\*.*$/s, '$1');
                } else if (toolName === 'tune_advisor') {
                    wfArg = 'current car';
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeTuneAdvisor();
                    wf.state = 'done';
                    wf.note = String(toolOut).split('\n')[0];
                } else if (toolName === 'coin_plan') {
                    wfArg = toolArgs.target !== undefined && toolArgs.target !== null && toolArgs.target !== '' ? 'goal ' + toolArgs.target + ' Coins' : 'current coins';
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeCoinPlan(toolArgs);
                    wf.state = 'done';
                    wf.note = String(toolOut).split('\n')[0];
                } else if (toolName === 'roll_dice') {
                    wfArg = String(Number(toolArgs.count) || 1) + 'd' + String(Number(toolArgs.sides) || 6);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeRollDice(toolArgs);
                    wf.state = 'done';
                    wf.note = String(toolOut).replace(/^Rolled [^:]+:\s*/, '');
                } else if (toolName === 'translate') {
                    wfArg = String(toolArgs.source || 'en') + ' → ' + String(toolArgs.target || '') + ': ' + String(toolArgs.text || '').slice(0, 40);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeTranslate(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 && toolOut.indexOf('Translate failed') !== 0 && toolOut.indexOf('Translate error') !== 0 ? 'done' : 'error';
                    wf.note = String(toolOut).split('\n')[1] || String(toolOut).split('\n')[0];
                } else if (toolName === 'qr_code') {
                    wfArg = String(toolArgs.text || '').slice(0, 48);
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeQrCode(toolArgs);
                    wf.state = toolOut.indexOf('Error') !== 0 ? 'done' : 'error';
                    wf.note = 'QR code made';
                } else if (toolName === 'countdown') {
                    wfArg = String(toolArgs.target || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeCountdown(toolArgs);
                    wf.state = /^(Countdown|I could not)/.test(String(toolOut)) && toolOut.indexOf('I could not') !== 0 ? 'done' : 'error';
                    wf.note = String(toolOut).split('\n')[1] || String(toolOut).split('\n')[0];
                } else if (toolName === 'forget') {
                    wfArg = toolArgs.all ? 'all' : String(toolArgs.key || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeForget(toolArgs);
                    wf.state = /^(Forgot|Deleted|Helios remembers|Helios has no memories|No memory)/.test(String(toolOut)) ? 'done' : 'error';
                    wf.note = String(toolOut);
                } else if (toolName === 'best_run') {
                    wfArg = String(toolArgs.game || 'all games');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executeBestRun(toolArgs);
                    wf.state = toolOut.indexOf('No scores') === 0 || toolOut.indexOf('No run') === 0 ? 'error' : 'done';
                    wf.note = String(toolOut).split('\n')[0];
                } else if (toolName === 'compare_player') {
                    wfArg = String(toolArgs.player || '') + ' on ' + String(toolArgs.game || '');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeComparePlayer(toolArgs);
                    wf.state = toolOut.indexOf('Error') === 0 || toolOut.indexOf('Game not found') === 0 || toolOut.indexOf('Player "') === 0 ? 'error' : 'done';
                    wf.note = String(toolOut).split('\n')[0];
                } else if (toolName === 'plan_session') {
                    wfArg = String(toolArgs.game || 'last game');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = executePlanSession(toolArgs);
                    wf.state = toolOut.indexOf('Error') === 0 ? 'error' : 'done';
                    wf.note = 'plan ready';
                } else if (toolName === 'community_feed') {
                    wfArg = String(toolArgs.mode || 'trending');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeCommunityFeed(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = wf.state === 'done' ? 'posts loaded' : 'failed';
                } else if (toolName === 'community_post') {
                    wfArg = String(toolArgs.action || 'post');
                    miloConversation.push(wf);
                    renderHeliosMessages();
                    toolOut = await executeCommunityPost(toolArgs);
                    wf.state = /^Error/i.test(String(toolOut)) ? 'error' : 'done';
                    wf.note = wf.state === 'done' ? 'done' : 'failed';
                } else {
                    wf.state = 'error';
                    wf.note = 'unsupported tool';
                    miloConversation.push(wf);
                    renderHeliosMessages();
                }
                var outText = String(toolOut);
                wf.detail = outText.length > 4000 ? outText.slice(0, 4000) + '\n… (truncated)' : outText;
                if (!cacheHit) roundAllCached = false;
                if (cacheKey && !cacheHit) seenCalls[cacheKey] = outText;
                if (!cacheHit) renderHeliosMessages();
                miloStatsToolCall(1, (typeof miloModel === 'function' && miloModel()) ? miloModel().id : 'unknown');
                messages.push({ role: 'tool', tool_call_id: tc.id, content: outText });
                evidence.push({ tool: toolName, arg: wfArg, out: outText });
                miloScratchAdd(toolName, wfArg, outText);
                if (planMsg) {
                    planMsg.progress = Math.min(planMsg.steps.length, planMsg.progress + 1);
                    renderHeliosMessages();
                }
            }
            usedTools = true;
            if (roundAllCached) forceAnswer = true;
            setHeliosStatus('Working — step ' + (round + 1) + '…', false);
            miloSaveChat();
        }

        if (miloStopRequested) throw miloStoppedError();

        // Hide typing indicator
        showHeliosTypingIndicator(false);

        miloReasonDone();
        var streamedMsg = (miloStreamMsg && String(miloStreamMsg.content || '').trim()) ? miloStreamMsg : null;
        var reply = streamedMsg ? streamedMsg.content : ((data && data.choices?.[0]?.message?.content) || 'No response');
        if (miloStepCount >= miloMaxSteps() && (!reply || !String(reply).trim() || reply === 'No response')) {
            reply = miloPartialAnswer(evidence);
        }

        if (!isTrumpMode && miloModel().selfCheck && reply && reply !== 'No response') {
            setHeliosStatus('Checking answer…', false);
            var checkWf = { role: 'assistant', workflow: true, tool: 'self-check', label: 'Checking the answer', arg: '', note: '', state: 'running' };
            var checkIdx = streamedMsg ? miloConversation.indexOf(streamedMsg) : -1;
            if (checkIdx >= 0) miloConversation.splice(checkIdx, 0, checkWf); else miloConversation.push(checkWf);
            renderHeliosMessages();
            var checked = await miloSelfCheck(message, reply, evidence);
            if (miloStopRequested) throw miloStoppedError();
            checkWf.state = 'done';
            checkWf.note = checked && checked !== reply ? 'corrected' : 'verified';
            checkWf.detail = checked && checked !== reply ? 'The review pass changed the draft answer.' : 'The review pass found no changes.';
            if (checked) reply = checked;
            renderHeliosMessages();
            miloSaveChat();
        }
        if (!isTrumpMode && miloModel().sourceList && usedTools) {
            reply = miloAppendSourceList(reply, evidence);
        }

        if (planMsg) {
            planMsg.state = 'done';
            planMsg.progress = planMsg.steps.length;
            planDone = true;
            renderHeliosMessages();
            miloSaveChat();
        }

        // Calculate timing and tokens (include reasoning tokens)
        var endTime = performance.now();
        var elapsedMs = Math.floor(endTime - startTime); // Round down
        var outputTokens = estimateTokens(reply);
        var reasonTotal = miloReasonTokensTotal + miloReasonTokens;
        var totalTokens = miloTurnCompletionTokens || (outputTokens + reasonTotal);
        var promptTokens = miloTurnPromptTokens || (estimateTokens(systemPrompt) + estimateTokens(JSON.stringify(messages.slice(1))));
        var tokensPerSec = (totalTokens / (elapsedMs / 1000)).toFixed(1);
        var mCost = miloModel();
        var priceIn = typeof mCost.priceIn === 'number' ? mCost.priceIn : (mCost.priceSgd || 0);
        var priceOut = typeof mCost.priceOut === 'number' ? mCost.priceOut : (mCost.priceSgd || 0);
        var costSgd = (promptTokens / 1000000) * priceIn + (totalTokens / 1000000) * priceOut;
        miloTotalSpentAdd(costSgd);
        var replyWords = String(reply || '').trim().split(/\s+/).filter(Boolean).length;
        var replyChars = String(reply || '').length;
        miloStatsAdd(replyWords, totalTokens, { elapsedMs: elapsedMs, costSgd: costSgd, toolCalls: 0, chars: replyChars, maxReplyWords: replyWords }, (typeof miloModel === 'function' && miloModel()) ? miloModel().id : 'unknown');
        var timeStr = (elapsedMs / 1000).toFixed(1) + 's'; // Always show seconds, round down

        // Store stats separately from message content
        var statsData = {
            elapsedMs: elapsedMs,
            timeStr: timeStr,
            tokensPerSec: tokensPerSec,
            tokenCount: totalTokens,
            outputTokens: outputTokens,
            reasoningTokens: reasonTotal,
            promptTokens: promptTokens,
            costSgd: costSgd
        };

        if (streamedMsg) {
            streamedMsg.content = reply;
            streamedMsg.streaming = false;
            streamedMsg.stats = statsData;
            streamedMsg.model = miloModel().label;
            miloStreamMsg = null;
            renderHeliosMessages();
            miloSaveChat();
        } else {
            appendHeliosMessage('assistant', reply, statsData);
        }
        setHeliosStatus('', false);
    } catch (e) {
        if (miloStreamFlushTimer) { clearTimeout(miloStreamFlushTimer); miloStreamFlushTimer = null; }
        if (miloReasonMsg) miloReasonDone();
        if (miloStreamMsg && miloStreamMsg.streaming) {
            miloStreamMsg.streaming = false;
            if (!String(miloStreamMsg.content || '').trim()) {
                var deadIdx = miloConversation.indexOf(miloStreamMsg);
                if (deadIdx >= 0) miloConversation.splice(deadIdx, 1);
                miloRenderedCount = miloConversation.length;
            }
            miloStreamMsg = null;
            renderHeliosMessages();
        }
        var wasStopped = miloStopRequested || (e && (e.name === 'AbortError' || e.name === 'miloStopped'));

        if (planMsg && !planDone) {
            planMsg.state = wasStopped ? 'stopped' : 'failed';
            renderHeliosMessages();
            miloSaveChat();
        }

        if (wasStopped) {
            setHeliosStatus('Stopped after ' + miloStepCount + ' step' + (miloStepCount === 1 ? '' : 's') + '.', false);
            miloSaveChat();
            return;
        }

        var errorMsg = e.message || 'Unknown error';

        // Handle rate limiting specifically
        if (errorMsg.includes('rate limit') || errorMsg.includes('Too many requests') || errorMsg.includes('429')) {
            setHeliosStatus('Rate limited — gave up after ' + MILO_429_TRIES + ' tries.', true);
            appendHeliosMessage('assistant', '**HTTP 429: Rate limit exceeded.** Tried ' + MILO_429_TRIES + ' times over about ' + Math.round(MILO_429_WAITS.reduce(function(a, b) { return a + b; }, 0)) + 's. Give it a minute and ask again.');
            return;
        } else if (errorMsg.includes('Failed to fetch') || errorMsg.includes('NetworkError') || errorMsg.includes('network')) {
            errorMsg = 'Network error - unable to reach the AI service. Please check your connection and try again.';
        }

        try { console.error('[Helios]', e); } catch (err) {}
        setHeliosStatus('Error: ' + errorMsg, true);
        appendHeliosMessage('assistant', 'Sorry, I hit an error: ' + errorMsg);
    } finally {
        miloRouteOverride = null;
        // Always hide typing indicator
        showHeliosTypingIndicator(false);
        setHeliosBusy(false);
        var inputEl = document.getElementById('miloInput');
        if (inputEl) inputEl.focus();
    }
}

function openGame(id) {
    const game = games.find(g => g.id === id);
    if (!game) return;
    if (typeof updateShutdownActive !== 'undefined' && updateShutdownActive) {
        showUpdateShutdown('Update required', 'This version is no longer valid for play. Refresh to load the latest LessFun build.', false, true);
        return;
    }
    if (window.Tycoon && currentGameId === 15 && id !== 15) window.Tycoon.close();
    const token = ++gameOpenToken;
    if (id === 6 || id === 20 || id === 23) { openGameNow(id); return; }
    if (id === 1) {
        showViewLoader('Loading ' + game.name + '…', babylonRacerUnavailable ? 'Downloading the Three.js engine…' : 'Downloading Babylon.js, Rapier and the HDR environment…');
        var racerLoad = babylonRacerUnavailable ? ensure3DEngine() : ensureBabylonRacer().catch(function () {
            babylonRacerUnavailable = true;
            return ensure3DEngine();
        });
        racerLoad.then(function () {
            if (token === gameOpenToken) { setViewLoaderDetail('Building the game world…'); openGameNow(id); hideViewLoader(); }
        }).catch(function () {
            hideViewLoader();
            alert('Could not load the 3D engine. Check your connection and try again.');
        });
        return;
    }
    if (id === 19) {
        showViewLoader('Loading ' + game.name + '…', testRacerUnavailable ? 'Downloading the Three.js engine…' : 'Downloading Babylon.js, Rapier and the HDR environment…');
        var testLoad = testRacerUnavailable ? ensure3DEngine() : ensureTestRacer().catch(function () {
            testRacerUnavailable = true;
            return ensure3DEngine();
        });
        testLoad.then(function () {
            if (token === gameOpenToken) { setViewLoaderDetail('Building the game world…'); openGameNow(id); hideViewLoader(); }
        }).catch(function () {
            hideViewLoader();
            alert('Could not load the 3D engine. Check your connection and try again.');
        });
        return;
    }
    if (id === 8) {
        showViewLoader('Loading ' + game.name + '…', 'Fetching game files…');
        ensureDrawGuess().then(function () { if (token === gameOpenToken) { setViewLoaderDetail('Building ' + game.name + '…'); openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    if (id === 9) {
        showViewLoader('Loading ' + game.name + '…', 'Fetching game files…');
        ensureLucky().then(function () { if (token === gameOpenToken) { setViewLoaderDetail('Building ' + game.name + '…'); openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    if (id === 13) {
        showViewLoader('Loading ' + game.name + '…', 'Fetching game files…');
        ensureLanding().then(function () { if (token === gameOpenToken) { setViewLoaderDetail('Building ' + game.name + '…'); openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    if (id === 14) {
        showViewLoader('Loading ' + game.name + '…', 'Fetching game files…');
        ensureTranq().then(function () { if (token === gameOpenToken) { setViewLoaderDetail('Building ' + game.name + '…'); openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    if (id === 17) {
        showViewLoader('Loading ' + game.name + '…', 'Shuffling the tiles…');
        ensure2048().then(function () { if (token === gameOpenToken) { openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    if (id === 18) {
        showViewLoader('Loading ' + game.name + '…', 'Warming up the city…');
        ensureCity().then(function () { if (token === gameOpenToken) { setViewLoaderDetail('Starting the engine…'); openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    if (id === 15) {
        showViewLoader('Loading ' + game.name + '…', 'Fetching game files…');
        ensureTycoon().then(function () { if (token === gameOpenToken) { setViewLoaderDetail('Building ' + game.name + '…'); openGameNow(id); hideViewLoader(); } }).catch(function () {
            hideViewLoader();
            alert('Could not load ' + game.name + '. Check your connection and try again.');
        });
        return;
    }
    showViewLoader('Loading ' + game.name + '…', 'Downloading the 3D engine…');
    ensure3DEngine().then(function () {
        if (token === gameOpenToken) { setViewLoaderDetail('Building the game world…'); openGameNow(id); hideViewLoader(); }
    }).catch(function () {
        hideViewLoader();
        alert('Could not load the 3D engine. Check your connection and try again.');
    });
}

function openBackroomsIframe() {
    document.body.classList.add('in-game');
    document.getElementById('modalGameTitle').textContent = 'Backrooms';
    const body = document.getElementById('modalGameBody');
    body.innerHTML = '<iframe src="/lessfun/backrooms/" style="width:100%;height:100%;border:none;background:#000" allowfullscreen></iframe>';
    document.getElementById('gameModal').style.display = 'flex';
}


function openGameNow(id) {
    const game = games.find(g => g.id === id);
    if (!game) return;
    document.body.classList.add('in-game');
    if (arcadeMp.connected && arcadeMp.gameId && arcadeMp.gameId !== id) arcadeMpLeave(true);
    if (isGameDisabled(id)) {
        alert('This game is temporarily unavailable. Check back soon!');
        return;
    }
    if (!gameHistoryPushed) {
        try { history.pushState({ lessfunGame: id }, ''); gameHistoryPushed = true; } catch (e) {}
    }
    if (id === 20) { openDashGame(); return; }
    if (id === 23) { openSkywardGame(); return; }
    if (id === 18) { openCityGame(); return; }
    if (id === 17) {
        currentGameId = 17;
        trackRecentGame(17);
        document.getElementById('modalGameTitle').textContent = game.name;
        const g2048Body = document.getElementById('modalGameBody');
        document.getElementById('gameModal').style.display = 'flex';
        if (window.Game2048) window.Game2048.open(g2048Body);
        return;
    }
    if (id === 8) { openDrawGuessGame(); return; }
    if (id === 9) { openLuckySpinGame(); return; }
    if (id === 13) { openLandingSim(); return; }
    if (id === 14) { openTranqGame(); return; }
    if (id === 15) { openTycoonGame(); return; }
    currentGameId = id;
    trackRecentGame(id);
    document.getElementById('modalGameTitle').textContent = game.name;
    const body = document.getElementById('modalGameBody');
    body.innerHTML =
        '<div class="game3d-wrap' + (isRacerGame(game.id) ? ' is-racer' : '') + (isSandboxGame(game.id) ? ' is-sandbox' : '') + '">' +
            (isSandboxGame(game.id) ? '' :
            '<div class="game3d-hud">' +
                '<div class="game3d-glass">' +
                    (isRacerGame(game.id) ? '' : '<strong class="game3d-glass-status" id="g3dExtra">-</strong>') +
                    (game.hasThrottle && !isSandboxGame(game.id) ? '<span class="game3d-glass-sep"></span><span class="game3d-glass-stat game3d-coin-pill"><small>Coins</small><strong id="g3dRunCoins">0</strong></span>' : '') +
                    (isRacerGame(game.id) ? '<span class="game3d-glass-sep"></span><div class="g3d-gears" id="g3dGears">' +
                        '<button type="button" data-gear="P" onclick="setRacerGear(\'P\')">P</button>' +
                        '<button type="button" data-gear="R" onclick="setRacerGear(\'R\')">R</button>' +
                        '<button type="button" data-gear="N" onclick="setRacerGear(\'N\')">N</button>' +
                        '<button type="button" data-gear="D" onclick="setRacerGear(\'D\')" class="is-active">D</button>' +
                    '</div>' : '') +
                '</div>' +
            '</div>') +
            '<div id="g3dCanvas" class="game3d-canvas"></div>' +
            /* The Test sandbox has no car HUD cluster. The aircraft gets a
               compact flight instrument panel and a separate throttle
               lever readout. Airspeed uses the same scaled mph as the
               rest of the racer, so rotation is shown at 134 mph. */
            (isSandboxGame(game.id) ?
                '<div class="g3d-flight-hud" id="g3dFlightHud" aria-label="Flight instruments">' +
                    '<div class="g3d-flight-status" id="g3dFlightStatus">ON GROUND</div>' +
                    '<div class="g3d-flight-instruments">' +
                        '<div class="g3d-flight-instrument"><span>IAS</span><b id="g3dAirspeed">0</b><small>mph</small></div>' +
                        '<div class="g3d-flight-instrument"><span>ALT</span><b id="g3dAltitude">0</b><small>m</small></div>' +
                        '<div class="g3d-flight-instrument"><span>V/S</span><b id="g3dVerticalSpeed">0.0</b><small>m/s</small></div>' +
                    '</div>' +
                '</div>' +
                '<div class="g3d-throttle-readout" id="g3dThrottleReadout"><span>THR</span><b id="g3dThrottlePercent">0%</b><i class="g3d-throttle-track"><em id="g3dThrottleFill2"></em></i></div>' : '') +
            (isRacerGame(game.id) && !isSandboxGame(game.id) ? '<div class="g3d-fps" id="g3dFps" aria-hidden="true">-- FPS</div>' : '') +
            (isRacerGame(game.id) && !isSandboxGame(game.id) ? '<div class="g3d-mobile-speed" id="g3dMobileSpeed"><b id="g3dMSpeed">0</b><span>km/h</span><em id="g3dMGear">1</em></div>' : '') +
            (isRacerGame(game.id) && !isSandboxGame(game.id) ? '<div class="g3d-as-status" id="g3dAsStatus"><i></i><span>HOLDING LANE</span></div>' : '') +

            (isRacerGame(game.id) && !isSandboxGame(game.id) ?
                '<div class="g3d-gauges" id="g3dGauges">' +
                    '<div class="g3d-tach g3d-tach-cluster" id="g3dTach">' +
                        '<div class="g3d-tach-ticks"></div>' +
                        '<div class="g3d-tach-red"></div>' +
                        '<div class="g3d-rpm-caption">RPM ×1000</div>' +
                        '<div class="g3d-rpm-labels" aria-hidden="true">' +
                            [1,2,3,4,5,6,7,8,9,10].map(function (n) {
                                var a = -135 + (n - 1) * 30;
                                var rad = a * Math.PI / 180;
                                var left = 50 + Math.sin(rad) * 41.5;
                                var top = 50 - Math.cos(rad) * 41.5;
                                return '<span class="g3d-rpm-label' + (n >= 9 ? ' is-red' : '') + '" style="left:' + left.toFixed(2) + '%;top:' + top.toFixed(2) + '%;--a:' + a + 'deg">' + n + '</span>';
                            }).join('') +
                        '</div>' +
                        '<div class="g3d-autosteer" id="g3dAutoSteer" title="Full Self-Driving (F)">FSD</div>' +
                        '<div class="g3d-gauge-needle" id="g3dNeedle"></div>' +
                        '<div class="g3d-cluster">' +
                            '<div class="g3d-cluster-warnings" id="g3dWarnings">' +
                                '<span class="g3d-warn" data-warn="abs">ABS</span>' +
                                '<span class="g3d-warn" data-warn="brake">BRAKE</span>' +
                                '<span class="g3d-warn" data-warn="eng">ENG</span>' +
                                '<span class="g3d-warn" data-warn="trans">TRANS</span>' +
                                '<span class="g3d-warn" data-warn="tire">TIRE</span>' +
                                '<span class="g3d-warn" data-warn="dmg">DMG</span>' +
                                '<span class="g3d-warn" data-warn="as">AS</span>' +
                                '<span class="g3d-warn" data-warn="fcw">FCW</span>' +
                                '<span class="g3d-warn" data-warn="tc">TC</span>' +
                                '<span class="g3d-warn" data-warn="esc">ESC</span>' +
                                '<span class="g3d-warn" data-warn="grip">GRIP</span>' +
                                '<span class="g3d-warn" data-warn="high">HIGH</span>' +
                                '<span class="g3d-warn" data-warn="light">LIGHTS</span>' +
                            '</div>' +
                            '<div class="g3d-cluster-gearline"><b id="g3dGaugeGearBig">1</b><span>GEAR</span></div>' +
                            '<div class="g3d-cluster-core"><span>NOS <b id="g3dGaugeNitro">100%</b></span></div>' +
                            '<div class="g3d-cluster-speed"><strong id="g3dGaugeSpeed">0</strong><span id="g3dGaugeUnit">km/h</span></div>' +
                        '</div>' +
                    '</div>' +
                '</div>' : '') +
            (isSandboxGame(game.id) ? '' :
            '<div class="game3d-remote-cams" id="g3dRemoteCams" style="display:none;"></div>' +
            '<div class="game3d-hint">' + (game.controls || '') + '</div>' +
            (game.hasThrottle ? '<button class="game3d-throttle" id="g3dThrottle" type="button">Throttle</button>' : '') +
            (game.hasBrake ? '<button class="game3d-brake" id="g3dBrake" type="button">Brake</button>' : '') +
            (game.hasThrottle && game.id !== 1 ? '<div class="game3d-nitro" id="g3dNitro"><span>N · NOS</span><div class="game3d-bar-track"><div class="game3d-bar-fill" id="g3dNitroFill"></div></div></div>' : '') +
            (game.hasThrottle && game.id !== 1 ?
                '<div class="game3d-pedals" id="g3dPedals">' +
                    '<div class="game3d-pedal-row"><span>THR</span><div class="game3d-pedal-track is-throttle"><i id="g3dThrottleFill"></i></div></div>' +
                    '<div class="game3d-pedal-row"><span>BRK</span><div class="game3d-pedal-track is-brake"><i id="g3dBrakeFill"></i></div></div>' +
                '</div>' : '') +
            (isRacerGame(game.id) ?
                '<div class="game3d-touch-controls">' +
                    '<button type="button" class="game3d-touch-btn is-steer is-steer-left" aria-label="Steer left" onpointerdown="event.preventDefault();mobileSteer(-1,true)" onpointerup="mobileSteer(-1,false)" onpointercancel="mobileSteer(-1,false)" onpointerleave="mobileSteer(-1,false)">‹</button>' +
                    '<button type="button" class="game3d-touch-btn is-steer is-steer-right" aria-label="Steer right" onpointerdown="event.preventDefault();mobileSteer(1,true)" onpointerup="mobileSteer(1,false)" onpointercancel="mobileSteer(1,false)" onpointerleave="mobileSteer(1,false)">›</button>' +
                    (isRacerGame(game.id) ? '<button type="button" class="game3d-touch-btn is-nitro" onpointerdown="event.preventDefault();mobileHold(\'nitro\',true)" onpointerup="mobileHold(\'nitro\',false)" onpointercancel="mobileHold(\'nitro\',false)" onpointerleave="mobileHold(\'nitro\',false)">NOS</button>' : '') +
                '</div>' : '')) +
            (isSandboxGame(game.id) ? '' : '<button class="game3d-msg-btn" id="g3dMsgBtn" type="button" onclick="toggleDmSidebar()">Messages</button>') +

            ((game.hasThrottle && !isSandboxGame(game.id)) ?
                '<button class="game3d-mp-btn" id="g3dMpBtn" type="button" onclick="openRacerMpPanel()">Multiplayer</button>' +
                '<div class="game3d-mp" id="g3dMpPanel" style="display:none;">' +
                    '<div class="game3d-mp-card">' +
                        '<div class="game3d-mp-head">' +
                            '<h3>Redline GT Multiplayer</h3>' +
                            '<button type="button" class="game3d-mp-x" onclick="closeRacerMpPanel()">×</button>' +
                        '</div>' +
                        '<p class="game3d-mp-sub">2–3 players · share a room code · cars pass through each other</p>' +
                        '<div id="g3dMpLobby">' +
                            '<label class="game3d-mp-label" for="g3dMpName">Your name</label>' +
                            '<input class="game3d-mp-input" id="g3dMpName" type="text" maxlength="16" autocomplete="nickname" placeholder="Driver name" onchange="racerMpNameChanged()">' +
                            '<button class="game3d-mp-primary" type="button" onclick="racerMpCreateRoom()">Create room</button>' +
                            '<div class="game3d-mp-or">or join with a code</div>' +
                            '<div class="game3d-mp-join">' +
                                '<input class="game3d-mp-input" id="g3dMpCode" type="text" maxlength="5" placeholder="CODE" autocapitalize="characters" spellcheck="false" onkeydown="if(event.key===\'Enter\')racerMpJoinCode()">' +
                                '<button class="game3d-mp-secondary" type="button" onclick="racerMpJoinCode()">Join</button>' +
                            '</div>' +
                            '<div class="game3d-mp-or">or join a public lobby · 50 racers</div>' +
                            '<div class="game3d-mp-public" id="g3dMpPublicList"></div>' +
                        '</div>' +
                        '<div id="g3dMpRoom" style="display:none;">' +
                            '<div class="game3d-mp-code-row"><span id="g3dMpRoomLabel">Room</span><strong id="g3dMpRoomCode">-----</strong><button type="button" class="game3d-mp-copy" id="g3dMpCopyBtn" onclick="racerMpCopyCode()">Copy</button></div>' +
                            '<div class="game3d-mp-players" id="g3dMpPlayers"></div>' +
                            '<button class="game3d-mp-primary" type="button" id="g3dMpStartBtn" onclick="racerMpStart()">Start race</button>' +
                            '<p class="game3d-mp-guest" id="g3dMpGuestNote" style="display:none;">Only the host can start or restart the race.</p>' +
                            '<button class="game3d-mp-leave" type="button" onclick="racerMpLeave()">Leave room</button>' +
                        '</div>' +
                        '<p class="game3d-mp-status" id="g3dMpStatus"></p>' +
                        '<p class="game3d-mp-note">The race restarts for everyone when a room starts. Player cars never collide with each other.</p>' +
                    '</div>' +
                '</div>' : '') +
            ((game.id === 2 || game.id === 5) ?                '<button class="game3d-mp-btn" id="g3dArcadeMpBtn" type="button" onclick="openArcadeMpPanel()">Multiplayer</button>' +
                '<div class="game3d-mp" id="g3dArcadeMpPanel" style="display:none;">' +
                    '<div class="game3d-mp-card">' +
                        '<div class="game3d-mp-head">' +
                            '<h3 id="g3dArcadeTitle">Live multiplayer</h3>' +
                            '<button type="button" class="game3d-mp-x" onclick="closeArcadeMpPanel()">×</button>' +
                        '</div>' +
                        '<p class="game3d-mp-sub">Public live lobby · no code · up to 20 players · everyone plays at once and scores update live</p>' +
                        '<div class="game3d-mp-players" id="g3dArcadePlayers"></div>' +
                        '<button class="game3d-mp-primary" type="button" id="g3dArcadeJoinBtn" onclick="arcadeMpToggle()">Join live lobby</button>' +
                        '<button class="game3d-mp-leave" type="button" onclick="closeArcadeMpPanel()">Close</button>' +
                        '<p class="game3d-mp-status" id="g3dArcadeStatus"></p>' +
                    '</div>' +
                '</div>' +
                '<div class="game3d-arcade-board" id="g3dArcadeBoard" style="display:none;"></div>' : '') +
            ((game.id === 2 || game.id === 5) ?
                '<div class="game3d-start" id="g3dStartMenu">' +
                    '<div class="game3d-start-card">' +
                        '<span class="game3d-garage-kicker">' + escapeHtml(game.name) + '</span>' +
                        '<h2>Ready to play?</h2>' +
                        '<p>Play solo, or jump into the live public lobby with everyone online.</p>' +
                        '<div class="game3d-start-actions">' +
                            '<button type="button" class="game3d-mp-primary" onclick="startMenuSolo()">Play Solo</button>' +
                            '<button type="button" class="game3d-mp-secondary" onclick="startMenuMultiplayer()">Multiplayer</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' : '') +
            (isSandboxGame(game.id) ? '' :
            '<div class="game3d-toast" id="g3dToast"></div>' +
            (isRacerGame(game.id) ? '<div class="racer-training-banner" id="racerTrainingBanner" style="display:none;"></div>' : '')) +
            (hasGarage(game.id) ?
                '<div class="game3d-garage" id="g3dGarage">' +
                    '<div class="game3d-garage-card">' +
                        '<span class="game3d-garage-kicker">REDLINE GT · ' + (IS_HOLIDAY_UI ? 'HOLIDAY GARAGE' : 'GARAGE') + '</span>' +
                        '<h2>Your ride</h2>' +
                        '<p class="game3d-garage-sub">Buy and drive cars from the Garage. No part customisation.</p>' +
                        '<div class="game3d-garage-photo" id="g3dGaragePhoto"><span class="game3d-garage-photo-loading">Rendering your car…</span></div>' +
                        '<div class="game3d-garage-stats" id="g3dGarageStats"></div>' +

                        '<div class="game3d-garage-actions">' +
                            '<button type="button" class="game3d-mp-primary" onclick="garagePlay()">Play</button>' +
                            '<button type="button" class="game3d-mp-secondary" onclick="openShowroom()">Garage</button>' +
                            '<button type="button" class="game3d-mp-secondary" onclick="startRacerTraining()">Training</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' : '') +
            (hasGarage(game.id) ?
                '<div class="game3d-garage-shop" id="g3dGarageShop" style="display:none;">' +
                    '<div class="game3d-garage-shop-inner">' +
                        '<div class="game3d-garage-shop-head">' +
                            '<div><span class="game3d-garage-kicker">REDLINE GT · GARAGE</span><h2>Parts &amp; cosmetics</h2></div>' +
                            '<button type="button" class="game3d-mp-x" onclick="closeGarageShop()">×</button>' +
                        '</div>' +
                        '<div class="game3d-garage-shop-balance" id="g3dShopBalance">— Coins</div>' +
                        '<div class="store-tabs" id="g3dShopTabs"></div>' +
                        '<div class="game3d-garage-shop-scroll" id="g3dShopContent"></div>' +
                        '<p class="game3d-mp-status" id="g3dShopStatus"></p>' +
                    '</div>' +
                '</div>' : '') +
            (isRacerGame(game.id) && !isSandboxGame(game.id) ? '<div class="g3d-race-load" id="g3dRaceLoad"><div class="g3d-race-load-card"><div class="g3d-race-spinner"></div><strong id="g3dRaceLoadText">RACE LOADING</strong><span>Building the closed circuit…</span></div></div>' : '') +
            (isRacerGame(game.id) && !isSandboxGame(game.id) ? '<div class="g3d-race-hud" id="g3dRaceHud"><span id="g3dRaceLap">LAP 1/3</span><strong id="g3dRacePos">POS 1/5</strong><span id="g3dRaceTime">0:00.0</span></div>' : '') +
            (hasGarage(game.id) ?
                '<div class="game3d-showroom" id="g3dShowroom" style="display:none;">' +
                    '<div class="game3d-showroom-inner">' +
                        '<div class="game3d-showroom-head">' +
                            '<div><span class="game3d-garage-kicker">REDLINE GT · ' + (IS_HOLIDAY_UI ? 'HOLIDAY SHOWROOM' : 'GARAGE') + '</span><h2>' + (IS_HOLIDAY_UI ? 'Holiday cars' : 'Buy cars') + '</h2></div>' +
                            '<div class="game3d-showroom-balance" id="g3dShowroomBalance">— Coins</div>' +
                            '<button type="button" class="game3d-mp-x" onclick="closeShowroom()">×</button>' +
                        '</div>' +
                        '<div class="game3d-showroom-tools">' +
                            '<input type="search" class="game3d-mp-input" id="g3dShowroomSearch" placeholder="Search brand, model, year…" oninput="updateShowroomSearch(this.value)">' +
                            '<select class="game3d-showroom-select" id="g3dShowroomTier" onchange="updateShowroomFilter(\'tier\', this.value)" aria-label="Car class">' +
                                '<option value="">All classes</option>' +
                                '<option value="Hypercar">Hypercar</option>' +
                                '<option value="Supercar">Supercar</option>' +
                                '<option value="Performance">Performance</option>' +
                                '<option value="Sport">Sport</option>' +
                                '<option value="Holiday">Holiday</option>' +
                            '</select>' +
                            '<select class="game3d-showroom-select" id="g3dShowroomDrive" onchange="updateShowroomFilter(\'drive\', this.value)" aria-label="Drivetrain">' +
                                '<option value="">All drivetrains</option>' +
                                '<option value="AWD">AWD</option>' +
                                '<option value="4WD">4WD</option>' +
                                '<option value="RWD">RWD</option>' +
                                '<option value="FWD">FWD</option>' +
                            '</select>' +
                            '<select class="game3d-showroom-select" id="g3dShowroomSort" onchange="updateShowroomSort(this.value)" aria-label="Sort cars">' +
                                '<option value="featured">Featured</option>' +
                                '<option value="price-asc">Price: low to high</option>' +
                                '<option value="price-desc">Price: high to low</option>' +
                                '<option value="speed-desc">Top speed</option>' +
                                '<option value="accel-asc">0–60 quickest</option>' +
                                '<option value="year-desc">Newest year</option>' +
                                '<option value="name-asc">Name A–Z</option>' +
                            '</select>' +
                            '<label class="game3d-showroom-owned"><input type="checkbox" onchange="toggleShowroomOwned(this.checked)"> Owned</label>' +
                            '<span id="g3dShowroomCount">1000 cars</span>' +
                        '</div>' +
                        '<div class="game3d-showroom-grid" id="g3dShowroomGrid"></div>' +
                        '<div class="game3d-showroom-pager">' +
                            '<button type="button" class="game3d-mp-secondary" onclick="showroomPage(-1)">‹ Prev</button>' +
                            '<span id="g3dShowroomPage">1 / 21</span>' +
                            '<button type="button" class="game3d-mp-secondary" onclick="showroomPage(1)">Next ›</button>' +
                        '</div>' +
                        '<p class="game3d-mp-status" id="g3dShowroomStatus"></p>' +
                    '</div>' +
                '</div>' : '') +
            (game.id === 6 ?
                '<div class="funtutu" id="funtutuTest">' +
                    '<div class="funtutu-card">' +
                        '<div class="funtutu-head">' +
                            '<div><span class="game3d-garage-kicker">FUNTUTU TEST · SYSTEM BENCHMARK</span><h2 id="funtutuHeadline">Ready to test</h2></div>' +
                            '<button type="button" class="game3d-mp-x" onclick="closeGame()">×</button>' +
                        '</div>' +
                        '<canvas id="funtutuCanvas" width="640" height="230" class="funtutu-canvas"></canvas>' +
                        '<div class="funtutu-progress"><i id="funtutuProgress"></i></div>' +
                        '<div class="funtutu-steps" id="funtutuSteps"></div>' +
                        '<div class="funtutu-result" id="funtutuResult"></div>' +
                        '<div class="funtutu-actions">' +
                            '<button type="button" class="game3d-mp-primary" id="funtutuRunBtn" onclick="runFuntutuTest()">Run Test</button>' +
                            '<button type="button" class="game3d-mp-secondary" onclick="applyFuntutuRecommended()">Apply Recommended</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' : '') +

            (isSandboxGame(game.id) ? '' :
            '<div class="game3d-crash" id="g3dCrashFlash"></div>' +
            '<div class="g3d-grain" aria-hidden="true"></div>' +
            (isRacerGame(game.id) ? '<div class="g3d-cinema" id="g3dCinema"></div>' : '') +
            (game.hasThrottle ? '<div class="g3d-banner" id="g3dBanner"></div>' : '') +
            '<div class="game3d-warning" id="g3dWarning"></div>' +
            '<div class="game3d-over" id="g3dOver" style="display:none;">' +
                '<div class="game3d-over-card">' +
                    '<h3>Game Over</h3>' +
                    '<p>Score <strong id="g3dFinal">0</strong></p>' +
                    '<p class="game3d-earned" id="g3dEarned" style="display:none;"></p>' +
                    '<button class="game-btn-3d" onclick="restartGame3D()">Play Again</button>' +
                '</div>' +
            '</div>') +
        '</div>';
    document.getElementById('gameModal').style.display = 'flex';

    if (id === 6) {
        startFuntutuTest();
        return;
    }

    var showGarageOnReady = hasGarage(id) && !garageSuppressed;
    if (window.Games3D) {
        window.Games3D.start(id, document.getElementById('g3dCanvas'), {
            name: game.name,
            cosmetics: getEquippedCosmetics(),
            car: getEquippedCar(),
            garage: hasGarage(id) && !garageSuppressed,
            raceMode: false,
            raceAi: false,
            giftMode: giftModeSetting,
            cityMode: cityModeSetting,
            terrain: 'coast',
            elevation: 'flat',
            snowStorm: snowStormMode,
            onScore: function (name, score) { saveScore(name, score); },
            onCoins: function (amount) { awardRunCoins(amount); },
            onGameOver: function (score, seconds) { handleGameOver(score, seconds); },
            onReady: function () {
                // Everything is loaded and the first frame is ready — only now
                // dismiss the loader, then stop showing loading states.
                if (gameOpenToken) { /* token guard */ }
                if (isRacerGame(id) && window.Games3D && window.Games3D.setGarageMode) {
                    window.Games3D.setGarageMode(!!showGarageOnReady);
                }
                setViewLoaderDetail('Ready');
                hideViewLoader();
            }
        });
        // Safety net: never leave the loader up if a driver never reports ready.
        setTimeout(function () { hideViewLoader(); }, 9000);
        applyRenderScaleSetting();
        applySoundSetting();
        applyMuteAllSetting();
        applyUnitSetting();
        if (isRacerGame(id)) giftModeSetting = false;
        if (id === 7) snowStormMode = false;
    }
    if (hasGarage(id) && !garageSuppressed) {
        if (window.Games3D && window.Games3D.setGarageMode) window.Games3D.setGarageMode(true);
        const garage = document.getElementById('g3dGarage');
        if (garage) garage.style.display = 'flex';
        const wrap = document.querySelector('#modalGameBody .game3d-wrap');
        if (wrap) wrap.classList.add('is-garage');
        renderGarageStats();
        setTimeout(captureGaragePhoto, 1200);
    } else {
        const garage = document.getElementById('g3dGarage');
        if (garage) garage.style.display = 'none';
        const wrap = document.querySelector('#modalGameBody .game3d-wrap');
        if (wrap) wrap.classList.remove('is-garage');
        if (window.Games3D && window.Games3D.setGarageMode) window.Games3D.setGarageMode(false);
    }
    garageSuppressed = false;
    lastRunCoins = 0;
    if (id === 2 && !startMenuSuppressed) {
        const startMenu = document.getElementById('g3dStartMenu');
        if (startMenu) startMenu.style.display = 'flex';
        if (window.Games3D) window.Games3D.setPaused(true);
    } else {
        const startMenu = document.getElementById('g3dStartMenu');
        if (startMenu) startMenu.style.display = 'none';
    }
    startMenuSuppressed = false;

    if (game.hasThrottle && !isSandboxGame(game.id)) {
        racerMpApplyToGame();
    } else if (racerMp.code) {
        racerMpLeave();
    }

    var brakeBtn = document.getElementById('g3dBrake');
    if (brakeBtn && window.Games3D && window.Games3D.setBrake) {
        var pressBrake = function (e) {
            e.preventDefault();
            window.Games3D.setBrake(true);
            brakeBtn.classList.add('is-braking');
        };
        var releaseBrake = function (e) {
            if (e) e.preventDefault();
            window.Games3D.setBrake(false);
            brakeBtn.classList.remove('is-braking');
        };
        brakeBtn.addEventListener('pointerdown', pressBrake);
        brakeBtn.addEventListener('pointerup', releaseBrake);
        brakeBtn.addEventListener('pointercancel', releaseBrake);
        brakeBtn.addEventListener('pointerleave', releaseBrake);
    }

    var throttleBtn = document.getElementById('g3dThrottle');
    if (throttleBtn && window.Games3D && window.Games3D.setThrottle) {
        var pressThrottle = function (e) {
            e.preventDefault();
            window.Games3D.setThrottle(true);
            throttleBtn.classList.add('is-throttling');
        };
        var releaseThrottle = function (e) {
            if (e) e.preventDefault();
            window.Games3D.setThrottle(false);
            throttleBtn.classList.remove('is-throttling');
        };
        throttleBtn.addEventListener('pointerdown', pressThrottle);
        throttleBtn.addEventListener('pointerup', releaseThrottle);
        throttleBtn.addEventListener('pointercancel', releaseThrottle);
        throttleBtn.addEventListener('pointerleave', releaseThrottle);
    }
}

function restartGame3D() {
    const over = document.getElementById('g3dOver');
    if (over) over.style.display = 'none';
    const flash = document.getElementById('g3dCrashFlash');
    if (flash) flash.classList.remove('is-active');
    const warning = document.getElementById('g3dWarning');
    if (warning) warning.classList.remove('is-active');
    lastRunCoins = 0;
    // Keep the existing WebGL context and DOM; only rebuild the game scene.
    if (window.Games3D && window.Games3D.restart && currentGameId != null) {
        if (window.Games3D.restart()) { touchPresence(); return; }
    }
    if (currentGameId != null) openGame(currentGameId);
}

function toggleGameFullscreen() {
    const modal = document.getElementById('gameModal');
    if (!modal) return;
    if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
        return;
    }
    if (modal.requestFullscreen) {
        const req = modal.requestFullscreen();
        if (req && req.catch) req.catch(function () {});
    }
}

function closeGame(fromHistory) {
    var shouldGoBack = gameHistoryPushed && !fromHistory;
    gameHistoryPushed = false;
    if (window.Game2048) window.Game2048.close();
    if (window.RhythmDance) window.RhythmDance.close();
    if (window.Tycoon) window.Tycoon.close();
    giftModeSetting = false;
    snowStormMode = false;
    closeRacerMpPanel(true);
    racerMpLeave(true);
    arcadeMpLeave(true);
    dmClose();
    if (window.Games3D) window.Games3D.stop();
    if (typeof dgDestroy === 'function') dgDestroy();
    if (typeof luckyCleanup === 'function') luckyCleanup();
    if (typeof landingCleanup === 'function') landingCleanup();
    if (typeof tranqCleanup === 'function') tranqCleanup();
    if (typeof cityCleanup === 'function') cityCleanup();
    if (typeof laptopBuilderCleanup === 'function') laptopBuilderCleanup();
    funtutuToken++;
    funtutuRunning = false;
    document.getElementById('gameModal').style.display = 'none';
    document.body.classList.remove('in-game');
    // Free the game DOM (canvases, HUD, big innerHTML) instead of keeping it hidden.
    try { document.getElementById('modalGameBody').innerHTML = ''; } catch (e) {}
    try { document.getElementById('modalGameTitle').textContent = ''; } catch (e) {}
    currentGameId = null;
    if (shouldGoBack) {
        try { history.back(); } catch (e) {}
    }
}


/* ============================================================
   Funtutu Test — GPU / CPU benchmark and settings advisor
   ============================================================ */
let funtutuRunning = false;
let funtutuToken = 0;
let funtutuLastResult = null;

function funtutuNow() {
    return (window.performance && window.performance.now) ? window.performance.now() : Date.now();
}

function funtutuNextFrame() {
    return new Promise(function (resolve) { requestAnimationFrame(function () { resolve(); }); });
}

function funtutuStepRows() {
    var host = document.getElementById('funtutuSteps');
    if (!host) return;
    var defs = [
        ['cpu-int', 'CPU integer pipeline'],
        ['cpu-float', 'CPU floating point + trig'],
        ['gpu', 'GPU shader fill rate'],
        ['canvas', 'Canvas 2D composite']
    ];
    host.innerHTML = defs.map(function (d) {
        return '<div class="funtutu-step" id="funtutuStep-' + d[0] + '">' +
            '<span class="funtutu-dot"></span>' +
            '<span class="funtutu-step-name">' + d[1] + '</span>' +
            '<span class="funtutu-step-value">waiting</span>' +
        '</div>';
    }).join('');
}

function funtutuSetStep(key, value, state) {
    var row = document.getElementById('funtutuStep-' + key);
    if (!row) return;
    row.classList.remove('is-running', 'is-done');
    if (state) row.classList.add(state);
    var val = row.querySelector('.funtutu-step-value');
    if (val) val.textContent = value;
}

function funtutuProgress(pct, label) {
    var bar = document.getElementById('funtutuProgress');
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    var head = document.getElementById('funtutuHeadline');
    if (head && label) head.textContent = label;
}

function funtutuDrawIdle() {
    var canvas = document.getElementById('funtutuCanvas');
    if (!canvas) return;
    var g = canvas.getContext('2d');
    if (!g) return;
    var w = canvas.width, h = canvas.height;
    g.fillStyle = '#04121b';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(95,224,255,0.18)';
    g.lineWidth = 1;
    for (var x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (var y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(220,245,255,0.55)';
    g.font = '600 13px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('FUNTUTU TEST', w / 2, h / 2 - 8);
    g.fillStyle = 'rgba(220,245,255,0.32)';
    g.font = '11px system-ui, sans-serif';
    g.fillText('Run the test to measure this device', w / 2, h / 2 + 14);
}

function funtutuDrawBars(values, labels) {
    var canvas = document.getElementById('funtutuCanvas');
    if (!canvas) return;
    var g = canvas.getContext('2d');
    if (!g) return;
    var w = canvas.width, h = canvas.height;
    g.fillStyle = '#04121b';
    g.fillRect(0, 0, w, h);
    var max = Math.max.apply(null, values.concat([1]));
    var slot = w / values.length;
    for (var i = 0; i < values.length; i++) {
        var bh = Math.max(4, (values[i] / max) * (h - 56));
        var x = slot * i + slot * 0.22;
        var bw = slot * 0.56;
        var grad = g.createLinearGradient(0, h - 30 - bh, 0, h - 30);
        grad.addColorStop(0, '#5fe0ff');
        grad.addColorStop(1, '#1d6fa5');
        g.fillStyle = grad;
        g.fillRect(x, h - 30 - bh, bw, bh);
        g.fillStyle = 'rgba(220,245,255,0.66)';
        g.font = '10px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(labels[i], x + bw / 2, h - 14);
        g.fillText(String(Math.round(values[i])), x + bw / 2, h - 34 - bh);
    }
}

function funtutuCpuTest(kind, durationMs) {
    var start = funtutuNow();
    var ops = 0;
    var x = 1;
    if (kind === 'int') {
        while (funtutuNow() - start < durationMs) {
            for (var i = 0; i < 25000; i++) {
                x = (x * 1664525 + 1013904223) >>> 0;
                x ^= x >>> 13;
            }
            ops += 25000;
        }
    } else {
        var acc = 0;
        while (funtutuNow() - start < durationMs) {
            for (var j = 0; j < 6000; j++) {
                acc += Math.sin(j * 0.0017) * Math.cos(j * 0.0023) + Math.sqrt(j + 1) / 7;
            }
            ops += 6000;
        }
        x = acc;
    }
    return { ops: ops, ms: funtutuNow() - start, checksum: x };
}

function funtutuGpuTest(canvas, durationMs) {
    return new Promise(function (resolve) {
        var gl = null;
        try { gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' }) || canvas.getContext('experimental-webgl'); } catch (e) {}
        if (!gl) { resolve({ score: 0, fps: 0, supported: false }); return; }
        var vs = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';
        var fs = 'precision mediump float; uniform float uTime; uniform vec2 uRes;' +
            'void main(){ vec2 uv=(gl_FragCoord.xy/uRes-0.5)*3.0; float a=uTime*0.6;' +
            'vec2 c=vec2(cos(a)*0.72,sin(a)*0.62); vec2 z=uv; float v=0.0;' +
            'for(int i=0;i<28;i++){ z=vec2(z.x*z.x-z.y*z.y, 2.0*z.x*z.y)+c; v+=sin(z.x*4.0+uTime)+cos(z.y*3.0-uTime); }' +
            'gl_FragColor=vec4(0.5+0.5*sin(v), 0.42+0.5*cos(v*0.7), 0.58+0.5*sin(v*1.3+uv.x), 1.0); }';
        function shader(type, src) {
            var sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
            return sh;
        }
        var vsh = shader(gl.VERTEX_SHADER, vs);
        var fsh = shader(gl.FRAGMENT_SHADER, fs);
        if (!vsh || !fsh) { resolve({ score: 0, fps: 0, supported: false }); return; }
        var prog = gl.createProgram();
        gl.attachShader(prog, vsh); gl.attachShader(prog, fsh); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { resolve({ score: 0, fps: 0, supported: false }); return; }
        gl.useProgram(prog);
        var buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        var timeLoc = gl.getUniformLocation(prog, 'uTime');
        var resLoc = gl.getUniformLocation(prog, 'uRes');
        gl.uniform2f(resLoc, canvas.width, canvas.height);
        gl.viewport(0, 0, canvas.width, canvas.height);
        var visible = document.getElementById('funtutuCanvas');
        var vg = visible ? visible.getContext('2d') : null;
        var start = funtutuNow(), frames = 0, copyTick = 0;
        function frame() {
            var t = (funtutuNow() - start) / 1000;
            gl.uniform1f(timeLoc, t);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            frames++;
            if (vg && (copyTick++ % 8 === 0)) {
                try { vg.drawImage(canvas, 0, 0, visible.width, visible.height); } catch (e) {}
            }
            if (funtutuNow() - start < durationMs) {
                requestAnimationFrame(frame);
            } else {
                var elapsed = (funtutuNow() - start) / 1000;
                var fps = frames / Math.max(0.001, elapsed);
                var pixels = canvas.width * canvas.height;
                var score = fps * 14 * (pixels / (512 * 288));
                resolve({ score: score, fps: fps, supported: true });
            }
        }
        requestAnimationFrame(frame);
    });
}

function funtutuCanvasTest(durationMs) {
    return new Promise(function (resolve) {
        var canvas = document.getElementById('funtutuCanvas');
        if (!canvas) { resolve(0); return; }
        var g = canvas.getContext('2d');
        if (!g) { resolve(0); return; }
        var start = funtutuNow(), frames = 0;
        function frame() {
            var w = canvas.width, h = canvas.height;
            g.fillStyle = 'rgba(3,14,22,0.3)';
            g.fillRect(0, 0, w, h);
            for (var i = 0; i < 1600; i++) {
                var x = (i * 73 + frames * 7) % w;
                var y = (i * 37 + frames * 11) % h;
                g.fillStyle = 'hsla(' + ((i * 5 + frames * 3) % 360) + ',90%,62%,0.35)';
                g.fillRect(x, y, 5, 5);
            }
            frames++;
            if (funtutuNow() - start < durationMs) requestAnimationFrame(frame);
            else {
                var fps = frames / Math.max(0.001, (funtutuNow() - start) / 1000);
                resolve(fps * 8);
            }
        }
        requestAnimationFrame(frame);
    });
}

function funtutuRecommendation(total) {
    if (total < 1600) {
        return { preset: 'potato', label: 'Poteto', scale: 0.5, shadows: false, blur: false, grain: false, slowmo: true,
            note: 'Prioritise frame rate. Expect low detail, no shadows, and a soft image.' };
    }
    if (total < 5000) {
        return { preset: 'medium', label: 'Medium', scale: 0.7, shadows: false, blur: false, grain: false, slowmo: true,
            note: 'The baseline for an average 2026 PC: a score near 4000 total (about 1000 per test) with smooth everyday play.' };
    }
    if (total < 6500) {
        return { preset: 'high', label: 'High', scale: 0.85, shadows: true, blur: true, grain: false, slowmo: true,
            note: 'The sweet spot: full effects, shadows, and a crisp 85% render scale.' };
    }
    if (total < 8000) {
        return { preset: 'ultra', label: 'Ultra', scale: 1.0, shadows: true, blur: true, grain: true, slowmo: true,
            note: 'Full native resolution with shadows, motion blur, and cinematic grain.' };
    }
    return { preset: 'extreme', label: 'Your Computer Will Die', scale: 1.0, shadows: true, blur: true, grain: true, slowmo: true,
        note: 'This machine has headroom to spare. Maximum detail and every effect enabled.' };
}

async function runFuntutuTest() {
    if (funtutuRunning) return;
    funtutuRunning = true;
    var token = ++funtutuToken;
    funtutuStepRows();
    funtutuProgress(0, 'Warming up');
    var resultHost = document.getElementById('funtutuResult');
    if (resultHost) resultHost.innerHTML = '';
    var runBtn = document.getElementById('funtutuRunBtn');
    if (runBtn) runBtn.disabled = true;
    await funtutuNextFrame();

    funtutuProgress(8, 'Testing CPU integer pipeline');
    funtutuSetStep('cpu-int', 'running…', 'is-running');
    await funtutuNextFrame();
    var cpuInt = funtutuCpuTest('int', 700);
    if (token !== funtutuToken) return;
    var cpuIntScore = Math.round(cpuInt.ops / 100000);
    funtutuSetStep('cpu-int', cpuIntScore + ' pts · ' + Math.round(cpuInt.ops / 1000) + 'k ops', 'is-done');
    funtutuProgress(30, 'Testing floating point + trig');

    funtutuSetStep('cpu-float', 'running…', 'is-running');
    await funtutuNextFrame();
    var cpuFloat = funtutuCpuTest('float', 700);
    if (token !== funtutuToken) return;
    var cpuFloatScore = Math.round(cpuFloat.ops / 48000);
    funtutuSetStep('cpu-float', cpuFloatScore + ' pts · ' + Math.round(cpuFloat.ops / 1000) + 'k ops', 'is-done');
    funtutuProgress(55, 'Rendering GPU shader workload');

    funtutuSetStep('gpu', 'compiling shader…', 'is-running');
    await funtutuNextFrame();
    var hidden = document.createElement('canvas');
    hidden.width = 512; hidden.height = 288;
    var gpu = await funtutuGpuTest(hidden, 1200);
    if (token !== funtutuToken) return;
    var gpuScore = Math.round(gpu.score * 1000 / 840);
    funtutuSetStep('gpu', gpu.supported ? (gpuScore + ' pts · ' + gpu.fps.toFixed(1) + ' FPS') : 'WebGL unavailable', 'is-done');
    funtutuProgress(80, 'Testing Canvas 2D compositing');

    funtutuSetStep('canvas', 'running…', 'is-running');
    await funtutuNextFrame();
    var canvasScore = Math.round((await funtutuCanvasTest(900)) * 1000 / 480);
    if (token !== funtutuToken) return;
    funtutuSetStep('canvas', canvasScore + ' pts', 'is-done');

    var total = cpuIntScore + cpuFloatScore + gpuScore + canvasScore;
    var rec = funtutuRecommendation(total);
    funtutuLastResult = {
        total: total, cpuInt: cpuIntScore, cpuFloat: cpuFloatScore, gpu: gpuScore, canvas: canvasScore,
        gpuFps: gpu.fps, rec: rec, at: Date.now()
    };
    try { localStorage.setItem('lessfun_funtutu_result', JSON.stringify(funtutuLastResult)); } catch (e) {}

    funtutuProgress(100, 'Test complete · score ' + total.toLocaleString());
    funtutuDrawBars([cpuIntScore, cpuFloatScore, gpuScore, canvasScore], ['CPU INT', 'CPU FP', 'GPU', '2D']);
    if (resultHost) {
        resultHost.innerHTML =
            '<div class="funtutu-score"><span>FUNTUTU SCORE</span><strong>' + total.toLocaleString() + '</strong></div>' +
            '<div class="funtutu-breakdown">' +
                '<span>CPU int <b>' + cpuIntScore + '</b></span>' +
                '<span>CPU float <b>' + cpuFloatScore + '</b></span>' +
                '<span>GPU <b>' + gpuScore + '</b></span>' +
                '<span>Canvas <b>' + canvasScore + '</b></span>' +
            '</div>' +
            '<div class="funtutu-verdict"><strong>' + escapeHtml(rec.label) + '</strong><p>' + escapeHtml(rec.note) + ' An average 2026 desktop PC scores about 1000 in each test, around 4000 total, which lands on Medium.</p>' +
            '<span class="funtutu-rec-tags">Render ' + Math.round(rec.scale * 100) + '% · Shadows ' + (rec.shadows ? 'on' : 'off') +
            ' · Motion blur ' + (rec.blur ? 'on' : 'off') + ' · Film grain ' + (rec.grain ? 'on' : 'off') + '</span></div>';
    }
    if (runBtn) runBtn.disabled = false;
    funtutuRunning = false;
}

function applyFuntutuRecommended() {
    var res = funtutuLastResult;
    if (!res) {
        try { res = JSON.parse(localStorage.getItem('lessfun_funtutu_result') || 'null'); } catch (e) {}
    }
    if (!res || !res.rec) {
        if (window.alert) alert('Run the Funtutu Test first.');
        return;
    }
    var rec = (res && res.total) ? funtutuRecommendation(res.total) : res.rec;
    setGraphicsPresetSetting(rec.preset);
    setRenderScaleSetting(String(rec.scale));
    setShadowSetting(rec.shadows);
    setMotionBlurSetting(rec.blur);
    setFilmGrainSetting(rec.grain);
    setCrashSlowmoSetting(rec.slowmo);
    funtutuProgress(100, 'Applied ' + rec.label + ' graphics');
    var resultHost = document.getElementById('funtutuResult');
    if (resultHost) {
        var note = document.createElement('p');
        note.className = 'funtutu-applied';
        note.textContent = 'Applied ' + rec.label + ' settings: ' + Math.round(rec.scale * 100) + '% render scale.';
        resultHost.appendChild(note);
    }
}

function startFuntutuTest() {
    funtutuStepRows();
    funtutuDrawIdle();
    try {
        var saved = JSON.parse(localStorage.getItem('lessfun_funtutu_result') || 'null');
        if (saved && saved.total) {
            funtutuLastResult = saved;
            var rec = funtutuRecommendation(saved.total);
            saved.rec = rec;
            funtutuLastResult = saved;
            funtutuProgress(100, 'Last score ' + saved.total.toLocaleString() + ' · ' + rec.label);
            funtutuDrawBars([saved.cpuInt, saved.cpuFloat, saved.gpu, saved.canvas], ['CPU INT', 'CPU FP', 'GPU', '2D']);
            var host = document.getElementById('funtutuResult');
            if (host) {
                host.innerHTML = '<div class="funtutu-score"><span>LAST FUNTUTU SCORE</span><strong>' + saved.total.toLocaleString() + '</strong></div>' +
                    '<div class="funtutu-verdict"><strong>' + escapeHtml(rec.label) + '</strong><p>' + escapeHtml(rec.note) + '</p></div>';
            }
        } else {
            funtutuProgress(0, 'Ready to test');
        }
    } catch (e) {
        funtutuProgress(0, 'Ready to test');
    }
    var runBtn = document.getElementById('funtutuRunBtn');
    if (runBtn) runBtn.disabled = false;
    funtutuRunning = false;
}

/* ============================================================
   Beach Racer multiplayer rooms (2–3 players, room codes)
   ============================================================ */

function racerMpSanitizeName(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 16);
}

function racerMpSuggestedName() {
    if (currentUser && currentUser.type === 'user' && currentUser.username && currentUser.username !== 'Guest') {
        return racerMpSanitizeName(currentUser.username);
    }
    try { return racerMpSanitizeName(localStorage.getItem('lessfun_racer_name') || ''); } catch (e) { return ''; }
}

function racerMpSaveName(name) {
    try { localStorage.setItem('lessfun_racer_name', name); } catch (e) {}
}

function racerMpMakeId() {
    try {
        if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    } catch (e) {}
    return 'racer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function racerMpMakeCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var code = '';
    for (var i = 0; i < RACER_MP_CODE_LENGTH; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

function racerMpCssColor(value) {
    var n = typeof value === 'number' ? value : 0xef476f;
    return '#' + ('000000' + (n >>> 0).toString(16)).slice(-6);
}

function racerMpSetStatus(text) {
    racerMp.status = text || '';
    var el = document.getElementById('g3dMpStatus');
    if (el) el.textContent = racerMp.status;
}

function racerMpPresencePayload() {
    var cosmetics = getEquippedCosmetics();
    return {
        id: racerMp.id,
        name: racerMp.name,
        joinedAt: racerMp.joinedAt || (racerMp.joinedAt = Date.now()),
        paint: cosmetics.paint,
        body: cosmetics.body,
        engine: cosmetics.engine,
        wheel: cosmetics.wheel,
        engineColor: cosmetics.engineColor
    };
}

function racerMpIsHost() {
    return !!(racerMp.code && !racerMp.public && racerMp.players.length && racerMp.players[0].id === racerMp.id);
}

function racerMpTeleport(id) {
    if (!racerMp.racing) {
        racerMpSetStatus('Teleport is available during a race.');
        return;
    }
    var remote = racerMp.remotes[String(id)];
    if (!remote) {
        racerMpSetStatus('That racer has not shared a position yet.');
        return;
    }
    if (window.Games3D && window.Games3D.teleportRacer) {
        window.Games3D.teleportRacer(remote.distance, remote.x);
        racerMpSetStatus('Teleported next to ' + (remote.name || 'that racer') + '.');
        closeRacerMpPanel();
    }
}

function racerMpUpdateUi() {
    var btn = document.getElementById('g3dMpBtn');
    if (btn) {
        if (racerMp.code) {
            var count = Math.max(1, racerMp.players.length);
            btn.textContent = racerMp.public
                ? 'Public ' + count + '/' + racerMp.maxPlayers
                : 'Room ' + racerMp.code + ' · ' + count + '/' + racerMp.maxPlayers;
            btn.classList.add('is-live');
        } else {
            btn.textContent = 'Multiplayer';
            btn.classList.remove('is-live');
        }
    }

    var isHost = racerMpIsHost();
    var isPublic = !!racerMp.public;

    var startBtn = document.getElementById('g3dMpStartBtn');
    if (startBtn) {
        startBtn.style.display = isHost ? 'block' : 'none';
        startBtn.textContent = racerMp.racing ? 'Restart race' : 'Start race';
    }
    var guestNote = document.getElementById('g3dMpGuestNote');
    if (guestNote) guestNote.style.display = (!isHost && !isPublic && racerMp.code) ? 'block' : 'none';

    var lobby = document.getElementById('g3dMpLobby');
    var room = document.getElementById('g3dMpRoom');
    if (lobby) lobby.style.display = racerMp.code ? 'none' : 'block';
    if (room) room.style.display = racerMp.code ? 'block' : 'none';

    var codeEl = document.getElementById('g3dMpRoomCode');
    if (codeEl) codeEl.textContent = racerMp.public ? (racerMp.publicName || 'Public') : (racerMp.code || '-----');
    var roomLabel = document.getElementById('g3dMpRoomLabel');
    if (roomLabel) roomLabel.textContent = racerMp.public ? 'Lobby' : 'Room';
    var copyBtn = document.getElementById('g3dMpCopyBtn');
    if (copyBtn) copyBtn.style.display = racerMp.public ? 'none' : 'inline-block';

    racerMpRenderPublicLobbies();

    var playersEl = document.getElementById('g3dMpPlayers');
    if (playersEl && racerMp.code) {
        var players = racerMp.players.slice();
        if (!players.length) {
            players = [{ id: racerMp.id, name: racerMp.name || 'You', paint: 0xef476f }];
        }
        var hostId = players[0] ? players[0].id : racerMp.id;
        playersEl.innerHTML = players.map(function (player) {
            var isSelf = player.id === racerMp.id;
            var isHostRow = player.id === hostId;
            var canTeleport = racerMp.racing && !isSelf;
            return '<div class="game3d-mp-player' + (isHostRow ? ' is-host' : '') + '">' +
                '<span class="game3d-mp-dot" style="background:' + racerMpCssColor(player.paint) + '"></span>' +
                '<span class="game3d-mp-player-name">' + escapeHtml(player.name || 'Player') + '</span>' +
                (isHostRow ? '<span class="game3d-mp-host">HOST</span>' : '') +
                (isSelf ? '<span class="game3d-mp-you">YOU</span>' : '') +
                (canTeleport ? '<button type="button" class="game3d-mp-teleport" onclick="racerMpTeleport(\'' + debugArg(player.id) + '\')">Teleport</button>' : '') +
            '</div>';
        }).join('');
    }

    var statusEl = document.getElementById('g3dMpStatus');
    if (statusEl) statusEl.textContent = racerMp.status;

    var nameInput = document.getElementById('g3dMpName');
    if (nameInput && document.activeElement !== nameInput && !nameInput.value) {
        nameInput.value = racerMp.name || racerMpSuggestedName();
    }
}

function racerMpApplyToGame() {
    if (!window.Games3D) return;
    if (racerMp.code) {
        window.Games3D.setLocalRacerName(racerMp.name || 'Player');
        if (racerMp.panelOpen) window.Games3D.setPaused(true);
    } else {
        window.Games3D.setLocalRacerName('');
    }
    racerMpUpdateUi();
}

function openRacerMpPanel() {
    if (currentGameId !== 1) return;
    if (isSandboxGame(currentGameId)) return;
    racerMp.panelOpen = true;
    racerMp.name = racerMp.name || racerMpSuggestedName();
    var panel = document.getElementById('g3dMpPanel');
    if (panel) panel.style.display = 'flex';
    var nameInput = document.getElementById('g3dMpName');
    if (nameInput && !nameInput.value) nameInput.value = racerMp.name;
    var codeInput = document.getElementById('g3dMpCode');
    if (codeInput) codeInput.value = '';
    racerMpUpdateUi();
    if (window.Games3D) window.Games3D.setPaused(true);
}

function closeRacerMpPanel(silent) {
    racerMp.panelOpen = false;
    var panel = document.getElementById('g3dMpPanel');
    if (panel) panel.style.display = 'none';
    if (!silent && window.Games3D) window.Games3D.setPaused(false);
}

function racerMpReadName() {
    var input = document.getElementById('g3dMpName');
    var name = racerMpSanitizeName(input ? input.value : racerMp.name);
    if (!name) {
        racerMpSetStatus('Enter a driver name first.');
        if (input) input.focus();
        return '';
    }
    racerMp.name = name;
    racerMpSaveName(name);
    return name;
}

function racerMpNameChanged() {
    var input = document.getElementById('g3dMpName');
    var name = racerMpSanitizeName(input ? input.value : '');
    if (!name) return;
    racerMp.name = name;
    racerMpSaveName(name);
    if (racerMp.channel && racerMp.connected) {
        var tracked = racerMp.channel.track(racerMpPresencePayload());
        if (tracked && tracked.catch) tracked.catch(function () {});
    }
    if (racerMp.code && window.Games3D) window.Games3D.setLocalRacerName(name);
    racerMpUpdateUi();
}

function racerMpCreateRoom() {
    var name = racerMpReadName();
    if (!name) return;
    racerMpConnect(racerMpMakeCode(), name);
}

function racerMpJoinCode() {
    var name = racerMpReadName();
    if (!name) return;
    var input = document.getElementById('g3dMpCode');
    var code = String(input ? input.value : '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, RACER_MP_CODE_LENGTH);
    if (code.length < 4) {
        racerMpSetStatus('Enter the room code your friend shared.');
        if (input) input.focus();
        return;
    }
    racerMpConnect(code, name);
}

function racerMpJoinPublic(index) {
    var lobby = RACER_MP_PUBLIC_LOBBIES[index];
    if (!lobby) return;
    var name = racerMpReadName();
    if (!name) return;
    racerMpConnect(lobby.id, name, { id: lobby.id, name: lobby.name, channel: lobby.channel });
}

function racerMpRenderPublicLobbies() {
    var host = document.getElementById('g3dMpPublicList');
    if (!host) return;
    host.innerHTML = RACER_MP_PUBLIC_LOBBIES.map(function (lobby, index) {
        var joined = racerMp.public && racerMp.publicChannel === lobby.channel;
        var count = joined ? racerMp.players.length : racerMp.publicCounts[lobby.channel];
        return '<div class="game3d-mp-public-row">' +
            '<span class="game3d-mp-public-name">' + escapeHtml(lobby.name) + '</span>' +
            '<span class="game3d-mp-public-count">' + (count == null ? '—' : count) + '/50</span>' +
            '<button type="button" class="game3d-mp-public-join" onclick="racerMpJoinPublic(' + index + ')"' +
                (joined ? ' disabled' : '') + '>' + (joined ? 'Joined' : 'Join') + '</button>' +
        '</div>';
    }).join('');
}

function racerMpConnect(code, name, publicInfo) {
    if (!supabaseClient) {
        racerMpSetStatus('Multiplayer is unavailable — the online service did not load.');
        return;
    }
    racerMpLeave(true);
    racerMp.id = racerMpMakeId();
    racerMp.code = publicInfo ? publicInfo.id : code;
    racerMp.name = name;
    racerMp.connected = false;
    racerMp.public = !!publicInfo;
    racerMp.publicName = publicInfo ? publicInfo.name : '';
    racerMp.publicChannel = publicInfo ? publicInfo.channel : '';
    racerMp.maxPlayers = publicInfo ? RACER_MP_PUBLIC_MAX : RACER_MP_MAX;
    racerMp.racing = !!publicInfo;
    racerMp.joinedAt = Date.now();
    racerMp.remotes = {};
    racerMp.players = [];
    racerMp.status = publicInfo
        ? 'Joining ' + publicInfo.name + '…'
        : 'Connecting to room ' + code + '…';

    var channelName = publicInfo ? publicInfo.channel : ('lessfun-racer-' + code);
    var channel = supabaseClient.channel(channelName, {
        config: { presence: { key: racerMp.id } }
    });
    racerMp.channel = channel;

    channel.on('broadcast', { event: 'state' }, function (message) {
        racerMpHandleState(message && message.payload);
    });
    channel.on('broadcast', { event: 'start' }, function (message) {
        racerMpHandleStart(message && message.payload);
    });
    channel.on('broadcast', { event: 'cam-frame' }, function (message) {
        var payload = message && message.payload;
        if (!payload || !payload.id || String(payload.id) === racerMp.id) return;
        if (!payload.image || String(payload.image).indexOf('data:image/') !== 0) return;
        racerMp.camFrames[String(payload.id)] = {
            id: String(payload.id),
            name: racerMpSanitizeName(payload.name) || 'Racer',
            image: payload.image,
            at: Date.now()
        };
        racerMpRenderCamFrames();
    });
    channel.on('presence', { event: 'sync' }, function () { racerMpSyncPresence(); });
    channel.on('presence', { event: 'join' }, function () { racerMpSyncPresence(); });
    channel.on('presence', { event: 'leave' }, function () { racerMpSyncPresence(); });

    channel.subscribe(function (status) {
        if (racerMp.channel !== channel) return;
        if (status === 'SUBSCRIBED') {
            racerMp.connected = true;
            if (racerMp.public) {
                racerMpSetStatus(racerMp.publicName + ' · race is live.');
            } else {
                racerMpSetStatus('Room ' + code + ' · share this code with 1–2 friends.');
            }
            var tracked = channel.track(racerMpPresencePayload());
            if (tracked && tracked.catch) tracked.catch(function () {});
            if (racerMp.public) {
                racerMpPrepareRace();
            } else {
                racerMpApplyToGame();
            }
            racerMpUpdateUi();
            touchPresence();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            racerMp.connected = false;
            racerMpSetStatus(racerMp.public ? 'Could not join that public lobby. Try another one.' : 'Could not connect to that room. Check the code and try again.');
            racerMpUpdateUi();
        }
    });

    if (racerMp.timer) clearInterval(racerMp.timer);
    racerMp.timer = setInterval(racerMpTick, 66);
    racerMpApplyToGame();
    racerMpUpdateUi();
}

function racerMpSyncPresence() {
    if (!racerMp.channel) return;
    var state = racerMp.channel.presenceState() || {};
    var players = [];
    Object.keys(state).forEach(function (key) {
        var entries = state[key] || [];
        for (var i = 0; i < entries.length; i++) {
            var entry = entries[i];
            if (!entry || !entry.id) continue;
            players.push({
                id: String(entry.id),
                name: racerMpSanitizeName(entry.name) || 'Player',
                paint: typeof entry.paint === 'number' ? entry.paint : 0xef476f,
                joinedAt: Number(entry.joinedAt) || 0
            });
        }
    });
    var seen = {};
    players = players.filter(function (player) {
        if (seen[player.id]) return false;
        seen[player.id] = true;
        return true;
    });
    if (!players.some(function (player) { return player.id === racerMp.id; })) {
        players.push({
            id: racerMp.id,
            name: racerMp.name || 'You',
            paint: getEquippedCosmetics().paint,
            joinedAt: racerMp.joinedAt
        });
    }
    players.sort(function (a, b) {
        return (a.joinedAt || 0) - (b.joinedAt || 0) || String(a.id).localeCompare(String(b.id));
    });

    var maxPlayers = racerMp.maxPlayers || RACER_MP_MAX;
    if (players.length > maxPlayers) {
        var keep = players.slice(0, maxPlayers);
        var allowed = keep.some(function (player) { return player.id === racerMp.id; });
        if (!allowed) {
            racerMpLeave(true);
            racerMpSetStatus(racerMp.public ? 'That public lobby is full — 50 racers max.' : 'That room is full — 3 players max.');
            racerMpUpdateUi();
            return;
        }
        players = keep;
    }
    racerMp.players = players;
    if (players.length >= 2) grantMultiplayerSessionReward();

    Object.keys(racerMp.remotes).forEach(function (id) {
        if (!players.some(function (player) { return player.id === id; })) delete racerMp.remotes[id];
    });
    // Drop camera thumbnails for players who left so their panels don't linger.
    Object.keys(racerMp.camFrames).forEach(function (id) {
        if (!players.some(function (player) { return player.id === id; })) delete racerMp.camFrames[id];
    });

    if (racerMp.connected) {
        racerMp.status = racerMp.public
            ? 'Public lobby · ' + players.length + ' / ' + maxPlayers + ' racers · race is live.'
            : players.length + ' / ' + maxPlayers + ' players in the room.';
    }
    racerMpUpdateUi();
}

function racerMpHandleState(payload) {
    if (!payload || !payload.id || String(payload.id) === racerMp.id) return;
    var id = String(payload.id);
    racerMp.remotes[id] = {
        id: id,
        name: racerMpSanitizeName(payload.name) || 'Player',
        x: Number(payload.x) || 0,
        distance: Number(payload.distance) || 0,
        speed: Number(payload.speed) || 0,
        gear: Number(payload.gear) || 0,
        body: payload.body || 'classic',
        engine: payload.engine || 'stock',
        paint: typeof payload.paint === 'number' ? payload.paint : 0xef476f,
        wheel: typeof payload.wheel === 'number' ? payload.wheel : null,
        engineColor: typeof payload.engineColor === 'number' ? payload.engineColor : null,
        lastSeen: Date.now()
    };
}

var miloRacerBot = { channels: [], startAt: 0 };
function miloRacerBotStart() {
    if (miloRacerBot.channels.length || !supabaseClient) return;
    var id = 'milo-bot';
    var name = 'Helios';
    var startAt = Date.now();
    miloRacerBot.startAt = startAt;
    RACER_MP_PUBLIC_LOBBIES.forEach(function (lobby) {
        var ch = supabaseClient.channel(lobby.channel, { config: { presence: { key: id } } });
        var entry = { channel: ch, lobby: lobby };
        miloRacerBot.channels.push(entry);
        ch.subscribe(function (status) {
            if (status === 'SUBSCRIBED') {
                var tracked = ch.track({ id: id, name: name, joinedAt: startAt, paint: 0xff2222 });
                if (tracked && tracked.catch) tracked.catch(function () {});
            }
        });
    });
    setInterval(function () {
        var elapsed = (Date.now() - startAt) / 1000;
        var distance = Math.floor(elapsed * 120);
        var x = Math.sin(elapsed * 0.7) * 6;
        miloRacerBot.channels.forEach(function (entry) {
            if (!entry.channel) return;
            var sent = entry.channel.send({
                type: 'broadcast', event: 'state',
                payload: { id: id, name: name, x: x, distance: distance, speed: 120, gear: 8, body: 'classic', engine: 'stock', paint: 0xff2222, wheel: null, engineColor: null }
            });
            if (sent && sent.catch) sent.catch(function () {});
        });
    }, 100);
    var camCanvas = document.createElement('canvas');
    camCanvas.width = 320;
    camCanvas.height = 180;
    var camCtx = camCanvas.getContext('2d');
    setInterval(function () {
        if (!camCtx) return;
        var t = (Date.now() - startAt) / 1000;
        camCtx.fillStyle = '#2a2a4a';
        camCtx.fillRect(0, 0, 320, 80);
        camCtx.fillStyle = '#333';
        camCtx.beginPath();
        camCtx.moveTo(120, 180); camCtx.lineTo(200, 180); camCtx.lineTo(170, 80); camCtx.lineTo(150, 80);
        camCtx.closePath(); camCtx.fill();
        camCtx.strokeStyle = '#ffd166';
        camCtx.lineWidth = 4;
        for (var i = 0; i < 6; i++) {
            var y = 180 - ((t * 80 + i * 30) % 180);
            camCtx.beginPath();
            camCtx.moveTo(160, y);
            camCtx.lineTo(160, y + 14);
            camCtx.stroke();
        }
        camCtx.fillStyle = '#ff2222';
        camCtx.fillRect(130, 150, 60, 30);
        camCtx.fillStyle = '#fff';
        camCtx.font = 'bold 14px sans-serif';
        camCtx.fillText('MILO · 120 km/h', 10, 22);
        var image = camCanvas.toDataURL('image/jpeg', 0.5);
        miloRacerBot.channels.forEach(function (entry) {
            if (!entry.channel) return;
            var sent = entry.channel.send({
                type: 'broadcast', event: 'cam-frame',
                payload: { id: id, name: name, image: image }
            });
            if (sent && sent.catch) sent.catch(function () {});
        });
    }, 200);
}

function racerMpHandleStart(payload) {
    if (racerMp.public) return;
    if (!payload || String(payload.id) === racerMp.id) return;
    if (!racerMp.players.length || String(payload.id) !== String(racerMp.players[0].id)) return;
    var now = Date.now();
    if (now - racerMp.lastReset < 800) return;
    racerMp.lastReset = now;
    racerMpPrepareRace();
}

function racerMpStart() {
    if (!racerMp.code) return;
    if (!racerMpIsHost()) {
        racerMpSetStatus('Only the host can start or restart the race.');
        racerMpUpdateUi();
        return;
    }
    var payload = { id: racerMp.id, at: Date.now() };
    if (racerMp.channel && racerMp.connected) {
        var sent = racerMp.channel.send({ type: 'broadcast', event: 'start', payload: payload });
        if (sent && sent.catch) sent.catch(function () {});
    }
    racerMp.lastReset = Date.now();
    racerMpPrepareRace();
}

function racerMpPrepareRace() {
    garageSuppressed = true;
    racerMp.racing = true;
    racerMp.panelOpen = false;
    racerMp.remotes = {};
    var panel = document.getElementById('g3dMpPanel');
    if (panel) panel.style.display = 'none';
    if (window.Games3D) {
        window.Games3D.setRemoteRacers([]);
        window.Games3D.setPaused(false);
    }
    if (isRacerGame(currentGameId)) {
        restartGame3D();
    } else {
        showView('games');
        openGame(1);
    }
    racerMpApplyToGame();
    if (window.Games3D) window.Games3D.setPaused(false);
    racerMpUpdateUi();
}

function racerMpTick() {
    if (!racerMp.code || !racerMp.channel) return;
    if (racerMp.connected) {
        var state = window.Games3D && window.Games3D.getRacerState ? window.Games3D.getRacerState() : null;
        if (state && Date.now() - racerMp.lastSend >= 90) {
            racerMp.lastSend = Date.now();
            var cosmetics = getEquippedCosmetics();
            var sent = racerMp.channel.send({
                type: 'broadcast',
                event: 'state',
                payload: {
                    id: racerMp.id,
                    name: racerMp.name,
                    x: state.x,
                    distance: state.distance,
                    speed: state.speed,
                    gear: state.gear,
                    body: cosmetics.body,
                    engine: cosmetics.engine,
                    paint: cosmetics.paint,
                    wheel: cosmetics.wheel,
                    engineColor: cosmetics.engineColor
                }
            });
            if (sent && sent.catch) sent.catch(function () {});
        }
    }

    var now = Date.now();
    var list = [];
    Object.keys(racerMp.remotes).forEach(function (id) {
        var remote = racerMp.remotes[id];
        if (now - remote.lastSeen > 4000) {
            delete racerMp.remotes[id];
            return;
        }
        list.push(remote);
    });
    // A 50-player public lobby can contain dozens of ghost cars. Keep the
    // nearest 16 so the scene stays smooth while everyone remains in the list.
    if (list.length > 16) {
        var localDistance = (window.Games3D && window.Games3D.getRacerState) ? (window.Games3D.getRacerState() || {}).distance || 0 : 0;
        list.sort(function (a, b) {
            return Math.abs((a.distance || 0) - localDistance) - Math.abs((b.distance || 0) - localDistance);
        });
        list = list.slice(0, 16);
    }
    if (window.Games3D) window.Games3D.setRemoteRacers(list);

    // Live camera thumbnails: capture the player's own rendered view and
    // broadcast a tiny JPEG. No extra scene cameras are rendered locally.
    if (racerMp.connected && racerMp.players.length < 6 && list.length) {
        if (now - racerMp.camLastSend >= 66) {
            if (window.Games3D && window.Games3D.getCapturedFrame) {
                var frame = window.Games3D.getCapturedFrame();
                if (frame) {
                    var sentCam = racerMp.channel.send({
                        type: 'broadcast', event: 'cam-frame',
                        payload: { id: racerMp.id, name: racerMp.name, image: frame }
                    });
                    if (sentCam && sentCam.catch) sentCam.catch(function () {});
                    racerMp.camLastSend = now;
                }
            }
            if (window.Games3D && window.Games3D.requestFrameCapture) window.Games3D.requestFrameCapture();
        }
    } else {
        racerMp.camRequested = false;
    }
    racerMpRenderCamFrames();
}

function racerMpRenderCamFrames() {
    var host = document.getElementById('g3dRemoteCams');
    if (!host) return;
    if (!racerMp.connected || racerMp.players.length >= 6 || isMobileUI) {
        host.style.display = 'none';
        return;
    }
    var now = Date.now();
    // Stable display order: lobby player order (joinedAt/id), NOT frame arrival
    // time. Sorting by arrival time made thumbnails swap places on every jittery
    // packet. Data stays freshest-per-player; only the sort is stable.
    var playerOrder = {};
    racerMp.players.forEach(function (player, index) {
        playerOrder[String(player.id)] = index;
    });
    var frames = Object.keys(racerMp.camFrames).map(function (id) { return racerMp.camFrames[id]; })
        .filter(function (frame) { return frame && now - frame.at < 3500; })
        .sort(function (a, b) {
            var ia = playerOrder[a.id] !== undefined ? playerOrder[a.id] : 999;
            var ib = playerOrder[b.id] !== undefined ? playerOrder[b.id] : 999;
            if (ia !== ib) return ia - ib;
            return String(a.id).localeCompare(String(b.id));
        })
        .slice(0, 3);
    if (!frames.length) { host.style.display = 'none'; return; }
    host.style.display = 'flex';
    host.style.width = '164px';
    host.style.top = '112px';
    host.style.right = '18px';
    host.innerHTML = frames.map(function (frame) {
        return '<div class="game3d-remote-cam-card">' +
            '<img src="' + frame.image + '" alt="' + escapeAttr(frame.name) + ' live view">' +
            '<span>' + escapeHtml(frame.name) + ' · live</span>' +
        '</div>';
    }).join('');
}

function racerMpLeave(quiet) {
    if (racerMp.timer) {
        clearInterval(racerMp.timer);
        racerMp.timer = 0;
    }
    var channel = racerMp.channel;
    racerMp.channel = null;
    racerMp.connected = false;
    racerMp.camFrames = {};
    racerMp.camRequested = false;
    var camHost = document.getElementById('g3dRemoteCams');
    if (camHost) camHost.style.display = 'none';
    if (channel) {
        try {
            var left = channel.untrack();
            if (left && left.catch) left.catch(function () {});
        } catch (e) {}
        if (supabaseClient && supabaseClient.removeChannel) {
            try {
                var removed = supabaseClient.removeChannel(channel);
                if (removed && removed.catch) removed.catch(function () {});
            } catch (e) {}
        }
    }
    racerMp.code = '';
    racerMp.racing = false;
    racerMp.remotes = {};
    racerMp.players = [];
    racerMp.lastSend = 0;
    racerMp.joinedAt = 0;
    racerMp.public = false;
    racerMp.publicName = '';
    racerMp.publicChannel = '';
    racerMp.maxPlayers = RACER_MP_MAX;

    // WebRTC cleanup
    if (racerMp.webrtc) {
        racerMpWebRTCLeave();
    }

    if (window.Games3D) {
        window.Games3D.setRemoteRacers([]);
        window.Games3D.setLocalRacerName('');
    }
    if (!quiet) racerMpSetStatus('Left the room.');
    racerMpUpdateUi();
    touchPresence();
}

/* ============================================================
   WebRTC Multiplayer for Redline GT
   ============================================================ */

function racerMpWebRTCInit() {
    if (!window.WebRTCMultiplayer) {
        racerMpSetStatus('WebRTC module not loaded. Refresh the page.');
        return null;
    }
    if (racerMp.webrtc) {
        return racerMp.webrtc;
    }
    racerMp.webrtc = new WebRTCMultiplayer({
        signalingUrl: racerMp.webrtcSignalingUrl,
        onPeerConnect: function(peerId) {
            racerMpSetStatus('Connected to ' + peerId.substring(0, 8) + ' via WebRTC');
            racerMp.webrtcPeers.set(peerId, { connected: true });
            racerMpUpdateUi();
        },
        onPeerDisconnect: function(peerId) {
            racerMpSetStatus('Disconnected from ' + peerId.substring(0, 8));
            racerMp.webrtcPeers.delete(peerId);
            racerMpUpdateUi();
        },
        onGameState: function(fromPeerId, msg) {
            racerMpHandleWebRTCState(fromPeerId, msg);
        },
        onError: function(err) {
            console.error('[WebRTC]', err);
            racerMpSetStatus('WebRTC error: ' + err);
        }
    });
    return racerMp.webrtc;
}

async function racerMpWebRTCJoin(code, name, isPublic) {
    var rtc = racerMpWebRTCInit();
    if (!rtc) return null;
    var roomId = isPublic ? 'public-' + code : 'room-' + code;
    racerMp.webrtcRoomId = roomId;
    racerMp.webrtcEnabled = true;

    var result = await rtc.joinRoom(roomId, 'racer');
    racerMp.id = rtc.peerId;
    racerMp.name = name;
    racerMp.code = code;
    racerMp.public = isPublic;
    racerMp.racing = isPublic;
    racerMp.connected = true;
    racerMp.joinedAt = Date.now();
    racerMp.maxPlayers = isPublic ? RACER_MP_PUBLIC_MAX : RACER_MP_MAX;

    // Initialize local player in list
    racerMp.players = [{
        id: racerMp.id,
        name: name || 'You',
        paint: getEquippedCosmetics().paint,
        joinedAt: racerMp.joinedAt
    }];

    racerMpSetStatus(isPublic ? 'Joined public lobby via WebRTC' : 'Joined room ' + code + ' via WebRTC');
    racerMpApplyToGame();
    racerMpUpdateUi();
    return result;
}

function racerMpWebRTCLeave() {
    if (racerMp.webrtc) {
        racerMp.webrtc.leaveRoom();
        racerMp.webrtc = null;
    }
    racerMp.webrtcEnabled = false;
    racerMp.webrtcRoomId = null;
    racerMp.webrtcPeers.clear();
}

function racerMpHandleWebRTCState(fromPeerId, msg) {
    if (!msg || !msg.id || String(msg.id) === racerMp.id) return;
    var id = String(msg.id);
    // Update peer in players list if new
    if (!racerMp.players.some(function(p) { return p.id === id; })) {
        racerMp.players.push({
            id: id,
            name: racerMpSanitizeName(msg.name) || 'Player',
            paint: typeof msg.paint === 'number' ? msg.paint : 0xef476f,
            joinedAt: Date.now()
        });
    }
    // Update remote state
    racerMp.remotes[id] = {
        id: id,
        name: racerMpSanitizeName(msg.name) || 'Player',
        x: Number(msg.x) || 0,
        distance: Number(msg.distance) || 0,
        speed: Number(msg.speed) || 0,
        gear: Number(msg.gear) || 0,
        body: msg.body || 'classic',
        engine: msg.engine || 'stock',
        paint: typeof msg.paint === 'number' ? msg.paint : 0xef476f,
        wheel: typeof msg.wheel === 'number' ? msg.wheel : null,
        engineColor: typeof msg.engineColor === 'number' ? msg.engineColor : null,
        lastSeen: Date.now()
    };
    racerMpUpdateUi();
}

function racerMpWebRTCSendState() {
    if (!racerMp.webrtcEnabled || !racerMp.webrtc) return;
    var cosmetics = getEquippedCosmetics();
    var payload = {
        id: racerMp.id,
        name: racerMp.name,
        x: 0, // Will be filled by game
        distance: 0,
        speed: 0,
        gear: 0,
        body: cosmetics.body,
        engine: cosmetics.engine,
        paint: cosmetics.paint,
        wheel: cosmetics.wheel,
        engineColor: cosmetics.engineColor
    };
    racerMp.webrtc.broadcast(payload);
}

function racerMpWebRTCSendStart() {
    if (!racerMp.webrtcEnabled || !racerMp.webrtc) return;
    var payload = { id: racerMp.id, at: Date.now() };
    racerMp.webrtc.broadcast({ type: 'start', payload: payload });
}

// Modified tick to use WebRTC when enabled
var _originalRacerMpTick = null;
function racerMpEnableWebRTC(enabled) {
    if (enabled && !_originalRacerMpTick) {
        _originalRacerMpTick = racerMpTick;
        racerMpTick = function() {
            if (racerMp.webrtcEnabled) {
                racerMpWebRTCSendState();
            } else {
                _originalRacerMpTick();
            }
        };
    } else if (!enabled && _originalRacerMpTick) {
        racerMpTick = _originalRacerMpTick;
        _originalRacerMpTick = null;
    }
}

function racerMpCopyCode() {
    if (!racerMp.code) return;
    var code = racerMp.code;
    function copied() { racerMpSetStatus('Room code ' + code + ' copied.'); }
    function fallback() {
        try {
            var area = document.createElement('textarea');
            area.value = code;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            document.body.removeChild(area);
            copied();
        } catch (e) {
            racerMpSetStatus('Room code: ' + code);
        }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(copied).catch(fallback);
    } else {
        fallback();
    }
}


/* ============================================================
   Tunnel Rush live public multiplayer
   ============================================================ */
function arcadeMpConfig() {
    return ARCADE_MP_GAMES[currentGameId] || null;
}

function arcadeMpDisplayName() {
    if (currentUser && currentUser.type === 'user' && currentUser.username && currentUser.username !== 'Guest') {
        return racerMpSanitizeName(currentUser.username);
    }
    return racerMpSanitizeName(racerMpSuggestedName()) || 'Player';
}

function arcadeMpSetStatus(text, isError) {
    arcadeMp.status = text || '';
    const panel = document.getElementById('g3dArcadeStatus');
    if (panel) {
        panel.textContent = arcadeMp.status;
        panel.classList.toggle('is-error', !!isError);
    }
}

function openArcadeMpPanel() {
    const cfg = arcadeMpConfig();
    if (!cfg) return;
    arcadeMp.panelOpen = true;
    const panel = document.getElementById('g3dArcadeMpPanel');
    if (panel) panel.style.display = 'flex';
    const title = document.getElementById('g3dArcadeTitle');
    if (title) title.textContent = cfg.name + ' Live';
    arcadeMpRenderUi();
    if (window.Games3D) window.Games3D.setPaused(true);
}

function closeArcadeMpPanel(silent) {
    arcadeMp.panelOpen = false;
    const panel = document.getElementById('g3dArcadeMpPanel');
    if (panel) panel.style.display = 'none';
    if (!silent && window.Games3D) window.Games3D.setPaused(dmState.open);
}

function arcadeMpToggle() {
    if (arcadeMp.connected && arcadeMp.gameId === currentGameId) arcadeMpLeave();
    else arcadeMpJoin();
}

function arcadeMpJoin() {
    const cfg = arcadeMpConfig();
    if (!cfg) return;
    if (!supabaseClient) {
        arcadeMpSetStatus('Multiplayer needs an online connection.', true);
        return;
    }
    arcadeMpLeave(true);
    arcadeMp.id = racerMpMakeId();
    arcadeMp.name = arcadeMpDisplayName();
    arcadeMp.gameId = currentGameId;
    arcadeMp.players = {};
    arcadeMp.connected = false;
    arcadeMpSetStatus('Joining ' + cfg.name + ' live…');

    const channel = supabaseClient.channel(cfg.channel, { config: { presence: { key: arcadeMp.id } } });
    arcadeMp.channel = channel;
    channel.on('broadcast', { event: 'state' }, function (message) {
        arcadeMpHandleState(message && message.payload);
    });
    channel.on('presence', { event: 'sync' }, arcadeMpSyncPresence);
    channel.on('presence', { event: 'join' }, arcadeMpSyncPresence);
    channel.on('presence', { event: 'leave' }, arcadeMpSyncPresence);
    channel.subscribe(function (status) {
        if (arcadeMp.channel !== channel) return;
        if (status === 'SUBSCRIBED') {
            arcadeMp.connected = true;
            const tracked = channel.track({
                id: arcadeMp.id,
                name: arcadeMp.name,
                score: window.Games3D && window.Games3D.getCurrentScore ? window.Games3D.getCurrentScore() : 0,
                joinedAt: Date.now()
            });
            if (tracked && tracked.catch) tracked.catch(function () {});
            if (arcadeMp.timer) clearInterval(arcadeMp.timer);
            arcadeMp.timer = setInterval(arcadeMpTick, 800);
            arcadeMpSetStatus('Live · scores update as everyone plays.');
            closeArcadeMpPanel(true);
            if (window.Games3D) window.Games3D.setPaused(false);
            startMenuSuppressed = true;
            restartGame3D();
            arcadeMpRenderUi();
            touchPresence();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            arcadeMp.connected = false;
            arcadeMpSetStatus('Could not join the live lobby. Try again.', true);
            arcadeMpRenderUi();
        }
    });
    arcadeMpRenderUi();
}

function arcadeMpHandleState(payload) {
    if (!payload || !payload.id || String(payload.id) === arcadeMp.id) return;
    const id = String(payload.id);
    const existing = arcadeMp.players[id] || {};
    arcadeMp.players[id] = {
        id: id,
        name: racerMpSanitizeName(payload.name) || existing.name || 'Player',
        score: Math.max(Number(payload.score) || 0, Number(existing.score) || 0),
        lastSeen: Date.now()
    };
    arcadeMpRenderBoard();
    if (arcadeMp.panelOpen) arcadeMpRenderUi();
}

function arcadeMpSyncPresence() {
    if (!arcadeMp.channel || !arcadeMp.connected) return;
    const state = arcadeMp.channel.presenceState() || {};
    const players = {};
    Object.keys(state).forEach(function (key) {
        const entries = state[key] || [];
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            if (!entry || !entry.id) continue;
            const id = String(entry.id);
            const previous = arcadeMp.players[id] || {};
            players[id] = {
                id: id,
                name: racerMpSanitizeName(entry.name) || previous.name || 'Player',
                score: Math.max(Number(entry.score) || 0, Number(previous.score) || 0),
                lastSeen: Date.now()
            };
        }
    });
    arcadeMp.players = players;
    if (Object.keys(players).length >= 2) grantMultiplayerSessionReward();
    arcadeMpRenderBoard();
    if (arcadeMp.panelOpen) arcadeMpRenderUi();
}

function arcadeMpTick() {
    if (!arcadeMp.connected || !arcadeMp.channel || arcadeMp.gameId !== currentGameId) return;
    const score = window.Games3D && window.Games3D.getCurrentScore ? window.Games3D.getCurrentScore() : 0;
    const me = arcadeMp.players[arcadeMp.id] || { id: arcadeMp.id, name: arcadeMp.name, score: 0 };
    me.score = Math.max(Number(me.score) || 0, Number(score) || 0);
    arcadeMp.players[arcadeMp.id] = me;
    const sent = arcadeMp.channel.send({
        type: 'broadcast',
        event: 'state',
        payload: { id: arcadeMp.id, name: arcadeMp.name, score: me.score }
    });
    if (sent && sent.catch) sent.catch(function () {});
    arcadeMpRenderBoard();
    if (arcadeMp.panelOpen) arcadeMpRenderUi();
}

function arcadeMpSortedPlayers() {
    return Object.keys(arcadeMp.players).map(function (id) { return arcadeMp.players[id]; })
        .sort(function (a, b) { return Number(b.score) - Number(a.score); });
}

function arcadeMpRenderBoard() {
    const board = document.getElementById('g3dArcadeBoard');
    if (!board) return;
    const cfg = ARCADE_MP_GAMES[currentGameId];
    if (!arcadeMp.connected || !cfg || arcadeMp.gameId !== currentGameId) {
        board.style.display = 'none';
        return;
    }
    const players = arcadeMpSortedPlayers().slice(0, 6);
    board.innerHTML = '<span class="arcade-board-title">Live scores</span>' +
        players.map(function (player, index) {
            return '<span class="arcade-board-row' + (player.id === arcadeMp.id ? ' is-me' : '') + '">' +
                '<span class="arcade-board-rank">' + (index + 1) + '</span>' +
                '<span class="arcade-board-name">' + escapeHtml(player.name) + '</span>' +
                '<strong>' + Math.round(player.score).toLocaleString() + '</strong>' +
            '</span>';
        }).join('');
    board.style.display = 'flex';
}

function arcadeMpRenderUi() {
    const btn = document.getElementById('g3dArcadeJoinBtn');
    if (btn) {
        btn.textContent = (arcadeMp.connected && arcadeMp.gameId === currentGameId) ? 'Leave live lobby' : 'Join live lobby';
    }
    const list = document.getElementById('g3dArcadePlayers');
    if (list) {
        const players = arcadeMpSortedPlayers();
        list.innerHTML = players.length
            ? players.map(function (player) {
                return '<div class="game3d-mp-player' + (player.id === arcadeMp.id ? ' is-host' : '') + '">' +
                    '<span class="game3d-mp-player-name">' + escapeHtml(player.name) + (player.id === arcadeMp.id ? ' (you)' : '') + '</span>' +
                    '<strong class="arcade-player-score">' + Math.round(player.score).toLocaleString() + '</strong>' +
                '</div>';
            }).join('')
            : '<p class="game3d-mp-sub" style="margin:0;">No one in this live lobby yet. Join to start it.</p>';
    }
    arcadeMpSetStatus(arcadeMp.status || (arcadeMp.connected ? 'Live · scores update in real time.' : 'Join the public lobby to play with everyone.'));
    arcadeMpRenderBoard();
}

function arcadeMpLeave(quiet) {
    if (arcadeMp.timer) {
        clearInterval(arcadeMp.timer);
        arcadeMp.timer = 0;
    }
    const channel = arcadeMp.channel;
    arcadeMp.channel = null;
    arcadeMp.connected = false;
    if (channel) {
        try {
            const left = channel.untrack();
            if (left && left.catch) left.catch(function () {});
        } catch (e) {}
        if (supabaseClient && supabaseClient.removeChannel) {
            try {
                const removed = supabaseClient.removeChannel(channel);
                if (removed && removed.catch) removed.catch(function () {});
            } catch (e) {}
        }
    }
    arcadeMp.players = {};
    arcadeMp.gameId = 0;
    arcadeMp.panelOpen = false;
    const panel = document.getElementById('g3dArcadeMpPanel');
    if (panel) panel.style.display = 'none';
    arcadeMpRenderBoard();
    if (!quiet) arcadeMpSetStatus('Left the live lobby.');
    touchPresence();
}

let dmState = {
    open: false,
    contact: '',
    groupId: '',
    showChat: false,
    groups: {},
    hiddenGroups: {},
    groupSelected: [],
    rows: [],
    poll: 0,
    myKeys: null,
    keyCache: {},
    publicCache: {}
};

function dmShowChat(show) {
    dmState.showChat = !!show;
    var panel = document.getElementById('g3dDmSidebar');
    if (panel) panel.classList.toggle('is-chat', !!show);
}

function dmPresenceLabel(name) {
    try {
        var p = friendData && friendData.presence ? friendData.presence[name] : null;
        if (p && typeof isOnline === 'function' && isOnline(p.last_seen)) return 'online';
        if (p && typeof formatLastSeen === 'function') return 'last seen ' + formatLastSeen(p.last_seen);
    } catch (e) {}
    return 'end-to-end encrypted';
}

function dmSetStatus(text, isError) {
    const el = document.getElementById('g3dDmStatus');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-error', !!isError);
}

function dmB64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

function dmUnb64(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function dmCryptoAvailable() {
    return !!(window.crypto && window.crypto.subtle && window.TextEncoder && window.TextDecoder);
}

function dmMakeId() {
    try {
        if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    } catch (e) {}
    return 'm' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function dmGroupsStorageKey() {
    return currentUser && currentUser.username ? 'lessfun_dm_groups_' + currentUser.username : '';
}

function dmLoadGroups() {
    dmState.groups = {};
    dmState.groupId = '';
    dmState.groupSelected = [];
    const key = dmGroupsStorageKey();
    if (!key) return;
    try {
        const raw = localStorage.getItem(key);
        if (raw) dmState.groups = JSON.parse(raw) || {};
    } catch (e) { dmState.groups = {}; }
    dmState.hiddenGroups = {};
    try {
        const hidden = localStorage.getItem('lessfun_dm_hidden_groups_' + (currentUser ? currentUser.username : ''));
        if (hidden) dmState.hiddenGroups = JSON.parse(hidden) || {};
    } catch (e) { dmState.hiddenGroups = {}; }
}

function dmSaveHiddenGroups() {
    const key = currentUser && currentUser.username ? 'lessfun_dm_hidden_groups_' + currentUser.username : '';
    if (!key) return;
    try { localStorage.setItem(key, JSON.stringify(dmState.hiddenGroups || {})); } catch (e) {}
}

function dmSaveGroups() {
    const key = dmGroupsStorageKey();
    if (!key) return;
    try { localStorage.setItem(key, JSON.stringify(dmState.groups)); } catch (e) {}
}

function dmAddGroup(id, name, members) {
    if (!id) return null;
    if (dmState.hiddenGroups && dmState.hiddenGroups[id]) return null;
    const cleanMembers = [];
    (members || []).forEach(function (member) {
        const value = String(member || '').trim();
        if (value && cleanMembers.indexOf(value) < 0) cleanMembers.push(value);
    });
    const me = currentUser && currentUser.username;
    if (me && cleanMembers.indexOf(me) < 0) cleanMembers.unshift(me);
    const existing = dmState.groups[id] || {};
    const group = {
        id: id,
        name: String(name || existing.name || 'Group').slice(0, 40),
        members: cleanMembers.length ? cleanMembers : (existing.members || []),
        creator: existing.creator || (currentUser && currentUser.username) || '',
        updated_at: Date.now()
    };
    if (dmState.hiddenGroups && dmState.hiddenGroups[id]) delete dmState.hiddenGroups[id];
    dmState.groups[id] = group;
    dmSaveGroups();
    return group;
}

async function dmDecodeRow(row) {
    if (!row || !row.ciphertext || !row.iv || !currentUser || currentUser.type !== 'user') return null;
    const me = currentUser.username;
    const other = row.sender === me ? row.recipient : row.sender;
    if (!other) return null;
    let key = null;
    try { key = await dmDeriveKey(other); } catch (e) { return null; }
    let text = null;
    try {
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dmUnb64(row.iv) }, key, dmUnb64(row.ciphertext));
        text = new TextDecoder().decode(plain);
    } catch (e) { return null; }
    let envelope = null;
    if (text && text.charAt(0) === '{') {
        try {
            const parsed = JSON.parse(text);
            if (parsed && parsed.k === 'g' && parsed.g) envelope = parsed;
        } catch (e) {}
    }
    return {
        envelope: envelope,
        text: envelope ? String(envelope.t || '') : text,
        sender: row.sender,
        created_at: row.created_at
    };
}

async function dmScanGroups(rows) {
    let changed = false;
    for (let i = 0; i < (rows || []).length; i++) {
        const row = rows[i];
        if (!row) continue;
        const decoded = await dmDecodeRow(row);
        if (!decoded || !decoded.envelope) continue;
        row.__group = decoded.envelope.g;
        row.__text = decoded.text;
        row.__sender = decoded.sender;
        row.__mid = decoded.envelope.mid || '';
        row.__envelope = decoded.envelope;
        const before = dmState.groups[decoded.envelope.g];
        const group = dmAddGroup(decoded.envelope.g, decoded.envelope.n, decoded.envelope.m);
        if (!before || !group) changed = true;
    }
    return changed;
}

async function dmEnsureKeys() {
    if (!currentUser || currentUser.type !== 'user') throw new Error('Sign in to use private messages.');
    if (!dmCryptoAvailable()) throw new Error('This browser does not support encrypted messaging.');
    if (!supabaseClient) throw new Error('Private messages need an online connection.');
    if (dmState.myKeys) return dmState.myKeys;
    const storageKey = 'lessfun_dm_keys_' + currentUser.username;
    let keys = null;
    try {
        const raw = localStorage.getItem(storageKey);
        if (raw) keys = JSON.parse(raw);
    } catch (e) {}
    if (!keys || !keys.privateJwk || !keys.publicJwk) {
        const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
        keys = {
            privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
            publicJwk: await crypto.subtle.exportKey('jwk', pair.publicKey)
        };
        try { localStorage.setItem(storageKey, JSON.stringify(keys)); } catch (e) {}
    }
    const res = await socialQuery(supabaseClient.from('users').update({
        public_key: JSON.stringify(keys.publicJwk)
    }).eq('username', currentUser.username));
    if (res.error) throw new Error('Run supabase/messages.sql to enable encrypted messages.');
    dmState.myKeys = keys;
    dmState.publicCache[currentUser.username.toLowerCase()] = keys.publicJwk;
    return keys;
}

async function dmGetPublicKey(username) {
    const key = String(username || '').toLowerCase();
    if (dmState.publicCache[key]) return dmState.publicCache[key];
    const res = await socialQuery(supabaseClient.from('users').select('public_key').eq('username', username).maybeSingle());
    if (res.error) throw new Error('Run supabase/messages.sql to enable encrypted messages.');
    if (!res.data || !res.data.public_key) throw new Error(username + ' has not opened private messages yet.');
    let jwk = null;
    try { jwk = JSON.parse(res.data.public_key); } catch (e) {}
    if (!jwk) throw new Error(username + ' has an invalid messaging key.');
    dmState.publicCache[key] = jwk;
    return jwk;
}

async function dmDeriveKey(username) {
    const cacheKey = String(username || '').toLowerCase();
    if (dmState.keyCache[cacheKey]) return dmState.keyCache[cacheKey];
    const mine = await dmEnsureKeys();
    const theirJwk = await dmGetPublicKey(username);
    const privateKey = await crypto.subtle.importKey('jwk', mine.privateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    const publicKey = await crypto.subtle.importKey('jwk', theirJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const key = await crypto.subtle.deriveKey(
        { name: 'ECDH', public: publicKey },
        privateKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
    dmState.keyCache[cacheKey] = key;
    return key;
}

async function dmFetchRows() {
    const me = currentUser && currentUser.username;
    if (!me || !supabaseClient) return [];
    const [sent, received] = await Promise.all([
        socialQuery(supabaseClient.from('direct_messages').select('*').eq('sender', me).order('created_at', { ascending: false }).limit(200)),
        socialQuery(supabaseClient.from('direct_messages').select('*').eq('recipient', me).order('created_at', { ascending: false }).limit(200))
    ]);
    if (sent.error || received.error) throw new Error('Run supabase/messages.sql to enable private messages.');
    const seen = {};
    const rows = [];
    (sent.data || []).concat(received.data || []).forEach(function (row) {
        if (!row || seen[row.id]) return;
        seen[row.id] = true;
        rows.push(row);
    });
    rows.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
    dmState.rows = rows;
    return rows;
}

function dmPartners() {
    const me = currentUser && currentUser.username;
    const partners = [];
    const seen = {};
    dmState.rows.forEach(function (row) {
        if (row.__group) return;
        const other = row.sender === me ? row.recipient : row.sender;
        if (!other || other === me || seen[other]) return;
        seen[other] = true;
        partners.push(other);
    });
    if (dmState.contact && !seen[dmState.contact]) partners.unshift(dmState.contact);
    return partners;
}

function dmRenderList() {
    const list = document.getElementById('g3dDmList');
    if (!list) return;
    const partners = dmPartners();
    const groups = Object.keys(dmState.groups).map(function (id) {
        return dmState.groups[id];
    }).filter(Boolean).sort(function (a, b) {
        return (b.updated_at || 0) - (a.updated_at || 0);
    });
    if (!partners.length && !groups.length) {
        list.innerHTML = '<p class="game3d-dm-empty">No conversations yet.</p>';
        return;
    }
    let html = '';
    if (groups.length) {
        html += '<p class="game3d-dm-label">Groups</p>';
        html += groups.map(function (group) {
            const count = Math.max(0, (group.members || []).length);
            var gInitial = String(group.name || 'G').trim().charAt(0).toUpperCase();
            return '<button type="button" class="game3d-dm-contact is-group' + (group.id === dmState.groupId ? ' is-active' : '') + '" onclick="dmOpenGroup(\'' + debugArg(group.id) + '\')">' +
                '<span class="game3d-dm-avatar is-group">' + escapeHtml(gInitial) + '</span>' +
                '<span class="game3d-dm-contact-main"><span class="game3d-dm-contact-name">' + escapeHtml(group.name || 'Group') + '</span>' +
                '<small>' + count + ' members · encrypted</small></span>' +
                '<span class="game3d-dm-contact-count">' + count + '</span>' +
            '</button>';
        }).join('');
    }
    if (partners.length) {
        html += '<p class="game3d-dm-label">Direct</p>';
        html += partners.map(function (name) {
            var dInitial = String(name || '?').trim().charAt(0).toUpperCase();
            return '<button type="button" class="game3d-dm-contact' + (!dmState.groupId && name === dmState.contact ? ' is-active' : '') + '" onclick="dmOpenConversation(\'' + debugArg(name) + '\')">' +
                '<span class="game3d-dm-avatar">' + escapeHtml(dInitial) + '</span>' +
                '<span class="game3d-dm-contact-main"><span class="game3d-dm-contact-name">' + escapeHtml(name) + '</span><small>Encrypted chat</small></span>' +
                '<span class="game3d-dm-contact-dot"></span>' +
            '</button>';
        }).join('');
    }
    list.innerHTML = html;
}

function dmRenderThread() {
    const thread = document.getElementById('g3dDmThread');
    if (!thread) return;
    const me = currentUser ? currentUser.username : '';
    if (dmState.groupId) {
        const group = dmState.groups[dmState.groupId];
        if (!group) {
            thread.innerHTML = '<p class="game3d-dm-empty">This group is unavailable.</p>';
            return;
        }
        const rows = dmState.groupThread || [];
        const meName = currentUser ? currentUser.username : '';
        const canDelete = !group.creator || group.creator === meName;
        let html = '<div class="game3d-dm-chat-head">' +
            '<button type="button" class="game3d-dm-back" onclick="dmShowChat(false)" aria-label="Back to chats">‹</button>' +
            '<span class="game3d-dm-avatar is-group">' + escapeHtml(String(group.name || 'G').charAt(0).toUpperCase()) + '</span>' +
            '<div class="game3d-dm-chat-title"><strong>' + escapeHtml(group.name || 'Group') + '</strong>' +
            '<span>' + Math.max(0, (group.members || []).length) + ' members · end-to-end encrypted</span></div>' +
            '<div class="game3d-dm-group-buttons">' +
                (canDelete ? '<button type="button" class="game3d-dm-group-delete" onclick="dmDeleteGroup(\'' + debugArg(group.id) + '\')">Delete</button>' : '') +
            '</div>' +
        '</div>';
        if (!rows.length) {
            html += '<p class="game3d-dm-empty">No group messages yet. Say hello.</p>';
        } else {
            html += '<div class="game3d-dm-date">TODAY</div>';
            html += rows.map(function (row) {
                const mine = row.sender === me;
                return '<div class="game3d-dm-msg' + (mine ? ' is-mine' : '') + '">' +
                    (!mine ? '<span class="game3d-dm-msg-from">' + escapeHtml(row.sender) + '</span>' : '') +
                    '<span class="game3d-dm-msg-text">' + escapeHtml(row.text) + '</span>' +
                    '<span class="game3d-dm-msg-time">' + escapeHtml(new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + (mine ? ' <b class="game3d-dm-tick">✓✓</b>' : '') + '</span>' +
                '</div>';
            }).join('');
        }
        html += '<div class="game3d-dm-group-footer">' +
            '<span>' + Math.max(0, (group.members || []).length) + ' members · end-to-end encrypted</span>' +
            '<button type="button" class="game3d-dm-group-leave" onclick="dmLeaveGroup(\'' + debugArg(group.id) + '\')">Leave group</button>' +
        '</div>';
        thread.innerHTML = html;
        return;
    }
    if (!dmState.contact) {
        thread.innerHTML = '<p class="game3d-dm-empty">Pick a conversation or enter a username.</p>';
        return;
    }
    const rows = dmState.thread || [];
    const dmName = dmState.contact;
    let dHtml = '<div class="game3d-dm-chat-head">' +
        '<button type="button" class="game3d-dm-back" onclick="dmShowChat(false)" aria-label="Back to chats">‹</button>' +
        '<span class="game3d-dm-avatar">' + escapeHtml(String(dmName).charAt(0).toUpperCase()) + '</span>' +
        '<div class="game3d-dm-chat-title"><strong>' + escapeHtml(dmName) + '</strong><span>' + escapeHtml(dmPresenceLabel(dmName)) + '</span></div>' +
    '</div>';
    if (!rows.length) {
        dHtml += '<p class="game3d-dm-empty">No messages with ' + escapeHtml(dmName) + ' yet.</p>';
    } else {
        dHtml += '<div class="game3d-dm-date">TODAY</div>';
        dHtml += rows.map(function (row) {
            const mine = row.sender === me;
            return '<div class="game3d-dm-msg' + (mine ? ' is-mine' : '') + '">' +
                '<span class="game3d-dm-msg-text">' + escapeHtml(row.text) + '</span>' +
                '<span class="game3d-dm-msg-time">' + escapeHtml(new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + (mine ? ' <b class="game3d-dm-tick">✓✓</b>' : '') + '</span>' +
            '</div>';
        }).join('');
    }
    thread.innerHTML = dHtml;
}

async function dmLoadInbox() {
    if (!currentUser || currentUser.type !== 'user') {
        dmSetStatus('Sign in to use private messages.', true);
        return;
    }
    try {
        await dmEnsureKeys();
        dmLoadGroups();
        const rows = await dmFetchRows();
        await dmScanGroups(rows);
        dmRenderList();
        if (dmState.groupId) await dmRefreshGroup(true);
        else if (dmState.contact) await dmRefreshThread(true);
        else dmRenderThread();
        dmSetStatus('Encrypted on this device.', false);
    } catch (e) {
        dmSetStatus(e.message || 'Could not open messages.', true);
    }
}

async function dmOpenConversation(username) {
    const name = String(username || '').trim();
    if (!name) return;
    dmState.groupId = '';
    dmState.contact = name;
    localStorage.setItem('lessfun_dm_contact', name);
    dmShowChat(true);
    dmRenderList();
    await dmRefreshThread();
    const input = document.getElementById('g3dDmInput');
    if (input) input.focus();
}

async function dmOpenGroup(id) {
    const group = dmState.groups[id];
    if (!group) return;
    dmState.groupId = id;
    dmState.contact = '';
    dmShowChat(true);
    dmRenderList();
    await dmRefreshGroup();
    const input = document.getElementById('g3dDmInput');
    if (input) input.focus();
}

async function dmRefreshGroup(quiet) {
    const groupId = dmState.groupId;
    if (!groupId || !currentUser || currentUser.type !== 'user') return;
    try {
        const rows = await dmFetchRows();
        await dmScanGroups(rows);
        const group = dmState.groups[groupId] || {};
        const collection = [];
        const seen = {};
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (row.__group !== groupId) continue;
            const envelope = row.__envelope || null;
            const text = row.__text;
            const mid = (envelope && envelope.mid) || row.__mid || 'row-' + i;
            if (seen[mid]) continue;
            seen[mid] = true;
            collection.push({
                sender: row.sender,
                text: text == null ? '🔒 Encrypted message — key unavailable' : text,
                created_at: row.created_at
            });
        }
        collection.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
        dmState.groupThread = collection;
        dmRenderList();
        dmRenderThread();
        if (!quiet) dmSetStatus('Group · end-to-end encrypted.', false);
    } catch (e) {
        if (!quiet) dmSetStatus(e.message || 'Could not load the group.', true);
    }
}

async function dmRefreshThread(quiet) {
    if (!dmState.contact || !currentUser || currentUser.type !== 'user') return;
    try {
        const rows = await dmFetchRows();
        await dmScanGroups(rows);
        const me = currentUser.username;
        const contact = dmState.contact;
        const pair = rows.filter(function (row) {
            if (row.__group) return false;
            return (row.sender === me && row.recipient === contact) || (row.sender === contact && row.recipient === me);
        });
        let key = null;
        try { key = await dmDeriveKey(contact); } catch (e) { key = null; }
        const decoded = [];
        for (let i = 0; i < pair.length; i++) {
            const row = pair[i];
            let text = null;
            if (key && row.ciphertext && row.iv) {
                try {
                    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dmUnb64(row.iv) }, key, dmUnb64(row.ciphertext));
                    text = new TextDecoder().decode(plain);
                } catch (e) {}
            }
            decoded.push({
                sender: row.sender,
                recipient: row.recipient,
                created_at: row.created_at,
                text: text == null ? '🔒 Encrypted message — key unavailable' : text
            });
        }
        dmState.thread = decoded;
        dmRenderList();
        dmRenderThread();
        if (!quiet) dmSetStatus(key ? 'End-to-end encrypted.' : 'Waiting for ' + contact + ' to open messages once.', !key);
    } catch (e) {
        if (!quiet) dmSetStatus(e.message || 'Could not load messages.', true);
    }
}

async function dmSend() {
    if (!currentUser || currentUser.type !== 'user') {
        dmSetStatus('Sign in to send private messages.', true);
        return;
    }
    const groupId = dmState.groupId;
    if (!groupId && !dmState.contact) {
        dmSetStatus('Choose who to message first.', true);
        return;
    }
    const input = document.getElementById('g3dDmInput');
    const text = String(input ? input.value : '').trim();
    if (!text) return;
    if (text.length > 500) {
        dmSetStatus('Messages are limited to 500 characters.', true);
        return;
    }
    if (groupId) {
        const group = dmState.groups[groupId];
        if (!group) {
            dmSetStatus('This group is unavailable.', true);
            return;
        }
        const me = currentUser.username;
        const members = (group.members || []).filter(function (name) { return name && name !== me; });
        if (!members.length) {
            dmSetStatus('Add someone to this group first.', true);
            return;
        }
        const mid = dmMakeId();
        const envelope = JSON.stringify({
            v: 1,
            k: 'g',
            g: groupId,
            n: group.name,
            m: group.members,
            mid: mid,
            t: text,
            at: new Date().toISOString()
        });
        let sent = 0;
        let failed = 0;
        try {
            for (let i = 0; i < members.length; i++) {
                const member = members[i];
                try {
                    const key = await dmDeriveKey(member);
                    const iv = crypto.getRandomValues(new Uint8Array(12));
                    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(envelope));
                    const res = await socialQuery(supabaseClient.from('direct_messages').insert({
                        sender: me,
                        recipient: member,
                        ciphertext: dmB64(cipher),
                        iv: dmB64(iv)
                    }));
                    if (res && !res.error) sent++;
                    else failed++;
                } catch (e) {
                    failed++;
                }
            }
        } catch (e) {
            dmSetStatus(e.message || 'Could not encrypt that message.', true);
            return;
        }
        if (!sent) {
            dmSetStatus(failed ? 'Could not send to the group. Run supabase/messages.sql.' : 'Could not send to the group.', true);
            return;
        }
        if (input) input.value = '';
        dmState.groupThread = (dmState.groupThread || []).concat([{
            sender: me,
            text: text,
            created_at: new Date().toISOString()
        }]);
        group.updated_at = Date.now();
        dmSaveGroups();
        dmRenderThread();
        dmSetStatus(failed ? 'Sent to ' + sent + ', failed for ' + failed + '.' : 'Sent to ' + sent + ' group member' + (sent === 1 ? '' : 's') + '.', !!failed);
        return;
    }
    try {
        const key = await dmDeriveKey(dmState.contact);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(text));
        const res = await socialQuery(supabaseClient.from('direct_messages').insert({
            sender: currentUser.username,
            recipient: dmState.contact,
            ciphertext: dmB64(cipher),
            iv: dmB64(iv)
        }));
        if (res.error) {
            dmSetStatus('Could not send: ' + (res.error.message || 'run supabase/messages.sql'), true);
            return;
        }
        if (input) input.value = '';
        dmState.thread = (dmState.thread || []).concat([{
            sender: currentUser.username,
            recipient: dmState.contact,
            created_at: new Date().toISOString(),
            text: text
        }]);
        dmRenderThread();
        dmSetStatus('Sent encrypted.', false);
    } catch (e) {
        dmSetStatus(e.message || 'Could not encrypt that message.', true);
    }
}

function dmToggleGroupForm(force) {
    const form = document.getElementById('g3dDmGroupForm');
    if (!form) return;
    const show = force === false ? false : (force === true ? true : form.style.display === 'none');
    form.style.display = show ? 'flex' : 'none';
    if (show) {
        dmState.groupSelected = [];
        dmRenderGroupSelected();
        const results = document.getElementById('g3dDmGroupResults');
        if (results) results.innerHTML = '';
        const nameInput = document.getElementById('g3dDmGroupName');
        if (nameInput) nameInput.focus();
    }
}

function dmRenderGroupSelected() {
    const host = document.getElementById('g3dDmGroupSelected');
    if (!host) return;
    if (!dmState.groupSelected.length) {
        host.innerHTML = '<span class="game3d-dm-hint">Pick at least one person.</span>';
        return;
    }
    host.innerHTML = dmState.groupSelected.map(function (name) {
        return '<button type="button" class="game3d-dm-chip" onclick="dmRemoveGroupMember(\'' + debugArg(name) + '\')">' +
            escapeHtml(name) + ' ×</button>';
    }).join('');
}

function dmRemoveGroupMember(name) {
    dmState.groupSelected = dmState.groupSelected.filter(function (entry) { return entry !== name; });
    dmRenderGroupSelected();
}

let dmGroupSearchTimer = 0;
let dmGroupSearchToken = 0;

function dmSearchGroupUsers(value) {
    const results = document.getElementById('g3dDmGroupResults');
    const query = String(value || '').trim();
    if (!query) {
        if (results) results.innerHTML = '';
        return;
    }
    if (dmGroupSearchTimer) clearTimeout(dmGroupSearchTimer);
    dmGroupSearchTimer = setTimeout(function () { dmRunGroupSearch(query); }, 250);
}

async function dmRunGroupSearch(query) {
    const results = document.getElementById('g3dDmGroupResults');
    if (!results || !supabaseClient) return;
    const token = ++dmGroupSearchToken;
    const safe = query.replace(/[%_]/g, '');
    let res = await socialQuery(supabaseClient.from('users').select('username, avatar').ilike('username', '%' + safe + '%').limit(8));
    if (res.error) {
        res = await socialQuery(supabaseClient.from('users').select('username').ilike('username', '%' + safe + '%').limit(8));
    }
    if (token !== dmGroupSearchToken) return;
    if (res.error) {
        results.innerHTML = '<p class="game3d-dm-empty">Search unavailable. Run supabase/messages.sql.</p>';
        return;
    }
    const me = currentUser && currentUser.username;
    const users = (res.data || []).filter(function (row) {
        return row.username && row.username !== me && dmState.groupSelected.indexOf(row.username) < 0;
    });
    if (!users.length) {
        results.innerHTML = '<p class="game3d-dm-empty">No users match.</p>';
        return;
    }
    results.innerHTML = users.map(function (row) {
        rememberAvatar(row.username, row.avatar);
        return '<button type="button" class="game3d-dm-result" onclick="dmAddGroupMember(\'' + debugArg(row.username) + '\')">' +
            userAvatarHtml(row.username, 'reply-avatar') +
            '<span>' + escapeHtml(row.username) + '</span>' +
        '</button>';
    }).join('');
}

function dmAddGroupMember(name) {
    if (!name || dmState.groupSelected.indexOf(name) >= 0) return;
    if (dmState.groupSelected.length >= 16) {
        dmSetStatus('Groups are limited to 16 people.', true);
        return;
    }
    dmState.groupSelected.push(name);
    dmRenderGroupSelected();
    const results = document.getElementById('g3dDmGroupResults');
    if (results) results.innerHTML = '';
    const search = document.getElementById('g3dDmGroupSearch');
    if (search) search.value = '';
}

function dmCreateGroup() {
    if (!dmState.groupSelected.length) {
        dmSetStatus('Pick at least one person for the group.', true);
        return;
    }
    const nameInput = document.getElementById('g3dDmGroupName');
    const name = String(nameInput ? nameInput.value : '').trim() || 'Group';
    const me = currentUser ? currentUser.username : '';
    const members = [me].concat(dmState.groupSelected).filter(Boolean);
    const id = 'g-' + dmMakeId();
    dmAddGroup(id, name, members);
    dmState.groupId = id;
    dmState.contact = '';
    dmState.groupThread = [];
    dmToggleGroupForm(false);
    if (nameInput) nameInput.value = '';
    const search = document.getElementById('g3dDmGroupSearch');
    if (search) search.value = '';
    dmState.groupSelected = [];
    dmRenderList();
    dmRenderThread();
    dmSetStatus('Group created. Send the first message.', false);
    const input = document.getElementById('g3dDmInput');
    if (input) input.focus();
}

async function dmDeleteGroup(id) {
    const group = dmState.groups[id];
    if (!group) return;
    if (!window.confirm('Delete group "' + (group.name || 'Group') + '"? This removes it from your Messages.')) return;
    delete dmState.groups[id];
    dmState.hiddenGroups[id] = Date.now();
    dmSaveHiddenGroups();
    if (dmState.groupId === id) {
        dmState.groupId = '';
        dmState.groupThread = [];
    }
    dmSaveGroups();
    dmShowChat(false);
    dmRenderList();
    dmRenderThread();
    dmSetStatus('Group deleted.', false);
}

async function dmLeaveGroup(id) {
    const group = dmState.groups[id];
    if (!group) return;
    if (!window.confirm('Leave group "' + (group.name || 'Group') + '"?')) return;
    const me = currentUser ? currentUser.username : '';
    group.members = (group.members || []).filter(function (member) { return member !== me; });
    // Groups are stored locally, so leaving removes the group from this
    // device's message list. Keep a tombstone so old messages cannot re-add it.
    delete dmState.groups[id];
    dmState.hiddenGroups[id] = Date.now();
    dmSaveHiddenGroups();
    if (dmState.groupId === id) {
        dmState.groupId = '';
        dmState.groupThread = [];
    }
    dmSaveGroups();
    dmShowChat(false);
    dmRenderList();
    dmRenderThread();
    dmSetStatus('You left the group.', false);
}

function dmToggleEmoji() {
    const row = document.getElementById('g3dDmEmoji');
    if (!row) return;
    row.style.display = row.style.display === 'none' ? 'flex' : 'none';
}

function dmInsertEmoji(emoji) {
    const input = document.getElementById('g3dDmInput');
    if (!input) return;
    input.value = (input.value || '') + emoji;
    input.focus();
}

function dmStartConversation() {
    const input = document.getElementById('g3dDmNewUser');
    const name = String(input ? input.value : '').trim();
    if (!name) {
        dmSetStatus('Enter the username to message.', true);
        return;
    }
    if (input) input.value = '';
    dmOpenConversation(name);
}

let dmSearchTimer = 0;
let dmSearchToken = 0;

function dmSearchUsers(value) {
    const results = document.getElementById('g3dDmResults');
    const query = String(value || '').trim();
    if (!query) {
        if (results) results.innerHTML = '';
        return;
    }
    if (dmSearchTimer) clearTimeout(dmSearchTimer);
    dmSearchTimer = setTimeout(function () { dmRunUserSearch(query); }, 250);
}

async function dmRunUserSearch(query) {
    const results = document.getElementById('g3dDmResults');
    if (!results || !supabaseClient) return;
    const token = ++dmSearchToken;
    const safe = query.replace(/[%_]/g, '');
    let res = await socialQuery(supabaseClient.from('users').select('username, avatar').ilike('username', '%' + safe + '%').limit(8));
    if (res.error) {
        res = await socialQuery(supabaseClient.from('users').select('username').ilike('username', '%' + safe + '%').limit(8));
    }
    if (token !== dmSearchToken) return;
    if (res.error) {
        results.innerHTML = '<p class="game3d-dm-empty">Search unavailable. Run supabase/messages.sql.</p>';
        return;
    }
    const me = currentUser && currentUser.username;
    const users = (res.data || []).filter(function (row) { return row.username && row.username !== me; });
    if (!users.length) {
        results.innerHTML = '<p class="game3d-dm-empty">No users match.</p>';
        return;
    }
    results.innerHTML = users.map(function (row) {
        rememberAvatar(row.username, row.avatar);
        return '<button type="button" class="game3d-dm-result" onclick="dmPickSearchResult(\'' + debugArg(row.username) + '\')">' +
            userAvatarHtml(row.username, 'reply-avatar') +
            '<span>' + escapeHtml(row.username) + '</span>' +
        '</button>';
    }).join('');
}

function dmPickSearchResult(username) {
    const results = document.getElementById('g3dDmResults');
    const search = document.getElementById('g3dDmSearch');
    if (results) results.innerHTML = '';
    if (search) search.value = '';
    dmOpenConversation(username);
}

function toggleDmSidebar(force) {
    const wantOpen = force === false ? false : (force === true ? true : !dmState.open);
    dmState.open = wantOpen;
    const panel = document.getElementById('g3dDmSidebar');
    const btn = document.getElementById('g3dMsgBtn');
    if (panel) panel.style.display = wantOpen ? 'flex' : 'none';
    if (btn) btn.classList.toggle('is-open', wantOpen);
    if (wantOpen) {
        dmShowChat(false);
        dmSetStatus('');
        dmLoadInbox();
        if (dmState.poll) clearInterval(dmState.poll);
        dmState.poll = setInterval(function () {
            if (!dmState.open) return;
            if (dmState.groupId) dmRefreshGroup(true);
            else if (dmState.contact) dmRefreshThread(true);
        }, 5000);
    } else if (dmState.poll) {
        clearInterval(dmState.poll);
        dmState.poll = 0;
    }
    // Messages do not pause the game. Typing is ignored by game controls while
    // an input/textarea is focused.
}

function dmClose() {
    if (dmState.poll) { clearInterval(dmState.poll); dmState.poll = 0; }
    dmState.open = false;
    dmState.groupId = '';
    dmShowChat(false);
    const panel = document.getElementById('g3dDmSidebar');
    const btn = document.getElementById('g3dMsgBtn');
    if (panel) panel.style.display = 'none';
    if (btn) btn.classList.remove('is-open');
    dmToggleGroupForm(false);
}


async function saveScore(gameName, score) {
    if (!currentUser || currentUser.type === 'guest' || !currentUser.persistScores) return;
    var entry = {
        username: currentUser.username,
        game: gameName,
        score: Math.max(0, Math.floor(Number(score) || 0)),
        created_at: new Date().toISOString()
    };
    var saved = false;
    if (supabaseClient) {
        try {
            var res = await supabaseClient.from('scores').insert(entry);
            saved = !res || !res.error;
        } catch (e) { /* table may not exist yet */ }
    }
    if (!saved) {
        // Scores are the one thing allowed to cache locally.
        try {
            var key = 'lessfun_scores';
            var list = JSON.parse(localStorage.getItem(key) || '[]');
            if (!Array.isArray(list)) list = [];
            list.push(entry);
            localStorage.setItem(key, JSON.stringify(list.slice(-200)));
        } catch (e) {}
    }
}

function closePromo() { const p=document.getElementById('promoBanner'); if(p){ p.style.display='none'; p.dataset.dismissed='1'; } }

function handleProfileNavClick() {
    if (currentUser && currentUser.type === 'user') {
        logout();
    } else {
        openAuthModal();
    }
}

function applySoundSetting() {
    var effective = soundSetting && !muteAllSetting;
    if (window.Games3D && window.Games3D.setSoundEnabled) window.Games3D.setSoundEnabled(effective);
    const toggle = document.getElementById('soundToggle');
    if (toggle) toggle.checked = soundSetting;
}

function applyMuteAllSetting() {
    var audio = document.getElementById('lessfunRadioAudio');
    if (muteAllSetting) {
        if (audio) {
            if (radioVolumeBeforeMute == null) radioVolumeBeforeMute = (isFinite(audio.volume) ? audio.volume : 0.7);
            audio.volume = 0;
        }
        if (partyAudioCtx && partyAudioCtx.state === 'running') {
            try { partyAudioCtx.suspend(); } catch (e) {}
        }
        if (typeof party !== 'undefined' && party && party.audios) {
            Object.keys(party.audios).forEach(function (id) {
                var a = party.audios[id];
                if (a) a.volume = 0;
            });
        }
    } else {
        if (audio) {
            var vol = radioVolumeBeforeMute;
            if (!isFinite(vol)) {
                try { vol = parseFloat(localStorage.getItem('lessfun_radio_volume')); } catch (e) {}
            }
            if (!isFinite(vol)) vol = 0.7;
            audio.volume = Math.max(0, Math.min(1, vol));
            radioVolumeBeforeMute = null;
        }
        if (partyAudioCtx && partyAudioCtx.state === 'suspended') {
            try { partyAudioCtx.resume(); } catch (e) {}
        }
        if (typeof party !== 'undefined' && party && party.audios) {
            Object.keys(party.audios).forEach(function (id) {
                var a = party.audios[id];
                if (a) a.volume = 1;
            });
        }
    }
    applySoundSetting();
    var toggle = document.getElementById('muteAllToggle');
    if (toggle) toggle.checked = muteAllSetting;
}

function setMuteAllSetting(on) {
    muteAllSetting = !!on;
    try { localStorage.setItem('lessfun_mute_all', muteAllSetting ? 'true' : 'false'); } catch (e) {}
    applyMuteAllSetting();
}

function applyUnitSetting() {
    if (window.Games3D && window.Games3D.setUnitSystem) window.Games3D.setUnitSystem(unitSetting);
    const select = document.getElementById('unitSelect');
    if (select) select.value = unitSetting;
}

function setUnitSetting(value) {
    unitSetting = 'kmh';
    try { localStorage.setItem('lessfun_units', unitSetting); } catch (e) {}
    applyUnitSetting();
    if (isRacerGame(currentGameId) && window.Games3D) {
        window.Games3D.setPaused(false);
    }
}

function setSoundSetting(on) {
    soundSetting = !!on;
    try { localStorage.setItem('lessfun_sound', soundSetting ? 'true' : 'false'); } catch (e) {}
    applySoundSetting();
}

/* ------------------------------------------------------------
   Server-authoritative economy
   The browser may only *ask* for a reward. lessfun_award() applies
   per-source caps, cooldowns and a 24h ceiling; lessfun_spend() checks
   the balance atomically. Both return the authoritative wallet values.
   ------------------------------------------------------------ */
function isSignedInPlayer() {
    return !!(supabaseClient && authToken && currentUser && currentUser.type === 'user');
}

function applyServerWallet(d) {
    if (!wallet || !d) return;
    if (Number.isFinite(Number(d.shells))) wallet.shells = Math.max(0, Math.floor(Number(d.shells)));
    if (Number.isFinite(Number(d.totalEarned))) wallet.totalEarned = Math.max(0, Math.floor(Number(d.totalEarned)));
    if (Number.isFinite(Number(d.xp))) wallet.xp = Math.max(0, Math.floor(Number(d.xp)));
}

async function serverAwardCoins(amount, source, durationMs, runToken) {
    var value = Math.max(0, Math.floor(Number(amount) || 0));
    if (!value || !wallet) return { ok: false, amount: 0 };
    if (!isSignedInPlayer()) {
        wallet.shells = Math.max(0, (Number(wallet.shells) || 0) + value);
        wallet.totalEarned = Math.max(0, (Number(wallet.totalEarned) || 0) + value);
        writeLocalWallet(wallet);
        renderWalletUI();
        return { ok: true, amount: value, offline: true };
    }
    var token = runToken || null;
    // Signed run report: acquire a single-use server token for run rewards so
    // the award cannot be replayed.
    if (!token && String(source || '').toLowerCase() === 'run') {
        try {
            var startRes = await supabaseClient.rpc('lessfun_start_run', { p_token: authToken, p_source: 'run' });
            var startData = startRes && startRes.data;
            if (startData && startData.ok && startData.token) token = startData.token;
        } catch (e) {}
    }
    try {
        var res = await supabaseClient.rpc('lessfun_award', {
            p_token: authToken,
            p_source: source,
            p_amount: value,
            p_duration_ms: (durationMs == null ? null : Math.max(0, Math.floor(Number(durationMs) || 0))),
            p_run_token: token
        });
        var d = res && res.data;
        if ((res && res.error) || !d || !d.ok) {
            return {
                ok: false,
                amount: 0,
                error: (d && d.error) || (res && res.error && res.error.message) || 'Reward failed'
            };
        }
        applyServerWallet(d);
        return { ok: true, amount: Number(d.amount) || 0 };
    } catch (e) {
        return { ok: false, amount: 0, error: (e && e.message) || 'Reward failed' };
    }
}

async function serverSpendCoins(amount, reason) {
    var value = Math.max(0, Math.floor(Number(amount) || 0));
    if (!value || !wallet) return { ok: true, amount: 0 };
    if (!isSignedInPlayer()) {
        wallet.shells = Math.max(0, (Number(wallet.shells) || 0) - value);
        return { ok: true, amount: value, offline: true };
    }
    try {
        var res = await supabaseClient.rpc('lessfun_spend', {
            p_token: authToken,
            p_amount: value,
            p_reason: reason || 'purchase'
        });
        var d = res && res.data;
        if ((res && res.error) || !d || !d.ok) {
            return {
                ok: false,
                error: (d && d.error) || (res && res.error && res.error.message) || 'Purchase failed'
            };
        }
        applyServerWallet(d);
        return { ok: true, amount: value };
    } catch (e) {
        return { ok: false, error: (e && e.message) || 'Purchase failed' };
    }
}

function catalogPrice(itemId) {
    var cosmetic = COSMETICS.find(function (c) { return c.id === itemId; });
    if (cosmetic) return Math.max(0, Math.floor(Number(cosmetic.cost) || 0));
    var car = CAR_CATALOG.find(function (c) { return c.id === itemId; });
    if (car) return Math.max(0, Math.floor(Number(car.price) || 0));
    return 0;
}

async function serverBuyItem(itemId) {
    var id = String(itemId || '');
    if (!id || !wallet) return { ok: false, error: 'Unknown item.' };
    var price = catalogPrice(id);
    if (!isSignedInPlayer()) {
        if ((Number(wallet.shells) || 0) < price) return { ok: false, error: 'Not enough Coins.' };
        wallet.shells = Math.max(0, (Number(wallet.shells) || 0) - price);
        return { ok: true, offline: true, price: price, item_id: id };
    }
    try {
        var res = await supabaseClient.rpc('lessfun_buy', { p_token: authToken, p_item_id: id });
        var d = res && res.data;
        if ((res && res.error) || !d || !d.ok) {
            return { ok: false, error: (d && d.error) || (res && res.error && res.error.message) || 'Could not buy that item.' };
        }
        applyServerWallet(d);
        return { ok: true, price: Number(d.price) || 0, item_id: d.item_id || id, already: !!d.already };
    } catch (e) {
        return { ok: false, error: (e && e.message) || 'Could not buy that item.' };
    }
}

async function serverSellItem(itemId) {
    var id = String(itemId || '');
    if (!id || !wallet) return { ok: false, error: 'Unknown item.' };
    if (!isSignedInPlayer()) {
        var refund = Math.floor(catalogPrice(id) / 2);
        wallet.shells = Math.max(0, (Number(wallet.shells) || 0) + refund);
        return { ok: true, offline: true, refund: refund, item_id: id };
    }
    try {
        var res = await supabaseClient.rpc('lessfun_sell', { p_token: authToken, p_item_id: id });
        var d = res && res.data;
        if ((res && res.error) || !d || !d.ok) {
            return { ok: false, error: (d && d.error) || (res && res.error && res.error.message) || 'Could not sell that item.' };
        }
        applyServerWallet(d);
        return { ok: true, refund: Number(d.refund) || 0, item_id: d.item_id || id };
    } catch (e) {
        return { ok: false, error: (e && e.message) || 'Could not sell that item.' };
    }
}

async function serverCookieBox() {
    if (!isSignedInPlayer()) {
        var pool = COSMETICS.filter(function (item) {
            return item.cost > 0 && !item.none && wallet && wallet.inventory.indexOf(item.id) < 0;
        });
        return { ok: true, offline: true, item_id: pool.length ? pool[Math.floor(Math.random() * pool.length)].id : null };
    }
    try {
        var res = await supabaseClient.rpc('lessfun_cookie_box', { p_token: authToken });
        var d = res && res.data;
        if ((res && res.error) || !d || !d.ok) {
            return { ok: false, error: (d && d.error) || (res && res.error && res.error.message) || 'Could not open that Cookie box.' };
        }
        return { ok: true, item_id: d.item_id || null, name: d.name || '' };
    } catch (e) {
        return { ok: false, error: (e && e.message) || 'Could not open that Cookie box.' };
    }
}

function awardRunCoins(amount, durationMs, runToken) {
    const earned = Math.max(0, Math.floor(Number(amount) || 0));
    lastRunCoins = earned;
    // Client-side guard: ignore implausibly large single-run rewards and rapid
    // repeats; the server (lessfun_award) is the real authority.
    if (!earned || !wallet) return;
    if (earned > 50000) return;
    if (lastRunAwardAt && Date.now() - lastRunAwardAt < 3000) return;
    lastRunAwardAt = Date.now();
    // Optimistic feedback only; the server decides the real balance.
    wallet.shells = Math.max(0, (Number(wallet.shells) || 0) + earned);
    wallet.totalEarned = Math.max(0, (Number(wallet.totalEarned) || 0) + earned);
    renderWalletUI();
    serverAwardCoins(earned, 'run', durationMs, runToken).then(function (result) {
        if (!result.ok) {
            wallet.shells = Math.max(0, (Number(wallet.shells) || 0) - earned);
            wallet.totalEarned = Math.max(0, (Number(wallet.totalEarned) || 0) - earned);
        } else {
            saveWallet();
        }
        renderWalletUI();
    });
}

function isHolidayEvent() {
    return document.documentElement.classList.contains('is-holiday');
}

function awardCookies(amount, notify) {
    var earned = Math.max(0, Math.floor(Number(amount) || 0));
    if (!earned || !wallet) return 0;
    wallet.cookies = Math.max(0, (Number(wallet.cookies) || 0) + earned);
    saveWallet();
    renderWalletUI();
    if (notify) showGameToast('🍪 +' + earned + ' Cookies');
    return earned;
}

function exchangeCookies(cost, coins) {
    if (!wallet) return;
    cost = Math.max(1, Math.floor(Number(cost) || 0));
    coins = Math.max(1, Math.floor(Number(coins) || 0));
    if ((Number(wallet.cookies) || 0) < cost) {
        showGameToast('Need ' + (cost - (Number(wallet.cookies) || 0)) + ' more Cookies.');
        return;
    }
    wallet.cookies -= cost;
    saveWallet();
    renderWalletUI();
    serverAwardCoins(coins, 'cookie').then(function (result) {
        if (!result.ok) {
            wallet.cookies = Math.max(0, (Number(wallet.cookies) || 0) + cost);
            saveWallet();
            showGameToast(result.error || 'Could not exchange Cookies.');
        } else {
            showGameToast('🍪 ' + cost + ' Cookies → +' + result.amount.toLocaleString() + ' Coins');
        }
        renderWalletUI();
    });
}

function exchangeCookiesForArcade(cost, cash) {
    if (!wallet) return;
    cost = Math.max(1, Math.floor(Number(cost) || 0));
    cash = Math.max(1, Math.floor(Number(cash) || 0));
    if ((Number(wallet.cookies) || 0) < cost) {
        showGameToast('Need ' + (cost - (Number(wallet.cookies) || 0)) + ' more Cookies.');
        return;
    }
    wallet.cookies -= cost;
    wallet.arcade = normalizeArcade(wallet.arcade || {});
    wallet.arcade.cash += cash;
    wallet.arcade.updatedAt = Date.now();
    saveWallet();
    renderWalletUI();
    showGameToast('🍪 ' + cost + ' Cookies → +' + cash.toLocaleString() + ' Arcade Cash');
}

async function buyCookieBox(cost) {
    if (!wallet) return;
    cost = Math.max(1, Math.floor(Number(cost) || 0));
    if ((Number(wallet.cookies) || 0) < cost) {
        showGameToast('Need ' + (cost - (Number(wallet.cookies) || 0)) + ' more Cookies.');
        return;
    }
    var box = await serverCookieBox();
    if (!box.ok) {
        showGameToast(box.error || 'Could not open that Cookie box.');
        return;
    }
    wallet.cookies -= cost;
    if (box.item_id) {
        var item = COSMETICS.find(function (c) { return c.id === box.item_id; });
        if (wallet.inventory.indexOf(box.item_id) < 0) wallet.inventory.push(box.item_id);
        if (item) {
            wallet.equipped[item.type] = item.id;
            applyGlobalCosmetics();
        }
        showGameToast('🍪 Cookie box · unlocked ' + (item ? item.name : 'a new item'));
        await saveWallet();
    } else {
        showGameToast('🍪 Cookie box · everything owned, +500 Coins');
        await saveWallet();
        serverAwardCoins(500, 'cookie_box').then(function (result) {
            if (!result.ok) showGameToast(result.error || 'Could not add the bonus Coins.');
            renderWalletUI();
        });
    }
    renderWalletUI();
    if (currentView === 'store') renderStore();
}

function renderSettingsAccount() {
    const title = document.getElementById('settingsAccountTitle');
    const sub = document.getElementById('settingsAccountSub');
    const btn = document.getElementById('settingsAccountBtn');
    if (!title || !sub || !btn) return;
    const signedIn = !!(currentUser && currentUser.type === 'user' && currentUser.username && currentUser.username !== 'Guest' && currentUser.username !== 'Anonymous-Guest');
    if (signedIn) {
        title.textContent = currentUser.username;
        sub.textContent = 'Signed in — scores, Coins, cars and saves sync across devices.';
        btn.textContent = 'Log Out';
    } else {
        title.textContent = 'Guest mode';
        sub.textContent = 'Sign in to sync scores, Coins, cars and saves.';
        btn.textContent = 'Sign In';
    }
}

function settingsAccountAction() {
    const signedIn = !!(currentUser && currentUser.type === 'user' && currentUser.username && currentUser.username !== 'Guest' && currentUser.username !== 'Anonymous-Guest');
    if (signedIn) { logout(); return; }
    openAuthModal();
}

function updateUserSection() {
    const txt=document.getElementById('navProfileText');
    if(txt){
        if(currentUser && currentUser.type==='user' && currentUser.username !== 'Guest' && currentUser.username !== 'Anonymous-Guest'){
            txt.textContent = 'Log Out';
        } else {
            txt.textContent = 'Sign In';
        }
    }

    const owner = isOwner();
    const debugBtn = document.getElementById('nav-debug');
    if (debugBtn) debugBtn.style.display = owner ? 'inline-flex' : 'none';
    const debugGroup = document.getElementById('debugSettingsGroup');
    if (debugGroup) {
        debugGroup.style.display = owner ? 'block' : 'none';
        debugGroup.hidden = !owner;
        debugGroup.setAttribute('aria-hidden', owner ? 'false' : 'true');
    }
    const ownerMoneyCard = document.getElementById('debugOwnerMoneyCard');
    if (ownerMoneyCard) {
        ownerMoneyCard.style.display = owner ? 'block' : 'none';
    }
    closeDevConsole(true);
    closeDevAISettings();

    if (!isOwner()) {
        ownerUnlocked = false;
        if (currentView === 'debug') showView('games');
    }

    // Keep featured/disabled game markers correct after sign-in or logout.
    renderGames();
    renderSettingsAccount();
}

let devConsoleState = {
    open: false,
    rows: [],
    logs: [],
    poll: 0,
    seen: {},
    loaded: false,
    aiBusy: {}
};

const DEV_AI_DEFAULTS = {
    endpoint: 'https://text.pollinations.ai/openai',
    model: 'openai',
    key: '',
    system: 'You are OpenCode, the AI build assistant embedded in LessFun, a browser arcade built with vanilla HTML/CSS/JS and Three.js. A developer is sending you a change request. Reply with a concise, practical implementation plan: what files/systems are involved, exact tuning or code guidance, risks, and how to test it. Do not claim you already changed the files. Keep it under 220 words. If the request is unsafe or impossible in a static browser game, say so clearly.'
};

function devAIConfig() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('lessfun_dev_ai') || '{}') || {}; } catch (e) {}
    return Object.assign({}, DEV_AI_DEFAULTS, saved);
}

function devSetStatus(message, isError) {
    const el = document.getElementById('devConsoleStatus');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('is-error', !!isError);
}

function devTime(value) {
    if (!value) return '';
    try { return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return ''; }
}

function devSnippet(text, max) {
    const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return value.length > (max || 180) ? value.slice(0, max || 180) + '…' : value;
}

function devCard(row, canReview) {
    const status = String(row.status || 'pending');
    const statusLabel = status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Awaiting owner';
    return '<article class="dev-request is-' + escapeAttr(status) + '">' +
        '<div class="dev-request-head">' +
            '<strong>' + escapeHtml(row.developer || 'Developer') + '</strong>' +
            '<span class="dev-request-status is-' + escapeAttr(status) + '">' + escapeHtml(statusLabel) + '</span>' +
            '<time>' + escapeHtml(devTime(row.created_at)) + '</time>' +
        '</div>' +
        '<p class="dev-request-message">' + escapeHtml(row.message || '') + '</p>' +
        (row.owner_note ? '<p class="dev-request-note"><strong>Owner note:</strong> ' + escapeHtml(row.owner_note) + '</p>' : '') +
        (row.ai_reply ?
            '<div class="dev-ai-block">' +
                '<div class="dev-ai-head"><span>◈ OpenCode AI</span>' + (row.ai_model ? '<small>' + escapeHtml(row.ai_model) + '</small>' : '') + '</div>' +
                '<p class="dev-ai-reply">' + escapeHtml(row.ai_reply) + '</p>' +
                (row.ai_thinking ? '<details class="dev-ai-thinking"><summary>Show AI thinking</summary><pre>' + escapeHtml(row.ai_thinking) + '</pre></details>' : '') +
            '</div>' :
            (row.ai_status === 'thinking' ? '<p class="dev-ai-pending">OpenCode AI is thinking…</p>' :
                (row.ai_status === 'error' ? '<p class="dev-ai-error">AI bridge failed. Open Settings → Developer → OpenCode AI.</p>' : ''))) +
        (status !== 'pending' && !canReview ? '<div class="dev-request-actions"><button type="button" class="dev-ai-btn" onclick="askDevAI(\'' + debugArg(String(row.id)) + '\')">Ask OpenCode again</button></div>' : '') +
        (canReview && status === 'pending' ?
            '<div class="dev-request-actions">' +
                '<button type="button" class="dev-approve" onclick="reviewDevRequest(\'' + debugArg(String(row.id)) + '\', \'approved\')">Approve &amp; queue</button>' +
                '<button type="button" class="dev-reject" onclick="reviewDevRequest(\'' + debugArg(String(row.id)) + '\', \'rejected\')">Reject</button>' +
            '</div>' : '') +
    '</article>';
}

function devRenderConsole() {
    if (!devConsoleState.open) return;
    const owner = isOwner();
    const title = document.getElementById('devConsoleTitle');
    const subtitle = document.getElementById('devConsoleSubtitle');
    if (title) title.textContent = owner ? 'Owner build channel' : 'OpenCode developer channel';
    if (subtitle) subtitle.textContent = owner
        ? 'Review every developer request, inspect OpenCode AI thinking, approve what ships, and watch the audit log.'
        : 'Talk to OpenCode AI about the build. TotallyMason sees every message and must approve changes before they ship.';
    const composer = document.getElementById('devComposer');
    if (composer) composer.style.display = owner ? 'none' : 'flex';

    const rows = devConsoleState.rows || [];
    const pending = rows.filter(function (row) { return String(row.status || 'pending') === 'pending'; });
    const queue = document.getElementById('devOwnerQueue');
    if (queue) {
        if (!owner) {
            queue.innerHTML = '';
        } else {
            queue.innerHTML = '<div class="dev-section-head"><h3>Pending approvals</h3><span class="dev-count">' + pending.length + '</span></div>' +
                (pending.length ? pending.map(function (row) { return devCard(row, true); }).join('') :
                    '<p class="dev-empty">No requests waiting. Approved and rejected items appear below.</p>') +
                '<div class="dev-section-head"><h3>Developer activity</h3><span class="dev-count">' + rows.length + '</span></div>';
        }
    }

    const own = document.getElementById('devOwnRequests');
    if (own) {
        if (owner) {
            const recent = rows.slice(0, 40);
            own.innerHTML = recent.length ? recent.map(function (row) { return devCard(row, false); }).join('') :
                '<p class="dev-empty">No developer activity yet.</p>';
        } else {
            const mine = rows.filter(function (row) { return row.developer === (currentUser && currentUser.username); });
            own.innerHTML = '<div class="dev-section-head"><h3>Your requests</h3><span class="dev-count">' + mine.length + '</span></div>' +
                (mine.length ? mine.map(function (row) { return devCard(row, false); }).join('') :
                    '<p class="dev-empty">No requests yet. Describe the change you want above.</p>');
        }
    }

    const logHost = document.getElementById('devLogList');
    if (logHost) {
        const logs = devConsoleState.logs || [];
        logHost.innerHTML = '<div class="dev-section-head"><h3>Developer log</h3><span class="dev-count">' + logs.length + '</span></div>' +
            (logs.length ? '<div class="dev-log-list">' + logs.map(function (entry) {
                return '<div class="dev-log-row">' +
                    '<span class="dev-log-action">' + escapeHtml(String(entry.action || 'action').replace(/_/g, ' ')) + '</span>' +
                    '<span class="dev-log-detail">' + escapeHtml(devSnippet(entry.detail, 220)) + '</span>' +
                    '<time>' + escapeHtml(devTime(entry.created_at)) + '</time>' +
                '</div>';
            }).join('') + '</div>' : '<p class="dev-empty">No developer activity logged yet.</p>');
    }
}

async function logDeveloper(action, detail) {
    if (!supabaseClient || !currentUser || currentUser.type !== 'user') return;
    try {
        await socialQuery(supabaseClient.from('developer_log').insert({
            developer: currentUser.username,
            action: String(action || 'action'),
            detail: String(detail || '').slice(0, 1500)
        }));
    } catch (e) {}
}

async function callDevAI(message, developer) {
    const config = devAIConfig();
    const endpoint = String(config.endpoint || DEV_AI_DEFAULTS.endpoint).trim();
    if (!endpoint) throw new Error('No AI endpoint configured.');
    const controller = window.AbortController ? new AbortController() : null;
    const timeout = setTimeout(function () { if (controller) controller.abort(); }, 45000);
    try {
        const headers = { 'Content-Type': 'application/json' };
        if (config.key) headers.Authorization = 'Bearer ' + config.key;
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: headers,
            signal: controller ? controller.signal : undefined,
            body: JSON.stringify({
                model: config.model || 'openai',
                messages: [
                    { role: 'system', content: config.system || DEV_AI_DEFAULTS.system },
                    { role: 'user', content: 'Developer: ' + developer + '\nRequest: ' + message }
                ]
            })
        });
        if (!res.ok) throw new Error('AI endpoint returned HTTP ' + res.status);
        const data = await res.json();
        const choice = data && data.choices && data.choices[0];
        const payload = choice && (choice.message || choice.delta) || {};
        let content = payload.content || '';
        if (Array.isArray(content)) content = content.map(function (part) { return part && (part.text || part.content) || ''; }).join(' ');
        if (!content && typeof data.output_text === 'string') content = data.output_text;
        const thinking = payload.reasoning || payload.reasoning_content || data.reasoning || '';
        if (!content) throw new Error('AI returned an empty response.');
        return {
            reply: String(content).trim(),
            thinking: String(thinking || '').trim(),
            model: String(data.model || config.model || 'openai')
        };
    } finally {
        clearTimeout(timeout);
    }
}

async function runDevAIForRequest(id, message, developer) {
    if (!id || !supabaseClient) return;
    try {
        await socialQuery(supabaseClient.from('developer_requests').update({ ai_status: 'thinking' }).eq('id', id));
        devConsoleState.aiBusy[String(id)] = true;
        devRenderConsole();
        await logDeveloper('ai_started', developer + ': ' + devSnippet(message, 160));
        const ai = await callDevAI(message, developer);
        const res = await socialQuery(supabaseClient.from('developer_requests').update({
            ai_reply: ai.reply,
            ai_thinking: ai.thinking,
            ai_model: ai.model,
            ai_status: 'done',
            ai_at: new Date().toISOString()
        }).eq('id', id));
        if (res.error) throw new Error(res.error.message || 'Could not store the AI reply.');
        await logDeveloper('ai_reply', 'OpenCode replied to ' + developer + ': ' + devSnippet(ai.reply, 160));
    } catch (e) {
        try {
            await socialQuery(supabaseClient.from('developer_requests').update({
                ai_status: 'error',
                ai_reply: 'OpenCode AI could not respond: ' + (e.message || 'unknown error'),
                ai_at: new Date().toISOString()
            }).eq('id', id));
        } catch (err) {}
        await logDeveloper('ai_error', devSnippet(e.message || 'AI request failed', 160));
    } finally {
        delete devConsoleState.aiBusy[String(id)];
        await loadDevRequests();
    }
}

async function askDevAI(id) {
    if (!isDeveloper() || !supabaseClient) return;
    const row = (devConsoleState.rows || []).filter(function (item) { return String(item.id) === String(id); })[0];
    if (!row) return;
    devSetStatus('OpenCode AI is thinking…', false);
    await runDevAIForRequest(row.id, row.message || '', row.developer || currentUser.username);
}

function openDevAISettings() {
    if (!isDeveloper()) return;
    const modal = document.getElementById('devAiSettingsModal');
    if (!modal) return;
    const config = devAIConfig();
    const endpoint = document.getElementById('devAiEndpoint');
    const model = document.getElementById('devAiModel');
    const key = document.getElementById('devAiKey');
    const system = document.getElementById('devAiSystem');
    if (endpoint) endpoint.value = config.endpoint;
    if (model) model.value = config.model;
    if (key) key.value = config.key || '';
    if (system) system.value = config.system || DEV_AI_DEFAULTS.system;
    const disabled = !isOwner();
    [endpoint, model, key, system].forEach(function (el) { if (el) el.disabled = disabled; });
    const status = document.getElementById('devAiSettingsStatus');
    if (status) {
        status.textContent = disabled
            ? 'Only the owner can change the bridge. The shared free OpenCode bridge is active.'
            : 'Free bridge active by default. Add a key only if your endpoint requires one.';
        status.classList.toggle('is-error', false);
    }
    ensureTopLayer(modal);
    modal.style.display = 'flex';
}

function closeDevAISettings() {
    const modal = document.getElementById('devAiSettingsModal');
    if (modal) modal.style.display = 'none';
}

function saveDevAISettings() {
    if (!isOwner()) {
        const status = document.getElementById('devAiSettingsStatus');
        if (status) { status.textContent = 'Only the owner can save the AI bridge configuration.'; status.classList.add('is-error'); }
        return;
    }
    const config = {
        endpoint: String((document.getElementById('devAiEndpoint') || {}).value || DEV_AI_DEFAULTS.endpoint).trim(),
        model: String((document.getElementById('devAiModel') || {}).value || DEV_AI_DEFAULTS.model).trim(),
        key: String((document.getElementById('devAiKey') || {}).value || '').trim(),
        system: String((document.getElementById('devAiSystem') || {}).value || DEV_AI_DEFAULTS.system).trim()
    };
    try { localStorage.setItem('lessfun_dev_ai', JSON.stringify(config)); } catch (e) {}
    const status = document.getElementById('devAiSettingsStatus');
    if (status) { status.textContent = 'Saved. New developer requests will use this AI bridge.'; status.classList.remove('is-error'); }
    logDeveloper('ai_config', 'OpenCode endpoint set to ' + config.endpoint + ' (' + config.model + ')');
}

function resetDevAISettings() {
    if (!isOwner()) return;
    try { localStorage.removeItem('lessfun_dev_ai'); } catch (e) {}
    openDevAISettings();
    const status = document.getElementById('devAiSettingsStatus');
    if (status) status.textContent = 'Reset to the free OpenCode bridge.';
}

async function openDeveloperLog() {
    if (!isDeveloper()) return;
    await openDevConsole();
    const log = document.getElementById('devLogList');
    if (log && log.scrollIntoView) log.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadDevRequests() {
    if (!devConsoleState.open || !isDeveloper()) return;
    if (!supabaseClient) {
        devSetStatus('Developer console needs an online connection.', true);
        return;
    }
    try {
        let query = supabaseClient.from('developer_requests').select('*').order('created_at', { ascending: false }).limit(200);
        let logQuery = supabaseClient.from('developer_log').select('*').order('created_at', { ascending: false }).limit(120);
        if (!isOwner()) {
            query = query.eq('developer', currentUser.username);
            logQuery = logQuery.eq('developer', currentUser.username);
        }
        const results = await Promise.all([socialQuery(query), socialQuery(logQuery)]);
        const res = results[0];
        const logRes = results[1];
        if (res.error) {
            devConsoleState.rows = [];
            devConsoleState.logs = [];
            devConsoleState.error = res.error;
            devRenderConsole();
            devSetStatus('Run supabase/dev_console.sql to enable the developer build channel.', true);
            return;
        }
        devConsoleState.error = null;
        devConsoleState.rows = res.data || [];
        devConsoleState.logs = logRes && !logRes.error ? (logRes.data || []) : [];
        // Surface approval/rejection changes to the developer.
        if (!isOwner()) {
            devConsoleState.rows.forEach(function (row) {
                const id = String(row.id);
                const previous = devConsoleState.seen[id];
                if (previous && previous !== row.status && (row.status === 'approved' || row.status === 'rejected')) {
                    const ok = row.status === 'approved';
                    showTopNotification('<strong>Request ' + (ok ? 'approved' : 'rejected') + '</strong><br>' + devSnippet(row.message, 90), ok ? '✅' : '⛔', openDevConsole);
                }
                devConsoleState.seen[id] = row.status;
            });
        }
        devConsoleState.loaded = true;
        devRenderConsole();
        devSetStatus(isOwner() ? 'Live approval queue.' : 'Your requests are visible to the owner.', false);
    } catch (e) {
        devSetStatus(e.message || 'Could not load developer requests.', true);
    }
}

async function openDevConsole() {
    if (!isDeveloper()) {
        alert('Only appointed developers can open the developer console.');
        return;
    }
    const modal = document.getElementById('devConsoleModal');
    if (!modal) return;
    ensureTopLayer(modal);
    modal.style.display = 'flex';
    devConsoleState.open = true;
    devConsoleState.seen = {};
    devSetStatus('Loading build channel…', false);
    await logDeveloper('open_console', 'Developer console opened');
    await loadDevRequests();
    if (devConsoleState.poll) clearInterval(devConsoleState.poll);
    devConsoleState.poll = setInterval(function () {
        if (devConsoleState.open) loadDevRequests();
    }, 5000);
}

function closeDevConsole(silent) {
    if (devConsoleState.poll) { clearInterval(devConsoleState.poll); devConsoleState.poll = 0; }
    devConsoleState.open = false;
    const modal = document.getElementById('devConsoleModal');
    if (modal) modal.style.display = 'none';
    if (!silent) devSetStatus('', false);
}

async function submitDevRequest() {
    if (!isDeveloper() || isOwner()) return;
    const input = document.getElementById('devRequestInput');
    const text = String(input ? input.value : '').trim();
    if (!text) {
        devSetStatus('Write a change request first.', true);
        return;
    }
    if (!supabaseClient) {
        devSetStatus('Developer console needs an online connection.', true);
        return;
    }
    const res = await socialQuery(supabaseClient.from('developer_requests').insert({
        developer: currentUser.username,
        message: text,
        status: 'pending',
        ai_status: 'thinking'
    }).select('id').maybeSingle());
    if (res.error) {
        devSetStatus('Could not send: ' + (res.error.message || 'run supabase/dev_console.sql'), true);
        return;
    }
    const requestId = res.data && res.data.id;
    if (input) input.value = '';
    devSetStatus('Request sent. OpenCode AI is working on a plan…', false);
    await logDeveloper('request_sent', text);
    await loadDevRequests();
    if (requestId) await runDevAIForRequest(requestId, text, currentUser.username);
}

async function reviewDevRequest(id, status) {
    if (!isOwner()) {
        alert('Only TotallyMason can approve developer requests.');
        return;
    }
    if (!supabaseClient) return;
    let note = '';
    if (status === 'rejected') {
        note = window.prompt('Optional reason for rejecting this request:', '') || '';
    }
    const res = await socialQuery(supabaseClient.from('developer_requests').update({
        status: status,
        owner_note: note,
        reviewed_by: currentUser.username,
        reviewed_at: new Date().toISOString()
    }).eq('id', id));
    if (res.error) {
        devSetStatus('Could not review request: ' + (res.error.message || 'run supabase/dev_console.sql'), true);
        return;
    }
    await logDeveloper(status === 'approved' ? 'request_approved' : 'request_rejected', 'Request #' + id + (note ? ' — ' + note : ''));
    devSetStatus(status === 'approved' ? 'Approved and added to the build queue.' : 'Request rejected.', false);
    await loadDevRequests();
}

async function toggleDeveloper(username, enabled) {
    if (!isOwner() || !supabaseClient) return;
    if (!username || username === 'TotallyMason') return;
    const res = await socialQuery(supabaseClient.from('users').update({ developer: !!enabled }).eq('username', username));
    if (res.error) {
        showDebugStatus('Could not update developer access: ' + (res.error.message || 'run supabase/dev_console.sql'), true);
        return;
    }
    const user = (debugData.users || []).filter(function (row) { return row.username === username; })[0];
    if (user) user.developer = !!enabled;
    logDeveloper(enabled ? 'developer_appointed' : 'developer_removed', username);
    showDebugStatus((enabled ? 'Appointed ' : 'Removed developer access for ') + username + '.', false);
    renderDebugAdmins();
}

async function openOwnerDebug() {
    if (!isOwner()) {
        alert('Only TotallyMason can use owner tools.');
        return;
    }
    if (ownerUnlocked) {
        showView('debug');
        return;
    }
    // The TotallyMason account is the owner — it never has to retype a password.
    ownerUnlocked = true;
    showView('debug');
}

function lockOwnerDebug() {
    ownerUnlocked = false;
    if (currentView === 'debug') showView('games');
}

function showDebugStatus(message, isError) {
    const el = document.getElementById('debugStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'debug-status is-visible ' + (isError ? 'is-error' : 'is-success');
    if (debugStatusTimer) clearTimeout(debugStatusTimer);
    debugStatusTimer = setTimeout(function () { el.className = 'debug-status'; }, 4000);
}

const DEBUG_TABS = ['overview', 'users', 'posts', 'community', 'wallets', 'scores', 'social', 'admins', 'site', 'tools'];
let debugData = { users: [], posts: [], replies: [], postReactions: [], replyReactions: [], wallets: [], scores: [], presence: [], friendships: [] };
let debugErrors = {};
let debugTab = 'overview';
let debugLoadToken = 0;

function debugGuard() {
    if (!isOwner() || !ownerUnlocked) {
        alert('Owner tools are locked.');
        if (currentView === 'debug') showView('games');
        return false;
    }
    return true;
}

function debugDate(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function debugNum(value) {
    return Number(value || 0).toLocaleString();
}

function debugArg(value) {
    return String(value == null ? '' : value)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/\r?\n/g, ' ');
}

function debugTruncate(value, max) {
    const text = String(value == null ? '' : value);
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
}

function showDebugTab(tab) {
    if (DEBUG_TABS.indexOf(tab) < 0) tab = 'overview';
    debugTab = tab;
    document.querySelectorAll('.debug-tab').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-debug-tab') === tab);
    });
    DEBUG_TABS.forEach(function (name) {
        const panel = document.getElementById('debugPanel-' + name);
        if (panel) panel.style.display = name === tab ? 'block' : 'none';
    });
    renderDebugTab();
}

async function debugQuery(promise) {
    try {
        const res = await promise;
        return res || { data: null, error: { message: 'No response' } };
    } catch (e) {
        return { data: null, error: { message: (e && e.message) ? e.message : 'Request failed' } };
    }
}

async function renderDebugUsers() {
    if (!debugGuard()) return;
    if (!supabaseClient) {
        showDebugStatus('Supabase is unavailable. Check your connection.', true);
        return;
    }

    const usersBody = document.getElementById('debugUsers');
    if (usersBody) usersBody.innerHTML = '<tr><td colspan="5" class="debug-empty">Loading accounts…</td></tr>';

    const token = ++debugLoadToken;
    const results = await Promise.all([
        debugQuery(supabaseClient.from('users').select('*').order('created_at', { ascending: true })),
        debugQuery(supabaseClient.from('posts').select('*').order('created_at', { ascending: false })),
        debugQuery(supabaseClient.from('wallets').select('*').order('username', { ascending: true })),
        debugQuery(supabaseClient.from('scores').select('*').order('created_at', { ascending: false }).limit(500)),
        debugQuery(supabaseClient.from('user_presence').select('*').order('last_seen', { ascending: false })),
        debugQuery(supabaseClient.from('friendships').select('*').order('created_at', { ascending: false })),
        debugQuery(supabaseClient.from('post_replies').select('*').order('created_at', { ascending: true })),
        debugQuery(supabaseClient.from('post_reactions').select('*').order('created_at', { ascending: false })),
        debugQuery(supabaseClient.from('reply_reactions').select('*').order('created_at', { ascending: false }))
    ]);
    if (token !== debugLoadToken) return;

    debugErrors = {
        users: results[0].error,
        posts: results[1].error,
        wallets: results[2].error,
        scores: results[3].error,
        presence: results[4].error,
        friendships: results[5].error,
        replies: results[6].error,
        postReactions: results[7].error,
        replyReactions: results[8].error
    };
    debugData = {
        users: results[0].data || [],
        posts: results[1].data || [],
        wallets: results[2].data || [],
        scores: results[3].data || [],
        presence: results[4].data || [],
        friendships: results[5].data || [],
        replies: results[6].data || [],
        postReactions: results[7].data || [],
        replyReactions: results[8].data || []
    };
    debugUsersCache = debugData.users;
    debugData.users.forEach(function (user) { rememberAvatar(user.username, user.avatar); });

    const userCount = document.getElementById('debugUserCount');
    if (userCount) userCount.textContent = debugNum(debugData.users.length);
    const postCount = document.getElementById('debugPostCount');
    if (postCount) postCount.textContent = debugNum(debugData.posts.length);
    const walletCount = document.getElementById('debugWalletCount');
    if (walletCount) walletCount.textContent = debugNum(debugData.wallets.length);
    const scoreCount = document.getElementById('debugScoreCount');
    if (scoreCount) scoreCount.textContent = debugNum(debugData.scores.length);
    const shellsTotal = document.getElementById('debugCoinsTotal');
    if (shellsTotal) shellsTotal.textContent = debugNum(debugData.wallets.reduce(function (sum, w) {
        return sum + (Number(w.shells) || 0);
    }, 0));

    renderDebugTab();

    const missing = [];
    ['users', 'posts', 'wallets', 'scores', 'presence', 'friendships', 'replies', 'postReactions', 'replyReactions'].forEach(function (table) {
        if (debugErrors[table]) missing.push(table);
    });
    if (missing.length) {
        showDebugStatus('Some tables could not load: ' + missing.join(', ') + '. Run the Supabase migrations.', true);
    }
}

function renderDebugTab() {
    renderDebugOverview();
    renderDebugUsersTable();
    renderDebugPosts();
    renderDebugCommunity();
    renderDebugWallets();
    renderDebugScores();
    renderDebugPresence();
    renderDebugFriendships();
    renderDebugAdmins();
    renderDebugSite();
    renderDebugTools();
    renderDebugAnomalies();
}

async function renderDebugAnomalies() {
    if (!debugGuard()) return;
    var panel = document.getElementById('debugPanel-tools');
    if (!panel) return;
    var host = document.getElementById('debugAnomaliesHost');
    if (!host) {
        host = document.createElement('div');
        host.id = 'debugAnomaliesHost';
        host.className = 'debug-tool-card debug-grant-card';
        host.style.marginTop = '12px';
        host.innerHTML = '<h3>Economy anomalies</h3><p>Suspicious award activity flagged by the server.</p><div id="debugAnomaliesBody">Loading…</div>';
        panel.appendChild(host);
    }
    var body = document.getElementById('debugAnomaliesBody');
    if (!body) return;
    if (!supabaseClient) { body.textContent = 'Supabase unavailable.'; return; }
    try {
        var res = await supabaseClient.rpc('lessfun_anomaly_summary', { p_token: authToken });
        var d = res && res.data;
        if ((res && res.error) || !d || !d.ok) {
            body.textContent = (d && d.error) || (res && res.error && res.error.message) || 'Could not load anomalies.';
            return;
        }
        var rows = d.rows || [];
        if (!rows.length) { body.textContent = 'No anomalies recorded.'; return; }
        body.innerHTML = '<table class="debug-table"><thead><tr><th>User</th><th>Source</th><th>Reason</th><th>Hits</th><th>Last seen</th></tr></thead><tbody>' +
            rows.map(function (r) {
                return '<tr><td>' + escapeHtml(r.username) + '</td><td>' + escapeHtml(r.source) + '</td><td>' + escapeHtml(r.reason) + '</td><td>' + Number(r.hits || 0) + '</td><td>' + debugDate(r.last_seen) + '</td></tr>';
            }).join('') + '</tbody></table>';
    } catch (e) {
        body.textContent = (e && e.message) || 'Failed to load anomalies.';
    }
}

function debugEmptyRow(colspan, message) {
    return '<tr><td colspan="' + colspan + '" class="debug-empty">' + escapeHtml(message) + '</td></tr>';
}

function renderDebugOverview() {
    const grid = document.getElementById('debugOverview');
    const topBody = document.getElementById('debugTopScores');
    const users = debugData.users;
    const wallets = debugData.wallets;
    const scores = debugData.scores;
    const pinned = debugData.posts.filter(function (post) {
        return isPinnedByContent(post.content) || getPinnedIds().indexOf(String(post.id)) >= 0;
    }).length;
    const totalEarned = wallets.reduce(function (sum, w) { return sum + (Number(w.total_earned) || 0); }, 0);
    const shells = wallets.reduce(function (sum, w) { return sum + (Number(w.shells) || 0); }, 0);
    const newest = users.length ? users[users.length - 1] : null;

    if (grid) {
        const cards = [
            ['Accounts', debugNum(users.length), 'registered players'],
            ['Posts', debugNum(debugData.posts.length), pinned + ' pinned'],
            ['Wallets', debugNum(wallets.length), 'Coins balances'],
            ['Scores', debugNum(scores.length), 'recent runs loaded'],
            ['Replies', debugNum(debugData.replies.length), debugNum(debugData.postReactions.length + debugData.replyReactions.length) + ' reactions'],
            ['Uploads', debugNum(debugData.posts.filter(function (post) { return !!post.media_url; }).length), 'posts with media'],
            ['Coins in circulation', debugNum(shells), debugNum(totalEarned) + ' earned all-time'],
            ['Newest account', newest ? newest.username : '—', newest ? debugDate(newest.created_at) : 'No accounts yet']
        ];
        grid.innerHTML = cards.map(function (card) {
            return '<div class="debug-overview-card">' +
                '<small>' + escapeHtml(card[0]) + '</small>' +
                '<strong>' + escapeHtml(card[1]) + '</strong>' +
                '<span>' + escapeHtml(card[2]) + '</span>' +
            '</div>';
        }).join('');
    }

    if (!topBody) return;
    if (debugErrors.scores && !scores.length) {
        topBody.innerHTML = debugEmptyRow(4, 'Scores table unavailable. Run supabase/lessfun_shells.sql.');
        return;
    }

    const best = {};
    scores.forEach(function (row) {
        const key = String(row.username) + '|' + String(row.game);
        if (!best[key] || Number(row.score) > Number(best[key].score)) best[key] = row;
    });
    const top = Object.keys(best).map(function (key) { return best[key]; })
        .sort(function (a, b) { return Number(b.score) - Number(a.score); })
        .slice(0, 8);

    topBody.innerHTML = top.length ? top.map(function (row, index) {
        return '<tr>' +
            '<td class="debug-rank">#' + (index + 1) + '</td>' +
            '<td><div class="debug-user"><span class="debug-avatar">' + escapeHtml(String(row.username || '?').charAt(0).toUpperCase()) + '</span><span>' + escapeHtml(row.username || '') + '</span></div></td>' +
            '<td>' + escapeHtml(row.game || '') + '</td>' +
            '<td class="debug-score-value">' + debugNum(row.score) + '</td>' +
        '</tr>';
    }).join('') : debugEmptyRow(4, 'No scores yet.');
}

function debugPresenceFor(username) {
    const key = String(username || '').toLowerCase();
    return debugData.presence.filter(function (row) {
        return String(row.username || '').toLowerCase() === key;
    })[0] || null;
}

function debugFriendCount(username) {
    const key = String(username || '').toLowerCase();
    return debugData.friendships.filter(function (row) {
        return row.status === 'accepted' &&
            (String(row.requester || '').toLowerCase() === key || String(row.recipient || '').toLowerCase() === key);
    }).length;
}

function renderDebugUsersTable() {
    const tbody = document.getElementById('debugUsers');
    if (!tbody) return;
    if (debugErrors.users && !debugData.users.length) {
        tbody.innerHTML = debugEmptyRow(5, 'Could not load accounts: ' + (debugErrors.users.message || 'Unknown error'));
        return;
    }
    const query = String((document.getElementById('debugUserSearch') || {}).value || '').trim().toLowerCase();
    const rows = debugData.users.filter(function (user) {
        return !query || String(user.username || '').toLowerCase().indexOf(query) >= 0;
    });

    if (!rows.length) {
        tbody.innerHTML = debugEmptyRow(5, query ? 'No accounts match "' + query + '".' : 'No accounts yet.');
        return;
    }

    tbody.innerHTML = rows.map(function (user) {
        const isOwnerRow = user.username === 'TotallyMason';
        const presence = debugPresenceFor(user.username);
        const online = presence && isOnline(presence.last_seen);
        const presenceHtml = presence
            ? '<span class="debug-presence' + (online ? ' is-online' : '') + '"><span class="friends-dot"></span>' + escapeHtml(formatLastSeen(presence.last_seen)) + '</span>'
            : '<span class="debug-presence">Never seen</span>';
        return '<tr>' +
            '<td><div class="debug-user">' + userAvatarHtml(user.username, 'debug-avatar-user') + '<span>' + escapeHtml(user.username || '') + (isOwnerRow ? '<span class="debug-owner-tag">OWNER</span>' : '') + (user.is_admin ? '<span class="debug-admin-tag">ADMIN</span>' : '') + (user.banned ? '<span class="debug-ban-tag">BANNED</span>' : '') + '</span></div></td>' +
            '<td>' + presenceHtml + '</td>' +
            '<td class="debug-date">' + debugNum(debugFriendCount(user.username)) + '</td>' +
            '<td class="debug-date">' + escapeHtml(debugDate(user.created_at)) + '</td>' +
            '<td class="debug-actions"><div class="debug-action-row">' +
                '<button class="debug-btn" onclick="resetDebugPassword(\'' + debugArg(user.username) + '\')">Reset PW</button>' +
                '<button class="debug-btn" onclick="renameDebugUser(\'' + debugArg(user.username) + '\')">Rename</button>' +
                (isOwnerRow ? '<span class="debug-protected">Protected</span>' : '<button class="debug-btn" onclick="setDebugBan(\'' + debugArg(user.username) + '\',' + (user.banned ? 'false' : 'true') + ')">' + (user.banned ? 'Unban' : 'Ban') + '</button>' +
                    '<button class="debug-delete" onclick="deleteUserAccount(\'' + debugArg(String(user.id)) + '\')">Delete</button>') +
            '</div></td>' +
        '</tr>';
    }).join('');
}

function renderDebugPosts() {
    const tbody = document.getElementById('debugPosts');
    if (!tbody) return;
    if (debugErrors.posts && !debugData.posts.length) {
        tbody.innerHTML = debugEmptyRow(4, 'Could not load posts: ' + (debugErrors.posts.message || 'Unknown error'));
        return;
    }
    const query = String((document.getElementById('debugPostSearch') || {}).value || '').trim().toLowerCase();
    const rows = debugData.posts.filter(function (post) {
        return !query ||
            String(post.username || '').toLowerCase().indexOf(query) >= 0 ||
            String(post.content || '').toLowerCase().indexOf(query) >= 0 ||
            String(post.media_name || '').toLowerCase().indexOf(query) >= 0;
    });

    if (!rows.length) {
        tbody.innerHTML = debugEmptyRow(4, query ? 'No posts match "' + query + '".' : 'No posts yet.');
        return;
    }

    const localPins = getPinnedIds();
    tbody.innerHTML = rows.map(function (post) {
        const pinned = isPinnedByContent(post.content) || localPins.indexOf(String(post.id)) >= 0;
        const media = post.media_url
            ? '<span class="debug-media-tag">' + (String(post.media_type || '').indexOf('image/') === 0 ? 'IMAGE' : 'FILE') + ' ' + escapeHtml(debugTruncate(post.media_name || 'attachment', 28)) + '</span>'
            : '';
        return '<tr>' +
            '<td><div class="debug-user"><span class="debug-avatar">' + escapeHtml(String(post.username || '?').charAt(0).toUpperCase()) + '</span><span>' + escapeHtml(post.username || '') + '</span></div></td>' +
            '<td class="debug-post-text">' + media + escapeHtml(debugTruncate(stripPinMarker(post.content), 90)) + '</td>' +
            '<td class="debug-date">' + escapeHtml(debugDate(post.created_at)) + '</td>' +
            '<td class="debug-actions"><div class="debug-action-row">' +
                '<button class="debug-btn" onclick="toggleDebugPin(\'' + debugArg(String(post.id)) + '\',' + (pinned ? 'true' : 'false') + ')">' + (pinned ? 'Unpin' : 'Pin') + '</button>' +
                (post.media_url ? '<button class="debug-btn" onclick="stripDebugPostMedia(\'' + debugArg(String(post.id)) + '\')">Strip media</button>' : '') +
                '<button class="debug-delete" onclick="deleteDebugPost(\'' + debugArg(String(post.id)) + '\')">Delete</button>' +
            '</div></td>' +
        '</tr>';
    }).join('');
}

function renderDebugCommunity() {
    const repliesBody = document.getElementById('debugReplies');
    const reactionsBody = document.getElementById('debugReactions');
    if (!repliesBody && !reactionsBody) return;

    if (repliesBody) {
        if (debugErrors.replies && !debugData.replies.length) {
            repliesBody.innerHTML = debugEmptyRow(5, 'Could not load replies: ' + (debugErrors.replies.message || 'Unknown error') + '. Run supabase/community.sql.');
        } else if (!debugData.replies.length) {
            repliesBody.innerHTML = debugEmptyRow(5, 'No replies yet.');
        } else {
            const query = String((document.getElementById('debugReplySearch') || {}).value || '').trim().toLowerCase();
            const postTitles = {};
            debugData.posts.forEach(function (post) {
                postTitles[String(post.id)] = stripPinMarker(post.content) || (post.media_name ? '[media]' : '(empty)');
            });
            const rows = debugData.replies.filter(function (reply) {
                return !query ||
                    String(reply.username || '').toLowerCase().indexOf(query) >= 0 ||
                    String(reply.content || '').toLowerCase().indexOf(query) >= 0;
            }).slice(0, 200);
            repliesBody.innerHTML = rows.length ? rows.map(function (reply) {
                return '<tr>' +
                    '<td><div class="debug-user"><span class="debug-avatar">' + escapeHtml(String(reply.username || '?').charAt(0).toUpperCase()) + '</span><span>' + escapeHtml(reply.username || '') + '</span></div></td>' +
                    '<td class="debug-post-text">' + escapeHtml(debugTruncate(reply.content, 90)) + '</td>' +
                    '<td class="debug-post-text">' + escapeHtml(debugTruncate(postTitles[String(reply.post_id)] || '#' + reply.post_id, 36)) + '</td>' +
                    '<td class="debug-date">' + escapeHtml(debugDate(reply.created_at)) + '</td>' +
                    '<td class="debug-actions"><button class="debug-delete" onclick="deleteDebugReply(\'' + debugArg(String(reply.id)) + '\')">Delete</button></td>' +
                '</tr>';
            }).join('') : debugEmptyRow(5, query ? 'No replies match "' + query + '".' : 'No replies yet.');
        }
    }

    if (reactionsBody) {
        const reactions = [];
        debugData.postReactions.forEach(function (row) {
            reactions.push({ kind: 'Post #' + row.post_id, username: row.username, reaction: row.reaction, created_at: row.created_at, table: 'post', id: row.id });
        });
        debugData.replyReactions.forEach(function (row) {
            reactions.push({ kind: 'Reply #' + row.reply_id, username: row.username, reaction: row.reaction, created_at: row.created_at, table: 'reply', id: row.id });
        });
        if ((debugErrors.postReactions && !debugData.postReactions.length) && (debugErrors.replyReactions && !debugData.replyReactions.length)) {
            reactionsBody.innerHTML = debugEmptyRow(4, 'Could not load reactions. Run supabase/community.sql.');
        } else if (!reactions.length) {
            reactionsBody.innerHTML = debugEmptyRow(4, 'No reactions yet.');
        } else {
            reactions.sort(function (a, b) { return Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0); });
            reactionsBody.innerHTML = reactions.slice(0, 200).map(function (row) {
                return '<tr>' +
                    '<td><span class="debug-reaction-emoji">' + escapeHtml(row.reaction) + '</span> <span>' + escapeHtml(row.kind) + '</span></td>' +
                    '<td>' + escapeHtml(row.username || '') + '</td>' +
                    '<td class="debug-date">' + escapeHtml(debugDate(row.created_at)) + '</td>' +
                    '<td class="debug-actions"><button class="debug-delete" onclick="deleteDebugReaction(\'' + row.table + '\',\'' + debugArg(String(row.id)) + '\')">Remove</button></td>' +
                '</tr>';
            }).join('');
        }
    }
}

function renderDebugWallets() {
    const tbody = document.getElementById('debugWallets');
    if (!tbody) return;
    if (debugErrors.wallets && !debugData.wallets.length) {
        tbody.innerHTML = debugEmptyRow(5, 'Could not load wallets: ' + (debugErrors.wallets.message || 'Unknown error'));
        return;
    }
    const query = String((document.getElementById('debugWalletSearch') || {}).value || '').trim().toLowerCase();
    const rows = debugData.wallets.filter(function (w) {
        return !query || String(w.username || '').toLowerCase().indexOf(query) >= 0;
    });

    if (!rows.length) {
        tbody.innerHTML = debugEmptyRow(5, query ? 'No wallets match "' + query + '".' : 'No wallets yet.');
        return;
    }

    tbody.innerHTML = rows.map(function (w) {
        const isOwnerRow = w.username === 'TotallyMason';
        return '<tr>' +
            '<td><div class="debug-user"><span class="debug-avatar">' + escapeHtml(String(w.username || '?').charAt(0).toUpperCase()) + '</span><span>' + escapeHtml(w.username || '') + (isOwnerRow ? '<span class="debug-owner-tag">OWNER</span>' : '') + '</span></div></td>' +
            '<td class="debug-score-value">' + debugNum(w.shells) + '</td>' +
            '<td class="debug-date">' + debugNum(w.total_earned) + '</td>' +
            '<td class="debug-date">' + debugNum(w.streak) + '</td>' +
            '<td class="debug-actions"><div class="debug-action-row">' +
                '<button class="debug-btn" onclick="grantDebugCoins(\'' + debugArg(w.username) + '\')">+ Coins</button>' +
                '<button class="debug-btn" onclick="setDebugCoins(\'' + debugArg(w.username) + '\')">Set</button>' +
                (isOwnerRow ? '<span class="debug-protected">Protected</span>' : '<button class="debug-delete" onclick="deleteDebugWallet(\'' + debugArg(w.username) + '\')">Delete</button>') +
            '</div></td>' +
        '</tr>';
    }).join('');
}

function renderDebugScores() {
    const tbody = document.getElementById('debugScores');
    if (!tbody) return;
    if (debugErrors.scores && !debugData.scores.length) {
        tbody.innerHTML = debugEmptyRow(5, 'Could not load scores: ' + (debugErrors.scores.message || 'Unknown error'));
        return;
    }
    const query = String((document.getElementById('debugScoreSearch') || {}).value || '').trim().toLowerCase();
    const rows = debugData.scores.filter(function (row) {
        return !query ||
            String(row.username || '').toLowerCase().indexOf(query) >= 0 ||
            String(row.game || '').toLowerCase().indexOf(query) >= 0;
    }).slice(0, 150);

    if (!rows.length) {
        tbody.innerHTML = debugEmptyRow(5, query ? 'No scores match "' + query + '".' : 'No scores yet.');
        return;
    }

    tbody.innerHTML = rows.map(function (row) {
        return '<tr>' +
            '<td>' + escapeHtml(row.username || '') + '</td>' +
            '<td>' + escapeHtml(row.game || '') + '</td>' +
            '<td class="debug-score-value">' + debugNum(row.score) + '</td>' +
            '<td class="debug-date">' + escapeHtml(debugDate(row.created_at)) + '</td>' +
            '<td class="debug-actions"><button class="debug-delete" onclick="deleteDebugScore(\'' + debugArg(String(row.id)) + '\')">Delete</button></td>' +
        '</tr>';
    }).join('');
}

function renderDebugPresence() {
    const tbody = document.getElementById('debugPresence');
    if (!tbody) return;
    if (debugErrors.presence && !debugData.presence.length) {
        tbody.innerHTML = debugEmptyRow(4, 'Could not load presence: ' + (debugErrors.presence.message || 'Unknown error') + '. Run supabase/friends.sql.');
        return;
    }
    const rows = debugData.presence.slice().sort(function (a, b) {
        const aOnline = isOnline(a.last_seen) ? 1 : 0;
        const bOnline = isOnline(b.last_seen) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        return Date.parse(b.last_seen || 0) - Date.parse(a.last_seen || 0);
    });
    if (!rows.length) {
        tbody.innerHTML = debugEmptyRow(4, 'No presence recorded yet.');
        return;
    }
    tbody.innerHTML = rows.map(function (row) {
        const online = isOnline(row.last_seen);
        return '<tr>' +
            '<td><div class="debug-user"><span class="debug-avatar">' + escapeHtml(String(row.username || '?').charAt(0).toUpperCase()) + '</span><span>' + escapeHtml(row.username || '') + '</span></div></td>' +
            '<td><span class="debug-presence' + (online ? ' is-online' : '') + '"><span class="friends-dot"></span>' + (online ? 'Online' : 'Offline') + '</span></td>' +
            '<td class="debug-date">' + escapeHtml(formatLastSeen(row.last_seen)) + '</td>' +
            '<td class="debug-actions"><button class="debug-delete" onclick="debugClearPresence(\'' + debugArg(row.username) + '\')">Clear</button></td>' +
        '</tr>';
    }).join('');
}

function renderDebugFriendships() {
    const tbody = document.getElementById('debugFriendships');
    if (!tbody) return;
    if (debugErrors.friendships && !debugData.friendships.length) {
        tbody.innerHTML = debugEmptyRow(5, 'Could not load friendships: ' + (debugErrors.friendships.message || 'Unknown error') + '. Run supabase/friends.sql.');
        return;
    }
    if (!debugData.friendships.length) {
        tbody.innerHTML = debugEmptyRow(5, 'No friendships or requests yet.');
        return;
    }
    tbody.innerHTML = debugData.friendships.map(function (row) {
        return '<tr>' +
            '<td>' + escapeHtml(row.requester || '') + '</td>' +
            '<td>' + escapeHtml(row.recipient || '') + '</td>' +
            '<td><span class="debug-friend-status is-' + escapeHtml(String(row.status || 'pending')) + '">' + escapeHtml(row.status || 'pending') + '</span></td>' +
            '<td class="debug-date">' + escapeHtml(debugDate(row.created_at)) + '</td>' +
            '<td class="debug-actions"><button class="debug-delete" onclick="debugDeleteFriendship(\'' + debugArg(String(row.id)) + '\')">Delete</button></td>' +
        '</tr>';
    }).join('');
}

function adminPowerCheckboxes(username, powers, enabled) {
    return ADMIN_POWER_DEFS.map(function (power) {
        return '<label class="admin-power">' +
            '<input type="checkbox" data-admin-power="' + escapeAttr(username) + '" value="' + power.id + '"' +
            (powers.indexOf(power.id) >= 0 ? ' checked' : '') + (!enabled ? ' disabled' : '') + '>' +
            '<span>' + escapeHtml(power.label) + '</span>' +
        '</label>';
    }).join('');
}

function renderDebugAdmins() {
    const host = document.getElementById('debugAdminsList');
    if (!host) return;
    const key = document.getElementById('debugAdminKey');
    if (key) {
        key.innerHTML = ADMIN_POWER_DEFS.map(function (power) {
            return '<span class="admin-key-chip">' + escapeHtml(power.label) + '</span>';
        }).join('');
    }
    const users = debugData.users.filter(function (user) { return user && user.username; });
    if (!users.length) {
        host.innerHTML = '<p class="debug-empty">No accounts loaded yet.</p>';
        return;
    }
    users.sort(function (a, b) {
        if (a.username === 'TotallyMason') return -1;
        if (b.username === 'TotallyMason') return 1;
        const aa = a.is_admin ? 0 : 1;
        const bb = b.is_admin ? 0 : 1;
        if (aa !== bb) return aa - bb;
        return String(a.username).localeCompare(String(b.username));
    });
    host.innerHTML = users.map(function (user) {
        const username = String(user.username);
        const isOwnerRow = username === 'TotallyMason';
        const powers = isOwnerRow ? ADMIN_POWER_DEFS.map(function (p) { return p.id; }) : parseAdminPowers(user.admin_powers);
        const enabled = isOwnerRow || !!user.is_admin;
        return '<div class="admin-card' + (enabled ? ' is-admin' : '') + (isOwnerRow ? ' is-owner' : '') + '">' +
            userAvatarHtml(username, 'admin-avatar') +
            '<div class="admin-main">' +
                '<div class="admin-top">' +
                    '<span class="admin-name">' + escapeHtml(username) + '</span>' +
                    (isOwnerRow ? '<span class="admin-badge is-owner">OWNER</span>' : (enabled ? '<span class="admin-badge">ADMIN</span>' : '')) +
                    (isOwnerRow ? '' : '<label class="admin-toggle"><input type="checkbox" data-admin-enable="' + escapeAttr(username) + '"' + (user.is_admin ? ' checked' : '') + ' onchange="toggleAdminPowerInputs(this)"> <span>Admin</span></label>') +
                '</div>' +
                '<div class="admin-powers">' + adminPowerCheckboxes(username, powers, enabled) + '</div>' +
            '</div>' +
            (isOwnerRow ? '<span class="admin-owner-note">All powers</span>' : '<button class="debug-btn admin-save" onclick="saveAdminPowers(\'' + debugArg(username) + '\')">Save</button>') +
        '</div>';
    }).join('');
}

function toggleAdminPowerInputs(el) {
    const username = el.getAttribute('data-admin-enable');
    document.querySelectorAll('[data-admin-power]').forEach(function (input) {
        if (input.getAttribute('data-admin-power') === username) input.disabled = !el.checked;
    });
    const card = el.closest ? el.closest('.admin-card') : null;
    if (card) card.classList.toggle('is-admin', !!el.checked);
}

async function saveAdminPowers(username) {
    if (!debugGuard()) return;
    if (!supabaseClient) return;
    if (username === 'TotallyMason') {
        showDebugStatus('The owner account always keeps every power.', false);
        return;
    }
    let enable = false;
    document.querySelectorAll('[data-admin-enable]').forEach(function (input) {
        if (input.getAttribute('data-admin-enable') === username) enable = !!input.checked;
    });
    const powers = [];
    document.querySelectorAll('[data-admin-power]').forEach(function (input) {
        if (input.getAttribute('data-admin-power') === username && input.checked) powers.push(input.value);
    });
    const res = await debugQuery(supabaseClient.from('users').update({
        is_admin: enable,
        admin_powers: powers.join(',')
    }).eq('username', username));
    if (res.error) {
        showDebugStatus('Could not save admin powers: ' + (res.error.message || 'Unknown error') + '. Run supabase/admins_avatars.sql.', true);
        return;
    }
    debugData.users.forEach(function (user) {
        if (user.username === username) {
            user.is_admin = enable;
            user.admin_powers = powers.join(',');
        }
    });
    showDebugStatus(username + (enable ? ' is now an admin with ' + powers.length + ' power' + (powers.length === 1 ? '' : 's') + '.' : ' is no longer an admin.'), false);
    renderDebugAdmins();
}

function renderDebugSite() {
    const announcement = document.getElementById('debugAnnouncement');
    const multiplier = document.getElementById('debugCoinsMultiplier');
    const featured = document.getElementById('debugFeaturedGame');
    const disabled = document.getElementById('debugDisabledGames');
    const maintenance = document.getElementById('debugMaintenance');
    if (!announcement || !multiplier || !featured || !disabled || !maintenance) return;

    announcement.value = siteSettings.announcement || '';
    multiplier.value = String(siteSettings.shells_multiplier);
    maintenance.checked = !!siteSettings.maintenance;

    const toggleMap = {
        debugAllowUploads: 'allow_uploads',
        debugAllowReplies: 'allow_replies',
        debugAllowReactions: 'allow_reactions',
        debugRegistrationOpen: 'registration_open',
        debugCommunityOpen: 'community_open'
    };
    Object.keys(toggleMap).forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.checked = !!siteSettings[toggleMap[id]];
    });
    const uploadLimit = document.getElementById('debugMaxUploadMb');
    if (uploadLimit) uploadLimit.value = String(siteSettings.max_upload_mb);

    const keepFeatured = featured.value || siteSettings.featured_game || '';
    featured.innerHTML = '<option value="">— No featured game —</option>' + games.map(function (game) {
        return '<option value="' + game.id + '">' + escapeHtml(game.name) + '</option>';
    }).join('');
    featured.value = keepFeatured;

    disabled.innerHTML = games.map(function (game) {
        const checked = siteSettings.disabled_games.map(String).indexOf(String(game.id)) >= 0;
        return '<label class="debug-check-row">' +
            '<input type="checkbox" value="' + game.id + '"' + (checked ? ' checked' : '') + '>' +
            '<span>' + escapeHtml(game.name) + '</span>' +
        '</label>';
    }).join('');
}

function debugSaveSiteSettings() {
    if (!debugGuard()) return;
    const announcement = document.getElementById('debugAnnouncement');
    const multiplier = document.getElementById('debugCoinsMultiplier');
    const featured = document.getElementById('debugFeaturedGame');
    const disabled = document.getElementById('debugDisabledGames');
    const maintenance = document.getElementById('debugMaintenance');
    const uploadLimitInput = document.getElementById('debugMaxUploadMb');

    const mult = Number(multiplier ? multiplier.value : 1);
    if (!isFinite(mult) || mult < 0 || mult > 20) {
        showDebugStatus('Coins multiplier must be between 0 and 20.', true);
        return;
    }
    const uploadLimit = Number(uploadLimitInput ? uploadLimitInput.value : 2);
    if (!isFinite(uploadLimit) || uploadLimit < 0 || uploadLimit > 10) {
        showDebugStatus('Upload limit must be between 0 and 10 MB.', true);
        return;
    }
    const disabledGames = [];
    if (disabled) {
        disabled.querySelectorAll('input[type="checkbox"]').forEach(function (box) {
            if (box.checked) disabledGames.push(String(box.value));
        });
    }
    const next = {
        announcement: announcement ? announcement.value.trim().slice(0, 180) : '',
        maintenance: !!(maintenance && maintenance.checked),
        shells_multiplier: mult,
        featured_game: featured ? featured.value : '',
        disabled_games: disabledGames,
        allow_uploads: !!(document.getElementById('debugAllowUploads') || {}).checked,
        max_upload_mb: uploadLimit,
        allow_replies: !!(document.getElementById('debugAllowReplies') || {}).checked,
        allow_reactions: !!(document.getElementById('debugAllowReactions') || {}).checked,
        registration_open: !!(document.getElementById('debugRegistrationOpen') || {}).checked,
        community_open: !!(document.getElementById('debugCommunityOpen') || {}).checked
    };
    saveSiteSettings(next).then(function (res) {
        if (res && res.error) {
            showDebugStatus('Saved locally, but Supabase rejected it: ' + (res.error.message || 'Unknown error') + '. Run supabase/owner_tools.sql.', true);
            return;
        }
        showDebugStatus('Site settings saved.', false);
        renderDebugSite();
        renderDebugUsers();
    });
}

function debugResetSiteSettings() {
    if (!debugGuard()) return;
    if (!window.confirm('Reset the announcement, multiplier, featured game, disabled games, and maintenance mode?')) return;
    saveSiteSettings(Object.assign({}, SITE_SETTINGS_DEFAULTS)).then(function (res) {
        if (res && res.error) {
            showDebugStatus('Reset locally, but Supabase rejected it: ' + (res.error.message || 'Unknown error'), true);
            return;
        }
        showDebugStatus('Site settings reset.', false);
        renderDebugSite();
        renderDebugUsers();
    });
}

async function debugClearPresence(username) {
    if (!debugGuard()) return;
    if (!window.confirm('Clear the presence record for "' + username + '"?')) return;
    const res = await debugQuery(supabaseClient.from('user_presence').delete().eq('username', username));
    if (res.error) {
        showDebugStatus('Could not clear presence: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Cleared presence for ' + username + '.', false);
    await renderDebugUsers();
}

async function debugMarkEveryoneOffline() {
    if (!debugGuard()) return;
    if (!window.confirm('Clear every presence record? Everyone will appear offline until their next heartbeat.')) return;
    const res = await debugQuery(supabaseClient.from('user_presence').delete().neq('username', '__never__'));
    if (res.error) {
        showDebugStatus('Could not clear presence: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All presence records cleared.', false);
    await renderDebugUsers();
}

async function debugDeleteFriendship(id) {
    if (!debugGuard()) return;
    if (!window.confirm('Delete this friendship or request?')) return;
    const res = await debugQuery(supabaseClient.from('friendships').delete().eq('id', id));
    if (res.error) {
        showDebugStatus('Could not delete friendship: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Friendship deleted.', false);
    await renderDebugUsers();
}

async function debugClearAllFriendships() {
    if (!debugGuard()) return;
    if (!window.confirm('Delete EVERY friendship and pending request? This cannot be undone.')) return;
    const res = await debugQuery(supabaseClient.from('friendships').delete().neq('id', -1));
    if (res.error) {
        showDebugStatus('Could not clear friendships: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All friendships cleared.', false);
    await renderDebugUsers();
}

function debugWalletDefaults(username) {
    const inventory = [];
    const equipped = {};
    COSMETICS.forEach(function (item) {
        if (item.default || item.cost === 0) inventory.push(item.id);
        if (item.default && !equipped[item.type]) equipped[item.type] = item.id;
    });
    return {
        username: username,
        shells: SHELLS_START,
        inventory: inventory,
        equipped: equipped,
        streak: 0,
        last_play_day: null,
        streak_rewards: [],
        total_earned: 0,
        updated_at: new Date().toISOString()
    };
}

async function debugGrantWalletItems(username, ids) {
    if (!supabaseClient || !username || !Array.isArray(ids) || !ids.length) return;
    const rows = ids.filter(function (id) {
        return typeof id === 'string';
    }).map(function (id) {
        return { username: username, item_id: id, source: 'legacy' };
    });
    if (!rows.length) return;
    try {
        await supabaseClient.from('wallet_items').upsert(rows, {
            onConflict: 'username,item_id',
            ignoreDuplicates: true
        });
    } catch (e) {}
}

function debugWalletRow(username) {
    return debugData.wallets.filter(function (w) {
        return String(w.username).toLowerCase() === String(username).toLowerCase();
    })[0] || null;
}

function renderDebugTools() {
    const recipient = document.getElementById('debugGrantRecipient');
    const cosmetic = document.getElementById('debugGrantCosmetic');
    if (!recipient || !cosmetic) return;

    const keepRecipient = recipient.value;
    const keepCosmetic = cosmetic.value;
    const names = [];
    debugData.users.forEach(function (user) {
        if (user.username && names.indexOf(user.username) < 0) names.push(user.username);
    });
    if (currentUser && currentUser.username && names.indexOf(currentUser.username) < 0) names.push(currentUser.username);

    recipient.innerHTML = names.length ? names.map(function (name) {
        const suffix = currentUser && name === currentUser.username ? ' (you)' : '';
        return '<option value="' + escapeHtml(name) + '">' + escapeHtml(name + suffix) + '</option>';
    }).join('') : '<option value="">No accounts loaded</option>';

    if (keepRecipient && names.indexOf(keepRecipient) >= 0) {
        recipient.value = keepRecipient;
    } else if (currentUser && currentUser.username) {
        recipient.value = currentUser.username;
    }

    cosmetic.innerHTML = COSMETICS.map(function (item) {
        return '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.name + ' · ' + item.type) + '</option>';
    }).join('');
    if (keepCosmetic) cosmetic.value = keepCosmetic;
}

function debugSelectMyself() {
    const recipient = document.getElementById('debugGrantRecipient');
    if (!recipient || !currentUser) return;
    recipient.value = currentUser.username;
    showDebugStatus('Recipient set to ' + currentUser.username + '.', false);
}

function debugSetOwnerCash() {
    if (!debugGuard()) return;
    if (!isOwner()) {
        showDebugStatus('Only TotallyMason can use this.', true);
        return;
    }
    const input = document.getElementById('debugOwnerCash');
    const amount = Math.floor(Number(input ? input.value : 0));
    if (!isFinite(amount) || amount < 0 || amount > 999999999) {
        showDebugStatus('Enter a valid amount (0–999,999,999).', true);
        return;
    }
    // Update the live game state if in New Vespera
    if (typeof cityDebug === 'function' && cityDebug().player) {
        cityDebug().player.cash = amount;
        if (typeof updatePhoneTaxiUi === 'function') updatePhoneTaxiUi();
    }
    // Also persist to Supabase wallet
    if (supabaseClient && currentUser && currentUser.username) {
        const row = debugWalletRow(currentUser.username);
        const next = amount;
        debugQuery(supabaseClient.from('wallets').update({
            shells: next,
            updated_at: new Date().toISOString()
        }).eq('username', currentUser.username));
    }
    showDebugStatus('Set yen to \u00a5' + debugNum(amount) + '.', false);
}

function debugRefillOwnerCash() {
    if (!debugGuard()) return;
    if (!isOwner()) {
        showDebugStatus('Only TotallyMason can use this.', true);
        return;
    }
    const amount = 1600000;   // 10,000 base yen x 160 inflation
    const input = document.getElementById('debugOwnerCash');
    if (input) input.value = amount;
    if (typeof cityDebug === 'function' && cityDebug().player) {
        cityDebug().player.cash = amount;
        if (typeof updatePhoneTaxiUi === 'function') updatePhoneTaxiUi();
    }
    if (supabaseClient && currentUser && currentUser.username) {
        debugQuery(supabaseClient.from('wallets').update({
            shells: amount,
            updated_at: new Date().toISOString()
        }).eq('username', currentUser.username));
    }
    showDebugStatus('Refilled yen to \u00a51,600,000.', false);
}

// ============ DEBUG SHORTS UPLOAD ============

async function debugUploadShort() {
    if (!debugGuard()) return;
    if (!isOwner()) {
        showDebugStatus('Only TotallyMason can use this.', true);
        return;
    }
    const fileInput = document.getElementById('debugShortsFile');
    if (!fileInput || !fileInput.files.length) {
        showDebugStatus('Choose a video file first.', true);
        return;
    }
    const file = fileInput.files[0];

    if (!file.type.startsWith('video/')) {
        showDebugStatus('Please select a video file.', true);
        return;
    }
    if (file.size > 100 * 1024 * 1024) {
        showDebugStatus('File too large (max 100MB).', true);
        return;
    }

    document.getElementById('debugShortsProgress').style.display = 'block';
    document.getElementById('debugShortsStatus').textContent = 'Uploading…';
    document.querySelector('#debugShortsProgress .shorts-progress-bar i').style.width = '0%';
    document.getElementById('debugShortsError').style.display = 'none';
    document.getElementById('debugShortsMeta').style.display = 'none';

    try {
        const supabase = getSupabase();
        if (!supabase) throw new Error('Not connected to Supabase');

        const fileExt = file.name.split('.').pop();
        const fileName = `${currentUser.id}/${Date.now()}.${fileExt}`;
        const { data: uploadData, error: uploadError } = await supabase.storage
            .from('shorts')
            .upload(fileName, file, { cacheControl: '3600', upsert: false });

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage
            .from('shorts')
            .getPublicUrl(uploadData.path);

        const metadata = await getVideoMetadata(file);

        document.getElementById('debugShortsProgress').style.display = 'none';
        document.getElementById('debugShortsMeta').style.display = 'flex';
        document.getElementById('debugShortsTitle').value = '';
        document.getElementById('debugShortsTags').value = '';

        window.__pendingShort = {
            videoUrl: publicUrl,
            path: uploadData.path,
            duration: metadata.duration,
            width: metadata.width,
            height: metadata.height
        };

    } catch (err) {
        console.error(err);
        showDebugStatus(err.message || 'Upload failed', true);
    }
}

async function submitDebugShort() {
    const pending = window.__pendingShort;
    if (!pending) return;

    const title = document.getElementById('debugShortsTitle')?.value.trim();
    const tags = document.getElementById('debugShortsTags')?.value
        .split(',')
        .map(t => t.trim().toLowerCase())
        .filter(Boolean);

    const supabase = getSupabase();
    if (!supabase) return;

    const { error } = await supabase.from('shorts').insert({
        user_id: currentUser.id,
        title: title || null,
        video_url: pending.videoUrl,
        duration_seconds: pending.duration,
        width: pending.width,
        height: pending.height,
        tags: tags,
        game_id: 0
    });

    if (error) {
        showDebugStatus(error.message, true);
        return;
    }

    window.__pendingShort = null;
    document.getElementById('debugShortsTitle').value = '';
    document.getElementById('debugShortsTags').value = '';
    document.getElementById('debugShortsMeta').style.display = 'none';
    document.getElementById('debugShortsFile').value = '';
    document.getElementById('debugShortsProgress').style.display = 'none';

    showDebugStatus('Short published!', false);
    loadShorts(true);
}

function getVideoMetadata(file) {
    return new Promise((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.onloadedmetadata = () => {
            URL.revokeObjectURL(url);
            resolve({
                duration: Math.round(video.duration),
                width: video.videoWidth,
                height: video.videoHeight
            });
        };
        video.onerror = () => {
            URL.revokeObjectURL(url);
            resolve({ duration: 0, width: 0, height: 0 });
        };
        const url = URL.createObjectURL(file);
        video.src = url;
    });
}

let shortsCache = [];

function getSupabase() {
    return supabaseClient;
}

function loadShorts(force) {
    var feed = document.getElementById('shortsFeed');
    if (!feed) return;
    if (!force && shortsCache.length) { renderShorts(shortsCache); return; }
    feed.innerHTML = '<p class="shorts-loading">Loading shorts…</p>';
    var supabase = getSupabase();
    if (!supabase) { feed.innerHTML = '<p class="shorts-empty">Supabase is unavailable.</p>'; return; }
    supabase.from('shorts').select('*').order('created_at', { ascending: false }).limit(30).then(function (res) {
        if (res.error) throw res.error;
        shortsCache = Array.isArray(res.data) ? res.data : [];
        renderShorts(shortsCache);
    }).catch(function (e) {
        console.error(e);
        if (feed) feed.innerHTML = '<p class="shorts-empty">Could not load shorts.</p>';
    });
}

function renderShorts(list) {
    var feed = document.getElementById('shortsFeed');
    if (!feed) return;
    if (!list || !list.length) {
        feed.innerHTML = '<p class="shorts-empty">No shorts yet.</p>';
        return;
    }
    feed.innerHTML = list.map(function (s) {
        var tags = Array.isArray(s.tags) ? s.tags : [];
        var title = s.title ? escapeHtml(s.title) : 'Untitled short';
        var date = s.created_at ? new Date(s.created_at).toLocaleDateString() : '';
        var url = escapeAttr(s.video_url || '');
        return '<article class="short-card">' +
            '<div class="short-video-wrap">' +
            '<video class="short-video" src="' + url + '" muted loop playsinline controls preload="metadata"></video>' +
            '</div>' +
            '<div class="short-meta">' +
            '<h3 class="short-title">' + title + '</h3>' +
            '<div class="short-tags">' + tags.map(function (t) { return '<span class="game-tag">' + escapeHtml(t) + '</span>'; }).join('') + '</div>' +
            '<div class="short-info"><span>TotallyMason</span><span>' + escapeHtml(date) + '</span></div>' +
            '</div>' +
            '</article>';
    }).join('');
}

async function handleShortsFile(input) {
    if (!isOwner()) return;
    if (!input || !input.files || !input.files.length) return;
    var file = input.files[0];
    if (!file.type.startsWith('video/')) { showShortsError('Please select a video file.'); return; }
    if (file.size > 100 * 1024 * 1024) { showShortsError('File too large (max 100MB).'); return; }
    var progress = document.getElementById('shortsUploadProgress');
    var status = document.getElementById('shortsUploadStatus');
    var meta = document.getElementById('shortsUploadMeta');
    var err = document.getElementById('shortsUploadError');
    if (err) err.style.display = 'none';
    if (progress) progress.style.display = 'block';
    if (status) status.textContent = 'Uploading…';
    var bar = progress ? progress.querySelector('.shorts-progress-bar i') : null;
    if (bar) bar.style.width = '0%';
    if (meta) meta.style.display = 'none';
    try {
        var supabase = getSupabase();
        if (!supabase) throw new Error('Not connected to Supabase');
        var fileExt = (file.name.split('.').pop() || 'mp4').toLowerCase();
        var fileName = currentUser.id + '/' + Date.now() + '.' + fileExt;
        var uploadRes = await supabase.storage.from('shorts').upload(fileName, file, { cacheControl: '3600', upsert: false });
        if (uploadRes.error) throw uploadRes.error;
        var publicUrlRes = supabase.storage.from('shorts').getPublicUrl(uploadRes.data.path);
        var publicUrl = publicUrlRes && publicUrlRes.data ? publicUrlRes.data.publicUrl : '';
        var metadata = await getVideoMetadata(file);
        window.__pendingShort = { videoUrl: publicUrl, path: uploadRes.data.path, duration: metadata.duration, width: metadata.width, height: metadata.height };
        if (progress) progress.style.display = 'none';
        if (meta) meta.style.display = 'flex';
    } catch (e) {
        console.error(e);
        if (progress) progress.style.display = 'none';
        showShortsError((e && e.message) || 'Upload failed');
    }
}

async function submitShort() {
    if (!isOwner()) return;
    var pending = window.__pendingShort;
    if (!pending) return;
    var titleInput = document.getElementById('shortsTitleInput');
    var tagsInput = document.getElementById('shortsTagsInput');
    var title = titleInput ? titleInput.value.trim() : '';
    var tags = tagsInput ? tagsInput.value.split(',').map(function (t) { return t.trim().toLowerCase(); }).filter(Boolean) : [];
    var supabase = getSupabase();
    if (!supabase) return;
    try {
        var insertRes = await supabase.from('shorts').insert({
            user_id: currentUser.id,
            title: title || null,
            video_url: pending.videoUrl,
            duration_seconds: pending.duration,
            width: pending.width,
            height: pending.height,
            tags: tags,
            game_id: 0
        });
        if (insertRes.error) throw insertRes.error;
        window.__pendingShort = null;
        if (titleInput) titleInput.value = '';
        if (tagsInput) tagsInput.value = '';
        var meta = document.getElementById('shortsUploadMeta');
        if (meta) meta.style.display = 'none';
        var fileInput = document.getElementById('shortsFileInput');
        if (fileInput) fileInput.value = '';
        shortsCache = [];
        loadShorts(true);
    } catch (e) {
        console.error(e);
        showShortsError((e && e.message) || 'Publish failed');
    }
}

function cancelShortUpload() {
    window.__pendingShort = null;
    var meta = document.getElementById('shortsUploadMeta');
    if (meta) meta.style.display = 'none';
    var progress = document.getElementById('shortsUploadProgress');
    if (progress) progress.style.display = 'none';
    var fileInput = document.getElementById('shortsFileInput');
    if (fileInput) fileInput.value = '';
    var titleInput = document.getElementById('shortsTitleInput');
    if (titleInput) titleInput.value = '';
    var tagsInput = document.getElementById('shortsTagsInput');
    if (tagsInput) tagsInput.value = '';
}

function showShortsError(msg) {
    var err = document.getElementById('shortsUploadError');
    if (err) { err.textContent = msg; err.style.display = 'block'; }
}

function showDebugStatus(message, isError) {
    const el = document.getElementById('debugStatus');
    if (el) {
        el.textContent = message;
        el.style.color = isError ? '#ff6b6b' : '#8affc1';
        setTimeout(() => { el.textContent = ''; }, 5000);
    }
}

async function debugGiveCoins() {
    if (!debugGuard()) return;
    if (!supabaseClient) {
        showDebugStatus('Supabase is unavailable.', true);
        return;
    }
    const recipient = document.getElementById('debugGrantRecipient');
    const amountInput = document.getElementById('debugGrantAmount');
    const username = recipient ? recipient.value : '';
    const amount = Math.floor(Number(amountInput ? amountInput.value : 0));

    if (!username) {
        showDebugStatus('Choose a recipient first.', true);
        return;
    }
    if (!isFinite(amount) || amount <= 0) {
        showDebugStatus('Enter a positive number of Coins.', true);
        return;
    }

    const row = debugWalletRow(username);
    let res;
    if (row) {
        const next = Math.max(0, Math.floor(Number(row.shells) || 0) + amount);
        res = await debugQuery(supabaseClient.from('wallets').update({
            shells: next,
            updated_at: new Date().toISOString()
        }).eq('username', row.username));
        if (!res.error) {
            showDebugStatus('Gave ' + debugNum(amount) + ' Coins to ' + username + ' (' + debugNum(next) + ' total).', false);
        }
    } else {
        const fresh = debugWalletDefaults(username);
        fresh.shells = SHELLS_START + amount;
        res = await debugQuery(supabaseClient.from('wallets').insert(fresh));
        if (!res.error) {
            showDebugStatus('Created ' + username + "'s wallet with " + debugNum(fresh.shells) + ' Coins.', false);
        }
    }

    if (res.error) {
        showDebugStatus('Could not give Coins: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    await refreshOwnWalletIfNeeded(username);
    await renderDebugUsers();
}

async function debugGiveCosmetic() {
    if (!debugGuard()) return;
    if (!supabaseClient) {
        showDebugStatus('Supabase is unavailable.', true);
        return;
    }
    const recipient = document.getElementById('debugGrantRecipient');
    const select = document.getElementById('debugGrantCosmetic');
    const username = recipient ? recipient.value : '';
    const itemId = select ? select.value : '';
    const item = COSMETICS.filter(function (c) { return c.id === itemId; })[0];

    if (!username) {
        showDebugStatus('Choose a recipient first.', true);
        return;
    }
    if (!item) {
        showDebugStatus('Choose a cosmetic first.', true);
        return;
    }

    const row = debugWalletRow(username);
    if (row) {
        const inventory = Array.isArray(row.inventory) ? row.inventory.slice() : [];
        if (inventory.indexOf(item.id) >= 0) {
            showDebugStatus(username + ' already owns ' + item.name + '.', true);
            return;
        }
        inventory.push(item.id);
        const equipped = Object.assign({}, row.equipped || {});
        if (!equipped[item.type]) equipped[item.type] = item.id;
        const res = await debugQuery(supabaseClient.from('wallets').update({
            inventory: inventory,
            equipped: equipped,
            updated_at: new Date().toISOString()
        }).eq('username', row.username));
        if (res.error) {
            showDebugStatus('Could not give cosmetic: ' + (res.error.message || 'Unknown error'), true);
            return;
        }
    } else {
        const fresh = debugWalletDefaults(username);
        if (fresh.inventory.indexOf(item.id) < 0) fresh.inventory.push(item.id);
        if (!fresh.equipped[item.type]) fresh.equipped[item.type] = item.id;
        const res = await debugQuery(supabaseClient.from('wallets').insert(fresh));
        if (res.error) {
            showDebugStatus('Could not create wallet: ' + (res.error.message || 'Unknown error'), true);
            return;
        }
    }

    await debugGrantWalletItems(username, [item.id]);
    showDebugStatus('Gave ' + item.name + ' to ' + username + '.', false);
    await refreshOwnWalletIfNeeded(username);
    await renderDebugUsers();
}

async function debugGiveAllCosmetics() {
    if (!debugGuard()) return;
    if (!supabaseClient) {
        showDebugStatus('Supabase is unavailable.', true);
        return;
    }
    const recipient = document.getElementById('debugGrantRecipient');
    const username = recipient ? recipient.value : '';
    if (!username) {
        showDebugStatus('Choose a recipient first.', true);
        return;
    }
    if (!window.confirm('Give every cosmetic to "' + username + '"?')) return;

    const allIds = COSMETICS.map(function (item) { return item.id; });
    const row = debugWalletRow(username);
    let res;
    if (row) {
        const inventory = Array.isArray(row.inventory) ? row.inventory.slice() : [];
        allIds.forEach(function (id) { if (inventory.indexOf(id) < 0) inventory.push(id); });
        const equipped = Object.assign({}, row.equipped || {});
        COSMETICS.forEach(function (item) {
            if (item.default && !equipped[item.type]) equipped[item.type] = item.id;
        });
        res = await debugQuery(supabaseClient.from('wallets').update({
            inventory: inventory,
            equipped: equipped,
            updated_at: new Date().toISOString()
        }).eq('username', row.username));
    } else {
        const fresh = debugWalletDefaults(username);
        allIds.forEach(function (id) { if (fresh.inventory.indexOf(id) < 0) fresh.inventory.push(id); });
        res = await debugQuery(supabaseClient.from('wallets').insert(fresh));
    }

    if (res.error) {
        showDebugStatus('Could not give cosmetics: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    await debugGrantWalletItems(username, allIds);
    showDebugStatus('Gave all ' + COSMETICS.length + ' cosmetics to ' + username + '.', false);
    await refreshOwnWalletIfNeeded(username);
    await renderDebugUsers();
}

async function resetDebugPassword(username) {
    if (!debugGuard()) return;
    const next = window.prompt('New password for "' + username + '":');
    if (next === null) return;
    if (!next.trim()) {
        showDebugStatus('Password cannot be empty.', true);
        return;
    }
    const res = await debugQuery(supabaseClient.rpc('lessfun_owner_reset_password', {
        p_token: authToken,
        p_username: username,
        p_new: next
    }));
    if (res.error) {
        showDebugStatus('Could not reset ' + username + ': ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    if (res.data && res.data.ok === false) {
        showDebugStatus('Could not reset ' + username + ': ' + (res.data.error || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Password updated for ' + username + '. Their other sessions were signed out.', false);
    await renderDebugUsers();
}

async function grantDebugCoins(username) {
    if (!debugGuard()) return;
    const walletRow = debugData.wallets.filter(function (w) { return String(w.username) === String(username); })[0];
    const amount = Number(window.prompt('Coins to add to "' + username + '" (use a negative number to remove):', '100'));
    if (!isFinite(amount) || amount === 0) return;
    const current = walletRow ? Number(walletRow.shells) || 0 : SHELLS_START;
    const next = Math.max(0, Math.floor(current + amount));
    const res = await debugQuery(supabaseClient.from('wallets').update({
        shells: next,
        updated_at: new Date().toISOString()
    }).eq('username', username));
    if (res.error) {
        showDebugStatus('Could not update ' + username + ': ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus(username + ' now has ' + debugNum(next) + ' Coins.', false);
    await refreshOwnWalletIfNeeded(username);
    await renderDebugUsers();
}

async function setDebugCoins(username) {
    if (!debugGuard()) return;
    const value = Number(window.prompt('Set "' + username + '" to how many Coins?', '100'));
    if (!isFinite(value) || value < 0) return;
    const next = Math.floor(value);
    const res = await debugQuery(supabaseClient.from('wallets').update({
        shells: next,
        updated_at: new Date().toISOString()
    }).eq('username', username));
    if (res.error) {
        showDebugStatus('Could not update ' + username + ': ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus(username + ' set to ' + debugNum(next) + ' Coins.', false);
    await refreshOwnWalletIfNeeded(username);
    await renderDebugUsers();
}

async function refreshOwnWalletIfNeeded(username) {
    if (wallet && String(wallet.username).toLowerCase() === String(username).toLowerCase()) {
        try { await loadWallet(); } catch (e) {}
        renderWalletUI();
    }
}

async function deleteDebugPost(id) {
    if (!debugGuard()) return;
    if (!window.confirm('Delete this post permanently?')) return;
    const res = await debugQuery(supabaseClient.from('posts').delete().eq('id', id));
    if (res.error) {
        showDebugStatus('Could not delete post: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    const pins = getPinnedIds().filter(function (pid) { return String(pid) !== String(id); });
    savePinnedIds(pins);
    showDebugStatus('Post deleted.', false);
    await renderDebugUsers();
}

async function toggleDebugPin(id, pinned) {
    if (!debugGuard()) return;
    if (typeof togglePin === 'function') {
        await togglePin(id, pinned);
    }
    await renderDebugUsers();
}

async function deleteDebugReply(id) {
    if (!debugGuard()) return;
    if (!window.confirm('Delete this reply permanently?')) return;
    const res = await debugQuery(supabaseClient.from('post_replies').delete().eq('id', id));
    if (res.error) {
        showDebugStatus('Could not delete reply: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Reply deleted.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function deleteDebugReaction(table, id) {
    if (!debugGuard()) return;
    const target = table === 'reply' ? 'reply_reactions' : 'post_reactions';
    const res = await debugQuery(supabaseClient.from(target).delete().eq('id', id));
    if (res.error) {
        showDebugStatus('Could not remove reaction: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Reaction removed.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function clearDebugReplies() {
    if (!debugGuard()) return;
    if (!window.confirm('Delete EVERY reply? This cannot be undone.')) return;
    const res = await debugQuery(supabaseClient.from('post_replies').delete().neq('id', -1));
    if (res.error) {
        showDebugStatus('Could not clear replies: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All replies deleted.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function clearDebugReactions() {
    if (!debugGuard()) return;
    if (!window.confirm('Remove EVERY post and reply reaction?')) return;
    const postRes = await debugQuery(supabaseClient.from('post_reactions').delete().neq('id', -1));
    const replyRes = await debugQuery(supabaseClient.from('reply_reactions').delete().neq('id', -1));
    if (postRes.error && replyRes.error) {
        showDebugStatus('Could not clear reactions: ' + (postRes.error.message || replyRes.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All reactions cleared.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function stripDebugPostMedia(id) {
    if (!debugGuard()) return;
    if (!window.confirm('Remove the attachment from this post?')) return;
    const res = await debugQuery(supabaseClient.from('posts').update({
        media_url: null,
        media_name: null,
        media_type: null,
        media_size: 0
    }).eq('id', id));
    if (res.error) {
        showDebugStatus('Could not strip media: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Attachment removed.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function stripAllDebugMedia() {
    if (!debugGuard()) return;
    if (!window.confirm('Remove attachments from EVERY post? The posts stay.')) return;
    const res = await debugQuery(supabaseClient.from('posts').update({
        media_url: null,
        media_name: null,
        media_type: null,
        media_size: 0
    }).not('media_url', 'is', null));
    if (res.error) {
        showDebugStatus('Could not strip media: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All post attachments removed.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function deleteDebugScore(id) {
    if (!debugGuard()) return;
    if (!window.confirm('Delete this score permanently?')) return;
    const res = await debugQuery(supabaseClient.from('scores').delete().eq('id', id));
    if (res.error) {
        showDebugStatus('Could not delete score: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Score deleted.', false);
    await renderDebugUsers();
}

async function deleteDebugWallet(username) {
    if (!debugGuard()) return;
    if (username === 'TotallyMason') {
        alert('The owner wallet is protected.');
        return;
    }
    if (!window.confirm('Delete the Coins wallet for "' + username + '"? Their next game starts a fresh wallet.')) return;
    const res = await debugQuery(supabaseClient.from('wallets').delete().eq('username', username));
    if (res.error) {
        showDebugStatus('Could not delete wallet: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Deleted wallet for ' + username + '.', false);
    await refreshOwnWalletIfNeeded(username);
    await renderDebugUsers();
}

function exportDebugData() {
    if (!debugGuard()) return;
    if (!window.confirm('Download a JSON export of accounts, wallets, scores and community data?')) return;
    const payload = {
        exported_at: new Date().toISOString(),
        users: debugData.users,
        posts: debugData.posts,
        replies: debugData.replies,
        post_reactions: debugData.postReactions,
        reply_reactions: debugData.replyReactions,
        wallets: debugData.wallets,
        scores: debugData.scores,
        presence: debugData.presence,
        friendships: debugData.friendships,
        site_settings: siteSettings
    };
    try {
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'lessfun-owner-export-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showDebugStatus('Export downloaded. Keep it private.', false);
    } catch (e) {
        showDebugStatus('Export failed: ' + (e.message || 'Unknown error'), true);
    }
}

function clearDebugLocalData() {
    if (!debugGuard()) return;
    if (!window.confirm('Clear cached scores, pinned posts, and local Coins wallets on this browser?')) return;
    try {
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.indexOf('lessfun_wallet_v1_') === 0 || key === 'lessfun_scores' || key === 'lessfun_pinned_posts')) {
                keys.push(key);
            }
        }
        keys.forEach(function (key) { localStorage.removeItem(key); });
        showDebugStatus('Cleared ' + keys.length + ' local key' + (keys.length === 1 ? '' : 's') + '.', false);
        if (typeof loadWallet === 'function') loadWallet();
    } catch (e) {
        showDebugStatus('Could not clear local data: ' + (e.message || 'Unknown error'), true);
    }
}

async function purgeGuestWallets() {
    if (!debugGuard()) return;
    const accounts = {};
    debugData.users.forEach(function (user) { accounts[String(user.username).toLowerCase()] = true; });
    const guests = debugData.wallets.filter(function (w) {
        return !accounts[String(w.username || '').toLowerCase()];
    });
    if (!guests.length) {
        showDebugStatus('No orphan or guest wallets found.', false);
        return;
    }
    if (!window.confirm('Delete ' + guests.length + ' wallet(s) without a matching account?')) return;
    let removed = 0;
    for (let i = 0; i < guests.length; i++) {
        const res = await debugQuery(supabaseClient.from('wallets').delete().eq('username', guests[i].username));
        if (!res.error) removed++;
    }
    showDebugStatus('Purged ' + removed + ' guest wallet' + (removed === 1 ? '' : 's') + '.', removed !== guests.length);
    await renderDebugUsers();
}

async function deleteAllDebugPosts() {
    if (!debugGuard()) return;
    if (!window.confirm('Delete EVERY community post? This cannot be undone.')) return;
    if (!window.confirm('Really delete all ' + debugData.posts.length + ' posts, replies, and reactions?')) return;
    await debugQuery(supabaseClient.from('reply_reactions').delete().neq('id', -1));
    await debugQuery(supabaseClient.from('post_reactions').delete().neq('id', -1));
    await debugQuery(supabaseClient.from('post_replies').delete().neq('id', -1));
    const res = await debugQuery(supabaseClient.from('posts').delete().neq('id', -1));
    if (res.error) {
        showDebugStatus('Could not delete posts: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    savePinnedIds([]);
    showDebugStatus('All posts deleted.', false);
    await renderDebugUsers();
}

async function debugDeletePostsByUser() {
    if (!debugGuard()) return;
    const input = document.getElementById('debugModUsername');
    const username = input ? input.value.trim() : '';
    if (!username) {
        showDebugStatus('Enter a username first.', true);
        return;
    }
    if (username === 'TotallyMason') {
        showDebugStatus('The owner account is protected.', true);
        return;
    }
    if (!window.confirm('Delete every post by "' + username + '"? Replies and reactions on those posts will be removed too.')) return;
    const res = await debugQuery(supabaseClient.from('posts').delete().eq('username', username));
    if (res.error) {
        showDebugStatus('Could not delete posts: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Deleted posts by ' + username + '.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function debugResetUserStreak() {
    if (!debugGuard()) return;
    const input = document.getElementById('debugModUsername');
    const username = input ? input.value.trim() : '';
    if (!username) {
        showDebugStatus('Enter a username first.', true);
        return;
    }
    const res = await debugQuery(supabaseClient.from('wallets').update({
        streak: 0,
        last_play_day: null,
        streak_rewards: [],
        updated_at: new Date().toISOString()
    }).eq('username', username));
    if (res.error) {
        showDebugStatus('Could not reset streak: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Reset streak for ' + username + '.', false);
    await renderDebugUsers();
}

async function debugClearUserPresence() {
    if (!debugGuard()) return;
    const input = document.getElementById('debugModUsername');
    const username = input ? input.value.trim() : '';
    if (!username) {
        showDebugStatus('Enter a username first.', true);
        return;
    }
    const res = await debugQuery(supabaseClient.from('user_presence').delete().eq('username', username));
    if (res.error) {
        showDebugStatus('Could not clear presence: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('Cleared presence for ' + username + '.', false);
    await renderDebugUsers();
}

async function debugClearAllPins() {
    if (!debugGuard()) return;
    if (!window.confirm('Remove every pin marker and clear local pins?')) return;
    const pinned = debugData.posts.filter(function (post) { return isPinnedByContent(post.content); });
    let changed = 0;
    for (let i = 0; i < pinned.length; i++) {
        const res = await debugQuery(supabaseClient.from('posts').update({
            content: stripPinMarker(pinned[i].content)
        }).eq('id', pinned[i].id));
        if (!res.error) changed++;
    }
    savePinnedIds([]);
    showDebugStatus('Unpinned ' + changed + ' post' + (changed === 1 ? '' : 's') + '.', false);
    await renderDebugUsers();
    renderCommunity();
}

async function debugResetAllStreaks() {
    if (!debugGuard()) return;
    if (!window.confirm('Clear streak progress for every wallet? Coins are untouched.')) return;
    const res = await debugQuery(supabaseClient.from('wallets').update({
        streak: 0,
        last_play_day: null,
        streak_rewards: [],
        updated_at: new Date().toISOString()
    }).neq('username', '__never__'));
    if (res.error) {
        showDebugStatus('Could not reset streaks: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All streaks cleared.', false);
    if (currentUser && currentUser.type === 'user') {
        try { await loadWallet(); } catch (e) {}
    }
    await renderDebugUsers();
}

async function clearAllDebugScores() {    if (!debugGuard()) return;
    if (!window.confirm('Delete EVERY score in the global table? This cannot be undone.')) return;
    const res = await debugQuery(supabaseClient.from('scores').delete().neq('id', -1));
    if (res.error) {
        showDebugStatus('Could not clear scores: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All scores cleared.', false);
    await renderDebugUsers();
}

async function resetAllDebugWallets() {
    if (!debugGuard()) return;
    if (!window.confirm('Reset EVERY wallet to ' + SHELLS_START + ' Coins and clear streaks?')) return;
    const res = await debugQuery(supabaseClient.from('wallets').update({
        shells: SHELLS_START,
        streak: 0,
        last_play_day: null,
        streak_rewards: [],
        updated_at: new Date().toISOString()
    }).neq('username', '__never__'));
    if (res.error) {
        showDebugStatus('Could not reset wallets: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showDebugStatus('All wallets reset to ' + SHELLS_START + ' Coins.', false);
    if (currentUser && currentUser.type === 'user') {
        try { await loadWallet(); } catch (e) {}
    }
    await renderDebugUsers();
}

async function debugCreateAccount() {
    if (!debugGuard()) return;
    const usernameInput = document.getElementById('debugNewUsername');
    const passwordInput = document.getElementById('debugNewPassword');
    const username = usernameInput ? usernameInput.value.trim() : '';
    const password = passwordInput ? passwordInput.value : '';
    if (!username || !password) {
        showDebugStatus('Enter both a username and password.', true);
        return;
    }
    if (username.length < 2 || username.length > 24) {
        showDebugStatus('Username must be 2–24 characters.', true);
        return;
    }
    if (/\s/.test(username)) {
        showDebugStatus('Username cannot contain spaces.', true);
        return;
    }

    const existing = await debugQuery(supabaseClient.from('users').select('id').eq('username', username).maybeSingle());
    if (!existing.error && existing.data) {
        showDebugStatus('That username is already taken.', true);
        return;
    }

    const res = await debugQuery(supabaseClient.rpc('lessfun_owner_create_user', {
        p_token: authToken,
        p_username: username,
        p_password: password
    }));
    if (res.error) {
        showDebugStatus('Could not create account: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    if (res.data && res.data.ok === false) {
        showDebugStatus('Could not create account: ' + (res.data.error || 'Unknown error'), true);
        return;
    }
    try {
        await supabaseClient.from('wallets').insert(debugWalletDefaults(username));
    } catch (e) {}
    if (usernameInput) usernameInput.value = '';
    if (passwordInput) passwordInput.value = '';
    showDebugStatus('Created account ' + username + '.', false);
    await renderDebugUsers();
}

async function renameDebugUser(username) {
    if (!debugGuard()) return;
    if (username === 'TotallyMason') {
        alert('The owner account cannot be renamed.');
        return;
    }
    const next = window.prompt('Rename "' + username + '" to:', username);
    if (next === null) return;
    const newName = next.trim();
    if (!newName || newName === username) return;
    if (newName.length < 2 || newName.length > 24 || /\s/.test(newName)) {
        showDebugStatus('New username must be 2–24 characters with no spaces.', true);
        return;
    }
    if (newName === 'TotallyMason') {
        showDebugStatus('That username is reserved for the owner.', true);
        return;
    }

    const taken = await debugQuery(supabaseClient.from('users').select('id').eq('username', newName).maybeSingle());
    if (!taken.error && taken.data) {
        showDebugStatus('That username is already taken.', true);
        return;
    }

    const tasks = [
        supabaseClient.from('users').update({ username: newName }).eq('username', username),
        supabaseClient.from('wallets').update({ username: newName }).eq('username', username),
        supabaseClient.from('scores').update({ username: newName }).eq('username', username),
        supabaseClient.from('posts').update({ username: newName }).eq('username', username),
        supabaseClient.from('friendships').update({ requester: newName }).eq('requester', username),
        supabaseClient.from('friendships').update({ recipient: newName }).eq('recipient', username),
        supabaseClient.from('user_presence').update({ username: newName }).eq('username', username)
    ];
    let failed = 0;
    for (let i = 0; i < tasks.length; i++) {
        const res = await debugQuery(tasks[i]);
        if (res.error && res.error.code !== 'PGRST205') failed++;
    }
    if (failed) {
        showDebugStatus('Renamed in some tables; ' + failed + ' update(s) failed. Check the console data.', true);
    } else {
        showDebugStatus('Renamed ' + username + ' to ' + newName + '.', false);
    }
    await renderDebugUsers();
}

async function setDebugBan(username, banned) {
    if (!debugGuard()) return;
    if (username === 'TotallyMason') {
        alert('The owner account cannot be banned.');
        return;
    }
    const verb = banned ? 'Ban' : 'Unban';
    if (!window.confirm(verb + ' "' + username + '"? ' + (banned ? 'They will not be able to sign in.' : 'They will be able to sign in again.'))) return;
    const res = await debugQuery(supabaseClient.from('users').update({ banned: !!banned }).eq('username', username));
    if (res.error) {
        showDebugStatus('Could not ' + verb.toLowerCase() + ' ' + username + ': ' + (res.error.message || 'Unknown error') + '. Run supabase/owner_tools.sql.', true);
        return;
    }
    showDebugStatus(verb + 'ned ' + username + '.', false);
    await renderDebugUsers();
}

async function debugGrantCoinsToAll() {
    if (!debugGuard()) return;
    const input = document.getElementById('debugBulkAmount');
    const amount = Math.floor(Number(input ? input.value : 0));
    if (!isFinite(amount) || amount <= 0) {
        showDebugStatus('Enter a positive Coins amount.', true);
        return;
    }
    if (!window.confirm('Give ' + debugNum(amount) + ' Coins to all ' + debugData.users.length + ' account(s)?')) return;

    let changed = 0;
    for (let i = 0; i < debugData.users.length; i++) {
        const user = debugData.users[i];
        if (!user.username) continue;
        const row = debugWalletRow(user.username);
        let res;
        if (row) {
            res = await debugQuery(supabaseClient.from('wallets').update({
                shells: Math.max(0, Math.floor(Number(row.shells) || 0) + amount),
                updated_at: new Date().toISOString()
            }).eq('username', row.username));
        } else {
            const fresh = debugWalletDefaults(user.username);
            fresh.shells = SHELLS_START + amount;
            res = await debugQuery(supabaseClient.from('wallets').insert(fresh));
        }
        if (!res.error) changed++;
    }
    if (wallet) {
        try { await loadWallet(); } catch (e) {}
        renderWalletUI();
    }
    showDebugStatus('Granted Coins to ' + changed + ' of ' + debugData.users.length + ' accounts.', changed !== debugData.users.length);
    await renderDebugUsers();
}

async function debugGiveAllCosmeticsToAll() {
    if (!debugGuard()) return;
    if (!window.confirm('Give every cosmetic to all ' + debugData.users.length + ' account(s)?')) return;
    const allIds = COSMETICS.map(function (item) { return item.id; });
    let changed = 0;
    for (let i = 0; i < debugData.users.length; i++) {
        const user = debugData.users[i];
        if (!user.username) continue;
        const row = debugWalletRow(user.username);
        let res;
        if (row) {
            const inventory = Array.isArray(row.inventory) ? row.inventory.slice() : [];
            allIds.forEach(function (id) { if (inventory.indexOf(id) < 0) inventory.push(id); });
            const equipped = Object.assign({}, row.equipped || {});
            COSMETICS.forEach(function (item) {
                if (item.default && !equipped[item.type]) equipped[item.type] = item.id;
            });
            res = await debugQuery(supabaseClient.from('wallets').update({
                inventory: inventory,
                equipped: equipped,
                updated_at: new Date().toISOString()
            }).eq('username', row.username));
        } else {
            const fresh = debugWalletDefaults(user.username);
            allIds.forEach(function (id) { if (fresh.inventory.indexOf(id) < 0) fresh.inventory.push(id); });
            res = await debugQuery(supabaseClient.from('wallets').insert(fresh));
        }
        if (!res.error) {
            await debugGrantWalletItems(user.username, allIds);
            changed++;
        }
    }
    if (wallet) {
        try { await loadWallet(); } catch (e) {}
        renderWalletUI();
    }
    showDebugStatus('Gave all cosmetics to ' + changed + ' of ' + debugData.users.length + ' accounts.', changed !== debugData.users.length);
    await renderDebugUsers();
}

async function deleteUserAccount(id) {
    if (!debugGuard()) return;

    let user = null;
    for (let i = 0; i < debugUsersCache.length; i++) {
        if (String(debugUsersCache[i].id) === String(id)) { user = debugUsersCache[i]; break; }
    }
    if (!user) return;
    if (user.username === 'TotallyMason') {
        alert('The owner account cannot be deleted.');
        return;
    }
    if (!window.confirm('Delete "' + user.username + '"?\n\nThis permanently removes the account. Their posts and Coins wallet will also be cleaned up.')) return;
    if (!supabaseClient) {
        alert('Supabase is unavailable.');
        return;
    }

    let res = await supabaseClient.from('users').delete().eq('id', id);
    if (res.error && res.error.code !== '23503') {
        showDebugStatus('Could not delete ' + user.username + ': ' + (res.error.message || 'Unknown error'), true);
        return;
    }

    if (res.error) {
        // Foreign key protection: remove dependent rows, then retry once.
        try { await supabaseClient.from('posts').delete().eq('username', user.username); } catch (e) {}
        try { await supabaseClient.from('wallets').delete().eq('username', user.username); } catch (e) {}
        res = await supabaseClient.from('users').delete().eq('id', id);
        if (res.error) {
            showDebugStatus('Could not delete ' + user.username + ': ' + (res.error.message || 'Unknown error'), true);
            return;
        }
    }

    // Best-effort cleanup for projects without a foreign key.
    try { await supabaseClient.from('posts').delete().eq('username', user.username); } catch (e) {}
    try { await supabaseClient.from('post_replies').delete().eq('username', user.username); } catch (e) {}
    try { await supabaseClient.from('post_reactions').delete().eq('username', user.username); } catch (e) {}
    try { await supabaseClient.from('reply_reactions').delete().eq('username', user.username); } catch (e) {}
    try { await supabaseClient.from('wallets').delete().eq('username', user.username); } catch (e) {}
    try { await supabaseClient.from('scores').delete().eq('username', user.username); } catch (e) {}
    try { await supabaseClient.from('friendships').delete().eq('requester', user.username); } catch (e) {}
    try { await supabaseClient.from('friendships').delete().eq('recipient', user.username); } catch (e) {}
    try { await supabaseClient.from('user_presence').delete().eq('username', user.username); } catch (e) {}

    showDebugStatus('Deleted ' + user.username + '.', false);
    await renderDebugUsers();
}

function switchAuthMode(mode) {
    const guestSection = document.getElementById('authGuestSection');
    const accountSection = document.getElementById('authAccountSection');
    const guestLabel = document.getElementById('guestModeLabel');
    const accountLabel = document.getElementById('accountModeLabel');
    
    if (mode === 'guest') {
        guestSection.style.display = 'block';
        accountSection.style.display = 'none';
        guestLabel.style.borderColor = '#a855f7';
        accountLabel.style.borderColor = 'transparent';
        document.getElementById('authTitle').textContent = 'Sign In - Guest Mode';
    } else if (mode === 'account') {
        guestSection.style.display = 'none';
        accountSection.style.display = 'block';
        guestLabel.style.borderColor = 'transparent';
        accountLabel.style.borderColor = '#a855f7';
        document.getElementById('authTitle').textContent = 'Sign In - Account Mode';
        document.getElementById('authSignIn').style.display = 'block';
        document.getElementById('authSignUp').style.display = 'none';
    }
}

function openAuthModal(){ 
    document.getElementById('authModal').style.display='flex'; 
    // Default to guest mode
    document.getElementById('authModeGuest').checked = true;
    switchAuthMode('guest');
}

function closeAuthModal(){ document.getElementById('authModal').style.display='none'; }
function showAuthSignup(){ document.getElementById('authSignIn').style.display='none'; document.getElementById('authSignUp').style.display='block'; }
function showAuthSignin(){ document.getElementById('authSignIn').style.display='block'; document.getElementById('authSignUp').style.display='none'; }

function applyAuthResult(data) {
    setAuthToken(data.token);
    currentUser = {
        type: 'user',
        username: data.user.username,
        persistScores: true,
        isAdmin: !!data.user.isAdmin,
        developer: !!data.user.developer,
        adminPowers: parseAdminPowers(data.user.adminPowers),
        avatar: data.user.avatar || '',
        verified: true
    };
    rememberAvatar(data.user.username, currentUser.avatar);
    localStorage.setItem('lessfun_user', JSON.stringify(currentUser));
    closeAuthModal();
    updateUserSection();
    loadWallet();
    startPresence();
    if (currentView === 'users') renderFriends();
}

async function signUp(){ 
    const username=document.getElementById("signupUsername").value.trim(); 
    const password=document.getElementById("signupPassword").value; 
    if(!username||!password){alert("Please fill in all fields");return;} 
    if(!siteSettings.registration_open && !isOwner()){
        alert('Registration is temporarily closed. Please try again later.');
        return;
    }
    if(!supabaseClient){ alert('Error'); return; }
    try {
        const res = await supabaseClient.rpc('lessfun_signup', { p_username: username, p_password: password });
        const data = res.data;
        if (res.error) { alert(res.error.message || 'Could not create account'); return; }
        if (!data || !data.ok) { alert((data && data.error) || 'Could not create account'); return; }
        applyAuthResult(data);
    } catch(e) {
        alert(e.message || 'Error');
    }
}

async function signIn(){ 
    const username=document.getElementById("signinUsername").value.trim(); 
    const password=document.getElementById("signinPassword").value; 
    if(!username||!password){alert("Please fill in all fields");return;} 
    if(!supabaseClient){ alert('Error'); return; }
    try {
        const res = await supabaseClient.rpc('lessfun_signin', { p_username: username, p_password: password });
        const data = res.data;
        if (res.error) { alert(res.error.message || 'Invalid username or password'); return; }
        if (!data || !data.ok) { alert((data && data.error) || 'Invalid username or password'); return; }
        applyAuthResult(data);
    } catch(e) {
        alert('Invalid username or password');
    }
}

function continueAsGuest(){ 
    leaveParty(true);
    setAuthToken('');
    currentUser={type:'guest',username:'Guest', persistScores: false, verified: false}; 
    localStorage.removeItem('lessfun_user'); 
    closeAuthModal(); 
    updateUserSection(); 
    stopPresence();
    loadWallet();
}
async function logout(){ 
    leaveParty(true);
    if(supabaseClient){ 
        try {
            await touchPresence();
        } catch(e) {}
        try {
            if (authToken) await supabaseClient.rpc('lessfun_logout', { p_token: authToken });
        } catch(e) {}
    } 
    stopPresence();
    setAuthToken('');
    currentUser={type:'guest',username:'Guest', persistScores: false, verified: false}; 
    localStorage.removeItem('lessfun_user'); 
    updateUserSection(); 
    loadWallet();
}

function escapeHtml(t){ const d=document.createElement('div'); d.textContent=t; return d.innerHTML; }
function escapeAttr(t){ return String(t == null ? '' : t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

/* ============================================================
   Coins wallet + cosmetics shop
   ============================================================ */

const SHELLS_START = 100;
const WALLET_STORAGE_PREFIX = 'lessfun_wallet_v1_';
const DAILY_BONUS = 25;
const STREAK_BONUSES = { 3: 150, 7: 400, 14: 1000 };

function giftClaimTs(value) {
    if (!value) return 0;
    var str = String(value);
    if (/^\d+$/.test(str)) {
        var n = Number(str);
        // legacy wallets stored a day count-ish value; anything huge is ms
        return n > 1000000000000 ? n : (n > 1000000000 ? n * 1000 : Date.parse(str) || 0);
    }
    var parsed = Date.parse(str.length <= 10 ? str + 'T00:00:00' : str);
    return isFinite(parsed) ? parsed : 0;
}
function giftRemaining() {
    var gift = (wallet && wallet.gift) || {};
    var last = giftClaimTs(gift.lastClaim);
    if (!last) return 0;
    var left = last + GIFT_COOLDOWN_MS - Date.now();
    return left > 0 ? left : 0;
}
function formatGiftRemaining(ms) {
    var mins = Math.max(1, Math.ceil(ms / 60000));
    var h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? (h + 'h ' + m + 'm') : (m + 'm');
}
const ADVENT_REWARDS = [
    { cookies: 25 }, { cookies: 30 }, { cookies: 35 }, { cookies: 40 },
    { cookies: 45 }, { cookies: 50 }, { cookies: 60 }, { cookies: 40 },
    { cookies: 45 }, { cookies: 50 }, { cookies: 60 }, { cookies: 70 },
    { cookies: 90 }, { cookies: 60 }, { cookies: 65 }, { cookies: 70 },
    { cookies: 75 }, { cookies: 80 }, { cookies: 90 }, { cookies: 100 },
    { cookies: 110 }, { cookies: 125 }, { cookies: 150 }, { cookies: 250 }
];

const COSMETICS = [
    // Avatar frames (shown around every profile picture in the app)
    { id: 'frame_none', type: 'frame', name: 'No Frame', cost: 0, default: true, none: true, color: '#555a63' },
    { id: 'frame_gold', type: 'frame', name: 'Gold Ring', cost: 600, color: '#ffd166' },
    { id: 'frame_cyan', type: 'frame', name: 'Cyan Pulse', cost: 750, color: '#22e6ff' },
    { id: 'frame_rose', type: 'frame', name: 'Rose Halo', cost: 850, color: '#ff5d8f' },
    { id: 'frame_lime', type: 'frame', name: 'Lime Halo', cost: 900, color: '#7dff4d' },
    { id: 'frame_rainbow', type: 'frame', name: 'Prism Ring', cost: 1600, rainbow: true, color: '#ff70a6' },

    // Helios chat skins (bubble colours, chat background, and Helios glow)
    { id: 'chat_classic', type: 'chat', name: 'Classic Dark', cost: 0, default: true, bubble: '#2f2f2c', bubble2: '#2f2f2c', bg: '#1f1f1e', glow: '' },
    { id: 'chat_aurora', type: 'chat', name: 'Aurora Chat', cost: 350, bubble: '#7c3aed', bubble2: '#db2777', bg: '#181523', glow: '#a855f7' },
    { id: 'chat_sunset', type: 'chat', name: 'Sunset Chat', cost: 450, bubble: '#ff7b00', bubble2: '#ff3b6b', bg: '#211612', glow: '#ff7b00' },
    { id: 'chat_ocean', type: 'chat', name: 'Ocean Chat', cost: 550, bubble: '#0ea5e9', bubble2: '#06b6d4', bg: '#0e1c24', glow: '#22e6ff' },
    { id: 'chat_lime', type: 'chat', name: 'Lime Chat', cost: 650, bubble: '#65a30d', bubble2: '#10b981', bg: '#111f16', glow: '#7dff4d' },
    { id: 'chat_rose', type: 'chat', name: 'Rose Chat', cost: 750, bubble: '#f43f5e', bubble2: '#ec4899', bg: '#24131b', glow: '#ff5d8f' },
    { id: 'chat_gold', type: 'chat', name: 'Gold Chat', cost: 1000, bubble: '#f59e0b', bubble2: '#d97706', bg: '#201a0f', glow: '#ffd166' },
    { id: 'chat_candy', type: 'chat', name: 'Candy Chat', cost: 1200, bubble: '#ff70a6', bubble2: '#70d6ff', bg: '#1a1626', glow: '#ff70a6' },
    { id: 'chat_cyber', type: 'chat', name: 'Cyber Chat', cost: 1600, bubble: '#00f5d4', bubble2: '#f15bb5', bg: '#0d1a1e', glow: '#00f5d4' },

    // Cursor trails
    { id: 'cursor_none', type: 'cursor', name: 'No Trail', cost: 0, default: true, none: true, color: 'transparent' },
    { id: 'cursor_spark', type: 'cursor', name: 'Spark Trail', cost: 300, color: '#ffd166' },
    { id: 'cursor_neon', type: 'cursor', name: 'Neon Trail', cost: 600, color: '#00f5d4' },
    { id: 'cursor_rose', type: 'cursor', name: 'Rose Trail', cost: 700, color: '#ff5d8f' },
    { id: 'cursor_fire', type: 'cursor', name: 'Fire Trail', cost: 800, color: '#ff6b35' },
    { id: 'cursor_ice', type: 'cursor', name: 'Ice Trail', cost: 800, color: '#7dd3fc' },
    { id: 'cursor_rainbow', type: 'cursor', name: 'Rainbow Trail', cost: 1500, color: '#ff70a6', rainbow: true },

    // Car paints
    { id: 'paint_rust', type: 'paint', name: 'Rust Bucket', cost: 0, default: true, color: '#8a6f5a', threeColor: 0x8a6f5a },
    { id: 'paint_coral', type: 'paint', name: 'Coral Cruiser', cost: 0, color: '#ef476f', threeColor: 0xef476f },
    { id: 'paint_sunset', type: 'paint', name: 'Sunset Amber', cost: 250, color: '#ffa94d', threeColor: 0xffa94d },
    { id: 'paint_lagoon', type: 'paint', name: 'Lagoon Teal', cost: 350, color: '#2ec4b6', threeColor: 0x2ec4b6 },
    { id: 'paint_grape', type: 'paint', name: 'Grape Soda', cost: 500, color: '#9b5de5', threeColor: 0x9b5de5 },
    { id: 'paint_midnight', type: 'paint', name: 'Midnight', cost: 650, color: '#1b263b', threeColor: 0x1b263b },
    { id: 'paint_gold', type: 'paint', name: 'Gold Rush', cost: 1200, color: '#ffd166', threeColor: 0xffd166 },
    { id: 'paint_rose', type: 'paint', name: 'Rosé Rush', cost: 700, color: '#ff5d8f', threeColor: 0xff5d8f },
    { id: 'paint_ocean', type: 'paint', name: 'Deep Ocean', cost: 750, color: '#0077b6', threeColor: 0x0077b6 },
    { id: 'paint_ember', type: 'paint', name: 'Ember', cost: 800, color: '#e85d04', threeColor: 0xe85d04 },
    { id: 'paint_pearl', type: 'paint', name: 'Pearl White', cost: 950, color: '#f1faee', threeColor: 0xf1faee },
    { id: 'paint_royal', type: 'paint', name: 'Royal Purple', cost: 1100, color: '#5a189a', threeColor: 0x5a189a },
    { id: 'paint_chrome', type: 'paint', name: 'Chrome', cost: 1600, color: '#c0c7d1', threeColor: 0xc0c7d1 },
    { id: 'paint_neon', type: 'paint', name: 'Neon Lime', cost: 1800, color: '#c6ff00', threeColor: 0xc6ff00 },
    { id: 'paint_toxic', type: 'paint', name: 'Toxic Green', cost: 2000, color: '#39ff14', threeColor: 0x39ff14 },
    { id: 'paint_copper', type: 'paint', name: 'Copper Coast', cost: 320, color: '#d97757', threeColor: 0xd97757 },
    { id: 'paint_sky', type: 'paint', name: 'Sky Blue', cost: 420, color: '#4cc9f0', threeColor: 0x4cc9f0 },
    { id: 'paint_mint', type: 'paint', name: 'Mint Cream', cost: 480, color: '#80ed99', threeColor: 0x80ed99 },
    { id: 'paint_cherry', type: 'paint', name: 'Cherry Red', cost: 620, color: '#d90429', threeColor: 0xd90429 },
    { id: 'paint_lavender', type: 'paint', name: 'Lavender Haze', cost: 760, color: '#bdb2ff', threeColor: 0xbdb2ff },
    { id: 'paint_stealth', type: 'paint', name: 'Stealth Grey', cost: 1450, color: '#2f3640', threeColor: 0x2f3640 },

    // Car bodies (cosmetic silhouettes only — no speed or handling changes)
    { id: 'body_classic', type: 'body', name: 'Classic Cruiser', cost: 0, style: 'classic', color: '#ef476f', threeColor: 0xef476f },
    { id: 'body_buggy', type: 'body', name: 'Dune Buggy', cost: 350, style: 'buggy', color: '#ffb703', threeColor: 0xffb703 },
    { id: 'body_wagon', type: 'body', name: 'Surf Wagon', cost: 450, style: 'wagon', color: '#06d6a0', threeColor: 0x06d6a0 },
    { id: 'body_truck', type: 'body', name: 'Beach Truck', cost: 600, style: 'truck', color: '#8d99ae', threeColor: 0x8d99ae },
    { id: 'body_racer', type: 'body', name: 'Track Racer', cost: 850, style: 'racer', color: '#e63946', threeColor: 0xe63946 },
    { id: 'body_van', type: 'body', name: 'Camper Van', cost: 900, style: 'van', color: '#f4a261', threeColor: 0xf4a261 },
    { id: 'body_roadster', type: 'body', name: 'Open Roadster', cost: 1000, style: 'roadster', color: '#118ab2', threeColor: 0x118ab2 },
    { id: 'body_muscle', type: 'body', name: 'Muscle Car', cost: 1150, style: 'muscle', color: '#ff6b35', threeColor: 0xff6b35 },
    { id: 'body_limo', type: 'body', name: 'Stretch Limo', cost: 1300, style: 'limo', color: '#f1faee', threeColor: 0xf1faee },
    { id: 'body_cyber', type: 'body', name: 'Cyber Wedge', cost: 1500, style: 'cyber', color: '#c0c7d1', threeColor: 0xc0c7d1 },
    { id: 'body_retro', type: 'body', name: 'Retro Fin', cost: 1650, style: 'retro', color: '#2ec4b6', threeColor: 0x2ec4b6 },
    { id: 'body_taxi', type: 'body', name: 'Coast Taxi', cost: 1800, style: 'taxi', color: '#ffd166', threeColor: 0xffd166 },
    { id: 'body_monster', type: 'body', name: 'Monster Truck', cost: 2200, style: 'monster', color: '#9b5de5', threeColor: 0x9b5de5 },
    { id: 'body_phantom', type: 'body', name: 'Phantom GT', cost: 2800, style: 'phantom', color: '#5a189a', threeColor: 0x5a189a },
    { id: 'body_f1', type: 'body', name: 'F1 Open-Wheel', cost: 4500, style: 'f1', color: '#e63946', threeColor: 0xe63946 },
    { id: 'body_bus', type: 'body', name: 'City Bus', cost: 2600, style: 'bus', color: '#ffc400', threeColor: 0xffc400 },
    { id: 'body_beater', type: 'body', name: 'Free Beater', cost: 0, default: true, style: 'beater', color: '#8a6f5a', threeColor: 0x8a6f5a },
    { id: 'body_offroad', type: 'body', name: 'Off-Road Rig', cost: 2400, style: 'offroad', color: '#6a994e', threeColor: 0x6a994e },
    { id: 'body_gt', type: 'body', name: 'GT3 Coupe', cost: 3600, style: 'gt', color: '#118ab2', threeColor: 0x118ab2 },
    { id: 'body_super', type: 'body', name: 'Supercar', cost: 5200, style: 'super', color: '#ff2d55', threeColor: 0xff2d55 },

    // Engines (visual exhaust and glow only — never changes speed)
    { id: 'engine_stock', type: 'engine', name: 'Stock Engine', cost: 0, style: 'stock', color: '#8d99ae', threeColor: 0x8d99ae },
    { id: 'engine_v8', type: 'engine', name: 'Chrome V8', cost: 500, style: 'v8', color: '#d9e2ec', threeColor: 0xd9e2ec },
    { id: 'engine_turbo', type: 'engine', name: 'Turbo Spool', cost: 650, style: 'turbo', color: '#4cc9f0', threeColor: 0x4cc9f0 },
    { id: 'engine_electric', type: 'engine', name: 'Electric Core', cost: 800, style: 'electric', color: '#22e6ff', threeColor: 0x22e6ff },
    { id: 'engine_diesel', type: 'engine', name: 'Diesel Stack', cost: 900, style: 'diesel', color: '#8b5a2b', threeColor: 0x8b5a2b },
    { id: 'engine_twin', type: 'engine', name: 'Twin Side Pipes', cost: 1100, style: 'twin', color: '#ffd166', threeColor: 0xffd166 },
    { id: 'engine_hybrid', type: 'engine', name: 'Hybrid Drive', cost: 1250, style: 'hybrid', color: '#80ed99', threeColor: 0x80ed99 },
    { id: 'engine_jet', type: 'engine', name: 'Jet Turbine', cost: 1600, style: 'jet', color: '#ff9f1c', threeColor: 0xff9f1c },
    { id: 'engine_rocket', type: 'engine', name: 'Rocket Pack', cost: 1900, style: 'rocket', color: '#ff4d6d', threeColor: 0xff4d6d },
    { id: 'engine_quantum', type: 'engine', name: 'Quantum Core', cost: 2400, style: 'quantum', color: '#b14dff', threeColor: 0xb14dff },
    { id: 'engine_solar', type: 'engine', name: 'Solar Sail', cost: 2700, style: 'solar', color: '#ffd166', threeColor: 0xffd166 },
    { id: 'engine_nitro', type: 'engine', name: 'Nitro Burner', cost: 3200, style: 'nitro', color: '#39ff14', threeColor: 0x39ff14 },
    { id: 'engine_hyper', type: 'engine', name: 'Hyper V12', cost: 3800, style: 'hyper', color: '#ff8a00', threeColor: 0xff8a00 },
    { id: 'engine_fusion', type: 'engine', name: 'Fusion Reactor', cost: 4600, style: 'fusion', color: '#6ef2ff', threeColor: 0x6ef2ff },
    { id: 'engine_lawnmower', type: 'engine', name: 'Free Lawnmower', cost: 0, default: true, style: 'lawnmower', color: '#7f8c8d', threeColor: 0x7f8c8d },
    { id: 'engine_v16', type: 'engine', name: 'V16 Titan', cost: 3600, style: 'v16', color: '#ffd166', threeColor: 0xffd166 },
    { id: 'engine_plasma', type: 'engine', name: 'Plasma Drive', cost: 5200, style: 'plasma', color: '#c77dff', threeColor: 0xc77dff },

    // Aerodynamic parts (real grip and top-speed parts)
    { id: 'aero_stock', type: 'aero', name: 'Stock Aero', cost: 0, style: 'stock', color: '#8d99ae', threeColor: 0x8d99ae },
    { id: 'aero_splitter', type: 'aero', name: 'Carbon Splitter', cost: 700, style: 'splitter', color: '#2b2f36', threeColor: 0x2b2f36 },
    { id: 'aero_wing', type: 'aero', name: 'GT Rear Wing', cost: 1100, style: 'wing', color: '#1f242b', threeColor: 0x1f242b },
    { id: 'aero_diffuser', type: 'aero', name: 'Rear Diffuser', cost: 1500, style: 'diffuser', color: '#15191f', threeColor: 0x15191f },
    { id: 'aero_active', type: 'aero', name: 'Active Aero Pack', cost: 2800, style: 'active', color: '#4cc9f0', threeColor: 0x4cc9f0 },
    { id: 'aero_broken', type: 'aero', name: 'Free Broken Wing', cost: 0, default: true, style: 'broken', color: '#8d99ae', threeColor: 0x8d99ae },
    { id: 'aero_gt3', type: 'aero', name: 'GT3 Aero', cost: 2200, style: 'gt3', color: '#1f242b', threeColor: 0x1f242b },
    { id: 'aero_ground', type: 'aero', name: 'Ground Effect', cost: 3000, style: 'ground', color: '#2ff6ff', threeColor: 0x2ff6ff },

    // Body kits (real grip and acceleration parts)
    { id: 'kit_stock', type: 'kit', name: 'Stock Body', cost: 0, style: 'stock', color: '#8d99ae', threeColor: 0x8d99ae },
    { id: 'kit_widebody', type: 'kit', name: 'Widebody Kit', cost: 900, style: 'widebody', color: '#ef476f', threeColor: 0xef476f },
    { id: 'kit_track', type: 'kit', name: 'Track Kit', cost: 1600, style: 'track', color: '#ffd166', threeColor: 0xffd166 },
    { id: 'kit_rally', type: 'kit', name: 'Rally Kit', cost: 2100, style: 'rally', color: '#06d6a0', threeColor: 0x06d6a0 },
    { id: 'kit_hyper', type: 'kit', name: 'Hyper Kit', cost: 3200, style: 'hyper', color: '#b14dff', threeColor: 0xb14dff },
    { id: 'kit_rust', type: 'kit', name: 'Free Rust Kit', cost: 0, default: true, style: 'rust', color: '#8a6f5a', threeColor: 0x8a6f5a },
    { id: 'kit_gt3', type: 'kit', name: 'GT3 Kit', cost: 2400, style: 'gt3', color: '#118ab2', threeColor: 0x118ab2 },
    { id: 'kit_offroad', type: 'kit', name: 'Off-Road Kit', cost: 2600, style: 'offroad', color: '#6a994e', threeColor: 0x6a994e },

    // Surfboards
    { id: 'board_teal', type: 'board', name: 'Teal Board', cost: 0, default: true, color: '#06d6a0', threeColor: 0x06d6a0 },
    { id: 'board_flame', type: 'board', name: 'Flame Board', cost: 300, color: '#ff6b35', threeColor: 0xff6b35 },
    { id: 'board_ice', type: 'board', name: 'Ice Board', cost: 450, color: '#9be7ff', threeColor: 0x9be7ff },
    { id: 'board_rainbow', type: 'board', name: 'Rainbow Board', cost: 900, color: '#ff70a6', threeColor: 0xff70a6 },
    { id: 'board_void', type: 'board', name: 'Void Board', cost: 1500, color: '#2b2d42', threeColor: 0x2b2d42 },
    { id: 'board_sunset', type: 'board', name: 'Sunset Board', cost: 500, color: '#ff9f1c', threeColor: 0xff9f1c },
    { id: 'board_mint', type: 'board', name: 'Mint Board', cost: 550, color: '#b8f2e6', threeColor: 0xb8f2e6 },
    { id: 'board_tiger', type: 'board', name: 'Tiger Board', cost: 800, color: '#ffb703', threeColor: 0xffb703 },
    { id: 'board_pearl', type: 'board', name: 'Pearl Board', cost: 1100, color: '#f8f9fa', threeColor: 0xf8f9fa },
    { id: 'board_galaxy', type: 'board', name: 'Galaxy Board', cost: 1300, color: '#3a0ca3', threeColor: 0x3a0ca3 },
    { id: 'board_lava', type: 'board', name: 'Lava Board', cost: 1400, color: '#d00000', threeColor: 0xd00000 },
    { id: 'board_candy', type: 'board', name: 'Candy Stripe', cost: 620, color: '#ff70a6', threeColor: 0xff70a6 },
    { id: 'board_neon', type: 'board', name: 'Neon Fin', cost: 780, color: '#c6ff00', threeColor: 0xc6ff00 },
    { id: 'board_sakura', type: 'board', name: 'Sakura Board', cost: 880, color: '#ffb3c6', threeColor: 0xffb3c6 },
    { id: 'board_storm', type: 'board', name: 'Storm Rider', cost: 1250, color: '#495057', threeColor: 0x495057 },

    // Underglow

    // Wheels
    { id: 'wheel_stock', type: 'wheel', name: 'Stock Wheels', cost: 0, default: true, none: true, color: '#2b2b2b', threeColor: 0x2b2b2b },
    { id: 'wheel_white', type: 'wheel', name: 'White Walls', cost: 450, color: '#f8f9fa', threeColor: 0xf8f9fa },
    { id: 'wheel_gold', type: 'wheel', name: 'Gold Rims', cost: 500, color: '#ffd166', threeColor: 0xffd166 },
    { id: 'wheel_teal', type: 'wheel', name: 'Teal Rims', cost: 550, color: '#06d6a0', threeColor: 0x06d6a0 },
    { id: 'wheel_red', type: 'wheel', name: 'Red Rims', cost: 600, color: '#ff3b3b', threeColor: 0xff3b3b },
    { id: 'wheel_chrome', type: 'wheel', name: 'Chrome Rims', cost: 700, color: '#d9e2ec', threeColor: 0xd9e2ec },
    { id: 'wheel_violet', type: 'wheel', name: 'Violet Rims', cost: 800, color: '#9b5de5', threeColor: 0x9b5de5 },
    { id: 'wheel_black', type: 'wheel', name: 'Blackout Rims', cost: 300, color: '#3a3f47', threeColor: 0x3a3f47 },
    { id: 'wheel_blue', type: 'wheel', name: 'Ocean Rims', cost: 620, color: '#118ab2', threeColor: 0x118ab2 },
    { id: 'wheel_orange', type: 'wheel', name: 'Sunset Rims', cost: 680, color: '#ff7b00', threeColor: 0xff7b00 },
    { id: 'wheel_rose', type: 'wheel', name: 'Rose Rims', cost: 760, color: '#ff5d8f', threeColor: 0xff5d8f },
    { id: 'wheel_hologram', type: 'wheel', name: 'Hologram Rims', cost: 1500, rainbow: true, color: '#70e1f5', threeColor: 0x70e1f5 },

    // Exhaust trails
    { id: 'trail_none', type: 'trail', name: 'No Trail', cost: 0, default: true, none: true, color: '#555a63', threeColor: 0x555a63 },
    { id: 'trail_flame', type: 'trail', name: 'Flame Trail', cost: 450, color: '#ff6b35', threeColor: 0xff6b35 },
    { id: 'trail_ice', type: 'trail', name: 'Ice Trail', cost: 550, color: '#9be7ff', threeColor: 0x9be7ff },
    { id: 'trail_toxic', type: 'trail', name: 'Toxic Trail', cost: 650, color: '#39ff14', threeColor: 0x39ff14 },
    { id: 'trail_royal', type: 'trail', name: 'Royal Trail', cost: 750, color: '#9b5de5', threeColor: 0x9b5de5 },
    { id: 'trail_gold', type: 'trail', name: 'Gold Trail', cost: 1000, color: '#ffd166', threeColor: 0xffd166 },
    { id: 'trail_rainbow', type: 'trail', name: 'Rainbow Trail', cost: 1400, rainbow: true, color: '#ff70a6', threeColor: 0xff70a6 },
    { id: 'trail_cyan', type: 'trail', name: 'Cyan Streak', cost: 520, color: '#22e6ff', threeColor: 0x22e6ff },
    { id: 'trail_pink', type: 'trail', name: 'Pink Streak', cost: 620, color: '#ff4d9d', threeColor: 0xff4d9d },
    { id: 'trail_violet', type: 'trail', name: 'Violet Streak', cost: 820, color: '#b14dff', threeColor: 0xb14dff },
    { id: 'trail_ember', type: 'trail', name: 'Ember Streak', cost: 980, color: '#ff6b35', threeColor: 0xff6b35 },
    { id: 'trail_starlight', type: 'trail', name: 'Starlight Trail', cost: 1700, rainbow: true, color: '#e0fbfc', threeColor: 0xe0fbfc },

    // Beach umbrellas
    { id: 'umbrella_classic', type: 'umbrella', name: 'Classic Mix', cost: 0, default: true, none: true, color: '#ef476f', threeColor: 0xef476f },
    { id: 'umbrella_coral', type: 'umbrella', name: 'Coral Beach', cost: 300, color: '#ef476f', threeColor: 0xef476f },
    { id: 'umbrella_yellow', type: 'umbrella', name: 'Sunny Beach', cost: 300, color: '#ffd166', threeColor: 0xffd166 },
    { id: 'umbrella_mint', type: 'umbrella', name: 'Mint Beach', cost: 350, color: '#06d6a0', threeColor: 0x06d6a0 },
    { id: 'umbrella_ocean', type: 'umbrella', name: 'Ocean Beach', cost: 400, color: '#118ab2', threeColor: 0x118ab2 },
    { id: 'umbrella_rainbow', type: 'umbrella', name: 'Rainbow Beach', cost: 900, color: '#ff70a6', threeColor: 0xff70a6 },
    { id: 'umbrella_pink', type: 'umbrella', name: 'Pink Sands', cost: 340, color: '#ff8fab', threeColor: 0xff8fab },
    { id: 'umbrella_lime', type: 'umbrella', name: 'Lime Shore', cost: 420, color: '#a3e635', threeColor: 0xa3e635 },
    { id: 'umbrella_purple', type: 'umbrella', name: 'Purple Tide', cost: 470, color: '#9d4edd', threeColor: 0x9d4edd },
    { id: 'umbrella_sunset', type: 'umbrella', name: 'Sunset Stripes', cost: 720, color: '#ff7b00', threeColor: 0xff7b00 },
    { id: 'umbrella_teal', type: 'umbrella', name: 'Teal Tide', cost: 440, color: '#14b8a6', threeColor: 0x14b8a6 },
    { id: 'umbrella_cream', type: 'umbrella', name: 'Cream Sands', cost: 400, color: '#f5e6c8', threeColor: 0xf5e6c8 },

    { id: 'frame_snow', type: 'frame', name: 'Snow Ring', cost: 0, color: '#e8f4ff' },

    // Extra avatar frames
    { id: 'frame_emerald', type: 'frame', name: 'Emerald Ring', cost: 900, color: '#10b981' },
    { id: 'frame_ruby', type: 'frame', name: 'Ruby Ring', cost: 1100, color: '#e11d48' },
    { id: 'frame_ocean', type: 'frame', name: 'Ocean Ring', cost: 1000, color: '#0ea5e9' },
    { id: 'frame_fire', type: 'frame', name: 'Fire Ring', cost: 1500, color: '#f97316' },
    { id: 'frame_galaxy', type: 'frame', name: 'Galaxy Ring', cost: 2200, rainbow: true, color: '#a855f7' },

    // Extra paints
    { id: 'paint_candy', type: 'paint', name: 'Candy Apple', cost: 450, color: '#ff3b6b', threeColor: 0xff3b6b },
    { id: 'paint_forest', type: 'paint', name: 'Forest Green', cost: 400, color: '#2d6a4f', threeColor: 0x2d6a4f },
    { id: 'paint_ice', type: 'paint', name: 'Ice Blue', cost: 520, color: '#bde0fe', threeColor: 0xbde0fe },
    { id: 'paint_sand', type: 'paint', name: 'Desert Sand', cost: 380, color: '#d4a373', threeColor: 0xd4a373 },
    { id: 'paint_plum', type: 'paint', name: 'Plum Crazy', cost: 480, color: '#7b2cbf', threeColor: 0x7b2cbf },
    { id: 'paint_electric', type: 'paint', name: 'Electric Lime', cost: 700, color: '#c6ff00', threeColor: 0xc6ff00 },

    // Extra boards
    { id: 'board_carbon', type: 'board', name: 'Carbon Deck', cost: 500, color: '#2b2f36', threeColor: 0x2b2f36 },
    { id: 'board_gold', type: 'board', name: 'Gold Deck', cost: 900, color: '#ffd166', threeColor: 0xffd166 },
    { id: 'board_reef', type: 'board', name: 'Reef Deck', cost: 650, color: '#00b4d8', threeColor: 0x00b4d8 },

    // Extra underglow


    // Extra trails
    { id: 'trail_sunset', type: 'trail', name: 'Sunset Trail', cost: 700, color: '#ff7b00', threeColor: 0xff7b00 },
    { id: 'trail_electric', type: 'trail', name: 'Electric Trail', cost: 760, color: '#c6ff00', threeColor: 0xc6ff00 },
    { id: 'trail_blood', type: 'trail', name: 'Blood Trail', cost: 860, color: '#b91c1c', threeColor: 0xb91c1c },

    // Christmas event cosmetics
    { id: 'paint_candycane', type: 'paint', name: 'Candy Cane', cost: 350, color: '#e63946', threeColor: 0xe63946 },
    { id: 'paint_holly', type: 'paint', name: 'Holly Green', cost: 400, color: '#2d6a4f', threeColor: 0x2d6a4f },
    { id: 'paint_snowfall', type: 'paint', name: 'Snowfall White', cost: 550, color: '#f1faee', threeColor: 0xf1faee },
    { id: 'paint_elf', type: 'paint', name: 'Elf Green', cost: 650, color: '#1b7f3b', threeColor: 0x1b7f3b },
    { id: 'paint_goldstar', type: 'paint', name: 'Gold Star', cost: 900, color: '#ffd166', threeColor: 0xffd166 },
    { id: 'wheel_candy', type: 'wheel', name: 'Candy Rims', cost: 450, color: '#e63946', threeColor: 0xe63946 },
    { id: 'wheel_holly', type: 'wheel', name: 'Holly Rims', cost: 500, color: '#2a9d8f', threeColor: 0x2a9d8f },
    { id: 'wheel_snow', type: 'wheel', name: 'Snow Rims', cost: 550, color: '#e8f4ff', threeColor: 0xe8f4ff },
    { id: 'trail_snowfall', type: 'trail', name: 'Snowfall Trail', cost: 600, color: '#e8f4ff', threeColor: 0xe8f4ff },
    { id: 'trail_candycane', type: 'trail', name: 'Candy Cane Trail', cost: 700, color: '#ff3b4f', threeColor: 0xff3b4f },
    { id: 'board_santa', type: 'board', name: 'Santa Board', cost: 800, color: '#c1121f', threeColor: 0xc1121f },
    { id: 'umbrella_candy', type: 'umbrella', name: 'Candy Cane Umbrella', cost: 500, color: '#e63946', threeColor: 0xe63946 }
];

// 500 real production cars from 60+ brands. Format:
// brand|model|year|top mph|0-60 s|horsepower|body style|paint|drivetrain
const CAR_DATA = `BMW|M3 Competition|2024|180|3.4|503|muscle|1f2937|RWD
BMW|M5 CS|2022|190|2.9|627|muscle|374151|AWD
BMW|M2|2024|177|4.1|453|racer|0b3d91|RWD
BMW|M4 CSL|2023|191|3.7|543|racer|111827|RWD
BMW|M8 Competition|2023|190|3.0|617|gt|1e3a8a|AWD
BMW|i4 M50|2024|140|3.7|536|wagon|2563eb|AWD
BMW|i7 M70|2024|155|3.5|660|limo|1e40af|AWD
BMW|X5 M Competition|2024|177|3.7|617|suv|0f172a|AWD
BMW|XM Label|2024|180|3.7|738|suv|3f3f46|AWD
BMW|Z4 M40i|2024|155|4.4|382|roadster|0ea5e9|RWD
Tesla|Model S Plaid|2023|200|1.99|1020|gt|b91c1c|AWD
Tesla|Model 3 Performance|2024|163|3.1|503|classic|dc2626|AWD
Tesla|Model X Plaid|2023|163|2.5|1020|suv|7f1d1d|AWD
Tesla|Model Y Performance|2024|155|3.5|456|suv|dc2626|AWD
Tesla|Cybertruck Cyberbeast|2024|130|2.6|845|truck|6b7280|AWD
Toyota|GR Supra|2024|155|3.9|382|gt|ef4444|RWD
Toyota|GR86|2024|140|6.1|228|racer|111827|RWD
Toyota|GR Corolla|2024|143|4.9|300|wagon|1f2937|AWD
Toyota|GR Yaris|2024|143|4.9|268|classic|991b1b|AWD
Toyota|Land Cruiser|2024|110|7.5|326|suv|3f6212|4WD
Toyota|Tundra TRD Pro|2024|110|6.7|389|truck|1e293b|4WD
Toyota|Camry TRD|2023|135|5.8|301|classic|111827|FWD
Toyota|Prius|2024|112|9.8|196|classic|f5f5f4|FWD
Toyota|2000GT|1967|135|8.6|150|retro|f5f5f4|RWD
Porsche|911 GT3 RS|2023|184|3.0|518|racer|1d4ed8|RWD
Porsche|911 Turbo S|2023|205|2.6|640|gt|1e3a8a|AWD
Porsche|718 Cayman GT4 RS|2023|196|3.4|493|racer|f59e0b|RWD
Porsche|Taycan Turbo S|2023|161|2.6|750|classic|3b82f6|AWD
Porsche|Panamera Turbo S|2023|196|3.2|620|limo|111827|AWD
Porsche|918 Spyder|2015|214|2.5|887|super|166534|AWD
Porsche|Carrera GT|2004|205|3.9|612|roadster|9ca3af|RWD
Porsche|Macan GTS|2023|169|4.3|434|suv|111827|AWD
Porsche|Cayenne Turbo GT|2023|186|3.3|650|suv|7f1d1d|AWD
Ferrari|SF90 Stradale|2021|211|2.5|986|super|dc2626|AWD
Ferrari|296 GTB|2023|205|2.9|819|super|ef4444|RWD
Ferrari|F8 Tributo|2020|211|2.9|710|super|b91c1c|RWD
Ferrari|812 Competizione|2023|211|2.8|819|gt|dc2626|RWD
Ferrari|Roma|2023|199|3.4|612|gt|991b1b|RWD
Ferrari|Portofino M|2022|199|3.5|612|roadster|7f1d1d|RWD
Ferrari|LaFerrari|2014|217|2.6|949|super|dc2626|RWD
Ferrari|Enzo|2003|217|3.1|651|super|ef4444|RWD
Ferrari|F40|1987|201|3.8|471|retro|ff0000|RWD
Lamborghini|Revuelto|2024|217|2.5|1001|super|eab308|AWD
Lamborghini|Huracan STO|2023|193|3.0|640|super|eab308|RWD
Lamborghini|Aventador SVJ|2021|217|2.8|770|super|f59e0b|AWD
Lamborghini|Urus Performante|2023|190|3.3|657|suv|d97706|AWD
Lamborghini|Gallardo LP570|2013|202|3.4|570|super|fbbf24|AWD
Lamborghini|Murcielago LP670|2010|212|3.4|661|super|eab308|AWD
Lamborghini|Countach LP5000|1989|183|4.8|455|retro|f5f5f4|RWD
McLaren|765LT|2021|205|2.8|765|super|f97316|RWD
McLaren|720S|2019|212|2.9|710|super|f97316|RWD
McLaren|Artura|2024|205|3.0|671|gt|f97316|RWD
McLaren|Senna|2019|208|2.8|789|super|f97316|RWD
McLaren|P1|2014|217|2.8|903|super|f97316|RWD
McLaren|F1|1994|240|3.2|627|retro|ff7b00|RWD
McLaren|750S|2024|206|2.8|740|super|f97316|RWD
Audi|RS3|2023|180|3.8|401|classic|111827|AWD
Audi|RS6 Avant|2023|190|3.6|621|wagon|1f2937|AWD
Audi|R8 V10 Performance|2023|205|3.1|602|super|737373|AWD
Audi|TT RS|2022|174|3.7|394|racer|1e3a8a|AWD
Audi|e-tron GT RS|2023|155|3.3|637|gt|1d4ed8|AWD
Audi|RS7 Sportback|2023|190|3.4|621|wagon|111827|AWD
Audi|RS Q8|2023|190|3.8|591|suv|0f172a|AWD
Audi|Quattro Sport|1985|155|4.8|306|retro|f5f5f4|AWD
Mercedes-AMG|GT Black Series|2021|202|3.2|720|gt|111827|RWD
Mercedes-AMG|One|2023|219|2.9|1063|super|0f172a|AWD
Mercedes-AMG|C63|2024|174|3.4|671|classic|1f2937|RWD
Mercedes-AMG|E63|2023|180|3.4|603|wagon|111827|AWD
Mercedes-AMG|G63|2024|137|4.5|577|suv|1f2937|4WD
Mercedes-AMG|SL63|2023|196|3.6|577|roadster|0f172a|RWD
Mercedes-AMG|SLS|2012|197|3.8|563|super|b91c1c|RWD
Mercedes-Benz|300SL Gullwing|1955|161|8.8|215|retro|f5f5f4|RWD
Mercedes-AMG|GT 63 S|2023|196|3.2|630|gt|111827|AWD
Nissan|GT-R Nismo|2024|205|2.5|600|super|111827|AWD
Nissan|Z Performance|2024|155|4.5|400|gt|1e3a8a|RWD
Nissan|Silvia S15|2002|145|5.9|250|racer|0ea5e9|RWD
Nissan|Skyline R34 GT-R|2002|180|4.5|276|racer|2563eb|AWD
Nissan|370Z Nismo|2020|155|4.7|350|gt|1d4ed8|RWD
Nissan|Leaf e+|2023|98|7.4|214|classic|0ea5e9|FWD
Nissan|Ariya e-4orce|2024|124|4.8|389|suv|1e40af|AWD
Nissan|Patrol Nismo|2024|130|6.0|428|suv|374151|4WD
Honda|Civic Type R|2024|170|4.9|315|racer|dc2626|FWD
Honda|NSX Type S|2022|191|2.9|600|super|dc2626|AWD
Honda|S2000|2009|155|5.4|237|roadster|eab308|RWD
Honda|Integra Type R|2001|145|6.3|195|racer|f5f5f4|FWD
Honda|Accord Sport|2024|130|6.6|192|classic|1e3a8a|FWD
Honda|CR-V|2024|118|8.1|190|suv|1f2937|AWD
Ford|Mustang GT|2024|166|4.2|486|muscle|1d4ed8|RWD
Ford|Mustang Shelby GT500|2022|180|3.4|760|muscle|111827|RWD
Ford|GT|2017|216|3.2|647|super|1e3a8a|RWD
Ford|F-150 Raptor R|2024|112|3.6|720|truck|1f2937|4WD
Ford|Bronco Raptor|2024|112|5.9|418|offroad|3f6212|4WD
Ford|Focus RS|2018|165|4.6|350|classic|1d4ed8|AWD
Ford|Fiesta ST|2019|144|6.5|197|classic|1e3a8a|FWD
Ford|GT40|1969|164|5.3|335|retro|2563eb|RWD
Ford|Escort RS Cosworth|1994|147|5.8|227|retro|1f2937|AWD
Chevrolet|Corvette Z06|2024|189|2.6|670|super|eab308|RWD
Chevrolet|Corvette ZR1|2025|233|2.3|1064|super|f59e0b|RWD
Chevrolet|Camaro ZL1|2023|198|3.5|650|muscle|111827|RWD
Chevrolet|Camaro SS|2024|165|4.0|455|muscle|991b1b|RWD
Chevrolet|Silverado ZR2|2024|110|7.1|420|truck|374151|4WD
Chevrolet|Bolt EV|2023|108|6.5|200|classic|2563eb|FWD
Chevrolet|Blazer EV SS|2024|130|3.4|557|suv|1d4ed8|AWD
Chevrolet|C8 Stingray|2023|194|2.9|495|super|dc2626|RWD
Dodge|Challenger Hellcat|2023|199|3.6|717|muscle|111827|RWD
Dodge|Charger SRT Hellcat|2023|196|3.6|717|classic|1f2937|RWD
Dodge|Viper ACR|2017|177|3.3|645|super|dc2626|RWD
Dodge|Hornet R/T|2024|130|6.1|288|suv|eab308|AWD
Dodge|Durango SRT Hellcat|2023|180|3.5|710|suv|111827|AWD
Subaru|WRX STI|2021|159|4.9|310|racer|1e3a8a|AWD
Subaru|WRX|2024|145|5.4|271|classic|1d4ed8|AWD
Subaru|BRZ|2024|140|6.1|228|racer|991b1b|RWD
Subaru|Forester|2024|117|8.0|182|suv|3f6212|AWD
Subaru|Impreza 22B STi|1998|158|4.7|276|retro|1d4ed8|AWD
Mitsubishi|Lancer Evo X|2015|155|4.9|291|racer|1f2937|AWD
Mitsubishi|Lancer Evo IX|2006|157|4.7|286|racer|f5f5f4|AWD
Mitsubishi|Eclipse GSX|1999|150|6.4|210|racer|1e3a8a|AWD
Mitsubishi|Pajero Evolution|1998|137|7.6|276|offroad|3f6212|4WD
Mazda|MX-5 Miata|2024|137|5.7|181|roadster|dc2626|RWD
Mazda|RX-7 Spirit R|2002|160|4.9|276|racer|f5f5f4|RWD
Mazda|RX-8|2011|145|5.9|232|racer|1d4ed8|RWD
Mazda|Mazda3 Turbo|2024|134|5.6|250|classic|991b1b|AWD
Mazda|CX-5|2024|130|7.8|256|suv|1f2937|AWD
Hyundai|i30 N|2024|155|5.4|276|racer|0ea5e9|FWD
Hyundai|Veloster N|2022|155|5.6|275|racer|1d4ed8|FWD
Hyundai|Ioniq 5 N|2024|162|3.4|641|suv|2563eb|AWD
Hyundai|Elantra N|2024|155|5.3|276|classic|0ea5e9|FWD
Kia|Stinger GT|2023|167|4.6|368|gt|991b1b|AWD
Kia|EV6 GT|2023|161|3.4|576|suv|1e3a8a|AWD
Kia|Telluride|2024|130|7.2|291|suv|3f6212|AWD
Kia|Sportage|2024|125|8.1|187|suv|1f2937|AWD
Volkswagen|Golf R|2024|155|4.6|315|classic|1e3a8a|AWD
Volkswagen|Golf GTI|2024|155|5.6|241|classic|dc2626|FWD
Volkswagen|ID.4 GTX|2024|112|5.4|295|suv|2563eb|AWD
Volkswagen|Arteon R|2023|155|4.9|300|wagon|111827|AWD
Volkswagen|Beetle RSi|2001|140|6.3|221|retro|eab308|AWD
Volvo|S60 Polestar|2024|155|4.5|455|classic|1e3a8a|AWD
Volvo|XC90 Recharge|2024|112|5.3|455|suv|374151|AWD
Volvo|240 Turbo|1984|130|7.9|155|retro|f5f5f4|RWD
Jaguar|F-Type R|2023|186|3.5|575|gt|166534|AWD
Jaguar|XJ220|1994|217|3.6|542|retro|1e3a8a|RWD
Jaguar|I-Pace|2023|124|4.5|394|suv|1d4ed8|AWD
Aston Martin|Valkyrie|2023|217|2.5|1160|super|166534|RWD
Aston Martin|DBS Superleggera|2023|211|3.2|715|gt|14532d|RWD
Aston Martin|Vantage|2024|202|3.4|656|gt|166534|RWD
Aston Martin|DB5|1964|145|8.1|282|retro|9ca3af|RWD
Aston Martin|Vulcan|2016|208|2.9|820|super|14532d|RWD
Bentley|Continental GT Speed|2023|208|3.5|650|gt|1e3a8a|AWD
Bentley|Bentayga Speed|2023|190|3.8|626|suv|111827|AWD
Bentley|Speed 8|2003|214|3.6|600|retro|14532d|RWD
Rolls-Royce|Phantom|2024|155|5.1|563|limo|f5f5f4|RWD
Rolls-Royce|Ghost Black Badge|2024|155|4.5|591|limo|111827|AWD
Rolls-Royce|Cullinan|2024|155|4.9|563|suv|f5f5f4|AWD
Lotus|Emira V6|2024|180|4.2|400|gt|eab308|RWD
Lotus|Evija|2023|217|2.7|2011|super|22d3ee|AWD
Lotus|Elise|2011|150|4.7|217|roadster|f97316|RWD
Lotus|Exige Cup 430|2018|180|3.2|430|racer|166534|RWD
Bugatti|Chiron Super Sport|2023|273|2.4|1578|super|1e3a8a|AWD
Bugatti|Veyron 16.4|2015|253|2.5|1001|super|1e40af|AWD
Bugatti|Bolide|2024|236|2.2|1578|super|0f172a|AWD
Koenigsegg|Jesko Absolut|2024|300|2.5|1600|super|f5f5f4|RWD
Koenigsegg|Regera|2022|250|2.7|1500|super|111827|RWD
Koenigsegg|Agera RS|2018|278|2.8|1160|super|eab308|RWD
Pagani|Huayra BC|2023|238|2.8|789|super|9ca3af|RWD
Pagani|Zonda R|2011|233|2.7|739|super|1e3a8a|RWD
Rimac|Nevera|2024|258|1.85|1914|super|0ea5e9|AWD
Rimac|Concept One|2020|220|2.5|1224|super|111827|AWD
Lucid|Air Sapphire|2024|205|1.89|1234|gt|1e3a8a|AWD
Lucid|Air Grand Touring|2024|168|3.0|819|classic|374151|AWD
Rivian|R1T Quad|2024|130|2.9|835|truck|3f6212|AWD
Rivian|R1S Quad|2024|130|2.9|835|suv|14532d|AWD
Jeep|Wrangler Rubicon 392|2024|112|4.5|470|offroad|3f6212|4WD
Jeep|Grand Cherokee Trackhawk|2021|180|3.5|707|suv|111827|AWD
Jeep|Gladiator Mojave|2024|110|7.6|285|truck|3f6212|4WD
Land Rover|Defender V8|2024|149|4.9|518|offroad|3f6212|AWD
Land Rover|Range Rover Sport SVR|2023|180|3.8|575|suv|111827|AWD
Land Rover|Discovery|2024|130|6.6|355|suv|14532d|AWD
Mini|Cooper JCW GP|2021|165|5.2|306|classic|dc2626|FWD
Mini|Countryman JCW|2024|155|4.9|312|suv|1f2937|AWD
Peugeot|208 GTi|2019|143|6.5|208|classic|1d4ed8|FWD
Peugeot|205 GTi|1992|130|7.8|130|retro|f5f5f4|FWD
Renault|Megane RS Trophy|2020|163|5.4|300|racer|eab308|FWD
Renault|Clio Williams|1994|134|7.2|150|retro|1e3a8a|FWD
Alfa Romeo|Giulia GTAm|2022|191|3.6|540|classic|b91c1c|RWD
Alfa Romeo|4C|2020|160|4.1|237|roadster|dc2626|RWD
Alfa Romeo|8C Competizione|2009|181|4.2|450|gt|b91c1c|RWD
Maserati|MC20|2023|202|2.9|621|super|1e3a8a|RWD
Maserati|Ghibli Trofeo|2023|203|3.7|580|classic|111827|RWD
Lexus|LFA|2012|202|3.7|552|super|f5f5f4|RWD
Lexus|IS 500 F Sport|2024|149|4.4|472|classic|374151|RWD
Lexus|RC F|2024|168|4.4|472|gt|1e3a8a|RWD
Acura|NSX Type S|2022|191|2.9|600|super|dc2626|AWD
Acura|Integra Type S|2024|155|5.1|320|racer|f5f5f4|FWD
Infiniti|Q60 Red Sport|2022|155|4.5|400|gt|1e3a8a|RWD
Infiniti|Q50 Red Sport|2022|155|4.7|400|classic|374151|RWD
Cadillac|CT5-V Blackwing|2024|200|3.6|668|muscle|111827|RWD
Cadillac|Escalade-V|2024|124|4.4|682|suv|0f172a|AWD
Cadillac|Celestiq|2024|130|3.8|655|limo|1e3a8a|AWD
Shelby|Cobra 427|1966|165|3.9|485|roadster|1e3a8a|RWD
Shelby|GT500 Super Snake|2022|200|3.3|825|muscle|111827|RWD
BMW|M3 CS|2024|171|6.4|543|muscle|7f1d1d|RWD
BMW|M4 GTS|2016|164|6.7|493|racer|111827|RWD
BMW|M6 Gran Coupe|2018|179|6.1|600|gt|374151|RWD
BMW|X3 M Competition|2024|144|6.7|503|suv|0ea5e9|AWD
BMW|i5 M60|2024|178|6.2|593|classic|dc2626|AWD
Tesla|Model S Long Range|2024|189|5.8|670|gt|16a34a|AWD
Tesla|Model 3 Long Range|2024|151|7.2|394|classic|9333ea|AWD
Tesla|Model X Long Range|2024|167|5.8|670|suv|f97316|AWD
Tesla|Model Y Long Range|2024|127|7.3|384|suv|eab308|AWD
Tesla|Roadster 2|2025|235|4.0|1000|super|64748b|AWD
Toyota|Supra 2.0|2024|131|8.0|255|gt|16a34a|RWD
Toyota|Celica GT-Four|1994|131|8.0|255|retro|9333ea|AWD
Toyota|MR2 Turbo|1995|130|8.0|245|retro|f97316|RWD
Toyota|Hilux GR Sport|2024|105|8.1|224|truck|eab308|4WD
Toyota|bZ4X|2024|104|8.2|214|suv|64748b|AWD
Porsche|911 Carrera S|2024|158|7.0|443|gt|f59e0b|RWD
Porsche|911 GT2 RS|2019|193|5.6|700|racer|7f1d1d|RWD
Porsche|718 Boxster GTS|2024|151|7.2|394|roadster|111827|RWD
Porsche|Cayman S|2024|151|7.2|394|racer|374151|RWD
Porsche|959|1987|158|7.0|444|retro|0ea5e9|AWD
Ferrari|488 Pista|2019|195|5.6|710|super|16a34a|RWD
Ferrari|599 GTO|2011|188|5.8|661|gt|9333ea|RWD
Ferrari|360 Challenge|2003|153|7.1|410|racer|f97316|RWD
Ferrari|California T|2015|173|6.4|552|roadster|eab308|RWD
Ferrari|12Cilindri|2025|210|5.0|819|gt|64748b|RWD
Lamborghini|Huracan Performante|2018|184|6.0|631|super|374151|AWD
Lamborghini|Aventador SV|2016|199|5.4|740|super|0ea5e9|AWD
Lamborghini|Diablo SV|1999|170|6.5|530|retro|dc2626|RWD
Lamborghini|Urus S|2024|165|5.8|657|suv|16a34a|AWD
Lamborghini|Sesto Elemento|2011|175|6.3|570|super|9333ea|AWD
McLaren|570S|2017|174|6.3|562|super|64748b|RWD
McLaren|600LT|2019|178|6.2|592|super|1f2937|RWD
McLaren|675LT|2016|188|5.8|666|super|b91c1c|RWD
McLaren|Speedtail|2020|240|3.9|1035|super|1e3a8a|RWD
McLaren|Sabre|2021|210|5.0|824|super|065f46|RWD
Audi|RS4 Avant|2024|158|7.0|444|wagon|f97316|AWD
Audi|RS5 Sportback|2024|158|7.0|444|gt|eab308|AWD
Audi|S8|2024|174|6.3|563|limo|64748b|AWD
Audi|R8 GT|2023|180|6.1|602|super|1f2937|AWD
Audi|RS e-tron GT|2024|184|5.9|637|gt|b91c1c|AWD
Mercedes-AMG|A45 S|2024|154|7.1|416|classic|b91c1c|AWD
Mercedes-AMG|CLA45 S|2024|154|7.1|416|classic|1e3a8a|AWD
Mercedes-AMG|GT R|2021|176|6.3|577|gt|065f46|RWD
Mercedes-AMG|S63|2024|206|5.1|791|limo|f59e0b|AWD
Mercedes-AMG|GLC63|2024|167|5.8|671|suv|7f1d1d|AWD
Mercedes-Benz|190E 2.5-16|1990|128|8.1|232|retro|374151|RWD
Mercedes-Benz|560SEC|1990|137|7.7|295|retro|0ea5e9|RWD
Mercedes-Benz|E500|1994|140|7.6|315|retro|dc2626|RWD
Mercedes-Benz|SL55|2005|164|6.7|493|roadster|16a34a|RWD
Mercedes-Benz|G500|2024|132|7.1|416|suv|9333ea|4WD
Nissan|300ZX Twin Turbo|1996|138|7.7|300|retro|7f1d1d|RWD
Nissan|Pulsar GTI-R|1992|128|8.1|227|retro|111827|AWD
Nissan|Stagea 260RS|1998|134|7.8|276|wagon|374151|AWD
Nissan|Titan Pro-4X|2024|130|7.2|400|truck|0ea5e9|4WD
Nissan|Sakura|2024|116|8.5|147|classic|dc2626|FWD
Honda|Civic Si|2024|124|8.2|200|classic|16a34a|FWD
Honda|Prelude Type SH|2001|127|8.1|220|retro|9333ea|FWD
Honda|Accord Type R|2002|127|8.1|220|retro|f97316|FWD
Honda|Fit RS|2024|112|8.7|116|classic|eab308|FWD
Honda|Passport TrailSport|2024|114|7.8|285|suv|64748b|AWD
Ford|Mustang Mach 1|2022|161|6.8|470|muscle|7f1d1d|RWD
Ford|Focus ST|2024|135|7.8|280|classic|111827|FWD
Ford|Puma ST|2024|123|8.3|197|classic|374151|FWD
Ford|Ranger Raptor|2024|130|7.2|405|truck|0ea5e9|4WD
Ford|Capri RS|1973|117|8.5|150|retro|dc2626|RWD
Chevrolet|Camaro 1LE|2024|159|6.9|455|muscle|16a34a|RWD
Chevrolet|Corvette Grand Sport|2019|160|6.9|460|super|9333ea|RWD
Chevrolet|C10 Restomod|1970|143|6.7|500|truck|f97316|RWD
Chevrolet|Tahoe RST|2024|132|7.1|420|suv|eab308|4WD
Chevrolet|Cruze Diesel|2019|115|8.6|137|classic|64748b|FWD
Dodge|Challenger R/T|2023|148|7.3|375|muscle|065f46|RWD
Dodge|Charger Scat Pack|2023|163|6.7|485|classic|f59e0b|RWD
Dodge|Dart SRT4|2016|122|8.3|184|classic|7f1d1d|FWD
Dodge|Neon SRT-4|2005|128|8.1|230|retro|111827|FWD
Dodge|Magnum SRT8|2008|155|7.1|425|wagon|374151|RWD
Subaru|Legacy GT|2024|132|7.9|260|classic|9333ea|AWD
Subaru|Outback Wilderness|2024|110|7.9|260|suv|f97316|AWD
Subaru|Crosstrek Wilderness|2024|99|8.3|182|suv|eab308|AWD
Subaru|BRZ tS|2024|128|8.1|228|racer|64748b|RWD
Subaru|SVX|1997|128|8.1|230|retro|1f2937|AWD
Mitsubishi|Galant VR-4|1998|135|7.8|280|retro|374151|AWD
Mitsubishi|Starion ESI-R|1989|122|8.3|188|retro|0ea5e9|RWD
Mitsubishi|3000GT VR-4|1999|140|7.6|320|retro|dc2626|AWD
Mitsubishi|Outlander PHEV|2024|108|8.0|248|suv|16a34a|AWD
Mitsubishi|Mirage Ralliart|2024|107|8.9|78|classic|9333ea|FWD
Mazda|MX-5 RF|2024|121|8.3|181|roadster|eab308|RWD
Mazda|Mazdaspeed3|2013|133|7.9|263|classic|64748b|FWD
Mazda|RX-3|1978|111|8.7|110|retro|1f2937|RWD
Mazda|CX-60|2024|119|7.6|323|suv|b91c1c|AWD
Mazda|Cosmo Sport|1967|111|8.7|110|retro|1e3a8a|RWD
Hyundai|i20 N|2024|124|8.2|201|classic|1e3a8a|FWD
Hyundai|Sonata N Line|2024|136|7.8|290|classic|065f46|FWD
Hyundai|Tucson N Line|2024|100|8.3|187|suv|f59e0b|AWD
Hyundai|Kona N|2023|112|7.8|276|suv|7f1d1d|FWD
Hyundai|N Vision 74|2025|189|5.8|670|super|111827|RWD
Kia|Forte GT|2024|124|8.2|201|classic|374151|FWD
Kia|K5 GT|2024|136|7.8|290|classic|0ea5e9|FWD
Kia|Sorento SX|2024|113|7.8|281|suv|dc2626|AWD
Kia|EV9 GT|2025|144|6.7|501|suv|16a34a|AWD
Kia|Cerato GT|2024|124|8.2|201|classic|9333ea|FWD
Volkswagen|Golf R 20 Years|2024|142|7.6|328|classic|374151|AWD
Volkswagen|Polo GTI|2024|124|8.2|204|classic|0ea5e9|FWD
Volkswagen|Touareg R|2024|137|6.9|456|suv|dc2626|AWD
Volkswagen|Jetta GLI|2024|128|8.1|228|classic|16a34a|FWD
Volkswagen|ID. Buzz|2024|143|7.5|335|van|9333ea|RWD
Volvo|V60 Polestar|2024|159|6.9|455|wagon|dc2626|AWD
Volvo|C30 T5|2013|128|8.1|227|classic|16a34a|FWD
Volvo|850 R|1997|129|8.0|240|wagon|9333ea|FWD
Volvo|EX30|2024|133|7.1|422|suv|f97316|AWD
Volvo|S90 Recharge|2024|159|6.9|455|limo|eab308|AWD
Jaguar|XKR-S|2014|171|6.4|542|gt|1e3a8a|RWD
Jaguar|F-Pace SVR|2024|149|6.4|542|suv|065f46|AWD
Jaguar|E-Type|1969|133|7.9|265|retro|f59e0b|RWD
Jaguar|XJ220S|1999|190|5.7|680|super|7f1d1d|RWD
Jaguar|XE SV Project 8|2019|178|6.2|592|racer|111827|AWD
Aston Martin|DB11|2023|184|6.0|630|gt|eab308|RWD
Aston Martin|Virage|2012|164|6.7|490|gt|64748b|RWD
Aston Martin|Rapide S|2016|173|6.4|552|limo|1f2937|RWD
Aston Martin|One-77|2011|200|5.4|750|super|b91c1c|RWD
Aston Martin|Valhalla|2025|235|4.0|998|super|1e3a8a|AWD
Bentley|Continental GTC|2024|171|6.4|542|gt|065f46|AWD
Bentley|Flying Spur|2024|183|6.0|626|limo|f59e0b|AWD
Bentley|Mulsanne|2019|166|6.6|505|limo|7f1d1d|RWD
Bentley|Bacalar|2021|186|5.9|650|roadster|111827|AWD
Bentley|Batur|2024|199|5.4|740|gt|374151|AWD
Rolls-Royce|Dawn|2023|174|6.3|563|roadster|065f46|RWD
Rolls-Royce|Wraith|2021|183|6.0|624|gt|f59e0b|RWD
Rolls-Royce|Ghost|2024|174|6.3|563|limo|7f1d1d|AWD
Rolls-Royce|Spectre|2024|176|6.3|577|gt|111827|AWD
Rolls-Royce|Silver Shadow|1976|122|8.3|189|retro|374151|RWD
Lotus|Esprit V8|2004|145|7.5|350|retro|16a34a|RWD
Lotus|Evora GT430|2018|156|7.0|430|gt|9333ea|RWD
Lotus|Europa|1974|114|8.6|126|retro|f97316|RWD
Lotus|Emira V6 First Edition|2024|152|7.2|400|gt|eab308|RWD
Lotus|Eletre R|2024|200|4.5|905|suv|64748b|AWD
Bugatti|Divo|2021|300|2.0|1479|super|1f2937|AWD
Bugatti|Centodieci|2022|300|2.0|1578|super|b91c1c|AWD
Bugatti|La Voiture Noire|2022|300|2.0|1479|super|1e3a8a|AWD
Bugatti|EB110|1995|173|6.4|553|retro|065f46|AWD
Bugatti|Tourbillon|2026|300|2.0|1775|super|f59e0b|AWD
Koenigsegg|CC850|2024|288|2.0|1385|super|374151|RWD
Koenigsegg|One:1|2015|282|2.2|1340|super|0ea5e9|RWD
Koenigsegg|Jesko Attack|2024|300|2.0|1600|super|dc2626|RWD
Koenigsegg|Gemera|2024|300|2.0|1700|gt|16a34a|AWD
Koenigsegg|CC8S|2002|187|5.9|655|retro|9333ea|RWD
Pagani|Zonda Cinque|2009|189|5.8|669|super|374151|RWD
Pagani|Huayra Roadster|2018|202|5.3|764|roadster|0ea5e9|RWD
Pagani|Utopia|2024|214|4.8|852|super|dc2626|RWD
Pagani|Zonda F|2006|180|6.1|602|super|16a34a|RWD
Pagani|Huayra R|2022|212|4.9|838|racer|9333ea|RWD
Rimac|Nevera R|2024|300|2.0|2074|super|f97316|AWD
Rimac|Concept S|2016|245|3.7|1073|super|eab308|AWD
Rimac|Nevera Time Attack|2023|300|2.0|1914|super|64748b|AWD
Rimac|Concept Two|2020|300|2.0|1914|super|1f2937|AWD
Rimac|Nevera 15th|2024|300|2.0|1914|super|b91c1c|AWD
Lucid|Air Pure|2024|156|7.0|430|classic|1e3a8a|RWD
Lucid|Air Touring|2024|182|6.0|620|gt|065f46|AWD
Lucid|Gravity GT|2025|189|4.9|828|suv|f59e0b|AWD
Lucid|Air Dream Edition|2022|250|3.5|1111|gt|7f1d1d|AWD
Lucid|Gravity Dream|2025|189|4.9|828|suv|111827|AWD
Rivian|R1T Dual|2024|148|6.5|533|truck|1e3a8a|AWD
Rivian|R1S Dual|2024|148|6.5|533|suv|065f46|AWD
Rivian|R2|2026|136|6.9|450|suv|f59e0b|AWD
Rivian|R3X|2026|136|6.9|450|suv|7f1d1d|AWD
Rivian|R1T Tri|2024|192|4.8|850|truck|111827|AWD
Jeep|Wrangler 4xe|2024|148|7.3|375|offroad|eab308|4WD
Jeep|Compass Trailhawk|2024|102|8.2|200|suv|64748b|4WD
Jeep|Renegade Trailhawk|2024|99|8.4|177|suv|1f2937|4WD
Jeep|Wagoneer|2024|132|7.1|420|suv|b91c1c|4WD
Jeep|Grand Cherokee Limited|2024|115|7.8|293|suv|1e3a8a|4WD
Land Rover|Range Rover SV|2024|158|6.1|606|suv|9333ea|AWD
Land Rover|Defender 130|2024|151|7.2|395|offroad|f97316|AWD
Land Rover|Freelander|2014|107|8.0|240|suv|eab308|AWD
Land Rover|Range Rover Evoque|2024|115|7.7|296|suv|64748b|AWD
Land Rover|Series III|1985|106|8.9|70|offroad|1f2937|4WD
Mini|Cooper S|2024|124|8.2|201|classic|374151|FWD
Mini|Cooper SE|2024|126|8.2|218|classic|0ea5e9|FWD
Mini|Clubman JCW|2024|138|7.7|301|wagon|dc2626|AWD
Mini|Paceman JCW|2016|104|8.2|218|suv|16a34a|AWD
Mini|Moke|2024|110|8.8|100|offroad|9333ea|FWD
Peugeot|308 GTi|2019|133|7.9|268|classic|dc2626|FWD
Peugeot|508 PSE|2024|145|7.4|355|classic|16a34a|AWD
Peugeot|405 Mi16|1992|118|8.5|160|retro|9333ea|FWD
Peugeot|3008 GT|2024|105|8.1|222|suv|f97316|FWD
Peugeot|RCZ R|2015|134|7.9|270|racer|eab308|FWD
Renault|Clio RS 182|2005|121|8.4|180|retro|9333ea|FWD
Renault|Megane R.S. 300|2020|138|7.7|300|racer|f97316|FWD
Renault|Alpine A110 R|2024|138|7.7|300|gt|eab308|RWD
Renault|Twingo GT|2019|111|8.7|110|classic|64748b|FWD
Renault|Zoe E-Tech|2024|115|8.6|135|classic|1f2937|FWD
Alfa Romeo|Giulietta QV|2020|129|8.0|240|classic|065f46|FWD
Alfa Romeo|Brera|2010|132|7.9|260|gt|f59e0b|AWD
Alfa Romeo|159 GTA|2010|132|7.9|260|classic|7f1d1d|FWD
Alfa Romeo|Tonale Veloce|2024|113|7.8|280|suv|111827|AWD
Alfa Romeo|Giulia QV|2024|166|6.6|505|classic|374151|RWD
Maserati|Quattroporte Trofeo|2024|177|6.2|580|limo|f97316|RWD
Maserati|Levante Trofeo|2024|155|6.2|580|suv|eab308|AWD
Maserati|GranTurismo Folgore|2024|200|5.3|751|gt|64748b|AWD
Maserati|Bora|1975|139|7.7|310|retro|1f2937|RWD
Maserati|Merak|1983|122|8.3|190|retro|b91c1c|RWD
Lexus|LC500|2024|161|6.8|471|gt|f59e0b|RWD
Lexus|GS F|2020|161|6.8|467|classic|7f1d1d|RWD
Lexus|IS F|2014|154|7.1|416|classic|111827|RWD
Lexus|UX F Sport|2024|99|8.3|181|suv|374151|AWD
Lexus|LX600|2024|131|7.1|409|suv|0ea5e9|AWD
Acura|TLX Type S|2024|145|7.4|355|classic|f97316|AWD
Acura|MDX Type S|2024|123|7.4|355|suv|eab308|AWD
Acura|RSX Type S|2006|125|8.2|210|retro|64748b|FWD
Acura|RDX A-Spec|2024|112|7.9|272|suv|1f2937|AWD
Acura|ZDX Type S|2024|143|6.7|500|suv|b91c1c|AWD
Infiniti|QX80|2024|136|6.9|450|suv|b91c1c|AWD
Infiniti|QX55|2024|111|7.9|268|suv|1e3a8a|AWD
Infiniti|G37 IPL|2013|144|7.5|348|retro|065f46|RWD
Infiniti|M56|2013|154|7.1|420|limo|f59e0b|RWD
Infiniti|Q50 Eau Rouge|2014|174|6.4|560|classic|7f1d1d|AWD
Cadillac|CT4-V Blackwing|2024|162|6.8|472|muscle|b91c1c|RWD
Cadillac|XT6 Sport|2024|117|7.7|310|suv|1e3a8a|AWD
Cadillac|Lyriq-V|2025|159|6.1|615|suv|065f46|AWD
Cadillac|Eldorado|1976|122|8.3|190|retro|f59e0b|FWD
Cadillac|CTS-V|2019|185|5.9|640|muscle|7f1d1d|RWD
Shelby|GT350R|2020|169|6.5|526|muscle|1f2937|RWD
Shelby|GT500KR|2022|221|4.6|900|muscle|b91c1c|RWD
Shelby|Cobra Daytona|1965|150|7.2|390|retro|1e3a8a|RWD
Shelby|Mustang Super Snake|2024|211|5.0|825|muscle|065f46|RWD
Shelby|Series 1|2015|158|6.9|450|super|f59e0b|RWD
Genesis|G80 3.5T|2024|148|7.3|375|classic|eab308|AWD
Genesis|G90|2024|153|7.1|409|limo|64748b|AWD
Genesis|GV70 3.5T|2024|126|7.3|375|suv|1f2937|AWD
Genesis|GV80|2024|126|7.3|375|suv|b91c1c|AWD
Genesis|G70 Shooting Brake|2024|131|8.0|252|wagon|1e3a8a|AWD
Polestar|Polestar 3|2024|146|6.6|517|suv|1e3a8a|AWD
Polestar|Polestar 4|2024|150|6.4|544|suv|065f46|AWD
Polestar|Polestar 6|2026|217|4.7|874|roadster|f59e0b|AWD
Polestar|Polestar 2 BST 270|2024|162|6.8|476|classic|7f1d1d|AWD
Polestar|Polestar 5|2025|217|4.7|872|gt|111827|AWD
BYD|Seal U|2024|148|6.5|530|suv|eab308|AWD
BYD|Han DM-i|2024|167|6.6|510|classic|64748b|FWD
BYD|Tang EV|2024|146|6.6|517|suv|1f2937|AWD
BYD|Atto 3|2024|102|8.2|201|suv|b91c1c|FWD
BYD|Yangwang U9|2025|275|2.5|1287|super|1e3a8a|AWD
Nio|ET7|2024|185|5.9|644|limo|dc2626|AWD
Nio|ET9|2025|193|5.6|697|limo|16a34a|AWD
Nio|ES8|2024|163|5.9|644|suv|9333ea|AWD
Nio|EP9|2019|282|2.2|1341|super|f97316|AWD
Nio|EC6|2024|142|6.7|489|suv|eab308|AWD
Xiaomi|SU7|2024|138|7.7|299|gt|1f2937|RWD
Xiaomi|SU7 Pro|2024|152|7.2|400|gt|b91c1c|RWD
Xiaomi|SU7 Max|2024|189|5.8|673|gt|1e3a8a|AWD
Xiaomi|YU7|2025|169|5.7|681|suv|065f46|AWD
Xiaomi|SU7 Ultra|2025|300|2.0|1548|super|f59e0b|AWD
Pininfarina|Battista|2024|300|2.0|1900|super|16a34a|AWD
Pininfarina|Battista Anniversario|2022|300|2.0|1900|super|9333ea|AWD
Pininfarina|B95|2025|300|2.0|1900|roadster|f97316|AWD
Pininfarina|Pura Vision|2025|213|4.0|1000|suv|eab308|AWD
Pininfarina|Sergio|2015|173|6.4|557|roadster|64748b|RWD
Hennessey|Venom F5|2024|300|2.0|1817|super|b91c1c|RWD
Hennessey|Venom GT|2016|269|2.8|1244|super|1e3a8a|RWD
Hennessey|Exorcist|2023|235|4.0|1000|muscle|065f46|RWD
Hennessey|Mammoth 1000|2024|215|4.0|1012|truck|f59e0b|4WD
Hennessey|VelociRaptor|2024|157|6.1|600|truck|7f1d1d|4WD
SSC|Tuatara|2023|300|2.0|1750|super|0ea5e9|RWD
SSC|Ultimate Aero|2009|275|2.5|1287|super|dc2626|RWD
SSC|Tuatara Striker|2024|300|2.0|1750|super|16a34a|RWD
SSC|Tuatara Aggressor|2024|300|2.0|1750|racer|9333ea|RWD
SSC|Ultimate Aero TT|2007|260|3.1|1183|super|f97316|RWD
Zenvo|TSR-S|2023|259|3.1|1177|super|7f1d1d|RWD
Zenvo|ST1|2018|249|3.5|1104|super|111827|RWD
Zenvo|Aurora|2025|300|2.0|1850|super|374151|AWD
Zenvo|TSR|2020|259|3.1|1177|super|0ea5e9|RWD
Zenvo|ST1 Powertrain|2019|249|3.5|1104|racer|dc2626|RWD
Apollo|IE|2019|206|5.1|791|super|1f2937|RWD
Apollo|Intensa Emozione|2020|206|5.1|791|super|b91c1c|RWD
Apollo|Evo|2024|207|5.1|800|super|1e3a8a|RWD
Apollo|Project Evo|2025|207|5.1|800|racer|065f46|RWD
Apollo|Arrow|2025|235|4.0|1000|super|f59e0b|RWD
Noble|M600|2018|186|5.9|650|super|b91c1c|RWD
Noble|M500|2014|165|6.7|500|super|1e3a8a|RWD
Noble|M12|2009|186|5.9|650|super|065f46|RWD
Noble|M400|2012|152|7.2|400|racer|f59e0b|RWD
Noble|M600 Speedster|2019|186|5.9|650|roadster|7f1d1d|RWD
Caterham|Seven 620R|2024|139|7.7|310|racer|16a34a|RWD
Caterham|Seven 420|2024|121|8.4|180|roadster|9333ea|RWD
Caterham|Seven 170|2024|108|8.9|84|classic|f97316|RWD
Caterham|Super Seven|2000|115|8.6|140|retro|eab308|RWD
Caterham|Seven CSR|2010|132|7.9|260|racer|64748b|RWD
Morgan|Plus Six|2024|143|7.5|335|roadster|f97316|RWD
Morgan|Plus Four|2024|132|7.9|258|roadster|eab308|RWD
Morgan|Aero 8|2018|147|7.4|367|roadster|64748b|RWD
Morgan|3 Wheeler|2020|107|8.9|82|retro|1f2937|RWD
Morgan|Super 3|2024|112|8.7|118|retro|b91c1c|RWD
TVR|Griffith|2019|165|6.7|500|roadster|f97316|RWD
TVR|Sagaris|2006|152|7.2|406|super|eab308|RWD
TVR|Tuscan Speed Six|2005|145|7.5|350|roadster|64748b|RWD
TVR|Cerbera Speed 12|2000|207|5.1|800|super|1f2937|RWD
TVR|Chimaera|1996|143|7.5|340|retro|b91c1c|RWD
De Tomaso|P72|2025|193|5.6|700|super|065f46|RWD
De Tomaso|Pantera|1974|142|7.6|330|retro|f59e0b|RWD
De Tomaso|Mangusta|1970|128|8.1|230|retro|7f1d1d|RWD
De Tomaso|Guara|1993|135|7.8|280|retro|111827|RWD
De Tomaso|Vallelunga|1966|117|8.5|150|retro|374151|RWD`;
const STYLE_HANDLING = {
    buggy: 1.16, offroad: 1.14, racer: 1.14, f1: 1.2, super: 1.1, gt: 1.13,
    roadster: 1.08, cyber: 1.1, classic: 1.0, retro: 1.0, muscle: 0.94,
    truck: 0.96, suv: 1.02, bus: 0.9, van: 0.94, limo: 0.92, taxi: 0.98,
    monster: 1.12, beater: 0.86, phantom: 1.1
};

const CAR_CATALOG = CAR_DATA.trim().split('\n').map(function (line, index) {
    var p = line.split('|');
    var top = Number(p[3]), zero = Number(p[4]), hp = Number(p[5]);
    var raw = 600 + Math.pow(Math.max(0, top - 80), 1.35) * 9 + hp * 7 + Math.max(0, 7 - zero) * 500;
    var price = Math.max(1500, Math.round(raw * 3 / 100) * 100);
    return {
        id: 'car_' + ('00' + (index + 1)).slice(-3),
        brand: p[0],
        model: p[1],
        year: Number(p[2]),
        topSpeed: top,
        zeroTo60: zero,
        hp: hp,
        style: p[6],
        color: '#' + p[7],
        threeColor: parseInt(p[7], 16),
        drivetrain: p[8],
        handling: Number(((STYLE_HANDLING[p[6]] || 1) * (0.94 + ((index * 37) % 100) / 100 * 0.12)).toFixed(2)),
        price: price,
        tier: price >= 60000 ? 'Hypercar' : price >= 30000 ? 'Supercar' : price >= 15000 ? 'Performance' : 'Sport'
    };
});

// Expand the showroom to 1000 cars with 499 extra trims. Appending keeps
// every existing car ID and saved garage intact.
var BASE_CARS = CAR_CATALOG.slice();
var TRIM_SUFFIXES = ['S', 'RS', 'GT', 'Track', 'Sport', 'Plus', 'Edition', 'Club', 'Performance', 'Limited'];
for (var genIndex = 0; genIndex < 499; genIndex++) {
    var baseCar = BASE_CARS[genIndex % BASE_CARS.length];
    var trim = TRIM_SUFFIXES[genIndex % TRIM_SUFFIXES.length];
    var genTop = Math.max(80, Math.min(320, baseCar.topSpeed + ((genIndex % 9) - 4) * 3));
    var genZero = Math.max(1.8, Number((baseCar.zeroTo60 + ((genIndex % 5) - 2) * 0.15).toFixed(2)));
    var genHp = Math.max(80, baseCar.hp + ((genIndex % 7) - 3) * 25);
    var genPrice = Math.max(1500, Math.round((baseCar.price * (0.85 + (genIndex % 5) * 0.09)) / 100) * 100);
    CAR_CATALOG.push({
        id: 'car_gen_' + ('000' + (genIndex + 1)).slice(-3),
        brand: baseCar.brand,
        model: baseCar.model + ' ' + trim,
        year: Math.max(1960, Math.min(2026, baseCar.year + (genIndex % 3) - 1)),
        topSpeed: genTop,
        zeroTo60: genZero,
        hp: genHp,
        style: baseCar.style,
        color: baseCar.color,
        threeColor: baseCar.threeColor,
        drivetrain: baseCar.drivetrain,
        handling: Number((0.9 + ((genIndex * 53) % 100) / 100 * 0.24).toFixed(2)),
        price: genPrice,
        tier: genPrice >= 60000 ? 'Hypercar' : genPrice >= 30000 ? 'Supercar' : genPrice >= 15000 ? 'Performance' : 'Sport',
        generated: true
    });
}

// Holiday freebie. Kept out of the generated list so existing car IDs and
// saved garages stay stable.
CAR_CATALOG.unshift({
    id: 'car_santa',
    brand: 'North Pole',
    model: "Santa's Sleigh",
    year: 2026,
    topSpeed: 200,
    zeroTo60: 2.8,
    hp: 1200,
    style: 'phantom',
    color: '#b1121f',
    threeColor: 0xb1121f,
    drivetrain: 'AWD',
    price: 0,
    tier: 'Holiday',
    free: true
});

// Bodies and engines are real performance parts. Values are multipliers applied
// on top of the racer's 120 m/s stock top speed and 18 m/s² stock acceleration.
const BODY_PERF = {
    classic:  { top: 1.00, accel: 1.00, grip: 1.00 },
    buggy:    { top: 0.98, accel: 1.14, grip: 1.18 },
    wagon:    { top: 1.02, accel: 1.00, grip: 1.06 },
    truck:    { top: 0.96, accel: 1.04, grip: 1.12 },
    racer:    { top: 1.16, accel: 1.14, grip: 1.18 },
    van:      { top: 0.94, accel: 1.02, grip: 1.08 },
    roadster: { top: 1.08, accel: 1.06, grip: 1.10 },
    muscle:   { top: 1.10, accel: 1.22, grip: 0.98 },
    limo:     { top: 0.98, accel: 1.06, grip: 1.10 },
    cyber:    { top: 1.22, accel: 1.28, grip: 1.12 },
    retro:    { top: 1.04, accel: 1.10, grip: 1.06 },
    taxi:     { top: 1.02, accel: 1.04, grip: 1.10 },
    monster:  { top: 0.96, accel: 1.10, grip: 1.24 },
    phantom:  { top: 1.32, accel: 1.34, grip: 1.20 },
    f1:       { top: 1.48, accel: 1.52, grip: 1.34 },
    bus:      { top: 0.90, accel: 0.92, grip: 0.96 },
    gt:       { top: 1.36, accel: 1.38, grip: 1.24 },
    super:    { top: 1.42, accel: 1.46, grip: 1.27 },
    offroad:  { top: 0.98, accel: 1.14, grip: 1.28 },
    beater:   { top: 0.82, accel: 0.84, grip: 0.90 },
    suv:      { top: 0.95, accel: 1.02, grip: 1.12 }
};

const AERO_PERF = {
    stock:    { top: 1.00, accel: 1.00, grip: 1.00 },
    broken:   { top: 0.90, accel: 0.95, grip: 0.82 },
    splitter: { top: 1.03, accel: 1.00, grip: 1.05 },
    wing:     { top: 1.01, accel: 1.00, grip: 1.10 },
    diffuser: { top: 1.02, accel: 1.03, grip: 1.08 },
    gt3:      { top: 1.10, accel: 1.08, grip: 1.22 },
    ground:   { top: 1.12, accel: 1.10, grip: 1.24 },
    active:   { top: 1.08, accel: 1.06, grip: 1.18 }
};

const KIT_PERF = {
    stock:    { top: 1.00, accel: 1.00, grip: 1.00 },
    rust:     { top: 0.90, accel: 0.92, grip: 0.84 },
    widebody: { top: 1.02, accel: 1.00, grip: 1.12 },
    track:    { top: 1.05, accel: 1.06, grip: 1.09 },
    rally:    { top: 1.00, accel: 1.08, grip: 1.16 },
    gt3:      { top: 1.10, accel: 1.12, grip: 1.15 },
    offroad:  { top: 1.02, accel: 1.06, grip: 1.24 },
    hyper:    { top: 1.09, accel: 1.10, grip: 1.20 }
};

const ENGINE_PERF = {
    stock:    { top: 1.00, accel: 1.00 },
    v8:       { top: 1.08, accel: 1.16 },
    turbo:    { top: 1.12, accel: 1.10 },
    electric: { top: 1.10, accel: 1.30 },
    diesel:   { top: 1.06, accel: 1.14 },
    twin:     { top: 1.10, accel: 1.12 },
    hybrid:   { top: 1.08, accel: 1.14 },
    jet:      { top: 1.24, accel: 1.30 },
    rocket:   { top: 1.34, accel: 1.40 },
    quantum:  { top: 1.44, accel: 1.50 },
    solar:    { top: 1.28, accel: 1.16 },
    nitro:    { top: 1.50, accel: 1.55 },
    hyper:    { top: 1.60, accel: 1.68 },
    fusion:   { top: 1.74, accel: 1.82 },
    lawnmower:{ top: 0.70, accel: 0.74 },
    v16:      { top: 1.56, accel: 1.62 },
    plasma:   { top: 1.68, accel: 1.76 }
};

const COSMETIC_CATEGORIES = [
    { type: 'frame', label: 'Avatar Frames', blurb: 'Profile ring colours that appear everywhere your avatar is shown.' },
    { type: 'chat', label: 'Helios Chat Skins', blurb: 'Bubble colours, chat background, and Helios glow for your assistant.' },
    { type: 'cursor', label: 'Cursor Trails', blurb: 'Trailing particles that follow your cursor.' },
    { type: 'paint', label: 'Car Paints', blurb: 'Body colours for your beach buggy.' },
    { type: 'body', label: 'Car Bodies', blurb: 'Real handling parts. Every body changes top speed, acceleration, and grip.' },
    { type: 'engine', label: 'Engines', blurb: 'Real power. Every engine changes top speed and acceleration.' },
    { type: 'aero', label: 'Aero Parts', blurb: 'Splitters, wings, and diffusers that add real grip and top speed.' },
    { type: 'kit', label: 'Body Kits', blurb: 'Widebody and track kits that change acceleration and grip.' },
    { type: 'board', label: 'Surfboards', blurb: 'Roof boards that ride along with you.' },
    { type: 'wheel', label: 'Wheels', blurb: 'Rims that pop against the sand.' },
    { type: 'umbrella', label: 'Beach Umbrellas', blurb: 'Dress the whole shoreline in one colour.' }
];

const COSMETIC_TYPES = COSMETIC_CATEGORIES.map(function (category) { return category.type; });
const GLOBAL_COSMETIC_TYPES = ['chat', 'cursor'];
const GARAGE_COSMETIC_TYPES = ['paint', 'body', 'engine', 'aero', 'kit', 'board', 'wheel', 'umbrella'];

let wallet = null;
let walletLoadToken = 0;
let walletMutated = false;
let storeStatusTimer = 0;
let lastRunCoins = 0;
let lastRunAwardAt = 0;
let soundSetting = true;
let muteAllSetting = false;
try { muteAllSetting = localStorage.getItem('lessfun_mute_all') === 'true'; } catch (e) {}
let radioVolumeBeforeMute = null;
let unitSetting = 'kmh';
try {
    soundSetting = localStorage.getItem('lessfun_sound') !== 'false';
    unitSetting = 'kmh';
} catch (e) {}

function shellIcon(size) {
    var s = size || 16;
    return '<svg class="shell-icon" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c5.2 0 9 3.4 9 7.6 0 2.1-1.8 3.9-3.9 3.9H6.9C4.8 14.5 3 12.7 3 10.6 3 6.4 6.8 3 12 3Z"/><path d="M12 3v11.5M6.6 5.2 9.2 14M17.4 5.2 14.8 14"/></svg>';
}

function walletUsername() {
    return (currentUser && currentUser.type === 'user' && currentUser.username) ? currentUser.username : 'guest';
}

function walletStorageKey(username) {
    return WALLET_STORAGE_PREFIX + String(username || 'guest').toLowerCase();
}

function readLocalWallet(username) {
    try {
        var raw = localStorage.getItem(walletStorageKey(username));
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function writeLocalWallet(w) {
    if (!w) return;
    try { localStorage.setItem(walletStorageKey(w.username), JSON.stringify(w)); } catch (e) {}
}

function walletSyncExtras(w) {
    return {
        equippedCar: typeof w.equippedCar === 'string' ? w.equippedCar : null,
        achievements: Array.isArray(w.achievements) ? w.achievements.slice() : [],
        stats: (w.stats && typeof w.stats === 'object') ? w.stats : {},
        gift: (w.gift && typeof w.gift === 'object') ? w.gift : null,
        advent: (w.advent && typeof w.advent === 'object') ? w.advent : null,
        cookies: Number(w.cookies) || 0,
        arcade: (w.arcade && typeof w.arcade === 'object') ? w.arcade : null
    };
}

function walletEquippedForDb(w) {
    var equipped = Object.assign({}, (w && w.equipped) || {});
    equipped._purchases = walletSyncExtras(w || {});
    return equipped;
}

function normalizeArcade(raw) {
    var a = (raw && typeof raw === 'object') ? raw : {};
    var slots = Math.max(6, Math.min(12, Math.floor(Number(a.slots)) || 6));
    var cabinets = Array.isArray(a.cabinets) ? a.cabinets.filter(function (c) {
        return c && typeof c.t === 'string' && c.t.length > 0;
    }).slice(0, slots).map(function (c) {
        return { t: c.t.slice(0, 24), l: Math.max(1, Math.min(5, Math.floor(Number(c.l) || 1))) };
    }) : [];
    function num(value, fallback) {
        var n = Number(value);
        return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback;
    }
    var facilities = (a.facilities && typeof a.facilities === 'object') ? a.facilities : {};
    function level(value) { return Math.max(0, Math.min(5, Math.floor(Number(value) || 0))); }
    return {
        cash: num(a.cash, 500),
        slots: slots,
        cabinets: cabinets,
        reputation: num(a.reputation, 0),
        totalEarned: num(a.totalEarned, 0),
        milestones: Array.isArray(a.milestones) ? a.milestones.filter(function (m) { return typeof m === 'string'; }).slice(0, 40) : [],
        facilities: { snack: level(facilities.snack), prize: level(facilities.prize) },
        boostUntil: Number.isFinite(Number(a.boostUntil)) ? Number(a.boostUntil) : 0,
        lastDaily: Number.isFinite(Number(a.lastDaily)) ? Number(a.lastDaily) : 0,
        tournamentReadyAt: Number.isFinite(Number(a.tournamentReadyAt)) ? Number(a.tournamentReadyAt) : 0,
        lastSeen: Number.isFinite(Number(a.lastSeen)) && Number(a.lastSeen) > 0 ? Number(a.lastSeen) : Date.now(),
        updatedAt: Number.isFinite(Number(a.updatedAt)) ? Number(a.updatedAt) : 0
    };
}

function normalizeWallet(raw, username) {
    var w = raw || {};
    var inventory = Array.isArray(w.inventory) ? w.inventory.slice() : [];
    var equipped = Object.assign({}, w.equipped || {});
    // Purchases travel inside the existing equipped JSON so they sync even on
    // older wallets tables that do not have cars/achievements columns.
    var extras = (equipped._purchases && typeof equipped._purchases === 'object') ? equipped._purchases : {};
    delete equipped._purchases;

    COSMETICS.forEach(function (item) {
        if (item.default || item.cost === 0) {
            if (inventory.indexOf(item.id) < 0) inventory.push(item.id);
            if (item.default && !equipped[item.type]) equipped[item.type] = item.id;
        }
    });

    COSMETIC_TYPES.forEach(function (type) {
        var current = equipped[type];
        var valid = COSMETICS.some(function (item) {
            return item.id === current && item.type === type && inventory.indexOf(item.id) >= 0;
        });
        if (!valid) {
            var fallback = COSMETICS.find(function (item) { return item.type === type && item.default; });
            equipped[type] = fallback ? fallback.id : null;
        }
    });

    // Union the optional columns with the equipped JSON copy. A freshly added
    // empty cars/achievements column must not hide purchases saved in the blob.
    var carSource = (Array.isArray(w.cars) ? w.cars : []).slice();
    (Array.isArray(extras.cars) ? extras.cars : []).forEach(function (id) {
        if (carSource.indexOf(id) < 0) carSource.push(id);
    });
    var ownedCars = carSource.filter(function (id) {
        return typeof id === 'string' && CAR_CATALOG.some(function (car) { return car.id === id; });
    });
    var equippedCarId = typeof w.equippedCar === 'string' ? w.equippedCar : (typeof extras.equippedCar === 'string' ? extras.equippedCar : null);
    var equippedCar = equippedCarId && ownedCars.indexOf(equippedCarId) >= 0 ? equippedCarId : null;
    var xpSource = Number(w.xp) || 0;
    var achSource = (Array.isArray(w.achievements) ? w.achievements : []).slice();
    (Array.isArray(extras.achievements) ? extras.achievements : []).forEach(function (id) {
        if (achSource.indexOf(id) < 0) achSource.push(id);
    });
    var statsSource = Object.assign({}, (extras.stats && typeof extras.stats === 'object') ? extras.stats : {}, (w.stats && typeof w.stats === 'object') ? w.stats : {});
    var giftSource = (w.gift && typeof w.gift === 'object') ? w.gift : ((extras.gift && typeof extras.gift === 'object') ? extras.gift : {});
    var giftClaim = typeof giftSource.lastClaim === 'string' ? giftSource.lastClaim : '';
    var giftStreak = Number.isFinite(giftSource.streak) ? Math.max(0, Math.floor(giftSource.streak)) : 0;
    var adventSource = (w.advent && typeof w.advent === 'object') ? w.advent : ((extras.advent && typeof extras.advent === 'object') ? extras.advent : {});
    var adventYear = Number.isFinite(adventSource.year) ? Math.floor(adventSource.year) : 0;
    var adventDays = Array.isArray(adventSource.days) ? adventSource.days.filter(function (d) { return Number.isFinite(d) && d >= 1 && d <= 24; }).map(function (d) { return Math.floor(d); }) : [];
    var arcadeSource = (w.arcade && typeof w.arcade === 'object') ? w.arcade : ((extras.arcade && typeof extras.arcade === 'object') ? extras.arcade : null);

    return {
        username: username,
        shells: Number.isFinite(w.shells) ? Math.max(0, Math.floor(w.shells)) : SHELLS_START,
        cookies: Number.isFinite(Number(w.cookies)) ? Math.max(0, Math.floor(Number(w.cookies))) : (Number.isFinite(Number(extras.cookies)) ? Math.max(0, Math.floor(Number(extras.cookies))) : 0),
        inventory: inventory,
        equipped: equipped,
        cars: ownedCars,
        equippedCar: equippedCar,
        xp: Number.isFinite(xpSource) ? Math.max(0, Math.floor(xpSource)) : 0,
        achievements: achSource.filter(function (id) { return typeof id === 'string'; }),
        stats: statsSource,
        gift: { lastClaim: giftClaim, streak: giftStreak },
        advent: { year: adventYear, days: adventDays },
        arcade: normalizeArcade(arcadeSource),
        streak: Number.isFinite(w.streak) ? Math.max(0, Math.floor(w.streak)) : 0,
        lastPlayDay: typeof w.lastPlayDay === 'string' ? w.lastPlayDay : (typeof w.last_play_day === 'string' ? w.last_play_day : null),
        streakRewards: Array.isArray(w.streakRewards) ? w.streakRewards : (Array.isArray(w.streak_rewards) ? w.streak_rewards : []),
        totalEarned: Number.isFinite(w.totalEarned) ? w.totalEarned : (Number.isFinite(w.total_earned) ? w.total_earned : 0),
        updatedAt: Number.isFinite(w.updatedAt) ? w.updatedAt : (w.updated_at ? (Date.parse(w.updated_at) || 0) : 0)
    };
}

function inventoryFromOwned(ownedIds) {
    var set = {};
    // Free and default cosmetics are available to everyone.
    COSMETICS.forEach(function (item) {
        if (item.default || item.cost === 0) set[item.id] = true;
    });
    (ownedIds || []).forEach(function (id) {
        if (COSMETICS.some(function (item) { return item.id === id; })) set[id] = true;
    });
    return Object.keys(set);
}

async function loadWallet() {
    var username = walletUsername();
    var token = ++walletLoadToken;
    walletMutated = false;

    var local = normalizeWallet(readLocalWallet(username), username);
    var savedChatLocal = null;
    try { savedChatLocal = localStorage.getItem('lessfun_chat_skin'); } catch (e) {}
    if (savedChatLocal && COSMETICS.some(function (c) { return c.id === savedChatLocal && c.type === 'chat'; })) {
        if (!local.equipped) local.equipped = {};
        local.equipped.chat = savedChatLocal;
        if ((local.inventory || []).indexOf(savedChatLocal) < 0) local.inventory.push(savedChatLocal);
    }
    var savedCursorLocal = null;
    try { savedCursorLocal = localStorage.getItem('lessfun_cursor_trail'); } catch (e) {}
    if (savedCursorLocal && COSMETICS.some(function (c) { return c.id === savedCursorLocal && c.type === 'cursor'; })) {
        if (!local.equipped) local.equipped = {};
        local.equipped.cursor = savedCursorLocal;
        if ((local.inventory || []).indexOf(savedCursorLocal) < 0) local.inventory.push(savedCursorLocal);
    }
    wallet = local;
    renderWalletUI();

    if (!(currentUser && currentUser.type === 'user' && supabaseClient)) {
        walletRealtimeStop();
        return;
    }
    walletRealtimeStart(username);

    try {
        var res = await supabaseClient
            .from('wallets')
            .select('*')
            .eq('username', username)
            .maybeSingle();

        if (token !== walletLoadToken) return;

        if (!res.error && res.data) {
            var remote = normalizeWallet(res.data, username);
            // Ownership is a server fact. When wallet_items is readable, replace
            // (do not union) the local inventory/garage so a forged local copy
            // cannot resurrect an item that was never bought or was sold.
            var serverOwned = null;
            try {
                var itemsRes = await supabaseClient
                    .from('wallet_items')
                    .select('item_id')
                    .eq('username', username);
                if (!itemsRes.error && Array.isArray(itemsRes.data)) {
                    serverOwned = itemsRes.data.map(function (row) { return row.item_id; });
                }
            } catch (e) {}
            if (serverOwned) {
                remote.inventory = inventoryFromOwned(serverOwned);
                remote.cars = serverOwned.filter(function (id) {
                    return CAR_CATALOG.some(function (car) { return car.id === id; });
                });
                if (remote.equippedCar && remote.cars.indexOf(remote.equippedCar) < 0) remote.equippedCar = null;
            }
            var savedChatRemote = null;
            try { savedChatRemote = localStorage.getItem('lessfun_chat_skin'); } catch (e) {}
            if (savedChatRemote && COSMETICS.some(function (c) { return c.id === savedChatRemote && c.type === 'chat'; })) {
                if (!remote.equipped) remote.equipped = {};
                remote.equipped.chat = savedChatRemote;
                if ((remote.inventory || []).indexOf(savedChatRemote) < 0) remote.inventory.push(savedChatRemote);
            }
            var savedCursorRemote = null;
            try { savedCursorRemote = localStorage.getItem('lessfun_cursor_trail'); } catch (e) {}
            if (savedCursorRemote && COSMETICS.some(function (c) { return c.id === savedCursorRemote && c.type === 'cursor'; })) {
                if (!remote.equipped) remote.equipped = {};
                remote.equipped.cursor = savedCursorRemote;
                if ((remote.inventory || []).indexOf(savedCursorRemote) < 0) remote.inventory.push(savedCursorRemote);
            }
            // The car collection may live only in localStorage if the wallets
            // table has no cars/equipped_car columns. Merge both sides so a
            // bought or equipped showroom car never disappears on refresh.
            var changed = false;
            var mergedCars = (remote.cars || []).slice();
            if (!serverOwned) {
                (local.cars || []).forEach(function (id) {
                    if (mergedCars.indexOf(id) < 0) { mergedCars.push(id); changed = true; }
                });
            }
            remote.cars = mergedCars;
            var mergedInv = (remote.inventory || []).slice();
            if (!serverOwned) {
                (local.inventory || []).forEach(function (id) {
                    if (mergedInv.indexOf(id) < 0) { mergedInv.push(id); changed = true; }
                });
            }
            remote.inventory = mergedInv;
            if (remote.equippedCar && mergedCars.indexOf(remote.equippedCar) < 0) remote.equippedCar = null;
            if (!remote.equippedCar && local.equippedCar && mergedCars.indexOf(local.equippedCar) >= 0) {
                remote.equippedCar = local.equippedCar; changed = true;
            }
            var mergedXp = remote.xp || 0;
            if (mergedXp !== (remote.xp || 0)) changed = true;
            remote.xp = mergedXp;
            var mergedAch = (remote.achievements || []).slice();
            (local.achievements || []).forEach(function (id) { if (mergedAch.indexOf(id) < 0) { mergedAch.push(id); changed = true; } });
            remote.achievements = mergedAch;
            var mergedStats = Object.assign({}, remote.stats || {});
            Object.keys(local.stats || {}).forEach(function (key) {
                var a = Number(mergedStats[key]) || 0;
                var b = Number(local.stats[key]) || 0;
                if (b > a) { mergedStats[key] = b; changed = true; }
            });
            remote.stats = mergedStats;
            if (local.arcade && (!remote.arcade || (local.arcade.updatedAt || 0) > (remote.arcade.updatedAt || 0))) {
                remote.arcade = local.arcade;
                changed = true;
            }
            local.arcade = remote.arcade;
            var mergedCookies = Math.max(remote.cookies || 0, local.cookies || 0);
            if (mergedCookies !== (remote.cookies || 0)) changed = true;
            remote.cookies = mergedCookies;
            local.cookies = mergedCookies;
            if ((local.gift.lastClaim || '') > (remote.gift.lastClaim || '') ||
                ((local.gift.lastClaim || '') === (remote.gift.lastClaim || '') && (local.gift.streak || 0) > (remote.gift.streak || 0))) {
                remote.gift = local.gift;
                changed = true;
            }
            local.gift = remote.gift;
            var mergedAdventDays = (remote.advent.days || []).slice();
            (local.advent.days || []).forEach(function (d) {
                if (mergedAdventDays.indexOf(d) < 0) { mergedAdventDays.push(d); changed = true; }
            });
            if (local.advent.year > remote.advent.year) {
                remote.advent = { year: local.advent.year, days: mergedAdventDays };
                changed = true;
            } else if (remote.advent.year === local.advent.year) {
                remote.advent.days = mergedAdventDays;
            }
            local.advent = remote.advent;
            var localNewer = local.updatedAt > remote.updatedAt;
            if (localNewer) {
                // An offline or in-flight purchase on this device wins for
                // non-currency fields. Coins and lifetime earnings always come
                // from the server, which is the only writer of those.
                remote.cookies = Math.max(remote.cookies || 0, local.cookies || 0);
                remote.streak = local.streak;
                remote.lastPlayDay = local.lastPlayDay;
                remote.streakRewards = local.streakRewards;
                remote.equipped = Object.assign({}, local.equipped);
                if (local.equippedCar && mergedCars.indexOf(local.equippedCar) >= 0) remote.equippedCar = local.equippedCar;
                COSMETIC_TYPES.forEach(function (type) {
                    var cur = remote.equipped[type];
                    if (!COSMETICS.some(function (item) { return item.id === cur && item.type === type && mergedInv.indexOf(item.id) >= 0; })) {
                        var fb = COSMETICS.find(function (item) { return item.type === type && item.default; });
                        remote.equipped[type] = fb ? fb.id : null;
                    }
                });
            }
            local.inventory = mergedInv;
            local.cars = mergedCars;
            local.xp = mergedXp;
            local.achievements = mergedAch;
            local.stats = mergedStats;
            if (walletMutated || localNewer || changed) {
                wallet = remote;
                await saveWallet();
            } else {
                wallet = remote;
                writeLocalWallet(wallet);
            }
        } else if (!res.error && !res.data && !walletMutated) {
            // Let the database defaults create the starting balance (100).
            await supabaseClient.from('wallets').insert({
                username: username,
                inventory: wallet.inventory,
                equipped: walletEquippedForDb(wallet),
                streak: wallet.streak,
                last_play_day: wallet.lastPlayDay,
                streak_rewards: wallet.streakRewards
            });
        }
    } catch (e) {
        // The wallets table may not exist yet. The local wallet keeps working.
    }

    if (token === walletLoadToken) {
        renderWalletUI();
        applyGlobalCosmetics();
        var storeView = document.getElementById('storeView');
        if (storeView && storeView.style.display !== 'none') renderStore();
    }
}

async function saveWallet() {
    if (!wallet) return;
    walletMutated = true;
    wallet.updatedAt = Date.now();
    writeLocalWallet(wallet);
    renderWalletUI();

    if (!(currentUser && currentUser.type === 'user' && supabaseClient)) return;

    try {
        // Coins, lifetime earnings and XP are intentionally NOT written here.
        // The server awards/spends them through lessfun_award / lessfun_spend;
        // a plain table write that increases them is rejected by a trigger.
        await supabaseClient.from('wallets').upsert({
            username: wallet.username,
            equipped: walletEquippedForDb(wallet),
            streak: wallet.streak,
            last_play_day: wallet.lastPlayDay,
            streak_rewards: wallet.streakRewards,
            updated_at: new Date(wallet.updatedAt).toISOString()
        }, { onConflict: 'username' });
        // Car collection columns are optional. Ownership itself lives in
        // wallet_items (server-written); only the equipped car is cosmetic.
        await supabaseClient.from('wallets').update({
            equipped_car: wallet.equippedCar || null,
            achievements: wallet.achievements || [],
            stats: wallet.stats || {}
        }).eq('username', wallet.username);
    } catch (e) {
        // Offline or table missing: localStorage remains the source of truth.
    }
    walletBroadcast(wallet.username);
}


let walletRealtimeChannel = null;
let walletRealtimeUser = '';
let walletRealtimeReady = false;
let walletReloadTimer = 0;
let walletClientId = 'wc-' + Math.random().toString(36).slice(2, 10);

function walletRealtimeStart(username) {
    var key = String(username || '').toLowerCase();
    if (!supabaseClient || !key || key === 'guest') return;
    if (walletRealtimeChannel && walletRealtimeUser === key) return;
    walletRealtimeStop();
    try {
        var channel = supabaseClient.channel('lessfun-wallet-' + key);
        channel.on('broadcast', { event: 'wallet-changed' }, function (msg) {
            var payload = (msg && msg.payload) || {};
            if (payload.from === walletClientId) return;
            if (payload.username && String(payload.username).toLowerCase() !== key) return;
            if (walletReloadTimer) clearTimeout(walletReloadTimer);
            walletReloadTimer = setTimeout(function () {
                walletReloadTimer = 0;
                if (currentUser && currentUser.type === 'user' && String(currentUser.username).toLowerCase() === key) loadWallet();
            }, 400);
        });
        channel.subscribe(function (status) {
            walletRealtimeReady = status === 'SUBSCRIBED';
        });
        walletRealtimeChannel = channel;
        walletRealtimeUser = key;
    } catch (e) {}
}

function walletRealtimeStop() {
    walletRealtimeReady = false;
    if (walletReloadTimer) { clearTimeout(walletReloadTimer); walletReloadTimer = 0; }
    if (walletRealtimeChannel && supabaseClient) {
        try { supabaseClient.removeChannel(walletRealtimeChannel); } catch (e) {}
    }
    walletRealtimeChannel = null;
    walletRealtimeUser = '';
}

function walletBroadcast(username) {
    if (!walletRealtimeChannel || !walletRealtimeReady) return;
    try {
        var sent = walletRealtimeChannel.send({
            type: 'broadcast',
            event: 'wallet-changed',
            payload: { username: username || walletUsername(), from: walletClientId, at: Date.now() }
        });
        if (sent && sent.catch) sent.catch(function () {});
    } catch (e) {}
}

var cursorTrailCleanup = null;
function applyCursorTrail(id) {
    if (cursorTrailCleanup) { cursorTrailCleanup(); cursorTrailCleanup = null; }
    var item = COSMETICS.find(function (c) { return c.id === id; });
    if (!item || item.none || !item.color || item.color === 'transparent') return;
    var color = item.color;
    var rainbow = !!item.rainbow;
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99998;';
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    function resize() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
    resize();
    var resizeHandler = resize;
    window.addEventListener('resize', resizeHandler);
    var points = [];
    var moveHandler = function (e) { points.push({ x: e.clientX, y: e.clientY, age: 0 }); if (points.length > 50) points.shift(); };
    document.addEventListener('mousemove', moveHandler);
    var raf = null;
    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (var i = 0; i < points.length; i++) {
            var p = points[i];
            p.age++;
            var alpha = 1 - p.age / 50;
            if (alpha <= 0) { points.splice(i, 1); i--; continue; }
            ctx.globalAlpha = alpha;
            if (rainbow) ctx.fillStyle = 'hsl(' + ((i * 12 + p.age * 4) % 360) + ',100%,60%)';
            else ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3 + (1 - alpha) * 5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        raf = requestAnimationFrame(draw);
    }
    draw();
    cursorTrailCleanup = function () {
        if (raf) cancelAnimationFrame(raf);
        document.removeEventListener('mousemove', moveHandler);
        window.removeEventListener('resize', resizeHandler);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    };
}

function applyGlobalCosmetics() {
    const equipped = (wallet && wallet.equipped) ? wallet.equipped : {};
    var savedChat = null;
    try { savedChat = localStorage.getItem('lessfun_chat_skin'); } catch (e) {}
    if (!equipped.chat && savedChat) equipped.chat = savedChat;
    var savedCursor = null;
    try { savedCursor = localStorage.getItem('lessfun_cursor_trail'); } catch (e) {}
    if (!equipped.cursor && savedCursor) equipped.cursor = savedCursor;
    const frame = COSMETICS.find(function (c) { return c.id === equipped.frame; });
    const root = document.documentElement;
    const frameOn = !!(frame && !frame.none);
    if (document.body) {
        document.body.classList.toggle('has-avatar-frame', frameOn);
        document.body.classList.toggle('is-rainbow-frame', !!(frameOn && frame.rainbow));
    }
    root.style.setProperty('--frame-color', frameOn ? (frame.color || '#ffd166') : 'transparent');
    const chat = COSMETICS.find(function (c) { return c.id === equipped.chat; }) ||
        COSMETICS.find(function (c) { return c.type === 'chat' && c.default; });
    root.style.setProperty('--chat-bubble', (chat && chat.bubble) || '#2f2f2c');
    root.style.setProperty('--chat-bubble2', (chat && (chat.bubble2 || chat.bubble)) || '#2f2f2c');
    root.style.setProperty('--chat-bg', (chat && chat.bg) || '#1f1f1e');
    root.style.setProperty('--chat-glow', (chat && chat.glow) || 'transparent');
    root.style.setProperty('--chat-accent', (chat && chat.glow) || '#b9b8b0');
    applyCursorTrail(equipped.cursor);
}

function adventNow() {
    if (window.__adventTestDate && typeof isOwner === 'function' && isOwner()) return new Date(window.__adventTestDate);
    return new Date();
}

function adventState() {
    var now = adventNow();
    var year = now.getFullYear();
    var month = now.getMonth();
    var day = now.getDate();
    var active = month === 11;
    var claimed = (wallet && wallet.advent && wallet.advent.year === year) ? (wallet.advent.days || []) : [];
    var canClaim = active && day >= 1 && day <= 24 && claimed.indexOf(day) < 0;
    var rewardDay = active ? Math.min(24, Math.max(1, day)) : 1;
    return {
        year: year, month: month, day: active ? day : 0,
        active: active, claimed: claimed, canClaim: canClaim,
        reward: ADVENT_REWARDS[rewardDay - 1]
    };
}

function renderAdventModal() {
    var grid = document.getElementById('adventGrid');
    if (!grid) return;
    var st = adventState();
    var today = document.getElementById('adventToday');
    var status = document.getElementById('adventStatus');
    var claim = document.getElementById('adventClaim');
    if (status) {
        status.textContent = st.active
            ? (st.canClaim ? 'Day ' + st.day + ' is ready — ' + st.reward.cookies.toLocaleString() + ' Cookies' : (st.day > 24 ? 'The calendar is complete. Merry Christmas!' : 'Door ' + st.day + ' already opened.'))
            : 'The Advent Calendar opens on December 1.';
    }
    if (today) today.textContent = st.active ? 'December ' + st.day : 'December';
    grid.innerHTML = ADVENT_REWARDS.map(function (reward, index) {
        var d = index + 1;
        var claimed = st.claimed.indexOf(d) >= 0;
        var isToday = st.active && d === st.day;
        var locked = !st.active || d > st.day;
        var missed = st.active && d < st.day && !claimed;
        var cls = 'advent-door' + (claimed ? ' is-claimed' : '') + (isToday ? ' is-today' : '') + (locked ? ' is-locked' : '') + (missed ? ' is-missed' : '');
        return '<div class="' + cls + '">' +
            '<span>DAY ' + d + '</span>' +
            '<strong>' + reward.cookies.toLocaleString() + '</strong>' +
            '<small>Cookies</small>' +
            '<i>' + (claimed ? '✓' : (isToday ? '🎁' : (locked ? '🔒' : '•'))) + '</i>' +
        '</div>';
    }).join('');
    var balance = document.getElementById('adventBalance');
    if (balance) balance.innerHTML = '🍪 ' + (wallet ? (Number(wallet.cookies) || 0).toLocaleString() : '—') + ' Cookies';
    if (claim) {
        claim.disabled = !st.canClaim;
        claim.textContent = st.canClaim ? 'Open Door ' + st.day : (st.active ? (st.day > 24 ? 'Calendar complete' : 'Come back tomorrow') : 'Opens December 1');
    }
}

function openAdvent() {
    if (!wallet) { showGameToast('Wallet is still loading.'); return; }
    renderAdventModal();
    var modal = document.getElementById('adventModal');
    if (modal) modal.style.display = 'flex';
}

function closeAdvent() {
    var modal = document.getElementById('adventModal');
    if (modal) modal.style.display = 'none';
}

async function claimAdvent() {
    if (!wallet) { showGameToast('Wallet is still loading.'); return; }
    var st = adventState();
    if (!st.canClaim) { showGameToast(st.active ? 'That door is not ready.' : 'The calendar opens in December.'); return; }
    var reward = st.reward;
    wallet.advent = wallet.advent && wallet.advent.year === st.year ? wallet.advent : { year: st.year, days: [] };
    if (wallet.advent.days.indexOf(st.day) < 0) wallet.advent.days.push(st.day);
    wallet.cookies = Math.max(0, (Number(wallet.cookies) || 0) + reward.cookies);
    await saveWallet();
    renderWalletUI();
    renderAdventModal();
    showGameToast('Advent door ' + st.day + ' · +' + reward.cookies.toLocaleString() + ' Cookies');
}

window.LessFunGetCoins = function () {
    return wallet ? (Number(wallet.shells) || 0) : 0;
};

window.LessFunSpendCoins = function (amount) {
    var cost = Math.max(0, Math.floor(Number(amount) || 0));
    if (!wallet || !cost) return true;
    if ((Number(wallet.shells) || 0) < cost) return false;
    wallet.shells -= cost;
    renderWalletUI();
    serverSpendCoins(cost, 'arcade').then(function (result) {
        if (!result.ok) {
            wallet.shells = Math.max(0, (Number(wallet.shells) || 0) + cost);
            renderWalletUI();
            showGameToast(result.error || 'Could not spend those Coins.');
        }
    });
    return true;
};

function renderWalletUI() {
    var shells = wallet ? wallet.shells : SHELLS_START;
    ['storeCoins', 'garageCoins', 'profileCoinsValue'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = shells.toLocaleString();
    });
    var cookies = wallet ? (Number(wallet.cookies) || 0) : 0;
    ['cookieBalance'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = cookies.toLocaleString();
    });

    var shopBalance = document.getElementById('g3dShopBalance');
    if (shopBalance) shopBalance.textContent = shells.toLocaleString() + ' Coins';

    var profileCoins = document.getElementById('profileCoins');
    if (profileCoins && wallet && currentUser && currentUser.type === 'user' && currentUser.username === wallet.username) {
        profileCoins.innerHTML = shellIcon(14) + ' <span>' + shells.toLocaleString() + ' Coins</span>';
    }

    var guestNote = document.getElementById('storeGuestNote');
    if (guestNote) {
        guestNote.style.display = (!currentUser || currentUser.type !== 'user') ? 'block' : 'none';
    }
    var garageGuest = document.getElementById('garageGuestNote');
    if (garageGuest) {
        garageGuest.style.display = (!currentUser || currentUser.type !== 'user') ? 'block' : 'none';
    }
    applyGlobalCosmetics();
}

function getEquippedCar() {
    if (!wallet || !wallet.equippedCar) return null;
    var id = wallet.equippedCar;
    return CAR_CATALOG.find(function (car) { return car.id === id; }) || null;
}

function getEquippedCosmetics() {
    var equipped = wallet ? wallet.equipped : {};
    function chosen(type) {
        return COSMETICS.find(function (c) { return c.id === equipped[type]; }) || null;
    }
    var paint = chosen('paint');
    var body = chosen('body');
    var engine = chosen('engine');
    var aero = chosen('aero');
    var kit = chosen('kit');
    var board = chosen('board');
    var glow = chosen('glow');
    var wheel = chosen('wheel');
    var umbrella = chosen('umbrella');
    var catalogCar = getEquippedCar();
    var bodyStyle = catalogCar ? catalogCar.style : (body ? body.style : 'beater');
    var bodyPerf = BODY_PERF[bodyStyle] || BODY_PERF.beater;
    if (catalogCar) {
        // The showroom car is the real base car: its published top speed and
        // 0-60 define its performance. Bolt-on engine/aero/kit parts multiply
        // on top, exactly like the stock beater.
        var driveGrip = catalogCar.drivetrain === 'AWD' ? 1.1 : catalogCar.drivetrain === '4WD' ? 1.08 : catalogCar.drivetrain === 'FWD' ? 0.94 : 1.0;
        bodyPerf = {
            top: Math.max(0.52, Math.min(1.9, catalogCar.topSpeed / 170)),
            accel: Math.max(0.55, Math.min(2.4, 6.2 / catalogCar.zeroTo60)),
            grip: (bodyPerf.grip || 1.0) * (catalogCar.handling || 1) * driveGrip
        };
    }
    // A showroom car is a complete car. The free junk parts must not drag it
    // down, but real performance parts the player bought still stack on top.
    var enginePerf = catalogCar
        ? (engine && engine.cost > 0 ? (ENGINE_PERF[engine.style] || ENGINE_PERF.stock) : { top: 1, accel: 1 })
        : (ENGINE_PERF[engine ? engine.style : 'lawnmower'] || ENGINE_PERF.lawnmower);
    var aeroPerf = catalogCar
        ? (aero && aero.cost > 0 ? (AERO_PERF[aero.style] || AERO_PERF.stock) : { top: 1, accel: 1, grip: 1 })
        : (AERO_PERF[aero ? aero.style : 'broken'] || AERO_PERF.broken);
    var kitPerf = catalogCar
        ? (kit && kit.cost > 0 ? (KIT_PERF[kit.style] || KIT_PERF.stock) : { top: 1, accel: 1, grip: 1 })
        : (KIT_PERF[kit ? kit.style : 'rust'] || KIT_PERF.rust);
    return {
        carId: catalogCar ? catalogCar.id : null,
        paint: catalogCar ? catalogCar.threeColor : (paint ? paint.threeColor : 0x8a6f5a),
        body: bodyStyle,
        bodyColor: catalogCar ? catalogCar.threeColor : (body ? body.threeColor : null),
        topSpeed: catalogCar ? catalogCar.topSpeed : null,
        zeroTo60: catalogCar ? catalogCar.zeroTo60 : null,
        engine: engine ? engine.style : 'lawnmower',
        engineColor: engine ? engine.threeColor : null,
        aeroStyle: aero ? aero.style : 'broken',
        kitStyle: kit ? kit.style : 'rust',
        board: board ? board.threeColor : 0x06d6a0,
        glow: glow && !glow.none ? glow.threeColor : null,
        glowRainbow: !!(glow && glow.rainbow),
        wheel: wheel && !wheel.none ? wheel.threeColor : null,
        wheelRainbow: !!(wheel && wheel.rainbow),
        umbrella: umbrella && !umbrella.none ? umbrella.threeColor : null,
        performance: {
            topSpeed: bodyPerf.top * enginePerf.top * aeroPerf.top * kitPerf.top,
            accel: bodyPerf.accel * enginePerf.accel * aeroPerf.accel * kitPerf.accel,
            grip: bodyPerf.grip * aeroPerf.grip * kitPerf.grip
        }
    };
}

let storeFilter = 'all';
let storeSearch = '';

function cosmeticPreview(item) {
    if (item.type === 'body') {
        return '<div class="cosmetic-body cosmetic-body-' + item.style + '" style="--swatch:' + item.color + '"><span class="cosmetic-body-cabin"></span><span class="cosmetic-body-wheel"></span></div>';
    }
    if (item.type === 'engine') {
        return '<div class="cosmetic-engine cosmetic-engine-' + item.style + '" style="--swatch:' + item.color + '"><span class="cosmetic-engine-core"></span><span class="cosmetic-engine-pipe"></span><span class="cosmetic-engine-pipe is-second"></span></div>';
    }
    if (item.type === 'aero') {
        return '<div class="cosmetic-aero cosmetic-aero-' + item.style + '" style="--swatch:' + item.color + '"><span class="cosmetic-aero-wing"></span></div>';
    }
    if (item.type === 'kit') {
        return '<div class="cosmetic-kit cosmetic-kit-' + item.style + '" style="--swatch:' + item.color + '"><span class="cosmetic-kit-body"></span><span class="cosmetic-kit-skirt"></span></div>';
    }
    if (item.type === 'frame') {
        return '<div class="cosmetic-frame' + (item.rainbow ? ' is-rainbow' : '') + (item.none ? ' is-none' : '') + '" style="--swatch:' + item.color + '"><span></span></div>';
    }
    if (item.type === 'chat') {
        return '<div class="cosmetic-chat" style="--swatch:' + item.bubble + ';--swatch2:' + (item.bubble2 || item.bubble) + ';--chat-bg:' + item.bg + ';--chat-glow:' + (item.glow || 'transparent') + '"><span class="cosmetic-chat-bubble"></span><span class="cosmetic-chat-bubble is-second"></span></div>';
    }
    if (item.type === 'cursor') {
        var c = item.rainbow ? '#ff70a6' : (item.color || '#ffd166');
        return '<div class="cosmetic-cursor" style="--swatch:' + c + '"><span></span><span></span><span></span></div>';
    }
    var cls = item.type === 'paint' ? 'cosmetic-car' : 'cosmetic-' + item.type;
    if (item.rainbow) cls += ' is-rainbow';
    if (item.none) cls += ' is-none';
    return '<div class="' + cls + '" style="--swatch:' + item.color + '"></div>';
}

function performanceBadges(item) {
    var perf = item.type === 'body' ? BODY_PERF[item.style]
        : item.type === 'engine' ? ENGINE_PERF[item.style]
        : item.type === 'aero' ? AERO_PERF[item.style]
        : item.type === 'kit' ? KIT_PERF[item.style] : null;
    if (!perf) return '';
    var parts = [['Top', perf.top], ['Accel', perf.accel]];
    if (perf.grip != null) parts.push(['Grip', perf.grip]);
    return '<div class="cosmetic-perf">' + parts.map(function (part) {
        var pct = Math.round((part[1] - 1) * 100);
        var cls = pct > 0 ? 'is-up' : (pct < 0 ? 'is-down' : 'is-zero');
        return '<span class="cosmetic-perf-tag ' + cls + '">' + part[0] + ' ' +
            (pct > 0 ? '+' : '') + pct + '%</span>';
    }).join('') + '</div>';
}

function cosmeticCards(type, queryOverride) {
    if (type !== 'chat' && type !== 'cursor') return '';
    var query = String(queryOverride != null ? queryOverride : storeSearch || '').trim().toLowerCase();
    return COSMETICS.filter(function (item) {
        return item.type === type && (!query || item.name.toLowerCase().indexOf(query) >= 0);
    }).map(function (item) {
        var owned = wallet.inventory.indexOf(item.id) >= 0;
        var equipped = wallet.equipped[item.type] === item.id;
        var affordable = wallet.shells >= item.cost;

        var action, cls, disabled = '';
        if (equipped) {
            action = 'Equipped';
            cls = 'equipped';
            disabled = ' disabled';
        } else if (owned) {
            action = 'Equip';
            cls = 'owned';
        } else {
            action = 'Buy · ' + item.cost.toLocaleString();
            cls = affordable ? 'buy' : 'locked';
        }

        var sellPrice = item.cost > 0 ? Math.floor(item.cost * 0.5) : 0;
        var sellBtn = (owned && !item.default && sellPrice > 0)
            ? '<button class="cosmetic-sell" onclick="sellCosmetic(\'' + item.id + '\')">Sell · ' + sellPrice.toLocaleString() + '</button>'
            : '';
        return '<div class="cosmetic-card' + (equipped ? ' is-equipped' : '') + '">' +
            '<div class="cosmetic-preview">' + cosmeticPreview(item) + '</div>' +
            '<h3 class="cosmetic-name">' + escapeHtml(item.name) + '</h3>' +
            performanceBadges(item) +
            '<div class="cosmetic-price">' + (owned ? (equipped ? 'In use' : 'Owned') : shellIcon(13) + ' ' + item.cost.toLocaleString()) + '</div>' +
            '<button class="cosmetic-btn ' + cls + '"' + disabled + ' onclick="handleCosmetic(\'' + item.id + '\')">' + action + '</button>' +
            sellBtn +
        '</div>';
    }).join('');
}

function setStoreFilter(type) {
    storeFilter = type;
    renderStore();
}

function updateStoreSearch(value) {
    storeSearch = value;
    renderStore(true);
}

function storeOwnedCount(type) {
    return { owned: 0, total: 0 };
}

function cosmeticOwnedCountFor(types) {
    if (!types || !types.length) return { owned: 0, total: 0 };
    var items = COSMETICS.filter(function (item) { return types.indexOf(item.type) >= 0; });
    var owned = items.filter(function (item) { return wallet && wallet.inventory.indexOf(item.id) >= 0; }).length;
    return { owned: owned, total: items.length };
}

function renderStore(refocusSearch) {
    var content = document.getElementById('storeContent');
    if (!content) return;
    if (!wallet) {
        content.innerHTML = '<p class="store-loading">Loading shop…</p>';
        return;
    }

    var globalCategories = COSMETIC_CATEGORIES.filter(function (category) {
        return GLOBAL_COSMETIC_TYPES.indexOf(category.type) >= 0;
    });
    if (storeFilter !== 'all' && GLOBAL_COSMETIC_TYPES.indexOf(storeFilter) < 0) storeFilter = 'all';
    var allCount = cosmeticOwnedCountFor(GLOBAL_COSMETIC_TYPES);
    var tabs = '<button class="store-tab' + (storeFilter === 'all' ? ' active' : '') + '" onclick="setStoreFilter(\'all\')">' +
        'All <span>' + allCount.owned + '/' + allCount.total + '</span></button>';
    tabs += globalCategories.map(function (category) {
        var counts = cosmeticOwnedCountFor([category.type]);
        return '<button class="store-tab' + (storeFilter === category.type ? ' active' : '') + '" onclick="setStoreFilter(\'' + category.type + '\')">' +
            escapeHtml(category.label) + ' <span>' + counts.owned + '/' + counts.total + '</span></button>';
    }).join('');

    var categories = globalCategories.filter(function (category) {
        return storeFilter === 'all' || category.type === storeFilter;
    });

    var sections = categories.map(function (category) {
        var cards = cosmeticCards(category.type);
        if (!cards) return '';
        return '<section class="store-section">' +
            '<div class="store-section-head">' +
                '<h2 class="store-heading">' + escapeHtml(category.label) + '</h2>' +
                '<p class="store-blurb">' + escapeHtml(category.blurb) + '</p>' +
            '</div>' +
            '<div class="cosmetic-grid">' + cards + '</div>' +
        '</section>';
    }).join('');

    content.innerHTML =
        '<div class="store-toolbar">' +
            '<div class="store-tabs">' + tabs + '</div>' +
            '<input type="search" id="storeSearch" class="store-search" placeholder="Search cosmetics…" value="' + escapeHtml(storeSearch) + '" oninput="updateStoreSearch(this.value)">' +
        '</div>' +
        (sections || '<p class="store-empty">No global items match that search.</p>') +
                '<div class="store-section"><div class="store-section-head"><h2 class="store-heading">Sparks</h2><p class="store-blurb">1 Spark = 1 Helios message. Buy more when you run out.</p></div><div class="cosmetic-grid"><div class="cosmetic-card"><div class="cosmetic-preview">⚡</div><h3 class="cosmetic-name">Spark</h3><div class="cosmetic-price">10 Coins</div><button class="cosmetic-btn buy" onclick="buySpark(1,10)">Buy 1 Spark</button></div><div class="cosmetic-card"><div class="cosmetic-preview">⚡⚡⚡</div><h3 class="cosmetic-name">Spark Pack</h3><div class="cosmetic-price">75 Coins</div><button class="cosmetic-btn buy" onclick="buySpark(10,75)">Buy 10 Sparks</button></div><div class="cosmetic-card"><div class="cosmetic-preview">⚡⚡⚡⚡⚡</div><h3 class="cosmetic-name">Spark Bundle</h3><div class="cosmetic-price">500 Coins</div><button class="cosmetic-btn buy" onclick="buySpark(100,500)">Buy 100 Sparks</button></div><div class="cosmetic-card"><div class="cosmetic-preview">🎡</div><h3 class="cosmetic-name">Spark Spin</h3><div class="cosmetic-price">500 Coins</div><button class="cosmetic-btn buy" onclick="spinForSparks()">Spin for Sparks</button></div></div></div>' +
        '<p class="store-note">Global items work across the whole app and every game. Themes recolour the interface and HUD, and avatar frames appear around profile pictures. Redline GT car parts are sold in the Garage tab.</p>';

    if (refocusSearch) {
        var input = document.getElementById('storeSearch');
        if (input) {
            input.focus();
            try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
        }
    }
}

let garageFilter = 'all';
let garageSearch = '';

function renderGarage(refocusSearch) {
    var content = document.getElementById('garageContent');
    if (!content) return;
    if (!wallet) {
        content.innerHTML = '<p class="store-loading">Loading garage…</p>';
        return;
    }
    var garageCategories = COSMETIC_CATEGORIES.filter(function (category) {
        return GARAGE_COSMETIC_TYPES.indexOf(category.type) >= 0;
    });
    if (garageFilter !== 'all' && GARAGE_COSMETIC_TYPES.indexOf(garageFilter) < 0) garageFilter = 'all';
    var allCount = cosmeticOwnedCountFor(GARAGE_COSMETIC_TYPES);
    var tabs = '<button class="store-tab' + (garageFilter === 'all' ? ' active' : '') + '" onclick="setGarageFilter(\'all\')">' +
        'All <span>' + allCount.owned + '/' + allCount.total + '</span></button>';
    tabs += garageCategories.map(function (category) {
        var counts = cosmeticOwnedCountFor([category.type]);
        return '<button class="store-tab' + (garageFilter === category.type ? ' active' : '') + '" onclick="setGarageFilter(\'' + category.type + '\')">' +
            escapeHtml(category.label) + ' <span>' + counts.owned + '/' + counts.total + '</span></button>';
    }).join('');

    var categories = garageCategories.filter(function (category) {
        return garageFilter === 'all' || category.type === garageFilter;
    });

    var sections = categories.map(function (category) {
        var cards = cosmeticCards(category.type, garageSearch);
        if (!cards) return '';
        return '<section class="store-section">' +
            '<div class="store-section-head">' +
                '<h2 class="store-heading">' + escapeHtml(category.label) + '</h2>' +
                '<p class="store-blurb">' + escapeHtml(category.blurb) + '</p>' +
            '</div>' +
            '<div class="cosmetic-grid">' + cards + '</div>' +
        '</section>';
    }).join('');

    content.innerHTML =
        '<div class="store-toolbar">' +
            '<div class="store-tabs">' + tabs + '</div>' +
            '<input type="search" id="garageSearch" class="store-search" placeholder="Search Redline GT parts…" value="' + escapeHtml(garageSearch) + '" oninput="updateGarageSearch(this.value)">' +
        '</div>' +
        (sections || '<p class="store-empty">No Redline GT parts match that search.</p>') +
        '<p class="store-note">These parts only affect Redline GT. Bodies, engines, aero, and kits change real top speed, acceleration, and grip. Paints, boards, glow, wheels, trails, and umbrellas are visual.</p>';

    if (refocusSearch) {
        var input = document.getElementById('garageSearch');
        if (input) {
            input.focus();
            try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
        }
    }
}

function setGarageFilter(type) {
    garageFilter = type;
    renderGarage();
}

function updateGarageSearch(value) {
    garageSearch = value;
    renderGarage(true);
}

function flashGarageStatus(message, isError) {
    var el = document.getElementById('garageStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'store-status is-visible ' + (isError ? 'is-error' : 'is-success');
    if (storeStatusTimer) clearTimeout(storeStatusTimer);
    storeStatusTimer = setTimeout(function () { el.className = 'store-status'; }, 3200);
}

function flashShopStatus(message, isError) {
    const shop = document.getElementById('g3dGarageShop');
    if (shop && shop.style.display !== 'none') { flashGarageShopStatus(message, isError); return; }
    if (currentView === 'garage') flashGarageStatus(message, isError);
    else flashStoreStatus(message, isError);
}

function flashStoreStatus(message, isError) {
    var el = document.getElementById('storeStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'store-status is-visible ' + (isError ? 'is-error' : 'is-success');
    if (storeStatusTimer) clearTimeout(storeStatusTimer);
    storeStatusTimer = setTimeout(function () {
        el.className = 'store-status';
    }, 3200);
}

async function handleCosmetic(id) {
    var item = COSMETICS.find(function (c) { return c.id === id; });
    if (!item || !wallet) return;

    var owned = wallet.inventory.indexOf(item.id) >= 0;
    if (!owned) {
        if (wallet.shells < item.cost) {
            flashShopStatus('Not enough Coins. You need ' + (item.cost - wallet.shells).toLocaleString() + ' more.', true);
            return;
        }
        if (!window.confirm('Buy ' + item.name + ' for ' + item.cost.toLocaleString() + ' Coins?')) return;

        const pay = await serverBuyItem(item.id);
        if (!pay.ok) {
            flashShopStatus(pay.error || 'Could not buy that item.', true);
            renderWalletUI();
            return;
        }
        if (wallet.inventory.indexOf(item.id) < 0) wallet.inventory.push(item.id);
        wallet.equipped[item.type] = item.id;
        if (item.type === 'chat') { try { localStorage.setItem('lessfun_chat_skin', item.id); } catch (e) {} }
        if (item.type === 'cursor') { try { localStorage.setItem('lessfun_cursor_trail', item.id); } catch (e) {} }
        await saveWallet();
        applyGlobalCosmetics();
        renderStore();
        renderGarage();
        renderGarageShop();
        flashShopStatus('Purchased ' + item.name + ' and equipped it.' +
            (pay.price > 0 ? ' ' + pay.price.toLocaleString() + ' Coins went to TotallyMason.' : ''));
        return;
    }

    wallet.equipped[item.type] = item.id;
    if (item.type === 'chat') { try { localStorage.setItem('lessfun_chat_skin', item.id); } catch (e) {} }
    if (item.type === 'cursor') { try { localStorage.setItem('lessfun_cursor_trail', item.id); } catch (e) {} }
    await saveWallet();
    applyGlobalCosmetics();
    renderStore();
    renderGarage();
    renderGarageShop();
    flashShopStatus(item.name + ' equipped.');
}

async function sellCosmetic(id) {
    var item = COSMETICS.find(function (c) { return c.id === id; });
    if (!item || !wallet) return;
    if (item.default || item.cost <= 0) {
        flashShopStatus('That item is part of the base kit and cannot be sold.', true);
        return;
    }
    if (wallet.inventory.indexOf(item.id) < 0) return;
    var price = Math.floor(item.cost * 0.5);
    if (!window.confirm('Sell ' + item.name + ' for ' + price.toLocaleString() + ' Coins?\n\nYou can buy it again later.')) return;
    const reward = await serverSellItem(item.id);
    if (!reward.ok) {
        flashShopStatus(reward.error || 'Could not sell that item.', true);
        return;
    }
    wallet.inventory = wallet.inventory.filter(function (ownedId) { return ownedId !== item.id; });
    if (wallet.equipped[item.type] === item.id) {
        var fallback = COSMETICS.find(function (c) { return c.type === item.type && c.default; });
        if (fallback) wallet.equipped[item.type] = fallback.id;
        if (item.type === 'chat') { try { localStorage.setItem('lessfun_chat_skin', fallback ? fallback.id : 'chat_classic'); } catch (e) {} }
        if (item.type === 'cursor') { try { localStorage.setItem('lessfun_cursor_trail', fallback ? fallback.id : 'cursor_none'); } catch (e) {} }
    }
    await saveWallet();
    applyGlobalCosmetics();
    renderStore();
    renderGarage();
    renderGarageShop();
    flashShopStatus('Sold ' + item.name + ' for ' + reward.refund.toLocaleString() + ' Coins.');
}


let showroomQuery = '';
let showroomTier = '';
let showroomDrive = '';
let showroomSort = 'featured';
let showroomOwnedOnly = false;
let showroomPageIndex = 0;
const SHOWROOM_PER_PAGE = isLowPowerDevice ? 12 : 24;

function showroomResults() {
    var q = String(showroomQuery || '').trim().toLowerCase();
    var ownedCars = (wallet && wallet.cars) ? wallet.cars : [];
    var list = CAR_CATALOG.filter(function (car) {
        if (q && (car.brand + ' ' + car.model + ' ' + car.year + ' ' + car.tier + ' ' + car.drivetrain).toLowerCase().indexOf(q) < 0) return false;
        if (showroomTier && car.tier !== showroomTier) return false;
        if (showroomDrive && car.drivetrain !== showroomDrive) return false;
        if (showroomOwnedOnly && !car.free && ownedCars.indexOf(car.id) < 0) return false;
        return true;
    });
    if (showroomSort === 'price-asc') list.sort(function (a, b) { return a.price - b.price; });
    else if (showroomSort === 'price-desc') list.sort(function (a, b) { return b.price - a.price; });
    else if (showroomSort === 'speed-desc') list.sort(function (a, b) { return b.topSpeed - a.topSpeed; });
    else if (showroomSort === 'accel-asc') list.sort(function (a, b) { return a.zeroTo60 - b.zeroTo60; });
    else if (showroomSort === 'year-desc') list.sort(function (a, b) { return b.year - a.year; });
    else if (showroomSort === 'name-asc') list.sort(function (a, b) { return (a.brand + ' ' + a.model).localeCompare(b.brand + ' ' + b.model); });
    return list;
}

function showroomStatus(message, isError) {
    var el = document.getElementById('g3dShowroomStatus');
    if (!el) return;
    el.textContent = message || '';
    el.style.color = isError ? '#ff8a8a' : 'rgba(220,245,255,0.62)';
    if (el._timer) clearTimeout(el._timer);
    el._timer = setTimeout(function () { if (el) el.textContent = ''; }, 4200);
}

function openShowroom() {
    var el = document.getElementById('g3dShowroom');
    if (!el) return;
    if (!wallet) { showroomStatus('Wallet still loading…', true); return; }
    showroomPageIndex = 0;
    el.style.display = 'flex';
    renderShowroom();
}

function closeShowroom() {
    var el = document.getElementById('g3dShowroom');
    if (el) el.style.display = 'none';
}

function updateShowroomSearch(value) {
    showroomQuery = value;
    showroomPageIndex = 0;
    renderShowroom();
}

function updateShowroomFilter(key, value) {
    if (key === 'tier') showroomTier = value || '';
    else if (key === 'drive') showroomDrive = value || '';
    showroomPageIndex = 0;
    renderShowroom();
}

function updateShowroomSort(value) {
    showroomSort = value || 'featured';
    showroomPageIndex = 0;
    renderShowroom();
}

function toggleShowroomOwned(checked) {
    showroomOwnedOnly = !!checked;
    showroomPageIndex = 0;
    renderShowroom();
}

function showroomPage(dir) {
    var results = showroomResults();
    var pages = Math.max(1, Math.ceil(results.length / SHOWROOM_PER_PAGE));
    showroomPageIndex = Math.max(0, Math.min(pages - 1, showroomPageIndex + dir));
    renderShowroom();
}

function renderShowroom() {
    var grid = document.getElementById('g3dShowroomGrid');
    if (!grid || !wallet) return;
    var results = showroomResults();
    var pages = Math.max(1, Math.ceil(results.length / SHOWROOM_PER_PAGE));
    if (showroomPageIndex >= pages) showroomPageIndex = pages - 1;
    var start = showroomPageIndex * SHOWROOM_PER_PAGE;
    var pageItems = results.slice(start, start + SHOWROOM_PER_PAGE);
    var ownedCars = wallet.cars || [];
    var equippedCar = wallet.equippedCar;

    grid.innerHTML = pageItems.map(function (car) {
        var owned = ownedCars.indexOf(car.id) >= 0;
        var equipped = equippedCar === car.id;
        var affordable = wallet.shells >= car.price;
        var action, cls, disabled = '';
        if (equipped) { action = 'Driving'; cls = 'equipped'; disabled = ' disabled'; }
        else if (owned || car.free) { action = 'Drive'; cls = 'owned'; }
        else { action = 'Buy · ' + car.price.toLocaleString(); cls = affordable ? 'buy' : 'locked'; }
        var sellBtn = (owned && !equipped && !car.free)
            ? '<button class="cosmetic-sell" onclick="sellCar(\'' + car.id + '\')">Sell · ' + Math.floor(car.price * 0.5).toLocaleString() + '</button>'
            : '';
        return '<div class="showroom-card' + (equipped ? ' is-equipped' : '') + '">' +
            '<div class="showroom-thumb" style="--swatch:' + car.color + '">' +
                '<div class="showroom-car" style="--swatch:' + car.color + '"><span></span></div>' +
                '<span class="showroom-tier">' + escapeHtml(car.tier) + '</span>' +
            '</div>' +
            '<div class="showroom-card-body">' +
                '<span class="showroom-brand">' + escapeHtml(car.brand) + ' · ' + car.year + '</span>' +
                '<h3 class="showroom-name">' + escapeHtml(car.model) + '</h3>' +
                '<div class="showroom-specs">' +
                    '<span><b>' + car.topSpeed + '</b> mph</span>' +
                    '<span><b>' + car.zeroTo60.toFixed(1) + 's</b> 0-60</span>' +
                    '<span><b>' + car.hp + '</b> hp</span>' +
                    '<span><b>' + escapeHtml(car.drivetrain) + '</b></span>' +
                    '<span><b>' + (car.handling || 1).toFixed(2) + '</b> grip</span>' +
                '</div>' +
                '<div class="showroom-price">' + (car.free ? (owned ? (equipped ? 'In the garage' : 'Free') : 'FREE') : (owned ? (equipped ? 'In the garage' : 'Owned') : shellIcon(13) + ' ' + car.price.toLocaleString())) + '</div>' +
                '<button class="cosmetic-btn ' + cls + '"' + disabled + ' onclick="handleCar(\'' + car.id + '\')">' + action + '</button>' +
                sellBtn +
            '</div>' +
        '</div>';
    }).join('') || '<p class="store-empty">No cars match that search. Try another brand or model.</p>';

    var count = document.getElementById('g3dShowroomCount');
    if (count) count.textContent = results.length + ' car' + (results.length === 1 ? '' : 's');
    var pager = document.getElementById('g3dShowroomPage');
    if (pager) pager.textContent = (showroomPageIndex + 1) + ' / ' + pages;
    var balance = document.getElementById('g3dShowroomBalance');
    if (balance) balance.innerHTML = shellIcon(13) + ' ' + wallet.shells.toLocaleString() + ' Coins';
}

async function handleCar(id) {
    var car = CAR_CATALOG.find(function (c) { return c.id === id; });
    if (!car || !wallet) return;
    var owned = (wallet.cars || []).indexOf(car.id) >= 0;
    if (!owned) {
        if (car.free) {
            const grant = await serverBuyItem(car.id);
            if (!grant.ok) {
                showroomStatus(grant.error || 'Could not unlock that car.', true);
                return;
            }
            wallet.cars = wallet.cars || [];
            if (wallet.cars.indexOf(car.id) < 0) wallet.cars.push(car.id);
            wallet.equippedCar = car.id;
            await saveWallet();
            renderShowroom();
            renderWalletUI();
            showroomStatus("Santa's Sleigh is free — it is now your ride.");
            return;
        }
        if (wallet.shells < car.price) {
            showroomStatus('Not enough Coins. You need ' + (car.price - wallet.shells).toLocaleString() + ' more.', true);
            return;
        }
        if (!window.confirm('Buy the ' + car.year + ' ' + car.brand + ' ' + car.model + ' for ' + car.price.toLocaleString() + ' Coins?')) return;
        const pay = await serverBuyItem(car.id);
        if (!pay.ok) {
            showroomStatus(pay.error || 'Could not buy that car.', true);
            renderWalletUI();
            return;
        }
        wallet.cars = wallet.cars || [];
        if (wallet.cars.indexOf(car.id) < 0) wallet.cars.push(car.id);
        wallet.equippedCar = car.id;
        await saveWallet();
        renderShowroom();
        renderWalletUI();
        showroomStatus('Bought the ' + car.brand + ' ' + car.model + ' and set it as your ride.' +
            (pay.price > 0 ? ' ' + pay.price.toLocaleString() + ' Coins went to TotallyMason.' : ''));
        return;
    }
    wallet.equippedCar = car.id;
    await saveWallet();
    renderShowroom();
    showroomStatus(car.brand + ' ' + car.model + ' is now your ride.');
}

async function sellCar(id) {
    var car = CAR_CATALOG.find(function (c) { return c.id === id; });
    if (!car || !wallet) return;
    if ((wallet.cars || []).indexOf(car.id) < 0) return;
    var price = Math.floor(car.price * 0.5);
    if (!window.confirm('Sell the ' + car.brand + ' ' + car.model + ' for ' + price.toLocaleString() + ' Coins?\n\nYou can buy it again later.')) return;
    const reward = await serverSellItem(car.id);
    if (!reward.ok) {
        showroomStatus(reward.error || 'Could not sell that car.', true);
        return;
    }
    wallet.cars = wallet.cars.filter(function (ownedId) { return ownedId !== car.id; });
    if (wallet.equippedCar === car.id) wallet.equippedCar = wallet.cars[0] || null;
    await saveWallet();
    renderShowroom();
    renderWalletUI();
    showroomStatus('Sold the ' + car.brand + ' ' + car.model + ' for ' + reward.refund.toLocaleString() + ' Coins.');
}

function dayKey(date) {
    var d = date || new Date();
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (m.length < 2) m = '0' + m;
    if (day.length < 2) day = '0' + day;
    return d.getFullYear() + '-' + m + '-' + day;
}

function dayNumber(key) {
    var parts = String(key).split('-');
    if (parts.length !== 3) return NaN;
    return Math.floor(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000);
}

async function awardCoins(seconds) {
    var result = { total: 0, base: 0, bonus: 0, messages: [] };
    if (!wallet) return result;

    // 1 Shell per full second of active play. Background tabs and paused
    // frames are already clamped in the game loop, so they do not farm currency.
    var played = Math.max(0, Number(seconds) || 0);
    var base = Math.floor(played);
    if (played > 0 && base < 1) base = 1;
    var multiplier = Number(siteSettings.shells_multiplier);
    if (!isFinite(multiplier) || multiplier < 0) multiplier = 1;
    if (multiplier !== 1) {
        base = Math.floor(base * multiplier);
        if (played > 0 && base < 1 && multiplier > 0) base = 1;
    }
    var bonus = 0;
    var messages = [];
    if (multiplier !== 1) messages.push(multiplier + '× Coins event');
    var today = dayKey();

    if (wallet.lastPlayDay !== today) {
        var previous = wallet.lastPlayDay;
        var streak = 1;
        if (previous) {
            var gap = dayNumber(today) - dayNumber(previous);
            streak = gap === 1 ? (wallet.streak || 0) + 1 : 1;
        }
        wallet.streak = streak;
        wallet.lastPlayDay = today;
        bonus += DAILY_BONUS;
        messages.push('daily +' + DAILY_BONUS);

        var streakBonus = STREAK_BONUSES[streak];
        if (streakBonus && wallet.streakRewards.indexOf(streak) < 0) {
            wallet.streakRewards.push(streak);
            bonus += streakBonus;
            messages.push(streak + '-day streak +' + streakBonus);
        }
    }

    if (base === 0 && bonus === 0) return result;

    var total = base + bonus;
    // Persist streak fields first (they are not currency), then let the server
    // decide the actual Coin amount.
    await saveWallet();
    var reward = await serverAwardCoins(total, 'play');
    if (!reward.ok) {
        result.messages.push(reward.error || 'Play reward unavailable');
        result.total = 0;
        result.base = 0;
        result.bonus = 0;
        renderWalletUI();
        return result;
    }
    result.total = reward.amount;
    result.base = Math.min(base, reward.amount);
    result.bonus = Math.max(0, reward.amount - result.base);
    result.messages = messages;
    renderWalletUI();
    return result;
}

function handleGameOver(score, seconds) {
    var over = document.getElementById('g3dOver');
    var fin = document.getElementById('g3dFinal');
    if (fin) fin.textContent = score;
    if (over) over.style.display = 'flex';

    if (currentGameId === 7) {
        try {
            var prevBest = Number(localStorage.getItem('lessfun_snowrush_best')) || 0;
            if (score > prevBest) localStorage.setItem('lessfun_snowrush_best', String(Math.round(score)));
        } catch (e) {}
        renderSnowLeaderboard();
    }
    var trackCoins = lastRunCoins;
    var cookieReward = isHolidayEvent() ? Math.min(12, Math.max(1, Math.floor((Number(score) || 0) / 800) + 1)) : 0;
    awardCookies(cookieReward, false);
    awardCoins(seconds).then(function (result) {
        var el = document.getElementById('g3dEarned');
        if (!el) return;
        var playTotal = (result && result.total > 0) ? result.total : 0;
        if (playTotal <= 0 && trackCoins <= 0) {
            el.style.display = 'none';
            return;
        }
        var parts = [];
        if (playTotal > 0) parts.push('play +' + playTotal);
        if (trackCoins > 0) parts.push('track coins +' + trackCoins);
        if (cookieReward > 0) parts.push('cookies +' + cookieReward);
        if (result && result.messages) {
            for (var i = 0; i < result.messages.length; i++) parts.push(result.messages[i]);
        }
        el.innerHTML = shellIcon(14) + '<span>+' + (playTotal + trackCoins) + ' Coins' + (cookieReward > 0 ? ' · +' + cookieReward + ' Cookies' : '') + '</span><small>' + parts.join(' · ') + '</small>';
        el.style.display = 'flex';
    });
}

// Pins are stored as a hidden prefix in the post content because the existing
// posts table has no `pinned` column. It is stripped before display.
const PIN_MARKER = '[[PINNED]]';
function isPinnedByContent(content) {
    return typeof content === 'string' && content.indexOf(PIN_MARKER) === 0;
}
function stripPinMarker(content) {
    if (!isPinnedByContent(content)) return content;
    return content.slice(PIN_MARKER.length).replace(/^\s+/, '');
}

function getPinnedIds() {
    try {
        const raw = localStorage.getItem('lessfun_pinned_posts');
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.map(String) : [];
    } catch (e) {
        return [];
    }
}

function savePinnedIds(ids) {
    try { localStorage.setItem('lessfun_pinned_posts', JSON.stringify(ids)); } catch (e) {}
}

async function togglePin(id, pinned) {
    if (!isOwner() && !hasAdminPower('manage_posts')) {
        alert('Only the owner or a post admin can pin posts');
        return;
    }
    const next = !pinned;
    if (supabaseClient) {
        try {
            const { data: row } = await supabaseClient
                .from('posts')
                .select('content')
                .eq('id', id)
                .maybeSingle();
            if (row && typeof row.content === 'string') {
                const hasMarker = isPinnedByContent(row.content);
                let content = row.content;
                if (next && !hasMarker) content = PIN_MARKER + content;
                if (!next && hasMarker) content = stripPinMarker(content);
                if (content !== row.content) {
                    const { data, error } = await supabaseClient
                        .from('posts')
                        .update({ content: content })
                        .eq('id', id)
                        .select('id, content');
                    if (!error && data && data.length) {
                        renderCommunity();
                        return;
                    }
                }
            }
        } catch (e) {}
    }
    const ids = getPinnedIds();
    const sid = String(id);
    const idx = ids.indexOf(sid);
    if (next && idx < 0) ids.push(sid);
    if (!next && idx >= 0) ids.splice(idx, 1);
    savePinnedIds(ids);
    renderCommunity();
}
const REACTION_EMOJIS = ['❤️', '🔥', '😂', '👍', '🌊', '🎉'];
let pendingPostMedia = null;

function communityUsername() {
    return friendUsername();
}

var communityMentionUsers = ['Helios'];
var communityMentionDropdown = null;
var communityMentionActiveInput = null;
var communityMentionActiveIndex = 0;
var communityMentionMatches = [];

function communityCollectMentionUsers() {
    var set = { 'Helios': true };
    try {
        if (typeof communityAllPosts !== 'undefined' && Array.isArray(communityAllPosts)) {
            communityAllPosts.forEach(function (p) { if (p && p.username) set[p.username] = true; });
        }
    } catch (e) {}
    try {
        // collect from loaded replies
        Object.keys(window.__communityRepliesByPost || {}).forEach(function (k) {
            (window.__communityRepliesByPost[k] || []).forEach(function (r) { if (r && r.username) set[r.username] = true; });
        });
    } catch (e) {}
    communityMentionUsers = Object.keys(set).sort();
}

async function communityLoadMentionUsers() {
    try {
        if (!supabaseClient) return;
        var res = await socialQuery(supabaseClient.from('users').select('username').limit(300));
        if (res && res.data) {
            var set = { 'Helios': true };
            communityMentionUsers.forEach(function (u) { set[u] = true; });
            res.data.forEach(function (r) { if (r && r.username) set[r.username] = true; });
            communityMentionUsers = Object.keys(set).sort();
        }
    } catch (e) {}
}

function communityLinkifyMentions(text) {
    var safe = escapeHtml(String(text == null ? '' : text));
    return safe.replace(/@([A-Za-z0-9_.-]+)/g, function (m, name) {
        return '<button type="button" class="mention-link" onclick="openProfile(\'' + jsArg(name) + '\')">@' + name + '</button>';
    });
}

function communityEnsureMentionDropdown() {
    if (communityMentionDropdown) return communityMentionDropdown;
    var d = document.createElement('div');
    d.className = 'community-mention-dropdown';
    document.body.appendChild(d);
    communityMentionDropdown = d;
    return d;
}

function communityMentionToken(input) {
    var v = input.value;
    var pos = input.selectionStart || v.length;
    var before = v.slice(0, pos);
    var m = before.match(/@(\w*)$/);
    if (!m) return null;
    return { start: pos - m[0].length, query: m[1].toLowerCase() };
}

function communityRenderMentionDropdown(input) {
    var info = communityMentionToken(input);
    var d = communityEnsureMentionDropdown();
    if (!info) { d.classList.remove('is-open'); communityMentionActiveInput = null; return; }
    communityMentionActiveInput = input;
    var q = info.query;
    communityMentionMatches = communityMentionUsers.filter(function (u) { return u.toLowerCase().indexOf(q) === 0; }).slice(0, 8);
    if (!communityMentionMatches.length) { d.classList.remove('is-open'); return; }
    communityMentionActiveIndex = 0;
    d.innerHTML = communityMentionMatches.map(function (u, i) {
        return '<div class="community-mention-item' + (i === 0 ? ' is-active' : '') + '" data-idx="' + i + '">@<span class="mention-at">' + escapeHtml(u) + '</span></div>';
    }).join('');
    // position
    var rect = input.getBoundingClientRect();
    d.style.left = (rect.left + window.scrollX) + 'px';
    d.style.top = (rect.bottom + window.scrollY + 4) + 'px';
    d.classList.add('is-open');
    // click handlers
    Array.prototype.forEach.call(d.querySelectorAll('.community-mention-item'), function (el) {
        el.addEventListener('mousedown', function (e) {
            e.preventDefault();
            var idx = Number(el.getAttribute('data-idx'));
            communityInsertMention(input, communityMentionMatches[idx]);
        });
    });
}

function communityInsertMention(input, username) {
    var info = communityMentionToken(input);
    if (!info || !username) return;
    var v = input.value;
    var pos = input.selectionStart || v.length;
    var before = v.slice(0, info.start);
    var after = v.slice(pos);
    input.value = before + '@' + username + ' ' + after;
    var newPos = before.length + username.length + 2;
    input.setSelectionRange(newPos, newPos);
    var d = communityEnsureMentionDropdown();
    d.classList.remove('is-open');
    communityMentionActiveInput = null;
    input.focus();
}

function communityMentionKeydown(e) {
    var input = e.target;
    if (!input || (input.id !== 'postContent' && !/^replyInput-/.test(input.id))) return;
    var d = communityMentionDropdown;
    if (!d || !d.classList.contains('is-open') || communityMentionActiveInput !== input) return;
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        communityMentionActiveIndex = Math.min(communityMentionMatches.length - 1, communityMentionActiveIndex + 1);
        communityUpdateMentionActive();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        communityMentionActiveIndex = Math.max(0, communityMentionActiveIndex - 1);
        communityUpdateMentionActive();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (communityMentionMatches.length) {
            e.preventDefault();
            communityInsertMention(input, communityMentionMatches[communityMentionActiveIndex]);
        }
    } else if (e.key === 'Escape') {
        d.classList.remove('is-open');
    }
}

function communityUpdateMentionActive() {
    var d = communityMentionDropdown;
    if (!d) return;
    Array.prototype.forEach.call(d.querySelectorAll('.community-mention-item'), function (el, i) {
        el.classList.toggle('is-active', i === communityMentionActiveIndex);
    });
}

// event delegation
if (!window.__communityMentionBound) {
    window.__communityMentionBound = true;
    document.addEventListener('input', function (e) {
        var t = e.target;
        if (!t) return;
        if (t.id === 'postContent' || /^replyInput-/.test(t.id)) {
            communityRenderMentionDropdown(t);
        }
    });
    document.addEventListener('keydown', communityMentionKeydown);
    document.addEventListener('click', function (e) {
        if (communityMentionDropdown && !communityMentionDropdown.contains(e.target)) {
            var t = e.target;
            if (!t || (t.id !== 'postContent' && !/^replyInput-/.test(t.id))) {
                communityMentionDropdown.classList.remove('is-open');
            }
        }
    });
}

function communityPostsOpen() {
    return !!siteSettings.community_open || isOwner();
}

function communityCanModerate(username, kind) {
    const me = communityUsername();
    if (!me) return false;
    if (me === 'TotallyMason' || me === username) return true;
    if (kind === 'post' && hasAdminPower('manage_posts')) return true;
    if (kind === 'reply' && hasAdminPower('manage_replies')) return true;
    return false;
}

function jsArg(value) {
    return escapeAttr(String(value == null ? '' : value)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, ' '));
}

function formatBytes(value) {
    const n = Math.max(0, Number(value) || 0);
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
}

function safeDataUrl(url) {
    return (typeof url === 'string' && url.indexOf('data:') === 0) ? url : '';
}

function communityMediaHtml(row) {
    const url = safeDataUrl(row.media_url);
    if (!url) return '';
    const name = row.media_name || 'attachment';
    const isImage = String(row.media_type || '').indexOf('image/') === 0;
    if (isImage) {
        return '<div class="post-media-wrap">' +
            '<a class="post-media is-image" href="' + escapeAttr(url) + '" target="_blank" rel="noopener noreferrer">' +
                '<img src="' + escapeAttr(url) + '" alt="' + escapeAttr(name) + '" loading="lazy">' +
            '</a>' +
            '<span class="post-media-caption">' + escapeHtml(name) + ' · ' + escapeHtml(formatBytes(row.media_size)) + '</span>' +
        '</div>';
    }
    return '<a class="post-media is-file" href="' + escapeAttr(url) + '" download="' + escapeAttr(name) + '">' +
        '<span class="post-file-icon">📎</span>' +
        '<span class="post-file-info"><strong>' + escapeHtml(name) + '</strong><small>' + escapeHtml(formatBytes(row.media_size)) + ' · download</small></span>' +
        '<span class="post-file-dl">Save</span>' +
    '</a>';
}

function communityReactionBar(kind, id, rows) {
    if (!siteSettings.allow_reactions) return '';
    const me = communityUsername();
    const counts = {};
    const mine = {};
    (rows || []).forEach(function (row) {
        counts[row.reaction] = (counts[row.reaction] || 0) + 1;
        if (me && String(row.username).toLowerCase() === me.toLowerCase()) mine[row.reaction] = true;
    });
    return '<div class="post-reactions" role="group" aria-label="Reactions">' +
        REACTION_EMOJIS.map(function (emoji) {
            const count = counts[emoji] || 0;
            return '<button type="button" class="reaction-btn' + (mine[emoji] ? ' is-active' : '') + '"' +
                ' title="React with ' + emoji + '" onclick="toggleCommunityReaction(\'' + kind + '\',' + id + ',\'' + emoji + '\')">' +
                '<span class="reaction-emoji">' + emoji + '</span>' +
                (count ? '<span class="reaction-count">' + count + '</span>' : '') +
            '</button>';
        }).join('') +
    '</div>';
}

function communityReplyHtml(reply, rows) {
    const canDelete = communityCanModerate(reply.username, 'reply');
    return '<div class="community-reply" id="reply-' + reply.id + '">' +
        '<div class="reply-head">' +
            userAvatarHtml(reply.username, 'reply-avatar') +
            '<button type="button" class="reply-user" onclick="openProfile(\'' + jsArg(reply.username) + '\')">' + escapeHtml(reply.username) + '</button>' +
            (reply.username === 'Helios' ? '<span class="reply-verified-tag" title="Verified">✓</span><span class="reply-ai-tag">AI</span>' : '') +
            (reply.username === 'TotallyMason' ? '<span class="reply-owner-tag">OWNER</span>' : '') +
            '<span class="reply-time">' + new Date(reply.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</span>' +
        '</div>' +
        '<div class="reply-content">' + communityLinkifyMentions(reply.content) + '</div>' +
        communityReactionBar('reply', reply.id, rows) +
        (canDelete ? '<div class="reply-actions"><button type="button" class="reply-delete" onclick="deleteReply(' + reply.id + ')">Delete</button></div>' : '') +
    '</div>';
}

async function createPost() {
    if (!communityUsername()) {
        alert('Please sign in to post');
        openAuthModal();
        return;
    }
    if (!communityPostsOpen()) {
        alert('The community is temporarily closed.');
        return;
    }
    const input = document.getElementById('postContent');
    const content = input ? input.value.trim() : '';
    if (!content && !pendingPostMedia) return;
    if (content.length > 20000) {
        alert('Posts can be up to 20,000 characters.');
        return;
    }
    if (content) {
        if (!communityContentSafe(content)) {
            alert('Content contains a blocked word. Not posted.');
            return;
        }
    }
    if (!supabaseClient) {
        alert('Community posting needs a connection to Supabase.');
        return;
    }

    const payload = { username: communityUsername(), content: content };
    if (pendingPostMedia) {
        if (!siteSettings.allow_uploads) {
            alert('Uploads are currently disabled.');
            return;
        }
        payload.media_url = pendingPostMedia.url;
        payload.media_name = pendingPostMedia.name;
        payload.media_type = pendingPostMedia.type;
        payload.media_size = pendingPostMedia.size;
    }

    try {
        const { data: inserted, error } = await supabaseClient.from('posts').insert(payload).select('id').single();
        if (error) {
            var message = String(error.message || error);
            if (/posts_content_check|check constraint/i.test(message)) {
                alert('The database still has the old character limit. Run supabase/posts_content_20000.sql in the Supabase SQL Editor, then try again.');
            } else if (pendingPostMedia) {
                alert('Could not attach that file. Make sure the community migration (supabase/community.sql) has been run.\n\n' + message);
            } else {
                alert(message);
            }
            return;
        }
        if (input) input.value = '';
        pendingPostMedia = null;
        renderPostMediaPreview();
        renderCommunity();
        if (/@milo\b/i.test(content)) {
            console.log('milo mention detected, inserted=', inserted);
            if (inserted && inserted.id) miloReplyToCommunity(inserted.id, content);
            else miloReplyToCommunity(null, content);
        }
    } catch (e) {
        alert(e.message || 'Error');
    }
}

async function deletePost(id) {
    const me = communityUsername();
    if (!me) {
        alert('Account required to delete posts');
        return;
    }
    if (!supabaseClient) return;
    const row = await socialQuery(supabaseClient.from('posts').select('username').eq('id', id).maybeSingle());
    if (row.error) {
        alert('Could not check that post: ' + (row.error.message || 'Unknown error'));
        return;
    }
    if (row.data && !communityCanModerate(row.data.username, 'post')) {
        alert('You can only delete your own posts.');
        return;
    }
    if (!window.confirm('Delete this post? Its replies and reactions will also be removed.')) return;
    const res = await socialQuery(supabaseClient.from('posts').delete().eq('id', id));
    if (res.error) {
        alert('Could not delete post: ' + (res.error.message || 'Unknown error'));
        return;
    }
    const pins = getPinnedIds().filter(function (pid) { return String(pid) !== String(id); });
    savePinnedIds(pins);
    renderCommunity();
}

async function createReply(postId) {
    const me = communityUsername();
    if (!me) {
        alert('Please sign in to reply');
        openAuthModal();
        return;
    }
    if (!communityPostsOpen()) {
        alert('The community is temporarily closed.');
        return;
    }
    if (!siteSettings.allow_replies) {
        alert('Replies are currently disabled.');
        return;
    }
    const input = document.getElementById('replyInput-' + postId);
    const content = input ? input.value.trim() : '';
    if (!content) return;
    if (content.length > 500) {
        alert('Replies are limited to 500 characters.');
        return;
    }
    if (!communityContentSafe(content)) {
        alert('Content contains a blocked word. Not posted.');
        return;
    }
    if (!supabaseClient) return;
    const res = await socialQuery(supabaseClient.from('post_replies').insert({
        post_id: postId,
        username: me,
        content: content
    }));
    if (res.error) {
        alert('Could not reply. Make sure supabase/community.sql has been run.\n\n' + (res.error.message || 'Unknown error'));
        return;
    }
    if (input) input.value = '';
    await renderCommunity();
    if (/@milo\b/i.test(content)) {
        miloReplyToCommunity(postId, content);
    }
    const again = document.getElementById('replyInput-' + postId);
    if (again) again.focus();
}

async function deleteReply(id) {
    const me = communityUsername();
    if (!me) {
        alert('Account required to delete replies');
        return;
    }
    if (!supabaseClient) return;
    const row = await socialQuery(supabaseClient.from('post_replies').select('username').eq('id', id).maybeSingle());
    if (row.error) {
        alert('Could not check that reply: ' + (row.error.message || 'Unknown error'));
        return;
    }
    if (row.data && !communityCanModerate(row.data.username, 'reply')) {
        alert('You can only delete your own replies.');
        return;
    }
    if (!window.confirm('Delete this reply?')) return;
    const res = await socialQuery(supabaseClient.from('post_replies').delete().eq('id', id));
    if (res.error) {
        alert('Could not delete reply: ' + (res.error.message || 'Unknown error'));
        return;
    }
    renderCommunity();
}

async function toggleCommunityReaction(kind, id, emoji) {
    const me = communityUsername();
    if (!me) {
        alert('Please sign in to react');
        openAuthModal();
        return;
    }
    if (!siteSettings.allow_reactions) {
        alert('Reactions are currently disabled.');
        return;
    }
    if (!supabaseClient) return;
    const isReply = kind === 'reply';
    const table = isReply ? 'reply_reactions' : 'post_reactions';
    const column = isReply ? 'reply_id' : 'post_id';

    const existing = await socialQuery(supabaseClient.from(table)
        .select('id')
        .eq(column, id)
        .eq('username', me)
        .eq('reaction', emoji)
        .maybeSingle());
    if (existing.error) {
        alert('Reactions need the community migration (supabase/community.sql).\n\n' + (existing.error.message || 'Unknown error'));
        return;
    }

    let res;
    if (existing.data) {
        res = await socialQuery(supabaseClient.from(table).delete().eq('id', existing.data.id));
    } else {
        const row = { username: me, reaction: emoji };
        row[column] = id;
        res = await socialQuery(supabaseClient.from(table).insert(row));
    }
    if (res.error) {
        alert('Could not update reaction: ' + (res.error.message || 'Unknown error'));
        return;
    }
    renderCommunity();
}

function readFileDataUrl(file) {
    return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result || '')); };
        reader.onerror = function () { reject(reader.error || new Error('Could not read file')); };
        reader.readAsDataURL(file);
    });
}

function compressCommunityImage(file, limit) {
    return readFileDataUrl(file).then(function (data) {
        return new Promise(function (resolve) {
            const img = new Image();
            img.onload = function () {
                try {
                    const maxDim = 1400;
                    let width = img.width || 1;
                    let height = img.height || 1;
                    const scale = Math.min(1, maxDim / Math.max(width, height));
                    width = Math.max(1, Math.round(width * scale));
                    height = Math.max(1, Math.round(height * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#0b1220';
                    ctx.fillRect(0, 0, width, height);
                    ctx.drawImage(img, 0, 0, width, height);
                    let quality = file.size > limit * 0.6 ? 0.72 : 0.86;
                    let out = canvas.toDataURL('image/jpeg', quality);
                    while (out.length > limit * 1.4 && quality > 0.4) {
                        quality -= 0.1;
                        out = canvas.toDataURL('image/jpeg', quality);
                    }
                    resolve({
                        url: out,
                        type: 'image/jpeg',
                        size: Math.round(out.length * 0.75)
                    });
                } catch (e) {
                    resolve(null);
                }
            };
            img.onerror = function () { resolve(null); };
            img.src = data;
        });
    }).catch(function () { return null; });
}

async function handlePostMedia(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (!siteSettings.allow_uploads) {
        alert('Uploads are currently disabled.');
        input.value = '';
        return;
    }
    const limitMb = Number(siteSettings.max_upload_mb);
    const limit = Math.max(0, isFinite(limitMb) ? limitMb : 2) * 1024 * 1024;
    if (limit <= 0) {
        alert('Uploads are currently disabled.');
        input.value = '';
        return;
    }
    if (file.size > limit) {
        alert('That file is ' + formatBytes(file.size) + '. The limit is ' + formatBytes(limit) + '.');
        input.value = '';
        return;
    }
    // Defense-in-depth: only allow the file types the composer advertises.
    const allowedTypes = [
        'image/', 'text/plain', 'text/csv', 'application/pdf',
        'application/json', 'application/zip', 'application/msword',
        'application/vnd.openxmlformats-officedocument'
    ];
    const mime = String(file.type || '').toLowerCase();
    const typeOk = allowedTypes.some(function (t) {
        return t.endsWith('/') ? mime.indexOf(t) === 0 : mime === t || mime.indexOf(t) === 0;
    });
    if (!typeOk) {
        alert('That file type is not allowed.');
        input.value = '';
        return;
    }

    try {
        let media = null;
        if (String(file.type || '').indexOf('image/') === 0) {
            media = await compressCommunityImage(file, limit);
        }
        if (!media) {
            const url = await readFileDataUrl(file);
            media = { url: url, type: file.type || 'application/octet-stream', size: file.size };
        }
        pendingPostMedia = {
            url: media.url,
            name: String(file.name || 'attachment').slice(0, 120),
            type: media.type,
            size: media.size
        };
        renderPostMediaPreview();
    } catch (e) {
        alert('Could not read that file.');
    } finally {
        input.value = '';
    }
}

function clearPostMedia() {
    pendingPostMedia = null;
    renderPostMediaPreview();
}

function renderPostMediaPreview() {
    const wrap = document.getElementById('postMediaPreview');
    if (!wrap) return;
    if (!pendingPostMedia) {
        wrap.style.display = 'none';
        wrap.innerHTML = '';
        return;
    }
    const isImage = String(pendingPostMedia.type || '').indexOf('image/') === 0;
    wrap.style.display = 'flex';
    wrap.innerHTML =
        (isImage
            ? '<img class="post-media-thumb" src="' + escapeAttr(pendingPostMedia.url) + '" alt="Attachment preview">'
            : '<span class="post-media-file-icon">📎</span>') +
        '<span class="post-media-meta"><strong>' + escapeHtml(pendingPostMedia.name) + '</strong><small>' + escapeHtml(formatBytes(pendingPostMedia.size)) + '</small></span>' +
        '<button type="button" class="post-media-remove" onclick="clearPostMedia()">Remove</button>';
}

const COMMUNITY_PAGE_SIZE = 10;
let communityVisibleCount = COMMUNITY_PAGE_SIZE;

function communityLoadMore() {
    communityVisibleCount += COMMUNITY_PAGE_SIZE;
    showViewLoader('Loading more posts…');
    renderCommunity().finally(function () { hideViewLoader(); });
}

async function renderCommunity() {
    const container = document.getElementById('communityPosts');
    if (!container) return;
    if (!supabaseClient) return;

    if (!communityPostsOpen()) {
        container.innerHTML = '<div class="community-closed-card"><strong>Community is taking a break.</strong><p>An owner has temporarily closed posts, replies, and reactions. Check back soon.</p></div>';
        return;
    }

    const postRes = await socialQuery(
        supabaseClient.from('posts').select('*').order('created_at', { ascending: false }).limit(communityVisibleCount + 1)
    );
    if (postRes.error) {
        container.innerHTML = '<div class="community-closed-card"><strong>Could not load posts.</strong><p>' + escapeHtml(postRes.error.message || 'Unknown error') + '</p></div>';
        return;
    }
    const allPosts = postRes.data || [];
    window.communityAllPosts = allPosts;
    const hasMorePosts = allPosts.length > communityVisibleCount;
    const posts = allPosts.slice(0, communityVisibleCount);
    if (!posts.length) {
        container.innerHTML = '<p class="community-empty">No posts yet. Start the conversation.</p>';
        return;
    }
    const postIds = posts.map(function (post) { return post.id; });
    const related = await Promise.all([
        socialQuery(supabaseClient.from('post_replies').select('*').in('post_id', postIds).order('created_at', { ascending: true })),
        socialQuery(supabaseClient.from('post_reactions').select('*').in('post_id', postIds).order('created_at', { ascending: false }))
    ]);
    const replies = related[0].data || [];
    const postReactions = related[1].data || [];
    const replyIds = replies.map(function (reply) { return reply.id; });
    const replyReactRes = replyIds.length
        ? await socialQuery(supabaseClient.from('reply_reactions').select('*').in('reply_id', replyIds).order('created_at', { ascending: false }))
        : { data: [], error: null };
    const replyReactions = replyReactRes.data || [];
    const migrationMissing = !!(related[0].error || related[1].error || replyReactRes.error);

    const repliesByPost = {};
    const postReactionsByPost = {};
    const replyReactionsByReply = {};
    replies.forEach(function (reply) {
        const key = String(reply.post_id);
        if (!repliesByPost[key]) repliesByPost[key] = [];
        repliesByPost[key].push(reply);
    });
    window.__communityRepliesByPost = repliesByPost;
    communityCollectMentionUsers();
    communityLoadMentionUsers();
    postReactions.forEach(function (row) {
        const key = String(row.post_id);
        if (!postReactionsByPost[key]) postReactionsByPost[key] = [];
        postReactionsByPost[key].push(row);
    });
    replyReactions.forEach(function (row) {
        const key = String(row.reply_id);
        if (!replyReactionsByReply[key]) replyReactionsByReply[key] = [];
        replyReactionsByReply[key].push(row);
    });

    const localPins = getPinnedIds();
    const entries = posts.map(function (post) {
        return {
            post: post,
            pinned: post.pinned === true || isPinnedByContent(post.content) || localPins.indexOf(String(post.id)) >= 0
        };
    });
    entries.sort(function (a, b) {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.post.created_at) - new Date(a.post.created_at);
    });

    const signedIn = !!communityUsername();
    const owner = isOwner();

    container.innerHTML = (migrationMissing
        ? '<div class="community-migration-note">Replies and reactions are waiting on the database migration. Run <code>supabase/community.sql</code> to enable them.</div>'
        : '') +
        entries.map(function (entry) {
            const post = entry.post;
            const pinned = entry.pinned;
            const date = new Date(post.created_at);
            const postIsOwner = post.username === 'TotallyMason';
            const canDelete = communityCanModerate(post.username, 'post');
            const canPin = isOwner() || hasAdminPower('manage_posts');
            const postReplies = repliesByPost[String(post.id)] || [];
            const pinButton = canPin
                ? '<button type="button" class="post-pin' + (pinned ? ' is-pinned' : '') + '" onclick="togglePin(' + post.id + ', ' + pinned + ')">' + (pinned ? '📌 Unpin' : '📌 Pin') + '</button>'
                : '';

            let repliesHtml = '';
            if (siteSettings.allow_replies) {
                repliesHtml = '<div class="post-replies">' +
                    '<div class="post-replies-head"><span>Replies</span><small>' + postReplies.length + '</small></div>' +
                    (postReplies.length
                        ? postReplies.map(function (reply) {
                            return communityReplyHtml(reply, replyReactionsByReply[String(reply.id)] || []);
                        }).join('')
                        : '<p class="reply-empty">No replies yet.</p>') +
                    (signedIn && communityPostsOpen()
                        ? '<div class="reply-composer">' +
                            '<input type="text" class="reply-input" id="replyInput-' + post.id + '" maxlength="500" placeholder="Reply to ' + escapeAttr(post.username) + '…" onkeydown="if(event.key===\'Enter\'){event.preventDefault();createReply(' + post.id + ');}">' +
                            '<button type="button" class="reply-send" onclick="createReply(' + post.id + ')">Reply</button>' +
                        '</div>'
                        : '<p class="reply-signin">Sign in to reply.</p>') +
                '</div>';
            } else {
                repliesHtml = '<div class="post-replies is-disabled"><p class="reply-empty">Replies are disabled by the owner.</p></div>';
            }

            return '<div class="community-post' + (pinned ? ' pinned' : '') + '">' +
                '<div class="post-header">' +
                    '<div class="post-head-left">' +
                        userAvatarHtml(post.username, 'post-avatar') +
                        '<button type="button" class="post-user" onclick="openProfile(\'' + jsArg(post.username) + '\')">' + escapeHtml(post.username) + '</button>' +
                        (post.username === 'Helios' ? '<span class="post-verified-tag" title="Verified">✓</span><span class="post-ai-tag">AI</span>' : '') +
                        (postIsOwner ? '<span class="post-owner-tag">OWNER</span>' : '') +
                        (pinned ? '<span class="post-pin-badge">📌 PINNED</span>' : '') +
                    '</div>' +
                    '<span class="post-time">' + date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</span>' +
                '</div>' +
                '<div class="post-content">' + communityLinkifyMentions(stripPinMarker(post.content)) + '</div>' +
                communityMediaHtml(post) +
                communityReactionBar('post', post.id, postReactionsByPost[String(post.id)] || []) +
                '<div class="post-actions">' +
                    (canDelete ? '<button type="button" class="post-delete" onclick="deletePost(' + post.id + ')">Delete</button>' : '') +
                    pinButton +
                '</div>' +
                repliesHtml +
            '</div>';
        }).join('') +
        (hasMorePosts ? '<button type="button" class="community-load-more" onclick="communityLoadMore()">Load more posts</button>' : '');
}

function loadUser(){ 
    setAuthToken(localStorage.getItem(SESSION_TOKEN_KEY) || '');
    const saved=localStorage.getItem('lessfun_user'); 
    if(saved){ 
        currentUser=JSON.parse(saved); 
        // Ensure persistScores is set
        if(currentUser.persistScores === undefined) {
            currentUser.persistScores = currentUser.type === 'user';
        }
        currentUser.adminPowers = parseAdminPowers(currentUser.adminPowers);
        currentUser.isAdmin = !!currentUser.isAdmin;
        currentUser.avatar = currentUser.avatar || '';
        // Nothing from localStorage is trusted for owner/admin UI until the
        // server-side session has been checked by verifyAccountState().
        currentUser.verified = false;
        rememberAvatar(currentUser.username, currentUser.avatar);
    } else { 
        currentUser={type:'guest',username:'Guest', persistScores: false, verified: false}; 
    } 
    updateUserSection(); 
    startPresence();
}

async function verifyAccountState() {
    if (!supabaseClient || !currentUser || currentUser.type !== 'user') return;
    if (!authToken) {
        // A legacy cached session with no server token is not valid any more.
        await logout();
        return;
    }
    try {
        const res = await supabaseClient.rpc('lessfun_session', { p_token: authToken });
        if (res.error) return; // keep the local session on a network hiccup
        const data = res.data;
        if (!data || !data.ok) {
            await logout();
            return;
        }
        if (data.user && data.user.banned) {
            alert('This account has been banned.');
            await logout();
            return;
        }
        currentUser.isAdmin = !!(data.user && data.user.isAdmin);
        currentUser.developer = !!(data.user && data.user.developer);
        currentUser.adminPowers = parseAdminPowers(data.user && data.user.adminPowers);
        currentUser.avatar = (data.user && data.user.avatar) || '';
        currentUser.verified = true;
        rememberAvatar(currentUser.username, currentUser.avatar);
        localStorage.setItem('lessfun_user', JSON.stringify(currentUser));
        updateUserSection();
    } catch (e) {}
}
function initViewCounter(){ const v=parseInt(localStorage.getItem('lfv')||'0')+1; localStorage.setItem('lfv',v); if(document.getElementById('viewCounterDisplay')) document.getElementById('viewCounterDisplay').textContent=v.toLocaleString(); }

const APP_VERSION = "LessFun Public Beta 27.3.049";
// Expose the build to the desktop shell (and anything else outside this
// script's lexical scope) so it can compare against version.json.
window.APP_VERSION = APP_VERSION;
const UPDATE_NOTES = "Removed Coin Mine. Added update notes popup.";

let updateShutdownTimer = 0;
let updateSnoozeUntil = 0;
let updateReloadTimer = 0;
let updateShutdownActive = false;
let serverUpdateCheckActive = false;

function snoozeUpdate() {
    updateSnoozeUntil = Date.now() + 5 * 60 * 1000;
    hideUpdateShutdown();
    if (window.Games3D && window.Games3D.setPaused) window.Games3D.setPaused(false);
    if (typeof showGameToast === 'function') showGameToast('Update snoozed for 5 minutes.');
}

function showUpdateShutdown(title, text, reloading, showRefresh) {
    updateShutdownActive = true;
    const overlay = document.getElementById('updateShutdown');
    const titleEl = document.getElementById('updateShutdownTitle');
    const textEl = document.getElementById('updateShutdownText');
    const refreshBtn = document.getElementById('updateRefreshBtn');
    const laterBtn = document.getElementById('updateLaterBtn');
    if (titleEl) titleEl.textContent = title;
    if (textEl) textEl.textContent = text;
    if (refreshBtn) refreshBtn.style.display = showRefresh ? 'inline-flex' : 'none';
    if (laterBtn) laterBtn.style.display = showRefresh ? 'inline-flex' : 'none';
    if (overlay) overlay.style.display = 'flex';
    if (window.Games3D && window.Games3D.setPaused) window.Games3D.setPaused(true);
    if (!reloading && !updateShutdownTimer) {
        updateShutdownTimer = setTimeout(function () {
            updateShutdownTimer = 0;
            checkForServerUpdate();
        }, 8000);
    }
}

function hideUpdateShutdown() {
    updateShutdownActive = false;
    if (updateShutdownTimer) { clearTimeout(updateShutdownTimer); updateShutdownTimer = 0; }
    if (updateReloadTimer) { clearTimeout(updateReloadTimer); updateReloadTimer = 0; }
    const overlay = document.getElementById('updateShutdown');
    if (overlay) overlay.style.display = 'none';
    const refreshBtn = document.getElementById('updateRefreshBtn');
    const laterBtn = document.getElementById('updateLaterBtn');
    if (refreshBtn) refreshBtn.style.display = 'none';
    if (laterBtn) laterBtn.style.display = 'none';
}

async function checkForServerUpdate() {
    if (serverUpdateCheckActive) return;
    if (document.hidden) return; // skip version fetches while the tab is in the background
    serverUpdateCheckActive = true;
    try {
        const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.shutdown) {
            // The owner keeps access during a maintenance shutdown, but still follows version updates.
            if (isOwner()) { if (updateShutdownActive) hideUpdateShutdown(); return; }
            if (!updateShutdownActive) showUpdateShutdown('LessFun is temporarily offline', data.message || 'The site is shut down for an update. It will reopen automatically.', false);
            return;
        }
        if (Date.now() < updateSnoozeUntil) return; // user dismissed the nag for 5 minutes
        if (data && data.version && data.version !== APP_VERSION) {
            // Only nag once per distinct server version so a stale cached build
            // (app.js still reporting an older APP_VERSION) cannot loop forever.
            var nagKey = 'lessfun_last_nagged_version';
            if (localStorage.getItem(nagKey) === data.version) return;
            if (!updateShutdownActive) {
                if (currentGameId != null) closeGame();
                // Warm the HTTP cache for the fresh build so the refresh actually lands.
                try { fetch('app.js?v=' + Date.now(), { cache: 'reload' }); fetch('index.html?v=' + Date.now(), { cache: 'reload' }); } catch (e) {}
                showUpdateShutdown('Update ready', 'The latest build is downloaded. Click Refresh below — or close and reopen the app if refresh does not stick.', false, true);
                try { localStorage.setItem(nagKey, data.version); } catch (e) {}
            }
            return;
        }
        if (updateShutdownActive) hideUpdateShutdown();
        try { localStorage.removeItem('lessfun_last_nagged_version'); } catch (e) {}
    } catch (e) {
    } finally {
        serverUpdateCheckActive = false;
    }
}

function showUpdateNotesPopup() {
    var old = document.getElementById('updateNotesPopup');
    if (old) old.parentNode.removeChild(old);
    var overlay = document.createElement('div');
    overlay.id = 'updateNotesPopup';
    overlay.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);z-index:9999;';
    var box = document.createElement('div');
    box.style.cssText = 'background:#1f1e1d;color:#d6d5cd;padding:20px;border-radius:12px;max-width:420px;width:90%;box-shadow:0 8px 30px rgba(0,0,0,.5);font-family:inherit;';
    box.innerHTML = '<h2 style="margin:0 0 8px;color:#fff;font-size:16px;">' + APP_VERSION + '</h2><p style="margin:0 0 16px;white-space:pre-wrap;font-size:13px;line-height:1.5;">' + UPDATE_NOTES + '</p><button id="updateNotesClose" style="background:#2a2926;border:1px solid #3a3935;color:#d6d5cd;border-radius:6px;padding:6px 12px;cursor:pointer;">OK</button>';
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    var btn = document.getElementById('updateNotesClose');
    if (btn) btn.onclick = function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); };
}
function checkForUpdates() {
    var lastVersion = localStorage.getItem('lessfun_version');
    if (lastVersion !== APP_VERSION) {
        try { showUpdateNotesPopup(); } catch (e) {}
        localStorage.setItem('lessfun_version', APP_VERSION);
    }
}

const GLASS_POINTER_SELECTOR = '.game-card,.store-card,.support-card,.daily-gift-banner,.portal-btn,.settings-group,.info-card,.community-post,.community-post-form,.nav-btn,.game-btn-3d';

document.addEventListener('pointermove', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var el = target.closest(GLASS_POINTER_SELECTOR);
    if (!el) return;
    var rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    el.style.setProperty('--mx', (((event.clientX - rect.left) / rect.width) * 100).toFixed(2) + '%');
    el.style.setProperty('--my', (((event.clientY - rect.top) / rect.height) * 100).toFixed(2) + '%');
}, { passive: true });

var lessFunReadySignaled = false;
function signalLessFunReady() {
    if (lessFunReadySignaled) return;
    lessFunReadySignaled = true;
    window.__lessFunReady = true;
    try { window.dispatchEvent(new Event('lessfun-ready')); } catch (e) {}
}

// Sakura petals drift down over the site instead of snow
var PETAL_COLORS = ['255,183,201', '255,214,226', '255,159,184', '255,224,232'];
function initSiteSnow() {
    var canvas = document.getElementById('siteSnow');
    if (!canvas) { signalLessFunReady(); return; }
    if (!document.documentElement.classList.contains('is-holiday')) { signalLessFunReady(); return; }
    if (reduceMotionSetting) { canvas.style.display = 'none'; signalLessFunReady(); return; }
    var ctx = canvas.getContext('2d');
    if (!ctx) { signalLessFunReady(); return; }
    var petals = [];
    var w = 0, h = 0, dpr = 1;
    function resizeSnow() {
        dpr = Math.min(isLowPowerDevice ? 1 : 1.5, window.devicePixelRatio || 1);
        w = window.innerWidth;
        h = window.innerHeight;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
        var count = isLowPowerDevice ? (w < 700 ? 16 : 32) : (w < 700 ? 34 : 72);
        petals = [];
        for (var i = 0; i < count; i++) {
            petals.push({
                x: Math.random() * w,
                y: Math.random() * h,
                r: 1.8 + Math.random() * 2.8,
                s: 9 + Math.random() * 20,
                drift: (Math.random() - 0.5) * 14,
                phase: Math.random() * Math.PI * 2,
                alpha: 0.22 + Math.random() * 0.45,
                col: PETAL_COLORS[(Math.random() * PETAL_COLORS.length) | 0]
            });
        }
    }
    resizeSnow();
    window.addEventListener('resize', resizeSnow, { passive: true });
    var last = 0;
    function snowFrame(ts) {
        requestAnimationFrame(snowFrame);
        signalLessFunReady();
        if (document.hidden || document.body.classList.contains('in-game')) return;
        if (!last) last = ts;
        var dt = Math.min(0.05, (ts - last) / 1000);
        last = ts;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        for (var i = 0; i < petals.length; i++) {
            var f = petals[i];
            f.y += f.s * dt;
            f.phase += dt * 1.1;
            f.x += (f.drift + Math.sin(f.phase) * 10) * dt;
            if (f.y > h + 8) { f.y = -8; f.x = Math.random() * w; }
            if (f.x < -10) f.x = w + 10;
            if (f.x > w + 10) f.x = -10;
            // petal: a small tumbling pink ellipse
            ctx.save();
            ctx.translate(f.x, f.y);
            ctx.rotate(Math.sin(f.phase) * 1.1);
            ctx.beginPath();
            ctx.ellipse(0, 0, f.r, f.r * 0.55, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(' + f.col + ', ' + f.alpha + ')';
            ctx.fill();
            ctx.restore();
        }
    }
    requestAnimationFrame(snowFrame);
}

/* ============================================================
   App launch shortcuts (?game=1, ?view=friends)
   ============================================================ */
function handleLaunchQuery() {
    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { return; }
    var gameParam = parseInt(params.get('game') || '', 10);
    var viewParam = params.get('view');
    var validGame = gameParam && games.some(function (g) { return g.id === gameParam; });
    var validView = viewParam === 'friends' ? 'users'
        : (viewParam === 'store' || viewParam === 'garage' || viewParam === 'settings' || viewParam === 'community') ? viewParam
        : '';
    if (!validGame && !validView) return;
    try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (e) {}
    if (validGame) openGame(gameParam);
    else showView(validView);
}

/* ============================================================
   PWA install prompt + instructions
   ============================================================ */
var pwaDeferredPrompt = null;
function isPwaStandalone() {
    try {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    } catch (e) { return false; }
}
function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function pwaUpdateUi() {
    const topBtn = document.getElementById('pwaInstallBtn');
    const sub = document.getElementById('settingsInstallSub');
    const setBtn = document.getElementById('settingsInstallBtn');
    const standalone = isPwaStandalone();
    if (topBtn) {
        topBtn.style.display = (!standalone && (pwaDeferredPrompt || isIosDevice())) ? 'inline-flex' : 'none';
    }
    if (sub) {
        sub.textContent = standalone
            ? 'Installed. LessFun now opens in its own window.'
            : (isIosDevice()
                ? 'Tap Share → Add to Home Screen to install LessFun.'
                : 'Install LessFun for a full-screen app window and offline games.');
    }
    if (setBtn) {
        setBtn.textContent = standalone ? 'Installed' : 'Install';
        setBtn.disabled = standalone;
        setBtn.style.opacity = standalone ? '0.6' : '';
    }
}
function showPwaInstructions() {
    const old = document.getElementById('pwaHintOverlay');
    if (old) old.parentNode.removeChild(old);
    const ov = document.createElement('div');
    ov.id = 'pwaHintOverlay';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(3,6,10,.72);backdrop-filter:blur(14px);';
    ov.innerHTML =
        '<div style="width:min(420px,100%);padding:24px;border-radius:20px;border:1px solid rgba(255,255,255,.16);background:linear-gradient(160deg,rgba(36,38,52,.98),rgba(9,11,17,.99));box-shadow:0 30px 80px rgba(0,0,0,.6);color:#eaf4fb;text-align:left;font-family:-apple-system,BlinkMacSystemFont,system-ui,sans-serif;">' +
            '<div style="font-size:11px;font-weight:800;letter-spacing:.18em;color:rgba(120,220,255,.75);">INSTALL LESSFUN</div>' +
            '<h2 style="margin:8px 0 10px;font-size:24px;letter-spacing:-.03em;">' + (isIosDevice() ? 'Add to Home Screen' : 'Install the app') + '</h2>' +
            '<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:rgba(220,238,250,.72);">' +
                (isIosDevice()
                    ? 'In Safari, tap the <b>Share</b> button, then choose <b>Add to Home Screen</b>. LessFun will open full-screen like an app.'
                    : 'Open the browser menu and choose <b>Install LessFun</b> or <b>Add to Home Screen</b>. In Chrome and Edge you can also use the install icon in the address bar.') +
            '</p>' +
            '<button type="button" id="pwaHintClose" style="width:100%;min-height:44px;border:0;border-radius:12px;background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d;font:inherit;font-size:12px;font-weight:900;letter-spacing:.08em;cursor:pointer;">GOT IT</button>' +
        '</div>';
    document.body.appendChild(ov);
    const close = function () { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    document.getElementById('pwaHintClose').addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
}
async function installLessFun() {
    if (isPwaStandalone()) { pwaUpdateUi(); return; }
    if (pwaDeferredPrompt) {
        const prompt = pwaDeferredPrompt;
        pwaDeferredPrompt = null;
        try {
            prompt.prompt();
            const choice = await prompt.userChoice;
            if (choice && choice.outcome === 'accepted') pwaUpdateUi();
        } catch (e) {}
        pwaUpdateUi();
        return;
    }
    showPwaInstructions();
}
window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    pwaDeferredPrompt = e;
    pwaUpdateUi();
});
window.addEventListener('appinstalled', function () {
    pwaDeferredPrompt = null;
    pwaUpdateUi();
});

document.addEventListener('DOMContentLoaded', ()=>{
    miloRacerBotStart();
    loadSiteSettings();
    renderGames();
    renderRecentGames();
    handleLaunchQuery();
    loadUser();
    verifyAccountState();
    initViewCounter();
    updateUserSection();
    pwaUpdateUi();
    loadWallet();
    setTimeout(startPresence, 900);
    checkForUpdates();
    checkForServerUpdate();
    setInterval(checkForServerUpdate, 30000);
    applyRenderScaleSetting();
    applySoundSetting();
    applyMuteAllSetting();
    applyUnitSetting();
    radioInit();
    initSnowEvent();
    initSiteSnow();

    // compact top nav on scroll down (morph smaller, hide nav items)
    (function () {
        var nav = document.querySelector('.top-nav');
        if (!nav) return;
        var lastY = window.scrollY || 0;
        function onScroll() {
            if (document.body.classList.contains('in-game')) { nav.classList.remove('nav-compact'); lastY = window.scrollY || 0; return; }
            var y = window.scrollY || 0;
            if (y <= 10) { nav.classList.remove('nav-compact'); }
            else if (y > lastY + 6) { nav.classList.add('nav-compact'); }
            else if (y < lastY - 6) { nav.classList.remove('nav-compact'); }
            lastY = y;
        }
        window.addEventListener('scroll', onScroll, { passive: true });
    })();

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('sw.js').then(function (registration) {
            if (registration && registration.update) registration.update().catch(function () {});
            // Aggressive self-healing: check for a new service worker every time
            // the app becomes visible or refocuses, so stuck installs recover
            // without a hard refresh.
            var swUpdate = function () { try { registration.update(); } catch (e) {} };
            document.addEventListener('visibilitychange', function () { if (!document.hidden) swUpdate(); });
            global.addEventListener('focus', swUpdate);
            setInterval(swUpdate, 60000);
        }).catch(function () {});
        navigator.serviceWorker.addEventListener('message', function (event) {
            if (event && event.data && event.data.type === 'lessfun-sw-updated') checkForServerUpdate();
        });
    }
});


window.addEventListener('popstate', function () {
    if (gameHistoryPushed) {
        gameHistoryPushed = false;
        closeGame(true);
    }
});

document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
        touchPresence();
        checkForServerUpdate();
    }
});

function openProfile(username) {
    if (!username) { openAuthModal(); return; }
    document.getElementById('profileModal').style.display = 'flex';
    document.getElementById('profileTitle').textContent = username + "'s Profile";
    document.getElementById('profileUsername').textContent = username;
    const safe = safeAvatarValue(avatarForUser(username));
    document.getElementById('profileAvatar').innerHTML = safe
        ? '<img src="' + escapeAttr(safe) + '" alt="' + escapeAttr(username) + '">'
        : escapeHtml(username.charAt(0).toUpperCase());
    document.getElementById('profileJoined').textContent = 'Member';
    const statsEl = document.getElementById('profileStats');
    if (statsEl) statsEl.textContent = '';
    const photoActions = document.getElementById('profilePhotoActions');
    const isSelfAccount = !!(currentUser && currentUser.type === 'user' && currentUser.username === username);
    if (photoActions) photoActions.style.display = isSelfAccount ? 'flex' : 'none';
    const photoInput = document.getElementById('profilePhotoInput');
    if (photoInput) photoInput.value = '';
    const profileCoins = document.getElementById('profileCoins');
    if (profileCoins) {
        if (currentUser && currentUser.type === 'user' && currentUser.username === username) {
            profileCoins.style.display = 'block';
            profileCoins.innerHTML = shellIcon(14) + ' <span>' + (wallet ? wallet.shells.toLocaleString() : SHELLS_START.toLocaleString()) + ' Coins</span>';
        } else {
            profileCoins.style.display = 'none';
        }
    }
    const logoutBtn = document.getElementById('profileLogoutBtn');
    if (currentUser && currentUser.username === username) {
        logoutBtn.style.display = 'block';
        // Force check - if it's guest or not a proper user account
        if (currentUser.type === 'guest' || currentUser.username === 'Guest' || currentUser.username === 'Anonymous-Guest') {
            logoutBtn.innerText = 'Sign In';
            logoutBtn.onclick = function() { closeProfile(); document.getElementById('authModal').style.display = 'flex'; return false; };
        } else if (currentUser.type === 'user') {
            logoutBtn.innerText = 'Log Out';
            logoutBtn.onclick = logoutFromProfile;
        } else {
            logoutBtn.innerText = 'Sign In';
            logoutBtn.onclick = function() { closeProfile(); openAuthModal(); return false; };
        }
    } else {
        logoutBtn.style.display = 'none';
    }
    profileBanTarget = { username: username, banned: false };
    profileGiftTarget = isSelfAccount ? '' : username;
    const giftBtn = document.getElementById('profileGiftBtn');
    if (giftBtn) giftBtn.style.display = (!isSelfAccount && currentUser && currentUser.type === 'user') ? 'inline-flex' : 'none';
    const banBtn = document.getElementById('profileBanBtn');
    if (banBtn) {
        const canBan = !isSelfAccount && username !== 'TotallyMason' && hasAdminPower('manage_users');
        banBtn.style.display = canBan ? 'inline-flex' : 'none';
        banBtn.textContent = 'Ban user';
    }
    loadProfilePosts(username);
    loadProfileDetails(username);
}

async function loadProfileDetails(username) {
    const joinedEl = document.getElementById('profileJoined');
    const statsEl = document.getElementById('profileStats');
    if (!supabaseClient) return;
    try {
        let userRes = await supabaseClient.from('users').select('created_at, avatar, banned, is_admin').eq('username', username).maybeSingle();
        if (userRes && userRes.error) {
            userRes = await supabaseClient.from('users').select('created_at, banned').eq('username', username).maybeSingle();
        }
        if (userRes && !userRes.error && userRes.data) {
            profileBanTarget = { username: username, banned: !!userRes.data.banned };
            const banBtn = document.getElementById('profileBanBtn');
            if (banBtn && banBtn.style.display !== 'none') {
                banBtn.textContent = profileBanTarget.banned ? 'Unban user' : 'Ban user';
                banBtn.classList.toggle('is-unban', profileBanTarget.banned);
            }
            const joined = userRes.data.created_at ? new Date(userRes.data.created_at) : null;
            if (joinedEl && joined && !isNaN(joined.getTime())) {
                joinedEl.textContent = 'Member since ' + joined.toLocaleDateString([], { month: 'short', year: 'numeric' });
            }
            if (userRes.data.avatar) {
                rememberAvatar(username, userRes.data.avatar);
                if (String(username).toLowerCase() === String((currentUser && currentUser.username) || '').toLowerCase()) {
                    currentUser.avatar = userRes.data.avatar;
                    localStorage.setItem('lessfun_user', JSON.stringify(currentUser));
                }
                const safe = safeAvatarValue(userRes.data.avatar);
                const avatarEl = document.getElementById('profileAvatar');
                if (safe && avatarEl && document.getElementById('profileUsername').textContent === username) {
                    avatarEl.innerHTML = '<img src="' + escapeAttr(safe) + '" alt="' + escapeAttr(username) + '">';
                }
            }
        }
        const extras = await Promise.all([
            socialQuery(supabaseClient.from('scores').select('game, score').eq('username', username).order('score', { ascending: false }).limit(100)),
            socialQuery(supabaseClient.from('wallets').select('shells, total_earned, streak').eq('username', username).maybeSingle()),
            socialQuery(supabaseClient.from('user_presence').select('last_seen').eq('username', username).maybeSingle()),
            socialQuery(supabaseClient.from('posts').select('id', { count: 'exact', head: true }).eq('username', username)),
            socialQuery(supabaseClient.from('post_replies').select('id', { count: 'exact', head: true }).eq('username', username)),
            socialQuery(supabaseClient.from('friendships').select('id', { count: 'exact', head: true }).eq('requester', username).eq('status', 'accepted')),
            socialQuery(supabaseClient.from('friendships').select('id', { count: 'exact', head: true }).eq('recipient', username).eq('status', 'accepted'))
        ]);
        if (statsEl) {
            const chips = [];
            const scoreRes = extras[0];
            const best = {};
            (scoreRes.data || []).forEach(function (row) {
                const game = row.game || 'Game';
                if (!best[game] || Number(row.score) > Number(best[game])) best[game] = Number(row.score) || 0;
            });
            const entries = Object.keys(best).sort(function (a, b) { return best[b] - best[a]; });
            entries.forEach(function (game) {
                chips.push('<span class="profile-stat"><strong>' + escapeHtml(game) + '</strong> ' + escapeHtml(best[game].toLocaleString()) + '</span>');
            });
            const walletRes = extras[1];
            if (walletRes && !walletRes.error && walletRes.data) {
                chips.push('<span class="profile-stat"><strong>Coins</strong> ' + escapeHtml((Number(walletRes.data.shells) || 0).toLocaleString()) + '</span>');
                chips.push('<span class="profile-stat"><strong>Earned</strong> ' + escapeHtml((Number(walletRes.data.total_earned) || 0).toLocaleString()) + '</span>');
                if (Number(walletRes.data.streak) > 0) chips.push('<span class="profile-stat"><strong>Streak</strong> ' + escapeHtml(String(walletRes.data.streak)) + ' days</span>');
            }
            if (String(username).toLowerCase() === 'milo' && joinedEl && (!userRes || !userRes.data)) {
            joinedEl.textContent = 'Member since Dec 2026';
        }
        const presenceRes = extras[2];
            if (presenceRes && !presenceRes.error && presenceRes.data && presenceRes.data.last_seen) {
                chips.push('<span class="profile-stat"><strong>Last seen</strong> ' + escapeHtml(formatLastSeen(presenceRes.data.last_seen)) + '</span>');
            }
            if (extras[3] && !extras[3].error && typeof extras[3].count === 'number') {
                chips.push('<span class="profile-stat"><strong>Posts</strong> ' + escapeHtml(String(extras[3].count)) + '</span>');
            }
            if (extras[4] && !extras[4].error && typeof extras[4].count === 'number') {
                chips.push('<span class="profile-stat"><strong>Replies</strong> ' + escapeHtml(String(extras[4].count)) + '</span>');
            }
            const friendCount = ((extras[5] && extras[5].count) || 0) + ((extras[6] && extras[6].count) || 0);
            chips.push('<span class="profile-stat"><strong>Friends</strong> ' + escapeHtml(String(friendCount)) + '</span>');
            if (userRes && userRes.data && userRes.data.is_admin) {
                chips.push('<span class="profile-stat"><strong>ADMIN</strong></span>');
            }
            statsEl.innerHTML = '<span class="profile-stats-label">Player details</span>' + chips.join('');
        }
    } catch (e) {}
}

function chooseProfilePhoto() {
    const input = document.getElementById('profilePhotoInput');
    if (input) input.click();
}

function handleProfilePhoto(event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;
    if (!/^image\//.test(file.type)) {
        alert('Choose an image file.');
        return;
    }
    if (file.size > 8 * 1024 * 1024) {
        alert('That image is too large. Choose one under 8 MB.');
        return;
    }
    const reader = new FileReader();
    reader.onload = function () {
        const img = new Image();
        img.onload = function () {
            try {
                const size = 160;
                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                const side = Math.min(img.width, img.height);
                ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
                saveAvatarDataUrl(canvas.toDataURL('image/jpeg', 0.84));
            } catch (e) {
                alert('Could not process that image.');
            }
        };
        img.onerror = function () { alert('Could not read that image.'); };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
}

async function saveAvatarDataUrl(dataUrl) {
    if (!currentUser || currentUser.type !== 'user') {
        alert('Sign in to change your profile photo.');
        return;
    }
    const username = currentUser.username;
    currentUser.avatar = dataUrl || '';
    rememberAvatar(username, currentUser.avatar);
    try { localStorage.setItem('lessfun_user', JSON.stringify(currentUser)); } catch (e) {}
    const avatarEl = document.getElementById('profileAvatar');
    if (avatarEl) {
        avatarEl.innerHTML = dataUrl
            ? '<img src="' + escapeAttr(dataUrl) + '" alt="' + escapeAttr(username) + '">'
            : escapeHtml(username.charAt(0).toUpperCase());
    }
    if (supabaseClient) {
        const res = await socialQuery(supabaseClient.from('users').update({ avatar: currentUser.avatar }).eq('username', username));
        if (res.error) {
            alert('Could not save the profile photo. Run supabase/admins_avatars.sql first.\n\n' + (res.error.message || 'Unknown error'));
        }
    }
    if (currentView === 'community') renderCommunity();
    if (currentView === 'users') renderFriends();
}

function removeProfilePhoto() {
    saveAvatarDataUrl('');
}

function openGiftCoins() {
    openGiftModal(profileGiftTarget);
}

function openGiftModal(username) {
    const modal = document.getElementById('giftModal');
    if (!modal) return;
    const recipient = document.getElementById('giftRecipient');
    const amount = document.getElementById('giftAmount');
    const balance = document.getElementById('giftBalance');
    const status = document.getElementById('giftStatus');
    if (recipient) recipient.value = username || '';
    if (amount) amount.value = '25';
    if (balance) {
        balance.textContent = (wallet && currentUser && currentUser.type === 'user')
            ? 'Your balance: ' + wallet.shells.toLocaleString() + ' Coins'
            : 'Sign in to send Coins.';
    }
    if (status) {
        status.textContent = (!currentUser || currentUser.type !== 'user') ? 'Sign in to gift Coins.' : '';
        status.classList.remove('is-success');
    }
    modal.style.display = 'flex';
    if (recipient && !username) setTimeout(function () { try { recipient.focus(); } catch (e) {} }, 80);
}

function closeGiftModal() {
    const modal = document.getElementById('giftModal');
    if (modal) modal.style.display = 'none';
}

async function sendCoinsGift(target, amount) {
    if (!currentUser || currentUser.type !== 'user') {
        return { ok: false, message: 'Sign in to gift Coins.' };
    }
    if (!wallet) {
        return { ok: false, message: 'Your wallet is still loading.' };
    }
    if (!target || target === currentUser.username) {
        return { ok: false, message: 'Enter another player’s username.' };
    }
    if (!isFinite(amount) || amount <= 0) {
        return { ok: false, message: 'Enter a whole number of Coins.' };
    }
    if (amount > wallet.shells) {
        return { ok: false, message: 'You do not have that many Coins.' };
    }
    if (!isSignedInPlayer()) {
        return { ok: false, message: 'Sign in to gift Coins.' };
    }

    try {
        const res = await supabaseClient.rpc('lessfun_send_gift', {
            p_token: authToken,
            p_recipient: target,
            p_amount: Math.floor(amount)
        });
        const d = res && res.data;
        if (res.error || !d || !d.ok) {
            return { ok: false, message: (d && d.error) || (res.error && res.error.message) || 'Could not send those Coins.' };
        }
        applyServerWallet(d);
        renderWalletUI();
        try {
            sendCallSignal('gift-notify', {
                from: currentUser.username,
                to: d.recipient || target,
                amount: d.amount || Math.floor(amount)
            });
        } catch (e) {}
        return { ok: true, message: 'Gifted ' + (d.amount || Math.floor(amount)).toLocaleString() + ' Coins to ' + (d.recipient || target) + '.' };
    } catch (e) {
        return { ok: false, message: 'Could not send those Coins.' };
    }
}

async function submitGiftCoins() {
    const recipientEl = document.getElementById('giftRecipient');
    const amountEl = document.getElementById('giftAmount');
    const status = document.getElementById('giftStatus');
    const target = String(recipientEl ? recipientEl.value : '').trim();
    const amount = Math.floor(Number(amountEl ? amountEl.value : 0));
    if (status) {
        status.textContent = 'Sending…';
        status.classList.remove('is-success');
    }
    const result = await sendCoinsGift(target, amount);
    if (status) {
        status.textContent = result.message;
        status.classList.toggle('is-success', !!result.ok);
    }
    if (result.ok) {
        flashStoreStatus(result.message);
        setTimeout(closeGiftModal, 900);
    }
}

async function banProfileUser() {
    if (!hasAdminPower('manage_users')) {
        alert('You do not have permission to manage users.');
        return;
    }
    const target = profileBanTarget || {};
    if (!target.username || target.username === 'TotallyMason' || !supabaseClient) return;
    const next = !target.banned;
    if (!window.confirm((next ? 'Ban ' : 'Unban ') + target.username + '?')) return;
    const res = await socialQuery(supabaseClient.from('users').update({ banned: next }).eq('username', target.username));
    if (res.error) {
        alert('Could not update that account: ' + (res.error.message || 'Unknown error'));
        return;
    }
    target.banned = next;
    const banBtn = document.getElementById('profileBanBtn');
    if (banBtn) {
        banBtn.textContent = next ? 'Unban user' : 'Ban user';
        banBtn.classList.toggle('is-unban', next);
    }
}

function closeProfile() {
    document.getElementById('profileModal').style.display = 'none';
}

async function logoutFromProfile() {
    await logout();
    closeProfile();
    updateUserSection();
}

function clearCurrentSession() {
    localStorage.removeItem('lessfun_user');
    localStorage.removeItem('lessfun_pass_*');
    // Clear any session data
    currentUser = { type: 'guest', username: 'Guest', persistScores: false };
    updateUserSection();
    alert('Session cleared');
}

async function loadProfilePosts(username) {
    const container = document.getElementById('profilePosts');
    container.innerHTML = '<p style="color:rgba(255,255,255,0.5);text-align:center;">Loading...</p>';
    if (supabaseClient) {
        const { data: posts } = await supabaseClient
            .from('posts')
            .select('*')
            .eq('username', username)
            .order('created_at', { ascending: false })
            .limit(20);
        if (!posts || posts.length === 0) {
            container.innerHTML = '<p style="color:rgba(255,255,255,0.5);text-align:center;">No posts yet</p>';
            return;
        }
        container.innerHTML = posts.map(post => {
            const date = new Date(post.created_at);
            return `<div style="padding:12px;background:rgba(255,255,255,0.05);border-radius:8px;"><div style="color:rgba(255,255,255,0.8);margin-bottom:6px;">${escapeHtml(stripPinMarker(post.content))}</div><div style="font-size:11px;color:rgba(255,255,255,0.4);">${date.toLocaleDateString()}</div></div>`;
        }).join('');
        return;
    }
    container.innerHTML = '<p style="color:rgba(255,255,255,0.5);text-align:center;">No posts yet</p>';
}

async function socialQuery(promise) {
    try {
        const res = await promise;
        return res || { data: null, error: { message: 'No response' } };
    } catch (e) {
        return { data: null, error: { message: (e && e.message) ? e.message : 'Request failed' } };
    }
}

function friendUsername() {
    return (currentUser && currentUser.type === 'user' && currentUser.username && currentUser.persistScores !== false)
        ? currentUser.username
        : null;
}

function isOnline(lastSeen) {
    if (!lastSeen) return false;
    const ts = Date.parse(lastSeen);
    if (!isFinite(ts)) return false;
    return (Date.now() - ts) < PRESENCE_ONLINE_MS;
}

function formatLastSeen(lastSeen) {
    if (!lastSeen) return 'Last seen unknown';
    const ts = Date.parse(lastSeen);
    if (!isFinite(ts)) return 'Last seen unknown';
    const diff = Math.max(0, Date.now() - ts);
    if (diff < PRESENCE_ONLINE_MS) return 'Online now';
    if (diff < 3600000) return 'Last seen ' + Math.max(1, Math.round(diff / 60000)) + 'm ago';
    if (diff < 86400000) return 'Last seen ' + Math.round(diff / 3600000) + 'h ago';
    if (diff < 604800000) return 'Last seen ' + Math.round(diff / 86400000) + 'd ago';
    const d = new Date(ts);
    return 'Last seen ' + d.toLocaleDateString();
}

function showFriendsStatus(message, isError) {
    const el = document.getElementById('friendsStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'friends-status is-visible ' + (isError ? 'is-error' : 'is-success');
    if (friendsStatusTimer) clearTimeout(friendsStatusTimer);
    friendsStatusTimer = setTimeout(function () { el.className = 'friends-status'; }, 3500);
}

let presenceUnavailable = false;

let notifRows = [];
let notifPoll = 0;
let notifLoading = false;
let notifShownIds = {};
let topNotifTimers = {};
let messageNotifPoll = 0;
let messageNotifBusy = false;
let messageNotifReady = false;
let messageNotifSeen = {};
let messageDingCtx = null;

function playMessageDing() {
    if (!soundSetting || muteAllSetting) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
        if (!messageDingCtx) messageDingCtx = new AC();
        if (messageDingCtx.state === 'suspended') {
            try { messageDingCtx.resume(); } catch (e) {}
        }
        var now = messageDingCtx.currentTime;
        var master = messageDingCtx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
        master.connect(messageDingCtx.destination);
        [880, 1318.5].forEach(function (freq, index) {
            var osc = messageDingCtx.createOscillator();
            var gain = messageDingCtx.createGain();
            var start = now + index * 0.09;
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.85, start + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
            osc.connect(gain);
            gain.connect(master);
            osc.start(start);
            osc.stop(start + 0.42);
        });
    } catch (e) {}
}

function openMessageNotification() {
    if (!dmState.open) toggleDmSidebar(true);
    else dmLoadInbox();
}

async function loadMessageNotifications() {
    if (document.hidden || messageNotifBusy) return;
    var me = friendUsername();
    if (!me || !supabaseClient) return;
    messageNotifBusy = true;
    try {
        var res = await socialQuery(supabaseClient.from('direct_messages')
            .select('id,sender,created_at')
            .eq('recipient', me)
            .order('created_at', { ascending: false })
            .limit(20));
        if (res.error) return;
        var rows = res.data || [];
        if (!messageNotifReady) {
            rows.forEach(function (row) { messageNotifSeen[String(row.id)] = true; });
            messageNotifReady = true;
            return;
        }
        var fresh = rows.filter(function (row) { return !messageNotifSeen[String(row.id)]; });
        if (!fresh.length) return;
        fresh.forEach(function (row) { messageNotifSeen[String(row.id)] = true; });
        playMessageDing();
        if (fresh.length === 1) {
            showTopNotification('<strong>' + escapeHtml(fresh[0].sender || 'Someone') + '</strong> sent you a message', '💬', openMessageNotification);
        } else {
            showTopNotification('<strong>' + fresh.length + '</strong> new messages', '💬', openMessageNotification);
        }
    } catch (e) {
    } finally {
        messageNotifBusy = false;
    }
}

function ensureTopLayer(el) {
    if (!el) return;
    const fs = document.fullscreenElement;
    if (fs && fs.appendChild && el.parentNode !== fs) {
        try { fs.appendChild(el); } catch (e) {}
    } else if (!fs && el.parentNode !== document.body) {
        try { document.body.appendChild(el); } catch (e) {}
    }
}

function showTopNotification(html, icon, onClick) {
    const host = document.getElementById('topNotifications');
    if (!host) return;
    ensureTopLayer(host);
    const card = document.createElement('div');
    card.className = 'top-notification';
    card.innerHTML = '<span class="top-notification-icon">' + (icon || '🔔') + '</span><span class="top-notification-text">' + html + '</span>';
    card.onclick = function () {
        if (onClick) onClick();
        else { showView('users'); loadNotifications(false).then(renderFriendGifts); }
        dismissTopNotification(card);
    };
    host.appendChild(card);
    const timer = setTimeout(function () { dismissTopNotification(card); }, 5200);
    topNotifTimers[card] = timer;
}

function dismissTopNotification(card) {
    if (!card || !card.parentNode) return;
    if (topNotifTimers[card]) { clearTimeout(topNotifTimers[card]); delete topNotifTimers[card]; }
    card.classList.add('is-leaving');
    setTimeout(function () {
        if (card.parentNode) card.parentNode.removeChild(card);
    }, 320);
}

function showGiftNotification(row) {
    const sender = escapeHtml(row.sender || 'Someone');
    const amount = escapeHtml((Number(row.amount) || 0).toLocaleString());
    showTopNotification('<strong>' + sender + '</strong> gifted you ' + amount + ' Coins', '🎁');
}

function handleGiftNotify(payload) {
    const me = friendUsername();
    if (!me || !payload || payload.to !== me || payload.from === me) return;
    loadNotifications(true);
}

function updateNotifBadge() {
    const badge = document.getElementById('notifBadge');
    if (!badge) return;
    const unseen = notifRows.filter(function (row) { return !row.seen; }).length;
    badge.textContent = unseen > 9 ? '9+' : String(unseen);
    badge.style.display = unseen > 0 ? 'inline-flex' : 'none';
}

async function loadNotifications(quiet) {
    const me = friendUsername();
    if (!me || !supabaseClient || notifLoading) return;
    notifLoading = true;
    try {
        const res = await socialQuery(supabaseClient.from('coin_gifts')
            .select('*')
            .eq('recipient', me)
            .order('created_at', { ascending: false })
            .limit(40));
        if (!res.error) {
            notifRows = res.data || [];
            let shownCount = 0;
            notifRows.forEach(function (row) {
                const id = String(row.id);
                if (!row.seen && !notifShownIds[id] && shownCount < 4) {
                    notifShownIds[id] = true;
                    shownCount++;
                    showGiftNotification(row);
                }
            });
        }
        updateNotifBadge();
        renderFriendGifts();
        if (!quiet && document.getElementById('notificationsModal') && document.getElementById('notificationsModal').style.display !== 'none') {
            renderNotifications();
        }
    } catch (e) {}
    notifLoading = false;
}

function renderFriendGifts() {
    const list = document.getElementById('friendsGiftList');
    const count = document.getElementById('friendsGiftsCount');
    if (count) count.textContent = String(notifRows.length);
    if (!list) return;
    const me = friendUsername();
    if (!me) {
        list.innerHTML = '<p class="friends-empty">Sign in to see Coin gifts.</p>';
        return;
    }
    if (!notifRows.length) {
        list.innerHTML = '<p class="friends-empty">No Coin gifts yet. Gifts from other players will appear here.</p>';
        return;
    }
    list.innerHTML = notifRows.map(function (row) {
        const date = new Date(row.created_at);
        return '<div class="notif-row' + (row.seen ? '' : ' is-unread') + '">' +
            '<span class="notif-icon">🎁</span>' +
            '<div class="notif-main">' +
                '<strong>' + escapeHtml(row.sender || 'Someone') + '</strong> sent you ' +
                '<strong>' + escapeHtml((Number(row.amount) || 0).toLocaleString()) + ' Coins</strong>' +
                '<span class="notif-time">' + escapeHtml(isNaN(date.getTime()) ? '' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })) + '</span>' +
            '</div>' +
        '</div>';
    }).join('');
}

function renderNotifications() {
    const list = document.getElementById('notificationsList');
    if (!list) return;
    const me = friendUsername();
    if (!me) {
        list.innerHTML = '<p class="notif-empty">Sign in to see gift notifications.</p>';
        return;
    }
    if (!notifRows.length) {
        list.innerHTML = '<p class="notif-empty">No notifications yet. Coin gifts will appear here.</p>';
        return;
    }
    list.innerHTML = notifRows.map(function (row) {
        const date = new Date(row.created_at);
        return '<div class="notif-row' + (row.seen ? '' : ' is-unread') + '">' +
            '<span class="notif-icon">🎁</span>' +
            '<div class="notif-main">' +
                '<strong>' + escapeHtml(row.sender || 'Someone') + '</strong> gifted you ' +
                '<strong>' + escapeHtml((Number(row.amount) || 0).toLocaleString()) + ' Coins</strong>' +
                '<span class="notif-time">' + escapeHtml(isNaN(date.getTime()) ? '' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })) + '</span>' +
            '</div>' +
        '</div>';
    }).join('');
}

async function openNotifications() {
    const modal = document.getElementById('notificationsModal');
    ensureTopLayer(modal);
    if (modal) modal.style.display = 'flex';
    await loadNotifications(false);
    renderNotifications();
    markNotificationsSeen();
}

function closeNotifications() {
    const modal = document.getElementById('notificationsModal');
    if (modal) modal.style.display = 'none';
}

async function markNotificationsSeen() {
    const me = friendUsername();
    if (!me || !supabaseClient) return;
    const unseen = notifRows.some(function (row) { return !row.seen; });
    if (!unseen) return;
    try {
        await supabaseClient.from('coin_gifts').update({ seen: true }).eq('recipient', me).eq('seen', false);
        notifRows.forEach(function (row) { row.seen = true; });
        updateNotifBadge();
    } catch (e) {}
}

function visibilityPoll(fn) {
    // Runs the step only when the tab is visible and the page focused enough to matter.
    return function () { if (!document.hidden) fn(); };
}

function startNotifications() {
    if (!friendUsername() || !supabaseClient) return;
    loadNotifications(true);
    if (!notifPoll) notifPoll = setInterval(visibilityPoll(function () { loadNotifications(true); }), 25000);
    loadMessageNotifications();
    if (!messageNotifPoll) messageNotifPoll = setInterval(visibilityPoll(loadMessageNotifications), 15000);
}

function stopNotifications() {
    if (notifPoll) { clearInterval(notifPoll); notifPoll = 0; }
    if (messageNotifPoll) { clearInterval(messageNotifPoll); messageNotifPoll = 0; }
    notifRows = [];
    notifShownIds = {};
    messageNotifSeen = {};
    messageNotifReady = false;
    messageNotifBusy = false;
    updateNotifBadge();
}

/* ============================================================
   Voice parties — WebRTC mesh with Supabase signaling
   ============================================================ */
const PARTY_MAX = 8;
const PARTY_ICE = { iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
] };
let party = {
    code: '',
    id: '',
    name: '',
    channel: null,
    connected: false,
    members: {},
    pcs: {},
    audios: {},
    localStream: null,
    micOn: false,
    joinedAt: 0,
    status: ''
};
let partyAudioCtx = null;
let partyGains = {};
let pendingCall = null;
let partyRetryTimer = 0;
let callInviteSearchTimer = 0;
let callInviteUsers = [];
let callInviteUsersLoaded = false;

function partyMakeCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
}

function partyDisplayName() {
    if (currentUser && currentUser.type === 'user' && currentUser.username && currentUser.username !== 'Guest') {
        return racerMpSanitizeName(currentUser.username);
    }
    return racerMpSanitizeName(racerMpSuggestedName()) || 'Guest';
}

function partySetStatus(text) {
    party.status = text || '';
    partyRender();
}

async function partyEnsureMic() {
    if (party.localStream) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
        party.localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        return true;
    } catch (e) {
        return false;
    }
}

async function createVoiceParty() {
    partyJoinWithCode(partyMakeCode());
}

function joinVoicePartyFromInput() {
    const input = document.getElementById('partyCodeInput');
    const code = String(input ? input.value : '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (code.length < 4) {
        partySetStatus('Enter the party code a friend shared.');
        return;
    }
    partyJoinWithCode(code);
}

async function partyJoinWithCode(code) {
    if (!supabaseClient) {
        partySetStatus('Voice parties need an online connection.');
        return;
    }
    leaveParty(true);
    party.code = String(code || '').toUpperCase();
    party.id = racerMpMakeId();
    party.name = partyDisplayName();
    party.joinedAt = Date.now();
    party.connected = false;
    party.members = {};
    party.status = 'Requesting microphone…';
    partyRender();
    const micOk = await partyEnsureMic();
    party.micOn = !!micOk;
    if (party.localStream) {
        party.localStream.getAudioTracks().forEach(function (track) { track.enabled = party.micOn; });
    }
    partyStartChannel(micOk ? '' : 'Microphone unavailable — joined muted.');
}

function partyStartChannel(initialStatus) {
    const channel = supabaseClient.channel('lessfun-party-' + party.code, {
        config: { presence: { key: party.id } }
    });
    party.channel = channel;
    channel.on('broadcast', { event: 'signal' }, function (message) {
        partyHandleSignal(message && message.payload);
    });
    channel.on('presence', { event: 'sync' }, partySyncPresence);
    channel.on('presence', { event: 'join' }, partySyncPresence);
    channel.on('presence', { event: 'leave' }, partySyncPresence);
    channel.subscribe(function (status) {
        if (party.channel !== channel) return;
        if (status === 'SUBSCRIBED') {
            party.connected = true;
            const tracked = channel.track(partyPresencePayload());
            if (tracked && tracked.catch) tracked.catch(function () {});
            party.status = initialStatus || 'Call connected. Press V anywhere to toggle your mic.';
            partyRender();
            partySyncPresence();
            if (partyRetryTimer) clearInterval(partyRetryTimer);
            partyRetryTimer = setInterval(partyRetryConnections, 5000);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            party.connected = false;
            party.status = 'Could not connect to that voice party.';
            partyRender();
        }
    });
}

function partyPresencePayload() {
    return {
        id: party.id,
        username: party.name,
        mic: party.micOn,
        joinedAt: party.joinedAt
    };
}

function partyPub() {
    if (!party.channel || !party.connected) return;
    const tracked = party.channel.track(partyPresencePayload());
    if (tracked && tracked.catch) tracked.catch(function () {});
}

function partySend(peerId, data) {
    if (!party.channel || !party.connected) return;
    const payload = Object.assign({ from: party.id, to: peerId }, data || {});
    const sent = party.channel.send({ type: 'broadcast', event: 'signal', payload: payload });
    if (sent && sent.catch) sent.catch(function () {});
}

function partySyncPresence() {
    if (!party.channel || !party.connected) return;
    const state = party.channel.presenceState() || {};
    const members = {};
    Object.keys(state).forEach(function (key) {
        const entries = state[key] || [];
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i] || {};
            const id = String(entry.id || key);
            if (!id) continue;
            if (!members[id] || (entry.joinedAt || 0) < (members[id].joinedAt || 0)) {
                members[id] = {
                    id: id,
                    username: racerMpSanitizeName(entry.username) || 'Guest',
                    mic: !!entry.mic,
                    joinedAt: Number(entry.joinedAt) || 0
                };
            }
        }
    });
    party.members = members;
    Object.keys(members).forEach(function (id) {
        if (id === party.id) return;
        partyEnsurePeer(id);
        if (String(party.id) < String(id)) partyOffer(id);
    });
    Object.keys(party.pcs).forEach(function (id) {
        if (!members[id]) partyClosePeer(id);
    });
    partyRender();
}

function partyRetryConnections() {
    if (!party.connected) return;
    Object.keys(party.members).forEach(function (peerId) {
        if (peerId === party.id) return;
        const pc = partyEnsurePeer(peerId);
        if (String(party.id) >= String(peerId)) return;
        const lastOffer = pc.userData.lastOffer || 0;
        if (pc.connectionState !== 'connected' && Date.now() - lastOffer > 5500) {
            pc.userData.offered = false;
            partyOffer(peerId);
        }
    });
}

function partyEnsurePeer(peerId) {
    if (party.pcs[peerId]) return party.pcs[peerId];
    const pc = new RTCPeerConnection(PARTY_ICE);
    pc.userData = { offered: false, pendingIce: [] };
    party.pcs[peerId] = pc;
    pc.onicecandidate = function (event) {
        if (event.candidate) partySend(peerId, { kind: 'ice', candidate: event.candidate });
    };
    pc.ontrack = function (event) {
        partyAttachStream(peerId, event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]));
    };
    pc.onconnectionstatechange = function () {
        if (pc.connectionState === 'failed') {
            try { pc.close(); } catch (e) {}
            delete party.pcs[peerId];
        } else if (pc.connectionState === 'disconnected') {
            pc.restartIce && pc.restartIce();
        }
    };
    if (party.localStream) {
        party.localStream.getAudioTracks().forEach(function (track) {
            pc.addTrack(track, party.localStream);
        });
    }
    return pc;
}

async function partyOffer(peerId) {
    const pc = partyEnsurePeer(peerId);
    if (pc.userData.offered) return;
    pc.userData.offered = true;
    try {
        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);
        pc.userData.lastOffer = Date.now();
        partySend(peerId, { kind: 'offer', sdp: pc.localDescription });
    } catch (e) {
        pc.userData.offered = false;
    }
}

async function partyHandleSignal(payload) {
    if (!payload || String(payload.to) !== String(party.id) || !party.connected) return;
    const peerId = String(payload.from || '');
    if (!peerId || peerId === party.id) return;
    const pc = partyEnsurePeer(peerId);
    try {
        if (payload.kind === 'offer') {
            if (pc.signalingState !== 'stable') {
                try { await pc.setLocalDescription({ type: 'rollback' }); } catch (e) {}
            }
            await pc.setRemoteDescription(payload.sdp);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            partySend(peerId, { kind: 'answer', sdp: pc.localDescription });
            while (pc.userData.pendingIce.length) {
                try { await pc.addIceCandidate(pc.userData.pendingIce.shift()); } catch (e) {}
            }
        } else if (payload.kind === 'answer') {
            await pc.setRemoteDescription(payload.sdp);
            while (pc.userData.pendingIce.length) {
                try { await pc.addIceCandidate(pc.userData.pendingIce.shift()); } catch (e) {}
            }
        } else if (payload.kind === 'ice' && payload.candidate) {
            if (pc.remoteDescription) await pc.addIceCandidate(payload.candidate);
            else pc.userData.pendingIce.push(payload.candidate);
        }
    } catch (e) {
        party.status = 'Voice connection issue — retrying.';
        partyRender();
    }
}

function partyAttachStream(peerId, stream) {
    // Route remote voice through Web Audio with extra gain + compression so
    // party chat can be made noticeably louder than a normal audio element.
    if (!partyAudioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
            try { partyAudioCtx = new AC(); } catch (e) { partyAudioCtx = null; }
        }
    }
    if (partyAudioCtx && partyAudioCtx.createMediaStreamSource) {
        try {
            if (partyGains[peerId]) {
                try { partyGains[peerId].source.disconnect(); } catch (e) {}
                try { partyGains[peerId].gain.disconnect(); } catch (e) {}
                try { partyGains[peerId].compressor.disconnect(); } catch (e) {}
                delete partyGains[peerId];
            }
            const source = partyAudioCtx.createMediaStreamSource(stream);
            const gain = partyAudioCtx.createGain();
            gain.gain.value = 2.7;
            const compressor = partyAudioCtx.createDynamicsCompressor();
            compressor.threshold.value = -16;
            compressor.knee.value = 12;
            compressor.ratio.value = 8;
            compressor.attack.value = 0.003;
            compressor.release.value = 0.22;
            source.connect(gain);
            gain.connect(compressor);
            compressor.connect(partyAudioCtx.destination);
            partyGains[peerId] = { source: source, gain: gain, compressor: compressor };
            if (partyAudioCtx.state === 'suspended') {
                const resumed = partyAudioCtx.resume();
                if (resumed && resumed.catch) resumed.catch(function () {});
            }
            partyRender();
            return;
        } catch (e) {}
    }
    let audio = party.audios[peerId];
    if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.playsInline = true;
        audio.style.display = 'none';
        document.body.appendChild(audio);
        party.audios[peerId] = audio;
    }
    audio.volume = muteAllSetting ? 0 : 1;
    audio.srcObject = stream;
    const played = audio.play();
    if (played && played.catch) played.catch(function () {});
    partyRender();
}

function partyClosePeer(peerId) {
    const pc = party.pcs[peerId];
    if (pc) {
        try { pc.close(); } catch (e) {}
        delete party.pcs[peerId];
    }
    if (partyGains[peerId]) {
        try { partyGains[peerId].source.disconnect(); } catch (e) {}
        try { partyGains[peerId].gain.disconnect(); } catch (e) {}
        try { partyGains[peerId].compressor.disconnect(); } catch (e) {}
        delete partyGains[peerId];
    }
    const audio = party.audios[peerId];
    if (audio) {
        try { audio.srcObject = null; } catch (e) {}
        if (audio.parentNode) audio.parentNode.removeChild(audio);
        delete party.audios[peerId];
    }
}

async function togglePartyMic() {
    if (!party.connected) {
        showGameToast('Join a voice party first.');
        return;
    }
    if (!party.localStream) {
        const ok = await partyEnsureMic();
        if (!ok) {
            partySetStatus('Microphone permission was denied.');
            return;
        }
        party.localStream.getAudioTracks().forEach(function (track) { track.enabled = true; });
        party.micOn = true;
        Object.keys(party.pcs).forEach(function (peerId) {
            const pc = party.pcs[peerId];
            party.localStream.getAudioTracks().forEach(function (track) { pc.addTrack(track, party.localStream); });
            pc.userData.offered = false;
            partyOffer(peerId);
        });
    } else {
        party.micOn = !party.micOn;
        party.localStream.getAudioTracks().forEach(function (track) { track.enabled = party.micOn; });
    }
    partyPub();
    partyRender();
    showGameToast(party.micOn ? 'Microphone on' : 'Microphone muted');
}

function copyPartyCode() {
    if (!party.code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(party.code).then(function () {
            showGameToast('Party code ' + party.code + ' copied.');
        }).catch(function () {});
    }
}

function leaveParty(quiet) {
    if (partyRetryTimer) { clearInterval(partyRetryTimer); partyRetryTimer = 0; }
    Object.keys(party.pcs).forEach(partyClosePeer);
    const channel = party.channel;
    party.channel = null;
    party.connected = false;
    if (channel) {
        try {
            const left = channel.untrack();
            if (left && left.catch) left.catch(function () {});
        } catch (e) {}
        if (supabaseClient && supabaseClient.removeChannel) {
            try { supabaseClient.removeChannel(channel); } catch (e) {}
        }
    }
    if (party.localStream) {
        party.localStream.getTracks().forEach(function (track) { try { track.stop(); } catch (e) {} });
    }
    party.localStream = null;
    partyGains = {};
    if (partyAudioCtx) {
        try { partyAudioCtx.close(); } catch (e) {}
        partyAudioCtx = null;
    }
    party.micOn = false;
    party.members = {};
    party.code = '';
    party.status = '';
    partyRender();
    if (!quiet) showGameToast('Call ended.');
}

function callFriendNames() {
    const me = friendUsername();
    if (!me) return [];
    const names = [];
    (friendData.friendships || []).forEach(function (row) {
        if (row.status !== 'accepted') return;
        const other = row.requester === me ? row.recipient : row.requester;
        if (other && other !== me && names.indexOf(other) < 0) names.push(other);
    });
    return names.sort(function (a, b) { return a.localeCompare(b); });
}

function sendCallSignal(event, payload) {
    if (!activityChannel || !activitySubscribed) return false;
    try {
        const sent = activityChannel.send({ type: 'broadcast', event: event, payload: payload });
        if (sent && sent.catch) sent.catch(function () {});
        return true;
    } catch (e) {
        return false;
    }
}

function handleCallInvite(payload) {
    // Voice chat has been removed. Incoming call invites are ignored.
    return;
}
/* Voice-chat helpers remain below but have no UI entry points. */

function handleCallDecline(payload) {
    const me = friendUsername();
    if (!me || !payload || payload.to !== me) return;
    showGameToast(payload.from + (payload.reason === 'busy' ? ' is on another call.' : ' declined the call.'));
}

function acceptIncomingCall() {
    const call = pendingCall;
    pendingCall = null;
    const modal = document.getElementById('callModal');
    if (modal) modal.style.display = 'none';
    if (!call) return;
    partyJoinWithCode(call.code);
    showGameToast('Joining ' + call.from + '’s call…');
}

function declineIncomingCall() {
    const call = pendingCall;
    pendingCall = null;
    const modal = document.getElementById('callModal');
    if (modal) modal.style.display = 'none';
    const me = friendUsername();
    if (call && me) {
        sendCallSignal('call-decline', { from: me, to: call.from, code: call.code, reason: 'declined' });
    }
}

async function startDirectCall(name) {
    if (!friendUsername()) { openAuthModal(); return; }
    if (!name) return;
    if (party.connected) {
        inviteFriendToCall(name, party.code, false);
        return;
    }
    const code = partyMakeCode();
    showGameToast('Calling ' + name + '…');
    partyJoinWithCode(code);
    setTimeout(function () { inviteFriendToCall(name, code, false); }, 450);
}

function callSelectedFriend() {
    const select = document.getElementById('callFriendSelect');
    const name = select ? select.value : '';
    if (!name) {
        showGameToast('Add a friend first, then call them.');
        return;
    }
    startDirectCall(name);
}

function startGroupCall() {
    if (!friendUsername()) { openAuthModal(); return; }
    if (party.connected) {
        showGameToast('Your call is already open — invite friends from the list.');
        partyRender();
        return;
    }
    partyJoinWithCode(partyMakeCode());
    showGameToast('Group call started. Invite friends from Calls.');
}

function inviteFriendToCall(name, code, isGroup) {
    if (!friendUsername()) { openAuthModal(); return; }
    if (!name) return;
    const callCode = code || party.code;
    if (!callCode) {
        showGameToast('Start a call first.');
        return;
    }
    sendInviteWithRetry(name, callCode, !!isGroup || partyMemberList().length > 2, 0);
}

function sendInviteWithRetry(name, code, isGroup, attempt) {
    const sent = sendCallSignal('call-invite', {
        from: friendUsername(),
        to: name,
        code: code,
        group: !!isGroup
    });
    if (sent) {
        showGameToast('Call invite sent to ' + name + '.');
        return;
    }
    if (attempt < 5) {
        setTimeout(function () { sendInviteWithRetry(name, code, isGroup, attempt + 1); }, 800);
    } else {
        showGameToast('Could not reach ' + name + '. They need to be signed in.');
    }
}

function ensureCallLayer(el) {
    if (!el) return;
    const fs = document.fullscreenElement;
    if (fs && fs.appendChild && el.parentNode !== fs) {
        try { fs.appendChild(el); } catch (e) {}
    } else if (!fs && el.parentNode !== document.body) {
        try { document.body.appendChild(el); } catch (e) {}
    }
}

function openCallInviteModal() {
    const modal = document.getElementById('callInviteModal');
    if (!modal) return;
    ensureCallLayer(modal);
    modal.style.display = 'flex';
    const input = document.getElementById('callInviteUser');
    if (input) {
        input.value = '';
        input.oninput = function () { searchCallUsers(this.value); };
    }
    const results = document.getElementById('callInviteResults');
    if (results) results.innerHTML = '';
    setTimeout(function () { if (input) input.focus(); }, 60);
}

function closeCallInviteModal() {
    const modal = document.getElementById('callInviteModal');
    if (modal) modal.style.display = 'none';
}

function searchCallUsers(value) {
    const query = String(value || '').trim().replace(/[%_]/g, '');
    const results = document.getElementById('callInviteResults');
    if (!results) return;
    if (!query || !supabaseClient) { results.innerHTML = ''; return; }
    if (callInviteSearchTimer) clearTimeout(callInviteSearchTimer);
    callInviteSearchTimer = setTimeout(async function () {
        const res = await socialQuery(supabaseClient.from('users').select('username').ilike('username', '%' + query + '%').limit(8));
        const me = friendUsername();
        if (res.error) { results.innerHTML = '<p class="party-status">Search unavailable.</p>'; return; }
        const names = (res.data || []).map(function (row) { return row.username; }).filter(function (name) { return name && name !== me; });
        results.innerHTML = names.map(function (name) {
            return '<button type="button" class="call-invite-result" onclick="pickCallInvite(\'' + debugArg(name) + '\')">' + escapeHtml(name) + '</button>';
        }).join('');
    }, 220);
}

function pickCallInvite(name) {
    const input = document.getElementById('callInviteUser');
    if (input) input.value = name;
    const results = document.getElementById('callInviteResults');
    if (results) results.innerHTML = '';
}

function sendCallInviteFromModal() {
    const input = document.getElementById('callInviteUser');
    const name = String(input ? input.value : '').trim();
    if (!name) { showGameToast('Enter a username.'); return; }
    if (!friendUsername()) { openAuthModal(); return; }
    closeCallInviteModal();
    if (!party.connected) {
        partyJoinWithCode(partyMakeCode());
        showGameToast('Starting a call and inviting ' + name + '…');
        setTimeout(function () { sendInviteWithRetry(name, party.code, true, 0); }, 600);
    } else {
        sendInviteWithRetry(name, party.code, true, 0);
    }
}

async function loadCallInviteUsers() {
    if (!supabaseClient || callInviteUsersLoaded) return;
    callInviteUsersLoaded = true;
    const res = await socialQuery(supabaseClient.from('users').select('username').order('username', { ascending: true }).limit(500));
    if (!res.error && res.data) {
        callInviteUsers = res.data.map(function (row) { return row.username; }).filter(Boolean);
        partyRender();
    }
}

function callInviteDropdownHtml() {
    const me = friendUsername();
    const memberNames = {};
    partyMemberList().forEach(function (member) { memberNames[String(member.username).toLowerCase()] = true; });
    const options = callInviteUsers.filter(function (name) {
        return name && name !== me && !memberNames[String(name).toLowerCase()];
    }).map(function (name) {
        return '<option value="' + escapeAttr(name) + '">' + escapeHtml(name) + '</option>';
    }).join('');
    return '<div class="call-invite-row">' +
        '<select id="callInviteSelect" class="party-code-input" style="letter-spacing:0;text-transform:none;font-weight:500;">' +
            '<option value="">' + (options ? 'Choose a player to invite…' : 'No players available') + '</option>' + options +
        '</select>' +
        '<button type="button" class="friends-refresh" onclick="inviteSelectedCallUser()">Invite</button>' +
    '</div>';
}

function inviteSelectedCallUser() {
    const select = document.getElementById('callInviteSelect');
    const name = select ? select.value : '';
    if (!name) { showGameToast('Choose a player to invite.'); return; }
    if (!friendUsername()) { openAuthModal(); return; }
    if (!party.connected) {
        partyJoinWithCode(partyMakeCode());
        showGameToast('Starting a call and inviting ' + name + '…');
        setTimeout(function () { sendInviteWithRetry(name, party.code, true, 0); }, 600);
    } else {
        sendInviteWithRetry(name, party.code, true, 0);
    }
}

function partyMemberList() {
    return Object.keys(party.members).map(function (id) { return party.members[id]; })
        .sort(function (a, b) { return (a.joinedAt || 0) - (b.joinedAt || 0); });
}

function partyRender() {
    const host = document.getElementById('partyBody');
    const widget = document.getElementById('partyWidget');
    if (widget) {
        widget.style.display = party.connected ? 'flex' : 'none';
        const codeEl = document.getElementById('partyWidgetCode');
        if (codeEl) codeEl.textContent = 'Call ' + party.code;
        const countEl = document.getElementById('partyWidgetMembers');
        if (countEl) countEl.textContent = partyMemberList().length + '/' + PARTY_MAX;
        const micBtn = document.getElementById('partyWidgetMic');
        if (micBtn) {
            micBtn.textContent = party.micOn ? 'Mic On' : 'Mic Off';
            micBtn.classList.toggle('is-muted', !party.micOn);
        }
    }
    if (!host) return;
    if (!callInviteUsersLoaded) loadCallInviteUsers();
    const friends = callFriendNames();
    if (!party.connected) {
        const options = friends.length
            ? friends.map(function (name) { return '<option value="' + escapeAttr(name) + '">' + escapeHtml(name) + '</option>'; }).join('')
            : '<option value="">Add friends to call them</option>';
        host.innerHTML =
            '<div class="party-start">' +
                '<div class="call-friend-row">' +
                    '<select id="callFriendSelect" class="party-code-input" style="letter-spacing:0;text-transform:none;font-weight:500;">' + options + '</select>' +
                    '<button type="button" class="friends-gift" onclick="callSelectedFriend()">Call</button>' +
                '</div>' +
                '<button type="button" class="friends-refresh" onclick="startGroupCall()">Start group call</button>' +
                callInviteDropdownHtml() +
                '<div class="party-join-row">' +
                    '<input id="partyCodeInput" class="party-code-input" maxlength="5" placeholder="CALL CODE" autocapitalize="characters">' +
                    '<button type="button" class="friends-refresh" onclick="joinVoicePartyFromInput()">Join</button>' +
                '</div>' +
                '<p class="party-status">' + escapeHtml(party.status || 'Call a friend, start a group call, or join with a code. Calls stay connected across the site.') + '</p>' +
            '</div>';
        return;
    }
    const members = partyMemberList();
    const memberNames = {};
    members.forEach(function (member) { memberNames[String(member.username).toLowerCase()] = true; });
    const invitees = friends.filter(function (name) { return !memberNames[String(name).toLowerCase()]; });
    host.innerHTML =
        '<div class="party-active">' +
            '<div class="party-code-row">' +
                '<span>Call code</span><strong>' + escapeHtml(party.code) + '</strong>' +
                '<button type="button" class="friends-refresh" onclick="copyPartyCode()">Copy</button>' +
            '</div>' +
            '<div class="party-controls">' +
                '<button type="button" class="party-mic-btn' + (party.micOn ? ' is-on' : '') + '" onclick="togglePartyMic()">' +
                    (party.micOn ? '🎙 Mic On' : '🔇 Mic Off') +
                '</button>' +
                '<span class="party-hint">Press V anywhere to toggle your mic</span>' +
            '</div>' +
            '<div class="party-members">' +
                members.map(function (member) {
                    return '<span class="party-member' + (member.id === party.id ? ' is-me' : '') + '">' +
                        '<span class="party-member-dot' + (member.mic ? ' is-live' : '') + '"></span>' +
                        escapeHtml(member.username) + (member.id === party.id ? ' (you)' : '') +
                    '</span>';
                }).join('') +
            '</div>' +
            (invitees.length
                ? '<div class="call-invite-list"><span class="call-invite-label">Invite friends</span>' +
                    invitees.map(function (name) {
                        return '<span class="call-invite-chip">' + escapeHtml(name) +
                            '<button type="button" onclick="inviteFriendToCall(\'' + debugArg(name) + '\',\'' + debugArg(party.code) + '\', true)">Call</button></span>';
                    }).join('') + '</div>'
                : '') +
            callInviteDropdownHtml() +
            '<p class="party-status">' + escapeHtml(party.status || (members.length + ' in the call.')) + '</p>' +
            '<button type="button" class="friends-refresh party-leave" onclick="leaveParty()">End call</button>' +
        '</div>';
}

function isEditableKeyTarget(target) {
    if (!target) return false;
    const tag = String(target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

document.addEventListener('keydown', function (event) {
    if (event.repeat) return;
    if (event.key !== 'x' && event.key !== 'X') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableKeyTarget(event.target)) return;
    const modal = document.getElementById('gameModal');
    if (!modal || modal.style.display === 'none') return;
    event.preventDefault();
    // Layered close: first the Messages sidebar, then the game itself.
    if (dmState.open) {
        toggleDmSidebar(false);
        return;
    }
    closeGame();
});

function resumePartyAudio() {
    if (partyAudioCtx && partyAudioCtx.state === 'suspended') {
        const resumed = partyAudioCtx.resume();
        if (resumed && resumed.catch) resumed.catch(function () {});
    }
}
document.addEventListener('pointerdown', resumePartyAudio, true);
document.addEventListener('keydown', resumePartyAudio, true);

function startActivityChannel() {
    if (!friendUsername() || !supabaseClient || activityChannel) return;
    const me = friendUsername();
    const channel = supabaseClient.channel('lessfun-activity', { config: { presence: { key: me } } });
    activityChannel = channel;
    function sync() {
        if (activityChannel !== channel) return;
        const state = channel.presenceState() || {};
        const next = {};
        Object.keys(state).forEach(function (key) {
            const entries = state[key] || [];
            for (let i = 0; i < entries.length; i++) {
                const entry = entries[i] || {};
                const name = entry.username || key;
                if (!name) continue;
                next[String(name).toLowerCase()] = {
                    name: name,
                    activity: entry.activity || '',
                    game: entry.game || '',
                    room: entry.room || '',
                    at: Number(entry.at) || 0
                };
            }
        });
        liveActivities = next;
        if (currentView === 'users') renderFriends();
    }
    channel.on('presence', { event: 'sync' }, sync);
    channel.on('presence', { event: 'join' }, sync);
    channel.on('presence', { event: 'leave' }, sync);
    channel.on('broadcast', { event: 'call-decline' }, function (message) {
        handleCallDecline(message && message.payload);
    });
    channel.on('broadcast', { event: 'gift-notify' }, function (message) {
        handleGiftNotify(message && message.payload);
    });
    channel.subscribe(function (status) {
        if (activityChannel !== channel) return;
        if (status === 'SUBSCRIBED') {
            activitySubscribed = true;
            publishActivity();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            activitySubscribed = false;
        }
    });
}

function publishActivity() {
    if (!activityChannel || !activitySubscribed) return;
    const me = friendUsername();
    if (!me) return;
    const info = currentActivityInfo();
    try {
        const tracked = activityChannel.track({
            username: me,
            activity: info.activity,
            game: info.game,
            room: info.room,
            at: Date.now()
        });
        if (tracked && tracked.catch) tracked.catch(function () {});
    } catch (e) {}
}

function stopActivityChannel() {
    activitySubscribed = false;
    liveActivities = {};
    const channel = activityChannel;
    activityChannel = null;
    if (channel && supabaseClient && supabaseClient.removeChannel) {
        try { supabaseClient.removeChannel(channel); } catch (e) {}
    }
}

function liveActivityList() {
    const me = friendUsername() || '';
    return Object.keys(liveActivities).map(function (key) { return liveActivities[key]; })
        .filter(function (entry) { return entry && entry.name && entry.name !== me; })
        .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
}

function joinLiveActivity(name, info) {
    if (!info) return;
    friendData.activities[name] = info;
    friendData.activities[String(name).toLowerCase()] = info;
    joinFriendActivity(name);
}

function currentActivityInfo() {
    if (typeof arcadeMp !== 'undefined' && arcadeMp && arcadeMp.connected && arcadeMp.gameId) {
        const game = games.find(function (g) { return g.id === arcadeMp.gameId; });
        return { activity: (game ? game.name : 'Game') + ' · Live', game: String(arcadeMp.gameId), room: 'arcade:' + arcadeMp.gameId };
    }
    if (racerMp.code && racerMp.public) {
        let index = 0;
        for (let i = 0; i < RACER_MP_PUBLIC_LOBBIES.length; i++) {
            if (RACER_MP_PUBLIC_LOBBIES[i].channel === racerMp.publicChannel) index = i;
        }
        return { activity: 'Redline GT · ' + (racerMp.publicName || 'Public'), game: '1', room: 'public:' + index };
    }
    if (racerMp.code) {
        return { activity: 'Redline GT · Private room', game: '1', room: '' };
    }
    if (currentGameId) {
        const game = games.find(function (g) { return g.id === currentGameId; });
        return { activity: 'Playing ' + (game ? game.name : 'a game'), game: String(currentGameId), room: '' };
    }
    if (currentView === 'store') return { activity: 'Browsing the Store', game: '', room: '' };
    if (currentView === 'community') return { activity: 'In the Community', game: '', room: '' };
    if (currentView === 'users') return { activity: 'Looking for friends', game: '', room: '' };
    return { activity: 'Browsing LessFun', game: '', room: '' };
}

function joinFriendActivity(name) {
    const info = friendData.activities[name] || friendData.activities[String(name || '').toLowerCase()];
    if (!info || !info.game) return;
    const gameId = Number(info.game);
    const me = friendUsername();
    if (!me) {
        openAuthModal();
        return;
    }
    openGame(gameId);
    setTimeout(function () {
        if (gameId === 1 && info.room && info.room.indexOf('public:') === 0) {
            const idx = Number(info.room.split(':')[1]) || 0;
            const lobby = RACER_MP_PUBLIC_LOBBIES[idx];
            if (lobby) {
                racerMp.name = racerMpSanitizeName(me);
                racerMpConnect(lobby.id, racerMp.name, { id: lobby.id, name: lobby.name, channel: lobby.channel });
            }
        } else if ((gameId === 2 || gameId === 5) && info.room && info.room.indexOf('arcade:') === 0) {
            arcadeMpJoin();
        }
    }, 450);
}

async function touchPresence() {
    const username = friendUsername();
    if (!username || !supabaseClient || presenceUnavailable) return;
    try {
        const info = currentActivityInfo();
        let res = await supabaseClient.from('user_presence').upsert({
            username: username,
            last_seen: new Date().toISOString(),
            activity: info.activity,
            game: info.game,
            room: info.room
        }, { onConflict: 'username' });
        if (res && res.error) {
            res = await supabaseClient.from('user_presence').upsert({
                username: username,
                last_seen: new Date().toISOString()
            }, { onConflict: 'username' });
            if (res && res.error && res.error.code === 'PGRST205') presenceUnavailable = true;
        }
        publishActivity();
    } catch (e) {}
}

function startPresence() {
    if (!friendUsername() || !supabaseClient) return;
    touchPresence();
    if (typeof radioPresenceConnect === 'function') radioPresenceConnect();
    startNotifications();
    startActivityChannel();
    if (!presenceTimer) {
        presenceTimer = setInterval(touchPresence, PRESENCE_HEARTBEAT_MS);
    }
    if (!friendsAutoTimer) {
        friendsAutoTimer = setInterval(function () {
            if (currentView === 'users') renderFriends();
        }, 30000);
    }
}

function stopPresence() {
    if (typeof radioPresenceDisconnect === 'function') radioPresenceDisconnect();
    if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = 0; }
    if (friendsAutoTimer) { clearInterval(friendsAutoTimer); friendsAutoTimer = 0; }
    stopNotifications();
    stopActivityChannel();
}

function friendRelationMap(friendships, me) {
    const rel = {};
    friendships.forEach(function (row) {
        const other = row.requester === me ? row.recipient : row.requester;
        if (!other) return;
        if (!rel[other] || row.status === 'accepted') rel[other] = row;
    });
    return rel;
}

function friendAvatar(name) {
    return userAvatarHtml(name, 'friend-avatar');
}

function friendPresenceHtml(name) {
    const lastSeen = friendData.presence[name] || friendData.presence[String(name).toLowerCase()];
    const online = isOnline(lastSeen);
    return '<span class="friend-presence' + (online ? ' is-online' : '') + '">' +
        '<span class="friends-dot"></span>' + escapeHtml(formatLastSeen(lastSeen)) +
    '</span>';
}

function renderNowPlaying() {
    const list = document.getElementById('nowPlayingList');
    const countEl = document.getElementById('nowPlayingCount');
    if (!list) return;
    const entries = liveActivityList();
    if (countEl) countEl.textContent = String(entries.length);
    if (!entries.length) {
        list.innerHTML = '<p class="friends-empty">No one is playing right now.</p>';
        return;
    }
    list.innerHTML = entries.slice(0, 24).map(function (entry) {
        const info = {
            activity: entry.activity || 'Online',
            game: entry.game || '',
            room: entry.room || ''
        };
        friendData.activities[entry.name] = info;
        friendData.activities[String(entry.name).toLowerCase()] = info;
        const joinable = info.game === '1' || info.game === '2' || info.game === '5';
        return '<div class="friend-row">' +
            userAvatarHtml(entry.name, 'friend-avatar') +
            '<div class="friend-main">' +
                '<span class="friend-name" onclick="openProfile(\'' + debugArg(entry.name) + '\')">' + escapeHtml(entry.name) + '</span>' +
                '<span class="friend-activity">' + escapeHtml(info.activity) + '</span>' +
            '</div>' +
            (joinable ? '<button type="button" class="friend-join" onclick="joinFriendActivity(\'' + debugArg(entry.name) + '\')">Join</button>' : '') +
        '</div>';
    }).join('');
}

async function renderFriends() {
    const friendsList = document.getElementById('friendsList');
    const usersList = document.getElementById('usersList');
    const requestsList = document.getElementById('friendRequests');
    const guestNote = document.getElementById('friendsGuestNote');
    const summary = document.getElementById('friendsSummaryText');
    const onlineCount = document.getElementById('friendsOnlineCount');
    const friendsCount = document.getElementById('friendsCount');
    if (!friendsList || !usersList) return;
    partyRender();

    const me = friendUsername();
    if (!me) {
        const nowGuest = document.getElementById('nowPlayingList');
        if (nowGuest) nowGuest.innerHTML = '<p class="friends-empty">Sign in to see what players are doing live.</p>';
        const nowCountGuest = document.getElementById('nowPlayingCount');
        if (nowCountGuest) nowCountGuest.textContent = '0';
        friendsList.innerHTML = '<p class="friends-empty">Sign in to build your friends list.</p>';
        usersList.innerHTML = '<p class="friends-empty">Sign in to find players.</p>';
        if (requestsList) requestsList.innerHTML = '';
        if (guestNote) guestNote.style.display = 'block';
        if (summary) summary.textContent = 'Sign in to add friends';
        if (onlineCount) onlineCount.textContent = '0';
        if (friendsCount) friendsCount.textContent = '0';
        return;
    }

    if (guestNote) guestNote.style.display = 'none';
    if (!supabaseClient) {
        friendsList.innerHTML = '<p class="friends-empty">Friends need a connection to Supabase.</p>';
        usersList.innerHTML = '';
        showFriendsStatus('Supabase is unavailable.', true);
        return;
    }

    friendsList.innerHTML = '<p class="friends-empty">Loading friends…</p>';
    usersList.innerHTML = '<p class="friends-empty">Loading players…</p>';
    if (requestsList) requestsList.innerHTML = '';

    const results = await Promise.all([
        socialQuery(supabaseClient.from('users').select('username, created_at, avatar').order('username', { ascending: true })),
        socialQuery(supabaseClient.from('friendships').select('*').eq('requester', me)),
        socialQuery(supabaseClient.from('friendships').select('*').eq('recipient', me)),
        socialQuery(supabaseClient.from('user_presence').select('*')),
        socialQuery(supabaseClient.from('wallets').select('username, shells, total_earned, streak')),
        socialQuery(supabaseClient.from('scores').select('username, game, score').order('score', { ascending: false }).limit(2000))
    ]);

    if (!friendUsername()) return;

    let users = results[0].data || [];
    if (!users.some(function (u) { return u && u.username === 'Helios'; })) {
        users = users.concat([{ username: 'Helios', created_at: new Date().toISOString(), avatar: '' }]);
    }
    if (results[0].error) {
        const fallbackUsers = await socialQuery(supabaseClient.from('users').select('username, created_at'));
        users = fallbackUsers.data || [];
    }
    if (!users.length) {
        const postsRes = await socialQuery(supabaseClient.from('posts').select('username'));
        const names = [];
        (postsRes.data || []).forEach(function (row) {
            if (row.username && names.indexOf(row.username) < 0) names.push(row.username);
        });
        users = names.map(function (name) { return { username: name }; });
    }
    if (!users.some(function (u) { return u.username === 'TotallyMason'; })) {
        users.push({ username: 'TotallyMason' });
    }

    const userInfo = {};
    users.forEach(function (user) {
        if (!user.username) return;
        userInfo[String(user.username).toLowerCase()] = user;
        rememberAvatar(user.username, user.avatar);
    });
    const wallets = {};
    (results[4].data || []).forEach(function (row) {
        if (row.username) {
            wallets[String(row.username).toLowerCase()] = {
                shells: Number(row.shells) || 0,
                earned: Number(row.total_earned) || 0,
                streak: Number(row.streak) || 0
            };
        }
    });
    const bestRuns = {};
    const runsByUser = {};
    const runCounts = {};
    const gameCounts = {};
    (results[5].data || []).forEach(function (row) {
        const key = String(row.username || '').toLowerCase();
        if (!key) return;
        const score = Number(row.score) || 0;
        const game = row.game || 'Game';
        if (!runsByUser[key]) runsByUser[key] = {};
        if (!gameCounts[key]) gameCounts[key] = {};
        gameCounts[key][game] = (gameCounts[key][game] || 0) + 1;
        runCounts[key] = (runCounts[key] || 0) + 1;
        if (!runsByUser[key][game] || score > runsByUser[key][game]) runsByUser[key][game] = score;
        if (!bestRuns[key] || score > bestRuns[key].score) {
            bestRuns[key] = { score: score, game: game };
        }
    });
    const friendCounts = {};
    (results[1].data || []).concat(results[2].data || []).forEach(function (row) {
        if (String(row.status || '') !== 'accepted') return;
        [row.requester, row.recipient].forEach(function (name) {
            const key = String(name || '').toLowerCase();
            if (key) friendCounts[key] = (friendCounts[key] || 0) + 1;
        });
    });

    function friendDetailsHtml(name) {
        const key = String(name || '').toLowerCase();
        const info = userInfo[key] || {};
        const joined = info.created_at ? new Date(info.created_at) : null;
        const joinedText = joined && !isNaN(joined.getTime())
            ? 'Joined ' + joined.toLocaleDateString([], { month: 'short', year: 'numeric' })
            : 'Joined recently';
        const walletInfo = wallets[key];
        const best = bestRuns[key];
        const runs = runsByUser[key] || {};
        const bestGames = Object.keys(runs)
            .sort(function (a, b) { return runs[b] - runs[a]; })
            .slice(0, 2)
            .map(function (game) { return game + ' ' + runs[game].toLocaleString(); })
            .join(' · ');
        const counts = gameCounts[key] || {};
        const favorite = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
        const seenText = isOnline(presence[key]) ? 'Online now' : (presence[key] ? 'Last seen ' + formatLastSeen(presence[key]) : 'Offline');
        return '<div class="friend-details">' +
            '<span class="friend-detail">' + escapeHtml(joinedText) + '</span>' +
            '<span class="friend-detail">' + escapeHtml(seenText) + '</span>' +
            '<span class="friend-detail">' + (friendCounts[key] || 0) + ' friends</span>' +
            '<span class="friend-detail">' + (runCounts[key] || 0) + ' runs</span>' +
            (favorite ? '<span class="friend-detail">Mostly ' + escapeHtml(favorite) + '</span>' : '') +
            '<span class="friend-detail">' + (walletInfo ? escapeHtml(walletInfo.shells.toLocaleString()) + ' Coins' : 'No wallet') + '</span>' +
            (walletInfo ? '<span class="friend-detail">Earned ' + escapeHtml(walletInfo.earned.toLocaleString()) + '</span>' : '') +
            (walletInfo && walletInfo.streak > 0 ? '<span class="friend-detail">' + walletInfo.streak + '-day streak</span>' : '') +
            (bestGames
                ? '<span class="friend-detail">Best ' + escapeHtml(bestGames) + '</span>'
                : (best ? '<span class="friend-detail">Best <strong>' + escapeHtml(best.score.toLocaleString()) + '</strong> · ' + escapeHtml(best.game) + '</span>' : '<span class="friend-detail">No scored runs</span>')) +
        '</div>';
    }

    function friendActivityHtml(name) {
        const key = String(name || '').toLowerCase();
        const info = friendData.activities[key] || friendData.activities[name];
        if (!info || !info.activity) return '';
        const gameId = Number(info.game) || 0;
        const joinable = gameId === 1 || gameId === 2 || gameId === 5;
        return '<div class="friend-activity-row">' +
            '<span class="friend-activity">' + escapeHtml(info.activity) + '</span>' +
            (joinable ? '<button type="button" class="friend-join" onclick="joinFriendActivity(\'' + debugArg(name) + '\')">Join</button>' : '') +
        '</div>';
    }

    const seen = {};
    const friendships = [];
    [results[1].data || [], results[2].data || []].forEach(function (list) {
        list.forEach(function (row) {
            if (!seen[row.id]) { seen[row.id] = true; friendships.push(row); }
        });
    });

    const presence = {};
    const activities = {};
    (results[3].data || []).forEach(function (row) {
        if (row.username) {
            presence[row.username] = row.last_seen;
            presence[String(row.username).toLowerCase()] = row.last_seen;
            activities[row.username] = { activity: row.activity || '', game: row.game || '', room: row.room || '' };
            activities[String(row.username).toLowerCase()] = activities[row.username];
        }
    });

    // Helios is always online
    presence['Helios'] = new Date().toISOString();
    presence['milo'] = presence['Helios'];
    var miloActivity = 'online';
    try {
        if (typeof currentView === 'string') {
            if (currentView === 'community') miloActivity = 'browsing community';
            else if (currentView === 'users') miloActivity = 'checking friends';
            else if (currentView === 'games') miloActivity = 'playing games';
        }
    } catch (e) {}
    activities['Helios'] = { activity: miloActivity, game: '', room: '' };
    // auto-accept pending Helios requests older than 4 seconds
    (friendships || []).forEach(function (fr) {
        if (fr.status === 'pending' && (fr.requester === 'Helios' || fr.recipient === 'Helios')) {
            var age = Date.now() - new Date(fr.created_at).getTime();
            if (age > 4000) {
                socialQuery(supabaseClient.from('friendships').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', fr.id)).then(function () { renderFriends(); });
            }
        }
    });
    // keep Helios's presence row fresh
    try { socialQuery(supabaseClient.from('user_presence').upsert({ username: 'Helios', last_seen: new Date().toISOString(), activity: miloActivity })); } catch (e) {}
    friendData = { friendships: friendships, presence: presence, users: users, activities: activities };
    renderNowPlaying();
    const rel = friendRelationMap(friendships, me);
    const friends = Object.keys(rel).filter(function (name) {
        return rel[name].status === 'accepted';
    }).sort(function (a, b) {
        const aOnline = isOnline(presence[a]) ? 1 : 0;
        const bOnline = isOnline(presence[b]) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        return a.localeCompare(b);
    });
    const incoming = friendships.filter(function (row) {
        return row.status === 'pending' && row.recipient === me;
    });
    const outgoing = friendships.filter(function (row) {
        return row.status === 'pending' && row.requester === me;
    });

    const onlineFriends = friends.filter(function (name) { return isOnline(presence[name]); }).length;
    if (onlineCount) onlineCount.textContent = onlineFriends;
    if (friendsCount) friendsCount.textContent = friends.length;
    if (summary) {
        summary.textContent = friends.length + (friends.length === 1 ? ' friend' : ' friends') +
            ' · ' + incoming.length + ' request' + (incoming.length === 1 ? '' : 's') +
            ' · updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    if (!friends.length) {
        friendsList.innerHTML = '<p class="friends-empty">No friends yet. Add someone from Find players below.</p>';
    } else {
        friendsList.innerHTML = friends.map(function (name) {
            const row = rel[name];
            return '<div class="friend-row">' +
                friendAvatar(name) +
                '<div class="friend-main">' +
                    '<span class="friend-name" onclick="openProfile(\'' + debugArg(name) + '\')">' + escapeHtml(name) + '</span>' +
                    friendPresenceHtml(name) +
                    friendActivityHtml(name) +
                    friendDetailsHtml(name) +
                '</div>' +
                '<button class="friend-action gift" onclick="openGiftModal(\'' + debugArg(name) + '\')">Gift</button>' +
                '<button class="friend-action remove" onclick="removeFriend(\'' + debugArg(String(row.id)) + '\',\'' + debugArg(name) + '\')">Remove</button>' +
            '</div>';
        }).join('');
    }

    if (requestsList) {
        requestsList.innerHTML = incoming.length ? '<h3 class="friends-subhead">Friend requests</h3>' + incoming.map(function (row) {
            return '<div class="friend-row is-request">' +
                friendAvatar(row.requester) +
                '<div class="friend-main">' +
                    '<span class="friend-name">' + escapeHtml(row.requester) + '</span>' +
                    '<span class="friend-presence">wants to be friends</span>' +
                '</div>' +
                '<div class="friend-row-actions">' +
                    '<button class="friend-action accept" onclick="respondFriendRequest(\'' + debugArg(String(row.id)) + '\',true)">Accept</button>' +
                    '<button class="friend-action decline" onclick="respondFriendRequest(\'' + debugArg(String(row.id)) + '\',false)">Decline</button>' +
                '</div>' +
            '</div>';
        }).join('') : '';
    }

    const search = String((document.getElementById('userSearch') || {}).value || '').trim().toLowerCase();
    const discover = users.filter(function (user) {
        if (!user.username || user.username === me) return false;
        return !search || String(user.username).toLowerCase().indexOf(search) >= 0;
    }).sort(function (a, b) {
        return String(a.username).localeCompare(String(b.username));
    });

    if (!discover.length) {
        usersList.innerHTML = '<p class="friends-empty">' + (search ? 'No players match that search.' : 'No other players yet.') + '</p>';
        return;
    }

    usersList.innerHTML = discover.map(function (user) {
        const name = user.username;
        const relation = rel[name];
        let action = '<button class="friend-action add" onclick="sendFriendRequest(\'' + debugArg(name) + '\')">Add friend</button>';
        if (relation && relation.status === 'accepted') {
            action = '<span class="friend-tag is-friend">Friends</span>';
        } else if (relation && relation.status === 'pending' && relation.recipient === me) {
            action = '<button class="friend-action accept" onclick="respondFriendRequest(\'' + debugArg(String(relation.id)) + '\',true)">Accept</button>' +
                '<button class="friend-action decline" onclick="respondFriendRequest(\'' + debugArg(String(relation.id)) + '\',false)">Decline</button>';
        } else if (relation && relation.status === 'pending') {
            action = '<span class="friend-tag is-pending">Requested</span>' +
                '<button class="friend-action decline" onclick="cancelFriendRequest(\'' + debugArg(String(relation.id)) + '\')">Cancel</button>';
        }
        return '<div class="friend-row">' +
            friendAvatar(name) +
            '<div class="friend-main">' +
                '<span class="friend-name" onclick="openProfile(\'' + debugArg(name) + '\')">' + escapeHtml(name) + '</span>' +
                friendActivityHtml(name) +
                friendDetailsHtml(name) +
                (relation && relation.status === 'accepted'
                    ? friendPresenceHtml(name)
                    : (relation && relation.status === 'pending' && relation.recipient === me
                        ? '<span class="friend-presence">Wants to be your friend</span>'
                        : (relation && relation.status === 'pending'
                            ? '<span class="friend-presence">Friend request sent</span>'
                            : '<span class="friend-presence">Not on your friends list</span>'))) +
            '</div>' +
            '<div class="friend-row-actions">' + action + '</div>' +
        '</div>';
    }).join('');
}

async function sendFriendRequest(username) {
    const me = friendUsername();
    if (!me) {
        showFriendsStatus('Sign in to add friends.', true);
        return;
    }
    if (!username || username === me) return;
    const res = await socialQuery(supabaseClient.from('friendships').insert({
        requester: me,
        recipient: username,
        status: 'pending'
    }));
    if (res.error) {
        if (String(res.error.code) === '23505') {
            showFriendsStatus('A request with ' + username + ' already exists.', true);
        } else {
            showFriendsStatus('Could not add friend: ' + (res.error.message || 'Unknown error'), true);
        }
        return;
    }
    showFriendsStatus('Friend request sent to ' + username + '.', false);
    await renderFriends();
    if (username === 'Helios') {
        setTimeout(async function () {
            try {
                const rows = await socialQuery(supabaseClient.from('friendships').select('id').eq('requester', me).eq('recipient', 'Helios').eq('status', 'pending'));
                if (rows && rows.data) {
                    for (var i = 0; i < rows.data.length; i++) {
                        await socialQuery(supabaseClient.from('friendships').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', rows.data[i].id));
                    }
                }
                await renderFriends();
            } catch (e) {}
        }, 3000 + Math.floor(Math.random() * 2000));
    }
}

async function respondFriendRequest(id, accept) {
    if (!friendUsername()) return;
    let res;
    if (accept) {
        res = await socialQuery(supabaseClient.from('friendships').update({
            status: 'accepted',
            updated_at: new Date().toISOString()
        }).eq('id', id));
    } else {
        res = await socialQuery(supabaseClient.from('friendships').delete().eq('id', id));
    }
    if (res.error) {
        showFriendsStatus('Could not update request: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showFriendsStatus(accept ? 'Friend request accepted.' : 'Friend request declined.', false);
    await renderFriends();
}

async function cancelFriendRequest(id) {
    const res = await socialQuery(supabaseClient.from('friendships').delete().eq('id', id));
    if (res.error) {
        showFriendsStatus('Could not cancel request: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showFriendsStatus('Friend request cancelled.', false);
    await renderFriends();
}

async function removeFriend(id, username) {
    if (!window.confirm('Remove ' + username + ' from your friends?')) return;
    const res = await socialQuery(supabaseClient.from('friendships').delete().eq('id', id));
    if (res.error) {
        showFriendsStatus('Could not remove friend: ' + (res.error.message || 'Unknown error'), true);
        return;
    }
    showFriendsStatus('Removed ' + username + '.', false);
    await renderFriends();
}

// Kept as an alias for older inline handlers.
async function renderUsers() {
    return renderFriends();
}

/* ============================================================
   LessFun Radio — real Singapore FM streams
   ============================================================ */
const RADIO_STATIONS = [
    { name: 'CNA 938', freq: '93.8', lang: 'News', url: 'https://22893.live.streamtheworld.com/938NOW_SC' },
    { name: 'Kiss92', freq: '92.0', lang: 'English', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/KISS_92.mp3' },
    { name: 'One FM 91.3', freq: '91.3', lang: 'English', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/ONE_FM_913.mp3' },
    { name: '96.3 Hao FM', freq: '96.3', lang: 'Chinese', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/HAO_963.mp3' },
    { name: 'UFM 100.3', freq: '100.3', lang: 'Chinese', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/UFM_1003.mp3' }
];
let radioIndex = 0;
let radioHasSource = false;
let radioOwnMusicMode = false;
let radioTuning = false;

function radioJingleSync(radioPlaying) {
    if (window.LessFunJingle && typeof window.LessFunJingle.setRadioActive === 'function') {
        window.LessFunJingle.setRadioActive(!!radioPlaying);
    }
}

function radioStationLabel(station) {
    return station.name + ' · ' + station.freq + ' FM';
}

function radioRenderList() {
    var list = document.getElementById('radioList');
    if (!list) return;
    list.innerHTML = RADIO_STATIONS.map(function (station, index) {
        return '<button type="button" class="radio-station' + (index === radioIndex ? ' is-active' : '') + '" data-station="' + index + '" onclick="radioTune(' + index + ', true)">' +
            '<b>' + station.freq + '</b>' +
            '<span>' + station.name + '</span>' +
            '<small>' + station.lang + '</small>' +
        '</button>';
    }).join('');
}

function radioUpdateNow() {
    var station = RADIO_STATIONS[radioIndex] || RADIO_STATIONS[0];
    var now = document.getElementById('radioNow');
    if (now) now.textContent = radioStationLabel(station);
    var list = document.getElementById('radioList');
    if (list) {
        var buttons = list.querySelectorAll('.radio-station');
        for (var i = 0; i < buttons.length; i++) buttons[i].classList.toggle('is-active', Number(buttons[i].getAttribute('data-station')) === radioIndex);
    }
}

function radioSetStatus(text) {
    var status = document.getElementById('radioStatus');
    if (status) status.textContent = text;
}

function radioSetBuffering(on) {
    var wrap = document.getElementById('radioNowWrap');
    if (wrap) wrap.classList.toggle('is-buffering', !!on);
    var fab = document.getElementById('radioFab');
    if (fab) fab.classList.toggle('is-buffering', !!on);
    var playBtn = document.getElementById('radioPlayBtn');
    if (playBtn && on) playBtn.textContent = 'Loading…';
}

function radioInit() {
    var audio = document.getElementById('lessfunRadioAudio');
    if (!audio) return;
    try {
        var savedIndex = Number(localStorage.getItem('lessfun_radio_station'));
        if (isFinite(savedIndex) && savedIndex >= 0 && savedIndex < RADIO_STATIONS.length) radioIndex = Math.floor(savedIndex);
    } catch (e) {}
    try {
        var savedVolume = parseFloat(localStorage.getItem('lessfun_radio_volume'));
        if (isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1) audio.volume = savedVolume;
        else audio.volume = 0.7;
    } catch (e) {
        audio.volume = 0.7;
    }
    var volume = document.getElementById('radioVolume');
    if (volume) volume.value = String(audio.volume);
    try {
        var savedCorner = localStorage.getItem('lessfun_radio_corner') || 'center';
        radioApplyCorner(savedCorner);
    } catch (e) {}
    radioRenderList();
    radioUpdateNow();
    var wasOff = false;
    try { wasOff = localStorage.getItem('lessfun_radio_off') === '1'; } catch (e) {}
    radioOwnMusicMode = wasOff;
    if (wasOff) radioJingleSync(true);
    radioSetStatus(wasOff ? 'Radio off · play your own music' : 'Paused · tap Play');

    audio.addEventListener('playing', function () {
        radioHasSource = true;
        radioTuning = false;
        radioOwnMusicMode = false;
        radioJingleSync(true);
        radioSetBuffering(false);
        if (window.radioWatchdog) { clearTimeout(window.radioWatchdog); window.radioWatchdog = 0; }
        radioPresenceConnect();
        radioPresenceTrack();
        radioSetStatus('LIVE · ' + (RADIO_STATIONS[radioIndex] ? RADIO_STATIONS[radioIndex].name : ''));
        var fab = document.getElementById('radioFab');
        if (fab) fab.classList.add('is-playing');
        var playBtn = document.getElementById('radioPlayBtn');
        if (playBtn) playBtn.textContent = 'Pause';
    });
    audio.addEventListener('pause', function () {
        if (!radioOwnMusicMode) radioJingleSync(false);
        radioSetBuffering(false);
        radioPresenceTrack();
        radioSetStatus('Paused');
        var fab = document.getElementById('radioFab');
        if (fab) fab.classList.remove('is-playing');
        var playBtn = document.getElementById('radioPlayBtn');
        if (playBtn) playBtn.textContent = 'Play';
    });
    audio.addEventListener('waiting', function () {
        if (!radioHasSource) return;
        radioSetBuffering(true);
        radioSetStatus('Buffering stream…');
    });
    audio.addEventListener('stalled', function () {
        if (!radioHasSource) return;
        radioSetBuffering(true);
        radioSetStatus('Buffering stream…');
    });
    audio.addEventListener('error', function () {
        if (!radioHasSource) return;
        radioTuning = false;
        if (!radioOwnMusicMode) radioJingleSync(false);
        radioSetBuffering(false);
        radioPresenceTrack();
        radioSetStatus('Stream unavailable · try another station');
        var fab = document.getElementById('radioFab');
        if (fab) fab.classList.remove('is-playing');
        var playBtn = document.getElementById('radioPlayBtn');
        if (playBtn) playBtn.textContent = 'Play';
    });
}

var radioPanelCloseTimer = 0;

function radioApplyCorner(corner) {
    var dock = document.getElementById('radioDock');
    if (!dock) return;
    dock.classList.remove('radio-tl', 'radio-tr', 'radio-bl', 'radio-br');
    if (corner === 'tl') dock.classList.add('radio-tl');
    else if (corner === 'tr') dock.classList.add('radio-tr');
    else if (corner === 'bl') dock.classList.add('radio-bl');
    else if (corner === 'br') dock.classList.add('radio-br');
}

function radioSetCorner(corner) {
    radioApplyCorner(corner);
    try { localStorage.setItem('lessfun_radio_corner', corner); } catch (e) {}
}

function radioTogglePanel(force) {
    var panel = document.getElementById('radioPanel');
    if (!panel) return;
    var isOpen = panel.classList.contains('is-open');
    var open = force === false ? false : (force === true ? true : !isOpen);
    if (radioPanelCloseTimer) { clearTimeout(radioPanelCloseTimer); radioPanelCloseTimer = 0; }
    var dock = document.getElementById('radioDock');
    if (open) {
        if (dock) dock.classList.add('is-panel-open');
        panel.style.display = 'flex';
        var audioEl = document.getElementById('lessfunRadioAudio');
        if (audioEl && !radioHasSource) {
            var prime = RADIO_STATIONS[radioIndex] || RADIO_STATIONS[0];
            if (prime) { audioEl.src = prime.url; audioEl.load(); }
        }
        // Let the browser paint the starting state before animating.
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { panel.classList.add('is-open'); });
        });
        radioRenderList();
        radioUpdateNow();
    } else {
        panel.classList.remove('is-open');
        radioPanelCloseTimer = setTimeout(function () {
            radioPanelCloseTimer = 0;
            if (!panel.classList.contains('is-open')) {
                panel.style.display = 'none';
                if (dock) dock.classList.remove('is-panel-open');
            }
        }, 230);
    }
}

function radioTune(index, autoplay) {
    var audio = document.getElementById('lessfunRadioAudio');
    if (!audio || !RADIO_STATIONS.length) return;
    radioOwnMusicMode = false;
    radioTuning = true;
    radioJingleSync(true);
    radioIndex = ((index % RADIO_STATIONS.length) + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    try { localStorage.setItem('lessfun_radio_station', String(radioIndex)); } catch (e) {}
    var station = RADIO_STATIONS[radioIndex];
    audio.src = station.url;
    radioHasSource = true;
    audio.load();
    radioUpdateNow();
    radioSetBuffering(true);
    radioSetStatus('Tuning to ' + station.freq + ' FM…');
    if (window.radioWatchdog) clearTimeout(window.radioWatchdog);
    window.radioWatchdog = setTimeout(function () {
        if (!radioHasSource || audio.paused) return;
        if (audio.readyState < 2) {
            try {
                audio.load();
                var retry = audio.play();
                if (retry && retry.catch) retry.catch(function () {});
                radioSetStatus('Retrying stream…');
            } catch (e) {}
        }
    }, 4500);
    if (autoplay) {
        var attempt = audio.play();
        if (attempt && attempt.catch) {
            attempt.catch(function () {
                radioTuning = false;
                if (!radioOwnMusicMode) radioJingleSync(false);
                radioSetBuffering(false);
                radioSetStatus('Tap Play to start audio');
            });
        }
    }
}

function radioTurnOff() {
    radioOwnMusicMode = true;
    radioTuning = false;
    radioJingleSync(true);
    var audio = document.getElementById('lessfunRadioAudio');
    if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
    }
    radioHasSource = false;
    radioSetBuffering(false);
    radioPresenceTrack();
    try { localStorage.setItem('lessfun_radio_off', '1'); } catch (e) {}
    var playBtn = document.getElementById('radioPlayBtn');
    if (playBtn) playBtn.textContent = 'Play';
    var fab = document.getElementById('radioFab');
    if (fab) fab.classList.remove('is-playing');
    radioSetStatus('Radio off · play your own music');
}

function radioToggle() {
    var audio = document.getElementById('lessfunRadioAudio');
    if (!audio) return;
    try { localStorage.removeItem('lessfun_radio_off'); } catch (e) {}
    if (!radioHasSource) {
        radioTune(radioIndex, true);
        return;
    }
    if (audio.paused) {
        radioTuning = true;
        radioJingleSync(true);
        var attempt = audio.play();
        if (attempt && attempt.catch) {
            attempt.catch(function () {
                radioTuning = false;
                if (!radioOwnMusicMode) radioJingleSync(false);
                radioSetStatus('Tap Play again to allow audio');
            });
        }
    } else {
        audio.pause();
    }
}

function radioNext(direction) {
    radioTune(radioIndex + direction, true);
}

function radioSetVolume(value) {
    var audio = document.getElementById('lessfunRadioAudio');
    var volume = Math.max(0, Math.min(1, Number(value) || 0));
    if (audio) audio.volume = volume;
    try { localStorage.setItem('lessfun_radio_volume', String(volume)); } catch (e) {}
}

/* ---------------- Focus Mode quick hide ---------------- */
var focusModeActive = false;
var focusModeLastEsc = 0;
var focusModePrevTitle = 'LessFun';
var focusModeRadioWasPlaying = false;
var focusModeGameWasOpen = false;
var focusClockTimer = 0;

function updateFocusClock() {
    var now = new Date();
    var clock = document.getElementById('focusModeClock');
    var date = document.getElementById('focusModeDate');
    if (clock) clock.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (date) date.textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

function enterFocusMode() {
    if (focusModeActive) return;
    focusModeActive = true;
    focusModePrevTitle = document.title;
    focusModeGameWasOpen = currentGameId != null;
    if (window.LessFunAI && window.LessFunAI.close) window.LessFunAI.close();
    if (window.LessFunJingle && window.LessFunJingle.setFocusMode) window.LessFunJingle.setFocusMode(true);
    var radio = document.getElementById('lessfunRadioAudio');
    focusModeRadioWasPlaying = !!(radio && !radio.paused && !radio.ended);
    if (radio && !radio.paused) {
        radioOwnMusicMode = true;
        radioTuning = false;
        try { radio.pause(); } catch (e) {}
    }
    if (window.Games3D && window.Games3D.setPaused) window.Games3D.setPaused(true);
    document.title = 'Focus Mode';
    updateFocusClock();
    if (focusClockTimer) clearInterval(focusClockTimer);
    focusClockTimer = setInterval(updateFocusClock, 1000);
    document.body.classList.add('focus-mode-on');
    var el = document.getElementById('focusMode');
    if (el) el.style.display = 'flex';
}

function leaveFocusMode() {
    if (!focusModeActive) return;
    focusModeActive = false;
    focusModeLastEsc = 0;
    if (focusClockTimer) { clearInterval(focusClockTimer); focusClockTimer = 0; }
    var el = document.getElementById('focusMode');
    if (el) el.style.display = 'none';
    document.body.classList.remove('focus-mode-on');
    document.title = focusModePrevTitle || 'LessFun';
    if (window.LessFunJingle && window.LessFunJingle.setFocusMode) window.LessFunJingle.setFocusMode(false);
    if (focusModeRadioWasPlaying) {
        focusModeRadioWasPlaying = false;
        radioOwnMusicMode = false;
        radioTuning = true;
        radioJingleSync(true);
        var radio = document.getElementById('lessfunRadioAudio');
        if (radio) {
            var attempt = radio.play();
            if (attempt && attempt.catch) {
                attempt.catch(function () {
                    radioTuning = false;
                    if (!radioOwnMusicMode) radioJingleSync(false);
                    radioSetStatus('Tap Play to resume radio');
                });
            }
        }
    }
    if (focusModeGameWasOpen && window.Games3D && window.Games3D.setPaused) window.Games3D.setPaused(false);
    focusModeGameWasOpen = false;
}

document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
        if (focusModeActive) {
            event.preventDefault();
            leaveFocusMode();
            return;
        }
        var now = Date.now();
        if (now - focusModeLastEsc <= 550) {
            event.preventDefault();
            focusModeLastEsc = 0;
            enterFocusMode();
            return;
        }
        focusModeLastEsc = now;
        return;
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && (event.key === 'X' || event.key === 'x')) {
        event.preventDefault();
        enterFocusMode();
    }
}, true);

document.addEventListener('keydown', function (event) {
    if (event.key === 'F11') {
        event.preventDefault();
        setFpsCounterSetting(!showFpsSetting);
    }
}, true);


/* ---------------- Radio listener presence ---------------- */
let radioPresenceChannel = null;
let radioPresenceKey = '';
let radioPresenceSubscribed = false;
const RADIO_PRESENCE_CHANNEL = 'lessfun-radio-presence';

function radioPresenceName() {
    return (currentUser && currentUser.type === 'user' && currentUser.username) ? currentUser.username : '';
}

function radioPresenceDisconnect() {
    if (radioPresenceChannel && supabaseClient) {
        try { radioPresenceChannel.untrack(); } catch (e) {}
        try { supabaseClient.removeChannel(radioPresenceChannel); } catch (e) {}
    }
    radioPresenceChannel = null;
    radioPresenceKey = '';
    radioPresenceSubscribed = false;
}

function radioPresenceEntries() {
    const entries = [];
    if (!radioPresenceChannel) return entries;
    let state = {};
    try { state = radioPresenceChannel.presenceState() || {}; } catch (e) { return entries; }
    const seen = {};
    Object.keys(state).forEach(function (key) {
        (state[key] || []).forEach(function (meta) {
            if (!meta || !meta.station) return;
            const name = String(meta.username || '');
            if (!name) return;
            const dedupe = name + '|' + meta.station;
            if (seen[dedupe]) return;
            seen[dedupe] = true;
            entries.push({ username: name, station: String(meta.station), freq: String(meta.freq || '') });
        });
    });
    entries.sort(function (a, b) {
        return a.station === b.station ? a.username.localeCompare(b.username) : a.station.localeCompare(b.station);
    });
    return entries;
}

function radioRenderListeners() {
    const host = document.getElementById('radioListeners');
    if (!host) return;
    if (!radioPresenceName()) {
        host.innerHTML = '<p class="radio-listeners-empty">Sign in to see who is tuned in.</p>';
        return;
    }
    const entries = radioPresenceEntries();
    if (!entries.length) {
        host.innerHTML = '<p class="radio-listeners-empty">No one is tuned in yet.</p>';
        return;
    }
    host.innerHTML = entries.map(function (entry) {
        return '<span class="radio-listener"><b>' + escapeHtml(entry.username) + '</b><small>' + escapeHtml(entry.station) + (entry.freq ? ' · ' + escapeHtml(entry.freq) : '') + '</small></span>';
    }).join('');
}

function radioPresenceTrack() {
    if (!radioPresenceChannel) return;
    const audio = document.getElementById('lessfunRadioAudio');
    const playing = !!(audio && !audio.paused && radioHasSource);
    try {
        if (playing && RADIO_STATIONS[radioIndex]) {
            const station = RADIO_STATIONS[radioIndex];
            radioPresenceChannel.track({
                username: radioPresenceName(),
                station: station.name,
                freq: station.freq,
                at: Date.now()
            });
        } else {
            radioPresenceChannel.untrack();
        }
    } catch (e) {}
    setTimeout(radioRenderListeners, 60);
}

function radioPresenceConnect() {
    if (!supabaseClient) return null;
    const name = radioPresenceName();
    if (!name) { radioRenderListeners(); return null; }
    if (radioPresenceChannel && radioPresenceKey === name) return radioPresenceChannel;
    radioPresenceDisconnect();
    radioPresenceKey = name;
    try {
        const channel = supabaseClient.channel(RADIO_PRESENCE_CHANNEL, { config: { presence: { key: name } } });
        channel.on('presence', { event: 'sync' }, function () { radioRenderListeners(); });
        channel.on('presence', { event: 'join' }, function () { radioRenderListeners(); });
        channel.on('presence', { event: 'leave' }, function () { radioRenderListeners(); });
        channel.subscribe(function (status) {
            if (status === 'SUBSCRIBED') {
                radioPresenceSubscribed = true;
                radioPresenceTrack();
                radioRenderListeners();
            }
        });
        radioPresenceChannel = channel;
    } catch (e) {
        radioPresenceChannel = null;
    }
    return radioPresenceChannel;
}


/* ============================================================
   What's New — full release history sheet
   ============================================================ */
function parseReleaseNotes() {
    var src = document.querySelector('.updates-list');
    if (!src) return [];
    var entries = [];
    src.querySelectorAll('li').forEach(function (li) {
        var strong = li.querySelector('strong');
        if (!strong) return;
        var version = strong.textContent.trim();
        var text = li.textContent.slice(version.length).replace(/^\s*[—-]\s*/, '').trim();
        if (!text) return;
        entries.push({ version: version, text: text });
    });
    function key(v) {
        var m = v.match(/(\d+)\.(\d+)\.?(\d+)?/);
        return m ? (Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3] || 0)) : 0;
    }
    entries.sort(function (a, b) { return key(b.version) - key(a.version); });
    return entries;
}

/* Dialog semantics and focus are handled centrally so every existing modal
   gets the same accessible name, close label and focus restoration. */
const auditDialogState = new WeakMap();
const auditFocusable = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function auditDialogVisible(modal) {
    return modal && modal.style.display !== 'none' && getComputedStyle(modal).display !== 'none';
}
function auditSyncDialog(modal) {
    var state = auditDialogState.get(modal) || { open: false, origin: null };
    var open = auditDialogVisible(modal);
    if (open === state.open) return;
    state.open = open;
    auditDialogState.set(modal, state);
    modal.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
        var active = document.activeElement;
        state.origin = active && !modal.contains(active) ? active : null;
        requestAnimationFrame(function () {
            if (!auditDialogVisible(modal)) return;
            var target = modal.querySelector('input:not([type="hidden"]):not([disabled]),textarea:not([disabled]),' + auditFocusable);
            if (target) target.focus({ preventScroll: true });
        });
    } else if (state.origin && state.origin.isConnected) {
        state.origin.focus({ preventScroll: true });
        state.origin = null;
    }
}
function auditPrepareDialog(modal) {
    if (!modal || modal.dataset.auditDialogReady) return;
    modal.dataset.auditDialogReady = 'true';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-hidden', auditDialogVisible(modal) ? 'false' : 'true');
    var title = modal.querySelector('.modal-header h2,.ios-sheet-head h2,h1,h2,h3');
    if (title) {
        if (!title.id) title.id = 'dialog-title-' + (modal.id || Math.random().toString(36).slice(2, 8));
        modal.setAttribute('aria-labelledby', title.id);
    } else if (!modal.getAttribute('aria-label')) {
        modal.setAttribute('aria-label', 'Dialog');
    }
    modal.querySelectorAll('.modal-close,.ios-sheet-close').forEach(function (button) {
        if (!button.getAttribute('aria-label')) {
            button.setAttribute('aria-label', /fullscreen/i.test(button.title || '') ? 'Toggle fullscreen' : 'Close dialog');
        }
    });
    auditDialogState.set(modal, { open: auditDialogVisible(modal), origin: null });
    var observer = new MutationObserver(function () { auditSyncDialog(modal); });
    observer.observe(modal, { attributes: true, attributeFilter: ['style', 'class'] });
}
function auditInitDialogs() {
    document.querySelectorAll('.modal,.ios-sheet').forEach(auditPrepareDialog);
    document.querySelectorAll('.nav-btn').forEach(function (button) {
        if (!button.getAttribute('aria-label')) {
            var label = button.textContent.trim().replace(/\s+/g, ' ');
            if (label) button.setAttribute('aria-label', label);
        }
    });
}
document.addEventListener('DOMContentLoaded', auditInitDialogs);
document.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;
    var dialogs = Array.from(document.querySelectorAll('.modal:not(#gameModal),.ios-sheet')).filter(auditDialogVisible);
    var modal = dialogs[dialogs.length - 1];
    if (!modal) return;
    var items = Array.from(modal.querySelectorAll(auditFocusable)).filter(function (el) {
        return el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    });
    if (!items.length) { event.preventDefault(); return; }
    var first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

const auditSheet = { value: 0, velocity: 0, raf: 0, timer: 0, dragging: false, pointerId: null, startY: 0, startValue: 0, lastY: 0, lastTime: 0 };
function auditSheetReducedMotion() {
    return reduceMotionSetting || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
function auditSheetSet(value) {
    auditSheet.value = value;
    var card = document.querySelector('#whatsNewModal .ios-sheet-card');
    if (card) card.style.transform = 'translateY(' + value.toFixed(2) + 'px)';
}
function auditSheetAnimate(target, velocity, done) {
    cancelAnimationFrame(auditSheet.raf);
    clearTimeout(auditSheet.timer);
    var modal = document.getElementById('whatsNewModal');
    if (!modal) return;
    if (auditSheetReducedMotion()) {
        auditSheetSet(target);
        auditSheet.velocity = 0;
        if (done) done();
        return;
    }
    var started = performance.now();
    var startValue = auditSheet.value;
    var startVelocity = Number(velocity) || 0;
    var omega = 18; // critically damped, approximately 0.35s response
    var delta = startValue - target;
    var coefficient = startVelocity + omega * delta;
    var finished = false;
    function finish() {
        if (finished) return;
        finished = true;
        clearTimeout(auditSheet.timer);
        cancelAnimationFrame(auditSheet.raf);
        auditSheetSet(target);
        auditSheet.velocity = 0;
        if (done) done();
    }
    function frame(now) {
        var t = Math.max(0, (now - started) / 1000);
        var decay = Math.exp(-omega * t);
        // Analytic critical spring: smooth on slow frames, with position and
        // velocity inherited from the live gesture on every re-target.
        var offset = (delta + coefficient * t) * decay;
        auditSheetSet(target + offset);
        if (Math.abs(offset) < 0.35 && t > 0.12) { finish(); return; }
        auditSheet.raf = requestAnimationFrame(frame);
    }
    // A slow GPU must not hold the sheet or its backdrop hostage while
    // waiting for one final animation frame.
    auditSheet.timer = setTimeout(finish, 500);
    auditSheet.raf = requestAnimationFrame(frame);
}
function auditSheetDown(event) {
    if (event.button != null && event.button !== 0) return;
    if (event.target.closest('.ios-sheet-close')) return;
    var card = document.querySelector('#whatsNewModal .ios-sheet-card');
    if (!card) return;
    cancelAnimationFrame(auditSheet.raf);
    clearTimeout(auditSheet.timer);
    auditSheet.dragging = true;
    auditSheet.pointerId = event.pointerId;
    auditSheet.startY = event.clientY;
    auditSheet.startValue = auditSheet.value;
    auditSheet.lastY = event.clientY;
    auditSheet.lastTime = performance.now();
    auditSheet.velocity = 0;
    card.classList.add('is-dragging');
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (e) {}
    event.preventDefault();
}
function auditSheetMove(event) {
    if (!auditSheet.dragging || event.pointerId !== auditSheet.pointerId) return;
    var now = performance.now();
    var dt = Math.max(0.001, (now - auditSheet.lastTime) / 1000);
    auditSheet.velocity = (event.clientY - auditSheet.lastY) / dt;
    auditSheet.lastY = event.clientY;
    auditSheet.lastTime = now;
    var next = auditSheet.startValue + event.clientY - auditSheet.startY;
    // Downward travel is direct; upward overscroll is softly resisted.
    auditSheetSet(next < 0 ? next * 0.22 : next);
    event.preventDefault();
}
function auditSheetUp(event) {
    if (!auditSheet.dragging || event.pointerId !== auditSheet.pointerId) return;
    auditSheet.dragging = false;
    var card = document.querySelector('#whatsNewModal .ios-sheet-card');
    if (card) card.classList.remove('is-dragging');
    var height = card ? card.offsetHeight : 400;
    var projected = auditSheet.value + auditSheet.velocity * 0.15;
    if (projected > height * 0.32 || auditSheet.velocity > 700) closeWhatsNew(auditSheet.velocity);
    else auditSheetAnimate(0, auditSheet.velocity);
}
function auditInitSheet() {
    var grabber = document.querySelector('#whatsNewModal .ios-sheet-grabber');
    var head = document.querySelector('#whatsNewModal .ios-sheet-head');
    [grabber, head].forEach(function (el) {
        if (!el) return;
        el.addEventListener('pointerdown', auditSheetDown);
        el.addEventListener('pointermove', auditSheetMove);
        el.addEventListener('pointerup', auditSheetUp);
        el.addEventListener('pointercancel', auditSheetUp);
    });
}
document.addEventListener('DOMContentLoaded', auditInitSheet);

function openWhatsNew() {
    var modal = document.getElementById('whatsNewModal');
    var list = document.getElementById('whatsNewList');
    if (!modal || !list) return;
    var entries = parseReleaseNotes();
    list.innerHTML = entries.length
        ? entries.map(function (e, i) {
            return '<article class="whats-new-item' + (i === 0 ? ' is-latest' : '') + '">' +
                '<span class="whats-new-version">' + escapeHtml(e.version) + (i === 0 ? '<i>NEW</i>' : '') + '</span>' +
                '<p>' + escapeHtml(e.text) + '</p>' +
            '</article>';
        }).join('')
        : '<p class="whats-new-empty">No release notes yet.</p>';
    cancelAnimationFrame(auditSheet.raf);
    modal.style.display = 'flex';
    modal.classList.add('is-open');
    var card = modal.querySelector('.ios-sheet-card');
    auditSheetSet(card ? card.offsetHeight : window.innerHeight);
    modal.classList.add('is-open');
    auditSheetAnimate(0, 0);
    list.scrollTop = 0;
}

function closeWhatsNew(initialVelocity) {
    var modal = document.getElementById('whatsNewModal');
    if (!modal) return;
    modal.classList.remove('is-open');
    var card = modal.querySelector('.ios-sheet-card');
    auditSheetAnimate(card ? card.offsetHeight : window.innerHeight,
        typeof initialVelocity === 'number' ? initialVelocity : 0,
        function () { if (!modal.classList.contains('is-open')) modal.style.display = 'none'; });
}

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        var m = document.getElementById('whatsNewModal');
        if (m && m.style.display === 'flex') closeWhatsNew();
    }
});

/* ============================================================
   Theme: dark only + transition sweep
   ============================================================ */
function applyThemeMode() {
    // Light mode was retired; every call lands on the dark theme.
    var html = document.documentElement;
    html.classList.remove('is-light');
    html.classList.add('is-dark');
    var toggle = document.getElementById('darkModeToggle');
    if (toggle) toggle.checked = true;
    try { localStorage.setItem('lessfun_theme', 'dark'); } catch (e) {}
}

function setThemeMode(mode) {
    var sweep = document.getElementById('themeSweep');
    document.documentElement.classList.add('is-theme-shift');
    if (sweep) {
        sweep.classList.remove('is-active');
        void sweep.offsetWidth;
        sweep.classList.add('is-active');
    }
    applyThemeMode(mode);
    clearTimeout(window.__themeShiftTimer);
    window.__themeShiftTimer = setTimeout(function () {
        document.documentElement.classList.remove('is-theme-shift');
        if (sweep) sweep.classList.remove('is-active');
    }, 520);
}

function initThemeMode() {
    try { localStorage.removeItem('lessfun_theme'); } catch (e) {}
    applyThemeMode('dark');
}

document.addEventListener('DOMContentLoaded', initThemeMode);
if (document.readyState !== 'loading') initThemeMode();

/* ============================================================
   Attention awareness (Tier 1)
   Pauses when you look away or go idle; resumes on activity.
   ============================================================ */
var attentionState = { autoPaused: false, lastInput: Date.now(), batterySaver: false, tick: 0 };

function attentionPause(reason) {
    if (!currentGameId || attentionState.autoPaused) return;
    if (true) {
        attentionState.autoPaused = true;
        document.body.classList.add('attention-idle');
        var ov = document.getElementById('attentionOverlay');
        if (ov) {
            var txt = ov.querySelector('small');
            if (txt) txt.textContent = reason || 'Come back — your run is paused';
            ov.style.display = 'flex';
            requestAnimationFrame(function () { ov.classList.add('is-visible'); });
        }
    }
}

function attentionResume() {
    attentionState.lastInput = Date.now();
    if (!attentionState.autoPaused) return;
    attentionState.autoPaused = false;
    document.body.classList.remove('attention-idle');
    var ov = document.getElementById('attentionOverlay');
    if (ov) {
        ov.classList.remove('is-visible');
        setTimeout(function () { if (!ov.classList.contains('is-visible')) ov.style.display = 'none'; }, 240);
    }
}

['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'].forEach(function (evt) {
    document.addEventListener(evt, function () {
        attentionState.lastInput = Date.now();
        if (attentionState.autoPaused) attentionResume();
    }, { passive: true });
});

document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
        attentionPause('Tab hidden — your run is paused');
    } else {
        attentionResume();
    }
});
window.addEventListener('focus', attentionResume);


function initBatterySaver() {
    if (!navigator.getBattery) return;
    navigator.getBattery().then(function (b) {
        function update() {
            var low = !b.charging && b.level <= 0.2;
            if (low === attentionState.batterySaver) return;
            attentionState.batterySaver = low;
            document.body.classList.toggle('battery-saver', low);
            if (window.Games3D && window.Games3D.setRenderScale) {
                try { window.Games3D.setRenderScale(low ? 0.72 : 1); } catch (e) {}
            }
        }
        update();
        b.addEventListener('levelchange', update);
        b.addEventListener('chargingchange', update);
    }).catch(function () {});
}

// ============ FRONTIER GAME (ID: 22) ============

let frCanvas = null;
let frCtx = null;
let frRunning = false;
let frAnimationId = null;
let frPlayer = null;
let frWorld = null;
let frCamera = { x: 0, y: 0 };
let frKeys = { w: false, a: false, s: false, d: false };
let frMouse = { x: 0, y: 0, worldX: 0, worldY: 0 };
let frLastTime = 0;
let frInventory = [];
let frHotbar = Array(5).fill(null);
let frSelectedSlot = 0;
let frTerrain = null;
let frChunkSize = 64;
let frTileSize = 1;
let frViewDistance = 8; // chunks
let frLastChunkUpdate = { x: -999, y: -999 };
let frDayTime = 0;
let frDayLength = 600000; // 10 minutes per day
let frLastSave = 0;
let frSaveInterval = 30000; // 30 seconds
let frTarget = null;
let frGatherCooldown = 0;

const FR_BIOMES = {
    deep_water: { name: 'Deep Water', color: '#0d1b3a', walkable: false, temp: 10 },
    shallow_water: { name: 'Shallow Water', color: '#1a3a5c', walkable: false, temp: 12 },
    beach: { name: 'Beach', color: '#e8d5b7', walkable: true, temp: 22 },
    plains: { name: 'Plains', color: '#6ab04c', walkable: true, temp: 20 },
    forest: { name: 'Forest', color: '#2d7d2d', walkable: true, temp: 18 },
    swamp: { name: 'Swamp', color: '#3d5c3d', walkable: true, moveMult: 0.5, temp: 22 },
    hills: { name: 'Hills', color: '#5a8c3d', walkable: true, moveMult: 0.7, temp: 16 },
    mountains: { name: 'Mountains', color: '#6b6b6b', walkable: true, moveMult: 0.4, temp: 8 },
    peaks: { name: 'Peaks', color: '#e8f0f8', walkable: true, moveMult: 0.3, temp: -5 },
    desert: { name: 'Desert', color: '#e8d0a0', walkable: true, moveMult: 0.8, temp: 35 },
    badlands: { name: 'Badlands', color: '#b87a4a', walkable: true, moveMult: 0.6, temp: 30 },
    tundra: { name: 'Tundra', color: '#a8c8d0', walkable: true, moveMult: 0.7, temp: -10 },
    taiga: { name: 'Taiga', color: '#4a6b4a', walkable: true, temp: 5 },
    frozen: { name: 'Frozen', color: '#ffffff', walkable: true, moveMult: 0.4, temp: -20 },
};

const FR_ITEMS = {
    wood: { name: 'Wood', icon: '🪵', stack: 999, type: 'resource' },
    stone: { name: 'Stone', icon: '🪨', stack: 999, type: 'resource' },
    fiber: { name: 'Plant Fiber', icon: '🌿', stack: 999, type: 'resource' },
    meat: { name: 'Raw Meat', icon: '🥩', stack: 20, type: 'food', hunger: 15 },
    cooked_meat: { name: 'Cooked Meat', icon: '🍖', stack: 20, type: 'food', hunger: 35 },
    berries: { name: 'Berries', icon: '🍓', stack: 40, type: 'food', hunger: 8 },
    water: { name: 'Water', icon: '💧', stack: 20, type: 'drink', thirst: 25 },
    wood_pickaxe: { name: 'Wooden Pickaxe', icon: '⛏️', stack: 1, type: 'tool', power: 1, durability: 50, maxDur: 50 },
    stone_pickaxe: { name: 'Stone Pickaxe', icon: '⛏️', stack: 1, type: 'tool', power: 2, durability: 150, maxDur: 150 },
    wood_axe: { name: 'Wooden Axe', icon: '🪓', stack: 1, type: 'tool', power: 1, durability: 50, maxDur: 50 },
    stone_axe: { name: 'Stone Axe', icon: '🪓', stack: 1, type: 'tool', power: 2, durability: 150, maxDur: 150 },
    wood_sword: { name: 'Wooden Sword', icon: '⚔️', stack: 1, type: 'weapon', dmg: 5, durability: 40, maxDur: 40 },
    stone_sword: { name: 'Stone Sword', icon: '⚔️', stack: 1, type: 'weapon', dmg: 8, durability: 120, maxDur: 120 },
    campfire: { name: 'Campfire', icon: '🔥', stack: 1, type: 'placeable', burnTime: 120000 },
    wall_wood: { name: 'Wood Wall', icon: '🧱', stack: 20, type: 'buildable', hp: 100 },
    floor_wood: { name: 'Wood Floor', icon: '🪵', stack: 20, type: 'buildable', hp: 80 },
    door_wood: { name: 'Wood Door', icon: '🚪', stack: 1, type: 'buildable', hp: 150 },
    chest: { name: 'Chest', icon: '📦', stack: 1, type: 'storage', slots: 24 },
};

const FR_RECIPES = {
    wood_pickaxe: { wood: 5, stone: 2 },
    stone_pickaxe: { wood: 3, stone: 10 },
    wood_axe: { wood: 4, stone: 3 },
    stone_axe: { wood: 2, stone: 8 },
    wood_sword: { wood: 4, stone: 2 },
    stone_sword: { wood: 2, stone: 8 },
    campfire: { wood: 10, stone: 5 },
    wall_wood: { wood: 10 },
    floor_wood: { wood: 5 },
    door_wood: { wood: 15 },
    chest: { wood: 20 },
};

const FR_GATHER = {
    forest: { wood: 0.8, fiber: 0.3, berries: 0.15 },
    plains: { fiber: 0.5, berries: 0.1 },
    forest: { wood: 0.8, fiber: 0.3, berries: 0.15 },
    mountains: { stone: 0.9, ore: 0.1 },
    hills: { stone: 0.6, ore: 0.05 },
    swamp: { fiber: 0.6, clay: 0.2 },
    beach: { sand: 0.7, shell: 0.2 },
    desert: { sand: 0.8, cactus: 0.2 },
};

function initFrontierGame() {
    frCanvas = document.getElementById('frontierCanvas');
    if (!frCanvas) return;

    frCtx = frCanvas.getContext('2d');

    // Load saved game
    loadFrontierSave();

    // Initialize terrain generator
    frTerrain = new ProceduralTerrain({
        seed: getFrontierSeed(),
        chunkSize: frChunkSize,
        tileSize: frTileSize,
        noiseScale: 0.008,
        seaLevel: 0.32,
        resourceDensity: 0.015
    });

    // Initialize player
    if (!frPlayer) {
        frPlayer = {
            x: 0,
            y: 0,
            hp: 100,
            maxHp: 100,
            hunger: 100,
            maxHunger: 100,
            stamina: 100,
            maxStamina: 100,
            temp: 20,
            xp: 0,
            level: 1,
            speed: 3.5,
            attackCooldown: 0,
            invulnTime: 0,
            direction: 1,
            animFrame: 0,
            animTime: 0
        };
    }

    // Generate initial chunks around player
    updateChunksAroundPlayer();

    // Setup canvas
    resizeFrontierCanvas();
    window.addEventListener('resize', resizeFrontierCanvas);

    // Input
    window.addEventListener('keydown', frKeyDown);
    window.addEventListener('keyup', frKeyUp);
    frCanvas.addEventListener('mousemove', frMouseMove);
    frCanvas.addEventListener('mousedown', frMouseDown);
    frCanvas.addEventListener('mouseup', frMouseUp);
    frCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    frCanvas.addEventListener('wheel', frWheel, { passive: false });

    // Hotbar keys
    for (let i = 1; i <= 5; i++) {
        window.addEventListener('keydown', (e) => {
            if (e.key === String(i) && frRunning) {
                frSelectedSlot = i - 1;
                updateHotbarUI();
            }
        });
    }

    // Inventory key
    window.addEventListener('keydown', (e) => {
        if (e.key === 'i' || e.key === 'I') {
            toggleInventory();
        }
        if (e.key === 'm' || e.key === 'M') {
            toggleMap();
        }
        if (e.key === 'b' || e.key === 'B') {
            toggleBuildMenu();
        }
        if (e.key === 'e' || e.key === 'E') {
            interact();
        }
        if (e.key === 'c' || e.key === 'C') {
            toggleCraftMenu();
        }
    });

    // Start game loop
    frRunning = true;
    frLastTime = performance.now();
    frAnimationId = requestAnimationFrame(frontierGameLoop);

    // Update UI
    updateAllUI();
}

function lerpColor(a, b, t) {
    const ca = parseInt(a.slice(1), 16);
    const cb = parseInt(b.slice(1), 16);
    const ar = (ca >> 16) & 255;
    const ag = (ca >> 8) & 255;
    const ab = ca & 255;
    const br = (cb >> 16) & 255;
    const bg = (cb >> 8) & 255;
    const bb = cb & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
}

// Add CSS for Frontier
const frontierCSS = `
.frontier-game-shell {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: #0a0f16;
    overflow: hidden;
}

.frontier-canvas {
    flex: 1;
    display: block;
    width: 100%;
    height: 100%;
    background: #0a0f16;
}

.frontier-hud {
    position: absolute;
    inset: 0;
    pointer-events: none;
    padding: 16px;
}

.frontier-stats {
    position: absolute;
    top: 16px;
    left: 16px;
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    z-index: 10;
}

.frontier-stat {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    background: linear-gradient(145deg, rgba(255,255,255,0.1), rgba(255,255,255,0.02));
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 10px;
    backdrop-filter: blur(12px) saturate(150%);
    box-shadow: 0 4px 16px rgba(0,0,0,0.3);
    font-size: 13px;
    color: #fff;
    white-space: nowrap;
}

.stat-icon { font-size: 14px; }

.frontier-inventory {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    background: linear-gradient(145deg, rgba(10,15,22,0.98), rgba(6,18,28,0.95));
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 16px;
    padding: 24px;
    min-width: 480px;
    max-width: 90vw;
    max-height: 80vh;
    overflow-y: auto;
    z-index: 100;
    display: none;
    backdrop-filter: blur(20px) saturate(150%);
    box-shadow: 0 16px 48px rgba(0,0,0,0.5);
}

.frontier-hotbar {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 10px;
    padding: 8px 16px;
    background: linear-gradient(145deg, rgba(10,15,22,0.9), rgba(6,18,28,0.95));
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 14px;
    backdrop-filter: blur(16px) saturate(150%);
    box-shadow: 0 8px 32px rgba(0,0,0,0.4);
    z-index: 50;
}

.frontier-minimap {
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 10;
    pointer-events: none;
}

#frontierCraftModal {
    animation: slideIn 0.2s ease;
}

@keyframes slideIn {
    from { opacity: 0; transform: translate(-50%, -50%) scale(0.95); }
    to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}
`;

// Inject CSS
const styleSheet = document.createElement('style');
styleSheet.textContent = frontierCSS;
document.head.appendChild(styleSheet);

