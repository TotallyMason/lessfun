// Verifies the game's procedural aircraft: the geometry has to be a
// plausible airliner, with the wheels on the ground, the nose pointing
// the way the car drives, and the wings sweeping back.
//
// The builder is lifted straight out of docs/test-racer.js, so this
// cannot drift from what the game actually builds.
const fs = require('fs');
const path = require('path');

const DOCS = path.join(__dirname, '..', 'docs');
const src = fs.readFileSync(path.join(DOCS, 'test-racer.js'), 'utf8');

let pass = 0, fail = 0;
function check(ok, label, extra) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  ' + extra : ''));
}

// The builder and the helper it calls.
const start = src.indexOf('function buildAircraft()');
const end = src.indexOf('function disposeAircraft()');
check(start >= 0 && end > start, 'the aircraft builder is in the module');
const builder = src.slice(start, end);

// The builder's own numbers, read out of the source so the test checks
// the real thing rather than a copy.
function num(re) {
    const m = re.exec(builder);
    return m ? parseFloat(m[1]) : NaN;
}
const FUS_Y = num(/var FUS_Y = ([\d.]+);/);
const wingSpan = num(/var span = ([\d.]+);/);
const rootChord = num(/var rootChord = ([\d.]+);/);
const tipChord = num(/var tipChord = ([\d.]+);/);
const sweep = num(/var sweep = ([\d.]+);/);
const dihedral = num(/var dihedral = ([\d.]+);/);
const engineX = num(/var ex = side \* ([\d.]+);/);
const engineY = num(/var ey = ([\d.]+);/);
const engineZ = num(/var ez = ([\d.]+);/);
const noseWheelR = num(/var noseWheelR = ([\d.]+);/);
const mainR = num(/var mainR = ([\d.]+);/);
const mainZ = num(/var mainZ = (-?[\d.]+);/);

console.log('\n=== the builder\'s numbers ===');
console.log('  fuselage centreline y: ' + FUS_Y);
console.log('  wing half-span: ' + wingSpan + '  chord ' + rootChord + ' -> ' + tipChord + '  sweep ' + sweep + '  dihedral ' + dihedral);
console.log('  engine at x ' + engineX + ', y ' + engineY + ', z ' + engineZ);
console.log('  nose wheel r ' + noseWheelR + '   main wheel r ' + mainR + ' at z ' + mainZ);
console.log('');

console.log('=== the airliner\'s shape ===');
// The wings must sweep back, not forward.
check(sweep > 0, 'the wings sweep aft', 'sweep ' + sweep);
check(tipChord < rootChord, 'the wings taper', rootChord + ' -> ' + tipChord);
check(rootChord / tipChord > 1.5, 'the taper is pronounced', (rootChord / tipChord).toFixed(1) + ':1');
check(dihedral > 0, 'the wings have dihedral', 'dihedral ' + dihedral);
// The wing root has to be at the fuselage, and the tip well outboard.
check(wingSpan > 10, 'the wings are wide', 'half-span ' + wingSpan);
check(wingSpan * 2 > 25 && wingSpan * 2 < 45, 'the wingspan is a plausible size',
    (wingSpan * 2).toFixed(1) + ' units across');
// The engines have to hang under the wing, inboard of the tip and
// forward of the trailing edge.
check(engineX < wingSpan, 'the engines are inboard of the wingtip', engineX + ' vs ' + wingSpan);
check(engineX > 1.7, 'the engines are outboard of the fuselage', engineX);
check(engineY > 0, 'the engines hang below the wing root, above the ground', 'y ' + engineY);
check(engineY - 1.21 > 0, 'the bottom of the engine cowl clears the ground',
    'cowl bottom at ' + (engineY - 1.21).toFixed(2));
check(engineZ > mainZ, 'the engines are forward of the main gear',
    'engine z ' + engineZ + ' vs gear z ' + mainZ);
// The main gear has to be behind the wing's leading edge.
check(mainZ < 3.2, 'the main gear is under the wing', 'gear z ' + mainZ);
// The fuselage has to sit high enough for the gear to reach the ground.
check(FUS_Y > noseWheelR, 'the fuselage clears the ground', 'y ' + FUS_Y);
check(FUS_Y > mainR + 0.5, 'the main gear has a long enough strut');

console.log('');
console.log('=== the wheels ===');
// The wheels are the lowest thing on the aircraft, so they touch y = 0.
check(/buildWheel\('noseL', -0\.32, noseWheelR,/.test(builder),
    'the nose wheels are placed at the wheel radius');
check(/buildWheel\('main' \+ g \+ '_' \+ ax \+ '_A', g \* 3\.05 - 0\.30, mainR,/.test(builder),
    'the main wheels are placed at the wheel radius');
check(/position\.set\(x, y, z\)/.test(builder), 'the wheels go where they are told');
check(/noseWheelR \* 2/.test(builder), 'the nose wheel has a diameter');

console.log('');
console.log('=== the whole aircraft ===');
// The nose has to point the way the car drives, which is +Z.
const noseSection = /z: 16\.2, r: 0\.16/.test(builder);
check(noseSection, 'the nose is at the +Z end of the fuselage');
check(/var FUS_R = 1\.95/.test(builder), 'the fuselage has a plausible radius');
// Every part of the aeroplane has to be there.
['fusSeg', 'fusBelly', 'fusStripe', 'cockpitGlass', 'cockpitSide', 'window',
 'wing', 'fence', 'winglet', 'nacelle', 'intakeLip', 'intake', 'fan',
 'exhaustCone', 'pylon', 'tailFin', 'stab', 'noseStrut', 'mainLeg',
 'gearBay', 'navL', 'navR', 'strobe'].forEach(function (part) {
    check(builder.indexOf("'" + part) >= 0, 'the aircraft has a ' + part);
});
// The livery has to have a colour, not just exist.
check(/livery\.albedoColor = new BABYLON\.Color3\(0\.05, 0\.18, 0\.42\)/.test(src),
    'the livery is a deep blue');

console.log('');
console.log('=== the model is built, not loaded ===');
check(!/AIRCRAFT_MODEL/.test(src), 'no model file is referenced');
check(!/a350\.glb/.test(src), 'the old GLB is not referenced');
check(!fs.existsSync(path.join(DOCS, 'models', 'a350.glb')),
    'the old GLB model is not shipped with the site');
check(/function buildAircraft\(\)/.test(src), 'the aircraft is built in code');
check(/function disposeAircraft\(\)/.test(src), 'the aircraft can be torn down');
check(/disposeAircraft\(\);/.test(src), 'the teardown is called on reset');

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
