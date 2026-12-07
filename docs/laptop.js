/* LessFun — Laptop Builder · a MacBook open on the desk, showing the internals */
(function () {
    'use strict';

    var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif';
    var TAU = Math.PI * 2;

    var canvas = null, ctx = null, stage = null, resizeObs = null;
    var raf = 0, running = false, lastFrame = 0;
    var W = 1200, H = 720, DPR = 1;
    var t = 0;

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function lerp(a, b, s) { return a + (b - a) * s; }

    function rr(c, x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        c.beginPath();
        if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r);
        c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r);
        c.arcTo(x, y, x + w, y, r);
        c.closePath();
    }

    /* ------------------------- layout ------------------------- */

    function resize() {
        if (!stage || !canvas) return;
        var rect = stage.getBoundingClientRect();
        W = Math.max(340, Math.round(rect.width));
        H = Math.max(260, Math.round(rect.height));
        DPR = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(2, Math.round(W * DPR));
        canvas.height = Math.max(2, Math.round(H * DPR));
    }

    function laptopGeom() {
        var lw = Math.min(W * 0.58, 700);
        var lidH = lw * 0.64;
        var lidX = (W - lw) / 2, lidY = H * 0.13;
        var hingeY = lidY + lidH;
        var deckH = clamp(lw * 0.15, 34, 96);
        var deckTopW = lw * 0.99, deckBotW = lw * 1.14;
        var deckY = hingeY + 2, deckBotY = deckY + deckH;
        return {
            lw: lw, lidH: lidH, lidX: lidX, lidY: lidY,
            hingeY: hingeY, deckH: deckH, deckY: deckY, deckBotY: deckBotY,
            deckTopW: deckTopW, deckBotW: deckBotW,
            // screen area (inside the black bezel)
            sx: lidX + lw * 0.1, sy: lidY + lw * 0.1,
            sw: lw * 0.8, sh: lidH * 0.78
        };
    }

    /* ------------------------- interior (MacBook guts) ------------------------- */

    function drawInterior(g, gm) {
        var cx = W / 2;
        // logic board outline
        var boardW = gm.sw * 0.88, boardH = gm.sh * 0.78;
        var bx = gm.sx + (gm.sw - boardW) / 2, by = gm.sy + (gm.sh - boardH) / 2 + 12;
        g.strokeStyle = '#23293a';
        g.lineWidth = boardW * 0.014;
        g.setLineDash([boardW * 0.008, boardW * 0.008]);
        g.beginPath();
        rr(g, bx - boardW * 0.02, by - boardH * 0.08, boardW, boardH, 4);
        g.stroke();
        g.setLineDash([]);
        // CPU heat spreader (top-center)
        var cpuW = boardW * 0.18, cpuH = boardW * 0.07;
        g.fillStyle = '#a0a8b8';
        rr(g, bx + boardW / 2 - cpuW / 2, by + boardH * 0.08, cpuW, cpuH, 3);
        g.fill();
        g.strokeStyle = '#5a6475';
        g.lineWidth = 0.6;
        g.stroke();
        // CPU identifier
        g.fillStyle = '#646c7d';
        g.font = '500 ' + boardW * 0.022 + 'px ' + FONT;
        g.textAlign = 'center';
        g.fillText('M2 MAX', bx + boardW / 2, by + boardH * 0.08 + 1.8);
        // RAM slots
        var ramH = boardH * 0.06, ramW = boardW * 0.14, ramY = by + boardH * 0.18 + 8;
        for (var ri = 0; ri < 8; ri++) {
            var rx = bx + boardW * 0.07 + ri * (boardW * 0.1);
            g.fillStyle = '#4a5365';
            rr(g, rx, ramY, ramW, ramH, 2);
            g.fill();
        }
        // GPU die
        var gpuW = boardW * 0.22, gpuH = boardW * 0.055, gpuX = bx + boardW * 0.42;
        g.fillStyle = '#343d4f';
        rr(g, gpuX, by + boardH * 0.36, gpuW, gpuH, 2.5);
        g.fill();
        g.fillStyle = '#5a6475';
        g.font = '500 ' + boardW * 0.018 + 'px ' + FONT;
        g.fillText('GPU', gpuX + gpuW / 2, by + boardH * 0.36 + 3);
        // SSD (NVMe)
        var ssW = boardW * 0.09, ssH = boardW * 0.022, ssX = bx + boardW * 0.68;
        g.fillStyle = '#1e2431';
        g.fillRect(ssX, by + boardH * 0.62, ssW, ssH);
        g.strokeStyle = '#3a4458';
        g.strokeRect(ssX, by + boardH * 0.62, ssW, ssH);
        // Battery pack (center-bottom)
        var batW = boardW * 0.64, batH = boardH * 0.12, batX = bx + boardW * 0.18;
        g.fillStyle = '#151b25';
        rr(g, batX, by + boardH * 0.74 - 2, batW, batH, 5);
        g.fill();
        g.strokeStyle = '#252d3e';
        g.lineWidth = 1.2;
        g.stroke();
        // battery cells
        for (var bi = 0; bi < 3; bi++) {
            g.fillStyle = '#1e2634';
            rr(g, batX + batW * 0.06 + bi * (batW * 0.28), by + boardH * 0.76, batW * 0.26, batH * 0.46, 2);
            g.fill();
        }
        // Fan (top-right corner)
        var fanX = bx + boardW * 0.78, fanY = by + boardH * 0.12;
        g.fillStyle = '#1c222d';
        g.beginPath();
        g.arc(fanX, fanY, boardW * 0.032, 0, TAU);
        g.fill();
        g.strokeStyle = '#2d3645';
        g.beginPath();
        g.arc(fanX, fanY, boardW * 0.032, 0, TAU);
        g.stroke();
        // fan blades spinning
        var bladeAng = t * 2.8;
        for (var bi = 0; bi < 3; bi++) {
            g.strokeStyle = '#424c5d';
            g.lineWidth = boardW * 0.006;
            g.beginPath();
            var a1 = bladeAng + bi * TAU / 3;
            g.moveTo(fanX, fanY);
            g.lineTo(fanX + Math.cos(a1) * boardW * 0.032, fanY + Math.sin(a1) * boardW * 0.032);
            g.stroke();
        }
        // Thermal pads (between CPU and heat sink mockup)
        g.fillStyle = '#3a4458';
        rr(g, bx + boardW / 2 - cpuW / 2 - 2, by + boardH * 0.18, cpuW, 4, 1);
        g.fill();
        // Wi-Fi / Bluetooth antenna
        g.fillStyle = '#5a6475';
        rr(g, bx, by + boardH * 0.88, boardW * 0.15, boardH * 0.04, 1.5);
        g.fill();
    }

    /* ------------------------- external MacBook shell ------------------------- */

    function drawLaptop(g) {
        var gm = laptopGeom();
        var cx = W / 2;
        // floor shadow
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.beginPath();
        g.ellipse(cx, gm.deckBotY + 10, (gm.deckBotW - gm.deckTopW) / 2 * 0.55, 13, 0, 0, TAU);
        g.fill();
        // keyboard deck (trapezoid)
        var deckTopL = cx - gm.deckTopW / 2, deckTopR = cx + gm.deckTopW / 2;
        var deckBotL = cx - gm.deckBotW / 2, deckBotR = cx + gm.deckBotW / 2;
        var dg = g.createLinearGradient(0, gm.deckY, 0, gm.deckBotY);
        dg.addColorStop(0, '#cdd2dc');
        dg.addColorStop(0.6, '#a7adb8');
        dg.addColorStop(1, '#878d99');
        g.beginPath();
        g.moveTo(deckTopL, gm.deckY);
        g.lineTo(deckTopR, gm.deckY);
        g.lineTo(deckBotR, gm.deckBotY);
        g.lineTo(deckBotL, gm.deckBotY);
        g.closePath();
        g.fillStyle = dg;
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,.3)';
        g.lineWidth = 1;
        g.stroke();
        // front lip
        g.fillStyle = '#6f757f';
        rr(g, deckBotL, gm.deckBotY - 4, gm.deckBotW, 7, 3);
        g.fill();
        // keyboard well
        var kw = gm.deckTopW * 0.74, kh = gm.deckH * 0.5;
        var kx = cx - kw / 2, ky = gm.deckY + gm.deckH * 0.1;
        g.fillStyle = '#262a32';
        rr(g, kx, ky, kw, kh, 5);
        g.fill();
        // keys
        var rows = 5, cols = 14;
        for (var r = 0; r < rows; r++) {
            var shrink = 1 - (rows - 1 - r) * 0.045;
            var rh = (kh / rows) * 0.72 * shrink;
            var ry = ky + (r + 0.5) * (kh / rows) - rh / 2;
            for (var c = 0; c < cols; c++) {
                var kwd = (kw / cols) * 0.84 * shrink;
                var kxx = kx + (c + 0.5) * (kw / cols) - kwd / 2;
                g.fillStyle = r === 0 ? '#454b58' : '#3a404c';
                rr(g, kxx, ry, kwd, rh, 1.5);
                g.fill();
            }
        }
        // trackpad
        var tw = kw * 0.32, th = gm.deckH * 0.26;
        g.fillStyle = '#b6bbc6';
        rr(g, cx - tw / 2, gm.deckBotY - th - gm.deckH * 0.08, tw, th, 4);
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,.18)';
        g.stroke();
        // screen light cast onto deck
        g.fillStyle = 'rgba(160,180,255,0.08)';
        var castL = deckTopL, castW = deckTopR - deckTopL;
        g.fillRect(castL, gm.lidY + gm.lidH * 0.05, castW, gm.lidH * 0.2);
        // hinge
        g.fillStyle = '#5d636e';
        rr(g, gm.lidX + 4, gm.hingeY - 3, gm.lw - 8, 6, 3);
        g.fill();
        // lid (aluminum)
        var lg = g.createLinearGradient(gm.lidX, 0, gm.lidX + gm.lw, 0);
        lg.addColorStop(0, '#d9dde5');
        lg.addColorStop(0.5, '#b3b9c4');
        lg.addColorStop(1, '#8d939f');
        rr(g, gm.lidX, gm.lidY, gm.lw, gm.lidH, gm.lw * 0.028);
        g.fillStyle = lg;
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,.4)';
        g.lineWidth = 1.5;
        g.stroke();
        // screen bezel (black)
        g.fillStyle = '#04060a';
        rr(g, gm.lidX + gm.lw * 0.1, gm.lidY + gm.lidH * 0.08, gm.sw, gm.sh, gm.sw * 0.02);
        g.fill();
        // interior visible through the opened screen
        drawInterior(g, gm);
    }

    /* ------------------------- render ------------------------- */

    function render() {
        if (!ctx) return;
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        // desk
        var bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#181b24');
        bg.addColorStop(1, '#090b10');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        var vig = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.2, W / 2, H * 0.5, H * 0.95);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(0,0,0,.55)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);
        drawLaptop(ctx);
    }

    /* ------------------------- loop ------------------------- */

    function frame(ts) {
        if (!running) return;
        raf = requestAnimationFrame(frame);
        if (!lastFrame) lastFrame = ts;
        var dt = Math.min(0.05, (ts - lastFrame) / 1000);
        lastFrame = ts;
        t += dt;
        render();
    }

    /* ------------------------- open / close ------------------------- */

    function lbHideMenu() {
        var menu = document.getElementById('lbMenu');
        if (menu) menu.classList.remove('is-on');
    }

    function lbExitToGames() {
        cleanup();
        closeGame();
    }

    function cleanup() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        canvas = null;
        stage = null;
        ctx = null;
        t = 0;
    }

    function open() {
        if (typeof currentGameId !== 'undefined') currentGameId = 21;
        if (typeof trackRecentGame === 'function') trackRecentGame(21);
        if (window.Games3D && window.Games3D.stop) window.Games3D.stop();
        document.getElementById('modalGameTitle').textContent = 'Laptop Builder';
        var body = document.getElementById('modalGameBody');
        body.innerHTML =
            '<div class="ch-wrap">' +
                '<div class="ch-stage" id="lbStage">' +
                    '<canvas id="lbCanvas" class="lb-canvas"></canvas>' +
                    '<div class="ch-menu is-on" id="lbMenu">' +
                        '<div class="ch-menu-card">' +
                            '<span class="ch-kicker">LESSFUN \u00b7 LAPTOP BUILDER</span>' +
                            '<h2>Laptop Builder</h2>' +
                            '<p class="ch-lede">A shiny MacBook open on the desk. Peek inside the screen — the logic board, CPU, RAM, SSD, battery and fans are visible.</p>' +
                            '<button type="button" class="ch-play" id="lbBtnGotIt">Got it — let me browse</button>' +
                            '<button type="button" class="ch-back" id="lbBtnExit">Back to Games</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        // attach click handlers after DOM is set (avoids inline onclick scope issues)
        var btnGotIt = document.getElementById('lbBtnGotIt');
        var btnExit = document.getElementById('lbBtnExit');
        if (btnGotIt) btnGotIt.onclick = lbHideMenu;
        if (btnExit) btnExit.onclick = lbExitToGames;
        document.getElementById('gameModal').style.display = 'flex';
        canvas = document.getElementById('lbCanvas');
        stage = document.getElementById('lbStage');
        ctx = canvas ? canvas.getContext('2d') : null;
        if (!ctx) { alert('Laptop Builder could not start on this browser.'); return; }
        t = 0;
        resize();
        if (window.ResizeObserver && stage) {
            resizeObs = new ResizeObserver(resize);
            resizeObs.observe(stage);
        }
        running = true;
        lastFrame = 0;
        raf = requestAnimationFrame(frame);
    }

    // expose to window BEFORE open() runs
    window.openLaptopBuilderGame = open;
    window.laptopBuilderCleanup = cleanup;
    window.laptopBuilderDebug = function () { return { W: W, H: H, t: t }; };
    window.lbHideMenu = lbHideMenu;
    window.lbExitToGames = lbExitToGames;
})();