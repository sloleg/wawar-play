// How the soldier moves. The recordings lead: their own speed carries him, starts, stops and turns are
// played as filmed. From one recording to another the pose goes on by inertia (the difference dies out),
// a foot that stands keeps its place on the ground, the weapon looks at the target.
import * as T from './three.js'
import {V, Q, M, UP, FPS, clamp, wrap, ease, damp, clips, hold, count, blank, sample, path, skeleton, fingers} from './pose.js'
import {OVER, PASS, SLIDE} from './vault.js'

const EIGHT = ['f', 'fl', 'l', 'bl', 'b', 'br', 'r', 'fr'], eight = p => EIGHT.map(d => p + d)
export const SETS = {
  rifle: {
    calm: {idle: 'idle', gaits: [['walk_f'], ['run_f'], ['sprint_f']]},      // one actor, one pack: his steps fit each other
    fight: {idle: 'idle_aim', gaits: [eight('walk_'), eight('run_')]},
    low: {idle: 'cr_idle', gaits: [eight('cr_')]},
    lowFight: {idle: 'cr_aim', gaits: [eight('cr_')]},
    start: null, stop: ['stop_run_aim', 'stop_run_aim'], back: 'turn180_run', arms: 'run_f', spin: ['turn_l', 'turn_r'], spinLow: ['crturn_l', 'crturn_r']
  }
}
// The pistol. On aim both hands are on it, and he goes by its own recordings ahead, back and to the sides; only the slanting ways
// have the legs of the rifleman. Running with nothing to shoot at he holds it in one hand and works with both arms (`lone`).
const ring = (p, own) => EIGHT.map(d => own[d] ?? p + d)
SETS.pistol = {
  ...SETS.rifle, arms: null, hands: [['p_idle', 0], ['p_walk', 2], ['p_run', 3.8]],
  calm: {idle: 'p_idle', gaits: [['p_walk'], ['u_run3'], ['u_sprint']], band: [0.1, 0.25]},
  fight: {idle: 'p_idle', gaits: [ring('walk_', {f: 'p_walk', l: 'p_strafe', b: 'p_walk_backward', r: 'p_strafe2'}), ring('run_', {f: 'p_run', b: 'p_run_backward'})]}
}
const LONE = {u_run3: 1, u_sprint: 1}
const GAIT = {walk: 0, run: 1, sprint: 2}
const HALF = 0.085, STIFF = 2 * Math.LN2 / HALF       // the difference between two recordings halves in this time
const GRAVITY = 12.5, LEAP = 4.4

export function createRig({root, joints, by, gun, pistol, mags, muzzle, size = 1, handguard = 0, seed = 1.3}) {
  const sk = skeleton(root, joints, by, size), grip = fingers(sk, by), {at, turnOf, setTurn, bend, placed} = sk
  const first = blank(), rest = {}, small = {hand: M(), grip: M()}, long = {hand: hold.hand.clone(), grip: hold.grip.clone()}
  long.grip.elements[14] += handguard
  root.updateMatrixWorld(true)
  for (const o of [gun, pistol, mags.rifle, mags.pistol]) o.matrixAutoUpdate = false
  root.attach(gun); root.attach(pistol)
  sk.local(() => {
    rest.head = turnOf(by.Head); rest.chest = turnOf(by.Spine1).invert()
    rest.toe = at(by.LeftToeBase).y; rest.foot = at(by.LeftFoot).y
  })
  const plain = {}
  sk.local(() => { for (const s of ['Left', 'Right']) for (const n of ['Hand', 'Arm']) plain[s + n] = {q: by[s + n].quaternion.clone(), axis: (n === 'Hand' ? by[s + 'Hand'] : by[s + 'ForeArm']).position.clone().normalize()} })
  // The pistol: straight ahead when the recording aims it.
  sample(first, [['p_idle', 1, 0]]); sk.apply(first)
  sk.local(() => {
    const R = placed(by.RightHand), o = V().setFromMatrixPosition(hold.hand).applyMatrix4(R)
    small.hand.copy(R).invert().multiply(M().makeTranslation(o.x, o.y, o.z)).multiply(M().makeTranslation(0, 0.028, -0.006))
    small.grip.copy(small.hand).invert().multiply(R.clone().invert()).multiply(placed(by.LeftHand))
  })
  if (hold.small) { small.hand.copy(hold.small.hand); small.grip.copy(hold.small.grip) }   // set by hand, better than filmed
  const target = blank(), pose = blank(), last = blank(), older = blank(), side = blank()
  // the dying difference: a turn vector and its speed for every joint, then the hips
  const off = {x: new Float64Array(count * 3 + 3), v: new Float64Array(count * 3 + 3), on: false}
  const self = {
    root, sk, foot: null, pos: V(), yaw: 0, vel: V(), vy: 0, ground: true, weapon: 'rifle', dead: null, aimed: 0, onAim: false, kick: 0, fall: null, snap, flinch, steps: [],
    mode: 'calm', once: null, phase: seed % 1, update, jump, pass, slide, shoot, equip, die, revive, muzzle: nozzle, reload, reloading: null, ready, released: false, palm: null, toss, throwing: null, swap: null, air: null, info: ''
  }
  let went = false, next = null, thrownK = 0, calm = 0, changed = 0, wasLow = false, handOn = 1, clock = seed * 1.31, deadFor = 0, waited = 0, climb = 0, quick = false, push_ = {x: 0, v: 0}, brace = 0, aside = 0, trunk = 0, lone = 0, jolt = {x: 0, z: 0, vx: 0, vz: 0}, dtLast = 1 / 60, fresh = true, weights = {}, feel = 0, turnRate = 0, lean = {f: 0, s: 0}, aim = {at: 0, yaw: 0, pitch: 0}, upper = null, upperK = 0, rest_ = 0
  const now = {f: new Float64Array(12), v: new Float64Array(12)}, was = new Float64Array(12)
  const foot = {Left: {held: null, off: V(), step: null}, Right: {held: null, off: V(), step: null}}

  self.foot = foot
  // ---- inertia
  const qa = Q(), qb = Q(), qc = Q()
  const vector = (q, o, i) => { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const s = Math.hypot(q.x, q.y, q.z), k = s < 1e-7 ? 2 : 2 * Math.atan2(s, q.w) / s; o[i] = q.x * k; o[i + 1] = q.y * k; o[i + 2] = q.z * k }
  const turned = (o, i, q) => { const a = Math.hypot(o[i], o[i + 1], o[i + 2]), s = a < 1e-7 ? 0.5 : Math.sin(a / 2) / a; return q.set(o[i] * s, o[i + 1] * s, o[i + 2] * s, Math.cos(a / 2)) }
  function carryOver(next, nextSoon) {          // the pose shown now goes on into another recording
    const a = [0, 0, 0], b = [0, 0, 0], h = count * 4
    for (let j = 0; j < count; j++) {
      const i = j * 4, k = j * 3
      vector(qa.fromArray(last, i).multiply(qb.fromArray(next, i).invert()), off.x, k)
      vector(qa.fromArray(last, i).multiply(qb.fromArray(older, i).invert()), a, 0)
      vector(qa.fromArray(nextSoon, i).multiply(qb.fromArray(next, i).invert()), b, 0)
      for (let e = 0; e < 3; e++) off.v[k + e] = clamp((a[e] - b[e]) / dtLast, -9, 9)
    }
    for (let e = 0; e < 3; e++) {
      off.x[count * 3 + e] = last[h + e] - next[h + e]
      off.v[count * 3 + e] = clamp((last[h + e] - older[h + e] - nextSoon[h + e] + next[h + e]) / dtLast, -1.5, 1.5)
    }
    off.on = true
  }
  function settle(dt) {
    if (!off.on) return
    const d = Math.exp(-STIFF * dt); let most = 0
    for (let i = 0; i < off.x.length; i++) {
      const j = off.v[i] + off.x[i] * STIFF
      off.x[i] = d * (off.x[i] + j * dt); off.v[i] = d * (off.v[i] - j * STIFF * dt)
      most = Math.max(most, Math.abs(off.x[i]), Math.abs(off.v[i]) * 0.1)
    }
    if (most < 1e-3) { off.on = false; off.x.fill(0); off.v.fill(0) }
  }

  // ---- the frame of a recording that is nearest to what the feet do now
  const spot = (c, i, e) => c.f[(c.loop ? (i + c.n - 1) % (c.n - 1) : clamp(i, 0, c.n - 1)) * 12 + e]
  function nearest(name, from, to, speed = null) {
    const c = clips[name]; let best = 1e9, at_ = from
    for (let i = from; i <= to; i++) {
      let cost = 0
      for (let e = 0; e < 12; e++) {
        const p = spot(c, i, e) - now.f[e], v = (spot(c, i + 1, e) - spot(c, i - 1, e)) * FPS / 2 - now.v[e]
        cost += p * p * (e % 3 === 1 ? 2 : 1) + v * v * 0.004
      }
      if (speed !== null) cost += (pace(c, i) - speed) ** 2 * 0.06
      if (cost < best) { best = cost; at_ = i }
    }
    return [at_ / FPS, best]
  }
  const pace = (c, i) => { const a = clamp(i, 1, c.n - 1) * 3; return Math.hypot(c.r[a] - c.r[a - 3], c.r[a + 1] - c.r[a - 2]) * FPS }

  // ---- which recordings are shown
  const kit = () => SETS[self.weapon], set = () => kit()[self.mode]
  function loops(speed, angle) {                // speed: metres a second, angle: course against the look, left is positive
    const s = set(), g = s.gaits.map(l => l.length === 1 ? [[l[0], 1]] : (() => { const u = ((angle / Math.PI * 4) % 8 + 8) % 8, i = Math.floor(u), f = u - i; return [[l[i], 1 - f], [l[(i + 1) % 8], f]] })())
    const v = g.map(l => l.reduce((a, [n, w]) => a + clips[n].speed * w, 0)), list = []
    let i = 0
    while (i < v.length && speed > v[i]) i++
    const lo = i ? v[i - 1] : 0, u_ = i === v.length ? 0 : clamp((speed - lo) / (v[i] - lo), 0, 1)
    // In a battle the speed of a role is set by the rules: near the filmed speed one recording goes alone, a little slower or faster.
    const u = led && i ? clamp((u_ - (s.band?.[0] ?? 0.15)) / (s.band?.[1] ?? 0.7), 0, 1) : u_
    if (!i) list.push([s.idle, 1 - u])
    else for (const [n, w] of g[i - 1]) list.push([n, w * (1 - u)])
    if (i < v.length && u > 0) for (const [n, w] of g[i]) list.push([n, w * u])
    return list
  }
  // The steps of all recordings go in time with each other, so their shares may flow from one to another.
  function glide(to, dt) {
    const m = new Map(list.map(([n]) => [n, 0])), k = 1 - Math.exp(-15 * dt)
    for (const [n, w] of to) m.set(n, (m.get(n) ?? 0) + w)
    const from = new Map(); for (const [n, w] of list) from.set(n, (from.get(n) ?? 0) + w)
    return [...m].map(([n, w]) => [n, (from.get(n) ?? 0) + (w - (from.get(n) ?? 0)) * k]).filter(l => l[1] > 2e-3)
  }
  const course = () => { const c = Math.cos(self.yaw), s = Math.sin(self.yaw); return Math.atan2(self.vel.x * c - self.vel.z * s, self.vel.x * s + self.vel.z * c) }
  const pace_ = () => Math.hypot(self.vel.x, self.vel.z) / (root.scale.x * size)
  let list = [], led = null
  function current() {
    if (self.once) return [[self.once.name, 1, self.once.t]]
    return list.filter(l => l[1] > 1e-3).map(([n, w]) => [n, w, clips[n].speed ? self.phase * clips[n].d : (clock + 1.7) % clips[n].d])
  }
  function switchTo(change) {                   // any jump from one recording to another goes through here
    change()
    if (fresh) return
    const t = clock, full = () => { sample(target, current()); raise(); layer(0); return target.slice() }, next = full(); let soon
    if (self.once) { const o = self.once.t; self.once.t += dtLast * self.once.rate; soon = full(); self.once.t = o }
    else { const p = self.phase; clock += dtLast; self.phase = (p + dtLast * rate()) % 1; soon = full(); self.phase = p; clock = t }
    carryOver(next, soon)
  }
  function rate() {
    let stride = 0
    for (const [n, w] of list) stride += clips[n].stride * w
    return stride > 0.05 ? clamp(pace_() / (stride * (1 - climb)), 0.7, 2.6) : 0
  }
  function play(name, t, kind, more = {}) { switchTo(() => { self.once = {name, t, kind, rate: 1, yaw: self.yaw, ...more} }) }
  function leave() {                            // back to the steps, on the foot that is down
    switchTo(() => {
      self.once = null; list = loops(pace_(), course())
      const lead = list.filter(l => clips[l[0]].speed).sort((a, b) => b[1] - a[1])[0]
      if (lead) self.phase = nearest(lead[0], 0, clips[lead[0]].n - 2)[0] / clips[lead[0]].d % 1
    })
  }

  function turnOnSpot(face, want) {
    const left = wrap(face - self.yaw) > 0
    play((want.crouch ? kit().spinLow : kit().spin)[left ? 0 : 1], SPIN[0] / FPS, 'spin', {rate: 1.35, end: SPIN[1] / FPS})
  }

  // ---- one frame
  function update(dt, want, world) {
    led = want.led ?? null                        // the battle moves him: {pos, x, z: velocity, hop, act}
    dt = Math.min(dt, led ? 0.16 : 0.05); clock += dt
    if (led) {
      // put to another place at once: the feet do not reach back for the old one
      if (Math.hypot(led.pos.x - self.pos.x, led.pos.z - self.pos.z) > 1.2) for (const f of [foot.Left, foot.Right]) { f.held = f.step = null; f.off.set(0, 0, 0); f.twist = f.lift = 0 }
      self.pos.copy(led.pos); if (!self.dead) self.vel.set(led.x, 0, led.z); if (fresh) { self.yaw = want.face; self.mode = 'calm'; turnRate = 0 }
    }
    const go = !self.dead && !!(want.x || want.z), dir = go ? Math.atan2(want.x, want.z) : 0, fight = !self.dead && !!want.fight
    const mode = want.crouch ? fight ? 'lowFight' : 'low' : fight ? 'fight' : 'calm'
    changing(dt)
    const o0 = V(self.pos.x, self.pos.y, self.pos.z), yaw0 = self.yaw
    changed = Math.max(0, changed - dt)
    if (want.crouch !== wasLow) { changed = 0.4; wasLow = want.crouch }
    // The dead has no stance: a change of it would put him back on his feet.
    if (mode !== self.mode && !self.dead) switchTo(() => {
      self.mode = mode
      if (self.once && !OWN[self.once.kind]) self.once = null
      if (!self.once) list = loops(pace_(), course())
    })
    const v = Math.hypot(self.vel.x, self.vel.z), face = fight ? Math.atan2(want.target.x - self.pos.x, want.target.z - self.pos.z) : go ? dir : want.face ?? self.yaw
    const gait = set().gaits[Math.min(want.walk ? 0 : want.sprint && !fight ? 2 : 1, set().gaits.length - 1)]
    let o = self.once
    // From standing he passes through the walk into the run, the back foot goes first.
    if (go && !went && !o && v < 0.3) self.phase = FIRST
    went = go
    // -- decisions
    if (o && !self.dead && !(o.kind === 'jump' || o.kind === 'pass')) {
      const c = clips[o.name], over = o.t >= (o.end ?? c.d) - 1e-3
      if (over) { leave() }
      else if (o.kind === 'stop' && go) leave()
      else if (o.kind === 'start' && (!go || Math.abs(wrap(dir - self.yaw)) > 1.9 || want.sprint && o.t > 0.45)) leave()
      else if (o.kind === 'back' && (!go || Math.abs(wrap(dir - o.to)) > 0.9)) leave()
      else if ((o.kind === 'spin' || o.kind === 'act') && go) leave()
    } else if (!o && !self.dead && self.ground) {
      if (led) { /* the rules start, stop and turn him */ }
      else if (self.mode === 'calm' && kit().start && go && v < 0.5 && !want.walk && Math.abs(wrap(dir - self.yaw)) < 2.2) play(kit().start, START.from / FPS, 'start', {end: START.to / FPS, rate: START.rate, arms: kit().arms})
      else if (!go && v > 2.4 && v < 4.8 && kit().stop && Math.abs(course()) < 0.5 && !want.crouch) {
        const name = kit().stop[fight ? 1 : 0], [t] = nearest(name, STOP[name][0], STOP[name][1], v)
        play(name, t, 'stop', {end: STOP[name][2] / FPS, rate: STOP[name][3]})
      } else if (go && v > 3 && self.mode === 'calm' && kit().back && Math.abs(wrap(dir - self.yaw)) > 2.2) {
        const [t] = nearest(kit().back, BACK[0], BACK[1], v)
        play(kit().back, t, 'back', {to: dir, end: BACK[2] / FPS, arms: kit().arms})
      } else if (fight && !go && v < 0.3 && Math.abs(wrap(face - self.yaw)) > 1) {
        turnOnSpot(face, want)
      }
    }
    o = self.once
    // -- the way over the ground
    if (led) guided(dt, o, go, dir, face, fight, v)
    else if (o && o.kind === 'pass') passing(dt, o)
    else if (o && o.kind !== 'jump') {
      const a = path(o.name, o.t), t = o.t + dt * o.rate, b = path(o.name, t); o.t = t
      if (o.kind === 'start' || o.kind === 'stop' && fight) self.yaw += clamp(wrap(face - self.yaw), -9 * dt, 9 * dt)
      let y = self.yaw
      if (o.kind === 'spin' || o.kind === 'back') {
        // the filmed turn is stretched or shortened to the wanted one
        if (o.base === undefined) {
          o.base = a[2]; o.whole = path(o.name, o.end ?? 99)[2] - a[2]
          let d = wrap((o.kind === 'back' ? o.to : face) - o.yaw); if (d * o.whole < 0) d += 2 * Math.PI * Math.sign(o.whole)
          o.part = o.kind === 'back' ? d / o.whole : clamp(d / o.whole, 0.6, 1.5)
        }
        self.yaw = o.yaw + (b[2] - o.base) * o.part
        y = self.yaw - b[2]                      // the frame in which the way was filmed
      }
      const s = Math.sin(y), c = Math.cos(y)
      // the recording looks along -Z: forward is -z, its left is -x
      const f = -(b[1] - a[1]) / dt, l = -(b[0] - a[0]) / dt
      if (o.slip === undefined) { o.slip = [self.vel.x - (s * f + c * l), self.vel.z - (c * f - s * l)] }
      const fade = Math.exp(-9 * dt); o.slip[0] *= fade; o.slip[1] *= fade
      self.vel.x = s * f + c * l + o.slip[0]; self.vel.z = c * f - s * l + o.slip[1]
    } else if (self.ground) {
      const top = go ? Math.max(...gait.map(n => clips[n].speed)) : 0
      if (fight) {
        self.yaw += go || v > 0.4 ? clamp(wrap(face - self.yaw) * (1 - Math.exp(-14 * dt)), -9 * dt, 9 * dt) : 0   // a body can't spin faster
        push(Math.sin(dir) * top, Math.cos(dir) * top, (go ? 20 : 18) * dt)
      } else {
        const d = go ? wrap(dir - self.yaw) : 0, most = v < 0.6 ? 12 : 8.5 - v * 0.5
        turnRate = damp(turnRate, clamp(d * 11, -most, most), 16, dt); self.yaw += turnRate * dt
        const speed = Math.max(0, v + clamp((go ? top * Math.max(0.25, Math.cos(clamp(d, -1.5, 1.5))) : 0) - v, -16 * dt, 15 * dt))
        push(Math.sin(self.yaw) * speed, Math.cos(self.yaw) * speed, 40 * dt)
      }
    }
    self.yaw = wrap(self.yaw)
    const over_ = o?.kind === 'pass'
    if (!over_ && !led) { self.pos.x += self.vel.x * dt; self.pos.z += self.vel.z * dt; world?.block?.(self.pos, o0) }
    if (dt > 0 && !over_ && !led) { const ax = (self.pos.x - o0.x) / dt, az = (self.pos.z - o0.z) / dt; if (Math.hypot(ax, az) < Math.hypot(self.vel.x, self.vel.z) - 0.05) { self.vel.x = ax; self.vel.z = az; if (o && o.kind !== 'spin' && o.kind !== 'jump' && Math.hypot(ax, az) < 0.6) leave() } }
    if (!over_ && !led) fly(dt, world, want)
    if (fight && !self.ground && self.once?.kind === 'jump') self.yaw = wrap(self.yaw + clamp(wrap(face - self.yaw) * (1 - Math.exp(-7 * dt)), -7 * dt, 7 * dt))
    // -- the pose
    if (!self.once) { list = glide(loops(pace_(), self.mode === 'calm' && !led ? 0 : course()), dt); self.phase = (self.phase + rate() * dt) % 1 } else if (self.once.arms || kit().hands) self.phase = (self.phase + 1.5 * dt) % 1
    sample(target, current()); raise()
    layer(dt)
    settle(dt)
    for (let j = 0; j < count; j++) { qa.fromArray(target, j * 4); if (off.on) qa.premultiply(turned(off.x, j * 3, qb)); qa.toArray(pose, j * 4) }
    for (let e = 0; e < 3; e++) pose[count * 4 + e] = target[count * 4 + e] + off.x[count * 3 + e]
    older.set(fresh ? pose : last); last.set(pose); dtLast = Math.max(dt, 1e-3)
    sk.apply(pose)
    root.position.copy(self.pos); root.rotation.y = wrap(self.yaw + Math.PI)
    sk.local(() => {
      ;['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].forEach((n, i) => { const p = at(by[n]).toArray(); for (let e = 0; e < 3; e++) { now.v[i * 3 + e] = fresh ? 0 : (p[e] - was[i * 3 + e]) / dtLast; now.f[i * 3 + e] = was[i * 3 + e] = p[e] } })
      if (self.dead && self.fall) { deadFor += dt; self.fall(dt); weapon(dt, want, false); quick = true; human(LEGS, dt); human(ARM, dt); human(HEAD, dt); human(WRIST, dt); quick = false; twists(dt); return }
      balance(dt, yaw0)
      feet(dt, world)
      human(LEGS, dt)
      shaken(dt)
      bow()
      weapon(dt, want, fight)
      human(ARM, dt); human(HEAD, dt)
      // Where the right hand comes later than asked, the weapon comes with it.
      if (human(WRIST, dt) && thrownK < 0.05) (self.weapon === 'pistol' ? pistol : gun).matrix.copy(placed(by.RightHand)).multiply((self.weapon === 'pistol' ? small : long).hand)
      twists(dt)
    })
    self.palm?.premultiply(root.matrixWorld)       // out of the soldier's own space into the world
    fresh = false
    self.info = self.once ? self.once.name : list.filter(l => l[1] > 0.05).map(l => l[0] + ' ' + Math.round(l[1] * 100) + '%').join(' + ')
  }
  // The rules of the battle have already moved him. Here he only turns, and takes the frame of the recording that belongs to a jump
  // or to an obstacle.
  function guided(dt, o, go, dir, face, fight, v) {
    if (self.dead) { if (o) o.t += dt * o.rate; return }
    const {hop, act} = led
    if (act) {
      if (o?.kind !== 'pass' && o?.kind !== 'slide' || o.act !== act.id) {
        self.reloading = self.throwing = null; self.air = null
        if (act.slide) play('slide', act.f / FPS, 'slide', {act: act.id})
        else play((act.up ? OVER.climb : OVER.over).name, act.f / FPS, 'pass', {act: act.id, P: act.up ? OVER.climb : OVER.over, ob: act, from: act.from, free: (act.up ? OVER.climb : OVER.over).free / FPS})
      }
      self.once.t = act.f / FPS; self.ground = !!act.slide
      if (!act.slide) self.yaw = wrap(self.yaw + clamp(wrap(act.yaw + Math.PI - self.yaw), -7 * dt, 7 * dt))
      return
    }
    if (o && (o.kind === 'pass' || o.kind === 'slide')) { self.ground = true; leave(); o = null }
    if (hop) {
      const a = self.air
      if (!a || hop.t < a.last - 0.05) {
        const c = Math.abs(course()), short = self.weapon === 'pistol', fall = hop.t >= hop.off
        const J = fall ? v > 2.6 ? JUMP.dropRun : JUMP.drop : v < 0.8 ? short ? JUMP.pistol : JUMP.stand : c > 2.2 ? JUMP.back : c > 1.1 ? JUMP.side : v < 2.6 ? JUMP.walk : short ? JUMP.pistolRun : JUMP.run
        self.air = {J, fall}; play(J.name, (fall ? J.top : J.from) / FPS, 'jump')
      }
      const A = self.air, J = A.J, from = A.fall ? J.top : J.off; A.last = hop.t
      if (self.once?.kind === 'jump') self.once.t = (hop.t < hop.off ? J.from + (J.off - J.from) * hop.t / hop.off
        : hop.t < hop.touch ? from + (J.touch - from) * (hop.t - hop.off) / (hop.touch - hop.off) : J.touch + (hop.t - hop.touch) * FPS) / FPS
      self.ground = hop.t < hop.off || hop.t >= hop.touch
    } else {
      self.ground = true
      if (self.air) { self.air = null; if (self.once?.kind === 'jump') leave() }
    }
    o = self.once
    if (o && o.kind !== 'jump') o.t += dt * o.rate
    else {
      // The rules turn him softly already. The body keeps up, a shot may follow at once; standing on aim he first twists in the waist.
      const d = wrap(face - self.yaw), far = Math.abs(d)
      waited = far > 0.3 ? waited + dt : 0
      if (!fight || go || v > 0.4 || !self.ground || far > 1) turnRate = 22
      else if (far > 0.6 || waited > 0.5) turnRate = Math.max(turnRate, 6)
      else if (far < 0.02) turnRate = 0
      if (turnRate) self.yaw += clamp(d * (1 - Math.exp(-34 * dt)), -turnRate * dt, turnRate * dt)
    }
  }
  function push(x, z, most) { const dx = x - self.vel.x, dz = z - self.vel.z, d = Math.hypot(dx, dz), k = d > most ? most / d : 1; self.vel.x += dx * k; self.vel.z += dz * k }

  // ---- obstacles. ob: {d: metres to its face, h: its top above the feet, deep, yaw: straight at it, after: the ground behind it above the feet}
  // The recording starts at the frame that fits the distance (over it) or the height (up on it); the rest is stretched.
  const hands_ = () => self.once && (self.once.kind === 'slide' || self.once.kind === 'pass' && self.once.t < self.once.free)
  const ahead = (name, f) => -path(name, f / FPS)[1], hipsOf = (name, f) => { sample(side, [[name, 1, f / FPS]]); return side[count * 4 + 1] }
  function pass(ob) {
    if (self.dead || !self.ground || self.once?.kind === 'pass' || self.once?.kind === 'slide') return false
    const v = Math.hypot(self.vel.x, self.vel.z), up = ob.up, P = up ? OVER.climb : OVER.over
    let from = P.from, best = 9
    if (up) { const want = 0.93 + P.top - ob.h; for (let f = P.from; f <= 40; f += 0.5) { const e = Math.abs(hipsOf(P.name, f) - want); if (e < best) { best = e; from = f } } }
    else for (let f = P.from; f <= P.last; f += 0.5) { const e = Math.abs(ahead(P.name, P.plant) - ahead(P.name, f) - ob.d - ob.deep / 2); if (e < best) { best = e; from = f } }
    const s0 = ahead(P.name, from), way = up ? ob.d + 0.3 : Math.max(ahead(P.name, P.to) - s0, ob.d + ob.deep + 0.45)
    const near = up ? way : ob.d + ob.deep / 2
    self.reloading = self.throwing = null; self.ground = false; self.air = null; self.vy = 0
    play(P.name, from / FPS, 'pass', {P, ob, from, s0, way, near, base: self.pos.y, x: self.pos.x, z: self.pos.z, gone: 0, free: P.free / FPS, rate: PASS})
    return true
  }
  // how high the hips are carried above the recording, so that the hands meet the real top
  function raise() {
    const o = self.once; if (o?.kind !== 'pass') return
    const f = o.t * FPS, P = o.P, up = o.ob.up
    target[count * 4 + 1] += up ? o.ob.h * (1 - ease(clamp((f - P.stand[0]) / (P.stand[1] - P.stand[0]), 0, 1))) - P.top
      : (o.ob.h - P.top) * ease(clamp((f - o.from) / (P.plant - 3 - o.from), 0, 1)) * (1 - ease(clamp((f - P.plant - 4) / (P.land - P.plant - 4), 0, 1)))
  }
  function passing(dt, o) {
    const P = o.P, last = o.gone; o.t = Math.min(o.t + dt * o.rate, P.to / FPS)
    const f = o.t * FPS, s = ahead(P.name, f) - o.s0, whole = ahead(P.name, P.to) - o.s0, hit = ahead(P.name, P.plant ?? P.to) - o.s0
    o.gone = o.ob.up ? s + (o.way - whole) * ease(clamp((f - o.from) / Math.min(P.to - 6 - o.from, 9), 0, 1))   // to the edge first, then up
      : s < hit ? o.near * s / Math.max(0.3, hit) : o.near + (s - hit) * (o.way - o.near) / Math.max(0.3, whole - hit)
    o.gone = Math.max(o.gone, last)
    const sx = Math.sin(o.ob.yaw), sz = Math.cos(o.ob.yaw), v = dt > 0 ? (o.gone - last) / dt : 0
    self.yaw += clamp(wrap(o.ob.yaw - self.yaw), -7 * dt, 7 * dt)
    self.pos.x = o.x + sx * o.gone; self.pos.z = o.z + sz * o.gone; self.vel.x = sx * v; self.vel.z = sz * v
    self.pos.y = o.base + (o.ob.up ? o.ob.h * ease(clamp((f - P.stand[0]) / (P.stand[1] - P.stand[0]), 0, 1)) : o.ob.after * ease(clamp((f - P.plant) / (P.land - P.plant), 0, 1)))
    if (f >= P.to - 1e-3) { self.pos.y = o.base + (o.ob.up ? o.ob.h : o.ob.after); self.ground = true; self.vy = 0; self.landed = 1.5; if (o.ob.up) { self.vel.x *= 0.3; self.vel.z *= 0.3 } leave() }
  }
  function slide() {
    if (self.dead || !self.ground || self.once && self.once.kind !== 'stop' || Math.hypot(self.vel.x, self.vel.z) < 4.6) return false
    self.reloading = self.throwing = null; play('slide', SLIDE.from / FPS, 'slide', {rate: SLIDE.rate, end: SLIDE.to / FPS}); return true
  }

  // ---- jump: the recording waits for the ground
  function jump() {
    if (self.dead || !self.ground || self.air) return false
    const v = Math.hypot(self.vel.x, self.vel.z), c = Math.abs(course()), short = self.weapon === 'pistol'
    const J = v < 0.8 ? short ? JUMP.pistol : JUMP.stand : c > 2.2 ? JUMP.back : c > 1.1 ? JUMP.side : v < 2.6 ? JUMP.walk : short ? JUMP.pistolRun : JUMP.run
    self.air = {J, t: 0, up: false}
    play(J.name, J.from / FPS, 'jump')
    return true
  }
  function fly(dt, world, want) {
    const floor = world?.floor?.(self.pos) ?? 0, a = self.air
    if (a && !a.up) { a.t += dt; self.once.t = (J => J.from + (J.off - J.from) * Math.min(1, a.t / J.pre))(a.J) / FPS; if (a.t >= a.J.pre) { a.up = true; a.t = 0; self.vy = a.J.leap ?? LEAP; self.ground = false } }
    if (!self.ground || self.pos.y > floor + 0.3) {   // a slope or a low step is walked down, not jumped
      self.ground = false; self.vy -= GRAVITY * dt; self.pos.y += self.vy * dt
      if (!a) { const J = Math.hypot(self.vel.x, self.vel.z) > 2.6 ? JUMP.dropRun : JUMP.drop; self.air = {J, t: 0, up: true, fall: true}; play(J.name, J.top / FPS, 'jump') }
      const A = self.air; A.t += dt
      const left = (self.vy + Math.sqrt(Math.max(0, self.vy ** 2 + 2 * GRAVITY * Math.max(0, self.pos.y - floor)))) / GRAVITY, from = A.fall ? A.J.top : A.J.off
      if (self.once?.kind === 'jump') self.once.t = (from + (A.J.touch - from) * A.t / (A.t + left + 1e-4)) / FPS
      if (self.pos.y <= floor) { self.pos.y = floor; self.landed = -self.vy; self.vy = 0; self.ground = true; A.down = 0 }
    } else {
      self.pos.y = floor
      if (a?.up) {
        a.down += dt; if (self.once?.kind === 'jump') self.once.t += dt
        const go = !!(want.x || want.z)
        if (a.down > (go ? a.J.go : a.J.stay)) { self.air = null; if (self.once?.kind === 'jump') leave() }
      } else if (!a) self.vy = 0
    }
  }

  // ---- overlays for the arms: reload, throw. The chest keeps the direction it has in the recording.
  function pistolArms() {
    const v = Math.hypot(self.vel.x, self.vel.z), h = kit().hands
    let i = 0
    while (i < h.length - 2 && v > h[i + 1][1]) i++
    const u = clamp((v - h[i][1]) / (h[i + 1][1] - h[i][1]), 0, 1)
    return [[h[i][0], 1 - u], [h[i + 1][0], u]].map(([n, w]) => [n, w, clips[n].speed ? self.phase * clips[n].d : (clock + 1.7) % clips[n].d])
  }
  const TRUNK = ['Hips', 'Spine', 'Spine1'].map(n => joints.indexOf(by[n])); let frame = null
  function turnFrame() { let q; sk.local(() => { q = turnOf(by.Hips).multiply(by.Hips.quaternion.clone().invert()) }); return q }
  // how far the chest of a pose is bent forward
  function lean_(p) {
    const q = (frame ??= turnFrame()).clone(); for (const j of TRUNK) q.multiply(qa.fromArray(p, j * 4))
    const up = V(0, 1, 0).applyQuaternion(q.multiply(rest.chest)); return Math.atan2(-up.z, up.y)
  }
  // The trunk bends, the face goes on looking ahead: down at the magazine a little, never up into the sky.
  function bow() {
    const X = V(1, 0, 0)
    if (Math.abs(trunk) > 0.003) for (const n of ['Spine', 'Spine1', 'Spine2']) bend(by[n], X, -trunk / 3)
    if (upperK < 0.01 || upper !== CHANGES[self.weapon].name) { if (Math.abs(trunk) > 0.003) { bend(by.Neck, X, trunk * 0.35); bend(by.Head, X, trunk * 0.5) } return }
    const f = V(0, 0, -1).applyQuaternion(turnOf(by.Head).multiply(rest.head.clone().invert())), pitch = Math.atan2(f.y, Math.hypot(f.x, f.z))
    const more = (clamp(pitch + Math.max(0, trunk) * 0.85, -0.3, -0.03) - pitch) * ease(upperK)
    bend(by.Neck, X, more * 0.4); bend(by.Head, X, more * 0.6)
  }
  const chestOf = () => self.once.kind === 'back' ? 0 : 0.6
  function layer(dt) {
    trunk = 0
    if (hands_() || self.dead) { upperK = 0; return }      // a fall is played whole, whatever he holds
    lone = self.once || !kit().hands ? 0 : ease(clamp((list.reduce((a, [n, w]) => a + (LONE[n] ? w : 0), 0) - 0.2) / 0.5, 0, 1))
    if (kit().hands) {
      // Crouching, or on the legs of the rifleman, the trunk bends with them half the way.
      const from = lean_(target), native = self.once ? 1 : list.reduce((a, [n, w]) => a + (n[0] === 'p' ? w : 0), 0)
      sample(side, pistolArms()); if (!self.once) trunk = (from - lean_(side)) * (1 - lone) * (1 - clamp(native, 0, 1)) * 0.5
      over(1 - lone, self.once?.kind === 'back' ? 0 : 1)
    }
    else if (self.once?.arms) { sample(side, [[self.once.arms, 1, self.phase * clips[self.once.arms].d]]); over(1, chestOf()) }
    const a = self.reloading ?? self.throwing
    if (a) {
      if (upper !== a.name) { upper = a.name; upperK = 0 }
      const rate = a.hold ? 2.6 : a.gone && a.after || a.rate, t = a.t + dt * rate * FPS
      a.t = a.hold ? Math.min(t, a.hold) : t; upper = a.name; rest_ = a.t / FPS
      if (self.once?.kind === 'act') self.once.rate = rate
      if (a === self.throwing && !a.hold && a.t >= THROW.release && !a.gone) a.gone = self.released = true
      if (a.t >= a.to) { if (a === self.reloading) self.reloading = null; else self.throwing = null }
    }
    upperK = damp(upperK, a ? 1 : 0, a ? 15 : 12, dt); if (!a && upperK < 0.01) upperK = 0
    if (!upper || upperK < 0.01 || self.once?.kind === 'act') return
    // The reload is filmed standing. On the move he does it bent forward as he runs, not straightened up.
    const from = lean_(target)
    sample(side, [[upper, 1, rest_]])
    if (upper === CHANGES[self.weapon].name) trunk += (from - lean_(side) - trunk) * ease(upperK) * ease((pace_() - 0.6) / 1.8)
    over(ease(upperK), 1)
  }
  // The upper body of `side` on the legs of `target`; the chest keeps the direction it was filmed with.
  function over(k, chest) {
    const hips = qa.fromArray(target, 0).clone().invert().multiply(qb.fromArray(side, 0))
    joints.forEach((b, j) => {
      if (/Hips|Leg|Foot|Toe|Twist/.test(b.name)) return
      qa.fromArray(side, j * 4)
      if (b.name === 'Spine') qa.premultiply(hips).normalize()
      qc.fromArray(target, j * 4).slerp(qa, b.name === 'Spine' ? k * chest : k).toArray(target, j * 4)
    })
  }

  // ---- the trunk leans into a turn and against a change of speed
  const prevVel = V()
  function balance(dt, yaw0) {
    const s = Math.sin(self.yaw), c = Math.cos(self.yaw), h = 1 / Math.max(dt, 1e-3), ax = (self.vel.x - prevVel.x) * h, az = (self.vel.z - prevVel.z) * h
    prevVel.copy(self.vel)
    const on = self.ground && !self.dead && !self.once ? 1 : 0
    lean.f = damp(lean.f, clamp((ax * s + az * c) * 0.008, -0.12, 0.12) * on, 7, dt)
    lean.s = damp(lean.s, clamp((ax * c - az * s) * 0.011, -0.2, 0.2) * on, 7, dt)
    if (Math.abs(lean.f) + Math.abs(lean.s) < 0.002) return
    // the whole body tips about the feet, the way a runner does
    const hips = by.Hips.position
    hips.z -= lean.f * 0.35; hips.x -= lean.s * 0.55
    by.Hips.updateMatrixWorld(true)
    const turn = Q().setFromAxisAngle(V(1, 0, 0), -lean.f * 0.6).multiply(qb.setFromAxisAngle(V(0, 0, 1), lean.s * 0.75))
    setTurn(by.Hips, turnOf(by.Hips).premultiply(turn))
    setTurn(by.Spine, turnOf(by.Spine).premultiply(qc.identity().slerp(turn, 0.35)))
  }

  // ---- a standing foot keeps its place; a soldier who stands corrects his feet by small steps
  const toWorld = (p, o = V()) => { const s = Math.sin(self.yaw + Math.PI), c = Math.cos(self.yaw + Math.PI); return o.set(self.pos.x + (p.x * c + p.z * s) * root.scale.x, p.y * root.scale.y + self.pos.y, self.pos.z + (p.z * c - p.x * s) * root.scale.x) }
  const toLocal = (p, o = V()) => { const s = Math.sin(self.yaw + Math.PI), c = Math.cos(self.yaw + Math.PI), x = (p.x - self.pos.x) / root.scale.x, z = (p.z - self.pos.z) / root.scale.x; return o.set(x * c - z * s, (p.y - self.pos.y) / root.scale.y, z * c + x * s) }
  const soles = {}
  sk.local(() => { for (const n of ['Left', 'Right']) soles[n] = turnOf(by[n + 'Foot']) })
  const knee = n => V(0, 0, -1).applyQuaternion(turnOf(by[n + 'Foot']).multiply(soles[n].clone().invert())).setY(0)
  function onGround(bit) { let on = 0, w = 0; for (const [n, k, t] of current()) { const c = clips[n]; on += k * ((c.on[clamp(Math.round(t * FPS), 0, c.n - 1)] & bit) ? 1 : 0); w += k } return w ? on / w : 0 }
  function feet(dt, world) {
    const v = Math.hypot(self.vel.x, self.vel.z), still = self.ground && !self.once && v < 0.25 && !self.dead
    const goals = []
    // Up a steep slope the steps get shorter and more frequent.
    if (led && world?.floor) {
      const dx = v > 0.3 ? self.vel.x / v * 0.4 : 0, dz = v > 0.3 ? self.vel.z / v * 0.4 : 0
      const steep = v > 0.3 && self.ground ? (world.floor({x: self.pos.x + dx, y: self.pos.y, z: self.pos.z + dz}) - world.floor({x: self.pos.x - dx, y: self.pos.y, z: self.pos.z - dz})) / 0.8 : 0
      climb = damp(climb, 0.28 * ease((steep - 0.15) / 0.25), 8, dt)
    }
    let sink = 0
    for (const [bit, name] of [[1, 'Left'], [2, 'Right']]) {
      const F = foot[name], b = by[name + 'Foot'], toe = at(by[name + 'ToeBase']), ankle = at(b), q = turnOf(b), other = foot[name === 'Left' ? 'Right' : 'Left']
      if (climb > 0.002) { const hip = at(by[name + 'UpLeg']), x = (hip.x - ankle.x) * climb, z = (hip.z - ankle.z) * climb; toe.x += x; ankle.x += x; toe.z += z; ankle.z += z }
      const there = toWorld(toe), yawNow = self.yaw
      const down = self.ground && !self.dead && !(self.air) && onGround(bit) > 0.5
      if (down && !F.held && !(still && changed > 0.12)) { F.held = there.clone().add(V(F.off.x, 0, F.off.z)); F.yaw = yawNow; F.twist ??= 0; F.yaw += F.twist; F.step = null }
      if (down && !F.down && !fresh && v > 0.5 && self.steps.length < 4) self.steps.push(name)   // the boot comes down
      F.down = down
      if (F.held) {
        F.off.set(F.held.x - there.x, 0, F.held.z - there.z); F.twist = wrap(F.yaw - yawNow)
        const far = F.off.length()
        if (still && off.on && changed > 0 && far > 0.1 && !F.step) { F.held = null; F.lift = 0.03 }   // going down on a knee or up: the foot moves with the body
        if (F.held && still && !F.step && !other.step && (far > 0.07 || Math.abs(F.twist) > 0.4)) F.step = {t: 0, x: F.off.x, z: F.off.z, a: F.twist, for: 0.2 + Math.min(0.12, far * 0.3)}
        if (F.held && F.step) {
          F.step.t += dt / F.step.for; const k = 1 - ease(F.step.t); F.off.set(F.step.x * k, 0, F.step.z * k); F.twist = F.step.a * k
          F.lift = Math.sin(Math.PI * clamp(F.step.t, 0, 1)) * 0.055
          F.held.set(there.x + F.off.x, 0, there.z + F.off.z); F.yaw = yawNow + F.twist
          if (F.step.t >= 1) { F.step = null; F.lift = 0; if (self.steps.length < 4) self.steps.push(name) }
        } else if (F.held && !still && (far > 0.2 || Math.abs(F.twist) > 0.7)) F.held = null
        if (!down) F.held = null
      }
      if (!F.held) { const d = Math.exp(-14 * dt); F.off.multiplyScalar(d); F.twist = (F.twist ?? 0) * d; F.lift = (F.lift ?? 0) * d }
      // off is kept in the world, the leg lives in the soldier's axes
      const l = toLocal(there.clone().add(F.off)), goal = ankle.clone().add(V(l.x - toe.x, F.lift ?? 0, l.z - toe.z))
      if (Math.abs(F.twist) > 0.002) { const r = Q().setFromAxisAngle(UP, F.twist); const d = ankle.clone().sub(toe).applyQuaternion(r); goal.x = l.x + d.x; goal.z = l.z + d.z; q.premultiply(r) }
      // never under the ground, never above it while standing
      const g = world?.floor ? (world.floor(toWorld(goal)) - self.pos.y) / root.scale.y : 0, low = Math.min(toe.y - rest.toe, ankle.y - rest.foot)
      const near = led ? 1 - ease((low - 0.02) / 0.16) : 0
      F.g = damp(F.g ?? 0, self.ground ? clamp(g, -0.45, 0.45) * (led && g > 0 ? 0.45 + 0.55 * near : 1) : 0, 18 + 30 * near, dt)   // a foot in the air needs less
      if (led && self.ground && world?.floor && near > 0.01) {       // the sole lies along the slope
        const h = (x, z) => world.floor(toWorld(V(goal.x + x, 0, goal.z + z))) / root.scale.y, n = V((h(-0.1, 0) - h(0.1, 0)) * near, 0.2, (h(0, -0.1) - h(0, 0.1)) * near).normalize()
        F.n = F.n ? F.n.lerp(n, 1 - Math.exp(-22 * dt)).normalize() : n
        if (F.n.y < 0.9998 && F.n.y > 0.75) q.premultiply(Q().setFromUnitVectors(UP, F.n))
      } else F.n = null
      F.k = damp(F.k ?? 1, self.ground ? 1 : 0, 16, dt); goal.y += F.g + (low < 0 ? -low * F.k : 0)
      sink = Math.min(sink, F.g)
      goals.push([name, goal, q])
    }
    // Both feet have to stay within reach: the hips sink as far as the longer leg asks.
    if (led && self.ground) for (const [name, goal] of goals) {
      const hip = at(by[name + 'UpLeg']), knee_ = at(by[name + 'Leg']), most = (hip.distanceTo(knee_) + knee_.distanceTo(at(by[name + 'Foot']))) * 0.985
      sink = Math.min(sink, Math.max(-0.4, goal.y + Math.sqrt(Math.max(0, most * most - (goal.x - hip.x) ** 2 - (goal.z - hip.z) ** 2)) - hip.y))
    }
    feel = damp(feel, sink, 14, dt)
    if (Math.abs(feel) > 1e-3) { by.Hips.position.y += feel; by.Hips.updateMatrixWorld(true) }
    if (!self.dead) for (const [name, goal, q] of goals) sk.limb(by[name + 'UpLeg'], by[name + 'Leg'], by[name + 'Foot'], goal, q, 1, 0.998, knee(name))
  }

  // ---- a hit pushes the chest along the bullet, a spring brings it back; a shot pushes the shoulder
  function flinch(x, z, power = 1) { jolt.vx += x * 3.4 * power; jolt.vz += z * 3.4 * power }
  function shaken(dt) {
    for (let left = dt; left > 1e-9; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240)
      push_.v += (-1600 * push_.x - 64 * push_.v) * h; push_.x = clamp(push_.x + push_.v * h, -0.02, 0.06)
      for (const e of ['x', 'z']) { jolt['v' + e] += (-190 * jolt[e] - 17 * jolt['v' + e]) * h; jolt[e] = clamp(jolt[e] + jolt['v' + e] * h, -0.4, 0.4) }
    }
    brace = damp(brace, 0, self.kick > 0.1 ? 0 : 5, dt)
    if (Math.abs(jolt.x) + Math.abs(jolt.z) > 0.002) for (const [n, k] of [['Spine', 0.4], ['Spine1', 0.3], ['Spine2', 0.3], ['Neck', 0.5]]) {
      bend(by[n], V(1, 0, 0), jolt.z * k); bend(by[n], V(0, 0, 1), -jolt.x * k)
    }
  }

  // ---- the weapon
  const chestYaw = () => { const f = V(0, 0, -1).applyQuaternion(turnOf(by.Spine1).multiply(rest.chest)); return Math.atan2(-f.x, -f.z) }
  function weapon(dt, want, fight) {
    const short = self.weapon === 'pistol', w = short ? small : long, R = by.RightHand, busy = ease(upperK)
    self.aimed = damp(self.aimed, fight && busy < 0.5 && !hands_() ? 1 : 0, fight ? 15 : hands_() ? 16 : 9, dt); if (self.aimed > 0.995) self.aimed = 1
    self.kick = damp(self.kick, 0, 15, dt)
    const dip = self.swap === null ? 0 : Math.sin(Math.PI * clamp(self.swap / SWAP, 0, 1))
    const a = ease(self.aimed) * (1 - busy) * (1 - ease(dip * 1.4)) * (self.dead ? self.fall ? 1 - ease(deadFor / 0.12) : 0 : 1)
    const eye = V(0, want.crouch ? 1 : 1.42, 0), goal = toLocal(want.target ?? V(0, 1.4, 0)), d = goal.clone().sub(eye)
    // at arm's length it matters that the weapon is not where the eyes are
    if (led && self.held_ && d.length() < 9) d.lerp(goal.clone().sub(self.held_), ease(self.aimed) * (1 - ease((d.length() - 6) / 3)))
    const yaw = clamp(Math.atan2(-d.x, -d.z), -1.35, 1.35), pitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.9, 0.8)
    const k = 1 - Math.exp(-26 * dt)
    // The eyes and the weapon come to the target at a human speed, whatever the mouse does.
    aim.at = wrap(aim.at + clamp(wrap(self.yaw + yaw - aim.at) * k, -TURN * dt, TURN * dt)); aim.pitch += clamp((pitch - aim.pitch) * k, -TURN * dt, TURN * dt)
    // A target that passes behind the back changes the side: the weapon goes round through the front, not in one frame.
    if (quick) { aim.at = wrap(self.yaw + yaw); aim.pitch = pitch; aim.yaw = yaw; aim.own = self.yaw }
    const own = aim.yaw - wrap(self.yaw - (aim.own ?? self.yaw)), most = TURN * 1.3 * dt; aim.own = self.yaw
    aim.yaw = clamp(own + clamp(clamp(wrap(aim.at - self.yaw), -1.35, 1.35) - own, -most, most), -1.5, 1.5)
    const line = V(-Math.sin(aim.yaw) * Math.cos(aim.pitch), Math.sin(aim.pitch), -Math.cos(aim.yaw) * Math.cos(aim.pitch)), right = V().crossVectors(line, UP).normalize()
    const barrel = () => V(0, 0, -1).applyQuaternion(Q().setFromRotationMatrix(M().extractRotation(placed(R).multiply(w.hand))))
    if (a > 0.004) {
      if (push_.x || brace > 0.01) for (const [n, back, lean_, turn] of [['Spine', 0.6, 0.05, 0], ['Spine1', 0.55, 0.02, -0.65], ['Spine2', 0.55, 0.02, -0.65]]) { bend(by[n], right, (back * push_.x - lean_ * brace) * a); if (turn) bend(by[n], UP, turn * push_.x * a) }
      const b = barrel(), ask = wrap(aim.yaw - Math.atan2(-b.x, -b.z)) * a, dy = aim.dy = (aim.dy ?? 0) + (quick ? ask - (aim.dy ?? 0) : clamp(ask - (aim.dy ?? 0), -13 * dt, 13 * dt)), dp = (aim.pitch - Math.asin(clamp(b.y, -1, 1))) * a
      for (const n of ['Spine', 'Spine1', 'Spine2']) bend(by[n], UP, dy / 3)
      for (const n of ['Spine', 'Spine1', 'Spine2']) bend(by[n], right, dp * 0.2 + 0.005 * self.kick * a)
      // what is left is taken by both arms as one piece, so the wrists stay as filmed
      const s = at(by.RightArm), full = Q().setFromUnitVectors(barrel(), line), part = Q().slerp(full, a)
      setTurn(by.RightArm, turnOf(by.RightArm).premultiply(part))
    }
    else aim.dy = 0
    human(RAISE, dt)
    calm = damp(calm, short && !fight && busy < 0.5 ? 1 - lone : 0, 8, dt)
    if (calm > 0.01 && !self.dead) {
      const down = Q().setFromAxisAngle(V(1, 0, 0), -0.42 * calm)
      for (const n of ['RightArm', 'LeftArm']) setTurn(by[n], turnOf(by[n]).premultiply(down))
    }
    const place = placed(R).multiply(w.hand), thrown = ease(thrownK = damp(thrownK, self.throwing ? 1 : 0, 14, dt))
    if (thrown > 0.01) blendTo(place, placed(by.LeftHand).multiply(hang), thrown)   // the right hand is busy, the weapon stays in the left one
    if (dip > 0.01) {
      place.premultiply(M().makeTranslation(0, -0.2 * dip, 0.05 * dip)).multiply(M().makeRotationX(-0.7 * dip))
      sk.reach('Right', place.clone().multiply(w.hand.clone().invert()), ease(dip * 3) * (1 - thrown))
    }
    // The stock goes up to the cheek and the head comes down to it: he looks through the sights.
    if (a > 0.004 && !short) { place.elements[13] += LIFT * a; bend(by.RightShoulder, line, -0.12 * a); sk.reach('Right', place.clone().multiply(w.hand.clone().invert()), ease(clamp(a * 3, 0, 1))) }
    if (a > 0.004 && (self.kick > 0.01 || Math.abs(push_.x) > 5e-4)) {
      place.premultiply(M().makeTranslation(...line.clone().multiplyScalar(-(0.022 * self.kick + 0.7 * push_.x) * a).toArray()))
        .multiply(M().makeRotationY(-aside * self.kick * a)).multiply(M().makeRotationX(((short ? 0.09 : 0.012) * self.kick + (short ? 1.6 : 0.5) * push_.x) * a))
      sk.reach('Right', place.clone().multiply(w.hand.clone().invert()), ease(clamp(a * 3, 0, 1)))
    }
    const b = V(0, 0, -1).applyQuaternion(Q().setFromRotationMatrix(M().extractRotation(place)))
    self.onAim = a > 0.9 && b.angleTo(line) < 0.06 && Math.abs(yaw - aim.yaw) < 0.12
    const held = short ? pistol : gun
    self.held_ = a > 0.9 ? V(0, 0.06, 0).applyMatrix4(place) : null
    held.matrix.copy(place); gun.visible = !short; pistol.visible = short && thrown < 0.4
    // the head looks where the soldier is going to shoot
    if (!self.dead) {
      const free = fight && !hands_() ? 0.75 * (1 - busy * 0.6) : 0, look = Q().setFromEuler(new T.Euler(aim.pitch * 0.8, aim.yaw, 0, 'YXZ')).multiply(rest.head), h = turnOf(by.Head)
      if (free > 0) { const d2 = Q().slerp(look.multiply(h.clone().invert()), free * ease(self.aimed)); setTurn(by.Neck, turnOf(by.Neck).premultiply(Q().slerp(d2, 0.4))); setTurn(by.Head, Q().slerp(d2, 1).multiply(h)) }
      if (a > 0.004 && !short) { bend(by.Neck, right, -0.2 * a); bend(by.Neck, line, 0.1 * a); bend(by.Head, right, 0.14 * a) }
    }
    const CHANGE = CHANGES[self.weapon], f = upper === CHANGE.name && self.reloading ? self.reloading.t : -1
    const at_ = (a, b) => ease((f - a) / (b - a)), away = f < 0 ? busy : at_(...CHANGE.off) * (1 - at_(...CHANGE.on))
    const both = 1 - lone * (1 - busy) * (1 - ease(self.aimed))      // one hand is enough on the run
    handOn = damp(handOn, self.dead || hands_() ? 0 : both, hands_() ? 16 : 9, dt)
    sk.reach('Left', place.clone().multiply(w.grip), handOn * (1 - ease(dip * 1.5 - 0.2)) * (1 - (thrown > 0 ? thrown : f < 0 ? 0 : away)))
    const mag = mags[self.weapon], seat = short ? well.pistol : well.rifle
    mag.matrix.identity(); mag.visible = true
    if (f >= 0) {
      // the hand of the recording finds the magazine of this rifle, takes it out, brings another one
      const hold_ = Math.max(at_(...CHANGE.take) * (1 - at_(CHANGE.out, CHANGE.out + 5)), at_(CHANGE.in - 6, CHANGE.in - 1) * (1 - at_(CHANGE.in + 1, CHANGE.in + 6)))
      sk.reach('Left', place.clone().multiply(seat), hold_)
      if (f > CHANGE.out && f < CHANGE.in) { mag.matrix.copy(place).invert().multiply(placed(by.LeftHand)).multiply(seat.clone().invert()); mag.visible = f < CHANGE.gone || f > CHANGE.fresh
        if (CHANGE.falls && f < CHANGE.fresh) mag.matrix.makeTranslation(0, -5 * ((f - CHANGE.out) / FPS) ** 2 - 0.4 * (f - CHANGE.out) / FPS, 0) }
      grip('Left', away > 0.5 ? 'wrap' : short ? 'over' : 'guard')
    } else grip('Left', short ? handOn < 0.5 ? 'wrap' : 'over' : 'guard')
    grip('Right', thrown > 0.5 ? self.throwing?.gone ? 'fist' : 'wrap' : a > 0.5 ? 'trigger' : 'handle')
    self.palm = thrown > 0.3 && !self.throwing?.gone ?  placed(R).multiply(M().makeTranslation(0, 0.085, 0.035)) : null
  }
  // The twist of the hand runs along the whole forearm and that of the arm fades out towards the shoulder.
  // No joint turns faster than a living one, whatever was asked for in one frame.
  const seen = {}
  function human(list_, dt) {
    let late = false
    for (const [n, most] of list_) {
      const b = by[n], p = seen[n] ??= b.quaternion.clone(), a = p.angleTo(b.quaternion)
      if (!fresh && !quick && a > most * dt && (late = true)) b.quaternion.slerpQuaternions(p, b.quaternion.clone(), most * dt / a)
      p.copy(b.quaternion); b.updateMatrixWorld(true)
    }
    return late
  }
  const twisted = {}
  function twists(dt) {
    for (const s of ['Left', 'Right']) for (const [n, to, part] of [['Hand', 'ForeArmTwist', 0.85], ['Arm', 'ArmTwist', -0.6]]) {
      const {q, axis} = plain[s + n], d = n === 'Hand' ? by[s + n].quaternion.clone().multiply(q.clone().invert()) : q.clone().invert().multiply(by[s + n].quaternion)
      const a = wrap(2 * Math.atan2(d.x * axis.x + d.y * axis.y + d.z * axis.z, d.w)), want = a * part * (1 - ease((Math.abs(a) - 2.2) / 0.9)), old = twisted[s + n] ?? want
      twisted[s + n] = fresh || quick ? want : old + clamp(want - old, -14 * dt, 14 * dt)
      by[s + to].quaternion.setFromAxisAngle(axis, twisted[s + n])
      by[s + to].updateMatrixWorld(true)
    }
  }
  function blendTo(m, to, k) {
    const p = V().setFromMatrixPosition(m).lerp(V().setFromMatrixPosition(to), k), q = Q().setFromRotationMatrix(M().extractRotation(m)).slerp(Q().setFromRotationMatrix(M().extractRotation(to)), k)
    m.compose(p, q, V(1, 1, 1))
  }
  const hang = long.grip.clone().invert(), well = {rifle: long.grip.clone().setPosition(-0.075, -0.125, -0.12), pistol: small.grip.clone().setPosition(-0.05, -0.15, 0.06)}

  function nozzle() { const p = (self.weapon === 'rifle' ? muzzle.clone() : V(0, 0.056, -0.17)); return p.applyMatrix4((self.weapon === 'rifle' ? gun : pistol).matrix).applyMatrix4(root.matrixWorld) }
  function shoot() {
    const short = self.weapon === 'pistol'
    self.kick = 0.8 + Math.random() * 0.4; aside = (Math.random() - 0.5) * 0.022
    push_.x = 0; push_.v = short ? 2.6 : 3.6; brace = Math.min(1, brace + (short ? 0.3 : 0.22))
  }
  // The weapon is on the target in the very frame of a shot, so the flash and the line of fire start at the muzzle.
  function snap(want, world) {
    if (self.dead || fresh) return
    if (next) { const to = next; next = null; switchTo(() => { self.weapon = to }) }
    const d = wrap(Math.atan2(want.target.x - self.pos.x, want.target.z - self.pos.z) - self.yaw)
    if (Math.abs(d) > 0.6) { self.yaw = wrap(self.yaw + d - Math.sign(d) * 0.6); root.rotation.y = wrap(self.yaw + Math.PI) }
    self.swap = null; self.throwing = self.reloading = null; upperK = thrownK = calm = 0; self.aimed = 1
    // twice: the second time the line is taken from where the weapon has come to
    for (let i = 0; i < 2; i++) {
      sk.apply(pose); quick = true
      sk.local(() => { feet(0, world); quick = false; human(LEGS, 0); quick = true; weapon(0, want, true); human(HEAD, 0); human(WRIST, 0); quick = false; human(ARM, 0); quick = true; twists(0) })   // the free hand comes to it at its own pace
    }
    quick = false
  }
  function equip(name, now_ = false) {
    if (now_) { self.weapon = name; self.swap = null; return }
    if (name === self.weapon || self.swap !== null) return
    self.swap = 0; next = name; if (self.reloading || self.throwing) switchTo(() => { self.reloading = self.throwing = null })
  }
  function changing(dt) {
    if (self.swap === null) return
    self.swap += dt
    if (next && self.swap >= SWAP / 2) { switchTo(() => { self.weapon = next; if (!self.once) list = loops(pace_(), course()) }); next = null }
    if (self.swap >= SWAP) self.swap = null
  }
  function reload(sec) { const {name, from, to} = CHANGES[self.weapon]; switchTo(() => { self.throwing = null; self.reloading = {name, t: from, to, rate: (to - from) / FPS / sec} }) }
  function ready(on) { switchTo(() => { self.reloading = null; self.throwing = on ? {name: 'toss', t: THROW.from, hold: THROW.hold, to: THROW.to} : null }) }
  function toss(sec = 0) {               // sec: when the grenade has to leave the hand
    const t = Math.max(self.throwing?.t ?? THROW.from, sec ? THROW.hold : 0), rate = sec ? (THROW.release - t) / FPS / sec : THROW.rate
    switchTo(() => { self.reloading = null; self.throwing = {name: 'toss', t, to: THROW.to, rate, after: 1.35} }); self.released = false
    if (self.weapon === 'rifle' && !self.once && self.mode === 'fight' && Math.hypot(self.vel.x, self.vel.z) < 0.4) play('toss', t / FPS, 'act', {rate, end: THROW.to / FPS})
  }
  function die(name, from = name === 'death_b' ? 0.25 : 0.3, rate = 1.45) { deadFor = 0; self.dead = {name}; play(name, from, 'dead', {rate}); self.reloading = self.throwing = null }
  function revive() { self.dead = null; if (next) { self.weapon = next } self.aimed = self.kick = brace = thrownK = push_.x = push_.v = jolt.x = jolt.z = jolt.vx = jolt.vz = 0; handOn = 1; self.once = null; self.reloading = self.throwing = null; self.swap = null; next = null; upperK = 0; self.air = null; self.ground = true; self.vel.set(0, 0, 0); self.vy = 0; self.mode = 'calm'; list = [[set().idle, 1]]; for (const f of [foot.Left, foot.Right]) { f.held = null; f.step = null; f.off.set(0, 0, 0); f.twist = 0 } fresh = true; off.on = false; off.x.fill(0); off.v.fill(0) }
  revive()
  return self
}
// Frames inside the recordings.
const HEAD = [['Neck', 9], ['Head', 11]], RAISE = [['RightArm', 18]], ARM = [['LeftArm', 18], ['LeftForeArm', 20], ['LeftHand', 20]], WRIST = [['RightForeArm', 24], ['RightHand', 24]]
const LEGS = ['Left', 'Right'].flatMap(s => [[s + 'UpLeg', 20], [s + 'Leg', 23], [s + 'Foot', 26], [s + 'ToeBase', 30]])
const FIRST = 0.06, LIFT = 0.065, TURN = 9, SWAP = 0.46, THROW = {from: 14, hold: 29, release: 56, to: 74, rate: 1.5}
// Reload: the left hand lets the weapon go, takes the old magazine, has a new one, puts it in, comes back.
const CHANGES = {
  rifle: {name: 'reload', from: 4, to: 80, off: [6, 14], take: [8, 16], out: 20, gone: 33, fresh: 39, in: 49, on: [68, 77]},
  pistol: {name: 'p_reload', from: 62, to: 103, off: [62, 69], take: [900, 901], out: 68, gone: 78, fresh: 82, in: 90, on: [94, 101], falls: true}
}
const START = {from: 3, to: 23, rate: 1.2}, BACK = [0, 3, 19], SPIN = [1, 28]
const STOP = {stop_run: [6, 20, 42, 1.15], stop_run_aim: [10, 24, 52, 1.6]}
const OWN = {jump: 1, pass: 1, slide: 1}           // these play to the end whatever the player aims at
// Every jump was filmed on its own: on the spot, at a walk, at a run, sideways, backwards, off a height.
const JUMP = {
  stand: {name: 'jump_stand', from: 6, off: 14, top: 16, touch: 20, pre: 0.16, go: 0.12, stay: 0.4},
  walk: {name: 'jump_walk', from: 40, off: 46, top: 50, touch: 54, pre: 0.1, go: 0.16, stay: 0.3, leap: 3.7},
  run: {name: 'jump_run', from: 2, off: 6, top: 10, touch: 18, pre: 0.06, go: 0.16, stay: 0.3},
  side: {name: 'jump_place', from: 13, off: 20, top: 26, touch: 33, pre: 0.11, go: 0.12, stay: 0.35, leap: 3.9},
  back: {name: 'jump_back', from: 8, off: 13, top: 17, touch: 21, pre: 0.1, go: 0.14, stay: 0.25, leap: 3.7},
  pistol: {name: 'p_jump', from: 17, off: 25, top: 33, touch: 41, pre: 0.16, go: 0.12, stay: 0.4},
  pistolRun: {name: 'p_jump2', from: 0, off: 3, top: 8, touch: 16, pre: 0.06, go: 0.14, stay: 0.25},
  drop: {name: 'drop_4ft', from: 24, off: 24, top: 27, touch: 34, go: 0.2, stay: 0.5},
  dropRun: {name: 'drop_one', from: 32, off: 32, top: 35, touch: 41, go: 0.16, stay: 0.35}
}
