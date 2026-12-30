import { Vec2 } from 'planck';
import { W, N, S } from './constants.js';
import { bodies, fan, ddir, dset, lit, WINDING, dcount, COIL, PICKUP } from './grid.js';

// Planar motion in a central slice of a softened 3D dipole field.
// Coordinates use Planck metres. Moments and circuit units are sandbox scales.
export const emf = new Float32Array(N);
const magnets = [], pickups = [], coils = [];
const axes = [[1,0], [1,0], [-1,0], [0,-1], [0,1]];
export function dipole(rb) {
  const p = rb.b.getWorldCenter(), a = rb.b.getAngle();
  const m = rb.magnet * Math.min(2, rb.b.getMass());
  return { x:p.x, y:p.y, u:m*Math.cos(a), v:m*Math.sin(a), b:rb.b };
}
function winding(i, strength) {
  const [u,v] = axes[ddir[i] || 1];
  return { x:(i%W+0.5)*S, y:(Math.floor(i/W)+0.5)*S, u:u*strength, v:v*strength };
}

// B = curl(m cross r / (r² + a²)^(3/2)). The finite core avoids a
// singularity when a rotor passes directly over a stationary winding.
const core = 1;
export function fieldAt(sources, x, y) {
  let bx = 0, by = 0;
  for (const m of sources) {
    const dx = x-m.x, dy = y-m.y, q = dx*dx+dy*dy+core;
    const t = 3*(m.u*dx+m.v*dy), k = 1/(q*q*Math.sqrt(q));
    bx += k*(t*dx+(3*core-q)*m.u);
    by += k*(t*dy+(3*core-q)*m.v);
  }
  return [bx,by];
}

// Flux linkage m2.B1 and its derivatives with respect to the first
// dipole's translation and rotation. Use the same derivatives for force,
// torque and Faraday induction so that back-reaction always opposes motion.
export function coupling(a,b) {
  const x = a.x-b.x, y = a.y-b.y, q = x*x+y*y+core;
  const k = 1/(q*q*Math.sqrt(q)), h = 3*core-q;
  const A = a.u*x+a.v*y, B = b.u*x+b.v*y, dot = a.u*b.u+a.v*b.v;
  const flux = k*(3*A*B+h*dot), radial = 2*k*dot+5*flux/q;
  const fx = 3*k*(A*b.u+B*a.u)-radial*x;
  const fy = 3*k*(A*b.v+B*a.v)-radial*y;
  const torque = k*(3*(a.u*y-a.v*x)*B+h*(a.u*b.v-a.v*b.u));
  return { flux, fx, fy, torque };
}
function apply(m, c, current) {
  if (!current) return;
  m.b.applyForceToCenter(Vec2(current*c.fx,current*c.fy), true);
  m.b.applyTorque(current*c.torque, true);
}
export function beginFields() {
  magnets.length = pickups.length = coils.length = 0;
  for (const rb of bodies.values()) if (rb.magnet) magnets.push(dipole(rb));
  for (let i=0; i<magnets.length; i++) for (let j=0; j<i; j++) {
    const a = magnets[i], b = magnets[j];
    apply(a,coupling(a,b),1);
    apply(b,coupling(b,a),1);
  }
}
// Reciprocal windings share the very same flux gradient in both directions.
export function windingForce(i, amps) {
  const loop = winding(i,dset[i]/10);
  for (const m of magnets) apply(m,coupling(m,loop),amps);
}
export function sampleCoil(i) {
  if (fan[i] === COIL) { coils.push(i); return; }
  const loop = winding(i,dset[i]/10);
  let volts = 0;
  for (const m of magnets) {
    const c = coupling(m,loop), v = m.b.getLinearVelocity();
    volts -= c.fx*v.x+c.fy*v.y+c.torque*m.b.getAngularVelocity();
  }
  emf[i] = volts;
  if (fan[i] === PICKUP) pickups.push(i);
}
export const conducting = i => Math.abs(emf[i]) >= 0.5;
const loopCurrent = i => Math.max(-0.04,Math.min(0.04,emf[i]/1500));
export function applyFields() {
  // Independent rectified loops with a fixed internal load and current limit.
  for (const i of pickups) if (conducting(i)) {
    const loop = winding(i,dset[i]/10);
    const current = loopCurrent(i);
    for (const m of magnets) apply(m,coupling(m,loop),current);
  }
  for (const i of coils) if (lit[i] === 5) {
    const loop = winding(i,dset[i]/50);
    for (const m of magnets) apply(m,coupling(m,loop),1);
  }
}
export function fieldSources() {
  const out = [];
  for (const rb of bodies.values()) if (rb.magnet) out.push(dipole(rb));
  for (let i=0; i<N; i++) {
    if (fan[i] === WINDING && dcount[i]) out.push(winding(i,dset[i]/10*dcount[i]));
    if (fan[i] === COIL && lit[i] === 5) out.push(winding(i,dset[i]/50));
    if (fan[i] === PICKUP && conducting(i)) out.push(winding(i,dset[i]/10*loopCurrent(i)));
  }
  return out;
}
