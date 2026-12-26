// Recordings and the few corrections laid over them. No pose is invented here: a pose is always
// a weighted sum of recorded frames, afterwards the hands take the weapon and the feet the ground.
import * as T from './three.js'

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), M = () => new T.Matrix4()
export const UP = V(0, 1, 0), clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t))
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
export const FPS = 30
const ONE = V(1, 1, 1)
export let clips, hold, count

export async function loadRig(joints) {
  const [meta, bin] = await Promise.all([fetch('rig.json').then(r => r.json()), fetch('rig.bin').then(r => r.arrayBuffer())])
  count = meta.joints
  clips = {}
  for (const [name, c] of Object.entries(meta.clips)) clips[name] = {
    name, n: c.n, d: (c.n - 1) / FPS, loop: c.loop, speed: c.speed, stride: c.stride,
    q: new Int16Array(bin, c.q, c.n * count * 4), h: new Float32Array(bin, c.h, c.n * 3), r: new Float32Array(bin, c.r, c.n * 3),
    f: new Float32Array(bin, c.f, c.n * 12), on: new Uint8Array(bin, c.c, c.n)
  }
  const m = o => M().compose(V(...o.p), Q().fromArray(o.q), ONE)
  hold = {hand: m(meta.hand), grip: m(meta.grip), small: meta.small && {hand: M().fromArray(meta.small.hand), grip: M().fromArray(meta.small.grip)}}
}

// A pose is a plain array: quaternions of all joints, then the place of the hips.
export const blank = () => new Float64Array(count * 4 + 3)
export function sample(out, list) {
  out.fill(0)
  let total = 0
  for (const [name, w, time] of list) {
    if (w < 1e-4) continue
    const c = clips[name], f = clamp(time * FPS, 0, c.n - 1), i = Math.min(Math.floor(f), c.n - 2), u = f - i, a = i * count * 4, step = count * 4
    total += w
    for (let j = 0; j < step; j += 4) {
      let dot = 0
      for (let e = 0; e < 4; e++) dot += out[j + e] * c.q[a + j + e]
      const k = (dot < 0 ? -w : w) / 32767
      for (let e = 0; e < 4; e++) out[j + e] += k * (c.q[a + j + e] * (1 - u) + c.q[a + step + j + e] * u)
    }
    for (let e = 0; e < 3; e++) out[step + e] += w * (c.h[i * 3 + e] * (1 - u) + c.h[i * 3 + 3 + e] * u)
  }
  const end = count * 4
  for (let j = 0; j < end; j += 4) {
    const l = 1 / (Math.hypot(out[j], out[j + 1], out[j + 2], out[j + 3]) || 1)
    for (let e = 0; e < 4; e++) out[j + e] *= l
  }
  for (let e = 0; e < 3; e++) out[end + e] /= total || 1
  return out
}
export function path(name, time) {
  const c = clips[name], f = clamp(time * FPS, 0, c.n - 1), i = Math.min(Math.floor(f), c.n - 2), u = f - i
  return [0, 1, 2].map(e => c.r[i * 3 + e] * (1 - u) + c.r[i * 3 + 3 + e] * u)
}

// ---- the skeleton in the soldier's own axes: feet at zero, looking along -Z
export function skeleton(root, joints, by, size = 1) {
  const q1 = Q(), q2 = Q(), q3 = Q(), m1 = M()
  const at = (b, v = V()) => v.setFromMatrixPosition(b.matrixWorld)
  const turnOf = (b, q = Q()) => q.setFromRotationMatrix(m1.extractRotation(b.matrixWorld))
  const setTurn = (b, q) => { b.quaternion.copy(turnOf(b.parent, q3).invert().multiply(q)); b.updateMatrixWorld(true) }
  const bend = (b, axis, a) => setTurn(b, turnOf(b, q1).premultiply(q2.setFromAxisAngle(axis, a)))
  const point = (b, from, to) => setTurn(b, turnOf(b, q1).premultiply(q2.setFromUnitVectors(from.normalize(), to.normalize())))
  const placed = b => M().compose(at(b), turnOf(b), ONE)
  function local(work) { root.matrixWorld.identity(); joints[0].updateMatrixWorld(true); work(); root.updateMatrixWorld(true) }
  function apply(pose) {
    for (let j = 0; j < count; j++) joints[j].quaternion.fromArray(pose, j * 4)
    joints[0].position.fromArray(pose, count * 4).multiplyScalar(size)
  }
  // Two-bone limb: the end takes the place, the middle joint stays on the side where the recording has it.
  function limb(S, E, H, goal, turned, k = 1, most = 0.995, pole = null) {
    if (k < 0.004) return
    const old = k < 1 && [S, E, H].map(b => b.quaternion.clone())
    const s = at(S), e = at(E), h = at(H), a = e.distanceTo(s), b = h.distanceTo(e), d = goal.clone().sub(s), l = clamp(d.length(), 0.1, (a + b) * most)
    d.normalize()
    const n = e.clone().sub(s)
    if (pole) n.addScaledVector(pole, 0.1)
    n.addScaledVector(d, -n.dot(d)).normalize()
    const c = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1), mid = s.clone().addScaledVector(d, a * c).addScaledVector(n, a * Math.sqrt(1 - c * c))
    point(S, e.sub(s), mid.sub(s))
    at(E, e); at(H, h)
    point(E, h.sub(e), s.addScaledVector(d, l).sub(e))
    setTurn(H, turned)
    if (old) { [S, E, H].forEach((b, i) => b.quaternion.slerpQuaternions(old[i], b.quaternion.clone(), k)); S.updateMatrixWorld(true) }
  }
  const reach = (side, m, k) => limb(by[side + 'Arm'], by[side + 'ForeArm'], by[side + 'Hand'], V().setFromMatrixPosition(m), Q().setFromRotationMatrix(M().extractRotation(m)), k)
  return {at, turnOf, setTurn, bend, point, placed, local, apply, limb, reach}
}

// Bend of the three joints of every finger, degrees.
const FINGERS = {
  guard: {Thumb: [4, 6, 8], Index: [38, 48, 30], Middle: [42, 52, 32], Ring: [46, 54, 34], Pinky: [50, 54, 36]},
  handle: {Thumb: [20, 14, 4], Index: [6, 12, 6], Middle: [58, 72, 40], Ring: [62, 74, 42], Pinky: [64, 74, 44]},
  trigger: {Thumb: [20, 14, 4], Index: [22, 40, 24], Middle: [58, 72, 40], Ring: [62, 74, 42], Pinky: [64, 74, 44]},
  over: {Thumb: [2, -4, -6], Index: [46, 58, 30], Middle: [46, 58, 30], Ring: [48, 58, 32], Pinky: [50, 58, 34]},
  wrap: {Thumb: [0, 0, 0], Index: [55, 60, 32], Middle: [58, 62, 34], Ring: [60, 62, 36], Pinky: [60, 60, 36]},
  fist: {Thumb: [22, 18, 14], Index: [48, 62, 34], Middle: [54, 66, 38], Ring: [58, 68, 40], Pinky: [60, 68, 42]}
}
export function fingers(sk, by) {
  const all = {Left: [], Right: []}, a = Q(), b = Q()
  for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
    const line = sk.at(by[side + 'HandPinky1']).sub(sk.at(by[side + 'HandIndex1'])).normalize().multiplyScalar(sign)
    for (const name of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let i = 0; i < 3; i++) {
      const o = by[side + 'Hand' + name + (i + 1)]
      all[side].push({o, name, i, open: o.quaternion.clone(), axis: line.clone().applyQuaternion(sk.turnOf(o).invert())})
    }
  }
  return (side, grip, k = 1) => {
    for (const {o, name, i, open, axis} of all[side]) o.quaternion.slerp(b.copy(open).multiply(a.setFromAxisAngle(axis, FINGERS[grip][name][i] / 57.2958)), k)
    by[side + 'Hand'].updateMatrixWorld(true)
  }
}
