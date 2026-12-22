(function () {
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;

    const POP = 30;
    const LIDAR_COUNT = 7;
    const LIDAR_MAX = 180;
    const CAR_R = 6;
    const TRACK_CX = W / 2, TRACK_CY = H / 2;
    const OUTER_RX = 360, OUTER_RY = 250;
    const INNER_RX = 250, INNER_RY = 160;

    // Build track walls from ellipses.
    function ellipsePoints(rx, ry, n) {
        const pts = [];
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            pts.push({ x: TRACK_CX + Math.cos(a) * rx, y: TRACK_CY + Math.sin(a) * ry });
        }
        return pts;
    }
    const outerPts = ellipsePoints(OUTER_RX, OUTER_RY, 64);
    const innerPts = ellipsePoints(INNER_RX, INNER_RY, 64);
    const walls = [];
    function addWalls(pts) {
        for (let i = 0; i < pts.length; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            walls.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        }
    }
    addWalls(outerPts);
    addWalls(innerPts);

    function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
        const d1x = bx - ax, d1y = by - ay;
        const d2x = dx - cx, d2y = dy - cy;
        const cross = d1x * d2y - d1y * d2x;
        if (Math.abs(cross) < 1e-9) return null;
        const t = ((cx - ax) * d2y - (cy - ay) * d2x) / cross;
        const u = ((cx - ax) * d1y - (cy - ay) * d1x) / cross;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            return { x: ax + t * d1x, y: ay + t * d1y, t };
        }
        return null;
    }

    function lidarDist(x, y, ang) {
        const ex = x + Math.cos(ang) * LIDAR_MAX;
        const ey = y + Math.sin(ang) * LIDAR_MAX;
        let best = LIDAR_MAX;
        for (const w of walls) {
            const hit = segIntersect(x, y, ex, ey, w.x1, w.y1, w.x2, w.y2);
            if (hit) {
                const d = Math.hypot(hit.x - x, hit.y - y);
                if (d < best) best = d;
            }
        }
        return best / LIDAR_MAX;
    }

    function collide(x, y) {
        // distance to any wall < CAR_R
        for (const w of walls) {
            // point to segment distance
            const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
            const len2 = dx * dx + dy * dy;
            let t = ((x - w.x1) * dx + (y - w.y1) * dy) / len2;
            t = Math.max(0, Math.min(1, t));
            const px = w.x1 + t * dx, py = w.y1 + t * dy;
            const d = Math.hypot(x - px, y - py);
            if (d < CAR_R) return true;
        }
        return false;
    }

    // Neural network.
    function makeNet() {
        // inputs: LIDAR_COUNT + speed = LIDAR_COUNT+1
        const inN = LIDAR_COUNT + 1;
        const hidN = 8;
        const outN = 2;
        const w1 = [];
        for (let i = 0; i < inN; i++) { w1[i] = []; for (let h = 0; h < hidN; h++) w1[i][h] = (Math.random() * 2 - 1) * 0.5; }
        const b1 = new Array(hidN).fill(0).map(() => (Math.random() * 2 - 1) * 0.5);
        const w2 = [];
        for (let h = 0; h < hidN; h++) { w2[h] = []; for (let o = 0; o < outN; o++) w2[h][o] = (Math.random() * 2 - 1) * 0.5; }
        const b2 = new Array(outN).fill(0).map(() => (Math.random() * 2 - 1) * 0.5);
        return { inN, hidN, outN, w1, b1, w2, b2 };
    }

    function predict(net, inputs) {
        const h = new Array(net.hidN);
        for (let hi = 0; hi < net.hidN; hi++) {
            let s = net.b1[hi];
            for (let i = 0; i < net.inN; i++) s += net.w1[i][hi] * inputs[i];
            h[hi] = Math.tanh(s);
        }
        const out = new Array(net.outN);
        for (let o = 0; o < net.outN; o++) {
            let s = net.b2[o];
            for (let hi = 0; hi < net.hidN; hi++) s += net.w2[hi][o] * h[hi];
            out[o] = Math.tanh(s);
        }
        return out;
    }

    function cloneNet(n) {
        const c = makeNet();
        for (let i = 0; i < n.inN; i++) for (let h = 0; h < n.hidN; h++) c.w1[i][h] = n.w1[i][h];
        for (let h = 0; h < n.hidN; h++) c.b1[h] = n.b1[h];
        for (let h = 0; h < n.hidN; h++) for (let o = 0; o < n.outN; o++) c.w2[h][o] = n.w2[h][o];
        for (let o = 0; o < n.outN; o++) c.b2[o] = n.b2[o];
        return c;
    }

    function mutate(net, rate) {
        const r = rate / 100;
        function m(v) { return Math.random() < r ? v + (Math.random() * 2 - 1) * 0.5 : v; }
        for (let i = 0; i < net.inN; i++) for (let h = 0; h < net.hidN; h++) net.w1[i][h] = m(net.w1[i][h]);
        for (let h = 0; h < net.hidN; h++) net.b1[h] = m(net.b1[h]);
        for (let h = 0; h < net.hidN; h++) for (let o = 0; o < net.outN; o++) net.w2[h][o] = m(net.w2[h][o]);
        for (let o = 0; o < net.outN; o++) net.b2[o] = m(net.b2[o]);
    }

    function crossover(a, b) {
        const c = makeNet();
        for (let i = 0; i < a.inN; i++) for (let h = 0; h < a.hidN; h++) c.w1[i][h] = Math.random() < 0.5 ? a.w1[i][h] : b.w1[i][h];
        for (let h = 0; h < a.hidN; h++) c.b1[h] = Math.random() < 0.5 ? a.b1[h] : b.b1[h];
        for (let h = 0; h < a.hidN; h++) for (let o = 0; o < a.outN; o++) c.w2[h][o] = Math.random() < 0.5 ? a.w2[h][o] : b.w2[h][o];
        for (let o = 0; o < a.outN; o++) c.b2[o] = Math.random() < 0.5 ? a.b2[o] : b.b2[o];
        return c;
    }

    // Car.
    function makeCar(net) {
        return { x: TRACK_CX + (INNER_RX + OUTER_RX) / 2 * 0 + (OUTER_RX - 30), y: TRACK_CY, angle: Math.PI, speed: 0, net, alive: true, fitness: 0, dist: 0, lap: 0, prevAngle: null, steps: 0 };
    }
    // Start cars on outer edge heading left? Let's place at right side heading up.
    function resetCar(car) {
        car.x = TRACK_CX + (OUTER_RX - 40);
        car.y = TRACK_CY;
        car.angle = Math.PI; // left
        car.speed = 0;
        car.alive = true;
        car.fitness = 0;
        car.dist = 0;
        car.lap = 0;
        car.prevAngle = null;
        car.steps = 0;
    }

    let population = [];
    for (let i = 0; i < POP; i++) { const net = makeNet(); const car = makeCar(net); resetCar(car); population.push(car); }

    let generation = 1;
    let running = false;
    let speedMult = 3;
    let mutationRate = 10;
    let bestFitness = 0;
    let bestLap = 0;
    let bestNet = null;
    let genTimer = 0;
    const GEN_MAX = 600; // steps

    let stepsThisGen = 0;

    function updateCar(car) {
        if (!car.alive) return;
        // lidar
        const inputs = [];
        const baseAngles = [-1.2, -0.7, -0.35, 0, 0.35, 0.7, 1.2];
        for (let i = 0; i < LIDAR_COUNT; i++) {
            inputs.push(lidarDist(car.x, car.y, car.angle + baseAngles[i]));
        }
        inputs.push(Math.min(1, car.speed / 8));
        const out = predict(car.net, inputs);
        const steer = out[0]; // -1..1
        const thr = (out[1] + 1) / 2; // 0..1
        car.angle += steer * 0.08;
        car.speed += (thr * 0.3 - 0.05);
        car.speed *= 0.985;
        if (car.speed < 0) car.speed = 0;
        if (car.speed > 8) car.speed = 8;
        const vx = Math.cos(car.angle) * car.speed;
        const vy = Math.sin(car.angle) * car.speed;
        car.x += vx;
        car.y += vy;
        car.dist += car.speed;
        // lap detection: angle around center
        const ang = Math.atan2(car.y - TRACK_CY, car.x - TRACK_CX);
        if (car.prevAngle !== null) {
            let diff = ang - car.prevAngle;
            if (diff > Math.PI) diff -= 2 * Math.PI;
            if (diff < -Math.PI) diff += 2 * Math.PI;
            if (car.prevAngle > 2 && ang < -2) { car.lap++; }
        }
        car.prevAngle = ang;
        car.steps++;
        car.fitness = car.dist + car.lap * 2000;
        if (collide(car.x, car.y)) {
            car.alive = false;
            car.fitness = car.dist + car.lap * 2000;
        }
        if (car.lap > bestLap) bestLap = car.lap;
        if (car.fitness > bestFitness) { bestFitness = car.fitness; bestNet = car.net; }
    }

    function allDead() { return population.every(c => !c.alive); }

    function nextGeneration() {
        population.sort((a, b) => b.fitness - a.fitness);
        if (population[0].fitness > bestFitness) { bestFitness = population[0].fitness; bestNet = population[0].net; }
        if (population[0].lap > bestLap) bestLap = population[0].lap;
        const survivors = population.slice(0, Math.max(2, Math.floor(POP * 0.2)));
        const newPop = [];
        // keep elites
        for (let i = 0; i < 2 && i < survivors.length; i++) {
            const c = makeCar(cloneNet(survivors[i].net));
            resetCar(c);
            newPop.push(c);
        }
        while (newPop.length < POP) {
            const a = survivors[Math.floor(Math.random() * survivors.length)];
            const b = survivors[Math.floor(Math.random() * survivors.length)];
            const childNet = crossover(a.net, b.net);
            mutate(childNet, mutationRate);
            const c = makeCar(childNet);
            resetCar(c);
            newPop.push(c);
        }
        population = newPop;
        generation++;
        stepsThisGen = 0;
    }

    // Drawing.
    function drawTrack() {
        ctx.fillStyle = '#0b0d12';
        ctx.fillRect(0, 0, W, H);
        // grass
        ctx.fillStyle = '#0f1a12';
        ctx.fillRect(0, 0, W, H);
        // track surface: draw between walls approximate
        ctx.fillStyle = '#1a1f2e';
        // draw outer filled then inner hole
        ctx.beginPath();
        for (const p of outerPts) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#0f1a12';
        ctx.beginPath();
        for (const p of innerPts) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fill();
        // walls
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (const w of walls) {
            ctx.beginPath();
            ctx.moveTo(w.x1, w.y1);
            ctx.lineTo(w.x2, w.y2);
            ctx.stroke();
        }
    }

    function drawCar(car, best) {
        if (!car.alive) return;
        ctx.save();
        ctx.translate(car.x, car.y);
        ctx.rotate(car.angle);
        ctx.fillStyle = best ? '#00ff88' : 'rgba(0,180,255,0.7)';
        ctx.fillRect(-CAR_R - 2, -CAR_R, CAR_R * 2 + 4, CAR_R * 2);
        ctx.fillStyle = '#fff';
        ctx.fillRect(CAR_R - 2, -2, 4, 4);
        ctx.restore();
    }

    function drawLidar(car) {
        if (!car.alive) return;
        const baseAngles = [-1.2, -0.7, -0.35, 0, 0.35, 0.7, 1.2];
        ctx.strokeStyle = 'rgba(0,255,120,0.25)';
        ctx.lineWidth = 1;
        for (let i = 0; i < LIDAR_COUNT; i++) {
            const d = lidarDist(car.x, car.y, car.angle + baseAngles[i]) * LIDAR_MAX;
            ctx.beginPath();
            ctx.moveTo(car.x, car.y);
            ctx.lineTo(car.x + Math.cos(car.angle + baseAngles[i]) * d, car.y + Math.sin(car.angle + baseAngles[i]) * d);
            ctx.stroke();
        }
    }

    let bestCarThisGen = null;

    function loop() {
        if (!running) { requestAnimationFrame(loop); return; }
        for (let s = 0; s < speedMult; s++) {
            for (const car of population) updateCar(car);
            stepsThisGen++;
            if (allDead() || stepsThisGen >= GEN_MAX) {
                nextGeneration();
            }
        }
        // draw
        drawTrack();
        // draw lidar for best alive
        bestCarThisGen = population.reduce((a, b) => (a.fitness >= b.fitness ? a : b), population[0]);
        if (bestCarThisGen && bestCarThisGen.alive) drawLidar(bestCarThisGen);
        for (const car of population) drawCar(car, car === bestCarThisGen);
        // update stats
        const alive = population.filter(c => c.alive).length;
        document.getElementById('genStat').textContent = 'Gen: ' + generation;
        document.getElementById('aliveStat').textContent = 'Alive: ' + alive;
        document.getElementById('bestStat').textContent = 'Best fitness: ' + Math.floor(bestFitness);
        document.getElementById('lapStat').textContent = 'Best lap: ' + bestLap;
        requestAnimationFrame(loop);
    }

    // Controls.
    document.getElementById('startBtn').addEventListener('click', () => {
        running = !running;
        if (running) requestAnimationFrame(loop);
    });
    document.getElementById('resetBtn').addEventListener('click', () => {
        population = [];
        for (let i = 0; i < POP; i++) { const net = makeNet(); const car = makeCar(net); resetCar(car); population.push(car); }
        generation = 1; bestFitness = 0; bestLap = 0; bestNet = null; stepsThisGen = 0; running = false;
    });
    document.getElementById('speedRange').addEventListener('input', (e) => { speedMult = parseInt(e.target.value, 10); });
    document.getElementById('mutRange').addEventListener('input', (e) => { mutationRate = parseInt(e.target.value, 10); });

    // Initial draw.
    drawTrack();
    for (const car of population) drawCar(car, false);
    requestAnimationFrame(loop);
})();
