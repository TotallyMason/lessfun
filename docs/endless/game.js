/* Endless Walk: top-down, infinite, generated from coordinates.
   The same coordinates always give the same ground, so the world never ends
   and never needs saving. */
(function () {
    'use strict';

    var TILE = 40;        // pixels per tile on screen
    var WALK = 4;         // tiles per second
    var RUN = 7;          // tiles per second while Shift is held

    var canvas = document.getElementById('view');
    var ctx = canvas.getContext('2d');
    var posEl = document.getElementById('pos');

    var player = { x: 0.5, y: 0.5 }; // in tiles
    var keys = {};

    function hash(x, y) {
        var h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h = h ^ (h >>> 16);
        return (h >>> 0) / 4294967295;
    }

    // Returns a tile kind for integer tile coordinates.
    function tileAt(tx, ty) {
        // Dirt paths wind diagonally through the grass.
        var pathWave = Math.sin(tx * 0.07) + Math.cos(ty * 0.05);
        if (Math.abs(pathWave) < 0.12) return 'path';
        var r = hash(tx, ty);
        if (r < 0.03) return 'rock';
        if (r < 0.08) return 'flower';
        return 'grass';
    }

    var GRASS = ['#4f7a3a', '#557f3e', '#4a7335'];
    var PATH = '#8a7457';
    var ROCK = '#7a7470';
    var FLOWERS = ['#f2d16b', '#f28fb0', '#ffffff'];

    function drawTile(tx, ty, px, py) {
        var kind = tileAt(tx, ty);
        if (kind === 'path') {
            ctx.fillStyle = PATH;
            ctx.fillRect(px, py, TILE, TILE);
            return;
        }
        var r = hash(tx + 1000, ty - 1000);
        ctx.fillStyle = GRASS[Math.floor(r * GRASS.length)];
        ctx.fillRect(px, py, TILE, TILE);
        if (kind === 'rock') {
            ctx.fillStyle = ROCK;
            ctx.beginPath();
            ctx.ellipse(px + TILE / 2, py + TILE / 2, TILE * 0.3, TILE * 0.24, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (kind === 'flower') {
            ctx.fillStyle = FLOWERS[Math.floor(hash(tx - 7, ty + 9) * FLOWERS.length)];
            ctx.beginPath();
            ctx.arc(px + TILE * 0.5, py + TILE * 0.5, TILE * 0.09, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function resize() {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(window.innerWidth * dpr);
        canvas.height = Math.floor(window.innerHeight * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();

    window.addEventListener('keydown', function (e) {
        keys[e.code] = true;
        if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });

    function update(dt) {
        var forward = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
        var strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
        if (!forward && !strafe) return;
        var speed = (keys.ShiftLeft || keys.ShiftRight ? RUN : WALK) * dt;
        var len = Math.sqrt(forward * forward + strafe * strafe);
        player.x += (strafe / len) * speed;
        player.y -= (forward / len) * speed;
    }

    function draw() {
        var width = window.innerWidth;
        var height = window.innerHeight;
        ctx.fillStyle = '#1d2a1a';
        ctx.fillRect(0, 0, width, height);

        // Camera centred on the player.
        var camX = player.x * TILE - width / 2;
        var camY = player.y * TILE - height / 2;
        var firstX = Math.floor(camX / TILE) - 1;
        var firstY = Math.floor(camY / TILE) - 1;
        var lastX = Math.floor((camX + width) / TILE) + 1;
        var lastY = Math.floor((camY + height) / TILE) + 1;

        for (var ty = firstY; ty <= lastY; ty++) {
            for (var tx = firstX; tx <= lastX; tx++) {
                drawTile(tx, ty, tx * TILE - camX, ty * TILE - camY);
            }
        }

        // Player: a small figure with a soft shadow.
        var cx = width / 2;
        var cy = height / 2;
        ctx.fillStyle = 'rgba(0, 0, 0, .25)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 6, 10, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8eef5';
        ctx.beginPath();
        ctx.arc(cx, cy - 4, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2f5a9a';
        ctx.beginPath();
        ctx.arc(cx, cy - 4, 4, 0, Math.PI * 2);
        ctx.fill();

        posEl.textContent = 'x ' + Math.floor(player.x) + ' · y ' + Math.floor(player.y);
    }

    var last = performance.now();
    function frame(now) {
        var dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        update(dt);
        draw();
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
