/* LessFun — uso! · tap the beat, hit the pitch */
(function (global) {
    'use strict';

    var STYLE_ID = 'rhythmStyles';
    var root = null;
    var container = null;
    var audioCtx = null;
    var audioBuffer = null;
    var sourceNode = null;
    var analyser = null;
    var gainNode = null;
    var rafId = 0;
    var playing = false;
    var startTime = 0;       // audioCtx time when playback started
    var offset = 0;          // paused offset
    var notes = [];          // {lane, hitTime, hit, missed}
    var score = 0;
    var combo = 0;
    var maxCombo = 0;
    var lastSpawn = 0;
    var rmsHistory = [];
    var bandEdges = null;

    // Even pitch lanes: log-spaced FFT edges so every lane covers a usable range.
    // A linear split put all the music in lane 0 and near-silence in lanes 2-3.
    function buildBandEdges(binCount) {
        var minBin = 1;
        var maxBin = Math.max(minBin + lanes, Math.round(binCount * 0.78));
        var edges = [minBin];
        for (var l = 1; l <= lanes; l++) {
            edges.push(Math.round(minBin * Math.pow(maxBin / minBin, l / lanes)));
        }
        return edges;
    }
    var bandHistory = [];
    var lanes = 4;
    var laneKeys = ['a', 's', 'k', 'l'];
    var touchDown = [false, false, false, false];
    var keyDown = [false, false, false, false];
    var currentSongName = 'Bad Apple!!';

    var PRELOADED = [
        { name: 'Bad Apple!!', url: 'audio/bad-apple.mp3' }
    ];

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
.rhythm-wrap{position:absolute;inset:0;overflow:hidden;background:linear-gradient(180deg,#0b0f1a 0%,#151a2e 60%,#1f2540 100%);font-family:"Segoe UI",system-ui,-apple-system,sans-serif;color:#eaf4fb;display:flex;flex-direction:column}
.rhythm-top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:rgba(0,0,0,.35);border-bottom:1px solid rgba(255,255,255,.08);flex-wrap:wrap}
.rhythm-top h2{margin:0;font-size:16px;font-weight:900;letter-spacing:-.02em}
.rhythm-top .meta{font-size:11px;opacity:.7}
.rhythm-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.rhythm-controls button,.rhythm-controls label{border:0;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.1);color:#eaf4fb;font:inherit;font-size:11px;font-weight:800;cursor:pointer}
.rhythm-controls button.primary{background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d}
.rhythm-controls input[type=file]{display:none}
.rhythm-song{font-size:11px;opacity:.8;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rhythm-stage{position:relative;flex:1;overflow:hidden;touch-action:none}
.rhythm-lanes{position:absolute;inset:0;display:grid;grid-template-columns:repeat(4,1fr)}
.rhythm-lane{position:relative;border-left:1px solid rgba(255,255,255,.06);border-right:1px solid rgba(255,255,255,.06)}
.rhythm-hitzone{position:absolute;left:0;right:0;bottom:70px;height:6px;background:rgba(255,255,255,.15)}
.rhythm-note{position:absolute;height:30px;border-radius:8px;box-shadow:0 0 14px rgba(127,216,255,.6);pointer-events:none;transform:translateY(-50%)}
.rhythm-note.l0{background:linear-gradient(135deg,#ff6b6b,#ff3b4d)}
.rhythm-note.l1{background:linear-gradient(135deg,#ffd166,#ff9d5c)}
.rhythm-note.l2{background:linear-gradient(135deg,#7dffb0,#2aa9d8)}
.rhythm-note.l3{background:linear-gradient(135deg,#c084fc,#7fd8ff)}
.rhythm-buttons{position:absolute;left:0;right:0;bottom:0;height:70px;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:6px;box-sizing:border-box}
.rhythm-btn{border:0;border-radius:14px;background:rgba(255,255,255,.08);color:#eaf4fb;font:inherit;font-size:13px;font-weight:900;cursor:pointer;user-select:none;-webkit-user-select:none;transition:transform .08s,background .08s}
.rhythm-btn:active,.rhythm-btn.is-down{transform:scale(.94);background:rgba(127,216,255,.35)}
.rhythm-btn .hint{display:block;font-size:9px;opacity:.6;margin-top:2px}
.rhythm-hud{position:absolute;top:10px;left:50%;transform:translateX(-50%);text-align:center;pointer-events:none}
.rhythm-hud .score{font-size:22px;font-weight:900}
.rhythm-hud .combo{font-size:12px;opacity:.8;margin-top:2px}
.rhythm-hud .rating{font-size:14px;font-weight:900;margin-top:4px;min-height:18px}
.rhythm-overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(3,6,10,.7);backdrop-filter:blur(6px)}
.rhythm-overlay h3{margin:0;font-size:22px;font-weight:900}
.rhythm-overlay p{margin:0;font-size:12px;opacity:.8;max-width:320px;text-align:center}
.rhythm-overlay button{border:0;padding:10px 18px;border-radius:12px;background:linear-gradient(180deg,#7fd8ff,#2aa9d8);color:#05232d;font:inherit;font-size:12px;font-weight:900;cursor:pointer}
`;
        document.head.appendChild(style);
    }

    function el(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    }

    function open(containerEl) {
        container = containerEl;
        injectStyles();
        buildUI();
        ensureAudio();
    }

    function close() {
        stop();
        if (root && root.parentNode) root.parentNode.removeChild(root);
        root = null; container = null;
        notes = [];
    }

    function ensureAudio() {
        if (!audioCtx) {
            try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
        }
    }

    function buildUI() {
        root = el('div', 'rhythm-wrap');
        var top = el('div', 'rhythm-top');
        top.innerHTML = '<h2>uso!</h2><div class="meta">Tap when the volume spikes · different pitches = different lanes</div>';
        var controls = el('div', 'rhythm-controls');
        var playBtn = el('button', 'primary', 'Play');
        playBtn.id = 'rdPlay';
        var fileLabel = el('label', '', 'Load song');
        var fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'audio/*';
        fileLabel.appendChild(fileInput);
        var songSel = document.createElement('select');
        songSel.style.cssText = 'padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.1);color:#eaf4fb;border:0;font:inherit;font-size:11px;font-weight:800';
        PRELOADED.forEach(function (s, i) { var o = document.createElement('option'); o.value = s.url; o.textContent = s.name; songSel.appendChild(o); });
        var songName = el('div', 'rhythm-song', currentSongName);
        controls.appendChild(playBtn);
        controls.appendChild(fileLabel);
        controls.appendChild(songSel);
        controls.appendChild(songName);
        top.appendChild(controls);
        root.appendChild(top);

        var stage = el('div', 'rhythm-stage');
        var lanesWrap = el('div', 'rhythm-lanes');
        for (var i = 0; i < lanes; i++) {
            var lane = el('div', 'rhythm-lane');
            lane.appendChild(el('div', 'rhythm-hitzone'));
            lanesWrap.appendChild(lane);
        }
        stage.appendChild(lanesWrap);
        var hud = el('div', 'rhythm-hud');
        hud.innerHTML = '<div class="score">0</div><div class="combo">combo 0</div><div class="rating"></div>';
        stage.appendChild(hud);
        var btns = el('div', 'rhythm-buttons');
        var labels = ['A · bass', 'S · low', 'K · mid', 'L · high'];
        for (var i = 0; i < lanes; i++) {
            var b = el('button', 'rhythm-btn', labels[i] + '<span class="hint">' + laneKeys[i].toUpperCase() + '</span>');
            b.dataset.lane = i;
            (function (lane) {
                b.addEventListener('pointerdown', function (e) { e.preventDefault(); pressLane(lane); });
                b.addEventListener('pointerup', function () { releaseLane(lane); });
                b.addEventListener('pointercancel', function () { releaseLane(lane); });
            })(i);
            btns.appendChild(b);
        }
        stage.appendChild(btns);
        root.appendChild(stage);

        var overlay = el('div', 'rhythm-overlay');
        overlay.innerHTML = '<h3>uso!</h3><p>Load a song (or use Bad Apple!!), then press Play. Hit notes when they reach the line. Lanes: A (bass) · S (low) · K (mid) · L (high).</p><button id="rdStart">Start</button>';
        root.appendChild(overlay);

        container.appendChild(root);

        // events
        playBtn.addEventListener('click', function () {
            if (playing) pause(); else play();
        });
        fileInput.addEventListener('change', function (e) {
            var f = e.target.files && e.target.files[0];
            if (f) loadFile(f);
        });
        songSel.addEventListener('change', function () {
            loadUrl(songSel.value, songSel.options[songSel.selectedIndex].text);
        });
        document.getElementById('rdStart').addEventListener('click', function () {
            overlay.style.display = 'none';
            if (!audioBuffer) loadUrl(PRELOADED[0].url, PRELOADED[0].name);
        });

        // keyboard
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        // load default
        loadUrl(PRELOADED[0].url, PRELOADED[0].name);
    }

    function loadFile(file) {
        var reader = new FileReader();
        reader.onload = function (e) {
            decodeArrayBuffer(e.target.result, file.name);
        };
        reader.readAsArrayBuffer(file);
    }

    function loadUrl(url, name) {
        currentSongName = name || 'Song';
        var nameEl = root.querySelector('.rhythm-song');
        if (nameEl) nameEl.textContent = currentSongName;
        fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
            decodeArrayBuffer(buf, currentSongName);
        }).catch(function (e) { console.warn('load failed', e); });
    }

    function decodeArrayBuffer(buf, name) {
        ensureAudio();
        if (!audioCtx) return;
        audioCtx.decodeAudioData(buf.slice(0), function (decoded) {
            audioBuffer = decoded;
            currentSongName = name;
            var nameEl = root && root.querySelector('.rhythm-song');
            if (nameEl) nameEl.textContent = currentSongName;
            resetGame();
        }, function (e) { console.warn('decode failed', e); });
    }

    function resetGame() {
        stop();
        notes = [];
        score = 0;
        combo = 0;
        maxCombo = 0;
        offset = 0;
        updateHUD();
        clearNotes();
    }

    function play() {
        if (!audioBuffer || !audioCtx) return;
        if (audioCtx.state === 'suspended') audioCtx.resume();
        stopSource();
        sourceNode = audioCtx.createBufferSource();
        sourceNode.buffer = audioBuffer;
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.6;
        gainNode = audioCtx.createGain();
        gainNode.gain.value = 1;
        sourceNode.connect(analyser);
        analyser.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        sourceNode.start(0, offset);
        startTime = audioCtx.currentTime - offset;
        playing = true;
        lastSpawn = 0;
        rmsHistory = [];
        bandHistory = [];
        notes = [];
        sourceNode.onended = function () { onEnded(); };
        loop();
        var pb = document.getElementById('rdPlay');
        if (pb) pb.textContent = 'Pause';
    }

    function pause() {
        if (!playing) return;
        offset = audioCtx.currentTime - startTime;
        stopSource();
        playing = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        var pb = document.getElementById('rdPlay');
        if (pb) pb.textContent = 'Play';
    }

    function stop() {
        pause();
        offset = 0;
    }

    function stopSource() {
        if (sourceNode) {
            try { sourceNode.stop(); } catch (e) {}
            try { sourceNode.disconnect(); } catch (e) {}
            sourceNode = null;
        }
        if (analyser) { try { analyser.disconnect(); } catch (e) {} analyser = null; }
        if (gainNode) { try { gainNode.disconnect(); } catch (e) {} gainNode = null; }
    }

    function onEnded() {
        playing = false;
        offset = 0;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        var pb = document.getElementById('rdPlay');
        if (pb) pb.textContent = 'Play';
        showOverlay('Finished!', 'Score ' + score + ' · max combo ' + maxCombo, 'Play again');
    }

    function loop() {
        if (!playing) return;
        var now = audioCtx.currentTime - startTime;
        // analyze
        if (analyser) {
            var freq = new Uint8Array(analyser.frequencyBinCount);
            var time = new Uint8Array(analyser.fftSize);
            analyser.getByteFrequencyData(freq);
            analyser.getByteTimeDomainData(time);
            // RMS
            var sum = 0;
            for (var i = 0; i < time.length; i++) { var v = (time[i] - 128) / 128; sum += v * v; }
            var rms = Math.sqrt(sum / time.length);
            rmsHistory.push(rms);
            if (rmsHistory.length > 40) rmsHistory.shift();
            var avg = 0;
            for (var i = 0; i < rmsHistory.length; i++) avg += rmsHistory[i];
            avg /= rmsHistory.length || 1;
            // spawn on beat
            if (!bandHistory.length) { for (var h = 0; h < lanes; h++) bandHistory.push([]); }
            if (!bandEdges || bandEdges.length !== lanes + 1 || bandEdges[lanes] > freq.length) bandEdges = buildBandEdges(freq.length);
            var bandEnergy = [];
            for (var l = 0; l < lanes; l++) {
                var lo = bandEdges[l], hiB = bandEdges[l + 1], e = 0;
                for (var b = lo; b < hiB && b < freq.length; b++) e += freq[b];
                // average per bin so the wider top bands don't outweigh the narrow bass band
                bandEnergy.push(e / Math.max(1, hiB - lo));
            }
            // track per-band history for onset detection
            var bandAvg = [];
            for (var l = 0; l < lanes; l++) {
                bandHistory[l].push(bandEnergy[l]);
                if (bandHistory[l].length > 30) bandHistory[l].shift();
                var ba = 0;
                for (var i = 0; i < bandHistory[l].length; i++) ba += bandHistory[l][i];
                ba /= bandHistory[l].length || 1;
                bandAvg.push(ba);
            }
            var threshold = Math.max(0.08, avg * 1.5);
            if (rms > threshold && now - lastSpawn > 0.16) {
                var lead = 1.35;
                // each lane reacts to its own pitch range, so mid/high lanes fire as often as bass;
                // rank by rise over that band's own average, not absolute loudness
                var candidates = [];
                for (var l = 0; l < lanes; l++) {
                    var rise = bandEnergy[l] / Math.max(2, bandAvg[l]);
                    if (bandEnergy[l] > 3 && rise > 1.1) candidates.push({ lane: l, rise: rise });
                }
                candidates.sort(function (a, b) { return b.rise - a.rise; });
                candidates = candidates.slice(0, 2).map(function (c) { return c.lane; });
                if (!candidates.length) {
                    var lane = 0, bestE = bandEnergy[0];
                    for (var l = 1; l < lanes; l++) { if (bandEnergy[l] > bestE) { bestE = bandEnergy[l]; lane = l; } }
                    candidates.push(lane);
                }
                for (var c = 0; c < candidates.length; c++) {
                    notes.push({ lane: candidates[c], hitTime: now + lead, hit: false, missed: false });
                }
                lastSpawn = now;
            }
        }
        // update notes: remove missed
        var hitY = 0.82; // fraction of stage height
        for (var i = notes.length - 1; i >= 0; i--) {
            var n = notes[i];
            if (n.hit || n.missed) continue;
            if (now > n.hitTime + 0.22) { n.missed = true; combo = 0; updateHUD(); }
        }
        renderNotes(now);
        rafId = requestAnimationFrame(loop);
    }

    function renderNotes(now) {
        // remove old note elements
        var stage = root && root.querySelector('.rhythm-stage');
        if (!stage) return;
        var existing = stage.querySelectorAll('.rhythm-note');
        for (var i = 0; i < existing.length; i++) existing[i].parentNode.removeChild(existing[i]);
        var lead = 1.35;
        var h = stage.clientHeight || 400;
        for (var i = 0; i < notes.length; i++) {
            var n = notes[i];
            if (n.hit || n.missed) continue;
            var tLeft = n.hitTime - now;
            var frac = 1 - (tLeft / lead);
            if (frac < 0 || frac > 1.05) continue;
            var y = frac * (h - 90) + 20;
            var laneWidth = stage.clientWidth / lanes;
            var note = el('div', 'rhythm-note l' + n.lane, '');
            note.style.left = (n.lane * laneWidth + 4) + 'px';
            note.style.width = (laneWidth - 8) + 'px';
            note.style.top = y + 'px';
            stage.appendChild(note);
        }
    }

    function pressLane(lane) {
        if (!playing) return;
        var now = audioCtx.currentTime - startTime;
        // find nearest unhit note in lane within window
        var best = null, bestDt = 0.22;
        for (var i = 0; i < notes.length; i++) {
            var n = notes[i];
            if (n.lane !== lane || n.hit || n.missed) continue;
            var dt = Math.abs(n.hitTime - now);
            if (dt < bestDt) { bestDt = dt; best = n; }
        }
        var btns = root && root.querySelectorAll('.rhythm-btn');
        if (btns && btns[lane]) btns[lane].classList.add('is-down');
        if (best) {
            best.hit = true;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
            var pts = Math.round(100 * (1 - bestDt / 0.22));
            if (pts < 10) pts = 10;
            score += pts + combo * 2;
            var rating = bestDt < 0.06 ? 'PERFECT' : (bestDt < 0.12 ? 'GOOD' : 'OK');
            showRating(rating);
        } else {
            combo = 0;
            showRating('MISS');
        }
        updateHUD();
    }

    function releaseLane(lane) {
        var btns = root && root.querySelectorAll('.rhythm-btn');
        if (btns && btns[lane]) btns[lane].classList.remove('is-down');
    }

    function showRating(text) {
        var r = root && root.querySelector('.rating');
        if (r) { r.textContent = text; clearTimeout(r._t); r._t = setTimeout(function () { r.textContent = ''; }, 400); }
    }

    function updateHUD() {
        if (!root) return;
        var s = root.querySelector('.score');
        var c = root.querySelector('.combo');
        if (s) s.textContent = score;
        if (c) c.textContent = 'combo ' + combo;
    }

    function showOverlay(title, text, btnLabel) {
        if (!root) return;
        var ov = root.querySelector('.rhythm-overlay');
        if (!ov) return;
        ov.style.display = 'flex';
        ov.innerHTML = '<h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(text) + '</p><button id="rdStart2">' + escapeHtml(btnLabel || 'OK') + '</button>';
        var b = document.getElementById('rdStart2');
        if (b) b.addEventListener('click', function () {
            ov.style.display = 'none';
            resetGame();
            if (audioBuffer) play();
        });
    }

    function onKeyDown(e) {
        if (!root) return;
        var key = (e.key || '').toLowerCase();
        var idx = laneKeys.indexOf(key);
        if (idx >= 0 && !keyDown[idx]) {
            keyDown[idx] = true;
            pressLane(idx);
            e.preventDefault();
        }
    }

    function onKeyUp(e) {
        if (!root) return;
        var key = (e.key || '').toLowerCase();
        var idx = laneKeys.indexOf(key);
        if (idx >= 0) {
            keyDown[idx] = false;
            releaseLane(idx);
        }
    }

    function clearNotes() {
        if (!root) return;
        var stage = root.querySelector('.rhythm-stage');
        if (!stage) return;
        var existing = stage.querySelectorAll('.rhythm-note');
        for (var i = 0; i < existing.length; i++) existing[i].parentNode.removeChild(existing[i]);
    }

    global.RhythmDance = { open: open, close: close };
})(window);
