// Taken from the soldier range by source/operator-code.mjs. Change it there, or in the list of changes in that script.
// Character animation: mocap locomotion (idle/walk/run) -> stride warping -> body poses -> aim layer -> weapon & hand IK.
// Everything is solved in character space (+Z forward, +X left, +Y up) with the root at identity, then placed in the world.
import * as THREE from './three.js';
import { V, Q, X, Y, Z, rx, ry, rz, euler, D2R as R, clamp, lerp, smooth, damp, wrap, dampAngle, approach, basis, Spring, track } from './op-util.js';
import { RELOAD, makeHolster } from './op-weapons.js';
import { Body, Mocap } from './op-rig.js';

const FEET = ['Left', 'Right'], I = Q();
const LEG_REST = basis(V(0, -1, 0), Z).invert();
const ARM_REST = { Left: basis(X, V(0, 0, -1)).invert(), Right: basis(V(-1, 0, 0), V(0, 0, -1)).invert() };
const HAND_REST = { Left: basis(X, V(0, -1, 0)).invert(), Right: basis(V(-1, 0, 0), V(0, -1, 0)).invert() };
const ANKLE = 0.132, WALK = { v: 1.7, len: 1.76 }, RUN = { v: 4.35, len: 3.05 };
const STANCE = {
  rifle: { Left: [0.12, 0.2, -4 * R], Right: [-0.15, -0.19, -48 * R], hip: -32 * R, chest: -44 * R },
  pistol: { Left: [0.15, 0.09, 6 * R], Right: [-0.16, -0.08, -20 * R], hip: -7 * R, chest: -8 * R },
};
// carried rifle, chest space: position, pitch/yaw/roll, then the support hand: roll round the handguard, slide along it, finger yaw
export const CARRY = { relax: [0, -0.09, 0.296, 0.29, 1.16, 0.095, 0.16, 0.05, -0.42], sprint: [-0.1, 0.01, 0.285, -0.32, 0.9, 0.29, -0.15, 0, -0.475] };
// turning on the spot: how far the chest may twist before the feet move, and the most one pair of steps turns
const TURN = { ads: 0.42, ready: 0.55, relax: 0.8, span: 0.95 };
// the rifle as a load in the arms while sprinting: it hangs from the settled chest (steady: how fast that follows, 1/s) and swings on one smooth arc per stride,
// after the shoulders and after each footfall (lag, 1/s). Metres and radians to each side; turn and push: springs for turning and speeding up
export const LOAD = { steady: 3.5, lag: 40, side: 0, yaw: 0.22, roll: 0.09, lift: 0.03, pitch: 0.06, chest: 0.38, sag: 0.02, x: [90, 17], z: [110, 18] };
const SWAP = { put: 0.26, reach: 0.4, dur: 0.74 };
const mixPose = (a, b, t) => { a.p.lerp(b.p, t); a.q.slerp(b.q, t); return a; };

export class Animator {
  constructor(bodyGltf, mocapGltf, world, weapons) {
    this.world = world; this.weapons = weapons; const body = this.body = new Body(bodyGltf), src = this.src = new Mocap(mocapGltf); this.root = body.root; this.B = body.B;
    this.legL = [body.dist('LeftUpLeg', 'LeftLeg'), body.dist('LeftLeg', 'LeftFoot')]; this.armL = [body.dist('LeftArm', 'LeftForeArm'), body.dist('LeftForeArm', 'LeftHand')];
    // Lower-body maths runs in mocap proportions; K, hipUp and ankleUp convert the result to this body.
    this.K = (this.legL[0] + this.legL[1]) / (src.dist('LeftUpLeg', 'LeftLeg') + src.dist('LeftLeg', 'LeftFoot'));
    this.hipUp = [src.restP.Hips.y - src.restP.LeftUpLeg.y, body.restP.Hips.y - body.restP.LeftUpLeg.y]; this.ankleUp = body.restP.LeftFoot.y - ANKLE * this.K;
    this.chestRef = body.restP.LeftArm.clone().add(body.restP.RightArm).multiplyScalar(0.5).add(V(0, -0.086, 0.02)).sub(body.restP.Spine2); if (bodyGltf.kit?.gear) body.gear = bodyGltf.kit.gear; else { body.scanGear(body.restP.Spine2.clone().add(this.chestRef)); if (bodyGltf.kit) bodyGltf.kit.gear = body.gear; } this.palm = [body.dist('LeftHand', 'LeftHandMiddle1') * 0.72, 0.03];
    this.fingers = {};
    for (const s of FEET) {
      const f = V(s == 'Left' ? 1 : -1, 0, 0), fl = f.clone().cross(V(0, -1, 0)); this.fingers[s] = { rest: {} };
      for (const n in this.B) if (n.startsWith(s + 'Hand') && n != s + 'Hand') { const inv = this.B[n].parent.getWorldQuaternion(Q()).invert(); this.fingers[s].rest[n] = { q: this.B[n].quaternion.clone(), flex: fl.clone().applyQuaternion(inv), along: f.clone().applyQuaternion(inv) }; }
    }
    this.holster = weapons.holster ?? makeHolster(); delete weapons.holster; this.root.add(this.holster); this.sway = [1, 2, 3, 4].map(i => [new Spring(150 + i * 14, 9), new Spring(170 + i * 11, 9)]); this.hipV = V(); this.hipA = V();
    for (const k in weapons) this.root.add(weapons[k].group), weapons[k].mag0 = { p: weapons[k].mag.position.clone(), q: weapons[k].mag.quaternion.clone() }, weapons[k].boltZ = weapons[k].bolt.position.z;

    this.bodyYaw = 0; this.phase = 0; this.crawl = 0; this.idleT = 0; this.moveAng = 0; this.rev = false;
    this.w = { move: 0, crouch: 0, prone: 0, air: 0, slide: 0, dive: 0, sprint: 0, ads: 0, relax: 0 };
    this.foot = {}; for (const s of FEET) this.foot[s] = { off: V(), last: V(), q: Q(), plant: { x: 0, z: 0, yaw: 0, head: 0 }, step: null, h: 0 };
    this.goal = 0; this.lead = 'Left'; this.rush = 0; this.wasIdle = false; this.hipDrop = 0; this.vel = V(); this.lean = V(); this.speed = 0;
    this.kick = { z: new Spring(420, 26), p: new Spring(300, 20), y: new Spring(300, 20), r: new Spring(260, 18), body: new Spring(180, 17) };
    this.bounce = new Spring(150, 15); this.swayX = new Spring(120, 13); this.swayY = new Spring(120, 13); this.trigger = 0; this.load = { x: new Spring(...LOAD.x), z: new Spring(...LOAD.z), q: Q(), p: V(), side: 0, lift: 0 };
    this.cur = 'rifle'; this.action = null; this.calm = 9; this.on = {}; this.boltT = 9; this.lastAim = null; this.rm = 1; this.lw = 1; this.reach = {}; this.swivel = {}; this.fore = {}; this.rPole = null; this.off = { p: V(), q: Q(), lp: V(), lq: Q() };
  }
  /** Dithered fade when the camera is pushed into the character. */
  fade(a) {
    if (!this.mats) { const m = new Set(); this.root.traverse(o => o.isMesh && m.add(o.material)); this.mats = [...m].map(m => ({ m, o: m.opacity })); }
    this.root.visible = a > 0.02; const h = a < 0.99; if (h != this.fading) { this.fading = h; for (const { m } of this.mats) { m.alphaHash = h; m.needsUpdate = true; } }
    for (const { m, o } of this.mats) m.opacity = o * a;
  }
  get busy() { return !!this.action; }
  D(n) { return this.body.D(n); }
  P(n) { return this.body.P(n); }
  setD(n, D) { this.body.setD(n, D); }
  toWorld2(v, pos) { return v.clone().applyAxisAngle(Y, this.bodyYaw).add(pos); }
  toWorld(v) { return v.applyAxisAngle(Y, this.bodyYaw).add(this.root.position); }

  /** Two-bone IK. `w` blends back to whatever pose the bones already had. */
  ik(names, L, target, pole, restInv, endD, w = 1) {
    const [a, b, c] = names, keep = w < 0.999 && names.map(n => this.B[n].quaternion.clone());
    const A = this.P(a), d = target.clone().sub(A), dist = clamp(d.length(), 0.12, (L[0] + L[1]) * 0.997); d.normalize();
    const n = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const ca = clamp((L[0] ** 2 + dist ** 2 - L[1] ** 2) / (2 * L[0] * dist), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const u1 = d.clone().multiplyScalar(ca).addScaledVector(n, sa), E = u1.clone().multiplyScalar(L[0]), u2 = d.clone().multiplyScalar(dist).sub(E);
    this.setD(a, basis(u1, n).multiply(restInv));
    const D2 = basis(u2, n).multiply(restInv);
    this.setD(b, D2); this.setD(c, endD);
    if (keep) names.forEach((k, i) => { const q = this.B[k].quaternion, t = q.clone(); q.copy(keep[i]).slerp(t, w); });
  }

  // ---- actions -------------------------------------------------------------------------------------------------
  reload(empty) { if (this.action) return false; this.action = { type: 'reload', t: 0, ...RELOAD[this.cur](empty), empty, done: {} }; this.calm = 0; this.magDrop = null; return true; }
  swap(to) { if (to == this.cur || this.action?.type == 'swap') return false; this.cancel(); this.action = { type: 'swap', t: 0, from: this.cur, to, dur: SWAP.dur }; this.calm = 0; return true; }
  cancel() { if (this.action?.type == 'reload') { if (this.action.done.seat) this.weapons[this.cur].locked = false; this.action = null; this.cut = true; } }
  fire(w) {
    const k = w.recoil, s = Math.random() - 0.5, a = 1 - this.w.ads * 0.3 - this.w.prone * 0.25;
    this.kick.z.v -= k.z * a; this.kick.p.v += k.pitch * 0.13 * a * (0.85 + Math.random() * 0.3); this.kick.y.v += s * 1.1; this.kick.r.v += s * 3; this.kick.body.v += (w.auto ? 0.5 : 0.35);
    this.trigger = 1; this.boltT = 0; this.calm = 0;
  }
  land(v) { this.bounce.v -= clamp(v * 0.34, 0, 2.6); }

  // ---- frame ---------------------------------------------------------------------------------------------------
  /** Stairs: the body rides the line through the treads, not the treads. Returns the player as seen by the animation. */
  ride(dt, s) {
    const h0 = this.world.height(s.pos.x, s.pos.z, s.pos.y + 0.1, 0.12), v = Math.hypot(s.vel.x, s.vel.z), dir = this.path ||= V(0, 0, 1); if (v > 0.5) dir.set(s.vel.x / v, 0, s.vel.z / v);
    const side = k => { let h = h0, a = []; for (let i = 1; i <= 8; i++) { const q = this.world.height(s.pos.x + dir.x * k * i * 0.05, s.pos.z + dir.z * k * i * 0.05, h + 0.37); if (h - q > 0.37) break; a.push(h = q); } while (a.length < 8) a.push(h); return a; };
    const up = side(1), dn = side(-1), avg = (up.reduce((a, b) => a + b, 0) + dn.reduce((a, b) => a + b, 0)) / 16, on = s.grounded && !s.climb && !s.dive && !s.slide && s.stance != 'prone';
    const row = [...dn].reverse().concat(h0, up), edge = Math.max(...row.slice(1).map((h, i) => Math.abs(h - row[i]))); // the sharpest rise in 5 cm: a smooth slope is not a staircase
    this.slope = damp(this.slope || 0, on ? clamp((up[7] - dn[7]) / 0.8, -1, 1) : 0, 10, dt); this.stairs = damp(this.stairs || 0, on ? clamp((edge - 0.06) / 0.1) : 0, 14, dt);
    this.rideW = damp(this.rideW || 0, on ? 1 : 0, on ? 10 : 20, dt); const y = s.pos.y + clamp(avg - s.pos.y, -0.4, 0.4) * this.rideW;
    this.bodyY = !(Math.abs(y - this.bodyY) < 0.6) || !on ? y : damp(this.bodyY, y, 24, dt); const o = Object.create(s); o.pos = V(s.pos.x, this.bodyY, s.pos.z); return o;
  }
  /** Height for a sole at p (world), pointing along `yaw`. A foot that is down gets one tread and is moved along `path` until it lies on it whole. */
  tread(F, p, yaw, down, dt, y) {
    const H = (d, k) => this.world.height(p.x + this.path.x * d + Math.sin(yaw) * k, p.z + this.path.z * d + Math.cos(yaw) * k, y + 0.62), flat = d => { const a = H(d, -0.07), b = H(d, 0.07), c = H(d, 0.2); return Math.max(a, b, c) - Math.min(a, b, c) < 0.06; };
    if (this.stairs < 0.05) { F.tr = null; F.sn = damp(F.sn || 0, 0, 14, dt); return H(0, 0); }
    if (!down) { F.tr = null; F.sn = damp(F.sn || 0, 0, 9, dt); const lead = clamp(this.speed * 0.055, 0.14, 0.26); return Math.max(H(F.sn, -0.07), H(F.sn, 0.07), H(F.sn, 0.2), this.slope > 0 ? Math.max(H(F.sn + lead, 0.22), H(F.sn + lead, 0)) : -1e3); }
    if (!F.tr) { let d = 0; for (let i = 0; i <= 10; i++) { if (flat(i * 0.025)) { d = i * 0.025; break; } if (flat(-i * 0.025)) { d = -i * 0.025; break; } } F.tr = { d, h: Math.max(H(d, 0), H(d, 0.07)) }; }
    F.sn = damp(F.sn || 0, F.tr.d, 30, dt); return F.tr.h;
  }

  update(dt, s) {
    s = this.ride(dt, s);
    const w = this.w, root = this.root, W = this.weapons[this.cur], st = STANCE[this.cur], P = s.preset;
    const rm = this.rm = damp(this.rm, (this.action?.to || this.cur) == 'rifle' ? 1 : 0, 10, dt), stHip = lerp(STANCE.pistol.hip, STANCE.rifle.hip, rm), stChest = lerp(STANCE.pistol.chest, STANCE.rifle.chest, rm);
    this.time = (this.time || 0) + dt; this.calm = s.ads || s.fire ? 0 : this.calm + dt;
    const prone = s.stance == 'prone' && !s.dive;
    w.sprint = damp(w.sprint, s.sprint ? 1 : 0, s.sprint ? 9 : 14, dt); w.ads = damp(w.ads, s.ads && !s.sprint ? 1 : 0, 15, dt);
    const ease = (n, on, tin, tout) => { const l = n + 'L'; w[l] = approach(w[l] || 0, on ? 1 : 0, dt / (on ? tin : tout)); w[n] = smooth(w[l]); };
    ease('crouch', s.stance == 'crouch', 0.24, 0.26); ease('slide', s.slide, 0.22, 0.28);
    ease('dive', s.dive, 0.22, 0.25); ease('air', !s.grounded && !s.dive, 0.18, 0.18);
    w.proneL = s.dive && w.dive > 0.97 ? 1 : approach(w.proneL || 0, prone || (s.dive && w.proneL > 0) ? 1 : 0, dt / 0.6); w.prone = smooth(w.proneL);
    w.relax = damp(w.relax, this.calm > 3.5 && !s.sprint && !prone && w.proneL < 0.02 && !this.action && s.grounded && !s.slide ? 1 : 0, this.calm < 0.5 ? 20 : 5, dt);

    // velocity, lean
    const speed = Math.hypot(s.vel.x, s.vel.z), moving = speed > 0.35 && s.grounded; this.speed = damp(this.speed, speed, 16, dt);
    const acc = V(s.vel.x, 0, s.vel.z).sub(this.vel).divideScalar(Math.max(dt, 1e-3)); this.vel.set(s.vel.x, 0, s.vel.z);
    acc.clampLength(0, 22); const leanW = acc.multiplyScalar(0.0075 * P.lean).addScaledVector(this.vel, 0.011); this.lean.lerp(leanW, 1 - Math.exp(-9 * dt));
    w.move = damp(w.move, moving ? 1 : 0, moving ? 12 : 10, dt);

    // body yaw: strafe while armed, face the run while sprinting, dead zone when standing still
    let aim = wrap(s.aimYaw - this.bodyYaw);
    if (s.climb) this.bodyYaw = dampAngle(this.bodyYaw, s.climb.yaw, 18, dt);
    else if (s.dive) this.bodyYaw += clamp(wrap(s.diveYaw - this.bodyYaw) * 16, -13, 13) * dt;
    else if (s.slide) this.bodyYaw = dampAngle(this.bodyYaw, s.slideYaw + clamp(wrap(s.aimYaw - s.slideYaw), -1, 1) * 0.4, 12, dt);
    else if (s.sprint && moving) this.bodyYaw = dampAngle(this.bodyYaw, Math.atan2(s.vel.x, s.vel.z), 11, dt);
    else if (prone) { if (Math.abs(aim) > 0.35 || speed > 0.2) this.turnP = true; if (Math.abs(aim) < 0.04) this.turnP = false; if (this.turnP) this.bodyYaw += clamp(aim * 5, -2.4, 2.4) * dt * w.prone; }
    else if (moving || !s.grounded) this.bodyYaw = dampAngle(this.bodyYaw, s.aimYaw, 15, dt);
    else if (this.wasIdle) { // the feet walk the turn in pairs of steps and the pelvis rides on them; the chest and the gun are already on target
      const { Left: L, Right: Rt } = this.foot, left = wrap(s.aimYaw - this.goal), done = f => (!f.step || f.step.t > 0.55) && Math.abs(wrap(this.goal - (f.step ? f.step.head : f.plant.head))) < 0.01;
      if (Math.abs(aim) > (s.ads ? TURN.ads : lerp(TURN.ready, TURN.relax, w.relax))) this.turning = true;
      if (this.turning && done(L) && done(Rt)) { if (Math.abs(left) < 0.12) this.turning = false; else { this.goal = wrap(this.goal + clamp(left, -TURN.span, TURN.span)); this.lead = left > 0 ? 'Left' : 'Right'; this.rush = clamp((Math.abs(left) - 0.5) / 0.9); } }
      this.bodyYaw = dampAngle(this.bodyYaw, L.plant.head + wrap(Rt.plant.head - L.plant.head) * 0.5, 22, dt);
    }
    this.bodyYaw = wrap(this.bodyYaw); aim = wrap(s.aimYaw - this.bodyYaw);

    this.aimS = approach(this.aimS ?? aim, damp(this.aimS ?? aim, clamp(aim, -1.6, 1.6), 26, dt), 13 * dt); this.pitchS = damp(this.pitchS ?? s.aimPitch, s.aimPitch, 26, dt);

    // direction of travel relative to the body; past ~100 deg play the cycle backwards instead of over-twisting
    const lv = this.vel.clone().applyAxisAngle(Y, -this.bodyYaw), ln = this.lean.clone().applyAxisAngle(Y, -this.bodyYaw);
    let recut = false;
    if (moving) {
      const was = this.rev, a = Math.atan2(lv.x, lv.z); if (Math.abs(a) > 1.85) this.rev = true; else if (Math.abs(a) < 1.6) this.rev = false;
      const t = this.rev ? wrap(a - Math.PI) : a; recut = was != this.rev || Math.abs(t - this.moveAng) > 2.2; this.moveAng = recut ? t : damp(this.moveAng, t, 14, dt);
    }
    const back = this.rev ? -1 : 1, ang = this.moveAng, angS = this.angS = damp(this.angS || 0, ang, 13, dt); // angS: what hips and knees follow
    const K = this.K, spd = this.speed / K, runW = smooth((spd - 1.9) / 2.1) * (1 - w.crouch * 0.75), side = Math.abs(Math.sin(ang));
    let stride = spd < WALK.v ? lerp(0.5, 1, spd / WALK.v) : lerp(1, 1.22, clamp((spd - RUN.v) / 2.2));
    stride *= (1 - 0.12 * this.stairs) * (1 - 0.14 * side) * (this.rev ? 0.88 : 1) * (1 - (0.12 + 0.22 * side) * w.crouch);
    this.phase = (this.phase + back * dt * spd / (lerp(WALK.len, RUN.len, runW) * stride) * (s.grounded ? 1 : 0.25) + 1) % 1;
    if (this.climbing && !s.climb) this.phase = this.climbOut.phase; this.climbing = !!s.climb; // run on with the foot that is already down
    this.idleT += dt;
    const A = this.src.act; A.Idle.time = this.idleT % A.Idle.getClip().duration; A.Walk.time = this.phase * A.Walk.getClip().duration; A.Run.time = this.phase * A.Run.getClip().duration;
    A.Idle.setEffectiveWeight(1 - w.move); A.Walk.setEffectiveWeight(w.move * (1 - runW)); A.Run.setEffectiveWeight(w.move * runW);
    root.position.set(0, 0, 0); root.quaternion.identity(); this.src.sample(); root.updateMatrixWorld(true);

    const src = this.src, mHip = src.P('Hips'), mHipD = src.D('Hips'), mChest = src.D('Spine2'), mFoot = {};
    for (const f of FEET) mFoot[f] = { p: src.P(f + 'Foot'), q: src.D(f + 'Foot') };

    // ---- legs: stride warp / planted feet ----
    const armed = 1 - w.sprint, hipYaw = lerp(stHip * (1 - w.sprint), angS * (angS > 0 ? 0.42 : 0.6), w.move) + clamp(aim, -1, 1) * 0.3 * (1 - w.move);
    const pose = { feet: {} }, idle = !moving && s.grounded && w.air < 0.5 && !s.slide;
    const tilt = clamp(ln.length() * 1.6, 0, 0.5), ax = V(ln.z, 0, -ln.x); if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0);
    const lean = Q().setFromAxisAngle(ax.normalize(), tilt);
    pose.hip = V(mHip.x, 0, mHip.z).applyAxisAngle(Y, hipYaw).setY(mHip.y + 0.05 * (1 - w.move) * (1 - w.crouch) - 0.035 * armed * w.move - 0.4 * w.crouch + this.bounce.step(dt) * 0.55); pose.hip.z -= 0.05 * w.crouch;
    const hf = Z.clone().applyQuaternion(mHipD); mHipD.premultiply(ry(-Math.atan2(hf.x, hf.z) * (1 - w.move))); // the recorded idle stands half turned: keep only its tilt
    pose.hipD = lean.clone().multiply(ry(hipYaw)).multiply(I.clone().slerp(mHipD, 0.75)).multiply(rx(0.16 * w.crouch));
    if (!idle || !this.wasIdle) { this.goal = this.bodyYaw; this.turning = false; }
    const groundW = s.grounded ? 1 - Math.max(w.prone, w.slide, w.dive) : 0;
    for (const f of this.lead == 'Left' ? FEET : ['Right', 'Left']) {
      const F = this.foot[f], sg = f == 'Left' ? 1 : -1; let p, q, knee = hipYaw + (angS - hipYaw) * 0.3 * w.move;
      if (!idle) {
        const m = mFoot[f].p, fy = hipYaw + (angS - hipYaw) * 0.35, lift = (m.y - ANKLE) * lerp(1, 0.75, w.crouch) * (1 - 0.3 * this.stairs);
        const wide = m.x + sg * (0.035 * armed + 0.085 * w.crouch);
        p = V(wide, 0, 0).applyAxisAngle(Y, hipYaw).addScaledVector(V(Math.sin(ang), 0, Math.cos(ang)), (m.z + 0.03) * stride).setY(ANKLE + lift);
        q = ry(fy).multiply(mFoot[f].q); F.step = null;
      } else {
        const g = st[f], cr = w.crouch, far = Math.abs(wrap(s.aimYaw - this.goal)) > 0.3 && this.turning ? 0.45 : 1, want = V(g[0] + sg * 0.02 * cr, 0, g[1] * (1 + 0.75 * cr) * far).multiplyScalar(K).applyAxisAngle(Y, this.goal).add(s.pos), wy = this.goal + g[2];
        if (!this.wasIdle) { const l = F.last.clone().multiplyScalar(K).applyAxisAngle(Y, this.bodyYaw).add(s.pos); F.plant = { x: l.x, z: l.z, yaw: this.bodyYaw + g[2] * 0.5, head: this.bodyYaw }; F.step = null; }
        const pl = F.plant, err = Math.hypot(want.x - pl.x, want.z - pl.z), ye = Math.abs(wrap(wy - pl.yaw)), he = Math.abs(wrap(this.goal - pl.head)), other = this.foot[f == 'Left' ? 'Right' : 'Left'];
        if (!F.step && !(other.step && other.step.t < 0.55) && (err > 0.09 || ye > 0.4 || he > 0.01)) F.step = { t: 0, ...pl, from: pl.head, head: this.goal, len: Math.max(err, he * 0.3), wx: want.x - s.pos.x, wz: want.z - s.pos.z, wy };
        let lift = 0;
        if (F.step) {
          const k = F.step; k.t = Math.min(1, k.t + dt / lerp(0.22, 0.13, this.rush * (this.turning ? 1 : 0))); const u = smooth(k.t); lift = Math.sin(Math.PI * k.t) * (0.03 + Math.min(k.len, 0.4) * 0.16);
          pl.x = lerp(k.x, s.pos.x + k.wx, u); pl.z = lerp(k.z, s.pos.z + k.wz, u); pl.yaw = k.yaw + wrap(k.wy - k.yaw) * u; pl.head = wrap(k.from + wrap(k.head - k.from) * u); if (k.t >= 1) F.step = null;
        }
        const heel = f == 'Right' ? cr : 0; knee = lerp(hipYaw, wrap(pl.yaw - this.bodyYaw), 0.5);
        p = V(pl.x - s.pos.x, 0, pl.z - s.pos.z).divideScalar(K).applyAxisAngle(Y, -this.bodyYaw).setY(ANKLE + lift + heel * 0.075); q = ry(wrap(pl.yaw - this.bodyYaw)).multiply(rx(lift * 2.5 + heel * 0.65));
      }
      if (idle != this.wasIdle || (recut && !idle)) F.off.copy(F.last).sub(p).clampLength(0, 0.9);
      F.off.multiplyScalar(Math.exp(-13 * dt)); p.add(F.off); F.last.copy(p); F.q.slerp(q, 1 - Math.exp(-(idle ? 25 : 90) * dt));
      const wp = V(p.x, 0, p.z).multiplyScalar(K).applyAxisAngle(Y, this.bodyYaw).add(s.pos);
      const fd = F.q.clone(), fz = Z.clone().applyQuaternion(fd), al = p.x * Math.sin(ang) + p.z * Math.cos(ang), rear = (al - (F.al ?? al)) * (this.rev ? -1 : 1) <= 1e-4, down = idle ? !F.step : p.y - ANKLE < 0.05 && rear, // on the ground and going back under the body
         hill = clamp(Math.abs(this.slope) * 2.5) * (1 - this.stairs), lim = 0.4 + 0.2 * Math.max(this.stairs, hill), gh = this.tread(F, wp, this.bodyYaw + Math.atan2(fz.x, fz.z), down, dt, s.pos.y);
      F.y = groundW > 0.5 ? damp(F.y ?? s.pos.y, clamp(gh - s.pos.y, -lim, lim) + s.pos.y, lerp(20, 34, this.stairs) + 30 * hill, dt) : s.pos.y; F.h = F.y - s.pos.y; F.h -= Math.max(0, F.h) * smooth(-al / 0.25) * smooth((p.y - ANKLE) / 0.25) * (idle ? 0 : 1 - this.stairs); // going downhill the foot that swings up behind is already high enough
      // kept in the world, so that a planted foot stands still while the body rises
      F.al = al; if (F.sn) p.addScaledVector(this.path.clone().applyAxisAngle(Y, -this.bodyYaw), F.sn / K);
      pose.feet[f] = { p: p.clone(), q: F.q.clone(), pole: V(sg * (0.12 * lerp(0.4, 1, w.move) + 0.3 * w.crouch), 0, 1).applyAxisAngle(Y, F.knee = dampAngle(F.knee ?? knee, knee, 16, dt)) };
    }
    this.wasIdle = idle;
    this.hipDrop = damp(this.hipDrop, Math.min(0, this.foot.Left.h, this.foot.Right.h) * groundW * lerp(1, 0.75, this.stairs), 14, dt);

    // ---- full-body poses layered on top ----
    const layer = (t, hip, hipD, L, Rr) => {
      if (t < 0.002) return; pose.hip.lerp(hip, t); pose.hipD.slerp(hipD, t);
      [['Left', L], ['Right', Rr]].forEach(([f, o]) => { const a = pose.feet[f]; a.p.lerp(o[0], t); a.q.slerp(o[1], t); a.pole.lerp(o[2], t); });
    };
    if (!s.grounded) this.fall = smooth(-s.vel.y / 5); const fall = this.fall || 0, // keep the landing pose after touchdown
      legSwing = clamp(this.speed / 5);
    layer(w.air, V(0, 0.97, 0), lean.clone().multiply(ry(hipYaw * 0.6)).multiply(rx(0.1)),
      [V(0.12, lerp(0.36, 0.2, fall), lerp(0.1, 0.24, legSwing)), rx(lerp(0.35, 0.05, fall)), V(0.2, 0, 1)],
      [V(-0.13, lerp(0.46, 0.27, fall), lerp(-0.12, -0.34, legSwing)), rx(lerp(0.9, 0.5, fall)), V(-0.25, 0, 1)]);
    if (w.slide > 0.002) {
      const r = ry(wrap(s.slideYaw - this.bodyYaw)), t = v => v.applyQuaternion(r);
      layer(w.slide, t(V(0, 0.28, -0.14)), r.clone().multiply(rx(-0.5)).multiply(rz(-0.12)),
        [t(V(0.08, 0.13, 0.71)), r.clone().multiply(rx(-0.45)), t(V(0.15, 1, 0.3))], [t(V(-0.2, 0.17, 0.14)), r.clone().multiply(euler(0.5, -0.7, 0)), t(V(-0.8, 0.75, 0.5))]);
    }
    if (w.prone > 0.002) {
      if (speed > 0.1 && prone) this.crawl += dt * Math.min(this.speed, 1) * 6.4 * (lv.z < -0.1 ? -1 : 1);
      const c = (this.crawlW = damp(this.crawlW || 0, clamp(this.speed / 0.6) * (1 - smooth((this.speed - 1.1) / 0.8)), 9, dt)) * w.prone, sn = Math.sin(this.crawl), l = Math.max(0, sn) * c, r = Math.max(0, -sn) * c;
      layer(w.prone, V(sn * 0.03 * c, 0.165, -0.32), ry(sn * 0.13 * c).multiply(rx(1.52)).multiply(ry(-sn * 0.12 * c)),
        [V(0.2 + l * 0.2, 0.19, -1.17 + l * 0.36), ry(-0.35).multiply(rx(2.5)), V(1, -0.12, 0.1)], [V(-0.24 - r * 0.2, 0.19, -1.14 + r * 0.36), ry(0.45).multiply(rx(2.5)), V(-1, -0.12, 0.1)]);
    }
    const dy = s.dive ? 0.3 * smooth(-s.vel.y / 3.2) : 0.3;
    layer(w.dive, V(0, 0.52 - dy, -0.1), rx(1.45).multiply(rz(0.12)), [V(0.13, 0.5 - dy, -0.93), rx(2.6), V(0.9, -0.5, 0)], [V(-0.16, 0.6 - dy, -0.78), rx(2.7), V(-0.9, -0.5, 0)]);

    // mocap proportions -> this body
    pose.hip.set(pose.hip.x * K, K * (pose.hip.y - this.hipUp[0]) + this.hipUp[1] + this.ankleUp + this.hipDrop, pose.hip.z * K);
    for (const f of FEET) { const p = pose.feet[f].p.multiplyScalar(K); p.y += this.ankleUp + this.foot[f].h * groundW;
      const j = V((f == 'Left' ? 1 : -1) * 0.09, -this.hipUp[1], 0).applyQuaternion(pose.hipD).add(pose.hip), flat = Math.hypot(p.x - j.x, p.z - j.z), near = lerp(0.3, 0.2, w.crouch), top = j.y - Math.sqrt(Math.max(0, near * near - flat * flat)), over = p.y - top + 0.03; // a foot that comes up to the hip leaves the knee nowhere to bend
      if (groundW && over > 0 && flat < near) p.y -= over < 0.06 ? over * over / 0.12 : over - 0.03;
      if (groundW > 0.01) { const d = p.clone().sub(j).normalize(), o = pose.feet[f].pole; o.lerp(o.clone().applyQuaternion(Q().setFromUnitVectors(V(0, -1, 0), d)), groundW); } } // the knee turns with the leg: with the foot straight behind it points down, not back and forth

    // ---- climbing: the fitted clip takes over the whole body ----
    w.climbL = approach(w.climbL || 0, s.climb ? 1 : 0, dt / (s.climb ? 0.15 : this.climbOut?.type == 'mantle' ? 0.34 : 0.24)); const wc = w.climb = smooth(w.climbL);
    if (s.climb) { // local frame of the obstacle -> character space; the last pose is kept for the way out
      this.climbOut = s.climb; const C = this.climbPose = s.climb.pose(), inv = ry(-this.bodyYaw), turn = inv.clone().multiply(ry(s.climb.yaw)), pt = v => s.climb.world(v).sub(s.pos).applyQuaternion(inv); C.type = s.climb.type;
      C.hip = pt(C.hip); for (const f of FEET) { const o = C.feet[f], g = C.hands[f]; o.p = pt(o.p); o.q = turn.clone().multiply(o.q); o.pole.applyQuaternion(turn); if (g.p) { g.p = pt(g.p); g.q = turn.clone().multiply(g.q); g.pole = g.pole.clone().applyQuaternion(turn); } } for (const k in C.D) C.D[k] = turn.clone().multiply(C.D[k]);
    }
    else if (this.climbPose && wc > 0.001 && s.grounded) { // way out: the foot that is down stays where it stands while the body moves on over it
      const o = this.climbPose, d = V(s.vel.x, 0, s.vel.z).multiplyScalar(dt).applyQuaternion(ry(-this.bodyYaw)), f = this.climbOut.phase > 0.2 && this.climbOut.phase < 0.7 ? 'Left' : 'Right', p = o.feet[f].p; if (p.z - o.hip.z > -0.45) p.sub(d);
    }
    const C = wc > 0.001 ? this.climbPose : null;
    if (C) { pose.hip.lerp(C.hip, wc); pose.hipD.slerp(C.D.Hips, wc); for (const f of FEET) { const a = pose.feet[f], o = C.feet[f]; a.p.lerp(o.p, wc); a.q.slerp(o.q, wc); a.pole.lerp(o.pole, wc); } }

    // ---- hips, spine, head ----
    const hipsB = this.B.Hips; hipsB.position.copy(hipsB.parent.worldToLocal(pose.hip.clone())); this.setD('Hips', pose.hipD);
    const kb = this.kick.body.step(dt), pitch = this.pitchS, breathe = Math.sin(this.time * 1.7) * 0.012 * (1 - w.move);
    aim = this.aimS; const aimC = clamp(aim, lerp(-1.2, -1.0, rm), 1.25);
    const chest = lean.clone().multiply(euler(-pitch * 0.55 + 0.09 + 0.07 * w.ads * rm + 0.2 * w.crouch - kb + breathe, aimC + stChest * lerp(1, 0.78, w.move), 0)).multiply(I.clone().slerp(mChest, 0.22 * w.move * (1 - w.ads * 0.6)));
    chest.slerp(lean.clone().multiply(ry(angS * 0.2)).multiply(rx(0.2 + 0.05 * rm)).multiply(I.clone().slerp(mChest, lerp(0.9, LOAD.chest, rm))), w.sprint * (1 - w.air * 0.5));
    chest.slerp(euler(1.2 - pitch * 0.35, clamp(aim, -0.5, 0.5) - 0.08 - 0.3 * rm, Math.sin(this.crawl) * 0.1 * clamp(this.speed)), w.prone);
    chest.slerp(euler(1.3, 0, 0), w.dive); if (C) chest.slerp(C.D.Spine2, wc);
    this.bend?.(chest, dt); const hipD = this.D('Hips');
    ['Spine', 'Spine1', 'Spine2'].forEach((n, i) => this.setD(n, hipD.clone().slerp(chest, [0.3, 0.68, 1][i])));
    // the head leaves the stock and comes back to it smoothly, whatever starts or cuts the action
    this.weld = approach(this.weld ?? 1, this.action ? 0 : 1, dt / 0.3); this.cheek = damp(this.cheek || 0, w.ads * lerp(0.3, 1, smooth(this.weld)), 20, dt);
    const cheek = this.cheek * lerp(0.35, 1, rm), act = this.action, look = act?.type == 'reload' ? 0.16 * Math.sin(Math.PI * clamp(act.t / act.dur)) : 0; this.look = damp(this.look || 0, look, 14, dt);
    const head = euler(-pitch * 0.85 + 0.03 + this.look + cheek * 0.17, clamp(aim, -1.25, 1.25), cheek * 0.24 + kb * 0.3);
    head.slerp(euler(-0.35, clamp(aim, -0.6, 0.6), 0).multiply(I), w.dive * 0.6); if (C) head.slerp(C.D.Head, wc * 0.85);
    this.setD('Neck', chest.clone().slerp(head, 0.55)); this.setD('Head', head);

    // belt pouches swing on their straps
    const hw = this.toWorld2(pose.hip, s.pos), hv = this.hipW ? hw.clone().sub(this.hipW).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 12) : V(), ha = hv.clone().sub(this.hipV).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 40);
    this.hipW = hw; this.hipV.copy(hv); this.hipA.lerp(ha, 1 - Math.exp(-22 * dt)); const la = this.hipA.clone().applyAxisAngle(Y, -this.bodyYaw).applyQuaternion(pose.hipD.clone().invert());
    this.sway.forEach(([a, b], i) => { const x = clamp(a.step(dt, clamp((la.z + la.y * 0.5) * 0.012, -0.3, 0.3)), -0.35, 0.35), z = clamp(b.step(dt, clamp(-la.x * 0.012, -0.25, 0.25)), -0.3, 0.3); this.setD('Pouch' + (i + 1), hipD.clone().multiply(rx(x)).multiply(rz(z))); });

    // ---- legs IK ----
    for (const f of FEET) { const o = pose.feet[f]; this.ik([f + 'UpLeg', f + 'Leg', f + 'Foot'], this.legL, o.p, o.pole, LEG_REST, o.q);
      this.setD(f + 'ToeBase', this.D(f + 'Foot').multiply(mFoot[f].q.clone().invert().multiply(src.D(f + 'ToeBase')).slerp(I, 1 - w.move * (1 - Math.max(w.prone, w.dive, w.slide, w.air)))));
      this.body.spread('Hips', f + 'UpLeg', Y, [[f + 'LegTwist1', 0.35], [f + 'LegTwist2', 0.8]]); }

    this.arms(dt, s, { aim, chest, pose, C, wc }); this.over?.(dt, chest);
    root.position.copy(s.pos); root.rotation.set(0, this.bodyYaw, 0); root.updateMatrixWorld(true); this.events();
  }

  // ---- upper body: weapon transform, then hands follow it -------------------------------------------------------
  arms(dt, s, { chest, pose, C, wc }) {
    const w = this.w, act = this.action, cp = this.P('Spine2').add(this.chestRef.clone().applyQuaternion(chest)), hipP = pose.hip, hipD = pose.hipD;
    if (act) act.t += dt * (act.rate ?? 1);
    if (act?.type == 'swap' && !act.sw && act.t > SWAP.reach) { act.sw = true; this.cur = act.to; }
    const W = this.weapons[this.cur], rifle = this.cur == 'rifle';
    this.setD('RightShoulder', chest.clone().multiply(euler(0, 0.1 + 0.12 * this.rm * (1 - w.sprint), -0.14 * this.rm * (1 - w.relax) * (1 - w.sprint) - this.load.lift * -0.03 * 2.4))); this.setD('LeftShoulder', chest.clone().multiply(ry(lerp(-0.28 * (1 - w.sprint), -0.22, this.rm)).multiply(rz(this.load.lift * -0.03 * 2.4))));
    const fk = chest.clone().multiply(this.src.D('Spine2').invert()); for (const f of FEET) for (const b of ['Arm', 'ForeArm', 'Hand']) { const D = fk.clone().multiply(this.src.D(f + b)); if (C) D.slerp(C.D[f + b], wc); this.setD(f + b, D); } // arms start from the mocap
    this.chestP = cp; this.chestQ = chest; this.dt = dt;
    const sh = this.P('RightArm');

    // inertia of the gun against the camera
    const la = this.lastAim || [s.aimYaw, s.aimPitch]; const dy = clamp(wrap(s.aimYaw - la[0]) / Math.max(dt, 1e-3), -6, 6), dp = clamp((s.aimPitch - la[1]) / Math.max(dt, 1e-3), -6, 6); this.lastAim = [s.aimYaw, s.aimPitch];
    const sx = this.swayX.step(dt, -dy * 0.011 * s.preset.sway), sy = this.swayY.step(dt, -dp * 0.011 * s.preset.sway);
    const k = this.kick, kz = k.z.step(dt), kp = k.p.step(dt), ky = k.y.step(dt), kr = k.r.step(dt);
    const still = 1 - w.ads * 0.75, bob = w.move * still * clamp(this.speed / 4), ph = this.phase * Math.PI * 2;
    const gl = lerp(1.4, 0.85, w.prone), gy = this.gunS = approach(this.gunS ?? 0, clamp(wrap(s.gunYaw - this.bodyYaw), -gl, gl), 15 * dt), aimQ = euler(-s.gunPitch - sy - kp * 1.0, gy + sx + ky, kr);
    const eye = this.P('Head').add(this.body.eye.clone().applyQuaternion(this.D('Head')));
    const at = (o, v, q) => o.clone().add(v.applyQuaternion(q));

    // held poses
    let hold;
    if (rifle) { // butt in the pocket of the right shoulder, then the cheek goes down to the stock
      const pocket = at(sh, V(0.05, 0.015, 0), chest).add(V(0, 0, 0.08).applyQuaternion(aimQ));
      hold = { p: at(pocket, V(0, -lerp(0.075, 0.025, w.ads), W.butt ?? 0.294), aimQ), q: aimQ.clone() };
      const c = this.cheek; if (c > 0.002) {
        const inv = aimQ.clone().invert(), miss = () => at(hold.p, V(0, W.sightY, 0), aimQ).sub(this.P('Head').add(this.body.eye.clone().applyQuaternion(this.D('Head')))).applyQuaternion(inv).setZ(0);
        const nk = this.P('Neck'), hd = this.P('Head'), hq = this.D('Head'), a = hd.clone().sub(nk).normalize(), b = hd.add(miss().applyQuaternion(aimQ)).sub(nk).normalize();
        this.setD('Neck', I.clone().slerp(Q().setFromUnitVectors(a, b), c * Math.min(1, 0.6 / Math.max(0.01, a.angleTo(b)))).multiply(this.D('Neck'))); this.setD('Head', hq);
        hold.p.add(miss().clampLength(0, 0.06).multiplyScalar(-c).applyQuaternion(aimQ));
      }
    } else hold = mixPose({ p: at(sh, V(0.14, -0.05, 0.47), aimQ), q: aimQ.clone() }, { p: at(eye, V(0, -W.sightY, 0.46), aimQ), q: aimQ }, w.ads * 0.95);
    if (rifle) { const low = smooth((-s.gunPitch - 0.25) / 0.6) * (1 - w.prone) * (1 - w.ads * 0.8); hold.p.add(V(-0.03, 0.07, 0.05).multiplyScalar(low).applyQuaternion(ry(gy))); } // looking down: lift the gun over the pouches
    hold.p.add(V(Math.sin(ph) * 0.012, Math.abs(Math.cos(ph)) * 0.016 - 0.008, 0).multiplyScalar(bob)); hold.p.y += Math.sin(this.time * 1.7) * 0.004 * still;
    if (rifle) {
      const r = CARRY.relax; mixPose(hold, { p: at(cp, V(r[0], r[1], r[2]), chest), q: chest.clone().multiply(euler(r[3], r[4], r[5])) }, w.relax * (1 - w.ads));
      const L = this.carry(dt, cp, chest, C ? wc : 0), n = CARRY.sprint, g = LOAD;
      const sway = euler(-L.lift * g.pitch, L.side * g.yaw + L.x.x * 2, L.side * g.roll).multiply(L.q), p = at(L.p, V(n[0], n[1], n[2]), sway).add(V(L.side * g.side + L.x.x, L.lift * g.lift - g.sag, L.z.x)); // turned about the chest, together with the shoulders
      mixPose(hold, { p, q: sway.multiply(euler(n[3], n[4], n[5])) }, w.sprint);
    } else {
      mixPose(hold, { p: at(cp, V(-0.03, -0.05, 0.45), chest), q: chest.clone().multiply(euler(0.62, 0.1, 0)) }, w.relax * (1 - w.ads));
      const hq = this.D('RightHand').multiply(HAND_REST.Right.clone().invert()), palm = at(this.P('RightHand'), V(...this.palm, 0), hq); // the gun rides the running arm
      mixPose(hold, { p: palm, q: hq.multiply(W.right.quat.clone().invert()) }, w.sprint);
    }
    if (C && rifle) mixPose(hold, { p: at(cp, V(-0.15, -0.02, 0.33), chest), q: chest.clone().multiply(euler(-0.5, 0.85, 0.1)) }, wc); // one hand keeps the rifle at the chest
    mixPose(hold, { p: at(cp, rifle ? V(-0.08, 0.42, 0.16) : V(-0.05, 0.62, 0.12), chest), q: euler(-0.1, 0.12, 0) }, w.dive);
    hold.p.add(V(0, 0, kz * 1.0).applyQuaternion(aimQ));

    // the pistol lives in the thigh holster; the rifle has no place on the body: it is dipped low and vanishes from the hand
    const thigh = this.D('RightUpLeg'), dipQ = ry(gy).multiply(euler(lerp(0.6, 0.08, w.prone), 0.4, 0));
    const stow = {
      rifle: { p: at(sh, V(0.0, lerp(-0.17, -0.04, Math.max(w.prone, w.dive)), 0.33), ry(gy)), q: dipQ },
      pistol: { p: at(this.P('RightUpLeg'), V(-0.125, -0.11, -0.005), thigh), q: thigh.clone().multiply(basis(X, Z)) },
    };
    stow.rifle.p.add(this.free(stow.rifle.p, dipQ.clone().multiply(this.weapons.rifle.right.quat), 0.03));
    this.holster.position.copy(stow.pistol.p); this.holster.quaternion.copy(stow.pistol.q);
    const place = (n, o) => { const g = this.weapons[n].group; g.position.copy(o.p); g.quaternion.copy(o.q); };
    for (const n in stow) place(n, stow[n]);
    const gone = C ? C.hide * wc : 0, show = (1 - gone) * (!rifle ? 0 : act?.type != 'swap' ? 1 : act.sw ? smooth((act.t - SWAP.reach) / 0.12) : 1 - smooth((act.t - SWAP.put + 0.12) / 0.12)), RG = this.weapons.rifle.group; // shrinks into the palm
    if (!rifle) this.weapons.pistol.group.scale.setScalar(Math.max(0.01, 1 - gone)); else this.weapons.pistol.group.scale.setScalar(1);
    RG.visible = show > 0.01; RG.scale.setScalar(Math.max(show, 0.01));

    let lw = rifle ? 1 : 1 - Math.max(w.sprint, this.bare ?? 0), up = rifle ? (1 - w.relax) * (1 - w.sprint) : 0, rPole = V(rifle ? lerp(-0.62, -0.8, up) : -0.38, -1, rifle ? -0.15 : -0.15 - 0.5 * w.relax), left = null, reach = null, curlR = 1, rest = 0, own = rifle ? 0 : Math.max(w.sprint, this.bare ?? 0); // own: share of the right arm left to the running mocap
    if (act?.type == 'reload') {
      const T = n => act[n] ? track(act[n], act.t) : 0;
      hold.p.add(V(-T('yaw') * 0.05, T('y') - 0.02, T('z')).applyQuaternion(hold.q)); hold.q.multiply(euler(T('pitch'), T('yaw'), T('roll'))); lw = Math.max(lw, smooth(act.t / 0.2));
    }
    if (act?.type == 'swap') {
      const t = act.t, down = t < SWAP.reach, n = this.cur, u = down ? smooth(t / SWAP.put) : 1 - smooth((t - SWAP.reach) / (SWAP.dur - SWAP.reach));
      if (n == 'rifle') { hold.p.lerp(stow.rifle.p, u); hold.q.slerp(stow.rifle.q, u);
      } else { const mid = at(hipP, V(-0.36, 0.14, 0.2), hipD), a = hold.p.clone().lerp(mid, u), b = mid.lerp(stow.pistol.p, u); hold.p.copy(a.lerp(b, u)); hold.q.slerp(stow.pistol.q, u); rPole.lerp(V(-0.6, -0.2, -1), u); }
      own = w.sprint * (down ? (rifle ? 0 : 1 - smooth(t / 0.2)) : rifle ? 0 : smooth((t - SWAP.dur + 0.22) / 0.22)); rest = down ? smooth(t / 0.24) : 1 - smooth((t - SWAP.reach - 0.08) / 0.3);
      if (down && t > SWAP.put) { const v = smooth((t - SWAP.put) / (SWAP.reach - SWAP.put)), o = stow[act.to]; reach = { p: o.p, q: o.q, v }; curlR = 1 - Math.sin(Math.PI * v) * 0.7; if (act.to == 'pistol') rPole.lerp(V(-0.6, -0.2, -1), v); }
      if (t >= act.dur) this.action = null;
    }
    const over = C?.type == 'vault'; if (C) { lw *= 1 - wc; if (!(over && rifle)) own = Math.max(own, wc); }
    let sup = W.anchors.support; if (rifle) { // while the rifle is carried the support hand turns and slides on the handguard to keep the wrist straight
      const kr = w.relax * (1 - w.ads) * (1 - w.sprint), g = i => CARRY.relax[i] * kr + CARRY.sprint[i] * w.sprint, ax = V(0, 0.076, 0), rl = rz(g(6));
      sup = { ...sup, pos: sup.pos.clone().sub(ax).applyQuaternion(rl).add(ax).add(V(0, 0, g(7))), quat: rl.clone().multiply(ry(g(8))).multiply(sup.quat) };
    }
    // keep both hands clear of the vest and pouches, but never further out than the arms can reach
    const swapU = act?.type == 'swap' && !rifle ? Math.sin(Math.min(1, act.t / SWAP.dur) * Math.PI) : 0, grips = [['Right', W.right, 1 - own], ['Left', sup, act ? 0 : lw]];
    const from = hold.p.clone();
    for (let k = 0; k < 4; k++) {
      for (const [f, a, amt] of grips) if (amt > 0.02) hold.p.add(this.free(at(hold.p, a.pos.clone(), hold.q), hold.q.clone().multiply(a.quat), 0.03).multiplyScalar(amt * (1 - swapU)));
      if (act?.type != 'swap') for (const [f, a, amt] of grips) {
        if (amt < 0.02) continue; const q = hold.q.clone().multiply(a.quat), d = at(hold.p, a.pos.clone(), hold.q).add(V(-this.palm[0], -this.palm[1], 0).applyQuaternion(q)).sub(this.P(f + 'Arm')), ex = d.length() - (this.armL[0] + this.armL[1]) * 0.97 - 0.045;
        if (ex > 0) hold.p.addScaledVector(d.normalize(), -ex * amt);
      }
    }
    if (rifle && w.sprint > 0.02) { const out = hold.p.clone().sub(from); (this.aside ??= out.clone()).lerp(out, 1 - Math.exp(-5 * dt)); hold.p.copy(from).add(out.lerp(this.aside, w.sprint)); } else this.aside = null; // the shoulders do not knock the rifle about
    const O = this.off, cut = this.cut && this.held; this.cut = false; // an interrupted action eases out instead of popping
    if (cut) { O.p.copy(this.held.p).sub(hold.p); O.q.copy(this.held.q).multiply(hold.q.clone().invert()); }
    const ease = 1 - Math.exp(-13 * dt); O.p.multiplyScalar(1 - ease); O.q.slerp(I, ease); hold.p.add(O.p); hold.q.premultiply(O.q);
    place(this.cur, hold); this.held = hold;

    // right hand rides the grip
    const frame = (o, a) => ({ p: at(o.p, a.pos.clone(), o.q), q: o.q.clone().multiply(a.quat), curl: a.curl });
    const rh = frame(hold, W.right);
    if (reach) { const o = frame(reach, W.right); rh.p.lerp(o.p, reach.v); rh.p.add(V(-0.16 * Math.sin(Math.PI * reach.v), 0, 0).applyQuaternion(chest)); rh.q.slerp(o.q, reach.v); }
    rPole.normalize(); this.rPole = this.rPole ? this.rPole.lerp(rPole, 1 - Math.exp(-20 * dt)) : rPole;
    const pole = this.rPole.clone().applyQuaternion(ry(gy * 0.5));
    if (reach) rh.p.add(this.free(rh.p, rh.q, 0.02).multiplyScalar(Math.sin(Math.PI * reach.v)));
    let rw = 1 - own; const edge = (side, o, pl, k) => { // hand over to the edge of the obstacle
      const g = C?.hands[side], e = g?.p ? g.w * wc : 0; if (e < 0.001) return k; const n = Math.max(k, e), u = e / n; o.p.lerp(g.p, Math.min(1, u)); o.q.slerp(g.q, Math.min(1, u)); pl.normalize().lerp(g.pole.clone().normalize(), Math.min(1, u)); return n;
    };
    rw = edge('Right', rh, pole, rw); this.hand('Right', rh, pole, rw);
    if (own > 0.001) { // keep the gun in the palm wherever the arm ended up
      const q = this.D('RightHand').multiply(HAND_REST.Right.clone().invert()), p = at(this.P('RightHand'), V(...this.palm, 0), q);
      mixPose(hold, { p, q: q.multiply(W.right.quat.clone().invert()) }, smooth(own * 4)); place(this.cur, hold);
    } rh.curl = curlR;

    // left hand walks its timeline
    const anchor = n => n == 'pouch' ? { p: at(cp, V(rifle ? 0.075 : 0.12, -0.06, 0.3), chest), q: chest.clone().multiply(basis(V(-0.25, -1, 0.1), V(-0.1, -0.1, -1))), curl: 0.7 } : frame(hold, n == 'support' ? sup : W.anchors[n]);
    left = anchor('support');
    if (rest) { const o = { p: at(cp, V(0.11, -0.03, 0.33), chest), q: chest.clone().multiply(basis(V(-0.45, -0.1, 1), V(-0.8, -0.55, -0.4))) }; left.p.lerp(o.p, rest); left.q.slerp(o.q, rest); left.curl = lerp(left.curl, 0.5, rest); }
    if (act?.type == 'reload') {
      const h = act.hand; let i = 1; while (i < h.length - 1 && act.t > h[i][0]) i++;
      const a = anchor(h[i - 1][1]), b = anchor(h[i][1]), u = smooth((act.t - h[i - 1][0]) / (h[i][0] - h[i - 1][0]));
      left = { p: a.p.lerp(b.p, u), q: a.q.slerp(b.q, u), curl: lerp(a.curl, b.curl, u) - (h[i - 1][1] != h[i][1] ? Math.sin(Math.PI * u) * 0.3 : 0) };
      if (h[i - 1][1] != h[i][1]) left.p.addScaledVector(V(0.5, 0, 0.5), Math.sin(Math.PI * u) * 0.05);
    }
    if (cut) { O.lp.copy(this.lastLeft.p).sub(left.p); O.lq.copy(this.lastLeft.q).multiply(left.q.clone().invert()); }
    O.lp.multiplyScalar(1 - ease); O.lq.slerp(I, ease); left.p.add(O.lp); left.q.premultiply(O.lq); this.lastLeft = left; lw = this.lw = damp(this.lw, lw, act?.type == 'swap' ? 6 : 10, dt);
    if (act || rest || lw < 0.99) left.p.add(this.free(left.p, left.q, 0.015).multiplyScalar(act || rest ? 1 : 1 - lw));
    const lp = V(lerp(lerp(0.36, 0.55 - 0.3 * up, this.rm), 0.9, w.prone), -1, -0.1 - 0.5 * w.relax * (1 - this.rm)); const lk = edge('Left', left, lp, lw); this.hand('Left', left, lp, lk);
    this.trigger = damp(this.trigger, 0, 16, dt); this.grip('Right', rh.curl, 0.35 + this.trigger * 0.5); this.grip('Left', lerp(0.3, left.curl, lw), null);
    this.parts(dt, W, left);
  }
  /** World offset that lifts a hand (wrist, palm, fingertips) out of the gear. */
  free(p, q, pad) {
    const inv = this.chestQ.clone().invert(), out = V(), c = V(); let max = 0;
    for (const [x, y] of [[0, 0], [-this.palm[0], -this.palm[1]], [0.07, 0.01], [-this.palm[0] - 0.07, -this.palm[1]]]) {
      c.set(x, y, 0).applyQuaternion(q).add(p).sub(this.chestP).applyQuaternion(inv); const d = this.body.gearDepth(c, pad); if (d > max) { max = d; out.set(c.x, 0, c.z).normalize().multiplyScalar(d); }
    }
    return out.applyQuaternion(this.chestQ);
  }
  hand(side, o, pole, w) {
    if (w < 0.999) { // the rest of the arm belongs to the run cycle: follow it, just not through the pouches
      const S0 = this.P(side + 'Arm'), h = this.P(side + 'Hand'), d = h.clone().sub(S0).normalize(), e = this.P(side + 'ForeArm').sub(S0), q = this.D(side + 'Hand').multiply(HAND_REST[side].clone().invert()), p = V(...this.palm, 0).applyQuaternion(q).add(h);
      p.add(this.free(p, q, 0.03)); o = { p: p.lerp(o.p, w), q: q.slerp(o.q, w) }; pole = e.addScaledVector(d, -e.dot(d)).normalize().lerp(pole.clone().normalize(), w); w = 1;
    }
    const lf = this.fore[side]; if (lf) { // the hand gives a little on the grip when the wrist would bend too far
      const x = X.clone().applyQuaternion(o.q), a = x.angleTo(lf), g = Math.min(0.26, Math.max(0, a - 0.55) * 0.6); if (g > 0.001) o = { ...o, q: Q().setFromAxisAngle(x.cross(lf).normalize(), g).multiply(o.q) };
    }
    const f = X.clone().applyQuaternion(o.q), n = Y.clone().applyQuaternion(o.q), wrist = o.p.clone().addScaledVector(f, -this.palm[0]).addScaledVector(n, -this.palm[1]);
    const sg = side == 'Left' ? 1 : -1, sh0 = this.P(side + 'Shoulder'), over = wrist.distanceTo(this.P(side + 'Arm')) - (this.armL[0] + this.armL[1]) * 0.95;
    this.reach[side] = damp(this.reach[side] || 0, clamp(over / 0.12) * w, 16, this.dt);
    if (this.reach[side] > 0.002) { // the shoulder blade follows a long reach
      const a = this.P(side + 'Arm').sub(sh0).normalize(), b = wrist.clone().sub(sh0).normalize(), q = Q().setFromUnitVectors(a, b); this.setD(side + 'Shoulder', I.clone().slerp(q, Math.min(1, 0.55 / Math.max(0.01, a.angleTo(b))) * this.reach[side]).multiply(this.D(side + 'Shoulder')));
    }
    pole = this.clear(side, wrist, pole, w, f);
    this.ik([side + 'Arm', side + 'ForeArm', side + 'Hand'], this.armL, wrist, pole, ARM_REST[side], o.q.clone().multiply(HAND_REST[side]), w);
    // spread the wrist roll along the forearm twist bones
    const D = this.D(side + 'ForeArm'), rel = this.D(side + 'Hand').multiply(D.clone().invert()), ax = this.P(side + 'Hand').sub(this.P(side + 'ForeArm')).normalize(), a = clamp(wrap(2 * Math.atan2(V(rel.x, rel.y, rel.z).dot(ax), rel.w)), -2.4, 2.4);
    this.fore[side] = ax.clone(); this.setD(side + 'Twist1', Q().setFromAxisAngle(ax, a * 0.3).multiply(D)); this.setD(side + 'Twist2', Q().setFromAxisAngle(ax, a * 0.75).multiply(D));
    this.body.spread(side + 'Shoulder', side + 'Arm', V(sg, 0, 0), [[side + 'ArmTwist1', 0.2], [side + 'ArmTwist2', 0.6]]);
  }
  /** Swing the elbow around the shoulder-wrist line until arm and vest stop overlapping. */
  clear(side, wrist, pole, w, f) {
    const A = this.P(side + 'Arm'), d = wrist.clone().sub(A), L = this.armL, len = clamp(d.length(), 0.12, (L[0] + L[1]) * 0.997); d.normalize();
    const n = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), ca = clamp((L[0] ** 2 + len ** 2 - L[1] ** 2) / (2 * L[0] * len), -1, 1), sa = Math.sqrt(1 - ca * ca), inv = this.chestQ.clone().invert(), E = V(), p = V();
    const end = A.clone().addScaledVector(d, len), inside = q => this.body.gearDepth(p.copy(q).sub(this.chestP).applyQuaternion(inv), 0.035);
    let best = 0, cost = 1e9; for (let i = -10; i <= 10; i++) {
      const a = i * 0.13, m = n.clone().applyAxisAngle(d, a); E.copy(A).addScaledVector(d, L[0] * ca).addScaledVector(m, L[0] * sa);
      const c = inside(E) + inside(E.clone().lerp(end, 0.35)) + inside(E.clone().lerp(end, 0.7)) + inside(E.clone().lerp(A, 0.35)) + a * a * 0.03 + Math.max(0, Math.acos(clamp(p.copy(end).sub(E).normalize().dot(f), -1, 1)) - 0.45) ** 2 * 0.12; if (c < cost) { cost = c; best = a; }
    }
    this.swivel[side] = damp(this.swivel[side] || 0, best * w, this.action ? 20 : 11, this.dt); return n.applyAxisAngle(d, this.swivel[side]);
  }
  grip(side, curl, index) {
    const F = this.fingers[side], amt = [0, 1.05, 1.35, 0.9];
    for (const n in F.rest) {
      const j = +n.slice(-1), R = F.rest[n], thumb = n.includes('Thumb'), c = n.includes('Index') && index !== null ? index : curl;
      const q = thumb ? Q().setFromAxisAngle(R.along, (side == 'Left' ? 1 : -1) * [0, 0.35, 0.1, 0.1][j] * curl).multiply(Q().setFromAxisAngle(R.flex, [0, 0.15, 0.3, 0.35][j] * curl)) : Q().setFromAxisAngle(R.flex, amt[j] * c);
      this.B[n].quaternion.copy(q.multiply(R.q));
    }
  }
  // magazine, bolt / slide
  /** Where the carried rifle hangs while sprinting, in the frame of the runner. */
  carry(dt, cp, chest, climb) {
    const L = this.load, off = this.w.sprint < 0.02 || climb > 0.5, // a climb has a pose of its own: nothing of it stays in the run
      calm = this.calmed = off ? 0 : approach(this.calmed ?? 0, 1, dt * 2.5), k = off ? 1 : 1 - Math.exp(-lerp(18, LOAD.steady, calm) * dt);
    L.q.slerp(chest, k); L.p.lerp(cp, k);
    const turn = wrap(this.bodyYaw - (this.loadYaw ?? this.bodyYaw)) / Math.max(dt, 1e-3); this.loadYaw = this.bodyYaw;
    const lv = this.vel.clone().applyAxisAngle(Y, -this.bodyYaw).z, az = clamp((lv - (this.loadV ?? lv)) / Math.max(dt, 1e-3), -25, 25); this.loadV = lv;
    if (off) L.x.x = L.x.v = L.z.x = L.z.v = 0; else { L.z.v -= az * dt * 0.35; L.x.step(dt, clamp(turn, -6, 6) * -0.006); L.z.step(dt); }
    const ph = this.phase * Math.PI * 2, go = clamp(this.speed / 5); // the shoulders turn as sin(ph), the chest rises as sin(2 ph - 1.66)
    L.side = damp(L.side, Math.sin(ph + 0.05) * go, LOAD.lag, dt); L.lift = damp(L.lift, Math.sin(2 * ph - 1.66) * go, LOAD.lag, dt); return L;
  }
  parts(dt, W, left) {
    this.boltT += dt; const act = this.action, r = act?.type == 'reload' ? act : null; let b = this.boltT < 0.09 ? Math.sin(Math.PI * this.boltT / 0.09) : 0;
    if (W.locked) b = 1;
    if (r?.bolt) { const [a, c, d] = r.bolt; if (r.t > a) { if (!r.locked) b = r.t < c ? smooth((r.t - a) / (c - a)) : 1 - clamp((r.t - c) / (d - c)); else if (r.t > c) b = 1 - clamp((r.t - c) / (d - c)); if (r.t > c) W.locked = false; } }
    W.bolt.position.z = W.boltZ + W.boltTravel * b;
    let st = 'in'; if (r) st = r.t < Math.min(r.grab, r.drop) ? 'in' : r.t < r.drop ? 'hand' : r.t < r.fresh ? 'none' : r.t < r.seat ? 'hand' : 'in';
    W.mag.visible = st != 'none'; W.mag.position.copy(W.mag0.p); W.mag.quaternion.copy(W.mag0.q);
    if (st == 'hand') {
      const inv = this.held.q.clone().invert(), hp = left.p.clone().sub(this.held.p).applyQuaternion(inv), hq = inv.multiply(left.q), a = W.anchors.mag, d = hq.multiply(a.quat.clone().invert());
      W.mag.position.sub(a.pos).applyQuaternion(d).add(hp); W.mag.quaternion.premultiply(d);
      if (r.t < r.drop) this.magDrop = W.mag.position.clone();
    }
  }
  events() {
    const r = this.action; if (r?.type != 'reload') return; const W = this.weapons[this.cur], once = (n, t) => { if (!r.done[n] && r.t >= t) { r.done[n] = 1; this.on[n]?.(W); } };
    once('dropMag', r.drop); once('seat', r.seat); if (r.bolt) once('bolt', r.bolt[1]);
    if (r.t >= r.dur) { this.action = null; this.on.reloaded?.(W); }
  }
}
