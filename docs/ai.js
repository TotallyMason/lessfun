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

    function lower(s) { return String(s || '').toLowerCase(); }

    // ---------- knowledge base ----------
    function answer(q) {
        q = lower(q);
        var r = '';

        // greetings
        if (/^(hi|hey|hello|yo|sup|wassup|what'?s up)\b/.test(q)) {
            r = "yo bro what's good. ask me anything about lessfun, i know this place inside out wallahi.";
            return r;
        }
        if (/who are you|your name|are you mason/.test(q)) {
            r = "i'm mason bro, the guy behind lessfun. not some ai bot, just me typing at you. wallahi.";
            return r;
        }
        if (/how fast|wpm|typing speed|words per minute/.test(q)) {
            r = "i type around 90 to 110 wpm, you can see the live counter while i'm typing. not gonna lie it's pretty quick.";
            return r;
        }

        // games list
        if (/what games|list.*games|games.*list|all games/.test(q)) {
            r = "we got redline gt (highway racer with multiplayer), tunnel rush, cube stack, snow rush, draw and guess, lucky spin, tranq arena, boeing landing, star dodger, arcade tycoon, 2048, city heat, rhythm dance, and a funtutu benchmark. plus more. bro there's a lot.";
            return r;
        }
        if (/redline/.test(q)) {
            r = "redline gt is the big one. six lane coastal highway, babylon + rapier physics, traffic, ramps, coins, multiplayer rooms, gear selector with q/e, nitrous on shift, drift, santa sleigh flight. you can also do closed loop racing against 4 ai rivals. wallahi it's the best thing here.";
            return r;
        }
        if (/tunnel/.test(q)) {
            r = "tunnel rush is endless neon tunnel, rotate through the gaps. simple but gets fast quick.";
            return r;
        }
        if (/snow rush/.test(q)) {
            r = "snow rush is the christmas sleigh game. collect gifts, hit candy boosts, dodge the grinch and snowstorms.";
            return r;
        }
        if (/draw.?guess/.test(q)) {
            r = "draw and guess is live public drawing. one person draws, everyone else races to guess the word.";
            return r;
        }
        if (/lucky spin/.test(q)) {
            r = "lucky spin is a virtual coin slot machine. bets, jackpots, 60x top payout. no real money bro.";
            return r;
        }
        if (/tranq/.test(q)) {
            r = "tranq arena is top down tranquilizer battle. dart rivals to sleep, spend 1 energy to revive, survive to final two. solo vs bots or public lobby.";
            return r;
        }
        if (/boeing|landing/.test(q)) {
            r = "boeing landing is a 2d side view 737 landing sim. manage pitch, throttle, flaps, gear, flare over the threshold. real oleo pneumatic suspension model. every touchdown is absorbed, no crash endings.";
            return r;
        }
        if (/star dodger/.test(q)) {
            r = "star dodger is asteroid storm weaving at increasing speed. power ups like shields and lasers, score combos.";
            return r;
        }
        if (/arcade tycoon|tycoon/.test(q)) {
            r = "arcade tycoon is a management game. buy cabinets, upgrade, expand floor, earn arcade cash while away up to 8 hours. arcade cash is separate from coins. milestones pay real coins.";
            return r;
        }
        if (/2048/.test(q)) {
            r = "2048 is the classic sliding tile merge game. arrow keys or wasd, swipe on touch. best score saved locally.";
            return r;
        }
        if (/city heat|city/.test(q)) {
            r = "city heat is vespera city sandbox. big map, ring highways, enterable casinos, shops, homes, jobs, real jail. drive or walk, shoot, map with m.";
            return r;
        }
        if (/rhythm/.test(q)) {
            r = "rhythm dance. tap the beat, four pitch lanes a s k l. load your own audio file or play bad apple. notes fall as bars, hit them on the line.";
            return r;
        }
        if (/funtutu|benchmark/.test(q)) {
            r = "funtutu test benchmarks your gpu and cpu, shows its work, gives a score, recommends graphics settings for your device.";
            return r;
        }

        // coins / economy
        if (/coin/.test(q)) {
            r = "coins are the soft currency. you earn 1 per second of play, 25 for first run of the day, daily gifts 50 to 500 on a 7 day cycle, streak bonuses, and gold track coins in redline. new players start with 100. spend them in store and garage. purchases transfer spent coins to my wallet so currency keeps circulating bro.";
            return r;
        }
        if (/daily gift/.test(q)) {
            r = "daily gift gives one claim per day, rewards rise across a 7 day streak from 50 up to 500 coins. streaks stored in account wallet and sync across devices if signed in.";
            return r;
        }
        if (/store/.test(q)) {
            r = "the store has 23 global items. 12 global themes, 11 avatar frames. themes recolour interface hud and buttons across every game.";
            return r;
        }
        if (/garage/.test(q)) {
            r = "the garage has 137 redline gt items. car paints, 20 bodies, 17 engines, aero, body kits, surfboards, wheels, exhaust trails, umbrellas. bodies and engines change real top speed, acceleration, grip. rest are visual.";
            return r;
        }
        if (/showroom/.test(q)) {
            r = "showroom has 200 cars across 45 plus real brands with real hp, 0-60, top speed, drivetrain, price tiers. search, pagination, buy sell drive, persistent ownership. new players start in the free junk beater with lawnmower engine.";
            return r;
        }

        // account / auth
        if (/account|sign in|login|register/.test(q)) {
            r = "guests can play without an account but scores and posts aren't saved. account mode keeps scores, posts, coins, purchases across devices. sign in with freebuff. passwords stored in public users table for beta, moving to supabase auth later.";
            return r;
        }
        if (/friend/.test(q)) {
            r = "friends tab has requests, online status, last seen, 30 second refresh. you can send coin gifts, private messages with e2e encryption, see live now playing with join buttons.";
            return r;
        }
        if (/message|chat|dm/.test(q)) {
            r = "private and group messages with ecdh p-256 plus aes-gcm end to end encryption. search for a person in the sidebar or create a group. press x to close messages sidebar then again to close game.";
            return r;
        }
        if (/settings/.test(q)) {
            r = "settings has graphics presets potato to your computer will die, auto graphics, motion blur, shadows, film grain, crash slowmo, fps counter, render scale, reduce motion, christmas jingle toggle, mph kmh. plus account stuff.";
            return r;
        }
        if (/owner|debug|admin/.test(q)) {
            r = "the debug nav item only shows for totallymason account. password unlocked, nine tab console: overview, users, posts, community, wallets, scores, friends, site, tools. owner can manage everything bro.";
            return r;
        }
        if (/update|version|shutdown/.test(q)) {
            r = "clients check version.json, show full screen update screen when new build ships and reload. set shutdown true in version.json to take site offline. version bumps by .01 each push.";
            return r;
        }
        if (/multiplayer|mp|room code|lobby/.test(q)) {
            r = "redline gt multiplayer for 2-3 players with room codes, plus always on public lobbies for up to 50 players no codes. tunnel rush and star dodger have live public multiplayer score boards. multiplayer cars are solid and collidable.";
            return r;
        }
        if (/graphics|performance|fps|resolution/.test(q)) {
            r = "graphics presets potato, medium, high, ultra, your computer will die. auto graphics toggles. render scale auto 100 85 70 50 percent. low power devices auto use medium with adaptive resolution. mobile mode drops shadows and traffic counts.";
            return r;
        }
        if (/music|christmas|jingle|audio/.test(q)) {
            r = "holiday event plays christmas by tunetank as no ads background loop. tunetank christmas mp3 local file. turn off or on in settings gameplay. if mp3 fails, synthesized jingle bells plays. redline has wind and engine loops crossfading with speed and rpm.";
            return r;
        }

        // meta
        if (/lessfun|site|website|what is this/.test(q)) {
            r = "lessfun is a browser arcade. little games, coins, garage, store, friends, community. built with vanilla html css js and three.js, hosted on github pages. no build step bro.";
            return r;
        }
        if (/how to play|controls/.test(q)) {
            r = "depends on the game bro. redline: w throttle, s brake, a d steer, q e gears, shift nitrous, x drift, c camera, l high beams, space fly in santa sleigh. city: wasd drive, space handbrake, e get in out, f shoot, m map. rhythm: a s k l. 2048 arrows.";
            return r;
        }

        // fallback
        var fallbacks = [
            "wallahi i don't have a perfect answer for that one bro, but ask me about any game, coins, store, garage, friends, settings, or how stuff works and i got you.",
            "hmm not sure about that specific thing bro. try asking about redline, coins, daily gifts, showroom, multiplayer, or settings.",
            "i know lessfun inside out but that one's outside my head. ask me about games, the economy, accounts, or the owner console and i'll sort you out."
        ];
        return fallbacks[Math.floor(Math.random() * fallbacks.length)];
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
        var speed = 90 + Math.random() * 20; // 90-110 wpm
        var msPerChar = 60000 / (speed * 5);
        wpm = Math.round(speed);
        setStatus('typing at ' + wpm + ' wpm...');
        var i = 0;
        function step() {
            if (i < text.length) {
                div.textContent += text.charAt(i);
                i++;
                var host = document.getElementById('aiMessages');
                if (host) host.scrollTop = host.scrollHeight;
                // live counter jitter
                if (i % 8 === 0) {
                    var live = 90 + Math.random() * 20;
                    setStatus('typing at ' + Math.round(live) + ' wpm...');
                }
                setTimeout(step, msPerChar + (Math.random() * 40 - 20));
            } else {
                div.classList.remove('typing');
                typing = false;
                setStatus('done · ' + wpm + ' wpm');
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
        var reply = answer(text);
        var div = addMessage('assistant', '', true);
        // ensure lowercase
        reply = reply.toLowerCase();
        setTimeout(function () { typeText(div, reply); }, 200);
    }

    function init() {
        injectStyles();
        // add status line if missing
        var wrap = document.querySelector('.ai-chat-wrap');
        if (wrap && !document.getElementById('aiStatus')) {
            var st = document.createElement('p');
            st.id = 'aiStatus';
            st.className = 'ai-status';
            st.textContent = 'ready';
            // insert before note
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
            var greet = "yo i'm mason. ask me anything about lessfun, games, coins, store, garage, friends, settings, whatever. i type fast so watch the counter bro.";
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
