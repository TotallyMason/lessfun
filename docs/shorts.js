/* LessFun Shorts — vertical video feed with owner uploads. */
(function () {
  'use strict';

  var LS_LIKES = 'lessfun_shorts_likes_v1';
  var LS_SAVES = 'lessfun_shorts_saves_v1';
  var MAX_BYTES = 50 * 1024 * 1024;

  var ICON_SOUND = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5H4Z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6"/><path d="M18 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>';
  var ICON_MUTED = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5H4Z"/><path d="m16 9.5 5 5"/><path d="m21 9.5-5 5"/></svg>';

  var state = {
    shorts: [],
    active: 0,
    muted: true,
    loading: false,
    loaded: false,
    error: null,
    observer: null,
    loadToken: 0,
    pendingFile: null,
    pendingMeta: null,
    toastTimer: 0
  };
  var railBound = false;
  var ownerBound = false;

  function el(id) { return document.getElementById(id); }
  function sb() { try { return typeof supabaseClient !== 'undefined' ? supabaseClient : null; } catch (e) { return null; } }
  function isOwnerNow() { try { return typeof isOwner === 'function' && isOwner(); } catch (e) { return false; } }
  function tokenNow() { try { return typeof authToken !== 'undefined' ? authToken : ''; } catch (e) { return ''; } }

  function esc(value) {
    if (typeof escapeHtml === 'function') return escapeHtml(String(value == null ? '' : value));
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function attr(value) {
    if (typeof escapeAttr === 'function') return escapeAttr(String(value == null ? '' : value));
    return esc(value).replace(/'/g, '&#39;');
  }
  function fmtSize(n) {
    if (typeof formatBytes === 'function') return formatBytes(n);
    n = Number(n) || 0;
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
  }
  function isQuickTimeFile(file) {
    if (!file) return false;
    var name = String(file.name || '').toLowerCase();
    var type = String(file.type || '').toLowerCase();
    return type === 'video/quicktime' || /\.(mov|qt)$/.test(name);
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function fmtDate(value) {
    if (!value) return '';
    try {
      return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase();
    } catch (e) { return ''; }
  }
  function readSet(key) {
    try {
      var arr = JSON.parse(localStorage.getItem(key) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) { return new Set(); }
  }
  function writeSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(set))); } catch (e) {}
  }

  function flash(message) {
    var t = el('shortsToast');
    if (!t) return;
    t.textContent = message || '';
    t.classList.add('is-show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { t.classList.remove('is-show'); }, 1900);
  }

  // ---------------------------------------------------------------- feed render

  function emptyHtml() {
    if (state.loading && !state.shorts.length) {
      return '<div class="short-empty is-loading">' +
        '<span class="short-empty-kicker">Shorts</span>' +
        '<h2>Loading Shorts…</h2>' +
      '</div>';
    }
    var owner = isOwnerNow();
    var hint = '';
    if (owner && state.error) {
      hint = '<p class="short-empty-note">Owner setup: run supabase/shorts.sql in Supabase to switch on video uploads.</p>';
    }
    return '<div class="short-empty">' +
      '<span class="short-empty-kicker">Shorts</span>' +
      '<h2>No Shorts yet</h2>' +
      '<p>TotallyMason has not posted any short videos yet. Check back soon.</p>' +
      (owner ? '<button type="button" class="short-empty-upload" onclick="LessFunShorts.openUploader()">Upload a Short</button>' + hint : '') +
    '</div>';
  }

  function cardHtml(short, index) {
    var dashes = '';
    for (var j = 0; j < state.shorts.length; j++) {
      dashes += '<span class="short-dash' + (j === index ? ' is-current' : '') + '"><i></i></span>';
    }
    var title = short.title || 'Untitled';
    var seconds = Math.max(1, Math.round(Number(short.duration) || 0)) || '—';
    return '<article class="short-card" data-index="' + index + '" data-id="' + attr(short.id || '') + '">' +
      '<video class="short-video" src="' + attr(short.video_url || '') + '"' +
        (short.poster_url ? ' poster="' + attr(short.poster_url) + '"' : '') +
        ' playsinline webkit-playsinline loop muted preload="metadata"></video>' +
      '<div class="short-shade" aria-hidden="true"></div>' +
      '<div class="short-top">' +
        '<div class="short-progress">' +
          '<span class="short-count">' + (index + 1) + '/' + state.shorts.length + '</span>' +
          '<div class="short-dashes">' + dashes + '</div>' +
        '</div>' +
        '<h2 class="short-title">' + esc(title) + '</h2>' +
        (short.caption ? '<p class="short-sub">' + esc(short.caption) + '</p>' : '') +
      '</div>' +
      '<button type="button" class="short-mute" aria-label="Unmute" title="Unmute">' + ICON_MUTED + '</button>' +
      '<div class="short-bottom">' +
        '<div class="short-stat"><strong>' + esc(seconds) + '</strong><small>SEC</small></div>' +
        '<div class="short-rule"></div>' +
        '<div class="short-meta">' + esc(short.created_by || 'TotallyMason') + (short.created_at ? ' · ' + esc(fmtDate(short.created_at)) : '') + '</div>' +
      '</div>' +
    '</article>';
  }

  function disconnectObserver() {
    if (state.observer) {
      try { state.observer.disconnect(); } catch (e) {}
      state.observer = null;
    }
  }

  function renderFeed() {
    var feed = el('shortsFeed');
    var rail = el('shortsRail');
    if (!feed) return;
    disconnectObserver();
    if (state.loading && !state.shorts.length) {
      feed.innerHTML = emptyHtml();
    } else if (!state.shorts.length) {
      feed.innerHTML = emptyHtml();
    } else {
      feed.innerHTML = state.shorts.map(cardHtml).join('');
    }
    feed.scrollTop = 0;
    if (rail) rail.classList.toggle('is-hidden', !state.shorts.length);
    if (state.shorts.length) {
      state.active = 0;
      bindVideos();
      setActive(0);
      setupObserver();
    }
  }

  function updateMuteUi() {
    document.querySelectorAll('.short-card').forEach(function (card) {
      var btn = card.querySelector('.short-mute');
      if (!btn) return;
      btn.innerHTML = state.muted ? ICON_MUTED : ICON_SOUND;
      btn.setAttribute('aria-label', state.muted ? 'Unmute' : 'Mute');
      btn.title = state.muted ? 'Unmute' : 'Mute';
      var v = card.querySelector('video');
      if (v) v.muted = state.muted;
    });
  }

  function updateDashes(pct) {
    var cards = document.querySelectorAll('.short-card');
    var card = cards[state.active];
    if (!card) return;
    var dashes = card.querySelectorAll('.short-dash');
    for (var i = 0; i < dashes.length; i++) {
      dashes[i].classList.toggle('is-done', i < state.active);
      if (i === state.active) {
        dashes[i].classList.add('is-current');
        var fill = dashes[i].querySelector('i');
        if (fill && pct != null) fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
      } else if (i > state.active) {
        dashes[i].classList.remove('is-current');
        var f2 = dashes[i].querySelector('i');
        if (f2) f2.style.width = '';
      }
    }
  }

  function setActive(index) {
    var feed = el('shortsFeed');
    if (!feed) return;
    var cards = feed.querySelectorAll('.short-card');
    if (!cards.length) return;
    index = Math.max(0, Math.min(cards.length - 1, index));
    state.active = index;
    cards.forEach(function (card, idx) {
      var v = card.querySelector('video');
      if (idx === index) {
        card.classList.add('is-active');
        if (v) {
          v.muted = state.muted;
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
        }
      } else {
        card.classList.remove('is-active');
        if (v) {
          v.pause();
          try { v.currentTime = 0; } catch (e) {}
        }
      }
    });
    updateDashes(0);
    updateRail();
  }

  function bindVideos() {
    document.querySelectorAll('.short-card').forEach(function (card) {
      var v = card.querySelector('video');
      if (!v) return;
      v.addEventListener('timeupdate', function () {
        if (Number(card.getAttribute('data-index')) !== state.active) return;
        var d = v.duration;
        if (isFinite(d) && d > 0) updateDashes((v.currentTime / d) * 100);
      });
      v.addEventListener('loadedmetadata', function () {
        if (!isFinite(v.duration) || v.duration <= 0) return;
        var idx = Number(card.getAttribute('data-index'));
        var s = state.shorts[idx];
        if (!s || Number(s.duration) > 0) return;
        s.duration = v.duration;
        var stat = card.querySelector('.short-stat strong');
        if (stat) stat.textContent = String(Math.max(1, Math.round(v.duration)));
      });
    });
    updateMuteUi();
  }

  function setupObserver() {
    var feed = el('shortsFeed');
    if (!feed || !('IntersectionObserver' in window)) return;
    state.observer = new IntersectionObserver(function (entries) {
      var best = null;
      entries.forEach(function (entry) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
          if (!best || entry.intersectionRatio > best.intersectionRatio) best = entry;
        }
      });
      if (!best) return;
      var idx = Number(best.target.getAttribute('data-index'));
      if (idx !== state.active) setActive(idx);
    }, { root: feed, threshold: [0.55, 0.75] });
    feed.querySelectorAll('.short-card').forEach(function (card) { state.observer.observe(card); });
  }

  function scrollToShort(index) {
    var feed = el('shortsFeed');
    if (!feed || !state.shorts.length) return;
    index = Math.max(0, Math.min(state.shorts.length - 1, index));
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    feed.scrollTo({ top: index * feed.clientHeight, behavior: reduce ? 'auto' : 'smooth' });
    if (index !== state.active) setActive(index);
  }

  function updateRail() {
    var rail = el('shortsRail');
    if (!rail) return;
    var s = state.shorts[state.active];
    if (!s) { rail.classList.add('is-hidden'); return; }
    rail.classList.remove('is-hidden');
    var likes = readSet(LS_LIKES);
    var saves = readSet(LS_SAVES);
    var liked = likes.has(String(s.id));
    var saved = saves.has(String(s.id));
    var likeBtn = el('shortLikeBtn');
    var saveBtn = el('shortSaveBtn');
    if (likeBtn) {
      likeBtn.classList.toggle('is-on', liked);
      likeBtn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    }
    var likeCount = el('shortLikeCount');
    if (likeCount) likeCount.textContent = String((Number(s.likes) || 0) + (liked ? 1 : 0));
    if (saveBtn) {
      saveBtn.classList.toggle('is-on', saved);
      saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    }
    var saveLabel = el('shortSaveLabel');
    if (saveLabel) saveLabel.textContent = saved ? 'Saved' : 'Save';
  }

  function activeShort() {
    return state.shorts[state.active] || null;
  }

  function copyShortLink() {
    var url = location.href.split('#')[0].split('?')[0] + '?view=shorts';
    function done() { flash('Link copied'); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url); done(); });
      } else { fallbackCopy(url); done(); }
    } catch (e) { flash('Could not copy link'); }
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
  }

  function closeMenu() {
    var menu = el('shortsMenu');
    if (menu) menu.classList.remove('is-open');
  }

  function bindRail() {
    if (railBound) return;
    if (!el('shortsFeed')) return;
    railBound = true;

    el('shortsFeed').addEventListener('click', function (e) {
      if (e.target.closest('button')) return;
      var card = e.target.closest('.short-card');
      if (!card) return;
      var idx = Number(card.getAttribute('data-index'));
      if (idx !== state.active) { scrollToShort(idx); return; }
      var v = card.querySelector('video');
      if (!v) return;
      if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      else v.pause();
    });

    el('shortsFeed').addEventListener('click', function (e) {
      var btn = e.target.closest('.short-mute');
      if (!btn) return;
      state.muted = !state.muted;
      updateMuteUi();
    });

    el('shortsFeed').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); scrollToShort(state.active + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); scrollToShort(state.active - 1); }
    });

    var likeBtn = el('shortLikeBtn');
    if (likeBtn) likeBtn.addEventListener('click', function () {
      var s = activeShort();
      if (!s) return;
      var likes = readSet(LS_LIKES);
      var id = String(s.id);
      var nowLiked;
      if (likes.has(id)) { likes.delete(id); nowLiked = false; } else { likes.add(id); nowLiked = true; }
      writeSet(LS_LIKES, likes);
      updateRail();
      flash(nowLiked ? 'Liked' : 'Like removed');
    });

    var commentBtn = el('shortCommentBtn');
    if (commentBtn) commentBtn.addEventListener('click', function () {
      flash('Comments are not open yet');
    });

    var shareBtn = el('shortShareBtn');
    if (shareBtn) shareBtn.addEventListener('click', copyShortLink);

    var saveBtn = el('shortSaveBtn');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      var s = activeShort();
      if (!s) return;
      var saves = readSet(LS_SAVES);
      var id = String(s.id);
      var nowSaved;
      if (saves.has(id)) { saves.delete(id); nowSaved = false; } else { saves.add(id); nowSaved = true; }
      writeSet(LS_SAVES, saves);
      updateRail();
      flash(nowSaved ? 'Saved to this device' : 'Removed from saved');
    });

    var moreBtn = el('shortMoreBtn');
    if (moreBtn) moreBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = el('shortsMenu');
      if (menu) menu.classList.toggle('is-open');
    });

    var copyBtn = el('shortCopyBtn');
    if (copyBtn) copyBtn.addEventListener('click', function () { closeMenu(); copyShortLink(); });

    var reloadBtn = el('shortReloadBtn');
    if (reloadBtn) reloadBtn.addEventListener('click', function () {
      closeMenu();
      flash('Refreshing Shorts…');
      load(true);
    });

    document.addEventListener('click', function (e) {
      var menu = el('shortsMenu');
      if (menu && menu.classList.contains('is-open') && !e.target.closest('#shortsRail')) closeMenu();
    });
  }

  // ---------------------------------------------------------------- data

  async function load() {
    var token = ++state.loadToken;
    var client = sb();
    if (!client) {
      state.loading = false;
      state.loaded = true;
      state.shorts = [];
      state.error = 'offline';
      renderFeed();
      return;
    }
    state.loading = !state.shorts.length;
    if (state.loading) renderFeed();
    try {
      var res = await client.from('shorts').select('*').order('created_at', { ascending: false }).limit(50);
      if (token !== state.loadToken) return;
      if (res && res.error) {
        if (!state.shorts.length) { state.shorts = []; state.error = res.error.message || 'load'; }
      } else if (res) {
        state.shorts = res.data || [];
        state.error = null;
      }
    } catch (e) {
      if (token !== state.loadToken) return;
      if (!state.shorts.length) { state.shorts = []; state.error = (e && e.message) || 'load'; }
    }
    state.loading = false;
    state.loaded = true;
    renderFeed();
  }

  function enter() {
    document.body.classList.add('is-shorts-open');
    bindRail();
    if (state.shorts.length) {
      renderFeed();
    } else {
      state.loading = true;
      renderFeed();
    }
    load();
  }

  function leave() {
    document.body.classList.remove('is-shorts-open');
    closeMenu();
    disconnectObserver();
    document.querySelectorAll('.short-card video').forEach(function (v) {
      try { v.pause(); } catch (e) {}
    });
  }

  // ---------------------------------------------------------------- owner uploads

  function setOwnerStatus(message, isError, isOk) {
    var node = el('shortUploadStatus');
    if (!node) return;
    node.textContent = message || '';
    node.className = 'shorts-owner-status' + (isError ? ' is-error' : '') + (isOk ? ' is-ok' : '');
  }

  function inspectVideo(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      var done = false;
      function fail() {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        reject(new Error('Could not read that video'));
      }
      function ok(posterBlob) {
        if (done) return;
        done = true;
        resolve({
          duration: isFinite(v.duration) ? v.duration : 0,
          posterBlob: posterBlob || null,
          objectUrl: url
        });
      }
      var timer = setTimeout(function () {
        if (!v.videoWidth) fail(); else ok(null);
      }, 6000);
      v.preload = 'auto';
      v.muted = true;
      v.playsInline = true;
      v.onerror = function () { clearTimeout(timer); fail(); };
      v.onloadedmetadata = function () {
        clearTimeout(timer);
        var d = isFinite(v.duration) ? v.duration : 0;
        var finished = false;
        function finish(blob) { if (finished) return; finished = true; ok(blob); }
        v.onseeked = function () {
          try {
            var w = v.videoWidth || 720;
            var h = v.videoHeight || 1280;
            var scale = Math.min(1, 720 / w);
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * scale));
            canvas.height = Math.max(1, Math.round(h * scale));
            canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(function (blob) { finish(blob); }, 'image/jpeg', 0.82);
            setTimeout(function () { finish(null); }, 1500);
          } catch (e) { finish(null); }
        };
        v.onerror = function () { finish(null); };
        try { v.currentTime = Math.min(0.15, Math.max(0, d * 0.05)); } catch (e) { finish(null); }
      };
      v.src = url;
    });
  }

  function mediaRecorderTarget() {
    if (typeof MediaRecorder === 'undefined') return null;
    var types = [
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (var i = 0; i < types.length; i++) {
      var supported = false;
      try { supported = MediaRecorder.isTypeSupported(types[i]); } catch (e) { supported = false; }
      if (supported) {
        return {
          mime: types[i],
          type: types[i].split(';')[0],
          ext: types[i].indexOf('video/mp4') === 0 ? 'mp4' : 'webm'
        };
      }
    }
    return null;
  }

  function convertQuickTime(file, onProgress) {
    return new Promise(function (resolve, reject) {
      if (typeof MediaRecorder === 'undefined') { reject(new Error('Video conversion is not supported in this browser')); return; }
      var target = mediaRecorderTarget();
      if (!target) { reject(new Error('This browser cannot record video')); return; }
      var url = URL.createObjectURL(file);
      var video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      video.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
      document.body.appendChild(video);
      var stream = null;
      var recorder = null;
      var chunks = [];
      var timer = 0;
      var done = false;
      function stopTracks() {
        try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) {}
        try { video.pause(); } catch (e) {}
        try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      }
      function removeEl() {
        try { video.removeAttribute('src'); video.load(); } catch (e) {}
        if (video.parentNode) video.parentNode.removeChild(video);
        URL.revokeObjectURL(url);
      }
      function fail(message, cannotRead) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        stopTracks();
        removeEl();
        var err = new Error(message || 'QuickTime conversion failed');
        if (cannotRead) err.cannotRead = true;
        reject(err);
      }
      timer = setTimeout(function () { fail('QuickTime conversion timed out'); }, 30000);
      video.onerror = function () { fail('This browser cannot read that QuickTime movie', true); };
      video.onloadedmetadata = function () {
        if (done) return;
        var duration = isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        clearTimeout(timer);
        timer = setTimeout(function () { fail('QuickTime conversion timed out'); }, Math.max(45000, duration * 4000 + 30000));
        try {
          stream = video.captureStream ? video.captureStream() : (video.mozCaptureStream ? video.mozCaptureStream() : null);
          if (!stream) throw new Error('Video capture is not supported in this browser');
          var opts = { mimeType: target.mime };
          try {
            var pixels = (video.videoWidth || 1080) * (video.videoHeight || 1920);
            opts.videoBitsPerSecond = Math.max(2500000, Math.min(12000000, Math.round(pixels * 0.09)));
            opts.audioBitsPerSecond = 128000;
            recorder = new MediaRecorder(stream, opts);
          } catch (optErr) {
            recorder = new MediaRecorder(stream, { mimeType: target.mime });
          }
          recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          recorder.onerror = function () { fail('QuickTime conversion failed'); };
          recorder.onstop = function () {
            if (done) return;
            if (!chunks.length) { fail('QuickTime conversion produced no video'); return; }
            done = true;
            clearTimeout(timer);
            var blob = new Blob(chunks, { type: target.type });
            try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
            try { video.pause(); } catch (e) {}
            if (video.parentNode) video.parentNode.removeChild(video);
            URL.revokeObjectURL(url);
            if (onProgress) onProgress(1);
            resolve({ blob: blob, ext: target.ext, type: target.type, duration: duration });
          };
          video.ontimeupdate = function () {
            if (onProgress && duration > 0) onProgress(Math.max(0, Math.min(0.99, video.currentTime / duration)));
          };
          video.onended = function () {
            clearTimeout(timer);
            if (recorder && recorder.state !== 'inactive') {
              try { recorder.stop(); } catch (e) { fail('QuickTime conversion failed'); }
            }
          };
          recorder.start(250);
          var p = video.play();
          if (p && p.catch) p.catch(function () { fail('Could not play the QuickTime movie for conversion'); });
        } catch (e) {
          fail((e && e.message) || 'QuickTime conversion failed');
        }
      };
      video.src = url;
    });
  }

  function renderOwnerPreview() {
    var preview = el('shortUploadPreview');
    if (!preview) return;
    if (!state.pendingFile) { preview.innerHTML = ''; return; }
    if (!state.pendingMeta) { preview.innerHTML = '<span class="shorts-owner-loading">Reading video…</span>'; return; }
    var extra = isQuickTimeFile(state.pendingFile) ? ' · QuickTime (converts to MP4 on upload)' : '';
    preview.innerHTML =
      '<video class="shorts-owner-preview-video" src="' + attr(state.pendingMeta.objectUrl) + '" controls muted playsinline></video>' +
      '<div class="shorts-owner-filemeta">' + esc(state.pendingFile.name) + ' · ' + esc(fmtSize(state.pendingFile.size)) + ' · ' + esc(fmtDuration(state.pendingMeta.duration)) + esc(extra) + '</div>';
  }

  async function uploadShort() {
    if (!isOwnerNow()) { setOwnerStatus('Only TotallyMason can upload Shorts.', true); return; }
    var titleInput = el('shortUploadTitle');
    var captionInput = el('shortUploadCaption');
    var title = titleInput ? titleInput.value.trim() : '';
    var caption = captionInput ? captionInput.value.trim() : '';
    var file = state.pendingFile;
    if (!title) { setOwnerStatus('Add a title first.', true); if (titleInput) titleInput.focus(); return; }
    if (!file) { setOwnerStatus('Choose a video file first.', true); return; }
    if (file.size > MAX_BYTES) { setOwnerStatus('That video is ' + fmtSize(file.size) + '. The limit is 50 MB.', true); return; }
    var client = sb();
    if (!client) { setOwnerStatus('Supabase is unavailable. Check your connection.', true); return; }
    var btn = el('shortUploadBtn');
    if (btn) btn.disabled = true;
    setOwnerStatus('Preparing video…', false);
    try {
      var meta = state.pendingMeta;
      if (!meta) {
        meta = await inspectVideo(file);
        state.pendingMeta = meta;
        renderOwnerPreview();
      }
      var ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
      var uploadBlob = file;
      var uploadType = file.type || ('video/' + ext);
      var uploadExt = ext;
      if (isQuickTimeFile(file)) {
        try {
          setOwnerStatus('Converting QuickTime movie…', false);
          var converted = await convertQuickTime(file, function (pct) {
            setOwnerStatus('Converting QuickTime movie… ' + Math.round(pct * 100) + '% (plays through once)', false);
          });
          if (converted.blob.size > MAX_BYTES) {
            throw new Error('Converted video is ' + fmtSize(converted.blob.size) + '. The limit is 50 MB.');
          }
          uploadBlob = converted.blob;
          uploadType = converted.type;
          uploadExt = converted.ext;
        } catch (convErr) {
          if (convErr && convErr.cannotRead) {
            throw new Error('This browser could not read that QuickTime movie. Try exporting it as MP4.');
          }
          if (convErr && /limit is 50 MB/.test(convErr.message || '')) throw convErr;
          setOwnerStatus('Could not convert this QuickTime movie; uploading the original file…', false);
          uploadBlob = file;
          uploadType = file.type || 'video/quicktime';
          uploadExt = ext;
        }
      }
      var id = 'short-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      var videoPath = id + '.' + uploadExt;
      var headers = tokenNow() ? { 'x-lessfun-token': tokenNow() } : {};
      setOwnerStatus('Uploading ' + uploadExt.toUpperCase() + ' video…', false);
      var up = await client.storage.from('shorts').upload(videoPath, uploadBlob, {
        cacheControl: '31536000',
        upsert: false,
        contentType: uploadType,
        headers: headers
      });
      if (up && up.error) throw new Error(up.error.message || 'Video upload failed');
      var posterPath = null;
      var posterUrl = null;
      if (meta.posterBlob) {
        setOwnerStatus('Uploading cover…', false);
        var coverPath = id + '.jpg';
        var pp = await client.storage.from('shorts').upload(coverPath, meta.posterBlob, {
          cacheControl: '31536000',
          upsert: false,
          contentType: 'image/jpeg',
          headers: headers
        });
        if (pp && !pp.error) {
          posterPath = coverPath;
          var pubP = client.storage.from('shorts').getPublicUrl(coverPath);
          posterUrl = pubP && pubP.data ? pubP.data.publicUrl : null;
        }
      }
      var pubV = client.storage.from('shorts').getPublicUrl(videoPath);
      var videoUrl = pubV && pubV.data ? pubV.data.publicUrl : '';
      setOwnerStatus('Saving Short…', false);
      var ins = await client.from('shorts').insert({
        title: title,
        caption: caption,
        video_path: videoPath,
        poster_path: posterPath,
        video_url: videoUrl,
        poster_url: posterUrl,
        duration: meta.duration || 0,
        created_by: 'TotallyMason'
      });
      if (ins && ins.error) {
        try { await client.storage.from('shorts').remove([videoPath].concat(posterPath ? [posterPath] : [])); } catch (e) {}
        throw new Error(ins.error.message || 'Could not save Short');
      }
      setOwnerStatus('Short published! It is live in the Shorts tab.', false, true);
      if (titleInput) titleInput.value = '';
      if (captionInput) captionInput.value = '';
      var fileInput = el('shortUploadFile');
      if (fileInput) fileInput.value = '';
      var preview = el('shortUploadPreview');
      if (preview) preview.innerHTML = '';
      state.pendingFile = null;
      state.pendingMeta = null;
      state.shorts = [];
      renderOwnerPanel();
      if (typeof currentView !== 'undefined' && currentView === 'shorts') load();
    } catch (e) {
      setOwnerStatus('Upload failed: ' + ((e && e.message) || 'unknown error'), true);
    }
    if (btn) btn.disabled = false;
  }

  function deleteShort(id, videoPath, posterPath) {
    if (!isOwnerNow()) return;
    if (!confirm('Delete this Short for everyone?')) return;
    var client = sb();
    if (!client) { setOwnerStatus('Supabase is unavailable.', true); return; }
    setOwnerStatus('Deleting…', false);
    client.from('shorts').delete().eq('id', id).then(async function (res) {
      if (res && res.error) {
        setOwnerStatus('Could not delete: ' + (res.error.message || 'error'), true);
        return;
      }
      var paths = [videoPath, posterPath].filter(Boolean);
      if (paths.length) { try { await client.storage.from('shorts').remove(paths); } catch (e) {} }
      setOwnerStatus('Deleted.', false, true);
      state.shorts = [];
      renderOwnerPanel();
      if (typeof currentView !== 'undefined' && currentView === 'shorts') load();
    }).catch(function (e) {
      setOwnerStatus('Could not delete: ' + ((e && e.message) || 'error'), true);
    });
  }

  function renderOwnerPanel() {
    if (!isOwnerNow()) return;
    var list = el('shortsOwnerList');
    if (!list) return;
    var client = sb();
    if (!client) {
      list.innerHTML = '<p class="debug-empty">Supabase is unavailable. Check your connection.</p>';
      return;
    }
    list.innerHTML = '<p class="debug-empty">Loading Shorts…</p>';
    client.from('shorts').select('*').order('created_at', { ascending: false }).then(function (res) {
      if (res && res.error) {
        list.innerHTML = '<p class="debug-empty">Could not load Shorts: ' + esc(res.error.message || 'error') + '. Run supabase/shorts.sql.</p>';
        return;
      }
      var rows = (res && res.data) || [];
      if (!rows.length) {
        list.innerHTML = '<p class="debug-empty">No Shorts uploaded yet.</p>';
        return;
      }
      list.innerHTML = rows.map(function (s) {
        return '<div class="shorts-owner-row">' +
          (s.poster_url
            ? '<img class="shorts-owner-thumb" src="' + attr(s.poster_url) + '" alt="">'
            : '<div class="shorts-owner-thumb" aria-hidden="true"></div>') +
          '<div class="shorts-owner-info">' +
            '<strong>' + esc(s.title || 'Untitled') + '</strong>' +
            '<small>' + esc(s.caption || 'No subtitle') + ' · ' + esc(fmtDuration(s.duration)) + ' · ' + esc(fmtDate(s.created_at)) + '</small>' +
          '</div>' +
          '<button type="button" class="debug-tool-btn danger shorts-owner-del" data-id="' + attr(s.id) + '" data-video="' + attr(s.video_path || '') + '" data-poster="' + attr(s.poster_path || '') + '">Delete</button>' +
        '</div>';
      }).join('');
      list.querySelectorAll('.shorts-owner-del').forEach(function (btn) {
        btn.addEventListener('click', function () {
          deleteShort(btn.getAttribute('data-id'), btn.getAttribute('data-video'), btn.getAttribute('data-poster'));
        });
      });
    }).catch(function (e) {
      list.innerHTML = '<p class="debug-empty">Could not load Shorts: ' + esc((e && e.message) || 'error') + '</p>';
    });
  }

  function bindOwnerForm() {
    if (ownerBound) return;
    var fileInput = el('shortUploadFile');
    if (!fileInput) return;
    ownerBound = true;
    fileInput.addEventListener('change', async function () {
      state.pendingFile = (fileInput.files && fileInput.files[0]) || null;
      state.pendingMeta = null;
      renderOwnerPreview();
      if (!state.pendingFile) return;
      try {
        state.pendingMeta = await inspectVideo(state.pendingFile);
        if (state.pendingFile === fileInput.files[0]) renderOwnerPreview();
      } catch (e) {
        var preview = el('shortUploadPreview');
        if (preview) preview.innerHTML = '<span class="shorts-owner-loading is-error">Could not read that video. Try an MP4 or QuickTime (.mov) file.</span>';
      }
    });
    var btn = el('shortUploadBtn');
    if (btn) btn.addEventListener('click', uploadShort);
  }

  function openUploader() {
    try {
      if (typeof openOwnerDebug === 'function') openOwnerDebug();
      if (typeof showDebugTab === 'function') showDebugTab('shorts');
    } catch (e) {}
  }

  function init() {
    bindRail();
    bindOwnerForm();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.LessFunShorts = {
    enter: enter,
    leave: leave,
    load: load,
    openUploader: openUploader,
    renderOwnerPanel: renderOwnerPanel
  };
})();
