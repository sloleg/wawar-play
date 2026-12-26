import {PerspectiveCamera, Line3} from '../three.js'
import {frameOverhead, sight} from '../aim.js'
import {attitude} from '../fpv.js'
import {attackSurfaces, bearing, clamp, distance, enemies, forward, vec} from './rules.js'

const transition = 0.24
const eyeLevel = actor => actor.crouch ? 1.24 : 1.73

export function makeCamera() {
  const camera = new PerspectiveCamera(54, 1, 0.1, 210)
  const ground = {yaw: 0, pitch: 0.08, tilt: 0.76, range: 13}
  const focus = vec(), follow = vec(), sightPoint = vec()
  let previous, glide, lastTime = 0, eyeHeight, lift = 0, reach = 1
  let sightRange = 0, movingSight = null
  const controller = game => game.spectator || game.player.flight || ground

  function look(game, x, y, aiming) {
    const view = controller(game)
    const speed = aiming ? 0.0025 : 0.0048
    view.yaw -= x * speed
    if (view === ground && !aiming) ground.tilt = clamp(ground.tilt + y * speed, 0.3, 1.48)
    else view.pitch = clamp(view.pitch + y * speed, -1.32, 1.51)
  }

  function aimAt(game, target) {
    const p = game.player
    sightRange = 0
    if (!target || distance(p.pos, target) < 1) return
    const eye = p.pos.clone().add(vec(0, eyeHeight ?? eyeLevel(p), 0))
    // Compensate for the shoulder offset so the cursor target stays on the crosshair.
    ground.yaw = bearing(eye, target) + Math.asin(0.52 / distance(eye, target))
    const depth = Math.sqrt(distance(eye, target) ** 2 - 0.52 ** 2) + 1.64
    ground.pitch = Math.atan2(eye.y - target.y, depth)
    sightRange = Math.hypot(eye.y - target.y, depth)
  }

  const segment = new Line3(), tree = vec(), closest = vec()
  function clearView(game, crowns, bases) {
    const focus = game.replay?.point || game.player.flight?.pos || game.spectator?.pos || game.player.pos
    // Hide only the overhead cover between the camera and the soldier.
    // Facing the same fort, the player should see the net even up close.
    for (const base of game.bases) {
      bases[base.team].roof.visible = focus !== game.player.pos ||
        !game.nav.intersects(base.cover, focus, camera.position, 0.3)
    }
    segment.start.copy(focus)
    if (focus === game.player.pos) segment.start.y += 1.3
    segment.end.copy(camera.position)
    for (const item of crowns) {
      const {x, z, h} = item.userData.crown
      tree.set(x, h * 0.7, z)
      segment.closestPointToPoint(tree, true, closest)
      item.visible = closest.distanceToSquared(tree) > (h * 0.37) ** 2
    }
  }

  function place(game, aiming) {
    const actor = game.player
    const view = controller(game)
    const mode = view !== ground || game.replay ? null : aiming ? 'shoulder' : 'overhead'
    const reset = !mode || !previous || previous.actor !== actor
    const dt = reset ? 0 : game.time - lastTime
    lastTime = game.time
    const height = eyeLevel(actor)
    if (reset) {
      glide = null
      follow.copy(actor.pos)
      eyeHeight = height
      lift = 0
      reach = 1
    } else {
      follow.lerp(actor.pos, 1 - Math.exp(-16 * dt))
      eyeHeight += (height - eyeHeight) * (1 - Math.exp(-12 * dt))
      if (mode !== previous.mode) {
        glide = {start: game.time, pos: camera.position.clone(), rotation: camera.quaternion.clone(), fov: camera.fov}
      }
    }
    previous = mode ? {actor, mode} : null
    camera.userData.overhead = mode === 'overhead'
    const pos = camera.position
    camera.aspect = innerWidth / innerHeight
    let hide = false
    if (game.replay) {
      const {frames, point} = game.replay
      const back = frames[0].pos.clone().sub(point)
      back.y = 0
      if (back.length() < 0.2) back.z = 1
      back.normalize()
      const side = vec(back.z, 0, -back.x)
      const width = camera.aspect < 0.85 ? 1.4 : 1
      for (const sign of [1, -1, 0]) {
        pos.copy(point).addScaledVector(back, 6 * width).addScaledVector(side, 8 * sign * width)
        pos.y += (sign ? 4.5 : 9) * width
        if (!game.nav.blocked(point, pos)) break
      }
      camera.lookAt(point.clone().addScaledVector(back, 2.4).add(vec(0, 0.85, 0)))
      camera.fov = 67
    } else if (view !== ground) {
      pos.copy(view.pos)
      const roll = actor.flight ? attitude(view.velocity, view.yaw).cameraRoll : 0
      camera.rotation.set(-view.pitch, view.yaw, roll, 'YXZ')
      camera.fov = 78
    } else if (aiming) {
      const eye = actor.pos.clone().add(vec(0, eyeHeight, 0))
      pos.copy(eye).addScaledVector(forward(ground.yaw), -1.64)
        .addScaledVector(forward(ground.yaw - Math.PI / 2), 0.52)
      const wall = game.nav.firstHit(eye, pos, 0.15)
      const limit = wall ? Math.max(0, wall.t - 0.04) : 1
      reach = Math.min(limit, reach + (limit - reach) * (1 - Math.exp(-4 * dt)))
      pos.lerp(eye, 1 - reach)
      hide = pos.distanceTo(eye) < 0.67
      camera.rotation.set(-ground.pitch, ground.yaw, 0, 'YXZ')
      camera.fov = 45
    } else {
      focus.copy(follow)
      focus.y = 0.9
      // Check down to the boots so the roof cannot hide a crouching pilot.
      let tilt = ground.tilt
      const position = angle => pos.copy(focus).addScaledVector(forward(ground.yaw, angle), -ground.range)
      while (tilt < 1.5 && game.nav.blocked(actor.pos, position(tilt), 0.1)) tilt += 0.1
      const rise = tilt - ground.tilt
      if (reset) lift = rise
      else lift += (rise - lift) * (1 - Math.exp(-(rise > lift ? 9 : 2) * dt))
      position(Math.min(1.5, ground.tilt + lift))
      frameOverhead(camera, focus)
      camera.fov = 54
    }
    // Use the mission's 240 ms transition. Keep the crosshair on the
    // selected world point as it travels from the cursor to screen centre.
    movingSight = null
    if (glide && game.time - glide.start >= transition) glide = null
    if (glide) {
      const t = (game.time - glide.start) / transition
      const weight = 1 - t * t * (3 - 2 * t)
      if (aiming && sightRange) sightPoint.copy(pos).addScaledVector(forward(ground.yaw, ground.pitch), sightRange)
      pos.lerp(glide.pos, weight)
      camera.quaternion.slerp(glide.rotation, weight)
      camera.fov += (glide.fov - camera.fov) * weight
      if (aiming && pos.distanceTo(actor.pos) > 2) hide = false
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (glide && aiming && sightRange) {
      const q = sightPoint.project(camera)
      if (Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1 && Math.abs(q.z) <= 1) {
        movingSight = {x: (1 + q.x) * innerWidth / 2, y: (1 - q.y) * innerHeight / 2}
      }
    }
    return hide
  }

  function pick(game, pixel) {
    const p = game.player, fort = game.bases[1-p.team]
    // A cutaway behind the soldier must not catch the cursor ray.
    const behind = fort.net && game.nav.intersects(fort.cover, p.pos, camera.position, 0.3)
    return sight(behind ? game.nav : attackSurfaces(game,p), camera, pixel, innerWidth, innerHeight, enemies(game,p))
  }

  return {camera, ground, controller, look, aimAt, place, pick, clearView, get movingSight() { return movingSight }}
}
