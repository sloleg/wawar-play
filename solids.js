// What stops feet, rounds and drones, measured on the models. The layout keeps one
// plain box for a thing: trees, grass and the tactical map are placed by it. Here
// that box becomes the parts one really sees: a shelter one can stand in, a trunk
// under a water tank, a bonnet lower than the cab.
// A part: centre u, v, size w, d, h, height of its bottom y. `over` parts hang above
// the ground or stand on another part: they stop rounds and drones, never the walk.
const part = (u, v, w, d, h, y = 0, over = y > 0) => ({u, v, w, d, h, y, over})

const floors = [3.38, 6.23, 9.1, 11.96]
const block = [
  part(0, 0, 20.04, 9.2, 14.45), part(-2, -0.7, 4, 2.6, 1.25, 14.45),
  // The block looks the same from both sides: a porch under a canopy, two rows of balconies.
  ...[1, -1].flatMap(k => [
    part(-1.67 * k, 5.18 * k, 2.7, 1.2, 0.24), part(-1.67 * k, 5.18 * k, 2.8, 1.16, 0.18, 2.23),
    ...floors.flatMap(y => [-5, 5].map(u => part(u, 5.08 * k, 2.94, 1, 1.16, y)))
  ])
]
const house = [
  part(0, 0, 10.72, 7.72, 3.65), part(0, 0, 10.9, 5.4, 0.65, 3.65), part(0, 0, 10.9, 3, 0.65, 4.3), part(0, 0, 10.9, 1.1, 0.35, 4.95)
]
const hull = [part(0, 0, 2.96, 7.7, 1.5), part(0, 0.4, 2.3, 6.8, 0.52, 1.5), part(0, -0.85, 0.86, 1.5, 0.33, 2.02)]
const shapes = {
  block, house, ruin: house, apc: hull, wreck: hull,
  barn: [
    part(0, 0, 8.74, 15.64, 4.35), part(0, 0, 6.4, 15.8, 0.65, 4.35), part(0, 0, 3.8, 15.8, 0.65, 5), part(0, 0, 1.4, 15.8, 0.5, 5.65)
  ],
  garages: [part(0, 0, 14.26, 5.82, 3)],
  tower: [
    part(0, 0, 3.42, 3.42, 0.42), part(0, 0, 2.44, 2.44, 11.7), part(0, 1.6, 0.7, 0.8, 10),
    part(0, 0, 3.4, 3.4, 1.4, 10.3), part(0, 0, 4.5, 4.5, 4.5, 11.7)
  ],
  stop: [
    part(0, -0.75, 4.5, 0.16, 2.7), part(-2.18, -0.18, 0.18, 1.28, 2.7), part(2.18, -0.18, 0.18, 1.28, 2.7),
    part(0, -0.32, 3.5, 0.5, 0.67), part(0, 0.04, 4.75, 2.14, 0.24, 2.69)
  ],
  truck: [part(0, 1.92, 3.18, 4.04, 3.4), part(0, -1.12, 3.18, 2.06, 3), part(0, -3.05, 3.18, 1.8, 2.22)],
  // The radar truck stands across, its bonnet towards -u, sandbags on both sides.
  fort: [
    part(1, 0, 6.2, 3.3, 3.1), part(-3.08, 0, 1.96, 3.3, 2.25),
    ...[-2.05, 2.05].flatMap(v => [part(-1.5, v, 4.4, 0.6, 1), part(2.65, v, 2.2, 0.6, 1)])
  ],
  fence: [part(0, 0, 0.2, 2.55, 1.08)]
}
// The five loads that stand for a crate on the island, see swap() in nature.js.
const loads = [
  [part(0, 0, 1.62, 1.15, 1.15)],
  [part(0, 0, 1.5, 1.16, 1.1)],
  [part(0, 0, 1.36, 1.06, 0.74), part(0.05, 0.02, 1.02, 0.56, 0.41, 0.74)],
  [part(0, 0, 1.6, 1.15, 1.1)],
  [part(0, 0, 1.38, 1.18, 1.15)]
]

export function fit(b) {
  const kind = b.base != null ? 'fort' : b.kind
  const same = (w, d) => [{...b, w: b.w * w, d: b.d * d}]
  if (kind === 'tree' && b.w > 0.4) return [{...b, w: 0.3, d: 0.3}]
  // Loose things were given 86% of their size.
  if (kind === 'scrap' || kind === 'barrel') return same(1.1, 1.1)
  const parts = kind === 'crate' && b.n !== undefined ? loads[b.n % 5] : shapes[kind]
  if (!parts) return [b]
  const c = Math.cos(b.a), s = Math.sin(b.a), y = b.y ?? 0
  return parts.map(p => ({
    ...b, x: b.x + p.u * c + p.v * s, z: b.z - p.u * s + p.v * c, w: p.w, d: p.d, h: p.h, y: y + p.y,
    low: p.y ? y + p.y : b.low ?? y, over: p.over
  }))
}
