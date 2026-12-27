import {SPEED} from '../effects.js'
import {draw} from './front.js'
import {vec} from './rules.js'

// Sounds of what the rules do not announce as a loud event: a round past the ear, a hit taken,
// a jump, another weapon in the hands, a grenade on the ground. Everything is read from the state
// of the battle, so the rules know nothing about it.
export function makeFoley(sound) {
  const falls = new WeakMap(), mines = new WeakSet()
  let weapon, hurtAt, airborne, act, launching, beepAt, ended
  function reset() {
    weapon = act = null
    hurtAt = -10
    airborne = launching = ended = false
    beepAt = 0
  }
  reset()

  // How near an enemy round passed the head, and where.
  function whizz(camera, {player}, from, to) {
    const ear = player.pos.clone().add(vec(0, player.crouch ? 1 : 1.55, 0)), way = to.clone().sub(from), length = way.length()
    const along = ear.clone().sub(from).dot(way) / (length || 1)
    // A round that stops short of him is heard as a hit on something, not as a pass.
    if (along < 4 || along > length) return
    const near = from.clone().addScaledVector(way, along / length), away = near.distanceTo(ear)
    if (away < 2.4) sound.whizz(camera, near, along / SPEED, 1 - away / 3.2)
  }

  function event(camera, game, e, world) {
    const {player} = game, mine = e.actor === player
    if (e.type === 'shot' && e.actor.team !== player.team && e.victim !== player && player.hp && !player.flight) whizz(camera, game, e.from, e.point)
    if (e.type === 'kill') sound.fall(camera, e.target.pos, world.footing(e.target.pos.x, e.target.pos.z), e.source === player || e.target === player)
    if (e.type === 'throw') sound.toss(camera, e.actor.pos)
    if (e.type === 'heal' && (mine || player.healedAt === game.time)) sound.cue(camera, 'heal')
    if (e.type === 'point') sound.cue(camera, e.team === player.team ? 'ours' : 'lost')
    // His own net brings a medal, and the medal has a sound.
    if (e.type === 'breach' && e.source !== player) sound.cue(camera, e.team === player.team ? 'lost' : 'open')
  }

  function update(camera, game, world, dt) {
    const p = game.player
    sound.hands(game.units)
    if (game.replay) return
    if (game.winner !== null) {
      if (!ended) sound.cue(camera, game.winner === draw ? 'open' : game.winner === p.team ? 'win' : 'loss', 1.3)
      ended = true
      return
    }
    // A grenade is heard when it stops falling, so there is a moment to run.
    for (const g of game.grenades) {
      if (!g.velocity) continue
      const before = falls.get(g) ?? 0
      if (before < -1.5 && g.velocity.y > before + 9.8 * dt + 0.5) sound.bounce(camera, g.pos, Math.min(1, -before / 7))
      falls.set(g, g.velocity.y)
    }
    for (const m of game.mines) {
      if (mines.has(m)) continue
      mines.add(m)
      sound.mine(camera, m.pos, m.actor === p ? m.armed - game.time : 0)
    }
    if (p.hp) {
      if (p.hurtAt > hurtAt) sound.hurt(camera, p.armor > 0)
      hurtAt = p.hurtAt
      if (weapon && weapon !== p.weapon) sound.swap(camera, p.pos)
      weapon = p.weapon
      if (p.launchAt && !launching) sound.swap(camera, p.pos)
      launching = !!p.launchAt
      const ground = p.raised ? world.surface(p.pos) : world.footing(p.pos.x, p.pos.z)
      if (airborne && !p.airborne && !p.act) sound.land(camera, p.pos, ground)
      airborne = p.airborne
      if (p.act && p.act !== act) p.act.slide ? sound.slide(camera, p.pos) : sound.climb(camera, p.pos)
      act = p.act
    } else {
      // The next life starts with a weapon in the hands, nothing is taken out.
      weapon = act = null
      airborne = false
    }
    const f = p.flight
    if (f && !f.landed && f.charge <= 20 && game.time >= beepAt) {
      beepAt = game.time + (f.charge <= 8 ? 0.5 : 1.6)
      sound.cue(camera, 'battery')
    }
  }
  return {reset, event, update}
}
