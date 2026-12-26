// Where a bullet can find a soldier: head, trunk and legs as capsules that follow his stance.
// Measured on the skinned model (axes of the soldier: x to his right, z behind him, metres).
// The battle runs without models, so the stance comes from the state of the unit alone.
import {Vector3} from './three.js'

// Centre of the head: standing with the weapon up, at ease, running, sprinting, crouched, crouched on the move with the weapon down.
// On the move with the weapon up the body bows its own way for each of the eight courses: ahead, ahead and to the left, to the left...
const heads = {
  rifle: {aim: [0.09, 1.59, -0.03], idle: [0.06, 1.62, -0.02], run: [0.13, 1.51, -0.21], sprint: [-0.01, 1.48, -0.35], crouch: [0.08, 1.19, -0.15], creep: [0.17, 1.28, -0.35],
    move: [[0.13, 1.51, -0.19], [0.01, 1.56, -0.16], [0.18, 1.61, -0.1], [0.05, 1.59, 0.01], [0.08, 1.59, 0.01], [0.04, 1.61, -0.06], [0.21, 1.55, -0.09], [0.16, 1.59, -0.16]],
    sneak: [[0.16, 1.29, -0.33], [-0.04, 1.3, -0.3], [0.32, 1.28, -0.16], [0.25, 1.31, -0.25], [0.16, 1.32, -0.3], [-0.01, 1.3, -0.3], [0.32, 1.28, -0.16], [0.21, 1.3, -0.24]]},
  pistol: {aim: [0.01, 1.64, -0.09], idle: [0.03, 1.62, -0.13], run: [-0.01, 1.61, -0.17], sprint: [0.03, 1.5, -0.34], crouch: [0, 1.25, -0.06], creep: [0.09, 1.39, -0.22],
    move: [[0.02, 1.62, -0.17], [0.03, 1.58, -0.11], [0.02, 1.64, -0.13], [0, 1.59, -0.11], [0.02, 1.58, -0.17], [0.03, 1.61, -0.09], [0.03, 1.58, -0.14], [0.03, 1.62, -0.14]],
    sneak: [[0.05, 1.43, -0.13], [0.05, 1.42, -0.1], [0.06, 1.42, -0.1], [0.06, 1.41, -0.13], [0.04, 1.43, -0.13], [0.06, 1.43, -0.11], [0.06, 1.42, -0.1], [0.05, 1.43, -0.12]]}
}
const hips = {aim: 0.9, move: 0.91, idle: 0.9, run: 0.88, sprint: 0.86, crouch: 0.54, sneak: 0.71}
export const reach = {head: 0.155, body: 0.235, arms: 0.13, legs: 0.13}
// Legs as segments between the hips and the ground, one foot ahead of the other.
const planted = [[[0, 0.84, -0.03], [0, 0.45, -0.26]], [[0, 0.45, -0.28], [-0.03, 0.12, -0.33]],
  [[0.1, 0.84, 0.03], [0.24, 0.45, 0.12]], [[0.24, 0.45, 0.12], [0.18, 0.12, 0.2]]]
const kneeling = [[[0, 0.52, -0.08], [-0.03, 0.54, -0.46]], [[-0.03, 0.54, -0.46], [-0.09, 0.12, -0.42]],
  [[0.06, 0.46, 0], [0.25, 0.14, 0.02]], [[0.25, 0.14, 0.02], [0.17, 0.12, 0.3]]]

export function stance(u) {
  const moving = u.speed > 0.6
  if (u.crouch) return moving ? 'sneak' : 'crouch'
  if (u.steady) return moving ? 'move' : 'aim'
  return !moving ? 'idle' : u.sprint || u.speed > 4.9 ? 'sprint' : 'run'
}

// Capsules in world axes: {part, a, b, r}. The head comes first.
export function hitZones(u) {
  const kind = stance(u), rifle = u.weapon === 'rifle', aimed = kind === 'sneak' && u.steady
  const place = heads[rifle ? 'rifle' : 'pistol'][kind === 'sneak' && !aimed ? 'creep' : kind]
  const wide = u.role === 'heavy' ? 1.13 : u.role === 'fox' ? 0.945 : 1, tall = u.role === 'heavy' ? 1.04 : wide
  const s = Math.sin(u.yaw), c = Math.cos(u.yaw)
  // Which way the soldier walks in his own axes: the legs swing along it.
  const way = (u.heading ?? u.yaw) - u.yaw, wx = -Math.sin(way), wz = -Math.cos(way)
  const turn = ((way / Math.PI * 4) % 8 + 8) % 8, i = Math.floor(turn), part = turn - i
  const [hx, hy, hz] = place[0].length ? place[i].map((v, e) => v * (1 - part) + place[(i + 1) % 8][e] * part) : place
  const at = (x, y, z) => new Vector3(u.pos.x + (x * c + z * s) * wide, u.pos.y + y * tall, u.pos.z + (z * c - x * s) * wide)
  // In the air the legs are drawn up and the back straightens.
  const air = u.airborne ? 1 : 0
  const lx = hx, lz = hz, hip = hips[kind], head = at(lx, hy + air * 0.06, lz)
  const zones = [
    {part: 'head', a: head, b: head, r: reach.head * wide},
    {part: 'body', a: at(lx * 0.55 + 0.01, hy - 0.31, lz * 0.75), b: at(0.02, hip + 0.02, 0.02), r: reach.body * wide}
  ]
  const front = kind === 'sprint' ? 0.02 : -0.22, elbow = hy - (kind === 'sprint' ? 0.4 : 0.36)
  zones.push({part: 'arms', a: at(kind === 'sprint' ? -0.24 : lx * 0.4 - 0.12, elbow, lz * 0.75 + front), b: at(rifle ? 0.34 : 0.2, elbow, lz * 0.75 + (rifle ? 0.02 : -0.02)), r: reach.arms * wide})
  const still = air ? null : kind === 'aim' || kind === 'idle' ? planted : kind === 'crouch' ? kneeling : null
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
