// Static regression checks for the Test aircraft's flight HUD.
// The physics suites cover flight behaviour; these checks make sure the
// instruments stay wired to the same values and the HUD remains Test-only.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'docs/app.js'), 'utf8');
const racer = fs.readFileSync(path.join(root, 'docs/test-racer.js'), 'utf8');
const redline = fs.readFileSync(path.join(root, 'docs/babylon-racer.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'docs/style.css'), 'utf8');

let pass = 0;
let fail = 0;
function check(ok, label) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label);
}
function occurrences(source, text) {
    return source.split(text).length - 1;
}

for (const id of ['g3dAirspeed', 'g3dAltitude', 'g3dVerticalSpeed', 'g3dFlightStatus']) {
    check(occurrences(app, 'id="' + id + '"') === 1, id + ' appears once in the Test HUD');
    check(racer.includes("setText('" + id + "'"), id + ' is updated by the Test racer');
}
check(racer.includes('flightAirspeed * 2.23694 / SPEED_SCALE'),
    'airspeed uses the racer speed scale');
check(racer.includes('flightGroundSpeed >= AIRCRAFT_ROTATE_SPEED') &&
    racer.includes('ROTATE AT 134 MPH'),
    'the rotation prompt uses the real rotation threshold');
check(racer.includes('Math.abs(flightAoa) > AIRCRAFT_STALL_AOA') &&
    css.includes('.g3d-flight-status.is-stall'),
    'the stall warning uses the wing stall angle and has a warning style');
check(racer.includes('var aircraftNoseCone = null;') &&
    racer.includes('track(aircraftNoseCone);') &&
    !racer.includes('FEATURES.aircraft && noseCone'),
    'the nose cone is scoped, parented and disposed with the aircraft');
check(!redline.includes('g3dFlightStatus') && !redline.includes('g3dVerticalSpeed'),
    'Redline GT does not contain the Test flight HUD');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
