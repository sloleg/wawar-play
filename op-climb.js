// Taken from the soldier range by source/operator-code.mjs. Change it there, or in the list of changes in that script.
// Getting over and onto obstacles. Motion capture picked by height; only the height is warped, during the take-off, so hands and feet meet the real edge.
// Local frame: origin on the obstacle face at the ground the move starts from, +Z into the obstacle, +X left, +Y up.
import { V, Q, X, Y, Z, rx, clamp, lerp, smooth, basis } from './op-util.js';

const FEET = ['Left', 'Right'], SOLE = 0.05, LEAD = 0.16; // SOLE: height of the recorded ankle over the ground
const RATE = { vaultLow: 1, vaultHigh: 1, up11: 1.15, up13: 1.2, up20: 1.25 };
// when the actor is up and can go on: [moving on, stopping] in clip time, and the phase of the run cycle that has the same foot down
const EXIT = { vaultLow: [0.96, 9, 0.45], vaultHigh: [0.97, 9, 0.45], up11: [0.95, 1.1, 0.95], up13: [1.32, 1.42, 0.93], up20: [1.38, 1.46, 0.93] };
const pick = (over, h, air) => over ? (h < 1.12 ? 'vaultLow' : 'vaultHigh') : h < (air ? 1.0 : 1.2) ? 'up11' : h < (air ? 1.4 : 1.65) ? 'up13' : 'up20';

export class Climb {
  /** l: World.ledge() result. body: { leg, ankle, hipUp } of the character. air: the edge is caught in mid-air. */
  constructor(l, pos, speed, clips, body, air = false) {
    this.type = l.canOver && !air ? 'vault' : l.canStand ? 'mantle' : 'vault'; this.name = pick(this.type == 'vault', l.h, air); const c = this.clip = clips[this.name];
    this.l = l; this.body = body; this.sc = body.leg / c.leg; this.h = l.h; this.t = 0; this.air = air; this.speed = speed;
    this.fwd = l.n.clone().negate(); this.left = V(this.fwd.z, 0, -this.fwd.x); this.yaw = Math.atan2(this.fwd.x, this.fwd.z); this.o = V(l.edge.x, pos.y, l.edge.z);
    const d = pos.clone().sub(this.o); this.x0 = d.dot(this.left); this.z0 = d.dot(this.fwd);
    this.dh = this.h - c.h * this.sc; this.zs = this.type == 'vault' ? Math.min(0.3, l.depth / 2) : 0; this.end = (c.n - 1) / c.fps; this.drop = this.type == 'vault' ? l.over.y - pos.y : 0; if (this.type == 'vault' && l.floor < l.over.y - 0.5) this.drop = 0;
    // join the recording where its run-up is as far from the wall as the player, but never after the take-off
    const z = t => this.at(c.hip, t).z * this.sc + this.zs; this.c0 = air ? c.grab - 0.1 : 0; if (!air) while (this.c0 < c.off && z(this.c0) < this.z0) this.c0 += 1 / 120;
    this.slip = this.z0 - z(this.c0); this.rate = this.type == 'vault' ? clamp(speed / 4.1, 0.95, 1.35) : RATE[this.name] * clamp(0.92 + speed * 0.025, 0.95, 1.08);
    this.zEnd = z(this.end); this.back = this.type == 'mantle' ? Math.min(l.depth - 0.27, 0.36) - this.zEnd : 0; // both feet well onto the top
    this.vz = t => (z(Math.min(this.end, t + 0.1)) - z(Math.max(0, t - 0.1))) / (Math.min(this.end, t + 0.1) - Math.max(0, t - 0.1)); // recorded forward speed
    this.fall = this.type == 'vault' && l.floor < l.over.y - 0.5; // nothing to land on behind it: over the top and into a fall
    this.dur = (Math.min(this.end, EXIT[this.name][1]) - this.c0) / this.rate; this.phase = EXIT[this.name][2];
    const w = { Left: [9, 9], Right: [9, 9] }; for (let t = 0; t <= this.dur; t += 1 / 60) { this.t = t; const o = this.pose().feet; for (const f of FEET) { if (this.type == 'mantle' ? o[f].p.z <= -0.1 || o[f].p.y < this.h - 0.12 : w[f][0] == 9 && o[f].p.z > -0.1) w[f][0] = t; if (this.type == 'vault' && w[f][1] == 9 && o[f].p.z > l.depth + 0.1) w[f][1] = t; } }
    this.cross = w; this.t = 0;
  }
  at(a, t) { const f = clamp(t * this.clip.fps, 0, this.clip.n - 1), i = Math.min(this.clip.n - 2, Math.floor(f)), u = f - i; return V(...a[i]).lerp(V(...a[i + 1]), u); }
  rot(k, t) { const a = this.clip.q[k], f = clamp(t * this.clip.fps, 0, this.clip.n - 1), i = Math.min(this.clip.n - 2, Math.floor(f)); return Q().set(...a[i]).slerp(Q().set(...a[i + 1]), f - i); }
  get clipT() { return this.c0 + this.t * this.rate; }
  /** Advance. A running start keeps its speed: the recording is played as fast as the actor came in, and the wall slows it down, not the first frame. */
  step(dt, go) {
    const c = this.clip, t = this.clipT, v = Math.max(0.5, this.vz(t) - (this.t < 0.28 ? this.slip / 0.28 / this.rate : 0)); let r = this.rate;
    if (this.speed > 3) { const want = clamp(this.speed * 0.95 / v, this.rate, this.type == 'vault' ? 1.85 : 1.95); r = this.type == 'vault' ? want : lerp(want, this.rate, smooth((t - c.off) / (c.grab + 0.08 - c.off))); }
    this.pace = this.pace ? this.pace + (r - this.pace) * (1 - Math.exp(-22 * dt)) : r; this.t = Math.min(this.dur, this.t + dt * this.pace / this.rate);
    this.out = this.t >= this.dur || (go && this.clipT >= EXIT[this.name][0]) || (this.fall && this.clipT > c.rel + 0.14);
  }
  get done() { return !!this.out; }
  world(v) { return this.o.clone().addScaledVector(this.left, v.x).addScaledVector(this.fwd, v.z).setY(this.o.y + v.y); }

  /** Whole pose in the local frame at the current time. */
  pose() {
    const { type, h, sc, body, clip: c } = this, t = this.c0 + this.t * this.rate, D = {}, vault = type == 'vault'; for (const k in c.q) D[k] = this.rot(k, t);
    const up = this.air ? 1 : smooth((t - c.off) / (c.grab - c.off)), down = vault ? smooth((t - c.rel) / (c.land - c.rel)) : 0, dy = (vault ? Math.max(this.dh, -0.2) : this.dh) * up * (1 - down) + this.drop * down;
    const dz = this.zs + this.slip * (1 - smooth(this.t / 0.28)) + this.back * smooth((t - c.rel + 0.25) / 0.45), dx = this.x0 * (1 - smooth(this.t / 0.3)) - this.at(c.hip, t).x * sc * (1 - smooth((t - this.c0) / Math.max(0.12, c.grab - this.c0))); // the run-up is straight even if the actor came in at an angle
    const map = (p, sole = SOLE, foot = body.ankle) => V(p.x * sc + dx, (p.y - sole) * sc + foot + dy, p.z * sc + dz);
    const hip = map(this.at(c.hip, t), SOLE + c.leg, body.ankle + body.leg + body.hipUp), feet = {}, hands = {};
    for (const f of FEET) feet[f] = { p: map(this.at(c.p[f], t)), q: D[f + 'Foot'], pole: this.at(c.k[f], t) };
    const hang = vault ? 0 : 0.6 * (1 - smooth((hip.y - h + 0.35) / 0.4)); // palms lie on top; while hanging the fingers hook over the edge
    for (const f of FEET) {
      const n = f + 'Hand', sg = f == 'Left' ? 1 : -1, early = f == 'Right' ? 0.05 : 0, hold = vault && f == 'Right' ? 0 : (vault ? smooth((h - 0.58) / 0.16) : 1) * smooth((t - c.grab + 0.1) / 0.11) * (1 - smooth((t - c.rel + 0.02 + early) / 0.12)), p = map(this.at(c.p[n], clamp(t, c.grab + 0.04, c.rel - 0.06)));
      p.y = h + 0.02; p.z = vault ? clamp(p.z, 0.08, Math.max(0.1, this.l.depth - 0.08)) : clamp(p.z, 0.07, 0.2); if (!vault) p.x = dx + sg * clamp(Math.abs(p.x - dx), 0.2, 0.36);
      hands[f] = { p, q: basis(V(vault ? 0.45 : -sg * 0.12, hang, 1), V(0, -1, hang)), w: hold, pole: this.at(c.k[n], t) };
    }
    if (!vault) { const u = smooth((t - c.rel + 0.1) / 0.3); D.Spine2 = D.Spine2.clone().slerp(rx(0.12), 0.35 * u); D.Head = D.Head.clone().slerp(rx(0), 0.35 + 0.35 * u); } // eyes up, straighten sooner
    // no foot passes through the block: it is up before it crosses the edge and stays up until it is past the far side
    if (this.cross) for (const f of FEET) {
      const p = feet[f].p, [a, b] = this.cross[f];
      if (!vault) { // climbing: the soles walk the wall as recorded and come over the edge only where the recording does
        const over = smooth((p.y - h + 0.03) / 0.12); p.z = Math.min(p.z, lerp(-0.14, Math.max(-0.14, p.z), over)); p.y = Math.max(p.y, lerp(p.y, h + body.ankle, smooth((this.t - a + 0.06) / 0.12))); continue;
      }
      const k = smooth((this.t - a + LEAD) / LEAD); if (k < 1) p.z = Math.min(p.z, lerp(-0.13, Math.max(-0.13, p.z), smooth((k - 0.75) / 0.25)));
      p.y = Math.max(p.y, lerp(p.y, h + body.ankle + (vault ? 0.02 : 0), k * (1 - smooth((this.t - b) / 0.14))));
      p.y = Math.max(p.y, body.ankle + Math.min(0, this.drop) * down); // nor through the ground
    }
    if (!vault && this.cross) { // knees and belt stay outside the wall while they are below its top
      let out = Math.max(0, hip.z + 0.24) * (1 - smooth((hip.y - h - 0.02) / 0.16)); const L = body.legs || [body.leg / 2, body.leg / 2];
      for (const f of FEET) {
        const A = V((f == 'Left' ? 1 : -1) * 0.09, -body.hipUp, 0).applyQuaternion(D.Hips).add(hip), d = feet[f].p.clone().sub(A), r = clamp(d.length(), 0.2, (L[0] + L[1]) * 0.997); d.normalize(); const n = feet[f].pole.clone().addScaledVector(d, -feet[f].pole.dot(d)).normalize(), ca = clamp((L[0] ** 2 + r * r - L[1] ** 2) / (2 * L[0] * r), -1, 1), k = A.addScaledVector(d, L[0] * ca).addScaledVector(n, L[0] * Math.sqrt(1 - ca * ca));
        out = Math.max(out, Math.min(0.3, Math.max(0, k.z + 0.08) * 1.6) * (1 - smooth((k.y - h + 0.02) / 0.12)));
      }
      hip.z -= out;
    }
    const root = V(hip.x, 0, hip.z), st = body.leg + body.hipUp + body.ankle; if (vault) root.y = this.drop * down; else root.y = h * Math.max(smooth((hip.y - st + 0.05) / (h * 0.92)), smooth((t - c.rel + 0.1) / (EXIT[this.name][0] - c.rel + 0.08)));
    return { hip, feet, D, hands, hide: vault ? 0 : smooth(this.t / 0.12), root };
  }
}
