import {Vector3} from '../three.js'
import {accuracy} from '../aim.js'

export const roles = {
  assault: {
    title: 'Спецназ', icon: 'rifle', health: 100, armor: 0, speed: 3.7,
    grenades: 2,
    items: ['rifle', 'pistol', 'grenade'], gear: 'Автомат · Пистолет · Гранаты',
    hint: 'Удерживайте ПКМ для точной стрельбы. От бедра и на бегу пули разлетаются шире. Граната сбивает сетку опорника сразу.'
  },
  pilot: {
    title: 'FPV-оператор', icon: 'fpv', health: 70, armor: 0, speed: 3.6,
    items: ['pistol', 'fpv'], gear: 'Пистолет · FPV-дрон',
    hint: 'Заряда хватит до 90 с полёта. Для посадки зависните и удерживайте снижение. На земле заряд сохраняется.'
  },
  heavy: {
    title: 'Брузер', icon: 'shield', health: 100, armor: 150, speed: 3.05, grenades: 3,
    items: ['pistol', 'mine', 'grenade'], gear: 'Пистолет · Мины · Гранаты',
    hint: 'Заходите с фланга. Ставьте мины на пути врага и бросайте гранаты в группы.'
  },
  fox: {
    title: 'Лиса', icon: 'kit', health: 90, armor: 0, speed: 3.6,
    items: ['pistol', 'aid'], gear: 'Пистолет · Аптечка',
    hint: 'Лечите себя и союзников в радиусе 6 м. Аптечка восстанавливается за минуту.'
  }
}

// Metres per second of a run or a sprint, the same for the player and for bots of that role.
export const pace = (role, sprint) => roles[role].speed * (sprint ? 1.62 : 1)

// Who fights on each side. The first four are the roles the player chooses from.
export const squad = Object.keys(roles)
export const platoon = [...squad, 'assault', 'heavy', 'assault']

// `fort` is the damage of one round to the walls of a stronghold, `damage` to people and nets.
// A round to the head counts this many times.
export const headshot = 2
export const guns = {
  rifle: {title: 'АК-12', size: 30, damage: 29, fort: 4, range: 95, interval: 0.13, reload: 1.95},
  pistol: {title: 'Пистолет', size: 12, damage: 35, fort: 2, range: 18, interval: 0.29, reload: 1.45}
}

// How much the walls of a stronghold lose to each blast: the drone is the weapon against them.
export const fortBlast = {fpv: 800, grenade: 80, mine: 80}
// Degrees of spread in a battle. Tighter from the hip than in the mission, to shoot on the move.
export const aiming = {
  rifle: {...accuracy.rifle, hip: 0.82, run: 0.54, climb: 0.22, most: 1.6},
  pistol: {...accuracy.pistol, hip: 1.2, run: 0.9, climb: 0.38, most: 1.4}
}

export const teams = [
  {name: 'Юг', color: '#a0cecc', names: ['Гром', 'Сыч', 'Вал', 'Лиса', 'Тихий', 'Бор', 'Рысь']},
  {name: 'Север', color: '#e37356', names: ['Кедр', 'Шмель', 'Барс', 'Искра', 'Волк', 'Гранит', 'Ястреб']}
]
export const forts = [1, -1].map((sign, base) => ({
  base, x: base ? 1 : 0, z: sign * 42, w: 8.1, d: 4.6, h: 3.3, a: 0, turn: base * Math.PI, material: 'metal'
}))
// The stove and the crates behind a stronghold stop feet and bullets.
export const campBoxes = (fort, level = () => 0) => [[-3.6, 3.75, 0.62, 0.62, 1.04], [3.3, 3.75, 1.85, 1, 0.4]].map(([u, v, w, d, h]) => {
  const c = Math.cos(fort.turn), s = Math.sin(fort.turn), x = fort.x + u * c + v * s, z = fort.z + v * c - u * s, y = level(x, z)
  return {x, z, y, low: y - 0.3, w, d, h, a: fort.turn, material: h > 1 ? 'metal' : 'wood', camp: true}
})
// A battle lasts no longer than this. Most end in about ten minutes, when a stronghold falls. The nets never fall by themselves.
export const matchTime = 15 * 60
export const fortHealth = 5600
export const netHealth = guns.rifle.damage * 8
export const netSize = {w: 11, d: 8.6, h: 5.6}
export const siegeRange = 15
export {flightTime} from '../fpv.js'
export const healCooldown = 60
export const healing = 65
export const healRadius = 6
export const respawnDelay = deaths => 5 + (deaths - 1) * 3
// The player waits no longer than this and heals by himself after a pause without damage.
export const playerRespawn = 11
export const recovery = {after: 4, rate: 15}

export const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const bearing = (a, b) => Math.atan2(a.x - b.x, a.z - b.z)
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const forward = (yaw, pitch = 0) => vec(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
export const enemies = (game, actor) => game.units.filter(u => u.team !== actor.team && u.hp > 0)

// Friendly nets leave the launch area clear. The opposing net is a solid
// target for the sight, shots, blasts and drone even on the rotated island.
export function attackSurfaces(game, actor) {
  const fort = game.bases[1 - actor.team]
  return fort.net ? {land: game.nav.land, firstHit: (a,b,r) => game.nav.firstHit(a,b,r,fort.cover)} : game.nav
}
