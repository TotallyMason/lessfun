/* LessFun — iPhone 18 Pro unboxing · realistic box tabs, lid, phone, film, accessories, Hello screen */
(function (global) {
    'use strict';

    var STYLE_ID = 'unboxStyles';
    var root = null;
    var container = null;
    var seq = 0;
    var finish = 'burgundy';
    var stage = 0;
    var tabTop = false;
    var tabBottom = false;
    var showBack = false;
    var soundOn = true;
    var audioCtx = null;
    var timers = [];

    var FINISHES = {
        burgundy: { name: 'Burgundy', part: 'MJQ54LL/A', base: '#6b1e2d', light: '#8f2e42', dark: '#4d1220', frame: '#7a2536', frameLight: '#a34a5c', frameDark: '#45101b', logo: 'rgba(255,255,255,.22)' },
        black: { name: 'Black', part: 'MJQ34LL/A', base: '#1a1a1d', light: '#2f2f34', dark: '#0b0b0d', frame: '#242427', frameLight: '#44444a', frameDark: '#111113', logo: 'rgba(255,255,255,.15)' },
        silver: { name: 'Silver', part: 'MJQ44LL/A', base: '#d7dbe1', light: '#f6f8fa', dark: '#a8afb8', frame: '#c7ccd3', frameLight: '#f2f4f7', frameDark: '#9aa1ab', logo: 'rgba(0,0,0,.25)' },
        glacier: { name: 'Glacier', part: 'MJQ64LL/A', base: '#a8c8e3', light: '#d3e8f7', dark: '#7da7c8', frame: '#94b9d6', frameLight: '#c4def2', frameDark: '#6f96b4', logo: 'rgba(255,255,255,.45)' }
    };

    var APPLE_PATH = 'M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z';

    function later(fn, ms) {
        var id = setTimeout(function () {
            var i = timers.indexOf(id);
            if (i >= 0) timers.splice(i, 1);
            fn();
        }, ms);
        timers.push(id);
        return id;
    }

    function clearTimers() {
        for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
        timers = [];
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
.unbox-wrap{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;background:radial-gradient(circle at 50% 0%,#26303c 0%,#11161d 55%,#080b10 100%);font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,sans-serif;color:#eef4fb;display:flex;flex-direction:column;align-items:center;padding:16px 14px 20px;box-sizing:border-box;gap:8px}
.unbox-head{width:100%;max-width:600px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.unbox-title{font-size:clamp(20px,4.4vw,28px);font-weight:800;letter-spacing:-.03em;line-height:1}
.unbox-title small{display:block;font-size:9px;font-weight:800;letter-spacing:.18em;color:rgba(238,244,251,.48);margin-top:4px}
.unbox-head-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.unbox-finishes{display:flex;gap:7px}
.unbox-finish{width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.25);cursor:pointer;padding:0;transition:transform .15s,box-shadow .15s}
.unbox-finish:hover{transform:scale(1.08)}
.unbox-finish.is-on{border-color:#fff;box-shadow:0 0 0 2px rgba(95,231,255,.6)}
.unbox-sound{border:0;background:rgba(255,255,255,.08);color:#cfe6ff;font:inherit;font-size:9px;font-weight:800;letter-spacing:.08em;padding:5px 9px;border-radius:999px;cursor:pointer}
.unbox-sound.is-off{color:rgba(238,244,251,.4)}
.unbox-steps{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
.unbox-step{font-size:9px;font-weight:800;letter-spacing:.05em;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,.06);color:rgba(238,244,251,.42);transition:background .2s,color .2s}
.unbox-step.is-on{background:rgba(95,231,255,.2);color:#9feaff}
.unbox-step.is-done{color:rgba(238,244,251,.78)}
.unbox-instruction{min-height:22px;font-size:clamp(13px,2.8vw,16px);font-weight:600;text-align:center;color:#cfe6ff;text-shadow:0 1px 8px rgba(0,0,0,.4)}
.unbox-stage{flex:1 1 auto;display:flex;align-items:center;justify-content:center;width:100%;max-width:660px;min-height:0}
.unbox-foot{display:flex;align-items:center;gap:10px;font-size:10px;color:rgba(238,244,251,.46);flex-wrap:wrap;justify-content:center;text-align:center}
.unbox-foot-btn{border:0;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.08);color:#eef4fb;font:inherit;font-size:9.5px;font-weight:800;letter-spacing:.06em;cursor:pointer}
.unbox-foot-btn:hover{background:rgba(255,255,255,.16)}
.unbox-reset{background:rgba(95,231,255,.14);color:#9feaff}
.ub-scene{display:flex;justify-content:center;align-items:center;padding:4px 0;animation:ubRise .42s cubic-bezier(.22,.9,.28,1) both}
.ub-box{position:relative;width:clamp(190px,50vw,240px);aspect-ratio:220/440;filter:drop-shadow(0 24px 30px rgba(0,0,0,.55))}
.ub-lid{position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg,#ffffff,#eef0f3 58%,#dbdfe4 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08),inset 0 1px 0 rgba(255,255,255,.9);display:flex;align-items:center;justify-content:center;overflow:visible;transition:transform .45s cubic-bezier(.22,.9,.28,1),opacity .45s;touch-action:none}
.ub-lid::before{content:"";position:absolute;inset:0;border-radius:inherit;background:repeating-linear-gradient(115deg,rgba(0,0,0,.015) 0 2px,transparent 2px 5px);pointer-events:none}
.ub-box.is-liftable .ub-lid{cursor:grab}
.ub-lid.is-dragging{transition:none;cursor:grabbing}
.ub-lid.is-lifting{transform:translateY(-120%) rotate(-4deg);opacity:0}
.ub-box-front{width:86%;height:auto;display:flex;position:relative;z-index:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.18))}
.ub-tray{position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg,#f6f7f9,#dfe3e8 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,.07);display:flex;align-items:center;justify-content:center;overflow:hidden}
.ub-tray-inner{position:relative;width:88%;height:92%;border-radius:16px;background:linear-gradient(160deg,#f8f9fb,#e7eaee);box-shadow:inset 0 2px 8px rgba(0,0,0,.14),inset 0 -1px 0 rgba(255,255,255,.9);display:flex;align-items:center;justify-content:center}
.ub-phone-rest{width:80%;display:flex;filter:drop-shadow(0 8px 12px rgba(0,0,0,.28))}
.ub-phone-svg{width:100%;height:auto;display:block}
.ub-tab{position:absolute;left:0;right:0;height:10%;border:0;background:transparent;cursor:grab;padding:0;display:flex;align-items:center;justify-content:flex-start;z-index:3;transition:transform .38s cubic-bezier(.3,.9,.3,1),opacity .38s;touch-action:none}
.ub-tab-top{top:0}
.ub-tab-bottom{bottom:0}
.ub-tab::before{content:"";position:absolute;left:6%;right:6%;top:50%;border-top:2px dashed rgba(0,0,0,.26)}
.ub-tab::after{content:"";position:absolute;left:4%;right:4%;bottom:1px;height:1px;background:linear-gradient(90deg,transparent,rgba(0,0,0,.08),transparent)}
.ub-tab.is-dragging{transition:none;cursor:grabbing}
.ub-tab-arrow{position:relative;z-index:1;width:clamp(25px,6.4vw,32px);height:clamp(25px,6.4vw,32px);border-radius:50%;background:linear-gradient(160deg,#63e27c,#3cc454);color:#fff;font-weight:900;font-size:16px;display:flex;align-items:center;justify-content:center;margin-left:5%;box-shadow:0 2px 6px rgba(0,0,0,.28)}
.ub-tab.is-pulled{transform:translateX(122%) rotate(3deg);opacity:0;pointer-events:none}
.ub-box-back{position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg,#ffffff,#eef0f3 60%,#dfe3e8);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);padding:6% 6%;box-sizing:border-box;display:flex;overflow:hidden;animation:ubFlip .38s ease both;z-index:1}
.ub-label{width:100%;height:100%;display:flex;flex-direction:column;color:#1b1b1d;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif;overflow:hidden}
.ub-label-title{font-size:clamp(10px,3vw,14px);font-weight:700;letter-spacing:-.01em;line-height:1.1}
.ub-label-sub{font-size:clamp(5px,1.5vw,7.2px);color:#6b6b70;margin-bottom:5px}
.ub-label-row{display:flex;gap:7px;align-items:flex-start;margin-bottom:5px}
.ub-label-qr{width:33%;flex:0 0 auto}
.ub-label-qr svg{width:100%;height:auto;display:block}
.ub-label-scan{font-size:clamp(5px,1.4vw,6.8px);line-height:1.35;color:#2f3034;font-weight:600}
.ub-label-text{font-size:clamp(5px,1.38vw,6.8px);line-height:1.38;color:#3a3a3f}
.ub-label-spacer{flex:1;min-height:6px}
.ub-label-small{font-size:clamp(4.4px,1.2vw,6px);line-height:1.34;color:#555}
.ub-label-model{font-size:clamp(5px,1.4vw,6.8px);font-weight:700;margin:5px 0 3px}
.ub-label-bars{display:flex;gap:6px;align-items:flex-start}
.ub-label-bars>div{flex:1;min-width:0}
.ub-label-bars svg{width:100%;height:22px;display:block}
.ub-label-bars small{display:block;font-size:4.4px;color:#444;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.ub-label-recycle{display:flex;align-items:center;gap:3px;font-size:clamp(4.8px,1.3vw,6.4px);margin-top:4px;color:#333}
.ub-rec-icon{font-size:11px;line-height:1}
.ub-label-foot{font-size:clamp(4.4px,1.2vw,5.8px);color:#666;margin-top:3px}
.ub-phone-tray{width:80%;padding:0;border:0;background:transparent;cursor:grab;touch-action:none;transition:transform .46s cubic-bezier(.22,.9,.28,1),opacity .46s;filter:drop-shadow(0 8px 12px rgba(0,0,0,.28))}
.ub-phone-tray.is-dragging{transition:none;cursor:grabbing}
.ub-phone-tray.is-lifting{transform:translateY(-130%) scale(1.08);opacity:0;pointer-events:none}
.ub-stage-col{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%;position:relative}
.ub-reveal{display:flex;align-items:center;justify-content:center;gap:clamp(14px,5vw,44px);flex-wrap:wrap;width:100%;padding:4px 0}
.ub-phone-front{position:relative;width:clamp(150px,38vw,205px);aspect-ratio:220/440;filter:drop-shadow(0 20px 24px rgba(0,0,0,.5));animation:ubRise .5s cubic-bezier(.22,.9,.28,1) both}
.ub-phone-front .ub-phone-svg{width:100%;height:100%;display:block}
.ub-film{position:absolute;inset:2.9% 6.8%;border:0;padding:0;border-radius:22px;cursor:grab;touch-action:none;background:linear-gradient(135deg,#ffffff 0%,#f3f4f7 48%,#e4e7ec 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08),0 1px 2px rgba(0,0,0,.25);overflow:visible;transition:transform .5s cubic-bezier(.3,.9,.3,1),opacity .5s;transform:rotate(-.55deg)}
.ub-film::after{content:"";position:absolute;left:8%;right:8%;bottom:11%;height:16%;background:repeating-linear-gradient(90deg,rgba(0,0,0,.06) 0 2px,transparent 2px 7px);border-radius:6px}
.ub-film.is-dragging{transition:none;transform:rotate(-.55deg);cursor:grabbing}
.ub-film-tab{position:absolute;top:8px;right:10px;padding:2px 8px;border-radius:999px;background:#fbfcfe;color:#5b6472;border:1px solid rgba(0,0,0,.12);font-size:8px;font-weight:800;letter-spacing:.12em;box-shadow:0 1px 3px rgba(0,0,0,.22);display:flex;align-items:center;gap:3px}
.ub-film.is-peeling{transform:translate(45%,-122%) rotate(17deg);opacity:0;pointer-events:none}
.ub-boot{position:absolute;inset:2.9% 6.8%;border-radius:22px;background:#000;display:flex;align-items:center;justify-content:center;pointer-events:none;animation:ubBoot 1.5s ease forwards}
.ub-boot svg{width:21%;height:auto;display:block}
.ub-box-open{width:clamp(150px,38vw,205px)}
.ub-tray-access{align-items:stretch;justify-content:space-between;padding:7%;box-sizing:border-box;flex-direction:column;gap:8px}
.ub-acc{flex:0 0 56%;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:9px;background:#fff;border-radius:10px;padding:8px 10px;box-shadow:inset 0 1px 3px rgba(0,0,0,.09),0 1px 0 rgba(255,255,255,.9)}
.ub-acc-art{width:88px;height:66px;flex:0 0 auto;display:flex;align-items:center;justify-content:center}
.ub-acc-art svg{width:100%;height:100%;display:block}
.ub-acc-name{font-size:clamp(8.5px,1.7vw,10.5px);font-weight:700;color:#3a3f47;line-height:1.2}
.ub-acc-name small{display:block;font-weight:600;font-size:clamp(7px,1.4vw,8.6px);color:#8a919b;margin-top:3px}
.ub-acc-note{flex:1 1 auto;display:flex;align-items:center;justify-content:center;text-align:center;font-size:clamp(7.5px,1.5vw,9px);font-weight:700;color:#8a919b;padding:4px 2px;line-height:1.5}
.ub-done{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:16px;background:rgba(76,217,100,.12);border:1px solid rgba(76,217,100,.3);animation:ubRise .4s cubic-bezier(.22,.9,.28,1) both;max-width:100%;flex-wrap:wrap;justify-content:center}
.ub-done-badge{width:26px;height:26px;flex:0 0 auto;border-radius:50%;background:#4cd964;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:14px}
.ub-done b{display:block;font-size:15px;letter-spacing:-.01em}
.ub-done span{display:block;font-size:10.5px;color:rgba(238,244,251,.72);margin-top:2px;line-height:1.35}
.ub-power-btn{border:0;padding:8px 14px;border-radius:999px;background:#4cd964;color:#06230d;font:inherit;font-size:11px;font-weight:800;letter-spacing:.04em;cursor:pointer}
.ub-power-btn:hover{filter:brightness(1.06)}
.ub-confetti-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.ub-confetti{position:absolute;top:18%;left:50%;width:7px;height:11px;border-radius:2px;opacity:0;animation:ubConf 1.7s ease-out forwards;animation-delay:var(--d);background:var(--c)}
@keyframes ubRise{0%{opacity:0;transform:translateY(16px) scale(.97)}100%{opacity:1;transform:none}}
@keyframes ubFlip{0%{opacity:.2;transform:scaleX(.15)}100%{opacity:1;transform:none}}
@keyframes ubBoot{0%{opacity:1}55%{opacity:1}100%{opacity:0;visibility:hidden}}
@keyframes ubConf{0%{opacity:0;transform:translate(0,0) rotate(0)}12%{opacity:1}100%{opacity:0;transform:translate(var(--x),200px) rotate(var(--r))}}
`;
        document.head.appendChild(style);
    }

    /* ------------------------- sound ------------------------- */

    function ensureAudio() {
        if (!soundOn) return null;
        try {
            if (!audioCtx) audioCtx = new (global.AudioContext || global.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            return audioCtx;
        } catch (e) { return null; }
    }

    function noiseSource(ac, dur) {
        var len = Math.max(1, Math.floor(ac.sampleRate * dur));
        var buf = ac.createBuffer(1, len, ac.sampleRate);
        var ch = buf.getChannelData(0);
        for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        var src = ac.createBufferSource();
        src.buffer = buf;
        return src;
    }

    function noiseSfx(type, f0, f1, q, gainPeak, dur, hp) {
        var ac = ensureAudio();
        if (!ac) return;
        var t = ac.currentTime;
        var src = noiseSource(ac, dur);
        var filt = ac.createBiquadFilter();
        filt.type = type;
        filt.Q.value = q || 1;
        filt.frequency.setValueAtTime(f0, t);
        filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
        var gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(gainPeak, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(filt);
        filt.connect(gain);
        if (hp) {
            var hpF = ac.createBiquadFilter();
            hpF.type = 'highpass';
            hpF.frequency.value = hp;
            gain.connect(hpF);
            hpF.connect(ac.destination);
        } else {
            gain.connect(ac.destination);
        }
        src.start(t);
        src.stop(t + dur + 0.02);
    }

    function chimeSfx() {
        var ac = ensureAudio();
        if (!ac) return;
        var t = ac.currentTime;
        var freqs = [392, 523.25, 659.25];
        for (var i = 0; i < freqs.length; i++) {
            var osc = ac.createOscillator();
            var g = ac.createGain();
            osc.type = 'sine';
            osc.frequency.value = freqs[i];
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.085, t + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
            osc.connect(g);
            g.connect(ac.destination);
            osc.start(t + i * 0.05);
            osc.stop(t + 1 + i * 0.05);
        }
    }

    function sfx(kind) {
        if (!soundOn) return;
        if (kind === 'tear') noiseSfx('bandpass', 900, 3400, 0.9, 0.32, 0.4, 0);
        else if (kind === 'slide') noiseSfx('lowpass', 700, 180, 0.7, 0.2, 0.48, 0);
        else if (kind === 'lift') noiseSfx('bandpass', 420, 1300, 0.8, 0.14, 0.32, 0);
        else if (kind === 'peel') noiseSfx('bandpass', 2400, 6200, 1.4, 0.26, 0.55, 1200);
        else if (kind === 'tap') noiseSfx('lowpass', 1600, 600, 1, 0.08, 0.06, 0);
        else if (kind === 'boot') chimeSfx();
    }

    /* ------------------------- graphics ------------------------- */

    function lens(cx, cy, r) {
        return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#121419" stroke="rgba(255,255,255,.16)" stroke-width="2"/>' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.84).toFixed(1) + '" fill="#0a0c10" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/>' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.5).toFixed(1) + '" fill="#131c2b"/>' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.3).toFixed(1) + '" fill="#0b1018"/>' +
            '<circle cx="' + (cx - r * 0.25).toFixed(1) + '" cy="' + (cy - r * 0.25).toFixed(1) + '" r="' + (r * 0.15).toFixed(1) + '" fill="rgba(120,180,255,.75)"/>' +
            '<circle cx="' + (cx + r * 0.2).toFixed(1) + '" cy="' + (cy + r * 0.22).toFixed(1) + '" r="' + (r * 0.08).toFixed(1) + '" fill="rgba(180,120,255,.5)"/>';
    }

    function phoneBackSvg() {
        var f = FINISHES[finish] || FINISHES.burgundy;
        var s = ++seq;
        var gf = 'ubf' + s, gg = 'ubg' + s, gp = 'ubp' + s, gs = 'ubs' + s;
        return '<svg viewBox="0 0 220 440" class="ub-phone-svg" aria-hidden="true">' +
            '<defs>' +
            '<linearGradient id="' + gf + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + f.frameDark + '"/><stop offset=".12" stop-color="' + f.frameLight + '"/><stop offset=".5" stop-color="' + f.frame + '"/><stop offset=".88" stop-color="' + f.frameLight + '"/><stop offset="1" stop-color="' + f.frameDark + '"/></linearGradient>' +
            '<linearGradient id="' + gg + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + f.light + '"/><stop offset=".45" stop-color="' + f.base + '"/><stop offset="1" stop-color="' + f.dark + '"/></linearGradient>' +
            '<linearGradient id="' + gp + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + f.light + '"/><stop offset="1" stop-color="' + f.base + '"/></linearGradient>' +
            '<linearGradient id="' + gs + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.22)"/><stop offset=".35" stop-color="rgba(255,255,255,.02)"/><stop offset="1" stop-color="rgba(0,0,0,.12)"/></linearGradient>' +
            '</defs>' +
            '<rect x="4" y="126" width="6" height="46" rx="3" fill="' + f.frameLight + '"/>' +
            '<rect x="4" y="194" width="6" height="34" rx="3" fill="' + f.frame + '"/>' +
            '<rect x="210" y="112" width="6" height="18" rx="3" fill="' + f.frame + '"/>' +
            '<rect x="210" y="146" width="6" height="46" rx="3" fill="' + f.frameLight + '"/>' +
            '<rect x="210" y="200" width="6" height="46" rx="3" fill="' + f.frameLight + '"/>' +
            '<rect x="8" y="4" width="204" height="432" rx="36" fill="url(#' + gf + ')"/>' +
            '<rect x="12" y="8" width="196" height="424" rx="32" fill="url(#' + gg + ')"/>' +
            '<rect x="18" y="14" width="184" height="94" rx="28" fill="url(#' + gp + ')" opacity=".92"/>' +
            '<rect x="18" y="14" width="184" height="94" rx="28" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="1.5"/>' +
            '<rect x="20" y="16" width="180" height="90" rx="26" fill="none" stroke="rgba(0,0,0,.15)" stroke-width="1"/>' +
            lens(54, 46, 19) + lens(54, 82, 19) + lens(102, 64, 19) +
            '<circle cx="178" cy="46" r="9" fill="#efe9dc"/><circle cx="178" cy="46" r="9" fill="none" stroke="rgba(0,0,0,.25)"/><circle cx="178" cy="46" r="4.5" fill="#cfc5b1"/>' +
            '<circle cx="178" cy="82" r="5" fill="#0b0c0e"/><circle cx="160" cy="64" r="2.4" fill="#0b0c0e"/>' +
            '<g transform="translate(76.4 179) scale(0.2)" fill="' + f.logo + '"><path d="' + APPLE_PATH + '"/></g>' +
            '<rect x="12" y="8" width="196" height="424" rx="32" fill="url(#' + gs + ')"/>' +
            '<rect x="94" y="429" width="32" height="8" rx="4" fill="#0a0b0d"/>' +
            '<g fill="#15171c"><circle cx="64" cy="434" r="2"/><circle cx="72" cy="434" r="2"/><circle cx="80" cy="434" r="2"/><circle cx="140" cy="434" r="2"/><circle cx="148" cy="434" r="2"/><circle cx="156" cy="434" r="2"/></g>' +
            '<circle cx="86" cy="434" r="1.6" fill="#101216"/>' +
            '<rect x="154" y="2.5" width="34" height="3" rx="1.5" fill="rgba(255,255,255,.22)"/>' +
            '</svg>';
    }

    function phoneFrontSvg(mode) {
        var f = FINISHES[finish] || FINISHES.burgundy;
        var s = ++seq;
        var gf = 'ubff' + s, gsc = 'ubfs' + s, gw = 'ubfw' + s;
        var defs = '<linearGradient id="' + gf + '" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="' + f.frameDark + '"/><stop offset=".12" stop-color="' + f.frameLight + '"/><stop offset=".5" stop-color="' + f.frame + '"/><stop offset=".88" stop-color="' + f.frameLight + '"/><stop offset="1" stop-color="' + f.frameDark + '"/></linearGradient>' +
            '<linearGradient id="' + gw + '" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="#ff7a59"/><stop offset=".35" stop-color="#d64ea8"/><stop offset=".7" stop-color="#6d4bd8"/><stop offset="1" stop-color="#2f7fd8"/></linearGradient>' +
            '<linearGradient id="' + gsc + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.16)"/><stop offset=".4" stop-color="rgba(255,255,255,0)"/><stop offset="1" stop-color="rgba(255,255,255,.04)"/></linearGradient>';
        var screen;
        if (mode === 'hello' || mode === 'boot') {
            screen = '<rect x="15" y="11" width="190" height="418" rx="29" fill="url(#' + gw + ')"/>' +
                '<circle cx="60" cy="330" r="110" fill="rgba(255,255,255,.10)"/>' +
                '<circle cx="180" cy="120" r="90" fill="rgba(255,255,255,.08)"/>' +
                '<circle cx="150" cy="380" r="70" fill="rgba(255,255,255,.07)"/>' +
                '<text x="110" y="252" text-anchor="middle" font-family="\'Snell Roundhand\',\'Brush Script MT\',cursive" font-size="54" fill="#fff">hello</text>' +
                '<rect x="78" y="414" width="64" height="4" rx="2" fill="rgba(255,255,255,.8)"/>';
        } else {
            screen = '<rect x="15" y="11" width="190" height="418" rx="29" fill="#06070a"/>' +
                '<path d="M15 250 L205 80 L205 140 L15 330 Z" fill="rgba(255,255,255,.045)"/>' +
                '<path d="M15 380 L205 210 L205 240 L15 420 Z" fill="rgba(255,255,255,.03)"/>';
        }
        return '<svg viewBox="0 0 220 440" class="ub-phone-svg" aria-hidden="true">' +
            '<defs>' + defs + '</defs>' +
            '<rect x="210" y="126" width="6" height="46" rx="3" fill="' + f.frameLight + '"/>' +
            '<rect x="210" y="194" width="6" height="34" rx="3" fill="' + f.frame + '"/>' +
            '<rect x="4" y="112" width="6" height="18" rx="3" fill="' + f.frame + '"/>' +
            '<rect x="4" y="146" width="6" height="46" rx="3" fill="' + f.frameLight + '"/>' +
            '<rect x="4" y="200" width="6" height="46" rx="3" fill="' + f.frameLight + '"/>' +
            '<rect x="8" y="4" width="204" height="432" rx="36" fill="url(#' + gf + ')"/>' +
            '<rect x="11" y="7" width="198" height="426" rx="33" fill="#050608"/>' +
            screen +
            '<rect x="92" y="24" width="36" height="13" rx="6.5" fill="#000"/>' +
            '<circle cx="124" cy="30.5" r="2.2" fill="#0b1220"/>' +
            '<rect x="15" y="11" width="190" height="418" rx="29" fill="url(#' + gsc + ')"/>' +
            '</svg>';
    }

    function qrSvg() {
        var n = 21, cell = 5, rects = '';
        function finder(fx, fy) {
            var dx = x - fx, dy = y - fy;
            if (dx < 0 || dx > 6 || dy < 0 || dy > 6) return 0;
            if (dx === 0 || dx === 6 || dy === 0 || dy === 6) return 1;
            if (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4) return 1;
            return 0;
        }
        var x, y;
        for (y = 0; y < n; y++) {
            for (x = 0; x < n; x++) {
                var on = 0;
                if (x < 8 && y < 8) on = finder(0, 0);
                else if (x > 12 && y < 8) on = finder(14, 0);
                else if (x < 8 && y > 12) on = finder(0, 14);
                else if ((x < 8 && y > 12) || (x < 8 && y < 8)) on = 0;
                else {
                    var h = Math.sin((x + 1) * 12.9898 + (y + 1) * 78.233) * 43758.5453;
                    on = (h - Math.floor(h)) > 0.52 ? 1 : 0;
                }
                if (on) rects += '<rect x="' + (x * cell) + '" y="' + (y * cell) + '" width="' + cell + '" height="' + cell + '"/>';
            }
        }
        return '<svg viewBox="0 0 ' + (n * cell) + ' ' + (n * cell) + '" shape-rendering="crispEdges" aria-hidden="true"><rect width="100%" height="100%" fill="#fff"/><g fill="#111">' + rects + '</g></svg>';
    }

    function barcodeSvg(seed) {
        var x = 0, bars = '', state = (seed * 9973 + 17) & 0x7fffffff;
        for (var i = 0; i < 52; i++) {
            state = (state * 1103515245 + 12345) & 0x7fffffff;
            var w = 1 + (state % 3);
            if (i % 2 === 0) bars += '<rect x="' + x + '" y="0" width="' + w + '" height="34"/>';
            x += w + 1 + ((state >> 3) % 2);
        }
        return '<svg viewBox="0 0 ' + x + ' 34" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><g fill="#111">' + bars + '</g></svg>';
    }

    function boxBackHtml() {
        var f = FINISHES[finish] || FINISHES.burgundy;
        return '<div class="ub-box-back">' +
            '<div class="ub-label">' +
            '<div class="ub-label-title">iPhone 18 Pro</div>' +
            '<div class="ub-label-sub">Designed by Apple in California</div>' +
            '<div class="ub-label-row">' +
            '<div class="ub-label-qr">' + qrSvg() + '</div>' +
            '<div class="ub-label-scan">(EN) Scan to learn more about your iPhone and requirements for use.</div>' +
            '</div>' +
            '<div class="ub-label-text">Includes iPhone 18 Pro and USB-C Charge Cable.<br>(FR) Inclut l’iPhone 18 Pro et le câble de charge USB-C.<br>(DE) Enthält iPhone 18 Pro und USB-C-Ladekabel.<br>(ES) Incluye iPhone 18 Pro y cable de carga USB-C.<br>(IT) Include iPhone 18 Pro e cavo di ricarica USB-C.<br>(PT) Inclui iPhone 18 Pro e cabo de carga USB-C.<br>Use iPhone with a compatible USB-C power adapter, sold separately.<br>Apple, the Apple logo, and iPhone are trademarks of Apple Inc., registered in the U.S. and other countries and regions.</div>' +
            '<div class="ub-label-spacer"></div>' +
            '<div class="ub-label-small">Apple Inc., One Apple Park Way, Cupertino, CA 95014 USA<br>Apple Operations International Ltd., Hollyhill Industrial Estate, Cork, Ireland<br>Model A3472 · Rated 5–15 V ⎓ 3 A max</div>' +
            '<div class="ub-label-model">' + f.part + ' · iPhone 18 Pro · ' + f.name + ' · 256GB</div>' +
            '<div class="ub-label-bars">' +
            '<div>' + barcodeSvg(1) + '<small>EID 8904903200500881300304987453171</small></div>' +
            '<div>' + barcodeSvg(2) + '<small>' + f.part + ' · Model A3472</small></div>' +
            '</div>' +
            '<div class="ub-label-recycle"><span class="ub-rec-icon">♻</span><span>Paper packaging. Please recycle.</span></div>' +
            '<div class="ub-label-foot">apple.com © 2026 Apple Inc. All rights reserved.</div>' +
            '</div>' +
            '</div>';
    }

    function cableSvg() {
        var s = ++seq;
        var p = 'ubbraid' + s;
        return '<svg viewBox="0 0 140 90" aria-hidden="true">' +
            '<defs><pattern id="' + p + '" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#e9ebef"/><path d="M0 3 L3 0 L6 3 L3 6 Z" fill="#c6cbd3" opacity=".85"/></pattern></defs>' +
            '<path d="M24 70 C6 70 6 28 30 28 C54 28 54 62 80 62 C108 62 108 26 84 26" fill="none" stroke="url(#' + p + ')" stroke-width="11" stroke-linecap="round"/>' +
            '<path d="M24 70 C6 70 6 28 30 28 C54 28 54 62 80 62 C108 62 108 26 84 26" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.4" stroke-dasharray="2 4" stroke-linecap="round"/>' +
            '<rect x="78" y="8" width="26" height="14" rx="6" fill="#d9dde4" stroke="#b7bcc5"/>' +
            '<rect x="102" y="11" width="15" height="8" rx="4" fill="#eef1f5" stroke="#aeb4be"/>' +
            '<rect x="108" y="13" width="6" height="4" rx="2" fill="#8f96a1"/>' +
            '</svg>';
    }

    function accItem(svg, name, sub) {
        return '<div class="ub-acc"><div class="ub-acc-art">' + svg + '</div><div class="ub-acc-name">' + name + (sub ? '<small>' + sub + '</small>' : '') + '</div></div>';
    }

    function openBoxHtml() {
        return '<div class="ub-box ub-box-open" aria-label="Box contents">' +
            '<div class="ub-tray"><div class="ub-tray-inner ub-tray-access">' +
            accItem(cableSvg(), 'USB-C Charge Cable (1 m)', 'Braided USB-C to USB-C') +
            '<div class="ub-acc-note">In the box: iPhone 18 Pro and the USB-C cable.<br>No power adapter · No EarPods · No SIM pin</div>' +
            '</div></div></div>';
    }

    function confettiHtml() {
        var colors = ['#4cd964', '#5fe7ff', '#ffd166', '#ff6f91', '#c084fc', '#ffffff'];
        var out = '<div class="ub-confetti-layer" aria-hidden="true">';
        for (var i = 0; i < 18; i++) {
            var x = (Math.random() * 240 - 120).toFixed(0) + 'px';
            var r = (Math.random() * 720 - 360).toFixed(0) + 'deg';
            var d = (Math.random() * 0.35).toFixed(2) + 's';
            var c = colors[i % colors.length];
            out += '<span class="ub-confetti" style="--x:' + x + ';--r:' + r + ';--d:' + d + ';--c:' + c + '"></span>';
        }
        return out + '</div>';
    }

    function doneHtml() {
        if (stage === 4) {
            return '<div class="ub-done"><span class="ub-done-badge">✓</span><div><b>Unboxed!</b><span>In the box: iPhone 18 Pro and USB-C Charge Cable (1 m). No power adapter, EarPods or SIM pin. eSIM only.</span></div><button type="button" class="ub-power-btn" id="ubPowerBtn">Turn on</button></div>';
        }
        return '<div class="ub-done"><span class="ub-done-badge">✓</span><div><b>Hello!</b><span>iPhone 18 Pro is on the Hello screen. That is the end of unboxing.</span></div></div>';
    }

    function instructionText() {
        if (stage === 0) {
            if (showBack) return 'Box back label: model number, barcodes and recycling info.';
            if (!tabTop) return 'Drag the green arrow tab to the right. (Top edge)';
            if (!tabBottom) return 'Now drag the green arrow tab to the right. (Bottom edge)';
        }
        if (stage === 1) return 'Slide the lid off the box.';
        if (stage === 2) return 'Lift the iPhone 18 Pro out of the box.';
        if (stage === 3) return 'Peel the white film off the screen.';
        if (stage === 4) return 'Unboxed! Press Turn on to see the Hello screen.';
        return 'Hello! Unboxing complete.';
    }

    var steps = ['Tabs', 'Lid', 'Phone', 'Film', 'Done'];

    function boxFrontHtml() {
        if (showBack) return boxBackHtml();
        return '<div class="ub-box-front">' + phoneBackSvg() + '</div>';
    }

    function trayWithPhone(interactive) {
        var inner = interactive
            ? '<button type="button" class="ub-phone-tray" id="ubPhoneTray" aria-label="Lift the iPhone 18 Pro out">' + phoneBackSvg() + '</button>'
            : '<div class="ub-phone-rest">' + phoneBackSvg() + '</div>';
        return '<div class="ub-tray"><div class="ub-tray-inner">' + inner + '</div></div>';
    }

    function stageHtml() {
        if (stage === 0 || stage === 1) {
            var tabs = '';
            if (stage === 0 && !showBack) {
                if (!tabTop) tabs += '<button type="button" class="ub-tab ub-tab-top" data-tab="top" aria-label="Pull top tab"><span class="ub-tab-arrow">→</span></button>';
                if (!tabBottom) tabs += '<button type="button" class="ub-tab ub-tab-bottom" data-tab="bottom" aria-label="Pull bottom tab"><span class="ub-tab-arrow">→</span></button>';
            }
            var lidLabel = stage === 1 ? ' role="button" tabindex="0" aria-label="Lift the lid off"' : '';
            return '<div class="ub-scene"><div class="ub-box' + (stage === 1 ? ' is-liftable' : '') + '" id="ubBox">' +
                trayWithPhone(false) +
                '<div class="ub-lid" id="ubLid"' + lidLabel + '>' + tabs + boxFrontHtml() + '</div>' +
                '</div></div>';
        }
        if (stage === 2) {
            return '<div class="ub-scene"><div class="ub-box">' + trayWithPhone(true) + '</div></div>';
        }
        var mode = stage === 5 ? 'hello' : 'off';
        var film = stage === 3 ? '<button type="button" class="ub-film" data-film aria-label="Peel the white film off the screen"><span class="ub-film-tab">PULL</span></button>' : '';
        var boot = stage === 5 ? '<div class="ub-boot" aria-hidden="true"><svg viewBox="0 0 384 512"><path fill="#fff" d="' + APPLE_PATH + '"/></svg></div>' : '';
        return '<div class="ub-stage-col">' +
            '<div class="ub-reveal">' +
            '<div class="ub-phone-front">' + phoneFrontSvg(mode) + film + boot + '</div>' +
            openBoxHtml() +
            '</div>' +
            (stage === 4 ? confettiHtml() : '') +
            (stage >= 4 ? doneHtml() : '') +
            '</div>';
    }

    /* ------------------------- interaction ------------------------- */

    function attachDrag(el, cfg) {
        var sx = 0, sy = 0, dragging = false, moved = false;
        var axis = cfg.axis || 'y', threshold = cfg.threshold || 36, max = cfg.max || 220;
        function complete() {
            if (el._done) return;
            el._done = true;
            if (cfg.onComplete) cfg.onComplete(el);
        }
        el.addEventListener('pointerdown', function (e) {
            if (el._done) return;
            if (e.button != null && e.button !== 0) return;
            dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
            el.classList.add('is-dragging');
            try { el.setPointerCapture(e.pointerId); } catch (err) {}
        });
        el.addEventListener('pointermove', function (e) {
            if (!dragging || el._done) return;
            var dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
            var d = axis === 'x' ? dx : -dy;
            var v = Math.max(0, Math.min(max, d));
            if (axis === 'x') el.style.transform = 'translateX(' + v + 'px)';
            else el.style.transform = 'translateY(' + (-v) + 'px)';
        });
        function end(e) {
            if (!dragging) return;
            dragging = false;
            el.classList.remove('is-dragging');
            var dx = (e.clientX || sx) - sx, dy = (e.clientY || sy) - sy;
            var d = axis === 'x' ? dx : -dy;
            el.style.transform = '';
            if (moved && d >= threshold) {
                complete();
            } else if (moved) {
                el._suppress = true;
                setTimeout(function () { el._suppress = false; }, 60);
            }
        }
        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', function () {
            dragging = false;
            el.classList.remove('is-dragging');
            el.style.transform = '';
        });
        el.addEventListener('click', function (e) {
            if (el._suppress) { e.preventDefault(); return; }
            if (el._done) return;
            complete();
        });
        if (!cfg.button) {
            el.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!el._done) complete();
                }
            });
        }
    }

    function bindStage() {
        if (!root) return;
        var stageEl = root.querySelector('#ubStage');
        if (!stageEl) return;
        var tabs = stageEl.querySelectorAll('[data-tab]');
        for (var i = 0; i < tabs.length; i++) {
            (function (tab) {
                attachDrag(tab, {
                    axis: 'x', button: true, threshold: 34, max: 180,
                    onComplete: function (el) {
                        var which = el.getAttribute('data-tab');
                        el.classList.add('is-pulled');
                        sfx('tear');
                        later(function () {
                            if (which === 'top') tabTop = true; else tabBottom = true;
                            if (tabTop && tabBottom) stage = 1;
                            render();
                        }, 400);
                    }
                });
            })(tabs[i]);
        }
        var lid = stageEl.querySelector('#ubLid');
        if (stage === 1 && lid) {
            attachDrag(lid, {
                axis: 'y', button: false, threshold: 46, max: 320,
                onComplete: function (el) {
                    el.classList.add('is-lifting');
                    sfx('slide');
                    later(function () { stage = 2; showBack = false; render(); }, 520);
                }
            });
        }
        var trayPhone = stageEl.querySelector('#ubPhoneTray');
        if (stage === 2 && trayPhone) {
            attachDrag(trayPhone, {
                axis: 'y', button: true, threshold: 44, max: 300,
                onComplete: function (el) {
                    el.classList.add('is-lifting');
                    sfx('lift');
                    later(function () { stage = 3; render(); }, 500);
                }
            });
        }
        var filmEl = stageEl.querySelector('[data-film]');
        if (stage === 3 && filmEl) {
            attachDrag(filmEl, {
                axis: 'y', button: true, threshold: 40, max: 260,
                onComplete: function (el) {
                    el.classList.add('is-peeling');
                    sfx('peel');
                    later(function () { stage = 4; render(); }, 580);
                }
            });
        }
        var powerBtn = stageEl.querySelector('#ubPowerBtn');
        if (stage === 4 && powerBtn) {
            powerBtn.addEventListener('click', function () {
                sfx('boot');
                stage = 5;
                render();
            });
        }
    }

    function updateFinishes() {
        if (!root) return;
        var btns = root.querySelectorAll('.unbox-finish');
        for (var i = 0; i < btns.length; i++) {
            btns[i].classList.toggle('is-on', btns[i].getAttribute('data-finish') === finish);
        }
    }

    function updateSteps() {
        if (!root) return;
        var wrap = root.querySelector('#ubSteps');
        if (!wrap) return;
        var cur = stage === 0 ? 0 : (stage === 1 ? 1 : (stage === 2 ? 2 : (stage === 3 ? 3 : 4)));
        var html = '';
        for (var i = 0; i < steps.length; i++) {
            var cls = 'unbox-step' + (i === cur ? ' is-on' : (i < cur ? ' is-done' : ''));
            html += '<span class="' + cls + '">' + steps[i] + '</span>';
        }
        wrap.innerHTML = html;
    }

    function updateFooter() {
        if (!root) return;
        var flip = root.querySelector('#ubFlipBtn');
        if (!flip) return;
        var canFlip = stage <= 1;
        flip.style.display = canFlip ? '' : 'none';
        flip.textContent = showBack ? 'SHOW BOX FRONT' : 'VIEW BOX BACK';
    }

    function render() {
        if (!root) return;
        var stageEl = root.querySelector('#ubStage');
        if (!stageEl) return;
        stageEl.innerHTML = stageHtml();
        var instr = root.querySelector('#ubInstruction');
        if (instr) instr.textContent = instructionText();
        updateFinishes();
        updateSteps();
        updateFooter();
        bindStage();
    }

    function buildFinishes() {
        var wrap = root && root.querySelector('#ubFinishes');
        if (!wrap) return;
        var html = '';
        Object.keys(FINISHES).forEach(function (key) {
            var f = FINISHES[key];
            html += '<button type="button" class="unbox-finish" data-finish="' + key + '" aria-label="' + f.name + '" title="' + f.name + '" style="background:' + f.base + '"></button>';
        });
        wrap.innerHTML = html;
        var btns = wrap.querySelectorAll('.unbox-finish');
        for (var i = 0; i < btns.length; i++) {
            (function (btn) {
                btn.addEventListener('click', function () {
                    finish = btn.getAttribute('data-finish') || 'burgundy';
                    render();
                });
            })(btns[i]);
        }
    }

    function updateSoundBtn() {
        var btn = root && root.querySelector('#ubSound');
        if (!btn) return;
        btn.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
        btn.classList.toggle('is-off', !soundOn);
    }

    function open(el) {
        close();
        injectStyles();
        container = el;
        finish = 'burgundy';
        stage = 0;
        tabTop = false;
        tabBottom = false;
        showBack = false;
        el.innerHTML =
            '<div class="unbox-wrap">' +
                '<div class="unbox-head">' +
                    '<div class="unbox-title">iPhone 18 Pro<small>UNBOXING</small></div>' +
                    '<div class="unbox-head-right">' +
                        '<div class="unbox-finishes" id="ubFinishes"></div>' +
                        '<button type="button" class="unbox-sound" id="ubSound">SOUND ON</button>' +
                    '</div>' +
                '</div>' +
                '<div class="unbox-steps" id="ubSteps"></div>' +
                '<div class="unbox-instruction" id="ubInstruction"></div>' +
                '<div class="unbox-stage" id="ubStage"></div>' +
                '<div class="unbox-foot">' +
                    '<span>150.0 × 71.9 × 8.75 mm · 211 g · eSIM only</span>' +
                    '<button type="button" class="unbox-foot-btn" id="ubFlipBtn">VIEW BOX BACK</button>' +
                    '<button type="button" class="unbox-foot-btn unbox-reset" id="ubReset">UNBOX AGAIN</button>' +
                '</div>' +
            '</div>';
        root = el.querySelector('.unbox-wrap');
        buildFinishes();
        updateSoundBtn();
        var soundBtn = root.querySelector('#ubSound');
        if (soundBtn) soundBtn.addEventListener('click', function () {
            soundOn = !soundOn;
            updateSoundBtn();
            if (soundOn) sfx('tap');
        });
        var flipBtn = root.querySelector('#ubFlipBtn');
        if (flipBtn) flipBtn.addEventListener('click', function () {
            showBack = !showBack;
            sfx('tap');
            render();
        });
        var resetBtn = root.querySelector('#ubReset');
        if (resetBtn) resetBtn.addEventListener('click', function () {
            clearTimers();
            stage = 0;
            tabTop = false;
            tabBottom = false;
            showBack = false;
            render();
        });
        render();
    }

    function close() {
        clearTimers();
        if (container) { try { container.innerHTML = ''; } catch (e) {} }
        container = null;
        root = null;
        stage = 0;
        tabTop = false;
        tabBottom = false;
        showBack = false;
    }

    global.UnboxGame = { open: open, close: close };
})(window);
