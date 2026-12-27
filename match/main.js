import {Scene, PointLight, Vector3} from '../three.js'
import {makeEffects, standOn, SPEED} from '../effects.js'
import {makeView} from '../engine.js'
import {maps} from './worlds.js'
import {loadTroops} from '../troops.js'
import {loadGear} from './gear.js'
import {advance, createBattle} from './battle.js'
import {replayFrame, replaySpeed} from './flight.js'
import {makeCamera} from './camera.js'
import {buildModels} from './models.js'
import {controls} from './input.js'
import {makeUI, $, lobby} from './ui.js'
import {drawHUD} from './hud.js'
import {soundEffects, menuMusic} from './sound.js'
import {makeHearing} from './hearing.js'
import {makeFoley} from './foley.js'
import {setLighting} from './lighting.js'
import {makeMarks} from './marks.js'
import {netSize, recoil} from './rules.js'

// Whether the full graphics can start: without them only the farm is offered.
const webgl = !!document.createElement('canvas').getContext('webgl2')
const ready = lobby(webgl ? Object.keys(maps) : ['farm'], load)
const music = menuMusic($('music'))
const scene = new Scene()
const light = new PointLight(0xff9a47, 0, 19, 1.8)
scene.add(light)
const rig = makeCamera()
const screen = $('view')
const ctx = $('fx').getContext('2d')
const mobile = matchMedia('(pointer:coarse)').matches
const effects = makeEffects()
const sound = soundEffects($('sound'))
const hearing = makeHearing()
const foley = makeFoley(sound)
let shake = 0
const facing = new Vector3()
const worlds = {}
let view, burnt, troops, world, models
// Nothing heavy is loaded for the menu. The first press of the battle button brings the renderer,
// the soldiers and the chosen map. All of them are kept, and one map is shown at a time.
async function load(name) {
  // Both need the press itself: after a long load the browser would refuse them.
  sound.wake()
  input.capture(true)
  try {
    // Let the browser show the label before the heavy work.
    await new Promise(done => setTimeout(done, 40))
    await open(name)
  } catch (error) {
    input.capture(false)
    throw error
  }
}
async function open(name) {
  if (!view) {
    view = await makeView(screen, scene)
    burnt = view.gpu ? makeMarks(scene) : null
  }
  if (view.gpu) {
    troops ??= Promise.all([loadTroops(mobile), loadGear(mobile).catch(console.error)])
    troops.catch(() => { troops = null })
  }
  if (!worlds[name]) {
    const built = await maps[name].load(view.gpu)
    built.title = maps[name].title
    built.sector = maps[name].sector
    built.root.visible = false
    scene.add(built.root)
    worlds[name] = built
  }
  world = worlds[name]
  for (const w of Object.values(worlds)) w.root.visible = w === world
  models = world.models
  standOn(world.nav.ground)
  scene.userData.flora = world.plants
  scene.userData.focus = world.focus
  rig.camera.far = world.far ?? 210
  view.retune?.()
  ui.show(world)
  await troops
  await prepare()
}
// The first battle on a map starts without a pause: soldiers, walls, pictures and shaders
// are made ready behind the loading label, and one frame is drawn under the lobby.
async function prepare() {
  if (!view.gpu || world.prepared) return
  world.prepared = true
  try {
    const game = createBattle(world, 'assault')
    resize()
    setLighting(view, scene, screen, $('lobby').dataset.period, game.north)
    models = world.models ??= buildModels(world.root, view.gpu, game, world.forts)
    burnt?.clear(world.root)
    view.retune()
    rig.place(game, false)
    world.focus?.copy(game.player.pos)
    models.update(game, 0, null, false, 0, null)
    // The effects first: their pictures and shaders are warmed with the rest, not at the first blast.
    effects.prepare(scene, rig.camera, 0, false)
    await view.warm(rig.camera)
    view.draw(rig.camera, false)
  } catch (error) {
    // Only a head start: the battle builds whatever is missing.
    console.error(error)
  }
}
const ui = makeUI(null, rig, start)
const input = controls(screen, rig, ui)
ui.clear = input.clear
ui.capture = input.capture
ui.home = music.play
let now = 0, last = 0, hitAt = -1, killAt = -1, headAt = -1, arrival = 0, marks = [], numbers = [], kick = 0, climb = 0, punch = 0, finishAt = null
let quality = 1, cost = 0, samples = 0, period = 'day'

function resize() {
  if (!view) return
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1.7)
  const budget = view.gpu ? mobile ? 1024000 : 2000000 : 285000
  const scale = Math.min(dpr, Math.sqrt(budget / (w * h))) * quality
  view.resize(Math.round(w * scale), Math.round(h * scale))
  ctx.canvas.width = w * dpr
  ctx.canvas.height = h * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

function start(role, timeOfDay, mode) {
  const game = createBattle(world, role, Math.random, mode)
  period = timeOfDay
  setLighting(view, scene, screen, timeOfDay, game.north)
  models = world.models ??= buildModels(world.root, view.gpu, game, world.forts)
  view.retune?.()
  effects.reset()
  burnt?.clear(world.root)
  shake = 0
  light.intensity = 0
  hitAt = killAt = headAt = -1
  marks = []
  numbers = []
  kick = climb = punch = 0
  hearing.reset()
  foley.reset()
  sound.wake()
  finishAt = null
  Object.assign(rig.ground, {yaw:game.player.yaw, pitch:0.08})
  music.stop()
  ui.begin(game)
  resize()
  last = performance.now()
}

// How far each explosion burns the ground, how hard it shakes the picture and how bright it is.
const blasts = {
  fpv: {mark: 3.4, shake: 7, light: 220},
  grenade: {mark: 1.9, shake: 4.5, light: 110},
  mine: {mark: 2.7, shake: 6.5, light: 80},
  fort: {mark: 5, shake: 14, light: 380}
}

function burst(point, kind) {
  const {mark, shake: jolt, light: glare} = blasts[kind]
  effects.burst(point, kind, now)
  burnt?.add(point, world.nav.ground, mark * (0.9 + Math.random() * 0.25))
  shake = Math.max(shake, Math.min(1, jolt / (1 + rig.camera.position.distanceTo(point))))
  light.position.copy(point)
  light.position.y += 1.1
  light.intensity = glare
  sound.blast(rig.camera, point, kind, 0, world.nav)
}

// The stronghold goes up: one big explosion, then what was stored inside.
function collapse(point) {
  burst(point, 'fort')
  for (const [wait, x, z] of [[0.45, 1.5, 0.7], [0.95, -1.4, -0.5], [1.7, 0.4, 1.2]]) {
    const at = point.clone()
    at.x += x
    at.z += z
    effects.burst(at, 'drone', now + wait)
    sound.blast(rig.camera, at, 'grenade', wait)
  }
}

// Smoke over a stronghold below 60 % of its strength, fire below 30 %.
function fires(game) {
  const list = []
  for (const base of game.bases) {
    const left = base.hp / base.full
    if (left >= 0.6 || game.replay?.destroyed === base.team && !game.replay.shown) continue
    const top = models.bases[base.team].smokeAt ?? base.pos
    list.push({x: top.x, y: top.y, z: top.z, smoke: 1 - left / 0.6, fire: left < 0.3 ? 1 - left / 0.3 : 0, lit: left < 0.3})
  }
  return list
}

function event(game, e) {
  ui.event(e)
  hearing.event(game, e)
  foley.event(rig.camera, game, e, world)
  if (e.type === 'spawn' && e.actor === game.player) {
    input.clear()
    rig.ground.yaw = e.actor.yaw
  }
  if (e.type === 'shot') {
    const model = models.units[e.actor.id]
    model.shoot?.(e.target)
    const from = model.muzzle?.() ?? e.from
    effects.trace(from, e.point, e.actor === game.player ? 'player' : e.actor.team ? 'enemy' : 'ally', now)
    // The round needs time to get there, as in the mission.
    const flight = view.gpu ? from.distanceTo(e.point) / SPEED : 0
    if (e.blocked) {
      const surface = e.victim ? 'hit' : e.drone || e.base != null ? 'metal' : world.surface(e.point)
      effects.burst(e.point, surface, now + flight)
      if (e.base == null && !e.drone && /concrete|wood|metal/.test(surface)) burnt?.hole(world.root, from, e.point, now + flight)
      sound.impact(rig.camera, e.point, surface, flight, e.actor === game.player)
      if (e.part === 'head' && e.actor === game.player) sound.helmet(rig.camera, e.point, flight)
    }
    if (e.actor === game.player) {
      // The barrel climbs with every round and comes most of the way back by itself.
      const hands = recoil[e.actor.weapon], hold = (e.aimed ? 0.75 : 1) * (e.actor.crouch ? 0.75 : 1)
      kick += hands.up * hold
      climb += hands.up * hold * hands.back
      rig.ground.yaw += (Math.random() - 0.5) * 2 * hands.side * hold
      punch = 1
    }
    sound.shot(rig.camera, from, e.actor.weapon, world.nav, e.actor === game.player)
    if (e.actor === game.player) {
      arrival = game.time + flight
      // A soldier who has just returned takes no damage, and the crosshair does not promise any.
      if ((e.victim || e.drone) && e.damage || e.base === 1) marks.push({at: arrival, head: e.part === 'head'})
      if (e.damage) numbers.push({at: arrival, pos: e.point.clone(), value: e.damage, head: e.part === 'head', side: Math.random() - 0.5})
    }
  }
  if (e.type === 'throw') models.units[e.actor.id].toss?.(e.seconds)
  if (e.type === 'kill' && e.source === game.player) marks.push({at: Math.max(game.time, arrival), kill: true})
  if (e.type === 'downed') {
    const mine = e.source === game.player, wait = mine ? Math.max(0, arrival - game.time) : 0
    effects.burst(e.point, 'drone', now + wait)
    sound.blast(rig.camera, e.point, 'grenade', wait, world.nav)
    if (mine) marks.push({at: game.time + wait, kill: true})
  }
  if (e.type === 'reload') {
    models.units[e.actor.id].reload?.(e.seconds, e.empty)
    sound.reload(rig.camera, e.actor, e.seconds, e.empty)
  }
  if (e.type === 'blast' && (!game.replay || e.kind !== 'fpv')) burst(e.point, e.kind)
  if (e.type === 'destroy' && !game.replay) collapse(e.point)
  if (e.type === 'breach') {
    const {pos, turn} = game.bases[e.team]
    effects.tear(pos.clone().setY(pos.y - 1.5), {...netSize, turn}, now)
    sound.tear(rig.camera, pos)
  }
}

function frame(timestamp) {
  requestAnimationFrame(frame)
  const game = ui.game
  const dt = Math.min(0.25, Math.max(0, timestamp - last) / 1000)
  last = timestamp
  if (!game || document.hidden || ui.paused) {
    sound.nature(null)
    return sound.motors(rig.camera, [])
  }
  // Slow the animation clock with the replay so a sprint keeps its gait.
  now += dt * (game.replay && game.replay.elapsed < game.replay.impactAt ? replaySpeed : 1)
  if (view.gpu && samples < 90) {
    cost += dt
    if (++samples === 90 && cost / samples > 0.029) {
      quality = 0.72
      resize()
    }
  }
  const before = game.player.flight || game.spectator || game.replay
  for (let left = dt; left > 0.00001;) {
    const slice = Math.min(left, 1 / 30)
    advance(game, input.sample(slice), slice)
    left -= slice
    if ((game.player.flight || game.spectator || game.replay) !== before) {
      input.clear()
      break
    }
  }
  const replay = game.replay
  const snapshot = replay && replayFrame(replay)
  if (replay && !snapshot && !replay.shown) {
    replay.shown = true
    if (replay.destroyed == null) burst(replay.point, 'fpv')
    else collapse(replay.point)
  }
  // The battle may go on after a stronghold is gone, so each has a clock of its own.
  if (!replay) for (const base of game.bases) if (!base.hp) base.fallAt ??= now
  if (!replay && game.winner !== null) finishAt ??= now
  // The jolt of a round is spread over a few frames, then a part of it comes back.
  if (kick > 0.00002) {
    const up = kick * (1 - Math.exp(-dt * 26))
    kick -= up
    rig.ground.pitch = Math.max(-1.45, rig.ground.pitch - up)
  }
  if (climb > 0.00005) {
    const back = climb * (1 - Math.exp(-dt * 7))
    climb -= back
    rig.ground.pitch += back
  }
  const hide = rig.place(game, input.aiming)
  rig.clearView(game, world.crowns, models.bases)
  world.focus?.copy(replay?.point || game.player.flight?.pos || game.spectator?.pos || game.player.pos)
  const own = !game.player.flight && !game.spectator && !replay
  // The point under the crosshair: the barrel turns to it all the time, not only for a shot.
  const spot = own ? rig.pick(game, input.pixel()) : null
  game.player.view = -rig.ground.pitch
  models.update(game, now, snapshot, hide, finishAt == null ? 0 : now - finishAt,
    game.player.throwing && game.player.hp && own ? spot.point : null, spot?.point, rig.camera.position, rig.camera.getWorldDirection(facing).setY(0).normalize(),
    Math.min(1, Math.tan(rig.camera.fov * Math.PI / 360) / 0.55))
  for (const e of game.events) event(game, e)
  game.events.length = 0
  foley.update(rig.camera, game, world, dt)
  ui.awards(dt, () => sound.medal(rig.camera))
  if (!replay) hearing.update(game, dt, (u, soft) => {
    const under = u.raised ? world.surface(u.pos) : world.footing(u.pos.x, u.pos.z)
    sound.step(rig.camera, u.pos, u.sprint, u === game.player, under, soft, u.team !== game.player.team, world.nav, u)
    if (!soft && !u.raised && u.speed > 2.8 && u.pos.distanceToSquared(rig.camera.position) < 1600) effects.step?.(u.pos, now, (u.sprint ? 1 : 0.6) * (under === 'grass' ? 1 : 0.4))
  }, u => models.units[u.id]?.steps)
  sound.nature(period, world.far > 210)
  const drones = game.units.filter(u => u.hp && u.flight && !u.flight.landed && !replay && game.winner === null)
    .map(u => ({id: u.id, pos: u.flight.pos, velocity: u.flight.velocity, own: u === game.player, foe: u.team !== game.player.team}))
  if (snapshot && !snapshot.landed) drones.push({id: game.player.id, pos: snapshot.pos, velocity: snapshot.velocity, own: true})
  sound.motors(rig.camera, drones, world.nav)
  // Several rounds may be in the air at once, each marks its own arrival.
  marks = marks.filter(m => {
    if (m.at > game.time) return true
    if (m.head) headAt = m.at
    if (m.kill) killAt = m.at
    else hitAt = m.at
    return false
  })
  burnt?.update(now)
  light.intensity *= Math.exp(-dt * 5)
  // A close blast shakes the picture for a moment. The aim itself stays put.
  if (shake > 0.01) {
    const k = shake * shake * 0.03
    rig.camera.rotateX(k * Math.sin(now * 61))
    rig.camera.rotateZ(k * 0.8 * Math.sin(now * 47 + 1))
    rig.camera.updateMatrixWorld()
    shake *= Math.exp(-dt * 4)
  }
  if (punch > 0.01) {
    rig.camera.rotateZ(Math.sin(now * 50) * punch * 0.012)
    rig.camera.updateMatrixWorld()
    punch *= Math.exp(-dt * 14)
  }
  numbers = numbers.filter(n => game.time - n.at < 0.75)
  const burning = fires(game)
  if (view.gpu) effects.prepare(scene, rig.camera, now, false, null, null, burning)
  view.draw(rig.camera, false)
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  effects.draw(ctx, rig.camera, innerWidth, innerHeight, now, false, burning.find(f => f.fire))
  drawHUD(ctx, game, rig.camera, input, hitAt, own ? rig.pick(game, input.pixel()) : null, killAt, hearing.list(game, rig.ground.yaw), headAt, numbers)
  if (finishAt === null || now - finishAt > 1.6) ui.update()
}

window.addEventListener('resize', resize)
ready.start(start)
requestAnimationFrame(frame)
