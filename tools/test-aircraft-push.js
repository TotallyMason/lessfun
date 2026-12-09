// Checks the aircraft's mouse-directed push: pointing the mouse to one
// side must push the aircraft that way and swing its nose round, and
// the push must fade out as the aircraft picks up speed.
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
    let MOUSE_PUSH_FORCE = 16000;
    let MOUSE_PUSH_TORQUE = 3000;
    function build() {
        const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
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
                .setMass(980 * MASS_MUL).setFriction(0.7), chassis);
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

    // Pushes the aircraft the way the game does, for `seconds`, with the
    // mouse held at `mouseX` (from -1 to 1).
    //
    // The nose-steering is not a constant torque. It steers *towards*
    // the point: the further the nose is from the direction the mouse is
    // pointing, the harder it turns, and once the nose is pointing the
    // right way the turning stops. Without that the aircraft would spin
    // right round.
    function run(mouseX, seconds, startSpeed) {
        const { world, groundBody, groundCollider, chassis, vehicle, groundStart } = build();
        if (startSpeed > 0) {
            chassis.setLinvel({ x: 0, y: 0, z: startSpeed }, true);
        }
        const startX = chassis.translation().x;
        const startYaw = forwardYaw(chassis.rotation());
        let maxLateral = 0;
        for (let step = 0; step < 60 * seconds; step++) {
            const v = chassis.linvel();
            const forwardSpeed = Math.sqrt(v.x * v.x + v.z * v.z);
            const slowFactor = Math.max(0, Math.min(1, 1 - forwardSpeed / 90));
            if (Math.abs(mouseX) > 0.02 && slowFactor > 0) {
                const q = chassis.rotation();
                const yaw = forwardYaw(q);
                const rx = Math.cos(yaw);
                const rz = -Math.sin(yaw);
                // The direction the mouse is pointing, in world terms.
                const wantYaw = yaw + mouseX * 0.6;
                // How far off the nose is from the point, and which way.
                const off = Math.atan2(
                    Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw));
                // The shove is always towards the point.
                const push = Math.abs(mouseX) * slowFactor;
                const t = chassis.translation();
                const nosePoint = { x: t.x + rx * 0.2, y: t.y, z: t.z + rz * 0.2 };
                const pushForce = MOUSE_PUSH_FORCE * MASS_MUL;
                const pushTorque = MOUSE_PUSH_TORQUE * MASS_MUL;
                chassis.applyImpulseAtPoint(
                    { x: rx * Math.sign(mouseX) * push * pushForce / 60, y: 0,
                      z: rz * Math.sign(mouseX) * push * pushForce / 60 },
                    nosePoint, true);
                // The turning moment, scaled by how far off the nose is.
                chassis.applyTorqueImpulse(
                    { x: 0, y: -off * pushTorque / 60, z: 0 }, true);
            }
            vehicle.updateVehicle(1 / 60);
            world.step();
            const p = chassis.translation();
            maxLateral = Math.max(maxLateral, Math.abs(p.x - startX));
            const ci = Math.floor(p.z / 4000);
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
            y: p.y
        };
    }

    console.log('=== pointing the mouse right ===');
    const right = run(1, 3, 0);
    console.log('  lateral: ' + right.lateral.toFixed(2) + '  yaw: ' + right.yaw.toFixed(3) + ' rad');

    console.log('=== pointing the mouse left ===');
    const left = run(-1, 3, 0);
    console.log('  lateral: ' + left.lateral.toFixed(2) + '  yaw: ' + left.yaw.toFixed(3) + ' rad');

    console.log('=== pointing straight ahead ===');
    const centre = run(0, 3, 0);
    console.log('  lateral: ' + centre.lateral.toFixed(2) + '  yaw: ' + centre.yaw.toFixed(3) + ' rad');

    console.log('=== pointing right, already moving fast ===');
    const fast = run(1, 3, 200);
    console.log('  lateral: ' + fast.lateral.toFixed(2) + '  yaw: ' + fast.yaw.toFixed(3) + ' rad');

    console.log('=== torque strengths ===');
    for (const tq of [800, 1200, 1600, 2000, 3000]) {
        MOUSE_PUSH_TORQUE = tq;
        const r = run(1, 3, 0);
        const r10 = run(1, 10, 0);
        console.log('  torque ' + String(tq).padStart(4) +
            '  at 3s: lateral ' + r.lateral.toFixed(2).padStart(6) +
            '  yaw ' + (r.yaw * 180 / Math.PI).toFixed(0).padStart(4) + ' deg' +
            '   at 10s: lateral ' + r10.lateral.toFixed(2).padStart(6) +
            '  yaw ' + (r10.yaw * 180 / Math.PI).toFixed(0).padStart(4) + ' deg');
    }
    console.log('=== push force strengths (torque 800) ===');
    MOUSE_PUSH_TORQUE = 800;
    for (const pf of [4000, 6000, 8000, 12000, 16000, 26000]) {
        MOUSE_PUSH_FORCE = pf;
        const r = run(1, 3, 0);
        const r10 = run(1, 10, 0);
        console.log('  force ' + String(pf).padStart(5) +
            '  at 3s: lateral ' + r.lateral.toFixed(2).padStart(6) +
            '  yaw ' + (r.yaw * 180 / Math.PI).toFixed(0).padStart(4) + ' deg' +
            '   at 10s: lateral ' + r10.lateral.toFixed(2).padStart(7) +
            '  yaw ' + (r10.yaw * 180 / Math.PI).toFixed(0).padStart(4) + ' deg');
    }
    MOUSE_PUSH_FORCE = 16000;
    MOUSE_PUSH_TORQUE = 3000;
    console.log();

    check(right.lateral > 0.5,
        'pointing the mouse right pushes the aircraft right',
        'lateral=' + right.lateral.toFixed(2));
    check(left.lateral < -0.5,
        'pointing the mouse left pushes the aircraft left',
        'lateral=' + left.lateral.toFixed(2));
    check(Math.abs(centre.lateral) < 0.2,
        'pointing straight ahead pushes nowhere',
        'lateral=' + centre.lateral.toFixed(2));
    check(right.yaw < -0.02,
        'the aircraft swings its nose towards the point',
        'yaw=' + (right.yaw * 180 / Math.PI).toFixed(0) + ' deg');
    check(left.yaw > 0.02,
        'the aircraft swings its nose the other way too',
        'yaw=' + (left.yaw * 180 / Math.PI).toFixed(0) + ' deg');
    // It must turn towards the point without spinning right round.
    check(Math.abs(right.yaw) < 1.2,
        'the aircraft turns towards the point without spinning round',
        'yaw=' + (right.yaw * 180 / Math.PI).toFixed(0) + ' deg');
    // The turn has to be noticeable, or the push does nothing.
    check(Math.abs(right.yaw) > 0.08,
        'the turn towards the point is noticeable',
        'yaw=' + (right.yaw * 180 / Math.PI).toFixed(0) + ' deg');
    check(Math.abs(fast.lateral) < Math.abs(right.lateral) * 0.5,
        'the push fades out as the aircraft speeds up',
        'fast=' + fast.lateral.toFixed(2) + ' slow=' + right.lateral.toFixed(2));
    check(right.y > -0.1 && right.y < 0.5,
        'the aircraft stays on the ground while it is pushed',
        'y=' + right.y.toFixed(3));

    console.log();
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();
