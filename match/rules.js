import {Vector3} from '../three.js'

export const roles = {
  assault: {
    title: 'Спецназ', icon: 'rifle', health: 100, armor: 0, speed: 4.1,
    items: ['rifle', 'pistol'], gear: 'Автомат · Пистолет',
    hint: 'Удерживайте ПКМ для точной стрельбы. От бедра, на бегу и в длинной очереди пули разлетаются шире.'
  },
  pilot: {
    title: 'FPV-оператор', icon: 'fpv', health: 70, armor: 0, speed: 4,
    items: ['pistol', 'fpv'], gear: 'Пистолет · FPV-дрон',
    hint: 'Заряда хватит до 90 с полёта. Для посадки зависните и удерживайте снижение. На земле заряд сохраняется.'
  },
  heavy: {
    title: 'Брузер', icon: 'shield', health: 100, armor: 150, speed: 3.35,
    items: ['pistol', 'mine', 'grenade'], gear: 'Пистолет · Мины · Гранаты',
    hint: 'Заходите с фланга. Ставьте мины на пути врага и бросайте гранаты в группы.'
  },
  fox: {
    title: 'Лиса', icon: 'kit', health: 90, armor: 0, speed: 4,
    items: ['pistol', 'aid'], gear: 'Пистолет · Аптечка',
    hint: 'Лечите себя и союзников в радиусе 6 м. Аптечка восстанавливается за минуту.'
  }
}

export const guns = {
  rifle: {title: 'АК-12', size: 30, damage: 29, range: 95, interval: 0.13, reload: 1.95},
  pistol: {title: 'Пистолет', size: 12, damage: 23, range: 18, interval: 0.29, reload: 1.45}
}

export const teams = [
  {name: 'Юг', color: '#a0cecc', names: ['Гром', 'Сыч', 'Вал', 'Лиса']},
  {name: 'Север', color: '#e37356', names: ['Кедр', 'Шмель', 'Барс', 'Искра']}
]
export const forts = [1, -1].map((sign, base) => ({
  base, x: base ? 1 : 0, z: sign * 42, w: 5.2, d: 3.6, h: 3, a: 0, turn: base * Math.PI, material: 'metal'
}))
export const fortHealth = 1200
export const netHealth = guns.rifle.damage * 8
export const netSize = {w: 7.2, d: 5.4, h: 4.65}
export const siegeRange = 15
export {flightTime} from '../fpv.js'
export const healCooldown = 60
export const healing = 65
export const healRadius = 6
export const remoteFloor = fortHealth * 0.2
export const respawnDelay = deaths => 5 + (deaths - 1) * 3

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
