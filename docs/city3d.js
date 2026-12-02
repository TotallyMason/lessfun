/* ============================================================
   City Heat 3D — a GTA 2-style 2.5D/3D voxel city prototype
   Perspective overhead camera, extruded block faces, billboards,
   ramps and an overpass, colored lights and radius streaming.
   Uses the Three.js build already used by LessFun's 3D games.
   ============================================================ */
(function () {
    'use strict';
    if (!window.THREE) { console.error('City3D: three.js is not loaded'); return; }
    var THREE = window.THREE;

    var CELL = 4;                 // world units per voxel cell
    var LEVEL = 3.4;              // height of one solid block level
    var MAP = 30;                 // cells per side
    var CH = 5;                   // cells per streaming chunk
    var RAD = 2;                  // chunks kept around the player
    var WORLD = MAP * CELL;

    var renderer = null, scene = null, camera = null, host = null, raf = 0;
    var running = false, started = false, initd = false;
    var keys = {};
    var clock = null;
    var solids = new Map();       // "x,y,z" -> color
    var bridges = new Map();      // "x,z" -> deck height
    var ramps = new Map();        // "x,z" -> {axis, dir, h0, h1}
    var chunks = new Map();
    var cars = [], peds = [], pickups = [], lamps = [], sirenLights = [], signs = [];
    var headlight = null, headTarget = null;
    var player = { x: 0, z: 0, y: 0, angle: 0, speed: 0, mode: 'foot', car: null, cash: 0 };
    var camX = 0, camZ = 0, camH = 14;
    var hudTimer = 0;
    var resizeObs = null;
    var qScale = 1, qMax = 1;     // internal render scale (canvas is stretched by CSS)
    var perfAcc = 0, perfN = 0;
    var mats = {}, tex = {};

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function hash(a, b) {
        var n = Math.sin(a * 127.1 + b * 311.7 + 13.37) * 43758.5453123;
        return n - Math.floor(n);
    }

    /* ------------------------- textures ------------------------- */

    function texFrom(w, h, draw) {
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        var t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
        return t;
    }

    function makeWallTexture() {
        return texFrom(128, 128, function (g, w, h) {
            g.fillStyle = '#9aa3b0'; g.fillRect(0, 0, w, h);
            g.fillStyle = 'rgba(0,0,0,.18)';
            for (var y = 0; y < h; y += 16) g.fillRect(0, y, w, 1);
            for (var col = 0; col < 4; col++) {
                for (var row = 0; row < 4; row++) {
                    var x = 10 + col * 29, yy = 12 + row * 29;
                    var lit = hash(col * 3.1, row * 7.7) > 0.55;
                    g.fillStyle = lit ? '#ffe6a9' : '#1d2836';
                    g.fillRect(x, yy, 17, 15);
                    g.fillStyle = 'rgba(255,255,255,.10)';
                    g.fillRect(x, yy, 17, 3);
                }
            }
        });
    }

    function makeRoofTexture() {
        return texFrom(128, 128, function (g, w, h) {
            g.fillStyle = '#8d949c'; g.fillRect(0, 0, w, h);
            g.strokeStyle = 'rgba(0,0,0,.18)';
            g.lineWidth = 1;
            for (var i = 0; i < w; i += 22) {
                g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
                g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
            }
            g.fillStyle = 'rgba(0,0,0,.16)';
            g.fillRect(12, 14, 26, 18); g.fillRect(70, 66, 32, 22);
        });
    }

    function makeRampTexture() {
        return texFrom(128, 128, function (g, w, h) {
            g.fillStyle = '#3a4048'; g.fillRect(0, 0, w, h);
            g.strokeStyle = 'rgba(255,203,92,.85)';
            g.lineWidth = 8;
            for (var i = -h; i < w + h; i += 34) {
                g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
            }
        });
    }

    function makeGroundTexture() {
        var px = 1024 / MAP;
        return texFrom(1024, 1024, function (g) {
            g.fillStyle = '#1b1f26'; g.fillRect(0, 0, 1024, 1024);
            for (var x = 0; x < MAP; x++) {
                for (var z = 0; z < MAP; z++) {
                    var road = (x % 7 < 2) || (z % 7 < 2);
                    g.fillStyle = road ? '#20242b' : '#2b3138';
                    g.fillRect(x * px, z * px, px + 0.6, px + 0.6);
                    if (!road) {
                        g.fillStyle = 'rgba(255,255,255,.03)';
                        g.fillRect(x * px + 3, z * px + 3, px - 6, px - 6);
                    }
                }
            }
            // lane dashes down the middle of every road corridor
            g.strokeStyle = 'rgba(222,204,150,.55)';
            g.lineWidth = 2;
            g.setLineDash([9, 11]);
            for (var road = 0; road < MAP; road += 7) {
                var vx = (road + 1) * px;
                g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx, 1024); g.stroke();
                var hz = (road + 1) * px;
                g.beginPath(); g.moveTo(0, hz); g.lineTo(1024, hz); g.stroke();
            }
            g.setLineDash([]);
        });
    }

    function makeCarTexture(color) {
        return texFrom(96, 176, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            // shadow
            g.fillStyle = 'rgba(0,0,0,.35)';
            g.beginPath(); g.ellipse(w / 2 + 3, h / 2 + 5, w * 0.44, h * 0.44, 0, 0, Math.PI * 2); g.fill();
            // body
            g.fillStyle = color;
            roundRect(g, 8, 10, w - 16, h - 20, 16); g.fill();
            g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.stroke();
            // wheels
            g.fillStyle = '#0d1015';
            g.fillRect(1, 34, 9, 26); g.fillRect(w - 10, 34, 9, 26);
            g.fillRect(1, h - 60, 9, 26); g.fillRect(w - 10, h - 60, 9, 26);
            // glass
            g.fillStyle = '#0b1420';
            roundRect(g, 19, 46, w - 38, 34, 8); g.fill();
            roundRect(g, 19, h - 74, w - 38, 26, 8); g.fill();
            g.fillStyle = 'rgba(120,190,230,.32)';
            g.fillRect(22, 49, w - 44, 7);
            // roof
            g.fillStyle = 'rgba(255,255,255,.16)';
            roundRect(g, 22, 84, w - 44, 10, 4); g.fill();
            // lights
            g.fillStyle = '#ffeab0';
            g.fillRect(16, 10, 16, 5); g.fillRect(w - 32, 10, 16, 5);
            g.fillStyle = '#ff4d4d';
            g.fillRect(16, h - 15, 16, 5); g.fillRect(w - 32, h - 15, 16, 5);
        });
    }

    function makePedTexture(color) {
        return texFrom(64, 96, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            g.fillStyle = 'rgba(0,0,0,.35)';
            g.beginPath(); g.ellipse(w / 2 + 2, h / 2 + 4, 18, 24, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = color;
            roundRect(g, 20, 32, 24, 36, 10); g.fill();
            g.fillStyle = '#d8a67c';
            g.beginPath(); g.arc(w / 2, 26, 12, 0, Math.PI * 2); g.fill();
            g.fillStyle = 'rgba(30,24,20,.8)';
            g.beginPath(); g.arc(w / 2 - 2, 23, 10, Math.PI, Math.PI * 2); g.fill();
            g.fillStyle = '#1b2028';
            g.fillRect(24, 64, 6, 18); g.fillRect(34, 64, 6, 18);
        });
    }

    function makeCashTexture() {
        return texFrom(96, 96, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            g.fillStyle = 'rgba(0,0,0,.3)';
            g.beginPath(); g.ellipse(w / 2 + 2, h / 2 + 4, 26, 26, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#7dffb0';
            roundRect(g, 20, 20, 56, 56, 12); g.fill();
            g.fillStyle = '#062013';
            g.font = 'bold 38px sans-serif';
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText('$', w / 2, h / 2 + 2);
        });
    }

    function roundRect(g, x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
    }

    /* ------------------------- black city grid ------------------------- */

    function cellKey(x, z) { return x + ',' + z; }
    function solidKey(x, y, z) { return x + ',' + y + ',' + z; }
    function isRoad(x, z) { return (x % 7 < 2) || (z % 7 < 2); }

    function addSolid(x, y, z, color) { solids.set(solidKey(x, y, z), color); }
    function hasSolid(x, y, z) { return solids.has(solidKey(x, y, z)); }

    function addRamp(x, z, h0, h1) {
        ramps.set(cellKey(x, z), { axis: 'x', dir: 1, h0: h0, h1: h1 });
    }

    function buildCity() {
        solids.clear(); bridges.clear(); ramps.clear();

        var palette = [0x7f8fa6, 0x8f7f74, 0x6f8f8a, 0x8a7f9a, 0x9a8a6f];
        // four city blocks of solid buildings
        for (var bx = 0; bx < 4; bx++) {
            for (var bz = 0; bz < 4; bz++) {
                var s = hash(bx * 3.1, bz * 5.7);
                var color = palette[Math.floor(hash(bx + 9, bz + 4) * palette.length) % palette.length];
                var tall = 2 + Math.floor(s * 5) + (bx + bz > 3 ? 1 : 0);
                var ox = bx * 7 + 2, oz = bz * 7 + 2;
                // main tower
                var tw = 2 + (s > 0.55 ? 1 : 0), td = 2 + (s > 0.3 ? 1 : 0);
                for (var x = ox; x < ox + tw; x++) {
                    for (var z = oz; z < oz + td; z++) {
                        for (var y = 0; y < tall; y++) addSolid(x, y, z, color);
                    }
                }
                // a lower neighbour for height contrast
                var ox2 = ox + 3, oz2 = oz + 2;
                if (ox2 + 1 < ox + 6 && oz2 + 1 < oz + 6) {
                    var low = 1 + Math.floor(hash(bx * 7.7, bz * 2.3) * 3);
                    for (var x2 = ox2; x2 < ox2 + 2; x2++) {
                        for (var z2 = oz2; z2 < oz2 + 2; z2++) {
                            for (var y2 = 0; y2 < low; y2++) addSolid(x2, y2, z2, palette[(Math.floor(s * 7) + 1) % palette.length]);
                        }
                    }
                }
            }
        }

        // elevated road across the city at z = 7/8, with ramps at both ends
        var deck1 = LEVEL * 2.15;
        for (var dx = 5; dx <= 24; dx++) {
            bridges.set(cellKey(dx, 7), deck1);
            bridges.set(cellKey(dx, 8), deck1);
        }
        for (var r = 0; r < 3; r++) {
            var h0 = deck1 * (r / 3), h1 = deck1 * ((r + 1) / 3);
            addRamp(2 + r, 7, h0, h1); addRamp(2 + r, 8, h0, h1);
            addRamp(27 - r, 7, h1, h0); addRamp(27 - r, 8, h1, h0);
        }

        // a second, higher overpass at z = 21/22 for multi-level parallax
        var deck2 = LEVEL * 3.05;
        for (var ex = 5; ex <= 24; ex++) {
            bridges.set(cellKey(ex, 21), deck2);
            bridges.set(cellKey(ex, 22), deck2);
        }
        for (var r2 = 0; r2 < 3; r2++) {
            var g0 = deck2 * (r2 / 3), g1 = deck2 * ((r2 + 1) / 3);
            addRamp(2 + r2, 21, g0, g1); addRamp(2 + r2, 22, g0, g1);
            addRamp(27 - r2, 21, g1, g0); addRamp(27 - r2, 22, g1, g0);
        }
    }

    /* ------------------------- voxel geometry ------------------------- */

    function pushQuad(pos, nor, uv, col, a, b, c, d, n, color, u0, v0, u1, v1) {
        var verts = [a, b, c, a, c, d];
        var uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]];
        for (var i = 0; i < 6; i++) {
            pos.push(verts[i][0], verts[i][1], verts[i][2]);
            nor.push(n[0], n[1], n[2]);
            uv.push(uvs[i][0], uvs[i][1]);
            col.push(color.r, color.g, color.b);
        }
    }

    function geoFrom(data) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(data.nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
        return g;
    }

    function worldX(cx) { return (cx - MAP / 2) * CELL; }
    function worldZ(cz) { return (cz - MAP / 2) * CELL; }

    function buildChunkGeometry(ci, cj) {
        var walls = { pos: [], nor: [], uv: [], col: [] };
        var roofs = { pos: [], nor: [], uv: [], col: [] };
        var slabs = { pos: [], nor: [], uv: [], col: [] };
        var rampsG = { pos: [], nor: [], uv: [], col: [] };
        var x0 = ci * CH, z0 = cj * CH;
        var tmp = new THREE.Color();

        for (var cx = x0; cx < x0 + CH; cx++) {
            for (var cz = z0; cz < z0 + CH; cz++) {
                // solids
                for (var y = 0; y < 9; y++) {
                    var colorHex = solids.get(solidKey(cx, y, cz));
                    if (colorHex == null) continue;
                    var wx = worldX(cx), wz = worldZ(cz);
                    var y0 = y * LEVEL, y1 = y0 + LEVEL;
                    tmp.setHex(colorHex);
                    var side = tmp.clone().multiplyScalar(0.78);
                    var top = tmp.clone();
                    // north (-z)
                    if (!hasSolid(cx, y, cz - 1)) {
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [wx, y0, wz], [wx + CELL, y0, wz], [wx + CELL, y1, wz], [wx, y1, wz],
                            [0, 0, -1], side, 0, 0, 1, 1);
                    }
                    // south (+z)
                    if (!hasSolid(cx, y, cz + 1)) {
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [wx, y0, wz + CELL], [wx, y1, wz + CELL], [wx + CELL, y1, wz + CELL], [wx + CELL, y0, wz + CELL],
                            [0, 0, 1], side, 0, 0, 1, 1);
                    }
                    // west (-x)
                    if (!hasSolid(cx - 1, y, cz)) {
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [wx, y0, wz], [wx, y1, wz], [wx, y1, wz + CELL], [wx, y0, wz + CELL],
                            [-1, 0, 0], side, 0, 0, 1, 1);
                    }
                    // east (+x)
                    if (!hasSolid(cx + 1, y, cz)) {
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [wx + CELL, y0, wz], [wx + CELL, y0, wz + CELL], [wx + CELL, y1, wz + CELL], [wx + CELL, y1, wz],
                            [1, 0, 0], side, 0, 0, 1, 1);
                    }
                    // top lid only when nothing sits on it
                    if (!hasSolid(cx, y + 1, cz)) {
                        pushQuad(roofs.pos, roofs.nor, roofs.uv, roofs.col,
                            [wx, y1, wz], [wx, y1, wz + CELL], [wx + CELL, y1, wz + CELL], [wx + CELL, y1, wz],
                            [0, 1, 0], top, 0, 0, 1, 1);
                    }
                }

                // overpass decks
                var deck = bridges.get(cellKey(cx, cz));
                if (deck != null) {
                    var bx = worldX(cx), bz = worldZ(cz);
                    var underside = deck - 0.5;
                    var concrete = tmp.setHex(0x777f88).clone();
                    var wear = tmp.setHex(0x5a6068).clone();
                    pushQuad(slabs.pos, slabs.nor, slabs.uv, slabs.col,
                        [bx, deck, bz], [bx, deck, bz + CELL], [bx + CELL, deck, bz + CELL], [bx + CELL, deck, bz],
                        [0, 1, 0], concrete, 0, 0, 1, 1);
                    pushQuad(slabs.pos, slabs.nor, slabs.uv, slabs.col,
                        [bx, underside, bz], [bx + CELL, underside, bz], [bx + CELL, underside, bz + CELL], [bx, underside, bz + CELL],
                        [0, -1, 0], wear, 0, 0, 1, 1);
                    if (bridges.get(cellKey(cx, cz - 1)) == null) {
                        pushQuad(slabs.pos, slabs.nor, slabs.uv, slabs.col,
                            [bx, underside, bz], [bx, deck, bz], [bx + CELL, deck, bz], [bx + CELL, underside, bz],
                            [0, 0, -1], wear, 0, 0, 1, 1);
                    }
                    if (bridges.get(cellKey(cx, cz + 1)) == null) {
                        pushQuad(slabs.pos, slabs.nor, slabs.uv, slabs.col,
                            [bx, underside, bz + CELL], [bx + CELL, underside, bz + CELL], [bx + CELL, deck, bz + CELL], [bx, deck, bz + CELL],
                            [0, 0, 1], wear, 0, 0, 1, 1);
                    }
                    // support pillar every few cells
                    if (cx % 4 === 0) {
                        var px = bx + CELL * 0.5 - 0.35, pz = bz + CELL * 0.5 - 0.35;
                        var pillar = tmp.setHex(0x666d76).clone();
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [px, 0, pz], [px + 0.7, 0, pz], [px + 0.7, underside, pz], [px, underside, pz], [0, 0, -1], pillar, 0, 0, 1, 1);
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [px, 0, pz + 0.7], [px, underside, pz + 0.7], [px + 0.7, underside, pz + 0.7], [px + 0.7, 0, pz + 0.7], [0, 0, 1], pillar, 0, 0, 1, 1);
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [px, 0, pz], [px, underside, pz], [px, underside, pz + 0.7], [px, 0, pz + 0.7], [-1, 0, 0], pillar, 0, 0, 1, 1);
                        pushQuad(walls.pos, walls.nor, walls.uv, walls.col,
                            [px + 0.7, 0, pz], [px + 0.7, 0, pz + 0.7], [px + 0.7, underside, pz + 0.7], [px + 0.7, underside, pz], [1, 0, 0], pillar, 0, 0, 1, 1);
                    }
                }

                // ramps
                var ramp = ramps.get(cellKey(cx, cz));
                if (ramp) {
                    var rx = worldX(cx), rz = worldZ(cz);
                    var asphalt = tmp.setHex(0x6a7280).clone();
                    var a0 = ramp.h0, a1 = ramp.h1;
                    var p0 = [rx, a0, rz], p1 = [rx, a0, rz + CELL];
                    var p2 = [rx + CELL, a1, rz + CELL], p3 = [rx + CELL, a1, rz];
                    pushQuad(rampsG.pos, rampsG.nor, rampsG.uv, rampsG.col,
                        p0, p1, p2, p3, [0, 1, 0], asphalt, 0, 0, 1, 1);
                    var dark = asphalt.clone().multiplyScalar(0.7);
                    pushQuad(rampsG.pos, rampsG.nor, rampsG.uv, rampsG.col,
                        [rx, 0, rz], [rx, 0, rz + CELL], [rx, a0, rz + CELL], [rx, a0, rz], [-1, 0, 0], dark, 0, 0, 1, 1);
                    pushQuad(rampsG.pos, rampsG.nor, rampsG.uv, rampsG.col,
                        [rx, 0, rz], [rx, a0, rz], [rx + CELL, a1, rz], [rx + CELL, 0, rz], [0, 0, -1], dark, 0, 0, 1, 1);
                    pushQuad(rampsG.pos, rampsG.nor, rampsG.uv, rampsG.col,
                        [rx, 0, rz + CELL], [rx + CELL, 0, rz + CELL], [rx + CELL, a1, rz + CELL], [rx, a0, rz + CELL], [0, 0, 1], dark, 0, 0, 1, 1);
                    pushQuad(rampsG.pos, rampsG.nor, rampsG.uv, rampsG.col,
                        [rx + CELL, 0, rz], [rx + CELL, a1, rz], [rx + CELL, a1, rz + CELL], [rx + CELL, 0, rz + CELL], [1, 0, 0], dark, 0, 0, 1, 1);
                }
            }
        }

        var group = new THREE.Group();
        if (walls.pos.length) group.add(new THREE.Mesh(geoFrom(walls), mats.wall));
        if (roofs.pos.length) group.add(new THREE.Mesh(geoFrom(roofs), mats.roof));
        if (slabs.pos.length) group.add(new THREE.Mesh(geoFrom(slabs), mats.slab));
        if (rampsG.pos.length) group.add(new THREE.Mesh(geoFrom(rampsG), mats.ramp));
        scene.add(group);
        return group;
    }

    function ensureChunks(force) {
        var pcx = Math.floor(player.x / CELL / CH);
        var pcz = Math.floor(player.z / CELL / CH);
        var changed = false;
        for (var dx = -RAD; dx <= RAD; dx++) {
            for (var dz = -RAD; dz <= RAD; dz++) {
                var ci = pcx + dx, cj = pcz + dz;
                if (ci < 0 || cj < 0 || ci * CH >= MAP || cj * CH >= MAP) continue;
                var key = ci + ',' + cj;
                if (!chunks.has(key)) {
                    chunks.set(key, buildChunkGeometry(ci, cj));
                    changed = true;
                }
            }
        }
        chunks.forEach(function (group, key) {
            var p = key.split(',');
            var ci = Number(p[0]), cj = Number(p[1]);
            if (Math.abs(ci - pcx) > RAD + 1 || Math.abs(cj - pcz) > RAD + 1) {
                scene.remove(group);
                group.traverse(function (o) {
                    if (o.geometry) o.geometry.dispose();
                });
                chunks.delete(key);
                changed = true;
            }
        });
        return changed;
    }

    /* ------------------------- surfaces ------------------------- */

    function cellAt(wx, wz) {
        return {
            x: Math.floor(wx / CELL + MAP / 2),
            z: Math.floor(wz / CELL + MAP / 2)
        };
    }

    function surfaceAt(wx, wz, currentY) {
        var c = cellAt(wx, wz);
        var ramp = ramps.get(cellKey(c.x, c.z));
        if (ramp) {
            var lx = wx - worldX(c.x);
            var t = clamp(lx / CELL, 0, 1);
            return lerp(ramp.h0, ramp.h1, t);
        }
        var deck = bridges.get(cellKey(c.x, c.z));
        if (deck != null) {
            return currentY > deck - 1.2 ? deck : 0;
        }
        return 0;
    }

    function blocked(wx, wz, currentY) {
        var c = cellAt(wx, wz);
        if (c.x < 1 || c.x > MAP - 2 || c.z < 1 || c.z > MAP - 2) return true;
        var level = Math.floor(currentY / LEVEL + 0.2);
        for (var y = 0; y <= Math.min(8, level); y++) {
            if (hasSolid(c.x, y, c.z)) return true;
        }
        return false;
    }

    /* ------------------------- billboard entities ------------------------- */

    function makeBillboard(texture, w, h) {
        var group = new THREE.Group();
        var plane = new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshLambertMaterial({ map: texture, transparent: true, depthWrite: false })
        );
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = 0.06;
        group.add(plane);
        var shadow = new THREE.Mesh(
            new THREE.CircleGeometry(Math.max(w, h) * 0.42, 14),
            new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false })
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.01;
        group.add(shadow);
        group.userData.plane = plane;
        scene.add(group);
        return group;
    }

    function makeTrafficCar(color, x, z, angle) {
        var group = makeBillboard(makeCarTexture(color), 2.3, 4.4);
        group.position.set(x, 0.1, z);
        group.rotation.y = Math.PI + angle;
        var car = { mesh: group, x: x, z: z, angle: angle, speed: rnd(3, 6), kind: 'traffic', route: Math.random() < 0.5 ? 'x' : 'z', dir: Math.random() < 0.5 ? 1 : -1 };
        cars.push(car);
        return car;
    }

    function makePed(color, x, z) {
        var group = makeBillboard(makePedTexture(color), 1.1, 1.7);
        group.position.set(x, 0.1, z);
        var ped = { mesh: group, x: x, z: z, angle: rnd(0, 6.28), speed: rnd(1.1, 1.9), kind: 'ped', dir: Math.random() < 0.5 ? 1 : -1, t: Math.random() * 6 };
        peds.push(ped);
        return ped;
    }

    function makePickup(x, z) {
        var group = makeBillboard(makeCashTexture(), 1.5, 1.5);
        group.position.set(x, 0.45, z);
        var pk = { mesh: group, x: x, z: z, t: 0 };
        pickups.push(pk);
        return pk;
    }

    /* ------------------------- world seed ------------------------- */

    var PED_COLORS = ['#ffd166', '#5fe7ff', '#ff6f91', '#7dffb0', '#c084fc'];

    function seedEntities() {
        player.x = worldX(8) + CELL * 0.5;
        player.z = worldZ(11) + CELL * 0.5;
        player.y = 0; player.angle = 0; player.speed = 0; player.mode = 'foot'; player.car = null; player.cash = 0;

        var startCar = makeTrafficCar('#d94f4f', worldX(8) + CELL * 0.5, worldZ(12) + CELL * 0.5, 0);
        startCar.kind = 'parked'; startCar.speed = 0;
        cars = cars.filter(function (c) { return c === startCar; });

        var c2 = makeTrafficCar('#4f7fd9', worldX(9) + CELL * 0.5, worldZ(14) + CELL * 0.5, Math.PI / 2);
        c2.route = 'x'; c2.dir = 1;
        var c3 = makeTrafficCar('#e6ebf2', worldX(8) + CELL * 0.5, worldZ(4) + CELL * 0.5, 0);
        c3.route = 'z'; c3.dir = 1;
        var c4 = makeTrafficCar('#333a44', worldX(14) + CELL * 0.5, worldZ(23) + CELL * 0.5, Math.PI);
        c4.route = 'x'; c4.dir = -1;

        for (var i = 0; i < 7; i++) {
            makePed(PED_COLORS[i % PED_COLORS.length],
                worldX(7) + CELL * 0.3,
                worldZ(9) + CELL * (0.5 + i * 0.55));
        }

        makePickup(worldX(8) + CELL * 0.5, worldZ(15) + CELL * 0.5);
        makePickup(worldX(4) + CELL * 0.5, worldZ(7) + CELL * 0.5);
        makePickup(worldX(14) + CELL * 0.5, worldZ(17) + CELL * 0.5);

        player.mesh = makeBillboard(makePedTexture('#5fe7ff'), 1.1, 1.7);
        player.mesh.position.set(player.x, 0.1, player.z);
    }

    /* ------------------------- lights ------------------------- */

    function setupLights() {
        scene.add(new THREE.HemisphereLight(0x9fc6e8, 0x10151c, 0.85));
        var moon = new THREE.DirectionalLight(0xbfd9ff, 0.5);
        moon.position.set(-30, 60, -20);
        scene.add(moon);

        // street lamps: only the nearest few get real lights
        var spots = [[7, 7], [14, 14], [21, 21], [7, 21], [21, 7], [14, 21]];
        for (var i = 0; i < spots.length; i++) {
            var lx = worldX(spots[i][0]) + CELL * 0.5;
            var lz = worldZ(spots[i][1]) + CELL * 0.5;
            var light = new THREE.PointLight(0xffcf9a, 0, 30, 1.4);
            light.position.set(lx, 7.5, lz);
            scene.add(light);
            var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
            bulb.position.copy(light.position);
            scene.add(bulb);
            lamps.push({ light: light, x: lx, z: lz });
        }

        headlight = new THREE.SpotLight(0xfff2cc, 0, 30, 0.55, 0.5, 1.2);
        headlight.position.set(0, 1.2, 0);
        headTarget = new THREE.Object3D();
        scene.add(headTarget);
        headlight.target = headTarget;
        scene.add(headlight);

        // police siren, red + blue
        for (var s = 0; s < 2; s++) {
            var sl = new THREE.PointLight(s === 0 ? 0xff3355 : 0x4d8dff, 0, 24, 1.4);
            scene.add(sl);
            sirenLights.push(sl);
        }
    }

    function updateLights(dt) {
        var px = player.x, pz = player.z;
        var t = performance.now() * 0.0015;
        for (var i = 0; i < lamps.length; i++) {
            var lamp = lamps[i];
            var d = Math.hypot(lamp.x - px, lamp.z - pz);
            lamp.light.intensity = d < 70 ? 1.9 : 0;
        }
        var car = player.car;
        if (car && player.mode === 'car') {
            var fx = Math.sin(car.angle), fz = Math.cos(car.angle);
            headlight.position.set(car.x + fx * 2.2, 1.3, car.z + fz * 2.2);
            headTarget.position.set(car.x + fx * 14, 0, car.z + fz * 14);
            headlight.intensity = 2.6;
        } else {
            headlight.intensity = 0;
        }
        // the white courier car carries the siren demo lights
        var sirenCar = cars[1];
        if (sirenCar && sirenLights.length === 2) {
            var pulse = Math.sin(t * 9) > 0;
            sirenLights[0].position.set(sirenCar.x, 2.1, sirenCar.z);
            sirenLights[1].position.set(sirenCar.x, 2.1, sirenCar.z);
            sirenLights[0].intensity = pulse ? 2.4 : 0;
            sirenLights[1].intensity = pulse ? 0 : 2.4;
        }
    }

    /* ------------------------- movement ------------------------- */

    function nearestCar() {
        var best = null, bd = 3.6;
        for (var i = 0; i < cars.length; i++) {
            var c = cars[i];
            var d = Math.hypot(c.x - player.x, c.z - player.z);
            if (d < bd) { bd = d; best = c; }
        }
        return best;
    }

    function enterExitCar() {
        if (player.mode === 'car') {
            var car = player.car;
            var side = car.angle + Math.PI / 2;
            player.x = car.x + Math.sin(side) * 2.2;
            player.z = car.z + Math.cos(side) * 2.2;
            player.y = surfaceAt(player.x, player.z, car.y);
            player.angle = car.angle;
            player.mode = 'foot';
            player.car = null;
            player.mesh.visible = true;
            player.mesh.position.set(player.x, 0.1, player.z);
        } else {
            var target = nearestCar();
            if (!target) return;
            player.car = target;
            player.mode = 'car';
            player.mesh.visible = false;
        }
    }

    function updateFoot(dt) {
        var mx = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
        var mz = (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0);
        if (mx || mz) {
            var l = Math.hypot(mx, mz) || 1;
            var sp = keys['shift'] ? 5.2 : 3.1;
            var nx = player.x + (mx / l) * sp * dt;
            var nz = player.z + (mz / l) * sp * dt;
            if (!blocked(nx, player.z, player.y)) player.x = nx;
            if (!blocked(player.x, nz, player.y)) player.z = nz;
            player.angle = Math.atan2(mx, mz);
        }
        player.y = surfaceAt(player.x, player.z, player.y);
        player.speed = 0;
        player.mesh.position.set(player.x, player.y + 0.08, player.z);
        player.mesh.rotation.y = Math.PI + player.angle;
    }

    function updateDrive(dt) {
        var car = player.car;
        var throttle = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 0.7 : 0);
        var steer = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
        car.speed += throttle * 11 * dt;
        car.speed -= car.speed * 1.5 * dt;
        car.speed = clamp(car.speed, -7, 22);
        if (Math.abs(car.speed) > 0.15) {
            car.angle += steer * (0.55 + Math.min(1.7, Math.abs(car.speed) * 0.09)) * dt * (car.speed < 0 ? -1 : 1);
        }
        var nx = car.x + Math.sin(car.angle) * car.speed * dt;
        var nz = car.z + Math.cos(car.angle) * car.speed * dt;
        var ny = surfaceAt(nx, nz, car.y);
        if (car.y > 1 && ny < car.y - 1.5) {
            // guard rail at the edge of a deck
            car.speed *= -0.2;
        } else if (blocked(nx, nz, car.y)) {
            car.speed *= -0.25;
        } else {
            car.x = nx;
            car.z = nz;
            car.y = ny;
        }
        player.x = car.x; player.z = car.z; player.y = car.y;
        car.mesh.position.set(car.x, car.y + 0.12, car.z);
        car.mesh.rotation.y = Math.PI + car.angle;
        // tilt the billboard with the ramp slope
        var ahead = surfaceAt(car.x + Math.sin(car.angle) * 1.4, car.z + Math.cos(car.angle) * 1.4, car.y);
        var behind = surfaceAt(car.x - Math.sin(car.angle) * 1.4, car.z - Math.cos(car.angle) * 1.4, car.y);
        var slope = Math.atan2(ahead - behind, 2.8);
        car.mesh.userData.plane.rotation.x = -Math.PI / 2 + slope;
        car.mesh.userData.plane.position.y = 0.02 + Math.sin(Math.abs(slope)) * 0.4;
    }

    function updateTraffic(dt) {
        for (var i = 0; i < cars.length; i++) {
            var car = cars[i];
            if (car.kind !== 'traffic' || car === player.car) continue;
            if (car.route === 'x') car.x += car.dir * car.speed * dt;
            else car.z += car.dir * car.speed * dt;
            var half = MAP * CELL / 2 - 6;
            if (car.x > half) car.x = -half; if (car.x < -half) car.x = half;
            if (car.z > half) car.z = -half; if (car.z < -half) car.z = half;
            car.mesh.position.set(car.x, 0.12, car.z);
            car.mesh.rotation.y = Math.PI + (car.route === 'x' ? (car.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (car.dir > 0 ? 0 : Math.PI));
        }
        for (var p = 0; p < peds.length; p++) {
            var ped = peds[p];
            ped.t += dt;
            var nx = ped.x + Math.sin(ped.angle) * ped.speed * dt;
            var nz = ped.z + Math.cos(ped.angle) * ped.speed * dt;
            if (blocked(nx, nz, 0)) { ped.angle += Math.PI * 0.7; }
            else { ped.x = nx; ped.z = nz; }
            ped.mesh.position.set(ped.x, 0.1, ped.z);
            ped.mesh.rotation.y = Math.PI + ped.angle;
        }
    }

    function updatePickups(dt) {
        for (var i = 0; i < pickups.length; i++) {
            var pk = pickups[i];
            pk.t += dt;
            pk.mesh.rotation.y += dt * 1.6;
            pk.mesh.position.y = 0.5 + Math.sin(pk.t * 3) * 0.14;
            if (Math.hypot(pk.x - player.x, pk.z - player.z) < 1.8) {
                player.cash += 50;
                pk.x = worldX(Math.floor(rnd(3, 27))) + CELL * 0.5;
                pk.z = worldZ(Math.floor(rnd(3, 27))) + CELL * 0.5;
                pk.mesh.position.set(pk.x, 0.5, pk.z);
            }
        }
    }

    function resetPlayer() {
        player.x = worldX(8) + CELL * 0.5;
        player.z = worldZ(11) + CELL * 0.5;
        player.y = 0; player.speed = 0; player.mode = 'foot'; player.car = null;
        player.mesh.visible = true;
        player.mesh.position.set(player.x, 0.1, player.z);
        for (var i = 0; i < cars.length; i++) {
            if (cars[i].kind === 'parked') {
                cars[i].x = worldX(8) + CELL * 0.5; cars[i].z = worldZ(13) + CELL * 0.5; cars[i].y = 0;
                cars[i].mesh.position.set(cars[i].x, 0.12, cars[i].z);
            }
        }
    }

    /* ------------------------- camera ------------------------- */

    function updateCamera(dt) {
        var tx = player.x, tz = player.z;
        var speed = player.mode === 'car' && player.car ? Math.abs(player.car.speed) : 0;
        var targetH = player.mode === 'car' ? 17 + Math.min(15, speed * 0.72) : 13.5;
        camH = lerp(camH, targetH, Math.min(1, dt * 2.4));
        camX = lerp(camX, tx, Math.min(1, dt * 7));
        camZ = lerp(camZ, tz, Math.min(1, dt * 7));
        camera.position.set(camX, camH, camZ);
        camera.up.set(0, 0, -1);
        camera.lookAt(camX, 0, camZ);
    }

    /* ------------------------- HUD / frame ------------------------- */

    function setText(id, value) {
        var el = document.getElementById(id);
        if (el && el.textContent !== value) el.textContent = value;
    }

    function updateHud(dt) {
        hudTimer -= dt;
        if (hudTimer > 0) return;
        hudTimer = 0.15;
        var speed = player.mode === 'car' && player.car ? Math.abs(player.car.speed) * 8 : 0;
        setText('c3Mode', player.mode === 'car' ? 'DRIVING' : 'ON FOOT');
        setText('c3Speed', Math.round(speed) + ' km/h');
        setText('c3Cash', '$' + player.cash);
        setText('c3Height', player.y > 0.4 ? 'LEVEL ' + (player.y > LEVEL * 2.5 ? '3' : '2') : 'STREET');
    }

    function update(dt) {
        if (player.mode === 'car') updateDrive(dt);
        else updateFoot(dt);
        updateTraffic(dt);
        updatePickups(dt);
        updateCamera(dt);
        updateLights(dt);
        ensureChunks();
        updateHud(dt);
    }

    function frame() {
        raf = requestAnimationFrame(frame);
        var raw = clock ? clock.getDelta() : 0.016;
        var dt = Math.min(0.05, raw);
        if (started) update(dt);
        else updateCamera(dt);
        if (started) updateLights(dt);
        renderer.render(scene, camera);
        // Adaptive resolution keeps weak/software GPUs playable.
        perfAcc += raw; perfN++;
        if (perfN >= 20) {
            var avg = perfAcc / perfN;
            perfAcc = 0; perfN = 0;
            if (avg > 0.07 && qScale > 0.4) { qScale = Math.max(0.4, qScale * 0.8); onResize(); }
            else if (avg < 0.03 && qScale < qMax) { qScale = Math.min(qMax, qScale * 1.12); onResize(); }
        }
    }

    /* ------------------------- boot / cleanup ------------------------- */

    function init() {
        if (initd) return;
        initd = true;
        wallTex = makeWallTexture();
        tex.wall = wallTex;
        tex.roof = makeRoofTexture();
        tex.ramp = makeRampTexture();
        tex.ground = makeGroundTexture();
        tex.cash = makeCashTexture();

        mats.wall = new THREE.MeshLambertMaterial({ map: tex.wall, vertexColors: true, side: THREE.DoubleSide });
        mats.roof = new THREE.MeshLambertMaterial({ map: tex.roof, vertexColors: true, side: THREE.DoubleSide });
        mats.slab = new THREE.MeshLambertMaterial({ map: tex.roof, vertexColors: true, side: THREE.DoubleSide });
        mats.ramp = new THREE.MeshLambertMaterial({ map: tex.ramp, vertexColors: true, side: THREE.DoubleSide });

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x070b11);
        scene.fog = new THREE.Fog(0x070b11, 78, 165);

        camera = new THREE.PerspectiveCamera(46, 1, 0.2, 400);
        camera.up.set(0, 0, -1);

        clock = new THREE.Clock();
        buildCity();

        var ground = new THREE.Mesh(
            new THREE.PlaneGeometry(WORLD, WORLD),
            new THREE.MeshLambertMaterial({ map: tex.ground })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(0, 0, 0);
        scene.add(ground);

        setupLights();
        seedEntities();
        camX = player.x; camZ = player.z; camH = 14;
    }

    function onResize() {
        if (!renderer || !host) return;
        var cw = host.clientWidth || 640;
        var ch = host.clientHeight || 480;
        renderer.setSize(Math.max(200, Math.round(cw * qScale)), Math.max(150, Math.round(ch * qScale)), false);
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
    }

    function onKey(e) {
        var k = String(e.key || '').toLowerCase();
        if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(k) >= 0) e.preventDefault();
        keys[k] = true;
        if (e.repeat) return;
        if (k === 'e') enterExitCar();
        if (k === 'r') resetPlayer();
    }

    function onKeyUp(e) {
        keys[String(e.key || '').toLowerCase()] = false;
    }

    function open(hostEl) {
        host = hostEl;
        host.innerHTML =
            '<div class="c3-wrap">' +
                '<div class="c3-canvas" id="c3CanvasHost"></div>' +
                '<div class="c3-hud">' +
                    '<div class="c3-pill"><small>MODE</small><b id="c3Mode">ON FOOT</b></div>' +
                    '<div class="c3-pill"><small>SPEED</small><b id="c3Speed">0 km/h</b></div>' +
                    '<div class="c3-pill"><small>HEIGHT</small><b id="c3Height">STREET</b></div>' +
                    '<div class="c3-pill"><small>CASH</small><b id="c3Cash">$0</b></div>' +
                    '<div class="c3-hint">WASD / arrows · E enter or exit · Shift sprint · R reset · camera zooms out with speed</div>' +
                    '<button type="button" class="c3-exit" onclick="closeGame()">Back to Games</button>' +
                '</div>' +
                '<div class="c3-menu is-on" id="c3Menu">' +
                    '<div class="c3-card">' +
                        '<span class="c3-kicker">LESSFUN · 2.5D / 3D PROTOTYPE</span>' +
                        '<h2>CITY HEAT <em>3D</em></h2>' +
                        '<p class="c3-lede">Perspective top-down city built from voxel blocks: hollow overpasses you can drive under, ramps you can climb, billboard traffic and colored street light.</p>' +
                        '<div class="c3-controls">' +
                            '<div><b>WASD</b><span>walk / drive</span></div>' +
                            '<div><b>E</b><span>enter / exit car</span></div>' +
                            '<div><b>SHIFT</b><span>sprint</span></div>' +
                            '<div><b>R</b><span>reset</span></div>' +
                        '</div>' +
                        '<button type="button" class="ch-play" id="c3Start">Explore the block</button>' +
                        '<button type="button" class="ch-back" onclick="closeGame()">Back to Games</button>' +
                        '<p class="c3-note">Prototype renderer · drives the ramp onto the overpass · no branding</p>' +
                    '</div>' +
                '</div>' +
            '</div>';

        if (!renderer) {
            renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
            if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
            renderer.setPixelRatio(1);
            var soft = false, gpu = '';
            try {
                var gl = renderer.getContext();
                var dbg = gl.getExtension('WEBGL_debug_renderer_info');
                gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
                soft = /swiftshader|llvmpipe|software renderer/i.test(gpu);
            } catch (err) { }
            qMax = soft ? 0.55 : Math.min(1.5, window.devicePixelRatio || 1);
            qScale = soft ? 0.4 : qMax;
            if (window.console && console.info) console.info('City3D renderer:', gpu || 'unknown', 'scale', qScale);
        }
        var hostC = document.getElementById('c3CanvasHost');
        hostC.appendChild(renderer.domElement);
        init();
        onResize();
        if (window.ResizeObserver && host) {
            if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} }
            resizeObs = new ResizeObserver(function () { onResize(); });
            resizeObs.observe(host);
        }
        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('resize', onResize);

        var startBtn = document.getElementById('c3Start');
        if (startBtn) startBtn.onclick = function () {
            started = true;
            resetPlayer();
            var menu = document.getElementById('c3Menu');
            if (menu) menu.classList.remove('is-on');
        };
        started = false;
        running = true;
        if (!raf) raf = requestAnimationFrame(frame);
    }

    function close() {
        running = false;
        started = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('resize', onResize);
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        if (host) host.innerHTML = '';
        if (scene) {
            scene.traverse(function (o) {
                if (o.geometry) o.geometry.dispose();
                if (o.material) {
                    if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose(); });
                    else o.material.dispose();
                }
            });
        }
        if (renderer) {
            try { renderer.dispose(); } catch (e) {}
            if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
        renderer = null; scene = null; camera = null; clock = null;
        solids.clear(); bridges.clear(); ramps.clear(); chunks.clear();
        cars = []; peds = []; pickups = []; lamps = []; sirenLights = [];
        host = null; initd = false;
    }

    window.City3D = {
        open: open,
        close: close,
        hasFailed: function () { return false; },
        debug: function () {
            return {
                started: started,
                mode: player.mode,
                player: { x: +player.x.toFixed(2), z: +player.z.toFixed(2), y: +player.y.toFixed(2) },
                camera: renderer ? { x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2), z: +camera.position.z.toFixed(2), fov: camera.fov, perspective: camera.isPerspectiveCamera } : null,
                chunks: chunks.size,
                solids: solids.size,
                bridges: bridges.size,
                ramps: ramps.size,
                cars: cars.length,
                peds: peds.length,
                calls: renderer ? renderer.info.render.calls : 0,
                tris: renderer ? renderer.info.render.triangles : 0
            };
        }
    };
})();
