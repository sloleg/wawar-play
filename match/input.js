import {roles, clamp} from './rules.js'
import {ranges} from './camera.js'
import {chooseRole} from './battle.js'
import {chooseZone, zones} from './landing.js'

export function controls(screen, rig, ui) {
  const keys = new Set()
  let drag, firstShot, aim = false, held = false, pressed = false, cancel = false
  let crouch = false, run = false, item, reload = false, jump = false, slide = false, lift = 0, wasCaptured = false
  let stick = {x: 0, y: 0}
  const $ = id => document.getElementById(id)
  const game = () => ui.game
  const playing = () => game() && !ui.paused && game().winner === null && !game().replay
  const flying = () => !!(game()?.spectator || game()?.player.flight)
  const ground = () => playing() && !flying() && !game().player.launchAt
  const center = () => ({x: innerWidth / 2, y: innerHeight / 2})
  const pixel = center
  const key = name => Number(keys.has(name))

  // The mouse turns the camera all the time, so it is captured for the whole
  // fight and handed back for menus. Esc also hands it back, see below.
  const captured = () => document.pointerLockElement === screen
  function capture(on) {
    if (on && !captured()) screen.requestPointerLock?.()?.catch?.(() => {})
    if (!on && captured()) document.exitPointerLock()
  }
  // After Esc the browser refuses the mouse for about a second and wants a key or a click first.
  // Without it the pointer stops at the edge of the screen and the camera with it,
  // so every key and click of a fight asks again until the mouse is back.
  let askedAt = -Infinity, looseAt = null, told = -Infinity
  function regain() {
    const t = performance.now()
    if (!playing() || captured() || t - askedAt < 250) return
    askedAt = t
    capture(true)
  }
  function loose() {
    const t = performance.now()
    looseAt ??= t
    if (t - looseAt < 1200 || t - told < 1500) return
    told = t
    game().notice = 'Щёлкните по экрану, чтобы вернуть мышь'
  }
  function escape() {
    if (game().player.flight || game().player.launchAt || game().player.throwing) cancel = true
    else ui.modal('help')
  }

  function releaseAim() {
    aim = false
  }

  function clear() {
    if (game()) game().player.pendingShot = null
    keys.clear()
    releaseAim()
    held = pressed = cancel = crouch = run = reload = jump = slide = false
    item = drag = firstShot = null
    stick = {x: 0, y: 0}
    lift = 0
    $('knob').style.transform = ''
    ui.score(false)
  }

  function aimDown() {
    if (!ground()) return
    aim = true
    run = false
  }

  function fireDown() {
    if (!playing() || game().spectator || game().player.launchAt) return
    held = pressed = true
    if (ground()) {
      // Keep a quick click tied to the reticle even if both buttons are
      // released or the camera turns again before the next animation frame.
      rig.place(game(), aim)
      firstShot = {aimed: aim, target: rig.pick(game(), pixel()).point}
    }
  }

  // mousedown/up report individual buttons even when RMB and LMB overlap.
  // Never use the stale screen coordinates of a pointer-locked click.
  screen.oncontextmenu = event => event.preventDefault()
  screen.onmousedown = e => {
    if (!playing() || e.sourceCapabilities?.firesTouchEvents) return
    e.preventDefault()
    capture(true)
    if (e.button === 2 && ground()) aimDown()
    else if (e.button === 0 && !game().spectator) fireDown()
  }
  window.addEventListener('mouseup', e => {
    if (e.button === 2) releaseAim()
    if (e.button === 0) held = false
  })
  window.addEventListener('mousemove', e => {
    if (!playing() || e.sourceCapabilities?.firesTouchEvents) return
    if (captured()) looseAt = null
    else loose()
    rig.look(game(), e.movementX, e.movementY, aim)
  })
  document.addEventListener('pointerlockchange', () => {
    // The browser keeps the Esc press that frees the mouse to itself.
    looseAt = null
    // A free pointer is shown, or nobody knows where it went.
    screen.style.cursor = captured() ? '' : 'default'
    if (captured()) wasCaptured = true
    else if (wasCaptured) {
      wasCaptured = false
      // Another tab or window took the mouse: that is a pause, not the end of a flight.
      if (playing() && (document.hidden || document.hasFocus?.() === false)) ui.modal('help')
      else if (playing()) escape()
      else if (game()?.replay) cancel = true
    }
  })
  screen.onwheel = e => {
    e.preventDefault()
    if (ground() && !aim) rig.ground.range = clamp(rig.ground.range + Math.sign(e.deltaY) * 0.35, ranges.near, ranges.far)
  }

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const code = e.code
    if (code !== 'Escape') regain()
    if (code === 'Space') e.preventDefault()
    if (!game()) {
      if (code === 'Enter' && !e.repeat && e.target === document.body) $('deploy').click()
      return
    }
    if (code === 'Tab') {
      e.preventDefault()
      if (!e.repeat) ui.score(true)
      return
    }
    if (e.repeat) return
    if (game().replay) {
      if (code === 'Escape' || code === 'Enter') cancel = true
      return
    }
    if (game().winner !== null) return
    if (ui.paused) {
      if (['Escape', 'KeyM', 'KeyH'].includes(code)) ui.modal()
      return
    }
    keys.add(code)
    if (code === 'KeyM') ui.modal('map')
    if (code === 'KeyH') ui.modal('help')
    if (code === 'Escape') {
      escape()
    }
    if (code === 'KeyN') $('sound').click()
    if (code === 'KeyC' && ground()) {
      if (game().player.sprint) {
        slide = true
        crouch = false
      } else crouch = !crouch
    }
    if (code === 'KeyR' && ground()) reload = true
    if (code === 'Space' && ground()) {
      if (crouch && !game().player.act) crouch = false
      else {
        jump = true
        crouch = false
      }
    }
    if (code === 'KeyE' && game().player.flight) pressed = true
    if (game().spectator && /^Digit[1-4]$/.test(code)) chooseRole(game(), Object.keys(roles)[code[5] - 1])
    if (game().spectator && game().front && /^Digit[5-8]$/.test(code)) chooseZone(game(), zones(game(), game().player.team)[code[5] - 5].id)
    if (ground() && /^Digit[1-3]$/.test(code)) item = roles[game().player.role].items[+code[5] - 1]
  })
  window.addEventListener('keyup', e => {
    if (e.code === 'Tab') ui.score(false)
    keys.delete(e.code)
  })
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)

  const pad = $('stick')
  // A second finger never makes a click while the first one holds the stick,
  // so buttons act on touch. Click is left for the keyboard.
  function tap(el, act) {
    el.onpointerdown = e => {
      e.preventDefault()
      act(e)
    }
    el.onclick = e => { if (!e?.detail) act(e) }
  }
  function hold(el, down, up) {
    el.onpointerdown = e => {
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      down(e)
    }
    el.onlostpointercapture = el.onpointercancel = el.onpointerup = up
  }
  function joystick(e) {
    const box = pad.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2
    const radius = box.width * 0.36
    const max = Math.max(radius, Math.hypot(x, y))
    stick = {x: x / max, y: y / max}
    $('knob').style.transform = 'translate(' + stick.x * radius + 'px,' + stick.y * radius + 'px)'
  }
  hold(pad, joystick, () => {
    stick = {x: 0, y: 0}
    $('knob').style.transform = ''
  })
  pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) joystick(e) }
  screen.onpointerdown = e => {
    if (e.pointerType === 'mouse') return
    e.preventDefault()
    screen.setPointerCapture(e.pointerId)
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY}
  }
  screen.onpointermove = e => {
    if (e.pointerType === 'mouse' || drag?.id !== e.pointerId || !playing()) return
    rig.look(game(), e.clientX - drag.x, e.clientY - drag.y, aim, true)
    drag.x = e.clientX
    drag.y = e.clientY
  }
  screen.onlostpointercapture = () => { drag = null }
  hold($('trigger'), fireDown, () => { held = false })
  hold($('up'), () => { lift = 1 }, () => { lift = 0 })
  hold($('down'), () => { lift = -1 }, () => { lift = 0 })
  tap($('aim'), () => aim ? releaseAim() : aimDown())
  tap($('crouch'), () => { crouch = !crouch; run = false })
  tap($('jump'), () => {
    if (!ground()) return
    if (crouch) crouch = false
    else jump = true
  })
  tap($('run'), () => { run = !run; crouch = false })
  tap($('ammo'), () => { reload = true })
  $('cancel').onclick = $('skip').onclick = () => { cancel = true }
  tap($('inventory'), e => {
    const button = e.target.closest('button')
    if (button && !button.disabled && ground()) item = button.dataset.item
  })

  tap($('kits'), e => {
    const button = e.target.closest('button')
    if (!button || !playing()) return
    if (button.dataset.zone) chooseZone(game(), button.dataset.zone)
    else chooseRole(game(), button.dataset.role)
  })

  function sample(dt) {
    if (!ground() && aim) releaseAim()
    const dx = key('ArrowRight') - key('ArrowLeft'), dy = key('ArrowDown') - key('ArrowUp')
    if (playing() && (dx || dy)) rig.look(game(), dx * dt * 390, dy * dt * 310, aim)
    const input = {
      forward: key('KeyW') - key('KeyS') - stick.y,
      side: key('KeyD') - key('KeyA') + stick.x,
      up: key('KeyR') - key('KeyF') + lift,
      yaw: rig.ground.yaw, pitch: rig.ground.pitch, aimed: aim, jump, slide, run: run || key('ShiftLeft') || key('ShiftRight'),
      item, crouch, reload, cancel, pressed, fire: held || pressed, detonate: pressed
    }
    if (firstShot) Object.assign(input, firstShot)
    else if (input.fire && ground()) {
      rig.place(game(), aim)
      input.target = rig.pick(game(), pixel()).point
    }
    firstShot = null
    item = null
    reload = pressed = cancel = jump = slide = false
    return input
  }

  return {sample, clear, capture, pixel, get aiming() { return aim }}
}
