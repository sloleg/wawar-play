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
  guard: {Index: [38, 48, 30], Middle: [42, 52, 32], Ring: [46, 54, 34], Pinky: [50, 54, 36]},
  handle: {Index: [6, 12, 6], Middle: [58, 72, 40], Ring: [62, 74, 42], Pinky: [64, 74, 44]},
  trigger: {Index: [30, 48, 26], Middle: [58, 72, 40], Ring: [62, 74, 42], Pinky: [64, 74, 44]},
  wrap: {Index: [55, 60, 32], Middle: [58, 62, 34], Ring: [60, 62, 36], Pinky: [60, 60, 36]}
}
const THROW = {from: 32 / 30, release: 54 / 30, to: 68 / 30}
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
      for (const name of ['Index', 'Middle', 'Ring', 'Pinky']) for (let i = 0; i < 3; i++) {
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
  const small = {hand: M(), grip: M()}
  local(() => {
    openHand()
    turnOf(by.Head, rest.head)
    turnOf(by.Hips, rest.hips).invert()
    turnOf(by.Spine1, rest.chest).invert()
  })
  for (const k of ['aim', 'aimC', 'pAim']) {
    blend([[k, 1, 0]], true)
    blend([[k, 1, 0]], false)
    local(() => {
      rifle.blade[k] = chestYaw()
      if (k !== 'pAim') return
      // the pistol points straight ahead when the clip aims it
      const R = placed(by.RightHand)
      const o = V().setFromMatrixPosition(rifle.hand).applyMatrix4(R)
      small.hand.copy(R).invert().multiply(M().makeTranslation(o.x, o.y, o.z))
      small.grip.copy(small.hand).invert().multiply(R.clone().invert()).multiply(placed(by.LeftHand))
    })
  }
  small.grip.elements[12] += 0.062 // the clip holds a wider weapon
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
  const vel = V(), was = V(), lean = {f: 0, s: 0}
  // hips: turn of the hips against the chest. foot: height of the ground under each foot.
  let hips = 0, way = 'F', faced = null, still = 0, stepping = false, sway = 0, side = 0
  const foot = {Left: 0, Right: 0, on: 0}, jolt = {x: 0, z: 0, vx: 0, vz: 0}

  const self = {
    root, update, die, revive, shoot, reload, toss, palm, gun, equip, flinch, ground: null, muzzle: nozzle, skinned: true,
    alert: false, speed: 0, steady: false, heading: 0, pitch: 0, arming: false, leap: null, jt: 0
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
    let clip = THROW.from
    if (throwing) {
      const t = clock - throwing.at, rate = (THROW.release - THROW.from) / throwing.release
      const end = throwing.release + (THROW.to - THROW.release) / 1.35 + 0.2
      clip = Math.min(THROW.to, THROW.from + t * (t < throwing.release ? rate : 1.35))
      if (t > throwing.release) clip = Math.min(THROW.to, THROW.release + (t - throwing.release) * 1.35)
      if (t >= end) throwing = null
      else th = ease(Math.min(Math.max(t / 0.16, ready), (end - t) / 0.26))
    }
    th = Math.max(th, ease(ready))
    if (th > 0.99) rl = 0
    const up = alive * (1 - th) * (1 - rl), aim = raise * up, calm = (1 - raise) * up * (1 - jumpArms)
    const cycle = name => phase * clips[name].d
    const idle = name => (clock + seed * 1.31) % clips[name].d
    const body = [], arms = []
    let running = 0
    for (const k of LEGS) {
      const t = clips[k].stride ? cycle(k) : idle(k)
      body.push([k, legs[k] * alive * (1 - jumpLegs), t])
      arms.push([k, legs[k] * calm * (1 - short), t])
      if (/jog|sprint/.test(k)) running += legs[k]
    }
    arms.push(['aim', aim * (1 - low) * (1 - short), idle('aim')], ['aimC', aim * low * (1 - short), idle('aimC')],
      ['pAim', aim * short, idle('pAim')], ['pLow', calm * short * (1 - running), idle('pLow')],
      ['pRun', calm * short * (running - legs.sprintF), cycle('pRun')],
      ['pSprint', calm * short * legs.sprintF, cycle('pSprint')])
    if (self.leap) {
      const w = (1 - raise) * up * jumpArms
      body.push(['jump' + self.leap, jumpLegs * alive, self.jt])
      arms.push(['jump' + self.leap, w * (1 - short), self.jt], ['jump' + self.leap + 'p', w * short, self.jt])
    }
    if (reloading) arms.push([reloading.pistol ? 'pAim' : 'reload', rl * alive * (1 - th), reloading.pistol ? idle('pAim') : (clock - reloading.at) / reloading.for * clips.reload.d])
    arms.push(['throw', th * alive, clip])
    if (dead) for (const list of [body, arms]) list.push([dead.clip, d, dead.start + (clock - dead.at) * dead.rate])
    blend(body, true)
    blend(arms, false)
    local(() => {
      plant(dt, alive)
      hands(dt, alive, aim, th, rl)
    })
  }

  // The hips follow the way of walking, the chest keeps its own. Then each foot finds the ground.
  function plant(dt, alive) {
    const twist = hips * alive + (dead ? dead.turn * (1 - alive) : 0)
    if (Math.abs(twist) > 0.003) {
      bend(by.Hips, UP, twist)
      if (alive > 0.01) for (const b of [by.Spine, by.Spine1]) bend(b, UP, -hips * alive * 0.5)
    }
    const flying = self.leap && self.jt < hop[self.leap].touch
    foot.on = dt ? damp(foot.on, self.ground && !dead && !flying ? 1 : 0, flying ? 20 : 12, dt) : foot.on || (self.ground && !dead ? 1 : 0)
    if (!self.ground || foot.on < 0.01) return
    const s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y), k = root.scale.x
    const level = (x, z) => (self.ground(root.position.x + (x * c + z * s) * k, root.position.z + (z * c - x * s) * k) - (self.floor ?? root.position.y)) / root.scale.y
    const feet = ['Left', 'Right'].map(name => {
      const b = by[name + 'Foot'], p = at(b), h = clamp(level(p.x, p.z), -0.45, 0.45)
      const near = 1 - ease((p.y - 0.15) / 0.18)
      const w = h > 0 ? 0.45 + 0.55 * near : 1
      foot[name] = dt ? damp(foot[name], h * w, 24, dt) : h
      const n = V((level(p.x - 0.1, p.z) - level(p.x + 0.1, p.z)) * near, 0.2, (level(p.x, p.z - 0.1) - level(p.x, p.z + 0.1)) * near).normalize()
      return {name, b, p, n, turned: turnOf(b)}
    })
    if (Math.abs(foot.Left) + Math.abs(foot.Right) < 0.004) return
    let drop = Math.min(0, foot.Left, foot.Right) * foot.on
    // Both feet must stay within reach: the hips sink as far as the longer leg asks.
    for (const {name, p} of feet) {
      const hip = at(by[name + 'UpLeg']), knee = at(by[name + 'Leg'])
      const most = (hip.distanceTo(knee) + knee.distanceTo(p)) * straight, flat = Math.hypot(p.x - hip.x, p.z - hip.z)
      const top = p.y + foot[name] * foot.on + Math.sqrt(Math.max(0, most * most - flat * flat))
      drop = Math.min(drop, Math.max(-0.4, top - hip.y))
    }
    foot.sink = dt ? damp(foot.sink ?? 0, drop, 16, dt) : drop
    drop = foot.sink
    const ahead = V(0, 0.6, -1).applyQuaternion(turnOf(by.Hips).multiply(rest.hips))
    by.Hips.position.y += drop
    by.Hips.updateMatrixWorld(true)
    for (const {name, b, p, n, turned} of feet) {
      p.y += foot[name] * foot.on
      limb(by[name + 'UpLeg'], by[name + 'Leg'], b, p, q2.setFromUnitVectors(UP, n).clone().multiply(turned), 1, ahead)
    }
  }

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
    // The butt sits in the shoulder, the barrel looks at the target.
    const carried = placed(R).multiply(w.hand), place = carried.clone()
    if (a > 0.001) {
      const shoulder = at(by.RightArm)
      const from = V().setFromMatrixPosition(carried).addScaledVector(UP, pistolNow ? 0.02 : 0.125)
        .addScaledVector(right, pistolNow ? 0 : -0.015 - 0.045 * low).sub(shoulder)
      const fore = V().setFromMatrixColumn(carried, 2).negate().normalize()
      const line = dir.clone(), o = V()
      for (let i = 0; i < 2; i++) {
        o.copy(from).applyQuaternion(q1.setFromUnitVectors(fore, line)).add(shoulder)
        if (target) line.copy(goal()).sub(o.clone().addScaledVector(UP, 0.062)).normalize()
        // never further from the body than the smoothed direction allows
        if (line.dot(dir) < 0.9) line.copy(dir)
      }
      o.addScaledVector(line, -0.022 * kick)
      line.addScaledVector(UP, (pistolNow ? 0.09 : 0.012) * kick).addScaledVector(right, side * kick).normalize()
      const r = V().crossVectors(line, UP).normalize(), u = V().crossVectors(r, line)
      mixTo(place, M().makeBasis(r, u, line.negate()).setPosition(o), a)
    }
    // At ease the barrel looks at the ground ahead and trails a little behind a turn.
    let slack = pistolNow ? 0 : alive * (1 - th) * (1 - rl) * (1 - a) * (1 - jumpArms)
    let steps = 0
    for (const n of LEGS) steps += legs[n] * (n === 'sprintF' ? 0 : /jog/.test(n) ? 0.4 : n === 'crouch' ? 0.65 : 1)
    slack *= steps
    if (slack > 0.01) {
      const hand = at(R), m = M().makeRotationFromQuaternion(
        q1.setFromAxisAngle(UP, (0.24 + sway) * slack).multiply(q2.setFromAxisAngle(V(1, 0, 0), -0.6 * slack)))
      place.premultiply(M().makeTranslation(-hand.x, -hand.y, -hand.z)).premultiply(m)
        .premultiply(M().makeTranslation(hand.x - 0.02 * slack, hand.y + 0.03 * slack, hand.z))
    }
    const change = reloading ? (clock - reloading.at) / reloading.for : 0
    // A pistol is brought to the chest and tipped up for the new magazine.
    if (pistolNow && rl > 0.01) {
      const hand = at(R)
      place.premultiply(M().makeTranslation(-hand.x, -hand.y, -hand.z)).premultiply(M().makeRotationX(0.42 * rl))
        .premultiply(M().makeTranslation(hand.x + 0.02 * rl, hand.y - 0.1 * rl, hand.z + 0.17 * rl))
    }
    const dip = swap < 0 ? 0 : Math.sin(clamp(swap / 0.45, 0, 1) * Math.PI)
    if (dip) place.elements[13] -= 0.22 * dip
    // both hands are needed for a throw: the rifle stays in the left one
    if (th > 0 && !pistolNow) mixTo(place, placed(by.LeftHand).multiply(hang), th)
    const held = pistolNow ? pistol : gun
    held.matrix.copy(place)
    if (a > 0.01 && !pistolNow) cheek(place, a)
    held.visible = !pistolNow || th < 0.4
    const free = alive * (1 - th), grip = Math.max(a, dip, slack, pistolNow ? rl : 0) * free
    reach('Right', place.clone().multiply(w.back), grip > 0.02 ? 1 - (1 - grip) ** 3 : 0)
    let calm = 0
    for (const n of LEGS) if (!/jog|sprint/.test(n)) calm += legs[n]
    const both = pistolNow ? Math.max(a, calm * (1 - jumpArms)) : 1
    reach('Left', place.clone().multiply(w.grip), free * (1 - rl) * both)
    if (rl > 0.01) magazine(place, change, rl * free, pistolNow)
    else for (const m of Object.values(mags)) {
      m.matrix.identity()
      m.visible = true
    }
    close('Right', 'handle', free, 'trigger', a)
    close('Left', pistolNow ? 'wrap' : 'guard', free * Math.max(both, rl), 'wrap', rl)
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
    setTurn(by.Neck, Q().slerp(full, a).multiply(turnOf(by.Neck)))
    setTurn(by.Head, head)
  }

  // t runs from 0 to 1: hand to the magazine, down to the pouch, a full one back into the well.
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
    } else {
      reach('Left', well, k * Math.max(bump(0.1, 0.19, 0.3), bump(0.46, 0.6, 0.7)))
      reach('Left', place.clone().multiply(rifle.grip), k * ease((t - 0.62) / 0.13))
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
      mag.visible = small_ || t < 0.36 || t > 0.4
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
    if (sprint) way = 'F'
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
      if (stepping) hips -= Math.sign(hips) * Math.min(Math.abs(hips), 4.2 * dt)
    }
    sway = to(sway, dt ? clamp(-spun / dt * 0.05, -0.3, 0.3) : 0, 9)
    const shuffle = stepping && v <= 0.1 ? 0.5 : 0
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
    const flying = self.leap && self.jt < hop[self.leap].touch && self.jt >= hop[self.leap].off
    if (part > 0.02 && !flying) phase = (phase + (shuffle ? 1.5 : Math.min(3.4, v / (stride / part))) * dt) % 1
    const busy = self.arming || throwing
    const fight = (self.alert || self.steady || time - fired < 1.6) && !self.sprint && !busy && !dead
    raise = to(raise, fight ? 1 : 0, fight ? 17 : 6)
    low = to(low, crouch ? 1 : 0, 12)
    ready = to(ready, self.arming && !dead ? 1 : 0, self.arming ? 13 : 7)
    if (swap >= 0) {
      swap += dt
      if (next && swap > 0.2) show(next)
      if (swap > 0.45) swap = -1
    }
    short = to(short, weapon === 'pistol' ? 1 : 0, 18)
    kick = to(kick, 0, 16)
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
    vel.lerp(none.set(-Math.sin(course) * v, 0, -Math.cos(course) * v), first ? 1 : 1 - Math.exp(-11 * dt))
    if (dt) {
      const ax = (vel.x - was.x) / dt, az = (vel.z - was.z) / dt
      lean.f = damp(lean.f, clamp(-(ax * s + az * c) * 0.011, -0.2, 0.16), 8, dt)
      lean.s = damp(lean.s, clamp((-ax * c + az * s) * 0.014, -0.2, 0.2), 8, dt)
    } else lean.f = lean.s = 0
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
  function die() {
    // Two clips, each turned and timed a little differently, so a squad does not fall in step.
    const sink = crouched || Math.random() < 0.35
    dead = {clip: sink ? 'fall' : 'death', at: clock, start: sink ? 0.1 : 0.2, rate: 1.2 + Math.random() * 0.35, turn: (Math.random() - 0.5) * 1.3}
    Object.assign(jolt, {x: 0, z: 0, vx: 0, vz: 0})
    reloading = throwing = target = null
    swap = -1
    if (next) show(next)
  }
  function revive() {
    dead = reloading = throwing = target = null
    fired = -99
    hips = sway = foot.on = 0
    way = 'F'
    stepping = false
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
