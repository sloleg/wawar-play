import {teams, clamp} from './rules.js'
import {returns} from './front.js'
import {landingZone} from './landing.js'

export function tacticalMap(world) {
  const {half = 50, paint} = world, size = 2 * half
  // Marks keep their size on screen whatever the size of the map
  const turned = world.flip ? -1 : 1, near = paint ? 40 : 27.5
  const layer = document.createElement('canvas')
  layer.width = layer.height = paint ? 1600 : 800
  const pen = layer.getContext('2d')
  pen.translate(layer.width / 2, layer.width / 2)
  pen.scale(layer.width / size, layer.width / size)
  if (paint) {
    pen.fillStyle = '#16282e'
    pen.fillRect(-half, -half, size, size)
    paint(pen)
    pen.fillStyle = '#061a2338'
  } else {
    pen.drawImage(world.mini, -58, -58, 116, 116)
    pen.fillStyle = '#061a23a3'
  }
  pen.fillRect(-half, -half, size, size)
  for (const b of paint ? [] : world.barriers) {
    if (b.w < 0.6 || b.d < 0.4) continue
    pen.save()
    pen.translate(b.x, b.z)
    pen.rotate(-b.a)
    pen.fillStyle = b.h > 4 ? '#52616a' : '#35434a'
    pen.fillRect(-b.w / 2, -b.d / 2, b.w, b.d)
    pen.strokeStyle = '#a1acb680'
    pen.lineWidth = 0.19
    pen.strokeRect(-b.w / 2, -b.d / 2, b.w, b.d)
    pen.restore()
  }
  pen.fillStyle = '#effafa30'
  const cell = paint ? 25 : 10
  for (let i = -half; i <= half; i += cell) {
    pen.fillRect(i, -half, half * 0.0024, size)
    pen.fillRect(-half, i, size, half * 0.0024)
  }
  const draw = (canvas, game, view, big = false) => {
    const c = canvas.getContext('2d')
    const n = canvas.width, scale = n / (big ? size : near * 2), k = big ? half / 50 : near / 27.5
    const here = view.pos ?? game.player.pos
    const edge = paint ? half - near : 22, zoom = scale * turned
    c.setTransform(zoom, 0, 0, zoom, n / 2 - (big ? 0 : clamp(here.x, -edge, edge) * zoom),
      n / 2 - (big ? 0 : clamp(here.z, -edge, edge) * zoom))
    c.drawImage(layer, -half, -half, size, size)
    c.lineWidth = 0.4 * k
    c.textAlign = 'center'
    c.font = '700 2.5px Inter'
    const zone = game.spectator && game.front && returns(game, game.player.team) ? landingZone(game, game.player) : null
    for (const p of game.front?.points ?? []) {
      const color = teams[p.owner]?.color ?? '#f1e7d2'
      c.save()
      c.translate(p.pos.x, p.pos.z)
      c.beginPath()
      c.arc(0, 0, game.front.radius, 0, Math.PI * 2)
      c.fillStyle = color + '38'
      c.strokeStyle = color
      c.fill()
      c.stroke()
      c.scale(k * turned * 1.6, k * turned * 1.6)
      c.fillStyle = '#fff'
      c.fillText(p.name, 0, 0.9)
      c.restore()
      // where the fallen player returns
      if (game.spectator && zone?.point === p) {
        c.beginPath()
        c.arc(p.pos.x, p.pos.z, game.front.radius + 1.6 * k, 0, Math.PI * 2)
        c.strokeStyle = '#eda330'
        c.lineWidth = 0.9 * k
        c.stroke()
        c.lineWidth = 0.4 * k
      }
    }
    for (const base of game.bases) {
      const {x,z} = base.pos
      c.fillStyle = base.hp ? teams[base.team].color : '#77736b'
      c.save()
      c.translate(x, z)
      c.scale(k * turned, k * turned)
      c.fillRect(-3, -2, 6, 4)
      if (base.net) {
        c.strokeStyle = '#f1e7d2'
        c.setLineDash([0.9, 0.6])
        c.strokeRect(-4.2, -3.2, 8.4, 6.4)
        c.setLineDash([])
      }
      if (big) c.fillText(teams[base.team].name, 0, -3)
      c.restore()
    }
    for (const actor of game.units) {
      if (!actor.hp || actor.team && actor.spottedUntil <= game.time) continue
      const pos = actor.team ? actor.spottedAt : actor.pos
      c.beginPath()
      c.arc(pos.x, pos.z, 1.1 * k, 0, Math.PI * 2)
      c.fillStyle = teams[actor.team].color
      c.fill()
      c.strokeStyle = '#152129'
      c.stroke()
    }
    c.fillStyle = '#eda330'
    for (const mine of game.mines) if (!mine.actor.team) c.fillRect(mine.pos.x - k / 2, mine.pos.z - k / 2, k, k)
    c.save()
    c.translate(here.x, here.z)
    c.rotate(-view.yaw)
    c.scale(k, k)
    c.beginPath()
    c.moveTo(0, -2.6)
    c.lineTo(1.7, 1.8)
    c.lineTo(0, 1.1)
    c.lineTo(-1.7, 1.8)
    c.closePath()
    c.fillStyle = '#fff'
    c.strokeStyle = '#09131d'
    c.fill()
    c.stroke()
    c.restore()
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.font = '700 22px Inter'
    c.fillStyle = '#fff'
    c.fillText('С', n - 19, 30)
  }
  // The place in the world under a point of the big map, from 0 to 1 across the canvas.
  draw.at = (x, y) => ({x: (x - 0.5) * size * turned, z: (y - 0.5) * size * turned})
  return draw
}
