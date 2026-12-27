import {angleDelta} from '../motion.js'
import {attitude} from '../fpv.js'
import * as T from '../three.js'
import {bags, radio} from '../props3.js'
import {apc} from '../motor3.js'
import {makeLaptop, makeRadar, pitchCamp, wearAerials} from './gear.js'
import {addCanopy} from './canopy.js'
import {soldier, drone} from '../people3.js'
import {trooper} from '../troops.js'
import {arc, throwPoint} from './combat.js'
import {forts, netSize, teams, clamp} from './rules.js'

function box(group, color, x, y, z, w, h, d) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({color}))
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

// The stronghold: a radar truck parked across the front, sandbags along both sides, a net above.
function headquarters(spec, level) {
  const root = new T.Group()
  const color = teams[spec.base].color
  root.position.set(spec.x, spec.y ?? 0, spec.z)
  root.rotation.y = spec.turn
  const steel = 0x373d36
  const truck = makeRadar()
  root.carrier = truck ?? apc(spec.base ? 'enemy' : 'blue')
  // What is left of it: the same hull, burnt out.
  root.wreck = truck ? makeRadar() : apc('wreck')
  const burnt = new Map()
  root.wreck.traverse(o => {
    if (!o.isMesh) return
    if (!burnt.has(o.material)) {
      const m = o.material.clone()
      m.color.multiplyScalar(truck ? 0.16 : 0.34)
      burnt.set(o.material, m)
    }
    o.material = burnt.get(o.material)
  })
  root.wreck.visible = false
  root.antenna = truck?.getObjectByName('antenna')
  root.fallen = truck && root.wreck.getObjectByName('antenna')
  for (const hull of [root.carrier, root.wreck]) {
    hull.rotation.y = Math.PI / 2
    hull.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
    root.add(hull)
  }
  for (const sign of [-1, 1]) {
    for (const [x, long] of [[-1.5, 4.4], [2.65, 2.2]]) {
      const wall = bags(long)
      wall.position.set(x, 0, sign * (truck ? 2.05 : 1.72))
      root.add(wall)
    }
    // Recognition boards on both sides of the hull
    if (truck) box(root.carrier, color, sign * 1.29, 2.74, 2, 0.05, 0.18, 3.3)
    else box(root.carrier, color, sign * 1.53, 1.32, 0.3, 0.05, 0.36, 2.6)
  }
  // and stripes that are seen from above
  if (truck) for (const z of [2.85, 3.4]) box(root.carrier, color, 0, 3.08, z, 1.7, 0.04, 0.26)
  else {
    for (const z of [-0.75, 1.55]) box(root.carrier, color, 0, z < 0 ? 2.37 : 2.13, z, 1.5, 0.03, 0.2)
    const station = radio()
    station.scale.setScalar(0.74)
    station.rotation.y = -Math.PI / 2
    station.position.set(0, 2.08, 2.7)
    root.carrier.add(station)
    for (const x of [-1.05, 1.05]) box(root.carrier, 0x20231f, x, 3.1, 3.3, 0.035, 2.3, 0.035)
  }
  const rise = (x, z) => {
    const c = Math.cos(spec.turn), s = Math.sin(spec.turn)
    return level(spec.x + x * c + z * s, spec.z + z * c - x * s) - root.position.y
  }
  pitchCamp(root, rise)
  if (truck) {
    // The antenna turns first and tips over after that.
    root.fallen.rotation.order = 'ZYX'
    root.lands = rise(1.95, -6.8) + 0.75
  }
  const roof = new T.Group()
  root.add(roof)
  root.roof = roof
  root.net = addCanopy(roof, color, !!truck)
  // The flag flies above the net, at the end the antenna does not sweep.
  const flag = netSize.h + 0.83, pole = truck ? -4.9 : -1.62
  box(roof, steel, pole, (flag + 0.6 + 2.2) / 2, 0, 0.075, flag + 0.6 - 2.2, 0.075)
  box(roof, color, pole + 0.84, flag, 0, 1.68, 0.98, 0.04)
  box(roof, 0xf3edda, pole + 0.27, flag, 0, 0.12, 0.98, 0.05)
  return root
}

function equipmentCase() {
  const kit = new T.Group()
  box(kit, 0x222522, 0, -0.12, 0, 0.78, 0.22, 0.59)
  const laptop = makeLaptop()
  if (laptop) {
    // The pilot sits on the right of it.
    laptop.position.set(0, -0.01, 0.02)
    laptop.rotation.y = 0.45
    kit.add(laptop)
    return kit
  }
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
  const bases = places.map(p => headquarters(p, game.nav.ground))
  scene.add(...bases)
  // Where a damaged stronghold burns: over the engine.
  for (const b of bases) b.smokeAt = (b.antenna ? new T.Vector3(0.4, 3.1, 0.5) : new T.Vector3(1.9, 2, 0.3)).applyEuler(b.rotation).add(b.position)
  function dress(u) {
    const kind = u.role === 'fox' ? 'fox' : u.team ? 'enemy' : 'player'
    // The plain models know no medic in the enemy's colours.
    const model = gpu ? trooper(u.role, !!u.team) : soldier(u.team ? 'enemy' : kind)
    if (u.role === 'heavy') model.root.scale.set(1.13, 1.04, 1.13)
    scene.add(dynamic(model.root, true))
    if (u.role === 'pilot') {
      if (gpu) wearAerials(model.root)
      model.uav = drone()
      model.kit = equipmentCase()
      scene.add(dynamic(model.uav.root, true), dynamic(model.kit))
    }
    model.role = u.role
    return model
  }
  const units = game.units.map(dress)
  // The player may come back in another role. The models of the roles left behind are kept.
  const wardrobe = units.map(model => ({[model.role]: model}))
  function change(actor) {
    const old = units[actor.id]
    old.root.visible = false
    if (old.kit) old.kit.visible = old.uav.root.visible = false
    units[actor.id] = wardrobe[actor.id][actor.role] ??= dress(actor)
  }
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

  // Far soldiers are drawn from fewer triangles and move at a lower rate: each has his turn, so the work is spread over the frames.
  let turnOf = 0
  const seen = new T.Vector3()
  function distant(model, actor, eye, ahead, zoom) {
    if (!eye || !model.detail) return false
    const d = seen.copy(eye).distanceTo(actor.pos), size = d * zoom, level = size < 11 ? 0 : size < 32 ? 1 : 2
    model.detail(level)
    // Behind the camera only the shadow and the steps are left of him.
    const every = d < 10 ? 1 : ahead && seen.set(actor.pos.x - eye.x, 0, actor.pos.z - eye.z).dot(ahead) < -4 ? 3 : d < 26 ? 1 : d < 60 ? 2 : 3
    return (turnOf + actor.id) % every > 0
  }
  // `sight` is the point under the crosshair, `eye` the place of the camera, `zoom` below 1 while the sights bring things nearer.
  function update(match, now, frame, hidePlayer, collapse, goal, sight = null, eye = null, ahead = null, zoom = 1) {
    turnOf++
    preview(match.player, goal, match.nav)
    for (const base of match.bases) {
      const t = base.hp ? 0 : clamp((base.fallAt == null ? collapse : now - base.fallAt) * 1.25, 0, 1)
      const model = bases[base.team]
      const drop = base.net ? 0 : clamp((match.time - base.brokenAt) / 0.42, 0, 1)
      model.net.visible = drop < 1
      model.net.scale.y = 1 - drop*drop
      model.carrier.visible = !t
      model.wreck.visible = t > 0
      if (model.antenna) {
        // One turn in nine seconds. The blast throws it over the net to the ground in front.
        if (!t) model.antenna.rotation.y = now * 0.7 % (2 * Math.PI)
        const spin = model.antenna.rotation.y, flat = spin > 1.5 * Math.PI ? 2.5 * Math.PI : Math.PI / 2
        model.fallen.position.set(6.8 * (1 - (1 - t) ** 2), 6.03 + 5 * t - (11.03 - model.lands) * t * t, 1.95)
        model.fallen.rotation.set(0, spin + (flat - spin) * t, -1.5 * t * t)
      }
      // The truck is taller: the awning comes to rest on its cabin.
      model.roof.position.y = (model.antenna ? -1 : -1.7) * t * t
      model.roof.rotation.z = 0.15 * t * t
      // The opening stays around the mast while the roof tilts.
      model.roof.position.x = model.antenna ? 0.75 * t * t : 0
    }
    const stopped = !frame && (match.replay || match.winner !== null)
    for (const actor of match.units) {
      if (units[actor.id].role !== actor.role) change(actor)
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
          model.die?.(actor.blown)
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
      model.aimed = actor === match.player ? !!pose.aimed : steady
      model.sight = actor === match.player && !frame ? sight : null
      model.alert = steady || (frame?.time ?? match.time) - pose.shotAt < 1.5
      model.steady = steady
      model.heading = angleDelta(yaw, heading)
      model.speed = stopped || !hp ? 0 : pose.speed
      model.sprint = pose.sprint && model.speed > 0
      model.pitch = steady ? pose.pitch : 0
      if (model.sight) model.pitch = actor.view ?? model.pitch
      model.leap = hp ? pose.leap : null
      model.jt = pose.jt
      model.act = hp ? pose.act : null
      model.arming = !frame && actor === match.player && actor.throwing
      // Even if the shoulder camera hides the player, keep the rig in sync.
      // The top of a box is flat, whatever the hill under it.
      model.ground = actor.raised ? () => actor.floor : match.nav.ground
      model.solid = match.nav.solid
      model.floor = actor.airborne ? pos.y : actor.raised ? actor.floor : match.nav.ground(pos.x, pos.z)
      if (hp && !frame && actor.hurtAt > (model.hurtAt ?? -10)) model.flinch?.(actor.attacker?.pos)
      model.hurtAt = actor.hurtAt
      const later = distant(model, actor, eye, ahead, zoom) && actor !== match.player && hp && model.shown === root.visible
      model.shown = root.visible
      if ((hp || root.visible) && !later) model.update(now, Math.min(1, model.speed / 3.6), crouch)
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
