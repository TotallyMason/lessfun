/* LessFun — Test · Babylon.js + Rapier
 * A standalone duplicate of Redline GT, kept as its own module so the two
 * racers never share state. Redline GT's own file is untouched.
 * HDR environment lighting, baked road lighting, ray-cast vehicle physics.
 * This module is loaded on demand and exposes the same controls the arcade
 * already uses, so the original Three.js racer can remain as a fallback.
 */
(function (global) {
    'use strict';

    var BABYLON_URL = 'https://cdn.jsdelivr.net/npm/babylonjs@7.54.0/babylon.js';
    var RAPIER_URL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js';
    var HDR_URL = 'https://assets.babylonjs.com/environments/environmentSpecular.env';
    var START_Z = 200;
    var ROAD_LENGTH = 24000;
    var ROAD_WIDTH = 35;
    var SPEED_SCALE = 2;

    /* Test is a bare-runway sandbox: just the tarmac and the land around
       it, nothing else. Every flag below strips one feature out of the
       world. */
    var FEATURES = {
        traffic: false,   // AI cars and motorcycles on the road
        coins: false,     // coin pickups on the road
        multiplayer: false, // remote player cars
        scenery: false,   // palms, pines, mountains, lamps, signs, tunnels
        tolls: false,     // toll plazas and their boom barriers
        stations: false,  // free-service fuel stops
        events: false,    // roadworks barriers and cones
        guardrails: false,// the rail ribbons and their collision walls
        land: true,       // grass/terrain around the strip
        runway: true,     // runway markings instead of highway lane lines
        fsd: false,       // full self-driving (the F key)
        autosteer: false, // the lane-keeping autosteer the FSD rides on
        gearbox: false,   // the multi-speed gearbox (off = one ratio only)
        infinite: true,   // the runway never ends — the strip recycles ahead
        aircraft: true    // a widebody airliner stands in for the car (it
                          // still rolls on the car's physics for now)
    };

    /* The aircraft is built from scratch out of Babylon primitives — no
       model file is loaded. Its dimensions are set by the builder below:
       a 34-unit fuselage with a 35-unit wingspan, so it is about the same
       size as the runway it drives down. */
    var AIRCRAFT_SPAN = 35.0;
    var AIRCRAFT_LENGTH = 34.0;

    var engine = null, scene = null, camera = null, canvas = null, container = null;
    var engineIsWebGPU = false;
    var carRoot = null, carVisuals = [], wheelPivots = [], wheelSpins = [], contactShadow = null;
    var aircraftNoseCone = null;
    var sun = null, shadow = null, sky = null, exhaustSmoke = null, exhaustEmitter = null;
    var impactSparks = null, impactSmoke = null, impactSparkTimer = 0, crashShake = 0, wallImpactCool = 0;
    var interiorRoot = null, interiorLight = null, interiorFill = null, interiorGaugeLight = null, interiorScreenTex = null, centerScreenTex = null, interiorSteeringWheel = null;
    var debris = [], debrisPaintMat = null, debrisCarbonMat = null, debrisTireMat = null;
    var headlights = [], headlightsOn = false, highBeamOn = false;
    var motionBlurPost = null, motionBlurStrength = 0.055;
    var postPipeline = null;
    var qualityPreset = 'high';
    var qualityShadows = true;
    var qualityMotionBlur = true;
    var qualityRenderScale = 1.0;
    var qualityVhs = 0;
    var qualityAutoScale = true;
    var qualityBaseScale = 1.0;
    var qualityCurrentScale = 1.0;
    var qualityPerformanceMode = false;
    var qualityLowStreak = 0;
    var qualityHighStreak = 0;
    var qualityLastAutoAt = 0;
    var vhsPost = null, glowLayer = null;
    var realCarRoot = null, realCarLoading = false, carPaintHex = 0xc2280b;
    var aircraftRoot = null, aircraftLoading = false;
    // The parts of the procedurally built aircraft, so they can be hidden
    // and disposed as one.
    var aircraftParts = [];
    var proceduralLampMeshes = [];
    var vehicleModelLibrary = null, vehicleModelsLoading = false;
    var absActive = false;
    var worldMode = 'highway', cityRoot = null, cityBuildings = [], highwayMeshes = [], highwayExits = [], savedHighwayZ = START_Z + 500, portalCooldown = 0;
    var CITY_X = 0, CITY_Z = 50000;
    /* The infinite runway. A fixed-length strip of geometry is built once and
       then rewritten ahead of the car as it drives, so the runway never ends.
       The centreline curve is periodic, so a recycled strip lines up with
       the old one seamlessly. */
    var INF_CHUNK = 4000;        // length of the recycled strip
    var infChunkStart = 0;       // world z the strip currently starts at
    var infRoad = null, infLand = null, infRoadData = null, infLandData = null;
    var infRoadSegments = 200, infLandSegments = 60;
    var infThreshold = null, infThresholdZ = 0;
    var infGroundBody = null, infGroundCollider = null;
    function highwayCurveX(z) {
        var d = z - START_Z;
        // Gentle sweeping curves: clearly curved, without the snake-like feel.
        return Math.sin(d / 850) * 12.0 + Math.sin(d / 360) * 3.0;
    }
    var smokeTexture = null, driftSmoke = null, driftEmitter = null;
    var isSanta = false, flyTime = 0, flyCooldown = 0;
    var powerShakeLevel = 0;
    var cameraPrevSpeed = 0, cameraAccelSmooth = 0;
    var resizeObs = null, active = false, failed = false;
    var rapier = null, world = null, chassis = null, vehicle = null;
    var rapierPromise = null, ready = false, starting = false;
    var raf = 0, lastFrame = 0, accumulator = 0, hudTimer = 0, speedHudTimer = 0, gaugeBoot = 0, suspended = false, readyAnnounced = false;
    var hudCache = null;
    var lastRenderAt = 0, renderTargetHz = 60;
    var fpsFrames = 0, fpsWindowStart = 0, fpsShown = -1;
    var paused = false, garage = false, cameraMode = 0;
    var distance = 0, displaySpeed = 0, unit = 'mph', sound = true;
    var nitro = 100, driftScore = 0, steerVisual = 0;
    var currentGear = 'D', gearLabel = 'D';
    var gearIndex = 1, manualGearTimer = 0, revLevel = 0;
    var gearShiftTimer = 0, pendingGear = null, pendingGearIndex = null;
    var engineRpm = 850;
    // One ratio only: a single top speed covering the whole range.
    var GEAR_TOPS = FEATURES.gearbox ? [0.14, 0.24, 0.35, 0.47, 0.60, 0.73, 0.86, 1.0] : [1.0];
    var camPos = null, camTarget = null;
    var resetClock = 0, flipTime = 0, toastTimer = 0;
    var opts = {};
    var spawnZ = START_Z;
    var keyHandlers = null;
    var selectedCar = null, carCosmetics = null;
    var training = false, trainingStep = 0, trainingRoot = null, trainingProps = [], trainingCooldown = 0, trainingHold = 0;
    var eject = null, crashFlashEl = null;
    var tollPlazas = [], rumbleShake = 0;
    var serviceStations = [], highwayEvents = [];
    var rainSystem = null, rainIntensity = 0, rainTarget = 0, weatherTimer = 25, rainChip = null;
    var tunnels = [], tunnelDark = 0, baseSunIntensity = 0.62, hemi = null;
    var autoSteer = false, autoLane = FEATURES.runway ? 0 : 3, autoLaneTimer = 0, autoPrevLeft = false, autoPrevRight = false, autoLaneFlash = 0, autoOffset = FEATURES.runway ? 0 : 1.83, autoDesired = 0;
    var autoSignal = 0, autoSignalTimer = 0, autoPendingLane = -1;
    var autoChanging = false, autoChangeT = 1, autoChangeDur = 1.6, autoChangeFrom = 0, autoChangeTo = 0;
    var autoHands = 0, autoNudge = false, autoOverride = 0, autoRecover = 0;
    var autoLeftHold = 0, autoRightHold = 0, autoNextPlan = 0, autoOvertake = false, autoReturnLane = 0;
    var autoBlockedTimer = 0, autoStatusText = '';
    var autoTapRequest = 0, autoLastSteerAt = 0, autoSteerDownAt = { left: 0, right: 0 }, autoWasOn = false;
    var autoLeadGap = 0, autoLeadSpeed = 0, autoTgrip = 1, autoCurveSlow = 0;
    var asLaneLines = null, asGuideOffset = 0;
    var driveMaxSpeed = 67, driveAccel = 1, driveGrip = 3.85, baseGrip = 3.85, tyreHeat = 0;
    /* The aircraft goes three times faster than the car. It has a lot
       more room to move — the runway is 35 units wide and endless, and
       there is no traffic to slow it down — so it needs the pace to make
       the endless strip worth driving.

       Three numbers go with it:
         SPEED  — the top speed is three times the car's.
         THRUST — the engines have to be much stronger than the car's,
                  or the aircraft would run out of push long before it
                  reached its new top speed and would settle at about
                  half of it.
         FALLOFF— the thrust tapers off gently towards the top speed
                  instead of giving up early, the way a jet at full
                  throttle keeps pushing right up to its limit. */
    var AIRCRAFT_SPEED_MULTIPLIER = 3;
    var AIRCRAFT_THRUST_MULTIPLIER = 12;
    var AIRCRAFT_FALLOFF = 0.40;
    /* A heavy aircraft takes a long time to get going. It weighs four
       times as much as the car, so it pulls up far more gently and takes
       its time to reach speed. */
    var AIRCRAFT_MASS_MULTIPLIER = 4;
    var engineDamage = 0, transDamage = 0, bodyDamage = 0;
    var heatMode = 'idle', accelHold = 0, brakeHold = 0, coastHold = 0;
    // Six highway lanes. On the runway there is only one centreline, so the
    // lane list collapses to a single lane sitting on it.
    var laneCenters = FEATURES.runway ? [0] : [-11.25, -6.75, -2.25, 2.25, 6.75, 11.25];
    var traffic = [], coinPickups = [], trafficTimer = 0;
    // Traffic AI tuning. The car-following model is a trimmed IDM (Intelligent
    // Driver Model): each car keeps a desired gap to whatever is in front of
    // it and eases off the throttle / stands on the brakes to preserve it.
    var TRAFFIC_AI = {
        // Desired standstill gap (s0, metres) and the time-gap multiplier
        // (T, seconds). T is the number of seconds of headway a driver wants
        // at speed, so the gap we aim for grows with speed — that is what
        // makes traffic brake early and smoothly instead of late and sharply.
        minGap: 6.0,
        gapTime: 1.1,
        // Comfortable acceleration (m/s^2), comfortable deceleration (m/s^2)
        // and the emergency braking limit (m/s^2).
        accel: 2.4,
        comfortBrake: 4.0,
        brake: 9.0,
        // Lateral scan half-width (m) used when looking for a gap to move into.
        scanWidth: 2.6,
        // Extra caution for trucks and buses — they need longer to stop.
        heavyBrakeScale: 0.72,
        heavyAccelScale: 0.55
    };
    var remoteRacers = {}, localRacerName = '';
    var runOver = false, runSeconds = 0, coinsCollected = 0, coinsAwarded = false, scoreSubmitted = false;
    var fsdActive = false, fsdBrake = false, fsdThrottle = false;
    // Full self-driving state. `fsdActive` is the master switch: the
    // autopilot holds the lane, picks its own speed and works the pedals.
    var fsdTargetSpeed = 0;
    // The autopilot always drives flat out: it asks for 150% of the safe
    // maximum and lets the traffic model, the bends and the grip pull it
    // back down to something survivable.
    var FSD_SPEED_MULT = 1.5;
    // The speed the autosteer decided was safe last frame. The autopilot's
    // pedal decision runs before the drivetrain is resolved, so it steers off
    // this cached value — one frame old, which is well inside the latency the
    // traffic model can tell.
    var asTargetSpeed = 0;
    var lastPlayerZ = START_Z;
    var audioCtx = null, audioMaster = null, audioCompressor = null, audioListeners = null;
    var audioSamples = {}, audioLoops = {}, audioSynth = null;
    var trafficPaintCache = {};
    var trafficShared = null;
    var coinMaterial = null;

    var VEHICLE_MODEL_FILES = {
        // NOTE: the Ferrari GLB has a baked 120-degree root rotation that the
        // merge step cannot normalise, so it appeared tilted and floating.
        // Exotic traffic now uses the stable wedge coupe instead.
        sedan: 'town', sport: 'wedge', suv: 'suv', van: 'minivan',
        truck: 'truck', bus: 'bus', taxi: 'taxi', muscle: 'muscle',
        hatch: 'hatchback', exotic: 'wedge'
    };

    var TRAFFIC_SPECS = {
        sedan: { w: 1.82, l: 4.3, bodyH: 0.42, cabinH: 0.38, cabinL: 1.75, cabinZ: -0.10, y: 0.60 },
        sport: { w: 1.88, l: 4.35, bodyH: 0.34, cabinH: 0.30, cabinL: 1.45, cabinZ: -0.05, y: 0.54 },
        suv:   { w: 1.98, l: 4.75, bodyH: 0.58, cabinH: 0.48, cabinL: 2.25, cabinZ: -0.20, y: 0.72 },
        van:   { w: 2.02, l: 5.2, bodyH: 0.68, cabinH: 0.56, cabinL: 2.85, cabinZ: -0.25, y: 0.80 },
        truck: { w: 2.35, l: 7.0, bodyH: 0.72, cabinH: 0.78, cabinL: 1.95, cabinZ: 2.20, y: 0.82 },
        bus:   { w: 2.52, l: 9.4, bodyH: 1.34, cabinH: 0.62, cabinL: 7.3, cabinZ: -0.30, y: 1.02 },
        hatch: { w: 1.78, l: 3.9, bodyH: 0.46, cabinH: 0.42, cabinL: 1.60, cabinZ: -0.15, y: 0.62 },
        exotic:{ w: 1.94, l: 4.5, bodyH: 0.30, cabinH: 0.26, cabinL: 1.35, cabinZ: -0.05, y: 0.50 },
        ferrari: { w: 1.88, l: 4.65, bodyH: 0.28, cabinH: 0.24, cabinL: 1.25, cabinZ: 0.02, y: 0.48 },
        lamborghini: { w: 1.96, l: 4.85, bodyH: 0.30, cabinH: 0.26, cabinL: 1.40, cabinZ: 0.04, y: 0.50 },
        porsche: { w: 1.84, l: 4.45, bodyH: 0.32, cabinH: 0.28, cabinL: 1.30, cabinZ: -0.02, y: 0.52 },
        moto:  { w: 0.70, l: 2.05, bodyH: 0.24, cabinH: 0.18, cabinL: 0.70, cabinZ: 0.05, y: 0.42 }
    };

    var input = {
        throttle: false, brake: false, left: false, right: false,
        drift: false, nitro: false, pointerSteer: 0, pointerActive: false,
        // The keys themselves, tracked separately from the throttle and
        // brake flags so the aircraft's lever can tell "still held down"
        // from "the lever is at idle".
        throttleKey: false, brakeKey: false
    };

    /* The throttle lever. W pushes it forward, S pulls it back, and it
       stays where it is left — the way a real throttle quadrant works,
       and the way a jet's throttle levers work too. It runs from 0 (idle)
       to 1 (full power).

       The car keeps its old pedals: W is full throttle, S is the brake.
       The aircraft gets the lever, because a plane with a binary
       on/off throttle is no fun to fly. */
    var throttleLevel = 0;
    var THROTTLE_RATE = 0.85;      // how fast the lever moves, per second
    var THROTTLE_HOLD_RATE = 1.7;  // how fast it moves when W is held down
    var throttleLever = false;     // true when the aircraft uses the lever

    /* Where the mouse is pointing, as an offset from the middle of the
       screen: -1 is hard left, +1 is hard right, and 0 is straight
       ahead. The aircraft uses it to push itself towards the point, the
       way a real aircraft's nose-steering does.

       The pointer has to be over the game for this to mean anything, so
       it only counts while the mouse is actually on the canvas. */
    var mouseLookX = 0, mouseLookY = 0, mouseLookActive = false;
    var MOUSE_LOOK_RANGE = 0.42;   // how far from the centre the mouse has
                                    // to be before the push is full
    /* How the mouse pushes the aircraft.

       The push is a rate-limited pursuit, not a shove. The mouse picks a
       heading in the world, and the aircraft swings its nose round
       towards that heading — but it can only turn so fast, and it stops
       when it gets there. This matters: a shove that is applied every
       frame keeps piling up, and the aircraft either slides sideways
       like it is on ice or spins right round. A turn that is capped can
       do neither.

       The turn rate is capped at MOUSE_PUSH_RATE radians a second, and
       the torque is what it takes to reach that rate against the
       aircraft's own inertia — so the aircraft's mass decides how hard
       it has to be shoved round. */
    var MOUSE_PUSH_RATE = 3.0;      // the fastest the nose can swing round
    var MOUSE_PUSH_STRENGTH = 4;    // how hard it tries to reach that rate
    var MOUSE_PUSH_ANGLE = 0.9;     // how far the mouse can ask it to turn
    /* The aircraft's own turning inertia, about its vertical axis. It
       is a box 1.82 wide and 4.20 long, so the inertia is a twelfth of
       the mass times the sum of the squares of those two. The torque
       needed to swing the nose is this times the wanted turn rate. */
    function aircraftInertia() {
        var mass = 980 * AIRCRAFT_MASS_MULTIPLIER;
        return mass * (1.82 * 1.82 + 4.20 * 4.20) / 12;
    }

    /* ----------------------------------------------------------------
       The flight model.

       The aircraft is a car with wheels, and the wheels hold the body
       flat and stop it rotating — no amount of torque will pitch it,
       because the suspension passes the moment straight into the
       ground. So the aircraft's attitude is *commanded* rather than
       simulated: the mouse says "nose up ten degrees" and the
       aircraft is given that attitude, while the physics decides where
       it goes. This is how arcade flight games work, and it is
       predictable.

       Four forces are at work:
         THRUST — along the nose, from the throttle lever.
         LIFT   — along the aircraft's back, made by the wing. It is
                  proportional to the square of the speed, so a slow
                  aircraft makes no lift at all and a fast one makes a
                  great deal.
         DRAG   — against the movement through the air.
         GRAVITY— straight down, from the physics engine.

       The wing's lift coefficient is worked out from the balance: the
       wing must make exactly the aircraft's weight at its cruise
       speed, or the aircraft would either sink or climb away for
       good and never come back. */
    var AIRCRAFT_WING_AREA = 110;   // square units
    var AIRCRAFT_CRUISE_SPEED = 170; // m/s
    var AIRCRAFT_CRUISE_AOA = 0.12;  // radians
    var AIRCRAFT_STALL_AOA = 0.30;   // radians
    var AIRCRAFT_DRAG_RATIO = 0.05;  // drag as a fraction of the lift
    var AIRCRAFT_PARASITE_DRAG = 0.010;
    var AIRCRAFT_LIFT_COEFF =
        (980 * AIRCRAFT_MASS_MULTIPLIER * 9.81) /
        (0.5 * 1.225 * AIRCRAFT_CRUISE_SPEED * AIRCRAFT_CRUISE_SPEED *
            AIRCRAFT_WING_AREA *
            (Math.sin(2 * AIRCRAFT_CRUISE_AOA) / Math.sin(2 * AIRCRAFT_STALL_AOA)));
    /* How far the mouse can ask the nose to pitch, and how fast the
       aircraft rolls into the new attitude. */
    var AIRCRAFT_MAX_PITCH = 0.22;   // radians, about 13 degrees
    var AIRCRAFT_ATTITUDE_RATE = 3.5;
    /* The speed at which the aircraft rotates for take-off. Below this
       it keeps its wheels flat, because a nose-up attitude from a
       standstill would only dig them in. */
    var AIRCRAFT_ROTATE_SPEED = 120; // m/s, about 134 mph
    /* The commanded attitude, smoothed towards what the mouse asks
       for. */
    var aircraftPitch = 0;
    var aircraftYaw = 0;
    /* Whether the aircraft is still down on its wheels. The wheels
       carry it until the lift beats its weight. */
    var airOnGround = true;

    /* The lift the wing makes at a given speed and angle of attack. */
    function aircraftLift(speed, aoa) {
        var aoaFactor = Math.sin(2 * aoa) / Math.sin(2 * AIRCRAFT_STALL_AOA);
        return 0.5 * 1.225 * speed * speed * AIRCRAFT_WING_AREA *
            AIRCRAFT_LIFT_COEFF * aoaFactor;
    }

    function $(id) { return document.getElementById(id); }
    function num(v, fallback) { v = Number(v); return isFinite(v) ? v : fallback; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    /* The direction the aircraft is pointing, as a yaw angle in radians.
       Zero means it is facing straight down the runway. */
    function forwardYaw(q) {
        return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    }
    function setText(id, value) {
        var el = $(id);
        if (!el) return;
        if (el.textContent !== String(value)) el.textContent = String(value);
        if (id === 'g3dGaugeStatus') el.style.display = String(value).trim() ? '' : 'none';
    }
    function isLowPower() {
        var cores = (global.navigator && global.navigator.hardwareConcurrency) || 8;
        var mem = (global.navigator && global.navigator.deviceMemory) || 8;
        return cores <= 4 || mem <= 4;
    }
    function showToast(text) {
        // The cluster hint line was removed; keep the API as a silent no-op.
        void text;
    }

    function color3(hex) {
        if (typeof hex === 'string') {
            var m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
            hex = m ? parseInt(m[1], 16) : 0x8a6f5a;
        }
        hex = num(hex, 0x8a6f5a) | 0;
        return new BABYLON.Color3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
    }

    function setRunCoins(value) {
        var el = $('g3dRunCoins');
        if (el) el.textContent = String(value);
    }

    function runScore() {
        return Math.floor(distance + coinsCollected * 120 + driftScore);
    }

    /* --------------------------------------------------------------------
       Web Audio: sampled engine/wind with synthesized fallback
       -------------------------------------------------------------------- */
    function makeAudioLoop(buffer) {
        if (!audioCtx || !buffer) return null;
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

    function decodeAudio(url) {
        var ctx = audioCtx;
        if (!ctx) return Promise.reject(new Error('audio closed'));
        return fetch(url, { cache: 'force-cache' }).then(function (response) {
            if (!response.ok) throw new Error('audio ' + url);
            return response.arrayBuffer();
        }).then(function (data) {
            return new Promise(function (resolve, reject) {
                ctx.decodeAudioData(data, resolve, reject);
            });
        });
    }

    function loadAudioSamples() {
        if (!audioCtx) return;
        var names = ['engineLow', 'engineHigh', 'windLow', 'windHigh', 'gear', 'crash'];
        var urls = [
            'audio/engine-low.mp3', 'audio/engine-high.mp3',
            'audio/wind-low.mp3', 'audio/wind-high.mp3',
            'audio/gear-select.mp3', 'audio/crash.mp3'
        ];
        Promise.all(urls.map(function (url) {
            return decodeAudio(url).catch(function () { return null; });
        })).then(function (buffers) {
            if (!audioCtx) return;
            for (var i = 0; i < names.length; i++) audioSamples[names[i]] = buffers[i];
            if (buffers[0]) audioLoops.engineLow = makeAudioLoop(buffers[0]);
            if (buffers[1]) audioLoops.engineHigh = makeAudioLoop(buffers[1]);
            if (buffers[2]) audioLoops.windLow = makeAudioLoop(buffers[2]);
            if (buffers[3]) audioLoops.windHigh = makeAudioLoop(buffers[3]);
        }).catch(function () {
            // Synthesized engine/wind remain available if a sample is missing.
        });
    }

    function initAudio() {
        if (audioCtx) return;
        var AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return;
        try {
            audioCtx = new AC();
            audioMaster = audioCtx.createGain();
            audioMaster.gain.value = sound ? 1.0 : 0;
            audioCompressor = audioCtx.createDynamicsCompressor();
            audioCompressor.threshold.value = -18;
            audioCompressor.knee.value = 18;
            audioCompressor.ratio.value = 5;
            audioCompressor.attack.value = 0.004;
            audioCompressor.release.value = 0.2;
            audioMaster.connect(audioCompressor);
            audioCompressor.connect(audioCtx.destination);

            var engineFilter = audioCtx.createBiquadFilter();
            engineFilter.type = 'lowpass';
            engineFilter.frequency.value = 780;
            var engineGain = audioCtx.createGain();
            engineGain.gain.value = 0;
            engineFilter.connect(engineGain);
            engineGain.connect(audioMaster);
            var engineOsc = audioCtx.createOscillator();
            engineOsc.type = 'sawtooth';
            engineOsc.frequency.value = 52;
            engineOsc.connect(engineFilter);
            var subOsc = audioCtx.createOscillator();
            subOsc.type = 'triangle';
            subOsc.frequency.value = 80;
            var subGain = audioCtx.createGain();
            subGain.gain.value = 0.35;
            subOsc.connect(subGain);
            subGain.connect(engineFilter);
            try { engineOsc.start(); subOsc.start(); } catch (e) {}

            var noiseLen = Math.floor(audioCtx.sampleRate * 1.2);
            var noiseBuffer = audioCtx.createBuffer(1, noiseLen, audioCtx.sampleRate);
            var noiseData = noiseBuffer.getChannelData(0);
            for (var n = 0; n < noiseLen; n++) noiseData[n] = Math.random() * 2 - 1;
            var windFilter = audioCtx.createBiquadFilter();
            windFilter.type = 'bandpass';
            windFilter.frequency.value = 760;
            windFilter.Q.value = 0.55;
            var windGain = audioCtx.createGain();
            windGain.gain.value = 0;
            var windSrc = audioCtx.createBufferSource();
            windSrc.buffer = noiseBuffer;
            windSrc.loop = true;
            windSrc.connect(windFilter);
            windFilter.connect(windGain);
            windGain.connect(audioMaster);
            try { windSrc.start(0); } catch (e) {}

            audioSynth = {
                engineFilter: engineFilter,
                engineGain: engineGain,
                engineOsc: engineOsc,
                subOsc: subOsc,
                windFilter: windFilter,
                windGain: windGain,
                windSrc: windSrc
            };

            audioListeners = function () {
                if (!audioCtx) return;
                if (audioCtx.state === 'suspended') {
                    var p = audioCtx.resume();
                    if (p && p.catch) p.catch(function () {});
                }
            };
            document.addEventListener('pointerdown', audioListeners, { passive: true });
            document.addEventListener('keydown', audioListeners);
            audioListeners();
            loadAudioSamples();
        } catch (e) {
            audioCtx = null;
            audioSynth = null;
        }
    }

    function stopAudio() {
        if (audioListeners) {
            document.removeEventListener('pointerdown', audioListeners);
            document.removeEventListener('keydown', audioListeners);
            audioListeners = null;
        }
        Object.keys(audioLoops).forEach(function (key) {
            var loop = audioLoops[key];
            if (!loop) return;
            try { loop.src.stop(); } catch (e) {}
            try { loop.src.disconnect(); } catch (e) {}
        });
        audioLoops = {};
        if (audioSynth) {
            try { audioSynth.engineOsc.stop(); } catch (e) {}
            try { audioSynth.subOsc.stop(); } catch (e) {}
            try { audioSynth.windSrc.stop(); } catch (e) {}
            audioSynth = null;
        }
        if (audioCtx) {
            try { audioCtx.close(); } catch (e) {}
        }
        audioCtx = null;
        audioMaster = null;
        audioCompressor = null;
        audioSamples = {};
    }

    function playTone(freq, duration, type, volume, endFreq) {
        if (!sound || !audioCtx || !audioMaster) return;
        try {
            var now = audioCtx.currentTime;
            var osc = audioCtx.createOscillator();
            var gain = audioCtx.createGain();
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

    function playAudioSample(name, volume, rate) {
        if (!sound || !audioCtx || !audioMaster || !audioSamples[name]) return false;
        try {
            var src = audioCtx.createBufferSource();
            src.buffer = audioSamples[name];
            src.playbackRate.value = rate || 1;
            var gain = audioCtx.createGain();
            gain.gain.value = volume || 0.3;
            src.connect(gain);
            gain.connect(audioMaster);
            src.start(0);
            return true;
        } catch (e) { return false; }
    }

    function playCoinSound() {
        if (!playAudioSample('coin', 0.28, 0.96 + Math.random() * 0.1)) {
            playTone(980, 0.10, 'square', 0.045, 1460);
            setTimeout(function () { playTone(1460, 0.10, 'square', 0.035, 1850); }, 55);
        }
    }

    function playCrashSound() {
        if (!playAudioSample('crash', 1.15, 0.94 + Math.random() * 0.12)) {
            playTone(110, 0.42, 'sawtooth', 0.34, 34);
        }
    }

    function playGearSound() {
        if (!playAudioSample('gear', 0.5, 0.96 + Math.random() * 0.1)) {
            playTone(240, 0.06, 'square', 0.08, 160);
        }
    }

    function updateAudio() {
        if (!audioCtx || !audioSynth || !audioMaster) return;
        try {
            var now = audioCtx.currentTime;
            var speed = displaySpeed || 0;
            var running = active && ready && !runOver && !paused;
            var freeRev = currentGear === 'N';
            var rev = freeRev ? revLevel : clamp(engineRpm / 8000, 0, 1);
            if (garage) { running = true; rev = 0.06; }
            var hasEngine = !!(audioLoops.engineLow && audioLoops.engineHigh);
            var hasWind = !!(audioLoops.windLow && audioLoops.windHigh);
            var synthGain = running ? (hasEngine ? 0.020 : 0.11 + rev * 0.09) : 0;
            audioSynth.engineGain.gain.setTargetAtTime(synthGain, now, 0.08);
            audioSynth.engineOsc.frequency.setTargetAtTime(48 + rev * 165, now, 0.06);
            audioSynth.subOsc.frequency.setTargetAtTime(76 + rev * 236, now, 0.06);
            audioSynth.engineFilter.frequency.setTargetAtTime(460 + speed * 12 + (input.nitro && nitro > 0 ? 360 : 0), now, 0.1);
            audioSynth.windGain.gain.setTargetAtTime(running && !hasWind ? Math.min(0.08, speed / 900) : 0, now, 0.12);
            audioSynth.windFilter.frequency.setTargetAtTime(520 + speed * 8, now, 0.12);

            if (hasEngine) {
                audioLoops.engineLow.gain.gain.setTargetAtTime(running ? 0.36 + rev * 0.62 : 0, now, 0.09);
                audioLoops.engineHigh.gain.gain.setTargetAtTime(running ? Math.max(0, rev - 0.30) * 1.05 : 0, now, 0.09);
                audioLoops.engineLow.src.playbackRate.setTargetAtTime(0.78 + rev * 0.96, now, 0.1);
                audioLoops.engineHigh.src.playbackRate.setTargetAtTime(0.86 + rev * 1.18, now, 0.1);
            }
            if (hasWind) {
                var windFrac = Math.min(1, speed / 95);
                audioLoops.windLow.gain.gain.setTargetAtTime(running ? 0.05 + windFrac * 0.26 : 0, now, 0.12);
                audioLoops.windHigh.gain.gain.setTargetAtTime(running ? Math.max(0, windFrac - 0.4) * 0.28 : 0, now, 0.12);
                audioLoops.windLow.src.playbackRate.setTargetAtTime(0.82 + windFrac * 0.52, now, 0.14);
                audioLoops.windHigh.src.playbackRate.setTargetAtTime(0.9 + windFrac * 0.7, now, 0.14);
            }
            audioMaster.gain.setTargetAtTime(sound ? 0.48 : 0, now, 0.1);
        } catch (e) {}
    }

    function loadRapier() {
        if (rapier) return Promise.resolve(rapier);
        if (!rapierPromise) {
            rapierPromise = import(RAPIER_URL).then(function (mod) {
                var api = mod && mod.default ? mod.default : mod;
                return Promise.resolve(api.init ? api.init() : null).then(function () {
                    rapier = api;
                    return api;
                });
            }).catch(function (error) {
                rapierPromise = null;
                throw error;
            });
        }
        return rapierPromise;
    }

    /* --------------------------------------------------------------------
       Scene / visuals
       -------------------------------------------------------------------- */

    function createSky() {
        if (engineIsWebGPU) {
            // The custom GLSL ShaderMaterial sky is WebGL-only; the clear color stands in on WebGPU.
            scene.clearColor = new BABYLON.Color4(0.008, 0.014, 0.035, 1);
            return;
        }
        try {
            if (!BABYLON.Effect.ShadersStore['lessfunSkyVertexShader']) {
                BABYLON.Effect.ShadersStore['lessfunSkyVertexShader'] =
                    'precision highp float;attribute vec3 position;uniform mat4 worldViewProjection;varying vec3 vDir;' +
                    'void main(void){vDir=position;gl_Position=worldViewProjection*vec4(position,1.0);}';
                BABYLON.Effect.ShadersStore['lessfunSkyFragmentShader'] =
                    'precision highp float;varying vec3 vDir;' +
                    'void main(void){' +
                    'vec3 d=normalize(vDir);float h=clamp(d.y*0.5+0.5,0.0,1.0);' +
                    'vec3 low=vec3(0.045,0.085,0.15);vec3 mid=vec3(0.015,0.035,0.075);vec3 top=vec3(0.003,0.007,0.022);' +
                    'vec3 col=mix(low,mid,smoothstep(0.35,0.62,h));col=mix(col,top,smoothstep(0.58,0.97,h));' +
                    'float hash=fract(sin(dot(d.xz,vec2(127.1,311.7)))*43758.5453);' +
                    'float stars=step(0.9972,hash)*smoothstep(0.10,0.58,h);' +
                    'col+=vec3(0.72,0.82,1.0)*stars*0.8;' +
                    'float md=dot(d,normalize(vec3(0.42,0.30,-0.86)));' +
                    'float moon=smoothstep(0.99955,0.99985,md);' +
                    'float halo=pow(max(md,0.0),180.0);' +
                    'col+=vec3(0.72,0.82,1.0)*moon*1.15;' +
                    'col+=vec3(0.28,0.44,0.76)*halo*0.42;' +
                    'float horizon=smoothstep(0.58,0.44,h);' +
                    'col+=vec3(0.11,0.065,0.030)*horizon*0.38;' +
                    'gl_FragColor=vec4(col,1.0);}';
            }
            var mat = new BABYLON.ShaderMaterial('lessfunSky', scene, {
                vertex: 'lessfunSky',
                fragment: 'lessfunSky'
            }, {
                attributes: ['position'],
                uniforms: ['worldViewProjection']
            });
            mat.backFaceCulling = false;
            mat.disableDepthWrite = true;
            mat.freeze();
            sky = BABYLON.MeshBuilder.CreateSphere('skyDome', { diameter: 2400, segments: 20, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene);
            sky.material = mat;
            sky.infiniteDistance = true;
            sky.isPickable = false;
            sky.applyFog = false;
        } catch (e) {
            scene.clearColor = new BABYLON.Color4(0.10, 0.18, 0.26, 1);
        }
    }

    function makeBakedRoadTexture() {
        var size = 512;
        var tex = new BABYLON.DynamicTexture('bakedRoadLighting', { width: size, height: size }, scene, false);
        var ctx = tex.getContext();
        var i, x, y, g;

        ctx.fillStyle = '#262a2e';
        ctx.fillRect(0, 0, size, size);

        // Fine aggregate and long tar repairs baked into the albedo.
        for (i = 0; i < 3400; i++) {
            x = Math.random() * size;
            y = Math.random() * size;
            var a = 0.018 + Math.random() * 0.05;
            ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + (a + 0.02) + ')';
            ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 5);
        }
        ctx.strokeStyle = 'rgba(9,10,12,0.26)';
        ctx.lineWidth = 2;
        for (i = 0; i < 5; i++) {
            ctx.beginPath();
            y = Math.random() * size;
            ctx.moveTo(0, y);
            for (x = 0; x <= size; x += 32) {
                y += (Math.random() - 0.5) * 8;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }

        // Shoulder / road edge baked ambient occlusion.
        var edge = ctx.createLinearGradient(0, 0, 34, 0);
        edge.addColorStop(0, 'rgba(0,0,0,0.46)');
        edge.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = edge;
        ctx.fillRect(0, 0, 34, size);
        edge = ctx.createLinearGradient(size, 0, size - 34, 0);
        edge.addColorStop(0, 'rgba(0,0,0,0.46)');
        edge.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = edge;
        ctx.fillRect(size - 34, 0, 34, size);

        // Baked pools of warm sodium light on the asphalt.
        var pools = [
            [size * 0.18, size * 0.20, 104, 0.29],
            [size * 0.82, size * 0.20, 104, 0.29],
            [size * 0.18, size * 0.70, 112, 0.24],
            [size * 0.82, size * 0.70, 112, 0.24],
            [size * 0.50, size * 0.48, 190, 0.11]
        ];
        for (i = 0; i < pools.length; i++) {
            g = ctx.createRadialGradient(pools[i][0], pools[i][1], 2, pools[i][0], pools[i][1], pools[i][2]);
            g.addColorStop(0, 'rgba(255,187,102,' + pools[i][3] + ')');
            g.addColorStop(0.42, 'rgba(255,169,76,' + (pools[i][3] * 0.45) + ')');
            g.addColorStop(1, 'rgba(255,145,55,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, size, size);
        }

        // Bake soft vehicle-width sheen down each lane.
        for (i = 0; i < 6; i++) {
            var cx = (i + 0.5) * size / 6;
            g = ctx.createLinearGradient(cx - 20, 0, cx + 20, 0);
            g.addColorStop(0, 'rgba(255,255,255,0)');
            g.addColorStop(0.5, 'rgba(255,255,255,0.028)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(cx - 20, 0, 40, size);
        }

        // Six lanes: five interior dashed lines, solid painted shoulders.
        ctx.fillStyle = 'rgba(235,238,229,0.80)';
        for (i = 1; i <= 5; i++) {
            x = (i * size / 6) - 2;
            for (y = 8; y < size; y += 148) {
                ctx.fillRect(x, y, 4, 74);
            }
        }
        ctx.fillStyle = 'rgba(235,238,229,0.76)';
        ctx.fillRect(18, 0, 5, size);
        ctx.fillRect(size - 23, 0, 5, size);

        // Slightly brighter tyre tracks / reflected sky in the light pools.
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = '#e8d6b4';
        for (i = 0; i < 6; i++) {
            x = (i + 0.30) * size / 6;
            ctx.fillRect(x, 0, 3, size);
            ctx.fillRect(x + 24, 0, 3, size);
        }
        ctx.globalAlpha = 1;

        tex.update(false);
        tex.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
        tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
        tex.uScale = 1;
        tex.vScale = ROAD_LENGTH / 40;
        tex.anisotropicFilteringLevel = 8;
        return tex;
    }

    /* A runway surface: one wide strip of tarmac with real airport
       markings — solid white edge lines, a dashed centreline, threshold
       bars at both ends and side tick marks. The texture repeats down the
       length, so the threshold bars are drawn as separate geometry at the
       two ends of the strip instead. */
    function makeRunwayTexture() {
        var size = 512;
        var tex = new BABYLON.DynamicTexture('bakedRunwaySurface', { width: size, height: size }, scene, false);
        var ctx = tex.getContext();
        var i, x, y, g;

        // Runway tarmac: cooler and slightly darker than the highway asphalt.
        ctx.fillStyle = '#2a2d31';
        ctx.fillRect(0, 0, size, size);

        // Fine aggregate.
        for (i = 0; i < 3000; i++) {
            x = Math.random() * size;
            y = Math.random() * size;
            var a = 0.015 + Math.random() * 0.045;
            ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + (a + 0.02) + ')';
            ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 5);
        }
        // Long tar repairs and the rubber skid streaks near the centreline.
        ctx.strokeStyle = 'rgba(9,10,12,0.22)';
        ctx.lineWidth = 2;
        for (i = 0; i < 4; i++) {
            ctx.beginPath();
            y = Math.random() * size;
            ctx.moveTo(0, y);
            for (x = 0; x <= size; x += 32) {
                y += (Math.random() - 0.5) * 8;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        ctx.fillStyle = 'rgba(18,18,20,0.20)';
        ctx.fillRect(size * 0.5 - 26, 0, 12, size);
        ctx.fillRect(size * 0.5 + 14, 0, 12, size);

        // Soft darkening at the very edges where the tarmac meets the land.
        var edge = ctx.createLinearGradient(0, 0, 40, 0);
        edge.addColorStop(0, 'rgba(0,0,0,0.34)');
        edge.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = edge;
        ctx.fillRect(0, 0, 40, size);
        edge = ctx.createLinearGradient(size, 0, size - 40, 0);
        edge.addColorStop(0, 'rgba(0,0,0,0.34)');
        edge.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = edge;
        ctx.fillRect(size - 40, 0, 40, size);

        // Dashed centreline down the middle of the strip.
        ctx.fillStyle = 'rgba(240,242,236,0.86)';
        ctx.fillRect(size * 0.5 - 3, 0, 6, size);

        // Solid white edge lines.
        ctx.fillStyle = 'rgba(240,242,236,0.80)';
        ctx.fillRect(26, 0, 6, size);
        ctx.fillRect(size - 32, 0, 6, size);

        // Side tick marks: short bars marching down the shoulders.
        ctx.fillStyle = 'rgba(240,242,236,0.42)';
        for (y = 20; y < size; y += 128) {
            ctx.fillRect(48, y, 22, 5);
            ctx.fillRect(size - 70, y, 22, 5);
        }

        tex.update(false);
        tex.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
        tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
        tex.uScale = 1;
        // The mesh UVs already carry the world distance (one texture repeat
        // every 60 units), so the texture itself must not scale them again.
        tex.vScale = 1;
        tex.anisotropicFilteringLevel = 8;
        return tex;
    }

    /* ================================================================
       The infinite runway.

       The strip is one long ribbon of geometry that is rewritten in place
       as the car drives. When the car gets near the end of the current
       strip, the whole thing is rebuilt a chunk further along. Because the
       centreline curve is periodic, the rebuilt strip lines up exactly with
       where the old one ended, so there is never a visible seam.
       ================================================================ */

    // Build (or rebuild) the runway strip and the land either side of it so
    // they cover [startZ, startZ + INF_CHUNK].
    function buildInfiniteStrip(startZ) {
        infChunkStart = startZ;

        // --- The runway surface ---
        var roadPositions = [], roadIndices = [], roadUvs = [];
        for (var ri = 0; ri <= infRoadSegments; ri++) {
            var t = ri / infRoadSegments;
            var rz = startZ + t * INF_CHUNK;
            var rx = highwayCurveX(rz);
            roadPositions.push(rx - ROAD_WIDTH / 2, 0.02, rz);
            roadPositions.push(rx + ROAD_WIDTH / 2, 0.02, rz);
            // V runs with the world distance so the markings scroll smoothly
            // when the strip is rebuilt at a new offset.
            roadUvs.push(0, rz / 60);
            roadUvs.push(1, rz / 60);
            if (ri < infRoadSegments) {
                var base = ri * 2;
                roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
            }
        }
        var roadNormals = [];
        BABYLON.VertexData.ComputeNormals(roadPositions, roadIndices, roadNormals);
        if (!infRoadData) {
            infRoadData = new BABYLON.VertexData();
            infRoadData.positions = roadPositions;
            infRoadData.indices = roadIndices;
            infRoadData.uvs = roadUvs;
            infRoadData.normals = roadNormals;
            infRoad = new BABYLON.Mesh('runwayStrip', scene);
            infRoadData.applyToMesh(infRoad, true);
            infRoad.receiveShadows = true;
            var roadMat = new BABYLON.PBRMaterial('bakedRoadMaterial', scene);
            roadMat.albedoTexture = makeRunwayTexture();
            roadMat.albedoColor = new BABYLON.Color3(1, 1, 1);
            roadMat.metallic = 0.16;
            roadMat.roughness = 0.58;
            roadMat.environmentIntensity = 1.05;
            roadMat.clearCoat.isEnabled = true;
            roadMat.clearCoat.intensity = 0.34;
            roadMat.clearCoat.roughness = 0.14;
            roadMat.backFaceCulling = false;
            infRoad.material = roadMat;
            infRoad.alwaysSelectAsActiveMesh = true;
            highwayMeshes.push(infRoad);
        } else {
            infRoad.updateVerticesData(BABYLON.VertexBuffer.PositionKind, roadPositions, false, false);
            infRoad.updateVerticesData(BABYLON.VertexBuffer.NormalKind, roadNormals, false, false);
            infRoad.updateVerticesData(BABYLON.VertexBuffer.UVKind, roadUvs, false, false);
        }

        // --- The land either side ---
        if (FEATURES.land) {
            var halfWidth = 900;
            var landPositions = [], landIndices = [], landUvs = [], landNormals = [];
            for (var li = 0; li <= infLandSegments; li++) {
                var lt = li / infLandSegments;
                var lz = startZ + lt * INF_CHUNK;
                var lx = highwayCurveX(lz);
                landPositions.push(lx - halfWidth, -0.06, lz);
                landPositions.push(lx + halfWidth, -0.06, lz);
                landUvs.push(0, lz / 120);
                landUvs.push(26, lz / 120);
                if (li < infLandSegments) {
                    var lbase = li * 2;
                    landIndices.push(lbase, lbase + 1, lbase + 2, lbase + 1, lbase + 3, lbase + 2);
                }
            }
            BABYLON.VertexData.ComputeNormals(landPositions, landIndices, landNormals);
            if (!infLandData) {
                infLandData = new BABYLON.VertexData();
                infLandData.positions = landPositions;
                infLandData.indices = landIndices;
                infLandData.uvs = landUvs;
                infLandData.normals = landNormals;
                infLand = new BABYLON.Mesh('surroundingLand', scene);
                infLandData.applyToMesh(infLand, true);
                infLand.receiveShadows = true;
                infLand.isPickable = false;
                var grassMat = new BABYLON.PBRMaterial('landGrass', scene);
                grassMat.albedoTexture = makeLandTexture();
                grassMat.albedoColor = new BABYLON.Color3(1, 1, 1);
                grassMat.metallic = 0;
                grassMat.roughness = 0.95;
                grassMat.environmentIntensity = 0.85;
                infLand.material = grassMat;
                infLand.alwaysSelectAsActiveMesh = true;
                highwayMeshes.push(infLand);
            } else {
                infLand.updateVerticesData(BABYLON.VertexBuffer.PositionKind, landPositions, false, false);
                infLand.updateVerticesData(BABYLON.VertexBuffer.NormalKind, landNormals, false, false);
                infLand.updateVerticesData(BABYLON.VertexBuffer.UVKind, landUvs, false, false);
            }
        }

        // --- The painted threshold a little way into the strip ---
        buildInfiniteThreshold(startZ + INF_CHUNK * 0.25);
    }

    // The threshold bars sit at a fixed point ahead of the strip's start and
    // are moved forward whenever the strip is rebuilt. They mark a landing
    // zone, not the end of the runway — the strip itself continues past them.
    function buildInfiniteThreshold(z) {
        if (!infThreshold) {
            var paint = new BABYLON.StandardMaterial('runwayPaint', scene);
            paint.diffuseColor = new BABYLON.Color3(0.94, 0.95, 0.92);
            paint.emissiveColor = new BABYLON.Color3(0.20, 0.21, 0.20);
            paint.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);

            var barCount = 6;
            var barWidth = 1.5;
            var gap = 2.4;
            var stripeSpan = barCount * barWidth + (barCount - 1) * gap;
            var startOffset = -stripeSpan / 2;

            infThreshold = new BABYLON.TransformNode('runwayThreshold', scene);
            for (var b = 0; b < barCount; b++) {
                var bar = BABYLON.MeshBuilder.CreateBox('thresholdBar' + b, {
                    width: barWidth, height: 0.03, depth: 26
                }, scene);
                bar.position.set(startOffset + b * (barWidth + gap), 0.03, 0);
                bar.material = paint;
                bar.parent = infThreshold;
                bar.isPickable = false;
                bar.receiveShadows = true;
            }
            for (var t = 0; t < 2; t++) {
                for (var s = 0; s < 3; s++) {
                    var zoneBar = BABYLON.MeshBuilder.CreateBox('tdzBar' + t + '_' + s, {
                        width: 1.1, height: 0.03, depth: 14
                    }, scene);
                    zoneBar.position.set((s - 1) * 6.5 - 5.0, 0.03, 78 + t * 52);
                    zoneBar.material = paint;
                    zoneBar.parent = infThreshold;
                    zoneBar.isPickable = false;
                }
            }
            highwayMeshes.push(infThreshold);
        }
        infThresholdZ = z;
        infThreshold.position.set(highwayCurveX(z), 0, z);
        infThreshold.rotation.y = Math.atan2(highwayCurveX(z + 5) - highwayCurveX(z - 5), 10);
    }

    // Keep the strip ahead of the car. When the car drives past the end of
    // the current chunk, the strip is rebuilt starting at the next chunk.
    function updateInfiniteStrip(carZ) {
        if (!FEATURES.infinite) return;
        // The strip has to cover the car, so the start must be at or before
        // it. Rounding down to the nearest chunk guarantees that, and it
        // also means consecutive rebuilds are always exactly one chunk
        // apart — which is what keeps the seam invisible.
        var chunkIndex = Math.floor(carZ / INF_CHUNK);
        var targetStart = chunkIndex * INF_CHUNK;
        if (targetStart !== infChunkStart) {
            buildInfiniteStrip(targetStart);
            moveInfiniteGround(targetStart);
        }
    }

    // The ground collider follows the strip so the car always has tarmac and
    // land under it, no matter how far it has driven.
    function moveInfiniteGround(startZ) {
        if (!infGroundBody || !world || !rapier) return;
        var half = FEATURES.guardrails ? 600 : 1000;
        infGroundBody.setTranslation({ x: 0, y: -0.5, z: startZ + INF_CHUNK / 2 }, true);
        if (infGroundCollider) {
            infGroundCollider.setHalfExtents({ x: half, y: 0.5, z: INF_CHUNK / 2 });
        }
    }

    function createEnvironment() {
        var low = isLowPower();
        scene.clearColor = new BABYLON.Color4(0.008, 0.014, 0.035, 1);
        scene.ambientColor = new BABYLON.Color3(0.045, 0.055, 0.09);
        scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
        // The aircraft moves three times as fast, so it would reach the
        // fog wall in a third of the distance. Thin the fog for it so
        // the runway ahead stays visible — at 600 mph it covers 536
        // units a second, so it needs a long view.
        scene.fogDensity = FEATURES.aircraft ? 0.00045 : 0.0016;
        scene.fogColor = new BABYLON.Color3(0.025, 0.035, 0.065);

        try {
            var env = BABYLON.CubeTexture.CreateFromPrefilteredData(HDR_URL, scene);
            env.name = 'hdrEnvironment';
            scene.environmentTexture = env;
            scene.environmentIntensity = 0.42;
        } catch (e) { /* baked lighting + analytic lights still work */ }

        createSky();

        hemi = new BABYLON.HemisphericLight('skyFill', new BABYLON.Vector3(0, 1, 0), scene);
        hemi.intensity = 0.24;
        hemi.diffuse = new BABYLON.Color3(0.34, 0.48, 0.78);
        hemi.groundColor = new BABYLON.Color3(0.018, 0.022, 0.04);

        sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.36, -1.0, 0.58), scene);
        sun.position = new BABYLON.Vector3(60, 90, -90);
        sun.intensity = 0.88;
        sun.diffuse = new BABYLON.Color3(0.52, 0.66, 1.0);
        sun.specular = new BABYLON.Color3(0.62, 0.76, 1.0);
        sun.shadowMinZ = 1;
        sun.shadowMaxZ = 220;
        sun.autoUpdateExtends = false;
        // The shadow frustum has to cover the whole vehicle. An A350 has a
        // 62 m wingspan, so the box is much wider for it than for a car.
        var shadowBox = FEATURES.aircraft ? 50 : 45;
        sun.orthoLeft = -shadowBox;
        sun.orthoRight = shadowBox;
        sun.orthoTop = shadowBox;
        sun.orthoBottom = -shadowBox;

        shadow = new BABYLON.ShadowGenerator(low ? 512 : 1024, sun);
        shadow.useBlurExponentialShadowMap = true;
        shadow.blurKernel = low ? 16 : 28;
        shadow.darkness = 0.34;
        shadow.bias = 0.0015;

        if (FEATURES.infinite) {
            // The runway is recycled ahead of the car, so it never ends.
            buildInfiniteStrip(0);
        } else {
        var roadSegments = 1200;
        var roadPositions = [], roadIndices = [], roadUvs = [];
        for (var ri = 0; ri <= roadSegments; ri++) {
            var rz = (ri / roadSegments) * ROAD_LENGTH;
            var rx = highwayCurveX(rz);
            roadPositions.push(rx - ROAD_WIDTH / 2, 0.02, rz);
            roadPositions.push(rx + ROAD_WIDTH / 2, 0.02, rz);
            roadUvs.push(0, ri / roadSegments);
            roadUvs.push(1, ri / roadSegments);
            if (ri < roadSegments) {
                var base = ri * 2;
                roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
            }
        }
        var roadNormals = [];
        BABYLON.VertexData.ComputeNormals(roadPositions, roadIndices, roadNormals);
        var roadData = new BABYLON.VertexData();
        roadData.positions = roadPositions;
        roadData.indices = roadIndices;
        roadData.uvs = roadUvs;
        roadData.normals = roadNormals;
        var road = new BABYLON.Mesh(FEATURES.runway ? 'runwayStrip' : 'coastalRoad', scene);
        roadData.applyToMesh(road);
        road.receiveShadows = true;
        var roadMat = new BABYLON.PBRMaterial('bakedRoadMaterial', scene);
        roadMat.albedoTexture = FEATURES.runway ? makeRunwayTexture() : makeBakedRoadTexture();
        roadMat.albedoColor = new BABYLON.Color3(1, 1, 1);
        roadMat.metallic = 0.16;
        roadMat.roughness = 0.58;
        roadMat.environmentIntensity = 1.05;
        roadMat.clearCoat.isEnabled = true;
        roadMat.clearCoat.intensity = 0.34;
        roadMat.clearCoat.roughness = 0.14;
        roadMat.backFaceCulling = false;
        road.material = roadMat;
        highwayMeshes.push(road);

        if (FEATURES.land) createSurroundingLand();
        }

        if (FEATURES.scenery) {
            var sand = BABYLON.MeshBuilder.CreateGround('beachSand', {
                width: 180, height: ROAD_LENGTH, subdivisions: 1
            }, scene);
            sand.position.y = -0.18;
            sand.position.z = ROAD_LENGTH / 2;
            var sandMat = new BABYLON.PBRMaterial('sandMaterial', scene);
            sandMat.albedoColor = new BABYLON.Color3(0.58, 0.47, 0.32);
            sandMat.metallic = 0;
            sandMat.roughness = 0.96;
            sand.material = sandMat;
            sand.freezeWorldMatrix();
            highwayMeshes.push(sand);

            var water = BABYLON.MeshBuilder.CreateGround('ocean', {
                width: 1400, height: ROAD_LENGTH + 600, subdivisions: 1
            }, scene);
            water.position.y = -0.52;
            water.position.z = ROAD_LENGTH / 2;
            var waterMat = new BABYLON.PBRMaterial('oceanMaterial', scene);
            waterMat.albedoColor = new BABYLON.Color3(0.035, 0.19, 0.31);
            waterMat.metallic = 0.48;
            waterMat.roughness = 0.08;
            waterMat.environmentIntensity = 1.35;
            water.material = waterMat;
            water.freezeWorldMatrix();
            highwayMeshes.push(water);
        }

        // Curved guardrail ribbons follow the road centreline.
        if (FEATURES.guardrails && !FEATURES.infinite) {
            var railMat = new BABYLON.PBRMaterial('guardrailMaterial', scene);
            railMat.albedoColor = new BABYLON.Color3(0.24, 0.27, 0.29);
            railMat.metallic = 0.55;
            railMat.roughness = 0.45;
            railMat.backFaceCulling = false;
            [-1, 1].forEach(function (side) {
                var railPositions = [], railIndices = [], railNormals = [];
                for (var gi = 0; gi <= roadSegments; gi++) {
                    var gz = (gi / roadSegments) * ROAD_LENGTH;
                    var gx = highwayCurveX(gz) + side * (ROAD_WIDTH / 2 + 0.5);
                    railPositions.push(gx, 0.02, gz);
                    railPositions.push(gx, 0.86, gz);
                    if (gi < roadSegments) {
                        var gb = gi * 2;
                        railIndices.push(gb, gb + 2, gb + 1, gb + 1, gb + 2, gb + 3);
                    }
                }
                BABYLON.VertexData.ComputeNormals(railPositions, railIndices, railNormals);
                var railData = new BABYLON.VertexData();
                railData.positions = railPositions;
                railData.indices = railIndices;
                railData.normals = railNormals;
                var rail = new BABYLON.Mesh('guardrail' + side, scene);
                railData.applyToMesh(rail);
                rail.material = railMat;
                rail.receiveShadows = true;
                highwayMeshes.push(rail);
            });
        }

        if (FEATURES.scenery) {
            createRoadsideLights(low);
            createPalms(low);
            createPines();
            createMountains();
            createRoadSigns();
            createTunnels();
        }
        if (FEATURES.tolls) createTollPlazas();
        if (FEATURES.stations) createServiceStations();
        if (FEATURES.events) createHighwayEvents();
        if (FEATURES.scenery) loadStreetLampModel(low);
    }

    /* Flat open land around the strip. It follows the same sweeping curve as
       the runway so the ground never pokes through the tarmac, and it is
       built as a wide ribbon rather than a flat plane for the same reason. */
    function createSurroundingLand() {
        var landSegments = 240;
        var halfWidth = 900;
        var positions = [], indices = [], normals = [], uvs = [];
        for (var li = 0; li <= landSegments; li++) {
            var lz = (li / landSegments) * ROAD_LENGTH;
            var lx = highwayCurveX(lz);
            positions.push(lx - halfWidth, -0.06, lz);
            positions.push(lx + halfWidth, -0.06, lz);
            uvs.push(0, li / landSegments);
            uvs.push(1, li / landSegments);
            if (li < landSegments) {
                var lbase = li * 2;
                indices.push(lbase, lbase + 1, lbase + 2, lbase + 1, lbase + 3, lbase + 2);
            }
        }
        BABYLON.VertexData.ComputeNormals(positions, indices, normals);
        var landData = new BABYLON.VertexData();
        landData.positions = positions;
        landData.indices = indices;
        landData.normals = normals;
        landData.uvs = uvs;
        var land = new BABYLON.Mesh('surroundingLand', scene);
        landData.applyToMesh(land);
        land.receiveShadows = true;
        land.isPickable = false;

        var grassMat = new BABYLON.PBRMaterial('landGrass', scene);
        grassMat.albedoTexture = makeLandTexture();
        grassMat.albedoColor = new BABYLON.Color3(1, 1, 1);
        grassMat.metallic = 0;
        grassMat.roughness = 0.95;
        grassMat.environmentIntensity = 0.85;
        land.material = grassMat;
        land.freezeWorldMatrix();
        highwayMeshes.push(land);

        // A flat apron either side of the threshold so the runway does not
        // just end in mid-air at the far end of the strip.
        createRunwayThreshold();
    }

    /* Mottled grass/dirt texture for the land around the strip. */
    function makeLandTexture() {
        var size = 512;
        var tex = new BABYLON.DynamicTexture('landTexture', { width: size, height: size }, scene, false);
        var ctx = tex.getContext();
        var i, x, y, g;

        ctx.fillStyle = '#2f3a26';
        ctx.fillRect(0, 0, size, size);

        // Broad patches of lighter and darker grass.
        for (i = 0; i < 90; i++) {
            x = Math.random() * size;
            y = Math.random() * size;
            var r = 30 + Math.random() * 110;
            g = ctx.createRadialGradient(x, y, 2, x, y, r);
            var light = Math.random() > 0.5;
            g.addColorStop(0, light ? 'rgba(96,116,72,0.22)' : 'rgba(28,36,22,0.24)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        // Fine speckle so the ground does not look flat up close.
        for (i = 0; i < 5200; i++) {
            x = Math.random() * size;
            y = Math.random() * size;
            var a = 0.02 + Math.random() * 0.07;
            ctx.fillStyle = Math.random() > 0.5 ? 'rgba(150,170,110,' + a + ')' : 'rgba(20,26,16,' + a + ')';
            ctx.fillRect(x, y, 1 + Math.random() * 3, 1 + Math.random() * 3);
        }
        tex.update(false);
        tex.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;
        tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
        tex.uScale = 26;
        // The mesh UVs already carry the world distance (one repeat every 120
        // units), so the texture must not scale them again.
        tex.vScale = 1;
        tex.anisotropicFilteringLevel = 4;
        return tex;
    }

    /* The painted threshold at each end of the strip: a row of white bars
       across the runway, plus the runway designator numbers at each end. */
    function createRunwayThreshold() {
        var paint = new BABYLON.StandardMaterial('runwayPaint', scene);
        paint.diffuseColor = new BABYLON.Color3(0.94, 0.95, 0.92);
        paint.emissiveColor = new BABYLON.Color3(0.20, 0.21, 0.20);
        paint.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);

        var barCount = 6;
        var barWidth = 1.5;
        var gap = 2.4;
        var stripeSpan = barCount * barWidth + (barCount - 1) * gap;
        var startOffset = -stripeSpan / 2;

        // One threshold at each end of the strip.
        [{ z: 120, flip: 1 }, { z: ROAD_LENGTH - 120, flip: -1 }].forEach(function (end) {
            var cx = highwayCurveX(end.z);
            var yaw = Math.atan2(highwayCurveX(end.z + 5) - highwayCurveX(end.z - 5), 10);
            var root = new BABYLON.TransformNode('runwayThreshold' + end.z, scene);
            root.position.set(cx, 0, end.z);
            root.rotation.y = yaw;
            for (var b = 0; b < barCount; b++) {
                var bar = BABYLON.MeshBuilder.CreateBox('thresholdBar' + end.z + '_' + b, {
                    width: barWidth, height: 0.03, depth: 26
                }, scene);
                bar.position.set(startOffset + b * (barWidth + gap), 0.03, 0);
                bar.material = paint;
                bar.parent = root;
                bar.isPickable = false;
                bar.receiveShadows = true;
            }
            // Two touchdown-zone bar groups further in from the threshold.
            for (var t = 0; t < 2; t++) {
                for (var s = 0; s < 3; s++) {
                    var zoneBar = BABYLON.MeshBuilder.CreateBox('tdzBar' + end.z + '_' + t + '_' + s, {
                        width: 1.1, height: 0.03, depth: 14
                    }, scene);
                    zoneBar.position.set((s - 1) * 6.5 - 5.0, 0.03, end.flip * (78 + t * 52));
                    zoneBar.material = paint;
                    zoneBar.parent = root;
                    zoneBar.isPickable = false;
                }
            }
            highwayMeshes.push(root);
        });
    }

    function createRoadsideLights(low) {
        var poleMat = new BABYLON.PBRMaterial('lampPole', scene);
        poleMat.albedoColor = new BABYLON.Color3(0.18, 0.20, 0.22);
        poleMat.metallic = 0.72;
        poleMat.roughness = 0.35;
        var bulbMat = new BABYLON.StandardMaterial('lampBulb', scene);
        bulbMat.diffuseColor = new BABYLON.Color3(1, 0.72, 0.36);
        bulbMat.emissiveColor = new BABYLON.Color3(1, 0.54, 0.18);
        bulbMat.disableLighting = true;

        var pole = BABYLON.MeshBuilder.CreateCylinder('lampPoleSource', { height: 7.6, diameter: 0.19, tessellation: 8 }, scene);
        pole.material = poleMat;
        pole.isVisible = false;
        var arm = BABYLON.MeshBuilder.CreateBox('lampArmSource', { width: 2.1, height: 0.14, depth: 0.14 }, scene);
        arm.material = poleMat;
        arm.isVisible = false;
        var bulb = BABYLON.MeshBuilder.CreateSphere('lampBulbSource', { diameter: 0.46, segments: 8 }, scene);
        bulb.material = bulbMat;
        bulb.isVisible = false;

        var count = low ? 70 : 130;
        for (var side = -1; side <= 1; side += 2) {
            for (var i = 0; i < count; i++) {
                var z = 40 + i * (ROAD_LENGTH / count);
                var x = highwayCurveX(z) + side * (ROAD_WIDTH / 2 + 1.55);
                var p = pole.createInstance('lampPole' + side + '_' + i);
                p.position.set(x, 3.8, z);
                p.freezeWorldMatrix();
                var a = arm.createInstance('lampArm' + side + '_' + i);
                a.position.set(x - side * 1.02, 7.46, z);
                a.freezeWorldMatrix();
                var b = bulb.createInstance('lampBulb' + side + '_' + i);
                b.position.set(x - side * 2.0, 7.33, z);
                b.freezeWorldMatrix();
                proceduralLampMeshes.push(p, a);
            }
        }
    }

    function loadStreetLampModel(low) {
        if (!BABYLON.SceneLoader || !BABYLON.SceneLoader.ImportMeshAsync) return;
        BABYLON.SceneLoader.ImportMeshAsync('', 'models/', 'streetlamp.glb', scene).then(function (res) {
            if (!active) return;
            var parts = res.meshes.filter(function (m) { return m.getTotalVertices && m.getTotalVertices() > 0; });
            if (!parts.length) return;
            var scale = 7.6 / 4.335;
            var count = low ? 70 : 130;
            parts.forEach(function (part) {
                part.computeWorldMatrix(true);
                var local = part.getWorldMatrix().clone();
                part.parent = null;
                part.isPickable = false;
                for (var side = -1; side <= 1; side += 2) {
                    for (var i = 0; i < count; i++) {
                        var z = 40 + i * (ROAD_LENGTH / count);
                        var x = highwayCurveX(z) + side * (ROAD_WIDTH / 2 + 1.55);
                        var world = BABYLON.Matrix.Compose(
                            new BABYLON.Vector3(scale, scale, scale),
                            BABYLON.Quaternion.RotationYawPitchRoll(side < 0 ? 0 : Math.PI, 0, 0),
                            new BABYLON.Vector3(x, 0, z)
                        );
                        part.thinInstanceAdd(local.multiply(world), true);
                    }
                }
            });
            proceduralLampMeshes.forEach(function (m) { m.setEnabled(false); });
            proceduralLampMeshes = [];
        }).catch(function () {
            // The procedural lamps remain if the online model cannot load.
        });
    }

    function createPalms(low) {
        var trunkMat = new BABYLON.PBRMaterial('palmTrunk', scene);
        trunkMat.albedoColor = new BABYLON.Color3(0.30, 0.22, 0.13);
        trunkMat.roughness = 0.94;
        var leafMat = new BABYLON.PBRMaterial('palmLeaf', scene);
        leafMat.albedoColor = new BABYLON.Color3(0.075, 0.25, 0.11);
        leafMat.roughness = 0.88;
        leafMat.backFaceCulling = false;

        var trunk = BABYLON.MeshBuilder.CreateCylinder('palmTrunkSource', { height: 6.2, diameterTop: 0.2, diameterBottom: 0.42, tessellation: 7 }, scene);
        trunk.material = trunkMat;
        trunk.isVisible = false;
        var crown = BABYLON.MeshBuilder.CreateSphere('palmCrownSource', { diameter: 3.8, segments: 6, slice: 0.55 }, scene);
        crown.material = leafMat;
        crown.isVisible = false;

        var count = low ? 22 : 38;
        for (var side = -1; side <= 1; side += 2) {
            for (var i = 0; i < count; i++) {
                var z = 80 + i * (ROAD_LENGTH / count) + (i % 3) * 9;
                var x = highwayCurveX(z) + side * (32 + (i % 4) * 4.5);
                var t = trunk.createInstance('palmTrunk' + side + '_' + i);
                t.position.set(x, 3.0, z);
                t.rotation.y = i * 1.7;
                t.freezeWorldMatrix();
                var c = crown.createInstance('palmCrown' + side + '_' + i);
                c.position.set(x, 6.25, z);
                c.rotation.y = i * 0.8;
                c.scaling.set(1, 0.42, 1);
                c.freezeWorldMatrix();
            }
        }
    }

    function createContactShadow() {
        var tex = new BABYLON.DynamicTexture('bakedContactShadow', { width: 128, height: 128 }, scene, false);
        var ctx = tex.getContext();
        ctx.clearRect(0, 0, 128, 128);
        var g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
        g.addColorStop(0, 'rgba(0,0,0,0.62)');
        g.addColorStop(0.42, 'rgba(0,0,0,0.42)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
        tex.update(false);
        tex.hasAlpha = true;
        var mat = new BABYLON.StandardMaterial('bakedContactShadowMaterial', scene);
        mat.diffuseTexture = tex;
        mat.diffuseTexture.hasAlpha = true;
        mat.useAlphaFromDiffuseTexture = true;
        mat.opacityTexture = tex;
        mat.emissiveColor = new BABYLON.Color3(0, 0, 0);
        mat.disableLighting = true;
        mat.backFaceCulling = false;
        // The shadow blob is stretched to the size of the vehicle: an
        // aircraft needs a much longer, wider blob than a car.
        var sw = FEATURES.aircraft ? 36 : 3.1;
        var sh = FEATURES.aircraft ? 38 : 5.3;
        contactShadow = BABYLON.MeshBuilder.CreateGround('carContactShadow', { width: sw, height: sh }, scene);
        contactShadow.material = mat;
        contactShadow.isPickable = false;
        contactShadow.position.y = 0.045;
    }

    function createCar() {
        carRoot = new BABYLON.TransformNode('babylonRacerCar', scene);
        if (FEATURES.aircraft) {
            // The aircraft has a throttle lever rather than pedals: W and S
            // push it up and pull it back, and it stays where it is left.
            throttleLever = true;
            throttleLevel = 0;
            createAircraft();
            return;
        }
        createCarBody();
    }

    /* The aircraft stands in for the car. The model is a full-size Airbus
       A350 (61.58 m span, 67.93 m long) and is used exactly as it was
       authored — its own transform is left alone. It is parented to the
       same transform node the car uses, so the existing physics still
       drives it. */
    function createAircraft() {
        carRoot.scaling.set(1, 1, 1);
        var fill = new BABYLON.PointLight('aircraftFill', new BABYLON.Vector3(0, 9.0, -4.0), scene);
        fill.parent = carRoot;
        fill.intensity = 0.5;
        fill.range = 55;
        fill.diffuse = new BABYLON.Color3(0.42, 0.62, 1.0);
        fill.specular = new BABYLON.Color3(0.18, 0.28, 0.46);
        // The aircraft has no modelled cabin, so there are no headlights to
        // switch on — the array stays empty and the HUD code copes with it.
        headlights = [];
        buildAircraft();
    }

    /* ------------------------------------------------------------ the plane
       The aircraft is built from scratch out of Babylon primitives: a
       twin-engine widebody with swept wings, a T-tail-less conventional
       tail, and tricycle gear. The nose points at +Z, the way the car
       drives, and the wheels rest on y = 0.

       Everything is parented to a single transform node so it can be
       hidden and shown as one thing. */
    function buildAircraft() {
        var root = new BABYLON.TransformNode('aircraft', scene);
        root.parent = carRoot;

        // ---- materials
        var skin = new BABYLON.PBRMaterial('aircraftSkin', scene);
        skin.albedoColor = new BABYLON.Color3(0.90, 0.92, 0.95);
        skin.metallic = 0.18;
        skin.roughness = 0.38;
        skin.environmentIntensity = 1.15;
        skin.backFaceCulling = false;
        skin.maxSimultaneousLights = 4;

        // The underside and the engine nacelles are a shade darker, the
        // way a real airframe's belly reads against the tarmac.
        var belly = new BABYLON.PBRMaterial('aircraftBelly', scene);
        belly.albedoColor = new BABYLON.Color3(0.72, 0.75, 0.79);
        belly.metallic = 0.20;
        belly.roughness = 0.45;
        belly.environmentIntensity = 1.1;
        belly.backFaceCulling = false;
        belly.maxSimultaneousLights = 4;

        // The livery: a deep blue cheat-line down the fuselage.
        var livery = new BABYLON.PBRMaterial('aircraftLivery', scene);
        livery.albedoColor = new BABYLON.Color3(0.05, 0.18, 0.42);
        livery.metallic = 0.30;
        livery.roughness = 0.30;
        livery.environmentIntensity = 1.2;
        livery.backFaceCulling = false;
        livery.maxSimultaneousLights = 4;

        var glass = new BABYLON.PBRMaterial('aircraftGlass', scene);
        glass.albedoColor = new BABYLON.Color3(0.02, 0.05, 0.09);
        glass.metallic = 0.55;
        glass.roughness = 0.06;
        glass.alpha = 0.86;
        glass.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
        glass.environmentIntensity = 1.4;
        glass.backFaceCulling = false;

        var metal = new BABYLON.PBRMaterial('aircraftMetal', scene);
        metal.albedoColor = new BABYLON.Color3(0.68, 0.71, 0.75);
        metal.metallic = 0.92;
        metal.roughness = 0.22;
        metal.environmentIntensity = 1.25;

        var rubber = new BABYLON.PBRMaterial('aircraftRubber', scene);
        rubber.albedoColor = new BABYLON.Color3(0.03, 0.03, 0.035);
        rubber.metallic = 0.05;
        rubber.roughness = 0.85;

        var engineMat = new BABYLON.PBRMaterial('aircraftEngine', scene);
        engineMat.albedoColor = new BABYLON.Color3(0.55, 0.58, 0.63);
        engineMat.metallic = 0.80;
        engineMat.roughness = 0.28;
        engineMat.environmentIntensity = 1.2;

        var intake = new BABYLON.PBRMaterial('aircraftIntake', scene);
        intake.albedoColor = new BABYLON.Color3(0.02, 0.02, 0.025);
        intake.metallic = 0.45;
        intake.roughness = 0.5;

        var parts = [];
        function track(m) {
            m.parent = root;
            m.receiveShadows = true;
            m.isPickable = false;
            if (shadow) shadow.addShadowCaster(m, true);
            parts.push(m);
            return m;
        }

        // ---- the fuselage: a long tube, nose at +Z
        // Built as a lathe-like series of tapered cylinders so the nose
        // rounds off and the tail cones up.
        //
        // The fuselage sits high enough for the engines and the gear to
        // hang clear of the ground, the way an airliner stands on its
        // wheels.
        var FUS_LEN = 34.0;
        var FUS_R = 1.95;
        var FUS_Y = 2.05;                          // the fuselage centreline
        var sections = [
            // z (centre), radius, material
            { z: 16.2, r: 0.16, m: skin },   // nose tip
            { z: 14.6, r: 0.72, m: skin },
            { z: 12.8, r: 1.30, m: skin },
            { z: 10.4, r: 1.76, m: skin },
            { z: 6.0,  r: 1.95, m: skin },    // forward cabin
            { z: -2.0, r: 1.95, m: skin },    // main cabin
            { z: -9.0, r: 1.88, m: skin },
            { z: -13.6, r: 1.55, m: belly },  // tail cone
            { z: -16.4, r: 0.92, m: belly },
            { z: -17.8, r: 0.40, m: belly }
        ];
        for (var i = 0; i < sections.length - 1; i++) {
            var a = sections[i], b = sections[i + 1];
            var len = Math.abs(a.z - b.z);
            var seg = BABYLON.MeshBuilder.CreateCylinder('fusSeg' + i, {
                height: len,
                diameterTop: a.r * 2,
                diameterBottom: b.r * 2,
                tessellation: 20,
                subdivisions: 1
            }, scene);
            seg.rotation.x = Math.PI / 2;
            seg.position.set(0, FUS_Y, (a.z + b.z) / 2);
            seg.material = a.m;
            track(seg);
        }

        // The belly is a shade darker, so give the lower half its own
        // skin by adding a flattened ellipsoid underneath.
        var under = BABYLON.MeshBuilder.CreateSphere('fusBelly', {
            diameterX: 3.7, diameterY: 3.6, diameterZ: 30.0, segments: 16
        }, scene);
        under.scaling.set(1, 0.52, 1);
        under.position.set(0, FUS_Y - 1.02, -1.0);
        under.material = belly;
        track(under);

        // ---- the livery: a cheat-line round the fuselage and a tail band
        var stripe = BABYLON.MeshBuilder.CreateCylinder('fusStripe', {
            height: FUS_LEN * 0.62,
            diameter: FUS_R * 2 + 0.03,
            tessellation: 24
        }, scene);
        stripe.rotation.x = Math.PI / 2;
        stripe.position.set(0, FUS_Y + 0.18, -1.0);
        stripe.material = livery;
        // Only the lower part of the stripe shows, so cut it down to a
        // shallow band by squeezing it vertically.
        stripe.scaling.set(1, 0.30, 1);
        track(stripe);

        // ---- cockpit glazing
        var cockpit = BABYLON.MeshBuilder.CreateSphere('cockpitGlass', {
            diameterX: 3.2, diameterY: 1.5, diameterZ: 3.0, segments: 14
        }, scene);
        cockpit.scaling.set(1, 0.62, 1);
        cockpit.position.set(0, FUS_Y + 0.62, 11.9);
        cockpit.material = glass;
        track(cockpit);

        // The passenger windows, a row down each side.
        for (var w = 0; w < 22; w++) {
            var wz = 8.4 - w * 0.94;
            if (wz < -8.6) break;
            for (var side = -1; side <= 1; side += 2) {
                var win = BABYLON.MeshBuilder.CreateBox('window' + w + '_' + side, {
                    width: 0.06, height: 0.42, depth: 0.62
                }, scene);
                win.position.set(side * 1.90, FUS_Y + 0.62, wz);
                win.material = glass;
                track(win);
            }
        }

        // The cockpit side windows.
        for (var cs = -1; cs <= 1; cs += 2) {
            var cw = BABYLON.MeshBuilder.CreateBox('cockpitSide' + cs, {
                width: 0.06, height: 0.52, depth: 1.5
            }, scene);
            cw.position.set(cs * 1.62, FUS_Y + 0.52, 11.3);
            cw.material = glass;
            track(cw);
        }

        // Visual nose cone: tilts up when climbing, down when descending.
        // It is tracked with the rest of the aircraft so it follows the
        // fuselage and is disposed with it when the scene is rebuilt.
        aircraftNoseCone = BABYLON.MeshBuilder.CreateCone('noseCone', {
            diameter: 0.88,
            height: 2.1,
            tessellation: 12
        }, scene);
        aircraftNoseCone.position.set(0, FUS_Y + 0.18, 16.1);
        aircraftNoseCone.rotation.x = Math.PI / 2;
        aircraftNoseCone.material = skin;
        track(aircraftNoseCone);

        // ---- the wings
        // Swept back and tapered, with a slight dihedral. The root sits on
        // the fuselage at about z = -1, the tip well aft.
        function buildWing(side) {
            var span = 15.6;                       // outboard half-span
            var rootChord = 9.6;
            var tipChord = 2.5;
            var sweep = 8.2;                       // how far aft the tip sits
            var dihedral = 0.9;                    // how far the tip rises

            // The wing is built from a tapering box, then skewed so the
            // leading edge sweeps back.
            var wing = BABYLON.MeshBuilder.CreateBox('wing' + side, {
                width: span, height: 0.42, depth: 1
            }, scene);
            wing.scaling.z = 1;
            // Build the planform by scaling a unit box and then rotating
            // it in the horizontal plane for the sweep.
            wing.scaling.set(1, 1, 1);
            wing.bakeCurrentTransformIntoVertices();

            // Simpler and more controllable: make the wing from a custom
            // quad strip so the taper and sweep are exact.
            wing.dispose();

            var positions = [];
            var indices = [];
            var uSteps = 6;
            var vSteps = 2;
            function point(u, v) {
                // u: 0 at the root, 1 at the tip. v: 0 at the leading
                // edge, 1 at the trailing edge.
                var chord = rootChord + (tipChord - rootChord) * u;
                var leZ = 3.2 - sweep * u;                  // leading edge
                var z = leZ - chord * v;
                var x = side * (1.7 + span * u);
                // The wing is mounted low on the fuselage and rises with
                // the dihedral, so the tips are well above the root.
                var y = 1.30 + dihedral * u * u + 0.18 * Math.sin(Math.PI * u);
                return [x, y, z];
            }
            for (var ui = 0; ui <= uSteps; ui++) {
                for (var vi = 0; vi <= vSteps; vi++) {
                    var p = point(ui / uSteps, vi / vSteps);
                    positions.push(p[0], p[1], p[2]);
                }
            }
            var row = vSteps + 1;
            for (var uj = 0; uj < uSteps; uj++) {
                for (var vj = 0; vj < vSteps; vj++) {
                    var a0 = uj * row + vj;
                    var b0 = a0 + 1;
                    var c0 = a0 + row;
                    var d0 = c0 + 1;
                    if (side > 0) indices.push(a0, c0, b0, b0, c0, d0);
                    else indices.push(a0, b0, c0, b0, d0, c0);
                }
            }
            var mesh = new BABYLON.Mesh('wing' + side, scene);
            var vd = new BABYLON.VertexData();
            vd.positions = positions;
            vd.indices = indices;
            vd.normals = [];
            BABYLON.VertexData.ComputeNormals(positions, indices, vd.normals);
            vd.applyToMesh(mesh);
            mesh.material = skin;
            track(mesh);

            // The wingtip fence.
            var fence = BABYLON.MeshBuilder.CreateBox('fence' + side, {
                width: 0.22, height: 1.55, depth: tipChord * 0.9
            }, scene);
            fence.position.set(side * (1.7 + span), 1.30 + dihedral + 0.7, 3.2 - sweep - tipChord * 0.45);
            fence.material = livery;
            track(fence);

            // The winglet, canted up from the tip.
            var winglet = BABYLON.MeshBuilder.CreateBox('winglet' + side, {
                width: 0.30, height: 2.4, depth: tipChord * 0.92
            }, scene);
            winglet.position.set(side * (1.7 + span + 0.10), 1.30 + dihedral + 1.5, 3.2 - sweep - tipChord * 0.46);
            winglet.rotation.z = side * -0.20;
            winglet.material = livery;
            track(winglet);
        }
        buildWing(1);
        buildWing(-1);

        // ---- the engines
        // Two nacelles slung under the wing, a little inboard of the
        // leading edge, with a dark intake and a fan face.
        function buildEngine(side) {
            // The nacelle hangs forward of and below the wing. The wing's
            // leading edge is at z = 3.2 at the root and sweeps aft, so
            // the engines sit just ahead of it.
            var ez = 1.9;
            var ex = side * 4.6;
            // The nacelle hangs below the wing. Its centre has to sit
            // high enough that the bottom of the cowl clears the ground.
            var ey = 1.35;

            var nacelle = BABYLON.MeshBuilder.CreateCylinder('nacelle' + side, {
                height: 4.6,
                diameterTop: 2.35,
                diameterBottom: 2.05,
                tessellation: 20
            }, scene);
            nacelle.rotation.x = Math.PI / 2;
            nacelle.position.set(ex, ey, ez);
            nacelle.material = skin;
            track(nacelle);

            // The intake lip and the dark duct behind it. The lip is a
            // thin ring that sits just proud of the cowl.
            var lip = BABYLON.MeshBuilder.CreateCylinder('intakeLip' + side, {
                height: 0.34,
                diameter: 2.42,
                tessellation: 20
            }, scene);
            lip.rotation.x = Math.PI / 2;
            lip.position.set(ex, ey, ez + 2.28);
            lip.material = metal;
            track(lip);

            var duct = BABYLON.MeshBuilder.CreateCylinder('intake' + side, {
                height: 0.40,
                diameter: 2.12,
                tessellation: 20
            }, scene);
            duct.rotation.x = Math.PI / 2;
            duct.position.set(ex, ey, ez + 2.14);
            duct.material = intake;
            track(duct);

            // The fan face.
            var fan = BABYLON.MeshBuilder.CreateCylinder('fan' + side, {
                height: 0.30,
                diameter: 1.95,
                tessellation: 18
            }, scene);
            fan.rotation.x = Math.PI / 2;
            fan.position.set(ex, ey, ez + 1.86);
            fan.material = metal;
            track(fan);

            // The exhaust cone at the back.
            var cone = BABYLON.MeshBuilder.CreateCylinder('exhaustCone' + side, {
                height: 1.1,
                diameterTop: 1.35,
                diameterBottom: 1.55,
                tessellation: 18
            }, scene);
            cone.rotation.x = Math.PI / 2;
            cone.position.set(ex, ey, ez - 2.75);
            cone.material = metal;
            track(cone);

            // The pylon joining the nacelle to the wing above it.
            var pylon = BABYLON.MeshBuilder.CreateBox('pylon' + side, {
                width: 0.34, height: 1.5, depth: 3.2
            }, scene);
            pylon.position.set(ex, ey + 0.95, ez + 0.15);
            pylon.rotation.x = -0.10;
            pylon.material = skin;
            track(pylon);
        }
        buildEngine(1);
        buildEngine(-1);

        // ---- the tail
        // A swept vertical fin with the livery on it, plus a swept
        // horizontal stabiliser at the base.
        var finPositions = [];
        var finIndices = [];
        var finU = 4, finV = 2;
        function finPoint(u, v) {
            // u: 0 at the base, 1 at the top. v: 0 leading edge, 1 trailing.
            var height = 7.6;
            var rootChord = 8.4;
            var tipChord = 3.1;
            var chord = rootChord + (tipChord - rootChord) * u;
            var leZ = -12.0 - 3.6 * u;
            return [0, FUS_Y + 1.5 + height * u, leZ - chord * v];
        }
        for (var fu = 0; fu <= finU; fu++) {
            for (var fv = 0; fv <= finV; fv++) {
                var fp = finPoint(fu / finU, fv / finV);
                finPositions.push(fp[0], fp[1], fp[2]);
            }
        }
        var finRow = finV + 1;
        for (var fui = 0; fui < finU; fui++) {
            for (var fvi = 0; fvi < finV; fvi++) {
                var fa = fui * finRow + fvi;
                var fb = fa + 1;
                var fc = fa + finRow;
                var fd = fc + 1;
                finIndices.push(fa, fc, fb, fb, fc, fd);
            }
        }
        var fin = new BABYLON.Mesh('tailFin', scene);
        var finVd = new BABYLON.VertexData();
        finVd.positions = finPositions;
        finVd.indices = finIndices;
        finVd.normals = [];
        BABYLON.VertexData.ComputeNormals(finPositions, finIndices, finVd.normals);
        finVd.applyToMesh(fin);
        fin.material = livery;
        track(fin);

        // The horizontal stabiliser, in two halves.
        function buildStab(side) {
            var span = 6.2;
            var rootChord = 4.4;
            var tipChord = 1.7;
            var sweep = 2.6;
            var positions = [];
            var indices = [];
            var uSteps = 4, vSteps = 1;
            function sp(u, v) {
                var chord = rootChord + (tipChord - rootChord) * u;
                var leZ = -13.4 - sweep * u;
                return [side * (0.55 + span * u), FUS_Y + 1.72 - 0.18 * u, leZ - chord * v];
            }
            for (var ui = 0; ui <= uSteps; ui++) {
                for (var vi = 0; vi <= vSteps; vi++) {
                    var p = sp(ui / uSteps, vi / vSteps);
                    positions.push(p[0], p[1], p[2]);
                }
            }
            var row = vSteps + 1;
            for (var uj = 0; uj < uSteps; uj++) {
                for (var vj = 0; vj < vSteps; vj++) {
                    var a0 = uj * row + vj;
                    var b0 = a0 + 1;
                    var c0 = a0 + row;
                    var d0 = c0 + 1;
                    if (side > 0) indices.push(a0, c0, b0, b0, c0, d0);
                    else indices.push(a0, b0, c0, b0, d0, c0);
                }
            }
            var mesh = new BABYLON.Mesh('stab' + side, scene);
            var vd = new BABYLON.VertexData();
            vd.positions = positions;
            vd.indices = indices;
            vd.normals = [];
            BABYLON.VertexData.ComputeNormals(positions, indices, vd.normals);
            vd.applyToMesh(mesh);
            mesh.material = skin;
            track(mesh);
        }
        buildStab(1);
        buildStab(-1);

        // ---- the gear
        // A nose strut under the cockpit and two main bogies under the
        // wing roots, with wheels that touch y = 0.
        function buildWheel(name, x, y, z, diameter, width) {
            var tyre = BABYLON.MeshBuilder.CreateCylinder(name + 'Tyre', {
                height: width, diameter: diameter, tessellation: 16
            }, scene);
            tyre.rotation.z = Math.PI / 2;
            tyre.position.set(x, y, z);
            tyre.material = rubber;
            track(tyre);

            var hub = BABYLON.MeshBuilder.CreateCylinder(name + 'Hub', {
                height: width + 0.03, diameter: diameter * 0.48, tessellation: 12
            }, scene);
            hub.rotation.z = Math.PI / 2;
            hub.position.set(x, y, z);
            hub.material = metal;
            track(hub);
            return tyre;
        }

        // The nose gear: a slim strut with a pair of small wheels. The
        // strut reaches down from the raised fuselage to the wheels.
        var noseWheelR = 0.42;
        buildWheel('noseL', -0.32, noseWheelR, 10.4, noseWheelR * 2, 0.30);
        buildWheel('noseR', 0.32, noseWheelR, 10.4, noseWheelR * 2, 0.30);
        var noseStrutLen = FUS_Y - noseWheelR - 0.35;
        var noseStrut = BABYLON.MeshBuilder.CreateCylinder('noseStrut', {
            height: noseStrutLen, diameter: 0.20, tessellation: 10
        }, scene);
        noseStrut.position.set(0, noseWheelR + noseStrutLen / 2, 10.4);
        noseStrut.material = metal;
        track(noseStrut);

        // The main gear: two bogies of four wheels each, wider apart and
        // further back than the engines.
        var mainR = 0.62;
        var mainZ = -2.4;
        for (var g = -1; g <= 1; g += 2) {
            for (var ax = 0; ax < 2; ax++) {
                var wz = mainZ + (ax - 0.5) * 1.25;
                buildWheel('main' + g + '_' + ax + '_A', g * 3.05 - 0.30, mainR, wz, mainR * 2, 0.42);
                buildWheel('main' + g + '_' + ax + '_B', g * 3.05 + 0.30, mainR, wz, mainR * 2, 0.42);
            }
            var legLen = FUS_Y - mainR - 0.55;
            var leg = BABYLON.MeshBuilder.CreateCylinder('mainLeg' + g, {
                height: legLen, diameter: 0.28, tessellation: 10
            }, scene);
            leg.position.set(g * 3.05, mainR + legLen / 2, mainZ);
            leg.rotation.z = g * 0.10;
            leg.material = metal;
            track(leg);
        }

        // The gear bay fairings, so the belly does not look flat where
        // the legs come down.
        for (var bg = -1; bg <= 1; bg += 2) {
            var bay = BABYLON.MeshBuilder.CreateSphere('gearBay' + bg, {
                diameterX: 1.5, diameterY: 0.9, diameterZ: 4.6, segments: 10
            }, scene);
            bay.scaling.set(1, 0.6, 1);
            bay.position.set(bg * 3.05, FUS_Y - 1.72, mainZ);
            bay.material = belly;
            track(bay);
        }

        // ---- the lights
        // Red on the left wingtip, green on the right, white at the tail.
        var navL = BABYLON.MeshBuilder.CreateSphere('navL', { diameter: 0.34, segments: 8 }, scene);
        navL.position.set(-(1.7 + 15.6), 1.30 + 0.9 + 1.1, 3.2 - 8.2 - 1.1);
        navL.material = makeEmissive(1.0, 0.12, 0.12);
        track(navL);

        var navR = BABYLON.MeshBuilder.CreateSphere('navR', { diameter: 0.34, segments: 8 }, scene);
        navR.position.set((1.7 + 15.6), 1.30 + 0.9 + 1.1, 3.2 - 8.2 - 1.1);
        navR.material = makeEmissive(0.12, 1.0, 0.24);
        track(navR);

        var strobe = BABYLON.MeshBuilder.CreateSphere('strobe', { diameter: 0.28, segments: 8 }, scene);
        strobe.position.set(0, FUS_Y + 1.5 + 7.6 + 0.1, -12.0 - 3.6 - 1.2);
        strobe.material = makeEmissive(1.0, 1.0, 1.0);
        track(strobe);

        aircraftRoot = root;
        aircraftParts = parts;
        applyViewMode();
    }

    function makeEmissive(r, g, b) {
        var m = new BABYLON.StandardMaterial('emissive', scene);
        m.diffuseColor = new BABYLON.Color3(r, g, b);
        m.emissiveColor = new BABYLON.Color3(r, g, b);
        m.disableLighting = true;
        return m;
    }

    /* Tears the aircraft down. The model is built from primitives rather
       than loaded from a file, so the meshes have to be disposed by hand
       or they would pile up every time the scene is rebuilt. */
    function disposeAircraft() {
        aircraftParts.forEach(function (m) {
            try {
                if (shadow) shadow.removeShadowCaster(m);
                m.dispose();
            } catch (e) {}
        });
        aircraftParts = [];
        if (aircraftRoot) {
            try { aircraftRoot.dispose(); } catch (e) {}
        }
        aircraftRoot = null;
        aircraftNoseCone = null;
        aircraftLoading = false;
    }

    function createCarBody() {
        var style = selectedCar ? String(selectedCar.style || '') : '';
        var paintHex = selectedCar && selectedCar.threeColor != null
            ? selectedCar.threeColor
            : (carCosmetics && carCosmetics.paint != null ? carCosmetics.paint : 0xc2280b);
        carPaintHex = paintHex;
        isSanta = !!(selectedCar && selectedCar.id === 'car_santa');
        var longScale = style === 'limo' || style === 'bus' ? 1.16 : (style === 'truck' || style === 'suv' || style === 'van' ? 1.06 : 1);
        var wideScale = style === 'truck' || style === 'suv' || style === 'bus' ? 1.06 : 1;
        carRoot.scaling.set(wideScale, 1, longScale);
        var paint = new BABYLON.PBRMaterial('racerPaint', scene);
        paint.albedoColor = color3(paintHex);
        paint.metallic = style === 'f1' ? 0.35 : (style === 'super' || style === 'muscle' ? 0.65 : 0.72);
        paint.roughness = style === 'f1' ? 0.15 : (style === 'muscle' ? 0.25 : 0.20);
        paint.environmentIntensity = 1.22;
        paint.clearCoat.isEnabled = true;
        paint.clearCoat.intensity = 1.0;
        paint.clearCoat.roughness = 0.08;
        
        // Enhanced paint finish for different car styles
        if (style === 'f1' || style === 'super') {
            // Glossy supercar finish
            paint.clearCoat.intensity = 1.2;
            paint.clearCoat.roughness = 0.05;
        } else if (style === 'muscle') {
            // Classic muscle car paint
            paint.roughness = 0.28;
            paint.clearCoat.intensity = 0.85;
        } else if (style === 'retro') {
            // Vintage paint with slight texture
            paint.roughness = 0.32;
            paint.clearCoat.intensity = 0.7;
        }
        
        // Metallic flake effect for certain colors
        if (paintHex === 0xc2280b || paintHex === 0xdc2626 || paintHex === 0xef4444) {
            // Red metallic variants
            paint.metallic = 0.85;
        } else if (paintHex === 0x1d4ed8 || paintHex === 0x0ea5e9) {
            // Blue metallic variants
            paint.metallic = 0.88;
        }
        
        var carbon = new BABYLON.PBRMaterial('racerCarbon', scene);
        carbon.albedoColor = new BABYLON.Color3(0.025, 0.028, 0.032);
        carbon.metallic = 0.35;
        carbon.roughness = 0.32;

        var glass = new BABYLON.PBRMaterial('racerGlass', scene);
        glass.albedoColor = new BABYLON.Color3(0.015, 0.035, 0.06);
        glass.metallic = 0.1;
        glass.roughness = 0.06;
        glass.alpha = 0.78;
        glass.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;

        var chrome = new BABYLON.PBRMaterial('racerChrome', scene);
        chrome.albedoColor = new BABYLON.Color3(0.78, 0.81, 0.84);
        chrome.metallic = 0.95;
        chrome.roughness = 0.16;

        var headMat = new BABYLON.StandardMaterial('headlightMaterial', scene);
        headMat.diffuseColor = new BABYLON.Color3(1, 0.92, 0.75);
        headMat.emissiveColor = new BABYLON.Color3(1, 0.82, 0.52);
        headMat.disableLighting = true;

        var tailMat = new BABYLON.StandardMaterial('taillightMaterial', scene);
        tailMat.diffuseColor = new BABYLON.Color3(0.7, 0.02, 0.03);
        tailMat.emissiveColor = new BABYLON.Color3(1, 0.02, 0.02);
        tailMat.disableLighting = true;

        function box(name, w, h, d, x, y, z, mat, parent) {
            var m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
            m.position.set(x, y, z);
            m.material = mat;
            m.parent = parent || carRoot;
            m.receiveShadows = true;
            if (shadow) shadow.addShadowCaster(m, true);
            carVisuals.push(m);
            return m;
        }

        // Wide low body and long nose.
        box('bodyLower', 1.82, 0.34, 4.35, 0, 0.03, 0, paint);
        box('bodyUpper', 1.58, 0.26, 2.55, 0, 0.28, 0.36, paint);
        box('nose', 1.66, 0.24, 1.44, 0, 0.29, 1.58, paint);
        box('rearDeck', 1.62, 0.28, 1.15, 0, 0.32, -1.60, paint);
        box('sideSkirtL', 0.12, 0.20, 2.9, -0.92, -0.10, 0.05, carbon);
        box('sideSkirtR', 0.12, 0.20, 2.9, 0.92, -0.10, 0.05, carbon);
        box('splitter', 1.82, 0.09, 0.62, 0, -0.12, 2.12, carbon);
        box('diffuser', 1.54, 0.12, 0.52, 0, -0.10, -2.12, carbon);

        // Cabin and tinted glass.
        box('cabin', 1.34, 0.46, 1.48, 0, 0.60, -0.15, paint);
        box('windshield', 1.22, 0.34, 0.20, 0, 0.68, 0.60, glass);
        box('rearGlass', 1.20, 0.31, 0.18, 0, 0.66, -0.92, glass);
        box('sideGlassL', 0.025, 0.30, 1.12, -0.69, 0.69, -0.15, glass);
        box('sideGlassR', 0.025, 0.30, 1.12, 0.69, 0.69, -0.15, glass);

        // Rear wing.
        box('wing', 1.62, 0.07, 0.35, 0, 0.72, -1.92, carbon);
        box('wingPostL', 0.07, 0.32, 0.13, -0.52, 0.53, -1.92, carbon);
        box('wingPostR', 0.07, 0.32, 0.13, 0.52, 0.53, -1.92, carbon);

        // Kit-specific body upgrades — the Garage changes the actual silhouette.
        var kitStyle = carCosmetics && carCosmetics.kitStyle ? carCosmetics.kitStyle : 'stock';
        if (kitStyle === 'widebody') {
            box('fenderL', 0.16, 0.34, 1.5, -1.0, 0.16, 1.35, paint);
            box('fenderR', 0.16, 0.34, 1.5, 1.0, 0.16, 1.35, paint);
            box('fenderRL', 0.16, 0.34, 1.5, -1.0, 0.16, -1.3, paint);
            box('fenderRR', 0.16, 0.34, 1.5, 1.0, 0.16, -1.3, paint);
            box('fenderFlareL', 0.1, 0.42, 3.6, -0.98, 0.1, 0, carbon);
            box('fenderFlareR', 0.1, 0.42, 3.6, 0.98, 0.1, 0, carbon);
        }
        if (kitStyle === 'gt3' || kitStyle === 'track') {
            box('bigWing', 1.86, 0.08, 0.5, 0, 0.98, -2.0, carbon);
            box('bigWingPostL', 0.08, 0.5, 0.16, -0.6, 0.68, -2.0, carbon);
            box('bigWingPostR', 0.08, 0.5, 0.16, 0.6, 0.68, -2.0, carbon);
            box('canards', 1.7, 0.06, 0.4, 0, 0.02, 2.24, carbon);
        }
        if (kitStyle === 'offroad' || kitStyle === 'rally') {
            box('liftStrutL', 0.14, 0.18, 0.5, -0.8, -0.28, 1.4, carbon);
            box('liftStrutR', 0.14, 0.18, 0.5, 0.8, -0.28, 1.4, carbon);
            box('lightBar', 1.3, 0.16, 0.12, 0, 1.02, -0.4, headMat);
            box('bullBar', 1.5, 0.3, 0.1, 0, 0.14, 2.3, chrome);
            box('mudflapL', 0.04, 0.26, 0.3, -0.95, -0.32, -1.6, carbon);
            box('mudflapR', 0.04, 0.26, 0.3, 0.95, -0.32, -1.6, carbon);
        }
        if (kitStyle === 'hyper') {
            box('lowSplitter', 1.9, 0.07, 0.72, 0, -0.16, 2.2, carbon);
            box('roofScoop', 0.5, 0.1, 0.5, 0, 0.9, -0.2, carbon);
            box('finCenter', 0.05, 0.3, 0.9, 0, 0.86, -1.7, carbon);
            box('ventL', 0.06, 0.2, 0.5, -0.92, 0.3, -0.6, carbon);
            box('ventR', 0.06, 0.2, 0.5, 0.92, 0.3, -0.6, carbon);
        }
        // Side mirrors + hood scoop on every car — small details that read well up close.
        box('mirrorL', 0.2, 0.1, 0.12, -0.86, 0.72, 0.42, paint);
        box('mirrorR', 0.2, 0.1, 0.12, 0.86, 0.72, 0.42, paint);
        box('scoop', 0.52, 0.09, 0.6, 0, 0.46, 0.9, paint);

        // Accent stripe, headlights and tail lights.
        var stripeMat = new BABYLON.PBRMaterial('racerStripe', scene);
        stripeMat.albedoColor = new BABYLON.Color3(0.94, 0.77, 0.32);
        stripeMat.metallic = 0.25;
        stripeMat.roughness = 0.36;
        box('stripeL', 0.055, 0.012, 3.4, -0.16, 0.47, 0.30, stripeMat);
        box('stripeR', 0.055, 0.012, 3.4, 0.16, 0.47, 0.30, stripeMat);
        box('headlightL', 0.48, 0.10, 0.06, -0.56, 0.27, 2.31, headMat);
        box('headlightR', 0.48, 0.10, 0.06, 0.56, 0.27, 2.31, headMat);
        box('tailLightL', 0.48, 0.09, 0.06, -0.52, 0.31, -2.18, tailMat);
        box('tailLightR', 0.48, 0.09, 0.06, 0.52, 0.31, -2.18, tailMat);
        box('exhaustL', 0.13, 0.10, 0.16, -0.32, -0.07, -2.22, chrome);
        box('exhaustR', 0.13, 0.10, 0.16, 0.32, -0.07, -2.22, chrome);

        // Wheels are separate pivots so they can steer and roll independently.
        var tireMat = new BABYLON.PBRMaterial('tyreMaterial', scene);
        tireMat.albedoColor = new BABYLON.Color3(0.015, 0.018, 0.022);
        tireMat.metallic = 0.0;
        tireMat.roughness = 0.94;
        tireMat.clearCoat.isEnabled = true;
        tireMat.clearCoat.intensity = 0.3;
        tireMat.clearCoat.roughness = 0.25;
        var rimMat = new BABYLON.PBRMaterial('rimMaterial', scene);
        rimMat.albedoColor = carCosmetics && carCosmetics.wheel != null
            ? color3(carCosmetics.wheel)
            : new BABYLON.Color3(0.60, 0.63, 0.67);
        rimMat.metallic = 0.9;
        rimMat.roughness = 0.18;
        var brakeMat = new BABYLON.StandardMaterial('brakeDiscMaterial', scene);
        brakeMat.diffuseColor = new BABYLON.Color3(0.16, 0.17, 0.18);
        brakeMat.specularColor = new BABYLON.Color3(0.5, 0.5, 0.5);

        function wheel(name, x, z, front) {
            var pivot = new BABYLON.TransformNode(name + 'Pivot', scene);
            pivot.parent = carRoot;
            pivot.position.set(x, -0.42, z);
            var spin = new BABYLON.TransformNode(name + 'Spin', scene);
            spin.parent = pivot;
            var tire = BABYLON.MeshBuilder.CreateCylinder(name + 'Tyre', { height: 0.30, diameter: 0.72, tessellation: 20 }, scene);
            tire.rotation.z = Math.PI / 2;
            tire.material = tireMat;
            tire.parent = spin;
            tire.receiveShadows = true;
            if (shadow) shadow.addShadowCaster(tire, true);
            var rim = BABYLON.MeshBuilder.CreateCylinder(name + 'Rim', { height: 0.315, diameter: 0.43, tessellation: 12 }, scene);
            rim.rotation.z = Math.PI / 2;
            rim.material = rimMat;
            rim.parent = spin;
            var disc = BABYLON.MeshBuilder.CreateCylinder(name + 'Disc', { height: 0.325, diameter: 0.31, tessellation: 12 }, scene);
            disc.rotation.z = Math.PI / 2;
            disc.material = brakeMat;
            disc.parent = spin;
            
            // Enhanced wheel detail - add spoke texture effect
            if (!isSanta) {
                // Add a subtle spoke pattern on the rim for visual detail
                for (var spoke = 0; spoke < 5; spoke++) {
                    var spokeBar = BABYLON.MeshBuilder.CreateBox(name + 'Spoke_' + spoke, {
                        width: 0.015, height: 0.33, depth: 0.18
                    }, scene);
                    spokeBar.position.set(0, 0, 0);
                    spokeBar.rotation.z = Math.PI / 2;
                    spokeBar.rotation.y = (spoke * 2 * Math.PI / 5) - Math.PI / 2;
                    spokeBar.material = rimMat;
                    spokeBar.parent = rim;
                }
            }
            
            wheelPivots.push({ node: pivot, front: !!front });
            wheelSpins.push(spin);
        }
        wheel('frontLeft', -0.93, 1.36, true);
        wheel('frontRight', 0.93, 1.36, true);
        wheel('rearLeft', -0.97, -1.38, false);
        wheel('rearRight', 0.97, -1.38, false);

        if (isSanta) {
            var gold = new BABYLON.PBRMaterial('sleighGold', scene);
            gold.albedoColor = new BABYLON.Color3(0.95, 0.63, 0.12);
            gold.metallic = 0.9;
            gold.roughness = 0.18;
            box('sleighRunnerL', 0.12, 0.10, 4.15, -0.88, -0.46, 0.10, gold);
            box('sleighRunnerR', 0.12, 0.10, 4.15, 0.88, -0.46, 0.10, gold);
            box('sleighSkidL', 0.16, 0.22, 0.52, -0.88, -0.34, 2.16, gold);
            box('sleighSkidR', 0.16, 0.22, 0.52, 0.88, -0.34, 2.16, gold);
            box('sleighSeatBack', 1.32, 0.32, 0.18, 0, 0.62, -1.02, gold);
            wheelPivots.forEach(function (wp) { wp.node.setEnabled(false); });
        }

        var carFill = new BABYLON.PointLight('carFill', new BABYLON.Vector3(0, 3.1, -1.5), scene);
        carFill.parent = carRoot;
        carFill.intensity = 0.55;
        carFill.range = 16;
        carFill.diffuse = new BABYLON.Color3(0.42, 0.62, 1.0);
        carFill.specular = new BABYLON.Color3(0.18, 0.28, 0.46);
        headlights = [];
        [-0.55, 0.55].forEach(function (hx) {
            var light = new BABYLON.SpotLight('headlightBeam', new BABYLON.Vector3(hx, 0.30, 2.15), new BABYLON.Vector3(0, -0.10, 1), 1.05, 2.2, scene);
            light.parent = carRoot;
            light.intensity = 0;
            light.range = 130;
            light.diffuse = new BABYLON.Color3(1.0, 0.90, 0.72);
            light.exponent = 1.2;
            light.specular = new BABYLON.Color3(1.0, 0.91, 0.75);
            light.setEnabled(false);
            headlights.push(light);
        });
    }

    function ensureTrafficShared() {
        if (trafficShared) return;
        var glass = new BABYLON.PBRMaterial('trafficGlass', scene);
        glass.albedoColor = new BABYLON.Color3(0.025, 0.045, 0.07);
        glass.metallic = 0.2;
        glass.roughness = 0.08;
        glass.alpha = 0.8;
        glass.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
        var tire = new BABYLON.PBRMaterial('trafficTyre', scene);
        tire.albedoColor = new BABYLON.Color3(0.015, 0.016, 0.019);
        tire.metallic = 0;
        tire.roughness = 0.9;
        var head = new BABYLON.StandardMaterial('trafficHeadlight', scene);
        head.diffuseColor = new BABYLON.Color3(1, 0.94, 0.78);
        head.emissiveColor = new BABYLON.Color3(1, 0.86, 0.58);
        head.disableLighting = true;
        var tail = new BABYLON.StandardMaterial('trafficTaillight', scene);
        tail.diffuseColor = new BABYLON.Color3(0.7, 0.015, 0.02);
        tail.emissiveColor = new BABYLON.Color3(1, 0.02, 0.02);
        tail.disableLighting = true;
        var trim = new BABYLON.PBRMaterial('trafficTrim', scene);
        trim.albedoColor = new BABYLON.Color3(0.11, 0.12, 0.14);
        trim.metallic = 0.55;
        trim.roughness = 0.4;
        trafficShared = { glass: glass, tire: tire, head: head, tail: tail, trim: trim };
    }

    function attachVehicleModel(car) {
        if (!car || car.modelClone || !vehicleModelLibrary) return;
        var asset = vehicleModelLibrary[car.style] || vehicleModelLibrary.sedan;
        if (!asset || !asset.mesh) return;
        var clone = asset.mesh.clone('vehicleModel_' + car.style);
        clone.parent = car.root;
        clone.position.set(0, asset.offsetY, 0);
        clone.rotation.y = asset.yaw;
        clone.scaling.setAll(asset.scale);
        clone.isVisible = true;
        clone.setEnabled(true);
        clone.isPickable = false;
        car.root.getChildMeshes().forEach(function (m) {
            if (m !== clone && m.name.indexOf('remoteNamePlane') !== 0 && m.name.indexOf('trafficIndicator') !== 0) m.setEnabled(false);
        });
        car.modelClone = clone;
    }

    function loadVehicleModelLibrary() {
        if (vehicleModelsLoading || vehicleModelLibrary) return;
        vehicleModelsLoading = true;
        var styles = Object.keys(VEHICLE_MODEL_FILES);
        Promise.all(styles.map(function (style) {
            return BABYLON.SceneLoader.ImportMeshAsync('', 'models/traffic/', VEHICLE_MODEL_FILES[style] + '.glb', scene).then(function (res) {
                var parts = res.meshes.filter(function (m) { return m.getTotalVertices && m.getTotalVertices() > 0; });
                if (!parts.length) return null;
                var merged = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
                if (!merged) return null;
                merged.computeWorldMatrix(true);
                var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
                parts.forEach(function (m) {
                    m.computeWorldMatrix(true);
                    var b = m.getBoundingInfo().boundingBox;
                    var a = b.minimumWorld, c = b.maximumWorld;
                    mn = [Math.min(mn[0], a.x), Math.min(mn[1], a.y), Math.min(mn[2], a.z)];
                    mx = [Math.max(mx[0], c.x), Math.max(mx[1], c.y), Math.max(mx[2], c.z)];
                });
                var dx = mx[0] - mn[0], dy = mx[1] - mn[1], dz = mx[2] - mn[2];
                // Reject badly oriented assets (e.g. a Z-up model) rather than
                // spawning tilted floating cars. A car is never taller than it
                // is long by this much.
                if (dy > Math.max(dx, dz) * 0.62) return null;
                var spec = TRAFFIC_SPECS[style] || TRAFFIC_SPECS.sedan;
                var length = Math.max(dx, dz);
                var scale = spec.l / Math.max(0.1, length);
                merged.isVisible = false;
                merged.isPickable = false;
                return { style: style, mesh: merged, scale: scale, offsetY: -mn[1] * scale, yaw: dx > dz ? Math.PI / 2 : 0 };
            }).catch(function () { return null; });
        })).then(function (assets) {
            if (!active) return;
            vehicleModelLibrary = {};
            assets.forEach(function (asset) { if (asset) vehicleModelLibrary[asset.style] = asset; });
            traffic.forEach(attachVehicleModel);
            Object.keys(remoteRacers).forEach(function (id) { attachVehicleModel(remoteRacers[id]); });
        }).catch(function () {}).then(function () { vehicleModelsLoading = false; });
    }

    function makeTrafficCar(style, colorHex) {
        ensureTrafficShared();
        var spec = TRAFFIC_SPECS[style] || TRAFFIC_SPECS.sedan;
        var root = new BABYLON.TransformNode('traffic_' + style, scene);
        var paintKey = String(colorHex);
        if (!trafficPaintCache[paintKey]) {
            var freshPaint = new BABYLON.PBRMaterial('trafficPaint_' + paintKey, scene);
            freshPaint.albedoColor = color3(colorHex);
            freshPaint.metallic = 0.48;
            freshPaint.roughness = 0.34;
            trafficPaintCache[paintKey] = freshPaint;
        }
        var paint = trafficPaintCache[paintKey];

        function part(name, w, h, d, x, y, z, mat) {
            var m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
            m.position.set(x, y, z);
            m.material = mat;
            m.parent = root;
            m.receiveShadows = true;
            if (shadow && (name === 'body' || name === 'cabin' || name === 'trailer')) shadow.addShadowCaster(m, true);
            return m;
        }

        part('body', spec.w, spec.bodyH, spec.l, 0, spec.y - spec.bodyH * 0.1, 0, paint);
        if (style === 'bus') {
            part('cabin', spec.w * 0.96, spec.cabinH, spec.cabinL, 0, spec.y + spec.bodyH * 0.46, spec.cabinZ, trafficShared.glass);
            part('roof', spec.w * 0.98, 0.12, spec.cabinL, 0, spec.y + spec.bodyH * 0.46 + spec.cabinH * 0.54, spec.cabinZ, paint);
        } else if (style === 'truck') {
            part('cabin', spec.w * 0.9, spec.cabinH, spec.cabinL, 0, spec.y + 0.1, spec.cabinZ, paint);
            part('trailer', spec.w, 1.45, 4.35, 0, spec.y + 0.45, -0.72, paint);
            part('trailerGlass', spec.w * 0.9, 0.32, 0.12, 0, spec.y + 0.1, spec.cabinZ + 0.95, trafficShared.glass);
        } else {
            part('cabin', spec.w * 0.86, spec.cabinH, spec.cabinL, 0, spec.y + spec.bodyH * 0.45, spec.cabinZ, trafficShared.glass);
            part('roof', spec.w * 0.88, 0.11, spec.cabinL, 0, spec.y + spec.bodyH * 0.45 + spec.cabinH * 0.52, spec.cabinZ, paint);
        }
        part('bumperF', spec.w * 0.92, 0.12, 0.14, 0, spec.y - spec.bodyH * 0.42, spec.l / 2 + 0.02, trafficShared.trim);
        part('bumperR', spec.w * 0.92, 0.12, 0.14, 0, spec.y - spec.bodyH * 0.42, -spec.l / 2 - 0.02, trafficShared.trim);
        part('headL', 0.38, 0.11, 0.08, -spec.w * 0.30, spec.y - spec.bodyH * 0.05, spec.l / 2 + 0.08, trafficShared.head);
        part('headR', 0.38, 0.11, 0.08, spec.w * 0.30, spec.y - spec.bodyH * 0.05, spec.l / 2 + 0.08, trafficShared.head);
        var brakeMat = trafficShared.tail.clone('trafficBrake_' + paintKey + '_' + Math.random().toString(36).slice(2, 7));
        brakeMat.emissiveColor = new BABYLON.Color3(0.55, 0.03, 0.03);
        part('tailL', 0.38, 0.10, 0.08, -spec.w * 0.30, spec.y - spec.bodyH * 0.02, -spec.l / 2 - 0.08, brakeMat);
        part('tailR', 0.38, 0.10, 0.08, spec.w * 0.30, spec.y - spec.bodyH * 0.02, -spec.l / 2 - 0.08, brakeMat);

        // Amber turn signals so the car can show intent while it hesitates.
        var indMatL = new BABYLON.StandardMaterial('trafficIndL_' + Math.random().toString(36).slice(2, 7), scene);
        var indMatR = new BABYLON.StandardMaterial('trafficIndR_' + Math.random().toString(36).slice(2, 7), scene);
        [indMatL, indMatR].forEach(function (m) {
            m.diffuseColor = new BABYLON.Color3(0.42, 0.26, 0.06);
            m.emissiveColor = new BABYLON.Color3(0.10, 0.05, 0.01);
            m.disableLighting = true;
        });
        part('trafficIndicatorL', 0.20, 0.09, 0.07, -spec.w * 0.34, spec.y - spec.bodyH * 0.02, -spec.l / 2 - 0.075, indMatL);
        part('trafficIndicatorR', 0.20, 0.09, 0.07, spec.w * 0.34, spec.y - spec.bodyH * 0.02, -spec.l / 2 - 0.075, indMatR);

        var wheels = [];
        var wheelR = style === 'truck' || style === 'bus' ? 0.46 : 0.34;
        var wheelX = spec.w / 2 - 0.12;
        var axleZ = [spec.l * 0.33, -spec.l * 0.33];
        for (var wi = 0; wi < 2; wi++) {
            for (var side = -1; side <= 1; side += 2) {
                var wheel = BABYLON.MeshBuilder.CreateCylinder('trafficWheel', { height: 0.26, diameter: wheelR * 2, tessellation: 12 }, scene);
                wheel.rotation.z = Math.PI / 2;
                wheel.position.set(side * wheelX, wheelR, axleZ[wi]);
                wheel.material = trafficShared.tire;
                wheel.parent = root;
                wheels.push(wheel);
            }
        }
        return {
            root: root, spec: spec, style: style, wheels: wheels, speed: 18, lane: 2, cool: 0,
            paint: paint, brakeMat: brakeMat, cruise: 18, braking: false,
            indMatL: indMatL, indMatR: indMatR, aiBlink: Math.random() * 10,
            aiState: 'drive', aiThink: 0, aiPlan: '', aiTargetLane: -1,
            aiSignalSide: 0, aiCooldown: 1 + Math.random() * 2, boost: 0,
            // Per-driver personality: how eagerly they keep a gap. Some
            // drivers tailgate, some leave a lot of road.
            aiGapScale: 0.85 + Math.random() * 0.35
        };
    }

    function makeMotorcycle(colorHex) {
        ensureTrafficShared();
        var spec = TRAFFIC_SPECS.moto;
        var root = new BABYLON.TransformNode('traffic_moto', scene);
        var key = 'moto_' + String(colorHex);
        if (!trafficPaintCache[key]) {
            var pm = new BABYLON.PBRMaterial('trafficPaint_' + key, scene);
            pm.albedoColor = color3(colorHex);
            pm.metallic = 0.55;
            pm.roughness = 0.32;
            trafficPaintCache[key] = pm;
        }
        var paint = trafficPaintCache[key];
        function part(name, w, h, d, x, y, z, mat) {
            var m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
            m.position.set(x, y, z);
            m.material = mat;
            m.parent = root;
            m.receiveShadows = true;
            return m;
        }
        part('motoBody', 0.52, 0.34, 1.45, 0, 0.62, 0, paint);
        part('motoTank', 0.42, 0.22, 0.55, 0, 0.83, 0.12, paint);
        part('motoSeat', 0.36, 0.12, 0.5, 0, 0.84, -0.42, trafficShared.trim);
        part('motoFair', 0.46, 0.42, 0.28, 0, 0.62, 0.78, trafficShared.trim);
        var brakeMat = trafficShared.tail.clone('motoBrake_' + Math.random().toString(36).slice(2, 6));
        brakeMat.emissiveColor = new BABYLON.Color3(0.55, 0.03, 0.03);
        part('motoTail', 0.30, 0.09, 0.06, 0, 0.72, -0.78, brakeMat);
        var indL = new BABYLON.StandardMaterial('motoIndL_' + Math.random().toString(36).slice(2, 6), scene);
        var indR = new BABYLON.StandardMaterial('motoIndR_' + Math.random().toString(36).slice(2, 6), scene);
        [indL, indR].forEach(function (m) { m.emissiveColor = new BABYLON.Color3(0.1, 0.05, 0.01); m.disableLighting = true; });
        part('motoIndL', 0.12, 0.07, 0.06, -0.22, 0.66, -0.78, indL);
        part('motoIndR', 0.12, 0.07, 0.06, 0.22, 0.66, -0.78, indR);
        var wheels = [];
        [-0.72, 0.72].forEach(function (z) {
            var w = BABYLON.MeshBuilder.CreateCylinder('motoWheel', { height: 0.18, diameter: 0.64, tessellation: 14 }, scene);
            w.rotation.z = Math.PI / 2;
            w.position.set(0, 0.32, z);
            w.material = trafficShared.tire;
            w.parent = root;
            wheels.push(w);
        });
        return {
            root: root, spec: spec, style: 'moto', wheels: wheels, speed: 20, lane: 2, cool: 0,
            paint: paint, brakeMat: brakeMat, cruise: 20, braking: false, laneOffset: 0,
            aiState: 'drive', aiThink: 0, aiPlan: '', aiTargetLane: -1,
            aiSignalSide: 0, aiCooldown: 1 + Math.random() * 2, boost: 0, aiBlink: Math.random() * 10,
            // Motorcycles keep a tighter gap than the cars.
            aiGapScale: 0.72 + Math.random() * 0.25,
            indMatL: indL, indMatR: indR
        };
    }

    function createTrafficBody(car) {
        if (!car || !world || !rapier || car.body) return;
        var spec = car.spec || TRAFFIC_SPECS.sedan;
        car.body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(car.root.position.x, 0.62, car.root.position.z));
        car.collider = world.createCollider(rapier.ColliderDesc.cuboid(spec.w / 2, 0.42, spec.l / 2)
            .setFriction(0.5), car.body);
    }

    function placeTrafficCar(car, pz, offset) {
        car.lane = Math.floor(Math.random() * laneCenters.length);
        var spawnZPos = pz + offset + Math.random() * 35;
        car.laneOffset = laneCenters[car.lane];
        car.root.position.set(highwayCurveX(spawnZPos) + car.laneOffset, 0, spawnZPos);
        car.root.position.z = Math.max(spawnZ + 90, car.root.position.z);
        car.speed = (100 + Math.random() * 40) / 3.6;
        car.cruise = car.speed * (0.94 + Math.random() * 0.12);
        car.laneOffset = laneCenters[car.lane];
        car.aiState = 'drive';
        car.aiThink = 0;
        car.aiPlan = '';
        car.aiTargetLane = -1;
        car.aiSignalSide = 0;
        car.aiCooldown = 1 + Math.random() * 2.5;
        car.boost = 0;
        car.braking = false;
        // Re-roll the driver personality so recycled cars do not all drive
        // exactly the same way.
        car.aiGapScale = 0.85 + Math.random() * 0.35;
    }

    function makeCoinPickup(index) {
        if (!coinMaterial) {
            coinMaterial = new BABYLON.PBRMaterial('coinMaterial', scene);
            coinMaterial.albedoColor = new BABYLON.Color3(1, 0.72, 0.12);
            coinMaterial.emissiveColor = new BABYLON.Color3(0.9, 0.50, 0.04);
            coinMaterial.metallic = 0.9;
            coinMaterial.roughness = 0.18;
        }
        var mesh = BABYLON.MeshBuilder.CreateTorus('racerCoin' + index, { diameter: 0.82, thickness: 0.20, tessellation: 14 }, scene);
        mesh.rotation.x = Math.PI / 2;
        mesh.material = coinMaterial;
        mesh.isPickable = false;
        return { mesh: mesh, z: 0, x: 0, active: true };
    }

    function placeCoin(coin, pz, offset) {
        var lane = Math.floor(Math.random() * laneCenters.length);
        coin.z = pz + offset + Math.random() * 24;
        coin.x = highwayCurveX(coin.z) + laneCenters[lane];
        coin.active = true;
        coin.mesh.setEnabled(true);
    }

    function spawnRunTraffic(initial) {
        if (training) return;
        if (!FEATURES.traffic) return;
        if (!traffic.length) {
            var count = isLowPower() ? 6 : 10;
            var styles = ['sedan', 'sport', 'suv', 'exotic', 'ferrari', 'lamborghini', 'porsche', 'van', 'truck', 'hatch', 'bus', 'sport', 'exotic', 'ferrari', 'lamborghini'];
            var colors = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b, 0xf7f3e8, 0x7f8c8d, 0x9b5de5, 0xffa500, 0x00ff00, 0x00ffff];
            for (var i = 0; i < count; i++) {
                traffic.push(makeTrafficCar(styles[i % styles.length], colors[i % colors.length]));
            }
            // Lane-filtering motorcycles for variety.
            traffic.push(makeMotorcycle(0x1a1a1e));
            traffic.push(makeMotorcycle(0xd0342c));
        }
        var pz = spawnZ;
        for (var t = 0; t < traffic.length; t++) {
            placeTrafficCar(traffic[t], pz, 30 + t * (initial ? 46 : 38));
            createTrafficBody(traffic[t]);
            attachVehicleModel(traffic[t]);
        }
    }

    function spawnRunCoins(initial) {
        if (!FEATURES.coins) return;
        if (!coinPickups.length) {
            var count = isLowPower() ? 10 : 16;
            for (var i = 0; i < count; i++) coinPickups.push(makeCoinPickup(i));
        }
        for (var c = 0; c < coinPickups.length; c++) placeCoin(coinPickups[c], spawnZ, 18 + c * (initial ? 30 : 26));
    }

    function resetRunWorld() {
        debris.forEach(function (d) { try { d.mesh.dispose(); } catch (e) {} });
        debris = [];
        runOver = false;
        paused = false;
        runSeconds = 0;
        coinsCollected = 0;
        coinsAwarded = false;
        scoreSubmitted = false;
        gearIndex = 1;
        manualGearTimer = 0;
        revLevel = 0;
        tyreHeat = 0;
        serviceStations.forEach(function (st) { st.used = false; st.needExit = false; st.timer = 0; });
        engineDamage = 0;
        transDamage = 0;
        bodyDamage = 0;
        heatMode = 'idle';
        accelHold = 0;
        brakeHold = 0;
        coastHold = 0;
        gearShiftTimer = 0;
        pendingGear = null;
        pendingGearIndex = null;
        engineRpm = 850;
        fsdActive = false;
        fsdThrottle = false;
        fsdBrake = false;
        fsdTargetSpeed = 0;
        autoSteer = false;
        asTargetSpeed = 0;
        setRunCoins(0);
        var over = $('g3dOver');
        if (over) over.style.display = 'none';
        spawnRunTraffic(true);
        spawnRunCoins(true);
    }

    function ensureCrashFlash() {
        if (crashFlashEl && document.body.contains(crashFlashEl)) return crashFlashEl;
        crashFlashEl = document.createElement('div');
        crashFlashEl.className = 'g3d-crash-white';
        document.body.appendChild(crashFlashEl);
        return crashFlashEl;
    }

    function crashRun() {
        if (runOver || garage) return;
        runOver = true;
        fsdActive = false;
        fsdThrottle = false;
        fsdBrake = false;
        fsdTargetSpeed = 0;
        autoSteer = false;
        input.throttle = false; input.brake = false;
        input.left = false; input.right = false; input.nitro = false;
        var flash = $('g3dCrashFlash');
        if (flash) {
            flash.classList.add('is-active');
            setTimeout(function () { flash.classList.remove('is-active'); }, 500);
        }
        // Major crash: blinding white light, deafening high-pitched ring and
        // the driver is thrown clear of the car along the impact direction.
        var white = ensureCrashFlash();
        white.classList.remove('is-active');
        void white.offsetWidth;
        white.classList.add('is-active');
        setTimeout(function () { if (white) white.classList.remove('is-active'); }, 2300);
        try {
            if (audioCtx) {
                playTone(2600, 1.4, 'sine', 0.16, 5200);
                playTone(3900, 1.15, 'triangle', 0.09, 6100);
            }
        } catch (e) {}
        if (chassis) {
            var t0 = chassis.translation();
            var v0 = chassis.linvel();
            var len = Math.hypot(v0.x, v0.z) || 1;
            var dirX = v0.x / len, dirZ = v0.z / len;
            if (!isFinite(dirX) || !isFinite(dirZ) || (Math.abs(dirX) + Math.abs(dirZ)) < 0.01) {
                dirX = Math.sin(carRoot ? carRoot.rotation.y : 0);
                dirZ = Math.cos(carRoot ? carRoot.rotation.y : 0);
            }
            eject = {
                t: 0,
                life: 2.6,
                x: t0.x, y: t0.y + 0.75, z: t0.z,
                dx: dirX, dz: dirZ,
                spin: (Math.random() - 0.5) * 2.2
            };
        }
        playCrashSound();
        paused = true;
        var score = runScore();
        if (!coinsAwarded && coinsCollected > 0 && typeof opts.onCoins === 'function') {
            coinsAwarded = true;
            try { opts.onCoins(coinsCollected); } catch (e) {}
        }
        if (typeof opts.onScore === 'function') {
            scoreSubmitted = true;
            try { opts.onScore('Test', score); } catch (e) {}
        }
        if (typeof opts.onGameOver === 'function') {
            try { opts.onGameOver(score, Math.max(1, Math.floor(runSeconds))); } catch (e) {}
        }
    }

    function drawRemoteName(rr) {
        if (!rr || !rr.labelTexture) return;
        var ctx = rr.labelTexture.getContext();
        ctx.clearRect(0, 0, 256, 64);
        ctx.fillStyle = 'rgba(3, 12, 20, 0.58)';
        ctx.fillRect(0, 8, 256, 48);
        ctx.strokeStyle = 'rgba(95, 231, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 9, 254, 46);
        ctx.fillStyle = '#eafaff';
        ctx.font = '800 24px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((rr.name || 'Racer').slice(0, 16), 128, 33);
        rr.labelTexture.update(false);
    }

    function createRemoteBody(rr) {
        if (!rr || !world || !rapier || rr.body) return;
        var spec = rr.spec || TRAFFIC_SPECS.sport;
        rr.body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(rr.root.position.x, 0.62, rr.root.position.z));
        rr.collider = world.createCollider(rapier.ColliderDesc.cuboid(spec.w / 2, 0.42, spec.l / 2)
            .setFriction(0.55), rr.body);
        rr.bumpCool = 0;
    }

    function createRemoteRacer(entry) {
        var style = entry && TRAFFIC_SPECS[entry.body] ? entry.body : 'sport';
        var car = makeTrafficCar(style, entry && entry.paint != null ? entry.paint : 0xef476f);
        car.root.name = 'remoteRacer_' + String(entry.id);
        var tex = new BABYLON.DynamicTexture('remoteName_' + entry.id, { width: 256, height: 64 }, scene, false);
        tex.hasAlpha = true;
        var mat = new BABYLON.StandardMaterial('remoteNameMat_' + entry.id, scene);
        mat.diffuseTexture = tex;
        mat.diffuseTexture.hasAlpha = true;
        mat.useAlphaFromDiffuseTexture = true;
        mat.emissiveColor = new BABYLON.Color3(1, 1, 1);
        mat.disableLighting = true;
        mat.backFaceCulling = false;
        var plane = BABYLON.MeshBuilder.CreatePlane('remoteNamePlane_' + entry.id, { width: 2.5, height: 0.62 }, scene);
        plane.parent = car.root;
        plane.position.y = 2.05;
        plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
        plane.material = mat;
        plane.isPickable = false;
        car.labelTexture = tex;
        car.labelMaterial = mat;
        car.labelPlane = plane;
        car.name = entry.name || 'Racer';
        car.targetX = 0;
        car.targetDistance = 0;
        car.remoteSpeed = 0;
        car.bumpCool = 0;
        drawRemoteName(car);
        createRemoteBody(car);
        attachVehicleModel(car);
        return car;
    }

    function disposeRemoteRacer(rr) {
        if (!rr) return;
        if (rr.body && world) {
            try { world.removeRigidBody(rr.body); } catch (e) {}
            rr.body = null;
            rr.collider = null;
        }
        try { if (rr.labelTexture) rr.labelTexture.dispose(); } catch (e) {}
        try { if (rr.labelPlane) rr.labelPlane.dispose(); } catch (e) {}
        try { if (rr.root) rr.root.dispose(false, false); } catch (e) {}
    }

    function setRemoteRacers(list) {
        if (!scene) return;
        if (!FEATURES.multiplayer) {
            // Multiplayer is disabled: make sure no remote cars linger.
            Object.keys(remoteRacers).forEach(function (id) {
                disposeRemoteRacer(remoteRacers[id]);
                delete remoteRacers[id];
            });
            return;
        }
        var seen = {};
        list = Array.isArray(list) ? list : [];
        for (var i = 0; i < list.length; i++) {
            var entry = list[i];
            if (!entry || !entry.id) continue;
            var id = String(entry.id);
            if (id === 'undefined' || id === 'null') continue;
            seen[id] = true;
            var rr = remoteRacers[id];
            if (!rr) {
                rr = createRemoteRacer(entry);
                remoteRacers[id] = rr;
            }
            var newName = entry.name || 'Racer';
            if (newName !== rr.name) {
                rr.name = newName;
                drawRemoteName(rr);
            }
            rr.targetX = clamp(num(entry.x, 0), -10.2, 10.2);
            rr.targetDistance = Math.max(0, num(entry.distance, 0));
            rr.remoteSpeed = Math.max(0, num(entry.speed, 0));
            rr.root.setEnabled(true);
        }
        Object.keys(remoteRacers).forEach(function (id) {
            if (!seen[id]) {
                disposeRemoteRacer(remoteRacers[id]);
                delete remoteRacers[id];
            }
        });
    }

    function multiplayerPlace() {
        if (!FEATURES.multiplayer) return null;
        var ids = Object.keys(remoteRacers);
        if (!localRacerName || !ids.length) return null;
        var list = [{ distance: distance, local: true }];
        for (var i = 0; i < ids.length; i++) {
            list.push({ distance: remoteRacers[ids[i]].targetDistance || 0, local: false });
        }
        list.sort(function (a, b) { return b.distance - a.distance; });
        var place = 1;
        for (var j = 0; j < list.length; j++) if (list[j].local) { place = j + 1; break; }
        return { place: place, total: list.length };
    }

    function updateRemoteRacers(dt) {
        if (!chassis) return;
        var p = chassis.translation();
        var pz = p.z;
        Object.keys(remoteRacers).forEach(function (id) {
            var rr = remoteRacers[id];
            var targetZ = spawnZ + rr.targetDistance;
            var dx = rr.targetX - rr.root.position.x;
            rr.root.position.x += dx * Math.min(1, dt * 7.5);
            rr.root.position.z += (targetZ - rr.root.position.z) * Math.min(1, dt * 10);
            var rrHeading = Math.atan2(highwayCurveX(rr.root.position.z + 5) - highwayCurveX(rr.root.position.z - 5), 10);
            rr.root.rotation.y = rrHeading + clamp(dx * 0.18, -0.38, 0.38);
            rr.bumpCool = Math.max(0, (rr.bumpCool || 0) - dt);
            for (var w = 0; w < rr.wheels.length; w++) rr.wheels[w].rotation.x += rr.remoteSpeed * dt * 3.2;
            var visible = Math.abs(targetZ - pz) < 1500;
            rr.root.setEnabled(visible);
            if (rr.body) {
                var yaw = rr.root.rotation.y;
                rr.body.setNextKinematicTranslation({ x: rr.root.position.x, y: 0.62, z: rr.root.position.z });
                rr.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
            }
            // Solid remote car. Rapier handles contact, with an arcade bounce
            // fallback so fast players cannot tunnel through each other.
            if (!garage && !runOver && !paused && rr.bumpCool <= 0) {
                var rdx = Math.abs(p.x - rr.root.position.x);
                var rdz = Math.abs(pz - rr.root.position.z);
                if (rdx < 0.92 + rr.spec.w / 2 && rdz < 2.15 + rr.spec.l / 2) {
                    rr.bumpCool = 0.7;
                    var v = chassis.linvel();
                    var side = p.x >= rr.root.position.x ? 1 : -1;
                    chassis.setLinvel({
                        x: v.x + side * Math.min(14, 4 + Math.abs(v.z) * 0.12),
                        y: Math.max(v.y, 0.8),
                        z: v.z * 0.72
                    }, true);
                    triggerImpactFx((p.x + rr.root.position.x) * 0.5, (pz + rr.root.position.z) * 0.5, Math.abs(v.z));
                    playTone(180, 0.13, 'square', 0.055, 80);
                }
            }
        });
    }

    function trafficLaneClear(car, lane) {
        if (lane < 0 || lane >= laneCenters.length) return false;
        for (var i = 0; i < traffic.length; i++) {
            var other = traffic[i];
            if (other === car || other.lane !== lane) continue;
            var gap = other.root.position.z - car.root.position.z;
            if (gap > -16 && gap < 16) return false;
        }
        return true;
    }

    /* --------------------------------------------------------------------
       Traffic AI — gap-keeping, hazard braking and blocked-lane escapes
       -------------------------------------------------------------------- */

    // Returns the nearest vehicle in front of `car` that it should follow.
    // The player counts as a lead vehicle when they are in the same lane and
    // slower than the traffic car — otherwise traffic drives straight through
    // you instead of reacting.
    function trafficLeadVehicle(car) {
        var bestGap = Infinity;
        var lead = null;
        var cz = car.root.position.z;
        var laneOff = laneCenters[car.lane];
        var scan = TRAFFIC_AI.scanWidth;

        for (var i = 0; i < traffic.length; i++) {
            var other = traffic[i];
            if (other === car) continue;
            // Only cars in this lane (or drifting into it) matter.
            var otherOff = laneCenters[other.lane];
            if (Math.abs(otherOff - laneOff) > scan) continue;
            var gap = other.root.position.z - cz;
            if (gap <= 0 || gap >= bestGap) continue;
            bestGap = gap;
            lead = other;
        }

        // The player is a lead vehicle when they sit ahead in this lane and
        // are slower than us — traffic then brakes down behind them.
        // Compare lateral offsets from the centreline (each measured at its
        // own z) rather than raw world X, or the curve makes every car on a
        // bend look like it is in the wrong lane.
        if (!garage && !runOver && !paused && chassis) {
            var p = chassis.translation();
            var playerGap = p.z - cz;
            var playerOffset = p.x - highwayCurveX(p.z);
            var playerInLane = Math.abs(playerOffset - laneOff) < 2.3;
            if (playerGap > 0 && playerInLane && playerGap < bestGap) {
                var playerSpeed = Math.max(0, displaySpeed);
                if (playerSpeed < car.speed + 1.5) {
                    bestGap = playerGap;
                    lead = { root: { position: { x: p.x, z: p.z } }, speed: playerSpeed, isPlayer: true, spec: TRAFFIC_SPECS.sedan };
                }
            }
        }
        return lead ? { gap: bestGap, vehicle: lead } : null;
    }

    // Static hazards the traffic must slow for: roadworks barriers and toll
    // plazas. Returns the distance to the nearest hard obstacle in this lane,
    // or Infinity.
    function trafficHazardGap(car) {
        var best = Infinity;
        var cz = car.root.position.z;
        var laneOff = laneCenters[car.lane];
        var ahead = 140;

        // Roadworks barriers sit in a single lane.
        for (var e = 0; e < highwayEvents.length; e++) {
            var ev = highwayEvents[e];
            if (Math.abs(ev.off - laneOff) > 2.2) continue;
            var dz = ev.z - cz;
            if (dz > 0 && dz < ahead && dz < best) best = dz;
        }

        // Toll plazas: traffic queues up for a booth that still has its boom
        // down. The ETC lane is always open, and the two shoulder lanes have
        // no booth at all, so traffic in those rolls straight through.
        for (var t = 0; t < tollPlazas.length; t++) {
            var plaza = tollPlazas[t];
            var dzT = plaza.z - cz;
            if (dzT <= 0 || dzT > ahead || dzT >= best) continue;
            for (var l = 0; l < plaza.lanes.length; l++) {
                var lane = plaza.lanes[l];
                if (Math.abs((lane.x - highwayCurveX(plaza.z)) - laneOff) > 2.6) continue;
                // A closed boom means stop; an ETC lane means roll through.
                if (lane.etc) break;
                best = dzT;
                break;
            }
        }

        return best;
    }

    // Distance to the next tunnel mouth, used for a gentle lift-off rather
    // than a hard stop (a tunnel is not a wall).
    function trafficTunnelGap(car) {
        var best = Infinity;
        var cz = car.root.position.z;
        for (var n = 0; n < tunnels.length; n++) {
            var dz = tunnels[n].from - cz;
            if (dz > 0 && dz < 120 && dz < best) best = dz;
        }
        return best;
    }

    // IDM-style acceleration command for one traffic car.
    // Returns the desired acceleration (m/s^2); negative means brake.
    //
    // This follows Treiber's Intelligent Driver Model:
    //
    //   s* = s0 + max(0, v*T + v*dv / (2*sqrt(a*b)))
    //   a  = a_max * [ 1 - (v/v0)^4 - (s*/s)^2 ]
    //
    // The s* term is the part that makes the model feel human: it grows with
    // speed and with how fast we are closing on the vehicle ahead, so the
    // driver starts easing off at exactly the right moment instead of
    // reacting late.
    function trafficDesiredAccel(car, gapInfo, hazardGap, tunnelGap) {
        var desiredSpeed = car.cruise * (1 + car.boost * 0.30);
        var accel = TRAFFIC_AI.accel;
        var comfort = TRAFFIC_AI.comfortBrake;
        var brakeMax = TRAFFIC_AI.brake;
        var heavy = car.style === 'truck' || car.style === 'bus';
        if (heavy) { accel *= TRAFFIC_AI.heavyAccelScale; comfort *= TRAFFIC_AI.heavyBrakeScale; brakeMax *= TRAFFIC_AI.heavyBrakeScale; }

        // Speed term: accelerate toward the cruise speed. The quartic gives a
        // gentle approach so the car eases onto its cruise rather than
        // snapping to it.
        var ratio = clamp(car.speed / Math.max(1, desiredSpeed), 0, 4);
        var free = 1 - ratio * ratio * ratio * ratio;

        // Interaction term: keep a safe gap to the lead vehicle.
        var interact = 0;
        if (gapInfo) {
            var gap = Math.max(0.5, gapInfo.gap);
            var leadSpeed = gapInfo.vehicle.speed || 0;
            // Each driver keeps a slightly different gap — some tailgate,
            // some leave a lot of road. aiGapScale scales that preference.
            var gapScale = car.aiGapScale == null ? 1 : car.aiGapScale;
            var s0 = TRAFFIC_AI.minGap * gapScale;
            var T = TRAFFIC_AI.gapTime * gapScale;
            var dv = car.speed - leadSpeed;
            // The gap we want to end up with. The last term is the classic IDM
            // anticipation term — the faster we are closing, the further back
            // we want to sit.
            var sStar = s0 + Math.max(0, car.speed * T + (car.speed * dv) / (2 * Math.sqrt(accel * comfort)));
            interact = Math.pow(sStar / gap, 2);
        }

        // Hazard term: brake hard for a wall-like obstacle in our lane.
        var hazard = 0;
        if (hazardGap < Infinity) {
            var stopGap = 12 + car.speed * 0.5;
            if (hazardGap < stopGap) {
                var hDelta = hazardGap - stopGap;
                hazard = -brakeMax * clamp(-hDelta / Math.max(2, stopGap), 0, 1);
            }
        }

        // Tunnel term: a gentle lift-off for the lighting change, never a stop.
        var tunnel = 0;
        if (tunnelGap < Infinity) {
            var tunnelStop = 40 + car.speed * 1.2;
            if (tunnelGap < tunnelStop) {
                tunnel = -brakeMax * 0.22 * clamp((tunnelStop - tunnelGap) / Math.max(4, tunnelStop), 0, 1);
            }
        }

        var total = accel * (free - interact) + hazard + tunnel;
        // Final safety clamp. When the gap is genuinely too small we commit
        // to hard braking rather than trusting the soft terms above, which
        // are deliberately gentle so traffic does not look twitchy.
        if (gapInfo && gapInfo.gap < 9) {
            var deficit = (9 - gapInfo.gap) / 9;
            total = Math.min(total, -brakeMax * (0.55 + deficit * 0.45));
        }
        if (hazardGap < 14) total = Math.min(total, -brakeMax * 0.6);
        return clamp(total, -brakeMax, accel * 1.6);
    }

    // Find a neighbouring lane where this car could safely move to escape a
    // jam. Returns the lane index or -1.
    function trafficEscapeLane(car) {
        var sides = car.lane % 2 === 0 ? [-1, 1] : [1, -1];
        for (var i = 0; i < sides.length; i++) {
            var target = car.lane + sides[i];
            if (target < 0 || target >= laneCenters.length) continue;
            if (!trafficLaneClear(car, target)) continue;
            // Make sure the new lane is not blocked further ahead either.
            var blocked = false;
            for (var o = 0; o < traffic.length; o++) {
                var other = traffic[o];
                if (other === car || other.lane !== target) continue;
                var gap = other.root.position.z - car.root.position.z;
                if (gap > 0 && gap < 42) { blocked = true; break; }
            }
            if (blocked) continue;
            return target;
        }
        return -1;
    }

    function updateTraffic(dt) {
        if (!chassis) return;
        if (worldMode !== 'highway') {
            traffic.forEach(function (car) { car.root.setEnabled(false); });
            return;
        }
        var p = chassis.translation();
        var pz = p.z;
        for (var i = 0; i < traffic.length; i++) {
            var car = traffic[i];
            car.root.position.z += car.speed * dt;
            // Follow the road exactly, and smooth only the lane-change offset.
            // The old world-X lerp lagged on bends and made cars scrub across
            // lanes and into the barriers.
            if (car.laneOffset == null) car.laneOffset = laneCenters[car.lane];
            var laneTargetOffset = laneCenters[car.lane];
            car.laneOffset += (laneTargetOffset - car.laneOffset) * Math.min(1, dt * 3.4);
            car.root.position.x = highwayCurveX(car.root.position.z) + car.laneOffset;
            var curveHeading = Math.atan2(
                highwayCurveX(car.root.position.z + 5) - highwayCurveX(car.root.position.z - 5), 10);
            var laneYaw = clamp((laneTargetOffset - car.laneOffset) * 0.055, -0.16, 0.16);
            car.root.rotation.y = curveHeading + laneYaw;
            for (var w = 0; w < car.wheels.length; w++) car.wheels[w].rotation.x += car.speed * dt * 3.2;
            car.cool = Math.max(0, car.cool - dt);

            // ---- Gap keeping ----
            // The nearest vehicle in front of us in this lane (or the player,
            // when they are slower than us) sets the speed we want to hold.
            var gapInfo = trafficLeadVehicle(car);
            var leadGap = gapInfo ? gapInfo.gap : 999;
            var hazardGap = trafficHazardGap(car);
            var tunnelGap = trafficTunnelGap(car);
            // ---- Reactive traffic ----
            // A player tucked in right behind makes the AI either pick up the
            // pace or move over. It always signals and hesitates first.
            var gapBehind = car.root.position.z - pz;
            var playerInLane = Math.abs(p.x - car.root.position.x) < 2.4;
            var tailgated = !garage && !runOver && !paused && playerInLane &&
                gapBehind > 0 && gapBehind < 15 && displaySpeed > car.speed - 2.5;
            if (car.aiCooldown > 0) car.aiCooldown = Math.max(0, car.aiCooldown - dt);
            // Traffic moves over for roadworks instead of clipping through them.
            // It signals first, waits for the neighbouring lane to clear, then
            // crosses over — the same flow used for a blocked lane.
            if (car.aiState === 'drive' && car.aiCooldown <= 0) {
                for (var ei = 0; ei < highwayEvents.length; ei++) {
                    var evT = highwayEvents[ei];
                    var dzE = evT.z - car.root.position.z;
                    if (dzE > 12 && dzE < 70 && Math.abs(evT.off - laneCenters[car.lane]) < 2.2) {
                        var sides = [car.lane + 1, car.lane - 1];
                        for (var si = 0; si < sides.length; si++) {
                            var sl = sides[si];
                            if (sl >= 0 && sl < laneCenters.length && trafficLaneClear(car, sl)) {
                                car.aiState = 'hesitate';
                                car.aiThink = 0.30 + Math.random() * 0.35;
                                car.aiPlan = 'lane';
                                car.aiTargetLane = sl;
                                car.aiSignalSide = sl > car.lane ? 1 : -1;
                                car.aiCooldown = 4 + Math.random() * 2;
                                break;
                            }
                        }
                        break;
                    }
                }
            }

            // ---- Blocked-lane escape ----
            // When the car ahead has us crawling and we cannot get past on the
            // current line, signal and move over instead of sitting on the
            // bumper forever. "Stuck" means we are well below our own cruise
            // speed with a vehicle close in front — following normally keeps
            // a much larger gap, so this only fires in a genuine jam.
            var stuck = car.speed < car.cruise * 0.62 && leadGap < 22;
            // A hard stall (barely moving with a car right in front) is worth
            // acting on even if the cooldown has not run out yet.
            var wedged = car.speed < car.cruise * 0.40 && leadGap < 16;
            if (car.aiState === 'drive' && (wedged || (car.aiCooldown <= 0 && stuck))) {
                var escapeLane = trafficEscapeLane(car);
                if (escapeLane >= 0) {
                    car.aiState = 'hesitate';
                    car.aiThink = 0.35 + Math.random() * 0.45;
                    car.aiPlan = 'lane';
                    car.aiTargetLane = escapeLane;
                    car.aiSignalSide = escapeLane > car.lane ? 1 : -1;
                    car.aiCooldown = 6 + Math.random() * 3;
                }
            }

            if (tailgated && car.aiState === 'drive' && car.aiCooldown <= 0) {
                car.aiState = 'hesitate';
                car.aiThink = 0.55 + Math.random() * 1.05;
                var lumbering = car.style === 'truck' || car.style === 'bus';
                car.aiPlan = Math.random() < (lumbering ? 0.34 : 0.62) ? 'lane' : 'boost';
                car.aiTargetLane = -1;
                if (car.aiPlan === 'lane') {
                    var side = Math.random() < 0.5 ? -1 : 1;
                    var options = [car.lane + side, car.lane - side];
                    for (var oi2 = 0; oi2 < options.length; oi2++) {
                        if (trafficLaneClear(car, options[oi2])) {
                            car.aiTargetLane = options[oi2];
                            break;
                        }
                    }
                    if (car.aiTargetLane < 0) {
                        car.aiPlan = 'boost';
                    } else {
                        car.aiSignalSide = car.aiTargetLane > car.lane ? 1 : -1;
                    }
                }
                car.aiCooldown = 5 + Math.random() * 3;
            }

            if (car.aiState === 'hesitate') {
                car.aiThink -= dt;
                if (car.aiThink <= 0) {
                    if (car.aiPlan === 'lane' && car.aiTargetLane >= 0 && trafficLaneClear(car, car.aiTargetLane)) {
                        car.lane = car.aiTargetLane;
                        car.aiState = 'change';
                        car.aiThink = 0.9 + Math.random() * 0.5;
                    } else {
                        car.aiState = 'drive';
                        car.aiPlan = '';
                        car.aiSignalSide = 0;
                    }
                }
            } else if (car.aiState === 'change') {
                car.aiThink -= dt;
                var laneCentre = highwayCurveX(car.root.position.z) + laneCenters[car.lane];
                if (car.aiThink <= 0 && Math.abs(car.root.position.x - laneCentre) < 0.6) {
                    car.aiState = 'drive';
                    car.aiSignalSide = 0;
                }
            }

            if (tailgated && car.aiState !== 'hesitate') {
                car.boost = Math.min(1, car.boost + dt * 1.7);
            } else {
                car.boost = Math.max(0, car.boost - dt * 0.4);
            }

            car.aiBlink = (car.aiBlink || 0) + dt;
            var signalOn = Math.sin(car.aiBlink * 18) > 0.15;
            if (car.indMatL && car.indMatR) {
                var leftOn = car.aiSignalSide < 0 && signalOn;
                var rightOn = car.aiSignalSide > 0 && signalOn;
                car.indMatL.emissiveColor.set(leftOn ? 1 : 0.10, leftOn ? 0.55 : 0.05, 0.01);
                car.indMatR.emissiveColor.set(rightOn ? 1 : 0.10, rightOn ? 0.55 : 0.05, 0.01);
            }

            if (!car.cruise) car.cruise = car.speed;
            var desired = car.cruise * (1 + car.boost * 0.30);
            if (car.aiState === 'hesitate') desired = Math.min(desired, Math.max(4, car.speed - 1.2));

            // The gap-keeping model replaces the old "clamp the cruise speed"
            // rule: we now ask for an acceleration and let the model ease off
            // the throttle or stand on the brakes to hold a safe gap.
            var wantedAccel = trafficDesiredAccel(car, gapInfo, hazardGap, tunnelGap);
            // Hesitating traffic eases off rather than stopping dead — it is
            // signalling and about to move over, not pulling over.
            if (car.aiState === 'hesitate') wantedAccel = Math.min(wantedAccel, -0.45);
            var prevSpeed = car.speed;
            car.speed = Math.max(0, car.speed + wantedAccel * dt);
            // Never let the model push a car past its own cruise speed.
            if (car.speed > desired + 0.5) car.speed = desired + 0.5;
            var slowing = car.speed < prevSpeed - 0.02;
            // Brake lights come on for any real deceleration, not just a
            // hard stop — that is what makes traffic read as alive.
            car.braking = slowing || wantedAccel < -0.35 || leadGap < 11;
            if (car.brakeMat) {
                var glow = car.braking ? 1.6 : 0.55;
                car.brakeMat.emissiveColor.set(glow, 0.03, 0.03);
            }
            // hazard blink when really hard on the brakes
            if (car.braking && (leadGap < 7 || hazardGap < 10)) {
                var blink = (Math.sin(performance.now() * 0.012) > 0);
                if (car.brakeMat) car.brakeMat.emissiveColor.set(blink ? 2.4 : 0.4, 0.02, 0.02);
            }
            if (car.root.position.z < pz - 100 || car.root.position.z > pz + 1050 || car.root.position.z > ROAD_LENGTH - 80) {
                placeTrafficCar(car, pz, 520 + Math.random() * 280);
            }
            if (car.body) {
                var tYaw = car.root.rotation.y;
                car.body.setNextKinematicTranslation({ x: car.root.position.x, y: 0.62, z: car.root.position.z });
                car.body.setNextKinematicRotation({ x: 0, y: Math.sin(tYaw / 2), z: 0, w: Math.cos(tYaw / 2) });
            }
            if (runOver || garage || paused) continue;
            var dx = Math.abs(p.x - car.root.position.x);
            var dz = Math.abs(pz - car.root.position.z);
            if (dx < 0.92 + car.spec.w / 2 && dz < 2.15 + car.spec.l / 2 && car.cool <= 0) {
                car.cool = 0.9;
                // Arcade bounce: no crash/game-over. Push the car sideways and
                // back while keeping most of its forward momentum.
                var v = chassis.linvel();
                var closing = Math.max(0, displaySpeed - car.speed);
                if (closing > 3) {
                    var hitDmg = Math.min(0.40, closing * 0.014);
                    bodyDamage = Math.min(1, bodyDamage + hitDmg);
                    engineDamage = Math.min(1, engineDamage + hitDmg * 0.60);
                    transDamage = Math.min(1, transDamage + hitDmg * 0.35);
                }
                var dirX = p.x >= car.root.position.x ? 1 : -1;
                var lateralKick = Math.min(16, 4.5 + closing * 0.45);
                var forwardKeep = Math.max(0.76, 1 - Math.min(0.22, 0.07 + closing * 0.003));
                chassis.setLinvel({
                    x: v.x + dirX * lateralKick,
                    y: Math.max(v.y, 0.65 + Math.min(1.1, closing * 0.028)),
                    z: v.z * forwardKeep
                }, true);
                chassis.setAngvel({ x: 0, y: (Math.random() - 0.5) * 1.2, z: 0 }, true);
                // Nudge the traffic car aside so the player is not stuck inside it.
                car.root.position.x += dirX * 0.35;
                car.speed = Math.max(4, car.speed * 0.9);
                var flash = $('g3dCrashFlash');
                if (flash) {
                    flash.classList.add('is-active');
                    setTimeout(function () { flash.classList.remove('is-active'); }, 140);
                }
                triggerImpactFx((p.x + car.root.position.x) * 0.5, (pz + car.root.position.z) * 0.5, closing);
                playTone(150, 0.18, 'square', 0.075, 65);
                playTone(260, 0.10, 'sawtooth', 0.045, 120);
            }
        }
    }

    function updateCoins(dt) {
        if (!chassis) return;
        if (worldMode !== 'highway') {
            coinPickups.forEach(function (coin) { coin.mesh.setEnabled(false); });
            return;
        }
        var p = chassis.translation();
        for (var i = 0; i < coinPickups.length; i++) {
            var coin = coinPickups[i];
            if (coin.z < p.z - 25 || coin.z > p.z + 900) {
                placeCoin(coin, p.z, 320 + Math.random() * 550);
            }
            coin.mesh.position.set(coin.x, 1.12, coin.z);
            coin.mesh.rotation.y += dt * 3.4;
            coin.mesh.setEnabled(coin.active && Math.abs(coin.z - p.z) < 420);
            if (coin.active && !runOver && !paused && !garage &&
                Math.abs(coin.z - p.z) < 3.0 && Math.abs(coin.x - p.x) < 1.55) {
                coin.active = false;
                coin.mesh.setEnabled(false);
                coinsCollected++;
                setRunCoins(coinsCollected);
                playCoinSound();
            }
        }
    }

    function loadRealCarModel() {
        if (FEATURES.aircraft) return;
        if (isSanta || !selectedCar || realCarLoading || !BABYLON.SceneLoader || !BABYLON.SceneLoader.ImportMeshAsync) return;
        var skipStyles = { truck: 1, bus: 1, van: 1, limo: 1, monster: 1, offroad: 1 };
        if (skipStyles[selectedCar.style]) return;
        realCarLoading = true;
        try {
            BABYLON.DracoCompression.Configuration.decoder = {
                wasmUrl: 'https://cdn.babylonjs.com/draco_wasm_wrapper_gltf.js',
                wasmBinaryUrl: 'https://cdn.babylonjs.com/draco_decoder_gltf.wasm',
                fallbackUrl: 'https://cdn.babylonjs.com/draco_decoder_gltf.js'
            };
        } catch (e) {}
        BABYLON.SceneLoader.ImportMeshAsync('', 'models/', 'ferrari.glb', scene).then(function (res) {
            if (!active || !carRoot || isSanta) return;
            // Attaching the high-poly model mid-run could stall low-end GPUs.
            // Only use it in the garage/showroom; an active run keeps the
            // lightweight procedural car.
            if (!garage) {
                realCarLoading = false;
                res.meshes.forEach(function (m) { try { m.dispose(); } catch (e) {} });
                return;
            }
            var root = res.meshes[0];
            if (!root) return;
            root.parent = carRoot;
            root.rotationQuaternion = null;
            root.rotation.set(0, Math.PI, 0);
            root.position.y = -0.78;
            var bodyMat = null;
            res.meshes.forEach(function (m) {
                if (!m.getTotalVertices) return;
                if (m.material && m.material.name === 'Body_Color') bodyMat = m.material;
                m.receiveShadows = true;
                if (shadow && (m.name === 'body' || m.name === 'glass' || m.name.indexOf('wheel') === 0 || m.name.indexOf('tire') === 0)) {
                    shadow.addShadowCaster(m, true);
                }
            });
            if (bodyMat) {
                if (bodyMat.albedoColor) bodyMat.albedoColor = color3(carPaintHex);
                else if (bodyMat.diffuseColor) bodyMat.diffuseColor = color3(carPaintHex);
            }
            carVisuals.forEach(function (m) { m.setEnabled(false); });
            wheelPivots.forEach(function (wp) { wp.node.setEnabled(false); });
            realCarRoot = root;
            applyViewMode();
        }).catch(function () {
            // Keep the procedural car if the online model cannot load.
        });
    }

    function createImpactFx() {
        var tex = new BABYLON.DynamicTexture('impactSparkTexture', { width: 32, height: 32 }, scene, false);
        var ctx = tex.getContext();
        ctx.clearRect(0, 0, 32, 32);
        var g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
        g.addColorStop(0, 'rgba(255,245,190,1)');
        g.addColorStop(0.35, 'rgba(255,190,70,0.9)');
        g.addColorStop(1, 'rgba(255,90,10,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 32, 32);
        tex.update(false);
        tex.hasAlpha = true;
        var ps = new BABYLON.ParticleSystem('impactSparks', isLowPower() ? 50 : 100, scene);
        ps.particleTexture = tex;
        ps.emitter = new BABYLON.Vector3(0, 0.8, 0);
        ps.minEmitBox = new BABYLON.Vector3(-0.3, -0.2, -0.3);
        ps.maxEmitBox = new BABYLON.Vector3(0.3, 0.2, 0.3);
        ps.color1 = new BABYLON.Color4(1, 0.86, 0.38, 1);
        ps.color2 = new BABYLON.Color4(1, 0.35, 0.05, 1);
        ps.colorDead = new BABYLON.Color4(0.4, 0.06, 0, 0);
        ps.minSize = 0.07;
        ps.maxSize = 0.22;
        ps.minLifeTime = 0.22;
        ps.maxLifeTime = 0.65;
        ps.emitRate = 0;
        ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
        ps.direction1 = new BABYLON.Vector3(-2.2, 0.6, -2.6);
        ps.direction2 = new BABYLON.Vector3(2.2, 3.0, 0.6);
        ps.minEmitPower = 1.5;
        ps.maxEmitPower = 5.2;
        ps.gravity = new BABYLON.Vector3(0, -9.81, 0);
        ps.start();
        impactSparks = ps;

        if (smokeTexture) {
            var smoke = new BABYLON.ParticleSystem('impactSmoke', isLowPower() ? 40 : 80, scene);
            smoke.particleTexture = smokeTexture;
            smoke.emitter = new BABYLON.Vector3(0, 0.8, 0);
            smoke.minEmitBox = new BABYLON.Vector3(-0.4, -0.15, -0.4);
            smoke.maxEmitBox = new BABYLON.Vector3(0.4, 0.25, 0.4);
            smoke.color1 = new BABYLON.Color4(0.68, 0.67, 0.65, 0.42);
            smoke.color2 = new BABYLON.Color4(0.38, 0.37, 0.36, 0.28);
            smoke.colorDead = new BABYLON.Color4(0.12, 0.12, 0.12, 0);
            smoke.minSize = 0.30;
            smoke.maxSize = 1.15;
            smoke.minLifeTime = 0.45;
            smoke.maxLifeTime = 1.15;
            smoke.emitRate = 0;
            smoke.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
            smoke.direction1 = new BABYLON.Vector3(-1.2, 0.4, -1.2);
            smoke.direction2 = new BABYLON.Vector3(1.2, 1.8, 0.6);
            smoke.minEmitPower = 0.4;
            smoke.maxEmitPower = 1.8;
            smoke.gravity = new BABYLON.Vector3(0, 0.5, 0);
            smoke.start();
            impactSmoke = smoke;
        }
    }

    function spawnCrashDebris(x, z, intensity) {
        if (!scene) return;
        if (!debrisPaintMat) {
            debrisPaintMat = new BABYLON.PBRMaterial('debrisPaint', scene);
            debrisPaintMat.albedoColor = color3(carPaintHex);
            debrisPaintMat.metallic = 0.65;
            debrisPaintMat.roughness = 0.3;
            debrisCarbonMat = new BABYLON.PBRMaterial('debrisCarbon', scene);
            debrisCarbonMat.albedoColor = new BABYLON.Color3(0.03, 0.032, 0.036);
            debrisCarbonMat.metallic = 0.3;
            debrisCarbonMat.roughness = 0.5;
            debrisTireMat = new BABYLON.PBRMaterial('debrisTire', scene);
            debrisTireMat.albedoColor = new BABYLON.Color3(0.012, 0.013, 0.015);
            debrisTireMat.metallic = 0;
            debrisTireMat.roughness = 0.9;
            if (FEATURES.aircraft) {
                // The aircraft sheds white fuselage skin, not car paint.
                debrisPaintMat.albedoColor = new BABYLON.Color3(0.82, 0.84, 0.86);
                debrisPaintMat.metallic = 0.35;
                debrisPaintMat.roughness = 0.42;
                debrisCarbonMat.albedoColor = new BABYLON.Color3(0.24, 0.26, 0.29);
            }
        }
        var count = Math.max(3, Math.min(9, 3 + Math.round((intensity || 0) * 0.5)));
        for (var i = 0; i < count; i++) {
            var size = 0.07 + Math.random() * 0.17;
            var m = BABYLON.MeshBuilder.CreateBox('crashDebris', { size: size }, scene);
            m.position.set(x + (Math.random() - 0.5) * 2.2, 0.55 + Math.random() * 0.8, z + (Math.random() - 0.5) * 2.4);
            m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
            m.material = Math.random() < 0.58 ? debrisPaintMat : debrisCarbonMat;
            m.isPickable = false;
            debris.push({
                mesh: m,
                life: 1.5 + Math.random() * 1.1,
                vx: (Math.random() - 0.5) * 9,
                vy: 2.2 + Math.random() * 5.5,
                vz: (Math.random() - 0.5) * 9,
                rx: (Math.random() - 0.5) * 10,
                ry: (Math.random() - 0.5) * 10
            });
        }
        if ((intensity || 0) > 1.2 && Math.random() < 0.82) {
            var tire = BABYLON.MeshBuilder.CreateCylinder('crashTyre', { height: 0.25, diameter: 0.72, tessellation: 16 }, scene);
            tire.rotation.z = Math.PI / 2;
            tire.position.set(x + (Math.random() < 0.5 ? -1 : 1) * 1.05, 0.48, z + (Math.random() - 0.5) * 2.5);
            tire.material = debrisTireMat;
            tire.isPickable = false;
            debris.push({
                mesh: tire,
                life: 2.6,
                vx: (Math.random() - 0.5) * 8,
                vy: 2.5 + Math.random() * 4,
                vz: (Math.random() - 0.5) * 8,
                rx: (Math.random() - 0.5) * 8,
                ry: (Math.random() - 0.5) * 8
            });
        }
        while (debris.length > 48) {
            var old = debris.shift();
            try { old.mesh.dispose(); } catch (e) {}
        }
    }

    function updateDebris(dt) {
        for (var i = debris.length - 1; i >= 0; i--) {
            var d = debris[i];
            d.life -= dt;
            if (d.life <= 0) {
                try { d.mesh.dispose(); } catch (e) {}
                debris.splice(i, 1);
                continue;
            }
            d.vy -= 9.81 * dt;
            d.mesh.position.x += d.vx * dt;
            d.mesh.position.y += d.vy * dt;
            d.mesh.position.z += d.vz * dt;
            d.mesh.rotation.x += d.rx * dt;
            d.mesh.rotation.y += d.ry * dt;
            if (d.mesh.position.y < 0.08) {
                d.mesh.position.y = 0.08;
                d.vy = Math.abs(d.vy) * 0.32;
                d.vx *= 0.68;
                d.vz *= 0.68;
            }
        }
    }

    function triggerImpactFx(x, z, intensity) {
        spawnCrashDebris(x, z, intensity);
        if (!impactSparks) return;
        impactSparks.emitter = new BABYLON.Vector3(x, 0.82, z);
        impactSparks.emitRate = 160 + Math.min(340, (intensity || 0) * 10);
        if (impactSmoke) {
            impactSmoke.emitter = new BABYLON.Vector3(x, 0.8, z);
            impactSmoke.emitRate = 55 + Math.min(120, (intensity || 0) * 4);
        }
        impactSparkTimer = 0.22;
    }

    function createExhaustSmoke() {
        var tex = new BABYLON.DynamicTexture('exhaustSmokeTexture', { width: 96, height: 96 }, scene, false);
        var ctx = tex.getContext();
        ctx.clearRect(0, 0, 96, 96);
        var g = ctx.createRadialGradient(48, 48, 2, 48, 48, 46);
        g.addColorStop(0, 'rgba(255,255,255,0.82)');
        g.addColorStop(0.34, 'rgba(225,225,225,0.48)');
        g.addColorStop(0.72, 'rgba(180,180,180,0.16)');
        g.addColorStop(1, 'rgba(140,140,140,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 96, 96);
        tex.update(false);
        tex.hasAlpha = true;
        smokeTexture = tex;

        exhaustEmitter = new BABYLON.TransformNode('exhaustSmokeEmitter', scene);
        exhaustEmitter.parent = carRoot;
        if (FEATURES.aircraft) {
            // The aircraft's two engines are slung under the wing. The
            // exhausts sit at the aft end of the nacelles.
            exhaustEmitter.position.set(0, 1.35, -0.9);
        } else {
            exhaustEmitter.position.set(0, -0.02, -2.28);
        }
        var ps = new BABYLON.ParticleSystem('exhaustSmoke', isLowPower() ? 140 : 260, scene);
        ps.particleTexture = tex;
        ps.emitter = exhaustEmitter;
        if (FEATURES.aircraft) {
            // The smoke comes out of the two engine nacelles, which sit
            // either side of the fuselage.
            ps.minEmitBox = new BABYLON.Vector3(-5.3, -0.35, -0.5);
            ps.maxEmitBox = new BABYLON.Vector3(-3.9, 0.35, 0.5);
        } else {
            ps.minEmitBox = new BABYLON.Vector3(-0.72, -0.08, -0.16);
            ps.maxEmitBox = new BABYLON.Vector3(0.72, 0.22, 0.16);
        }
        ps.color1 = new BABYLON.Color4(0.62, 0.63, 0.66, 0.42);
        ps.color2 = new BABYLON.Color4(0.34, 0.35, 0.38, 0.28);
        ps.colorDead = new BABYLON.Color4(0.12, 0.12, 0.14, 0);
        ps.minSize = 0.50;
        ps.maxSize = 2.45;
        ps.minLifeTime = 2.0;
        ps.maxLifeTime = 3.7;
        ps.emitRate = 0;
        ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
        // Exhaust leaves the pipes and climbs upward instead of hanging low.
        ps.direction1 = new BABYLON.Vector3(-1.25, 2.2, -1.1);
        ps.direction2 = new BABYLON.Vector3(1.25, 3.7, -0.10);
        ps.minEmitPower = 1.15;
        ps.maxEmitPower = 2.55;
        ps.updateSpeed = 0.02;
        ps.gravity = new BABYLON.Vector3(0, 1.45, 0);
        ps.minAngularSpeed = -0.8;
        ps.maxAngularSpeed = 0.8;
        ps.start();
        exhaustSmoke = ps;
    }

    function createDriftSmoke() {
        if (!smokeTexture) return;
        driftEmitter = new BABYLON.TransformNode('driftSmokeEmitter', scene);
        driftEmitter.parent = carRoot;
        if (FEATURES.aircraft) {
            // The aircraft's main gear is wide and well forward of the tail,
            // so the tyre smoke comes from the bogies, not the tail.
            driftEmitter.position.set(0, 0.05, -2.4);
        } else {
            driftEmitter.position.set(0, -0.38, -1.35);
        }
        var ps = new BABYLON.ParticleSystem('driftSmoke', isLowPower() ? 90 : 160, scene);
        ps.particleTexture = smokeTexture;
        ps.emitter = driftEmitter;
        if (FEATURES.aircraft) {
            ps.minEmitBox = new BABYLON.Vector3(-3.6, -0.1, -1.4);
            ps.maxEmitBox = new BABYLON.Vector3(3.6, 0.45, 1.4);
        } else {
            ps.minEmitBox = new BABYLON.Vector3(-0.95, -0.12, -0.35);
            ps.maxEmitBox = new BABYLON.Vector3(0.95, 0.18, 0.35);
        }
        ps.color1 = new BABYLON.Color4(0.78, 0.78, 0.80, 0.38);
        ps.color2 = new BABYLON.Color4(0.46, 0.46, 0.49, 0.24);
        ps.colorDead = new BABYLON.Color4(0.18, 0.18, 0.20, 0);
        ps.minSize = 0.38;
        ps.maxSize = 1.35;
        ps.minLifeTime = 0.55;
        ps.maxLifeTime = 1.35;
        ps.emitRate = 0;
        ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
        ps.direction1 = new BABYLON.Vector3(-1.7, 0.35, -1.1);
        ps.direction2 = new BABYLON.Vector3(1.7, 1.15, 0.5);
        ps.minEmitPower = 0.45;
        ps.maxEmitPower = 1.8;
        ps.updateSpeed = 0.02;
        ps.gravity = new BABYLON.Vector3(0, 0.55, 0);
        ps.minAngularSpeed = -1.2;
        ps.maxAngularSpeed = 1.2;
        ps.start();
        driftSmoke = ps;
    }

    function setAutoStatus(text, tone) {
        if (text === autoStatusText) return;
        autoStatusText = text;
        var el = document.getElementById('g3dAsStatus');
        if (!el) return;
        el.classList.add('is-on');
        el.classList.toggle('is-warn', tone === 'warn');
        el.classList.toggle('is-nudge', tone === 'nudge');
        var span = el.querySelector('span');
        if (span) span.textContent = text;
    }

    // Two thin blue guide lines that show the lane Autosteer is holding.
    function createAsLaneLines() {
        if (!scene || asLaneLines) return;
        var segs = 64;
        function makeLine(width, alpha) {
            var mesh = new BABYLON.Mesh('asLaneLine', scene);
            var positions = new Float32Array((segs + 1) * 2 * 3);
            var indices = [];
            for (var i = 0; i < segs; i++) {
                var a = i * 2, b = a + 1, c = a + 2, d = a + 3;
                indices.push(a, b, c, b, d, c);
            }
            mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, positions, true);
            mesh.setIndices(indices);
            var mat = new BABYLON.StandardMaterial('asLaneLineMat' + width, scene);
            mat.emissiveColor = new BABYLON.Color3(0.10, 0.52, 1.0);
            mat.diffuseColor = new BABYLON.Color3(0, 0, 0);
            mat.specularColor = new BABYLON.Color3(0, 0, 0);
            mat.disableLighting = true;
            mat.alpha = alpha;
            mat.backFaceCulling = false;
            mat.fogEnabled = false;
            mat.zOffset = -4;
            mesh.material = mat;
            mesh.isPickable = false;
            mesh.alwaysSelectAsActiveMesh = true;
            mesh.isVisible = false;
            return { mesh: mesh, positions: positions, width: width, mat: mat };
        }
        // inner core + soft outer glow, one pair per lane edge
        asLaneLines = {
            segs: segs,
            lines: [
                [makeLine(0.17, 1.0), makeLine(0.17, 1.0)],
                [makeLine(0.44, 0.12), makeLine(0.44, 0.12)]
            ],
            preview: [makeLine(0.13, 0.22), makeLine(0.13, 0.22)]
        };
    }

    function updateAsLaneLines() {
        if (!asLaneLines || !chassis) return;
        var show = autoSteer && !garage && !runOver;
        for (var g = 0; g < 2; g++) {
            asLaneLines.lines[g][0].mesh.isVisible = show;
            asLaneLines.lines[g][1].mesh.isVisible = show;
        }
        if (!show) {
            asLaneLines.preview[0].mesh.isVisible = false;
            asLaneLines.preview[1].mesh.isVisible = false;
            var stOff = document.getElementById('g3dAsStatus');
            if (stOff) stOff.classList.remove('is-on');
            return;
        }
        var p = chassis.translation();
        // Anchor the guides to the lane the car is actually in, not just the
        // lane Autosteer is aiming for, so both lines stay around the car.
        var actualOffset = p.x - highwayCurveX(p.z);
        asGuideOffset += (actualOffset - asGuideOffset) * 0.30;
        var behind = 16, ahead = 155, half = 2.22;
        for (var g2 = 0; g2 < 2; g2++) {
            for (var side = 0; side < 2; side++) {
                var line = asLaneLines.lines[g2][side];
                var centre = asGuideOffset + (side === 0 ? -half : half);
                var pos = line.positions;
                var hw = line.width * 0.5;
                for (var i = 0; i <= asLaneLines.segs; i++) {
                    var t = i / asLaneLines.segs;
                    var z = p.z - behind + t * (ahead + behind);
                    var x = highwayCurveX(z) + centre;
                    var o = i * 6;
                    pos[o] = x - hw;
                    pos[o + 1] = 0.09;
                    pos[o + 2] = z;
                    pos[o + 3] = x + hw;
                    pos[o + 4] = 0.09;
                    pos[o + 5] = z;
                }
                line.mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, pos, true);
            }
        }

        // Lane-change preview: a fainter, blinking pair on the target lane.
        var previewLane = autoChanging ? autoLane : (autoSignalTimer > 0 ? autoPendingLane : -1);
        var previewOn = previewLane >= 0 && previewLane < laneCenters.length;
        var pulse = 0.55 + Math.sin(performance.now() * 0.012) * 0.35;
        for (var ps = 0; ps < 2; ps++) {
            var pl = asLaneLines.preview[ps];
            pl.mesh.isVisible = previewOn;
            pl.mat.alpha = previewOn ? 0.30 * pulse : 0;
        }
        if (previewOn) {
            for (var ps2 = 0; ps2 < 2; ps2++) {
                var pl2 = asLaneLines.preview[ps2];
                var pcentre = laneCenters[previewLane] + (ps2 === 0 ? -half : half);
                var ppos = pl2.positions;
                var phw = pl2.width * 0.5;
                for (var pi = 0; pi <= asLaneLines.segs; pi++) {
                    var pt = pi / asLaneLines.segs;
                    var pz = p.z - 6 + pt * 96;
                    var px = highwayCurveX(pz) + pcentre;
                    var po = pi * 6;
                    ppos[po] = px - phw; ppos[po + 1] = 0.095; ppos[po + 2] = pz;
                    ppos[po + 3] = px + phw; ppos[po + 4] = 0.095; ppos[po + 5] = pz;
                }
                pl2.mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, ppos, true);
            }
        }
    }

    function createMotionBlur() {
        if (engineIsWebGPU) return; // custom GLSL PostProcess is WebGL-only
        if (!BABYLON.Effect.ShadersStore['lessfunMotionBlurFragmentShader']) {
            BABYLON.Effect.ShadersStore['lessfunMotionBlurFragmentShader'] =
                'precision highp float;' +
                'varying vec2 vUV;' +
                'uniform sampler2D textureSampler;' +
                'uniform float strength;' +
                'void main(void){' +
                '  vec2 dir = vUV - vec2(0.5);' +
                '  float amount = strength * (0.20 + length(dir) * 0.95);' +
                '  vec4 sum = vec4(0.0); float weights = 0.0;' +
                '  for (int i = 0; i < 10; i++) {' +
                '    float t = float(i) / 9.0;' +
                '    float w = 1.0 - t * 0.55;' +
                '    sum += texture2D(textureSampler, vUV - dir * amount * t) * w;' +
                '    weights += w;' +
                '  }' +
                '  gl_FragColor = sum / weights;' +
                '}';
        }
        motionBlurPost = new BABYLON.PostProcess('lessfunMotionBlur', 'lessfunMotionBlur', ['strength'], null, 1.0, camera, BABYLON.Texture.BILINEAR_SAMPLINGMODE, engine, false);
        motionBlurPost.onApply = function (effect) {
            effect.setFloat('strength', motionBlurStrength);
        };
    }

    function makeWorldSign(text, color) {
        var tex = new BABYLON.DynamicTexture('worldSign_' + text, { width: 512, height: 128 }, scene, false);
        var ctx = tex.getContext();
        ctx.fillStyle = 'rgba(2, 10, 14, 0.92)';
        ctx.fillRect(0, 0, 512, 128);
        ctx.strokeStyle = color || '#5fe7ff';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, 504, 120);
        ctx.fillStyle = color || '#5fe7ff';
        ctx.font = '900 46px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 256, 68);
        tex.update(false);
        var mat = new BABYLON.StandardMaterial('worldSignMat_' + text, scene);
        mat.diffuseTexture = tex;
        mat.emissiveTexture = tex;
        mat.emissiveColor = new BABYLON.Color3(1, 1, 1);
        mat.disableLighting = true;
        mat.backFaceCulling = false;
        return mat;
    }

    function createMountains() {
        var mat = new BABYLON.PBRMaterial('mountainMat', scene);
        mat.albedoColor = new BABYLON.Color3(0.035, 0.055, 0.085);
        mat.metallic = 0.02;
        mat.roughness = 0.92;
        var source = BABYLON.MeshBuilder.CreateCylinder('mountainSource', { height: 1, diameterBottom: 1, diameterTop: 0, tessellation: 7 }, scene);
        source.material = mat;
        source.isVisible = false;
        for (var side = -1; side <= 1; side += 2) {
            for (var i = 0; i < 46; i++) {
                var z = 100 + i * (ROAD_LENGTH / 46);
                var x = highwayCurveX(z) + side * (150 + Math.random() * 230);
                var h = 70 + Math.random() * 190;
                var w = 80 + Math.random() * 150;
                var m = source.createInstance('mountain' + side + '_' + i);
                m.position.set(x, h / 2 - 1, z);
                m.scaling.set(w, h, w);
                m.rotation.y = Math.random() * Math.PI;
                m.freezeWorldMatrix();
            }
        }
    }

    function createPines() {
        var trunkMat = new BABYLON.PBRMaterial('pineTrunk', scene);
        trunkMat.albedoColor = new BABYLON.Color3(0.12, 0.075, 0.04);
        trunkMat.roughness = 0.95;
        var leafMat = new BABYLON.PBRMaterial('pineLeaf', scene);
        leafMat.albedoColor = new BABYLON.Color3(0.018, 0.075, 0.055);
        leafMat.roughness = 0.9;
        var trunk = BABYLON.MeshBuilder.CreateCylinder('pineTrunkSource', { height: 1, diameter: 0.18, tessellation: 6 }, scene);
        trunk.material = trunkMat;
        trunk.isVisible = false;
        var crown = BABYLON.MeshBuilder.CreateCylinder('pineCrownSource', { height: 1, diameterBottom: 1, diameterTop: 0, tessellation: 7 }, scene);
        crown.material = leafMat;
        crown.isVisible = false;
        for (var side = -1; side <= 1; side += 2) {
            for (var i = 0; i < 125; i++) {
                var z = 80 + i * (ROAD_LENGTH / 125) + Math.random() * 18;
                var x = highwayCurveX(z) + side * (38 + Math.random() * 32);
                var h = 6 + Math.random() * 8;
                var t = trunk.createInstance('pineTrunk' + side + '_' + i);
                t.position.set(x, h * 0.24, z);
                t.scaling.set(1, h * 0.5, 1);
                t.freezeWorldMatrix();
                var c = crown.createInstance('pineCrown' + side + '_' + i);
                c.position.set(x, h * 0.68, z);
                c.scaling.set(h * 0.23, h * 0.72, h * 0.23);
                c.freezeWorldMatrix();
            }
        }
    }

    function createRoadSigns() {
        var postMat = new BABYLON.PBRMaterial('signPost', scene);
        postMat.albedoColor = new BABYLON.Color3(0.20, 0.22, 0.24);
        postMat.metallic = 0.65;
        postMat.roughness = 0.35;
        var labels = ['CURVE AHEAD', 'REDLINE GT', 'NIGHT RUN', 'COAST 01', 'STAY SHARP', 'CITY LIMITS'];
        for (var i = 0; i < labels.length; i++) {
            var z = spawnZ + 480 + i * 1900;
            var side = i % 2 === 0 ? 1 : -1;
            var x = highwayCurveX(z) + side * 15.5;
            var post = BABYLON.MeshBuilder.CreateBox('signPost' + i, { width: 0.16, height: 4.2, depth: 0.16 }, scene);
            post.position.set(x, 2.1, z);
            post.material = postMat;
            var sign = BABYLON.MeshBuilder.CreatePlane('roadSign' + i, { width: 4.0, height: 1.1 }, scene);
            sign.position.set(x, 4.5, z);
            sign.material = makeWorldSign(labels[i], i % 2 ? '#ffcf4d' : '#5fe7ff');
            sign.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
        }
    }

    function ensureRain() {
        if (rainSystem) return;
        // streak sprite
        var tex = new BABYLON.DynamicTexture('rainStreak', { width: 8, height: 64 }, scene, false);
        var rc = tex.getContext();
        var grad = rc.createLinearGradient(0, 0, 0, 64);
        grad.addColorStop(0, 'rgba(190,225,255,0)');
        grad.addColorStop(0.35, 'rgba(200,232,255,0.85)');
        grad.addColorStop(1, 'rgba(190,225,255,0)');
        rc.fillStyle = grad;
        rc.fillRect(3, 0, 2, 64);
        tex.update(false);
        tex.hasAlpha = true;
        var ps = new BABYLON.ParticleSystem('rain', isLowPower() ? 420 : 900, scene);
        ps.particleTexture = tex;
        ps.emitter = new BABYLON.Vector3(0, 12, 0);
        ps.minEmitBox = new BABYLON.Vector3(-26, 0, -60);
        ps.maxEmitBox = new BABYLON.Vector3(26, 0, 60);
        ps.color1 = new BABYLON.Color4(0.72, 0.82, 0.95, 0.55);
        ps.color2 = new BABYLON.Color4(0.62, 0.72, 0.9, 0.45);
        ps.colorDead = new BABYLON.Color4(0.6, 0.7, 0.9, 0.0);
        ps.minSize = 0.06;
        ps.maxSize = 0.13;
        ps.minLifeTime = 0.45;
        ps.maxLifeTime = 0.8;
        ps.emitRate = 0;
        ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
        ps.gravity = new BABYLON.Vector3(0, -55, 6);
        ps.direction1 = new BABYLON.Vector3(-1, -10, 3);
        ps.direction2 = new BABYLON.Vector3(1, -14, 7);
        ps.minAngularSpeed = 0;
        ps.maxAngularSpeed = 0;
        ps.minEmitPower = 1;
        ps.maxEmitPower = 2;
        ps.updateSpeed = 0.016;
        ps.start();
        rainSystem = ps;
    }

    function updateWeather(dt) {
        // Rain removed.
        rainIntensity = 0;
        rainTarget = 0;
        if (rainSystem) rainSystem.emitRate = 0;
        if (rainChip) rainChip.classList.remove('is-on');
        driveGrip = baseGrip;
    }

    function createTunnels() {
        tunnels = [];
        var concrete = new BABYLON.PBRMaterial('tunnelConcrete', scene);
        concrete.albedoColor = new BABYLON.Color3(0.22, 0.23, 0.25);
        concrete.metallic = 0.05;
        concrete.roughness = 0.9;
        var lining = new BABYLON.PBRMaterial('tunnelLining', scene);
        lining.albedoColor = new BABYLON.Color3(0.14, 0.155, 0.17);
        lining.metallic = 0.15;
        lining.roughness = 0.75;
        var lampMat = new BABYLON.StandardMaterial('tunnelLamp', scene);
        lampMat.diffuseColor = new BABYLON.Color3(1, 0.95, 0.8);
        lampMat.emissiveColor = new BABYLON.Color3(1, 0.86, 0.55);
        lampMat.disableLighting = true;

        for (var t = 0; t < 3; t++) {
            var z0 = spawnZ + 1250 + t * 2600;
            var len = 240, step = 10, segs = Math.floor(len / step);
            var parts = [];
            var lamps = [];
            for (var i = 0; i <= segs; i++) {
                var z = z0 + i * step;
                var cx = highwayCurveX(z);
                // side walls
                var wl = BABYLON.MeshBuilder.CreateBox('tunnelWallL', { width: 0.7, height: 6.4, depth: step + 0.4 }, scene);
                wl.position.set(cx - (ROAD_WIDTH / 2 - 0.9), 3.2, z);
                parts.push(wl);
                var wr = BABYLON.MeshBuilder.CreateBox('tunnelWallR', { width: 0.7, height: 6.4, depth: step + 0.4 }, scene);
                wr.position.set(cx + (ROAD_WIDTH / 2 - 0.9), 3.2, z);
                parts.push(wr);
                // ceiling
                var ce = BABYLON.MeshBuilder.CreateBox('tunnelCeil', { width: ROAD_WIDTH - 1.2, height: 0.7, depth: step + 0.4 }, scene);
                ce.position.set(cx, 6.5, z);
                parts.push(ce);
                // ceiling lamp every 20 m
                if (i % 2 === 0) {
                    var lamp = BABYLON.MeshBuilder.CreateBox('tunnelLampMesh', { width: 2.2, height: 0.08, depth: 0.5 }, scene);
                    lamp.position.set(cx, 6.05, z);
                    lamp.material = lampMat;
                    lamps.push(lamp);
                }
            }
            var merged = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, false);
            if (merged) {
                merged.material = lining;
                merged.isPickable = false;
                merged.receiveShadows = false;
                highwayMeshes.push(merged);
            }
            lamps.forEach(function (l) { l.isPickable = false; highwayMeshes.push(l); });
            // portal frames
            [-1, 1].forEach(function (end) {
                var pz = z0 + (end > 0 ? len : 0);
                var pcx = highwayCurveX(pz);
                var portal = BABYLON.MeshBuilder.CreateBox('tunnelPortal', { width: ROAD_WIDTH, height: 1.2, depth: 1.6 }, scene);
                portal.position.set(pcx, 7.0, pz);
                portal.material = concrete;
                highwayMeshes.push(portal);
                [ -1, 1 ].forEach(function (sd) { var ox = sd * (ROAD_WIDTH / 2 - 0.4);
                    var post = BABYLON.MeshBuilder.CreateBox('tunnelPortalPost', { width: 1.4, height: 7.2, depth: 1.6 }, scene);
                    post.position.set(pcx + ox, 3.6, pz);
                    post.material = concrete;
                    highwayMeshes.push(post);
                });
            });
            tunnels.push({ from: z0, to: z0 + len });
        }
    }

    function createServiceStations() {
        serviceStations = [];
        var matConcrete = new BABYLON.PBRMaterial('stationPad', scene);
        matConcrete.albedoColor = new BABYLON.Color3(0.34, 0.35, 0.35);
        matConcrete.roughness = 0.8;
        var matCanopy = new BABYLON.PBRMaterial('stationCanopy', scene);
        matCanopy.albedoColor = new BABYLON.Color3(0.10, 0.13, 0.16);
        matCanopy.metallic = 0.5;
        matCanopy.roughness = 0.35;
        var matGlow = new BABYLON.StandardMaterial('stationGlow', scene);
        matGlow.diffuseColor = new BABYLON.Color3(0.2, 0.9, 0.7);
        matGlow.emissiveColor = new BABYLON.Color3(0.15, 0.85, 0.6);
        matGlow.disableLighting = true;
        var stationZs = [];
        for (var sz = spawnZ + 2600; sz < ROAD_LENGTH - 120; sz += 2600) stationZs.push(sz);
        stationZs = stationZs.filter(function (z) {
            for (var tp = 0; tp < tollPlazas.length; tp++) {
                if (Math.abs(z - tollPlazas[tp].z) < 140) return false;
            }
            return true;
        });
        stationZs.forEach(function (z, idx) {
            var off = 14.4;
            var x = highwayCurveX(z) + off;
            var root = new BABYLON.TransformNode('serviceStation' + idx, scene);
            var yaw = Math.atan2(highwayCurveX(z + 5) - highwayCurveX(z - 5), 10);
            root.rotation.y = yaw;
            root.position.set(x, 0.02, z);
            function box(name, w, h, d, bx, by, bz, mat) {
                var m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
                m.position.set(bx, by, bz);
                m.material = mat;
                m.parent = root;
                m.receiveShadows = true;
                return m;
            }
            box('stPad', 7, 0.04, 13, 0, 0.02, 0, matConcrete);
            box('stCanopy', 6, 0.28, 8, 0, 4.1, 0, matCanopy);
            box('stPostL', 0.22, 4.1, 0.22, -2.2, 2.05, -3.2, matCanopy);
            box('stPostR', 0.22, 4.1, 0.22, -2.2, 2.05, 3.2, matCanopy);
            box('stPostL2', 0.22, 4.1, 0.22, 2.2, 2.05, -3.2, matCanopy);
            box('stPostR2', 0.22, 4.1, 0.22, 2.2, 2.05, 3.2, matCanopy);
            box('stSign', 3.4, 0.9, 0.16, 0, 3.2, -5.2, matGlow);
            box('stPump1', 0.55, 1.5, 0.4, 1.6, 0.75, 1.2, matConcrete);
            box('stPump2', 0.55, 1.5, 0.4, 1.6, 0.75, -1.2, matConcrete);
            highwayMeshes.push(root);
            serviceStations.push({ z: z, off: off, used: false, timer: 0, msgCool: 0, root: root });
            if (world && rapier) {
                var cy = Math.cos(yaw), sy = Math.sin(yaw);
                [1.2, -1.2].forEach(function (lz) {
                    var wx = x + 1.6 * cy + lz * sy;
                    var wz = z - 1.6 * sy + lz * cy;
                    try {
                        var b = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(wx, 0.75, wz));
                        world.createCollider(rapier.ColliderDesc.cuboid(0.35, 0.75, 0.25), b);
                    } catch (e) {}
                });
            }
        });
    }

    function updateServiceStations(dt) {
        if (!chassis || garage || runOver || worldMode !== 'highway') return;
        var p = chassis.translation();
        var off = p.x - highwayCurveX(p.z);
        for (var i = 0; i < serviceStations.length; i++) {
            var st = serviceStations[i];
            var near = Math.abs(p.z - st.z) < 10 && Math.abs(off - st.off) < 2.0;
            if (!near) { st.needExit = false; continue; }
            if (st.needExit) continue;
            // Free, instant full service on entering the bay.
            engineDamage = 0; transDamage = 0; bodyDamage = 0;
            tyreHeat = 0; heatMode = 'idle'; accelHold = 0; brakeHold = 0; coastHold = 0;
            nitro = 100;
            st.needExit = true;
            showToast('FREE SERVICE · FULLY REPAIRED');
            playTone(660, 0.12, 'sine', 0.08, 320);
        }
    }

    function createHighwayEvents() {
        highwayEvents = [];
        var stripe = new BABYLON.StandardMaterial('eventStripe', scene);
        stripe.diffuseColor = new BABYLON.Color3(0.95, 0.55, 0.12);
        stripe.emissiveColor = new BABYLON.Color3(0.35, 0.16, 0.02);
        var dark = new BABYLON.StandardMaterial('eventDark', scene);
        dark.diffuseColor = new BABYLON.Color3(0.07, 0.08, 0.09);
        [spawnZ + 1750, spawnZ + 4300, spawnZ + 7900, spawnZ + 10900].forEach(function (z, idx) {
            var lane = 1 + (idx * 2) % 5;
            var off = laneCenters[lane];
            var x = highwayCurveX(z) + off;
            var root = new BABYLON.TransformNode('roadEvent' + idx, scene);
            root.position.set(x, 0, z);
            root.rotation.y = Math.atan2(highwayCurveX(z + 5) - highwayCurveX(z - 5), 10);
            var barrier = BABYLON.MeshBuilder.CreateBox('eventBarrier', { width: 2.8, height: 0.95, depth: 0.28 }, scene);
            barrier.position.set(0, 0.5, 0);
            barrier.material = stripe;
            barrier.parent = root;
            var bar = BABYLON.MeshBuilder.CreateBox('eventBar', { width: 2.8, height: 0.12, depth: 0.32 }, scene);
            bar.position.set(0, 0.98, 0);
            bar.material = dark;
            bar.parent = root;
            for (var ci = -1; ci <= 1; ci++) {
                var cone = BABYLON.MeshBuilder.CreateCylinder('eventCone', { height: 0.62, diameterTop: 0.06, diameterBottom: 0.34, tessellation: 8 }, scene);
                cone.position.set(ci * 1.35, 0.31, 1.2);
                cone.material = stripe;
                cone.parent = root;
            }
            highwayMeshes.push(root);
            highwayEvents.push({ z: z, off: off, root: root, cool: 0 });
        });
    }

    function updateHighwayEvents(dt) {
        if (!chassis || garage || runOver || worldMode !== 'highway') return;
        var p = chassis.translation();
        var off = p.x - highwayCurveX(p.z);
        for (var i = 0; i < highwayEvents.length; i++) {
            var ev = highwayEvents[i];
            ev.cool = Math.max(0, ev.cool - dt);
            if (ev.cool > 0) continue;
            if (Math.abs(p.z - ev.z) < 2.4 && Math.abs(off - ev.off) < 1.7) {
                ev.cool = 2.5;
                var v = chassis.linvel();
                var dirX = off >= ev.off ? 1 : -1;
                chassis.setLinvel({ x: v.x + dirX * 8, y: Math.max(v.y, 1.1), z: v.z * 0.58 }, true);
                chassis.setAngvel({ x: 0, y: (Math.random() - 0.5) * 1.6, z: 0 }, true);
                bodyDamage = Math.min(1, bodyDamage + 0.16);
                engineDamage = Math.min(1, engineDamage + 0.05);
                triggerImpactFx(p.x, p.z, 10);
                showToast('ROADWORKS HIT · DAMAGE TAKEN');
                playTone(120, 0.18, 'square', 0.07, 60);
            }
        }
    }

    function updateTunnels(dt) {
        if (!chassis || !sun) return;
        var p = chassis.translation();
        var inside = false;
        for (var i = 0; i < tunnels.length; i++) {
            if (p.z > tunnels[i].from + 4 && p.z < tunnels[i].to - 4) { inside = true; break; }
        }
        tunnelDark += ((inside ? 1 : 0) - tunnelDark) * Math.min(1, dt * 3.2);
        sun.intensity = baseSunIntensity * (1 - tunnelDark * 0.86);
        if (hemi) hemi.intensity = (isLowPower() ? 0.68 : 0.82) * (1 - tunnelDark * 0.7);
        // headlights come on automatically in the dark
        if (tunnelDark > 0.5 && !headlightsOn) {
            headlightsOn = true;
            headlights.forEach(function (light) { light.setEnabled(true); light.intensity = 8.4; });
        }
    }

    function createTollPlazas() {
        tollPlazas = [];
        var steel = new BABYLON.PBRMaterial('tollSteel', scene);
        steel.albedoColor = new BABYLON.Color3(0.20, 0.23, 0.26);
        steel.metallic = 0.6;
        steel.roughness = 0.42;
        var boothMat = new BABYLON.PBRMaterial('tollBooth', scene);
        boothMat.albedoColor = new BABYLON.Color3(0.42, 0.45, 0.5);
        boothMat.metallic = 0.15;
        boothMat.roughness = 0.6;
        var boomMat = new BABYLON.StandardMaterial('tollBoom', scene);
        boomMat.diffuseColor = new BABYLON.Color3(0.95, 0.95, 0.95);
        boomMat.emissiveColor = new BABYLON.Color3(0.35, 0.35, 0.35);
        var redMat = new BABYLON.StandardMaterial('tollRed', scene);
        redMat.diffuseColor = new BABYLON.Color3(0.9, 0.16, 0.16);
        redMat.emissiveColor = new BABYLON.Color3(1, 0.12, 0.1);
        redMat.disableLighting = true;
        var greenMat = new BABYLON.StandardMaterial('tollGreen', scene);
        greenMat.diffuseColor = new BABYLON.Color3(0.2, 0.95, 0.45);
        greenMat.emissiveColor = new BABYLON.Color3(0.1, 1, 0.4);
        greenMat.disableLighting = true;

        var startZ = spawnZ + 760;
        for (var p = 0; p < 6; p++) {
            var z = startZ + p * 1500;
            var cx = highwayCurveX(z);
            var plaza = { z: z, lanes: [], canopy: null, stripFrom: z - 100, stripTo: z - 10 };
            // Rumble strips run from 100 m out all the way to 10 m before the booth.
            var stripMat = new BABYLON.StandardMaterial('tollStripMat', scene);
            stripMat.diffuseColor = new BABYLON.Color3(0.42, 0.32, 0.09);
            stripMat.emissiveColor = new BABYLON.Color3(0.06, 0.04, 0.008);
            stripMat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
            var stripParts = [];
            for (var st = 0; st < 74; st++) {
                var strip = BABYLON.MeshBuilder.CreateBox('tollStrip' + p + '_' + st, { width: ROAD_WIDTH - 2.5, height: 0.05, depth: 0.55 }, scene);
                strip.position.set(cx, 0.05, z - 99 + st * 1.2);
                stripParts.push(strip);
            }
            var stripMerged = BABYLON.Mesh.MergeMeshes(stripParts, true, true, undefined, false, false);
            if (stripMerged) {
                stripMerged.material = stripMat;
                stripMerged.isPickable = false;
                highwayMeshes.push(stripMerged);
            }
            // booths every 5.5m across the road
            var offsets = [-10.1, -3.4, 3.4, 10.1];
            var etcIndex = p % offsets.length;
            offsets.forEach(function (off, li) {
                var bx = cx + off;
                var booth = BABYLON.MeshBuilder.CreateBox('tollBooth' + p + '_' + li, { width: 1.5, height: 2.5, depth: 2.6 }, scene);
                booth.position.set(bx, 1.25, z);
                booth.material = boothMat;
                highwayMeshes.push(booth);
                var roof = BABYLON.MeshBuilder.CreateBox('tollRoof' + p + '_' + li, { width: 2.0, height: 0.22, depth: 3.2 }, scene);
                roof.position.set(bx, 2.62, z);
                roof.material = steel;
                highwayMeshes.push(roof);
                // light (red closed / green ETC)
                var light = BABYLON.MeshBuilder.CreateSphere('tollLight' + p + '_' + li, { diameter: 0.34, segments: 8 }, scene);
                light.position.set(bx, 3.1, z + 0.4);
                light.material = li === etcIndex ? greenMat : redMat;
                highwayMeshes.push(light);
                // boom arm: pivot at the booth edge, arm across the lane
                var pivot = new BABYLON.TransformNode('tollPivot' + p + '_' + li, scene);
                pivot.position.set(bx + 0.85, 0.95, z - 1.2);
                var arm = BABYLON.MeshBuilder.CreateBox('tollArm' + p + '_' + li, { width: 4.2, height: 0.14, depth: 0.16 }, scene);
                arm.position.set(2.1, 0, 0);
                arm.parent = pivot;
                arm.material = boomMat;
                pivot.rotation.z = li === etcIndex ? 1.15 : 0;   // ETC lane open, others down
                highwayMeshes.push(arm);
                plaza.lanes.push({ x: bx, z: z - 1.2, pivot: pivot, arm: arm, open: li === etcIndex, etc: li === etcIndex, broken: false, anim: li === etcIndex ? 1 : 0, target: li === etcIndex ? 1 : 0, wait: 0 });
            });
            // canopy across the whole plaza
            var canopy = BABYLON.MeshBuilder.CreateBox('tollCanopy' + p, { width: 22, height: 0.36, depth: 6.2 }, scene);
            canopy.position.set(cx, 5.4, z);
            canopy.material = steel;
            highwayMeshes.push(canopy);
            var signMat = makeWorldSign('TOLL · ETC LANE ' + (etcIndex + 1), '#5fe7ff');
            var sign = BABYLON.MeshBuilder.CreatePlane('tollSign' + p, { width: 9.6, height: 1.3 }, scene);
            sign.position.set(cx, 4.55, z + 3.3);
            sign.material = signMat;
            sign.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
            highwayMeshes.push(sign);
            tollPlazas.push(plaza);
        }
    }

    function updateTolls(dt) {
        if (!tollPlazas.length || !chassis) return;
        var t = chassis.translation();
        // Which side of the strips are we on?
        var onStrips = false;
        for (var si = 0; si < tollPlazas.length; si++) {
            var pz = tollPlazas[si];
            if (t.z > pz.stripFrom && t.z < pz.stripTo) { onStrips = true; break; }
        }
        if (onStrips) {
            var spd = Math.hypot(chassis.linvel().x, chassis.linvel().z);
            if (spd > 3) {
                rumbleShake = Math.min(1, 0.35 + spd / 40);
                var wob = Math.sin(performance.now() * 0.045) * 240 * (0.4 + spd / 30);
                try { chassis.applyImpulse({ x: 0, y: wob * 0.004, z: 0 }, true); } catch (e) {}
                var av = chassis.angvel();
                try { chassis.setAngvel({ x: av.x + Math.sin(performance.now() * 0.06) * 0.05, y: av.y, z: av.z }, true); } catch (e) {}
                // Rumble strips scrub speed: the faster you hit them, the more they cost.
                try {
                    var lv = chassis.linvel();
                    var drag = Math.min(0.55, 0.10 + spd / 140);
                    chassis.setLinvel({ x: lv.x * (1 - drag * dt), y: lv.y, z: lv.z * (1 - drag * dt) }, true);
                } catch (e) {}
            }
        } else {
            rumbleShake = Math.max(0, rumbleShake - dt * 2.2);
        }
        var v = chassis.linvel();
        var speed = Math.hypot(v.x, v.z);
        for (var i = 0; i < tollPlazas.length; i++) {
            var plaza = tollPlazas[i];
            for (var j = 0; j < plaza.lanes.length; j++) {
                var lane = plaza.lanes[j];
                if (lane.etc) { lane.anim = 1; lane.pivot.rotation.z = 1.35; continue; }
                var dz = t.z - lane.z;
                var inLane = Math.abs(t.x - lane.x) < 2.3;

                // Auto-open when you pull up and stop at a closed barrier.
                if (inLane && dz < -1.6 && dz > -9 && speed < 3.0) {
                    lane.target = 1;
                    lane.wait = 0;
                }
                // Auto-close again once you're through and a little way past.
                if (dz > 3.5) {
                    lane.wait += dt;
                    if (lane.wait > 0.9) lane.target = 0;
                }

                // Animate the boom smoothly.
                var diff = lane.target - lane.anim;
                if (Math.abs(diff) > 0.001) {
                    lane.anim += diff * Math.min(1, dt * 7.5);
                    if (Math.abs(lane.target - lane.anim) < 0.01) lane.anim = lane.target;
                }
                lane.pivot.rotation.z = lane.anim * 1.35;

                // Closed boom physically stops you from driving through.
                if (lane.anim < 0.55 && inLane && dz > -1.9 && dz < 1.1 && v.z > 0.4) {
                    var pushZ = lane.z - 2.05;
                    try { chassis.setTranslation({ x: t.x, y: t.y, z: pushZ }, true); } catch (e) {}
                    try { chassis.setLinvel({ x: v.x * 0.08, y: v.y, z: -0.4 }, true); } catch (e) {}
                    if (!lane.bumpCool || lane.bumpCool <= 0) {
                        lane.bumpCool = 1.6;
                        playCrashSound();
                        showToast('STOP AT THE BARRIER · it opens when you halt');
                    }
                }
                if (lane.bumpCool > 0) lane.bumpCool = Math.max(0, lane.bumpCool - dt);
            }
        }
    }

    function createExitGate(x, z, root, label) {
        var metal = new BABYLON.PBRMaterial('exitMetal', scene);
        metal.albedoColor = new BABYLON.Color3(0.16, 0.23, 0.26);
        metal.metallic = 0.7;
        metal.roughness = 0.35;
        function part(name, w, h, d, px, py, pz, mat) {
            var m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
            m.position.set(px, py, pz);
            m.material = mat;
            if (root) m.parent = root;
            else highwayMeshes.push(m);
            return m;
        }
        part('exitPostL', 0.28, 5.2, 0.28, x - 2.5, 2.6, z, metal);
        part('exitPostR', 0.28, 5.2, 0.28, x + 2.5, 2.6, z, metal);
        part('exitTop', 5.2, 0.34, 0.3, x, 5.2, z, metal);
        var sign = BABYLON.MeshBuilder.CreatePlane(label + 'Sign', { width: 4.5, height: 1.12 }, scene);
        sign.position.set(x, 5.35, z + 0.10);
        sign.material = makeWorldSign(label, label === 'HIGHWAY' ? '#ffcf4d' : '#5fe7ff');
        sign.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
        if (root) sign.parent = root; else highwayMeshes.push(sign);
        var glow = new BABYLON.StandardMaterial('exitGlow_' + label, scene);
        glow.diffuseColor = label === 'HIGHWAY' ? new BABYLON.Color3(1, 0.65, 0.16) : new BABYLON.Color3(0.18, 0.85, 1);
        glow.emissiveColor = glow.diffuseColor;
        glow.disableLighting = true;
        var strip = BABYLON.MeshBuilder.CreateBox(label + 'Light', { width: 4.8, height: 0.05, depth: 0.12 }, scene);
        strip.position.set(x, 5.02, z);
        strip.material = glow;
        if (root) strip.parent = root; else highwayMeshes.push(strip);
    }

    function createHighwayExits() {
        [spawnZ + 520, spawnZ + 2500].forEach(function (z, index) {
            var exitX = highwayCurveX(z) + 7.2;
            createExitGate(exitX, z, null, index === 0 ? 'CITY' : 'CITY 2');
            highwayExits.push(z);
            var arrow = new BABYLON.MeshBuilder.CreateBox('exitArrow' + index, { width: 4.2, height: 0.035, depth: 0.22 }, scene);
            arrow.position.set(exitX, 0.06, z - 18);
            var arrowMat = new BABYLON.StandardMaterial('exitArrowMat' + index, scene);
            arrowMat.diffuseColor = new BABYLON.Color3(0.18, 0.85, 1);
            arrowMat.emissiveColor = arrowMat.diffuseColor;
            arrow.material = arrowMat;
            highwayMeshes.push(arrow);
        });
    }

    function createCity() {
        cityRoot = new BABYLON.TransformNode('cityRoot', scene);
        cityRoot.setEnabled(false);
        var ground = BABYLON.MeshBuilder.CreateGround('cityGround', { width: 430, height: 430 }, scene);
        ground.position.set(CITY_X, 0.01, CITY_Z);
        var groundMat = new BABYLON.PBRMaterial('cityGroundMat', scene);
        groundMat.albedoColor = new BABYLON.Color3(0.055, 0.07, 0.09);
        groundMat.metallic = 0.08;
        groundMat.roughness = 0.78;
        ground.material = groundMat;
        ground.parent = cityRoot;
        ground.receiveShadows = true;

        // Grid streets with bright lane paint.
        var paint = new BABYLON.StandardMaterial('cityPaint', scene);
        paint.diffuseColor = new BABYLON.Color3(0.75, 0.88, 0.92);
        paint.emissiveColor = new BABYLON.Color3(0.28, 0.36, 0.40);
        for (var road = -2; road <= 2; road++) {
            var h = BABYLON.MeshBuilder.CreateBox('cityLineH', { width: 430, height: 0.02, depth: 0.12 }, scene);
            h.position.set(CITY_X, 0.035, CITY_Z + road * 65);
            h.material = paint;
            h.parent = cityRoot;
            var v = BABYLON.MeshBuilder.CreateBox('cityLineV', { width: 0.12, height: 0.02, depth: 430 }, scene);
            v.position.set(CITY_X + road * 65, 0.035, CITY_Z);
            v.material = paint;
            v.parent = cityRoot;
        }

        var buildingMats = [];
        for (var bi = 0; bi < 4; bi++) {
            var bm = new BABYLON.PBRMaterial('cityBuildingMat' + bi, scene);
            bm.albedoColor = new BABYLON.Color3(0.055 + bi * 0.018, 0.075 + bi * 0.02, 0.09 + bi * 0.025);
            bm.metallic = 0.18;
            bm.roughness = 0.62;
            buildingMats.push(bm);
        }
        var windowMat = new BABYLON.StandardMaterial('cityWindowMat', scene);
        windowMat.diffuseColor = new BABYLON.Color3(1, 0.72, 0.34);
        windowMat.emissiveColor = new BABYLON.Color3(1, 0.52, 0.16);
        windowMat.disableLighting = true;

        for (var ix = -2; ix <= 2; ix++) {
            for (var iz = -2; iz <= 2; iz++) {
                if (ix === 0 && iz === 0) continue;
                var bx = CITY_X + ix * 65 + (Math.random() - 0.5) * 8;
                var bz = CITY_Z + iz * 65 + (Math.random() - 0.5) * 8;
                var bw = 25 + Math.random() * 12;
                var bd = 25 + Math.random() * 12;
                var bh = 12 + Math.random() * 42;
                var b = BABYLON.MeshBuilder.CreateBox('cityBuilding', { width: bw, height: bh, depth: bd }, scene);
                b.position.set(bx, bh / 2, bz);
                b.material = buildingMats[(ix + iz + 8) % buildingMats.length];
                b.parent = cityRoot;
                cityBuildings.push({ x: bx, z: bz, w: bw, d: bd, h: bh });
                for (var wy = 4; wy < bh - 3; wy += 5.2) {
                    var w = BABYLON.MeshBuilder.CreateBox('cityWindow', { width: Math.max(5, bw * 0.55), height: 0.22, depth: 0.12 }, scene);
                    w.position.set(bx, wy, bz - bd / 2 - 0.08);
                    w.material = windowMat;
                    w.parent = cityRoot;
                }
            }
        }

        for (var li = -2; li <= 2; li++) {
            for (var lj = -2; lj <= 2; lj++) {
                var pole = BABYLON.MeshBuilder.CreateCylinder('cityLampPole', { height: 7.5, diameter: 0.14, tessellation: 8 }, scene);
                pole.position.set(CITY_X + li * 65 + 30, 3.75, CITY_Z + lj * 65 + 30);
                pole.material = new BABYLON.PBRMaterial('cityLampMetal', scene);
                pole.parent = cityRoot;
                var bulb = BABYLON.MeshBuilder.CreateSphere('cityLampBulb', { diameter: 0.55, segments: 8 }, scene);
                bulb.position.set(CITY_X + li * 65 + 30, 7.55, CITY_Z + lj * 65 + 30);
                bulb.material = windowMat;
                bulb.parent = cityRoot;
            }
        }

    }

    function setWorldMode(mode) {
        worldMode = mode;
        if (cityRoot) cityRoot.setEnabled(mode === 'city');
        highwayMeshes.forEach(function (m) { m.setEnabled(mode === 'highway'); });
        traffic.forEach(function (car) {
            car.root.setEnabled(mode === 'highway');
            if (car.collider) car.collider.setEnabled(mode === 'highway');
        });
        coinPickups.forEach(function (coin) { coin.mesh.setEnabled(mode === 'highway' && coin.active); });
    }

    function enterCity(fromZ) {
        if (worldMode === 'city') return;
        savedHighwayZ = fromZ || savedHighwayZ;
        setWorldMode('city');
        chassis.setTranslation({ x: 0, y: 0.92, z: CITY_Z - 150 }, true);
        chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
        chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
        portalCooldown = 2.5;
        resetCamera(true);
        showToast('CITY · FIND THE HIGHWAY GATE');
    }

    function returnToHighway() {
        if (worldMode !== 'city') return;
        setWorldMode('highway');
        chassis.setTranslation({ x: highwayCurveX(savedHighwayZ + 70), y: 0.92, z: savedHighwayZ + 70 }, true);
        chassis.setLinvel({ x: 0, y: 0, z: 18 }, true);
        chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
        portalCooldown = 2.5;
        resetCamera(true);
        showToast('HIGHWAY');
    }

    function updateWorldPortals(dt) {
        portalCooldown = Math.max(0, portalCooldown - dt);
    }


    function createInterior() {
        interiorRoot = new BABYLON.TransformNode('interiorRoot', scene);
        interiorRoot.parent = carRoot;
        interiorRoot.setEnabled(false);
        if (FEATURES.aircraft) {
            // The aircraft model has no cabin to sit in.
            interiorLight = null;
            interiorFill = null;
            interiorGaugeLight = null;
            return;
        }

        var leather = new BABYLON.PBRMaterial('interiorLeather', scene);
        leather.albedoColor = new BABYLON.Color3(0.24, 0.235, 0.225);
        leather.metallic = 0.05;
        leather.roughness = 0.72;
        var carbon = new BABYLON.PBRMaterial('interiorCarbon', scene);
        carbon.albedoColor = new BABYLON.Color3(0.11, 0.115, 0.125);
        carbon.metallic = 0.45;
        carbon.roughness = 0.28;
        var aluminium = new BABYLON.PBRMaterial('interiorAluminium', scene);
        aluminium.albedoColor = new BABYLON.Color3(0.42, 0.46, 0.5);
        aluminium.metallic = 0.9;
        aluminium.roughness = 0.2;
        var trimMat = new BABYLON.StandardMaterial('interiorTrimLight', scene);
        trimMat.diffuseColor = new BABYLON.Color3(1, 0.30, 0.18);
        trimMat.emissiveColor = new BABYLON.Color3(1, 0.10, 0.05);
        trimMat.disableLighting = true;

        function box(name, w, h, d, x, y, z, mat) {
            var m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
            m.position.set(x, y, z);
            m.material = mat;
            m.parent = interiorRoot;
            return m;
        }

        box('dashTop', 1.72, 0.14, 0.48, 0, 0.29, 0.76, leather);
        box('dashFace', 1.68, 0.22, 0.22, 0, 0.17, 0.87, carbon);
        box('console', 0.30, 0.18, 0.62, 0.20, 0.13, 0.32, carbon);
        box('doorPanelL', 0.045, 0.38, 0.96, -0.98, 0.22, -0.12, leather);
        box('doorPanelR', 0.045, 0.38, 0.96, 0.98, 0.22, -0.12, leather);
        box('dashTrim', 1.48, 0.022, 0.030, 0, 0.255, 0.53, trimMat);
        box('mirror', 0.30, 0.065, 0.05, 0, 0.82, 0.96, carbon);
        box('pillarL', 0.034, 0.52, 0.060, -0.96, 0.63, 1.05, leather);
        box('pillarR', 0.034, 0.52, 0.060, 0.96, 0.63, 1.05, leather);
        box('hoodEdge', 1.55, 0.030, 0.50, 0, 0.26, 1.65, carbon);
        var headlinerMat = new BABYLON.PBRMaterial('interiorHeadliner', scene);
        headlinerMat.albedoColor = new BABYLON.Color3(0.55, 0.54, 0.52);
        headlinerMat.metallic = 0.02;
        headlinerMat.roughness = 0.95;
        var headliner = box('headliner', 1.58, 0.045, 1.30, 0, 0.98, -0.05, headlinerMat);
        box('headlinerFront', 1.54, 0.055, 0.08, 0, 0.94, 0.66, leather);
        box('overheadConsole', 0.32, 0.055, 0.22, 0, 0.945, 0.34, carbon);
        var roofLightMat = new BABYLON.StandardMaterial('interiorRoofLightMat', scene);
        roofLightMat.diffuseColor = new BABYLON.Color3(1, 0.78, 0.44);
        roofLightMat.emissiveColor = new BABYLON.Color3(1, 0.50, 0.15);
        roofLightMat.disableLighting = true;
        box('roofLightL', 0.10, 0.020, 0.12, -0.18, 0.925, 0.34, roofLightMat);
        box('roofLightR', 0.10, 0.020, 0.12, 0.18, 0.925, 0.34, roofLightMat);

        interiorScreenTex = new BABYLON.DynamicTexture('interiorCluster', { width: 1024, height: 1024 }, scene, false);
        interiorScreenTex.anisotropicFilteringLevel = 8;
        interiorScreenTex.hasAlpha = true;
        var clusterMat = new BABYLON.StandardMaterial('interiorClusterMat', scene);
        clusterMat.diffuseTexture = interiorScreenTex;
        clusterMat.emissiveTexture = interiorScreenTex;
        clusterMat.emissiveColor = new BABYLON.Color3(0.98, 0.98, 0.98);
        clusterMat.specularColor = new BABYLON.Color3(0, 0, 0);
        clusterMat.disableLighting = true;
        clusterMat.backFaceCulling = false;
        var cluster = BABYLON.MeshBuilder.CreatePlane('interiorClusterPlane', { width: 0.36, height: 0.36 }, scene);
        // Big clear dial on the dash beside the wheel, angled to the driver.
        cluster.position.set(0.11, 0.53, 0.80);
        cluster.rotation.y = Math.PI - 0.30;
        cluster.rotation.x = -0.05;
        cluster.material = clusterMat;
        cluster.parent = interiorRoot;
        cluster.isVisible = false;
        // Keep the dial sharp: exclude it from the bloom/glow pass.
        if (glowLayer) { try { glowLayer.addExcludedMesh(cluster); } catch (e) {} }
        // Physical dial housing + chrome bezel so it looks like a real instrument.
        var bezel = BABYLON.MeshBuilder.CreateTorus('interiorGaugeBezel', { diameter: 0.375, thickness: 0.016, tessellation: 42 }, scene);
        bezel.rotation.y = Math.PI - 0.30;
        bezel.rotation.x = -0.05;
        bezel.position.set(0.11, 0.53, 0.792);
        bezel.material = aluminium;
        bezel.parent = interiorRoot;
        bezel.isVisible = false;
        // small backlight so the dial stays legible at night
        var gaugeLight = new BABYLON.PointLight('interiorGaugeLight', new BABYLON.Vector3(0.05, 0.56, 0.60), scene);
        gaugeLight.parent = carRoot;
        gaugeLight.intensity = 0.9;
        gaugeLight.range = 1.6;
        gaugeLight.diffuse = new BABYLON.Color3(0.85, 0.94, 1.0);
        gaugeLight.setEnabled(false);
        interiorGaugeLight = gaugeLight;

        centerScreenTex = new BABYLON.DynamicTexture('interiorCenter', { width: 320, height: 160 }, scene, false);
        var centerMat = new BABYLON.StandardMaterial('interiorCenterMat', scene);
        centerMat.diffuseTexture = centerScreenTex;
        centerMat.emissiveTexture = centerScreenTex;
        centerMat.emissiveColor = new BABYLON.Color3(1, 1, 1);
        centerMat.disableLighting = true;
        centerMat.backFaceCulling = false;
        var center = BABYLON.MeshBuilder.CreatePlane('interiorCenterPlane', { width: 0.40, height: 0.20 }, scene);
        center.position.set(0.24, 0.44, 0.64);
        center.rotation.y = Math.PI;
        center.material = centerMat;
        center.parent = interiorRoot;

        interiorSteeringWheel = new BABYLON.TransformNode('interiorSteeringWheel', scene);
        interiorSteeringWheel.parent = interiorRoot;
        interiorSteeringWheel.position.set(-0.34, 0.38, 0.61);
        var stitchRingMat = new BABYLON.StandardMaterial('interiorWheelStitchMat', scene);
        stitchRingMat.diffuseColor = new BABYLON.Color3(0.86, 0.8, 0.66);
        stitchRingMat.emissiveColor = new BABYLON.Color3(0.24, 0.22, 0.18);
        var wheelMat = new BABYLON.PBRMaterial('interiorWheelLeather', scene);
        wheelMat.albedoColor = new BABYLON.Color3(0.12, 0.115, 0.11);
        wheelMat.metallic = 0.08;
        wheelMat.roughness = 0.52;
        wheelMat.emissiveColor = new BABYLON.Color3(0.012, 0.014, 0.016);
        // Sports steering wheel: flat-bottom rim, thumb grips, alloy spokes,
        // centre cap, shift paddles and a 12 o'clock stripe.
        var rim = BABYLON.MeshBuilder.CreateTorus('interiorWheelRim', { diameter: 0.30, thickness: 0.042, tessellation: 32 }, scene);
        rim.rotation.x = Math.PI / 2;
        rim.material = wheelMat;
        rim.parent = interiorSteeringWheel;
        // flat bottom section (chunky D-shape)
        var flatBottom = BABYLON.MeshBuilder.CreateBox('interiorWheelFlat', { width: 0.185, height: 0.052, depth: 0.042 }, scene);
        flatBottom.position.set(0, -0.146, 0);
        flatBottom.material = wheelMat;
        flatBottom.parent = interiorSteeringWheel;
        // thumb grips
        [-1, 1].forEach(function (dir) {
            var grip = BABYLON.MeshBuilder.CreateCylinder('interiorWheelGrip', { height: 0.085, diameter: 0.062, tessellation: 14 }, scene);
            grip.rotation.z = Math.PI / 2;
            grip.position.set(dir * 0.126, 0.046, 0);
            grip.material = wheelMat;
            grip.parent = interiorSteeringWheel;
        });
        // centre hub + cap
        var hub = BABYLON.MeshBuilder.CreateCylinder('interiorWheelHub', { height: 0.04, diameter: 0.105, tessellation: 20 }, scene);
        hub.rotation.x = Math.PI / 2;
        hub.position.z = 0.012;
        hub.material = carbon;
        hub.parent = interiorSteeringWheel;
        var cap = BABYLON.MeshBuilder.CreateCylinder('interiorWheelCap', { height: 0.012, diameter: 0.062, tessellation: 20 }, scene);
        cap.rotation.x = Math.PI / 2;
        cap.position.z = 0.034;
        cap.material = aluminium;
        cap.parent = interiorSteeringWheel;
        // three alloy spokes (9, 3 and 6 o'clock)
        [-1, 1].forEach(function (dir) {
            var spoke = BABYLON.MeshBuilder.CreateBox('interiorSpoke', { width: 0.115, height: 0.024, depth: 0.022 }, scene);
            spoke.position.set(dir * 0.082, 0.004, 0.008);
            spoke.rotation.z = dir * 0.12;
            spoke.material = aluminium;
            spoke.parent = interiorSteeringWheel;
            // spoke inlay strip
            var inlay = BABYLON.MeshBuilder.CreateBox('interiorSpokeInlay', { width: 0.09, height: 0.008, depth: 0.026 }, scene);
            inlay.position.set(dir * 0.082, 0.004, 0.008);
            inlay.rotation.z = dir * 0.12;
            inlay.material = carbon;
            inlay.parent = interiorSteeringWheel;
        });
        var lowerSpoke = BABYLON.MeshBuilder.CreateBox('interiorSpokeLow', { width: 0.03, height: 0.09, depth: 0.02 }, scene);
        lowerSpoke.position.set(0, -0.09, 0.008);
        lowerSpoke.material = aluminium;
        lowerSpoke.parent = interiorSteeringWheel;
        // shift paddles behind the rim
        [-1, 1].forEach(function (dir) {
            var paddle = BABYLON.MeshBuilder.CreateBox('interiorPaddle', { width: 0.055, height: 0.012, depth: 0.075 }, scene);
            paddle.position.set(dir * 0.125, 0.005, -0.035);
            paddle.material = aluminium;
            paddle.parent = interiorSteeringWheel;
        });
        // stitching ring + 12 o'clock marker
        var stitchRing = BABYLON.MeshBuilder.CreateTorus('interiorWheelStitch', { diameter: 0.285, thickness: 0.004, tessellation: 32 }, scene);
        stitchRing.rotation.x = Math.PI / 2;
        stitchRing.material = stitchRingMat;
        stitchRing.parent = interiorSteeringWheel;
        var wheelMarker = BABYLON.MeshBuilder.CreateBox('interiorWheelMarker', { width: 0.046, height: 0.014, depth: 0.02 }, scene);
        wheelMarker.position.set(0, 0.152, 0.006);
        wheelMarker.material = trimMat;
        wheelMarker.parent = interiorSteeringWheel;

        // ---- Cockpit detail pass: seats, door cards, vents, pedals, shifter ----
        var seatMat = new BABYLON.PBRMaterial('interiorSeat', scene);
        seatMat.albedoColor = new BABYLON.Color3(0.19, 0.175, 0.16);
        seatMat.metallic = 0.03;
        seatMat.roughness = 0.86;
        var stitch = new BABYLON.StandardMaterial('interiorStitch', scene);
        stitch.diffuseColor = new BABYLON.Color3(0.85, 0.78, 0.62);
        stitch.emissiveColor = new BABYLON.Color3(0.18, 0.16, 0.12);
        var rubber = new BABYLON.PBRMaterial('interiorRubber', scene);
        rubber.albedoColor = new BABYLON.Color3(0.09, 0.092, 0.1);
        rubber.metallic = 0.05;
        rubber.roughness = 0.9;

        // Driver + passenger seats (we sit in the driver's one)
        function seat(px, pz, flip) {
            box('seatBase', 0.46, 0.1, 0.5, px, 0.09, pz, seatMat);
            var back = box('seatBack', 0.46, 0.62, 0.1, px, 0.40, pz - 0.28, seatMat);
            back.rotation.x = flip ? -0.13 : -0.13;
            box('seatBolsterL', 0.08, 0.5, 0.14, px - 0.2, 0.36, pz - 0.26, seatMat);
            box('seatBolsterR', 0.08, 0.5, 0.14, px + 0.2, 0.36, pz - 0.26, seatMat);
            box('seatHead', 0.24, 0.14, 0.1, px, 0.78, pz - 0.3, seatMat);
            box('seatStitch', 0.02, 0.5, 0.02, px, 0.38, pz - 0.22, stitch);
        }
        seat(-0.34, -0.18, false);
        seat(0.38, -0.18, false);

        // Door cards with handles + window switches
        box('doorCardL', 0.03, 0.30, 0.84, -0.955, 0.30, -0.12, seatMat);
        box('doorCardR', 0.03, 0.30, 0.84, 0.955, 0.30, -0.12, seatMat);
        box('doorHandleL', 0.05, 0.035, 0.16, -0.92, 0.42, 0.18, aluminium);
        box('doorHandleR', 0.05, 0.035, 0.16, 0.92, 0.42, 0.18, aluminium);
        box('doorArmL', 0.12, 0.05, 0.42, -0.9, 0.30, 0.02, leather);
        box('doorArmR', 0.12, 0.05, 0.42, 0.9, 0.30, 0.02, leather);

        // Air vents either side of the dash + center vents
        var ventMat = new BABYLON.StandardMaterial('interiorVent', scene);
        ventMat.diffuseColor = new BABYLON.Color3(0.02, 0.02, 0.022);
        box('ventL', 0.14, 0.07, 0.03, -0.62, 0.28, 0.72, ventMat);
        box('ventR', 0.14, 0.07, 0.03, 0.62, 0.28, 0.72, ventMat);
        box('ventC1', 0.12, 0.06, 0.03, 0.06, 0.30, 0.66, ventMat);
        box('ventC2', 0.12, 0.06, 0.03, 0.22, 0.30, 0.66, ventMat);
        box('ventTrimC', 0.34, 0.015, 0.035, 0.14, 0.26, 0.66, aluminium);

        // Pedals + footwell
        box('pedalBrake', 0.10, 0.16, 0.03, -0.22, 0.02, 1.02, rubber);
        box('pedalThrottle', 0.07, 0.20, 0.03, -0.06, 0.0, 1.02, aluminium);
        box('footwell', 1.1, 0.03, 0.5, -0.1, -0.02, 0.95, rubber);

        // Center console with shifter and handbrake
        box('consoleTop', 0.26, 0.02, 0.5, 0.16, 0.215, 0.26, carbon);
        var shifter = BABYLON.MeshBuilder.CreateCylinder('shifterStick', { height: 0.14, diameter: 0.028, tessellation: 10 }, scene);
        shifter.position.set(0.16, 0.28, 0.24);
        shifter.material = aluminium;
        shifter.parent = interiorRoot;
        var knob = BABYLON.MeshBuilder.CreateSphere('shifterKnob', { diameter: 0.07, segments: 10 }, scene);
        knob.position.set(0.16, 0.36, 0.24);
        knob.material = rubber;
        knob.parent = interiorRoot;
        box('handbrake', 0.05, 0.04, 0.24, 0.16, 0.235, 0.02, aluminium);

        // Rear-view mirror stem + sun visors
        box('mirrorStem', 0.05, 0.12, 0.03, 0, 0.90, 0.94, carbon);
        box('visorL', 0.34, 0.02, 0.22, -0.36, 0.92, 0.72, leather);
        box('visorR', 0.34, 0.02, 0.22, 0.36, 0.92, 0.72, leather);

        interiorLight = new BABYLON.PointLight('interiorLight', new BABYLON.Vector3(-0.2, 0.72, 0.30), scene);
        interiorLight.parent = carRoot;
        interiorLight.intensity = 2.2;
        interiorLight.range = 7.5;
        interiorLight.diffuse = new BABYLON.Color3(0.86, 0.9, 1.0);
        interiorLight.setEnabled(false);
        // Soft warm fill from the dashboard so the cabin never reads as a dark void.
        interiorFill = new BABYLON.PointLight('interiorFill', new BABYLON.Vector3(0.15, 0.42, 0.95), scene);
        interiorFill.parent = carRoot;
        interiorFill.intensity = 1.1;
        interiorFill.range = 4.2;
        interiorFill.diffuse = new BABYLON.Color3(1.0, 0.86, 0.66);
        interiorFill.setEnabled(false);
        updateInteriorScreens(0, '1', 850);
    }

    function updateInteriorScreens(speed, gear, rpm) {
        if (!interiorScreenTex) return;
        try {
            var ctx = interiorScreenTex.getContext();
            var S = 1024, cx = S / 2, cy = S / 2 + 36, R = 352;
            var a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;   // 270° sweep
            var norm = clamp(rpm / 8000, 0, 1);
            ctx.clearRect(0, 0, S, S);
            // face
            var face = ctx.createRadialGradient(cx, cy - 40, 30, cx, cy, R + 30);
            face.addColorStop(0, '#1b232b');
            face.addColorStop(.65, '#0b1016');
            face.addColorStop(1, '#04070a');
            ctx.beginPath(); ctx.arc(cx, cy, R + 26, 0, Math.PI * 2); ctx.fillStyle = face; ctx.fill();
            ctx.lineWidth = 20; ctx.strokeStyle = 'rgba(150,180,200,.35)';
            ctx.beginPath(); ctx.arc(cx, cy, R + 20, 0, Math.PI * 2); ctx.stroke();
            // red zone 9-10
            ctx.beginPath(); ctx.arc(cx, cy, R - 6, a0 + (a1 - a0) * (8 / 9), a1);
            ctx.lineWidth = 36; ctx.strokeStyle = 'rgba(255,60,60,.85)'; ctx.stroke();
            // ticks + numbers 1..10
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            for (var i = 0; i < 10; i++) {
                var t = i / 9, ang = a0 + (a1 - a0) * t;
                var cos = Math.cos(ang), sin = Math.sin(ang);
                ctx.beginPath();
                ctx.moveTo(cx + cos * (R - 2), cy + sin * (R - 2));
                ctx.lineTo(cx + cos * (R - 22), cy + sin * (R - 22));
                ctx.lineWidth = 10;
                ctx.strokeStyle = i >= 8 ? '#ff5b5b' : 'rgba(235,248,255,.9)';
                ctx.stroke();
                ctx.font = '900 56px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
                ctx.fillStyle = i >= 8 ? '#ff6b6b' : '#eafaff';
                ctx.fillText(String(i + 1), cx + cos * (R - 46), cy + sin * (R - 46));
                if (i < 9) {
                    var mid = a0 + (a1 - a0) * ((i + 0.5) / 9);
                    ctx.beginPath();
                    ctx.moveTo(cx + Math.cos(mid) * (R - 8), cy + Math.sin(mid) * (R - 8));
                    ctx.lineTo(cx + Math.cos(mid) * (R - 16), cy + Math.sin(mid) * (R - 16));
                    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(200,225,240,.45)'; ctx.stroke();
                }
            }
            // RPM ×1000 caption
            ctx.fillStyle = 'rgba(143,216,255,.75)';
            ctx.font = '900 32px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
            ctx.fillText('RPM ×1000', cx, cy + 126);
            // needle
            var nang = a0 + (a1 - a0) * norm;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(nang);
            ctx.beginPath();
            ctx.moveTo(-26, 0); ctx.lineTo(R - 60, -14); ctx.lineTo(R - 60, 14); ctx.closePath();
            ctx.fillStyle = '#ff3b30'; ctx.shadowColor = 'rgba(255,60,48,.8)'; ctx.shadowBlur = 18; ctx.fill();
            ctx.restore();
            ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fillStyle = '#12171d'; ctx.fill();
            ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(180,205,225,.5)'; ctx.stroke();
            // gear big centre
            ctx.fillStyle = '#ffffff';
            ctx.font = '900 168px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
            ctx.fillText(String(gear), cx, cy + 232);
            ctx.fillStyle = 'rgba(143,216,255,.7)';
            ctx.font = '900 30px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
            ctx.fillText('GEAR', cx, cy + 296);
            // speed + unit at the top
            ctx.fillStyle = '#f4f8fb';
            ctx.font = '900 120px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
            ctx.fillText(String(speed), cx, cy - 226);
            ctx.fillStyle = '#8fd8ff';
            ctx.font = '900 44px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
            ctx.fillText(unit === 'kmh' ? 'KM/H' : 'MPH', cx, cy - 144);
            interiorScreenTex.update(false);
            // centre infotainment screen stays as-is
            if (centerScreenTex) {
                var c2 = centerScreenTex.getContext();
                c2.fillStyle = '#050d16'; c2.fillRect(0, 0, 320, 160);
                c2.fillStyle = '#5fe7ff'; c2.font = '900 20px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
                c2.textAlign = 'left'; c2.fillText('REDLINE GT', 18, 36);
                c2.fillStyle = 'rgba(143,216,255,0.62)'; c2.font = '800 12px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
                c2.fillText('CITY NAVIGATION · ONLINE', 20, 68);
                c2.fillStyle = 'rgba(255,255,255,0.10)'; c2.fillRect(20, 88, 280, 2);
                c2.fillStyle = '#ffcf4d'; c2.fillRect(20, 108, 96 + (rpm / 8000) * 160, 7);
                c2.fillStyle = 'rgba(234,250,255,0.72)'; c2.font = '700 11px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
                c2.fillText('TRACTION  ON      SPORT  ON      ASSIST  ON', 20, 140);
                centerScreenTex.update(false);
            }
        } catch (e) {}
    }

    function applyViewMode() {
        var showExterior = !!garage || cameraMode === 1;
        var hudGauges = document.getElementById('g3dGauges');
        if (hudGauges) hudGauges.style.display = '';
        if (aircraftRoot) {
            // The aircraft has no modelled cabin, so it is always seen from
            // outside — the "cockpit" view would look straight into the
            // inside of the fuselage.
            aircraftRoot.setEnabled(true);
            if (interiorRoot) interiorRoot.setEnabled(false);
            if (interiorLight) interiorLight.setEnabled(false);
            if (interiorFill) interiorFill.setEnabled(false);
            if (interiorGaugeLight) interiorGaugeLight.setEnabled(false);
            return;
        }
        if (realCarRoot) realCarRoot.setEnabled(showExterior);
        else {
            carVisuals.forEach(function (m) { m.setEnabled(showExterior); });
            wheelPivots.forEach(function (wp) { wp.node.setEnabled(showExterior); });
        }
        if (interiorRoot) interiorRoot.setEnabled(!showExterior);
        if (interiorLight) interiorLight.setEnabled(!showExterior);
        if (interiorFill) interiorFill.setEnabled(!showExterior);
        if (interiorGaugeLight) interiorGaugeLight.setEnabled(!showExterior);
    }

    function createVhs() {
        if (engineIsWebGPU) return; // custom GLSL PostProcess is WebGL-only
        if (!BABYLON.Effect.ShadersStore['lessfunVhsFragmentShader']) {
            BABYLON.Effect.ShadersStore['lessfunVhsFragmentShader'] =
                'precision highp float;' +
                'varying vec2 vUV;' +
                'uniform sampler2D textureSampler;' +
                'uniform float time;' +
                'uniform float strength;' +
                'void main(void){' +
                '  vec2 uv = vUV;' +
                '  uv.x += sin(uv.y * 92.0 + time * 4.5) * 0.00075 * strength;' +
                '  float band = smoothstep(0.0, 0.018, abs(fract(uv.y * 0.35 - time * 0.055) - 0.5));' +
                '  uv.x += (1.0 - band) * 0.0015 * strength;' +
                '  float ca = 0.0014 * strength;' +
                '  float r = texture2D(textureSampler, clamp(uv + vec2(ca, 0.0), 0.0, 1.0)).r;' +
                '  float g = texture2D(textureSampler, uv).g;' +
                '  float b = texture2D(textureSampler, clamp(uv - vec2(ca, 0.0), 0.0, 1.0)).b;' +
                '  vec3 col = vec3(r, g, b);' +
                '  float scan = 0.5 + 0.5 * sin(uv.y * 1200.0);' +
                '  col *= 0.94 + scan * 0.06;' +
                '  float noise = fract(sin(dot(uv * vec2(1.0, 0.73) + time, vec2(12.9898, 78.233))) * 43758.5453);' +
                '  col += (noise - 0.5) * 0.045 * strength;' +
                '  float vig = smoothstep(0.92, 0.28, length((vUV - 0.5) * vec2(1.0, 1.08)));' +
                '  col *= mix(0.72, 1.0, vig);' +
                '  gl_FragColor = vec4(col, 1.0);' +
                '}';
        }
        vhsPost = new BABYLON.PostProcess('lessfunVhs', 'lessfunVhs', ['time', 'strength'], null, 1.0, camera, BABYLON.Texture.BILINEAR_SAMPLINGMODE, engine, false);
        vhsPost.onApply = function (effect) {
            effect.setFloat('time', performance.now() * 0.001);
            effect.setFloat('strength', qualityVhs);
        };
    }

    /* WebGPU first (Babylon WebGPUEngine — Metal on macOS), WebGL fallback. */
    async function createEngine() {
        var opts = {
            preserveDrawingBuffer: true,
            stencil: true,
            powerPreference: 'high-performance',
            doNotHandleContextLost: false
        };
        if (global.navigator && global.navigator.gpu && BABYLON.WebGPUEngine) {
            var gpuEngine = null;
            try {
                gpuEngine = new BABYLON.WebGPUEngine(canvas, opts);
                await gpuEngine.initAsync();
                engineIsWebGPU = true;
                return gpuEngine;
            } catch (e) {
                try { if (gpuEngine) gpuEngine.dispose(); } catch (e2) {}
            }
        }
        engineIsWebGPU = false;
        return new BABYLON.Engine(canvas, true, opts, false);
    }

    async function createScene() {
        engine = await createEngine();
        engine.setHardwareScalingLevel(isLowPower() ? 1.15 : 1);

        scene = new BABYLON.Scene(engine);
        scene.useRightHandedSystem = true;
        scene.autoClear = true;
        scene.skipPointerMovePicking = true;
        scene.imageProcessingConfiguration.toneMappingEnabled = true;
        scene.imageProcessingConfiguration.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
        scene.imageProcessingConfiguration.exposure = 1.36;
        scene.imageProcessingConfiguration.contrast = 1.10;

        camera = new BABYLON.FreeCamera('chaseCamera', new BABYLON.Vector3(0, 4.2, -11), scene);
        camera.minZ = 0.1;
        camera.maxZ = 3200;
        camera.fov = 1.03;
        camera.inertia = 0;

        createEnvironment();
        createContactShadow();
        createCar();
        headlightsOn = true;
        headlights.forEach(function (light) { light.setEnabled(true); light.intensity = 6.2; });
        createInterior();
        createExhaustSmoke();
        createDriftSmoke();
        createImpactFx();
        loadRealCarModel();

        // Subtle cinematic pass: ACES, bloom, FXAA. Skip bloom on low-power GPUs.
        try {
            var pipeline = new BABYLON.DefaultRenderingPipeline('racerPipeline', true, scene, [camera]);
            pipeline.fxaaEnabled = true;
            pipeline.bloomEnabled = true;
            pipeline.bloomThreshold = 0.52;
            pipeline.bloomWeight = 0.58;
            pipeline.bloomKernel = isLowPower() ? 24 : 64;
            pipeline.imageProcessingEnabled = true;
            pipeline.sharpenEnabled = !isLowPower();
            pipeline.sharpen.edgeAmount = 0.22;
            pipeline.sharpen.colorAmount = 0.18;
            pipeline.vignetteEnabled = !isLowPower();
            pipeline.vignetteWeight = 1.8;
            pipeline.vignetteStretch = 0.20;
            pipeline.vignetteColor = new BABYLON.Color4(0.015, 0.02, 0.045, 0.0);
            postPipeline = pipeline;
        } catch (e) {}

        try {
            glowLayer = new BABYLON.GlowLayer('racerGlow', scene, { mainTextureRatio: isLowPower() ? 0.35 : 0.5 });
            glowLayer.intensity = 0.72;
        } catch (e) {}
        createAsLaneLines();
        createMotionBlur();
        createVhs();
        applyQuality();
        camPos = new BABYLON.Vector3(0, 4.2, -11);
        camTarget = new BABYLON.Vector3(0, 1.0, 4);
        resetCamera(true);
    }

    /* --------------------------------------------------------------------
       Physics
       -------------------------------------------------------------------- */

    function createPhysics() {
        world = new rapier.World({ x: 0, y: -9.81, z: 0 });
        world.timestep = 1 / 60;

        // The ground collider spans the whole land, so the car can drive off
        // the strip when the guardrails are not there to stop it. On the
        // infinite runway it follows the recycled strip instead.
        var groundHalf = FEATURES.guardrails ? 600 : 1000;
        if (FEATURES.infinite) {
            infGroundBody = world.createRigidBody(rapier.RigidBodyDesc.fixed()
                .setTranslation(0, -0.5, infChunkStart + INF_CHUNK / 2));
            infGroundCollider = world.createCollider(
                rapier.ColliderDesc.cuboid(groundHalf, 0.5, INF_CHUNK / 2).setFriction(1.0),
                infGroundBody);
        } else {
            var ground = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(0, -0.5, ROAD_LENGTH / 2));
            world.createCollider(rapier.ColliderDesc.cuboid(groundHalf, 0.5, ROAD_LENGTH / 2).setFriction(1.0), ground);
        }

        var cityGround = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(CITY_X, -0.5, CITY_Z));
        world.createCollider(rapier.ColliderDesc.cuboid(230, 0.5, 230).setFriction(1.0), cityGround);
        cityBuildings.forEach(function (b) {
            var body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(b.x, b.h / 2, b.z));
            world.createCollider(rapier.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2), body);
        });

        // Guardrail collision: invisible fixed cuboids chained along the curved
        // highway, matching the visible rail ribbons (visual rails sit at
        // highwayCurveX(z) ± (ROAD_WIDTH/2 + 0.5)). Chords are yaw-aligned so the
        // curve stays smooth. Rails span y 0.02–0.86, so jumps still clear them.
        if (FEATURES.guardrails && !FEATURES.infinite) {
            var railSteps = 400;
            [-1, 1].forEach(function (side) {
                for (var ri = 0; ri < railSteps; ri++) {
                    var z0 = (ri / railSteps) * ROAD_LENGTH;
                    var z1 = ((ri + 1) / railSteps) * ROAD_LENGTH;
                    var x0 = highwayCurveX(z0) + side * (ROAD_WIDTH / 2 + 0.5);
                    var x1 = highwayCurveX(z1) + side * (ROAD_WIDTH / 2 + 0.5);
                    var mx = (x0 + x1) / 2;
                    var mz = (z0 + z1) / 2;
                    var yaw = Math.atan2(x1 - x0, z1 - z0);
                    var segLen = Math.hypot(x1 - x0, z1 - z0);
                    var railBody = world.createRigidBody(rapier.RigidBodyDesc.fixed()
                        .setTranslation(mx, 0.45, mz)
                        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
                    world.createCollider(rapier.ColliderDesc.cuboid(0.22, 0.5, segLen / 2 + 0.1), railBody);
                }
            });
        }

        chassis = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
            .setTranslation(0, 0.92, spawnZ)
            .setLinearDamping(0.035)
            /* The aircraft's own wheels are modelled down at y = 0 and its
               ray-cast wheels are tiny, so it rides on a very short
               suspension. Without extra angular damping it hops about
               at speed. The car keeps its own damping, so its handling
               is unchanged. */
            .setAngularDamping(FEATURES.aircraft ? 2.0 : 0.92)
            .setCanSleep(false)
            .setCcdEnabled(true));
        /* The chassis rests on the ground at its collider's half-height.
           The car keeps its own collider so its driving feel is unchanged.
           The aircraft's collider is thin, so carRoot settles near y = 0
           and the aircraft's own wheels — which are modelled down at
           y = 0 — rest on the tarmac. */
        var chassisHalfHeight = FEATURES.aircraft ? 0.02 : 0.29;
        /* The aircraft weighs four times as much as the car. A heavy
           machine pulls up far more gently, so the same thrust gives it
           a much slower acceleration — which is what a real airliner
           feels like on the roll. */
        var chassisMass = FEATURES.aircraft ? 980 * AIRCRAFT_MASS_MULTIPLIER : 980;
        world.createCollider(rapier.ColliderDesc.cuboid(0.91, chassisHalfHeight, 2.10).setMass(chassisMass).setFriction(0.7), chassis);

        vehicle = world.createVehicleController(chassis);
        var defs = [
            { name: 'FL', x: -0.93, z: 1.36, front: true },
            { name: 'FR', x: 0.93, z: 1.36, front: true },
            { name: 'RL', x: -0.97, z: -1.38, front: false },
            { name: 'RR', x: 0.97, z: -1.38, front: false }
        ];
        /* The aircraft's chassis rides low, so its ray-cast wheels sit
           lower too — otherwise they would push the chassis back up and
           the aircraft's own wheels would hang in the air. */
        var wheelY = FEATURES.aircraft ? -0.02 : -0.16;
        var wheelRadius = FEATURES.aircraft ? 0.02 : 0.34;
        /* The suspension's rest length is how far the chassis hangs above
           the wheels. The aircraft's own wheels are modelled down at
           y = 0, so its suspension has to be short for them to rest on
           the tarmac. */
        var suspensionRest = FEATURES.aircraft ? 0.02 : 0.35;
        for (var i = 0; i < defs.length; i++) {
            var d = defs[i];
            vehicle.addWheel(
                { x: d.x, y: wheelY, z: d.z },
                { x: 0, y: -1, z: 0 },
                { x: -1, y: 0, z: 0 },
                wheelRadius,
                suspensionRest
            );
            vehicle.setWheelMaxSuspensionTravel(i, 0.26);
            vehicle.setWheelSuspensionStiffness(i, 34);
            vehicle.setWheelSuspensionCompression(i, 2.3);
            vehicle.setWheelSuspensionRelaxation(i, 1.7);
            vehicle.setWheelMaxSuspensionForce(i, 26000);
            vehicle.setWheelFrictionSlip(i, 3.25);
            vehicle.setWheelSideFrictionStiffness(i, 1.0);
        }
        ready = true;
        gaugeBoot = 0.95;
        if (!readyAnnounced && opts && typeof opts.onReady === 'function') {
            readyAnnounced = true;
            try { opts.onReady(); } catch (e) {}
        }
        Object.keys(remoteRacers).forEach(function (id) { createRemoteBody(remoteRacers[id]); });
        worldMode = 'highway';
        setWorldMode('highway');
        syncCarVisual(0);
        resetRunWorld();
    }

    function applyPendingGear() {
        if (pendingGear !== null) {
            currentGear = FEATURES.gearbox ? pendingGear : 'D';
            gearLabel = currentGear === 'D' ? '1' : currentGear;
            if (currentGear === 'D') gearIndex = 1;
            else revLevel = 0;
            pendingGear = null;
            pendingGearIndex = null;
            playGearSound();
        } else if (pendingGearIndex !== null) {
            gearIndex = clamp(pendingGearIndex, 1, FEATURES.gearbox ? 8 : 1);
            gearLabel = String(gearIndex);
            pendingGearIndex = null;
            playGearSound();
        }
    }

    // Engine force for the current gear. Kept in its own function so the
    // autopilot can recompute it once it has decided whether to press the
    // throttle — the engine force is otherwise calculated before the
    // autosteer block runs, which is too early for FSD to influence it.
    function computeEngineForce(on, forwardSpeed, gearPull) {
        if (!on) return 0;
        /* The aircraft's throttle is a lever, so the thrust is scaled by
           where the lever sits. The car's throttle is a pedal: on is on. */
        var lever = throttleLever ? throttleLevel : 1;
        if (lever <= 0) return 0;
        var boosting = input.nitro && nitro > 0 && on;
        var maxSpeed = boosting ? driveMaxSpeed * 1.30 : driveMaxSpeed;
        if (forwardSpeed >= maxSpeed) return 0;
        /* The thrust tapers off towards the top speed. The car's tapers
           off sharply, which stops it from feeling draggy. The aircraft
           taps off gently instead, so it keeps accelerating right up to
           three times the car's speed — its engines are far stronger. */
        var falloffK = FEATURES.aircraft ? AIRCRAFT_FALLOFF : 0.88;
        var falloff = 1 - (forwardSpeed / maxSpeed) * falloffK;
        // The aircraft has much bigger engines, so it gets far more thrust.
        var thrust = FEATURES.aircraft ? AIRCRAFT_THRUST_MULTIPLIER : 1;
        var force = 8400 * driveAccel * gearPull * falloff * thrust * lever;
        if (boosting) force += 6400 * driveAccel * thrust * lever;
        return force;
    }

    // The speed the car can actually sustain at full throttle. The engine
    // force falls off linearly and reaches zero at driveMaxSpeed, so the
    // drivetrain tops out a little below that in practice.
    function fsdPracticalTopSpeed() {
        return driveMaxSpeed * 0.93;
    }

    // The speed the autopilot wants to go right now, in the game's internal
    // speed units. This is the same target the autosteer steers against. It
    // runs before the drivetrain is resolved so the autopilot's throttle
    // decision reaches the engine, the anti-wheelie trim and the damage trim
    // in the right order.
    function fsdWantedSpeed(forwardSpeed) {
        var wanted = fsdPracticalTopSpeed();
        var pos = chassis ? chassis.translation() : null;
        if (pos) {
            // Slow for the car in front in the lane we are holding.
            var laneX = highwayCurveX(pos.z) + laneCenters[autoLane];
            var nearest = 0, best = 1e9;
            for (var k = 0; k < traffic.length; k++) {
                var c = traffic[k];
                if (!c || !c.root || !c.root.isEnabled()) continue;
                if (Math.abs(c.root.position.x - laneX) > 2.6) continue;
                var dzc = c.root.position.z - pos.z;
                if (dzc > -10 && dzc < 95 && dzc < best) { best = dzc; nearest = dzc; }
            }
            if (nearest > 0) wanted = Math.min(wanted, Math.max(5, nearest / 2.4));
            // Slow for the bend ahead — the tyres have to make the corner.
            var cvA = highwayCurveX(pos.z + 22) - 2 * highwayCurveX(pos.z + 11) + highwayCurveX(pos.z);
            var cvB = highwayCurveX(pos.z + 55) - 2 * highwayCurveX(pos.z + 40) + highwayCurveX(pos.z + 25);
            var curvatureAhead = Math.max(Math.abs(cvA) / (11 * 11), Math.abs(cvB) / (15 * 15));
            var gripForCurve = clamp(1 - tyreHeat * 0.30 - rainIntensity * 0.35, 0.45, 1);
            if (curvatureAhead > 0.00001) {
                var curveSpeed = Math.sqrt((6.2 * gripForCurve) / curvatureAhead);
                wanted = Math.min(wanted, Math.max(11, curveSpeed));
            }
            wanted = Math.min(wanted, fsdPracticalTopSpeed() * (1 - rainIntensity * 0.28));
        }
        // Grip and the road still have the final say on how fast it goes.
        var grip = clamp(1 - tyreHeat * 0.30 - rainIntensity * 0.35, 0.45, 1);
        wanted *= (0.78 + 0.22 * grip);
        wanted = Math.min(wanted, fsdPracticalTopSpeed());
        return wanted;
    }

    function applyControls(dt) {
        var speed = chassis.linvel();
        var forwardSpeed = Math.sqrt(speed.x * speed.x + speed.z * speed.z);
        var engineForce = 0;
        var brakeForce = 0;

        /* The aircraft's throttle lever moves while W or S is held down.
           A single press nudges it, a held key pushes it steadily. */
        if (throttleLever) {
            if (input.throttleKey) {
                throttleLevel = clamp(throttleLevel + THROTTLE_HOLD_RATE * dt, 0, 1);
            } else if (input.brakeKey) {
                throttleLevel = clamp(throttleLevel - THROTTLE_HOLD_RATE * dt, 0, 1);
            }
            input.throttle = throttleLevel > 0;
            input.brake = throttleLevel <= 0;
        }

        var throttle = input.throttle;
        var brake = input.brake;

        if (gearShiftTimer > 0) {
            gearShiftTimer = Math.max(0, gearShiftTimer - dt);
            if (gearShiftTimer <= 0) applyPendingGear();
        }
        var shiftingNow = gearShiftTimer > 0;
        if (shiftingNow) throttle = false;

        // Full FSD: the driver always wins. Grabbing the wheel or the pedals
        // ends autonomy immediately — the autopilot never fights the player
        // for control. This runs before the autopilot's own pedal decision so
        // the hand-back happens on the very same frame.
        if (fsdActive && (input.left || input.right || input.pointerActive ||
            input.throttle || input.brake || input.drift)) {
            fsdActive = false;
            fsdThrottle = false;
            fsdBrake = false;
            fsdTargetSpeed = 0;
            autoSteer = false;
            autoNudge = false;
            autoOverride = 0;
            var fsdChip = document.getElementById('g3dAutoSteer');
            if (fsdChip) fsdChip.classList.remove('is-on');
            showToast('FSD OFF · manual input');
        }

        // ============================================================
        //  Full FSD pedal decision. It runs before the drivetrain is
        //  resolved so the autopilot's throttle reaches the engine,
        //  the anti-wheelie trim and the damage trim in the right
        //  order.
        // ============================================================
        fsdThrottle = false;
        fsdBrake = false;
        if (fsdActive && FEATURES.fsd && currentGear === 'D' && !garage && !runOver && !shiftingNow) {
            // The driver always wins. Any pedal input hands control back.
            if (input.throttle || input.brake) {
                fsdThrottle = input.throttle;
                fsdBrake = input.brake;
            } else {
                // Prefer the autosteer's traffic-aware target — it knows about
                // the car in front, the bend ahead, the grip and the barriers.
                // Fall back to the standalone estimate before the first frame
                // has produced one. The autopilot asks for 150% of it and lets
                // the road pull it back down to something survivable.
                var base = asTargetSpeed > 0 ? asTargetSpeed : fsdWantedSpeed(forwardSpeed);
                var fsdWant = base * FSD_SPEED_MULT;
                fsdTargetSpeed = fsdWant;
                var fsdErr = fsdWant - forwardSpeed;
                if (fsdErr > 0.5) {
                    // Under the target — ease onto the throttle.
                    throttle = true;
                    brake = false;
                    fsdThrottle = true;
                } else if (fsdErr < -0.8) {
                    // Over the target — lift off and brake.
                    throttle = false;
                    brake = true;
                    fsdBrake = true;
                }
                // On target — coast (throttle and brake both stay off).
            }
        } else if (!fsdActive) {
            fsdTargetSpeed = 0;
        }

        if (isSanta) {
            if (flyTime > 0) {
                flyTime = Math.max(0, flyTime - dt);
                chassis.setGravityScale(0.06, true);
                var fv = chassis.linvel();
                chassis.setLinvel({ x: fv.x, y: Math.max(fv.y, 1.4), z: fv.z }, true);
                if (flyTime <= 0) {
                    flyCooldown = 5;
                    chassis.setGravityScale(1, true);
                    showToast('SANTA LANDED · FLY CD 5s');
                }
            } else {
                if (flyCooldown > 0) flyCooldown = Math.max(0, flyCooldown - dt);
                chassis.setGravityScale(1, true);
            }
        }

        if (garage || runOver) {
            absActive = false;
            revLevel = Math.max(0, revLevel - dt * 2.5);
            vehicle.setWheelSteering(0, 0);
            vehicle.setWheelSteering(1, 0);
            for (var g = 0; g < 4; g++) {
                vehicle.setWheelEngineForce(g, 0);
                vehicle.setWheelBrake(g, runOver ? 60 : 30);
            }
            return;
        }

        if (currentGear === 'N') {
            revLevel += (throttle ? 1 : -1) * dt * (throttle ? 2.9 : 2.1);
            revLevel = clamp(revLevel, 0, 1);
        } else if (currentGear === 'P') {
            // Park: no revving, no movement — hold the brakes.
            revLevel = Math.max(0, revLevel - dt * 3.2);
            brakeForce = 58;
        } else if (currentGear === 'R') {
            revLevel += (throttle ? 1 : -1) * dt * (throttle ? 2.4 : 2.0);
            revLevel = clamp(revLevel, 0, 1);
            if (throttle) engineForce = -1450 * driveAccel;
            if (brake) brakeForce = 38;
        } else {
            if (FEATURES.gearbox && !shiftingNow && pendingGearIndex === null && pendingGear === null) {
                var nextAutoGear = gearIndex;
                while (nextAutoGear < 8 && forwardSpeed > driveMaxSpeed * GEAR_TOPS[nextAutoGear - 1] * 0.96) nextAutoGear++;
                while (nextAutoGear > 1 && forwardSpeed < driveMaxSpeed * GEAR_TOPS[nextAutoGear - 2] * 0.68) nextAutoGear--;
                if (nextAutoGear > gearIndex + 1) nextAutoGear = gearIndex + 1;
                else if (nextAutoGear < gearIndex - 1) nextAutoGear = gearIndex - 1;
                if (nextAutoGear !== gearIndex) {
                    pendingGearIndex = nextAutoGear;
                    gearShiftTimer = 0.20;
                    playGearSound();
                }
            }
            gearLabel = FEATURES.gearbox ? String(gearIndex) : '1';
            var gearPull = FEATURES.gearbox ? 1.15 - (gearIndex - 1) * 0.05 : 1.0;
            engineForce = computeEngineForce(throttle, forwardSpeed, gearPull);
            var boosting = input.nitro && nitro > 0 && throttle;
            if (boosting) nitro = Math.max(0, nitro - dt * 26);
            else nitro = Math.min(100, nitro + dt * 7.5);
            revLevel = clamp(0.10 + Math.min(1, forwardSpeed / Math.max(1, driveMaxSpeed * GEAR_TOPS[gearIndex - 1])) * 0.82 + (throttle ? 0.08 : 0), 0, 1);
            if (brake) brakeForce = 56;
        }

        // Anti-wheelie pitch control: the rear-drive launch is strong enough
        // to lift the nose, so add a small stabilising torque and trim torque
        // while the front is still lifting.
        //
        // The aircraft does not need it. Its attitude is commanded by the
        // mouse, so the anti-wheelie would fight the pilot's own hand and
        // hold the nose down through the take-off.
        var qNow = chassis.rotation();
        var forwardLift = 2 * (qNow.y * qNow.z - qNow.x * qNow.w);
        var carY = chassis.translation().y;
        if (!FEATURES.aircraft && forwardLift > 0.025 && carY < 1.6) {
            var antiWheelie = clamp((forwardLift - 0.025) * 3.6, 0, 1);
            engineForce *= 1 - antiWheelie * 0.72;
            /* The stabilising torque has to scale with the machine's
               weight, or a four-times-heavier aircraft would be flipped
               over by a torque meant for a car. */
            var weightScale = FEATURES.aircraft ? AIRCRAFT_MASS_MULTIPLIER : 1;
            chassis.applyTorqueImpulse({ x: 42000 * weightScale * antiWheelie * dt, y: 0, z: 0 }, true);
            var frontPoint = chassis.translation();
            chassis.applyImpulseAtPoint(
                { x: 0, y: -1900 * weightScale * antiWheelie * dt, z: 0 },
                { x: frontPoint.x, y: frontPoint.y + 0.05, z: frontPoint.z + 1.35 },
                true
            );
            var angNow = chassis.angvel();
            // Nose-up rotation is positive around X. Stop the chassis from
            // building a big wheelie while still allowing suspension pitch.
            if (angNow.x > 0.30) chassis.setAngvel({ x: 0.30, y: angNow.y, z: angNow.z }, true);
        }

        absActive = false;
        if (brake && currentGear === 'D' && forwardSpeed > 8) {
            absActive = true;
            brakeForce = 30 + Math.abs(Math.sin(performance.now() * 0.043)) * 14;
        }

        if (engineRpm > 7100 && currentGear === 'D') {
            // The aircraft has no gearbox to wear out — its "engine" is a
            // jet, so the redline does not damage it.
            if (!FEATURES.aircraft) transDamage = Math.min(1, transDamage + dt * 0.28);
        }
        engineForce *= (1 - engineDamage * 0.30 - transDamage * 0.15);
        /* The steering is trimmed down as the speed rises so the car
           cannot be flick-spin at 200 mph. The aircraft is three times
           quicker, so its falloff has to be scaled to match or it would
           barely steer at all at its own top speed. */
        var steerSpeedScale = FEATURES.aircraft ? AIRCRAFT_SPEED_MULTIPLIER : 1;
        var steerMax = 0.46 - Math.min(0.36, forwardSpeed / (150 * steerSpeedScale));
        var steerTarget = 0;
        // With autosteer engaged the keys are lane requests only — they never
        // feed steering directly.
        if (!autoSteer) {
            if (input.left) steerTarget += 1;
            if (input.right) steerTarget -= 1;
            if (input.pointerActive) steerTarget += input.pointerSteer * 0.5;
        }
        function computeAutoDesired(pos, speedNow) {
            var dsWanted = driveMaxSpeed;
            var laneX = highwayCurveX(pos.z) + laneCenters[autoLane];
            var nearest = 0, best = 1e9;
            for (var k = 0; k < traffic.length; k++) {
                var c = traffic[k];
                if (!c || !c.root || !c.root.isEnabled()) continue;
                if (Math.abs(c.root.position.x - laneX) > 2.6) continue;
                var dzc = c.root.position.z - pos.z;
                if (dzc > -10 && dzc < 95 && dzc < best) { best = dzc; nearest = dzc; }
            }
            if (nearest > 0) dsWanted = Math.min(dsWanted, Math.max(5, nearest / 2.4));
            // Curvature-based speed: don't ask the tyres for more lateral grip
            // than they have on the bend ahead.
            var cvA = highwayCurveX(pos.z + 22) - 2 * highwayCurveX(pos.z + 11) + highwayCurveX(pos.z);
            var cvB = highwayCurveX(pos.z + 55) - 2 * highwayCurveX(pos.z + 40) + highwayCurveX(pos.z + 25);
            var curvatureAhead = Math.max(Math.abs(cvA) / (11 * 11), Math.abs(cvB) / (15 * 15));
            var gripForCurve = clamp(1 - tyreHeat * 0.30 - rainIntensity * 0.35, 0.45, 1);
            if (curvatureAhead > 0.00001) {
                var curveSpeed = Math.sqrt((6.2 * gripForCurve) / curvatureAhead);
                dsWanted = Math.min(dsWanted, Math.max(11, curveSpeed));
            }
            dsWanted = Math.min(dsWanted, driveMaxSpeed * (1 - rainIntensity * 0.28));
            for (var tp = 0; tp < tollPlazas.length; tp++) {
                var dzToll = tollPlazas[tp].z - pos.z;
                if (dzToll > 6 && dzToll < 95) {
                    var closedBoom = false;
                    for (var tl = 0; tl < tollPlazas[tp].lanes.length; tl++) {
                        var laneT = tollPlazas[tp].lanes[tl];
                        if (!laneT.etc && laneT.anim < 0.5 && Math.abs(pos.x - laneT.x) < 2.4) closedBoom = true;
                    }
                    if (closedBoom) dsWanted = Math.min(dsWanted, Math.max(0, dzToll / 3.2));
                }
            }
            autoDesired = clamp(dsWanted, 0, driveMaxSpeed);
            return autoDesired;
        }

        if (autoSteer && chassis) {
            var posDS = chassis.translation();
            var velDS = chassis.linvel();
            computeAutoDesired(posDS, Math.hypot(velDS.x, velDS.z));
        }
        // ============================================================
        //  Autosteer: pure pursuit + yaw damping + curvature feed-forward,
        //  signal-then-change lane logic, barrier corridor and grip limits.
        // ============================================================
        var asGrip = clamp(1 - tyreHeat * 0.30 - rainIntensity * 0.35, 0.45, 1);
        autoTgrip = asGrip;
        var asPos = chassis ? chassis.translation() : { x: 0, z: 0 };
        var asOffset = asPos.x - highwayCurveX(asPos.z);
        var asEdge = ROAD_WIDTH / 2 - 2.4;
        var asBarrier = Math.abs(asOffset) > asEdge - 2.2;

        function asWrap(a) {
            while (a > Math.PI) a -= Math.PI * 2;
            while (a < -Math.PI) a += Math.PI * 2;
            return a;
        }

        function asLead(lane, from, to) {
            if (!chassis || lane < 0 || lane >= laneCenters.length) return null;
            var laneX = highwayCurveX(asPos.z) + laneCenters[lane];
            var best = null;
            for (var k = 0; k < traffic.length; k++) {
                var c = traffic[k];
                if (!c || !c.root || !c.root.isEnabled()) continue;
                if (Math.abs(c.root.position.x - laneX) > 2.6) continue;
                var dz = c.root.position.z - asPos.z;
                if (dz > from && dz < to && (!best || dz < best.gap)) {
                    best = { gap: dz, speed: c.speed || 0 };
                }
            }
            return best;
        }

        function asLaneSafe(lane) {
            if (lane < 0 || lane >= laneCenters.length) return false;
            var ahead = asLead(lane, 0, 55);
            if (ahead) {
                var closing = Math.max(0, forwardSpeed - ahead.speed);
                if (ahead.gap < 14) return false;
                if (closing > 1 && ahead.gap / closing < 2.2) return false;
            }
            for (var heS = 0; heS < highwayEvents.length; heS++) {
                var evS = highwayEvents[heS];
                var dzS = evS.z - asPos.z;
                if (dzS > 0 && dzS < 55 && Math.abs(evS.off - laneCenters[lane]) < 2.2) return false;
            }
            var behind = asLead(lane, -34, 0);
            if (behind) {
                var dist = -behind.gap;
                var closingB = Math.max(0, behind.speed - forwardSpeed);
                if (dist < 12) return false;
                if (closingB > 1 && dist / closingB < 1.7) return false;
            }
            return true;
        }

        function asSignalTo(target, urgent) {
            if (!autoSteer || autoChanging || autoSignalTimer > 0) return;
            if (target < 0 || target >= laneCenters.length || target === autoLane) return;
            if (!asLaneSafe(target)) { autoBlockedTimer = 0.9; return; }
            autoPendingLane = target;
            autoSignal = target > autoLane ? 1 : -1;
            autoSignalTimer = urgent ? 0.30 : 0.62;
            autoLaneTimer = Math.max(autoLaneTimer, 0.2);
        }

        if (!autoSteer || !FEATURES.autosteer) {
            autoWasOn = false;
            autoCurveSlow = 0;
            autoHands = 0; autoNudge = false; autoOverride = 0; autoRecover = 0;
            autoSignalTimer = 0; autoSignal = 0; autoPendingLane = -1;
            autoChanging = false; autoChangeT = 1;
            autoLeftHold = 0; autoRightHold = 0; autoNextPlan = 0; autoOvertake = false;
            if (!fsdActive) { fsdThrottle = false; fsdBrake = false; fsdTargetSpeed = 0; }
        } else if (chassis) {
            // Any transition into AS, or a fresh AS session, starts the
            // hands-on clock. This keeps the 5 s nudge reliable even if the
            // key handler belongs to an earlier game instance.
            if (!autoWasOn || autoLastSteerAt <= 0) autoLastSteerAt = performance.now();
            // Throttle/brake deliberately do NOT reset this: only steering
            // input proves the driver is holding the wheel. Wall-clock time
            // means the nudge still arrives after 5 s at any frame rate.
            if (input.left || input.right || input.pointerActive || input.throttle || input.brake || input.drift) autoLastSteerAt = performance.now();
            // Full FSD drives the car itself, so there is no wheel to hold and
            // no need to nag the driver about it.
            autoNudge = !fsdActive && autoLastSteerAt > 0 && performance.now() - autoLastSteerAt > 5000 && autoOverride < 0.15 && !input.throttle && !input.brake;
            autoWasOn = true;

            if (input.left) autoLeftHold += dt; else autoLeftHold = 0;
            if (input.right) autoRightHold += dt; else autoRightHold = 0;
            if (autoLeftHold > 0.45 || autoRightHold > 0.45 || input.pointerActive) autoOverride = 1;
            else autoOverride = Math.max(0, autoOverride - dt * 0.7);

            if (autoTapRequest) {
                asSignalTo(autoLane + autoTapRequest, false);
                autoTapRequest = 0;
            }
            autoRecover = Math.max(0, autoRecover - dt);
            autoBlockedTimer = Math.max(0, autoBlockedTimer - dt);
            autoNextPlan = Math.max(0, autoNextPlan - dt);
            autoLaneTimer = Math.max(0, autoLaneTimer - dt);

            // Plan toll routing, overtakes and returns only when settled.
            if (!autoChanging && autoSignalTimer <= 0 && autoLaneTimer <= 0 && autoNextPlan <= 0) {
                var tollHandled = false;
                for (var tpi = 0; tpi < tollPlazas.length && !tollHandled; tpi++) {
                    var plazaAhead = tollPlazas[tpi];
                    var dzPlaza = plazaAhead.z - asPos.z;
                    if (dzPlaza <= 0 || dzPlaza >= 170) continue;
                    var bestOpen = -1, bestOpenDist = 1e9;
                    for (var gli = 0; gli < laneCenters.length; gli++) {
                        var gateX = highwayCurveX(plazaAhead.z) + laneCenters[gli];
                        var gateLane = null;
                        for (var gl = 0; gl < plazaAhead.lanes.length; gl++) {
                            if (Math.abs(plazaAhead.lanes[gl].x - gateX) < 2.2) { gateLane = plazaAhead.lanes[gl]; break; }
                        }
                        if (gateLane && (gateLane.etc || gateLane.anim > 0.55 || gateLane.broken)) {
                            var dGate = Math.abs(laneCenters[gli] - asOffset);
                            if (dGate < bestOpenDist) { bestOpenDist = dGate; bestOpen = gli; }
                        }
                    }
                    if (bestOpen >= 0 && bestOpen !== autoLane) asSignalTo(bestOpen, true);
                    tollHandled = true;
                }

                for (var he = 0; he < highwayEvents.length; he++) {
                    var evA = highwayEvents[he];
                    var dzEv = evA.z - asPos.z;
                    if (dzEv > 12 && dzEv < 95 && Math.abs(evA.off - laneCenters[autoLane]) < 2.0) {
                        var evDirs = [];
                        if (autoLane > 0) evDirs.push(-1);
                        if (autoLane < laneCenters.length - 1) evDirs.push(1);
                        for (var ed = 0; ed < evDirs.length; ed++) {
                            var evLane = autoLane + evDirs[ed];
                            if (asLaneSafe(evLane)) {
                                autoReturnLane = autoLane;
                                autoOvertake = true;
                                asSignalTo(evLane, true);
                                autoNextPlan = 2.5;
                                break;
                            }
                        }
                        break;
                    }
                }

                var leadA = asLead(autoLane, 4, 95);
                if (leadA) {
                    var slowLead = leadA.speed < forwardSpeed - 2.5 && leadA.gap < 78;
                    var stoppedLead = leadA.speed < 1.5 && leadA.gap < 65;
                    if ((slowLead || stoppedLead) && forwardSpeed > 5) {
                        var dirs = [];
                        if (autoLane > 0) dirs.push(-1);
                        if (autoLane < laneCenters.length - 1) dirs.push(1);
                        var bestDir = 0, bestScore = -1;
                        for (var di = 0; di < dirs.length; di++) {
                            var cand = autoLane + dirs[di];
                            if (!asLaneSafe(cand)) continue;
                            var candLead = asLead(cand, 0, 90);
                            var score = candLead ? candLead.gap : 999;
                            if (score > bestScore) { bestScore = score; bestDir = dirs[di]; }
                        }
                        if (bestDir) {
                            autoReturnLane = autoLane;
                            autoOvertake = true;
                            asSignalTo(autoLane + bestDir, !!stoppedLead);
                            autoNextPlan = 2.8;
                        }
                    }
                }

                if (autoOvertake && autoLane !== autoReturnLane && forwardSpeed > 5) {
                    var backDir = autoReturnLane > autoLane ? 1 : -1;
                    var returnLane = autoLane + backDir;
                    if (asLaneSafe(returnLane) && !asLead(autoLane, 0, 55)) {
                        asSignalTo(returnLane, false);
                        autoNextPlan = 3.2;
                    }
                }
                if (autoLane === autoReturnLane) autoOvertake = false;
            }

            // Signal, then commit. The move itself is a smooth S-curve.
            if (autoSignalTimer > 0) {
                autoSignalTimer -= dt;
                if (autoSignalTimer <= 0) {
                    if (autoPendingLane >= 0 && asLaneSafe(autoPendingLane)) {
                        autoChanging = true;
                        autoChangeFrom = autoOffset;
                        autoChangeTo = laneCenters[autoPendingLane];
                        autoChangeT = 0;
                        autoChangeDur = clamp(1.5 + Math.abs(autoChangeTo - autoChangeFrom) / 2.6 + forwardSpeed / 95, 1.5, 4.4);
                        autoLane = autoPendingLane;
                        autoLaneTimer = 1.0;
                    } else {
                        autoBlockedTimer = 1.1;
                    }
                    autoPendingLane = -1;
                    autoSignal = 0;
                }
            }
            if (autoChanging) {
                autoChangeT = Math.min(1, autoChangeT + dt / Math.max(0.6, autoChangeDur));
                var ease = autoChangeT * autoChangeT * (3 - 2 * autoChangeT);
                autoOffset = autoChangeFrom + (autoChangeTo - autoChangeFrom) * ease;
                if (autoChangeT >= 1) {
                    autoChanging = false;
                    autoOffset = autoChangeTo;
                    autoLaneTimer = Math.max(autoLaneTimer, 0.6);
                }
            } else if (autoSignalTimer <= 0) {
                autoOffset += (laneCenters[autoLane] - autoOffset) * Math.min(1, dt * 6.5);
                if (Math.abs(laneCenters[autoLane] - autoOffset) < 0.02) autoOffset = laneCenters[autoLane];
            }
            autoOffset = clamp(autoOffset, -asEdge, asEdge);

            // Steering: manual override wins while A/D is held.
            if (autoOverride > 0.05) {
                var manSteer = (input.left ? 1 : 0) + (input.right ? -1 : 0);
                if (input.pointerActive) manSteer += input.pointerSteer;
                steerTarget = clamp(manSteer, -1, 1);
            } else if (forwardSpeed > 1.5) {
                var q = chassis.rotation();
                var yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
                var pos = chassis.translation();
                var offsetNow = pos.x - highwayCurveX(pos.z);

                if (!autoChanging && autoLaneTimer <= 0 && Math.abs(offsetNow - laneCenters[autoLane]) > 5.2) {
                    var bestLane = 3, bestDist = 1e9;
                    for (var li = 0; li < laneCenters.length; li++) {
                        var dLane = Math.abs(laneCenters[li] - offsetNow);
                        if (dLane < bestDist) { bestDist = dLane; bestLane = li; }
                    }
                    autoLane = bestLane;
                }

                var vel = chassis.linvel();
                var spd = Math.hypot(vel.x, vel.z);
                var slip = 0;
                if (spd > 2) slip = asWrap(Math.atan2(vel.x, vel.z) - yaw);

                if (Math.abs(slip) > 0.35) {
                    autoRecover = 2.5;
                    autoSignalTimer = 0; autoPendingLane = -1; autoSignal = 0;
                    autoChanging = false; autoChangeT = 1;
                    throttle = false; brake = false;
                    var roadYawSpin = Math.atan2(highwayCurveX(pos.z + 14) - highwayCurveX(pos.z), 14);
                    steerTarget = clamp(asWrap(roadYawSpin - yaw) * 1.35, -1, 1);
                    var ang = chassis.angvel();
                    try { chassis.setAngvel({ x: ang.x, y: ang.y * (1 - Math.min(0.6, dt * 5.0)), z: ang.z }, true); } catch (e) {}
                } else {
                    // Direct lane-error + road-heading control. This tracks the
                    // lane itself rather than a distant pursuit point, so bends
                    // cannot open up a gap before the wheel reacts.
                    var laneErr = laneCenters[autoLane] - offsetNow;
                    var roadYawNow = Math.atan2(highwayCurveX(pos.z + 14) - highwayCurveX(pos.z - 14), 28);
                    var roadYawAhead = Math.atan2(highwayCurveX(pos.z + 30) - highwayCurveX(pos.z - 30), 60);
                    var desiredHeading = roadYawNow + clamp(laneErr * 0.065, -0.24, 0.24);
                    var headingErr = asWrap(desiredHeading - yaw);
                    var yawRate = chassis.angvel().y;
                    var curvature = asWrap(roadYawAhead - roadYawNow) / 30;
                    var steerFF = Math.atan(2.75 * curvature) / Math.max(0.2, steerMax);
                    var steerCmd = headingErr * 3.8 - yawRate * 0.42 + steerFF;

                    // Never ask the tyres for more lateral grip than they have.
                    var maxLat = 12.0 * asGrip * (autoRecover > 0 ? 0.65 : 1);
                    var latCap = Math.atan(2.75 * maxLat / Math.max(30, forwardSpeed * forwardSpeed));
                    var cmdCap = clamp(latCap / Math.max(0.2, steerMax), 0.18, 1);
                    steerCmd = clamp(steerCmd, -cmdCap, cmdCap);
                    // If it is being asked to correct hard, shed a little speed
                    // so the front tyres can actually deliver the turn.
                    if (Math.abs(laneErr) > 1.4) autoCurveSlow = 1;
                    else if (Math.abs(laneErr) < 0.5) autoCurveSlow = 0;

                    // Barrier corridor: push back toward the road if drifting out.
                    if (asBarrier) {
                        steerCmd += (offsetNow > 0 ? -1 : 1) * 0.55;
                        steerCmd = clamp(steerCmd, -1, 1);
                    }
                    var rate = autoRecover > 0 ? 18.0 : 40.0;
                    steerTarget += (steerCmd - steerTarget) * Math.min(1, dt * rate);
                }
            }

            // Speed safety: time-gap following, stopped cars, grip, barriers.
            autoLeadGap = 0; autoLeadSpeed = 0;
            var leadS = asLead(autoLane, -4, 110);
            var targetSpeed = autoDesired;
            if (autoCurveSlow) targetSpeed = Math.min(targetSpeed, driveMaxSpeed * 0.78);
            if (autoRecover > 0) targetSpeed = Math.min(targetSpeed, driveMaxSpeed * 0.55);
            targetSpeed *= (0.78 + 0.22 * asGrip);
            if (asBarrier) targetSpeed = Math.min(targetSpeed, driveMaxSpeed * 0.55);
            if (leadS) {
                autoLeadGap = leadS.gap;
                autoLeadSpeed = leadS.speed;
                var safeGap = (1.7 + (1 - asGrip) * 0.9) * Math.max(7, forwardSpeed);
                if (leadS.speed < 1.5 && leadS.gap < 75) {
                    targetSpeed = Math.min(targetSpeed, Math.max(0, (leadS.gap - 9) * 0.85));
                } else {
                    targetSpeed = Math.min(targetSpeed, leadS.speed + Math.max(0, leadS.gap - safeGap) * 0.55);
                }
            }
            if (!fsdActive) {
                // Plain AS only lifts and brakes — the right pedal stays with
                // the driver. Under full FSD the autopilot already owns both
                // pedals (decided earlier in this frame), so these lifts must
                // not undo its throttle.
                if (targetSpeed < 1.0 && forwardSpeed > 0.3) { throttle = false; brake = true; }
                else if (forwardSpeed > targetSpeed + 1.7) { throttle = false; brake = true; }
                else if (forwardSpeed > targetSpeed + 0.5) { throttle = false; }
            }
            // Cache the safe speed for the autopilot's pedal decision, which
            // runs earlier in the next frame.
            asTargetSpeed = Math.min(targetSpeed, fsdPracticalTopSpeed());

            // Status strip.
            var statusText = 'HOLDING LANE ' + (autoLane + 1);
            var statusTone = '';
            if (autoNudge) { statusText = 'HOLD THE WHEEL'; statusTone = 'nudge'; }
            else if (autoOverride > 0.06) { statusText = 'MANUAL OVERRIDE'; statusTone = 'warn'; }
            else if (autoRecover > 0) { statusText = 'RECOVERING · REDUCED SPEED'; statusTone = 'warn'; }
            else if (asBarrier) { statusText = 'BARRIER · CORRECTING'; statusTone = 'warn'; }
            else if (autoBlockedTimer > 0) { statusText = 'LANE BLOCKED'; statusTone = 'warn'; }
            else if (fsdActive && fsdBrake) { statusText = 'FSD · BRAKING'; statusTone = 'warn'; }
            else if (fsdActive && fsdThrottle) { statusText = 'FSD · FLAT OUT ' + Math.round(forwardSpeed * 3.6 / SPEED_SCALE) + ' KM/H'; }
            else if (fsdActive) { statusText = 'FSD · HOLDING ' + Math.round(forwardSpeed * 3.6 / SPEED_SCALE) + ' KM/H'; }
            else if (autoChanging) { statusText = 'CHANGING TO LANE ' + (autoLane + 1); }
            else if (autoSignalTimer > 0) { statusText = 'SIGNALLING · LANE ' + (autoPendingLane + 1); }
            else if (leadS && autoLeadGap > 0) { statusText = 'FOLLOWING · ' + Math.round(autoLeadGap) + ' M'; }
            else if (asGrip < 0.72) { statusText = 'GRIP LOW · ASSIST ON'; statusTone = 'warn'; }
            setAutoStatus(statusText, statusTone);
        } else {
            setAutoStatus('', '');
            var stEl = document.getElementById('g3dAsStatus');
            if (stEl) stEl.classList.remove('is-on');
        }

        steerVisual += (steerTarget - steerVisual) * Math.min(1, dt * 32);
        var steerAngle = steerVisual * steerMax;
        vehicle.setWheelSteering(0, steerAngle);
        vehicle.setWheelSteering(1, steerAngle);
        vehicle.setWheelSteering(2, 0);
        vehicle.setWheelSteering(3, 0);

        /* ----------------------------------------------------------------
           The flight model.

           The mouse's height sets the pitch — pull it back and the nose
           comes up, push it forward and the nose goes down. The mouse's
           sideways position sets the heading.

           The attitude is commanded rather than simulated, because the
           wheels hold the aircraft flat on the ground and swallow any
           moment. The physics then decides where it goes: the wing
           makes lift, the engines push it along the nose, the air holds
           it back, and gravity pulls it down. */
        if (FEATURES.aircraft) {
            var airPos = chassis.translation();
            /* It is on the ground while it is still down on its wheels.
               The wheels carry it until the lift beats its weight. */
            var onGround = airPos.y < 0.6;
            airOnGround = onGround;

            /* The commanded attitude, smoothed towards what the mouse
               is asking for.

               The mouse's height sets the pitch, the way pulling back
               on a control column raises the nose: the pointer below
               the middle of the screen is a pull-back, so the nose
               goes up.

               On the ground the aircraft keeps its wheels flat and only
               starts to raise its nose as it reaches rotation speed —
               the way a real aircraft rotates for take-off. Pitching it
               up from a standstill would just dig the wheels in.

               The nose-down attitude is kept shallow while it is on the
               ground, because a steep one puts the tail into the
               runway and the wheels then launch the aircraft. */
            var rotating = forwardSpeed >= AIRCRAFT_ROTATE_SPEED;
            var wantPitch = (rotating && mouseLookActive)
                ? -mouseLookY * AIRCRAFT_MAX_PITCH : 0;
            var wantHeading = (rotating && mouseLookActive)
                ? -mouseLookX * MOUSE_PUSH_ANGLE : 0;
            aircraftPitch += (wantPitch - aircraftPitch) *
                Math.min(1, dt * AIRCRAFT_ATTITUDE_RATE);
            aircraftYaw += (wantHeading - aircraftYaw) *
                Math.min(1, dt * AIRCRAFT_ATTITUDE_RATE);
            /* Nose-down is damped while the wheels are on the runway so
               pushing forward cannot drive the tail into the ground and
               launch the aircraft. Nose-up remains free for rotation. */
            if (onGround && aircraftPitch < 0) {
                aircraftPitch *= Math.max(0, 1 - dt * 6);
            }

            /* The attitude, as a rotation: yaw about the vertical, then
               pitch about the yawed right-hand side. */
            var halfYaw = aircraftYaw / 2;
            var halfPitch = aircraftPitch / 2;
            var hy = Math.sin(halfYaw), hw = Math.cos(halfYaw);
            var hp = Math.sin(halfPitch), hpc = Math.cos(halfPitch);
            chassis.setRotation({
                x: hw * hp,
                y: hy * hpc,
                z: -hy * hp,
                w: hw * hpc
            }, true);
            chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);

            /* The aircraft's own axes, from the commanded attitude. */
            var sinYaw = Math.sin(aircraftYaw), cosYaw = Math.cos(aircraftYaw);
            var sinPitch = Math.sin(aircraftPitch), cosPitch = Math.cos(aircraftPitch);
            var fwdX = sinYaw * cosPitch;
            var fwdY = sinPitch;
            var fwdZ = cosYaw * cosPitch;
            var upX = -sinYaw * sinPitch;
            var upY = cosPitch;
            var upZ = -cosYaw * sinPitch;

            /* The speed along the aircraft's own nose. */
            var airVel = chassis.linvel();
            var fwdSpeed = airVel.x * fwdX + airVel.y * fwdY + airVel.z * fwdZ;

            /* The angle of attack: the difference between where the nose
               points and where the aircraft is actually going. A wing
               makes lift out of that difference and nothing else.

               On the ground the wing cannot make a downward force —
               there is nothing under it to push against, and a
               downward force would only launch the wheels off the
               runway. So the angle of attack is held at the smallest
               value that makes lift, while it is on the ground. */
            var pathAngle = Math.atan2(airVel.y, Math.max(0.001, Math.hypot(airVel.x, airVel.z)));
            var rawAoa = aircraftPitch - pathAngle;
            var aoa = clamp(rawAoa, -AIRCRAFT_STALL_AOA, AIRCRAFT_STALL_AOA);
            if (onGround && aoa < 0) aoa = 0;
            var stalled = Math.abs(rawAoa) > AIRCRAFT_STALL_AOA;
            var lift = aircraftLift(fwdSpeed, aoa) * (stalled ? 0.30 : 1);

            /* The lift, along the aircraft's back. */
            chassis.applyImpulse({
                x: upX * lift * dt, y: upY * lift * dt, z: upZ * lift * dt
            }, true);

            /* The drag, against the movement through the air. */
            var airSpeed = Math.hypot(airVel.x, airVel.z);
            var drag = lift * AIRCRAFT_DRAG_RATIO +
                0.5 * 1.225 * airSpeed * airSpeed * AIRCRAFT_WING_AREA * AIRCRAFT_PARASITE_DRAG;
            if (airSpeed > 0.5) {
                chassis.applyImpulse({
                    x: -airVel.x * drag * dt / airSpeed,
                    y: 0,
                    z: -airVel.z * drag * dt / airSpeed
                }, true);
            }

            /* The thrust.

               On the ground the thrust pushes along the runway, not
               along the tilted nose. A real aircraft's engines push
               along its fuselage, but its wheels roll and the grip
               acts along the ground — so a nose-up attitude does not
               stop it accelerating. Once it is in the air the thrust
               goes along the nose, where it belongs, and the wheels
               stop pushing altogether. */
            if (onGround) {
                var groundX = Math.sin(aircraftYaw);
                var groundZ = Math.cos(aircraftYaw);
                chassis.applyImpulse({
                    x: groundX * engineForce * dt,
                    y: 0,
                    z: groundZ * engineForce * dt
                }, true);
            } else {
                chassis.applyImpulse({
                    x: fwdX * engineForce * dt,
                    y: fwdY * engineForce * dt,
                    z: fwdZ * engineForce * dt
                }, true);
            }
        }

        // AWD launch distribution keeps the nose down while the front axle
        // helps pull out of corners and off the line.
        //
        // In the air the wheels cannot push the aircraft at all — the
        // engines push the body itself, so the wheels are left idle.
        var frontForce = engineForce * 0.28;
        var rearForce = engineForce * 0.22;
        if (!FEATURES.aircraft || airOnGround) {
            vehicle.setWheelEngineForce(0, frontForce);
            vehicle.setWheelEngineForce(1, frontForce);
            vehicle.setWheelEngineForce(2, rearForce);
            vehicle.setWheelEngineForce(3, rearForce);
        } else {
            for (var ew2 = 0; ew2 < 4; ew2++) vehicle.setWheelEngineForce(ew2, 0);
        }

        // Tyre heat is state based: it only starts after 5 s of continuous
        // throttle or braking, and only cools after 5 s of neither.
        if (throttle) {
            accelHold += dt; brakeHold = 0; coastHold = 0;
        } else if (brake) {
            brakeHold += dt; accelHold = 0; coastHold = 0;
        } else {
            coastHold += dt; accelHold = 0; brakeHold = 0;
        }
        if (accelHold >= 10 || brakeHold >= 10) heatMode = 'heating';
        if (coastHold >= 2) heatMode = 'cooling';

        var lateralLoad = Math.abs(steerVisual) * forwardSpeed;
        if (FEATURES.aircraft) {
            // The aircraft's tyres do not heat up and lose grip the way a
            // car's do, and at three times the speed the heat rate would
            // peg the gauge instantly.
            tyreHeat = Math.max(0, tyreHeat - dt * 0.32);
            heatMode = 'cooling';
        } else if (heatMode === 'heating') {
            var heatRate = 0.045 + forwardSpeed * 0.0045 + lateralLoad * 0.0032;
            if (input.drift) heatRate += 0.07;
            tyreHeat = clamp(tyreHeat + heatRate * dt, 0, 1);
        } else if (heatMode === 'cooling') {
            tyreHeat = clamp(tyreHeat - 0.32 * dt, 0, 1);
        }
        var tyreGripFactor = 1 - tyreHeat * 0.30;

        // Stability assist: braking while turning used to spin the car. Add grip
        // and damp the yaw rate so it tracks the corner instead of snapping.
        var stability = 0;
        if (brake && Math.abs(steerVisual) > 0.12 && forwardSpeed > 7) {
            stability = clamp((forwardSpeed - 7) / 35, 0, 1);
        }
        for (var i = 0; i < 4; i++) {
            vehicle.setWheelBrake(i, brakeForce);
            var rear = i >= 2;
            var slip = input.drift && rear ? 0.95 : driveGrip * tyreGripFactor;
            if (stability > 0) slip *= 1 + stability * 0.45;
            vehicle.setWheelFrictionSlip(i, slip);
        }
        if (stability > 0) {
            var avNow = chassis.angvel();
            var damp = 1 - Math.min(0.22, 0.06 + stability * 0.20);
            try { chassis.setAngvel({ x: avNow.x, y: avNow.y * damp, z: avNow.z }, true); } catch (e) {}
        }

        // Light aerodynamic drag; keeps the car from coasting forever.
        // Drag comes from the shape of the machine, not its weight, so a
        // heavier aircraft feels the same wind resistance as a lighter
        // one of the same size.
        var v = chassis.linvel();
        var drag = 0.006 * forwardSpeed;
        chassis.applyImpulse({ x: -v.x * drag * dt, y: 0, z: -v.z * drag * dt }, true);

        var targetRpm;
        if (currentGear === 'P' || currentGear === 'N') {
            targetRpm = 850 + revLevel * 7200;
        } else if (currentGear === 'R') {
            targetRpm = 900 + revLevel * 5200;
        } else {
            var targetGearTop = driveMaxSpeed * GEAR_TOPS[gearIndex - 1];
            var targetGearBottom = gearIndex > 1 ? driveMaxSpeed * GEAR_TOPS[gearIndex - 2] : 0;
            var mechanicalRpm = 900 + clamp((forwardSpeed - targetGearBottom) / Math.max(1, targetGearTop - targetGearBottom), 0, 1) * 6200;
            var throttleRpm = throttle ? (5200 + (input.nitro && nitro > 0 ? 1200 : 0)) : 0;
            targetRpm = Math.max(mechanicalRpm, throttleRpm);
        }
        engineRpm += (targetRpm - engineRpm) * Math.min(1, dt * 5.2);

        if (input.drift && forwardSpeed > 8) {
            driftScore += forwardSpeed * dt * 0.38;
            chassis.applyTorqueImpulse({ x: 0, y: steerVisual * 190 * (FEATURES.aircraft ? AIRCRAFT_MASS_MULTIPLIER : 1) * dt, z: 0 }, true);
        }
        if (!input.drift && driftScore > 0) driftScore = Math.max(0, driftScore - dt * 12);
    }

    function stepPhysics(dt) {
        if (!ready) return;
        accumulator += dt;
        var steps = 0;
        while (accumulator >= 1 / 60 && steps < 3) {
            applyControls(1 / 60);
            vehicle.updateVehicle(1 / 60);
            world.step();
            accumulator -= 1 / 60;
            steps++;
        }
        if (steps === 3) accumulator = 0;

        var t = chassis.translation();
        var v = chassis.linvel();
        if (worldMode === 'highway') distance = Math.max(distance, t.z - spawnZ);
        displaySpeed = Math.sqrt(v.x * v.x + v.z * v.z);
        runSeconds += dt;
        updateWorldPortals(dt);
        lastPlayerZ = t.z;

        if (worldMode === 'highway' && !FEATURES.infinite && t.z > ROAD_LENGTH - 220) {
            chassis.setTranslation({ x: highwayCurveX(spawnZ + 20), y: 0.92, z: spawnZ + 20 }, true);
            chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
            resetRunWorld();
        }
        // The infinite runway has no end: the strip is rebuilt further ahead
        // as the car drives, so there is never anything to fall off.
        if (worldMode === 'highway') updateInfiniteStrip(t.z);
        // Use distance from the road centre, not raw world X, so the stronger
        // curves never trigger a false "off the map" reset.
        var roadOffset = t.x - highwayCurveX(t.z);
        // With the guardrails gone the car is free to roam the land, so the
        // off-map limit has to stretch well past the strip.
        var offMapLimit = ROAD_WIDTH / 2 + (FEATURES.guardrails ? 26 : 420);
        if (t.y < -3 || Math.abs(roadOffset) > offMapLimit || (t.z < -20 && !FEATURES.infinite)) resetCar(false);
        var q = chassis.rotation();
        var upY = 1 - 2 * (q.x * q.x + q.z * q.z);
        if (upY < 0.25 && displaySpeed < 3.0) {
            flipTime += dt;
            if (flipTime > 2.2) resetCar(false);
        } else {
            flipTime = 0;
        }
    }

    function resetCar(keepDistance, silent) {
        if (!chassis) return;
        // On the infinite runway there is no start line to return to, so the
        // car resets onto the centreline near where it already is. The
        // chunk start is always at or behind the car, so the reset never
        // teleports it backwards more than one chunk.
        var resetZ = FEATURES.infinite
            ? Math.max(spawnZ, Math.floor(chassis.translation().z / INF_CHUNK) * INF_CHUNK + 40)
            : spawnZ;
        chassis.setTranslation({ x: highwayCurveX(resetZ), y: 0.92, z: resetZ }, true);
        chassis.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
        chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
        if (!keepDistance) {
            distance = 0;
            driftScore = 0;
            resetRunWorld();
        }
        accumulator = 0;
        flipTime = 0;
        nitro = 100;
        // A reset puts the throttle lever back at idle.
        throttleLevel = 0;
        input.throttleKey = false;
        input.brakeKey = false;
        // And the aircraft back to level and straight ahead.
        aircraftPitch = 0;
        aircraftYaw = 0;
        airOnGround = true;
        if (worldMode === 'city') setWorldMode('highway');
        flyTime = 0;
        flyCooldown = 0;
        powerShakeLevel = 0;
        cameraPrevSpeed = 0;
        cameraAccelSmooth = 0;
        if (chassis) chassis.setGravityScale(1, true);
        resetCamera(true);
        // A reset puts the car back on the road from a standstill — the
        // autopilot cannot keep driving from here, so it stands down.
        if (fsdActive) {
            fsdActive = false;
            fsdThrottle = false;
            fsdBrake = false;
            fsdTargetSpeed = 0;
            autoSteer = false;
            var resetChip = document.getElementById('g3dAutoSteer');
            if (resetChip) resetChip.classList.remove('is-on');
            showToast('FSD OFF · car reset');
        }
        if (!silent) showToast('RESET · REDLINE GT');
    }

    /* --------------------------------------------------------------------
       Camera and HUD
       -------------------------------------------------------------------- */

    function resetCamera(snap) {
        if (!camera) return;
        cameraPrevSpeed = displaySpeed;
        cameraAccelSmooth = 0;
        var carPos = carRoot ? carRoot.position : new BABYLON.Vector3(0, 0.9, spawnZ);
        var target = new BABYLON.Vector3(carPos.x, carPos.y + 0.95, carPos.z + 5);
        var pos = new BABYLON.Vector3(carPos.x, carPos.y + 3.45, carPos.z - 8.7);
        if (snap) {
            camPos.copyFrom(pos);
            camTarget.copyFrom(target);
        }
        camera.position.copyFrom(camPos);
        camera.setTarget(camTarget);
    }

    function updateCamera(dt) {
        if (!camera) return;
        if (eject) {
            eject.t += dt;
            var p = Math.min(1, eject.t / eject.life);
            var ease = 1 - Math.pow(1 - p, 3);
            var carPosE = carRoot ? carRoot.position : new BABYLON.Vector3(eject.x, eject.y, eject.z);
            var px = eject.x + eject.dx * ease * 9.5;
            var pz = eject.z + eject.dz * ease * 9.5;
            var py = eject.y + ease * 4.2 + Math.sin(Math.min(1, p * 1.15) * Math.PI) * 2.2;
            camera.position.set(px, py, pz);
            camera.upVector.set(Math.sin(eject.spin * p) * 0.5, 1, 0);
            camera.setTarget(new BABYLON.Vector3(carPosE.x, carPosE.y + 0.6, carPosE.z));
            camera.fov = 1.15;
            if (p >= 1) eject = null;
            return;
        }
        if (garage) {
            resetClock += dt;
            var angle = resetClock * 0.30;
            var carPos = carRoot ? carRoot.position : new BABYLON.Vector3(0, 0.9, spawnZ);
            var radius = 9.4;
            var target = new BABYLON.Vector3(carPos.x, carPos.y + 0.70, carPos.z);
            var pos = new BABYLON.Vector3(
                carPos.x + Math.sin(angle) * radius,
                carPos.y + 3.0 + Math.sin(angle * 0.6) * 0.35,
                carPos.z + Math.cos(angle) * radius
            );
            camPos = BABYLON.Vector3.Lerp(camPos, pos, 1 - Math.pow(0.001, dt));
            camTarget = BABYLON.Vector3.Lerp(camTarget, target, 1 - Math.pow(0.001, dt));
            camera.position.copyFrom(camPos);
            camera.setTarget(camTarget);
            camera.fov = 0.92;
            return;
        }
        resetClock = 0;
        var rot = carRoot && carRoot.rotationQuaternion
            ? carRoot.rotationQuaternion
            : new BABYLON.Quaternion(0, 0, 0, 1);
        var rotMatrix = rot.toRotationMatrix(new BABYLON.Matrix());
        var carPos = carRoot ? carRoot.position : new BABYLON.Vector3(0, 0.9, spawnZ);
        var forward = BABYLON.Vector3.TransformNormal(new BABYLON.Vector3(0, 0, 1), rotMatrix);
        var right = BABYLON.Vector3.TransformNormal(new BABYLON.Vector3(1, 0, 0), rotMatrix);
        var speedFactor = clamp(displaySpeed / 75, 0, 1);
        if (FEATURES.aircraft) {
            // The aircraft has no modelled cabin, so the camera always sits
            // behind and above it. It is a long, wide machine, so the view
            // pulls back much further than the car's.
            //
            // It also moves three times as fast, so the camera's speed
            // response is scaled to the aircraft's own top speed and the
            // view pulls back further as it accelerates.
            var airSpeedFactor = clamp(displaySpeed / (75 * AIRCRAFT_SPEED_MULTIPLIER), 0, 1);
            /* The camera sits behind the aircraft and above it, along the
               aircraft's own up direction. When the aircraft climbs, the
               camera climbs with it rather than dropping underneath. */
            var airUp = BABYLON.Vector3.TransformNormal(new BABYLON.Vector3(0, 1, 0), rotMatrix);
            var airTarget = carPos.add(forward.scale(7.0)).add(airUp.scale(4.5));
            /* The camera only pulls back a little as the aircraft gathers
               speed. The aircraft is a big machine, so it already fills
               the frame from 42 units back — pulling back much further
               would shrink it to a speck on a very long runway. */
            var airPos = carPos.subtract(forward.scale(42.0 + airSpeedFactor * 6.0)).add(airUp.scale(15.0 + airSpeedFactor * 2.0));
            camPos = BABYLON.Vector3.Lerp(camPos, airPos, 1 - Math.pow(0.001, dt));
            camTarget = BABYLON.Vector3.Lerp(camTarget, airTarget, 1 - Math.pow(0.0007, dt));
            camera.position.copyFrom(camPos);
            camera.upVector.set(0, 1, 0);
            camera.setTarget(camTarget);
            camera.fov = 0.92 + airSpeedFactor * 0.06;
            return;
        }
        if (cameraMode === 1) {
            var chaseTarget = carPos.add(forward.scale(5.0)).add(new BABYLON.Vector3(0, 0.9, 0));
            var chasePos = carPos.subtract(forward.scale(8.8)).add(new BABYLON.Vector3(0, 3.45, 0));
            camPos = BABYLON.Vector3.Lerp(camPos, chasePos, 1 - Math.pow(0.001, dt));
            camTarget = BABYLON.Vector3.Lerp(camTarget, chaseTarget, 1 - Math.pow(0.0007, dt));
            camera.position.copyFrom(camPos);
            camera.upVector.set(0, 1, 0);
            camera.setTarget(camTarget);
            camera.fov = 1.02 + speedFactor * 0.08;
            return;
        }
        var instantAccel = (displaySpeed - cameraPrevSpeed) / Math.max(0.001, dt);
        cameraPrevSpeed = displaySpeed;
        cameraAccelSmooth += (clamp(instantAccel, 0, 32) - cameraAccelSmooth) * Math.min(1, dt * 7.0);

        var targetPowerShake = 0;
        if (!paused && !runOver && !garage) {
            if (currentGear === 'D' || currentGear === 'R') {
                if (input.throttle) targetPowerShake = 0.020 + speedFactor * 0.036;
                if (input.nitro && nitro > 0 && input.throttle) targetPowerShake += 0.030;
            } else if (input.throttle) {
                targetPowerShake = 0.026 + revLevel * 0.032;
            }
        }
        if (rumbleShake > 0.001) {
            targetPowerShake += rumbleShake * 0.035 * (0.6 + Math.sin(performance.now() * 0.07) * 0.4);
        }
        var shakeResponse = targetPowerShake > powerShakeLevel ? 3.4 : 2.1;
        powerShakeLevel += (targetPowerShake - powerShakeLevel) * Math.min(1, dt * shakeResponse);
        var powerShake = powerShakeLevel;

        // Always-first-person cockpit camera. Mounted at the driver's eye,
        // rigidly attached to the car so every bump, lean and impact is felt.
        var eyeLocal = new BABYLON.Vector3(-0.33, 0.72, -0.05);
        eyeLocal.x += steerVisual * 0.030;
        eyeLocal.z -= Math.min(0.16, cameraAccelSmooth * 0.0065);
        var eye = carPos.add(BABYLON.Vector3.TransformNormal(eyeLocal, rotMatrix));
        var focus = eye.add(forward.scale(18)).add(new BABYLON.Vector3(0, 0.06 + (input.brake ? -0.02 : 0), 0));
        camPos = eye;
        camTarget = focus;
        camera.position.copyFrom(eye);
        camera.upVector.set(steerVisual * 0.024, 1, 0);
        camera.setTarget(camTarget);
        camera.fov = 1.06 + speedFactor * 0.06;
    }

    function syncCarVisual(dt) {
        if (!carRoot) return;
        if (!chassis) {
            carRoot.position.set(highwayCurveX(spawnZ), 0.92, spawnZ);
            carRoot.rotationQuaternion = BABYLON.Quaternion.Identity();
            return;
        }
        var t = chassis.translation();
        var q = chassis.rotation();
        carRoot.position.set(t.x, t.y, t.z);
        var fullRot = new BABYLON.Quaternion(q.x, q.y, q.z, q.w);
        // Keep the visible body from standing up into a wheelie. The physics
        // stays intact; only the presentation pitch is limited.
        var euler = fullRot.toEulerAngles();
        var visualPitch = clamp(euler.x, -0.14, 0.14);
        carRoot.rotationQuaternion = BABYLON.Quaternion.FromEulerAngles(visualPitch, euler.y, euler.z);

        var speed = displaySpeed || 0;
        for (var i = 0; i < wheelPivots.length; i++) {
            var wp = wheelPivots[i];
            if (vehicle) {
                var steering = vehicle.wheelSteering(i);
                var rotation = vehicle.wheelRotation(i);
                if (steering !== null && steering !== undefined) wp.node.rotation.y = steering;
                if (rotation !== null && rotation !== undefined) wheelSpins[i].rotation.x = rotation;
            } else {
                wheelSpins[i].rotation.x += speed * dt * 4.2;
            }
        }
        if (interiorSteeringWheel) interiorSteeringWheel.rotation.z = -steerVisual * 1.18;

        // Visual nose cone: tilt up when climbing, down when descending.
        if (FEATURES.aircraft && aircraftNoseCone) {
            var noseVel = chassis.linvel();
            var nosePath = Math.atan2(noseVel.y, Math.max(0.001, Math.hypot(noseVel.x, noseVel.z)));
            aircraftNoseCone.rotation.x = Math.PI / 2 - clamp(nosePath, -0.35, 0.35);
        }

        if (contactShadow) {
            contactShadow.position.x = t.x;
            contactShadow.position.z = t.z;
            var euler = carRoot.rotationQuaternion.toEulerAngles();
            contactShadow.rotation.y = euler.y;
        }
        if (sun) {
            // The sun follows the vehicle so the shadow frustum stays over
            // it. The aircraft is a much bigger machine, so the sun sits
            // further back.
            if (FEATURES.aircraft) sun.position.set(t.x + 75, 110, t.z - 110);
            else sun.position.set(t.x + 60, 90, t.z - 90);
        }
    }

    function updateHud(dt) {
        hudTimer += dt;
        speedHudTimer += dt;

        /* The aircraft's throttle readout. The Test sandbox has no HUD
           cluster, so the lever's position is shown on its own small
           green indicator. */
        if (throttleLever) {
            var thrPct = Math.round(clamp(throttleLevel, 0, 1) * 100);
            setText('g3dThrottlePercent', thrPct + '%');
            var thrFill = $('g3dThrottleFill2');
            if (thrFill) {
                var pctWidth = clamp(throttleLevel, 0, 1) * 100;
                if (thrFill.style.width !== pctWidth.toFixed(1) + '%') {
                    thrFill.style.width = pctWidth.toFixed(1) + '%';
                }
            }
            /* The flight instruments: indicated airspeed, altitude and
               vertical speed. The status line calls out rotation and a
               stall using the same flight-path angle as the wing model. */
            if (FEATURES.aircraft) {
                var flightVel = chassis ? chassis.linvel() : { x: 0, y: 0, z: 0 };
                var flightGroundSpeed = Math.hypot(flightVel.x, flightVel.z);
                var flightAirspeed = Math.hypot(flightVel.x, flightVel.y, flightVel.z);
                var altMetres = Math.max(0, Math.round(chassis ? chassis.translation().y : 0));
                var inAir = altMetres > 2;
                var verticalSpeed = Math.abs(flightVel.y) < 0.05 ? 0 : flightVel.y;

                setText('g3dAirspeed', String(Math.round(flightAirspeed * 2.23694 / SPEED_SCALE)));
                setText('g3dAltitude', String(altMetres));
                setText('g3dVerticalSpeed', (verticalSpeed > 0 ? '+' : '') + verticalSpeed.toFixed(1));

                var altEl = $('g3dAltitude');
                if (altEl) altEl.classList.toggle('g3d-alt-air', inAir);

                var flightPath = Math.atan2(flightVel.y, Math.max(0.001, flightGroundSpeed));
                var flightAoa = aircraftPitch - flightPath;
                var flightOnGround = chassis ? chassis.translation().y < 0.6 : true;
                var flightStatus = 'ON GROUND';
                var flightStatusClass = '';
                if (!flightOnGround && Math.abs(flightAoa) > AIRCRAFT_STALL_AOA) {
                    flightStatus = 'STALL';
                    flightStatusClass = ' is-stall';
                } else if (flightOnGround && flightGroundSpeed >= AIRCRAFT_ROTATE_SPEED) {
                    flightStatus = 'ROTATE · PULL BACK';
                    flightStatusClass = ' is-rotate';
                } else if (flightOnGround && flightGroundSpeed >= AIRCRAFT_ROTATE_SPEED * 0.75) {
                    flightStatus = 'ROTATE AT 134 MPH';
                    flightStatusClass = ' is-rotate';
                } else if (!flightOnGround && verticalSpeed > 1) {
                    flightStatus = 'CLIMBING';
                    flightStatusClass = ' is-airborne';
                } else if (!flightOnGround && verticalSpeed < -1) {
                    flightStatus = 'DESCENDING';
                    flightStatusClass = ' is-airborne';
                } else if (!flightOnGround) {
                    flightStatus = 'AIRBORNE';
                    flightStatusClass = ' is-airborne';
                }
                setText('g3dFlightStatus', flightStatus);
                var flightStatusEl = $('g3dFlightStatus');
                var nextStatusClass = 'g3d-flight-status' + flightStatusClass;
                if (flightStatusEl && flightStatusEl.className !== nextStatusClass) {
                    flightStatusEl.className = nextStatusClass;
                }
            }
        }

        var raw = displaySpeed;
        var gaugeSpeed = 0;
        if (currentGear === 'D') {
            var gaugeTop = driveMaxSpeed * GEAR_TOPS[gearIndex - 1];
            var gaugeBottom = gearIndex > 1 ? driveMaxSpeed * GEAR_TOPS[gearIndex - 2] : 0;
            gaugeSpeed = gaugeBottom + (engineRpm / 8000) * (gaugeTop - gaugeBottom);
        } else if (currentGear === 'R') {
            gaugeSpeed = raw;
        } else if (currentGear === 'N') {
            // Revving in neutral moves the needle only — the car stays put.
            gaugeSpeed = (engineRpm / 8000) * (driveMaxSpeed * 0.55);
        }
        var scale = unit === 'kmh' ? 3.6 : 2.23694;
        var shown = Math.round(gaugeSpeed * scale / SPEED_SCALE);
        var gear = currentGear === 'D' ? String(gearIndex) : gearLabel;
        var rpm = engineRpm;

        if (hudTimer > 0.075) {
            hudTimer = 0;
            if (speedHudTimer >= 0.2) {
                speedHudTimer = 0;
                var shownOut = shown;
                if (booting) {
                    var bootProg = 1 - (gaugeBoot / 0.95);
                    shownOut = Math.round(Math.sin(Math.min(1, bootProg) * Math.PI) * (unit === 'kmh' ? 160 : 100));
                }
                setText('g3dGaugeSpeed', shownOut);
                var mobileSpeed = document.getElementById('g3dMSpeed');
                if (mobileSpeed) mobileSpeed.textContent = String(shownOut);
                var mobileGear = document.getElementById('g3dMGear');
                if (mobileGear) mobileGear.textContent = gear;

                setText('g3dGaugeUnit', unit === 'kmh' ? 'km/h' : 'mph');
                updateInteriorScreens(shown, gear, engineRpm);
            }
            setText('g3dGaugeRpm', Math.round(rpm));
            setText('g3dGaugeGearBig', gear);
            setText('g3dGaugeGear', gear);
            var nitroShown = Math.round(nitro);
            var gearShown = gear;
            if (booting) {
                var bp = Math.max(0, Math.min(1, 1 - (gaugeBoot / 0.95)));
                nitroShown = Math.round(Math.min(100, (bp < 0.35 ? 0 : ((bp - 0.35) / 0.65) * 100)));
                gearShown = String(Math.max(1, Math.min(8, Math.ceil(bp * 8))));
            }
            setText('g3dGaugeNitro', nitroShown + '%');
            if (booting) {
                setText('g3dGaugeGearBig', gearShown);
            }
            setRunCoins(coinsCollected);
            var needle = (hudCache && hudCache.needle) || $('g3dNeedle');
            var booting = gaugeBoot > 0;
            if (needle) {
                var sweepNorm = clamp(rpm / 8000, 0, 1);
                if (booting) {
                    gaugeBoot = Math.max(0, gaugeBoot - dt);
                    var prog = 1 - (gaugeBoot / 0.95);
                    // drop to zero, sweep to the top, then settle back
                    sweepNorm = prog < 0.25
                        ? (1 - prog / 0.25) * sweepNorm
                        : Math.sin(Math.min(1, (prog - 0.25) / 0.75) * Math.PI);
                }
                var angle = -135 + sweepNorm * 270;
                needle.style.transform = 'translateX(-50%) rotate(' + angle.toFixed(2) + 'deg)';
            }
            var tachEl = (hudCache && hudCache.tach) || document.getElementById('g3dTach');
            if (tachEl) tachEl.classList.toggle('is-booting', booting);
            if (!hudCache) {
                hudCache = {
                    warn: {},
                    needle: document.getElementById('g3dNeedle'),
                    tach: document.getElementById('g3dTach')
                };
                ['abs','brake','eng','trans','tire','dmg','as','fcw','tc','esc','grip','high','light'].forEach(function (name) {
                    hudCache.warn[name] = document.querySelector('.g3d-warn[data-warn="' + name + '"]');
                });
            }
            var tyreWarn = hudCache.warn.tire;
            if (tyreWarn) tyreWarn.classList.toggle('is-on', tyreHeat > 0.65);
            var brake = hudCache.warn.brake;
            if (brake) brake.classList.toggle('is-on', !!input.brake);
            var absLight = hudCache.warn.abs;
            if (absLight) absLight.classList.toggle('is-on', !!absActive);

            // ---- Extra telltales ----
            var pW = chassis ? chassis.translation() : null;
            var vW = chassis ? chassis.linvel() : null;
            var spdW = vW ? Math.hypot(vW.x, vW.z) : 0;

            var fcwOn = false;
            if (pW) {
                for (var hi = 0; hi < highwayEvents.length; hi++) {
                    var evW = highwayEvents[hi];
                    var dzH = evW.z - pW.z;
                    if (dzH > 0 && dzH < 45 && Math.abs((pW.x - highwayCurveX(pW.z)) - evW.off) < 2.2) { fcwOn = true; break; }
                }
            }
            if (pW && spdW > 3) {
                for (var ti = 0; ti < traffic.length; ti++) {
                    var tcCar = traffic[ti];
                    if (!tcCar || !tcCar.root || !tcCar.root.isEnabled()) continue;
                    var dzT = tcCar.root.position.z - pW.z;
                    if (dzT <= 0 || dzT > 50) continue;
                    if (Math.abs(tcCar.root.position.x - pW.x) > 2.6) continue;
                    var closingW = spdW - (tcCar.speed || 0);
                    var ttc = closingW > 0.5 ? dzT / closingW : 99;
                    if (ttc < 2.6 || dzT < 14) { fcwOn = true; break; }
                }
            }
            var escOn = false;
            var slipW = 0;
            if (pW && vW && spdW > 6) {
                var rW = chassis.rotation();
                var yawW = Math.atan2(2 * (rW.w * rW.y + rW.x * rW.z), 1 - 2 * (rW.y * rW.y + rW.z * rW.z));
                slipW = Math.atan2(vW.x, vW.z) - yawW;
                while (slipW > Math.PI) slipW -= Math.PI * 2;
                while (slipW < -Math.PI) slipW += Math.PI * 2;
                escOn = Math.abs(slipW) > 0.11;
            }
            var tcOn = Math.abs(slipW) > 0.08 || (input.throttle && displaySpeed < 12 && engineRpm > 3000) || (input.drift && displaySpeed > 8);
            var warnSet = {
                eng: engineDamage > 0.08,
                trans: transDamage > 0.08,
                dmg: bodyDamage > 0.08,
                as: !!autoSteer,
                fcw: fcwOn,
                tc: tcOn,
                esc: escOn,
                grip: tyreHeat > 0.28,
                high: !!highBeamOn,
                light: !headlightsOn && tunnelDark > 0.10
            };
            Object.keys(warnSet).forEach(function (name) {
                var el = hudCache.warn[name];
                if (el) el.classList.toggle('is-on', warnSet[name]);
            });
        }
    }

    function suspendResources() {
        if (!active || suspended) return;
        suspended = true;
        try { if (engine) engine.stopRenderLoop(); } catch (e) {}
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        try { if (audioCtx && audioMaster) audioMaster.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05); } catch (e) {}
        paused = true;
    }

    function resumeResources() {
        if (!active || !suspended) return;
        suspended = false;
        paused = false;
        lastFrame = performance.now();
        accumulator = 0;
        fpsFrames = 0;
        fpsWindowStart = 0;
        fpsShown = -1;
        try { if (audioCtx && audioMaster) audioMaster.gain.setTargetAtTime(sound ? 1.0 : 0, audioCtx.currentTime, 0.08); } catch (e) {}
        try { if (engine) engine.runRenderLoop(frame); } catch (e) {}
    }

    function frame() {
        if (!active || suspended) return;
        var now = performance.now();
        // Live FPS counter sampling.
        fpsFrames++;
        if (!fpsWindowStart) fpsWindowStart = now;
        if (now - fpsWindowStart >= 500) {
            var measuredFps = Math.max(1, Math.round(fpsFrames * 1000 / (now - fpsWindowStart)));
            if (measuredFps !== fpsShown) {
                fpsShown = measuredFps;
                var fpsEl = document.getElementById('g3dFps');
                if (fpsEl) {
                    fpsEl.textContent = measuredFps + ' FPS';
                    fpsEl.classList.toggle('is-low', measuredFps < 24);
                }
            }
            if (ready && !garage && !paused) updateAdaptiveQuality(measuredFps);
            fpsFrames = 0;
            fpsWindowStart = now;
        }
        var dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
        lastFrame = now;
        if (!paused && !garage) {
            stepPhysics(dt);
            if (FEATURES.traffic) updateTraffic(dt);
            if (FEATURES.tolls) updateTolls(dt);
            if (FEATURES.scenery) updateTunnels(dt);
            if (FEATURES.coins) updateCoins(dt);
            if (FEATURES.stations) updateServiceStations(dt);
            if (FEATURES.events) updateHighwayEvents(dt);
        } else if (!paused) {
            if (FEATURES.coins) updateCoins(dt);
        }
        if (exhaustSmoke) {
            var revvingN = currentGear === 'N' && revLevel > 0.10 && !garage && !runOver;
            exhaustSmoke.emitRate = revvingN ? 60 + revLevel * 125 : 0;
        }
        if (driftSmoke) {
            driftSmoke.emitRate = (input.drift && displaySpeed > 9 && !garage && !runOver) ? 50 + Math.min(120, displaySpeed * 0.7) : 0;
        }
        updateDebris(dt);
        if (impactSparks) {
            impactSparkTimer = Math.max(0, impactSparkTimer - dt);
            if (impactSparkTimer <= 0) {
                impactSparks.emitRate = 0;
                if (impactSmoke) impactSmoke.emitRate = 0;
            }
        }
        wallImpactCool = Math.max(0, wallImpactCool - dt);
        var speedFrac = clamp(displaySpeed / Math.max(1, driveMaxSpeed), 0, 1);
        motionBlurStrength = 0.055 + speedFrac * 0.095 + (input.nitro && nitro > 0 ? 0.030 : 0);
        if (FEATURES.multiplayer) updateRemoteRacers(dt);
        syncCarVisual(dt);
        updateAudio();
        updateTraining();
        updateCamera(dt);
        updateAsLaneLines();
        updateHud(dt);
        var frameNow = performance.now();
        if (frameNow - lastRenderAt < (1000 / renderTargetHz) - 1.5) return;
        lastRenderAt = frameNow;
        if (scene) scene.render();
    }

    /* --------------------------------------------------------------------
       Input
       -------------------------------------------------------------------- */

    function bindInput() {
        keyHandlers = {
            down: function (e) {
                if (!active) return;
                var tag = (e.target && e.target.tagName || '').toLowerCase();
                if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
                var k = String(e.key || '').toLowerCase();
                if (!k) return;
                if (k === 'w' || k === 'arrowup') {
                    input.throttleKey = true;
                    if (throttleLever) {
                        // The aircraft's throttle lever: a single press
                        // nudges it up, holding it down keeps pushing it.
                        throttleLevel = clamp(throttleLevel + 0.1, 0, 1);
                        input.throttle = throttleLevel > 0;
                        input.brake = false;
                    } else {
                        input.throttle = true;
                    }
                    autoLastSteerAt = performance.now();
                    e.preventDefault();
                }
                else if (k === 's' || k === 'arrowdown') {
                    input.brakeKey = true;
                    if (throttleLever) {
                        // Pull the lever back. At idle it becomes the brake.
                        throttleLevel = clamp(throttleLevel - 0.1, 0, 1);
                        input.throttle = throttleLevel > 0;
                        input.brake = throttleLevel <= 0;
                    } else {
                        input.brake = true;
                    }
                    autoLastSteerAt = performance.now();
                    e.preventDefault();
                }
                else if (k === 'a' || k === 'arrowleft') { input.left = true; autoSteerDownAt.left = performance.now(); e.preventDefault(); }
                else if (k === 'd' || k === 'arrowright') { input.right = true; autoSteerDownAt.right = performance.now(); e.preventDefault(); }
                else if (k === ' ') {
                    if (isSanta) { if (!e.repeat) startFly(); }
                    else input.brake = true;
                    e.preventDefault();
                }
                else if (k === 'shift') { input.nitro = true; e.preventDefault(); }
                else if (k === 'x') { input.drift = true; e.preventDefault(); }
                else if (k === 'q') { if (FEATURES.gearbox) { shiftGear(-1); e.preventDefault(); } }
                else if (k === 'e') { if (FEATURES.gearbox) { shiftGear(1); e.preventDefault(); } }
                else if (k === 'r') { resetCar(true); e.preventDefault(); }
                else if (k === 'c') { cameraMode = (cameraMode + 1) % 2; applyViewMode(); showToast(cameraMode ? 'THIRD PERSON' : 'FIRST PERSON'); e.preventDefault(); }
                else if (k === 'l') {
                    if (!headlightsOn) { headlightsOn = true; highBeamOn = false; }
                    else if (!highBeamOn) { highBeamOn = true; }
                    else { headlightsOn = false; highBeamOn = false; }
                    headlights.forEach(function (light) {
                        light.setEnabled(headlightsOn);
                        light.intensity = headlightsOn ? (highBeamOn ? 13.0 : 8.4) : 0;
                    });
                    e.preventDefault();
                }
                else if (k === 'f') {
                    if (!FEATURES.fsd) { e.preventDefault(); return; }
                    // F engages FULL self-driving: the autopilot holds the lane,
                    // picks its own speed and works the throttle and the brakes.
                    // The existing lane-keeping autosteer is reused as the
                    // steering layer, so FSD gets its overtaking and recovery
                    // behaviour for free.
                    fsdActive = !fsdActive;
                    autoSteer = fsdActive;
                    if (fsdActive && chassis) {
                        var pp = chassis.translation();
                        var offNow = pp.x - highwayCurveX(pp.z);
                        asGuideOffset = offNow;
                        autoOffset = offNow;
                        var bestLane = 0, bestDist = 1e9;
                        for (var li = 0; li < laneCenters.length; li++) {
                            var ld = Math.abs(laneCenters[li] - offNow);
                            if (ld < bestDist) { bestDist = ld; bestLane = li; }
                        }
                        autoLane = bestLane;
                        autoLaneTimer = 0.5;
                        autoHands = 0;
                        autoLastSteerAt = performance.now();
                        autoNudge = false;
                        autoOverride = 0;
                        autoRecover = 0;
                        autoSignalTimer = 0;
                        autoPendingLane = -1;
                        autoChanging = false;
                        autoChangeT = 1;
                        fsdTargetSpeed = 0;
                        asTargetSpeed = 0;
                        // The autopilot takes the pedals off the driver.
                        input.throttle = false;
                        input.brake = false;
                        // If the car is not in drive, shift it into drive.
                        if (currentGear !== 'D' && currentGear !== 'R') setGearMode('D');
                    } else {
                        fsdThrottle = false;
                        fsdBrake = false;
                        fsdTargetSpeed = 0;
                    }
                    var chip = document.getElementById('g3dAutoSteer');
                    if (chip) chip.classList.toggle('is-on', fsdActive);
                    showToast(fsdActive ? 'FSD ON · steering, throttle and brakes are on autopilot' : 'FSD OFF');
                    e.preventDefault();
                }
            },
            up: function (e) {
                var k = String(e.key || '').toLowerCase();
                // The aircraft's throttle lever keeps its position when the
                // key is released, so only the car's pedals are released.
                if (k === 'w' || k === 'arrowup') {
                    input.throttleKey = false;
                    if (!throttleLever) input.throttle = false;
                }
                else if (k === 's' || k === 'arrowdown') {
                    input.brakeKey = false;
                    if (!throttleLever) input.brake = false;
                }
                else if (k === 'a' || k === 'arrowleft') {
                    input.left = false;
                    if (autoSteer && autoSteerDownAt.left && performance.now() - autoSteerDownAt.left < 450) autoTapRequest = 1;
                } else if (k === 'd' || k === 'arrowright') {
                    input.right = false;
                    if (autoSteer && autoSteerDownAt.right && performance.now() - autoSteerDownAt.right < 450) autoTapRequest = -1;
                }
                else if (k === ' ') input.brake = false;
                else if (k === 'shift') input.nitro = false;
                else if (k === 'x') input.drift = false;
            },
            blur: function () {
                input.throttle = false; input.brake = false;
                input.throttleKey = false; input.brakeKey = false;
                input.left = false; input.right = false;
                input.nitro = false; input.drift = false; input.pointerActive = false;
                mouseLookActive = false;
                mouseLookX = 0; mouseLookY = 0;
                /* The aircraft keeps its attitude when the window loses
                   focus. It is in the air, and dropping its nose because
                   the player looked away would be a nasty surprise. The
                   attitude is brought back to level when the game is
                   reset. */
            }
        };
        global.addEventListener('keydown', keyHandlers.down);
        global.addEventListener('keyup', keyHandlers.up);
        global.addEventListener('blur', keyHandlers.blur);
        bindMouseLook();
    }

    /* Track where the mouse is pointing, so the aircraft can push itself
       towards it. The pointer only counts when it is over the canvas, so
       moving the mouse off the game stops the push rather than sending
       the aircraft off to some far corner of the screen. */
    function bindMouseLook() {
        if (!canvas) return;
        function update(e) {
            if (!canvas) return;
            var rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var nx = ((e.clientX - rect.left) / rect.width) - 0.5;
            var ny = ((e.clientY - rect.top) / rect.height) - 0.5;
            // How far the pointer is from the middle, in each direction.
            mouseLookX = clamp(nx / MOUSE_LOOK_RANGE, -1, 1);
            mouseLookY = clamp(ny / MOUSE_LOOK_RANGE, -1, 1);
            mouseLookActive = true;
        }
        canvas.addEventListener('pointermove', function (e) {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            update(e);
        });
        canvas.addEventListener('pointerleave', function () {
            mouseLookActive = false;
            mouseLookX = 0; mouseLookY = 0;
            /* The aircraft keeps its attitude when the mouse leaves the
               game — it is in the air, and dropping its nose because
               the pointer wandered off would be a nasty surprise. The
               attitude is brought back to level when the game is reset
               or the window loses focus. */
        });
        canvas.addEventListener('pointerenter', function () {
            mouseLookActive = true;
        });
    }

    function unbindInput() {
        if (!keyHandlers) return;
        global.removeEventListener('keydown', keyHandlers.down);
        global.removeEventListener('keyup', keyHandlers.up);
        global.removeEventListener('blur', keyHandlers.blur);
        keyHandlers = null;
    }

    function bindTouch() {
        if (!canvas) return;
        var pid = null;
        function update(e) {
            if (!canvas) return;
            var rect = canvas.getBoundingClientRect();
            var x = ((e.clientX - rect.left) / Math.max(1, rect.width)) - 0.5;
            input.pointerSteer = clamp(x * 2.4, -1.35, 1.35);
            input.pointerActive = true;
        }
        canvas.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse') return;
            pid = e.pointerId;
            try { canvas.setPointerCapture(pid); } catch (err) {}
            update(e);
            e.preventDefault();
        });
        canvas.addEventListener('pointermove', function (e) {
            if (pid !== e.pointerId) return;
            update(e);
            e.preventDefault();
        });
        function end(e) {
            if (pid !== null && e.pointerId !== pid) return;
            pid = null;
            input.pointerActive = false;
            input.pointerSteer = 0;
        }
        canvas.addEventListener('pointerup', end);
        canvas.addEventListener('pointercancel', end);
        canvas.addEventListener('pointerleave', end);
    }

    /* --------------------------------------------------------------------
       Lifecycle / public API
       -------------------------------------------------------------------- */

    function resize() {
        if (engine) engine.resize();
    }

    function fail(error) {
        failed = true;
        try { console.error('Babylon racer failed', error); } catch (e) {}
        window.__testRacerError = error && (error.stack || error.message || String(error));
        active = false;
        if (engine) {
            try { engine.dispose(); } catch (e) {}
            engine = null; engineIsWebGPU = false;
        }
        if (container) {
            container.innerHTML = '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:28px;text-align:center;color:#eafaff;background:#05070a;font:600 14px system-ui,sans-serif">' +
                '<div><h2 style="margin:0 0 8px">Babylon racer could not start</h2>' +
                '<p style="margin:0 0 14px;color:rgba(220,240,250,.6);max-width:520px">' + (error && error.message ? String(error.message) : 'The 3D engine failed to load.') + '</p>' +
                '<button type="button" onclick="LessFunTestFallback()" style="padding:10px 16px;border:0;border-radius:9px;background:#5fe7ff;color:#031014;font:800 12px system-ui;cursor:pointer">Use the Three.js racer</button></div></div>';
        }
    }

    async function start(containerEl, options) {
        if (!global.BABYLON) {
            fail(new Error('Babylon.js is not loaded.'));
            return false;
        }
        if (!containerEl) return false;
        stop();
        opts = options || {};
        container = containerEl;
        failed = false;
        active = true;
        starting = true;
        ready = false;
        readyAnnounced = false;
        hudCache = null;
        paused = false;
        qualityPerformanceMode = false;
        qualityCurrentScale = qualityRenderScale;
        qualityLowStreak = 0;
        qualityHighStreak = 0;
        qualityLastAutoAt = 0;
        garage = !!(opts && opts.garage);
        renderTargetHz = isLowPower() ? 30 : 60;
        lastRenderAt = 0;
        unit = 'kmh';
        currentGear = 'D';
        gearLabel = '1';
        cameraMode = 0;
        headlightsOn = false;
        gearIndex = 1;
        manualGearTimer = 0;
        revLevel = 0;
        gearShiftTimer = 0;
        pendingGear = null;
        pendingGearIndex = null;
        engineRpm = 850;
        speedHudTimer = 0;
        distance = 0;
        displaySpeed = 0;
        nitro = 100;
        driftScore = 0;
        steerVisual = 0;
        selectedCar = opts.car || null;
        carCosmetics = opts.cosmetics || null;
        isSanta = !!(selectedCar && selectedCar.id === 'car_santa');
        flyTime = 0;
        flyCooldown = 0;
        realCarRoot = null;
        realCarLoading = false;
        disposeAircraft();
        vehicleModelLibrary = null;
        vehicleModelsLoading = false;
        worldMode = 'highway';
        cityRoot = null;
        cityBuildings = [];
        highwayMeshes = [];
        highwayExits = [];
        savedHighwayZ = START_Z + 500;
        portalCooldown = 0;
        absActive = false;
        remoteRacers = {};
        localRacerName = '';
        var perf = carCosmetics && carCosmetics.performance ? carCosmetics.performance : {};
        // Use the car's advertised top speed (mph) instead of the old compressed
        // arcade scale. A 200 mph car now reads 200 on the gauge.
        var perfTop = num(perf.topSpeed, 1) || 1;
        var baseTopFactor = selectedCar ? clamp((selectedCar.topSpeed || 170) / 170, 0.52, 1.9) : 1;
        var upgradeTop = selectedCar ? clamp(perfTop / baseTopFactor, 0.88, 1.4) : clamp(perfTop, 1.0, 1.6);
        var topMph = (selectedCar ? (selectedCar.topSpeed || 192) : 200) * upgradeTop;
        driveMaxSpeed = clamp(topMph / 2.23694, 32, 145) * 2;
        // The aircraft is three times quicker than the car.
        if (FEATURES.aircraft) driveMaxSpeed *= AIRCRAFT_SPEED_MULTIPLIER;
        driveAccel = clamp(num(perf.accel, 1) || 1, 0.55, 2.4);
        driveGrip = clamp(3.85 * (num(perf.grip, 1) || 1), 2.8, 5.8);
        baseGrip = driveGrip;
        traffic = [];
        coinPickups = [];
        trafficTimer = 0;
        trafficPaintCache = {};
        trafficShared = null;
        coinMaterial = null;
        runOver = false;
        runSeconds = 0;
        coinsCollected = 0;
        coinsAwarded = false;
        scoreSubmitted = false;
        fsdActive = false;
        fsdThrottle = false;
        fsdBrake = false;
        fsdTargetSpeed = 0;
        autoSteer = false;
        asTargetSpeed = 0;
        lastPlayerZ = spawnZ;
        setRunCoins(0);
        input.throttle = false; input.brake = false; input.left = false; input.right = false;
        input.throttleKey = false; input.brakeKey = false;
        input.drift = false; input.nitro = false; input.pointerActive = false; input.pointerSteer = 0;
        // A fresh start puts the throttle lever back at idle.
        throttleLevel = 0;
        // And the aircraft back to level and straight ahead.
        aircraftPitch = 0;
        aircraftYaw = 0;
        airOnGround = true;
        engine = null; engineIsWebGPU = false;
        scene = null;
        world = null;
        chassis = null;
        vehicle = null;
        carRoot = null;
        contactShadow = null;
        carVisuals = [];
        wheelPivots = [];
        wheelSpins = [];

        container.innerHTML = '';
        canvas = document.createElement('canvas');
        canvas.className = 'babylon-racer-canvas';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        canvas.style.touchAction = 'none';
        canvas.setAttribute('aria-label', 'Test — Babylon.js + Rapier');
        container.appendChild(canvas);

        initAudio();
        try {
            await createScene();
            applyViewMode();
        } catch (error) {
            fail(error);
            if (global.LessFunTestFallback) setTimeout(function () { if (failed) global.LessFunTestFallback(); }, 600);
            return false;
        }
        if (!active || !engine) return false; // stop() ran while the engine was initializing

        bindInput();
        bindTouch();
        resizeObs = new ResizeObserver(resize);
        resizeObs.observe(container);
        lastFrame = performance.now();
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        engine.runRenderLoop(frame);
        resize();
        if (selectedCar) {
            var banner = $('g3dBanner');
            if (banner) {
                banner.textContent = selectedCar.year + ' ' + selectedCar.brand + ' ' + selectedCar.model;
                banner.classList.add('is-active');
                setTimeout(function () { banner.classList.remove('is-active'); }, 3200);
            }
        }

        loadRapier().then(function (api) {
            if (!active) return;
            createPhysics();
            starting = false;
            }).catch(function (error) {
            starting = false;
            fail(error);
            if (global.LessFunTestFallback) {
                setTimeout(function () { if (failed) global.LessFunTestFallback(); }, 800);
            }
        });
        return true;
    }

    function stop() {
        training = false;
        clearTrainingCourse();
        trainingBanner(null);
        if (!scoreSubmitted && opts && typeof opts.onScore === 'function' && distance > 0) {
            scoreSubmitted = true;
            try { opts.onScore('Test', runScore()); } catch (e) {}
        }
        if (!coinsAwarded && coinsCollected > 0 && opts && typeof opts.onCoins === 'function') {
            coinsAwarded = true;
            try { opts.onCoins(coinsCollected); } catch (e) {}
        }
        stopAudio();
        active = false;
        ready = false;
        starting = false;
        paused = false;
        garage = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (engine) {
            try { engine.stopRenderLoop(); } catch (e) {}
        }
        unbindInput();
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        if (world) { try { world.free(); } catch (e) {} world = null; }
        chassis = null;
        vehicle = null;
        if (scene) { try { scene.dispose(); } catch (e) {} scene = null; }
        if (engine) { try { engine.dispose(); } catch (e) {} engine = null; engineIsWebGPU = false; }
        if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
        canvas = null;
        container = null;
        carRoot = null;
        contactShadow = null;
        traffic = [];
        coinPickups = [];
        remoteRacers = {};
        trafficPaintCache = {};
        trafficShared = null;
        coinMaterial = null;
        carVisuals = [];
        wheelPivots = [];
        wheelSpins = [];
        camera = null;
        sun = null;
        shadow = null;
        sky = null;
        exhaustSmoke = null;
        exhaustEmitter = null;
        debris = [];
        interiorRoot = null;
        interiorLight = null;
        interiorSteeringWheel = null;
        interiorScreenTex = null;
        centerScreenTex = null;
        driftSmoke = null;
        driftEmitter = null;
        smokeTexture = null;
        realCarRoot = null;
        realCarLoading = false;
        disposeAircraft();
        vehicleModelLibrary = null;
        vehicleModelsLoading = false;
        worldMode = 'highway';
        cityRoot = null;
        cityBuildings = [];
        highwayMeshes = [];
        highwayExits = [];
        portalCooldown = 0;
        proceduralLampMeshes = [];
        impactSparks = null;
        impactSmoke = null;
        impactSparkTimer = 0;
        crashShake = 0;
        wallImpactCool = 0;
        motionBlurPost = null;
        vhsPost = null;
        asLaneLines = null;
        glowLayer = null;
        powerShakeLevel = 0;
        camPos = null;
        camTarget = null;
    }

    /* --------------------------------------------------------------------
       Training course — tight turns, cones and pedestrian awareness
       -------------------------------------------------------------------- */
    var TRAINING_STEPS = [
        { kind: 'dist', at: 0,   text: 'LESSON 1 · Accelerate smoothly — hold W / ↑ to 40 km/h.' },
        { kind: 'dist', at: 120, text: 'LESSON 2 · Brake (S / ↓) and slow below 30 km/h for the corner.' },
        { kind: 'dist', at: 260, text: 'LESSON 3 · Slalom — stay in the marked lane and snake the cones.' },
        { kind: 'dist', at: 430, text: 'LESSON 4 · Pedestrian crossing — stay under 35 km/h.' },
        { kind: 'dist', at: 600, text: 'LESSON 5 · Tight hairpin — brake early and hold your lane.' },
        { kind: 'park', at: 690, text: 'LESSON 6 · PARKING · Stop inside the green bay on the right.' },
        { kind: 'parallel', at: 800, text: 'LESSON 7 · PARALLEL PARKING · Pass the gap, reverse in, stop straight.' },
        { kind: 'finish', at: 900, text: 'FINISH · Cross the chequered line.' }
    ];

    function trainingBanner(text) {
        var el = document.getElementById('racerTrainingBanner');
        if (!el) return;
        if (text === null) { el.style.display = 'none'; el.textContent = ''; return; }
        el.style.display = 'block';
        el.textContent = text;
    }

    function makeCone(z, lane) {
        var x = highwayCurveX(z) + lane;
        var cone = BABYLON.MeshBuilder.CreateCylinder('trainCone', { height: 0.85, diameterTop: 0.08, diameterBottom: 0.46, tessellation: 10 }, scene);
        cone.position.set(x, 0.45, z);
        var mat = new BABYLON.StandardMaterial('trainConeMat', scene);
        mat.diffuseColor = new BABYLON.Color3(1, 0.48, 0.12);
        mat.emissiveColor = new BABYLON.Color3(0.32, 0.12, 0.02);
        cone.material = mat;
        cone.parent = trainingRoot;
        trainingProps.push(cone);
        if (world && rapier) {
            try {
                var b = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x, 0.42, z));
                world.createCollider(rapier.ColliderDesc.cuboid(0.23, 0.42, 0.23), b);
            } catch (e) {}
        }
    }

    function makeBooth(x, z, w, d, color, emissive) {
        var pad = BABYLON.MeshBuilder.CreateBox('trainPad', { width: w, height: 0.04, depth: d }, scene);
        pad.position.set(x, 0.06, z);
        var mat = new BABYLON.StandardMaterial('trainPadMat', scene);
        mat.diffuseColor = new BABYLON.Color3(color[0], color[1], color[2]);
        mat.emissiveColor = new BABYLON.Color3(emissive[0], emissive[1], emissive[2]);
        mat.alpha = 0.75;
        pad.material = mat;
        pad.parent = trainingRoot;
        trainingProps.push(pad);
        return pad;
    }

    function makeLine(z, lane, w) {
        var line = BABYLON.MeshBuilder.CreateBox('trainLine', { width: w || 0.22, height: 0.02, depth: 6 }, scene);
        line.position.set(highwayCurveX(z) + lane, 0.09, z);
        var mat = new BABYLON.StandardMaterial('trainLineMat', scene);
        mat.diffuseColor = new BABYLON.Color3(1, 1, 1);
        mat.emissiveColor = new BABYLON.Color3(0.5, 0.5, 0.5);
        line.material = mat;
        line.parent = trainingRoot;
        trainingProps.push(line);
    }

    function makePedestrian(z, lane, crossing) {
        var x = highwayCurveX(z) + lane;
        var root = new BABYLON.TransformNode('trainPed', scene);
        root.parent = trainingRoot;
        root.position.set(x, 0, z);
        var skin = new BABYLON.StandardMaterial('pedSkin', scene);
        skin.diffuseColor = new BABYLON.Color3(0.91, 0.74, 0.58);
        var shirt = new BABYLON.StandardMaterial('pedShirt', scene);
        shirt.diffuseColor = crossing ? new BABYLON.Color3(1, 0.84, 0.2) : new BABYLON.Color3(0.24, 0.55, 0.95);
        var trousers = new BABYLON.StandardMaterial('pedTrousers', scene);
        trousers.diffuseColor = new BABYLON.Color3(0.16, 0.18, 0.24);
        var torso = BABYLON.MeshBuilder.CreateCylinder('pedTorso', { height: 0.78, diameterTop: 0.36, diameterBottom: 0.44, tessellation: 10 }, scene);
        torso.position.y = 1.12; torso.material = shirt; torso.parent = root;
        var head = BABYLON.MeshBuilder.CreateSphere('pedHead', { diameter: 0.32, segments: 10 }, scene);
        head.position.y = 1.68; head.material = skin; head.parent = root;
        var eyeMat = new BABYLON.StandardMaterial('pedEye', scene);
        eyeMat.diffuseColor = new BABYLON.Color3(0.1, 0.1, 0.14);
        var eyeL = BABYLON.MeshBuilder.CreateSphere('pedEyeL', { diameter: 0.045, segments: 6 }, scene);
        eyeL.position.set(-0.06, 1.71, 0.145); eyeL.material = eyeMat; eyeL.parent = root;
        var eyeR = eyeL.clone('pedEyeR'); eyeR.position.x = 0.06;
        var smile = BABYLON.MeshBuilder.CreateTorus('pedSmile', { diameter: 0.1, thickness: 0.012, tessellation: 10 }, scene);
        smile.position.set(0, 1.64, 0.15); smile.rotation.x = Math.PI / 2; smile.material = eyeMat; smile.parent = root;
        var legsL = BABYLON.MeshBuilder.CreateCylinder('pedLegL', { height: 0.72, diameter: 0.14, tessellation: 6 }, scene);
        legsL.position.set(-0.1, 0.37, 0); legsL.material = trousers; legsL.parent = root;
        var legsR = legsL.clone('pedLegR'); legsR.position.x = 0.1;
        var armsL = BABYLON.MeshBuilder.CreateCylinder('pedArmL', { height: 0.6, diameter: 0.1, tessellation: 6 }, scene);
        armsL.position.set(-0.28, 1.16, 0); armsL.material = shirt; armsL.parent = root;
        var armsR = armsL.clone('pedArmR'); armsR.position.x = 0.28;
        var prop = { root: root, x: x, z: z, hit: false };
        trainingProps.push(root);
        return prop;
    }

    function makeParkedCar(z, lane, color) {
        if (!scene) return;
        var car = makeTrafficCar('sedan', color || 0x8a94a6);
        car.root.position.set(highwayCurveX(z) + lane, 0, z);
        car.root.parent = trainingRoot;
        trainingProps.push(car.root);
        if (world && rapier) {
            try {
                var spec = TRAFFIC_SPECS.sedan;
                var b = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(car.root.position.x, 0.6, z));
                world.createCollider(rapier.ColliderDesc.cuboid(spec.w / 2, 0.55, spec.l / 2), b);
            } catch (e) {}
        }
    }

    var trainingPedestrians = [];
    var trainingBays = {};

    function buildTrainingCourse() {
        if (!scene) return;
        trainingRoot = new BABYLON.TransformNode('trainingRoot', scene);
        trainingProps = [];
        trainingPedestrians = [];
        var z0 = spawnZ;

        // Lane guides down the whole course (prebuilt track look)
        for (var g = 0; g < 24; g++) {
            makeLine(z0 + 40 + g * 38, -10.2);
            makeLine(z0 + 40 + g * 38, 10.2);
        }
        // Cone slalom (lessons 2-3)
        for (var i = 0; i < 8; i++) {
            makeCone(z0 + 270 + i * 22, (i % 2 ? 1 : -1) * 3.6);
        }
        // Pedestrian crossing (lesson 4)
        trainingPedestrians.push(makePedestrian(z0 + 470, -7.5, false));
        trainingPedestrians.push(makePedestrian(z0 + 486, -1.5, true));
        trainingPedestrians.push(makePedestrian(z0 + 500, 4.5, true));
        trainingPedestrians.push(makePedestrian(z0 + 512, 8.0, false));
        // Hairpin cones (lesson 5)
        for (var j = 0; j < 12; j++) {
            var ang = (j / 12) * Math.PI;
            makeCone(z0 + 640 + Math.sin(ang) * 22, Math.cos(ang) * 9.5);
        }

        // PARKING BAY (lesson 6) — perpendicular bay on the right shoulder
        var bayZ = z0 + 720, bayX = highwayCurveX(bayZ) + 7.6;
        trainingBays.perpendicular = { x: bayX, z: bayZ, w: 3.4, l: 6.4, heading: 0 };
        makeBooth(bayX, bayZ, 3.4, 6.4, [0.2, 0.85, 0.35], [0.05, 0.28, 0.1]);
        makeParkedCar(z0 + 706, 7.6, 0x8a94a6);
        makeParkedCar(z0 + 734, 7.6, 0xb2563c);

        // PARALLEL PARKING (lesson 7) — kerbside gap between two cars
        var parZ = z0 + 845, parX = highwayCurveX(parZ) + 8.4;
        trainingBays.parallel = { x: parX, z: parZ, w: 2.9, l: 7.4, heading: 0 };
        makeBooth(parX, parZ, 2.9, 7.4, [0.2, 0.7, 0.95], [0.05, 0.2, 0.34]);
        makeParkedCar(z0 + 830, 8.4, 0xcfd4e6);
        makeParkedCar(z0 + 860, 8.4, 0x3f5f8f);

        // Chequered finish gate
        var gate = BABYLON.MeshBuilder.CreateBox('trainFinish', { width: 14, height: 0.1, depth: 1.6 }, scene);
        gate.position.set(highwayCurveX(z0 + 900), 0.06, z0 + 900);
        var gateMat = new BABYLON.StandardMaterial('trainFinishMat', scene);
        gateMat.diffuseColor = new BABYLON.Color3(1, 1, 1);
        gateMat.emissiveColor = new BABYLON.Color3(0.42, 0.42, 0.42);
        gate.material = gateMat;
        gate.parent = trainingRoot;
        trainingProps.push(gate);
    }

    function clearTrainingCourse() {
        trainingProps.forEach(function (p) { try { p.dispose(); } catch (e) {} });
        trainingProps = [];
        if (trainingRoot) { try { trainingRoot.dispose(); } catch (e) {} trainingRoot = null; }
        trainingPedestrians = [];
        trainingBays = {};
    }

    function startTraining() {
        if (!active || !ready) return false;
        training = true;
        trainingStep = 0;
        trainingCooldown = 0;
        trainingHold = 0;
        garage = false;
        paused = false;
        resetCar(false, true);
        resetRunWorld();
        clearTrainingCourse();
        buildTrainingCourse();
        trainingBanner(TRAINING_STEPS[0].text);
        showToast('Training course started');
        return true;
    }

    function stopTraining() {
        training = false;
        trainingStep = 0;
        clearTrainingCourse();
        trainingBanner(null);
    }

    function getTrainingState() {
        return { active: training, step: trainingStep, total: TRAINING_STEPS.length };
    }

    function carInBay(bay) {
        if (!bay || !chassis) return false;
        var p = chassis.translation();
        var dx = p.x - bay.x, dz = p.z - bay.z;
        var inside = Math.abs(dx) < bay.w * 0.5 && Math.abs(dz) < bay.l * 0.5;
        if (!inside) return false;
        var speed = displaySpeed;
        return speed < 2.2;
    }

    function updateTraining() {
        if (!training || !ready || !scene) return;
        var step = TRAINING_STEPS[trainingStep];
        if (!step) return;
        var progress = distance;
        var advanced = false;

        if (step.kind === 'dist' && progress >= step.at) advanced = true;
        if ((step.kind === 'park' || step.kind === 'parallel') && trainingBays[step.kind === 'park' ? 'perpendicular' : 'parallel']) {
            var bay = trainingBays[step.kind === 'park' ? 'perpendicular' : 'parallel'];
            if (carInBay(bay)) {
                trainingHold = (trainingHold || 0) + 0.016;
                if (trainingHold > 0.9) { advanced = true; trainingHold = 0; }
            } else {
                trainingHold = 0;
            }
        }
        if (step.kind === 'finish' && progress >= step.at) advanced = true;

        if (advanced) {
            var next = Math.min(TRAINING_STEPS.length - 1, trainingStep + 1);
            if (trainingStep < TRAINING_STEPS.length - 1) {
                trainingStep = next;
                var nextStep = TRAINING_STEPS[trainingStep];
                trainingBanner(nextStep.text);
                if (nextStep.kind === 'park') showToast('Parking bay ahead on the right');
                if (nextStep.kind === 'parallel') showToast('Find the gap between the parked cars');
                if (nextStep.kind === 'finish') showToast('One last stretch — cross the line');
            } else {
                showToast('Training complete! Great driving.');
                trainingBanner('TRAINING COMPLETE · free drive unlocked');
                training = false;
                clearTrainingCourse();
                setTimeout(function () { trainingBanner(null); }, 3200);
            }
        }

        // pedestrian awareness — count hits, never fail hard
        if (trainingPedestrians && chassis) {
            var p2 = chassis.translation();
            trainingCooldown = Math.max(0, trainingCooldown - 0.016);
            for (var k = 0; k < trainingPedestrians.length; k++) {
                var ped = trainingPedestrians[k];
                var dx2 = p2.x - ped.x, dz2 = p2.z - ped.z;
                if (!ped.hit && (dx2 * dx2 + dz2 * dz2) < 3.0 && trainingCooldown <= 0) {
                    ped.hit = true;
                    trainingCooldown = 2.2;
                    showToast('Careful! Pedestrians have right of way — slow down');
                }
            }
        }
    }

    function captureGaragePhoto() {
        if (!active || !ready || !engine || !camera || !scene) return Promise.resolve(null);
        return new Promise(function (resolve) {
            try {
                scene.render();
                BABYLON.Tools.CreateScreenshotUsingRenderTarget(engine, camera, { width: 640, height: 360 }, function (data) {
                    resolve(data || null);
                }, 'image/jpeg', 0.9, true);
            } catch (e) {
                resolve(null);
            }
        });
    }

    function restart() {
        if (!active) return false;
        paused = false;
        garage = false;
        gaugeBoot = 0.95;
        resetCar(false);
        resetRunWorld();
        if (!ready) createPhysics();
        return true;
    }

    function setPaused(on) {
        paused = !!on;
        if (on) {
            input.throttle = false; input.brake = false;
            input.throttleKey = false; input.brakeKey = false;
            input.left = false; input.right = false;
            input.nitro = false; input.drift = false;
        }
    }
    function setGarageMode(on) {
        garage = !!on;
        if (garage) {
            paused = false;
            resetClock = 0;
            if (chassis) resetCar(true, true);
            if (!realCarRoot && !realCarLoading) loadRealCarModel();
        }
        applyViewMode();
        if (garage && camera) {
            var cp = carRoot ? carRoot.position : new BABYLON.Vector3(0, 0.9, spawnZ);
            camPos.set(cp.x, cp.y + 3.0, cp.z + 9.4);
            camTarget.set(cp.x, cp.y + 0.7, cp.z);
            camera.position.copyFrom(camPos);
            camera.setTarget(camTarget);
        } else {
            resetCamera(true);
        }
    }

    function setGearMode(mode) {
        mode = String(mode || '').toUpperCase();
        if (mode !== 'P' && mode !== 'R' && mode !== 'N' && mode !== 'D') mode = 'D';
        // One gear only: drive is the only ratio there is.
        if (!FEATURES.gearbox) mode = 'D';
        if (mode === currentGear && gearShiftTimer <= 0) return;
        pendingGear = mode;
        pendingGearIndex = null;
        gearShiftTimer = 0.55;
        playGearSound();
    }

    function shiftGear(direction) {
        if (!ready || garage || runOver) return;
        if (!FEATURES.gearbox) return;
        var order = ['P', 'R', 'N', 'D'];
        var base = pendingGear !== null ? pendingGear : currentGear;
        var idx = order.indexOf(base);
        idx = clamp(idx + (direction > 0 ? 1 : -1), 0, order.length - 1);
        if (order[idx] !== pendingGear) setGearMode(order[idx]);
    }

    function setGear(mode) { setGearMode(mode); }
    function setThrottle(on) {
        if (throttleLever) {
            // The aircraft's throttle is a lever, so the on/off button
            // snaps it to full power or back to idle.
            throttleLevel = on ? 1 : 0;
            input.throttle = throttleLevel > 0;
            input.brake = throttleLevel <= 0;
        } else {
            input.throttle = !!on;
        }
        if (on) autoLastSteerAt = performance.now();
        if (on && currentGear === 'P') setGearMode('D');
    }
    function setBrake(on) {
        if (throttleLever) {
            // Pull the lever back to idle, which is the brake.
            throttleLevel = 0;
            input.throttle = false;
            input.brake = true;
        } else {
            input.brake = !!on;
        }
        if (on) autoLastSteerAt = performance.now();
    }
    function setDrift(on) { input.drift = !!on; }
    function setNitro(on) { input.nitro = !!on; }
    function setUnitSystem(value) { unit = 'kmh'; }
    function setSoundEnabled(on) {
        sound = !!on;
        if (audioMaster && audioCtx) {
            try { audioMaster.gain.setTargetAtTime(sound ? 1.0 : 0, audioCtx.currentTime, 0.08); } catch (e) {}
        }
    }
    function applyQuality() {
        if (engine) engine.setHardwareScalingLevel(1 / clamp(num(qualityCurrentScale, 1), 0.5, 1));
        if (scene) scene.shadowsEnabled = !!qualityShadows && !qualityPerformanceMode;
        if (motionBlurPost) motionBlurPost.isEnabled = !!qualityMotionBlur && !qualityPerformanceMode;
        qualityVhs = 0;
        if (vhsPost) vhsPost.isEnabled = qualityVhs > 0;
        if (postPipeline) {
            var heavy = qualityPreset === 'ultra' || qualityPreset === 'extreme';
            postPipeline.bloomEnabled = qualityPreset !== 'potato' && !qualityPerformanceMode;
            postPipeline.bloomWeight = heavy ? 0.66 : 0.52;
            postPipeline.sharpenEnabled = qualityPreset !== 'potato' && qualityPreset !== 'medium' && !qualityPerformanceMode;
            postPipeline.vignetteEnabled = qualityPreset !== 'potato' && !qualityPerformanceMode;
            postPipeline.vignetteWeight = heavy ? 2.0 : 1.5;
        }
    }
    function setShadows(on) {
        qualityShadows = on !== false;
        if (qualityShadows) qualityPerformanceMode = false;
        applyQuality();
    }
    function setMotionBlur(on) {
        qualityMotionBlur = on !== false;
        if (qualityMotionBlur) qualityPerformanceMode = false;
        applyQuality();
    }
    function setCrashSlowmo() {}
    function setGraphicsPreset(name) {
        qualityPreset = String(name || 'high');
        qualityPerformanceMode = false;
        qualityCurrentScale = qualityRenderScale;
        qualityLowStreak = 0;
        qualityHighStreak = 0;
        qualityLastAutoAt = 0;
        applyQuality();
    }
    function setRenderScale(scale) {
        qualityRenderScale = clamp(num(scale, 1), 0.5, 1);
        qualityBaseScale = qualityRenderScale;
        qualityCurrentScale = qualityRenderScale;
        qualityPerformanceMode = false;
        qualityLowStreak = 0;
        qualityHighStreak = 0;
        qualityLastAutoAt = 0;
        applyQuality();
    }
    function setShowFps() {}
    function updateAdaptiveQuality(fps) {
        if (!qualityAutoScale || !scene) return;
        var now = performance.now();
        if (now - qualityLastAutoAt < 900) return;
        var target = Math.max(30, renderTargetHz || 60);
        var low = target * 0.78;
        var high = target * 0.94;
        if (fps < low) {
            qualityLowStreak++;
            qualityHighStreak = 0;
        } else if (fps > high) {
            qualityHighStreak++;
            qualityLowStreak = 0;
        } else {
            qualityLowStreak = 0;
            qualityHighStreak = 0;
        }
        var minScale = Math.min(qualityRenderScale, 0.62);
        if (qualityLowStreak >= 2 && qualityCurrentScale > minScale) {
            qualityCurrentScale = Math.max(minScale, qualityCurrentScale - 0.06);
            qualityLowStreak = 0;
            qualityLastAutoAt = now;
            applyQuality();
        } else if (qualityLowStreak >= 4 && !qualityPerformanceMode) {
            qualityPerformanceMode = true;
            qualityLowStreak = 0;
            qualityLastAutoAt = now;
            applyQuality();
        } else if (qualityHighStreak >= 3 && qualityCurrentScale < qualityBaseScale) {
            qualityCurrentScale = Math.min(qualityBaseScale, qualityCurrentScale + 0.04);
            qualityHighStreak = 0;
            qualityLastAutoAt = now;
            applyQuality();
        } else if (qualityPerformanceMode && qualityHighStreak >= 10 && qualityCurrentScale >= qualityBaseScale) {
            qualityPerformanceMode = false;
            qualityHighStreak = 0;
            qualityLastAutoAt = now;
            applyQuality();
        }
    }
    function startFly() {
        if (!isSanta || !ready || garage || runOver) return;
        if (flyTime > 0 || flyCooldown > 0) return;
        if (currentGear !== 'D') setGearMode('D');
        flyTime = 2.0;
        chassis.setGravityScale(0.06, true);
        var v = chassis.linvel();
        chassis.setLinvel({ x: v.x, y: Math.max(v.y, 3.6), z: v.z }, true);
        playTone(660, 0.18, 'triangle', 0.06, 1180);
        showToast('SANTA FLY · 2s');
    }

    function toggleFsd() {}
    function setLocalRacerName(name) { localRacerName = String(name || '').slice(0, 16); }
    function setTerrain() {}
    function setElevation() {}
    function toggleShadowHelper() {}
    function teleportRacer(targetDistance, targetX) {
        if (!chassis) return;
        var d = Math.max(0, num(targetDistance, 0));
        var tx = clamp(num(targetX, 0), -10.2, 10.2);
        chassis.setTranslation({ x: highwayCurveX(spawnZ + d) + tx, y: 0.92, z: spawnZ + d }, true);
        chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
        chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
        distance = Math.max(distance, d);
        resetCamera(true);
        showToast('TELEPORTED TO RACER');
    }
    function lockPointer() {}
    function getRacerInfo() { return null; }
    function getRacerState() {
        var t = chassis ? chassis.translation() : { x: 0, z: 0 };
        var v = chassis ? chassis.linvel() : { x: 0, z: 0 };
        var speed = Math.sqrt(v.x * v.x + v.z * v.z);
        return {
            distance: distance,
            x: t.x,
            z: t.z,
            speed: speed,
            mph: Math.round(speed * 2.23694 / SPEED_SCALE),
            kmh: Math.round(speed * 3.6 / SPEED_SCALE),
            coins: coinsCollected,
            fsd: fsdActive,
            traffic: traffic.length,
            gear: currentGear === 'D' ? gearIndex : currentGear,
            rpm: Math.round(engineRpm),
            world: worldMode,
            camera: cameraMode,
            headlights: !!headlightsOn,
            abs: !!absActive,
            pitch: chassis ? Math.round((2 * (chassis.rotation().y * chassis.rotation().z - chassis.rotation().x * chassis.rotation().w)) * 100) / 100 : 0,
            remotes: Object.keys(remoteRacers).length,
            fly: flyTime > 0 ? flyTime : 0,
            flyCooldown: flyCooldown,
            santa: isSanta,
            remoteBodies: Object.keys(remoteRacers).filter(function (id) { return !!remoteRacers[id].body; }).length,
            maxMph: Math.round(driveMaxSpeed * 2.23694),
            nitro: Math.round(nitro),
            audio: !!(audioCtx && audioCtx.state === 'running'),
            audioLoops: Object.keys(audioLoops).length
        };
    }
    function getCurrentScore() { return runScore(); }
    function getCapturedFrame() {
        try { return canvas ? canvas.toDataURL('image/jpeg', 0.65) : null; } catch (e) { return null; }
    }
    function requestFrameCapture() {}
    function setMobileMove(x) { input.pointerSteer = clamp(-Number(x) || 0, -1, 1); input.pointerActive = Math.abs(Number(x) || 0) > 0.04; }
    function noop() {}

    global.TestRacer = {
        curveX: highwayCurveX,
        /* Reports the aircraft's geometry and where it is sitting, so the
           model can be checked without having to eyeball it. */
        aircraftInfo: function () {
            if (!aircraftRoot) return null;
            var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
            var tris = 0;
            for (var i = 0; i < aircraftParts.length; i++) {
                var m = aircraftParts[i];
                try {
                    m.computeWorldMatrix(true);
                    var bb = m.getBoundingInfo().boundingBox;
                    minX = Math.min(minX, bb.minimumWorld.x); maxX = Math.max(maxX, bb.maximumWorld.x);
                    minY = Math.min(minY, bb.minimumWorld.y); maxY = Math.max(maxY, bb.maximumWorld.y);
                    minZ = Math.min(minZ, bb.minimumWorld.z); maxZ = Math.max(maxZ, bb.maximumWorld.z);
                    tris += m.getTotalIndices() / 3;
                } catch (e) {}
            }
            var p = chassis ? chassis.translation() : { x: 0, y: 0, z: 0 };
            return {
                parts: aircraftParts.length,
                triangles: tris,
                span: maxX - minX,
                length: maxZ - minZ,
                height: maxY - minY,
                minY: minY,
                noseZ: maxZ,
                tailZ: minZ,
                chassis: { x: p.x, y: p.y, z: p.z },
                carRoot: carRoot ? { x: carRoot.position.x, y: carRoot.position.y, z: carRoot.position.z } : null,
                /* The flight state, so the flight model can be checked
                   without having to eyeball it. */
                flight: {
                    pitch: aircraftPitch,
                    yaw: aircraftYaw,
                    onGround: airOnGround,
                    altitude: p.y,
                    speed: chassis ? Math.hypot(chassis.linvel().x, chassis.linvel().z) : 0,
                    /* The game's own clock, so a test can work out how
                       much game time has actually passed. */
                    elapsed: runSeconds
                }
            };
        },
        autoDebug: function () {
            if (!chassis) return null;
            var p = chassis.translation();
            var offset = p.x - highwayCurveX(p.z);
            return { x: p.x, z: p.z, offset: offset, lane: autoLane, laneCenter: laneCenters[autoLane], steer: steerVisual, auto: autoSteer, nudge: autoNudge, override: autoOverride, sinceSteer: Math.round((performance.now() - autoLastSteerAt) / 100) / 10, signal: autoSignalTimer, changing: autoChanging, pending: autoPendingLane };
        },
        getWeather: function () { return { rain: rainIntensity }; },
        getTyreHeat: function () { return tyreHeat; },
        suspendResources: suspendResources,
        resumeResources: resumeResources,
        captureGaragePhoto: captureGaragePhoto,
        startTraining: startTraining,
        stopTraining: stopTraining,
        getTrainingState: getTrainingState,
        isActive: function () { return !!active; },
        hasFailed: function () { return !!failed; },
        start: start,
        stop: stop,
        restart: restart,
        setPaused: setPaused,
        setGarageMode: setGarageMode,
        setGearMode: setGearMode,
        shiftGear: shiftGear,
        setGear: setGear,
        setThrottle: setThrottle,
        setBrake: setBrake,
        setDrift: setDrift,
        setNitro: setNitro,
        setUnitSystem: setUnitSystem,
        setSoundEnabled: setSoundEnabled,
        setShadows: setShadows,
        setMotionBlur: setMotionBlur,
        setCrashSlowmo: setCrashSlowmo,
        setGraphicsPreset: setGraphicsPreset,
        setRenderScale: setRenderScale,
        setShowFps: setShowFps,
        toggleFsd: toggleFsd,
        setLocalRacerName: setLocalRacerName,
        setRemoteRacers: setRemoteRacers,
        setTerrain: setTerrain,
        setElevation: setElevation,
        toggleShadowHelper: toggleShadowHelper,
        teleportRacer: teleportRacer,
        lockPointer: lockPointer,
        getRacerInfo: getRacerInfo,
        getRacerState: getRacerState,
        getCurrentScore: getCurrentScore,
        getCapturedFrame: getCapturedFrame,
        requestFrameCapture: requestFrameCapture,
        setMobileMove: setMobileMove,
        setMobileFiring: noop,
        applyLootedCrate: noop
    };
})(window);
