// Taken from the soldier range by source/operator-code.mjs. Change it there, or in the list of changes in that script.
// Two skeletons: the Mixamo mocap source and the Character Creator body it drives.
// Both expose rotations as "delta from T-pose in character space", so motion transfers without matching bone axes.
import * as THREE from './three.js';
import { V, Q, X, Y, Z } from './op-util.js';

class Skeleton {
  constructor() { this.B = {}; this.restQ = {}; this.restP = {}; }
  capture() { for (const n in this.B) { this.restQ[n] = this.B[n].getWorldQuaternion(Q()); this.restP[n] = this.B[n].getWorldPosition(V()); } }
  D(n) { return this.B[n].getWorldQuaternion(Q()).multiply(this.restQ[n].clone().invert()); }
  P(n) { return this.B[n].getWorldPosition(V()); }
  setD(n, D) { const b = this.B[n]; b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(D).multiply(this.restQ[n])); }
  /** Bleed the roll of `limb` (about its rest axis) back towards `parent` across its twist bones, so sleeves don't wring at the joint. */
  spread(parent, limb, axis, twists) {
    const Dp = this.D(parent), l = Dp.clone().invert().multiply(this.D(limb)), a = 2 * Math.atan2(l.x * axis.x + l.y * axis.y + l.z * axis.z, l.w), t = Math.atan2(Math.sin(a), Math.cos(a));
    const swing = l.multiply(Q().setFromAxisAngle(axis, -t)); for (const [n, f] of twists) this.setD(n, Dp.clone().multiply(swing).multiply(Q().setFromAxisAngle(axis, t * f)));
  }
  dist(a, b) { return this.restP[a].distanceTo(this.restP[b]); }
}

/** Idle / Walk / Run clips on a bare Mixamo skeleton; never rendered. */
export class Mocap extends Skeleton {
  constructor(gltf) {
    super(); this.root = new THREE.Group(); gltf.scene.rotation.y = Math.PI; this.root.add(gltf.scene);
    gltf.scene.traverse(o => { if (/^mixamorig/.test(o.name)) this.B[o.name.replace(/^mixamorig:?/, '')] = o; });
    this.mixer = new THREE.AnimationMixer(gltf.scene); this.act = {}; for (const c of gltf.animations) this.act[c.name] = this.mixer.clipAction(c);
    this.act.TPose.play(); this.sample(); this.capture(); this.act.TPose.stop(); for (const n of ['Idle', 'Walk', 'Run']) this.act[n].play();
  }
  sample() { this.mixer.update(0); this.root.updateMatrixWorld(true); }
}

const NAMES = { Hips: 'Hip', Spine: 'Waist', Spine1: 'Spine01', Spine2: 'Spine02', Neck: 'NeckTwist01', Head: 'Head' };
for (const i of [1, 2, 3, 4]) NAMES['Pouch' + i] = 'Pouch' + i;
for (const [s, c] of [['Left', 'L_'], ['Right', 'R_']]) {
  Object.assign(NAMES, { [s + 'Shoulder']: c + 'Clavicle', [s + 'Arm']: c + 'Upperarm', [s + 'ForeArm']: c + 'Forearm', [s + 'Hand']: c + 'Hand', [s + 'UpLeg']: c + 'Thigh', [s + 'Leg']: c + 'Calf', [s + 'Foot']: c + 'Foot', [s + 'ToeBase']: c + 'ToeBase', [s + 'Twist1']: c + 'ForearmTwist01', [s + 'Twist2']: c + 'ForearmTwist02',
    [s + 'ArmTwist1']: c + 'UpperarmTwist01', [s + 'ArmTwist2']: c + 'UpperarmTwist02', [s + 'LegTwist1']: c + 'ThighTwist01', [s + 'LegTwist2']: c + 'ThighTwist02', [s + 'ShinTwist2']: c + 'CalfTwist02' });
  for (const [f, g] of [['Thumb', 'Thumb'], ['Index', 'Index'], ['Middle', 'Mid'], ['Ring', 'Ring'], ['Pinky', 'Pinky']]) for (const i of [1, 2, 3]) NAMES[s + 'Hand' + f + i] = c + g + i;
}

export class Body extends Skeleton {
  constructor(gltf) {
    super(); this.model = gltf.scene; this.root = new THREE.Group(); this.root.add(this.model); const cc = {}; let skel;
    this.model.traverse(o => {
      if (o.isBone) cc[o.name.replace(/^CC_Base_/, '').replace(/_\d+$/, '')] = o;
      if (o.isSkinnedMesh) { skel ??= o.skeleton; o.castShadow = o.receiveShadow = true; }
    });
    for (const n in NAMES) { if (!cc[NAMES[n]]) throw Error('missing bone ' + NAMES[n]); this.B[n] = cc[NAMES[n]]; }
    this.root.updateMatrixWorld(true);
    const eyes = cc.L_Eye.getWorldPosition(V()).add(cc.R_Eye.getWorldPosition(V())).multiplyScalar(0.5), headQ = this.B.Head.getWorldQuaternion(Q()), headP = this.P('Head');
    this.bindPose(skel, cc); this.eye = eyes.sub(headP).applyQuaternion(this.B.Head.getWorldQuaternion(Q()).multiply(headQ.invert()));
    this.tPose(); this.capture();
  }
  /** The file is saved mid-idle; rebuild the bind pose. Limb bones carry no weights (their twist children do), so theirs is derived. */
  bindPose(skel, cc) {
    // bind space -> metres, read off the hip: keep its scale, snap its rotation to whole axes
    const h = skel.bones.indexOf(cc.Hip), M = cc.Hip.matrixWorld.clone().multiply(skel.boneInverses[h]), sc = V().setFromMatrixScale(M).x, W = new Map();
    const C = new THREE.Matrix4().makeBasis(...[0, 1, 2].map(i => { const c = V().setFromMatrixColumn(M, i).toArray(), k = c.map(Math.abs).indexOf(Math.max(...c.map(Math.abs))); return V().setComponent(k, Math.sign(c[k]) * sc); }));
    skel.bones.forEach((b, i) => { const e = skel.boneInverses[i].elements; if (Math.abs(e[12]) + Math.abs(e[13]) + Math.abs(e[14]) > 1e-6) W.set(b, C.clone().multiply(skel.boneInverses[i].clone().invert())); });
    for (const s of ['L_', 'R_']) for (const n of ['Thigh', 'Calf', 'Upperarm', 'Forearm']) { const t = cc[s + n + 'Twist01']; W.set(cc[s + n], W.get(t).clone().multiply(t.matrix.clone().invert())); }
    const visit = b => { if (W.has(b)) { b.updateWorldMatrix(true, false); new THREE.Matrix4().copy(b.parent.matrixWorld).invert().multiply(W.get(b)).decompose(b.position, b.quaternion, b.scale); } b.updateMatrix(); b.updateWorldMatrix(true, false); b.children.forEach(visit); };
    visit(skel.bones[0]); this.root.updateMatrixWorld(true);
  }
  /** Polar profile of vest and pouches around the chest axis: radius per height and angle bin, in chest space. */
  scanGear(ref) {
    const H = 0.04, N = 36, g = this.gear = { H, N, y0: -0.36, rows: 12, r: new Float32Array(12 * N) }, v = V(); this.root.updateMatrixWorld(true);
    this.model.traverse(m => {
      if (!m.isSkinnedMesh || !/Plate|Pouches/.test(m.material.name)) return; m.skeleton.update();
      for (let i = 0; i < m.geometry.attributes.position.count; i++) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).sub(ref); const y = Math.floor((v.y - g.y0) / H); if (y < 0 || y >= g.rows) continue;
        const k = y * N + Math.floor((Math.atan2(v.x, v.z) / (2 * Math.PI) + 1) * N) % N; g.r[k] = Math.max(g.r[k], Math.hypot(v.x, v.z));
      }
    });
  }
  /** How deep (metres) a chest-space point sits inside the gear, with bilinear lookup. */
  gearDepth(p, pad = 0) {
    const g = this.gear, y = (p.y - g.y0) / g.H - 0.5; if (y < 0 || y > g.rows - 1) return 0;
    const a = ((Math.atan2(p.x, p.z) / (2 * Math.PI) + 1) * g.N - 0.5) % g.N, y0 = Math.min(g.rows - 2, Math.floor(y)), a0 = Math.floor(a), fy = y - y0, fa = a - a0, R = (i, j) => g.r[i * g.N + (j + g.N) % g.N];
    const r = (R(y0, a0) * (1 - fa) + R(y0, a0 + 1) * fa) * (1 - fy) + (R(y0 + 1, a0) * (1 - fa) + R(y0 + 1, a0 + 1) * fa) * fy; return r ? Math.max(0, r + pad - Math.hypot(p.x, p.z)) * Math.min(1, y, g.rows - 1 - y) : 0;
  }
  turn(n, q) { const b = this.B[n], w = b.getWorldQuaternion(Q()); b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q).multiply(w)); }
  tPose() {
    const point = (a, b, dir) => this.turn(a, Q().setFromUnitVectors(this.P(b).sub(this.P(a)).normalize(), dir));
    for (const [s, sg] of [['Left', 1], ['Right', -1]]) {
      const out = V(sg, 0, 0), down = V(0, -1, 0), footQ = this.B[s + 'Foot'].getWorldQuaternion(Q());
      point(s + 'Arm', s + 'ForeArm', out); point(s + 'ForeArm', s + 'Hand', out); point(s + 'Hand', s + 'HandMiddle1', out);
      const a = this.P(s + 'HandIndex1').sub(this.P(s + 'HandPinky1')).setX(0).normalize(); this.turn(s + 'Hand', Q().setFromUnitVectors(a, Z)); // palm down
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (const i of [1, 2]) point(`${s}Hand${f}${i}`, `${s}Hand${f}${i + 1}`, out);
      point(s + 'UpLeg', s + 'Leg', down); point(s + 'Leg', s + 'Foot', down);
      const f = this.B[s + 'Foot']; this.turn(s + 'Foot', footQ.multiply(f.getWorldQuaternion(Q()).invert())); const t = this.P(s + 'ToeBase').sub(this.P(s + 'Foot')).setY(0).normalize(); this.turn(s + 'Foot', Q().setFromUnitVectors(t, Z));
    }
  }
}
