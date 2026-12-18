// Three-client integration test for automatic, hostless Draw & Guess rounds.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../docs/drawguess.js'), 'utf8');
const clients = [];
const presence = {};

function makeClient(id, name, joinedAt) {
    const client = { id, name, joinedAt, handlers: {}, sent: [], messages: [], tick: null };
    const channel = {
        on(type, filter, callback) {
            if (type === 'broadcast') client.handlers[filter.event] = callback;
            if (type === 'presence' && filter.event === 'sync') client.handlers.presence = callback;
            return channel;
        },
        subscribe(callback) { callback('SUBSCRIBED'); return channel; },
        track() { presence[id] = [{ name, joinedAt }]; },
        presenceState() { return presence; },
        send(message) {
            client.sent.push(message);
            for (const other of clients) {
                if (other === client) continue;
                const handler = other.handlers[message.event];
                if (handler) handler({ payload: message.payload });
            }
            return Promise.resolve();
        }
    };
    const math = Object.create(Math);
    math.random = () => 0;
    const context = {
        document: {
            documentElement: { classList: { contains: () => false } },
            getElementById: () => null
        },
        supabaseClient: { channel: () => channel },
        setInterval(callback) { if (!client.tick) client.tick = callback; return 1; },
        setTimeout(callback, ms) { return 1; },
        clearInterval() {},
        Math: math,
        console
    };
    vm.runInNewContext(source + `
    ;this.roundTest = {
        connect: function (id, name) {
            dgId = function () { return id; };
            dgName = function () { return name; };
            dgConnect();
        },
        state: function () { return drawGame; },
        hooks: function (chat, clear) {
            dgAppendChat = chat;
            dgClearCanvas = clear;
        }
    };`, context);
    client.context = context;
    clients.push(client);
    context.roundTest.connect(id, name);
    context.roundTest.hooks((name, text, system) => client.messages.push({ name, text, system }), () => {});
    return client;
}
function syncPresence() {
    for (const client of clients) client.handlers.presence({});
}
function tickAll() {
    for (const client of clients) client.tick();
}
function send(client, event, payload) {
    for (const other of clients) {
        if (other === client) continue;
        if (other.handlers[event]) other.handlers[event]({ payload });
    }
}
function states() {
    return clients.map(client => client.context.roundTest.state());
}
function eventCount(event) {
    return clients.reduce((sum, client) => sum + client.sent.filter(message => message.event === event).length, 0);
}

let pass = 0;
let fail = 0;
function check(ok, label, extra) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  ' + extra : ''));
}

const alice = makeClient('alice-id', 'Alice', 100);
const bob = makeClient('bob-id', 'Bob', 200);
const charlie = makeClient('charlie-id', 'Charlie', 300);

check(!source.includes('dgIsHost') && !source.includes('hostId') &&
    !source.includes('id="dgStartBtn"') && !source.includes("tags.push('host')"),
    'host state, checks, labels and start controls are removed');
check(states().every(state => !state.roundActive), 'no round starts before presence is synchronised');
syncPresence();
check(states().every(state => state.roundActive && state.drawerId === alice.id),
    'the first round starts automatically with a consistent drawer');
check(eventCount('dg-round') === 1, 'only one client starts the first round');

const firstRoundId = alice.context.roundTest.state().roundId;
send(bob, 'dg-guess', { id: bob.id, name: bob.name, text: 'not the word' });
check(states().every(state => state.roundActive), 'a wrong guess does not end the round');
send(bob, 'dg-guess', { id: bob.id, name: bob.name, text: '  MERLION  ' });
check(states().every(state => !state.roundActive), 'the first correct guess ends the round for everyone');
check(states().every(state => state.scores[alice.id] === 1 && state.scores[bob.id] === 1 && !state.scores[charlie.id]),
    'the guesser and drawer each score once on every client');
check(states().every(state => state.nextRoundAt > Date.now()), 'a result pause schedules the next round');
check(eventCount('dg-end') === 1, 'only the drawer ends the round after a correct guess');

send(charlie, 'dg-guess', { id: charlie.id, name: charlie.name, text: 'merlion' });
check(states().every(state => !state.scores[charlie.id]), 'guesses after the round ended are ignored');
for (const client of clients) client.context.roundTest.state().nextRoundAt = Date.now() - 1;
tickAll();
check(states().every(state => state.roundActive && state.drawerId === bob.id),
    'the next round starts automatically and rotates the drawer');
check(states().every(state => state.roundId && state.roundId !== firstRoundId),
    'the next round has a fresh round id');
check(eventCount('dg-round') === 2, 'the automatic next round is still started only once');

for (const client of clients) client.context.roundTest.state().roundEnd = Date.now() - 1;
tickAll();
check(states().every(state => !state.roundActive), 'timer expiry ends the round automatically');
const timeoutEvent = bob.sent.filter(message => message.event === 'dg-end').pop();
check(timeoutEvent && timeoutEvent.payload.reason === 'timeout', 'the current drawer reports the timeout');

for (const client of clients) client.context.roundTest.state().nextRoundAt = Date.now() - 1;
tickAll();
check(states().every(state => state.roundActive && state.drawerId === alice.id),
    'automatic rounds continue after a timeout');

delete presence[alice.id];
syncPresence();
check([bob, charlie].every(client => !client.context.roundTest.state().roundActive),
    'a drawer leaving ends the round without host intervention');
for (const client of [bob, charlie]) client.context.roundTest.state().nextRoundAt = Date.now() - 1;
tickAll();
check([bob, charlie].every(client => {
    const state = client.context.roundTest.state();
    return state.roundActive && state.drawerId === bob.id;
}), 'the remaining players automatically continue after the drawer leaves');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
