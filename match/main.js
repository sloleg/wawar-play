import {Scene, PointLight} from '../three.js'
import {makeEffects} from '../effects.js'
import {makeView} from '../engine.js'
import {maps} from './worlds.js'
import {loadTroops} from '../troops.js'
import {advance, createBattle} from './battle.js'
import {replayFrame, replaySpeed} from './flight.js'
import {makeCamera} from './camera.js'
import {buildModels} from './models.js'
import {controls} from './input.js'
import {makeUI, $, lobby} from './ui.js'
import {drawHUD} from './hud.js'
import {soundEffects} from './sound.js'
import {setLighting} from './lighting.js'

const ready = lobby()
const scene = new Scene()
const light = new PointLight(0xff9a47, 0, 19, 1.8)
scene.add(light)
const rig = makeCamera()
const screen = $('view')
const ctx = $('fx').getContext('2d')
const mobile = matchMedia('(pointer:coarse)').matches
const effects = makeEffects()
const sound = soundEffects($('sound'))
const progress = setInterval(() => {
  const pct = Math.min(98, performance.getEntriesByType('resource').length)
  $('progress').style.setProperty('--progress', pct + '%')
}, 120)
const view = await makeView(screen, scene)
const worlds = {}
let world, models, ui
// A map is built when it is first chosen and then kept. One is shown at a time.
async function open(name) {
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
  scene.userData.flora = world.plants
  scene.userData.focus = world.focus
  rig.camera.far = world.far ?? 210
  view.retune?.()
  ui?.show(world)
}
const troops = view.gpu && loadTroops(mobile)
if (!view.gpu) ready.only('farm')
try {
  await open(ready.map())
} catch (error) {
  if (ready.map() === 'farm') throw error
  console.error(error)
  ready.only('farm')
  await open('farm')
}
await troops
clearInterval(progress)
ui = makeUI(world, rig, start)
const input = controls(screen, rig, ui)
ui.clear = input.clear
let now = 0, last = 0, hitAt = -1, finishAt = null
let quality = 1, cost = 0, samples = 0

function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1.7)
  const budget = view.gpu ? mobile ? 1024000 : 2000000 : 285000
  const scale = Math.min(dpr, Math.sqrt(budget / (w * h))) * quality
  view.resize(Math.round(w * scale), Math.round(h * scale))
  ctx.canvas.width = w * dpr
  ctx.canvas.height = h * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

function start(role, timeOfDay) {
  const game = createBattle(world, role)
  setLighting(view, scene, screen, timeOfDay, game.north)
  models = world.models ??= buildModels(world.root, view.gpu, game, world.forts)
  view.retune?.()
  effects.reset()
  light.intensity = 0
  hitAt = -1
  finishAt = null
  Object.assign(rig.ground, {yaw:game.player.yaw, pitch:0.08, tilt:0.76, range:13})
  ui.begin(game)
  resize()
  last = performance.now()
}

function burst(point) {
  effects.burst(point, 'strike', now)
  light.position.copy(point)
  light.position.y += 1.1
  light.intensity = 200
  sound(rig.camera.position, point, true)
}

function event(game, e) {
  ui.event(e)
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
    if (e.blocked) {
      const surface = e.victim ? 'hit' : e.base != null ? 'metal' : world.surface(e.point)
      effects.burst(e.point, surface, now + (view.gpu ? from.distanceTo(e.point) / 150 : 0))
    }
    if (e.actor === game.player && e.aimed) {
      rig.ground.pitch -= 0.005
      rig.ground.yaw += (Math.random() - 0.5) * 0.005
    }
    sound(rig.camera.position, from)
    if (e.actor === game.player && (e.victim || e.base === 1)) hitAt = game.time
  }
  if (e.type === 'throw') models.units[e.actor.id].toss?.(e.seconds)
  if (e.type === 'reload') models.units[e.actor.id].reload?.(e.seconds)
  if (e.type === 'blast' && (!game.replay || e.kind !== 'fpv')) burst(e.point)
  if (e.type === 'destroy' && !game.replay) burst(e.point)
}

function frame(timestamp) {
  requestAnimationFrame(frame)
  const game = ui.game
  const dt = Math.min(0.25, Math.max(0, timestamp - last) / 1000)
  last = timestamp
  if (!game || document.hidden || ui.paused) return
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
    burst(replay.point)
  }
  if (!replay && game.winner !== null) finishAt ??= now
  const hide = rig.place(game, input.aiming)
  rig.clearView(game, world.crowns, models.bases)
  world.focus?.copy(replay?.point || game.player.flight?.pos || game.spectator?.pos || game.player.pos)
  models.update(game, now, snapshot, hide, finishAt == null ? 0 : now - finishAt,
    game.player.throwing && game.player.hp && !replay ? rig.pick(game, input.pixel()).point : null)
  for (const e of game.events) event(game, e)
  game.events.length = 0
  light.intensity *= Math.exp(-dt * 5)
  if (view.gpu) effects.prepare(scene, rig.camera, now, false)
  view.draw(rig.camera, false)
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  effects.draw(ctx, rig.camera, innerWidth, innerHeight, now, false)
  drawHUD(ctx, game, rig.camera, input, hitAt, game.player.flight || game.spectator || replay ? null : rig.pick(game, input.pixel()).point)
  if (finishAt === null || now - finishAt > 1.6) ui.update()
}

window.addEventListener('resize', resize)
ready.start(start, open)
requestAnimationFrame(frame)
