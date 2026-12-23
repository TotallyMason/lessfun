var MILO_API_URL = 'https://milo-proxy.masonwongyijie-c99.workers.dev';

var GAME_GUIDES = {
    'Redline GT': 'HOW TO PLAY Redline GT: You drive a supercar on a multi-lane highway. Goal: go as far as possible, collect coins, avoid crashing into traffic. Use throttle to accelerate, brake to slow, steer left/right. Shift gears (P/R/N/D) with Q/E, nitro with Shift, drift with X, change camera with C, high beams with L. Press F to toggle full self-driving (autopilot). In Santa mode you can fly with Space. Watch speed, gear, rpm, distance, coins and traffic count in the state. Avoid hitting cars; use nitro on straights; brake before tight traffic.',
    'New Vespera': 'HOW TO PLAY New Vespera: Open-city crime sandbox. Walk (WASD) or drive cars you steal (E to enter/exit, choppers too). Earn cash via jobs from the phone, heists, taxi. Wanted level rises when you commit crimes; cops chase and arrest you (jail). Use J to toggle FSD (autopilot keeps right). F to shoot, M for city map, N to clear route, Shift to sprint. Steal fast cars, do missions, escape cops, avoid jail. Track wanted, cash, hp, car health, mission stage, cops count.'
};

var running = false;
var busy = false;
var game = null;
var games = [];
var timer = null;
var pendingCapture = null;

function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

self.onmessage = function (e) {
    var msg = e.data || {};
    if (msg.type === 'start') {
        game = msg.game || null;
        games = Array.isArray(msg.games) ? msg.games : [];
        running = true;
        busy = false;
        self.postMessage({ type: 'result', reasoning: 'Starting…', actions: [], before: '', actual: '', error: null });
        setTimeout(function () {
            if (!running) return;
            step();
            timer = setInterval(step, 3000);
        }, 500);
    } else if (msg.type === 'stop') {
        running = false;
        if (timer) { clearInterval(timer); timer = null; }
        busy = false;
    } else if (msg.type === 'state') {
        if (pendingCapture) {
            var resolve = pendingCapture;
            pendingCapture = null;
            resolve(msg);
        }
    } else if (msg.type === 'actionsDone') {
        busy = false;
    }
};

async function step() {
    if (!running || busy) return;
    busy = true;
    await delay(500);
    var shotPromise = new Promise(function (resolve) {
        pendingCapture = resolve;
        setTimeout(function () { if (pendingCapture === resolve) { pendingCapture = null; resolve(null); } }, 8000);
    });
    self.postMessage({ type: 'capture' });
    var shot = await shotPromise;
    if (!shot) {
        self.postMessage({ type: 'result', reasoning: 'No state received from page — retrying', actions: [], before: '', actual: '', error: 'no-state' });
        busy = false;
        return;
    }
    var before = shot && shot.before ? String(shot.before) : '';
    var actual = shot && shot.actual ? String(shot.actual) : '';
    if (!before && actual) before = actual;
    if (!actual && before) actual = before;

    var current = game || {};
    var gameName = current.name || 'a game';
    var currentDesc = current.description || '';
    var currentControls = current.controls || 'Use the controls shown in the game.';
    var guide = GAME_GUIDES[gameName] || '';
    var allControls = games.map(function (g) { return g.name + ': ' + (g.controls || 'see game'); }).join('\n');
    var sys = 'You are Helios playing the browser game ' + gameName + '.\n' +
        'How this game works: ' + currentDesc + '\n' +
        'Controls for this game: ' + currentControls + '\n' +
        (guide ? guide + '\n' : '') +
        'Controls for every game:\n' + allControls + '\n' +
        'You receive two text state snapshots every 3 seconds: the first is 1 second before, the second is the actual current frame. Use both to understand motion.\n' +
        'Do not only use arrow keys. Use the exact keys or clicks the game needs.\n' +
        'Reply with JSON only: {"reasoning":"short reason under 80 characters","actions":[{"keys":[{"key":"ArrowUp","duration":500},{"key":"ArrowRight","duration":300}]},{"keys":["Space"],"duration":250},{"click":{"x":120,"y":80}}]}.\n' +
        'Each key can have its own duration in ms from 30 to 5000, including under 1000ms. Put multiple keys in one keys array to press them together, each with its own duration. Use multiple objects in actions to press keys in order. Use click with x and y in canvas pixels, or a CSS selector, to press a button. Output only the JSON.';

    var userContent = [
        { type: 'text', text: 'Two state snapshots of the game. The first is 1 second before. The second is the actual current frame. What should we do next?' }
    ];
    if (before) {
        userContent.push({ type: 'text', text: '1 second before:\n' + before });
    }
    if (actual) {
        userContent.push({ type: 'text', text: 'Actual now:\n' + actual });
    }

    try {
        var controller = new AbortController();
        var fetchTimer = setTimeout(function () { controller.abort(); }, 30000);
        var res = await fetch(MILO_API_URL, {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: 'nemotron-3.5-super-vl-120b-a12b',
                messages: [
                    { role: 'system', content: sys },
                    { role: 'user', content: userContent }
                ],
                temperature: 0.4,
                max_tokens: 800,
                stream: false,
                chat_template_kwargs: { enable_thinking: false }
            })
        });
        clearTimeout(fetchTimer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var data = await res.json();
        var m = data && data.choices && data.choices[0] && data.choices[0].message;
        var content = String((m && m.content) || '').trim();
        if (!content) throw new Error('No content returned');
        content = content.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
        var parsed = null;
        try {
            var start = content.indexOf('{');
            var end = content.lastIndexOf('}');
            if (start !== -1 && end > start) parsed = JSON.parse(content.slice(start, end + 1));
        } catch (e) {}
        var reasoning = (parsed && parsed.reasoning) ? String(parsed.reasoning) : 'No reasoning returned.';
        var actions = (parsed && Array.isArray(parsed.actions)) ? parsed.actions : [];
        if (!actions.length && parsed && Array.isArray(parsed.sequence)) actions = parsed.sequence;
        if (!actions.length && parsed && Array.isArray(parsed.keys) && parsed.keys.length) {
            actions = [{ keys: parsed.keys, duration: (parsed.duration ? Number(parsed.duration) : 300) }];
        }
        self.postMessage({ type: 'result', reasoning: reasoning, actions: actions, before: before, actual: actual, error: null });
    } catch (e) {
        self.postMessage({ type: 'result', reasoning: 'Error: ' + (e.message || 'request failed') + ' — retrying in 3s', actions: [], before: before, actual: actual, error: e.message || 'request failed' });
    }
}
