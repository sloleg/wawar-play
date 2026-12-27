import {Vector3} from './three.js'
import {Climb} from './op-climb.js'
import clips from './op-climbs.js'
// Over an obstacle on one hand, or up on it: the frames that matter in the recordings and the way they cover.
// These frames belong to the skeleton of rig.js, which only the falls are taken from now.
export const PASS = 1.15
export const OVER = {
  over: {name: 'vault_one', from: 0, last: 9, plant: 16, land: 27, to: 30, top: 0.8, free: 26},
  climb: {name: 'climb_wall', from: 11, stand: [36, 54], to: 54, top: 2.12, free: 50}
}
export const SLIDE = {from: 1, to: 41, rate: 1.25}
// Metres gone in every frame of the slide, thirty a second.
const SLID = [0, 0.179, 0.357, 0.53, 0.697, 0.859, 1.016, 1.172, 1.327, 1.482, 1.637, 1.792, 1.946, 2.1, 2.252, 2.401,
    2.548, 2.692, 2.833, 2.97, 3.104, 3.233, 3.358, 3.479, 3.594, 3.705, 3.811, 3.914, 4.015, 4.113, 4.206,
    4.295, 4.379, 4.46, 4.538, 4.617, 4.698, 4.781, 4.868, 4.959, 5.055, 5.157, 5.265, 5.38, 5.5, 5.625, 5.752]
const FPS = 30
const pick = (list, f) => { const i = Math.max(0, Math.min(Math.floor(f), list.length - 2)), u = Math.min(f - i, 1); return list[i] * (1 - u) + list[i + 1] * u }

// The size of the soldier the recordings are fitted to: thigh, shin, ankle over the ground, hips over the legs, metres.
export const BUILD = {legs: [0.3984, 0.3777], leg: 0.7761, ankle: 0.1216, hipUp: 0.0261}
// How fast he is taken to come in, whatever he does: every crossing goes at one tempo.
const TEMPO = 4

// ob: {d: metres to its face, h: its top above the feet, deep, yaw: straight at it, as the rules count it, after: the ground behind it above the feet, up}
let made = 0
export function beginPass(ob, pos) {
  const n = new Vector3(Math.sin(ob.yaw), 0, Math.cos(ob.yaw)), edge = pos.clone().addScaledVector(n, -ob.d), over = edge.clone().addScaledVector(n, -(ob.deep + 0.45))
  edge.y += ob.h
  over.y = pos.y + ob.after
  const climb = new Climb({edge, n, h: ob.h, depth: ob.deep, over, floor: over.y, canOver: !ob.up, canStand: !!ob.up}, pos, TEMPO, clips, BUILD)
  return {...ob, id: ++made, climb}
}
// Moves `pos` along; true when he stands on his feet again. `go`: he runs on, so the end of the recording is left out.
export function stepPass(o, dt, pos, go = true) {
  const c = o.climb
  c.step(dt, go)
  pos.copy(c.world(c.pose().root))
  return c.done
}
export const beginSlide = () => ({slide: true, id: ++made, f: SLIDE.from})
// Metres made in this step, or null at the end.
export function stepSlide(o, dt) {
  const from = o.f
  o.f = Math.min(o.f + dt * FPS * SLIDE.rate, SLIDE.to)
  return from >= SLIDE.to ? null : pick(SLID, o.f) - pick(SLID, from)
}
