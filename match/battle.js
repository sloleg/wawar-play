import {facing, startFall, startJump, turn, updateJump} from '../motion.js'
import {obstacleBox} from '../path3.js'
import {beginPass, beginSlide, stepPass, stepSlide} from '../vault.js'
import {roles, pace, recovery, matchTime, squad, teams, guns, forts, fortHealth, netHealth, netSize, bearing, distance, vec, forward} from './rules.js'
import {fire, heal, reload, placeMine, throwGrenade, updateExplosives} from './combat.js'
import {fly, launch, updateFlight} from './flight.js'
import {updateBot} from './ai.js'
import {createFront, returns, updateFront} from './front.js'

// While the player waits to return, another role may be chosen for the next life.
export function chooseRole(game, role) {
  if (!game.spectator || game.winner !== null || !Object.hasOwn(roles, role)) return
  game.player.nextRole = role
}

function spawn(game, unit) {
  unit.role = unit.nextRole ?? unit.role
  unit.nextRole = null
  // Land at the forward point unless the enemy already holds it
  const near = unit.forward && !game.units.some(u => u.team !== unit.team && u.hp && distance(u.pos, unit.forward) < 25)
  const pos = (near ? unit.forward : unit.spawn).clone()
  const {turn} = game.bases[unit.team]
  const kit = roles[unit.role]
  Object.assign(unit, {
    pos, floor: pos.y, yaw: turn, speed: 0, drive: vec(), heading: turn,
    look: null, lookUntil: 0, pitch: 0, bloom: 0, leap: null, jt: 0, act: null, overUntil: 0, airborne: false, raised: false, held: false, steady: false, zoned: true, pendingShot: null,
    hp: kit.health, armor: kit.armor, weapon: kit.items[0],
    ammo: {rifle: guns.rifle.size, pistol: guns.pistol.size}, reloadAt: 0,
    mines: 2, grenades: kit.grenades ?? 0, useAt: 0, fireAt: 0, shieldUntil: game.time + 2.5,
    throwing: false, aimed: false, crouch: false, sprint: false, flight: null, launchAt: null, returnAt: 0,
    target: null, memory: null, attacker: null, stance: 'advance', route: [],
    runAt: 0, shotAt: -10, hurtAt: -10, healedAt: -10, spottedUntil: 0,
    scanAt: game.time, planAt: 0, burstAt: 0, burst: 2, coverAt: 0, mineAt: 0, flank: unit.id % 2 ? 1 : -1
  })
  if (unit === game.player) game.spectator = null
  game.events.push({type: 'spawn', actor: unit})
}

// mode 'front' adds the points of the map, without it the battle is a plain storm.
export function createBattle(world, role, random = Math.random, mode = 'storm') {
  const full = world.fortHealth ?? fortHealth
  const bases = (world.forts ?? forts).map(b => ({
    team: b.base, turn: b.turn, pos: vec(b.x, 1.5 + (b.y ?? 0), b.z), hp: full, full, hurtAt: -10,
    net: netHealth, cover: obstacleBox({...b, ...netSize, a: b.turn})
  }))
  const game = {
    bases, nav: world.nav, barriers: world.barriers, random, units: [], time: 0, winner: null,
    grenades: [], mines: [], events: [], replay: null, spectator: null,
    mode, front: mode === 'front' ? createFront(world.points, world.nav.ground) : null,
    north: world.flip ? Math.PI : 0, lanes: world.lanes, flanks: world.flanks, cruise: world.cruise ?? 8
  }
  const start = world.start ?? {x: 0, z: 31}
  for (const [team, base] of bases.entries()) {
    // In front of the fort, spread along its long side
    const front = forward(base.turn)
    const middle = ((world.squad ?? squad).length - 1) / 2
    const side = forward(base.turn - Math.PI / 2).multiplyScalar(team ? -1 : 1)
    for (const [i, key] of (world.squad ?? squad).entries()) {
      const {x, z} = base.pos.clone().addScaledVector(side, [1.4, -1.5, -3.4, 3.4, 5.3, -5.3, 0][i]).addScaledVector(front, [6.5, 5.6, 5.6, 5.6, 6.5, 6.5, 8][i])
      const point = game.nav.path(start.x, start.z, x, z).at(-1) || {x, z}
      const actor = {
        id: game.units.length, team, role: key, name: teams[team].names[i],
        spawn: vec(point.x, world.nav.ground(point.x, point.z), point.z), kills: 0, deaths: 0, damage: 0, healAt: 0, droneAt: 0
      }
      if (world.rally) {
        const {x: X, z: Z} = world.rally[team]
        const dx = side.x * (i - middle) * 1.7, dz = side.z * (i - middle) * 1.7
        const spot = game.nav.path(X, Z, X + dx, Z + dz).at(-1) || {x: X, z: Z}
        actor.forward = vec(spot.x, world.nav.ground(spot.x, spot.z), spot.z)
      }
      if (!team && role === key) game.player ??= actor
      game.units.push(actor)
      spawn(game, actor)
    }
  }
  return game
}

// How much higher than the feet a box may end: in the air the legs are drawn up,
// on top of one box the next may be a small step up.
const airReach = 0.32, stepReach = 0.18
// Who already stands on a box keeps his footing a little past its edge, so he does not slip on and off.
const keepReach = 0.28

function move(game, actor, direction, length, dt) {
  const p = actor.pos
  // Only the player jumps. Bots keep to the walk graph, which goes around every box.
  const jumper = actor === game.player
  const lift = jumper ? p.y + (actor.airborne ? airReach : actor.raised ? stepReach : -1) : null
  const to = game.nav.slide(p.x, p.z, direction.x * length, direction.z * length, lift)
  actor.speed = Math.hypot(p.x - to.x, p.z - to.z) / dt
  if (actor.speed > 0.01) actor.heading = bearing(p, to)
  const ground = game.nav.ground(to.x, to.z)
  const floor = jumper ? game.nav.support(to.x, to.z, lift, (actor.airborne ? actor.held : actor.raised) ? keepReach : 0.15) : ground
  // A jump from the very edge comes back to it, a step off the edge does not.
  if (!actor.airborne) actor.held = actor.raised
  if (actor.raised && !actor.airborne && floor < p.y - 0.3) {
    startFall(actor)
    actor.held = false
  }
  actor.floor = floor
  actor.raised = floor > ground + 0.02
  // Below the ground only for a moment, on a rising slope. A box top is reached by updateJump.
  p.set(to.x, actor.airborne ? Math.max(p.y, ground) : floor, to.z)
}

// Every crossing begins at this distance and goes at one tempo; asked for earlier, it waits for its place.
const reachOver = 1.35

// Space: over what stands ahead or up on it. Only without anything there it is a jump.
function crossing(game, player, input) {
  if (player.leap || player.airborne || player.crouch) return false
  const course = player.speed > 1 ? player.heading : player.yaw, ob = game.nav.obstacle?.(player.pos, course, player.speed)
  if (!ob) player.overUntil = 0
  else if (ob.d > reachOver) player.overUntil ||= game.time + 0.6
  else {
    player.act = Object.assign(beginPass(ob, player.pos), {speed: player.speed})
    player.overUntil = 0
  }
  return !!ob
}

// On the way over an obstacle or in a slide both hands and the course are taken.
function acting(game, player, dt) {
  const act = player.act, p = player.pos, {x, z} = p
  Object.assign(player, {look: null, lookUntil: 0, pendingShot: null, throwing: false, aimed: false, reloadAt: 0, pitch: 0})
  let done
  if (act.slide) {
    const way = stepSlide(act, dt)
    if (way) move(game, player, forward(act.yaw), way, dt)
    done = way === null || player.airborne || player.speed < 1.2
    player.crouch = !done
  } else {
    done = stepPass(act, dt, p)
    player.speed = Math.hypot(p.x - x, p.z - z) / dt
    player.heading = act.yaw
    player.floor = p.y
    if (done) {
      player.floor = p.y = game.nav.support(p.x, p.z, p.y + 0.18, 0.28)
      player.raised = p.y > game.nav.ground(p.x, p.z) + 0.02
      player.speed = act.up ? 1 : Math.max(3, act.speed)
    }
  }
  if (!done) return
  player.drive = forward(act.yaw).multiplyScalar(player.speed)
  player.act = null
}

function control(game, player, input, dt) {
  if (player.flight || player.launchAt) return updateFlight(game, player, input, dt)
  if (player.act) return acting(game, player, dt)
  const {yaw = 0, aimed, item} = input
  if (item || aimed || input.cancel || input.reload) player.pendingShot = null
  const target = input.fire ? input.target : player.pendingShot
  player.pendingShot = null
  player.aimed = !!aimed
  if (item && roles[player.role].items.includes(item)) {
    if (guns[item]) player.throwing = false
    if (guns[item] && player.weapon !== item) {
      player.weapon = item
      player.reloadAt = 0
    }
    if (item === 'fpv' && player.droneAt <= game.time && !player.leap) return launch(game, player, yaw)
    if (item === 'aid') heal(game, player)
    if (item === 'mine') placeMine(game, player)
    if (item === 'grenade' && player.grenades) player.throwing = !player.throwing
  }
  if (input.cancel) player.throwing = false
  if (input.reload) reload(game, player)
  const dir = forward(yaw).multiplyScalar(input.forward || 0)
    .addScaledVector(forward(yaw - Math.PI / 2), input.side || 0).clampLength(0, 1)
  if (input.jump && !player.crouch && !crossing(game, player, input)) startJump(player, player.speed, player.sprint)
  else if (player.overUntil) game.time < player.overUntil ? crossing(game, player, input) : player.overUntil = 0
  if (input.slide && player.sprint && !player.leap && player.speed > 4.6) player.act = Object.assign(beginSlide(), {yaw: player.heading, speed: player.speed})
  if (player.act) return acting(game, player, dt)
  // A shot breaks the run at once, and it goes on shortly after the trigger is released.
  if (target && !player.throwing && !player.reloadAt) player.runAt = game.time + 0.25
  player.sprint = !!(input.run && !aimed && game.time >= player.runAt && dir.lengthSq())
  player.crouch = !!input.crouch && !player.sprint
  const speed = pace(player.role, player.sprint) * (player.crouch ? 0.51 : aimed ? 0.6 : 1)
  // Legs need a moment to pick up speed and to stop, so the body has something to lean against.
  const drive = player.drive, want = dir.multiplyScalar(speed), change = want.clone().sub(drive)
  const braking = want.lengthSq() < drive.lengthSq() || want.dot(drive) < 0
  // In the air the player steers at once, or a hop onto a box would fail.
  drive.add(player.airborne ? change : change.clampLength(0, (braking ? 36 : 28) * dt))
  const wish = drive.length(), {x, z} = player.pos
  move(game, player, wish ? drive.clone().divideScalar(wish) : drive, wish * dt, dt)
  // A wall takes the speed away.
  if (player.speed < wish * 0.98) drive.set(player.pos.x - x, 0, player.pos.z - z).divideScalar(dt)
  // Keep the torso trained on the sight between shots. Feet still follow
  // the actual displacement, including strafing and sliding along a wall.
  if (player.sprint) player.lookUntil = 0
  player.pitch = aimed ? -(input.pitch ?? 0) : 0
  if (aimed) player.look = yaw
  else if (target && !player.sprint) player.look = bearing(player.pos, target)
  else if (game.time >= player.lookUntil) player.look = null
  if (!target || player.sprint) return
  if (player.throwing) {
    if (input.pressed) {
      throwGrenade(game, player, target)
      player.throwing = false
    }
    return
  }
  if (game.time < player.useAt || game.time < player.fireAt || player.reloadAt) return
  // Preserve a quick overhead click while turning, as in the mission.
  // Shoulder shots always use the reticle sampled at the instant of the click.
  if (!aimed && !facing(player.yaw, player.look)) player.pendingShot = target
  else if (fire(game, player, target, aimed)) player.lookUntil = game.time + 1.25
}

export function advance(game, input, dt) {
  if (game.replay) {
    game.replay.elapsed += dt
    if (input.cancel || game.replay.elapsed > game.replay.impactAt + 1.65) game.replay = null
    return
  }
  if (game.winner !== null) return
  game.time += dt
  if (game.spectator) {
    const camera = game.spectator
    camera.pos.copy(fly(camera, input, dt, input.run ? 17 : 10, game.nav.limit))
    const lowest = game.nav.ground(camera.pos.x, camera.pos.z) + 0.6
    if (camera.pos.y < lowest) camera.velocity.y = 0
    camera.pos.y = Math.max(lowest, camera.pos.y)
  }
  for (const actor of game.units) {
    updateJump(actor, dt)
    // Recoil settles once the burst is over.
    if (game.time > actor.fireAt + 0.04) actor.bloom *= Math.exp(-5 * dt)
    if (!actor.hp) {
      actor.act = null
      if (game.time >= actor.returnAt && returns(game, actor.team)) spawn(game, actor)
      continue
    }
    if (actor.reloadAt && actor.reloadAt <= game.time) {
      actor.ammo[actor.weapon] = guns[actor.weapon].size
      actor.reloadAt = 0
    }
    if (actor === game.player && game.time > actor.hurtAt + recovery.after) {
      actor.hp = Math.min(roles[actor.role].health, actor.hp + recovery.rate * dt)
    }
    if (actor === game.player) control(game, actor, input, dt)
    else updateBot(game, actor, dt, move)
    actor.steady = actor.look != null && !actor.sprint && !actor.flight && !actor.launchAt
    if (actor.look != null || actor.speed > 0) {
      actor.yaw = turn(actor.yaw, actor.look ?? actor.heading, dt, actor.steady)
    }
    if (game.winner !== null || game.replay) return
  }
  updateExplosives(game, dt)
  // In a storm a stronghold that fell in this step has already decided the battle.
  if (game.winner !== null) return
  if (game.front) updateFront(game, dt)
  else if (game.time >= matchTime) game.winner = leader(game)
}

// Time is up: the stronghold in better shape wins, then the whole net, then the kills.
// With everything equal the battle goes on until something changes.
export function leader(game) {
  const [a, b] = game.bases
  const kills = team => game.units.reduce((sum, u) => sum + (u.team === team ? u.kills : 0), 0)
  const lead = a.hp / a.full - b.hp / b.full || a.net - b.net || kills(0) - kills(1)
  return lead ? lead > 0 ? 0 : 1 : null
}
