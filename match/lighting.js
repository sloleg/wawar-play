import {skyTurn} from '../engine.js'
import {lightSmoke} from '../gfx.js'

// All four views share the same shadow map, sky photograph and environment.
// Directions are in map coordinates, with east along +X and north along -Z.
const skies = {
  morning: {
    direction: [1, 0.39, -0.46], key: 0xffc28c, intensity: 3.9,
    fill: 0xc3e1ff, bounce: 0x896e5c, ambient: 0.92, environment: 1.15,
    horizon: 0xffd0ac, zenith: 0xd4eaff, disk: 0xffe6bc,
    cool: 0x9ab8c5, warm: 0xffc799,
    fallback: 'sepia(12%) brightness(1.05) contrast(.96)'
  },
  day: {
    direction: [-1.18, 0.82, -0.74], key: 0xffdaae, intensity: 4.1,
    fill: 0xc7dff8, bounce: 0x81684e, ambient: 0.78, environment: 1.32,
    horizon: 0xfff8ed, zenith: 0xf2f9ff, disk: 0xfff8d5,
    cool: 0xa2b9cb, warm: 0xffdaa9,
    fallback: 'none'
  },
  evening: {
    direction: [-1, 0.24, -0.22], key: 0xff9b54, intensity: 4.7,
    fill: 0xc7b7ef, bounce: 0x9a6756, ambient: 1.05, environment: 1.2,
    horizon: 0xff9267, zenith: 0x8c88be, disk: 0xffba70,
    cool: 0x887f9a, warm: 0xff8953,
    fallback: 'sepia(43%) saturate(1.34) hue-rotate(-22deg) brightness(.91)'
  },
  night: {
    direction: [0.65, 0.84, -0.87], key: 0xa2c8ff, intensity: 2.25,
    fill: 0xabcfff, bounce: 0x727d9e, ambient: 1.45, environment: 0.58,
    horizon: 0x3e6089, zenith: 0x1f314c, disk: 0xdfefff,
    cool: 0x293d54, warm: 0x57789e,
    fallback: 'sepia(38%) hue-rotate(160deg) saturate(1.22) brightness(.68)'
  }
}

export function setLighting(view, scene, canvas, period, north) {
  const profile = Object.hasOwn(skies, period) ? skies[period] : skies.day
  // The software renderer bakes daylight and shadows into its pixel buffer.
  // Grade only the 3D canvas, leaving the overlay and controls untouched.
  if (!view.gpu) {
    canvas.style.filter = profile.fallback
    return
  }
  const {sun, key, fill, sky, turn, cool, warm} = view.lighting
  sun.fromArray(profile.direction).normalize()
  if (north) sun.set(-sun.x, sun.y, -sun.z)
  key.color.set(profile.key)
  key.intensity = profile.intensity
  fill.color.set(profile.fill)
  fill.groundColor.set(profile.bounce)
  fill.intensity = profile.ambient
  cool.set(profile.cool)
  warm.set(profile.warm)
  sky.ground.value.copy(fill.groundColor)
  sky.horizon.value.set(profile.horizon)
  sky.zenith.value.set(profile.zenith)
  sky.disk.value.set(profile.disk)

  // Turn the bright patch of cloud and its reflections with the shadows.
  sky.turn.value = skyTurn(sun)
  scene.environmentRotation.y = (sky.turn.value - turn) * 2 * Math.PI
  scene.environmentIntensity = profile.environment
  lightSmoke(key, fill)
  view.relight?.()
}
