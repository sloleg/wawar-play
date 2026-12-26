import * as T from '../three.js'
import {makeWalls} from './walls.js'

// Burnt ground stays where a charge went off. Each mark is a small patch that
// follows the hills. When all are in use the oldest one gives up its place.
const count = 40, cells = 8, side = cells + 1
export function makeMarks(scene) {
  const plane = new T.PlaneGeometry(1, 1, cells, cells), n = side * side
  const place = new Float32Array(count * n * 3), uv = new Float32Array(count * n * 2), index = []
  for (let k = 0; k < count; k++) {
    uv.set(plane.attributes.uv.array, k * n * 2)
    for (const i of plane.index.array) index.push(i + k * n)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(place, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('normal', new T.BufferAttribute(new Float32Array(place.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3))
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.setIndex(index)
  const map = new T.TextureLoader().load('ue-d-decal_scorch.webp')
  map.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.95, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  }))
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.visible = false
  scene.add(mesh)
  // Bullet holes on upright faces: a dark pit in a ring of chipped paint.
  const c = Object.assign(document.createElement('canvas'), {width: 64, height: 64}), g = c.getContext('2d')
  const disc = g.createRadialGradient(32, 32, 2, 32, 32, 30)
  for (const [t, color] of [[0, '#0b0a09ff'], [0.26, '#15120fff'], [0.36, '#7d756999'], [0.6, '#6d665b48'], [1, '#6d665b00']]) disc.addColorStop(t, color)
  g.fillStyle = disc
  g.fillRect(0, 0, 64, 64)
  const pit = new T.CanvasTexture(c)
  pit.colorSpace = T.SRGBColorSpace
  const most = 160, holes = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshStandardMaterial({
    map: pit, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  }), most)
  holes.instanceMatrix.setUsage(T.DynamicDrawUsage)
  holes.frustumCulled = false
  holes.receiveShadow = true
  holes.count = 0
  scene.add(holes)
  const pose = new T.Object3D(), dir = new T.Vector3(), waiting = [], known = new WeakMap()
  function strike({from, point, root}) {
    const far = from.distanceTo(point)
    const hit = known.get(root)?.(from, dir.copy(point).sub(from).normalize(), Math.max(0, far - 0.4), far + 2.7)
    if (hit) stamp(hit.point, hit.side)
  }
  let hole = 0, next = 0
  function stamp(point, side) {
    pose.position.copy(point).addScaledVector(side, 0.012)
    pose.lookAt(pose.position.x + side.x, pose.position.y + side.y, pose.position.z + side.z)
    pose.rotateZ(Math.random() * 7)
    pose.scale.setScalar(0.09 + Math.random() * 0.05)
    pose.updateMatrix()
    holes.setMatrixAt(hole % most, pose.matrix)
    holes.count = Math.min(most, ++hole)
    holes.instanceMatrix.needsUpdate = true
  }
  return {
    // The mark appears when the round arrives.
    hole(root, from, point, at) {
      if (waiting.length < 40) waiting.push({root, from: from.clone(), point: point.clone(), at})
    },
    // One search a frame keeps a burst from costing a frame.
    update(now) {
      const i = waiting.findIndex(w => w.at <= now)
      if (i >= 0) strike(waiting.splice(i, 1)[0])
    },
    add(point, ground, size) {
      if (point.y - ground(point.x, point.z) > 2.5 || ground(point.x, point.z) < -0.3) return
      const a = Math.random() * 7, c = Math.cos(a) * size, s = Math.sin(a) * size, base = next * n * 3
      for (let i = 0; i < n; i++) {
        const u = plane.attributes.position.getX(i), v = plane.attributes.position.getY(i)
        const x = point.x + u * c - v * s, z = point.z + u * s + v * c
        place.set([x, ground(x, z) + 0.035, z], base + i * 3)
      }
      next = (next + 1) % count
      geo.attributes.position.needsUpdate = true
      mesh.visible = true
    },
    // Called when a battle begins: the walls of each map are read once.
    clear(root) {
      if (root && !known.has(root)) known.set(root, makeWalls(root))
      holes.count = hole = waiting.length = 0
      place.fill(0)
      next = 0
      geo.attributes.position.needsUpdate = true
      mesh.visible = false
    }
  }
}
