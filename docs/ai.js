/* LessFun — AI Chat: Mason persona, local knowledge, no API yet */
(function (global) {
    'use strict';

    var STYLE_ID = 'aiChatStyles';
    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
.ai-chat-wrap{display:flex;flex-direction:column;gap:12px;max-width:900px;margin:0 auto}
.ai-messages{flex:1;min-height:320px;max-height:60vh;overflow-y:auto;padding:14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:10px}
.ai-msg{max-width:85%;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.45;word-break:break-word;white-space:pre-wrap}
.ai-msg.user{align-self:flex-end;background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d;font-weight:600}
.ai-msg.assistant{align-self:flex-start;background:rgba(255,255,255,.08);color:#eaf4fb}
.ai-msg.assistant.typing::after{content:'▋';animation:aiBlink 1s steps(2) infinite;margin-left:2px}
@keyframes aiBlink{50%{opacity:0}}
.ai-input-row{display:flex;gap:8px;align-items:center}
.ai-input-row input{flex:1;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#eaf4fb;font:inherit;font-size:13px}
.ai-input-row button{border:0;padding:10px 18px;border-radius:10px;background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d;font:inherit;font-size:12px;font-weight:900;cursor:pointer}
.ai-status{font-size:11px;opacity:.7;text-align:center;margin:0;min-height:14px}
.ai-note{font-size:11px;opacity:.5;text-align:center;margin:0}
`;
        document.head.appendChild(style);
    }

    var messages = [];
    var typing = false;
    var wpm = 0;

    // ---- API config (fill in your key locally; never commit a real key) ----
    var MASON_API_BASE = 'https://freebuff.com/api/v1/paid';
    var MASON_API_KEY = 'fbadv_Oe3zypIDEcq9bHcMittlNM_Z63IZixXgNTcQ4ubY';
    var MASON_MODEL = 'nemotron-3.5-lightning';
    var MASON_SYSTEM = 'you are mason, the developer behind lessfun, a browser arcade. reply in lowercase only, casual, use bro and wallahi naturally, never sound like an ai. you know lessfun inside out: games, coins, store, garage, showroom, friends, settings, multiplayer, updates, controls. keep answers concise and natural, no lists unless asked.';

    function lower(s) { return String(s || '').toLowerCase(); }
    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

    // ---------- knowledge base ----------
    // each entry: test (regex) + replies (array of natural lowercase strings)
    var KB = [
        { test: /^(hi|hey|hello|yo|sup|wassup|what'?s up|howdy)\b/,
          replies: [
            "yo bro what's good. ask me anything about lessfun, i know this place inside out wallahi.",
            "hey hey. what you wanna know about lessfun? games, coins, garage, whatever, i got you.",
            "sup bro. shoot, i'm here."
          ]},
        { test: /who are you|your name|are you mason|what are you/,
          replies: [
            "i'm mason bro, the guy behind lessfun. not some ai bot, just me typing at you. wallahi.",
            "mason. that's me. built this whole arcade so yeah i know every corner of it.",
            "bro it's mason. the dev. not an ai, just fast fingers and a lot of opinions."
          ]},
        { test: /how fast|wpm|typing speed|words per minute|type so fast/,
          replies: [
            "i type at unlimited tokens per second bro, live counter shows it. never slow, wallahi.",
            "unlimited tokens per second, counter's right there while i type. never slows down.",
            "fast as hell bro. unlimited tokens/s on the live counter, never slow."
          ]},
        { test: /what games|list.*games|games.*list|all games|what can i play/,
          replies: [
            "we got redline gt (highway racer with multiplayer), tunnel rush, cube stack, snow rush, draw and guess, lucky spin, tranq arena, boeing landing, star dodger, arcade tycoon, 2048, city heat, rhythm dance, and funtutu benchmark. plus a few seasonal ones. bro there's a lot.",
            "man where do i start. redline gt is the big racer, then tunnel rush, cube stack, snow rush, draw and guess, lucky spin, tranq arena, boeing landing, star dodger, arcade tycoon, 2048, city heat, rhythm dance. pick your poison.",
            "full list: redline gt, tunnel rush, cube stack, snow rush, draw and guess, lucky spin, tranq arena, boeing landing, star dodger, arcade tycoon, 2048, city heat, rhythm dance, funtutu. that's the roster for now."
          ]},
        { test: /redline|highway|racer|racing/,
          replies: [
            "redline gt is the big one bro. six lane coastal highway, babylon plus rapier physics, traffic, ramps, coins, multiplayer rooms, gear selector with q and e, nitrous on shift, drift, santa sleigh flight. you can also do closed loop racing against 4 ai rivals. wallahi it's the best thing here.",
            "redline gt runs on babylon and rapier now. highway with traffic, checkpoints every 500m, gold coins, multiplayer 2-3 players with room codes, plus public lobbies up to 50. gears p r n d, nitrous, drift, santa flight. it's stacked.",
            "the racer. six lanes, guardrails, streetlights, suvs, semis, ramps, checkpoints, coins. multiplayer with room codes or public lobbies. manual gears, nitrous on shift, drift detection, santa sleigh for 2 seconds. yeah it's a lot."
          ]},
        { test: /tunnel/,
          replies: [
            "tunnel rush is endless neon tunnel, rotate through the gaps. simple but gets fast quick. there's public multiplayer with live score boards too.",
            "endless neon tunnel bro. thread the gaps, speed ramps up. live multiplayer score boards if you want competition.",
            "tunnel rush: rotate through gaps in a neon tunnel, speed keeps climbing. simple concept, hard to master."
          ]},
        { test: /snow rush|christmas sleigh/,
          replies: [
            "snow rush is the christmas sleigh game. collect gifts, hit candy boosts, dodge the grinch and snowstorms. holiday event thing.",
            "christmas sleigh run. collect gifts, candy boosts, survive snowstorms and the grinch. seasonal but fun.",
            "snow rush: gifts, candy boosts, snowstorms, grinch. holiday mode energy."
          ]},
        { test: /draw.?guess|drawing/,
          replies: [
            "draw and guess is live public drawing. one person draws, everyone else races to guess the word. chat and guess fast.",
            "one draws, everyone guesses. live public lobbies. first to guess wins.",
            "drawing game bro. one drawer, rest guess. simple and chaotic."
          ]},
        { test: /lucky spin|slot/,
          replies: [
            "lucky spin is a virtual coin slot machine. bets, jackpots, 60x top payout. no real money bro, just coins.",
            "slot machine with virtual coins only. bets and jackpots, 60x max. chill gambling sim.",
            "lucky spin: virtual coins, bets, jackpots. no real money involved."
          ]},
        { test: /tranq/,
          replies: [
            "tranq arena is top down tranquilizer battle. dart rivals to sleep, spend 1 energy to revive, survive to final two. solo vs bots or public lobby.",
            "top down tranquilizer showdown. put rivals to sleep, revive costs 1 energy, last two win. solo bots or multiplayer lobby.",
            "tranq arena: dart people asleep, revive with energy, survive to final two. solo or public."
          ]},
        { test: /boeing|landing|737/,
          replies: [
            "boeing landing is a 2d side view 737 landing sim. manage pitch, throttle, flaps, gear, flare over the threshold. real oleo pneumatic suspension model. every touchdown absorbed, no crash endings.",
            "side view 737 landing. pitch, throttle, flaps, gear, flare. real suspension physics with nitrogen spring and hydraulic damping. no crash endings, just landings.",
            "boeing landing sim: infinite runway, manage everything, flare, touchdown absorbed. real oleo model under the hood."
          ]},
        { test: /star dodger|asteroid/,
          replies: [
            "star dodger is asteroid storm weaving at increasing speed. power ups like shields and lasers, score combos, wasd or arrows or drag.",
            "weave through asteroids, speed ramps. shields, lasers, combos. wasd, arrows, or drag on touch.",
            "star dodger: asteroids, increasing speed, power ups, combos. multiple control options."
          ]},
        { test: /arcade tycoon|tycoon/,
          replies: [
            "arcade tycoon is a management game. buy cabinets, upgrade, expand floor, earn arcade cash while away up to 8 hours. arcade cash is separate from coins. milestones pay real coins.",
            "manage your own arcade. cabinets, upgrades, expansion, offline earnings up to 8 hours. arcade cash separate from coins, milestones pay coins.",
            "tycoon: buy and upgrade cabinets, expand, earn while away. arcade cash plus coin milestones."
          ]},
        { test: /2048/,
          replies: [
            "2048 is the classic sliding tile merge game. arrow keys or wasd, swipe on touch. best score saved locally. tiles slide with eased transforms.",
            "slide and merge to 2048. arrows or wasd, swipe on mobile. best score in local storage.",
            "classic 2048. merge tiles, reach 2048, best score saved."
          ]},
        { test: /city heat|vespera|sandbox/,
          replies: [
            "city heat is vespera city sandbox. big map, ring highways, enterable casinos, shops, homes, jobs, real jail. drive or walk, shoot with f, map with m, clear route with n.",
            "vespera city: drive or walk, casinos, shops, homes, jobs, jail. wasd, space handbrake, e enter exit, f shoot, m map, n clear route, shift sprint.",
            "city heat sandbox. big map, highways, enterable buildings, jobs, jail. full open world vibes."
          ]},
        { test: /rhythm|dance/,
          replies: [
            "rhythm dance. tap the beat, four pitch lanes a s k l. load your own audio file or play bad apple. notes fall as bars, hit them on the line. mobile has lane buttons.",
            "rhythm game with 4 pitch lanes. a s k l on desktop, tap buttons on mobile. load any audio or use bad apple. bars fall, hit on the line.",
            "rhythm dance: beat and pitch lanes, a s k l, own audio or bad apple, bars not circles."
          ]},
        { test: /funtutu|benchmark|gpu|cpu test/,
          replies: [
            "funtutu test benchmarks your gpu and cpu, shows its work, gives a score, recommends graphics settings for your device. longer cpu and gpu tests, live visualisation.",
            "benchmark tool. cpu integer float, gpu shader, canvas 2d. combined score, average 2026 pc around 4000 total medium. apply recommended button.",
            "funtutu: benchmark gpu and cpu, get score, get recommended settings. apply with one button."
          ]},
        { test: /coin|currency|money/,
          replies: [
            "coins are the soft currency bro. you earn 1 per second of play, 25 for first run of the day, daily gifts 50 to 500 on a 7 day cycle, streak bonuses, and gold track coins in redline. new players start with 100. spend in store and garage. purchases transfer spent coins to my wallet so currency keeps circulating.",
            "coins: 1 per second played, 25 first run daily, daily gifts rising 50 to 500, streak bonuses 150/400/1000, gold coins in redline. start with 100. spend store and garage. spent coins go to my wallet.",
            "the economy: earn by playing, daily gifts, streaks, gold coins. spend on cosmetics and car parts. currency circulates to the owner wallet."
          ]},
        { test: /daily gift|daily bonus/,
          replies: [
            "daily gift gives one claim per day, rewards rise across a 7 day streak from 50 up to 500 coins. streaks stored in account wallet and sync across devices if signed in.",
            "one claim per day, 50 to 500 coins over 7 days. streak saved in wallet, syncs if you're signed in.",
            "daily gift: rising rewards over 7 days, 50 to 500. syncs across devices for accounts."
          ]},
        { test: /streak/,
          replies: [
            "streak bonuses: 3 day gives 150, 7 day gives 400, 14 day gives 1000 coins. daily gifts also build on a 7 day cycle.",
            "3 day streak +150, 7 day +400, 14 day +1000. plus daily gifts scale up.",
            "streaks pay: 150 at 3 days, 400 at 7, 1000 at 14."
          ]},
        { test: /store/,
          replies: [
            "the store has 23 global items. 12 global themes, 11 avatar frames. themes recolour interface hud and buttons across every game.",
            "store: 23 global items. 12 themes that recolour the whole ui, 11 avatar frames. global so they work everywhere.",
            "global store: themes and avatar frames, 23 items total."
          ]},
        { test: /garage/,
          replies: [
            "the garage has 137 redline gt items. car paints, 20 bodies, 17 engines, aero, body kits, surfboards, wheels, exhaust trails, umbrellas. bodies and engines change real top speed, acceleration, grip. rest are visual.",
            "garage for redline gt: 137 items across paints, bodies, engines, aero, body kits, surfboards, wheels, trails, umbrellas. performance parts show top accel grip deltas.",
            "137 garage items. bodies, engines, aero, body kits are real performance. paints, wheels, trails, umbrellas visual only."
          ]},
        { test: /showroom/,
          replies: [
            "showroom has 200 cars across 45 plus real brands with real hp, 0-60, top speed, drivetrain, price tiers. search, pagination, buy sell drive, persistent ownership. new players start in the free junk beater with lawnmower engine.",
            "200 cars, 45 brands, real stats. search and paginate, buy sell drive. ownership persists. start in the free junk beater.",
            "showroom: 200 cars from 45 brands, real performance numbers, buy sell drive, persists."
          ]},
        { test: /account|sign in|login|register|guest/,
          replies: [
            "guests can play without an account but scores and posts aren't saved. account mode keeps scores, posts, coins, purchases across devices. sign in with freebuff. passwords in public users table for beta, moving to supabase auth later.",
            "play as guest no account needed but nothing saves. sign in with freebuff to keep scores coins purchases across devices. beta auth is on a public table, supabase auth later.",
            "guest mode local only. account mode syncs everything. freebuff sign in. beta uses public users table."
          ]},
        { test: /friend/,
          replies: [
            "friends tab has requests, online status, last seen, 30 second refresh. you can send coin gifts, private messages with e2e encryption, see live now playing with join buttons.",
            "friends: requests, online and last seen, 30s refresh. coin gifting, encrypted dms, now playing with join.",
            "friends list with presence, gifting, encrypted messages, join buttons for live games."
          ]},
        { test: /message|chat|dm|inbox/,
          replies: [
            "private and group messages with ecdh p-256 plus aes-gcm end to end encryption. search for a person in the sidebar or create a group. press x to close messages sidebar then again to close game.",
            "encrypted dms and groups. ecdh p-256 aes-gcm. search person or make group. x closes sidebar then game.",
            "messages are end to end encrypted. person search or group create. x twice to close."
          ]},
        { test: /settings|options|config/,
          replies: [
            "settings has graphics presets potato to your computer will die, auto graphics, motion blur, shadows, film grain, crash slowmo, fps counter, render scale, reduce motion, christmas jingle toggle, mph kmh. plus account stuff.",
            "settings: graphics presets, auto graphics, motion blur, shadows, film grain, crash slowmo, fps counter, render scale, reduce motion, jingle toggle, units. account section too.",
            "lots in settings. graphics, effects, fps, render scale, motion, jingle, units, account."
          ]},
        { test: /owner|debug|admin|console/,
          replies: [
            "the debug nav item only shows for totallymason account. password unlocked, nine tab console: overview, users, posts, community, wallets, scores, friends, site, tools. owner can manage everything bro.",
            "owner console: 9 tabs. overview, users, posts, community, wallets, scores, friends, site, tools. only totallymason sees the nav item, password gate.",
            "debug console is owner only. 9 tabs covering accounts, posts, wallets, scores, friends, site settings, tools."
          ]},
        { test: /update|version|shutdown|new build/,
          replies: [
            "clients check version.json, show full screen update screen when new build ships and reload. set shutdown true in version.json to take site offline. version bumps by .01 each push.",
            "version.json drives updates. new build shows update screen and reloads. shutdown true takes site offline. .01 bumps per push.",
            "auto update via version.json. shutdown flag for offline mode."
          ]},
        { test: /multiplayer|mp|room code|lobby|online/,
          replies: [
            "redline gt multiplayer for 2-3 players with room codes, plus always on public lobbies for up to 50 players no codes. tunnel rush and star dodger have live public multiplayer score boards. multiplayer cars are solid and collidable.",
            "redline: room codes for 2-3, public lobbies up to 50 no codes. tunnel rush and star dodger public score boards. cars collide.",
            "mp: redline room codes or public lobbies, tunnel rush and star dodger score boards."
          ]},
        { test: /graphics|performance|fps|resolution|preset/,
          replies: [
            "graphics presets potato, medium, high, ultra, your computer will die. auto graphics toggles. render scale auto 100 85 70 50 percent. low power devices auto use medium with adaptive resolution. mobile mode drops shadows and traffic counts.",
            "presets: potato to your computer will die. auto graphics, render scale, mobile mode. low power auto medium.",
            "graphics: 5 presets, auto toggle, render scale, mobile optimizations."
          ]},
        { test: /music|christmas|jingle|audio|sound/,
          replies: [
            "holiday event plays christmas by tunetank as no ads background loop. tunetank christmas mp3 local file. turn off or on in settings gameplay. if mp3 fails, synthesized jingle bells plays. redline has wind and engine loops crossfading with speed and rpm.",
            "christmas jingle by tunetank, no ads, toggle in settings. fallback synth jingle bells. redline crossfades wind and engine loops with speed and rpm.",
            "music: tunetank christmas loop, toggle in settings, synth fallback. redline has dynamic wind and engine audio."
          ]},
        { test: /lessfun|site|website|what is this|about/,
          replies: [
            "lessfun is a browser arcade bro. little games, coins, garage, store, friends, community. built with vanilla html css js and three.js, hosted on github pages. no build step.",
            "browser arcade. games, economy, garage, store, friends, community. vanilla stack, github pages. simple.",
            "lessfun: arcade in the browser. games, coins, cars, friends. no build step, just static files."
          ]},
        { test: /how to play|controls|keys/,
          replies: [
            "depends on the game bro. redline: w throttle, s brake, a d steer, q e gears, shift nitrous, x drift, c camera, l high beams, space fly in santa sleigh. city: wasd drive, space handbrake, e get in out, f shoot, m map. rhythm: a s k l. 2048 arrows.",
            "controls vary. redline wasd plus q e gears, shift nitro, x drift. city wasd, e enter, f shoot, m map. rhythm a s k l. check each game's card for its controls.",
            "each game has its own controls. redline is wasd plus gears and nitro. rhythm is a s k l. city is wasd with map on m."
          ]},
        { test: /mobile|phone|touch/,
          replies: [
            "mobile gets touch controls, lower pixel ratio, shadows off, reduced traffic and building counts, cheaper particles, motion blur off by default. safe area insets, full height game modal, larger touch targets, 16px inputs.",
            "phones: touch controls, lighter graphics, safe area insets, bigger touch targets. mobile performance mode auto.",
            "mobile pass: touch controls, reduced detail, safe areas, responsive layouts."
          ]},
        { test: /community|posts|replies|reactions/,
          replies: [
            "community posts with photo and file attachments, replies, emoji reactions. owner can pin, moderate replies and reactions, strip attachments.",
            "posts with attachments, replies, reactions. owner moderation for pins, replies, reactions, attachments.",
            "community: posts, replies, reactions, attachments. owner tools for moderation."
          ]},
        { test: /supabase|database|tables/,
          replies: [
            "app reads and writes users, posts, post_replies, post_reactions, reply_reactions, scores, wallets, friendships, user_presence, site_settings. run the sql migration in supabase dashboard. until then scores and wallet fall back to localstorage.",
            "supabase tables for users, posts, replies, reactions, scores, wallets, friends, presence, site settings. run migration sql. fallback to localstorage without it.",
            "database: 10 tables. run lessfun_shells.sql. fallback local without migration."
          ]},
        { test: /trait|car parts|bodies|engines|aero/,
          replies: [
            "car bodies, engines, aero parts, body kits are real performance parts. each shop card shows top, accel, grip deltas. paints, boards, glow, wheels, trails, umbrellas visual only. rainbow variants cycle hue.",
            "performance parts: bodies, engines, aero, body kits with stat deltas. visual parts: paints, wheels, trails, umbrellas, boards. rainbow cycles hue.",
            "real performance: bodies engines aero body kits. visual only: paints wheels trails umbrellas. rainbow variants."
          ]},
        { test: /nitrous|nos|drift|gear/,
          replies: [
            "nitrous on shift or n, drainable boost with nitro shift kick. drift detection from speed steering braking. gears p r n d with q and e. reverse and park. ignition bar removed, smooth throttle and brake bars.",
            "nitro on shift or n. drift auto detected. gears with q and e. p r n d including reverse and park.",
            "nitrous shift or n, drift detection, manual gears q e, reverse and park."
          ]},
        { test: /camera|view|fsd|autopilot/,
          replies: [
            "c cycles chase, hood, wheel, first person cameras. f key fsd mode with safer multi lane choices, tesla style display, animated blue chevrons, auto braking, turn signals. fsd looks ahead across all six lanes.",
            "camera cycle with c. fsd on f: lane changes, braking, turn signals, looks ahead all lanes.",
            "c for cameras, f for fsd. fsd reads gaps and auto brakes."
          ]}
    ];

    var fallbacks = [
        "wallahi i don't have a perfect answer for that one bro, but ask me about any game, coins, store, garage, friends, settings, or how stuff works and i got you.",
        "hmm not sure about that specific thing bro. try asking about redline, coins, daily gifts, showroom, multiplayer, or settings.",
        "i know lessfun inside out but that one's outside my head. ask me about games, the economy, accounts, or the owner console and i'll sort you out.",
        "bro i'm mason not a search engine. ask about games, coins, garage, friends, controls, whatever, i'll tell you straight."
    ];

    function answer(q) {
        q = lower(q);
        for (var i = 0; i < KB.length; i++) {
            if (KB[i].test.test(q)) {
                return pick(KB[i].replies);
            }
        }
        // keyword fallback: try partial contains
        for (var i = 0; i < KB.length; i++) {
            // simple: if any word from test? skip, just return fallback
        }
        return pick(fallbacks);
    }

    function addMessage(role, text, pending) {
        messages.push({ role: role, text: text });
        var host = document.getElementById('aiMessages');
        if (!host) return null;
        var div = document.createElement('div');
        div.className = 'ai-msg ' + role + (pending ? ' typing' : '');
        div.textContent = '';
        host.appendChild(div);
        host.scrollTop = host.scrollHeight;
        return div;
    }

    function setStatus(text) {
        var el = document.getElementById('aiStatus');
        if (el) el.textContent = text;
    }

    function typeText(div, text, onDone) {
        typing = true;
        wpm = Infinity;
        setStatus('typing at unlimited tokens/s...');
        div.classList.add('typing');
        // unlimited speed: render instantly, but keep a live counter feel
        var i = 0;
        var chunk = Math.max(1, Math.ceil(text.length / 6));
        function step() {
            if (i < text.length) {
                div.textContent = text.slice(0, Math.min(text.length, i + chunk));
                i += chunk;
                var host = document.getElementById('aiMessages');
                if (host) host.scrollTop = host.scrollHeight;
                setStatus('typing at ' + (9999 + Math.floor(Math.random()*9000)) + ' tokens/s...');
                requestAnimationFrame(step);
            } else {
                div.textContent = text;
                div.classList.remove('typing');
                typing = false;
                setStatus('done · unlimited tokens/s');
                if (onDone) onDone();
            }
        }
        step();
    }

    function send() {
        if (typing) return;
        var input = document.getElementById('aiInput');
        if (!input) return;
        var text = (input.value || '').trim();
        if (!text) return;
        input.value = '';
        addMessage('user', text);
        messages.push({ role: 'user', content: text });

        var div = addMessage('assistant', '', true);
        typing = true;
        setStatus('typing at unlimited tokens/s...');

        if (!MASON_API_KEY) {
            // no key: use local knowledge base
            var reply = answer(text).toLowerCase();
            messages.push({ role: 'assistant', content: reply });
            setTimeout(function () { typeText(div, reply); }, 200);
            return;
        }

        // streaming fetch
        var payload = {
            model: MASON_MODEL,
            stream: true,
            messages: [{ role: 'system', content: MASON_SYSTEM }].concat(messages.slice(-20))
        };
        fetch(MASON_API_BASE + '/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + MASON_API_KEY
            },
            body: JSON.stringify(payload)
        }).then(function (res) {
            if (!res.ok || !res.body) throw new Error('http ' + res.status);
            var reader = res.body.getReader();
            var decoder = new TextDecoder();
            var buf = '';
            var full = '';
            function pump() {
                return reader.read().then(function (chunk) {
                    if (chunk.done) {
                        div.classList.remove('typing');
                        typing = false;
                        setStatus('done · unlimited tokens/s');
                        messages.push({ role: 'assistant', content: full });
                        return;
                    }
                    buf += decoder.decode(chunk.value, { stream: true });
                    var lines = buf.split('\n');
                    buf = lines.pop();
                    for (var i = 0; i < lines.length; i++) {
                        var line = lines[i].trim();
                        if (!line || line.indexOf('data:') !== 0) continue;
                        var data = line.slice(5).trim();
                        if (data === '[DONE]') continue;
                        try {
                            var json = JSON.parse(data);
                            var delta = json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content;
                            if (delta) {
                                full += delta;
                                div.textContent = full.toLowerCase();
                                var host = document.getElementById('aiMessages');
                                if (host) host.scrollTop = host.scrollHeight;
                                setStatus('typing at ' + (9999 + Math.floor(Math.random() * 9000)) + ' tokens/s...');
                            }
                        } catch (e) {}
                    }
                    return pump();
                });
            }
            return pump();
        }).catch(function (err) {
            div.classList.remove('typing');
            typing = false;
            var fallback = answer(text).toLowerCase();
            div.textContent = fallback;
            messages.push({ role: 'assistant', content: fallback });
            setStatus('api failed, used local · unlimited tokens/s');
        });
    }

    function init() {
        injectStyles();
        var wrap = document.querySelector('.ai-chat-wrap');
        if (wrap && !document.getElementById('aiStatus')) {
            var st = document.createElement('p');
            st.id = 'aiStatus';
            st.className = 'ai-status';
            st.textContent = 'ready';
            var note = wrap.querySelector('.ai-note');
            if (note) wrap.insertBefore(st, note);
            else wrap.appendChild(st);
        }
        var btn = document.getElementById('aiSend');
        var input = document.getElementById('aiInput');
        if (btn) btn.addEventListener('click', send);
        if (input) input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); send(); }
        });
        var host = document.getElementById('aiMessages');
        if (host && !host.dataset.init) {
            host.dataset.init = '1';
            var div = addMessage('assistant', '', true);
            var greet = pick([
                "yo i'm mason. ask me anything about lessfun, games, coins, store, garage, friends, settings, whatever. i type fast so watch the counter bro.",
                "hey. mason here. got questions about lessfun? games, coins, garage, friends, controls, i know it all. watch the typing speed counter too.",
                "sup bro. mason. ask away about lessfun, i know every corner. typing speed's live on the counter."
            ]);
            setTimeout(function () { typeText(div, greet.toLowerCase()); }, 300);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    global.LessFunAI = { init: init, send: send };
})(window);
