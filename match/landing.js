import {bodyPoint} from '../aim.js'
import {border, objective} from './front.js'
import {bearing, distance, enemies, forward, vec} from './rules.js'

// Where the fallen come back and where pilots open their cases. A zone is known to everyone,
// the place inside it is not: each time it is another one, out of sight of the enemy.
const eye = p => vec(p.x, p.y + 1.4, p.z)

// Whether the enemy is at a point: nobody comes back into a fight.
function fought(game, team, point) {
  return point.by !== null || point.contested ||
    game.units.some(u => u.team !== team && u.hp && distance(u.pos, point.pos) < game.front.radius + 4)
}

// The zones of a team: its rear and, in Rubezh, every point. `state`: open, fight or foreign.
export function zones(game, team) {
  return [{id: 'rear', name: 'Тыл', state: 'open'}, ...(game.front?.points ?? []).map(point => ({
    id: point.name, name: point.name, point, state: point.owner !== team ? 'foreign' : fought(game, team, point) ? 'fight' : 'open'
  }))]
}

// The player chooses where to return while he waits. null leaves it to the game.
export function chooseZone(game, id) {
  if (!game.spectator || game.winner !== null) return
  if (id === null || zones(game, game.player.team).some(z => z.id === id && z.state !== 'foreign')) game.player.zone = id
}

// Where a soldier would return now. A chosen zone under attack waits for better times: he lands elsewhere.
export function landingZone(game, unit, roll = null) {
  const list = zones(game, unit.team), open = list.filter(z => z.state === 'open')
  const wish = unit === game.player && open.find(z => z.id === unit.zone)
  if (wish) return wish
  // The player lands in the rear until he chooses a point.
  if (roll === null || unit === game.player) return list[0]
  const edge = game.front && border(game.front, unit.team), first = open.find(z => z.point && z.point === edge)
  // Bots mostly return near the front, pilots mostly behind it.
  const weight = z => z === first ? unit.role === 'pilot' ? 1 : 3 : 1.5
  let left = roll * open.reduce((sum, z) => sum + weight(z), 0)
  return open.find(z => (left -= weight(z)) < 0) ?? list[0]
}

// The best of some random places between `near` and `far` metres from a centre, on the side of `back`.
// `used` are the last places, `rate` adds what a caller cares about.
function find(game, {center, near, far, back, from, used, rate = () => 0, tries = 36}) {
  const {nav} = game, list = []
  for (let i = 0; i < tries; i++) {
    const a = game.random() * Math.PI * 2, r = Math.sqrt(near ** 2 + game.random() * (far ** 2 - near ** 2))
    const p = vec(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r)
    const jitter = game.random()
    if (back && (p.x - center.x) * back.x + (p.z - center.z) * back.z < 0.1 * r || nav.solid(p.x, p.z, 0.6)) continue
    p.y = nav.ground(p.x, p.z)
    if (game.units.some(u => u.hp && distance(u.pos, p) < 1.5)) continue
    const last = Math.min(14, ...used.map(q => distance(q, p)))
    const extra = rate(p)
    if (extra === null) continue
    list.push({p, score: jitter + last / 7 + extra})
  }
  // A closed yard is no place to start from.
  for (const {p} of list.sort((a, b) => b.score - a.score).slice(0, 5)) {
    const end = nav.path(from.x, from.z, p.x, p.z).at(-1)
    if (end && distance(end, p) < 0.5) return p
  }
  return null
}

const remember = (list, p, most) => {
  list.push(p)
  if (list.length > most) list.shift()
}

// Where this soldier returns and where he looks.
export function landing(game, unit) {
  const {team} = unit, home = game.bases[team], foe = game.bases[1 - team]
  const zone = landingZone(game, unit, game.random()), {point} = zone
  const others = enemies(game, unit)
  // The forward point is left alone while the enemy holds it.
  const rally = unit.forward && !others.some(u => distance(u.pos, unit.forward) < 25)
  const from = point ? point.pos : rally ? unit.forward : unit.spawn
  const back = home.pos.clone().sub(foe.pos).setY(0).normalize()
  const ahead = forward(home.turn)
  const place = {
    center: from, from, back: point ? back : null, near: point ? game.front.radius + 0.5 : 0, far: point ? game.front.radius + 11 : 13
  }
  const aim = (game.front && objective(game.front, team)?.pos) ?? foe.pos
  const used = (game.landed ??= [[], []])[team]
  const pos = find(game, {...place, used, rate(p) {
    // Nobody stands up under the net or behind the stronghold.
    if (distance(p, home.pos) < 7.5 || !point && !rally && p.clone().sub(home.pos).dot(ahead) < 4) return null
    // Room for the camera behind him and for the first steps ahead.
    const way = forward(bearing(p, aim)), look = eye(p)
    let score = (game.nav.blocked(look, look.clone().addScaledVector(way, -3)) ? -1.5 : 0) + (game.nav.blocked(look, look.clone().addScaledVector(way, 3)) ? -0.7 : 0)
    for (const u of others) {
      const d = distance(u.pos, p)
      if (d < 14) score -= 4
      else if (d < 26) score -= 1.5
      if (d < 70 && !game.nav.blocked(eye(p), bodyPoint(u))) score -= 2
    }
    return score
  }}) ?? (point || !rally ? unit.spawn : unit.forward).clone()
  remember(used, pos, 6)
  return {pos, zone, yaw: bearing(pos, aim)}
}

// A place for the case of a pilot bot: behind the front, hidden from it, with a free way up and a free course to the stronghold.
export function nest(game, bot) {
  const {nav} = game, home = game.bases[bot.team], goal = game.bases[1 - bot.team]
  const back = home.pos.clone().sub(goal.pos).setY(0), length = back.length()
  back.divideScalar(length)
  const own = game.front && border(game.front, bot.team), used = bot.nests ??= []
  let center, near = 0, far, front
  if (own) {
    center = own.pos
    far = game.front.radius + 14
    front = objective(game.front, bot.team)?.pos ?? goal.pos
  } else {
    // Without points: somewhere on the own half of a way to the enemy.
    front = goal.pos
    if (game.lanes) {
      const lane = game.lanes[Math.floor(game.random() * game.lanes.length)], way = bot.team ? [...lane].reverse() : lane
      const half = way.filter(p => distance(p, home.pos) > 24 && distance(p, home.pos) < length * 0.55)
      center = half[Math.floor(game.random() * half.length)] ?? bot.pos
      far = 14
    } else {
      center = home.pos.clone().addScaledVector(back, -length * 0.38)
      far = 24
    }
  }
  const pos = find(game, {center, near, far, back: own ? back : null, from: bot.pos, used, tries: 30, rate(p) {
    if (distance(p, home.pos) < 19) return null
    const low = p.clone().setY(p.y + 0.3), high = p.clone().setY(p.y + 2.4), top = p.clone().setY(Math.max(high.y, game.cruise))
    if (nav.blocked(low, top, 0.3)) return null
    // The drone keeps its height until it is 18 m from the target.
    const d = distance(p, goal.pos), end = top.clone().lerp(goal.pos.clone().setY(top.y), Math.max(0, 1 - 17 / d))
    return (nav.blocked(top, end, 0.25) ? -2 : 0) + (nav.blocked(eye(p), eye(front)) ? 1 : 0)
  }})
  if (pos) remember(used, pos, 4)
  return pos
}
