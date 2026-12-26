import {angleDelta} from '../motion.js'
import {bearing, distance, clamp} from './rules.js'

// Where enemy noise comes from: short arcs around the crosshair. Only what the
// soldier could really hear is shown, and never the exact distance.
const kinds = {
  step: {reach: 17, life: 0.7, color: '#f1e7d2', icon: 'sprint'},
  shot: {reach: 80, life: 0.9, color: '#ff866e', icon: 'fire'},
  blast: {reach: 80, life: 1.3, color: '#ffcf80', icon: 'grenade'},
  drone: {reach: 48, life: 0.4, color: '#eda330', icon: 'drone'}
}
const sector = Math.PI / 12
const icons = {}

export function makeHearing() {
  const cues = new Map(), strides = new Map()

  function hear(game, kind, id, pos, reach = kinds[kind].reach) {
    const d = distance(game.player.pos, pos)
    if (d < reach) cues.set(kind + id, {kind, pos: pos.clone(), at: game.time, power: 1 - d / reach})
  }

  return {
    reset() {
      cues.clear()
      strides.clear()
    },
    event(game, e) {
      if (e.type === 'shot' && e.actor.team !== game.player.team) hear(game, 'shot', e.actor.id, e.actor.pos, e.actor.weapon === 'pistol' ? 50 : 80)
      if (e.type === 'blast' && e.actor.team !== game.player.team) hear(game, 'blast', e.actor.id, e.point)
    },
    // Calls `step` each time a foot comes down. A crouched soldier walks silently.
    // feet(u) is the list of steps the model has made since the last frame. The plain
    // models have none, so their steps are counted in metres.
    update(game, dt, step, feet) {
      for (const u of game.units) {
        const made = feet?.(u), count = made?.splice(0).length
        if (count && u.hp && !u.flight && !u.launchAt && !u.airborne && !u.crouch && u.speed < 0.6) step(u, true)
        if (!u.hp || u.flight || u.launchAt || u.airborne || u.crouch || u.act || u.speed < 0.6) {
          if (u.flight && !u.flight.landed && u.team !== game.player.team) hear(game, 'drone', u.id, u.flight.pos)
          continue
        }
        const gone = (strides.get(u) ?? 0) + u.speed * dt, stride = u.sprint ? 1.52 : 1.07
        // A model that somehow lifts no feet is still heard, only later.
        const due = count > 0 || gone >= (made ? stride * 2.5 : stride)
        strides.set(u, count ? 0 : due ? gone % stride : gone)
        if (!due) continue
        step(u)
        if (u.team !== game.player.team) hear(game, 'step', u.id, u.pos, u.sprint ? 25 : 17)
      }
      for (const [key, cue] of cues) if (game.time - cue.at > kinds[cue.kind].life) cues.delete(key)
    },
    // The loudest cue of each kind in a sector of 15 degrees, as an angle clockwise from ahead.
    list(game, yaw) {
      const best = new Map()
      for (const cue of cues.values()) {
        const angle = -angleDelta(yaw, bearing(game.player.pos, cue.pos))
        const fade = clamp(1 - (game.time - cue.at) / kinds[cue.kind].life, 0, 1)
        const key = cue.kind + Math.round(angle / sector), strength = (0.4 + 0.6 * cue.power) * Math.min(1, fade * 2)
        if (!(best.get(key)?.strength > strength)) best.set(key, {...cue, angle, strength})
      }
      return [...best.values()]
    }
  }
}

export function drawHearing(ctx, w, h, list) {
  const radius = clamp(Math.min(w, h) * 0.2, 72, 150)
  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.shadowBlur = 0
  ctx.lineCap = 'round'
  for (const {kind, angle, power, strength} of list) {
    const {color, icon} = kinds[kind], half = 0.09 + 0.12 * power, up = angle - Math.PI / 2
    ctx.globalAlpha = strength
    for (const [style, width] of [['#141312b0', 7], [color, 3.5]]) {
      ctx.beginPath()
      ctx.arc(0, 0, radius, up - half, up + half)
      ctx.strokeStyle = style
      ctx.lineWidth = width
      ctx.stroke()
    }
    const image = icons[icon] ??= Object.assign(new Image(), {src: 'ui-' + icon + '.webp'})
    if (image.complete && image.naturalWidth) ctx.drawImage(image, Math.cos(up) * (radius + 17) - 10, Math.sin(up) * (radius + 17) - 10, 20, 20)
  }
  ctx.restore()
}
