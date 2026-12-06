/* ============================================================
   Boeing Landing — 3D (Three.js), full HUD + mobile controls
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
        if (window.LFGPU) {
            // WebGPU-capable three build when navigator.gpu exists, legacy UMD otherwise.
            threeLoading = window.LFGPU.loadThree('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js')
                .then(function (t) { THREE = t; return THREE; });
            return threeLoading;
        }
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
            landed: false, touchdownFpm: 0, score: 0, touchFpmShown: false
        };
        overlayShown = false;
        var ov = document.getElementById('lsimOverlay'); if (ov) ov.style.display = 'none';
    }

    function updatePhysics(dt) {
        var s = sim;
        s.throttle = smooth(s.throttle, s.throttleTarget, 4, dt);
        s.flaps = smooth(s.flaps, s.flapsTarget, 2, dt);
        s.gearAnim = smooth(s.gearAnim, s.gearTarget, 3, dt);
        var v = Math.max(1, Math.hypot(s.vx, s.vy));
        var cl = 0.2 + (s.flaps / 40) * 0.8;
        var lift = 0.5 * RHO * v * v * WING_AREA * cl;
        var drag = 0.5 * RHO * v * v * WING_AREA * (0.02 + (s.flaps / 40) * 0.05);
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
            if (!overlayShown) {
                overlayShown = true;
                var ov = document.getElementById('lsimOverlay'); if (ov) ov.style.display = 'flex';
                var t = document.getElementById('lsimOverTitle'); if (t) t.textContent = (s.touchdownFpm < 200 ? 'Smooth landing' : 'Firm landing');
                var tx = document.getElementById('lsimOverText'); if (tx) tx.textContent = 'Touchdown ' + round(s.touchdownFpm, 0) + ' fpm';
                var st = document.getElementById('lsimOverStats'); if (st) st.innerHTML = '<div><small>SCORE</small><strong>' + round(s.score, 0) + '</strong></div><div><small>TOUCHDOWN</small><strong>' + round(s.touchdownFpm, 0) + ' fpm</strong></div>';
                var oc = document.getElementById('lsimOverCoins'); if (oc) oc.textContent = '';
            }
        }
        if (s.onGround) {
            s.vy = 0; s.y = 1;
            if (s.brakes) s.vx *= 0.98;
            if (s.vx < 2 && s.throttle > 0.3) { s.onGround = false; s.takeoffArmed = true; overlayShown = false; var ov2 = document.getElementById('lsimOverlay'); if (ov2) ov2.style.display = 'none'; }
        }
        s.t += dt;

        // HUD updates
        var ias = document.getElementById('lsimIas'); if (ias) ias.textContent = round(s.vx * 1.94384, 0);
        var alt = document.getElementById('lsimAlt'); if (alt) alt.textContent = round(s.y * 3.28084, 0);
        var vs = document.getElementById('lsimVs'); if (vs) vs.textContent = round(s.vy * 60 * 3.28084, 0);
        var pitch = document.getElementById('lsimPitch'); if (pitch) pitch.textContent = round(s.pitch * 57.2958, 1);
        var pdir = document.getElementById('lsimPitchDir'); if (pdir) pdir.textContent = (s.pitch > 0.02 ? 'NOSE UP' : (s.pitch < -0.02 ? 'NOSE DOWN' : 'LEVEL'));
        var thr = document.getElementById('lsimThrVal'); if (thr) thr.textContent = round(s.throttle * 100, 0) + '%';
        var thrBar = document.getElementById('lsimThrBar'); if (thrBar) thrBar.style.width = (s.throttle * 100) + '%';
        var flap = document.getElementById('lsimFlapVal'); if (flap) flap.textContent = round(s.flaps, 0) + '°';
        var gear = document.getElementById('lsimGearVal'); if (gear) gear.textContent = s.gearAnim > 0.5 ? 'DOWN' : 'UP';
        var brake = document.getElementById('lsimBrakeVal'); if (brake) brake.textContent = s.brakes ? 'ON' : 'OFF';
        var tfpm = document.getElementById('lsimTouchFpm'); if (tfpm) tfpm.textContent = s.touchdownFpm ? round(s.touchdownFpm, 0) + ' fpm' : '—';
        var sc = document.getElementById('lsimScore'); if (sc) sc.textContent = round(s.score, 0);
        var st = document.getElementById('lsimState'); if (st) st.textContent = s.onGround ? 'ON GROUND' : 'FINAL APPROACH';
        // suspension bars (simplified)
        var mb = document.getElementById('lsimMainBar'); if (mb) mb.style.width = '0%';
        var nb = document.getElementById('lsimNoseBar'); if (nb) nb.style.width = '0%';
        var mv = document.getElementById('lsimMainSusp'); if (mv) mv.textContent = '0%';
        var nv = document.getElementById('lsimNoseSusp'); if (nv) nv.textContent = '0%';
        var tb = document.getElementById('lsimTireBar'); if (tb) tb.style.width = '0%';
        var ob = document.getElementById('lsimOleoBar'); if (ob) ob.style.width = '0%';
        var ab = document.getElementById('lsimArmBar'); if (ab) ab.style.width = '0%';
        var papi = document.getElementById('lsimPapiText'); if (papi) papi.textContent = 'ON GLIDESLOPE';
    }

    async function buildScene() {
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x87ceeb);
        camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 5000);
        // WebGPU when available (LFGPU falls back to WebGL automatically).
        renderer = window.LFGPU
            ? await window.LFGPU.createRenderer({ canvas: canvas, antialias: true })
            : new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
        renderer.shadowMap.enabled = true;
        var sun = new THREE.DirectionalLight(0xffffff, 1.2);
        sun.position.set(50, 100, 50);
        sun.castShadow = true;
        scene.add(sun);
        scene.add(new THREE.AmbientLight(0x404040, 0.6));
        // runway
        var rGeo = new THREE.PlaneGeometry(4000, 80);
        var rMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a });
        runway = new THREE.Mesh(rGeo, rMat);
        runway.rotation.x = -Math.PI / 2;
        runway.receiveShadow = true;
        scene.add(runway);
        // markings
        var mGeo = new THREE.PlaneGeometry(4000, 2);
        var mMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        var markings = new THREE.Mesh(mGeo, mMat);
        markings.rotation.x = -Math.PI / 2;
        markings.position.y = 0.01;
        scene.add(markings);
        // aircraft
        aircraft = new THREE.Group();
        var fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 22, 12), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
        fuse.rotation.z = Math.PI / 2;
        aircraft.add(fuse);
        var wing = new THREE.Mesh(new THREE.BoxGeometry(2, 0.3, 32), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
        aircraft.add(wing);
        var tail = new THREE.Mesh(new THREE.BoxGeometry(9, 4.5, 0.3), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
        tail.position.set(-8, 2.2, 0);
        aircraft.add(tail);
        var vert = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 4), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
        vert.position.set(-9, 4, 0);
        aircraft.add(vert);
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
            camera.position.set(sim.x * 0.5 - 40, sim.y * 0.5 + 16, 25);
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
        body.innerHTML =
            '<div class="lsim-wrap">' +
                '<div class="lsim-stage" id="lsimStage">' +
                    '<canvas id="lsimCanvas" class="lsim-canvas"></canvas>' +
                    '<div class="lsim-vignette"></div>' +
                    '<div class="lsim-top">' +
                        '<div class="lsim-brand"><span class="lsim-tag" id="lsimViewTag">BOEING 737 · 3D VIEW</span><strong>Runway 09 Approach</strong></div>' +
                        '<div class="lsim-state" id="lsimState">FINAL APPROACH</div>' +
                        '<div class="lsim-score-pill"><small>SCORE</small><strong id="lsimScore">0</strong></div>' +
                    '</div>' +
                    '<div class="lsim-panel lsim-instruments">' +
                        '<div class="lsim-gauge"><small>AIRSPEED</small><strong id="lsimIas">0</strong><span>kt</span></div>' +
                        '<div class="lsim-gauge"><small>ALTITUDE</small><strong id="lsimAlt">0</strong><span>ft</span></div>' +
                        '<div class="lsim-gauge"><small>VERT SPEED</small><strong id="lsimVs">0</strong><span>fpm</span></div>' +
                        '<div class="lsim-gauge"><small>PITCH</small><strong id="lsimPitch">0</strong><span>deg</span><em class="lsim-pitch-dir" id="lsimPitchDir">LEVEL</em></div>' +
                    '</div>' +
                    '<div class="lsim-panel lsim-systems">' +
                        '<div class="lsim-sys-row"><span>THROTTLE</span><div class="lsim-bar"><i id="lsimThrBar"></i></div><b id="lsimThrVal">38%</b></div>' +
                        '<div class="lsim-sys-row"><span>FLAPS</span><b id="lsimFlapVal">30°</b></div>' +
                        '<div class="lsim-sys-row"><span>GEAR</span><b id="lsimGearVal">DOWN</b></div>' +
                        '<div class="lsim-sys-row"><span>BRAKES</span><b id="lsimBrakeVal">OFF</b></div>' +
                        '<div class="lsim-sys-row"><span>TOUCHDOWN</span><b id="lsimTouchFpm">—</b></div>' +
                        '<div class="lsim-sys-row lsim-susp-row"><span>MAIN GEAR</span><div class="lsim-bar is-susp"><i id="lsimMainBar"></i></div><b id="lsimMainSusp">0%</b></div>' +
                        '<div class="lsim-sys-row lsim-susp-row"><span>NOSE GEAR</span><div class="lsim-bar is-susp"><i id="lsimNoseBar"></i></div><b id="lsimNoseSusp">0%</b></div>' +
                        '<div class="lsim-parts-head">SUSPENSION PARTS</div>' +
                        '<div class="lsim-sys-row lsim-part-row"><span>TIRE</span><div class="lsim-bar is-tire"><i id="lsimTireBar"></i></div><b id="lsimTireVal">0%</b></div>' +
                        '<div class="lsim-sys-row lsim-part-row"><span>OLEO</span><div class="lsim-bar is-oleo"><i id="lsimOleoBar"></i></div><b id="lsimOleoVal">0%</b></div>' +
                        '<div class="lsim-sys-row lsim-part-row"><span>ARM</span><div class="lsim-bar is-arm"><i id="lsimArmBar"></i></div><b id="lsimArmVal">0%</b></div>' +
                        '<div class="lsim-papi-line" id="lsimPapiText">ON GLIDESLOPE</div>' +
                    '</div>' +
                    '<div class="lsim-hint">W/S pitch · A/D throttle · Space brake · F flaps · G gear · R restart · land then add power to take off</div>' +
                    '<div class="lsim-controls">' +
                        '<div class="lsim-control-group"><button type="button" class="lsim-btn" onpointerdown="event.preventDefault();landingHold(\'up\',true)" onpointerup="landingHold(\'up\',false)" onpointercancel="landingHold(\'up\',false)" onpointerleave="landingHold(\'up\',false)">▲ Pitch</button><button type="button" class="lsim-btn" onpointerdown="event.preventDefault();landingHold(\'down\',true)" onpointerup="landingHold(\'down\',false)" onpointercancel="landingHold(\'down\',false)" onpointerleave="landingHold(\'down\',false)">▼ Pitch</button></div>' +
                        '<div class="lsim-control-group"><button type="button" class="lsim-btn" onpointerdown="event.preventDefault();landingHold(\'slow\',true)" onpointerup="landingHold(\'slow\',false)" onpointercancel="landingHold(\'slow\',false)" onpointerleave="landingHold(\'slow\',false)">THR −</button><button type="button" class="lsim-btn" onpointerdown="event.preventDefault();landingHold(\'fast\',true)" onpointerup="landingHold(\'fast\',false)" onpointercancel="landingHold(\'fast\',false)" onpointerleave="landingHold(\'fast\',false)">THR +</button></div>' +
                        '<button type="button" class="lsim-btn is-wide" onpointerdown="event.preventDefault();landingHold(\'brake\',true)" onpointerup="landingHold(\'brake\',false)" onpointercancel="landingHold(\'brake\',false)" onpointerleave="landingHold(\'brake\',false)">Brakes</button>' +
                        '<button type="button" class="lsim-btn" onclick="landingFlaps()">Flaps</button>' +
                        '<button type="button" class="lsim-btn" onclick="landingGear()">Gear</button>' +
                        '<button type="button" class="lsim-btn" onclick="landingRestart()">Restart</button>' +
                        '<button type="button" class="lsim-btn" onclick="landingFallback2D()">2D Fallback</button>' +
                    '</div>' +
                    '<div class="lsim-toast" id="lsimToast"></div>' +
                    '<div class="lsim-overlay" id="lsimOverlay">' +
                        '<div class="lsim-card">' +
                            '<span class="lsim-over-kicker" id="lsimOverKicker">LANDING COMPLETE</span>' +
                            '<h2 id="lsimOverTitle">Smooth landing</h2>' +
                            '<p id="lsimOverText"></p>' +
                            '<div class="lsim-over-stats" id="lsimOverStats"></div>' +
                            '<div class="lsim-over-coins" id="lsimOverCoins"></div>' +
                            '<div class="lsim-over-actions"><button type="button" class="lsim-again" onclick="landingRestart()">Fly Again</button><button type="button" class="lsim-back" onclick="closeGame()">Back to Games</button></div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        document.getElementById('gameModal').style.display = 'flex';
        canvas = document.getElementById('lsimCanvas');
        stage = document.getElementById('lsimStage');
        if (stage) {
            canvas.width = stage.clientWidth * (window.devicePixelRatio || 1);
            canvas.height = stage.clientHeight * (window.devicePixelRatio || 1);
            canvas.style.width = stage.clientWidth + 'px';
            canvas.style.height = stage.clientHeight + 'px';
        }
        bindKeys();
        loadThree().then(function () {
            return buildScene();
        }).then(function () {
            reset();
            running = true;
            lastFrame = 0;
            raf = requestAnimationFrame(frame);
            toast('Final approach · aim for the touchdown zone');
        }).catch(function (e) { console.error(e); toast('Failed to load 3D engine'); });
    }

    function landingCleanup3d() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        unbindKeys();
        if (renderer) { try { renderer.dispose(); } catch (e) {} renderer = null; }
        scene = null; camera = null; aircraft = null; runway = null; canvas = null; stage = null;
    }

    function toast(msg) {
        var el = document.getElementById('lsimToast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('is-show');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, 2200);
    }

    function keyDown(e) {
        if (currentGameId !== 13) return;
        var k = String(e.key || '').toLowerCase();
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd'].indexOf(k) >= 0) e.preventDefault();
        if (k === 'w' || k === 'arrowup') sim.keys.up = true;
        else if (k === 's' || k === 'arrowdown') sim.keys.down = true;
        else if (k === 'a' || k === 'arrowleft') sim.keys.slow = true;
        else if (k === 'd' || k === 'arrowright') sim.keys.fast = true;
        else if (k === ' ') sim.brakes = true;
        else if (k === 'f') window.landingFlaps();
        else if (k === 'g') window.landingGear();
        else if (k === 'r') window.landingRestart();
    }
    function keyUp(e) {
        if (currentGameId !== 13) return;
        var k = String(e.key || '').toLowerCase();
        if (k === 'w' || k === 'arrowup') sim.keys.up = false;
        else if (k === 's' || k === 'arrowdown') sim.keys.down = false;
        else if (k === 'a' || k === 'arrowleft') sim.keys.slow = false;
        else if (k === 'd' || k === 'arrowright') sim.keys.fast = false;
        else if (k === ' ') sim.brakes = false;
    }
    function bindKeys() { document.addEventListener('keydown', keyDown); document.addEventListener('keyup', keyUp); }
    function unbindKeys() { document.removeEventListener('keydown', keyDown); document.removeEventListener('keyup', keyUp); }

    window.landingHold = function (name, on) {
        if (!sim || !sim.keys) return;
        if (name === 'brake') sim.brakes = on;
        else if (name === 'up') sim.keys.up = on;
        else if (name === 'down') sim.keys.down = on;
        else if (name === 'slow') sim.keys.slow = on;
        else if (name === 'fast') sim.keys.fast = on;
    };
    window.landingFlaps = function () { if (sim) sim.flapsTarget = (sim.flapsTarget === 30 ? 0 : 30); };
    window.landingGear = function () { if (sim) sim.gearTarget = (sim.gearTarget > 0.5 ? 0 : 1); };
    window.landingRestart = function () { reset(); running = true; lastFrame = 0; overlayShown = false; var ov = document.getElementById('lsimOverlay'); if (ov) ov.style.display = 'none'; };
    window.landingFallback2D = function () {
        landingCleanup3d();
        loadScriptOnce('landing.js?v=20261409').then(function () {
            if (typeof window.openLandingSim === 'function') window.openLandingSim();
        }).catch(function (e) { console.error(e); });
    };
    window.landingCleanup = landingCleanup3d;
    window.openLandingSim = open;
})();
