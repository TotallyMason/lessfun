// Card Packs — LessFun trading card game
// Runs inside an iframe. Saves collection to localStorage.

(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Card data — first set, 60 cards
  // ------------------------------------------------------------------
  const TYPES = {
    fire:   { color: '#e64a19', glow: '#ff7043', name: 'Fire' },
    water:  { color: '#0288d1', glow: '#4fc3f7', name: 'Water' },
    grass:  { color: '#43a047', glow: '#81c784', name: 'Grass' },
    storm:  { color: '#5e35b1', glow: '#9575cd', name: 'Storm' },
    shadow: { color: '#4527a0', glow: '#b388ff', name: 'Shadow' }
  };

  const RARITY_ORDER = { common: 0, uncommon: 1, rare: 2, legendary: 3 };

  // All 60 cards: id, name, creature, type, rarity, power, flavor
  const CARDS = [];

  function addCards(type, list) {
    list.forEach(function (c, i) {
      CARDS.push({
        id: type.charAt(0).toUpperCase() + String(i + 1).padStart(2, '0'),
        name: c.name,
        creature: c.creature,
        type: type,
        rarity: c.rarity,
        power: c.power,
        flavor: c.flavor
      });
    });
  }

  // Fire — 12 common, 6 uncommon, 4 rare, 1 legendary = 23
  addCards('fire', [
    { name: 'Ember Fox',   creature: 'Vulpine spirit', rarity: 'common',   power: 5,  flavor: 'Leaves singed paw prints.' },
    { name: 'Magma Snail', creature: 'Molten gastropod', rarity: 'common',   power: 4,  flavor: 'Slow, but leaves a lava trail.' },
    { name: 'Cinder Crow', creature: 'Ash-winged bird', rarity: 'common',   power: 6,  flavor: 'Caws embers at dusk.' },
    { name: 'Spark Newt',  creature: 'Glowing amphibian', rarity: 'common', power: 3,  flavor: 'Lights up dark caves.' },
    { name: 'Heat Lizard', creature: 'Desert dweller', rarity: 'common',   power: 7,  flavor: 'Basks in midday sun.' },
    { name: 'Flame Moth',  creature: 'Burning insect', rarity: 'common',   power: 4,  flavor: 'Drawn to every fire.' },
    { name: 'Cinder Cat',  creature: 'Smoke-furred feline', rarity: 'common', power: 6,  flavor: 'Purrs like a furnace.' },
    { name: 'Ash Hound',   creature: 'Charcoal canine', rarity: 'common',   power: 5,  flavor: 'Sniffs out old campfires.' },
    { name: 'Coal Rat',    creature: 'Underground scavenger', rarity: 'common', power: 3, flavor: 'Nests in hearths.' },
    { name: 'Singe Bird',  creature: 'Small fire-touched', rarity: 'common', power: 4,  flavor: 'Never gets burned.' },
    { name: 'Pyra Toad',   creature: 'Warty sparker', rarity: 'common',   power: 5,  flavor: 'Hops over coals.' },
    { name: 'Tinder Hare', creature: 'Flame-footed lagomorph', rarity: 'common', power: 4, flavor: 'Starts brushfires.' },
    { name: 'Blaze Imp',   creature: 'Lesser flame spirit', rarity: 'uncommon', power: 10, flavor: 'Grants wishes — poorly.' },
    { name: 'Scorch Drake', creature: 'Miniature dragon', rarity: 'uncommon', power: 11, flavor: 'Breathes weak fireballs.' },
    { name: 'Cinder Stag', creature: 'Antlered ember-beast', rarity: 'uncommon', power: 9, flavor: 'Antlers glow at night.' },
    { name: 'Magma Eel',   creature: 'Subterranean serpent', rarity: 'uncommon', power: 12, flavor: 'Swims through molten rock.' },
    { name: 'Flare Hound', creature: 'Rising smoke-hound', rarity: 'uncommon', power: 10, flavor: 'Tracks heat signatures.' },
    { name: 'Kindle Sprite', creature: 'Tiny fire fae', rarity: 'uncommon', power: 8,  flavor: 'Lights campfires by hand.' },
    { name: 'Inferno Boar', creature: 'Tusked fire-beast', rarity: 'rare', power: 20, flavor: 'Charges through walls.' },
    { name: 'Phoenix Chick', creature: 'Reborn bird', rarity: 'rare', power: 18, flavor: 'Dies and returns weekly.' },
    { name: 'Magma Titan', creature: 'Living volcano', rarity: 'rare', power: 22, flavor: 'Each step cracks the earth.' },
    { name: 'Firelord',    creature: 'Flame sovereign', rarity: 'rare', power: 19, flavor: 'Commands all embers.' },
    { name: 'Ignis Rex',   creature: 'Eternal flame-king', rarity: 'legendary', power: 50, flavor: 'The first fire never went out.' }
  ]);

  // Water — 12 common, 6 uncommon, 4 rare, 1 legendary = 23
  addCards('water', [
    { name: 'Dew Sprite',   creature: 'Morning fae', rarity: 'common',   power: 4,  flavor: 'Gathers at dawn.' },
    { name: 'River Minnow', creature: 'Silver fish', rarity: 'common',   power: 3,  flavor: 'Schools in moonlight.' },
    { name: 'Mist Otter',   creature: 'Fog-furred mammal', rarity: 'common', power: 5,  flavor: 'Vanishes in mist.' },
    { name: 'Bubble Crab',  creature: 'Airy crustacean', rarity: 'common',   power: 4,  flavor: 'Blows perfect spheres.' },
    { name: 'Rain Frog',    creature: 'Amphibian', rarity: 'common',   power: 3,  flavor: 'Calls storms with croaks.' },
    { name: 'Drift Jelly',  creature: 'Floating medusa', rarity: 'common',   power: 5,  flavor: 'Drifts on tides.' },
    { name: 'Swell Eel',    creature: 'Ocean serpent', rarity: 'common',   power: 6,  flavor: 'Rides the biggest waves.' },
    { name: 'Foam Gull',    creature: 'Sea bird', rarity: 'common',   power: 4,  flavor: 'Follows fishing boats.' },
    { name: 'Current Ray',  creature: 'Flat swimmer', rarity: 'common',   power: 6,  flavor: 'Glides on ocean streams.' },
    { name: 'Tide Snail',   creature: 'Shelled drifter', rarity: 'common',   power: 4,  flavor: 'Carries a tide pool.' },
    { name: 'Mist Heron',   creature: 'Wading bird', rarity: 'common',   power: 5,  flavor: 'Stands in fog for hours.' },
    { name: 'Spray Fox',    creature: 'Coastal vulpine', rarity: 'common',   power: 4,  flavor: 'Licks salt off rocks.' },
    { name: 'Coral Drake',  creature: 'Reef dragon', rarity: 'uncommon', power: 10, flavor: 'Breathes bubbles.' },
    { name: 'Tidecaller',   creature: 'Water spirit', rarity: 'uncommon', power: 11, flavor: 'Summons gentle swells.' },
    { name: 'Abyss Ray',    creature: 'Deep glider', rarity: 'uncommon', power: 12, flavor: 'Lives where no light reaches.' },
    { name: 'Leviathan Pup', creature: 'Young sea monster', rarity: 'uncommon', power: 9,  flavor: 'Will swallow islands.' },
    { name: 'Maelstrom Imp', creature: 'Vortex fae', rarity: 'uncommon', power: 10, flavor: 'Spins whirlpools.' },
    { name: 'Storm Surge',  creature: 'Wave incarnate', rarity: 'uncommon', power: 11, flavor: 'Crashes over sea walls.' },
    { name: 'Leviathan',    creature: 'Ancient sea-beast', rarity: 'rare', power: 22, flavor: 'Sleeps beneath the trenches.' },
    { name: 'Kraken Spawn', creature: 'Tentacled horror', rarity: 'rare', power: 20, flavor: 'Drags ships below.' },
    { name: 'Tide Empress', creature: 'Ocean sovereign', rarity: 'rare', power: 21, flavor: 'Rules every shore.' },
    { name: 'Abyssal King', creature: 'Deep ruler', rarity: 'rare', power: 23, flavor: 'Commands the midnight zone.' },
    { name: 'Nereus Prime', creature: 'Primordial water-god', rarity: 'legendary', power: 50, flavor: 'The ocean remembers all.' }
  ]);

  // Grass — 6 common (30 total target reached), etc. Let me just finish counts.
  // Count so far: fire 23, water 23 = 46. Need 14 more across grass/storm/shadow to reach 60.
  // Grass: 6 common, 4 uncommon, 2 rare, 0 legendary = 12
  addCards('grass', [
    { name: 'Moss Bunny',   creature: 'Burrowing lagomorph', rarity: 'common',   power: 4,  flavor: 'Camouflaged in moss.' },
    { name: 'Leaf Sprite',  creature: 'Plant fae', rarity: 'common',   power: 3,  flavor: 'Photosynthesizes.' },
    { name: 'Thorn Fox',    creature: 'Bramble vulpine', rarity: 'common',   power: 5,  flavor: 'Pricks the careless.' },
    { name: 'Vine Snake',   creature: 'Green constrictor', rarity: 'common',   power: 6,  flavor: 'Strangles branches.' },
    { name: 'Bramble Boar', creature: 'Thorny swine', rarity: 'common',   power: 5,  flavor: 'Nests in thickets.' },
    { name: 'Pollen Bee',   creature: 'Fuzzy pollinator', rarity: 'common',   power: 3,  flavor: 'Makes golden honey.' },
    { name: 'Oak Dryad',    creature: 'Tree spirit', rarity: 'uncommon', power: 10, flavor: 'Speaks through roots.' },
    { name: 'Thorn Drake',  creature: 'Vine dragon', rarity: 'uncommon', power: 11, flavor: 'Breathes pollen clouds.' },
    { name: 'Canopy Stag',  creature: 'Antlered forest lord', rarity: 'uncommon', power: 9, flavor: 'Antlers grow leaves.' },
    { name: 'Wild Grove',   creature: 'Animated thicket', rarity: 'uncommon', power: 12, flavor: 'Entangles intruders.' },
    { name: 'Verdant Titan', creature: 'Living forest', rarity: 'rare', power: 22, flavor: 'Walks on roots.' },
    { name: 'Arbor King',   creature: 'Tree sovereign', rarity: 'rare', power: 21, flavor: 'Roots reach the world core.' }
  ]);

  // Storm — 6 common, 4 uncommon, 2 rare, 0 legendary = 12
  addCards('storm', [
    { name: 'Zephyr Sprite', creature: 'Breeze fae', rarity: 'common',   power: 3,  flavor: 'Carries dandelion seeds.' },
    { name: 'Cloud Lamb',    creature: 'Woolly sky-beast', rarity: 'common',   power: 4,  flavor: 'Floats on thermals.' },
    { name: 'Gust Hound',    creature: 'Wind dog', rarity: 'common',   power: 5,  flavor: 'Barks in gales.' },
    { name: 'Rain Finch',    creature: 'Storm bird', rarity: 'common',   power: 4,  flavor: 'Sings before downpours.' },
    { name: 'Bolt Newt',     creature: 'Charged amphibian', rarity: 'common',   power: 5,  flavor: 'Glows before strikes.' },
    { name: 'Thunder Toad',  creature: 'Booming amphibian', rarity: 'common',   power: 6,  flavor: 'Croaks like thunder.' },
    { name: 'Cyclone Imp',   creature: 'Vortex fae', rarity: 'uncommon', power: 10, flavor: 'Spins dust devils.' },
    { name: 'Storm Drake',   creature: 'Lightning dragon', rarity: 'uncommon', power: 11, flavor: 'Breathes plasma.' },
    { name: 'Gale Stag',     creature: 'Wind antlered', rarity: 'uncommon', power: 9,  flavor: 'Rides the jet stream.' },
    { name: 'Tempest Wing',  creature: 'Storm bird', rarity: 'uncommon', power: 12, flavor: 'Splits clouds in two.' },
    { name: 'Thunderlord',   creature: 'Storm sovereign', rarity: 'rare', power: 22, flavor: 'Commands every bolt.' },
    { name: 'Skybreaker',    creature: 'Tempest titan', rarity: 'rare', power: 20, flavor: 'Shatters cloud banks.' }
  ]);

  // Shadow — 6 common, 2 uncommon, 2 rare, 1 legendary = 11
  addCards('shadow', [
    { name: 'Dusk Moth',    creature: 'Night insect', rarity: 'common',   power: 3,  flavor: 'Flies at twilight.' },
    { name: 'Shade Rat',    creature: 'Dark rodent', rarity: 'common',   power: 4,  flavor: 'Lives under porches.' },
    { name: 'Gloom Toad',   creature: 'Murky amphibian', rarity: 'common',   power: 5,  flavor: 'Croaks in basements.' },
    { name: 'Night Finch',  creature: 'Dark bird', rarity: 'common',   power: 4,  flavor: 'Sings at midnight.' },
    { name: 'Umbra Hound',  creature: 'Shadow dog', rarity: 'common',   power: 5,  flavor: 'Casts no reflection.' },
    { name: 'Dark Newt',    creature: 'Ebon amphibian', rarity: 'common',   power: 3,  flavor: 'Absorbs light.' },
    { name: 'Wraith Cat',   creature: 'Phantom feline', rarity: 'uncommon', power: 10, flavor: 'Walks through walls.' },
    { name: 'Void Drake',   creature: 'Darkness dragon', rarity: 'uncommon', power: 11, flavor: 'Breathes nothingness.' },
    { name: 'Nightlord',    creature: 'Shadow sovereign', rarity: 'rare', power: 21, flavor: 'Rules the moonless hour.' },
    { name: 'Eclipse King', creature: 'Darkness titan', rarity: 'rare', power: 23, flavor: 'Swallows the sun.' },
    { name: 'Umbra Prime',  creature: 'Primordial shadow', rarity: 'legendary', power: 50, flavor: 'The darkness before light.' }
  ]);

  console.log('Card Packs: ' + CARDS.length + ' cards loaded');

  // ------------------------------------------------------------------
  // Pack odds (tunable data)
  // ------------------------------------------------------------------
  const PACK_ODDS = {
    // For the "rare or better" slot: chance within that slot
    rareChance:   1 / 6,      // 1 in 6
    legendaryChance: 1 / 60,  // 1 in 60
    // Foil chance on any card (adds shimmer only)
    foilChance:   1 / 4       // 1 in 4
  };

  // Pack composition
  const COMMON_UNCOMMON_SLOTS = 4;
  const RARE_OR_BETTER_SLOTS = 1;

  // ------------------------------------------------------------------
  // RNG
  // ------------------------------------------------------------------
  function seededRandom(seed) {
    // xorshift32
    var x = seed || Date.now();
    return function () {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
  }

  function rand() { return Math.random(); }

  // ------------------------------------------------------------------
  // Collection persistence (localStorage, phase 1)
  // ------------------------------------------------------------------
  const STORAGE_KEY = 'cardpacks.collection_v1';
  const PACK_COST = 100;

  function loadCollection() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { coins: 0, owned: {}, foil: {}, opened: 0 };
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { coins: 0, owned: {}, foil: {}, opened: 0 };
      return {
        coins: typeof parsed.coins === 'number' ? parsed.coins : 0,
        owned: parsed.owned || {},
        foil: parsed.foil || {},
        opened: typeof parsed.opened === 'number' ? parsed.opened : 0
      };
    } catch (e) {
      return { coins: 0, owned: {}, foil: {}, opened: 0 };
    }
  }

  function saveCollection(col) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(col)); } catch (e) {}
  }

  function cardKey(card) { return card.id; }

  function isOwned(col, cardId) { return !!(col.owned && col.owned[cardId]); }
  function isFoil(col, cardId) { return !!(col.foil && col.foil[cardId]); }

  // ------------------------------------------------------------------
  // Pack generation
  // ------------------------------------------------------------------
  function getCardsByRarity(rarity) {
    return CARDS.filter(function (c) { return c.rarity === rarity; });
  }

  function pickOne(list, r) {
    return list[Math.floor(r() * list.length)];
  }

  function generatePack(rng) {
    var pack = [];
    var commons = getCardsByRarity('common');
    var uncommons = getCardsByRarity('uncommon');
    var rares = getCardsByRarity('rare');
    var legendaries = getCardsByRarity('legendary');

    // 4 common/uncommon slots
    for (var i = 0; i < COMMON_UNCOMMON_SLOTS; i++) {
      // Weighted: 75% common, 25% uncommon
      var c = (rng() < 0.75) ? pickOne(commons, rng) : pickOne(uncommons, rng);
      pack.push(c);
    }

    // 1 rare-or-better slot
    var roll = rng();
    var rareRoll = rng();
    var card;
    if (rareRoll < PACK_ODDS.legendaryChance) {
      card = pickOne(legendaries, rng);
    } else if (rareRoll < PACK_ODDS.legendaryChance + PACK_ODDS.rareChance) {
      card = pickOne(rares, rng);
    } else {
      // Fallback: rare
      card = pickOne(rares, rng);
    }
    pack.push(card);

    // Foil rolls per card
    pack = pack.map(function (c) {
      var entry = { card: c, foil: rng() < PACK_ODDS.foilChance, isNew: false };
      return entry;
    });

    return pack;
  }

  // ------------------------------------------------------------------
  // Supabase album sync (blocked for guests)
  // ------------------------------------------------------------------
  const CP_SUPABASE_URL = "https://yuuopbgzfrwcatmhuypr.supabase.co";
  const CP_SUPABASE_ANON_KEY = "sb_publishable_Ev9umZevWcT-AwVHTPQLnw_DHdpDHWR";

  let cpSupabase = null;
  function cpSupabaseClient() {
    if (!cpSupabase && typeof window.supabase !== 'undefined') {
      try {
        cpSupabase = window.supabase.createClient(CP_SUPABASE_URL, CP_SUPABASE_ANON_KEY);
      } catch (e) {}
    }
    return cpSupabase;
  }

  function cpSignedIn() {
    try {
      var token = localStorage.getItem('lessfun_session_token') || '';
      if (!token) return false;
      var user = localStorage.getItem('lessfun_user');
      if (!user) return false;
      var parsed = JSON.parse(user);
      return !!(parsed && parsed.type === 'user' && parsed.username);
    } catch (e) { return false; }
  }

  function cpUsername() {
    try {
      var user = localStorage.getItem('lessfun_user');
      if (!user) return '';
      var parsed = JSON.parse(user);
      return (parsed && parsed.type === 'user') ? String(parsed.username || '') : '';
    } catch (e) { return ''; }
  }

  async function cpPushCollection() {
    if (!cpSignedIn()) return { ok: false, blocked: true, reason: 'guest' };
    var client = cpSupabaseClient();
    if (!client) return { ok: false, error: 'Supabase unavailable.' };
    var username = cpUsername();
    var col = loadCollection();
    try {
      var res = await client.from('cardpacks_collections')
        .upsert({ username: username, collection: col, updated_at: new Date().toISOString() });
      if (res.error) return { ok: false, error: res.error.message };
      return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || 'Push failed'; } }
  }

  async function cpPullCollection() {
    if (!cpSignedIn()) return { ok: false, blocked: true, reason: 'guest' };
    var client = cpSupabaseClient();
    if (!client) return { ok: false, error: 'Supabase unavailable.' };
    var username = cpUsername();
    try {
      var res = await client.from('cardpacks_collections')
        .select('collection').eq('username', username).maybeSingle();
      if (res.error) return { ok: false, error: res.error.message };
      var row = res.data;
      if (row && row.collection) {
        var remote = row.collection;
        var local = loadCollection();
        var merged = {
          coins: Math.max(Number(local.coins || 0), Number(remote.coins || 0)),
          owned: Object.assign({}, local.owned, remote.owned),
          foil: Object.assign({}, local.foil, remote.foil),
          opened: Math.max(Number(local.opened || 0), Number(remote.opened || 0))
        };
        saveCollection(merged);
        return { ok: true, merged: merged };
      }
      return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || 'Pull failed'; } }
  }

  async function cpSyncCollection() {
    if (!cpSignedIn()) return { ok: false, blocked: true, reason: 'guest' };
    var pulled = await cpPullCollection();
    if (!pulled.ok) return pulled;
    var pushed = await cpPushCollection();
    return pushed;
  }

  // ------------------------------------------------------------------
  // Expose API on window
  // ------------------------------------------------------------------
  // ------------------------------------------------------------------
  // UI state
  // ------------------------------------------------------------------
  var state = {
    view: 'pack',           // 'pack' | 'reveal' | 'summary' | 'album' | 'detail'
    pack: null,
    revealIndex: 0,
    summary: null,
    detailCard: null,
    newCards: [],
    animating: false
  };

  var els = {};

  function initUI() {
    els = {
      packEl: document.getElementById('cpPack'),
      tearEl: document.getElementById('cpTear'),
      fanEl: document.getElementById('cpFan'),
      revealEl: document.getElementById('cpReveal'),
      summaryEl: document.getElementById('cpSummary'),
      albumEl: document.getElementById('cpAlbum'),
      detailEl: document.getElementById('cpDetail'),
      coinsEl: document.getElementById('cpCoins'),
      openBtn: document.getElementById('cpOpenBtn'),
      backBtn: document.getElementById('cpBack'),
      progressBar: document.getElementById('cpProgress'),
      progressText: document.getElementById('cpProgressText'),
      costEl: document.getElementById('cpCost'),
      albumGrid: document.getElementById('cpAlbumGrid'),
      syncBtn: document.getElementById('cpSyncBtn'),
      syncStatus: document.getElementById('cpSyncStatus')
    };
    if (!els.packEl) return; // not on this page

    els.openBtn.addEventListener('click', openPack);
    els.backBtn.addEventListener('click', function () { if (!state.animating) goView('pack'); });
    if (els.syncBtn) {
      els.syncBtn.addEventListener('click', function () {
        if (!cpSignedIn()) { els.syncStatus.textContent = 'Sign in to sync across devices.'; return; }
        els.syncBtn.textContent = 'Syncing…';
        cpSyncCollection().then(function (res) {
          els.syncBtn.textContent = 'Sync';
          if (res.ok) { els.syncStatus.textContent = 'Synced.'; setTimeout(function () { if (els.syncStatus) els.syncStatus.textContent = ''; }, 1500); }
          else { els.syncStatus.textContent = res.error || 'Sync failed.'; }
        });
      });
    }
    renderSyncStatus();
    render();
  }

  function renderSyncStatus() {
    if (!els.syncBtn || !els.syncStatus) return;
    if (cpSignedIn()) {
      els.syncBtn.style.display = '';
      els.syncStatus.textContent = 'Signed in as ' + cpUsername() + ' — synced to Supabase.';
    } else {
      els.syncBtn.style.display = 'none';
      els.syncStatus.textContent = 'Guest — album saved locally only. Sign in to sync.';
    }
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------
  function render() {
    var col = loadCollection();
    if (els.coinsEl) els.coinsEl.textContent = col.coins;
    if (els.costEl) els.costEl.textContent = PACK_COST;
    renderSyncStatus();

    // Hide all views
    ['pack', 'reveal', 'summary', 'album', 'detail'].forEach(function (v) {
      var e = document.getElementById('cp' + v.charAt(0).toUpperCase() + v.slice(1));
      if (e) e.style.display = 'none';
    });

    if (state.view === 'pack') {
      renderPackView(col);
      document.getElementById('cpPack').style.display = 'flex';
    } else if (state.view === 'reveal') {
      renderRevealView();
      document.getElementById('cpReveal').style.display = 'flex';
    } else if (state.view === 'summary') {
      renderSummaryView();
      document.getElementById('cpSummary').style.display = 'flex';
    } else if (state.view === 'album') {
      renderAlbumView(col);
      document.getElementById('cpAlbum').style.display = 'flex';
    } else if (state.view === 'detail') {
      renderDetailView(col);
      document.getElementById('cpDetail').style.display = 'flex';
    }
  }

  function goView(v) {
    state.view = v;
    state.animating = false;
    render();
  }

  function cardHtml(card, opts) {
    opts = opts || {};
    var t = TYPES[card.type] || TYPES.fire;
    var owned = opts.owned !== undefined ? opts.owned : isOwned(loadCollection(), card.id);
    var foil = opts.foil !== undefined ? opts.foil : isFoil(loadCollection(), card.id);
    var isNew = !!opts.isNew;
    var border = rarityBorder(card.rarity);
    var rarityClass = ' cp-' + card.rarity;
    var shimmer = foil ? ' cp-foil' : '';
    var newTag = isNew ? '<span class="cp-new">NEW</span>' : '';
    var glow = (card.rarity === 'rare' || card.rarity === 'legendary') ? '<div class="cp-glow"></div>' : '';
    return (
      '<div class="cp-card' + rarityClass + shimmer + '" style="border-color:' + border + ';" data-id="' + card.id + '">' +
      '<div class="cp-card-inner">' +
      '<div class="cp-card-face cp-card-front">' + glow +
      '<div class="cp-rarity">' + card.rarity + '</div>' +
      '<div class="cp-type" style="background:' + t.color + '">' + t.name + '</div>' +
      '<h3 class="cp-name">' + escapeHtml(card.name) + '</h3>' +
      '<div class="cp-creature">' + escapeHtml(card.creature) + '</div>' +
      '<div class="cp-power">' + card.power + '</div>' +
      '<p class="cp-flavor">' + escapeHtml(card.flavor) + '</p>' +
      newTag +
      '</div>' +
      '<div class="cp-card-face cp-card-back"></div>' +
      '</div>' +
      '</div>'
    );
  }

  function rarityBorder(r) {
    var b = { common: '#888', uncommon: '#4caf50', rare: '#ffd600', legendary: '#ff6f00' };
    return b[r] || b.common;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ------------------------------------------------------------------
  // Pack view
  // ------------------------------------------------------------------
  function renderPackView(col) {
    var canOpen = col.coins >= PACK_COST;
    if (els.openBtn) {
      els.openBtn.disabled = !canOpen;
      els.openBtn.textContent = canOpen ? 'Open Pack (' + PACK_COST + ' Coins)' : 'Need ' + PACK_COST + ' Coins';
    }
    // Draw closed pack placeholder
    if (els.packEl) {
      els.packEl.innerHTML =
        '<div class="cp-pack-sheet">' +
        '<div class="cp-pack-top"></div>' +
        '<div class="cp-pack-body"></div>' +
        '<div class="cp-pack-tear" id="cpTearInner"><div class="cp-tear-line"></div></div>' +
        '</div>';
    }
  }

  function openPack() {
    var col = loadCollection();
    if (col.coins < PACK_COST) return;
    if (state.animating) return;
    state.animating = true;

    // Deduct coins
    col.coins -= PACK_COST;
    saveCollection(col);
    render();

    // Generate pack
    var rng = seededRandom(Date.now());
    state.pack = generatePack(rng);
    state.revealIndex = 0;
    state.newCards = [];

    // Animate: shake then tear
    var packEl = document.getElementById('cpPack');
    packEl.classList.add('cp-shake');
    setTimeout(function () {
      packEl.classList.remove('cp-shake');
      startTear();
    }, 600);
  }

  function startTear() {
    var tear = document.getElementById('cpTearInner');
    if (tear) tear.classList.add('cp-tearing');
    setTimeout(function () {
      fanOut();
    }, 700);
  }

  function fanOut() {
    var fan = document.getElementById('cpFan');
    if (!fan) return;
    fan.innerHTML = '';
    state.pack.forEach(function (entry, i) {
      var cardDiv = document.createElement('div');
      cardDiv.className = 'cp-fan-card cp-facedown';
      cardDiv.dataset.index = i;
      // Fan positions arc outward; each card slides in with a staggered delay.
      var offset = i * 26 - 52;
      var rot = i * 7 - 14;
      cardDiv.style.left = offset + 'px';
      cardDiv.style.top = '60px';
      cardDiv.style.transform = 'translateY(60px) rotate(' + rot + 'deg) scale(.9)';
      cardDiv.style.opacity = '0';
      cardDiv.style.transition = 'none';
      cardDiv.addEventListener('click', function () { flipCard(i); });
      fan.appendChild(cardDiv);
      // Stagger the slide-in
      setTimeout(function () {
        cardDiv.style.transition = 'opacity .35s cubic-bezier(.23,1,.32,1), transform .45s cubic-bezier(.23,1,.32,1)';
        cardDiv.style.opacity = '1';
        cardDiv.style.transform = 'translateY(0) rotate(' + rot + 'deg) scale(1)';
      }, i * 90);
    });
    document.getElementById('cpPack').style.display = 'none';
    fan.style.display = '';
    // Auto-flip sequence: desktop and mobile, staggered per card
    state.animating = true;
    var delay = 700;
    state.pack.forEach(function (entry, i) {
      setTimeout(function () {
        if (!entry.flipped) flipCard(i);
      }, delay + i * 420);
    });
  }

  function flipCard(index) {
    var entry = state.pack[index];
    if (!entry || entry.flipped) return;
    entry.flipped = true;

    var fan = document.getElementById('cpFan');
    var cards = fan ? fan.querySelectorAll('.cp-fan-card') : [];
    var cardEl = cards[index];
    if (cardEl) {
      // Replace face-down fan card with the full card, flipped face-up.
      var t = TYPES[entry.card.type] || TYPES.fire;
      var glowClass = (entry.card.rarity === 'rare' || entry.card.rarity === 'legendary') ? ' cp-' + entry.card.rarity : '';
      cardEl.className = 'cp-fan-card cp-card' + glowClass;
      cardEl.style.transition = 'none';
      cardEl.innerHTML = cardHtml(entry.card, { foil: entry.foil, isNew: state.newCards.indexOf(entry.card.id) >= 0 });
      // Force reflow then remove facedown to trigger 3D flip.
      cardEl.offsetHeight;
      cardEl.classList.remove('cp-facedown');
    }

    if (!isOwned(loadCollection(), entry.card.id)) {
      state.newCards.push(entry.card.id);
    }

    // Add to collection
    var col = loadCollection();
    col.owned[entry.card.id] = true;
    if (entry.foil) col.foil[entry.card.id] = true;
    saveCollection(col);
    cpPushCollection();

    setTimeout(function () {
      // Check if all revealed
      var allFlipped = state.pack.every(function (e) { return e.flipped; });
      if (allFlipped) {
        state.summary = state.pack;
        goView('summary');
      }
    }, 550);
  }

  // ------------------------------------------------------------------
  // Summary view
  // ------------------------------------------------------------------
  function renderSummaryView() {
    var s = document.getElementById('cpSummary');
    if (!s) return;
    var html = '<h2>Pack opened</h2><div class="cp-summary-grid">';
    state.summary.forEach(function (entry) {
      html += cardHtml(entry.card, { foil: entry.foil, isNew: state.newCards.indexOf(entry.card.id) >= 0 });
    });
    html += '</div>';
    if (state.newCards.length) {
      html += '<p class="cp-new-note">' + state.newCards.length + ' new card' + (state.newCards.length > 1 ? 's' : '') + '!</p>';
    }
    html += '<div class="cp-summary-actions">' +
      '<button type="button" class="cp-btn" onclick="CardPacksUI.openAlbum()">View Album</button>' +
      '<button type="button" class="cp-btn cp-btn-secondary" onclick="CardPacksUI.openPack()">Open Another</button>' +
      '</div>';
    s.innerHTML = html;
  }

  // ------------------------------------------------------------------
  // Album view
  // ------------------------------------------------------------------
  function renderAlbumView(col) {
    var s = document.getElementById('cpAlbum');
    if (!s) return;
    var ownedCount = Object.keys(col.owned).length;
    var pct = Math.round(ownedCount / CARDS.length * 100);
    if (els.progressBar) els.progressBar.style.width = pct + '%';
    if (els.progressText) els.progressText.textContent = ownedCount + ' / ' + CARDS.length + ' (' + pct + '%)';

    var html = '<h2>Album</h2>';
    html += '<div class="cp-album-grid" id="cpAlbumGridInner">';
    CARDS.forEach(function (card) {
      var owned = isOwned(col, card.id);
      var foil = isFoil(col, card.id);
      if (owned) {
        html += cardHtml(card, { foil: foil, owned: true });
      } else {
        var t = TYPES[card.type] || TYPES.fire;
        html += (
          '<div class="cp-card cp-missing" style="border-color:' + t.color + ';" data-id="' + card.id + '">' +
          '<div class="cp-card-inner">' +
          '<div class="cp-card-face cp-card-front cp-silhouette">' +
          '<div class="cp-rarity">' + card.rarity + '</div>' +
          '<div class="cp-type" style="background:' + t.color + '">' + t.name + '</div>' +
          '<div class="cp-missing-icon">?</div>' +
          '<span class="cp-needed">need ' + card.rarity + '</span>' +
          '</div>' +
          '<div class="cp-card-face cp-card-back"></div>' +
          '</div>' +
          '</div>'
        );
      }
    });
    html += '</div>';
    s.innerHTML = html;

    // Click handlers for owned cards
    s.querySelectorAll('.cp-card[data-id]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.dataset.id;
        var card = CARDS.find(function (c) { return c.id === id; });
        if (card) CardPacksUI.showDetail(card);
      });
    });
  }

  function openAlbum() {
    if (!cpSignedIn()) { goView('album'); return; }
    cpPullCollection().then(function () { goView('album'); });
  }

  // ------------------------------------------------------------------
  // Detail view
  // ------------------------------------------------------------------
  function renderDetailView(col) {
    var s = document.getElementById('cpDetail');
    if (!s || !state.detailCard) return;
    var card = state.detailCard;
    var t = TYPES[card.type] || TYPES.fire;
    var owned = isOwned(col, card.id);
    var foil = isFoil(col, card.id);
    var sHtml = (
      '<div class="cp-detail-card">' +
      '<button type="button" class="cp-close" onclick="CardPacksUI.closeDetail()">×</button>' +
      '<div class="cp-card' + (foil ? ' cp-foil' : '') + '" style="border-color:' + rarityBorder(card.rarity) + ';">' +
      '<div class="cp-card-inner">' +
      '<div class="cp-card-face cp-card-front">' +
      '<div class="cp-rarity">' + card.rarity + '</div>' +
      '<div class="cp-type" style="background:' + t.color + '">' + t.name + '</div>' +
      '<h3>' + escapeHtml(card.name) + '</h3>' +
      '<div class="cp-creature">' + escapeHtml(card.creature) + '</div>' +
      '<div class="cp-power">' + card.power + '</div>' +
      '<p class="cp-flavor">' + escapeHtml(card.flavor) + '</p>' +
      '<div class="cp-meta"><span>Type: ' + t.name + '</span> <span>Rarity: ' + card.rarity + '</span> <span>Power: ' + card.power + '</span></div>' +
      '</div>' +
      '<div class="cp-card-face cp-card-back"></div>' +
      '</div>' +
      '</div>' +
      '<p>' + (owned ? 'In your collection' + (foil ? ' (foil)' : '') : 'Not yet owned') + '</p>' +
      '</div>'
    );
    s.innerHTML = sHtml;
  }

  function showDetail(card) { state.detailCard = card; goView('detail'); }
  function closeDetail() { state.detailCard = null; goView('album'); }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  window.CardPacksUI = {
    openPack: openPack,
    openAlbum: openAlbum,
    showDetail: showDetail,
    closeDetail: closeDetail,
    goView: goView,
    render: render,
    initUI: initUI,
    cpSignedIn: cpSignedIn,
    cpUsername: cpUsername,
    cpSyncCollection: cpSyncCollection,
    cpPushCollection: cpPushCollection,
    cpPullCollection: cpPullCollection
  };

})();

