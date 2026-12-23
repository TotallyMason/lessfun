/* LessFun — FakeOS · tiny browser desktop */
(function (global) {
    'use strict';

    var STYLE_ID = 'fakeOsStyles';
    var root = null, desktop = null, clockTimer = 0;

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var s = document.createElement('style');
        s.id = STYLE_ID;
        s.textContent = [
            '.fos-desktop{position:relative;width:100%;height:100%;min-height:420px;background:linear-gradient(135deg,#1e3a8a,#0f172a);color:#e2e8f0;font-family:system-ui,sans-serif;overflow:hidden;border-radius:8px}',
            '.fos-icons{position:absolute;top:16px;left:16px;display:flex;flex-direction:column;gap:14px;z-index:2}',
            '.fos-icon{width:72px;text-align:center;cursor:pointer;user-select:none}',
            '.fos-icon .glyph{font-size:34px;display:block}',
            '.fos-icon .label{font-size:11px;margin-top:4px}',
            '.fos-taskbar{position:absolute;left:0;right:0;bottom:0;height:40px;background:rgba(15,23,42,.9);display:flex;align-items:center;padding:0 8px;gap:8px;z-index:5;border-top:1px solid rgba(255,255,255,.1)}',
            '.fos-start{padding:6px 12px;border-radius:6px;border:none;background:#2563eb;color:#fff;cursor:pointer;font-weight:600}',
            '.fos-clock{margin-left:auto;font-size:12px}',
            '.fos-startmenu{position:absolute;left:8px;bottom:48px;width:200px;background:rgba(15,23,42,.95);border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px;display:none;z-index:6}',
            '.fos-startmenu button{width:100%;text-align:left;padding:8px;border:none;background:transparent;color:#e2e8f0;cursor:pointer;border-radius:6px}',
            '.fos-startmenu button:hover{background:rgba(255,255,255,.08)}',
            '.fos-window{position:absolute;top:60px;left:60px;width:320px;min-height:180px;background:#0f172a;border:1px solid rgba(255,255,255,.15);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.4);display:flex;flex-direction:column;z-index:3}',
            '.fos-titlebar{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:rgba(255,255,255,.06);cursor:move;border-radius:8px 8px 0 0}',
            '.fos-title{font-size:12px;font-weight:600}',
            '.fos-close{border:none;background:#ef4444;color:#fff;width:22px;height:22px;border-radius:4px;cursor:pointer}',
            '.fos-body{padding:10px;flex:1;font-size:12px}',
            '.fos-body textarea{width:100%;height:140px;background:#020617;color:#e2e8f0;border:1px solid rgba(255,255,255,.1);border-radius:6px;padding:6px;font-family:monospace}',
            '.fos-calc input{width:100%;margin-bottom:6px;padding:6px;border-radius:6px;border:1px solid rgba(255,255,255,.1);background:#020617;color:#e2e8f0}',
            '.fos-term{height:140px;overflow:auto;background:#020617;border-radius:6px;padding:6px;font-family:monospace;font-size:11px}',
            '.fos-term input{width:100%;margin-top:6px;padding:4px;border-radius:4px;border:1px solid rgba(255,255,255,.1);background:#020617;color:#e2e8f0;font-family:monospace}',
            '.fos-files li{padding:4px 0;border-bottom:1px solid rgba(255,255,255,.06);list-style:none;cursor:pointer}',
            '.fos-fm-bar{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}',
            '.fos-fm-bar button{padding:4px 8px;border-radius:4px;border:none;background:#2563eb;color:#fff;cursor:pointer;font-size:11px}',
            '.fos-fm-path{font-size:11px;opacity:.7;margin-bottom:6px;font-family:monospace}'
        ].join('');
        document.head.appendChild(s);
    }

    var FS_KEY = 'lessfun_fakeos_fs';
    function defaultFs() {
        return { name: 'root', type: 'dir', children: [
            { name: 'readme.txt', type: 'file', content: 'Welcome to FakeOS.\nThis is a virtual file system.' },
            { name: 'notes', type: 'dir', children: [
                { name: 'todo.txt', type: 'file', content: 'Build more features.' }
            ]},
            { name: 'pictures', type: 'dir', children: [] }
        ]};
    }
    function loadFs() {
        try {
            var raw = localStorage.getItem(FS_KEY);
            if (raw) return JSON.parse(raw);
        } catch (e) {}
        return defaultFs();
    }
    function saveFs() {
        try { localStorage.setItem(FS_KEY, JSON.stringify(fsRoot)); } catch (e) {}
    }
    var fsRoot = loadFs();
    var fsPath = [];
    function fsNode(path) {
        var node = fsRoot;
        for (var i = 0; i < path.length; i++) {
            var next = null;
            for (var j = 0; j < node.children.length; j++) {
                if (node.children[j].name === path[i] && node.children[j].type === 'dir') { next = node.children[j]; break; }
            }
            if (!next) return null;
            node = next;
        }
        return node;
    }
    function fsParent(path) { return path.length ? fsNode(path.slice(0, -1)) : null; }
    var fsSelected = null;

    function buildMarkup() {
        return '<div class="fos-desktop" id="fosDesktop">' +
            '<div class="fos-icons">' +
                '<div class="fos-icon" data-app="notepad"><span class="glyph">📝</span><span class="label">Notepad</span></div>' +
                '<div class="fos-icon" data-app="calc"><span class="glyph">🧮</span><span class="label">Calculator</span></div>' +
                '<div class="fos-icon" data-app="term"><span class="glyph">⌨️</span><span class="label">Terminal</span></div>' +
                '<div class="fos-icon" data-app="files"><span class="glyph">📁</span><span class="label">Files</span></div>' +
            '</div>' +
            '<div id="fosWindows"></div>' +
            '<div class="fos-startmenu" id="fosStartMenu">' +
                '<button data-app="notepad">Notepad</button>' +
                '<button data-app="calc">Calculator</button>' +
                '<button data-app="term">Terminal</button>' +
                '<button data-app="files">Files</button>' +
            '</div>' +
            '<div class="fos-taskbar">' +
                '<button class="fos-start" id="fosStart">Start</button>' +
                '<div id="fosTasks"></div>' +
                '<div class="fos-clock" id="fosClock"></div>' +
            '</div>' +
        '</div>';
    }

    function makeDraggable(win, handle) {
        var dragging = false, offX = 0, offY = 0;
        handle.addEventListener('mousedown', function (e) {
            dragging = true;
            offX = e.clientX - win.offsetLeft;
            offY = e.clientY - win.offsetTop;
            win.style.zIndex = 100;
        });
        document.addEventListener('mousemove', function (e) {
            if (!dragging) return;
            win.style.left = (e.clientX - offX) + 'px';
            win.style.top = (e.clientY - offY) + 'px';
        });
        document.addEventListener('mouseup', function () { dragging = false; });
    }

    function openApp(app) {
        var desktopEl = document.getElementById('fosDesktop');
        var windowsHost = document.getElementById('fosWindows');
        if (!windowsHost) return;
        var win = document.createElement('div');
        win.className = 'fos-window';
        win.style.left = (80 + Math.random() * 60) + 'px';
        win.style.top = (60 + Math.random() * 40) + 'px';

        var title = app.charAt(0).toUpperCase() + app.slice(1);
        var body = '';
        if (app === 'notepad') {
            body = '<textarea placeholder="Type here..."></textarea>';
        } else if (app === 'calc') {
            body = '<div class="fos-calc"><input id="fosCalcInput" placeholder="2+2"><div id="fosCalcResult">0</div></div>';
        } else if (app === 'term') {
            body = '<div class="fos-term" id="fosTermOut">FakeOS Terminal v1.0\\nType help</div><input id="fosTermIn" placeholder="command">';
        } else if (app === 'files') {
            body = '<div class="fos-fm"><div class="fos-fm-bar"><button data-act="up">Up</button><button data-act="newfile">New File</button><button data-act="newdir">New Folder</button><button data-act="del">Delete</button><button data-act="rename">Rename</button></div><div class="fos-fm-path" id="fosFmPath"></div><ul class="fos-files" id="fosFmList"></ul></div>';
        }

        win.innerHTML = '<div class="fos-titlebar"><span class="fos-title">' + title + '</span><button class="fos-close">X</button></div><div class="fos-body">' + body + '</div>';
        windowsHost.appendChild(win);

        var titlebar = win.querySelector('.fos-titlebar');
        var closeBtn = win.querySelector('.fos-close');
        makeDraggable(win, titlebar);
        closeBtn.addEventListener('click', function () { win.remove(); });

        if (app === 'calc') {
            var input = win.querySelector('#fosCalcInput');
            var result = win.querySelector('#fosCalcResult');
            input.addEventListener('input', function () {
                try { result.textContent = String(eval(input.value || '0')); } catch (e) { result.textContent = 'Error'; }
            });
        }
        if (app === 'term') {
            var out = win.querySelector('#fosTermOut');
            var inp = win.querySelector('#fosTermIn');
            inp.addEventListener('keydown', function (e) {
                if (e.key !== 'Enter') return;
                var cmd = inp.value.trim();
                inp.value = '';
                var lines = out.textContent.split('\\n');
                lines.push('> ' + cmd);
                if (cmd === 'help') lines.push('Commands: help, echo, date, clear');
                else if (cmd.indexOf('echo ') === 0) lines.push(cmd.slice(5));
                else if (cmd === 'date') lines.push(new Date().toString());
                else if (cmd === 'clear') lines = [];
                else if (cmd) lines.push('Unknown command');
                out.textContent = lines.join('\\n');
                out.scrollTop = out.scrollHeight;
            });
        }
        if (app === 'files') {
            var pathEl = win.querySelector('#fosFmPath');
            var listEl = win.querySelector('#fosFmList');
            function renderFiles() {
                var node = fsNode(fsPath);
                if (!node) { fsPath = []; node = fsRoot; }
                pathEl.textContent = '/' + fsPath.join('/');
                listEl.innerHTML = '';
                fsSelected = null;
                (node.children || []).forEach(function (c) {
                    var li = document.createElement('li');
                    li.textContent = (c.type === 'dir' ? '📁 ' : '📄 ') + c.name;
                    li.addEventListener('click', function () { fsSelected = c.name; });
                    li.addEventListener('dblclick', function () {
                        if (c.type === 'dir') { fsPath.push(c.name); renderFiles(); }
                        else { openFileEditor(c); }
                    });
                    listEl.appendChild(li);
                });
            }
            win.querySelector('[data-act="up"]').addEventListener('click', function () { if (fsPath.length) { fsPath.pop(); renderFiles(); } });
            win.querySelector('[data-act="newfile"]').addEventListener('click', function () {
                var name = prompt('File name'); if (!name) return;
                var node = fsNode(fsPath); node.children.push({ name: name, type: 'file', content: '' }); saveFs(); renderFiles();
            });
            win.querySelector('[data-act="newdir"]').addEventListener('click', function () {
                var name = prompt('Folder name'); if (!name) return;
                var node = fsNode(fsPath); node.children.push({ name: name, type: 'dir', children: [] }); saveFs(); renderFiles();
            });
            win.querySelector('[data-act="del"]').addEventListener('click', function () {
                if (!fsSelected) return;
                var node = fsNode(fsPath);
                node.children = node.children.filter(function (c) { return c.name !== fsSelected; });
                saveFs(); renderFiles();
            });
            win.querySelector('[data-act="rename"]').addEventListener('click', function () {
                if (!fsSelected) return;
                var name = prompt('New name', fsSelected); if (!name) return;
                var node = fsNode(fsPath);
                var c = node.children.filter(function (x) { return x.name === fsSelected; })[0];
                if (c) { c.name = name; saveFs(); renderFiles(); }
            });
            renderFiles();
        }
    }

    function startClock() {
        var clock = document.getElementById('fosClock');
        function tick() {
            if (clock) clock.textContent = new Date().toLocaleTimeString();
        }
        tick();
        clockTimer = setInterval(tick, 1000);
    }

    function bindUi() {
        var desktopEl = document.getElementById('fosDesktop');
        if (!desktopEl) return;
        desktopEl.querySelectorAll('.fos-icon').forEach(function (icon) {
            icon.addEventListener('dblclick', function () { openApp(icon.getAttribute('data-app')); });
        });
        var startBtn = document.getElementById('fosStart');
        var startMenu = document.getElementById('fosStartMenu');
        if (startBtn && startMenu) {
            startBtn.addEventListener('click', function () {
                startMenu.style.display = startMenu.style.display === 'flex' ? 'none' : 'flex';
                startMenu.style.flexDirection = 'column';
            });
        }
        if (startMenu) {
            startMenu.querySelectorAll('button').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    openApp(btn.getAttribute('data-app'));
                    startMenu.style.display = 'none';
                });
            });
        }
        // single click open for convenience
        desktopEl.querySelectorAll('.fos-icon').forEach(function (icon) {
            icon.addEventListener('click', function () { openApp(icon.getAttribute('data-app')); });
        });
    }

    function cleanup() {
        if (clockTimer) { clearInterval(clockTimer); clockTimer = 0; }
        root = null;
        desktop = null;
    }

    function openFileEditor(fileNode) {
        openApp('notepad');
        var wins = document.getElementById('fosWindows');
        var win = wins ? wins.lastChild : null;
        if (!win) return;
        var ta = win.querySelector('textarea');
        if (!ta) return;
        ta.value = fileNode.content || '';
        var btn = document.createElement('button');
        btn.textContent = 'Save';
        btn.style.marginTop = '6px';
        btn.style.padding = '4px 8px';
        btn.style.borderRadius = '4px';
        btn.style.border = 'none';
        btn.style.background = '#2563eb';
        btn.style.color = '#fff';
        btn.style.cursor = 'pointer';
        btn.addEventListener('click', function () { fileNode.content = ta.value; saveFs(); });
        win.querySelector('.fos-body').appendChild(btn);
    }

    function open() {
        cleanup();
        injectStyles();
        var body = document.getElementById('modalGameBody');
        if (!body) return;
        body.innerHTML = buildMarkup();
        root = document.getElementById('fosDesktop');
        desktop = root;
        document.getElementById('gameModal').style.display = 'flex';
        document.body.classList.add('in-game');
        bindUi();
        startClock();
    }

    global.openFakeOsGame = open;
    global.fakeOsCleanup = cleanup;
})(window);
