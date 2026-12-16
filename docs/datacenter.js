/* LessFun — Build a Data Center · complex top-down 2D builder */
(function (global) {
    'use strict';

    var STYLE_ID = 'dcStyles';
    var canvas = null, ctx = null, body = null, raf = 0, running = false;
    var W = 0, H = 0, dpr = 1;

    var COLS = 22, ROWS = 14;
    var TILE = 0, OX = 0, OY = 0;

    var TOOLS = {
        0: { name: 'Demolish', cost: 0, color: '#ef4444' },
        1: { name: 'Rack', cost: 120, power: -3, heat: 4, upkeep: 2, income: 10, maxTier: 3, color: '#3b82f6', dark: '#1d4ed8' },
        2: { name: 'Cooling', cost: 200, power: -2, heat: -8, upkeep: 3, income: 0, maxTier: 3, color: '#22d3ee', dark: '#0891b2', radius: 3 },
        3: { name: 'Generator', cost: 300, power: 8, heat: 2, upkeep: 4, income: 0, maxTier: 3, color: '#f59e0b', dark: '#b45309' },
        4: { name: 'Battery', cost: 260, power: 0, heat: 1, upkeep: 2, income: 0, maxTier: 3, color: '#a855f7', dark: '#7e22ce', cap: 100 },
        5: { name: 'Switch', cost: 160, power: -1, heat: 1, upkeep: 1, income: 0, maxTier: 3, color: '#10b981', dark: '#047857', radius: 4 },
        6: { name: 'Office', cost: 190, power: -1, heat: 1, upkeep: 2, income: 0, maxTier: 3, color: '#f472b6', dark: '#be185d' },
        7: { name: 'UPS', cost: 230, power: -1, heat: 1, upkeep: 2, income: 0, maxTier: 2, color: '#94a3b8', dark: '#475569' },
        8: { name: 'Fiber Hub', cost: 360, power: -2, heat: 2, upkeep: 4, income: 0, maxTier: 2, color: '#eab308', dark: '#a16207', radius: 6 }
    };

    var grid = [];
    for (var r = 0; r < ROWS; r++) { grid[r] = []; for (var c = 0; c < COLS; c++) grid[r][c] = null; }

    var money = 1200, score = 0, research = 0;
    var powerTotal = 0, heatGrid = [];
    for (var r = 0; r < ROWS; r++) { heatGrid[r] = []; for (var c = 0; c < COLS; c++) heatGrid[r][c] = 0; }
    var batteryStored = 0, batteryCap = 0;
    var demand = 5, uptimeTicks = 0, totalTicks = 0;
    var paused = false, speed = 1;
    var selectedTool = 1;
    var lastTile = null;
    var lastTick = 0, tickAccum = 0;
    var eventText = '', eventTimer = 0, eventType = '';
    var ambientHeat = 0;
    var powerMultiplier = 1, upkeepMultiplier = 1, demandMultiplier = 1;

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var s = document.createElement('style');
        s.id = STYLE_ID;
        s.textContent =
            '.dc-wrap{position:absolute;inset:0;overflow:hidden;background:#050b18;font-family:system-ui,-apple-system,sans-serif;color:#e6eefc;user-select:none;touch-action:none}' +
            '.dc-hud{position:absolute;top:8px;left:8px;right:8px;display:flex;gap:6px;flex-wrap:wrap;z-index:6;pointer-events:none}' +
            '.dc-pill{padding:5px 9px;border-radius:9px;background:rgba(15,23,42,.85);border:1px solid rgba(148,163,184,.25);font-size:11px;font-weight:700}' +
            '.dc-toolbar{position:absolute;bottom:8px;left:8px;right:8px;display:flex;gap:6px;flex-wrap:wrap;z-index:6;justify-content:center}' +
            '.dc-btn{border:1px solid rgba(148,163,184,.3);background:rgba(15,23,42,.88);color:#e6eefc;border-radius:9px;padding:7px 10px;font:inherit;font-size:11px;font-weight:700;cursor:pointer;min-width:64px}' +
            '.dc-btn.is-active{background:#2563eb;border-color:#60a5fa}' +
            '.dc-btn small{display:block;font-size:9px;opacity:.7;font-weight:600}' +
            '.dc-side{position:absolute;top:46px;right:8px;width:210px;z-index:6;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.25);border-radius:10px;padding:10px;font-size:11px}' +
            '.dc-side h4{margin:0 0 6px;font-size:12px}' +
            '.dc-side .row{display:flex;justify-content:space-between;margin:3px 0}' +
            '.dc-side button{width:100%;margin-top:6px;border:0;border-radius:8px;padding:7px;background:#2563eb;color:#fff;font:inherit;font-size:11px;font-weight:700;cursor:pointer}' +
            '.dc-event{position:absolute;top:46px;left:8px;right:226px;text-align:center;font-size:11px;color:#fbbf24;pointer-events:none;z-index:6;min-height:16px}' +
            '.dc-help{position:absolute;bottom:62px;left:8px;right:8px;text-align:center;font-size:10px;color:rgba(226,232,240,.65);pointer-events:none;z-index:6}';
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
        var usableW = W - 240;
        var usableH = H - 120;
        TILE = Math.max(20, Math.floor(Math.min(usableW / COLS, usableH / ROWS)));
        OX = Math.floor((W - 220 - COLS * TILE) / 2);
        OY = 70;
        if (OX < 8) OX = 8;
    }

    function tierMult(t) { return 1 + (t - 1) * 0.5; }

    function reset() {
        money = 1200; score = 0; research = 0; batteryStored = 0; batteryCap = 0;
        demand = 5; uptimeTicks = 0; totalTicks = 0;
        paused = false; speed = 1; eventText = ''; eventTimer = 0; eventType = '';
        ambientHeat = 0; powerMultiplier = 1; upkeepMultiplier = 1; demandMultiplier = 1;
        lastTile = null;
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) { grid[r][c] = null; heatGrid[r][c] = 0; }
        }
        lastTick = performance.now(); tickAccum = 0;
        recalc();
    }

    function recalc() {
        powerTotal = 0; batteryCap = 0;
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var cell = grid[r][c];
                if (!cell) continue;
                var d = TOOLS[cell.type];
                powerTotal += d.power * tierMult(cell.tier);
                if (cell.type === 4) batteryCap += d.cap * tierMult(cell.tier);
            }
        }
        if (batteryStored > batteryCap) batteryStored = batteryCap;
    }

    function heatAt(r, c) {
        if (r < 0 || c < 0 || r >= ROWS || c >= COLS) return 0;
        return heatGrid[r][c];
    }

    function tick() {
        totalTicks++;
        // power
        var need = 0;
        if (powerTotal < 0) need = -powerTotal * powerMultiplier;
        var discharged = 0;
        if (need > 0 && batteryStored > 0) {
            discharged = Math.min(need, batteryStored);
            batteryStored -= discharged;
            need -= discharged;
        }
        var powerOk = (need <= 0.001);

        // charge battery on surplus
        if (powerTotal > 0) {
            batteryStored = Math.min(batteryCap, batteryStored + powerTotal * 0.5);
        }

        // heat update: add sources
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                heatGrid[r][c] *= 0.92;
            }
        }
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var cell = grid[r][c];
                if (!cell) continue;
                var d = TOOLS[cell.type];
                if (d.heat) {
                    heatGrid[r][c] += d.heat * tierMult(cell.tier) + ambientHeat * 0.1;
                    // cooling radius
                    if (cell.type === 2) {
                        var rad = d.radius || 3;
                        for (var dr = -rad; dr <= rad; dr++) {
                            for (var dc = -rad; dc <= rad; dc++) {
                                if (dr === 0 && dc === 0) continue;
                                if (Math.abs(dr) + Math.abs(dc) > rad) continue;
                                var rr = r + dr, cc = c + dc;
                                if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
                                    heatGrid[rr][cc] -= (d.heat * tierMult(cell.tier)) / (rad * rad);
                                }
                            }
                        }
                    }
                }
            }
        }
        // heat diffusion
        var next = [];
        for (var r = 0; r < ROWS; r++) { next[r] = heatGrid[r].slice(); }
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var avg = (heatAt(r-1,c)+heatAt(r+1,c)+heatAt(r,c-1)+heatAt(r,c+1)) / 4;
                next[r][c] = heatGrid[r][c] * 0.85 + avg * 0.15;
            }
        }
        heatGrid = next;

        // active racks
        var activeRacks = 0;
        var networkBonus = 0;
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var cell = grid[r][c];
                if (!cell || cell.type !== 1) continue;
                if (!powerOk) continue;
                if (heatGrid[r][c] > 18) continue;
                // network: nearby switch
                var hasNet = false;
                for (var dr = -4; dr <= 4 && !hasNet; dr++) {
                    for (var dc = -4; dc <= 4; dc++) {
                        if (Math.abs(dr)+Math.abs(dc) > 4) continue;
                        var rr = r+dr, cc = c+dc;
                        if (rr<0||cc<0||rr>=ROWS||cc>=COLS) continue;
                        var n = grid[rr][cc];
                        if (n && n.type === 5) { hasNet = true; break; }
                    }
                }
                if (!hasNet) continue;
                activeRacks++;
            }
        }

        // offices
        var offices = 0;
        for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
            var cell = grid[r][c]; if (cell && cell.type === 6) offices++;
        }
        var staffFactor = 1 + offices * 0.08;

        // fiber hubs
        var fiber = 0;
        for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
            var cell = grid[r][c]; if (cell && cell.type === 8) fiber += tierMult(cell.tier);
        }
        var fiberFactor = 1 + fiber * 0.1;

        // demand
        demand = Math.max(3, Math.round((5 + Math.floor(score / 400)) * demandMultiplier));
        var demandRatio = demand > 0 ? Math.min(1.5, activeRacks / demand) : 1;
        if (activeRacks === 0) demandRatio = 0;

        var income = Math.round(activeRacks * 10 * staffFactor * fiberFactor * demandRatio * (1 + (research / 1000)));
        // upkeep
        var upkeep = 0;
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var cell = grid[r][c];
                if (!cell) continue;
                upkeep += TOOLS[cell.type].upkeep * tierMult(cell.tier);
            }
        }
        upkeep = Math.round(upkeep * upkeepMultiplier);

        money += income - upkeep;
        score += income;
        research += activeRacks;

        // event timer
        if (eventTimer > 0) {
            eventTimer--;
            if (eventTimer <= 0) {
                eventText = ''; eventType = '';
                ambientHeat = 0; powerMultiplier = 1; upkeepMultiplier = 1; demandMultiplier = 1;
            }
        } else if (Math.random() < 0.04) {
            var roll = Math.random();
            if (roll < 0.33) {
                eventType = 'heatwave'; eventText = 'Heat wave! Cooling stressed.'; ambientHeat = 6; eventTimer = 12;
            } else if (roll < 0.66) {
                eventType = 'storm'; eventText = 'Storm! Power output reduced.'; powerMultiplier = 0.7; eventTimer = 10;
            } else {
                eventType = 'demand'; eventText = 'Demand spike! More racks needed.'; demandMultiplier = 2; eventTimer = 12;
            }
        }

        if (powerOk) uptimeTicks++;
        totalTicks++;

        // clamp money
        if (money < 0) money = 0;
    }

    function update(dt) {
        if (paused) return;
        tickAccum += dt * speed;
        while (tickAccum >= 1) {
            tickAccum -= 1;
            tick();
        }
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#050b18';
        ctx.fillRect(0, 0, W, H);

        // grid
        ctx.strokeStyle = 'rgba(148,163,184,0.1)';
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

        // heat overlay
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var h = heatGrid[r][c];
                if (h <= 0.5) continue;
                var alpha = Math.min(0.55, h / 30);
                ctx.fillStyle = 'rgba(239,68,68,' + alpha + ')';
                ctx.fillRect(OX + c * TILE + 1, OY + r * TILE + 1, TILE - 2, TILE - 2);
            }
        }

        // items
        for (var r = 0; r < ROWS; r++) {
            for (var c = 0; c < COLS; c++) {
                var cell = grid[r][c];
                if (!cell) continue;
                var d = TOOLS[cell.type];
                var x = OX + c * TILE + 3;
                var y = OY + r * TILE + 3;
                var s = TILE - 6;
                ctx.fillStyle = d.dark;
                roundRect(ctx, x, y, s, s, 6);
                ctx.fill();
                ctx.fillStyle = d.color;
                roundRect(ctx, x + 2, y + 2, s - 4, s - 4, 5);
                ctx.fill();
                // tier pips
                for (var t = 0; t < cell.tier; t++) {
                    ctx.fillStyle = '#fff';
                    ctx.fillRect(x + 4 + t * 5, y + s - 7, 3, 3);
                }
                // label
                ctx.fillStyle = '#fff';
                ctx.font = 'bold ' + Math.max(8, TILE * 0.22) + 'px system-ui';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                var label = d.name.substring(0, 4).toUpperCase();
                ctx.fillText(label, x + s / 2, y + s / 2);
            }
        }

        // selection highlight
        if (lastTile) {
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2;
            ctx.strokeRect(OX + lastTile.c * TILE + 1, OY + lastTile.r * TILE + 1, TILE - 2, TILE - 2);
        }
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
        var demandEl = document.getElementById('dcDemand');
        var uptimeEl = document.getElementById('dcUptime');
        var eventEl = document.getElementById('dcEvent');
        if (moneyEl) moneyEl.textContent = '$' + money;
        if (powerEl) powerEl.textContent = 'Power ' + powerTotal.toFixed(1);
        if (heatEl) {
            var avgHeat = 0, cnt = 0;
            for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) { avgHeat += heatGrid[r][c]; cnt++; }
            heatEl.textContent = 'Heat ' + (avgHeat / cnt).toFixed(1);
        }
        if (scoreEl) scoreEl.textContent = 'Score ' + score;
        if (demandEl) demandEl.textContent = 'Demand ' + demand;
        if (uptimeEl) {
            var pct = totalTicks > 0 ? Math.round((uptimeTicks / totalTicks) * 100) : 100;
            uptimeEl.textContent = 'Uptime ' + pct + '%';
        }
        if (eventEl) eventEl.textContent = eventText;
        // side panel
        var info = document.getElementById('dcInfo');
        if (info) {
            if (lastTile && grid[lastTile.r] && grid[lastTile.r][lastTile.c]) {
                var cell = grid[lastTile.r][lastTile.c];
                var d = TOOLS[cell.type];
                info.innerHTML = '<h4>' + d.name + ' (Tier ' + cell.tier + ')</h4>' +
                    '<div class="row"><span>Power</span><span>' + (d.power * tierMult(cell.tier)).toFixed(1) + '</span></div>' +
                    '<div class="row"><span>Heat</span><span>' + (d.heat * tierMult(cell.tier)).toFixed(1) + '</span></div>' +
                    '<div class="row"><span>Upkeep</span><span>$' + Math.round(d.upkeep * tierMult(cell.tier)) + '</span></div>' +
                    '<button onclick="window.DataCenter.upgrade()">Upgrade ($' + upgradeCost(cell) + ')</button>';
            } else {
                info.innerHTML = '<h4>Empty tile</h4><div class="row"><span>Tool</span><span>' + TOOLS[selectedTool].name + '</span></div>';
            }
        }
    }

    function upgradeCost(cell) {
        if (!cell || cell.tier >= TOOLS[cell.type].maxTier) return 0;
        return Math.round(TOOLS[cell.type].cost * (cell.tier + 1) * 0.8);
    }

    function selectTool(type) {
        selectedTool = type;
        for (var i = 0; i <= 8; i++) {
            var btn = document.getElementById('dcTool' + i);
            if (btn) btn.classList.toggle('is-active', i === type);
        }
    }

    function placeAt(px, py) {
        var c = Math.floor((px - OX) / TILE);
        var r = Math.floor((py - OY) / TILE);
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
        lastTile = { r: r, c: c };
        if (selectedTool === 0) { demolishAt(r, c); return; }
        var d = TOOLS[selectedTool];
        if (grid[r][c]) return;
        if (money < d.cost) return;
        money -= d.cost;
        grid[r][c] = { type: selectedTool, tier: 1 };
        recalc();
        updateHud();
    }

    function demolishAt(r, c) {
        var cell = grid[r][c];
        if (!cell) return;
        money += Math.floor(TOOLS[cell.type].cost * cell.tier * 0.5);
        grid[r][c] = null;
        recalc();
        updateHud();
    }

    function removeAt(px, py) {
        var c = Math.floor((px - OX) / TILE);
        var r = Math.floor((py - OY) / TILE);
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
        lastTile = { r: r, c: c };
        demolishAt(r, c);
    }

    function upgrade() {
        if (!lastTile) return;
        var cell = grid[lastTile.r] ? grid[lastTile.r][lastTile.c] : null;
        if (!cell) return;
        var d = TOOLS[cell.type];
        if (cell.tier >= d.maxTier) return;
        var cost = upgradeCost(cell);
        if (money < cost) return;
        money -= cost;
        cell.tier++;
        recalc();
        updateHud();
    }

    function loop(ts) {
        if (!running) return;
        var now = performance.now();
        var dt = Math.min(0.1, (now - lastTick) / 1000);
        lastTick = now;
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
        hud.innerHTML =
            '<div class="dc-pill" id="dcMoney">$1200</div>' +
            '<div class="dc-pill" id="dcPower">Power 0</div>' +
            '<div class="dc-pill" id="dcHeat">Heat 0.0</div>' +
            '<div class="dc-pill" id="dcScore">Score 0</div>' +
            '<div class="dc-pill" id="dcDemand">Demand 5</div>' +
            '<div class="dc-pill" id="dcUptime">Uptime 100%</div>';
        wrap.appendChild(hud);

        var eventEl = document.createElement('div');
        eventEl.className = 'dc-event';
        eventEl.id = 'dcEvent';
        wrap.appendChild(eventEl);

        var side = document.createElement('div');
        side.className = 'dc-side';
        side.innerHTML = '<div id="dcInfo"><h4>Empty tile</h4></div>';
        wrap.appendChild(side);

        canvas = document.createElement('canvas');
        wrap.appendChild(canvas);
        ctx = canvas.getContext('2d');

        var toolbar = document.createElement('div');
        toolbar.className = 'dc-toolbar';
        var html = '';
        html += '<button class="dc-btn" id="dcTool0" onclick="window.DataCenter.selectTool(0)">0 Demolish</button>';
        for (var i = 1; i <= 8; i++) {
            html += '<button class="dc-btn" id="dcTool' + i + '" onclick="window.DataCenter.selectTool(' + i + ')">' + i + ' ' + TOOLS[i].name + '<small>$' + TOOLS[i].cost + '</small></button>';
        }
        html += '<button class="dc-btn" onclick="window.DataCenter.togglePause()">Pause</button>';
        html += '<button class="dc-btn" onclick="window.DataCenter.setSpeed(1)">1x</button>';
        html += '<button class="dc-btn" onclick="window.DataCenter.setSpeed(2)">2x</button>';
        html += '<button class="dc-btn" onclick="window.DataCenter.setSpeed(4)">4x</button>';
        html += '<button class="dc-btn" onclick="window.DataCenter.reset()">Reset</button>';
        toolbar.innerHTML = html;
        wrap.appendChild(toolbar);

        var help = document.createElement('div');
        help.className = 'dc-help';
        help.textContent = 'Click place · Right-click demolish · Select tile then Upgrade in side panel · Space pause';
        wrap.appendChild(help);

        canvas.addEventListener('click', function (e) {
            var rect = canvas.getBoundingClientRect();
            placeAt(e.clientX - rect.left, e.clientY - rect.top);
        });
        canvas.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            var rect = canvas.getBoundingClientRect();
            removeAt(e.clientX - rect.left, e.clientY - rect.top);
        });
        canvas.addEventListener('touchstart', function (e) {
            if (e.touches.length) {
                var t = e.touches[0];
                var rect = canvas.getBoundingClientRect();
                placeAt(t.clientX - rect.left, t.clientY - rect.top);
            }
        }, { passive: true });

        window.addEventListener('resize', resize);
        window.addEventListener('keydown', keyHandler);
        resize();
        selectTool(1);
    }

    function keyHandler(e) {
        if (e.code === 'Space') { e.preventDefault(); togglePause(); }
        if (e.key >= '0' && e.key <= '8') selectTool(Number(e.key));
    }

    function togglePause() { paused = !paused; }

    function setSpeed(s) { speed = s; }

    function open(bodyEl) {
        body = bodyEl;
        injectStyles();
        buildUI();
        reset();
        running = true;
        lastTick = performance.now();
        raf = requestAnimationFrame(loop);
    }

    function close() {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', keyHandler);
        if (body) body.innerHTML = '';
        canvas = null; ctx = null; body = null;
    }

    global.DataCenter = {
        open: open,
        close: close,
        selectTool: selectTool,
        togglePause: togglePause,
        setSpeed: setSpeed,
        reset: reset,
        upgrade: upgrade
    };

    // backward compat
    global.DataCenter.select = selectTool;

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
