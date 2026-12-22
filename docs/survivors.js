/* LessFun — Midnight Horde · auto-fire survivor arena */
(function (global) {
    'use strict';

    var STYLE_ID = 'survivorsStyles';
    var WIN_TIME = 360;
    var TAU = Math.PI * 2;
    var root = null, canvas = null, ctx = null, resizeObs = null;
    var ui = {};
    var S = null;
    var running = false, raf = 0, lastFrame = 0;
    var w = 960, h = 600, dpr = 1;
    var camX = 0, camY = 0;
    var keys = {};
    var hudTimer = 0;
    var bannerTimeout = 0;
    var groundPattern = null;
    var noisePattern = null;
    var pointer = { id: null, active: false, ox: 0, oy: 0, dx: 0, dy: 0 };

    var WEAPON_ORDER = ['bolt', 'orbit', 'aura', 'knives'];
    var PASSIVE_ORDER = ['might', 'haste', 'swift', 'vitality', 'magnet', 'armor'];

    var WEAPON_DEFS = {
        bolt: {
            name: 'Spirit Bolt', glyph: '✦', color: '#7fe7ff', max: 5,
            desc: function (l) {
                return [
                    'Fires a spirit bolt at the nearest enemy.',
                    '+1 bolt per cast.',
                    'Bolts deal 30% more damage.',
                    'Cast 25% faster.',
                    '+1 bolt and bolts pierce an extra enemy.'
                ][l - 1];
            }
        },
        orbit: {
            name: 'Moon Blades', glyph: '☾', color: '#c5b3ff', max: 5,
            desc: function (l) {
                return [
                    'Summons a moon blade that orbits you.',
                    '+1 orbiting blade.',
                    'Blades deal 35% more damage.',
                    'Wider orbit and faster spin.',
                    '+1 orbiting blade.'
                ][l - 1];
            }
        },
        aura: {
            name: 'Sun Aura', glyph: '☀', color: '#ffd166', max: 5,
            desc: function (l) {
                return [
                    'Burns nearby enemies in a holy circle.',
                    'Aura radius increased.',
                    'Aura deals 50% more damage.',
                    'Aura pulses faster.',
                    'Bigger radius and +25% damage.'
                ][l - 1];
            }
        },
        knives: {
            name: 'Star Knives', glyph: '✧', color: '#ff9ecb', max: 5,
            desc: function (l) {
                return [
                    'Hurls star knives in your movement direction.',
                    '+1 knife per throw.',
                    'Knives deal 35% more damage.',
                    '+1 knife and faster throws.',
                    'Knives pierce more enemies.'
                ][l - 1];
            }
        }
    };

    var PASSIVE_DEFS = {
        might: { name: 'Might', glyph: '⚔', color: '#ff9f6b', max: 5, desc: function () { return '+15% damage from all weapons.'; } },
        haste: { name: 'Haste', glyph: '⟳', color: '#8fe9ff', max: 5, desc: function () { return 'Weapons recharge 10% faster.'; } },
        swift: { name: 'Swift', glyph: '»', color: '#9dffb5', max: 5, desc: function () { return '+10% movement speed.'; } },
        vitality: { name: 'Vitality', glyph: '♥', color: '#ff7fa0', max: 5, desc: function () { return '+20 max HP and restore 20 HP.'; } },
        magnet: { name: 'Magnet', glyph: '◈', color: '#b7a6ff', max: 5, desc: function () { return '+40% pickup range for gems.'; } },
        armor: { name: 'Armor', glyph: '◆', color: '#ffcf7a', max: 5, desc: function () { return 'Take 8% less damage.'; } }
    };

    var ENEMY_DEFS = {
        ghoul: { r: 13, speed: [48, 72], hp: 16, dmg: 7, xp: 1, color: '#587a6a', eye: '#d8ff9a' },
        bat: { r: 9, speed: [88, 116], hp: 9, dmg: 6, xp: 1, color: '#7b5cc9', eye: '#ff8ae2' },
        brute: { r: 21, speed: [36, 50], hp: 54, dmg: 13, xp: 3, color: '#9a563f', eye: '#ffd166' },
        boss: { r: 34, speed: [38, 42], hp: 420, dmg: 20, xp: 24, color: '#b32448', eye: '#fff08a' }
    };

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
.sv-wrap{position:absolute;inset:0;overflow:hidden;background:#050814;color:#eaf4ff;font-family:"Segoe UI",system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none}
.sv-wrap canvas{display:block;width:100%;height:100%;touch-action:none;outline:none}
.sv-top{position:absolute;top:12px;left:14px;right:110px;display:none;align-items:center;gap:8px;z-index:12;pointer-events:none;font-weight:800}
.sv-wrap.is-live .sv-top{display:flex}
.sv-wrap.is-live .sv-bottom{display:flex}
.sv-wrap.is-live .sv-goal{display:block}
.sv-badge{display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border-radius:999px;background:linear-gradient(135deg,rgba(18,32,68,.9),rgba(7,12,28,.86));border:1px solid rgba(140,200,255,.34);color:#d8edff;font-size:10px;letter-spacing:.08em;white-space:nowrap;backdrop-filter:blur(4px);box-shadow:0 4px 18px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08)}
.sv-badge b{font-size:13px;color:#ffd166;letter-spacing:0}
.sv-xp{flex:1;min-width:32px;height:8px;border-radius:999px;background:rgba(8,14,32,.78);border:1px solid rgba(130,190,255,.24);overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.5)}
.sv-xp i{display:block;height:100%;width:0;background:linear-gradient(90deg,#54e6ff,#9c8dff);border-radius:999px;transition:width .12s linear;box-shadow:0 0 10px rgba(100,210,255,.5)}
.sv-time{min-width:56px;text-align:center;font-size:17px;font-weight:900;letter-spacing:.02em;color:#f5f9ff;text-shadow:0 2px 14px rgba(80,170,255,.55);white-space:nowrap}
.sv-kills{font-size:11px;color:#b9cdf0;white-space:nowrap;letter-spacing:.02em}
.sv-pause-btn{pointer-events:auto;width:30px;height:30px;border-radius:10px;border:1px solid rgba(160,210,255,.28);background:rgba(8,14,32,.78);color:#eaf4ff;font:inherit;font-size:11px;font-weight:900;line-height:1;padding:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;backdrop-filter:blur(4px)}
.sv-pause-btn:hover{background:rgba(38,58,110,.85)}
.sv-goal{display:none;position:absolute;top:52px;left:50%;transform:translateX(-50%);z-index:11;font-size:9px;font-weight:800;letter-spacing:.18em;color:rgba(210,228,255,.55);white-space:nowrap;pointer-events:none;text-shadow:0 1px 6px rgba(0,0,0,.8)}
.sv-bottom{display:none;position:absolute;left:14px;bottom:14px;width:min(360px,calc(100% - 28px));flex-direction:column;gap:7px;z-index:12;pointer-events:none}
.sv-loadout{display:flex;flex-wrap:wrap;gap:4px;min-height:22px}
.sv-lo{position:relative;width:23px;height:23px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;background:rgba(8,14,32,.8);border:1px solid color-mix(in srgb,var(--c) 50%,transparent);color:var(--c);font-size:12px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.sv-lo b{position:absolute;right:-3px;bottom:-4px;min-width:13px;height:12px;padding:0 2px;border-radius:7px;background:#0d1732;border:1px solid rgba(255,255,255,.2);color:#eaf4ff;font-size:8px;line-height:10px;text-align:center;font-weight:800}
.sv-hp-row{display:flex;flex-direction:column;gap:4px}
.sv-hp-label{display:flex;justify-content:space-between;align-items:baseline;font-size:9.5px;font-weight:800;letter-spacing:.1em;color:#c3d8f4;text-transform:uppercase;text-shadow:0 1px 5px rgba(0,0,0,.85)}
.sv-hp-label b{font-size:10.5px;letter-spacing:.02em;color:#eaf4ff}
.sv-hp{height:10px;border-radius:999px;background:rgba(5,10,24,.8);border:1px solid rgba(255,255,255,.16);overflow:hidden;box-shadow:inset 0 1px 4px rgba(0,0,0,.5)}
.sv-hp i{display:block;height:100%;width:100%;border-radius:999px;background:linear-gradient(90deg,#7dffb0,#2fd486);transition:width .12s linear}
.sv-hp.is-low i{background:linear-gradient(90deg,#ff8a9c,#ff3b5c)}
.sv-hint{display:none;position:absolute;right:16px;bottom:16px;z-index:11;font-size:10px;font-weight:700;letter-spacing:.04em;color:rgba(200,220,250,.45);text-align:right;pointer-events:none}
@media (min-width:820px){.sv-wrap.is-live .sv-hint{display:block}}
.sv-banner{position:absolute;top:86px;left:50%;transform:translateX(-50%);z-index:14;padding:7px 16px;border-radius:999px;background:rgba(30,4,15,.72);border:1px solid rgba(255,120,150,.4);font-size:12px;font-weight:900;letter-spacing:.18em;color:#ffd0da;text-shadow:0 0 14px rgba(255,90,130,.6);opacity:0;transition:opacity .25s ease;pointer-events:none;white-space:nowrap;max-width:calc(100% - 32px);overflow:hidden;text-overflow:ellipsis}
.sv-banner.is-on{opacity:1}
.sv-joy{display:none;position:absolute;width:96px;height:96px;border-radius:50%;border:2px solid rgba(140,205,255,.28);background:rgba(10,18,40,.28);box-shadow:inset 0 0 24px rgba(80,160,255,.12);transform:translate(-50%,-50%);z-index:15;pointer-events:none;backdrop-filter:blur(2px)}
.sv-joy.is-on{display:block}
.sv-joy i{position:absolute;left:50%;top:50%;width:44px;height:44px;border-radius:50%;background:rgba(150,220,255,.34);border:1px solid rgba(225,245,255,.6);box-shadow:0 0 18px rgba(100,200,255,.3);transform:translate(-50%,-50%)}
.sv-overlay{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(3,6,16,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);overflow-y:auto;box-sizing:border-box}
.sv-menu{background:radial-gradient(circle at 50% 35%,rgba(34,58,120,.5),rgba(3,6,16,.86) 70%);z-index:21}
.sv-menu::before{content:"";position:absolute;top:-210px;left:50%;width:620px;height:620px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle,rgba(110,190,255,.22) 0%,rgba(130,110,255,.12) 35%,transparent 68%);pointer-events:none}
.sv-menu::after{content:"";position:absolute;top:0;left:50%;width:380px;height:380px;transform:translateX(-50%);border-radius:50%;border:1px solid rgba(150,210,255,.10);box-shadow:0 0 0 30px rgba(120,160,255,.025),0 0 0 78px rgba(120,160,255,.015);pointer-events:none}
.sv-menu-card{position:relative;z-index:1;width:min(580px,100%);text-align:center;margin:auto}
.sv-kicker{display:inline-block;font-size:10px;font-weight:900;letter-spacing:.24em;color:#8fd9ff;text-transform:uppercase;text-shadow:0 0 14px rgba(90,180,255,.35)}
.sv-wrap .sv-title{margin:10px 0 8px;font-size:clamp(34px,8vw,62px)!important;line-height:.95!important;font-weight:900!important;letter-spacing:-.03em!important;color:#f2f8ff!important;text-transform:uppercase!important}
.sv-title em{font-style:normal;background:linear-gradient(120deg,#6fe8ff,#b49bff 55%,#ff8fbe);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 18px rgba(120,150,255,.35))}
.sv-sub{margin:0 auto;max-width:440px;font-size:13px;line-height:1.5;color:rgba(220,235,255,.72)}
.sv-how{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:20px 0 14px}
.sv-how > div{padding:11px 9px;border-radius:12px;background:rgba(255,255,255,.045);border:1px solid rgba(160,205,255,.14);text-align:left}
.sv-how b{display:block;font-size:11px;color:#f2f8ff;letter-spacing:.03em}
.sv-how span{display:block;margin-top:3px;font-size:10px;line-height:1.35;color:rgba(205,225,250,.58)}
.sv-best{margin:0 0 16px;font-size:11px;font-weight:800;letter-spacing:.04em;color:#ffd166}
.sv-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.sv-goal-line{margin:16px 0 0;font-size:10px;font-weight:800;letter-spacing:.14em;color:rgba(190,215,255,.42);text-transform:uppercase}
.sv-btn-primary{border:0;padding:13px 26px;border-radius:999px;background:linear-gradient(135deg,#65ecff,#9c8dff);color:#051225;font:inherit;font-size:14px;font-weight:900;letter-spacing:.02em;cursor:pointer;box-shadow:0 10px 28px rgba(90,170,255,.35);transition:transform .15s,filter .15s}
.sv-btn-primary:hover{transform:translateY(-1px);filter:brightness(1.08)}
.sv-btn-primary:active{transform:scale(.98)}
.sv-btn-ghost{border:1px solid rgba(180,215,255,.28);padding:12px 22px;border-radius:999px;background:rgba(255,255,255,.04);color:#dcebff;font:inherit;font-size:13px;font-weight:800;cursor:pointer;transition:background .15s,border-color .15s}
.sv-btn-ghost:hover{background:rgba(140,190,255,.12);border-color:rgba(180,215,255,.5)}
.sv-card{width:min(420px,100%);margin:auto;text-align:center;padding:26px 22px;border-radius:22px;background:rgba(9,15,35,.86);border:1px solid rgba(150,200,255,.18);box-shadow:0 24px 70px rgba(0,0,0,.55)}
.sv-wrap .sv-card-title{margin:8px 0;font-size:clamp(28px,6vw,42px)!important;line-height:1.05!important;font-weight:900!important;letter-spacing:-.02em!important;color:#f4f9ff!important;text-transform:none!important}
.sv-card .sv-actions{margin-top:18px}
.sv-stats{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:16px 0 4px}
.sv-stat{min-width:88px;padding:10px 12px;border-radius:13px;background:rgba(255,255,255,.05);border:1px solid rgba(160,205,255,.14)}
.sv-stat small{display:block;font-size:8.5px;font-weight:900;letter-spacing:.12em;color:rgba(190,215,250,.55)}
.sv-stat strong{display:block;margin-top:4px;font-size:19px;font-weight:900;color:#f4f9ff}
.sv-level-card{width:min(880px,100%);margin:auto;text-align:center}
.sv-wrap .sv-level-title{margin:6px 0 4px;font-size:clamp(26px,5vw,40px)!important;line-height:1.05!important;font-weight:900!important;letter-spacing:-.02em!important;color:#f4f9ff!important;text-transform:none!important}
.sv-upgrades{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:18px;text-align:left}
.sv-up{--uc:#7fe7ff;position:relative;overflow:hidden;display:flex;flex-wrap:wrap;align-items:flex-start;gap:11px;padding:15px;border-radius:16px;border:1px solid color-mix(in srgb,var(--uc) 42%,transparent);background:linear-gradient(180deg,rgba(24,36,76,.94),rgba(8,13,30,.96));color:#eaf4ff;font:inherit;cursor:pointer;text-align:left;box-shadow:0 12px 34px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);transition:transform .15s,border-color .15s,box-shadow .15s;animation:svCardIn .22s ease both}
.sv-up::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 15% 0%,color-mix(in srgb,var(--uc) 20%,transparent),transparent 58%);opacity:.5;pointer-events:none}
.sv-up:hover{transform:translateY(-3px);border-color:var(--uc);box-shadow:0 16px 40px rgba(0,0,0,.45),0 0 24px color-mix(in srgb,var(--uc) 22%,transparent)}
.sv-up:active{transform:scale(.99)}
@keyframes svCardIn{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
.sv-up-glyph{flex:0 0 42px;width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-family:"Segoe UI Symbol","Apple Symbols",system-ui,sans-serif;font-size:21px;font-weight:900;color:var(--uc);background:color-mix(in srgb,var(--uc) 13%,transparent);border:1px solid color-mix(in srgb,var(--uc) 35%,transparent)}
.sv-up-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.sv-up-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sv-up-head strong{font-size:14px;font-weight:900;color:#f4f9ff}
.sv-up-head em{font-style:normal;font-size:8px;font-weight:900;letter-spacing:.1em;padding:2px 6px;border-radius:999px;background:var(--uc);color:#061022}
.sv-up-lvl{font-size:9.5px;font-weight:900;letter-spacing:.07em;text-transform:uppercase;color:var(--uc)}
.sv-up-desc{font-size:11px;line-height:1.4;color:rgba(215,232,255,.7)}
.sv-pips{display:flex;gap:4px;width:100%}
.sv-pips i{width:18px;height:4px;border-radius:99px;background:rgba(255,255,255,.12)}
.sv-pips i.is-on{background:var(--uc);box-shadow:0 0 8px color-mix(in srgb,var(--uc) 60%,transparent)}
@media (max-width:760px){.sv-top{right:104px;gap:6px}.sv-kills{display:none}.sv-time{font-size:15px;min-width:46px}.sv-badge{padding:5px 8px}.sv-upgrades{grid-template-columns:1fr}.sv-up{padding:12px}.sv-how{grid-template-columns:1fr}.sv-how > div{display:flex;align-items:baseline;gap:8px}.sv-how span{margin-top:0}.sv-overlay{padding:16px}.sv-wrap .sv-title{font-size:clamp(32px,10vw,48px)!important}}
@media (max-height:600px) and (min-width:700px){.sv-upgrades{grid-template-columns:repeat(3,minmax(0,1fr))}.sv-up{padding:11px}.sv-menu-card{max-width:720px}.sv-how{grid-template-columns:repeat(3,1fr)}}
@media (prefers-reduced-motion:reduce){.sv-up{animation:none}}
`;
        document.head.appendChild(style);
    }

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function fmtTime(sec) {
        var s = Math.max(0, Math.floor(sec || 0));
        var m = Math.floor(s / 60);
        var ss = s % 60;
        return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
    }
    function xpForLevel(level) { return Math.floor(6 + level * 4 + level * level * 0.32); }
    function hash2(x, y) {
        var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        return n - Math.floor(n);
    }
    function seeded(seed) {
        var s = seed >>> 0;
        return function () {
            s = (s + 0x6D2B79F5) >>> 0;
            var t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function makeAmbient() {
        var arr = [];
        for (var i = 0; i < 40; i++) {
            arr.push({
                x: (Math.random() - 0.5) * 1400,
                y: (Math.random() - 0.5) * 1400,
                phase: Math.random() * TAU,
                sp: 0.4 + Math.random() * 0.9,
                size: 1 + Math.random() * 1.8,
                c: i % 5 === 0 ? '255,210,130' : (i % 3 === 0 ? '150,255,220' : '105,200,255')
            });
        }
        return arr;
    }
    function addRing(x, y, color, maxR, life, width) {
        if (!S || S.rings.length >= 28) return;
        S.rings.push({ x: x, y: y, color: color, maxR: maxR, life: life, maxLife: life, width: width || 2 });
    }
    function buildTextures() {
        if (!ctx) return;
        var tile = document.createElement('canvas');
        tile.width = tile.height = 512;
        var g = tile.getContext('2d');
        var rnd = seeded(9173);
        g.fillStyle = '#091124';
        g.fillRect(0, 0, 512, 512);
        var i, ox, oy;
        for (i = 0; i < 24; i++) {
            var bx = rnd() * 512, by = rnd() * 512, br = 30 + rnd() * 76;
            var hue = rnd() < 0.5 ? '40,72,120' : '24,52,88';
            var al = 0.045 + rnd() * 0.06;
            for (ox = -1; ox <= 1; ox++) {
                for (oy = -1; oy <= 1; oy++) {
                    var bg = g.createRadialGradient(bx + ox * 512, by + oy * 512, 0, bx + ox * 512, by + oy * 512, br);
                    bg.addColorStop(0, 'rgba(' + hue + ',' + al.toFixed(3) + ')');
                    bg.addColorStop(1, 'rgba(' + hue + ',0)');
                    g.fillStyle = bg;
                    g.beginPath(); g.arc(bx + ox * 512, by + oy * 512, br, 0, TAU); g.fill();
                }
            }
        }
        for (i = 0; i < 1700; i++) {
            var sx = rnd() * 512, sy = rnd() * 512, ss = 0.6 + rnd() * 1.6;
            var sr = rnd() < 0.5 ? '90,140,205' : '42,86,92';
            g.fillStyle = 'rgba(' + sr + ',' + (0.035 + rnd() * 0.075).toFixed(3) + ')';
            g.fillRect(sx, sy, ss, ss);
        }
        for (i = 0; i < 190; i++) {
            var gx = rnd() * 512, gy = rnd() * 512;
            g.strokeStyle = rnd() < 0.5 ? 'rgba(64,120,105,0.20)' : 'rgba(62,100,140,0.18)';
            g.lineWidth = 0.8 + rnd() * 0.8;
            g.beginPath();
            g.moveTo(gx, gy);
            g.quadraticCurveTo(gx + (rnd() - 0.5) * 5, gy - 3 - rnd() * 5, gx + (rnd() - 0.5) * 8, gy - 5 - rnd() * 7);
            g.stroke();
        }
        for (i = 0; i < 15; i++) {
            var cx = rnd() * 512, cy = rnd() * 512;
            g.strokeStyle = 'rgba(3,7,16,0.32)';
            g.lineWidth = 0.8;
            g.beginPath();
            g.moveTo(cx, cy);
            g.lineTo(cx + (rnd() - 0.5) * 34, cy + (rnd() - 0.5) * 26);
            g.lineTo(cx + (rnd() - 0.5) * 44, cy + (rnd() - 0.5) * 36);
            g.stroke();
        }
        for (i = 0; i < 12; i++) {
            var px = rnd() * 512, py = rnd() * 512;
            var pg = g.createRadialGradient(px, py, 0, px, py, 16);
            pg.addColorStop(0, 'rgba(110,225,255,0.16)');
            pg.addColorStop(1, 'rgba(90,180,255,0)');
            g.fillStyle = pg;
            g.beginPath(); g.arc(px, py, 16, 0, TAU); g.fill();
        }
        groundPattern = ctx.createPattern(tile, 'repeat');
        var ntile = document.createElement('canvas');
        ntile.width = ntile.height = 128;
        var ng = ntile.getContext('2d');
        var nrnd = seeded(4411);
        for (i = 0; i < 2200; i++) {
            var nv = nrnd() < 0.5 ? 255 : 0;
            ng.fillStyle = 'rgba(' + nv + ',' + nv + ',' + nv + ',' + (nrnd() * 0.12).toFixed(3) + ')';
            ng.fillRect(Math.floor(nrnd() * 128), Math.floor(nrnd() * 128), 1, 1);
        }
        noisePattern = ctx.createPattern(ntile, 'repeat');
    }
    function bestTime() {
        try { return Number(localStorage.getItem('lessfun_horde_best')) || 0; } catch (e) { return 0; }
    }
    function saveBest(sec) {
        try { localStorage.setItem('lessfun_horde_best', String(Math.floor(sec))); } catch (e) {}
    }

    function newState() {
        return {
            active: false, paused: false, choosing: false, over: false, victory: false,
            time: 0, level: 1, xp: 0, xpNeed: xpForLevel(1), kills: 0,
            pendingLevels: 0, pendingCards: null,
            player: { x: 0, y: 0, r: 14, maxHp: 100, hp: 100, face: { x: 0, y: -1 }, moved: false, invuln: 0, hitFlash: 0 },
            weapons: { bolt: 1 }, passives: {},
            enemies: [], projectiles: [], pickups: [], particles: [], rings: [], ambient: makeAmbient(),
            spawnTimer: 0.5, bossTimer: 45, boltTimer: 0, knifeTimer: 0, auraTimer: 0, auraPulse: 0,
            shake: 0, nextId: 1, bosses: 0
        };
    }

    function mightMul() { return 1 + 0.15 * (S.passives.might || 0); }
    function hasteMul() { return Math.max(0.42, 1 - 0.10 * (S.passives.haste || 0)); }
    function moveSpeed() { return 162 * (1 + 0.10 * (S.passives.swift || 0)); }
    function magnetR() { return 92 * (1 + 0.40 * (S.passives.magnet || 0)); }

    function boltStats(lvl) {
        var count = 1 + (lvl >= 2 ? 1 : 0) + (lvl >= 5 ? 1 : 0);
        var dmg = (13 + 5 * (lvl - 1)) * (lvl >= 3 ? 1.3 : 1) * mightMul();
        var cd = (lvl >= 4 ? 0.52 : 0.72) * hasteMul();
        return { count: count, dmg: dmg, cd: Math.max(0.12, cd), hits: 1 + (lvl >= 5 ? 1 : 0) };
    }
    function orbitStats(lvl) {
        var count = 1 + (lvl >= 2 ? 1 : 0) + (lvl >= 5 ? 1 : 0);
        var radius = 64 + (lvl >= 4 ? 18 : 0);
        var speed = lvl >= 4 ? 3.4 : 2.6;
        var dmg = (10 + 5 * (lvl - 1)) * (lvl >= 3 ? 1.35 : 1) * mightMul();
        return { count: count, radius: radius, speed: speed, dmg: dmg };
    }
    function auraStats(lvl) {
        var radius = 56 + (lvl >= 2 ? 18 : 0) + (lvl >= 5 ? 22 : 0);
        var dmg = (7 + 3 * (lvl - 1)) * (lvl >= 3 ? 1.5 : 1) * (lvl >= 5 ? 1.25 : 1) * mightMul();
        var period = 0.6 * (lvl >= 4 ? 0.75 : 1) * hasteMul();
        return { radius: radius, dmg: dmg, period: Math.max(0.16, period) };
    }
    function knifeStats(lvl) {
        var count = 1 + (lvl >= 2 ? 1 : 0) + (lvl >= 4 ? 1 : 0);
        var dmg = (11 + 5 * (lvl - 1)) * (lvl >= 3 ? 1.35 : 1) * mightMul();
        var cd = (lvl >= 4 ? 0.58 : 0.8) * hasteMul();
        return { count: count, dmg: dmg, cd: Math.max(0.14, cd), hits: 1 + (lvl >= 5 ? 2 : 0) };
    }

    function buildMarkup() {
        return '<div class="sv-wrap" id="svRoot">' +
            '<canvas id="svCanvas"></canvas>' +
            '<div class="sv-top">' +
                '<span class="sv-badge">LV <b id="svLv">1</b></span>' +
                '<div class="sv-xp"><i id="svXp"></i></div>' +
                '<span class="sv-time" id="svTime">00:00</span>' +
                '<span class="sv-kills" id="svKills">0 KOs</span>' +
                '<button type="button" class="sv-pause-btn" id="svPauseBtn" aria-label="Pause">II</button>' +
            '</div>' +
            '<div class="sv-goal">SURVIVE UNTIL DAWN · 06:00</div>' +
            '<div class="sv-banner" id="svBanner"></div>' +
            '<div class="sv-joy" id="svJoy"><i id="svJoyKnob"></i></div>' +
            '<div class="sv-bottom">' +
                '<div class="sv-loadout" id="svLoadout"></div>' +
                '<div class="sv-hp-row">' +
                    '<div class="sv-hp-label"><span>HP</span><b id="svHpText">100 / 100</b></div>' +
                    '<div class="sv-hp" id="svHpBar"><i id="svHp"></i></div>' +
                '</div>' +
            '</div>' +
            '<div class="sv-hint">WASD / arrows · drag to move · P pause</div>' +
            '<div class="sv-overlay sv-menu" id="svMenu">' +
                '<div class="sv-menu-card">' +
                    '<span class="sv-kicker">LESSFUN · SURVIVOR ARENA</span>' +
                    '<h2 class="sv-title">MIDNIGHT <em>HORDE</em></h2>' +
                    '<p class="sv-sub">The night is full of monsters. Your magic fights back.</p>' +
                    '<div class="sv-how">' +
                        '<div><b>Move</b><span>WASD, arrows, or drag</span></div>' +
                        '<div><b>Auto-fire</b><span>Weapons attack by themselves</span></div>' +
                        '<div><b>Level up</b><span>Collect gems and pick powers</span></div>' +
                    '</div>' +
                    '<p class="sv-best" id="svBest">Your first night begins.</p>' +
                    '<div class="sv-actions">' +
                        '<button type="button" class="sv-btn-primary" id="svStartBtn">Start Run</button>' +
                        '<button type="button" class="sv-btn-ghost" onclick="closeGame()">Back to Games</button>' +
                    '</div>' +
                    '<p class="sv-goal-line">Survive 6 minutes until dawn</p>' +
                '</div>' +
            '</div>' +
            '<div class="sv-overlay" id="svLevelUp" style="display:none;">' +
                '<div class="sv-level-card">' +
                    '<span class="sv-kicker">LEVEL UP</span>' +
                    '<h2 class="sv-level-title">Level <span id="svLevelNum">2</span></h2>' +
                    '<p class="sv-sub">Choose one power</p>' +
                    '<div class="sv-upgrades" id="svUpgrades"></div>' +
                '</div>' +
            '</div>' +
            '<div class="sv-overlay" id="svPause" style="display:none;">' +
                '<div class="sv-card">' +
                    '<span class="sv-kicker">TAKE A BREATH</span>' +
                    '<h2 class="sv-card-title">Paused</h2>' +
                    '<p class="sv-sub">The horde will wait. For now.</p>' +
                    '<div class="sv-actions">' +
                        '<button type="button" class="sv-btn-primary" id="svResumeBtn">Resume</button>' +
                        '<button type="button" class="sv-btn-ghost" onclick="closeGame()">Back to Games</button>' +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div class="sv-overlay" id="svOver" style="display:none;">' +
                '<div class="sv-card">' +
                    '<span class="sv-kicker" id="svOverKicker">GAME OVER</span>' +
                    '<h2 class="sv-card-title" id="svOverTitle">The Night Wins</h2>' +
                    '<p class="sv-sub" id="svOverSub">The horde took you. Rise again.</p>' +
                    '<div class="sv-stats">' +
                        '<div class="sv-stat"><small>SURVIVED</small><strong id="svStatTime">00:00</strong></div>' +
                        '<div class="sv-stat"><small>KILLS</small><strong id="svStatKills">0</strong></div>' +
                        '<div class="sv-stat"><small>LEVEL</small><strong id="svStatLevel">1</strong></div>' +
                    '</div>' +
                    '<div class="sv-actions">' +
                        '<button type="button" class="sv-btn-primary" id="svAgainBtn">Play Again</button>' +
                        '<button type="button" class="sv-btn-ghost" onclick="closeGame()">Back to Games</button>' +
                    '</div>' +
                '</div>' +
            '</div>' +
        '</div>';
    }

    function cacheUi() {
        ui = {
            canvas: document.getElementById('svCanvas'),
            top: document.querySelector('.sv-top'),
            lv: document.getElementById('svLv'),
            xp: document.getElementById('svXp'),
            time: document.getElementById('svTime'),
            kills: document.getElementById('svKills'),
            pauseBtn: document.getElementById('svPauseBtn'),
            banner: document.getElementById('svBanner'),
            joy: document.getElementById('svJoy'),
            joyKnob: document.getElementById('svJoyKnob'),
            loadout: document.getElementById('svLoadout'),
            hpBar: document.getElementById('svHpBar'),
            hp: document.getElementById('svHp'),
            hpText: document.getElementById('svHpText'),
            menu: document.getElementById('svMenu'),
            startBtn: document.getElementById('svStartBtn'),
            best: document.getElementById('svBest'),
            levelUp: document.getElementById('svLevelUp'),
            levelNum: document.getElementById('svLevelNum'),
            upgrades: document.getElementById('svUpgrades'),
            pause: document.getElementById('svPause'),
            resumeBtn: document.getElementById('svResumeBtn'),
            over: document.getElementById('svOver'),
            overKicker: document.getElementById('svOverKicker'),
            overTitle: document.getElementById('svOverTitle'),
            overSub: document.getElementById('svOverSub'),
            statTime: document.getElementById('svStatTime'),
            statKills: document.getElementById('svStatKills'),
            statLevel: document.getElementById('svStatLevel'),
            againBtn: document.getElementById('svAgainBtn')
        };
    }

    function bindUi() {
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onWindowBlur);
        document.addEventListener('visibilitychange', onVisibilityChange);
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerup', onPointerEnd);
        canvas.addEventListener('pointercancel', onPointerEnd);
        if (ui.startBtn) ui.startBtn.addEventListener('click', startRun);
        if (ui.againBtn) ui.againBtn.addEventListener('click', startRun);
        if (ui.resumeBtn) ui.resumeBtn.addEventListener('click', function () { setPaused(false); });
        if (ui.pauseBtn) ui.pauseBtn.addEventListener('click', function () {
            if (S && S.active && !S.over && !S.choosing) setPaused(!S.paused);
        });
        if (ui.upgrades) ui.upgrades.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('.sv-up') : null;
            if (!b) return;
            pickUpgrade(Number(b.getAttribute('data-idx')));
        });
    }

    function onKeyDown(e) {
        if (!S || !root) return;
        var k = String(e.key || '').toLowerCase();
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
        keys[k] = true;
        if (k === 'p' && S.active && !S.over && !S.choosing) { setPaused(!S.paused); return; }
        if (S.choosing) {
            if (k === '1' || k === '2' || k === '3') pickUpgrade(Number(k) - 1);
            return;
        }
        if (k === 'r' && S.over) startRun();
    }
    function onKeyUp(e) { keys[String(e.key || '').toLowerCase()] = false; }
    function canAutoPause() { return !!(S && S.active && !S.paused && !S.choosing && !S.over); }
    function onWindowBlur() { if (canAutoPause()) setPaused(true); }
    function onVisibilityChange() { if (document.hidden && canAutoPause()) setPaused(true); }

    function resetPointer() {
        if (pointer.id !== null && canvas) {
            try { if (canvas.releasePointerCapture) canvas.releasePointerCapture(pointer.id); } catch (e) {}
        }
        pointer.id = null;
        pointer.active = false;
        pointer.dx = 0;
        pointer.dy = 0;
        if (ui.joy) ui.joy.classList.remove('is-on');
        if (ui.joyKnob) { ui.joyKnob.style.left = '50%'; ui.joyKnob.style.top = '50%'; }
    }
    function onPointerDown(e) {
        if (!S || !S.active || S.paused || S.choosing || S.over || !canvas || !root) return;
        if (pointer.id !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointer.id = e.pointerId;
        pointer.active = true;
        pointer.ox = e.clientX;
        pointer.oy = e.clientY;
        pointer.dx = 0;
        pointer.dy = 0;
        var rect = root.getBoundingClientRect();
        if (ui.joy) {
            ui.joy.style.left = (e.clientX - rect.left) + 'px';
            ui.joy.style.top = (e.clientY - rect.top) + 'px';
            ui.joy.classList.add('is-on');
        }
        if (ui.joyKnob) { ui.joyKnob.style.left = '50%'; ui.joyKnob.style.top = '50%'; }
        try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
    }
    function onPointerMove(e) {
        if (!pointer.active || e.pointerId !== pointer.id) return;
        var dx = e.clientX - pointer.ox;
        var dy = e.clientY - pointer.oy;
        var max = 52;
        var len = Math.hypot(dx, dy);
        if (len > max) { dx = dx / len * max; dy = dy / len * max; len = max; }
        if (len < max * 0.1) { pointer.dx = 0; pointer.dy = 0; }
        else { pointer.dx = dx / max; pointer.dy = dy / max; }
        if (ui.joyKnob) {
            ui.joyKnob.style.left = 'calc(50% + ' + dx.toFixed(1) + 'px)';
            ui.joyKnob.style.top = 'calc(50% + ' + dy.toFixed(1) + 'px)';
        }
        e.preventDefault();
    }
    function onPointerEnd(e) {
        if (pointer.id === null) return;
        if (e && e.pointerId !== undefined && e.pointerId !== pointer.id) return;
        resetPointer();
    }

    function resize() {
        if (!root || !canvas) return;
        w = Math.max(320, root.clientWidth || window.innerWidth || 960);
        h = Math.max(240, root.clientHeight || window.innerHeight || 600);
        dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function showBanner(text) {
        if (!ui.banner) return;
        ui.banner.textContent = text;
        ui.banner.classList.add('is-on');
        clearTimeout(bannerTimeout);
        bannerTimeout = setTimeout(function () {
            if (ui.banner) ui.banner.classList.remove('is-on');
        }, 2400);
    }

    function renderLoadout() {
        if (!ui.loadout || !S) return;
        var html = '';
        function add(def, lvl) {
            if (!lvl) return;
            html += '<span class="sv-lo" style="--c:' + def.color + '" title="' + def.name + ' Lv ' + lvl + '"><i>' + def.glyph + '</i><b>' + lvl + '</b></span>';
        }
        WEAPON_ORDER.forEach(function (id) { add(WEAPON_DEFS[id], S.weapons[id] || 0); });
        PASSIVE_ORDER.forEach(function (id) { add(PASSIVE_DEFS[id], S.passives[id] || 0); });
        ui.loadout.innerHTML = html;
    }

    function updateHud(force) {
        if (!S || !ui.lv) return;
        ui.lv.textContent = String(S.level);
        ui.xp.style.width = clamp((S.xp / S.xpNeed) * 100, 0, 100).toFixed(1) + '%';
        ui.time.textContent = fmtTime(S.time);
        ui.kills.textContent = S.kills + ' KOs';
        var frac = clamp(S.player.hp / S.player.maxHp, 0, 1);
        ui.hp.style.width = (frac * 100).toFixed(1) + '%';
        ui.hpText.textContent = Math.ceil(S.player.hp) + ' / ' + S.player.maxHp;
        if (ui.hpBar) ui.hpBar.classList.toggle('is-low', frac < 0.3);
    }

    function showMenu() {
        S = newState();
        resetPointer();
        keys = {};
        if (root) root.classList.remove('is-live');
        if (ui.menu) ui.menu.style.display = 'flex';
        if (ui.levelUp) ui.levelUp.style.display = 'none';
        if (ui.pause) ui.pause.style.display = 'none';
        if (ui.over) ui.over.style.display = 'none';
        if (ui.banner) ui.banner.classList.remove('is-on');
        var best = bestTime();
        if (ui.best) ui.best.textContent = best > 0 ? 'Best run: ' + fmtTime(best) : 'Your first night begins.';
        updateHud(true);
        draw();
    }

    function startRun() {
        clearTimeout(bannerTimeout);
        S = newState();
        S.active = true;
        S.player.invuln = 1.2;
        resetPointer();
        keys = {};
        if (root) root.classList.add('is-live');
        if (ui.menu) ui.menu.style.display = 'none';
        if (ui.levelUp) ui.levelUp.style.display = 'none';
        if (ui.pause) ui.pause.style.display = 'none';
        if (ui.over) ui.over.style.display = 'none';
        if (ui.banner) ui.banner.classList.remove('is-on');
        for (var i = 0; i < 6; i++) {
            var a = (i / 6) * TAU + Math.random() * 0.4;
            var dist = 250 + Math.random() * 130;
            spawnEnemyAt('ghoul', S.player.x + Math.cos(a) * dist, S.player.y + Math.sin(a) * dist);
        }
        renderLoadout();
        updateHud(true);
        lastFrame = 0;
    }

    function setPaused(on) {
        if (!S || !S.active || S.over || S.choosing) return;
        S.paused = !!on;
        resetPointer();
        if (ui.pause) ui.pause.style.display = S.paused ? 'flex' : 'none';
        lastFrame = 0;
    }

    function endRun(win) {
        if (!S || S.over) return;
        S.over = true;
        S.active = false;
        S.victory = !!win;
        S.choosing = false;
        resetPointer();
        if (root) root.classList.remove('is-live');
        if (ui.levelUp) ui.levelUp.style.display = 'none';
        if (ui.pause) ui.pause.style.display = 'none';
        var prev = bestTime();
        var isBest = S.time > prev;
        if (isBest) saveBest(S.time);
        if (ui.overKicker) ui.overKicker.textContent = win ? 'VICTORY' : 'GAME OVER';
        if (ui.overTitle) ui.overTitle.textContent = win ? 'Dawn Breaks' : 'The Night Wins';
        if (ui.overSub) ui.overSub.textContent = win
            ? (isBest ? 'You survived until sunrise — a new best!' : 'You survived until sunrise.')
            : (isBest ? 'A new best run. The dawn will come next time.' : 'The horde took you. Rise again.');
        if (ui.statTime) ui.statTime.textContent = fmtTime(S.time);
        if (ui.statKills) ui.statKills.textContent = String(S.kills);
        if (ui.statLevel) ui.statLevel.textContent = String(S.level);
        if (ui.over) ui.over.style.display = 'flex';
    }

    function showLevelUp() {
        if (!S || S.over) return;
        S.choosing = true;
        var pool = [];
        var ownedWeapons = 0;
        WEAPON_ORDER.forEach(function (id) { if ((S.weapons[id] || 0) > 0) ownedWeapons++; });
        WEAPON_ORDER.forEach(function (id) {
            var cur = S.weapons[id] || 0;
            var def = WEAPON_DEFS[id];
            if (cur < def.max && (cur > 0 || ownedWeapons < 4)) {
                pool.push({ type: 'weapon', id: id, cur: cur, next: cur + 1, def: def });
            }
        });
        PASSIVE_ORDER.forEach(function (id) {
            var cur = S.passives[id] || 0;
            var def = PASSIVE_DEFS[id];
            if (cur < def.max) pool.push({ type: 'passive', id: id, cur: cur, next: cur + 1, def: def });
        });
        for (var i = pool.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        var cards = pool.slice(0, 3);
        if (!cards.length) {
            cards = [{
                type: 'heal', id: 'blessing', cur: 0, next: 1,
                def: { name: 'Moon Blessing', glyph: '✚', color: '#8affd0', max: 1, desc: function () { return 'Restore 40% of your health.'; } }
            }];
        }
        S.pendingCards = cards;
        if (ui.levelNum) ui.levelNum.textContent = String(S.level);
        if (ui.upgrades) {
            ui.upgrades.innerHTML = cards.map(function (card, idx) {
                var def = card.def;
                var isNew = card.type === 'weapon' && card.cur === 0;
                var lvlText = card.type === 'heal' ? 'Instant heal' : (isNew ? 'New weapon · Lv 1' : 'Lv ' + card.cur + ' → ' + card.next);
                var pips = '';
                if (card.type !== 'heal') {
                    for (var p = 1; p <= def.max; p++) pips += '<i class="' + (p <= card.next ? 'is-on' : '') + '"></i>';
                }
                return '<button type="button" class="sv-up" data-idx="' + idx + '" style="--uc:' + def.color + ';animation-delay:' + (idx * 45) + 'ms">' +
                    '<span class="sv-up-glyph">' + def.glyph + '</span>' +
                    '<span class="sv-up-body">' +
                        '<span class="sv-up-head"><strong>' + def.name + '</strong>' + (isNew ? '<em>NEW</em>' : '') + '</span>' +
                        '<span class="sv-up-lvl">' + lvlText + '</span>' +
                        '<span class="sv-up-desc">' + def.desc(card.next) + '</span>' +
                    '</span>' +
                    '<span class="sv-pips">' + pips + '</span>' +
                '</button>';
            }).join('');
        }
        if (ui.levelUp) ui.levelUp.style.display = 'flex';
        updateHud(true);
    }

    function pickUpgrade(idx) {
        if (!S || !S.choosing || !S.pendingCards) return;
        var card = S.pendingCards[idx];
        if (!card) return;
        if (card.type === 'weapon') {
            S.weapons[card.id] = (S.weapons[card.id] || 0) + 1;
        } else if (card.type === 'passive') {
            S.passives[card.id] = (S.passives[card.id] || 0) + 1;
            if (card.id === 'vitality') {
                S.player.maxHp += 20;
                S.player.hp = Math.min(S.player.maxHp, S.player.hp + 20);
                addRing(S.player.x, S.player.y, '#7dffb0', 56, 0.5, 3);
            }
        } else {
            S.player.hp = Math.min(S.player.maxHp, S.player.hp + Math.ceil(S.player.maxHp * 0.4));
            addRing(S.player.x, S.player.y, '#7dffb0', 62, 0.55, 3);
        }
        S.pendingLevels = Math.max(0, S.pendingLevels - 1);
        S.pendingCards = null;
        renderLoadout();
        updateHud(true);
        if (S.pendingLevels > 0) {
            showLevelUp();
        } else {
            S.choosing = false;
            if (ui.levelUp) ui.levelUp.style.display = 'none';
            if (ui.upgrades) ui.upgrades.innerHTML = '';
            lastFrame = 0;
        }
    }

    function gainXp(value) {
        if (!S || S.over) return;
        S.xp += value;
        while (S.xp >= S.xpNeed) {
            S.xp -= S.xpNeed;
            S.level++;
            S.pendingLevels++;
            S.xpNeed = xpForLevel(S.level);
            addRing(S.player.x, S.player.y, '#8ff3ff', 66, 0.55, 3);
        }
        if (S.pendingLevels > 0 && !S.choosing) showLevelUp();
    }

    function spawnEnemyAt(type, x, y) {
        var def = ENEMY_DEFS[type];
        if (!def) return null;
        var scale = 1 + S.time * (type === 'boss' ? 0.006 : 0.010);
        var hp = Math.round(def.hp * scale);
        var e = {
            id: S.nextId++, type: type, x: x, y: y, r: def.r,
            hp: hp, maxHp: hp,
            speed: (def.speed[0] + Math.random() * (def.speed[1] - def.speed[0])) * (1 + Math.min(0.25, S.time / 1600)),
            dmg: Math.max(1, Math.round(def.dmg * (1 + S.time / 900))),
            xp: def.xp, color: def.color, eye: def.eye,
            boss: type === 'boss', wob: Math.random() * TAU, hitFlash: 0, orbitCd: 0, spawn: 0.32, dead: false
        };
        S.enemies.push(e);
        return e;
    }

    function spawnRandom() {
        if (S.enemies.length >= 260) return;
        var t = S.time;
        var r = Math.random();
        var type = 'ghoul';
        if (t > 40 && r < 0.22) type = 'brute';
        else if (t > 10 && r < 0.58) type = 'bat';
        var a = Math.random() * TAU;
        var dist = Math.hypot(w, h) * 0.5 + 52 + Math.random() * 70;
        spawnEnemyAt(type, S.player.x + Math.cos(a) * dist, S.player.y + Math.sin(a) * dist);
    }

    function spawnBoss() {
        var a = Math.random() * TAU;
        var dist = Math.hypot(w, h) * 0.5 + 40;
        S.bosses++;
        S.shake = 12;
        spawnEnemyAt('boss', S.player.x + Math.cos(a) * dist, S.player.y + Math.sin(a) * dist);
        showBanner('A DREAD LORD APPROACHES');
    }

    function spawnBurst(x, y, color, count) {
        if (!S) return;
        var room = 320 - S.particles.length;
        if (room <= 0) return;
        if (count > room) count = room;
        for (var i = 0; i < count; i++) {
            var a = Math.random() * TAU;
            var sp = 30 + Math.random() * 130;
            var life = 0.22 + Math.random() * 0.34;
            var spark = Math.random() < 0.45;
            S.particles.push({
                x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
                life: life, maxLife: life, kind: spark ? 'spark' : 'orb',
                size: spark ? (1.1 + Math.random() * 1.4) : (1.4 + Math.random() * 2.2), color: color
            });
        }
    }

    function dropPickup(x, y, kind, value, big) {
        S.pickups.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y + (Math.random() - 0.5) * 14,
            kind: kind, value: value, big: !!big, wob: Math.random() * TAU, dead: false
        });
    }

    function damageEnemy(e, amount) {
        if (!e || e.dead) return;
        e.hp -= amount;
        e.hitFlash = 0.09;
        if (e.hp <= 0) {
            e.dead = true;
            S.kills++;
            if (e.boss) {
                dropPickup(e.x, e.y, 'xp', 24, true);
                dropPickup(e.x + 16, e.y + 6, 'heart', 30, false);
                spawnBurst(e.x, e.y, '#ff7a9c', 28);
                addRing(e.x, e.y, '#ff6b8f', 130, 0.7, 5);
                addRing(e.x, e.y, '#ffd166', 76, 0.5, 3);
                S.shake = Math.max(S.shake, 12);
            } else {
                dropPickup(e.x, e.y, 'xp', e.xp, false);
                if (Math.random() < 0.035) dropPickup(e.x, e.y, 'heart', 18, false);
                spawnBurst(e.x, e.y, e.color, 8);
                addRing(e.x, e.y, e.color, e.r * 2.4, 0.32, 2);
            }
        }
    }

    function hurtPlayer(amount) {
        var pl = S.player;
        if (pl.invuln > 0 || S.over) return;
        var reduce = Math.max(0.35, 1 - 0.08 * (S.passives.armor || 0));
        var dmg = Math.max(1, Math.round(amount * reduce));
        pl.hp -= dmg;
        pl.invuln = 0.72;
        pl.hitFlash = 0.2;
        S.shake = Math.max(S.shake, 8);
        spawnBurst(pl.x, pl.y, '#ff7094', 10);
        addRing(pl.x, pl.y, '#ff5b82', 48, 0.42, 3);
        if (pl.hp <= 0) {
            pl.hp = 0;
            endRun(false);
        }
    }

    function nearestEnemy(x, y, skip) {
        var best = null;
        var bestD = Infinity;
        for (var i = 0; i < S.enemies.length; i++) {
            var e = S.enemies[i];
            if (e.dead) continue;
            if (skip && skip[e.id]) continue;
            var dx = e.x - x;
            var dy = e.y - y;
            var d = dx * dx + dy * dy;
            if (d < bestD) { bestD = d; best = e; }
        }
        return best;
    }

    function fireBolt() {
        var lvl = S.weapons.bolt || 0;
        if (!lvl || !S.enemies.length) return;
        var st = boltStats(lvl);
        var pl = S.player;
        var used = {};
        for (var i = 0; i < st.count; i++) {
            var target = nearestEnemy(pl.x, pl.y, used) || nearestEnemy(pl.x, pl.y, null);
            if (!target) break;
            used[target.id] = true;
            var ang = Math.atan2(target.y - pl.y, target.x - pl.x) + (i ? (Math.random() - 0.5) * 0.1 : 0);
            S.projectiles.push({
                type: 'bolt', x: pl.x, y: pl.y,
                vx: Math.cos(ang) * 440, vy: Math.sin(ang) * 440,
                r: 5, dmg: st.dmg, remainingHits: st.hits,
                life: 1.5, hitIds: {}, dead: false
            });
        }
    }

    function fireKnives() {
        var lvl = S.weapons.knives || 0;
        if (!lvl || !S.enemies.length) return;
        var st = knifeStats(lvl);
        var pl = S.player;
        var tx = pl.face.x;
        var ty = pl.face.y;
        if (!pl.moved) {
            var near = nearestEnemy(pl.x, pl.y, null);
            if (near) {
                var ax = near.x - pl.x;
                var ay = near.y - pl.y;
                var al = Math.hypot(ax, ay) || 1;
                tx = ax / al;
                ty = ay / al;
            }
        }
        if (!tx && !ty) { tx = 0; ty = -1; }
        var base = Math.atan2(ty, tx);
        for (var i = 0; i < st.count; i++) {
            var ang = base + (i - (st.count - 1) / 2) * 0.11;
            S.projectiles.push({
                type: 'knife', x: pl.x, y: pl.y,
                vx: Math.cos(ang) * 520, vy: Math.sin(ang) * 520,
                r: 5, dmg: st.dmg, remainingHits: st.hits,
                life: 1.05, hitIds: {}, dead: false
            });
        }
    }

    function update(dt) {
        var pl = S.player;
        S.time += dt;
        if (S.time >= WIN_TIME) {
            S.time = WIN_TIME;
            updateHud(true);
            endRun(true);
            return;
        }

        if (pl.invuln > 0) pl.invuln = Math.max(0, pl.invuln - dt);
        if (pl.hitFlash > 0) pl.hitFlash = Math.max(0, pl.hitFlash - dt);
        if (S.auraPulse > 0) S.auraPulse = Math.max(0, S.auraPulse - dt * 3.4);
        if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 28);
        var i;
        for (i = 0; i < S.enemies.length; i++) {
            var en = S.enemies[i];
            if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
            if (en.orbitCd > 0) en.orbitCd = Math.max(0, en.orbitCd - dt);
            if (en.spawn > 0) en.spawn = Math.max(0, en.spawn - dt);
        }

        var rawX = 0, rawY = 0;
        if (keys['w'] || keys['arrowup']) rawY -= 1;
        if (keys['s'] || keys['arrowdown']) rawY += 1;
        if (keys['a'] || keys['arrowleft']) rawX -= 1;
        if (keys['d'] || keys['arrowright']) rawX += 1;
        if (pointer.active) { rawX += pointer.dx; rawY += pointer.dy; }
        var len = Math.hypot(rawX, rawY);
        var moveX = 0, moveY = 0;
        if (len > 0.001) {
            var mag = Math.min(1, len);
            moveX = (rawX / len) * mag;
            moveY = (rawY / len) * mag;
            pl.face.x = rawX / len;
            pl.face.y = rawY / len;
            pl.moved = true;
        }
        var spd = moveSpeed();
        pl.x += moveX * spd * dt;
        pl.y += moveY * spd * dt;

        S.spawnTimer -= dt;
        if (S.spawnTimer <= 0) {
            spawnRandom();
            var rate = Math.max(0.18, 0.85 - S.time * 0.002);
            S.spawnTimer = rate * (0.8 + Math.random() * 0.4);
        }
        S.bossTimer -= dt;
        if (S.bossTimer <= 0) {
            if (S.time < WIN_TIME - 20) spawnBoss();
            S.bossTimer = 55;
        }

        if (S.weapons.bolt) {
            S.boltTimer -= dt;
            if (S.boltTimer <= 0 && S.enemies.length) {
                fireBolt();
                S.boltTimer = boltStats(S.weapons.bolt).cd * (0.94 + Math.random() * 0.12);
            }
        }
        if (S.weapons.knives) {
            S.knifeTimer -= dt;
            if (S.knifeTimer <= 0 && S.enemies.length) {
                fireKnives();
                S.knifeTimer = knifeStats(S.weapons.knives).cd;
            }
        }
        if (S.weapons.aura) {
            S.auraTimer -= dt;
            if (S.auraTimer <= 0) {
                var ast = auraStats(S.weapons.aura);
                S.auraTimer = ast.period;
                S.auraPulse = 1;
                for (i = 0; i < S.enemies.length; i++) {
                    var ae = S.enemies[i];
                    if (ae.dead) continue;
                    var adx = ae.x - pl.x;
                    var ady = ae.y - pl.y;
                    if (adx * adx + ady * ady < (ast.radius + ae.r) * (ast.radius + ae.r)) {
                        damageEnemy(ae, ast.dmg);
                        spawnBurst(ae.x, ae.y, '#ffd166', 1);
                        if (S.over) return;
                    }
                }
            }
        }
        if (S.weapons.orbit) {
            var ost = orbitStats(S.weapons.orbit);
            var obase = S.time * ost.speed;
            for (var bi = 0; bi < ost.count; bi++) {
                var oa = obase + bi * TAU / ost.count;
                var bx = pl.x + Math.cos(oa) * ost.radius;
                var by = pl.y + Math.sin(oa) * ost.radius;
                for (i = 0; i < S.enemies.length; i++) {
                    var oe = S.enemies[i];
                    if (oe.dead || oe.orbitCd > 0) continue;
                    var odx = oe.x - bx;
                    var ody = oe.y - by;
                    var orad = 12 + oe.r;
                    if (odx * odx + ody * ody < orad * orad) {
                        oe.orbitCd = 0.4;
                        damageEnemy(oe, ost.dmg);
                        if (S.over) return;
                    }
                }
            }
        }

        for (i = 0; i < S.projectiles.length; i++) {
            var p = S.projectiles[i];
            if (p.dead) continue;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            if (p.life <= 0) { p.dead = true; continue; }
            for (var j = 0; j < S.enemies.length; j++) {
                var pe = S.enemies[j];
                if (pe.dead || p.hitIds[pe.id]) continue;
                var pdx = pe.x - p.x;
                var pdy = pe.y - p.y;
                var prad = p.r + pe.r;
                if (pdx * pdx + pdy * pdy < prad * prad) {
                    p.hitIds[pe.id] = true;
                    damageEnemy(pe, p.dmg);
                    spawnBurst(p.x, p.y, p.type === 'bolt' ? '#8feaff' : '#ffb3da', 2);
                    p.remainingHits--;
                    if (p.remainingHits <= 0) { p.dead = true; break; }
                }
            }
        }

        var cullDist = Math.hypot(w, h) * 0.5 + 1200;
        for (i = 0; i < S.enemies.length; i++) {
            var e = S.enemies[i];
            if (e.dead) continue;
            var dx = pl.x - e.x;
            var dy = pl.y - e.y;
            var d = Math.hypot(dx, dy) || 1;
            if (d > cullDist) { e.dead = true; continue; }
            e.x += (dx / d) * e.speed * dt;
            e.y += (dy / d) * e.speed * dt;
            dx = pl.x - e.x;
            dy = pl.y - e.y;
            d = Math.hypot(dx, dy) || 1;
            if (d < pl.r + e.r - 2 && pl.invuln <= 0) {
                hurtPlayer(e.dmg);
                if (S.over) return;
                e.x -= (dx / d) * 18;
                e.y -= (dy / d) * 18;
            }
        }

        var mr = magnetR();
        for (i = 0; i < S.pickups.length; i++) {
            var g = S.pickups[i];
            if (g.dead) continue;
            var gdx = pl.x - g.x;
            var gdy = pl.y - g.y;
            var gd = Math.hypot(gdx, gdy) || 1;
            if (gd > 1700) { g.dead = true; continue; }
            var range = mr + (g.kind === 'heart' ? 20 : 0);
            if (gd < range && gd > 1) {
                var pull = (g.kind === 'heart' ? 280 : 420) * dt;
                var step = Math.min(gd, pull);
                g.x += (gdx / gd) * step;
                g.y += (gdy / gd) * step;
                gdx = pl.x - g.x;
                gdy = pl.y - g.y;
                gd = Math.hypot(gdx, gdy);
            }
            if (g.kind === 'heart') {
                if (gd < pl.r + 12 && pl.hp < pl.maxHp) {
                    pl.hp = Math.min(pl.maxHp, pl.hp + g.value);
                    g.dead = true;
                    spawnBurst(g.x, g.y, '#7dffb0', 7);
                }
            } else if (gd < pl.r + 13) {
                g.dead = true;
                spawnBurst(g.x, g.y, g.big ? '#ffd166' : '#7fe7ff', g.big ? 8 : 3);
                gainXp(g.value);
            }
        }

        for (i = 0; i < S.particles.length; i++) {
            var pt = S.particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            var drag = Math.max(0, 1 - 2.5 * dt);
            pt.vx *= drag;
            pt.vy *= drag;
        }
        for (i = 0; i < S.rings.length; i++) S.rings[i].life -= dt;
        for (i = 0; i < S.ambient.length; i++) {
            var am = S.ambient[i];
            am.x += Math.cos(S.time * 0.5 * am.sp + am.phase) * 10 * dt;
            am.y += Math.sin(S.time * 0.4 * am.sp + am.phase) * 8 * dt;
            if (am.x < pl.x - 700) am.x += 1400; else if (am.x > pl.x + 700) am.x -= 1400;
            if (am.y < pl.y - 450) am.y += 900; else if (am.y > pl.y + 450) am.y -= 900;
        }

        var alive = [];
        for (i = 0; i < S.enemies.length; i++) if (!S.enemies[i].dead) alive.push(S.enemies[i]);
        S.enemies = alive;
        alive = [];
        for (i = 0; i < S.projectiles.length; i++) if (!S.projectiles[i].dead) alive.push(S.projectiles[i]);
        S.projectiles = alive;
        alive = [];
        for (i = 0; i < S.pickups.length; i++) if (!S.pickups[i].dead) alive.push(S.pickups[i]);
        S.pickups = alive;
        alive = [];
        for (i = 0; i < S.particles.length; i++) if (S.particles[i].life > 0) alive.push(S.particles[i]);
        S.particles = alive;
        alive = [];
        for (i = 0; i < S.rings.length; i++) if (S.rings[i].life > 0) alive.push(S.rings[i]);
        S.rings = alive;
    }

    function drawGround() {
        if (groundPattern) {
            ctx.fillStyle = groundPattern;
        } else {
            ctx.fillStyle = '#091124';
        }
        ctx.fillRect(camX - 2, camY - 2, w + 4, h + 4);
        drawGroundDecor();
    }

    function drawDeadTree(x, y, s, seed) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((seed - 0.5) * 0.5);
        ctx.scale(s, s);
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        ctx.beginPath(); ctx.ellipse(4, 10, 27, 9, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#18263d';
        ctx.lineCap = 'round';
        ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(0, 8); ctx.bezierCurveTo(-2, -8, 4, -20, 0, -34); ctx.stroke();
        ctx.strokeStyle = 'rgba(110,155,220,0.55)';
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(-2, 6); ctx.bezierCurveTo(-1, -8, 3, -20, 0, -30); ctx.stroke();
        ctx.strokeStyle = '#1c2d46';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(0, -16); ctx.quadraticCurveTo(-14, -24, -23, -41);
        ctx.moveTo(2, -22); ctx.quadraticCurveTo(16, -28, 25, -45);
        ctx.moveTo(-2, -30); ctx.quadraticCurveTo(-10, -42, -6, -53);
        ctx.moveTo(2, -8); ctx.quadraticCurveTo(16, -10, 23, -21);
        ctx.stroke();
        ctx.strokeStyle = '#1b2c44';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-23, -41); ctx.lineTo(-31, -53);
        ctx.moveTo(25, -45); ctx.lineTo(31, -57);
        ctx.moveTo(-6, -53); ctx.lineTo(-12, -62);
        ctx.moveTo(23, -21); ctx.lineTo(32, -27);
        ctx.stroke();
        ctx.restore();
    }

    function drawTombstone(x, y, tilt, seed) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        ctx.beginPath(); ctx.ellipse(5, 15, 18, 6, 0, 0, TAU); ctx.fill();
        var g = ctx.createLinearGradient(-12, -24, 12, 14);
        g.addColorStop(0, '#5b73a2');
        g.addColorStop(0.55, '#34496e');
        g.addColorStop(1, '#182642');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-13, 14); ctx.lineTo(-13, -6);
        ctx.quadraticCurveTo(-13, -22, 0, -24);
        ctx.quadraticCurveTo(13, -22, 13, -6);
        ctx.lineTo(13, 14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,185,245,0.38)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(160,200,255,0.30)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(0, -2); ctx.moveTo(-5, -10); ctx.lineTo(5, -10); ctx.stroke();
        ctx.fillStyle = 'rgba(90,150,120,0.28)';
        ctx.beginPath(); ctx.ellipse(-8, 10, 4, 2, 0.2, 0, TAU); ctx.fill();
        ctx.restore();
    }

    function drawMushrooms(x, y, seed) {
        ctx.save();
        ctx.translate(x, y);
        var n = 3;
        for (var i = 0; i < n; i++) {
            var ox = (i - 1) * 8 + (hash2(seed * 31 + i, 7) - 0.5) * 5;
            var oy = (hash2(seed * 17 + i, 3) - 0.5) * 8;
            var r = 3.5 + hash2(seed * 11 + i, 9) * 2.5;
            var glow = ctx.createRadialGradient(ox, oy, 0, ox, oy, r * 4.5);
            glow.addColorStop(0, 'rgba(105,235,220,0.18)');
            glow.addColorStop(1, 'rgba(105,235,220,0)');
            ctx.fillStyle = glow;
            ctx.beginPath(); ctx.arc(ox, oy, r * 4.5, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(170,205,230,0.45)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(ox, oy + r); ctx.lineTo(ox, oy + r + 6); ctx.stroke();
            ctx.fillStyle = 'rgba(84,190,190,0.75)';
            ctx.beginPath(); ctx.ellipse(ox, oy, r, r * 0.62, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(185,255,245,0.55)';
            ctx.beginPath(); ctx.arc(ox - r * 0.3, oy - r * 0.2, r * 0.22, 0, TAU); ctx.fill();
        }
        ctx.restore();
    }

    function drawCandles(x, y, seed) {
        ctx.save();
        ctx.translate(x, y);
        for (var i = 0; i < 2; i++) {
            var ox = i === 0 ? 0 : 9;
            var h = i === 0 ? 13 : 8;
            var flame = 0.7 + 0.3 * Math.sin(S.time * 7 + seed * 12 + i);
            var glow = ctx.createRadialGradient(ox, -h, 0, ox, -h, 24 * flame);
            glow.addColorStop(0, 'rgba(255,190,95,0.24)');
            glow.addColorStop(1, 'rgba(255,150,60,0)');
            ctx.fillStyle = glow;
            ctx.beginPath(); ctx.arc(ox, -h, 24 * flame, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(180,165,145,0.7)';
            ctx.fillRect(ox - 2.5, -h, 5, h + 4);
            ctx.fillStyle = '#ffe6a8';
            ctx.beginPath(); ctx.ellipse(ox, -h - 2.5, 2, 4 * flame, 0, 0, TAU); ctx.fill();
        }
        ctx.restore();
    }

    function drawRuneStone(x, y, seed) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((seed - 0.5) * 0.25);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(4, 12, 18, 7, 0, 0, TAU); ctx.fill();
        var g = ctx.createLinearGradient(0, -38, 0, 12);
        g.addColorStop(0, '#30466b');
        g.addColorStop(1, '#131e35');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(-10, 12); ctx.lineTo(-8, -14); ctx.lineTo(0, -36); ctx.lineTo(8, -14); ctx.lineTo(10, 12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(130,180,240,0.28)'; ctx.lineWidth = 1.2; ctx.stroke();
        var pulse = 0.45 + 0.35 * Math.sin(S.time * 2.2 + seed * 10);
        ctx.strokeStyle = 'rgba(100,225,255,' + pulse.toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -26); ctx.lineTo(0, -8);
        ctx.moveTo(-4, -20); ctx.lineTo(4, -14);
        ctx.moveTo(-4, -10); ctx.lineTo(4, -4);
        ctx.stroke();
        ctx.restore();
    }

    function drawGroundDecor() {
        var cell = 260;
        var x0 = Math.floor((camX - 120) / cell), x1 = Math.floor((camX + w + 120) / cell);
        var y0 = Math.floor((camY - 120) / cell), y1 = Math.floor((camY + h + 120) / cell);
        for (var gx = x0; gx <= x1; gx++) {
            for (var gy = y0; gy <= y1; gy++) {
                var wx = gx * cell, wy = gy * cell;
                var h = hash2(gx * 7 + 13, gy * 11 + 5);
                var px = wx + cell * (0.14 + hash2(gx + 31, gy + 17) * 0.72);
                var py = wy + cell * (0.14 + hash2(gx + 53, gy + 29) * 0.72);
                var bh = hash2(gx + 71, gy + 43);
                if (h < 0.16) drawDeadTree(px, py, 0.72 + bh * 0.58, bh);
                else if (h < 0.37) drawTombstone(px, py, (bh - 0.5) * 0.42, bh);
                else if (h < 0.45) drawMushrooms(px, py, bh);
                else if (h < 0.51) drawCandles(px, py, bh);
                else if (h < 0.58) drawRuneStone(px, py, bh);
            }
        }
    }

    function drawAmbient() {
        if (!S.ambient || !S.ambient.length) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < S.ambient.length; i++) {
            var a = S.ambient[i];
            if (a.x < camX - 30 || a.x > camX + w + 30 || a.y < camY - 30 || a.y > camY + h + 30) continue;
            var pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(S.time * 1.8 * a.sp + a.phase));
            ctx.fillStyle = 'rgba(' + a.c + ',' + (0.08 * pulse).toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(a.x, a.y, a.size * 3.4, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(' + a.c + ',' + (0.55 * pulse).toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(a.x, a.y, a.size, 0, TAU); ctx.fill();
        }
        ctx.restore();
    }

    function drawRings() {
        if (!S.rings || !S.rings.length) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < S.rings.length; i++) {
            var r = S.rings[i];
            if (r.life <= 0) continue;
            var prog = 1 - r.life / r.maxLife;
            var rad = r.maxR * (1 - Math.pow(1 - prog, 2));
            ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
            ctx.strokeStyle = r.color;
            ctx.lineWidth = Math.max(0.6, r.width * (1 - prog));
            ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }

    function drawPlayerLight(pl) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var g = ctx.createRadialGradient(pl.x, pl.y, 8, pl.x, pl.y, 230);
        g.addColorStop(0, 'rgba(100,190,255,0.10)');
        g.addColorStop(0.45, 'rgba(70,120,255,0.045)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(pl.x, pl.y, 230, 0, TAU); ctx.fill();
        ctx.restore();
    }

    function drawHeartShape(x, y, s, color) {
        ctx.save();
        ctx.translate(x, y);
        var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 3.4);
        hg.addColorStop(0, 'rgba(255,95,135,0.24)');
        hg.addColorStop(1, 'rgba(255,95,135,0)');
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.arc(0, 0, s * 3.4, 0, TAU); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, s * 0.9);
        ctx.bezierCurveTo(-s * 1.8, -s * 0.2, -s * 0.8, -s * 1.3, 0, -s * 0.45);
        ctx.bezierCurveTo(s * 0.8, -s * 1.3, s * 1.8, -s * 0.2, 0, s * 0.9);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,230,238,0.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.ellipse(-s * 0.38, -s * 0.35, s * 0.2, s * 0.32, -0.6, 0, TAU); ctx.fill();
        ctx.restore();
    }

    function drawPickups() {
        for (var i = 0; i < S.pickups.length; i++) {
            var g = S.pickups[i];
            if (g.dead) continue;
            if (g.x < camX - 36 || g.x > camX + w + 36 || g.y < camY - 36 || g.y > camY + h + 36) continue;
            var bob = Math.sin(S.time * 3.4 + g.wob) * 2.4;
            if (g.kind === 'heart') {
                drawHeartShape(g.x, g.y + bob, g.big ? 10 : 7, '#ff6b8a');
                continue;
            }
            var big = g.big;
            var s = big ? 9.5 : 5;
            var x = g.x, y = g.y + bob;
            var rot = S.time * 1.15 + g.wob;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.fillStyle = big ? 'rgba(255,198,96,0.12)' : 'rgba(90,220,255,0.10)';
            ctx.beginPath(); ctx.arc(0, 0, s * 2.5, 0, TAU); ctx.fill();
            ctx.fillStyle = big ? 'rgba(255,212,128,0.18)' : 'rgba(120,235,255,0.16)';
            ctx.beginPath(); ctx.arc(0, 0, s * 1.7, 0, TAU); ctx.fill();
            ctx.beginPath();
            ctx.moveTo(0, -s); ctx.lineTo(s * 0.82, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.82, 0);
            ctx.closePath();
            ctx.fillStyle = big ? '#ffd27d' : '#63e4ff';
            ctx.fill();
            ctx.strokeStyle = big ? 'rgba(255,248,220,0.95)' : 'rgba(230,253,255,0.95)';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.fillStyle = big ? 'rgba(255,255,235,0.85)' : 'rgba(225,252,255,0.85)';
            ctx.beginPath(); ctx.moveTo(0, -s * 0.86); ctx.lineTo(s * 0.56, -s * 0.1); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
            ctx.fillStyle = big ? 'rgba(160,85,20,0.45)' : 'rgba(20,95,190,0.45)';
            ctx.beginPath(); ctx.moveTo(0, s * 0.86); ctx.lineTo(-s * 0.56, s * 0.1); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
            ctx.restore();
        }
    }

    function drawAura(pl) {
        var lvl = S.weapons.aura || 0;
        if (!lvl) return;
        var st = auraStats(lvl);
        var pulse = S.auraPulse || 0;
        var t = S.time;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var grad = ctx.createRadialGradient(pl.x, pl.y, st.radius * 0.25, pl.x, pl.y, st.radius);
        grad.addColorStop(0, 'rgba(255,190,80,0.02)');
        grad.addColorStop(0.70, 'rgba(255,200,90,' + (0.055 + pulse * 0.06).toFixed(3) + ')');
        grad.addColorStop(0.94, 'rgba(255,220,140,' + (0.12 + pulse * 0.14).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(pl.x, pl.y, st.radius, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,226,150,' + (0.25 + pulse * 0.25).toFixed(3) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(pl.x, pl.y, st.radius * 0.82, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,205,115,' + (0.12 + pulse * 0.20).toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 9]);
        ctx.beginPath(); ctx.arc(pl.x, pl.y, st.radius * 0.93, t * 0.4, t * 0.4 + TAU); ctx.stroke();
        ctx.setLineDash([]);
        for (var i = 0; i < 12; i++) {
            var a = t * 0.55 + i * TAU / 12;
            var r1 = st.radius * 0.88, r2 = st.radius * 0.97;
            ctx.strokeStyle = 'rgba(255,232,170,' + (0.14 + pulse * 0.2).toFixed(3) + ')';
            ctx.lineWidth = i % 3 === 0 ? 2 : 1.2;
            ctx.beginPath();
            ctx.moveTo(pl.x + Math.cos(a) * r1, pl.y + Math.sin(a) * r1);
            ctx.lineTo(pl.x + Math.cos(a) * r2, pl.y + Math.sin(a) * r2);
            ctx.stroke();
        }
        if (pulse > 0) {
            ctx.strokeStyle = 'rgba(255,230,160,' + (pulse * 0.5).toFixed(3) + ')';
            ctx.lineWidth = 3 * pulse + 0.8;
            ctx.beginPath(); ctx.arc(pl.x, pl.y, st.radius * (0.86 + (1 - pulse) * 0.16), 0, TAU); ctx.stroke();
        }
        ctx.restore();
    }

    function drawEnemies() {
        var t = S.time;
        for (var i = 0; i < S.enemies.length; i++) {
            var e = S.enemies[i];
            if (e.dead) continue;
            if (e.x < camX - 80 || e.x > camX + w + 80 || e.y < camY - 80 || e.y > camY + h + 80) continue;
            var bob = Math.sin(t * (e.type === 'bat' ? 10 : 3) + e.wob);
            var flashing = e.hitFlash > 0;
            var grow = e.spawn > 0 ? 0.62 + 0.38 * (1 - e.spawn / 0.32) : 1;
            var fade = e.spawn > 0 ? 0.35 + 0.65 * (1 - e.spawn / 0.32) : 1;
            ctx.save();
            ctx.globalAlpha = 0.32 * fade;
            ctx.fillStyle = '#000000';
            ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.82, e.r * 1.05, e.r * 0.42, 0, 0, TAU); ctx.fill();
            ctx.restore();
            if (e.boss) {
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.strokeStyle = 'rgba(255,70,115,0.30)';
                ctx.lineWidth = 2;
                ctx.setLineDash([10, 12]);
                ctx.beginPath(); ctx.arc(e.x, e.y + 10, e.r + 26 + Math.sin(t * 2.4) * 4, t * 0.4, t * 0.4 + TAU); ctx.stroke();
                ctx.setLineDash([]);
                ctx.strokeStyle = 'rgba(255,160,100,0.20)';
                ctx.lineWidth = 1.2;
                ctx.beginPath(); ctx.arc(e.x, e.y + 10, e.r + 15, -t * 0.6, -t * 0.6 + TAU); ctx.stroke();
                ctx.restore();
            }
            ctx.save();
            ctx.translate(e.x, e.y + (e.type === 'bat' ? bob * 1.5 : bob * 0.9));
            ctx.globalAlpha = fade;
            ctx.scale(grow, grow);
            if (e.type === 'bat') {
                var flap = Math.sin(t * 14 + e.wob);
                var wing = ctx.createLinearGradient(0, -e.r, 0, e.r * 1.2);
                wing.addColorStop(0, flashing ? '#ffffff' : '#b59bff');
                wing.addColorStop(1, flashing ? '#ffffff' : '#4b2f8c');
                ctx.fillStyle = wing;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(-e.r * 2.2, -e.r * 0.5 + flap * e.r * 0.55);
                ctx.quadraticCurveTo(-e.r * 1.5, e.r * 0.1, -e.r * 1.7, e.r * 0.7);
                ctx.lineTo(-e.r * 0.75, e.r * 0.45);
                ctx.closePath(); ctx.fill();
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(e.r * 2.2, -e.r * 0.5 + flap * e.r * 0.55);
                ctx.quadraticCurveTo(e.r * 1.5, e.r * 0.1, e.r * 1.7, e.r * 0.7);
                ctx.lineTo(e.r * 0.75, e.r * 0.45);
                ctx.closePath(); ctx.fill();
                ctx.strokeStyle = 'rgba(225,210,255,0.35)'; ctx.lineWidth = 1; ctx.stroke();
                ctx.fillStyle = flashing ? '#ffffff' : '#34205f';
                ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(5,8,20,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
                ctx.fillStyle = flashing ? '#ffffff' : '#2a1949';
                ctx.beginPath(); ctx.moveTo(-e.r * 0.6, -e.r * 0.45); ctx.lineTo(-e.r * 0.35, -e.r * 1.25); ctx.lineTo(-e.r * 0.05, -e.r * 0.65); ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.moveTo(e.r * 0.6, -e.r * 0.45); ctx.lineTo(e.r * 0.35, -e.r * 1.25); ctx.lineTo(e.r * 0.05, -e.r * 0.65); ctx.closePath(); ctx.fill();
                ctx.fillStyle = flashing ? '#6d3cff' : e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.3, -e.r * 0.1, 1.6, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.3, -e.r * 0.1, 1.6, 0, TAU); ctx.fill();
            } else if (e.type === 'brute') {
                ctx.fillStyle = flashing ? '#ffffff' : '#d9c8a3';
                ctx.beginPath(); ctx.moveTo(-e.r * 0.78, -e.r * 0.5); ctx.quadraticCurveTo(-e.r * 1.25, -e.r * 1.15, -e.r * 0.95, -e.r * 1.48); ctx.quadraticCurveTo(-e.r * 0.72, -e.r * 1.05, -e.r * 0.28, -e.r * 0.82); ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.moveTo(e.r * 0.78, -e.r * 0.5); ctx.quadraticCurveTo(e.r * 1.25, -e.r * 1.15, e.r * 0.95, -e.r * 1.48); ctx.quadraticCurveTo(e.r * 0.72, -e.r * 1.05, e.r * 0.28, -e.r * 0.82); ctx.closePath(); ctx.fill();
                var bb = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.35, 2, 0, 0, e.r * 1.05);
                bb.addColorStop(0, flashing ? '#ffffff' : '#d68a63');
                bb.addColorStop(0.55, flashing ? '#ffffff' : e.color);
                bb.addColorStop(1, flashing ? '#ffffff' : '#4a211b');
                ctx.fillStyle = bb;
                ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(5,8,20,0.6)'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = flashing ? '#ffffff' : '#33415f';
                ctx.beginPath(); ctx.ellipse(-e.r * 0.78, e.r * 0.05, e.r * 0.36, e.r * 0.5, -0.4, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.ellipse(e.r * 0.78, e.r * 0.05, e.r * 0.36, e.r * 0.5, 0.4, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(150,190,250,0.3)'; ctx.lineWidth = 1.2; ctx.stroke();
                ctx.strokeStyle = 'rgba(255,167,92,0.55)'; ctx.lineWidth = 1.6;
                ctx.beginPath(); ctx.moveTo(-e.r * 0.25, e.r * 0.2); ctx.lineTo(0, e.r * 0.55); ctx.lineTo(e.r * 0.25, e.r * 0.22); ctx.stroke();
                ctx.fillStyle = flashing ? '#5a2c20' : e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.32, -e.r * 0.12, 2.5, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.32, -e.r * 0.12, 2.5, 0, TAU); ctx.fill();
                ctx.fillStyle = '#fff2d0';
                ctx.beginPath(); ctx.moveTo(-e.r * 0.18, e.r * 0.45); ctx.lineTo(-e.r * 0.05, e.r * 0.65); ctx.lineTo(-e.r * 0.02, e.r * 0.38); ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.moveTo(e.r * 0.18, e.r * 0.45); ctx.lineTo(e.r * 0.05, e.r * 0.65); ctx.lineTo(e.r * 0.02, e.r * 0.38); ctx.closePath(); ctx.fill();
            } else if (e.type === 'boss') {
                var aura = ctx.createRadialGradient(0, 0, e.r * 0.3, 0, 0, e.r + 18);
                aura.addColorStop(0, 'rgba(255,70,115,0.26)');
                aura.addColorStop(0.72, 'rgba(255,70,115,0.10)');
                aura.addColorStop(1, 'rgba(255,70,115,0)');
                ctx.fillStyle = aura;
                ctx.beginPath(); ctx.arc(0, 0, e.r + 18, 0, TAU); ctx.fill();
                ctx.fillStyle = flashing ? '#ffffff' : '#7b1734';
                for (var si = 0; si < 10; si++) {
                    var sa = t * 0.5 + si * TAU / 10;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(sa) * (e.r - 3), Math.sin(sa) * (e.r - 3));
                    ctx.lineTo(Math.cos(sa - 0.14) * (e.r + 13), Math.sin(sa - 0.14) * (e.r + 13));
                    ctx.lineTo(Math.cos(sa + 0.14) * (e.r + 13), Math.sin(sa + 0.14) * (e.r + 13));
                    ctx.closePath(); ctx.fill();
                }
                ctx.fillStyle = flashing ? '#ffffff' : '#2b0d25';
                ctx.beginPath(); ctx.moveTo(-e.r * 0.85, -e.r * 0.2); ctx.quadraticCurveTo(-e.r * 1.55, e.r * 0.5, -e.r * 0.95, e.r * 1.05); ctx.lineTo(-e.r * 0.6, e.r * 0.45); ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.moveTo(e.r * 0.85, -e.r * 0.2); ctx.quadraticCurveTo(e.r * 1.55, e.r * 0.5, e.r * 0.95, e.r * 1.05); ctx.lineTo(e.r * 0.6, e.r * 0.45); ctx.closePath(); ctx.fill();
                var bg = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.38, 4, 0, 0, e.r);
                bg.addColorStop(0, flashing ? '#ffffff' : '#ff86a3');
                bg.addColorStop(0.5, flashing ? '#ffffff' : '#d12854');
                bg.addColorStop(1, flashing ? '#ffffff' : '#5f1029');
                ctx.fillStyle = bg;
                ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(30,4,15,0.8)'; ctx.lineWidth = 2.5; ctx.stroke();
                ctx.fillStyle = flashing ? '#ffffff' : '#ffd56a';
                for (var ci = -1; ci <= 1; ci++) {
                    ctx.beginPath();
                    ctx.moveTo(ci * e.r * 0.38 - e.r * 0.12, -e.r * 0.86);
                    ctx.lineTo(ci * e.r * 0.38, -e.r * 1.28);
                    ctx.lineTo(ci * e.r * 0.38 + e.r * 0.12, -e.r * 0.86);
                    ctx.closePath(); ctx.fill();
                }
                ctx.fillStyle = flashing ? '#7a1830' : e.eye;
                ctx.beginPath(); ctx.ellipse(-e.r * 0.3, -e.r * 0.1, e.r * 0.14, e.r * 0.1, 0.15, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.ellipse(e.r * 0.3, -e.r * 0.1, e.r * 0.14, e.r * 0.1, -0.15, 0, TAU); ctx.fill();
                var core = ctx.createRadialGradient(0, e.r * 0.28, 0, 0, e.r * 0.28, e.r * 0.34);
                core.addColorStop(0, 'rgba(255,245,200,0.95)');
                core.addColorStop(0.45, 'rgba(255,165,85,0.65)');
                core.addColorStop(1, 'rgba(255,80,90,0)');
                ctx.fillStyle = core;
                ctx.beginPath(); ctx.arc(0, e.r * 0.28, e.r * 0.34, 0, TAU); ctx.fill();
            } else {
                var gh = ctx.createRadialGradient(-e.r * 0.28, -e.r * 0.32, 2, 0, 0, e.r * 1.05);
                gh.addColorStop(0, flashing ? '#ffffff' : '#8fbb9e');
                gh.addColorStop(0.55, flashing ? '#ffffff' : e.color);
                gh.addColorStop(1, flashing ? '#ffffff' : '#2c3f38');
                ctx.fillStyle = gh;
                ctx.beginPath(); ctx.ellipse(0, e.r * 0.12, e.r * 1.05, e.r * 0.92, 0, 0, TAU); ctx.fill();
                ctx.fillStyle = flashing ? '#ffffff' : '#24332e';
                ctx.beginPath(); ctx.ellipse(-e.r * 0.88, e.r * 0.12, e.r * 0.34, e.r * 0.27, -0.3, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.ellipse(e.r * 0.88, e.r * 0.12, e.r * 0.34, e.r * 0.27, 0.3, 0, TAU); ctx.fill();
                ctx.fillStyle = gh;
                ctx.beginPath(); ctx.arc(0, 0, e.r * 0.94, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(4,8,16,0.62)'; ctx.lineWidth = 1.6; ctx.stroke();
                ctx.fillStyle = 'rgba(255,255,255,0.10)';
                ctx.beginPath(); ctx.arc(-e.r * 0.25, -e.r * 0.3, e.r * 0.38, 0, TAU); ctx.fill();
                ctx.fillStyle = flashing ? '#4d6b57' : e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.33, -e.r * 0.12, Math.max(1.7, e.r * 0.17), 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.33, -e.r * 0.12, Math.max(1.7, e.r * 0.17), 0, TAU); ctx.fill();
                ctx.fillStyle = '#0a0f14';
                ctx.beginPath(); ctx.arc(-e.r * 0.33, -e.r * 0.12, 0.9, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.33, -e.r * 0.12, 0.9, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(4,8,16,0.75)'; ctx.lineWidth = 1.4;
                ctx.beginPath(); ctx.arc(0, e.r * 0.28, e.r * 0.35, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
            }
            ctx.restore();
            if (e.boss) {
                var pct = clamp(e.hp / e.maxHp, 0, 1);
                var bw = 92, bh = 8;
                var by = e.y - e.r - 30;
                ctx.fillStyle = 'rgba(5,8,20,0.82)';
                ctx.fillRect(e.x - bw / 2, by, bw, bh);
                var hb = ctx.createLinearGradient(e.x - bw / 2, 0, e.x + bw / 2, 0);
                hb.addColorStop(0, '#ff456e');
                hb.addColorStop(1, '#ffb45e');
                ctx.fillStyle = hb;
                ctx.fillRect(e.x - bw / 2 + 1, by + 1, (bw - 2) * pct, bh - 2);
                ctx.strokeStyle = 'rgba(255,225,170,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(e.x - bw / 2, by, bw, bh);
                ctx.font = '800 8px system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillStyle = 'rgba(255,226,190,0.9)';
                ctx.fillText('DREAD LORD', e.x, by - 5);
                ctx.textAlign = 'start';
            }
        }
    }

    function drawProjectiles() {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < S.projectiles.length; i++) {
            var p = S.projectiles[i];
            if (p.dead) continue;
            if (p.type === 'bolt') {
                var spd = Math.hypot(p.vx, p.vy) || 1;
                var nx = p.vx / spd, ny = p.vy / spd;
                var tx = p.x - nx * 38, ty = p.y - ny * 38;
                var lg = ctx.createLinearGradient(tx, ty, p.x, p.y);
                lg.addColorStop(0, 'rgba(60,190,255,0)');
                lg.addColorStop(0.55, 'rgba(90,215,255,0.35)');
                lg.addColorStop(1, 'rgba(215,250,255,0.92)');
                ctx.strokeStyle = lg;
                ctx.lineWidth = 7;
                ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(p.x, p.y); ctx.stroke();
                var og = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 19);
                og.addColorStop(0, 'rgba(220,252,255,0.8)');
                og.addColorStop(0.34, 'rgba(85,215,255,0.4)');
                og.addColorStop(1, 'rgba(60,140,255,0)');
                ctx.fillStyle = og;
                ctx.beginPath(); ctx.arc(p.x, p.y, 19, 0, TAU); ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, TAU); ctx.fill();
            } else {
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(Math.atan2(p.vy, p.vx) + S.time * 11);
                ctx.strokeStyle = 'rgba(255,140,205,0.35)';
                ctx.lineWidth = 6;
                ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(-6, 0); ctx.stroke();
                var kg = ctx.createRadialGradient(0, 0, 0, 0, 0, 18);
                kg.addColorStop(0, 'rgba(255,235,250,0.85)');
                kg.addColorStop(0.36, 'rgba(255,135,205,0.4)');
                kg.addColorStop(1, 'rgba(255,90,180,0)');
                ctx.fillStyle = kg;
                ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fill();
                ctx.fillStyle = '#fff4fb';
                ctx.beginPath();
                ctx.moveTo(13, 0); ctx.lineTo(2.6, 2.7); ctx.lineTo(0, 13); ctx.lineTo(-2.6, 2.7);
                ctx.lineTo(-11, 0); ctx.lineTo(-2.6, -2.7); ctx.lineTo(0, -13); ctx.lineTo(2.6, -2.7);
                ctx.closePath(); ctx.fill();
                ctx.strokeStyle = '#ff9bd4'; ctx.lineWidth = 1.1; ctx.stroke();
                ctx.restore();
            }
        }
        ctx.restore();
    }

    function drawOrbit(pl) {
        var lvl = S.weapons.orbit || 0;
        if (!lvl) return;
        var st = orbitStats(lvl);
        var base = S.time * st.speed;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(150,130,255,0.15)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([6, 11]);
        ctx.beginPath(); ctx.arc(pl.x, pl.y, st.radius, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        for (var i = 0; i < st.count; i++) {
            var a = base + i * TAU / st.count;
            for (var k = 0; k < 3; k++) {
                var aa = a - k * 0.16;
                var hx = pl.x + Math.cos(aa) * st.radius;
                var hy = pl.y + Math.sin(aa) * st.radius;
                ctx.fillStyle = 'rgba(175,155,255,' + (k === 0 ? 0.16 : k === 1 ? 0.07 : 0.03) + ')';
                ctx.beginPath(); ctx.arc(hx, hy, 14 - k * 3, 0, TAU); ctx.fill();
            }
            var bx = pl.x + Math.cos(a) * st.radius;
            var by = pl.y + Math.sin(a) * st.radius;
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(a + Math.PI / 2);
            var pg = ctx.createRadialGradient(0, 0, 0, 0, 0, 22);
            pg.addColorStop(0, 'rgba(225,215,255,0.52)');
            pg.addColorStop(0.5, 'rgba(150,125,255,0.22)');
            pg.addColorStop(1, 'rgba(100,80,220,0)');
            ctx.fillStyle = pg;
            ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.fill();
            var bl = ctx.createLinearGradient(0, -16, 0, 13);
            bl.addColorStop(0, '#ffffff');
            bl.addColorStop(0.45, '#cfc0ff');
            bl.addColorStop(1, '#6e56dc');
            ctx.fillStyle = bl;
            ctx.beginPath();
            ctx.moveTo(0, -16);
            ctx.bezierCurveTo(8.5, -8, 8.5, 4, 0, 12);
            ctx.bezierCurveTo(3, 4, 2, -5, -6, -12);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(245,240,255,0.85)'; ctx.lineWidth = 1.3; ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    function drawPlayer(pl) {
        var t = S.time;
        var fx = pl.face.x, fy = pl.face.y;
        var ang = Math.atan2(fy, fx);
        var bob = Math.sin(t * 4.5) * 1.1;
        ctx.save();
        ctx.translate(pl.x, pl.y + 12);
        ctx.scale(1, 0.52);
        ctx.rotate(t * 0.75);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(110,225,255,0.30)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(0, 0, 25, 0, TAU); ctx.stroke();
        ctx.setLineDash([5, 8]);
        ctx.strokeStyle = 'rgba(170,150,255,0.42)';
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        for (var ri = 0; ri < 4; ri++) {
            var ra = ri * TAU / 4 + t * 0.5;
            ctx.fillStyle = 'rgba(160,240,255,0.55)';
            ctx.beginPath(); ctx.arc(Math.cos(ra) * 25, Math.sin(ra) * 25, 1.8, 0, TAU); ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = 'rgba(0,0,8,0.42)';
        ctx.beginPath(); ctx.ellipse(pl.x, pl.y + 11, 16, 7, 0, 0, TAU); ctx.fill();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var pg = ctx.createRadialGradient(pl.x, pl.y, 4, pl.x, pl.y, 36);
        pg.addColorStop(0, 'rgba(120,225,255,0.20)');
        pg.addColorStop(1, 'rgba(80,130,255,0)');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(pl.x, pl.y, 36, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(pl.x, pl.y + bob);
        ctx.rotate(ang);
        var sway = Math.sin(t * 6) * 3;
        var cloak = ctx.createLinearGradient(-26, 0, 10, 0);
        cloak.addColorStop(0, '#131c45');
        cloak.addColorStop(0.55, '#26346d');
        cloak.addColorStop(1, '#3f5aa8');
        ctx.fillStyle = cloak;
        ctx.beginPath();
        ctx.moveTo(3, -14);
        ctx.bezierCurveTo(-7, -19, -18, -11 + sway, -28, sway);
        ctx.bezierCurveTo(-20, 13 + sway, -8, 17, 3, 14);
        ctx.quadraticCurveTo(9, 0, 3, -14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(125,180,255,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,214,130,0.45)'; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-18, -7 + sway * 0.5); ctx.quadraticCurveTo(-23, sway, -17, 8 + sway * 0.5); ctx.stroke();
        var body = ctx.createRadialGradient(-2, -4, 2, 0, 0, 14);
        body.addColorStop(0, pl.hitFlash > 0 ? '#ffd8e1' : '#bff2ff');
        body.addColorStop(0.45, pl.hitFlash > 0 ? '#ff90a8' : '#4f7fd8');
        body.addColorStop(1, '#1c2a5c');
        ctx.fillStyle = body;
        ctx.beginPath(); ctx.arc(0, 0, 13.5, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(185,235,255,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath(); ctx.arc(-1, -11, 2.1, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(-1, 11, 2.1, 0, TAU); ctx.fill();
        var hood = ctx.createRadialGradient(2, -2, 1, 4, 0, 9.5);
        hood.addColorStop(0, '#aef1ff');
        hood.addColorStop(0.55, '#2e4c99');
        hood.addColorStop(1, '#111b3d');
        ctx.fillStyle = hood;
        ctx.beginPath(); ctx.arc(2, 0, 8.8, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(190,240,255,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#070b19';
        ctx.beginPath(); ctx.ellipse(5, 0, 4.2, 5.2, 0, 0, TAU); ctx.fill();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#9ff4ff';
        ctx.beginPath(); ctx.arc(6.3, -2.1, 1.15, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(6.3, 2.1, 1.15, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.restore();
        var sx = -fy, sy = fx;
        var handX = pl.x + fx * 4 + sx * 9;
        var handY = pl.y + bob + fy * 4 + sy * 9;
        var tipX = pl.x + fx * 22 + sx * 13;
        var tipY = pl.y + bob + fy * 22 + sy * 13;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#5d4528'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(tipX, tipY); ctx.stroke();
        ctx.strokeStyle = '#d8b26a'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(tipX, tipY); ctx.stroke();
        var pulse = 0.72 + 0.28 * Math.sin(t * 5);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var orb = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 14);
        orb.addColorStop(0, 'rgba(255,255,255,' + (0.95 * pulse).toFixed(3) + ')');
        orb.addColorStop(0.3, 'rgba(130,235,255,' + (0.55 * pulse).toFixed(3) + ')');
        orb.addColorStop(1, 'rgba(80,140,255,0)');
        ctx.fillStyle = orb;
        ctx.beginPath(); ctx.arc(tipX, tipY, 14, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff8d6';
        ctx.beginPath(); ctx.arc(tipX, tipY, 3.2, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.lineCap = 'butt';
        if (pl.invuln > 0) {
            ctx.strokeStyle = 'rgba(190,240,255,' + (0.25 + 0.25 * Math.sin(t * 20)).toFixed(3) + ')';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(pl.x, pl.y, 24, 0, TAU); ctx.stroke();
        }
    }

    function drawParticles() {
        if (!S.particles.length) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < S.particles.length; i++) {
            var p = S.particles[i];
            if (p.life <= 0) continue;
            var lr = p.life / p.maxLife;
            if (p.kind === 'spark') {
                ctx.globalAlpha = Math.max(0, lr);
                ctx.strokeStyle = p.color;
                ctx.lineWidth = Math.max(1, p.size * (0.6 + lr));
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
                ctx.stroke();
            } else {
                ctx.globalAlpha = Math.min(1, lr * 1.2);
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (0.4 + lr * 0.8), 0, TAU); ctx.fill();
                ctx.globalAlpha = Math.max(0, lr * 0.22);
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (1.2 + lr * 1.8), 0, TAU); ctx.fill();
            }
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }

    function draw() {
        if (!ctx || !S) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        var pl = S.player;
        var shake = S.shake || 0;
        var sx = shake ? (Math.random() - 0.5) * shake : 0;
        var sy = shake ? (Math.random() - 0.5) * shake : 0;
        camX = pl.x - w / 2 + sx;
        camY = pl.y - h / 2 + sy;

        var bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0b1535');
        bg.addColorStop(0.5, '#070c20');
        bg.addColorStop(1, '#04060f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(-camX, -camY);
        drawGround();
        drawAmbient();
        drawPlayerLight(pl);
        if (S.weapons.aura) drawAura(pl);
        drawPickups();
        drawRings();
        drawEnemies();
        drawProjectiles();
        if (S.weapons.orbit) drawOrbit(pl);
        drawPlayer(pl);
        drawParticles();
        ctx.restore();

        var grade = ctx.createLinearGradient(0, 0, w, h);
        grade.addColorStop(0, 'rgba(60,120,255,0.055)');
        grade.addColorStop(0.48, 'rgba(0,0,0,0)');
        grade.addColorStop(1, 'rgba(255,120,70,0.04)');
        ctx.fillStyle = grade;
        ctx.fillRect(0, 0, w, h);

        var vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.26, w / 2, h / 2, Math.max(w, h) * 0.72);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(0.65, 'rgba(1,3,12,0.28)');
        vg.addColorStop(1, 'rgba(1,3,12,0.74)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
        if (S.time > 240) {
            var dawn = clamp((S.time - 240) / 120, 0, 1);
            var dg = ctx.createLinearGradient(0, 0, 0, h);
            dg.addColorStop(0, 'rgba(255,170,120,' + (0.10 * dawn).toFixed(3) + ')');
            dg.addColorStop(0.55, 'rgba(255,130,90,' + (0.03 * dawn).toFixed(3) + ')');
            dg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = dg;
            ctx.fillRect(0, 0, w, h);
        }
        if (S.active && !S.over) {
            var frac = pl.hp / pl.maxHp;
            if (frac < 0.3 || pl.hitFlash > 0) {
                var pulse = frac < 0.3 ? 0.15 + 0.07 * Math.sin(S.time * 6) : 0;
                var hit = pl.hitFlash > 0 ? pl.hitFlash * 0.55 : 0;
                var rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
                rg.addColorStop(0, 'rgba(255,40,80,0)');
                rg.addColorStop(1, 'rgba(255,30,70,' + Math.max(pulse, hit).toFixed(3) + ')');
                ctx.fillStyle = rg;
                ctx.fillRect(0, 0, w, h);
            }
        }
        if (noisePattern) {
            ctx.save();
            ctx.globalAlpha = 0.55;
            ctx.fillStyle = noisePattern;
            ctx.fillRect(0, 0, w, h);
            ctx.restore();
        }
    }

    function frame(ts) {
        if (!running) return;
        if (!lastFrame) lastFrame = ts;
        var dt = Math.min(0.05, Math.max(0, (ts - lastFrame) / 1000));
        lastFrame = ts;
        if (S) {
            if (S.active && !S.paused && !S.choosing && !S.over) update(dt);
            draw();
            hudTimer += dt;
            if (hudTimer >= 0.06) {
                hudTimer = 0;
                updateHud();
            }
        }
        raf = requestAnimationFrame(frame);
    }

    function cleanup() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        clearTimeout(bannerTimeout);
        bannerTimeout = 0;
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onWindowBlur);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (canvas) {
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerup', onPointerEnd);
            canvas.removeEventListener('pointercancel', onPointerEnd);
        }
        keys = {};
        pointer = { id: null, active: false, ox: 0, oy: 0, dx: 0, dy: 0 };
        S = null;
        root = null;
        canvas = null;
        ctx = null;
        ui = {};
    }

    function open() {
        cleanup();
        if (typeof arcadeMpLeave === 'function' && typeof arcadeMp !== 'undefined' && arcadeMp.connected) arcadeMpLeave(true);
        if (window.Games3D) window.Games3D.stop();
        if (typeof dgDestroy === 'function') dgDestroy();
        if (typeof luckyCleanup === 'function') luckyCleanup();
        if (typeof landingCleanup === 'function') landingCleanup();
        if (typeof tranqCleanup === 'function') tranqCleanup();
        if (typeof soccerCleanup === 'function') soccerCleanup();
        if (typeof cityCleanup === 'function') cityCleanup();
        if (typeof currentGameId !== 'undefined') currentGameId = 29;
        if (typeof trackRecentGame === 'function') trackRecentGame(29);
        document.getElementById('modalGameTitle').textContent = 'Midnight Horde';
        injectStyles();
        var body = document.getElementById('modalGameBody');
        body.innerHTML = buildMarkup();
        root = document.getElementById('svRoot');
        canvas = document.getElementById('svCanvas');
        ctx = canvas ? canvas.getContext('2d') : null;
        buildTextures();
        cacheUi();
        bindUi();
        resize();
        if (window.ResizeObserver && root) {
            resizeObs = new ResizeObserver(resize);
            resizeObs.observe(root);
        }
        S = newState();
        running = true;
        lastFrame = 0;
        hudTimer = 0;
        raf = requestAnimationFrame(frame);
        showMenu();
        document.getElementById('gameModal').style.display = 'flex';
        document.body.classList.add('in-game');
    }

    global.openSurvivorsGame = open;
    global.survivorsCleanup = cleanup;
})(window);
