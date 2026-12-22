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
.sv-badge{display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border-radius:999px;background:rgba(8,14,32,.78);border:1px solid rgba(130,190,255,.28);color:#cfe8ff;font-size:10px;letter-spacing:.08em;white-space:nowrap;backdrop-filter:blur(4px)}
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
.sv-menu-card{width:min(580px,100%);text-align:center;margin:auto}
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
.sv-up{--uc:#7fe7ff;display:flex;flex-wrap:wrap;align-items:flex-start;gap:11px;padding:15px;border-radius:16px;border:1px solid color-mix(in srgb,var(--uc) 40%,transparent);background:linear-gradient(180deg,rgba(22,32,66,.92),rgba(9,14,32,.94));color:#eaf4ff;font:inherit;cursor:pointer;text-align:left;box-shadow:0 12px 34px rgba(0,0,0,.35);transition:transform .15s,border-color .15s,box-shadow .15s;animation:svCardIn .22s ease both}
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
            enemies: [], projectiles: [], pickups: [], particles: [],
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
            }
        } else {
            S.player.hp = Math.min(S.player.maxHp, S.player.hp + Math.ceil(S.player.maxHp * 0.4));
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
            boss: type === 'boss', wob: Math.random() * TAU, hitFlash: 0, orbitCd: 0, dead: false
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
            var sp = 30 + Math.random() * 120;
            var life = 0.22 + Math.random() * 0.3;
            S.particles.push({
                x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
                life: life, maxLife: life, size: 1.4 + Math.random() * 2.2, color: color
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
                spawnBurst(e.x, e.y, '#ff7a9c', 22);
                S.shake = Math.max(S.shake, 12);
            } else {
                dropPickup(e.x, e.y, 'xp', e.xp, false);
                if (Math.random() < 0.035) dropPickup(e.x, e.y, 'heart', 18, false);
                spawnBurst(e.x, e.y, e.color, 6);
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
        spawnBurst(pl.x, pl.y, '#ff7094', 8);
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
    }

    function drawGround() {
        var cell = 112;
        var x0 = Math.floor(camX / cell), x1 = Math.floor((camX + w) / cell);
        var y0 = Math.floor(camY / cell), y1 = Math.floor((camY + h) / cell);
        for (var gx = x0; gx <= x1; gx++) {
            for (var gy = y0; gy <= y1; gy++) {
                var wx = gx * cell, wy = gy * cell;
                if (((gx + gy) & 1) === 0) {
                    ctx.fillStyle = 'rgba(110,150,255,0.018)';
                    ctx.fillRect(wx, wy, cell, cell);
                }
                var hv = hash2(gx, gy);
                if (hv < 0.13) {
                    var px = wx + cell * (0.22 + hash2(gx + 17, gy + 5) * 0.56);
                    var py = wy + cell * (0.24 + hash2(gx + 3, gy + 29) * 0.52);
                    ctx.fillStyle = 'rgba(105,125,175,0.17)';
                    ctx.beginPath();
                    if (ctx.roundRect) ctx.roundRect(px - 6, py - 10, 12, 19, 5);
                    else ctx.rect(px - 6, py - 10, 12, 19);
                    ctx.fill();
                    ctx.fillStyle = 'rgba(160,190,255,0.16)';
                    ctx.fillRect(px - 1, py - 6, 2, 8);
                    ctx.fillRect(px - 4, py - 3, 8, 2);
                } else if (hv < 0.27) {
                    var gx2 = wx + cell * (0.2 + hash2(gx + 41, gy + 8) * 0.6);
                    var gy2 = wy + cell * (0.25 + hash2(gx + 9, gy + 44) * 0.55);
                    ctx.strokeStyle = 'rgba(90,150,160,0.16)';
                    ctx.lineWidth = 1.4;
                    ctx.beginPath();
                    ctx.moveTo(gx2, gy2); ctx.lineTo(gx2 - 3, gy2 - 4);
                    ctx.moveTo(gx2, gy2); ctx.lineTo(gx2 + 2, gy2 - 5);
                    ctx.moveTo(gx2 + 4, gy2 + 1); ctx.lineTo(gx2 + 3, gy2 - 3);
                    ctx.stroke();
                } else if (hv < 0.305) {
                    var mx = wx + cell * (0.15 + hash2(gx + 52, gy + 11) * 0.7);
                    var my = wy + cell * (0.15 + hash2(gx + 7, gy + 62) * 0.7);
                    ctx.fillStyle = 'rgba(95,200,255,0.28)';
                    ctx.beginPath(); ctx.arc(mx, my, 2, 0, TAU); ctx.fill();
                    ctx.fillStyle = 'rgba(95,200,255,0.08)';
                    ctx.beginPath(); ctx.arc(mx, my, 7, 0, TAU); ctx.fill();
                }
            }
        }
    }

    function drawHeartShape(x, y, s, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.moveTo(0, s * 0.9);
        ctx.bezierCurveTo(-s * 1.8, -s * 0.2, -s * 0.8, -s * 1.3, 0, -s * 0.45);
        ctx.bezierCurveTo(s * 0.8, -s * 1.3, s * 1.8, -s * 0.2, 0, s * 0.9);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,235,240,0.75)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
    }

    function drawPickups() {
        for (var i = 0; i < S.pickups.length; i++) {
            var g = S.pickups[i];
            if (g.dead) continue;
            if (g.x < camX - 30 || g.x > camX + w + 30 || g.y < camY - 30 || g.y > camY + h + 30) continue;
            var bob = Math.sin(S.time * 4 + g.wob) * 2;
            if (g.kind === 'heart') {
                drawHeartShape(g.x, g.y + bob, g.big ? 10 : 7, '#ff6b8a');
                continue;
            }
            var s = g.big ? 8 : 4.5;
            var x = g.x, y = g.y + bob;
            ctx.fillStyle = g.big ? 'rgba(255,203,112,0.18)' : 'rgba(95,225,255,0.16)';
            ctx.beginPath(); ctx.arc(x, y, s * 2.1, 0, TAU); ctx.fill();
            ctx.beginPath();
            ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y);
            ctx.closePath();
            ctx.fillStyle = g.big ? '#ffc66b' : '#5fe6ff';
            ctx.fill();
            ctx.strokeStyle = 'rgba(230,252,255,0.85)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }

    function drawAura(pl) {
        var lvl = S.weapons.aura || 0;
        if (!lvl) return;
        var st = auraStats(lvl);
        var pulse = S.auraPulse || 0;
        var grad = ctx.createRadialGradient(pl.x, pl.y, st.radius * 0.35, pl.x, pl.y, st.radius);
        grad.addColorStop(0, 'rgba(255,209,102,0)');
        grad.addColorStop(0.72, 'rgba(255,209,102,' + (0.07 + pulse * 0.10).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(255,180,70,' + (0.02 + pulse * 0.08).toFixed(3) + ')');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, st.radius, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,214,120,' + (0.18 + pulse * 0.32).toFixed(3) + ')';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }

    function drawEnemies() {
        var t = S.time;
        for (var i = 0; i < S.enemies.length; i++) {
            var e = S.enemies[i];
            if (e.dead) continue;
            if (e.x < camX - 70 || e.x > camX + w + 70 || e.y < camY - 70 || e.y > camY + h + 70) continue;
            var bob = Math.sin(t * (e.type === 'bat' ? 10 : 3) + e.wob);
            var flashing = e.hitFlash > 0;
            ctx.save();
            if (e.type === 'bat') {
                ctx.translate(e.x, e.y);
                var flap = Math.sin(t * 14 + e.wob);
                ctx.fillStyle = flashing ? '#ffffff' : e.color;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(-e.r * 2.1, -e.r * 0.5 + flap * e.r * 0.5);
                ctx.lineTo(-e.r, e.r * 0.6);
                ctx.closePath(); ctx.fill();
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(e.r * 2.1, -e.r * 0.5 + flap * e.r * 0.5);
                ctx.lineTo(e.r, e.r * 0.6);
                ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(5,8,20,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
                ctx.fillStyle = e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.3, -e.r * 0.1, 1.5, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.3, -e.r * 0.1, 1.5, 0, TAU); ctx.fill();
            } else if (e.type === 'brute') {
                ctx.translate(e.x, e.y + bob * 0.8);
                ctx.fillStyle = flashing ? '#ffffff' : e.color;
                ctx.beginPath();
                ctx.moveTo(-e.r * 0.75, -e.r * 0.55); ctx.lineTo(-e.r, -e.r * 1.35); ctx.lineTo(-e.r * 0.2, -e.r * 0.85);
                ctx.closePath(); ctx.fill();
                ctx.beginPath();
                ctx.moveTo(e.r * 0.75, -e.r * 0.55); ctx.lineTo(e.r, -e.r * 1.35); ctx.lineTo(e.r * 0.2, -e.r * 0.85);
                ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(5,8,20,0.55)'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = flashing ? '#5a2c20' : e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.34, -e.r * 0.12, 2.4, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.34, -e.r * 0.12, 2.4, 0, TAU); ctx.fill();
            } else if (e.type === 'boss') {
                ctx.translate(e.x, e.y + bob * 0.5);
                ctx.strokeStyle = 'rgba(255,80,120,0.28)';
                ctx.lineWidth = 3;
                ctx.beginPath(); ctx.arc(0, 0, e.r + 10 + Math.sin(t * 4) * 3, 0, TAU); ctx.stroke();
                ctx.fillStyle = flashing ? '#ffffff' : '#7b1734';
                for (var si = 0; si < 8; si++) {
                    var sa = t * 0.5 + si * TAU / 8;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(sa) * (e.r - 2), Math.sin(sa) * (e.r - 2));
                    ctx.lineTo(Math.cos(sa - 0.16) * (e.r + 10), Math.sin(sa - 0.16) * (e.r + 10));
                    ctx.lineTo(Math.cos(sa + 0.16) * (e.r + 10), Math.sin(sa + 0.16) * (e.r + 10));
                    ctx.closePath(); ctx.fill();
                }
                var bg = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.35, 4, 0, 0, e.r);
                bg.addColorStop(0, flashing ? '#ffffff' : '#ff6b8f');
                bg.addColorStop(1, flashing ? '#ffffff' : e.color);
                ctx.fillStyle = bg;
                ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(30,4,15,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
                ctx.fillStyle = flashing ? '#7a1830' : e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.32, -e.r * 0.12, 4, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.32, -e.r * 0.12, 4, 0, TAU); ctx.fill();
            } else {
                ctx.translate(e.x, e.y + bob * 1.2);
                ctx.fillStyle = flashing ? '#ffffff' : e.color;
                ctx.beginPath(); ctx.arc(0, 0, e.r + bob * 0.8, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(5,8,20,0.55)'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = e.eye;
                ctx.beginPath(); ctx.arc(-e.r * 0.34, -e.r * 0.12, 2, 0, TAU); ctx.fill();
                ctx.beginPath(); ctx.arc(e.r * 0.34, -e.r * 0.12, 2, 0, TAU); ctx.fill();
            }
            ctx.restore();
            if (e.boss) {
                var pct = clamp(e.hp / e.maxHp, 0, 1);
                var bw = 68, bh = 6;
                var by = e.y - e.r - 17;
                ctx.fillStyle = 'rgba(5,8,20,0.78)';
                ctx.fillRect(e.x - bw / 2, by, bw, bh);
                ctx.fillStyle = '#ff4f7b';
                ctx.fillRect(e.x - bw / 2 + 1, by + 1, (bw - 2) * pct, bh - 2);
                ctx.strokeStyle = 'rgba(255,255,255,0.3)';
                ctx.lineWidth = 1;
                ctx.strokeRect(e.x - bw / 2, by, bw, bh);
            }
        }
    }

    function drawProjectiles() {
        for (var i = 0; i < S.projectiles.length; i++) {
            var p = S.projectiles[i];
            if (p.dead) continue;
            if (p.type === 'bolt') {
                ctx.strokeStyle = 'rgba(127,231,255,0.45)';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
                ctx.fillStyle = '#d8fbff';
                ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
                ctx.strokeStyle = '#4fd7ff'; ctx.lineWidth = 1.5; ctx.stroke();
            } else {
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(Math.atan2(p.vy, p.vx));
                ctx.fillStyle = '#ffc4e1';
                ctx.beginPath();
                ctx.moveTo(10, 0); ctx.lineTo(0, -5); ctx.lineTo(-8, 0); ctx.lineTo(0, 5);
                ctx.closePath(); ctx.fill();
                ctx.strokeStyle = '#fff0f8'; ctx.lineWidth = 1.2; ctx.stroke();
                ctx.restore();
            }
        }
    }

    function drawOrbit(pl) {
        var lvl = S.weapons.orbit || 0;
        if (!lvl) return;
        var st = orbitStats(lvl);
        var base = S.time * st.speed;
        for (var i = 0; i < st.count; i++) {
            var a = base + i * TAU / st.count;
            var bx = pl.x + Math.cos(a) * st.radius;
            var by = pl.y + Math.sin(a) * st.radius;
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(a + Math.PI / 2);
            ctx.fillStyle = 'rgba(170,150,255,0.20)';
            ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
            ctx.fillStyle = '#e8e0ff';
            ctx.beginPath();
            ctx.moveTo(0, -12); ctx.lineTo(6, 3); ctx.lineTo(0, 8); ctx.lineTo(-6, 3);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(120,95,230,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
            ctx.restore();
        }
    }

    function drawPlayer(pl) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.ellipse(pl.x, pl.y + 10, 15, 7, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = pl.invuln > 0 ? 'rgba(255,255,255,0.55)' : 'rgba(105,231,255,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pl.x, pl.y, 20 + Math.sin(S.time * 4) * 1.5, 0, TAU); ctx.stroke();
        ctx.fillStyle = pl.hitFlash > 0 ? '#ff8ca0' : '#dff7ff';
        ctx.beginPath(); ctx.arc(pl.x, pl.y, 13, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(55,105,170,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#263869';
        ctx.beginPath(); ctx.arc(pl.x, pl.y, 8, 0, TAU); ctx.fill();
        var fx = pl.face.x, fy = pl.face.y;
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pl.x + fx * 8, pl.y + fy * 8);
        ctx.lineTo(pl.x + fx * 20, pl.y + fy * 20);
        ctx.stroke();
        ctx.fillStyle = '#fff3bf';
        ctx.beginPath(); ctx.arc(pl.x + fx * 21, pl.y + fy * 21, 3, 0, TAU); ctx.fill();
        ctx.lineCap = 'butt';
    }

    function drawParticles() {
        for (var i = 0; i < S.particles.length; i++) {
            var p = S.particles[i];
            if (p.life <= 0) continue;
            ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.5 + p.life / p.maxLife * 0.5), 0, TAU);
            ctx.fill();
        }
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
        drawPickups();
        if (S.weapons.aura) drawAura(pl);
        drawEnemies();
        drawProjectiles();
        if (S.weapons.orbit) drawOrbit(pl);
        drawPlayer(pl);
        drawParticles();
        ctx.restore();

        var vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, 'rgba(1,3,12,0.68)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
        if (S.active && !S.over) {
            var frac = pl.hp / pl.maxHp;
            if (frac < 0.3) {
                var pulse = 0.16 + 0.08 * Math.sin(S.time * 6);
                var rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
                rg.addColorStop(0, 'rgba(255,40,80,0)');
                rg.addColorStop(1, 'rgba(255,30,70,' + pulse.toFixed(3) + ')');
                ctx.fillStyle = rg;
                ctx.fillRect(0, 0, w, h);
            }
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
