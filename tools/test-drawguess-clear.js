// Functional checks for Draw & Guess board-clear chat broadcasts.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../docs/drawguess.js'), 'utf8');
const handlers = {};
const channel = {
    on(type, filter, callback) {
        if (type === 'broadcast') handlers[filter.event] = callback;
        return channel;
    },
    subscribe() { return channel; },
    presenceState() { return {}; }
};
const context = {
    document: {
        documentElement: { classList: { contains: () => false } },
        getElementById: () => null
    },
    supabaseClient: { channel: () => channel },
    setInterval: () => 1,
    clearInterval: () => {},
    console
};

vm.runInNewContext(source + `
;this.clearTest = {
    connect: function (id, name) {
        dgId = function () { return id; };
        dgName = function () { return name; };
        dgConnect();
    },
    clear: dgClear,
    hooks: function (chat, clear, send) {
        dgAppendChat = chat;
        dgClearCanvas = clear;
        dgSend = send;
    }
};`, context);

const messages = [];
const sent = [];
let clears = 0;
context.clearTest.connect('alice-id', 'Alice');
context.clearTest.hooks(
    (name, text, system) => messages.push({ name, text, system }),
    () => { clears++; },
    (event, payload) => sent.push({ event, payload })
);

let pass = 0;
let fail = 0;
function check(ok, label, extra) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  ' + extra : ''));
}

check(typeof handlers['dg-clear'] === 'function', 'the clear broadcast handler is registered');
context.clearTest.clear();
check(messages.length === 1 && messages[0].text === 'Alice cleared the board!' && messages[0].system,
    'the sender immediately sees their own system message');
check(clears === 1, 'the sender canvas is cleared once');
check(sent.length === 1 && sent[0].event === 'dg-clear' &&
    sent[0].payload.id === 'alice-id' && sent[0].payload.name === 'Alice',
    'the broadcast includes the sender id and username');

handlers['dg-clear']({ payload: { id: 'bob-id', name: 'Bob' } });
check(messages.length === 2 && messages[1].text === 'Bob cleared the board!' && messages[1].system,
    'other players see the clearer username');
check(clears === 2, 'a remote clear also clears the canvas');

handlers['dg-clear']({ payload: sent[0].payload });
check(messages.length === 2, 'an echoed own broadcast does not duplicate the message');
check(clears === 3, 'an echoed own broadcast still clears only the canvas');

handlers['dg-clear']({ payload: {} });
check(messages.length === 3 && messages[2].text === 'Someone cleared the board!',
    'an old or incomplete broadcast has a safe fallback');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
