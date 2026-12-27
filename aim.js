// Both modes trace the actual camera pixel first, then check the line from
// the weapon. This keeps the reticle accurate even for an offset camera.
import {Box3, Ray, Vector3} from './three.js'
import {hitSoldier} from './zones.js'

// Rounds have no limit of range. This is only longer than any map, for the search along the line.
export const reach = 400

const point = new Vector3()
const box = new Box3()

// Keep the torso near two thirds of the screen even when zooming or lifting
// the camera over a roof. Only the view rotates, the orbit stays on the soldier.
export function frameOverhead(camera, focus) {
  camera.lookAt(focus)
  camera.rotateX(0.17)
}

export function bodyPoint(unit) {
  return unit.pos.clone().add(new Vector3(0, unit.crouch ? 0.87 : 1.17, 0))
}

export function traceSegment(nav, from, to, targets, radius = 0) {
  const wall = nav.firstHit(from, to, radius)
  let t = wall?.t ?? 1
  let victim = null, part
  let base = wall?.base
  if (!nav.land && to.y < 0 && from.y >= 0) {
    const floor = from.y / (from.y - to.y)
    if (floor < t) {
      t = floor
      base = undefined
    }
  }
  const delta = to.clone().sub(from)
  const length = delta.length()
  if (length) {
    const ray = new Ray(from, delta.normalize())
    for (const unit of targets) {
      // A bullet looks for the body itself. A drone (radius) still goes off near a soldier.
      if (unit.zoned && !radius) {
        const hit = hitSoldier(from, ray.direction, length * t, unit)
        if (hit) {
          t = hit.t / length
          victim = unit
          part = hit.part
          base = undefined
        }
        continue
      }
      const {x, y, z} = unit.pos
      const w = (unit.drone ? 0.33 : 0.32) + radius
      box.min.set(x - w, y - (unit.drone ? w : radius), z - w)
      box.max.set(x + w, y + (unit.drone ? w : unit.crouch ? 1.32 : 1.8) + radius, z + w)
      if (box.containsPoint(from)) point.copy(from)
      else if (!ray.intersectBox(box, point)) continue
      const fraction = from.distanceTo(point) / length
      if (fraction <= t) {
        t = fraction
        victim = unit
        part = undefined
        base = undefined
      }
    }
  }
  return {point: from.clone().lerp(to, t), victim, part, base, blocked: t < 1 || !!victim || !!wall}
}

// `skip` metres right in front of the camera are ignored: that is what stands
// beside or behind the soldier, not in front of the weapon.
export function sight(nav, camera, pixel, width, height, targets, skip = 0) {
  const origin = camera.position.clone()
  const direction = new Vector3(2 * pixel.x / width - 1, 1 - 2 * pixel.y / height, 0.5)
    .unproject(camera).sub(origin).normalize()
  origin.addScaledVector(direction, skip)
  return traceSegment(nav, origin, origin.clone().addScaledVector(direction, reach), targets)
}

// Degrees of spread: from the hip, added by running, by each round of a burst (up to
// a limit), and through the sights.
export const accuracy = {
  rifle: {hip: 2, run: 1.7, climb: 0.38, most: 2.6, sight: 0.07},
  pistol: {hip: 1.7, run: 1.3, climb: 0.55, most: 2, sight: 0.1}
}

// The spread in radians. Wider on the move, in the air and in a long burst.
export function scatter(weapon, {speed = 0, aimed = false, crouch = false, airborne = false, bloom = 0, act = null}, g = accuracy[weapon]) {
  const run = Math.min(1, speed / 4.1)
  const degrees = aimed
    ? g.sight + 0.35 * run + (airborne ? 1.5 : 0) + bloom * 0.14
    : g.hip + g.run * run + (airborne ? 3 : 0) + bloom
  return degrees * (crouch && !act ? 0.62 : 1) * Math.PI / 180
}

// Pixels between the crosshair centre and its bars for this spread.
export function crosshair(spread, camera, from, point, height) {
  const eye = Math.max(1, camera.position.distanceTo(point))
  return Math.min(height * 0.2, 4 + Math.tan(spread) * from.distanceTo(point) / eye * height / 2 / Math.tan(camera.fov * Math.PI / 360))
}

export function shot(nav, from, target, targets, spread = 0, random = Math.random) {
  const direction = target.clone().sub(from).normalize()
  if (spread) {
    const right = new Vector3(-direction.z, 0, direction.x).normalize()
    const up = new Vector3().crossVectors(right, direction)
    const angle = random() * Math.PI * 2
    const radius = Math.sqrt(random()) * spread
    direction.addScaledVector(right, Math.cos(angle) * radius)
      .addScaledVector(up, Math.sin(angle) * radius).normalize()
  }
  // A round that misses the chosen point flies on to whatever stands behind it.
  return traceSegment(nav, from, from.clone().addScaledVector(direction, reach), targets)
}
