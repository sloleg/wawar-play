import * as T from '../three.js'

// What a round really strikes. The collision boxes stand a little proud of the
// walls, so upright faces of the visible scenery are kept in a coarse grid.
const size = 4, key = (i, j) => i * 4096 + j
export function makeWalls(root) {
  const tris = [], grid = new Map(), props = []
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3(), e = new T.Vector3()
  const corners = (geo, i, m) => {
    const p = geo.attributes.position, x = geo.index
    ;[a, b, c].forEach((v, k) => v.fromBufferAttribute(p, x ? x.getX(i + k) : i + k).applyMatrix4(m))
  }
  const upright = () => {
    n.subVectors(b, a).cross(e.subVectors(c, a))
    const l = n.length()
    return l > 1e-7 && Math.abs(n.y) < l * 0.6
  }
  root.traverse(o => {
    const m = o.material
    if (!o.isMesh || o.isSkinnedMesh || o.matrixWorldAutoUpdate !== false || !m || Array.isArray(m) || m.transparent || m.alphaTest || o.userData.leafPart !== undefined) return
    const geo = o.geometry, count = geo.index?.count ?? geo.attributes.position.count
    if (o.isInstancedMesh) {
      geo.boundingSphere ?? geo.computeBoundingSphere()
      for (let i = 0; i < o.count; i++) {
        const matrix = new T.Matrix4()
        o.getMatrixAt(i, matrix)
        matrix.premultiply(o.matrixWorld)
        const ball = geo.boundingSphere.clone().applyMatrix4(matrix)
        if (ball.radius < 40) props.push({geo, count, matrix, ball})
      }
      return
    }
    for (let i = 0; i < count; i += 3) {
      corners(geo, i, o.matrixWorld)
      if (!upright()) continue
      const at = tris.length
      tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      const x1 = Math.floor(Math.max(a.x, b.x, c.x) / size), z1 = Math.floor(Math.max(a.z, b.z, c.z) / size)
      for (let x = Math.floor(Math.min(a.x, b.x, c.x) / size); x <= x1; x++)
        for (let z = Math.floor(Math.min(a.z, b.z, c.z) / size); z <= z1; z++) {
          const k = key(x, z)
          grid.get(k)?.push(at) ?? grid.set(k, [at])
        }
    }
  })
  const place = new Float32Array(tris), ray = new T.Ray(), from = new T.Vector3(), end = new T.Vector3(), spot = new T.Vector3()
  // The nearest face the ray meets from outside, between `near` and `far` metres.
  return (origin, dir, near, far) => {
    from.copy(origin).addScaledVector(dir, near)
    end.copy(origin).addScaledVector(dir, far)
    ray.set(from, dir)
    let best = far - near, found = null
    const test = () => {
      if (!ray.intersectTriangle(a, b, c, true, spot)) return
      const d = spot.distanceTo(from)
      if (d >= best || !upright()) return
      best = d
      found = {point: spot.clone(), side: n.clone().normalize()}
    }
    const x1 = Math.floor(Math.max(from.x, end.x) / size), z1 = Math.floor(Math.max(from.z, end.z) / size)
    for (let x = Math.floor(Math.min(from.x, end.x) / size); x <= x1; x++)
      for (let z = Math.floor(Math.min(from.z, end.z) / size); z <= z1; z++)
        for (const i of grid.get(key(x, z)) ?? []) {
          a.fromArray(place, i)
          b.fromArray(place, i + 3)
          c.fromArray(place, i + 6)
          test()
        }
    for (const {geo, count, matrix, ball} of props) {
      if (ray.distanceSqToPoint(ball.center) > ball.radius ** 2 || ball.center.distanceTo(from) > ball.radius + far - near) continue
      for (let i = 0; i < count; i += 3) {
        corners(geo, i, matrix)
        test()
      }
    }
    return found
  }
}
