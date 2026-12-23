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
        addWallAlongZ(28, -18, -1.25, wallMat, true);
        addWallAlongZ(28, 1.25, 18, wallMat, true);
        addBox(28, 2.7 + (H - 2.7) / 2, 0, 0.24, H - 2.7, 2.5, wallMat, false);
        addBox(27.9, 1.35, -1.25, 0.12, 2.7, 0.12, trimMat, false);
        addBox(27.9, 1.35, 1.25, 0.12, 2.7, 0.12, trimMat, false);
        addBox(27.9, 2.72, 0, 0.12, 0.12, 2.5, trimMat, false);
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
        addPoster(-13, 3.8, -2.06, 6.0, 0.65, 0, ['WESPERA HIGH SCHOOL'], '#1e3d5c', '#ffd166');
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
        addCafeteriaTable(-24.8, 6); addCafeteriaTable(-15.4, 6);
        addCafeteriaTable(-24.8, 9.5); addCafeteriaTable(-15.4, 9.5);
        addCafeteriaTable(-24.8, 13); addCafeteriaTable(-15.4, 13);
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
        addPlant(-7.0, 4.0, 1);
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

        /* ---------- Extra detail pass ---------- */
        function addTrashBin(x, z, color) {
            var bin = cylinder(0.22, 0.18, 0.6, 12, standard(color || 0x555c66, { metalness: 0.2, roughness: 0.6 }));
            bin.position.set(x, 0.3, z); scene.add(bin);
            var rim = cylinder(0.23, 0.23, 0.04, 12, blackMat); rim.position.set(x, 0.61, z); scene.add(rim);
            addCollider(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
        }
        function addGlobe(x, y, z, s) {
            s = s || 1;
            var stand = cylinder(0.08 * s, 0.12 * s, 0.08 * s, 10, darkWood); stand.position.set(x, y + 0.04 * s, z); scene.add(stand);
            var pole = cylinder(0.025 * s, 0.025 * s, 0.22 * s, 8, metalMat); pole.position.set(x, y + 0.18 * s, z); scene.add(pole);
            var globe = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 16, 12), standard(0x2f6fa8, { roughness: 0.6 }));
            globe.position.set(x, y + 0.4 * s, z); scene.add(globe);
            var land = new THREE.Mesh(new THREE.SphereGeometry(0.225 * s, 12, 8), standard(0x4c8a4a, { roughness: 0.8 }));
            land.scale.set(0.55, 0.8, 0.25); land.position.set(x + 0.08 * s, y + 0.44 * s, z + 0.08 * s); scene.add(land);
            var land2 = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 10, 8), standard(0x4c8a4a, { roughness: 0.8 }));
            land2.scale.set(0.5, 0.45, 0.2); land2.position.set(x - 0.1 * s, y + 0.3 * s, z - 0.14 * s); scene.add(land2);
            var ring = new THREE.Mesh(new THREE.TorusGeometry(0.25 * s, 0.015 * s, 6, 24), metalMat);
            ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 0.4 * s, z); scene.add(ring);
        }
        function addHangingSign(x, z, lines, w, h, rotY) {
            var tex = makeTextTexture(lines, '#243b55', '#ffffff', '#ffd166');
            var mat = standard(0xffffff, { map: tex, roughness: 0.8, side: THREE.DoubleSide });
            var sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
            sign.position.set(x, 3.55, z); sign.rotation.y = rotY || 0; scene.add(sign);
            var along = Math.abs(Math.sin(rotY || 0)) > 0.5;
            [-w * 0.35, w * 0.35].forEach(function (off) {
                var rod = box(0.035, 0.55, 0.035, metalMat);
                if (along) rod.position.set(x, 4.05, z + off);
                else rod.position.set(x + off, 4.05, z);
                scene.add(rod);
            });
        }
        function addCouch(x, z, rot, color) {
            var g = new THREE.Group();
            var mat = standard(color || 0x355a63, { roughness: 0.9 });
            var base = box(2.2, 0.35, 0.85, mat); base.position.y = 0.25; g.add(base);
            var back = box(2.2, 0.6, 0.18, mat); back.position.set(0, 0.7, -0.34); g.add(back);
            [-1.0, 1.0].forEach(function (ax) { var arm = box(0.18, 0.55, 0.85, mat); arm.position.set(ax, 0.55, 0); g.add(arm); });
            [-0.52, 0.52].forEach(function (cx) { var cushion = box(0.9, 0.16, 0.7, standard(0x4d7a84, { roughness: 0.95 })); cushion.position.set(cx, 0.48, 0.02); g.add(cushion); });
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, 2.2, 0.85, rot);
        }
        function addWaterCooler(x, z, rot) {
            var g = new THREE.Group();
            var body = box(0.45, 0.95, 0.45, standard(0xdfe3e8, { roughness: 0.5, metalness: 0.2 })); body.position.y = 0.475; g.add(body);
            var bottle = cylinder(0.19, 0.16, 0.5, 12, standard(0x7fc8e8, { transparent: true, opacity: 0.7 })); bottle.position.y = 1.2; g.add(bottle);
            var tap = box(0.06, 0.08, 0.06, blackMat); tap.position.set(0, 0.75, 0.25); g.add(tap);
            var cup = cylinder(0.05, 0.04, 0.12, 8, whiteMat); cup.position.set(0.15, 0.65, 0.25); g.add(cup);
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, 0.5, 0.5, rot);
        }
        function addTableLamp(x, y, z) {
            var base = cylinder(0.1, 0.13, 0.04, 10, darkWood); base.position.set(x, y + 0.02, z); scene.add(base);
            var stem = cylinder(0.02, 0.02, 0.32, 8, metalMat); stem.position.set(x, y + 0.18, z); scene.add(stem);
            var shade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.22, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2e2b8, emissive: 0xffd98a, emissiveIntensity: 0.5, side: THREE.DoubleSide, roughness: 0.8 }));
            shade.position.set(x, y + 0.42, z); scene.add(shade);
        }
        function addBookStack(x, y, z, cols) {
            for (var i = 0; i < cols.length; i++) {
                var b = box(0.42 - i * 0.03, 0.07, 0.30, standard(cols[i])); b.position.set(x + (i % 2 ? 0.015 : -0.015), y + i * 0.07, z); b.rotation.y = (i % 2 ? 0.12 : -0.08); scene.add(b);
            }
        }
        function addBench(x, z, w, rot) {
            var g = new THREE.Group();
            var seat = box(w, 0.1, 0.45, woodMat); seat.position.y = 0.48; g.add(seat);
            [-w / 2 + 0.2, w / 2 - 0.2].forEach(function (lx) { var leg = box(0.08, 0.48, 0.38, metalMat); leg.position.set(lx, 0.24, 0); g.add(leg); });
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, w, 0.45, rot);
        }
        function addGuitarOnWall(x, y, z, rotY, color) {
            var g = new THREE.Group();
            var bodyMat = standard(color || 0xd9a441, { roughness: 0.7 });
            var body = cylinder(0.26, 0.32, 0.08, 14, bodyMat); body.rotation.x = Math.PI / 2; body.position.y = 0; g.add(body);
            var neck = box(0.07, 0.85, 0.04, darkWood); neck.position.set(0, 0.6, 0); g.add(neck);
            var head = box(0.12, 0.16, 0.05, darkWood); head.position.set(0, 1.1, 0); g.add(head);
            g.position.set(x, y, z); g.rotation.y = rotY || 0; scene.add(g);
        }
        function addWindowWall(x, y, z, w, h, rotY) {
            var tex = canvasTexture(128, 96, function (g, cw, ch) {
                g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, cw, ch);
                g.fillStyle = '#1b2f4a'; g.fillRect(6, 6, cw - 12, ch - 12);
                g.fillStyle = 'rgba(225,225,215,.55)';
                for (var b = 8; b < ch - 8; b += 8) g.fillRect(8, b, cw - 16, 3);
                g.strokeStyle = '#f2f2ee'; g.lineWidth = 5;
                g.beginPath(); g.moveTo(cw / 2, 6); g.lineTo(cw / 2, ch - 6); g.stroke();
                g.beginPath(); g.moveTo(6, ch / 2); g.lineTo(cw - 6, ch / 2); g.stroke();
                g.strokeStyle = '#b9b3a4'; g.lineWidth = 4; g.strokeRect(2, 2, cw - 4, ch - 4);
            });
            addPlane(x, y, z, w, h, rotY, standard(0xffffff, { map: tex, roughness: 0.6 }));
        }

        /* Hallway extras */
        addPoster(-23, 3.15, -2.06, 1.0, 0.42, 0, ['101'], '#233b55', '#ffffff');
        addPoster(-13, 3.15, -2.06, 1.0, 0.42, 0, ['102'], '#233b55', '#ffffff');
        addPoster(-3, 3.15, -2.06, 1.0, 0.42, 0, ['LAB'], '#233b55', '#ffffff');
        addPoster(7, 3.15, -2.06, 1.4, 0.42, 0, ['LIBRARY'], '#233b55', '#ffffff');
        addPoster(20, 3.15, -2.06, 1.0, 0.42, 0, ['ART'], '#233b55', '#ffffff');
        addPoster(-20, 3.15, 2.06, 1.8, 0.42, Math.PI, ['CAFETERIA'], '#233b55', '#ffffff');
        addPoster(-9, 3.15, 2.06, 1.2, 0.42, Math.PI, ['OFFICE'], '#233b55', '#ffffff');
        addPoster(-3.5, 3.15, 2.06, 1.0, 0.42, Math.PI, ['NURSE'], '#233b55', '#ffffff');
        addPoster(7, 3.15, 2.06, 1.0, 0.42, Math.PI, ['GYM'], '#233b55', '#ffffff');
        addPoster(21.5, 3.15, 2.06, 1.2, 0.42, Math.PI, ['MUSIC'], '#233b55', '#ffffff');
        addHangingSign(-18, 0, ['← CLASSROOMS 101–102', 'SCIENCE LAB →'], 3.0, 0.55, Math.PI / 2);
        addHangingSign(0, 0, ['LIBRARY · ART ROOM', 'GYM →'], 3.0, 0.55, Math.PI / 2);
        addHangingSign(18, 0, ['CAFETERIA · MUSIC', '← OFFICE · NURSE'], 3.2, 0.55, Math.PI / 2);
        var ventMat = standard(0x6f767d, { metalness: 0.4, roughness: 0.5 });
        [-20, -4, 10, 23].forEach(function (vx) {
            addBox(vx, H - 0.07, 0.9, 0.8, 0.04, 0.4, ventMat, false);
            for (var vs = 0; vs < 4; vs++) addBox(vx, H - 0.1, 0.9 - 0.15 + vs * 0.1, 0.7, 0.02, 0.03, blackMat, false);
        });
        [-24, -12, 0, 12, 24].forEach(function (sx) {
            var sp = cylinder(0.04, 0.04, 0.08, 6, metalMat); sp.position.set(sx, H - 0.12, 0); scene.add(sp);
        });
        addPoster(27.85, 3.15, 0, 1.3, 0.45, -Math.PI / 2, ['EXIT'], '#1f8a4c', '#ffffff');
        addBox(27.78, 1.15, -1.0, 0.05, 0.08, 0.4, metalMat, false);
        addBox(27.78, 1.15, 1.0, 0.05, 0.08, 0.4, metalMat, false);
        addBox(-7.5, 1.8, -2.05, 0.18, 0.24, 0.06, redMat, false);
        addBox(14.3, 1.8, 2.05, 0.18, 0.24, 0.06, redMat, false);
        addBox(-27.3, 4.12, -2.0, 0.18, 0.12, 0.18, blackMat, false);
        addBox(-27.3, 4.12, -2.0, 0.1, 0.06, 0.1, whiteMat, false);
        addBox(27.3, 4.12, 2.0, 0.18, 0.12, 0.18, blackMat, false);
        addBox(27.3, 4.12, 2.0, 0.1, 0.06, 0.1, whiteMat, false);
        addBox(14.6, 1.3, 2.0, 0.16, 0.55, 0.16, redMat, false);
        addBox(14.6, 1.56, 2.0, 0.08, 0.1, 0.08, blackMat, false);
        [-23, -13, -3, 7, 20].forEach(function (dx) { addBox(dx - 1.15, 1.3, -2.05, 0.12, 0.18, 0.04, whiteMat, false); });
        [-20, -9, -3.5, 7, 21.5].forEach(function (dx) { addBox(dx - 1.15, 1.3, 2.05, 0.12, 0.18, 0.04, whiteMat, false); });

        /* Classroom 101 extras */
        addDesk(-26.4, -16.0, 0, 0.9, 0.6, 0x9a6a3f, true);
        addGlobe(-26.4, 0.78, -16.0, 0.8);
        addTrashBin(-27.0, -3.2, 0x5a6270);
        addBox(-18.19, 1.25, -4.5, 0.14, 0.55, 0.16, redMat, false);
        addBox(-18.19, 1.52, -4.5, 0.07, 0.1, 0.08, blackMat, false);
        addBulletin(-20.2, 2.2, -2.33, 2.0, 1.0, Math.PI);
        addPoster(-27.86, 3.0, -7.5, 1.2, 0.8, Math.PI / 2, ['BOOKS', 'OPEN MINDS'], '#e7d9b8', '#3c2a1a');
        var cup101 = cylinder(0.07, 0.06, 0.16, 10, blueMat); cup101.position.set(-22.1, 0.86, -15.9); scene.add(cup101);
        for (var pc1 = 0; pc1 < 3; pc1++) { var pen1 = box(0.02, 0.22, 0.02, yellowMat); pen1.position.set(-22.1 + (pc1 - 1) * 0.035, 1.0, -15.9 + (pc1 - 1) * 0.02); pen1.rotation.z = (pc1 - 1) * 0.1; scene.add(pen1); }
        addBookStack(-24.0, 0.78, -16.1, [0x3c6eb3, 0xb33c3c]);

        /* Classroom 102 extras */
        addTrashBin(-17.0, -3.2, 0x5a6270);
        addBulletin(-10.0, 2.2, -2.33, 2.0, 1.0, Math.PI);
        addPoster(-17.86, 3.0, -8.0, 1.2, 0.8, Math.PI / 2, ['DREAM', 'BIG', 'WRITE'], '#e7d9b8', '#3c2a1a');
        addBox(-13.1, 0.86, -15.9, 0.14, 0.16, 0.14, blueMat, false);
        addBookStack(-14.6, 0.78, -16.0, [0x3ca36a, 0xc9a43a]);
        addClock(-9.4, 3.6, -17.84, 0);

        /* Science Lab extras */
        [-13.2, -9.8, -6.4].forEach(function (sz) {
            [-4.4, -3.0, -1.6].forEach(function (sx) {
                var base = cylinder(0.2, 0.2, 0.05, 10, metalMat); base.position.set(sx, 0.02, sz + 0.9); scene.add(base);
                var pole = cylinder(0.04, 0.04, 0.5, 8, metalMat); pole.position.set(sx, 0.28, sz + 0.9); scene.add(pole);
                var seat = cylinder(0.21, 0.21, 0.06, 12, blackMat); seat.position.set(sx, 0.56, sz + 0.9); scene.add(seat);
            });
        });
        var skel = new THREE.Group();
        var skelMat = standard(0xe9e7df, { roughness: 0.8 });
        var skelBase = cylinder(0.22, 0.26, 0.06, 12, metalMat); skelBase.position.y = 0.03; skel.add(skelBase);
        var skelPole = cylinder(0.03, 0.03, 1.2, 8, metalMat); skelPole.position.y = 0.62; skel.add(skelPole);
        var skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skelMat); skull.position.set(0, 1.72, 0); skull.scale.set(0.9, 1.05, 0.95); skel.add(skull);
        var jaw = box(0.14, 0.07, 0.1, skelMat); jaw.position.set(0, 1.58, 0.03); skel.add(jaw);
        var spine = box(0.06, 0.55, 0.06, skelMat); spine.position.set(0, 1.28, 0); skel.add(spine);
        for (var rb = 0; rb < 4; rb++) { var rib = box(0.26 - rb * 0.02, 0.03, 0.08, skelMat); rib.position.set(0, 1.48 - rb * 0.1, 0); skel.add(rib); }
        [-0.12, 0.12].forEach(function (armx) {
            var arm = cylinder(0.025, 0.025, 0.55, 6, skelMat); arm.position.set(armx, 1.28, 0); arm.rotation.z = armx > 0 ? 0.4 : -0.4; skel.add(arm);
        });
        skel.position.set(1.0, 0, -15.6); scene.add(skel);
        addCollider(0.5, 1.5, -16.1, -15.1);
        var pipe = cylinder(0.04, 0.04, 2.1, 8, metalMat); pipe.position.set(-7.3, 1.05, -15.4); scene.add(pipe);
        var showerHead = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 12), metalMat); showerHead.position.set(-7.0, 2.18, -15.4); showerHead.rotation.z = -Math.PI / 2; scene.add(showerHead);
        var showerHandle = box(0.04, 0.3, 0.04, redMat); showerHandle.position.set(-7.3, 1.4, -15.1); scene.add(showerHandle);
        addBox(1.66, 1.0, -15.0, 0.36, 1.8, 1.6, darkWood, true);
        addPlane(1.47, 1.1, -15.0, 1.4, 1.5, -Math.PI / 2, glassMat);
        for (var jar = 0; jar < 4; jar++) { var jl = cylinder(0.07, 0.07, 0.18, 8, standard(jar % 2 ? 0x7fc8e8 : 0xe0a040)); jl.position.set(1.45, 0.35 + jar * 0.34, -15.4 + (jar % 2) * 0.8); scene.add(jl); }
        addPoster(-7.86, 2.3, -4.8, 1.4, 0.9, Math.PI / 2, ['LAB RULES', 'GOGGLES ON'], '#f7e6a8', '#3a2b18');
        addBox(1.81, 1.25, -4.3, 0.14, 0.55, 0.16, redMat, false);
        addBox(1.81, 1.52, -4.3, 0.07, 0.1, 0.08, blackMat, false);

        /* Library extras */
        var bean1 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), standard(0x6a4a8a, { roughness: 0.95 })); bean1.scale.y = 0.55; bean1.position.set(10.6, 0.3, -15.8); scene.add(bean1);
        var bean2 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), standard(0xc06a3a, { roughness: 0.95 })); bean2.scale.y = 0.55; bean2.position.set(11.0, 0.3, -14.9); scene.add(bean2);
        addCollider(10.0, 11.2, -16.4, -15.2);
        addCollider(10.4, 11.6, -15.5, -14.3);
        addBox(9.5, 0.45, -5.2, 1.1, 0.12, 0.6, metalMat, true);
        addBox(9.5, 0.75, -5.2, 1.1, 0.08, 0.6, metalMat, false);
        [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]].forEach(function (cp) {
            var post = box(0.05, 0.9, 0.05, metalMat); post.position.set(9.5 + cp[0], 0.45, -5.2 + cp[1]); scene.add(post);
        });
        addBookStack(9.2, 0.55, -5.2, [0x3c6eb3, 0xb33c3c, 0x3ca36a]);
        addDesk(10.8, -4.0, 0, 0.8, 0.8, 0x8a5a32, true);
        addGlobe(10.8, 0.78, -4.0, 0.8);
        addBox(2.35, 0.55, -8.5, 0.35, 1.1, 1.8, darkWood, true);
        for (var mg = 0; mg < 3; mg++) addBox(2.55, 0.85, -8.9 + mg * 0.4, 0.02, 0.5, 0.3, standard([0xd94f4f, 0x3c6eb3, 0x3ca36a][mg]), false);
        addClock(11.86, 3.1, -7.0, -Math.PI / 2);
        addTrashBin(4.6, -4.9, 0x5a6270);

        /* Art Room extras */
        for (var ax2 = 0; ax2 < artXs.length; ax2++) for (var az2 = 0; az2 < artZs.length; az2++) {
            var txx = artXs[ax2], tzz = artZs[az2];
            var cupArt = cylinder(0.07, 0.06, 0.16, 10, standard(0x3c6eb3)); cupArt.position.set(txx + 0.2, 0.86, tzz - 0.2); scene.add(cupArt);
            for (var brx = 0; brx < 3; brx++) {
                var brush = box(0.02, 0.24, 0.02, woodMat); brush.position.set(txx + 0.2 + (brx - 1) * 0.035, 1.0, tzz - 0.2 + (brx - 1) * 0.02); brush.rotation.z = (brx - 1) * 0.12; scene.add(brush);
            }
        }
        var splatCols = [0xd94f4f, 0x3c6eb3, 0x3ca36a, 0xffd166, 0xc27ba0];
        for (var sp = 0; sp < 8; sp++) {
            var splat = new THREE.Mesh(new THREE.CircleGeometry(0.18 + (sp % 3) * 0.07, 10), standard(splatCols[sp % splatCols.length], { roughness: 0.85 }));
            splat.rotation.x = -Math.PI / 2; splat.position.set(14 + (sp * 2.3) % 12, 0.014, -15 + (sp * 1.7) % 11); scene.add(splat);
        }
        addBox(26.9, 0.9, -15.2, 0.5, 1.8, 1.8, darkWood, true);
        for (var sh = 0; sh < 3; sh++) addBox(26.6, 0.55 + sh * 0.45, -15.2, 0.08, 0.05, 1.6, woodMat, false);
        addBox(26.55, 0.85, -15.5, 0.06, 0.5, 0.8, standard(0xf3eee0), false);
        addBox(26.55, 1.3, -14.9, 0.06, 0.5, 0.8, standard(0xd94f4f), false);
        addBox(27.4, 0.35, -4.0, 0.8, 0.7, 0.9, standard(0xd94f4f), true);
        addBox(27.4, 0.35, -3.0, 0.8, 0.7, 0.9, standard(0x3c6eb3), true);
        addBox(27.4, 0.71, -4.0, 0.7, 0.06, 0.8, yellowMat, false);
        addBox(27.4, 0.71, -3.0, 0.7, 0.06, 0.8, yellowMat, false);
        addClock(27.86, 3.2, -9.5, -Math.PI / 2);
        addTrashBin(13.0, -3.4, 0x5a6270);

        /* Cafeteria extras */
        addBox(-27.5, 0.45, 8.5, 0.7, 0.9, 2.0, metalMat, true);
        addBox(-27.5, 0.93, 8.5, 0.75, 0.06, 2.1, whiteMat, false);
        addBox(-27.5, 1.0, 7.9, 0.4, 0.1, 0.35, redMat, false);
        addBox(-27.5, 1.0, 8.5, 0.4, 0.1, 0.35, yellowMat, false);
        addBox(-27.5, 1.0, 9.1, 0.4, 0.1, 0.35, whiteMat, false);
        addBox(-27.4, 0.55, 15.0, 0.7, 1.1, 1.1, metalMat, true);
        for (var tr = 0; tr < 4; tr++) addBox(-27.02, 0.35 + tr * 0.22, 15.0, 0.03, 0.03, 0.9, blackMat, false);
        addTrashBin(-26.4, 3.0, 0x5a6270);
        addTrashBin(-25.5, 3.0, 0x2f6b9e);
        addBox(-13.8, 1.46, 17.25, 0.5, 0.75, 0.4, metalMat, false);
        addBox(-13.8, 1.2, 17.0, 0.06, 0.08, 0.06, blackMat, false);
        addClock(-12.14, 3.0, 8.5, -Math.PI / 2);
        addPoster(-27.86, 2.4, 10.5, 1.6, 0.9, Math.PI / 2, ['EAT', 'DRINK', 'BE MERRY'], '#f7e6a8', '#3a2b18');

        /* Principal's Office extras */
        addCouch(-11.45, 5.8, Math.PI / 2, 0x355a63);
        addBox(-9.8, 0.28, 5.8, 1.2, 0.08, 0.6, woodMat, true);
        addBox(-10.3, 0.14, 5.6, 0.08, 0.28, 0.08, darkWood, false);
        addBox(-9.3, 0.14, 5.6, 0.08, 0.28, 0.08, darkWood, false);
        addBox(-10.3, 0.14, 6.0, 0.08, 0.28, 0.08, darkWood, false);
        addBox(-9.3, 0.14, 6.0, 0.08, 0.28, 0.08, darkWood, false);
        addBox(-9.4, 0.36, 5.8, 0.35, 0.04, 0.25, standard(0xd94f4f), false);
        addWaterCooler(-11.5, 12.6, Math.PI / 2);
        var flagPole = cylinder(0.025, 0.025, 2.0, 8, metalMat); flagPole.position.set(-11.3, 1.0, 16.2); scene.add(flagPole);
        var flagBase = cylinder(0.18, 0.22, 0.08, 10, darkWood); flagBase.position.set(-11.3, 0.04, 16.2); scene.add(flagBase);
        addBox(-10.85, 1.75, 16.2, 0.8, 0.5, 0.03, redMat, false);
        addBox(-10.85, 1.75, 16.18, 0.35, 0.25, 0.02, blueMat, false);
        addTableLamp(-10.0, 0.78, 14.2);
        addBox(-8.2, 0.82, 14.2, 0.22, 0.08, 0.16, blackMat, false);
        addBox(-9.0, 0.8, 13.45, 0.5, 0.1, 0.12, whiteMat, false);
        addBox(-9.6, 0.8, 13.8, 0.4, 0.03, 0.3, whiteMat, false);
        addPoster(-6.14, 2.4, 14.0, 1.2, 0.8, -Math.PI / 2, ['DIPLOMA'], '#f7e6a8', '#3a2b18');
        addTrashBin(-7.0, 16.5, 0x5a6270);

        /* Nurse's Office extras */
        var wc = new THREE.Group();
        var wcMat = standard(0x2f3a45, { metalness: 0.4, roughness: 0.5 });
        var wcSeat = box(0.55, 0.08, 0.55, standard(0x1f6f8f)); wcSeat.position.set(0, 0.55, 0); wc.add(wcSeat);
        var wcBack = box(0.55, 0.6, 0.08, standard(0x1f6f8f)); wcBack.position.set(0, 0.9, -0.25); wc.add(wcBack);
        [-0.32, 0.32].forEach(function (wx) { var wheel = cylinder(0.3, 0.3, 0.05, 18, wcMat); wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.35, -0.05); wc.add(wheel); });
        [[-0.2, 0.25], [0.2, 0.25]].forEach(function (fp) { var fw = cylinder(0.12, 0.12, 0.04, 12, wcMat); fw.rotation.z = Math.PI / 2; fw.position.set(fp[0], 0.14, fp[1]); wc.add(fw); });
        var handleL = box(0.04, 0.2, 0.04, wcMat); handleL.position.set(-0.28, 1.02, -0.28); wc.add(handleL);
        var handleR = box(0.04, 0.2, 0.04, wcMat); handleR.position.set(0.28, 1.02, -0.28); wc.add(handleR);
        wc.position.set(-2.0, 0, 12.0); wc.rotation.y = 0.35; scene.add(wc);
        addCollider(-2.5, -1.5, 11.5, 12.5);
        addBox(-2.0, 0.05, 7.0, 0.5, 0.1, 0.6, whiteMat, true);
        addBox(-2.0, 0.9, 6.72, 0.06, 1.7, 0.06, metalMat, false);
        addBox(-2.0, 1.8, 6.72, 0.4, 0.2, 0.06, whiteMat, false);
        addBox(-1.18, 1.25, 10, 0.06, 1.4, 0.9, whiteMat, false);
        addBox(-1.3, 0.55, 10, 0.28, 0.06, 0.9, whiteMat, false);
        addBox(-1.3, 1.95, 10, 0.28, 0.06, 0.9, whiteMat, false);
        addBox(-1.3, 1.25, 9.58, 0.28, 1.4, 0.06, whiteMat, false);
        addBox(-1.3, 1.25, 10.42, 0.28, 1.4, 0.06, whiteMat, false);
        addBox(-1.3, 1.25, 10, 0.28, 0.04, 0.84, whiteMat, false);
        addPlane(-1.44, 1.25, 10, 0.84, 1.34, -Math.PI / 2, glassMat);
        addCollider(-1.48, -1.12, 9.55, 10.45);
        for (var mb = 0; mb < 4; mb++) { var bottle = cylinder(0.07, 0.07, 0.2, 8, standard(mb % 2 ? 0x7fc8e8 : 0xe0a040)); bottle.position.set(-1.3, 0.72 + Math.floor(mb / 2) * 0.7, 9.78 + (mb % 2) * 0.44); scene.add(bottle); }
        addChair(-5.45, 8.0, -Math.PI / 2, 0x5b6f8a);
        addChair(-5.45, 9.2, -Math.PI / 2, 0x5b6f8a);
        addPoster(-5.86, 2.3, 10.2, 1.2, 0.8, Math.PI / 2, ['STAY', 'HYDRATED'], '#d9f0e8', '#245b4e');
        addTrashBin(-1.8, 4.0, 0x5a6270);

        /* Gym extras */
        var padMat = standard(0x2f4a6a, { roughness: 0.9 });
        addBox(-0.72, 1.2, 10, 0.18, 1.9, 8.0, padMat, true);
        addBox(14.72, 1.2, 10, 0.18, 1.9, 8.0, padMat, true);
        addPoster(-0.86, 3.3, 5.0, 3.8, 0.85, Math.PI / 2, ['WESPERA WILDCATS'], '#2f4057', '#ffd166');
        addPoster(14.86, 3.3, 5.0, 3.8, 0.85, -Math.PI / 2, ['STATE CHAMPS'], '#4a2f5c', '#ffffff');
        [[4, 13.2], [10, 13.2]].forEach(function (rp) {
            var rope = cylinder(0.03, 0.03, H - 1.3, 8, standard(0x8a6a3a, { roughness: 0.9 })); rope.position.set(rp[0], 1.3 + (H - 1.3) / 2, rp[1]); scene.add(rope);
            var knot1 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), standard(0x8a6a3a)); knot1.position.set(rp[0], 1.45, rp[1]); scene.add(knot1);
            var knot2 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), standard(0x8a6a3a)); knot2.position.set(rp[0], 1.85, rp[1]); scene.add(knot2);
        });
        addBench(11.2, 3.0, 2.4, 0);
        addWaterCooler(13.8, 3.0, 0);
        var coneMat = standard(0xe47a2f, { roughness: 0.7 });
        [[3, 6.5], [11, 6.5], [7, 13.6]].forEach(function (cp) {
            var cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 12), coneMat); cone.position.set(cp[0], 0.22, cp[1]); scene.add(cone);
            var cb = box(0.3, 0.04, 0.3, coneMat); cb.position.set(cp[0], 0.02, cp[1]); scene.add(cb);
        });
        addBox(1.0, 0.35, 3.0, 1.0, 0.7, 0.5, metalMat, true);
        var rackBall1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), orangeMat); rackBall1.position.set(0.8, 0.78, 3.0); scene.add(rackBall1);
        var rackBall2 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), standard(0x3c6eb3)); rackBall2.position.set(1.2, 0.78, 3.0); scene.add(rackBall2);

        /* Music Room extras */
        addGuitarOnWall(27.84, 2.2, 5.5, -Math.PI / 2, 0xd9a441);
        addGuitarOnWall(27.84, 2.2, 6.8, -Math.PI / 2, 0xb33c3c);
        var micBase = cylinder(0.25, 0.25, 0.05, 14, metalMat); micBase.position.set(21.5, 0.03, 7.5); scene.add(micBase);
        var micPole = cylinder(0.03, 0.03, 1.5, 8, metalMat); micPole.position.set(21.5, 0.78, 7.5); scene.add(micPole);
        var micArm = box(0.3, 0.03, 0.03, metalMat); micArm.position.set(21.5, 1.55, 7.5); micArm.rotation.z = 0.4; scene.add(micArm);
        var mic = cylinder(0.05, 0.07, 0.2, 10, blackMat); mic.position.set(21.2, 1.68, 7.5); mic.rotation.z = 1.2; scene.add(mic);
        var micBar = cylinder(0.035, 0.035, 0.1, 8, metalMat); micBar.position.set(21.14, 1.68, 7.5); micBar.rotation.z = 1.2; scene.add(micBar);
        addBox(27.55, 0.45, 4.2, 0.6, 0.9, 0.9, blackMat, true);
        var speaker1 = cylinder(0.16, 0.16, 0.05, 14, metalMat); speaker1.rotation.z = Math.PI / 2; speaker1.position.set(27.23, 0.58, 4.2); scene.add(speaker1);
        var speaker2 = cylinder(0.16, 0.16, 0.05, 14, metalMat); speaker2.rotation.z = Math.PI / 2; speaker2.position.set(27.23, 0.36, 4.2); scene.add(speaker2);
        addBox(15.35, 0.55, 6.0, 0.35, 1.1, 0.45, blackMat, true);
        addBox(15.35, 0.55, 7.2, 0.35, 1.1, 0.45, darkWood, true);
        addClock(21.5, 3.3, 17.86, Math.PI);
        addTrashBin(15.7, 16.8, 0x5a6270);

        /* More map detail */
        addWindowWall(-25.2, 3.45, -17.84, 1.6, 0.85, 0);
        addWindowWall(-20.8, 3.45, -17.84, 1.6, 0.85, 0);
        addWindowWall(-14.5, 3.45, -17.84, 1.6, 0.85, 0);
        addWindowWall(-11.5, 3.45, -17.84, 1.6, 0.85, 0);
        addWindowWall(-4.5, 3.45, -17.84, 1.6, 0.85, 0);
        addWindowWall(-1.5, 3.45, -17.84, 1.6, 0.85, 0);
        addWindowWall(5.7, 3.25, -17.84, 1.6, 0.75, 0);
        addWindowWall(8.1, 3.25, -17.84, 1.6, 0.75, 0);
        addWindowWall(16, 3.1, -17.84, 2.0, 1.0, 0);
        addWindowWall(20, 3.1, -17.84, 2.0, 1.0, 0);
        addWindowWall(24, 3.1, -17.84, 2.0, 1.0, 0);
        addWindowWall(-23, 3.65, 17.84, 2.4, 0.65, Math.PI);
        addWindowWall(-17, 3.65, 17.84, 2.4, 0.65, Math.PI);
        addWindowWall(-9, 3.65, 17.84, 2.0, 0.65, Math.PI);
        addWindowWall(-4.5, 3.5, 17.84, 1.4, 0.8, Math.PI);
        addWindowWall(4, 3.4, 17.84, 2.4, 0.9, Math.PI);
        addWindowWall(10, 3.4, 17.84, 2.4, 0.9, Math.PI);
        addWindowWall(18.5, 3.3, 17.84, 1.8, 0.9, Math.PI);
        addWindowWall(24.5, 3.3, 17.84, 1.8, 0.9, Math.PI);
        addPoster(-18.14, 2.2, -8.0, 2.0, 1.2, -Math.PI / 2, ['WORLD', 'MAP'], '#bfd8e8', '#24506b');
        addPoster(-17.86, 2.2, -4.5, 1.6, 1.0, Math.PI / 2, ['CLASS', 'RULES'], '#f7e6a8', '#3a2b18');
        addPoster(1.86, 2.2, -6.2, 1.2, 0.9, -Math.PI / 2, ['EYE WASH', 'FIRST AID'], '#e8f0f7', '#1b2f4a');
        addPoster(2.14, 2.6, -15.0, 1.2, 0.7, Math.PI / 2, ['QUIET', 'PLEASE'], '#e7d9b8', '#3c2a1a');
        addPoster(12.14, 3.0, -15.0, 1.2, 0.8, Math.PI / 2, ['CREATE', 'EVERY DAY'], '#f7e6a8', '#3a2b18');
        addPoster(-27.86, 2.5, 12.0, 1.4, 0.9, Math.PI / 2, ['BUS YOUR', 'TRAYS'], '#e8f0f7', '#24506b');
        addPoster(-11.86, 2.6, 7.5, 1.2, 0.8, Math.PI / 2, ['STUDENT', 'OF THE', 'MONTH'], '#f7e6a8', '#3a2b18');
        addPoster(-5.86, 2.4, 6.2, 1.1, 1.2, Math.PI / 2, ['E', 'F P', 'T O Z', 'LPED'], '#ffffff', '#111111');
        addPoster(-20.5, 2.55, -2.06, 1.4, 0.9, 0, ['CLASS OF', '2024'], '#e7d9b8', '#3c2a1a');
        addPoster(-15.5, 2.55, -2.06, 1.4, 0.9, 0, ['CLASS OF', '2025'], '#e7d9b8', '#3c2a1a');
        addPoster(14.3, 2.4, 2.06, 1.0, 0.8, Math.PI, ['GO', 'WILDCATS'], '#2f4057', '#ffd166');
        addPoster(-26.0, 2.5, 2.06, 1.6, 0.9, Math.PI, ['EVACUATION', 'ROUTE'], '#e8f0f7', '#1b2f4a');
        addBox(5.0, 0.4, -4.6, 0.6, 0.8, 0.6, darkWood, true);
        addBox(5.0, 0.81, -4.6, 0.36, 0.02, 0.36, blackMat, false);
        addBox(5.0, 0.65, -4.3, 0.3, 0.08, 0.02, metalMat, false);
        var bucketCols = [0xd94f4f, 0x3c6eb3, 0x3ca36a, 0xffd166];
        for (var bk = 0; bk < 4; bk++) {
            var bucket = cylinder(0.16, 0.13, 0.3, 12, standard(bucketCols[bk])); bucket.position.set(27.35, 0.15, -6.0 - bk * 0.45); scene.add(bucket);
            var paintTop = cylinder(0.14, 0.14, 0.02, 12, standard(bucketCols[bk])); paintTop.position.set(27.35, 0.31, -6.0 - bk * 0.45); scene.add(paintTop);
        }
        addCollider(27.1, 27.6, -7.5, -5.7);
        addBox(19.0, 0.68, 16.2, 1.5, 0.12, 0.4, blackMat, true);
        addBox(19.0, 0.75, 16.2, 1.4, 0.04, 0.28, whiteMat, false);
        for (var kb = 0; kb < 10; kb++) addBox(18.42 + kb * 0.128, 0.78, 16.12, 0.04, 0.02, 0.16, blackMat, false);
        var kbLeg1 = box(0.06, 0.62, 0.06, metalMat); kbLeg1.position.set(18.45, 0.31, 16.2); scene.add(kbLeg1);
        var kbLeg2 = box(0.06, 0.62, 0.06, metalMat); kbLeg2.position.set(19.55, 0.31, 16.2); scene.add(kbLeg2);
        var courtLogo = canvasTexture(256, 256, function (g, cw, ch) {
            g.strokeStyle = '#f2f2e8'; g.lineWidth = 10;
            g.beginPath(); g.arc(cw / 2, ch / 2, 92, 0, Math.PI * 2); g.stroke();
            g.fillStyle = '#f2f2e8'; g.font = 'bold 130px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText('W', cw / 2, ch / 2 + 8);
        });
        var logo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: courtLogo, transparent: true, opacity: 0.55, depthWrite: false }));
        logo.rotation.x = -Math.PI / 2; logo.position.set(7, 0.028, 10); scene.add(logo);
        addGlobe(-10.1, 0.32, 5.65, 0.45);
        addBox(-2.3, 0.8, 14.8, 0.3, 0.1, 0.22, whiteMat, false);
        addBox(-1.7, 0.8, 14.8, 0.2, 0.06, 0.28, yellowMat, false);
        addBox(-13.25, 1.15, 17.25, 0.4, 0.22, 0.3, blackMat, false);
        addBox(-13.25, 1.28, 17.25, 0.25, 0.12, 0.05, whiteMat, false);
        addBox(-26.85, 1.11, 17.25, 0.3, 0.06, 0.5, metalMat, false);
        addBox(-26.85, 1.17, 17.25, 0.3, 0.06, 0.5, metalMat, false);

        /* ---------- Outside ---------- */
        var grassMat = standard(0x3f6b3a, { roughness: 0.95 });
        var asphaltMat = standard(0x2a2d33, { roughness: 0.95 });
        var concreteMat = standard(0xc9c6bc, { roughness: 0.85 });
        var curbMat = standard(0x9b988f, { roughness: 0.8 });
        var fenceMat = standard(0x7a5a3a, { roughness: 0.8 });
        var waterMat = new THREE.MeshStandardMaterial({ color: 0x2f6f9e, transparent: true, opacity: 0.72, roughness: 0.15, metalness: 0.1 });
        addBox(41.5, 0.03, 0, 27, 0.06, 60, grassMat, false);
        addBox(31, 0.04, 0, 6, 0.06, 12, concreteMat, false);
        addBox(44.5, 0.04, 0, 21, 0.06, 24, asphaltMat, false);
        addBox(44.5, 0.04, -27, 21, 0.06, 6, asphaltMat, false);
        for (var plx = 34; plx <= 55; plx += 3.5) addBox(plx, 0.07, 0, 0.06, 0.02, 24, whiteMat, false);
        addBox(44.5, 0.07, 0, 21, 0.02, 0.06, whiteMat, false);
        addBox(44.5, 0.07, -27, 21, 0.02, 0.06, whiteMat, false);
        for (var rl = -12; rl <= 12; rl += 3) {
            addBox(28.4, 0.12, rl, 0.6, 0.24, 0.12, curbMat, false);
            addBox(55, 0.12, rl, 0.12, 0.24, 0.6, curbMat, false);
        }
        function addTree(x, z, s) {
            s = s || 1;
            var trunk = cylinder(0.12 * s, 0.16 * s, 1.6 * s, 8, woodMat); trunk.position.set(x, 0.8 * s, z); scene.add(trunk);
            var foliage = new THREE.Mesh(new THREE.SphereGeometry(1.1 * s, 10, 8), standard(0x2f6b44, { roughness: 0.9 })); foliage.position.set(x, 2.3 * s, z); scene.add(foliage);
            var foliage2 = new THREE.Mesh(new THREE.SphereGeometry(0.8 * s, 9, 7), standard(0x3a7a46, { roughness: 0.9 })); foliage2.position.set(x + 0.5 * s, 2.0 * s, z + 0.3 * s); scene.add(foliage2);
            addCollider(x - 0.25 * s, x + 0.25 * s, z - 0.25 * s, z + 0.25 * s);
        }
        function addBenchOut(x, z, rot) {
            var g = new THREE.Group();
            var seat = box(1.6, 0.08, 0.45, woodMat); seat.position.y = 0.45; g.add(seat);
            var back = box(1.6, 0.6, 0.08, woodMat); back.position.set(0, 0.8, 0.18); g.add(back);
            [[-0.7, -0.15], [0.7, -0.15], [-0.7, 0.15], [0.7, 0.15]].forEach(function (p) {
                var leg = box(0.06, 0.45, 0.06, metalMat); leg.position.set(p[0], 0.22, p[1]); g.add(leg);
            });
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, 1.6, 0.45, rot);
        }
        function addLamp(x, z) {
            var pole = cylinder(0.06, 0.06, 3.2, 8, metalMat); pole.position.set(x, 1.6, z); scene.add(pole);
            var arm = box(0.5, 0.06, 0.06, metalMat); arm.position.set(x + 0.2, 3.15, z); scene.add(arm);
            var head = box(0.35, 0.12, 0.2, metalMat); head.position.set(x + 0.45, 3.1, z); scene.add(head);
            var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), standard(0xfff3dc, { emissive: 0xfff3dc, emissiveIntensity: 1.2 })); bulb.position.set(x + 0.45, 3.08, z); scene.add(bulb);
            var light = new THREE.PointLight(0xfff3dc, 0.7, 14); light.position.set(x + 0.45, 3.0, z); scene.add(light);
            addCollider(x - 0.1, x + 0.1, z - 0.1, z + 0.1);
        }
        function addCar(x, z, rot, bodyColor) {
            var g = new THREE.Group();
            var body = box(1.8, 0.7, 3.6, standard(bodyColor || 0x3c6eb3, { roughness: 0.6, metalness: 0.2 })); body.position.y = 0.55; g.add(body);
            var cabin = box(1.4, 0.5, 1.8, standard(0xa9dfe9, { transparent: true, opacity: 0.62, roughness: 0.2 })); cabin.position.set(0, 1.05, -0.2); g.add(cabin);
            var hood = box(1.7, 0.12, 1.0, standard(bodyColor || 0x3c6eb3)); hood.position.set(0, 0.95, -1.3); g.add(hood);
            [[-0.75, -1.2], [0.75, -1.2], [-0.75, 1.2], [0.75, 1.2]].forEach(function (w) {
                var wheel = cylinder(0.28, 0.28, 0.22, 10, blackMat); wheel.rotation.z = Math.PI / 2; wheel.position.set(w[0], 0.28, w[1]); g.add(wheel);
            });
            var lightF = box(1.5, 0.08, 0.06, standard(0xfff3dc, { emissive: 0xfff3dc, emissiveIntensity: 0.8 })); lightF.position.set(0, 0.45, -1.82); g.add(lightF);
            g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
            addColliderRect(x, z, 1.8, 3.6, rot);
        }
        function addFlowerBed(x, z, w, d) {
            addBox(x, 0.12, z, w, 0.24, d, standard(0x5a3c22, { roughness: 0.9 }), false);
            var cols = [0xd94f4f, 0xffd166, 0xffffff, 0xc27ba0, 0x6fa8dc];
            for (var fi = 0; fi < 8; fi++) {
                var fx = x - w / 2 + 0.4 + (fi % 4) * (w - 0.8) / 3;
                var fz = z - d / 2 + 0.4 + Math.floor(fi / 4) * (d - 0.8) / 2;
                var stem = cylinder(0.02, 0.02, 0.35, 6, greenMat); stem.position.set(fx, 0.35, fz); scene.add(stem);
                var bloom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), standard(cols[fi % cols.length])); bloom.position.set(fx, 0.55, fz); scene.add(bloom);
            }
        }
        /* Parking lot */
        var carColors = [0x3c6eb3, 0xd94f4f, 0x3ca36a, 0x8a4db3, 0xd06b2f, 0x2f5f9e, 0xb33c3c, 0x5a6270, 0xe0a040, 0x1b1d21];
        for (var ci = 0; ci < 10; ci++) {
            var cx = 36 + (ci % 5) * 3.6;
            var cz = (ci < 5 ? -7.5 : 7.5) + (ci % 2) * 0.5;
            addCar(cx, cz, 0, carColors[ci]);
        }
        addLamp(36, -13); addLamp(43, -13); addLamp(50, -13);
        addLamp(36, 13); addLamp(43, 13); addLamp(50, 13);
        addBox(44.5, 0.35, -14.6, 4.0, 0.7, 0.12, whiteMat, false);
        addPoster(44.5, 0.55, -14.6, 3.6, 0.5, Math.PI, ['PARKING'], '#2f4057', '#ffffff');
        addBox(30, 0.35, 0, 0.12, 0.7, 1.6, redMat, false);
        addBox(30, 0.55, 0, 0.08, 0.4, 0.08, whiteMat, false);
        /* Park north */
        addTree(32, 16, 1.0); addTree(38, 18, 1.1); addTree(44, 15, 0.9); addTree(50, 19, 1.0);
        addTree(34, 24, 1.0); addTree(40, 26, 1.1); addTree(46, 23, 0.95); addTree(52, 27, 1.0);
        addBenchOut(36, 20, 0); addBenchOut(46, 21, 0.2); addBenchOut(42, 28, Math.PI);
        addFlowerBed(33, 18, 2.4, 1.2); addFlowerBed(48, 25, 2.6, 1.4);
        addLamp(34, 16); addLamp(42, 22); addLamp(50, 26);
        var pond = new THREE.Mesh(new THREE.CircleGeometry(3.6, 24), waterMat); pond.rotation.x = -Math.PI / 2; pond.position.set(48, 0.03, 20); scene.add(pond);
        for (var ri = 0; ri < 10; ri++) {
            var rock = new THREE.Mesh(new THREE.SphereGeometry(0.25 + (ri % 3) * 0.1, 8, 6), standard(0x8a8a84, { roughness: 0.9 }));
            var ra = ri / 10 * Math.PI * 2; rock.position.set(48 + Math.cos(ra) * 3.9, 0.18, 20 + Math.sin(ra) * 3.9); scene.add(rock);
        }
        for (var li = 0; li < 6; li++) {
            var lily = new THREE.Mesh(new THREE.CircleGeometry(0.35, 10), standard(0x3ca36a, { roughness: 0.8 })); lily.rotation.x = -Math.PI / 2; lily.position.set(48 + (li - 3) * 0.7, 0.04, 20 + (li % 2) * 0.9 - 0.4); scene.add(lily);
        }
        addCollider(44.4, 51.6, 16.4, 23.6);
        var fountainBase = cylinder(1.2, 1.4, 0.3, 16, concreteMat); fountainBase.position.set(38, 0.15, 14); scene.add(fountainBase);
        var fountainWater = new THREE.Mesh(new THREE.CircleGeometry(1.0, 18), waterMat); fountainWater.rotation.x = -Math.PI / 2; fountainWater.position.set(38, 0.32, 14); scene.add(fountainWater);
        var fountainJet = cylinder(0.05, 0.08, 1.2, 8, standard(0x9fdcff, { transparent: true, opacity: 0.7 })); fountainJet.position.set(38, 0.9, 14); scene.add(fountainJet);
        addCollider(36.6, 39.4, 12.6, 15.4);
        /* Park south */
        addTree(32, -16, 1.0); addTree(38, -18, 1.05); addTree(44, -15, 0.9); addTree(50, -19, 1.0);
        addTree(34, -24, 1.0); addTree(40, -26, 1.1); addTree(46, -23, 0.95); addTree(52, -27, 1.0);
        addBenchOut(36, -20, 0); addBenchOut(46, -21, 0.1); addBenchOut(42, -28, Math.PI);
        addFlowerBed(33, -18, 2.4, 1.2); addFlowerBed(48, -25, 2.6, 1.4);
        addLamp(34, -16); addLamp(42, -22); addLamp(50, -26);
        /* Playground */
        addBox(40, 0.04, -14, 8, 0.08, 6, standard(0xe0c08a, { roughness: 0.9 }), false);
        addBox(37, 0.35, -14, 0.12, 0.7, 3.0, metalMat, true);
        var slideTop = box(0.9, 0.1, 0.9, standard(0xffd166)); slideTop.position.set(37, 0.75, -14.5); slideTop.rotation.x = -0.15; scene.add(slideTop);
        var slideRamp = box(0.9, 0.1, 2.6, standard(0xffd166)); slideRamp.position.set(37, 0.45, -12.8); slideRamp.rotation.x = -0.7; scene.add(slideRamp);
        addBox(43, 0.45, -14, 0.15, 0.9, 0.15, metalMat, true);
        var see = box(3.0, 0.12, 0.35, standard(0xd94f4f)); see.position.set(43, 0.55, -14); see.rotation.z = 0.08; scene.add(see);
        addBox(43, 0.3, -14, 0.15, 0.6, 0.15, metalMat, true);
        /* Fences */
        for (var fx = 28; fx <= 55; fx += 2) {
            addBox(fx, 0.6, 30, 1.9, 1.2, 0.08, fenceMat, true);
            addBox(fx, 0.6, -30, 1.9, 1.2, 0.08, fenceMat, true);
        }
        for (var fz = -30; fz <= 30; fz += 2) {
            addBox(55, 0.6, fz, 0.08, 1.2, 1.9, fenceMat, true);
        }
        addBox(28, 0.6, 30, 0.08, 1.2, 1.9, fenceMat, true);
        addBox(28, 0.6, -30, 0.08, 1.2, 1.9, fenceMat, true);
        /* Outside lights */
        addLamp(30, 0); addLamp(30, 6); addLamp(30, -6);

        /* ---------- First-person go-kart ---------- */
        var px = 0, pz = 0.2, heading = Math.PI / 2, moveHeading = Math.PI / 2;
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
        var hbMount = box(0.1, 0.08, 0.14, metalMat); handbrake.add(hbMount);
        var hbLever = box(0.04, 0.32, 0.04, metalMat); hbLever.position.set(0, 0.16, 0); handbrake.add(hbLever);
        var hbHandle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), standard(0x111318, { roughness: 0.7 })); hbHandle.position.set(0, 0.32, 0); handbrake.add(hbHandle);
        handbrake.position.set(0.32, 0.48, 0.38); handbrake.rotation.x = 0.6; kart.add(handbrake);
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
            if (x < -28.5) return false;
            if (x > 55 - 0.55) return false;
            if (x <= 28) {
                if (z < -18 + 0.55 || z > 18 - 0.55) return false;
            } else {
                if (z < -30 + 0.55 || z > 30 - 0.55) return false;
            }
            for (var i = 0; i < colliders.length; i++) {
                var c = colliders[i];
                if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
            }
            return true;
        }
        function roomAt(x, z) {
            if (z > -2.2 && z < 2.2) return 'HALLWAY';
            if (x > 28) {
                if (Math.abs(z) > 12) return 'PARK';
                if (x > 34) return 'PARKING LOT';
                return 'OUTSIDE';
            }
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
            var hbAngle = spaceDown ? -0.8 : 0.6;
            handbrake.rotation.x += (hbAngle - handbrake.rotation.x) * Math.min(1, dt * 12);
            var rTargetX = spaceDown ? 0.32 : 0.18;
            var rTargetY = spaceDown ? 0.82 : 0.72;
            var rTargetZ = spaceDown ? 0.38 : -0.44;
            rightHand.position.x += (rTargetX - rightHand.position.x) * Math.min(1, dt * 12);
            rightHand.position.y += (rTargetY - rightHand.position.y) * Math.min(1, dt * 12);
            rightHand.position.z += (rTargetZ - rightHand.position.z) * Math.min(1, dt * 12);
            var rRot = spaceDown ? -1.0 : -0.55;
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
            getState: function () { return { x: px, z: pz, heading: heading, speed: speed, drifting: drifting, room: roomAt(px, pz), school: true, kart: true }; }
        };
    }

    global.NV3School = { create: createSchool };
})(window);
