// The crosshair answers to everything the soldier does: it opens on the move, in a jump and with every round,
// closes on aim, turns red over an enemy, folds away in a sprint, fills round while he reloads and shows
// where the round will really go when something is in the way.
import {clamp} from './rules.js'

const near = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt))

export function makeReticle() {
  let last = 0, gap = 14, jolt = 0, fired = -10, shown = 1, red = 0, aim = 0, block = 0, place = {x: 0, y: 0}
  return {
    get gap() { return gap },
    get shown() { return shown },
    draw(ctx, game, {wide, aimed, sight, size, blocked, hit, kill, head}) {
      const p = game.player, dt = clamp(game.time - last, 0, 0.1)
      if (game.time < last) fired = -10
      last = game.time
      if (p.shotAt > fired) {
        if (p.shotAt > game.time - 0.2) jolt = Math.min(1.6, jolt + (p.weapon === 'pistol' ? 1 : 0.55))
        fired = p.shotAt
      }
      jolt *= Math.exp(-11 * dt)
      aim = near(aim, aimed ? 1 : 0, 16, dt)
      // Opens at once, closes softly: the eye reads the first as a loss of the aim.
      const want = Math.max(aimed ? 4 : 6, wide)
      gap = near(gap, want, want > gap ? 22 : 11, dt)
      const pass = p.act && !p.act.slide
      const busy = p.sprint || pass || !p.hp || game.time < p.readyAt || p.reloadAt
      shown = near(shown, p.sprint || pass || !p.hp ? 0.12 : busy ? 0.45 : 1, busy ? 12 : 20, dt)
      red = near(red, sight?.victim ? 1 : 0, 24, dt)
      block = near(block, blocked && !busy ? 1 : 0, 18, dt)
      if (blocked) place = blocked
      const ammo = p.ammo[p.weapon]

      const open = gap + jolt * (7 - 3 * aim), long = 9 - 3 * aim + jolt * 2, alpha = ctx.globalAlpha
      const tint = p.throwing ? '#eda330' : red > 0.5 ? '#ff5a3c' : ammo <= size * 0.2 && !p.reloadAt ? '#ffc93c' : '#fff'
      // Every mark has a dark edge, so it reads against the sky too.
      const mark = (color, from, to, slant, width = 2) => {
        ctx.beginPath()
        for (let i = 0; i < 4; i++) {
          ctx.moveTo(from, slant ? from : 0)
          ctx.lineTo(to, slant ? to : 0)
          ctx.rotate(Math.PI / 2)
        }
        ctx.strokeStyle = '#000000a0'
        ctx.lineWidth = width + 2
        ctx.stroke()
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.stroke()
      }
      ctx.globalAlpha = alpha * shown
      mark(tint, open, open + long, false)
      ctx.fillStyle = tint
      ctx.fillRect(-1.5, -1.5, 3, 3)
      ctx.globalAlpha = alpha
      if (p.reloadAt && p.reloadFor) {
        const done = clamp(1 - (p.reloadAt - game.time) / p.reloadFor, 0, 1)
        for (const [color, width, to] of [['#00000080', 5, 1], ['#ffffffd0', 2.5, done]]) {
          ctx.beginPath()
          ctx.arc(0, 0, 25, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * to)
          ctx.strokeStyle = color
          ctx.lineWidth = width
          ctx.stroke()
        }
      }
      if (block > 0.05) {
        // The barrel meets something nearer than the eye does.
        const {x, y} = place
        ctx.globalAlpha = alpha * block
        ctx.beginPath()
        for (const s of [-1, 1]) {
          ctx.moveTo(x - 6, y - 6 * s)
          ctx.lineTo(x + 6, y + 6 * s)
        }
        for (const [color, width] of [['#000000a0', 5], ['#ff5a3c', 2.5]]) {
          ctx.strokeStyle = color
          ctx.lineWidth = width
          ctx.stroke()
        }
        ctx.globalAlpha = alpha
      }
      // White for a hit, yellow for the head, larger and red for a kill. All wait for the round to arrive.
      if (kill >= 0 && kill < 0.5) mark('#ff5a3c', 7, 17 + 5 * Math.max(0, 1 - kill * 6), true, 3)
      else if (hit >= 0 && hit < 0.3 && head) mark('#ffc93c', 6, 15 + 4 * Math.max(0, 1 - hit * 9), true, 3)
      else if (hit >= 0 && hit < 0.22) mark('#fff', 6, 12 + 4 * Math.max(0, 1 - hit * 9), true)
    }
  }
}
