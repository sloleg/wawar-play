// Where a bullet can find a soldier: head, trunk and legs as capsules that follow his stance.
// Measured on the skinned model (axes of the soldier: x to his right, z behind him, metres).
// The battle runs without models, so the stance comes from the state of the unit alone.
import {Vector3} from './three.js'

// Centre of the head: standing with the weapon up, at ease, running, sprinting, crouched, crouched on the move with the weapon down.
// On the move with the weapon up the body bows its own way for each of the eight courses: ahead, ahead and to the left, to the left...
const heads = {
  rifle: {aim: [0.12, 1.56, -0.11], idle: [0.03, 1.62, -0.07], run: [0.04, 1.51, -0.18], sprint: [0, 1.5, -0.31], crouch: [0.19, 1.14, -0.14], squat: [0.1, 1.21, -0.11], creep: [0.05, 1.18, -0.19], slide: [0.07, 0.91, 0.01],
    move: [[0.12, 1.45, -0.2], [0.08, 1.46, -0.18], [0.05, 1.46, -0.16], [0.11, 1.47, -0.13], [0.12, 1.46, -0.12], [0.13, 1.46, -0.14], [0.19, 1.45, -0.14], [0.17, 1.45, -0.18]],
    sneak: [[0.13, 1.12, -0.22], [0.1, 1.12, -0.2], [0.07, 1.13, -0.18], [0.15, 1.13, -0.19], [0.13, 1.13, -0.18], [0.12, 1.12, -0.18], [0.22, 1.12, -0.19], [0.18, 1.12, -0.21]]},
  pistol: {aim: [0.02, 1.62, -0.08], idle: [0.01, 1.62, -0.07], run: [0.01, 1.51, -0.18], sprint: [0, 1.47, -0.35], crouch: [0.03, 1.21, -0.15], squat: [0.02, 1.21, -0.14], creep: [-0.01, 1.18, -0.21], slide: [0, 0.93, 0],
    move: [[0.02, 1.51, -0.17], [-0.02, 1.51, -0.16], [-0.05, 1.51, -0.13], [0.01, 1.52, -0.1], [0.02, 1.52, -0.09], [0.03, 1.52, -0.1], [0.09, 1.51, -0.11], [0.07, 1.51, -0.15]],
    sneak: [[0, 1.18, -0.21], [-0.04, 1.18, -0.19], [-0.06, 1.18, -0.16], [0.02, 1.19, -0.18], [0, 1.19, -0.17], [-0.01, 1.19, -0.16], [0.09, 1.18, -0.18], [0.05, 1.18, -0.2]]}
}
const hips = {aim: 0.9, move: 0.84, idle: 0.9, run: 0.8, sprint: 0.83, crouch: 0.5, squat: 0.5, sneak: 0.48, slide: 0.27}
// How far the head goes for each radian the soldier looks up: the back bends with the weapon.
const bend = {rifle: [-0.13, 0.09, 0.27], pistol: [-0.03, 0.05, 0.33]}
export const reach = {head: 0.155, body: 0.235, arms: 0.13, legs: 0.13}
// Legs as segments between the hips and the ground, one foot ahead of the other.
const planted = [[[-0.08, 0.84, 0], [-0.07, 0.5, -0.2]], [[-0.07, 0.5, -0.2], [-0.11, 0.12, -0.18]],
  [[0.09, 0.84, 0], [0.16, 0.49, 0.05]], [[0.16, 0.49, 0.05], [0.13, 0.12, 0.17]]]
const kneeling = [[[-0.08, 0.47, 0], [-0.08, 0.48, -0.41]], [[-0.08, 0.48, -0.41], [-0.12, 0.12, -0.31]],
  [[0.09, 0.47, 0.03], [0.42, 0.28, 0.05]], [[0.42, 0.28, 0.05], [0.13, 0.17, 0.3]]]
// Sitting in a slide: one leg ahead, the other bent under him.
const sliding = [[[-0.09, 0.2, 0.11], [-0.1, 0.27, -0.28]], [[-0.1, 0.27, -0.28], [-0.07, 0.13, -0.63]],
  [[0.1, 0.22, 0.12], [0.35, 0.44, -0.03]], [[0.35, 0.44, -0.03], [0.16, 0.14, -0.12]]]

export function stance(u) {
  const moving = u.speed > 0.6
  if (u.act?.slide) return 'slide'
  if (u.crouch) return moving ? 'sneak' : u.steady ? 'crouch' : 'squat'
  if (u.steady) return moving ? 'move' : 'aim'
  return !moving ? 'idle' : u.sprint || u.speed > 4.9 ? 'sprint' : 'run'
}

// Capsules in world axes: {part, a, b, r}. The head comes first.
export function hitZones(u) {
  const kind = stance(u), rifle = u.weapon === 'rifle', aimed = kind === 'sneak' && u.steady
  const place = heads[rifle ? 'rifle' : 'pistol'][kind === 'sneak' && !aimed ? 'creep' : kind]
  // The same numbers as in models.js: only the heavy one is drawn bigger.
  const wide = u.role === 'heavy' ? 1.13 : 1, tall = u.role === 'heavy' ? 1.04 : 1
  const s = Math.sin(u.yaw), c = Math.cos(u.yaw)
  // Which way the soldier walks in his own axes: the legs swing along it.
  const way = (u.heading ?? u.yaw) - u.yaw, wx = -Math.sin(way), wz = -Math.cos(way)
  const turn = ((way / Math.PI * 4) % 8 + 8) % 8, i = Math.floor(turn), part = turn - i
  // The player follows the crosshair all the time, a bot only while he fights.
  const up = kind === 'sprint' ? 0 : Math.max(-0.6, Math.min(0.6, u.view ?? (u.steady ? u.pitch : 0) ?? 0)), lean = bend[rifle ? 'rifle' : 'pistol']
  const [hx, hy, hz] = (place[0].length ? place[i].map((v, e) => v * (1 - part) + place[(i + 1) % 8][e] * part) : place).map((v, e) => v + up * lean[e])
  const at = (x, y, z) => new Vector3(u.pos.x + (x * c + z * s) * wide, u.pos.y + y * tall, u.pos.z + (z * c - x * s) * wide)
  // In the air the legs are drawn up and the back straightens.
  const air = u.airborne ? 1 : 0
  const lx = hx, lz = hz, hip = hips[kind], head = at(lx, hy + air * 0.06, lz)
  const zones = [
    {part: 'head', a: head, b: head, r: reach.head * wide},
    {part: 'body', a: at(lx * 0.55 + 0.01, hy - 0.31, lz * 0.75), b: at(0.02, hip + 0.02, kind === 'slide' ? 0.12 : 0.02), r: reach.body * wide}
  ]
  const front = kind === 'sprint' ? 0.02 : -0.22, elbow = hy - (kind === 'sprint' ? 0.4 : 0.36) + up * 0.25
  zones.push({part: 'arms', a: at(kind === 'sprint' ? -0.24 : lx * 0.4 - 0.12, elbow, lz * 0.75 + front), b: at(rifle ? 0.34 : 0.2, elbow, lz * 0.75 + (rifle ? 0.02 : -0.02)), r: reach.arms * wide})
  const still = air ? null : kind === 'aim' || kind === 'idle' ? planted : kind === 'crouch' || kind === 'squat' ? kneeling : kind === 'slide' ? sliding : null
  if (still) for (const [p, q] of still) zones.push({part: 'legs', a: at(...p), b: at(...q), r: reach.legs * wide})
  else for (const k of [-1, 1]) {
    const knee = at(0.06 + k * 0.05 + wx * (0.16 + k * 0.08), hip * 0.55, wz * (0.16 + k * 0.08))
    zones.push({part: 'legs', a: at(0.03 + k * 0.05, hip - 0.06, 0), b: knee, r: reach.legs * wide * 1.3},
      {part: 'legs', a: knee, b: at(0.02 + k * 0.05 + wx * k * 0.24, 0.19 + air * 0.22, wz * k * 0.24), r: reach.legs * wide * 1.3})
  }
  return zones
}

const d = new Vector3(), m = new Vector3(), q = new Vector3()
function ball(from, dir, centre, r) {
  m.copy(from).sub(centre)
  const b = m.dot(dir), k = b * b - m.lengthSq() + r * r
  if (k < 0) return Infinity
  const t = -b - Math.sqrt(k)
  return t >= 0 ? t : m.lengthSq() <= r * r ? 0 : Infinity
}
// Distance along the ray (unit `dir`) to a capsule, Infinity for a miss.
export function capsule(from, dir, {a, b, r}) {
  let best = Math.min(ball(from, dir, a, r), a === b ? Infinity : ball(from, dir, b, r))
  if (a === b) return best
  d.copy(b).sub(a)
  m.copy(from).sub(a)
  const dd = d.lengthSq(), nd = dir.dot(d), md = m.dot(d), k = dd - nd * nd
  if (k > 1e-9) {
    const e = dd * m.dot(dir) - nd * md, f = dd * (m.lengthSq() - r * r) - md * md, h = e * e - k * f
    if (h >= 0) {
      const t = (-e - Math.sqrt(h)) / k, along = md + t * nd
      if (t >= 0 && along >= 0 && along <= dd) best = Math.min(best, t)
    }
  }
  return best
}

// The nearest zone on the ray within `length`. The head wins when it overlaps the shoulders.
export function hitSoldier(from, dir, length, u) {
  q.copy(u.pos).sub(from)
  const along = q.x * dir.x + q.z * dir.z, flat = Math.hypot(dir.x, dir.z) || 1e-6
  if (Math.abs(q.x * dir.z - q.z * dir.x) / flat > 0.85 || along < -0.9 * flat || along / flat > length * flat + 0.9) return null
  let hit = null
  for (const zone of hitZones(u)) {
    const t = capsule(from, dir, zone)
    // A shoulder or a hand a little in front of the face does not take the head shot away.
    if (t <= length && (!hit || t < hit.t - (hit.part === 'head' ? 0.35 : 0))) hit = {t, part: zone.part}
  }
  return hit
}
