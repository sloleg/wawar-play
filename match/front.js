import {distance, matchTime, vec} from './rules.js'

// The Rubezh mode: three points in a line from the south to the north. Holding most of them
// slowly fills the superiority of a team. A team whose stronghold is destroyed fights on without
// respawning: it can still win by the points and loses with its last soldier.
export const front = {
  // Seconds one soldier needs to take a point, and two or more.
  alone: 10, together: 5,
  // Minutes to full superiority with two points and with all three.
  majority: 10, all: 5
}
export const modes = {
  front: {title: 'Рубеж', brief: 'Удерживайте большинство точек. Разрушьте опорник врага, и его бойцы перестанут возрождаться.'},
  storm: {title: 'Штурм', brief: 'Сбейте сетку автоматом или гранатой и разрушьте северный опорник.'}
}
// The value of game.winner after a draw. null means that the battle goes on.
export const draw = -1

export function createFront({radius, list}, ground) {
  return {
    radius, score: [0, 0],
    points: list.map(({x, z}, i) => ({
      name: 'ABC'[i], pos: vec(x, ground(x, z), z), owner: [0, null, 1][i],
      // How much of the point is taken, from 0 to 1, and by which team.
      taken: 0, by: null, contested: false
    }))
  }
}

// The only point a team may take now: the first one from its side that it does not own.
export function objective({points}, team) {
  return (team ? [...points].reverse() : points).find(p => p.owner !== team)
}
// The last point a team holds before the enemy.
export function border({points}, team) {
  return (team ? points : [...points].reverse()).find(p => p.owner === team)
}
export const inside = (front, point, unit) => distance(point.pos, unit.pos) <= front.radius
export const held = (front, team) => front.points.filter(p => p.owner === team).length

// Whether the fallen of a team still come back.
export const returns = (game, team) => !game.front || game.bases[team].hp > 0
export const alive = (game, team) => game.units.filter(u => u.team === team && u.hp).length

function capture(game, dt) {
  const {points} = game.front, full = []
  for (const point of points) {
    // A pilot counts where the body stands, the drone does not.
    const count = [0, 1].map(team => game.units.filter(u => u.hp && u.team === team && inside(game.front, point, u)).length)
    const open = team => objective(game.front, team) === point
    point.contested = !!(count[0] && count[1]) && (open(0) || open(1))
    // A point cut off from the front line loses what was begun, even with soldiers in it.
    if (point.by !== null && !open(point.by)) {
      point.taken = 0
      point.by = null
    }
    if (point.contested) continue
    const team = count[0] ? 0 : count[1] ? 1 : null
    const step = dt / (count[team] > 1 ? front.together : front.alone)
    if (team !== null && open(team) && (point.by === null || point.by === team)) {
      point.by = team
      point.taken += step
      if (point.taken >= 1 - 1e-9) full.push(point)
    } else if (point.by !== null) {
      point.taken -= step
      if (point.taken <= 1e-9) {
        point.taken = 0
        point.by = null
      }
    }
  }
  // Both teams may finish at the same moment. Only one push holds, or the line would tear.
  const point = full.length > 1 ? full[Math.floor(game.random() * full.length)] : full[0]
  if (!point) return
  point.owner = point.by
  for (const p of full) {
    p.taken = 0
    p.by = null
  }
  game.events.push({type: 'point', point, team: point.owner})
}

export function updateFront(game, dt) {
  capture(game, dt)
  const {score} = game.front
  for (const team of [0, 1]) {
    const n = held(game.front, team)
    if (n < 2) continue
    score[team] = Math.min(100, score[team] + 100 * dt / 60 / (n > 2 ? front.all : front.majority))
    if (score[team] > 100 - 1e-6) {
      score[team] = 100
      game.winner = team
      return
    }
  }
  const out = [0, 1].filter(team => !returns(game, team) && !alive(game, team))
  if (out.length === 1) {
    game.winner = 1 - out[0]
    return
  }
  // With nobody left on either side the rules of the last minute decide.
  if (game.time < matchTime && !out.length) return
  const [a, b] = game.bases
  const lead = [score[0] - score[1], a.hp / a.full - b.hp / b.full].find(d => Math.abs(d) > 1e-6)
  game.winner = lead ? lead > 0 ? 0 : 1 : draw
}

// Where a bot goes in this mode, or null for the enemy stronghold.
// A heavy goes round to open the net, the pilot guards the own point and flies from it, the rest take points.
export function errand(game, bot) {
  const {radius} = game.front, goal = objective(game.front, bot.team), own = border(game.front, bot.team)
  const squad = game.units.filter(u => u.team === bot.team && u !== game.player)
  const raiders = [squad.find(u => u.role === 'heavy'), ...squad.filter(u => u.role === 'assault').slice(2)]
  // With a stronghold gone the points decide, and every rifle is needed there.
  const last = !returns(game, 0) || !returns(game, 1)
  if (raiders.includes(bot) && !last) return null
  const alarm = own && (own.by !== null || own.contested)
  const point = bot.role === 'pilot' ? own ?? goal
    : alarm && (!goal || distance(bot.pos, own.pos) < distance(bot.pos, goal.pos)) ? own : goal ?? (last ? own : null)
  if (!point) return null
  // Everyone has a place of his own in the zone and changes it from time to time.
  const a = bot.id * 2.4 + Math.floor(game.time / 9 + bot.id * 0.3) * 1.3
  return vec(point.pos.x + Math.cos(a) * radius * 0.5, 0, point.pos.z + Math.sin(a) * radius * 0.5)
}
