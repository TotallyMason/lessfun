/* LessFun — AI Chat (UI ready; API pending) */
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
.ai-msg{max-width:80%;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.45;word-break:break-word}
.ai-msg.user{align-self:flex-end;background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d;font-weight:600}
.ai-msg.assistant{align-self:flex-start;background:rgba(255,255,255,.08);color:#eaf4fb}
.ai-msg.assistant.pending{opacity:.7;font-style:italic}
.ai-input-row{display:flex;gap:8px}
.ai-input-row input{flex:1;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#eaf4fb;font:inherit;font-size:13px}
.ai-input-row button{border:0;padding:10px 18px;border-radius:10px;background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d;font:inherit;font-size:12px;font-weight:900;cursor:pointer}
.ai-note{font-size:11px;opacity:.6;text-align:center;margin:0}
`;
        document.head.appendChild(style);
    }

    var messages = [];

    function addMessage(role, text, pending) {
        messages.push({ role: role, text: text });
        var host = document.getElementById('aiMessages');
        if (!host) return;
        var div = document.createElement('div');
        div.className = 'ai-msg ' + role + (pending ? ' pending' : '');
        div.textContent = text;
        host.appendChild(div);
        host.scrollTop = host.scrollHeight;
    }

    function send() {
        var input = document.getElementById('aiInput');
        if (!input) return;
        var text = (input.value || '').trim();
        if (!text) return;
        input.value = '';
        addMessage('user', text);
        // API not connected yet — placeholder response.
        addMessage('assistant', 'The API is not connected yet. Once wired to nemotrom 3.5 lightning (free) via freebuff, replies will appear here.', true);
    }

    function init() {
        injectStyles();
        var btn = document.getElementById('aiSend');
        var input = document.getElementById('aiInput');
        if (btn) btn.addEventListener('click', send);
        if (input) input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); send(); }
        });
        var host = document.getElementById('aiMessages');
        if (host && !host.dataset.init) {
            host.dataset.init = '1';
            addMessage('assistant', 'Hi! I am the LessFun AI. The API (nemotrom 3.5 lightning, free via freebuff) is not connected yet, but the chat is ready.');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    global.LessFunAI = { init: init, send: send, addMessage: addMessage };
})(window);
