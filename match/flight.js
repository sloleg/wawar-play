import {descentSpeed, drain, flightStep, restingHeight, signalStrength} from '../fpv.js'
import {angleDelta} from '../motion.js'
import {traceSegment} from '../aim.js'
import {canAct, explode} from './combat.js'
import {attackSurfaces, clamp, enemies, forward, vec} from './rules.js'

export const replaySpeed = 0.74
const takeoffTime = 0.65, takeoffHeight = 2.08

export function launch(game, actor, yaw, destination = null) {
  if (!canAct(game, actor) || actor.role !== 'pilot' || actor.droneAt > game.time) return
  const side = forward(yaw + Math.PI / 2)
  let pos = actor.pos.clone().addScaledVector(side, 0.62)
  if (actor.raised || game.nav.solid(pos.x, pos.z, 0.24)) pos = actor.pos.clone()
  // On top of a box the case stands there too, not on the ground inside it.
  pos.y = (actor.raised ? actor.floor : game.nav.ground(pos.x, pos.z)) + 0.24
  actor.casePos = pos
  actor.crouch = true
  actor.speed = 0
  actor.sprint = false
  actor.route = []
  actor.launchAt = game.time + 1.15
  actor.caseYaw = actor.look = yaw
  actor.lookUntil = 0
  actor.aimed = false
  actor.destination = destination
  actor.reloadAt = 0
}

export function cancelFlight(game, actor) {
  if (!actor.flight && !actor.launchAt) return
  actor.droneAt = game.time + (actor.flight ? 12 : 1)
  actor.launchAt = actor.flight = null
}

function record(game, flight) {
  const history = flight.history
  history.push({
    time: game.time, pos: flight.pos.clone(), yaw: flight.yaw, velocity: flight.velocity.clone(), landed: flight.landed,
    units: game.units.map(u => ({
      pos: u.pos.clone(), yaw: u.yaw, hp: u.hp, crouch: u.crouch, weapon: u.weapon,
      heading: u.heading, speed: u.speed, sprint: u.sprint, steady: u.steady, aimed: u.aimed, shotAt: u.shotAt,
      pitch: u.pitch, leap: u.leap, jt: u.jt, act: u.act && {...u.act}
    }))
  })
  while (history.length > 2 && game.time - history[1].time > 1.65) history.shift()
}

function detonate(game, actor) {
  const flight = actor.flight
  const killsBefore = actor.kills
  if (actor === game.player) {
    record(game, flight)
    const frames = flight.history
    const impactAt = (game.time - frames[0].time) / replaySpeed
    game.replay = {frames, elapsed: 0, impactAt, point: flight.pos.clone(), kills: 0}
  }
  cancelFlight(game, actor)
  explode(game, actor, flight.pos, 'fpv')
  if (actor === game.player) game.replay.kills = actor.kills - killsBefore
}

// Spectators use the same inertial controls but never enter the collision,
// battery or detonation logic. Forward follows the camera, R/F add altitude.
export function fly(camera, input, dt, maxSpeed, limit = 46.6) {
  const target = forward(camera.yaw, camera.pitch).multiplyScalar(input.forward || 0)
  target.addScaledVector(forward(camera.yaw - Math.PI / 2), input.side || 0)
  target.y += input.up || 0
  target.clampLength(0, 1).multiplyScalar(maxSpeed)
  const next = flightStep(camera.velocity, target, dt).add(camera.pos)
  // Hitting a map limit cancels only the outward velocity, not lateral motion.
  if (Math.abs(next.x) > limit) camera.velocity.x = 0
  if (Math.abs(next.z) > limit) camera.velocity.z = 0
  if (next.y > 27) camera.velocity.y = 0
  next.x = clamp(next.x, -limit, limit)
  next.z = clamp(next.z, -limit, limit)
  next.y = Math.min(next.y, 27)
  return next
}

export function updateFlight(game, actor, input, dt) {
  if (input.cancel) return cancelFlight(game, actor)
  if (actor.launchAt) {
    if (game.time < actor.launchAt) return
    actor.launchAt = null
    actor.flight = {
      pos: actor.casePos.clone(), velocity: vec(), yaw: actor.caseYaw, pitch: 0,
      origin: actor.casePos, start: game.time, landed: false, charge: 100, signal: 100, history: []
    }
  }
  const f = actor.flight
  if (f.landed && input.up > 0) {
    f.landed = false
    f.start = game.time
    f.origin = f.pos.clone()
  }
  if (!f.landed) {
    moveDrone(game, actor, f, input, dt)
    if (!actor.flight) return
  } else if (input.detonate) return detonate(game, actor)
  // The camera, radio and replay stay live while the motors are off.
  if (actor === game.player) {
    if (!f.checkAt || game.time >= f.checkAt) {
      f.signal = signalStrength(game.nav, actor.pos, f.pos)
      f.checkAt = game.time + 0.1
    }
    record(game, f)
  }
}

function moveDrone(game, actor, f, input, dt) {
  const age = game.time - f.start
  f.charge = drain(f.charge ?? 100, f.velocity, Math.min(dt, age))
  if (f.charge <= 0) {
    if (actor === game.player) game.notice = 'Аккумулятор FPV разряжен'
    return cancelFlight(game, actor)
  }
  let next
  if (age - dt < takeoffTime) {
    const t = Math.min(1, age / takeoffTime)
    next = f.origin.clone()
    next.y += takeoffHeight * t * t * (3 - 2 * t)
    f.velocity.y = takeoffHeight / takeoffTime * 6 * t * (1 - t)
  } else {
    const vertical = input.up < 0 && !input.forward && !input.side
    const max = input.run ? 16 : 9.5
    next = fly(f, input, dt, vertical ? descentSpeed(f.pos.y - game.nav.ground(f.pos.x, f.pos.z), max) : max, game.nav.limit)
  }
  const rest = game.nav.ground(next.x, next.z) + restingHeight
  next.y = Math.max(rest, next.y)
  const hit = traceSegment(attackSurfaces(game, actor), f.pos, next, enemies(game, actor), 0.17)
  f.pos.copy(hit.point)
  if (hit.blocked || (age >= takeoffTime && input.detonate)) return detonate(game, actor)
  if (age >= takeoffTime && next.y === rest) {
    // Diving, striking an obstacle and hitting water are still impacts.
    if (input.forward || input.side || f.velocity.length() > 2 || game.nav.solid(next.x, next.z, 0.17)) {
      return detonate(game, actor)
    }
    f.landed = true
    f.velocity.set(0, 0, 0)
  }
}

// Interpolate the recorded approach. The battle clock is stopped during
// playback. Only the renderer replays the explosion, never the damage.
export function replayFrame(replay) {
  const {frames, elapsed, impactAt} = replay
  if (elapsed >= impactAt) return null
  const time = frames[0].time + elapsed * replaySpeed
  const idx = frames.findIndex(frame => frame.time >= time)
  const a = frames[Math.max(0, idx - 1)], b = frames[idx < 0 ? frames.length - 1 : idx]
  const t = (time - a.time) / (b.time - a.time || 1)
  return {
    ...a, time, pos: a.pos.clone().lerp(b.pos, t), yaw: a.yaw + angleDelta(a.yaw, b.yaw) * t,
    velocity: a.velocity.clone().lerp(b.velocity, t),
    units: a.units.map((unit, i) => {
      const next = b.units[i]
      // Do not interpolate a fallen soldier across the map on respawn.
      if (t >= 1) return next
      if (!unit.hp || !next.hp) return unit
      return {
        ...unit, pos: unit.pos.clone().lerp(next.pos, t),
        yaw: unit.yaw + angleDelta(unit.yaw, next.yaw) * t,
        heading: unit.heading + angleDelta(unit.heading, next.heading) * t
      }
    })
  }
}
