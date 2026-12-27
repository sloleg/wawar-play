import {bodyPoint} from '../aim.js'
import {bearing, distance, enemies, pace, targets, vec} from './rules.js'
import {fire, heal, placeMine, throwGrenade} from './combat.js'
import {launch, updateFlight} from './flight.js'
import {border, errand, returns} from './front.js'
import {nest} from './landing.js'

// Bots only plan from visible contacts and the last place they saw an enemy.
function perceive(game, bot) {
  const eye = bodyPoint(bot)
  let best = null, score = Infinity
  for (const other of enemies(game, bot)) {
    const d = distance(bot.pos, other.pos)
    const quiet = other.crouch && game.time - other.shotAt > 2.4
    if (d > (quiet ? 10 : 24) || game.nav.blocked(eye, bodyPoint(other))) continue
    const priority = d - (other === bot.attacker ? 3 : 0) - (other === bot.target ? 2 : 0)
    if (priority < score) {
      score = priority
      best = other
    }
    other.spottedUntil = game.time + 1.3
    other.spottedAt = other.pos.clone()
  }
  if (best) {
    bot.memory = {pos: best.pos.clone(), until: game.time + 3.3}
    if (best !== bot.target) bot.burstAt = game.time + 0.42 + game.random() * 0.4
  }
  bot.target = best
  // With nobody on the ground to fight he shoots at a drone that comes near.
  const up = best ? null : targets(game, bot).filter(t => t.drone && eye.distanceTo(t.pos) < 20 && !game.nav.blocked(eye, t.pos))
    .sort((a, b) => eye.distanceTo(a.pos) - eye.distanceTo(b.pos))[0]?.owner ?? null
  if (up && up !== bot.sky) bot.burstAt = game.time + 0.9 + game.random() * 0.4
  bot.sky = up
}

function route(game, bot, destination) {
  bot.route = game.nav.path(bot.pos.x, bot.pos.z, destination.x, destination.z)
}

function cover(game, bot, enemy) {
  const threat = bodyPoint(enemy)
  let best = null, score = Infinity
  for (const b of game.barriers) {
    if (b.h < 1 || b.w < 1 || distance(b, bot.pos) > 8) continue
    const away = vec(b.x - threat.x, 0, b.z - threat.z).normalize()
    const p = vec(b.x, 0, b.z).addScaledVector(away, Math.min(b.d, b.w) * 0.5 + 0.8)
    p.y = game.nav.ground(p.x, p.z) + 0.86
    const d = distance(p, bot.pos)
    if (d < score && !game.nav.solid(p.x, p.z) && game.nav.blocked(threat, p)) {
      best = p
      score = d
    }
  }
  return best
}

// On a map with lanes: the next point of this bot's lane, counted from its base.
// Heavies and riflemen take different lanes and change them after each death.
function advanceAlong(game, bot) {
  const lane = game.lanes[(bot.deaths + (bot.role === 'heavy' ? 0 : 1)) % game.lanes.length]
  const points = bot.team ? [...lane].reverse() : lane
  let closest = 0
  for (const [i, p] of points.entries()) if (distance(p, bot.pos) < distance(points[closest], bot.pos)) closest = i
  return points[Math.min(points.length - 1, closest + 1)]
}

// A pilot flies from another place every time and does not wait at one for long.
function hide(game, bot) {
  if (!bot.nest || game.time > bot.nestUntil) {
    bot.nest = nest(game, bot)
    bot.nestAt = game.time
    bot.nestUntil = game.time + (bot.nest ? 35 + game.random() * 25 : 4)
  }
  return bot.nest
}

function plan(game, bot) {
  const foe = bot.target, home = game.bases[bot.team], goal = game.bases[1 - bot.team]
  const side = bot.team ? -1 : 1
  const allies = game.units.filter(u => u !== bot && u.hp && u.team === bot.team)
  const escort = allies.filter(u => !u.flight && !u.launchAt)
    .sort((a,b) => distance(a.pos, goal.pos) - distance(b.pos, goal.pos))[0]
  bot.crouch = false
  bot.stance = 'advance'
  if (bot.role === 'fox') {
    const patients = [...allies, bot].filter(u => u.hp < 65 && distance(u.pos, bot.pos) < 14)
    if (patients.length && bot.healAt <= game.time) {
      if (!heal(game, bot)) return route(game, bot, patients[0].pos)
    }
  }
  const d = distance(bot.pos, goal.pos)
  const canBreach = bot.weapon === 'rifle' || bot.grenades > 0
  const siege = goal.net ? canBreach : !foe || bot.armor > 0
  if (d < 13 && goal.hp && siege && game.nav.firstHit(bodyPoint(bot), goal.pos)?.base === goal.team) {
    bot.stance = 'siege'
    bot.route = []
    if (bot.grenades) throwGrenade(game, bot, goal.pos)
    return
  }
  if (foe) {
    const d = distance(bot.pos, foe.pos)
    if (d >= 4 && d < 17 && bot.grenades) {
      const group = enemies(game, bot).filter(u => distance(u.pos, foe.pos) < 4)
      if (group.length > 1 || bot.role === 'heavy' && d < 10) throwGrenade(game, bot, foe.pos)
    }
    if ((bot.hp < 45 && !bot.armor || bot.reloadAt) && game.time > bot.coverAt) {
      const p = cover(game, bot, foe)
      if (p) {
        bot.coverAt = game.time + 5
        bot.stance = 'cover'
        bot.crouch = true
        return route(game, bot, p)
      }
    }
    // Move between bursts, close with a pistol, avoid stacking on one path.
    bot.stance = 'engage'
    bot.flank *= -1
    const target = bot.pos.clone().lerp(foe.pos, d > (bot.role === 'assault' ? 14 : 9) ? 0.24 : 0)
    target.x += bot.flank * (1.3 + game.random())
    return route(game, bot, target)
  }
  if (bot.memory?.until > game.time) return route(game, bot, bot.memory.pos)
  // A long way home: whoever is nearer to their own fort goes back to save it.
  // With points to hold only the nearest one leaves the line.
  const away = distance(bot.pos, home.pos)
  const free = game.front ? !allies.some(u => u !== game.player && !u.flight && !u.launchAt && distance(u.pos, home.pos) < away) : game.lanes
  if (free && home.hp && game.time - home.hurtAt < 8 && away < Math.min(d, 95)) {
    bot.stance = 'defend'
    return route(game, bot, home.pos)
  }
  const progress = distance(bot.pos, home.pos)
  // With a stronghold gone the points need every rifle, and a point under attack needs its pilot too.
  const own = game.front && border(game.front, bot.team), last = game.front && !(returns(game, 0) && returns(game, 1))
  const lair = bot.role === 'pilot' && !last && !(own && (own.by !== null || own.contested)) ? hide(game, bot) : null
  const settled = !lair || distance(bot.pos, lair) < 2.5 || game.time > bot.nestAt + 25
  if (bot.role === 'pilot' && progress > 18 && settled && bot.droneAt <= game.time) {
    // Committed flight plan to a fixed point. No tracking of moving targets.
    const contact = enemies(game, bot).find(u => u.spottedUntil > game.time)
    const target = !goal.net && goal.hp ? goal.pos : contact?.spottedAt
    if (target) {
      launch(game, bot, bearing(bot.pos, target), target.clone())
      bot.nest = null
      return
    }
  }
  if (bot.role === 'heavy' && progress > 32 && progress < (game.lanes ? 170 : 57) && game.time > bot.mineAt) {
    placeMine(game, bot)
    bot.mineAt = game.time + 6
  }
  if (lair) return distance(bot.pos, lair) < 1 ? void (bot.route = []) : route(game, bot, lair)
  const post = game.front && errand(game, bot)
  if (post) return route(game, bot, post)
  if ((bot.role === 'fox' || bot.role === 'pilot') && escort && d > 17) {
    const offset = bot.role === 'pilot' ? 6 : 3
    if (game.lanes) {
      // Follow a few steps behind whoever leads, but never turn back for them
      const lead = distance(escort.pos, goal.pos) < d
      if (lead && distance(escort.pos, bot.pos) < 26) {
        const back = home.pos.clone().sub(escort.pos).setY(0).normalize()
        return route(game, bot, escort.pos.clone().addScaledVector(back, offset))
      }
      return route(game, bot, d > 28 ? advanceAlong(game, bot) : goal.pos)
    }
    if (Math.abs(escort.pos.z - bot.pos.z) < 16) {
      const dest = escort.pos.clone().add(vec(side * 1.8, 0, side * offset))
      if (distance(dest, bot.pos) > 1.7 && (dest.z - bot.pos.z) * side < 0) return route(game, bot, dest)
    }
  }
  if (game.lanes) return route(game, bot, d > 28 ? advanceAlong(game, bot) : goal.pos)
  // Opposite flanks for the two heavy units. Return to the road near the objective.
  // A map with flanks: some go round by the yards, another way after each death.
  const flank = game.flanks?.[(bot.id + bot.deaths) % game.flanks.length]
  const lane = flank ?? side * (bot.role === 'heavy' ? -9 : bot.role === 'assault' ? 3 : 0)
  route(game, bot, d > 28 && (bot.pos.z - goal.pos.z) * side > 16 ? vec(lane, 0, bot.pos.z - side * 16) : goal.pos)
}

function pilot(game, bot, dt) {
  const f = bot.flight
  const controls = {}
  if (f) {
    const d = distance(f.pos, bot.destination)
    const low = game.nav.ground(bot.destination.x, bot.destination.z)
    if (d < 1.3 && f.pos.y - low < 2.8) controls.detonate = true
    else if (f.pos.y < game.cruise && d > 18) controls.up = 1
    else {
      f.pitch = d < 18 ? Math.atan2(f.pos.y - bot.destination.y, d) : 0
      controls.forward = 1
    }
  }
  updateFlight(game, bot, controls, dt)
}

export function updateBot(game, bot, dt, move) {
  if (bot.flight || bot.launchAt) return pilot(game, bot, dt)
  if (game.time >= bot.scanAt) {
    const old = bot.target
    perceive(game, bot)
    bot.scanAt = game.time + 0.18 + game.random() * 0.09
    if (game.time >= bot.planAt || old !== bot.target) {
      plan(game, bot)
      bot.planAt = game.time + 1.1 + game.random() * 0.65
    }
  }
  if (bot.launchAt) return
  // Two friends on one spot part: the later one on the list steps aside.
  const crowd = game.units.find(u => u.id < bot.id && u.team === bot.team && u.hp && distance(u.pos, bot.pos) < 0.7)
  if (crowd) {
    const away = bot.pos.clone().sub(crowd.pos).setY(0)
    if (away.lengthSq() < 0.0001) away.set(Math.sin(bot.id), 0, Math.cos(bot.id))
    away.setLength(1.2 * dt)
    const to = game.nav.slide(bot.pos.x, bot.pos.z, away.x, away.z)
    bot.pos.set(to.x, game.nav.ground(to.x, to.z), to.z)
  }
  const foe = bot.target
  const siege = bot.stance === 'siege'
  const sky = !siege && !foe?.hp && bot.sky?.flight?.pos
  const aim = siege ? game.bases[1 - bot.team].pos : foe?.hp ? bodyPoint(foe) : sky || null
  if (bot.route.length) {
    const p = bot.route[0]
    const dir = vec(p.x - bot.pos.x, 0, p.z - bot.pos.z)
    // Run between fights when there is a lot of ground to cover
    bot.sprint = !!game.lanes && !aim && !bot.crouch && bot.role !== 'heavy' && !(bot.memory?.until > game.time) && distance(p, bot.pos) > 1
    const step = Math.min(dir.length(), (bot.crouch ? 1.65 : aim && !sky ? 2 : pace(bot.role, bot.sprint)) * dt)
    move(game, bot, dir.normalize(), step, dt)
    if (distance(p, bot.pos) < 0.12) bot.route.shift()
  } else {
    bot.speed = 0
    bot.sprint = false
  }
  bot.look = aim ? bearing(bot.pos, aim) : null
  if (!aim) return
  if (siege && game.bases[1-bot.team].net && bot.weapon !== 'rifle') return
  if (game.time < bot.useAt || game.time < bot.burstAt || bot.reloadAt || game.time < bot.fireAt) return
  if (!siege && game.nav.blocked(bodyPoint(bot), aim)) return
  // A small thing in flight is harder to hit.
  bot.spread = sky ? 0.1 : siege ? 0.025 : 0.025 + (bot.speed ? 0.007 : 0)
  fire(game, bot, aim)
  if (--bot.burst <= 0) {
    bot.burst = bot.weapon === 'rifle' ? 3 : 2
    bot.burstAt = game.time + 0.7 + 0.64 * game.random()
  }
}
