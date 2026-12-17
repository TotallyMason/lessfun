/* LessFun NAS WebSocket client.
   Gives a small Supabase-channel-compatible API over one WebSocket.
   Enabled only when window.NAS_WS_URL is set (see nas-config.js). */
(function () {
    'use strict';
    var url = String((typeof window !== 'undefined' && window.NAS_WS_URL) || '').trim();
    if (!url) {
        window.nasWs = { enabled: false };
        return;
    }

    // Keep Render free instances awake by pinging health every 10 minutes.
    try {
        var httpUrl = url.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
        setInterval(function () {
            try { fetch(httpUrl + '/health', { mode: 'no-cors' }).catch(function () {}); } catch (e) {}
        }, 10 * 60 * 1000);
        try { fetch(httpUrl + '/health', { mode: 'no-cors' }).catch(function () {}); } catch (e) {}
    } catch (e) {}

    var socket = null;
    var connecting = null;
    var retry = 0;
    var channels = [];
    var presenceByRoom = {};

    function nextId(prefix) {
        return (prefix || 'n') + '-' + Math.random().toString(36).slice(2, 10);
    }

    function handleMessage(msg) {
        if (!msg || typeof msg.t !== 'string') return;
        var room = String(msg.room || '');
        if (msg.t === 'subscribed') {
            channels.forEach(function (ch) {
                if (ch.name === room && ch.key === msg.key) {
                    ch._subscribed = true;
                    if (ch._subCb) { try { ch._subCb('SUBSCRIBED'); } catch (e) {} }
                }
            });
        } else if (msg.t === 'presence') {
            var next = msg.state || {};
            var prev = presenceByRoom[room] || {};
            presenceByRoom[room] = next;
            var added = [];
            var removed = [];
            Object.keys(next).forEach(function (k) { if (!prev[k]) added.push(k); });
            Object.keys(prev).forEach(function (k) { if (!next[k]) removed.push(k); });
            channels.forEach(function (ch) {
                if (ch.name !== room) return;
                removed.forEach(function (k) { firePresence(ch, 'leave', { key: k }); });
                added.forEach(function (k) { firePresence(ch, 'join', { key: k }); });
                firePresence(ch, 'sync');
            });
        } else if (msg.t === 'broadcast') {
            channels.forEach(function (ch) {
                if (ch.name !== room) return;
                var list = ch._handlers.broadcast[msg.event] || [];
                list.forEach(function (cb) {
                    try { cb({ type: 'broadcast', event: msg.event, payload: msg.payload }); } catch (e) {}
                });
            });
        }
    }

    function firePresence(ch, event, payload) {
        var list = ch._handlers.presence[event] || [];
        list.forEach(function (cb) {
            try { cb(payload || {}); } catch (e) {}
        });
    }

    function connect() {
        if (!url) return Promise.reject(new Error('NAS_WS_URL not set'));
        if (socket && socket.readyState === 1) return Promise.resolve();
        if (connecting) return connecting;
        connecting = new Promise(function (resolve, reject) {
            var ws;
            try { ws = new WebSocket(url); } catch (e) { connecting = null; reject(e); return; }
            socket = ws;
            ws.onopen = function () {
                connecting = null;
                retry = 0;
                resolve();
                channels.forEach(function (ch) {
                    if (ch._joined) sendRaw({ t: 'join', room: ch.name, key: ch.key });
                });
            };
            ws.onmessage = function (ev) {
                var msg;
                try { msg = JSON.parse(ev.data); } catch (e) { return; }
                handleMessage(msg);
            };
            ws.onerror = function () {
                if (connecting) { connecting = null; reject(new Error('WebSocket error')); }
            };
            ws.onclose = function () {
                socket = null;
                connecting = null;
                presenceByRoom = {};
                channels.forEach(function (ch) { ch._subscribed = false; });
                var delay = Math.min(5000, 300 * Math.pow(2, retry++));
                setTimeout(function () { connect().catch(function () {}); }, delay);
            };
        });
        return connecting;
    }

    function sendRaw(obj) {
        if (socket && socket.readyState === 1) {
            try { socket.send(JSON.stringify(obj)); return true; } catch (e) {}
        }
        return false;
    }

    function sendOrQueue(obj) {
        if (sendRaw(obj)) return Promise.resolve({ ok: true });
        return connect().then(function () {
            if (sendRaw(obj)) return { ok: true };
            return { ok: false };
        }).catch(function () { return { ok: false }; });
    }

    function makeChannel(name, options) {
        var key = '';
        try { key = options && options.config && options.config.presence && options.config.presence.key; } catch (e) {}
        key = String(key || nextId('n'));
        var ch = {
            name: name,
            key: key,
            _joined: false,
            _subscribed: false,
            _subCb: null,
            _handlers: { broadcast: {}, presence: { sync: [], join: [], leave: [] } },
            on: function (type, filter, cb) {
                if (typeof cb !== 'function') return ch;
                if (type === 'broadcast') {
                    var event = (filter && filter.event) || '*';
                    (ch._handlers.broadcast[event] = ch._handlers.broadcast[event] || []).push(cb);
                } else if (type === 'presence') {
                    var ev = (filter && filter.event) || 'sync';
                    (ch._handlers.presence[ev] = ch._handlers.presence[ev] || []).push(cb);
                }
                return ch;
            },
            subscribe: function (cb) {
                ch._subCb = cb || null;
                if (!ch._joined) {
                    ch._joined = true;
                    channels.push(ch);
                }
                connect().then(function () {
                    sendRaw({ t: 'join', room: ch.name, key: ch.key });
                }).catch(function () {
                    if (ch._subCb) { try { ch._subCb('CHANNEL_ERROR'); } catch (e) {} }
                });
                return ch;
            },
            track: function (meta) {
                return sendOrQueue({ t: 'track', room: ch.name, key: ch.key, meta: meta || {} });
            },
            untrack: function () {
                return sendOrQueue({ t: 'untrack', room: ch.name, key: ch.key });
            },
            send: function (msg) {
                if (!msg || msg.type !== 'broadcast') return Promise.resolve({ ok: false });
                return sendOrQueue({ t: 'broadcast', room: ch.name, key: ch.key, event: msg.event, payload: msg.payload });
            },
            presenceState: function () {
                return presenceByRoom[ch.name] || {};
            }
        };
        return ch;
    }

    function removeChannel(ch) {
        if (!ch) return Promise.resolve('ok');
        ch._joined = false;
        ch._subscribed = false;
        channels = channels.filter(function (c) { return c !== ch; });
        sendOrQueue({ t: 'leave', room: ch.name, key: ch.key });
        return Promise.resolve('ok');
    }

    function removeAllChannels() {
        channels.slice().forEach(function (ch) { removeChannel(ch); });
        return Promise.resolve('ok');
    }

    window.nasWs = {
        enabled: true,
        url: url,
        connect: connect,
        channel: makeChannel,
        removeChannel: removeChannel,
        removeAllChannels: removeAllChannels
    };
})();
