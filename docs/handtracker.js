/* LessFun — Hand Tracker */
(function (global) {
    'use strict';

    var STYLE_ID = 'handTrackerStyles';
    var root = null, video = null, canvas = null, ctx = null, ui = {};
    var running = false, raf = 0, stream = null, hands = null;
    var showLandmarks = true;
    var resizeObs = null;

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var s = document.createElement('style');
        s.id = STYLE_ID;
        s.textContent = [
            '#htRoot{position:relative;width:100%;height:100%;min-height:420px;background:#0b0f14;overflow:hidden;border-radius:12px;}',
            '#htRoot video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1);}',
            '#htRoot canvas{position:absolute;inset:0;width:100%;height:100%;transform:scaleX(-1);pointer-events:none;}',
            '#htUi{position:absolute;top:10px;left:10px;z-index:5;display:flex;gap:8px;flex-wrap:wrap;}',
            '#htUi button{background:rgba(255,255,255,.12);color:#eaf6ff;border:1px solid rgba(255,255,255,.25);border-radius:8px;padding:6px 10px;cursor:pointer;font-size:13px;}',
            '#htUi button:hover{background:rgba(255,255,255,.2);}',
            '#htStatus{position:absolute;bottom:10px;left:10px;right:10px;z-index:5;font-size:13px;background:rgba(0,0,0,.55);padding:8px 12px;border-radius:8px;}',
            '#htHands{position:absolute;bottom:10px;right:10px;z-index:5;font-size:12px;background:rgba(0,0,0,.55);padding:8px 12px;border-radius:8px;max-width:42%;max-height:40%;overflow:auto;white-space:pre-line;}'
        ].join('');
        document.head.appendChild(s);
    }

    function buildMarkup() {
        return '<div id="htRoot">' +
            '<video id="htVideo" playsinline autoplay muted></video>' +
            '<canvas id="htCanvas"></canvas>' +
            '<div id="htUi">' +
                '<button type="button" id="htStart">Start Camera</button>' +
                '<button type="button" id="htStop">Stop</button>' +
                '<button type="button" id="htToggle">Toggle Landmarks</button>' +
            '</div>' +
            '<div id="htStatus">Click "Start Camera" and allow camera access.</div>' +
            '<div id="htHands"></div>' +
        '</div>';
    }

    function cacheUi() {
        root = document.getElementById('htRoot');
        video = document.getElementById('htVideo');
        canvas = document.getElementById('htCanvas');
        ctx = canvas ? canvas.getContext('2d') : null;
        ui.status = document.getElementById('htStatus');
        ui.hands = document.getElementById('htHands');
        ui.start = document.getElementById('htStart');
        ui.stop = document.getElementById('htStop');
        ui.toggle = document.getElementById('htToggle');
    }

    function setStatus(t) { if (ui.status) ui.status.textContent = t; }

    function resize() {
        if (!canvas || !root) return;
        canvas.width = root.clientWidth || window.innerWidth;
        canvas.height = root.clientHeight || window.innerHeight;
    }

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            if (document.querySelector('script[src="' + src + '"]')) { resolve(); return; }
            var s = document.createElement('script');
            s.src = src;
            s.crossOrigin = 'anonymous';
            s.onload = function () { resolve(); };
            s.onerror = function () { reject(new Error('Failed to load ' + src)); };
            document.head.appendChild(s);
        });
    }

    function ensureMediaPipe() {
        if (global.Hands) return Promise.resolve();
        return loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js')
            .then(function () { return loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js'); });
    }

    function initHands() {
        if (hands) return hands;
        hands = new Hands({ locateFile: function (file) { return 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/' + file; } });
        hands.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.6 });
        hands.onResults(onResults);
        return hands;
    }

    function onResults(results) {
        if (!ctx || !canvas) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        var list = [];
        if (results.multiHandLandmarks && results.multiHandLandmarks.length) {
            for (var i = 0; i < results.multiHandLandmarks.length; i++) {
                var lm = results.multiHandLandmarks[i];
                var label = (results.multiHandedness && results.multiHandedness[i]) ? results.multiHandedness[i].label : 'Hand';
                var score = (results.multiHandedness && results.multiHandedness[i]) ? results.multiHandedness[i].score.toFixed(2) : '';
                if (showLandmarks) {
                    if (global.drawConnectors && global.HAND_CONNECTIONS) {
                        drawConnectors(ctx, lm, HAND_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
                    }
                    if (global.drawLandmarks) {
                        drawLandmarks(ctx, lm, { color: '#FF0000', lineWidth: 1, radius: 3 });
                    }
                }
                var tip = lm[8];
                list.push(label + ' ' + score + ' | index tip x=' + tip.x.toFixed(3) + ' y=' + tip.y.toFixed(3) + ' z=' + tip.z.toFixed(3));
            }
        }
        if (ui.hands) ui.hands.textContent = list.length ? list.join('\n') : 'No hands detected';
        setStatus(results.multiHandLandmarks && results.multiHandLandmarks.length ? ('Tracking ' + results.multiHandLandmarks.length + ' hand(s)') : 'No hands detected');
    }

    async function startCamera() {
        if (running) return;
        try {
            setStatus('Requesting camera…');
            stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
            video.srcObject = stream;
            await video.play();
            initHands();
            running = true;
            setStatus('Loading model…');
            var loop = async function () {
                if (!running) return;
                if (video.readyState >= 2) {
                    try { await hands.send({ image: video }); } catch (e) {}
                }
                raf = requestAnimationFrame(loop);
            };
            loop();
            setStatus('Tracking…');
        } catch (e) {
            setStatus('Camera error: ' + (e && e.message ? e.message : e));
        }
    }

    function stopCamera() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (stream) {
            stream.getTracks().forEach(function (t) { t.stop(); });
            stream = null;
        }
        if (video) video.srcObject = null;
        if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (ui.hands) ui.hands.textContent = '';
        setStatus('Stopped.');
    }

    function cleanup() {
        running = false;
        stopCamera();
        hands = null;
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        root = null; video = null; canvas = null; ctx = null; ui = {};
    }

    function open() {
        cleanup();
        if (global.Games3D && typeof global.Games3D.stop === 'function') global.Games3D.stop();
        if (typeof global.survivorsCleanup === 'function') global.survivorsCleanup();
        if (typeof global.luckyCleanup === 'function') global.luckyCleanup();
        if (typeof global.landingCleanup === 'function') global.landingCleanup();
        if (typeof global.tranqCleanup === 'function') global.tranqCleanup();
        if (typeof global.soccerCleanup === 'function') global.soccerCleanup();
        if (typeof global.cityCleanup === 'function') global.cityCleanup();
        if (typeof global.currentGameId !== 'undefined') global.currentGameId = 30;
        if (typeof global.trackRecentGame === 'function') global.trackRecentGame(30);
        var title = document.getElementById('modalGameTitle');
        if (title) title.textContent = 'Hand Tracker';
        injectStyles();
        var body = document.getElementById('modalGameBody');
        if (body) body.innerHTML = buildMarkup();
        cacheUi();
        resize();
        if (window.ResizeObserver && root) {
            resizeObs = new ResizeObserver(resize);
            resizeObs.observe(root);
        }
        if (ui.start) ui.start.addEventListener('click', startCamera);
        if (ui.stop) ui.stop.addEventListener('click', stopCamera);
        if (ui.toggle) ui.toggle.addEventListener('click', function () { showLandmarks = !showLandmarks; if (!showLandmarks && ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height); });

        ensureMediaPipe().then(function () {
            // auto-start if permission already granted
            if (navigator.permissions) {
                navigator.permissions.query({ name: 'camera' }).then(function (p) {
                    if (p.state === 'granted') startCamera();
                }).catch(function () {});
            }
        }).catch(function (e) {
            setStatus('Failed to load hand tracking model: ' + (e && e.message ? e.message : e));
        });

        var modal = document.getElementById('gameModal');
        if (modal) modal.style.display = 'flex';
        document.body.classList.add('in-game');
    }

    global.openHandTrackerGame = open;
    global.handTrackerCleanup = cleanup;
})(window);
