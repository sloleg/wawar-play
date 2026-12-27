import * as T from './three.js'

// `on` is true while the shadow maps are drawn, `near` while it is the fine one around the camera.
export const casting = {on: false, near: false}
// A mesh with these layers casts a shadow and is left out of the picture itself.
export const shadowOnly = () => ({mask: 0, test: () => casting.on})

// A house or a crate is made of a mesh per material, but its shadow needs no materials:
// one mesh of all the solid parts casts it. Only for things whose parts never move or hide on their own.
export function oneShadow(root) {
  if (root.userData.oneShadow) return
  root.userData.oneShadow = true
  root.updateWorldMatrix(true, true)
  const back = root.matrixWorld.clone().invert(), local = new T.Matrix4(), p = new T.Vector3(), sides = new Map()
  root.traverse(o => {
    const m = o.material
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.castShadow || Array.isArray(m) || m.transparent || m.alphaTest > 0) return
    const side = m.shadowSide ?? m.side
    if (!sides.has(side)) sides.set(side, [])
    sides.get(side).push(o)
  })
  for (const [side, parts] of sides) {
    if (parts.length < 2) continue
    const points = [], index = []
    for (const o of parts) {
      const at = o.geometry.attributes.position, ix = o.geometry.index, first = points.length / 3
      local.multiplyMatrices(back, o.matrixWorld)
      for (let i = 0; i < at.count; i++) points.push(...p.fromBufferAttribute(at, i).applyMatrix4(local))
      const n = ix ? ix.count : at.count, turned = local.determinant() < 0
      for (let i = 0; i < n; i += 3) {
        const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2
        index.push(first + a, first + (turned ? c : b), first + (turned ? b : c))
      }
      o.castShadow = false
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setIndex(index)
    const cast = new T.Mesh(g, new T.MeshBasicMaterial({side}))
    cast.name = 'shadow'
    cast.castShadow = true
    cast.layers = shadowOnly()
    root.add(cast)
  }
}
