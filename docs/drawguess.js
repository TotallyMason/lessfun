/* Draw & Guess — lazy-loaded module. */
/* ============================================================
   Draw & Guess — live public drawing game
   ============================================================ */
const DG_WORDS = [
    'merlion', 'hdb', 'mrt', 'durian', 'laksa', 'satay', 'kopi', 'kaya', 'otter', 'supertree',
    'umbrella', 'slippers', 'laptop', 'sunflower', 'fishball', 'mooncake', 'dragon', 'mermaid', 'pirate', 'rocket',
    'volcano', 'penguin', 'giraffe', 'octopus', 'dinosaur', 'robot', 'wizard', 'castle', 'rainbow', 'snowman',
    'pumpkin', 'ghost', 'vampire', 'werewolf', 'skeleton', 'witch', 'cauldron', 'broom', 'potion',
    'treasure', 'island', 'coconut', 'pineapple', 'watermelon', 'strawberry', 'banana', 'carrot', 'broccoli', 'pizza',
    'burger', 'sushi', 'noodles', 'dumpling', 'teapot', 'monsoon', 'lightning', 'thunder', 'cloud', 'sun',
    'moon', 'star', 'planet', 'astronaut', 'satellite', 'telescope', 'camera', 'guitar', 'piano', 'drum',
    'headphones', 'microphone', 'bicycle', 'motorcycle', 'airplane', 'helicopter', 'submarine', 'sailboat', 'train', 'bus',
    'taxi', 'signal', 'escalator', 'elevator', 'staircase', 'window', 'mirror', 'clock', 'candle', 'lamp',
    'key', 'lock', 'door', 'bridge', 'fountain', 'garden', 'playground', 'swings', 'balloon', 'kite'
];
if (document.documentElement.classList.contains('is-holiday')) {
    DG_WORDS.push('santa', 'reindeer', 'sleigh', 'snowflake', 'wreath', 'gingerbread', 'stocking', 'ornament', 'nutcracker', 'candy cane');
}
/* Additional concrete nouns that are quick to recognise and practical to
   draw. Append without reassigning DG_WORDS: it is intentionally const. */
const DG_MORE_WORDS = [
    // Animals
    'cat', 'dog', 'lion', 'tiger', 'elephant', 'zebra', 'horse', 'cow', 'pig', 'sheep',
    'goat', 'chicken', 'duck', 'goose', 'turkey', 'rabbit', 'mouse', 'rat', 'hamster', 'fox',
    'wolf', 'bear', 'panda', 'koala', 'kangaroo', 'monkey', 'gorilla', 'deer', 'moose', 'camel',
    'llama', 'hippopotamus', 'rhinoceros', 'crocodile', 'alligator', 'snake', 'turtle', 'frog', 'toad', 'lizard',
    'spider', 'ant', 'bee', 'butterfly', 'ladybug', 'snail', 'worm', 'fish', 'shark', 'whale',
    'dolphin', 'seal', 'walrus', 'crab', 'lobster', 'shrimp', 'jellyfish', 'seahorse', 'starfish', 'squid',
    'eagle', 'owl', 'parrot', 'flamingo', 'peacock', 'swan', 'crow', 'pigeon', 'woodpecker', 'bat',

    // Food and drink
    'apple', 'orange', 'pear', 'peach', 'plum', 'grapes', 'mango', 'papaya', 'lemon', 'lime',
    'cherry', 'blueberry', 'raspberry', 'blackberry', 'kiwi', 'melon', 'fig', 'avocado', 'tomato', 'potato',
    'onion', 'garlic', 'pepper', 'cucumber', 'lettuce', 'cabbage', 'spinach', 'peas', 'beans', 'corn',
    'mushroom', 'egg', 'cheese', 'bread', 'toast', 'bagel', 'croissant', 'pancake', 'waffle', 'cereal',
    'rice', 'pasta', 'spaghetti', 'lasagna', 'sandwich', 'hotdog', 'taco', 'burrito', 'nachos', 'fries',
    'chips', 'popcorn', 'pretzel', 'cookie', 'cake', 'cupcake', 'donut', 'pie', 'candy', 'chocolate',
    'lollipop', 'gelato', 'milkshake', 'smoothie', 'coffee', 'tea', 'juice', 'lemonade', 'soda', 'water',
    'milk', 'honey', 'jam', 'butter', 'salt', 'sugar',

    // Home, school and everyday objects
    'table', 'chair', 'sofa', 'bed', 'pillow', 'blanket', 'bookshelf', 'cupboard', 'drawer', 'desk',
    'stool', 'bench', 'carpet', 'curtain', 'vase', 'basket', 'bucket', 'box', 'bottle', 'cup',
    'mug', 'glass', 'plate', 'bowl', 'fork', 'knife', 'spoon', 'chopsticks', 'napkin', 'toothbrush',
    'toothpaste', 'soap', 'shampoo', 'towel', 'hairbrush', 'comb', 'scissors', 'glue', 'tape', 'stapler',
    'ruler', 'pencil', 'pen', 'crayon', 'marker', 'eraser', 'paintbrush', 'palette', 'canvas', 'paper',
    'notebook', 'book', 'newspaper', 'magazine', 'envelope', 'stamp', 'backpack', 'suitcase', 'wallet', 'purse',
    'watch', 'glasses', 'sunglasses', 'hat', 'cap', 'crown', 'helmet', 'mask', 'glove', 'scarf',
    'tie', 'belt', 'shirt', 'pants', 'shorts', 'dress', 'skirt', 'jacket', 'coat', 'sweater',
    'sock', 'shoe', 'boot', 'sandal', 'ring', 'necklace', 'bracelet', 'earrings', 'phone', 'computer',
    'keyboard', 'printer', 'monitor', 'television', 'radio', 'speaker', 'calculator', 'battery', 'charger', 'flashlight',
    'lightbulb', 'fan', 'vacuum', 'toaster', 'blender', 'microwave', 'oven', 'refrigerator', 'kettle', 'bin',

    // Transport and places
    'car', 'truck', 'van', 'ambulance', 'firetruck', 'tractor', 'scooter', 'skateboard', 'tram', 'ferry',
    'canoe', 'kayak', 'yacht', 'crane', 'bulldozer', 'spaceship', 'ufo', 'carriage', 'wagon', 'wheelchair',
    'stroller', 'parachute', 'tunnel', 'road', 'highway', 'airport', 'station', 'school', 'hospital', 'library',
    'museum', 'bakery', 'restaurant', 'hotel', 'house', 'apartment', 'barn', 'farm', 'factory', 'office',
    'shop', 'market', 'church', 'temple', 'tower', 'lighthouse', 'igloo', 'tent', 'cabin', 'cottage',
    'skyscraper', 'stadium', 'aquarium', 'zoo', 'circus',

    // Nature and weather
    'tree', 'leaf', 'flower', 'rose', 'tulip', 'daisy', 'orchid', 'cactus', 'bamboo', 'grass',
    'acorn', 'seed', 'branch', 'root', 'rock', 'stone', 'sand', 'pebble', 'mountain', 'hill',
    'valley', 'river', 'lake', 'ocean', 'sea', 'beach', 'desert', 'forest', 'jungle', 'waterfall',
    'glacier', 'iceberg', 'cave', 'cliff', 'wave', 'rain', 'snow', 'ice', 'wind', 'storm',
    'hurricane', 'tornado', 'cyclone', 'flood', 'drought', 'fog', 'mist', 'dew', 'frost', 'comet',
    'meteor', 'eclipse', 'galaxy', 'universe', 'orbit',

    // Sports, activities and instruments
    'soccer', 'football', 'basketball', 'baseball', 'tennis', 'badminton', 'volleyball', 'hockey', 'golf', 'rugby',
    'cricket', 'bowling', 'boxing', 'wrestling', 'karate', 'judo', 'fencing', 'archery', 'swimming', 'diving',
    'surfing', 'sailing', 'skiing', 'snowboarding', 'skating', 'cycling', 'running', 'jumping', 'climbing', 'dancing',
    'singing', 'yoga', 'camping', 'fishing', 'hiking', 'chess', 'checkers', 'dominoes', 'darts', 'billiards',
    'violin', 'cello', 'trumpet', 'trombone', 'saxophone', 'flute', 'clarinet', 'harp', 'banjo', 'ukulele',
    'accordion', 'xylophone', 'tambourine',

    // People and professions
    'doctor', 'nurse', 'dentist', 'teacher', 'student', 'scientist', 'chef', 'baker', 'farmer', 'fisherman',
    'police', 'firefighter', 'soldier', 'sailor', 'pilot', 'driver', 'mechanic', 'engineer', 'builder', 'plumber',
    'electrician', 'carpenter', 'painter', 'artist', 'musician', 'singer', 'dancer', 'actor', 'photographer', 'journalist',
    'judge', 'lawyer', 'barber', 'tailor', 'cashier', 'waiter', 'waitress', 'athlete', 'referee', 'king',
    'queen', 'prince', 'princess', 'knight', 'ninja', 'samurai', 'cowboy', 'clown', 'magician', 'fairy',

    // Fantasy
    'unicorn', 'phoenix', 'centaur', 'pegasus', 'elf', 'gnome', 'troll', 'ogre', 'goblin', 'zombie',
    'angel', 'demon', 'genie', 'sphinx', 'cyclops', 'minotaur', 'hydra', 'kraken'
];
DG_MORE_WORDS.forEach(function (word) {
    if (DG_WORDS.indexOf(word) === -1) DG_WORDS.push(word);
});
const DG_COLORS = ['#ffffff', '#111111', '#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#ff7b00'];
let drawGame = {
    channel: null,
    id: '',
    name: '',
    players: {},
    word: '',
    drawerId: '',
    roundEnd: 0,
    nextRoundAt: 0,
    roundId: '',
    endedRoundId: '',
    timer: 0,
    drawing: false,
    lastPoint: null,
    color: '#ffffff',
    size: 4,
    eraser: false,
    scores: {},
    guesses: {},
    roundActive: false,
    miloTimer: 0,
    miloGuessedRound: '',
    miloBusyGuess: false,
    miloHistory: [],
    miloCooldownUntil: 0,
    miloGuessTimer: 0,
    miloRandomTimer: 0,
    lastDrawAt: 0,
    miloDrawing: false,
    lastHeliosLookAt: 0,
    miloWaitingLogged: false
};

function dgId() {
    return 'dg-' + Math.random().toString(36).slice(2, 10);
}

function dgName() {
    if (currentUser && currentUser.type === 'user' && currentUser.username) return currentUser.username;
    return 'Guest-' + Math.random().toString(36).slice(2, 6);
}

const DG_ROUND_MS = 60000;
const DG_BETWEEN_ROUNDS_MS = 4000;
const MILO_DG_URL = 'http://totallymason.wispbyte.app:12428/predict';

/* There is no visible host. One deterministic coordinator starts rounds
   so two browsers cannot start different rounds at the same time. The
   current drawer, rather than a host, validates guesses. */
function dgIsRoundCoordinator() {
    var list = dgPlayersSorted();
    return !!list.length && list[0].id === drawGame.id;
}

function dgIsDrawer() {
    return drawGame.drawerId === drawGame.id && drawGame.roundActive;
}

function dgSetStatus(text) {
    var el = document.getElementById('dgStatus');
    if (el) el.textContent = text || '';
}

function dgSend(event, payload) {
    if (!drawGame.channel) return;
    try {
        var sent = drawGame.channel.send({ type: 'broadcast', event: event, payload: payload });
        if (sent && sent.catch) sent.catch(function () {});
    } catch (e) {}
}

function dgPlayersSorted() {
    return Object.keys(drawGame.players).map(function (id) {
        var p = drawGame.players[id];
        return { id: id, name: p.name || 'Player', joinedAt: p.joinedAt || 0, score: drawGame.scores[id] || 0 };
    }).sort(function (a, b) {
        return (a.joinedAt - b.joinedAt) || a.id.localeCompare(b.id);
    });
}

function dgRenderPlayers() {
    var listEl = document.getElementById('dgPlayers');
    if (!listEl) return;
    var list = dgPlayersSorted();
    listEl.innerHTML = list.map(function (p) {
        var tags = [];
        if (p.id === drawGame.drawerId) tags.push('drawing');
        if (p.id === drawGame.id) tags.push('you');
        return '<div class="dg-player' + (p.id === drawGame.id ? ' is-me' : '') + (p.id === drawGame.drawerId ? ' is-drawing' : '') + '">' +
            '<span class="dg-avatar">' + escapeHtml(p.name.charAt(0).toUpperCase()) + '</span>' +
            '<span class="dg-player-name">' + escapeHtml(p.name) + '</span>' +
            '<span class="dg-player-score">' + p.score + '</span>' +
            (tags.length ? '<small>' + tags.join(' · ') + '</small>' : '') +
        '</div>';
    }).join('') || '<p class="dg-empty">Connecting…</p>';

    var banner = document.getElementById('dgDrawerBanner');
    if (banner) {
        if (drawGame.roundActive && drawGame.drawerId) {
            var drawer = list.find(function (p) { return p.id === drawGame.drawerId; });
            banner.textContent = '✏️ ' + (drawer ? drawer.name : 'A player') + ' is drawing' + (dgIsDrawer() ? ' — that is you!' : '');
            banner.classList.add('is-active');
        } else {
            banner.textContent = list.length >= 2 ? 'Next round starts automatically…' : 'Waiting for 2 players…';
            banner.classList.remove('is-active');
        }
    }
}

function dgRenderWord() {
    var el = document.getElementById('dgWord');
    if (!el) return;
    if (!drawGame.roundActive) {
        el.textContent = drawGame.word ? 'Word: ' + drawGame.word : 'Waiting for a round…';
        return;
    }
    if (dgIsDrawer()) el.textContent = drawGame.word;
    else el.textContent = drawGame.word.split('').map(function () { return '_'; }).join(' ');
    var banner = document.getElementById('dgDrawerBanner');
    if (banner && drawGame.roundActive) {
        var list = dgPlayersSorted();
        var drawer = list.find(function (p) { return p.id === drawGame.drawerId; });
        banner.textContent = '✏️ ' + (drawer ? drawer.name : 'A player') + ' is drawing' + (dgIsDrawer() ? ' — that is you!' : '');
        banner.classList.add('is-active');
    }
}

function dgAppendChat(name, text, system) {
    var chat = document.getElementById('dgChat');
    if (!chat) return;
    var row = document.createElement('div');
    row.className = 'dg-chat-row' + (system ? ' is-system' : '');
    row.innerHTML = system ? escapeHtml(text) : '<b>' + escapeHtml(name) + '</b> ' + escapeHtml(text);
    chat.appendChild(row);
    while (chat.children.length > 5) chat.removeChild(chat.firstChild);
    chat.scrollTop = chat.scrollHeight;
}

function dgCanvasPoint(e) {
    var canvas = document.getElementById('dgCanvas');
    if (!canvas) return null;
    var r = canvas.getBoundingClientRect();
    return {
        x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))
    };
}

function dgDrawLine(x1, y1, x2, y2, color, size, erase) {
    drawGame.lastDrawAt = Date.now();
    var canvas = document.getElementById('dgCanvas');
    if (!canvas) return;
    var g = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    g.save();
    g.strokeStyle = erase ? '#0b1018' : color;
    g.lineWidth = size * (w / 900);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x1 * w, y1 * h);
    g.lineTo(x2 * w, y2 * h);
    g.stroke();
    g.restore();
}

function dgClearCanvas() {
    var canvas = document.getElementById('dgCanvas');
    if (!canvas) return;
    var g = canvas.getContext('2d');
    g.fillStyle = '#0b1018';
    g.fillRect(0, 0, canvas.width, canvas.height);
}

function dgMaybeStartRound() {
    if (drawGame.roundActive || !supabaseClient) return;
    var list = dgPlayersSorted();
    if (list.length < 2) {
        drawGame.nextRoundAt = 0;
        dgSetStatus('Waiting for 2 players…');
        return;
    }
    if (drawGame.nextRoundAt && Date.now() < drawGame.nextRoundAt) return;
    if (dgIsRoundCoordinator()) dgStartRound();
}

function dgStartRound() {
    if (drawGame.roundActive || !supabaseClient || !dgIsRoundCoordinator()) return;
    var list = dgPlayersSorted();
    if (list.length < 2) { dgSetStatus('Waiting for 2 players…'); return; }
    var candidates = list.filter(function (p) { return p.id !== drawGame.drawerId; });
    if (!candidates.length) candidates = list;
    var drawer = candidates[Math.floor(Math.random() * candidates.length)];
    var word = DG_WORDS[Math.floor(Math.random() * DG_WORDS.length)];
    drawGame.word = word;
    drawGame.drawerId = drawer.id;
    drawGame.roundId = drawer.id + '-' + Date.now();
    drawGame.endedRoundId = '';
    drawGame.roundActive = true;
    drawGame.roundEnd = Date.now() + DG_ROUND_MS;
    drawGame.nextRoundAt = 0;
    drawGame.guesses = {};
    drawGame.miloHistory = [];
    drawGame.lastDrawAt = Date.now();
    dgSend('dg-round', {
        roundId: drawGame.roundId,
        word: word,
        drawerId: drawer.id,
        endsAt: drawGame.roundEnd,
        scores: drawGame.scores
    });
    dgClearCanvas();
    dgRenderWord();
    dgRenderPlayers();
    dgAppendChat('', 'New round! ' + drawer.name + ' is drawing.', true);
    dgSetStatus('60 seconds. Drawer: ' + drawer.name);
    if (drawer.id === 'helios') { dgHeliosStartDrawing(); }
}

function dgShowRoundEnd(payload) {
    var roundId = payload.roundId || drawGame.roundId;
    // Ignore an old end event arriving after a newer round has begun, and
    // ignore a duplicate echo of an end already shown on this browser.
    if (drawGame.roundActive && payload.roundId && payload.roundId !== drawGame.roundId) return;
    if (roundId && drawGame.endedRoundId === roundId) return;
    drawGame.endedRoundId = roundId;
    drawGame.roundActive = false;
    drawGame.miloDrawing = false;
    drawGame.nextRoundAt = Number(payload.nextRoundAt) || (Date.now() + DG_BETWEEN_ROUNDS_MS);
    drawGame.scores = payload.scores || drawGame.scores;
    dgRenderWord();
    dgRenderPlayers();
    dgAppendChat('', 'Round over. The word was "' + (payload.word || drawGame.word) + '".', true);
    setTimeout(function () { dgHeliosRevealReaction(payload.word || drawGame.word); }, 300);
    dgSetStatus(payload.reason === 'guessed' ? 'Guessed! Next round in 4 seconds.' :
        (payload.reason === 'timeout' ? 'Time up! Next round in 4 seconds.' : 'Drawer left. Next round in 4 seconds.'));
}

function dgEndRound(reason) {
    if (!drawGame.roundActive) return;
    var payload = {
        roundId: drawGame.roundId,
        word: drawGame.word,
        scores: drawGame.scores,
        reason: reason || 'timeout',
        nextRoundAt: Date.now() + DG_BETWEEN_ROUNDS_MS
    };
    dgSend('dg-end', payload);
    dgShowRoundEnd(payload);
}

function dgHandleGuess(payload) {
    if (!drawGame.roundActive || payload.id === drawGame.drawerId) return;
    if (drawGame.guesses[payload.id]) return;
    var guess = String(payload.text || '').trim().toLowerCase();
    if (!guess) return;
    dgAppendChat(payload.name, payload.text, false);
    var gtext = String(payload.text || '').trim();
    drawGame.miloHistory.push(payload.name + ': ' + gtext);
    if (drawGame.miloHistory.length > 10) drawGame.miloHistory.shift();
    if (dgIsRoundCoordinator()) {
        dgHeliosChat(payload.text, payload.name);
    }
    // The drawer is the only client that validates the word. This avoids
    // several browsers awarding the same first correct guess.
    var isDrawerClient = dgIsDrawer() || (drawGame.drawerId === 'helios' && dgIsRoundCoordinator());
    if (!isDrawerClient || guess !== drawGame.word.toLowerCase()) return;
    drawGame.guesses[payload.id] = true;
    drawGame.scores[payload.id] = (drawGame.scores[payload.id] || 0) + 1;
    drawGame.scores[drawGame.drawerId] = (drawGame.scores[drawGame.drawerId] || 0) + 1;
    dgSend('dg-correct', {
        roundId: drawGame.roundId,
        id: payload.id,
        name: payload.name,
        scores: drawGame.scores
    });
    dgAppendChat('', payload.name + ' guessed it!', true);
    dgRenderPlayers();
    dgEndRound('guessed');
}

function dgDownloadModel() {
    var url = 'model/quickdraw_model.tflite';
    var a = document.createElement('a');
    a.href = url;
    a.download = 'quickdraw_model.tflite';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    dgAppendChat('', 'Downloading Helios model…', true);
}

async function dgHeliosChat(userText, userName) {
    if (drawGame.miloBusyGuess) return;
    drawGame.miloBusyGuess = true;
    try {
        var prompt = 'You are Helios playing Draw & Guess. The drawer is ' + (dgPlayersSorted().find(function(p){return p.id===drawGame.drawerId;})||{}).name + '. The word is hidden. ' + userName + ' said: "' + userText + '". Reply in character, short, playful, maybe caps. Emojis allowed. Conversation so far: ' + (drawGame.miloHistory.join(' | ') || 'none');
        var messages = [{ role: 'user', content: prompt }];
        var res = await miloRequest({ model: 'nemotron-3.5-lightning-30b-a3b', messages: messages, temperature: 0.8, max_tokens: 80, reasoning_effort: 'low' });
        var data = await miloReadResponse(res);
        var text = '';
        if (data && data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        text = String(text).trim();
        if (text) {
            drawGame.miloHistory.push('Helios: ' + text);
            if (drawGame.miloHistory.length > 8) drawGame.miloHistory.shift();
            dgAppendChat('Helios', text, false);
        }
    } catch (e) {
        dgAppendChat('', 'Helios error: ' + (e && e.message ? e.message : e), true);
    } finally {
        drawGame.miloBusyGuess = false;
        drawGame.miloCooldownUntil = Date.now() + 1500;
    }
}

async function dgHeliosGuess() {
    if (!drawGame.roundActive) return;
    if (drawGame.drawerId === 'helios') return;
    if (drawGame.miloBusyGuess) return;
    if (Date.now() < drawGame.miloCooldownUntil) return;
    var inactive = !drawGame.lastDrawAt || (Date.now() - drawGame.lastDrawAt) >= 2000;
    var forced = !drawGame.lastHeliosLookAt || (Date.now() - drawGame.lastHeliosLookAt) >= 6000;
    if (!inactive && !forced) return;
    drawGame.lastHeliosLookAt = Date.now();
    var canvas = document.getElementById('dgCanvas');
    if (!canvas) return;
    drawGame.miloBusyGuess = true;
    dgAppendChat('Helios', 'hmm, let me look…', false);
    try {
        var tmp = document.createElement('canvas');
        tmp.width = 128; tmp.height = 72;
        var tg = tmp.getContext('2d');
        tg.drawImage(canvas, 0, 0, 256, 144);
        var dataUrl = tmp.toDataURL('image/png');
        var b64 = dataUrl.split(',')[1];
        var prompt = 'You are Helios playing Draw & Guess. Look at the drawing. Guess what it is in exactly one word. No punctuation, no emojis, no extra text. Conversation so far: ' + (drawGame.miloHistory.join(' | ') || 'none');
        var messages = [{ role: 'user', content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64 } }
        ] }];
        var res = await miloRequest({ model: 'nemotron-3.5-super-vl-120b-a12b', messages: messages, temperature: 0.7, max_tokens: 280, reasoning_effort: 'low' });
        var data = await miloReadResponse(res);
        var text = '';
        if (data && data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        text = String(text).trim().split(/\s+/)[0].replace(/[^a-zA-Z0-9-]/g, '');
        if (text) {
            drawGame.miloHistory.push('Helios: ' + text);
            if (drawGame.miloHistory.length > 6) drawGame.miloHistory.shift();
            dgAppendChat('Helios', text, false);
        } else {
            dgAppendChat('', 'Helios had no guess.', true);
        }
    } catch (e) {
        dgAppendChat('', 'Helios error: ' + (e && e.message ? e.message : e), true);
    }
    finally {
        drawGame.miloBusyGuess = false;
        drawGame.miloCooldownUntil = Date.now() + 2000;
    }
}

async function dgHeliosRandomTalk() {
    if (!drawGame.roundActive) return;
    if (drawGame.miloBusyGuess) return;
    drawGame.miloBusyGuess = true;
    try {
        var drawerName = (dgPlayersSorted().find(function (p) { return p.id === drawGame.drawerId; }) || {}).name || 'someone';
        var prompt = 'You are Helios playing Draw & Guess. The drawer is ' + drawerName + '. The word is hidden. Say one short playful line to the room (caps, tease, or hype). Do not reveal the word. Conversation so far: ' + (drawGame.miloHistory.join(' | ') || 'none');
        var messages = [{ role: 'user', content: prompt }];
        var res = await miloRequest({ model: 'nemotron-3.5-lightning-30b-a3b', messages: messages, temperature: 0.9, max_tokens: 60, reasoning_effort: 'low' });
        var data = await miloReadResponse(res);
        var text = '';
        if (data && data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        text = String(text).trim();
        if (text) {
            drawGame.miloHistory.push('Helios: ' + text);
            if (drawGame.miloHistory.length > 8) drawGame.miloHistory.shift();
            dgAppendChat('Helios', text, false);
        }
    } catch (e) {
        dgAppendChat('', 'Helios error: ' + (e && e.message ? e.message : e), true);
    } finally {
        drawGame.miloBusyGuess = false;
        drawGame.miloCooldownUntil = Date.now() + 2000;
    }
}

async function dgHeliosRevealReaction(word) {
    if (drawGame.miloBusyGuess) {
        setTimeout(function () { dgHeliosRevealReaction(word); }, 1000);
        return;
    }
    drawGame.miloBusyGuess = true;
    try {
        var prompt = 'You are Helios playing Draw & Guess. The round just ended. The word was "' + word + '". React playfully in one or two short sentences, maybe caps or a roast. Conversation so far: ' + (drawGame.miloHistory.join(' | ') || 'none');
        var messages = [{ role: 'user', content: prompt }];
        var res = await miloRequest({ model: 'nemotron-3.5-lightning-30b-a3b', messages: messages, temperature: 0.9, max_tokens: 60, reasoning_effort: 'low' });
        var data = await miloReadResponse(res);
        var text = '';
        if (data && data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        text = String(text).trim();
        if (text) {
            dgAppendChat('Helios', text, false);
            drawGame.miloHistory.push('Helios: ' + text);
        }
    } catch (e) {
        dgAppendChat('', 'Helios error: ' + (e && e.message ? e.message : e), true);
    } finally {
        drawGame.miloBusyGuess = false;
        drawGame.miloCooldownUntil = Date.now() + 2000;
    }
}

async function dgHeliosDrawerHint() {
    if (!drawGame.roundActive || drawGame.drawerId !== 'helios') return;
    if (drawGame.miloBusyGuess) return;
    drawGame.miloBusyGuess = true;
    try {
        var prompt = 'You are Helios drawing the word "' + drawGame.word + '" in Draw & Guess. Give one short vague hint in chat. Do not reveal the word. Playful, maybe caps.';
        var messages = [{ role: 'user', content: prompt }];
        var res = await miloRequest({ model: 'nemotron-3.5-lightning-30b-a3b', messages: messages, temperature: 0.9, max_tokens: 50, reasoning_effort: 'low' });
        var data = await miloReadResponse(res);
        var text = '';
        if (data && data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        text = String(text).trim();
        if (text) dgAppendChat('Helios', text, false);
    } catch (e) {
        dgAppendChat('', 'Helios error: ' + (e && e.message ? e.message : e), true);
    } finally {
        drawGame.miloBusyGuess = false;
        drawGame.miloCooldownUntil = Date.now() + 2000;
    }
}

async function dgHeliosPlanDrawing(word) {
    try {
        var prompt = 'Draw the word "' + word + '" as a simple picture. Output ONLY a JSON array of commands. Each command: {"type":"line","x1":0-1,"y1":0-1,"x2":0-1,"y2":0-1,"color":"#hex","size":number} or {"type":"circle","x":0-1,"y":0-1,"r":0-1,"color":"#hex","size":number} or {"type":"rect","x":0-1,"y":0-1,"w":0-1,"h":0-1,"color":"#hex","size":number}. 8 to 20 commands. No text, no explanation.';
        var res = await miloRequest({ model: 'nemotron-3.5-lightning-30b-a3b', messages: [{ role: 'user', content: prompt }], temperature: 0.4, max_tokens: 900, reasoning_effort: 'low' });
        var data = await miloReadResponse(res);
        var text = '';
        if (data && data.choices && data.choices[0] && data.choices[0].message) text = data.choices[0].message.content || '';
        var m = String(text).match(/\[[\s\S]*\]/);
        if (!m) return null;
        var arr = JSON.parse(m[0]);
        if (!Array.isArray(arr)) return null;
        return arr;
    } catch (e) { return null; }
}

function dgDrawShape(s) {
    var canvas = document.getElementById('dgCanvas');
    if (!canvas || !s) return;
    var g = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    g.save();
    g.strokeStyle = s.color || '#ffffff';
    g.lineWidth = (Number(s.size) || 3) * (w / 900);
    g.beginPath();
    if (s.type === 'circle') g.arc((Number(s.x)||0)*w, (Number(s.y)||0)*h, (Number(s.r)||0.1)*Math.min(w,h), 0, Math.PI*2);
    else if (s.type === 'rect') g.rect((Number(s.x)||0)*w, (Number(s.y)||0)*h, (Number(s.w)||0.1)*w, (Number(s.h)||0.1)*h);
    g.stroke();
    g.restore();
    drawGame.lastDrawAt = Date.now();
}

function dgHeliosStartDrawing() {
    drawGame.miloDrawing = true;
    dgClearCanvas();
    try { dgSend('dg-clear', { id: 'helios', name: 'Helios' }); } catch (e) {}
    (async function run() {
        var plan = await dgHeliosPlanDrawing(drawGame.word);
        if (!Array.isArray(plan)) {
            plan = [];
            for (var i = 0; i < 12; i++) plan.push({ type: 'line', x1: Math.random(), y1: Math.random(), x2: Math.random(), y2: Math.random(), color: '#ffffff', size: 3 });
        }
        var i = 0;
        while (drawGame.miloDrawing && drawGame.roundActive && drawGame.drawerId === 'helios' && i < plan.length) {
            var cmd = plan[i++];
            if (!cmd) continue;
            if (cmd.type === 'line') {
                var x1=Number(cmd.x1)||0, y1=Number(cmd.y1)||0, x2=Number(cmd.x2)||0, y2=Number(cmd.y2)||0;
                var color=cmd.color||'#ffffff', size=Number(cmd.size)||3;
                dgDrawLine(x1,y1,x2,y2,color,size,false);
                try { dgSend('dg-line', { x1:x1,y1:y1,x2:x2,y2:y2,color:color,size:size,erase:false }); } catch(e){}
            } else {
                dgDrawShape(cmd);
                try { dgSend('dg-shape', { id:'helios', shape: cmd }); } catch(e){}
            }
            if (i % 6 === 0) dgHeliosDrawerHint();
            await new Promise(function (r) { setTimeout(r, 450); });
        }
    })();
}

function dgMpClient() {
    try {
        if (typeof nasWs !== 'undefined' && nasWs && nasWs.enabled) return nasWs;
    } catch (e) {}
    return supabaseClient;
}

function dgConnect() {
    if (!dgMpClient()) { dgSetStatus('Draw & Guess needs a connection.'); return; }
    drawGame.id = dgId();
    drawGame.name = dgName();
    drawGame.channel = dgMpClient().channel('lessfun-drawguess-public', {
        config: { presence: { key: drawGame.id } }
    });
    drawGame.channel.on('presence', { event: 'sync' }, function () {
        var state = drawGame.channel.presenceState() || {};
        drawGame.players = {};
        Object.keys(state).forEach(function (key) {
            (state[key] || []).forEach(function (meta) {
                drawGame.players[key] = { name: meta.name || key, joinedAt: meta.joinedAt || 0 };
            });
        });
        drawGame.players['helios'] = { name: 'Helios', joinedAt: Number.MAX_SAFE_INTEGER };
        if (drawGame.scores['Helios'] === undefined) drawGame.scores['Helios'] = 0;
        var sorted = dgPlayersSorted();
        // Recover automatically if the drawer leaves or the room drops
        // below two players. No one has to assume a host role.
        if (drawGame.roundActive && (sorted.length < 2 || !drawGame.players[drawGame.drawerId])) {
            dgShowRoundEnd({
                roundId: drawGame.roundId,
                word: drawGame.word,
                scores: drawGame.scores,
                reason: 'drawer-left',
                nextRoundAt: Date.now() + DG_BETWEEN_ROUNDS_MS
            });
        }
        dgRenderPlayers();
        dgRenderWord();
        dgMaybeStartRound();
    });
    drawGame.channel.on('broadcast', { event: 'dg-line' }, function (msg) {
        var p = msg.payload || {};
        dgDrawLine(p.x1, p.y1, p.x2, p.y2, p.color, p.size, p.erase);
    });
    drawGame.channel.on('broadcast', { event: 'dg-clear' }, function (msg) {
        var p = msg.payload || {};
        if (p.id !== drawGame.id) {
            dgAppendChat('', (p.name || 'Someone') + ' cleared the board!', true);
        }
        dgClearCanvas();
    });
    drawGame.channel.on('broadcast', { event: 'dg-shape' }, function (msg) {
        var p = msg.payload || {};
        if (p.id === drawGame.id) return;
        dgDrawShape(p.shape || {});
    });
    drawGame.channel.on('broadcast', { event: 'dg-round' }, function (msg) {
        var p = msg.payload || {};
        drawGame.word = p.word || '';
        drawGame.drawerId = p.drawerId || '';
        drawGame.roundId = p.roundId || (drawGame.drawerId + '-' + p.endsAt);
        drawGame.endedRoundId = '';
        drawGame.roundEnd = p.endsAt || 0;
        drawGame.nextRoundAt = 0;
        drawGame.scores = p.scores || drawGame.scores;
        drawGame.roundActive = true;
        drawGame.guesses = {};
        drawGame.miloHistory = [];
        dgClearCanvas();
        dgRenderWord();
        dgRenderPlayers();
        dgAppendChat('', 'New round! The word has ' + drawGame.word.length + ' letters.', true);
        dgSetStatus('60 seconds. Drawing in progress.');
        if (drawGame.drawerId === 'helios' && dgIsRoundCoordinator()) { dgHeliosStartDrawing(); }
    });
    drawGame.channel.on('broadcast', { event: 'dg-end' }, function (msg) {
        dgShowRoundEnd(msg.payload || {});
    });
    drawGame.channel.on('broadcast', { event: 'dg-guess' }, function (msg) { dgHandleGuess(msg.payload || {}); });
    drawGame.channel.on('broadcast', { event: 'dg-correct' }, function (msg) {
        var p = msg.payload || {};
        if (p.roundId && drawGame.roundId && p.roundId !== drawGame.roundId) return;
        drawGame.scores = p.scores || drawGame.scores;
        if (p.id && !drawGame.guesses[p.id]) {
            drawGame.guesses[p.id] = true;
            dgAppendChat('', (p.name || 'Player') + ' guessed it!', true);
        }
        dgRenderPlayers();
    });
    drawGame.channel.subscribe(function (status) {
        if (status === 'SUBSCRIBED') {
            drawGame.channel.track({ name: drawGame.name, joinedAt: Date.now() });
            dgSetStatus('Connected. Waiting for players…');
            dgAppendChat('', 'Helios connected. Waiting for round…', true);
        }
    });
    clearInterval(drawGame.timer);
    drawGame.timer = setInterval(function () {
        var t = document.getElementById('dgTimer');
        if (drawGame.roundActive) {
            var left = Math.max(0, Math.ceil((drawGame.roundEnd - Date.now()) / 1000));
            if (t) t.textContent = left + 's';
            if (left <= 0 && dgIsDrawer()) dgEndRound('timeout');
        } else {
            var next = drawGame.nextRoundAt ? Math.max(0, Math.ceil((drawGame.nextRoundAt - Date.now()) / 1000)) : 0;
            if (t) t.textContent = next ? next + 's' : '--';
            dgMaybeStartRound();
        }
    }, 250);
    clearInterval(drawGame.miloGuessTimer);
    drawGame.miloGuessTimer = setInterval(function () {
        if (!drawGame.roundActive) {
            if (!drawGame.miloWaitingLogged) { dgAppendChat('', 'Helios waiting for round…', true); drawGame.miloWaitingLogged = true; }
            return;
        }
        drawGame.miloWaitingLogged = false;
        dgHeliosGuess();
    }, 2000);
    clearInterval(drawGame.miloRandomTimer);
    drawGame.miloRandomTimer = setInterval(function () {
        if (!drawGame.roundActive) return;
        if (Math.random() > 0.9) return;
        dgHeliosRandomTalk();
    }, 5000);
}

function dgDestroy() {
    if (drawGame.timer) { clearInterval(drawGame.timer); drawGame.timer = 0; }
    if (drawGame.miloTimer) { clearInterval(drawGame.miloTimer); drawGame.miloTimer = 0; }
    if (drawGame.miloGuessTimer) { clearInterval(drawGame.miloGuessTimer); drawGame.miloGuessTimer = 0; }
    if (drawGame.miloRandomTimer) { clearInterval(drawGame.miloRandomTimer); drawGame.miloRandomTimer = 0; }
    var dgClient = dgMpClient();
    if (drawGame.channel && dgClient) {
        try { drawGame.channel.untrack(); } catch (e) {}
        try { dgClient.removeChannel(drawGame.channel); } catch (e) {}
    }
    drawGame.channel = null;
    drawGame.players = {};
    drawGame.roundActive = false;
    drawGame.miloDrawing = false;
    drawGame.nextRoundAt = 0;
    drawGame.roundId = '';
    drawGame.endedRoundId = '';
}

function openDrawGuessGame() {
    if (arcadeMp.connected) arcadeMpLeave(true);
    if (window.Games3D) window.Games3D.stop();
    dgDestroy();
    currentGameId = 8;
    document.getElementById('modalGameTitle').textContent = 'Draw & Guess';
    var body = document.getElementById('modalGameBody');
    body.innerHTML =
        '<div class="dg-wrap">' +
            '<div class="dg-head">' +
                '<div><span class="dg-kicker">LESSFUN · DRAW & GUESS</span><strong id="dgWord">Waiting for a round…</strong></div>' +
                '<div class="dg-clock"><small>TIME</small><span class="dg-timer" id="dgTimer">--</span></div>' +
            '</div>' +
            '<div class="dg-drawer-banner" id="dgDrawerBanner">Waiting for players…</div>' +
            '<div class="dg-main">' +
                '<canvas id="dgCanvas" class="dg-canvas" width="900" height="520"></canvas>' +
                '<aside class="dg-side">' +
                    '<div class="dg-players" id="dgPlayers"><p class="dg-empty">Connecting…</p></div>' +
                    '<div class="dg-chat" id="dgChat"></div>' +
                    '<form class="dg-guess-form" onsubmit="event.preventDefault();dgSubmitGuess();">' +
                        '<input id="dgGuess" type="text" maxlength="80" placeholder="Type your guess…" autocomplete="off">' +
                        '<button type="submit">Send</button>' +
                    '</form>' +
                    '<div class="dg-status" id="dgStatus"></div>' +
                '</aside>' +
            '</div>' +
            '<div class="dg-tools">' +
                '<div class="dg-colors" id="dgColors"></div>' +
                '<div class="dg-sizes"><button type="button" onclick="dgSetSize(2)">S</button><button type="button" onclick="dgSetSize(4)">M</button><button type="button" onclick="dgSetSize(8)">L</button></div>' +
                '<button type="button" class="dg-tool" onclick="dgToggleEraser()">Eraser</button>' +
                '<button type="button" class="dg-tool" onclick="dgClear()">Clear</button>' +
                '<button type="button" class="dg-tool" onclick="closeGame()">Leave</button>' +
            '</div>' +
        '</div>';
    document.getElementById('gameModal').style.display = 'flex';
    var colors = document.getElementById('dgColors');
    if (colors) {
        colors.innerHTML = DG_COLORS.map(function (c, i) {
            return '<button type="button" class="dg-color' + (i === 0 ? ' is-active' : '') + '" style="--swatch:' + c + '" onclick="dgSetColor(\'' + c + '\')"></button>';
        }).join('');
    }
    dgClearCanvas();
    dgConnect();
    var canvas = document.getElementById('dgCanvas');
    if (canvas) {
        canvas.addEventListener('pointerdown', dgPointerDown);
        canvas.addEventListener('pointermove', dgPointerMove);
        canvas.addEventListener('pointerup', dgPointerUp);
        canvas.addEventListener('pointercancel', dgPointerUp);
        canvas.addEventListener('pointerleave', dgPointerUp);
    }
}

function dgSetColor(color) {
    drawGame.color = color;
    drawGame.eraser = false;
    var buttons = document.querySelectorAll('.dg-color');
    for (var i = 0; i < buttons.length; i++) {
        buttons[i].classList.toggle('is-active', buttons[i].style.getPropertyValue('--swatch') === color);
    }
}

function dgSetSize(size) { drawGame.size = Number(size) || 4; }
function dgToggleEraser() { drawGame.eraser = !drawGame.eraser; }
function dgClear() {
    dgAppendChat('', drawGame.name + ' cleared the board!', true);
    dgClearCanvas();
    dgSend('dg-clear', { id: drawGame.id, name: drawGame.name });
}
function dgSubmitGuess() {
    var input = document.getElementById('dgGuess');
    if (!input) return;
    var text = String(input.value || '').trim();
    if (!text) return;
    input.value = '';
    if (dgIsDrawer()) {
        dgAppendChat(drawGame.name, text, false);
        dgSend('dg-guess', { id: drawGame.id, name: drawGame.name, text: text });
        return;
    }
    dgSend('dg-guess', { id: drawGame.id, name: drawGame.name, text: text });
    dgAppendChat(drawGame.name, text, false);
}

function dgPointerDown(e) {
    if (!dgIsDrawer()) return;
    e.preventDefault();
    drawGame.drawing = true;
    drawGame.lastPoint = dgCanvasPoint(e);
    try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
}
function dgPointerMove(e) {
    if (!drawGame.drawing || !dgIsDrawer()) return;
    var p = dgCanvasPoint(e);
    if (!p || !drawGame.lastPoint) return;
    dgDrawLine(drawGame.lastPoint.x, drawGame.lastPoint.y, p.x, p.y, drawGame.color, drawGame.size, drawGame.eraser);
    dgSend('dg-line', { x1: drawGame.lastPoint.x, y1: drawGame.lastPoint.y, x2: p.x, y2: p.y, color: drawGame.color, size: drawGame.size, erase: drawGame.eraser });
    drawGame.lastPoint = p;
}
function dgPointerUp() { drawGame.drawing = false; drawGame.lastPoint = null; }
