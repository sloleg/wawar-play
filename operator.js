// A soldier of the battle on the engine of op-anim.js. This file gives it what the battle knows about a soldier: his way,
// his weapon, a jump, an obstacle, a shot, a throw, a hit. The falls and the throw are recordings of the soldiers
// before (moves.js), carried over joint by joint. The same interface as soldier() in people3.js.
import * as T from './three.js'
import {hop} from './motion.js'
import {Animator} from './op-anim.js'
import {Body} from './op-rig.js'
import {ghostJoints, hasKit, loadBody, makeArms, makeBody, makeHair, makeWalk} from './op-body.js'
import {V, Q, X, Y, Z, rx, clamp, smooth, damp, dampAngle, wrap, basis, Spring} from './op-util.js'
import {armed, loadMoves} from './moves.js'
import {blank, count, sample} from './pose.js'

const I = Q(), TURN = Q().setFromAxisAngle(Y, Math.PI), BACK = TURN.clone().invert()
const FEEL = {sway: 0.7, lean: 0.8}            // how the weapon lags behind the look and how the body leans
const SIZE = {fox: 0.945, medic: 0.945}
const LIMBS = ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase']
const LINKS = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...LIMBS.map(n => 'Left' + n), ...LIMBS.map(n => 'Right' + n)]
const ARM = ['RightShoulder', 'RightArm', 'RightForeArm', 'RightHand']
const THROW = {from: 14, hold: 29, release: 56, to: 74, rate: 45}      // frames of the recording and frames a second

// The recordings were made for another skeleton. Turns pass from one to the other as turns away from the same T-pose.
let old = null
export async function loadOperators(mobile) {
  await loadBody(mobile)
  const joints = ghostJoints()
  await loadMoves(joints)
  const {bones, by, root} = skeleton(joints)
  root.quaternion.copy(TURN)
  root.updateMatrixWorld(true)
  const pose = Object.assign(Object.create(Body.prototype), {B: by, restQ: {}, restP: {}})
  pose.tPose()
  root.updateMatrixWorld(true)
  pose.capture()
  const rest = {}
  for (const n of LINKS) rest[n] = pose.restQ[n].clone().invert()
  old = {joints, rest, up: bones[0].getWorldPosition(V()).y, place: Object.fromEntries(joints.map((j, i) => [j.n, i])), swing: blank()}
}
function skeleton(joints) {
  const root = new T.Group(), bones = joints.map(j => {
    const b = new T.Bone()
    b.name = j.n
    b.position.fromArray(j.p)
    b.quaternion.fromArray(j.q)
    return b
  })
  joints.forEach((j, i) => (j.u < 0 ? root : bones[j.u]).add(bones[i]))
  return {root, bones, by: Object.fromEntries(bones.map(b => [b.name, b]))}
}
// Turns away from the T-pose, looking along +Z, from the turns of the joints in the order of the file.
function turns(quaternionOf) {
  const whole = [], out = {}
  old.joints.forEach((j, i) => { whole[i] = j.u < 0 ? quaternionOf(i) : whole[j.u].clone().multiply(quaternionOf(i)) })
  for (const n of LINKS) out[n] = TURN.clone().multiply(whole[old.place[n]]).multiply(old.rest[n])
  return out
}

let made = 0
export function operator(role = 'assault', hostile = false) {
  if (role === 'enemy') hostile = true
  const kind = hasKit(role) ? role : 'assault', medic = role === 'medic', size = SIZE[kind] ?? 1
  const root = new T.Group(), arms = makeArms(hostile), dressed = makeBody(kind, hostile ? 1 : 0)
  root.name = 'infantry-' + role
  // Inside the soldier everything is in his own metres, so a bigger one takes bigger steps.
  const world = {height: (x, z) => self.ground ? self.ground(x * scale.x, z * scale.z) / scale.y : (self.floor ?? root.position.y) / scale.y}
  const anim = new Animator(dressed, makeWalk(), world, arms), {body, B, w} = anim, scale = V(size, size, size)
  body.model.scale.setScalar(1)
  // The engine of the poses turns shadows on for every piece. Here one light mesh casts for all of them.
  for (const m of dressed.meshes) m.receiveShadow = !(m.castShadow = m === dressed.shade)
  for (const n in B) B[n].name = n
  root.add(anim.root)
  anim.cur = role === 'assault' || role === 'player' || role === 'enemy' || role === 'ally' ? 'rifle' : 'pistol'
  if (medic) anim.bare = 1
  anim.idleT = made * 1.31 % 5
  anim.phase = made++ * 0.37 % 1
  // A place on the head for what is worn on it: the bone, but looking along -Z like everything in the battle.
  const skull = new T.Group()
  skull.name = 'skull'
  skull.quaternion.copy(body.restQ.Head).invert().multiply(TURN)
  B.Head.add(skull)
  skull.scale.setScalar(1 / B.Head.getWorldScale(V()).x)
  if (dressed.kit.spec.medic) {
    skull.add(makeHair())
    crosses(body)
  }

  const s = {
    pos: V(), vel: V(), grounded: true, stance: 'stand', sprint: false, ads: false, fire: false, slide: 0, slideYaw: 0, dive: false, diveYaw: 0,
    aimYaw: 0, aimPitch: 0, gunYaw: 0, gunPitch: 0, preset: FEEL, climb: null
  }
  const self = {
    root, update, die, revive, shoot, reload, toss, palm, equip, flinch, muzzle, detail, skinned: true, ground: null, solid: null,
    alert: false, aimed: undefined, speed: 0, steady: false, heading: 0, pitch: 0, sight: null, arming: false, leap: null, jt: 0, act: null, sprint: false, floor: undefined,
    steps: [], anim, gun: arms.rifle.group
  }
  let prev = -1, clock = 0, fired = -99, target = null, dead = null, foot = 0, wasUp = false, height = null, throwing = null, thrown = 0, level = 0
  const hit = {x: new Spring(170, 15), z: new Spring(170, 15), y: new Spring(150, 14)}

  // The engine works at the origin of the world, so the soldier is taken out of his place for the time.
  function alone(work) {
    const {parent} = anim.root
    anim.root.parent = null
    work()
    anim.root.parent = parent
  }
  function settle() {
    anim.root.position.set(0, 0, 0)
    anim.root.rotation.set(0, wrap(anim.bodyYaw - root.rotation.y), 0)
  }

  function update(time, speed = 0, crouch = false) {
    const first = prev === -1 || time < prev, dt = first ? 0 : Math.min(time - prev, 0.16)
    if (!first && dt < 1e-5) return
    prev = clock = time
    litter(dt)
    scale.copy(root.scale).multiplyScalar(size)
    if (dead) return fall(dt, first)
    const yaw = root.rotation.y, v = speed > 0 ? self.speed || speed * 3.6 : 0, course = yaw + self.heading, act = self.act
    s.pos.copy(root.position).divide(scale)
    const rise = height === null || first ? 0 : (s.pos.y - height) / dt
    height = s.pos.y
    const jump = self.leap && hop[self.leap], up = !!jump && self.jt >= jump.off && self.jt < jump.touch
    s.vel.set(-Math.sin(course) * v / scale.x, up ? rise : 0, -Math.cos(course) * v / scale.z)
    if (!wasUp && up) anim.bounce.v += 0.6
    if (wasUp && !up) anim.land(5)
    wasUp = up
    s.grounded = !up
    s.stance = crouch || medic && crouch ? 'crouch' : 'stand'
    s.slide = act?.slide ? 1 : 0
    s.climb = act?.climb ? placed(act.climb) : null
    s.sprint = !crouch && !act && v > 0.6 && !self.steady && (!!self.sprint || v > 4.6)
    if (act?.slide) s.slideYaw = wrap(act.yaw + Math.PI)
    if (target && clock - fired > 1.2) target = null
    const fight = self.alert || self.steady || clock - fired < 1.6
    s.ads = !s.sprint && (!act || !!act.slide) && !throwing && !!(self.aimed ?? self.steady)
    if (fight && !throwing) anim.calm = Math.min(anim.calm, 1)
    else if (throwing) anim.calm = 9
    if (act?.climb && anim.action) anim.cancel()
    look(yaw, first ? 1 : dt)
    if (self.arming && !throwing) throwing = {t: THROW.from, hold: true, gone: false}
    if (!self.arming && throwing?.hold) throwing = null
    if (first) {
      anim.bodyYaw = anim.goal = wrap(yaw + Math.PI)
      anim.hipW = null
      w.relax = fight || s.sprint ? 0 : 1
      w.ads = s.ads ? 1 : 0
      w.sprint = s.sprint ? 1 : 0
      w.move = v > 0.35 ? 1 : 0
      w.crouchL = crouch ? 1 : 0
      anim.speed = v
      anim.calm = fight ? 0 : 9
      anim.vel.set(s.vel.x, 0, s.vel.z)
      anim.wasIdle = false
      for (const f in anim.foot) Object.assign(anim.foot[f], {step: null, h: 0}), anim.foot[f].off.set(0, 0, 0)
    }
    alone(() => anim.update(first ? 1 / 60 : dt, s))
    settle()
    walk(v)
  }
  // An obstacle is known in metres of the battle.
  function placed(climb) {
    if (placed.of !== climb) {
      placed.of = climb
      placed.is = Object.create(climb, {world: {value: v => climb.world(v).divide(scale)}})
    }
    return placed.is
  }
  // The eyes follow the look, the weapon goes to the point under the crosshair: a bullet leaves along the barrel.
  function look(yaw, dt) {
    s.aimYaw = wrap(yaw + Math.PI)
    s.aimPitch = self.pitch || 0
    const point = target ?? self.sight
    let y = s.aimYaw, p = s.aimPitch
    if (point && !s.sprint) {
      const W = anim.weapons[anim.cur], bore = anim.held ? V(0, W.muzzle.y, 0).applyQuaternion(anim.held.q).add(anim.held.p).applyAxisAngle(Y, anim.bodyYaw) : V(0, 1.4, 0)
      const d = point.clone().divide(scale).sub(s.pos).sub(bore), far = Math.hypot(d.x, d.z), near = clamp((d.length() - 0.8) / 1.5)
      y = wrap(s.aimYaw + wrap(Math.atan2(d.x, d.z) - s.aimYaw) * near)
      p += (Math.atan2(d.y, far) - p) * near
      if (target || self.sight) s.aimPitch = clamp(p, -1.2, 1.15)
    }
    const k = (s.ads ? 60 : 38) * anim.weapons[anim.cur].handling
    s.gunYaw = dampAngle(s.gunYaw, y, k, dt)
    s.gunPitch = damp(s.gunPitch, p, k, dt)
  }
  // A boot comes down twice in a round of the steps.
  function walk(v) {
    const now = anim.phase, past = (a, b, x) => (a < x) !== (b < x) && Math.abs(a - b) < 0.5
    if (s.grounded && !s.climb && !s.slide && v > 0.5 && self.steps.length < 4) {
      if (past(foot, now, 0.38)) self.steps.push('Right')
      if (past(foot, now, 0.88)) self.steps.push('Left')
    }
    foot = now
  }

  // ---- what happens to him
  function shoot(where) {
    if (dead) return
    fired = clock
    target = where?.clone() ?? target
    if (prev < 0) return
    look(root.rotation.y, 1)
    // The weapon is brought up at once if he was carrying it.
    const W = anim.weapons[anim.cur]
    if (w.relax > 0.3 || w.sprint > 0.3 || !anim.held || Z.clone().applyQuaternion(anim.held.q).applyAxisAngle(Y, anim.bodyYaw).angleTo(aimOf(s.gunYaw, s.gunPitch)) > 0.1) {
      s.sprint = false
      w.relax = Math.min(w.relax, 0.1)
      w.sprint = Math.min(w.sprint, 0.1)
      if (anim.action?.type === 'swap') { anim.cur = anim.action.to; anim.action = null }
      for (let i = 0; i < 2; i++) alone(() => anim.update(1 / 240, s))
      settle()
    }
    anim.fire(W)
  }
  const aimOf = (y, p) => V(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p))
  function muzzle() {
    root.updateMatrixWorld(true)
    const W = anim.weapons[anim.cur]
    return W.group.localToWorld(W.muzzle.clone())
  }
  function reload(seconds, empty = false) {
    if (dead || prev < 0) return
    if (anim.action?.type === 'swap') { anim.cur = anim.action.to; anim.action = null }
    if (anim.reload(empty)) anim.action.rate = anim.action.dur / seconds
  }
  function equip(name) {
    const to = name === 'pistol' ? 'pistol' : 'rifle'
    if (dead || to === (anim.action?.type === 'swap' ? anim.action.to : anim.cur)) return
    if (prev < 0) { anim.action = null; anim.cur = to; anim.rm = to === 'rifle' ? 1 : 0 } else anim.swap(to)
  }
  function flinch(from, power = 1) {
    if (dead || !from) return
    const a = Math.atan2(root.position.x - from.x, root.position.z - from.z) - anim.bodyYaw
    hit.x.v += Math.cos(a) * 2.6 * power
    hit.z.v -= Math.sin(a) * 2.6 * power
    hit.y.v += (Math.random() - 0.5) * 2.4 * power
    anim.kick.body.v += 0.4 * power
  }

  // The empty magazine drops to the ground and lies there for a while.
  const spent = {mesh: null, v: V(), left: 0}
  anim.on = {...anim.on, dropMag: W => {
    const home = root.parent
    if (!home || level) return
    spent.mesh?.removeFromParent()
    const m = spent.mesh = W.mag.clone()
    root.updateMatrixWorld(true)
    W.group.localToWorld(m.position.copy(anim.magDrop ?? W.mag0.p))
    W.group.getWorldQuaternion(m.quaternion)
    m.scale.copy(scale)
    m.visible = true
    m.userData.dynamic = true
    home.worldToLocal(m.position)
    home.add(m)
    spent.v.set(s.vel.x * 0.6, -0.5, s.vel.z * 0.6)
    spent.left = 6
  }}
  function litter(dt) {
    const m = spent.mesh
    if (!m) return
    if ((spent.left -= dt) < 0) {
      m.removeFromParent()
      spent.mesh = null
      return
    }
    const floor = (self.ground?.(m.position.x, m.position.z) ?? self.floor ?? root.position.y) + 0.02
    if (m.position.y <= floor) return
    spent.v.y -= 9.8 * dt
    m.position.addScaledVector(spent.v, dt)
    m.rotateX(6 * dt)
    if (m.position.y < floor) m.position.y = floor
  }

  // ---- the throw: the right arm and the turn of the chest from the recording, the left hand keeps the weapon
  function toss(seconds = 0) {
    if (dead || prev < 0) return
    const t = Math.max(throwing?.t ?? 0, THROW.hold)
    throwing = {t, hold: false, gone: false, rate: seconds ? (THROW.release - t) / seconds : THROW.rate}
    if (anim.action?.type === 'reload') anim.cancel()
  }
  function palm() {
    if (!throwing || throwing.gone) return null
    root.updateMatrixWorld(true)
    return B.RightHandMiddle1.getWorldPosition(V())
  }
  anim.bend = (chest, dt) => {
    if (throwing) {
      const a = throwing
      a.t = Math.min(a.t + (a.hold || a.gone ? THROW.rate : a.rate) * dt, a.hold ? THROW.hold : THROW.to)
      if (!a.hold && a.t >= THROW.release) a.gone = true
      if (a.gone && a.t >= THROW.to) throwing = null
      sample(old.swing, [['toss', 1, a.t / 30]])
      const D = turns(i => i < count ? Q().fromArray(old.swing, i * 4) : I)
      if (!a.base) { sample(old.swing, [['toss', 1, THROW.from / 30]]); a.base = turns(i => i < count ? Q().fromArray(old.swing, i * 4) : I).Spine2.invert() }
      anim.toss = {turn: D.Spine2.clone().multiply(a.base), arm: ARM.map(n => D.Spine2.clone().invert().multiply(D[n]))}
    }
    thrown = damp(thrown, throwing && !(throwing.gone && throwing.t > THROW.to - 8) ? 1 : 0, 13, dt)
    if (anim.toss && thrown > 0.002) chest.premultiply(Q().slerp(anim.toss.turn, thrown * 0.8))
    const x = hit.x.step(dt), y = hit.y.step(dt), z = hit.z.step(dt)
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 0.002) chest.premultiply(Q().setFromEuler(new T.Euler(x, y, z)))
  }
  anim.over = (dt, chest) => {
    if (anim.toss && thrown > 0.002) {
      ARM.forEach((n, i) => anim.setD(n, anim.D(n).slerp(chest.clone().multiply(anim.toss.arm[i]), thrown)))
      twist('Right')
      anim.grip('Right', throwing?.gone ? 0.25 : 0.75, null)
    }
  }
  // The roll of a wrist and of a shoulder runs along the sleeve instead of wringing it at the joint.
  function twist(side) {
    const D = anim.D(side + 'ForeArm'), rel = anim.D(side + 'Hand').multiply(D.clone().invert()), axis = anim.P(side + 'Hand').sub(anim.P(side + 'ForeArm')).normalize()
    const a = clamp(wrap(2 * Math.atan2(V(rel.x, rel.y, rel.z).dot(axis), rel.w)), -2.4, 2.4)
    anim.setD(side + 'Twist1', Q().setFromAxisAngle(axis, a * 0.3).multiply(D))
    anim.setD(side + 'Twist2', Q().setFromAxisAngle(axis, a * 0.75).multiply(D))
    body.spread(side + 'Shoulder', side + 'Arm', V(side === 'Left' ? 1 : -1, 0, 0), [[side + 'ArmTwist1', 0.2], [side + 'ArmTwist2', 0.6]])
  }

  // ---- the fall: played on the skeleton it was filmed on, out of sight, and copied
  let ghost = null
  function die(from = null) {
    if (dead) return
    if (!ghost) {
      const {root: place, bones, by} = skeleton(old.joints), thing = () => new T.Object3D()
      ghost = {place, bones, by, moves: armed({root: place, joints: bones, by, gun: thing(), pistol: thing(), mags: {rifle: thing(), pistol: thing()}, muzzle: V(), size: 1, handguard: 0, seed: made})}
    }
    const g = ghost.moves, v = self.speed
    follow()
    g.revive()
    g.equip(anim.cur)
    Object.assign(g, {ground: self.ground, solid: self.solid, floor: self.floor, speed: v, heading: self.heading, sprint: self.sprint, steady: self.steady, alert: self.alert})
    g.update(clock - 1 / 60, v > 0 ? 1 : 0, s.stance === 'crouch')
    g.update(clock, v > 0 ? 1 : 0, s.stance === 'crouch')
    g.die(from)
    g.speed = 0
    // The pose he was hit in, turned into the axes of the soldier himself.
    const start = {}, turn = Q().setFromAxisAngle(Y, wrap(anim.bodyYaw - root.rotation.y - Math.PI))
    let hips
    alone(() => {
      anim.root.position.set(0, 0, 0)
      anim.root.quaternion.identity()
      anim.root.updateMatrixWorld(true)
      for (const n of LINKS) start[n] = turn.clone().multiply(anim.D(n))
      hips = anim.P('Hips').applyQuaternion(turn)
    })
    const held = anim.held, W = anim.weapons[anim.cur]
    dead = {at: clock, start, hips, gun: held && !medic ? {group: W.group, p: held.p.clone().applyQuaternion(turn), q: turn.clone().multiply(held.q), v: s.vel.clone().applyAxisAngle(Y, -root.rotation.y - Math.PI).multiplyScalar(0.5).add(V((Math.random() - 0.5) * 0.8, 0.9, 0.5)), spin: (Math.random() - 0.5) * 5, side: Math.random() < 0.5 ? 1 : -1, down: 0} : null}
    W.group.scale.setScalar(1)
    throwing = target = null
    thrown = 0
    anim.action = null
    fall(0, true)
  }
  function follow() {
    ghost.place.position.copy(root.position)
    ghost.place.quaternion.copy(root.quaternion)
    ghost.place.rotation.set(0, root.rotation.y, 0)
    ghost.place.scale.copy(scale)
  }
  function fall(dt, first) {
    follow()
    const g = ghost.moves
    Object.assign(g, {ground: self.ground, solid: self.solid, floor: self.floor})
    g.update(clock, 0, false)
    const D = turns(i => ghost.bones[i].quaternion), k = smooth((clock - dead.at) / 0.16), p = ghost.by.Hips.position
    const K = body.restP.Hips.y / old.up, low = clamp(1 - p.y / old.up)
    const hips = V(-p.x * K, p.y * K + 0.045 * low, -p.z * K)
    alone(() => {
      anim.root.position.set(0, 0, 0)
      anim.root.quaternion.identity()
      anim.root.updateMatrixWorld(true)
      B.Hips.position.copy(B.Hips.parent.worldToLocal(dead.hips.clone().lerp(hips, k)))
      for (const n of LINKS) anim.setD(n, dead.start[n].clone().slerp(D[n], k))
      for (const f of ['Left', 'Right']) {
        twist(f)
        body.spread('Hips', f + 'UpLeg', Y, [[f + 'LegTwist1', 0.35], [f + 'LegTwist2', 0.8]])
        anim.grip(f, 0.45, null)
      }
      for (let i = 1; i < 5; i++) anim.setD('Pouch' + i, anim.D('Hips'))
      const thigh = anim.D('RightUpLeg'), P = anim.P('RightUpLeg').add(V(-0.125, -0.11, -0.005).applyQuaternion(thigh)), q = thigh.multiply(basis(X, Z))
      const rides = [anim.holster, ...(anim.cur === 'rifle' ? [arms.pistol.group] : [])]
      for (const o of rides) { o.position.copy(P); o.quaternion.copy(q) }
    })
    anim.root.position.set(0, 0, 0)
    anim.root.quaternion.identity()
    anim.root.rotation.y = Math.PI
    drop(dt)
    anim.root.updateMatrixWorld(true)
  }
  // The weapon slips out of the hands and lies down on its side.
  function drop(dt) {
    const o = dead.gun
    if (!o) return
    const c = Math.cos(root.rotation.y + Math.PI), n = Math.sin(root.rotation.y + Math.PI)
    const level = () => self.ground ? self.ground(root.position.x + (o.p.x * c + o.p.z * n) * scale.x, root.position.z + (o.p.z * c - o.p.x * n) * scale.z) / scale.y - root.position.y / scale.y : 0
    if (o.down < 1) {
      o.v.y -= 9.8 * dt
      o.p.addScaledVector(o.v, dt)
      const f = level() + 0.035, near = smooth(1 - (o.p.y - f) / 0.5), ahead = Z.clone().applyQuaternion(o.q)
      const flat = Q().setFromAxisAngle(Y, Math.atan2(ahead.x, ahead.z)).multiply(Q().setFromAxisAngle(Z, o.side * Math.PI / 2))
      o.q.premultiply(Q().setFromAxisAngle(Y, o.spin * dt)).slerp(flat, 1 - Math.exp(-(4 + 22 * near) * dt))
      if (o.p.y <= f) {
        o.p.y = f
        o.v.multiplyScalar(Math.exp(-14 * dt)).setY(0)
        o.down = Math.min(1, o.down + dt * 2)
        o.spin *= Math.exp(-12 * dt)
      }
    }
    o.group.visible = true
    o.group.position.copy(o.p)
    o.group.quaternion.copy(o.q)
  }
  function revive() {
    dead = target = throwing = null
    anim.toss = null
    fired = -99
    prev = -1
    height = null
    wasUp = false
    thrown = 0
    self.steps.length = 0
    anim.action = null
    anim.held = null
    for (const k of Object.keys(w)) w[k] = 0
    for (const k of [...Object.values(anim.kick), anim.bounce, anim.swayX, anim.swayY, ...Object.values(hit)]) k.x = k.v = 0
    anim.lean.set(0, 0, 0)
    anim.lastAim = anim.climbPose = anim.climbOut = null
    anim.off.p.set(0, 0, 0)
    anim.off.lp.set(0, 0, 0)
    anim.off.q.identity()
    anim.off.lq.identity()
    anim.root.rotation.set(0, 0, 0)
  }

  // How much of the body is drawn: 0 near the camera, 2 far away.
  const small = medic ? [] : [arms.rifle.bolt, arms.rifle.group.children[1], anim.holster]
  function detail(n) {
    if (n === level) return
    level = n
    const {far, shade} = dressed
    for (const m of dressed.meshes) {
      if (m === far) continue
      const g = m.userData.lods[n]
      m.visible = !!g && (n < 2 || !far || m === shade)
      if (g) m.geometry = g
    }
    if (far) far.visible = n === 2
    // Small things nobody sees from afar.
    for (const o of small) o.visible = n < 2
  }
  if (medic) arms.pistol.group.visible = anim.holster.visible = false
  update(0, 0, false)
  prev = -1
  return self
}

// White patches with a red cross on the back and on the bag of a medic.
let cross = null
function crosses(body) {
  if (!cross) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    g.fillStyle = '#d9d6cc'
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = '#a3231c'
    g.fillRect(25, 10, 14, 44)
    g.fillRect(10, 25, 44, 14)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    cross = {geometry: new T.PlaneGeometry(0.105, 0.105), material: new T.MeshStandardMaterial({map, roughness: 0.9})}
  }
  const put = (bone, x, y, z, turn) => {
    const m = new T.Mesh(cross.geometry, cross.material), b = body.B[bone], k = b.getWorldScale(V()).x
    const inside = body.restQ[bone].clone().invert()
    m.quaternion.copy(inside).multiply(Q().setFromAxisAngle(Y, turn))
    m.position.copy(V(x, y, z).sub(body.restP[bone]).applyQuaternion(inside).divideScalar(k))
    m.scale.setScalar(1 / k)
    b.add(m)
  }
  put('Spine2', 0, 1.22, -0.207, Math.PI)
}
