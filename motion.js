// Both modes use the short arc across ±π. Aiming turns faster than running.
export function angleDelta(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export function turn(from, to, dt, steady = false) {
  return from + angleDelta(from, to) * (1 - Math.exp(-dt * (steady ? 15 : 12)))
}

// The rifle is aligned to within about 15 degrees of the target.
export function facing(yaw, target) {
  return Math.abs(Math.sin((target - yaw) / 2)) <= 0.13
}

// Jump clips, in seconds: push-off, feet off the ground, contact, time to straighten up.
export const hop = {
  S: {pre: 0.2, off: 10 / 30, touch: 27 / 30, fade: 0.42},
  R: {pre: 0.07, off: 1 / 30, touch: 19 / 30, fade: 0.24},
  X: {pre: 0.05, off: 1 / 30, touch: 18 / 30, fade: 0.22}
}
const leapSpeed = 4.4, gravity = 12.5

export function startJump(actor, speed, sprint) {
  if (actor.leap) return false
  Object.assign(actor, {leap: sprint ? 'X' : speed > 0.6 ? 'R' : 'S', jt: 0, jumpFor: 0, rise: 0, airborne: false})
  return true
}

// Moves actor.pos.y and keeps the clip in step with it: the feet meet the ground together.
export function updateJump(actor, dt) {
  const clip = hop[actor.leap]
  if (!clip) return
  actor.jumpFor += dt
  if (actor.airborne) {
    actor.rise -= gravity * dt
    actor.pos.y = Math.max(0, actor.pos.y + actor.rise * dt)
    const left = (actor.rise + Math.sqrt(Math.max(0, actor.rise ** 2 + 2 * gravity * actor.pos.y))) / gravity
    actor.jt = clip.off + (clip.touch - clip.off) * actor.jumpFor / (actor.jumpFor + left + 1e-4)
    if (actor.pos.y > 0) return
    Object.assign(actor, {airborne: false, jt: clip.touch, jumpFor: 0, rise: 0})
  } else if (actor.jt < clip.touch) {
    actor.jt = clip.off * Math.min(1, actor.jumpFor / clip.pre)
    if (actor.jumpFor >= clip.pre) Object.assign(actor, {airborne: true, jumpFor: 0, rise: leapSpeed})
  } else {
    actor.jt = clip.touch + actor.jumpFor
    if (actor.jumpFor > clip.fade) actor.leap = null
  }
}
