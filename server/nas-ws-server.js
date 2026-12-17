/* LessFun NAS WebSocket relay.
   Run on the Ugreen NAS: node nas-ws-server.js
   Env: PORT (default 8787), HOST (default 0.0.0.0)

   Protocol (JSON):
   client -> server
     { t: 'join', room, key }
     { t: 'track', room, key, meta }
     { t: 'untrack', room, key }
     { t: 'broadcast', room, event, payload }
     { t: 'leave', room, key }
   server -> client
     { t: 'subscribed', room, key }
     { t: 'presence', room, state }
     { t: 'broadcast', room, event, payload }
*/
'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const httpServer = http.createServer(function (req, res) {
    if (req.url === '/health' || req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
        res.end('ok');
        return;
    }
    res.writeHead(404);
    res.end();
});
const wss = new WebSocketServer({ server: httpServer });
httpServer.listen(PORT, HOST, function () {
    console.log('LessFun NAS WebSocket relay listening on ' + HOST + ':' + PORT);
});

// room -> Map(key -> { ws, meta })
const rooms = new Map();

function getRoom(room) {
    let members = rooms.get(room);
    if (!members) {
        members = new Map();
        rooms.set(room, members);
    }
    return members;
}

function presenceState(room) {
    const members = rooms.get(room);
    const state = {};
    if (!members) return state;
    for (const [key, entry] of members) {
        state[key] = [entry.meta];
    }
    return state;
}

function send(ws, obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function broadcastPresence(room) {
    const members = rooms.get(room);
    if (!members) return;
    const msg = JSON.stringify({ t: 'presence', room, state: presenceState(room) });
    for (const entry of members.values()) {
        if (entry.ws.readyState === 1) entry.ws.send(msg);
    }
}

function removeClientFromRoom(ws, room, key) {
    const members = rooms.get(room);
    if (!members) return;
    const entry = members.get(key);
    if (entry && entry.ws === ws) {
        members.delete(key);
        if (members.size === 0) rooms.delete(room);
        else broadcastPresence(room);
    }
}

wss.on('connection', function (ws) {
    ws.rooms = new Map(); // room -> key

    ws.on('message', function (raw) {
        let msg;
        try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
        if (!msg || typeof msg.t !== 'string') return;
        const room = String(msg.room || '');
        const key = String(msg.key || '');
        if (!room) return;

        if (msg.t === 'join') {
            if (!key) return;
            const members = getRoom(room);
            const old = members.get(key);
            if (old && old.ws !== ws) {
                old.ws.rooms.delete(room);
                send(old.ws, { t: 'left', room, key });
            }
            members.set(key, { ws: ws, meta: {} });
            ws.rooms.set(room, key);
            send(ws, { t: 'subscribed', room: room, key: key });
            broadcastPresence(room);
        } else if (msg.t === 'track') {
            if (!key) return;
            const members = rooms.get(room);
            const entry = members && members.get(key);
            if (!entry || entry.ws !== ws) return;
            entry.meta = (msg.meta && typeof msg.meta === 'object') ? msg.meta : {};
            broadcastPresence(room);
        } else if (msg.t === 'untrack') {
            if (!key) return;
            const members = rooms.get(room);
            const entry = members && members.get(key);
            if (!entry || entry.ws !== ws) return;
            entry.meta = {};
            broadcastPresence(room);
        } else if (msg.t === 'broadcast') {
            const members = rooms.get(room);
            if (!members) return;
            const out = JSON.stringify({ t: 'broadcast', room: room, event: msg.event, payload: msg.payload });
            for (const entry of members.values()) {
                if (entry.ws !== ws && entry.ws.readyState === 1) entry.ws.send(out);
            }
        } else if (msg.t === 'leave') {
            if (!key) return;
            ws.rooms.delete(room);
            removeClientFromRoom(ws, room, key);
        }
    });

    ws.on('close', function () {
        for (const [room, key] of ws.rooms) {
            removeClientFromRoom(ws, room, key);
        }
        ws.rooms.clear();
    });

    ws.on('error', function () {});
});
