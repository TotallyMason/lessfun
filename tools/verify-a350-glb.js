// Verifies the converted A350 GLB.
//
// The checks are anchored on features that are unambiguous in the source
// model, so they cannot be fooled by the same ambiguities that confused
// the earlier geometry-only heuristics:
//
//   * the cockpit glazing (_0105_Navy) is the dark glass band at the very
//     front of the fuselage
//   * the nose gear (_0132_LightGray) is the single narrow strut that
//     touches the ground on the centreline
//   * the main gear (__DarkGray_) is the wide bogie further back
//   * the wing is the only 60 m-wide surface
//   * the vertical fin is the tall thin blade at the tail
const fs = require('fs');
const path = require('path');

const GLB = process.argv[2] || path.join(__dirname, '..', 'docs', 'models', 'a350.glb');
const buf = fs.readFileSync(GLB);

let off = 12, json = null, bin = null;
while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const d = buf.slice(off + 8, off + 8 + len);
    if (type === 0x4E4F534A) json = JSON.parse(d.toString('utf8'));
    else if (type === 0x004E4942) bin = d;
    off += 8 + len;
}
function readAcc(i) {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const cs = { 5126: 4, 5125: 4 }[a.componentType];
    const nc = { VEC3: 3, SCALAR: 1 }[a.type];
    const o = new Float64Array(a.count * nc);
    const base = v.byteOffset || 0;
    for (let j = 0; j < a.count; j++) {
        const b = base + j * cs * nc;
        for (let k = 0; k < nc; k++)
            o[j * nc + k] = a.componentType === 5126 ? bin.readFloatLE(b + k * 4) : bin.readUInt32LE(b + k * 4);
    }
    return o;
}

let pass = 0, fail = 0;
function check(ok, name, detail) {
    console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  (' + detail + ')' : ''));
    if (ok) pass++; else fail++;
}

console.log('glTF version ' + json.asset.version);
console.log('meshes ' + json.meshes.length + '  primitives ' + json.meshes[0].primitives.length +
    '  materials ' + json.materials.length + '  accessors ' + json.accessors.length);
console.log();

// --- gather the vertices per material ---
const byMat = new Map();
for (const pr of json.meshes[0].primitives) {
    const mat = json.materials[pr.material].name;
    if (!byMat.has(mat)) byMat.set(mat, []);
    const p = readAcc(pr.attributes.POSITION);
    for (let i = 0; i < p.length; i += 3) byMat.get(mat).push([p[i], p[i + 1], p[i + 2]]);
}
const allPos = [];
for (const pts of byMat.values()) for (const p of pts) allPos.push(p);

function bounds(pts) {
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    return { mn, mx };
}
const B = bounds(allPos);
const span = B.mx[0] - B.mn[0];
const hgt = B.mx[1] - B.mn[1];
const len = B.mx[2] - B.mn[2];
console.log('=== bounds ===');
console.log('  span   X ' + span.toFixed(2) + ' m');
console.log('  height Y ' + hgt.toFixed(2) + ' m');
console.log('  length Z ' + len.toFixed(2) + ' m');
console.log('  origin (' + B.mn.map(v => v.toFixed(2)).join(', ') + ') .. (' + B.mx.map(v => v.toFixed(2)).join(', ') + ')');
console.log();

// A real A350-900: 64.75 m span, 66.80 m long, 17.05 m tall.
console.log('=== proportions vs the real A350-900 ===');
console.log('  span/length  model ' + (span / len).toFixed(2) + '  real 0.97');
console.log('  length/span model ' + (len / span).toFixed(2) + '  real 1.03');
check(span / len > 0.80 && span / len < 1.10, 'the proportions are close to the real aircraft');
check(Math.abs(len - 66.8) < 6, 'the length is about right', len.toFixed(1) + ' m vs 66.8 m');
check(Math.abs(span - 64.75) < 8, 'the wingspan is about right', span.toFixed(1) + ' m vs 64.75 m');
console.log();

// --- the cockpit glass: the frontmost dark band on the centreline ---
const cockpit = byMat.get('_0105_Navy') || [];
check(cockpit.length > 100, 'the cockpit glazing is present', cockpit.length + ' points');
if (cockpit.length) {
    const cb = bounds(cockpit);
    console.log('  the cockpit glass is at Z ' + cb.mn[2].toFixed(1) + '..' + cb.mx[2].toFixed(1) +
        ' of ' + B.mn[2].toFixed(1) + '..' + B.mx[2].toFixed(1));
    check(cb.mn[2] > len * 0.25, 'the cockpit is at the FRONT (+Z)',
        'cockpit starts at Z=' + cb.mn[2].toFixed(1));
}
console.log();

// --- the nose gear: the narrow centreline strut at the ground ---
const noseGear = byMat.get('_0132_LightGray') || [];
check(noseGear.length > 20, 'the nose gear is present', noseGear.length + ' points');
if (noseGear.length) {
    const gb = bounds(noseGear);
    console.log('  the nose gear is at Z ' + gb.mn[2].toFixed(1) + '..' + gb.mx[2].toFixed(1) +
        '  x ' + gb.mn[0].toFixed(2) + '..' + gb.mx[0].toFixed(2));
    check(gb.mn[2] > len * 0.25, 'the nose gear is at the FRONT (+Z)',
        'nose gear at Z=' + gb.mn[2].toFixed(1));
    check(gb.mx[0] - gb.mn[0] < 1.0, 'the nose gear is narrow', (gb.mx[0] - gb.mn[0]).toFixed(2) + ' m');
}
console.log();

// --- the main gear: the wide bogie ---
const mainGear = byMat.get('__DarkGray_') || [];
if (mainGear.length) {
    const mb = bounds(mainGear);
    console.log('  the main gear is at Z ' + mb.mn[2].toFixed(1) + '..' + mb.mx[2].toFixed(1) +
        '  x ' + mb.mn[0].toFixed(1) + '..' + mb.mx[0].toFixed(1));
    check(mb.mx[0] > 4, 'the main bogies are wide', 'out to ' + mb.mx[0].toFixed(1) + ' m');
}
console.log();

// --- the wings ---
const wing = allPos.filter(p => Math.abs(p[0]) > 8);
check(wing.length > 100, 'the wings are present', wing.length + ' points outboard of 8 m');
if (wing.length) {
    // The planform: at each spanwise station, the wing's Z extent. A
    // swept wing's tips sit further AFT than its root, so with the nose
    // at +Z the tips must have a LOWER Z.
    console.log('  the wing planform (Z extent by |X|):');
    const stations = [];
    for (const xr of [8, 12, 16, 20, 24, 28, 30]) {
        const sl = wing.filter(p => Math.abs(Math.abs(p[0]) - xr) < 1.0 && p[1] > 3.0);
        if (!sl.length) continue;
        const zs = sl.map(p => p[2]);
        stations.push({ xr, lo: Math.min(...zs), hi: Math.max(...zs) });
        console.log('    |x|=' + String(xr).padStart(2) + ' m -> Z ' +
            stations[stations.length - 1].lo.toFixed(1).padStart(6) + '..' +
            stations[stations.length - 1].hi.toFixed(1).padStart(6));
    }
    if (stations.length >= 2) {
        const root = stations[0], tip = stations[stations.length - 1];
        check(tip.lo < root.lo - 2, 'the wings sweep backwards',
            'the tips are ' + (root.lo - tip.lo).toFixed(1) + ' m further aft than the root');
        // The chord narrows towards the tip. The very root merges into the
        // fuselage, so compare the first and last stations.
        check(root.hi - root.lo > tip.hi - tip.lo, 'the wing tapers towards the tip',
            'chord ' + (root.hi - root.lo).toFixed(1) + ' m at |x|=' + root.xr +
            ' m, ' + (tip.hi - tip.lo).toFixed(1) + ' m at |x|=' + tip.xr + ' m');
    }
}
console.log();

// --- the vertical fin: the tall thin blade at the TAIL ---
// The tail end of the aircraft carries the fin. It rises well above the
// fuselage and is narrow in X. The dorsal fairing over the wing root is
// also tall and thin, so we look at the tail half of the aircraft only
// (the tail is the -Z end, opposite the cockpit).
let finZ = null;
{
    const tailHalf = allPos.filter(p => p[2] < 0);
    const tall = tailHalf.filter(p => p[1] > hgt * 0.55);
    const thin = tall.filter(p => Math.abs(p[0]) < 2.5);
    if (thin.length > 20) {
        const tb = bounds(thin);
        finZ = (tb.mn[2] + tb.mx[2]) / 2;
        console.log('  the fin blade is at Z ' + finZ.toFixed(1) + ' of ' + B.mn[2].toFixed(1) + '..' + B.mx[2].toFixed(1) +
            '  (height up to ' + Math.max(...thin.map(p => p[1])).toFixed(2) + ' m)');
        check(finZ < 0, 'the vertical fin is at the TAIL (-Z)', 'fin at Z=' + finZ.toFixed(1));
    } else {
        check(false, 'the vertical fin is a thin blade on the centreline', thin.length + ' points');
    }
}
console.log();

// --- the fuselage ---
const fuselage = byMat.get('_0128_White') || [];
if (fuselage.length) {
    const fb = bounds(fuselage);
    console.log('  the fuselage spans Z ' + fb.mn[2].toFixed(1) + '..' + fb.mx[2].toFixed(1) +
        '  x ' + fb.mn[0].toFixed(1) + '..' + fb.mx[0].toFixed(1));
    // The nose tapers to a point. Measure the fuselage only: the wings
    // also reach the front of the aircraft, so exclude anything outboard
    // of |x| = 9 m (only the wing goes that far).
    const widthAt = (z, band) => {
        const sl = allPos.filter(p => Math.abs(p[2] - z) < band && Math.abs(p[0]) < 9);
        if (!sl.length) return 0;
        const xs = sl.map(p => Math.abs(p[0]));
        return Math.max(...xs) * 2;
    };
    // The tip of the nose is the point furthest forward that is not a
    // wing tip: measure just behind the very front of the model.
    const tip = widthAt(B.mx[2] - 0.6, 0.6);
    const behind = widthAt(B.mx[2] - 5.0, 1.0);
    console.log('  the fuselage width: 5 m behind the tip ' + behind.toFixed(2) +
        ' m, at the tip ' + tip.toFixed(2) + ' m');
    check(tip < behind * 0.75, 'the nose tapers to a point',
        tip.toFixed(2) + ' m vs ' + behind.toFixed(2) + ' m');
}
console.log();

// --- the ground ---
const minY = B.mn[1];
check(Math.abs(minY) < 0.05, 'the wheels sit on the ground plane', 'minY=' + minY.toFixed(3));

const ground = allPos.filter(p => p[1] < 2.3);
check(ground.length > 100, 'the landing gear is present', ground.length + ' points near the ground');
const gearSpread = ground.length ? Math.max(...ground.map(p => p[2])) - Math.min(...ground.map(p => p[2])) : 0;
check(gearSpread > 10, 'the gear is spread along the fuselage', gearSpread.toFixed(1) + ' m');
const gearWidth = ground.length ? Math.max(...ground.map(p => Math.abs(p[0]))) : 0;
check(gearWidth > 3, 'the main bogies are wide', 'out to ' + gearWidth.toFixed(1) + ' m');
console.log();

// --- centred ---
check(Math.abs((B.mn[0] + B.mx[0]) / 2) < 0.2, 'it is centred on the X axis');
check(Math.abs((B.mn[2] + B.mx[2]) / 2) < 0.2, 'it is centred on the Z axis');

// --- integrity ---
const tris = json.meshes[0].primitives.reduce((a, p) => a + json.accessors[p.indices].count / 3, 0);
check(tris > 40000, 'the triangle count is sane', tris + ' tris');
check(json.meshes[0].primitives.every(p => p.material !== undefined && json.materials[p.material]),
    'every primitive has a material');
check(json.materials.every(m => m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor),
    'every material has a base colour');

console.log();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
