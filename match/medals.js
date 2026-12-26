// Points also set the order of pending announcements. They never enter battle state.
export const medals = {
  first: ['Первая кровь', 50],
  quick2: ['Двойное убийство', 30],
  quick3: ['Тройное убийство', 60],
  quick4: ['Четверное убийство', 100],
  streak3: ['Серия из 3', 40],
  streak5: ['Серия из 5', 75],
  streak8: ['Серия из 8', 125],
  streak12: ['Серия из 12', 200],
  head: ['В голову', 15],
  grenade: ['Убийство гранатой', 20],
  mine: ['Убийство миной', 20],
  fpv: ['Убийство дроном', 20],
  blast: ['Двое одним взрывом', 80],
  revenge: ['Месть', 25],
  stop: ['Серия врага прервана', 45],
  breach: ['Сетка сбита', 70],
  strike: ['Удар FPV по штабу', 35],
  destroy: ['Штаб уничтожен', 250]
}

export const achievements = {
  kills: ['Убийства', 'quick2', [10, 50, 200]],
  heads: ['Убийства в голову', 'head', [3, 15, 50]],
  best: ['Лучшая серия', 'streak8', [3, 5, 12]],
  nets: ['Сбитые сетки', 'breach', [1, 5, 20]],
  damage: ['Урон штабам с FPV', 'strike', [370, 1850, 7400]],
  forts: ['Разрушенные штабы', 'destroy', [1, 3, 10]],
  wins: ['Победы', 'win', [1, 5, 20]]
}

const key = 'rubezh-assault-v1'
export function career(storage) {
  let data
  try {
    storage ??= globalThis.localStorage
    data = JSON.parse(storage?.getItem(key))
  } catch {}
  const totals = {}
  for (const id of Object.keys(achievements)) {
    const n = data?.version === 1 && data.totals?.[id]
    totals[id] = Number.isSafeInteger(n) && n >= 0 ? n : 0
  }
  function save() {
    try { storage?.setItem(key, JSON.stringify({version: 1, totals})) } catch {}
  }
  return {totals, save}
}

export function matchMedals(player, profile) {
  const {totals, save} = profile
  const before = {...totals}, counts = {}, fresh = []
  let pending = []
  const runs = new Map(), seen = new WeakSet(), explosions = new WeakMap()
  let first = true, revenge, last = -Infinity, quick = 0, finished = false, points = 0
  function award(id) {
    counts[id] = (counts[id] || 0) + 1
    points += medals[id][1]
    fresh.push(id)
  }
  // One event shows one medal, the dearest. The rest are counted and wait for the results.
  function announce(time) {
    if (!fresh.length) return
    const id = fresh.sort((a, b) => medals[b][1] - medals[a][1])[0]
    fresh.length = 0
    pending = pending.filter(m => m.id !== id)
    pending.push({id, time})
    pending.sort((a, b) => medals[b.id][1] - medals[a.id][1])
  }
  // Old news is not worth a banner in the middle of the next fight.
  function next(time) {
    pending = pending.filter(m => time - m.time < 4)
    return pending.shift()?.id
  }
  function kill({source, target, weapon, part, blast, posthumous}, time) {
    if (!source || !target || source.team === target.team) return
    const stopped = runs.get(target) >= 3
    runs.delete(target)
    const run = posthumous ? 0 : (runs.get(source) || 0) + 1
    runs.set(source, run)
    if (target === player) {
      revenge = source
      last = -Infinity
    }
    const opening = first
    first = false
    if (source !== player) return
    totals.kills++
    totals.best = Math.max(totals.best, run)
    if (opening) award('first')
    if (stopped) award('stop')
    if (target === revenge) {
      award('revenge')
      revenge = null
    }
    quick = time - last <= 4 + 1e-9 ? quick + 1 : 1
    last = time
    if (quick >= 2 && quick <= 4) award('quick' + quick)
    if ([3,5,8,12].includes(run)) award('streak' + run)
    if (part === 'head') {
      totals.heads++
      award('head')
    }
    if (['grenade','mine','fpv'].includes(weapon)) {
      award(weapon)
      if (blast) {
        const n = (explosions.get(blast) || 0) + 1
        explosions.set(blast, n)
        if (n === 2) award('blast')
      }
    }
    save()
  }
  function event(e, time) {
    record(e, time)
    announce(e.time ?? time)
  }
  function record(e, time) {
    if (finished || seen.has(e)) return
    if (e.type === 'spawn') {
      // A mine may have killed somebody while its owner was down.
      runs.delete(e.actor)
      if (e.actor === player) last = -Infinity
      return
    }
    if (e.type === 'kill') {
      seen.add(e)
      return kill(e, e.time ?? time)
    }
    if (e.source !== player || e.team !== 1 - player.team) return
    if (e.type === 'breach' && !counts.breach) {
      totals.nets++
      award('breach')
    } else if (e.type === 'fortHit' && e.weapon === 'fpv' && Number.isSafeInteger(e.amount) && e.amount > 0) {
      totals.damage += e.amount
      award('strike')
    } else if (e.type === 'destroy' && !counts.destroy) {
      totals.forts++
      award('destroy')
    } else return
    seen.add(e)
    save()
  }
  function finish(winner) {
    if (finished || winner == null) return
    finished = true
    if (winner === player.team) {
      totals.wins++
      save()
    }
  }
  return {event, finish, counts, before, totals, next,
    get streak() { return runs.get(player) || 0 },
    get points() { return points }}
}
