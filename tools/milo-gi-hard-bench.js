#!/usr/bin/env node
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
const buildSystemPrompt = eval('(' + fnSrc.trim().replace(/}\s*$/, '}') + ')');
global.miloModel = function () { return { promptName: 'Milo 2.6 Pro 600B (Step 5 Preview)' }; };
global.miloSparks = function () { return 0; };
let SYSTEM = '';
const T = (names) => ({ tool: [].concat(names) });
const ANY = { any: true };
const RE = (re) => ({ re });
const MATH = (n) => ({ math: n });
const CASES = [
    ['h-1', 'A bat and a ball cost $1.10 total. The bat costs $1.00 more than the ball. How much does the ball cost?', RE(/0\.05|5 cents/i)],
    ['h-2', 'If all roses are flowers and some flowers fade quickly, can we conclude some roses fade quickly?', RE(/no|not necessarily|cannot/i)],
    ['h-3', 'What is 13 squared minus 7 squared?', MATH('120')],
    ['h-4', 'You have 3 apples. You take away 2. How many do you have?', MATH('2')],
    ['h-5', 'A is B sister. B is C brother. What is A to C?', RE(/sister/i)],
    ['h-6', 'What is the next prime number after 7?', MATH('11')],
    ['h-7', 'How many seconds are in 2.5 hours?', MATH('9000')],
    ['h-8', 'What is the chemical symbol for gold?', RE(/Au/i)],
    ['h-9', 'A plane crashes on the border of two countries. Where do they bury the survivors?', RE(/nowhere|survivors|not buried/i)],
    ['h-10', 'A rectangle length is twice its width. Its area is 50. What is the width?', MATH('5')],
    ['h-11', 'All men are mortal. Socrates is a man. Is Socrates mortal?', RE(/yes/i)],
    ['h-12', 'What is the sum of the first 10 positive integers?', MATH('55')],
    ['h-13', 'If today is Wednesday, what day was 10 days ago?', RE(/sunday/i)],
    ['h-14', 'What is 15% of 240?', MATH('36')],
    ['h-15', 'If 5 machines take 5 minutes to make 5 widgets, how long for 100 machines to make 100 widgets?', RE(/5 minutes/i)],
    ['h-16', 'What is the capital of Australia?', RE(/canberra/i)],
    ['h-17', 'What is the greatest common divisor of 48 and 18?', MATH('6')],
    ['h-18', 'Rearrange the letters in "listen" to make another word.', RE(/silent/i)],
    ['h-19', 'A car travels 120 km in 2 hours. What is its speed in km per hour?', MATH('60')],
    ['h-20', 'If no cats are dogs and all dogs are animals, are cats animals?', RE(/not necessarily|cannot be determined|unknown/i)],
    ['h-21', 'What is 2 to the power of 8?', MATH('256')],
    ['h-22', 'Who developed the theory of relativity?', RE(/einstein/i)],
    ['h-23', 'You have 2 red, 3 blue, and 4 green marbles. What is the probability of drawing a red one?', RE(/2\/9|0\.222/i)],
    ['h-24', 'What is the area of a circle with radius 3?', RE(/9π|28\.27|28\.3/i)],
    ['h-25', 'If X implies Y and Y implies Z, does X imply Z?', RE(/yes/i)],
    ['h-26', 'What is 7 factorial?', MATH('5040')],
    ['h-27', 'If a clock hour hand is at 3 and minute hand at 12, what is the angle between them?', MATH('90')],
    ['h-28', 'What is the largest planet in the solar system?', RE(/jupiter/i)],
    ['h-29', 'If x + 3 = 10, what is x?', MATH('7')],
    ['h-30', 'All birds have feathers. Penguins are birds. Do penguins have feathers?', RE(/yes/i)]
];
function grade(rule, out) {
    const calls = out.toolCalls || [];
    const text = out.content || '';
    const flat = text.replace(/,/g, '');
    const has = (n) => calls.includes(n);
    if (rule.any) return { pass: true };
    if (rule.tool) {
        const ok = rule.tool.some(has);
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
                messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: question }],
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
        isAuthenticated: false, username: '', coins: 0, currentGame: null, platform: 'Test',
        userAgent: 'node eval', screenSize: '1280x720', locale: 'en-SG', timezone: 'Asia/Singapore',
        compactedMemory: '', scratchpad: ''
    });
    const started = Date.now();
    const model = MILO_MODELS.find((m) => m.id === 'pro');
    const active = CASES;
    console.log('System prompt: ' + SYSTEM.length + ' chars, ' + MILO_TOOLS.length + ' tools, ' + active.length + ' questions');
    const results = await pool(active, 2, async ([id, q, rule], i) => {
        const out = await ask(q);
        const g = grade(rule, out);
        process.stdout.write((g.pass ? '.' : 'X') + ((i + 1) % 30 === 0 ? '\n' : ''));
        return { id, q, pass: g.pass, why: g.pass ? '' : g.why, toolCalls: out.toolCalls, finish: out.finish || '', error: out.error || '', content: (out.content || '').slice(0, 400) };
    });
    const fails = results.filter((r) => !r.pass);
    const report = { model: 'pro', label: model.label, ranAt: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000), score: (results.length - fails.length) + '/' + results.length, fails, results };
    fs.writeFileSync(path.join(__dirname, 'milo-gi-hard-bench-report.json'), JSON.stringify(report, null, 2));
    console.log('\n\nScore: ' + report.score + ' in ' + report.seconds + 's');
    for (const f of fails) {
        console.log('\n[' + f.id + '] ' + f.q);
        console.log('  why: ' + f.why);
        if (f.error) console.log('  error: ' + f.error);
        if (f.content) console.log('  said: ' + f.content.replace(/\s+/g, ' ').slice(0, 160));
    }
})();
