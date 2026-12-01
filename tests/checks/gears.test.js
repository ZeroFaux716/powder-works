// Gears, belts and racks: linked hinges, motors and sliders move in step at their ratio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, run, V, S, ID } from './helpers.js';
import { G } from '../../src/sim/grid.js';

const disc = (cx, cy, r) => { const c = []; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) c.push(y * Sim.W + x); return c; };
const rpm = J => J.j.getJointSpeed() * 60 / (2 * Math.PI);
function pair(kind, mat = 'Fe', torque = 500) {
  Sim.loadPreset('blank'); G.broke = null;
  const a = Sim.makePart(disc(80, 70, 6), ID[mat]), b = Sim.makePart(disc(120, 70, 12), ID[mat]);
  const m = Sim.makeJoint('motor', a, null, V(80.5 * S, 70.5 * S)); Sim.setMotor(m, 2 * Math.PI, torque);
  const h = Sim.makeJoint('hinge', b, null, V(120.5 * S, 70.5 * S));
  return { m, h, b, L: Sim.makeLink(kind, m, h) };
}

test('a gear turns the second wheel the other way, a belt the same way, at the ratio of their sizes', () => {
  for (const kind of ['gear', 'belt']) {
    const { m, h, L } = pair(kind);
    assert.ok(Math.abs(L.ratio - 2) < 0.1, 'a wheel twice the size turns half as fast: ' + L.ratio);
    run(120);
    assert.ok(Math.abs(rpm(m) - 60) < 1);
    const want = (kind === 'gear' ? -60 : 60) / L.ratio;
    assert.ok(Math.abs(rpm(h) - want) < 1, kind + ': ' + rpm(h).toFixed(1) + ' rpm, wanted ' + want.toFixed(1));
    Sim.setLinkRatio(L, 0.5); run(60);
    assert.ok(Math.abs(rpm(h) - (kind === 'gear' ? -120 : 120)) < 2, 'a new ratio takes hold');
  }
});

test('links survive a rewind and a mirrored paste, and go when their joint goes', () => {
  const { h } = pair('gear');
  const snap = Sim.snapshot(); run(30); Sim.restore(snap); run(60);
  assert.equal(Sim.links.length, 1);
  assert.ok(rpm(Sim.jrecs[1]) < -25);
  Sim.pasteClip(Sim.mirrorClip(Sim.copyRegion(70, 55, 135, 85)), 100, 90); run(60);
  assert.equal(Sim.links.length, 2);
  const [, , m2, h2] = Sim.jrecs;
  assert.ok(rpm(m2) < -55 && rpm(h2) > 25, 'the mirror image runs backwards: ' + rpm(m2).toFixed(1) + ', ' + rpm(h2).toFixed(1));
  Sim.removeJoint(Sim.jrecs[1]);
  assert.equal(Sim.links.length, 1);
});

test('a rack moves one wheel edge per turn, the way the teeth push it', () => {
  Sim.loadPreset('blank');
  const w = Sim.makePart(disc(80, 60, 6), ID.Fe), rack = Sim.makePart(Sim.cellsRect(60, 68, 120, 70), ID.Fe);
  const m = Sim.makeJoint('motor', w, null, V(80.5 * S, 60.5 * S)); Sim.setMotor(m, Math.PI, 500);
  const sl = Sim.makeJoint('slider', rack, null, V(90 * S, 69 * S), V(1, 0));
  const R = Sim.makeLink('gear', m, sl);
  const x0 = rack.b.getPosition().x;
  run(120);   // one turn, clockwise: the bottom of the wheel moves left, and so does the rack
  const moved = (rack.b.getPosition().x - x0) / S;
  assert.ok(Math.abs(moved + R.ratio) < 1, 'moved ' + moved.toFixed(1) + ' cells for ' + R.ratio + ' a turn');
});

test('a jammed gear strips its teeth', () => {
  const { b } = pair('gear', 'Pb', Infinity);
  Sim.makeJoint('weld', b, null, V(126 * S, 70.5 * S));
  run(60);
  assert.ok(G.broke && G.broke.link && G.broke.kind === 'gear');
  assert.equal(Sim.links.length, 0);
});
