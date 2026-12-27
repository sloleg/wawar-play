import {scatter, shot, bodyPoint} from '../aim.js'
import {cancelFlight} from './flight.js'
import {aiming, attackSurfaces, bearing, distance, droneHealth, enemies, fortBlast, forward, guns, headshot, roles, healing, healRadius, healCooldown, playerRespawn, respawnDelay, targets, vec, wound} from './rules.js'

export function canAct(game, actor) {
  return game.winner === null && actor.hp > 0 && !actor.flight && !actor.launchAt
}

export function hurt(game, source, target, amount, weapon, part, blast) {
  if (game.winner !== null || target.team === source.team || !target.hp || game.time < target.shieldUntil) return
  const armor = Math.min(target.armor, amount)
  target.armor -= armor
  target.hp = Math.max(0, target.hp - (amount - armor))
  target.hurtAt = game.time
  target.attacker = source
  if (target.hp) return
  source.kills++
  target.deaths++
  target.returnAt = game.time + (target === game.player ? Math.min(playerRespawn, respawnDelay(target.deaths)) : respawnDelay(target.deaths))
  target.flight = target.launchAt = null
  target.blown = null
  target.speed = 0
  target.route = []
  game.events.push({type: 'kill', source, target, weapon, part, blast, time: game.time, posthumous: source.hp === 0})
  if (target === game.player) {
    game.spectator = {
      pos: target.pos.clone().add(vec(0, 3.8, 0)), velocity: vec(),
      yaw: target.yaw, pitch: 0.32
    }
  }
}

function damageFort(game, source, team, amount, weapon) {
  if (team == null || team === source.team || game.winner !== null) return
  const fort = game.bases[team]
  if (!fort.hp) return
  // The strike that breaks the net cannot also damage the bunker.
  if (fort.net > 0) {
    if (weapon === 'grenade' || weapon === 'rifle') {
      fort.net = weapon === 'grenade' ? 0 : Math.max(0, fort.net - amount)
      fort.hurtAt = game.time
      if (!fort.net) {
        fort.brokenAt = game.time
        game.events.push({type:'breach', team, source})
      }
    } else if (source === game.player) {
      if (weapon === 'fpv' && game.replay) game.replay.intercepted = true
      else game.notice = 'Сетку пробьёт АК-12 или граната'
    }
    return
  }
  amount = Math.min(amount, fort.hp)
  fort.hp -= amount
  fort.hurtAt = game.time
  source.damage += amount
  if (weapon === 'fpv' && amount > 0) game.events.push({type: 'fortHit', team, source, weapon, amount})
  if (!fort.hp) {
    // With points to hold the team fights on, only nobody returns any more.
    if (!game.front) game.winner = source.team
    if (game.replay) game.replay.destroyed = team
    game.events.push({type: 'destroy', team, source, point: fort.pos})
  }
}

// A drone that is shot down falls apart in the air and harms nobody.
function hurtDrone(game, source, owner, amount, weapon) {
  const f = owner.flight
  f.hp = (f.hp ?? droneHealth) - amount
  if (f.hp > 0) {
    if (owner === game.player) game.notice = 'По дрону попали'
    return
  }
  if (owner === game.player) game.notice = 'Ваш дрон сбит'
  game.events.push({type: 'downed', source, owner, weapon, point: f.pos.clone()})
  cancelFlight(game, owner)
}

export function reload(game, actor) {
  const gun = guns[actor.weapon]
  if (!canAct(game, actor) || actor.reloadAt || actor.ammo[actor.weapon] === gun.size) return
  actor.reloadAt = game.time + gun.reload
  actor.reloadFor = gun.reload
  game.events.push({type: 'reload', actor, seconds: gun.reload, empty: !actor.ammo[actor.weapon]})
}

export function fire(game, actor, target, aimed = false) {
  if (!canAct(game, actor) || actor.reloadAt || actor.fireAt > game.time || actor.sprint) return
  const gun = guns[actor.weapon]
  if (!actor.ammo[actor.weapon]) return reload(game, actor)
  actor.shieldUntil = 0
  actor.shotAt = game.time
  // A bot bends after his aim, uphill and down, and his head goes with it.
  if (actor !== game.player) actor.pitch = Math.atan2(target.y - actor.pos.y - 1.37, distance(actor.pos, target))
  actor.fireAt = game.time + gun.interval
  actor.ammo[actor.weapon]--
  const from = actor.pos.clone().add(vec(0, actor.act?.slide ? 0.75 : actor.crouch ? 0.98 : 1.37, 0))
  const spread = actor === game.player ? scatter(actor.weapon, {...actor, aimed}, aiming[actor.weapon]) : actor.spread
  const {climb, most} = aiming[actor.weapon]
  actor.bloom = Math.min(most, actor.bloom + climb)
  const hit = shot(attackSurfaces(game, actor), from, target, targets(game, actor), spread, game.random)
  const drone = hit.victim?.drone ? hit.victim.owner : null
  if (drone) hit.victim = null
  const flown = from.distanceTo(hit.point)
  const damage = drone ? wound(gun, gun.damage, flown) : hit.victim && game.time >= hit.victim.shieldUntil ? wound(gun, gun.damage * (hit.part === 'head' ? headshot : 1), flown) : 0
  game.events.push({type: 'shot', actor, from, aimed, target: target.clone(), damage, ...hit, drone})
  if (drone) hurtDrone(game, actor, drone, damage, actor.weapon)
  if (hit.victim) hurt(game, actor, hit.victim, damage, actor.weapon, hit.part)
  if (hit.base === 1 - actor.team) {
    damageFort(game, actor, hit.base, wound(gun, game.bases[hit.base].net ? gun.damage : gun.fort, flown), actor.weapon)
  }
  if (!actor.ammo[actor.weapon]) reload(game, actor)
  return hit
}

export function explode(game, actor, point, kind) {
  const fpv = kind === 'fpv'
  const radius = fpv ? 5.6 : 4.7
  const power = fpv ? 210 : 160
  const blast = {type: 'blast', actor, point, kind}
  game.events.push(blast)
  for (const victim of enemies(game, actor)) {
    const center = bodyPoint(victim)
    const d = center.distanceTo(point)
    if (d >= radius || game.nav.blocked(point, center)) continue
    const alive = victim.hp > 0
    hurt(game, actor, victim, Math.round(power * Math.min(1, (radius - d) / (radius * 0.78))), kind, undefined, blast)
    // the model throws the body away from here
    if (alive && !victim.hp) victim.blown = {x: point.x, z: point.z}
  }
  const fort = game.bases[1 - actor.team]
  const wall = attackSurfaces(game, actor).firstHit(point, fort.pos)
  if (wall?.base === fort.team && wall.t * point.distanceTo(fort.pos) < radius * 0.7) {
    damageFort(game, actor, fort.team, fortBlast[kind], kind)
  }
}

export function heal(game, actor) {
  if (!canAct(game, actor) || actor.role !== 'fox' || actor.healAt > game.time) return false
  let healed = false
  for (const ally of game.units) {
    if (!ally.hp || ally.team !== actor.team || distance(actor.pos, ally.pos) > healRadius) continue
    if (ally.hp === roles[ally.role].health || game.nav.blocked(bodyPoint(actor), bodyPoint(ally))) continue
    ally.hp = Math.min(roles[ally.role].health, ally.hp + healing)
    ally.healedAt = game.time
    healed = true
  }
  if (healed) {
    actor.healAt = game.time + healCooldown
    game.events.push({type: 'heal', actor})
  } else if (actor === game.player) game.notice = 'Рядом нет раненых'
  return healed
}

export function placeMine(game, actor) {
  if (!canAct(game, actor) || actor.role !== 'heavy' || !actor.mines || game.time < actor.useAt) return
  const pos = actor.pos.clone().setY(actor.raised ? actor.floor : game.nav.ground(actor.pos.x, actor.pos.z))
  if (game.mines.some(m => distance(m.pos, pos) < 1.8)) return
  actor.mines--
  actor.useAt = game.time + 0.75
  game.mines.push({actor, pos, armed: game.time + 1, expires: game.time + 75})
  if (actor === game.player) game.notice = 'Мина установлена'
}

export function throwGrenade(game, actor, point) {
  if (!canAct(game, actor) || !actor.grenades || game.time < actor.useAt) return
  actor.grenades--
  actor.useAt = game.time + 1.2
  // The arm swings first, then the grenade leaves the hand.
  actor.look = bearing(actor.pos, point)
  actor.lookUntil = game.time + throwTime + 0.3
  const release = game.time + throwTime
  const flight = arc(throwPoint(actor), point, game.nav).time
  game.grenades.push({actor, pos: throwPoint(actor), goal: point.clone(), velocity: null, release, fuse: release + flight + 0.5})
  game.events.push({type: 'throw', actor, seconds: throwTime})
}

const throwTime = 0.42
const gravity = 9.8
export function throwPoint(actor) {
  return actor.pos.clone().add(vec(0, actor.crouch ? 1.3 : 1.8, 0)).addScaledVector(forward(actor.yaw), 0.2)
}

// The arc that ends at the chosen spot, no further than 17 m.
export function arc(from, goal, nav) {
  const flat = vec(goal.x - from.x, 0, goal.z - from.z).clampLength(0, 17)
  const time = Math.max(0.55, Math.min(1.1, flat.length() / 15))
  const level = nav.ground(from.x + flat.x, from.z + flat.z) + 0.12
  const velocity = flat.divideScalar(time)
  velocity.y = (level - from.y) / time + gravity * time / 2
  return {velocity, time, gravity}
}

export function updateExplosives(game, dt) {
  game.mines = game.mines.filter(m => {
    if (game.time >= m.expires) return false
    if (game.time < m.armed || !enemies(game, m.actor).some(u => distance(u.pos, m.pos) < 1.75)) return true
    explode(game, m.actor, m.pos.clone().add(vec(0, 0.3, 0)), 'mine')
    return false
  })
  game.grenades = game.grenades.filter(g => {
    if (!g.velocity) {
      g.pos.copy(throwPoint(g.actor))
      if (game.time < g.release) return true
      // A thrower who falls drops the grenade at his feet.
      g.velocity = g.actor.hp ? arc(g.pos, g.goal, game.nav).velocity : vec()
    }
    g.velocity.y -= gravity * dt
    const next = g.pos.clone().addScaledVector(g.velocity, dt)
    if (game.nav.blocked(g.pos, next, 0.07, true)) {
      // off a wall, or down onto a roof
      const flat = next.clone().setY(g.pos.y)
      if (game.nav.blocked(g.pos, flat, 0.07, true)) {
        g.velocity.x *= -0.3
        g.velocity.z *= -0.3
      } else g.velocity.set(g.velocity.x * 0.12, Math.abs(g.velocity.y) * 0.35, g.velocity.z * 0.12)
    } else g.pos.copy(next)
    const level = game.nav.ground(g.pos.x, g.pos.z) + 0.12
    if (g.pos.y < level) {
      g.pos.y = level
      g.velocity.set(g.velocity.x * 0.12, Math.abs(g.velocity.y) * 0.35, g.velocity.z * 0.12)
    }
    if (game.time < g.fuse) return true
    explode(game, g.actor, g.pos, 'grenade')
    return false
  })
}
