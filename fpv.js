// Nominal endurance in game seconds. Charge tracks the extra load of
// maintaining speed or climbing, independently of the camera frame rate.
export const flightTime = 90
export const restingHeight = 0.13

// Acceleration in m/s². Active thrust (including countersteering) is
// stronger than the automatic brake that settles the drone into a hover.
const thrust = 16, hoverBrake = 10

// Slow the final vertical approach using the same stopping distance as
// the hover brake. The last few centimetres are flown at a crawl.
export function descentSpeed(height, maxSpeed) {
  const clearance = Math.max(0, height - restingHeight)
  return Math.min(maxSpeed, Math.sqrt(2 * hoverBrake * clearance) + 0.35)
}

export function flightStep(velocity, target, dt) {
  const acceleration = target.lengthSq() ? thrust : hoverBrake
  const ramp = velocity.distanceTo(target) / acceleration
  // Integrate the ramp at mean speed, then coast at the requested speed
  // for any time left in this tick. Reaching zero stops all drift exactly.
  const half = Math.min(ramp, dt) / 2
  const displacement = velocity.clone().multiplyScalar(half)
  if (ramp <= dt) velocity.copy(target)
  else velocity.lerp(target, dt / ramp)
  return displacement.addScaledVector(velocity, dt - half)
}

// Lean into actual motion in the drone's local frame, including on replay.
// Only part of the bank reaches the pilot camera so the reticle stays usable.
export function attitude(velocity, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const pitch = (velocity.x * s + velocity.z * c) * 0.02
  const roll = (velocity.z * s - velocity.x * c) * 0.02
  return {pitch, roll, cameraRoll: roll * 0.28}
}

export function drain(charge, velocity, dt) {
  const load = 1 + 0.36 * velocity.lengthSq() / (16 * 16) + 0.22 * Math.max(0, velocity.y) / 9.5
  return Math.max(0, charge - 100 * load * dt / flightTime)
}

export function remaining(charge) {
  return Math.ceil(flightTime * charge / 100)
}

export function signalStrength(nav, pilot, drone) {
  const antenna = pilot.clone()
  antenna.y += 1.15
  const clear = 100 / (1 + antenna.distanceTo(drone) / 215)
  return Math.max(5, Math.round(clear) - (nav.blocked(antenna, drone) ? 38 : 0))
}
