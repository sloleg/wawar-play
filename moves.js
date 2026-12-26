// Movement of the armed soldiers: rifle, pistol, jumps, grenade. The clips are made by
// source/moves.py for the skeleton of troops.json. Legs and trunk are mixed separately, then
// the weapon is laid on the line to the target and both hands are brought to it.
import * as T from './three.js'
import {angleDelta, hop} from './motion.js'

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const Q = () => new T.Quaternion()
const M = () => new T.Matrix4()
const UP = V(0, 1, 0), ONE = V(1, 1, 1)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const ease = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t))

const FPS = 30
const GAITS = ['walk', 'jog', 'sneak'].flatMap(g => ['F', 'L', 'R', 'B'].map(d => g + d)).concat('sprintF')
const LEGS = ['idle', 'crouch', ...GAITS]
// Seconds inside the throw clip: grenade in hand, release, back to the weapon.
// Which way each step clip carries the soldier, relative to the hips.
const COURSE = {F: 0, L: Math.PI / 2, R: -Math.PI / 2, B: Math.PI}
// Bend of the three joints of every finger, in degrees, for each kind of grip.
const FINGERS = {
  guard: {Thumb: [4, 6, 8], Index: [38, 48, 30], Middle: [42, 52, 32], Ring: [46, 54, 34], Pinky: [50, 54, 36]},
  handle: {Thumb: [20, 14, 4], Index: [6, 12, 6], Middle: [58, 72, 40], Ring: [62, 74, 42], Pinky: [64, 74, 44]},
  trigger: {Thumb: [20, 14, 4], Index: [22, 40, 24], Middle: [58, 72, 40], Ring: [62, 74, 42], Pinky: [64, 74, 44]},
  wrap: {Thumb: [0, 0, 0], Index: [55, 60, 32], Middle: [58, 62, 34], Ring: [60, 62, 36], Pinky: [60, 60, 36]},
  // a loose fist of the free hand
  fist: {Thumb: [22, 18, 14], Index: [48, 62, 34], Middle: [54, 66, 38], Ring: [58, 68, 40], Pinky: [60, 68, 42]},
  // the left hand over the fingers of the right one
  over: {Thumb: [2, -4, -6], Index: [46, 58, 30], Middle: [46, 58, 30], Ring: [48, 58, 32], Pinky: [50, 58, 34]}
}
const SHORTER = 0.25
const KNEEL = 0.26
const LAND = {S: 2.6, R: 1.9, X: 2.2}
const THROW = {from: 32 / 30, release: 54 / 30, to: 68 / 30, stand: 81 / 30}
const between = (t, from, to) => ease((t - from) / (to - from))
const pulse = (t, from, top, to) => between(t, from, top) * (1 - between(t, top, to))
let clips, hold, bones, lower

export async function loadMoves(joints) {
  const [meta, bin] = await Promise.all([
    fetch('moves.json').then(r => r.json()), fetch('moves.bin').then(r => r.arrayBuffer())
  ])
  bones = joints.length
  lower = joints.map(j => /Hips|Leg|Foot|Toe/.test(j.n))
  clips = {}
  for (const [name, c] of Object.entries(meta.clips)) {
    clips[name] = {
      n: c.n, d: (c.n - 1) / FPS, stride: c.stride,
      q: new Int16Array(bin, c.q, c.n * bones * 4), h: new Float32Array(bin, c.h, c.n * 3)
    }
  }
  const matrix = m => M().compose(V(...m.p), Q().fromArray(m.q), ONE)
  hold = {hand: matrix(meta.hand), grip: matrix(meta.grip)}
}

// All poses are computed in the soldier's own axes: feet at zero, looking along -Z.
export function armed({root, joints, by, gun, pistol, mags, muzzle, size, handguard, seed}) {
  const rest = {head: Q(), chest: Q(), hips: Q()}
  const legs = Object.fromEntries(LEGS.map(k => [k, 0]))
  const mix = new Float64Array(bones * 4)
  const q1 = Q(), q2 = Q(), q3 = Q(), m1 = M(), none = V()
  const at = (b, v = V()) => v.setFromMatrixPosition(b.matrixWorld)
  const turnOf = (b, q = Q()) => q.setFromRotationMatrix(m1.extractRotation(b.matrixWorld))

  function local(work) {
    root.matrixWorld.identity()
    joints[0].updateMatrixWorld(true)
    work?.()
    root.updateMatrixWorld(true)
  }
  function setTurn(b, q) {
    b.quaternion.copy(turnOf(b.parent, q3).invert().multiply(q))
    b.updateMatrixWorld(true)
  }
  const bend = (b, axis, a) => setTurn(b, turnOf(b, q1).premultiply(q2.setFromAxisAngle(axis, a)))
  const point = (b, from, to) =>
    setTurn(b, turnOf(b, q1).premultiply(q2.setFromUnitVectors(from.normalize(), to.normalize())))

  // Weighted sum of clips for one half of the body: [name, weight, seconds].
  function blend(list, half) {
    let total = 0
    const hips = V()
    mix.fill(0)
    for (const [name, weight, time] of list) {
      if (weight < 0.0005) continue
      const c = clips[name]
      const f = clamp(time * FPS, 0, c.n - 1), i = Math.min(Math.floor(f), c.n - 2), u = f - i
      total += weight
      for (let j = 0; j < bones; j++) {
        if (lower[j] !== half) continue
        const a = (i * bones + j) * 4, b = a + bones * 4, o = j * 4
        let dot = 0
        for (let e = 0; e < 4; e++) dot += mix[o + e] * c.q[a + e]
        const w = (dot < 0 ? -weight : weight) / 32767
        for (let e = 0; e < 4; e++) mix[o + e] += w * (c.q[a + e] * (1 - u) + c.q[b + e] * u)
      }
      if (half) for (const [e, k] of ['x', 'y', 'z'].entries()) {
        hips[k] += weight * (c.h[i * 3 + e] * (1 - u) + c.h[i * 3 + 3 + e] * u)
      }
    }
    if (!total) return
    for (let j = 0; j < bones; j++) {
      if (lower[j] === half) joints[j].quaternion.fromArray(mix, j * 4).normalize()
    }
    if (half) joints[0].position.copy(hips).multiplyScalar(size / total)
  }
  // The chest of these clips was filmed over other hips than the ones that walk below it now.
  // Without this the soldier who aims on the move leans to the side.
  const OWN = new Set(['aim', 'aimC', 'pAim', 'pLow'])
  const own = {q: Q(), k: 0}
  function stance(list) {
    const sum = [0, 0, 0, 0]
    let k = 0, total = 0
    for (const [name, weight, time] of list) {
      if (weight < 0.0005) continue
      total += weight
      if (!OWN.has(name)) continue
      const c = clips[name], a = Math.round(clamp(time * FPS, 0, c.n - 1)) * bones * 4
      let dot = 0
      for (let e = 0; e < 4; e++) dot += sum[e] * c.q[a + e]
      for (let e = 0; e < 4; e++) sum[e] += (dot < 0 ? -weight : weight) * c.q[a + e]
      k += weight
    }
    own.k = total ? k / total : 0
    if (own.k) own.q.fromArray(sum).normalize()
  }
  function square() {
    if (own.k < 0.01) return
    const all = own.q.clone().multiply(turnOf(by.Hips).invert())
    if (all.w < 0) all.set(-all.x, -all.y, -all.z, -all.w)
    // A little of the sway of the hips stays: the trunk is alive, the weapon is laid on the target afterwards.
    const part = Q().slerp(all, 0.46 * own.k)
    for (const b of [by.Spine, by.Spine1]) setTurn(b, turnOf(b).premultiply(part))
  }

  const straight = 0.985
  // Two-bone limb: the end takes the given place, the middle joint keeps the side the clip gave it.
  function limb(S, E, H, goal, turned, k, pole = null) {
    if (k < 0.005) return
    const old = [S, E, H].map(b => b.quaternion.clone())
    const s = at(S), e = at(E), h = at(H), a = e.distanceTo(s), b = h.distanceTo(e)
    const d = goal.clone().sub(s)
    const length = clamp(d.length(), 0.08, pole ? (a + b) * straight : a + b - 0.003)
    d.normalize()
    const n = e.clone().sub(s)
    // A nearly straight leg has no side of its own, the hips tell where the knee goes.
    if (pole) n.addScaledVector(pole, 0.12)
    n.addScaledVector(d, -n.dot(d)).normalize()
    const c = clamp((a * a + length * length - b * b) / (2 * a * length), -1, 1)
    const elbow = s.clone().addScaledVector(d, a * c).addScaledVector(n, a * Math.sqrt(1 - c * c))
    point(S, e.sub(s), elbow.sub(s))
    at(E, e)
    at(H, h)
    point(E, h.sub(e), s.addScaledVector(d, length).sub(e))
    setTurn(H, turned)
    if (k < 1) {
      for (const [i, b] of [S, E, H].entries()) b.quaternion.slerpQuaternions(old[i], b.quaternion.clone(), k)
      S.updateMatrixWorld(true)
    }
  }
  const reach = (side, m, k) => limb(by[side + 'Arm'], by[side + 'ForeArm'], by[side + 'Hand'],
    V().setFromMatrixPosition(m), Q().setFromRotationMatrix(m1.extractRotation(m)), k)

  // Fingers close around the knuckle line. The line is taken from the open hand of the model.
  const fingers = {Left: [], Right: []}
  function openHand() {
    for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
      const line = at(by[side + 'HandPinky1']).sub(at(by[side + 'HandIndex1'])).normalize().multiplyScalar(sign)
      for (const name of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let i = 0; i < 3; i++) {
        const b = by[side + 'Hand' + name + (i + 1)]
        fingers[side].push({b, name, i, open: b.quaternion.clone(), axis: line.clone().applyQuaternion(turnOf(b).invert())})
      }
    }
  }
  function close(side, grip, k, other = null, u = 0) {
    if (k < 0.01) return
    for (const {b, name, i, open, axis} of fingers[side]) {
      const from = FINGERS[grip][name][i], to = other ? FINGERS[other][name][i] : from
      q2.setFromAxisAngle(axis, (from + (to - from) * u) * Math.PI / 180)
      b.quaternion.slerp(q3.copy(open).multiply(q2), k)
    }
    by[side + 'Hand'].updateMatrixWorld(true)
  }

  // Weapons lie in the soldier's axes, the hands follow.
  root.attach(gun)
  root.attach(pistol)
  for (const o of [gun, pistol]) {
    o.scale.setScalar(1)
    o.matrixAutoUpdate = false
  }
  const placed = b => M().compose(at(b), turnOf(b), ONE)
  const chestYaw = () => {
    const f = V(0, 0, -1).applyQuaternion(turnOf(by.Spine1).multiply(rest.chest))
    return Math.atan2(-f.x, -f.z)
  }
  const rifle = {hand: hold.hand.clone(), grip: hold.grip.clone(), blade: {}}
  rifle.grip.elements[14] += handguard
  const small = {hand: M(), grip: M()}, elbow = {}, sole = {}
  local(() => {
    openHand()
    turnOf(by.Head, rest.head)
    turnOf(by.Hips, rest.hips).invert()
    turnOf(by.Spine1, rest.chest).invert()
    for (const n of ['Left', 'Right']) sole[n] = {q: turnOf(by[n + 'Foot']), y: at(by[n + 'Foot']).y, x: at(by[n + 'UpLeg']).x}
  })
  // The moment in every step clip when each foot is about to leave the ground.
  const leaves = {}
  for (const k of GAITS) {
    const c = clips[k], way = COURSE[k.at(-1)], best = {Left: [-9, 0], Right: [-9, 0]}
    for (let i = 0; i < 30; i++) {
      blend([[k, 1, i / 30 * c.d]], true)
      local(() => {
        for (const n of ['Left', 'Right']) {
          const p = at(by[n + 'Foot']), behind = p.x * Math.sin(way) + p.z * Math.cos(way)
          if (p.y < sole[n].y + 0.07 && behind > best[n][0]) best[n] = [behind, i / 30]
        }
      })
    }
    leaves[k] = {Left: best.Left[1], Right: best.Right[1]}
  }
  for (const k of ['aim', 'aimC', 'pAim']) {
    blend([[k, 1, 0]], true)
    blend([[k, 1, 0]], false)
    local(() => {
      rifle.blade[k] = chestYaw()
      if (k === 'aim') for (const side of ['Left', 'Right']) {
        const [S, E, H] = ['Arm', 'ForeArm', 'Hand'].map(n => by[side + n]), u = at(E).sub(at(S)).normalize(), f = at(H).sub(at(E))
        elbow[side] = {fore: E.quaternion.clone(), hand: H.quaternion.clone(),
          bend: f.addScaledVector(u, -f.dot(u)).normalize().applyQuaternion(turnOf(S).invert())}
      }
      if (k !== 'pAim') return
      // the pistol points straight ahead when the clip aims it
      const R = placed(by.RightHand)
      const o = V().setFromMatrixPosition(rifle.hand).applyMatrix4(R)
      small.hand.copy(R).invert().multiply(M().makeTranslation(o.x, o.y, o.z))
      // The clip holds the pistol too low: the web of the hand belongs right under the slide.
      small.hand.multiply(M().makeTranslation(0, 0.028, -0.006))
      small.grip.copy(small.hand).invert().multiply(R.clone().invert()).multiply(placed(by.LeftHand))
    })
  }
  small.grip.elements[12] += 0.077 // the clip holds a wider weapon
  small.grip.elements[13] += 0.024
  small.grip.elements[14] -= 0.022
  for (const w of [rifle, small]) w.back = w.hand.clone().invert()
  const hang = rifle.grip.clone().invert()
  // The left hand on a magazine: the same turn as on the handguard, lower and further back.
  const mags_ = {rifle: rifle.grip.clone().setPosition(-0.075, -0.125, -0.12), pistol: small.grip.clone()}
  mags_.pistol.setPosition(-0.05, -0.15, 0.06)
  for (const m of Object.values(mags)) m.matrixAutoUpdate = false
  const eyeAt = V(0, 0.075, -0.075)

  let prev = -1, clock = 0, phase = seed % 1, dead = null, crouched = false
  let raise = 0, low = 0, short = 0, kick = 0, jumpLegs = 0, jumpArms = 0, ready = 0
  let fired = -99, target = null, yaw = 0, pitch = 0, reloading = null, throwing = null, swap = -1, next = null
  let weapon = pistol.visible ? 'pistol' : 'rifle'
  const push = {x: 0, v: 0}
  let landing = false
  // The step that takes the speed: one foot is set down ahead and holds its place in the world.
  let squat = 0
  let brake = null, top = {v: 0, x: 0, z: 0, at: 0}
  const track = {Left: null, Right: null}, seat = {y: null}
  let brace = 0
  const vel = V(), was = V(), lean = {f: 0, s: 0}
  // hips: turn of the hips against the chest. foot: height of the ground under each foot.
  let hips = 0, way = 'F', faced = null, still = 0, stepping = false, sway = 0, side = 0
  // climb: how much the step is shortened on the way up a steep slope.
  const load = {x: 0, v: 0}, foot = {Left: 0, Right: 0, on: 0, climb: 0}, jolt = {x: 0, z: 0, vx: 0, vz: 0}

  const self = {
    root, update, die, revive, shoot, reload, toss, palm, gun, equip, flinch, ground: null, solid: null, muzzle: nozzle, skinned: true,
    alert: false, speed: 0, steady: false, heading: 0, pitch: 0, arming: false, leap: null, jt: 0, steps: [],
    thud: null // force of the fall, 0..1, in the frame when the body meets the ground
  }

  function show(name) {
    weapon = name
    gun.visible = name === 'rifle'
    pistol.visible = !gun.visible
    next = null
  }
  function equip(name) {
    if (name !== 'pistol') name = 'rifle'
    if (name === (next ?? weapon)) return
    reloading = null
    if (prev < 0) return show(name)
    next = name
    swap = 0
  }

  function pose(dt) {
    const d = dead ? ease((clock - dead.at) / 0.12) : 0
    const alive = 1 - d
    let rl = 0, th = 0
    if (reloading) {
      const t = clock - reloading.at, left = reloading.for - t
      if (left <= 0) reloading = null
      else rl = ease(Math.min(t / 0.18, left / 0.25))
    }
    let clip = THROW.from, stepped = THROW.from, step = 0
    if (throwing) {
      const t = clock - throwing.at, rate = (THROW.release - THROW.from) / throwing.release
      const end = throwing.release + (THROW.to - THROW.release) / 1.35 + 0.2
      clip = Math.min(THROW.to, THROW.from + t * (t < throwing.release ? rate : 1.35))
      if (t > throwing.release) clip = Math.min(THROW.to, THROW.release + (t - throwing.release) * 1.35)
      stepped = t > throwing.release ? THROW.release + (t - throwing.release) * 1.35 : clip
      const whole = throwing.release + (THROW.stand - THROW.release) / 1.35
      step = ease(Math.min(t / 0.12, (whole - t) / 0.12)) * legs.idle * (1 - jumpLegs)
      if (t >= Math.max(end, whole)) throwing = null
      else if (t < end) th = ease(Math.min(Math.max(t / 0.16, ready), (end - t) / 0.26))
    }
    th = Math.max(th, ease(ready))
    if (th > 0.99) rl = 0
    const up = alive * (1 - th) * (1 - rl), aim = raise * up, calm = (1 - raise) * up * (1 - jumpArms)
    const cycle = name => phase * clips[name].d
    const idle = name => (clock + seed * 1.31) % clips[name].d
    const body = [], arms = []
    let running = 0, jogging = 0
    for (const k of LEGS) {
      const t = clips[k].stride ? cycle(k) : idle(k)
      body.push([k, legs[k] * alive * (1 - jumpLegs) * (1 - step), t])
      arms.push([k, legs[k] * calm * (1 - short), t])
      if (/jog|sprint/.test(k)) running += legs[k]
      if (/jog/.test(k)) jogging += legs[k]
    }
    arms.push(['aim', aim * (1 - low) * (1 - short), idle('aim')], ['aimC', aim * low * (1 - short), idle('aimC')],
      ['pAim', aim * short, idle('pAim')], ['pLow', calm * short * (1 - running), idle('pLow')],
      ['pJog', calm * short * jogging, cycle('pJog')], ['pSprint', calm * short * legs.sprintF, cycle('pSprint')])
    if (self.leap) {
      const w = (1 - raise) * up * jumpArms
      body.push(['jump' + self.leap, jumpLegs * alive, self.jt])
      // The clip with a pistol throws both arms wide. Two hands keep it in front of the chest, the clip only stirs them.
      arms.push(['jump' + self.leap, w, self.jt])
    }
    if (reloading) arms.push([reloading.pistol ? 'pAim' : 'reload', rl * alive * (1 - th), reloading.pistol ? idle('pAim') : (clock - reloading.at) / reloading.for * clips.reload.d])
    arms.push(['throw', th * alive, clip])
    if (step) body.push(['throw', step * alive, stepped])
    if (dead) for (const list of [body, arms]) list.push([dead.clip, d, dead.start + (clock - dead.at) * dead.rate])
    blend(body, true)
    blend(arms, false)
    stance(arms)
    local(() => {
      square()
      plant(dt, alive)
      if (dead) limp(dt, 1 - alive)
      stand(dt)
      crouching(alive, aim)
      hands(dt, alive, aim, th, rl)
      change_(dt)
      catchUp(dt)
      if (dead && dt) land(dt)
    })
  }

  // The hips follow the way of walking, the chest keeps its own. Then each foot finds the ground.
  // Notes every foot that comes down, so the sound of a step falls together with the boot.
  const lifted = {Left: false, Right: false}
  function tread(walking) {
    for (const name of ['Left', 'Right']) {
      const y = at(by[name + 'Foot']).y
      if (!walking) lifted[name] = false
      else if (y > 0.2 * size) lifted[name] = true
      else if (lifted[name] && y < 0.17 * size) {
        lifted[name] = false
        if (self.steps.length < 4) self.steps.push(name)
      }
    }
  }

  function plant(dt, alive) {
    if (dead) {
      const p = by.Hips.position
      if (dead.ride) {
        // The clip runs on along the course of the soldier, stops at a wall and follows the ground.
        const c = Math.cos(dead.course), s = Math.sin(dead.course), x = p.x * c + p.z * s, z = p.z * c - p.x * s
        const far = Math.max(Math.hypot(x, z), 0.001), k = root.scale.x, a = Math.cos(root.rotation.y), b = Math.sin(root.rotation.y)
        const spot = u => [root.position.x + (x * a + z * b) * u * k, root.position.z + (z * a - x * b) * u * k]
        dead.held ||= far > 0.05 && !!self.solid?.(...spot(1 + ((dead.fly ? dead.fly.gone + 0.1 : 0) + 0.75) / far))
        if (!dead.held) {
          Object.assign(dead, {x, z})
          if (self.ground) dead.y = (self.ground(...spot(1)) - (self.floor ?? root.position.y)) / root.scale.y
        }
        p.set(dead.x, p.y + dead.y * (1 - alive), dead.z)
      } else {
        p.x += dead.x
        p.z += dead.z
      }
      if (dead.fly) hurl(p)
      by.Hips.updateMatrixWorld(true)
    }
    const twist = hips * alive + (dead ? dead.turn * (1 - alive) : 0)
    if (Math.abs(twist) > 0.003) {
      bend(by.Hips, UP, twist)
      if (alive > 0.01) for (const b of [by.Spine, by.Spine1]) bend(b, UP, -hips * alive * 0.5)
    }
    const flying = self.leap && self.jt < hop[self.leap].touch
    foot.on = dt ? damp(foot.on, self.ground && !dead && !flying ? 1 : 0, flying ? 20 : 12, dt) : foot.on || (self.ground && !dead ? 1 : 0)
    if (dt && !brake) tread(!dead && !self.leap && alive > 0.9)
    if (!self.ground || foot.on < 0.01) return
    const s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y), k = root.scale.x
    const level = (x, z) => (self.ground(root.position.x + (x * c + z * s) * k, root.position.z + (z * c - x * s) * k) - (self.floor ?? root.position.y)) / root.scale.y
    const way = [-Math.sin(self.heading) * 0.4, -Math.cos(self.heading) * 0.4]
    const steep = self.speed > 0.1 ? (level(...way) - level(-way[0], -way[1])) / 0.8 : 0
    foot.climb = dt ? damp(foot.climb, SHORTER * ease((steep - 0.15) / 0.25), 8, dt) : 0
    const feet = ['Left', 'Right'].map(name => {
      const b = by[name + 'Foot'], p = at(b), hip = at(by[name + 'UpLeg'])
      p.x += (hip.x - p.x) * foot.climb
      p.z += (hip.z - p.z) * foot.climb
      const h = clamp(level(p.x, p.z), -0.45, 0.45)
      const near = 1 - ease((p.y - 0.15) / 0.18)
      const w = h > 0 ? 0.45 + 0.55 * near : 1
      // on a quick way down the ground runs from under the foot, so a low one follows it closely
      foot[name] = dt ? damp(foot[name], h * w, 24 + 76 * near, dt) : h
      const n = V((level(p.x - 0.1, p.z) - level(p.x + 0.1, p.z)) * near, 0.2, (level(p.x, p.z - 0.1) - level(p.x, p.z + 0.1)) * near).normalize()
      return {name, b, p, n, turned: turnOf(b)}
    })
    const dip = load.x * alive * foot.on * (1 - 0.6 * low)
    if (Math.abs(foot.Left) + Math.abs(foot.Right) < 0.004 && dip < 0.002) return
    let drop = Math.min(0, foot.Left, foot.Right) * foot.on
    // Both feet must stay within reach: the hips sink as far as the longer leg asks.
    for (const {name, p} of feet) {
      const hip = at(by[name + 'UpLeg']), knee = at(by[name + 'Leg'])
      const most = (hip.distanceTo(knee) + knee.distanceTo(p)) * straight, flat = Math.hypot(p.x - hip.x, p.z - hip.z)
      const top = p.y + foot[name] * foot.on + Math.sqrt(Math.max(0, most * most - flat * flat))
      drop = Math.min(drop, Math.max(-0.4, top - hip.y))
    }
    foot.sink = dt ? damp(foot.sink ?? 0, drop, 16, dt) : drop
    drop = foot.sink - dip
    const ahead = V(0, 0.6, -1).applyQuaternion(turnOf(by.Hips).multiply(rest.hips))
    by.Hips.position.y += drop
    by.Hips.updateMatrixWorld(true)
    for (const {name, b, p, n, turned} of feet) {
      p.y += foot[name] * foot.on
      limb(by[name + 'UpLeg'], by[name + 'Leg'], b, p, q2.setFromUnitVectors(UP, n).clone().multiply(turned), 1, ahead)
    }
  }

  const under = (x, z) => self.ground ? (self.ground(...away(x, z)) - (self.floor ?? root.position.y)) / root.scale.y : 0
  const away = (x, z) => {
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), k = root.scale.x
    return [root.position.x + (x * c + z * s) * k, root.position.z + (z * c - x * s) * k]
  }
  const back = (x, z) => {
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), k = root.scale.x
    x = (x - root.position.x) / k
    z = (z - root.position.z) / k
    return [x * c - z * s, x * s + z * c]
  }
  // cur: velocity in the world. The run breaks off when little of its speed is left along the old course.
  function braking(time, x, z, v, off) {
    if (off) brake = null
    const along = x * top.x + z * top.z
    if (!brake && !off && top.v > 2.9 && time - top.at < 0.25 && along < 0.42 * top.v && (v < 0.42 * top.v || along < 0) && track.Left && foot.on > 0.5) {
      const rest = along > 0 ? along * along / 72 : 0, reach = (along < -0.5 ? 0.1 : 0.32) * Math.min(1, top.v / 4)
      const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), feet = {}, score = {}
      for (const n of ['Left', 'Right']) {
        // the hip of this foot beside the course
        const hx = sole[n].x * c * root.scale.x, hz = -sole[n].x * s * root.scale.x, u = hx * top.x + hz * top.z
        const t = track[n], ahead = (t.x - root.position.x) * top.x + (t.z - root.position.z) * top.z
        feet[n] = {from: {...t, q: t.q.clone()}, side: [hx - u * top.x, hz - u * top.z], hip: u}
        score[n] = ahead + u + (t.y > sole[n].y + 0.05 ? 0.12 : 0)
      }
      const lead = score.Left > score.Right ? 'Left' : 'Right'
      for (const n of ['Left', 'Right']) {
        const f = feet[n], on = f.from.y < sole[n].y + 0.06, u = n === lead ? rest + reach + Math.max(0, f.hip) : -0.14
        f.x = root.position.x + top.x * u + f.side[0] * 1.25
        f.z = root.position.z + top.z * u + f.side[1] * 1.25
        // a foot that stands already stays where it is
        if (n !== lead && on) Object.assign(f, {x: f.from.x, z: f.from.z})
        if (n === lead && self.solid?.(f.x + top.x * 0.1, f.z + top.z * 0.1)) Object.assign(f, {x: f.from.x, z: f.from.z})
        f.free = n === lead ? 0.28 : 0.16
        f.last = 0.18
      }
      brake = {at: time, lead, feet, x: top.x, z: top.z, v: top.v, turned: false, k: 0, drop: 0, sound: false}
    } else if (brake && !brake.turned) {
      const t = time - brake.at, u = x * brake.x + z * brake.z
      // Off the other way, or on again: the planted foot pushes and leaves last.
      if (v > 0.8 && (u < 0 || t > 0.1 && u > 0.5 * brake.v)) {
        const other = brake.lead === 'Left' ? 'Right' : 'Left'
        brake.turned = true
        brake.away = u < 0
        Object.assign(brake.feet[other], {free: Math.max(t, 0.06), last: 0.15})
        Object.assign(brake.feet[brake.lead], {free: Math.max(t + 0.07, 0.13), last: 0.14})
        return true
      }
    }
    if (brake && time - brake.at > Math.max(...Object.values(brake.feet).map(f => f.free + f.last))) brake = null
    if (v >= top.v || time - top.at > 0.2) top = {v, x: v ? x / v : 0, z: v ? z / v : 0, at: time}
    return false
  }
  const SET = 0.08
  // The step to a halt takes the feet away from the clip. On the way there and back no joint of a leg turns
  // faster than in a run, radians a second, however far the foot has to go.
  const QUICK = 22, held_ = {Left: null, Right: null, trunk: null}
  let chase = false
  function follow(dt) {
    let late = false
    for (const n of ['Left', 'Right']) {
      const leg = [by[n + 'UpLeg'], by[n + 'Leg'], by[n + 'Foot']], was = held_[n]
      if (chase && was && dt) {
        let cut = false
        for (const [i, b] of leg.entries()) {
          const a = was[i].angleTo(b.quaternion)
          if (a <= QUICK * dt) continue
          b.quaternion.copy(was[i].clone().slerp(b.quaternion, QUICK * dt / a))
          cut = true
        }
        if (cut) {
          late = true
          leg[0].updateMatrixWorld(true)
          const p = at(leg[2]), least = under(p.x, p.z) + sole[n].y * 0.97
          if (p.y < least) limb(...leg, V(p.x, least, p.z), turnOf(leg[2]), 1)
        }
      }
      held_[n] = leg.map(b => b.quaternion.clone())
    }
    chase = !!brake || late
  }
  function stand(dt) {
    if (dead) {
      chase = false
      held_.Left = held_.Right = held_.trunk = null
      return
    }
    const trunk = [by.Hips, by.Spine1]
    // The push-off starts the clip at another moment: the hips and the chest do not jump there with it.
    if (chase && held_.trunk && dt) for (const [i, b] of trunk.entries()) {
      const was = held_.trunk[i], a = was.angleTo(b.quaternion)
      if (a > 0.8 * QUICK * dt) b.quaternion.copy(was.clone().slerp(b.quaternion, 0.8 * QUICK * dt / a))
    }
    by.Hips.updateMatrixWorld(true)
    const face = Q().setFromAxisAngle(UP, root.rotation.y)
    if (brake) {
      const t = clock - brake.at, end = Math.max(...Object.values(brake.feet).map(f => f.free))
      const k = ease(t / SET) * (1 - ease((t - end) / 0.18)), size_ = Math.min(1, brake.v / 4)
      const [ox, oz] = [root.position.x, root.position.z], [px, pz] = back(ox - brake.x, oz - brake.z)
      // The body sinks and leans away from the old course: a little to stop, much to go back.
      brake.k = damp(brake.k, brake.away ? 0.3 : 0.12, 17, dt)
      const nose = V(0, 0, -1).applyQuaternion(turnOf(by.Hips).multiply(rest.hips)), pelvis = root.rotation.y + Math.atan2(-nose.x, -nose.z)
      const goals = ['Left', 'Right'].map(n => {
        const f = brake.feet[n], b = by[n + 'Foot'], p = at(b), q = turnOf(b), u = ease(t / (n === brake.lead ? SET : SET * 1.6)), w = ease((t - f.free) / f.last)
        const [x, z] = back(f.from.x + (f.x - f.from.x) * u, f.from.z + (f.z - f.from.z) * u)
        const flat = under(x, z)
        const far = Math.hypot(f.x - f.from.x, f.z - f.from.z), y = flat + f.from.y + (sole[n].y - f.from.y) * u + Math.min(0.07, far * 0.2) * Math.sin(Math.PI * u)
        // the sole lies flat, turned halfway to where the body looks
        const course = Math.atan2(-brake.x, -brake.z), out = (n === 'Left' ? 1 : -1) * 0.14
        f.yaw ??= course + clamp(angleDelta(course, root.rotation.y), -1.2, 1.2) + out
        f.yaw0 ??= f.yaw
        if (t < f.free) f.yaw += angleDelta(f.yaw, root.rotation.y + out) * (1 - Math.exp(-(brake.away ? 10 : 2) * dt))
        // it turns on the ball no later than the ankle asks
        f.yaw = pelvis + out + clamp(angleDelta(pelvis + out, f.yaw), -0.6, 0.6)
        const flat_ = Q().setFromAxisAngle(UP, f.yaw - root.rotation.y).multiply(sole[n].q)
        // A foot left behind rolls onto its toe, a foot far ahead stands on its heel.
        const hip = at(by[n + 'UpLeg']), fx = -Math.sin(f.yaw - root.rotation.y), fz = -Math.cos(f.yaw - root.rotation.y)
        const gone = (hip.x - x) * fx + (hip.z - z) * fz, roll = clamp(gone > 0 ? (gone - 0.08) * 2.4 : (gone + 0.22) * 1.2, gone > 0 ? 0 : -0.3, gone > 0 ? 0.95 : 0) * u
        flat_.premultiply(Q().setFromAxisAngle(V(-fz, 0, fx), -roll))
        const heel = roll > 0 ? 0.14 * size : 0.05 * size, rise = heel * Math.sin(Math.abs(roll)), shift = roll > 0 ? heel * (1 - Math.cos(roll)) : 0
        flat_.premultiply(Q().setFromUnitVectors(UP, V(under(x - 0.1, z) - under(x + 0.1, z), 0.2, under(x, z - 0.1) - under(x, z + 0.1)).normalize()))
        const turned = face.clone().invert().multiply(Q().setFromAxisAngle(UP, f.yaw - f.yaw0)).multiply(f.from.q).slerp(flat_, u).slerp(q, w)
        const step = Math.hypot(p.x - x, p.z - z), g = V(x + fx * shift, y + rise, z + fz * shift).lerp(p, w)
        g.y += Math.min(0.09, step * 0.2) * Math.sin(Math.PI * w)
        g.y = Math.max(g.y, under(g.x, g.z) + sole[n].y * 0.97)
        return {n, b, g, turned}
      })
      const tip = brake.k * k * size_, axis = V(pz, 0, -px).normalize()
      bend(by.Hips, axis, tip * 0.45)
      bend(by.Spine, axis, tip * 0.55)
      let drop = -0.05 * k * size_
      by.Hips.updateMatrixWorld(true)
      for (const {n, g} of goals) {
        const hip = at(by[n + 'UpLeg']), knee = at(by[n + 'Leg']), most = (hip.distanceTo(knee) + knee.distanceTo(at(by[n + 'Foot']))) * straight
        drop = Math.min(drop, Math.max(-0.2, g.y + Math.sqrt(Math.max(0, most * most - (g.x - hip.x) ** 2 - (g.z - hip.z) ** 2)) - hip.y))
      }
      brake.drop = clamp(damp(brake.drop, drop, 26, dt), brake.drop - 2 * dt, brake.drop + 2 * dt)
      // The clip may jump to another moment and the legs may ask for more: the hips never move up or down faster than this, m/s.
      const seated = by.Hips.position.y + brake.drop * Math.max(k, 0), most_ = 1.6 * dt
      by.Hips.position.y = seat.y === null ? seated : clamp(seated, seat.y - most_, seat.y + most_)
      by.Hips.updateMatrixWorld(true)
      const ahead = V(0, 0.6, -1).applyQuaternion(turnOf(by.Hips).multiply(rest.hips))
      for (const {n, b, g, turned} of goals) limb(by[n + 'UpLeg'], by[n + 'Leg'], b, g, turned, 1, ahead)
      if (!brake.sound && t >= SET) {
        brake.sound = true
        if (self.steps.length < 4) self.steps.push(brake.lead)
      }
    }
    if (brake) chase = true
    held_.trunk = trunk.map(b => b.quaternion.clone())
    follow(dt)
    seat.y = by.Hips.position.y
    for (const n of ['Left', 'Right']) {
      const b = by[n + 'Foot'], p = at(b), [x, z] = away(p.x, p.z)
      track[n] = {x, z, y: p.y - under(p.x, p.z), q: face.clone().multiply(turnOf(b))}
    }
  }

  // With the weapon up the crouched walk brings the hips over the standing foot and the chest over the knees.
  function crouching(alive, aim) {
    const side = legs.sneakL + legs.sneakR + legs.sneakB, on = (1 - jumpLegs) * alive
    const walk = ease(aim) * (legs.sneakF + side * 0.4) * on, bow = 4 * squat * (1 - squat) * (legs.idle + legs.crouch) * on
    if (walk + bow < 0.01) return
    const feet = ['Left', 'Right'].map(n => ({n, b: by[n + 'Foot'], p: at(by[n + 'Foot']), q: turnOf(by[n + 'Foot'])}))
    const c = Math.cos(hips), s = Math.sin(hips), F = V(-1, 0, 0)
    by.Hips.position.x -= 0.11 * walk * s
    by.Hips.position.z -= 0.11 * walk * c
    by.Hips.updateMatrixWorld(true)
    bend(by.Hips, F, 0.14 * walk + 0.05 * bow)
    bend(by.Spine, F, 0.12 * walk + 0.08 * bow)
    bend(by.Spine1, F, 0.1 * walk + 0.05 * bow)
    const ahead = V(0, 0.6, -1).applyQuaternion(turnOf(by.Hips).multiply(rest.hips))
    for (const {n, b, p, q} of feet) limb(by[n + 'UpLeg'], by[n + 'Leg'], b, p, q, 1, ahead)
  }

  // The pistol is up in the very frame of a shot. The free hand needs a moment to join it.
  const free = ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map(n => ({b: by['Left' + n], q: null}))
  // Another weapon in the hands: they go over to it at the pace of an arm, not in one frame. Until both are there
  // the new weapon lies in the right hand.
  const ARMS = ['Left', 'Right'].flatMap(n => ['Arm', 'ForeArm', 'Hand'].map(k => by[n + k])).concat(by.Neck, by.Head)
  let armed_ = null, had = null, over = false
  function change_(dt) {
    if (armed_ && armed_ !== weapon && swap >= 0) over = true
    if (dead || throwing || reloading || swap < 0 && !over) over = false
    armed_ = weapon
    if (over && had && dt) {
      let late = false
      for (const [i, b] of ARMS.entries()) {
        const a = had[i].angleTo(b.quaternion), most = (i < 6 ? QUICK : 10) * dt
        if (a <= most) continue
        b.quaternion.copy(had[i].clone().slerp(b.quaternion, most / a))
        late = true
      }
      over = late
      if (late) {
        for (const n of ['LeftArm', 'RightArm', 'Neck']) by[n].updateMatrixWorld(true)
        const [held, w] = weapon === 'pistol' ? [pistol, small] : [gun, rifle]
        held.matrix.copy(placed(by.RightHand).multiply(w.hand))
      }
    }
    had = ARMS.map(b => b.quaternion.clone())
  }
  function catchUp(dt) {
    const on = weapon === 'pistol' && !dead && prev >= 0
    for (const f of free) {
      const gap = on && f.q ? f.q.angleTo(f.b.quaternion) : 0
      if (gap > 14 * dt + 0.001) f.b.quaternion.slerpQuaternions(f.q, f.b.quaternion.clone(), 14 * dt / gap)
      f.q = (f.q ?? Q()).copy(f.b.quaternion)
    }
    free[0].b.updateMatrixWorld(true)
  }
  // The clip leads the fall, but the body is loose: head, arms and legs lag behind every jerk of the hips,
  // swing out, and come to rest on the ground, which may be a slope.
  const LOOSE = {Head: [95, 9, 0.12], LeftHand: [85, 7, 0.05], RightHand: [110, 9, 0.07], LeftFoot: [130, 12, 0.09], RightFoot: [130, 12, 0.09]}
  // Thrown by a blast: up and away from it, tipping over on the way, then down where the clip lies.
  function hurl(p) {
    const f = dead.fly, t = Math.max(0, clock - dead.at), u = Math.min(t / f.time, 1)
    const go = f.far * (1 - (1 - Math.min(t / (f.time * 1.3), 1)) ** 2), k = root.scale.x
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), reach = (go + Math.hypot(dead.x, dead.z) + 0.85) * k
    if (go > f.gone && !f.held) {
      f.held = !!self.solid?.(root.position.x + (f.x * c + f.z * s) * reach, root.position.z + (f.z * c - f.x * s) * reach)
      if (!f.held) f.gone = go
    }
    const level = (x, z) => self.ground ? (self.ground(root.position.x + (x * c + z * s) * k, root.position.z + (z * c - x * s) * k) - (self.floor ?? root.position.y)) / root.scale.y : 0
    const from = level(p.x, p.z)
    p.x += f.x * f.gone
    p.z += f.z * f.gone
    p.y += 4 * f.top * u * (1 - u) + level(p.x, p.z) - from
    by.Hips.updateMatrixWorld(true)
    // The push in the back folds him forward at once, until the clip itself lies down.
    const fold = f.dive ? f.tip * ease(t / 0.12) * (1 - ease((t - 0.3) / 0.32)) : 0, axis = V(f.z, 0, -f.x)
    if (fold < 0.005) return
    bend(by.Hips, axis, fold * 0.75)
    bend(by.Spine, axis, fold * 0.3)
    for (const n of ['LeftArm', 'RightArm']) bend(by[n], axis, fold * 0.6)
  }
  // The hips of the finished pose reach the ground, wherever the clip and the blast have carried them.
  const FLAT = 0.3
  function land(dt) {
    if (dead.down) return
    const p = at(by.Hips), k = root.scale.x, s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y)
    const under = self.ground ? (self.ground(root.position.x + (p.x * c + p.z * s) * k, root.position.z + (p.z * c - p.x * s) * k) - (self.floor ?? root.position.y)) / root.scale.y : 0
    const y = p.y - under, v = dead.high === undefined ? 0 : (dead.high - y) / dt
    dead.high = y
    dead.fast = Math.max(v, (dead.fast ?? 0) - 6 * dt)
    if (y > FLAT || clock - dead.at < 0.12) return
    dead.down = true
    self.thud = clamp(dead.fly ? 0.75 + 0.06 * dead.fast : 0.2 + 0.13 * dead.fast, 0.3, 1)
  }
  function limp(dt, k) {
    const s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y), m = root.scale.x
    const level = (x, z) => self.ground ? (self.ground(root.position.x + (x * c + z * s) * m, root.position.z + (z * c - x * s) * m) - (self.floor ?? root.position.y)) / root.scale.y : 0
    const h = at(by.Hips), here = level(h.x, h.z)
    if (!dead.ride) by.Hips.position.y += clamp(here, -0.4, 0.4) * k
    const down = k * ease((0.62 - (h.y - (dead.ride ? here : 0))) / 0.35)
    if (down > 0.01 && self.ground) {
      const n = V(level(h.x - 0.4, h.z) - level(h.x + 0.4, h.z), 0.8, level(h.x, h.z - 0.4) - level(h.x, h.z + 0.4)).normalize()
      if (n.y < 0.9999 && n.y > 0.7) setTurn(by.Hips, Q().slerp(Q().setFromUnitVectors(UP, n), down).multiply(turnOf(by.Hips)))
    }
    by.Hips.updateMatrixWorld(true)
    const now = at(by.Hips)
    dead.rag ??= Object.fromEntries(Object.keys(LOOSE).map(n => [n, {x: V(), v: V((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2)}]))
    if (dt > 0) {
      const v = now.clone().sub(dead.was ?? now).divideScalar(dt)
      dead.push = v.clone().sub(dead.speed ?? v).divideScalar(dt).clampLength(0, 45)
      dead.speed = v
      dead.was = now.clone()
      dead.rest = Math.min(1, (dead.rest ?? 0) + (down > 0.95 ? dt / 0.5 : 0))
      for (const [n, {x, v: u}] of Object.entries(dead.rag)) for (let left = dt; left > 1e-9;) {
        const [K, D] = LOOSE[n], step = Math.min(left, 1 / 120)
        u.addScaledVector(x, -K * step).addScaledVector(u, -D * step).addScaledVector(dead.push, (n === 'Head' ? -0.25 : -0.55) * step)
        x.addScaledVector(u, step).clampLength(0, 0.17)
        left -= step
      }
    }
    const neck = dead.rag.Head.x, far = neck.length()
    if (far > 0.004) bend(by.Neck, V().crossVectors(at(by.Head).sub(at(by.Neck)).normalize(), neck).normalize(), Math.min(far / 0.22, 0.6) * k)
    for (const [n, parts] of [['LeftHand', ['LeftArm', 'LeftForeArm']], ['RightHand', ['RightArm', 'RightForeArm']], ['LeftFoot', ['LeftUpLeg', 'LeftLeg']], ['RightFoot', ['RightUpLeg', 'RightLeg']]]) {
      const b = by[n], p = at(b).add(dead.rag[n].x), floor = level(p.x, p.z) + LOOSE[n][2]
      if (p.y > floor) p.y += (floor - p.y) * 0.75 * ease(dead.rest ?? 0) * k * (1 - ease((p.y - floor - 0.25) / 0.2))
      else p.y += (floor - p.y) * k
      // the whole limb swings from its root, so the elbow and the knee keep the bend of the clip
      const o = at(by[parts[0]]), from = at(b).sub(o).normalize(), axis = V().crossVectors(from, p.sub(o).normalize()), sin = axis.length()
      if (sin > 0.003) bend(by[parts[0]], axis.divideScalar(sin), Math.min(Math.asin(Math.min(sin, 1)), 0.6) * k)
    }
  }

  let drag = null
  function hands(dt, alive, aim, th, rl) {
    const pistolNow = weapon === 'pistol', w = pistolNow ? small : rifle, R = by.RightHand
    const dir = V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    const right = V().crossVectors(dir, UP).normalize()
    const a = ease(aim)
    // the trunk leans into a turn, forward when speeding up and back when braking
    const k = alive * (1 - 0.6 * raise)
    if (Math.abs(lean.f) + Math.abs(lean.s) > 0.002 && k > 0.01) for (const b of [by.Spine, by.Spine1]) {
      bend(b, V(-1, 0, 0), lean.f * 0.5 * k)
      bend(b, V(0, 0, 1), lean.s * 0.5 * k)
    }
    if (a > 0.01) {
      const blade = pistolNow ? rifle.blade.pAim : rifle.blade.aim * (1 - low) + rifle.blade.aimC * low
      const y = clamp(angleDelta(chestYaw(), yaw + blade) * a, -1.3, 1.3)
      bend(by.Spine, UP, y * 0.45)
      bend(by.Spine1, UP, y * 0.55)
      bend(by.Spine1, right, (pitch * 0.55 + 0.02 * kick) * a)
      // A shot knocks the right shoulder back; in a burst the soldier leans into the weapon.
      bend(by.Spine, right, (0.6 * push.x - 0.05 * brace) * a)
      bend(by.Spine1, right, (1.1 * push.x - 0.04 * brace) * a)
      bend(by.Spine1, UP, -1.3 * push.x * a)
    }
    if (a > 0.01 && !pistolNow) {
      const d = at(by.Neck).sub(at(by.Hips)), side = Math.atan2(d.dot(right), d.y)
      const back = -clamp(side - 0.05, 0, 0.35) * 0.8 * a
      bend(by.Spine, dir, back * 0.6)
      bend(by.Spine1, dir, back * 0.4)
    }
    if (pistolNow && reloading && rl > 0.01) {
      // The eyes and the shoulder follow the left hand to the belt and back up.
      const u = (clock - reloading.at) / reloading.for
      const down = between(u, 0.14, 0.36) * (1 - between(u, 0.5, 0.72)), push = pulse(u, 0.72, 0.755, 0.88)
      for (const b of [by.Spine, by.Spine1]) {
        bend(b, right, (-0.05 - 0.06 * down + 0.02 * push) * rl)
        bend(b, UP, 0.03 * down * rl)
      }
      bend(by.Neck, right, -0.28 * rl * (0.6 + 0.4 * down))
    }
    if (Math.abs(jolt.x) + Math.abs(jolt.z) > 0.002 && alive > 0.01) for (const [b, u] of [[by.Spine, 0.4], [by.Spine1, 0.6], [by.Neck, 0.5]]) {
      bend(b, V(1, 0, 0), jolt.z * u * alive)
      bend(b, V(0, 0, 1), -jolt.x * u * alive)
    }
    if (alive > 0.01) {
      const look = Q().setFromAxisAngle(UP, clamp(yaw, -1.1, 1.1))
        .multiply(q2.setFromAxisAngle(V(1, 0, 0), clamp(pitch, -0.7, 0.6) * 0.85 - (pistolNow ? 0.05 : 0.06) * a))
        .multiply(q3.setFromAxisAngle(V(0, 0, 1), -(pistolNow ? 0.02 : 0.1) * a)).multiply(rest.head)
      const amount = alive * (1 - rl * 0.65) * 0.85, neck = turnOf(by.Neck), head = turnOf(by.Head)
      setTurn(by.Neck, head.clone().slerp(look, amount * 0.5).multiply(head.clone().invert()).multiply(neck))
      if (a > 0.01 && !pistolNow) bend(by.Neck, right, -0.12 * a)
      setTurn(by.Head, turnOf(by.Head).slerp(look, amount))
    }
    // The right shoulder comes up and forward with the butt, so the head has less way to go.
    if (a > 0.01 && !pistolNow) {
      bend(by.RightShoulder, dir, -0.2 * a)
      bend(by.RightShoulder, UP, 0.12 * a)
    }
    // The butt sits in the shoulder, the barrel looks at the target.
    const carried = placed(R).multiply(w.hand), place = carried.clone()
    if (a > 0.001) {
      const shoulder = at(by.RightArm)
      const from = V().setFromMatrixPosition(carried).addScaledVector(UP, pistolNow ? -0.008 : 0.125)
        .addScaledVector(right, pistolNow ? 0 : -0.015 - 0.045 * low).sub(shoulder)
      const fore = V().setFromMatrixColumn(carried, 2).negate().normalize()
      const line = dir.clone(), o = V()
      for (let i = 0; i < 2; i++) {
        o.copy(from).applyQuaternion(q1.setFromUnitVectors(fore, line)).add(shoulder)
        if (target) line.copy(goal()).sub(o.clone().addScaledVector(UP, 0.062)).normalize()
        // never further from the body than the smoothed direction allows
        if (line.dot(dir) < 0.9) line.copy(dir)
      }
      o.addScaledVector(line, -0.022 * kick - 0.7 * push.x)
      // On its way up the weapon swings out ahead of the shoulder and settles back into it.
      if (!pistolNow) o.addScaledVector(line, 0.16 * a * (1 - a)).addScaledVector(UP, -0.12 * a * (1 - a))
      line.addScaledVector(UP, (pistolNow ? 0.09 : 0.012) * kick + (pistolNow ? 1.6 : 0.5) * push.x).addScaledVector(right, side * kick).normalize()
      const r = V().crossVectors(line, UP).normalize(), u = V().crossVectors(r, line)
      mixTo(place, M().makeBasis(r, u, line.negate()).setPosition(o), a)
    }
    // At ease the barrel looks at the ground ahead and trails a little behind a turn.
    let slack = pistolNow ? 0 : alive * (1 - th) * (1 - rl) * (1 - a) * (1 - jumpArms)
    let steps = 0, down = 0
    for (const n of LEGS) down += legs[n] * (/walk/.test(n) ? 0.3 : n === 'jogF' ? 0.85 : 0)
    for (const n of LEGS) steps += legs[n] * (n === 'sprintF' ? 0 : n === 'jogF' ? 0.52 : /jog/.test(n) ? 0.4 : n === 'crouch' ? 0.65 : 1)
    const free_ = slack
    slack *= steps
    if (slack > 0.01) {
      const hand = at(R), m = M().makeRotationFromQuaternion(
        q1.setFromAxisAngle(UP, (0.24 + sway) * slack).multiply(q2.setFromAxisAngle(V(1, 0, 0), -(0.6 + down) * slack)))
      place.premultiply(M().makeTranslation(-hand.x, -hand.y, -hand.z)).premultiply(m)
        .premultiply(M().makeTranslation(hand.x - 0.02 * slack, hand.y + 0.03 * slack - 0.07 * legs.jogF * free_, hand.z))
    }
    // The rifle has weight: it comes after the chest, up and down with the steps, and dips the muzzle.
    const chest = at(by.Spine1).y, heavy = pistolNow ? 0 : alive * (1 - th) * (1 - rl) * (1 - a) * (1 - jumpArms)
    drag = dt && drag !== null ? damp(drag, chest, 38 - 16 * legs.jogF, dt) : chest
    const bounce = clamp(drag - chest, -0.045, 0.045), late = clamp(bounce, -0.03 - 0.015 * legs.jogF, 0.03 + 0.015 * legs.jogF) * heavy
    if (heavy > 0.01) {
      const hand = at(R)
      place.premultiply(M().makeTranslation(-hand.x, -hand.y, -hand.z)).premultiply(M().makeRotationX((2 + 1.5 * legs.jogF) * late))
        .premultiply(M().makeTranslation(hand.x, hand.y + late, hand.z))
    }
    // In a jump the pistol is tucked to the chest in both hands and the shoulders come up a little.
    const tuck = pistolNow ? ease(jumpArms) * (1 - a) * (1 - rl) * alive * (1 - th) : 0
    if (tuck > 0.01) {
      const ahead = V(0, 0, -1).applyQuaternion(Q().setFromAxisAngle(UP, chestYaw())), out = V().crossVectors(ahead, UP)
      bend(by.LeftShoulder, ahead, 0.16 * tuck)
      bend(by.RightShoulder, ahead, -0.16 * tuck)
      const o = at(by.RightArm).add(at(by.LeftArm)).multiplyScalar(0.5).addScaledVector(ahead, 0.31).addScaledVector(UP, -0.13).addScaledVector(out, 0.03)
      const line = ahead.clone().addScaledVector(UP, -0.45).normalize()
      mixTo(place, M().makeBasis(out, V().crossVectors(out, line), line.clone().negate()).setPosition(o), tuck)
    }
    let rest_ = 0
    for (const n of LEGS) if (n !== 'sprintF') rest_ += legs[n]
    rest_ *= pistolNow ? (1 - a) * (1 - rl) * alive * (1 - th) * (1 - ease(jumpArms)) : 0
    if (rest_ > 0.01) {
      const ahead = V(0, 0, -1).applyQuaternion(Q().setFromAxisAngle(UP, chestYaw())), out = V().crossVectors(ahead, UP)
      const o = at(by.RightArm).add(at(by.LeftArm)).multiplyScalar(0.5).addScaledVector(ahead, 0.33).addScaledVector(UP, -0.32 + 0.09 * low + 1.2 * bounce).addScaledVector(out, 0.04)
      // The barrel goes on where the right forearm points, down and a little inwards, so the wrist stays straight.
      const line = ahead.clone().addScaledVector(UP, -0.6 + 0.3 * low + 3 * bounce).addScaledVector(out, -0.25 - 0.1 * low).normalize()
      const flat = V().crossVectors(line, UP).normalize()
      mixTo(place, M().makeBasis(flat, V().crossVectors(flat, line), line.clone().negate()).setPosition(o), rest_)
    }
    // In a jog the rifle stays within reach of the left hand: a straight arm would snap to and fro at the elbow.
    if (!pistolNow && legs.jogF * free_ > 0.01) {
      const s = at(by.LeftArm), pull = V().setFromMatrixPosition(place.clone().multiply(w.grip)).sub(s), d = pull.length()
      const e = at(by.LeftForeArm), most = 0.94 * (e.distanceTo(s) + e.distanceTo(at(by.LeftHand)))
      const over = 0.015 * Math.log1p(Math.exp(Math.min(40, (d - most) / 0.015))) * legs.jogF * free_
      pull.multiplyScalar(-over / d)
      place.premultiply(M().makeTranslation(pull.x, pull.y, pull.z))
    }
    const change = reloading ? (clock - reloading.at) / reloading.for : 0
    // A pistol is brought to the chest and tipped up for the new magazine.
    if (pistolNow && rl > 0.01) {
      // The wrist flicks the empty one out, turns the well to the left hand, takes the push and lets the slide go.
      const hand = at(R), open = between(change, 0.1, 0.3) * (1 - between(change, 0.78, 0.86))
      const flick = pulse(change, 0.03, 0.09, 0.2), push = pulse(change, 0.72, 0.755, 0.86), snap = pulse(change, 0.84, 0.865, 0.95)
      place.premultiply(M().makeTranslation(-hand.x, -hand.y, -hand.z))
        .premultiply(M().makeRotationFromEuler(new T.Euler((0.42 + 0.1 * open + 0.09 * push + 0.08 * snap - 0.16 * flick) * rl, 0.16 * open * rl, (-0.42 * open + 0.3 * flick) * rl)))
        .premultiply(M().makeTranslation(hand.x + (0.05 + 0.04 * open) * rl, hand.y + (-0.05 + 0.05 * open + 0.012 * push - 0.015 * flick) * rl, hand.z + (0.1 + 0.015 * snap) * rl))
    }
    slide(pistolNow && reloading ? between(change, 0.04, 0.08) * (1 - between(change, 0.85, 0.87)) : 0)
    const dip = swap < 0 ? 0 : Math.sin(clamp(swap / 0.45, 0, 1) * Math.PI)
    if (dip) place.elements[13] -= 0.22 * dip
    // both hands are needed for a throw: the rifle stays in the left one
    if (th > 0 && !pistolNow) mixTo(place, placed(by.LeftHand).multiply(hang), th)
    const held = pistolNow ? pistol : gun
    held.matrix.copy(place)
    if (a > 0.01 && !pistolNow) cheek(place, a)
    held.visible = !pistolNow || th < 0.4
    const free = alive * (1 - th), grip = Math.max(a, dip, slack, heavy, tuck, rest_, pistolNow ? rl : 0) * free
    reach('Right', place.clone().multiply(w.back), grip > 0.02 ? 1 - (1 - grip) ** 3 : 0)
    if (pistolNow && Math.max(a, rl, tuck, rest_) > 0.01) bendArm('Right', Math.max(a, rl, tuck, rest_) * free)
    let calm = 0
    for (const n of LEGS) if (n !== 'sprintF') calm += legs[n]
    const both = pistolNow ? Math.max(a, calm + (1 - calm) * jumpArms) : 1
    reach('Left', place.clone().multiply(w.grip), free * (1 - rl) * both)
    bendArm('Left', free * (1 - rl) * both, !pistolNow)
    if (pistolNow && legs.sprintF > 0.01) {
      const k = legs.sprintF * free * (1 - Math.max(a, rl)) * (1 - ease(jumpArms)), palm = by.LeftHand.quaternion.clone()
      bendArm('Right', k)
      bendArm('Left', k)
      // The empty hand goes with its forearm.
      by.LeftHand.quaternion.copy(palm)
      by.LeftHand.updateMatrixWorld(true)
      const wrist = at(by.LeftHand), fore = wrist.clone().sub(at(by.LeftForeArm)).normalize()
      bend(by.LeftForeArm, fore, 1.2 * k)
    }
    if (rl > 0.01) magazine(place, change, rl * free, pistolNow)
    else for (const m of Object.values(mags)) {
      m.matrix.identity()
      m.visible = true
    }
    close('Right', 'handle', free, 'trigger', a)
    if (pistolNow) close('Left', 'fist', free * (1 - Math.max(both, rl)))
    close('Left', pistolNow ? 'over' : 'guard', free * Math.max(both, rl), 'wrap', rl)
  }

  // The top of the pistol with its front sight stays back until the new magazine is in.
  const tops = [0, 3].map(i => pistol.children[i]).filter(Boolean).map(o => [o, o.position.z])
  function slide(back) {
    for (const [o, z] of tops) o.position.z = z + 0.032 * back
  }

  // The eye comes down to the line of the sights.
  function cheek(place, a) {
    const inside = place.clone().invert()
    const eye = V().copy(eyeAt).applyQuaternion(turnOf(by.Head).multiply(rest.head.clone().invert())).add(at(by.Head))
    const want = eye.clone().applyMatrix4(inside)
    want.x += clamp(0.004 - want.x, -0.09, 0.09)
    want.y += clamp(0.125 - want.y, -0.09, 0.05)
    want.applyMatrix4(place)
    const neck = at(by.Neck), head = turnOf(by.Head)
    const full = Q().setFromUnitVectors(eye.sub(neck).normalize(), want.sub(neck).normalize())
    const angle = 2 * Math.acos(clamp(Math.abs(full.w), 0, 1))
    if (angle > 0.42) full.slerp(Q(), 1 - 0.42 / angle)
    const lean = Q().slerp(full, a), gaze = V(0, 0, -1).applyQuaternion(head.clone().multiply(rest.head.clone().invert()))
    setTurn(by.Neck, lean.clone().multiply(turnOf(by.Neck)))
    // The head goes down to the stock as one piece with the neck and keeps that tilt, only the eyes stay on the target.
    const tilted = Q().slerp(lean, 1).multiply(head)
    const now = V(0, 0, -1).applyQuaternion(tilted.clone().multiply(rest.head.clone().invert()))
    setTurn(by.Head, Q().setFromUnitVectors(now, gaze).multiply(tilted))
  }

  // t runs from 0 to 1: hand to the magazine, down to the pouch, a full one back into the well.
  // An arm carried far from its clip bends as an arm again: the elbow is a hinge that looks down, out and back,
  // and the forearm takes half of the twist of the hand. The hand stays where it is.
  const off = (v, l) => v.addScaledVector(l, -v.dot(l)).normalize()
  const round = (a, b, l) => Math.atan2(V().crossVectors(a, b).dot(l), a.dot(b))
  function bendArm(side, k, spare = false) {
    const S = by[side + 'Arm'], E = by[side + 'ForeArm'], H = by[side + 'Hand'], ref = elbow[side]
    if (spare) {
      // The pose of a clip is left alone until the elbow really leaves its plane.
      const u = at(E).sub(at(S)).normalize(), f = at(H).sub(at(E)).normalize()
      // A straight arm has no plane, so the correction fades in with the bend.
      k *= ease((Math.acos(clamp(f.dot(u), -1, 1)) - 0.15) / 0.5)
      if (k < 0.005) return
      const out = ease((Math.abs(round(off(ref.bend.clone().applyQuaternion(turnOf(S)), u), off(f, u), u)) - 0.35) / 0.7)
      // In a jog the arm is always far from its clip: no switching to and fro within a step.
      k *= out + (1 - out) * ease(legs.jogF * 1.5)
    }
    if (k < 0.005) return
    const old = [S, E, H].map(b => b.quaternion.clone())
    const s = at(S), h = at(H), turned = turnOf(H), l = h.clone().sub(s).normalize()
    const out = s.clone().sub(at(by[(side === 'Left' ? 'Right' : 'Left') + 'Arm'])).normalize()
    const back = V().crossVectors(out, UP).multiplyScalar(side === 'Left' ? -1 : 1)
    const want = off(out.multiplyScalar(0.5).addScaledVector(UP, -0.7).addScaledVector(back, 0.5), l)
    const swing = Q().setFromAxisAngle(l, round(off(at(E).sub(s), l), want, l))
    const e = at(E).sub(s).applyQuaternion(swing).add(s), u = e.clone().sub(s).normalize(), f = h.clone().sub(e).normalize()
    let arm = swing.multiply(turnOf(S))
    const roll = round(off(ref.bend.clone().applyQuaternion(arm), u), off(f.clone(), u), u)
    arm = Q().setFromAxisAngle(u, roll).multiply(arm)
    let fore = arm.clone().multiply(ref.fore)
    fore = Q().setFromUnitVectors(H.position.clone().normalize().applyQuaternion(fore), f).multiply(fore)
    const d = turned.clone().multiply(fore.clone().multiply(ref.hand).invert())
    const twist = angleDelta(0, 2 * Math.atan2(V(d.x, d.y, d.z).dot(f), d.w))
    // near half a turn the side is not known, so nothing is taken there
    const share = 0.5 * (1 - ease((Math.abs(twist) - 1.9) / 1.1))
    setTurn(S, arm)
    setTurn(E, Q().setFromAxisAngle(f, twist * share).multiply(fore))
    setTurn(H, turned)
    for (const [i, b] of [S, E, H].entries()) b.quaternion.slerpQuaternions(old[i], b.quaternion.clone(), k)
    S.updateMatrixWorld(true)
    if (k < 1) limb(S, E, H, h, turned, 1)
  }

  function magazine(place, t, k, small_) {
    const bump = (from, top, to) => ease((t - from) / (top - from)) * (1 - ease((t - top) / (to - top)))
    const mag = mags[small_ ? 'pistol' : 'rifle'], hold = mags_[small_ ? 'pistol' : 'rifle']
    const well = place.clone().multiply(hold), L = by.LeftHand
    if (small_) {
      const belt = at(by.Hips).add(none.set(-0.2, 0.04, -0.17)), path = V(), from = place.clone().multiply(small.grip)
      const stages = [[0, from], [0.12, from], [0.36, belt], [0.44, belt], [0.72, well], [0.79, well], [0.92, from], [1, from]]
      const p = m => m.isVector3 ? m : V().setFromMatrixPosition(m)
      for (let i = 1; i < stages.length; i++) if (t <= stages[i][0]) {
        path.lerpVectors(p(stages[i - 1][1]), p(stages[i][1]), ease((t - stages[i - 1][0]) / (stages[i][0] - stages[i - 1][0])))
        break
      }
      reach('Left', from.setPosition(path), k)
      bendArm('Left', k * between(t, 0.06, 0.18) * (1 - between(t, 0.88, 0.97)))
      // The free hand turns no further from the forearm than a wrist can.
      const palm = at(L), fore = palm.clone().sub(at(by.LeftForeArm)).normalize(), fingers = at(by.LeftHandMiddle1).sub(palm).normalize()
      const bent = fingers.angleTo(fore), free = k * between(t, 0.12, 0.2) * (1 - between(t, 0.6, 0.72))
      if (bent > 1.2 && free > 0) setTurn(L, Q().slerp(Q().setFromUnitVectors(fingers, fore), (1 - 1.2 / bent) * free).multiply(turnOf(L)))
    } else {
      // The clip leads the hand to the magazine, the pouches and the bolt. Here it only meets the well exactly.
      reach('Left', well, k * bump(0.55, 0.6, 0.66))
      reach('Left', place.clone().multiply(rifle.grip), k * ease((t - 0.86) / 0.07))
    }
    const out = small_ ? 0.4 : 0.19, home = small_ ? 0.75 : 0.6
    mag.matrix.identity()
    mag.visible = true
    if (small_ && t > 0.08 && t < out) {
      // the empty one drops by itself
      const s = (t - 0.08) * reloading.for
      mag.matrix.copy(place).invert().multiply(M().makeTranslation(0, -0.6 * s - 4.9 * s * s, 0)).multiply(place)
      mag.visible = s < 0.42
    } else if (t > out && t < home) {
      mag.matrix.copy(place).invert().multiply(placed(L)).multiply(hold.clone().invert())
      mag.visible = small_ || t < 0.33 || t > 0.415
    }
  }

  // A hit pushes the chest along the bullet, a spring brings it back.
  function flinch(from, power = 1) {
    if (dead || !from) return
    const a = Math.atan2(root.position.x - from.x, root.position.z - from.z) - root.rotation.y
    jolt.vx += Math.sin(a) * 3.4 * power
    jolt.vz += Math.cos(a) * 3.4 * power
  }
  function mixTo(m, to, k) {
    const p = V(), q = Q(), p2 = V(), r = Q(), s = V()
    m.decompose(p, q, s)
    to.decompose(p2, r, s)
    m.compose(p.lerp(p2, k), q.slerp(r, k), ONE)
  }

  const inverse = M()
  const goal = () => target.clone().applyMatrix4(inverse)
  function sightline(dt) {
    root.updateWorldMatrix(true, false)
    inverse.copy(root.matrixWorld).invert()
    let y = 0, p = self.pitch
    if (target && clock - fired < 1.2) {
      const t = goal().sub(none.set(0, crouched ? 0.98 : 1.4, 0))
      if (t.length() > 0.8) {
        y = clamp(Math.atan2(-t.x, -t.z), -1, 1)
        p = Math.atan2(t.y, Math.hypot(t.x, t.z))
      }
    } else target = null
    p = clamp(p, -1.2, 1)
    yaw = dt === 0 ? y : damp(yaw, y, 32, dt)
    pitch = dt === 0 ? p : damp(pitch, p, 32, dt)
  }

  function update(time, speed = 0, crouch = false) {
    const first = prev === -1 || time < prev, dt = first ? 0 : Math.min(time - prev, 0.16)
    // A soldier may come into view after a pause: settle at once instead of sliding into the pose.
    const to = (a, b, k) => first ? b : damp(a, b, k, dt)
    if (first && dead) dead.at = time
    prev = clock = time
    const v = !dead && speed > 0 ? self.speed || speed * 3.6 : 0
    const sprint = !crouch && v > 0.6 && !self.steady && (self.sprint || v > 4.6)
    const gait = crouch ? 'sneak' : sprint ? 'sprint' : v < 2.8 ? 'walk' : 'jog'
    const moving = clamp(v / 1.2, 0, 1), facing = root.rotation.y
    // One clip at a time, with the hips turned to the exact way. Mixing two of them shortens the step.
    const course_ = facing + self.heading
    if (first) {
      top = {v: 0, x: 0, z: 0, at: time}
      track.Left = track.Right = seat.y = null
    }
    const pushed = braking(time, -Math.sin(course_) * v, -Math.cos(course_) * v, v, first || !!dead || !!self.leap || crouch)
    // Turning round he goes on forwards: the body comes about over the planted foot.
    const about = brake && !self.steady
    if (sprint || about && v > 0.1) way = 'F'
    else if (v > 0.1 && Math.abs(angleDelta(COURSE[way], self.heading)) > 0.98) {
      way = Object.keys(COURSE).reduce((a, b) =>
        Math.abs(angleDelta(COURSE[a], self.heading)) <= Math.abs(angleDelta(COURSE[b], self.heading)) ? a : b)
    }
    const spun = first || faced === null ? 0 : angleDelta(faced, facing)
    faced = facing
    if (dead || first) hips = 0
    if (v > 0.1) {
      hips = to(hips, clamp(angleDelta(COURSE[way], self.heading), -1, 1), 11)
      still = 0
      stepping = false
    } else if (!dead) {
      // Standing: the feet stay where they are until the turn is too wide, then step around.
      hips = clamp(hips - spun, -1.25, 1.25)
      still = Math.abs(spun) > 0.004 ? 0 : still + dt
      if (Math.abs(hips) > 0.9 || still > 0.45 && Math.abs(hips) > 0.3) stepping = true
      if (Math.abs(hips) < 0.04) stepping = false
      if (stepping) hips -= Math.sign(hips) * Math.min(Math.abs(hips), (still > 0 ? 2.4 : 4.2) * dt)
    }
    sway = to(sway, dt ? clamp(-spun / dt * 0.05, -0.3, 0.3) : 0, 9)
    const shuffle = stepping && v <= 0.1 ? 0.7 : 0
    const want = {[crouch ? 'crouch' : 'idle']: 1 - Math.max(moving, shuffle)}
    if (moving) want[gait + way] = moving
    else if (shuffle) want[(crouch ? 'sneak' : 'walk') + (hips < 0 ? 'L' : 'R')] = shuffle
    if (!dead) crouched = crouch
    let all = 0, stride = 0, part = 0
    for (const k of LEGS) {
      legs[k] = to(legs[k], want[k] ?? 0, 10)
      if (legs[k] < 0.002) legs[k] = 0
      all += legs[k]
      if (clips[k].stride) {
        stride += legs[k] * clips[k].stride
        part += legs[k]
      }
    }
    for (const k of LEGS) legs[k] /= all
    squat = first ? +crouch : clamp(squat + (crouch ? dt : -dt) / KNEEL, 0, 1)
    const still_ = legs.idle + legs.crouch
    legs.crouch = still_ * ease(squat)
    legs.idle = still_ - legs.crouch
    const flying = self.leap && self.jt < hop[self.leap].touch && self.jt >= hop[self.leap].off
    if (pushed) phase = (leaves[gait + way][brake.lead] - 0.1 + 1) % 1
    if (part > 0.02 && !flying) phase = (phase + (shuffle ? 1.7 : Math.min(3.4, v / (stride / part * (1 - foot.climb)))) * dt) % 1
    // The weapon comes back up while the throwing hand is still on its way to it.
    const busy = self.arming || throwing && time - throwing.at < throwing.release + 0.2
    const fight = (self.alert || self.steady || time - fired < 1.6) && !self.sprint && !busy && !dead
    raise = to(raise, fight ? 1 : 0, fight ? 17 : 6)
    low = ease(squat)
    ready = to(ready, self.arming && !dead ? 1 : 0, self.arming ? 13 : 7)
    if (swap >= 0) {
      swap += dt
      if (next && swap > 0.2) show(next)
      if (swap > 0.45) swap = -1
    }
    short = to(short, weapon === 'pistol' ? 1 : 0, 18)
    kick = to(kick, 0, 16)
    brace = to(brace, 0, time - fired < 0.16 ? 0 : 5)
    for (let left = first ? 0 : dt; left > 1e-9;) {
      const h = Math.min(left, 1 / 240)
      push.v += (-1600 * push.x - 64 * push.v) * h
      push.x = clamp(push.x + push.v * h, -0.02, 0.06)
      left -= h
    }
    for (let left = first ? 0 : dt; left > 0;) {
      const h = Math.min(left, 1 / 120)
      for (const e of ['x', 'z']) {
        jolt['v' + e] += (-190 * jolt[e] - 17 * jolt['v' + e]) * h
        jolt[e] = clamp(jolt[e] + jolt['v' + e] * h, -0.4, 0.4)
      }
      left -= h
    }
    const landed = self.leap ? 1 - ease((self.jt - hop[self.leap].touch) / hop[self.leap].fade) : 0
    jumpLegs = to(jumpLegs, landed, landed > jumpLegs ? 26 : 20)
    jumpArms = to(jumpArms, landed, 9)
    const face = root.rotation.y, course = face + self.heading, s = Math.sin(face), c = Math.cos(face)
    vel.lerp(none.set(-Math.sin(course) * v, 0, -Math.cos(course) * v), first ? 1 : 1 - Math.exp(-(dead ? 7 : 11) * dt))
    if (dt) {
      const ax = (vel.x - was.x) / dt, az = (vel.z - was.z) / dt
      lean.f = damp(lean.f, clamp(-(ax * s + az * c) * 0.011, -0.2, 0.16), 8, dt)
      lean.s = damp(lean.s, clamp((-ax * c + az * s) * 0.014, -0.2, 0.2), 8, dt)
      // The knees take the push of a start, a stop and a sharp change of course.
      load.v += (self.leap || dead ? 0 : Math.max(0, Math.hypot(ax, az) - 8)) * 1.4 * dt
      // and of a landing, which bows the back and drops the weapon for a moment
      const down = !!self.leap && self.jt >= hop[self.leap].touch
      if (down && !landing && !dead) {
        load.v += LAND[self.leap]
        jolt.vz -= 1.6
      }
      landing = down
      for (let left = dt; left > 1e-9;) {
        const h = Math.min(left, 1 / 120)
        load.v += (-144 * load.x - 24 * load.v) * h
        load.x = clamp(load.x + load.v * h, 0, 0.12)
        left -= h
      }
      if (dead && !dead.ride) {
        const x = dead.x + (vel.x * c - vel.z * s) * dt, z = dead.z + (vel.x * s + vel.z * c) * dt
        // The body slides no further than this and stops at a wall. It reaches ahead of the hips.
        const far = Math.hypot(x, z), k = root.scale.x * (1 + 0.5 / Math.max(far, 0.001))
        if (far < 0.6 && !self.solid?.(root.position.x + (x * c + z * s) * k, root.position.z + (z * c - x * s) * k)) Object.assign(dead, {x, z})
        else vel.set(0, 0, 0)
      }
    } else lean.f = lean.s = load.x = load.v = 0
    was.copy(vel)
    sightline(dt)
    pose(dt)
  }

  // The weapon is at the shoulder in the very frame of the shot, so the flash starts at the muzzle.
  function shoot(where) {
    if (dead) return
    if (next) show(next)
    swap = -1
    fired = clock
    // Nothing moves in the frame of the shot itself, so the flash and the line of fire stay where they were.
    push.x = 0
    push.v = weapon === 'pistol' ? 2.6 : 3.6
    brace = Math.min(1, brace + (weapon === 'pistol' ? 0.3 : 0.22))
    kick = 0.8 + Math.random() * 0.4
    side = (Math.random() - 0.5) * 0.022
    target = where?.clone() ?? null
    raise = 1
    ready = 0
    throwing = null
    short = weapon === 'pistol' ? 1 : 0
    if (prev < 0) return
    sightline(0)
    pose(0)
  }
  function nozzle() {
    root.updateWorldMatrix(true, false)
    const held = weapon === 'pistol' ? pistol : gun
    return (held === pistol ? V(0, 0.056, -0.16) : muzzle.clone()).applyMatrix4(held.matrix).applyMatrix4(root.matrixWorld)
  }
  function palm() {
    root.updateMatrixWorld(true)
    return V().setFromMatrixPosition(hold.hand).multiplyScalar(1.15).applyMatrix4(by.RightHand.matrixWorld)
  }
  function reload(seconds) { if (!dead && prev >= 0) reloading = {at: prev, for: seconds, pistol: (next ?? weapon) === 'pistol'} }
  function toss(release) { if (!dead && prev >= 0) throwing = {at: prev, release} }
  // from: where the blast was, {x, z} in the world. Without it the soldier simply falls.
  function die(from = null) {
    // Two clips, each turned and timed a little differently, so a squad does not fall in step.
    const sink = crouched || Math.random() < 0.35
    dead = {clip: sink ? 'fall' : 'death', at: clock, start: sink ? 0.1 : 0.2, rate: 1.2 + Math.random() * 0.35, turn: (Math.random() - 0.5) * 1.3, x: 0, z: 0}
    // At a run there is no time to double up: the knees give way at once and the body goes on.
    if (vel.length() > 2.5) Object.assign(dead, {clip: 'death', start: 0.98, rate: 1.35 + Math.random() * 0.25, turn: dead.turn * 0.5})
    // Running ahead he is cut down in stride: either sinks and rolls over the weapon or goes flat on his face.
    const ahead = angleDelta(root.rotation.y, Math.atan2(-vel.x, -vel.z))
    if (vel.length() > 2.5 && Math.abs(ahead) < 0.9 && clips.dieRun) Object.assign(dead, {clip: Math.random() < 0.5 ? 'dieRun' : 'dieFall',
      ride: true, start: 0, rate: clamp(vel.length() / 3, 1.1, 1.45), course: ahead, turn: ahead, y: 0, held: false})
    if (from) {
      const wx = root.position.x - from.x, wz = root.position.z - from.z, d = Math.hypot(wx, wz), c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y)
      const x = d > 0.05 ? (wx * c - wz * s) / d : 0, z = d > 0.05 ? (wx * s + wz * c) / d : 1
      const k = clamp(1.15 - d / 6, 0.25, 1), top = 0.2 + 0.75 * k, time = 2 * Math.sqrt(2 * top / 9.8), ahead = Math.atan2(-x, -z)
const fly = {x, z, top: 0.2 * k, time, far: 2 * k, tip: 0, gone: 0, held: false}
      // From behind he dives on his face, from any other side he is thrown on his back. The clip carries him, a close blast carries further.
      const back = Math.abs(ahead) > 1.2 && !!clips.dieBack, course = back ? angleDelta(Math.PI, ahead) : ahead
      if (!back) Object.assign(fly, {top, far: 0.4 + k, tip: 0.55 + 0.35 * k, dive: true})
      dead = {clip: back ? 'dieBack' : 'dieFall', ride: true, at: clock, start: 0, rate: 1.2, turn: course, course, x: 0, z: 0, y: 0, held: false}
      dead.fly = fly
      vel.set(0, 0, 0)
    }
    Object.assign(jolt, {x: 0, z: 0, vx: 0, vz: 0})
    reloading = throwing = target = null
    swap = -1
    if (next) show(next)
  }
  function revive() {
    self.thud = null
    dead = reloading = throwing = target = brake = null
    fired = -99
    hips = sway = foot.on = 0
    way = 'F'
    stepping = false
    push.x = push.v = brace = 0
    raise = kick = ready = jumpLegs = jumpArms = 0
    swap = -1
    if (next) show(next)
    vel.set(0, 0, 0)
    prev = -1
  }
  update(0)
  prev = -1
  return self
}
