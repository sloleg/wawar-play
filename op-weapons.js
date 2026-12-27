// Taken from the soldier range by source/operator-code.mjs. Change it there, or in the list of changes in that script.
// Procedural weapons. Weapon space: +Z muzzle, +Y up, +X left; origin = centre of the right palm on the grip.
import * as THREE from './three.js';
import { RoundedBoxGeometry } from './op-box.js';
import { V, basis, D2R } from './op-util.js';

const mat = (color, metalness = 0.5, roughness = 0.5, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const M = {
  steel: mat(0x3a4048, 0.75, 0.38), dark: mat(0x1b1f24, 0.4, 0.6), poly: mat(0x2b3036, 0.1, 0.75),
  tan: mat(0x8d8264, 0.15, 0.7), yellow: mat(0xf2c230, 0.1, 0.55), glass: mat(0x5fd4ff, 0.2, 0.1, { emissive: 0x1a6f90, transparent: true, opacity: 0.45 }),
};
function box(p, m, w, h, l, x, y, z, rotX = 0, r = 0.005) {
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 3, h / 3, l / 3)), m);
  o.position.set(x, y, z); o.rotation.x = rotX; o.castShadow = true; p.add(o); return o;
}
function tube(p, m, r, l, y, z, r2 = r) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, l, 14), m);
  o.rotation.x = Math.PI / 2; o.position.set(0, y, z); o.castShadow = true; p.add(o); return o;
}
// hand frame = point in palm + orientation (local X = fingers, local Y = palm normal)
const hand = (pos, fingers, palm, curl = 1) => ({ pos, quat: basis(fingers, palm), curl });

function rifle() {
  const g = new THREE.Group();
  box(g, M.steel, 0.052, 0.075, 0.30, 0, 0.075, 0.075);
  box(g, M.tan, 0.056, 0.035, 0.20, 0, 0.055, 0.08);
  box(g, M.poly, 0.036, 0.105, 0.046, 0, -0.012, -0.006, 0.28, 0.01);              // grip
  box(g, M.dark, 0.012, 0.008, 0.075, 0, 0.004, 0.062);                              // guard
  box(g, M.dark, 0.008, 0.028, 0.008, 0, 0.02, 0.045, -0.2);                         // trigger
  box(g, M.poly, 0.036, 0.042, 0.13, 0, 0.082, -0.125);                              // stock
  box(g, M.tan, 0.044, 0.115, 0.11, 0, 0.055, -0.225, 0, 0.012);
  box(g, M.dark, 0.046, 0.125, 0.018, 0, 0.052, -0.285, 0, 0.006);
  box(g, M.tan, 0.054, 0.062, 0.25, 0, 0.076, 0.345, 0, 0.012);                      // handguard
  for (let i = 0; i < 4; i++) box(g, M.dark, 0.058, 0.016, 0.034, 0, 0.078, 0.262 + i * 0.054);
  box(g, M.dark, 0.022, 0.012, 0.42, 0, 0.118, 0.215);                               // rail
  box(g, M.poly, 0.032, 0.09, 0.036, 0, -0.002, 0.3, -0.12, 0.01);                 // foregrip
  tube(g, M.steel, 0.011, 0.16, 0.078, 0.54); tube(g, M.dark, 0.018, 0.075, 0.078, 0.625, 0.016);
  box(g, M.dark, 0.042, 0.022, 0.085, 0, 0.133, 0.06);                               // optic
  box(g, M.dark, 0.006, 0.05, 0.05, 0.021, 0.163, 0.075); box(g, M.dark, 0.006, 0.05, 0.05, -0.021, 0.163, 0.075);
  box(g, M.dark, 0.048, 0.007, 0.055, 0, 0.19, 0.075); box(g, M.glass, 0.036, 0.042, 0.003, 0, 0.163, 0.09);
  box(g, M.yellow, 0.058, 0.01, 0.07, 0, 0.098, -0.0); box(g, M.yellow, 0.046, 0.022, 0.012, 0, 0.09, -0.205);
  const bolt = box(g, M.steel, 0.03, 0.014, 0.02, 0.036, 0.094, 0.15);
  const mag = new THREE.Group();
  box(mag, M.dark, 0.03, 0.1, 0.062, 0, -0.03, 0, 0.0, 0.006); box(mag, M.dark, 0.03, 0.085, 0.06, 0, -0.108, 0.012, -0.22, 0.006);
  box(mag, M.yellow, 0.032, 0.01, 0.064, 0, -0.146, 0.02, -0.22);
  mag.position.set(0, 0.03, 0.135); g.add(mag);
  return {
    name: 'rifle', label: 'Винтовка', group: g, mag, bolt, boltTravel: -0.07, muzzle: V(0, 0.078, 0.67), eject: V(-0.03, 0.09, 0.1), sightY: 0.163,
    auto: true, rpm: 640, damage: 24, magSize: 30, recoil: { z: 1.5, pitch: 7, cam: 0.0085, side: 0.004 }, spread: [0.013, 0.0025], handling: 1,
    right: hand(V(0, 0, 0), V(0, -0.08, 1), V(1, 0, 0)),
    anchors: {
      support: hand(V(0, 0.0, 0.3), V(-0.35, 0.05, 1), V(-1, 0.05, -0.35)),
      mag: hand(V(0, -0.075, 0.145), V(-0.3, 0.1, 1), V(-1, 0.1, -0.3), 0.8), magOut: hand(V(0.03, -0.25, 0.17), V(-0.3, 0.1, 1), V(-1, 0.1, -0.3), 0.8),
      bolt: hand(V(0.045, 0.115, 0.15), V(-0.7, 0.1, 0.7), V(-0.3, -1, 0), 0.65), boltBack: hand(V(0.045, 0.115, 0.075), V(-0.7, 0.1, 0.7), V(-0.3, -1, 0), 0.65),
    },
  };
}
function pistol() {
  const g = new THREE.Group();
  box(g, M.poly, 0.03, 0.105, 0.05, 0, -0.012, -0.004, 0.22, 0.01);
  box(g, M.poly, 0.03, 0.03, 0.165, 0, 0.047, 0.065);
  box(g, M.dark, 0.01, 0.007, 0.06, 0, 0.006, 0.055); box(g, M.dark, 0.01, 0.035, 0.007, 0, 0.022, 0.084); box(g, M.dark, 0.007, 0.022, 0.007, 0, 0.022, 0.045, -0.2);
  const slide = new THREE.Group(); g.add(slide);
  box(slide, M.steel, 0.031, 0.036, 0.2, 0, 0.081, 0.062);
  for (let i = 0; i < 4; i++) box(slide, M.dark, 0.033, 0.026, 0.004, 0, 0.081, -0.028 + i * 0.009);
  box(slide, M.yellow, 0.033, 0.006, 0.05, 0, 0.069, 0.11); box(slide, M.dark, 0.005, 0.01, 0.008, 0, 0.104, 0.15); box(slide, M.dark, 0.02, 0.01, 0.008, 0, 0.104, -0.028);
  tube(g, M.dark, 0.009, 0.03, 0.083, 0.17);
  const mag = new THREE.Group(); box(mag, M.steel, 0.02, 0.09, 0.032, 0, 0, 0, 0.22); box(mag, M.dark, 0.03, 0.012, 0.05, 0, -0.05, -0.011, 0.22);
  mag.position.set(0, -0.015, -0.004); g.add(mag);
  return {
    name: 'pistol', label: 'Пистолет', group: g, mag, bolt: slide, boltTravel: -0.045, muzzle: V(0, 0.083, 0.19), eject: V(-0.02, 0.09, 0.04), sightY: 0.108,
    auto: false, rpm: 420, damage: 34, magSize: 15, recoil: { z: 1.1, pitch: 24, cam: 0.013, side: 0.005 }, spread: [0.01, 0.003], handling: 1.8,
    right: hand(V(0, 0, 0), V(0, -0.08, 1), V(1, 0, 0)),
    anchors: {
      support: hand(V(0.012, -0.022, 0.026), V(-0.55, -0.12, 0.85), V(-0.9, 0.1, -0.55), 0.85),
      mag: hand(V(0.0, -0.085, -0.01), V(-0.5, -0.2, 0.8), V(0, 1, 0.2), 0.6), magOut: hand(V(0.02, -0.21, -0.04), V(-0.5, -0.2, 0.8), V(0, 1, 0.2), 0.6),
      bolt: hand(V(0, 0.115, -0.015), V(-1, 0, 0.25), V(0, -1, 0), 0.6), boltBack: hand(V(0, 0.115, -0.065), V(-1, 0, 0.25), V(0, -1, 0), 0.6),
    },
  };
}
/** Drop-leg holster, in the stowed pistol's space (+Z down the thigh, +X towards the leg). */
export function makeHolster() {
  const g = new THREE.Group(), kydex = mat(0x24282a, 0.1, 0.7), web = mat(0x3f4232, 0, 0.95);
  box(g, kydex, 0.046, 0.05, 0.19, 0.002, 0.082, 0.085, 0, 0.012); box(g, kydex, 0.04, 0.045, 0.085, 0.002, 0.045, 0.07, 0, 0.012);
  box(g, kydex, 0.012, 0.11, 0.15, 0.03, 0.055, 0.075, 0, 0.005); box(g, web, 0.01, 0.045, 0.17, 0.034, 0.05, -0.07);
  return g;
}
export const makePistol = pistol;

// Reload timelines, seconds. `hand`: left-hand anchor per key; tilt/pull: how the weapon is presented.
const R = D2R;
export const RELOAD = {
  rifle: empty => ({
    dur: empty ? 2.55 : 2.05,
    hand: [[0, 'support'], [0.24, 'mag'], [0.36, 'mag'], [0.52, 'magOut'], [0.86, 'pouch'], [0.98, 'pouch'], [1.32, 'magOut'], [1.46, 'mag'], [1.6, 'mag'],
      ...(empty ? [[1.84, 'bolt'], [1.9, 'bolt'], [2.04, 'boltBack'], [2.42, 'support']] : [[1.95, 'support']])],
    grab: 0.34, drop: 0.6, fresh: 0.92, seat: 1.46, bolt: empty ? [1.9, 2.04, 2.09] : null,
    pitch: [[0, 0], [0.26, -14 * R], [0.5, -17 * R], [0.9, -9 * R], [1.35, -17 * R], [1.47, -21 * R], [1.6, -12 * R], [empty ? 2.4 : 1.95, 0]],
    roll: [[0, 0], [0.28, -24 * R], [1.5, -24 * R], [1.8, empty ? 20 * R : -8 * R], [empty ? 2.1 : 1.85, empty ? 18 * R : -4 * R], [empty ? 2.45 : 2.0, 0]],
    yaw: [[0, 0], [0.3, 12 * R], [1.5, 12 * R], [empty ? 2.4 : 1.95, 0]],
    y: [[0, 0], [0.3, 0.02], [1.42, 0.0], [1.48, 0.028], [1.6, 0], [2, 0]],
  }),
  pistol: empty => ({
    dur: empty ? 1.75 : 1.45,
    hand: [[0, 'support'], [0.22, 'mag'], [0.55, 'pouch'], [0.66, 'pouch'], [0.92, 'magOut'], [1.02, 'mag'], [1.1, 'mag'],
      ...(empty ? [[1.28, 'bolt'], [1.33, 'bolt'], [1.44, 'boltBack'], [1.66, 'support']] : [[1.34, 'support']])],
    grab: 9, drop: 0.16, fresh: 0.6, seat: 1.02, bolt: empty ? [1.33, 1.44, 1.48] : null, locked: empty,
    pitch: [[0, 0], [0.2, -22 * R], [0.9, -26 * R], [1.03, -32 * R], [1.2, -12 * R], [empty ? 1.65 : 1.34, 0]],
    roll: [[0, 0], [0.2, -28 * R], [1.05, -26 * R], [empty ? 1.65 : 1.34, 0]],
    yaw: [[0, 0], [0.2, 14 * R], [1.05, 14 * R], [empty ? 1.65 : 1.34, 0]],
    y: [[0, 0], [0.25, 0.05], [0.96, 0.04], [1.03, 0.065], [1.15, 0.03], [empty ? 1.65 : 1.34, 0]],
    z: [[0, 0], [0.25, -0.15], [1.1, -0.14], [empty ? 1.65 : 1.34, 0]],
  }),
};
