// Movement of the armed soldiers. The engine itself is rig.js, recordings played by pose.js; this file gives it
// what the battle knows about a soldier: his way, his weapon, a jump, a shot, a throw. The falls are here too.
import * as T from './three.js'
import {angleDelta, hop} from './motion.js'
import {V, Q, UP, clamp, ease, hold, loadRig, wrap} from './pose.js'
import {createRig} from './rig.js'

export const loadMoves = loadRig

export function armed({root, joints, by, gun, pistol, mags, muzzle, size, handguard, seed}) {
  for (const o of [gun, pistol]) o.scale.setScalar(1)
  const rig = createRig({root, joints, by, gun, pistol, mags, muzzle, size, handguard, seed})
  const {at, turnOf, setTurn, bend} = rig.sk
  const self = {
    root, update, die, revive, shoot, reload, toss, palm, gun, equip, flinch, ground: null, solid: null, muzzle: rig.muzzle, skinned: true,
    alert: false, speed: 0, steady: false, heading: 0, pitch: 0, arming: false, leap: null, jt: 0, act: null, steps: rig.steps, rig,
    thud: null // force of the fall, 0..1, in the frame when the body meets the ground
  }
  let prev = -1, clock = 0, fired = -99, target = null, dead = null, crouched = false, armedNow = false, want = null
  const vel = V(), world = {floor: p => self.ground ? self.ground(p.x, p.z) : self.floor ?? root.position.y}

  function update(time, speed = 0, crouch = false) {
    const first = prev === -1 || time < prev, dt = first ? 0 : Math.min(time - prev, 0.16)
    if (first && dead) dead.at = time
    prev = clock = time
    const v = !dead && speed > 0 ? self.speed || speed * 3.6 : 0, face = root.rotation.y, course = face + self.heading
    if (!dead) crouched = crouch
    // The weapon comes back up while the throwing hand is still on its way to it.
    const sprint = !crouch && v > 0.6 && !self.steady && (self.sprint || v > 4.6)
    const fight = (self.alert || self.steady || time - fired < 1.6) && !sprint && !self.act && !dead
    if (self.arming !== armedNow && !dead) { armedNow = !!self.arming; if (armedNow || rig.throwing?.hold) rig.ready(armedNow) }
    vel.set(-Math.sin(course) * v, 0, -Math.cos(course) * v)
    if (target && clock - fired > 1.2) target = null
    want = {
      x: vel.x, z: vel.z, crouch: crouched, fight, sprint, face: wrap(face + Math.PI), target: sight(face),
      led: {pos: root.position, x: vel.x, z: vel.z, act: self.act, hop: self.leap ? {t: self.jt, off: hop[self.leap].off, touch: hop[self.leap].touch} : null}
    }
    // The rules turn him about in one motion; a slow walk needs a direction only when he really goes.
    if (v < 0.1) want.x = want.z = want.led.x = want.led.z = 0
    rig.update(dt, want, world)
    // Coming into view after a pause he is already in the pose.
    if (first && fight) rig.snap(want, world)
  }
  // Where the weapon looks: at the last shot for a moment, otherwise along the look.
  function sight(face) {
    if (target) return target
    const p = self.pitch, eye = crouched ? 1 : 1.42
    return V(-Math.sin(face) * Math.cos(p), Math.sin(p), -Math.cos(face) * Math.cos(p)).multiplyScalar(30).add(root.position).add(V(0, eye * root.scale.y, 0))
  }
  function shoot(where) {
    if (dead) return
    fired = clock
    target = where?.clone() ?? null
    if (prev >= 0 && want) rig.snap({...want, fight: true, target: sight(root.rotation.y)}, world)
    rig.shoot()
  }
  // The place of a grenade in the right hand.
  function palm() {
    root.updateMatrixWorld(true)
    return V().setFromMatrixPosition(hold.hand).multiplyScalar(1.15).applyMatrix4(by.RightHand.matrixWorld)
  }
  function reload(seconds) { if (!dead && prev >= 0) rig.reload(seconds) }
  function toss(seconds) { if (!dead && prev >= 0) rig.toss(seconds) }
  function equip(name) { if (!dead) rig.equip(name === 'pistol' ? 'pistol' : 'rifle', prev < 0) }
  function flinch(from, power = 1) {
    if (dead || !from) return
    const a = Math.atan2(root.position.x - from.x, root.position.z - from.z) - root.rotation.y
    rig.flinch(Math.sin(a), Math.cos(a), power)
  }

  // ---- falls
  // from: where the blast was, {x, z} in the world. Without it the soldier simply falls.
  function die(from = null) {
    // Two clips, each turned and timed a little differently, so a squad does not fall in step.
    const sink = crouched || Math.random() < 0.35
    dead = {clip: sink ? 'fall' : 'death', at: clock, start: sink ? 0.1 : 0.2, rate: 1.2 + Math.random() * 0.35, turn: (Math.random() - 0.5) * 1.3, x: 0, z: 0}
    // At a run there is no time to double up: the knees give way at once and the body goes on.
    if (vel.length() > 2.5) Object.assign(dead, {clip: 'death', start: 0.98, rate: 1.35 + Math.random() * 0.25, turn: dead.turn * 0.5})
    // Running ahead he is cut down in stride: either sinks and rolls over the weapon or goes flat on his face.
    const ahead = angleDelta(root.rotation.y, Math.atan2(-vel.x, -vel.z))
    if (vel.length() > 2.5 && Math.abs(ahead) < 0.9) Object.assign(dead, {clip: Math.random() < 0.5 ? 'dieRun' : 'dieFall',
      ride: true, start: 0, rate: clamp(vel.length() / 3, 1.1, 1.45), course: ahead, turn: ahead, y: 0, held: false})
    if (from) {
      const wx = root.position.x - from.x, wz = root.position.z - from.z, d = Math.hypot(wx, wz), c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y)
      const x = d > 0.05 ? (wx * c - wz * s) / d : 0, z = d > 0.05 ? (wx * s + wz * c) / d : 1
      const k = clamp(1.15 - d / 6, 0.25, 1), top = 0.2 + 0.75 * k, time = 2 * Math.sqrt(2 * top / 9.8), ahead = Math.atan2(-x, -z)
const fly = {x, z, top: 0.2 * k, time, far: 2 * k, tip: 0, gone: 0, held: false}
      // From behind he dives on his face, from any other side he is thrown on his back. The clip carries him, a close blast carries further.
      const back = Math.abs(ahead) > 1.2, course = back ? angleDelta(Math.PI, ahead) : ahead
      if (!back) Object.assign(fly, {top, far: 0.4 + k, tip: 0.55 + 0.35 * k, dive: true})
      dead = {clip: back ? 'dieBack' : 'dieFall', ride: true, at: clock, start: 0, rate: 1.2, turn: course, course, x: 0, z: 0, y: 0, held: false}
      dead.fly = fly
      vel.set(0, 0, 0)
    }
    target = null
    armedNow = false
    rig.die(dead.clip, dead.start, dead.rate)
  }
  function revive() {
    self.thud = null
    dead = target = null
    fired = -99
    armedNow = false
    vel.set(0, 0, 0)
    prev = -1
    rig.revive()
  }
  // The recording leads the fall, this carries it over the ground of the battle.
  rig.fall = dt => {
    const k = ease((clock - dead.at) / 0.12)
    vel.multiplyScalar(Math.exp(-7 * dt))
    if (dt && !dead.ride) {
      const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), x = dead.x + (vel.x * c - vel.z * s) * dt, z = dead.z + (vel.x * s + vel.z * c) * dt
      // The body slides no further than this and stops at a wall. It reaches ahead of the hips.
      const far = Math.hypot(x, z), u = root.scale.x * (1 + 0.5 / Math.max(far, 0.001))
      if (far < 0.6 && !self.solid?.(root.position.x + (x * c + z * s) * u, root.position.z + (z * c - x * s) * u)) Object.assign(dead, {x, z})
      else vel.set(0, 0, 0)
    }
    carry(k)
    if (Math.abs(dead.turn * k) > 0.003) bend(by.Hips, UP, dead.turn * k)
    limp(dt, k)
    if (dt) land(dt)
  }
  function carry(on) {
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
      p.set(dead.x, p.y + dead.y * on, dead.z)
    } else {
      p.x += dead.x
      p.z += dead.z
    }
    if (dead.fly) hurl(p)
    by.Hips.updateMatrixWorld(true)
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

  update(0)
  prev = -1
  return self
}
