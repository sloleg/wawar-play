import {achievements, career, matchMedals, medals} from './medals.js'
import {remaining} from '../fpv.js'
import {updateSignal} from '../transmission.js'
import {roles, guns, teams, matchTime, netHealth, distance, siegeRange} from './rules.js'
import {tacticalMap} from './map.js'
import {maps} from './worlds.js'

export const $ = id => document.getElementById(id)
const svg = name => '<svg><use href="#' + name + '"/></svg>'
const pic = name => '<img src="ui-' + name + '.webp" alt="">'
const icons = {rifle:pic('rifle'), pistol:pic('pistol'), fpv:pic('drone'), kit:pic('medkit'), shield:pic('armor'), mine:pic('mine'), grenade:pic('grenade')}
const labels = {rifle:'АК-12', pistol:'Пистолет', aid:'Лечение', fpv:'Кейс FPV', mine:'Мина', grenade:'Граната'}
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const mobile = matchMedia('(pointer:coarse)').matches
const markup = (el, html) => { if (el.dataset.last !== html) { el.innerHTML = html; el.dataset.last = html } }
const teamName = u => '<b style="color:' + teams[u.team].color + '">' + u.name + '</b>'

const strength = (game, team) => Math.ceil(100 * game.bases[team].hp / game.bases[team].full) + '%'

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

const profile = career()
const badge = id => '<img alt="" src="medal-' + id + '.webp">'
const ranks = ['Бронза', 'Серебро', 'Золото']
function progress(totals, before) {
  return Object.entries(achievements).map(([id, [title, icon, steps]]) => {
    const n = totals[id], old = before?.[id]
    if (old === n) return ''
    const goal = steps.find(step => step > n) ?? steps[2]
    const levels = steps.map((step, i) => {
      if (before && !(old < step && n >= step)) return ''
      return '<span class="' + (n >= step ? 'earned' : '') + '">' + ranks[i] + ' ' + step + '</span>'
    }).join('')
    // The results name only the steps taken in this battle.
    if (before && !levels) return ''
    return '<div class="rank">' + badge(icon) + '<div><b>' + title + '</b> · ' +
      (before ? old + ' → ' + n : n >= goal ? n + ' · Золото' : n + ' / ' + goal) +
      '<progress value="' + Math.min(n, goal) + '" max="' + goal + '"></progress>' + levels + '</div></div>'
  }).join('')
}

function summary(book) {
  const list = Object.entries(book.counts).map(([id, n]) =>
    '<div>' + badge(id) + medals[id][0] + ' × ' + n + ' · +' + medals[id][1] * n + '</div>').join('')
  return '<strong>Личные очки за медали · ' + book.points + '</strong><div class="earnedList">' +
    (list || 'Без медалей') + '</div>' + progress(book.totals, book.before)
}

// names: the maps on offer. load(name) brings a map, it runs only when the battle button is pressed.
export function lobby(names = Object.keys(maps), load = async () => {}) {
  $('achievements').onclick = () => {
    $('ranks').innerHTML = progress(profile.totals)
    $('career').showModal()
  }
  $('back').onclick = () => $('career').close()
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
        ? 'Коснитесь малого прицела для точной стрельбы. От бедра пули разлетаются шире.'
        : role.hint
    }
    $('roles').appendChild(button)
    if (key === selected) button.click()
  }
  let map = 'farm', loading = false
  try { map = localStorage.getItem('battle-map') || map } catch {}
  if (!names.includes(map)) map = 'farm'
  $('maps').hidden = names.length < 2
  function mark() {
    for (const child of $('maps').children) child.setAttribute('aria-pressed', child.dataset.map === map)
    $('sector').textContent = maps[map].title.toUpperCase() + ' \u00a0/\u00a0 СЕКТОР ' + maps[map].sector
    $('size').textContent = maps[map].size + ' × ' + maps[map].size
  }
  for (const [key, item] of Object.entries(maps)) {
    const button = document.createElement('button')
    button.dataset.map = key
    button.innerHTML = '<strong>' + item.title + '</strong><small>' + item.note + '</small>'
    button.onclick = () => {
      if (loading) return
      map = key
      mark()
      try { localStorage.setItem('battle-map', key) } catch {}
    }
    $('maps').appendChild(button)
  }
  mark()
  let bar
  const deploy = busy => {
    loading = busy
    $('deploy').disabled = busy
    $('deploy').innerHTML = busy ? 'Загрузка…' : 'В бой' + svg('arrow')
    $('progress').hidden = !busy
    clearInterval(bar)
    if (!busy) return
    // The number of files is not known beforehand: the bar slows down towards the end.
    const files = () => performance.getEntriesByType('resource').length
    const first = files(), since = performance.now()
    const step = () => $('progress').style.setProperty('--progress',
      Math.round(96 * (1 - Math.exp(-(files() - first) / 90 - (performance.now() - since) / 9000))) + '%')
    step()
    bar = setInterval(step, 120)
  }
  return {
    start(start) {
      deploy(false)
      $('deploy').onclick = async () => {
        if (loading) return
        deploy(true)
        try {
          await load(map)
          start(selected, $('lobby').dataset.period)
        } catch (error) {
          console.error(error)
          $('description').textContent = 'Карта не загрузилась. Нажмите «В бой» ещё раз. ' + error.message
        }
        deploy(false)
      }
    }
  }
}

export function makeUI(world, rig, start) {
  let map, place, book, remainingTime, previousRun
  const feed = []
  let noticeUntil = 0, nextMap = 0, nextScore = 0
  const ui = {game: null, paused: false, show, modal, score, update, begin, event, awards, clear: () => {}, capture: () => {}, home: () => {}}
  function show(world) {
    place = world
    map = world.tactical ??= tacticalMap(world)
    $('map').querySelector('span').innerHTML = world.title.split(' ').at(-1).toUpperCase() + ' <kbd>M</kbd>'
  }
  if (world) show(world)
  // The name and the gear of the role the player has now.
  function equip(player) {
    const role = roles[player.role]
    $('inventory').innerHTML = role.items.map((item,i) => '<button data-item="' + item + '"><small>' + (i + 1) +
      '</small>' + icons[item === 'aid' ? 'kit' : item] + '<span></span></button>').join('')
    $('name').textContent = role.title
  }
  function begin(game) {
    book = matchMedals(game.player, profile)
    remainingTime = 0
    previousRun = -1
    $('medal').hidden = true
    ui.game = game
    ui.paused = false
    $('lobby').hidden = $('modal').hidden = true
    $('hud').hidden = false
    feed.length = nextMap = nextScore = noticeUntil = 0
    equip(game.player)
    game.notice = 'Сбейте сетку северного опорника'
    ui.clear()
    ui.capture(true)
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
    ui.capture(!type)
    if (!type) return
    const result = type === 'result'
    $('close').hidden = result
    $('resume').textContent = result ? 'Ещё бой' : 'Продолжить'
    $('heading').textContent = result ? g.winner ? 'Поражение' : 'Победа' : type === 'map' ? place.title + ' · ' + place.sector : 'Штурм ' + g.units.length / 2 + ' × ' + g.units.length / 2
    const brief = '<p>Сбейте сетку у северного опорника. Нужно восемь попаданий из АК-12 с расстояния до 15 м или взрыв гранаты рядом с сеткой.</p>' +
      '<p>После этого атакуйте опорник с 15 м или направьте к нему FPV: дрон наносит основной урон. Бой длится до 15 минут, потом побеждает тот, чей опорник целее.</p><p>Дальность пистолета — ' + guns.pistol.range + ' м, автомата — ' + guns.rifle.range + ' м.</p>'
    if (result) {
      $('content').innerHTML = '<p>' + (g.bases[1 - g.winner].hp ? 'Время вышло. Прочность опорников: Юг ' + strength(g, 0) + ', Север ' + strength(g, 1) : (g.winner ? 'Южный' : 'Северный') + ' опорник разрушен за ' + clock(g.time)) + '.</p>' + summary(book) + standings(g)
    } else if (type === 'map') {
      $('content').innerHTML = brief + '<canvas id="big" width="720" height="720"></canvas>'
      map($('big'), g, rig.controller(g), true)
    } else {
      const rows = mobile ? [
        ['Слева', 'Движение'], ['Свайп', 'Обзор'], ['Малый прицел', 'Прицелиться'],
        ['Большой прицел', 'Огонь / подрыв'], ['Взлёт / снижение и посадка', '+ / −']
      ] : [
        ['Движение / бег', 'WASD / Shift'], ['Присесть', 'C'], ['Прыжок', 'Пробел'], ['Обзор', 'Мышь / стрелки'], ['Дальность камеры', 'Колесо'],
        ['Прицел / огонь', 'ПКМ / ЛКМ'], ['Снаряжение', '1 · 2 · 3'], ['Перезарядка', 'R'],
        ['Полёт', 'WASD'], ['Взлёт / снижение и посадка', 'R / F'], ['Подрыв здесь', 'ЛКМ / E'], ['Карта / счёт', 'M / Tab'], ['Звук', 'N'], ['Пауза и мышь', 'Esc']
      ]
      $('content').innerHTML = brief + '<p>' + roles[g.player.role].hint +
        '</p><dl>' + rows.map(([a,b]) => '<dt>' + a + '</dt><dd>' + b + '</dd>').join('') + '</dl>'
    }
  }

  function awards(dt, play) {
    const g = ui.game
    book.finish(g.winner)
    if (g.replay && !g.replay.shown) return
    const run = book.streak
    if (run !== previousRun) {
      previousRun = run
      const goal = [3,5,8,12].find(n => n > run) ?? 12
      const filled = Math.min(run, goal)
      $('dots').textContent = run ? 'Серия ' + run + '  ' + '●'.repeat(filled) + '○'.repeat(goal - filled) : ''
    }
    remainingTime -= dt
    if (remainingTime > 0) return
    const el = $('medal'), id = book.next(g.time)
    if (!id) {
      if (!el.hidden) el.hidden = true
      return
    }
    el.hidden = false
    el.innerHTML = badge(id) + '<b>' + medals[id][0] + '</b>'
    remainingTime = mobile ? 1.1 : 1.6
    play()
  }

  function event(e) {
    book.event(e, ui.game.time)
    if (e.type === 'spawn' && e.actor === ui.game.player) equip(e.actor)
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
      $('status').querySelector('time').textContent = clock(Math.max(0, Math.ceil(matchTime - t)))
      for (const [i, el] of Array.from($('status').querySelectorAll('.base')).entries()) {
        const percent = Math.ceil(100 * g.bases[i].hp / g.bases[i].full) + '%'
        el.querySelector('b').textContent = percent
        el.style.setProperty('--hp', percent)
        const net = Math.ceil(100 * g.bases[i].net / netHealth)
        el.querySelector('small em').textContent = net ? 'Под сеткой' : 'Сетка сбита'
        el.querySelector('small span').textContent = net ? net + '%' : ''
        el.style.setProperty('--net', net + '%')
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
    $('kits').hidden = !g.spectator
    if (g.spectator) {
      const next = p.nextRole ?? p.role
      markup($('kits'), '<b>Кем вернуться в бой?</b>' + Object.entries(roles).map(([key, role], i) =>
        '<button data-role="' + key + '" aria-pressed="' + (key === next) + '"><small>' + (i + 1) + '</small>' + icons[role.icon] +
        '<strong>' + role.title + '</strong></button>').join(''))
    }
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
    markup($('bullets'), '<b>' + p.ammo[p.weapon] + '</b>' + pic('ammo') + (p.reloadAt ? 'Смена…' : guns[p.weapon].title) + '<kbd>R</kbd>')
    markup($('health'), svg('cross') + '<i style="--hp:' + p.hp / roles[p.role].health * 100 + '%"></i>' + Math.ceil(p.hp) +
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
    const siege = g.bases[1].net ? 'Сбейте сетку · АК-12 или граната' : p.role === 'pilot' ? 'Сетка сбита · Бейте дроном' : 'Сетка сбита · Прикройте оператора'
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
    ui.home()
  }
  $('full').hidden = !document.fullscreenEnabled
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  return ui
}
