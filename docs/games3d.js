/* LessFun — Real 3D arcade games powered by Three.js */
(function (global) {
    'use strict';

    var isMobileDevice = (typeof global.matchMedia === 'function' && global.matchMedia('(pointer: coarse)').matches) || (global.innerWidth || 1000) < 820;
    var HOLIDAY = document.documentElement.classList.contains('is-holiday');
    var input = {
        left: false, right: false, up: false, down: false, brake: false,
        pointerActive: false, pointerX: 0, pointerY: 0, tapQueued: false, honk: false,
        jump: false, reload: false, melee: false, interact: false, weapon: 0, bandage: false, fly: false, rayTraceToggle: false,
        mobileX: 0, mobileY: 0
    };

    var renderer = null, scene = null, camera = null;
    var startToken = 0;
    var renderScale = 0; // 0 = auto cap, otherwise a multiplier on the device pixel ratio.
    var adaptiveScale = isMobileDevice ? 0.85 : 1;
    var adaptiveTransition = null;
    var adaptiveCooldown = 0;
    var graphicsPreset = 'medium';
    var qualityLevel = 2;
    var autoGraphics = true;
    var motionBlurEnabled = true;
    var crashSlowmoEnabled = true;
    var shadowQuality = !isMobileDevice;
    var deviceCores = (global.navigator && global.navigator.hardwareConcurrency) || 8;
    var deviceMemory = (global.navigator && global.navigator.deviceMemory) || 8;
    var lowPowerDevice = isMobileDevice || deviceCores <= 4 || deviceMemory <= 4;
    if (lowPowerDevice) {
        adaptiveScale = 0.72;
        graphicsPreset = 'medium';
        qualityLevel = 1;
        shadowQuality = false;
        motionBlurEnabled = false;
    }
    var motionBlurAutoOff = isMobileDevice || lowPowerDevice;
    var lowFpsTime = 0;
    var showFps = true;
    var motionBlurTargets = null;
    var motionBlurTargetSize = '';
    var pendingFrameCapture = false;
    var lastCapturedFrame = null;
    var lastCinemaFrame = 0;
    var motionBlurIndex = 0;
    var motionBlurHasPrev = false;
    var motionBlurScene = null;
    var motionBlurCamera = null;
    var motionBlurMaterial = null;
    var motionBlurStrength = 0.34;
    var rayTraceEnabled = false;
    var rtEnvTexture = null;
    var ssrTarget = null;
    var ssrScene = null;
    var ssrCamera = null;
    var ssrMaterial = null;
    var ssrSize = '';
    var ssrResolution = null;
    var fpsTime = 0;
    var fpsFrames = 0;
    var lastFps = 0;
    var soundEnabled = true;
    var unitSystem = 'mph';
    var SPEED_DISPLAY_SCALE = 6;
    var audioMuteHandler = null;
    var audioCleanup = null;
    var container = null, resizeObs = null;
    var raf = 0, clock = null;
    var active = null;
    var cleanupFns = [];
    var gameMeta = { name: 'Game', onScore: null, onGameOver: null, onCoins: null };
    var running = false;
    var playedSeconds = 0;
    var paused = false;
    var lastGameId = 0;
    var lastFrameNow = 0;
    var thermalSaver = false;
    var lastStartOpts = null;

    function addCleanup(fn) { cleanupFns.push(fn); }

    function listen(target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        addCleanup(function () { target.removeEventListener(type, fn, opts); });
    }

    function disposeObject(obj) {
        if (!obj) return;
        obj.traverse(function (child) {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) child.material.forEach(function (m) { m.dispose(); });
                else child.material.dispose();
            }
        });
    }

    function makePhysicsWorld(gravityY) {
        if (!global.CANNON) return null;
        var world = new global.CANNON.World();
        world.gravity.set(0, gravityY == null ? -20 : gravityY, 0);
        world.broadphase = new global.CANNON.SAPBroadphase(world);
        world.solver.iterations = 8;
        world.defaultContactMaterial.friction = 0.35;
        world.defaultContactMaterial.restitution = 0.18;
        var ground = new global.CANNON.Body({ mass: 0 });
        ground.addShape(new global.CANNON.Plane());
        ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
        world.addBody(ground);
        return world;
    }

    function neon(color, intensity) {
        return new THREE.MeshStandardMaterial({
            color: color,
            emissive: color,
            emissiveIntensity: intensity == null ? 1.2 : intensity,
            metalness: 0.4,
            roughness: 0.35
        });
    }

    function setPillText(id, text, animate) {
        var el = document.getElementById(id);
        if (!el) return;
        var value = String(text);
        if (el.textContent === value) return;
        var pill = el.parentNode;
        var prev = pill && pill.getBoundingClientRect ? pill.getBoundingClientRect().width : 0;
        el.textContent = value;
        if (animate !== false && pill && pill.animate) {
            try {
                var next = pill.getBoundingClientRect().width;
                if (Math.abs(next - prev) > 0.5) {
                    pill.animate(
                        [{ width: prev + 'px' }, { width: next + 'px' }],
                        { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' }
                    );
                }
            } catch (e) {}
        }
    }

    function setHud(score, extra, gear) {
        setPillText('g3dScore', Math.round(score));
        if (extra !== undefined) setPillText('g3dExtra', extra);
        var g = document.getElementById('g3dGear');
        if (g && gear !== undefined && String(gear) !== g.textContent) {
            setPillText('g3dGear', gear);
            g.classList.remove('is-shifting');
            void g.offsetWidth;
            g.classList.add('is-shifting');
        }
    }

    function endGame(score) {
        if (!active || active.over) return;
        active.over = true;
        var rounded = Math.round(score);
        var seconds = Math.max(0, Math.floor(playedSeconds));
        try {
            if (active.getCoins) {
                var runCoins = active.getCoins();
                if (runCoins > 0 && gameMeta.onCoins) gameMeta.onCoins(runCoins);
            }
        } catch (e) {}
        try { if (gameMeta.onScore) gameMeta.onScore(gameMeta.name, rounded); } catch (e) {}
        try { if (gameMeta.onGameOver) gameMeta.onGameOver(rounded, seconds); } catch (e) {}
        // Stop all engine/wind/noise nodes so nothing keeps buzzing after the run.
        if (audioCleanup) {
            try { audioCleanup(); } catch (e) {}
            audioCleanup = null;
            audioMuteHandler = null;
        }
    }

    /* ---------------- Beach Racer ---------------- */
    function createRacer(ctx) {
        var scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer;
        var raceMode = !!(ctx.options && ctx.options.raceMode);
        var raceAi = !!(ctx.options && ctx.options.raceAi);
        var giftMode = !!(ctx.options && ctx.options.giftMode);
        var terrainName = 'coast';
        var TERRAIN_PALETTES = {
            coast: {
                bg: 0x9bd7f2, fog: 0xbfe6f2, fogDensity: 0.0045, skyTint: 0xffffff,
                sand: 0xffffff, wet: 0xb9915f, ocean: 0x1b87a8, oceanOpacity: 0.94,
                glint: 0xffe6b0, glintOpacity: 0.13, foamOpacity: 0.68,
                hemiSky: 0xaedcff, hemiGround: 0xffc58f, hemiIntensity: 0.46,
                ambient: 0xffeeda, ambientIntensity: 0.3,
                sun: 0xfff1d6, sunIntensity: 1.85, sunDisc: 0xfff4ca, sunGlow: 0xffd894, sunGlowOpacity: 0.24,
                rim: 0xffb47a, rimIntensity: 0.62, fill: 0x7fd4ff, fillIntensity: 0.22,
                cloudTint: 0xffffff, cloudOpacity: 0.78, waveScale: 1
            },
            desert: {
                bg: 0xf3c88f, fog: 0xf0c388, fogDensity: 0.0065, skyTint: 0xffd2a0,
                sand: 0xe7a95f, wet: 0xbf8147, ocean: 0xc48f52, oceanOpacity: 0.82,
                glint: 0xffd38a, glintOpacity: 0.08, foamOpacity: 0.28,
                hemiSky: 0xffd9a8, hemiGround: 0xc47a43, hemiIntensity: 0.62,
                ambient: 0xffd6a6, ambientIntensity: 0.38,
                sun: 0xffbf7a, sunIntensity: 2.05, sunDisc: 0xffe0a8, sunGlow: 0xffb060, sunGlowOpacity: 0.3,
                rim: 0xff9b5e, rimIntensity: 0.55, fill: 0xffd6a0, fillIntensity: 0.14,
                cloudTint: 0xffd8b0, cloudOpacity: 0.32, waveScale: 0.12
            },
            snow: {
                bg: 0xcfe3f0, fog: 0xeaf4fb, fogDensity: 0.0085, skyTint: 0xdceeff,
                sand: 0xf3f8fb, wet: 0xd9e7ef, ocean: 0x9cc4d5, oceanOpacity: 0.92,
                glint: 0xffffff, glintOpacity: 0.22, foamOpacity: 0.7,
                hemiSky: 0xeaf7ff, hemiGround: 0xcfe0ea, hemiIntensity: 0.55,
                ambient: 0xeaf6ff, ambientIntensity: 0.4,
                sun: 0xf0f8ff, sunIntensity: 1.35, sunDisc: 0xf6fbff, sunGlow: 0xcfe8ff, sunGlowOpacity: 0.2,
                rim: 0xb9d8ea, rimIntensity: 0.45, fill: 0xb8dcff, fillIntensity: 0.3,
                cloudTint: 0xf4fbff, cloudOpacity: 0.55, waveScale: 0.05
            },
            night: {
                bg: 0x081322, fog: 0x0b1826, fogDensity: 0.0068, skyTint: 0x40557f,
                sand: 0x455363, wet: 0x2e3c4a, ocean: 0x0d2a3a, oceanOpacity: 0.96,
                glint: 0x9fc8ff, glintOpacity: 0.2, foamOpacity: 0.35,
                hemiSky: 0x31527a, hemiGround: 0x171f28, hemiIntensity: 0.35,
                ambient: 0x23364d, ambientIntensity: 0.24,
                sun: 0xa9c7ff, sunIntensity: 0.75, sunDisc: 0xdbe8ff, sunGlow: 0x7fa8dd, sunGlowOpacity: 0.18,
                rim: 0x5f8fc4, rimIntensity: 0.5, fill: 0x4a84c4, fillIntensity: 0.3,
                cloudTint: 0x566b91, cloudOpacity: 0.22, waveScale: 0.6
            }
        };
        var terrainWaveScale = 1;
        var elevationName = 'flat';
        var roadElev = 0;
        function elevationAt(trackS) {
            // The road is flat again.
            return 0;
        }
        function worldElevation(worldZ) {
            return elevationAt(distance - (worldZ - player.position.z));
        }
        var GIFT_TARGET = 10, GIFT_TIME = 75;
        var giftTimer = giftMode ? GIFT_TIME : 0;
        var giftsDelivered = 0, giftScore = 0, giftRings = [];
        var RACE_LOOP = 2400, RACE_LAPS = 3;
        var playerLap = 1, raceStartDelay = raceMode ? 2.4 : 0, raceFinished = false, raceEndT = 0;
        var raceStartTime = 0, raceHudT = 0;
        var racerBannerT = 0;
        var cameraMode = 0;

        function racerBanner(text) {
            var el = document.getElementById('g3dBanner');
            if (!el) return;
            el.textContent = text;
            el.classList.add('is-active');
            racerBannerT = 1.7;
        }
        var aiRacers = [];
        var cosmetics = (ctx.options && ctx.options.cosmetics) || {};
        if (!raceMode) {
            var raceHudEl = document.getElementById('g3dRaceHud');
            if (raceHudEl) raceHudEl.classList.remove('is-active');
            var raceLoadEl = document.getElementById('g3dRaceLoad');
            if (raceLoadEl) raceLoadEl.classList.remove('is-active');
        }
        var paintColor = giftMode ? 0xb1121f : (cosmetics.paint != null ? cosmetics.paint : 0xef476f);
        var boardColor = cosmetics.board != null ? cosmetics.board : 0x06d6a0;
        var glowColor = cosmetics.glow != null ? cosmetics.glow : null;
        var glowRainbow = !!cosmetics.glowRainbow;
        var wheelColor = cosmetics.wheel != null ? cosmetics.wheel : null;
        var wheelRainbow = !!cosmetics.wheelRainbow;
        var umbrellaColor = cosmetics.umbrella != null ? cosmetics.umbrella : null;
        var bodyStyle = giftMode ? 'phantom' : (cosmetics.body || 'classic');
        var engineStyle = cosmetics.engine || 'stock';
        var engineColor = cosmetics.engineColor != null ? cosmetics.engineColor : null;
        var aeroStyle = cosmetics.aeroStyle || '';
        var kitStyle = cosmetics.kitStyle || '';
        var isSleigh = cosmetics.carId === 'car_santa' || giftMode;
        var FLY_DURATION = 2, FLY_COOLDOWN = 10, FLY_HEIGHT = 5.5;
        var flyTime = 0, flyCooldown = 0, flySparkT = 0;

        // Real performance from the equipped body + engine. Multipliers are the
        // values shown in the shop. Higher base values make the coastal run
        // feel genuinely fast, especially with a good engine fitted.
        var equippedPerf = cosmetics.performance || {};
        if (giftMode) equippedPerf = { topSpeed: 1.18, accel: 2.2, grip: 1.2 };
        var perf = {
            topSpeed: 192 * (equippedPerf.topSpeed || 1),
            accel: 34 * (equippedPerf.accel || 1),
            grip: equippedPerf.grip || 1
        };
        // 7 mph idle creep, in metres per second.
        var CREEP_SPEED = 7 / 2.2369362920544;
        var REVERSE_MAX = 16;
        var GEAR_FRACTIONS = [0.12, 0.24, 0.36, 0.48, 0.60, 0.72, 0.84];

        /* ---------------- Synthesized car audio ---------------- */
        var audioCtx = null, audioMaster = null;
        var engineOsc = null, engineOsc2 = null, engineGain = null, engineGain2 = null, engineFilter = null;
        var windGain = null, nitroGain = null, driftGain = null, driftFilter = null;
        var driftOsc = null, driftOscGain = null, driftToneFilter = null;
        var windSrc = null, nitroSrc = null, driftSrc = null;
        var windLowLoop = null, windHighLoop = null;
        var engineLowLoop = null, engineHighLoop = null;
        var samplesLoading = false;
        var gearSelectBuffer = null;
        var crashBuffer = null;
        var fatalCrashBuffer = null;
        var audioResumeHandler = null;
        var audioNoiseBuffer = null;
        var warningLights = {};
        var lastWarningBeepMs = 0;
        var revLevel = 0;
        var carDamage = { engine: 0, transmission: 0, steering: 0, suspension: 0, tires: [0, 0, 0, 0], fire: 0 };
        var damageSmokeT = 0;
        var damageFireSprites = [];
        var engineOscStarted = false, audioNoiseStarted = false, driftOscStarted = false;
        var audioDriftLevel = 0;
        var currentVx = 0;

        function decodeSample(url) {
            return fetch(url).then(function (response) {
                if (!response.ok) throw new Error('audio fetch failed');
                return response.arrayBuffer();
            }).then(function (data) {
                return new Promise(function (resolve, reject) {
                    audioCtx.decodeAudioData(data, resolve, reject);
                });
            });
        }

        function makeSampleLoop(buffer) {
            var src = audioCtx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            var gain = audioCtx.createGain();
            gain.gain.value = 0;
            src.connect(gain);
            gain.connect(audioMaster);
            try { src.start(0); } catch (e) {}
            return { src: src, gain: gain };
        }

        function loadSampleLoops() {
            if (samplesLoading || !audioCtx) return;
            samplesLoading = true;
            Promise.all([
                decodeSample('audio/wind-low.mp3'),
                decodeSample('audio/wind-high.mp3'),
                decodeSample('audio/engine-low.mp3'),
                decodeSample('audio/engine-high.mp3'),
                decodeSample('audio/gear-select.mp3'),
                decodeSample('audio/crash.mp3'),
                decodeSample('audio/crash-fatal.mp3')
            ]).then(function (buffers) {
                if (!audioCtx || audioCtx.state === 'closed') return;
                windLowLoop = makeSampleLoop(buffers[0]);
                windHighLoop = makeSampleLoop(buffers[1]);
                engineLowLoop = makeSampleLoop(buffers[2]);
                engineHighLoop = makeSampleLoop(buffers[3]);
                gearSelectBuffer = buffers[4];
                crashBuffer = buffers[5];
                fatalCrashBuffer = buffers[6];
            }).catch(function () {
                // If loading fails, the synthesized engine and wind stay available.
            }).then(function () {
                samplesLoading = false;
            });
        }

        function playGearSound(kind, gear) {
            if (!soundEnabled || !audioCtx) return;
            var buffer = gearSelectBuffer;
            if (!buffer) {
                tone(190, 0.06, 'square', 0.03, 140);
                return;
            }
            try {
                var src = audioCtx.createBufferSource();
                src.buffer = buffer;
                var variation = 0.94 + Math.random() * 0.12;
                if (typeof gear === 'number') variation += (gear % 4) * 0.018;
                src.playbackRate.value = variation;
                var gain = audioCtx.createGain();
                gain.gain.value = 0.32 + Math.random() * 0.12;
                src.connect(gain);
                gain.connect(audioMaster);
                src.start(0, Math.random() * 0.12, 0.58);
            } catch (e) {}
        }

        function playWarningBeep(name) {
            if (!soundEnabled || !audioCtx) return;
            var now = Date.now();
            if (now - lastWarningBeepMs < 360) return;
            lastWarningBeepMs = now;
            var critical = name === 'eng' || name === 'trans' || name === 'tire' || name === 'dmg';
            var base = critical ? 760 : 1160;
            tone(base, 0.08, 'square', critical ? 0.05 : 0.028);
            setTimeout(function () {
                tone(base * 0.72, 0.12, 'square', critical ? 0.04 : 0.022);
            }, 105);
        }

        function initAudio() {
            if (audioCtx) return;
            var AC = global.AudioContext || global.webkitAudioContext;
            if (!AC) return;
            try {
                audioCtx = new AC();
                audioMaster = audioCtx.createGain();
                audioMaster.gain.value = soundEnabled ? 0.36 : 0;
                var masterCompressor = audioCtx.createDynamicsCompressor();
                masterCompressor.threshold.value = -16;
                masterCompressor.knee.value = 18;
                masterCompressor.ratio.value = 5;
                masterCompressor.attack.value = 0.003;
                masterCompressor.release.value = 0.2;
                audioMaster.connect(masterCompressor);
                masterCompressor.connect(audioCtx.destination);
                audioMuteHandler = function (on) {
                    try { if (audioMaster) audioMaster.gain.value = on ? 0.36 : 0; } catch (e) {}
                };
                audioCleanup = function () {
                    audioMuteHandler = null;
                    if (audioResumeHandler) {
                        document.removeEventListener('pointerdown', audioResumeHandler);
                        document.removeEventListener('keydown', audioResumeHandler);
                        audioResumeHandler = null;
                    }
                    [windLowLoop, windHighLoop, engineLowLoop, engineHighLoop].forEach(function (loop) {
                        if (!loop) return;
                        try { loop.src.stop(); } catch (e) {}
                        try { loop.src.disconnect(); } catch (e) {}
                    });
                    windLowLoop = windHighLoop = engineLowLoop = engineHighLoop = null;
                    try { audioCtx.close(); } catch (e) {}
                    audioCtx = null;
                };
                audioResumeHandler = function () {
                    if (audioCtx && audioCtx.state === 'suspended') {
                        var resumed = audioCtx.resume();
                        if (resumed && resumed.catch) resumed.catch(function () {});
                    }
                };
                document.addEventListener('pointerdown', audioResumeHandler, { passive: true });
                document.addEventListener('keydown', audioResumeHandler);
                engineFilter = audioCtx.createBiquadFilter();
                engineFilter.type = 'lowpass';
                engineFilter.frequency.value = 800;
                engineGain = audioCtx.createGain();
                engineGain.gain.value = 0;
                engineFilter.connect(engineGain);
                engineGain.connect(audioMaster);
                engineOsc = audioCtx.createOscillator();
                engineOsc.type = 'sawtooth';
                engineOsc.frequency.value = 55;
                engineOsc.connect(engineFilter);
                engineGain2 = audioCtx.createGain();
                engineGain2.gain.value = 0.38;
                engineGain2.connect(engineFilter);
                engineOsc2 = audioCtx.createOscillator();
                engineOsc2.type = 'triangle';
                engineOsc2.frequency.value = 82;
                engineOsc2.connect(engineGain2);

                var length = Math.floor(audioCtx.sampleRate * 1.2);
                var buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
                audioNoiseBuffer = buffer;
                var data = buffer.getChannelData(0);
                for (var ai = 0; ai < length; ai++) data[ai] = Math.random() * 2 - 1;

                var windFilter = audioCtx.createBiquadFilter();
                windFilter.type = 'bandpass';
                windFilter.frequency.value = 700;
                windFilter.Q.value = 0.6;
                windGain = audioCtx.createGain();
                windGain.gain.value = 0;
                windSrc = audioCtx.createBufferSource();
                windSrc.buffer = buffer;
                windSrc.loop = true;
                windSrc.connect(windFilter);
                windFilter.connect(windGain);
                windGain.connect(audioMaster);

                var nitroFilter = audioCtx.createBiquadFilter();
                nitroFilter.type = 'bandpass';
                nitroFilter.frequency.value = 1900;
                nitroFilter.Q.value = 0.8;
                nitroGain = audioCtx.createGain();
                nitroGain.gain.value = 0;
                nitroSrc = audioCtx.createBufferSource();
                nitroSrc.buffer = buffer;
                nitroSrc.loop = true;
                nitroSrc.connect(nitroFilter);
                nitroFilter.connect(nitroGain);
                nitroGain.connect(audioMaster);

                driftFilter = audioCtx.createBiquadFilter();
                driftFilter.type = 'bandpass';
                driftFilter.frequency.value = 1450;
                driftFilter.Q.value = 1.1;
                driftGain = audioCtx.createGain();
                driftGain.gain.value = 0;
                driftSrc = audioCtx.createBufferSource();
                driftSrc.buffer = buffer;
                driftSrc.loop = true;
                driftSrc.connect(driftFilter);
                driftFilter.connect(driftGain);
                driftGain.connect(audioMaster);

                driftToneFilter = audioCtx.createBiquadFilter();
                driftToneFilter.type = 'bandpass';
                driftToneFilter.frequency.value = 1800;
                driftToneFilter.Q.value = 9;
                driftOscGain = audioCtx.createGain();
                driftOscGain.gain.value = 0;
                driftToneFilter.connect(driftOscGain);
                driftOscGain.connect(audioMaster);
                driftOsc = audioCtx.createOscillator();
                driftOsc.type = 'sawtooth';
                driftOsc.frequency.value = 1100;
                driftOsc.connect(driftToneFilter);

                if (audioCtx.state === 'suspended') audioCtx.resume();

                // Licensed-free samples are decoded into looping Web Audio buffers.
                // This avoids browser autoplay blocks that can silence HTMLAudio.
                loadSampleLoops();
            } catch (e) {
                audioCtx = null;
            }
        }

        function tone(freq, duration, type, volume, endFreq) {
            if (!soundEnabled || !audioCtx) return;
            try {
                var osc = audioCtx.createOscillator();
                var gain = audioCtx.createGain();
                var now = audioCtx.currentTime;
                osc.type = type || 'sine';
                osc.frequency.setValueAtTime(freq, now);
                if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
                gain.gain.setValueAtTime(Math.max(0.0001, volume || 0.05), now);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
                osc.connect(gain);
                gain.connect(audioMaster);
                osc.start(now);
                osc.stop(now + duration + 0.02);
            } catch (e) {}
        }

        function playCrashSample(fatal) {
            if (!soundEnabled || !audioCtx) return false;
            var buffer = fatal ? fatalCrashBuffer : crashBuffer;
            if (!buffer) return false;
            try {
                var src = audioCtx.createBufferSource();
                src.buffer = buffer;
                src.playbackRate.value = 0.95 + Math.random() * 0.1;
                var gain = audioCtx.createGain();
                gain.gain.value = 0.55;
                src.connect(gain);
                gain.connect(audioMaster);
                src.start(0, 0, fatal ? 1.8 : 1.25);
                return true;
            } catch (e) {
                return false;
            }
        }

        function crashSound() {
            if (playCrashSample(crashFatal)) return;
            tone(90, 0.35, 'sawtooth', 0.16, 35);
            tone(180, 0.22, 'square', 0.09, 60);
        }

        function updateAudio() {
            if (!audioCtx) return;
            try {
                var now = audioCtx.currentTime;
                var running = engineOn ? 1 : 0;
                var absSpeed = Math.abs(speed);
                var rpm = 52 + absSpeed * 1.05 + (nitroActive ? 55 : 0);
                if (running && !engineOscStarted) {
                    try { engineOsc.start(); } catch (e) {}
                    try { engineOsc2.start(); } catch (e) {}
                    engineOscStarted = true;
                }
                if (running && !audioNoiseStarted) {
                    try { windSrc.start(); } catch (e) {}
                    try { nitroSrc.start(); } catch (e) {}
                    try { driftSrc.start(); } catch (e) {}
                    try { driftOsc.start(); } catch (e) {}
                    driftOscStarted = true;
                    audioNoiseStarted = true;
                }
                var freeRev = engineOn && (gearMode === 'N' || gearMode === 'P');
                var frac = Math.min(1, absSpeed / perf.topSpeed);
                var audioGear = Math.max(0, Math.min(GEAR_FRACTIONS.length, currentGear - 1));
                var lowerF = audioGear === 0 ? 0 : GEAR_FRACTIONS[audioGear - 1];
                var upperF = audioGear < GEAR_FRACTIONS.length ? GEAR_FRACTIONS[audioGear] : 1;
                var within = Math.max(0, Math.min(1, (frac - lowerF) / Math.max(0.01, upperF - lowerF)));
                var synthRpm = freeRev ? 52 + revLevel * 156 : 48 + within * 108 + audioGear * 9 + (nitroActive ? 28 : 0);
                var hasEngineSamples = !!(engineLowLoop && engineHighLoop);
                var synthLevel = hasEngineSamples ? 0.007 : (0.045 + Math.min(0.038, absSpeed / 3000));
                engineGain.gain.setTargetAtTime(running ? synthLevel : 0, now, 0.08);
                engineOsc.frequency.setTargetAtTime(synthRpm, now, 0.055);
                engineOsc2.frequency.setTargetAtTime(synthRpm * 1.5 + 7, now, 0.06);
                engineFilter.frequency.setTargetAtTime(430 + absSpeed * 10 + (nitroActive ? 320 : 0), now, 0.1);
                var hasWindSamples = !!(windLowLoop && windHighLoop);
                windGain.gain.setTargetAtTime(!hasWindSamples && running ? Math.min(0.075, absSpeed / 1700) : 0, now, 0.15);
                if (hasWindSamples) {
                    var windFrac = Math.min(1, absSpeed / 150);
                    var lowVol = soundEnabled ? (0.05 + windFrac * 0.14) : 0;
                    var highVol = soundEnabled ? Math.max(0, windFrac - 0.34) / 0.66 * 0.2 : 0;
                    windLowLoop.gain.gain.setTargetAtTime(Math.max(0, Math.min(0.34, lowVol)), now, 0.12);
                    windHighLoop.gain.gain.setTargetAtTime(Math.max(0, Math.min(0.34, highVol)), now, 0.12);
                    windLowLoop.src.playbackRate.setTargetAtTime(0.82 + windFrac * 0.62, now, 0.15);
                    windHighLoop.src.playbackRate.setTargetAtTime(0.9 + windFrac * 0.75, now, 0.15);
                }
                if (hasEngineSamples && running) {
                    var revFrac = freeRev ? revLevel : (0.15 + Math.min(1, absSpeed / 140) * 0.85);
                    engineLowLoop.gain.gain.setTargetAtTime(soundEnabled ? Math.max(0, Math.min(0.36, 0.13 + revFrac * 0.17)) : 0, now, 0.1);
                    engineHighLoop.gain.gain.setTargetAtTime(soundEnabled ? Math.max(0, Math.min(0.34, Math.max(0, revFrac - 0.42) / 0.58 * 0.27)) : 0, now, 0.1);
                    engineLowLoop.src.playbackRate.setTargetAtTime(0.78 + revFrac * 0.9, now, 0.12);
                    engineHighLoop.src.playbackRate.setTargetAtTime(0.88 + revFrac * 1.15, now, 0.12);
                } else if (hasEngineSamples) {
                    engineLowLoop.gain.gain.setTargetAtTime(0, now, 0.12);
                    engineHighLoop.gain.gain.setTargetAtTime(0, now, 0.12);
                }
                nitroGain.gain.setTargetAtTime(running && nitroActive ? 0.05 : 0, now, 0.1);
                driftGain.gain.setTargetAtTime(running ? Math.min(0.24, audioDriftLevel * 0.24) : 0, now, 0.08);
                driftFilter.frequency.setTargetAtTime(1600 + Math.abs(currentVx) * 55, now, 0.1);
                if (driftOscGain && driftToneFilter) {
                    driftOscGain.gain.setTargetAtTime(running ? Math.min(0.06, audioDriftLevel * 0.06) : 0, now, 0.07);
                    driftToneFilter.frequency.setTargetAtTime(1550 + Math.abs(currentVx) * 38, now, 0.1);
                    driftOsc.frequency.setTargetAtTime(760 + Math.min(1, audioDriftLevel) * 620 + Math.min(280, Math.abs(currentVx) * 12), now, 0.08);
                }
            } catch (e) {}
        }

        function updateRacerGauge(rpm, speedValue, gear, statusText, scoreValue, coins) {
            var speedParts = speedText(speedValue).split(' ');
            var speedNumber = speedParts[0] || '0';
            var unit = speedParts[1] || 'mph';
            var gearLabel = gear === 'OFF' ? 'N' : String(gear).replace('/8', '');
            function setText(id, value) {
                var el = document.getElementById(id);
                if (el && el.textContent !== String(value)) el.textContent = String(value);
            }
            setText('g3dGaugeSpeed', speedNumber);
            setText('g3dGaugeUnit', unit);
            setText('g3dGaugeRpm', Math.round(rpm));
            setText('g3dGaugeGear', gearLabel);
            setText('g3dGaugeGearBig', gearLabel);
            setText('g3dGaugeNitro', Math.round(nitro) + '%');
            setText('g3dGaugeStatus', statusText);
            setText('g3dGaugeDistance', distance >= 1000 ? (distance / 1000).toFixed(1) + 'km' : Math.round(distance) + 'm');
            setText('g3dGaugeDrift', Math.round(driftScore));
            setText('g3dGaugeSplitLabel', raceMode ? 'LAP' : 'CKPT');
            setText('g3dGaugeSplit', raceMode ? Math.min(playerLap, RACE_LAPS) + '/' + RACE_LAPS : checkpointsPassed);
            var maxDamage = Math.max(carDamage.engine, carDamage.transmission, carDamage.steering, carDamage.suspension);
            setText('g3dGaugeDamage', Math.round(maxDamage * 100) + '%');
            var nitroFill = document.getElementById('g3dGaugeNitroFill');
            if (nitroFill) nitroFill.style.width = Math.max(0, Math.min(100, nitro)) + '%';
            var needle = document.getElementById('g3dNeedle');
            if (needle) {
                var angle = -135 + Math.max(0, Math.min(1, rpm / 8000)) * 270;
                needle.style.transform = 'translateX(-50%) rotate(' + angle.toFixed(2) + 'deg)';
            }
            var blownTire = carDamage.tires.some(function (v) { return v > 0.5; });
            function warn(name, on) {
                var active = !!on;
                var light = document.querySelector('.g3d-warn[data-warn="' + name + '"]');
                if (light) light.classList.toggle('is-on', active);
                if (active && !warningLights[name]) playWarningBeep(name);
                warningLights[name] = active;
            }
            warn('abs', absActive);
            warn('brake', brakeLock > 0.12);
            warn('eng', carDamage.engine > 0.35);
            warn('trans', carDamage.transmission > 0.45);
            warn('tire', blownTire);
            warn('dmg', maxDamage > 0.12);
        }

        scene.background = new THREE.Color(0x9bd7f2);
        scene.fog = new THREE.FogExp2(0xffe0bd, 0.0055);

        // Painted sunset sky dome with soft clouds.
        var skyTex = makeCanvasTexture(512, 256, function (g, w, h) {
            var grad = g.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, '#3d7fbf');
            grad.addColorStop(0.52, '#9ed2ee');
            grad.addColorStop(0.78, '#ffd9a8');
            grad.addColorStop(1, '#ffb27a');
            g.fillStyle = grad; g.fillRect(0, 0, w, h);
            var sun = g.createRadialGradient(w * 0.72, h * 0.66, 4, w * 0.72, h * 0.66, 54);
            sun.addColorStop(0, 'rgba(255,245,205,0.95)');
            sun.addColorStop(0.4, 'rgba(255,210,140,0.45)');
            sun.addColorStop(1, 'rgba(255,180,100,0)');
            g.fillStyle = sun; g.beginPath(); g.arc(w * 0.72, h * 0.66, 54, 0, Math.PI * 2); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.3)';
            for (var ci = 0; ci < 16; ci++) {
                var cx = Math.random() * w, cy = h * 0.18 + Math.random() * h * 0.34;
                for (var cj = 0; cj < 5; cj++) {
                    g.beginPath();
                    g.ellipse(cx + cj * 13, cy + Math.sin(cj) * 5, 22 + Math.random() * 14, 7 + Math.random() * 4, 0, 0, Math.PI * 2);
                    g.fill();
                }
            }
        });
        var skyDome = new THREE.Mesh(new THREE.SphereGeometry(460, 20, 14), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
        skyDome.position.set(0, 60, -160);
        scene.add(skyDome);

        // Layered volumetric-style clouds: soft sprite puffs grouped into
        // clusters, with a little parallax and drift so the sky feels deep.
        var cloudTexture = makeCanvasTexture(256, 256, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            for (var puff = 0; puff < 34; puff++) {
                var cx = w * 0.5 + (Math.random() - 0.5) * w * 0.62;
                var cy = h * 0.52 + (Math.random() - 0.5) * h * 0.38;
                var radius = 18 + Math.random() * 34;
                var grad = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
                var alpha = 0.05 + Math.random() * 0.09;
                grad.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
                grad.addColorStop(0.55, 'rgba(255,255,255,' + (alpha * 0.55) + ')');
                grad.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = grad;
                g.beginPath();
                g.arc(cx, cy, radius, 0, Math.PI * 2);
                g.fill();
            }
            g.globalCompositeOperation = 'destination-in';
            var mask = g.createRadialGradient(w * 0.5, h * 0.5, w * 0.12, w * 0.5, h * 0.5, w * 0.5);
            mask.addColorStop(0, 'rgba(0,0,0,1)');
            mask.addColorStop(0.72, 'rgba(0,0,0,0.72)');
            mask.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = mask;
            g.fillRect(0, 0, w, h);
        });
        var cloudLayers = [];
        var cloudTints = [0xffffff, 0xffe6d8, 0xdfefff, 0xfff1de, 0xe8ddff];
        for (var cl = 0; cl < (lowPowerDevice ? 6 : 10); cl++) {
            var cluster = new THREE.Group();
            var puffs = 5 + Math.floor(Math.random() * 4);
            for (var cp = 0; cp < puffs; cp++) {
                var cloudMat = new THREE.SpriteMaterial({
                    map: cloudTexture,
                    color: cloudTints[Math.floor(Math.random() * cloudTints.length)],
                    transparent: true,
                    opacity: 0.16 + Math.random() * 0.22,
                    depthWrite: false,
                    fog: false
                });
                var sprite = new THREE.Sprite(cloudMat);
                sprite.position.set((Math.random() - 0.5) * 160, (Math.random() - 0.5) * 52, (Math.random() - 0.5) * 64);
                var puffScale = 72 + Math.random() * 110;
                sprite.scale.set(puffScale, puffScale * 0.52, 1);
                cluster.add(sprite);
            }
            cluster.position.set(-270 + Math.random() * 540, 56 + Math.random() * 78, -95 - Math.random() * 205);
            cluster.userData.baseY = cluster.position.y;
            cluster.userData.drift = 1.2 + Math.random() * 3.2;
            cluster.userData.bob = Math.random() * Math.PI * 2;
            scene.add(cluster);
            cloudLayers.push(cluster);
        }

        // High-speed wind streaks for a stronger sense of speed.
        var speedStreakMat = new THREE.MeshBasicMaterial({
            color: 0xdff6ff, transparent: true, opacity: 0,
            blending: THREE.AdditiveBlending, depthWrite: false
        });
        var speedStreaks = [];
        for (var ssi = 0; ssi < 32; ssi++) {
            var streak = boxMesh(0.03, 0.03, 3 + Math.random() * 8, speedStreakMat);
            streak.position.set((Math.random() - 0.5) * 30, 0.6 + Math.random() * 6.5, -20 - Math.random() * 150);
            scene.add(streak);
            speedStreaks.push(streak);
        }

        function standard(color, options) {
            return new THREE.MeshStandardMaterial(Object.assign({
                color: color, roughness: 0.55, metalness: 0.12
            }, options || {}));
        }

        function boxMesh(w, h, d, material) {
            return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        }

        function cylinderMesh(top, bottom, height, segments, material) {
            return new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments || 24), material);
        }

        function makeCanvasTexture(width, height, draw, repeatX, repeatY) {
            var canvas = document.createElement('canvas');
            canvas.width = width; canvas.height = height;
            draw(canvas.getContext('2d'), width, height);
            var texture = new THREE.CanvasTexture(canvas);
            if (repeatX || repeatY) {
                texture.wrapS = THREE.RepeatWrapping;
                texture.wrapT = THREE.RepeatWrapping;
                texture.repeat.set(repeatX || 1, repeatY || 1);
            }
            return texture;
        }

        // Sunset sky dome.
        var skyTex = makeCanvasTexture(16, 256, function (g, w, h) {
            var skyGrad = g.createLinearGradient(0, 0, 0, h);
            skyGrad.addColorStop(0, '#2864a8');
            skyGrad.addColorStop(0.34, '#6ec2e6');
            skyGrad.addColorStop(0.58, '#bfe6f2');
            skyGrad.addColorStop(0.74, '#ffd7a0');
            skyGrad.addColorStop(0.88, '#ffab76');
            skyGrad.addColorStop(1, '#ff8068');
            g.fillStyle = skyGrad;
            g.fillRect(0, 0, w, h);
        });
        var skyDome2 = new THREE.Mesh(
            new THREE.SphereGeometry(480, 32, 20),
            new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false })
        );
        scene.add(skyDome2);

        // Sun, halo, and layered clouds.
        var sunDisc = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 18), new THREE.MeshBasicMaterial({ color: 0xfff4ca, fog: false }));
        sunDisc.position.set(-82, 44, -390); scene.add(sunDisc);
        var sunGlow = new THREE.Mesh(new THREE.SphereGeometry(31, 20, 16), new THREE.MeshBasicMaterial({ color: 0xffd894, transparent: true, opacity: 0.24, fog: false }));
        sunGlow.position.copy(sunDisc.position); scene.add(sunGlow);

        var cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, fog: false });
        var puffyClouds = [];
        for (var cl = 0; cl < 8; cl++) {
            var cloud = new THREE.Group();
            for (var cp = 0; cp < 4; cp++) {
                var puff = new THREE.Mesh(new THREE.SphereGeometry(3.5 + Math.random() * 3.5, 9, 7), cloudMat);
                puff.position.set(cp * 5.6 - 8, Math.random() * 2.2, Math.random() * 3);
                puff.scale.y = 0.48 + Math.random() * 0.15;
                cloud.add(puff);
            }
            cloud.position.set(-160 + Math.random() * 320, 34 + Math.random() * 18, -220 - Math.random() * 170);
            scene.add(cloud);
            puffyClouds.push(cloud);
        }

        var hemiLight = new THREE.HemisphereLight(0xaedcff, 0xffc58f, 0.46);
        scene.add(hemiLight);
        var ambientLight = new THREE.AmbientLight(0xffeeda, 0.3);
        scene.add(ambientLight);
        var sunLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
        sunLight.position.set(18, 28, 12);
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.width = 1024;
        sunLight.shadow.mapSize.height = 1024;
        sunLight.shadow.camera.near = 1;
        sunLight.shadow.camera.far = 90;
        sunLight.shadow.camera.left = -42;
        sunLight.shadow.camera.right = 42;
        sunLight.shadow.camera.top = 42;
        sunLight.shadow.camera.bottom = -42;
        sunLight.shadow.bias = -0.0006;
        sunLight.shadow.normalBias = 0.035;
        sunLight.shadow.radius = 2.2;
        scene.add(sunLight);
        scene.add(sunLight.target);
        var rimLight = new THREE.DirectionalLight(0xffb47a, 0.62);
        rimLight.position.set(-22, 16, -18); scene.add(rimLight);
        var fillLight = new THREE.DirectionalLight(0x7fd4ff, 0.22);
        fillLight.position.set(12, 10, 24); scene.add(fillLight);

        // Six-lane coastal highway.
        var LANES = [-8.0, -4.8, -1.6, 1.6, 4.8, 8.0];
        var ROAD_W = 20.8;
        var scrollers = [];
        function addScroller(obj, wrap, factor, lodRange) {
            scrollers.push({ obj: obj, wrap: wrap, factor: factor == null ? 1 : factor, lodRange: lodRange || 0, baseX: obj.position.x, baseY: obj.position.y || 0, baseRotY: obj.rotation ? obj.rotation.y : 0 });
            scene.add(obj);
            return obj;
        }

        function curveAt(trackS) {
            return 0;
        }

        function roadCurveOffset(z) {
            return curveAt(distance - z);
        }

        function roadTangentAt(z) {
            var s = distance - z;
            return Math.atan((curveAt(s + 8) - curveAt(s - 8)) / 16);
        }

        // Textured sand and packed track.
        var sandTex = makeCanvasTexture(256, 256, function (g, w, h) {
            g.fillStyle = '#e9cb93'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 2600; i++) {
                var shade = 196 + Math.floor(Math.random() * 42);
                g.fillStyle = 'rgba(' + shade + ',' + (shade - 34) + ',' + (shade - 92) + ',' + (0.12 + Math.random() * 0.28) + ')';
                g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
            }
        }, 18, 48);
        var sand = new THREE.Mesh(
            new THREE.PlaneGeometry(300, 720, 20, 60),
            standard(0xffffff, { map: sandTex, roughness: 0.98 })
        );
        sand.rotation.x = -Math.PI / 2;
        sand.position.set(0, -0.55, -250); scene.add(sand);

        var trackTex = makeCanvasTexture(256, 512, function (g, w, h) {
            g.fillStyle = '#3a3e45'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 4800; i++) {
                var shade = 42 + Math.floor(Math.random() * 48);
                g.fillStyle = 'rgba(' + shade + ',' + (shade + 2) + ',' + (shade + 6) + ',' + (0.05 + Math.random() * 0.2) + ')';
                g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
            }
            // Faint tyre polish down the middle of every lane.
            g.fillStyle = 'rgba(18,20,24,0.2)';
            for (var lane = 0; lane < 6; lane++) {
                var cx = (lane + 0.5) * w / 5;
                g.fillRect(cx - 15, 0, 9, h);
                g.fillRect(cx + 6, 0, 9, h);
            }
        }, 1, 26);
        var shoulderMat = standard(0x9aa0a6, { roughness: 0.92 });
        var railMat = standard(0xc3c9cf, { metalness: 0.35, roughness: 0.45 });
        var railPostMat = standard(0x8d949c, { metalness: 0.3, roughness: 0.5 });
        var laneLineMat = new THREE.MeshBasicMaterial({ color: 0xf8f8f4, transparent: true, opacity: 0.82 });
        var edgeLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });

        var flatGroundMeshes = [];
        var track = new THREE.Mesh(
            new THREE.PlaneGeometry(ROAD_W, 500, 6, 120),
            standard(0xffffff, { map: trackTex, roughness: 0.96, metalness: 0.03 })
        );
        track.rotation.x = -Math.PI / 2;
        track.position.set(0, -0.025, -235);
        track.receiveShadow = true;
        scene.add(track);

        [-1, 1].forEach(function (side) {
            var shoulder = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 500), shoulderMat);
            shoulder.rotation.x = -Math.PI / 2;
            shoulder.position.set(side * (ROAD_W / 2 + 0.5), -0.02, -235);
            scene.add(shoulder);
            flatGroundMeshes.push(shoulder);

            var edge = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 500), edgeLineMat);
            edge.rotation.x = -Math.PI / 2;
            edge.position.set(side * (ROAD_W / 2 - 0.42), 0.006, -235);
            scene.add(edge);
            flatGroundMeshes.push(edge);

            var railX = side * (ROAD_W / 2 + 0.85);
            var rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 500), railMat);
            rail.position.set(railX, 0.72, -235);
            scene.add(rail);
            flatGroundMeshes.push(rail);
            var rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 500), railMat);
            rail2.position.set(railX, 0.42, -235);
            scene.add(rail2);
            flatGroundMeshes.push(rail2);
        });


        var wetSand = new THREE.Mesh(
            new THREE.PlaneGeometry(6.2, 500, 2, 80),
            standard(0xb9915f, { roughness: 0.62, metalness: 0.08 })
        );
        wetSand.rotation.x = -Math.PI / 2;
        wetSand.position.set(-13.0, -0.08, -235); scene.add(wetSand);

        // Ocean: a gently animated wave mesh plus foam and sun glints.
        var oceanGeo = new THREE.PlaneGeometry(160, 660, 24, 60);
        var oceanBase = new Float32Array(oceanGeo.attributes.position.array);
        var oceanUpdateT = 0;
        var ocean = new THREE.Mesh(oceanGeo, standard(0x1b87a8, {
            metalness: 0.42, roughness: 0.17, transparent: true, opacity: 0.94
        }));
        ocean.rotation.x = -Math.PI / 2;
        ocean.position.set(-96, -0.28, -245); scene.add(ocean);

        var glintMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false });
        for (var gl = 0; gl < 9; gl++) {
            var glint = new THREE.Mesh(new THREE.PlaneGeometry(3 + Math.random() * 8, 34 + Math.random() * 80), glintMat);
            glint.rotation.x = -Math.PI / 2;
            glint.position.set(-84 + Math.random() * 46, -0.24, -60 - Math.random() * 380);
            addScroller(glint, 440, 0.35);
        }

        var foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.68, depthWrite: false });
        for (var fo = 0; fo < 36; fo++) {
            var foam = new THREE.Mesh(new THREE.PlaneGeometry(2.5 + Math.random() * 6, 0.32 + Math.random() * 0.35), foamMat);
            foam.rotation.x = -Math.PI / 2;
            foam.position.set(-16.5 - Math.random() * 12, -0.25, -Math.random() * 340);
            addScroller(foam, 340, 0.6);
        }

        var elevationMeshT = 0;
        function deformElevationPlane(mesh) {
            var pos = mesh.geometry.attributes.position;
            for (var pi = 0; pi < pos.count; pi++) {
                var localY = pos.getY(pi);
                var worldZ = mesh.position.z - localY;
                var elev = elevationAt(distance - (worldZ - player.position.z));
                pos.setZ(pi, elev);
            }
            pos.needsUpdate = true;
        }
        function updateElevationMeshes() {
            if (!track || !sand || !wetSand) return;
            deformElevationPlane(track);
            deformElevationPlane(sand);
            deformElevationPlane(wetSand);
            track.geometry.computeVertexNormals();
            sand.geometry.computeVertexNormals();
            wetSand.geometry.computeVertexNormals();
        }
        function applyElevation(name) {
            elevationName = (name === 'hills' || name === 'mountains' || name === 'canyon') ? name : 'flat';
            var flat = elevationName === 'flat';
            for (var fi = 0; fi < flatGroundMeshes.length; fi++) flatGroundMeshes[fi].visible = flat;
            updateElevationMeshes();
        }

        function setRayTrace(on, force) {
            on = !!on;
            if (on === rayTraceEnabled && !force) return;
            rayTraceEnabled = on;
            if (on) {
                if (!rtEnvTexture && typeof document !== 'undefined') {
                    var envCanvas = document.createElement('canvas');
                    envCanvas.width = 512; envCanvas.height = 256;
                    var eg = envCanvas.getContext('2d');
                    var grad = eg.createLinearGradient(0, 0, 0, 256);
                    grad.addColorStop(0, '#2f6fa8');
                    grad.addColorStop(0.44, '#9bd7f2');
                    grad.addColorStop(0.56, '#ffd9a8');
                    grad.addColorStop(0.62, '#f3c88f');
                    grad.addColorStop(1, '#b98a55');
                    eg.fillStyle = grad; eg.fillRect(0, 0, 512, 256);
                    var sun = eg.createRadialGradient(360, 150, 4, 360, 150, 70);
                    sun.addColorStop(0, 'rgba(255,250,220,1)');
                    sun.addColorStop(1, 'rgba(255,220,150,0)');
                    eg.fillStyle = sun; eg.beginPath(); eg.arc(360, 150, 70, 0, Math.PI * 2); eg.fill();
                    rtEnvTexture = new THREE.CanvasTexture(envCanvas);
                    rtEnvTexture.mapping = THREE.EquirectangularReflectionMapping;
                    try { rtEnvTexture.colorSpace = THREE.SRGBColorSpace; } catch (e) {}
                }
                if (scene) scene.environment = null;
                if (ocean) {
                    ocean.material.envMap = rtEnvTexture || null;
                    ocean.material.envMapIntensity = 0.65;
                    ocean.material.roughness = 0.14;
                    ocean.material.metalness = 0.55;
                    ocean.material.needsUpdate = true;
                }
                if (track) {
                    track.material.envMap = rtEnvTexture || null;
                    track.material.envMapIntensity = 0.15;
                    track.material.metalness = 0.1;
                    track.material.roughness = 0.5;
                    track.material.needsUpdate = true;
                }
                if (player) {
                    player.traverse(function (child) {
                        if (!child.isMesh || !child.material) return;
                        var mats = Array.isArray(child.material) ? child.material : [child.material];
                        mats.forEach(function (mat) {
                            if (mat && mat.isMeshStandardMaterial) {
                                mat.envMap = rtEnvTexture || null;
                                mat.envMapIntensity = 1.1;
                                mat.needsUpdate = true;
                            }
                        });
                    });
                }
                if (typeof showGameToast === 'function') showGameToast('Ray tracing ON · press R to toggle');
            } else {
                if (scene) scene.environment = null;
                if (ocean) {
                    ocean.material.envMap = null;
                    ocean.material.envMapIntensity = 1;
                    ocean.material.roughness = 0.17;
                    ocean.material.metalness = 0.42;
                    ocean.material.needsUpdate = true;
                }
                if (track) {
                    track.material.envMap = null;
                    track.material.envMapIntensity = 1;
                    track.material.metalness = 0.03;
                    track.material.roughness = 0.96;
                    track.material.needsUpdate = true;
                }
                if (player) {
                    player.traverse(function (child) {
                        if (!child.isMesh || !child.material) return;
                        var mats = Array.isArray(child.material) ? child.material : [child.material];
                        mats.forEach(function (mat) {
                            if (mat && mat.isMeshStandardMaterial) {
                                mat.envMap = null;
                                mat.envMapIntensity = 1;
                                mat.needsUpdate = true;
                            }
                        });
                    });
                }
                if (typeof showGameToast === 'function') showGameToast('Ray tracing OFF');
            }
        }

        function applyTerrain(name) {
            var key = (name === 'desert' || name === 'snow' || name === 'night') ? name : 'coast';
            var p = TERRAIN_PALETTES[key];
            terrainName = key;
            terrainWaveScale = p.waveScale;
            scene.background.setHex(p.bg);
            scene.fog.color.setHex(p.fog);
            scene.fog.density = p.fogDensity;
            if (skyDome && skyDome.material) skyDome.material.color.setHex(p.skyTint);
            if (skyDome2 && skyDome2.material) skyDome2.material.color.setHex(p.skyTint);
            if (sand && sand.material) sand.material.color.setHex(p.sand);
            if (wetSand && wetSand.material) wetSand.material.color.setHex(p.wet);
            if (ocean && ocean.material) {
                ocean.material.color.setHex(p.ocean);
                ocean.material.opacity = p.oceanOpacity;
            }
            if (glintMat) { glintMat.color.setHex(p.glint); glintMat.opacity = p.glintOpacity; }
            if (foamMat) foamMat.opacity = p.foamOpacity;
            if (hemiLight) { hemiLight.color.setHex(p.hemiSky); hemiLight.groundColor.setHex(p.hemiGround); hemiLight.intensity = p.hemiIntensity; }
            if (ambientLight) { ambientLight.color.setHex(p.ambient); ambientLight.intensity = p.ambientIntensity; }
            if (sunLight) { sunLight.color.setHex(p.sun); sunLight.intensity = p.sunIntensity; }
            if (rimLight) { rimLight.color.setHex(p.rim); rimLight.intensity = p.rimIntensity; }
            if (fillLight) { fillLight.color.setHex(p.fill); fillLight.intensity = p.fillIntensity; }
            if (sunDisc) sunDisc.material.color.setHex(p.sunDisc);
            if (sunGlow) { sunGlow.material.color.setHex(p.sunGlow); sunGlow.material.opacity = p.sunGlowOpacity; }
            if (typeof cloudMat !== 'undefined' && cloudMat) { cloudMat.color.setHex(p.cloudTint); cloudMat.opacity = p.cloudOpacity; }
            for (var ti = 0; ti < cloudLayers.length; ti++) {
                var cluster = cloudLayers[ti];
                for (var ci = 0; ci < cluster.children.length; ci++) {
                    var sprite = cluster.children[ci];
                    if (sprite && sprite.material) {
                        sprite.material.color.setHex(p.cloudTint);
                    }
                }
            }
        }
        applyTerrain(terrainName);

        // Metal guardrail posts along both shoulders of the highway.
        [-1, 1].forEach(function (side) {
            var railX = side * (ROAD_W / 2 + 0.85);

            for (var pi = 0; pi < 26; pi++) {
                var guardPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), railPostMat);
                guardPost.position.set(railX, 0.45, 10 - pi * 10);
                var reflector = boxMesh(0.06, 0.1, 0.05, new THREE.MeshBasicMaterial({ color: 0xfff0b8 }));
                reflector.position.set(-side * 0.08, 0.32, 0);
                guardPost.add(reflector);
                addScroller(guardPost, 260);
            }
        });

        // Six-lane dashed dividers.
        [-4.8, -1.6, 1.6, 4.8].forEach(function (x) {
            for (var da = 0; da < 30; da++) {
                var dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 3.2), laneLineMat);
                dash.rotation.x = -Math.PI / 2;
                dash.position.set(x, 0.006, 8 - da * 17);
                dash.userData.roadMark = true;
                addScroller(dash, 500);
            }
        });

        // Highway lighting, overhead signs, and billboards.
        function makeStreetLight(side) {
            var g = new THREE.Group();
            var poleMat = standard(0xa8afb7, { metalness: 0.35, roughness: 0.45 });
            var pole = cylinderMesh(0.1, 0.14, 7.2, 8, poleMat);
            pole.position.y = 3.6; g.add(pole);
            var arm = boxMesh(2.0, 0.1, 0.1, poleMat);
            arm.position.set(-side * 0.95, 7.1, 0); g.add(arm);
            var lamp = boxMesh(0.62, 0.12, 0.28, new THREE.MeshBasicMaterial({ color: 0xfff04d }));
            lamp.position.set(-side * 1.9, 7.02, 0); g.add(lamp);
            return g;
        }
        for (var li = 0; li < 9; li++) {
            [-1, 1].forEach(function (side) {
                var lightPost = makeStreetLight(side);
                lightPost.position.set(side * (ROAD_W / 2 + 1.4), 0, 6 - li * 36);
                addScroller(lightPost, 324);
            });
        }

        function makeSignTexture(lines, bg, accent) {
            return makeCanvasTexture(512, 192, function (g, w, h) {
                g.fillStyle = bg; g.fillRect(0, 0, w, h);
                g.strokeStyle = '#f8f8f4'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
                g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
                g.font = 'bold 58px Arial, sans-serif';
                g.fillText(lines[0], w / 2, lines[1] ? 72 : h / 2);
                if (lines[1]) {
                    g.font = 'bold 36px Arial, sans-serif';
                    g.fillStyle = accent || '#d8f5d0';
                    g.fillText(lines[1], w / 2, 140);
                }
            });
        }

        function makeGantrySign() {
            var g = new THREE.Group();
            var beamMat = standard(0xa8afb7, { metalness: 0.35, roughness: 0.45 });
            [-1, 1].forEach(function (side) {
                var leg = cylinderMesh(0.16, 0.2, 8.4, 10, beamMat);
                leg.position.set(side * (ROAD_W / 2 + 1.35), 4.2, 0); g.add(leg);
            });
            var beam = boxMesh(ROAD_W + 3.2, 0.22, 0.22, beamMat);
            beam.position.set(0, 8.3, 0); g.add(beam);
            var panel = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 2.1), new THREE.MeshStandardMaterial({
                map: makeSignTexture(['BEACH 5', 'SUNSET COAST'], '#1f6b45'),
                roughness: 0.7, side: THREE.DoubleSide
            }));
            panel.position.set(0, 7.0, 0.06); g.add(panel);
            return g;
        }
        for (var gi = 0; gi < 2; gi++) {
            var gantry = makeGantrySign();
            gantry.position.set(0, 0, -64 - gi * 210);
            addScroller(gantry, 500);
        }

        function makeBillboard(text) {
            var g = new THREE.Group();
            var frameMat = standard(0x7a828a, { metalness: 0.3, roughness: 0.5 });
            [-1, 1].forEach(function (side) {
                var leg = boxMesh(0.18, 4.4, 0.18, frameMat);
                leg.position.set(side * 1.9, 2.2, 0); g.add(leg);
            });
            var back = boxMesh(5.6, 2.8, 0.14, frameMat);
            back.position.set(0, 4.1, -0.06); g.add(back);
            var board = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.6), new THREE.MeshStandardMaterial({
                map: makeSignTexture([text, 'LESSFUN'], '#b3121b', '#ffe6a7'),
                roughness: 0.7, side: THREE.DoubleSide
            }));
            board.position.set(0, 4.1, 0.04); g.add(board);
            return g;
        }
        var billboardTexts = ['SURF CO.', 'BEACH 5', 'COAST HWY'];
        for (var bi2 = 0; bi2 < 3; bi2++) {
            var billboard = makeBillboard(billboardTexts[bi2]);
            billboard.position.set(ROAD_W / 2 + 4.8, 0, -118 - bi2 * 140);
            billboard.rotation.y = 0.2;
            addScroller(billboard, 480);
        }

        function makePalm() {
            var g = new THREE.Group();
            var trunkMat = standard(0x8b5a2b, { roughness: 0.96 });
            var curve = (Math.random() - 0.5) * 0.5;
            for (var t = 0; t < 7; t++) {
                var radius = 0.28 - t * 0.026;
                var segment = cylinderMesh(radius * 0.82, radius, 0.9, 7, trunkMat);
                segment.position.set(curve * (t / 6) * (t / 6) * 1.6, 0.45 + t * 0.82, 0);
                segment.rotation.z = -curve * 0.09;
                g.add(segment);
            }

            var topX = curve * 1.6;
            var topY = 6.0;
            for (var co = 0; co < 3; co++) {
                var coconut = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), standard(0x5a3b20, { roughness: 0.9 }));
                coconut.position.set(topX + Math.cos(co * 2.1) * 0.26, topY - 0.3, Math.sin(co * 2.1) * 0.26);
                g.add(coconut);
            }

            var leafShape = new THREE.Shape();
            leafShape.moveTo(0, 0);
            leafShape.bezierCurveTo(0.55, 0.34, 1.55, 0.28, 2.45, 0);
            leafShape.bezierCurveTo(1.55, -0.28, 0.55, -0.34, 0, 0);
            var leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.045, bevelEnabled: false });
            var leafMat = standard(0x2f9e44, { roughness: 0.78 });
            var leafMatDark = standard(0x1f7a35, { roughness: 0.8 });
            for (var li = 0; li < 9; li++) {
                var pivot = new THREE.Group();
                pivot.position.set(topX, topY, 0);
                pivot.rotation.y = li / 9 * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
                var leafPivot = new THREE.Group();
                leafPivot.rotation.z = -0.12 - Math.random() * 0.2;
                var leaf = new THREE.Mesh(leafGeo, li % 2 ? leafMat : leafMatDark);
                leaf.rotation.x = -Math.PI / 2;
                leaf.scale.set(0.9 + Math.random() * 0.25, 1, 1);
                leafPivot.add(leaf);
                pivot.add(leafPivot);
                g.add(pivot);
            }
            return g;
        }

        function makeUmbrellaTexture(baseColor) {
            return makeCanvasTexture(128, 64, function (g, w, h) {
                var base = '#' + Number(baseColor).toString(16).padStart(6, '0');
                g.fillStyle = base; g.fillRect(0, 0, w, h);
                g.fillStyle = 'rgba(255,250,240,0.9)';
                for (var i = 0; i < 8; i += 2) g.fillRect(i * w / 8, 0, w / 8, h);
                g.fillStyle = 'rgba(0,0,0,0.08)';
                for (var j = 0; j < 8; j++) g.fillRect(j * w / 8, 0, 2, h);
            });
        }

        function makeLounger(color) {
            var g = new THREE.Group();
            var frameMat = standard(0xe9ecef, { roughness: 0.55 });
            var fabricMat = standard(color, { roughness: 0.82 });
            for (var i = 0; i < 4; i++) {
                var leg = boxMesh(0.06, 0.34, 0.06, frameMat);
                leg.position.set(i % 2 ? 0.38 : -0.38, 0.17, i < 2 ? -0.68 : 0.68);
                g.add(leg);
            }
            var seat = boxMesh(0.86, 0.08, 1.55, fabricMat);
            seat.position.set(0, 0.38, 0); g.add(seat);
            var back = boxMesh(0.86, 0.08, 0.7, fabricMat);
            back.position.set(0, 0.58, -0.98); back.rotation.x = -0.55; g.add(back);
            return g;
        }

        function makeUmbrellaCluster(index) {
            var g = new THREE.Group();
            var pole = cylinderMesh(0.045, 0.06, 2.9, 8, standard(0xf7f3e8, { roughness: 0.7 }));
            pole.position.y = 1.45; g.add(pole);
            var base = cylinderMesh(0.24, 0.3, 0.12, 10, standard(0x6b7280, { roughness: 0.8 }));
            base.position.y = 0.06; g.add(base);

            var color = umbrellaColor != null ? umbrellaColor : [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xff9f1c][index % 5];
            var canopy = new THREE.Mesh(
                new THREE.ConeGeometry(1.95, 0.68, 16, 1, true),
                new THREE.MeshStandardMaterial({
                    map: makeUmbrellaTexture(color), color: 0xffffff, side: THREE.DoubleSide,
                    roughness: 0.62, metalness: 0.02
                })
            );
            canopy.position.y = 2.9; g.add(canopy);
            var cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), standard(0xfff3d6));
            cap.position.y = 3.24; g.add(cap);

            var lounger = makeLounger(color);
            lounger.position.set(1.5, 0, 0.85);
            lounger.rotation.y = -0.2;
            g.add(lounger);
            var towel = boxMesh(1.15, 0.03, 1.7, standard(color, { roughness: 0.95 }));
            towel.position.set(-1.15, 0.02, 0.65);
            towel.rotation.y = 0.18; g.add(towel);
            var cooler = boxMesh(0.52, 0.36, 0.34, standard(0xe5e7eb, { roughness: 0.55 }));
            cooler.position.set(-1.7, 0.18, -0.2); g.add(cooler);
            var lid = boxMesh(0.54, 0.07, 0.36, standard(0x118ab2, { roughness: 0.5 }));
            lid.position.set(-1.7, 0.39, -0.2); g.add(lid);
            return g;
        }

        for (var pa = 0; pa < (isMobileDevice ? 10 : 14); pa++) {
            var palm = makePalm();
            palm.position.set(8.5 + Math.random() * 4.8, 0, 12 - pa * 18);
            palm.rotation.y = Math.random() * Math.PI * 2;
            var palmScale = 0.82 + Math.random() * 0.3;
            palm.scale.set(palmScale, palmScale, palmScale);
            addScroller(palm, 252, 1, 190);
        }

        // Pastel art-deco skyline along the beach side. Low-poly boxes keep the
        // Miami/GTA-style silhouette cheap while still adding depth to the view.
        function makeSkylineBuilding(index) {
            var g = new THREE.Group();
            var palette = [0xf3c6c8, 0xf6dfb8, 0xbfe3dc, 0xc9d3f2, 0xf1b8d8, 0xe8d3a9];
            var bodyMat = standard(palette[index % palette.length], { roughness: 0.72, metalness: 0.04 });
            var neonMat = new THREE.MeshBasicMaterial({ color: index % 3 === 0 ? 0x5fe0ff : (index % 3 === 1 ? 0xff8fd0 : 0xffd166) });
            var width = 4.5 + (index % 4) * 1.4;
            var depth = 4 + (index % 3) * 1.3;
            var height = 7 + (index % 5) * 3.2;
            var body = boxMesh(width, height, depth, bodyMat);
            body.position.y = height / 2;
            g.add(body);
            var crown = boxMesh(width * 0.52, 2.2 + (index % 3), depth * 0.7, bodyMat);
            crown.position.y = height + crown.geometry.parameters.height / 2;
            g.add(crown);
            var rail = boxMesh(width * 1.02, 0.16, 0.16, neonMat);
            rail.position.set(0, height - 0.5, depth / 2 + 0.05);
            g.add(rail);
            var stripe = boxMesh(width * 0.08, height * 0.82, 0.08, neonMat);
            stripe.position.set(width * 0.34, height * 0.46, depth / 2 + 0.05);
            g.add(stripe);
            return g;
        }

        for (var bi = 0; bi < (isMobileDevice ? 8 : 18); bi++) {
            var bldg = makeSkylineBuilding(bi);
            bldg.position.set(34 + (bi % 4) * 7.5, 0, 20 - bi * 31);
            bldg.rotation.y = (bi % 2 ? -1 : 1) * 0.08;
            addScroller(bldg, 560, 1, 380);
        }

        // Real city district: storefronts, sidewalks, cross streets, and overpasses.
        var citySidewalk = boxMesh(6.5, 0.1, 500, standard(0x9aa0a6, { roughness: 0.9 }));
        citySidewalk.position.set(16.2, 0.04, -235);
        scene.add(citySidewalk);
        var curb = boxMesh(0.28, 0.22, 500, standard(0xd7dde5, { roughness: 0.8 }));
        curb.position.set(12.95, 0.11, -235);
        scene.add(curb);

        function makeShop(index) {
            var g = new THREE.Group();
            var palette = [0xe8c7a8, 0xb8d8d0, 0xe9b9c7, 0xc8c6e8, 0xf2dfb0, 0xb7d7ea];
            var w = 7 + (index % 3) * 1.8;
            var d = 5.5 + (index % 2) * 1.8;
            var h = 5.5 + (index % 4) * 1.8;
            var bodyMat = standard(palette[index % palette.length], { roughness: 0.78, metalness: 0.04 });
            var body = boxMesh(w, h, d, bodyMat); body.position.y = h / 2; g.add(body);
            var roof = boxMesh(w * 0.82, 0.35, d * 0.82, standard(0x39424a, { roughness: 0.7 }));
            roof.position.y = h + 0.17; g.add(roof);
            var windowMat = new THREE.MeshBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.82 });
            var windowDark = new THREE.MeshBasicMaterial({ color: 0x16303c, transparent: true, opacity: 0.86 });
            for (var wr = 0; wr < 3; wr++) {
                for (var wc = 0; wc < 2; wc++) {
                    var win = boxMesh(0.08, 1.15, 1.6, (wr + wc + index) % 4 === 0 ? windowDark : windowMat);
                    win.position.set(-w / 2 - 0.04, 1.9 + wr * 1.45, -d * 0.25 + wc * 2.3);
                    g.add(win);
                }
            }
            var door = boxMesh(0.09, 2.1, 1.1, windowDark);
            door.position.set(-w / 2 - 0.05, 1.05, d * 0.28); g.add(door);
            var awningMat = new THREE.MeshBasicMaterial({ color: index % 2 ? 0xff5a5a : 0x54d6b0 });
            var awning = boxMesh(0.16, 0.18, d * 0.72, awningMat);
            awning.position.set(-w / 2 - 0.45, 2.95, 0); g.add(awning);
            var sign = boxMesh(0.08, 0.85, w * 0.62, new THREE.MeshBasicMaterial({ color: index % 3 === 0 ? 0x5fe0ff : (index % 3 === 1 ? 0xff8fd0 : 0xffd166) }));
            sign.position.set(-w / 2 - 0.08, h - 0.85, 0); g.add(sign);
            return g;
        }

        for (var sh = 0; sh < (isMobileDevice ? 7 : (lowPowerDevice ? 10 : 16)); sh++) {
            var shop = makeShop(sh);
            shop.position.set(22 + (sh % 3) * 5.5, 0, 8 - sh * 36);
            shop.rotation.y = 0;
            addScroller(shop, 576, 1, 230);
        }

        function makeCrossStreet(index) {
            var g = new THREE.Group();
            var asphalt = new THREE.Mesh(new THREE.PlaneGeometry(31, 8.5), standard(0x30343a, { roughness: 0.94 }));
            asphalt.rotation.x = -Math.PI / 2;
            asphalt.position.set(24, 0.025, 0); g.add(asphalt);
            for (var l = 0; l < 4; l++) {
                var stripe = new THREE.Mesh(new THREE.PlaneGeometry(31, 0.12), new THREE.MeshBasicMaterial({ color: 0xf4f1d5 }));
                stripe.rotation.x = -Math.PI / 2;
                stripe.position.set(24, 0.04, -2.1 + l * 1.4); g.add(stripe);
            }
            return g;
        }
        for (var cs = 0; cs < (isMobileDevice ? 3 : 4); cs++) {
            var street = makeCrossStreet(cs);
            street.position.set(0, 0, -20 - cs * 168);
            addScroller(street, 672, 1, 270);
        }

        function makeOverpass(index) {
            var g = new THREE.Group();
            var deckMat = standard(0x555d66, { roughness: 0.9, metalness: 0.12 });
            var deck = boxMesh(48, 0.8, 4.2, deckMat);
            deck.position.set(0, 7.2, 0); g.add(deck);
            var railMat = standard(0xd9e0e7, { metalness: 0.4, roughness: 0.45 });
            [-1, 1].forEach(function (side) {
                var rail = boxMesh(48, 0.18, 0.15, railMat);
                rail.position.set(0, 8.1, side * 1.95); g.add(rail);
                var col = boxMesh(1.0, 7.2, 1.4, deckMat);
                col.position.set(side * 11.5, 3.6, 0); g.add(col);
            });
            var sign = boxMesh(7.2, 1.15, 0.18, new THREE.MeshBasicMaterial({ color: 0x1f8f5f }));
            sign.position.set(0, 7.9, 2.2); g.add(sign);
            return g;
        }
        for (var ov = 0; ov < (isMobileDevice ? 2 : 3); ov++) {
            var bridge = makeOverpass(ov);
            bridge.position.set(0, 0, -90 - ov * 240);
            addScroller(bridge, 720, 1, 340);
        }

        for (var sl = 0; sl < (isMobileDevice ? 8 : 12); sl++) {
            var cityLamp = new THREE.Group();
            var pole = cylinderMesh(0.07, 0.1, 6.2, 8, standard(0x2e353c, { metalness: 0.6, roughness: 0.4 }));
            pole.position.y = 3.1; cityLamp.add(pole);
            var arm = boxMesh(1.6, 0.08, 0.08, standard(0x2e353c, { metalness: 0.6 }));
            arm.position.set(-0.75, 6.1, 0); cityLamp.add(arm);
            var head = boxMesh(0.7, 0.16, 0.3, new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
            head.position.set(-1.45, 6.05, 0); cityLamp.add(head);
            cityLamp.position.set(13.9, 0, -8 - sl * 44);
            addScroller(cityLamp, 528, 1, 230);
        }

        function makeParkedCar(index) {
            var g = new THREE.Group();
            var palette = [0x5f6f7e, 0x8c4a4a, 0x4d6b5d, 0x8a7a52, 0x5a4d72, 0x9a9a9a];
            var bodyMat = standard(palette[index % palette.length], { metalness: 0.5, roughness: 0.34 });
            var body = boxMesh(1.82, 0.52, 4.0, bodyMat); body.position.y = 0.48; g.add(body);
            var cabin = boxMesh(1.58, 0.42, 1.85, standard(0x18323d, { metalness: 0.6, roughness: 0.2, transparent: true, opacity: 0.86 }));
            cabin.position.set(0, 0.9, 0.1); g.add(cabin);
            var tire = standard(0x141619, { roughness: 0.9 });
            [[-0.82, -1.25], [0.82, -1.25], [-0.82, 1.3], [0.82, 1.3]].forEach(function (p) {
                var wheel = cylinderMesh(0.3, 0.3, 0.22, 10, tire);
                wheel.rotation.z = Math.PI / 2;
                wheel.position.set(p[0], 0.3, p[1]); g.add(wheel);
            });
            return g;
        }
        for (var pc = 0; pc < (isMobileDevice ? 5 : (lowPowerDevice ? 6 : 9)); pc++) {
            var parked = makeParkedCar(pc);
            parked.position.set(18.2, 0, -10 - pc * 62);
            addScroller(parked, 558, 1, 230);
        }

        function makeTrafficLight() {
            var g = new THREE.Group();
            var poleMat = standard(0x2d333a, { metalness: 0.55, roughness: 0.4 });
            var pole = cylinderMesh(0.09, 0.11, 5.2, 8, poleMat); pole.position.y = 2.6; g.add(pole);
            var arm = boxMesh(2.1, 0.1, 0.1, poleMat); arm.position.set(-1.0, 5.1, 0); g.add(arm);
            var housing = boxMesh(0.38, 1.0, 0.32, standard(0x14181c, { roughness: 0.7 }));
            housing.position.set(-2.0, 4.85, 0); g.add(housing);
            var colors = [0xff3b3b, 0xffc24a, 0x54ff9f];
            for (var li = 0; li < 3; li++) {
                var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: colors[li] }));
                lamp.position.set(-2.0, 5.18 - li * 0.28, 0.17); g.add(lamp);
            }
            return g;
        }
        for (var tl = 0; tl < 4; tl++) {
            var light = makeTrafficLight();
            light.position.set(12.4, 0, -18 - tl * 168);
            addScroller(light, 672, 1, 270);
        }

        function makeBusStop(index) {
            var g = new THREE.Group();
            var frameMat = standard(0x303840, { metalness: 0.6, roughness: 0.4 });
            var glassMat = new THREE.MeshStandardMaterial({ color: 0xa8dff0, metalness: 0.2, roughness: 0.12, transparent: true, opacity: 0.24, side: THREE.DoubleSide });
            var roof = boxMesh(4.0, 0.15, 1.5, frameMat); roof.position.y = 2.6; g.add(roof);
            [-1.9, 1.9].forEach(function (x) {
                var post = boxMesh(0.1, 2.6, 0.1, frameMat); post.position.set(x, 1.3, 0.55); g.add(post);
            });
            var back = boxMesh(3.9, 2.1, 0.06, glassMat); back.position.set(0, 1.25, 0.62); g.add(back);
            var bench = boxMesh(3.1, 0.12, 0.55, standard(0x5b4a32, { roughness: 0.8 })); bench.position.set(0, 0.55, 0); g.add(bench);
            var signTex = makeCanvasTexture(256, 80, function (cg, w, h) {
                cg.fillStyle = '#123e59'; cg.fillRect(0, 0, w, h);
                cg.fillStyle = '#ffffff'; cg.font = 'bold 34px Arial'; cg.textAlign = 'center'; cg.textBaseline = 'middle';
                cg.fillText('BUS · OCEAN DR', w / 2, h / 2);
            });
            var sign = boxMesh(2.5, 0.75, 0.08, new THREE.MeshBasicMaterial({ map: signTex }));
            sign.position.set(0, 2.95, 0.7); g.add(sign);
            return g;
        }
        for (var bs = 0; bs < 3; bs++) {
            var stop = makeBusStop(bs);
            stop.position.set(15.6, 0, -42 - bs * 184);
            addScroller(stop, 552, 1, 230);
        }

        function makeCitySign(text, color) {
            var g = new THREE.Group();
            var tex = makeCanvasTexture(384, 96, function (cg, w, h) {
                cg.fillStyle = '#0c1620'; cg.fillRect(0, 0, w, h);
                cg.strokeStyle = color; cg.lineWidth = 5; cg.strokeRect(5, 5, w - 10, h - 10);
                cg.fillStyle = '#eafaff'; cg.font = 'bold 32px Arial'; cg.textAlign = 'center'; cg.textBaseline = 'middle';
                cg.fillText(text, w / 2, h / 2);
            });
            var board = boxMesh(5.8, 1.45, 0.12, new THREE.MeshBasicMaterial({ map: tex }));
            board.position.y = 4.7; g.add(board);
            [-2.1, 2.1].forEach(function (x) {
                var post = boxMesh(0.12, 4.0, 0.12, standard(0x3a424a, { metalness: 0.5 }));
                post.position.set(x, 2.0, 0); g.add(post);
            });
            return g;
        }
        var citySignNames = [['OCEAN DRIVE', '#5fe0ff'], ['NEON BOULEVARD', '#ff8fd0'], ['MARINA DISTRICT', '#ffd166']];
        for (var csg = 0; csg < 6; csg++) {
            var sn = citySignNames[csg % citySignNames.length];
            var citySign = makeCitySign(sn[0], sn[1]);
            citySign.position.set(17.2, 0, -70 - csg * 104);
            addScroller(citySign, 624, 1, 260);
        }

        for (var ui = 0; ui < (isMobileDevice ? 6 : 8); ui++) {
            var umb = makeUmbrellaCluster(ui);
            umb.position.set(10.8 + (ui % 2) * 1.5 + Math.random() * 0.8, 0, -6 - ui * 58);
            umb.rotation.y = Math.random() * Math.PI * 2;
            umb.scale.setScalar(0.82);
            addScroller(umb, 464, 1, 190);
        }

        // Rocks and driftwood along the shoreline.
        var rockMat = standard(0x7d7f86, { roughness: 0.92, metalness: 0.05 });
        var rockGeo = new THREE.DodecahedronGeometry(1, 0);
        for (var ro = 0; ro < 14; ro++) {
            var rock = new THREE.Mesh(rockGeo, rockMat);
            var rs = 0.35 + Math.random() * 0.9;
            rock.scale.set(rs * 1.2, rs * 0.7, rs);
            rock.rotation.set(Math.random(), Math.random(), Math.random());
            rock.position.set(-12.5 - Math.random() * 7, 0.05, -Math.random() * 360);
            addScroller(rock, 360, 0.8, 260);
        }
        var driftMat = standard(0x9a7248, { roughness: 0.95 });
        for (var dr = 0; dr < 8; dr++) {
            var drift = cylinderMesh(0.11, 0.2, 2.4 + Math.random() * 2, 6, driftMat);
            drift.rotation.z = Math.PI / 2;
            drift.rotation.y = Math.random() * 0.7;
            drift.position.set(12 + Math.random() * 8, 0.14, -Math.random() * 320);
            addScroller(drift, 320, 1, 250);
        }

        // Lifeguard tower and beach flags.
        var tower = new THREE.Group();
        var towerWood = standard(0xd9b382, { roughness: 0.85 });
        for (var tl = 0; tl < 4; tl++) {
            var beam = boxMesh(0.16, 3.1, 0.16, towerWood);
            beam.position.set(tl % 2 ? 1.1 : -1.1, 1.55, tl < 2 ? -1.1 : 1.1);
            tower.add(beam);
        }
        var cabin = boxMesh(2.7, 1.5, 2.2, standard(0xf4f1de, { roughness: 0.7 }));
        cabin.position.y = 3.2; tower.add(cabin);
        var towerRoof = boxMesh(3.1, 0.16, 2.6, standard(0xef476f, { roughness: 0.7 }));
        towerRoof.position.y = 4.02; tower.add(towerRoof);
        var towerGlass = boxMesh(2.3, 0.5, 0.06, standard(0x0b3a44, { metalness: 0.6, roughness: 0.1 }));
        towerGlass.position.set(0, 3.35, 1.12); tower.add(towerGlass);
        tower.position.set(18, 0, -86);
        addScroller(tower, 420);

        // Gulls gliding over the beach.
        var birds = [];
        var birdMat = new THREE.MeshBasicMaterial({ color: 0x2b2d42, side: THREE.DoubleSide });
        for (var bi = 0; bi < 9; bi++) {
            var bird = new THREE.Group();
            var wingGeo = new THREE.BufferGeometry();
            wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1.2, 0.18, 0.35, 0.2, 0, 0.6], 3));
            wingGeo.computeVertexNormals();
            var wingL = new THREE.Mesh(wingGeo, birdMat);
            var wingR = new THREE.Mesh(wingGeo, birdMat);
            wingR.scale.x = -1;
            bird.add(wingL); bird.add(wingR);
            bird.userData.wings = [wingL, wingR];
            bird.userData.flap = Math.random() * Math.PI * 2;
            bird.position.set(-58 + Math.random() * 105, 12 + Math.random() * 13, -30 - Math.random() * 300);
            bird.scale.setScalar(0.65 + Math.random() * 0.45);
            addScroller(bird, 400, 0.24);
            birds.push(bird);
        }

        // Shells and starfish give the sand motion cues.
        var shellGeo = new THREE.SphereGeometry(0.11, 6, 6);
        var shellMat = standard(0xfff2e2, { roughness: 0.5 });
        var starGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.035, 5);
        var starMat = standard(0xff8fa3, { roughness: 0.6 });
        for (var sh = 0; sh < 80; sh++) {
            var shell = new THREE.Mesh(sh < 64 ? shellGeo : starGeo, sh < 64 ? shellMat : starMat);
            var shellX = sh % 3 === 0
                ? (-11.6 - Math.random() * 3.2)
                : (ROAD_W / 2 + 1.8 + Math.random() * 7.2);
            shell.position.set(shellX, 0.06, -Math.random() * 480);
            var ss = 0.7 + Math.random() * 0.8;
            shell.scale.set(ss, ss, ss);
            addScroller(shell, 480);
        }

        // ---------------------------------------------------------------
        // Car construction
        // ---------------------------------------------------------------
        var BODY_SPECS = {
            classic: { len: 3.2, width: 1.72, ride: 0.14, hood: 0.5, deck: 0.46, cabinZ: 0.05, cabinLen: 1.35, cabinH: 0.44, cabinW: 1.28, roof: true, spoiler: false },
            buggy: { len: 3.0, width: 1.86, ride: 0.36, hood: 0.46, deck: 0.42, cabinZ: 0.12, cabinLen: 1.15, cabinH: 0.3, cabinW: 1.3, roof: false, cage: true, fenders: true, bigWheels: true, spoiler: false },
            wagon: { len: 3.55, width: 1.78, ride: 0.16, hood: 0.48, deck: 0.5, cabinZ: 0.12, cabinLen: 2.05, cabinH: 0.62, cabinW: 1.32, roof: true, rack: true, spoiler: false },
            truck: { len: 3.75, width: 1.86, ride: 0.26, hood: 0.54, deck: 0.35, cabinZ: -0.28, cabinLen: 1.15, cabinH: 0.62, cabinW: 1.48, roof: true, bed: true, spoiler: false },
            racer: { len: 3.55, width: 1.92, ride: 0.08, hood: 0.42, deck: 0.38, cabinZ: 0.18, cabinLen: 1.3, cabinH: 0.36, cabinW: 1.18, roof: true, spoiler: true, stripe: true },
            van: { len: 3.55, width: 1.9, ride: 0.2, hood: 0.48, deck: 0.5, cabinZ: 0.2, cabinLen: 2.25, cabinH: 0.8, cabinW: 1.48, roof: true, spoiler: false },
            roadster: { len: 3.05, width: 1.76, ride: 0.1, hood: 0.42, deck: 0.38, cabinZ: 0.18, cabinLen: 0.95, cabinH: 0.28, cabinW: 1.24, roof: false, windshield: true, spoiler: false },
            muscle: { len: 3.55, width: 1.98, ride: 0.12, hood: 0.5, deck: 0.46, cabinZ: 0.1, cabinLen: 1.42, cabinH: 0.4, cabinW: 1.3, roof: true, scoop: true, spoiler: true, stripe: true },
            limo: { len: 4.75, width: 1.86, ride: 0.16, hood: 0.5, deck: 0.52, cabinZ: 0.18, cabinLen: 3.1, cabinH: 0.54, cabinW: 1.34, roof: true, spoiler: false },
            cyber: { len: 3.65, width: 2.0, ride: 0.08, hood: 0.36, deck: 0.34, cabinZ: 0.02, cabinLen: 1.65, cabinH: 0.48, cabinW: 1.46, roof: true, wedge: true, lightBar: true, spoiler: true },
            retro: { len: 3.35, width: 1.82, ride: 0.14, hood: 0.5, deck: 0.5, cabinZ: 0.1, cabinLen: 1.45, cabinH: 0.44, cabinW: 1.3, roof: true, fins: true, spoiler: false },
            taxi: { len: 3.5, width: 1.8, ride: 0.15, hood: 0.5, deck: 0.5, cabinZ: 0.08, cabinLen: 1.65, cabinH: 0.52, cabinW: 1.32, roof: true, taxi: true, spoiler: false },
            suv: { len: 3.9, width: 2.02, ride: 0.3, hood: 0.6, deck: 0.52, cabinZ: 0.02, cabinLen: 2.2, cabinH: 0.8, cabinW: 1.58, roof: true, rack: true, spoiler: false },
            monster: { len: 3.45, width: 2.06, ride: 0.62, hood: 0.56, deck: 0.5, cabinZ: -0.05, cabinLen: 1.25, cabinH: 0.5, cabinW: 1.5, roof: true, fenders: true, bigWheels: true, spoiler: false },
            phantom: { len: 3.8, width: 1.96, ride: 0.07, hood: 0.4, deck: 0.38, cabinZ: 0.16, cabinLen: 1.5, cabinH: 0.38, cabinW: 1.24, roof: true, wedge: true, spoiler: true, stripe: true },
            f1: { len: 4.7, width: 1.55, ride: 0.05, hood: 0.22, deck: 0.24, cabinZ: 0.05, cabinLen: 0.95, cabinH: 0.26, cabinW: 0.72, roof: false, windshield: true, spoiler: true, f1: true },
            bus: { len: 11.8, width: 2.55, ride: 0.3, hood: 0.84, deck: 0.76, cabinZ: 0.65, cabinLen: 9.0, cabinH: 1.62, cabinW: 2.3, roof: true, bus: true },
            semi: { len: 13.0, width: 2.45, ride: 0.3, hood: 0.72, deck: 0.6, cabinZ: -4.2, cabinLen: 1.8, cabinH: 1.15, cabinW: 2.05, roof: true, bed: true, semi: true },
            gt: { len: 4.15, width: 1.98, ride: 0.06, hood: 0.34, deck: 0.35, cabinZ: 0.15, cabinLen: 1.65, cabinH: 0.4, cabinW: 1.3, roof: true, wedge: true, spoiler: true, stripe: true, lightBar: true },
            super: { len: 4.3, width: 2.06, ride: 0.045, hood: 0.3, deck: 0.3, cabinZ: 0.08, cabinLen: 1.8, cabinH: 0.36, cabinW: 1.34, roof: true, wedge: true, spoiler: true, fenders: true, lightBar: true },
            offroad: { len: 4.0, width: 2.08, ride: 0.4, hood: 0.6, deck: 0.52, cabinZ: -0.05, cabinLen: 1.8, cabinH: 0.68, cabinW: 1.58, roof: true, cage: true, fenders: true, bigWheels: true, rack: true, lightBar: true, spoiler: false },
            beater: { len: 3.4, width: 1.8, ride: 0.2, hood: 0.46, deck: 0.48, cabinZ: 0.08, cabinLen: 1.8, cabinH: 0.5, cabinW: 1.3, roof: true, spoiler: false }
        };

        function makeBodyMesh(spec, material) {
            var L = spec.len / 2;
            var h = Math.max(0.34, spec.hood);
            var shape = new THREE.Shape();
            shape.moveTo(-L, 0.26);
            shape.lineTo(-L + 0.055, h * 0.72);
            shape.quadraticCurveTo(-L * 0.74, h, -L * 0.25, h + 0.03);
            shape.lineTo(L * 0.42, spec.deck);
            shape.quadraticCurveTo(L * 0.9, spec.deck + 0.02, L - 0.03, spec.deck - 0.14);
            shape.lineTo(L, 0.28);
            shape.lineTo(L - 0.06, 0.14);
            shape.lineTo(-L + 0.06, 0.14);
            shape.closePath();
            var geo = new THREE.ExtrudeGeometry(shape, {
                depth: spec.width, bevelEnabled: true, bevelSize: 0.045,
                bevelThickness: 0.045, bevelSegments: 2, steps: 1
            });
            geo.translate(0, 0, -spec.width / 2);
            geo.rotateY(-Math.PI / 2);
            var mesh = new THREE.Mesh(geo, material);
            mesh.position.y = spec.ride;
            return mesh;
        }

        function makeCabin(spec, glassMat, bodyMat) {
            var group = new THREE.Group();
            var cLen = spec.cabinLen;
            var cW = spec.cabinW;
            var cH = spec.cabinH;
            var shape = new THREE.Shape();
            if (spec.wedge) {
                shape.moveTo(-cLen / 2, 0);
                shape.lineTo(cLen / 2, 0);
                shape.lineTo(cLen * 0.18, cH);
                shape.lineTo(-cLen * 0.42, cH * 0.82);
            } else if (spec.bed) {
                shape.moveTo(-cLen / 2, 0);
                shape.lineTo(cLen / 2, 0);
                shape.lineTo(cLen * 0.42, cH);
                shape.lineTo(-cLen * 0.5, cH * 0.96);
            } else {
                shape.moveTo(-cLen / 2, 0);
                shape.lineTo(cLen / 2, 0);
                shape.lineTo(cLen * 0.32, cH);
                shape.lineTo(-cLen * 0.4, cH * 0.94);
            }
            var geo = new THREE.ExtrudeGeometry(shape, {
                depth: cW, bevelEnabled: true, bevelSize: 0.025,
                bevelThickness: 0.025, bevelSegments: 1, steps: 1
            });
            geo.translate(0, 0, -cW / 2);
            geo.rotateY(-Math.PI / 2);
            var cabin = new THREE.Mesh(geo, glassMat);
            cabin.position.set(0, spec.ride + spec.hood * 0.94, spec.cabinZ);
            group.add(cabin);

            if (!spec.roof) {
                // Windshield and pillars only.
                var windshield = boxMesh(cW * 0.92, 0.38, 0.05, glassMat);
                windshield.position.set(0, spec.ride + spec.hood + cH * 0.42, spec.cabinZ - cLen * 0.4);
                windshield.rotation.x = -0.22;
                group.add(windshield);
                return group;
            }

            var roofY = spec.ride + spec.hood * 0.94 + cH;
            var roof = boxMesh(cW + 0.04, 0.07, cLen * 0.7, bodyMat);
            roof.position.set(0, roofY, spec.cabinZ + cLen * 0.02);
            group.add(roof);

            // Pillars break up the glass and add structure.
            var pillarMat = standard(0x1c252c, { metalness: 0.4, roughness: 0.5 });
            [-1, 1].forEach(function (side) {
                [-0.36, 0.36].forEach(function (frontBack) {
                    var pillar = boxMesh(0.055, cH, 0.055, pillarMat);
                    pillar.position.set(side * (cW / 2 - 0.04), spec.ride + spec.hood * 0.94 + cH / 2, spec.cabinZ + frontBack * cLen);
                    pillar.rotation.x = frontBack > 0 ? 0.12 : -0.08;
                    group.add(pillar);
                });
            });
            return group;
        }

        function makeWheel(radius, width, rimColor, rainbow) {
            var g = new THREE.Group();
            var tireMat = standard(0x141619, { roughness: 0.92, metalness: 0.02 });
            var tire = cylinderMesh(radius, radius, width, 18, tireMat);
            tire.rotation.z = Math.PI / 2; g.add(tire);

            var rimMat = rimColor != null
                ? standard(rimColor, { metalness: 0.85, roughness: 0.22, emissive: rimColor, emissiveIntensity: 0.18 })
                : standard(0x9aa1a9, { metalness: 0.7, roughness: 0.3 });
            var rim = cylinderMesh(radius * 0.64, radius * 0.64, width + 0.025, 16, rimMat);
            rim.rotation.z = Math.PI / 2; g.add(rim);
            var hub = cylinderMesh(radius * 0.2, radius * 0.2, width + 0.04, 12, standard(0x2b2f36, { metalness: 0.8, roughness: 0.25 }));
            hub.rotation.z = Math.PI / 2; g.add(hub);

            for (var s = 0; s < 6; s++) {
                var spoke = boxMesh(radius * 0.08, radius * 1.05, 0.045, rimMat);
                spoke.rotation.x = s / 6 * Math.PI;
                g.add(spoke);
            }
            if (rainbow) {
                g.userData.rainbow = true;
                g.userData.rimMaterial = rimMat;
            }
            return g;
        }

        function makeEngine(style, color, spec) {
            var g = new THREE.Group();
            var glow = color != null ? color : 0xff9f1c;
            var glowMat = new THREE.MeshBasicMaterial({ color: glow });
            var chromeMat = standard(0xd9e2ec, { metalness: 0.92, roughness: 0.18 });
            var darkMat = standard(0x2b2f36, { metalness: 0.55, roughness: 0.42 });
            var glowParts = [];
            var rearZ = spec.len / 2 + 0.02;

            function pipe(x, y, radius, length, material) {
                var p = cylinderMesh(radius, radius, length, 10, material || chromeMat);
                p.rotation.x = Math.PI / 2;
                p.position.set(x, y, rearZ + length / 2 - 0.04);
                g.add(p);
                return p;
            }

            if (style === 'v8') {
                [-0.52, -0.18, 0.18, 0.52].forEach(function (x) {
                    pipe(x, 0.48, 0.075, 0.3, chromeMat);
                });
                var block = boxMesh(0.9, 0.38, 0.4, chromeMat);
                block.position.set(0, 0.55, rearZ - 0.2); g.add(block);
            } else if (style === 'turbo') {
                pipe(-0.38, 0.46, 0.09, 0.3, chromeMat);
                pipe(0.38, 0.46, 0.09, 0.3, chromeMat);
                var turbine = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 8, 18), glowMat);
                turbine.position.set(0, 0.7, rearZ + 0.02); g.add(turbine);
                glowParts.push(turbine);
            } else if (style === 'electric') {
                var battery = boxMesh(1.05, 0.18, 0.1, new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: 1.2, metalness: 0.5, roughness: 0.3 }));
                battery.position.set(0, 0.62, rearZ - 0.02); g.add(battery);
                glowParts.push(battery);
                var bolt = boxMesh(0.1, 0.26, 0.11, glowMat);
                bolt.position.set(0, 0.37, rearZ - 0.02); g.add(bolt);
            } else if (style === 'diesel') {
                var stack = cylinderMesh(0.1, 0.11, 1.2, 10, darkMat);
                stack.position.set(spec.cabinW / 2 + 0.22, spec.hood + 0.8, spec.cabinZ - spec.cabinLen * 0.35); g.add(stack);
                var stackTip = cylinderMesh(0.12, 0.12, 0.12, 10, chromeMat);
                stackTip.position.copy(stack.position); stackTip.position.y += 0.63; g.add(stackTip);
                pipe(-0.36, 0.42, 0.085, 0.24, darkMat);
            } else if (style === 'twin') {
                [-1, 1].forEach(function (side) {
                    var sidePipe = cylinderMesh(0.075, 0.075, 1.9, 10, chromeMat);
                    sidePipe.rotation.x = Math.PI / 2;
                    sidePipe.position.set(side * (spec.width / 2 + 0.08), 0.42, 0.18);
                    g.add(sidePipe);
                });
                pipe(-0.5, 0.46, 0.08, 0.2, chromeMat);
                pipe(0.5, 0.46, 0.08, 0.2, chromeMat);
            } else if (style === 'hybrid') {
                var hybridBattery = boxMesh(0.92, 0.14, 0.1, new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: 0.95, roughness: 0.35 }));
                hybridBattery.position.set(0, 0.62, rearZ - 0.02); g.add(hybridBattery);
                glowParts.push(hybridBattery);
                pipe(0.4, 0.4, 0.07, 0.24, darkMat);
            } else if (style === 'jet') {
                var jet = cylinderMesh(0.32, 0.38, 0.8, 16, darkMat);
                jet.rotation.x = Math.PI / 2;
                jet.position.set(0, 0.62, rearZ + 0.24); g.add(jet);
                var jetCore = new THREE.Mesh(new THREE.CircleGeometry(0.23, 18), glowMat);
                jetCore.position.set(0, 0.62, rearZ + 0.66); g.add(jetCore);
                var jetRing = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 8, 20), glowMat);
                jetRing.position.set(0, 0.62, rearZ + 0.67); g.add(jetRing);
                glowParts.push(jetCore, jetRing);
            } else if (style === 'rocket') {
                [-0.48, 0.48].forEach(function (x) {
                    var nozzle = cylinderMesh(0.17, 0.24, 0.48, 14, darkMat);
                    nozzle.rotation.x = Math.PI / 2;
                    nozzle.position.set(x, 0.55, rearZ + 0.22); g.add(nozzle);
                    var flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 12), new THREE.MeshBasicMaterial({
                        color: glow, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false
                    }));
                    flame.rotation.x = Math.PI / 2;
                    flame.position.set(x, 0.55, rearZ + 0.72); g.add(flame);
                    glowParts.push(flame);
                });
            } else if (style === 'quantum') {
                for (var q = 0; q < 3; q++) {
                    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.22 + q * 0.08, 0.025, 8, 20), glowMat);
                    ring.position.set(0, 0.62, rearZ + 0.08 + q * 0.1); g.add(ring);
                    glowParts.push(ring);
                }
            } else if (style === 'solar') {
                var panel = boxMesh(1.2, 0.045, 0.9, new THREE.MeshStandardMaterial({
                    color: 0x0b2a4a, emissive: glow, emissiveIntensity: 0.25, metalness: 0.7, roughness: 0.2
                }));
                panel.position.set(0, spec.ride + spec.hood + spec.cabinH + 0.12, spec.cabinZ + 0.05);
                g.add(panel); glowParts.push(panel);
                pipe(0.4, 0.4, 0.07, 0.2, darkMat);
            } else if (style === 'nitro') {
                [-0.42, 0.42].forEach(function (x) {
                    var bottle = cylinderMesh(0.12, 0.15, 0.62, 12, new THREE.MeshStandardMaterial({
                        color: glow, emissive: glow, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.25
                    }));
                    bottle.rotation.x = Math.PI / 2;
                    bottle.position.set(x, 0.58, rearZ - 0.02); g.add(bottle);
                    var tip = cylinderMesh(0.08, 0.11, 0.22, 10, chromeMat);
                    tip.rotation.x = Math.PI / 2;
                    tip.position.set(x, 0.58, rearZ + 0.36); g.add(tip);
                    glowParts.push(bottle);
                });
            } else {
                pipe(0.42, 0.4, 0.075, 0.24, darkMat);
                var stockBox = boxMesh(0.7, 0.3, 0.36, darkMat);
                stockBox.position.set(0, 0.48, rearZ - 0.22); g.add(stockBox);
            }

            g.userData.glowParts = glowParts;
            return g;
        }

        function attachNodeBeam(car, spec, bodyGroup, isPlayer) {
            if (!isPlayer) return;
            var w = Math.max(1.2, spec.width * 1.04);
            var h = 0.46;
            var l = Math.max(2.4, spec.len * 0.92);
            var cy = spec.ride + 0.3;
            var pts = [
                new THREE.Vector3(-w / 2, cy - h / 2, -l / 2),
                new THREE.Vector3(w / 2, cy - h / 2, -l / 2),
                new THREE.Vector3(-w / 2, cy - h / 2, l / 2),
                new THREE.Vector3(w / 2, cy - h / 2, l / 2),
                new THREE.Vector3(-w / 2, cy + h / 2, -l / 2),
                new THREE.Vector3(w / 2, cy + h / 2, -l / 2),
                new THREE.Vector3(-w / 2, cy + h / 2, l / 2),
                new THREE.Vector3(w / 2, cy + h / 2, l / 2)
            ];
            var nodeGeo = new THREE.SphereGeometry(0.045, 8, 6);
            var nodeMat = new THREE.MeshStandardMaterial({
                color: 0x17222a, metalness: 0.85, roughness: 0.25,
                emissive: 0x2ff6ff, emissiveIntensity: 0.65
            });
            var beamGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 6);
            var beamMat = new THREE.MeshStandardMaterial({
                color: 0x4a5a66, metalness: 0.9, roughness: 0.28
            });
            var group = new THREE.Group();
            group.name = 'nodeBeamChassis';
            var nodes = pts.map(function (home) {
                var mesh = new THREE.Mesh(nodeGeo, nodeMat);
                mesh.position.copy(home);
                group.add(mesh);
                return { home: home.clone(), off: new THREE.Vector3(), vel: new THREE.Vector3(), mesh: mesh };
            });
            var edgePairs = [
                [0, 1], [1, 3], [3, 2], [2, 0],
                [4, 5], [5, 7], [7, 6], [6, 4],
                [0, 4], [1, 5], [2, 6], [3, 7],
                [0, 6], [1, 7], [2, 4], [3, 5]
            ];
            var beams = edgePairs.map(function (pair) {
                var rest = pts[pair[0]].distanceTo(pts[pair[1]]);
                var mesh = new THREE.Mesh(beamGeo, beamMat);
                mesh.scale.y = rest;
                group.add(mesh);
                return { a: pair[0], b: pair[1], rest: rest, mesh: mesh };
            });
            bodyGroup.add(group);
            car.userData.nodeBeam = { group: group, nodes: nodes, beams: beams };
        }

        function updateNodeBeam(car, dt, spd, roll, pitch, impulse) {
            var nb = car && car.userData && car.userData.nodeBeam;
            if (!nb) return;
            var step = Math.min(dt || 0, 0.033);
            var nodes = nb.nodes;
            var speedFrac = Math.min(1, Math.abs(spd || 0) / 190);
            for (var i = 0; i < nodes.length; i++) {
                var n = nodes[i];
                var ax = -n.off.x * 42 - n.vel.x * 6.5;
                var ay = -n.off.y * 48 - n.vel.y * 7;
                var az = -n.off.z * 38 - n.vel.z * 6;
                ax += (roll || 0) * 1.4;
                ay += (pitch || 0) * 1.1;
                az += (impulse || 0) * (n.home.z < 0 ? -1 : 1) * 0.8;
                ay -= speedFrac * 0.06;
                n.vel.x += ax * step;
                n.vel.y += ay * step;
                n.vel.z += az * step;
            }
            for (var b = 0; b < nb.beams.length; b++) {
                var beam = nb.beams[b];
                var na = nodes[beam.a], nbb = nodes[beam.b];
                var pa = na.home.clone().add(na.off);
                var pb = nbb.home.clone().add(nbb.off);
                var delta = pb.clone().sub(pa);
                var len = Math.max(0.001, delta.length());
                var dir = delta.clone().multiplyScalar(1 / len);
                var rel = nbb.vel.clone().sub(na.vel).dot(dir);
                var force = (len - beam.rest) * 120 + rel * 7;
                na.vel.addScaledVector(dir, force * step);
                nbb.vel.addScaledVector(dir, -force * step);
            }
            for (var k = 0; k < nodes.length; k++) {
                var node = nodes[k];
                node.vel.multiplyScalar(Math.max(0, 1 - step * 1.6));
                node.off.addScaledVector(node.vel, step);
                if (node.off.length() > 0.34) node.off.setLength(0.34);
                node.mesh.position.copy(node.home).add(node.off);
            }
            for (var m = 0; m < nb.beams.length; m++) {
                var bm = nb.beams[m];
                var p1 = nodes[bm.a].mesh.position;
                var p2 = nodes[bm.b].mesh.position;
                bm.mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
                var d = p2.clone().sub(p1);
                bm.mesh.scale.y = Math.max(0.01, d.length());
                bm.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
            }
        }

        function nodeBeamImpact(car, zone, severity) {
            var nb = car && car.userData && car.userData.nodeBeam;
            if (!nb) return;
            for (var i = 0; i < nb.nodes.length; i++) {
                var n = nb.nodes[i];
                var hit = zone === 'front' ? n.home.z < 0 :
                    zone === 'rear' ? n.home.z > 0 :
                    zone === 'left' ? n.home.x < 0 : n.home.x > 0;
                if (!hit) continue;
                var push = zone === 'front' ? 1 : zone === 'rear' ? -1 : 0;
                n.vel.z += push * severity * 5.5;
                n.vel.y += severity * 2.2;
                n.vel.x += (zone === 'left' ? 1 : zone === 'right' ? -1 : 0) * severity * 4.5;
            }
        }

        function buildCar(bodyColor, rimColor, styleName, engineName, engineGlowColor, isPlayer) {
            var spec = BODY_SPECS[styleName] || BODY_SPECS.classic;
            var g = new THREE.Group();
            var bodyMat;
            if (isPlayer && THREE.MeshPhysicalMaterial) {
                bodyMat = new THREE.MeshPhysicalMaterial({
                    color: bodyColor, metalness: 0.35, roughness: 0.24,
                    clearcoat: 0.85, clearcoatRoughness: 0.12,
                    emissive: bodyColor, emissiveIntensity: 0.03
                });
            } else {
                bodyMat = new THREE.MeshStandardMaterial({
                    color: bodyColor, metalness: 0.5, roughness: 0.28,
                    emissive: bodyColor, emissiveIntensity: 0.035
                });
            }
            var glassMat = new THREE.MeshStandardMaterial({
                color: 0x0a2b33, metalness: 0.72, roughness: 0.09,
                transparent: true, opacity: 0.93
            });

            var body = makeBodyMesh(spec, bodyMat); g.add(body);

            var cabin = makeCabin(spec, glassMat, bodyMat); g.add(cabin);
            g.userData.cabin = cabin;
            if (spec.f1) cabin.visible = false;

            // Rocker panels and bumpers.
            var trimMat = standard(0x1f242b, { metalness: 0.4, roughness: 0.55 });
            var rocker = boxMesh(spec.width + 0.03, 0.08, spec.len * 0.78, trimMat);
            rocker.position.set(0, spec.ride + 0.17, 0); g.add(rocker);
            var frontBumper = boxMesh(spec.width + 0.05, 0.11, 0.16, trimMat);
            frontBumper.position.set(0, spec.ride + 0.24, -spec.len / 2 - 0.03); g.add(frontBumper);
            var rearBumper = frontBumper.clone();
            rearBumper.position.z = spec.len / 2 + 0.03; g.add(rearBumper);

            // Headlights and tail lights.
            var headMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
            [-0.34, 0.34].forEach(function (x) {
                var light = boxMesh(0.34, 0.13, 0.05, headMat);
                light.position.set(x * spec.width, spec.ride + spec.hood * 0.78, -spec.len / 2 - 0.015);
                g.add(light);
            });
            var brakeMat = new THREE.MeshBasicMaterial({ color: 0x5a1018 });
            var tailLights = [];
            [-0.34, 0.34].forEach(function (x) {
                var lamp = boxMesh(0.36, 0.12, 0.05, brakeMat);
                lamp.position.set(x * spec.width, spec.ride + spec.deck * 0.78, spec.len / 2 + 0.015);
                g.add(lamp); tailLights.push(lamp);
            });
            g.userData.brakeMat = brakeMat;

            // Mirrors.
            [-1, 1].forEach(function (side) {
                var mirror = boxMesh(0.13, 0.08, 0.18, bodyMat);
                mirror.position.set(side * (spec.cabinW / 2 + 0.11), spec.ride + spec.hood + spec.cabinH * 0.66, spec.cabinZ - spec.cabinLen * 0.28);
                g.add(mirror);
            });

            // Style details.
            if (spec.spoiler) {
                var wing = boxMesh(spec.width * 0.82, 0.07, 0.34, bodyMat);
                wing.position.set(0, spec.ride + spec.hood + spec.cabinH + 0.25, spec.len / 2 - 0.03);
                g.add(wing);
                [-1, 1].forEach(function (side) {
                    var support = boxMesh(0.06, 0.26, 0.06, trimMat);
                    support.position.set(side * spec.width * 0.3, spec.ride + spec.hood + spec.cabinH + 0.11, spec.len / 2 - 0.03);
                    g.add(support);
                });
            }
            if (spec.f1) {
                var aeroMat = standard(0x15191f, { metalness: 0.65, roughness: 0.3 });
                var haloRing = new THREE.Mesh(new THREE.TorusGeometry(spec.width * 0.78, 0.04, 8, 36), new THREE.MeshBasicMaterial({ color: 0x5fe0ff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }));
                haloRing.rotation.x = Math.PI / 2;
                haloRing.position.y = 0.66;
                g.add(haloRing);
                var haloRing2 = new THREE.Mesh(new THREE.TorusGeometry(spec.width * 0.62, 0.025, 6, 30), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
                haloRing2.rotation.x = Math.PI / 2;
                haloRing2.position.y = 0.7;
                g.add(haloRing2);
                var frontWing = boxMesh(spec.width + 1.05, 0.06, 0.55, bodyMat);
                frontWing.position.set(0, 0.24, -spec.len / 2 - 0.12);
                g.add(frontWing);
                [-1, 1].forEach(function (side) {
                    var endplate = boxMesh(0.06, 0.3, 0.6, aeroMat);
                    endplate.position.set(side * (spec.width / 2 + 0.52), 0.32, -spec.len / 2 - 0.12);
                    g.add(endplate);
                    var pod = boxMesh(0.36, 0.32, spec.len * 0.38, bodyMat);
                    pod.position.set(side * (spec.width / 2 - 0.05), spec.ride + 0.36, spec.len * 0.02);
                    g.add(pod);
                });
                var rearWing = boxMesh(spec.width + 0.62, 0.07, 0.46, bodyMat);
                rearWing.position.set(0, spec.ride + spec.hood + 0.72, spec.len / 2 - 0.08);
                g.add(rearWing);
                [-1, 1].forEach(function (side) {
                    var rearPlate = boxMesh(0.05, 0.38, 0.6, aeroMat);
                    rearPlate.position.set(side * (spec.width / 2 + 0.32), spec.ride + spec.hood + 0.56, spec.len / 2 - 0.08);
                    g.add(rearPlate);
                });
                var halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 16, Math.PI), aeroMat);
                halo.position.set(0, spec.ride + spec.hood + spec.cabinH + 0.06, spec.cabinZ);
                halo.rotation.y = Math.PI / 2;
                g.add(halo);
            }
            if (spec.bus) {
                var busGlass = new THREE.MeshStandardMaterial({
                    color: 0x0b2733, metalness: 0.7, roughness: 0.12,
                    transparent: true, opacity: 0.88
                });
                var windowBand = boxMesh(spec.width * 0.96, 0.62, spec.cabinLen * 0.78, busGlass);
                windowBand.position.set(0, spec.ride + spec.hood + spec.cabinH * 0.62, spec.cabinZ + spec.cabinLen * 0.02);
                g.add(windowBand);
                var door = boxMesh(0.06, 1.2, 0.9, busGlass);
                door.position.set(spec.width / 2 + 0.01, spec.ride + 0.92, -spec.cabinLen * 0.28);
                g.add(door);
                var stripeMat = new THREE.MeshBasicMaterial({ color: 0xffc400 });
                var stripe = boxMesh(spec.width + 0.02, 0.16, spec.len * 0.72, stripeMat);
                stripe.position.set(0, spec.ride + 0.72, 0);
                g.add(stripe);
                // Roof vents and rear window for the longer bus.
                for (var bv = 0; bv < 4; bv++) {
                    var vent = boxMesh(0.8, 0.12, 0.55, standard(0x8b949e, { metalness: 0.5, roughness: 0.4 }));
                    vent.position.set(0, spec.ride + spec.hood + spec.cabinH + 0.09, spec.cabinZ - 2.8 + bv * 1.9);
                    g.add(vent);
                }
            }
            if (spec.semi) {
                var trailerMat = standard(0xe5e7e9, { metalness: 0.35, roughness: 0.42 });
                var trailer = boxMesh(spec.width * 1.03, 2.9, spec.len * 0.64, trailerMat);
                trailer.position.set(0, spec.ride + 1.65, spec.len * 0.19);
                g.add(trailer);
                var trailerRoof = boxMesh(spec.width * 1.04, 0.12, spec.len * 0.64, standard(0xb9c0c7, { metalness: 0.4, roughness: 0.5 }));
                trailerRoof.position.set(0, spec.ride + 3.15, spec.len * 0.19);
                g.add(trailerRoof);
                var trailerStripe = boxMesh(spec.width * 1.05, 0.28, spec.len * 0.62, new THREE.MeshBasicMaterial({ color: 0xff5a3c }));
                trailerStripe.position.set(0, spec.ride + 0.62, spec.len * 0.19);
                g.add(trailerStripe);
                var cabGuard = boxMesh(spec.width * 1.02, 1.25, 0.18, standard(0x30363d, { metalness: 0.5, roughness: 0.4 }));
                cabGuard.position.set(0, spec.ride + 0.95, -spec.len * 0.05);
                g.add(cabGuard);
                var trailerWheelMat = standard(0x141619, { roughness: 0.92 });
                for (var tw = -1; tw <= 1; tw += 2) {
                    var trailerWheel = cylinderMesh(0.4, 0.4, 0.3, 16, trailerWheelMat);
                    trailerWheel.rotation.z = Math.PI / 2;
                    trailerWheel.position.set(tw * (spec.width / 2 - 0.02), 0.4, spec.len * 0.47);
                    g.add(trailerWheel);
                }
            }
            if (spec.stripe) {
                var stripe = boxMesh(0.34, 0.02, spec.len * 0.75, new THREE.MeshBasicMaterial({ color: 0xfff3d6 }));
                stripe.position.set(0, spec.ride + spec.hood + 0.035, -0.04); g.add(stripe);
            }
            if (spec.fins) {
                [-1, 1].forEach(function (side) {
                    var fin = boxMesh(0.06, 0.28, 0.6, bodyMat);
                    fin.position.set(side * spec.width * 0.42, spec.ride + spec.deck + 0.1, spec.len * 0.28);
                    fin.rotation.z = side * 0.22; g.add(fin);
                });
            }
            if (spec.scoop) {
                var scoop = boxMesh(0.55, 0.16, 0.5, trimMat);
                scoop.position.set(0, spec.ride + spec.hood + 0.06, -spec.len * 0.18); g.add(scoop);
            }
            if (spec.lightBar) {
                var bar = boxMesh(spec.width * 0.8, 0.07, 0.05, headMat);
                bar.position.set(0, spec.ride + spec.hood * 0.72, -spec.len / 2 - 0.02); g.add(bar);
            }
            if (spec.taxi) {
                var sign = boxMesh(0.55, 0.2, 0.28, new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffb703, emissiveIntensity: 0.8 }));
                sign.position.set(0, spec.ride + spec.hood + spec.cabinH + 0.16, spec.cabinZ); g.add(sign);
            }
            if (spec.bed) {
                var bed = boxMesh(spec.width * 0.9, 0.24, spec.len * 0.36, bodyMat);
                bed.position.set(0, spec.ride + spec.deck - 0.06, spec.len * 0.25); g.add(bed);
            }
            if (spec.cage) {
                var cageMat = standard(0xd9e2ec, { metalness: 0.8, roughness: 0.3 });
                [-1, 1].forEach(function (side) {
                    var hoop = new THREE.Mesh(new THREE.TorusGeometry(spec.cabinH + 0.12, 0.035, 8, 14, Math.PI), cageMat);
                    hoop.position.set(side * spec.cabinW * 0.4, spec.ride + spec.hood + spec.cabinH * 0.75, spec.cabinZ);
                    hoop.rotation.y = Math.PI / 2; g.add(hoop);
                });
            }

            if (spec.rack) {
                var rackMat = standard(0x2b2f36, { metalness: 0.6, roughness: 0.4 });
                [-0.55, 0.55].forEach(function (z) {
                    var rail = boxMesh(spec.cabinW * 0.9, 0.06, 0.06, rackMat);
                    rail.position.set(0, spec.ride + spec.hood + spec.cabinH + 0.13, spec.cabinZ + z);
                    g.add(rail);
                });
            }

            var wheelRadius = spec.bigWheels ? 0.48 : 0.35;
            if (styleName === 'monster') wheelRadius = 0.58;
            var wheels = [];
            var suspensionPivots = [];
            var suspensionSprings = [];
            var wheelWidth = spec.bigWheels ? 0.34 : 0.27;

            function makeCoilSpring() {
                var springGroup = new THREE.Group();
                var coilMat = standard(0xc3ccd6, { metalness: 0.88, roughness: 0.22 });
                for (var ci = 0; ci < 7; ci++) {
                    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 14), coilMat);
                    ring.rotation.x = Math.PI / 2;
                    ring.position.y = ci * 0.058;
                    springGroup.add(ring);
                }
                var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), standard(0x22262c, { metalness: 0.7, roughness: 0.35 }));
                shaft.position.y = 0.19;
                springGroup.add(shaft);
                return springGroup;
            }

            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p, wi) {
                var wheelX = p[0] * (spec.width / 2 - 0.03);
                var wheelZ = p[1] * spec.len * 0.31;
                var pivot = new THREE.Group();
                pivot.position.set(wheelX, wheelRadius, wheelZ);
                pivot.userData.isSuspensionPivot = true;
                pivot.userData.restY = wheelRadius;
                pivot.userData.travel = 0;
                pivot.userData.side = p[0];
                pivot.userData.front = p[1] < 0;
                var wheel = makeWheel(wheelRadius, wheelWidth, rimColor, wheelRainbow && isPlayer);
                wheel.position.set(0, 0, 0);
                pivot.add(wheel);
                g.add(pivot);
                wheels.push(wheel);
                suspensionPivots.push(pivot);

                if (isPlayer) {
                    var spring = makeCoilSpring();
                    spring.position.set(wheelX * 0.94, wheelRadius - 0.04, wheelZ);
                    g.add(spring);
                    suspensionSprings.push(spring);
                    var arm = boxMesh(0.46, 0.07, 0.11, standard(0x2a2f36, { metalness: 0.65, roughness: 0.4 }));
                    arm.position.set(wheelX * 0.55, 0.16, wheelZ);
                    g.add(arm);
                    var caliper = boxMesh(0.1, 0.18, 0.14, new THREE.MeshStandardMaterial({
                        color: 0xd92032, metalness: 0.5, roughness: 0.35,
                        emissive: 0x6b000a, emissiveIntensity: 0.4
                    }));
                    caliper.position.set(p[0] * 0.02, 0, 0.02);
                    pivot.add(caliper);
                } else {
                    suspensionSprings.push(null);
                }

                if (spec.fenders) {
                    var fender = new THREE.Mesh(new THREE.TorusGeometry(wheelRadius + 0.07, 0.06, 8, 16, Math.PI), bodyMat);
                    fender.rotation.y = Math.PI / 2;
                    fender.rotation.z = Math.PI;
                    fender.position.set(p[0] * (spec.width / 2 + 0.02), wheelRadius + 0.03, wheelZ);
                    g.add(fender);
                }
            });
            g.userData.wheels = wheels;

            // Indicator lamps on the rear corners, used by traffic logic.
            var lampMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
            var lampGeo = new THREE.SphereGeometry(0.13, 8, 8);
            var lampL = new THREE.Mesh(lampGeo, lampMat);
            lampL.position.set(-spec.width * 0.44, spec.ride + 0.44, spec.len / 2 + 0.08);
            lampL.visible = false; g.add(lampL);
            var lampR = new THREE.Mesh(lampGeo, lampMat);
            lampR.position.set(spec.width * 0.44, spec.ride + 0.44, spec.len / 2 + 0.08);
            lampR.visible = false; g.add(lampR);
            g.userData.leftLamp = lampL;
            g.userData.rightLamp = lampR;

            if (engineName) {
                var engine = makeEngine(engineName, engineGlowColor, spec);
                g.add(engine);
                g.userData.engineGlow = engine.userData.glowParts || [];
            }

            if (isPlayer) {
                var chromeMat = standard(0xcfd6dd, { metalness: 0.92, roughness: 0.18 });
                var plate = boxMesh(0.54, 0.15, 0.035, standard(0xf3f1e6, { roughness: 0.5 }));
                plate.position.set(0, spec.ride + 0.42, spec.len / 2 + 0.035);
                g.add(plate);
                var grille = boxMesh(spec.width * 0.46, 0.13, 0.04, standard(0x0d1116, { metalness: 0.8, roughness: 0.3 }));
                grille.position.set(0, spec.ride + 0.34, -spec.len / 2 - 0.02);
                g.add(grille);
                var lensMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 0.9, roughness: 0.15 });
                [-0.34, 0.34].forEach(function (lx) {
                    var lens = boxMesh(0.22, 0.09, 0.04, lensMat);
                    lens.position.set(lx * spec.width, spec.ride + 0.44, -spec.len / 2 - 0.03);
                    g.add(lens);
                });
                [-1, 1].forEach(function (side) {
                    var tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.2, 10), chromeMat);
                    tip.rotation.x = Math.PI / 2;
                    tip.position.set(side * spec.width * 0.28, spec.ride + 0.28, spec.len / 2 + 0.06);
                    g.add(tip);
                });
            }

            var shadow = new THREE.Mesh(new THREE.PlaneGeometry(spec.width + 0.7, spec.len + 0.7), new THREE.MeshBasicMaterial({
                color: 0x5d3f1e, transparent: true, opacity: 0.14, depthWrite: false
            }));
            shadow.rotation.x = -Math.PI / 2;
            shadow.position.y = 0.012;
            shadow.userData.fakeShadow = true;
            g.add(shadow);

            // Real-time shadow casting for the car shell. Opaque meshes only so
            // glass/lamps do not add extra shadow-map work.
            g.traverse(function (child) {
                if (!child || !child.isMesh || child.userData.fakeShadow) return;
                if (child.material && child.material.transparent) return;
                child.castShadow = true;
            });

            var carDetails = [];
            g.traverse(function (child) {
                if (!child || !child.isMesh || !child.geometry) return;
                if (child.userData && (child.userData.fakeShadow || child.userData.isSuspensionPivot)) return;
                try {
                    if (!child.geometry.boundingSphere) child.geometry.computeBoundingSphere();
                    var bs = child.geometry.boundingSphere;
                    if (bs && bs.radius < 0.3) carDetails.push(child);
                } catch (e) {}
            });
            g.userData.lodDetails = carDetails;
            g.userData.lodVisible = true;
            g.userData.spec = spec;
            g.userData.roofY = spec.ride + spec.hood + (spec.roof ? spec.cabinH : 0) + 0.06;

            // Keep the body separate from the wheel pivots so the shell can
            // pitch, roll, and squat while the wheels stay planted.
            var bodyGroup = new THREE.Group();
            var directChildren = g.children.slice();
            directChildren.forEach(function (child) {
                if (child.userData && child.userData.isSuspensionPivot) return;
                g.remove(child);
                bodyGroup.add(child);
            });
            g.add(bodyGroup);
            g.userData.bodyGroup = bodyGroup;
            g.userData.suspensionPivots = suspensionPivots;
            g.userData.suspensionSprings = suspensionSprings;
            attachNodeBeam(g, spec, bodyGroup, isPlayer);
            return g;
        }

        function animateSuspension(car, dt, spd, travelDistance, roll, pitch, impulse) {
            var pivots = car.userData.suspensionPivots;
            if (!pivots) return;
            var springs = car.userData.suspensionSprings || [];
            var body = car.userData.bodyGroup;
            var speedFrac = Math.min(1, Math.abs(spd || 0) / 190);
            var avg = 0;
            for (var si = 0; si < pivots.length; si++) {
                var pivot = pivots[si];
                var side = pivot.userData.side || 1;
                var front = pivot.userData.front;
                var rough = Math.sin((travelDistance || 0) * 0.42 + si * 1.9) * 0.5 +
                    Math.sin((travelDistance || 0) * 0.11 + si * 0.7) * 0.5;
                var target = rough * (0.055 + speedFrac * 0.16);
                target += (roll || 0) * side * 0.26;
                target += (pitch || 0) * (front ? -1 : 1) * 0.2;
                target -= (impulse || 0) * 0.36;
                if (car === player && engineOn) target += Math.sin((travelDistance + si) * 34) * 0.005;
                var current = pivot.userData.travel || 0;
                current += (target - current) * Math.min(1, dt * 10);
                current = Math.max(-0.28, Math.min(0.28, current));
                pivot.userData.travel = current;
                pivot.position.y = pivot.userData.restY + current;
                if (springs[si]) springs[si].scale.y = Math.max(0.45, 1 + current * 2.4);
                avg += current;
            }
            if (body) {
                avg /= pivots.length;
                var bounce = (Math.sin((travelDistance || 0) * 0.2) * 0.5 +
                    Math.sin((travelDistance || 0) * 0.07 + 1.3) * 0.5) * (0.03 + speedFrac * 0.11);
                bounce -= (impulse || 0) * 0.2;
                bounce += avg * 0.3;
                bounce = Math.max(-0.22, Math.min(0.22, bounce));
                body.position.y += (bounce - body.position.y) * Math.min(1, dt * 9);
                body.rotation.z += ((roll || 0) * 0.4 - body.rotation.z) * Math.min(1, dt * 6);
                body.rotation.x += ((pitch || 0) * 0.7 - body.rotation.x) * Math.min(1, dt * 6);
            }
            updateNodeBeam(car, dt, spd, roll, pitch, impulse);
        }

        function buildSurfboard(color) {
            var g = new THREE.Group();
            var shape = new THREE.Shape();
            shape.moveTo(0, -1.28);
            shape.bezierCurveTo(0.38, -0.92, 0.36, 0.72, 0, 1.28);
            shape.bezierCurveTo(-0.36, 0.72, -0.38, -0.92, 0, -1.28);
            var geo = new THREE.ExtrudeGeometry(shape, { depth: 0.075, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
            geo.rotateX(Math.PI / 2);
            var board = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: color, metalness: 0.12, roughness: 0.35 }));
            g.add(board);
            var stripe = boxMesh(0.1, 0.012, 2.1, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
            stripe.position.set(0, 0.055, 0); g.add(stripe);
            var finShape = new THREE.Shape();
            finShape.moveTo(0, 0);
            finShape.lineTo(0.22, 0.34);
            finShape.lineTo(0.05, 0.36);
            finShape.lineTo(-0.04, 0.02);
            var finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.035, bevelEnabled: false });
            var fin = new THREE.Mesh(finGeo, new THREE.MeshStandardMaterial({ color: color, roughness: 0.4 }));
            fin.position.set(0, -0.04, -1.12); fin.rotation.set(Math.PI / 2, 0, 0); g.add(fin);
            var rackMat = standard(0x3a3f47, { metalness: 0.7, roughness: 0.3 });
            [-0.55, 0.55].forEach(function (z) {
                var bar = cylinderMesh(0.035, 0.035, 1.45, 8, rackMat);
                bar.rotation.z = Math.PI / 2;
                bar.position.set(0, -0.06, z); g.add(bar);
            });
            return g;
        }

        function makeDriverRagdoll() {
            var g = new THREE.Group();
            var skin = standard(0xd9a066, { roughness: 0.78, metalness: 0.02 });
            var shirt = standard(0x2478d4, { roughness: 0.82, metalness: 0.03 });
            var pants = standard(0x242a33, { roughness: 0.9, metalness: 0.02 });
            var shoe = standard(0x111318, { roughness: 0.8 });
            var torso = boxMesh(0.34, 0.44, 0.21, shirt);
            torso.position.y = 0.62; g.add(torso);
            var hips = boxMesh(0.28, 0.18, 0.2, pants);
            hips.position.y = 0.36; g.add(hips);
            var head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), skin);
            head.position.y = 0.98; g.add(head);
            var armL = new THREE.Group();
            var armLMesh = cylinderMesh(0.055, 0.065, 0.42, 8, shirt);
            armLMesh.position.y = -0.21; armL.add(armLMesh);
            armL.position.set(-0.23, 0.8, 0); armL.rotation.z = 0.18; g.add(armL);
            var armR = new THREE.Group();
            var armRMesh = cylinderMesh(0.055, 0.065, 0.42, 8, shirt);
            armRMesh.position.y = -0.21; armR.add(armRMesh);
            armR.position.set(0.23, 0.8, 0); armR.rotation.z = -0.18; g.add(armR);
            var legL = new THREE.Group();
            var legLMesh = cylinderMesh(0.07, 0.08, 0.48, 8, pants);
            legLMesh.position.y = -0.24; legL.add(legLMesh);
            var shoeL = boxMesh(0.14, 0.09, 0.24, shoe);
            shoeL.position.set(0, -0.5, -0.05); legL.add(shoeL);
            legL.position.set(-0.1, 0.3, 0); g.add(legL);
            var legR = new THREE.Group();
            var legRMesh = cylinderMesh(0.07, 0.08, 0.48, 8, pants);
            legRMesh.position.y = -0.24; legR.add(legRMesh);
            var shoeR = boxMesh(0.14, 0.09, 0.24, shoe);
            shoeR.position.set(0, -0.5, -0.05); legR.add(shoeR);
            legR.position.set(0.1, 0.3, 0); g.add(legR);
            g.userData.limbs = [
                { mesh: armL, spin: 0 }, { mesh: armR, spin: 0 },
                { mesh: legL, spin: 0 }, { mesh: legR, spin: 0 }
            ];
            g.userData.head = head;
            return g;
        }

        function decorateSleigh(car) {
            var gold = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.85, roughness: 0.25, emissive: 0x5a3a00, emissiveIntensity: 0.25 });
            var red = new THREE.MeshStandardMaterial({ color: 0x6a35c0, metalness: 0.4, roughness: 0.4, emissive: 0x2a0a4a, emissiveIntensity: 0.2 });
            var green = new THREE.MeshStandardMaterial({ color: 0xffb347, metalness: 0.3, roughness: 0.5 });
            var white = new THREE.MeshStandardMaterial({ color: 0xffe6a8, metalness: 0.1, roughness: 0.7 });
            var brown = new THREE.MeshStandardMaterial({ color: 0x9b5cff, roughness: 0.8 });
            var wheels = car.userData.wheels || [];
            for (var w = 0; w < wheels.length; w++) wheels[w].visible = false;
            var bodyGroup = car.userData.bodyGroup || car;
            [-1.0, 1.0].forEach(function (x) {
                var rail = boxMesh(0.12, 0.1, 4.5, gold); rail.position.set(x, 0.13, 0); car.add(rail);
                var frontCurl = boxMesh(0.12, 0.5, 0.12, gold); frontCurl.position.set(x, 0.36, -2.2); car.add(frontCurl);
                var backCurl = boxMesh(0.12, 0.4, 0.12, gold); backCurl.position.set(x, 0.32, 2.2); car.add(backCurl);
                var sidePanel = boxMesh(0.08, 0.42, 2.5, red); sidePanel.position.set(x * 0.99, 0.7, 0.05); bodyGroup.add(sidePanel);
            });
            var wreath = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.075, 8, 18), green);
            wreath.position.set(0, 0.72, -2.1);
            bodyGroup.add(wreath);
            var bow = boxMesh(0.16, 0.16, 0.08, red);
            bow.position.set(0, 0.42, -2.12);
            bodyGroup.add(bow);
            var roofY = car.userData.roofY || 1.5;
            var hat = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.62, 10), red);
            hat.position.set(0, roofY + 0.3, 0.1);
            hat.rotation.z = 0.18;
            bodyGroup.add(hat);
            var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 12), white);
            brim.position.set(0, roofY + 0.03, 0.1);
            bodyGroup.add(brim);
            var pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), white);
            pom.position.set(0.14, roofY + 0.62, 0.1);
            bodyGroup.add(pom);
            var sack = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), brown);
            sack.scale.set(1, 1.15, 0.9);
            sack.position.set(0, 1.0, 1.5);
            bodyGroup.add(sack);
            for (var b = 0; b < 3; b++) {
                var bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), gold);
                bell.position.set(-0.5 + b * 0.5, 0.35, 2.25);
                car.add(bell);
            }
            var glow = new THREE.PointLight(0xff5533, 0.9, 8);
            glow.position.set(0, 1.4, 0);
            bodyGroup.add(glow);
        }

        function addHolidayWreath(car) {
            var spec = car.userData.spec || {};
            var group = car.userData.bodyGroup || car;
            var green = new THREE.MeshStandardMaterial({ color: 0xffb347, metalness: 0.3, roughness: 0.5 });
            var red = new THREE.MeshStandardMaterial({ color: 0x9b5cff, roughness: 0.5 });
            var wreath = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.055, 8, 16), green);
            wreath.position.set(0, (spec.ride || 0.6) + 0.28, -((spec.len || 3.6) * 0.5) - 0.06);
            group.add(wreath);
            var bow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.05), red);
            bow.position.set(0, (spec.ride || 0.6) + 0.05, -((spec.len || 3.6) * 0.5) - 0.1);
            group.add(bow);
        }

        var player = buildCar(paintColor, wheelColor, bodyStyle, engineStyle, engineColor, true);
        if (isSleigh) decorateSleigh(player);
        else if (HOLIDAY) addHolidayWreath(player);
        player.position.set(LANES[2], 0, 5);
        scene.add(player);
        var fireTex = makeCanvasTexture(64, 64, function (g, w, h) {
            var grad = g.createRadialGradient(w / 2, h * 0.62, 2, w / 2, h * 0.62, w / 2);
            grad.addColorStop(0, 'rgba(255,250,190,0.95)');
            grad.addColorStop(0.35, 'rgba(255,170,40,0.8)');
            grad.addColorStop(0.72, 'rgba(255,70,20,0.32)');
            grad.addColorStop(1, 'rgba(255,40,0,0)');
            g.fillStyle = grad;
            g.fillRect(0, 0, w, h);
        });
        for (var fi = 0; fi < 3; fi++) {
            var fireMat = new THREE.SpriteMaterial({ map: fireTex, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
            var fireSprite = new THREE.Sprite(fireMat);
            fireSprite.position.set((fi - 1) * 0.45, 0.8 + Math.random() * 0.2, -((player.userData.spec && player.userData.spec.len) || 3.6) * 0.25);
            fireSprite.scale.set(1.1, 1.7, 1);
            fireSprite.visible = false;
            (player.userData.bodyGroup || player).add(fireSprite);
            damageFireSprites.push(fireSprite);
        }

        function makeAiRacers() {
            var defs = [
                { name: 'Apex', style: 'racer', color: 0x4cc9f0, lane: 0, skill: 1.0 },
                { name: 'Nova', style: 'gt', color: 0xff5d8f, lane: 1, skill: 0.94 },
                { name: 'Blaze', style: 'super', color: 0xffd166, lane: 3, skill: 1.04 },
                { name: 'Viper', style: 'phantom', color: 0x7dff4d, lane: 4, skill: 0.9 }
            ];
            defs.forEach(function (def, i) {
                var car = buildCar(def.color, null, def.style, 'v8', null, false);
                car.position.set(LANES[def.lane], 0, player.position.z - (8 + i * 7));
                scene.add(car);
                aiRacers.push({
                    car: car,
                    lane: def.lane,
                    targetLane: def.lane,
                    distance: -(8 + i * 7),
                    lap: 1,
                    speed: 0,
                    skill: def.skill,
                    changeT: 2 + Math.random() * 3,
                    finished: false,
                    name: def.name
                });
            });
        }
        if (raceMode && raceAi) makeAiRacers();

        // Driver and crash ragdoll removed.
        var driverRagdoll = null;

        // First-person steering wheel.
        var fpWheel = new THREE.Group();
        var fpWheelMat = standard(0x14171b, { metalness: 0.45, roughness: 0.45 });
        var fpWheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.027, 8, 22), fpWheelMat);
        fpWheel.add(fpWheelRim);
        var fpHub = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), standard(0x2a2f36, { metalness: 0.6, roughness: 0.3 }));
        fpWheel.add(fpHub);
        [-1, 1].forEach(function (spokeSide) {
            var spoke = boxMesh(0.16, 0.024, 0.024, fpWheelMat);
            spoke.position.x = spokeSide * 0.08;
            fpWheel.add(spoke);
        });
        var fpWheelSpoke = boxMesh(0.024, 0.16, 0.024, fpWheelMat);
        fpWheelSpoke.position.y = -0.08;
        fpWheel.add(fpWheelSpoke);
        fpWheel.position.set(0, 0.78, -0.5);
        fpWheel.scale.setScalar(0.78);
        fpWheel.rotation.x = -0.32;
        fpWheel.visible = false;
        player.add(fpWheel);

        var ragdollActive = false;
        var ragdollTethered = false;
        var seatbeltStrap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 1), standard(0x24282e, { roughness: 0.8 }));
        seatbeltStrap.visible = false;
        scene.add(seatbeltStrap);
        var ragdollVx = 0, ragdollVy = 0, ragdollVz = 0;
        var ragdollSpinX = 0, ragdollSpinY = 0, ragdollSpinZ = 0;

        // FSD lane visualization: one solid, opaque strip slightly narrower
        // than the lane. No arrows, no transparent corridor.
        var fsdStripMat = new THREE.MeshBasicMaterial({
            color: 0x2fd4ff, transparent: false, opacity: 1,
            depthWrite: false, side: THREE.DoubleSide
        });
        var fsdGroup = new THREE.Group();
        var fsdStrip = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 120), fsdStripMat);
        fsdStrip.rotation.x = -Math.PI / 2;
        fsdStrip.position.set(0, 0.07, -55);
        fsdGroup.add(fsdStrip);
        fsdGroup.visible = false;
        scene.add(fsdGroup);
        var fsdPanelLast = 0;

        // Surfboard and roof rack.
        var board = buildSurfboard(boardColor);
        board.position.set(0, player.userData.roofY, player.userData.spec.cabinZ || 0);
        board.rotation.y = 0.04;
        if (player.userData.spec.bed) board.position.z += 0.5;
        var bodyAttach = player.userData.bodyGroup || player;
        bodyAttach.add(board);
        player.userData.board = board;

        // Aero parts and body kits add real visual hardware (and performance
        // multipliers are supplied by the store).
        var carbonMat = standard(0x14181d, { metalness: 0.7, roughness: 0.28 });
        var carSpec = player.userData.spec;
        if (kitStyle === 'widebody' || kitStyle === 'track' || kitStyle === 'rally' || kitStyle === 'hyper' || kitStyle === 'gt3' || kitStyle === 'offroad') {
            var skirt = boxMesh(carSpec.width + 0.16, 0.13, carSpec.len * 0.68, carbonMat);
            skirt.position.set(0, carSpec.ride + 0.2, 0);
            bodyAttach.add(skirt);
            if (kitStyle === 'widebody' || kitStyle === 'hyper' || kitStyle === 'gt3' || kitStyle === 'offroad') {
                [-1, 1].forEach(function (side) {
                    [-1, 1].forEach(function (end) {
                        var flare = boxMesh(0.16, 0.2, 0.72, carbonMat);
                        flare.position.set(side * (carSpec.width / 2 + 0.04), carSpec.ride + 0.33, end * carSpec.len * 0.31);
                        bodyAttach.add(flare);
                    });
                });
            }
        }
        if (aeroStyle === 'splitter' || aeroStyle === 'active' || aeroStyle === 'gt3' || aeroStyle === 'ground' || aeroStyle === 'broken') {
            var splitter = boxMesh(carSpec.width + 0.52, 0.055, 0.5, carbonMat);
            splitter.position.set(0, 0.2, -carSpec.len / 2 - 0.08);
            bodyAttach.add(splitter);
        }
        if (aeroStyle === 'wing' || aeroStyle === 'active' || aeroStyle === 'gt3' || aeroStyle === 'ground') {
            var wing = boxMesh(carSpec.width * 0.94, 0.065, 0.44, carbonMat);
            wing.position.set(0, player.userData.roofY + 0.34, carSpec.len / 2 - 0.12);
            bodyAttach.add(wing);
            [-1, 1].forEach(function (side) {
                var support = boxMesh(0.06, 0.34, 0.06, carbonMat);
                support.position.set(side * carSpec.width * 0.34, player.userData.roofY + 0.16, carSpec.len / 2 - 0.12);
                bodyAttach.add(support);
            });
        }
        if (aeroStyle === 'broken') {
            var brokenWing = boxMesh(carSpec.width * 0.6, 0.05, 0.3, carbonMat);
            brokenWing.position.set(carSpec.width * 0.16, player.userData.roofY + 0.2, carSpec.len / 2 - 0.12);
            brokenWing.rotation.z = -0.28;
            brokenWing.rotation.x = 0.12;
            bodyAttach.add(brokenWing);
        }
        if (aeroStyle === 'diffuser' || aeroStyle === 'active' || aeroStyle === 'ground') {
            [-0.7, -0.25, 0.25, 0.7].forEach(function (fx) {
                var fin = boxMesh(0.05, 0.2, 0.42, carbonMat);
                fin.position.set(fx * carSpec.width * 0.4, 0.26, carSpec.len / 2 - 0.02);
                bodyAttach.add(fin);
            });
        }

        // Underglow: additive pool plus a real point light.
        var glowLight = null, glowPool = null;
        if (glowColor != null) {
            glowPool = new THREE.Mesh(
                new THREE.PlaneGeometry(3.2, 4.6),
                new THREE.MeshBasicMaterial({
                    color: glowColor, transparent: true, opacity: 0.34,
                    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
                })
            );
            glowPool.rotation.x = -Math.PI / 2;
            glowPool.position.y = 0.085;
            player.add(glowPool);
            glowLight = new THREE.PointLight(glowColor, 1.6, 9, 2);
            glowLight.position.set(0, 0.45, 0);
            player.add(glowLight);
        }

        /* ---------------- Checkpoints ---------------- */
        var CHECKPOINT_SPACING = 500;
        var CHECKPOINT_BONUS = 250;
        var CHECKPOINT_GATE_COUNT = 3;
        var checkpointsPassed = 0;
        var nextCheckpointDistance = CHECKPOINT_SPACING;
        var checkpointGates = [];
        var gateMat = neon(0x2ff6ff, 1.1);
        var gateSoftMat = new THREE.MeshBasicMaterial({
            color: 0x8ff8ff, transparent: true, opacity: 0.55,
            blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        });
        var gateBannerMat = null;

        function makeGateBanner() {
            var canvas = document.createElement('canvas');
            canvas.width = 512; canvas.height = 128;
            var g = canvas.getContext('2d');
            g.clearRect(0, 0, 512, 128);
            g.fillStyle = 'rgba(4, 18, 24, 0.82)';
            g.strokeStyle = '#2ff6ff';
            g.lineWidth = 6;
            var x = 18, y = 18, w = 476, h = 92, r = 22;
            g.beginPath();
            g.moveTo(x + r, y);
            g.lineTo(x + w - r, y);
            g.quadraticCurveTo(x + w, y, x + w, y + r);
            g.lineTo(x + w, y + h - r);
            g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            g.lineTo(x + r, y + h);
            g.quadraticCurveTo(x, y + h, x, y + h - r);
            g.lineTo(x, y + r);
            g.quadraticCurveTo(x, y, x + r, y);
            g.closePath();
            g.fill();
            g.stroke();
            g.font = 'bold 44px Arial, sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillStyle = '#d8feff';
            g.fillText('CHECKPOINT', 256, 66);
            var texture = new THREE.CanvasTexture(canvas);
            texture.minFilter = THREE.LinearFilter;
            gateBannerMat = new THREE.SpriteMaterial({
                map: texture, transparent: true, depthTest: false, depthWrite: false
            });
        }
        makeGateBanner();

        function buildCheckpointGate(index) {
            var gate = new THREE.Group();
            var pillarGeo = new THREE.BoxGeometry(0.34, 7.6, 0.34);
            [-1, 1].forEach(function (side) {
                var pillar = new THREE.Mesh(pillarGeo, gateMat);
                pillar.position.set(side * (ROAD_W / 2 - 0.45), 3.8, 0);
                gate.add(pillar);
                var foot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.3, 14), gateSoftMat);
                foot.position.set(side * (ROAD_W / 2 - 0.45), 0.14, 0);
                gate.add(foot);
            });
            var beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W - 0.5, 0.5, 0.5), gateMat);
            beam.position.set(0, 7.6, 0);
            gate.add(beam);

            var line = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W - 1.4, 0.7), gateSoftMat);
            line.rotation.x = -Math.PI / 2;
            line.position.y = 0.03;
            gate.add(line);

            var banner = new THREE.Sprite(gateBannerMat);
            banner.scale.set(8.2, 2.05, 1);
            banner.position.set(0, 9.1, 0);
            banner.renderOrder = 18;
            gate.add(banner);

            gate.userData.distance = CHECKPOINT_SPACING * (index + 1);
            gate.userData.index = index;
            return gate;
        }

        for (var cgi = 0; cgi < CHECKPOINT_GATE_COUNT; cgi++) {
            var cpGate = buildCheckpointGate(cgi);
            cpGate.position.set(0, 0, player.position.z - cpGate.userData.distance);
            scene.add(cpGate);
            checkpointGates.push(cpGate);
        }

        function flashCheckpointHud() {
            tone(1046, 0.18, 'sine', 0.055, 1568);
            var el = document.getElementById('g3dCheckpoint');
            if (!el) return;
            setPillText('g3dCheckpoint', checkpointsPassed);
            el.classList.remove('is-hit');
            void el.offsetWidth;
            el.classList.add('is-hit');
            var pill = el.parentNode;
            if (pill) {
                pill.classList.remove('is-hit');
                void pill.offsetWidth;
                pill.classList.add('is-hit');
            }
        }

        function updateCheckpoints() {
            while (distance >= nextCheckpointDistance) {
                checkpointsPassed++;
                nextCheckpointDistance += CHECKPOINT_SPACING;
                flashCheckpointHud();
            }
            for (var gi = 0; gi < checkpointGates.length; gi++) {
                var gate = checkpointGates[gi];
                if (gate.userData.distance + 40 < distance) {
                    gate.userData.distance += CHECKPOINT_SPACING * CHECKPOINT_GATE_COUNT;
                }
                var rel = gate.userData.distance - distance;
                var gateZ = player.position.z - rel;
                gate.position.z = gateZ;
                gate.position.y = worldElevation(gateZ);
                gate.position.x = roadCurveOffset(gateZ) - roadCurveOffset(player.position.z);
                gate.rotation.y = -roadTangentAt(gateZ);
                gate.visible = rel > -16 && rel < 620;
                var near = Math.max(0, 1 - Math.abs(rel) / 70);
                gate.scale.setScalar(1 + near * 0.02);
            }
            gateMat.emissiveIntensity = 1.05 + Math.sin(elapsed * 5) * 0.4;
            gateSoftMat.opacity = 0.45 + Math.sin(elapsed * 5) * 0.16;
        }

        /* ---------------- Highway ramps, merges, speed lines ---------------- */
        var RAMP_SPACING = 900;
        var RAMP_SLOTS = 0;
        var EXIT_BONUS = 500;
        var exitHintText = '';
        var rampFeatures = [];

        function rampSignTexture(label, color) {
            return makeCanvasTexture(256, 96, function (g, w, h) {
                g.fillStyle = color;
                g.fillRect(0, 0, w, h);
                g.strokeStyle = 'rgba(255,255,255,0.85)';
                g.lineWidth = 5;
                g.strokeRect(6, 6, w - 12, h - 12);
                g.fillStyle = '#ffffff';
                g.font = 'bold 40px Arial, sans-serif';
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(label, w / 2, h / 2 + 2);
            });
        }

        function buildRamp(type) {
            var g = new THREE.Group();
            var asphalt = standard(0x343944, { roughness: 0.92 });
            var ramp = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 40), asphalt);
            ramp.rotation.x = -Math.PI / 2;
            ramp.position.set(ROAD_W / 2 + 5.2, 0.015, 0);
            g.add(ramp);

            var edgeColor = type === 'exit' ? 0xffc24a : 0x6dffc0;
            var edge = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 40), new THREE.MeshBasicMaterial({
                color: edgeColor, transparent: true, opacity: 0.8,
                blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
            }));
            edge.rotation.x = -Math.PI / 2;
            edge.position.set(ROAD_W / 2 + 0.15, 0.03, 0);
            g.add(edge);

            var signTex = rampSignTexture(type === 'exit' ? 'EXIT  →' : 'ON RAMP ↑', type === 'exit' ? '#1c7a4a' : '#1c5a9a');
            var sign = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.35, 0.16), standard(0x0c1418, { metalness: 0.4 }));
            sign.position.set(ROAD_W / 2 + 2.7, 5.4, 0);
            g.add(sign);
            var face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.18), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
            face.position.set(ROAD_W / 2 + 2.7, 5.4, 0.1);
            g.add(face);
            var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.1, 8), standard(0x8b929c, { metalness: 0.6 }));
            pole.position.set(ROAD_W / 2 + 2.7, 2.55, -0.05);
            g.add(pole);

            // Simple guard rail along the ramp edge.
            var rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 40), standard(0xd7dde5, { metalness: 0.5, roughness: 0.4 }));
            rail.position.set(ROAD_W / 2 + 10.3, 0.62, 0);
            g.add(rail);

            g.userData.type = type;
            return g;
        }

        for (var rfi = 0; rfi < RAMP_SLOTS; rfi++) {
            var rampType = rfi % 2 === 0 ? 'exit' : 'entry';
            var rampGroup = buildRamp(rampType);
            var rampFeature = {
                distance: 750 + rfi * RAMP_SPACING,
                type: rampType,
                group: rampGroup,
                spawned: false
            };
            rampGroup.position.set(0, 0, player.position.z - rampFeature.distance);
            scene.add(rampGroup);
            rampFeatures.push(rampFeature);
        }

        function spawnMergeCar(featureZ) {
            var style = ['truck', 'suv', 'van', 'classic'][Math.floor(Math.random() * 4)];
            var car = buildCar(
                colors[Math.floor(Math.random() * colors.length)],
                null,
                style,
                'stock',
                null,
                false
            );
            var lane = LANES.length - 1;
            var u = car.userData;
            car.position.set(ROAD_W / 2 + 6.2, 0, featureZ);
            u.logicalX = ROAD_W / 2 + 6.2;
            u.lane = lane;
            u.targetLane = lane;
            u.state = 'merge';
            u.changeT = 0;
            u.fromX = ROAD_W / 2 + 6.2;
            u.toX = LANES[lane];
            u.cruiseSpeed = 16 + Math.random() * 12;
            u.normalCruiseSpeed = u.cruiseSpeed;
            u.signal = 1;
            u.signalT = 0;
            u.blinkT = 0;
            u.fromLane = lane;
            u.decisionT = 2;
            scene.add(car);
            traffic.push(car);
        }

        function updateRamps() {
            exitHintText = '';
            var exitEnded = false;
            for (var ri = 0; ri < rampFeatures.length; ri++) {
                var feature = rampFeatures[ri];
                var rel = feature.distance - distance;
                if (rel < -60) {
                    feature.distance += RAMP_SPACING * RAMP_SLOTS;
                    feature.spawned = false;
                    rel = feature.distance - distance;
                }
                var featureZ = player.position.z - rel;
                feature.group.position.z = featureZ;
                feature.group.position.y = worldElevation(featureZ);
                feature.group.position.x = roadCurveOffset(featureZ) - roadCurveOffset(player.position.z);
                feature.group.rotation.y = -roadTangentAt(featureZ);
                feature.group.visible = rel > -50 && rel < 520;

                if (feature.type === 'entry') {
                    if (!feature.spawned && rel < 460 && rel > 200) {
                        feature.spawned = true;
                        spawnMergeCar(player.position.z - rel);
                    }
                } else {
                    if (rel < 170 && rel > -8) exitHintText = 'EXIT →';
                    if (rel <= 2 && rel >= -8 && player.position.x > maxX - 1.05) {
                        exitEnded = true;
                    }
                }
            }
            if (exitEnded) {
                tone(660, 0.3, 'triangle', 0.07, 990);
                endGame(distance + checkpointsPassed * CHECKPOINT_BONUS + driftScore + EXIT_BONUS);
                return true;
            }
            return false;
        }

        /* ---------------- Coins and jump ramps ---------------- */
        var coinGeo = new THREE.TorusGeometry(0.34, 0.1, 8, 18);
        var coinMat = new THREE.MeshStandardMaterial({
            color: 0xffcf4d, emissive: 0xffb703, emissiveIntensity: 0.85,
            metalness: 0.85, roughness: 0.22
        });
        var trackCoins = [];
        for (var tci = 0; tci < 16; tci++) {
            var coinMesh = new THREE.Mesh(coinGeo, coinMat);
            coinMesh.position.y = 1.15;
            coinMesh.userData.distance = 180 + tci * 75;
            coinMesh.userData.laneX = LANES[tci % LANES.length];
            coinMesh.userData.collected = false;
            scene.add(coinMesh);
            trackCoins.push(coinMesh);
        }

        function updateCoins(prevDistance) {
            for (var ci = 0; ci < trackCoins.length; ci++) {
                var coin = trackCoins[ci];
                if (coin.userData.distance + 60 < distance) {
                    coin.userData.distance += trackCoins.length * 75;
                    coin.userData.laneX = LANES[Math.floor(Math.random() * LANES.length)];
                    coin.userData.collected = false;
                }
                var rel = coin.userData.distance - distance;
                var coinZ = player.position.z - rel;
                coin.position.set(coin.userData.laneX + (roadCurveOffset(coinZ) - roadCurveOffset(player.position.z)), 1.15 + worldElevation(coinZ), coinZ);
                coin.rotation.z += 0.055;
                coin.visible = !coin.userData.collected && rel > -12 && rel < 340;
                if (!coin.userData.collected &&
                    coin.userData.distance > prevDistance - 2 && coin.userData.distance <= distance + 2 &&
                    Math.abs(coin.userData.laneX - player.position.x) < 1.4) {
                    coin.userData.collected = true;
                    coin.visible = false;
                    coinsCollected++;
                    tone(880, 0.12, 'square', 0.05, 1320);
                    updateRaceHud();
                }
            }
        }

        var JUMP_RAMP_SPACING = 720;
        var jumpRamps = [];

        function buildJumpRamp() {
            var group = new THREE.Group();
            var deckMat = standard(0x3a4049, { metalness: 0.5, roughness: 0.55 });
            var deck = boxMesh(3.3, 0.24, 8.8, deckMat);
            deck.rotation.x = 0.26;
            deck.position.set(0, 0.85, 0);
            group.add(deck);
            var brace = boxMesh(3.4, 0.32, 2.2, standard(0x23272e, { metalness: 0.6 }));
            brace.position.set(0, 0.16, 3.1);
            group.add(brace);
            [-1, 1].forEach(function (side) {
                var stripe = boxMesh(0.16, 0.06, 8.7, new THREE.MeshBasicMaterial({ color: 0xffc400 }));
                stripe.rotation.x = 0.26;
                stripe.position.set(side * 1.55, 0.9, 0);
                group.add(stripe);
            });
            var signTex = rampSignTexture('JUMP ▲', '#7a4a00');
            var sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
            sign.position.set(0, 2.9, 3.4);
            group.add(sign);
            return group;
        }

        for (var jri = 0; jri < 3; jri++) {
            var jumpGroup = buildJumpRamp();
            var jumpLane = LANES[jri % LANES.length];
            jumpGroup.userData.distance = 420 + jri * JUMP_RAMP_SPACING;
            jumpGroup.userData.laneX = jumpLane;
            jumpGroup.position.set(jumpLane, 0, player.position.z - jumpGroup.userData.distance);
            scene.add(jumpGroup);
            jumpRamps.push(jumpGroup);
        }

        function startRampPhysics(boost) {
            if (!rampWorld || !global.CANNON) {
                vy = boost;
                playerY = 0.3;
                tone(160, 0.28, 'sawtooth', 0.07, 320);
                return;
            }
            if (rampPhysicsActive) {
                vy = Math.max(vy, boost);
                return;
            }
            if (!rampBody) {
                rampBody = new global.CANNON.Body({ mass: 1150 });
                rampBody.addShape(new global.CANNON.Box(new global.CANNON.Vec3(0.9, 0.35, 1.6)));
                rampBody.linearDamping = 0.02;
                rampBody.angularDamping = 0.25;
            }
            rampBody.position.set(player.position.x, 0.35 + roadElev + Math.max(0.3, playerY), player.position.z);
            rampBody.velocity.set(0, boost, 0);
            rampBody.angularVelocity.set(0, 0, 0);
            rampBody.quaternion.setFromEuler(0, 0, 0);
            if (rampWorld.bodies.indexOf(rampBody) < 0) rampWorld.addBody(rampBody);
            rampPhysicsActive = true;
            rampPrevVy = boost;
            playerY = Math.max(0.3, playerY);
            tone(160, 0.28, 'sawtooth', 0.07, 320);
        }

        function updateRampPhysics(dt) {
            if (!rampPhysicsActive || !rampBody || !rampWorld) return false;
            // Cannon handles the vertical arc and ground impact. X/Z stay with
            // the arcade road so the camera and traffic keep their world space.
            rampBody.position.x = player.position.x;
            rampBody.position.z = player.position.z;
            rampBody.velocity.x = 0;
            rampBody.velocity.z = 0;
            rampWorld.step(1 / 60, dt, 4);
            var nextY = Math.max(0, rampBody.position.y - 0.35);
            var prevY = playerY;
            playerY = nextY;
            player.position.y = roadElev + playerY;
            var currentVy = rampBody.velocity.y;
            if (playerY <= 0.02 && currentVy <= 0.5) {
                if (prevY > 0.12) {
                    suspensionImpulse = Math.max(suspensionImpulse, Math.min(1, Math.abs(rampPrevVy) / 26));
                    spawnSparks(player.position.x, 0.12, player.position.z, 10);
                }
                rampPhysicsActive = false;
                rampBody.velocity.set(0, 0, 0);
                rampWorld.removeBody(rampBody);
                playerY = 0;
                vy = 0;
            }
            rampPrevVy = currentVy;
            return true;
        }

        function updateJumpRamps(prevDistance) {
            for (var ji = 0; ji < jumpRamps.length; ji++) {
                var ramp = jumpRamps[ji];
                if (ramp.userData.distance + 80 < distance) {
                    ramp.userData.distance += jumpRamps.length * JUMP_RAMP_SPACING;
                    ramp.userData.laneX = LANES[Math.floor(Math.random() * LANES.length)];
                }
                var rel = ramp.userData.distance - distance;
                var rampZ = player.position.z - rel;
                ramp.position.set(ramp.userData.laneX + (roadCurveOffset(rampZ) - roadCurveOffset(player.position.z)), worldElevation(rampZ), rampZ);
                ramp.rotation.y = -roadTangentAt(rampZ);
                ramp.visible = rel > -45 && rel < 480;
                if (!terrainAirborne && playerY < 0.2 && Math.abs(speed) > 25 && Math.abs(ramp.userData.laneX - player.position.x) < 1.8 &&
                    ramp.userData.distance > prevDistance && ramp.userData.distance <= distance + 2) {
                    startRampPhysics(Math.min(34, 12 + Math.abs(speed) * 0.11));
                }
            }
        }

        function buildGiftRing(index) {
            var group = new THREE.Group();
            var ringColor = index % 2 ? 0xff3b4f : 0x2a9d8f;
            var ringMat = new THREE.MeshStandardMaterial({
                color: ringColor, emissive: ringColor, emissiveIntensity: 0.95,
                metalness: 0.7, roughness: 0.24
            });
            var ring = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.13, 8, 40), ringMat);
            group.add(ring);
            var gold = new THREE.MeshStandardMaterial({
                color: 0xffd166, emissive: 0xffb703, emissiveIntensity: 0.65,
                metalness: 0.82, roughness: 0.2
            });
            var gift = new THREE.Group();
            var box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.0), new THREE.MeshStandardMaterial({
                color: 0xc1121f, emissive: 0x5a0505, emissiveIntensity: 0.55, roughness: 0.5
            }));
            gift.add(box);
            var ribH = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 1.06), gold);
            var ribV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.06, 1.06), gold);
            gift.add(ribH); gift.add(ribV);
            var bowL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), gold);
            bowL.scale.set(1.4, 0.8, 0.8); bowL.position.set(-0.13, 0.58, 0);
            gift.add(bowL);
            var bowR = bowL.clone(); bowR.position.x = 0.13;
            gift.add(bowR);
            group.add(gift);
            group.userData.gift = gift;
            scene.add(group);
            return group;
        }

        if (giftMode) {
            var GIFT_SPACING = 600;
            for (var gi = 0; gi < GIFT_TARGET; gi++) {
                var giftRing = buildGiftRing(gi);
                giftRing.userData.distance = 360 + gi * GIFT_SPACING;
                giftRing.userData.lane = (gi * 2 + 1) % LANES.length;
                giftRing.userData.high = gi % 2 === 1;
                giftRing.userData.y = giftRing.userData.high ? 5.0 : 2.0;
                giftRing.userData.delivered = false;
                giftRing.userData.missed = false;
                giftRings.push(giftRing);
            }
        }

        function updateGiftRun(dt) {
            if (!giftMode) return false;
            giftTimer -= dt;
            for (var gr = 0; gr < giftRings.length; gr++) {
                var ring = giftRings[gr];
                if (ring.userData.delivered || ring.userData.missed) continue;
                var rel = ring.userData.distance - distance;
                var ringZ = player.position.z - rel;
                var ringX = LANES[ring.userData.lane] + (roadCurveOffset(ringZ) - roadCurveOffset(player.position.z));
                ring.position.set(ringX, ring.userData.y + worldElevation(ringZ), ringZ);
                ring.userData.gift.rotation.y += dt * 1.15;
                ring.visible = rel > -30 && rel < 700;
                if (rel <= 0 && rel > -20) {
                    var hit = ring.userData.high
                        ? (flyTime > 0 && playerY > 3.0 && Math.abs(player.position.x - ringX) < 2.6)
                        : (playerY < 2.1 && Math.abs(player.position.x - ringX) < 2.4);
                    if (hit) {
                        ring.userData.delivered = true;
                        ring.visible = false;
                        giftsDelivered++;
                        giftScore += 1000;
                        giftTimer += 8;
                        racerBanner('DELIVERED +8s');
                        tone(720, 0.18, 'triangle', 0.07, 1080);
                        spawnSparks(ringX, ring.userData.y, ringZ, 34);
                        if (giftsDelivered >= GIFT_TARGET) {
                            endGame(giftScore + Math.round(distance));
                            return true;
                        }
                    } else {
                        ring.userData.missed = true;
                        ring.visible = false;
                        racerBanner('MISSED GIFT');
                        tone(150, 0.2, 'square', 0.05, 180);
                    }
                }
            }
            if (giftTimer <= 0) {
                endGame(giftScore + Math.round(distance));
                return true;
            }
            return false;
        }

        function updateRaceHud() {
            var ign = document.getElementById('g3dIgnition');
            if (ign) {
                ign.style.display = engineOn ? 'none' : 'flex';
                var fill = document.getElementById('g3dIgnitionFill');
                if (fill) fill.style.width = Math.round(ignition * 100) + '%';
            }
            var nitroWrap = document.getElementById('g3dNitro');
            if (nitroWrap) {
                nitroWrap.classList.toggle('is-active', nitroActive);
                var nitroFill = document.getElementById('g3dNitroFill');
                if (nitroFill) nitroFill.style.width = Math.round(nitro) + '%';
            }
            var throttleFill = document.getElementById('g3dThrottleFill');
            if (throttleFill) throttleFill.style.height = Math.round(throttleDisplay * 100) + '%';
            var brakeFill = document.getElementById('g3dBrakeFill');
            if (brakeFill) brakeFill.style.height = Math.round(brakeDisplay * 100) + '%';
            var coinEl = document.getElementById('g3dRunCoins');
            if (coinEl) setPillText('g3dRunCoins', coinsCollected);
            var gearWrap = document.getElementById('g3dGears');
            if (gearWrap) {
                var gearBtns = gearWrap.querySelectorAll('button');
                for (var gbi = 0; gbi < gearBtns.length; gbi++) {
                    gearBtns[gbi].classList.toggle('is-active', gearBtns[gbi].getAttribute('data-gear') === gearMode);
                }
            }
        }

        /* ---------------- Crash physics and debris ---------------- */
        var crashActive = false;
        var crashWorld = makePhysicsWorld(-24);
        if (crashWorld) {
            crashWorld.defaultContactMaterial.friction = 0.015;
            crashWorld.defaultContactMaterial.restitution = 0.12;
        }
        var rampWorld = makePhysicsWorld(-24);
        var rampBody = null;
        var rampPhysicsActive = false;
        var rampPrevVy = 0;
        var crashWreckBodies = [];
        var crashWheels = [];
        var crashSprings = [];
        var crashPlayerBody = null;
        var crashOtherBody = null;
        var crashFatal = false;
        var crashSoftBody = null;
        var crashSoftBase = null;
        var crashSoftDent = null;
        var crashPrevPixelRatio = 1;
        var crashRealT = 0;
        var crashStartMs = 0;
        var crashScore = 0;
        var crashVx = 0, crashSpinX = 0, crashSpinY = 0, crashSpinZ = 0;
        var warningT = 0;
        var honkCooldown = 0;
        var crashCar = null, crashCarVx = 0, crashCarVz = 0, crashCarSpin = 0;
        var crashWheel = null, crashWheelVx = 0, crashWheelVy = 0, crashWheelVz = 0, crashWheelSpin = 0;
        var crashBoard = null, crashBoardVx = 0, crashBoardVy = 0, crashBoardVz = 0, crashBoardSpin = 0;
        var crashDebris = [];
        var debrisColors = [0xd9e2ec, 0xff4d5e, 0x2b2b2b, 0xffd166, 0x4cc9f0];        for (var cdi = 0; cdi < (isMobileDevice ? 18 : 26); cdi++) {
            var debrisMat = new THREE.MeshBasicMaterial({ color: debrisColors[cdi % debrisColors.length] });
            var debrisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09 + Math.random() * 0.12, 0.06 + Math.random() * 0.1, 0.05 + Math.random() * 0.1), debrisMat);
            debrisMesh.visible = false;
            scene.add(debrisMesh);
            crashDebris.push({
                mesh: debrisMesh, vx: 0, vy: 0, vz: 0,
                spinX: 0, spinY: 0, spinZ: 0, life: 0
            });
        }

        /* Sparks: cheap additive points that burst on impact and bounces. */
        var SPARK_COUNT = isMobileDevice ? 100 : 160;
        var sparkGeometry = new THREE.BufferGeometry();
        var sparkPositions = new Float32Array(SPARK_COUNT * 3);
        var sparkVelocities = new Float32Array(SPARK_COUNT * 3);
        var sparkLives = new Float32Array(SPARK_COUNT);
        for (var spi = 0; spi < SPARK_COUNT; spi++) {
            sparkPositions[spi * 3 + 1] = -999;
        }
        sparkGeometry.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
        var sparkMaterial = new THREE.PointsMaterial({
            color: 0xffc24a, size: 0.16, transparent: true, opacity: 0.95,
            blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
        });
        var sparkPoints = new THREE.Points(sparkGeometry, sparkMaterial);
        sparkPoints.frustumCulled = false;
        scene.add(sparkPoints);
        var sparkCursor = 0;

        function spawnSparks(x, y, z, count) {
            for (var n = 0; n < count; n++) {
                var i = sparkCursor % SPARK_COUNT;
                sparkCursor++;
                sparkPositions[i * 3] = x + (Math.random() - 0.5) * 1.2;
                sparkPositions[i * 3 + 1] = y + worldElevation(z) + Math.random() * 0.6;
                sparkPositions[i * 3 + 2] = z + (Math.random() - 0.5) * 1.2;
                sparkVelocities[i * 3] = (Math.random() - 0.5) * 26;
                sparkVelocities[i * 3 + 1] = 6 + Math.random() * 20;
                sparkVelocities[i * 3 + 2] = (Math.random() - 0.5) * 20;
                sparkLives[i] = 0.5 + Math.random() * 0.9;
            }
            sparkGeometry.attributes.position.needsUpdate = true;
        }

        function updateSparks(dt) {
            var changed = false;
            for (var i = 0; i < SPARK_COUNT; i++) {
                if (sparkLives[i] <= 0) continue;
                sparkLives[i] -= dt;
                var ix = i * 3;
                sparkPositions[ix] += sparkVelocities[ix] * dt;
                sparkPositions[ix + 1] += sparkVelocities[ix + 1] * dt;
                sparkPositions[ix + 2] += sparkVelocities[ix + 2] * dt + speed * dt;
                sparkVelocities[ix + 1] -= 32 * dt;
                var sparkFloor = 0.06 + worldElevation(sparkPositions[ix + 2]);
                if (sparkPositions[ix + 1] < sparkFloor) {
                    sparkPositions[ix + 1] = sparkFloor;
                    sparkVelocities[ix + 1] = Math.abs(sparkVelocities[ix + 1]) * 0.32;
                    sparkVelocities[ix] *= 0.6;
                    sparkVelocities[ix + 2] *= 0.6;
                }
                if (sparkLives[i] <= 0) sparkPositions[ix + 1] = -999;
                changed = true;
            }
            if (changed) sparkGeometry.attributes.position.needsUpdate = true;
        }

        function spawnCrashDebris(x, z) {
            for (var di = 0; di < crashDebris.length; di++) {
                var d = crashDebris[di];
                d.mesh.visible = true;
                d.mesh.position.set(x + (Math.random() - 0.5) * 1.2, 0.7 + worldElevation(z) + Math.random() * 0.5, z);
                d.mesh.scale.setScalar(1);
                d.vx = (Math.random() - 0.5) * 16;
                d.vy = 4 + Math.random() * 12;
                d.vz = (Math.random() - 0.5) * 12 - 2;
                d.spinX = (Math.random() - 0.5) * 14;
                d.spinY = (Math.random() - 0.5) * 14;
                d.spinZ = (Math.random() - 0.5) * 14;
                d.life = 1.7 + Math.random() * 0.6;
            }
        }

        function updateCrashDebris(dt) {
            for (var ui = 0; ui < crashDebris.length; ui++) {
                var d = crashDebris[ui];
                if (d.life <= 0) { d.mesh.visible = false; continue; }
                d.life -= dt;
                d.mesh.position.x += d.vx * dt;
                d.mesh.position.y += d.vy * dt;
                d.mesh.position.z += (d.vz + speed) * dt;
                d.vy -= 24 * dt;
                d.mesh.rotation.x += d.spinX * dt;
                d.mesh.rotation.y += d.spinY * dt;
                d.mesh.rotation.z += d.spinZ * dt;
                d.mesh.scale.setScalar(Math.max(0.05, Math.min(1, d.life)));
                if (d.mesh.position.y < 0.05) { d.mesh.position.y = 0.05; d.vy = Math.abs(d.vy) * 0.3; }
                if (d.life <= 0) d.mesh.visible = false;
            }
        }

        function spawnCrashSmoke(x, z, count) {
            for (var n = 0; n < count; n++) {
                var entry = driftPuffs[driftPuffCursor % driftPuffs.length];
                driftPuffCursor++;
                entry.life = 0.9 + Math.random() * 0.4;
                entry.maxLife = entry.life;
                entry.baseScale = 1 + Math.random() * 0.8;
                entry.sprite.position.set(x + (Math.random() - 0.5) * 1.8, 0.3 + worldElevation(z) + Math.random() * 0.5, z + (Math.random() - 0.5) * 2);
                entry.sprite.scale.set(entry.baseScale, entry.baseScale, 1);
            }
        }

        function crumpleCarPart(group, zone, severity) {
            if (!group) return;
            var hitCount = 0;
            group.traverse(function (child) {
                if (!child || !child.isMesh) return;
                if (child.userData && child.userData.fakeShadow) return;
                if (child.material && child.material.transparent) return;
                var p = child.position;
                var hit = zone === 'front' ? p.z < 0.4 :
                    zone === 'rear' ? p.z > -0.4 :
                    zone === 'left' ? p.x < 0.2 : p.x > -0.2;
                if (!hit) return;
                hitCount++;
                if (zone === 'front' || zone === 'rear') {
                    var zs = zone === 'front' ? -1 : 1;
                    child.position.z += zs * severity * 0.45;
                    child.scale.z *= Math.max(0.18, 1 - severity * 1.5);
                    child.scale.y *= 1 + severity * 0.28;
                    child.rotation.x += zs * severity * 0.52;
                } else {
                    var xs = zone === 'left' ? -1 : 1;
                    child.position.x -= xs * severity * 0.35;
                    child.scale.x *= Math.max(0.22, 1 - severity * 1.25);
                    child.scale.y *= 1 + severity * 0.24;
                    child.rotation.z += xs * severity * 0.55;
                }
            });
            // A visible shell crush so damage reads even at a glance.
            if (zone === 'front') {
                group.scale.z *= 1 - severity * 0.45;
                group.scale.x *= 1 + severity * 0.15;
                group.position.z -= severity * 0.28;
            } else if (zone === 'rear') {
                group.scale.z *= 1 - severity * 0.34;
                group.scale.x *= 1 + severity * 0.12;
                group.position.z += severity * 0.22;
            } else if (zone === 'left') {
                group.scale.x *= 1 - severity * 0.4;
                group.scale.y *= 1 + severity * 0.12;
                group.position.x -= severity * 0.24;
            } else {
                group.scale.x *= 1 - severity * 0.4;
                group.scale.y *= 1 + severity * 0.12;
                group.position.x += severity * 0.24;
            }
        }

        function setCrashCinema(on) {
            var overlay = document.getElementById('g3dCinema');
            if (overlay) overlay.classList.toggle('is-active', !!on);
            if (!renderer || !renderer.domElement) return;
            try {
                if (on) {
                    crashPrevPixelRatio = renderer.getPixelRatio();
                    var h = Math.max(1, renderer.domElement.clientHeight);
                    var ratio = Math.max(0.35, Math.min(1, 720 / h));
                    renderer.setPixelRatio(ratio);
                    renderer.setSize(renderer.domElement.clientWidth, h, false);
                    renderer.toneMappingExposure = 1.22;
                } else {
                    renderer.setPixelRatio(crashPrevPixelRatio || 1);
                    renderer.setSize(renderer.domElement.clientWidth, renderer.domElement.clientHeight, false);
                    renderer.toneMappingExposure = 1.08;
                }
            } catch (e) {}
        }

        function clearSoftWreck() {
            if (crashSoftBody) {
                scene.remove(crashSoftBody);
                disposeObject(crashSoftBody);
                crashSoftBody = null;
            }
            crashSoftBase = null;
            crashSoftDent = null;
            player.visible = true;
        }

        function buildMergedPlayerGeometry() {
            player.updateMatrixWorld(true);
            var inv = new THREE.Matrix4().copy(player.matrixWorld).invert();
            var positions = [], normals = [], colors = [];
            var sources = [];
            player.children.forEach(function (child) {
                if (child === driverRagdoll) return;
                sources.push(child);
            });
            sources.forEach(function (root) {
                root.traverse(function (mesh) {
                    if (!mesh || !mesh.isMesh || !mesh.geometry) return;
                    if (mesh.userData && mesh.userData.fakeShadow) return;
                    var g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
                    var m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
                    g.applyMatrix4(m);
                    if (!g.attributes.normal) g.computeVertexNormals();
                    var pa = g.attributes.position.array;
                    var na = g.attributes.normal.array;
                    var mat = mesh.material;
                    if (Array.isArray(mat)) mat = mat[0];
                    var col = new THREE.Color(0xc8d0d8);
                    if (mat && mat.color) col.copy(mat.color);
                    if (mat && mat.transparent) col.multiplyScalar(0.58);
                    for (var i = 0; i < pa.length; i += 3) {
                        positions.push(pa[i], pa[i + 1], pa[i + 2]);
                        normals.push(na[i], na[i + 1], na[i + 2]);
                        colors.push(col.r, col.g, col.b);
                    }
                    g.dispose();
                });
            });
            if (!positions.length) return null;
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
            geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
            geo.computeBoundingSphere();
            return geo;
        }

        function buildSoftWreck(zone, severity) {
            clearSoftWreck();
            var spec = player.userData.spec || {};
            var geo = buildMergedPlayerGeometry();
            if (!geo) return;
            var pos = geo.attributes.position;
            var base = new Float32Array(pos.array.length);
            var dent = new Float32Array(pos.array.length);
            var width = (spec.width || 1.8);
            var len = (spec.len || 3.2);
            var impactX = zone === 'left' ? -width * 0.5 : zone === 'right' ? width * 0.5 : 0;
            var impactZ = zone === 'front' ? -len * 0.5 : zone === 'rear' ? len * 0.5 : 0;
            var dirX = zone === 'left' ? 1 : zone === 'right' ? -1 : 0;
            var dirZ = zone === 'front' ? 1 : zone === 'rear' ? -1 : 0;
            for (var i = 0; i < pos.count; i++) {
                var ix = i * 3;
                var x = pos.array[ix], y = pos.array[ix + 1], z = pos.array[ix + 2];
                base[ix] = x; base[ix + 1] = y; base[ix + 2] = z;
                // Smooth crumple-zone falloff: the impact area deforms, while
                // the occupant cell stays mostly intact.
                var dx = x - impactX, dz = z - impactZ;
                var dist = Math.sqrt(dx * dx + dz * dz);
                var falloff = Math.exp(-(dist * dist) / (2 * 0.72 * 0.72));
                if (falloff < 0.015) continue;
                var f = severity * 1.15 * falloff;
                var cabinGuard = (Math.abs(z) < len * 0.22 && y > 0.45) ? 0.28 : 1;
                f *= cabinGuard;
                dent[ix] += dirX * f * 0.78 + (Math.random() - 0.5) * f * 0.045;
                dent[ix + 1] += -f * 0.18 + (Math.random() - 0.5) * f * 0.035;
                dent[ix + 2] += dirZ * f * 0.78 + (Math.random() - 0.5) * f * 0.045;
            }
            pos.needsUpdate = true;
            geo.computeVertexNormals();
            var mat = new THREE.MeshPhysicalMaterial({
                vertexColors: true, metalness: 0.4, roughness: 0.24,
                clearcoat: 0.95, clearcoatRoughness: 0.1
            });
            crashSoftBody = new THREE.Mesh(geo, mat);
            crashSoftBody.position.copy(player.position);
            crashSoftBody.quaternion.copy(player.quaternion);
            crashSoftBase = base;
            crashSoftDent = dent;
            scene.add(crashSoftBody);
            player.visible = false;
        }

        function updateSoftWreck() {
            if (!crashSoftBody || !crashSoftBase) return;
            crashSoftBody.position.copy(player.position);
            crashSoftBody.quaternion.copy(player.quaternion);
            var pos = crashSoftBody.geometry.attributes.position;
            var arr = pos.array;
            var settle = Math.max(0, 1 - crashRealT / 2.8);
            var wobble = 1 + Math.sin(crashRealT * 22) * 0.16 * settle;
            for (var i = 0; i < arr.length; i++) {
                arr[i] = crashSoftBase[i] + crashSoftDent[i] * wobble;
            }
            pos.needsUpdate = true;
            if (!crashSoftBody.userData.normalAt || crashRealT - crashSoftBody.userData.normalAt > 0.09) {
                crashSoftBody.userData.normalAt = crashRealT;
                crashSoftBody.geometry.computeVertexNormals();
            }
        }

        function launchRagdoll(dir, impactSpeed, zone) {
            if (!driverRagdoll) return;
            scene.attach(driverRagdoll);
            driverRagdoll.position.y += 0.9;
            ragdollActive = true;
            ragdollTethered = true;
            var side = zone === 'left' ? -1 : zone === 'right' ? 1 : dir;
            ragdollVx = (side * (3 + Math.min(12, impactSpeed * 0.06)) + dir * 2.0) * 0.55;
            ragdollVy = (5 + Math.min(11, impactSpeed * 0.055)) * 0.6;
            ragdollVz = ((zone === 'front' ? -1 : 1) * (2 + Math.min(10, impactSpeed * 0.045)) + (Math.random() - 0.5) * 3) * 0.55;
            seatbeltStrap.visible = true;
            ragdollSpinX = (Math.random() - 0.5) * 9;
            ragdollSpinY = (Math.random() - 0.5) * 7;
            ragdollSpinZ = (Math.random() - 0.5) * 8;
            (driverRagdoll.userData.limbs || []).forEach(function (limb) {
                limb.spin = (Math.random() - 0.5) * 18;
                limb.mesh.rotation.x = (Math.random() - 0.5) * 1.4;
            });
        }

        function updateRagdoll(dt) {
            if (!ragdollActive || !driverRagdoll) return;
            driverRagdoll.position.x += ragdollVx * dt;
            driverRagdoll.position.y += ragdollVy * dt;
            driverRagdoll.position.z += ragdollVz * dt;
            ragdollVy -= 24 * dt;
            driverRagdoll.rotation.x += ragdollSpinX * dt;
            driverRagdoll.rotation.y += ragdollSpinY * dt;
            driverRagdoll.rotation.z += ragdollSpinZ * dt;
            ragdollSpinX *= Math.max(0, 1 - dt * 1.1);
            ragdollSpinY *= Math.max(0, 1 - dt * 0.9);
            ragdollSpinZ *= Math.max(0, 1 - dt * 1.2);
            (driverRagdoll.userData.limbs || []).forEach(function (limb) {
                limb.mesh.rotation.x += limb.spin * dt;
                limb.spin *= Math.max(0, 1 - dt * 1.4);
            });
            if (ragdollTethered) {
                var seatAnchor = new THREE.Vector3(0.32, 1.18, 0.08).applyMatrix4(player.matrixWorld);
                var toSeat = new THREE.Vector3().subVectors(driverRagdoll.position, seatAnchor);
                var tetherDist = toSeat.length();
                if (tetherDist > 1.25) {
                    toSeat.multiplyScalar(1.25 / tetherDist);
                    driverRagdoll.position.copy(seatAnchor).add(toSeat);
                    ragdollVx *= 0.25;
                    ragdollVy *= 0.3;
                    ragdollVz *= 0.25;
                }
                seatbeltStrap.position.lerpVectors(seatAnchor, driverRagdoll.position, 0.5);
                var strapDir = new THREE.Vector3().subVectors(driverRagdoll.position, seatAnchor);
                var strapLen = Math.max(0.1, strapDir.length());
                seatbeltStrap.scale.z = strapLen;
                seatbeltStrap.lookAt(driverRagdoll.position);
            }
            if (driverRagdoll.position.y < 0.22) {
                driverRagdoll.position.y = 0.22;
                ragdollVy = Math.abs(ragdollVy) * 0.33;
                ragdollVx *= 0.7;
                ragdollVz *= 0.7;
                ragdollSpinX *= 0.6;
                ragdollSpinY *= 0.6;
                ragdollSpinZ *= 0.6;
            }
        }

        function resolveCollision(car, halfWidth) {
            // A full cinematic crash needs a real speed difference. If both
            // cars are moving at a similar pace, it is just a minor bump.
            var relativeKmh = Math.abs(Math.abs(speed) - Math.abs(car.userData.cruiseSpeed || 0)) * 3.6;
            if (relativeKmh >= 50) {
                triggerCrash(car, halfWidth);
                return true;
            }
            // Minor contact: sparks and debris, but no crash sequence.
            var mx2 = (player.position.x + car.position.x) * 0.5;
            var mz2 = (player.position.z + car.position.z) * 0.5;
            spawnCrashDebris(mx2, mz2);
            spawnSparks(mx2, 0.7, mz2, 18 + Math.round(relativeKmh * 0.5));
            spawnCrashSmoke(mx2, mz2, 2);
            applyCrashDamage(relativeKmh / 3.6 * 0.35, 'side');
            var minorLoss = Math.min(0.28, 0.08 + relativeKmh * 0.007);
            speed = Math.max(0, speed * (1 - minorLoss));
            suspensionImpulse = Math.max(suspensionImpulse, Math.min(0.5, 0.2 + relativeKmh * 0.01));
            var dirX = player.position.x >= car.position.x ? 1 : -1;
            player.position.x = Math.max(-maxX, Math.min(maxX, player.position.x + dirX * 0.38));
            car.position.x += dirX * 0.2;
            car.userData.collisionCooldown = 0.8;
            tone(240, 0.12, 'square', 0.07, 120);
            return false;
        }

        function wreckMassFor(spec) {
            var len = (spec && spec.len) || 3.2;
            if (len > 12) return 12000;
            if (len > 9) return 9000;
            if (len > 4.2) return 4200;
            if (len > 3.7) return 2800;
            return 1350;
        }

        function addWreckWheels(body, spec, initialSpeed) {
            if (!crashWorld || !global.CANNON) return;
            var w = spec.width || 1.8;
            var len = spec.len || 3.2;
            var wheelRadius = 0.35;
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p, wi) {
                var ox = p[0] * (w / 2 - 0.04);
                var oz = p[1] * len * 0.31;
                var wheel = new global.CANNON.Body({ mass: 14 });
                wheel.addShape(new global.CANNON.Sphere(wheelRadius));
                wheel.position.set(body.position.x + ox, Math.max(wheelRadius, body.position.y - 0.28), body.position.z + oz);
                wheel.collisionFilterGroup = 0;
                wheel.collisionFilterMask = 0;
                wheel.linearDamping = 0.4;
                wheel.angularDamping = 0.15;
                wheel.angularVelocity.set(-Math.abs(initialSpeed || 0) / wheelRadius, 0, 0);
                crashWorld.addBody(wheel);
                crashWheels.push(wheel);
                var hinge = new global.CANNON.HingeConstraint(body, wheel, {
                    pivotA: new global.CANNON.Vec3(ox, -0.28, oz),
                    axisA: new global.CANNON.Vec3(1, 0, 0),
                    pivotB: new global.CANNON.Vec3(0, 0, 0),
                    axisB: new global.CANNON.Vec3(1, 0, 0)
                });
                crashWorld.addConstraint(hinge);
                var spring = new global.CANNON.Spring(body, wheel, {
                    localAnchorA: new global.CANNON.Vec3(ox, -0.18, oz),
                    localAnchorB: new global.CANNON.Vec3(0, 0, 0),
                    restLength: 0.12,
                    stiffness: 55,
                    damping: 2.4
                });
                crashSprings.push(spring);
            });
        }

        function convertTrafficToWreck(car, sourceBody) {
            if (!crashWorld || !global.CANNON || !car || car.userData.dynamicBody) return null;
            var u = car.userData;
            var spec = u.spec || {};
            if (u.sensorBody) { crashWorld.removeBody(u.sensorBody); u.sensorBody = null; }
            var body = new global.CANNON.Body({ mass: wreckMassFor(spec) });
            body.addShape(new global.CANNON.Box(new global.CANNON.Vec3((spec.width || 1.8) / 2, 0.45, (spec.len || 3.2) / 2)));
            body.position.set(car.position.x, 0.72, car.position.z);
            body.linearDamping = 0.1;
            body.angularDamping = 0.28;
            var svx = sourceBody ? sourceBody.velocity.x : crashVx;
            var svz = sourceBody ? sourceBody.velocity.z : crashCarVz;
            body.velocity.set(svx * 0.72 + (Math.random() - 0.5) * 4, 1.5 + Math.random() * 2.5, svz * 0.72 + (Math.random() - 0.5) * 4);
            var point = new global.CANNON.Vec3(
                car.position.x + (Math.random() - 0.5) * (spec.width || 1.8),
                0.7,
                car.position.z + (Math.random() - 0.5) * (spec.len || 3.2)
            );
            body.applyImpulse(new global.CANNON.Vec3(
                (sourceBody ? sourceBody.velocity.x : 0) * body.mass * 0.16,
                140 + Math.random() * 160,
                (sourceBody ? sourceBody.velocity.z : 0) * body.mass * 0.16
            ), point);
            crashWorld.addBody(body);
            u.dynamicBody = body;
            u.state = 'hit';
            crashWreckBodies.push({ car: car, body: body });
            addWreckWheels(body, spec, u.cruiseSpeed || 0);
            spawnSparks(car.position.x, 0.8, car.position.z, 18);
            spawnCrashSmoke(car.position.x, car.position.z, 3);
            tone(180, 0.14, 'square', 0.06, 80);
            return body;
        }

        function chainPileup() {
            if (!crashWorld) return;
            var sources = [];
            if (crashPlayerBody) sources.push(crashPlayerBody);
            if (crashOtherBody) sources.push(crashOtherBody);
            for (var i = 0; i < crashWreckBodies.length; i++) sources.push(crashWreckBodies[i].body);
            var converted = 0;
            for (var si = 0; si < sources.length && converted < 1; si++) {
                var src = sources[si];
                var speedSq = src.velocity.x * src.velocity.x + src.velocity.z * src.velocity.z;
                if (speedSq < 4) continue;
                for (var ti = 0; ti < traffic.length && converted < 1; ti++) {
                    var c = traffic[ti];
                    var u = c.userData;
                    if (u.dynamicBody || !u.sensorBody) continue;
                    if (u.rampCooldown && elapsed < u.rampCooldown) continue;
                    var spec = u.spec || {};
                    var dx = c.position.x - src.position.x;
                    var dz = c.position.z - src.position.z;
                    var reach = ((spec.len || 3.2) + 3.2) * 0.52 + 0.7;
                    if (dx * dx + dz * dz < reach * reach && Math.abs(src.position.y - 0.7) < 2.0) {
                        convertTrafficToWreck(c, src);
                        converted++;
                    }
                }
            }
        }

        function applyWreckGrip(dt) {
            var all = [];
            if (crashPlayerBody) all.push(crashPlayerBody);
            if (crashOtherBody) all.push(crashOtherBody);
            for (var i = 0; i < crashWreckBodies.length; i++) all.push(crashWreckBodies[i].body);
            for (var j = 0; j < all.length; j++) {
                var b = all[j];
                if (b.position.y < 1.05) {
                    b.velocity.x *= Math.max(0, 1 - dt * 0.55);
                    b.velocity.z *= Math.max(0, 1 - dt * 0.38);
                    b.angularVelocity.y *= Math.max(0, 1 - dt * 0.45);
                }
            }
        }

        function syncExtraWrecks() {
            for (var i = 0; i < crashWreckBodies.length; i++) {
                var entry = crashWreckBodies[i];
                var b = entry.body;
                entry.car.position.set(b.position.x, Math.max(0, b.position.y - 0.72) + worldElevation(b.position.z), b.position.z);
                entry.car.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
            }
        }

        function applyCrashDamage(impactSpeed, zone) {
            var norm = Math.min(1, Math.max(0, impactSpeed / 52));
            carDamage.engine = Math.min(1, carDamage.engine + 0.1 + norm * 0.55);
            carDamage.steering = Math.min(1, carDamage.steering + norm * 0.45);
            carDamage.transmission = Math.min(1, carDamage.transmission + norm * 0.4);
            carDamage.suspension = Math.min(1, carDamage.suspension + norm * 0.5);
            if (norm > 0.3 && Math.random() < 0.7) {
                var tire = Math.floor(Math.random() * 4);
                carDamage.tires[tire] = 1;
                var pivot = player.userData.suspensionPivots && player.userData.suspensionPivots[tire];
                if (pivot) pivot.visible = false;
                spawnCrashSmoke(player.position.x, player.position.z, 4);
            }
            if (norm > 0.55 && player.userData.cabin) player.userData.cabin.visible = false;
            if (carDamage.engine > 0.7) carDamage.fire = 1;
        }

        function updateDamageEffects(dt) {
            if (carDamage.fire > 0) {
                for (var f = 0; f < damageFireSprites.length; f++) {
                    var flame = damageFireSprites[f];
                    flame.visible = true;
                    var flicker = 0.75 + Math.sin(elapsed * 19 + f * 2.1) * 0.22;
                    flame.scale.set(1.1 * flicker, 1.7 * flicker, 1);
                    flame.material.opacity = 0.55 + Math.sin(elapsed * 23 + f) * 0.2;
                }
                damageSmokeT -= dt;
                if (damageSmokeT <= 0) {
                    damageSmokeT = 0.28;
                    spawnCrashSmoke(player.position.x, player.position.z, 2);
                }
            } else if (carDamage.engine > 0.45) {
                damageSmokeT -= dt;
                if (damageSmokeT <= 0) {
                    damageSmokeT = 0.6;
                    spawnCrashSmoke(player.position.x, player.position.z, 1);
                }
            }
        }

        function triggerCrash(car, halfWidth) {
            if (crashActive) return;
            fsdActive = false;
            var fsdOverlay = document.getElementById('g3dFsd');
            if (fsdOverlay) fsdOverlay.classList.remove('is-active');
            crashActive = true;
            crashRealT = 0;
            crashFatal = false;
            for (var wi = 0; wi < crashWreckBodies.length; wi++) {
                if (crashWorld) crashWorld.removeBody(crashWreckBodies[wi].body);
            }
            crashWreckBodies = [];
            for (var wj = 0; wj < crashWheels.length; wj++) {
                if (crashWorld) crashWorld.removeBody(crashWheels[wj]);
            }
            crashWheels = [];
            crashSprings = [];
            crashStartMs = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
            crashScore = distance + checkpointsPassed * CHECKPOINT_BONUS + driftScore;
            var spec = car.userData && car.userData.spec ? car.userData.spec : {};
            var mass = Math.max(0.8, Math.min(2.2, ((spec.width || 1.8) * (spec.len || 3.2)) / 8));
            var dir = player.position.x >= car.position.x ? 1 : -1;
            var impactSpeed = Math.abs(speed - (car.userData.cruiseSpeed || 0));
            applyCrashDamage(impactSpeed, zone);
            var dz = car.position.z - player.position.z;
            var zone = Math.abs(dz) > 1.9 ? (dz < 0 ? 'front' : 'rear') : (player.position.x >= car.position.x ? 'right' : 'left');
            // Each crumple zone absorbs part of the impact. The struck corner
            // deforms more and the impulse is reduced by the absorbed energy.
            var absorb = zone === 'front' ? 0.6 : zone === 'rear' ? 0.52 : 0.44;
            var severity = Math.min(0.44, 0.07 + impactSpeed * 0.0055);
            crashFatal = !!(spec.bus && impactSpeed * 3.6 > 55);
            var impulse = Math.max(0, impactSpeed * mass * 0.32) * (1 - absorb * 0.55);
            crashVx = dir * (3 + impulse);
            crashSpinX = (Math.random() - 0.5) * 1.0 * (1 - absorb * 0.4);
            crashSpinY = dir * (0.7 + Math.random() * 1.0) * (1 - absorb * 0.35);
            crashSpinZ = dir * (0.4 + Math.random() * 0.8) * (1 - absorb * 0.4);
            vy = (3 + Math.min(10, impactSpeed * 0.05)) * (0.55 + absorb * 0.45);
            playerY = 0.25;
            speed *= Math.max(0.03, 0.28 - absorb * 0.24);
            crashCar = car;
            crashCarVx = -dir * (3 + Math.random() * 5) * mass * (1 - absorb * 0.35);
            crashCarVz = 3 + Math.random() * 7;
            crashCarSpin = -dir * (0.7 + Math.random() * 1.0);
            if (car.userData) {
                car.userData.state = 'hit';
                if (car.userData.sensorBody && crashWorld) crashWorld.removeBody(car.userData.sensorBody);
                car.userData.sensorBody = null;
            }

            if (crashWorld && global.CANNON) {
                if (crashPlayerBody) crashWorld.removeBody(crashPlayerBody);
                if (crashOtherBody) crashWorld.removeBody(crashOtherBody);
                var pSpec = player.userData.spec || {};
                crashPlayerBody = new global.CANNON.Body({ mass: 1150 });
                crashPlayerBody.addShape(new global.CANNON.Box(new global.CANNON.Vec3((pSpec.width || 1.8) / 2, 0.38, (pSpec.len || 3.2) / 2)));
                crashPlayerBody.position.set(player.position.x, 0.72, player.position.z);
                crashPlayerBody.linearDamping = 0.12;
                crashPlayerBody.angularDamping = 0.28;
                crashPlayerBody.velocity.set(crashVx, vy, 0);
                crashPlayerBody.angularVelocity.set(crashSpinX, crashSpinY, crashSpinZ);
                crashWorld.addBody(crashPlayerBody);

                crashOtherBody = new global.CANNON.Body({ mass: Math.max(500, mass * 900) });
                crashOtherBody.addShape(new global.CANNON.Box(new global.CANNON.Vec3((spec.width || 1.8) / 2, 0.38, (spec.len || 3.2) / 2)));
                crashOtherBody.position.set(car.position.x, 0.72, car.position.z);
                crashOtherBody.linearDamping = 0.12;
                crashOtherBody.angularDamping = 0.32;
                crashOtherBody.velocity.set(crashCarVx, 0, crashCarVz);
                crashOtherBody.angularVelocity.set(0, crashCarSpin, 0);
                crashWorld.addBody(crashOtherBody);
                car.userData.dynamicBody = crashOtherBody;
                addWreckWheels(crashPlayerBody, pSpec, impactSpeed);
                addWreckWheels(crashOtherBody, spec, car.userData.cruiseSpeed || 0);
                var contactPoint = new global.CANNON.Vec3(
                    (player.position.x + car.position.x) * 0.5,
                    0.68,
                    (player.position.z + car.position.z) * 0.5
                );
                crashOtherBody.applyImpulse(new global.CANNON.Vec3(
                    crashCarVx * crashOtherBody.mass * 0.12,
                    110,
                    crashCarVz * crashOtherBody.mass * 0.12
                ), contactPoint);
            }

            crumpleCarPart(player.userData.bodyGroup, zone, severity);
            nodeBeamImpact(player, zone, severity);
            crumpleCarPart(car.userData && car.userData.bodyGroup, zone === 'left' ? 'right' : zone === 'right' ? 'left' : zone, severity * 0.72);
            if (car && car.userData) nodeBeamImpact(car, zone === 'left' ? 'right' : zone === 'right' ? 'left' : zone, severity * 0.72);
            launchRagdoll(dir, impactSpeed, zone);
            buildSoftWreck(zone, severity);
            setCrashCinema(true);

            if (Math.abs(speed) > 40) {
                var pivots = player.userData.suspensionPivots || [];
                var springs = player.userData.suspensionSprings || [];
                if (pivots.length) {
                    crashWheel = pivots.pop();
                    springs.pop();
                    scene.attach(crashWheel);
                    crashWheelVx = dir * (6 + Math.random() * 8);
                    crashWheelVy = 5 + Math.random() * 6;
                    crashWheelVz = (Math.random() - 0.3) * 10;
                    crashWheelSpin = (Math.random() - 0.5) * 8;
                }
                if (player.userData.board) {
                    crashBoard = player.userData.board;
                    scene.attach(crashBoard);
                    crashBoardVx = dir * (5 + Math.random() * 7);
                    crashBoardVy = 5 + Math.random() * 7;
                    crashBoardVz = (Math.random() - 0.4) * 9;
                    crashBoardSpin = (Math.random() - 0.5) * 9;
                }
            }

            spawnCrashDebris(car.position.x, car.position.z);
            spawnSparks(car.position.x, 0.9, car.position.z, 60);
            spawnCrashSmoke(car.position.x, car.position.z, 5);
            crashSound();
            tone(70, 0.8, 'sawtooth', 0.12, 30);
            var flash = document.getElementById('g3dCrashFlash');
            if (flash) flash.classList.add('is-active');
            var warn = document.getElementById('g3dWarning');
            if (warn) warn.classList.remove('is-active');
        }

        function updateCrash(dt) {
            var nowMs = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
            crashRealT = (nowMs - crashStartMs) / 1000;
            if (crashWorld && crashPlayerBody && crashOtherBody) {
                crashWorld.step(1 / 60, dt, 4);
                for (var sp = 0; sp < crashSprings.length; sp++) {
                    try { crashSprings[sp].applyForce(); } catch (e) {}
                }
                applyWreckGrip(dt);
                chainPileup();
                syncExtraWrecks();
                var pb = crashPlayerBody;
                playerY = Math.max(0, pb.position.y - 0.72);
                player.position.set(pb.position.x, playerY + worldElevation(pb.position.z), pb.position.z);
                player.quaternion.set(pb.quaternion.x, pb.quaternion.y, pb.quaternion.z, pb.quaternion.w);
                speed = Math.max(0, speed - 40 * dt);
                animateSuspension(player, dt, speed, distance, player.rotation.z, 1, suspensionImpulse);
                suspensionImpulse *= Math.max(0, 1 - dt * 4);
                if (crashCar) {
                    var ob = crashOtherBody;
                    crashCar.position.set(ob.position.x, Math.max(0, ob.position.y - 0.72) + worldElevation(ob.position.z), ob.position.z);
                    crashCar.quaternion.set(ob.quaternion.x, ob.quaternion.y, ob.quaternion.z, ob.quaternion.w);
                }
            } else {
                // Fallback arcade crash motion if Cannon is unavailable.
                player.position.x += crashVx * dt;
                crashVx *= Math.max(0, 1 - dt * 0.7);
                playerY += vy * dt;
                vy -= 26 * dt;
                if (playerY <= 0) {
                    playerY = 0;
                    if (vy < -2) {
                        vy = -vy * 0.26;
                        suspensionImpulse = 0.9;
                        spawnSparks(player.position.x, 0.35, player.position.z, 26);
                        spawnCrashSmoke(player.position.x, player.position.z, 3);
                    } else vy = 0;
                }
                player.position.y = roadElev + playerY;
                player.rotation.x += crashSpinX * dt;
                player.rotation.y += crashSpinY * dt;
                player.rotation.z += crashSpinZ * dt;
                crashSpinX *= Math.max(0, 1 - dt * 1.3);
                crashSpinY *= Math.max(0, 1 - dt * 0.65);
                crashSpinZ *= Math.max(0, 1 - dt * 1.0);
                speed = Math.max(0, speed - 40 * dt);
                animateSuspension(player, dt, speed, distance, player.rotation.z, 1, suspensionImpulse);
                suspensionImpulse *= Math.max(0, 1 - dt * 4);
                if (crashCar) {
                    crashCar.position.x += crashCarVx * dt;
                    crashCar.position.z += crashCarVz * dt;
                    crashCar.rotation.y += crashCarSpin * dt;
                    crashCar.rotation.z += crashCarSpin * 0.6 * dt;
                    crashCarVx *= Math.max(0, 1 - dt * 0.8);
                    crashCarVz *= Math.max(0, 1 - dt * 0.8);
                }
            }
            updateSoftWreck();
            updateCrashDebris(dt);
            updateRagdoll(dt);
            updateSparks(dt);
            updateDriftPuffs(dt, false);
            updateSkidMarks(dt);
            updateDamageEffects(dt);

            if (crashWheel) {
                crashWheel.position.x += crashWheelVx * dt;
                crashWheel.position.y += crashWheelVy * dt;
                crashWheel.position.z += crashWheelVz * dt;
                crashWheelVy -= 24 * dt;
                crashWheel.rotation.x += crashWheelSpin * dt;
                crashWheel.rotation.z += crashWheelSpin * 0.7 * dt;
                if (crashWheel.position.y < 0.33) {
                    crashWheel.position.y = 0.33;
                    crashWheelVy = Math.abs(crashWheelVy) * 0.35;
                    crashWheelVx *= 0.7;
                    crashWheelVz *= 0.7;
                    crashWheelSpin *= 0.7;
                }
            }

            if (crashBoard) {
                crashBoard.position.x += crashBoardVx * dt;
                crashBoard.position.y += crashBoardVy * dt;
                crashBoard.position.z += crashBoardVz * dt;
                crashBoardVy -= 20 * dt;
                crashBoard.rotation.x += crashBoardSpin * dt;
                crashBoard.rotation.y += crashBoardSpin * 0.6 * dt;
                if (crashBoard.position.y < 0.2) {
                    crashBoard.position.y = 0.2;
                    crashBoardVy = Math.abs(crashBoardVy) * 0.3;
                    crashBoardVx *= 0.6;
                    crashBoardVz *= 0.6;
                    crashBoardSpin *= 0.5;
                }
            }

            // Slow-motion crash camera (no shake).
            camera.position.x = player.position.x * 0.8;
            camera.position.y = 4.1 + roadElev + playerY * 0.7;
            camera.lookAt(player.position.x, 0.8 + roadElev + playerY * 0.9, player.position.z - 6);
            var fov = 56 + Math.min(10, crashRealT * 4);
            camera.fov = fov;
            camera.updateProjectionMatrix();

            if (window.Games3D) { /* keeps HUD update cheap */ }
            setHud(crashScore, 'CRASH', 'X');
            updateAudio();

            if (crashRealT > (crashFatal ? 3.2 : 5.5)) {
                var flash = document.getElementById('g3dCrashFlash');
                if (flash) flash.classList.remove('is-active');
                setCrashCinema(false);
                if (seatbeltStrap) seatbeltStrap.visible = false;
                ragdollTethered = false;
                clearSoftWreck();
                crashActive = false;
                endGame(crashScore);
            }
        }

        /* ---------------- Drift smoke ---------------- */
        var driftPuffTex = makeCanvasTexture(64, 64, function (g, w, h) {
            var grad = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
            grad.addColorStop(0, 'rgba(240,244,248,0.9)');
            grad.addColorStop(0.55, 'rgba(210,218,226,0.45)');
            grad.addColorStop(1, 'rgba(200,208,216,0)');
            g.fillStyle = grad;
            g.fillRect(0, 0, w, h);
        });
        var driftPuffs = [];
        for (var dpi = 0; dpi < (isMobileDevice ? 12 : 20); dpi++) {
            var puffMat = new THREE.SpriteMaterial({
                map: driftPuffTex, transparent: true, opacity: 0,
                depthWrite: false, color: 0xdfe6ee
            });
            var puff = new THREE.Sprite(puffMat);
            puff.visible = false;
            puff.scale.set(1.2, 1.2, 1);
            scene.add(puff);
            driftPuffs.push({ sprite: puff, life: 0 });
        }
        var driftPuffCursor = 0;
        var driftPuffTimer = 0;

        var skidMarks = [];
        var skidGeo = new THREE.PlaneGeometry(1, 1);
        for (var smi = 0; smi < 80; smi++) {
            var skidMat = new THREE.MeshBasicMaterial({ color: 0x151515, transparent: true, opacity: 0, depthWrite: false });
            var skidMesh = new THREE.Mesh(skidGeo, skidMat);
            skidMesh.rotation.x = -Math.PI / 2;
            skidMesh.position.y = 0.06;
            skidMesh.visible = false;
            scene.add(skidMesh);
            skidMarks.push({ mesh: skidMesh, life: 0, maxLife: 1 });
        }
        var skidCursor = 0;

        function spawnSkidMark(x, z, strength) {
            var mark = skidMarks[skidCursor % skidMarks.length];
            skidCursor++;
            mark.life = 3.4 + Math.random() * 1.6;
            mark.maxLife = mark.life;
            mark.mesh.position.set(x, 0.06 + worldElevation(z), z);
            mark.mesh.scale.set(0.26 + Math.random() * 0.06, 1.1 + Math.random() * 0.8, 1);
            mark.mesh.material.opacity = 0.38 + strength * 0.3;
            mark.mesh.visible = true;
        }

        function updateSkidMarks(dt) {
            for (var mi = 0; mi < skidMarks.length; mi++) {
                var mark = skidMarks[mi];
                if (mark.life <= 0) continue;
                mark.life -= dt;
                if (mark.life <= 0) { mark.mesh.visible = false; continue; }
                mark.mesh.position.z += speed * dt;
                mark.mesh.position.y = 0.06 + worldElevation(mark.mesh.position.z);
                mark.mesh.visible = Math.abs(mark.mesh.position.z - player.position.z) < 280;
                mark.mesh.material.opacity = Math.max(0, mark.life / mark.maxLife) * 0.55;
            }
        }

        function updateDriftPuffs(dt, drifting) {
            driftPuffTimer -= dt;
            if (drifting && driftPuffTimer <= 0) {
                driftPuffTimer = 0.045;
                for (var pn = 0; pn < 2; pn++) {
                    var entry = driftPuffs[driftPuffCursor % driftPuffs.length];
                    driftPuffCursor++;
                    entry.life = 0.85;
                    entry.maxLife = 0.85;
                    entry.baseScale = 1.05 + Math.random() * 0.8;
                    entry.maxOpacity = 0.55;
                    entry.growth = 1.7;
                    entry.sprite.position.set(
                        player.position.x + (pn ? 0.7 : -0.7) + (Math.random() - 0.5) * 0.35,
                        roadElev + playerY + 0.35,
                        player.position.z + 1.7 + Math.random() * 0.5
                    );
                    entry.sprite.scale.set(entry.baseScale, entry.baseScale, 1);
                }
            }
            for (var pi = 0; pi < driftPuffs.length; pi++) {
                var p = driftPuffs[pi];
                if (p.life <= 0) { p.sprite.visible = false; continue; }
                p.life -= dt;
                p.sprite.visible = p.life > 0;
                var puffMax = p.maxLife || 0.75;
                p.sprite.material.opacity = Math.max(0, p.life / puffMax) * (p.maxOpacity || 0.55);
                var grow = (p.baseScale || 1) * (1 + (puffMax - p.life) * (p.growth || 1.9));
                p.sprite.scale.set(grow, grow * 0.85, 1);
                p.sprite.position.y += dt * 1.1;
                p.sprite.position.z += speed * dt;
            }
        }

        var revSmokeT = 0;

        function spawnRevSmoke(intensity) {
            for (var n = 0; n < 2; n++) {
                var entry = driftPuffs[driftPuffCursor % driftPuffs.length];
                driftPuffCursor++;
                entry.life = 1.1 + intensity * 0.6;
                entry.maxLife = entry.life;
                entry.baseScale = 1.7 + intensity * 1.25;
                entry.maxOpacity = 0.5;
                entry.growth = 1.8;
                var side = n === 0 ? -1 : 1;
                entry.sprite.position.set(
                    player.position.x + side * (0.52 + Math.random() * 0.3),
                    0.3 + Math.random() * 0.18,
                    player.position.z + 1.8 + Math.random() * 0.35
                );
                entry.sprite.material.color.setHex(0xaab6c2);
                entry.sprite.scale.set(entry.baseScale, entry.baseScale * 0.8, 1);
                entry.sprite.material.opacity = 0.5;
            }
        }

        /* ---------------- Multiplayer ghost racers ---------------- */
        var remoteCars = {};
        var remoteCamCache = {};
        var remoteCamLastTime = -1;
        var localNameLabel = null;
        var localNameText = '';

        function roundRectPath(g, x, y, w, h, r) {
            g.beginPath();
            g.moveTo(x + r, y);
            g.lineTo(x + w - r, y);
            g.quadraticCurveTo(x + w, y, x + w, y + r);
            g.lineTo(x + w, y + h - r);
            g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            g.lineTo(x + r, y + h);
            g.quadraticCurveTo(x, y + h, x, y + h - r);
            g.lineTo(x, y + r);
            g.quadraticCurveTo(x, y, x + r, y);
            g.closePath();
        }

        function makeNameSprite(name, accent) {
            var label = String(name == null ? 'Player' : name).replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
            var canvas = document.createElement('canvas');
            canvas.width = 512; canvas.height = 128;
            var g = canvas.getContext('2d');
            g.font = 'bold 46px Arial, sans-serif';
            var boxW = Math.min(486, Math.max(150, g.measureText(label).width + 64));
            var x = (512 - boxW) / 2, y = 24, h = 80, r = 40;
            var accentStyle = '#9fd8ff';
            try { accentStyle = new THREE.Color(accent == null ? 0xef476f : accent).getStyle(); } catch (e) {}
            roundRectPath(g, x, y, boxW, h, r);
            g.fillStyle = 'rgba(8,12,20,0.8)';
            g.fill();
            g.lineWidth = 6;
            g.strokeStyle = accentStyle;
            g.stroke();
            g.fillStyle = '#ffffff';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(label, 256, y + h / 2 + 2);

            var texture = new THREE.CanvasTexture(canvas);
            texture.minFilter = THREE.LinearFilter;
            var material = new THREE.SpriteMaterial({
                map: texture, transparent: true, depthTest: false, depthWrite: false
            });
            var sprite = new THREE.Sprite(material);
            sprite.scale.set(4.8, 1.2, 1);
            sprite.renderOrder = 20;
            return sprite;
        }

        function removeRemote(entry) {
            if (!entry) return;
            scene.remove(entry.car);
            disposeObject(entry.car);
            delete remoteCars[entry.id];
        }

        function addRemoteRacer(data) {
            var paint = typeof data.paint === 'number' ? data.paint : 0xef476f;
            var wheel = typeof data.wheel === 'number' ? data.wheel : null;
            var engineColor = typeof data.engineColor === 'number' ? data.engineColor : null;
            var car = buildCar(
                paint,
                wheel,
                data.body || 'classic',
                data.engine || 'stock',
                engineColor,
                false
            );
            var label = makeNameSprite(data.name, paint);
            label.position.set(0, car.userData.roofY + 1.05, 0);
            car.add(label);
            car.position.set(typeof data.x === 'number' ? data.x : 0, 0, player.position.z);
            scene.add(car);
            var entry = {
                id: data.id,
                car: car,
                label: label,
                state: data,
                displayX: typeof data.x === 'number' ? data.x : 0,
                displayDistance: typeof data.distance === 'number' ? data.distance : distance,
                styleKey: [data.body, data.engine, data.paint, data.wheel, data.engineColor, data.name].join('|')
            };
            remoteCars[data.id] = entry;
            return entry;
        }

        function setRemoteRacers(list) {
            var seen = {};
            list = list || [];
            for (var i = 0; i < list.length; i++) {
                var data = list[i];
                if (!data || !data.id) continue;
                seen[data.id] = true;
                var key = [data.body, data.engine, data.paint, data.wheel, data.engineColor, data.name].join('|');
                var entry = remoteCars[data.id];
                if (!entry || entry.styleKey !== key) {
                    removeRemote(entry);
                    entry = addRemoteRacer(data);
                }
                entry.state = data;
            }
            for (var id in remoteCars) {
                if (!seen[id]) removeRemote(remoteCars[id]);
            }
        }

        function escapeCams(value) {
            return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
                return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
            });
        }

        function setLocalRacerName(name) {
            if (localNameLabel) {
                player.remove(localNameLabel);
                disposeObject(localNameLabel);
                localNameLabel = null;
            }
            localNameText = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 16);
            // Your own name is shown to the other racers above your car. Drawing it
            // in the chase camera would sit in the middle of the road and block the view.
        }

        function updateRemoteRacers(dt) {
            for (var id in remoteCars) {
                var entry = remoteCars[id];
                var data = entry.state || {};
                var targetX = typeof data.x === 'number' ? data.x : 0;
                targetX = Math.max(-maxX, Math.min(maxX, targetX));
                var dx = targetX - entry.displayX;
                entry.displayX += dx * Math.min(1, dt * 12);
                var targetDistance = typeof data.distance === 'number' ? data.distance : entry.displayDistance;
                entry.displayDistance += (targetDistance - entry.displayDistance) * Math.min(1, dt * 9);

                entry.car.position.x = entry.displayX;
                entry.car.position.z = player.position.z - (entry.displayDistance - distance);
                entry.car.position.y = worldElevation(entry.car.position.z);
                var remoteTrack = distance - (entry.car.position.z - player.position.z);
                entry.car.rotation.x = Math.atan2(elevationAt(remoteTrack + 10) - elevationAt(remoteTrack - 10), 20);
                entry.car.rotation.y -= entry.curveRot || 0;
                entry.car.rotation.y = Math.max(-0.35, Math.min(0.35, -dx * 0.9));
                entry.car.rotation.z = Math.max(-0.12, Math.min(0.12, dx * 0.45));
                entry.curveRot = -roadTangentAt(entry.car.position.z);
                entry.car.rotation.y += entry.curveRot;

                var remoteSpeed = typeof data.speed === 'number' ? data.speed : 0;
                var z = entry.car.position.z;
                var wheels = entry.car.userData.wheels || [];
                for (var wi2 = 0; wi2 < wheels.length; wi2++) {
                    wheels[wi2].rotation.x += Math.max(1, remoteSpeed) * dt * 1.2;
                }
                animateSuspension(entry.car, dt, remoteSpeed, distance - z, 0, 0, 0);

                // Behind the chase camera or far out of the fog: hide the ghost.
                entry.car.visible = z > -520 && z < 8.8;
                applyCarLod(entry.car, Math.abs(z - player.position.z));
            }
        }

        var traffic = [];
        var colors = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b, 0xf7f3e8, 0x7f8c8d, 0x9b5de5];
        var trafficStyles = ['classic', 'buggy', 'wagon', 'truck', 'suv', 'racer', 'van', 'roadster', 'muscle', 'retro', 'taxi', 'cyber', 'suv', 'truck', 'bus', 'bus', 'semi', 'semi', 'monster', 'offroad', 'limo', 'f1', 'gt', 'super'];
        var trafficEngines = ['stock', 'stock', 'v8', 'turbo', 'electric', 'diesel', 'twin'];

        function laneBusy(lane, self, z, range) {
            for (var i = 0; i < traffic.length; i++) {
                var o = traffic[i];
                if (o === self) continue;
                if (Math.abs(o.position.z - z) > range) continue;
                if (o.userData.lane === lane || o.userData.targetLane === lane) return true;
            }
            return false;
        }

        function spawnTraffic(forceZ, forceRamp) {
            if (raceMode) return;
            var z = forceZ != null ? forceZ : (-380 - Math.random() * 180);
            var order = [];
            for (var oi = 0; oi < LANES.length; oi++) order.push(oi);
            order.sort(function () { return Math.random() - 0.5; });
            var lane = order[0];
            for (var i = 0; i < order.length; i++) {
                if (!laneBusy(order[i], null, z, 16)) { lane = order[i]; break; }
            }
            var isMad = Math.random() < 0.01;
            var isRamp = !!forceRamp || (!isMad && Math.random() < 0.11);
            var style = isMad ? 'cyber' : isRamp ? 'truck' : trafficStyles[Math.floor(Math.random() * trafficStyles.length)];
            var engine = isMad ? 'nitro' : isRamp ? 'diesel' : trafficEngines[Math.floor(Math.random() * trafficEngines.length)];
            var paint = isMad ? 0xff1f1f : isRamp ? 0xffc400 : colors[Math.floor(Math.random() * colors.length)];
            var car = buildCar(
                paint,
                Math.random() < 0.3 ? colors[Math.floor(Math.random() * colors.length)] : null,
                style,
                engine,
                isMad ? 0xff3b00 : null,
                false
            );
            car.position.set(LANES[lane], 0, z);
            var u = car.userData;
            u.logicalX = LANES[lane];
            u.lane = lane;
            u.targetLane = lane;
            u.state = isMad ? 'mad' : 'cruise';
            u.signal = 0;
            u.signalT = 0;
            u.blinkT = 0;
            u.changeT = 0;
            u.fromX = LANES[lane];
            u.toX = LANES[lane];
            u.decisionT = 1.5 + Math.random() * 3.5;
            // Normal traffic cruises at 60–120 mph. The rare mad car runs at
            // 500 mph, ignores lanes, and swerves across the whole highway.
            u.cruiseSpeed = (60 + Math.random() * 60) / 2.2369362920544;
            u.normalCruiseSpeed = u.cruiseSpeed;
            if (isMad) {
                u.mad = true;
                u.madT = 0;
                u.madPhase = Math.random() * Math.PI * 2;
                u.madFreq = 1.4 + Math.random() * 1.4;
                u.cruiseSpeed = 500 / 2.2369362920544;
                car.userData.mad = true;
            }
            if (isRamp) {
                u.isRamp = true;
                u.cruiseSpeed = 26 + Math.random() * 12;
                u.normalCruiseSpeed = u.cruiseSpeed;
                var rampMat = standard(0x2b3038, { metalness: 0.55, roughness: 0.4 });
                var ramp = boxMesh(2.3, 0.14, 4.4, rampMat);
                ramp.position.set(0, 1.0, 1.5);
                ramp.rotation.x = 0.3;
                car.add(ramp);
                var lip = boxMesh(2.3, 0.12, 0.3, new THREE.MeshBasicMaterial({ color: 0xffc400 }));
                lip.position.set(0, 1.62, -0.55);
                car.add(lip);
            }
            scene.add(car);
            traffic.push(car);
            if (crashWorld && global.CANNON) {
                var sSpec = u.spec || BODY_SPECS.classic;
                var sensor = new global.CANNON.Body({ mass: 0 });
                sensor.addShape(new global.CANNON.Box(new global.CANNON.Vec3((sSpec.width || 1.8) / 2, 0.45, (sSpec.len || 3.2) / 2)));
                sensor.position.set(car.position.x, 0.7, car.position.z);
                sensor.type = global.CANNON.Body.KINEMATIC;
                sensor.collisionResponse = false;
                sensor.car = car;
                crashWorld.addBody(sensor);
                u.sensorBody = sensor;
            }
        }

        for (var t = 0; t < (isMobileDevice ? 4 : (lowPowerDevice ? 6 : 8)); t++) spawnTraffic(-100 - t * 46);
        spawnTraffic(-150, true);

        function blink(car, side) {
            var u = car.userData;
            var on = (u.blinkT * 4.8) % 1 < 0.55;
            u.leftLamp.visible = on && side < 0;
            u.rightLamp.visible = on && side > 0;
        }

        function clearBlink(car) {
            car.userData.leftLamp.visible = false;
            car.userData.rightLamp.visible = false;
        }

        var distance = 0, speed = CREEP_SPEED, elapsed = 0, spawnT = 0;
        applyElevation(elevationName);
        var gearMode = 'D';
        var playerY = 0, vy = 0, driftScore = 0;
        var terrainAirborne = false, terrainVy = 0, terrainPrevRoadVy = 0, terrainAirCooldown = 0;
        var rtPrevShadowSize = 1024, rtPrevShadowEnabled = false;
        var suspensionImpulse = 0;
        var ignition = 0, engineOn = false;
        if (raceMode || giftMode) { ignition = 1; engineOn = true; gearMode = 'D'; }
        if (giftMode) speed = 32;
        var nitro = 100, nitroActive = false;
        var brakeLock = 0;
        var absActive = false;
        var skidMarkT = 0;
        var currentGear = 1;
        var shiftHoldT = 0;
        var shiftCutT = 0;
        var throttleDisplay = 0, brakeDisplay = 0;
        var throttleSmooth = 0, brakeSmooth = 0;
        var nitroWasActive = false, nitroShiftT = 0;
        var coinsCollected = 0;
        var garageMode = false;
        var hudT = 0, gaugeT = 0, prevSpeedAbs = 0, cullT = 0;
        var cullFrustum = new THREE.Frustum();
        var cullProjection = new THREE.Matrix4();
        var cullSphere = new THREE.Sphere();
        var maxX = ROAD_W / 2 - 1.3;
        var steerX = 0;
        var steerAngle = 0;
        var fsdActive = false;
        var fsdLane = 2;
        var fsdThink = 0;
        var fsdCooldown = 0;
        var fsdSteerX = 0;
        var fsdSpeed = 0;
        var fsdEmergency = false;
        var fsdEmergencyT = 0;
        var fsdSwerveT = 0;
        var fsdSwerveCooldown = 0;
        var fsdSwerveSide = 0;
        var fsdSignalSide = 0;
        var fsdSignalT = 0;
        var playerBlinkT = 0;
        // FSD max speed: 175 km/h.
        var FSD_MAX_KMH = 175;
        function fsdMaxSpeed() {
            return FSD_MAX_KMH / 3.6;
        }
        var fsdChangeP = 1;
        var fsdChangeDur = 0.85;
        var fsdFromX = 0;
        var fsdRampLane = -1;

        function applyCarLod(car, distanceToCamera) {
            var details = car.userData.lodDetails || [];
            var lodRange = [24, 40, 65, 90, 120][qualityLevel] != null ? [24, 40, 65, 90, 120][qualityLevel] : 65;
            var show = distanceToCamera < (isMobileDevice ? Math.min(lodRange, 42) : lodRange);
            if (car.userData.lodVisible === show) return;
            car.userData.lodVisible = show;
            for (var i = 0; i < details.length; i++) details[i].visible = show;
        }

        function gpuCullPass() {
            camera.updateMatrixWorld();
            camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
            cullProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            cullFrustum.setFromProjectionMatrix(cullProjection);
            for (var ci = 0; ci < cloudLayers.length; ci++) {
                var cloud = cloudLayers[ci];
                cullSphere.center.copy(cloud.position);
                cullSphere.radius = 210;
                cloud.visible = cullFrustum.intersectsSphere(cullSphere);
            }
            for (var pci = 0; pci < puffyClouds.length; pci++) {
                var puffCloud = puffyClouds[pci];
                cullSphere.center.copy(puffCloud.position);
                cullSphere.radius = 60;
                puffCloud.visible = cullFrustum.intersectsSphere(cullSphere);
            }
            for (var sci = 0; sci < scrollers.length; sci++) {
                var sc = scrollers[sci];
                var scDist = Math.abs(sc.obj.position.z - player.position.z);
                if (scDist > 620 || (sc.lodRange && scDist >= sc.lodRange)) sc.obj.visible = false;
                else sc.obj.visible = true;
            }
            for (var ti = 0; ti < traffic.length; ti++) {
                var car = traffic[ti];
                if (!car || !car.userData) continue;
                var spec = car.userData.spec || {};
                cullSphere.center.copy(car.position);
                cullSphere.radius = (spec.len || 3.2) * 0.7 + 3;
                car.visible = car.position.z < 24 && car.position.z > -420 && cullFrustum.intersectsSphere(cullSphere);
            }
        }

        function laneIndexOf(x) {
            var best = 0;
            var bestDist = Infinity;
            for (var i = 0; i < LANES.length; i++) {
                var d = Math.abs(LANES[i] - x);
                if (d < bestDist) { bestDist = d; best = i; }
            }
            return best;
        }

        function laneGapFor(laneIndex, range) {
            var laneX = LANES[laneIndex];
            var gap = range;
            for (var i = 0; i < traffic.length; i++) {
                var car = traffic[i];
                if (!car || !car.userData) continue;
                // Ramps are jump targets, not traffic to brake for.
                if (car.userData.isRamp) continue;
                var lx = car.userData.logicalX != null ? car.userData.logicalX : car.position.x;
                if (Math.abs(lx - laneX) > 2.05) continue;
                var dz = player.position.z - car.position.z;
                if (dz > 0 && dz < gap) gap = dz;
            }
            return gap;
        }

        function laneRearGapFor(laneIndex, range) {
            var laneX = LANES[laneIndex];
            var gap = range;
            for (var i = 0; i < traffic.length; i++) {
                var car = traffic[i];
                if (!car || !car.userData || car.userData.isRamp) continue;
                var lx = car.userData.logicalX != null ? car.userData.logicalX : car.position.x;
                if (Math.abs(lx - laneX) > 2.05) continue;
                var dz = car.position.z - player.position.z;
                if (dz > 0 && dz < gap) gap = dz;
            }
            return gap;
        }

        function predictedCarLane(car, horizon) {
            var u = car.userData || {};
            var nowLane = laneIndexOf(u.logicalX != null ? u.logicalX : car.position.x);
            if (u.state === 'change' || u.state === 'merge') {
                return u.targetLane != null ? u.targetLane : nowLane;
            }
            if (u.state === 'signal' && u.targetLane != null && u.signalT != null && u.signalT <= horizon) {
                return u.targetLane;
            }
            return nowLane;
        }

        function predictedGapFor(laneIndex, horizon) {
            var gap = 1200;
            for (var i = 0; i < traffic.length; i++) {
                var car = traffic[i];
                if (!car || !car.userData || car.userData.isRamp) continue;
                var u = car.userData;
                var laneNow = laneIndexOf(u.logicalX != null ? u.logicalX : car.position.x);
                var laneFuture = predictedCarLane(car, horizon);
                if (laneNow !== laneIndex && laneFuture !== laneIndex) continue;
                var futureZ = car.position.z + (speed - (u.cruiseSpeed || 0)) * horizon;
                var dz = player.position.z - futureZ;
                if (dz > 0 && dz < gap) gap = dz;
            }
            return gap;
        }

        function predictedRearGapFor(laneIndex, horizon) {
            var gap = 200;
            for (var i = 0; i < traffic.length; i++) {
                var car = traffic[i];
                if (!car || !car.userData || car.userData.isRamp) continue;
                var u = car.userData;
                var laneNow = laneIndexOf(u.logicalX != null ? u.logicalX : car.position.x);
                var laneFuture = predictedCarLane(car, horizon);
                if (laneNow !== laneIndex && laneFuture !== laneIndex) continue;
                var futureZ = car.position.z + (speed - (u.cruiseSpeed || 0)) * horizon;
                var dz = futureZ - player.position.z;
                if (dz > 0 && dz < gap) gap = dz;
            }
            return gap;
        }

        function laneHasSideCar(laneIndex) {
            var laneX = LANES[laneIndex];
            for (var i = 0; i < traffic.length; i++) {
                var car = traffic[i];
                if (!car || !car.userData || car.userData.isRamp) continue;
                var lx = car.userData.logicalX != null ? car.userData.logicalX : car.position.x;
                if (Math.abs(lx - laneX) > 2.05) continue;
                if (Math.abs(car.position.z - player.position.z) < 8) return true;
            }
            return false;
        }

        function rampTargetLane(range) {
            var best = -1;
            var bestGap = range;
            for (var i = 0; i < traffic.length; i++) {
                var car = traffic[i];
                if (!car || !car.userData || !car.userData.isRamp) continue;
                var gap = player.position.z - car.position.z;
                if (gap > 18 && gap < bestGap) { bestGap = gap; best = laneIndexOf(car.position.x); }
            }
            return best;
        }

        function findFsdEscapeLane(curLane, gapAhead, speed) {
            var bestLane = -1;
            var bestGain = 0;
            var predictT = 0.7 + Math.min(1.2, speed * 0.012);
            for (var lane = 0; lane < LANES.length; lane++) {
                if (lane === curLane) continue;
                if (laneHasSideCar(lane)) continue;
                var laneDist = Math.abs(lane - curLane);
                var front = Math.min(laneGapFor(lane, 700), predictedGapFor(lane, predictT));
                var rear = Math.min(laneRearGapFor(lane, 120), predictedRearGapFor(lane, predictT));
                if (rear < 8) continue;
                // Take any lane with enough room to slot into.
                if (front < Math.max(gapAhead + 4, speed * 0.2 + 10)) continue;
                var gain = front + Math.min(90, rear) * 0.3 - laneDist * 8;
                if (gain > bestGain) { bestGain = gain; bestLane = lane; }
            }
            return bestLane;
        }

        function drawFsdPanel() {
            var canvas = document.getElementById('g3dFsdCanvas');
            if (!canvas || !canvas.getContext) return;
            var ctx = canvas.getContext('2d');
            var w = canvas.width, h = canvas.height;
            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = '#04101a';
            ctx.fillRect(0, 0, w, h);

            var laneSpacing = (w - 52) / (LANES.length - 1);
            var laneX = [];
            for (var i = 0; i < LANES.length; i++) laneX.push(26 + i * laneSpacing);
            // Solid target-lane strip, slightly narrower than the lane itself.
            // It glides between lanes using the same eased path as the car.
            var laneSpan = LANES[LANES.length - 1] - LANES[0];
            var laneFloat = laneSpan ? (fsdSteerX - LANES[0]) / laneSpan : 0;
            var tx = 26 + Math.max(0, Math.min(1, laneFloat)) * (w - 52);
            var bandW = Math.max(7, laneSpacing * 0.72);
            ctx.fillStyle = '#2fd4ff';
            ctx.fillRect(tx - bandW / 2, 4, bandW, h - 8);

            // Ramp target lane (gold) when FSD has spotted a jump.
            if (fsdRampLane >= 0 && fsdRampLane < laneX.length) {
                ctx.strokeStyle = 'rgba(255, 200, 80, 0.6)';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(laneX[fsdRampLane], h - 8);
                ctx.lineTo(laneX[fsdRampLane], 8);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Lane dividers belong between lanes, not through their centres.
            ctx.strokeStyle = 'rgba(150, 200, 220, 0.22)';
            ctx.lineWidth = 1;
            var firstEdge = laneX[0] - laneSpacing / 2;
            for (var l = 0; l <= LANES.length; l++) {
                var bx = firstEdge + l * laneSpacing;
                if (bx < 2 || bx > w - 2) continue;
                ctx.beginPath();
                ctx.moveTo(bx, h - 8);
                ctx.lineTo(bx + (bx - w / 2) * 0.18, 6);
                ctx.stroke();
            }

            // Traffic from the live scene.
            var blinkOn = (elapsed * 5.4) % 1 < 0.55;
            for (var t = 0; t < traffic.length; t++) {
                var car = traffic[t];
                if (!car) continue;
                var gap = player.position.z - car.position.z;
                if (gap < -10 || gap > 300) continue;
                var lane = laneIndexOf(car.userData.logicalX != null ? car.userData.logicalX : car.position.x);
                var y = h - 26 - (Math.max(0, gap) / 300) * (h - 46);
                if (car.userData.isRamp) {
                    // Ramps are gold jump targets, not vehicles.
                    ctx.fillStyle = blinkOn ? 'rgba(255, 205, 80, 0.95)' : 'rgba(255, 170, 40, 0.65)';
                    ctx.beginPath();
                    ctx.moveTo(laneX[lane], y - 9);
                    ctx.lineTo(laneX[lane] + 8, y);
                    ctx.lineTo(laneX[lane], y + 9);
                    ctx.lineTo(laneX[lane] - 8, y);
                    ctx.closePath();
                    ctx.fill();
                    continue;
                }
                var mad = !!car.userData.mad;
                ctx.fillStyle = mad ? 'rgba(255, 70, 70, 0.9)' : 'rgba(190, 220, 235, 0.7)';
                ctx.fillRect(laneX[lane] - 6, y - 9, 12, 18);
                // Turn signals on traffic, mirrored from the 3D scene.
                var signal = car.userData.signal || 0;
                if (signal && (car.userData.state === 'signal' || car.userData.state === 'change')) {
                    if (blinkOn) {
                        ctx.fillStyle = '#ffb020';
                        var sx = laneX[lane] + (signal > 0 ? 9 : -9);
                        ctx.beginPath();
                        if (signal > 0) { ctx.moveTo(sx - 3, y - 4); ctx.lineTo(sx + 3, y); ctx.lineTo(sx - 3, y + 4); }
                        else { ctx.moveTo(sx + 3, y - 4); ctx.lineTo(sx - 3, y); ctx.lineTo(sx + 3, y + 4); }
                        ctx.closePath();
                        ctx.fill();
                    }
                }
                if (mad && blinkOn) {
                    ctx.fillStyle = 'rgba(255, 70, 70, 0.85)';
                    ctx.fillRect(laneX[lane] - 9, y - 3, 3, 6);
                    ctx.fillRect(laneX[lane] + 6, y - 3, 3, 6);
                }
            }

            // Ego car.
            ctx.fillStyle = 'rgba(60, 200, 255, 0.95)';
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(tx - 10, h - 30, 20, 24, 5) : ctx.rect(tx - 10, h - 30, 20, 24);
            ctx.fill();

            ctx.fillStyle = '#8fe8ff';
            ctx.font = 'bold 9px Arial, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(speedText(speed), w - 7, 13);

            if (fsdEmergency) {
                ctx.fillStyle = 'rgba(255, 46, 46, 0.18)';
                ctx.fillRect(0, 0, w, h);
                ctx.strokeStyle = 'rgba(255, 70, 70, 0.9)';
                ctx.lineWidth = 2;
                ctx.strokeRect(1, 1, w - 2, h - 2);
                ctx.textAlign = 'left';
                ctx.font = 'bold 9px Arial, sans-serif';
                ctx.fillStyle = (elapsed * 4) % 1 < 0.6 ? '#ff6b6b' : '#ffd0d0';
                ctx.fillText(fsdSwerveT > 0 ? 'AUTO-SWERVE' : 'EMERGENCY BRAKE', 8, 13);
            }
        }

        function updateFsdVisual() {
            var overlay = document.getElementById('g3dFsd');
            if (overlay) {
                overlay.classList.toggle('is-active', fsdActive);
                overlay.classList.toggle('is-brake', fsdActive && fsdEmergency);
                var label = overlay.querySelector('span');
                if (label) label.textContent = fsdSwerveT > 0 ? 'FSD · AUTO-SWERVE' : (fsdEmergency ? 'FSD · EMERGENCY BRAKE' : 'FSD ACTIVE');
                overlay.classList.toggle('is-swerve', fsdActive && fsdSwerveT > 0);
            }
            var hud = document.getElementById('g3dFsdHud');
            if (hud) {
                hud.classList.toggle('is-active', fsdActive);
                hud.classList.toggle('is-brake', fsdActive && fsdEmergency);
                hud.classList.toggle('is-swerve', fsdActive && fsdSwerveT > 0);
            }
            // Mirror the planned lane change on the car's indicator lamps.
            var egoLane = laneIndexOf(player.position.x);
            var signalSide = fsdLane > egoLane ? 1 : (fsdLane < egoLane ? -1 : 0);
            if (!signalSide && fsdSignalT > 0) signalSide = fsdSignalSide;
            playerBlinkT += 0.016;
            var blinkOn = (playerBlinkT * 4.8) % 1 < 0.55;
            if (player.userData.leftLamp) player.userData.leftLamp.visible = fsdActive && signalSide < 0 && blinkOn;
            if (player.userData.rightLamp) player.userData.rightLamp.visible = fsdActive && signalSide > 0 && blinkOn;
            if (!fsdGroup) return;
            fsdGroup.visible = fsdActive;
            if (!fsdActive) return;
            fsdGroup.position.set(fsdSteerX, roadElev, player.position.z);
            fsdGroup.rotation.x = Math.atan2(elevationAt(distance + 10) - elevationAt(distance - 10), 20);
            if (elapsed - fsdPanelLast > (lowPowerDevice ? 0.18 : 0.12)) {
                fsdPanelLast = elapsed;
                drawFsdPanel();
            }
        }

        var MAP_ZONES = ['Palm Pier', 'Neon Strip', 'Marina District', 'Coral Bridge', 'Tunnel Approach', 'Downtown Shore'];
        var mapLast = 0;
        function drawRouteMap() {
            if (elapsed - mapLast < 0.18) return;
            mapLast = elapsed;
            var canvas = document.getElementById('g3dMapCanvas');
            if (!canvas || !canvas.getContext) return;
            var ctx = canvas.getContext('2d');
            var w = canvas.width, h = canvas.height;
            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = 'rgba(4,12,18,0.82)';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = 'rgba(95,224,255,0.22)';
            ctx.lineWidth = 1;
            ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

            var zoneIndex = Math.floor(distance / 1000) % MAP_ZONES.length;
            var zone = MAP_ZONES[zoneIndex];
            ctx.fillStyle = '#bfefff';
            ctx.font = 'bold 10px Arial';
            ctx.textAlign = 'left';
            ctx.fillText(zone.toUpperCase(), 9, 14);
            ctx.fillStyle = 'rgba(255,255,255,0.45)';
            ctx.font = '9px Arial';
            ctx.textAlign = 'right';
            ctx.fillText(Math.round(distance).toLocaleString() + ' m', w - 9, 14);

            // Route ribbon: future distance at the top, player at the bottom.
            ctx.beginPath();
            for (var i = 0; i <= 60; i++) {
                var ahead = -80 + (i / 60) * 950;
                var yy = h - 18 - (i / 60) * (h - 36);
                var xx = w / 2 + Math.sin((distance + ahead) * 0.0032) * 34 + Math.sin((distance + ahead) * 0.0009) * 18;
                if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
            }
            ctx.strokeStyle = 'rgba(95,224,255,0.75)';
            ctx.lineWidth = 7;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.18)';
            ctx.lineWidth = 1;
            ctx.setLineDash([5, 6]);
            ctx.stroke();
            ctx.setLineDash([]);

            // Next zones and player.
            for (var z = 1; z <= 4; z++) {
                var zDist = (Math.floor(distance / 1000) + z) * 1000;
                var zAhead = zDist - distance;
                if (zAhead > 950) continue;
                var zy = h - 18 - (zAhead / 950) * (h - 36);
                var zx = w / 2 + Math.sin(zDist * 0.0032) * 34 + Math.sin(zDist * 0.0009) * 18;
                ctx.fillStyle = 'rgba(255,209,102,0.9)';
                ctx.beginPath(); ctx.arc(zx, zy, 2.5, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.5)';
                ctx.font = '8px Arial';
                ctx.textAlign = 'left';
                ctx.fillText(MAP_ZONES[Math.floor(zDist / 1000) % MAP_ZONES.length], Math.min(w - 70, zx + 5), zy - 3);
            }
            var pxMap = w / 2 + Math.sin(distance * 0.0032) * 34 + Math.sin(distance * 0.0009) * 18;
            ctx.fillStyle = '#5fe0ff';
            ctx.beginPath(); ctx.arc(pxMap, h - 18, 4.5, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();

            // Traffic near the player.
            for (var t = 0; t < traffic.length; t++) {
                var car = traffic[t];
                var rel = distance - (distance - (player.position.z - car.position.z));
                var ahead = player.position.z - car.position.z;
                if (ahead < -60 || ahead > 220) continue;
                var ty = h - 18 + (ahead / 220) * (h - 28);
                var tx = w / 2 + Math.sin((distance + ahead) * 0.0032) * 34 + Math.sin((distance + ahead) * 0.0009) * 18 + (car.position.x / ROAD_W) * 20;
                ctx.fillStyle = car.userData.mad ? '#ff4a4a' : (car.userData.isRamp ? '#ffc24a' : 'rgba(220,240,250,0.75)');
                ctx.fillRect(tx - 2, ty - 2, 4, 4);
            }
        }

        function updateAiRacers(dt) {
            if (!raceMode || !raceAi || raceStartDelay > 0 || raceFinished) return;
            var playerTotal = (playerLap - 1) * RACE_LOOP + distance;
            for (var i = 0; i < aiRacers.length; i++) {
                var ai = aiRacers[i];
                if (ai.finished) {
                    ai.speed = Math.max(0, ai.speed - 35 * dt);
                } else {
                    var aiTotal = (ai.lap - 1) * RACE_LOOP + ai.distance;
                    // AI racers hold a 780 km/h cruise and only nudge their
                    // pace to stay in the fight.
                    var aiCruise = 780 / 3.6;
                    var target = aiCruise * (0.98 + ai.skill * 0.02);
                    var diff = playerTotal - aiTotal;
                    if (diff > 45) target += Math.min(16, diff * 0.05);
                    else if (diff < -60) target -= Math.min(12, -diff * 0.04);
                    target = Math.max(aiCruise * 0.88, Math.min(aiCruise * 1.06, target));
                    ai.speed += (target - ai.speed) * Math.min(1, dt * 1.7);
                    ai.distance += ai.speed * dt;
                    if (ai.distance >= RACE_LOOP) {
                        ai.distance -= RACE_LOOP;
                        ai.lap++;
                        if (ai.lap > RACE_LAPS) { ai.finished = true; ai.lap = RACE_LAPS; }
                    }
                    ai.changeT -= dt;
                    if (ai.changeT <= 0) {
                        ai.changeT = 3 + Math.random() * 4;
                        var dir = Math.random() < 0.5 ? -1 : 1;
                        var next = ai.lane + dir;
                        if (next >= 0 && next < LANES.length) ai.targetLane = next;
                    }
                    if (ai.targetLane !== ai.lane && Math.abs(ai.car.position.x - LANES[ai.targetLane]) < 0.25) ai.lane = ai.targetLane;
                    ai.car.position.x += (LANES[ai.targetLane] - ai.car.position.x) * Math.min(1, dt * 1.6);
                    ai.car.rotation.y = -roadTangentAt(ai.car.position.z);
                    var wheels = ai.car.userData.wheels || [];
                    for (var w = 0; w < wheels.length; w++) wheels[w].rotation.x += ai.speed * dt * 1.2;
                }
                var aiTotal2 = (ai.lap - 1) * RACE_LOOP + ai.distance;
                var rel = aiTotal2 - playerTotal;
                ai.car.position.z = player.position.z - rel;
                ai.car.visible = Math.abs(rel) < 560;
                animateSuspension(ai.car, dt, ai.speed, ai.distance, 0, 0, 0);
            }
        }

        function updateRaceModeHud() {
            if (!raceMode) return;
            var hud = document.getElementById('g3dRaceHud');
            if (!hud) return;
            hud.classList.add('is-active');
            var lapEl = document.getElementById('g3dRaceLap');
            var posEl = document.getElementById('g3dRacePos');
            var timeEl = document.getElementById('g3dRaceTime');
            var playerTotal = (playerLap - 1) * RACE_LOOP + distance;
            var pos = 1;
            if (raceAi) {
                for (var i = 0; i < aiRacers.length; i++) {
                    var aiTotal = (aiRacers[i].lap - 1) * RACE_LOOP + aiRacers[i].distance;
                    if (aiTotal > playerTotal) pos++;
                }
            }
            if (lapEl) lapEl.textContent = 'LAP ' + Math.min(playerLap, RACE_LAPS) + '/' + RACE_LAPS;
            if (posEl) posEl.textContent = raceAi ? ('POS ' + pos + '/' + (aiRacers.length + 1)) : 'RACE';
            if (timeEl) {
                var secs = Math.max(0, elapsed - raceStartTime);
                var mins = Math.floor(secs / 60);
                var rem = (secs % 60);
                timeEl.textContent = mins + ':' + (rem < 10 ? '0' : '') + rem.toFixed(1);
            }
        }

        function gearFor(v) {
            var gear = 1;
            for (var g = 0; g < GEAR_FRACTIONS.length; g++) {
                if (v >= perf.topSpeed * GEAR_FRACTIONS[g]) gear = g + 2;
            }
            return gear;
        }

        function update(dt) {
            var realDt = dt;
            if (garageMode) {
                elapsed += dt;
                var ga = elapsed * 0.42;
                var gr = 5.4;
                camera.position.set(Math.sin(ga) * gr, 2.25 + Math.sin(elapsed * 0.7) * 0.18, player.position.z + Math.cos(ga) * gr);
                camera.lookAt(player.position.x, 0.85, player.position.z);
                camera.fov = 46;
                camera.updateProjectionMatrix();
                animateSuspension(player, dt, 0, distance, 0, 0, 0);
                return;
            }
            if (crashActive) {
                dt *= crashSlowmoEnabled ? 0.22 : 0.55;
                elapsed += dt;
                updateCrash(dt);
                return;
            }
            elapsed += dt;
            if (input.cameraCycle) {
                input.cameraCycle = false;
                cameraMode = (cameraMode + 1) % 4;
            }
            if (raceMode) {
                if (raceStartDelay > 0) {
                    raceStartDelay -= dt;
                    var raceLoad = document.getElementById('g3dRaceLoad');
                    if (raceLoad) raceLoad.classList.add('is-active');
                    if (raceStartDelay <= 0) {
                        if (raceLoad) raceLoad.classList.remove('is-active');
                        raceStartTime = elapsed;
                        racerBanner('GO');
                        tone(620, 0.12, 'square', 0.05, 880);
                    }
                }
                updateAiRacers(dt);
                updateRaceHud();
                updateRaceModeHud();
            }

            // Gear selector: Q shifts down (D → N → R → P), E shifts up
            // (P → R → N → D). D keeps the 8-speed automatic.
            if (input.gearDown) {
                input.gearDown = false;
                var downFrom = gearMode;
                gearMode = gearMode === 'D' ? 'N' : gearMode === 'N' ? 'R' : 'P';
                if (gearMode !== downFrom) playGearSound('select', gearMode);
            }
            if (input.gearUp) {
                input.gearUp = false;
                var upFrom = gearMode;
                gearMode = gearMode === 'P' ? 'R' : gearMode === 'R' ? 'N' : 'D';
                if (gearMode !== upFrom) playGearSound('select', gearMode);
            }

            if (input.rayTraceToggle) {
                input.rayTraceToggle = false;
                setRayTrace(!rayTraceEnabled);
            }
            if (input.fsdToggle) {
                input.fsdToggle = false;
                fsdActive = !fsdActive;
                if (fsdActive) {
                    engineOn = true;
                    ignition = 1;
                    gearMode = 'D';
                    fsdLane = laneIndexOf(player.position.x);
                    fsdFromX = player.position.x;
                    fsdChangeP = 1;
                    fsdThink = 0;
                    fsdCooldown = 2.5;
                    fsdSpeed = Math.max(20, Math.min(Math.abs(speed), perf.topSpeed * 0.5));
                    fsdEmergency = false;
                    fsdEmergencyT = 0;
                    fsdSwerveT = 0;
                    fsdSwerveCooldown = 0;
                    fsdSwerveSide = 0;
                    fsdSignalSide = 0;
                    fsdSignalT = 0;
                    tone(520, 0.14, 'sine', 0.05, 880);
                } else {
                    fsdEmergency = false;
                    fsdEmergencyT = 0;
                    fsdSwerveT = 0;
                    fsdSwerveCooldown = 0;
                    fsdSwerveSide = 0;
                    fsdSignalSide = 0;
                    fsdSignalT = 0;
                    tone(280, 0.1, 'sine', 0.04, 220);
                }
            }
            if (fsdActive && gearMode !== 'D') fsdActive = false;
            if (!fsdActive) {
                fsdEmergency = false; fsdEmergencyT = 0;
                fsdSwerveT = 0; fsdSwerveCooldown = 0; fsdSwerveSide = 0;
                fsdSignalSide = 0; fsdSignalT = 0;
            }

            if (isSleigh) {
                if (input.fly) {
                    input.fly = false;
                    if (engineOn && gearMode === 'D' && flyTime <= 0 && flyCooldown <= 0) {
                        flyTime = FLY_DURATION;
                        flySparkT = 0;
                        racerBanner('NEW YEAR FLY');
                        tone(560, 0.18, 'triangle', 0.06, 1040);
                    }
                }
                if (flyTime > 0) {
                    flyTime = Math.max(0, flyTime - dt);
                    if (flyTime <= 0) flyCooldown = FLY_COOLDOWN;
                } else if (flyCooldown > 0) {
                    flyCooldown = Math.max(0, flyCooldown - dt);
                }
            } else {
                input.fly = false;
            }

            var throttleCmd = input.up;
            var brakeCmd = input.brake;
            if (raceMode && raceStartDelay > 0) { throttleCmd = false; brakeCmd = true; speed = 0; }
            if (fsdActive) {
                fsdThink -= dt;
                fsdCooldown -= dt;
                var curLane = laneIndexOf(player.position.x);
                if (fsdThink <= 0 && fsdChangeP >= 1) {
                    // Predict both the player's path and nearby traffic before
                    // choosing a lane. The horizon grows with speed.
                    fsdThink = 0.16;
                    var predictT = 0.7 + Math.min(1.2, Math.abs(speed) * 0.012);
                    var curGap = Math.min(laneGapFor(curLane, 900), predictedGapFor(curLane, predictT));
                    var curRear = Math.min(laneRearGapFor(curLane, 140), predictedRearGapFor(curLane, predictT));
                    var globalBest = curLane;
                    var globalScore = curGap + Math.min(120, curRear) * 0.45;
                    for (var fl = 0; fl < LANES.length; fl++) {
                        if (fl === curLane) continue;
                        var fg = Math.min(laneGapFor(fl, 900), predictedGapFor(fl, predictT));
                        var rg = Math.min(laneRearGapFor(fl, 140), predictedRearGapFor(fl, predictT));
                        var score = fg + Math.min(120, rg) * 0.45;
                        if (laneHasSideCar(fl)) score -= 240;
                        if (score > globalScore + 2) { globalScore = score; globalBest = fl; }
                    }
                    // Ramps are targets, not traffic.
                    var rampLane = rampTargetLane(300);
                    fsdRampLane = rampLane;
                    if (rampLane >= 0 && rampLane !== curLane && !laneHasSideCar(rampLane) && laneGapFor(rampLane, 160) > 45) {
                        globalBest = rampLane;
                    }
                    if (globalBest !== curLane && fsdCooldown <= 0) {
                        var laneDist = Math.abs(globalBest - curLane);
                        var targetGap = Math.min(laneGapFor(globalBest, 420), predictedGapFor(globalBest, predictT));
                        var targetRear = Math.min(laneRearGapFor(globalBest, 110), predictedRearGapFor(globalBest, predictT));
                        var pathClear = true;
                        for (var pathLane = Math.min(curLane, globalBest) + 1; pathLane < Math.max(curLane, globalBest); pathLane++) {
                            if (laneHasSideCar(pathLane)) { pathClear = false; break; }
                        }
                        if (pathClear && !laneHasSideCar(globalBest) && targetRear > 12 && targetGap > 22) {
                            fsdLane = globalBest;
                            fsdFromX = player.position.x;
                            fsdChangeP = 0;
                            fsdChangeDur = 0.28 + laneDist * 0.09;
                            fsdSignalSide = globalBest > curLane ? 1 : -1;
                            fsdSignalT = Math.min(1.2, 0.55 + laneDist * 0.2);
                            // Normal lane changes are locked for 1 second after the
                            // move finishes. Emergency swerves use their own cooldown.
                            fsdCooldown = 1.0 + fsdChangeDur;
                        }
                    } else if (laneGapFor(fsdLane, 220) < 30) {
                        fsdLane = curLane;
                    }
                }
                fsdLane = Math.max(0, Math.min(LANES.length - 1, fsdLane));
                if (fsdChangeP < 1) {
                    fsdChangeP = Math.min(1, fsdChangeP + dt / fsdChangeDur);
                    var cp = fsdChangeP;
                    var ce = cp * cp * (3 - 2 * cp);
                    fsdSteerX = fsdFromX + (LANES[fsdLane] - fsdFromX) * ce;
                } else {
                    fsdSteerX = LANES[fsdLane];
                }
                var gapAhead = Math.min(laneGapFor(fsdLane, 1200), predictedGapFor(fsdLane, 0.85));
                var safeGap = 18 + speed * 0.12;
                var needEmergency = gapAhead < safeGap && speed > 14;
                var noEscape = false;
                if (needEmergency) {
                    if (!fsdEmergency) {
                        tone(880, 0.12, 'square', 0.05, 640);
                        tone(640, 0.18, 'square', 0.045, 420);
                    }
                    fsdEmergency = true;
                    fsdEmergencyT = 0.35;
                    fsdSwerveT = Math.max(0, fsdSwerveT - dt);
                    fsdSwerveCooldown = Math.max(0, fsdSwerveCooldown - dt);
                    // Prefer a multi-lane escape; brake only when every lane is blocked.
                    if (fsdChangeP >= 1 && fsdSwerveCooldown <= 0) {
                        var escapeLane = findFsdEscapeLane(curLane, gapAhead, speed);
                        if (escapeLane >= 0 && escapeLane !== fsdLane) {
                            var escapeDist = Math.abs(escapeLane - curLane);
                            fsdLane = escapeLane;
                            fsdFromX = player.position.x;
                            fsdChangeP = 0;
                            fsdChangeDur = 0.18 + escapeDist * 0.075;
                            fsdSwerveT = 0.85;
                            fsdSwerveCooldown = 0.55;
                            fsdSwerveSide = escapeLane > curLane ? 1 : -1;
                            fsdSignalSide = fsdSwerveSide;
                            fsdSignalT = 1.0;
                            tone(1040, 0.08, 'square', 0.055, 700);
                        } else {
                            noEscape = true;
                        }
                    } else {
                        noEscape = true;
                    }
                } else if (fsdEmergency) {
                    fsdEmergencyT -= dt;
                    if (fsdEmergencyT <= 0 && (gapAhead > safeGap + 6 || speed < 3)) fsdEmergency = false;
                }
                // Hold maximum speed; only brake when there is no lane to escape into.
                var desiredSpeed = fsdMaxSpeed();
                fsdSpeed += (desiredSpeed - fsdSpeed) * Math.min(1, dt * 3.2);
                if (noEscape && gapAhead < safeGap) { brakeCmd = true; throttleCmd = false; }
                else { brakeCmd = false; throttleCmd = true; }
                fsdSignalT = Math.max(0, fsdSignalT - dt);
                if (fsdSignalT <= 0) fsdSignalSide = 0;
                fsdSwerveT = Math.max(0, fsdSwerveT - dt);
                fsdSwerveCooldown = Math.max(0, fsdSwerveCooldown - dt);
            }

            var throttleTarget = throttleCmd ? 1 : 0;
            var brakeTarget = brakeCmd ? 1 : 0;
            throttleDisplay += (throttleTarget - throttleDisplay) * Math.min(1, dt * 14);
            brakeDisplay += (brakeTarget - brakeDisplay) * Math.min(1, dt * 14);
            throttleSmooth += (throttleTarget - throttleSmooth) * Math.min(1, dt * 7);
            var freeRevNow = engineOn && (gearMode === 'N' || gearMode === 'P');
            var revTarget = freeRevNow ? (input.up ? 1 : 0) : 0;
            revLevel += (revTarget - revLevel) * Math.min(1, dt * (revTarget > revLevel ? 7 : 3.2));
            revSmokeT -= dt;
            var revSmokeActive = freeRevNow ? revLevel > 0.16 : (engineOn && throttleSmooth > 0.82 && Math.abs(speed) < 20);
            if (revSmokeActive && revSmokeT <= 0) {
                revSmokeT = 0.13;
                spawnRevSmoke(freeRevNow ? revLevel : 0.55);
            }
            brakeSmooth += (brakeTarget - brakeSmooth) * Math.min(1, dt * 9);
            absActive = !!(brakeCmd && gearMode === 'D' && Math.abs(speed) > 8 && !fsdActive);
            var lockTarget = (brakeCmd && gearMode === 'D' && Math.abs(speed) > 12 && !fsdActive) ? (absActive ? 0.22 : 1) : 0;
            brakeLock += (lockTarget - brakeLock) * Math.min(1, dt * (lockTarget ? 12 : 4.5));

            honkCooldown = Math.max(0, honkCooldown - dt);
            if (input.honk) {
                input.honk = false;
                if (honkCooldown <= 0 && engineOn && !crashActive) {
                    honkCooldown = 0.6;
                    tone(410, 0.2, 'square', 0.11, 520);
                    tone(620, 0.2, 'square', 0.08, 700);
                    var honkLane = laneIndexOf(player.position.x);
                    for (var hi = 0; hi < traffic.length; hi++) {
                        var hc = traffic[hi];
                        if (!hc || !hc.userData || hc.userData.isRamp || hc.userData.mad) continue;
                        var hgap = player.position.z - hc.position.z;
                        if (hgap < 5 || hgap > 140) continue;
                        var hLane = laneIndexOf(hc.userData.logicalX != null ? hc.userData.logicalX : hc.position.x);
                        if (Math.abs(hLane - honkLane) > 1) continue;
                        if (hc.userData.state === 'change' || hc.userData.state === 'merge') continue;
                        var hTarget = -1;
                        if (hLane > 0 && !laneBusy(hLane - 1, hc, hc.position.z, 12)) hTarget = hLane - 1;
                        else if (hLane < LANES.length - 1 && !laneBusy(hLane + 1, hc, hc.position.z, 12)) hTarget = hLane + 1;
                        if (hTarget >= 0) {
                            hc.userData.signal = hTarget > hLane ? 1 : -1;
                            hc.userData.signalT = 0.45;
                            hc.userData.targetLane = hTarget;
                            hc.userData.blinkT = 0;
                            hc.userData.state = 'signal';
                        } else {
                            hc.userData.cruiseSpeed = Math.min(48, (hc.userData.cruiseSpeed || 0) + 8);
                        }
                    }
                }
            }

            if (!engineOn) {
                if (input.up && (gearMode === 'D' || gearMode === 'N' || gearMode === 'P')) {
                    ignition = Math.min(1, ignition + dt / 0.9);
                    if (ignition >= 1) {
                        engineOn = true;
                        tone(120, 0.35, 'sawtooth', 0.09, 230);
                        tone(220, 0.28, 'square', 0.045, 360);
                    }
                } else {
                    ignition = Math.max(0, ignition - dt * 1.6);
                }
            }

            nitroActive = !!(input.nitro && throttleCmd && engineOn && gearMode === 'D' && nitro > 0 && !brakeCmd && !fsdActive);
            if (nitroActive && !nitroWasActive) {
                nitroShiftT = 0.9;
                tone(300, 0.16, 'sawtooth', 0.06, 620);
            }
            nitroWasActive = nitroActive;
            nitroShiftT = Math.max(0, nitroShiftT - dt);
            if (nitroActive) nitro = Math.max(0, nitro - 26 * dt);
            else nitro = Math.min(100, nitro + (engineOn ? 7 : 14) * dt);

            if (!engineOn) {
                speed = Math.max(0, speed - 45 * dt);
            } else if (gearMode === 'P') {
                speed = Math.max(0, speed - 80 * dt);
            } else if (gearMode === 'R') {
                if (input.up) {
                    speed = Math.max(-REVERSE_MAX, speed - perf.accel * 0.55 * dt);
                } else if (input.brake) {
                    speed = Math.min(0, speed + 45 * dt);
                } else {
                    speed += (0 - speed) * Math.min(1, dt * 3);
                }
            } else if (gearMode === 'N') {
                speed += (0 - speed) * Math.min(1, dt * 1.4);
            } else if (brakeCmd) {
                var brakeDecel = (fsdActive && fsdEmergency) ? 165 : 58;
                brakeDecel *= Math.max(0.58, 1 - brakeLock * 0.42) * (absActive ? 0.92 + Math.sin(elapsed * 38) * 0.08 : 1);
                speed = Math.max(0, speed - brakeDecel * Math.max(0.18, brakeSmooth) * dt);
            } else if (throttleCmd) {
                var damageTop = Math.max(0.38, 1 - carDamage.engine * 0.5 - (carDamage.tires[0] + carDamage.tires[1] + carDamage.tires[2] + carDamage.tires[3]) * 0.03);
                var topSpeedNow = (fsdActive ? fsdMaxSpeed() : perf.topSpeed) * (nitroActive ? 1.32 : 1) * damageTop;
                var pull = perf.accel * (fsdActive ? 4.5 : 1) * (nitroActive ? 2.35 : 1) * (1 - 0.5 * Math.min(1, speed / topSpeedNow)) * Math.max(0.35, 1 - carDamage.engine * 0.45);
                speed = Math.min(topSpeedNow, speed + pull * (0.35 + 0.65 * throttleSmooth) * (shiftCutT > 0 ? 0.32 : 1) * dt);
            } else if (speed > CREEP_SPEED) {
                // Coasting: keep momentum much longer when the throttle is off.
                speed = Math.max(CREEP_SPEED, speed - 3.4 * dt);
            } else {
                speed = Math.min(CREEP_SPEED, speed + 5 * dt);
            }
            shiftHoldT = Math.max(0, shiftHoldT - dt);
            shiftCutT = Math.max(0, shiftCutT - dt);
            if (engineOn && gearMode === 'D') {
                if (Math.abs(speed) < 2 && currentGear > 1) {
                    currentGear = 1;
                    shiftHoldT = 0;
                    shiftCutT = 0;
                }
                var targetGear = gearFor(Math.abs(speed));
                if (targetGear !== currentGear && shiftHoldT <= 0) {
                    currentGear += targetGear > currentGear ? 1 : -1;
                    shiftHoldT = 1.35 * (1 + carDamage.transmission * 0.9);
                    shiftCutT = 0.32;
                    playGearSound('select', currentGear);
                }
            } else if (gearMode !== 'D') {
                currentGear = 1;
                shiftHoldT = 0;
            }

            var prevDistance = distance;
            distance += speed * dt;
            if (distance < 0) distance = 0;
            roadElev = elevationAt(distance);
            var roadSlope = Math.atan2(elevationAt(distance + 10) - elevationAt(distance - 10), 20);
            var roadVy = roadSlope * speed;
            terrainAirCooldown = Math.max(0, terrainAirCooldown - dt);
            if (!terrainAirborne && !rampPhysicsActive && playerY < 0.2 && speed > 16 &&
                terrainAirCooldown <= 0 && roadVy < -4) {
                terrainAirborne = true;
                terrainVy = Math.max(0, terrainPrevRoadVy);
                tone(320, 0.18, 'triangle', 0.05, 520);
            }
            terrainPrevRoadVy = roadVy;
            if (!fsdActive && gearMode === 'D' && playerY < 0.25 && !rampPhysicsActive && Math.abs(speed) > 0.5) {
                if (roadSlope > 0.002) speed = Math.max(0, speed - Math.sin(roadSlope) * 14 * dt);
                else if (roadSlope < -0.002) speed = Math.min(perf.topSpeed * 1.2, speed + Math.sin(-roadSlope) * 12 * dt);
            }
            if (raceMode) {
                if (distance >= RACE_LOOP) {
                    distance -= RACE_LOOP;
                    playerLap++;
                    if (playerLap > RACE_LAPS && !raceFinished) {
                        raceFinished = true;
                        raceEndT = 2.2;
                        racerBanner('FINISH');
                        tone(660, 0.35, 'triangle', 0.08, 990);
                    }
                }
                if (raceFinished) {
                    raceEndT -= dt;
                    if (raceEndT <= 0) { endGame(score + 6000); return; }
                }
            }
            if (giftMode) {
                if (updateGiftRun(dt)) return;
            }
            if (!raceMode && !giftMode) {
                updateCheckpoints();
                if (updateRamps()) return;
                updateCoins(prevDistance);
                updateJumpRamps(prevDistance);
            }

            var speedSteerFactor = Math.min(1, Math.sqrt(Math.abs(speed) / 65));

            // Drift is detected automatically from speed, steering, and braking.
            var steeringIntent = (input.left ? -1 : 0) + (input.right ? 1 : 0);
            var autoDrift = !fsdActive && !terrainAirborne && Math.abs(speed) > 42 && playerY < 0.25 && (
                Math.abs(steerX) > maxX * 0.8 ||
                (input.brake && Math.abs(steerX) > maxX * 0.46)
            );
            var driftIntent = !fsdActive && (autoDrift || (!!input.drift && Math.abs(speed) > 18 &&
                (input.left || input.right || Math.abs(steerX) > 2.2) && playerY < 0.3) ||
                (brakeLock > 0.35 && Math.abs(speed) > 18) || (absActive && Math.abs(speed) > 18));
            if (driftIntent) {
                speed -= Math.sign(speed) * Math.min(Math.abs(speed), 5 * dt);
                driftScore += dt * 110;
            }

            var steerInput = 0;
            if (input.left) steerInput -= 1;
            if (input.right) steerInput += 1;
            var steerTarget = 0;
            if (fsdActive) steerTarget = (fsdSteerX - player.position.x) * 0.28;
            else if (input.pointerActive) steerTarget = ((input.pointerX * maxX) - player.position.x) / Math.max(1, maxX) * 0.52;
            else steerTarget = steerInput * 0.62;
            steerTarget += Math.sin(elapsed * 2.3) * carDamage.steering * 0.14;
            steerTarget = Math.max(-0.7, Math.min(0.7, steerTarget));
            steerAngle += (steerTarget - steerAngle) * Math.min(1, dt * 6.0);
            if (fsdActive) {
                steerX += (fsdSteerX - steerX) * Math.min(1, dt * (3.4 + speedSteerFactor * 5.5));
                if (Math.abs(speed) < 1) steerX = player.position.x;
            } else if (Math.abs(speed) < 1) {
                steerInput = 0;
                steerX = player.position.x;
            } else if (input.pointerActive) {
                var pointerTarget = Math.max(-maxX, Math.min(maxX, input.pointerX * maxX * 0.75));
                steerX += (pointerTarget - steerX) * Math.min(1, dt * 5.6 * speedSteerFactor);
                steerX = Math.max(-maxX, Math.min(maxX, steerX));
            } else {
                var highSpeedStability = 1 - 0.26 * Math.min(1, Math.abs(speed) / 140);
                var blownTires = carDamage.tires[0] + carDamage.tires[1] + carDamage.tires[2] + carDamage.tires[3];
                var damageGrip = Math.max(0.42, 1 - carDamage.suspension * 0.28 - blownTires * 0.12) * (1 - brakeLock * 0.32);
                steerX += steerInput * dt * 7.2 * perf.grip * damageGrip * speedSteerFactor * highSpeedStability * (driftIntent ? 1.25 : 1);
                steerX = Math.max(-maxX, Math.min(maxX, steerX));
            }

            var beforeX = player.position.x;
            player.position.x += (steerX - player.position.x) * Math.min(1, dt * (driftIntent ? 5.6 : 7.8) * (1 - brakeLock * 0.34));
            player.position.x = Math.max(-maxX, Math.min(maxX, player.position.x));
            var vx = (player.position.x - beforeX) / (dt || 0.016);
            currentVx = vx;
            var driftAudioTarget = driftIntent ? Math.min(1, Math.abs(vx) / 12) : 0;
            if (brakeLock > 0.3) driftAudioTarget = Math.max(driftAudioTarget, brakeLock * 0.9);
            if (driftAudioTarget > 0.2 && audioDriftLevel < 0.12) tone(480, 0.12, 'sawtooth', 0.032, 220);
            audioDriftLevel += (driftAudioTarget - audioDriftLevel) * Math.min(1, dt * 9);

            var yawLimit = driftIntent ? 0.45 : 0.26;
            var rollLimit = driftIntent ? 0.2 : 0.12;
            var yawTarget = vx * 0.045 * (driftIntent ? 2.0 : 1) * (0.35 + speedSteerFactor * 0.65) + steerAngle * 0.45;
            player.rotation.y = Math.max(-yawLimit, Math.min(yawLimit, -yawTarget)) - roadTangentAt(player.position.z);
            var steerPivots = player.userData.suspensionPivots || [];
            for (var spi = 0; spi < steerPivots.length; spi++) {
                if (steerPivots[spi].userData.front && steerPivots[spi].parent === player) {
                    steerPivots[spi].rotation.y = -steerAngle;
                }
            }

            player.rotation.z = Math.max(-rollLimit, Math.min(rollLimit, -vx * 0.022 * (driftIntent ? 1.7 : 1)));
            player.rotation.x = (brakeCmd ? 0.035 : 0) + Math.max(-0.03, Math.min(0.03, -vx * 0.002)) + roadSlope * 0.7;
            if (player.userData.brakeMat) player.userData.brakeMat.color.setHex((input.brake || (fsdActive && brakeCmd)) ? 0xff2438 : 0x5a1018);

            // Airborne physics from ramp cars, plus Santa's Sleigh flight.
            if (rampPhysicsActive) {
                updateRampPhysics(dt);
            } else if (isSleigh && flyTime > 0) {
                playerY += (FLY_HEIGHT - playerY) * Math.min(1, dt * 5);
                vy = 0;
                player.position.y = roadElev + playerY;
                flySparkT -= dt;
                if (flySparkT <= 0) {
                    flySparkT = 0.09;
                    spawnSparks(player.position.x, player.position.y + 0.45, player.position.z + 2.1, 3);
                }
            } else if (playerY > 0 || vy !== 0) {
                playerY += vy * dt;
                vy -= 28 * dt;
                if (playerY <= 0) {
                    if (vy < -5) suspensionImpulse = Math.min(1, -vy / 26);
                    playerY = 0;
                    vy = 0;
                }
                player.position.y = roadElev + playerY;
            }
            if (terrainAirborne) {
                terrainVy -= 12 * dt;
                player.position.y += terrainVy * dt;
                if (player.position.y <= roadElev) {
                    player.position.y = roadElev;
                    terrainAirborne = false;
                    terrainVy = 0;
                    terrainAirCooldown = 0.6;
                    suspensionImpulse = Math.max(suspensionImpulse, 0.7);
                    spawnSparks(player.position.x, 0.12 + roadElev, player.position.z, 14);
                    tone(140, 0.14, 'sawtooth', 0.05, 90);
                }
            } else if (!rampPhysicsActive && !(isSleigh && flyTime > 0)) {
                player.position.y = roadElev + playerY;
            }
            var bodyRoll = Math.max(-0.5, Math.min(0.5, vx * 0.03 + (driftIntent ? steerInput * 0.42 : 0)));
            var bodyPitch = 0;
            if (input.brake) bodyPitch += 0.14;
            if (input.up && engineOn) bodyPitch -= 0.07;
            if (playerY > 0.4) bodyPitch -= 0.05;
            if (isSleigh && flyTime > 0) bodyPitch -= 0.07;
            if (suspensionImpulse > 0.02) bodyPitch += 0.12;
            if (gearMode === 'R' && input.up) bodyPitch -= 0.06;
            animateSuspension(player, dt, speed, distance, bodyRoll, bodyPitch, suspensionImpulse);
            suspensionImpulse *= Math.max(0, 1 - dt * 5);
            updateDriftPuffs(dt, driftIntent && !terrainAirborne);
            skidMarkT -= dt;
            if ((brakeLock > 0.22 || driftIntent) && playerY < 0.3 && !terrainAirborne && skidMarkT <= 0) {
                skidMarkT = 0.055;
                spawnSkidMark(player.position.x - 0.72, player.position.z + 1.25, brakeLock);
                spawnSkidMark(player.position.x + 0.72, player.position.z + 1.25, brakeLock);
            }
            updateSkidMarks(dt);
            updateDamageEffects(dt);
            updateSparks(dt);
            updateCrashDebris(dt);

            updateRemoteRacers(dt);

            // Wheel spin.
            var wheels = player.userData.wheels || [];
            for (var wi = 0; wi < wheels.length; wi++) {
                wheels[wi].rotation.x += speed * dt * 1.4 * (1 - brakeLock);
                if (wheelRainbow && wheels[wi].userData.rimMaterial) {
                    wheels[wi].userData.rimMaterial.color.setHSL((elapsed * 0.22 + wi * 0.09) % 1, 1, 0.6);
                }
            }

            if (glowLight && glowPool) {
                if (glowRainbow) {
                    glowLight.color.setHSL((elapsed * 0.18) % 1, 1, 0.6);
                    glowPool.material.color.copy(glowLight.color);
                }
                glowLight.intensity = 1.35 + Math.sin(elapsed * 6) * 0.28;
            }
            var engineGlow = player.userData.engineGlow || [];
            for (var eg = 0; eg < engineGlow.length; eg++) {
                var part = engineGlow[eg];
                if (part.material) {
                    var base = part.material.opacity != null ? 0.55 : 1;
                    if (part.material.opacity != null) {
                        part.material.opacity = 0.45 + 0.28 * Math.sin(elapsed * 11 + eg);
                    }
                    if (part.material.emissiveIntensity != null) {
                        part.material.emissiveIntensity = 0.9 + 0.45 * Math.sin(elapsed * 8 + eg);
                    }
                }
            }

            elevationMeshT -= dt;
            if (elevationName !== 'flat' && elevationMeshT <= 0) {
                elevationMeshT = 1 / 20;
                updateElevationMeshes();
            }

            for (var si = 0; si < scrollers.length; si++) {
                var sc = scrollers[si];
                sc.obj.position.z += speed * dt * sc.factor;
                if (sc.obj.position.z > 28) sc.obj.position.z -= sc.wrap;
                if (sc.lodRange) sc.obj.visible = Math.abs(sc.obj.position.z - player.position.z) < sc.lodRange;
                if (Math.abs(sc.baseX) < 14) {
                    sc.obj.position.x = sc.baseX + roadCurveOffset(sc.obj.position.z);
                    sc.obj.rotation.y = (sc.baseRotY || 0) - roadTangentAt(sc.obj.position.z);
                }
                sc.obj.position.y = sc.baseY + worldElevation(sc.obj.position.z);
            }

            // Gentle ocean swell, throttled to 30 Hz.
            oceanUpdateT -= dt;
            if (oceanUpdateT <= 0) {
                oceanUpdateT = 1 / 30;
                var pos = oceanGeo.attributes.position;
                for (var vi = 0; vi < pos.count; vi++) {
                    var ox = oceanBase[vi * 3];
                    var oy = oceanBase[vi * 3 + 1];
                    var oceanZ = ocean.position.z - oy;
                    var oceanElev = elevationAt(distance - (oceanZ - player.position.z));
                    pos.array[vi * 3 + 2] = oceanElev + (Math.sin((ox * 0.11 + elapsed * 1.6)) * 0.03 + Math.sin((oy * 0.16 - elapsed * 1.1)) * 0.02) * terrainWaveScale;
                }
                pos.needsUpdate = true;
            }

            for (var cli = 0; cli < cloudLayers.length; cli++) {
                var cloudLayer = cloudLayers[cli];
                cloudLayer.position.x += cloudLayer.userData.drift * dt;
                if (cloudLayer.position.x > 260) cloudLayer.position.x = -260;
                cloudLayer.position.y = cloudLayer.userData.baseY + Math.sin(elapsed * 0.11 + cloudLayer.userData.bob) * 1.3;
            }

            for (var bdi = 0; bdi < birds.length; bdi++) {
                var bird = birds[bdi];
                var flap = Math.sin(elapsed * 5 + bird.userData.flap);
                bird.userData.wings[0].rotation.z = flap * 0.45;
                bird.userData.wings[1].rotation.z = -flap * 0.45;
            }

            spawnT += dt;
            var spawnFloor = isMobileDevice ? 1.0 : (lowPowerDevice ? 1.0 : 0.75);
            var spawnBase = isMobileDevice ? 1.9 : (lowPowerDevice ? 1.8 : 1.5);
            if (spawnT > Math.max(spawnFloor, spawnBase - elapsed * 0.012)) { spawnT = 0; spawnTraffic(); }

            for (var k = traffic.length - 1; k >= 0; k--) {
                var c = traffic[k];
                var u = c.userData;

                c.rotation.y -= u.curveRot || 0;
                if (u.sensorBody) u.sensorBody.position.set(c.position.x, 0.7, c.position.z);
                u.collisionCooldown = Math.max(0, (u.collisionCooldown || 0) - dt);
                applyCarLod(c, Math.abs(c.position.z - player.position.z));
                if (u.state === 'mad') {
                    u.madT += dt;
                    var madPrevX = u.logicalX != null ? u.logicalX : c.position.x;
                    u.logicalX = Math.sin(u.madT * u.madFreq + u.madPhase) * (ROAD_W / 2 - 1.2);
                    var madVx = (u.logicalX - madPrevX) / (dt || 0.016);
                    c.rotation.y = Math.max(-0.7, Math.min(0.7, madVx * 0.02));
                    c.rotation.z = Math.max(-0.3, Math.min(0.3, -madVx * 0.012));
                } else if (u.state === 'cruise') {
                    u.decisionT -= dt;
                    if (u.decisionT <= 0) {
                        var choices = [];
                        if (u.lane > 0 && !laneBusy(u.lane - 1, c, c.position.z, 11)) choices.push(-1);
                        if (u.lane < LANES.length - 1 && !laneBusy(u.lane + 1, c, c.position.z, 11)) choices.push(1);
                        if (choices.length) {
                            u.signal = choices[Math.floor(Math.random() * choices.length)];
                            u.signalT = 1 + Math.random() * 2;
                            u.targetLane = u.lane + u.signal;
                            u.blinkT = 0;
                            u.state = 'signal';
                        } else {
                            u.decisionT = 0.8 + Math.random() * 1.6;
                        }
                    }
                } else if (u.state === 'signal') {
                    u.signalT -= dt;
                    u.blinkT += dt;
                    blink(c, u.signal);
                    if (u.signalT <= 0) {
                        u.state = 'change';
                        u.changeT = 0;
                        u.fromX = LANES[u.lane];
                        u.targetLane = u.lane + u.signal;
                        u.toX = LANES[u.targetLane];
                    }
                } else if (u.state === 'change') {
                    u.changeT += dt;
                    var p = Math.min(1, u.changeT / 1.1);
                    var ease = p * p * (3 - 2 * p);
                    u.logicalX = u.fromX + (u.toX - u.fromX) * ease;
                    c.rotation.y = (u.toX - u.fromX) * -0.06 * Math.sin(p * Math.PI);
                    c.rotation.z = (u.toX - u.fromX) * 0.035 * Math.sin(p * Math.PI);
                    u.blinkT += dt;
                    blink(c, u.toX > u.fromX ? 1 : -1);
                    if (p >= 1) {
                        u.logicalX = u.toX;
                        c.rotation.y = 0;
                        c.rotation.z = 0;
                        u.lane = u.targetLane;
                        u.state = 'cruise';
                        u.signal = 0;
                        u.signalT = 0;
                        clearBlink(c);
                        u.decisionT = 1.8 + Math.random() * 3.2;
                    }
                } else if (u.state === 'merge') {
                    u.changeT += dt;
                    var mp = Math.min(1, u.changeT / 2.2);
                    var me = mp * mp * (3 - 2 * mp);
                    u.logicalX = u.fromX + (u.toX - u.fromX) * me;
                    c.rotation.y = -0.1 * (1 - mp);
                    u.blinkT += dt;
                    blink(c, 1);
                    if (mp >= 1) {
                        u.logicalX = u.toX;
                        c.rotation.y = 0;
                        u.lane = u.targetLane;
                        u.state = 'cruise';
                        u.signal = 0;
                        u.signalT = 0;
                        clearBlink(c);
                        u.decisionT = 2 + Math.random() * 3;
                    }
                }

                // AI emergency braking: if the player or another car is close
                // ahead in the same lane, the AI brakes instead of driving on.
                var mustBrake = false;
                var gapPlayer = c.position.z - player.position.z;
                var carLogicalX = u.logicalX != null ? u.logicalX : c.position.x;
                if (gapPlayer > 0 && gapPlayer < 30 && Math.abs(carLogicalX - player.position.x) < 2.1) {
                    mustBrake = true;
                }
                if (!mustBrake) {
                    for (var oi2 = 0; oi2 < traffic.length; oi2++) {
                        var other = traffic[oi2];
                        if (other === c) continue;
                        var gapOther = c.position.z - other.position.z;
                        var otherLogicalX = other.userData.logicalX != null ? other.userData.logicalX : other.position.x;
                        if (gapOther > 0 && gapOther < 20 && Math.abs(otherLogicalX - carLogicalX) < 2.0) {
                            mustBrake = true;
                            break;
                        }
                    }
                }
                if (mustBrake && u.state !== 'mad') {
                    u.emergency = true;
                    u.cruiseSpeed = Math.max(0, (u.cruiseSpeed || 0) - 110 * dt);
                    if (Math.random() < dt * 6) {
                        var skidX = c.position.x + (Math.random() - 0.5) * 1.2;
                        spawnSparks(skidX, 0.15, c.position.z + 2.4, 1);
                    }
                } else {
                    u.emergency = false;
                    var normalSpeed = u.normalCruiseSpeed != null ? u.normalCruiseSpeed : u.cruiseSpeed;
                    u.cruiseSpeed += (normalSpeed - (u.cruiseSpeed || 0)) * Math.min(1, dt * 1.4);
                }
                if (c.userData.brakeMat) {
                    c.userData.brakeMat.color.setHex((u.emergency || u.state === 'hit') ? 0xff2438 : 0x5a1018);
                }

                u.curveShift = roadCurveOffset(c.position.z) - roadCurveOffset(player.position.z);
                c.position.x = (u.logicalX != null ? u.logicalX : c.position.x) + u.curveShift;
                u.curveRot = -roadTangentAt(c.position.z);
                c.rotation.y += u.curveRot;

                var prevZ = c.position.z;
                c.position.z += (speed - u.cruiseSpeed) * dt;
                c.position.y = worldElevation(c.position.z);
                var carTrackS = distance - (c.position.z - player.position.z);
                c.rotation.x = Math.atan2(elevationAt(carTrackS + 10) - elevationAt(carTrackS - 10), 20);
                var tw = c.userData.wheels || [];
                var wheelSpeed = Math.abs(speed - u.cruiseSpeed) + 8;
                for (var twi = 0; twi < tw.length; twi++) tw[twi].rotation.x += wheelSpeed * dt * 1.2;
                animateSuspension(c, dt, speed - u.cruiseSpeed, distance - c.position.z, 0, 0, 0);

                if (c.position.z > 14 || c.position.z < -760) {
                    if (u.sensorBody && crashWorld) crashWorld.removeBody(u.sensorBody);
                    scene.remove(c); disposeObject(c); traffic.splice(k, 1); continue;
                }

                // A ramp truck launches the player when they line up with it.
                var rampLogicalX = u.logicalX != null ? u.logicalX : c.position.x;
                if (u.isRamp && !terrainAirborne && playerY < 0.2 && Math.abs(speed) > 22 &&
                    Math.abs(rampLogicalX - player.position.x) < 2.0) {
                    var rampGap = c.position.z - player.position.z;
                    if (rampGap > -5 && rampGap < 5) {
                        startRampPhysics(Math.min(30, 10 + Math.abs(speed) * 0.09));
                        u.rampCooldown = elapsed + 1.6;
                    }
                }

                // Swept collision: at high speed a car can cross the player in a
                // single frame, so test the whole segment travelled this frame.
                var spec = u.spec || {};
                var carHalfW = (spec.width || 1.8) / 2 + 0.72;
                var carHalfL = (spec.len || 3.2) / 2 + 0.35;
                var rampPass = u.isRamp && u.rampCooldown && elapsed < u.rampCooldown;
                if (!rampPass && !terrainAirborne && playerY < 1.1 && Math.abs((u.logicalX != null ? u.logicalX : c.position.x) - player.position.x) < carHalfW) {
                    var carBack = Math.min(prevZ, c.position.z) - carHalfL;
                    var carFront = Math.max(prevZ, c.position.z) + carHalfL;
                    if (carBack < player.position.z + 2.75 && carFront > player.position.z - 2.75) {
                        if ((u.collisionCooldown || 0) <= 0 && resolveCollision(c, carHalfW)) return;
                    }
                }
            }

            // Human warning only: no auto-brake, just a red flash and beep.
            var collisionWarning = false;
            if (!crashActive) {
                for (var wk = 0; wk < traffic.length; wk++) {
                    var wc = traffic[wk];
                    var wgap = player.position.z - wc.position.z;
                    if (wgap <= 0 || wgap > 34) continue;
                    var warnX = wc.userData.logicalX != null ? wc.userData.logicalX : wc.position.x;
                    if (Math.abs(warnX - player.position.x) > 2.15) continue;
                    var closing = Math.abs(speed) - Math.abs(wc.userData.cruiseSpeed || 0);
                    if (closing > 1 && (wgap / closing) < 0.95) { collisionWarning = true; break; }
                }
            }
            var warnEl = document.getElementById('g3dWarning');
            if (warnEl) warnEl.classList.toggle('is-active', collisionWarning);
            if (collisionWarning) {
                warningT -= dt;
                if (warningT <= 0) {
                    warningT = 0.34;
                    tone(1240, 0.09, 'square', 0.05, 860);
                }
            } else {
                warningT = 0;
            }

            var accelNow = (Math.abs(speed) - prevSpeedAbs) / Math.max(0.001, dt);
            prevSpeedAbs = Math.abs(speed);
            var powerLoad = (engineOn ? 1 : 0) * throttleSmooth;
            // Stronger, more visible power shake: base throttle rumble plus an
            // acceleration kick and a little speed rumble.
            var powerShake = powerLoad * (0.05 + Math.min(0.16, Math.max(0, accelNow) * 0.006)) + revLevel * 0.03;
            powerShake += powerLoad * Math.min(0.045, Math.abs(speed) * 0.0003);
            motionBlurStrength = Math.min(0.58, 0.2 + Math.abs(speed) * 0.005);
            var fovTarget = 68 + Math.min(46, Math.abs(speed) * 0.34) + Math.min(5, Math.max(0, accelNow) * 0.18);
            camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 2.6);
            camera.updateProjectionMatrix();

            var streakIntensity = Math.min(1, Math.max(0, (Math.abs(speed) - 22) / 85));
            speedStreakMat.opacity = streakIntensity * 0.5;
            for (var ssi2 = 0; ssi2 < speedStreaks.length; ssi2++) {
                var st = speedStreaks[ssi2];
                st.visible = streakIntensity > 0.02 && !garageMode;
                st.position.z += (Math.abs(speed) * 2.4 + 18) * dt;
                if (st.position.z > 8) {
                    st.position.z = -90 - Math.random() * 90;
                    st.position.x = (Math.random() - 0.5) * 30;
                    st.position.y = 0.6 + Math.random() * 6.5;
                }
            }

            var curveAhead = roadCurveOffset(-80) - roadCurveOffset(0);
            var camLift = playerY;
            if (terrainAirborne) camLift = Math.max(camLift, player.position.y - roadElev);
            if (cameraMode === 1) {
                camDesired.set(player.position.x, 1.16 + roadElev + camLift * 0.8, player.position.z - 0.9);
                camera.position.lerpVectors(camera.position, camDesired, Math.min(1, dt * 20));
                camera.lookAt(player.position.x + vx * 0.18, 0.95 + roadElev + camLift * 0.9, player.position.z - 26);
            } else if (cameraMode === 2) {
                camDesired.set(player.position.x + 1.18, 0.52 + roadElev + camLift * 0.5, player.position.z + 0.9);
                camera.position.lerpVectors(camera.position, camDesired, Math.min(1, dt * 18));
                camera.lookAt(player.position.x, 0.72 + roadElev + camLift * 0.6, player.position.z - 20);
                camera.rotateZ(-bodyRoll * 0.2);
            } else if (cameraMode === 3) {
                camDesired.set(player.position.x, 1.05 + roadElev + camLift * 0.9, player.position.z + 0.1);
                camera.position.lerpVectors(camera.position, camDesired, Math.min(1, dt * 24));
                var fpYaw = player.rotation.y;
                camera.lookAt(
                    player.position.x - Math.sin(fpYaw) * 28,
                    0.88 + roadElev + camLift * 0.9,
                    player.position.z - Math.cos(fpYaw) * 28
                );
                camera.rotateZ(bodyRoll * 0.55);
            } else {
                var cameraLag = Math.min(3.4, Math.max(0, accelNow) * 0.13) + powerLoad * 0.8;
                camDesired.set(
                    player.position.x * 0.42,
                    5.3 + roadElev + camLift * 0.78 + (player.userData.bodyGroup ? player.userData.bodyGroup.position.y * 4.0 : 0) - suspensionImpulse * 0.3 + Math.sin(elapsed * 1.4) * 0.035,
                    13 + cameraLag
                );
                camera.position.lerpVectors(camera.position, camDesired, Math.min(1, dt * 4.2));
                camera.lookAt(player.position.x * 0.5 + vx * 0.22 + curveAhead * 0.22, 0.5 + roadElev + camLift * 0.9, -12);
                camera.rotateZ(-curveAhead * 0.0016 - bodyRoll * 0.1);
                camera.rotateY(curveAhead * 0.0009 - steerAngle * 0.16);
                camera.rotateX(bodyPitch * 0.05 + roadSlope * 0.2);
            }
            if (powerShake > 0.0002) {
                var shakeSpeed = 55 + revLevel * 22;
                camera.position.x += Math.sin(elapsed * shakeSpeed) * powerShake;
                camera.position.y += Math.cos(elapsed * shakeSpeed * 1.17) * powerShake * 0.7;
                camera.position.z += Math.sin(elapsed * shakeSpeed * 0.83) * powerShake * 0.35;
                camera.rotateZ(Math.sin(elapsed * shakeSpeed * 0.91) * powerShake * 0.035);
                camera.rotateX(Math.cos(elapsed * shakeSpeed * 1.07) * powerShake * 0.02);
            }
            cullT -= dt;
            if (cullT <= 0) {
                cullT = 1 / 20;
                gpuCullPass();
            }
            if (fpWheel) {
                fpWheel.visible = cameraMode === 3 && !ragdollActive;
                fpWheel.rotation.z = -steerAngle * 2.3;
            }
            if (driverRagdoll) driverRagdoll.visible = false;
            if (sunLight && sunLight.target) {
                sunLight.position.set(player.position.x + 18, 28, player.position.z + 12);
                sunLight.target.position.set(player.position.x, 0, player.position.z - 10);
                sunLight.target.updateMatrixWorld();
            }
            var gearText;
            if (!engineOn) {
                gearText = 'OFF';
            } else if (gearMode === 'P' || gearMode === 'R' || gearMode === 'N') {
                gearText = gearMode;
            } else {
                gearText = (speed < 0.15 ? 1 : currentGear) + '/8';
            }
            var statusParts = [];
            if (giftMode) statusParts.push('GIFT RUN · ' + giftsDelivered + '/' + GIFT_TARGET + ' · ' + Math.max(0, Math.ceil(giftTimer)) + 's');
            if (fsdActive) statusParts.push('FSD');
            if (!engineOn) statusParts.push('HOLD W TO START');
            if (nitroActive) statusParts.push(nitroShiftT > 0 ? 'NITRO SHIFT' : 'NOS');
            if (driftIntent) statusParts.push('DRIFT');
            if (freeRevNow && revLevel > 0.12) statusParts.push('REV');
            if (playerY > 0.4 && !(isSleigh && flyTime > 0)) statusParts.push('JUMP');
            if (terrainAirborne) statusParts.push('AIRBORNE');
            if (rayTraceEnabled) statusParts.push('RT');
            if (isSleigh) statusParts.push(flyTime > 0 ? 'FLYING ' + flyTime.toFixed(1) + 's' : (flyCooldown > 0 ? 'FLY CD ' + Math.ceil(flyCooldown) + 's' : 'FLY READY [SPACE]'));
            if (exitHintText) statusParts.push(exitHintText);
            var status = statusParts.join(' · ');
            var hudValue = giftMode ? (giftScore + Math.round(distance * 0.2)) : (distance + checkpointsPassed * CHECKPOINT_BONUS + driftScore);
            gaugeT -= dt;
            if (gaugeT <= 0) {
                gaugeT = lowPowerDevice ? 1 / 15 : 1 / 20;
                var gaugeGearIndex = engineOn ? Math.max(0, currentGear - 1) : 0;
                var gaugeLower = gaugeGearIndex === 0 ? 0 : GEAR_FRACTIONS[gaugeGearIndex - 1];
                var gaugeUpper = gaugeGearIndex < GEAR_FRACTIONS.length ? GEAR_FRACTIONS[gaugeGearIndex] : 1;
                var gaugeWithin = Math.min(1, Math.max(0, (Math.min(1, Math.abs(speed) / perf.topSpeed) - gaugeLower) / Math.max(0.01, gaugeUpper - gaugeLower)));
                var gaugeRpm = engineOn
                    ? ((gearMode === 'N' || gearMode === 'P') ? 900 + revLevel * 6800 : 800 + gaugeWithin * 6300 + gaugeGearIndex * 180)
                    : 0;
                updateRacerGauge(gaugeRpm, speed, gearText, status, hudValue, coinsCollected);
            }
            if (racerBannerT > 0) {
                racerBannerT -= dt;
                if (racerBannerT <= 0) {
                    var bannerEl = document.getElementById('g3dBanner');
                    if (bannerEl) bannerEl.classList.remove('is-active');
                }
            }
            hudT -= dt;
            if (hudT <= 0) {
                hudT = 0.1;
                setHud(hudValue, status, gearText);
            }
            updateRaceHud();
            updateFsdVisual();
            updateAudio();
        }

        function teleportRacer(targetDistance, targetX) {
            distance = Math.max(0, Number(targetDistance) || 0);
            nextCheckpointDistance = (Math.floor(distance / CHECKPOINT_SPACING) + 1) * CHECKPOINT_SPACING;
            var tx = Math.max(-maxX, Math.min(maxX, Number(targetX) || 0));
            player.position.x = tx;
            steerX = tx;
            playerY = 0;
            vy = 0;
            speed = Math.max(speed, 35);
            for (var ti = traffic.length - 1; ti >= 0; ti--) {
                var tc = traffic[ti];
                if (Math.abs(tc.position.z - player.position.z) < 55) {
                    scene.remove(tc);
                    disposeObject(tc);
                    traffic.splice(ti, 1);
                }
            }
        }

        function setGarageMode(on) {
            garageMode = !!on;
            if (garageMode) {
                trackCoins.forEach(function (c) { c.visible = false; });
                checkpointGates.forEach(function (g) { g.visible = false; });
                jumpRamps.forEach(function (r) { r.visible = false; });
                rampFeatures.forEach(function (f) { f.group.visible = false; });
            }
        }

        camera.position.set(0, 5.3, 13);
        camera.lookAt(0, 0.5, -12);
        var camDesired = new THREE.Vector3();
        var shadowHelper = null;
        if (sunLight && sunLight.shadow) {
            shadowHelper = new THREE.CameraHelper(sunLight.shadow.camera);
            shadowHelper.visible = false;
            scene.add(shadowHelper);
        }
        var crashFlash = document.getElementById('g3dCrashFlash');
        if (crashFlash) crashFlash.classList.remove('is-active');
        if (giftMode) racerBanner('GIFT RUN');
        initAudio();
        updateRaceHud();
        updateRaceModeHud();
        setRayTrace(true, true);
        return {
            over: false,
            update: update,
            getCoins: function () { return coinsCollected; },
            teleport: teleportRacer,
            setGarage: setGarageMode,
            setGear: function (mode) {
                if (mode === 'P' || mode === 'R' || mode === 'N' || mode === 'D') {
                    gearMode = mode;
                    input.gearUp = false;
                    input.gearDown = false;
                }
            },
            toggleFsd: function () { input.fsdToggle = true; },
            toggleRayTrace: function () { setRayTrace(!rayTraceEnabled); },
            setTerrain: applyTerrain,
            setElevation: applyElevation,
            setRemotes: setRemoteRacers,
            setLocalName: setLocalRacerName,
            getState: function () {
                return {
                    x: player.position.x,
                    distance: distance,
                    speed: speed,
                    gear: gearMode === 'D' ? (speed < 0.15 ? 1 : currentGear) : gearMode,
                    checkpoints: checkpointsPassed,
                    driftScore: Math.round(driftScore),
                    airborne: playerY > 0.2,
                    playerY: playerY,
                    flyTime: flyTime,
                    flyCooldown: flyCooldown,
                    nitro: Math.round(nitro),
                    engineOn: engineOn,
                    coins: coinsCollected,
                    fsd: fsdActive,
                    fsdLane: fsdLane,
                    fsdEmergency: fsdEmergency,
                    fsdSwerve: fsdSwerveT > 0,
                    signal: fsdSignalSide,
                    fsdChange: fsdChangeP < 1 ? fsdChangeP : 1,
                    fsdRampLane: fsdRampLane,
                    fsdTarget: FSD_MAX_KMH,
                    fsdUnit: 'kmh',
                    suspension: player.userData.bodyGroup ? player.userData.bodyGroup.position.y : 0,
                    wheelTravel: (player.userData.suspensionPivots || []).reduce(function (maxTravel, pv) {
                        return Math.max(maxTravel, Math.abs(pv.userData.travel || 0));
                    }, 0),
                    bodyMeshes: player.userData.bodyGroup ? player.userData.bodyGroup.children.length : 0,
                    bodyRoll: player.userData.bodyGroup ? player.userData.bodyGroup.rotation.z : 0,
                    bodyPitch: player.userData.bodyGroup ? player.userData.bodyGroup.rotation.x : 0,
                    fov: camera.fov,
                    cameraZ: camera.position.z,
                    audioSamples: !!(windLowLoop && windHighLoop && engineLowLoop && engineHighLoop),
                    gearAudio: !!gearSelectBuffer,
                    audioState: audioCtx ? audioCtx.state : 'none',
                    rampPhysics: rampPhysicsActive,
                    revLevel: revLevel,
                    brakeLock: brakeLock,
                    absActive: absActive,
                    smokePuffs: driftPuffs.reduce(function (n, p) { return n + (p.life > 0 ? 1 : 0); }, 0),
                    crashing: crashActive
                };
            },
            captureFrame: function () {
                if (!renderer) return null;
                var src = renderer.domElement;
                if (!src || !src.width || !src.height) return null;
                var canvas = document.createElement('canvas');
                canvas.width = 320; canvas.height = 180;
                var ctx2 = canvas.getContext('2d');
                if (!ctx2) return null;
                try { ctx2.drawImage(src, 0, 0, 320, 180); return canvas.toDataURL('image/jpeg', 0.68); } catch (e) { return null; }
            },
            isCinematic: function () { return crashActive; },
            toggleShadowHelper: function (on) {
                if (shadowHelper) shadowHelper.visible = on == null ? !shadowHelper.visible : !!on;
            },
            renderCameras: function () {
                var hide = document.getElementById('g3dRemoteCams');
                if (!renderer || !scene || garageMode || paused || isMobileDevice) {
                    if (hide) hide.style.display = 'none';
                    return;
                }
                var ids = Object.keys(remoteCars);
                var totalPeople = ids.length + 1;
                var host = document.getElementById('g3dRemoteCams');
                // Chase-cam windows only when the lobby has fewer than six people.
                if (totalPeople >= 6 || !ids.length || (lastFps && lastFps < 42)) {
                    if (host) host.style.display = 'none';
                    return;
                }
                var nowCam = elapsed;
                if (remoteCamLastTime >= 0 && nowCam - remoteCamLastTime < 0.14) return;
                remoteCamLastTime = nowCam;
                var compact = (global.innerWidth || 1000) < 640;
                var maxCams = compact ? 1 : 2;
                var camW = compact ? 96 : 142;
                var camH = compact ? 58 : 86;
                var gap = compact ? 6 : 8;
                var topPx = compact ? 96 : 112;
                var rightPx = compact ? 12 : 18;
                var vw = renderer.domElement.clientWidth || 1;
                var vh = renderer.domElement.clientHeight || 1;
                var shown = [];
                for (var ri = 0; ri < ids.length && shown.length < maxCams; ri++) {
                    var entry = remoteCars[ids[ri]];
                    if (!entry || !entry.car || !entry.car.visible) continue;
                    shown.push(entry);
                }
                if (!shown.length) {
                    if (host) host.style.display = 'none';
                    return;
                }
                if (host) {
                    host.style.display = 'flex';
                    host.style.width = camW + 'px';
                    host.style.top = topPx + 'px';
                    host.style.right = rightPx + 'px';
                    var labelKey = shown.map(function (entry) { return entry.id + '|' + camH; }).join(',');
                    if (host.userData && host.userData.labelKey === labelKey) {
                        // labels are already up to date
                    } else {
                        host.userData = host.userData || {};
                        host.userData.labelKey = labelKey;
                        host.innerHTML = shown.map(function (entry) {
                            var name = entry.state && entry.state.name ? String(entry.state.name).slice(0, 16) : 'Racer';
                            return '<div class="game3d-remote-cam-label" style="height:' + camH + 'px;"><span>' + escapeCams(name) + '</span></div>';
                        }).join('');
                    }
                }
                var savedViewport = renderer.getViewport(new THREE.Vector4());
                renderer.setScissorTest(true);
                for (var si = 0; si < shown.length; si++) {
                    var car = shown[si].car;
                    var x = vw - rightPx - camW;
                    var y = vh - topPx - camH - si * (camH + gap);
                    var camKey = 'cam' + si;
                    if (!remoteCamCache[camKey]) remoteCamCache[camKey] = new THREE.PerspectiveCamera(60, camW / camH, 0.1, 220);
                    var tempCam = remoteCamCache[camKey];
                    tempCam.aspect = camW / camH;
                    tempCam.updateProjectionMatrix();
                    tempCam.position.set(car.position.x, 2.7, car.position.z + 7.6);
                    tempCam.lookAt(car.position.x, 0.7, car.position.z - 7);
                    renderer.setViewport(x, y, camW, camH);
                    renderer.setScissor(x, y, camW, camH);
                    renderer.render(scene, tempCam);
                }
                renderer.setScissorTest(false);
                renderer.setViewport(savedViewport);
                renderer.setScissor(savedViewport);
            },
            getMultiplayerInfo: function () {
                var names = [];
                for (var id in remoteCars) names.push(remoteCars[id].state.name || '');
                return { localName: localNameText, remotes: names };
            }
        };
    }

    /* ---------------- Tunnel Rush ---------------- */
    function createTunnel(ctx) {
        var scene = ctx.scene, camera = ctx.camera;
        // Wide-open visibility: light fog and a wide FOV so rings/gaps are readable.
        scene.fog = new THREE.FogExp2(0x05010f, 0.010);
        camera.position.set(0, 0, 0);
        camera.fov = 80;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, -20);

        scene.add(new THREE.AmbientLight(0x9090ff, 1.3));
        var lp = new THREE.PointLight(0xff2fd0, 3, 90); lp.position.set(0, 0, -6); scene.add(lp);
        var lp2 = new THREE.PointLight(0x2ff6ff, 2.5, 90); lp2.position.set(0, 0, -34); scene.add(lp2);

        var tunnelStars = [];
        for (var ts = 0; ts < 420; ts++) tunnelStars.push((Math.random() - 0.5) * 90, (Math.random() - 0.5) * 54, -30 - Math.random() * 220);
        var tunnelStarGeo = new THREE.BufferGeometry();
        tunnelStarGeo.setAttribute('position', new THREE.Float32BufferAttribute(tunnelStars, 3));
        scene.add(new THREE.Points(tunnelStarGeo, new THREE.PointsMaterial({ color: 0xbfe8ff, size: 0.45, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })));
        var tunnelStars2 = [];
        for (var ts2 = 0; ts2 < 120; ts2++) tunnelStars2.push((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 36, -40 - Math.random() * 160);
        var tunnelStarGeo2 = new THREE.BufferGeometry();
        tunnelStarGeo2.setAttribute('position', new THREE.Float32BufferAttribute(tunnelStars2, 3));
        scene.add(new THREE.Points(tunnelStarGeo2, new THREE.PointsMaterial({ color: 0xff6fd0, size: 0.6, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })));
        var coreMat = neon(0xff2fd0, 1.8);
        var tunnelCore = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), coreMat);
        tunnelCore.position.set(0, 0, -118);
        scene.add(tunnelCore);

        var R = 3.0, orbitR = 1.9;
        var ringMat = neon(0x2ff6ff, 1.5);
        var ringRed = neon(0xffb347, 1.5);
        var ringGreen = neon(0x9b5cff, 1.5);
        var rings = [];
        var RING_COUNT = isMobileDevice ? 24 : 32, RING_SPACING = 5;
        for (var i = 0; i < RING_COUNT; i++) {
            var useMat = HOLIDAY ? (i % 2 ? ringRed : ringGreen) : ringMat;
            var ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.06, 6, 48), useMat);
            ring.position.z = -(i + 1) * RING_SPACING;
            scene.add(ring); rings.push(ring);
        }

        var stripMat = neon(0x9b5cff, 0.8);
        for (var k = 0; k < 8; k++) {
            var a = k / 8 * Math.PI * 2;
            var strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 170), stripMat);
            strip.position.set(Math.cos(a) * R, Math.sin(a) * R, -85);
            strip.rotation.z = a;
            scene.add(strip);
        }

        var speedLineCount = isMobileDevice ? 60 : 120;
        var speedLinePos = new Float32Array(speedLineCount * 3);
        var speedLineSpeeds = new Float32Array(speedLineCount);
        for (var sl = 0; sl < speedLineCount; sl++) {
            var sa = Math.random() * Math.PI * 2;
            var sr = 0.6 + Math.random() * 2.6;
            speedLinePos[sl*3] = Math.cos(sa) * sr;
            speedLinePos[sl*3+1] = Math.sin(sa) * sr;
            speedLinePos[sl*3+2] = -Math.random() * 80;
            speedLineSpeeds[sl] = 0.8 + Math.random() * 0.6;
        }
        var speedLineGeo = new THREE.BufferGeometry();
        speedLineGeo.setAttribute('position', new THREE.BufferAttribute(speedLinePos, 3));
        var speedLines = new THREE.Points(speedLineGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.08, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
        scene.add(speedLines);

        var trailCount = 28;
        var trailPos = new Float32Array(trailCount * 3);
        for (var tli = 0; tli < trailCount; tli++) { trailPos[tli*3] = 0; trailPos[tli*3+1] = 0; trailPos[tli*3+2] = 10; }
        var trailGeo = new THREE.BufferGeometry();
        trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
        var trailPoints = new THREE.Points(trailGeo, new THREE.PointsMaterial({ color: 0x2ff6ff, size: 0.22, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
        scene.add(trailPoints);

        var ship = new THREE.Group();
        var hull = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.0, 4), neon(0xff2fd0, 1.4));
        hull.rotation.x = -Math.PI / 2; ship.add(hull);
        var flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.65, 6), new THREE.MeshBasicMaterial({ color: 0x2ff6ff, transparent: true, opacity: 0.9 }));
        flame.rotation.x = Math.PI / 2; flame.position.z = 0.75; ship.add(flame);
        ship.position.set(orbitR, 0, -3);
        scene.add(ship);

        var obstacles = [];
        var tunnelOrbs = [];
        var SEG_N = 24, GAP_HALF = 0.9; // ~103 degree opening
        var obstacleMat = neon(0xff2fd0, 1.2);

        function spawnTunnelOrb(kind) {
            var color = kind === 'shield' ? 0x54ff9f : 0xffd166;
            var mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(kind === 'shield' ? 0.38 : 0.28, 0), neon(color, 2.0));
            var a = Math.random() * Math.PI * 2;
            mesh.position.set(Math.cos(a) * orbitR, Math.sin(a) * orbitR, -78 - Math.random() * 30);
            scene.add(mesh);
            tunnelOrbs.push({ mesh: mesh, angle: a, kind: kind || 'orb' });
        }

        function spawnObstacle() {
            var gapCenter = Math.random() * Math.PI * 2;
            var grp = new THREE.Group();
            for (var i = 0; i < SEG_N; i++) {
                var a = i / SEG_N * Math.PI * 2;
                var d = Math.atan2(Math.sin(a - gapCenter), Math.cos(a - gapCenter));
                if (Math.abs(d) < GAP_HALF) continue;
                var block = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.1), obstacleMat);
                block.position.set(Math.cos(a) * orbitR, Math.sin(a) * orbitR, 0);
                block.rotation.z = a;
                grp.add(block);
            }
            grp.position.z = -70;
            grp.userData.gapCenter = gapCenter;
            grp.userData.checked = false;
            scene.add(grp); obstacles.push(grp);
        }
        // NOTE: only one gate at a time. Two gates spawned at the same z had
        // different gaps, so their blocks combined into a solid ring.
        spawnObstacle();

        var angle = 0, elapsed = 0, speed = 20, spawnT = 0, orbT = 0, score = 0, combo = 1, shieldHits = 0, gatesPassed = 0, shakeAmt = 0;

        function update(dt) {
            elapsed += dt;
            speed = Math.min(20 + elapsed * 0.7, 62);
            // speed lines
            for (var sli = 0; sli < speedLineCount; sli++) {
                speedLinePos[sli*3+2] += speed * dt * speedLineSpeeds[sli];
                if (speedLinePos[sli*3+2] > 10) {
                    var sa = Math.random() * Math.PI * 2;
                    var sr = 0.6 + Math.random() * 2.6;
                    speedLinePos[sli*3] = Math.cos(sa) * sr;
                    speedLinePos[sli*3+1] = Math.sin(sa) * sr;
                    speedLinePos[sli*3+2] = -70 - Math.random() * 30;
                }
            }
            speedLineGeo.attributes.position.needsUpdate = true;
            speedLines.material.opacity = Math.min(0.85, 0.35 + speed / 90);
            // shake decay
            shakeAmt = Math.max(0, shakeAmt - dt * 2.5);
            spawnT += dt;
            if (spawnT > Math.max(1.4, 2.6 - elapsed * 0.02)) { spawnT = 0; spawnObstacle(); }
            orbT += dt;
            if (orbT > 1.35) { orbT = 0; spawnTunnelOrb(gatesPassed > 0 && gatesPassed % 8 === 0 ? 'shield' : 'orb'); }

            var steer = 0;
            if (input.left) steer -= 1;
            if (input.right) steer += 1;
            if (input.pointerActive) steer = input.pointerX;
            angle += steer * dt * 2.8;

            ship.position.set(Math.cos(angle) * orbitR, Math.sin(angle) * orbitR, -3);
            ship.rotation.z = angle;
            // trail
            for (var tri = trailCount - 1; tri > 0; tri--) {
                trailPos[tri*3] = trailPos[(tri-1)*3];
                trailPos[tri*3+1] = trailPos[(tri-1)*3+1];
                trailPos[tri*3+2] = trailPos[(tri-1)*3+2];
            }
            trailPos[0] = ship.position.x;
            trailPos[1] = ship.position.y;
            trailPos[2] = ship.position.z;
            trailGeo.attributes.position.needsUpdate = true;

            for (var i = 0; i < rings.length; i++) {
                rings[i].position.z += speed * dt;
                if (rings[i].position.z > 10) rings[i].position.z -= RING_COUNT * RING_SPACING;
            }

            for (var o = obstacles.length - 1; o >= 0; o--) {
                var grp = obstacles[o];
                grp.position.z += speed * dt;
                if (grp.position.z > 10) { scene.remove(grp); disposeObject(grp); obstacles.splice(o, 1); continue; }
                if (!grp.userData.checked && grp.position.z > -3.8) {
                    grp.userData.checked = true;
                    var d = Math.atan2(Math.sin(angle - grp.userData.gapCenter), Math.cos(angle - grp.userData.gapCenter));
                    if (Math.abs(d) > GAP_HALF - 0.08) {
                        if (shieldHits > 0) {
                            shieldHits--;
                            scene.remove(grp); disposeObject(grp); obstacles.splice(o, 1);
                            combo = 1;
                            shakeAmt = Math.max(shakeAmt, 0.2);
                            tone(480, 0.18, 'sine', 0.05, 200);
                            continue;
                        }
                        shakeAmt = 0.6;
                        endGame(Math.round(score + elapsed * 5));
                        return;
                    }
                    // Clean gate pass.
                    gatesPassed++;
                    shakeAmt = Math.max(shakeAmt, 0.08);
                    var nearMiss = Math.abs(Math.abs(d) - GAP_HALF) < 0.18;
                    combo = Math.min(6, combo + (nearMiss ? 0.7 : 0.35));
                    score += (nearMiss ? 180 : 100) * combo;
                    if (nearMiss) { tone(760, 0.06, 'square', 0.03, 980); shakeAmt = Math.max(shakeAmt, 0.15); }
                }
            }

            for (var oi = tunnelOrbs.length - 1; oi >= 0; oi--) {
                var orb = tunnelOrbs[oi];
                orb.mesh.position.z += speed * dt;
                orb.mesh.rotation.y += dt * 2;
                orb.mesh.rotation.x += dt * 1.4;
                if (orb.mesh.position.z > 10) { scene.remove(orb.mesh); disposeObject(orb.mesh); tunnelOrbs.splice(oi, 1); continue; }
                var oa = Math.atan2(Math.sin(angle - orb.angle), Math.cos(angle - orb.angle));
                if (Math.abs(oa) < 0.34 && orb.mesh.position.z > -4.5) {
                    if (orb.kind === 'shield') { shieldHits = Math.min(2, shieldHits + 1); tone(660, 0.14, 'sine', 0.05, 990); shakeAmt = Math.max(shakeAmt, 0.1); }
                    else { score += 120 * combo; combo = Math.min(6, combo + 0.15); tone(880, 0.07, 'square', 0.03, 1200); }
                    scene.remove(orb.mesh); disposeObject(orb.mesh); tunnelOrbs.splice(oi, 1);
                }
            }
            if (shakeAmt > 0.001) {
                camera.position.x = (Math.random() - 0.5) * shakeAmt;
                camera.position.y = (Math.random() - 0.5) * shakeAmt;
                camera.rotation.z = (Math.random() - 0.5) * shakeAmt * 0.4;
            } else {
                camera.position.x = 0; camera.position.y = 0; camera.rotation.z = 0;
            }
            try { tunnelCore.rotation.y += dt * 0.8; tunnelCore.rotation.x += dt * 0.3; } catch (e) {}
            setHud(Math.round(score), 'TUNNEL · ' + speedText(speed) + ' · x' + combo.toFixed(1) + (shieldHits ? ' · SHIELD ' + shieldHits : ''));
        }

        return { over: false, update: update, getScore: function () { return Math.round(score + elapsed * 5); } };
    }

    /* ---------------- Cube Stack ---------------- */
    function createStack(ctx) {
        var scene = ctx.scene, camera = ctx.camera;
        scene.fog = new THREE.FogExp2(0x07030f, 0.02);
        camera.position.set(7, 7, 11);

        scene.add(new THREE.AmbientLight(0x8a8aff, 1.2));
        var sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(6, 14, 8); scene.add(sun);
        var pk = new THREE.PointLight(0xff2fd0, 2.5, 40); pk.position.set(-6, 6, 6); scene.add(pk);
        var cy = new THREE.PointLight(0x2ff6ff, 2.5, 40); cy.position.set(6, 4, -6); scene.add(cy);

        var stackStars = [];
        for (var ss = 0; ss < 220; ss++) stackStars.push((Math.random() - 0.5) * 90, Math.random() * 60 - 4, -20 - Math.random() * 80);
        var stackStarGeo = new THREE.BufferGeometry();
        stackStarGeo.setAttribute('position', new THREE.Float32BufferAttribute(stackStars, 3));
        scene.add(new THREE.Points(stackStarGeo, new THREE.PointsMaterial({ color: 0xa9b8ff, size: 0.4, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })));
        var podium = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.8, 0.5, 24), new THREE.MeshStandardMaterial({ color: 0x1b1630, metalness: 0.4, roughness: 0.4, emissive: 0x2ff6ff, emissiveIntensity: 0.12 }));
        podium.position.y = -0.28; scene.add(podium);

        var SIZE = 3.4, H = 0.55;
        var towerY = 0, width = SIZE, placed = 0;
        var prev = { x: 0, w: SIZE };

        var holidayBlocks = [0xffb347, 0x9b5cff, 0x2ff6ff, 0xff6fd0, 0xffe6a8];
        function makeBox(w, x, y, color, emissive) {
            var geo = new THREE.BoxGeometry(w, H, SIZE);
            var hue = ((y * 0.07) % 1 + 1) % 1;
            var col = color != null ? color
                : (HOLIDAY ? holidayBlocks[Math.abs(Math.floor(y * 2.7)) % holidayBlocks.length]
                    : new THREE.Color().setHSL(hue, 0.72, 0.55).getHex());
            var em = emissive != null ? emissive : col;
            var mat = new THREE.MeshStandardMaterial({ color: col, metalness: 0.35, roughness: 0.32, emissive: em, emissiveIntensity: 0.55 });
            var m = new THREE.Mesh(geo, mat);
            m.position.set(x, y, 0); scene.add(m); return m;
        }

        makeBox(SIZE, 0, H / 2);
        towerY = H;
        prev = { x: 0, w: SIZE };

        var moving = makeBox(SIZE, 0, towerY + H / 2, HOLIDAY ? 0xffd166 : 0x2ff6ff, HOLIDAY ? 0xffd166 : 0x2ff6ff);
        moving.material.emissiveIntensity = 1.1;

        var t = 0, speed = 1.5, score = 0, combo = 1, perfectCount = 0, stackParticles = [];

        function stackBurst(x, y, color) {
            for (var bi = 0; bi < 10; bi++) {
                var p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: color }));
                p.position.set(x, y, 0);
                scene.add(p);
                stackParticles.push({
                    mesh: p,
                    vx: (Math.random() - 0.5) * 5,
                    vy: 2 + Math.random() * 4,
                    vz: (Math.random() - 0.5) * 3,
                    life: 0.6
                });
            }
        }

        function update(dt) {
            t += dt;
            var range = SIZE * 0.95;
            var raw = (t * speed) % (range * 2);
            var x = (raw < range ? raw : range * 2 - raw) - range;
            moving.position.x = x;

            if (input.tapQueued) {
                input.tapQueued = false;
                var left = Math.max(prev.x - prev.w / 2, x - width / 2);
                var right = Math.min(prev.x + prev.w / 2, x + width / 2);
                var overlap = right - left;
                if (overlap <= 0.08) { endGame(Math.round(score)); return; }
                var nw = overlap, nx = (left + right) / 2;
                var perfect = Math.abs(x - prev.x) < 0.1 && overlap > width - 0.2;
                var golden = (placed + 1) % 5 === 0;
                moving.geometry.dispose();
                moving.geometry = new THREE.BoxGeometry(nw, H, SIZE);
                moving.position.set(nx, towerY + H / 2, 0);
                moving.material.color.set(perfect ? 0xffd166 : golden ? 0xffb020 : 0x9b5cff);
                moving.material.emissive.set(perfect ? 0xffd166 : golden ? 0xffb020 : 0x9b5cff);
                moving.material.emissiveIntensity = perfect ? 1.5 : 0.7;

                if (perfect) {
                    combo = Math.min(6, combo + 1);
                    perfectCount++;
                    score += 220 * combo;
                    nw = Math.min(SIZE, nw + 0.18);
                    width = nw;
                    tone(1040, 0.1, 'square', 0.045, 1400);
                } else {
                    combo = 1;
                    score += 90;
                }
                if (golden) {
                    score += 260;
                    nw = Math.min(SIZE, nw + 0.32);
                    width = nw;
                    tone(660, 0.16, 'triangle', 0.05, 990);
                }
                moving.geometry.dispose();
                moving.geometry = new THREE.BoxGeometry(nw, H, SIZE);
                stackBurst(nx, towerY + H / 2, perfect ? 0xffd166 : golden ? 0xffb020 : 0x9b5cff);

                placed++;
                towerY += H;
                prev = { x: nx, w: nw };

                if (nw < 0.32) { endGame(Math.round(score)); return; }
                moving = makeBox(nw, 0, towerY + H / 2, 0x2ff6ff, 0x2ff6ff);
                moving.material.emissiveIntensity = 1.1;
                if ((placed + 1) % 5 === 0) { moving.material.color.set(0xffb020); moving.material.emissive.set(0xffb020); }
                speed = Math.min(1.5 + placed * 0.11, 4.2);
            }

            for (var pi = stackParticles.length - 1; pi >= 0; pi--) {
                var sp = stackParticles[pi];
                sp.life -= dt;
                sp.vy -= 9 * dt;
                sp.mesh.position.x += sp.vx * dt;
                sp.mesh.position.y += sp.vy * dt;
                sp.mesh.position.z += sp.vz * dt;
                sp.mesh.scale.setScalar(Math.max(0.05, sp.life / 0.6));
                if (sp.life <= 0) { scene.remove(sp.mesh); disposeObject(sp.mesh); stackParticles.splice(pi, 1); }
            }
            var camY = towerY + 6.5;
            camera.position.y += (camY - camera.position.y) * Math.min(1, dt * 3);
            camera.lookAt(Math.sin(t * 0.7) * 0.12, towerY + 0.3, 0);
            setHud(Math.round(score), 'HEIGHT ' + placed + ' · PERFECT ' + perfectCount + ' · x' + combo);
        }

        return { over: false, update: update, getScore: function () { return Math.round(score); } };
    }

    /* ---------------- Beach City (free-roam) ---------------- */
    function createCity(ctx) {
        var scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer;
        if (renderer) renderer.shadowMap.enabled = false;
        var cosmetics = (ctx.options && ctx.options.cosmetics) || {};
        var carColor = cosmetics.paint != null ? cosmetics.paint : 0xef476f;
        var cityPerf = cosmetics.performance || {};
        var cityTop = Math.max(70, 192 * (cityPerf.topSpeed || 1));
        var cityAccel = Math.max(9, 24 * (cityPerf.accel || 1));
        if (renderer) renderer.toneMappingExposure = 1.14;

        scene.background = new THREE.Color(0x9ed2ee);
        scene.fog = new THREE.Fog(0xd8e9f3, 180, 520);

        // Daylight setup for the city (the highway scene has its own lights).
        scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x8a7f66, 1.35));
        scene.add(new THREE.AmbientLight(0xffffff, 0.45));
        var citySun = new THREE.DirectionalLight(0xfff1d0, 2.2);
        citySun.position.set(90, 140, 70);
        scene.add(citySun);
        var cityFill = new THREE.DirectionalLight(0x9fc8ff, 0.65);
        cityFill.position.set(-80, 60, -90);
        scene.add(cityFill);

        function standard(color, options) {
            return new THREE.MeshStandardMaterial(Object.assign({
                color: color, roughness: 0.62, metalness: 0.08
            }, options || {}));
        }
        function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
        function cylinder(top, bottom, height, seg, mat) {
            return new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, seg || 10), mat);
        }
        function canvasTexture(w, h, draw, rx, ry) {
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            draw(c.getContext('2d'), w, h);
            var t = new THREE.CanvasTexture(c);
            if (rx || ry) {
                t.wrapS = THREE.RepeatWrapping;
                t.wrapT = THREE.RepeatWrapping;
                t.repeat.set(rx || 1, ry || 1);
            }
            return t;
        }

        var GRID = 5, BLOCK = 60, ROAD = 16;
        var half = (GRID - 1) * BLOCK / 2;
        var BOUND = half + ROAD / 2 + 8;
        var roadCoords = [];
        for (var gi = 0; gi < GRID; gi++) roadCoords.push((gi - (GRID - 1) / 2) * BLOCK);

        // Ground.
        var ground = new THREE.Mesh(new THREE.PlaneGeometry(BOUND * 2 + 160, BOUND * 2 + 160), standard(0x93a184, { roughness: 0.95 }));
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.02;
        ground.receiveShadow = true;
        scene.add(ground);

        // Road texture with lane dashes.
        function roadTexture(vertical) {
            return canvasTexture(64, 256, function (g, w, h) {
                g.fillStyle = '#2b3038';
                g.fillRect(0, 0, w, h);
                g.fillStyle = 'rgba(255,255,255,0.16)';
                g.fillRect(3, 0, 2, h);
                g.fillRect(w - 5, 0, 2, h);
                g.fillStyle = 'rgba(255,214,90,0.72)';
                for (var y = 0; y < h; y += 32) g.fillRect(w / 2 - 1.5, y, 3, 18);
            }, vertical ? 1 : 46, vertical ? 46 : 1);
        }
        var roadMatZ = new THREE.MeshStandardMaterial({ map: roadTexture(true), roughness: 0.94 });
        var roadMatX = new THREE.MeshStandardMaterial({ map: roadTexture(false), roughness: 0.94 });
        var roadLen = BOUND * 2 + ROAD * 2;
        for (var ri = 0; ri < roadCoords.length; ri++) {
            var rc = roadCoords[ri];
            var rz = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, roadLen), roadMatZ);
            rz.rotation.x = -Math.PI / 2;
            rz.position.set(rc, 0.02, 0);
            rz.receiveShadow = true;
            scene.add(rz);
            var rx = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, ROAD), roadMatX);
            rx.rotation.x = -Math.PI / 2;
            rx.position.set(0, 0.025, rc);
            rx.receiveShadow = true;
            scene.add(rx);
        }

        // Sidewalks.
        var walkMat = standard(0xc3c4b8, { roughness: 0.9 });
        for (var wi = 0; wi < roadCoords.length; wi++) {
            var wc = roadCoords[wi];
            [-1, 1].forEach(function (side) {
                var sw = box(3, 0.18, roadLen, walkMat);
                sw.position.set(wc + side * (ROAD / 2 + 1.5), 0.09, 0);
                sw.receiveShadow = true;
                scene.add(sw);
                var sw2 = box(roadLen, 0.18, 3, walkMat);
                sw2.position.set(0, 0.09, wc + side * (ROAD / 2 + 1.5));
                sw2.receiveShadow = true;
                scene.add(sw2);
            });
        }

        // Crosswalk stripes at intersections.
        var stripeMat = new THREE.MeshBasicMaterial({ color: 0xf2f2ea, transparent: true, opacity: 0.72 });
        for (var xi = 0; xi < roadCoords.length; xi++) {
            for (var zi = 0; zi < roadCoords.length; zi++) {
                var xx = roadCoords[xi], zz = roadCoords[zi];
                for (var si = 0; si < 2; si++) {
                    var off = -ROAD / 2 + 3 + si * 6.4;
                    var s1 = box(ROAD - 2, 0.02, 0.9, stripeMat);
                    s1.position.set(xx, 0.045, zz + off);
                    scene.add(s1);
                    var s2 = box(0.9, 0.02, ROAD - 2, stripeMat);
                    s2.position.set(xx + off, 0.045, zz);
                    scene.add(s2);
                }
            }
        }

        // Facade textures.
        function facadeTexture(base, warm) {
            return canvasTexture(64, 128, function (g, w, h) {
                g.fillStyle = base;
                g.fillRect(0, 0, w, h);
                for (var y = 8; y < h - 6; y += 16) {
                    for (var x = 7; x < w - 6; x += 14) {
                        var lit = Math.random() < 0.5;
                        g.fillStyle = lit ? (Math.random() < 0.5 ? warm : '#ffe9b0') : 'rgba(22,38,52,0.9)';
                        g.fillRect(x, y, 8, 9);
                    }
                }
            }, 2, 2);
        }
        var facades = [
            standard(0xffffff, { map: facadeTexture('#38424e', '#8fd4ff') }),
            standard(0xffffff, { map: facadeTexture('#4a3f3a', '#ffd08a') }),
            standard(0xffffff, { map: facadeTexture('#33463f', '#9dffd1') }),
            standard(0xffffff, { map: facadeTexture('#45404f', '#d6b7ff') })
        ];

        var buildings = [];
        var props = new THREE.Group();
        scene.add(props);
        var treeTrunkMat = standard(0x6b4a32);
        var treeLeafMat = standard(0x3f7d46);
        var glassMat = standard(0x11212b, { metalness: 0.6, roughness: 0.12, transparent: true, opacity: 0.9 });

        function addTree(x, z, scale) {
            var tr = new THREE.Group();
            var trunk = cylinder(0.18 * scale, 0.24 * scale, 1.9 * scale, 7, treeTrunkMat);
            trunk.position.y = 0.95 * scale;
            tr.add(trunk);
            var leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 * scale, 0), treeLeafMat);
            leaves.position.y = 2.35 * scale;
            tr.add(leaves);
            tr.position.set(x, 0, z);
            props.add(tr);
        }

        // City blocks and buildings.
        for (var bi = 0; bi < GRID - 1; bi++) {
            for (var bj = 0; bj < GRID - 1; bj++) {
                var x0 = roadCoords[bi] + ROAD / 2 + 2;
                var x1 = roadCoords[bi + 1] - ROAD / 2 - 2;
                var z0 = roadCoords[bj] + ROAD / 2 + 2;
                var z1 = roadCoords[bj + 1] - ROAD / 2 - 2;
                var isPark = Math.random() < 0.13;
                if (isPark) {
                    var park = box(x1 - x0 - 1, 0.04, z1 - z0 - 1, standard(0x6f9a5f, { roughness: 1 }));
                    park.position.set((x0 + x1) / 2, 0.04, (z0 + z1) / 2);
                    props.add(park);
                    for (var pt = 0; pt < 5; pt++) {
                        addTree(x0 + 3 + Math.random() * (x1 - x0 - 6), z0 + 3 + Math.random() * (z1 - z0 - 6), 0.8 + Math.random() * 0.5);
                    }
                    continue;
                }
                var lotW = (x1 - x0) / 2;
                var lotD = (z1 - z0) / 2;
                for (var sx = 0; sx < 2; sx++) {
                    for (var sz = 0; sz < 2; sz++) {
                        if (Math.random() < 0.14) {
                            addTree(x0 + lotW * sx + lotW / 2, z0 + lotD * sz + lotD / 2, 0.7 + Math.random() * 0.4);
                            continue;
                        }
                        var bw = Math.max(6, lotW - 4 - Math.random() * 2);
                        var bd = Math.max(6, lotD - 4 - Math.random() * 2);
                        var bh = 7 + Math.pow(Math.random(), 1.7) * 44;
                        var cx = x0 + lotW * sx + lotW / 2;
                        var cz = z0 + lotD * sz + lotD / 2;
                        var bMat = facades[Math.floor(Math.random() * facades.length)];
                        var bmesh = box(bw, bh, bd, bMat);
                        bmesh.position.set(cx, bh / 2, cz);
                        bmesh.receiveShadow = false;
                        scene.add(bmesh);
                        buildings.push({ minX: cx - bw / 2, maxX: cx + bw / 2, minZ: cz - bd / 2, maxZ: cz + bd / 2 });
                        // Rooftop unit.
                        var roof = box(bw * 0.3, 1.4, bd * 0.3, standard(0x5a6068, { metalness: 0.3 }));
                        roof.position.set(cx, bh + 0.7, cz);
                        scene.add(roof);
                    }
                }
            }
        }

        // Streetlights at alternating intersections.
        var poleMat = standard(0x3d444c, { metalness: 0.55, roughness: 0.4 });
        var lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6ad });
        for (var li = 0; li < roadCoords.length; li++) {
            for (var lj = 0; lj < roadCoords.length; lj++) {
                if ((li + lj) % 3) continue;
                var lx = roadCoords[li] + ROAD / 2 + 2.2;
                var lz = roadCoords[lj] + ROAD / 2 + 2.2;
                var pole = cylinder(0.11, 0.15, 7, 7, poleMat);
                pole.position.set(lx, 3.5, lz);
                props.add(pole);
                var arm = box(2.4, 0.14, 0.14, poleMat);
                arm.position.set(lx - 1.1, 7, lz);
                props.add(arm);
                var lamp = box(0.7, 0.16, 0.4, lampMat);
                lamp.position.set(lx - 2.2, 6.92, lz);
                props.add(lamp);
            }
        }

        // Trees along the sidewalks.
        for (var ti = 0; ti < roadCoords.length; ti++) {
            for (var tz = -half; tz <= half; tz += 40) {
                if (Math.random() < 0.36) addTree(roadCoords[ti] + ROAD / 2 + 3.4, tz + 4, 0.7 + Math.random() * 0.35);
                if (Math.random() < 0.36) addTree(roadCoords[ti] - ROAD / 2 - 3.4, tz + 12, 0.7 + Math.random() * 0.35);
            }
        }

        function buildCar(color) {
            var g = new THREE.Group();
            var bodyMat = new THREE.MeshStandardMaterial({ color: color, metalness: 0.55, roughness: 0.26, emissive: color, emissiveIntensity: 0.03 });
            var body = box(1.86, 0.52, 4.05, bodyMat);
            body.position.y = 0.62;
            body.castShadow = true;
            g.add(body);
            var cabin = box(1.5, 0.52, 1.85, glassMat);
            cabin.position.set(0, 1.08, 0.18);
            g.add(cabin);
            var hood = box(1.7, 0.16, 1.2, bodyMat);
            hood.position.set(0, 0.9, -1.28);
            g.add(hood);
            var trimMat = standard(0x1c2026, { metalness: 0.4, roughness: 0.5 });
            var bumperF = box(1.92, 0.22, 0.24, trimMat);
            bumperF.position.set(0, 0.5, -2.02);
            g.add(bumperF);
            var bumperR = box(1.92, 0.22, 0.24, trimMat);
            bumperR.position.set(0, 0.5, 2.02);
            g.add(bumperR);
            var headMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
            [-0.62, 0.62].forEach(function (hx) {
                var hl = box(0.34, 0.15, 0.08, headMat);
                hl.position.set(hx, 0.78, -2.05);
                g.add(hl);
            });
            var tailMat = new THREE.MeshBasicMaterial({ color: 0xff3b4f });
            [-0.62, 0.62].forEach(function (tx) {
                var tl = box(0.34, 0.14, 0.08, tailMat);
                tl.position.set(tx, 0.78, 2.05);
                g.add(tl);
            });
            var tireMat = standard(0x111318, { roughness: 0.95 });
            var wheels = [];
            [-0.94, 0.94].forEach(function (wx) {
                [-1.3, 1.3].forEach(function (wz) {
                    var w = cylinder(0.37, 0.37, 0.3, 12, tireMat);
                    w.rotation.z = Math.PI / 2;
                    w.position.set(wx, 0.38, wz);
                    g.add(w);
                    wheels.push(w);
                });
            });
            g.userData.wheels = wheels;
            g.userData.bodyMat = bodyMat;
            g.userData.tailMat = tailMat;
            return g;
        }

        // Parked cars along a few curbs.
        for (var pi = 0; pi < 12; pi++) {
            var pr = roadCoords[Math.floor(Math.random() * roadCoords.length)];
            var side = Math.random() < 0.5 ? -1 : 1;
            var along = (Math.random() - 0.5) * (half * 2 - 30);
            var parked = buildCar([0xffffff, 0x223344, 0xb91c1c, 0x2d6a4f, 0xd4a373, 0x6b7280][pi % 6]);
            parked.position.set(pr + side * (ROAD / 2 - 1.3), 0, along);
            parked.rotation.y = Math.PI / 2;
            scene.add(parked);
        }

        var player = buildCar(carColor);
        scene.add(player);
        var px = 0, pz = 0, heading = 0, speed = 0;
        var steerSmooth = 0, throttleSmooth = 0, brakeSmooth = 0, driven = 0, cityHudT = 0;
        var maxSpeed = cityTop;
        player.position.set(px, 0, pz);

        camera.fov = 64;
        camera.updateProjectionMatrix();
        camera.position.set(px, 4.6, pz + 10);
        camera.lookAt(px, 1.1, pz - 6);

        function blocked(x, z) {
            if (Math.abs(x) > BOUND || Math.abs(z) > BOUND) return true;
            for (var i = 0; i < buildings.length; i++) {
                var b = buildings[i];
                if (x > b.minX - 1.15 && x < b.maxX + 1.15 && z > b.minZ - 1.15 && z < b.maxZ + 1.15) return true;
            }
            return false;
        }

        function update(dt) {
            dt = Math.min(dt, 0.05);
            var throttleTarget = input.up ? 1 : 0;
            var brakeTarget = input.brake ? 1 : 0;
            throttleSmooth += (throttleTarget - throttleSmooth) * Math.min(1, dt * 5.5);
            brakeSmooth += (brakeTarget - brakeSmooth) * Math.min(1, dt * 7.5);

            var steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
            if (input.pointerActive) steerTarget = Math.max(-1, Math.min(1, input.pointerX * 1.25));
            steerSmooth += (steerTarget - steerSmooth) * Math.min(1, dt * 8);

            if (speed > 0.4) {
                var turn = 1.9 * Math.min(1, speed / 10) * (1 - 0.7 * Math.min(1, speed / Math.max(1, maxSpeed)));
                heading -= steerSmooth * turn * dt;
            }

            var nitro = !!(input.nitro && throttleSmooth > 0.2);
            var targetTop = maxSpeed * (nitro ? 1.32 : 1);
            if (throttleSmooth > 0.01) {
                speed += (cityAccel * throttleSmooth * (nitro ? 1.55 : 1) - speed * 0.045) * dt;
            } else {
                speed -= 3.2 * dt;
            }
            if (brakeSmooth > 0.01) speed -= Math.max(32, cityAccel * 1.6) * brakeSmooth * dt;
            speed = Math.max(0, Math.min(targetTop, speed));

            var dx = -Math.sin(heading) * speed * dt;
            var dz = -Math.cos(heading) * speed * dt;
            var oldX = px, oldZ = pz;
            var nx = px + dx;
            if (!blocked(nx, pz)) px = nx;
            var nz = pz + dz;
            if (!blocked(px, nz)) pz = nz;
            var moved = Math.sqrt((px - oldX) * (px - oldX) + (pz - oldZ) * (pz - oldZ));
            if (moved < speed * dt * 0.35 && speed > 4) speed *= 0.4;
            driven += moved;

            player.position.x = px;
            player.position.z = pz;
            player.rotation.y = heading;
            player.rotation.z = -steerSmooth * 0.055 * Math.min(1, speed / 20);
            player.rotation.x = 0;
            var wheels = player.userData.wheels || [];
            for (var w = 0; w < wheels.length; w++) wheels[w].rotation.x -= speed * dt * 2.4;
            if (player.userData.tailMat) player.userData.tailMat.color.setHex(brakeSmooth > 0.15 ? 0xff2438 : 0x5a1018);

            var back = 9.5 + speed * 0.07;
            var tx = px + Math.sin(heading) * back;
            var tz = pz + Math.cos(heading) * back;
            camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 5);
            camera.position.z += (tz - camera.position.z) * Math.min(1, dt * 5);
            camera.position.y += ((4.6 + speed * 0.025) - camera.position.y) * Math.min(1, dt * 4);
            camera.lookAt(px - Math.sin(heading) * 8, 1.1, pz - Math.cos(heading) * 8);
            var targetFov = 62 + Math.min(12, speed * 0.18);
            camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
            camera.updateProjectionMatrix();

            cityHudT -= dt;
            if (cityHudT <= 0) {
                cityHudT = 0.1;
                setPillText('g3dExtra', 'CITY · ' + Math.round(speed * 2.23694 / SPEED_DISPLAY_SCALE) + ' MPH');
            }
            var throttleFill = document.getElementById('g3dThrottleFill');
            if (throttleFill) throttleFill.style.height = Math.round(throttleSmooth * 100) + '%';
            var brakeFill = document.getElementById('g3dBrakeFill');
            if (brakeFill) brakeFill.style.height = Math.round(brakeSmooth * 100) + '%';
        }

        return {
            over: false,
            update: update,
            getCoins: function () { return 0; },
            getState: function () {
                return { x: px, z: pz, heading: heading, speed: speed, driven: driven, city: true };
            }
        };
    }

    /* ---------------- New Vespera 3D ----------------
       3D remake of the 2D city sandbox (docs/city.js): walk / drive /
       steal cars, taxi + delivery jobs, bank / jewelry / casino /
       armored-truck heists, wanted + police + jail, enterable
       buildings, in-game phone, economy, peds, heli, boats,
       tornado + tsunami events, saves in localStorage. */
    function createVespera3D(ctx) {
        var scene = ctx.scene, camera = ctx.camera, renderer = ctx.renderer;
        var container = ctx.container;
        if (renderer) renderer.shadowMap.enabled = false;
        scene.background = new THREE.Color(0x9ed2ee);
        scene.fog = new THREE.Fog(0xd8e9f3, 150, 420);
        scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x8a7f66, 1.3));
        scene.add(new THREE.AmbientLight(0xffffff, 0.45));
        var sun = new THREE.DirectionalLight(0xfff1d0, 2.0);
        sun.position.set(90, 140, 70);
        scene.add(sun);
        var fill = new THREE.DirectionalLight(0x9fc8ff, 0.6);
        fill.position.set(-80, 60, -90);
        scene.add(fill);

        function standard(color, options) {
            return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.62, metalness: 0.08 }, options || {}));
        }
        function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
        function cyl(rt, rb, h, seg, mat) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat); }
        function rnd(a, b) { return a + Math.random() * (b - a); }
        function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
        function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
        function dist2(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

        /* ---------- saves ---------- */
        var SAVE_KEY = 'lessfun_vespera3d_save';
        var save = { money: 500, outfit: 0, skin: 0, caseColor: '#ff4d6d', carCond: {}, totalEarned: 0, missionsDone: 0 };
        try {
            var raw = localStorage.getItem(SAVE_KEY);
            if (raw) { var parsed = JSON.parse(raw); for (var k in parsed) save[k] = parsed[k]; }
        } catch (e) {}
        var saveT = 0;
        function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

        var OUTFITS = [
            { name: 'Street Cyan', jacket: 0x5fe7ff, pants: 0x101722 },
            { name: 'Neon Pink', jacket: 0xff6f91, pants: 0x1a1424 },
            { name: 'Gold Suit', jacket: 0xffd166, pants: 0x2a2418 },
            { name: 'Shadow', jacket: 0x2b3140, pants: 0x0b0e14 },
            { name: 'Emerald', jacket: 0x7dffb0, pants: 0x101f18 },
            { name: 'Royal Purple', jacket: 0xc084fc, pants: 0x1a1424 },
            { name: 'White Cloth', jacket: 0xf5f7fb, pants: 0xeef1f6 }
        ];
        var SKINS = [0xf0d6b8, 0xe8c09a, 0xd8a67c, 0xc68e62, 0xa86b45, 0x7d4c2e];
        var CASES = ['#ff4d6d', '#4da6ff', '#ffd166', '#7dffb0', '#ffffff', '#000000', '#b388ff'];

        /* ---------- world layout ---------- */
        var GRID = 9, BLOCK = 46, ROAD = 14;
        var half = (GRID - 1) * BLOCK / 2;
        var BOUND = half + ROAD / 2 + 6;
        var roads = [];
        for (var gi = 0; gi < GRID; gi++) roads.push((gi - (GRID - 1) / 2) * BLOCK);
        var INT_X = 3000; // interiors live far away
        var ground = new THREE.Mesh(new THREE.PlaneGeometry(BOUND * 2 + 300, BOUND * 2 + 300), standard(0x93a184, { roughness: 0.95 }));
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.02;
        scene.add(ground);
        var water = new THREE.Mesh(new THREE.PlaneGeometry(BOUND * 2 + 300, 90), standard(0x1b87a8, { roughness: 0.2, metalness: 0.3 }));
        water.rotation.x = -Math.PI / 2;
        water.position.set(0, -0.3, BOUND + 45);
        scene.add(water);
        var roadMat = standard(0x2b3038, { roughness: 0.94 });
        var roadLen = BOUND * 2 + ROAD * 2;
        roads.forEach(function (rc) {
            var rz = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, roadLen), roadMat);
            rz.rotation.x = -Math.PI / 2; rz.position.set(rc, 0.02, 0); scene.add(rz);
            var rx = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, ROAD), roadMat);
            rx.rotation.x = -Math.PI / 2; rx.position.set(0, 0.025, rc); scene.add(rx);
        });
        var walkMat = standard(0xc3c4b8, { roughness: 0.9 });
        roads.forEach(function (wc) {
            [-1, 1].forEach(function (side) {
                var a = box(2.6, 0.18, roadLen, walkMat); a.position.set(wc + side * (ROAD / 2 + 1.3), 0.09, 0); scene.add(a);
                var b = box(roadLen, 0.18, 2.6, walkMat); b.position.set(0, 0.09, wc + side * (ROAD / 2 + 1.3)); scene.add(b);
            });
        });
        // ring highway + roundabout centre
        var ring = new THREE.Mesh(new THREE.RingGeometry(26, 40, 48), roadMat);
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; scene.add(ring);
        var island = cyl(10, 10, 0.5, 24, standard(0x6f9a5f)); island.position.y = 0.25; scene.add(island);
        var fountain = cyl(3, 3, 2.4, 16, standard(0x9fc8ff, { metalness: 0.4 })); fountain.position.y = 1.2; scene.add(fountain);

        /* ---------- buildings ---------- */
        var KINDS = ['shop', 'restaurant', 'casino', 'apartment', 'house', 'tailor', 'hospital', 'onsen', 'jail', 'bank', 'jewelry'];
        var KIND_COLORS = { shop: 0x4a6fa5, restaurant: 0xb5654d, casino: 0x7a3fa0, apartment: 0x5a6370, house: 0x7a6a4f, tailor: 0x3f7d8c, hospital: 0xe8eef2, onsen: 0x4d8c7a, jail: 0x3a3f45, bank: 0x8c7a3f, jewelry: 0xc0a040 };
        var NEON = [0xff4d6d, 0x5fe7ff, 0xffd166, 0x7dffb0, 0xc084fc, 0xff9d5c];
        var buildings = []; // {minX,maxX,minZ,maxZ,kind,doorX,doorZ,name,interior}
        var doorMarkers = [];
        var interiors = {};
        for (var bi = 0; bi < GRID - 1; bi++) {
            for (var bj = 0; bj < GRID - 1; bj++) {
                var x0 = roads[bi] + ROAD / 2 + 2, x1 = roads[bi + 1] - ROAD / 2 - 2;
                var z0 = roads[bj] + ROAD / 2 + 2, z1 = roads[bj + 1] - ROAD / 2 - 2;
                if (Math.random() < 0.1) {
                    var park = box(x1 - x0, 0.06, z1 - z0, standard(0x6f9a5f));
                    park.position.set((x0 + x1) / 2, 0.04, (z0 + z1) / 2); scene.add(park);
                    continue;
                }
                var lotW = (x1 - x0) / 2, lotD = (z1 - z0) / 2;
                for (var sx = 0; sx < 2; sx++) for (var sz = 0; sz < 2; sz++) {
                    var kind = pick(KINDS);
                    var bw = Math.max(7, lotW - rnd(2, 5)), bd = Math.max(7, lotD - rnd(2, 5));
                    var bh = kind === 'casino' ? rnd(22, 34) : rnd(7, 18);
                    if (kind === 'bank') bh = rnd(16, 24);
                    var cx = x0 + lotW * sx + lotW / 2, cz = z0 + lotD * sz + lotD / 2;
                    var mesh = box(bw, bh, bd, standard(KIND_COLORS[kind]));
                    mesh.position.set(cx, bh / 2, cz); scene.add(mesh);
                    if (kind === 'casino' || kind === 'shop' || kind === 'restaurant') {
                        var sign = box(bw * 0.7, 1.2, 0.4, new THREE.MeshBasicMaterial({ color: pick(NEON) }));
                        sign.position.set(cx, bh + 0.6, cz); scene.add(sign);
                    }
                    var b = { minX: cx - bw / 2, maxX: cx + bw / 2, minZ: cz - bd / 2, maxZ: cz + bd / 2, kind: kind, doorX: cx, doorZ: cz + bd / 2 + 1.2, name: kind.toUpperCase(), interior: null, heist: null };
                    buildings.push(b);
                    var marker = box(2.2, 0.25, 1.4, new THREE.MeshBasicMaterial({ color: 0xffd166 }));
                    marker.position.set(b.doorX, 0.14, b.doorZ); scene.add(marker);
                    doorMarkers.push(marker);
                }
            }
        }
        // zoo park with animals (like the 2D version)
        var zoo = { x: -half + 20, z: -half + 20 };
        var zooFence = box(34, 2, 34, standard(0x8a7f66)); zooFence.position.set(zoo.x, 1, zoo.z); scene.add(zooFence);
        var zooAnimals = [];
        for (var zi = 0; zi < 8; zi++) {
            var am = box(1.4, 1, 2.2, standard(pick([0xd9a066, 0x888888, 0x5a7d8c, 0xb5654d])));
            am.position.set(zoo.x + rnd(-12, 12), 0.5, zoo.z + rnd(-12, 12)); scene.add(am);
            zooAnimals.push({ mesh: am, x: am.position.x, z: am.position.z, heading: rnd(0, 6.28), t: rnd(2, 8) });
        }
        // named heist spots (like the 2D version)
        var HEISTS = [
            { name: 'Mizuho Bank', kind: 'bank', payout: 3400, drill: 14, label: 'DRILL THE VAULT' },
            { name: 'Ginza Jewelry', kind: 'jewelry', payout: 2800, drill: 11, label: 'CRACK THE SAFE' },
            { name: 'Kabukicho Casino Vault', kind: 'casino', payout: 4200, drill: 17, label: 'BREACH THE VAULT' }
        ];
        HEISTS.forEach(function (h, i) {
            var b = buildings.find(function (x) { return x.kind === h.kind; });
            if (b) { b.heist = h; b.name = h.name; }
        });
        var armored = { x: BOUND - 20, z: BOUND - 20, name: 'Port Armored Truck', payout: 2600, drill: 9 };
        var armoredMesh = box(3, 2.6, 7, standard(0x3a3f45, { metalness: 0.5 }));
        armoredMesh.position.set(armored.x, 1.3, armored.z); scene.add(armoredMesh);

        /* ---------- street props ---------- */
        var props = [];
        var trunkMat = standard(0x6b4a32), leafMat = standard(0x3f7d46);
        for (var pi = 0; pi < 70; pi++) {
            var rc = pick(roads), along = rnd(-half, half), side = Math.random() < 0.5 ? -1 : 1;
            var tr = new THREE.Group();
            tr.add(cyl(0.18, 0.24, 1.9, 7, trunkMat));
            var leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 0), leafMat);
            leaves.position.y = 2.35; tr.add(leaves);
            tr.children[0].position.y = 0.95;
            tr.position.set(rc + side * (ROAD / 2 + 3.6), 0, along);
            scene.add(tr); props.push(tr);
        }
        // vending machines + stalls + ATMs
        var vendColors = [0xc22f35, 0xe9e9ee, 0x2b6fd6, 0x2e3440];
        var propsList = []; // {kind:'vend'|'stall'|'atm', x, z, mesh}
        for (var vi = 0; vi < 14; vi++) {
            var vc = pick(roads), vz = rnd(-half, half), vs = Math.random() < 0.5 ? -1 : 1;
            var vm = box(1.2, 2.2, 0.9, standard(pick(vendColors), { emissive: 0x222222 }));
            vm.position.set(vc + vs * (ROAD / 2 + 1.2), 1.1, vz); scene.add(vm);
            propsList.push({ kind: 'vend', x: vm.position.x, z: vm.position.z, mesh: vm });
        }
        for (var si2 = 0; si2 < 10; si2++) {
            var sc = pick(roads), sz2 = rnd(-half, half), ss = Math.random() < 0.5 ? -1 : 1;
            var stall = box(3, 1, 2, standard(pick(NEON)));
            stall.position.set(sc + ss * (ROAD / 2 + 2.4), 0.5, sz2); scene.add(stall);
            var canopy = box(3.6, 0.15, 2.6, standard(0xffffff)); canopy.position.set(stall.position.x, 2.6, stall.position.z); scene.add(canopy);
            propsList.push({ kind: 'stall', x: stall.position.x, z: stall.position.z, mesh: stall });
        }
        for (var ri2 = 0; ri2 < 6; ri2++) {
            var gc2 = pick(roads), gz2 = rnd(-half, half), gs2 = Math.random() < 0.5 ? -1 : 1;
            var rep = box(3.4, 2.4, 2.4, standard(0x8c4d2f));
            rep.position.set(gc2 + gs2 * (ROAD / 2 + 2.6), 1.2, gz2); scene.add(rep);
            var repSign = box(3.8, 0.7, 0.3, new THREE.MeshBasicMaterial({ color: 0xff9d3d })); repSign.position.set(rep.position.x, 2.8, rep.position.z); scene.add(repSign);
            propsList.push({ kind: 'repair', x: rep.position.x, z: rep.position.z, mesh: rep });
        }
        for (var ai = 0; ai < 8; ai++) {
            var ac = pick(roads), az = rnd(-half, half), as = Math.random() < 0.5 ? -1 : 1;
            var atm = box(1.4, 1.8, 0.8, standard(0x22335a));
            atm.position.set(ac + as * (ROAD / 2 + 1.2), 0.9, az); scene.add(atm);
            propsList.push({ kind: 'atm', x: atm.position.x, z: atm.position.z, mesh: atm });
        }

        /* ---------- characters ---------- */
        function buildPerson(outfit, skin) {
            var g = new THREE.Group();
            var body = box(0.7, 1.0, 0.4, standard(outfit.jacket)); body.position.y = 1.0; g.add(body);
            var head = box(0.42, 0.42, 0.42, standard(skin)); head.position.y = 1.75; g.add(head);
            var legs = box(0.6, 0.6, 0.35, standard(outfit.pants)); legs.position.y = 0.3; g.add(legs);
            g.userData.body = body;
            return g;
        }
        var playerMesh = buildPerson(OUTFITS[save.outfit % OUTFITS.length], SKINS[save.skin % SKINS.length]);
        scene.add(playerMesh);
        var P = { x: 0, z: 0, heading: 0, speed: 0, y: 0, vy: 0, hp: 100, outfit: save.outfit, skin: save.skin, inCar: null, inHeli: false, inBoat: false, dead: false };
        var peds = [];
        var PED_LINES = ['Stay back! I am calling the police!', 'I saw a police chopper on my last lap.', 'Nice ride, friend.', 'Watch where you are going!', 'Three drops left before my break.'];
        for (var qi = 0; qi < 26; qi++) {
            var pm = buildPerson(pick(OUTFITS), pick(SKINS));
            pm.position.set(rnd(-half, half), 0, rnd(-half, half));
            scene.add(pm);
            peds.push({ mesh: pm, x: pm.position.x, z: pm.position.z, heading: rnd(0, 6.28), speed: rnd(0.8, 1.6), dead: false, chatT: rnd(4, 20) });
        }

        /* ---------- vehicles ---------- */
        var CAR_COLORS = [0xf5f7fb, 0x223344, 0xb91c1c, 0x2d6a4f, 0xd4a373, 0x6b7280, 0xe7c84f, 0x1a1a1a, 0x4f8fd9];
        var STYLES = ['sedan', 'coupe', 'coupe_rt', 'hatch', 'wagon', 'van', 'van_custom', 'pickup', 'suv', 'taxi', 'tssc', 'sports', 'electric_sedan', 'limo', 'truck', 'bus', 'motorcycle', 'kei', 'drift', 'ambulance', 'firetruck', 'mixer', 'yatai', 'bmw', 'roadster', 'minivan', 'compact', 'sedan_lux', 'ute', 'coupe_gt', 'panel', 'cabrio', 'wagon_x'];
        function buildCarMesh(color, style) {
            var g = new THREE.Group();
            var long = (style === 'bus' || style === 'truck' || style === 'limo') ? 6.4 : (style === 'motorcycle' || style === 'kei') ? 2.8 : 4.2;
            var bodyMat = new THREE.MeshStandardMaterial({ color: color, metalness: 0.55, roughness: 0.26 });
            var body = box(style === 'motorcycle' ? 0.5 : 1.86, 0.55, long, bodyMat); body.position.y = 0.62; g.add(body);
            var cabin = box(style === 'motorcycle' ? 0.4 : 1.5, 0.5, long * 0.45, standard(0x11212b, { metalness: 0.6, roughness: 0.15 }));
            cabin.position.set(0, 1.08, 0.2); g.add(cabin);
            var tireMat = standard(0x111318, { roughness: 0.95 });
            var wheels = [];
            [-0.94, 0.94].forEach(function (wx) { [-long * 0.32, long * 0.32].forEach(function (wz) {
                var w = cyl(0.37, 0.37, 0.3, 12, tireMat); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.38, wz); g.add(w); wheels.push(w);
            }); });
            g.userData.wheels = wheels; g.userData.bodyMat = bodyMat;
            return g;
        }
        var cars = []; // {mesh,x,z,heading,speed,style,kind:'traffic'|'parked'|'police',dead,cond}
        function addCar(kind, x, z, heading) {
            var style = kind === 'police' ? 'sedan' : pick(STYLES);
            var color = kind === 'police' ? 0x2244aa : (style === 'taxi' ? 0xe7c84f : (style === 'ambulance' ? 0xeef1f4 : (style === 'firetruck' ? 0xc0392b : pick(CAR_COLORS))));
            var mesh = buildCarMesh(color, style);
            mesh.position.set(x, 0, z); mesh.rotation.y = heading;
            scene.add(mesh);
            var car = { mesh: mesh, x: x, z: z, heading: heading, speed: kind === 'traffic' ? rnd(5, 8) : 0, style: style, kind: kind, dead: false, cond: 100, siren: 0, laneDir: 1 };
            cars.push(car);
            return car;
        }
        for (var ci = 0; ci < 16; ci++) {
            var road = pick(roads), vertical = Math.random() < 0.5;
            var cx = vertical ? road : rnd(-half, half), cz = vertical ? rnd(-half, half) : road;
            addCar('traffic', cx, cz, vertical ? 0 : Math.PI / 2);
        }
        for (var cj = 0; cj < 12; cj++) {
            var pr2 = pick(roads), side2 = Math.random() < 0.5 ? -1 : 1;
            addCar('parked', pr2 + side2 * (ROAD / 2 - 1.4), rnd(-half, half), Math.PI / 2);
        }
        // police fleet (hidden until wanted)
        var policePool = [];
        for (var cp = 0; cp < 6; cp++) {
            var pc = addCar('police', rnd(-half, half), rnd(-half, half), 0);
            pc.mesh.visible = false; pc.kind = 'police'; policePool.push(pc);
        }
        // foot cops
        var footCops = [];
        for (var cf = 0; cf < 5; cf++) {
            var cm = buildPerson({ jacket: 0x2244aa, pants: 0x101722 }, SKINS[0]);
            cm.visible = false; scene.add(cm);
            footCops.push({ mesh: cm, x: 0, z: 0, active: false });
        }
        // helicopter
        var heli = new THREE.Group();
        var heliBody = box(1.4, 1.1, 3.2, standard(0x2b3140)); heliBody.position.y = 1.6; heli.add(heliBody);
        var rotor = box(7, 0.08, 0.4, standard(0x111318)); rotor.position.y = 2.3; heli.add(rotor);
        var tail = box(0.5, 0.5, 2, standard(0x2b3140)); tail.position.set(0, 1.7, 2.4); heli.add(tail);
        heli.position.set(60, 0, 60); scene.add(heli);
        var heliState = { x: 60, z: 60, y: 0, heading: 0, speed: 0 };
        // tank at max wanted (like the 2D version)
        var tankMesh = buildCarMesh(0x4a5240, 'tank');
        tankMesh.visible = false; scene.add(tankMesh);
        var tankState = { x: 0, z: 0, heading: 0, speed: 0, active: false };
        // headlight beam for the player car at night
        var headlight = new THREE.SpotLight(0xfff3c4, 0, 60, 0.5, 0.5);
        scene.add(headlight); scene.add(headlight.target);
        // boats
        var boats = [];
        for (var cb = 0; cb < 3; cb++) {
            var bm = box(2.2, 1.2, 5, standard(cb === 0 ? 0x2f5f96 : 0xf0f0f0));
            bm.position.set(rnd(-half, half), 0.4, BOUND + rnd(8, 40));
            scene.add(bm);
            boats.push({ mesh: bm, x: bm.position.x, z: bm.position.z, heading: 0, speed: 0, police: cb === 0 });
        }

        /* ---------- game state ---------- */
        var S = {
            money: save.money, earned: 0, wanted: 0, wantedCool: 0, crimes: 0,
            mission: null, missionsDone: save.missionsDone || 0, missionCool: 0,
            battery: 100, jailed: false, jailT: 0, inInterior: null, returnPos: null,
            tornado: null, tornadoT: 90, tsunami: null, tsunamiT: 120,
            toast: '', toastT: 0, roadRage: null, followCar: null, followT: 0,
            atmHold: 0, drillHold: 0, shots: 0, best: 0, over: false, time: 0
        };
        var bullets = [];
        var bulletMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
        var particles = [];
        function toast(msg, dur) { S.toast = msg; S.toastT = dur || 3; }
        function addCrime(level, reason) {
            S.wanted = clamp(S.wanted + level, 0, 5);
            S.crimes++;
            S.wantedCool = 8;
        }
        function earn(n) { S.money += n; S.earned += n; save.totalEarned += n; }
        function blocked(x, z) {
            if (Math.abs(x) > BOUND || Math.abs(z) > BOUND) return true;
            for (var i = 0; i < buildings.length; i++) {
                var b = buildings[i];
                if (x > b.minX - 0.6 && x < b.maxX + 0.6 && z > b.minZ - 0.6 && z < b.maxZ + 0.6) return true;
            }
            return false;
        }
        function nearestBuilding(x, z, maxD) {
            var best = null, bd = maxD;
            buildings.forEach(function (b) { var d = dist2(x, z, b.doorX, b.doorZ); if (d < bd) { bd = d; best = b; } });
            return best;
        }
        function nearestCar(x, z, maxD, includeDead) {
            var best = null, bd = maxD;
            cars.forEach(function (c) { if (c.dead && !includeDead) return; var d = dist2(x, z, c.x, c.z); if (d < bd) { bd = d; best = c; } });
            return best;
        }
        function nearestProp(x, z, maxD) {
            var best = null, bd = maxD;
            propsList.forEach(function (p) { var d = dist2(x, z, p.x, p.z); if (d < bd) { bd = d; best = p; } });
            return best;
        }

        /* ---------- interiors ---------- */
        var interiorLights = [];
        function buildInterior(b) {
            if (b.interior) return b.interior;
            var g = new THREE.Group();
            var cx = INT_X, cz = 0;
            var floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), standard(0x8a7f66));
            floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.01, cz); g.add(floor);
            var wallMat = standard(0xd8d2c4);
            var walls = [[0, -15, 40, 0.5], [0, 15, 40, 0.5], [-20, 0, 0.5, 30], [20, 0, 0.5, 30]];
            walls.forEach(function (w) {
                var m = box(w[2], 6, w[3], wallMat);
                m.position.set(cx + w[0], 3, cz + w[1]); g.add(m);
            });
            var furnMat = standard(0x6b4a32);
            var tables = b.kind === 'casino' ? [[-8, -4], [0, -6], [8, -4], [-4, 4], [4, 4]] : b.kind === 'restaurant' ? [[-8, -2], [0, -2], [8, -2], [-4, 5], [4, 5]] : b.kind === 'shop' ? [[-6, -1], [-6, 4], [3, -1], [3, 4]] : b.kind === 'apartment' || b.kind === 'house' ? [[-8, -2], [8, -2], [0, 6]] : [[-6, 0], [0, 3], [6, 0]];
            tables.forEach(function (t) {
                var m = box(3, 1, 3, furnMat); m.position.set(cx + t[0], 0.5, cz + t[1]); g.add(m);
            });
            if (b.kind === 'restaurant' || b.kind === 'shop') {
                var counter = box(10, 1.4, 2, standard(0x3a3f45)); counter.position.set(cx, 0.7, cz - 10); g.add(counter);
            }
            if (b.kind === 'jail') {
                for (var cI = 0; cI < 3; cI++) {
                    var cell = box(4, 4, 4, standard(0x3a3f45, { transparent: true, opacity: 0.6 }));
                    cell.position.set(cx - 10 + cI * 8, 2, cz - 12); g.add(cell);
                }
            }
            var stations = [];
            if (b.kind === 'apartment' || b.kind === 'house') {
                var stData = [{ n: 'wardrobe', x: -14 }, { n: 'bed', x: 0 }, { n: 'garage', x: 14 }];
                stData.forEach(function (sd) {
                    var st = box(2.4, 1.6, 1.2, new THREE.MeshBasicMaterial({ color: 0xffd166 }));
                    st.position.set(cx + sd.x, 0.8, cz + 12); g.add(st);
                    stations.push({ name: sd.n, x: cx + sd.x, z: cz + 12 });
                });
            }
            if (b.kind === 'bank' || b.kind === 'jewelry' || b.kind === 'casino') {
                var vault = box(6, 3, 4, standard(0xc0a040, { metalness: 0.7 })); vault.position.set(cx, 1.5, cz - 12); g.add(vault);
            }
            var roles = { casino: 'dealer', restaurant: 'chef', jail: 'guard', shop: 'realtor', hospital: 'nurse', onsen: 'attendant', tailor: 'landlord' };
            var npc = buildPerson(pick(OUTFITS), pick(SKINS));
            npc.position.set(cx, 0, cz - 8); g.add(npc);
            var lamp = new THREE.PointLight(0xffe6ad, 0.8, 50); lamp.position.set(cx, 5, cz); g.add(lamp);
            interiorLights.push(lamp);
            scene.add(g);
            b.interior = { group: g, npc: npc, role: roles[b.kind] || 'landlord', cx: cx, cz: cz, stations: stations };
            return b.interior;
        }
        function enterBuilding(b) {
            var it = buildInterior(b);
            S.returnPos = { x: P.x, z: P.z };
            S.inInterior = b;
            P.x = it.cx; P.z = it.cz + 10; P.heading = Math.PI;
            toast(b.name + ' — manager: ' + it.role, 3);
        }
        function exitInterior() {
            if (!S.inInterior) return;
            if (S.returnPos) { P.x = S.returnPos.x; P.z = S.returnPos.z; }
            S.inInterior = null;
            toast('Outside', 1.5);
        }
        function jailTime() {
            var jail = buildings.find(function (x) { return x.kind === 'jail'; });
            if (!jail) return;
            S.wanted = 0; S.jailed = true; S.jailT = 12;
            if (P.inCar) { P.inCar = null; }
            enterBuilding(jail);
            toast('Busted! Jail for 12s', 3);
        }

        /* ---------- missions ---------- */
        function startMission() {
            if (S.mission || S.missionCool > 0) return;
            var roll = Math.random();
            var type = roll < 0.4 ? 'taxi' : (roll < 0.75 ? 'delivery' : 'race');
            var dest = { x: rnd(-half, half), z: rnd(-half, half) };
            S.mission = { type: type, dest: dest, stage: type === 'race' ? 'race' : 'pickup', fare: type === 'taxi' ? 220 : (type === 'race' ? 300 : 160), t: 0, legs: type === 'race' ? 3 : 0 };
            toast(type === 'taxi' ? 'Taxi job: pick up a passenger' : (type === 'race' ? 'Race: hit 3 checkpoints in a car!' : 'Delivery job: collect the package'), 4);
        }
        var missionMarker = box(2, 0.3, 2, new THREE.MeshBasicMaterial({ color: 0x7dffb0 }));
        missionMarker.visible = false; scene.add(missionMarker);

        /* ---------- phone + minimap UI ---------- */
        var ui = document.createElement('div');
        ui.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:5;font-family:system-ui,sans-serif;';
        ui.innerHTML =
            '<div id="v3dPhone" style="display:none;position:absolute;right:14px;bottom:14px;width:230px;background:#0b0f14;border:2px solid #333;border-radius:22px;padding:12px;color:#eaf6ff;pointer-events:auto;box-shadow:0 8px 30px rgba(0,0,0,.5)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center"><strong>Phone</strong><span id="v3dClock">12:00</span></div>' +
            '<div id="v3dBattery" style="margin:6px 0;font-size:12px">Battery 100%</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin:8px 0">' +
            '<button data app="home">Home</button><button data app="taxi">Taxi</button><button data app="shop">Shop</button>' +
            '<button data app="note">Notes</button><button data app="text">Texts</button><button data app="games">Games</button></div>' +
            '<div id="v3dPhoneBody" style="font-size:12px;min-height:60px">Home screen</div>' +
            '<div style="display:flex;gap:6px;margin-top:8px"><button id="v3dOutfit">Outfit</button><button id="v3dSkin">Skin</button><button id="v3dCase">Case</button><button id="v3dCharge">Charge</button></div></div>' +
            '<canvas id="v3dMap" width="150" height="150" style="display:none;position:absolute;left:14px;top:14px;border-radius:12px;border:2px solid #333;pointer-events:auto;background:#111"></canvas>' +
            '<div id="v3dToast" style="position:absolute;left:50%;top:16%;transform:translateX(-50%);background:rgba(10,14,20,.85);color:#eaf6ff;padding:8px 16px;border-radius:20px;font-size:14px;display:none"></div>';
        container.style.position = container.style.position || 'relative';
        container.appendChild(ui);
        var phoneEl = ui.querySelector('#v3dPhone'), mapEl = ui.querySelector('#v3dMap'), toastEl = ui.querySelector('#v3dToast');
        var phoneOpen = false, mapOpen = false;
        var mapCv = mapEl.getContext('2d');
        var installedApps = save.installedApps || [];
        var STORE_APPS = [
            { id: 'weather', name: 'Weather', desc: 'City temp and daylight' },
            { id: 'zip', name: 'ZIP Lookup', desc: 'Look up a ZIP area' },
            { id: 'name', name: 'Name Guess', desc: 'Guess a first name' },
            { id: 'bible', name: 'Bible Verse', desc: 'John 3:16 and more' },
            { id: 'map', name: 'City Map', desc: 'Open the mini map' }
        ];
        function setPhoneApp(app) {
            var body = ui.querySelector('#v3dPhoneBody');
            if (!body) return;
            body.innerHTML = '';
            if (app === 'taxi') { body.textContent = 'Taxi: press J for a job, or wait for a request.'; }
            else if (app === 'shop') {
                body.textContent = 'Store apps (tap to install):';
                STORE_APPS.forEach(function (sa) {
                    var b2 = document.createElement('button');
                    b2.style.cssText = 'display:block;width:100%;margin:4px 0;text-align:left';
                    b2.textContent = (installedApps.indexOf(sa.id) >= 0 ? '[x] ' : '[ ] ') + sa.name + ' — ' + sa.desc;
                    b2.addEventListener('click', function () {
                        var i = installedApps.indexOf(sa.id);
                        if (i >= 0) installedApps.splice(i, 1); else installedApps.push(sa.id);
                        save.installedApps = installedApps; persist();
                        setPhoneApp('shop');
                    });
                    body.appendChild(b2);
                });
                var row = document.createElement('div');
                row.style.marginTop = '6px'; row.textContent = 'Installed: ' + (installedApps.join(', ') || 'none');
                body.appendChild(row);
            }
            else if (app === 'note') { body.textContent = 'Notes: steal cars, run jobs, outrun the heat.'; }
            else if (app === 'text') { body.textContent = S.mission ? 'Job: ' + S.mission.type + ' — reach the green marker.' : 'No new texts.'; }
            else if (app === 'games') { body.textContent = 'Games: keep playing New Vespera 3D!'; }
            else if (app.indexOf('store:') === 0) {
                var id = app.slice(6);
                if (id === 'weather') body.textContent = 'New Vespera: ' + Math.round(22 + daylight * 12) + 'C, day ' + Math.round(daylight * 100) + '%';
                else if (id === 'zip') body.textContent = 'ZIP 90210: Beverly Hills area';
                else if (id === 'name') body.textContent = 'Guess: Mason?';
                else if (id === 'bible') body.textContent = 'John 3:16 — For God so loved the world...';
                else if (id === 'map') { mapOpen = !mapOpen; mapEl.style.display = mapOpen ? 'block' : 'none'; body.textContent = 'Map toggled'; }
                else body.textContent = 'Home screen';
            }
            else { body.textContent = 'Home screen'; }
            phoneEl.style.borderColor = save.caseColor;
        }
        ui.querySelectorAll('button[data-app]').forEach(function (btn) {
            btn.addEventListener('click', function () { setPhoneApp(btn.getAttribute('data-app')); });
        });
        function bindBtn(id, fn) { var el = ui.querySelector(id); if (el) el.addEventListener('click', fn); }
        bindBtn('#v3dOutfit', function () { P.outfit = (P.outfit + 1) % OUTFITS.length; save.outfit = P.outfit; playerMesh.userData.body.material = standard(OUTFITS[P.outfit].jacket); persist(); toast('Outfit: ' + OUTFITS[P.outfit].name, 2); });
        bindBtn('#v3dSkin', function () { P.skin = (P.skin + 1) % SKINS.length; save.skin = P.skin; playerMesh.children[1].material = standard(SKINS[P.skin]); persist(); toast('Skin changed', 2); });
        bindBtn('#v3dCase', function () { var i = CASES.indexOf(save.caseColor); save.caseColor = CASES[(i + 1) % CASES.length]; persist(); setPhoneApp('home'); toast('Phone case changed', 2); });
        bindBtn('#v3dCharge', function () { if (S.money >= 20) { S.money -= 20; S.battery = 100; toast('Phone charged', 2); } else toast('Not enough money', 2); });

        /* extra keys: P phone, M map, N clear wanted, J job, F shoot, E handled by input */
        var keys = {};
        function onKey(e, down) {
            keys[e.key.toLowerCase()] = down;
            if (!down) return;
            var k = e.key.toLowerCase();
            if (k === 'p') { phoneOpen = !phoneOpen; phoneEl.style.display = phoneOpen ? 'block' : 'none'; }
            if (k === 'm') { mapOpen = !mapOpen; mapEl.style.display = mapOpen ? 'block' : 'none'; }
            if (k === 'n') { S.wanted = 0; S.wantedCool = 0; toast('Wanted cleared', 2); }
            if (k === 'j') { startMission(); }
            if (k === 'f') { shoot(); }
        }
        function kd(e) { var t = e && e.target; var tag = t ? String(t.tagName || '').toLowerCase() : ''; if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return; onKey(e, true); }
        function ku(e) { onKey(e, false); }
        window.addEventListener('keydown', kd);
        window.addEventListener('keyup', ku);
        addCleanup(function () { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); if (ui.parentNode) ui.parentNode.removeChild(ui); });

        function shoot() {
            if (S.inInterior) return;
            S.shots++; addCrime(0.4, 'shots');
            var b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.8), bulletMat);
            var dir = P.inCar ? P.inCar.heading : P.heading;
            b.position.set(P.x - Math.sin(dir) * 1.5, 1.2, P.z - Math.cos(dir) * 1.5);
            b.rotation.y = dir;
            scene.add(b);
            bullets.push({ mesh: b, x: b.position.x, z: b.position.z, heading: dir, t: 0.8 });
            toast('Shot fired', 1);
        }

        /* ---------- disaster events ---------- */
        var tornadoMesh = new THREE.Group();
        var cone = cyl(1, 8, 30, 12, new THREE.MeshStandardMaterial({ color: 0xbbbbbb, transparent: true, opacity: 0.5 }));
        cone.position.y = 15; tornadoMesh.add(cone);
        tornadoMesh.visible = false; scene.add(tornadoMesh);
        var tsunamiWall = box(BOUND * 2, 6, 4, standard(0x1b87a8, { transparent: true, opacity: 0.8 }));
        tsunamiWall.visible = false; scene.add(tsunamiWall);

        /* ---------- camera ---------- */
        camera.fov = 62; camera.updateProjectionMatrix();
        camera.position.set(0, 8, 14); camera.lookAt(0, 1, 0);

        var hudT = 0, clockT = 0;
        function updateHUD() {
            var stars = '';
            for (var i = 0; i < 5; i++) stars += i < Math.round(S.wanted) ? '*' : '-';
            var speedStr = P.inCar ? Math.round(Math.abs(P.inCar.speed) * 2.2) + ' mph' : (P.inHeli ? 'HELI' : 'ON FOOT');
            var missionStr = S.mission ? S.mission.type + ' ' + S.mission.stage : 'FREE';
            setPillText('g3dExtra', '$' + S.money + '  ' + stars + '  ' + speedStr + '  ' + missionStr + '  BAT ' + Math.round(S.battery) + '%');
            var bat = ui.querySelector('#v3dBattery');
            if (bat) bat.textContent = 'Battery ' + Math.round(S.battery) + '% · $' + S.money;
            if (S.toastT > 0) { toastEl.textContent = S.toast; toastEl.style.display = 'block'; }
            else toastEl.style.display = 'none';
            if (mapOpen) {
                mapCv.fillStyle = '#17202a'; mapCv.fillRect(0, 0, 150, 150);
                mapCv.strokeStyle = '#3a4a5c';
                roads.forEach(function (r) {
                    var p = (r + BOUND) / (BOUND * 2) * 150;
                    mapCv.beginPath(); mapCv.moveTo(p, 0); mapCv.lineTo(p, 150); mapCv.stroke();
                    mapCv.beginPath(); mapCv.moveTo(0, p); mapCv.lineTo(150, p); mapCv.stroke();
                });
                mapCv.fillStyle = '#ff4d6d';
                mapCv.fillRect((P.x + BOUND) / (BOUND * 2) * 150 - 3, (P.z + BOUND) / (BOUND * 2) * 150 - 3, 6, 6);
                if (S.mission) {
                    mapCv.fillStyle = '#7dffb0';
                    mapCv.fillRect((S.mission.dest.x + BOUND) / (BOUND * 2) * 150 - 3, (S.mission.dest.z + BOUND) / (BOUND * 2) * 150 - 3, 6, 6);
                }
            }
        }

        function update(dt) {
            dt = Math.min(dt, 0.05);
            S.time += dt;
            S.toastT -= dt;
            S.missionCool -= dt;
            saveT -= dt;
            if (saveT <= 0) { saveT = 5; save.money = S.money; persist(); }
            S.battery = clamp(S.battery - dt * 0.15, 0, 100);
            clockT -= dt;
            if (clockT <= 0) { clockT = 1; var c = ui.querySelector('#v3dClock'); if (c) { var h = 12 + Math.floor(S.time / 30) % 12, m = Math.floor(S.time / 0.5) % 60; c.textContent = h + ':' + (m < 10 ? '0' : '') + m; } }
            // day / night cycle
            var dayFrac = (S.time / 240) % 1;
            var daylight = clamp(Math.sin(dayFrac * Math.PI * 2) * 1.4 + 0.4, 0.08, 1);
            sun.intensity = 2.0 * daylight;
            scene.background.setHSL(0.58, 0.55, 0.25 + daylight * 0.45);
            scene.fog.color.copy(scene.background);
            // zoo animals wander
            zooAnimals.forEach(function (za) {
                za.t -= dt;
                if (za.t <= 0) { za.t = rnd(2, 8); za.heading = rnd(0, 6.28); }
                za.x = clamp(za.x + -Math.sin(za.heading) * 1.2 * dt, zoo.x - 14, zoo.x + 14);
                za.z = clamp(za.z + -Math.cos(za.heading) * 1.2 * dt, zoo.z - 14, zoo.z + 14);
                za.mesh.position.set(za.x, 0.5, za.z);
                za.mesh.rotation.y = za.heading;
            });

            /* jail timer */
            if (S.jailed) {
                S.jailT -= dt;
                if (S.jailT <= 0) { S.jailed = false; exitInterior(); toast('Free!', 2); }
            }

            /* ----- player movement ----- */
            var inVehicle = P.inCar || P.inHeli || P.inBoat;
            if (!inVehicle) {
                var mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
                var mz = (input.down ? 1 : 0) - (input.up ? 1 : 0);
                if (input.pointerActive) { mx = clamp(input.pointerX * 1.5, -1, 1); mz = clamp(-input.pointerY * 1.5, -1, 1); }
                var sprint = input.nitro ? 1.7 : 1;
                var len = Math.sqrt(mx * mx + mz * mz);
                if (len > 0.01) {
                    mx /= len; mz /= len;
                    P.heading = Math.atan2(-mx, -mz);
                    var sp = 7 * sprint;
                    var nx = P.x + mx * sp * dt, nz = P.z + mz * sp * dt;
                    if (!blocked(nx, P.z)) P.x = nx;
                    if (!blocked(P.x, nz)) P.z = nz;
                }
                // jump / gravity
                if (input.jump && P.y === 0) P.vy = 7;
                if (P.vy !== 0 || P.y > 0) { P.y += P.vy * dt; P.vy -= 22 * dt; if (P.y <= 0) { P.y = 0; P.vy = 0; } }
                playerMesh.position.set(P.x, P.y, P.z);
                playerMesh.rotation.y = P.heading;
                if (S.hopT > 0) { S.hopT -= dt; var hs = 1 + Math.sin((0.35 - S.hopT) / 0.35 * Math.PI) * 0.25; playerMesh.scale.set(hs, hs, hs); }
                else playerMesh.scale.set(1, 1, 1);
                playerMesh.visible = true;
            } else {
                playerMesh.visible = false;
            }

            /* ----- driving ----- */
            if (P.inCar) {
                var car = P.inCar;
                var throttle = input.up ? 1 : 0;
                var brake = input.brake ? 1 : 0;
                var steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
                if (input.pointerActive) steer = clamp(input.pointerX * 1.4, -1, 1);
                var top = 34 * (1 - (100 - car.cond) / 220);
                if (throttle) car.speed += 14 * dt * (1 - car.speed / top);
                else car.speed -= 4 * dt;
                if (brake) car.speed -= 20 * dt;
                if (input.nitro && throttle) car.speed += 10 * dt;
                car.speed = clamp(car.speed, -10, top * 1.3);
                if (Math.abs(car.speed) > 0.5) car.heading -= steer * 1.6 * clamp(car.speed / 12, -1, 1) * dt * (car.speed < 0 ? -1 : 1);
                var dx = -Math.sin(car.heading) * car.speed * dt;
                var dz = -Math.cos(car.heading) * car.speed * dt;
                var ox = car.x, oz = car.z;
                if (!blocked(car.x + dx, car.z)) car.x += dx;
                if (!blocked(car.x, car.z + dz)) car.z += dz;
                if (Math.abs(car.x - ox) + Math.abs(car.z - oz) < Math.abs(car.speed * dt) * 0.3 && Math.abs(car.speed) > 6) {
                    car.speed *= 0.5; car.cond = clamp(car.cond - 4, 5, 100); addCrime(0.2, 'crash');
                    save.carCond[car.style] = car.cond;
                }
                // hit peds / cars
                peds.forEach(function (pd) {
                    if (!pd.dead && dist2(car.x, car.z, pd.x, pd.z) < 2.4 && Math.abs(car.speed) > 3) {
                        pd.dead = true; pd.mesh.visible = false; addCrime(0.8, 'hit pedestrian'); toast('Crime! Wanted up', 2);
                    }
                });
                cars.forEach(function (o) {
                    if (o !== car && !o.dead && dist2(car.x, car.z, o.x, o.z) < 4 && Math.abs(car.speed) > 4) {
                        o.cond = clamp(o.cond - 10, 0, 100); car.speed *= 0.6; addCrime(0.3, 'road rage');
                        S.roadRage = { car: o, t: 6 };
                    }
                });
                car.mesh.position.set(car.x, 0, car.z);
                car.mesh.rotation.y = car.heading;
                car.mesh.userData.wheels.forEach(function (w) { w.rotation.x -= car.speed * dt * 2.4; });
                P.x = car.x; P.z = car.z; P.heading = car.heading;
            }

            /* ----- heli ----- */
            if (P.inHeli) {
                var steerH = (input.right ? 1 : 0) - (input.left ? 1 : 0);
                heliState.heading -= steerH * 1.4 * dt;
                if (input.up) heliState.speed += 14 * dt;
                else heliState.speed -= 6 * dt;
                heliState.speed = clamp(heliState.speed, 0, 30);
                if (input.jump) heliState.y = clamp(heliState.y + 16 * dt, 0, 60);
                if (input.brake) heliState.y = clamp(heliState.y - 16 * dt, 0, 60);
                heliState.x += -Math.sin(heliState.heading) * heliState.speed * dt;
                heliState.z += -Math.cos(heliState.heading) * heliState.speed * dt;
                heliState.x = clamp(heliState.x, -BOUND, BOUND); heliState.z = clamp(heliState.z, -BOUND, BOUND);
                heli.position.set(heliState.x, heliState.y, heliState.z);
                heli.rotation.y = heliState.heading;
                rotor.rotation.y += dt * 30;
                P.x = heliState.x; P.z = heliState.z;
            } else { rotor.rotation.y += dt * 2; }

            /* ----- boat ----- */
            if (P.inBoat) {
                var boat = P.inBoat;
                var steerB = (input.right ? 1 : 0) - (input.left ? 1 : 0);
                boat.heading -= steerB * 1.2 * dt;
                if (input.up) boat.speed = clamp(boat.speed + 8 * dt, 0, 18);
                else boat.speed -= 4 * dt;
                boat.x += -Math.sin(boat.heading) * boat.speed * dt;
                boat.z += -Math.cos(boat.heading) * boat.speed * dt;
                boat.x = clamp(boat.x, -BOUND, BOUND); boat.z = clamp(boat.z, BOUND + 4, BOUND + 60);
                boat.mesh.position.set(boat.x, 0.4 + Math.sin(S.time * 2) * 0.15, boat.z);
                boat.mesh.rotation.y = boat.heading;
                P.x = boat.x; P.z = boat.z;
            }
            boats.forEach(function (b) { if (b !== P.inBoat) { b.mesh.position.y = 0.4 + Math.sin(S.time * 2 + b.x) * 0.15; } });

            /* ----- traffic AI ----- */
            cars.forEach(function (c) {
                if (c.kind !== 'traffic' || c.dead) return;
                var vertical = Math.abs(Math.sin(c.heading)) < 0.5;
                c.x += -Math.sin(c.heading) * c.speed * dt;
                c.z += -Math.cos(c.heading) * c.speed * dt;
                // turn at intersections
                var nearRoad = roads.some(function (r) { return Math.abs((vertical ? c.z : c.x) - r) < 1.2; });
                if (nearRoad && Math.random() < 0.01) {
                    c.heading += pick([-Math.PI / 2, Math.PI / 2, Math.PI]);
                }
                if (Math.abs(c.x) > BOUND || Math.abs(c.z) > BOUND) { c.heading += Math.PI; c.x = clamp(c.x, -BOUND + 4, BOUND - 4); c.z = clamp(c.z, -BOUND + 4, BOUND - 4); }
                // slow near player
                var d = dist2(c.x, c.z, P.x, P.z);
                if (d < 8) c.speed += (2 - c.speed) * dt;
                else c.speed += (7 - c.speed) * dt;
                c.mesh.position.set(c.x, 0, c.z);
                c.mesh.rotation.y = c.heading;
            });

            /* ----- police ----- */
            S.wantedCool -= dt;
            if (S.wantedCool <= 0 && S.wanted > 0) S.wanted = Math.max(0, S.wanted - dt * 0.05);
            var wantLevel = Math.round(S.wanted);
            var activeCops = 0;
            policePool.forEach(function (c, i) {
                var should = i < wantLevel && !S.jailed;
                c.mesh.visible = should;
                if (!should) return;
                activeCops++;
                if (c.x === 0 && c.z === 0) { c.x = P.x + rnd(-40, 40); c.z = P.z + rnd(-40, 40); }
                var d = dist2(c.x, c.z, P.x, P.z);
                var targetHeading = Math.atan2(-(P.x - c.x), -(P.z - c.z));
                var diff = targetHeading - c.heading;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                c.heading += clamp(diff, -2.2 * dt, 2.2 * dt);
                c.speed = clamp(c.speed + (d > 10 ? 18 : 6) * dt, 0, 32);
                c.x += -Math.sin(c.heading) * c.speed * dt;
                c.z += -Math.cos(c.heading) * c.speed * dt;
                c.mesh.position.set(c.x, 0, c.z);
                c.mesh.rotation.y = c.heading;
                c.siren += dt;
                c.mesh.userData.bodyMat.emissive = new THREE.Color(c.siren % 0.6 < 0.3 ? 0xff0000 : 0x0000ff);
                // bust player
                if (d < 5 && !P.inHeli && Math.abs((P.inCar ? P.inCar.speed : P.speed)) < 4) {
                    S.arrestT = (S.arrestT || 0) + dt;
                    if (S.arrestT > 1.2) { S.arrestT = 0; jailTime(); }
                } else S.arrestT = 0;
            });
            footCops.forEach(function (fc, i) {
                var should = i < Math.max(0, wantLevel - 1) && !S.jailed && !P.inCar && !P.inHeli;
                fc.mesh.visible = should;
                if (!should) return;
                if (!fc.active) { fc.x = P.x + rnd(-25, 25); fc.z = P.z + rnd(-25, 25); fc.active = true; }
                var d = dist2(fc.x, fc.z, P.x, P.z);
                if (d > 1.5) {
                    fc.x += (P.x - fc.x) / d * 6 * dt;
                    fc.z += (P.z - fc.z) / d * 6 * dt;
                    fc.mesh.rotation.y = Math.atan2(-(P.x - fc.x), -(P.z - fc.z));
                }
                fc.mesh.position.set(fc.x, 0, fc.z);
                if (d < 2 && Math.abs(P.speed) < 2) { S.arrestT = (S.arrestT || 0) + dt; if (S.arrestT > 1.5) { S.arrestT = 0; fc.active = false; jailTime(); } }
            });
            // tank at max wanted
            var tankActive = wantLevel >= 5 && !S.jailed && !S.inInterior;
            tankMesh.visible = tankActive;
            if (tankActive) {
                if (!tankState.active) { tankState.x = P.x + rnd(-50, 50); tankState.z = P.z + rnd(-50, 50); tankState.active = true; }
                var td = dist2(tankState.x, tankState.z, P.x, P.z);
                if (td > 6) {
                    tankState.heading = Math.atan2(-(P.x - tankState.x), -(P.z - tankState.z));
                    tankState.speed = clamp(tankState.speed + 8 * dt, 0, 16);
                    tankState.x += -Math.sin(tankState.heading) * tankState.speed * dt;
                    tankState.z += -Math.cos(tankState.heading) * tankState.speed * dt;
                } else tankState.speed = 0;
                tankMesh.position.set(tankState.x, 0, tankState.z);
                tankMesh.rotation.y = tankState.heading;
            } else tankState.active = false;
            // headlight at night
            if (P.inCar && daylight < 0.45) {
                headlight.intensity = 3;
                headlight.position.set(P.x, 1.5, P.z);
                headlight.target.position.set(P.x - Math.sin(P.heading) * 20, 0, P.z - Math.cos(P.heading) * 20);
            } else headlight.intensity = 0;
            // heli follows at high wanted
            if (wantLevel >= 3 && !P.inHeli && !S.inInterior) {
                heli.visible = true;
                heliState.x += (P.x - heliState.x) * dt * 0.4;
                heliState.z += (P.z - heliState.z) * dt * 0.4;
                heliState.y += (18 - heliState.y) * dt;
                heli.position.set(heliState.x, heliState.y, heliState.z);
                heli.rotation.y = Math.atan2(-(P.x - heliState.x), -(P.z - heliState.z));
            } else if (!P.inHeli) { heli.visible = true; heli.position.set(60, 0, 60); heliState.x = 60; heliState.z = 60; heliState.y = 0; }

            /* ----- peds ----- */
            peds.forEach(function (pd) {
                if (pd.dead) return;
                pd.heading += rnd(-0.4, 0.4) * dt;
                var nx = pd.x + -Math.sin(pd.heading) * pd.speed * dt;
                var nz = pd.z + -Math.cos(pd.heading) * pd.speed * dt;
                if (!blocked(nx, pd.z)) pd.x = nx;
                if (!blocked(pd.x, nz)) pd.z = nz;
                if (Math.abs(pd.x) > half || Math.abs(pd.z) > half) pd.heading += Math.PI;
                pd.mesh.position.set(pd.x, 0, pd.z);
                pd.mesh.rotation.y = pd.heading;
                pd.chatT -= dt;
                if (pd.chatT <= 0) {
                    pd.chatT = rnd(8, 25);
                    if (dist2(pd.x, pd.z, P.x, P.z) < 10) toast('Ped: ' + pick(PED_LINES), 2.5);
                }
                // flee from shots / fast cars
                if (dist2(pd.x, pd.z, P.x, P.z) < 6 && P.inCar && Math.abs(P.inCar.speed) > 10) pd.heading += Math.PI;
            });

            /* ----- interact (E) ----- */
            if (input.interact) {
                input.interact = false;
                if (S.inInterior && S.inInterior.interior && S.inInterior.interior.stations) {
                    var handled = false;
                    S.inInterior.interior.stations.forEach(function (st) {
                        if (dist2(P.x, P.z, st.x, st.z) < 4) {
                            handled = true;
                            if (st.name === 'wardrobe') { P.outfit = (P.outfit + 1) % OUTFITS.length; save.outfit = P.outfit; playerMesh.userData.body.material = standard(OUTFITS[P.outfit].jacket); persist(); toast('Outfit: ' + OUTFITS[P.outfit].name, 2); }
                            else if (st.name === 'bed') { P.hp = 100; S.battery = 100; toast('Rested. HP and battery full', 2); }
                            else if (st.name === 'garage') { toast('Garage: your cars are saved here', 2); }
                        }
                    });
                    if (handled) return;
                }
                if (S.inInterior) { exitInterior(); }
                else if (!inVehicle) {
                    var b = nearestBuilding(P.x, P.z, 8);
                    var prop = nearestProp(P.x, P.z, 6);
                    var carNear = nearestCar(P.x, P.z, 6);
                    if (b) { enterBuilding(b); }
                    else if (prop) {
                        if (prop.kind === 'vend') { if (S.money >= 10) { S.money -= 10; S.battery = 100; toast('Bought a drink. Battery full', 2); } else toast('Need $10', 2); }
                        else if (prop.kind === 'stall') { if (S.money >= 30) { S.money -= 30; P.hp = 100; toast('Bought food. HP full', 2); } else toast('Need $30', 2); }
                        else if (prop.kind === 'repair') { if (P.inCar) { if (S.money >= 60) { S.money -= 60; P.inCar.cond = 100; save.carCond[P.inCar.style] = 100; persist(); toast('Car repaired', 2); } else toast('Need $60', 2); } else toast('Bring a car to repair', 2); }
                        else if (prop.kind === 'atm') { S.atmHold = 1.5; toast('Robbing ATM...', 1.5); }
                    }
                    else if (carNear) {
                        P.inCar = carNear; carNear.speed = 0; S.hopT = 0.35;
                        addCrime(0.5, 'car theft');
                        if (!save.carCond[carNear.style]) save.carCond[carNear.style] = carNear.cond;
                        carNear.cond = save.carCond[carNear.style] || 100;
                        toast('Stole a ' + carNear.style, 2);
                    }
                    else if (dist2(P.x, P.z, heliState.x, heliState.z) < 7 && heliState.y < 2) { P.inHeli = true; toast('Flying! Space up, S down', 3); }
                    else {
                        var bb = boats.find(function (x) { return dist2(P.x, P.z, x.x, x.z) < 6; });
                        if (bb) { P.inBoat = bb; toast('Boat ride', 2); }
                    }
                } else if (P.inCar) {
                    S.hopT = 0.35;
                    var rp = nearestProp(P.x, P.z, 7);
                    if (rp && rp.kind === 'repair') { if (S.money >= 60) { S.money -= 60; P.inCar.cond = 100; save.carCond[P.inCar.style] = 100; persist(); toast('Car repaired', 2); } else toast('Need $60', 2); return; }
                    var c = P.inCar; P.inCar = null; P.x = c.x + 2; P.z = c.z; save.carCond[c.style] = c.cond; persist(); toast('Exited car', 1.5);
                } else if (P.inHeli) { P.inHeli = false; toast('Landed', 1.5); }
                else if (P.inBoat) { var bt = P.inBoat; P.inBoat = null; P.x = bt.x; P.z = bt.z - 3; }
            }
            // ATM robbery hold
            if (S.atmHold > 0) {
                S.atmHold -= dt;
                if (S.atmHold <= 0) { earn(400); addCrime(1, 'ATM robbery'); toast('ATM robbed: +$400', 2); }
            }
            // heist drill (hold E near vault door is handled by interact; use hold near building)
            if (!S.inInterior && !inVehicle) {
                var hb = nearestBuilding(P.x, P.z, 10);
                if (hb && hb.heist) {
                    if (input.up || input.down || input.left || input.right) {
                        S.drillHold += dt;
                        if (S.drillHold >= hb.heist.drill) {
                            S.drillHold = 0; earn(hb.heist.payout); addCrime(2, hb.heist.name);
                            S.missionsDone++; save.missionsDone = S.missionsDone;
                            toast(hb.heist.name + ' done! +$' + hb.heist.payout, 4);
                            hb.heist = null;
                        } else if (Math.floor(S.drillHold * 2) !== Math.floor((S.drillHold - dt) * 2)) {
                            toast(hb.heist.label + ' ' + Math.round(S.drillHold / hb.heist.drill * 100) + '%', 1);
                        }
                    } else S.drillHold = Math.max(0, S.drillHold - dt * 2);
                }
            }
            // armored truck heist
            if (!inVehicle && dist2(P.x, P.z, armored.x, armored.z) < 8 && (input.up || input.down || input.left || input.right)) {
                S.drillHold += dt;
                if (S.drillHold >= armored.drill) {
                    S.drillHold = 0; earn(armored.payout); addCrime(2, 'armored truck');
                    toast('Armored truck robbed! +$' + armored.payout, 4);
                    armored.x = rnd(-half, half); armored.z = rnd(-half, half);
                    armoredMesh.position.set(armored.x, 1.3, armored.z);
                }
            }

            /* ----- mission update ----- */
            if (S.mission) {
                missionMarker.visible = true;
                missionMarker.position.set(S.mission.dest.x, 0.2, S.mission.dest.z);
                missionMarker.rotation.y += dt * 2;
                var m = S.mission;
                var d = dist2(P.x, P.z, m.dest.x, m.dest.z);
                if (m.type === 'race') {
                    if (!P.inCar) toast('Get in a car for the race!', 1);
                    else if (d < 7) {
                        m.legs--;
                        if (m.legs <= 0) { earn(m.fare); S.missionsDone++; save.missionsDone = S.missionsDone; S.mission = null; S.missionCool = 10; toast('Race won! +$' + m.fare, 3); }
                        else { m.dest = { x: rnd(-half, half), z: rnd(-half, half) }; toast('Checkpoint! ' + m.legs + ' to go', 2); }
                    }
                }
                else if (m.type === 'taxi') {
                    if (m.stage === 'pickup' && d < 6) { m.stage = 'dropoff'; m.dest = { x: rnd(-half, half), z: rnd(-half, half) }; toast('Passenger in. Drive to the marker!', 3); }
                    else if (m.stage === 'dropoff' && d < 6) { earn(m.fare); S.missionsDone++; save.missionsDone = S.missionsDone; S.mission = null; S.missionCool = 10; toast('Fare paid +$' + m.fare, 3); }
                } else {
                    if (m.stage === 'pickup' && d < 6) { m.stage = 'dropoff'; m.dest = { x: rnd(-half, half), z: rnd(-half, half) }; toast('Package collected. Deliver it!', 3); }
                    else if (m.stage === 'dropoff' && d < 6) { earn(m.fare); S.missionsDone++; save.missionsDone = S.missionsDone; S.mission = null; S.missionCool = 10; toast('Delivery paid +$' + m.fare, 3); }
                }
            } else missionMarker.visible = false;

            /* road rage + follow car events */
            if (S.roadRage) {
                S.roadRage.t -= dt;
                if (S.roadRage.t <= 0) S.roadRage = null;
                else if (S.roadRage.car) { S.roadRage.car.heading = Math.atan2(-(P.x - S.roadRage.car.x), -(P.z - S.roadRage.car.z)); }
            }
            S.followT -= dt;
            if (S.followT <= 0 && cars.length > 4) {
                S.followT = rnd(20, 40);
                S.followCar = pick(cars.filter(function (c) { return c.kind === 'traffic'; }));
                if (S.followCar) toast('Follow the car for a bonus', 3);
            }
            if (S.followCar && dist2(P.x, P.z, S.followCar.x, S.followCar.z) < 8 && P.inCar) {
                earn(120); toast('Follow bonus +$120', 3); S.followCar = null;
            }

            /* ----- bullets ----- */
            for (var bi2 = bullets.length - 1; bi2 >= 0; bi2--) {
                var bl = bullets[bi2];
                bl.t -= dt;
                bl.x += -Math.sin(bl.heading) * 60 * dt;
                bl.z += -Math.cos(bl.heading) * 60 * dt;
                bl.mesh.position.set(bl.x, 1.2, bl.z);
                var hit = false;
                peds.forEach(function (pd) { if (!pd.dead && dist2(bl.x, bl.z, pd.x, pd.z) < 1.5) { pd.dead = true; pd.mesh.visible = false; hit = true; addCrime(1, 'shooting'); } });
                cars.forEach(function (c) { if (dist2(bl.x, bl.z, c.x, c.z) < 2) { c.cond = clamp(c.cond - 15, 0, 100); hit = true; addCrime(0.5, 'shooting car'); } });
                if (bl.t <= 0 || hit) { scene.remove(bl.mesh); bullets.splice(bi2, 1); }
            }

            /* ----- tornado / tsunami ----- */
            S.tornadoT -= dt;
            if (S.tornadoT <= 0 && !S.tornado) { S.tornado = { x: rnd(-half, half), z: rnd(-half, half), t: 25 }; toast('Tornado incoming!', 4); S.tornadoT = rnd(90, 150); }
            if (S.tornado) {
                S.tornado.t -= dt;
                tornadoMesh.visible = true;
                tornadoMesh.position.set(S.tornado.x, 0, S.tornado.z);
                tornadoMesh.rotation.y += dt * 4;
                S.tornado.x += Math.sin(S.time) * 3 * dt; S.tornado.z += Math.cos(S.time) * 3 * dt;
                if (dist2(P.x, P.z, S.tornado.x, S.tornado.z) < 10 && !P.inHeli) { P.hp -= 20 * dt; if (P.hp <= 0) { P.hp = 100; P.x = 0; P.z = 0; toast('Blown away! Respawned', 3); } }
                if (S.tornado.t <= 0) { S.tornado = null; tornadoMesh.visible = false; toast('Tornado passed', 2); }
            }
            S.tsunamiT -= dt;
            if (S.tsunamiT <= 0 && !S.tsunami) { S.tsunami = { t: 20 }; toast('Tsunami warning!', 4); S.tsunamiT = rnd(120, 180); }
            if (S.tsunami) {
                S.tsunami.t -= dt;
                tsunamiWall.visible = true;
                tsunamiWall.position.set(0, 3, BOUND + 30 - (20 - S.tsunami.t) * 2);
                if (P.z > BOUND - 30) { P.hp -= 10 * dt; if (P.hp <= 0) { P.hp = 100; P.z = 0; toast('Swept away! Respawned', 3); } }
                if (S.tsunami.t <= 0) { S.tsunami = null; tsunamiWall.visible = false; toast('Tsunami passed', 2); }
            }

            /* ----- camera ----- */
            var camBack = P.inCar ? 11 + Math.abs(P.inCar.speed) * 0.12 : (P.inHeli ? 16 : 8);
            var camH = P.inHeli ? heliState.y + 7 : 5.5;
            var tx = P.x + Math.sin(P.heading) * camBack;
            var tz = P.z + Math.cos(P.heading) * camBack;
            camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 5);
            camera.position.z += (tz - camera.position.z) * Math.min(1, dt * 5);
            camera.position.y += (camH - camera.position.y) * Math.min(1, dt * 4);
            camera.lookAt(P.x - Math.sin(P.heading) * 6, 1.2, P.z - Math.cos(P.heading) * 6);

            hudT -= dt;
            if (hudT <= 0) { hudT = 0.1; updateHUD(); }
        }

        var api = {
            over: false,
            update: update,
            getCoins: function () { return S.earned; },
            getState: function () {
                return { x: P.x, z: P.z, money: S.money, wanted: S.wanted, missionsDone: S.missionsDone, battery: S.battery, inInterior: !!S.inInterior, inCar: !!P.inCar, inHeli: !!P.inHeli };
            },
            debug: function () { return { S: S, P: P, cars: cars, buildings: buildings, peds: peds, start: function () {}, phoneToggle: function () { phoneOpen = !phoneOpen; phoneEl.style.display = phoneOpen ? 'block' : 'none'; } }; }
        };
        try { window.Vespera3DDebug = api.debug; } catch (e) {}
        return api;
    }

    /* ---------------- New Year Rush ---------------- */
    function createSnowRush(ctx) {
        var scene = ctx.scene, camera = ctx.camera;
        scene.background = new THREE.Color(0x120a2a);
        scene.fog = new THREE.FogExp2(0x1a0f3a, 0.014);
        camera.position.set(0, 3.2, 8);
        camera.lookAt(0, 1, -12);

        scene.add(new THREE.AmbientLight(0xc9b8ff, 1.1));
        var moonLight = new THREE.DirectionalLight(0xcfe6ff, 1.4);
        moonLight.position.set(-8, 16, 8);
        scene.add(moonLight);
        var redGlow = new THREE.PointLight(0xffb347, 2.2, 50);
        redGlow.position.set(1, 3, 2);
        scene.add(redGlow);

        function neon(color, intensity) {
            return new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: intensity == null ? 1 : intensity, roughness: 0.4, metalness: 0.35 });
        }
        function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }

        // Moon and stars.
        var moon = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 16), new THREE.MeshBasicMaterial({ color: 0xe8f2ff }));
        moon.position.set(-30, 28, -160);
        scene.add(moon);
        var starPts = [];
        for (var si = 0; si < 500; si++) starPts.push((Math.random() - 0.5) * 220, Math.random() * 90, -60 - Math.random() * 240);
        var starGeo = new THREE.BufferGeometry();
        starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPts, 3));
        scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbfe0ff, size: 0.55, transparent: true, opacity: 0.85 })));

        // Falling snow.
        var snowPos = [];
        var SNOW_COUNT = isMobileDevice ? 420 : 800;
        for (var sni = 0; sni < SNOW_COUNT; sni++) snowPos.push((Math.random() - 0.5) * 70, Math.random() * 40 - 6, -Math.random() * 130 + 8);
        var snowGeo = new THREE.BufferGeometry();
        snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(snowPos, 3));
        var snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffd166, size: 0.24, transparent: true, opacity: 0.9, depthWrite: false }));
        scene.add(snow);

        // Snow banks.
        var bankMat = new THREE.MeshStandardMaterial({ color: 0x2a1a52, roughness: 0.9, metalness: 0.05 });
        [-1, 1].forEach(function (side) {
            var bank = box(18, 6, 320, bankMat);
            bank.position.set(side * 24, -3, -140);
            scene.add(bank);
        });

        // Midnight light towers along the banks.
        var trees = [];
        function makeTree() {
            var g = new THREE.Group();
            var pole = box(0.22, 6.2, 0.22, new THREE.MeshStandardMaterial({ color: 0x2a1a52, metalness: 0.5, roughness: 0.4 }));
            pole.position.y = 3.1; g.add(pole);
            var core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 0), neon(0xff6fd0, 1.4));
            core.position.y = 6.8; g.add(core);
            var cols = [0xffd166, 0x6fdcff, 0xc9a0ff];
            for (var k = 0; k < 9; k++) {
                var a = k / 9 * Math.PI * 2;
                var ray = box(0.09, 2.4, 0.09, neon(cols[k % cols.length], 1.3));
                ray.position.set(Math.cos(a) * 1.3, 6.8 + Math.sin(a) * 1.3, 0);
                ray.rotation.z = a - Math.PI / 2;
                g.add(ray);
            }
            return g;
        }
        for (var ti = 0; ti < 14; ti++) {
            var tree = makeTree();
            var tx = (ti % 2 === 0 ? -1 : 1) * (14 + Math.random() * 6);
            tree.position.set(tx, 0, -20 - ti * 18);
            scene.add(tree);
            trees.push({ mesh: tree, x: tx, dist: 20 + ti * 18 });
        }

        // Sleigh.
        var sleigh = new THREE.Group();
        var sleighMat = new THREE.MeshStandardMaterial({ color: 0x6a35c0, metalness: 0.45, roughness: 0.3, emissive: 0x2a0a4a, emissiveIntensity: 0.25 });
        var body = box(2.2, 0.8, 3.4, sleighMat); body.position.y = 0.8; sleigh.add(body);
        var seat = box(1.9, 0.35, 1.1, new THREE.MeshStandardMaterial({ color: 0x2a1a4a })); seat.position.set(0, 1.3, 0.3); sleigh.add(seat);
        var sack = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.8 }));
        sack.scale.set(1, 1.1, 0.9); sack.position.set(0, 1.5, 1.0); sleigh.add(sack);
        var runnerMat = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.8, roughness: 0.25 });
        [-1, 1].forEach(function (side) {
            var runner = box(0.12, 0.12, 3.8, runnerMat);
            runner.position.set(side * 1.05, 0.25, 0);
            sleigh.add(runner);
            var rail = box(0.1, 0.5, 0.1, runnerMat);
            rail.position.set(side * 1.05, 0.5, -1.5);
            sleigh.add(rail);
        });
        var glow = new THREE.PointLight(0xffd166, 2, 22);
        glow.position.set(0, 1.5, 0);
        sleigh.add(glow);
        scene.add(sleigh);

        var obstacles = [], gifts = [], sparks = [];
        var iceMat = new THREE.MeshStandardMaterial({ color: 0x8fdcff, emissive: 0x2a6b8a, emissiveIntensity: 0.8, metalness: 0.45, roughness: 0.25, transparent: true, opacity: 0.9 });
        var giftMats = [0xffb347, 0x9b5cff, 0x2ff6ff, 0xff6fd0];

        function spawnIce() {
            var m = new THREE.Mesh(new THREE.OctahedronGeometry(0.7 + Math.random() * 1.1, 0), iceMat);
            m.position.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 7 + 2.5, -110 - Math.random() * 40);
            m.userData.r = 1.1;
            m.userData.spin = (Math.random() - 0.5) * 2;
            scene.add(m); obstacles.push(m);
        }
        function spawnGift() {
            var g = new THREE.Group();
            var col = giftMats[Math.floor(Math.random() * giftMats.length)];
            var core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.7, metalness: 0.3 }));
            g.add(core);
            var ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 6, 18), neon(0xffd166, 1.1));
            ring.rotation.x = Math.PI / 2; g.add(ring);
            g.position.set((Math.random() - 0.5) * 15, (Math.random() - 0.5) * 7 + 2.5, -95 - Math.random() * 60);
            scene.add(g); gifts.push(g);
        }
        function blastAt(x, y, z, color) {
            var m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
            m.position.set(x, y, z); scene.add(m);
            sparks.push({ mesh: m, life: 0.35, max: 0.35 });
        }
        function removeFrom(list, i) { scene.remove(list[i]); list.splice(i, 1); }

        for (var a = 0; a < (snowStorm ? 9 : 5); a++) spawnIce();
        for (var b2 = 0; b2 < 4; b2++) spawnGift();

        var candyGates = [], bossProjectiles = [], boss = null;
        var stormT = snowStorm ? 2 : 20, stormActive = snowStorm ? 9 : 0, candyT = snowStorm ? 4 : 7, boostT = 0;
        var bossActive = false, bossDefeated = false, bossT = 0, bossFireT = 0;

        function spawnCandyGate() {
            var g = new THREE.Group();
            var white = new THREE.MeshStandardMaterial({ color: 0xffe6a8, roughness: 0.4 });
            var red = new THREE.MeshStandardMaterial({ color: 0x8a4bd6, roughness: 0.45 });
            [-2.2, 2.2].forEach(function (side) {
                var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 8), white);
                pole.position.set(side, 3, 0); g.add(pole);
                for (var r = 1; r <= 5; r++) {
                    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.055, 6, 14), red);
                    ring.rotation.x = Math.PI / 2; ring.position.set(side, r, 0); g.add(ring);
                }
            });
            var bar = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.3, 0.34), red);
            bar.position.set(0, 6, 0); g.add(bar);
            var lights = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.08, 0.1), neon(0xffd166, 1.4));
            lights.position.set(0, 5.82, 0.18); g.add(lights);
            var gx = (Math.random() - 0.5) * 8;
            g.position.set(gx, 0, -110 - Math.random() * 30);
            scene.add(g);
            candyGates.push({ group: g, x: gx, used: false });
        }

        function spawnGrinchBoss() {
            var g = new THREE.Group();
            var green = new THREE.MeshStandardMaterial({ color: 0x4a2a8a, emissive: 0x1a0a3a, emissiveIntensity: 0.5, roughness: 0.6 });
            var sled = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 2.2), new THREE.MeshStandardMaterial({ color: 0x4a1a1a, metalness: 0.4, roughness: 0.4 }));
            sled.position.y = 1; g.add(sled);
            var body = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 10), green);
            body.scale.set(1, 1.15, 0.85); body.position.set(0, 2.1, 0); g.add(body);
            var head = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), green);
            head.position.set(0, 3.2, -0.2); g.add(head);
            var hat = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xffd166 }));
            hat.position.set(0, 3.9, -0.2); g.add(hat);
            var sack = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffb347 }));
            sack.position.set(-1.2, 1.8, 0.4); g.add(sack);
            var eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
            [-0.24, 0.24].forEach(function (ex) {
                var eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), eyeMat);
                eye.position.set(ex, 3.25, -0.75); g.add(eye);
            });
            g.position.set(0, 0, -60);
            g.userData.baseX = 0;
            scene.add(g);
            boss = g;
            bossActive = true;
            bossT = 12;
            bossFireT = 0.8;
            tone(120, 0.5, 'sawtooth', 0.1, 50);
            tone(180, 0.4, 'square', 0.06, 90);
        }

        var snowStorm = !!(ctx.options && ctx.options.snowStorm);
        var elapsed = 0, speed = 24, iceT = 0, giftT = 0, score = 0, combo = 1, comboT = 0;

        function update(dt) {
            elapsed += dt;
            var baseSpeed = Math.min(74, (snowStorm ? 28 : 24) + elapsed * 1.04);
            speed = baseSpeed * (boostT > 0 ? 1.32 : 1) * (stormActive > 0 ? (snowStorm ? 1.14 : 1.08) : 1);
            score += dt * 12 * combo;
            if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 1; }
            if (boostT > 0) boostT = Math.max(0, boostT - dt);
            if (stormActive > 0) stormActive = Math.max(0, stormActive - dt);
            stormT -= dt;
            if (stormT <= 0) { stormT = snowStorm ? 14 + Math.random() * 5 : 24 + Math.random() * 6; stormActive = snowStorm ? 10 : 7; tone(220, 0.25, 'triangle', 0.05, 120); }
            scene.fog.density = stormActive > 0 ? 0.024 : 0.014;
            snow.material.size = stormActive > 0 ? 0.42 : 0.22;
            candyT -= dt;
            if (candyT <= 0) { candyT = 9 + Math.random() * 4; spawnCandyGate(); }
            if (elapsed > (snowStorm ? 28 : 42) && !bossActive && !bossDefeated) spawnGrinchBoss();

            var tx = sleigh.position.x, ty = sleigh.position.y;
            if (input.left) tx -= dt * 30;
            if (input.right) tx += dt * 30;
            if (input.up) ty += dt * 26;
            if (input.down) ty -= dt * 26;
            if (input.pointerActive) { tx = input.pointerX * 9; ty = -input.pointerY * 5 + 2.5; }
            if (tx < -9) tx = -9; if (tx > 9) tx = 9;
            if (ty < -1) ty = -1; if (ty > 8) ty = 8;
            sleigh.position.x += (tx - sleigh.position.x) * Math.min(1, dt * 14);
            sleigh.position.y += (ty - sleigh.position.y) * Math.min(1, dt * 14);
            sleigh.rotation.z = (tx - sleigh.position.x) * -0.25;
            sleigh.rotation.x = (ty - sleigh.position.y) * 0.12;

            // Snowfall.
            var sp = snowGeo.attributes.position.array;
            for (var s2 = 0; s2 < SNOW_COUNT; s2++) {
                sp[s2 * 3 + 1] -= (4 + (s2 % 5)) * dt;
                sp[s2 * 3 + 2] += speed * 0.55 * dt;
                if (sp[s2 * 3 + 1] < -6) sp[s2 * 3 + 1] = 34;
                if (sp[s2 * 3 + 2] > 10) { sp[s2 * 3 + 2] = -130; sp[s2 * 3] = (Math.random() - 0.5) * 70; }
            }
            snowGeo.attributes.position.needsUpdate = true;

            // Trees recycle.
            for (var tr = 0; tr < trees.length; tr++) {
                var tree = trees[tr];
                tree.mesh.position.z += speed * dt;
                if (tree.mesh.position.z > 16) {
                    tree.mesh.position.z = -190 - Math.random() * 30;
                    tree.mesh.position.x = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 6);
                }
            }

            iceT += dt;
            if (iceT > Math.max(0.5, 1.2 - elapsed * 0.01)) { iceT = 0; spawnIce(); }
            giftT += dt;
            if (giftT > 1.4) { giftT = 0; spawnGift(); }

            for (var o = obstacles.length - 1; o >= 0; o--) {
                var ob = obstacles[o];
                ob.position.z += speed * dt;
                ob.rotation.x += ob.userData.spin * dt;
                ob.rotation.y += ob.userData.spin * dt * 0.7;
                if (ob.position.z > 12) { removeFrom(obstacles, o); continue; }
                if (ob.position.distanceTo(sleigh.position) < ob.userData.r + 1.0) {
                    blastAt(ob.position.x, ob.position.y, ob.position.z, 0x8fdcff);
                    endGame(Math.round(score * (snowStorm ? 1.5 : 1)));
                    return;
                }
            }
            for (var g2 = gifts.length - 1; g2 >= 0; g2--) {
                var gift = gifts[g2];
                gift.position.z += speed * dt;
                gift.rotation.y += dt * 2.4;
                if (gift.position.z > 12) { removeFrom(gifts, g2); continue; }
                if (gift.position.distanceTo(sleigh.position) < 2.2) {
                    score += 100 * combo; combo = Math.min(5, combo + 0.4); comboT = 3.5;
                    blastAt(gift.position.x, gift.position.y, gift.position.z, 0xffd166);
                    removeFrom(gifts, g2);
                }
            }
            for (var cg = candyGates.length - 1; cg >= 0; cg--) {
                var gate = candyGates[cg];
                gate.group.position.z += speed * dt;
                if (gate.group.position.z > 14) { scene.remove(gate.group); candyGates.splice(cg, 1); continue; }
                if (!gate.used && Math.abs(gate.group.position.z) < 2.5 && Math.abs(sleigh.position.x - gate.x) < 2.2) {
                    gate.used = true;
                    boostT = 2.6;
                    score += 250 * combo;
                    combo = Math.min(5, combo + 0.5); comboT = 4;
                    blastAt(sleigh.position.x, sleigh.position.y, -2, 0xffd166);
                    tone(880, 0.14, 'triangle', 0.06, 1320);
                }
            }

            if (bossActive && boss) {
                bossT -= dt;
                boss.position.x += (sleigh.position.x * 0.7 - boss.position.x) * Math.min(1, dt * 1.8);
                boss.position.y = 2.5 + Math.sin(elapsed * 2) * 0.4;
                boss.rotation.z = Math.sin(elapsed * 2.4) * 0.08;
                bossFireT -= dt;
                if (bossFireT <= 0) {
                    bossFireT = 1.1;
                    var proj = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), iceMat);
                    proj.position.copy(boss.position);
                    proj.position.y += 3.2;
                    scene.add(proj);
                    var dx = sleigh.position.x - proj.position.x;
                    var dy = sleigh.position.y - proj.position.y;
                    var dz = 4 - proj.position.z;
                    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
                    bossProjectiles.push({ mesh: proj, vx: dx / len * 30, vy: dy / len * 30, vz: dz / len * 30 });
                    tone(140, 0.1, 'square', 0.04, 90);
                }
                if (bossT <= 0) {
                    scene.remove(boss);
                    boss = null;
                    bossActive = false;
                    bossDefeated = true;
                    score += 2000;
                    combo = Math.min(5, combo + 1); comboT = 4;
                    tone(660, 0.4, 'triangle', 0.08, 990);
                }
            }
            for (var bp2 = bossProjectiles.length - 1; bp2 >= 0; bp2--) {
                var pr = bossProjectiles[bp2];
                pr.mesh.position.x += pr.vx * dt;
                pr.mesh.position.y += pr.vy * dt;
                pr.mesh.position.z += pr.vz * dt;
                pr.mesh.rotation.x += dt * 4;
                if (pr.mesh.position.z > 15 || pr.mesh.position.y < -8) { scene.remove(pr.mesh); bossProjectiles.splice(bp2, 1); continue; }
                if (pr.mesh.position.distanceTo(sleigh.position) < 1.2) {
                    blastAt(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z, 0x8fdcff);
                    endGame(Math.round(score * (snowStorm ? 1.5 : 1)));
                    return;
                }
            }

            for (var s3 = sparks.length - 1; s3 >= 0; s3--) {
                var sp2 = sparks[s3];
                sp2.life -= dt;
                var p = 1 - sp2.life / sp2.max;
                sp2.mesh.scale.setScalar(1 + p * 5);
                sp2.mesh.material.opacity = Math.max(0, 0.9 * (1 - p));
                if (sp2.life <= 0) removeFrom(sparks, s3);
            }

            camera.position.x += (sleigh.position.x * 0.55 - camera.position.x) * Math.min(1, dt * 4);
            camera.position.y += (sleigh.position.y * 0.4 + 3.4 - camera.position.y) * Math.min(1, dt * 4);
            camera.lookAt(sleigh.position.x * 0.45, sleigh.position.y * 0.5 + 1.2, -14);
            var snowStatus = 'NEW YEAR RUSH · ' + Math.round(score) + ' PTS · x' + combo.toFixed(1);
            if (boostT > 0) snowStatus += ' · BOOST';
            if (stormActive > 0) snowStatus += ' · CONFETTI STORM';
            if (bossActive) snowStatus += ' · MIDNIGHT ' + Math.ceil(bossT) + 's';
            if (snowStorm) snowStatus += ' · MIDNIGHT MODE ×1.5';
            setHud(Math.round(score), snowStatus);
        }

        return {
            over: false,
            update: update,
            getScore: function () { return score; },
            lockPointer: function () { if (pointerCanvas) { ensureAudio(); try { pointerCanvas.focus(); pointerCanvas.requestPointerLock(); } catch (e) {} } },
            isPointerLocked: function () { return document.pointerLockElement === pointerCanvas; }
        };
    }


    function factoryFor(gameId, opts) {
        if (gameId === 1 && opts && opts.cityMode) return createCity;
        return factories[gameId];
    }

    var factories = {
        1: createRacer,
        2: createTunnel,
        3: createStack,
        7: createSnowRush,
        30: createVespera3D,
    };

    function resetScene() {
        if (scene) disposeObject(scene);
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x05020c);
    }

    function resize() {
        if (!container || !renderer || !camera) return;
        var w = container.clientWidth || 1;
        var h = container.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        if (active && active.onResize) active.onResize(w, h);
    }

    function bindInput() {
        var KEY_LEFT = ['ArrowLeft', 'a', 'A'];
        var KEY_RIGHT = ['ArrowRight', 'd', 'D'];
        var KEY_UP = ['ArrowUp', 'w', 'W'];
        var KEY_DOWN = ['ArrowDown', 's', 'S'];
        var KEY_GEAR_DOWN = ['q', 'Q'];
        var KEY_GEAR_UP = ['e', 'E'];
        var KEY_DRIFT = []; // Drifting is automatic; the mobile Drift button still forces it.
        var KEY_NITRO = ['n', 'N', 'Shift', 'ShiftLeft', 'ShiftRight'];
        var KEY_CAMERA = ['c', 'C'];
        var KEY_FSD = ['f', 'F'];
        var KEY_HONK = ['h', 'H'];
        var KEY_RELOAD = ['r', 'R'];
        var KEY_MELEE = ['v', 'V'];
        var KEY_INTERACT = ['e', 'E'];
        var KEY_BANDAGE = ['b', 'B'];

        function down(e) {
            if (isTypingTarget(e)) return;
            if (KEY_LEFT.indexOf(e.key) >= 0) input.left = true;
            if (KEY_RIGHT.indexOf(e.key) >= 0) input.right = true;
            if (KEY_UP.indexOf(e.key) >= 0) input.up = true;
            if (KEY_DOWN.indexOf(e.key) >= 0) {
                input.down = true;
                input.brake = true;
            }
            if (KEY_GEAR_DOWN.indexOf(e.key) >= 0) { if (!e.repeat) input.gearDown = true; }
            if (KEY_GEAR_UP.indexOf(e.key) >= 0) { if (!e.repeat) input.gearUp = true; }
            if (KEY_DRIFT.indexOf(e.key) >= 0) input.drift = true;
            if (KEY_NITRO.indexOf(e.key) >= 0) input.nitro = true;
            if (KEY_CAMERA.indexOf(e.key) >= 0) { if (!e.repeat) input.cameraCycle = true; e.preventDefault(); }
            if (KEY_FSD.indexOf(e.key) >= 0) { if (!e.repeat) input.fsdToggle = true; e.preventDefault(); }
            if (KEY_HONK.indexOf(e.key) >= 0) { if (!e.repeat) input.honk = true; e.preventDefault(); }
            if (KEY_RELOAD.indexOf(e.key) >= 0) {
                if (lastGameId === 1) { if (!e.repeat) input.rayTraceToggle = true; }
                else if (!e.repeat) input.reload = true;
            }
            if (KEY_MELEE.indexOf(e.key) >= 0) { if (!e.repeat) input.melee = true; }
            if (KEY_INTERACT.indexOf(e.key) >= 0) { if (!e.repeat) input.interact = true; }
            if (KEY_BANDAGE.indexOf(e.key) >= 0) { if (!e.repeat) input.bandage = true; }
            if (e.key === '1') { if (!e.repeat) input.weapon = 1; }
            if (e.key === '2') { if (!e.repeat) input.weapon = 2; }
            if (e.key === '3') { if (!e.repeat) input.weapon = 3; }
            if (e.key === ' ') { input.jump = true; input.tapQueued = true; if (!e.repeat) input.fly = true; e.preventDefault(); }
            else if (e.key === 'Enter') { input.tapQueued = true; e.preventDefault(); }
            if (KEY_LEFT.indexOf(e.key) >= 0 || KEY_RIGHT.indexOf(e.key) >= 0 || KEY_UP.indexOf(e.key) >= 0 || KEY_DOWN.indexOf(e.key) >= 0 || KEY_GEAR_DOWN.indexOf(e.key) >= 0 || KEY_GEAR_UP.indexOf(e.key) >= 0) e.preventDefault();
        }
        function up(e) {
            if (KEY_LEFT.indexOf(e.key) >= 0) input.left = false;
            if (KEY_RIGHT.indexOf(e.key) >= 0) input.right = false;
            if (KEY_UP.indexOf(e.key) >= 0) input.up = false;
            if (KEY_DOWN.indexOf(e.key) >= 0) {
                input.down = false;
                input.brake = false;
            }
            if (KEY_DRIFT.indexOf(e.key) >= 0) input.drift = false;
            if (KEY_NITRO.indexOf(e.key) >= 0) input.nitro = false;
            if (e.key === ' ') input.jump = false;
            // Gear shifts are consumed by the game loop; a quick tap must still
            // register, so keyup does not clear the queued shift.
        }
        function isTypingTarget(e) {
            var target = e && e.target;
            if (!target) return false;
            var tag = String(target.tagName || '').toLowerCase();
            return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
        }
        function releaseAll() {
            input.left = false; input.right = false;
            input.up = false; input.down = false; input.brake = false;
            input.gearDown = false; input.gearUp = false;
            input.drift = false;
            input.nitro = false;
            input.fsdToggle = false;
            input.rayTraceToggle = false;
            input.fly = false;
            input.pointerActive = false; input.tapQueued = false; input.honk = false;
        }
        listen(global, 'keydown', down);
        listen(global, 'keyup', up);
        listen(global, 'blur', releaseAll);

        var el = renderer.domElement;
        function pos(e) {
            var r = el.getBoundingClientRect();
            if (!r.width || !r.height) return;
            input.pointerX = ((e.clientX - r.left) / r.width) * 2 - 1;
            input.pointerY = ((e.clientY - r.top) / r.height) * 2 - 1;
        }
        listen(el, 'pointerdown', function (e) {
            input.pointerActive = true;
            input.tapQueued = true;
            pos(e);
            try { if (el.setPointerCapture) el.setPointerCapture(e.pointerId); } catch (err) {}
        });
        listen(el, 'pointermove', function (e) { if (input.pointerActive) pos(e); });
        listen(el, 'pointerup', function () { input.pointerActive = false; });
        listen(el, 'pointercancel', function () { input.pointerActive = false; });
        listen(el, 'pointerleave', function () { input.pointerActive = false; });
    }

    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', function () {
            if (!audioMuteHandler) return;
            audioMuteHandler(!document.hidden && soundEnabled && !!active && !active.over && !paused);
        });
    }
    if (typeof global.addEventListener === 'function') {
        global.addEventListener('pagehide', function () {
            if (audioCleanup) {
                try { audioCleanup(); } catch (e) {}
                audioCleanup = null;
                audioMuteHandler = null;
            }
        });
    }

    function loop() {
        raf = requestAnimationFrame(loop);
        // Browsers throttle hidden tabs already; skip the work entirely too.
        if (document.hidden) return;
        var frameNow = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
        // Always target up to 60 FPS. Low-power devices still use adaptive
        // resolution, but are never capped at 30 FPS.
        var minFrameMs = 15.5;
        if (lastFrameNow && frameNow - lastFrameNow < minFrameMs) return;
        var dt = lastFrameNow
            ? Math.min(0.05, (frameNow - lastFrameNow) / 1000)
            : Math.min(clock.getDelta(), 0.05);
        lastFrameNow = frameNow;
        fpsTime += dt;
        fpsFrames++;
        if (fpsTime >= 1) {
            var fps = fpsFrames / fpsTime;
            lastFps = fps;
            if (fps < 45) lowFpsTime += fpsTime;
            else lowFpsTime = 0;
            if (lowFpsTime >= 2 && motionBlurEnabled && !motionBlurAutoOff) {
                motionBlurAutoOff = true;
                resetMotionBlurHistory();
            }
            if (lowFpsTime >= 3 && !thermalSaver) {
                thermalSaver = true;
                shadowQuality = false;
                if (renderer) {
                    renderer.shadowMap.enabled = false;
                }
                motionBlurEnabled = false;
                motionBlurAutoOff = true;
                adaptiveScale = Math.min(adaptiveScale, 0.75);
                applyPixelRatio();
            }
            adaptiveCooldown = Math.max(0, adaptiveCooldown - fpsTime);
            if (!autoGraphics) {
                adaptiveTransition = null;
            } else if (adaptiveTransition) {
                // Hold the current resolution briefly, render a blended scale,
                // then settle on the target. This avoids reallocating the drawing
                // buffer every time FPS wobbles.
                adaptiveTransition.t += fpsTime;
                if (!adaptiveTransition.mid && adaptiveTransition.t >= 0.5) {
                    adaptiveScale = (adaptiveTransition.from + adaptiveTransition.to) / 2;
                    applyPixelRatio();
                    adaptiveTransition.mid = true;
                }
                if (adaptiveTransition.t >= 1) {
                    adaptiveScale = adaptiveTransition.to;
                    applyPixelRatio();
                    adaptiveTransition = null;
                }
            } else if (adaptiveCooldown <= 0 && !(active && active.isCinematic && active.isCinematic())) {
                if (fps < 56 && adaptiveScale > 0.2) {
                    beginResolutionTransition(Math.max(0.2, adaptiveScale - 0.1));
                } else if (fps > 58 && adaptiveScale < 1) {
                    beginResolutionTransition(Math.min(1, adaptiveScale + 0.05));
                }
            }
            updatePerfHud(fps);
            fpsTime = 0;
            fpsFrames = 0;
        }
        if (active && running && !active.over && !paused) {
            playedSeconds += dt;
            active.update(dt);
        }
        if (renderer && scene && camera) {
            var shouldRender = true;
            if (active && active.isCinematic && active.isCinematic()) {
                var nowCinema = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
                if (nowCinema - lastCinemaFrame < 15.0) shouldRender = false;
                else lastCinemaFrame = nowCinema;
            }
            if (shouldRender) renderFrame();
            if (pendingFrameCapture) {
                pendingFrameCapture = false;
                if (active && active.captureFrame) {
                    try { lastCapturedFrame = active.captureFrame(); } catch (e) { lastCapturedFrame = null; }
                }
            }
        }
    }

    async function start(gameId, containerEl, opts) {
        stop();
        var myStartToken = ++startToken;
        paused = false;
        if (typeof THREE === 'undefined') {
            containerEl.innerHTML = '<p style="padding:40px;text-align:center;color:#fff">3D engine failed to load. Check your connection and refresh.</p>';
            return;
        }
        container = containerEl;
        lastGameId = gameId;
        lastStartOpts = opts || null;
        gameMeta = { name: 'Game', onScore: null, onGameOver: null, onCoins: null };
        if (opts) {
            if (opts.name) gameMeta.name = opts.name;
            if (opts.onScore) gameMeta.onScore = opts.onScore;
            if (opts.onGameOver) gameMeta.onGameOver = opts.onGameOver;
            if (opts.onCoins) gameMeta.onCoins = opts.onCoins;
        }

        input.left = false; input.right = false; input.up = false; input.down = false;
        input.brake = false;
        input.pointerActive = false; input.pointerX = 0; input.pointerY = 0; input.tapQueued = false;
        input.honk = false; input.jump = false; input.reload = false; input.melee = false; input.interact = false; input.weapon = 0; input.bandage = false;
        playedSeconds = 0;

        resetScene();
        try {
            // WebGPU when available (LFGPU falls back to WebGL automatically).
            renderer = global.LFGPU
                ? await global.LFGPU.createRenderer({ antialias: !lowPowerDevice && (global.devicePixelRatio || 1) <= 1, powerPreference: 'high-performance' })
                : new THREE.WebGLRenderer({ antialias: !lowPowerDevice && (global.devicePixelRatio || 1) <= 1, powerPreference: 'high-performance' });
        } catch (glError) {
            container.innerHTML = '<div style="padding:40px;text-align:center;color:#eafaff;font:600 14px system-ui,sans-serif">' +
                '<h2 style="margin:0 0 8px">3D graphics are not available</h2>' +
                '<p style="color:rgba(220,240,250,.6)">This browser or computer does not support WebGL or WebGPU. Try Chrome, Edge, Firefox or Safari with hardware acceleration enabled.</p>' +
                '</div>';
            running = false;
            return;
        }
        if (myStartToken !== startToken) return; // a newer start()/stop() superseded this one
        renderer.shadowMap.enabled = !isMobileDevice && !lowPowerDevice;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.setPixelRatio(effectivePixelRatio());
        renderer.setSize(container.clientWidth || 1, container.clientHeight || 1, false);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.touchAction = 'none';
        container.appendChild(renderer.domElement);

        camera = new THREE.PerspectiveCamera(65, 1, 0.1, isMobileDevice ? 360 : 520);
        resize();
        resizeObs = new ResizeObserver(resize);
        resizeObs.observe(container);

        clock = new THREE.Clock();
        lastFrameNow = 0;
        thermalSaver = false;
        resetMotionBlurHistory();
        lastCinemaFrame = 0;
        motionBlurAutoOff = isMobileDevice;
        lowFpsTime = 0;
        var factory = factoryFor(gameId, lastStartOpts);
        active = factory ? factory({ scene: scene, camera: camera, input: input, options: opts || {}, renderer: renderer, container: container }) : null;
        if (!active) return;

        resize();
        bindInput();
        running = true;
        raf = requestAnimationFrame(loop);
    }

    function restart() {
        if (!container || !renderer || !lastGameId) return false;
        running = false;
        paused = false;
        playedSeconds = 0;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        for (var i = 0; i < cleanupFns.length; i++) {
            try { cleanupFns[i](); } catch (e) {}
        }
        cleanupFns = [];
        if (audioCleanup) { try { audioCleanup(); } catch (e) {} audioCleanup = null; }
        audioMuteHandler = null;
        active = null;
        if (scene) disposeObject(scene);
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x05020c);
        camera = new THREE.PerspectiveCamera(65, 1, 0.1, isMobileDevice ? 360 : 520);
        input.left = false; input.right = false; input.up = false; input.down = false;
        input.brake = false; input.gearDown = false; input.gearUp = false;
        input.drift = false; input.nitro = false; input.fsdToggle = false; input.rayTraceToggle = false;
        input.pointerActive = false; input.pointerX = 0; input.pointerY = 0; input.tapQueued = false;
        input.honk = false; input.jump = false; input.reload = false; input.melee = false; input.interact = false; input.weapon = 0; input.bandage = false;
        clock = new THREE.Clock();
        resetMotionBlurHistory();
        resize();
        var factory = factoryFor(lastGameId, lastStartOpts);
        active = factory ? factory({ scene: scene, camera: camera, input: input, options: lastStartOpts || {}, renderer: renderer, container: container }) : null;
        if (!active) return false;
        resize();
        bindInput();
        running = true;
        raf = requestAnimationFrame(loop);
        return true;
    }

    function stop() {
        startToken++;
        lastFrameNow = 0;
        thermalSaver = false;
        running = false;
        paused = false;
        playedSeconds = 0;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        for (var i = 0; i < cleanupFns.length; i++) {
            try { cleanupFns[i](); } catch (e) {}
        }
        cleanupFns = [];
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        if (audioCleanup) { try { audioCleanup(); } catch (e) {} audioCleanup = null; }
        active = null;
        if (renderer) {
            try { if (renderer.forceContextLoss) renderer.forceContextLoss(); } catch (e) {}
            try { renderer.dispose(); } catch (e) {}
            var el = renderer.domElement;
            if (el && el.parentNode) el.parentNode.removeChild(el);
            renderer = null;
        }
        if (scene) { disposeObject(scene); scene = null; }
        if (motionBlurTargets) { motionBlurTargets.forEach(function (t) { t.dispose(); }); motionBlurTargets = null; }
        if (motionBlurMaterial) { try { motionBlurMaterial.dispose(); } catch (e) {} motionBlurMaterial = null; }
        if (motionBlurScene) { try { disposeObject(motionBlurScene); } catch (e) {} motionBlurScene = null; }
        motionBlurTargetSize = '';
        motionBlurHasPrev = false;
        camera = null;
        container = null;
        input.left = false; input.right = false; input.up = false; input.down = false;
        input.brake = false;
        input.pointerActive = false; input.tapQueued = false;
    }

    function setBrake(on) { input.brake = !!on; }
    function setThrottle(on) { input.up = !!on; }
    function setDrift(on) { input.drift = !!on; }
    function setNitro(on) { input.nitro = !!on; }
    function shiftGear(direction) {
        if (direction > 0) input.gearUp = true;
        else input.gearDown = true;
    }
    function effectivePixelRatio() {
        // Hard cap at 100% of the CSS viewport. Retina DPR is deliberately
        // ignored so the game never renders wasteful supersampled pixels.
        var base = 1;
        var requested = renderScale > 0 ? renderScale : 1;
        var ratio = base * requested * (autoGraphics ? adaptiveScale : 1);
        return Math.max(0.2, Math.min(1, ratio));
    }

    function applyPixelRatio() {
        if (!renderer || !container) return;
        renderer.setPixelRatio(effectivePixelRatio());
        renderer.setSize(container.clientWidth || 1, container.clientHeight || 1, false);
    }

    function beginResolutionTransition(target) {
        target = Math.max(0.2, Math.min(1, target));
        if (Math.abs(target - adaptiveScale) < 0.02) return;
        adaptiveTransition = { from: adaptiveScale, to: target, t: 0, mid: false };
        adaptiveCooldown = 2.5;
    }

    function resetMotionBlurHistory() {
        motionBlurHasPrev = false;
    }

    function ensureMotionBlurResources() {
        if (!renderer || !scene || !camera) return false;
        if (global.LFGPU && global.LFGPU.isWebGPU()) return false; // GLSL post pass is WebGL-only
        if (!motionBlurScene) {
            motionBlurMaterial = new THREE.ShaderMaterial({
                uniforms: {
                    currentTex: { value: null },
                    prevTex: { value: null },
                    amount: { value: 0.34 }
                },
                vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
                fragmentShader: 'uniform sampler2D currentTex; uniform sampler2D prevTex; uniform float amount; varying vec2 vUv; void main(){ vec4 c = texture2D(currentTex, vUv); vec4 p = texture2D(prevTex, vUv); gl_FragColor = mix(c, p, amount); }',
                depthTest: false,
                depthWrite: false,
                toneMapped: false
            });
            motionBlurScene = new THREE.Scene();
            motionBlurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), motionBlurMaterial);
            motionBlurScene.add(quad);
        }
        var size = new THREE.Vector2();
        renderer.getDrawingBufferSize(size);
        var key = Math.max(1, Math.floor(size.x)) + 'x' + Math.max(1, Math.floor(size.y));
        if (motionBlurTargetSize !== key || !motionBlurTargets) {
            if (motionBlurTargets) {
                motionBlurTargets.forEach(function (t) { t.dispose(); });
            }
            var opts = { depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
            motionBlurTargets = [
                new THREE.WebGLRenderTarget(Math.max(1, Math.floor(size.x * 0.55)), Math.max(1, Math.floor(size.y * 0.55)), opts),
                new THREE.WebGLRenderTarget(Math.max(1, Math.floor(size.x * 0.55)), Math.max(1, Math.floor(size.y * 0.55)), opts)
            ];
            motionBlurTargets.forEach(function (t) {
                if (t.texture) t.texture.colorSpace = THREE.SRGBColorSpace;
            });
            motionBlurTargetSize = key;
            motionBlurHasPrev = false;
        }
        return true;
    }

    function ensureSsrResources() {
        if (!renderer) return false;
        if (global.LFGPU && global.LFGPU.isWebGPU()) return false; // GLSL post pass is WebGL-only
        var size = renderer.getDrawingBufferSize(new THREE.Vector2());
        var scale = lowPowerDevice ? 0.35 : 0.5;
        var w = Math.max(160, Math.floor(size.x * scale));
        var h = Math.max(90, Math.floor(size.y * scale));
        var key = w + 'x' + h;
        if (ssrTarget && key === ssrSize) return true;
        if (ssrTarget) { if (ssrTarget.depthTexture) ssrTarget.depthTexture.dispose(); ssrTarget.dispose(); }
        var depth = new THREE.DepthTexture(w, h);
        depth.type = THREE.UnsignedIntType;
        ssrTarget = new THREE.WebGLRenderTarget(w, h, {
            depthBuffer: true,
            depthTexture: depth,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter
        });
        if (ssrTarget.texture) ssrTarget.texture.colorSpace = THREE.SRGBColorSpace;
        ssrSize = key;
        ssrResolution = new THREE.Vector2(w, h);
        if (!ssrScene) {
            ssrScene = new THREE.Scene();
            ssrCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            ssrMaterial = new THREE.ShaderMaterial({
                uniforms: {
                    tDiffuse: { value: null },
                    tDepth: { value: null },
                    uProj: { value: new THREE.Matrix4() },
                    uProjInv: { value: new THREE.Matrix4() },
                    uResolution: { value: new THREE.Vector2(1, 1) }
                },
                vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
                fragmentShader: [
                    'uniform sampler2D tDiffuse;',
                    'uniform sampler2D tDepth;',
                    'uniform mat4 uProj;',
                    'uniform mat4 uProjInv;',
                    'uniform vec2 uResolution;',
                    'varying vec2 vUv;',
                    'vec3 viewPos(vec2 uv, float d){',
                    '  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);',
                    '  vec4 p = uProjInv * clip;',
                    '  return p.xyz / p.w;',
                    '}',
                    'void main(){',
                    '  vec3 base = texture2D(tDiffuse, vUv).rgb;',
                    '  float d = texture2D(tDepth, vUv).x;',
                    '  if (d >= 0.99995) { gl_FragColor = vec4(base, 1.0); return; }',
                    '  vec3 p = viewPos(vUv, d);',
                    '  vec3 n = normalize(cross(dFdx(p), dFdy(p)));',
                    '  vec3 v = normalize(p);',
                    '  vec3 r = normalize(reflect(v, n));',
                    '  vec3 ray = p + n * 0.04;',
                    '  bool hit = false;',
                    '  vec3 hitColor = vec3(0.0);',
                    '  for (int i = 0; i < 16; i++) {',
                    '    ray += r * (0.45 + float(i) * 0.08);',
                    '    vec4 clip = uProj * vec4(ray, 1.0);',
                    '    if (clip.w <= 0.0) break;',
                    '    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;',
                    '    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;',
                    '    float sd = texture2D(tDepth, uv).x;',
                    '    if (sd >= 0.99995) continue;',
                    '    vec3 sp = viewPos(uv, sd);',
                    '    float diff = ray.z - sp.z;',
                    '    if (diff > 0.0 && diff < 1.0) { hitColor = texture2D(tDiffuse, uv).rgb; hit = true; break; }',
                    '  }',
                    '  float fres = pow(1.0 - max(dot(n, -v), 0.0), 3.0);',
                    '  vec3 col = hit ? mix(base, hitColor, 0.18 + fres * 0.28) : base;',
                    '  gl_FragColor = vec4(col, 1.0);',
                    '}'
                ].join('\n'),
                depthTest: false,
                depthWrite: false
            });
            ssrMaterial.extensions = { derivatives: true };
            ssrScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ssrMaterial));
        }
        return true;
    }

    function renderSoftwareRT() {
        if (!ensureSsrResources()) return false;
        renderer.setRenderTarget(ssrTarget);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        ssrMaterial.uniforms.tDiffuse.value = ssrTarget.texture;
        ssrMaterial.uniforms.tDepth.value = ssrTarget.depthTexture;
        ssrMaterial.uniforms.uProj.value.copy(camera.projectionMatrix);
        ssrMaterial.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
        ssrMaterial.uniforms.uResolution.value.copy(ssrResolution);
        renderer.render(ssrScene, ssrCamera);
        return true;
    }

    function renderFrame() {
        if (!renderer || !scene || !camera) return;
        if (rayTraceEnabled && lastGameId === 1 && renderSoftwareRT()) return;
        // Motion blur is a Beach Racer-only speed effect and stays on there,
        // regardless of the graphics preset or automatic quality fallback.
        var racerBlur = lastGameId === 1;
        if (!racerBlur || !ensureMotionBlurResources()) {
            renderer.setRenderTarget(null);
            renderer.render(scene, camera);
            return;
        }
        var current = motionBlurTargets[motionBlurIndex];
        var previous = motionBlurTargets[1 - motionBlurIndex];
        renderer.setRenderTarget(current);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        motionBlurMaterial.uniforms.currentTex.value = current.texture;
        motionBlurMaterial.uniforms.prevTex.value = previous.texture;
        motionBlurMaterial.uniforms.amount.value = motionBlurHasPrev ? motionBlurStrength : 0.0;
        renderer.render(motionBlurScene, motionBlurCamera);
        motionBlurIndex = 1 - motionBlurIndex;
        motionBlurHasPrev = true;
    }

    function updatePerfHud(fps) {
        var perfWrap = document.getElementById('g3dPerf');
        if (perfWrap) perfWrap.style.display = showFps ? '' : 'none';
        var fpsEl = document.getElementById('g3dFps');
        var resEl = document.getElementById('g3dRes');
        if (fpsEl) fpsEl.textContent = Math.round(fps) + ' FPS';
        if (resEl && renderer) {
            var canvas = renderer.domElement;
            var ratio = renderer.getPixelRatio();
            resEl.textContent = Math.round(ratio * 100) + '% · ' + canvas.width + '×' + canvas.height;
        }
    }
    function setGraphicsPreset(name, auto) {
        var presets = {
            potato: { scale: 0.5, level: 0, shadows: false },
            medium: { scale: 0.7, level: 1, shadows: false },
            high: { scale: 0.85, level: 2, shadows: true },
            ultra: { scale: 1.0, level: 3, shadows: true },
            extreme: { scale: 1.0, level: 4, shadows: true }
        };
        var preset = presets[name] || presets.medium;
        graphicsPreset = name;
        qualityLevel = preset.level;
        autoGraphics = auto !== false;
        renderScale = preset.scale;
        if (!autoGraphics) adaptiveScale = 1;
        if (renderer) {
            shadowQuality = preset.shadows && !isMobileDevice;
            renderer.shadowMap.enabled = shadowQuality;
            applyPixelRatio();
        }
        resetMotionBlurHistory();
    }
    function setRenderScale(scale) {
        renderScale = Math.max(0, Math.min(1, Number(scale) || 0));
        if (renderer && container) {
            renderer.setPixelRatio(effectivePixelRatio());
            renderer.setSize(container.clientWidth, container.clientHeight);
            resize();
            resetMotionBlurHistory();
        }
    }
    function setMotionBlur(on) {
        motionBlurEnabled = !!on;
        motionBlurAutoOff = false;
        lowFpsTime = 0;
        resetMotionBlurHistory();
    }
    function setShowFps(on) {
        showFps = !!on;
        var perfWrap = document.getElementById('g3dPerf');
        if (perfWrap) perfWrap.style.display = showFps ? '' : 'none';
    }
    function setShadows(on) {
        shadowQuality = !!on;
        if (renderer) {
            renderer.shadowMap.enabled = !!on && !isMobileDevice;
            renderer.shadowMap.needsUpdate = true;
        }
    }
    function setCrashSlowmo(on) {
        crashSlowmoEnabled = !!on;
    }
    function setSoundEnabled(on) {
        soundEnabled = !!on;
        if (audioMuteHandler) audioMuteHandler(soundEnabled);
    }
    function setUnitSystem(unit) {
        unitSystem = unit === 'kmh' ? 'kmh' : 'mph';
    }
    function speedText(mps) {
        // Physics stays in metres per second. The km/h readout uses the
        // arcade display scale again so numbers stay readable.
        return unitSystem === 'kmh'
            ? Math.round(Math.abs(mps) * 3.6 / SPEED_DISPLAY_SCALE) + ' km/h'
            : Math.round(Math.abs(mps) * 2.23694 / SPEED_DISPLAY_SCALE) + ' mph';
    }
    function setPaused(on) {
        paused = !!on;
        if (audioMuteHandler) audioMuteHandler(!paused && soundEnabled);
    }
    function setRemoteRacers(list) {
        if (active && active.setRemotes) active.setRemotes(list || []);
    }
    function requestFrameCapture() {
        pendingFrameCapture = true;
    }
    function getCapturedFrame() {
        var frame = lastCapturedFrame;
        lastCapturedFrame = null;
        return frame;
    }
    function setLocalRacerName(name) {
        if (active && active.setLocalName) active.setLocalName(name || '');
    }
    function getRacerState() {
        return active && active.getState ? active.getState() : null;
    }
    function getRacerInfo() {
        return active && active.getMultiplayerInfo ? active.getMultiplayerInfo() : null;
    }
    function getCurrentScore() {
        return active && active.getScore ? active.getScore() : 0;
    }
    function lockPointer() {
        if (active && active.lockPointer) active.lockPointer();
    }
    function teleportRacer(distance, x) {
        if (active && active.teleport) active.teleport(distance, x);
    }
    function setGarageMode(on) {
        if (active && active.setGarage) active.setGarage(on);
    }
    function setGearMode(mode) {
        if (active && active.setGear) active.setGear(mode);
    }
    function toggleFsd() {
        if (active && active.toggleFsd) active.toggleFsd();
    }
    function setTerrain(name) {
        if (active && active.setTerrain) active.setTerrain(name);
    }
    function setElevation(name) {
        if (active && active.setElevation) active.setElevation(name);
    }
    function toggleShadowHelper(on) {
        if (active && active.toggleShadowHelper) active.toggleShadowHelper(on);
    }

    global.Games3DThree = {
        start: start,
        restart: restart,
        stop: stop,
        setBrake: setBrake,
        setThrottle: setThrottle,
        setDrift: setDrift,
        setNitro: setNitro,
        shiftGear: shiftGear,
        setPaused: setPaused,
        setRemoteRacers: setRemoteRacers,
        requestFrameCapture: requestFrameCapture,
        getCapturedFrame: getCapturedFrame,
        setLocalRacerName: setLocalRacerName,
        setGraphicsPreset: setGraphicsPreset,
        setRenderScale: setRenderScale,
        setMotionBlur: setMotionBlur,
        setShowFps: setShowFps,
        setShadows: setShadows,
        setCrashSlowmo: setCrashSlowmo,
        setSoundEnabled: setSoundEnabled,
        setUnitSystem: setUnitSystem,
        teleportRacer: teleportRacer,
        setGarageMode: setGarageMode,
        setGearMode: setGearMode,
        toggleFsd: toggleFsd,
        setTerrain: setTerrain,
        setElevation: setElevation,
        toggleShadowHelper: toggleShadowHelper,
        getCurrentScore: getCurrentScore,
        lockPointer: lockPointer,
        getRacerState: getRacerState,
        getRacerInfo: getRacerInfo
    };
})(window);
