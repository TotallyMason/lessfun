/* ============================================================
   Boeing Landing — 3D rewrite (Three.js)
   ============================================================ */
(function () {
    'use strict';

    var G = 9.81, MASS = 64000, WING_AREA = 124, RHO = 1.225, MAX_THRUST = 214000;
    var PITCH_INERTIA = 6.5e6, GS_ANGLE = 3 * Math.PI / 180;

    var canvas = null, stage = null, renderer = null, scene = null, camera = null;
    var aircraft = null, runway = null, resizeObs = null, raf = 0, running = false, lastFrame = 0;
    var THREE = null, threeLoading = null;
    var sim = {}, overlayShown = false, toastTimer = 0;

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function smooth(c, t, r, dt) { return c + (t - c) * Math.min(1, r * dt); }
    function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }

    function loadThree() {
        if (THREE) return Promise.resolve(THREE);
        if (threeLoading) return threeLoading;
        threeLoading = new Promise(function (resolve, reject) {
            if (window.THREE) { THREE = window.THREE; resolve(THREE); return; }
            var s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
            s.onload = function () { THREE = window.THREE; resolve(THREE); };
            s.onerror = function () { reject(new Error('three load failed')); };
            document.head.appendChild(s);
        });
        return threeLoading;
    }

    function reset() {
        sim = {
            t: 0, x: -420, y: 28, vx: 73, vy: -2.2, pitch: 0.08, pitchRate: 0,
            throttle: 0.24, throttleTarget: 0.24, flaps: 30, flapsTarget: 30,
            gear: 1, gearTarget: 1, gearAnim: 1, brakes: false, spoilers: 0,
            onGround: false, takeoffArmed: true, airGrace: 0, keys: { up: false, down: false, slow: false, fast: false, brake: false },
            landed: false, touchdownFpm: 0, score: 0
        };
    }

    function updatePhysics(dt) {
        var s = sim;
        s.throttle = smooth(s.throttle, s.throttleTarget, 4, dt);
        s.flaps = smooth(s.flaps, s.flapsTarget, 2, dt);
        s.gearAnim = smooth(s.gearAnim, s.gearTarget, 3, dt);
        var rho = RHO, v = Math.max(1, Math.hypot(s.vx, s.vy));
        var cl = 0.2 + (s.flaps / 40) * 0.8;
        var lift = 0.5 * rho * v * v * WING_AREA * cl;
        var drag = 0.5 * rho * v * v * WING_AREA * (0.02 + (s.flaps / 40) * 0.05);
        var thrust = s.throttle * MAX_THRUST;
        var weight = MASS * G;
        var fx = thrust - drag * (s.vx / v);
        var fy = lift - weight - drag * (s.vy / v);
        s.vx += (fx / MASS) * dt;
        s.vy += (fy / MASS) * dt;
        s.pitchRate += (s.keys.up ? -0.6 : (s.keys.down ? 0.6 : 0)) * dt;
        s.pitchRate *= 0.9;
        s.pitch += s.pitchRate * dt;
        s.pitch = clamp(s.pitch, -0.35, 0.35);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.y <= 1 && !s.onGround) {
            s.onGround = true;
            s.touchdownFpm = Math.abs(s.vy) * 60 * 3.28084;
            s.score = Math.max(0, 1000 - Math.abs(s.touchdownFpm - 120));
        }
        if (s.onGround) {
            s.vy = 0;
            s.y = 1;
            if (s.brakes) s.vx *= 0.98;
            if (s.vx < 2 && s.throttle > 0.3) { s.onGround = false; s.takeoffArmed = true; }
        }
        s.t += dt;
        // update HUD
        var ias = document.getElementById('lsimIas'); if (ias) ias.textContent = round(s.vx * 1.94384, 0);
        var alt = document.getElementById('lsimAlt'); if (alt) alt.textContent = round(s.y * 3.28084, 0);
        var vs = document.getElementById('lsimVs'); if (vs) vs.textContent = round(s.vy * 60 * 3.28084, 0);
        var pitch = document.getElementById('lsimPitch'); if (pitch) pitch.textContent = round(s.pitch * 57.2958, 1);
        var thr = document.getElementById('lsimThrVal'); if (thr) thr.textContent = round(s.throttle * 100, 0) + '%';
        var flap = document.getElementById('lsimFlapVal'); if (flap) flap.textContent = round(s.flaps, 0) + '°';
        var gear = document.getElementById('lsimGearVal'); if (gear) gear.textContent = s.gearAnim > 0.5 ? 'DOWN' : 'UP';
        var brake = document.getElementById('lsimBrakeVal'); if (brake) brake.textContent = s.brakes ? 'ON' : 'OFF';
        var tfpm = document.getElementById('lsimTouchFpm'); if (tfpm) tfpm.textContent = s.touchdownFpm ? round(s.touchdownFpm, 0) + ' fpm' : '—';
        var sc = document.getElementById('lsimScore'); if (sc) sc.textContent = round(s.score, 0);
    }

    function buildScene() {
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x87ceeb);
        camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 5000);
        camera.position.set(0, 8, -20);
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
        renderer.shadowMap.enabled = true;
        var sun = new THREE.DirectionalLight(0xffffff, 1.2);
        sun.position.set(50, 100, 50);
        sun.castShadow = true;
        scene.add(sun);
        scene.add(new THREE.AmbientLight(0x404040, 0.6));
        // runway
        var rGeo = new THREE.PlaneGeometry(2000, 60);
        var rMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
        runway = new THREE.Mesh(rGeo, rMat);
        runway.rotation.x = -Math.PI / 2;
        runway.receiveShadow = true;
        scene.add(runway);
        // aircraft (simple)
        var fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 20, 12), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
        fuse.rotation.z = Math.PI / 2;
        aircraft = new THREE.Group();
        aircraft.add(fuse);
        var wing = new THREE.Mesh(new THREE.BoxGeometry(2, 0.3, 30), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
        aircraft.add(wing);
        var tail = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 0.3), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
        tail.position.set(-8, 2, 0);
        aircraft.add(tail);
        aircraft.castShadow = true;
        scene.add(aircraft);
    }

    function frame(ts) {
        if (!running) return;
        if (!lastFrame) lastFrame = ts;
        var dt = Math.min(0.05, (ts - lastFrame) / 1000);
        lastFrame = ts;
        updatePhysics(dt);
        if (aircraft) {
            aircraft.position.set(sim.x * 0.5, sim.y * 0.5 + 2, 0);
            aircraft.rotation.z = sim.pitch;
        }
        if (camera) {
            camera.position.set(sim.x * 0.5 - 30, sim.y * 0.5 + 12, 20);
            camera.lookAt(sim.x * 0.5, sim.y * 0.5, 0);
        }
        if (renderer && scene && camera) renderer.render(scene, camera);
        raf = requestAnimationFrame(frame);
    }

    function open() {
        if (window.Games3D) window.Games3D.stop();
        if (typeof dgDestroy === 'function') dgDestroy();
        if (typeof luckyCleanup === 'function') luckyCleanup();
        if (typeof landingCleanup === 'function') landingCleanup();
        currentGameId = 13;
        if (typeof trackRecentGame === 'function') trackRecentGame(13);
        document.getElementById('modalGameTitle').textContent = 'Boeing Landing 3D';
        var body = document.getElementById('modalGameBody');
        body.innerHTML = '<div class="lsim-wrap"><div class="lsim-stage" id="lsimStage"><canvas id="lsimCanvas" class="lsim-canvas"></canvas><div class="lsim-vignette"></div></div></div>';
        document.getElementById('gameModal').style.display = 'flex';
        canvas = document.getElementById('lsimCanvas');
        stage = document.getElementById('lsimStage');
        if (stage) {
            canvas.width = stage.clientWidth * (window.devicePixelRatio || 1);
            canvas.height = stage.clientHeight * (window.devicePixelRatio || 1);
            canvas.style.width = stage.clientWidth + 'px';
            canvas.style.height = stage.clientHeight + 'px';
        }
        loadThree().then(function () {
            buildScene();
            reset();
            running = true;
            lastFrame = 0;
            raf = requestAnimationFrame(frame);
        }).catch(function (e) { console.error(e); });
    }

    function landingCleanup3d() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (renderer) { try { renderer.dispose(); } catch (e) {} renderer = null; }
        scene = null; camera = null; aircraft = null; runway = null; canvas = null; stage = null;
    }

    window.landingHold = function (name, on) {
        if (!sim.keys) return;
        if (name === 'up') sim.keys.up = on;
        else if (name === 'down') sim.keys.down = on;
        else if (name === 'slow') sim.keys.slow = on;
        else if (name === 'fast') sim.keys.fast = on;
        else if (name === 'brake') sim.brakes = on;
    };
    window.landingFlaps = function () { sim.flapsTarget = sim.flapsTarget === 30 ? 0 : 30; };
    window.landingGear = function () { sim.gearTarget = sim.gearTarget > 0.5 ? 0 : 1; };
    window.landingRestart = function () { reset(); running = true; lastFrame = 0; };
    window.landingCleanup = landingCleanup3d;
    window.openLandingSim = open;
})();
