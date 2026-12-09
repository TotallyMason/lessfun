// Checks the aircraft's mouse-directed push.
//
// The push is a capped turn, not a shove: the mouse asks for a heading
// in the world and the aircraft swings its nose round towards it, at a
// limited rate, and stops when it gets there.
//
// These are the things that must hold:
//   - pointing right turns the nose right, and left turns it left
//   - the aircraft never swings past the point it was asked for
//   - the turn is proportional: a small mouse offset turns less
//   - the mouse in the middle does nothing at all
//   - the aircraft stays on the ground throughout
//
// The forces here mirror docs/test-racer.js exactly.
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
    const MOUSE_PUSH_ANGLE = 0.9;
    const ATTITUDE_RATE = 3.5;
    const ROTATE_SPEED = 120;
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

    function build() {
        const world = new rapier.World({ x: 0, y: -g, z: 0 });
        world.timestep = 1 / 60;
        const groundBody = world.createRigidBody(
            rapier.RigidBodyDesc.fixed().setTranslation(0, -0.5, 2000));
        const groundCollider = world.createCollider(
            rapier.ColliderDesc.cuboid(1000, 0.5, 2000).setFriction(1.0), groundBody);
        const chassis = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
            .setTranslation(0, 0.92, 200)
            .setLinearDamping(0.035)
            .setAngularDamping(2.0)
            .setCanSleep(false)
            .setCcdEnabled(true));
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

    function forwardYaw(q) {
        return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function liftAt(speed, aoa) {
        const aoaFactor = Math.sin(2 * aoa) / Math.sin(2 * STALL_AOA);
        return 0.5 * 1.225 * speed * speed * WING_AREA * LIFT_COEFF * aoaFactor;
    }

    /* Runs the aircraft for `seconds` with the mouse at `mouseX`
       (from -1 to 1). With the throttle on, it drives away down the
       runway, which is the case that matters. */
    function run(mouseX, seconds, startSpeed, throttle) {
        const { world, groundBody, groundCollider, chassis, vehicle, groundStart } = build();
        if (startSpeed > 0) chassis.setLinvel({ x: 0, y: 0, z: startSpeed }, true);
        const startX = chassis.translation().x;
        const startYaw = forwardYaw(chassis.rotation());
        let maxLateral = 0;
        let maxYaw = 0;
        const dt = 1 / 60;
        let cmdPitch = 0, cmdYaw = 0;
        for (let step = 0; step < 60 * seconds; step++) {
            const v = chassis.linvel();
            const speed = Math.hypot(v.x, v.z);
            const p = chassis.translation();
            const onGround = p.y < 0.6;
            let force = 0;
            if (throttle && speed < maxSpeed) {
                force = 8400 * THRUST_MUL * (1 - (speed / maxSpeed) * FALLOFF);
            }

            /* The commanded attitude. The mouse's sideways position sets
               the heading; the height of the pointer is left at the
               middle, so the nose stays level. */
            const rotating = speed >= ROTATE_SPEED;
            const wantPitch = rotating ? 0 * MAX_PITCH : 0;
            const wantHeading = rotating ? -mouseX * MOUSE_PUSH_ANGLE : 0;
            cmdPitch += (wantPitch - cmdPitch) * Math.min(1, dt * ATTITUDE_RATE);
            cmdYaw += (wantHeading - cmdYaw) * Math.min(1, dt * ATTITUDE_RATE);
            if (onGround && cmdPitch < 0) cmdPitch *= Math.max(0, 1 - dt * 6);

            /* The thrust. */
            if (onGround) {
                vehicle.setWheelEngineForce(0, force * 0.28);
                vehicle.setWheelEngineForce(1, force * 0.28);
                vehicle.setWheelEngineForce(2, force * 0.22);
                vehicle.setWheelEngineForce(3, force * 0.22);
                const gx = Math.sin(cmdYaw), gz = Math.cos(cmdYaw);
                chassis.applyImpulse({
                    x: gx * force * dt, y: 0, z: gz * force * dt
                }, true);
            } else {
                for (let i = 0; i < 4; i++) vehicle.setWheelEngineForce(i, 0);
            }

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
            if (!onGround) {
                chassis.applyImpulse({
                    x: fwdX * force * dt, y: fwdY * force * dt, z: fwdZ * force * dt
                }, true);
            }

            for (let i = 0; i < 4; i++) vehicle.setWheelBrake(i, 0);
            vehicle.updateVehicle(1 / 60);
            world.step();
            const p2 = chassis.translation();
            maxLateral = Math.max(maxLateral, Math.abs(p2.x - startX));
            const y2 = forwardYaw(chassis.rotation()) - startYaw;
            maxYaw = Math.max(maxYaw, Math.abs(y2));
            const ci = Math.floor(p2.z / 4000);
            if (ci * 4000 !== groundStart.v) {
                groundStart.v = ci * 4000;
                groundBody.setTranslation({ x: 0, y: -0.5, z: groundStart.v + 2000 }, true);
                groundCollider.setHalfExtents({ x: 1000, y: 0.5, z: 2000 });
            }
        }
        const p = chassis.translation();
        return {
            lateral: p.x - startX,
            maxLateral,
            yaw: forwardYaw(chassis.rotation()) - startYaw,
            maxYaw,
            speed: Math.hypot(chassis.linvel().x, chassis.linvel().z),
            y: p.y
        };
    }

    const deg = r => (r * 180 / Math.PI).toFixed(0);

    console.log('=== standing still ===');
    const still = run(1, 6, 0, false);
    console.log('  right: yaw ' + deg(still.yaw) + ' deg  lateral ' + still.lateral.toFixed(2));
    const stillLeft = run(-1, 6, 0, false);
    console.log('  left:  yaw ' + deg(stillLeft.yaw) + ' deg  lateral ' + stillLeft.lateral.toFixed(2));

    console.log('=== driving away ===');
    const right = run(1, 10, 100, true);
    console.log('  right: yaw ' + deg(right.yaw) + ' deg  lateral ' + right.lateral.toFixed(2) +
        '  speed ' + Math.round(right.speed * 2.23694 / 2) + ' mph');
    const left = run(-1, 10, 100, true);
    console.log('  left:  yaw ' + deg(left.yaw) + ' deg  lateral ' + left.lateral.toFixed(2));
    const centre = run(0, 10, 100, true);
    console.log('  centre: yaw ' + deg(centre.yaw) + ' deg  lateral ' + centre.lateral.toFixed(2));
    const half = run(0.5, 10, 100, true);
    console.log('  half:  yaw ' + deg(half.yaw) + ' deg  lateral ' + half.lateral.toFixed(2));
    console.log();

    // The mouse on the right asks for a heading to the right, so the
    // nose must swing that way.
    check(right.yaw < -0.05,
        'pointing the mouse right swings the nose right',
        'yaw=' + deg(right.yaw) + ' deg');
    check(left.yaw > 0.05,
        'pointing the mouse left swings the nose left',
        'yaw=' + deg(left.yaw) + ' deg');
    // It must be a real movement, not a nudge.
    check(Math.abs(right.yaw) > 0.25,
        'the swing is a real turn',
        'yaw=' + deg(right.yaw) + ' deg');
    // It must not swing past the point it was asked for.
    const asked = MOUSE_PUSH_ANGLE;
    check(Math.abs(right.yaw) <= asked + 0.05,
        'the nose does not swing past the point it was asked for',
        'yaw=' + deg(right.yaw) + ' deg, asked for ' + deg(asked) + ' deg');
    check(Math.abs(right.maxYaw) <= asked + 0.05,
        'the nose never swings past the point at any moment',
        'max=' + deg(right.maxYaw) + ' deg');
    // It has to be proportional.
    check(Math.abs(half.yaw) < Math.abs(right.yaw) * 0.85,
        'a smaller mouse offset turns less',
        'half=' + deg(half.yaw) + ' deg  full=' + deg(right.yaw) + ' deg');
    // The mouse in the middle must do nothing.
    check(Math.abs(centre.yaw) < 0.02,
        'the mouse in the middle pushes nowhere',
        'yaw=' + deg(centre.yaw) + ' deg');
    check(Math.abs(centre.lateral) < 1,
        'the mouse in the middle slides the aircraft nowhere',
        'lateral=' + centre.lateral.toFixed(2));
    // And the aircraft must actually travel across the runway.
    check(Math.abs(right.lateral) > 50,
        'the aircraft really travels across the runway',
        'lateral=' + right.lateral.toFixed(1) + ' units');
    // It must stay on the ground.
    check(right.y > -0.1 && right.y < 0.5,
        'the aircraft stays on the ground while it turns',
        'y=' + right.y.toFixed(3));

    console.log();
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();
