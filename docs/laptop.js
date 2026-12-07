/* LessFun — Laptop Builder · a MacBook on the desk, peek inside the screen (nothing in there yet) */
(function () {
    'use strict';

    var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif';
    var TAU = Math.PI * 2;

    var canvas = null, ctx = null, stage = null, resizeObs = null;
    var raf = 0, running = false, lastFrame = 0;
    var W = 1200, H = 720, DPR = 1;

    var t = 0;          // wall time (s) for animations
    var bootT = -1;     // seconds since the lid was opened (-1 = menu, screen off)
    var menuOpen = true;

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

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

    function laptopGeom() {
        var lw = Math.min(W * 0.58, 700);          // lid outer width
        var lidH = lw * 0.64;
        var lidX = (W - lw) / 2, lidY = H * 0.13;
        var bezel = Math.max(6, lw * 0.032);
        var hingeY = lidY + lidH;
        var deckH = clamp(lw * 0.15, 34, 96);
        var deckTopW = lw * 0.99, deckBotW = lw * 1.14;
        var deckY = hingeY + 2, deckBotY = deckY + deckH;
        return {
            lw: lw, lidH: lidH, lidX: lidX, lidY: lidY, bezel: bezel,
            hingeY: hingeY, deckH: deckH, deckY: deckY, deckBotY: deckBotY,
            deckTopW: deckTopW, deckBotW: deckBotW,
            sx: lidX + bezel, sy: lidY + bezel,
            sw: lw - bezel * 2, sh: lidH - bezel * 2
        };
    }

    /* ------------------------- drawing ------------------------- */

    function drawWallpaper(g, sw, sh) {
        var wg = g.createLinearGradient(0, 0, sw, sh);
        wg.addColorStop(0, '#241a5e');
        wg.addColorStop(0.55, '#6d3a92');
        wg.addColorStop(1, '#d96a8b');
        g.fillStyle = wg;
        g.fillRect(0, 0, sw, sh);
        var b1 = g.createRadialGradient(sw * 0.25, sh * 0.7, 4, sw * 0.25, sh * 0.7, sw * 0.55);
        b1.addColorStop(0, 'rgba(255,190,120,.35)');
        b1.addColorStop(1, 'rgba(255,190,120,0)');
        g.fillStyle = b1;
        g.fillRect(0, 0, sw, sh);
        var b2 = g.createRadialGradient(sw * 0.8, sh * 0.2, 4, sw * 0.8, sh * 0.2, sw * 0.5);
        b2.addColorStop(0, 'rgba(120,220,255,.30)');
        b2.addColorStop(1, 'rgba(120,220,255,0)');
        g.fillStyle = b2;
        g.fillRect(0, 0, sw, sh);
    }

    function drawScreen(g, gm, boot) {
        var sx = gm.sx, sy = gm.sy, sw = gm.sw, sh = gm.sh;
        g.save();
        rr(g, sx, sy, sw, sh, sw * 0.02);
        g.clip();
        // black glass base
        g.fillStyle = '#000';
        g.fillRect(sx, sy, sw, sh);
        var a = clamp(boot * 1.35, 0, 1); // wallpaper fades in during the boot
        if (a > 0) {
            g.save();
            g.globalAlpha = a;
            g.translate(sx, sy);
            drawWallpaper(g, sw, sh);
            // menu bar
            var mbH = sh * 0.052;
            g.fillStyle = 'rgba(255,255,255,.16)';
            g.fillRect(0, 0, sw, mbH);
            g.fillStyle = 'rgba(255,255,255,.92)';
            g.font = '600 ' + Math.max(8, sh * 0.032) + 'px ' + FONT;
            g.textAlign = 'left';
            g.fillText('Laptop Builder', 10, mbH * 0.72);
            g.textAlign = 'right';
            var d = new Date();
            g.fillText(d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2), sw - 10, mbH * 0.72);
            g.textAlign = 'left';
            // notch
            g.fillStyle = '#000';
            rr(g, sw / 2 - sw * 0.07, 0, sw * 0.14, mbH * 0.9, 4);
            g.fill();
            // "empty inside" placeholder + blinking cursor
            var fs = sw * 0.042;
            g.font = '600 ' + fs + 'px ' + FONT;
            g.textAlign = 'center';
            var msg = 'nothing here yet';
            var mw = g.measureText(msg).width;
            g.fillStyle = 'rgba(255,255,255,' + (0.88 * a) + ')';
            g.fillText(msg, sw / 2, sh * 0.52);
            if (Math.sin(t * 4) > -0.2) {
                g.fillText('_', sw / 2 + mw / 2 + fs * 0.28, sh * 0.52);
            }
            g.restore();
        }
        if (boot < 1) {
            // boot spinner on the black glass
            g.strokeStyle = 'rgba(255,255,255,.85)';
            g.lineWidth = Math.max(2, sw * 0.008);
            g.beginPath();
            var ang = t * 6;
            g.arc(sx + sw / 2, sy + sh / 2, sw * 0.055, ang, ang + 1.4);
            g.stroke();
        }
        // glass sheen
        var sheen = g.createLinearGradient(sx, sy, sx + sw * 0.6, sy + sh);
        sheen.addColorStop(0, 'rgba(255,255,255,.07)');
        sheen.addColorStop(0.4, 'rgba(255,255,255,0)');
        g.fillStyle = sheen;
        g.fillRect(sx, sy, sw, sh);
        g.restore();
    }

    function drawLaptop(g, boot) {
        var gm = laptopGeom();
        var cx = W / 2;
        // floor shadow
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.beginPath();
        g.ellipse(cx, gm.deckBotY + 10, gm.deckBotW * 0.55, 13, 0, 0, TAU);
        g.fill();
        // soft glow above the screen once it is on
        if (boot > 0) {
            var glow = g.createRadialGradient(cx, gm.lidY + gm.lidH * 0.5, 10, cx, gm.lidY + gm.lidH * 0.5, gm.lw * 0.9);
            glow.addColorStop(0, 'rgba(150,170,255,' + (0.10 * boot) + ')');
            glow.addColorStop(1, 'rgba(150,170,255,0)');
            g.fillStyle = glow;
            g.fillRect(0, 0, W, H);
        }
        // keyboard deck (trapezoid, wider at the front edge)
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
        // keys (slightly smaller toward the hinge)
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
        // screen light cast onto the deck
        if (boot > 0) {
            var cast = g.createLinearGradient(0, gm.hingeY, 0, gm.deckBotY);
            cast.addColorStop(0, 'rgba(160,180,255,' + (0.16 * boot) + ')');
            cast.addColorStop(1, 'rgba(160,180,255,0)');
            g.beginPath();
            g.moveTo(deckTopL, gm.deckY);
            g.lineTo(deckTopR, gm.deckY);
            g.lineTo(deckBotR, gm.deckBotY);
            g.lineTo(deckBotL, gm.deckBotY);
            g.closePath();
            g.fillStyle = cast;
            g.fill();
        }
        // hinge
        g.fillStyle = '#5d636e';
        rr(g, gm.lidX + 4, gm.hingeY - 3, gm.lw - 8, 6, 3);
        g.fill();
        // lid (aluminum shell)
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
        // black bezel
        g.fillStyle = '#04060a';
        rr(g, gm.lidX + gm.bezel, gm.lidY + gm.bezel, gm.sw, gm.sh, gm.sw * 0.02);
        g.fill();
        // the screen itself — you can see inside it
        drawScreen(g, gm, boot);
    }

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
        var boot = bootT < 0 ? 0 : clamp(bootT / 1.4, 0, 1);
        drawLaptop(ctx, boot);
    }

    /* ------------------------- loop ------------------------- */

    function frame(ts) {
        if (!running) return;
        raf = requestAnimationFrame(frame);
        if (!lastFrame) lastFrame = ts;
        var dt = Math.min(0.05, (ts - lastFrame) / 1000);
        lastFrame = ts;
        t += dt;
        if (bootT >= 0) bootT += dt;
        render();
    }

    /* ------------------------- open / close ------------------------- */

    function openLid() {
        if (!menuOpen) return;
        menuOpen = false;
        bootT = 0;
        var menu = document.getElementById('lbMenu');
        if (menu) menu.classList.remove('is-on');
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
                            '<p class="ch-lede">A shiny MacBook on the desk. Open the lid and look inside the screen \u2014 nothing in there yet.</p>' +
                            '<button type="button" class="ch-play" onclick="laptopBuilderOpen()">Open the MacBook</button>' +
                            '<button type="button" class="ch-back" onclick="closeGame()">Back to Games</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        document.getElementById('gameModal').style.display = 'flex';
        canvas = document.getElementById('lbCanvas');
        stage = document.getElementById('lbStage');
        ctx = canvas ? canvas.getContext('2d') : null;
        if (!ctx) { alert('Laptop Builder could not start on this browser.'); return; }
        t = 0; bootT = -1; menuOpen = true;
        resize();
        if (window.ResizeObserver && stage) {
            resizeObs = new ResizeObserver(resize);
            resizeObs.observe(stage);
        }
        running = true;
        lastFrame = 0;
        raf = requestAnimationFrame(frame);
    }

    function cleanup() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        canvas = null;
        stage = null;
        ctx = null;
        bootT = -1;
        menuOpen = true;
    }

    window.openLaptopBuilderGame = open;
    window.laptopBuilderOpen = openLid;
    window.laptopBuilderCleanup = cleanup;
    window.laptopBuilderDebug = function () { return { W: W, H: H, t: t, bootT: bootT, menuOpen: menuOpen }; };
})();
