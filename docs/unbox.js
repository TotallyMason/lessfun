/* LessFun — iPhone 18 Pro unboxing · pull tabs, lift lid, lift phone, peel film */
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

    var FINISHES = {
        burgundy: { name: 'Burgundy', base: '#6d1f2e', light: '#8d2d40', dark: '#4b1320', frame: '#7b2536', logo: 'rgba(255,255,255,.22)' },
        black: { name: 'Black', base: '#1c1c1f', light: '#2e2e33', dark: '#0e0e10', frame: '#242427', logo: 'rgba(255,255,255,.14)' },
        silver: { name: 'Silver', base: '#d6dae0', light: '#f2f4f7', dark: '#aab1ba', frame: '#c4c9d0', logo: 'rgba(0,0,0,.28)' },
        glacier: { name: 'Glacier', base: '#a9c9e2', light: '#cfe4f4', dark: '#7fa8c7', frame: '#97bcd8', logo: 'rgba(255,255,255,.42)' }
    };

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
.unbox-wrap{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;background:radial-gradient(circle at 50% 0%,#26303c 0%,#11161d 55%,#080b10 100%);font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,sans-serif;color:#eef4fb;display:flex;flex-direction:column;align-items:center;padding:18px 14px 22px;box-sizing:border-box;gap:10px}
.unbox-head{width:100%;max-width:560px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.unbox-title{font-size:clamp(20px,4.4vw,28px);font-weight:800;letter-spacing:-.03em;line-height:1}
.unbox-title small{display:block;font-size:9px;font-weight:800;letter-spacing:.18em;color:rgba(238,244,251,.48);margin-top:4px}
.unbox-finishes{display:flex;gap:7px}
.unbox-finish{width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.25);cursor:pointer;padding:0;transition:transform .15s,box-shadow .15s}
.unbox-finish:hover{transform:scale(1.08)}
.unbox-finish.is-on{border-color:#fff;box-shadow:0 0 0 2px rgba(95,231,255,.6)}
.unbox-instruction{min-height:22px;font-size:clamp(13px,2.8vw,16px);font-weight:600;text-align:center;color:#cfe6ff;text-shadow:0 1px 8px rgba(0,0,0,.4)}
.unbox-stage{flex:1 1 auto;display:flex;align-items:center;justify-content:center;width:100%;max-width:640px;min-height:0}
.unbox-foot{display:flex;align-items:center;gap:12px;font-size:11px;color:rgba(238,244,251,.48);flex-wrap:wrap;justify-content:center}
.unbox-reset{border:0;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.1);color:#eef4fb;font:inherit;font-size:11px;font-weight:700;letter-spacing:.06em;cursor:pointer}
.unbox-reset:hover{background:rgba(255,255,255,.18)}
.ub-scene{display:flex;justify-content:center;align-items:center;padding:4px 0;animation:ubRise .42s cubic-bezier(.22,.9,.28,1) both}
.ub-box{position:relative;width:clamp(190px,50vw,240px);aspect-ratio:220/440;filter:drop-shadow(0 24px 30px rgba(0,0,0,.55));animation:ubRise .42s cubic-bezier(.22,.9,.28,1) both}
.ub-lid{position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg,#ffffff,#eef0f3 60%,#dfe3e8);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);display:flex;align-items:center;justify-content:center;overflow:hidden;transition:transform .45s cubic-bezier(.22,.9,.28,1),opacity .45s}
.ub-box.is-liftable .ub-lid{cursor:pointer}
.ub-lid.is-lifting{transform:translateY(-120%) rotate(-4deg);opacity:0}
.ub-box-front{width:86%;height:auto;display:flex}
.ub-tray{position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg,#f3f4f6,#dcdfe4);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);display:flex;align-items:center;justify-content:center;overflow:hidden}
.ub-tray-inner{position:relative;width:88%;height:92%;border-radius:18px;background:radial-gradient(circle at 50% 35%,#22262d,#0b0d11 75%);box-shadow:inset 0 6px 18px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center}
.ub-phone-svg{width:100%;height:auto;display:block}
.ub-tab{position:absolute;left:0;right:0;height:10%;border:0;background:transparent;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:flex-start;z-index:3;transition:transform .38s cubic-bezier(.3,.9,.3,1),opacity .38s}
.ub-tab-top{top:0}
.ub-tab-bottom{bottom:0}
.ub-tab::before{content:"";position:absolute;left:6%;right:6%;top:50%;border-top:2px dashed rgba(0,0,0,.28)}
.ub-tab-arrow{position:relative;z-index:1;width:clamp(24px,6vw,30px);height:clamp(24px,6vw,30px);border-radius:50%;background:#4cd964;color:#fff;font-weight:900;font-size:16px;display:flex;align-items:center;justify-content:center;margin-left:5%;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.ub-tab.is-pulled{transform:translateX(118%) rotate(3deg);opacity:0;pointer-events:none}
.ub-phone-tray{width:78%;padding:0;border:0;background:transparent;cursor:pointer;transition:transform .46s cubic-bezier(.22,.9,.28,1),opacity .46s;filter:drop-shadow(0 6px 10px rgba(0,0,0,.5));animation:ubFloat 2.2s ease-in-out infinite alternate}
.ub-phone-tray:hover{transform:scale(1.03)}
.ub-phone-tray.is-lifting{animation:none;transform:translateY(-130%) scale(1.08);opacity:0;pointer-events:none}
.ub-stage-col{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%;position:relative}
.ub-reveal{display:flex;align-items:center;justify-content:center;gap:clamp(14px,5vw,44px);flex-wrap:wrap;width:100%;padding:4px 0}
.ub-phone-front{position:relative;width:clamp(150px,38vw,205px);aspect-ratio:220/440;filter:drop-shadow(0 20px 24px rgba(0,0,0,.5));animation:ubRise .5s cubic-bezier(.22,.9,.28,1) both}
.ub-phone-front .ub-phone-svg{width:100%;height:100%;display:block}
.ub-film{position:absolute;inset:5%;border:0;padding:0;border-radius:20px;cursor:pointer;background:linear-gradient(135deg,#ffffff 0%,#f1f2f5 55%,#e2e5ea 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);overflow:visible;transition:transform .5s cubic-bezier(.3,.9,.3,1),opacity .5s}
.ub-film::after{content:"";position:absolute;left:8%;right:8%;bottom:12%;height:18%;background:repeating-linear-gradient(90deg,rgba(0,0,0,.07) 0 2px,transparent 2px 7px);border-radius:6px}
.ub-film-tab{position:absolute;top:-7px;right:16px;padding:4px 10px;border-radius:999px;background:#4cd964;color:#fff;font-size:10px;font-weight:800;letter-spacing:.08em;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.ub-film.is-peeling{transform:translate(42%,-118%) rotate(16deg);opacity:0;pointer-events:none}
.ub-box-open{width:clamp(150px,38vw,205px)}
.ub-accessories{display:flex;flex-direction:column;justify-content:center;gap:6%;width:88%;height:86%}
.ub-acc{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.05);border-radius:12px;padding:6px 8px}
.ub-acc-art{width:58px;height:40px;flex:0 0 auto;display:flex;align-items:center;justify-content:center}
.ub-acc-art svg{width:100%;height:100%;display:block}
.ub-acc-name{font-size:clamp(9px,1.8vw,11px);font-weight:600;color:#dbe6f2}
.ub-done{display:flex;align-items:center;gap:10px;padding:10px 16px;border-radius:16px;background:rgba(76,217,100,.12);border:1px solid rgba(76,217,100,.3);animation:ubRise .4s cubic-bezier(.22,.9,.28,1) both}
.ub-done-badge{width:26px;height:26px;flex:0 0 auto;border-radius:50%;background:#4cd964;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:14px}
.ub-done b{display:block;font-size:15px;letter-spacing:-.01em}
.ub-done span{display:block;font-size:11px;color:rgba(238,244,251,.72);margin-top:2px;line-height:1.35}
.ub-confetti-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.ub-confetti{position:absolute;top:18%;left:50%;width:7px;height:11px;border-radius:2px;opacity:0;animation:ubConf 1.7s ease-out forwards;animation-delay:var(--d);background:var(--c)}
@keyframes ubRise{0%{opacity:0;transform:translateY(16px) scale(.97)}100%{opacity:1;transform:none}}
@keyframes ubFloat{0%{transform:translateY(-3px)}100%{transform:translateY(3px)}}
@keyframes ubConf{0%{opacity:0;transform:translate(0,0) rotate(0)}12%{opacity:1}100%{opacity:0;transform:translate(var(--x),200px) rotate(var(--r))}}
`;
        document.head.appendChild(style);
    }

    function lens(cx, cy, r) {
        return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#141518" stroke="rgba(255,255,255,.10)" stroke-width="2"/>' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.62).toFixed(1) + '" fill="#06070a"/>' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.34).toFixed(1) + '" fill="#1d2430"/>' +
            '<circle cx="' + (cx - r * 0.28).toFixed(1) + '" cy="' + (cy - r * 0.28).toFixed(1) + '" r="' + (r * 0.16).toFixed(1) + '" fill="rgba(255,255,255,.55)"/>';
    }

    var APPLE_PATH = 'M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z';

    function phoneBackSvg() {
        var f = FINISHES[finish] || FINISHES.burgundy;
        var id = 'ubpb' + (++seq);
        return '<svg viewBox="0 0 220 440" class="ub-phone-svg" aria-hidden="true">' +
            '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="' + f.light + '"/><stop offset=".55" stop-color="' + f.base + '"/><stop offset="1" stop-color="' + f.dark + '"/>' +
            '</linearGradient></defs>' +
            '<rect x="2" y="2" width="216" height="436" rx="38" fill="' + f.frame + '"/>' +
            '<rect x="7" y="7" width="206" height="426" rx="30" fill="url(#' + id + ')"/>' +
            '<rect x="14" y="14" width="192" height="94" rx="30" fill="' + f.dark + '" opacity=".45"/>' +
            lens(52, 44, 19) + lens(52, 82, 19) + lens(100, 63, 19) +
            '<circle cx="176" cy="44" r="10" fill="#f3efe6"/><circle cx="176" cy="44" r="5" fill="#cfc7b5"/>' +
            '<circle cx="176" cy="80" r="4.5" fill="#0a0b0d"/>' +
            '<g transform="translate(76.4 189) scale(0.2)" fill="' + f.logo + '"><path d="' + APPLE_PATH + '"/></g>' +
            '</svg>';
    }

    function phoneFrontSvg() {
        var f = FINISHES[finish] || FINISHES.burgundy;
        var id = 'ubpf' + (++seq);
        return '<svg viewBox="0 0 220 440" class="ub-phone-svg" aria-hidden="true">' +
            '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="#1d2b4a"/><stop offset=".5" stop-color="#5a2c52"/><stop offset="1" stop-color="#a23a54"/>' +
            '</linearGradient></defs>' +
            '<rect x="2" y="2" width="216" height="436" rx="38" fill="' + f.frame + '"/>' +
            '<rect x="7" y="7" width="206" height="426" rx="30" fill="#050609"/>' +
            '<rect x="13" y="13" width="194" height="414" rx="25" fill="url(#' + id + ')"/>' +
            '<circle cx="60" cy="310" r="95" fill="rgba(255,255,255,.07)"/>' +
            '<circle cx="175" cy="120" r="70" fill="rgba(255,255,255,.06)"/>' +
            '<rect x="82" y="26" width="56" height="17" rx="8.5" fill="#000"/>' +
            '<text x="110" y="140" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="13" font-weight="600" fill="rgba(255,255,255,.85)">Monday, September 21</text>' +
            '<text x="110" y="215" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="74" font-weight="700" letter-spacing="-2" fill="#fff">9:41</text>' +
            '<text x="110" y="392" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="10" font-weight="600" fill="rgba(255,255,255,.8)">iPhone 18 Pro</text>' +
            '<rect x="78" y="414" width="64" height="4" rx="2" fill="rgba(255,255,255,.75)"/>' +
            '</svg>';
    }

    function cableSvg() {
        return '<svg viewBox="0 0 120 70" aria-hidden="true">' +
            '<path d="M20 54 C4 54 4 20 24 20 C44 20 44 48 66 48 C92 48 92 18 70 18" fill="none" stroke="#e7e9ee" stroke-width="8" stroke-linecap="round"/>' +
            '<path d="M20 54 C4 54 4 20 24 20 C44 20 44 48 66 48 C92 48 92 18 70 18" fill="none" stroke="#aeb3bd" stroke-width="2.5" stroke-dasharray="3 3"/>' +
            '<rect x="66" y="6" width="22" height="11" rx="4.5" fill="#d9dde4" transform="rotate(18 77 11)"/>' +
            '</svg>';
    }

    function simSvg() {
        return '<svg viewBox="0 0 120 70" aria-hidden="true">' +
            '<rect x="16" y="14" width="84" height="42" rx="6" fill="#f3f4f7" stroke="#c9ced6"/>' +
            '<circle cx="52" cy="35" r="6" fill="#dfe3e9" stroke="#aab0ba"/>' +
            '<line x1="52" y1="29" x2="104" y2="21" stroke="#9aa1ab" stroke-width="3" stroke-linecap="round"/>' +
            '</svg>';
    }

    function bookSvg() {
        return '<svg viewBox="0 0 120 70" aria-hidden="true">' +
            '<rect x="36" y="7" width="50" height="56" rx="5" fill="#f7f8fa" stroke="#d5dae1"/>' +
            '<text x="61" y="35" text-anchor="middle" font-size="7.5" font-weight="700" fill="#6b7280" font-family="-apple-system,sans-serif">iPhone 18 Pro</text>' +
            '<text x="61" y="47" text-anchor="middle" font-size="4.6" fill="#9aa1ab" font-family="-apple-system,sans-serif">Designed by Apple in California</text>' +
            '</svg>';
    }

    function accItem(svg, name) {
        return '<div class="ub-acc"><div class="ub-acc-art">' + svg + '</div><div class="ub-acc-name">' + name + '</div></div>';
    }

    function openBoxHtml() {
        return '<div class="ub-box ub-box-open" aria-label="Box contents">' +
            '<div class="ub-tray"><div class="ub-tray-inner"><div class="ub-accessories">' +
            accItem(cableSvg(), 'USB-C Cable') +
            accItem(simSvg(), 'SIM Ejector') +
            accItem(bookSvg(), 'Documentation') +
            '</div></div></div></div>';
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
        return '<div class="ub-done"><span class="ub-done-badge">\u2713</span><div><b>Unboxed!</b><span>Everything in the box: iPhone 18 Pro, USB-C Cable, SIM Ejector, Documentation.</span></div></div>';
    }

    function instructionText() {
        if (stage === 0) {
            if (!tabTop) return 'Pull the green arrow tab at the top.';
            if (!tabBottom) return 'Now pull the green arrow tab at the bottom.';
        }
        if (stage === 1) return 'Lift the lid off the box.';
        if (stage === 2) return 'Lift the iPhone 18 Pro out of the box.';
        if (stage === 3) return 'Peel the paper film off the screen.';
        return "Unboxed! That's everything in the box.";
    }

    function stageHtml() {
        if (stage === 0 || stage === 1) {
            var tabs = '';
            if (stage === 0) {
                if (!tabTop) tabs += '<button type="button" class="ub-tab ub-tab-top" data-tab="top" aria-label="Pull top tab"><span class="ub-tab-arrow">\u2192</span></button>';
                if (!tabBottom) tabs += '<button type="button" class="ub-tab ub-tab-bottom" data-tab="bottom" aria-label="Pull bottom tab"><span class="ub-tab-arrow">\u2192</span></button>';
            }
            return '<div class="ub-scene"><div class="ub-box' + (stage === 1 ? ' is-liftable' : '') + '" id="ubBox">' +
                '<div class="ub-tray"></div>' +
                '<div class="ub-lid" id="ubLid">' + tabs + '<div class="ub-box-front">' + phoneBackSvg() + '</div></div>' +
                '</div></div>';
        }
        if (stage === 2) {
            return '<div class="ub-scene"><div class="ub-box">' +
                '<div class="ub-tray"><div class="ub-tray-inner">' +
                '<button type="button" class="ub-phone-tray" id="ubPhoneTray" aria-label="Lift the iPhone out">' + phoneBackSvg() + '</button>' +
                '</div></div></div></div>';
        }
        var film = stage === 3 ? '<button type="button" class="ub-film" data-film aria-label="Peel the paper film off"><span class="ub-film-tab">PULL</span></button>' : '';
        return '<div class="ub-stage-col">' +
            '<div class="ub-reveal">' +
            '<div class="ub-phone-front">' + phoneFrontSvg() + film + '</div>' +
            openBoxHtml() +
            '</div>' +
            (stage === 4 ? confettiHtml() + doneHtml() : '') +
            '</div>';
    }

    function bindStage() {
        if (!root) return;
        var stageEl = root.querySelector('#ubStage');
        if (!stageEl) return;
        var tabs = stageEl.querySelectorAll('[data-tab]');
        for (var i = 0; i < tabs.length; i++) {
            (function (tab) {
                tab.addEventListener('click', function () {
                    if (tab._busy) return;
                    tab._busy = true;
                    var which = tab.getAttribute('data-tab');
                    tab.classList.add('is-pulled');
                    setTimeout(function () {
                        if (which === 'top') tabTop = true; else tabBottom = true;
                        if (tabTop && tabBottom) stage = 1;
                        render();
                    }, 380);
                });
            })(tabs[i]);
        }
        var lid = stageEl.querySelector('#ubLid');
        if (stage === 1 && lid) {
            lid.addEventListener('click', function () {
                if (lid._busy) return;
                lid._busy = true;
                lid.classList.add('is-lifting');
                setTimeout(function () { stage = 2; render(); }, 480);
            });
        }
        var trayPhone = stageEl.querySelector('#ubPhoneTray');
        if (stage === 2 && trayPhone) {
            trayPhone.addEventListener('click', function () {
                if (trayPhone._busy) return;
                trayPhone._busy = true;
                trayPhone.classList.add('is-lifting');
                setTimeout(function () { stage = 3; render(); }, 480);
            });
        }
        var filmEl = stageEl.querySelector('[data-film]');
        if (stage === 3 && filmEl) {
            filmEl.addEventListener('click', function () {
                if (filmEl._busy) return;
                filmEl._busy = true;
                filmEl.classList.add('is-peeling');
                setTimeout(function () { stage = 4; render(); }, 520);
            });
        }
    }

    function updateFinishes() {
        if (!root) return;
        var wrap = root.querySelector('#ubFinishes');
        if (!wrap) return;
        var btns = wrap.querySelectorAll('.unbox-finish');
        for (var i = 0; i < btns.length; i++) {
            var key = btns[i].getAttribute('data-finish');
            btns[i].classList.toggle('is-on', key === finish);
        }
    }

    function render() {
        if (!root) return;
        var stageEl = root.querySelector('#ubStage');
        if (!stageEl) return;
        stageEl.innerHTML = stageHtml();
        var instr = root.querySelector('#ubInstruction');
        if (instr) instr.textContent = instructionText();
        updateFinishes();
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

    function open(el) {
        close();
        injectStyles();
        container = el;
        finish = 'burgundy';
        stage = 0;
        tabTop = false;
        tabBottom = false;
        el.innerHTML =
            '<div class="unbox-wrap">' +
                '<div class="unbox-head">' +
                    '<div class="unbox-title">iPhone 18 Pro<small>UNBOXING</small></div>' +
                    '<div class="unbox-finishes" id="ubFinishes"></div>' +
                '</div>' +
                '<div class="unbox-instruction" id="ubInstruction"></div>' +
                '<div class="unbox-stage" id="ubStage"></div>' +
                '<div class="unbox-foot"><span>Paper packaging. Please recycle.</span><button type="button" class="unbox-reset" id="ubReset">UNBOX AGAIN</button></div>' +
            '</div>';
        root = el.querySelector('.unbox-wrap');
        buildFinishes();
        var resetBtn = root.querySelector('#ubReset');
        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                stage = 0;
                tabTop = false;
                tabBottom = false;
                render();
            });
        }
        render();
    }

    function close() {
        if (container) { try { container.innerHTML = ''; } catch (e) {} }
        container = null;
        root = null;
        stage = 0;
        tabTop = false;
        tabBottom = false;
    }

    global.UnboxGame = { open: open, close: close };
})(window);
