import {remaining} from '../fpv.js'
import {updateSignal} from '../transmission.js'
import {roles, guns, teams, fortHealth, netHealth, distance, siegeRange} from './rules.js'
import {tacticalMap} from './map.js'
import {maps} from './worlds.js'

export const $ = id => document.getElementById(id)
const svg = name => '<svg><use href="#' + name + '"/></svg>'
const art = paths => '<svg viewBox="0 0 80 46">' + paths + '</svg>'
const icons = {
  ...window.gear,
  shield: art('<path fill="#8d9a89" d="M40 1 59 8 56 29 40 45 24 29 21 8Z"/><path fill="#343f3b" d="M40 5 55 11 52 27 40 40 28 27 25 11Z"/><path fill="#c6bd92" d="M40 8 52 13 50 25 40 36Z"/><path fill="#647253" d="M40 8 28 13 30 25 40 36Z"/>'),
  pistol: art('<path fill="#555e60" d="M12 9H71V22H45L37 29H29L26 42H10L17 20H12Z"/><path fill="#a5abad" d="M12 8H71V14H12Z"/><path fill="#262b2c" d="M19 21H31L25 40H13Z"/><path fill="#121619" d="M33 21H42L37 26H32Z"/>'),
  mine: art('<ellipse fill="#252921" cx="40" cy="27" rx="26" ry="12"/><ellipse fill="#75835a" cx="40" cy="23" rx="26" ry="11"/><ellipse fill="#363f2b" cx="40" cy="21" rx="15" ry="7"/><ellipse fill="#d3b362" cx="40" cy="18" rx="10" ry="4"/>'),
  grenade: art('<ellipse fill="#72805a" cx="39" cy="28" rx="14" ry="16"/><path stroke="#354231" stroke-width="2" d="M27 21H51M26 28H52M27 35H51M34 14V42M44 14V42"/><path fill="#9a9d97" d="M32 6H49L59 24 55 26 46 12H32Z"/><circle fill="none" stroke="#d3aa5e" stroke-width="2" cx="30" cy="8" r="6"/>')
}
const labels = {rifle:'АК-12', pistol:'Пистолет', aid:'Лечение', fpv:'Кейс FPV', mine:'Мина', grenade:'Граната'}
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const mobile = matchMedia('(pointer:coarse)').matches
const markup = (el, html) => { if (el.dataset.last !== html) { el.innerHTML = html; el.dataset.last = html } }
const teamName = u => '<b style="color:' + teams[u.team].color + '">' + u.name + '</b>'

function standings(game) {
  return teams.map((team, i) => {
    const list = game.units.filter(u => u.team === i).sort((a,b) => b.kills - a.kills || a.deaths - b.deaths)
    const total = list.reduce((sum, u) => sum + u.kills, 0)
    return '<table><thead><tr><th style="color:' + team.color + '">' + team.name.toUpperCase() + ' · ' + total +
      '</th><th>Убийства</th><th>Смерти</th><th>По базе</th></tr></thead><tbody>' +
      list.map(u => '<tr class="' + (u === game.player ? 'self' : '') + '"><td>' + u.name +
        (u === game.player ? ' · Вы' : '') + ' <small>' + (u.role === 'fox' ? 'Врач' : roles[u.role].title) + '</small></td><td>' +
        u.kills + '</td><td>' + u.deaths + '</td><td>' + u.damage + '</td></tr>').join('') + '</tbody></table>'
  }).join('')
}

export function lobby() {
  let selected = 'assault'
  const periods = Array.from($('daylight').children)
  function choosePeriod(period) {
    $('lobby').dataset.period = period
    for (const button of periods) button.setAttribute('aria-pressed', button.dataset.period === period)
  }
  for (const button of periods) button.onclick = () => choosePeriod(button.dataset.period)
  choosePeriod('day')
  for (const [key, role] of Object.entries(roles)) {
    const button = document.createElement('button')
    const stats = '<span class="stats">' + svg('cross') + role.health + (role.armor ? ' ◆ ' + role.armor : '') + '</span>'
    button.innerHTML = icons[role.icon] + stats + '<strong>' + role.title + '</strong><small>' + role.gear + '</small>'
    button.onclick = () => {
      selected = key
      for (const child of $('roles').children) child.setAttribute('aria-pressed', child === button)
      $('description').textContent = mobile && key === 'assault'
        ? 'Коснитесь малого прицела для точной стрельбы. Сверху пули разлетаются шире.'
        : role.hint
    }
    $('roles').appendChild(button)
    if (key === selected) button.click()
  }
  let map = 'farm', change = null, loading = false
  try { map = localStorage.getItem('battle-map') || map } catch {}
  if (!maps[map]) map = 'farm'
  function mark() {
    for (const child of $('maps').children) child.setAttribute('aria-pressed', child.dataset.map === map)
    $('sector').textContent = maps[map].title.toUpperCase() + ' \u00a0/\u00a0 СЕКТОР ' + maps[map].sector
  }
  for (const [key, item] of Object.entries(maps)) {
    const button = document.createElement('button')
    button.dataset.map = key
    button.innerHTML = '<strong>' + item.title + '</strong><small>' + item.note + '</small>'
    button.onclick = () => choose(key)
    $('maps').appendChild(button)
  }
  mark()
  const deploy = busy => {
    loading = busy
    $('deploy').disabled = busy
    $('deploy').innerHTML = busy ? 'Загрузка…' : 'В бой' + svg('arrow')
  }
  async function choose(key) {
    if (key === map || loading) return
    const old = map
    map = key
    mark()
    if (!change) return
    deploy(true)
    try {
      await change(key)
      try { localStorage.setItem('battle-map', key) } catch {}
    } catch (error) {
      console.error(error)
      map = old
      mark()
      await change(old)
      $('description').textContent = 'Карта не загрузилась. ' + error.message
    }
    deploy(false)
  }
  return {
    map: () => map,
    only(key) {
      map = key
      mark()
      $('maps').hidden = true
    },
    start(start, open) {
      change = open
      $('progress').hidden = true
      deploy(false)
      $('deploy').onclick = () => start(selected, $('lobby').dataset.period)
    }
  }
}

export function makeUI(world, rig, start) {
  let map, place
  const feed = []
  let noticeUntil = 0, nextMap = 0, nextScore = 0
  const ui = {game: null, paused: false, show, modal, score, update, begin, event, clear: () => {}}
  function show(world) {
    place = world
    map = world.tactical ??= tacticalMap(world)
    $('map').querySelector('span').innerHTML = world.title.split(' ').at(-1).toUpperCase() + ' <kbd>M</kbd>'
  }
  show(world)
  function begin(game) {
    ui.game = game
    ui.paused = false
    $('lobby').hidden = $('modal').hidden = true
    $('hud').hidden = false
    feed.length = nextMap = nextScore = noticeUntil = 0
    const role = roles[game.player.role]
    $('inventory').innerHTML = role.items.map((item,i) => '<button data-item="' + item + '"><small>' + (i + 1) +
      '</small>' + icons[item === 'aid' ? 'kit' : item] + '<span></span></button>').join('')
    $('name').textContent = role.title
    game.notice = 'Сбейте сетку северного опорника'
    ui.clear()
  }

  function score(show) {
    $('scoreboard').hidden = !show || !ui.game || ui.paused || !!ui.game.replay
    if (!$('scoreboard').hidden) markup($('table'), standings(ui.game))
  }

  function modal(type) {
    const g = ui.game
    if (!g || g.replay || (!type && g.winner !== null)) return
    ui.clear()
    ui.paused = !!type
    $('modal').hidden = !type
    if (!type) return
    const result = type === 'result'
    $('close').hidden = result
    $('resume').textContent = result ? 'Ещё бой' : 'Продолжить'
    $('heading').textContent = result ? g.winner ? 'Поражение' : 'Победа' : type === 'map' ? place.title + ' · ' + place.sector : 'Штурм 4 × 4'
    const brief = '<p>Сбейте сетку у северного опорника. Нужно восемь попаданий из АК-12 с расстояния до 15 м или взрыв гранаты рядом с сеткой.</p>' +
      '<p>После этого атакуйте опорник с 15 м или направьте к нему FPV. Для последних 20% урона рядом нужен боец вашей команды.</p><p>Дальность пистолета — ' + guns.pistol.range + ' м, автомата — ' + guns.rifle.range + ' м.</p>'
    if (result) {
      $('content').innerHTML = '<p>' + (g.winner ? 'Южный' : 'Северный') + ' опорник разрушен за ' + clock(g.time) + '.</p>' + standings(g)
    } else if (type === 'map') {
      $('content').innerHTML = brief + '<canvas id="big" width="720" height="720"></canvas>'
      map($('big'), g, rig.controller(g), true)
    } else {
      const rows = mobile ? [
        ['Слева', 'Движение'], ['Свайп', 'Обзор'], ['Малый прицел', 'Прицелиться'],
        ['Большой прицел', 'Огонь / подрыв'], ['Взлёт / снижение и посадка', '+ / −']
      ] : [
        ['Движение / бег', 'WASD / Shift'], ['Присесть', 'C'], ['Прыжок', 'Пробел'], ['Обзор', 'СКМ / стрелки'],
        ['Прицел / огонь', 'ПКМ / ЛКМ'], ['Снаряжение', '1 · 2 · 3'], ['Перезарядка', 'R'],
        ['Полёт', 'WASD'], ['Взлёт / снижение и посадка', 'R / F'], ['Подрыв здесь', 'ЛКМ / E'], ['Карта / счёт', 'M / Tab']
      ]
      $('content').innerHTML = brief + '<p>' + roles[g.player.role].hint +
        '</p><dl>' + rows.map(([a,b]) => '<dt>' + a + '</dt><dd>' + b + '</dd>').join('') + '</dl>'
    }
  }

  function event(e) {
    if (e.type === 'breach') ui.game.notice = e.team ? 'Сетка сбита · Опорник открыт для FPV' : 'Наша сетка разрушена'
    if (e.type === 'kill') {
      feed.unshift({at: ui.game.time, text: teamName(e.source) + '<span>' + labels[e.weapon] + '</span>' + teamName(e.target)})
      feed.length = Math.min(feed.length, 3)
      if (e.source === ui.game.player) ui.game.notice = 'Устранён · ' + e.target.name
    }
    if (e.type === 'heal' && e.actor === ui.game.player) ui.game.notice = 'Отряд вылечен'
  }

  function telemetry(flight, pilot) {
    const {charge, signal, pos} = flight
    const power = Math.ceil(charge)
    const seconds = remaining(charge)
    $('percent').textContent = power + '%'
    $('endurance').textContent = clock(seconds)
    $('battery').style.setProperty('--charge', power + '%')
    $('battery').classList.toggle('low', charge <= 20)
    $('battery').classList.toggle('landed', flight.landed)
    updateSignal($('link'), signal)
    $('away').textContent = Math.round(pos.distanceTo(pilot.pos)) + ' м'
    const warning = charge <= 20 && !flight.landed ? 'Низкий заряд' : ''
    if ($('flightWarning').textContent !== warning) $('flightWarning').textContent = warning
  }

  function update() {
    const {game: g} = ui
    const p = g.player, t = g.time, air = p.flight || g.spectator
    if (t - g.bases[0].hurtAt < 0.2 && t > noticeUntil && !g.notice) g.notice = 'Южный опорник под огнём!'
    if (t - g.bases[1].hurtAt < 0.2 && t > noticeUntil && !g.notice) {
      g.notice = g.bases[1].net ? 'Сетка повреждена' : 'Северный опорник повреждён'
    }
    if (g.notice) {
      $('notice').textContent = g.notice
      noticeUntil = t + 2.2
      g.notice = null
    }
    if (t > noticeUntil && $('notice').textContent) $('notice').textContent = ''
    const piloting = !!p.flight && !g.replay && g.winner === null
    const entering = piloting && !$('hud').classList.contains('piloting')
    $('hud').classList.toggle('piloting', piloting)
    $('hud').classList.toggle('playback', !!g.replay)
    $('replay').hidden = !g.replay
    if (g.replay) {
      const impact = g.replay.intercepted ? 'Сетка защитила опорник' : 'Удар FPV'
      $('notice').textContent = g.replay.elapsed < g.replay.impactAt ? '' : impact + ' · Убийств ' + g.replay.kills
      noticeUntil = 0
      return
    }
    if (g.winner !== null && !ui.paused) return modal('result')
    if (entering || t >= nextMap) {
      if (piloting) telemetry(p.flight, p)
      nextMap = t + 0.1
      map($('mini'), g, rig.controller(g))
      $('status').querySelector('time').textContent = clock(t)
      for (const [i, el] of Array.from($('status').querySelectorAll('.base')).entries()) {
        const percent = Math.ceil(100 * g.bases[i].hp / fortHealth) + '%'
        el.querySelector('b').textContent = percent
        el.style.setProperty('--hp', percent)
        const net = Math.ceil(100 * g.bases[i].net / netHealth)
        el.querySelector('small span').textContent = net ? net + '%' : 'сбита'
        el.classList.toggle('breached', !net)
      }
      markup($('feed'), feed.filter(e => t - e.at < 5).map(e => '<div>' + e.text + '</div>').join(''))
    }
    if (!$('scoreboard').hidden && t >= nextScore) {
      nextScore = t + 0.25
      markup($('table'), standings(g))
    }
    $('ground').hidden = !!air
    $('air').hidden = !air
    $('trigger').hidden = !!g.spectator
    if (air) {
      if (g.spectator) $('telemetry').textContent = 'Возрождение · ' + Math.ceil(p.returnAt - t) + ' с  /  ' + air.pos.y.toFixed(1) + ' м'
      if (g.spectator) $('guide').textContent = mobile ? 'Стик · ± высота · Наблюдение' : 'WASD · R / F высота · Наблюдение'
      else if (p.flight.landed) $('guide').textContent = mobile ? '+ Взлёт · Прицел — подрыв' : 'R Взлёт · ЛКМ Подрыв'
      else $('guide').textContent = mobile ? 'Стик · + Взлёт · − Посадка' : 'WASD · R Подъём · F Снижение и посадка · ЛКМ Подрыв'
      $('cancel').hidden = !!g.spectator
      return
    }
    $('aim').classList.toggle('on', p.aimed)
    $('run').classList.toggle('on', p.sprint)
    $('crouch').classList.toggle('on', p.crouch)
    markup($('bullets'), '<b>' + p.ammo[p.weapon] + '</b>' + (p.reloadAt ? 'Смена…' : guns[p.weapon].title) + '<kbd>R</kbd>')
    markup($('health'), svg('cross') + '<i style="--hp:' + p.hp / roles[p.role].health * 100 + '%"></i>' + p.hp +
      (p.armor ? '<span>◆ ' + p.armor + '</span>' : ''))
    for (const button of $('inventory').children) {
      const key = button.dataset.item
      const cooldown = Math.ceil((key === 'aid' ? p.healAt : key === 'fpv' ? p.droneAt : 0) - t)
      const count = key === 'mine' ? p.mines : key === 'grenade' ? p.grenades : null
      const caption = labels[key] + (cooldown > 0 ? ' ' + cooldown + 'с' : count !== null ? ' ×' + count : '')
      button.classList.toggle('on', p.throwing ? key === 'grenade' : p.weapon === key)
      button.disabled = cooldown > 0 || count === 0 || !!p.launchAt
      if (button.lastElementChild.textContent !== caption) button.lastElementChild.textContent = caption
    }
    const siege = g.bases[1].net ? 'Сбейте сетку · АК-12 или граната' : 'Огонь по опорнику!'
    const hint = p.launchAt ? 'Открываем кейс…' : p.throwing ? 'ЛКМ · Бросить гранату' :
      distance(p.pos, g.bases[1].pos) <= siegeRange ? siege : 'ПКМ  Прицел　 ЛКМ  Огонь　 Tab  Счёт　 H  Помощь'
    if ($('hint').textContent !== hint) $('hint').textContent = hint
  }
  $('scores').onclick = () => score(true)
  $('hideScore').onclick = () => score(false)
  $('map').onclick = () => modal('map')
  $('help').onclick = () => modal('help')
  $('close').onclick = () => modal()
  $('resume').onclick = () => ui.game.winner === null ? modal() : start(ui.game.player.role, $('lobby').dataset.period)
  $('leave').onclick = () => {
    ui.clear()
    ui.game = null
    $('modal').hidden = $('hud').hidden = true
    $('lobby').hidden = false
  }
  $('full').hidden = !document.fullscreenEnabled
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  return ui
}
