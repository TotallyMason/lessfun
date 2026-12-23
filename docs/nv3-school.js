/* NV3 — detailed 3D racetrack */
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
        camera.fov = 100;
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
            addBox(cx, 0.07, cz, w + 0.03, 0.14, d + 0.03, trimMat, false);
            addBox(cx, 1.12, cz, w + 0.04, 0.08, d + 0.04, trimMat, false);
            if (solid) addCollider(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
        }
        function addWallAlongX(z, x1, x2, mat, solid) {
            addWallPiece(mat, (x1 + x2) / 2, z, x2 - x1, 0.24, solid);
        }
        function addWallAlongZ(x, z1, z2, mat, solid) {
            addWallPiece(mat, x, (z1 + z2) / 2, 0.24, z2 - z1, solid);
        }
        function addWallWithDoorX(z, x1, x2, doorX, side, mat) {
            var dh = 1.25;
            var le = doorX - dh, rs = doorX + dh;
            if (le > x1 + 0.06) addWallPiece(mat, (x1 + le) / 2, z, le - x1, 0.24, true);
            if (x2 > rs + 0.06) addWallPiece(mat, (rs + x2) / 2, z, x2 - rs, 0.24, true);
            addBox(doorX, 2.7 + (H - 2.7) / 2, z, dh * 2, H - 2.7, 0.24, mat || wallMat, false);
            addBox(doorX - dh, 1.35, z, 0.12, 2.7, 0.30, trimMat, false);
            addBox(doorX + dh, 1.35, z, 0.12, 2.7, 0.30, trimMat, false);
            addBox(doorX, 2.72, z, dh * 2, 0.12, 0.30, trimMat, false);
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

        var ceilTex = canvasTexture(64, 64, function (g, cw, ch) {
            g.fillStyle = '#f2eee4'; g.fillRect(0, 0, cw, ch);
            g.strokeStyle = '#d5cfc2'; g.lineWidth = 2;
            g.strokeRect(0, 0, 32, 32); g.strokeRect(32, 0, 32, 32);
            g.strokeRect(0, 32, 32, 32); g.strokeRect(32, 32, 32, 32);
            g.fillStyle = 'rgba(120,120,110,.12)';
            for (var ci = 0; ci < 12; ci++) g.fillRect((ci * 13) % 64, (ci * 29) % 64, 1, 1);
        });
        ceilTex.wrapS = THREE.RepeatWrapping; ceilTex.wrapT = THREE.RepeatWrapping;
        ceilTex.repeat.set(28, 18);
        var ceil = new THREE.Mesh(new THREE.PlaneGeometry(56, 36), standard(0xffffff, { map: ceilTex, roughness: 1, side: THREE.DoubleSide }));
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
                var maxLen = 0;
                for (var li = 0; li < lines.length; li++) if (lines[li].length > maxLen) maxLen = lines[li].length;
                var size = maxLen > 18 ? 16 : (maxLen > 14 ? 19 : (lines.length > 2 ? 20 : 24));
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
            var paper = box(0.26, 0.012, 0.34, whiteMat); paper.position.set(x + 0.22, 0.79, z - 0.02); paper.rotation.y = 0.12; scene.add(paper);
            var pencil = box(0.035, 0.02, 0.22, yellowMat); pencil.position.set(x + 0.24, 0.805, z + 0.05); pencil.rotation.y = -0.35; scene.add(pencil);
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
            var napkin = box(0.18, 0.12, 0.18, metalMat); napkin.position.set(x + 0.35, 0.83, z); scene.add(napkin);
            var salt = cylinder(0.03, 0.03, 0.12, 8, whiteMat); salt.position.set(x + 0.6, 0.83, z - 0.15); scene.add(salt);
            var pepper = cylinder(0.03, 0.03, 0.12, 8, blackMat); pepper.position.set(x + 0.6, 0.83, z + 0.15); scene.add(pepper);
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
            addBox(x + 0.4, 0.8, z - 0.18, 0.6, 0.06, 0.22, woodMat, false);
            for (var tt = 0; tt < 4; tt++) {
                var tube = cylinder(0.025, 0.025, 0.2, 6, glassMat); tube.position.set(x + 0.18 + tt * 0.14, 0.92, z - 0.18); scene.add(tube);
            }
            var burnerBase = cylinder(0.12, 0.14, 0.05, 10, metalMat); burnerBase.position.set(x + 1.0, 0.8, z - 0.2); scene.add(burnerBase);
            var burner = cylinder(0.04, 0.06, 0.16, 8, metalMat); burner.position.set(x + 1.0, 0.9, z - 0.2); scene.add(burner);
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
            var sheet = box(0.42, 0.3, 0.012, whiteMat); sheet.position.set(0, 1.27, 0.075); sheet.rotation.x = -0.5; g.add(sheet);
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
        }

        /* ---------- Racetrack ---------- */
        var trackMat = standard(0x3a3d42, { roughness: 0.95 });
        var grassMat = standard(0x3f6b3a, { roughness: 0.95 });
        var barrierMat = standard(0xd94f4f, { roughness: 0.7 });
        var whiteLine = standard(0xffffff, { roughness: 0.6 });
        var standMat = standard(0x5a6270, { roughness: 0.8 });
        var tireMat = standard(0x111318, { roughness: 0.95 });

        addBox(0, 0.02, 0, 120, 0.04, 90, grassMat, false);

        var N = 28;
        var outerRx = 28, outerRz = 20;
        var innerRx = 20, innerRz = 12;
        var midRx = 24, midRz = 16;
        for (var i = 0; i < N; i++) {
            var th = i / N * Math.PI * 2;
            var x = midRx * Math.cos(th);
            var z = midRz * Math.sin(th);
            var dx = -midRx * Math.sin(th);
            var dz = midRz * Math.cos(th);
            var tang = Math.atan2(dz, dx);
            var len = (2 * Math.PI * 20) / N;
            var seg = box(len, 0.08, 8, trackMat);
            seg.position.set(x, 0.04, z);
            seg.rotation.y = tang;
            scene.add(seg);
            // outer barrier
            var ox = outerRx * Math.cos(th);
            var oz = outerRz * Math.sin(th);
            var ob = box(len * 0.9, 1.2, 0.3, barrierMat);
            ob.position.set(ox, 0.6, oz);
            ob.rotation.y = tang;
            scene.add(ob);
            addCollider(ox - 1, ox + 1, oz - 1, oz + 1);
            // inner barrier
            var ix = innerRx * Math.cos(th);
            var iz = innerRz * Math.sin(th);
            var ib = box(len * 0.9, 1.2, 0.3, barrierMat);
            ib.position.set(ix, 0.6, iz);
            ib.rotation.y = tang;
            scene.add(ib);
            addCollider(ix - 1, ix + 1, iz - 1, iz + 1);
        }

        // infield grass
        var infield = new THREE.Mesh(new THREE.CircleGeometry(1, 24), grassMat);
        infield.scale.set(19, 1, 11);
        infield.rotation.x = -Math.PI / 2;
        infield.position.set(0, 0.03, 0);
        scene.add(infield);

        // center line dashes
        for (var i = 0; i < N; i++) {
            var th = i / N * Math.PI * 2;
            var x = midRx * Math.cos(th);
            var z = midRz * Math.sin(th);
            var dx = -midRx * Math.sin(th);
            var dz = midRz * Math.cos(th);
            var tang = Math.atan2(dz, dx);
            var dash = box(2, 0.02, 0.15, whiteLine);
            dash.position.set(x, 0.05, z);
            dash.rotation.y = tang;
            scene.add(dash);
        }

        // start/finish line on north straight (approx th=PI/2)
        var sfx = midRx * Math.cos(Math.PI / 2);
        var sfz = midRz * Math.sin(Math.PI / 2);
        var sfl = box(8, 0.02, 0.4, whiteLine);
        sfl.position.set(sfx, 0.05, sfz);
        sfl.rotation.y = Math.atan2(midRz * Math.cos(Math.PI / 2), -midRx * Math.sin(Math.PI / 2));
        scene.add(sfl);

        // grandstands (two)
        addBox(0, 1.2, -26, 30, 2.4, 6, standMat, true);
        addBox(0, 1.2, 26, 30, 2.4, 6, standMat, true);

        // pit lane (inside south straight)
        addBox(0, 0.04, 18, 20, 0.08, 3, trackMat, false);

        // cones
        var coneMat = standard(0xe47a2f, { roughness: 0.7 });
        for (var ci = 0; ci < 8; ci++) {
            var ca = ci / 8 * Math.PI * 2;
            var cx = (innerRx - 1) * Math.cos(ca);
            var cz = (innerRz - 1) * Math.sin(ca);
            var cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 12), coneMat); cone.position.set(cx, 0.22, cz); scene.add(cone);
        }

        // tire stacks
        for (var ti = 0; ti < 6; ti++) {
            var stack = cylinder(0.35, 0.35, 0.7, 12, tireMat); stack.position.set(-24 + ti * 1.2, 0.35, -18); scene.add(stack);
        }

        // lights
        for (var li = 0; li < 6; li++) {
            var la = li / 6 * Math.PI * 2;
            var lx = (outerRx + 2) * Math.cos(la);
            var lz = (outerRz + 2) * Math.sin(la);
            var pole = cylinder(0.08, 0.08, 6, 8, metalMat); pole.position.set(lx, 3, lz); scene.add(pole);
            var head = box(0.6, 0.2, 0.3, metalMat); head.position.set(lx, 6.1, lz); scene.add(head);
            var light = new THREE.PointLight(0xfff3dc, 0.8, 20); light.position.set(lx, 6, lz); scene.add(light);
        }

        addBox(0, 4.5, midRz * Math.sin(Math.PI / 2) - 1, 12, 0.6, 0.1, standMat, false);
        addPoster(0, 4.5, midRz * Math.sin(Math.PI / 2) - 0.9, 11, 0.5, 0, ['START / FINISH'], '#2f4057', '#ffffff');

        /* ---------- First-person go-kart ---------- */
        var px = 0, pz = -16, heading = Math.PI / 2, moveHeading = Math.PI / 2;
        var speed = 0, steerSmooth = 0, throttleSmooth = 0, brakeSmooth = 0, idleT = 0;
        var MAX_FWD = 12.0, MAX_REV = 2.8;
        var drifting = false, smokeT = 0, smokeSide = 1, smokePuffs = [];
        var autoDrift = false, autoDriftTimer = 0, autoDriftCooldown = 0;

        var kart = new THREE.Group();
        var kartBody = standard(0xef476f, { metalness: 0.35, roughness: 0.35 });
        var kartDark = standard(0x20242b, { metalness: 0.4, roughness: 0.5 });
        var chassis = box(1.0, 0.16, 1.7, kartDark); chassis.position.set(0, 0.26, 0); kart.add(chassis);
        var nose = box(0.86, 0.2, 0.52, kartBody); nose.position.set(0, 0.42, -0.68); kart.add(nose);
        var sideL = box(0.12, 0.22, 1.35, kartBody); sideL.position.set(-0.5, 0.38, 0); kart.add(sideL);
        var sideR = box(0.12, 0.22, 1.35, kartBody); sideR.position.set(0.5, 0.38, 0); kart.add(sideR);
        var bumper = box(0.96, 0.12, 0.12, kartDark); bumper.position.set(0, 0.26, -0.92); kart.add(bumper);
        var seatBack = box(0.55, 0.5, 0.12, kartDark); seatBack.position.set(0, 0.62, 0.58); kart.add(seatBack);
        var dash = box(0.62, 0.12, 0.3, kartDark); dash.position.set(0, 0.6, -0.42); kart.add(dash);
        var plate = box(0.34, 0.12, 0.02, whiteMat); plate.position.set(0, 0.44, -0.95); kart.add(plate);
        var column = cylinder(0.025, 0.025, 0.26, 8, metalMat); column.position.set(0, 0.64, -0.42); column.rotation.x = -0.55; kart.add(column);
        var whiteWheelMat = standard(0xffffff, { roughness: 0.7 });
        var steerWheel = new THREE.Group();
        var rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20), whiteWheelMat); steerWheel.add(rim);
        var hub = cylinder(0.045, 0.045, 0.06, 12, kartDark); hub.position.z = 0; steerWheel.add(hub);
        var cap = cylinder(0.02, 0.02, 0.02, 10, metalMat); cap.position.z = 0.04; steerWheel.add(cap);
        for (var sp = 0; sp < 3; sp++) {
            var ang = sp * Math.PI * 2 / 3;
            var spoke = box(0.28, 0.025, 0.025, whiteWheelMat); spoke.rotation.z = ang; steerWheel.add(spoke);
            for (var hh = 0; hh < 3; hh++) {
                var hole = cylinder(0.013, 0.013, 0.027, 8, kartDark); hole.rotation.z = ang;
                var hr = 0.055 + hh * 0.032;
                hole.position.set(Math.cos(ang) * hr, Math.sin(ang) * hr, 0);
                steerWheel.add(hole);
            }
        }
        var palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), standard(0xf0e2d0, { roughness: 0.9 })); palm.position.set(-0.16, 0.0, 0.0); steerWheel.add(palm);
        var cuff = box(0.12, 0.06, 0.05, standard(0xe8e8e8, { roughness: 0.9 })); cuff.position.set(-0.24, -0.02, 0.05); cuff.rotation.z = 0.4; steerWheel.add(cuff);
        steerWheel.position.set(0, 0.72, -0.47); steerWheel.rotation.x = -0.55; kart.add(steerWheel);
        var tireMat = standard(0x111318, { roughness: 0.95 });
        [[-0.62, -0.58], [0.62, -0.58], [-0.62, 0.58], [0.62, 0.58]].forEach(function (wp) {
            var wheel = cylinder(0.22, 0.22, 0.16, 14, tireMat);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(wp[0], 0.22, wp[1]);
            kart.add(wheel);
        });
        var handbrake = new THREE.Group();
        var hbMount = box(0.12, 0.1, 0.18, blackMat); handbrake.add(hbMount);
        var hbLever = box(0.05, 0.4, 0.05, metalMat); hbLever.position.set(0, 0.2, 0); handbrake.add(hbLever);
        var hbHandle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), standard(0xd94f4f, { roughness: 0.6 })); hbHandle.position.set(0, 0.4, 0); handbrake.add(hbHandle);
        handbrake.position.set(0.28, 0.55, 0.2); handbrake.rotation.x = 0.3; kart.add(handbrake);
        var rightHand = new THREE.Group();
        var rPalm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), standard(0xf0e2d0, { roughness: 0.9 })); rightHand.add(rPalm);
        var rCuff = box(0.12, 0.06, 0.05, standard(0xe8e8e8, { roughness: 0.9 })); rCuff.position.set(0.08, -0.02, 0.05); rightHand.add(rCuff);
        rightHand.position.set(0.18, 0.72, -0.44); rightHand.rotation.x = -0.55; kart.add(rightHand);
        var engine = box(0.45, 0.35, 0.40, metalMat); engine.position.set(0, 0.42, 0.75); kart.add(engine);
        var dispTex = canvasTexture(128, 64, function (g, cw, ch) {
            g.fillStyle = '#0a0f1a'; g.fillRect(0, 0, cw, ch);
            g.fillStyle = '#2de2ff'; g.fillRect(8, 8, cw - 16, 18);
            g.fillStyle = '#ff4d4d'; g.fillRect(8, 38, cw - 16, 18);
        });
        var display = box(0.24, 0.08, 0.06, standard(0x111318, { roughness: 0.6 })); display.position.set(0, 0.55, -0.4); kart.add(display);
        var screen = box(0.2, 0.06, 0.005, standard(0xffffff, { map: dispTex, roughness: 0.4 })); screen.position.set(0, 0.56, -0.37); kart.add(screen);
        var leftShoe = box(0.18, 0.08, 0.32, standard(0xffffff, { roughness: 0.8 })); leftShoe.position.set(-0.32, 0.06, -0.22); kart.add(leftShoe);
        var leftAcc = box(0.18, 0.02, 0.12, standard(0x3ca3ff, { roughness: 0.7 })); leftAcc.position.set(-0.32, 0.09, -0.12); kart.add(leftAcc);
        var rightShoe = box(0.18, 0.08, 0.32, standard(0x2a2a2a, { roughness: 0.8 })); rightShoe.position.set(0.32, 0.06, -0.22); kart.add(rightShoe);
        var rightAcc = box(0.18, 0.02, 0.12, standard(0xff4d4d, { roughness: 0.7 })); rightAcc.position.set(0.32, 0.09, -0.12); kart.add(rightAcc);
        var underGlowLight = new THREE.PointLight(0x33aaff, 1.5, 5); underGlowLight.position.set(0, 0.12, 0); kart.add(underGlowLight);
        var glowDisc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), standard(0x33aaff, { transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
        glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.set(0, 0.02, 0); kart.add(glowDisc);
        scene.add(kart);
        var smokeGeo = new THREE.SphereGeometry(0.12, 8, 6);

        function spawnSmoke(lx) {
            var mat = new THREE.MeshBasicMaterial({ color: 0xdadada, transparent: true, opacity: 0.34, depthWrite: false });
            var m = new THREE.Mesh(smokeGeo, mat);
            var cz = Math.cos(heading), sz = Math.sin(heading);
            m.position.set(px + lx * cz + 0.58 * sz, 0.13, pz - lx * sz + 0.58 * cz);
            m.scale.setScalar(1);
            scene.add(m);
            smokePuffs.push({ mesh: m, life: 0.55, max: 0.55 });
        }
        function angleDelta(a, b) {
            var d = a - b;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            return d;
        }

        function canStand(x, z) {
            var r = 0.32;
            if (x < -30 + 0.55 || x > 30 - 0.55 || z < -22 + 0.55 || z > 22 - 0.55) return false;
            for (var i = 0; i < colliders.length; i++) {
                var c = colliders[i];
                if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
            }
            return true;
        }
        function roomAt(x, z) {
            if (z < -12) return 'NORTH TURN';
            if (z > 12) return 'SOUTH TURN';
            if (x > 12) return 'EAST STRAIGHT';
            if (x < -12) return 'WEST STRAIGHT';
            return 'INFIELD';
        }
        var hudT = 0;
        function update(dt) {
            dt = Math.min(dt, 0.05);
            var throttle = input.up ? 1 : 0;
            var brake = (input.down || input.brake) ? 1 : 0;
            var steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
            if (input.pointerActive) steerInput = -Math.max(-1, Math.min(1, input.pointerX * 1.6));
            steerSmooth += (steerInput - steerSmooth) * Math.min(1, dt * 8);
            throttleSmooth += (throttle - throttleSmooth) * Math.min(1, dt * 6);
            brakeSmooth += (brake - brakeSmooth) * Math.min(1, dt * 9);

            if (throttleSmooth > 0.01) speed += 6.5 * throttleSmooth * dt;
            if (brakeSmooth > 0.01) {
                if (speed > 0.3) speed -= 12.0 * brakeSmooth * dt;
                else speed -= 3.8 * brakeSmooth * dt;
            }
            if (throttleSmooth < 0.01 && brakeSmooth < 0.01) {
                speed -= Math.sign(speed) * Math.min(Math.abs(speed), 2.4 * dt);
            }
            speed -= speed * (drifting ? 0.09 : 0.22) * dt;
            speed = Math.max(-MAX_REV, Math.min(MAX_FWD, speed));

            var driftKey = !!(input.nitro || input.jump);
            autoDriftCooldown = Math.max(0, autoDriftCooldown - dt);
            if (autoDrift) {
                autoDriftTimer -= dt;
                if (autoDriftTimer <= 0 || Math.abs(speed) < 2.5 || Math.abs(steerSmooth) < 0.25) autoDrift = false;
            } else if (!driftKey && autoDriftCooldown <= 0 && Math.abs(speed) > 6.5 && Math.abs(steerSmooth) > 0.65) {
                if (Math.random() < 0.4) {
                    autoDrift = true;
                    autoDriftTimer = 0.9;
                    autoDriftCooldown = 3.5;
                }
            }
            drifting = (driftKey || autoDrift) && Math.abs(speed) > 2.0 && Math.abs(steerSmooth) > 0.12;
            var turnRate = 2.8 * Math.min(1, Math.abs(speed) / 2.5) * (1 - 0.45 * Math.min(1, Math.abs(speed) / MAX_FWD));
            if (drifting) turnRate *= 1.45;
            heading += steerSmooth * turnRate * dt * (speed >= 0 ? 1 : -1);

            var grip = drifting ? 3.2 : 10.0;
            var slip = angleDelta(heading, moveHeading);
            moveHeading += slip * Math.min(1, dt * grip);
            slip = angleDelta(heading, moveHeading);
            if (slip > 0.8) moveHeading = heading - 0.8;
            else if (slip < -0.8) moveHeading = heading + 0.8;

            var fx = -Math.sin(moveHeading), fz = -Math.cos(moveHeading);
            var dx = fx * speed * dt, dz = fz * speed * dt;
            var movedX = false, movedZ = false;
            if (dx) { if (canStand(px + dx, pz)) { px += dx; movedX = true; } }
            if (dz) { if (canStand(px, pz + dz)) { pz += dz; movedZ = true; } }
            if ((dx && !movedX) || (dz && !movedZ)) speed *= -0.15;

            smokeT -= dt;
            if (drifting && smokeT <= 0) {
                smokeT = 0.045;
                smokeSide = -smokeSide;
                spawnSmoke(smokeSide * 0.48);
            }
            for (var si = smokePuffs.length - 1; si >= 0; si--) {
                var puff = smokePuffs[si];
                puff.life -= dt;
                if (puff.life <= 0) {
                    scene.remove(puff.mesh);
                    if (puff.mesh.material && puff.mesh.material.dispose) puff.mesh.material.dispose();
                    smokePuffs.splice(si, 1);
                    continue;
                }
                var pt = 1 - puff.life / puff.max;
                puff.mesh.scale.setScalar(1 + pt * 2.2);
                puff.mesh.material.opacity = 0.34 * (1 - pt);
                puff.mesh.position.y += dt * 0.35;
            }

            idleT += dt;
            var shake = Math.min(0.012, Math.abs(speed) * 0.0012) * Math.sin(idleT * 24);
            kart.position.set(px, 0, pz);
            kart.rotation.y = heading;
            kart.rotation.z = -steerSmooth * 0.05 * Math.min(1, Math.abs(speed) / 8);
            steerWheel.rotation.z = steerSmooth * 0.9;
            var spaceDown = !!input.jump;
            var hbAngle = spaceDown ? 1.2 : 0.3;
            handbrake.rotation.x += (hbAngle - handbrake.rotation.x) * Math.min(1, dt * 8);
            var rTargetX = spaceDown ? 0.28 : 0.18;
            var rTargetY = spaceDown ? 0.70 : 0.72;
            var rTargetZ = spaceDown ? 0.57 : -0.44;
            rightHand.position.x += (rTargetX - rightHand.position.x) * Math.min(1, dt * 8);
            rightHand.position.y += (rTargetY - rightHand.position.y) * Math.min(1, dt * 8);
            rightHand.position.z += (rTargetZ - rightHand.position.z) * Math.min(1, dt * 8);
            var rRot = spaceDown ? 0.4 : -0.55;
            rightHand.rotation.x += (rRot - rightHand.rotation.x) * Math.min(1, dt * 12);
            camera.position.set(px + Math.sin(heading) * 0.02, 1.35 + shake, pz + Math.cos(heading) * 0.02);
            camera.rotation.order = 'YXZ';
            camera.rotation.set(-0.34, heading, -steerSmooth * (drifting ? 0.06 : 0.015));

            hudT -= dt;
            if (hudT <= 0) {
                hudT = 0.1;
                var pill = document.getElementById('g3dExtra');
                if (pill) pill.textContent = 'NV3 KART · ' + roomAt(px, pz) + ' · ' + Math.round(Math.abs(speed) * 2.23694) + ' MPH' + (drifting ? (autoDrift ? ' · AUTO DRIFT' : ' · DRIFT') : '');
            }
            var tFill = document.getElementById('g3dThrottleFill');
            if (tFill) tFill.style.height = Math.round(throttleSmooth * 100) + '%';
            var bFill = document.getElementById('g3dBrakeFill');
            if (bFill) bFill.style.height = Math.round(brakeSmooth * 100) + '%';
        }

        function addCylLocal(x, y, z, rt, rb, mat) {
            var c = cylinder(rt, rb, 0.7, 12, mat); c.position.set(x, y, z); scene.add(c);
        }

        return {
            over: false,
            update: update,
            getCoins: function () { return 0; },
            getState: function () { return { x: px, z: pz, heading: heading, speed: speed, drifting: drifting, room: roomAt(px, pz), track: true, kart: true }; }
        };
    }

    global.NV3School = { create: createSchool };
})(window);
