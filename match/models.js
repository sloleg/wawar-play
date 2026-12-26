import {angleDelta} from '../motion.js'
import {attitude} from '../fpv.js'
import * as T from '../three.js'
import {bags, radio} from '../props3.js'
import {addCanopy} from './canopy.js'
import {soldier, drone} from '../people3.js'
import {trooper} from '../troops.js'
import {arc, throwPoint} from './combat.js'
import {forts, teams, clamp} from './rules.js'

function box(group, color, x, y, z, w, h, d) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({color}))
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

function bunker(spec) {
  const root = new T.Group()
  const color = teams[spec.base].color
  root.position.set(spec.x, spec.y ?? 0, spec.z)
  root.rotation.y = spec.turn
  const concrete = 0x777263, steel = 0x373d36
  box(root, concrete, 0, 0.6, 0, 4.9, 1.2, 3.2)
  box(root, steel, 0, 2.75, 0, 5.2, 0.5, 3.6)
  box(root, concrete, 0, 2.27, 0, 4.9, 0.46, 3.2)
  box(root, 0x1c2221, 0, 1.6, 0, 4.5, 0.86, 2.6)
  for (const sign of [-1, 1]) {
    box(root, concrete, sign * 2.2, 1.65, 0, 0.5, 1, 3.2)
    box(root, color, sign * 2.2, 1.65, -1.61, 0.47, 1.5, 0.04)
    const wall = bags(4.9)
    wall.position.z = sign * 1.54
    root.add(wall)
  }
  for (let x = -1.8; x <= 1.8; x += 0.58) box(root, steel, x, 1.59, -1.48, 0.075, 0.9, 0.09)
  // Corrugated roof and recognition stripes stay visible from above.
  for (let i = -7; i <= 7; i++) {
    box(root, 0x585a50, i * 0.34, 3.016, 0, 0.08, 0.04, 3.55)
  }
  for (const sign of [-1, 1]) {
    box(root, color, sign * 2.24, 3.04, 0, 0.22, 0.025, 3.6)
  }
  const roof = new T.Group()
  root.add(roof)
  root.roof = roof
  root.net = addCanopy(roof, color)
  const station = radio()
  station.position.set(1, 3, 0)
  roof.add(station)
  box(roof, steel, -1.62, 4.24, 0, 0.075, 3.7, 0.075)
  box(roof, color, -0.78, 5.48, 0, 1.68, 0.98, 0.04)
  box(roof, 0xf3edda, -1.35, 5.48, 0, 0.12, 0.98, 0.05)
  for (const d of [-1, 1]) box(root, color, 0, 2.75, d * 1.809, 3.7, 0.18, 0.04)
  return root
}

function equipmentCase() {
  const kit = new T.Group()
  box(kit, 0x222522, 0, -0.12, 0, 0.78, 0.22, 0.59)
  box(kit, 0x384134, 0, 0.21, 0.33, 0.78, 0.48, 0.09).rotation.x = 0.26
  box(kit, 0x245e68, 0, 0.23, 0.266, 0.53, 0.31, 0.04).rotation.x = 0.26
  for (const x of [-0.28, 0.28]) box(kit, 0xd5a64c, x, -0.08, -0.3, 0.09, 0.09, 0.03)
  return kit
}

function dynamic(root, hot = false) {
  root.traverse(o => {
    if (o.isMesh) Object.assign(o.userData, {dynamic: true, heat: hot})
  })
  return root
}

export function buildModels(scene, gpu, game, places = forts) {
  const bases = places.map(bunker)
  scene.add(...bases)
  const units = game.units.map(u => {
    const kind = u.role === 'fox' ? 'fox' : u.team ? 'enemy' : 'player'
    const model = gpu ? trooper(kind, !!u.team) : soldier(kind)
    if (u.role === 'heavy') model.root.scale.set(1.13, 1.04, 1.13)
    scene.add(dynamic(model.root, true))
    if (u.role === 'pilot') {
      model.uav = drone()
      model.kit = equipmentCase()
      scene.add(dynamic(model.uav.root, true), dynamic(model.kit))
    }
    return model
  })
  const objects = new Map(), slope = new T.Vector3(), top = new T.Vector3(0, 1, 0), tilt = new T.Quaternion(), still = new T.Quaternion()
  // Where an armed grenade will fly.
  const amber = new T.MeshBasicMaterial({color: 0xffc259, transparent: true, opacity: 0.9, depthWrite: false})
  const path = new T.Group(), bead = new T.SphereGeometry(0.045, 8, 6)
  for (let i = 0; i < 14; i++) path.add(new T.Mesh(bead, amber))
  const ring = new T.Mesh(new T.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2), amber)
  path.add(ring)
  path.visible = false
  scene.add(dynamic(path))
  function preview(actor, goal, nav) {
    path.visible = !!goal
    if (!goal) return
    const from = throwPoint(actor), {velocity, time, gravity} = arc(from, goal, nav)
    path.children.forEach((o, i) => {
      const t = o === ring ? time : time * (i + 1) / 15
      o.position.copy(from).addScaledVector(velocity, t)
      o.position.y -= gravity * t * t / 2
    })
  }
  const mine = new T.Group()
  box(mine, 0x3c4832, 0, 0.075, 0, 0.36, 0.14, 0.36)
  box(mine, 0xe7a342, 0, 0.15, 0, 0.12, 0.025, 0.12)
  const grenade = new T.Mesh(new T.SphereGeometry(0.13, 9, 7), new T.MeshStandardMaterial({color: 0x555d35}))

  function update(match, now, frame, hidePlayer, collapse, goal) {
    preview(match.player, goal, match.nav)
    for (const base of match.bases) {
      const t = base.hp ? 0 : clamp(collapse * 1.25, 0, 1)
      const model = bases[base.team]
      const drop = base.net ? 0 : clamp((match.time - base.brokenAt) / 0.42, 0, 1)
      model.net.visible = drop < 1
      model.net.scale.y = 1 - drop*drop
      model.position.y = (places[base.team].y ?? 0) - 2.42 * t
      model.rotation.z = 0.13 * t
    }
    const stopped = !frame && (match.replay || match.winner !== null)
    for (const actor of match.units) {
      const model = units[actor.id]
      const pose = frame?.units[actor.id] ?? actor
      const {pos, hp, yaw, crouch, steady, heading, weapon} = pose
      const root = model.root
      root.position.copy(pos)
      root.rotation.set(0, yaw, 0, 'YXZ')
      root.visible = actor !== match.player || !hidePlayer
      if (model.dead !== (hp === 0) || model.actor !== actor) {
        model.dead = !hp
        model.actor = actor
        if (hp) model.revive?.()
        else {
          model.fell = now
          model.die?.()
        }
      }
      if (!hp) {
        const age = now - model.fell
        root.visible = age < 6
        if (!model.skinned) {
          const t = clamp(age * 1.85, 0, 1)
          root.rotation.x = -1.56 * t * t
          root.position.y = pos.y + 0.19 * t
        }
      }
      model.equip(weapon)
      model.alert = steady || (frame?.time ?? match.time) - pose.shotAt < 1.5
      model.steady = steady
      model.heading = angleDelta(yaw, heading)
      model.speed = stopped || !hp ? 0 : pose.speed
      model.sprint = pose.sprint && model.speed > 0
      model.pitch = steady ? pose.pitch : 0
      model.leap = hp ? pose.leap : null
      model.jt = pose.jt
      model.arming = !frame && actor === match.player && actor.throwing
      // Even if the shoulder camera hides the player, keep the rig in sync.
      // The top of a box is flat, whatever the hill under it.
      model.ground = actor.raised ? () => actor.floor : match.nav.ground
      model.floor = actor.airborne ? pos.y : actor.raised ? actor.floor : match.nav.ground(pos.x, pos.z)
      if (hp && !frame && actor.hurtAt > (model.hurtAt ?? -10)) model.flinch?.(actor.attacker?.pos)
      model.hurtAt = actor.hurtAt
      if (hp || root.visible) model.update(now, Math.min(1, model.speed / 3.6), crouch)
      // A fallen soldier lies along the slope.
      if (!hp && !actor.raised && model.skinned && root.visible) {
        const g = match.nav.ground, d = 0.6
        slope.set(g(pos.x - d, pos.z) - g(pos.x + d, pos.z), 2 * d, g(pos.x, pos.z - d) - g(pos.x, pos.z + d)).normalize()
        const t = clamp((now - model.fell) / 0.7, 0, 1)
        tilt.setFromUnitVectors(top, slope)
        root.quaternion.premultiply(still.identity().slerp(tilt, t * t * (3 - 2 * t)))
      }
      if (!model.kit) continue
      const local = actor === match.player
      const flight = local && frame ? frame : actor.flight
      model.kit.visible = !!(actor.launchAt || flight)
      // A landing at the launch point puts the camera inside the open case.
      if (local && flight && !frame && flight.pos.distanceTo(actor.casePos) < 0.65) model.kit.visible = false
      if (model.kit.visible) {
        model.kit.position.copy(actor.casePos)
        model.kit.rotation.y = actor.caseYaw
      }
      const quad = model.uav
      quad.root.visible = !!(actor.launchAt || (flight && (!local || frame)))
      if (quad.root.visible) {
        quad.root.position.copy(flight?.pos ?? actor.casePos)
        const tilt = flight && attitude(flight.velocity, flight.yaw)
        quad.root.rotation.set(tilt?.pitch ?? 0, flight?.yaw ?? actor.caseYaw, tilt?.roll ?? 0, 'YXZ')
        quad.update(frame?.time ?? now, flight?.landed)
      }
    }
    const active = new Set([...match.grenades, ...match.mines])
    for (const [object, mesh] of objects) {
      if (active.has(object)) continue
      scene.remove(mesh)
      objects.delete(object)
    }
    for (const object of active) {
      if (!objects.has(object)) {
        const mesh = dynamic((object.fuse ? grenade : mine).clone())
        mesh.scale.setScalar(object.fuse ? 0.6 : 1)
        objects.set(object, mesh)
        scene.add(mesh)
      }
      const mesh = objects.get(object)
      mesh.position.copy(object.pos)
      if (!object.fuse) continue
      // In the hand until released, then from the hand onto the computed arc.
      if (!object.velocity) {
        const palm = units[object.actor.id].palm?.()
        if (palm) object.offset = palm.sub(object.pos)
        object.left = now
      } else mesh.rotation.x += 0.15
      if (object.offset) mesh.position.addScaledVector(object.offset, clamp(1 - (now - object.left) / 0.2, 0, 1))
    }
  }
  return {units, bases, update}
}
