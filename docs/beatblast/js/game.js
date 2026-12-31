// The gameplay: falling notes, judging taps, streaks, crowd meter and bonus round.
import * as A from './audio.js';
import * as FX from './fx.js';
import { settings } from './settings.js';
import { LANE_GAP } from './analyzer.js';

// Four columns, always, each one plain colour. Notes are rectangles that are tapped
// right on them as they cross the synth line. Hold notes have a tail to keep a finger on.
const COLORS = ['#2de2e6', '#3ddc84', '#ffd23f', '#ff4fa3'];
const KEYS = [['d', 'a', 'arrowleft'], ['f', 's', 'arrowdown'], ['j', 'w', 'arrowup'], ['k', 'l', 'arrowright']];
const APPROACH = { slow: 2.3, normal: 1.8, fast: 1.35 };
const DIFF_APPROACH = { easy: 1.15, normal: 0.88, hard: 0.72 };
const WINDOW_SCALE = { easy: 1.35, normal: 1.15, hard: 1.0 };
const MAX_LIVES = 1000;   // misses allowed before the song stops
const REGEN_HITS = 10; // hits in a row that win a life back
const POINTS = { perfect: 100, great: 70, good: 40, early: 20 };
const RATING_TEXT = { perfect: 'PERFECT!', great: 'GREAT!', good: 'GOOD', early: 'EARLY!', miss: 'MISS' };
const NOTE_H = 0.72;       // note height, as a share of the column width
const HOLD_GRACE = 0.25;   // a hold still counts as finished if let go this close to its end

// rounded rectangle centred on x, y
function roundRect(g, x, y, w, h, r) {
  const hw = w / 2, hh = h / 2;
  r = Math.min(r, hw, hh);
  g.beginPath();
  g.moveTo(x - hw + r, y - hh);
  g.arcTo(x + hw, y - hh, x + hw, y + hh, r);
  g.arcTo(x + hw, y + hh, x - hw, y + hh, r);
  g.arcTo(x - hw, y + hh, x - hw, y - hh, r);
  g.arcTo(x - hw, y - hh, x + hw, y - hh, r);
  g.closePath();
}

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  r = f(r); gg = f(gg); b = f(b);
  return `rgb(${r},${gg},${b})`;
}

export class Game {
  constructor({ canvas, els, onFinish, onPauseRequest }) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.els = els;
    this.onFinish = onFinish;
    this.onPauseRequest = onPauseRequest;
    this.running = false;
    this.src = null;
    this._raf = 0;
    this._touch = matchMedia('(pointer: coarse)').matches;

    this._onKey = (e) => this.keyDown(e);
    this._onKeyUp = (e) => this.keyUp(e);
    this._onPointer = (e) => this.pointerDown(e);
    this._onPointerUp = (e) => this.pointerUp(e);
    this._onPointerMove = (e) => this.pointerMove(e);
    this._onResize = () => this.resize();
    canvas.addEventListener('pointerdown', this._onPointer);
    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointercancel', this._onPointerUp);
    addEventListener('resize', this._onResize);
  }

  // ------------------------------------------------------------ setup
  load({ buffer, chart, beats, diff, title }) {
    this.buffer = buffer;
    this.diff = diff;
    this.lanes = chart.lanes;
    this.title = title;
    this.beats = beats || [];
    this.duration = buffer.duration;
    this.notes = chart.notes.map((n) => ({
      t: n.t, lane: n.lane, type: n.type || 'tap', end: n.end ?? n.t, path: n.path || null,
      judged: false, hit: false, done: false, broke: false, lost: 0, acc: 0, held: false,
    }));
    this.longCount = this.notes.filter((n) => n.path).length;
    this.letGo = 0;          // holds not held to the end (not counted against you)
    // the song is over shortly after its last note (skips long fade-outs / silence)
    const lastNote = this.notes.reduce((m, n) => Math.max(m, n.end), 0);
    this.endAt = Math.min(this.duration + 0.3, lastNote + 1.5);
    this.active = [];        // long notes being held right now
    this.inputs = new Map(); // fingers / keys down: id -> { x, y }
    this.ripples = [];       // bumps on the synth line
    this.noFail = false;
    this.laneNotes = Array.from({ length: this.lanes }, () => []);
    this.notes.forEach((n, i) => this.laneNotes[n.lane].push(i));
    this.laneIdx = new Array(this.lanes).fill(0);
    this.drawFrom = 0;
    this.approach = APPROACH[settings.speed] * DIFF_APPROACH[diff];
    const s = WINDOW_SCALE[diff];
    this.win = { perfect: 0.05 * s, great: 0.095 * s, good: 0.145 * s };

    this.score = 0;
    this.shownScore = -1;
    this.streak = 0;
    this.maxStreak = 0;
    this.counts = { perfect: 0, great: 0, good: 0, early: 0, miss: 0 };
    this.hype = 0;
    this.bonusUntil = -1;
    this.lastMilestone = 0;
    this.laneFlash = new Array(this.lanes).fill(-9);
    this.effects = [];
    this.sparks = [];
    this.beatIdx = 0;
    this.lastCount = null;
    this.finished = false;
    this.lives = MAX_LIVES;
    this.regen = 0;
    this.renderLives();

    this.els.title.textContent = title;
    this.els.combo.classList.remove('show');
    this.els.rating.className = 'rating';
    this.els.banner.className = 'banner';
    this.els.countdown.className = 'countdown';
    if (this.els.hype) this.els.hype.style.width = '0%';
    this.els.screen.classList.remove('bonus');
    this.updateHud(true);
    this.resize();
    this.lastT = null;
    this.render(-this.approach - 1);
  }

  start() {
    const ctx = A.getCtx();
    this.leadIn = Math.max(3.3, this.approach + 0.8);
    this.t0 = ctx.currentTime + this.leadIn;
    this.src = A.playMusic(this.buffer, this.t0);
    // backup: if the music runs out before the game noticed, show the results anyway
    this.src.onended = () => { if (this.running && !this.paused) this.finish(); };
    // countdown beeps on whole seconds before the music starts
    for (let i = 3; i >= 1; i--) A.sfx.countdown(false, this.t0 - i * 0.8);
    A.sfx.countdown(true, this.t0);
    this.running = true;
    this.paused = false;
    this._lastCtx = -1;
    addEventListener('keydown', this._onKey);
    addEventListener('keyup', this._onKeyUp);
    const loop = () => {
      if (!this.running) return;
      this.frame();
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop(fade = 0) {
    this.running = false;
    cancelAnimationFrame(this._raf);
    removeEventListener('keydown', this._onKey);
    removeEventListener('keyup', this._onKeyUp);
    A.stopSource(this.src, fade);
    this.src = null;
    FX.partyOff();
    this.els.screen.classList.remove('bonus');
  }

  async pause() {
    if (!this.running || this.paused) return;
    this.paused = true;
    await A.suspend();
  }

  async resume() {
    if (!this.paused) return;
    this.paused = false;
    await A.resume();
  }

  // Song time in seconds (negative during the countdown), smoothed between audio clock ticks.
  songTime() {
    const ctx = A.getCtx();
    const c = ctx.currentTime;
    const p = performance.now();
    if (c !== this._lastCtx || ctx.state !== 'running') {
      this._lastCtx = c;
      this._lastPerf = p;
    }
    const extra = Math.min(0.1, (p - this._lastPerf) / 1000);
    const lat = ctx.outputLatency || ctx.baseLatency || 0;
    return c + extra - this.t0 - lat - settings.delayMs / 1000;
  }

  // ------------------------------------------------------------ layout
  resize() {
    // layout size (ignores the screen's slide-in animation scale)
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.canvas.clientWidth;
    this.H = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    const lanes = this.lanes || 4;
    // Upright game: 4 lanes in a neon perspective stage that narrows to a vanishing point.
    this.playW = this.W * 0.92;
    this.x0 = (this.W - this.playW) / 2;
    this.laneW = this.playW / lanes;
    this.noteH = Math.max(48, this.laneW * NOTE_H);
    this.tapSlack = 14;   // how far off the note's edge a tap may land
    this.hitY = this.H - Math.max(96, this.H * 0.18);
    this.horizonY = Math.max(72, this.H * 0.10);
    this.perspK = (this.hitY - this.horizonY) * 0.26;
    this.els.rating.style.top = Math.max(180, this.hitY - this.H * 0.23) + 'px';
    // fast enough that notes in the same column never overlap
    if (this.approach) this.speed = Math.max((this.hitY + this.noteH) / this.approach, (this.noteH * 1.05) / LANE_GAP);
    if (this.notes) this.buildSprites();
  }

  laneX(l) { return this.x0 + this.laneW * (l + 0.5); }
  laneOf(x) { return Math.max(0, Math.min(this.lanes - 1, Math.floor((x - this.x0) / this.laneW))); }

  // Perspective: u pixels up the track from the hit line -> screen y and size scale.
  proj(u) {
    if (u <= -this.perspK * 0.2) return { y: this.H + this.noteH, s: 2 };
    const f = u / (u + this.perspK);
    return { y: this.hitY - (this.hitY - this.horizonY) * f, s: 1 - f };
  }
  projX(center, s) { return this.W / 2 + (center - this.W / 2) * s; }
  timeAtY(y) {
    const f = Math.max(0, Math.min(0.97, (this.hitY - y) / (this.hitY - this.horizonY)));
    return (this.perspK * f / (1 - f)) / this.speed;
  }
  laneAt(x, y) {
    const f = Math.max(0, Math.min(1, (this.hitY - y) / (this.hitY - this.horizonY)));
    const s = 1 - f;
    const cx = s > 0.08 ? this.W / 2 + (x - this.W / 2) / s : this.W / 2;
    return Math.max(0, Math.min(this.lanes - 1, Math.floor((cx - this.x0) / this.laneW)));
  }

  // Where a long note's path is at time t, as a (fractional) column number.
  pathLane(n, t) {
    const p = n.path;
    if (t <= p[0].t) return p[0].lane;
    for (let i = 1; i < p.length; i++) {
      if (t <= p[i].t) {
        const a = p[i - 1], b = p[i];
        return a.lane + (b.lane - a.lane) * ((t - a.t) / (b.t - a.t || 1));
      }
    }
    return p[p.length - 1].lane;
  }

  // A bright white note with a thick lane-colour outline and soft glow.
  noteSprite(w, h, col) {
    const d = this.dpr;
    const SW = Math.ceil(w + h), SH = Math.ceil(h * 2);
    const c = document.createElement('canvas');
    c.width = SW * d; c.height = SH * d;
    const g = c.getContext('2d');
    g.scale(d, d);
    const cx = SW / 2, cy = SH / 2;
    const rw = w * 0.9, rh = h * 0.62, r = rh * 0.3;
    g.shadowColor = rgba(col, 0.95);
    g.shadowBlur = rh * 0.85;
    g.fillStyle = '#ffffff';
    roundRect(g, cx, cy, rw, rh, r); g.fill();
    g.shadowBlur = 0;
    const grad = g.createLinearGradient(0, cy - rh / 2, 0, cy + rh / 2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.6, '#ffffff');
    grad.addColorStop(1, shade(col, 0.8));
    g.fillStyle = grad;
    roundRect(g, cx, cy, rw, rh, r); g.fill();
    g.strokeStyle = col;
    g.lineWidth = Math.max(3, rh * 0.16);
    roundRect(g, cx, cy, rw, rh, r); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = Math.max(1.4, rh * 0.055);
    roundRect(g, cx, cy, rw * 0.84, rh * 0.76, r * 0.72); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.72)';
    roundRect(g, cx, cy - rh * 0.23, rw * 0.58, Math.max(2.5, rh * 0.13), r * 0.4); g.fill();
    return { canvas: c, SW, SH };
  }

  buildSprites() {
    this.noteSprites = COLORS.map((col) => this.noteSprite(this.laneW * 0.9, this.noteH, col));
  }

  // ------------------------------------------------------------ input
  keyDown(e) {
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      this.onPauseRequest();
      return;
    }
    if (this.paused) return;
    const k = e.key.toLowerCase();
    const lane = KEYS.findIndex((ks) => ks.includes(k));
    if (lane < 0) return;
    e.preventDefault();
    if (e.repeat) return;
    this.inputs.set('k' + lane, { x: this.laneX(lane), y: null });
    this.press(lane, e.timeStamp, null);
  }

  keyUp(e) {
    const k = e.key.toLowerCase();
    const lane = KEYS.findIndex((ks) => ks.includes(k));
    if (lane >= 0) this.inputs.delete('k' + lane);
  }

  pointerPos(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (this.W / (r.width || 1)),
      y: (e.clientY - r.top) * (this.H / (r.height || 1)),
    };
  }

  pointerDown(e) {
    if (!this.running || this.paused) return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const p = this.pointerPos(e);
    this.inputs.set(e.pointerId, p);
    this.press(this.laneAt(p.x, p.y), e.timeStamp, p.y);
  }

  pointerMove(e) {
    const p = this.inputs.get(e.pointerId);
    if (!p) return;
    Object.assign(p, this.pointerPos(e));
  }

  pointerUp(e) {
    this.inputs.delete(e.pointerId);
  }

  // A tap (y = where on screen) or key press (y = null) in a column.
  // Taps count when they land right on a note: on time at the synth line scores
  // most, tapping it before it gets there is EARLY (fewer points, but not a miss).
  press(lane, stamp, y) {
    if (!this.running || this.paused) return;
    let t = this.songTime();
    const lag = stamp ? performance.now() - stamp : 0;
    if (lag > 0 && lag < 150) t -= lag / 1000;
    this.laneFlash[lane] = t;
    const list = this.laneNotes[lane];
    let i = this.laneIdx[lane];
    while (i < list.length && this.notes[list[i]].judged) i++;
    this.laneIdx[lane] = i;
    if (y === null) {
      // keyboard: timing only
      for (let k = i; k < Math.min(list.length, i + 4); k++) {
        const n = this.notes[list[k]];
        if (n.judged) continue;
        if (n.t - t > this.win.good) break;
        if (Math.abs(t - n.t) <= this.win.good) { this.judge(n, t - n.t, t); return; }
      }
      return;
    }
    // touch: the lowest note under the finger
    for (let k = i; k < list.length; k++) {
      const n = this.notes[list[k]];
      if (n.judged) continue;
      const pr = this.proj((n.t - t) * this.speed);
      const nh = this.noteH * pr.s;
      if (pr.y + nh < 0) break;                 // off the top: none further up
      if (Math.abs(y - pr.y) <= nh / 2 + this.tapSlack) { this.judge(n, t - n.t, t, pr.y); return; }
    }
  }

  // ------------------------------------------------------------ scoring
  judge(n, dt, t, y = this.hitY) {
    const ad = Math.abs(dt);
    const rating = ad <= this.win.perfect ? 'perfect' : ad <= this.win.great ? 'great' : ad <= this.win.good ? 'good' : 'early';
    n.judged = true;
    n.hit = true;
    if (n.path) {
      // the hold stops where it was pressed; its tail runs into it from there
      n.lost = 0;
      n.anchorY = Math.min(y, this.hitY);
      this.active.push(n);
    }
    this.award(rating, t, this.laneX(n.lane), n.lane, undefined, rating === 'early' ? y : this.hitY);
  }

  // Points, streak, crowd meter and sparkle for a good hit (or a finished hold).
  award(rating, t, x, lane, text, y = this.hitY) {
    this.counts[rating]++;
    this.streak++;
    this.maxStreak = Math.max(this.maxStreak, this.streak);
    const bonus = t < this.bonusUntil ? 2 : 1;
    this.score += POINTS[rating] * this.multiplier() * bonus;
    if (t >= this.bonusUntil) {
      this.hype = Math.min(100, this.hype + { perfect: 3.2, great: 2.4, good: 1.4, early: 0.4 }[rating]);
      if (this.hype >= 100) this.startBonus(t);
    }
    this.showRating(rating, text);
    A.sfx.hit(lane, this.lanes, rating);
    const col = COLORS[lane];
    const now = performance.now();
    this.effects.push({ x, y, col, t0: now, perfect: rating === 'perfect' });
    if (rating !== 'early') this.ripples.push({ x, t0: now, a: rating === 'perfect' ? 1 : 0.7 });
    const count = rating === 'perfect' ? 14 : rating === 'early' ? 5 : 8;
    for (let i = 0; i < count; i++) this.spark(x, y, rating === 'perfect' && i % 2 ? '#fff' : col);
    this.updateHud();
  }

  spark(x, y, col, power = 1) {
    const a = -Math.PI * Math.random();
    const s = (3 + Math.random() * 6) * power;
    this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, col });
  }

  // Keep holds going while a finger (or key) stays in their column.
  updateLong(t, dt) {
    for (const n of this.active) {
      if (n.done) continue;
      if (this.usedUpTo(n, t) >= n.end) { this.finishLong(n, n.lost <= HOLD_GRACE, t); continue; }
      const fl = n.lane;
      const x = this.x0 + this.laneW * (fl + 0.5);
      const tol = this.laneW * 0.65;
      n.held = false;
      for (const p of this.inputs.values()) {
        if (Math.abs(p.x - x) <= tol) { n.held = true; break; }
      }
      if (n.held) {
        n.lost = 0;
        n.acc += dt;
        while (n.acc >= 0.1) {
          n.acc -= 0.1;
          this.score += 10 * this.multiplier() * (t < this.bonusUntil ? 2 : 1);
        }
        if (Math.random() < 0.6) this.spark(x, n.anchorY, Math.random() < 0.5 ? '#fff' : COLORS[Math.round(fl)], 0.7);
      } else {
        // let go: it stays put (dimmed) until the tail has run in; press again to carry on
        n.lost += dt;
      }
    }
    this.active = this.active.filter((n) => !n.done);
  }

  // How much of a hold's tail has run into the spot where it is pinned (as song time).
  usedUpTo(n, t) { return t + this.timeAtY(n.anchorY); }

  // Hold finished. Not holding at the end is fine: no miss, the streak carries on.
  finishLong(n, ok, t) {
    n.done = true;
    n.held = false;
    if (ok) {
      this.award('perfect', t, this.laneX(n.lane), n.lane, 'NICE HOLD!', n.anchorY);
    } else {
      n.letGo = true;
      this.letGo++;
    }
  }

  miss(n, text) {
    n.judged = true;
    if (this.finished) return;
    this.counts.miss++;
    if (n.path && !n.hit) {
      // missed the start of a hold: its tail is gone too (counted, but costs no extra life)
      n.done = true;
      n.broke = true;
      this.counts.miss++;
    }
    if (this.streak >= 15) {
      A.sfx.aww();
    } else {
      A.sfx.miss();
    }
    this.streak = 0;
    this.lastMilestone = 0;
    this.hype = Math.max(0, this.hype - 6);
    this.showRating('miss', text);
    this.updateHud();
    if (this.noFail) return;
    this.lives--;
    this.regen = 0;
    this.renderLives('hurt');
    if (this.lives <= 0) this.fail();
  }

  renderLives(fx) {
    const el = this.els.lives;
    const pct = Math.max(0, Math.min(1, this.lives / MAX_LIVES));
    if (this.els.lifeFill) this.els.lifeFill.style.width = (pct * 100) + '%';
    if (this.els.lifeNum) this.els.lifeNum.textContent = String(Math.max(0, this.lives));
    const base = 'life-box';
    el.className = base;
    if (fx) { void el.offsetWidth; el.className = base + ' ' + fx; }
  }

  // Out of lives: stop the song, buzzer, then show the "so close" results.
  fail() {
    if (this.finished) return;
    this.finished = true;
    const t = this.songTime();
    const s = this.stats();
    s.failed = true;
    s.stars = 0;
    s.progress = Math.max(0, Math.min(1, t / this.duration));
    this.stop();
    A.sfx.buzzer();
    A.sfx.aww();
    FX.flash('#ff2d78');
    FX.shake();
    this.showBanner('💔 OUT OF LIVES!', 'red');
    setTimeout(() => this.onFinish(s), 1800);
  }

  multiplier() {
    return Math.min(4, 1 + Math.floor(this.streak / 10));
  }

  startBonus(t) {
    this.bonusUntil = t + 10;
    this.hype = 100;
    this.els.screen.classList.add('bonus');
    A.sfx.fanfare();
    A.sfx.cheer(2);
    FX.cannons(40);
    FX.party(10000);
    FX.flash('#ffd23f');
  }

  showRating(r, text) {
    const el = this.els.rating;
    el.textContent = text || RATING_TEXT[r];
    el.className = 'rating';
    void el.offsetWidth;
    el.className = 'rating show ' + r;
  }

  showBanner(text, cls = '') {
    const el = this.els.banner;
    el.textContent = text;
    el.className = 'banner';
    void el.offsetWidth;
    el.className = 'banner show ' + cls;
  }

  updateHud(force) {
    if (force || this.shownScore !== this.score) {
      const gain = this.shownScore >= 0 ? this.score - this.shownScore : 0;
      this.els.score.textContent = String(Math.floor(this.score)).padStart(8, '0');
      this.shownScore = this.score;
      if (gain > 0 && this.els.delta) {
        const d = this.els.delta;
        d.textContent = '+' + Math.round(gain);
        d.classList.remove('pop');
        void d.offsetWidth;
        d.classList.add('pop');
      }
    }
    // score rank gauge: rises with the score, like a stage-show grade
    if (this.els.rankBadge && this.els.rankFill) {
      const maxScore = Math.max(1, (this.notes ? this.notes.length : 1) * 200);
      const ratio = Math.max(0, Math.min(1, this.score / maxScore));
      const rank = ratio >= 0.78 ? 'S' : ratio >= 0.58 ? 'A' : ratio >= 0.38 ? 'B' : 'C';
      this.els.rankBadge.textContent = rank;
      this.els.rankBadge.dataset.rank = rank;
      this.els.rankFill.style.width = (ratio * 100).toFixed(1) + '%';
    }
    const c = this.els.combo;
    if (this.streak >= 3) {
      c.classList.add('show');
      this.els.comboNum.textContent = this.streak;
      const m = this.multiplier();
      this.els.mult.textContent = m > 1 ? `x${m}` : '';
      c.dataset.level = Math.min(4, m);
    } else {
      c.classList.remove('show');
    }
  }

  stats() {
    const total = this.notes.length + this.longCount - this.letGo || 1;
    const c = this.counts;
    const acc = (c.perfect + c.great * 0.75 + c.good * 0.5 + c.early * 0.25) / total;
    const stars = acc >= 0.93 ? 5 : acc >= 0.82 ? 4 : acc >= 0.66 ? 3 : acc >= 0.45 ? 2 : 1;
    return { score: this.score, counts: { ...c }, maxStreak: this.maxStreak, accuracy: acc, stars, total };
  }

  // ------------------------------------------------------------ frame
  frame() {
    if (this.paused) return;
    // phones can stop the sound clock (calls, other apps): start it again
    const ac = A.getCtx();
    if (ac.state !== 'running' && ac.state !== 'closed' && !this._resuming) {
      this._resuming = true;
      ac.resume().catch(() => {}).finally(() => { this._resuming = false; });
    }
    const t = this.songTime();
    const dt = this.lastT === null ? 0 : Math.max(0, Math.min(0.1, t - this.lastT));
    this.lastT = t;

    // countdown display
    if (t < 0) {
      const n = Math.ceil(-t / 0.8);
      const label = n <= 3 ? String(n) : '';
      if (label !== this.lastCount) {
        this.lastCount = label;
        const el = this.els.countdown;
        el.textContent = label;
        el.className = 'countdown';
        if (label) { void el.offsetWidth; el.className = 'countdown show'; }
      }
    } else if (this.lastCount !== 'GO') {
      this.lastCount = 'GO';
      const el = this.els.countdown;
      el.textContent = 'GO!';
      el.className = 'countdown';
      void el.offsetWidth;
      el.className = 'countdown show go';
      FX.flash('#2de2e6');
    }

    // auto-miss notes that slipped past
    for (let l = 0; l < this.lanes; l++) {
      const list = this.laneNotes[l];
      let i = this.laneIdx[l];
      while (i < list.length) {
        const n = this.notes[list[i]];
        if (n.judged) { i++; continue; }
        if (t - n.t > this.win.good) { this.miss(n); i++; continue; }
        break;
      }
      this.laneIdx[l] = i;
    }

    if (!this.finished) this.updateLong(t, dt);

    // stage lights pulse on the beat
    while (this.beatIdx < this.beats.length && this.beats[this.beatIdx] <= t) {
      this.beatIdx++;
      const lb = this.els.lightbar;
      lb.classList.toggle('alt');
    }

    // bonus round meter drains while active
    if (t < this.bonusUntil) {
      this.hype = Math.max(0, ((this.bonusUntil - t) / 10) * 100);
    } else if (this.bonusUntil > 0 && this.els.screen.classList.contains('bonus')) {
      this.els.screen.classList.remove('bonus');
      this.hype = 0;
    }
    if (this.els.hype) this.els.hype.style.width = this.hype.toFixed(1) + '%';
    this.els.progress.style.width = Math.max(0, Math.min(100, (t / this.duration) * 100)) + '%';

    this.render(t);

    if (!this.finished && t > this.endAt) this.finish();
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    const s = this.stats();
    this.stop(1.2);
    this.onFinish(s);
  }

  laneColor(fl) { return COLORS[Math.max(0, Math.min(this.lanes - 1, Math.round(fl)))]; }

  render(t) {
    const g = this.g;
    const { W, H, lanes, laneW, x0, hitY, horizonY, noteH, playW } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const bonus = t < this.bonusUntil;
    const now = performance.now();
    const speed = this.speed;

    // which columns have a finger in them
    const down = new Array(lanes).fill(false);
    if (this.inputs) for (const p of this.inputs.values()) down[this.laneAt(p.x, p.y ?? hitY)] = true;

    // beat glow
    const lastBeat = this.beats[this.beatIdx - 1];
    const beatGlow = lastBeat !== undefined && t >= 0 ? Math.exp(-(t - lastBeat) * 5) : 0;

    // stage backdrop: horizon glow, light beams, bokeh and floor grid
    const sBot = 1 - (hitY - H) / (hitY - horizonY);
    const edgeX = (px, s) => W / 2 + (px - W / 2) * s;
    this.drawStage(now, beatGlow);
    // mint light cone from the vanishing point, with soft lane tints inside
    const coneGrad = g.createLinearGradient(0, horizonY, 0, H);
    coneGrad.addColorStop(0, 'rgba(255,255,255,0.02)');
    coneGrad.addColorStop(0.5, `rgba(160,244,222,${0.12 + beatGlow * 0.04})`);
    coneGrad.addColorStop(1, 'rgba(120,240,210,0.3)');
    g.fillStyle = coneGrad;
    g.beginPath();
    g.moveTo(W / 2, horizonY);
    g.lineTo(edgeX(x0, sBot), H);
    g.lineTo(edgeX(x0 + laneW * lanes, sBot), H);
    g.closePath();
    g.fill();
    for (let l = 0; l < lanes; l++) {
      const lxL = x0 + l * laneW;
      const lxR = lxL + laneW;
      const since = t - this.laneFlash[l];
      const lit = down[l] ? 0.8 : Math.max(0, 1 - since * 5);
      const glow = beatGlow * 0.25 + lit * 0.7;
      const grad = g.createLinearGradient(0, horizonY, 0, H);
      grad.addColorStop(0, rgba(COLORS[l], 0.02));
      grad.addColorStop(0.55, rgba(COLORS[l], 0.05 + glow * 0.06));
      grad.addColorStop(1, rgba(COLORS[l], 0.1 + glow * 0.26));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(W / 2, horizonY);
      g.lineTo(edgeX(lxL, sBot), H);
      g.lineTo(edgeX(lxR, sBot), H);
      g.closePath();
      g.fill();
    }
    // floor grid lines, clipped to the track
    g.save();
    g.beginPath();
    g.moveTo(W / 2, horizonY);
    g.lineTo(edgeX(x0 + laneW * lanes, sBot), H);
    g.lineTo(edgeX(x0, sBot), H);
    g.closePath();
    g.clip();
    const gridN = 7;
    for (let k = 1; k <= gridN; k++) {
      const f = k / (gridN + 1);
      const gy = horizonY + (H - horizonY) * Math.pow(f, 2.1);
      g.globalAlpha = 0.08 + f * 0.14;
      g.strokeStyle = 'rgba(110,140,150,0.55)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, gy); g.lineTo(W, gy); g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
    if (bonus) {
      g.globalAlpha = 0.12;
      g.fillStyle = `hsl(${(now / 5) % 360},100%,60%)`;
      g.fillRect(x0, horizonY, this.playW, H - horizonY);
      g.globalAlpha = 1;
    }
    // below the hit line, a soft glass sheen
    const darkGrad = g.createLinearGradient(0, hitY, 0, H);
    darkGrad.addColorStop(0, 'rgba(255,255,255,0.12)');
    darkGrad.addColorStop(1, 'rgba(190,225,220,0.26)');
    g.fillStyle = darkGrad;
    g.beginPath();
    g.moveTo(x0, hitY);
    g.lineTo(x0 + laneW * lanes, hitY);
    g.lineTo(edgeX(x0 + laneW * lanes, sBot), H);
    g.lineTo(edgeX(x0, sBot), H);
    g.closePath();
    g.fill();

    // bright cone rails and lane dividers
    g.lineCap = 'round';
    for (let l = 0; l <= lanes; l++) {
      const bx = x0 + l * laneW;
      const edge = l === 0 || l === lanes;
      const railGrad = g.createLinearGradient(0, horizonY, 0, H);
      const col = edge ? '#7debd8' : COLORS[Math.min(l, lanes - 1)];
      railGrad.addColorStop(0, 'rgba(255,255,255,0.35)');
      railGrad.addColorStop(0.5, rgba(edge ? '#7debd8' : col, edge ? 0.3 : 0.18));
      railGrad.addColorStop(1, rgba(edge ? '#6ee8d4' : col, edge ? 0.9 : 0.55));
      g.strokeStyle = railGrad;
      g.lineWidth = edge ? 2.6 : 1.4;
      g.beginPath();
      g.moveTo(W / 2, horizonY);
      g.lineTo(edgeX(bx, sBot), H);
      g.stroke();
    }

    // rising bubbles inside the cone
    g.save();
    for (let i = 0; i < 14; i++) {
      const life = (now / 2600 + i * 0.173) % 1;
      const f = 1 - life;
      const y = horizonY + (H - horizonY) * (0.15 + 0.8 * f);
      const spread = (y - horizonY) / (H - horizonY);
      const x = W / 2 + Math.sin(i * 2.4 + now / 700) * (playW * 0.45 * spread);
      const sz = 2 + 4 * spread * (0.5 + (i % 3) * 0.25);
      g.globalAlpha = Math.sin(life * Math.PI) * 0.5;
      g.fillStyle = i % 3 ? '#ffffff' : '#b6fff0';
      g.beginPath(); g.arc(x, y, sz, 0, Math.PI * 2); g.fill();
    }
    g.restore();

    this.drawHitLine(now, down, beatGlow, t);

    // notes (far ones first so near ones sit on top)
    while (this.drawFrom < this.notes.length && this.notes[this.drawFrom].end < t - 1.5) this.drawFrom++;
    const visible = [];
    for (let i = this.drawFrom; i < this.notes.length; i++) {
      const n = this.notes[i];
      const pr = this.proj((n.t - t) * speed);
      if (pr.s <= 0.02) break;
      if (pr.y > H + noteH * 2) continue;
      visible.push({ n, pr });
    }
    for (let i = visible.length - 1; i >= 0; i--) {
      const { n } = visible[i];
      if (n.path) this.drawLong(n, t, visible[i].pr.y);
    }
    // link notes that land at the same time with a thin glowing rod
    const link = [];
    for (const { n, pr } of visible) {
      if (n.judged || n.hit || pr.s <= 0.05) continue;
      const lastG = link[link.length - 1];
      if (lastG && Math.abs(n.t - lastG.t) <= 0.03) lastG.items.push({ n, pr });
      else link.push({ t: n.t, items: [{ n, pr }] });
    }
    g.save();
    g.lineCap = 'round';
    for (const grp of link) {
      if (grp.items.length < 2) continue;
      const pts = grp.items.map(({ n, pr }) => ({
        x: this.projX(this.laneX(n.lane), pr.s), y: pr.y, s: pr.s,
      })).sort((a, b) => a.x - b.x);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const s = (a.s + b.s) / 2;
        const y = (a.y + b.y) / 2;
        const lw = Math.max(1.4, 6 * s);
        g.shadowColor = '#c9a0ff';
        g.shadowBlur = lw * 2.2;
        g.strokeStyle = 'rgba(220, 200, 255, 0.9)';
        g.lineWidth = lw;
        g.beginPath(); g.moveTo(a.x, y); g.lineTo(b.x, y); g.stroke();
        g.shadowBlur = 0;
        g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        g.lineWidth = Math.max(1, lw * 0.45);
        g.beginPath(); g.moveTo(a.x, y); g.lineTo(b.x, y); g.stroke();
      }
    }
    g.restore();
    for (let i = visible.length - 1; i >= 0; i--) {
      const { n, pr } = visible[i];
      if (n.path || n.hit) continue;
      const cx = this.projX(this.laneX(n.lane), pr.s);
      const sp = this.noteSprites[n.lane];
      const w = sp.SW * pr.s, h = sp.SH * pr.s;
      if (w < 3) continue;
      g.globalAlpha = n.judged ? 0.3 : 1;
      g.drawImage(sp.canvas, cx - w / 2, pr.y - h / 2, w, h);
    }
    g.globalAlpha = 1;

    // hit bursts: expanding rectangles
    this.effects = this.effects.filter((e) => {
      const k = (now - e.t0) / 320;
      if (k >= 1) return false;
      g.save();
      g.globalAlpha = 1 - k;
      g.shadowColor = e.perfect ? '#7ff5ea' : e.col;
      g.shadowBlur = 18 * (1 - k);
      g.strokeStyle = e.perfect ? '#ffffff' : shade(e.col, 0.45);
      g.lineWidth = 5 * (1 - k) + 1;
      roundRect(g, e.x, e.y, laneW * 0.86 * (1 + k * 0.45), noteH * 1.1 * (1 + k * 0.5), laneW * 0.14);
      g.stroke();
      if (e.perfect) {
        g.globalAlpha = (1 - k) * 0.35;
        g.fillStyle = '#b8fff7';
        g.fill();
      }
      g.restore();
      return true;
    });
    // sparks
    this.sparks = this.sparks.filter((p) => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.14; p.life -= 0.03;
      if (p.life <= 0) return false;
      const sz = 3 + 7 * p.life;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.PI / 4);
      g.globalAlpha = Math.min(1, p.life * 1.4);
      g.fillStyle = p.col === '#fff' ? '#ffffff' : shade(p.col, 0.35);
      if ((p.x + p.life) % 5 < 1.2) {
        g.beginPath(); g.arc(0, 0, sz * 0.38, 0, Math.PI * 2); g.fill();
      } else {
        roundRect(g, 0, 0, sz, sz, sz * 0.25); g.fill();
      }
      g.restore();
      return true;
    });
    g.globalAlpha = 1;
  }

  // Bright white stage with pale pillars, cubes and a soft mint glow at the apex.
  drawStage(now, beatGlow) {
    const g = this.g;
    const { W, H, horizonY, playW } = this;
    g.save();
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fcfdfe');
    bg.addColorStop(0.5, '#eef1f5');
    bg.addColorStop(1, '#dde2ea');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // tall pale columns on the sides
    const lw = W * 0.13;
    g.fillStyle = '#e4e8ee'; g.fillRect(0, 0, lw, H);
    g.fillStyle = '#f4f6f9'; g.fillRect(lw * 0.55, 0, lw * 0.32, H);
    g.fillStyle = 'rgba(160,170,186,0.35)'; g.fillRect(lw - 2, 0, 2, H);
    const rw = W * 0.14;
    g.fillStyle = '#e2e6ed'; g.fillRect(W - rw, 0, rw, H);
    g.fillStyle = '#f1f4f7'; g.fillRect(W - rw * 0.9, 0, rw * 0.3, H);
    g.fillStyle = 'rgba(160,170,186,0.3)'; g.fillRect(W - rw, 0, 2, H);
    // column caps
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(0, H * 0.16, lw * 1.12, H * 0.022);
    g.fillRect(W - rw * 1.12, H * 0.12, rw * 1.12, H * 0.022);
    g.fillRect(0, H * 0.62, lw * 1.12, H * 0.02);
    g.fillRect(W - rw * 1.12, H * 0.58, rw * 1.12, H * 0.02);
    // bright floor plane
    const fy = H * 0.6;
    const floorGrad = g.createLinearGradient(0, fy, 0, H);
    floorGrad.addColorStop(0, 'rgba(255,255,255,0.78)');
    floorGrad.addColorStop(0.35, 'rgba(242,244,247,0.65)');
    floorGrad.addColorStop(1, 'rgba(220,225,233,0.8)');
    g.fillStyle = floorGrad; g.fillRect(0, fy, W, H - fy);
    g.strokeStyle = 'rgba(180,190,204,0.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, fy); g.lineTo(W, fy); g.stroke();
    // pale ceiling beams
    g.strokeStyle = 'rgba(190,198,212,0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(lw, H * 0.16); g.lineTo(W * 0.36, 0);
    g.moveTo(W - rw, H * 0.12); g.lineTo(W * 0.64, 0);
    g.stroke();
    // floating pale cubes
    const cube = (x, y, s, rot, alpha) => {
      const face = (pts, fill) => {
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.closePath(); g.fillStyle = fill; g.fill(); g.stroke();
      };
      g.save();
      g.translate(x, y + Math.sin(now / 1100 + x * 0.02) * 4);
      g.rotate(rot);
      g.globalAlpha = alpha;
      g.strokeStyle = 'rgba(150,162,180,0.55)';
      g.lineWidth = 1.4;
      face([[0, -s], [s * 0.82, -s * 0.42], [0, s * 0.12], [-s * 0.82, -s * 0.42]], 'rgba(255,255,255,0.92)');
      face([[-s * 0.82, -s * 0.42], [0, s * 0.12], [0, s * 0.9], [-s * 0.82, s * 0.36]], 'rgba(232,237,244,0.82)');
      face([[s * 0.82, -s * 0.42], [0, s * 0.12], [0, s * 0.9], [s * 0.82, s * 0.36]], 'rgba(214,221,232,0.78)');
      g.restore();
    };
    cube(W * 0.14, H * 0.2, 22, 0.35, 0.85);
    cube(W * 0.87, H * 0.14, 18, -0.3, 0.9);
    cube(W * 0.08, H * 0.46, 11, 0.55, 0.65);
    cube(W * 0.93, H * 0.4, 13, -0.45, 0.7);
    cube(W * 0.78, H * 0.08, 8, 0.2, 0.55);
    // soft white-mint bloom around the apex
    g.translate(W / 2, horizonY);
    g.scale(1, 0.5);
    const r = playW * 0.7;
    const bloom = g.createRadialGradient(0, 0, 0, 0, 0, r);
    bloom.addColorStop(0, `rgba(255,255,255,${0.75 + beatGlow * 0.2})`);
    bloom.addColorStop(0.4, 'rgba(210,250,240,0.35)');
    bloom.addColorStop(1, 'rgba(210,250,240,0)');
    g.fillStyle = bloom;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  // A hold: a glowing tail, with the note at the front.
  drawLong(n, t, headY) {
    const g = this.g;
    const { speed, laneW, noteH } = this;
    if (n.done && !n.broke) return;               // finished or let go: gone
    const holding = n.hit && !n.done;
    const from = holding ? this.usedUpTo(n, t) : Math.max(n.t, t); // the held part is used up
    const pts = [{ t: from, fl: this.pathLane(n, from) }];
    for (const q of n.path) if (q.t > from) pts.push({ t: q.t, fl: q.lane });
    const at = (fl, tt) => {
      const pr = this.proj((tt - t) * speed);
      const center = this.x0 + laneW * (fl + 0.5);
      return { x: this.projX(center, pr.s), y: pr.y, s: pr.s };
    };
    const dead = n.broke || (n.judged && !n.hit);
    const dim = holding && !n.held;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // glowing ribbon: colour edges with a bright white core
    for (let i = 1; i < pts.length; i++) {
      const a = at(pts[i - 1].fl, pts[i - 1].t);
      const b = at(pts[i].fl, pts[i].t);
      if (b.y < -60) break;
      const w = Math.max(2, laneW * 0.48 * (a.s + b.s) / 2);
      const colA = this.laneColor(pts[i - 1].fl), colB = this.laneColor(pts[i].fl);
      const grad = g.createLinearGradient(a.x, a.y, b.x, b.y);
      grad.addColorStop(0, shade(colA, 0.32));
      grad.addColorStop(1, shade(colB, 0.32));
      g.globalAlpha = dead ? 0.18 : dim ? 0.4 : 0.95;
      g.shadowColor = colA;
      g.shadowBlur = w * 0.75;
      g.strokeStyle = grad;
      g.lineWidth = w;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.shadowBlur = 0;
      g.globalAlpha = dead ? 0.14 : dim ? 0.28 : 0.95;
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = Math.max(1.5, w * 0.36);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.shadowBlur = 0;
    // end cap
    const lastP = pts[pts.length - 1];
    const last = at(lastP.fl, lastP.t);
    const spCap = this.noteSprites[Math.max(0, Math.min(this.lanes - 1, Math.round(lastP.fl)))];
    const cw = spCap.SW * last.s, ch = spCap.SH * last.s;
    g.globalAlpha = dead ? 0.2 : dim ? 0.45 : 0.7;
    if (cw > 3) g.drawImage(spCap.canvas, last.x - cw / 2, last.y - ch / 2, cw, ch);
    // the note at the front: sits on the line, pulsing, while held
    const fl = pts[0].fl;
    const hs = this.noteSprites[Math.max(0, Math.min(this.lanes - 1, Math.round(fl)))];
    const pr0 = this.proj((pts[0].t - t) * speed);
    const hx = this.projX(this.x0 + laneW * (fl + 0.5), pr0.s);
    const hy = holding ? pr0.y : headY;
    g.globalAlpha = dead ? 0.3 : dim ? 0.6 : 1;
    if (holding) {
      const pulse = n.held ? 1 + 0.08 * Math.sin(performance.now() / 50) : 0.92;
      const w = hs.SW * pr0.s * pulse, h = hs.SH * pr0.s * pulse;
      if (w > 3) g.drawImage(hs.canvas, hx - w / 2, hy - h / 2, w, h);
      if (n.held) {
        g.globalAlpha = 0.5;
        g.fillStyle = '#fff';
        roundRect(g, hx, hy, laneW * pr0.s * 0.8, noteH * pr0.s * 0.7, laneW * pr0.s * 0.15);
        g.fill();
      }
    } else if (!(n.judged && n.hit)) {
      const w = hs.SW * pr0.s, h = hs.SH * pr0.s;
      if (w > 3) g.drawImage(hs.canvas, hx - w / 2, hy - h / 2, w, h);
    }
    g.globalAlpha = 1;
  }

  // The tap line: a thin glowing line with lane flashes and hit rings.
  drawHitLine(now, down, beatGlow, t) {
    const g = this.g;
    const { lanes, laneW, x0, hitY, noteH } = this;
    const xL = x0, xR = x0 + laneW * lanes;
    const barW = xR - xL;
    const bandH = Math.max(18, noteH * 0.45);

    g.save();
    const band = g.createLinearGradient(0, hitY - bandH, 0, hitY + bandH);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.42, 'rgba(255,255,255,0.3)');
    band.addColorStop(0.5, `rgba(255,255,255,${0.7 + beatGlow * 0.2})`);
    band.addColorStop(0.58, 'rgba(255,255,255,0.3)');
    band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band;
    g.fillRect(xL, hitY - bandH, barW, bandH * 2);

    for (let l = 0; l < lanes; l++) {
      const since = t - this.laneFlash[l];
      const lit = Math.max(down[l] ? 1 : 0, Math.max(0, 1 - since * 6));
      if (lit <= 0.01) continue;
      const a = x0 + l * laneW;
      const lg = g.createLinearGradient(0, hitY - bandH, 0, hitY + bandH);
      lg.addColorStop(0, rgba(COLORS[l], 0));
      lg.addColorStop(0.5, rgba(COLORS[l], 0.42 * lit));
      lg.addColorStop(1, rgba(COLORS[l], 0));
      g.fillStyle = lg;
      g.fillRect(a, hitY - bandH, laneW, bandH * 2);
    }

    if (this.ripples && this.ripples.length) {
      this.ripples = this.ripples.filter((r) => {
        const k = (now - r.t0) / 420;
        if (k >= 1) return false;
        g.save();
        g.globalAlpha = (1 - k) * r.a;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 3 * (1 - k) + 1;
        g.shadowColor = '#ff8fc8';
        g.shadowBlur = 12 * (1 - k);
        g.beginPath();
        g.ellipse(r.x, hitY, laneW * (0.16 + k * 0.5), laneW * (0.07 + k * 0.2), 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
        return true;
      });
    }

    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 2;
    for (let l = 1; l < lanes; l++) {
      const bx = x0 + l * laneW;
      g.beginPath();
      g.moveTo(bx, hitY - 9);
      g.lineTo(bx, hitY + 9);
      g.stroke();
    }

    g.shadowColor = 'rgba(255, 120, 195, 0.9)';
    g.shadowBlur = 16 + beatGlow * 10;
    g.strokeStyle = 'rgba(255,255,255,0.98)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(xL, hitY); g.lineTo(xR, hitY); g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255, 160, 210, 0.9)';
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(xL, hitY); g.lineTo(xR, hitY); g.stroke();

    for (const x of [xL, xR]) {
      g.fillStyle = '#ffffff';
      g.strokeStyle = 'rgba(255, 130, 200, 0.95)';
      g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, hitY, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.restore();
  }
}
