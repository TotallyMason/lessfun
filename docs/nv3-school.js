/* NV3 — detailed 3D school interior */
(function (global) {
    'use strict';

    function createSchool(ctx) {
        var scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer, input = ctx.input;
        if (renderer) { renderer.shadowMap.enabled = false; renderer.toneMappingExposure = 1.08; }
        var H = 4.4;
        var colliders = [];

        function standard(color, options) {
            return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.82, metalness: 0.05 }, options || {}));
        }
        function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
        function cylinder(rt, rb, h, seg, mat) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat); }
        function canvasTexture(w, h, draw) {
            var c = document.createElement('canvas'); c.width = w; c.height = h;
            draw(c.getContext('2d'), w, h);
            return new THREE.CanvasTexture(c);
        }
        function addCollider(minX, maxX, minZ, maxZ) {
            colliders.push({ minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ });
        }
        function addColliderRect(x, z, w, d, rot) {
            if (rot && Math.abs(Math.sin(rot)) > 0.5) { var t = w; w = d; d = t; }
            addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
        }
        function addBox(x, y, z, w, h, d, mat, solid) {
            var m = box(w, h, d, mat);
            m.position.set(x, y, z);
            scene.add(m);
            if (solid) addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
            return m;
        }

        scene.background = new THREE.Color(0x0b0d11);
        scene.fog = new THREE.Fog(0x1b1d23, 28, 75);
        scene.add(new THREE.AmbientLight(0xffffff, 0.62));
        scene.add(new THREE.HemisphereLight(0xfff6e8, 0x2a3038, 0.55));
        var sun = new THREE.DirectionalLight(0xfff3dc, 0.85);
        sun.position.set(8, 18, 6);
        scene.add(sun);
        var pl1 = new THREE.PointLight(0xfff3dc, 0.35, 22, 2); pl1.position.set(0, 3.6, 0); scene.add(pl1);
        var pl2 = new THREE.PointLight(0xfff3dc, 0.3, 18, 2); pl2.position.set(-21, 3.4, 8); scene.add(pl2);
        var pl3 = new THREE.PointLight(0xfff3dc, 0.3, 18, 2); pl3.position.set(9, 3.4, 10); scene.add(pl3);
        camera.fov = 68;
        camera.updateProjectionMatrix();

        var wallMat = standard(0xe9e1d0, { roughness: 0.96 });
        var wainscotMat = standard(0x2f5967, { roughness: 0.8 });
        var trimMat = standard(0x1c2a32, { roughness: 0.65 });
        var woodMat = standard(0x9a6a3f, { roughness: 0.78 });
        var darkWood = standard(0x4a2f1b, { roughness: 0.8 });
        var metalMat = standard(0x8b929c, { metalness: 0.62, roughness: 0.35 });
        var whiteMat = standard(0xf5f2e9, { roughness: 0.8 });
        var blackMat = standard(0x1b1d21, { roughness: 0.75 });
        var glassMat = new THREE.MeshStandardMaterial({ color: 0xa9dfe9, transparent: true, opacity: 0.32, roughness: 0.12, metalness: 0.15, side: THREE.DoubleSide });
        var redMat = standard(0xb43a3a, { roughness: 0.7 });
        var greenMat = standard(0x2f6b44, { roughness: 0.75 });
        var blueMat = standard(0x2f5f9e, { roughness: 0.75 });
        var yellowMat = standard(0xd8b33a, { roughness: 0.7 });
        var orangeMat = standard(0xe47a2f, { roughness: 0.7 });
        var lockerMat = standard(0x3d7a8a, { metalness: 0.25, roughness: 0.55 });
        var lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 1.5, roughness: 0.35 });

        function addWallPiece(mat, cx, cz, w, d, solid) {
            addBox(cx, 0.56, cz, w, 1.12, d, wainscotMat, false);
            addBox(cx, 1.12 + (H - 1.12) / 2, cz, w, H - 1.12, d, mat || wallMat, false);
            if (solid) addCollider(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
        }
        function addWallAlongX(z, x1, x2, mat, solid) {
            addWallPiece(mat, (x1 + x2) / 2, z, x2 - x1, 0.24, solid);
        }
        function addWallAlongZ(x, z1, z2, mat, solid) {
            addWallPiece(mat, x, (z1 + z2) / 2, 0.24, z2 - z1, solid);
        }
        function addWallWithDoorX(z, x1, x2, doorX, side, mat) {
            var dh = 0.9;
            var le = doorX - dh, rs = doorX + dh;
            if (le > x1 + 0.06) addWallPiece(mat, (x1 + le) / 2, z, le - x1, 0.24, true);
            if (x2 > rs + 0.06) addWallPiece(mat, (rs + x2) / 2, z, x2 - rs, 0.24, true);
            addBox(doorX, 2.7 + (H - 2.7) / 2, z, dh * 2, H - 2.7, 0.24, mat || wallMat, false);
            addBox(doorX - dh, 1.35, z, 0.12, 2.7, 0.30, trimMat, false);
            addBox(doorX + dh, 1.35, z, 0.12, 2.7, 0.30, trimMat, false);
            addBox(doorX, 2.72, z, dh * 2, 0.12, 0.30, trimMat, false);
            var panel = box(0.06, 2.56, dh * 2 - 0.08, darkWood);
            panel.position.set(doorX + dh - 0.07, 1.3, z + side * (dh - 0.04));
            scene.add(panel);
        }

        function addFloorTile(x1, x2, z1, z2, base, line, checker) {
            var c = document.createElement('canvas'); c.width = 64; c.height = 64;
            var g = c.getContext('2d');
            g.fillStyle = base; g.fillRect(0, 0, 64, 64);
            if (checker) { g.fillStyle = line; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32); }
            else {
                g.strokeStyle = line; g.lineWidth = 2;
                g.strokeRect(0, 0, 32, 32); g.strokeRect(32, 0, 32, 32);
                g.strokeRect(0, 32, 32, 32); g.strokeRect(32, 32, 32, 32);
            }
            var tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set((x2 - x1) / 2, (z2 - z1) / 2);
            var m = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), standard(0xffffff, { map: tex, roughness: 0.9 }));
            m.rotation.x = -Math.PI / 2;
            m.position.set((x1 + x2) / 2, 0.012, (z1 + z2) / 2);
            scene.add(m);
        }
        function addFloorWood(x1, x2, z1, z2, base, line) {
            var c = document.createElement('canvas'); c.width = 64; c.height = 64;
            var g = c.getContext('2d');
            g.fillStyle = base; g.fillRect(0, 0, 64, 64);
            g.strokeStyle = line; g.lineWidth = 2;
            for (var y = 0; y <= 64; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke(); }
            for (var row = 0; row < 4; row++) {
                var off = (row % 2) ? 16 : 0;
                for (var x = off; x <= 64; x += 32) { g.beginPath(); g.moveTo(x, row * 16); g.lineTo(x, row * 16 + 16); g.stroke(); }
            }
            var tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set((x2 - x1) / 2.5, (z2 - z1) / 2.5);
            var m = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), standard(0xffffff, { map: tex, roughness: 0.8 }));
            m.rotation.x = -Math.PI / 2;
            m.position.set((x1 + x2) / 2, 0.013, (z1 + z2) / 2);
            scene.add(m);
        }
        function addFloorSolid(x1, x2, z1, z2, color) {
            var m = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), standard(color, { roughness: 0.95 }));
            m.rotation.x = -Math.PI / 2;
            m.position.set((x1 + x2) / 2, 0.011, (z1 + z2) / 2);
            scene.add(m);
        }

        var ceil = new THREE.Mesh(new THREE.PlaneGeometry(56, 36), standard(0xf2eee4, { roughness: 1, side: THREE.DoubleSide }));
        ceil.rotation.x = Math.PI / 2;
        ceil.position.set(0, H, 0);
        scene.add(ceil);
        function addCeilingLight(x, z, w, d) {
            addBox(x, H - 0.06, z, w || 1.4, 0.06, d || 0.5, lightMat, false);
        }

        function makeTextTexture(lines, bg, fg, border) {
            return canvasTexture(256, 128, function (g, w, h) {
                g.fillStyle = bg; g.fillRect(0, 0, w, h);
                if (border) { g.strokeStyle = border; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }
                g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
                var size = lines.length > 2 ? 20 : 24;
                g.font = 'bold ' + size + 'px Arial, sans-serif';
                var startY = h / 2 - (lines.length - 1) * size * 0.55;
                for (var i = 0; i < lines.length; i++) g.fillText(lines[i], w / 2, startY + i * size * 1.15);
            });
        }
        function addPlane(x, y, z, w, h, rotY, mat) {
            var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
            m.position.set(x, y, z);
            m.rotation.y = rotY || 0;
            scene.add(m);
            return m;
        }
        function addPoster(x, y, z, w, h, rotY, lines, bg, fg, border) {
            var tex = makeTextTexture(lines, bg || '#f2efe6', fg || '#26323c', border || '#3a4650');
            addPlane(x, y, z, w, h, rotY, standard(0xffffff, { map: tex, roughness: 0.85 }));
        }
        function addBulletin(x, y, z, w, h, rotY) {
            var tex = canvasTexture(256, 128, function (g, cw, ch) {
                g.fillStyle = '#b58a55'; g.fillRect(0, 0, cw, ch);
                g.strokeStyle = '#6e4d29'; g.lineWidth = 8; g.strokeRect(4, 4, cw - 8, ch - 8);
                var cols = ['#f7f2d0', '#ffb3ba', '#bae1ff', '#baffc9', '#ffffba', '#e0bbff'];
                for (var i = 0; i < 10; i++) {
                    var px = 18 + (i % 5) * 46, py = 18 + Math.floor(i / 5) * 54, pw = 32 + (i % 3) * 6, ph = 38 + (i % 2) * 8;
                    g.fillStyle = cols[i % cols.length]; g.fillRect(px, py, pw, ph);
                    g.fillStyle = 'rgba(40,50,60,.35)';
                    for (var ln = 0; ln < 3; ln++) g.fillRect(px + 4, py + 8 + ln * 8, pw - 8, 2);
                }
            });
            addPlane(x, y, z, w, h, rotY, standard(0xffffff, { map: tex, roughness: 0.9 }));
        }
        function addArt(x, y, z, w, h, rotY) {
            var tex = canvasTexture(128, 128, function (g, cw, ch) {
                var cols = ['#ff6f61', '#6fa8dc', '#93c47d', '#ffd966', '#c27ba0', '#76d7c4'];
                g.fillStyle = '#f4efe2'; g.fillRect(0, 0, cw, ch);
                for (var i = 0; i < 12; i++) {
                    g.fillStyle = cols[i % cols.length];
                    g.globalAlpha = 0.65;
                    g.fillRect(Math.random() * cw * 0.6, Math.random() * ch * 0.6, 30 + Math.random() * 50, 20 + Math.random() * 60);
                }
                g.globalAlpha = 1;
                g.strokeStyle = '#3c4550'; g.lineWidth = 6; g.strokeRect(3, 3, cw - 6, ch - 6);
            });
            addPlane(x, y, z, w, h, rotY, standard(0xffffff, { map: tex, roughness: 0.85 }));
        }

        function booksTexture() {
            return canvasTexture(128, 128, function (g, w, h) {
                g.fillStyle = '#3a2617'; g.fillRect(0, 0, w, h);
                var cols = ['#b33c3c', '#3c6eb3', '#3ca36a', '#c9a43a', '#8a4db3', '#d06b2f', '#e8dfc8', '#3a8f9e'];
                for (var row = 0; row < 4; row++) {
                    var y0 = 8 + row * 30;
                    g.fillStyle = '#5a3c22'; g.fillRect(0, y0 + 24, w, 4);
                    for (var bx = 4; bx < w - 4; bx += 9) {
                        var bh = 16 + ((bx * 7 + row * 5) % 8);
                        g.fillStyle = cols[(bx + row) % cols.length];
                        g.fillRect(bx, y0 + 24 - bh, 7, bh);
                    }
                }
            });
        }
        var booksTex = booksTexture();
        function addBookshelf(x, z, rot, w, h, d) {
            var g = new THREE.Group();
            var body = box(w, h, d, darkWood); body.position.y = h / 2; g.add(body);
            var face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, h - 0.2), standard(0xffffff, { map: booksTex, roughness: 0.9 }));
            face.position.set(0, h / 2, d / 2 + 0.011); g.add(face);
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, w, d, rot);
        }

        function makeChair(color) {
            var g = new THREE.Group();
            var cm = standard(color || 0x7a5a3a);
            var seat = box(0.46, 0.07, 0.46, cm); seat.position.y = 0.46; g.add(seat);
            var back = box(0.46, 0.55, 0.06, cm); back.position.set(0, 0.76, 0.22); g.add(back);
            [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]].forEach(function (p) {
                var leg = box(0.05, 0.46, 0.05, metalMat); leg.position.set(p[0], 0.23, p[1]); g.add(leg);
            });
            return g;
        }
        function addChair(x, z, rot, color) {
            var c = makeChair(color); c.position.set(x, 0, z); c.rotation.y = rot || 0; scene.add(c); return c;
        }
        function addDesk(x, z, rot, w, d, color, solid) {
            var g = new THREE.Group();
            var mat = standard(color || 0xc9a26b, { roughness: 0.72 });
            var top = box(w, 0.07, d, mat); top.position.y = 0.74; g.add(top);
            var body = box(w - 0.16, 0.32, d - 0.12, mat); body.position.y = 0.56; g.add(body);
            [[-w / 2 + 0.07, -d / 2 + 0.07], [w / 2 - 0.07, -d / 2 + 0.07], [-w / 2 + 0.07, d / 2 - 0.07], [w / 2 - 0.07, d / 2 - 0.07]].forEach(function (p) {
                var leg = box(0.06, 0.72, 0.06, metalMat); leg.position.set(p[0], 0.36, p[1]); g.add(leg);
            });
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            if (solid !== false) addColliderRect(x, z, w, d, rot);
            return g;
        }
        function addStudentDesk(x, z, bookColor) {
            addDesk(x, z, 0, 1.05, 0.58, 0xd7b074, true);
            var book = box(0.32, 0.035, 0.24, standard(bookColor || 0x3c6eb3));
            book.position.set(x - 0.15, 0.8, z - 0.02); book.rotation.y = 0.2; scene.add(book);
            addChair(x, z + 0.62, 0, 0x5b6f8a);
        }

        function addBoard(x, y, z, w, h, rotY, lines, bg, fg) {
            var tex = canvasTexture(512, 192, function (g, cw, ch) {
                g.fillStyle = bg || '#1f3a2e'; g.fillRect(0, 0, cw, ch);
                g.strokeStyle = '#8a5a32'; g.lineWidth = 14; g.strokeRect(7, 7, cw - 14, ch - 14);
                g.fillStyle = fg || '#f0f0e6'; g.textAlign = 'left'; g.textBaseline = 'middle';
                g.font = '28px "Comic Sans MS", Arial, sans-serif';
                for (var i = 0; i < lines.length; i++) g.fillText(lines[i], 28, 42 + i * 40);
            });
            addPlane(x, y, z, w, h, rotY, standard(0xffffff, { map: tex, roughness: 0.88 }));
        }

        function addLockerRun(xStart, xEnd, wallZ, facing) {
            var step = 0.56;
            var n = Math.floor((xEnd - xStart) / step);
            if (n < 1) return;
            var zCenter = wallZ + facing * 0.33;
            for (var i = 0; i < n; i++) {
                var x = xStart + step / 2 + i * step;
                var g = new THREE.Group();
                var color = (i % 3 === 0) ? lockerMat : standard(0x4a8797, { metalness: 0.25, roughness: 0.55 });
                var body = box(0.5, 1.9, 0.42, color); body.position.y = 0.98; g.add(body);
                var door = box(0.43, 1.76, 0.03, standard(0x2c6474, { metalness: 0.2, roughness: 0.5 }));
                door.position.set(0, 0.98, 0.22); g.add(door);
                for (var v = 0; v < 3; v++) {
                    var vent = box(0.3, 0.025, 0.02, blackMat); vent.position.set(0, 1.48 + v * 0.1, 0.24); g.add(vent);
                }
                var handle = box(0.04, 0.12, 0.03, metalMat); handle.position.set(0.15, 1.0, 0.25); g.add(handle);
                var num = box(0.12, 0.05, 0.015, whiteMat); num.position.set(0, 1.75, 0.24); g.add(num);
                g.position.set(x, 0, zCenter);
                g.rotation.y = facing < 0 ? Math.PI : 0;
                scene.add(g);
            }
            addCollider(xStart, xEnd, zCenter - 0.22, zCenter + 0.22);
        }

        function addTrophyCase(x, z, rot) {
            var g = new THREE.Group();
            var w = 4.0, h = 2.3, d = 0.5;
            var back = box(w, h, 0.08, darkWood); back.position.set(0, h / 2 + 0.08, -d / 2 + 0.04); g.add(back);
            var base = box(w, 0.12, d, darkWood); base.position.set(0, 0.06, 0); g.add(base);
            var top = box(w, 0.12, d, darkWood); top.position.set(0, h + 0.02, 0); g.add(top);
            [-w / 2 + 0.06, w / 2 - 0.06].forEach(function (sx) { var side = box(0.12, h, d, darkWood); side.position.set(sx, h / 2 + 0.08, 0); g.add(side); });
            for (var s = 1; s <= 3; s++) { var shelf = box(w - 0.2, 0.05, d - 0.08, darkWood); shelf.position.set(0, s * 0.62, 0); g.add(shelf); }
            var glass = box(w - 0.24, h - 0.22, 0.03, glassMat); glass.position.set(0, h / 2 + 0.08, d / 2); g.add(glass);
            var gold = standard(0xd9b23a, { metalness: 0.7, roughness: 0.25 });
            for (var t = 0; t < 6; t++) {
                var tx = -1.5 + t * 0.6;
                var ty = 0.62 + Math.floor(t / 3) * 0.62 + 0.1;
                var cup = cylinder(0.12, 0.08, 0.22, 10, gold); cup.position.set(tx, ty + 0.18, 0); g.add(cup);
                var stem = cylinder(0.02, 0.02, 0.2, 6, gold); stem.position.set(tx, ty + 0.02, 0); g.add(stem);
            }
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, w, d, rot);
        }

        function addWaterFountain(x, z, rot) {
            var g = new THREE.Group();
            var base = box(0.7, 0.85, 0.5, standard(0x9aa0a8, { metalness: 0.5, roughness: 0.4 })); base.position.y = 0.425; g.add(base);
            var basin = box(0.55, 0.12, 0.4, whiteMat); basin.position.y = 0.86; g.add(basin);
            var spout = cylinder(0.04, 0.04, 0.18, 6, metalMat); spout.position.set(0, 1.0, -0.05); g.add(spout);
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, 0.7, 0.5, rot);
        }

        function addPlant(x, z, s) {
            s = s || 1;
            var pot = cylinder(0.28 * s, 0.22 * s, 0.4 * s, 10, standard(0xa0522d)); pot.position.set(x, 0.2 * s, z); scene.add(pot);
            var leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 * s, 1), standard(0x2f7a3e, { roughness: 0.9 }));
            leaves.position.set(x, 0.95 * s, z); scene.add(leaves);
            var leaves2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 * s, 1), standard(0x3c8f4a, { roughness: 0.9 }));
            leaves2.position.set(x + 0.25 * s, 0.75 * s, z - 0.1 * s); scene.add(leaves2);
            addCollider(x - 0.3 * s, x + 0.3 * s, z - 0.3 * s, z + 0.3 * s);
        }

        function addCafeteriaTable(x, z) {
            var w = 4.2, d = 1.0;
            addDesk(x, z, 0, w, d, 0xd0b184, true);
            [-0.9, 0.9].forEach(function (off) {
                var bench = box(w, 0.1, 0.32, woodMat); bench.position.set(x, 0.46, z + off); scene.add(bench);
                addCollider(x - w / 2, x + w / 2, z + off - 0.16, z + off + 0.16);
                [-w / 2 + 0.3, w / 2 - 0.3].forEach(function (lx) {
                    var leg = box(0.07, 0.45, 0.3, metalMat); leg.position.set(x + lx, 0.23, z + off); scene.add(leg);
                });
            });
            var tray = box(0.5, 0.04, 0.35, standard(0x8a9aa8)); tray.position.set(x - 1.2, 0.79, z); scene.add(tray);
            var tray2 = box(0.5, 0.04, 0.35, standard(0x8a9aa8)); tray2.position.set(x + 1.0, 0.79, z); scene.add(tray2);
            var food = box(0.22, 0.08, 0.18, standard(0xe0a040)); food.position.set(x - 1.2, 0.85, z); scene.add(food);
            var drink = cylinder(0.07, 0.07, 0.18, 8, standard(0xd94f4f)); drink.position.set(x + 1.15, 0.89, z); scene.add(drink);
        }

        function addLabBench(x, z) {
            addDesk(x, z, 0, 4.2, 0.85, 0xcfd2d6, true);
            addBox(x - 1.4, 0.79, z, 0.55, 0.06, 0.4, metalMat, false);
            var cols = [0x4fb3d9, 0x9be36a, 0xd94f8a, 0xffd166];
            for (var i = 0; i < 4; i++) {
                var bx = x - 0.3 + i * 0.6;
                var liquid = cylinder(0.07, 0.09, 0.18, 8, standard(cols[i], { transparent: true, opacity: 0.7 })); liquid.position.set(bx, 0.89, z + 0.05); scene.add(liquid);
                var rim = cylinder(0.09, 0.09, 0.02, 8, glassMat); rim.position.set(bx, 0.99, z + 0.05); scene.add(rim);
            }
            var base = box(0.18, 0.05, 0.18, blackMat); base.position.set(x + 1.4, 0.79, z); scene.add(base);
            var arm = box(0.06, 0.3, 0.06, blackMat); arm.position.set(x + 1.4, 0.95, z - 0.02); scene.add(arm);
            var scope = cylinder(0.04, 0.04, 0.2, 6, metalMat); scope.position.set(x + 1.4, 1.1, z + 0.04); scope.rotation.x = 0.5; scene.add(scope);
        }

        function addEasel(x, z, color) {
            var g = new THREE.Group();
            var leg1 = box(0.06, 1.7, 0.06, woodMat); leg1.position.set(-0.35, 0.85, 0); leg1.rotation.z = 0.18; g.add(leg1);
            var leg2 = box(0.06, 1.7, 0.06, woodMat); leg2.position.set(0.35, 0.85, 0); leg2.rotation.z = -0.18; g.add(leg2);
            var leg3 = box(0.06, 1.6, 0.06, woodMat); leg3.position.set(0, 0.8, -0.35); leg3.rotation.x = -0.2; g.add(leg3);
            var tray = box(0.9, 0.06, 0.12, woodMat); tray.position.set(0, 0.95, 0.1); g.add(tray);
            var canvas = box(0.78, 1.0, 0.04, standard(0xf3eee0)); canvas.position.set(0, 1.45, 0.05); g.add(canvas);
            var paint = box(0.5, 0.55, 0.02, standard(color || 0xd94f4f)); paint.position.set(0, 1.45, 0.075); g.add(paint);
            g.position.set(x, 0, z); scene.add(g);
            addCollider(x - 0.5, x + 0.5, z - 0.3, z + 0.3);
        }

        function addPiano(x, z) {
            var g = new THREE.Group();
            var body = box(1.8, 1.25, 0.7, darkWood); body.position.y = 0.62; g.add(body);
            var keys = box(1.55, 0.06, 0.28, whiteMat); keys.position.set(0, 0.78, 0.43); g.add(keys);
            for (var i = 0; i < 18; i++) {
                var bk = box(0.045, 0.04, 0.17, blackMat); bk.position.set(-0.72 + i * 0.083, 0.82, 0.42); g.add(bk);
            }
            var bench = box(0.9, 0.1, 0.35, darkWood); bench.position.set(0, 0.46, 0.85); g.add(bench);
            g.position.set(x, 0, z); scene.add(g);
            addCollider(x - 0.9, x + 0.9, z - 0.35, z + 0.45);
        }

        function addHoop(x, z, dir) {
            var board = box(0.08, 1.05, 1.8, whiteMat); board.position.set(x, 3.25, z); scene.add(board);
            var rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.03, 8, 20), orangeMat);
            rim.rotation.x = Math.PI / 2;
            rim.position.set(x + dir * 0.38, 3.05, z);
            scene.add(rim);
            var net = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.4, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.7 }));
            net.position.set(x + dir * 0.38, 2.83, z);
            scene.add(net);
            var brace = box(0.5, 0.06, 0.06, metalMat); brace.position.set(x + dir * 0.22, 3.8, z); scene.add(brace);
        }

        function addClock(x, y, z, rotY) {
            var g = new THREE.Group();
            var rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 24), trimMat); rim.rotation.x = Math.PI / 2; g.add(rim);
            var face = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.045, 24), whiteMat); face.rotation.x = Math.PI / 2; face.position.z = 0.005; g.add(face);
            var hand1 = box(0.03, 0.16, 0.02, blackMat); hand1.position.set(0, 0.07, 0.04); g.add(hand1);
            var hand2 = box(0.12, 0.03, 0.02, blackMat); hand2.position.set(0.05, 0, 0.04); g.add(hand2);
            g.position.set(x, y, z); g.rotation.y = rotY || 0; scene.add(g);
        }

        function addMusicStand(x, z, rot) {
            var g = new THREE.Group();
            var pole = box(0.04, 1.2, 0.04, metalMat); pole.position.y = 0.6; g.add(pole);
            var base = cylinder(0.22, 0.22, 0.04, 10, metalMat); base.position.y = 0.02; g.add(base);
            var plate = box(0.55, 0.4, 0.03, blackMat); plate.position.set(0, 1.25, 0.05); plate.rotation.x = -0.5; g.add(plate);
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
        }

        /* ---------- Floors ---------- */
        addFloorTile(-28, 28, -2.2, 2.2, '#d9d2c2', '#b8b0a0', false);
        addFloorTile(-28, -18, -18, -2.2, '#d6d0c4', '#b8b2a6', false);
        addFloorTile(-18, -8, -18, -2.2, '#d6d0c4', '#b8b2a6', false);
        addFloorTile(-8, 2, -18, -2.2, '#cfd6d8', '#aeb8bd', false);
        addFloorSolid(2, 12, -18, -2.2, 0x33465e);
        addFloorTile(12, 28, -18, -2.2, '#dad5cc', '#bbb5ac', false);
        addFloorTile(-28, -12, 2.2, 18, '#d8d8d2', '#2b2f35', true);
        addFloorWood(-12, -6, 2.2, 18, '#b07a45', '#8b5c31');
        addFloorTile(-6, -1, 2.2, 18, '#cfe8df', '#a8cfc4', false);
        addFloorWood(-1, 15, 2.2, 18, '#c08a4d', '#99652f');
        addFloorSolid(15, 28, 2.2, 18, 0x3b3348);

        /* ---------- Outer and hallway walls ---------- */
        addWallAlongX(-18, -28, 28, wallMat, true);
        addWallAlongX(18, -28, 28, wallMat, true);
        addWallAlongZ(-28, -18, 18, wallMat, true);
        addWallAlongZ(28, -18, 18, wallMat, true);
        var northRooms = [
            { x1: -28, x2: -18, door: -23 }, { x1: -18, x2: -8, door: -13 },
            { x1: -8, x2: 2, door: -3 }, { x1: 2, x2: 12, door: 7 }, { x1: 12, x2: 28, door: 20 }
        ];
        var southRooms = [
            { x1: -28, x2: -12, door: -20 }, { x1: -12, x2: -6, door: -9 },
            { x1: -6, x2: -1, door: -3.5 }, { x1: -1, x2: 15, door: 7 }, { x1: 15, x2: 28, door: 21.5 }
        ];
        northRooms.forEach(function (r) { addWallWithDoorX(-2.2, r.x1, r.x2, r.door, -1, wallMat); });
        southRooms.forEach(function (r) { addWallWithDoorX(2.2, r.x1, r.x2, r.door, 1, wallMat); });
        [-18, -8, 2, 12].forEach(function (x) { addWallAlongZ(x, -18, -2.2, wallMat, true); });
        [-12, -6, -1, 15].forEach(function (x) { addWallAlongZ(x, 2.2, 18, wallMat, true); });

        /* ---------- Ceiling lights ---------- */
        for (var lx = -24; lx <= 24; lx += 6) addCeilingLight(lx, 0, 1.4, 0.5);
        addCeilingLight(-23, -10, 1.6, 0.8); addCeilingLight(-13, -10, 1.6, 0.8);
        addCeilingLight(-3, -10, 1.6, 0.8); addCeilingLight(7, -10, 1.6, 0.8);
        addCeilingLight(17, -10, 1.8, 0.8); addCeilingLight(24, -10, 1.8, 0.8);
        addCeilingLight(-22, 8, 1.8, 0.8); addCeilingLight(-16, 12, 1.8, 0.8);
        addCeilingLight(-9, 8, 1.2, 0.6); addCeilingLight(-9, 14, 1.2, 0.6);
        addCeilingLight(-3.5, 8, 1.0, 0.6); addCeilingLight(-3.5, 14, 1.0, 0.6);
        addCeilingLight(4, 8, 1.8, 0.8); addCeilingLight(10, 8, 1.8, 0.8);
        addCeilingLight(4, 14, 1.8, 0.8); addCeilingLight(10, 14, 1.8, 0.8);
        addCeilingLight(19, 8, 1.6, 0.8); addCeilingLight(24, 12, 1.6, 0.8);

        /* ---------- Hallway details ---------- */
        addLockerRun(-27.9, -24.2, -2.2, 1);
        addLockerRun(-21.8, -18.2, -2.2, 1);
        addLockerRun(-17.8, -14.2, -2.2, 1);
        addLockerRun(-11.8, -8.2, -2.2, 1);
        addLockerRun(2.2, 5.8, -2.2, 1);
        addLockerRun(12.2, 18.8, -2.2, 1);
        addLockerRun(21.2, 27.8, -2.2, 1);
        addLockerRun(-27.8, -21.2, 2.2, -1);
        addLockerRun(-0.8, 5.8, 2.2, -1);
        addLockerRun(15.2, 20.4, 2.2, -1);
        addLockerRun(22.6, 27.8, 2.2, -1);
        addBulletin(0, 2.2, -2.06, 3.0, 1.2, 0);
        addBulletin(10, 2.2, -2.06, 3.2, 1.2, 0);
        addBulletin(11.5, 2.2, 2.06, 4.0, 1.2, Math.PI);
        addTrophyCase(-15.5, 1.83, Math.PI);
        addPoster(-13, 3.35, -2.06, 6.0, 0.9, 0, ['WESPERA HIGH SCHOOL'], '#1e3d5c', '#ffd166');
        addPoster(-27.85, 3.15, 0, 1.3, 0.45, Math.PI / 2, ['EXIT'], '#1f8a4c', '#ffffff');
        addBox(-27.86, 1.3, -0.52, 0.08, 2.6, 1.0, darkWood, false);
        addBox(-27.86, 1.3, 0.52, 0.08, 2.6, 1.0, darkWood, false);
        addBox(-27.78, 1.15, -0.52, 0.05, 0.08, 0.85, metalMat, false);
        addBox(-27.78, 1.15, 0.52, 0.05, 0.08, 0.85, metalMat, false);
        var matMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), standard(0x7a2e2e, { roughness: 0.95 }));
        matMesh.rotation.x = -Math.PI / 2; matMesh.position.set(-25.3, 0.016, 0); scene.add(matMesh);
        addWaterFountain(-5.2, 1.83, Math.PI);
        addBox(-11.3, 1.3, 1.98, 0.16, 0.55, 0.16, redMat, false);
        addBox(-11.3, 1.56, 1.98, 0.08, 0.1, 0.08, blackMat, false);
        addClock(-13, 3.35, 2.06, Math.PI);

        /* ---------- Classroom 101 ---------- */
        addBoard(-23, 2.15, -17.84, 6.2, 1.6, 0, ['Welcome to Class 101', 'Today: Algebra', 'x + 7 = 15', 'Homework: p. 42'], '#1f3a2e', '#f5f1df');
        addDesk(-23, -15.8, 0, 1.9, 0.8, 0x9a6a3f, true);
        addChair(-23, -14.7, Math.PI, 0x4a5a6a);
        addBox(-23.4, 1.08, -15.8, 0.55, 0.35, 0.05, blackMat, false);
        addBox(-23.4, 0.9, -15.78, 0.12, 0.18, 0.08, metalMat, false);
        var apple = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), standard(0xc0392b)); apple.position.set(-22.5, 0.92, -15.8); scene.add(apple);
        var c101cols = [-26.2, -23, -19.8], c101rows = [-12.6, -10.1, -7.6, -5.1];
        var bookCols = [0x3c6eb3, 0xb33c3c, 0x3ca36a, 0xc9a43a, 0x8a4db3];
        for (var r = 0; r < c101rows.length; r++) for (var c = 0; c < c101cols.length; c++) addStudentDesk(c101cols[c], c101rows[r], bookCols[(r + c) % bookCols.length]);
        addBookshelf(-27.66, -7.5, Math.PI / 2, 2.4, 2.2, 0.42);
        addPoster(-18.14, 2.1, -12.5, 1.4, 1.0, -Math.PI / 2, ['READ', '30 MIN', 'A DAY'], '#f7e6a8', '#3a2b18');
        addClock(-19.4, 3.6, -17.84, 0);

        /* ---------- Classroom 102 ---------- */
        addBoard(-13, 2.15, -17.84, 5.8, 1.5, 0, ['Class 102', 'Essay due Friday', 'The Great Gatsby', 'Vocabulary quiz'], '#f4f4ee', '#23405e');
        addDesk(-13, -15.8, 0, 1.9, 0.8, 0x9a6a3f, true);
        addChair(-13, -14.7, Math.PI, 0x4a5a6a);
        var c102cols = [-16.2, -13, -9.8], c102rows = [-12.6, -10.1, -7.6, -5.1];
        for (var r2 = 0; r2 < c102rows.length; r2++) for (var c2 = 0; c2 < c102cols.length; c2++) addStudentDesk(c102cols[c2], c102rows[r2], bookCols[(r2 + c2 + 2) % bookCols.length]);
        addBookshelf(-8.34, -8, -Math.PI / 2, 2.4, 2.2, 0.42);
        addPoster(-17.86, 2.1, -12.5, 1.4, 1.0, Math.PI / 2, ['WRITE', 'YOUR', 'STORY'], '#e7d9b8', '#3c2a1a');

        /* ---------- Science Lab ---------- */
        addBoard(-3, 2.15, -17.84, 5.6, 1.5, 0, ['Science Lab', 'H2O + CO2', 'Density = m / V', 'Safety goggles on!'], '#1b302a', '#f5f1df');
        addLabBench(-3, -13.2);
        addLabBench(-3, -9.8);
        addLabBench(-3, -6.4);
        addBox(-7.62, 1.1, -11, 0.5, 2.2, 1.8, darkWood, true);
        addPlane(-7.36, 1.25, -11, 1.5, 1.6, Math.PI / 2, glassMat);
        addPoster(1.86, 2.1, -11, 2.0, 1.4, -Math.PI / 2, ['PERIODIC', 'TABLE'], '#e8f0f7', '#1b2f4a');
        addPoster(-7.86, 2.2, -6.2, 1.4, 1.0, Math.PI / 2, ['SAFETY', 'FIRST'], '#f7e6a8', '#3a2b18');

        /* ---------- Library ---------- */
        addBookshelf(3.3, -17.66, 0, 2.0, 2.4, 0.45);
        addBookshelf(5.7, -17.66, 0, 2.0, 2.4, 0.45);
        addBookshelf(8.1, -17.66, 0, 2.0, 2.4, 0.45);
        addBookshelf(10.5, -17.66, 0, 2.0, 2.4, 0.45);
        addBookshelf(2.35, -12, Math.PI / 2, 2.4, 2.2, 0.42);
        addBookshelf(11.65, -12, -Math.PI / 2, 2.4, 2.2, 0.42);
        addDesk(4.5, -8.5, 0, 2.2, 0.9, 0x8a5a32, true);
        addChair(3.9, -9.35, Math.PI, 0x5b6f8a); addChair(5.1, -9.35, Math.PI, 0x5b6f8a);
        addChair(3.9, -7.65, 0, 0x5b6f8a); addChair(5.1, -7.65, 0, 0x5b6f8a);
        addDesk(9.5, -8.5, 0, 2.2, 0.9, 0x8a5a32, true);
        addChair(8.9, -9.35, Math.PI, 0x5b6f8a); addChair(10.1, -9.35, Math.PI, 0x5b6f8a);
        addChair(8.9, -7.65, 0, 0x5b6f8a); addChair(10.1, -7.65, 0, 0x5b6f8a);
        addDesk(4.5, -13.2, 0, 2.2, 0.9, 0x8a5a32, true);
        addChair(3.9, -14.05, Math.PI, 0x5b6f8a); addChair(5.1, -14.05, Math.PI, 0x5b6f8a);
        addChair(3.9, -12.35, 0, 0x5b6f8a); addChair(5.1, -12.35, 0, 0x5b6f8a);
        addDesk(9.5, -13.2, 0, 2.2, 0.9, 0x8a5a32, true);
        addChair(8.9, -14.05, Math.PI, 0x5b6f8a); addChair(10.1, -14.05, Math.PI, 0x5b6f8a);
        addChair(8.9, -12.35, 0, 0x5b6f8a); addChair(10.1, -12.35, 0, 0x5b6f8a);
        addDesk(3.4, -4.5, 0, 1.8, 0.7, 0x8a5a32, true);
        addChair(3.4, -3.6, 0, 0x4a5a6a);
        addBox(3.0, 1.05, -4.5, 0.5, 0.32, 0.05, blackMat, false);
        addPoster(10, 2.4, -2.33, 1.6, 1.0, Math.PI, ['READ', 'RETURN', 'REPEAT'], '#e7d9b8', '#3c2a1a');

        /* ---------- Art Room ---------- */
        var artXs = [16, 20, 24], artZs = [-12, -7];
        for (var ax = 0; ax < artXs.length; ax++) for (var az = 0; az < artZs.length; az++) {
            addDesk(artXs[ax], artZs[az], 0, 2.2, 1.1, 0xc9a26b, true);
            var paper = box(0.8, 0.02, 0.55, whiteMat); paper.position.set(artXs[ax] - 0.3, 0.79, artZs[az]); paper.rotation.y = 0.15; scene.add(paper);
            var paint = box(0.35, 0.05, 0.25, standard(0xd94f4f)); paint.position.set(artXs[ax] + 0.5, 0.8, artZs[az] + 0.15); scene.add(paint);
            addChair(artXs[ax] - 0.9, artZs[az] + 0.9, 0, 0x5b6f8a);
            addChair(artXs[ax] + 0.9, artZs[az] - 0.9, Math.PI, 0x5b6f8a);
        }
        addEasel(15.5, -16.8, 0xd94f4f); addEasel(20, -16.8, 0x3c6eb3); addEasel(24.5, -16.8, 0x3ca36a);
        addBox(12.45, 0.45, -13.5, 0.6, 0.9, 4.0, whiteMat, true);
        addBox(12.45, 0.92, -13.5, 0.45, 0.05, 0.8, metalMat, false);
        addBox(27.6, 1.05, -10, 0.5, 2.1, 2.4, darkWood, true);
        addArt(27.86, 2.2, -6, 1.6, 1.2, -Math.PI / 2);
        addArt(27.86, 2.2, -13, 1.6, 1.2, -Math.PI / 2);
        addArt(12.14, 2.4, -6.5, 1.4, 1.0, Math.PI / 2);

        /* ---------- Cafeteria ---------- */
        addCafeteriaTable(-23.5, 6); addCafeteriaTable(-16.5, 6);
        addCafeteriaTable(-23.5, 9.5); addCafeteriaTable(-16.5, 9.5);
        addCafeteriaTable(-23.5, 13); addCafeteriaTable(-16.5, 13);
        addBox(-20, 0.5, 17.25, 14.0, 1.0, 0.85, standard(0x9aa0a8, { metalness: 0.3, roughness: 0.5 }), true);
        addBox(-20, 1.04, 17.25, 14.0, 0.08, 0.95, whiteMat, false);
        for (var gx = -26; gx <= -14; gx += 3) {
            addPlane(gx, 1.45, 17.05, 2.4, 0.5, 0, glassMat);
            addBox(gx, 1.2, 17.05, 0.05, 0.05, 0.05, metalMat, false);
        }
        for (var fx = -26; fx <= -14; fx += 1.8) {
            addBox(fx, 1.12, 17.25, 1.2, 0.12, 0.6, standard(fx % 3 === 0 ? 0xd98c3a : 0x7ab35a), false);
        }
        addPoster(-23, 2.7, 17.84, 3.0, 0.9, Math.PI, ['TODAY\'S MENU', 'Pizza · Salad', 'Soup · Fruit'], '#203a2a', '#f7f1d4');
        addPoster(-17, 2.7, 17.84, 3.0, 0.9, Math.PI, ['DRINKS', 'Milk · Juice', 'Water'], '#3a2a20', '#f7f1d4');
        function addVending(x, z, colorMat) {
            addBox(x, 0.95, z, 0.8, 1.9, 1.1, colorMat, true);
            addBox(x - 0.42, 1.35, z, 0.04, 0.9, 0.7, blackMat, false);
            addBox(x - 0.44, 1.0, z + 0.35, 0.04, 0.3, 0.18, whiteMat, false);
        }
        addVending(-12.52, 5.0, redMat);
        addVending(-12.52, 6.4, blueMat);
        addCylLocal(-25, 0.35, 3.0, 0.22, 0.3, metalMat);
        addCylLocal(-15, 0.35, 3.2, 0.22, 0.3, metalMat);

        /* ---------- Principal's Office ---------- */
        var rug = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.5), standard(0x7a2e2e, { roughness: 0.95 }));
        rug.rotation.x = -Math.PI / 2; rug.position.set(-9, 0.02, 12.5); scene.add(rug);
        addDesk(-9, 14, 0, 2.4, 0.9, 0x7a4a2a, true);
        addChair(-9, 15.0, 0, 0x3a2a1a);
        addChair(-10.1, 12.4, Math.PI, 0x5b6f8a);
        addChair(-7.9, 12.4, Math.PI, 0x5b6f8a);
        addBox(-9.4, 1.08, 14, 0.55, 0.35, 0.05, blackMat, false);
        addBox(-9.4, 0.9, 14.02, 0.12, 0.18, 0.08, metalMat, false);
        addBox(-8.5, 0.8, 13.75, 0.5, 0.04, 0.35, whiteMat, false);
        addBox(-8.5, 0.84, 14.25, 0.35, 0.06, 0.05, yellowMat, false);
        addBox(-6.42, 0.68, 8, 0.6, 1.36, 1.3, metalMat, true);
        addBox(-6.42, 0.68, 9.6, 0.6, 1.36, 1.3, metalMat, true);
        for (var dr = 0; dr < 3; dr++) {
            addBox(-6.1, 0.35 + dr * 0.38, 8, 0.03, 0.03, 1.0, blackMat, false);
            addBox(-6.1, 0.35 + dr * 0.38, 9.6, 0.03, 0.03, 1.0, blackMat, false);
        }
        addBookshelf(-11.9, 10, Math.PI / 2, 2.4, 2.2, 0.42);
        addPlant(-11.4, 5.5, 1);
        addPoster(-9, 2.6, 17.84, 2.0, 0.8, Math.PI, ['PRINCIPAL', 'OFFICE'], '#2f4057', '#ffd166');
        addPoster(-9, 2.2, 2.33, 1.6, 0.9, 0, ['WELCOME', 'WESPERA HIGH'], '#f7e6a8', '#3a2b18');

        /* ---------- Nurse's Office ---------- */
        addBox(-4.8, 0.25, 13, 1.05, 0.35, 2.05, metalMat, true);
        addBox(-4.8, 0.48, 13, 0.95, 0.16, 1.95, whiteMat, false);
        addBox(-4.8, 0.6, 12.2, 0.6, 0.12, 0.35, whiteMat, false);
        addBox(-4.8, 0.65, 13.6, 0.9, 0.08, 1.1, standard(0x9fd3e8), false);
        addDesk(-2.0, 15, 0, 1.8, 0.7, 0x9a6a3f, true);
        addChair(-2.0, 15.85, Math.PI, 0x4a5a6a);
        addBox(-1.25, 1.8, 6.0, 0.25, 0.8, 0.6, whiteMat, false);
        addBox(-1.36, 1.8, 6.0, 0.02, 0.25, 0.1, redMat, false);
        addBox(-1.36, 1.8, 6.0, 0.02, 0.1, 0.5, redMat, false);
        addBox(-5.55, 0.45, 5.2, 0.6, 0.9, 1.0, whiteMat, true);
        addBox(-5.55, 0.92, 5.2, 0.45, 0.06, 0.8, metalMat, false);
        addPoster(-3.5, 2.3, 2.33, 1.8, 0.9, 0, ['WASH YOUR HANDS', 'STAY HEALTHY'], '#d9f0e8', '#245b4e');
        addPoster(-4.5, 2.3, 17.84, 1.6, 0.9, Math.PI, ['GET WELL', 'SOON'], '#e8f0f7', '#1b2f4a');
        var curtain = box(1.5, 1.9, 0.04, standard(0xb7dce8, { transparent: true, opacity: 0.55 })); curtain.position.set(-4.8, 1.55, 11.75); scene.add(curtain);
        addBox(-4.8, 2.55, 11.75, 1.8, 0.04, 0.04, metalMat, false);

        /* ---------- Gym ---------- */
        var lineMat = standard(0xf2f2e8, { roughness: 0.6 });
        addBox(7, 0.022, 10, 12, 0.02, 0.08, lineMat, false);
        addBox(7, 0.022, 5.5, 12, 0.02, 0.08, lineMat, false);
        addBox(7, 0.022, 14.5, 12, 0.02, 0.08, lineMat, false);
        addBox(1, 0.022, 10, 0.08, 0.02, 9, lineMat, false);
        addBox(13, 0.022, 10, 0.08, 0.02, 9, lineMat, false);
        var ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.68, 28), lineMat);
        ring.rotation.x = -Math.PI / 2; ring.position.set(7, 0.024, 10); scene.add(ring);
        addHoop(-0.72, 10, 1);
        addHoop(14.72, 10, -1);
        for (var br = 0; br < 4; br++) {
            var bz = 15.6 + br * 0.55;
            var bh = 0.35 + br * 0.25;
            addBox(7, bh / 2, bz, 14.0, bh, 0.45, woodMat, true);
        }
        addBox(13.2, 0.06, 4.2, 2.0, 0.1, 1.0, blueMat, true);
        addBox(13.2, 0.17, 4.2, 2.0, 0.1, 1.0, redMat, true);
        var ball1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), orangeMat); ball1.position.set(1.6, 0.2, 14.0); scene.add(ball1);
        var ball2 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), orangeMat); ball2.position.set(2.2, 0.2, 13.5); scene.add(ball2);
        var ball3 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), orangeMat); ball3.position.set(12.8, 0.2, 5.2); scene.add(ball3);
        addPoster(7, 3.55, 2.33, 2.6, 0.7, 0, ['HOME 0 - 0 AWAY'], '#111111', '#ffd166');

        /* ---------- Music Room ---------- */
        addPiano(17.5, 2.67);
        var bass = cylinder(0.45, 0.45, 0.35, 18, standard(0xb33c3c)); bass.rotation.x = Math.PI / 2; bass.position.set(24.5, 0.9, 14.0); scene.add(bass);
        var snare = cylinder(0.25, 0.25, 0.2, 16, standard(0xe0e0d8)); snare.position.set(25.4, 0.8, 13.8); scene.add(snare);
        var tom = cylinder(0.18, 0.18, 0.25, 12, standard(0xb33c3c)); tom.position.set(24.0, 1.15, 13.4); scene.add(tom);
        var cym1 = cylinder(0.3, 0.3, 0.02, 18, standard(0xd9b23a, { metalness: 0.7, roughness: 0.25 })); cym1.position.set(25.6, 1.5, 14.4); scene.add(cym1);
        var cymStand = box(0.04, 1.4, 0.04, metalMat); cymStand.position.set(25.6, 0.75, 14.4); scene.add(cymStand);
        addCollider(23.6, 26.0, 13.0, 14.8);
        var mx = 21.5, mz = 10.5;
        for (var a = 0; a < 7; a++) {
            var ang = -Math.PI * 0.75 + a * (Math.PI * 1.5 / 6);
            var chx = mx + Math.sin(ang) * 3.4, chz = mz + Math.cos(ang) * 3.4;
            addChair(chx, chz, ang, 0x4a3b2a);
            addMusicStand(chx - Math.sin(ang) * 0.55, chz - Math.cos(ang) * 0.55, ang);
        }
        addPoster(27.84, 2.5, 8, 2.0, 1.1, -Math.PI / 2, ['JAZZ BAND', 'CONCERT FRIDAY'], '#2a2440', '#ffd166');
        addPoster(15.14, 2.5, 8, 2.0, 1.1, Math.PI / 2, ['MUSIC', 'ROOM'], '#2a2440', '#ffd166');
        for (var p = 0; p < 4; p++) {
            addPlane(27.82, 2.0, 11.5 + p * 1.4, 0.9, 0.9, -Math.PI / 2, standard(p % 2 ? 0x3a4a6a : 0x5a3a5a, { roughness: 0.95 }));
            addPlane(15.16, 2.0, 11.5 + p * 1.4, 0.9, 0.9, Math.PI / 2, standard(p % 2 ? 0x5a3a5a : 0x3a4a6a, { roughness: 0.95 }));
        }

        /* ---------- Player ---------- */
        var px = 0, pz = 0.2, yaw = Math.PI / 2, pitch = 0;
        var walkT = 0, lastPX = 0, lastPY = 0, wasPointer = false;
        camera.position.set(px, 1.62, pz);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, yaw, 0);

        function canStand(x, z) {
            var r = 0.34;
            if (x < -28 + 0.45 || x > 28 - 0.45 || z < -18 + 0.45 || z > 18 - 0.45) return false;
            for (var i = 0; i < colliders.length; i++) {
                var c = colliders[i];
                if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
            }
            return true;
        }
        function roomAt(x, z) {
            if (z > -2.2 && z < 2.2) return 'HALLWAY';
            if (z <= -2.2) {
                if (x < -18) return 'CLASSROOM 101';
                if (x < -8) return 'CLASSROOM 102';
                if (x < 2) return 'SCIENCE LAB';
                if (x < 12) return 'LIBRARY';
                return 'ART ROOM';
            }
            if (x < -12) return 'CAFETERIA';
            if (x < -6) return 'PRINCIPAL\'S OFFICE';
            if (x < -1) return 'NURSE\'S OFFICE';
            if (x < 15) return 'GYM';
            return 'MUSIC ROOM';
        }
        var hudT = 0;
        function update(dt) {
            dt = Math.min(dt, 0.05);
            if (input.pointerActive) {
                if (!wasPointer) { lastPX = input.pointerX; lastPY = input.pointerY; wasPointer = true; }
                else {
                    yaw -= (input.pointerX - lastPX) * 3.0;
                    pitch -= (input.pointerY - lastPY) * 2.2;
                    lastPX = input.pointerX; lastPY = input.pointerY;
                }
            } else {
                wasPointer = false;
            }
            pitch = Math.max(-1.15, Math.min(1.15, pitch));
            var forward = (input.up ? 1 : 0) - ((input.down || input.brake) ? 1 : 0);
            var strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
            var speed = input.nitro ? 7.0 : 4.6;
            var fx = -Math.sin(yaw), fz = -Math.cos(yaw);
            var rx = Math.cos(yaw), rz = -Math.sin(yaw);
            var dx = (fx * forward + rx * strafe) * speed * dt;
            var dz = (fz * forward + rz * strafe) * speed * dt;
            var len = Math.sqrt(dx * dx + dz * dz);
            if (len > speed * dt && len > 0) { dx *= speed * dt / len; dz *= speed * dt / len; }
            var moving = len > 0.0001;
            if (dx) { if (canStand(px + dx, pz)) px += dx; }
            if (dz) { if (canStand(px, pz + dz)) pz += dz; }
            if (moving) walkT += dt * (input.nitro ? 1.5 : 1.0);
            var bob = moving ? Math.sin(walkT * 9.0) * 0.022 : 0;
            camera.position.set(px, 1.62 + bob, pz);
            camera.rotation.set(pitch, yaw, 0);
            hudT -= dt;
            if (hudT <= 0) {
                hudT = 0.15;
                var pill = document.getElementById('g3dExtra');
                if (pill) pill.textContent = 'NV3 · ' + roomAt(px, pz);
            }
            var tFill = document.getElementById('g3dThrottleFill');
            if (tFill) tFill.style.height = '0%';
            var bFill = document.getElementById('g3dBrakeFill');
            if (bFill) bFill.style.height = '0%';
        }

        function addCylLocal(x, y, z, rt, rb, mat) {
            var c = cylinder(rt, rb, 0.7, 12, mat); c.position.set(x, y, z); scene.add(c);
        }

        return {
            over: false,
            update: update,
            getCoins: function () { return 0; },
            getState: function () { return { x: px, z: pz, room: roomAt(px, pz), school: true }; }
        };
    }

    global.NV3School = { create: createSchool };
})(window);
