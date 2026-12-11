/* Trailhead: first-person valley prototype.
   Walk the valley, watch the day turn to night. No game loop yet beyond walking. */
(function () {
    'use strict';

    var DAY_SECONDS = 240;   // real seconds for one full day
    var START_TIME = 0.3;    // 0..1, where the day starts (0.3 ≈ mid-morning)
    var WORLD = 400;         // terrain size in world units
    var SEGMENTS = 128;
    var EYE_HEIGHT = 1.7;
    var WALK = 5;
    var RUN = 9;
    var JUMP_SPEED = 5.5;
    var GRAVITY = 14;

    function terrainHeight(x, z) {
        return 16 * Math.sin(x * 0.018) * Math.cos(z * 0.022)
            + 7 * Math.sin(x * 0.047 + z * 0.031)
            + 3 * Math.cos(z * 0.11 + x * 0.05)
            + (x * x + z * z) * 0.00014;
    }

    var container = document.getElementById('scene');
    var clockEl = document.getElementById('clock');
    var posEl = document.getElementById('pos');
    var hintEl = document.getElementById('hint');

    var renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var skyDay = new THREE.Color('#9cc9f0');
    var skyNight = new THREE.Color('#0b1026');
    var skyDusk = new THREE.Color('#e88f5c');
    var sky = new THREE.Color();
    scene.background = sky;
    scene.fog = new THREE.Fog(sky.clone(), 60, 260);

    var camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 800);

    var hemi = new THREE.HemisphereLight(0xffffff, 0x3a4a2a, 0.6);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xffffff, 1);
    scene.add(sun);

    // Terrain with height-based colour: grass, rock and snow caps.
    var geo = new THREE.PlaneGeometry(WORLD, WORLD, SEGMENTS, SEGMENTS);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var grass = new THREE.Color('#4f7a3a');
    var rock = new THREE.Color('#7a6e62');
    var snow = new THREE.Color('#e9eef2');
    var tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i);
        var z = pos.getZ(i);
        var y = terrainHeight(x, z);
        pos.setY(i, y);
        if (y > 22) tmp.copy(snow);
        else if (y > 9) tmp.copy(rock).lerp(grass, 0.3);
        else tmp.copy(grass);
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    var ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    scene.add(ground);

    // Simple trees on low, gentle ground.
    var trunkMat = new THREE.MeshLambertMaterial({ color: '#5a4030' });
    var leafMat = new THREE.MeshLambertMaterial({ color: '#2f5a2a' });
    var seed = 7;
    function rand() {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    }
    var placed = 0;
    var attempts = 0;
    while (placed < 220 && attempts < 4000) {
        attempts++;
        var tx = (rand() - 0.5) * WORLD * 0.9;
        var tz = (rand() - 0.5) * WORLD * 0.9;
        var ty = terrainHeight(tx, tz);
        if (ty > 12 || ty < -4 || rand() < 0.35) continue;
        var tree = new THREE.Group();
        var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2, 6), trunkMat);
        trunk.position.y = 1;
        var crown = new THREE.Mesh(new THREE.ConeGeometry(1.6 + rand(), 4 + rand() * 2, 7), leafMat);
        crown.position.y = 4;
        tree.add(trunk);
        tree.add(crown);
        tree.position.set(tx, ty, tz);
        scene.add(tree);
        placed++;
    }

    // Player state.
    var player = { x: 0, z: 8, yaw: 0, pitch: 0, lift: 0, vy: 0, onGround: true };
    var keys = {};
    var locked = false;

    window.addEventListener('keydown', function (e) {
        keys[e.code] = true;
        if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });

    renderer.domElement.addEventListener('click', function () {
        renderer.domElement.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', function () {
        locked = document.pointerLockElement === renderer.domElement;
        hintEl.classList.toggle('is-hidden', locked);
    });
    document.addEventListener('mousemove', function (e) {
        if (!locked) return;
        player.yaw -= e.movementX * 0.0022;
        player.pitch -= e.movementY * 0.0022;
        var limit = Math.PI / 2 - 0.05;
        player.pitch = Math.max(-limit, Math.min(limit, player.pitch));
    });
    hintEl.addEventListener('click', function () {
        renderer.domElement.requestPointerLock();
    });

    window.addEventListener('resize', function () {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Day-night cycle: moves the sun, tints the sky and lights.
    function updateDayNight(elapsed) {
        var t = (START_TIME + elapsed / DAY_SECONDS) % 1;
        var angle = t * Math.PI * 2 - Math.PI / 2; // 0.25 = noon, 0.75 = midnight
        var height = Math.sin(angle);             // -1..1
        sun.position.set(Math.cos(angle) * 200, height * 200, 60);
        sun.intensity = Math.max(0, height) * 1.1;
        hemi.intensity = 0.15 + Math.max(0, height) * 0.5;

        if (height > 0.25) sky.copy(skyDay);
        else if (height > -0.1) sky.copy(skyDusk).lerp(skyDay, (height + 0.1) / 0.35);
        else sky.copy(skyNight).lerp(skyDusk, Math.max(0, (height + 0.4) / 0.3));
        scene.fog.color.copy(sky);

        var mins = Math.floor(t * 24 * 60);
        var hh = Math.floor(mins / 60);
        var mm = mins % 60;
        clockEl.textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    }

    function updatePlayer(dt) {
        var forward = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
        var strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
        if (forward || strafe) {
            var speed = (keys.ShiftLeft || keys.ShiftRight ? RUN : WALK) * dt;
            var len = Math.sqrt(forward * forward + strafe * strafe);
            var fx = -Math.sin(player.yaw);
            var fz = -Math.cos(player.yaw);
            var rx = Math.cos(player.yaw);
            var rz = -Math.sin(player.yaw);
            player.x += ((fx * forward) + (rx * strafe)) / len * speed;
            player.z += ((fz * forward) + (rz * strafe)) / len * speed;
            var half = WORLD / 2 - 2;
            player.x = Math.max(-half, Math.min(half, player.x));
            player.z = Math.max(-half, Math.min(half, player.z));
        }
        var groundY = terrainHeight(player.x, player.z);
        if (keys.Space && player.onGround) {
            player.vy = JUMP_SPEED;
            player.onGround = false;
        }
        if (!player.onGround) {
            player.vy -= GRAVITY * dt;
            player.lift += player.vy * dt;
            if (player.lift <= 0) {
                player.lift = 0;
                player.vy = 0;
                player.onGround = true;
            }
        }
        camera.position.set(player.x, groundY + player.lift + EYE_HEIGHT, player.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = player.yaw;
        camera.rotation.x = player.pitch;
        posEl.textContent = 'x ' + Math.round(player.x) + ' · z ' + Math.round(player.z) + ' · alt ' + Math.round(groundY) + ' m';
    }

    var elapsed = 0;
    var last = performance.now();
    function frame(now) {
        var dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        elapsed += dt;
        updatePlayer(dt);
        updateDayNight(elapsed);
        renderer.render(scene, camera);
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
