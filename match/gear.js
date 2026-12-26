// The drone pilot's things: a laptop with the picture from the drone and the aerials on the helmet.
let laptop = null, aerials = null, radar = null
const camp = {}
// The camp behind the truck, in metres from the middle of the stronghold: name, x, y, z, turn.
const things = [
  ['field_kitchen', -3.6, 0, 3.75, 0.3], ['folding_wooden_stool', -2.7, 0, 3.5, 0.5], ['modified_thermos', -2.7, 0.44, 3.5, 1.1],
  ['metal_jerrycan_green', -4.7, 0, 3.3, 1.2], ['metal_jerrycan_green', -4.75, 0, 3.6, 1.5],
  ['old_military_crate', 3.3, 0, 3.75, 0], ['vintage_radio_transceiver', 2.85, 0.31, 3.75, 3.1],
  ['folding_wooden_stool', 1.9, 0, 3.5, 0.2], ['ammo_box', 4.45, 0, 3.5, 0.2], ['ammo_box', 4.6, 0, 3.6, 0.5]
]
const plain = ['field_kitchen', 'old_military_crate', 'vintage_radio_transceiver']

export async function loadGear(mobile) {
  const {GLTFLoader} = await import('../gltf-loader.js')
  const loader = new GLTFLoader()
  const load = file => loader.loadAsync(file).then(({scene}) => {
    scene.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
    return scene
  })
  // Without them the pilot keeps the plain case, so a failed download stops nothing.
  const [a, b] = await Promise.allSettled([load('operator-antennas.glb'), mobile ? null : load('operator-laptop.glb')])
  const names = mobile ? plain : [...new Set(things.map(t => t[0]))]
  await Promise.allSettled(names.map(async name => { camp[name] = await load(`hq-${name}.glb`) }))
  radar = await load(mobile ? 'hq-radar-truck-mobile.glb' : 'hq-radar-truck.glb').catch(() => null)
  aerials = a.value ?? null
  laptop = b.value ?? null
}

// The truck of the stronghold, or null: then an armoured carrier stands there.
export const makeRadar = () => radar?.clone() ?? null

export function wearAerials(root) {
  const head = aerials && root.getObjectByName('Head')
  if (!head) return
  const kit = aerials.clone()
  kit.rotation.x = Math.PI / 2
  head.add(kit)
}

// level(x, z): how high the ground is there, against the middle of the stronghold.
export function pitchCamp(root, level) {
  for (const [name, x, y, z, turn] of things) {
    const thing = camp[name]?.clone()
    if (!thing) continue
    thing.position.set(x, y + level(x, z), z)
    thing.rotation.y = turn
    root.add(thing)
  }
}

export const makeLaptop = () => laptop?.clone() ?? null
