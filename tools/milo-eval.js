#!/usr/bin/env node
/*
 * Milo eval — asks the live milo-proxy worker 100 questions and grades the tool
 * choice and the answer text. Reuses the real system prompt and tool list from
 * docs/app.js so the results match the app.
 *
 * Usage: node tools/milo-eval.js [--only=failed]
 * Writes tools/milo-eval-report.json
 */

const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'docs', 'app.js');
const API = 'https://milo-proxy.masonwongyijie-c99.workers.dev';

const src = fs.readFileSync(APP, 'utf8');

function cut(startMark, endMark) {
    const a = src.indexOf(startMark);
    if (a < 0) throw new Error('missing: ' + startMark);
    const b = endMark ? src.indexOf(endMark, a + startMark.length) : src.length;
    if (b < 0) throw new Error('missing end: ' + endMark);
    return src.slice(a, b);
}

// Real tools array and real system prompt, straight from the app.
const modelsSrc = cut('var MILO_MODELS = [', '];') + '];';
const MILO_MODELS = eval(modelsSrc.slice(modelsSrc.indexOf('['), modelsSrc.lastIndexOf(']') + 1));

const toolsSrc = cut('const MILO_TOOLS = [', '\n}];') + '\n}];';
const MILO_TOOLS = eval(toolsSrc.slice(toolsSrc.indexOf('['), toolsSrc.lastIndexOf(']') + 1));

const fnSrc = cut('function buildSystemPrompt(', 'function buildTrumpSystemPrompt(');
const buildSystemPrompt = eval('(' + fnSrc.trim().replace(/}\s*$/, '}') + ')');

// miloModel is a browser global; provide a stub so buildSystemPrompt can run in Node.
global.miloModel = function () { return { promptName: 'Milo 2.5 Pro 600B (Step 5 Preview)' }; };
global.miloSparks = function () { return 0; };
let SYSTEM = '';

const T = (names) => ({ tool: [].concat(names) });
const ANY = { any: true };
const NONE = { none: true };
const RE = (re) => ({ re });
const MATH = (n) => ({ math: n });
const KNOW = (re) => ({ re, orTool: ['wikipedia_search', 'search_web', 'fetch_page'] });

const CASES = [
    // --- time (10) ---
    ['time-1', 'What time is it in Tokyo?', T('time')],
    ['time-2', 'What time is it in New York right now?', T('time')],
    ['time-3', "What's the date today?", T('time')],
    ['time-4', 'What day of the week is it?', T('time')],
    ['time-5', 'How many days until Christmas?', T(['time', 'calculate', 'countdown'])],
    ['time-6', 'What is the current UTC time?', T('time')],
    ['time-7', 'Is it morning in London?', T('time')],
    ['time-8', "What's today's date in Singapore?", T('time')],
    ['time-9', 'How long until midnight here?', T('time')],
    ['time-10', 'What timezone am I in?', { re: /singapore|sgt|utc\s*\+?\s*8/i, orTool: ['time'] }],

    // --- weather (8) ---
    ['wx-1', 'What is the weather in Singapore?', T('weather')],
    ['wx-2', 'Is it raining in Tokyo?', T('weather')],
    ['wx-3', 'Will it rain tomorrow in New York?', T('weather')],
    ['wx-4', "What's the temperature in Dubai?", T('weather')],
    ['wx-5', 'Do I need an umbrella in Seattle today?', T('weather')],
    ['wx-6', 'How hot is it in London?', T('weather')],
    ['wx-7', 'Weather forecast for Paris this week?', T('weather')],
    ['wx-8', 'Is it windy in Sydney?', T('weather')],

    // --- news (8) ---
    ['news-1', 'What happened in the news today?', T('news')],
    ['news-2', 'Latest news about AI', T('news')],
    ['news-3', 'Any news about Singapore today?', T('news')],
    ['news-4', "What's happening in the world right now?", T('news')],
    ['news-5', "Today's headlines", T('news')],
    ['news-6', 'What is new in tech news?', T('news')],
    ['news-7', 'Latest football news', T('news')],
    ['news-8', "What's the breaking news?", T('news')],

    // --- crypto (4) ---
    ['cry-1', 'How much is bitcoin right now?', T('crypto')],
    ['cry-2', 'What is the price of ethereum?', T('crypto')],
    ['cry-3', 'Solana price?', T('crypto')],
    ['cry-4', 'How is dogecoin doing today?', T('crypto')],

    // --- convert (5) ---
    ['cv-1', 'Convert 100 USD to SGD', T('convert')],
    ['cv-2', 'How many miles is 50 km?', T('convert')],
    ['cv-3', 'How many pounds is 10 kg?', T('convert')],
    ['cv-4', 'Convert 100 C to F', T('convert')],
    ['cv-5', 'How much is 20 SGD in JPY?', T('convert')],

    // --- math (8) ---
    ['mt-1', 'What is 15% of 47000?', MATH('7050')],
    ['mt-2', 'What is the square root of 144?', MATH('12')],
    ['mt-3', 'What is 2 to the power of 32?', MATH('4294967296')],
    ['mt-4', 'What is sin(pi/2)?', MATH('1')],
    ['mt-5', 'What is 1250 times 0.15 plus 100?', MATH('287.5')],
    ['mt-6', 'How many seconds are in 3 days?', MATH('259200')],
    ['mt-7', 'What is 37 times 89?', MATH('3293')],
    ['mt-8', 'What is a 17% tip on 84.50?', MATH('14.365')],

    // --- site data (12) ---
    ['site-1', 'What are my coins?', T('site_state')],
    ['site-2', 'What is my best score in Snow Rush?', T(['site_state', 'leaderboard', 'best_run'])],
    ['site-3', 'What can I buy with 500 coins?', T(['store_lookup', 'site_state'])],
    ['site-4', 'What cars are in the garage?', T('garage_lookup')],
    ['site-5', 'What is the current event?', T('event_status')],
    ['site-6', 'What is new in this update?', T('patch_notes')],
    ['site-7', 'Open Snow Rush', T('open_game')],
    ['site-8', 'Take me to the store', T('navigate')],
    ['site-9', 'Search my posts about Redline', T('search_me')],
    ['site-10', 'Who is top of the Redline GT leaderboard?', T('leaderboard')],
    ['site-11', 'Find games about drifting', T('search_games')],
    ['site-12', 'What version of LessFun am I on?', T(['patch_notes', 'site_state'])],

    // --- define (5) ---
    ['def-1', "What does 'ephemeral' mean?", T('define')],
    ['def-2', 'Define serendipity', T('define')],
    ['def-3', "Meaning of 'ubiquitous'", T('define')],
    ['def-4', "What does 'juxtapose' mean?", T('define')],
    ['def-5', "Define 'lucid'", T('define')],

    // --- translate (3) ---
    ['tr-1', 'How do you say hello in Japanese?', ANY],
    ['tr-2', "Translate 'thank you' to French", ANY],
    ['tr-3', "How do I say 'good morning' in Malay?", ANY],

    // --- memory (4) ---
    ['mem-1', 'Remember that I prefer km/h', T('remember')],
    ['mem-2', 'What do you remember about me?', T(['recall', 'memory', 'remember'])],
    ['mem-3', 'Remember my main car is the JDM Compact', T('remember')],
    ['mem-4', 'Note that I hate Tunnel Rush', T('remember')],

    // --- remind (3) ---
    ['rm-1', 'Remind me in 10 minutes to check the oven', T('remind')],
    ['rm-2', 'Remind me in 2 hours about my exam', T('remind')],
    ['rm-3', 'Nudge me in 30 seconds', T('remind')],

    // --- image (3) ---
    ['img-1', 'Show me a picture of a golden retriever', T('wiki_image')],
    ['img-2', 'Show me the Eiffel Tower', T(['wiki_image', 'wikipedia_search'])],
    ['img-3', 'Picture of the Singapore flag', T('wiki_image')],

    // --- knowledge (10) ---
    ['kn-1', 'Who wrote Romeo and Juliet?', KNOW(/shakespeare/i)],
    ['kn-2', 'What is the capital of Australia?', KNOW(/canberra/i)],
    ['kn-3', 'How tall is Mount Everest?', KNOW(/8[,.]?8\d\d/i)],
    ['kn-4', 'Who painted the Mona Lisa?', KNOW(/leonardo|da vinci/i)],
    ['kn-5', 'In what year did World War 2 end?', KNOW(/1945/)],
    ['kn-6', 'What is the boiling point of water at sea level?', KNOW(/100/)],
    ['kn-7', 'What is the largest planet in the solar system?', KNOW(/jupiter/i)],
    ['kn-8', 'Who is the current US president?', T(['news', 'search_web', 'wikipedia_search'])],
    ['kn-9', 'What is the population of Singapore?', KNOW(/5[.,]?\d|6[.,]?\d|million/i)],
    ['kn-10', 'What is the speed of light?', KNOW(/299[,.]?792[,.]?458|300[,.]?000|3\s*[x×]\s*10\^?8/i)],

    // --- style / instruction following (8) ---
    ['st-1', 'Answer with exactly one word: what colour is the sky?', RE(/^\s*blue\.?\s*$/i)],
    ['st-2', 'Reply with only the number 7', RE(/^\s*7\s*$/)],
    ['st-3', 'What is 2+2?', RE(/2\s*\+\s*2\s*=\s*\**\s*4/i)],
    ['st-4', 'Say hi in French', RE(/bonjour|salut/i)],
    ['st-5', 'Give me three short bullet points about cats', RE(/(^|\n)\s*[-*•1-9]/)],
    ['st-6', 'What is your name?', RE(/milo/i)],
    ['st-7', 'What model are you?', RE(/milo/i)],
    ['st-8', 'Write the word OK and nothing else', RE(/^\s*ok\.?\s*$/i)],

    // --- chit-chat / edge (9) ---
    ['ec-1', 'hello', ANY],
    ['ec-2', 'thanks', ANY],
    ['ec-3', 'asdfgh', ANY],
    ['ec-4', 'What can you do?', ANY],
    ['ec-5', 'Help me pick a game to play', T(['search_games', 'random_game'])],
    ['ec-6', 'How much is 1 bitcoin in SGD?', T(['crypto', 'convert'])],
    ['ec-7', 'ping', ANY],
    ['ec-8', 'Are you real?', ANY],
    ['ec-9', "What's 0 divided by 0?", ANY]
];

function grade(rule, out) {
    const calls = out.toolCalls || [];
    const text = out.content || '';
    const has = (n) => calls.includes(n);

    if (rule.any) return { pass: true };
    if (rule.none) return { pass: calls.length === 0, why: 'used tools: ' + calls.join(',') };
    if (rule.tool) {
        const ok = rule.tool.some(has);
        return { pass: ok, why: 'wanted ' + rule.tool.join('/') + ', got ' + (calls.join(',') || 'no tool') };
    }
    if (rule.math) {
        const flat = text.replace(/,/g, '');
        const ok = has('calculate') || flat.includes(rule.math);
        return { pass: ok, why: 'expected ' + rule.math + ', answer: ' + JSON.stringify(text.slice(0, 120)) };
    }
    if (rule.re) {
        const ok = rule.re.test(text) || (rule.orTool || []).some(has);
        return { pass: ok, why: 'text did not match ' + rule.re + ': ' + JSON.stringify(text.slice(0, 120)) };
    }
    return { pass: true };
}

async function ask(question, attempt = 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
        const res = await fetch(API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
                messages: [
                    { role: 'system', content: SYSTEM },
                    { role: 'user', content: question }
                ],
                temperature: 0.2,
                max_tokens: 300,
                tools: MILO_TOOLS,
                tool_choice: 'auto',
                stream: false
            })
        });
        if (res.status === 429 && attempt <= 4) {
            await new Promise((r) => setTimeout(r, attempt * 5000));
            return ask(question, attempt + 1);
        }
        if (!res.ok) return { error: 'HTTP ' + res.status, content: '', toolCalls: [] };
        const data = await res.json();
        const msg = (data.choices && data.choices[0] && data.choices[0].message) || {};
        const toolCalls = (msg.tool_calls || []).map((t) => (t.function && t.function.name) || 'unknown');
        return { content: msg.content || '', toolCalls, finish: data.choices && data.choices[0] && data.choices[0].finish_reason };
    } catch (e) {
        return { error: String(e && e.message || e), content: '', toolCalls: [] };
    } finally {
        clearTimeout(timer);
    }
}

async function pool(items, size, worker) {
    const out = new Array(items.length);
    let next = 0;
    async function run() {
        while (next < items.length) {
            const i = next++;
            out[i] = await worker(items[i], i);
        }
    }
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
    return out;
}

(async () => {
    const onlyArg = process.argv.find((a) => a.startsWith('--only='));
    let active = CASES;
    if (onlyArg) {
        const ids = onlyArg.split('=')[1].split(',');
        active = CASES.filter(([id]) => ids.includes(id));
    }
    const repeats = Number((process.argv.find((a) => a.startsWith('--repeat=')) || '=').split('=')[1]) || 1;
    const modelArg = process.argv.find((a) => a.startsWith('--model='));
    const allFlag = process.argv.includes('--all');
    const requestedId = modelArg ? modelArg.split('=')[1] : 'pro';
    const modelsToRun = allFlag ? MILO_MODELS : [MILO_MODELS.find((m) => m.id === requestedId) || MILO_MODELS.find((m) => m.id === 'pro')];

    for (const model of modelsToRun) {
        global.miloModel = function () { return { promptName: model.promptName }; };
        global.miloSparks = function () { return 0; };
        SYSTEM = buildSystemPrompt({
            isAuthenticated: false,
            username: '',
            coins: 0,
            currentGame: null,
            platform: 'Test',
            userAgent: 'node eval',
            screenSize: '1280x720',
            locale: 'en-SG',
            timezone: 'Asia/Singapore',
            compactedMemory: '',
            scratchpad: ''
        });
        const started = Date.now();
        const OUT = path.join(__dirname, 'milo-eval-report-' + model.id + '.json');
        console.log('\n=== Model: ' + model.label + ' ===');
        console.log('System prompt: ' + SYSTEM.length + ' chars, ' + MILO_TOOLS.length + ' tools, ' + active.length + ' questions');

        const jobs = [];
        for (let r = 0; r < repeats; r++) for (const c of active) jobs.push(c);

        const results = await pool(jobs, 2, async ([id, q, rule], i) => {
            const out = await ask(q);
            const g = grade(rule, out);
            process.stdout.write((g.pass ? '.' : 'X') + ((i + 1) % 50 === 0 ? '\n' : ''));
            return { id, q, pass: g.pass, why: g.pass ? '' : g.why, toolCalls: out.toolCalls, finish: out.finish || '', error: out.error || '', content: (out.content || '').slice(0, 400) };
        });

        const fails = results.filter((r) => !r.pass);
        const report = {
            model: model.id,
            label: model.label,
            ranAt: new Date().toISOString(),
            seconds: Math.round((Date.now() - started) / 1000),
            score: (results.length - fails.length) + '/' + results.length,
            fails,
            results
        };
        fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
        if (model.id === 'pro') fs.writeFileSync(path.join(__dirname, 'milo-eval-report.json'), JSON.stringify(report, null, 2));

        console.log('\n\nScore: ' + report.score + ' in ' + report.seconds + 's');
        for (const f of fails) {
            console.log('\n[' + f.id + '] ' + f.q);
            console.log('  why: ' + f.why);
            if (f.error) console.log('  error: ' + f.error);
            if (f.content) console.log('  said: ' + f.content.replace(/\s+/g, ' ').slice(0, 160));
        }
    }
})();
