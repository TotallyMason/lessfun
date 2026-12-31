// Screens and the game-show flow: songs -> play -> results. Opens straight onto the song list.
import { settings, saveSettings, loadJSON, saveJSON } from './settings.js';
import * as A from './audio.js';
import * as FX from './fx.js';
import { analyze, ANALYSIS_VERSION } from './analyzer.js';
import * as Lib from './library.js';
import { Game } from './game.js';

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DIFF_NAMES = { easy: 'Easy', normal: 'Medium', hard: 'Hard' };
const RESULT_TITLES = ['', 'GOOD EFFORT!', 'NICE TRY!', 'GREAT JOB!', 'AMAZING!', 'SUPERSTAR!'];
const TIPS = [
  'Tap right on each note as it crosses the tap line! Too soon is EARLY.',
  'Long notes with a tail stop under your finger - hold on for bonus points!',
  'Keyboard players: use D F J K or the arrow keys.',
  'Every 10 in a row makes your points bigger!',
  'Keep a long combo to trigger FEVER!',
  'Listen to the beat - the notes follow the music.',
  'Using Bluetooth speakers? Set "Sound delay" in ⚙️ settings.',
];

const state = {
  diff: loadJSON('bb_diff', 'easy'),
  songs: [],
  selected: null,
  current: null,   // { song, buffer, analysis, diff }
  busy: false,
  previewId: null,
  previewToken: 0,
  resultsToken: 0,
  unit: 'all',
};

const UNIT_TINTS = {
  virtual: '#d9f4ff', leoneed: '#e2e9ff', mmj: '#ffe3f0',
  vbs: '#ffe7dc', wxs: '#fff6d8', niigo: '#ece4ff', other: '#ffe8f3',
};

// ---------------------------------------------------------------- screens

function show(id) {
  if (id !== 'songs') stopPreview();
  const next = document.getElementById('screen-' + id);
  const prev = document.querySelector('.screen.active');
  const forward = !prev || prev === next || id !== 'songs';
  document.querySelectorAll('.screen').forEach((s) => {
    if (s === next) {
      s.classList.remove('leaving', 'leave-left', 'leave-right', forward ? 'enter-left' : 'enter-right');
      s.classList.add('active', forward ? 'enter-right' : 'enter-left');
      void s.offsetWidth;
    } else if (s === prev) {
      s.classList.remove('active', 'enter-right', 'enter-left');
      s.classList.add('leaving', forward ? 'leave-left' : 'leave-right');
      setTimeout(() => s.classList.remove('leaving', 'leave-left', 'leave-right'), 340);
    } else {
      s.classList.remove('active', 'enter-right', 'enter-left', 'leaving', 'leave-left', 'leave-right');
    }
  });
  state.screen = id;
  A.sfx.whoosh();
}

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function openModal(id) { $(id).classList.remove('hidden'); }
function closeModal(id) { $(id).classList.add('hidden'); }

// button click sound for everything
document.addEventListener('click', (e) => {
  if (e.target.closest('button, .song-card')) A.sfx.click();
}, true);

// ---------------------------------------------------------------- first tap

// Browsers only allow sound after the first tap, so switch audio on then.
function firstTap() {
  A.unlock();
  // Android home-screen installs can lock to upright; other browsers ignore this.
  try { screen.orientation.lock('portrait').catch(() => {}); } catch { /* not supported */ }
  removeEventListener('pointerdown', firstTap, true);
  removeEventListener('keydown', firstTap, true);
}
addEventListener('pointerdown', firstTap, true);
addEventListener('keydown', firstTap, true);

Lib.clearOldDeviceSongs();

// ---------------------------------------------------------------- songs

async function openSongs() {
  show('songs');
  await refreshSongs();
}

function songColor(song) {
  let h = 0;
  for (const ch of song.title || '') h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 6;
}

function applySongFilter() {
  const q = ($('#song-search').value || '').trim().toLowerCase();
  const unit = state.unit || 'all';
  const songs = state.songs.filter((s) => (unit === 'all' || (s.unit || 'other') === unit)
    && (!q || (s.title || '').toLowerCase().includes(q) || (s.artist || '').toLowerCase().includes(q)));
  renderGrid($('#grid-songs'), songs);
  $('#no-songs').classList.toggle('hidden', state.songs.length > 0);
  const noMatch = $('#no-match');
  noMatch.textContent = q ? 'No songs match your search.' : 'No songs in this group yet.';
  noMatch.classList.toggle('hidden', !(state.songs.length > 0 && songs.length === 0));
  document.querySelectorAll('.unit-tab').forEach((t) => t.classList.toggle('on', t.dataset.unit === unit));
}

async function refreshSongs() {
  state.songs = await Lib.listLibrary();
  applySongFilter();
}

function starsHtml(n) {
  let s = '';
  for (let i = 0; i < 5; i++) s += `<span class="${i < n ? 'on' : ''}">★</span>`;
  return s;
}

function renderGrid(grid, songs) {
  grid.innerHTML = '';
  songs.forEach((song, i) => {
    const b = document.createElement('div');
    b.className = 'song-card c' + songColor(song);
    b.dataset.id = song.id;
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    const best = Lib.bestStars(song.id);
    b.innerHTML = `<div class="sc-emoji">${song.image ? '<img class="sc-jacket" alt="" loading="lazy">' : ''}<span class="sc-tags"></span><button class="sc-play">▶ PLAY</button></div>
      <span class="sc-info"><span class="sc-title"></span><span class="sc-artist"></span><span class="sc-stars">${starsHtml(best)}</span></span>
      ${best === 0 ? '<span class="sc-new" aria-label="New">!</span>' : ''}`;
    const cover = b.querySelector('.sc-emoji');
    if (song.image) {
      const img = cover.querySelector('.sc-jacket');
      img.src = song.image;
      img.alt = song.title ? song.title + ' cover' : '';
    } else {
      cover.insertBefore(document.createTextNode(song.emoji || '🎵'), cover.querySelector('.sc-tags'));
    }
    const tagWrap = cover.querySelector('.sc-tags');
    (song.tags || []).forEach((tag) => {
      const s = document.createElement('span');
      const low = String(tag).toLowerCase();
      s.className = 'sc-tag' + (low === 'orig.' ? ' orig' : low === '3d' ? ' three-d' : '');
      s.textContent = tag;
      tagWrap.appendChild(s);
    });
    b.querySelector('.sc-title').textContent = song.title;
    b.querySelector('.sc-artist').textContent = song.artist || '';
    b.addEventListener('click', (e) => {
      if (e.target.closest('.sc-play')) { e.stopPropagation(); openPlayModal(song); }
      else selectSong(song);
    });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } });
    grid.appendChild(b);
  });
  markCards();
}


// ---------------------------------------------------------------- play modal

// ---------------------------------------------------------------- menu preview

const buffers = new Map(); // song id -> Promise<AudioBuffer> (a few recent ones)
function getBuffer(song) {
  if (!buffers.has(song.id)) {
    const p = (async () => {
      const data = await fetch(song.url).then((r) => { if (!r.ok) throw new Error('Song file missing'); return r.arrayBuffer(); });
      return A.decode(data);
    })();
    p.catch(() => buffers.delete(song.id));
    buffers.set(song.id, p);
    while (buffers.size > 4) buffers.delete(buffers.keys().next().value);
  }
  return buffers.get(song.id);
}

function previewOffset(song, buf) {
  return buf.duration > 60 ? buf.duration * 0.3 : 0;           // skip most intros
}

function markCards(loadingId) {
  document.querySelectorAll('.song-card[data-id]').forEach((c) => {
    const sel = c.dataset.id === state.previewId;
    c.classList.toggle('selected', sel);
    c.classList.toggle('loading', sel && c.dataset.id === loadingId);
    c.classList.toggle('playing', sel && A.previewPlaying());
  });
}

function stopPreview() {
  state.previewToken++;
  A.stopPreview();
  markCards();
}

// Tap a song once: it's picked and starts playing. Tap it again to stop/start the music.
async function selectSong(song) {
  A.unlock();
  if (state.previewId === song.id && A.previewPlaying()) { stopPreview(); return; }
  state.selected = song;
  state.previewId = song.id;
  const token = ++state.previewToken;
  A.stopPreview();
  A.sfx.select();
  markCards(song.id);
  try {
    const buf = await getBuffer(song);
    if (token !== state.previewToken || state.screen !== 'songs') return;
    A.playPreview(buf, previewOffset(song, buf));
  } catch (err) {
    console.error(err);
    if (token === state.previewToken) toast("😕 Couldn't play that song. Try a different file.", 4000);
  }
  if (token === state.previewToken) markCards();
}

function openPlayModal(song) {
  state.selected = song;
  A.sfx.select();
  const art = $('#mp-emoji');
  art.className = 'mp-emoji c' + songColor(song) + (song.image ? ' has-image' : '');
  art.style.backgroundImage = song.image ? `url("${song.image}")` : '';
  art.textContent = song.image ? '' : (song.emoji || '🎵');
  $('#mp-title').textContent = song.title;
  $('#mp-artist').textContent = song.artist || '';
  document.querySelectorAll('.diff').forEach((b) => {
    const best = Lib.getBest(song.id, b.dataset.diff);
    b.querySelector('.diff-best').innerHTML = best ? `${starsHtml(best.stars)}<em>${best.score.toLocaleString()}</em>` : '<em>Not played yet</em>';
    b.classList.toggle('on', b.dataset.diff === state.diff);
  });
  openModal('#modal-play');
}

// Picking a difficulty starts the game.
document.querySelectorAll('.diff').forEach((b) => {
  b.addEventListener('click', () => {
    state.diff = b.dataset.diff;
    saveJSON('bb_diff', state.diff);
    document.querySelectorAll('.diff').forEach((x) => x.classList.toggle('on', x === b));
    closeModal('#modal-play');
    playSong(state.selected, state.diff);
  });
});

$('#btn-close-play').addEventListener('click', () => closeModal('#modal-play'));

// ---------------------------------------------------------------- loading + analysis

async function loadSong(song, onProgress) {
  if (state.current && state.current.song.id === song.id) return state.current;
  onProgress(0.05, 'Loading music…');
  const buffer = await getBuffer(song);
  let analysis = await Lib.getChart(song.id);
  if (!analysis || analysis.version !== ANALYSIS_VERSION || Math.abs(analysis.duration - buffer.duration) > 0.5) {
    onProgress(0.12, 'Building the chart…');
    analysis = await analyze(buffer, (p) => onProgress(0.12 + p * 0.88));
    Lib.saveChart(song.id, analysis);
  }
  onProgress(1, 'Ready!');
  state.current = { song, buffer, analysis };
  return state.current;
}

let tipTimer = 0;
function startTips() {
  let i = Math.floor(Math.random() * TIPS.length);
  const el = $('#loading-tip');
  el.textContent = '💡 ' + TIPS[i];
  clearInterval(tipTimer);
  tipTimer = setInterval(() => { i = (i + 1) % TIPS.length; el.textContent = '💡 ' + TIPS[i]; }, 3500);
}

// ---------------------------------------------------------------- game

const game = new Game({
  canvas: $('#game-canvas'),
  els: {
    screen: $('#screen-game'),
    score: $('#hud-score'),
    title: $('#hud-title'),
    progress: $('#hud-progress'),
    hype: $('#hype-fill'),
    combo: $('#combo'),
    comboNum: $('#combo-num'),
    mult: $('#mult'),
    rating: $('#rating'),
    banner: $('#banner'),
    countdown: $('#countdown'),
    lightbar: $('#lightbar'),
    lives: $('#hud-lives'),
    lifeFill: $('#hud-life-fill'),
    lifeNum: $('#hud-life-num'),
    rankBadge: $('#rank-badge'),
    rankFill: $('#rank-fill'),
    delta: $('#hud-delta'),
  },
  onFinish: (stats) => showResults(stats),
  onPauseRequest: () => pauseGame(),
});

function renderLoadingCard(song, diff) {
  const cover = document.querySelector('#screen-loading .load-cover');
  if (cover) {
    cover.classList.toggle('has-image', !!song.image);
    cover.style.backgroundImage = song.image ? `url("${song.image}")` : '';
  }
  const art = $('#loading-jacket');
  if (art) art.textContent = song.emoji || '🎵';
  const diffEl = $('#loading-diff');
  if (diffEl) {
    diffEl.textContent = String(diff || '').toUpperCase();
    diffEl.className = 'load-diff diff-' + diff;
  }
  const title = $('#loading-title');
  if (title) title.textContent = song.title || 'Loading…';
  const artist = $('#loading-artist');
  if (artist) artist.textContent = song.artist ? 'ARTIST · ' + song.artist : '';
}

async function playSong(song, diff) {
  if (state.busy || !song) return;
  state.busy = true;
  A.unlock();
  try {
    show('loading');
    renderLoadingCard(song, diff);
    startTips();
    $('#loading-fill').style.width = '0%';
    const statusEl = $('#loading-status');
    if (statusEl) statusEl.textContent = '';
    const cur = await loadSong(song, (p, msg) => {
      $('#loading-fill').style.width = Math.round(p * 100) + '%';
      if (msg && statusEl) statusEl.textContent = msg;
    });
    clearInterval(tipTimer);
    state.current.diff = diff;
    const chart = cur.analysis.charts[diff];
    if (!chart || chart.notes.length < 5) throw new Error('Could not find a beat in this song');

    show('game');
    game.load({ buffer: cur.buffer, chart, beats: cur.analysis.beats, diff, title: song.title });
    FX.party(2200);
    A.sfx.fanfare();
    A.sfx.applause(3, 0.9);
    await sleep(2000);
    if (state.screen !== 'game') return;
    game.start();
  } catch (err) {
    console.error(err);
    clearInterval(tipTimer);
    A.sfx.buzzer();
    toast('😕 Oops! ' + (err && err.message ? err.message : 'That song would not play.'), 4000);
    openSongs();
  } finally {
    state.busy = false;
  }
}

async function pauseGame() {
  if (!game.running || game.paused) return;
  await game.pause();
  openModal('#modal-pause');
}

$('#btn-pause').addEventListener('click', pauseGame);
$('#btn-resume').addEventListener('click', async () => {
  closeModal('#modal-pause');
  await game.resume();
});
$('#btn-restart').addEventListener('click', async () => {
  closeModal('#modal-pause');
  game.stop();
  await A.resume();
  const { song, diff } = state.current;
  playSong(song, diff);
});
$('#btn-quit').addEventListener('click', async () => {
  closeModal('#modal-pause');
  game.stop();
  await A.resume();
  openSongs();
});

// Upright only: pause if a phone/tablet is turned sideways (the "Turn me upright" screen shows).
const sideways = matchMedia('(orientation: landscape) and (pointer: coarse)');
const onSideways = () => { if (sideways.matches && game.running && !game.paused) pauseGame(); };
if (sideways.addEventListener) sideways.addEventListener('change', onSideways); else sideways.addListener(onSideways);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.running && !game.paused) pauseGame();
});

// ---------------------------------------------------------------- results

async function showResults(stats) {
  const token = ++state.resultsToken;
  const alive = () => token === state.resultsToken && state.screen === 'results';
  const { song, diff } = state.current;
  const panel = $('.results-panel');
  const resScreen = $('#screen-results');
  if (resScreen) resScreen.style.setProperty('--res-tint', UNIT_TINTS[song.unit] || UNIT_TINTS.other);
  panel.classList.add('hidden-reveal');
  $('#res-heading').textContent = 'RESULT';
  $('#res-record').classList.add('hidden');
  $('#res-title').textContent = '';
  $('#res-score').textContent = '0';
  const badge = $('#res-badge');
  if (badge) { badge.classList.add('hidden'); badge.textContent = ''; }
  const rankFill = $('#res-rankfill');
  const rankPct = Math.max(0, Math.min(100, (stats.score / Math.max(1, (stats.total || 1) * 200)) * 100));
  if (rankFill) rankFill.style.width = '0%';
  $('#res-contestant').textContent = `${song.title} · ${DIFF_NAMES[diff]}`;
  const jacket = $('#res-jacket');
  if (jacket) {
    jacket.classList.toggle('has-image', !!song.image);
    jacket.style.backgroundImage = song.image ? `url("${song.image}")` : '';
    jacket.textContent = song.image ? '' : (song.emoji || '🎵');
  }
  const rankEl = $('#res-rank');
  if (rankEl) {
    const rank = stats.failed ? 'C' : (['C', 'C', 'C', 'B', 'A', 'S'][stats.stars] || 'C');
    rankEl.textContent = rank;
    rankEl.dataset.rank = rank;
  }
  const stampRank = () => {
    if (rankEl) {
      rankEl.classList.remove('stamp');
      void rankEl.offsetWidth;
      rankEl.classList.add('stamp');
    }
    A.sfx.rank(rankEl ? rankEl.dataset.rank : 'C');
    setTimeout(() => {
      if (!alive() || !rankEl) return;
      const r = rankEl.getBoundingClientRect();
      FX.burst(r.left + r.width / 2, r.top + r.height / 2, 20, 0.8);
    }, 180);
  };
  const revealRankBar = () => {
    if (!rankFill) return;
    setTimeout(() => { if (alive()) rankFill.style.width = rankPct.toFixed(1) + '%'; }, 130);
  };
  const stars = $('#res-stars');
  stars.innerHTML = '<span>★</span>'.repeat(5);
  const c = stats.counts;
  const allPerfect = !stats.failed && c.miss === 0 && c.great === 0 && c.good === 0 && c.early === 0 && c.perfect > 0;
  const fullCombo = !stats.failed && c.miss === 0 && stats.total > 0;
  if (badge && (allPerfect || fullCombo)) {
    badge.textContent = allPerfect ? 'ALL PERFECT' : 'FULL COMBO';
    badge.classList.remove('hidden');
    badge.classList.toggle('all-perfect', allPerfect);
  }
  $('#res-stats').innerHTML = `
    <div class="st perfect"><b>${c.perfect}</b>Perfect</div>
    <div class="st great"><b>${c.great}</b>Great</div>
    <div class="st good"><b>${c.good}</b>Good</div>
    <div class="st early"><b>${c.early || 0}</b>Early</div>
    <div class="st miss"><b>${c.miss}</b>Miss</div>
    <div class="st wide"><b>🔥 ${stats.maxStreak}</b>Best streak</div>
    ${stats.failed
      ? `<div class="st wide"><b>🏁 ${Math.round(stats.progress * 100)}%</b>Of the song</div>`
      : `<div class="st wide"><b>🎯 ${Math.round(stats.accuracy * 100)}%</b>Accuracy</div>`}`;

  if (stats.failed) {
    // Ran out of lives: no stars, no record, quick friendly "try again".
    $('#btn-again').textContent = 'RETRY';
    show('results');
    await sleep(400);
    if (!alive()) return;
    panel.classList.remove('hidden-reveal');
    $('#res-score').textContent = stats.score.toLocaleString();
    $('#res-title').textContent = 'SO CLOSE!';
    $('#res-title').className = 'res-title pop s1';
    stampRank();
    revealRankBar();
    A.sfx.applause(2, 0.5);
    return;
  }
  $('#btn-again').textContent = 'RETRY';
  const isRecord = Lib.saveScore(song.id, diff, {
    score: stats.score, stars: stats.stars, date: Date.now(),
  });

  show('results');
  A.sfx.cymbal();
  FX.flash();
  panel.classList.remove('hidden-reveal');
  stampRank();
  revealRankBar();

  // stars one by one
  for (let i = 0; i < stats.stars; i++) {
    await sleep(i ? 140 : 60);
    if (!alive()) return;
    stars.children[i].classList.add('on');
    A.sfx.star(i);
    const r = stars.children[i].getBoundingClientRect();
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, 18, 0.6);
  }
  // score counts up
  const el = $('#res-score');
  const t0 = performance.now();
  const dur = 700;
  await new Promise((res) => {
    let lastTick = 0;
    const step = (now) => {
      if (!alive()) return res();
      const k = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(stats.score * (1 - Math.pow(1 - k, 3))).toLocaleString();
      if (now - lastTick > 60 && k < 1) { A.sfx.tick(); lastTick = now; }
      if (k < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
  if (!alive()) return;

  const title = RESULT_TITLES[stats.stars];
  $('#res-title').textContent = title;
  $('#res-title').className = 'res-title pop s' + stats.stars;
  A.sfx.fanfare();
  A.sfx.applause(2 + stats.stars * 0.6, 0.6 + stats.stars * 0.12);
  if (stats.stars >= 4) A.sfx.cheer(2.2);
  FX.cannons(15 + stats.stars * 12);
  FX.party(3000);
  if (stats.stars >= 4) FX.rain(3500);

  if (isRecord && stats.score > 0) {
    await sleep(700);
    if (!alive()) return;
    $('#res-record').classList.remove('hidden');
    A.sfx.airhorn();
    FX.rain(3000);
  }
}

$('#btn-again').addEventListener('click', () => {
  state.resultsToken++;
  FX.clear();
  const { song, diff } = state.current;
  playSong(song, diff);
});
$('#btn-pick').addEventListener('click', () => {
  state.resultsToken++;
  FX.clear();
  openSongs();
});

// ---------------------------------------------------------------- settings

function syncSettingsUI() {
  $('#set-music').value = settings.musicVol;
  $('#set-sfx').value = settings.sfxVol;
  $('#set-hits').checked = settings.hitSounds;
  $('#set-nofail').checked = settings.noFail;
  $('#set-delay').value = settings.delayMs;
  $('#set-delay-val').textContent = settings.delayMs + ' ms';
  document.querySelectorAll('.speed').forEach((b) => b.classList.toggle('on', b.dataset.speed === settings.speed));
}

$('#song-search').addEventListener('input', applySongFilter);
document.querySelectorAll('.unit-tab').forEach((b) => b.addEventListener('click', () => {
  state.unit = b.dataset.unit;
  applySongFilter();
}));
$('#btn-settings').addEventListener('click', () => { syncSettingsUI(); openModal('#modal-settings'); });
$('#set-music').addEventListener('input', (e) => { settings.musicVol = +e.target.value; A.applyVolumes(); });
$('#set-sfx').addEventListener('input', (e) => { settings.sfxVol = +e.target.value; A.applyVolumes(); });
$('#set-sfx').addEventListener('change', () => A.sfx.ding());
$('#set-hits').addEventListener('change', (e) => { settings.hitSounds = e.target.checked; });
$('#set-nofail').addEventListener('change', (e) => { settings.noFail = e.target.checked; });
$('#set-delay').addEventListener('input', (e) => {
  settings.delayMs = +e.target.value;
  $('#set-delay-val').textContent = settings.delayMs + ' ms';
});
document.querySelectorAll('.speed').forEach((b) => b.addEventListener('click', () => {
  settings.speed = b.dataset.speed;
  syncSettingsUI();
}));
$('#btn-settings-done').addEventListener('click', () => {
  saveSettings();
  closeModal('#modal-settings');
});

// expose for the self-test page
window.BeatBlast = { analyze, state, game };

// start on the song list
openSongs();
