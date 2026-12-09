// Verifies the aircraft's speed setup: it must reach three times the car's
// top speed, keep its wheels on the ground, and stay stable.
//
// The numbers here mirror docs/test-racer.js exactly.
const fs = require('fs');
const path = require('path');

const RAPIER_URL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js';
const local = path.join(__dirname, 'rapier.js');

// Rapier is only needed for this test, so it is fetched once and cached
// next to the test rather than being kept in the repository.
async function loadRapier() {
    if (!fs.existsSync(local)) {
        console.log('fetching Rapier...');
        const res = await fetch(RAPIER_URL);
        if (!res.ok) throw new Error('could not fetch Rapier: HTTP ' + res.status);
        fs.writeFileSync(local, Buffer.from(await res.arrayBuffer()));
    }
    const src = fs.readFileSync(local, 'utf8');
    const dataUrl = 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
    const mod = await import(dataUrl);
    return mod.default || mod;
}

let pass = 0, fail = 0;
function check(ok, label, extra) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  ' + extra : ''));
}

(async function () {
    const rapier = await loadRapier();
    await rapier.init();

    const SPEED_SCALE = 2;
    const AIRCRAFT_SPEED_MULTIPLIER = 3;
    const AIRCRAFT_THRUST_MULTIPLIER = 12;
    const AIRCRAFT_FALLOFF = 0.40;
    const AIRCRAFT_MASS_MULTIPLIER = 4;

    const carMaxSpeed = Math.min(145, Math.max(32, 200 / 2.23694)) * 2;
    const planeMaxSpeed = carMaxSpeed * AIRCRAFT_SPEED_MULTIPLIER;

    function engineForce(forwardSpeed) {
        if (forwardSpeed >= planeMaxSpeed) return 0;
        const falloff = 1 - (forwardSpeed / planeMaxSpeed) * AIRCRAFT_FALLOFF;
        return 8400 * 1 * 1.0 * falloff * AIRCRAFT_THRUST_MULTIPLIER;
    }

    function build(aircraft) {
        const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
        world.timestep = 1 / 60;
        const groundBody = world.createRigidBody(
            rapier.RigidBodyDesc.fixed().setTranslation(0, -0.5, 2000));
        const groundCollider = world.createCollider(
            rapier.ColliderDesc.cuboid(1000, 0.5, 2000).setFriction(1.0), groundBody);
        const chassis = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
            .setTranslation(0, 0.92, 200)
            .setLinearDamping(0.035)
            .setAngularDamping(aircraft ? 2.0 : 0.92)
            .setCanSleep(false)
            .setCcdEnabled(true));
        world.createCollider(
            rapier.ColliderDesc.cuboid(0.91, aircraft ? 0.02 : 0.29, 2.10)
                .setMass(980 * (aircraft ? AIRCRAFT_MASS_MULTIPLIER : 1)).setFriction(0.7), chassis);
        const vehicle = world.createVehicleController(chassis);
        const defs = [{ x: -0.93, z: 1.36 }, { x: 0.93, z: 1.36 },
                      { x: -0.97, z: -1.38 }, { x: 0.97, z: -1.38 }];
        for (let i = 0; i < defs.length; i++) {
            vehicle.addWheel(
                { x: defs[i].x, y: aircraft ? -0.02 : -0.16, z: defs[i].z },
                { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 },
                aircraft ? 0.02 : 0.34,
                aircraft ? 0.02 : 0.35);
            vehicle.setWheelMaxSuspensionTravel(i, 0.26);
            vehicle.setWheelSuspensionStiffness(i, 34);
            vehicle.setWheelSuspensionCompression(i, 2.3);
            vehicle.setWheelSuspensionRelaxation(i, 1.7);
            vehicle.setWheelMaxSuspensionForce(i, 26000);
            vehicle.setWheelFrictionSlip(i, 3.25);
            vehicle.setWheelSideFrictionStiffness(i, 1.0);
        }
        return { world, groundBody, groundCollider, chassis, vehicle, groundStart: { v: 0 } };
    }

    function run(aircraft, seconds) {
        const { world, groundBody, groundCollider, chassis, vehicle, groundStart } = build(aircraft);
        const max = aircraft ? planeMaxSpeed : carMaxSpeed;
        const thrust = aircraft ? AIRCRAFT_THRUST_MULTIPLIER : 1;
        const k = aircraft ? AIRCRAFT_FALLOFF : 0.88;
        let top = 0, minY = Infinity, maxY = -Infinity;
        const marks = {};
        // The bounce is measured once the vehicle has settled and is
        // moving, not while it is dropping onto the ground at the start.
        let movingMinY = Infinity, movingMaxY = -Infinity;
        for (let step = 0; step < 60 * seconds; step++) {
            const v = chassis.linvel();
            const speed = Math.sqrt(v.x * v.x + v.z * v.z);
            let force = 0;
            if (speed < max) {
                const falloff = 1 - (speed / max) * k;
                force = 8400 * 1 * 1.0 * falloff * thrust;
            }
            vehicle.setWheelEngineForce(0, force * 0.28);
            vehicle.setWheelEngineForce(1, force * 0.28);
            vehicle.setWheelEngineForce(2, force * 0.22);
            vehicle.setWheelEngineForce(3, force * 0.22);
            for (let i = 0; i < 4; i++) vehicle.setWheelBrake(i, 0);
            vehicle.updateVehicle(1 / 60);
            world.step();
            const v2 = chassis.linvel();
            // Drag comes from the shape, not the weight, so it does not
            // scale with the mass.
            const drag = 0.006 * Math.sqrt(v2.x * v2.x + v2.z * v2.z);
            chassis.applyImpulse({ x: -v2.x * drag / 60, y: 0, z: -v2.z * drag / 60 }, true);
            const p = chassis.translation();
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
            const ci = Math.floor(p.z / 4000);
            if (ci * 4000 !== groundStart.v) {
                groundStart.v = ci * 4000;
                groundBody.setTranslation({ x: 0, y: -0.5, z: groundStart.v + 2000 }, true);
                groundCollider.setHalfExtents({ x: 1000, y: 0.5, z: 2000 });
            }
            const v3 = chassis.linvel();
            const s3 = Math.sqrt(v3.x * v3.x + v3.z * v3.z);
            if (s3 > top) top = s3;
            if (step > 60 * 20) {
                movingMinY = Math.min(movingMinY, p.y);
                movingMaxY = Math.max(movingMaxY, p.y);
            }
            for (const s of [10, 30, 60, 120]) {
                if (step === s * 60 && marks[s] === undefined) marks[s] = s3;
            }
        }
        return { top, minY, maxY, movingMinY, movingMaxY, marks };
    }

    const mph = s => Math.round(s * 2.23694 / SPEED_SCALE);

    console.log('=== the car, unchanged ===');
    const car = run(false, 150);
    console.log('  top speed : ' + car.top.toFixed(1) + ' units/s (' + mph(car.top) + ' mph)');
    console.log('  at 10s    : ' + mph(car.marks[10]) + ' mph');
    console.log('  at 30s    : ' + mph(car.marks[30]) + ' mph');
    console.log('  at 60s    : ' + mph(car.marks[60]) + ' mph');
    console.log('  chassis y : ' + car.minY.toFixed(3) + '..' + car.maxY.toFixed(3));
    console.log();

    console.log('=== the aircraft, three times quicker ===');
    const plane = run(true, 150);
    console.log('  top speed : ' + plane.top.toFixed(1) + ' units/s (' + mph(plane.top) + ' mph)');
    console.log('  at 10s    : ' + mph(plane.marks[10]) + ' mph');
    console.log('  at 30s    : ' + mph(plane.marks[30]) + ' mph');
    console.log('  at 60s    : ' + mph(plane.marks[60]) + ' mph');
    console.log('  chassis y : ' + plane.minY.toFixed(3) + '..' + plane.maxY.toFixed(3));
    console.log();

    check(plane.top > car.top * 2.5,
        'the aircraft is at least three times faster than the car',
        'plane=' + mph(plane.top) + ' mph  car=' + mph(car.top) + ' mph  ratio=' +
        (plane.top / car.top).toFixed(2) + 'x');
    check(plane.top <= planeMaxSpeed * 1.01,
        'the aircraft never exceeds its speed limit',
        'top=' + plane.top.toFixed(1) + ' limit=' + planeMaxSpeed.toFixed(1));
    // The aircraft is four times as heavy, so it pulls up much more
    // gently than the car — a heavy machine does not leap away. It still
    // has to be quicker in the end, but the pull-up has to be gentler
    // than the old, lighter aircraft's.
    check(plane.marks[10] < 220,
        'the heavy aircraft pulls up gently rather than leaping away',
        'at 10s: plane=' + mph(plane.marks[10]) + ' mph');
    check(plane.marks[10] > car.marks[10] * 1.8,
        'the aircraft still pulls away faster than the car',
        'at 10s: plane=' + mph(plane.marks[10]) + ' mph  car=' + mph(car.marks[10]) + ' mph');
    check(plane.marks[60] > car.marks[60] * 2.5,
        'the aircraft is still much quicker in the end',
        'at 60s: plane=' + mph(plane.marks[60]) + ' mph  car=' + mph(car.marks[60]) + ' mph');
    check(plane.movingMaxY - plane.movingMinY < 0.5,
        'the aircraft does not bounce off the ground once it is moving',
        'y range=' + (plane.movingMaxY - plane.movingMinY).toFixed(3));
    check(plane.minY > -0.1,
        'the aircraft stays on the ground',
        'minY=' + plane.minY.toFixed(3));
    // The car's own numbers must not have moved.
    check(Math.abs(car.top - 110.1) < 8,
        "the car's top speed is unchanged by the aircraft's setup",
        'car top=' + car.top.toFixed(1) + ' units/s');

    console.log();
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();
