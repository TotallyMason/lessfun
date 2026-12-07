/* LessFun — Laptop Builder · a MacBook open on the desk, showing the internals with swappable parts */
(function () {
    'use strict';

    var FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif';
    var TAU = Math.PI * 2;

    var canvas = null, ctx = null, stage = null, resizeObs = null;
    var raf = 0, running = false, lastFrame = 0;
    var W = 1200, H = 720, DPR = 1;
    var t = 0;

    // component slots - each holds an index into its category array
    var comps = {
        cpu: 0,
        ram: 0,      // shows which RAM is visible when clicked
        mobo: 0,
        ssd: 0,
        battery: 0,
        fan: 0
    };
    var maxPerCat = 100;
    var hoverSlot = null; // 'cpu'|'ram'|'mobo'|'ssd'|'battery'|'fan'

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function lerp(a, b, s) { return a + (b - a) * s; }

    function rr(c, x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        c.beginPath();
        if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r);
        c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r);
        c.arcTo(x, y, x + w, y, r);
        c.closePath();
    }

    /* ------------------------- layout ------------------------- */

    function resize() {
        if (!stage || !canvas) return;
        var rect = stage.getBoundingClientRect();
        W = Math.max(340, Math.round(rect.width));
        H = Math.max(260, Math.round(rect.height));
        DPR = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(2, Math.round(W * DPR));
        canvas.height = Math.max(2, Math.round(H * DPR));
    }

    function laptopGeom() {
        var lw = Math.min(W * 0.58, 700);
        var lidH = lw * 0.64;
        var lidX = (W - lw) / 2, lidY = H * 0.13;
        var hingeY = lidY + lidH;
        var deckH = clamp(lw * 0.15, 34, 96);
        var deckTopW = lw * 0.99, deckBotW = lw * 1.14;
        var deckY = hingeY + 2, deckBotY = deckY + deckH;
        return {
            lw: lw, lidH: lidH, lidX: lidX, lidY: lidY,
            hingeY: hingeY, deckH: deckH, deckY: deckY, deckBotY: deckBotY,
            deckTopW: deckTopW, deckBotW: deckBotW,
            sx: lidX + lw * 0.1, sy: lidY + lw * 0.1,
            sw: lw * 0.8, sh: lidH * 0.78
        };
    }

    /* ------------------------- component names ------------------------- */

    var cpuNames = [
        'M2', 'M2 Pro', 'M2 Max', 'M2 Ultra', 'M3', 'M3 Pro', 'M3 Max', 'M3 Ultra',
        'A16 Bionic', 'A18 Bionic', 'A19 Bionic', 'Intel Core i3', 'Intel Core i5',
        'Intel Core i7', 'Intel Core i9', 'Ryzen 5 5600U', 'Ryzen 7 5800U',
        'Ryzen 5 6600U', 'Ryzen 7 6800U', 'Ryzen 7 7840U', 'Ryzen 9 7940HS',
        'Apple Silicon G2', 'Apple Silicon G3', 'Apple Silicon G4', 'Apple Silicon G5',
        'Apple Silicon G6', 'Apple Silicon G7', 'Apple Silicon G8', 'Apple Silicon G9',
        'Apple Silicon G10', 'Intel P-core E-cores', 'Apple M4', 'M4 Pro', 'M4 Max',
        'M4 Ultra', 'M5', 'M5 Pro', 'M5 Max', 'M5 Ultra', 'Apple R-Series',
        'Custom ASIC 100', 'Custom ASIC 200', 'Custom ASIC 300', 'Custom ASIC 400',
        'Custom ASIC 500', 'Custom ASIC 600', 'Custom ASIC 700', 'Custom ASIC 800',
        'Custom ASIC 900', 'Custom ASIC 1000', 'Quantum Core', 'NeuroCore',
        'BioProcessor', 'HapticCore'
    ];

    var ramNames = [
        '8GB DDR3', '16GB DDR3', '32GB DDR4', '64GB DDR4', '128GB LPDDR4',
        '16GB LPDDR5', '32GB LPDDR5', '64GB LPDDR5', '128GB LPDDR5', '256GB LPDDR5',
        '8GB DDR5', '16GB DDR5', '32GB DDR5', '64GB DDR5', '128GB DDR5',
        '8GB LPDDR5X', '16GB LPDDR5X', '32GB LPDDR5X', '64GB LPDDR5X',
        '8GB UFS', '16GB UFS', '32GB UFS', '64GB UFS', '128GB UFS',
        '4GB HBM2', '8GB HBM2', '16GB HBM2', '32GB HBM2',
        '8GB HBM3', '16GB HBM3', '32GB HBM3', '64GB HBM3',
        '8GB GDDR6', '16GB GDDR6', '32GB GDDR6', '64GB GDDR6', '128GB GDDR6',
        '64GB MRAM', '128GB MRAM', '256GB MRAM', '512GB MRAM',
        '8GB Optane', '16GB Optane', '32GB Optane', '64GB Optane',
        '8GB CXL', '16GB CXL', '32GB CXL', '64GB CXL',
        'QuantumRAM', 'NeuroRAM', 'BioRAM', 'HapticRAM'
    ];

    var moboNames = [
        'MacBook Air Logic Board', 'MacBook Pro 13 Logic Board',
        'MacBook Pro 14 Logic Board', 'MacBook Pro 16 Logic Board',
        'MacBook Mini Logic Board', 'iPad Pro Logic Board', 'iPhone Logic Board',
        'Mac Studio Logic Board', 'Mac Pro Logic Board', 'Mac Pro Rack Logic Board',
        'Desktop Logic Board', 'Server Logic Board', 'Workstation Logic Board',
        'Gaming Logic Board', 'Mini PC Logic Board', 'Tablet Logic Board',
        'Hybrid Logic Board', 'Ultrabook Logic Board', 'Business Logic Board',
        'Creator Logic Board', 'Developer Logic Board', 'Scientific Logic Board',
        'Industrial Logic Board', 'Embedded Logic Board', 'IoT Logic Board',
        'Automotive Logic Board', 'Aerospace Logic Board', 'Medical Logic Board',
        'AI Accelerator Board', 'Data Center Board', 'GPU Server Board',
        'Quantum Computer Board', 'Neural Network Board', 'BioProcessor Board'
    ];

    var ssdNames = [
        '256GB PCIe NVMe', '512GB PCIe NVMe', '1TB PCIe NVMe', '2TB PCIe NVMe',
        '4TB PCIe NVMe', '1TB PCIe 4.0', '2TB PCIe 4.0', '4TB PCIe 4.0',
        '8TB PCIe 4.0', '1TB PCIe 5.0', '2TB PCIe 5.0', '4TB PCIe 5.0',
        '512GB USB 3.0', '1TB USB 3.0', '2TB USB 3.0',
        '256GB SATA III', '512GB SATA III', '1TB SATA III', '2TB SATA III',
        '2TB Optane', '4TB Optane', '8TB Optane',
        '1TB SDXC', '2TB SDXC', '4TB SDXC',
        '512GB microSD', '1TB microSD', '2TB microSD',
        'Cloud Storage', 'Hybrid SSD', 'Cache SSD',
        'FPGA Storage', 'ASIC Storage', 'Quantum Storage',
        'Neuromorphic Storage', 'Optical Storage', 'Tape Storage',
        'Holographic Storage', 'DNA Storage', 'Starship Storage',
        'Universal Storage', 'Interplanetary Storage', 'Time-Shifted Storage',
        'Infinite Storage', 'Quantum Entangled Storage', 'Multiverse Storage',
        'Pocket Dimension Storage'
    ];

    var batteryNames = [
        '42Wh Li-ion', '58Wh Li-ion', '70Wh Li-ion', '80Wh Li-ion',
        '95Wh Li-ion', '100Wh Li-ion', '108Wh Li-ion', '115Wh Li-ion',
        '42Wh Li-poly', '58Wh Li-poly', '70Wh Li-poly', '80Wh Li-poly',
        '95Wh Li-poly', '100Wh Li-poly', '108Wh Li-poly',
        '56Wh LiFePO4', '65Wh LiFePO4', '75Wh LiFePO4', '85Wh LiFePO4',
        'Solid-state 60Wh', 'Solid-state 70Wh', 'Solid-state 80Wh', 'Solid-state 90Wh',
        'Solar 50Wh', 'Solar 65Wh', 'Solar 80Wh',
        'Fuel Cell 100Wh', 'Fuel Cell 150Wh', 'Fuel Cell 200Wh',
        'Capacitor 30Wh', 'Capacitor 50Wh', 'Capacitor 80Wh',
        'Supercapacitor 100Wh', 'Supercapacitor 150Wh', 'Supercapacitor 200Wh',
        'Quantum Battery', 'Zero-Point Battery', 'Antimatter Cell',
        'Plasma Cell', 'Fusion Cell', 'Stellar Cell',
        'Infinite Battery', 'Self-Recharging', 'Wireless Charging',
        'Thermal Harvester', 'Kinetic Harvester', 'Solar Harvester',
        'RF Harvester', 'Piezoelectric', 'Magnetic Generator',
        'Hand Crank', 'Bicycle Dynamo', 'Turbine',
        'Geothermal', 'Hydroelectric', 'Nuclear'
    ];

    var fanNames = [
        'Single 40mm Fan', 'Single 50mm Fan', 'Single 60mm Fan',
        'Dual 40mm Fans', 'Dual 50mm Fans', 'Dual 60mm Fans',
        'Triple 40mm Fans', 'Triple 50mm Fans', 'Triple 60mm Fans',
        'Quad 40mm Fans', 'Quad 50mm Fans', 'Quad 60mm Fans',
        '50mm Fluid Dynamic Bearing', '50mm Magnetic Levitation',
        '60mm Vapor Chamber', '70mm Vapor Chamber', '80mm Vapor Chamber',
        '92mm Fan', '120mm Fan', '140mm Fan', '180mm Fan',
        '200mm Fan', '220mm Fan', '240mm Fan',
        'Blower Style', 'Axial Style', 'Centrifugal Style',
        'Impeller Style', 'Propeller Style', 'Turbine Style',
        'Liquid Cooling Radiator', 'Liquid Cooling Pump',
        'Peltier Cooler', 'Thermoelectric Cooler',
        'Active Heat Sink', 'Passive Heat Sink',
        'Ducted Fan', 'Shroud Fan', 'Turbulence Fan',
        'Subsonic Fan', 'Supersonic Fan', 'Variable Speed Fan',
        'PWM Controlled', 'Smart Curve', 'Adaptive',
        'Silent Mode', 'Turbo Mode', 'Eco Mode',
        'Custom Blade Profile', 'Optimized Laminar',
        'Gaming Cooling', 'Overclock Cooling', 'Server Cooling',
        'Industrial Grade', 'Aerospace Grade', 'Medical Grade',
        'Consumer Grade', 'Enthusiast', 'Professional'
    ];

    /* ------------------------- interior (MacBook guts) ------------------------- */

    function drawInterior(g, gm) {
        var cx = W / 2;
        var boardW = gm.sw * 0.88, boardH = gm.sh * 0.78;
        var bx = gm.sx + (gm.sw - boardW) / 2, by = gm.sy + (gm.sh - boardH) / 2 + 12;

        // Highlight hovered slot
        if (hoverSlot) {
            var hl = g.createRadialGradient(cx, H * 0.7, 30, cx, H * 0.7, 10);
            hl.addColorStop(0, 'rgba(160,180,255,0.3)');
            hl.addColorStop(1, 'rgba(160,180,255,0)');
            g.fillStyle = hl;
            g.fillRect(0, 0, W, H);
        }

        // Logic board outline (interactive when hovered)
        g.strokeStyle = '#23293a';
        g.lineWidth = boardW * 0.014;
        g.setLineDash([boardW * 0.008, boardW * 0.008]);
        g.beginPath();
        rr(g, bx - boardW * 0.02, by - boardH * 0.08, boardW, boardH, 4);
        g.stroke();
        g.setLineDash([]);

        // CPU heat spreader (top-center)
        var cpuW = boardW * 0.18, cpuH = boardW * 0.07;
        g.fillStyle = '#a0a8b8';
        rr(g, bx + boardW / 2 - cpuW / 2, by + boardH * 0.08, cpuW, cpuH, 3);
        g.fill();
        g.strokeStyle = '#5a6475';
        g.lineWidth = 0.6;
        g.stroke();

        // CPU name - shows current selection
        g.fillStyle = '#646c7d';
        g.font = '500 ' + boardW * 0.022 + 'px ' + FONT;
        g.textAlign = 'center';
        g.fillText(cpuNames[comps.cpu % maxPerCat], bx + boardW / 2, by + boardH * 0.08 + 1.8);

        // RAM slots - show the selected RAM name
        var ramH = boardH * 0.06, ramW = boardW * 0.14, ramY = by + boardH * 0.18 + 8;
        for (var ri = 0; ri < 8; ri++) {
            var rx = bx + boardW * 0.07 + ri * (boardW * 0.1);
            g.fillStyle = '#4a5365';
            rr(g, rx, ramY, ramW, ramH, 2);
            g.fill();
        }
        if (hoverSlot === 'ram') {
            g.fillStyle = 'rgba(160,180,255,0.3)';
            rr(g, bx + boardW * 0.07 + comps.ram % 8 * (boardW * 0.1), ramY, ramW, ramH, 2);
            g.fill();
        }
        g.fillStyle = '#646c7d';
        g.font = '400 ' + ramW * 0.018 + 'px ' + FONT;
        g.textAlign = 'center';
        g.fillText(ramNames[comps.ram % maxPerCat], bx + boardW / 2, by + boardH * 0.18 + 20);

        // GPU die
        var gpuW = boardW * 0.22, gpuH = boardW * 0.055, gpuX = bx + boardW * 0.42;
        g.fillStyle = '#343d4f';
        rr(g, gpuX, by + boardH * 0.36, gpuW, gpuH, 2.5);
        g.fill();
        g.fillStyle = '#5a6475';
        g.font = '500 ' + boardW * 0.018 + 'px ' + FONT;
        g.fillText('GPU', gpuX + gpuW / 2, by + boardH * 0.36 + 3);

        // SSD (NVMe)
        var ssW = boardW * 0.09, ssH = boardW * 0.022, ssX = bx + boardW * 0.68;
        g.fillStyle = '#1e2431';
        g.fillRect(ssX, by + boardH * 0.62, ssW, ssH);
        g.strokeStyle = '#3a4458';
        g.strokeRect(ssX, by + boardH * 0.62, ssW, ssH);
        g.fillStyle = '#646c7d';
        g.font = '400 ' + ssW * 0.018 + 'px ' + FONT;
        g.textAlign = 'center';
        g.fillText(ssdNames[comps.ssd % maxPerCat], ssX + ssW / 2, by + boardH * 0.62 + ssH + 2);

        // Battery pack (center-bottom)
        var batW = boardW * 0.64, batH = boardH * 0.12, batX = bx + boardW * 0.18;
        g.fillStyle = '#151b25';
        rr(g, batX, by + boardH * 0.74 - 2, batW, batH, 5);
        g.fill();
        g.strokeStyle = '#252d2e';
        g.lineWidth = 1.2;
        g.stroke();

        // Battery cells
        for (var bi = 0; bi < 3; bi++) {
            g.fillStyle = '#1e2634';
            rr(g, batX + batW * 0.06 + bi * (batW * 0.28), by + boardH * 0.76, batW * 0.26, batH * 0.46, 2);
            g.fill();
        }
        g.fillStyle = '#646c7d';
        g.font = '400 ' + batW * 0.014 + 'px ' + FONT;
        g.textAlign = 'center';
        g.fillText(batteryNames[comps.battery % maxPerCat], batX + batW / 2, by + boardH * 0.74 + 8);

        // Fan (top-right corner)
        var fanX = bx + boardW * 0.78, fanY = by + boardH * 0.12;
        g.fillStyle = '#1c222d';
        g.beginPath();
        g.arc(fanX, fanY, boardW * 0.032, 0, TAU);
        g.fill();
        g.strokeStyle = '#2d3645';
        g.beginPath();
        g.arc(fanX, fanY, boardW * 0.032, 0, TAU);
        g.stroke();

        // Fan blades spinning - speed based on fan selection
        var bladeAng = t * (1.5 + comps.fan * 0.03);
        for (var bi = 0; bi < 3; bi++) {
            g.strokeStyle = '#424c5d';
            g.lineWidth = boardW * 0.006;
            g.beginPath();
            var a1 = bladeAng + bi * TAU / 3;
            g.moveTo(fanX, fanY);
            g.lineTo(fanX + Math.cos(a1) * boardW * 0.032, fanY + Math.sin(a1) * boardW * 0.032);
            g.stroke();
        }
        g.fillStyle = '#646c7d';
        g.font = '400 ' + boardW * 0.016 + 'px ' + FONT;
        g.textAlign = 'center';
        g.fillText(fanNames[comps.fan % maxPerCat], fanX, fanY + boardW * 0.04);

        // Thermal pads (between CPU and heat sink mockup)
        g.fillStyle = '#3a4458';
        rr(g, bx + boardW / 2 - cpuW / 2 - 2, by + boardH * 0.18, cpuW, 4, 1);
        g.fill();

        // Wi-Fi / Bluetooth antenna
        g.fillStyle = '#5a6475';
        rr(g, bx, by + boardH * 0.88, boardW * 0.15, boardH * 0.04, 1.5);
        g.fill();
    }

    /* ------------------------- external MacBook shell ------------------------- */

    function drawLaptop(g) {
        var gm = laptopGeom();
        var cx = W / 2;
        // floor shadow
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.beginPath();
        g.ellipse(cx, gm.deckBotY + 10, (gm.deckBotW - gm.deckTopW) / 2 * 0.55, 13, 0, 0, TAU);
        g.fill();
        // keyboard deck (trapezoid)
        var deckTopL = cx - gm.deckTopW / 2, deckTopR = cx + gm.deckTopW / 2;
        var deckBotL = cx - gm.deckBotW / 2, deckBotR = cx + gm.deckBotW / 2;
        var dg = g.createLinearGradient(0, gm.deckY, 0, gm.deckBotY);
        dg.addColorStop(0, '#cdd2dc');
        dg.addColorStop(0.6, '#a7adb8');
        dg.addColorStop(1, '#878d99');
        g.beginPath();
        g.moveTo(deckTopL, gm.deckY);
        g.lineTo(deckTopR, gm.deckY);
        g.lineTo(deckBotR, gm.deckBotY);
        g.lineTo(deckBotL, gm.deckBotY);
        g.closePath();
        g.fillStyle = dg;
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,.3)';
        g.lineWidth = 1;
        g.stroke();
        // front lip
        g.fillStyle = '#6f757f';
        rr(g, deckBotL, gm.deckBotY - 4, gm.deckBotW, 7, 3);
        g.fill();
        // keyboard well
        var kw = gm.deckTopW * 0.74, kh = gm.deckH * 0.5;
        var kx = cx - kw / 2, ky = gm.deckY + gm.deckH * 0.1;
        g.fillStyle = '#262a32';
        rr(g, kx, ky, kw, kh, 5);
        g.fill();
        // keys
        var rows = 5, cols = 14;
        for (var r = 0; r < rows; r++) {
            var shrink = 1 - (rows - 1 - r) * 0.045;
            var rh = (kh / rows) * 0.72 * shrink;
            var ry = ky + (r + 0.5) * (kh / rows) - rh / 2;
            for (var c = 0; c < cols; c++) {
                var kwd = (kw / cols) * 0.84 * shrink;
                var kxx = kx + (c + 0.5) * (kw / cols) - kwd / 2;
                g.fillStyle = r === 0 ? '#454b58' : '#3a404c';
                rr(g, kxx, ry, kwd, rh, 1.5);
                g.fill();
            }
        }
        // trackpad
        var tw = kw * 0.32, th = gm.deckH * 0.26;
        g.fillStyle = '#b6bbc6';
        rr(g, cx - tw / 2, gm.deckBotY - th - gm.deckH * 0.08, tw, th, 4);
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,.18)';
        g.stroke();
        // screen light cast onto deck
        g.fillStyle = 'rgba(160,180,255,0.08)';
        var castL = deckTopL, castW = deckTopR - deckTopL;
        g.fillRect(castL, gm.lidY + gm.lidH * 0.05, castW, gm.lidH * 0.2);
        // hinge
        g.fillStyle = '#5d636e';
        rr(g, gm.lidX + 4, gm.hingeY - 3, gm.lw - 8, 6, 3);
        g.fill();
        // lid (aluminum)
        var lg = g.createLinearGradient(gm.lidX, 0, gm.lidX + gm.lw, 0);
        lg.addColorStop(0, '#d9dde5');
        lg.addColorStop(0.5, '#b3b9c4');
        lg.addColorStop(1, '#8d939f');
        rr(g, gm.lidX, gm.lidY, gm.lw, gm.lidH, gm.lw * 0.028);
        g.fillStyle = lg;
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,.4)';
        g.lineWidth = 1.5;
        g.stroke();
        // screen bezel (black)
        g.fillStyle = '#04060a';
        rr(g, gm.lidX + gm.lw * 0.1, gm.lidY + gm.lidH * 0.08, gm.sw, gm.sh, gm.sw * 0.02);
        g.fill();
        // interior visible through the opened screen
        drawInterior(g, gm);
    }

    /* ------------------------- render ------------------------- */

    function render() {
        if (!ctx) return;
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        // desk
        var bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#181b24');
        bg.addColorStop(1, '#090b10');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        var vig = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.2, W / 2, H * 0.5, H * 0.95);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(0,0,0,.55)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);
        drawLaptop(ctx);
        // UI overlay - click to cycle component
        if (!hoverSlot) {
            var bx = W * 0.88, by = 360;
            ctx.fillStyle = 'rgba(160,180,255,0.8)';
            ctx.fillRect(bx, by - 30, 80, 160);
            ctx.fillStyle = '#04070b';
            rr(ctx, bx, by - 30, 80, 160, 8);
            ctx.fill();
            ctx.strokeStyle = 'rgba(150,170,255,0.5)';
            ctx.stroke();
        }
        ctx.fillStyle = '#eaf6ff';
        ctx.font = '500 12px ' + FONT;
        ctx.textAlign = 'left';
        var cy = hoverSlot ? 420 : 360;
        ctx.fillText('CURRENT:', bx + 12, cy);
        var labels = ['CPU', 'RAM', 'Mobo', 'SSD', 'Batt', 'Fan'];
        var sel = [comps.cpu, comps.ram, comps.mobo, comps.ssd, comps.battery, comps.fan];
        ctx.font = '600 11px ' + FONT;
        for (var i = 0; i < 6; i++) {
            var arr = [cpuNames, ramNames, moboNames, ssdNames, batteryNames, fanNames][i];
            ctx.fillStyle = '#b9ffcf';
            ctx.fillText(labels[i] + ': ' + arr[sel[i] % maxPerCat], bx + 12, cy + 18 + i * 22);
        }
    }

    /* ------------------------- loop ------------------------- */

    function frame(ts) {
        if (!running) return;
        raf = requestAnimationFrame(frame);
        if (!lastFrame) lastFrame = ts;
        var dt = Math.min(0.05, (ts - lastFrame) / 1000);
        lastFrame = ts;
        t += dt;
        render();
    }

    /* ------------------------- input ------------------------- */

    function handleMouse(e) {
        if (!ctx) return;
        var rect = canvas.getBoundingClientRect();
        var mx = (e.clientX - rect.left) / DPR;
        var my = (e.clientY - rect.top) / DPR;
        var bx = W * 0.88, by = 360;
        // check if click in sidebar
        if (mx > bx && my > by - 30 && my < by + 80) {
            // no component slot there, but we can click the interior parts
            var gm = laptopGeom();
            var boardW = gm.sw * 0.88, boardH = gm.sh * 0.78;
            var bxInt = gm.sx + (gm.sw - boardW) / 2, byInt = gm.sy + gm.sh - boardH - 10;
            // check proximity to each component
            if (Math.abs(mx - (bxInt + boardW / 2 - cpuW / 2)) < 30 && my > byInt && my < byInt + boardH * 0.5) {
                comps.cpu = (comps.cpu + 1) % maxPerCat;
            } else if (Math.abs(my - (byInt + boardH * 0.18)) < 30) {
                comps.ram = (comps.ram + 1) % maxPerCat;
            } else if (Math.abs(my - (byInt + boardH * 0.36)) < 30) {
                // GPU is fixed
            } else if (Math.abs(my - (byInt + boardH * 0.62)) < 30) {
                comps.ssd = (comps.ssd + 1) % maxPerCat;
            } else if (Math.abs(my - (byInt + boardH * 0.74)) < 30) {
                comps.battery = (comps.battery + 1) % maxPerCat;
            } else if (Math.abs(my - (byInt + boardH * 0.12)) < 30) {
                comps.fan = (comps.fan + 1) % maxPerCat;
            }
        }
    }

    function open() {
        if (typeof currentGameId !== 'undefined') currentGameId = 21;
        if (typeof trackRecentGame === 'function') trackRecentGame(21);
        if (window.Games3D && window.Games3D.stop) window.Games3D.stop();
        document.getElementById('modalGameTitle').textContent = 'Laptop Builder';
        var body = document.getElementById('modalGameBody');
        body.innerHTML =
            '<div class="ch-wrap">' +
                '<div class="ch-stage" id="lbStage">' +
                    '<canvas id="lbCanvas" class="lb-canvas"></canvas>' +
                    '<div class="ch-menu is-on" id="lbMenu">' +
                        '<div class="ch-menu-card">' +
                            '<span class="ch-kicker">LESSFUN \u00b7 LAPTOP BUILDER</span>' +
                            '<h2>Laptop Builder</h2>' +
                            '<p class="ch-lede">Click on any component to cycle through alternatives. Hover over the sidebar for component names.</p>' +
                            '<button type="button" class="ch-play" id="lbBtnGotIt">Got it — let me browse</button>' +
                            '<button type="button" class="ch-back" id="lbBtnExit">Back to Games</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
        var btnGotIt = document.getElementById('lbBtnGotIt');
        var btnExit = document.getElementById('lbBtnExit');
        if (btnGotIt) btnGotIt.onclick = lbHideMenu;
        if (btnExit) btnExit.onclick = lbExitToGames;
        document.getElementById('gameModal').style.display = 'flex';
        canvas = document.getElementById('lbCanvas');
        stage = document.getElementById('lbStage');
        ctx = canvas ? canvas.getContext('2d') : null;
        if (!ctx) { alert('Laptop Builder could not start on this browser.'); return; }
        // mouse handling
        canvas.addEventListener('mousedown', handleMouse);
        canvas.addEventListener('touchstart', handleMouse);
        t = 0;
        resize();
        if (window.ResizeObserver && stage) {
            resizeObs = new ResizeObserver(resize);
            resizeObs.observe(stage);
        }
        running = true;
        lastFrame = 0;
        raf = requestAnimationFrame(frame);
    }

    function lbHideMenu() {
        var menu = document.getElementById('lbMenu');
        if (menu) menu.classList.remove('is-on');
    }

    function lbExitToGames() {
        cleanup();
        closeGame();
    }

    function cleanup() {
        running = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (resizeObs) { try { resizeObs.disconnect(); } catch (e) {} resizeObs = null; }
        if (canvas) {
            canvas.removeEventListener('mousedown', handleMouse);
            canvas.removeEventListener('touchstart', handleMouse);
        }
        canvas = null;
        stage = null;
        ctx = null;
        t = 0;
        hoverSlot = null;
    }

    // expose to window
    window.openLaptopBuilderGame = open;
    window.laptopBuilderCleanup = cleanup;
    window.laptopBuilderDebug = function () { return { W: W, H: H, t: t, comps: comps }; };
    window.lbHideMenu = lbHideMenu;
    window.lbExitToGames = lbExitToGames;
})();