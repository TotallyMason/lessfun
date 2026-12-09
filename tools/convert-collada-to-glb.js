// Converts the SketchUp Collada A350 into a .glb for Babylon.
//
// SketchUp's export uses a prototype/instance structure: a node may point at
// another node (instance_node) and that referenced node may itself contain
// the real geometry. Rather than trying to reproduce SketchUp's exact
// instancing semantics, this walks every node in <library_nodes>, computes
// each node's *local* transform, and places each geometry by the transform of
// the node that instances it.
//
// The aircraft's own structure (a350-900_2 -> group_0/a350_body_4/...) is
// then recovered by taking the transform chain from the scene root.
//
//   node tools/convert-collada-to-glb.js <source.dae> <output.glb>
//
// The source is the SketchUp Collada export (it may be named .zip even
// though it is not an archive).
const fs = require('fs');

const SRC = process.argv[2] || '/Users/masonwong/Downloads/Untitled.zip';
const OUT = process.argv[3] || '/Users/masonwong/LessFun/docs/models/a350.glb';

const s = fs.readFileSync(SRC, 'utf8');

// ---------------- XML tree ----------------
const root = { tag: '#root', attrs: {}, children: [] };
{
    const stack = [root];
    const tagRe = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*"[^"]*")*)\s*(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g;
    let m;
    while ((m = tagRe.exec(s)) !== null) {
        const [full, closing, tag, attrStr, selfClose] = m;
        if (full.startsWith('<?') || full.startsWith('<!--')) continue;
        if (closing) { if (stack.length > 1) stack.pop(); continue; }
        const attrs = {};
        for (const a of attrStr.matchAll(/([\w.:-]+)\s*=\s*"([^"]*)"/g)) attrs[a[1]] = a[2];
        const node = { tag, attrs, children: [] };
        stack[stack.length - 1].children.push(node);
        if (!selfClose) stack.push(node);
    }
}
function findAll(node, tag, out) {
    out = out || [];
    for (const c of node.children) { if (c.tag === tag) out.push(c); findAll(c, tag, out); }
    return out;
}
function findDirect(node, tag) {
    if (!node) return null;
    return node.children.find(c => c.tag === tag) || null;
}

// ---------------- data ----------------
const srcFloats = new Map();
for (const m of s.matchAll(/<source\b([^>]*id="([^"]*)")[^>]*>([\s\S]*?)<\/source>/g)) {
    const fa = m[3].match(/<float_array[^>]*>([\s\S]*?)<\/float_array>/);
    if (fa) srcFloats.set(m[2], fa[1].trim().split(/\s+/).map(Number));
}
const geomPos = new Map(), geomTris = new Map(), geomSym = new Map();
for (const m of s.matchAll(/<geometry\b([^>]*id="([^"]*)")[^>]*>([\s\S]*?)<\/geometry>/g)) {
    const gid = m[2], body = m[3];
    const v = body.match(/<vertices[^>]*>([\s\S]*?)<\/vertices>/);
    if (v) {
        const p = v[1].match(/<input[^>]*semantic="POSITION"[^>]*source="#([^"]*)"/);
        if (p) geomPos.set(gid, p[1]);
    }
    const tris = [];
    for (const t of body.matchAll(/<triangles\b([^>]*)>([\s\S]*?)<\/triangles>/g)) {
        const mat = (t[1].match(/material="([^"]*)"/) || [, ''])[1];
        const p = t[2].match(/<p>([\s\S]*?)<\/p>/);
        if (!p) continue;
        tris.push({ material: mat, indices: p[1].trim().split(/\s+/).map(Number) });
    }
    geomTris.set(gid, tris);
    const syms = {};
    for (const b of body.matchAll(/<instance_material[^>]*symbol="([^"]*)"[^>]*target="#([^"]*)"/g)) syms[b[1]] = b[2];
    geomSym.set(gid, syms);
}
const instanceSym = new Map();
for (const m of s.matchAll(/<instance_geometry[^>]*url="#([^"]*)"[^>]*>([\s\S]*?)<\/instance_geometry>/g)) {
    const syms = {};
    for (const b of m[2].matchAll(/<instance_material[^>]*symbol="([^"]*)"[^>]*target="#([^"]*)"/g)) syms[b[1]] = b[2];
    instanceSym.set(m[1], syms);
}
const matColour = new Map();
for (const m of s.matchAll(/<material\b([^>]*id="([^"]*)"[^>]*name="([^"]*)")[^>]*>([\s\S]*?)<\/material>/g)) {
    const body = m[4];
    let rgba = [0.8, 0.8, 0.8, 1];
    const dm = body.match(/<diffuse>[\s\S]*?<color[^>]*>([\s\S]*?)<\/color>[\s\S]*?<\/diffuse>/);
    if (dm) {
        const v = dm[1].trim().split(/\s+/).map(Number);
        if (v.length >= 3) rgba = [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
    } else {
        const tc = body.match(/<transparent>[\s\S]*?<color[^>]*>([\s\S]*?)<\/color>/);
        if (tc) {
            const v = tc[1].trim().split(/\s+/).map(Number);
            if (v.length >= 3) rgba = [v[0], v[1], v[2], 0.55];
        }
    }
    matColour.set(m[2], { name: m[3], rgba });
}
// Node matrices. These must be attributed by a stack walk over the raw
// source: a regex that scans for a node id and then the next </node> picks
// up the wrong closing tag for nested nodes, which silently applies the
// wrong transform to a whole subtree.
const nodeMatrix = new Map();
{
    const stack = [];
    const re = /<(\/?)node\b([^>]*)>|<matrix[^>]*>([\s\S]*?)<\/matrix>/g;
    let m;
    while ((m = re.exec(s)) !== null) {
        if (m[0].startsWith('<matrix')) {
            const owner = stack[stack.length - 1];
            if (owner) {
                const vals = m[3].trim().split(/\s+/).map(Number);
                if (vals.length === 16 && !nodeMatrix.has(owner)) nodeMatrix.set(owner, vals);
            }
            continue;
        }
        if (m[1] === '/') { stack.pop(); continue; }
        const idm = m[2].match(/id="([^"]*)"/);
        stack.push(idm ? idm[1] : null);
    }
}
const nodeInfo = new Map();
for (const n of findAll(root, 'node')) {
    // A node can instance SEVERAL other nodes. The fuselage node
    // (a350_body_4) instances eleven of them at once - including the
    // vertical fin and the horizontal stabilisers. Keeping only the first
    // silently dropped the whole tail.
    const insts = n.children.filter(c => c.tag === 'instance_node').map(c => c.attrs.url.slice(1));
    const igs = n.children.filter(c => c.tag === 'instance_geometry').map(c => c.attrs.url.slice(1));
    nodeInfo.set(n.attrs.id, {
        name: n.attrs.name || n.attrs.id,
        instanceNodes: insts,
        instanceNode: insts[0] || null,
        instanceGeoms: igs,
        matrix: nodeMatrix.get(n.attrs.id) || null,
        children: n.children.filter(c => c.tag === 'node')
    });
}

// ---------------- matrices ----------------
function matMul(a, b) {
    const r = new Array(16).fill(0);
    for (let c=0;c<4;c++) for (let row=0;row<4;row++) {
        let sum=0; for (let k=0;k<4;k++) sum += a[k*4+row]*b[c*4+k];
        r[c*4+row]=sum;
    }
    return r;
}
function applyMat(m, x, y, z) {
    return [m[0]*x + m[4]*y + m[8]*z + m[12],
            m[1]*x + m[5]*y + m[9]*z + m[13],
            m[2]*x + m[6]*y + m[10]*z + m[14]];
}
const IDENTITY = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

// ---------------- walk ----------------
const M_TO_M = 0.0254;
const parts = [];
const seen = new Set();

function walk(nodeId, parentMat, depth) {
    if (seen.has(nodeId) || depth > 24) return;
    seen.add(nodeId);
    const def = nodeInfo.get(nodeId);
    if (!def) return;
    if (process.env.A350_TRACE) {
        console.log('  '.repeat(depth) + 'visit ' + nodeId + ' (' + def.name + ')' +
            ' geoms=' + def.instanceGeoms.join(',') + (def.instanceNode ? ' inst=' + def.instanceNode : ''));
    }
    const m = def.matrix ? matMul(parentMat, def.matrix) : parentMat;

    for (const gid of def.instanceGeoms) {
        const nums = srcFloats.get(geomPos.get(gid));
        const tris = geomTris.get(gid) || [];
        if (!nums || !tris.length) continue;
        if (process.env.A350_TRACE && /wing|body/.test(def.name + gid)) {
            const sc = [Math.hypot(m[0],m[1],m[2]), Math.hypot(m[4],m[5],m[6]), Math.hypot(m[8],m[9],m[10])];
            console.log('  TRACE ' + def.name + ' geom=' + gid + ' scale=' + sc.map(v=>v.toFixed(3)).join(',') +
                ' translate=' + m[12].toFixed(1) + ',' + m[13].toFixed(1) + ',' + m[14].toFixed(1));
        }
        const positions = [];
        for (let i = 0; i + 2 < nums.length; i += 3) {
            const t = applyMat(m, nums[i], nums[i+1], nums[i+2]);
            positions.push(t[0] * M_TO_M, t[1] * M_TO_M, t[2] * M_TO_M);
        }
        const syms = instanceSym.get(gid) || geomSym.get(gid) || {};
        for (const t of tris) {
            const matId = syms[t.material] || t.material;
            const mat = matColour.get(matId);
            const indices = t.indices.filter(i => i < positions.length / 3);
            if (indices.length < 3) continue;
            parts.push({
                name: def.name, geomId: gid,
                positions: positions.slice(), indices,
                material: mat || { name: 'default', rgba: [0.8, 0.8, 0.8, 1] }
            });
        }
    }
    for (const c of def.children) if (c.attrs.id) walk(c.attrs.id, m, depth + 1);
    for (const instId of def.instanceNodes) {
        // The referenced node carries its own geometry AND its own matrix.
        // Both must compose with the current transform.
        const ref = nodeInfo.get(instId);
        if (ref) {
            const rm = ref.matrix ? matMul(m, ref.matrix) : m;
            // The referenced node's own geometry, at its own transform.
            const savedParent = parentMat;
            parentMat = rm;
            for (const gid of ref.instanceGeoms) {
                const nums = srcFloats.get(geomPos.get(gid));
                const tris = geomTris.get(gid) || [];
                if (!nums || !tris.length) continue;
                const positions = [];
                for (let i = 0; i + 2 < nums.length; i += 3) {
                    const t = applyMat(rm, nums[i], nums[i+1], nums[i+2]);
                    positions.push(t[0] * M_TO_M, t[1] * M_TO_M, t[2] * M_TO_M);
                }
                const syms = instanceSym.get(gid) || geomSym.get(gid) || {};
                for (const t of tris) {
                    const matId = syms[t.material] || t.material;
                    const mat = matColour.get(matId);
                    const indices = t.indices.filter(i => i < positions.length / 3);
                    if (indices.length < 3) continue;
                    parts.push({
                        name: ref.name, geomId: gid,
                        positions: positions.slice(), indices,
                        material: mat || { name: 'default', rgba: [0.8, 0.8, 0.8, 1] }
                    });
                }
            }
            parentMat = savedParent;
            // ...and its children, which sit under the same transform.
            for (const c of ref.children) if (c.attrs.id) walk(c.attrs.id, rm, depth + 1);
        }
    }
}

// Find the scene root: the visual_scene's top-level node with a matrix and
// an instance_node.
const scene = findAll(root, 'visual_scene')[0];
let rootMat = IDENTITY;
let rootNodeId = null;
if (scene) {
    // The scene's nodes are nested inside a wrapper <node name="SketchUp">.
    for (const c of scene.children) {
        if (c.tag !== 'node') continue;
        const inl = findDirect(c, 'instance_node');
        if (inl) {
            const rm = nodeMatrix.get(c.attrs.id);
            rootMat = rm ? matMul(IDENTITY, rm) : IDENTITY;
            rootNodeId = inl.attrs.url.slice(1);
            break;
        }
        // one level deeper (the SketchUp wrapper)
        for (const g of c.children) {
            if (g.tag !== 'node') continue;
            const inl2 = findDirect(g, 'instance_node');
            if (inl2) {
                const rm = nodeMatrix.get(g.attrs.id);
                rootMat = rm ? matMul(IDENTITY, rm) : IDENTITY;
                rootNodeId = inl2.attrs.url.slice(1);
                break;
            }
        }
        if (rootNodeId) break;
    }
}
if (rootNodeId) {
    const ref = nodeInfo.get(rootNodeId);
    const rm = ref && ref.matrix ? matMul(rootMat, ref.matrix) : rootMat;
    if (ref) {
        for (const c of ref.children) if (c.attrs.id) walk(c.attrs.id, rm, 0);
    }
}

console.log('parts:', parts.length, ' triangles:', parts.reduce((a,p)=>a+p.indices.length/3,0));

// If the walk found nothing useful, fall back to every top-level prototype.
if (parts.length < 20) {
    console.log('falling back to walking every node');
    parts.length = 0;
    seen.clear();
    for (const [nid, def] of nodeInfo) {
        if (def.instanceNode && def.children.length === 0) walk(nid, IDENTITY, 0);
    }
    console.log('after fallback: parts', parts.length, ' triangles', parts.reduce((a,p)=>a+p.indices.length/3,0));
}

// ---------------------------------------------------------------------------
// The tail assembly (the vertical fin `tail_350`, the horizontal
// stabilisers `group_7` / `group_8` and the trim parts) is instanced by
// the fuselage node `a350_body_4`, which carries ELEVEN <instance_node>
// children at once. Reading only the first of them silently dropped the
// entire tail, leaving a bare tail cone. The node traversal above now
// handles every instance, so nothing needs recovering by hand here.
// ---------------------------------------------------------------------------


// ---------------- bounds + axis conversion ----------------
let mn=[Infinity,Infinity,Infinity], mx=[-Infinity,-Infinity,-Infinity];
for (const p of parts) for (let i=0;i<p.positions.length;i+=3)
    for (let k=0;k<3;k++){ mn[k]=Math.min(mn[k],p.positions[i+k]); mx[k]=Math.max(mx[k],p.positions[i+k]); }
console.log('bounds (m): X ' + (mx[0]-mn[0]).toFixed(2) + '  Y ' + (mx[1]-mn[1]).toFixed(2) + '  Z ' + (mx[2]-mn[2]).toFixed(2));

// Determine which way the nose points, in the model's own axes
// (X = span, Y = length, Z = height).
//
// The decisive signal is the WING SWEEP. On a swept-wing airliner the
// leading edge moves AFT as you go outboard, so the tip's leading edge
// sits at a lower Y than the root's. The nose is therefore on the side
// the leading edge is furthest from.
//
// This was cross-checked against the source's part names (group_0 is the
// nose section and sits at Y 0..775 in; the cockpit glazing material
// `_0105_Navy` sits at the very front; the vertical fin `tail_350` and
// the horizontal stabilisers `group_7` / `group_8` sit at the back) and
// against a rendered side view of the finished GLB.
function findNoseSide(pts) {
    let mnY = Infinity, mxY = -Infinity, maxZ = -Infinity;
    for (const p of pts) {
        if (p[1] < mnY) mnY = p[1];
        if (p[1] > mxY) mxY = p[1];
        if (p[2] > maxZ) maxZ = p[2];
    }
    const spanX = Math.max(...pts.map(p => Math.abs(p[0]))) * 2;

    // The most-forward point of the wing at each spanwise station.
    const lead = [];
    for (const frac of [0.20, 0.30, 0.40, 0.48]) {
        const xr = spanX * frac;
        const sl = pts.filter(p => Math.abs(Math.abs(p[0]) - xr) < spanX * 0.03 &&
            p[2] > maxZ * 0.30 && p[2] < maxZ * 0.75);
        if (sl.length) lead.push(Math.max(...sl.map(p => p[1])));
    }
    if (lead.length < 2) {
        console.log('  could not measure the wing sweep; assuming the nose is at -Y');
        return false;
    }
    console.log('  wing leading edge by station: ' + lead.map(v => v.toFixed(1)).join(', '));
    // The tip's leading edge is at a LOWER Y than the root's, so the nose
    // is at the HIGH-Y end.
    const tipAft = lead[lead.length - 1] < lead[0];
    console.log('  => the wing tips are ' + (tipAft ? 'AFT' : 'FORWARD') +
        ' of the root, so the nose is at ' + (tipAft ? '+Y' : '-Y'));
    return tipAft;
}

console.log('--- orientation ---');
let allPos = [];
for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) allPos.push([p.positions[i], p.positions[i + 1], p.positions[i + 2]]);
const noseAtPlusY = findNoseSide(allPos);

// model X=span, Y=length, Z=height -> Babylon X=span, Y=height, Z=length
// The nose must end up at +Z, so if the nose is at -Y we flip the length axis.
const FLIP_Z = !noseAtPlusY;

for (const p of parts) for (let i=0;i<p.positions.length;i+=3) {
    const ax=p.positions[i], ay=p.positions[i+1], az=p.positions[i+2];
    p.positions[i] = ax;
    p.positions[i+1] = az;
    p.positions[i+2] = FLIP_Z ? -ay : ay;
}
let mn2=[Infinity,Infinity,Infinity], mx2=[-Infinity,-Infinity,-Infinity];
for (const p of parts) for (let i=0;i<p.positions.length;i+=3)
    for (let k=0;k<3;k++){ mn2[k]=Math.min(mn2[k],p.positions[i+k]); mx2[k]=Math.max(mx2[k],p.positions[i+k]); }
const offX=(mn2[0]+mx2[0])/2, offZ=(mn2[2]+mx2[2])/2, offY=mn2[1];
for (const p of parts) for (let i=0;i<p.positions.length;i+=3) {
    p.positions[i]-=offX; p.positions[i+1]-=offY; p.positions[i+2]-=offZ;
}
console.log('converted: span ' + (mx2[0]-mn2[0]).toFixed(2) + '  height ' + (mx2[1]-mn2[1]).toFixed(2) + '  length ' + (mx2[2]-mn2[2]).toFixed(2) + '  nose +Z (FLIP_Z=' + FLIP_Z + ')');

// ---------------- write glb ----------------
const byMat = new Map();
for (const p of parts) {
    const key = p.material.name + '|' + p.material.rgba.join(',');
    if (!byMat.has(key)) byMat.set(key, { material: p.material, items: [] });
    byMat.get(key).items.push(p);
}
console.log('materials:', byMat.size);

const bufferViews = [], accessors = [], gltfMaterials = [];
const matIndex = new Map();
for (const [key, grp] of byMat) {
    matIndex.set(key, gltfMaterials.length);
    const c = grp.material.rgba;
    gltfMaterials.push({
        name: grp.material.name,
        pbrMetallicRoughness: { baseColorFactor: c, metallicFactor: 0.3, roughnessFactor: 0.5 },
        doubleSided: true
    });
}
const binParts = [];
let binLength = 0;
function addBufferView(arr, target) {
    const bytes = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (binLength % 4)) % 4;
    if (pad) { binParts.push(Buffer.alloc(pad)); binLength += pad; }
    bufferViews.push({ buffer: 0, byteOffset: binLength, byteLength: bytes.length, target });
    binParts.push(bytes); binLength += bytes.length;
    return bufferViews.length - 1;
}
const primitives = [];
for (const [key, grp] of byMat) {
    const positions = [], indices = [];
    let base = 0;
    for (const item of grp.items) {
        positions.push(...item.positions);
        for (const i of item.indices) indices.push(i + base);
        base += item.positions.length / 3;
    }
    const posArr = new Float32Array(positions);
    const idxArr = new Uint32Array(indices);
    const normals = new Float32Array(posArr.length);
    for (let i=0;i<idxArr.length;i+=3) {
        const a=idxArr[i]*3,b=idxArr[i+1]*3,c=idxArr[i+2]*3;
        const ux=posArr[b]-posArr[a],uy=posArr[b+1]-posArr[a+1],uz=posArr[b+2]-posArr[a+2];
        const vx=posArr[c]-posArr[a],vy=posArr[c+1]-posArr[a+1],vz=posArr[c+2]-posArr[a+2];
        const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
        for (const o of [a,b,c]) { normals[o]+=nx; normals[o+1]+=ny; normals[o+2]+=nz; }
    }
    for (let i=0;i<normals.length;i+=3) {
        const l=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
        normals[i]/=l; normals[i+1]/=l; normals[i+2]/=l;
    }
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    for (let i=0;i<posArr.length;i+=3) for(let k=0;k<3;k++){min[k]=Math.min(min[k],posArr[i+k]);max[k]=Math.max(max[k],posArr[i+k]);}
    const vPos=addBufferView(posArr,34962), vNorm=addBufferView(normals,34962), vIdx=addBufferView(idxArr,34963);
    accessors.push({bufferView:vPos,componentType:5126,count:posArr.length/3,type:'VEC3',min,max});
    const aPos=accessors.length-1;
    accessors.push({bufferView:vNorm,componentType:5126,count:normals.length/3,type:'VEC3'});
    const aNorm=accessors.length-1;
    accessors.push({bufferView:vIdx,componentType:5125,count:idxArr.length,type:'SCALAR'});
    const aIdx=accessors.length-1;
    primitives.push({attributes:{POSITION:aPos,NORMAL:aNorm},indices:aIdx,material:matIndex.get(key),mode:4});
}
const gltf = {
    asset:{version:'2.0',generator:'lessfun collada->glb converter'},
    scene:0, scenes:[{nodes:[0],name:'Scene'}],
    nodes:[{name:'a350',mesh:0}],
    meshes:[{name:'a350',primitives}],
    materials:gltfMaterials, accessors, bufferViews,
    buffers:[{byteLength:binLength}]
};
const jsonBuf = Buffer.from(JSON.stringify(gltf),'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
const binBuf = Buffer.concat(binParts);
const binPad = (4 - (binBuf.length % 4)) % 4;
const binPadded = Buffer.concat([binBuf, Buffer.alloc(binPad, 0)]);
gltf.buffers[0].byteLength = binPadded.length;

const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;
const out = Buffer.alloc(total);
out.writeUInt32LE(0x46546C67,0); out.writeUInt32LE(2,4); out.writeUInt32LE(total,8);
let off = 12;
out.writeUInt32LE(jsonPadded.length,off); out.writeUInt32LE(0x4E4F534A,off+4);
jsonPadded.copy(out,off+8); off += 8 + jsonPadded.length;
out.writeUInt32LE(binPadded.length,off); out.writeUInt32LE(0x004E4942,off+4);
binPadded.copy(out,off+8);

fs.mkdirSync(require('path').dirname(OUT),{recursive:true});
fs.writeFileSync(OUT,out);
console.log('wrote ' + OUT + ' (' + (out.length/1024/1024).toFixed(2) + ' MB, ' + primitives.length + ' prims, ' + gltfMaterials.length + ' materials)');
