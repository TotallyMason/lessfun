/* LessFun — Build a Data Center · top-down 2D builder */
(function (global) {
    'use strict';

    var STYLE_ID = 'dcStyles';
    var canvas = null;
    var ctx = null;
    var body = null;
    var raf = 0;
    var running = false;
    var W = 0, H = 0;
    var dpr = 1;

    var COLS = 16;
    var ROWS = 10;
    var TILE = 0;
    var OX = 0, OY = 0;

    var money = 500;
    var heat = 0;
    var power = 0;
    var score = 0;
    var lastTick = 0;
    var selected = 1; // 1 rack, 2 cooling, 3 generator

    var grid = []; // 2D array of item objects or null
    for (var r = 0; r < ROWS; r++) { grid[r] = []; for (var c = 0; c < COLS; c++) grid[r][c] = null; }

    var ITEMS = {
        1: { name: 'Rack', cost: 100, power: -2, heat: 3, income: 5, color: '#3b82f6', dark: '#1d4ed8' },
        2: { name: 'Cooling', cost: 150, power: -1, heat: -5, income: 0, color: '#22d3ee', dark: '#0891b2' },
        3: { name: 'Generator', cost: 200, power: 5, heat: 1, income: 0, color: '#f59e0b', dark: '#b45309' }
    };

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var s = document.createElement('style');
        s.id = STYLE_ID;
        s.textContent = '.dc-wrap{position:absolute;inset:0;overflow:hidden;background:#0b1020;font-family:system-ui,-apple-system,sans-serif;color:#e6eefc;user-select:none;touch-action:none}' +
            '.dc-hud{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:8px;flex-wrap:wrap;z-index:5;pointer-events:none}' +
            '.dc-pill{padding:6px 10px;border-radius:10px;background:rgba(15,23,42,.82);border:1px solid rgba(148,163,184,.25);font-size:12px;font-weight:700}' +
            '.dc-toolbar{position:absolute;bottom:10px;left:10px;right:10px;display:flex;gap:8px;flex-wrap:wrap;z-index:5;justify-content:center}' +
            '.dc-btn{border:1px solid rgba(148,163,184,.3);background:rgba(15,23,42,.85);color:#e6eefc;border-radius:10px;padding:8px 12px;font:inherit;font-size:12px;font-weight:700;cursor:pointer}' +
            '.dc-btn.is-active{background:#2563eb;border-color:#60a5fa}' +
            '.dc-help{position:absolute;top:52px;left:10px;right:10px;text-align:center;font-size:11px;color:rgba(226,232,240,.7);pointer-events:none;z-index:5}';
        document.head.appendChild(s);
    }

    function resize() {
        if (!canvas) return;
        dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
        W = body.clientWidth || window.innerWidth;
        H = body.clientHeight || window.innerHeight;
        canvas.width = Math.floor(W * dpr);
        canvas.height = Math.floor(H * dpr);
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var usableW = W - 24;
        var usableH = H - 120;
        TILE = Math.max(24, Math.floor(Math.min(usableW / COLS, usableH / ROWS)));
        OX = Math.floor((W - COLS * TILE) / 2);
        OY = 90;
    }

    function reset() {
        money = 500; heat = 0; power = 0; score = 0; lastTick = performance.now();
        for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) grid[r][c] = null;
        recalc();
    }

    function recalc() {
        power = 0; heat = 0;
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var it = grid[r][c];
                if (!it) continue;
                var d = ITEMS[it.type];
                power += d.power;
                heat += d.heat;
            }
        }
    }

    function update(dt) {
        var now = performance.now();
        if (now - lastTick >= 1000) {
            lastTick = now;
            var activeRacks = 0;
            if (power >= 0 && heat <= 24) {
                for (var r = 0; r < ROWS; r++) {
                    for (var c = 0; c < COLS; c++) {
                        var it = grid[r][c];
                        if (it && it.type === 1) activeRacks++;
                    }
                }
            }
            var income = activeRacks * ITEMS[1].income;
            money += income;
            score += income;
            // passive heat decay
            heat = Math.max(0, heat - 0.5);
            recalc();
        }
        heat = Math.max(0, heat - dt * 0.02);
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);
        // floor
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, W, H);
        // grid
        ctx.strokeStyle = 'rgba(148,163,184,0.12)';
        ctx.lineWidth = 1;
        for (var c = 0; c <= COLS; c++) {
            ctx.beginPath();
            ctx.moveTo(OX + c * TILE, OY);
            ctx.lineTo(OX + c * TILE, OY + ROWS * TILE);
            ctx.stroke();
        }
        for (var r = 0; r <= ROWS; r++) {
            ctx.beginPath();
            ctx.moveTo(OX, OY + r * TILE);
            ctx.lineTo(OX + COLS * TILE, OY + r * TILE);
            ctx.stroke();
        }
        // items
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var it = grid[r][c];
                if (!it) continue;
                var d = ITEMS[it.type];
                var x = OX + c * TILE + 4;
                var y = OY + r * TILE + 4;
                var s = TILE - 8;
                var rad = 8;
                ctx.fillStyle = d.dark;
                roundRect(ctx, x, y, s, s, rad);
                ctx.fill();
                ctx.fillStyle = d.color;
                roundRect(ctx, x + 2, y + 2, s - 4, s - 4, rad - 2);
                ctx.fill();
                // icon letter
                ctx.fillStyle = '#fff';
                ctx.font = 'bold ' + Math.max(10, TILE * 0.35) + 'px system-ui';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                var label = it.type === 1 ? 'SRV' : (it.type === 2 ? 'COOL' : 'PWR');
                ctx.fillText(label, x + s / 2, y + s / 2);
            }
        }
        // hud text on canvas (backup)
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    function updateHud() {
        var moneyEl = document.getElementById('dcMoney');
        var powerEl = document.getElementById('dcPower');
        var heatEl = document.getElementById('dcHeat');
        var scoreEl = document.getElementById('dcScore');
        if (moneyEl) moneyEl.textContent = '$' + money;
        if (powerEl) powerEl.textContent = 'Power ' + power;
        if (heatEl) heatEl.textContent = 'Heat ' + heat.toFixed(1);
        if (scoreEl) scoreEl.textContent = 'Score ' + score;
    }

    function selectItem(type) {
        selected = type;
        for (var i = 1; i <= 3; i++) {
            var btn = document.getElementById('dcBtn' + i);
            if (btn) btn.classList.toggle('is-active', i === type);
        }
    }

    function placeAt(px, py) {
        var c = Math.floor((px - OX) / TILE);
        var r = Math.floor((py - OY) / TILE);
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
        var item = ITEMS[selected];
        if (grid[r][c]) return;
        if (money < item.cost) return;
        money -= item.cost;
        grid[r][c] = { type: selected };
        recalc();
        updateHud();
    }

    function removeAt(px, py) {
        var c = Math.floor((px - OX) / TILE);
        var r = Math.floor((py - OY) / TILE);
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
        var it = grid[r][c];
        if (!it) return;
        money += Math.floor(ITEMS[it.type].cost / 2);
        grid[r][c] = null;
        recalc();
        updateHud();
    }

    function loop(ts) {
        if (!running) return;
        var dt = 0.016;
        update(dt);
        draw();
        updateHud();
        raf = requestAnimationFrame(loop);
    }

    function buildUI() {
        body.innerHTML = '';
        var wrap = document.createElement('div');
        wrap.className = 'dc-wrap';
        body.appendChild(wrap);

        var hud = document.createElement('div');
        hud.className = 'dc-hud';
        hud.innerHTML = '<div class="dc-pill" id="dcMoney">$500</div>' +
            '<div class="dc-pill" id="dcPower">Power 0</div>' +
            '<div class="dc-pill" id="dcHeat">Heat 0.0</div>' +
            '<div class="dc-pill" id="dcScore">Score 0</div>';
        wrap.appendChild(hud);

        var help = document.createElement('div');
        help.className = 'dc-help';
        help.textContent = 'Click to place · Right-click to remove · 1 Rack 2 Cooling 3 Generator';
        wrap.appendChild(help);

        canvas = document.createElement('canvas');
        wrap.appendChild(canvas);
        ctx = canvas.getContext('2d');

        var toolbar = document.createElement('div');
        toolbar.className = 'dc-toolbar';
        toolbar.innerHTML = '<button class="dc-btn is-active" id="dcBtn1" onclick="window.DataCenter.select(1)">1 Rack $100</button>' +
            '<button class="dc-btn" id="dcBtn2" onclick="window.DataCenter.select(2)">2 Cooling $150</button>' +
            '<button class="dc-btn" id="dcBtn3" onclick="window.DataCenter.select(3)">3 Generator $200</button>' +
            '<button class="dc-btn" onclick="window.DataCenter.reset()">Reset</button>';
        wrap.appendChild(toolbar);

        canvas.addEventListener('click', function (e) {
            var rect = canvas.getBoundingClientRect();
            placeAt((e.clientX - rect.left), (e.clientY - rect.top));
        });
        canvas.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            var rect = canvas.getBoundingClientRect();
            removeAt((e.clientX - rect.left), (e.clientY - rect.top));
        });
        canvas.addEventListener('touchstart', function (e) {
            if (e.touches.length) {
                var t = e.touches[0];
                var rect = canvas.getBoundingClientRect();
                placeAt(t.clientX - rect.left, t.clientY - rect.top);
            }
        }, { passive: true });

        window.addEventListener('resize', resize);
        resize();
    }

    function open(bodyEl) {
        body = bodyEl;
        injectStyles();
        buildUI();
        reset();
        running = true;
        resize();
        raf = requestAnimationFrame(loop);
    }

    function close() {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        window.removeEventListener('resize', resize);
        if (body) body.innerHTML = '';
        canvas = null; ctx = null; body = null;
    }

    global.DataCenter = {
        open: open,
        close: close,
        select: selectItem,
        reset: reset
    };

    global.openDataCenterGame = function () {
        var gameModal = document.getElementById('gameModal');
        var gameBody = document.getElementById('modalGameBody');
        if (gameModal && gameBody) {
            window.currentGameId = 21;
            if (typeof trackRecentGame === 'function') trackRecentGame(21);
            document.getElementById('modalGameTitle').textContent = 'Build a Data Center';
            gameModal.style.display = 'flex';
            document.body.classList.add('in-game');
            open(gameBody);
        }
    };

    global.dataCenterCleanup = function () { close(); };
})(window);
