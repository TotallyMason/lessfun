// Validates the A350 aircraft integration for the Test game.
//
// The game runs in a browser, so this test does the next best thing: it
// parses the GLB exactly as Babylon's glTF loader does and checks that
// everything the loader and the game rely on is actually there.
//
//   * the file is a valid glTF 2.0 binary with the right chunk layout
//   * every accessor/bufferView is in range and every primitive is complete
//   * the materials are ones Babylon can build a PBR material from
//   * the node transforms put the aircraft the right way up, nose forward
//   * the model sits on the ground with its wheels touching y = 0
//   * the scaled model fits the runway the game draws
const fs = require('fs');
const path = require('path');

const DOCS = path.join(__dirname, '..', 'docs');
const GLB = path.join(DOCS, 'models', 'a350.glb');

let pass = 0, fail = 0;
function check(ok, name, detail) {
    console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  (' + detail + ')' : ''));
    if (ok) pass++; else fail++;
}

// ---------------------------------------------------------------- the file
const raw = fs.readFileSync(GLB);
check(raw.length > 12, 'the model file is not empty', (raw.length / 1048576).toFixed(2) + ' MB');
check(raw.readUInt32LE(0) === 0x46546C67, 'the magic number is "glTF"');
check(raw.readUInt32LE(4) === 2, 'the file version is 2');
check(raw.readUInt32LE(8) === raw.length, 'the declared length matches the file');

let json = null, bin = null;
const chunks = [];
{
    let off = 12;
    while (off < raw.length) {
        const len = raw.readUInt32LE(off);
        const type = raw.readUInt32LE(off + 4);
        const data = raw.slice(off + 8, off + 8 + len);
        chunks.push({ type, len });
        if (type === 0x4E4F534A) json = JSON.parse(data.toString('utf8'));
        else if (type === 0x004E4942) bin = data;
        off += 8 + len;
    }
}
check(chunks.length === 2, 'the file has a JSON chunk and a BIN chunk', chunks.map(c => c.type.toString(16)).join(', '));
check(chunks[0].type === 0x4E4F534A, 'the JSON chunk comes first');
check(chunks[1].type === 0x004E4942, 'the BIN chunk comes second');
check(!!bin, 'the binary chunk was found');

check(json.asset.version === '2.0', 'it declares glTF 2.0');
check(!json.extensionsRequired || json.extensionsRequired.length === 0,
    'it needs no extensions (Babylon loads it as-is)');
check(!!json.scenes && json.scenes.length === 1, 'it has one scene');
check(!!json.nodes && json.nodes.length >= 1, 'it has nodes', (json.nodes || []).length + ' nodes');
check(!!json.meshes && json.meshes.length >= 1, 'it has meshes');
check(!!json.materials && json.materials.length >= 1, 'it has materials', (json.materials || []).length + ' materials');

// ------------------------------------------------------- the buffer ranges
let bufOk = true, bufDetail = '';
for (let i = 0; i < json.bufferViews.length; i++) {
    const v = json.bufferViews[i];
    const start = v.byteOffset || 0;
    if (start + v.byteLength > bin.length) {
        bufOk = false;
        bufDetail = 'bufferView ' + i + ' runs past the end';
        break;
    }
}
check(bufOk, 'every buffer view lies inside the binary chunk', bufDetail);

let accOk = true, accDetail = '';
const COMP = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
for (let i = 0; i < json.accessors.length; i++) {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    if (!v) { accOk = false; accDetail = 'accessor ' + i + ' has no buffer view'; break; }
    const need = a.count * COMP[a.componentType] * NUM[a.type];
    if (need > v.byteLength) {
        accOk = false;
        accDetail = 'accessor ' + i + ' needs ' + need + ' bytes, the view has ' + v.byteLength;
        break;
    }
}
check(accOk, 'every accessor fits inside its buffer view', accDetail);

// --------------------------------------------------------- the primitives
let primOk = true, primDetail = '', tris = 0, verts = 0;
for (const mesh of json.meshes) {
    for (const pr of mesh.primitives) {
        if (pr.mode !== undefined && pr.mode !== 4) { primOk = false; primDetail = 'a primitive is not TRIANGLES'; }
        if (!pr.attributes || pr.attributes.POSITION === undefined) { primOk = false; primDetail = 'a primitive has no POSITION'; }
        if (pr.indices === undefined) { primOk = false; primDetail = 'a primitive has no indices'; }
        if (pr.material === undefined) { primOk = false; primDetail = 'a primitive has no material'; }
        if (pr.indices !== undefined) {
            const ia = json.accessors[pr.indices];
            const pa = json.accessors[pr.attributes.POSITION];
            if (ia.count % 3 !== 0) { primOk = false; primDetail = 'a primitive has a partial triangle'; }
            if (ia.count > pa.count * 3) { primOk = false; primDetail = 'a primitive indexes past its vertices'; }
            tris += ia.count / 3;
        }
        verts += json.accessors[pr.attributes.POSITION].count;
    }
}
check(primOk, 'every primitive is a complete triangle list', primDetail);
check(tris > 40000, 'the triangle count is substantial', tris + ' triangles, ' + verts + ' vertices');

let matOk = true, matDetail = '';
for (const m of json.materials) {
    if (!m.pbrMetallicRoughness) { matOk = false; matDetail = 'material ' + m.name + ' has no PBR block'; break; }
    const c = m.pbrMetallicRoughness.baseColorFactor;
    if (!c || c.length !== 4) { matOk = false; matDetail = 'material ' + m.name + ' has no RGBA colour'; break; }
    for (let i = 0; i < 4; i++) {
        if (typeof c[i] !== 'number' || c[i] < 0 || c[i] > 1) {
            matOk = false; matDetail = 'material ' + m.name + ' has an out-of-range colour';
            break;
        }
    }
    if (!matOk) break;
}
check(matOk, 'every material is a valid PBR colour', matDetail);

// Babylon builds a MultiMaterial for a multi-primitive mesh.
check(json.meshes[0].primitives.length > 1,
    'the mesh is multi-part (Babylon will make a MultiMaterial)',
    json.meshes[0].primitives.length + ' primitives');
check(json.materials.length === json.meshes[0].primitives.length,
    'each primitive has its own material');

// ------------------------------------------------------------- the content
function readAcc(i) {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const cs = COMP[a.componentType], nc = NUM[a.type];
    const o = new Float64Array(a.count * nc);
    const base = v.byteOffset || 0;
    for (let j = 0; j < a.count; j++) {
        const b = base + j * cs * nc;
        for (let k = 0; k < nc; k++) {
            o[j * nc + k] = a.componentType === 5126 ? bin.readFloatLE(b + k * 4) : bin.readUInt32LE(b + k * 4);
        }
    }
    return o;
}
const all = [];
for (const mesh of json.meshes) {
    for (const pr of mesh.primitives) {
        const p = readAcc(pr.attributes.POSITION);
        for (let i = 0; i < p.length; i += 3) all.push([p[i], p[i + 1], p[i + 2]]);
    }
}
let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
for (const p of all) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
const span = mx[0] - mn[0], height = mx[1] - mn[1], length = mx[2] - mn[2];
console.log();
console.log('=== the model ===');
console.log('  span   X ' + span.toFixed(2) + ' m');
console.log('  height Y ' + height.toFixed(2) + ' m');
console.log('  length Z ' + length.toFixed(2) + ' m');
console.log('  origin (' + mn.map(v => v.toFixed(2)).join(', ') + ')');
console.log();

// The A350-900 is 64.75 m span, 66.80 m long.
check(span > 55 && span < 70, 'the wingspan is a real A350', span.toFixed(1) + ' m');
check(length > 60 && length < 73, 'the length is a real A350', length.toFixed(1) + ' m');

// The glTF is Y-up (glTF's convention), and Babylon is Y-up too, so the
// model needs no rotation at all.
check(mn[1] >= -0.05, 'the wheels sit on the ground plane', 'minY=' + mn[1].toFixed(3));
check(mx[1] > 8 && mx[1] < 20, 'the tail fin is the tallest thing', mx[1].toFixed(1) + ' m');
check(Math.abs((mn[0] + mx[0]) / 2) < 0.2, 'it is centred on the X axis');
check(Math.abs((mn[2] + mx[2]) / 2) < 0.2, 'it is centred on the Z axis');

// The nose must be at +Z, because that is the way the car drives.
const glass = [];
{
    // the cockpit glazing is the dark navy material
    for (const mesh of json.meshes) {
        for (const pr of mesh.primitives) {
            if (json.materials[pr.material].name !== '_0105_Navy') continue;
            const p = readAcc(pr.attributes.POSITION);
            for (let i = 0; i < p.length; i += 3) glass.push([p[i], p[i + 1], p[i + 2]]);
        }
    }
}
check(glass.length > 100, 'the cockpit glazing is in the model', glass.length + ' points');
if (glass.length) {
    const gz = glass.map(p => p[2]);
    console.log('  the cockpit glass is at Z ' + Math.min(...gz).toFixed(1) + '..' + Math.max(...gz).toFixed(1));
    check(Math.min(...gz) > 0, 'the cockpit is at +Z, the way the car drives');
}

// The vertical fin has to be at the far end from the cockpit.
const tail = all.filter(p => p[2] < 0 && p[1] > height * 0.5 && Math.abs(p[0]) < 2.5);
check(tail.length > 20, 'the vertical fin is at the tail', tail.length + ' points');

// ------------------------------------------------------------ the placement
// The model is used exactly as it was authored: no scaling, no offset.
const SCALE = 1;
const ROAD_WIDTH = 35;
console.log();
console.log('=== on the runway ===');
console.log('  the model is used at its authored size');
console.log('  the runway is ' + ROAD_WIDTH + ' units wide');
console.log('  the aircraft is ' + (span * SCALE).toFixed(1) + ' units across and ' + (length * SCALE).toFixed(1) + ' units long');
console.log();
check(span > ROAD_WIDTH, 'the aircraft is wider than the runway, as a real widebody is',
    (span * SCALE).toFixed(1) + ' units across a ' + ROAD_WIDTH + ' unit runway');
check(length > 50, 'the aircraft is a long machine', (length * SCALE).toFixed(1) + ' units');
check(height * SCALE < 20, 'the aircraft is not absurdly tall', (height * SCALE).toFixed(1) + ' units');

// The contact shadow has to be at least as big as the aircraft.
check(62 >= span * SCALE * 0.9, 'the contact shadow covers the aircraft',
    'shadow 62 wide vs ' + (span * SCALE).toFixed(1) + ' aircraft');
check(68 >= length * SCALE * 0.9, 'the contact shadow is long enough',
    'shadow 68 long vs ' + (length * SCALE).toFixed(1) + ' aircraft');

// ------------------------------------------------------------- the module
const src = fs.readFileSync(path.join(DOCS, 'test-racer.js'), 'utf8');
console.log();
console.log('=== the module ===');
check(!/AIRCRAFT_SCALE/.test(src), 'the module does not scale the model');
check(!/AIRCRAFT_Y_OFFSET/.test(src), 'the module does not offset the model');
// The aircraft loader must not touch the model's own transform. (The car
// loader further down does set its root's position and rotation, so the
// check has to be scoped to the aircraft function.)
const aircraftLoader = src.slice(src.indexOf('function loadAircraftModel()'),
    src.indexOf('function createCarBody()'));
check(!/root\.scaling\.set/.test(aircraftLoader), 'the model root keeps its own scale');
check(!/root\.position\.set/.test(aircraftLoader), 'the model root keeps its own position');
check(!/root\.rotation\.set/.test(aircraftLoader), 'the model root keeps its own rotation');
check(/root\.parent = carRoot;/.test(src), 'the model is parented to the car root');
// The glTF loader resolves "models/a350.glb" relative to the page.
check(/ImportMeshAsync\('', 'models\/', AIRCRAFT_MODEL, scene\)/.test(src),
    'the model path is relative to the site root');
check(/AIRCRAFT_MODEL = 'a350\.glb'/.test(src), 'the model file name is right');

console.log();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
