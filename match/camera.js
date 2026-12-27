import {PerspectiveCamera, Line3} from '../three.js'
import {sight} from '../aim.js'
import {attitude} from '../fpv.js'
import {attackSurfaces, clamp, targets, forward, vec} from './rules.js'

// Metres: how far the camera sits to the right of the head, and behind it when
// aiming. The free view uses ground.range, which the mouse wheel changes.
const transition = 0.2, shoulder = 0.58, sightRange = 1.45
export const ranges = {near: 2.2, usual: 3.3, far: 5.5}
const eyeLevel = actor => actor.crouch ? 1.24 : 1.73

export function makeCamera() {
  const camera = new PerspectiveCamera(54, 1, 0.1, 210)
  const ground = {yaw: 0, pitch: 0.08, range: ranges.usual}
  let last = null, lastTime = 0, eyeHeight = 0, stepped = 0, reach = 1, zoom = 0, back = 0, rush = 0
  const controller = game => game.spectator || game.player.flight || ground

  function look(game, x, y, aiming, touch = false) {
    const view = controller(game)
    const speed = touch ? aiming ? 0.0025 : 0.0048 : aiming ? 0.0014 : 0.0024
    view.yaw -= x * speed
    view.pitch = clamp(view.pitch + y * speed, -1.45, 1.45)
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
    const third = view === ground && !game.replay
    const reset = !third || last !== actor
    const dt = reset ? 0 : Math.max(0, game.time - lastTime)
    lastTime = game.time
    last = third ? actor : null
    const height = eyeLevel(actor)
    if (reset) {
      eyeHeight = height
      stepped = actor.pos.y
      reach = 1
      zoom = aiming ? 1 : 0
      rush = 0
    } else {
      eyeHeight += (height - eyeHeight) * (1 - Math.exp(-12 * dt))
      stepped += ((actor.act?.eye ?? actor.pos.y) - stepped) * (1 - Math.exp(-18 * dt))
      // A sprint and a slide open the view a little.
      rush += ((actor.act?.slide ? 0.7 : actor.sprint && actor.speed > 4.6 ? 1 : 0) - rush) * (1 - Math.exp(-9 * dt))
      zoom = clamp(zoom + (aiming ? dt : -dt) / transition, 0, 1)
    }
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
    } else {
      // One line of sight for both views. Aiming only slides the camera forward
      // along it, so the crosshair stays on the same spot of the world.
      const t = zoom * zoom * (3 - 2 * zoom)
      const eye = vec(actor.pos.x, stepped + eyeHeight + 0.1, actor.pos.z)
      const right = forward(ground.yaw - Math.PI / 2)
      const axis = eye.clone().addScaledVector(right, shoulder * Math.min(1, camera.aspect / 1.2))
      const side = game.nav.firstHit(eye, axis, 0.15, null, true)
      if (side) axis.lerpVectors(eye, axis, Math.max(0, side.t - 0.05))
      const length = ground.range + (sightRange - ground.range) * t
      pos.copy(axis).addScaledVector(forward(ground.yaw, ground.pitch), -length)
      const wall = game.nav.firstHit(axis, pos, 0.15, null, true)
      let limit = wall ? Math.max(0, wall.t - 0.04) : 1
      // Looking up brings the camera down to the grass, never under it.
      const over = f => axis.y + (pos.y - axis.y) * f - game.nav.ground(axis.x + (pos.x - axis.x) * f, axis.z + (pos.z - axis.z) * f) - 0.25
      if (over(limit) < 0) {
        let lo = 0, hi = limit
        for (let i = 0; i < 12; i++) {
          const f = (lo + hi) / 2
          if (over(f) < 0) hi = f
          else lo = f
        }
        limit = lo
      }
      // Pull in at once, ease back out.
      reach = reset ? limit : Math.min(limit, reach + (limit - reach) * (1 - Math.exp(-5 * dt)))
      pos.lerpVectors(axis, pos, reach)
      back = length * reach
      hide = pos.distanceTo(eye) < 0.72
      camera.rotation.set(-ground.pitch, ground.yaw, 0, 'YXZ')
      camera.fov = 54 - 9 * t + 6 * rush * (1 - t)
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return hide
  }

  function pick(game, pixel) {
    const p = game.player, fort = game.bases[1-p.team]
    // A cutaway behind the soldier must not catch the cursor ray.
    const behind = fort.net && game.nav.intersects(fort.cover, p.pos, camera.position, 0.3)
    return sight(behind ? game.nav : attackSurfaces(game,p), camera, pixel, innerWidth, innerHeight, targets(game,p), controller(game) === ground ? back : 0)
  }

  return {camera, ground, controller, look, place, pick, clearView}
}
