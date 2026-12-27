// Taken from the soldier range by source/operator-code.mjs. Change it there, or in the list of changes in that script.
import * as THREE from './three.js';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const Q = () => new THREE.Quaternion();
export const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
export const rx = a => Q().setFromAxisAngle(X, a);
export const ry = a => Q().setFromAxisAngle(Y, a);
export const rz = a => Q().setFromAxisAngle(Z, a);
export const euler = (x, y, z) => ry(y).multiply(rx(x)).multiply(rz(z));
export const D2R = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const damp = (a, b, l, dt) => lerp(b, a, Math.exp(-l * dt));
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const dampAngle = (a, b, l, dt) => a + wrap(b - a) * (1 - Math.exp(-l * dt));
export const approach = (a, b, d) => a < b ? Math.min(b, a + d) : Math.max(b, a - d);
/** Orientation whose local X runs along `x` and whose Y leans towards `p`. */
export function basis(x, p) {
  const a = x.clone().normalize(), c = a.clone().cross(p).normalize(), b = c.clone().cross(a);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, c));
}
export class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  step(dt, target = 0) {
    for (let n = Math.ceil(dt / 0.006), h = dt / n; n--;) {
      this.v += (this.k * (target - this.x) - this.c * this.v) * h; this.x += this.v * h;
    }
    return this.x;
  }
}
/** Piecewise track [[t, value], ...] with smoothstep between keys. */
export function track(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) {
    const [a, va] = keys[i - 1], [b, vb] = keys[i];
    return lerp(va, vb, smooth((t - a) / (b - a)));
  }
  return keys[keys.length - 1][1];
}
