import {Group} from '../three.js'
import {navigator3D} from '../path3.js'
import {fit} from '../solids.js'
import {landscape, road} from '../world.js'
import {campBoxes, forts, platoon, vec} from './rules.js'

// Every map returns the same description: root, nav, barriers, forts, surface,
// crowns, half (metres from the centre to the edge of the tactical map).
export const maps = {
  farm: {title: 'Ферма', sector: 'D4', size: 4, note: '4 × 4 · 84 м между базами', load: farm},
  island: {title: 'Остров Сосновка', sector: 'B7', size: 7, note: '7 × 7 · 250 м между базами', load: island}
}

// Both maps stay at the scene origin. Vegetation changes instance buffers and
// visibility only. Moving models are attached to the root later by buildModels.
function freezeScenery(root) {
  root.userData.mapRoot = true
  root.updateMatrixWorld(true)
  root.traverse(o => {
    if (o === root) return
    o.matrixAutoUpdate = false
    o.matrixWorldAutoUpdate = false
  })
}

async function farm(gpu) {
  const root = new Group()
  const world = await landscape(root, gpu, forts, forts.flatMap(f => campBoxes(f)))
  freezeScenery(root)
  // What a boot comes down on.
  const footing = (x, z) => Math.abs(x - road(z)) < 3.4 ? 'concrete' : 'grass'
  return Object.assign(world, {root, forts, footing, 
    // Where bots go: along the road, round by the western or by the eastern yards. The way round
    // is open more often, so the strongholds here are stronger and a battle still lasts 15 minutes.
    flanks: [3, -24, 3, 30], fortHealth: 9800, half: 50,
    points: {radius: 7, list: [{x: 0, z: 18}, {x: 0, z: 0}, {x: 0, z: -18}]}, plants: root.userData.flora})
}

export async function island() {
  const [{buildIsland}, plan] = await Promise.all([import('../island.js'), import('../island-plan.js')])
  const kit = await buildIsland(null)
  freezeScenery(kit.root)
  const bases = kit.barriers.filter(b => b.kind === 'fort')
  bases.forEach((b, base) => Object.assign(b, {base, turn: b.a}))
  kit.barriers.push(...bases.flatMap(b => campBoxes(b, kit.land?.ground)))
  const parts = kit.barriers.flatMap(fit)
  const nav = navigator3D([...parts, ...plan.shoreline()], {limit: 122, half: 203, open: plan.dry, reach: 40, land: kit.land})
  const [sx, sz] = plan.toWorld(...plan.spawns[0])
  function surface(p) {
    let nearest = 0.25 ** 2, material = kit.land && p.y < -0.4 ? 'water' : 'dust'
    for (const b of parts) {
      const x = p.x - b.x, z = p.z - b.z, c = Math.cos(b.a), s = Math.sin(b.a)
      const u = Math.max(0, Math.abs(x * c - z * s) - b.w / 2)
      const v = Math.max(0, Math.abs(x * s + z * c) - b.d / 2)
      const y = Math.max(0, p.y - (b.y ?? 0) - b.h, b.over ? b.y - p.y : 0)
      const d = u * u + v * v + y * y
      if (d < nearest) {
        nearest = d
        material = b.material
      }
    }
    return material
  }
  const footing = (x, z) => plan.onPier(plan.toPlan(x, z), 0) ? 'wood' : plan.road(plan.toPlan(x, z)) < 0 ? 'concrete' : 'grass'
  const focus = vec()
  return {
    root: kit.root, nav, surface, footing, squad: platoon, barriers: kit.barriers, forts: bases, crowns: [],
    start: {x: sx, z: sz}, lanes: plan.lanes, rally: plan.rally, cruise: kit.land ? 24 : 19,
    // The plan is stored turned by 180 degrees: its north looks along +z.
    // With a way through the panel yard more drones get through: a stronger hull keeps the 15 minutes.
    // The board house, the panel yard and the grove: A and C are equally far from the landing
    // of their side, B is as far from both. The northern farm is too close to the landing.
    points: {radius: 12, list: [{x: -2, z: -35}, {x: -40, z: -15}, {x: -15, z: 30}]},
    fortHealth: 6600, half: 125, flip: true, far: 330, follow: true, focus,
    plants: camera => kit.update(camera, focus, performance.now() / 1000),
    paint(pen) {
      const s = plan.SCALE
      pen.save()
      pen.transform(-s, 0, 0, -s, plan.CENTER[0] * s, plan.CENTER[1] * s)
      plan.drawPlan(pen)
      pen.restore()
    }
  }
}
