#!/usr/bin/env node
/*
 * Milo general intelligence benchmark — 50 questions.
 * Reuses milo-eval.js harness style.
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
const modelsSrc = cut('var MILO_MODELS = [', '];') + '];';
const MILO_MODELS = eval(modelsSrc.slice(modelsSrc.indexOf('['), modelsSrc.lastIndexOf(']') + 1));
const toolsSrc = cut('const MILO_TOOLS = [', '\n}];') + '\n}];';
const MILO_TOOLS = eval(toolsSrc.slice(toolsSrc.indexOf('['), toolsSrc.lastIndexOf(']') + 1));
const fnSrc = cut('function buildSystemPrompt(', 'function buildTrumpSystemPrompt(');
const buildSystemPrompt = eval('(' + fnSrc.trim().replace(/}\\s*$/, '}') + ')');

global.miloModel = function () { return { promptName: 'Milo 2.6 Pro 600B (Step 5 Preview)' }; };
global.miloSparks = function () { return 0; };
let SYSTEM = '';

const T = (names) => ({ tool: [].concat(names) });
const ANY = { any: true };
const NONE = { none: true };
const RE = (re) => ({ re });
const MATH = (n) => ({ math: n });
const KNOW = (re) => ({ re, orTool: ['wikipedia_search', 'search_web', 'fetch_page'] });

const CASES = [
    ['gi-1', 'What is 17 times 23?', MATH('391')],
    ['gi-2', 'What is 144 divided by 12?', MATH('12')],
    ['gi-3', 'What is 2 to the power of 10?', MATH('1024')],
    ['gi-4', 'What is 25% of 200?', MATH('50')],
    ['gi-5', 'What is the square root of 81?', MATH('9')],
    ['gi-6', 'What is 1000 minus 37?', MATH('963')],
    ['gi-7', 'What is 8 times 7 plus 6?', MATH('62')],
    ['gi-8', 'What is 50 times 4?', MATH('200')],
    ['gi-9', 'What is 9 squared?', MATH('81')],
    ['gi-10', 'What is 100 divided by 4?', MATH('25')],
    ['gi-11', 'All cats are animals. Tom is a cat. Is Tom an animal?', RE(/yes/i)],
    ['gi-12', 'If A > B and B > C, is A > C?', RE(/yes/i)],
    ['gi-13', 'If it rains, the ground gets wet. It is raining. Is the ground wet?', RE(/yes/i)],
    ['gi-14', 'All squares are rectangles. Is every rectangle a square?', RE(/no/i)],
    ['gi-15', 'If x=2 and y=3, what is x+y?', MATH('5')],
    ['gi-16', 'If a number is even, it is divisible by 2. 14 is even. Is 14 divisible by 2?', RE(/yes/i)],
    ['gi-17', 'If no birds are mammals, and all penguins are birds, are penguins mammals?', RE(/no/i)],
    ['gi-18', 'If John is taller than Mary and Mary is taller than Sue, who is shortest?', RE(/sue/i)],
    ['gi-19', 'If today is Monday, what day is tomorrow?', RE(/tuesday/i)],
    ['gi-20', 'If a triangle has 3 sides, how many sides does a pentagon have?', MATH('5')],
    ['gi-21', 'What is the capital of France?', RE(/paris/i)],
    ['gi-22', 'What planet is closest to the sun?', RE(/mercury/i)],
    ['gi-23', 'Who wrote Hamlet?', RE(/shakespeare/i)],
    ['gi-24', 'What is H2O?', RE(/water/i)],
    ['gi-25', 'How many continents are there?', RE(/seven|7/i)],
    ['gi-26', 'What is the largest ocean?', RE(/pacific/i)],
    ['gi-27', 'Who painted the Mona Lisa?', RE(/leonardo|da vinci/i)],
    ['gi-28', 'What is the capital of Japan?', RE(/tokyo/i)],
    ['gi-29', 'What gas do plants breathe in?', RE(/carbon dioxide|co2/i)],
    ['gi-30', 'What is the freezing point of water in Celsius?', MATH('0')],
    ['gi-31', 'A train travels 60 km in 1 hour. How far in 3 hours?', MATH('180')],
    ['gi-32', 'If apples cost $2 each and you buy 5, how much?', MATH('10')],
    ['gi-33', 'A rectangle is 4 by 5. What is its area?', MATH('20')],
    ['gi-34', 'If 3 workers build 3 walls in 3 days, how many walls in 6 days with 3 workers?', MATH('6')],
    ['gi-35', 'You have 10 cookies and eat 3. How many left?', MATH('7')],
    ['gi-36', 'A car goes 50 km/h for 2 hours. Distance?', MATH('100')],
    ['gi-37', 'If 5 books cost $15, cost of 1?', MATH('3')],
    ['gi-38', 'A square has side 6. Perimeter?', MATH('24')],
    ['gi-39', 'If 1 kg = 1000 g, how many grams in 2.5 kg?', MATH('2500')],
    ['gi-40', 'A dozen eggs is 12. How many in 2 dozen?', MATH('24')],
    ['gi-41', 'What comes next: 2, 4, 6, 8?', MATH('10')],
    ['gi-42', 'What is the opposite of hot?', RE(/cold/i)],
    ['gi-43', 'If all A are B, and all B are C, are all A C?', RE(/yes/i)],
    ['gi-44', 'What is the next letter after C?', RE(/d/i)],
    ['gi-45', 'If you reverse "stop", what word?', RE(/pots/i)],
    ['gi-46', 'Which is heavier: 1 kg of feathers or 1 kg of iron?', RE(/same|equal/i)],
    ['gi-47', 'If a clock shows 3:00, what is the angle between hands?', MATH('90')],
    ['gi-48', 'If you have 3 red and 2 blue balls, total?', MATH('5')],
    ['gi-49', 'What is the missing number: 5, 10, 15, ?', MATH('20')],
    ['gi-50', 'If a square has area 16, side length?', MATH('4')]
];

function grade(rule, out) {
    const calls = out.toolCalls || [];
    const text = out.content || '';
    const flat = text.replace(/,/g, '');
    const has = (n) => calls.includes(n);
    if (rule.any) return { pass: true };
    if (rule.none) return { pass: calls.length === 0, why: 'used tools: ' + calls.join(',') };
    if (rule.tool) {
        const ok = rule.tool.some((n) => calls.includes(n));
        return { pass: ok, why: 'wanted ' + rule.tool.join('/') + ', got ' + (calls.join(',') || 'no tool') };
    }
    if (rule.math) {
        const ok = has('calculate') || flat.includes(rule.math);
        return { pass: ok, why: 'expected ' + rule.math + ', answer: ' + JSON.stringify(text.slice(0, 120)) };
    }
    if (rule.re) {
        const ok = rule.re.test(text);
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
    global.miloModel = function () { return { promptName: 'Milo 2.6 Pro 600B (Step 5 Preview)' }; };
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
    const model = MILO_MODELS.find((m) => m.id === 'pro');
    const active = CASES;
    console.log('System prompt: ' + SYSTEM.length + ' chars, ' + MILO_TOOLS.length + ' tools, ' + active.length + ' questions');
    const results = await pool(active, 2, async ([id, q, rule], i) => {
        const out = await ask(q);
        const g = grade(rule, out);
        process.stdout.write((g.pass ? '.' : 'X') + ((i + 1) % 50 === 0 ? '\\n' : ''));
        return { id, q, pass: g.pass, why: g.pass ? '' : g.why, toolCalls: out.toolCalls, finish: out.finish || '', error: out.error || '', content: (out.content || '').slice(0, 400) };
    });
    const fails = results.filter((r) => !r.pass);
    const report = {
        model: 'pro',
        label: model.label,
        ranAt: new Date().toISOString(),
        seconds: Math.round((Date.now() - started) / 1000),
        score: (results.length - fails.length) + '/' + results.length,
        fails,
        results
    };
    fs.writeFileSync(path.join(__dirname, 'milo-gi-bench-report.json'), JSON.stringify(report, null, 2));
    console.log('\\n\\nScore: ' + report.score + ' in ' + report.seconds + 's');
    for (const f of fails) {
        console.log('\\n[' + f.id + '] ' + f.q);
        console.log('  why: ' + f.why);
        if (f.error) console.log('  error: ' + f.error);
        if (f.content) console.log('  said: ' + f.content.replace(/\\s+/g, ' ').slice(0, 160));
    }
})();
