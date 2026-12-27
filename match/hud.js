import {drawTransmission} from '../transmission.js'
import {instruments} from './instruments.js'
import {bodyPoint, crosshair, scatter} from '../aim.js'
import {makeReticle} from './reticle.js'
import {drawHearing} from './hearing.js'
import {border, objective} from './front.js'
import {aiming, attackSurfaces, guns, netHealth, roles, teams, clamp, distance, vec} from './rules.js'

const reticle = makeReticle()

// The edge of a zone on the ground, found once for every point.
const rims = new WeakMap()
function rim(game, point) {
  if (!rims.has(point)) rims.set(point, Array.from({length: 49}, (_, i) => {
    const a = i / 24 * Math.PI, x = point.pos.x + Math.cos(a) * game.front.radius, z = point.pos.z + Math.sin(a) * game.front.radius
    return vec(x, game.nav.ground(x, z) + 0.12, z)
  }))
  return rims.get(point)
}

// Only the point to take and the point to hold are marked, the map shows all three.
// `taken` lists the label of the stronghold: on the farm everything stands in one line.
function drawPoints(ctx, game, origin, project, w, top, bottom, taken) {
  for (const point of [objective(game.front, 0), border(game.front, 0)]) {
    if (!point) continue
    const color = teams[point.owner]?.color ?? '#f1e7d2', d = distance(origin, point.pos)
    if (d < 60) {
      ctx.beginPath()
      let last = null
      for (const p of rim(game, point)) {
        const q = project(p)
        if (q) last ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)
        last = q
      }
      ctx.strokeStyle = color + '90'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const label = d > game.front.radius && project(point.pos.clone().add(vec(0, 4, 0)))
    if (!label) continue
    const free = ([x, y]) => !taken.some(t => Math.abs(t.x - x) < t.w + 18 && Math.abs(t.y - y) < t.h + 26)
    const places = [[0, 0], [0, -56], [76, 0], [-76, 0], [0, 56], [0, 112]]
      .map(([dx, dy]) => [clamp(label.x + dx, 24, w - 24), clamp(label.y + dy, top, bottom)])
    const [x, y] = places.find(free) ?? places[0]
    taken.push({x, y, w: 18, h: 26})
    ctx.fillStyle = '#141312d6'
    ctx.fillRect(x - 13, y - 13, 26, 26)
    if (point.by !== null) {
      ctx.fillStyle = teams[point.by].color + '90'
      ctx.fillRect(x - 13, y + 13 - 26 * point.taken, 26, 26 * point.taken)
    }
    ctx.strokeStyle = point.contested ? '#eda330' : color
    ctx.strokeRect(x - 13, y - 13, 26, 26)
    ctx.fillStyle = color
    ctx.font = '700 16px Inter'
    ctx.fillText(point.name, x, y + 6)
    ctx.font = '700 11px Inter'
    ctx.fillText(point.contested ? 'Бой' : Math.round(d) + ' м', x, y + 27)
  }
  ctx.font = '700 12px Inter'
}

// Something between the weapon and the point under the crosshair: where the round will really go, in pixels from the crosshair.
function hidden(game, player, point, project, x, y) {
  const from = vec(player.pos.x, player.pos.y + (player.crouch ? 0.98 : 1.37), player.pos.z), wall = attackSurfaces(game, player).firstHit(from, point)
  const gap = wall ? (1 - wall.t) * from.distanceTo(point) : 0
  if (gap < 0.45) return null
  const q = project(from.lerp(point, wall.t))
  return q ? {x: q.x - x, y: q.y - y} : {x: 0, y: 0}
}

export function drawHUD(ctx, game, camera, input, hitTime, sight, killTime = -1, heard = [], headTime = -1, numbers = []) {
  if (game.replay || game.winner !== null) return
  const w = innerWidth, h = innerHeight
  const player = game.player
  const airborne = game.spectator || player.flight
  if (player.flight) drawTransmission(ctx, w, h, game.time, player.flight.signal)
  const origin = airborne?.pos ?? bodyPoint(player)
  function project(p) {
    const q = p.clone().project(camera)
    if (q.z < -1 || q.z > 1) return null
    return {x: (q.x + 1) * w / 2, y: (1 - q.y) * h / 2}
  }
  ctx.save()
  ctx.font = '700 12px Inter'
  ctx.textAlign = 'center'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 4
  const base = game.bases[1]
  const point = !player.flight && project(base.pos.clone().add(vec(0, 3.2, 0)))
  const labels = []
  if (point) {
    const x = clamp(point.x, 62, w - 62)
    const belowScore = w <= 720 || h <= 620 ? 93 : 119
    const y = clamp(point.y - 36, airborne ? 120 : belowScore, h - 126)
    labels.push({x, y: y - 10, w: 53, h: 26})
    ctx.fillStyle = '#141312d6'
    ctx.fillRect(x - 53, y - 34, 106, 40)
    ctx.fillStyle = teams[1].color
    ctx.fillText('СЕВЕР · ' + Math.round(distance(origin, base.pos)) + ' м', x, y - 18)
    // The net has to go first, so the label says whether it still stands.
    ctx.fillStyle = base.net || !base.hp ? '#f1e7d2' : '#eda330'
    ctx.font = '700 10px Inter'
    ctx.fillText(!base.hp ? 'РАЗРУШЕН' : base.net ? 'ПОД СЕТКОЙ' : 'СЕТКА СБИТА', x, y - 5)
    ctx.font = '700 12px Inter'
    if (base.net) {
      ctx.shadowBlur = 0
      ctx.fillStyle = '#ffffff30'
      ctx.fillRect(x - 45, y, 90, 3)
      ctx.fillStyle = '#f1e7d2'
      ctx.fillRect(x - 45, y, 90 * base.net / netHealth, 3)
      ctx.shadowBlur = 4
    }
    ctx.fillStyle = teams[1].color
    ctx.beginPath()
    ctx.moveTo(x - 5, y + 9)
    ctx.lineTo(x + 5, y + 9)
    ctx.lineTo(x, y + 15)
    ctx.fill()
  }
  if (game.front && !player.flight) drawPoints(ctx, game, origin, project, w, w <= 720 || h <= 620 ? 110 : 136, h - 150, labels)
  // The nearest soldier keeps the name, one that would cover it goes without.
  const named = []
  for (const actor of [...game.units].sort((a, b) => distance(origin, a.pos) - distance(origin, b.pos))) {
    if (!actor.hp || (actor === player && !airborne)) continue
    const d = distance(origin, actor.pos)
    if (actor.team && (d > (actor.crouch ? 12 : 32) || game.nav.blocked(origin, bodyPoint(actor)))) continue
    const label = project(actor.pos.clone().add(vec(0, actor.crouch ? 1.55 : 2.08, 0)))
    if (!label || d > 45) continue
    const {x,y} = label
    ctx.fillStyle = teams[actor.team].color
    if ((d < 21 || !actor.team) && !named.some(n => Math.abs(n.x - x) < 52 && Math.abs(n.y - y) < 20)) {
      named.push({x, y})
      ctx.fillText(actor.name, x, y - 7)
    }
    ctx.fillStyle = '#141312'
    ctx.fillRect(x - 12, y - 3, 24, 5)
    ctx.fillStyle = teams[actor.team].color
    ctx.fillRect(x - 11, y - 2, 22 * actor.hp / roles[actor.role].health, 3)
    if (game.time - actor.healedAt < 1.2) {
      ctx.fillStyle = '#a4ff98'
      ctx.fillText('+', x, y - 22)
    }
  }
  const elapsed = game.time - player.hurtAt
  if (elapsed < 0.6 && player.hp) {
    const fog = ctx.createRadialGradient(w / 2, h / 2, h / 4, w / 2, h / 2, Math.max(h,w) / 1.6)
    fog.addColorStop(0, 'transparent')
    fog.addColorStop(1, 'rgba(255,45,20,' + (0.6 - elapsed) + ')')
    ctx.fillStyle = fog
    ctx.fillRect(0, 0, w, h)
  }
  if (player.flight) instruments(ctx, w, h, player.flight, game.north, base)
  else if (!game.spectator) {
    if (player.hp) drawHearing(ctx, w, h, heard)
    const {x,y} = input.pixel()
    // What a round took from the enemy rises over the place it hit.
    for (const {at, pos, value, head, side} of numbers) {
      const age = game.time - at, p = age >= 0 && project(pos)
      if (!p) continue
      ctx.globalAlpha = clamp((0.75 - age) * 4, 0, 1)
      ctx.fillStyle = head ? '#ffc93c' : '#fff'
      ctx.font = `800 ${Math.round((head ? 21 : 17) * (1 + 0.5 * Math.max(0, 1 - age * 9)))}px Inter`
      ctx.fillText(value, p.x + 26 + side * 34, p.y - 14 - 46 * age)
    }
    ctx.globalAlpha = 1
    ctx.translate(x, y)
    ctx.shadowBlur = 0
    reticle.draw(ctx, game, {
      // The bars show where the next round may go.
      wide: sight ? crosshair(scatter(player.weapon, {...player, aimed: input.aiming}, aiming[player.weapon]), camera, origin, sight.point, h) : 5,
      aimed: input.aiming, sight, size: guns[player.weapon].size,
      blocked: sight && hidden(game, player, sight.point, project, x, y),
      hit: game.time - hitTime, kill: game.time - killTime, head: headTime === hitTime
    })
  }
  ctx.restore()
}
