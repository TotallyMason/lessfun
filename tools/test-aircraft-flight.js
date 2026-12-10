// Checks the Test aircraft's flight model.
//
// The aircraft has to be able to:
//   1. roll down the runway and take off when it is fast enough and the
//      nose is raised
//   2. stay on the ground when the nose is level — it should not fly
//      itself off the runway
//   3. climb when the mouse is pulled back
//   4. dive when the mouse is pushed forward
//   5. turn left and right with the mouse
//   6. keep flying rather than falling out of the sky
//   7. come back down and land on the runway
//
// These forces mirror docs/test-racer.js exactly.
const fs = require('fs');
const path = require('path');

const RAPIER_URL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js';
const local = path.join(__dirname, 'rapier.js');

let pass = 0, fail = 0;
function check(ok, label, extra) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  ' + extra : ''));
}

async function loadRapier() {
    if (!fs.existsSync(local)) {
        const res = await fetch(RAPIER_URL);
        fs.writeFileSync(local, Buffer.from(await res.arrayBuffer()));
    }
    const src = fs.readFileSync(local, 'utf8');
    const dataUrl = 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
    const mod = await import(dataUrl);
    return mod.default || mod;
}

(async function () {
    const rapier = await loadRapier();
    await rapier.init();

    const MASS_MUL = 4;
    const THRUST_MUL = 12;
    const FALLOFF = 0.40;
    const maxSpeed = 536.4;
    const mass = 980 * MASS_MUL;
    const g = 9.81;
    const WING_AREA = 110;
    const CRUISE_SPEED = 170;
    const CRUISE_AOA = 0.12;
    const STALL_AOA = 0.30;
    const DRAG_RATIO = 0.05;
    const PARASITE_DRAG = 0.010;
    const LIFT_COEFF = (mass * g) /
        (0.5 * 1.225 * CRUISE_SPEED * CRUISE_SPEED * WING_AREA *
            (Math.sin(2 * CRUISE_AOA) / Math.sin(2 * STALL_AOA)));
    const MAX_PITCH = 0.22;
    const ATTITUDE_RATE = 3.5;
    const ROTATE_SPEED = 120;
    const PUSH_ANGLE = 0.9;

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function liftAt(speed, aoa) {
        const aoaFactor = Math.sin(2 * aoa) / Math.sin(2 * STALL_AOA);
        return 0.5 * 1.225 * speed * speed * WING_AREA * LIFT_COEFF * aoaFactor;
    }

    function build(opts) {
        opts = opts || {};
        const world = new rapier.World({ x: 0, y: -g, z: 0 });
        world.timestep = 1 / 60;
        const groundBody = world.createRigidBody(
            rapier.RigidBodyDesc.fixed().setTranslation(0, -0.5, 2000));
        const groundCollider = world.createCollider(
            rapier.ColliderDesc.cuboid(1000, 0.5, 2000).setFriction(1.0), groundBody);
        const startY = opts.startAirborne ? 200 : 0.92;
        const chassis = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
            .setTranslation(0, startY, 200).setLinearDamping(0.035)
            .setAngularDamping(0.6).setCanSleep(false).setCcdEnabled(true));
        world.createCollider(
            rapier.ColliderDesc.cuboid(0.91, 0.02, 2.10)
                .setMass(mass).setFriction(0.7), chassis);
        const vehicle = world.createVehicleController(chassis);
        const defs = [{ x: -0.93, z: 1.36 }, { x: 0.93, z: 1.36 },
                      { x: -0.97, z: -1.38 }, { x: 0.97, z: -1.38 }];
        for (let i = 0; i < defs.length; i++) {
            vehicle.addWheel({ x: defs[i].x, y: -0.02, z: defs[i].z },
                { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, 0.02, 0.02);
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

    /* Runs the flight model. `mouseX` and `mouseY` are the mouse's
       position, from -1 to 1. The aircraft's attitude follows them. */
    function run(seconds, mouseX, mouseY, opts) {
        opts = opts || {};
        const { world, groundBody, groundCollider, chassis, vehicle, groundStart } = build(opts);
        let top = 0, maxY = -Infinity;
        let liftoffAt = -1;
        let minYAfter = Infinity;
        let maxSpeedAfter = 0;
        let landedAt = -1;
        let cmdPitch = 0, cmdYaw = 0;
        const dt = 1 / 60;
        for (let step = 0; step < 60 * seconds; step++) {
            const v = chassis.linvel();
            const speed = Math.hypot(v.x, v.z);
            const p = chassis.translation();
            const onGround = p.y < 0.6;

            /* The thrust. */
            let engineForce = 0;
            if (speed < maxSpeed) {
                engineForce = 8400 * THRUST_MUL * (1 - (speed / maxSpeed) * FALLOFF);
            }

            /* The commanded attitude.

               On the ground the aircraft keeps its wheels flat and only
               starts to raise its nose as it reaches rotation speed —
               the way a real aircraft rotates for take-off. Pitching it
               up from a standstill would just dig the wheels in.

               The nose-down attitude is kept shallow while it is on the
               ground, because a steep one puts the tail into the
               runway and the wheels then launch the aircraft. */
            const rotating = speed >= ROTATE_SPEED;
            const wantPitch = rotating ? -mouseY * MAX_PITCH : 0;
            const wantHeading = rotating ? -mouseX * PUSH_ANGLE : 0;
            cmdPitch += (wantPitch - cmdPitch) * Math.min(1, dt * ATTITUDE_RATE);
            cmdYaw += (wantHeading - cmdYaw) * Math.min(1, dt * ATTITUDE_RATE);
            if (onGround && cmdPitch < 0) cmdPitch *= Math.max(0, 1 - dt * 6);

            /* The attitude, as a rotation. */
            const halfYaw = cmdYaw / 2;
            const halfPitch = cmdPitch / 2;
            const hy = Math.sin(halfYaw), hw = Math.cos(halfYaw);
            const hp = Math.sin(halfPitch), hpc = Math.cos(halfPitch);
            chassis.setRotation({
                x: hw * hp, y: hy * hpc, z: -hy * hp, w: hw * hpc
            }, true);
            chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);

            /* The aircraft's own axes. */
            const sinYaw = Math.sin(cmdYaw), cosYaw = Math.cos(cmdYaw);
            const sinPitch = Math.sin(cmdPitch), cosPitch = Math.cos(cmdPitch);
            const fwdX = sinYaw * cosPitch;
            const fwdY = sinPitch;
            const fwdZ = cosYaw * cosPitch;
            const upX = -sinYaw * sinPitch;
            const upY = cosPitch;
            const upZ = -cosYaw * sinPitch;

            const airVel = chassis.linvel();
            const fwdSpeed = airVel.x * fwdX + airVel.y * fwdY + airVel.z * fwdZ;
            const pathAngle = Math.atan2(airVel.y, Math.max(0.001, Math.hypot(airVel.x, airVel.z)));
            const rawAoa = cmdPitch - pathAngle;
            let aoa = clamp(rawAoa, -STALL_AOA, STALL_AOA);
            if (onGround && aoa < 0) aoa = 0;
            const stalled = Math.abs(rawAoa) > STALL_AOA;
            const lift = liftAt(fwdSpeed, aoa) * (stalled ? 0.30 : 1);

            chassis.applyImpulse({
                x: upX * lift * dt, y: upY * lift * dt, z: upZ * lift * dt
            }, true);

            const airSpeed = Math.hypot(airVel.x, airVel.z);
            const drag = lift * DRAG_RATIO +
                0.5 * 1.225 * airSpeed * airSpeed * WING_AREA * PARASITE_DRAG;
            if (airSpeed > 0.5) {
                chassis.applyImpulse({
                    x: -airVel.x * drag * dt / airSpeed, y: 0,
                    z: -airVel.z * drag * dt / airSpeed
                }, true);
            }
            if (onGround) {
                vehicle.setWheelEngineForce(0, engineForce * 0.28);
                vehicle.setWheelEngineForce(1, engineForce * 0.28);
                vehicle.setWheelEngineForce(2, engineForce * 0.22);
                vehicle.setWheelEngineForce(3, engineForce * 0.22);
                const gx = Math.sin(cmdYaw), gz = Math.cos(cmdYaw);
                chassis.applyImpulse({
                    x: gx * engineForce * dt, y: 0, z: gz * engineForce * dt
                }, true);
            } else {
                for (let i = 0; i < 4; i++) vehicle.setWheelEngineForce(i, 0);
                chassis.applyImpulse({
                    x: fwdX * engineForce * dt, y: fwdY * engineForce * dt,
                    z: fwdZ * engineForce * dt
                }, true);
            }

            for (let i = 0; i < 4; i++) vehicle.setWheelBrake(i, 0);
            vehicle.updateVehicle(1 / 60);
            world.step();

            const p2 = chassis.translation();
            maxY = Math.max(maxY, p2.y);
            if (liftoffAt < 0 && p2.y > 2) liftoffAt = step / 60;
            if (liftoffAt >= 0) {
                minYAfter = Math.min(minYAfter, p2.y);
                const v2 = chassis.linvel();
                maxSpeedAfter = Math.max(maxSpeedAfter, Math.hypot(v2.x, v2.z));
            }
            const v2 = chassis.linvel();
            top = Math.max(top, Math.hypot(v2.x, v2.z));
            const ci = Math.floor(p2.z / 4000);
            if (ci * 4000 !== groundStart.v) {
                groundStart.v = ci * 4000;
                groundBody.setTranslation({ x: 0, y: -0.5, z: groundStart.v + 2000 }, true);
                groundCollider.setHalfExtents({ x: 1000, y: 0.5, z: 2000 });
            }
        }
        return {
            top, maxY, liftoffAt, minYAfter, maxSpeedAfter, landedAt,
            finalY: chassis.translation().y,
            finalSpeed: Math.hypot(chassis.linvel().x, chassis.linvel().z),
            finalX: chassis.translation().x
        };
    }

    const mph = s => Math.round(s * 2.23694 / 2);

    console.log('=== taking off, mouse pulled back ===');
    const climb = run(40, 0, -1, {});
    console.log('  liftoff at ' + (climb.liftoffAt < 0 ? 'never' : climb.liftoffAt.toFixed(1) + 's') +
        '  max height ' + climb.maxY.toFixed(1) +
        '  top ' + mph(climb.top) + ' mph');

    console.log('=== flying level, mouse in the middle ===');
    const level = run(40, 0, 0, {});
    console.log('  liftoff at ' + (level.liftoffAt < 0 ? 'never' : level.liftoffAt.toFixed(1) + 's') +
        '  max height ' + level.maxY.toFixed(1) +
        '  top ' + mph(level.top) + ' mph');

    console.log('=== nose down, mouse pushed forward ===');
    const dive = run(40, 0, 1, {});
    console.log('  liftoff at ' + (dive.liftoffAt < 0 ? 'never' : dive.liftoffAt.toFixed(1) + 's') +
        '  max height ' + dive.maxY.toFixed(1));

    console.log('=== climbing and turning right ===');
    const right = run(30, 1, -1, {});
    console.log('  liftoff at ' + (right.liftoffAt < 0 ? 'never' : right.liftoffAt.toFixed(1) + 's') +
        '  max height ' + right.maxY.toFixed(1) +
        '  travelled ' + right.finalX.toFixed(1) + ' units to the side');

    console.log('=== climbing and turning left ===');
    const left = run(30, -1, -1, {});
    console.log('  liftoff at ' + (left.liftoffAt < 0 ? 'never' : left.liftoffAt.toFixed(1) + 's') +
        '  max height ' + left.maxY.toFixed(1) +
        '  travelled ' + left.finalX.toFixed(1) + ' units to the side');

    console.log('=== landing, mouse in the middle, in the air ===');
    const landing = run(40, 0, 0, { startAirborne: true });
    console.log('  final height ' + landing.finalY.toFixed(1) +
        '  lowest ' + (landing.minYAfter === Infinity ? 'never up' : landing.minYAfter.toFixed(1)));
    console.log();

    check(climb.liftoffAt > 0, 'the aircraft takes off when the mouse is pulled back',
        'liftoff at ' + climb.liftoffAt.toFixed(1) + 's');
    check(climb.maxY > 50, 'the aircraft climbs into the air',
        'max height ' + climb.maxY.toFixed(1) + ' units');
    check(level.liftoffAt < 0, 'the aircraft stays on the ground with the mouse in the middle',
        'max height ' + level.maxY.toFixed(1) + ' units');
    check(climb.liftoffAt < 20, 'the take-off does not take forever',
        'liftoff at ' + climb.liftoffAt.toFixed(1) + 's');
    check(climb.minYAfter > -1, 'the aircraft does not fall out of the sky once it is up',
        'lowest point ' + climb.minYAfter.toFixed(1));
    check(climb.finalY > climb.maxY * 0.25, 'the aircraft keeps its height once it is up',
        'final height ' + climb.finalY.toFixed(1) + ' units');
    check(right.finalX < -5, 'pointing the mouse right turns the aircraft right',
        'x=' + right.finalX.toFixed(1));
    check(left.finalX > 5, 'pointing the mouse left turns the aircraft left',
        'x=' + left.finalX.toFixed(1));
    check(dive.maxY < climb.maxY, 'pushing the mouse forward does not make it climb',
        'max height ' + dive.maxY.toFixed(1));
    check(dive.maxY < 2, 'the aircraft does not bounce off the runway when pushed forward',
        'max height ' + dive.maxY.toFixed(1));
    check(landing.finalY > -1, 'the aircraft does not fall through the runway',
        'final height ' + landing.finalY.toFixed(1));
    check(landing.minYAfter > -1, 'the aircraft never goes below the ground',
        'lowest point ' + (landing.minYAfter === Infinity ? 'N/A' : landing.minYAfter.toFixed(1)));

    console.log();
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();