// The soldiers as files: body in three levels of detail, gear in pieces, pictures, rifles, recordings of steps.
// Built by source/operator.mjs. Here they become what op-anim.js works with, dressed for a team and a class.
import * as T from './three.js'
import {makeHolster, makePistol} from './op-weapons.js'
import {V, basis} from './op-util.js'
import {shadowOnly} from './casting.js'

// What each class wears. `look` tells how dark its cloth and gear are, `plate` how much thicker the armour is, metres.
const ALL = ['belt', 'mags', 'sides', 'cummerbund', 'collar', 'knees', 'strap', 'dump', 'frame', 'packBack', 'packLeft']
const KITS = {
  assault: {pieces: ALL.filter(p => !/^pack/.test(p)), look: {cloth: 1, gear: 1}},
  pilot: {pieces: ['belt', 'collar', 'frame', 'packBack', 'packLeft'], bare: ['plate', 'patch', 'glass'], look: {cloth: 1.25, gear: 1.1}},
  heavy: {pieces: ALL, plate: 0.022, look: {cloth: 0.72, gear: 0.62}},
  fox: {pieces: ['belt', 'collar', 'packBack', 'packLeft', 'dump'], bare: ['glass'], medic: true, look: {cloth: 1.1, gear: 1.2}},
  medic: {pieces: ['belt', 'collar', 'packBack', 'packLeft'], bare: ['glass'], medic: true, look: {cloth: 1.1, gear: 1.2}}
}
// Olive in the south, sand in the north; the bands and patches carry the colours of the scoreboard.
const TEAMS = [
  {cloth: [1.25, 1.62, 1.3], gear: [1.2, 1.5, 1.28], mask: [0.75, 1.1, 1.05], band: 0x2fb3a6},
  {cloth: [2.75, 1.95, 1.2], gear: [2.3, 1.75, 1.18], mask: [2.1, 1.05, 0.7], band: 0xe0641c}
]
const CLOTH = /shirt|pants/, GEAR = /plate|pouches|helmet|gloves|boots/

let files = null
export async function loadBody(mobile) {
  const [meta, bin] = await Promise.all([fetch('op.json').then(r => r.json()), fetch('op.bin').then(r => r.arrayBuffer())])
  const loader = new T.TextureLoader(), jobs = [], maps = {}
  const picture = (name, color) => jobs.push(loader.loadAsync(`op-${name}${mobile ? '-s' : ''}.webp`).then(t => {
    t.flipY = false
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = mobile ? 2 : 8
    if (color) t.colorSpace = T.SRGBColorSpace
    maps[name] = t
  }))
  for (const k of ['head', 'helmet', 'plate', 'gloves', 'pouches', 'boots', 'shirt', 'pants']) {
    picture(k, true)
    picture(k + '-n')
    if (k !== 'head') picture(k + '-r')
  }
  picture('eye', true)
  const steel = {}
  for (const [k, name] of [['map', 'troops-ak74'], ['normalMap', 'troops-ak74-n']]) jobs.push(loader.loadAsync(name + (mobile ? '-s' : '') + '.webp').then(t => {
    t.flipY = false
    t.wrapS = t.wrapT = T.RepeatWrapping
    if (k === 'map') t.colorSpace = T.SRGBColorSpace
    steel[k] = t
  }))
  await Promise.all(jobs)
  const list = (o, n, A) => new A(bin, o, n)
  const attr = (o, n, A, k, norm) => new T.BufferAttribute(list(o, n * k, A), k, norm)
  const packed = (o, n) => new T.InterleavedBufferAttribute(new T.InterleavedBuffer(list(o, n * 4, Int8Array), 4), 3, 0, true)
  const parts = meta.parts.map(q => {
    const at = {position: attr(q.p, q.v, Float32Array, 3), normal: packed(q.n, q.v), uv: attr(q.t, q.v, Float32Array, 2), skinIndex: attr(q.j, q.v, Uint8Array, 4), skinWeight: attr(q.w, q.v, Uint8Array, 4, true)}
    if (q.t1 !== undefined) at.uv1 = attr(q.t1, q.v, Float32Array, 2)
    return {name: q.name, kind: q.kind, at, lods: q.lods.map(l => l && list(l.x, l.i, Uint16Array))}
  })
  const plain = q => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', attr(q.p, q.v, Float32Array, 3))
    g.setAttribute('normal', packed(q.n, q.v))
    g.setAttribute('uv', new T.BufferAttribute(list(q.t, q.v * 2, Float32Array).slice(), 2))
    g.setIndex(attr(q.x, q.i, Uint16Array, 1))
    return g
  }
  // Tracks of the recordings. The names of the bones lose their colons, as the mixer wants it.
  const bone = n => n.replace(/[:.]/g, '')
  const clips = meta.walk.clips.map(c => new T.AnimationClip(c.name, -1, c.tracks.map(t => t.path === 'rotation'
    ? new T.QuaternionKeyframeTrack(bone(t.n) + '.quaternion', list(t.t, t.k, Float32Array), list(t.v, t.k * 4, Float32Array))
    : new T.VectorKeyframeTrack(bone(t.n) + '.position', list(t.t, t.k, Float32Array), list(t.v, t.k * 3, Float32Array)))))
  const flipped = g => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); return g }
  const worn = new T.CanvasTexture(ramp())
  worn.colorSpace = T.SRGBColorSpace
  worn.flipY = false
  const steels = {ak12: new T.MeshStandardMaterial({map: worn, roughness: 0.52, metalness: 0.3}), ak74: new T.MeshStandardMaterial({...steel, roughness: 0.5, metalness: 0.35})}
  files = {
    meta, parts, clips, maps, bone, inverse: list(meta.inverse, meta.joints.length * 16, Float32Array), kits: {}, materials: {},
    guns: {ak12: rifle(plain(meta.guns.ak12), meta.guns.ak12, steels.ak12), ak74: rifle(flipped(plain(meta.guns.ak74)), meta.guns.ak74, steels.ak74)},
    hair: plain(meta.hair), red: new T.MeshStandardMaterial({color: 0x9b4a22, roughness: 0.62}), pistol: bakePistol(), holster: baked(makeHolster())
  }
  return files
}
function ramp() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 1
  const g = c.getContext('2d')
  for (let i = 0; i < 64; i++) {
    const v = Math.round(24 + i * 1.7)
    g.fillStyle = `rgb(${v},${v},${v + 1})`
    g.fillRect(i, 0, 1, 1)
  }
  return c
}

// ---- weapons, in the space of op-weapons.js: +Z the muzzle, +X left, zero in the palm on the grip
const palm = {y: 0.024, z: 0.008}
const dull = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.55, metalness: 0.3})
const hand = (pos, fingers, normal, curl = 1) => ({pos, quat: basis(fingers, normal), curl})
function rifle(geometry, {mag, muzzle}, material) {
  geometry.rotateY(Math.PI).translate(0, palm.y, palm.z)
  const all = geometry.index.array, P = geometry.attributes.position, cut = all.length - mag
  let back = 0
  for (let i = 0; i < P.count; i++) back = Math.min(back, P.getZ(i))
  // The folding stock of the short rifle is pulled out, so the butt reaches the shoulder.
  if (back > -0.25) {
    for (let i = 0; i < P.count; i++) if (P.getZ(i) < -0.06) P.setZ(i, -0.06 + (P.getZ(i) + 0.06) * 1.3)
    back = -0.06 + (back + 0.06) * 1.3
  }
  const body = geometry, clip = geometry.clone()
  body.setIndex(new T.BufferAttribute(all.slice(0, cut), 1))
  clip.setIndex(new T.BufferAttribute(all.slice(cut), 1))
  let top = 0
  for (let i = 0; i < P.count; i++) top = Math.max(top, P.getY(i))
  // The left hand holds a short grip under the handguard.
  const extra = new T.Group(), black = new T.MeshStandardMaterial({color: 0x1b1d1e})
  const box = (w, h, l, x, y, z, turn = 0) => { const m = new T.Mesh(new T.BoxGeometry(w, h, l), black); m.position.set(x, y, z); m.rotation.x = turn; extra.add(m) }
  box(0.028, 0.012, 0.06, 0, 0.058, 0.305)
  box(0.03, 0.1, 0.034, 0, 0.004, 0.302, -0.1)
  const bolt = new T.Group()
  const knob = new T.Mesh(new T.BoxGeometry(0.026, 0.012, 0.016), black)
  bolt.add(knob)
  return {
    body, clip, material, extra: baked(extra).geometry, knob: baked(bolt).geometry, muzzle: V(0, muzzle[1] + palm.y, -muzzle[2] + palm.z), sightY: top - 0.004, butt: -back,
    anchors: {
      support: hand(V(0, 0, 0.3), V(-0.35, 0.05, 1), V(-1, 0.05, -0.35)),
      mag: hand(V(0, -0.045, 0.172), V(-0.3, 0.1, 1), V(-1, 0.1, -0.3), 0.8), magOut: hand(V(0.03, -0.24, 0.19), V(-0.3, 0.1, 1), V(-1, 0.1, -0.3), 0.8),
      bolt: hand(V(-0.03, 0.125, 0.19), V(-0.9, 0.05, 0.45), V(0, -1, 0), 0.65), boltBack: hand(V(-0.03, 0.125, 0.12), V(-0.9, 0.05, 0.45), V(0, -1, 0), 0.65)
    }
  }
}
// Many small boxes into one mesh with their colours in the vertices.
function baked(group) {
  const p = [], n = [], c = [], index = [], v = V()
  group.updateMatrixWorld(true)
  const inside = group.matrixWorld.clone().invert(), m = new T.Matrix4(), turn = new T.Matrix3()
  group.traverse(o => {
    if (!o.isMesh) return
    const g = o.geometry, first = p.length / 3, {r, g: green, b} = o.material.color
    m.multiplyMatrices(inside, o.matrixWorld)
    turn.getNormalMatrix(m)
    for (let i = 0; i < g.attributes.position.count; i++) {
      p.push(...v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m).toArray())
      n.push(...v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(turn).normalize().toArray())
      c.push(r, green, b)
    }
    for (let i = 0, k = g.index?.count ?? g.attributes.position.count; i < k; i++) index.push(first + (g.index ? g.index.getX(i) : i))
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.setIndex(index)
  return {geometry: g, material: dull}
}
function bakePistol() {
  const w = makePistol(), {mag, bolt} = w, at = {mag: mag.position.clone(), bolt: bolt.position.clone()}
  for (const o of [mag, bolt]) { o.removeFromParent(); o.position.set(0, 0, 0) }
  return {frame: baked(w.group), mag: baked(mag), bolt: baked(bolt), at, spec: w}
}
const solid = ({geometry, material}) => new T.Mesh(geometry, material)
export function makeArms(hostile) {
  const gun = files.guns[hostile ? 'ak74' : 'ak12'], group = new T.Group(), body = new T.Mesh(gun.body, gun.material), mag = new T.Mesh(gun.clip, gun.material), bolt = new T.Mesh(gun.knob, dull)
  bolt.position.set(-0.034, 0.088, 0.2)
  const extra = new T.Mesh(gun.extra, dull)
  group.add(body, extra, mag, bolt)
  body.castShadow = true
  const small = files.pistol, held = solid(small.frame), pistol = new T.Group(), clip = solid(small.mag), slide = solid(small.bolt)
  clip.position.copy(small.at.mag)
  slide.position.copy(small.at.bolt)
  slide.castShadow = true
  pistol.add(held, clip, slide)
  pistol.name = 'sidearm'
  const {spec} = small
  return {
    rifle: {name: 'rifle', group, mag, bolt, boltTravel: -0.07, muzzle: gun.muzzle, sightY: gun.sightY, butt: gun.butt, auto: true, recoil: {z: 1.5, pitch: 7}, handling: 1, right: spec.right, anchors: gun.anchors},
    pistol: {...spec, group: pistol, mag: clip, bolt: slide},
    holster: solid(files.holster)
  }
}

// ---- cloth
function material(kind, team, {cloth, gear}, name) {
  const key = kind + team + name
  if (files.materials[key]) return files.materials[key]
  const {maps} = files, side = TEAMS[team], m = new T.MeshStandardMaterial({roughness: 1, metalness: 0, side: /shirt|pants|plate|pouches|head/.test(kind) ? T.DoubleSide : T.FrontSide})
  m.name = 'operator-' + key
  if (kind === 'patch') {
    m.color.setHex(side.band)
    m.roughness = 0.8
  } else if (kind === 'glass') {
    m.color.setHex(0x0b0d10)
    m.roughness = 0.25
  } else {
    m.map = maps[kind]
    if (kind === 'eye') m.roughness = 0.2
    else {
      m.normalMap = maps[kind + '-n']
      if (kind === 'boots') m.normalMap.channel = 1
      if (maps[kind + '-r']) m.roughnessMap = maps[kind + '-r']
      const [r, g, b] = kind === 'head' ? side.mask : CLOTH.test(kind) ? side.cloth : side.gear, k = kind === 'head' ? 1 : CLOTH.test(kind) ? cloth : GEAR.test(kind) ? gear : 1
      m.color.setRGB(r * k, g * k, b * k)
    }
  }
  return files.materials[key] = m
}
// The meshes of a class: one for each material, all pouches together, with an index for each level of detail.
function outfit(name) {
  if (files.kits[name]) return files.kits[name]
  const spec = KITS[name], groups = new Map(), kit = {spec, name, meshes: [], gear: null}
  for (const p of files.parts) {
    if (p.kind === 'pouches' ? !spec.pieces.includes(p.name) : spec.bare?.includes(p.name)) continue
    // Parts of one kind share nothing but the material, so each kind with several parts is joined.
    if (!groups.has(p.kind)) groups.set(p.kind, [])
    groups.get(p.kind).push(p)
  }
  for (const [kind, parts] of groups) {
    const at = parts.length === 1 ? {...parts[0].at} : join(parts)
    if (kind === 'plate' && spec.plate) at.position = thicker(at, spec.plate)
    const lods = [0, 1, 2].map(level => {
      let count = 0, first = 0, k = 0
      for (const p of parts) count += p.lods[level]?.length ?? 0
      if (!count) return null
      const index = new Uint16Array(count)
      for (const p of parts) {
        for (const i of p.lods[level] ?? []) index[k++] = i + first
        first += p.at.position.count
      }
      const g = new T.BufferGeometry()
      for (const n in at) g.setAttribute(n, at[n])
      g.setIndex(new T.BufferAttribute(index, 1))
      g.boundingSphere = new T.Sphere(V(0, 0.9, 0), 1.6)
      return g
    })
    kit.meshes.push({kind, lods})
  }
  kit.shade = [1, 1, 2].map(level => shade(kit.meshes, level))
  return files.kits[name] = kit
}
// What casts the shadow: the whole soldier as one light mesh, instead of every piece of him in every shadow map.
const unseen = new T.MeshBasicMaterial({colorWrite: false, depthWrite: false})
function shade(meshes, level) {
  const p = [], j = [], w = [], index = []
  for (const {kind, lods} of meshes) {
    const g = /eye|glass|patch/.test(kind) ? null : lods[level] ?? lods[1]
    if (!g) continue
    const at = g.attributes, order = new Map()
    for (const v of g.index.array) {
      if (!order.has(v)) {
        order.set(v, p.length / 3)
        p.push(at.position.getX(v), at.position.getY(v), at.position.getZ(v))
        for (let e = 0; e < 4; e++) { j.push(at.skinIndex.array[v * 4 + e]); w.push(at.skinWeight.array[v * 4 + e]) }
      }
      index.push(order.get(v))
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(j), 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(w), 4, true))
  g.setIndex(index)
  g.boundingSphere = new T.Sphere(V(0, 0.9, 0), 1.6)
  return g
}
// Seen from afar he is one mesh with the colours of his cloth in the vertices instead of ten meshes with pictures.
const painted = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.92, side: T.DoubleSide})
painted.name = 'operator-afar'
const pixels = new Map()
function picture(map) {
  if (pixels.has(map)) return pixels.get(map)
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d', {willReadFrequently: true})
  g.imageSmoothingQuality = 'high'
  g.drawImage(map.image, 0, 0, 128, 128)
  const {data} = g.getImageData(0, 0, 128, 128)
  pixels.set(map, data)
  return data
}
function afar(kit, team) {
  const all = kit.afar ??= {}
  if (team in all) return all[team]
  const p = [], n = [], c = [], j = [], w = [], index = [], tint = new T.Color()
  try {
    for (const {kind, lods} of kit.meshes) {
      const g = kind === 'eye' ? null : lods[2] ?? lods[1]
      if (!g) continue
      const m = material(kind, team, kit.spec.look, kit.name), at = g.attributes, order = new Map(), data = m.map && picture(m.map)
      for (const v of g.index.array) {
        if (!order.has(v)) {
          order.set(v, p.length / 3)
          p.push(at.position.getX(v), at.position.getY(v), at.position.getZ(v))
          n.push(at.normal.getX(v), at.normal.getY(v), at.normal.getZ(v))
          for (let e = 0; e < 4; e++) { j.push(at.skinIndex.array[v * 4 + e]); w.push(at.skinWeight.array[v * 4 + e]) }
          if (data) {
            const x = Math.floor((at.uv.getX(v) % 1 + 1) % 1 * 128), y = Math.floor((at.uv.getY(v) % 1 + 1) % 1 * 128), i = (y * 128 + x) * 4
            tint.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, T.SRGBColorSpace).multiply(m.color)
          } else tint.copy(m.color)
          c.push(tint.r, tint.g, tint.b)
        }
        index.push(order.get(v))
      }
    }
  } catch { return all[team] = null }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(j), 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(w), 4, true))
  g.setIndex(index)
  g.boundingSphere = new T.Sphere(V(0, 0.9, 0), 1.6)
  return all[team] = g
}
function join(parts) {
  const at = {}, total = parts.reduce((n, p) => n + p.at.position.count, 0)
  for (const [name, A, k, norm] of [['position', Float32Array, 3], ['uv', Float32Array, 2], ['skinIndex', Uint8Array, 4], ['skinWeight', Uint8Array, 4, true]]) {
    const all = new A(total * k)
    let i = 0
    for (const p of parts) { all.set(p.at[name].array, i); i += p.at[name].array.length }
    at[name] = new T.BufferAttribute(all, k, norm)
  }
  const all = new Int8Array(total * 4)
  let i = 0
  for (const p of parts) { all.set(p.at.normal.data.array, i); i += p.at.normal.data.array.length }
  at.normal = new T.InterleavedBufferAttribute(new T.InterleavedBuffer(all, 4), 3, 0, true)
  return at
}
// Where several vertices share a place (a seam), they move together, or the plate would open there.
function thicker({position, normal}, by) {
  const p = position.clone(), unit = scaleOfFile(), sums = new Map(), key = i => [0, 1, 2].map(e => Math.round(position.getComponent(i, e) * unit * 5000)).join()
  for (let i = 0; i < p.count; i++) {
    const k = key(i), v = sums.get(k) ?? V()
    sums.set(k, v.add(V(normal.getX(i), normal.getY(i), normal.getZ(i))))
  }
  for (const v of sums.values()) v.normalize().multiplyScalar(by / unit)
  for (let i = 0; i < p.count; i++) { const v = sums.get(key(i)); p.setXYZ(i, p.getX(i) + v.x, p.getY(i) + v.y, p.getZ(i) + v.z) }
  return p
}
// Metres in one unit of the vertices, from the length of an upper arm.
function scaleOfFile() {
  const {meta, inverse} = files, at = name => {
    const i = meta.joints.findIndex(j => meta.tree[j].n.includes(name)), m = new T.Matrix4().fromArray(inverse, i * 16).invert()
    return V().setFromMatrixPosition(m)
  }
  return 0.2474 / at('L_UpperarmTwist01').distanceTo(at('L_ForearmTwist01'))
}

// ---- one soldier: bones of his own, everything else shared
function grow(tree, bones, rename = n => n) {
  const all = tree.map((j, i) => {
    const o = bones.has(i) ? new T.Bone() : new T.Object3D()
    o.name = rename(j.n)
    o.position.fromArray(j.t)
    o.quaternion.fromArray(j.r)
    o.scale.fromArray(j.s)
    return o
  })
  const root = new T.Group()
  tree.forEach((j, i) => (j.u < 0 ? root : all[j.u]).add(all[i]))
  return {root, all}
}
export function makeBody(role, team) {
  const {meta, inverse} = files, kit = outfit(role), {root, all} = grow(meta.tree, new Set(meta.joints)), bones = meta.joints.map(i => all[i])
  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones, bones.map((_, i) => new T.Matrix4().fromArray(inverse, i * 16))), meshes = []
  for (const {kind, lods} of kit.meshes) {
    const m = new T.SkinnedMesh(lods[0], material(kind, team, kit.spec.look, role))
    m.bind(skeleton, new T.Matrix4())
    m.boundingSphere = lods[0].boundingSphere.clone()
    m.userData.lods = lods
    m.receiveShadow = true
    root.add(m)
    meshes.push(m)
  }
  const cast = new T.SkinnedMesh(kit.shade[0], unseen)
  cast.bind(skeleton, new T.Matrix4())
  cast.boundingSphere = kit.shade[0].boundingSphere.clone()
  cast.userData.lods = kit.shade
  cast.castShadow = true
  cast.layers = shadowOnly()
  root.add(cast)
  meshes.push(cast)
  const g = afar(kit, team), far = g && new T.SkinnedMesh(g, painted)
  if (far) {
    far.bind(skeleton, new T.Matrix4())
    far.boundingSphere = g.boundingSphere.clone()
    far.visible = false
    root.add(far)
    meshes.push(far)
  }
  return {scene: root, kit, meshes, shade: cast, far}
}
export function makeWalk() {
  const {root} = grow(files.meta.walk.tree, new Set(files.meta.walk.tree.keys()), files.bone)
  return {scene: root, animations: files.clips}
}
export const ghostJoints = () => files.meta.ghost
export const makeHair = () => { const m = new T.Mesh(files.hair, files.red); m.castShadow = true; return m }
export const hasKit = role => Object.hasOwn(KITS, role)
