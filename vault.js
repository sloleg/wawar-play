// Over an obstacle on one hand, or up on it: the frames that matter in the recordings and the way they cover.
// The rules of the battle move the soldier by these tables, rig.js shows the same frames. All go at one tempo.
export const PASS = 1.15
export const OVER = {
  over: {name: 'vault_one', from: 0, last: 9, plant: 16, land: 27, to: 30, top: 0.8, free: 26},
  climb: {name: 'climb_wall', from: 11, stand: [36, 54], to: 54, top: 2.12, free: 50}
}
export const SLIDE = {from: 1, to: 41, rate: 1.25}
// Metres gone and the height of the hips in every frame, thirty a second.
const WAY = {
  vault_one: [0, 0.139, 0.275, 0.404, 0.526, 0.641, 0.752, 0.859, 0.963, 1.064, 1.165, 1.267, 1.372, 1.482, 1.597,
    1.719, 1.848, 1.983, 2.121, 2.257, 2.39, 2.519, 2.644, 2.769, 2.895, 3.025, 3.158, 3.293, 3.429, 3.567,
    3.712, 3.865, 4.017, 4.156, 4.274, 4.375],
  climb_wall: [0, 0.143, 0.288, 0.436, 0.584, 0.73, 0.87, 1.003, 1.131, 1.256, 1.379, 1.498, 1.613, 1.723, 1.825, 1.918,
    1.998, 2.065, 2.119, 2.162, 2.199, 2.232, 2.263, 2.293, 2.323, 2.35, 2.375, 2.398, 2.42, 2.441, 2.46,
    2.477, 2.493, 2.508, 2.523, 2.539, 2.554, 2.57, 2.585, 2.601, 2.617, 2.635, 2.654, 2.674, 2.694, 2.715,
    2.736, 2.757, 2.777, 2.796, 2.812, 2.825, 2.835, 2.842, 2.848],
  slide: [0, 0.179, 0.357, 0.53, 0.697, 0.859, 1.016, 1.172, 1.327, 1.482, 1.637, 1.792, 1.946, 2.1, 2.252, 2.401,
    2.548, 2.692, 2.833, 2.97, 3.104, 3.233, 3.358, 3.479, 3.594, 3.705, 3.811, 3.914, 4.015, 4.113, 4.206,
    4.295, 4.379, 4.46, 4.538, 4.617, 4.698, 4.781, 4.868, 4.959, 5.055, 5.157, 5.265, 5.38, 5.5, 5.625, 5.752]
}
const HIPS = [0.863, 0.837, 0.811, 0.787, 0.763, 0.741, 0.737, 0.747, 0.765, 0.801, 0.858, 0.948, 1.042, 1.123, 1.198,
    1.271, 1.338, 1.403, 1.478, 1.557, 1.635, 1.717, 1.796, 1.871, 1.942, 2.007, 2.067, 2.124, 2.178, 2.23,
    2.287, 2.338, 2.385, 2.427, 2.469, 2.513, 2.557, 2.587, 2.611, 2.632, 2.651, 2.668, 2.682, 2.696, 2.71,
    2.723, 2.734, 2.735, 2.726, 2.712, 2.694, 2.674, 2.654, 2.636, 2.625]
const FPS = 30
const ease = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t))
const pick = (list, f) => { const i = Math.max(0, Math.min(Math.floor(f), list.length - 2)), u = Math.min(f - i, 1); return list[i] * (1 - u) + list[i + 1] * u }

// ob: {d: metres to its face, h: its top above the feet, deep, yaw: straight at it, as the rules count it, after: the ground behind it above the feet, up}
let made = 0
export function beginPass(ob, pos) {
  const P = ob.up ? OVER.climb : OVER.over, way = WAY[P.name]
  let from = P.from, best = 9
  for (let f = P.from; f <= (ob.up ? 40 : P.last); f += 0.5) {
    const e = Math.abs(ob.up ? pick(HIPS, f) - 0.93 - P.top + ob.h : pick(way, P.plant) - pick(way, f) - ob.d - ob.deep / 2)
    if (e < best) [best, from] = [e, f]
  }
  const s0 = pick(way, from), near = ob.up ? ob.d + 0.3 : ob.d + ob.deep / 2
  return {...ob, id: ++made, f: from, from, s0, near, way: ob.up ? near : Math.max(pick(way, P.to) - s0, ob.d + ob.deep + 0.45), gone: 0, x: pos.x, z: pos.z, base: pos.y}
}
// Moves `pos` along; true when he stands on his feet again.
export function stepPass(o, dt, pos) {
  const P = o.up ? OVER.climb : OVER.over, way = WAY[P.name]
  o.f = Math.min(o.f + dt * FPS * PASS, P.to)
  const s = pick(way, o.f) - o.s0, whole = pick(way, P.to) - o.s0, hit = pick(way, P.plant ?? P.to) - o.s0
  const gone = o.up ? s + (o.way - whole) * ease((o.f - o.from) / Math.min(P.to - 6 - o.from, 9))   // to the edge first, then up
    : s < hit ? o.near * s / Math.max(0.3, hit) : o.near + (s - hit) * (o.way - o.near) / Math.max(0.3, whole - hit)
  o.gone = Math.max(o.gone, gone)
  pos.x = o.x - Math.sin(o.yaw) * o.gone
  pos.z = o.z - Math.cos(o.yaw) * o.gone
  pos.y = o.base + (o.up ? o.h * ease((o.f - P.stand[0]) / (P.stand[1] - P.stand[0])) : o.after * ease((o.f - P.plant) / (P.land - P.plant)))
  // the head is over the edge long before the feet
  if (o.up) o.eye = o.base + o.h * ease((o.f - o.from) / (P.stand[0] - o.from))
  return o.f >= P.to - 1e-6
}
export const beginSlide = () => ({slide: true, id: ++made, f: SLIDE.from})
// Metres made in this step, or null at the end.
export function stepSlide(o, dt) {
  const from = o.f
  o.f = Math.min(o.f + dt * FPS * SLIDE.rate, SLIDE.to)
  return from >= SLIDE.to ? null : pick(WAY.slide, o.f) - pick(WAY.slide, from)
}
